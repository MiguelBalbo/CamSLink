import { DarkTheme, DefaultTheme, router, ThemeProvider } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { useColorScheme } from 'react-native';

import { ACCENT } from '@/components/theme';
import { useActiveMode } from '@/lib/active-mode';
import type { Mode } from '@/lib/connection';
import { GalleryProvider } from '@/lib/gallery';
import { ReceiveProvider } from '@/lib/receive';
import { SettingsProvider } from '@/lib/store';
import { ViewfinderProvider } from '@/lib/viewfinder';

const ROUTE = { rvf: '/viewfinder', mobilelink: '/gallery', receive: '/receive' } as const satisfies Record<Mode, string>;

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <SettingsProvider>
      {/* Connections live above the tabs: showing or hiding a tab remounts the navigator. */}
      <ViewfinderProvider>
        <GalleryProvider>
          <ReceiveProvider>
            <ThemeProvider value={withAccent(scheme === 'dark' ? DarkTheme : DefaultTheme)}>
              <StatusBar style="auto" />
              <Tabs />
            </ThemeProvider>
          </ReceiveProvider>
        </GalleryProvider>
      </ViewfinderProvider>
    </SettingsProvider>
  );
}

/**
 * System tab bar (Liquid Glass on iOS 26, Material 3 NavigationBar on
 * Android). Only the mode the camera is connected in gets a tab: it appears
 * when the connection opens and goes away when it ends.
 */
function Tabs() {
  const mode = useActiveMode();
  const previous = useRef<Mode | null>(null);

  useEffect(() => {
    if (mode === previous.current) return;
    previous.current = mode;
    // The navigator remounts on the Home tab; jump to the new tab once it exists.
    const t = setTimeout(() => router.navigate(mode ? ROUTE[mode] : '/'), 0);
    return () => clearTimeout(t);
  }, [mode]);

  return (
    <NativeTabs minimizeBehavior="onScrollDown" tintColor={ACCENT}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Início</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="viewfinder" hidden={mode !== 'rvf'}>
        <NativeTabs.Trigger.Label>Visor</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'camera', selected: 'camera.fill' }} md="photo_camera" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="gallery" hidden={mode !== 'mobilelink'}>
        <NativeTabs.Trigger.Label>Galeria</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'photo.on.rectangle', selected: 'photo.fill.on.rectangle.fill' }} md="photo_library" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="receive" hidden={mode !== 'receive'}>
        <NativeTabs.Trigger.Label>Receber</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="square.and.arrow.down" md="download" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Ajustes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

/** Navigation theme with the brand orange as primary (header buttons, links). */
function withAccent(theme: typeof DefaultTheme): typeof DefaultTheme {
  return { ...theme, colors: { ...theme.colors, primary: ACCENT } };
}
