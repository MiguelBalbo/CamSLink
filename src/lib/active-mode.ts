import type { Mode } from './connection';
import { useGallery } from './gallery';
import { useReceive } from './receive';
import { useViewfinder } from './viewfinder';

/** The sharing mode the camera is connected in, or null. Drives the tab bar. */
export function useActiveMode(): Mode | null {
  const v = useViewfinder();
  const g = useGallery();
  const rx = useReceive();
  if (v.phase === 'connected') return 'rvf';
  if (g.phase === 'ready' || g.phase === 'loading') return 'mobilelink';
  if (rx.state === 'listening') return 'receive';
  return null;
}
