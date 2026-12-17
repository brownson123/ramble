import { desc, eq, exists, or, sql } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Waveform } from '@/components/waveform';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { notes, segments, type Note } from '@/db/schema';
import { useRambleRecorder } from '@/hooks/use-ramble-recorder';
import { useTheme } from '@/hooks/use-theme';
import { STATUS_LABEL } from '@/lib/labels';
import { formatDuration, WARN_AT_MS } from '@/lib/recording-rules';

// shortcut: scans every transcript on each keystroke; switch to SQLite FTS5 if it gets slow (thousands of notes).
function notesMatching(search: string) {
  const contains = (column: typeof notes.title | typeof segments.text) =>
    sql`instr(lower(${column}), ${search.toLowerCase()}) > 0`;
  const inTranscript = db
    .select({ one: sql`1` })
    .from(segments)
    .where(sql`${eq(segments.noteId, notes.id)} and ${contains(segments.text)}`);
  return db
    .select()
    .from(notes)
    .where(search ? or(contains(notes.title), exists(inTranscript)) : undefined)
    .orderBy(desc(notes.createdAt));
}

export default function HomeScreen() {
  const theme = useTheme();
  // Once it's saved, go and watch it get sorted.
  const openNote = (id: string) => router.push({ pathname: '/note/[id]', params: { id } });
  const rec = useRambleRecorder(openNote);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const search = query.trim();
  const { data, updatedAt } = useLiveQuery(notesMatching(search), [search]);

  // Set by ramble://record (see record.tsx). Ignored if a recording is already running.
  const { record } = useLocalSearchParams<{ record?: string }>();
  useEffect(() => {
    if (!record) return;
    router.setParams({ record: undefined });
    if (rec.mode === 'idle') rec.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record]);

  async function addSample() {
    // Must stay inside this exact block: that's what keeps the sample audio out of release builds.
    if (__DEV__) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { addSampleRamble } = require('@/lib/sample-audio') as typeof import('@/lib/sample-audio');
      const id = await addSampleRamble();
      if (id) openNote(id);
    }
  }

  const active = rec.mode !== 'idle';
  // The recorder folds away while searching, or the keyboard would cover the results.
  const searching = !active && (searchFocused || query !== '');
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
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        ListHeaderComponent={
          <View style={styles.recorder}>
            <View style={styles.titleRow}>
              <ThemedText type="subtitle" accessibilityRole="header">
                Ramble
              </ThemedText>
              {/* Hidden while recording: Settings can delete everything. */}
              {!active && (
                <Link href="/settings" asChild>
                  <Pressable hitSlop={12} accessibilityRole="button" accessibilityLabel="Settings">
                    <SymbolView
                      name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
                      tintColor={theme.textSecondary}
                      size={26}
                    />
                  </Pressable>
                </Link>
              )}
            </View>
            {!searching && (
              <>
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
                {__DEV__ && !active && (
                  <Pressable
                    onPress={addSample}
                    accessibilityRole="button"
                    style={[styles.pill, { backgroundColor: theme.backgroundElement }]}>
                    <ThemedText type="smallBold">Use sample audio</ThemedText>
                  </Pressable>
                )}
              </>
            )}
            {(data.length > 0 || searching) && (
              <View style={styles.searchRow}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  placeholder="Search your rambles"
                  placeholderTextColor={theme.textSecondary}
                  accessibilityLabel="Search your rambles"
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                  autoCorrect={false}
                  style={[styles.search, { backgroundColor: theme.backgroundElement, color: theme.text }]}
                />
                {searching && (
                  <Pressable
                    onPress={() => {
                      setQuery('');
                      Keyboard.dismiss();
                    }}
                    hitSlop={12}
                    accessibilityRole="button">
                    <ThemedText type="smallBold">Cancel</ThemedText>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          updatedAt ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
              {search ? `No rambles mention “${search}”.` : 'Your rambles will show up here.'}
            </ThemedText>
          ) : undefined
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
  titleRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  searchRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  search: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
    fontSize: 16,
  },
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
