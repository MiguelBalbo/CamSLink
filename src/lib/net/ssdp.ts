/**
 * SSDP discovery as the official app does it (§8.1 / §8.2):
 * M-SEARCH, ST: ssdp:all, sent 3x. Remote Viewfinder answers on 1900,
 * MobileLink on **1901**. The LOCATION path (/smp_N_) is dynamic, so it must
 * always be read from the reply.
 *
 * iOS: sending to a multicast group (or broadcast) needs the
 * com.apple.developer.networking.multicast entitlement, which this app does
 * not have. So the M-SEARCH also goes unicast straight to the camera, in two
 * HOST variants, and every datagram that comes back is logged for diagnosis.
 */
import { Buffer } from 'buffer';
import dgram from 'react-native-udp';

const GROUP = '239.255.255.250';

export type SsdpResult = { location: string; from: string; raw: string };

function mSearchMessage(host: string, port: number, st = 'ssdp:all') {
  return Buffer.from(
    'M-SEARCH * HTTP/1.1\r\n' +
      `HOST: ${host}:${port}\r\n` +
      'MAN: "ssdp:discover"\r\n' +
      'MX: 3\r\n' +
      `ST: ${st}\r\n\r\n`,
    'utf8',
  );
}

export function mSearch(opts: {
  cameraIp: string;
  port: 1900 | 1901;
  timeoutMs?: number;
  log?: (m: string) => void;
}): Promise<SsdpResult | null> {
  const { cameraIp, port, timeoutMs = 6000, log } = opts;
  const broadcast = cameraIp.replace(/\.\d+$/, '.255');

  // [destination, message] in the order they are tried each round.
  const sends: [string, Buffer, string][] = [
    [cameraIp, mSearchMessage(GROUP, port), 'unicast'],
    [cameraIp, mSearchMessage(cameraIp, port), 'unicast/HOST câmera'],
    [cameraIp, mSearchMessage(GROUP, port, 'upnp:rootdevice'), 'unicast/rootdevice'],
    [GROUP, mSearchMessage(GROUP, port), 'multicast'],
    [broadcast, mSearchMessage(GROUP, port), 'broadcast'],
  ];

  return new Promise((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reusePort: true });
    // The package's typings omit the EventEmitter methods it inherits.
    const events = socket as unknown as { on: (ev: string, cb: (...a: any[]) => void) => void };
    const timers: ReturnType<typeof setTimeout>[] = [];
    const failed = new Set<string>();
    let received = 0;
    let done = false;

    const finish = (r: SsdpResult | null) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      try {
        socket.close();
      } catch {}
      if (!r) log?.(`SSDP: nenhuma resposta da câmera em ${timeoutMs / 1000}s (${received} pacotes recebidos de outros)`);
      resolve(r);
    };
    timers.push(setTimeout(() => finish(null), timeoutMs));

    events.on('message', (data: Buffer, rinfo: { address: string; port: number }) => {
      const text = Buffer.from(data).toString('utf8');
      const m = /location:\s*(\S+)/i.exec(text);
      const locHost = m ? /^https?:\/\/([^/:]+)/i.exec(m[1])?.[1] : undefined;
      const from = rinfo.address.replace(/^::ffff:/, '');
      if (m && (from === cameraIp || locHost === cameraIp)) {
        log?.(`SSDP: resposta de ${from}:${rinfo.port} → ${m[1]}`);
        finish({ location: m[1], from, raw: text });
      } else {
        received++;
        log?.(`SSDP: pacote de ${from}:${rinfo.port} ignorado: ${text.split('\r\n')[0].slice(0, 80)}`);
      }
    });
    events.on('error', (e: unknown) => log?.(`SSDP erro no socket: ${String(e)}`));

    socket.bind(0, () => {
      log?.(`SSDP: socket pronto; M-SEARCH para ${cameraIp}:${port} (unicast), multicast e broadcast`);
      try {
        (socket as unknown as { setBroadcast: (f: boolean) => void }).setBroadcast(true);
      } catch {}
      // Three rounds like the app, 700 ms apart.
      for (let round = 0; round < 3; round++) {
        timers.push(
          setTimeout(() => {
            for (const [addr, msg, label] of sends) {
              if (failed.has(label)) continue;
              socket.send(msg, 0, msg.length, port, addr, (err?: unknown) => {
                if (err && !failed.has(label)) {
                  failed.add(label);
                  log?.(`SSDP: envio ${label} para ${addr}:${port} falhou (${String((err as Error)?.message ?? err)})`);
                }
              });
            }
          }, round * 700),
        );
      }
    });
  });
}

export function pathOf(url: string) {
  return url.replace(/^https?:\/\/[^/]+/i, '') || '/';
}
