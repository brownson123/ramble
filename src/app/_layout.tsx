import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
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
import { recoverRecordings } from '@/lib/recordings';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { success, error } = useMigrations(db, migrations);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AnimatedSplashOverlay />
        {error ? (
          <ThemedView style={{ flex: 1, justifyContent: 'center', padding: Spacing.four }}>
            <ThemedText>Ramble couldn&apos;t open its database: {error.message}</ThemedText>
          </ThemedView>
        ) : success ? (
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
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Ramble' }} />
      {/* An opaque header keeps the tabs and transcript from sliding under it. */}
      <Stack.Screen name="note/[id]" options={{ title: '', headerTransparent: false, headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings', headerTransparent: false, headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy', headerTransparent: false, headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Screen name="record" options={{ headerShown: false, animation: 'none' }} />
    </Stack>
  );
}
