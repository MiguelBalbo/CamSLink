import * as Haptics from 'expo-haptics';
import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { RvfSession, type RvfInfo } from './camera/rvf';
import { clearActiveConnection, confirmSwitch, setActiveConnection } from './connection';
import { useApp } from './store';

export type ViewfinderPhase = 'idle' | 'discovering' | 'waiting-accept' | 'connected' | 'error';

type Ctx = {
  phase: ViewfinderPhase;
  error?: string;
  session: RvfSession | null;
  info?: RvfInfo;
  connect: () => Promise<void>;
  disconnect: () => void;
};

const ViewfinderContext = createContext<Ctx | null>(null);

/**
 * Remote Viewfinder session. It lives above the tab navigator because the
 * Visor tab only exists while connected, and showing or hiding a native tab
 * remounts the navigator.
 */
export function ViewfinderProvider({ children }: { children: ReactNode }) {
  const { settings, log, resolveNetwork } = useApp();
  const [phase, setPhase] = useState<ViewfinderPhase>('idle');
  const [error, setError] = useState<string>();
  const [session, setSession] = useState<RvfSession | null>(null);
  const [info, setInfo] = useState<RvfInfo>();
  const abort = useRef<AbortController | null>(null);
  const current = useRef<RvfSession | null>(null);

  const disconnect = useCallback(() => {
    abort.current?.abort();
    current.current?.close();
    current.current = null;
    clearActiveConnection('rvf');
    setSession(null);
    setInfo(undefined);
    setPhase('idle');
  }, []);

  const connect = useCallback(async () => {
    if (!(await confirmSwitch('rvf'))) return;
    setError(undefined);
    setPhase('discovering');
    abort.current = new AbortController();
    try {
      const { localIp, cameraIp } = await resolveNetwork();
      log(`Remote Viewfinder: celular ${localIp}, câmera ${cameraIp}`);
      const s = new RvfSession(cameraIp, localIp, settings.mac, log);
      const i = await s.connect({
        allowFallback: settings.allowFallback,
        signal: abort.current.signal,
        onWaitingForAccept: () => setPhase('waiting-accept'),
      });
      current.current = s;
      setSession(s);
      setInfo(i);
      setPhase('connected');
      setActiveConnection('rvf', disconnect);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      if (abort.current?.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  }, [resolveNetwork, settings.mac, settings.allowFallback, log, disconnect]);

  const value = useMemo(
    () => ({ phase, error, session, info, connect, disconnect }),
    [phase, error, session, info, connect, disconnect],
  );
  return <ViewfinderContext value={value}>{children}</ViewfinderContext>;
}

export function useViewfinder() {
  const ctx = use(ViewfinderContext);
  if (!ctx) throw new Error('useViewfinder fora do ViewfinderProvider');
  return ctx;
}
