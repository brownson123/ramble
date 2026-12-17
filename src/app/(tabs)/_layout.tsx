import { Stack } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { createContext, useState } from 'react';

import { useTheme } from '@/hooks/use-theme';

// Home calls this while recording, so the tab bar and status bar make way for the red screen.
export const SetOnAir = createContext<(onAir: boolean) => void>(() => {});

export default function TabsLayout() {
  const theme = useTheme();
  const [onAir, setOnAir] = useState(false);
  return (
    <SetOnAir value={setOnAir}>
      <Stack.Screen options={{ statusBarStyle: onAir ? 'light' : 'auto' }} />
      <NativeTabs
        hidden={onAir}
        backgroundColor={theme.background}
        indicatorColor={theme.backgroundSelected}
        iconColor={{ default: theme.textSecondary, selected: theme.text }}
        labelStyle={{ default: { color: theme.textSecondary }, selected: { color: theme.text } }}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>Ramble</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'mic', selected: 'mic.fill' }} md="mic" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="inbox">
          <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'tray', selected: 'tray.fill' }} md="inbox" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </SetOnAir>
  );
}
