// Turns a Deepgram response into numbered segments with word timings (all times in ms).

export type Word = { w: string; s: number; e: number };
export type Segment = { idx: number; start_ms: number; end_ms: number; text: string; words: Word[] };

type DeepgramWord = { word: string; punctuated_word?: string; start: number; end: number };
export type DeepgramResponse = {
  metadata?: { duration?: number };
  results?: {
    utterances?: { start: number; end: number; transcript: string; words?: DeepgramWord[] }[];
  };
};

const ms = (seconds: number) => Math.round(seconds * 1000);

export function segmentsFromDeepgram(res: DeepgramResponse): Segment[] {
  const utterances = (res.results?.utterances ?? []).filter((u) => u.words && u.words.length > 0);
  return utterances.map((u, idx) => {
    const words = u.words!.map((w) => ({ w: w.punctuated_word ?? w.word, s: ms(w.start), e: ms(w.end) }));
    return {
      idx,
      start_ms: words[0].s,
      end_ms: words[words.length - 1].e,
      // Built from the words so the text always matches what gets highlighted.
      text: words.map((w) => w.w).join(' '),
      words,
    };
  });
}

export function formatTime(msValue: number): string {
  const total = Math.floor(msValue / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// What the model sees: "[3] 1:05 I really need to send Priya the deck."
export function transcriptForPrompt(segments: Segment[]): string {
  return segments.map((s) => `[${s.idx}] ${formatTime(s.start_ms)} ${s.text}`).join('\n');
}
