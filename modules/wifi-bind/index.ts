import { requireOptionalNativeModule } from 'expo-modules-core';

type WifiBindModule = { bindToWifi(): boolean; unbind(): boolean };

// Android only; iOS already routes the camera's subnet over Wi-Fi.
const native = requireOptionalNativeModule<WifiBindModule>('WifiBind');

export function bindToWifi(): boolean {
  try {
    return native?.bindToWifi() ?? true;
  } catch {
    return false;
  }
}

export function unbindNetwork() {
  try {
    native?.unbind();
  } catch {}
}
