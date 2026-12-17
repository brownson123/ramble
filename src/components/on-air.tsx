import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Voiceprint } from '@/components/voiceprint';
import { Fonts, MaxContentWidth, Spacing } from '@/constants/theme';
import { WAVEFORM_BARS, type useRambleRecorder } from '@/hooks/use-ramble-recorder';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration, WARN_AT_MS } from '@/lib/recording-rules';

const DOT = 100;

// The recording screen. The record button's red floods out from where it was pressed, so there's never any doubt
// that the microphone is on, and drains back into it when you stop.
export function OnAir({
  rec,
  origin,
}: {
  rec: ReturnType<typeof useRambleRecorder>;
  origin: { x: number; y: number };
}) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const active = rec.mode !== 'idle';
  const [shown, setShown] = useState(active);
  if (active && !shown) setShown(true);

  const flood = useSharedValue(0);
  useEffect(() => {
    if (active) {
      flood.set(withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }));
    } else {
      flood.set(
        withTiming(0, { duration: 320, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(setShown, false);
        }),
      );
    }
  }, [active, flood]);

  const reach = Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
  const floodStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + flood.get() * ((reach * 2) / DOT) }] }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, flood.get() * 2 - 1) }));

  if (!shown) return null;

  const quiet = rec.mode === 'paused' || rec.mode === 'interrupted';
  const state = {
    idle: '',
    recording: rec.durationMs >= WARN_AT_MS ? 'One minute left' : 'Listening',
    paused: 'Paused',
    interrupted: 'Paused by an interruption',
    saving: 'Saving',
  }[rec.mode];
  const levels = [...Array<number>(Math.max(0, WAVEFORM_BARS - rec.levels.length)).fill(0), ...rec.levels];

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal pointerEvents={active ? 'auto' : 'none'}>
      <Animated.View
        style={[
          styles.dot,
          { left: origin.x - DOT / 2, top: origin.y - DOT / 2, backgroundColor: quiet ? theme.livePaused : theme.live },
          { transitionProperty: 'backgroundColor', transitionDuration: 250 },
          floodStyle,
        ]}
      />
      <Animated.View style={[styles.fill, contentStyle]}>
        <SafeAreaView style={styles.content}>
          <View style={styles.readout}>
            <ThemedText type="heading" themeColor="onLive" accessibilityLiveRegion="polite">
              {state}
            </ThemedText>
            <ThemedText
              themeColor="onLive"
              maxFontSizeMultiplier={1.1} // it already fills the width
              accessibilityRole="timer"
              style={styles.timer}>
              {formatDuration(rec.durationMs)}
            </ThemedText>
          </View>

          <Voiceprint shape={levels} height={180} color={theme.onLive} />

          <View style={styles.controls}>
            <View style={styles.side}>
              {rec.mode !== 'saving' && (
                <Control
                  label={quiet ? 'Resume' : 'Pause'}
                  onPress={quiet ? rec.resume : rec.pause}
                  size={64}
                  color="rgba(255,255,255,0.2)">
                  {quiet ? (
                    <View style={[styles.resumeDot, { backgroundColor: theme.onLive }]} />
                  ) : (
                    <Icon name="pause" size={26} color={theme.onLive} />
                  )}
                </Control>
              )}
            </View>
            <Control
              label="Stop"
              accessibilityLabel="Stop recording"
              onPress={rec.finish}
              disabled={rec.mode === 'saving'}
              size={104}
              color={theme.onLive}>
              <View style={[styles.stop, { backgroundColor: quiet ? theme.livePaused : theme.live }]} />
            </Control>
            <View style={styles.side} />
          </View>
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

function Control({
  label,
  accessibilityLabel = label,
  onPress,
  disabled,
  size,
  color,
  children,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  size: number;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.control, { opacity: pressed || disabled ? 0.6 : 1 }]}>
      <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
        {children}
      </View>
      <ThemedText type="smallBold" themeColor="onLive" maxFontSizeMultiplier={1.3}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2 },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    padding: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  readout: { paddingTop: Spacing.three },
  timer: {
    fontFamily: Fonts.display,
    fontSize: 112,
    lineHeight: 120,
    letterSpacing: -4,
    fontVariant: ['tabular-nums'],
  },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { width: 80, alignItems: 'center' },
  control: { alignItems: 'center', gap: Spacing.two },
  disc: { alignItems: 'center', justifyContent: 'center' },
  stop: { width: 38, height: 38, borderRadius: 8 },
  resumeDot: { width: 24, height: 24, borderRadius: 12 },
});
