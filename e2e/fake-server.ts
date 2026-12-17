// A stand-in for Supabase, Deepgram and Claude, so the whole app can be tested free, offline and without accounts.
// Every recording comes back as the same note: the transcript of e2e/sample.aac.
//
//   npm run fake-server              then, in another terminal:  npm run start:fake
//   FAIL_FIRST=1 npm run fake-server  makes each note's first job fail, to see a retry

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const PORT = 54399;
const segments = JSON.parse(readFileSync(new URL('./sample-segments.json', import.meta.url), 'utf8'));
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA');
const result = () => ({
  title: 'Busy week, too much on',
  notice: null,
  segments,
  summary: [
    { text: 'My week is a mess and I owe Priya a new deck.', start_ms: segments[0].start_ms },
    { text: "I'm taking on too much at once.", start_ms: segments[4].start_ms },
  ],
  todos: [
    {
      text: 'Send Priya the new deck',
      due_date: day((5 - new Date().getDay() + 7) % 7 || 7), // the coming Friday
      due_phrase: 'before Friday',
      evidence_quote: 'I really need to send Priya the new deck',
      start_ms: segments[1].start_ms,
    },
    {
      text: 'Call the dentist to move my appointment',
      due_date: day(1),
      due_phrase: 'tomorrow',
      evidence_quote: 'I have to call the dentist tomorrow',
      start_ms: segments[2].start_ms,
    },
  ],
});

const jobs = new Map<string, { startedAt: number; fails: boolean }>();
const uploads = new Map<string, number>();

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url!, `http://localhost:${PORT}`);
  const send = (value: unknown, status = 200) => {
    console.log(new Date().toLocaleTimeString(), req.method, url.pathname, status, `${body.length} bytes in`);
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
  };

  if (url.pathname === '/auth/v1/signup') {
    const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const user = { id: crypto.randomUUID(), aud: 'authenticated', role: 'authenticated', is_anonymous: true };
    const exp = Math.floor(Date.now() / 1000) + 86_400;
    const access_token = `${part({ alg: 'none' })}.${part({ sub: user.id, exp })}.x`;
    return send({ access_token, token_type: 'bearer', expires_in: 86_400, expires_at: exp, refresh_token: 'x', user });
  }
  if (url.pathname.startsWith('/storage/v1/object/audio-temp/')) {
    uploads.set(url.pathname.split('/').pop()!, body.length);
    return send({ Id: crypto.randomUUID(), Key: url.pathname });
  }
  if (url.pathname === '/functions/v1/process') {
    const { note_id } = JSON.parse(body.toString());
    if (!uploads.get(`${note_id}.m4a`)) return send({ error: 'no_audio' }, 400);
    jobs.set(note_id, { startedAt: Date.now(), fails: !!process.env.FAIL_FIRST && !jobs.has(note_id) });
    return send({ status: 'transcribing' }, 202);
  }
  if (url.pathname === '/functions/v1/forget') {
    jobs.clear();
    uploads.clear();
    return send({ ok: true });
  }
  if (url.pathname === '/rest/v1/jobs') {
    const job = jobs.get(url.searchParams.get('note_id')?.replace('eq.', '') ?? '');
    if (!job) return send([]);
    const ms = Date.now() - job.startedAt;
    if (ms < 2500) return send([{ status: 'transcribing', error: null, result: null }]);
    if (job.fails) return send([{ status: 'failed', error: "Couldn't process this note. It will retry.", result: null }]);
    if (ms < 5000) return send([{ status: 'extracting', error: null, result: null }]);
    return send([{ status: 'done', error: null, result: result() }]);
  }
  send(url.pathname === '/auth/v1/logout' ? {} : { error: 'not_found' }, url.pathname === '/auth/v1/logout' ? 200 : 404);
}).listen(PORT, '127.0.0.1', () => console.log(`Fake server on http://localhost:${PORT}`));
