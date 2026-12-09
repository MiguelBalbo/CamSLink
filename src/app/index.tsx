import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/banner';
import { Glass } from '@/components/glass';
import { ACCENT } from '@/components/theme';
import { useActiveMode } from '@/lib/active-mode';
import type { Mode } from '@/lib/connection';
import { useGallery } from '@/lib/gallery';
import { useReceive } from '@/lib/receive';
import { useViewfinder } from '@/lib/viewfinder';

type Icon = SymbolViewProps['name'];

const MODES: Record<Mode, { label: string; title: string; icon: Icon; route: '/viewfinder' | '/gallery' | '/receive'; steps: string }> = {
  rvf: {
    label: 'Visor',
    title: 'Visor remoto',
    icon: { ios: 'camera.viewfinder', android: 'photo_camera' },
    route: '/viewfinder',
    steps:
      '1. Na câmera: Wi‑Fi → Remote Viewfinder.\n' +
      '2. O nome da rede Wi‑Fi aparece na tela da câmera (algo como AP_SSC_<modelo>_…). Conecte o celular a essa rede.\n' +
      '3. Volte aqui, toque em Conectar e aceite na câmera.',
  },
  mobilelink: {
    label: 'Galeria',
    title: 'Galeria da câmera',
    icon: { ios: 'photo.on.rectangle.angled', android: 'photo_library' },
    route: '/gallery',
    steps:
      '1. Na câmera: Wi‑Fi → MobileLink → Todos os arquivos.\n' +
      '2. O nome da rede Wi‑Fi aparece na tela da câmera (algo como AP_SSC_<modelo>_…). Conecte o celular a essa rede.\n' +
      '3. Volte aqui, toque em Conectar e aceite na câmera.',
  },
  receive: {
    label: 'Receber',
    title: 'Receber da câmera',
    icon: { ios: 'square.and.arrow.down.on.square', android: 'download' },
    route: '/receive',
    steps:
      '1. Na câmera: Wi‑Fi → MobileLink → Arquivos selecionados, e escolha as fotos.\n' +
      '2. O nome da rede Wi‑Fi aparece na tela da câmera (algo como AP_SSC_<modelo>_…). Conecte o celular a essa rede.\n' +
      '3. Volte aqui, toque em Conectar e confirme o envio na câmera.',
  },
};
const ORDER: Mode[] = ['rvf', 'mobilelink', 'receive'];

/**
 * Home: pick how to share with the camera and connect. Once connected, that
 * mode's tab appears in the tab bar on its own (see the root layout).
 */
export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const v = useViewfinder();
  const g = useGallery();
  const rx = useReceive();
  const active = useActiveMode();
  const [picked, setPicked] = useState<Mode>('rvf');

  const status: Record<Mode, { waiting?: string; error?: string; connect: () => void; cancel: () => void }> = {
    rvf: {
      waiting:
        v.phase === 'discovering' ? 'Procurando a câmera…' : v.phase === 'waiting-accept' ? 'Aceite a conexão na tela da câmera.' : undefined,
      error: v.phase === 'error' ? v.error : undefined,
      connect: v.connect,
      cancel: v.disconnect,
    },
    mobilelink: {
      waiting:
        g.phase === 'discovering' ? 'Procurando a câmera…' : g.phase === 'waiting-accept' ? 'Aceite o pedido na tela da câmera.' : undefined,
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
  // A connection (or one in progress) wins over the user's pick.
  const busy = ORDER.find((m) => status[m].waiting);
  const mode = active ?? busy ?? picked;
  const m = MODES[mode];
  const st = status[mode];
  const locked = !!active || !!busy;

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['rgba(255,95,31,0.42)', 'rgba(255,95,31,0.08)', 'rgba(255,95,31,0)']}
        style={[styles.glow, { height: insets.top + 380 }]}
        pointerEvents="none"
      />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 110, paddingHorizontal: 20, gap: 20 }}>
        <View style={{ gap: 4 }}>
          <Text style={styles.brand}>Cam S-Link</Text>
          <Text style={styles.lead}>Para câmeras Samsung Smart Camera com Wi‑Fi (WB30F, NX300 e outras).</Text>
        </View>

        <View style={styles.tiles}>
          {ORDER.map((id) => {
            const selected = id === mode;
            return (
              <Pressable
                key={id}
                style={{ flex: 1 }}
                disabled={locked}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: locked }}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setPicked(id);
                }}>
                <Glass interactive={!locked} tint={selected ? 'rgba(255,95,31,0.55)' : undefined} style={[styles.tile, locked && !selected && { opacity: 0.45 }]}>
                  <SymbolView name={MODES[id].icon} size={26} tintColor="#fff" />
                  <Text style={styles.tileText}>{MODES[id].label}</Text>
                </Glass>
              </Pressable>
            );
          })}
        </View>

        {active ? (
          <Banner icon={{ ios: 'checkmark.circle.fill', android: 'check_circle' }} iconColor={ACCENT} title={`${m.label}: conectado`}>
            <Text style={styles.body}>A aba {m.label} está na barra inferior. Ao desconectar, ela some.</Text>
            <View style={styles.actions}>
              <Pressable onPress={() => router.navigate(m.route)} style={styles.primaryBtn}>
                <Text style={styles.primaryText}>Abrir</Text>
              </Pressable>
              <Pressable onPress={st.cancel} style={styles.secondaryBtn}>
                <Text style={styles.secondaryText}>Desconectar</Text>
              </Pressable>
            </View>
          </Banner>
        ) : (
          <Banner icon={m.icon} title={m.title}>
            {st.waiting ? (
              <>
                <ActivityIndicator color="#fff" style={{ marginTop: 4 }} />
                <Text style={styles.body}>{st.waiting}</Text>
                <Pressable onPress={st.cancel} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryText}>Cancelar</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.body, styles.steps]}>{m.steps}</Text>
                {st.error ? <Text style={styles.error}>{st.error}</Text> : null}
                <Pressable onPress={st.connect} style={styles.primaryBtn}>
                  <Text style={styles.primaryText}>Conectar</Text>
                </Pressable>
              </>
            )}
          </Banner>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#16181D' },
  glow: { position: 'absolute', top: 0, left: 0, right: 0 },
  brand: { color: '#fff', fontSize: 34, fontWeight: '800' },
  lead: { color: 'rgba(255,255,255,0.7)', fontSize: 15, lineHeight: 21 },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { borderRadius: 22, paddingVertical: 16, alignItems: 'center', gap: 8 },
  tileText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  body: { color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  steps: { textAlign: 'left', alignSelf: 'stretch' },
  error: { color: '#ff8a80', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  primaryBtn: { marginTop: 6, backgroundColor: ACCENT, borderRadius: 24, paddingHorizontal: 32, paddingVertical: 12 },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  secondaryBtn: { marginTop: 6, paddingHorizontal: 20, paddingVertical: 12 },
  secondaryText: { color: '#fff', fontSize: 16 },
});
