import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { clearActiveConnection, confirmSwitch, setActiveConnection } from './connection';
import { SelectivePushReceiver, type IncomingFile } from './camera/selectivePush';
import { saveToLibrary } from './files';
import { useApp } from './store';

type State = 'idle' | 'starting' | 'listening' | 'error';

type Ctx = {
  state: State;
  error?: string;
  files: IncomingFile[];
  start: () => Promise<void>;
  stop: () => void;
  saveFile: (f: IncomingFile) => Promise<void>;
};

const ReceiveContext = createContext<Ctx | null>(null);

/** Keeps the Selective Push receiver alive while the user switches tabs. */
export function ReceiveProvider({ children }: { children: ReactNode }) {
  const { settings, log, resolveNetwork } = useApp();
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState<string>();
  const [files, setFiles] = useState<IncomingFile[]>([]);
  const rx = useRef<SelectivePushReceiver | null>(null);
  const autoSave = useRef(settings.autoSaveReceived);
  useEffect(() => {
    autoSave.current = settings.autoSaveReceived;
  }, [settings.autoSaveReceived]);

  const saveFile = useCallback(async (f: IncomingFile) => {
    if (!f.file) return;
    await saveToLibrary(f.file);
    log(`Salvo na galeria: ${f.name}`);
  }, [log]);

  const stop = useCallback(() => {
    rx.current?.stop();
    rx.current = null;
    clearActiveConnection('receive');
    setState('idle');
  }, []);

  const start = useCallback(async () => {
    if (!(await confirmSwitch('receive'))) return;
    rx.current?.stop();
    setError(undefined);
    setState('starting');
    try {
      const { localIp, cameraIp } = await resolveNetwork();
      const r = new SelectivePushReceiver(
        cameraIp,
        localIp,
        settings.mac,
        log,
        (f) => setFiles((list) => [f, ...list.filter((x) => x.id !== f.id)]),
        async (f) => {
          if (autoSave.current) await saveFile(f);
        },
      );
      rx.current = r;
      await r.start();
      setState('listening');
      setActiveConnection('receive', stop);
    } catch (e) {
      rx.current?.stop();
      rx.current = null;
      setError(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  }, [resolveNetwork, settings.mac, log, saveFile, stop]);

  const value = useMemo(() => ({ state, error, files, start, stop, saveFile }), [state, error, files, start, stop, saveFile]);
  return <ReceiveContext value={value}>{children}</ReceiveContext>;
}

export function useReceive() {
  const ctx = use(ReceiveContext);
  if (!ctx) throw new Error('useReceive fora do ReceiveProvider');
  return ctx;
}
