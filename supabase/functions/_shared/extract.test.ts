import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extract } from './extract.ts';

const segments = [{ idx: 0, start_ms: 0, end_ms: 900, text: 'I need to call Sam.', words: [] }];
const options = { today: '2026-12-17', timeZone: 'America/Toronto', model: 'gemini-3.1-flash-lite', geminiKey: 'test' };
const note = {
  title: 'Call Sam',
  summary: [{ text: 'I need to call Sam.', segment_ids: [0] }],
  todos: [{ text: 'Call Sam', due_date: null, due_phrase: null, evidence_quote: 'I need to call Sam', segment_ids: [0] }],
};

test('reads a note from Gemini, and treats an empty answer as a refusal', async (t) => {
  const usage = { total_input_tokens: 100, total_output_tokens: 20, total_thought_tokens: 5 };
  const answer = { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(note) }] };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ steps: [{ type: 'thought' }, answer], usage }));
  const result = await extract(segments, options);
  assert.equal(result.refused, false);
  assert.deepEqual(!result.refused && result.output, note);
  assert.deepEqual(result.usage, { input_tokens: 100, output_tokens: 25 });

  const sent = JSON.parse((fetch.mock.calls[0].arguments as unknown as [string, RequestInit])[1].body as string);
  assert.equal(sent.store, false);
  assert.match(sent.input, /Thursday, 2026-12-17[\s\S]*I need to call Sam/);

  fetch.mock.mockImplementation(async () => Response.json({ steps: [], usage }));
  assert.equal((await extract(segments, options)).refused, true);

  fetch.mock.mockImplementation(async () => new Response('quota', { status: 429 }));
  await assert.rejects(extract(segments, options), /Gemini 429/);
});
