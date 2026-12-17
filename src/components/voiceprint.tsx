import { StyleSheet, View } from 'react-native';

const FLAT = Array<number>(64).fill(0); // notes saved before voiceprints existed

// A recording drawn as bars, 0 to 1. Decorative: whatever it sits in says the same thing in words.
export function Voiceprint({
  shape,
  height,
  color,
  playedColor = color,
  progress = 0,
}: {
  shape: number[] | null;
  height: number;
  color: string;
  playedColor?: string;
  progress?: number; // how much has been played, 0 to 1
}) {
  const bars = shape?.length ? shape : FLAT;
  return (
    <View
      style={[styles.row, { height }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {bars.map((level, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { height: Math.max(3, level * height), backgroundColor: i < progress * bars.length ? playedColor : color },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 2 },
  bar: { flex: 1, maxWidth: 6, borderRadius: 3 },
});
