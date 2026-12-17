import { desc, eq, exists, or, sql } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { use, useEffect, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SetOnAir } from './_layout';
import { Icon } from '@/components/icon';
import { OnAir } from '@/components/on-air';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Voiceprint } from '@/components/voiceprint';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { notes, segments, type Note } from '@/db/schema';
import { useRambleRecorder } from '@/hooks/use-ramble-recorder';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { noteDate, STATUS_LABEL } from '@/lib/labels';
import { formatDuration } from '@/lib/recording-rules';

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
  const today = useToday();
  // Once it's saved, go and watch it get sorted.
  const openNote = (id: string) => router.push({ pathname: '/note/[id]', params: { id } });
  const rec = useRambleRecorder(openNote);
  const active = rec.mode !== 'idle';
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const search = query.trim();
  const { data, updatedAt } = useLiveQuery(notesMatching(search), [search]);
  // The record button folds away while searching, or the keyboard would cover the results.
  const searching = searchFocused || query !== '';

  const setOnAir = use(SetOnAir);
  useEffect(() => setOnAir(active), [active, setOnAir]);

  // The red floods out from the middle of the record button.
  const button = useRef<ComponentRef<typeof View>>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  function start() {
    Keyboard.dismiss();
    button.current?.measureInWindow((x, y, w, h) => setOrigin({ x: x + w / 2, y: y + h / 2 }));
    rec.start();
  }

  // Set by ramble://record (see record.tsx). Ignored if a recording is already running.
  const { record } = useLocalSearchParams<{ record?: string }>();
  useEffect(() => {
    if (!record) return;
    router.setParams({ record: undefined });
    if (!active) start();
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

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.container}>
        <FlatList
          data={data}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic" // lets the last rows scroll clear of the tab bar
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <ThemedText type="title" accessibilityRole="header">
                  Ramble
                </ThemedText>
                <Link href="/settings" asChild>
                  <Pressable hitSlop={12} accessibilityRole="button" accessibilityLabel="Settings">
                    <Icon name="settings" size={24} color={theme.textSecondary} />
                  </Pressable>
                </Link>
              </View>

              {!searching && (
                <View style={styles.recorder}>
                  <Pressable
                    ref={button}
                    onPress={start}
                    accessibilityRole="button"
                    accessibilityLabel="Start recording"
                    style={({ pressed }) => [
                      styles.recordButton,
                      { backgroundColor: theme.backgroundElement },
                      pressed && { transform: [{ scale: 0.95 }] },
                    ]}>
                    <View style={[styles.recordDisc, { backgroundColor: theme.live }]}>
                      {GLYPH.map((height, i) => (
                        <View key={i} style={[styles.glyphBar, { height, backgroundColor: theme.onLive }]} />
                      ))}
                    </View>
                  </Pressable>
                  {rec.error ? (
                    <ThemedText themeColor="warning" style={styles.hint} accessibilityRole="alert">
                      {rec.error}
                    </ThemedText>
                  ) : (
                    <ThemedText themeColor="textSecondary" style={styles.hint}>
                      Tap and start talking
                    </ThemedText>
                  )}
                  {__DEV__ && (
                    <Pressable onPress={addSample} accessibilityRole="button" hitSlop={12}>
                      <ThemedText type="smallBold" style={styles.underline}>
                        Use sample audio
                      </ThemedText>
                    </Pressable>
                  )}
                </View>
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
                    selectionColor={theme.live}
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
                      <ThemedText type="bold">Cancel</ThemedText>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            updatedAt ? (
              <ThemedText themeColor="textSecondary" style={styles.empty}>
                {search
                  ? `No rambles mention “${search}”.`
                  : "Say whatever's on your mind, in any order. You'll get back a summary and a list of to-dos."}
              </ThemedText>
            ) : undefined
          }
          renderItem={({ item }) => <NoteRow note={item} today={today} />}
        />
      </SafeAreaView>
      <OnAir rec={rec} origin={origin} />
    </ThemedView>
  );
}

function NoteRow({ note, today }: { note: Note; today: string }) {
  const theme = useTheme();
  const working = note.status !== 'done' && note.status !== 'failed' && !note.error;
  return (
    <Link href={{ pathname: '/note/[id]', params: { id: note.id } }} asChild>
      {/* Link asChild needs a flat style object, not an array or a function. */}
      <Pressable style={styles.row}>
        <ThemedText type="heading" numberOfLines={2}>
          {note.title ?? 'Untitled ramble'}
        </ThemedText>
        <Animated.View style={working && styles.pulse}>
          <Voiceprint shape={note.shape} height={36} color={theme.shape} />
        </Animated.View>
        <View style={styles.meta}>
          {note.status === 'done' ? (
            <ThemedText type="small" themeColor="textSecondary">
              {noteDate(note.createdAt, today)}
            </ThemedText>
          ) : (
            <ThemedText
              type="small"
              themeColor={note.status === 'failed' ? 'warning' : 'textSecondary'}
              style={styles.status}>
              {note.error ?? STATUS_LABEL[note.status]}
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary" style={styles.duration}>
            {formatDuration(note.durationMs)}
          </ThemedText>
        </View>
      </Pressable>
    </Link>
  );
}

const GLYPH = [22, 46, 70, 34, 52]; // the voice half of the app icon

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { gap: Spacing.four, paddingBottom: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recorder: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.three },
  recordButton: { padding: 16, borderRadius: 104 },
  recordDisc: {
    width: 176,
    height: 176,
    borderRadius: 88,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  glyphBar: { width: 10, borderRadius: 5 },
  hint: { textAlign: 'center' },
  underline: { textDecorationLine: 'underline' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  search: { flex: 1, minHeight: 48, paddingHorizontal: Spacing.three, borderRadius: 24, fontSize: 17 },
  row: { paddingVertical: Spacing.three, gap: Spacing.two },
  pulse: {
    animationName: { from: { opacity: 1 }, to: { opacity: 0.35 } },
    animationDuration: 900,
    animationDirection: 'alternate',
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
  },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  status: { flexShrink: 1 },
  duration: { fontVariant: ['tabular-nums'] },
  empty: { textAlign: 'center', paddingHorizontal: Spacing.three },
});
