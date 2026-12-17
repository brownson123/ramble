import assert from 'node:assert/strict';
import test from 'node:test';

import { matchQuote, tokens, validDueDate, verify, type RawExtraction } from './receipts.ts';
import { parseProcessRequest } from './request.ts';
import { segmentsFromDeepgram, transcriptForPrompt, type Segment } from './transcript.ts';

// Words are spaced 500 ms apart starting at each segment's start.
function seg(idx: number, startMs: number, text: string): Segment {
  const words = text.split(' ').map((w, i) => ({ w, s: startMs + i * 500, e: startMs + i * 500 + 400 }));
  return { idx, start_ms: startMs, end_ms: words[words.length - 1].e, text, words };
}

const segments = [
  seg(0, 0, 'Okay so, this week is a mess.'),
  seg(1, 4000, 'I really need to send Priya the new deck before Friday.'),
  seg(2, 9000, 'And maybe I should look at the pricing page again, not sure.'),
  seg(3, 14000, 'Um, I have to call the landlord tomorrow about the heating.'),
];

test('tokens lowercases, strips punctuation and filler words', () => {
  assert.deepEqual(tokens("Um, I'll call   Sam!"), ['ill', 'call', 'sam']);
});

test('matches an exact quote and returns the time of its first word', () => {
  // "I" is the first word of segment 1, at 4000 ms
  assert.equal(matchQuote('I really need to send Priya the new deck', [1], segments), 4000);
});

test('tolerates small transcription differences', () => {
  // one word off out of nine is still above the threshold
  assert.equal(matchQuote('I really need to send Pria the new deck', [1], segments), 4000);
});

test('finds a quote in a neighbouring segment the model mis-cited', () => {
  assert.equal(matchQuote('call the landlord tomorrow about the heating', [2], segments), 16000);
});

test('rejects quotes that are not in the cited segments', () => {
  assert.equal(matchQuote('book flights to Lisbon for the conference', [1], segments), null);
  assert.equal(matchQuote('call the landlord tomorrow', [0], segments), null); // two segments away
  assert.equal(matchQuote('', [1], segments), null);
});

test('due dates must be real and within a year of today', () => {
  assert.equal(validDueDate('2026-12-18', '2026-12-11'), '2026-12-18');
  assert.equal(validDueDate('2026-12-11', '2026-12-11'), '2026-12-11');
  assert.equal(validDueDate('2026-12-10', '2026-12-11'), null); // past
  assert.equal(validDueDate('2027-12-12', '2026-12-11'), null); // too far
  assert.equal(validDueDate('2026-02-30', '2026-01-01'), null); // not a real date
  assert.equal(validDueDate('next friday', '2026-12-11'), null);
  assert.equal(validDueDate(null, '2026-12-11'), null);
});

test('verify keeps grounded to-dos and drops invented ones', () => {
  const raw: RawExtraction = {
    title: 'Deck for Priya and the landlord call today',
    summary: [
      { text: 'This week is a mess. [0, 1]', segment_ids: [0] },
      { text: 'I owe Priya a deck and need to call the landlord.', segment_ids: [3, 1] },
      { text: 'Cites nothing real.', segment_ids: [42] },
    ],
    todos: [
      {
        text: 'Send Priya the new deck',
        due_date: '2026-12-18',
        due_phrase: 'before Friday',
        evidence_quote: 'I really need to send Priya the new deck before Friday',
        segment_ids: [1],
      },
      {
        text: 'Book flights to Lisbon',
        due_date: null,
        due_phrase: null,
        evidence_quote: 'book flights to Lisbon',
        segment_ids: [2],
      },
      {
        text: 'Call the landlord',
        due_date: '2026-13-01',
        due_phrase: 'tomorrow',
        evidence_quote: 'I have to call the landlord tomorrow',
        segment_ids: [99, 3],
      },
    ],
  };
  const v = verify(raw, segments, '2026-12-11');
  assert.equal(v.title, 'Deck for Priya and the landlord'); // cut to 6 words
  assert.deepEqual(v.summary, [
    { text: 'This week is a mess.', start_ms: 0 },
    { text: 'I owe Priya a deck and need to call the landlord.', start_ms: 4000 },
  ]);
  assert.equal(v.dropped_todos, 1);
  assert.deepEqual(
    v.todos.map((t) => [t.text, t.due_date, t.start_ms]),
    [
      ['Send Priya the new deck', '2026-12-18', 4000],
      ['Call the landlord', null, 14500], // bad date cleared; starts at "I", after "Um,"
    ],
  );
});

test('builds segments from Deepgram utterances', () => {
  const s = segmentsFromDeepgram({
    results: {
      utterances: [
        {
          start: 0.4,
          end: 2.1,
          transcript: 'call sam tomorrow',
          words: [
            { word: 'call', punctuated_word: 'Call', start: 0.4, end: 0.8 },
            { word: 'sam', punctuated_word: 'Sam', start: 0.9, end: 1.2 },
            { word: 'tomorrow', punctuated_word: 'tomorrow.', start: 1.3, end: 2.1 },
          ],
        },
        { start: 3, end: 3.5, transcript: '', words: [] },
      ],
    },
  });
  assert.deepEqual(s, [
    {
      idx: 0,
      start_ms: 400,
      end_ms: 2100,
      text: 'Call Sam tomorrow.',
      words: [
        { w: 'Call', s: 400, e: 800 },
        { w: 'Sam', s: 900, e: 1200 },
        { w: 'tomorrow.', s: 1300, e: 2100 },
      ],
    },
  ]);
  assert.equal(transcriptForPrompt(s), '[0] 0:00 Call Sam tomorrow.');
  assert.deepEqual(segmentsFromDeepgram({}), []);
});

test('splits a ramble with no pauses into sentences', () => {
  const words = 'Okay. This week is a mess. I need to call Sam. Not sure'
    .split(' ')
    .map((w, i) => ({ word: w, punctuated_word: w, start: i, end: i + 0.5 }));
  const s = segmentsFromDeepgram({ results: { utterances: [{ start: 0, end: 12, transcript: '', words }] } });
  assert.deepEqual(
    s.map((x) => [x.idx, x.start_ms, x.text]),
    [
      [0, 0, 'Okay. This week is a mess.'],
      [1, 6000, 'I need to call Sam.'],
      [2, 11000, 'Not sure'],
    ],
  );
});

test('validates the process request body', () => {
  const good = {
    note_id: '3F2504E0-4F89-41D3-9A0C-0305E82C3301',
    time_zone: 'Europe/London',
    today: '2026-12-11',
    duration_ms: 120000,
  };
  const ok = parseProcessRequest(good);
  assert.equal(ok.ok && ok.value.note_id, '3f2504e0-4f89-41d3-9a0c-0305e82c3301');
  assert.equal(parseProcessRequest(null).ok, false);
  assert.equal(parseProcessRequest({ ...good, note_id: '../etc' }).ok, false);
  assert.equal(parseProcessRequest({ ...good, duration_ms: 30 * 60_000 }).ok, false);
  assert.equal(parseProcessRequest({ ...good, today: 'tomorrow' }).ok, false);
});
