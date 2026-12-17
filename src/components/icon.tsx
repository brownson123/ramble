import { SymbolView, type SymbolViewProps } from 'expo-symbols';

const NAMES = {
  settings: { ios: 'gearshape.fill', android: 'settings', web: 'settings' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  delete: { ios: 'trash', android: 'delete', web: 'delete' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  pause: { ios: 'pause.fill', android: 'pause', web: 'pause' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  next: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
} satisfies Record<string, SymbolViewProps['name']>;

export function Icon({ name, size, color }: { name: keyof typeof NAMES; size: number; color: string }) {
  return <SymbolView name={NAMES[name]} size={size} tintColor={color} weight="semibold" />;
}
