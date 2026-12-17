import { eq } from 'drizzle-orm';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { db } from '@/db/client';
import { todos, type Todo } from '@/db/schema';
import { useTheme } from '@/hooks/use-theme';

export function setTodoDone(id: string, done: boolean) {
  db.update(todos)
    .set({ doneAt: done ? new Date() : null })
    .where(eq(todos.id, id))
    .run();
  if (done) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

export function TodoCheck({ todo, onSnooze }: { todo: Todo; onSnooze?: () => void }) {
  const theme = useTheme();
  const done = !!todo.doneAt;
  return (
    <Pressable
      onPress={() => setTodoDone(todo.id, !done)}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={todo.text}
      // Screen readers can't swipe the row, so the checkbox carries its other action.
      accessibilityActions={onSnooze && [{ name: 'snooze', label: 'Snooze until tomorrow' }]}
      onAccessibilityAction={onSnooze}
      style={[
        styles.box,
        { borderColor: done ? theme.record : theme.textSecondary, backgroundColor: done ? theme.record : 'transparent' },
      ]}>
      {done && (
        <ThemedText allowFontScaling={false} themeColor="onRecord" style={styles.tick}>
          ✓
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 16 },
});
