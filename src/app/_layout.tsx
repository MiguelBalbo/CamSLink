import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { ACCENT } from '@/components/theme';
import { SettingsProvider } from '@/lib/store';
import { ReceiveProvider } from '@/lib/receive';

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <SettingsProvider>
      <ReceiveProvider>
        <ThemeProvider value={withAccent(scheme === 'dark' ? DarkTheme : DefaultTheme)}>
          <StatusBar style="auto" />
          {/* System tab bar: Liquid Glass on iOS 26, Material 3 NavigationBar on Android. */}
          <NativeTabs minimizeBehavior="onScrollDown" tintColor={ACCENT}>
            <NativeTabs.Trigger name="index">
              <NativeTabs.Trigger.Label>Visor</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon sf={{ default: 'camera', selected: 'camera.fill' }} md="photo_camera" />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="gallery">
              <NativeTabs.Trigger.Label>Galeria</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon sf={{ default: 'photo.on.rectangle', selected: 'photo.fill.on.rectangle.fill' }} md="photo_library" />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="receive">
              <NativeTabs.Trigger.Label>Receber</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon sf="square.and.arrow.down" md="download" />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name="settings">
              <NativeTabs.Trigger.Label>Ajustes</NativeTabs.Trigger.Label>
              <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} md="settings" />
            </NativeTabs.Trigger>
          </NativeTabs>
        </ThemeProvider>
      </ReceiveProvider>
    </SettingsProvider>
  );
}

/** Navigation theme with the brand orange as primary (header buttons, links). */
function withAccent(theme: typeof DefaultTheme): typeof DefaultTheme {
  return { ...theme, colors: { ...theme.colors, primary: ACCENT } };
}
