import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';

// Keep this true: it describes what supabase/functions, the queue and lib/crash-reports.ts actually do.
const SECTIONS: [string, string][] = [
  [
    'Your notes live on your phone',
    "Recordings, transcripts, summaries and to-dos are stored in the app on this phone. There's no account to make, and Ramble doesn't sync or back them up. Deleting the app deletes them.",
  ],
  [
    'What leaves your phone',
    "To turn a recording into a note, Ramble uploads it to its server, which runs on Supabase. The audio goes to Deepgram to be transcribed, and the transcript goes to Google's Gemini to write the summary and to-dos. Your phone is identified only by a random ID.",
  ],
  // Only true on Gemini's free tier. Remove it, and fix the section above, when SUMMARY_MODEL moves to a paid model.
  [
    "Don't record anything private yet",
    "This is a test version that uses Gemini's free plan. Google can use your transcripts to improve its products, and people there may read them.",
  ],
  [
    'What the server keeps',
    "The uploaded audio is deleted once it's been transcribed. The finished note is kept for up to 7 days so your phone can collect it, and then it's deleted. Ramble tells Deepgram not to use your audio to train its models.",
  ],
  [
    'Crash reports',
    'If Ramble crashes, it may send a technical report to Sentry so the bug can be fixed. Reports never include your recordings, transcripts or to-dos.',
  ],
  [
    'Deleting your data',
    "Deleting a note removes it from your phone straight away, and its server copy goes within 7 days. “Delete everything” in Settings wipes this phone straight away, and the server copy at the same time. If you're offline, the server copy goes the next time Ramble is open and online.",
  ],
];

export default function PrivacyScreen() {
  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}>
        <ThemedText type="title" accessibilityRole="header">
          Privacy
        </ThemedText>
        {SECTIONS.map(([title, text]) => (
          <View key={title} style={styles.section}>
            <ThemedText type="heading" accessibilityRole="header">
              {title}
            </ThemedText>
            <ThemedText themeColor="textSecondary">{text}</ThemedText>
          </View>
        ))}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  section: { gap: Spacing.one },
});
