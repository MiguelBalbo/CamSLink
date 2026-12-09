import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { bindToWifi } from '../../modules/wifi-bind';

export type Settings = {
  /** Empty = derive from the phone's IP (camera is always .1 on its AP). */
  cameraIp: string;
  /** Suffix of the special User-Agent. The app used Android 6's fake MAC. */
  mac: string;
  streamQuality: 'high' | 'low';
  /** Hide the letterbox bars of the 640×480 stream (picture is 16:9). */
  cropLetterbox: boolean;
  /** VLC buffer: trade delay for smoothness on the lossy soft AP. */
  liveLatency: 'low' | 'balanced' | 'smooth';
  autoSaveReceived: boolean;
  /**
   * Handshake on the usual /smp_N_ path when neither SSDP nor the HTTP probe
   * finds the description. On by default since iOS blocks SSDP multicast.
   */
  allowFallback: boolean;
  /** Version of the stored settings, for migrations. */
  schema: number;
};

const DEFAULTS: Settings = {
  cameraIp: '',
  mac: '02:00:00:00:00:00',
  streamQuality: 'high',
  cropLetterbox: true,
  liveLatency: 'balanced',
  autoSaveReceived: true,
  allowFallback: true,
  schema: 2,
};

/** Upgrades settings saved by older builds. */
function migrate(saved: Partial<Settings>): Settings {
  const s = { ...DEFAULTS, ...saved };
  // v2: the SSDP fallback became the default (builds before it saved false).
  if ((saved.schema ?? 1) < 2) s.allowFallback = true;
  s.schema = DEFAULTS.schema;
  return s;
}

// Also kept on disk (Documents/smartcam-log.txt) so it can be pulled over USB.
let logFile: File | null = null;
function appendLogFile(msg: string) {
  try {
    if (!logFile) {
      logFile = new File(Paths.document, 'smartcam-log.txt');
      if (!logFile.exists) logFile.create();
    }
    Promise.resolve(logFile.write(`${new Date().toISOString()} ${msg}\n`, { append: true })).catch(() => {});
  } catch {}
}

export type LogLine = { t: number; msg: string };

type Ctx = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  logs: LogLine[];
  log: (msg: string) => void;
  clearLogs: () => void;
  /** Settings were loaded from storage. */
  ready: boolean;
  /** Phone IP on the camera AP and the camera IP. */
  resolveNetwork: () => Promise<{ localIp: string; cameraIp: string }>;
};

const SettingsContext = createContext<Ctx | null>(null);
const KEY = 'smartcam.settings.v1';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [ready, setReady] = useState(false);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => v && setSettings(migrate(JSON.parse(v))))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const log = useCallback((msg: string) => {
    console.log('[smartcam]', msg);
    appendLogFile(msg);
    setLogs((l) => [...l.slice(-299), { t: Date.now(), msg }]);
  }, []);

  const resolveNetwork = useCallback(async () => {
    // Don't trust the network "type": the camera's AP has no internet, so with
    // mobile data on the OS reports the default path as cellular even while
    // Wi-Fi is connected. The Wi-Fi interface address is what matters.
    bindToWifi();
    const localIp = await Network.getIpAddressAsync().catch(() => '');
    const s = settingsRef.current;
    const isIpv4 = /^\d+\.\d+\.\d+\.\d+$/.test(localIp) && localIp !== '0.0.0.0';
    if (!isIpv4) {
      throw new Error('Conecte o celular ao Wi‑Fi da câmera (AP_SSC_<modelo>_…) primeiro.');
    }
    // Samsung Smart Cameras hand out 192.168.10x.x (the WB30F firmware's
    // gateway table has 101–105; other models are assumed to stay in 100–109).
    const onCameraAp = /^192\.168\.(10\d)\.\d+$/.test(localIp);
    if (!onCameraAp && !s.cameraIp.trim()) {
      throw new Error(
        `O celular está no IP ${localIp}, que não é da rede da câmera (192.168.10x.x). Conecte ao Wi‑Fi AP_SSC_… da câmera ou informe o IP da câmera nos Ajustes.`,
      );
    }
    const cameraIp = s.cameraIp.trim() || localIp.replace(/\.\d+$/, '.1');
    log(`Rede: celular ${localIp}, câmera ${cameraIp}`);
    return { localIp, cameraIp };
  }, [log]);

  const value = useMemo(
    () => ({ settings, update, logs, log, clearLogs: () => setLogs([]), ready, resolveNetwork }),
    [settings, update, logs, log, ready, resolveNetwork],
  );
  return <SettingsContext value={value}>{children}</SettingsContext>;
}

export function useApp() {
  const ctx = use(SettingsContext);
  if (!ctx) throw new Error('useApp fora do SettingsProvider');
  return ctx;
}
