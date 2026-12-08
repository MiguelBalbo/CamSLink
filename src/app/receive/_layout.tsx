import { Stack } from 'expo-router';

import { ACCENT } from '@/components/theme';

import { largeTitleOptions } from '@/components/stack-options';

export default function ReceiveLayout() {
  return (
    <Stack screenOptions={{ headerTintColor: ACCENT }}>
      <Stack.Screen name="index" options={{ title: 'Receber', ...largeTitleOptions }} />
    </Stack>
  );
}
