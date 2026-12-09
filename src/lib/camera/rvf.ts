/**
 * Remote Viewfinder (camera mode 4). Protocol from §8.1 of the analysis.
 * Stream: AVI with H.264 640×480 @ ~15 fps (16:9 picture letterboxed).
 */
import { discoverAndHandshake, soap, subscribe, unsubscribe, type DeviceDescription, type Logger } from './upnp';
import { tag, tags, unescapeXml } from './xml';

export type FlashMode = 'off' | 'auto' | (string & {});

export type RvfInfo = {
  resolutions: string[]; // "4608x2592"
  flashModes: FlashMode[];
  defaultFlash: FlashMode;
  defaultZoom: number;
  maxZoom: number;
  availShots: number;
  rotation: number;
  qualities: string[];
  defaultQuality: string;
  highUrl: string;
  lowUrl: string;
};

export type ShotResult = { url: string; thumbUrl: string; availShots?: number; flash?: string };

export function parseInfo(xml: string, cameraIp: string): RvfInfo {
  const x = unescapeXml(xml);
  const resolutions = [...x.matchAll(/<Resolution>\s*<Width>(\d+)<\/Width>\s*<Height>(\d+)<\/Height>\s*<\/Resolution>/gi)].map(
    (m) => `${m[1]}x${m[2]}`,
  );
  const flash = tag(x, 'Flash') ?? '';
  const sq = tag(x, 'StreamQuality') ?? '';
  return {
    resolutions,
    flashModes: tags(flash, 'Support'),
    defaultFlash: tag(flash, 'Defaultflash') ?? 'auto',
    defaultZoom: Number(tag(x, 'DefaultZoom') ?? 0),
    maxZoom: Number(tag(x, 'MaxZoom') ?? 10),
    availShots: Number(tag(x, 'AVAILSHOTS') ?? 0),
    rotation: Number(tag(x, 'ROTATION') ?? 0),
    qualities: tags(sq, 'Option'),
    defaultQuality: tag(sq, 'Default') ?? 'high',
    highUrl: tag(x, 'QualityHighUrl') ?? `http://${cameraIp}:7679/livestream.avi`,
    lowUrl: tag(x, 'QualityLowUrl') ?? `http://${cameraIp}:7679/qvga_livestream.avi`,
  };
}

export class RvfSession {
  desc!: DeviceDescription;
  private sid?: string;
  info!: RvfInfo;

  constructor(
    public cameraIp: string,
    private localIp: string,
    private mac: string,
    private log: Logger,
  ) {}

  /** Tells the camera the phone is leaving, so it ends the mode's session. */
  async close() {
    const { sid } = this;
    this.sid = undefined;
    if (sid && this.desc?.eventSubURL) await unsubscribe(this.cameraIp, this.desc.eventSubURL, sid, this.log);
  }

  async connect(opts: { allowFallback: boolean; signal?: AbortSignal; onWaitingForAccept?: () => void }) {
    this.desc = await discoverAndHandshake({
      cameraIp: this.cameraIp,
      localIp: this.localIp,
      mac: this.mac,
      uaPrefix: 'SEC_RVF',
      ssdpPort: 1900,
      knownPath: '/smp_2_',
      fallbackPath: opts.allowFallback ? '/smp_2_' : null,
      log: this.log,
      signal: opts.signal,
      onWaitingForAccept: opts.onWaitingForAccept,
    });
    if (this.desc.eventSubURL) {
      this.sid = await subscribe(this.cameraIp, this.localIp, this.desc.eventSubURL, this.log).catch((e) => {
        this.log(`SUBSCRIBE falhou (${String(e)}); seguindo`);
        return undefined;
      });
    }
    this.log('5. GetInfomation');
    this.info = parseInfo(await this.call('GetInfomation'), this.cameraIp);
    // The app releases any pending self-timer right after connecting.
    await this.call('ReleaseSelfTimer', { RELEASETIMER: 0 }).catch(() => {});
    return this.info;
  }

  call(action: string, args?: Record<string, string | number>, timeoutMs?: number) {
    return soap(this.cameraIp, this.desc.controlURL, action, args, { timeoutMs, log: this.log });
  }

  /** Multi-point AF. Returns the focused zones, e.g. "2x2,2x1". */
  async autoFocus() {
    return tag(await this.call('MULTIAF', {}, 10000), 'AFSTATUS') ?? '';
  }

  /** What the app does on the shutter: MULTIAF then Shot (~5 s). */
  async shoot(): Promise<ShotResult> {
    await this.autoFocus().catch(() => '');
    const r = unescapeXml(await this.call('Shot', { REQUESTIMAGE: 0 }, 30000));
    const url = tag(r, 'AFSHOTRESULT') ?? '';
    const availShots = tag(r, 'AVAILSHOTS');
    return {
      url,
      thumbUrl: url ? `${url}_SM` : '',
      availShots: availShots ? Number(availShots) : undefined,
      flash: tag(r, 'CURRENTFLASHSETTING'),
    };
  }

  async zoom(dir: 'in' | 'out') {
    const r = await this.call(dir === 'in' ? 'ZoomIN' : 'ZoomOUT', {}, 10000);
    return Number(tag(r, 'CURRENTZOOM') ?? NaN);
  }

  setFlash(mode: FlashMode) {
    return this.call('SetFlash', { FLASHMODE: mode });
  }

  /** Self-timer seconds (0, 2 or 10 in the official app). */
  setTimer(seconds: number) {
    return this.call('SetLED', { LEDTIME: seconds });
  }

  async setResolution(res: string) {
    const r = await this.call('SetResolution', { RESOLUTION: res });
    const n = tag(r, 'AVAILSHOTS');
    return n ? Number(n) : undefined;
  }

  /** True when the camera's SCPD lists `action` (or the SCPD could not be read). */
  supports(action: string) {
    return this.desc.actions.size === 0 || this.desc.actions.has(action);
  }

  /** Tells the camera which encoder to run before the other URL is opened (§9.2). */
  setStreamQuality(quality: 'high' | 'low') {
    return this.call('SetStreamQuality', { Quality: quality }, 10000);
  }

  streamUrl(quality: 'high' | 'low') {
    return quality === 'low' ? this.info.lowUrl : this.info.highUrl;
  }
}
