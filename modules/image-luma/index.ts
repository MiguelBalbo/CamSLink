import { requireOptionalNativeModule } from 'expo-modules-core';

type ImageLumaModule = { averageLuminance(url: string): Promise<number | null> };

const native = requireOptionalNativeModule<ImageLumaModule>('ImageLuma');
const cache = new Map<string, Promise<number | null>>();

/** Average luminance 0–1 of the image at `url` (cached), or null if unknown. */
export function averageLuminance(url: string): Promise<number | null> {
  if (!native) return Promise.resolve(null);
  let p = cache.get(url);
  if (!p) {
    p = native.averageLuminance(url).catch(() => null);
    cache.set(url, p);
  }
  return p;
}
