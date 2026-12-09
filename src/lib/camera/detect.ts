/**
 * Works out which Wi-Fi mode the camera was put in, without anything showing
 * up on the camera's screen (no SEC_ User-Agent is sent). What each mode
 * exposes before the app connects (ANALISE_SMART_SHARE.md §5.7, §8):
 *
 *   Selective Push  → neither :7676 nor :7679; only :8100 (/sp/control)
 *   Remote Viewfinder → :7676 and the stream server :7679; the device
 *                       description answers a plain GET with 401
 *   MobileLink      → :7676 only (7679 stays closed until the app pairs);
 *                       the description, if any, answers 404 or 200
 *
 * :8100 is never probed: an empty connection there makes the camera end the
 * Selective Push session and close its sharing screen. With 7676 closed the
 * app goes straight to the real /sp/control announcement instead.
 */
import TcpSocket from 'react-native-tcp-socket';

import type { Mode } from '../connection';
import { rawRequest, tcpOptions } from '../net/http';
import type { Logger } from './upnp';

function portOpen(host: string, port: number, timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (open: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {}
      resolve(open);
    };
    const socket = TcpSocket.createConnection(tcpOptions(host, port), () => finish(true));
    socket.on('error', () => finish(false));
    socket.on('close', () => finish(false));
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

/** True when some /smp_N_ answers a plain GET with 401, which only Remote Viewfinder does. */
async function rvfDescription(host: string, signal?: AbortSignal) {
  for (let n = 0; n <= 8; n++) {
    if (signal?.aborted) return false;
    const r = await rawRequest({
      host,
      port: 7676,
      method: 'GET',
      path: `/smp_${n}_`,
      headerLines: [`HOST: ${host}:7676`, 'User-Agent: Mozilla/5.0', 'Connection: close'],
      timeoutMs: 1200,
      signal,
    }).catch(() => null);
    if (r?.status === 401) return true;
  }
  return false;
}

export async function detectMode(cameraIp: string, log: Logger, signal?: AbortSignal): Promise<Mode> {
  log(`Detectando o modo da câmera em ${cameraIp}`);
  const [upnp, stream] = await Promise.all([portOpen(cameraIp, 7676), portOpen(cameraIp, 7679)]);
  log(`   portas: 7676 ${upnp ? 'aberta' : 'fechada'}, 7679 ${stream ? 'aberta' : 'fechada'}`);
  if (signal?.aborted) throw new Error('Cancelado');

  let mode: Mode;
  if (!upnp) mode = 'receive';
  else if (!stream) mode = 'mobilelink';
  else mode = (await rvfDescription(cameraIp, signal)) ? 'rvf' : 'mobilelink';
  if (signal?.aborted) throw new Error('Cancelado');
  log(`   modo detectado: ${mode}`);
  return mode;
}
