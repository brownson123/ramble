import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import migrations from '../../drizzle/migrations';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { db } from '@/db/client';
import { useQueueRunner } from '@/hooks/use-queue-runner';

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
  useQueueRunner();
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Ramble' }} />
      {/* An opaque header keeps the tabs and transcript from sliding under it. */}
      <Stack.Screen name="note/[id]" options={{ title: '', headerTransparent: false, headerBackButtonDisplayMode: 'minimal' }} />
    </Stack>
  );
}
