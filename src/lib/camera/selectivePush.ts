/**
 * Selective Push (camera mode 3, "send selected" in MobileLink), §8.3.
 * Roles are reversed: the phone runs an HTTP server on 18100 and the camera
 * POSTs each JPEG/MP4 to it after we announce ourselves on `:8100/sp/control`.
 */
import { Buffer } from 'buffer';
import type { File, FileHandle } from 'expo-file-system';
import TcpSocket from 'react-native-tcp-socket';

import { openForWrite } from '../files';
import { parseHead, tcpOptions } from '../net/http';
import { startServer, type HttpServer } from '../net/server';
import type { Logger } from './upnp';

export const SP_DATA_PORT = 18100;
export const SP_CONTROL_PORT = 8100;

export type IncomingFile = {
  id: string;
  name: string;
  mime: string;
  total: number;
  received: number;
  status: 'receiving' | 'done' | 'failed';
  file?: File;
};

export class SelectivePushReceiver {
  private server: HttpServer | null = null;
  private control: ReturnType<typeof TcpSocket.createConnection> | null = null;

  constructor(
    private cameraIp: string,
    private localIp: string,
    private mac: string,
    private log: Logger,
    private onUpdate: (f: IncomingFile) => void,
    private onFileDone: (f: IncomingFile) => Promise<void>,
  ) {}

  async start() {
    this.server = await startServer(
      SP_DATA_PORT,
      (req, res) => {
        if (req.method !== 'POST') {
          return { onEnd: () => res.end('HTTP/1.1 200 OK', ['Sub-ErrorCode: 0']) };
        }
        const name = decodeURIComponent(req.path.split('/').pop() || `arquivo_${Date.now()}`);
        const item: IncomingFile = {
          id: `${Date.now()}-${name}`,
          name,
          mime: req.headers['content-type'] ?? 'application/octet-stream',
          total: req.contentLength,
          received: 0,
          status: 'receiving',
        };
        this.log(`Recebendo ${name} (${(req.contentLength / 1e6).toFixed(1)} MB) de ${req.headers['user-agent'] ?? '?'}`);
        let w: { file: File; handle: FileHandle } | null = null;
        try {
          w = openForWrite(name);
        } catch (e) {
          this.log(`Não consegui criar o arquivo: ${String(e)}`);
        }
        this.onUpdate(item);
        let lastEmit = 0;
        return {
          onData: (chunk: Buffer) => {
            w?.handle.writeBytesSync(new Uint8Array(chunk));
            item.received += chunk.length;
            const now = Date.now();
            if (now - lastEmit > 150) {
              lastEmit = now;
              this.onUpdate({ ...item });
            }
          },
          onEnd: async () => {
            try {
              w?.handle.close();
            } catch {}
            const ok = !!w && item.received >= item.total;
            // Reply as the app does: 200 + Sub-ErrorCode 0 (STREAM_FAIL otherwise).
            res.end(ok ? 'HTTP/1.1 200 OK' : 'HTTP/1.1 500 Internal Server Error', [
              `Sub-ErrorCode: ${ok ? 0 : 1}`,
            ]);
            item.status = ok ? 'done' : 'failed';
            item.file = w?.file;
            this.onUpdate({ ...item });
            if (ok) await this.onFileDone({ ...item }).catch((e) => this.log(`Salvar falhou: ${String(e)}`));
          },
          onAbort: () => {
            try {
              w?.handle.close();
            } catch {}
            if (item.status === 'receiving') {
              item.status = 'failed';
              this.onUpdate({ ...item });
            }
          },
        };
      },
      this.log,
    );

    await this.announce();
  }

  /**
   * HEAD /sp/control exactly as SelectivePush.SSC_Init() builds it in the
   * official APK (1.4.0). The capture in §8.3 left out Host, NTS and
   * Access-Method; without NTS : alive the camera answers 200 but never
   * registers the phone. After "Camera has Accept" the app closes the socket
   * and waits for the camera to POST to Data-Server.
   */
  private headerLines(nts: 'alive' | 'byebye') {
    const mac = this.mac.toLowerCase();
    const lines = [
      'HEAD /sp/control HTTP/1.1',
      `Host: ${this.cameraIp}:${SP_CONTROL_PORT}`,
      `User-Agent: SEC_SP_${mac}`,
      `Data-Server : ${this.localIp}:${SP_DATA_PORT}`,
      `Data-Port : ${SP_DATA_PORT}`,
      `NTS : ${nts}`,
    ];
    // SSC_DeInit() stops after NTS; SSC_Init() adds the phone number and how
    // the app was launched ("nfc" or "manual").
    if (nts === 'alive') lines.push('HOST-PNumber : none', 'Access-Method : manual');
    return lines;
  }

  private announce() {
    const lines = this.headerLines('alive');
    this.log(`HEAD /sp/control → ${this.cameraIp}:${SP_CONTROL_PORT}`);
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let data = Buffer.alloc(0);
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          try {
            sock.destroy();
          } catch {}
          if (this.control === sock) this.control = null;
          reject(err);
        } else resolve();
      };
      const timer = setTimeout(() => done(new Error('A câmera não respondeu ao anúncio (120 s)')), 120000);
      const sock = TcpSocket.createConnection(tcpOptions(this.cameraIp, SP_CONTROL_PORT), () => {
        sock.write(lines.join('\r\n') + '\r\n\r\n');
      });
      this.control = sock;
      sock.on('data', (chunk) => {
        data = Buffer.concat([data, typeof chunk === 'string' ? Buffer.from(chunk, 'latin1') : Buffer.from(chunk)]);
        const end = data.indexOf('\r\n\r\n');
        if (end < 0 || settled) return;
        const head = data.slice(0, end).toString('latin1');
        const { status, statusLine } = parseHead(head);
        this.log(`   ${head.replace(/\r\n/g, ' | ')}`);
        if (status !== 200) done(new Error(`A câmera não aceitou (${statusLine || 'sem resposta'})`));
        else done();
      });
      sock.on('error', (e) => {
        this.log(`   controle: erro ${String(e)}`);
        done(
          new Error(
            `A câmera não respondeu na porta ${SP_CONTROL_PORT}. Confira se ela está em um modo de compartilhamento (Remote Viewfinder ou MobileLink) e tente de novo.`,
          ),
        );
      });
      sock.on('close', () => {
        this.log('   controle: conexão fechada');
        if (this.control === sock) this.control = null;
        // SSC_Init() reads until EOF and then looks for "200 OK", so a close
        // after the reply is normal; only a close with nothing read is an error.
        done(new Error('A câmera fechou a conexão sem responder. Abra de novo MobileLink → Arquivos selecionados na câmera e tente outra vez.'));
      });
    });
  }

  stop() {
    try {
      this.control?.destroy();
    } catch {}
    // SSC_DeInit(): a fresh connection with NTS : byebye.
    if (this.server) {
      const sock = TcpSocket.createConnection(tcpOptions(this.cameraIp, SP_CONTROL_PORT), () => {
        sock.write(this.headerLines('byebye').join('\r\n') + '\r\n\r\n');
        this.log('HEAD /sp/control · NTS : byebye');
      });
      sock.on('data', () => sock.destroy());
      sock.on('error', () => {});
      setTimeout(() => {
        try {
          sock.destroy();
        } catch {}
      }, 3000);
    }
    this.control = null;
    this.server?.close();
    this.server = null;
  }
}
