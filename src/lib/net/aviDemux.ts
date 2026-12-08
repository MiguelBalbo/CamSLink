/**
 * Streaming AVI → H.264 Annex-B demuxer for the camera's live stream.
 *
 * The camera's `livestream.avi` has a header VLC's AVI demuxer dislikes
 * (§9.1: "o AVI tem cabeçalho que o VLC rejeita"); in practice VLC lost
 * keyframes and showed grey/smeared pictures. Here the RIFF structure is
 * walked by hand: every LIST is descended into (sizes of live streams are
 * bogus), non-video chunks are skipped, and `NNdc`/`NNdb` payloads come out
 * as Annex-B access units. A damaged chunk header makes it scan forward to
 * the next video chunk instead of giving up.
 */
import { Buffer } from 'buffer';

const START = Buffer.from([0, 0, 0, 1]);
const MAX_CHUNK = 4 * 1024 * 1024;

function isFourCC(b: Buffer, at: number) {
  for (let i = 0; i < 4; i++) {
    const c = b[at + i];
    if (!(c >= 0x20 && c <= 0x7e)) return false;
  }
  return true;
}

function isVideoId(id: string) {
  return /^\d\d(dc|db)$/.test(id);
}

export type DemuxStats = { frames: number; keyframes: number; resyncs: number; format: 'annexb' | 'avcc' | '?' };

export class AviH264Demuxer {
  private buf = Buffer.alloc(0);
  private headerDone = false;
  /** SPS/PPS from the stream header (avcC), sent before keyframes when AVCC. */
  private paramSets: Buffer | null = null;
  stats: DemuxStats = { frames: 0, keyframes: 0, resyncs: 0, format: '?' };

  /** Feeds bytes; returns the Annex-B data ready to send. */
  push(chunk: Buffer): Buffer[] {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    const out: Buffer[] = [];
    let p = 0;
    const b = this.buf;

    if (!this.headerDone) {
      if (b.length < 12) return out;
      if (b.toString('latin1', 0, 4) === 'RIFF') p = 12; // RIFF <size> AVI
      this.headerDone = true;
    }

    while (b.length - p >= 8) {
      if (!isFourCC(b, p)) {
        p = this.resync(b, p + 1);
        continue;
      }
      const id = b.toString('latin1', p, p + 4);
      const size = b.readUInt32LE(p + 4);
      if (id === 'LIST' || id === 'RIFF') {
        p += 12; // descend: <id> <size> <type>
        continue;
      }
      if (size > MAX_CHUNK) {
        p = this.resync(b, p + 1);
        continue;
      }
      const total = 8 + size + (size & 1);
      if (b.length - p < 8 + size) break; // wait for the rest
      const data = b.slice(p + 8, p + 8 + size);
      if (isVideoId(id)) {
        if (size) out.push(...this.frame(data));
      } else if (id === 'strf' && size > 40) {
        this.readAvcC(data.slice(40));
      }
      p += Math.min(total, b.length - p);
    }
    this.buf = p ? b.slice(p) : b;
    if (this.buf.length > MAX_CHUNK * 2) this.buf = Buffer.alloc(0);
    return out;
  }

  /** Index of the next plausible video chunk header at or after `from`. */
  private resync(b: Buffer, from: number) {
    this.stats.resyncs++;
    for (let i = from; i + 8 <= b.length; i++) {
      if (b[i] >= 0x30 && b[i] <= 0x39 && b[i + 1] >= 0x30 && b[i + 1] <= 0x39 && b[i + 2] === 0x64) {
        const t = b[i + 3];
        if ((t === 0x63 || t === 0x62) && b.readUInt32LE(i + 4) <= MAX_CHUNK) return i;
      }
    }
    return Math.max(from, b.length - 7);
  }

  private frame(data: Buffer): Buffer[] {
    const annexB = (data[0] === 0 && data[1] === 0 && (data[2] === 1 || (data[2] === 0 && data[3] === 1)));
    if (this.stats.format === '?') this.stats.format = annexB ? 'annexb' : 'avcc';
    this.stats.frames++;
    if (annexB) {
      if (hasNalType(data, 5) || hasNalType(data, 7)) this.stats.keyframes++;
      return [data];
    }
    // AVCC: 4-byte big-endian NAL lengths → start codes.
    const parts: Buffer[] = [];
    let key = false;
    for (let i = 0; i + 4 <= data.length; ) {
      const n = data.readUInt32BE(i);
      if (n <= 0 || i + 4 + n > data.length) break;
      const nal = data.slice(i + 4, i + 4 + n);
      if ((nal[0] & 0x1f) === 5) key = true;
      parts.push(START, nal);
      i += 4 + n;
    }
    if (key) {
      this.stats.keyframes++;
      if (this.paramSets) parts.unshift(this.paramSets);
    }
    return parts;
  }

  private readAvcC(x: Buffer) {
    if (x.length < 7 || x[0] !== 1) return;
    const sets: Buffer[] = [];
    let i = 5;
    const nSps = x[i++] & 0x1f;
    for (let k = 0; k < nSps && i + 2 <= x.length; k++) {
      const n = x.readUInt16BE(i);
      sets.push(START, x.slice(i + 2, i + 2 + n));
      i += 2 + n;
    }
    const nPps = x[i++] ?? 0;
    for (let k = 0; k < nPps && i + 2 <= x.length; k++) {
      const n = x.readUInt16BE(i);
      sets.push(START, x.slice(i + 2, i + 2 + n));
      i += 2 + n;
    }
    if (sets.length) this.paramSets = Buffer.concat(sets);
  }
}

/** True when an Annex-B buffer contains a NAL unit of `type`. */
function hasNalType(b: Buffer, type: number) {
  for (let i = 0; i + 3 < b.length; i++) {
    if (b[i] === 0 && b[i + 1] === 0 && b[i + 2] === 1 && (b[i + 3] & 0x1f) === type) return true;
  }
  return false;
}
