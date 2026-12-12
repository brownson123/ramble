// Scores the extraction prompt against hand-labelled rambles.
//   npm run eval                         (Claude Sonnet 5.5)
//   npm run eval -- claude-haiku-5-5     (another model)
// Needs ANTHROPIC_API_KEY, or a profile from `ant auth login`. Each run costs a few cents.

import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { claudeCostUsd, DEFAULT_MODEL, extract } from '../supabase/functions/_shared/extract.ts';
import { tokens, verify } from '../supabase/functions/_shared/receipts.ts';
import type { Segment } from '../supabase/functions/_shared/transcript.ts';

type Labelled = { text: string; due_date?: string };
type Ramble = { id: string; segments: string[]; todos: Labelled[] };
const data: { today: string; time_zone: string; rambles: Ramble[] } = JSON.parse(
  readFileSync(new URL('./rambles.json', import.meta.url), 'utf8'),
);

const model = process.argv[2] ?? DEFAULT_MODEL;
const client = new Anthropic();
const STOP = new Set(['the', 'a', 'an', 'to', 'for', 'my', 'about', 'of', 'on', 'and', 'it', 'i']);

// Same idea as segments from Deepgram: one word every 400 ms.
function toSegments(texts: string[]): Segment[] {
  let t = 0;
  return texts.map((text, idx) => {
    const words = text.split(' ').map((w) => ({ w, s: (t += 400), e: t + 350 }));
    return { idx, start_ms: words[0].s, end_ms: words[words.length - 1].e, text, words };
  });
}

// Shortcut: word overlap decides whether a predicted to-do matches a labelled one.
// Read the "unmatched" lines in the output; upgrade to a model judge if they look wrong.
function similarity(a: string, b: string) {
  const A = new Set(tokens(a).filter((t) => !STOP.has(t)));
  const B = new Set(tokens(b).filter((t) => !STOP.has(t)));
  const shared = [...A].filter((t) => B.has(t)).length;
  return shared / Math.max(1, Math.min(A.size, B.size));
}

let tp = 0, fp = 0, fn = 0, datesRight = 0, datesLabelled = 0, dropped = 0, cost = 0;
const report: unknown[] = [];

for (const ramble of data.rambles) {
  const segments = toSegments(ramble.segments);
  const result = await extract(client, segments, { today: data.today, timeZone: data.time_zone, model });
  cost += claudeCostUsd(model, result.usage);
  if (result.refused) {
    console.log(`${ramble.id}: refused`);
    fn += ramble.todos.length;
    continue;
  }
  const v = verify(result.output, segments, data.today);
  dropped += v.dropped_todos;

  const unmatched = [...ramble.todos];
  const extra: string[] = [];
  for (const todo of v.todos) {
    const i = unmatched.findIndex((l) => similarity(l.text, todo.text) >= 0.5);
    if (i === -1) {
      fp++;
      extra.push(todo.text);
      continue;
    }
    tp++;
    const label = unmatched.splice(i, 1)[0];
    if (label.due_date) {
      datesLabelled++;
      if (label.due_date === todo.due_date) datesRight++;
    }
  }
  fn += unmatched.length;
  for (const l of unmatched) if (l.due_date) datesLabelled++;

  const ok = extra.length === 0 && unmatched.length === 0;
  console.log(`${ok ? '✓' : '✗'} ${ramble.id}`);
  for (const e of extra) console.log(`    extra:  ${e}`);
  for (const m of unmatched) console.log(`    missed: ${m.text}`);
  report.push({ id: ramble.id, title: v.title, summary: v.summary, todos: v.todos, extra, missed: unmatched });
}

const precision = tp / Math.max(1, tp + fp);
const recall = tp / Math.max(1, tp + fn);
const summary = {
  model,
  rambles: data.rambles.length,
  precision: +precision.toFixed(3),
  recall: +recall.toFixed(3),
  due_dates_right: `${datesRight}/${datesLabelled}`,
  dropped_by_receipts: dropped,
  cost_usd: +cost.toFixed(4),
};
console.log('\n', summary);

mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
const file = new URL(`./results/${model}-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.json`, import.meta.url);
writeFileSync(file, JSON.stringify({ summary, report }, null, 2));
console.log(`Saved ${file.pathname}`);
