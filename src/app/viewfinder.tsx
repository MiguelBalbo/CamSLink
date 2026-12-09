import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { choose } from '@/components/choose';
import { Glass, GlassGroup, GlassIconButton, GlassPill } from '@/components/glass';
import { LiveView } from '@/components/live-view';
import type { RvfInfo, RvfSession, ShotResult } from '@/lib/camera/rvf';
import { cameraLabel, onCameraEvent } from '@/lib/camera/upnp';
import { downloadToFile, saveToLibrary } from '@/lib/files';
import { useApp } from '@/lib/store';
import { useViewfinder } from '@/lib/viewfinder';

const TIMERS = [0, 2, 10];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ViewfinderScreen() {
  const v = useViewfinder();
  // The tab only exists while connected; this guard covers the frame in
  // which the session ends before the tab bar drops the tab.
  if (v.phase !== 'connected' || !v.session || !v.info) return <View style={styles.root} />;
  return <Viewfinder s={v.session} info={v.info} disconnect={v.disconnect} />;
}

function Viewfinder({ s, info, disconnect }: { s: RvfSession; info: RvfInfo; disconnect: () => void }) {
  const insets = useSafeAreaInsets();
  const { settings, update, log } = useApp();
  const [zoom, setZoom] = useState(info.defaultZoom);
  const [flash, setFlash] = useState(info.defaultFlash);
  const [timer, setTimer] = useState(0);
  const [resolution, setResolution] = useState<string | undefined>(info.resolutions[0]);
  const [shots, setShots] = useState<number | undefined>(info.availShots);
  const [busy, setBusy] = useState<null | 'shot' | 'zoom' | 'save'>(null);
  const [last, setLast] = useState<ShotResult>();
  // Quality of the running stream. Changing it needs a careful sequence
  // (see switchQuality), so the setting only applies on the next connect.
  const [quality, setQuality] = useState<'high' | 'low'>(settings.streamQuality);
  const [switching, setSwitching] = useState(false);

  useEffect(
    () =>
      onCameraEvent((p) => {
        if (p.RVF_FLASH_STATUS != null) log(`Flash pronto: ${p.RVF_FLASH_STATUS}`);
      }),
    [log],
  );

  /**
   * Opening the other stream while the camera still serves the first one
   * crashed both the camera and the player. Close the stream, let the camera
   * settle, ask it to switch the encoder, then open the new URL.
   */
  async function switchQuality() {
    if (switching) return;
    const next = quality === 'high' ? 'low' : 'high';
    setSwitching(true);
    log(`Visor: trocando qualidade para ${next}`);
    try {
      await wait(1000);
      if (s.supports('SetStreamQuality')) {
        await s.setStreamQuality(next).catch((e) => log(`SetStreamQuality falhou: ${String(e)}`));
        await wait(700);
      }
      setQuality(next);
      update({ streamQuality: next });
    } finally {
      setSwitching(false);
    }
  }

  async function run<T>(kind: 'shot' | 'zoom' | 'save', fn: () => Promise<T>) {
    setBusy(kind);
    try {
      return await fn();
    } catch (e) {
      Alert.alert('Erro', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function shoot() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    const r = await run('shot', () => s.shoot());
    if (r) {
      setLast(r);
      if (r.availShots != null) setShots(r.availShots);
      log(`Foto: ${r.url}`);
    }
  }

  async function saveLast() {
    if (!last?.url) return;
    await run('save', async () => {
      const name = last.url.split('/').pop() ?? `foto_${Date.now()}.jpg`;
      const file = await downloadToFile(last.url, name);
      await saveToLibrary(file);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Salvo', `${name} foi salva na galeria (álbum Smart Camera).`);
    });
  }

  // ---------- connected ----------
  return (
    <View style={styles.root}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <GlassGroup style={styles.row}>
          <GlassIconButton icon={{ ios: 'xmark', android: 'close' }} size={40} label="" onPress={disconnect} />
          <Text style={styles.model} numberOfLines={1}>
            {cameraLabel(s.desc)}
          </Text>
          {shots != null ? <GlassPill icon={{ ios: 'photo.stack', android: 'photo_library' }} text={`${shots}`} /> : null}
          <GlassPill
            text={resolution ? resolution.replace('x', '×') : '—'}
            onPress={() =>
              choose(
                'Resolução da foto',
                info.resolutions.map((r) => ({ label: r.replace('x', ' × '), value: r })),
                async (r) => {
                  const n = await run('zoom', () => s.setResolution(r));
                  setResolution(r);
                  if (n != null) setShots(n);
                },
              )
            }
          />
          <GlassPill
            text={switching ? '…' : quality === 'high' ? 'VGA' : 'QVGA'}
            onPress={switchQuality}
          />
        </GlassGroup>
      </View>

      <View style={styles.stage}>
        {switching ? (
          <View style={styles.switching}>
            <ActivityIndicator color="#fff" />
            <Text style={styles.body}>Trocando a qualidade…</Text>
          </View>
        ) : (
          <LiveView cameraUrl={s.streamUrl(quality)} crop={settings.cropLetterbox} latency={settings.liveLatency} log={log} />
        )}
        {busy === 'shot' ? (
          <View style={styles.shotOverlay}>
            <ActivityIndicator color="#fff" size="large" />
            <Text style={styles.body}>Focando e fotografando…</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 72 }]}>
        <GlassGroup style={[styles.row, { justifyContent: 'center', gap: 18 }]}>
          <GlassIconButton
            icon={flash === 'off' ? { ios: 'bolt.slash.fill', android: 'flash_off' } : { ios: 'bolt.badge.automatic.fill', android: 'flash_auto' }}
            label={flash === 'off' ? 'Flash off' : 'Flash auto'}
            active={flash !== 'off'}
            onPress={async () => {
              const next = flash === 'off' ? (info.flashModes.find((m) => m !== 'off') ?? 'auto') : 'off';
              await run('zoom', () => s.setFlash(next));
              setFlash(next);
            }}
          />
          <GlassIconButton
            icon={timer ? { ios: 'timer', android: 'timer' } : { ios: 'timer', android: 'timer_off' }}
            label={timer ? `${timer}s` : 'Timer'}
            active={timer > 0}
            onPress={async () => {
              const next = TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length];
              await run('zoom', () => s.setTimer(next));
              setTimer(next);
            }}
          />
          <GlassIconButton
            icon={{ ios: 'minus.magnifyingglass', android: 'zoom_out' }}
            label="Zoom −"
            disabled={zoom <= 0}
            busy={busy === 'zoom'}
            onPress={async () => {
              const z = await run('zoom', () => s.zoom('out'));
              if (z != null && !Number.isNaN(z)) setZoom(z);
            }}
          />
          <GlassIconButton
            icon={{ ios: 'plus.magnifyingglass', android: 'zoom_in' }}
            label="Zoom +"
            disabled={zoom >= info.maxZoom}
            busy={busy === 'zoom'}
            onPress={async () => {
              const z = await run('zoom', () => s.zoom('in'));
              if (z != null && !Number.isNaN(z)) setZoom(z);
            }}
          />
        </GlassGroup>

        <Text style={styles.zoomText}>{zoom}× / {info.maxZoom}</Text>

        <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 28 }]}>
          <Pressable onPress={saveLast} disabled={!last || busy === 'save'} style={styles.thumbBox}>
            {last?.thumbUrl ? (
              <Image source={{ uri: last.thumbUrl }} style={styles.thumb} contentFit="cover" transition={200} />
            ) : (
              <Glass style={styles.thumb} />
            )}
            {busy === 'save' ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#fff" /> : null}
          </Pressable>

          <Pressable onPress={shoot} disabled={!!busy} accessibilityLabel="Fotografar">
            {({ pressed }) => (
              <View style={[styles.shutterRing, pressed && { transform: [{ scale: 0.94 }] }]}>
                <View style={[styles.shutter, busy === 'shot' && { backgroundColor: '#bbb' }]} />
              </View>
            )}
          </Pressable>

          <View style={styles.thumbBox}>
            {last ? <Text style={styles.saveHint}>Toque na miniatura para salvar</Text> : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  switching: { width: '100%', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#000' },
  model: { flex: 1, color: '#fff', fontSize: 15, fontWeight: '600', marginLeft: 4 },
  body: { color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stage: { flex: 1, justifyContent: 'center' },
  shotOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', gap: 10 },
  bottom: { gap: 14 },
  zoomText: { color: 'rgba(255,255,255,0.7)', textAlign: 'center', fontVariant: ['tabular-nums'], fontSize: 12 },
  thumbBox: { width: 64, height: 64, justifyContent: 'center' },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  saveHint: { color: 'rgba(255,255,255,0.6)', fontSize: 10, textAlign: 'center' },
  shutterRing: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#fff' },
});
