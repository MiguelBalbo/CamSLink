import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

const liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();

export type IconName = SymbolViewProps['name'];

/**
 * Liquid Glass on iOS 26+, a blurred-looking translucent surface on older iOS,
 * and a Material 3 tonal surface on Android.
 */
export function Glass({
  children,
  style,
  interactive,
  tint,
  scheme = 'dark',
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  interactive?: boolean;
  tint?: string;
  /** 'dark' over the camera picture and the dark home; 'auto' over system backgrounds. */
  scheme?: 'dark' | 'auto';
}) {
  if (liquid) {
    return (
      <GlassView style={style} glassEffectStyle="regular" isInteractive={interactive} tintColor={tint} colorScheme={scheme}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[styles.fallback, scheme === 'auto' && styles.fallbackAuto, tint ? { backgroundColor: tint } : null, style]}>
      {children}
    </View>
  );
}

export function GlassGroup({ children, style, spacing = 12 }: { children: ReactNode; style?: StyleProp<ViewStyle>; spacing?: number }) {
  if (liquid) return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style}>{children}</View>;
}

export function GlassIconButton({
  icon,
  label,
  onPress,
  size = 52,
  disabled,
  active,
  busy,
}: {
  icon: IconName;
  label?: string;
  onPress?: () => void;
  size?: number;
  disabled?: boolean;
  active?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      android_ripple={{ color: 'rgba(255,255,255,0.25)', borderless: true, radius: size / 2 }}
      style={({ pressed }) => [{ opacity: disabled ? 0.4 : pressed && !liquid ? 0.7 : 1 }]}>
      <Glass
        interactive
        tint={active ? 'rgba(255,204,0,0.35)' : undefined}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color="#fff" /> : <SymbolView name={icon} size={size * 0.44} tintColor={active ? '#ffd60a' : '#fff'} />}
      </Glass>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </Pressable>
  );
}

export function GlassPill({ icon, text, onPress }: { icon?: IconName; text: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress}>
      <Glass interactive={!!onPress} style={styles.pill}>
        {icon ? <SymbolView name={icon} size={16} tintColor="#fff" /> : null}
        <Text style={styles.pillText}>{text}</Text>
      </Glass>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fallback: {
    backgroundColor: Platform.select({ android: 'rgba(40,40,46,0.82)', default: 'rgba(30,30,34,0.6)' }),
    borderColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  fallbackAuto: { backgroundColor: Platform.select({ ios: 'rgba(120,120,128,0.16)', default: 'rgba(128,128,128,0.18)' }) },
  label: { color: '#fff', fontSize: 11, textAlign: 'center', marginTop: 4, fontWeight: '500' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pillText: { color: '#fff', fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
