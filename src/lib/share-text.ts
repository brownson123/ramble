import { dueLabel } from './labels.ts';

// Plain text for the share sheet: the summary and to-dos, or the transcript when there's neither.
export function shareText(note: {
  title: string | null;
  summary: string[];
  todos: { text: string; dueDate: string | null; duePhrase: string | null; done: boolean }[];
  transcript: string[];
}): string {
  const todoLines = note.todos.map((t) => {
    const due = dueLabel(t.dueDate, t.duePhrase);
    return `- [${t.done ? 'x' : ' '}] ${t.text}${due ? ` (${due})` : ''}`;
  });
  const sections = [
    note.title ?? 'Untitled ramble',
    note.summary.join('\n'),
    todoLines.length ? `To-dos\n${todoLines.join('\n')}` : '',
  ];
  if (!note.summary.length && !todoLines.length) sections.push(note.transcript.join(' '));
  return sections.filter(Boolean).join('\n\n');
}
