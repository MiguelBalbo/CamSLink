/**
 * Local proxy for the RVF live stream.
 *
 * The camera serves `livestream.avi` with Range support (206). VLC treats that
 * as a seekable file, jumps to the end looking for the AVI index and opens
 * extra connections, which a live camera stream cannot serve. The PC client
 * that worked (§8.6) made one sequential read with the app's ffmpeg User-Agent.
 *
 * This proxy does exactly that: a single upstream connection to the camera,
 * re-served to VLC on 127.0.0.1 as a plain, non-seekable HTTP/1.0 200 stream.
 */
import { Buffer } from 'buffer';
import TcpSocket from 'react-native-tcp-socket';

import { AviH264Demuxer } from './aviDemux';
import { tcpOptions } from './http';

const LOCAL_PORT = 18765;

type Logger = (m: string) => void;

let server: ReturnType<typeof TcpSocket.createServer> | null = null;
let target: { host: string; port: number; path: string } | null = null;
let active: { client: any; upstream: any } | null = null;
// The camera crashed when the stream was reopened in a burst (quality switch,
// player retries). Keep a gap between upstream connections.
const MIN_GAP_MS = 1500;
let lastUpstreamEnd = 0;
let logger: Logger = () => {};

function closeActive(reason: string) {
  if (!active) return;
  const a = active;
  active = null;
  logger(`Stream: encerrando conexão anterior (${reason})`);
  try {
    a.upstream?.destroy();
  } catch {}
  try {
    a.client.destroy();
  } catch {}
  lastUpstreamEnd = Date.now();
}

function handleClient(client: any) {
  // One camera stream at a time: a new VLC connection replaces the old one.
  closeActive('nova conexão do player');
  const t = target;
  if (!t) {
    client.destroy();
    return;
  }
  const started = Date.now();
  let head = Buffer.alloc(0);
  let headDone = false;
  let bytes = 0;
  let lastReport = started;

  const demux = new AviH264Demuxer();
  let lastStats = { frames: 0, keyframes: 0, resyncs: 0 };
  const me: { client: any; upstream: any } = { client, upstream: null };
  active = me;
  let clientGone = false;
  client.on('close', () => {
    clientGone = true;
  });

  const delay = Math.max(0, lastUpstreamEnd + MIN_GAP_MS - Date.now());
  if (delay) logger(`Stream: aguardando ${delay} ms antes de reabrir na câmera`);
  setTimeout(() => {
    if (clientGone || active !== me) return;
    openUpstream();
  }, delay);

  function openUpstream() {
    const upstream = TcpSocket.createConnection(tcpOptions(t!.host, t!.port), () => {
      logger(`Stream: conectado em ${t!.host}:${t!.port}${t!.path}`);
      upstream.write(
        `GET ${t!.path} HTTP/1.1\r\nUser-Agent: Lavf/55.19.104\r\nAccept: */*\r\nRange: bytes=0-\r\n` +
          `Connection: close\r\nHost: ${t!.host}:${t!.port}\r\nIcy-MetaData: 1\r\n\r\n`,
      );
    });
    me.upstream = upstream;

    upstream.on('data', (d) => {
      let chunk = typeof d === 'string' ? Buffer.from(d, 'latin1') : Buffer.from(d);
      if (!headDone) {
        head = Buffer.concat([head, chunk]);
        const i = head.indexOf('\r\n\r\n');
        if (i < 0) return;
        const status = head.slice(0, head.indexOf('\r\n')).toString('latin1');
        logger(`Stream: câmera respondeu "${status}" em ${Date.now() - started} ms`);
        if (!/ 20[06] /.test(status)) {
          client.destroy();
          upstream.destroy();
          return;
        }
        headDone = true;
        client.write(
          'HTTP/1.0 200 OK\r\nContent-Type: video/h264\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n',
        );
        chunk = head.slice(i + 4);
      }
      if (chunk.length) {
        bytes += chunk.length;
        // VLC gets raw H.264, not the camera's AVI (see aviDemux).
        for (const out of demux.push(chunk)) client.write(out);
      }
      const now = Date.now();
      if (now - lastReport > 5000) {
        lastReport = now;
        const st = demux.stats;
        logger(
          `Stream: ${(bytes / 1024).toFixed(0)} KB em ${((now - started) / 1000).toFixed(0)} s · ` +
            `${st.frames - lastStats.frames} quadros, ${st.keyframes - lastStats.keyframes} keyframes, ` +
            `${st.resyncs - lastStats.resyncs} ressincronizações (${st.format})`,
        );
        lastStats = { frames: st.frames, keyframes: st.keyframes, resyncs: st.resyncs };
      }
    });
    upstream.on('close', end('câmera'));
    upstream.on('error', (e: unknown) => logger(`Stream: erro na câmera: ${String(e)}`));
  }

  let ended = false;
  function end(who: string) {
    return () => {
      if (ended) return;
      ended = true;
      if (active === me) active = null;
      if (me.upstream) lastUpstreamEnd = Date.now();
      logger(
        `Stream: ${who} fechou após ${((Date.now() - started) / 1000).toFixed(1)} s e ${(bytes / 1024).toFixed(0)} KB`,
      );
      try {
        me.upstream?.destroy();
      } catch {}
      try {
        client.destroy();
      } catch {}
    };
  }
  client.on('close', end('player'));
  client.on('error', () => {});
  // VLC's request is ignored on purpose: we always send our own.
  client.on('data', () => {});
}

/** Returns the local URL that VLC should play for `cameraUrl`. */
export async function proxyStream(cameraUrl: string, log: Logger): Promise<string> {
  const m = /^http:\/\/([^/:]+)(?::(\d+))?(\/.*)$/i.exec(cameraUrl);
  if (!m) return cameraUrl;
  logger = log;
  target = { host: m[1], port: Number(m[2] ?? 80), path: m[3] };
  if (!server) {
    const s = TcpSocket.createServer(handleClient);
    await new Promise<void>((resolve, reject) => {
      s.on('error', reject);
      s.listen({ port: LOCAL_PORT, host: '127.0.0.1', reuseAddress: true }, () => resolve());
    });
    server = s;
    log(`Stream: proxy local em 127.0.0.1:${LOCAL_PORT}`);
  }
  return `http://127.0.0.1:${LOCAL_PORT}/live.avi?t=${Date.now()}`;
}

export function stopStream() {
  closeActive('visor fechado');
}
