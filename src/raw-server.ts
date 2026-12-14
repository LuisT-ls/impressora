import { createServer, type Server } from 'node:net';

export interface RawServerOptions {
  host: string;
  port: number;
  /** Encerra a impressão se a conexão ficar parada por este tempo (ms). */
  idleMs?: number;
  maxBytes: number;
  onJob: (data: Buffer, client: string) => void | Promise<void>;
  onError?: (error: Error) => void;
}

/**
 * Impressora virtual em rede: aceita conexões TCP como a porta 9100 (RAW/JetDirect)
 * de uma impressora de etiquetas. Cada conexão é uma impressão.
 */
export function createRawServer(options: RawServerOptions): Server {
  const idleMs = options.idleMs ?? 3000;
  return createServer((socket) => {
    const client = `${socket.remoteAddress ?? '?'}:${socket.remotePort ?? '?'}`;
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      const data = Buffer.concat(chunks);
      if (data.length > 0) {
        Promise.resolve(options.onJob(data, client)).catch((error: unknown) =>
          options.onError?.(error as Error),
        );
      }
    };
    socket.setTimeout(idleMs);
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > options.maxBytes) {
        done = true;
        options.onError?.(new Error(`Impressão de ${client} excedeu o tamanho máximo`));
        socket.destroy();
        return;
      }
      chunks.push(chunk);
    });
    socket.on('timeout', () => {
      finish();
      socket.end();
    });
    socket.on('end', () => {
      finish();
      socket.end();
    });
    socket.on('close', finish);
    socket.on('error', (error) => options.onError?.(error));
  });
}
