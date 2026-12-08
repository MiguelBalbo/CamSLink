import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import VLCPlayer from 'react-native-vlc-media-player/VLCPlayer';

import { proxyStream, stopStream } from '@/lib/net/streamProxy';

/**
 * The RVF stream is an AVI with H.264 640×480 where the picture is 16:9 with
 * black bars (§8.6). With `crop` we size the 4:3 video so only the 16:9 area
 * shows: video height = width·3/4, window height = width·9/16.
 */
const CACHE_MS = { low: 150, balanced: 500, smooth: 1200 } as const;

export function LiveView({
  cameraUrl,
  crop,
  latency,
  log,
}: {
  cameraUrl: string;
  crop: boolean;
  latency: keyof typeof CACHE_MS;
  log: (m: string) => void;
}) {
  const [width, setWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  // VLC plays a local, non-seekable copy of the camera stream (see streamProxy).
  useEffect(() => {
    let alive = true;
    proxyStream(cameraUrl, log)
      .then((u) => alive && setUrl(u))
      .catch((e) => log(`Stream: proxy falhou (${String(e)}); tocando direto`));
    return () => {
      alive = false;
      stopStream();
    };
  }, [cameraUrl, log]);
  const videoH = width * 0.75;
  const windowH = crop ? width * (9 / 16) : videoH;

  return (
    <View style={styles.wrap} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && url ? (
        <View style={{ width, height: windowH, overflow: 'hidden', justifyContent: 'center', backgroundColor: '#000' }}>
          <VLCPlayer
            key={url}
            style={{ width, height: videoH }}
            source={{
              uri: url,
              initType: 2,
              // The camera serves H.264 at ~15 fps. Every frame must be
              // decoded: skipping frames or the loop filter (tried before)
              // breaks the reference chain and smears the picture until the
              // next keyframe. Only the buffer size trades delay for jitter.
              initOptions: [
                `--network-caching=${CACHE_MS[latency]}`,
                `--live-caching=${CACHE_MS[latency]}`,
                // The proxy hands over raw H.264 (Annex-B) extracted from the
                // AVI, so skip probing and tell VLC the camera's frame rate.
                '--demux=h264',
                '--h264-fps=15',
                // Software decode: VideoToolbox shows macroblock garbage on
                // this camera's stream; 640×480 is cheap for the CPU.
                '--codec=avcodec',
                '--avcodec-hw=none',
                '--no-audio',
                '--no-stats',
                '--no-sub-autodetect-file',
              ],
            }}
            autoplay
            resizeMode="fill"
            onPlaying={() => {
              setPlaying(true);
              log('Player: reproduzindo');
            }}
            onError={() => {
              setPlaying(false);
              log('Player: erro no stream de vídeo');
            }}
            onEnd={() => {
              setPlaying(false);
              log('Player: fim do stream');
            }}
            onStopped={() => log('Player: parado')}
          />
          {!playing ? (
            <View style={styles.overlay}>
              <ActivityIndicator color="#fff" />
              <Text style={styles.hint}>Abrindo o visor…</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 8 },
  hint: { color: 'rgba(255,255,255,0.7)', fontSize: 13 },
});
