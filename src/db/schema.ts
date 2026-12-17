import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const NOTE_STATUSES = [
  'recorded',
  'uploading',
  'transcribing',
  'extracting',
  'done',
  'failed',
] as const;

export const notes = sqliteTable('notes', {
  id: text('id').primaryKey(), // uuid made on the phone; becomes the server request key
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  durationMs: integer('duration_ms').notNull(),
  shape: text('shape', { mode: 'json' }).$type<number[]>(), // loudness over time, 0 to 1; see lib/aac.ts
  // Relative to the document directory: iOS can move the app's container on update.
  audioPath: text('audio_path').notNull(),
  status: text('status', { enum: NOTE_STATUSES }).notNull().default('recorded'),
  error: text('error'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: integer('next_attempt_at', { mode: 'timestamp_ms' }),
  title: text('title'),
  // Set when the server finished but there was nothing to summarise: 'no_speech' | 'not_summarised'
  notice: text('notice'),
});

export type Word = { w: string; s: number; e: number };

export const segments = sqliteTable(
  'segments',
  {
    noteId: text('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    idx: integer('idx').notNull(),
    startMs: integer('start_ms').notNull(),
    endMs: integer('end_ms').notNull(),
    text: text('text').notNull(),
    words: text('words', { mode: 'json' }).$type<Word[]>().notNull(),
  },
  (t) => [index('segments_note_idx').on(t.noteId, t.idx)],
);

export const summaryPoints = sqliteTable(
  'summary_points',
  {
    noteId: text('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    idx: integer('idx').notNull(),
    text: text('text').notNull(),
    startMs: integer('start_ms').notNull(),
  },
  (t) => [index('summary_note_idx').on(t.noteId, t.idx)],
);

export const todos = sqliteTable(
  'todos',
  {
    id: text('id').primaryKey(),
    noteId: text('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    idx: integer('idx').notNull(),
    text: text('text').notNull(),
    dueDate: text('due_date'), // YYYY-MM-DD
    duePhrase: text('due_phrase'),
    evidenceQuote: text('evidence_quote').notNull(),
    startMs: integer('start_ms').notNull(),
    doneAt: integer('done_at', { mode: 'timestamp_ms' }),
    snoozedUntil: text('snoozed_until'), // YYYY-MM-DD
  },
  (t) => [index('todos_note_idx').on(t.noteId), index('todos_open_idx').on(t.doneAt)],
);

export type Note = typeof notes.$inferSelect;
export type Segment = typeof segments.$inferSelect;
export type SummaryPoint = typeof summaryPoints.$inferSelect;
export type Todo = typeof todos.$inferSelect;
