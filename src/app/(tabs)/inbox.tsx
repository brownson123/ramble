import { eq, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import * as Haptics from 'expo-haptics';
import { Link } from 'expo-router';
import { useRef } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { setTodoDone, TodoCheck } from '@/components/todo-check';
import { MaxContentWidth, Spacing, type ThemeColor } from '@/constants/theme';
import { db } from '@/db/client';
import { notes, todos, type Todo } from '@/db/schema';
import { useTheme } from '@/hooks/use-theme';
import { dueLabel } from '@/lib/labels';
import { addDays, inboxSection, inboxSortKey, localDate, type InboxSection } from '@/lib/queue-rules';

type Row = Todo & { noteTitle: string | null };

const SECTIONS: { key: InboxSection; title: string }[] = [
  { key: 'today', title: 'Today' },
  { key: 'upcoming', title: 'Upcoming' },
  { key: 'someday', title: 'Someday' },
];

export default function InboxScreen() {
  const { data } = useLiveQuery(
    db
      .select({ todo: todos, noteTitle: notes.title })
      .from(todos)
      .innerJoin(notes, eq(todos.noteId, notes.id))
      .where(isNull(todos.doneAt)),
  );
  const today = localDate(new Date());
  const rows: Row[] = data
    .map((r) => ({ ...r.todo, noteTitle: r.noteTitle }))
    .sort((a, b) => inboxSortKey(a).localeCompare(inboxSortKey(b)));
  const sections = SECTIONS.map((s) => ({
    ...s,
    data: rows.filter((r) => inboxSection(r, today) === s.key),
  })).filter((s) => s.data.length > 0);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.container}>
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={
            <ThemedText type="subtitle" accessibilityRole="header">
              Inbox
            </ThemedText>
          }
          ListEmptyComponent={
            <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
              Nothing to do. To-dos from your rambles land here.
            </ThemedText>
          }
          renderSectionHeader={({ section }) => (
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionHeader}>
              {section.title}
            </ThemedText>
          )}
          renderItem={({ item }) => <InboxRow todo={item} today={today} />}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

function snooze(id: string, today: string) {
  db.update(todos)
    .set({ snoozedUntil: addDays(today, 1) })
    .where(eq(todos.id, id))
    .run();
  Haptics.selectionAsync();
}

function InboxRow({ todo, today }: { todo: Row; today: string }) {
  const theme = useTheme();
  const swipeable = useRef<SwipeableMethods>(null);
  const translation = useRef<SharedValue<number> | null>(null);
  const due = dueLabel(todo.dueDate, todo.duePhrase);
  const snoozed = todo.snoozedUntil && todo.snoozedUntil > today;

  return (
    <ReanimatedSwipeable
      ref={swipeable}
      friction={2}
      leftThreshold={80}
      rightThreshold={80}
      renderLeftActions={(_progress, t) => {
        translation.current = t;
        return <Action label="Done" color={theme.record} textColor="onRecord" align="flex-start" />;
      }}
      renderRightActions={(_progress, t) => {
        translation.current = t;
        return <Action label="Tomorrow" color={theme.textSecondary} textColor="background" align="flex-end" />;
      }}
      onSwipeableOpen={() => {
        // Positive translation = row dragged right = the "Done" panel is showing.
        if ((translation.current?.value ?? 0) > 0) setTodoDone(todo.id, true);
        else snooze(todo.id, today);
        swipeable.current?.close();
      }}>
      <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
        <TodoCheck todo={todo} onSnooze={() => snooze(todo.id, today)} />
        <View style={styles.rowText}>
          <ThemedText>{todo.text}</ThemedText>
          <View style={styles.meta}>
            {(due || snoozed) && (
              <ThemedText type="small" themeColor="textSecondary">
                {snoozed ? 'Snoozed until tomorrow' : due}
              </ThemedText>
            )}
            <Link href={{ pathname: '/note/[id]', params: { id: todo.noteId } }} asChild>
              <Pressable
                hitSlop={8}
                accessibilityRole="link"
                style={StyleSheet.flatten([styles.chip, { backgroundColor: theme.backgroundSelected }])}>
                <ThemedText type="small" numberOfLines={1}>
                  {todo.noteTitle ?? 'Untitled ramble'}
                </ThemedText>
              </Pressable>
            </Link>
          </View>
        </View>
      </View>
    </ReanimatedSwipeable>
  );
}

function Action({
  label,
  color,
  textColor,
  align,
}: {
  label: string;
  color: string;
  textColor: ThemeColor;
  align: 'flex-start' | 'flex-end';
}) {
  return (
    // Always mounted behind the row, so hide it or it's read out for every to-do.
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.action, { backgroundColor: color, alignItems: align }]}>
      <ThemedText type="smallBold" themeColor={textColor}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: {
    padding: Spacing.three,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  sectionHeader: { marginTop: Spacing.three, textTransform: 'uppercase' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1, gap: Spacing.one },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  chip: {
    flexShrink: 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: 999,
    marginLeft: 'auto',
  },
  action: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.three,
  },
  empty: { textAlign: 'center', paddingTop: Spacing.four },
});
