/**
 * UPnP plumbing shared by Remote Viewfinder and MobileLink, replaying the
 * official app's exact sequence (ANALISE_SMART_SHARE.md §8):
 *
 *   M-SEARCH → GET <LOCATION> HTTP/1.0 with `User-Agent: <PREFIX>_<MAC>`
 *   (camera shows a popup and waits for "Sim") → GET SCPD →
 *   SUBSCRIBE eventSubURL (callback :8059/evetSub) → SOAP POSTs on controlURL.
 *
 * Only the first request carries the special User-Agent; later ones use none.
 */
import { Buffer } from 'buffer';

import { rawRequest, type RawResponse } from '../net/http';
import { startServer, type HttpServer } from '../net/server';
import { mSearch, pathOf } from '../net/ssdp';
import { escapeXml, tag, unescapeXml } from './xml';

export const CD_SERVICE = 'urn:schemas-upnp-org:service:ContentDirectory:1';
export const EVENT_PORT = 8059;
export const EVENT_PATH = '/evetSub'; // sic — the app's spelling

export type Logger = (m: string) => void;

export type DeviceDescription = {
  friendlyName?: string;
  modelName?: string;
  udn?: string;
  controlURL: string;
  eventSubURL?: string;
  SCPDURL?: string;
  /** SOAP actions listed in the SCPD; empty when it could not be read. */
  actions: Set<string>;
  raw: string;
};

/**
 * Human name of the camera. Samsung Smart Cameras publish
 * friendlyName "[Camera]<model>" (e.g. "[Camera]NX300") and a generic
 * modelName ("SP1"), so the friendly name is the useful one.
 */
export function cameraLabel(desc?: DeviceDescription) {
  const f = desc?.friendlyName?.replace(/^\[Camera\]\s*/i, '').trim();
  if (f) return f;
  const m = desc?.modelName?.trim();
  return m && m !== 'SP1' ? m : 'Câmera Samsung';
}

export type HandshakeOptions = {
  cameraIp: string;
  localIp: string;
  mac: string;
  /** "SEC_RVF" (Remote Viewfinder) or "SEC_DSC" (MobileLink). */
  uaPrefix: 'SEC_RVF' | 'SEC_DSC';
  ssdpPort: 1900 | 1901;
  /** Description path this mode usually gets; probed first when SSDP is silent. */
  knownPath: string;
  /** Path to use blindly if SSDP and the HTTP probe both fail. null = abort instead (safer). */
  fallbackPath: string | null;
  log: Logger;
  signal?: AbortSignal;
  onWaitingForAccept?: () => void;
};

export function parseDescription(xml: string): DeviceDescription {
  // Pick the ContentDirectory service block (the camera mixes camera control into it).
  const services = [...xml.matchAll(/<service>([\s\S]*?)<\/service>/gi)].map((m) => m[1]);
  const cd = services.find((s) => /ContentDirectory/i.test(s)) ?? services[0] ?? xml;
  const controlURL = tag(cd, 'controlURL');
  if (!controlURL) throw new Error('Descrição sem controlURL');
  return {
    friendlyName: tag(xml, 'friendlyName'),
    modelName: tag(xml, 'modelName'),
    udn: tag(xml, 'UDN'),
    controlURL,
    eventSubURL: tag(cd, 'eventSubURL'),
    SCPDURL: tag(cd, 'SCPDURL'),
    actions: new Set(),
    raw: xml,
  };
}

/**
 * Finds the device description path without SSDP. The SMP stack numbers its
 * paths /smp_N_ in registration order, so they are tried one by one with a
 * plain User-Agent, which never triggers the camera's accept popup (§2.1):
 * Remote Viewfinder answers the description with 401 (SEC_RVF_ required),
 * MobileLink serves it with 200. The SCPD (200 with <scpd>) and 404s are
 * skipped; control/event paths only hang until the short timeout (§5.2).
 */
async function probeDescription(cameraIp: string, knownPath: string, log: Logger, signal?: AbortSignal) {
  const candidates = [knownPath];
  for (let n = 0; n <= 12; n++) if (`/smp_${n}_` !== knownPath) candidates.push(`/smp_${n}_`);
  for (const path of candidates) {
    if (signal?.aborted) return null;
    const r = await rawRequest({
      host: cameraIp,
      port: 7676,
      method: 'GET',
      path,
      headerLines: [`HOST: ${cameraIp}:7676`, 'User-Agent: Mozilla/5.0', 'Connection: close'],
      timeoutMs: 1500,
      signal,
    }).catch(() => null);
    if (!r) continue;
    const body = r.body.toString('utf8');
    if (r.status === 401 || (r.status === 200 && /<deviceType>/i.test(body) && !/<scpd/i.test(body))) {
      log(`   Descrição encontrada em ${path} (${r.statusLine})`);
      return path;
    }
  }
  log('   Nenhum /smp_N_ respondeu como descrição');
  return null;
}

export async function discoverAndHandshake(o: HandshakeOptions): Promise<DeviceDescription> {
  const { cameraIp, mac, uaPrefix, log } = o;

  log(`1. Descoberta SSDP na porta ${o.ssdpPort}`);
  const found = await mSearch({ cameraIp, port: o.ssdpPort, log });
  let path: string | null = found ? pathOf(found.location) : null;
  if (!path) {
    // iOS drops multicast without Apple's multicast entitlement, and the
    // camera only answers M-SEARCH sent to the group. Find the description
    // over plain HTTP instead (no SEC_ User-Agent, so no popup on the camera).
    log('   SSDP sem resposta; procurando a descrição por HTTP');
    path = await probeDescription(cameraIp, o.knownPath, log, o.signal);
  }
  if (!path && o.fallbackPath) {
    log(`Descrição não encontrada; usando caminho padrão ${o.fallbackPath} (ajuste avançado)`);
    path = o.fallbackPath;
  }
  if (!path) {
    // Safe reachability probe: a plain GET / on 7676 just returns 404 (§5).
    const probe = await rawRequest({
      host: cameraIp,
      port: 7676,
      method: 'GET',
      path: '/',
      headerLines: [`HOST: ${cameraIp}:7676`, 'User-Agent: Mozilla/5.0'],
      timeoutMs: 4000,
    }).catch((e) => ({ statusLine: `falhou: ${String(e?.message ?? e)}`, status: 0 }));
    log(`   Teste TCP ${cameraIp}:7676 → ${probe.statusLine || 'sem resposta'}`);
    throw new Error(
      probe.status > 0
        ? `A câmera está acessível (${cameraIp}:7676), mas não encontrei o serviço dela. Confira se o modo certo está aberto na câmera. Se quiser arriscar, ative "Conectar sem resposta SSDP" em Ajustes → Avançado (tenha a câmera à mão para aceitar).`
        : `Não consegui alcançar a câmera em ${cameraIp}. Confira se o modo certo está aberto na câmera e se o acesso à Rede Local está liberado para o app (Ajustes do iOS → Privacidade → Rede Local).`,
    );
  }
  if (o.signal?.aborted) throw new Error('Cancelado');

  const ua = `${uaPrefix}_${mac}`;
  log(`2. GET ${path} HTTP/1.0 · User-Agent: ${ua}`);
  log('   Aceite a conexão na tela da câmera.');
  o.onWaitingForAccept?.();
  const r = await rawRequest({
    host: cameraIp,
    port: 7676,
    method: 'GET',
    path,
    headerLines: [`HOST: ${cameraIp}:7676`, `User-Agent: ${ua}`],
    // The camera waits for the on-screen answer with no timeout (§2.1).
    timeoutMs: 120000,
    signal: o.signal,
  });
  log(`   ${r.statusLine}`);
  if (r.status !== 200) {
    throw new Error(
      r.status === 401
        ? 'A câmera recusou (401). Confirme o modo na câmera e aceite o pedido na tela.'
        : `Handshake falhou: ${r.statusLine || 'sem resposta'}`,
    );
  }
  const desc = parseDescription(r.body.toString('utf8'));
  log(`   ${desc.friendlyName ?? '?'} · ${desc.modelName ?? '?'} · control ${desc.controlURL}`);

  if (desc.SCPDURL) {
    const s = await rawRequest({
      host: cameraIp,
      port: 7676,
      method: 'GET',
      path: desc.SCPDURL,
      headerLines: [`HOST: ${cameraIp}:7676`],
    }).catch((e) => ({ statusLine: String(e) }) as RawResponse);
    log(`3. GET ${desc.SCPDURL}: ${s.statusLine}`);
    if (s.body) {
      const scpd = s.body.toString('utf8');
      for (const m of scpd.matchAll(/<action>\s*<name>([^<]+)<\/name>/gi)) desc.actions.add(m[1].trim());
      if (desc.actions.size) log(`   Ações: ${[...desc.actions].join(', ')}`);
    }
  }
  return desc;
}

// ---------- events ----------

let eventServer: HttpServer | null = null;
const eventListeners = new Set<(props: Record<string, string>) => void>();

export async function ensureEventServer(log: Logger) {
  if (eventServer) return;
  eventServer = await startServer(
    EVENT_PORT,
    (req) => {
      const chunks: Uint8Array[] = [];
      return {
        onData: (c) => {
          chunks.push(c);
        },
        onEnd: (res) => {
          const body = Buffer.concat(chunks).toString('utf8');
          const props: Record<string, string> = {};
          for (const m of body.matchAll(/<e:property>\s*<(\w+)>([\s\S]*?)<\/\1>\s*<\/e:property>/g)) {
            props[m[1]] = unescapeXml(m[2]);
          }
          log(`NOTIFY ${req.path}: ${Object.entries(props).map(([k, v]) => `${k}=${v}`).join(' ')}`);
          eventListeners.forEach((l) => l(props));
          res.end('HTTP/1.1 200 OK', ['Content-Type: text/html; charset="utf-8"']);
        },
      };
    },
    log,
  ).catch((e) => {
    log(`Servidor de eventos não abriu (${String(e)}); seguindo sem eventos`);
    return null;
  });
}

export function onCameraEvent(l: (props: Record<string, string>) => void) {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}

export async function subscribe(cameraIp: string, localIp: string, eventSubURL: string, log: Logger) {
  await ensureEventServer(log);
  const r = await rawRequest({
    host: cameraIp,
    port: 7676,
    method: 'SUBSCRIBE',
    path: eventSubURL,
    headerLines: [
      `HOST: ${cameraIp}:7676`,
      'Content-Length: 0',
      `CALLBACK: <http://${localIp}:${EVENT_PORT}${EVENT_PATH}>`,
      'NT: upnp:event',
    ],
    timeoutMs: 10000,
  });
  log(`4. SUBSCRIBE ${eventSubURL}: ${r.statusLine} ${r.headers['sid'] ?? ''}`);
  return r.headers['sid'];
}

/**
 * Ends the session on the camera, as the official app's UnsubscribeTask does
 * (UPNPController.unsubscribe in both LiveShutter and FileSharing).
 */
export async function unsubscribe(cameraIp: string, eventSubURL: string, sid: string, log: Logger) {
  const r = await rawRequest({
    host: cameraIp,
    port: 7676,
    method: 'UNSUBSCRIBE',
    path: eventSubURL,
    headerLines: [`HOST: ${cameraIp}:7676`, 'Content-Length: 0', `SID: ${sid}`],
    timeoutMs: 5000,
  }).catch((e) => ({ statusLine: `falhou: ${String(e?.message ?? e)}` }));
  log(`UNSUBSCRIBE ${eventSubURL}: ${r.statusLine || 'sem resposta'}`);
}

// ---------- SOAP ----------

export function envelope(action: string, args: Record<string, string | number> = {}) {
  const inner = Object.entries(args)
    .map(([k, v]) => ` <${k}>${escapeXml(String(v))}</${k}>`)
    .join('');
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    ` <s:Body> <u:${action} xmlns:u="${CD_SERVICE}">${inner}${inner ? ' ' : ''}</u:${action}> </s:Body>` +
    '</s:Envelope>'
  );
}

export async function soap(
  cameraIp: string,
  controlURL: string,
  action: string,
  args: Record<string, string | number> = {},
  opts: { timeoutMs?: number; log?: Logger } = {},
): Promise<string> {
  const body = envelope(action, args);
  const r = await rawRequest({
    host: cameraIp,
    port: 7676,
    method: 'POST',
    path: controlURL,
    headerLines: [
      `HOST: ${cameraIp}:7676`,
      'Content-Type: text/xml; charset="utf-8"',
      `Content-Length: ${Buffer.byteLength(body, 'utf8')}`,
      `SOAPACTION: "${CD_SERVICE}#${action}"`,
    ],
    body,
    timeoutMs: opts.timeoutMs ?? 20000,
  });
  const text = r.body.toString('utf8');
  opts.log?.(`SOAP ${action}${Object.keys(args).length ? ' ' + JSON.stringify(args) : ''}: ${r.status}`);
  if (r.status !== 200) {
    const fault = tag(text, 'errorDescription') ?? tag(text, 'faultstring');
    throw new Error(`${action} falhou (${r.status}${fault ? `: ${fault}` : ''})`);
  }
  return tag(text, `${action}Response`) ?? text;
}
