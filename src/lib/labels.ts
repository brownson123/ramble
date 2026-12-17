import type { Note } from '@/db/schema';
import { addDays, localDate } from './queue-rules.ts';

export const STATUS_LABEL: Record<Note['status'], string> = {
  recorded: 'Waiting to upload',
  uploading: 'Uploading',
  transcribing: 'Transcribing',
  extracting: 'Summarising',
  done: '',
  failed: 'Failed',
};

// "Due tomorrow", "Was due Wed, Dec 16". Without a date, whatever was said ("before the trip").
// Never shows a spoken "tomorrow" next to a date: by the next day it would be wrong.
// Leave out `today` for text that will be read later, to always get the date itself.
export function dueLabel(dueDate: string | null, duePhrase: string | null, today?: string): string | null {
  if (!dueDate) return duePhrase;
  if (dueDate === today) return 'Due today';
  if (today && dueDate === addDays(today, 1)) return 'Due tomorrow';
  const date = new Date(`${dueDate}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${today && dueDate < today ? 'Was due' : 'Due'} ${date}`;
}

// "Today, 3:30 PM", "Yesterday, 9:05 AM", "Dec 12", "Dec 12, 2025"
export function noteDate(createdAt: Date, today: string): string {
  const day = localDate(createdAt);
  const time = createdAt.toLocaleTimeString(undefined, { timeStyle: 'short' });
  if (day === today) return `Today, ${time}`;
  if (day === addDays(today, -1)) return `Yesterday, ${time}`;
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return createdAt.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
}
