// Checks the model's output against the transcript: every claim must point at real segments,
// and every to-do's quote must actually be in the segments it cites.

import type { Segment } from './transcript.ts';

export type RawExtraction = {
  title: string;
  summary: { text: string; segment_ids: number[] }[];
  todos: {
    text: string;
    due_date: string | null;
    due_phrase: string | null;
    evidence_quote: string;
    segment_ids: number[];
  }[];
};

export type SummaryPoint = { text: string; start_ms: number };
export type Todo = {
  text: string;
  due_date: string | null;
  due_phrase: string | null;
  evidence_quote: string;
  start_ms: number;
};
export type Verified = {
  title: string | null;
  summary: SummaryPoint[];
  todos: Todo[];
  dropped_todos: number;
};

export const MATCH_THRESHOLD = 0.8;
const MAX_TITLE_WORDS = 6;
const MAX_SUMMARY = 3;
const FILLERS = new Set(['um', 'uh', 'erm', 'er', 'hmm', 'mm', 'uhh', 'umm']);

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t && !FILLERS.has(t));
}

// Best window of the cited segments (plus one neighbour each side) for the quote.
// Score = share of the quote's words found in the window. Returns the window's start time, or null.
export function matchQuote(quote: string, citedIds: number[], segments: Segment[]): number | null {
  const want = tokens(quote);
  if (want.length === 0) return null;
  const wanted = new Set(citedIds.flatMap((id) => [id - 1, id, id + 1]));
  const words = segments
    .filter((s) => wanted.has(s.idx))
    .flatMap((s) => s.words.flatMap((w) => tokens(w.w).map((t) => ({ t, s: w.s }))));
  if (words.length === 0) return null;

  const size = Math.min(want.length, words.length);
  let best = { score: 0, start: 0 };
  for (let i = 0; i + size <= words.length; i++) {
    const bag = new Map<string, number>();
    for (let j = i; j < i + size; j++) bag.set(words[j].t, (bag.get(words[j].t) ?? 0) + 1);
    let hits = 0;
    for (const t of want) {
      const n = bag.get(t) ?? 0;
      if (n > 0) {
        hits++;
        bag.set(t, n - 1);
      }
    }
    const score = hits / want.length;
    if (score > best.score) best = { score, start: words[i].s };
  }
  return best.score >= MATCH_THRESHOLD ? best.start : null;
}

// A due date must be a real YYYY-MM-DD between today and a year from today.
export function validDueDate(date: string | null, today: string): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRealDate(today)) return null;
  if (!isRealDate(date)) return null;
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  return date >= today && date <= limit.toISOString().slice(0, 10) ? date : null;
}

function isRealDate(date: string): boolean {
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function verify(raw: RawExtraction, segments: Segment[], today: string): Verified {
  const byIdx = new Map(segments.map((s) => [s.idx, s]));
  const validIds = (ids: number[]) => ids.filter((id) => byIdx.has(id));

  const summary: SummaryPoint[] = [];
  for (const point of raw.summary) {
    const ids = validIds(point.segment_ids);
    const text = point.text.replace(/\s*\[[\d,\s]+\]/g, '').trim(); // some models write the citation into the line too
    if (!text || ids.length === 0) continue;
    summary.push({ text, start_ms: Math.min(...ids.map((id) => byIdx.get(id)!.start_ms)) });
  }

  const todos: Todo[] = [];
  let dropped = 0;
  for (const todo of raw.todos) {
    const ids = validIds(todo.segment_ids);
    const start = ids.length ? matchQuote(todo.evidence_quote, ids, segments) : null;
    const text = todo.text.trim();
    if (start === null || !text) {
      dropped++;
      continue;
    }
    todos.push({
      text,
      due_date: validDueDate(todo.due_date, today),
      due_phrase: todo.due_phrase?.trim() || null,
      evidence_quote: todo.evidence_quote.trim(),
      start_ms: start,
    });
  }

  const titleWords = raw.title.trim().split(/\s+/).filter(Boolean);
  return {
    title: titleWords.length ? titleWords.slice(0, MAX_TITLE_WORDS).join(' ') : null,
    summary: summary.slice(0, MAX_SUMMARY),
    todos,
    dropped_todos: dropped,
  };
}
