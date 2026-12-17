// Moves each note from "recorded" to "done": upload → start the server job → poll → save results.
// Everything is driven from SQLite, so a killed app, a dead network or a reboot just resumes.

import { FunctionsHttpError } from '@supabase/supabase-js';
import { and, eq, inArray, isNotNull, or } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { getNetworkStateAsync } from 'expo-network';
import Storage from 'expo-sqlite/kv-store';

import { db } from '@/db/client';
import { notes, segments, summaryPoints, todos, type Note, type Word } from '@/db/schema';
import { localDate, retryDelay } from '@/lib/queue-rules';
import { recordingFolders } from '@/lib/recordings';
import { ensureUserId, forgetServerData, supabase } from '@/lib/supabase';

const POLL_MS = 1500;
const OFFLINE = "Offline. Ramble will carry on when you're back online.";
const FORGET_KEY = 'forget-server-data';
const ACTIVE = ['recorded', 'uploading', 'transcribing', 'extracting'] as const;

type JobResult = {
  title: string | null;
  notice: 'no_speech' | 'not_summarised' | null;
  segments: { idx: number; start_ms: number; end_ms: number; text: string; words: Word[] }[];
  summary: { text: string; start_ms: number }[];
  todos: {
    text: string;
    due_date: string | null;
    due_phrase: string | null;
    evidence_quote: string;
    start_ms: number;
  }[];
};

// The server said this job failed; retrying starts again from the upload.
class JobFailed extends Error {
  retryInMs?: number; // overrides the usual backoff
  constructor(message: string, retryInMs?: number) {
    super(message);
    this.retryInMs = retryInMs;
  }
}
// Retrying won't help (the audio file is gone).
class Permanent extends Error {}

const listeners = new Set<() => void>();
export function onQueueKick(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function kickQueue() {
  listeners.forEach((l) => l());
}

export function retryNote(id: string) {
  db.update(notes)
    .set({ status: 'recorded', error: null, attempts: 0, nextAttemptAt: null })
    .where(eq(notes.id, id))
    .run();
  kickQueue();
}

// The server copy isn't touched: it's deleted within 7 days like every other.
export async function deleteNote(note: Note) {
  while (running) await new Promise((r) => setTimeout(r, 100)); // let a save in progress finish first
  db.delete(notes).where(eq(notes.id, note.id)).run(); // cascades to its transcript, summary and to-dos
  const file = new File(Paths.document, note.audioPath);
  if (file.exists) file.delete();
}

// Wipes the phone straight away. The server copy goes next, or as soon as the phone is back online.
export async function deleteEverything() {
  while (running) await new Promise((r) => setTimeout(r, 100)); // let a save in progress finish first
  db.delete(notes).run(); // cascades to transcripts, summaries and to-dos
  for (const folder of recordingFolders()) if (folder.exists) folder.delete();
  Storage.setItemSync(FORGET_KEY, '1');
  kickQueue();
}

let running = false;

// Runs every note that's due once. Returns ms until it should run again, or null if nothing is waiting.
export async function processQueue(): Promise<number | null> {
  if (running) return POLL_MS;
  running = true;
  try {
    if (supabase && Storage.getItemSync(FORGET_KEY)) {
      // Don't hold up new notes if this fails: it's tried again on every run.
      await forgetServerData().then(
        () => Storage.removeItemSync(FORGET_KEY),
        (e) => console.warn('forget', e),
      );
    }
    const pending = db
      .select()
      .from(notes)
      .where(or(inArray(notes.status, [...ACTIVE]), and(eq(notes.status, 'failed'), isNotNull(notes.nextAttemptAt))))
      .all();
    if (pending.length === 0) return null;
    if (!supabase) {
      for (const n of pending.filter((n) => !n.error)) {
        update(n.id, { error: 'Waiting for the server to be set up.' });
      }
      return null;
    }
    // Being offline isn't a failure: don't use up retries. The queue runs again when the network returns.
    if ((await getNetworkStateAsync()).isConnected === false) {
      for (const n of pending.filter((n) => n.status !== 'failed' && n.error !== OFFLINE)) {
        update(n.id, { error: OFFLINE, nextAttemptAt: null });
      }
      return null;
    }

    let next: number | null = null;
    const soonest = (ms: number) => (next = next === null ? ms : Math.min(next, ms));
    for (const note of pending) {
      const wait = (note.nextAttemptAt?.getTime() ?? 0) - Date.now();
      if (wait > 0) {
        soonest(wait);
        continue;
      }
      try {
        if (await step(note)) soonest(POLL_MS);
      } catch (e) {
        const delay = handleFailure(note, e);
        if (delay !== null) soonest(delay);
      }
    }
    return next;
  } finally {
    running = false;
  }
}

// Advances one note by one stage. Returns true while the note still needs polling.
async function step(note: Note): Promise<boolean> {
  const userId = await ensureUserId();

  if (note.status === 'recorded' || note.status === 'uploading' || note.status === 'failed') {
    const file = new File(Paths.document, note.audioPath);
    if (!file.exists) throw new Permanent('The audio file for this note is missing.');
    update(note.id, { status: 'uploading' });

    const { error: uploadError } = await supabase!.storage
      .from('audio-temp')
      .upload(`${userId}/${note.id}.m4a`, await file.arrayBuffer(), { contentType: 'audio/mp4', upsert: true });
    if (uploadError) throw uploadError;

    const { error } = await supabase!.functions.invoke('process', {
      body: {
        note_id: note.id,
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        today: localDate(note.createdAt), // the day it was said, so “tomorrow” is right even if it uploads later
        duration_ms: note.durationMs,
      },
    });
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => ({}));
      if (body.error === 'daily_limit') {
        throw new JobFailed("You've reached today's recording limit. Ramble will try again in an hour.", 3600_000);
      }
      throw new JobFailed(`The server couldn't start this note (${body.error ?? error.context.status}).`);
    }
    if (error) throw error;
    update(note.id, { status: 'transcribing', error: null });
    return true;
  }

  const { data: job, error } = await supabase!
    .from('jobs')
    .select('status, error, result')
    .eq('note_id', note.id)
    .maybeSingle();
  if (error) throw error;
  if (!job) {
    // Server jobs are deleted after a week: start over.
    update(note.id, { status: 'recorded' });
    return true;
  }
  if (job.status === 'failed') throw new JobFailed(job.error ?? 'Processing failed.');
  if (job.status === 'done') {
    saveResult(note.id, job.result as JobResult);
    return false;
  }
  if (job.status !== note.status || note.error) {
    // Keep `attempts`: resetting it here would let a note that always fails retry, and cost money, forever.
    update(note.id, { status: job.status, error: null, nextAttemptAt: null });
  }
  return true;
}

function saveResult(noteId: string, result: JobResult) {
  if (!result || !Array.isArray(result.segments) || !Array.isArray(result.todos)) {
    throw new JobFailed('The server sent back a result Ramble could not read.');
  }
  db.transaction((tx) => {
    // Delete first so saving the same result twice is harmless.
    tx.delete(segments).where(eq(segments.noteId, noteId)).run();
    tx.delete(summaryPoints).where(eq(summaryPoints.noteId, noteId)).run();
    tx.delete(todos).where(eq(todos.noteId, noteId)).run();
    if (result.segments.length) {
      tx.insert(segments)
        .values(
          result.segments.map((s) => ({
            noteId,
            idx: s.idx,
            startMs: s.start_ms,
            endMs: s.end_ms,
            text: s.text,
            words: s.words,
          })),
        )
        .run();
    }
    if (result.summary.length) {
      tx.insert(summaryPoints)
        .values(result.summary.map((p, idx) => ({ noteId, idx, text: p.text, startMs: p.start_ms })))
        .run();
    }
    if (result.todos.length) {
      tx.insert(todos)
        .values(
          result.todos.map((t, idx) => ({
            id: randomUUID(),
            noteId,
            idx,
            text: t.text,
            dueDate: t.due_date,
            duePhrase: t.due_phrase,
            evidenceQuote: t.evidence_quote,
            startMs: t.start_ms,
          })),
        )
        .run();
    }
    tx.update(notes)
      .set({
        status: 'done',
        title: result.title,
        notice: result.notice,
        error: null,
        attempts: 0,
        nextAttemptAt: null,
      })
      .where(eq(notes.id, noteId))
      .run();
  });
}

// Records the failure and schedules the next try. Returns the delay, or null when the user must retry.
function handleFailure(note: Note, e: unknown): number | null {
  const attempts = note.attempts + 1;
  const custom = e instanceof JobFailed ? e.retryInMs : undefined;
  const delay = e instanceof Permanent ? null : (custom ?? retryDelay(attempts));
  const nextAttemptAt = delay === null ? null : new Date(Date.now() + delay);

  if (e instanceof JobFailed || e instanceof Permanent) {
    update(note.id, { status: 'failed', error: e.message, attempts, nextAttemptAt });
  } else {
    // Network trouble: keep the stage, except an interrupted upload starts over.
    console.warn('queue', note.id, e);
    update(note.id, {
      status: note.status === 'uploading' ? 'recorded' : note.status,
      error: delay === null ? "Couldn't reach the server." : "Couldn't reach the server. Ramble will retry.",
      attempts,
      nextAttemptAt,
    });
    // Once automatic retries run out, the note needs the Retry button.
    if (delay === null) update(note.id, { status: 'failed' });
  }
  return delay;
}

function update(id: string, fields: Partial<Note>) {
  db.update(notes).set(fields).where(eq(notes.id, id)).run();
}
