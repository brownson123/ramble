import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';

const MS_PER_LETTER = 14;

// Types its text out once. The unwritten part is there but invisible, so nothing jumps as it fills in.
export function TypeOut({ text, delayMs }: { text: string; delayMs: number }) {
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(reducedMotion ? text.length : 0);

  useEffect(() => {
    if (reducedMotion) return;
    const start = Date.now() + delayMs;
    const timer = setInterval(() => {
      const letters = Math.max(0, Math.floor((Date.now() - start) / MS_PER_LETTER));
      setShown(letters);
      if (letters >= text.length) clearInterval(timer);
    }, 32);
    return () => clearInterval(timer);
  }, [text, delayMs, reducedMotion]);

  return (
    <ThemedText type="heading" accessibilityLabel={text}>
      {text.slice(0, shown)}
      <Text style={{ opacity: 0 }}>{text.slice(shown)}</Text>
    </ThemedText>
  );
}
