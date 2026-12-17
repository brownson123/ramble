import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrizzleQueryError } from 'drizzle-orm/errors';

import { scrubMessage } from './scrub.ts';

test("removes a note's text from a real database error", () => {
  const error = new DrizzleQueryError('insert into "segments" values (?)', ['my private\nramble'], new Error('disk full'));
  assert.match(error.message, /private/);
  assert.equal(scrubMessage(error.message), 'Failed query: insert into "segments" values (?)\nparams: [removed]');
});

test('leaves other errors alone', () => {
  assert.equal(scrubMessage('Network request failed'), 'Network request failed');
});
