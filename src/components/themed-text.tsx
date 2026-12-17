import { StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'bold' | 'title' | 'heading' | 'small' | 'smallBold' | 'time' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return (
    <Text
      // Already large, so it doesn't need to grow as much as body text does.
      maxFontSizeMultiplier={type === 'title' ? 1.4 : type === 'heading' ? 1.8 : undefined}
      style={[{ color: theme[themeColor ?? 'text'] }, styles[type], style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: Fonts.display, fontSize: 36, lineHeight: 40, letterSpacing: -0.8 },
  heading: { fontFamily: Fonts.heading, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  default: { fontSize: 17, lineHeight: 25 },
  bold: { fontSize: 17, lineHeight: 25, fontWeight: 600 },
  small: { fontSize: 15, lineHeight: 21 },
  smallBold: { fontSize: 15, lineHeight: 21, fontWeight: 600 },
  time: { fontSize: 13, lineHeight: 18, fontWeight: 500, fontVariant: ['tabular-nums'] },
  code: { fontFamily: Fonts.mono, fontSize: 15 },
});
