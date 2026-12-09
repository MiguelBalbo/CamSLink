/**
 * MobileLink ("Smart Share", camera mode 2). Protocol from §8.2:
 * M-SEARCH on **1901**, GET <LOCATION> with `SEC_DSC_<MAC>`, then a standard
 * ContentDirectory Browse: ObjectID 0 → containers 1 (Image) and 3 (Video).
 */
import { discoverAndHandshake, soap, subscribe, unsubscribe, type DeviceDescription, type Logger } from './upnp';
import { elements, tag, unescapeXml } from './xml';

export type MediaRes = {
  url: string;
  size?: number;
  resolution?: string;
  mime?: string;
  /** DLNA profile: JPEG_LRG (original), JPEG_SM, JPEG_TN, ... */
  profile?: string;
};

export type MediaItem = {
  id: string;
  parentId: string;
  title: string;
  date?: string;
  kind: 'image' | 'video';
  original: MediaRes;
  preview?: MediaRes;
  thumb?: MediaRes;
  all: MediaRes[];
};

export type Container = { id: string; title: string; kind: 'image' | 'video' | 'other' };

function parseRes(attrs: Record<string, string>, inner: string): MediaRes {
  const pi = attrs.protocolInfo ?? '';
  const parts = pi.split(':');
  return {
    url: unescapeXml(inner.trim()),
    size: attrs.size ? Number(attrs.size) : undefined,
    resolution: attrs.resolution,
    mime: parts[2],
    profile: /DLNA\.ORG_PN=([^;]+)/.exec(pi)?.[1],
  };
}

export function parseDidl(resultXml: string) {
  const didl = unescapeXml(resultXml);
  const containers: Container[] = elements(didl, 'container').map(({ attrs, inner }) => {
    const cls = tag(inner, 'class') ?? '';
    return {
      id: attrs.id,
      title: unescapeXml(tag(inner, 'title') ?? attrs.id),
      kind: /picture|image/i.test(cls) ? 'image' : /video/i.test(cls) ? 'video' : 'other',
    };
  });
  const items: MediaItem[] = elements(didl, 'item').map(({ attrs, inner }) => {
    const all = elements(inner, 'res').map((r) => parseRes(r.attrs, r.inner));
    const isVideo = all.some((r) => r.mime?.startsWith('video')) || /video/i.test(tag(inner, 'class') ?? '');
    const byProfile = (p: string) => all.find((r) => r.profile === p);
    const original =
      byProfile('JPEG_LRG') ??
      all.find((r) => r.mime?.startsWith('video')) ??
      [...all].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0];
    return {
      id: attrs.id,
      parentId: attrs.parentID,
      title: unescapeXml(tag(inner, 'title') ?? attrs.id),
      date: tag(inner, 'date'),
      kind: isVideo ? 'video' : 'image',
      original,
      preview: byProfile('JPEG_SM') ?? byProfile('JPEG_MED') ?? original,
      thumb: byProfile('JPEG_TN') ?? byProfile('JPEG_SM'),
      all,
    };
  });
  return { containers, items };
}

export class MobileLinkSession {
  desc!: DeviceDescription;
  private sid?: string;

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
      uaPrefix: 'SEC_DSC',
      ssdpPort: 1901,
      knownPath: '/smp_6_',
      fallbackPath: opts.allowFallback ? '/smp_6_' : null,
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
  }

  /**
   * Cheap liveness check. When the user leaves MobileLink on the camera the
   * session is gone (SUBSCRIBE renewals get 404, §8.2) and SOAP stops answering.
   */
  async alive() {
    try {
      await soap(this.cameraIp, this.desc.controlURL, 'GetSystemUpdateID', {}, { timeoutMs: 6000 });
      return true;
    } catch {
      return false;
    }
  }

  async browse(objectId: string) {
    const items: MediaItem[] = [];
    const containers: Container[] = [];
    let start = 0;
    for (;;) {
      const r = await soap(
        this.cameraIp,
        this.desc.controlURL,
        'Browse',
        {
          ObjectID: objectId,
          BrowseFlag: 'BrowseDirectChildren',
          Filter: '*',
          StartingIndex: start,
          RequestedCount: 100,
          SortCriteria: '',
        },
        { timeoutMs: 30000, log: this.log },
      );
      const page = parseDidl(tag(r, 'Result') ?? '');
      items.push(...page.items);
      containers.push(...page.containers);
      const returned = Number(tag(r, 'NumberReturned') ?? 0);
      const total = Number(tag(r, 'TotalMatches') ?? 0);
      start += returned;
      if (returned === 0 || start >= total) break;
    }
    return { items, containers };
  }

  /** Root → every container → all items (photos first, then videos). */
  async listAll() {
    const root = await this.browse('0');
    const all: MediaItem[] = [...root.items];
    for (const c of root.containers) {
      const sub = await this.browse(c.id);
      all.push(...sub.items);
    }
    return all;
  }
}
