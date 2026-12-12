// Pure rules for the processing queue and the inbox. No imports, so `node --test` runs them directly.

// Automatic retries, then the note waits for the user to tap Retry.
export const RETRY_DELAYS_MS = [2_000, 10_000, 60_000, 300_000];

export function retryDelay(attempts: number): number | null {
  return attempts >= 1 && attempts <= RETRY_DELAYS_MS.length ? RETRY_DELAYS_MS[attempts - 1] : null;
}

export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

export type InboxSection = 'today' | 'upcoming' | 'someday';

// Today = due today, overdue, or snoozed until today. Upcoming = due (or snoozed until) later.
// Someday = no date at all. Snoozing pushes a to-do to the later of its due date and the snooze date.
export function inboxSection(
  todo: { dueDate: string | null; snoozedUntil: string | null },
  today: string,
): InboxSection {
  const dates = [todo.dueDate, todo.snoozedUntil].filter((d): d is string => !!d);
  if (dates.length === 0) return 'someday';
  const effective = dates.sort().at(-1)!;
  return effective <= today ? 'today' : 'upcoming';
}

// Sort key inside a section: earliest date first, undated last, then by text.
export function inboxSortKey(todo: { dueDate: string | null; snoozedUntil: string | null; text: string }) {
  const dates = [todo.dueDate, todo.snoozedUntil].filter(Boolean).sort();
  return `${dates.at(-1) ?? '9999-12-31'} ${todo.text.toLowerCase()}`;
}
