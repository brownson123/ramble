import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import '@/lib/crash-reports'; // first, so it catches errors from everything below
import migrations from '../../drizzle/migrations';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { useQueueRunner } from '@/hooks/use-queue-runner';
import { useTheme } from '@/hooks/use-theme';
import { recoverRecordings } from '@/lib/recordings';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const theme = useTheme();
  const { success, error } = useMigrations(db, migrations);
  const [fontsLoaded, fontError] = useFonts({ BricolageGrotesque_600SemiBold, BricolageGrotesque_800ExtraBold });
  const ready = success && (fontsLoaded || fontError); // without the font, the system one is fine
  const colors = { ...base.colors, primary: theme.text, text: theme.text, background: theme.background, card: theme.background };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={{ ...base, colors }}>
        <AnimatedSplashOverlay />
        {error ? (
          <ThemedView style={{ flex: 1, justifyContent: 'center', padding: Spacing.four }}>
            <ThemedText>Ramble couldn&apos;t open its database: {error.message}</ThemedText>
          </ThemedView>
        ) : ready ? (
          <App />
        ) : null}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

// Mounted only after migrations, so the queue never reads a half-built database.
function App() {
  // During the first render, not in an effect: it must finish before Home can start a new recording.
  useState(recoverRecordings);
  useQueueRunner();
  return (
    <Stack
      screenOptions={{
        title: '', // each screen has its own large title
        headerTransparent: false, // keeps content from sliding under it
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Ramble' }} />
      {/* Swipe back from the edge only: iOS otherwise takes a drag along the voiceprint as "go back". */}
      <Stack.Screen name="note/[id]" options={{ fullScreenGestureEnabled: false }} />
      <Stack.Screen name="settings" />
      <Stack.Screen name="privacy" />
      <Stack.Screen name="record" options={{ headerShown: false, animation: 'none' }} />
    </Stack>
  );
}
