import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shareText } from './share-text.ts';

const transcript = ['I need to send Priya the deck.', 'That is it.'];

test('shares the summary and to-dos, not the transcript', () => {
  const todos = [
    { text: 'Send Priya the deck', dueDate: null, duePhrase: 'by Friday', done: false },
    { text: 'Call the dentist', dueDate: null, duePhrase: null, done: true },
  ];
  assert.equal(
    shareText({ title: 'Busy week', summary: ['I owe Priya a deck.'], todos, transcript }),
    'Busy week\n\nI owe Priya a deck.\n\nTo-dos\n- [ ] Send Priya the deck (by Friday)\n- [x] Call the dentist',
  );
});

test('falls back to the transcript when nothing was summarised', () => {
  assert.equal(
    shareText({ title: null, summary: [], todos: [], transcript }),
    'Untitled ramble\n\nI need to send Priya the deck. That is it.',
  );
});
