import { Stack } from 'expo-router';

import { largeTitleOptions } from '@/components/stack-options';
import { ACCENT } from '@/components/theme';
import { GalleryProvider } from '@/lib/gallery';

export default function GalleryLayout() {
  return (
    <GalleryProvider>
      <Stack screenOptions={{ headerTintColor: ACCENT }}>
        <Stack.Screen name="index" options={{ title: 'Galeria', ...largeTitleOptions }} />
        <Stack.Screen name="[id]" options={{ title: '', headerTransparent: true, headerBackButtonDisplayMode: 'minimal' }} />
      </Stack>
    </GalleryProvider>
  );
}
