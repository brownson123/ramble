import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dueLabel, noteDate } from './labels.ts';

const today = '2026-12-18';

test('due dates are worded from today, not from the day they were said', () => {
  assert.equal(dueLabel('2026-12-18', 'tomorrow', today), 'Due today');
  assert.equal(dueLabel('2026-12-19', 'Saturday', today), 'Due tomorrow');
  assert.match(dueLabel('2026-12-16', 'tomorrow', today)!, /^Was due Wed/);
  assert.match(dueLabel('2026-12-25', null, today)!, /^Due Fri/);
  assert.match(dueLabel('2026-12-19', 'tomorrow')!, /^Due Sat/);
  assert.equal(dueLabel(null, 'before the trip', today), 'before the trip');
  assert.equal(dueLabel(null, null, today), null);
});

test('note dates say Today and Yesterday, and add the year only when it differs', () => {
  assert.match(noteDate(new Date(2026, 11, 18, 15, 30), today), /^Today, 3:30/);
  assert.match(noteDate(new Date(2026, 11, 17, 23, 59), today), /^Yesterday, 11:59/);
  assert.doesNotMatch(noteDate(new Date(2026, 5, 2), today), /2026|Today/);
  assert.match(noteDate(new Date(2025, 11, 18), today), /2025/);
});
