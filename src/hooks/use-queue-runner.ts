import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { onQueueKick, processQueue } from '@/lib/queue';

// Runs the processing queue while the app is open: on launch, on return to the foreground,
// when the network comes back, and whenever something calls kickQueue().
export function useQueueRunner() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function tick() {
      clearTimeout(timer);
      const next = await processQueue().catch((e) => {
        console.warn('queue', e);
        return 10_000;
      });
      if (!stopped && next !== null && AppState.currentState === 'active') {
        timer = setTimeout(tick, next);
      }
    }

    tick();
    const app = AppState.addEventListener('change', (s) => s === 'active' && tick());
    const net = addNetworkStateListener((s) => s.isConnected && tick());
    const kick = onQueueKick(tick);
    return () => {
      stopped = true;
      clearTimeout(timer);
      app.remove();
      net.remove();
      kick();
    };
  }, []);
}
