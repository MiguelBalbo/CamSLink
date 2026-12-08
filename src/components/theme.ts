import { Platform, PlatformColor, useColorScheme, type ColorValue } from 'react-native';

/** Brand accent: "Laranja Sinal" from the Cam S-Link logo kit (assets/logo/kit/GUIA.md). */
export const ACCENT = '#FF5F1F';

type Palette = Record<'bg' | 'card' | 'text' | 'secondary' | 'accent' | 'separator' | 'danger' | 'success', ColorValue>;

// iOS semantic colors already adapt to light/dark.
const ios: Palette = {
  bg: PlatformColor('systemGroupedBackground'),
  card: PlatformColor('secondarySystemGroupedBackground'),
  text: PlatformColor('label'),
  secondary: PlatformColor('secondaryLabel'),
  accent: ACCENT,
  separator: PlatformColor('separator'),
  danger: PlatformColor('systemRed'),
  success: PlatformColor('systemGreen'),
};

// Android: Material You dynamic palette (API 31+), picked per scheme.
const a = (n: string) => PlatformColor(`@android:color/${n}`);
const androidLight: Palette = {
  bg: a('system_neutral1_50'),
  card: a('system_neutral2_100'),
  text: a('system_neutral1_900'),
  secondary: a('system_neutral2_700'),
  accent: ACCENT,
  separator: a('system_neutral2_200'),
  danger: '#b3261e',
  success: '#2e7d32',
};
const androidDark: Palette = {
  bg: a('system_neutral1_900'),
  card: a('system_neutral2_800'),
  text: a('system_neutral1_50'),
  secondary: a('system_neutral2_200'),
  accent: ACCENT,
  separator: a('system_neutral2_700'),
  danger: '#f2b8b5',
  success: '#81c995',
};
const fallback: Palette = {
  bg: '#f2f2f7',
  card: '#fff',
  text: '#000',
  secondary: '#666',
  accent: ACCENT,
  separator: '#ccc',
  danger: '#d32f2f',
  success: '#2e7d32',
};

export function useColors(): Palette {
  const scheme = useColorScheme();
  if (Platform.OS === 'ios') return ios;
  if (Platform.OS === 'android' && Number(Platform.Version) >= 31) return scheme === 'dark' ? androidDark : androidLight;
  return fallback;
}
