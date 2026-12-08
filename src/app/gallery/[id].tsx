import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import VLCPlayer from 'react-native-vlc-media-player/VLCPlayer';

import { Glass } from '@/components/glass';
import { toolbarButton, useMdIcons } from '@/components/toolbar-button';
import { useGallery } from '@/lib/gallery';

function mb(n?: number) {
  return n ? `${(n / 1e6).toFixed(1)} MB` : '';
}

export default function MediaDetail() {
  const md = useMdIcons(['check_circle', 'save_alt']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const g = useGallery();
  const insets = useSafeAreaInsets();
  const item = g.items.find((i) => i.id === id);
  const [progress, setProgress] = useState<number | null>(null);

  if (!item) {
    return (
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={styles.meta}>Item não encontrado.</Text>
      </View>
    );
  }

  const saved = g.saved.has(item.id);

  async function save() {
    if (!item) return;
    setProgress(0);
    try {
      await g.save(item, setProgress);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      Alert.alert('Erro ao salvar', e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: item.title, headerTintColor: '#fff' }} />
      <Stack.Toolbar placement="right">
        {toolbarButton(
          {
            sf: saved ? 'checkmark.circle.fill' : 'square.and.arrow.down',
            md: saved ? 'check_circle' : 'save_alt',
            label: saved ? 'Salvo' : 'Salvar na galeria',
            onPress: save,
            disabled: progress != null,
            prominent: !saved,
          },
          md,
        )}
      </Stack.Toolbar>

      {item.kind === 'video' ? (
        <VLCPlayer style={StyleSheet.absoluteFill} source={{ uri: item.original.url }} autoplay resizeMode="contain" />
      ) : (
        <Image
          style={StyleSheet.absoluteFill}
          // Show the small preview immediately, then the full-resolution original.
          placeholder={{ uri: item.preview?.url ?? item.thumb?.url }}
          source={{ uri: item.original.url }}
          contentFit="contain"
          transition={250}
        />
      )}

      <View style={[styles.footer, { bottom: insets.bottom + 80 }]}>
        <Glass style={styles.info}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.meta}>
            {[item.date, item.original.resolution?.replace('x', ' × '), mb(item.original.size)].filter(Boolean).join(' · ')}
          </Text>
          {progress != null ? (
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          ) : null}
        </Glass>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  footer: { position: 'absolute', left: 16, right: 16 },
  info: { borderRadius: 22, paddingHorizontal: 18, paddingVertical: 12, gap: 4 },
  title: { color: '#fff', fontSize: 16, fontWeight: '600' },
  meta: { color: 'rgba(255,255,255,0.75)', fontSize: 13 },
  bar: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', marginTop: 6, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: '#fff' },
});
