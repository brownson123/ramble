import assert from 'node:assert/strict';
import test from 'node:test';

import { addDays, inboxSection, inboxSortKey, localDate, retryDelay } from './queue-rules.ts';

test('retries back off, then stop for a manual retry', () => {
  assert.deepEqual([1, 2, 3, 4].map(retryDelay), [2_000, 10_000, 60_000, 300_000]);
  assert.equal(retryDelay(5), null);
  assert.equal(retryDelay(0), null);
});

test('dates are local calendar days', () => {
  assert.equal(localDate(new Date(2026, 11, 11, 23, 59)), '2026-12-11');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('inbox sections', () => {
  const today = '2026-12-11';
  const s = (dueDate: string | null, snoozedUntil: string | null = null) =>
    inboxSection({ dueDate, snoozedUntil }, today);
  assert.equal(s(null), 'someday');
  assert.equal(s('2026-12-11'), 'today');
  assert.equal(s('2026-12-01'), 'today'); // overdue
  assert.equal(s('2026-12-12'), 'upcoming');
  assert.equal(s(null, '2026-12-12'), 'upcoming'); // snoozed until tomorrow
  assert.equal(s(null, '2026-12-11'), 'today'); // snooze ended
  assert.equal(s('2026-12-05', '2026-12-12'), 'upcoming'); // overdue but snoozed
});

test('inbox sort puts the earliest date first and undated last', () => {
  const items = [
    { text: 'b', dueDate: null, snoozedUntil: null },
    { text: 'a', dueDate: '2026-12-20', snoozedUntil: null },
    { text: 'c', dueDate: '2026-12-12', snoozedUntil: null },
  ];
  assert.deepEqual(
    items.sort((x, y) => inboxSortKey(x).localeCompare(inboxSortKey(y))).map((i) => i.text),
    ['c', 'a', 'b'],
  );
});
