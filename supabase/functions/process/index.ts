// POST /process { note_id, time_zone, today, duration_ms }
// Starts (or returns) the job for a note whose audio is already uploaded to audio-temp/{user}/{note}.m4a.
// The app polls the `jobs` row for the result. Calling it again for the same note never charges twice.

import { withSupabase } from '@supabase/server';

import { DEFAULT_MODEL, extract, modelCostUsd } from '../_shared/extract.ts';
import { verify } from '../_shared/receipts.ts';
import { parseProcessRequest, type ProcessRequest } from '../_shared/request.ts';
import { segmentsFromDeepgram, type DeepgramResponse } from '../_shared/transcript.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const BUCKET = 'audio-temp';
const MODEL = Deno.env.get('SUMMARY_MODEL') ?? DEFAULT_MODEL;
const DAILY_AUDIO_SECONDS = Number(Deno.env.get('DAILY_AUDIO_SECONDS') ?? 3600);
// Deepgram's per-minute list price for Nova-3 pre-recorded; check https://deepgram.com/pricing.
const DEEPGRAM_USD_PER_MIN = Number(Deno.env.get('DEEPGRAM_USD_PER_MIN') ?? 0.0043);

// deno-lint-ignore no-explicit-any
type Admin = any; // ctx.supabaseAdmin: a service-role supabase-js client

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const parsed = parseProcessRequest(await req.json().catch(() => null));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const job = parsed.value;
    const userId = ctx.userClaims!.id; // always set with auth: 'user'
    const admin: Admin = ctx.supabaseAdmin;
    const removeAudio = () => admin.storage.from(BUCKET).remove([`${userId}/${job.note_id}.m4a`]);

    const { data: existing, error: readError } = await admin
      .from('jobs')
      .select('status, user_id')
      .eq('note_id', job.note_id)
      .maybeSingle();
    if (readError) return json({ error: 'db' }, 500);
    if (existing && existing.user_id !== userId) return json({ error: 'not_found' }, 404);
    if (existing && existing.status !== 'failed') {
      // Already transcribed, so the copy this retry just uploaded isn't needed.
      if (existing.status !== 'transcribing') await removeAudio();
      return json({ status: existing.status }, 202);
    }

    // Daily limit over a rolling 24 hours, so a user's time zone doesn't matter.
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: recent, error: usageError } = await admin
      .from('jobs')
      .select('audio_seconds')
      .eq('user_id', userId)
      .neq('note_id', job.note_id) // a retry doesn't count twice
      .gte('created_at', since);
    if (usageError) return json({ error: 'db' }, 500);
    const used = (recent ?? []).reduce((sum: number, r: { audio_seconds: number }) => sum + r.audio_seconds, 0);
    if (used + job.duration_ms / 1000 > DAILY_AUDIO_SECONDS) {
      await removeAudio(); // the phone uploads it again when it retries
      return json({ error: 'daily_limit' }, 429);
    }

    const row = {
      status: 'transcribing',
      error: null,
      result: null,
      audio_seconds: job.duration_ms / 1000,
      updated_at: new Date().toISOString(),
    };
    if (existing) {
      // Retry of a failed job: only one caller wins the update.
      const { data: claimed } = await admin
        .from('jobs')
        .update(row)
        .eq('note_id', job.note_id)
        .eq('status', 'failed')
        .select('note_id');
      if (!claimed?.length) return json({ status: 'transcribing' }, 202);
    } else {
      const { error } = await admin.from('jobs').insert({ ...row, note_id: job.note_id, user_id: userId });
      if (error?.code === '23505') return json({ status: 'transcribing' }, 202); // another request won
      if (error) return json({ error: 'db' }, 500);
    }

    EdgeRuntime.waitUntil(run(admin, userId, job));
    return json({ status: 'transcribing' }, 202);
  }),
);

async function run(admin: Admin, userId: string, job: ProcessRequest) {
  const path = `${userId}/${job.note_id}.m4a`;
  const update = (fields: Record<string, unknown>) =>
    admin
      .from('jobs')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('note_id', job.note_id);

  try {
    const { data: signed, error } = await admin.storage.from(BUCKET).createSignedUrl(path, 600);
    if (error || !signed) throw new UserError("The audio upload wasn't found.");

    const dg = await transcribe(signed.signedUrl);
    // Audio isn't kept on the server once it's transcribed; the phone has its own copy.
    await admin.storage.from(BUCKET).remove([path]);

    const segments = segmentsFromDeepgram(dg);
    const audioSeconds = dg.metadata?.duration ?? job.duration_ms / 1000;
    const transcriptionCost = (audioSeconds / 60) * DEEPGRAM_USD_PER_MIN;

    if (segments.length === 0) {
      await update({
        status: 'done',
        audio_seconds: audioSeconds,
        cost_usd: transcriptionCost,
        result: { title: null, segments: [], summary: [], todos: [], notice: 'no_speech' },
      });
      return;
    }

    await update({ status: 'extracting', audio_seconds: audioSeconds });
    const options = {
      today: job.today,
      timeZone: job.time_zone,
      model: MODEL,
      geminiKey: Deno.env.get('GEMINI_API_KEY'),
    };
    const extraction = await extract(segments, options).catch(async (e) => {
      console.warn(`job ${job.note_id}: trying the summary again`, e);
      await new Promise((r) => setTimeout(r, 5000)); // a busy model needs a moment
      return extract(segments, options);
    });

    const usage = extraction.usage;
    const base = {
      status: 'done',
      model: extraction.model,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cost_usd: transcriptionCost + modelCostUsd(extraction.model, usage),
    };
    if (extraction.refused) {
      await update({
        ...base,
        result: { title: null, segments, summary: [], todos: [], notice: 'not_summarised' },
      });
      return;
    }
    const verified = verify(extraction.output, segments, job.today);
    await update({
      ...base,
      dropped_todos: verified.dropped_todos,
      result: {
        title: verified.title,
        segments,
        summary: verified.summary,
        todos: verified.todos,
        notice: null,
      },
    });
  } catch (e) {
    console.error(`job ${job.note_id} failed`, e);
    // Before marking it failed: the phone retries by uploading again, and that copy must not be deleted.
    await admin.storage.from(BUCKET).remove([path]);
    await update({
      status: 'failed',
      error: e instanceof UserError ? e.message : "Couldn't process this note. It will retry.",
    });
  }
}

async function transcribe(audioUrl: string): Promise<DeepgramResponse> {
  const params = new URLSearchParams({
    model: 'nova-3',
    smart_format: 'true',
    punctuate: 'true',
    utterances: 'true',
    filler_words: 'false', // hides "um" and "uh"
    language: 'en',
    mip_opt_out: 'true', // otherwise Deepgram may keep audio to train its models
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: 'POST',
    headers: {
      Authorization: `Token ${Deno.env.get('DEEPGRAM_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: audioUrl }),
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${await res.text()}`);
  return await res.json();
}

class UserError extends Error {}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
