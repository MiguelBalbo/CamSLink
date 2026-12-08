/**
 * Downloads from the camera (port 7679) and saving to the photo library.
 * Downloads go over raw TCP so that, on Android, they stay on the camera's
 * Wi-Fi even when the OS prefers mobile data.
 */
import { Buffer } from 'buffer';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import TcpSocket from 'react-native-tcp-socket';

import { parseHead, tcpOptions } from './net/http';

export const ALBUM_NAME = 'Smart Camera';

export function cameraDir() {
  const d = new Directory(Paths.document, 'camera');
  if (!d.exists) d.create({ idempotent: true, intermediates: true });
  return d;
}

export function safeName(name: string) {
  return name.replace(/[^\w.\-]+/g, '_');
}

/** Opens a file for streaming writes (truncating any old copy). */
export function openForWrite(name: string) {
  const file = new File(cameraDir(), safeName(name));
  if (file.exists) file.delete();
  file.create();
  const handle = file.open(FileMode.WriteOnly);
  return { file, handle };
}

export function downloadToFile(
  url: string,
  name: string,
  onProgress?: (received: number, total: number) => void,
): Promise<File> {
  const u = /^http:\/\/([^/:]+)(?::(\d+))?(\/.*)?$/i.exec(url);
  if (!u) return Promise.reject(new Error(`URL inválida: ${url}`));
  const host = u[1];
  const port = Number(u[2] ?? 80);
  const path = u[3] ?? '/';

  return new Promise((resolve, reject) => {
    const { file, handle } = openForWrite(name);
    let head = Buffer.alloc(0);
    let headDone = false;
    let total = -1;
    let received = 0;
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      try {
        handle.close();
      } catch {}
      try {
        socket.destroy();
      } catch {}
      if (err || (total >= 0 && received < total)) {
        try {
          file.delete();
        } catch {}
        reject(err ?? new Error('Download incompleto'));
      } else resolve(file);
    };

    const socket = TcpSocket.createConnection(tcpOptions(host, port), () => {
      socket.write(`GET ${path} HTTP/1.1\r\nHost: ${host}:${port}\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (d) => {
      let chunk = typeof d === 'string' ? Buffer.from(d, 'latin1') : Buffer.from(d);
      if (!headDone) {
        head = Buffer.concat([head, chunk]);
        const i = head.indexOf('\r\n\r\n');
        if (i < 0) return;
        const parsed = parseHead(head.slice(0, i).toString('latin1'));
        if (parsed.status !== 200 && parsed.status !== 206) return finish(new Error(parsed.statusLine));
        total = parsed.headers['content-length'] ? Number(parsed.headers['content-length']) : -1;
        headDone = true;
        chunk = head.slice(i + 4);
      }
      if (chunk.length) {
        handle.writeBytesSync(new Uint8Array(chunk));
        received += chunk.length;
        onProgress?.(received, total);
      }
      if (total >= 0 && received >= total) finish();
    });
    socket.on('error', (e) => finish(e instanceof Error ? e : new Error(String(e))));
    socket.on('close', () => finish());
  });
}

let permissionAsked = false;

export async function saveToLibrary(file: File) {
  if (!permissionAsked) {
    const p = await requestPermissionsAsync(true);
    permissionAsked = p.granted;
    if (!p.granted) throw new Error('Sem permissão para salvar na galeria');
  }
  const album = await Album.get(ALBUM_NAME).catch(() => null);
  if (album) {
    await Asset.create(file.uri, album);
  } else {
    const asset = await Asset.create(file.uri);
    await Album.create(ALBUM_NAME, [asset]).catch(() => {});
  }
}
