import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createRawServer } from '../src/raw-server.js';

describe('porta RAW da impressora virtual', () => {
  it('recebe uma impressão por conexão', async () => {
    const received: Buffer[] = [];
    const server = createRawServer({
      host: '127.0.0.1',
      port: 0,
      maxBytes: 1024,
      onJob: (data) => {
        received.push(data);
      },
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const { port } = server.address() as AddressInfo;
    await new Promise<void>((ok) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write('^XA^FO10,10');
        socket.end('^FDOi^FS^XZ');
      });
      socket.on('close', () => ok());
    });
    await new Promise((r) => setTimeout(r, 50));
    server.close();
    expect(received.map((b) => b.toString())).toEqual(['^XA^FO10,10^FDOi^FS^XZ']);
  });
});
