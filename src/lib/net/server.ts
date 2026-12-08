/**
 * Tiny streaming HTTP server on raw TCP. Used for:
 * - the UPnP event callback (`:8059/evetSub`, NOTIFY from the camera);
 * - the Selective Push receiver (`:18100`, the camera POSTs each JPEG with
 *   `Expect: 100-Continue`, §8.3).
 */
import { Buffer } from 'buffer';
import TcpSocket from 'react-native-tcp-socket';

import { parseHead } from './http';

export type IncomingRequest = {
  method: string;
  path: string;
  headers: Record<string, string>;
  contentLength: number;
  remoteAddress?: string;
};

export type ResponseWriter = {
  writeRaw: (text: string) => void;
  end: (statusLine: string, headerLines?: string[], body?: string) => void;
};

export type RequestHandler = {
  /** Called once per body chunk. */
  onData?: (chunk: Buffer) => void | Promise<void>;
  /** Called when Content-Length bytes have arrived (or immediately when 0). */
  onEnd: (res: ResponseWriter) => void | Promise<void>;
  onAbort?: (err?: unknown) => void;
};

export type HttpServer = { close: () => void; port: number };

export function startServer(
  port: number,
  onRequest: (req: IncomingRequest, res: ResponseWriter) => RequestHandler,
  log?: (m: string) => void,
): Promise<HttpServer> {
  return new Promise((resolve, reject) => {
    const server = TcpSocket.createServer((socket) => {
      log?.(`Servidor :${port}: conexão de ${socket.remoteAddress ?? '?'}:${socket.remotePort ?? '?'}`);
      let buf = Buffer.alloc(0);
      let req: IncomingRequest | null = null;
      let handler: RequestHandler | null = null;
      let received = 0;
      let ended = false;
      // Chunks are handled one at a time so file writes keep their order.
      let queue: Promise<void> = Promise.resolve();

      const res: ResponseWriter = {
        writeRaw: (text) => socket.write(text),
        end: (statusLine, headerLines = [], body = '') => {
          const b = Buffer.from(body, 'utf8');
          const lines = [statusLine, ...headerLines, `Content-Length: ${b.length}`, 'Connection: close'];
          socket.write(Buffer.concat([Buffer.from(lines.join('\r\n') + '\r\n\r\n'), b]));
          setTimeout(() => socket.destroy(), 200);
        },
      };

      const maybeEnd = () => {
        if (!req || !handler || ended) return;
        if (received >= req.contentLength) {
          ended = true;
          const h = handler;
          queue = queue.then(() => h.onEnd(res)).catch((e) => log?.(`Servidor: erro ${String(e)}`));
        }
      };

      const feed = (chunk: Buffer) => {
        if (!handler || !req || ended) return;
        const remaining = req.contentLength - received;
        const part = chunk.length > remaining ? chunk.slice(0, remaining) : chunk;
        received += part.length;
        const h = handler;
        if (h.onData && part.length) queue = queue.then(() => h.onData!(part));
        maybeEnd();
      };

      socket.on('data', (d) => {
        const chunk = typeof d === 'string' ? Buffer.from(d, 'latin1') : Buffer.from(d);
        if (req) return feed(chunk);
        buf = Buffer.concat([buf, chunk]);
        const i = buf.indexOf('\r\n\r\n');
        if (i < 0) return;
        const headText = buf.slice(0, i).toString('latin1');
        const first = headText.split('\r\n')[0] ?? '';
        const [method = '', path = ''] = first.split(' ');
        // parseHead expects a status line first; it is ignored here.
        const { headers } = parseHead(headText);
        if (port !== 8059) log?.(`Servidor :${port}: ${headText.replace(/\r\n/g, ' | ')}`);
        req = {
          method,
          path,
          headers,
          contentLength: Number(headers['content-length'] ?? 0) || 0,
          remoteAddress: socket.remoteAddress,
        };
        handler = onRequest(req, res);
        if (/100-continue/i.test(headers['expect'] ?? '')) socket.write('HTTP/1.1 100 Continue\r\n\r\n');
        const rest = buf.slice(i + 4);
        buf = Buffer.alloc(0);
        if (rest.length) feed(rest);
        else maybeEnd();
      });
      socket.on('error', (e) => handler?.onAbort?.(e));
      socket.on('close', () => {
        if (!ended) handler?.onAbort?.();
      });
    });

    server.on('error', (e) => reject(e));
    server.listen({ port, host: '0.0.0.0', reuseAddress: true }, () => {
      log?.(`Servidor HTTP ouvindo na porta ${port}`);
      resolve({ port, close: () => server.close() });
    });
  });
}
