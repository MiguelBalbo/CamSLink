/**
 * One camera connection at a time. The camera is in a single Wi-Fi mode
 * (Remote Viewfinder, MobileLink or Selective Push), so starting another mode
 * asks the user to end the current one first.
 */
import { Alert } from 'react-native';

export type Mode = 'rvf' | 'mobilelink' | 'receive';

const LABEL: Record<Mode, string> = {
  rvf: 'Visor (Remote Viewfinder)',
  mobilelink: 'Galeria (MobileLink)',
  receive: 'Receber (envio selecionado)',
};

let active: { mode: Mode; end: () => void } | null = null;

export function setActiveConnection(mode: Mode, end: () => void) {
  active = { mode, end };
}

export function clearActiveConnection(mode: Mode) {
  if (active?.mode === mode) active = null;
}

/** Resolves true when `mode` may connect (ending the other one if the user agrees). */
export function confirmSwitch(mode: Mode): Promise<boolean> {
  const current = active;
  if (!current || current.mode === mode) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(
      'Encerrar a conexão atual?',
      `Você está conectado em ${LABEL[current.mode]}. Para usar ${LABEL[mode]}, a conexão anterior será encerrada. Troque também o modo Wi‑Fi na câmera.`,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Encerrar e conectar',
          style: 'destructive',
          onPress: () => {
            try {
              current.end();
            } catch {}
            if (active === current) active = null;
            resolve(true);
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
