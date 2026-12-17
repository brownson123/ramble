import Constants from 'expo-constants';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { deleteEverything } from '@/lib/queue';

export default function SettingsScreen() {
  const theme = useTheme();
  const [result, setResult] = useState<string | null>(null);
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  function confirmDelete() {
    Alert.alert(
      'Delete everything?',
      "This deletes every recording, transcript and to-do on this phone, and anything left on the server. You can't undo it.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: () =>
            deleteEverything().then(
              () => setResult('Everything has been deleted.'),
              (e) => setResult(`Couldn't delete everything: ${e instanceof Error ? e.message : e}`),
            ),
        },
      ],
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}>
        <ThemedText type="title" accessibilityRole="header">
          Settings
        </ThemedText>
        <View style={card}>
          <ThemedText type="heading" accessibilityRole="header">
            Record with one tap
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            Open this link from a Shortcuts “Open URLs” action and Ramble starts recording straight away. On an iPhone
            with an Action Button, you can set the button to run that shortcut.
          </ThemedText>
          <ThemedText type="code" selectable>
            ramble://record
          </ThemedText>
        </View>

        <Link href="/privacy" asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Privacy"
            style={StyleSheet.flatten([card, styles.linkRow])}>
            <ThemedText type="bold">Privacy</ThemedText>
            <Icon name="next" size={16} color={theme.textSecondary} />
          </Pressable>
        </Link>

        <Pressable accessibilityRole="button" onPress={confirmDelete} style={card}>
          <ThemedText type="bold" themeColor="warning">
            Delete everything
          </ThemedText>
        </Pressable>
        {result && (
          <ThemedText type="small" themeColor="textSecondary" accessibilityRole="alert">
            {result}
          </ThemedText>
        )}

        <ThemedText type="small" themeColor="textSecondary" style={styles.version}>
          Ramble {Constants.expoConfig?.version}
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  card: { padding: 20, borderRadius: Spacing.four, gap: Spacing.two },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  version: { paddingTop: Spacing.two },
});
