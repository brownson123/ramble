import { asc, eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TodoCheck } from '@/components/todo-check';
import { TypeOut } from '@/components/type-out';
import { Voiceprint } from '@/components/voiceprint';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { notes, segments, summaryPoints, todos, type Note, type Segment } from '@/db/schema';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { dueLabel, STATUS_LABEL } from '@/lib/labels';
import { deleteNote, retryNote } from '@/lib/queue';
import { formatDuration } from '@/lib/recording-rules';
import { shareText } from '@/lib/share-text';

type Tab = 'summary' | 'todos' | 'transcript';

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useLiveQuery(db.select().from(notes).where(eq(notes.id, id)));
  const note = data[0];

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ headerRight: note && (() => <NoteActions note={note} />) }} />
      {note && <NoteBody note={note} />}
    </ThemedView>
  );
}

function NoteActions({ note }: { note: Note }) {
  const theme = useTheme();
  function share() {
    const todoRows = db.select().from(todos).where(eq(todos.noteId, note.id)).orderBy(asc(todos.idx)).all();
    const message = shareText({
      title: note.title,
      summary: db
        .select()
        .from(summaryPoints)
        .where(eq(summaryPoints.noteId, note.id))
        .orderBy(asc(summaryPoints.idx))
        .all()
        .map((p) => p.text),
      todos: todoRows.map((t) => ({ ...t, done: !!t.doneAt })),
      transcript: db
        .select()
        .from(segments)
        .where(eq(segments.noteId, note.id))
        .orderBy(asc(segments.idx))
        .all()
        .map((s) => s.text),
    });
    Share.share({ message }).catch(() => {}); // closing the sheet isn't an error worth showing
  }
  function confirmDelete() {
    Alert.alert('Delete this note?', "The recording, transcript and to-dos will be deleted. You can't undo it.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete note',
        style: 'destructive',
        onPress: () => {
          router.back();
          deleteNote(note);
        },
      },
    ]);
  }
  return (
    <View style={styles.actions}>
      <Pressable onPress={confirmDelete} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete this note">
        <Icon name="delete" size={21} color={theme.text} />
      </Pressable>
      {note.status === 'done' && (
        <Pressable onPress={share} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share this note">
          <Icon name="share" size={21} color={theme.text} />
        </Pressable>
      )}
    </View>
  );
}

function NoteBody({ note }: { note: Note }) {
  const file = new File(Paths.document, note.audioPath);
  const player = useAudioPlayer(file.uri, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [tab, setTab] = useState<Tab>('summary');
  const [jumpTo, setJumpTo] = useState<{ ms: number } | null>(null);

  // Animate the result in only if it arrives while you're watching, and only the first time it's shown.
  const [watching, setWatching] = useState(note.status !== 'done');
  const reveal = watching && note.status === 'done';
  useEffect(() => {
    if (reveal) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [reveal]);

  function changeTab(next: Tab) {
    setTab(next);
    if (tab === 'transcript' || next === 'summary') setWatching(false);
  }

  // Tapping a summary line, to-do or transcript line plays from that moment and shows the transcript.
  function playFrom(ms: number) {
    player.seekTo(ms / 1000);
    player.play();
    changeTab('transcript');
    setJumpTo({ ms });
  }

  return (
    <View style={styles.body}>
      <View style={styles.heading}>
        <ThemedText type="title" numberOfLines={3} accessibilityRole="header">
          {note.title ?? 'Untitled ramble'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {note.createdAt.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}
        </ThemedText>
      </View>
      {note.status === 'done' ? (
        <>
          {note.notice && <Notice notice={note.notice} />}
          <Tabs tab={tab} onChange={changeTab} />
          <View style={styles.tabBody}>
            {tab === 'summary' && <SummaryTab noteId={note.id} reveal={reveal} onPlay={playFrom} />}
            {tab === 'todos' && <TodosTab noteId={note.id} reveal={reveal} onPlay={playFrom} />}
            {tab === 'transcript' && (
              <Animated.View entering={reveal ? FadeIn.duration(600) : undefined} style={styles.tabBody}>
                <TranscriptTab
                  noteId={note.id}
                  currentMs={status.currentTime > 0 ? status.currentTime * 1000 : -1} // nothing lit until it plays
                  jumpTo={jumpTo}
                  onPlay={playFrom}
                />
              </Animated.View>
            )}
          </View>
        </>
      ) : (
        <Processing note={note} />
      )}
      {file.exists ? (
        <Player note={note} player={player} status={status} />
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
        <View
          key={s}
          accessible
          accessibilityLabel={`${STATUS_LABEL[s]}, ${i < current ? 'done' : i === current ? 'in progress' : 'waiting'}`}
          style={styles.stage}>
          <ThemedText type="heading" themeColor={i === current ? 'text' : 'textSecondary'}>
            {STATUS_LABEL[s]}
          </ThemedText>
          {i < current && <Icon name="check" size={18} color={theme.textSecondary} />}
        </View>
      ))}
      {note.error && <Warning text={note.error} />}
      {canRetry && (
        <Pressable
          onPress={() => retryNote(note.id)}
          accessibilityRole="button"
          style={[styles.pill, { backgroundColor: theme.text }]}>
          <ThemedText type="bold" themeColor="background">
            Retry
          </ThemedText>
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
  return (
    <ThemedText type="small" themeColor="warning" accessibilityRole="alert">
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
          style={[styles.tab, tab === key && { backgroundColor: theme.text }]}>
          <ThemedText
            type="smallBold"
            maxFontSizeMultiplier={1.3} // any bigger and “Transcript” splits across lines
            themeColor={tab === key ? 'background' : 'textSecondary'}>
            {label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

// Every tab keeps the time something was said in the same left-hand column.
function Said({ ms }: { ms: number }) {
  return (
    <ThemedText type="time" themeColor="textSecondary" maxFontSizeMultiplier={1.4} style={styles.said}>
      {formatDuration(ms)}
    </ThemedText>
  );
}

function SummaryTab({ noteId, reveal, onPlay }: { noteId: string; reveal: boolean; onPlay: (ms: number) => void }) {
  const { data, updatedAt } = useLiveQuery(
    db.select().from(summaryPoints).where(eq(summaryPoints.noteId, noteId)).orderBy(asc(summaryPoints.idx)),
  );
  if (data.length === 0) return updatedAt ? <Empty text="No summary for this note." /> : null;
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {data.map((p, i) => (
        <Pressable
          key={p.idx}
          onPress={() => onPlay(p.startMs)}
          accessibilityRole="button"
          accessibilityHint="Plays the recording from here"
          style={styles.row}>
          <Said ms={p.startMs} />
          <View style={styles.rowText}>
            {reveal ? (
              <TypeOut text={p.text} delayMs={i * 500} />
            ) : (
              <ThemedText type="heading">{p.text}</ThemedText>
            )}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function TodosTab({ noteId, reveal, onPlay }: { noteId: string; reveal: boolean; onPlay: (ms: number) => void }) {
  const today = useToday();
  const { data, updatedAt } = useLiveQuery(
    db.select().from(todos).where(eq(todos.noteId, noteId)).orderBy(asc(todos.idx)),
  );
  if (data.length === 0) return updatedAt ? <Empty text="No to-dos in this ramble." /> : null;
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {data.map((t, i) => {
        const due = dueLabel(t.dueDate, t.duePhrase, today);
        return (
          <Animated.View
            key={t.id}
            entering={reveal ? FadeInUp.delay(i * 120).springify() : undefined}
            style={[styles.row, styles.todoRow]}>
            <View style={styles.said}>
              <TodoCheck todo={t} />
            </View>
            <Pressable
              style={styles.rowText}
              onPress={() => onPlay(t.startMs)}
              accessibilityRole="button"
              accessibilityHint="Plays the moment you said it">
              <ThemedText type="bold" style={t.doneAt && styles.done}>
                {t.text}
              </ThemedText>
              {due && <ThemedText type="small">{due}</ThemedText>}
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={3}>
                {formatDuration(t.startMs)} “{t.evidenceQuote}”
              </ThemedText>
            </Pressable>
          </Animated.View>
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
  const { data, updatedAt } = useLiveQuery(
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

  if (data.length === 0) return updatedAt ? <Empty text="No transcript for this note." /> : null;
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
    <Pressable onPress={() => onPlay(segment.startMs)} style={styles.row} accessibilityRole="button">
      <Said ms={segment.startMs} />
      <ThemedText style={styles.rowText}>
        {segment.words.map((w, i) => (
          <Text key={i}>
            <Text style={i === activeWord ? { backgroundColor: theme.live, color: theme.onLive } : undefined}>{w.w}</Text>{' '}
          </Text>
        ))}
      </ThemedText>
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <ThemedText themeColor="textSecondary" style={styles.empty}>
      {text}
    </ThemedText>
  );
}

// Turns red while it plays, like the recording screen. The rings mark where each to-do was said.
function Player({
  note,
  player,
  status,
}: {
  note: Note;
  player: AudioPlayer;
  status: ReturnType<typeof useAudioPlayerStatus>;
}) {
  const theme = useTheme();
  const { data: marks } = useLiveQuery(db.select().from(todos).where(eq(todos.noteId, note.id)));
  const [width, setWidth] = useState(1);
  const [dragged, setDragged] = useState<number | null>(null); // 0 to 1, while a finger is down
  // Status duration is 0 until the file loads; the saved duration is right from the start.
  const duration = status.duration || note.durationMs / 1000;
  const progress = dragged ?? (duration > 0 ? Math.min(1, status.currentTime / duration) : 0);
  const ink = status.playing ? theme.onLive : theme.text;

  function toggle() {
    if (status.playing) return player.pause();
    if (status.didJustFinish || status.currentTime >= duration - 0.05) player.seekTo(0);
    player.play();
  }

  const touched = (e: GestureResponderEvent) => Math.min(1, Math.max(0, e.nativeEvent.locationX / width));
  const drag = (e: GestureResponderEvent) => setDragged(touched(e));

  return (
    <Animated.View
      style={[
        styles.player,
        { backgroundColor: status.playing ? theme.live : theme.backgroundElement },
        { transitionProperty: 'backgroundColor', transitionDuration: 250 },
      ]}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause' : 'Play'}
        style={({ pressed }) => [styles.playButton, { backgroundColor: ink, opacity: pressed ? 0.7 : 1 }]}>
        <Icon
          name={status.playing ? 'pause' : 'play'}
          size={22}
          color={status.playing ? theme.live : theme.background}
        />
      </Pressable>
      <View style={styles.scrubber}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={drag}
          onResponderMove={drag}
          onResponderRelease={(e) => {
            player.seekTo(touched(e) * duration).finally(() => setDragged(null));
          }}
          onResponderTerminate={() => setDragged(null)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Playback position"
          accessibilityValue={{ text: `${formatDuration(status.currentTime * 1000)} of ${formatDuration(duration * 1000)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            player.seekTo(Math.max(0, status.currentTime + (e.nativeEvent.actionName === 'increment' ? 10 : -10)))
          }>
          <View style={styles.marks} pointerEvents="none">
            {marks.map((t) => (
              <View
                key={t.id}
                style={[
                  styles.mark,
                  { left: `${Math.min(100, (t.startMs / 10 / duration))}%`, borderColor: ink },
                  t.doneAt && { backgroundColor: ink },
                ]}
              />
            ))}
          </View>
          <Voiceprint
            shape={note.shape}
            height={40}
            color={status.playing ? 'rgba(255,255,255,0.4)' : theme.shape}
            playedColor={ink}
            progress={progress}
          />
        </View>
        <View style={styles.times}>
          <ThemedText type="time" maxFontSizeMultiplier={1.4} style={{ color: ink }}>
            {formatDuration(progress * duration * 1000)}
          </ThemedText>
          <ThemedText type="time" maxFontSizeMultiplier={1.4} style={{ color: ink }}>
            {formatDuration(duration * 1000)}
          </ThemedText>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  actions: { flexDirection: 'row', gap: Spacing.four, paddingHorizontal: Spacing.two },
  heading: { gap: Spacing.two },
  tabs: { flexDirection: 'row', borderRadius: 999, padding: Spacing.one },
  tab: { flex: 1, alignItems: 'center', paddingVertical: Spacing.two, borderRadius: 999 },
  tabBody: { flex: 1 },
  list: { paddingBottom: Spacing.four },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two, paddingVertical: 10 },
  todoRow: { alignItems: 'flex-start' }, // a checkbox has no text baseline to line up with
  said: { minWidth: 40 },
  rowText: { flex: 1, gap: Spacing.half },
  done: { textDecorationLine: 'line-through', opacity: 0.6 },
  processing: { flex: 1, gap: Spacing.two },
  stage: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pill: {
    alignSelf: 'flex-start',
    marginTop: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: 12,
    borderRadius: 999,
  },
  empty: { paddingTop: Spacing.two },
  player: {
    marginHorizontal: -Spacing.two,
    marginBottom: Spacing.five,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 32,
  },
  playButton: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  scrubber: { flex: 1, gap: Spacing.one },
  marks: { height: 12 },
  mark: { position: 'absolute', width: 9, height: 9, borderRadius: 5, borderWidth: 2, marginLeft: -4 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
});
