import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MockPrinterDriver } from '../src/drivers/mock.js';
import { SettingsStore } from '../src/jobs/settings.js';
import { JobStore } from '../src/jobs/store.js';

const ZPL = '^XA^FO20,20^A0N,30,30^FDTeste^FS^XZ';

describe('API', () => {
  let app: FastifyInstance;
  let dir: string;
  let store: JobStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'impressora-test-'));
    const settings = new SettingsStore(dir);
    store = new JobStore(dir, 3);
    await settings.init();
    await store.init();
    app = await buildApp({ store, settings, driver: new MockPrinterDriver() });
  });

  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('GET /api/health responde ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok' });
  });

  it('cria uma impressão a partir de JSON e devolve o PNG', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: { code: ZPL, dpi: 203, widthMm: 50, heightMm: 25 },
    });
    expect(res.statusCode).toBe(201);
    const { job } = res.json();
    expect(job).toMatchObject({ language: 'zpl', source: 'api', warnings: [] });
    expect(job.pages[0]).toMatchObject({ widthDots: 400, heightDots: 200, copies: 1 });

    const png = await app.inject({ method: 'GET', url: job.links.pages[0] });
    expect(png.statusCode).toBe(200);
    expect(png.headers['content-type']).toBe('image/png');
    expect(png.rawPayload.subarray(1, 4).toString()).toBe('PNG');

    const detail = await app.inject({ method: 'GET', url: `/api/jobs/${job.id}` });
    expect(detail.json().code).toBe(ZPL);
  });

  it('aceita os bytes crus (text/plain) como uma impressora', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs?language=pplb&name=teste',
      headers: { 'content-type': 'text/plain' },
      payload: 'N\nq400\nQ200,24\nA10,10,0,3,1,1,N,"Oi"\nP1\n',
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().job).toMatchObject({ language: 'pplb', name: 'teste' });
  });

  it('renderiza sem salvar no histórico', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/render', payload: { code: ZPL } });
    expect(res.statusCode).toBe(200);
    expect(res.json().pages[0].png).toMatch(/^data:image\/png;base64,/);
    expect(store.list()).toHaveLength(0);
  });

  it('renderiza de novo com outra resolução', async () => {
    const { job } = (
      await app.inject({
        method: 'POST',
        url: '/api/jobs',
        payload: { code: ZPL, widthMm: 50, heightMm: 25 },
      })
    ).json();
    const res = await app.inject({
      method: 'POST',
      url: `/api/jobs/${job.id}/render`,
      payload: { dpi: 300 },
    });
    expect(res.json().job.pages[0]).toMatchObject({ widthDots: 591, heightDots: 295 });
  });

  it('mantém só as últimas impressões e apaga sob demanda', async () => {
    for (let i = 0; i < 4; i++) {
      await app.inject({ method: 'POST', url: '/api/jobs', payload: { code: ZPL } });
    }
    const { jobs } = (await app.inject({ method: 'GET', url: '/api/jobs' })).json();
    expect(jobs).toHaveLength(3);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/jobs/${jobs[0].id}` })).statusCode,
    ).toBe(204);
    expect((await app.inject({ method: 'GET', url: `/api/jobs/${jobs[0].id}` })).statusCode).toBe(
      404,
    );
  });

  it('salva a configuração da impressora virtual', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { dpi: 300, language: 'ppla' },
    });
    expect(res.json()).toMatchObject({ dpi: 300, language: 'ppla' });
    const bad = await app.inject({ method: 'PUT', url: '/api/settings', payload: { dpi: 250 } });
    expect(bad.statusCode).toBe(400);
  });

  it('encaminha os bytes originais para uma impressora real', async () => {
    const { job } = (
      await app.inject({ method: 'POST', url: '/api/jobs', payload: { code: ZPL } })
    ).json();
    const res = await app.inject({
      method: 'POST',
      url: `/api/jobs/${job.id}/forward`,
      payload: { printer: 'Mock_Laser' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().printed).toMatchObject({ printer: 'Mock_Laser', sizeBytes: ZPL.length });
  });

  it('desliga logo mesmo com a interface conectada aos eventos ao vivo', async () => {
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const res = await fetch(`${address}/api/events`);
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain('event: hello');

    const started = Date.now();
    await app.close();
    expect(Date.now() - started).toBeLessThan(2000);
    // A conexão de eventos foi encerrada pelo servidor.
    expect((await reader.read()).done).toBe(true);
  });
});
