import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { StyleSheet, Text, type ColorValue } from 'react-native';

import { Glass } from './glass';

/**
 * The instruction banner: a Liquid Glass card like the Visor's controls.
 * Home and Receber use the same component, so it looks the same everywhere.
 */
export function Banner({
  icon,
  title,
  children,
  scheme = 'dark',
  textColor = '#fff',
  iconColor,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  children?: ReactNode;
  /** 'dark' on the dark home; 'auto' over system backgrounds. */
  scheme?: 'dark' | 'auto';
  textColor?: ColorValue;
  iconColor?: ColorValue;
}) {
  return (
    <Glass scheme={scheme} style={styles.card}>
      <SymbolView name={icon} size={40} tintColor={(iconColor ?? textColor) as string} />
      <Text style={[styles.title, { color: textColor }]}>{title}</Text>
      {children}
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: 28, padding: 24, alignItems: 'center', gap: 10 },
  title: { fontSize: 21, fontWeight: '700', textAlign: 'center' },
});
