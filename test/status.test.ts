import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { parsePpla } from '../src/render/languages/ppla.js';
import { parseZpl } from '../src/render/languages/zpl.js';
import { createRawServer } from '../src/raw-server.js';
import { createStatusResponder, onlyStatusQueries, statusReply } from '../src/status.js';

const state = { dpi: 203, heightDots: 400 };

describe('perguntas de status', () => {
  it('responde ao ~HS do ZPL com as três linhas, tudo em ordem', () => {
    expect(statusReply('~HS', state)).toBe(
      '\x02030,0,0,0400,000,0,0,0,000,0,0,0\x03\r\n' +
        '\x02000,0,0,0,0,2,6,0,00000000,1,000\x03\r\n' +
        '\x021234,0\x03\r\n',
    );
  });

  it('responde ao ~HI com os pontos por mm da resolução', () => {
    expect(statusReply('~HI', { dpi: 300, heightDots: 0 })).toBe(
      '\x02IMPRESSORA-VIRTUAL,V1.0.0,12,8192KB\x03\r\n',
    );
  });

  it('responde ao <SOH>A do PPLA sem nenhum erro', () => {
    expect(statusReply('\x01A', state)).toBe('NNNNNNNN\r');
  });

  it('reconhece a pergunta partida entre dois pacotes, uma vez só', () => {
    const feed = createStatusResponder(() => state);
    expect(feed(Buffer.from('^XA^XZ~'))).toEqual([]);
    expect(feed(Buffer.from('HS'))).toHaveLength(1);
    expect(feed(Buffer.from('\r\n'))).toEqual([]);
    expect(feed(Buffer.from('~hi~HS'))).toHaveLength(2);
  });

  it('separa conexões que só perguntaram o status', () => {
    expect(onlyStatusQueries(Buffer.from('~HS\r\n'))).toBe(true);
    expect(onlyStatusQueries(Buffer.from('\x01A'))).toBe(true);
    expect(onlyStatusQueries(Buffer.from('~HS^XA^FDOi^FS^XZ'))).toBe(false);
  });

  it('não gera aviso quando a pergunta vem junto com a etiqueta', () => {
    const opts = { dpi: 203, widthDots: 400, heightDots: 200 };
    expect(parseZpl('~HS^XA^FO10,10^A0N,20,20^FDOi^FS^XZ~HI', opts).warnings).toEqual([]);
    expect(parsePpla('\x02L\nD11\n121100000100010Oi\nE\n\x01A', opts).warnings).toEqual([]);
  });

  it('responde pela porta 9100 antes de a conexão fechar', async () => {
    const jobs: string[] = [];
    const server = createRawServer({
      host: '127.0.0.1',
      port: 0,
      maxBytes: 1024,
      responder: () => createStatusResponder(() => state),
      onJob: (data) => {
        jobs.push(data.toString('latin1'));
      },
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const { port } = server.address() as AddressInfo;
    const reply = await new Promise<string>((ok) => {
      const socket = connect(port, '127.0.0.1', () => socket.write('~HS'));
      let got = '';
      socket.on('data', (d) => {
        got += d.toString('latin1');
        // Como um programa real: espera a resposta inteira e só então fecha.
        if (got.split('\r\n').length > 3) socket.end();
      });
      socket.on('close', () => ok(got));
    });
    await new Promise((r) => setTimeout(r, 50));
    server.close();
    expect(reply).toBe(statusReply('~HS', state));
    expect(jobs).toEqual(['~HS']);
  });
});
