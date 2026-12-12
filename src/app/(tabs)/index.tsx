import { desc } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Link } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Waveform } from '@/components/waveform';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { notes, type Note } from '@/db/schema';
import { useRambleRecorder } from '@/hooks/use-ramble-recorder';
import { useTheme } from '@/hooks/use-theme';
import { STATUS_LABEL } from '@/lib/labels';
import { formatDuration, WARN_AT_MS } from '@/lib/recording-rules';

export default function HomeScreen() {
  const theme = useTheme();
  const rec = useRambleRecorder();
  const { data } = useLiveQuery(db.select().from(notes).orderBy(desc(notes.createdAt)));

  const active = rec.mode !== 'idle';
  const hint = {
    idle: 'Tap to start rambling',
    recording: rec.durationMs >= WARN_AT_MS ? 'One minute left' : 'Tap to stop',
    paused: 'Paused',
    interrupted: 'Paused by an interruption. Tap Resume to carry on.',
    saving: 'Saving…',
  }[rec.mode];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.container}>
      <FlatList
        data={data}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.recorder}>
            <ThemedText type="subtitle" style={styles.heading} accessibilityRole="header">
              Ramble
            </ThemedText>
            <Waveform levels={rec.levels} color={active ? theme.record : theme.textSecondary} />
            <ThemedText type="subtitle" style={styles.timer}>
              {formatDuration(rec.durationMs)}
            </ThemedText>

            <Pressable
              onPress={active ? rec.finish : rec.start}
              disabled={rec.mode === 'saving'}
              accessibilityRole="button"
              accessibilityLabel={active ? 'Stop recording' : 'Start recording'}
              style={({ pressed }) => [
                styles.recordButton,
                { borderColor: theme.record, opacity: pressed ? 0.7 : 1 },
              ]}>
              <View
                style={[
                  active ? styles.stopIcon : styles.recordIcon,
                  { backgroundColor: theme.record },
                ]}
              />
            </Pressable>

            <View style={styles.secondaryRow}>
              {(rec.mode === 'recording' || rec.mode === 'paused' || rec.mode === 'interrupted') && (
                <Pressable
                  onPress={rec.mode === 'recording' ? rec.pause : rec.resume}
                  accessibilityRole="button"
                  style={[styles.pill, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText type="smallBold">
                    {rec.mode === 'recording' ? 'Pause' : 'Resume'}
                  </ThemedText>
                </Pressable>
              )}
            </View>

            <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
              {hint}
            </ThemedText>
            {rec.error && (
              <ThemedText type="small" style={{ color: theme.record }} accessibilityRole="alert">
                {rec.error}
              </ThemedText>
            )}
          </View>
        }
        ListEmptyComponent={
          <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
            Your rambles will show up here.
          </ThemedText>
        }
        renderItem={({ item }) => <NoteRow note={item} />}
      />
      </SafeAreaView>
    </ThemedView>
  );
}

function NoteRow({ note }: { note: Note }) {
  const theme = useTheme();
  return (
    <Link href={{ pathname: '/note/[id]', params: { id: note.id } }} asChild>
      {/* Link asChild needs a flat style object, not an array. */}
      <Pressable style={StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }])}>
        <ThemedText numberOfLines={1}>{note.title ?? 'Untitled ramble'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {note.createdAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
          {' · '}
          {formatDuration(note.durationMs)}
        </ThemedText>
        {note.status !== 'done' && (
          <ThemedText type="small" style={{ color: note.status === 'failed' ? theme.record : theme.textSecondary }}>
            {note.error ?? STATUS_LABEL[note.status]}
          </ThemedText>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  heading: { alignSelf: 'flex-start' },
  container: { flex: 1 },
  list: {
    padding: Spacing.three,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  recorder: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.four },
  timer: { fontVariant: ['tabular-nums'] },
  recordButton: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordIcon: { width: 72, height: 72, borderRadius: 36 },
  stopIcon: { width: 36, height: 36, borderRadius: 6 },
  secondaryRow: { minHeight: 36, justifyContent: 'center' },
  pill: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.two, borderRadius: 999 },
  row: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.half },
  empty: { textAlign: 'center', paddingTop: Spacing.four },
});
