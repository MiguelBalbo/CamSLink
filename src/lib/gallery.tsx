import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { MobileLinkSession, type MediaItem } from './camera/mobilelink';
import { clearActiveConnection, confirmSwitch, setActiveConnection } from './connection';
import { downloadToFile, saveToLibrary } from './files';
import { useApp } from './store';

export type GalleryPhase = 'idle' | 'discovering' | 'waiting-accept' | 'loading' | 'ready' | 'error';

type Ctx = {
  phase: GalleryPhase;
  error?: string;
  items: MediaItem[];
  connect: () => Promise<void>;
  refresh: () => Promise<void>;
  disconnect: () => void;
  /** Downloads the original from :7679 and saves it to the photo library. */
  save: (item: MediaItem, onProgress?: (p: number) => void) => Promise<void>;
  saved: Set<string>;
};

const GalleryContext = createContext<Ctx | null>(null);

export function GalleryProvider({ children }: { children: ReactNode }) {
  const { settings, log, resolveNetwork } = useApp();
  const [phase, setPhase] = useState<GalleryPhase>('idle');
  const [error, setError] = useState<string>();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const session = useRef<MobileLinkSession | null>(null);
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    const s = session.current;
    if (!s) return;
    setPhase('loading');
    const all = await s.listAll();
    log(`MobileLink: ${all.length} itens`);
    setItems(all);
    setPhase('ready');
  }, [log]);

  const disconnect = useCallback(() => {
    abort.current?.abort();
    session.current?.close();
    session.current = null;
    clearActiveConnection('mobilelink');
    setItems([]);
    setPhase('idle');
  }, []);

  // Notice when the camera ends the session (mode left, camera off, Wi-Fi lost).
  const connected = phase === 'ready' || phase === 'loading';
  useEffect(() => {
    if (!connected) return;
    let fails = 0;
    let busy = false;
    const id = setInterval(async () => {
      const s = session.current;
      if (!s || busy) return;
      busy = true;
      const ok = await s.alive();
      busy = false;
      if (session.current !== s) return;
      fails = ok ? 0 : fails + 1;
      if (fails >= 2) {
        log('MobileLink: a câmera não responde mais; conexão encerrada');
        session.current = null;
        clearActiveConnection('mobilelink');
        setItems([]);
        setError('A conexão com a câmera foi encerrada. Abra o MobileLink na câmera e conecte de novo.');
        setPhase('error');
      }
    }, 5000);
    return () => clearInterval(id);
  }, [connected, log]);

  const connect = useCallback(async () => {
    if (!(await confirmSwitch('mobilelink'))) return;
    // Simulator screenshots only: EXPO_PUBLIC_DEMO=1 at bundle time fills
    // the grid with sample images instead of talking to a camera.
    if (process.env.EXPO_PUBLIC_DEMO === '1') {
      const demo = Array.from({ length: 45 }, (_, i): MediaItem => {
        const url = `https://picsum.photos/seed/cam${i}/400/400`;
        return { id: `demo${i}`, parentId: '1', title: `SAM_${1000 + i}`, kind: i % 9 === 4 ? 'video' : 'image', original: { url }, thumb: { url }, all: [{ url }] };
      });
      setItems(demo);
      setPhase('ready');
      return;
    }
    setError(undefined);
    setPhase('discovering');
    abort.current = new AbortController();
    try {
      const { localIp, cameraIp } = await resolveNetwork();
      log(`MobileLink: celular ${localIp}, câmera ${cameraIp}`);
      const s = new MobileLinkSession(cameraIp, localIp, settings.mac, log);
      await s.connect({
        allowFallback: settings.allowFallback,
        signal: abort.current.signal,
        onWaitingForAccept: () => setPhase('waiting-accept'),
      });
      session.current = s;
      setActiveConnection('mobilelink', disconnect);
      await load();
    } catch (e) {
      session.current = null;
      if (abort.current?.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  }, [resolveNetwork, settings.mac, settings.allowFallback, log, load, disconnect]);

  const refresh = useCallback(async () => {
    try {
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  }, [load]);

  const save = useCallback(
    async (item: MediaItem, onProgress?: (p: number) => void) => {
      const ext = item.kind === 'video' ? '.mp4' : '.jpg';
      const name = /\.\w{3,4}$/.test(item.title) ? item.title : `${item.title}${ext}`;
      const file = await downloadToFile(item.original.url, name, (r, t) =>
        onProgress?.(t > 0 ? r / t : item.original.size ? r / item.original.size : 0),
      );
      await saveToLibrary(file);
      setSaved((s) => new Set(s).add(item.id));
      log(`Salvo: ${name}`);
    },
    [log],
  );

  const value = useMemo(
    () => ({ phase, error, items, connect, refresh, disconnect, save, saved }),
    [phase, error, items, connect, refresh, disconnect, save, saved],
  );
  return <GalleryContext value={value}>{children}</GalleryContext>;
}

export function useGallery() {
  const ctx = use(GalleryContext);
  if (!ctx) throw new Error('useGallery fora do GalleryProvider');
  return ctx;
}
