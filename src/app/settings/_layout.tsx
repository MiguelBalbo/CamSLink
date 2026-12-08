import { Stack } from 'expo-router';

import { ACCENT } from '@/components/theme';

export default function SettingsLayout() {
  return (
    <Stack screenOptions={{ headerTintColor: ACCENT }}>
      <Stack.Screen name="index" options={{ title: 'Ajustes' }} />
      <Stack.Screen name="log" options={{ title: 'Registro' }} />
    </Stack>
  );
}
