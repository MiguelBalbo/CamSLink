/**
 * Minimal HTTP client on raw TCP.
 *
 * The Samsung Smart Camera UPnP stack (WB30F, NX300, …) is picky: the official app sends the first request
 * of each mode as HTTP/1.0 with a special User-Agent, and Selective Push uses
 * headers with a space before the colon ("Data-Server : ip:port"). fetch()
 * cannot reproduce either, so every request to the camera goes through here.
 * See analise_smart_share/ANALISE_SMART_SHARE.md §8.
 */
import { Buffer } from 'buffer';
import { Platform } from 'react-native';
import TcpSocket from 'react-native-tcp-socket';

export type RawRequest = {
  host: string;
  port: number;
  method: string;
  path: string;
  /** Header lines written verbatim, in order (e.g. "User-Agent: SEC_RVF_..."). */
  headerLines?: string[];
  body?: string | Buffer;
  httpVersion?: '1.0' | '1.1';
  timeoutMs?: number;
  /** Stop reading after this many body bytes (for streams). */
  maxBodyBytes?: number;
  signal?: AbortSignal;
};

export type RawResponse = {
  status: number;
  statusLine: string;
  headers: Record<string, string>;
  body: Buffer;
};

export class HttpError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export function parseHead(head: string) {
  const lines = head.split('\r\n');
  const statusLine = lines[0] ?? '';
  const status = Number(statusLine.split(' ')[1] ?? 0);
  const headers: Record<string, string> = {};
  for (const line of lines.slice(1)) {
    const i = line.indexOf(':');
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { statusLine, status, headers };
}

/** Options shared by every outgoing TCP connection to the camera. */
export function tcpOptions(host: string, port: number) {
  return {
    host,
    port,
    // On Android, when the camera AP has no internet the OS may route
    // sockets over mobile data. Pin them to Wi-Fi.
    ...(Platform.OS === 'android' ? { interface: 'wifi' as const } : {}),
  };
}

export function rawRequest(req: RawRequest): Promise<RawResponse> {
  const {
    host,
    port,
    method,
    path,
    headerLines = [],
    body,
    httpVersion = '1.0',
    timeoutMs = 15000,
    maxBodyBytes = 32 * 1024 * 1024,
    signal,
  } = req;

  return new Promise((resolve, reject) => {
    let settled = false;
    let data = Buffer.alloc(0);
    let headEnd = -1;
    let contentLength = -1;

    const bodyBuf = body == null ? null : typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
    const lines = [`${method} ${path} HTTP/${httpVersion}`, ...headerLines];
    if (bodyBuf && !headerLines.some((l) => /^content-length\s*:/i.test(l))) {
      lines.push(`Content-Length: ${bodyBuf.length}`);
    }
    const head = Buffer.from(lines.join('\r\n') + '\r\n\r\n', 'utf8');

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      try {
        socket.destroy();
      } catch {}
      if (err) return reject(err);
      if (headEnd < 0) return reject(new HttpError('Resposta HTTP vazia ou incompleta'));
      const parsed = parseHead(data.slice(0, headEnd).toString('latin1'));
      resolve({ ...parsed, body: data.slice(headEnd + 4) });
    };

    const onAbort = () => finish(new HttpError('Cancelado'));
    signal?.addEventListener('abort', onAbort);

    const timer = setTimeout(() => {
      // A timeout after the headers arrived is fine for streaming reads.
      if (headEnd >= 0) finish();
      else finish(new HttpError(`Tempo esgotado em ${method} ${path}`));
    }, timeoutMs);

    const socket = TcpSocket.createConnection(tcpOptions(host, port), () => {
      socket.write(bodyBuf ? Buffer.concat([head, bodyBuf]) : head);
    });

    socket.on('data', (chunk) => {
      const c = typeof chunk === 'string' ? Buffer.from(chunk, 'latin1') : Buffer.from(chunk);
      data = Buffer.concat([data, c]);
      if (headEnd < 0) {
        headEnd = data.indexOf('\r\n\r\n');
        if (headEnd >= 0) {
          const { headers } = parseHead(data.slice(0, headEnd).toString('latin1'));
          contentLength = headers['content-length'] ? Number(headers['content-length']) : -1;
        }
      }
      if (headEnd >= 0) {
        const got = data.length - headEnd - 4;
        if ((contentLength >= 0 && got >= contentLength) || got >= maxBodyBytes) finish();
      }
    });
    socket.on('error', (e) => finish(e instanceof Error ? e : new HttpError(String(e))));
    socket.on('close', () => finish());
  });
}
