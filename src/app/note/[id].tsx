import { and, asc, eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TodoCheck } from '@/components/todo-check';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { notes, segments, summaryPoints, todos, type Note, type Segment } from '@/db/schema';
import { useTheme } from '@/hooks/use-theme';
import { dueLabel, STATUS_LABEL } from '@/lib/labels';
import { retryNote } from '@/lib/queue';
import { formatDuration } from '@/lib/recording-rules';

type Tab = 'summary' | 'todos' | 'transcript';

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useLiveQuery(db.select().from(notes).where(eq(notes.id, id)));
  const note = data[0];

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: note?.title ?? 'Untitled ramble' }} />
      {note && <NoteBody note={note} />}
    </ThemedView>
  );
}

function NoteBody({ note }: { note: Note }) {
  const file = new File(Paths.document, note.audioPath);
  const player = useAudioPlayer(file.uri, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [tab, setTab] = useState<Tab>('summary');
  const [jumpTo, setJumpTo] = useState<{ ms: number } | null>(null);

  // Tapping a summary line, to-do or transcript line plays from that moment and shows the transcript.
  function playFrom(ms: number) {
    player.seekTo(ms / 1000);
    player.play();
    setTab('transcript');
    setJumpTo({ ms });
  }

  return (
    <View style={styles.body}>
      <ThemedText type="small" themeColor="textSecondary">
        {note.createdAt.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}
      </ThemedText>
      {note.status === 'done' ? (
        <>
          {note.notice && <Notice notice={note.notice} />}
          <Tabs tab={tab} onChange={setTab} />
          <View style={styles.tabBody}>
            {tab === 'summary' && <SummaryTab noteId={note.id} onPlay={playFrom} />}
            {tab === 'todos' && <TodosTab noteId={note.id} onPlay={playFrom} />}
            {tab === 'transcript' && (
              <TranscriptTab
                noteId={note.id}
                currentMs={status.currentTime * 1000}
                jumpTo={jumpTo}
                onPlay={playFrom}
              />
            )}
          </View>
        </>
      ) : (
        <Processing note={note} />
      )}
      {file.exists ? (
        <Player player={player} status={status} fallbackSeconds={note.durationMs / 1000} />
      ) : (
        <Warning text="The audio file for this note is missing." />
      )}
    </View>
  );
}

function Processing({ note }: { note: Note }) {
  const theme = useTheme();
  const stages: Note['status'][] = ['uploading', 'transcribing', 'extracting'];
  const current = note.status === 'recorded' ? -1 : stages.indexOf(note.status);
  const canRetry = note.status === 'failed' && !note.nextAttemptAt;
  return (
    <View style={styles.processing} accessibilityLiveRegion="polite">
      {stages.map((s, i) => (
        <ThemedText
          key={s}
          themeColor={i === current ? 'text' : 'textSecondary'}
          style={{ opacity: current === -1 || i <= current ? 1 : 0.5 }}>
          {i < current ? '✓ ' : i === current ? '● ' : '○ '}
          {STATUS_LABEL[s]}
        </ThemedText>
      ))}
      {note.error && <Warning text={note.error} />}
      {canRetry && (
        <Pressable
          onPress={() => retryNote(note.id)}
          accessibilityRole="button"
          style={[styles.pill, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold">Retry</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

function Notice({ notice }: { notice: string }) {
  return (
    <Warning
      text={
        notice === 'no_speech'
          ? "Ramble didn't hear any speech in this recording."
          : "Ramble couldn't summarise this note, but the transcript is below."
      }
    />
  );
}

function Warning({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <ThemedText type="small" style={{ color: theme.record }} accessibilityRole="alert">
      {text}
    </ThemedText>
  );
}

function Tabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const theme = useTheme();
  const items: [Tab, string][] = [
    ['summary', 'Summary'],
    ['todos', 'To-dos'],
    ['transcript', 'Transcript'],
  ];
  return (
    <View style={[styles.tabs, { backgroundColor: theme.backgroundElement }]} accessibilityRole="tablist">
      {items.map(([key, label]) => (
        <Pressable
          key={key}
          onPress={() => onChange(key)}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === key }}
          style={[styles.tab, tab === key && { backgroundColor: theme.background }]}>
          <ThemedText type="smallBold" themeColor={tab === key ? 'text' : 'textSecondary'}>
            {label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

function TimeChip({ ms }: { ms: number }) {
  return (
    <ThemedText type="code" themeColor="textSecondary">
      {formatDuration(ms)}
    </ThemedText>
  );
}

function SummaryTab({ noteId, onPlay }: { noteId: string; onPlay: (ms: number) => void }) {
  const theme = useTheme();
  const { data } = useLiveQuery(
    db.select().from(summaryPoints).where(eq(summaryPoints.noteId, noteId)).orderBy(asc(summaryPoints.idx)),
  );
  if (data.length === 0) return <Empty text="No summary for this note." />;
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {data.map((p) => (
        <Pressable
          key={p.idx}
          onPress={() => onPlay(p.startMs)}
          accessibilityRole="button"
          accessibilityHint="Plays the recording from here"
          style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText>{p.text}</ThemedText>
          <TimeChip ms={p.startMs} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

function TodosTab({ noteId, onPlay }: { noteId: string; onPlay: (ms: number) => void }) {
  const theme = useTheme();
  const { data } = useLiveQuery(db.select().from(todos).where(and(eq(todos.noteId, noteId))).orderBy(asc(todos.idx)));
  if (data.length === 0) return <Empty text="No to-dos in this ramble." />;
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {data.map((t) => {
        const due = dueLabel(t.dueDate, t.duePhrase);
        return (
          <View key={t.id} style={[styles.card, styles.todoRow, { backgroundColor: theme.backgroundElement }]}>
            <TodoCheck todo={t} />
            <Pressable
              style={styles.todoText}
              onPress={() => onPlay(t.startMs)}
              accessibilityRole="button"
              accessibilityHint="Plays the moment you said it">
              <ThemedText
                style={t.doneAt ? { textDecorationLine: 'line-through', opacity: 0.5 } : undefined}>
                {t.text}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                “{t.evidenceQuote}”
              </ThemedText>
              <View style={styles.meta}>
                {due && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {due}
                  </ThemedText>
                )}
                <View style={styles.chipEnd}>
                  <TimeChip ms={t.startMs} />
                </View>
              </View>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

function TranscriptTab({
  noteId,
  currentMs,
  jumpTo,
  onPlay,
}: {
  noteId: string;
  currentMs: number;
  jumpTo: { ms: number } | null;
  onPlay: (ms: number) => void;
}) {
  const { data } = useLiveQuery(
    db.select().from(segments).where(eq(segments.noteId, noteId)).orderBy(asc(segments.idx)),
  );
  const list = useRef<FlatList<Segment>>(null);
  const hasData = data.length > 0;

  // Scroll to the segment that was just jumped to.
  useEffect(() => {
    if (!jumpTo || !hasData) return;
    const index = Math.max(0, data.findLastIndex((s) => s.startMs <= jumpTo.ms));
    list.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo, hasData]);

  if (data.length === 0) return <Empty text="No transcript for this note." />;
  return (
    <FlatList
      ref={list}
      data={data}
      keyExtractor={(s) => String(s.idx)}
      contentContainerStyle={styles.list}
      onScrollToIndexFailed={({ index }) =>
        setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.3 }), 100)
      }
      renderItem={({ item }) => (
        <SegmentRow
          segment={item}
          activeWord={
            currentMs >= item.startMs && currentMs <= item.endMs + 300
              ? item.words.findLastIndex((w) => w.s <= currentMs)
              : -1
          }
          onPlay={onPlay}
        />
      )}
    />
  );
}

function SegmentRow({
  segment,
  activeWord,
  onPlay,
}: {
  segment: Segment;
  activeWord: number;
  onPlay: (ms: number) => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={() => onPlay(segment.startMs)} style={styles.segment} accessibilityRole="button">
      <TimeChip ms={segment.startMs} />
      <ThemedText style={styles.segmentText}>
        {segment.words.map((w, i) => (
          <Text
            key={i}
            style={
              i === activeWord
                ? { backgroundColor: theme.record, color: '#fff', borderRadius: 3 }
                : undefined
            }>
            {w.w}
            {i < segment.words.length - 1 ? ' ' : ''}
          </Text>
        ))}
      </ThemedText>
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
      {text}
    </ThemedText>
  );
}

function Player({
  player,
  status,
  fallbackSeconds,
}: {
  player: AudioPlayer;
  status: ReturnType<typeof useAudioPlayerStatus>;
  fallbackSeconds: number;
}) {
  const theme = useTheme();
  const [trackWidth, setTrackWidth] = useState(1);
  // Status duration is 0 until the file loads; the saved duration is right from the start.
  const duration = status.duration || fallbackSeconds;
  const progress = duration > 0 ? Math.min(1, status.currentTime / duration) : 0;

  function toggle() {
    if (status.playing) return player.pause();
    if (status.didJustFinish || status.currentTime >= duration - 0.05) player.seekTo(0);
    player.play();
  }

  return (
    <View style={[styles.player, { backgroundColor: theme.backgroundElement }]}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause' : 'Play'}
        style={[styles.playButton, { backgroundColor: theme.text }]}>
        <ThemedText style={{ color: theme.background }}>{status.playing ? '❚❚' : '▶'}</ThemedText>
      </Pressable>
      <View style={styles.trackColumn}>
        <Pressable
          onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
          onPress={(e) => player.seekTo((e.nativeEvent.locationX / trackWidth) * duration)}
          hitSlop={12}
          accessibilityRole="adjustable"
          accessibilityLabel="Playback position"
          accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(status.currentTime) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            player.seekTo(Math.max(0, status.currentTime + (e.nativeEvent.actionName === 'increment' ? 10 : -10)))
          }>
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
            <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: theme.text }]} />
          </View>
        </Pressable>
        <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
          {formatDuration(status.currentTime * 1000)} / {formatDuration(duration * 1000)}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    flex: 1,
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  tabs: { flexDirection: 'row', borderRadius: Spacing.three, padding: Spacing.one },
  tab: { flex: 1, alignItems: 'center', paddingVertical: Spacing.two, borderRadius: Spacing.two },
  tabBody: { flex: 1 },
  list: { gap: Spacing.two, paddingBottom: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  todoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  todoText: { flex: 1, gap: Spacing.one },
  meta: { flexDirection: 'row' },
  chipEnd: { marginLeft: 'auto' },
  segment: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.one },
  segmentText: { flex: 1 },
  processing: { gap: Spacing.two, paddingVertical: Spacing.three },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  empty: { textAlign: 'center', paddingTop: Spacing.four },
  player: {
    marginBottom: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  playButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackColumn: { flex: 1, gap: Spacing.one },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%' },
  time: { fontVariant: ['tabular-nums'] },
});
