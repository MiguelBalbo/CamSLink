import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '@/components/glass';
import { useColors } from '@/components/theme';
import { toolbarButton, toolbarMenu, useMdIcons } from '@/components/toolbar-button';
import type { MediaItem } from '@/lib/camera/mobilelink';
import { useGallery } from '@/lib/gallery';

import { averageLuminance } from '../../../modules/image-luma';

const COLS = 5;
const GAP = 2;

export default function GalleryScreen() {
  const md = useMdIcons(['more_vert', 'download', 'close']);
  const c = useColors();
  const g = useGallery();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = (width - GAP * (COLS - 1)) / COLS;
  const [bulk, setBulk] = useState<{ done: number; total: number; frac: number } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const connected = g.phase === 'ready' || g.phase === 'loading';
  const dark = useColorScheme() === 'dark';
  // Title colour follows the photos under it (white over dark, black over light).
  const [lightTitle, setLightTitle] = useState(dark);
  const scrollY = useRef(0);
  const titleProbe = useRef(0);
  const probeTitleBackground = useCallback(
    async (y: number) => {
      const step = size + GAP;
      const top = insets.top - 2 + y; // title + subtitle band, in content coordinates
      const bottom = insets.top + 64 + y;
      const lastCol = Math.min(COLS - 1, Math.floor(210 / step));
      const urls: string[] = [];
      for (let row = Math.max(0, Math.floor(top / step)); row <= Math.floor(bottom / step); row++) {
        for (let col = 0; col <= lastCol; col++) {
          const it = g.items[row * COLS + col];
          const url = it?.thumb?.url ?? it?.preview?.url;
          if (url) urls.push(url);
        }
      }
      if (!urls.length) return;
      const id = ++titleProbe.current;
      const values = (await Promise.all(urls.map(averageLuminance))).filter((v): v is number => v != null);
      if (id !== titleProbe.current || !values.length) return;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      setLightTitle(mean < 0.5);
    },
    [g.items, insets.top, size],
  );
  useEffect(() => {
    probeTitleBackground(scrollY.current);
  }, [probeTitleBackground]);
  // iOS Photos look: the grid runs under a transparent bar, with a fixed big
  // title + subtitle on the left and the glass buttons on the right.
  const photosLook = Platform.OS === 'ios' && connected;
  const photos = g.items.filter((i) => i.kind === 'image').length;
  const videos = g.items.length - photos;
  const subtitle = selecting
    ? selected.size
      ? `${selected.size} ${selected.size === 1 ? 'item selecionado' : 'itens selecionados'}`
      : 'Toque nos itens para selecionar'
    : [`${photos} ${photos === 1 ? 'foto' : 'fotos'}`, videos ? `${videos} ${videos === 1 ? 'vídeo' : 'vídeos'}` : null]
        .filter(Boolean)
        .join(' · ');
  const allSelected = g.items.length > 0 && selected.size === g.items.length;

  function toggle(id: string) {
    Haptics.selectionAsync().catch(() => {});
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function exitSelection() {
    setSelecting(false);
    setSelected(new Set());
  }

  async function importItems(list: MediaItem[]) {
    if (!list.length) return;
    setBulk({ done: 0, total: list.length, frac: 0 });
    let fails = 0;
    for (const [n, item] of list.entries()) {
      await g.save(item, (f) => setBulk({ done: n, total: list.length, frac: Math.min(1, f) })).catch(() => fails++);
      setBulk({ done: n + 1, total: list.length, frac: 0 });
    }
    setBulk(null);
    exitSelection();
    Haptics.notificationAsync(fails ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(
      fails ? 'Importação com erros' : 'Importação concluída',
      `${list.length - fails} de ${list.length} itens foram salvos no álbum Smart Camera.`,
    );
  }

  return (
    <>
      <Stack.Screen
        options={photosLook ? { title: '', headerLargeTitle: false, headerTransparent: true } : { title: 'Galeria' }}
      />
      {/* Like Photos: "…" menu + "Selecionar" capsule; while selecting,
          import + "…" share a capsule next to the X. */}
      {connected && !selecting ? (
        <Stack.Toolbar placement="right">
          {toolbarMenu(
            {
              sf: 'ellipsis',
              md: 'more_vert',
              label: 'Mais',
              actions: [
                { label: 'Atualizar', sf: 'arrow.clockwise', onPress: g.refresh },
                { label: 'Desconectar', sf: 'xmark.circle', onPress: g.disconnect, destructive: true },
              ],
            },
            md,
          )}
          {toolbarButton({ label: 'Selecionar', separate: true, onPress: () => setSelecting(true), disabled: !!bulk || !g.items.length })}
        </Stack.Toolbar>
      ) : null}
      {connected && selecting ? (
        <Stack.Toolbar placement="right">
          {toolbarButton(
            {
              sf: 'square.and.arrow.down',
              md: 'download',
              label: selected.size ? `Importar ${selected.size}` : 'Importar',
              disabled: !!bulk || !selected.size,
              onPress: () => importItems(g.items.filter((i) => selected.has(i.id))),
            },
            md,
          )}
          {toolbarMenu(
            {
              sf: 'ellipsis',
              md: 'more_vert',
              label: 'Mais',
              actions: [
                allSelected
                  ? { label: 'Desmarcar tudo', sf: 'circle.dashed', onPress: () => setSelected(new Set()) }
                  : { label: 'Selecionar tudo', sf: 'checkmark.circle', onPress: () => setSelected(new Set(g.items.map((i) => i.id))) },
              ],
            },
            md,
          )}
          {toolbarButton({ sf: 'xmark', md: 'close', label: 'Cancelar', separate: true, onPress: exitSelection, disabled: !!bulk }, md)}
        </Stack.Toolbar>
      ) : null}

      <FlatList
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior={photosLook ? 'never' : 'automatic'}
        data={connected ? g.items : []}
        key={COLS}
        numColumns={COLS}
        keyExtractor={(i) => i.id}
        extraData={{ selecting, selected, saved: g.saved }}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + 90, flexGrow: 1 }}
        scrollIndicatorInsets={photosLook ? { top: insets.top + 60 } : undefined}
        scrollEventThrottle={120}
        onScroll={
          photosLook
            ? (e) => {
                scrollY.current = e.nativeEvent.contentOffset.y;
                probeTitleBackground(scrollY.current);
              }
            : undefined
        }
        refreshing={g.phase === 'loading'}
        onRefresh={connected && !selecting && !photosLook ? g.refresh : undefined}
        ListHeaderComponent={
          !photosLook && connected && g.items.length ? (
            <Text style={[styles.count, { color: c.secondary }]}>
              {subtitle}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={connected ? <Empty text="Nenhum arquivo compartilhado pela câmera." /> : <ConnectCard />}
        renderItem={({ item }) => {
          const isSel = selected.has(item.id);
          return (
            <Pressable
              onPress={() =>
                selecting ? toggle(item.id) : router.push({ pathname: '/gallery/[id]', params: { id: item.id } })
              }
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Image
                source={{ uri: item.thumb?.url ?? item.preview?.url }}
                style={{ width: size, height: size, backgroundColor: c.card as string }}
                contentFit="cover"
                recyclingKey={item.id}
                transition={150}
              />
              {item.kind === 'video' ? (
                <View style={styles.badge}>
                  <SymbolView name={{ ios: 'video.fill', android: 'videocam' }} size={12} tintColor="#fff" />
                </View>
              ) : null}
              {/* Like iOS Photos: only selected items get a checkmark, and only in select mode. */}
              {selecting && isSel ? (
                <View style={[styles.badge, styles.bottomRight, styles.check]}>
                  <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle' }} size={20} tintColor={c.accent as string} />
                </View>
              ) : null}
              {!selecting && g.saved.has(item.id) ? (
                <View style={[styles.badge, styles.topRight]}>
                  <SymbolView name={{ ios: 'iphone', android: 'smartphone' }} size={13} tintColor="#fff" />
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />

      {photosLook ? (
        <View pointerEvents="none" style={[styles.topEdge, { height: insets.top + 96 }]}>
          <LinearGradient
            colors={lightTitle ? ['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)'] : ['rgba(255,255,255,0.75)', 'rgba(255,255,255,0)']}
            style={StyleSheet.absoluteFill}
          />
          <Text style={[styles.bigTitle, lightTitle ? styles.onDark : styles.onLight, { top: insets.top - 2 }]}>Galeria</Text>
          <Text style={[styles.subtitle, lightTitle ? styles.onDark : styles.onLight, { top: insets.top + 40 }]}>{subtitle}</Text>
        </View>
      ) : null}
      {bulk ? (
        <View style={[styles.actionBar, { bottom: insets.bottom + 70 }]} pointerEvents="none">
          <Glass style={styles.importBtn}>
            {/* The pill fills up as the import advances (files + bytes of the current one). */}
            <View
              style={[
                styles.importFill,
                { width: `${Math.round(((bulk.done + bulk.frac) / bulk.total) * 100)}%`, backgroundColor: c.accent },
              ]}
            />
            <ActivityIndicator color="#fff" />
            <Text style={styles.importText}>
              Importando {Math.min(bulk.done + 1, bulk.total)} de {bulk.total} · {Math.round(((bulk.done + bulk.frac) / bulk.total) * 100)}%
            </Text>
          </Glass>
        </View>
      ) : null}
    </>
  );
}

function Empty({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={styles.empty}>
      <Text style={{ color: c.secondary, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

function ConnectCard() {
  const c = useColors();
  const g = useGallery();
  const waiting = g.phase === 'discovering' || g.phase === 'waiting-accept';
  return (
    <View style={styles.empty}>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <SymbolView name={{ ios: 'photo.on.rectangle.angled', android: 'photo_library' }} size={40} tintColor={c.accent as string} />
        <Text style={[styles.cardTitle, { color: c.text }]}>MobileLink</Text>
        {waiting ? (
          <>
            <ActivityIndicator />
            <Text style={[styles.cardBody, { color: c.secondary }]}>
              {g.phase === 'discovering' ? 'Procurando a câmera…' : 'Aceite o pedido na tela da câmera.'}
            </Text>
            <Pressable onPress={g.disconnect}>
              <Text style={{ color: c.accent, fontSize: 16, padding: 8 }}>Cancelar</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.cardBody, { color: c.secondary }]}>
              1. Na câmera: Wi‑Fi → MobileLink → Todos os arquivos.{'\n'}
              2. O nome da rede Wi‑Fi aparece na tela da câmera (algo como {'AP_SSC_<modelo>_…'}). Conecte o celular a essa rede.{'\n'}
              3. Volte aqui e toque em Conectar.
            </Text>
            {g.error ? <Text style={[styles.cardBody, { color: c.danger }]}>{g.error}</Text> : null}
            <Pressable onPress={g.connect} style={[styles.button, { backgroundColor: c.accent }]}>
              <Text style={styles.buttonText}>Conectar</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, minHeight: 420 },
  card: { width: '100%', maxWidth: 420, borderRadius: 24, padding: 24, alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 20, fontWeight: '700' },
  cardBody: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  button: { marginTop: 6, borderRadius: 22, paddingHorizontal: 28, paddingVertical: 12 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  count: { textAlign: 'center', paddingVertical: 8, fontSize: 13 },
  badge: { position: 'absolute', left: 4, bottom: 4 },
  topEdge: { position: 'absolute', top: 0, left: 0, right: 0 },
  bigTitle: { position: 'absolute', left: 20, fontSize: 34, fontWeight: '800', letterSpacing: 0.2 },
  subtitle: { position: 'absolute', left: 20, fontSize: 17, fontWeight: '600' },
  topRight: { left: undefined, bottom: undefined, right: 6, top: 6 },
  bottomRight: { left: undefined, right: 4, bottom: 4 },
  check: { backgroundColor: '#fff', borderRadius: 11, borderWidth: 1.5, borderColor: '#fff' },
  actionBar: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 28,
    overflow: 'hidden',
    minWidth: 260,
    justifyContent: 'center',
  },
  importFill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.85 },
  onDark: { color: '#fff', textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  onLight: { color: '#000', textShadowColor: 'rgba(255,255,255,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  importText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
