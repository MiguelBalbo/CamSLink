import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { SymbolViewProps } from 'expo-symbols';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/banner';
import { ACCENT } from '@/components/theme';
import { useActiveMode } from '@/lib/active-mode';
import { detectMode } from '@/lib/camera/detect';
import type { Mode } from '@/lib/connection';
import { useGallery } from '@/lib/gallery';
import { useReceive } from '@/lib/receive';
import { useApp } from '@/lib/store';
import { useViewfinder } from '@/lib/viewfinder';

type Icon = SymbolViewProps['name'];

const MODES: Record<Mode, { label: string; title: string; icon: Icon; route: '/viewfinder' | '/gallery' | '/receive' }> = {
  rvf: { label: 'Visor', title: 'Visor remoto', icon: { ios: 'camera.viewfinder', android: 'photo_camera' }, route: '/viewfinder' },
  mobilelink: {
    label: 'Galeria',
    title: 'Galeria da câmera',
    icon: { ios: 'photo.on.rectangle.angled', android: 'photo_library' },
    route: '/gallery',
  },
  receive: {
    label: 'Receber',
    title: 'Receber da câmera',
    icon: { ios: 'square.and.arrow.down.on.square', android: 'download' },
    route: '/receive',
  },
};
const ORDER: Mode[] = ['rvf', 'mobilelink', 'receive'];

const STEPS =
  '1. Na câmera, abra o Wi‑Fi e escolha o modo: Remote Viewfinder (visor), MobileLink → Todos os arquivos (galeria) ou MobileLink → Arquivos selecionados (receber).\n' +
  '2. Conecte o celular à rede Wi‑Fi que aparece na tela da câmera (algo como AP_SSC_<modelo>_…).\n' +
  '3. Toque em Conectar. O app reconhece o modo sozinho; aceite o pedido na câmera.';

/**
 * Home: one Connect button. The app works out which mode the camera is in
 * (camera/detect.ts) and connects in it; that mode's tab then appears in the
 * tab bar on its own (see the root layout).
 */
export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { log, resolveNetwork } = useApp();
  const v = useViewfinder();
  const g = useGallery();
  const rx = useReceive();
  const active = useActiveMode();
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string>();
  const [lastMode, setLastMode] = useState<Mode>();
  const abort = useRef<AbortController | null>(null);

  const status: Record<Mode, { waiting?: string; error?: string; connect: () => void; cancel: () => void }> = {
    rvf: {
      waiting:
        v.phase === 'discovering' ? 'Conectando ao visor…' : v.phase === 'waiting-accept' ? 'Aceite a conexão na tela da câmera.' : undefined,
      error: v.phase === 'error' ? v.error : undefined,
      connect: v.connect,
      cancel: v.disconnect,
    },
    mobilelink: {
      waiting:
        g.phase === 'discovering' ? 'Conectando à galeria…' : g.phase === 'waiting-accept' ? 'Aceite o pedido na tela da câmera.' : undefined,
      error: g.phase === 'error' ? g.error : undefined,
      connect: g.connect,
      cancel: g.disconnect,
    },
    receive: {
      waiting: rx.state === 'starting' ? 'Avisando a câmera…' : undefined,
      error: rx.state === 'error' ? rx.error : undefined,
      connect: rx.start,
      cancel: rx.stop,
    },
  };
  const busy = ORDER.find((m) => status[m].waiting);
  const mode = active ?? busy ?? null;
  const error = detectError ?? (lastMode ? status[lastMode].error : undefined);

  async function connect() {
    abort.current = new AbortController();
    const { signal } = abort.current;
    setDetectError(undefined);
    setLastMode(undefined);
    setDetecting(true);
    try {
      const { cameraIp } = await resolveNetwork();
      const found = await detectMode(cameraIp, log, signal);
      if (signal.aborted) return;
      setLastMode(found);
      Haptics.selectionAsync().catch(() => {});
      status[found].connect();
    } catch (e) {
      if (!signal.aborted) setDetectError(e instanceof Error ? e.message : String(e));
    } finally {
      setDetecting(false);
    }
  }

  function cancel() {
    if (detecting) {
      abort.current?.abort();
      setDetecting(false);
    } else if (busy) status[busy].cancel();
  }

  const m = mode ? MODES[mode] : null;

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['rgba(255,95,31,0.42)', 'rgba(255,95,31,0.08)', 'rgba(255,95,31,0)']}
        style={[styles.glow, { height: insets.top + 380 }]}
        pointerEvents="none"
      />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 110, paddingHorizontal: 20, gap: 20 }}>
        <View style={styles.header}>
          <Image source={require('../../assets/logo/kit/app/app-icon-ios.png')} style={styles.icon} accessibilityIgnoresInvertColors />
          <Text style={styles.brand}>Cam S-Link</Text>
        </View>

        {active && m ? (
          <Banner icon={{ ios: 'checkmark.circle.fill', android: 'check_circle' }} iconColor={ACCENT} title={`${m.label}: conectado`}>
            <Text style={styles.body}>A aba {m.label} está na barra inferior. Ao desconectar, ela some.</Text>
            <View style={styles.actions}>
              <Pressable onPress={() => router.navigate(m.route)} style={styles.primaryBtn}>
                <Text style={styles.primaryText}>Abrir</Text>
              </Pressable>
              <Pressable onPress={status[active].cancel} style={styles.secondaryBtn}>
                <Text style={styles.secondaryText}>Desconectar</Text>
              </Pressable>
            </View>
          </Banner>
        ) : detecting || (busy && m) ? (
          <Banner icon={m?.icon ?? { ios: 'antenna.radiowaves.left.and.right', android: 'wifi' }} title={m ? `Modo ${m.label} detectado` : 'Procurando a câmera'}>
            <ActivityIndicator color="#fff" style={{ marginTop: 4 }} />
            <Text style={styles.body}>{busy ? status[busy].waiting : 'Descobrindo em qual modo a câmera está…'}</Text>
            <Pressable onPress={cancel} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Cancelar</Text>
            </Pressable>
          </Banner>
        ) : (
          <Banner icon={{ ios: 'camera.fill', android: 'photo_camera' }} title="Conectar à câmera">
            <Text style={[styles.body, styles.steps]}>{STEPS}</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable onPress={connect} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>Conectar</Text>
            </Pressable>
          </Banner>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#16181D' },
  glow: { position: 'absolute', top: 0, left: 0, right: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 56, height: 56, borderRadius: 14, borderCurve: 'continuous' },
  brand: { color: '#fff', fontSize: 34, fontWeight: '800' },
  body: { color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  steps: { textAlign: 'left', alignSelf: 'stretch' },
  error: { color: '#ff8a80', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  primaryBtn: { marginTop: 6, backgroundColor: ACCENT, borderRadius: 24, paddingHorizontal: 32, paddingVertical: 12 },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  secondaryBtn: { marginTop: 6, paddingHorizontal: 20, paddingVertical: 12 },
  secondaryText: { color: '#fff', fontSize: 16 },
});
