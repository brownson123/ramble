import '@/global.css';

import { Platform } from 'react-native';

// Everything is a tone of the icon's red. `live` itself is kept for one meaning: sound is being recorded or played.
// Text colours have at least 4.5:1 contrast on `background` and `backgroundElement`.
export const Colors = {
  light: {
    text: '#3B0A10',
    background: '#FFF4F2',
    backgroundElement: '#FBE3DF',
    backgroundSelected: '#F3CCC7',
    textSecondary: '#7D3F46',
    warning: '#B71C26',
    shape: '#D99A98', // voiceprints that aren't playing
    live: '#CE2C31',
    livePaused: '#7A1620',
    onLive: '#FFFFFF',
  },
  dark: {
    text: '#FFE7E3',
    background: '#1E0508',
    backgroundElement: '#33090F',
    backgroundSelected: '#4A111A',
    textSecondary: '#DDA5A4',
    warning: '#FF8A86',
    shape: '#8A3A42',
    live: '#CE2C31',
    livePaused: '#6B121B',
    onLive: '#FFFFFF',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

// Titles and the timer. Everything you read for longer than a glance uses the system font.
export const Fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  heading: 'BricolageGrotesque_600SemiBold',
  mono: Platform.select({ ios: 'ui-monospace', default: 'monospace' }),
};

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const MaxContentWidth = 800;
