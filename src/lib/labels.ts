import type { Note } from '@/db/schema';

export const STATUS_LABEL: Record<Note['status'], string> = {
  recorded: 'Waiting to upload',
  uploading: 'Uploading…',
  transcribing: 'Transcribing…',
  extracting: 'Summarising…',
  done: '',
  failed: 'Failed',
};

// "Fri 18 Dec · by Friday"
export function dueLabel(dueDate: string | null, duePhrase: string | null): string | null {
  const date = dueDate
    ? new Date(`${dueDate}T12:00:00`).toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : null;
  return [date, duePhrase].filter(Boolean).join(' · ') || null;
}
