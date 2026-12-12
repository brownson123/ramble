import { StyleSheet, View } from 'react-native';

const HEIGHT = 64;
const BARS = 48;

// Newest reading on the right; empty slots on the left stay as flat dots.
export function Waveform({ levels, color }: { levels: number[]; color: string }) {
  const padded = [...Array(Math.max(0, BARS - levels.length)).fill(0.05), ...levels];
  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {padded.map((level, i) => (
        <View
          key={i}
          style={[styles.bar, { height: Math.max(3, level * HEIGHT), backgroundColor: color }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { width: 3, borderRadius: 2 },
});
