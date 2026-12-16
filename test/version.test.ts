import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MockPrinterDriver } from '../src/drivers/mock.js';
import { SettingsStore } from '../src/jobs/settings.js';
import { JobStore } from '../src/jobs/store.js';
import {
  compareVersions,
  currentVersion,
  githubLatest,
  UpdateChecker,
  updateGuide,
} from '../src/version.js';

const release = {
  version: '0.3.0',
  url: 'https://github.com/LuisT-ls/impressora/releases/tag/v0.3.0',
};

describe('aviso de versão nova', () => {
  it('compara versões número a número', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
    expect(compareVersions('v1.2.0', '1.2')).toBe(0);
    expect(compareVersions('1.2.0-beta', '1.2.1')).toBe(-1);
  });

  it('avisa quando a publicada é mais nova, com o guia do sistema', async () => {
    const checker = new UpdateChecker('0.2.0', async () => release, Date.now, 'win32');
    expect(await checker.info()).toEqual({
      current: '0.2.0',
      latest: '0.3.0',
      newer: true,
      releaseUrl: release.url,
      updateGuide:
        'https://github.com/LuisT-ls/impressora/blob/main/docs/instalar-windows.md#atualizar-para-a-versão-mais-nova',
    });
  });

  it('não avisa quando já está na mais nova ou sem internet', async () => {
    expect((await new UpdateChecker('0.3.0', async () => release).info()).newer).toBe(false);
    const offline = await new UpdateChecker('0.3.0', async () => null).info();
    expect(offline).toMatchObject({ latest: null, newer: false });
  });

  it('consulta o GitHub no máximo a cada 6 horas', async () => {
    let calls = 0;
    let now = 0;
    const checker = new UpdateChecker(
      '0.1.0',
      async () => {
        calls++;
        return release;
      },
      () => now,
    );
    await Promise.all([checker.info(), checker.info()]);
    now += 5 * 60 * 60 * 1000;
    await checker.info();
    expect(calls).toBe(1);
    now += 2 * 60 * 60 * 1000;
    await checker.info();
    expect(calls).toBe(2);
  });

  it('depois de uma falha, guarda a última resposta boa e tenta de novo em 30 minutos', async () => {
    let now = 0;
    let answer: typeof release | null = release;
    const checker = new UpdateChecker(
      '0.1.0',
      async () => answer,
      () => now,
    );
    await checker.info();
    now += 7 * 60 * 60 * 1000;
    answer = null;
    expect((await checker.info()).latest).toBe('0.3.0');
    now += 31 * 60 * 1000;
    answer = { ...release, version: '0.4.0' };
    expect((await checker.info()).latest).toBe('0.4.0');
  });

  it('lê a versão da resposta do GitHub e não quebra sem internet', async () => {
    const ok = githubLatest(
      'x/y',
      (async () =>
        new Response(
          JSON.stringify({ tag_name: 'v1.2.3', html_url: 'https://h' }),
        )) as typeof fetch,
    );
    expect(await ok()).toEqual({ version: '1.2.3', url: 'https://h' });
    const fail = githubLatest('x/y', (async () => {
      throw new Error('sem rede');
    }) as typeof fetch);
    expect(await fail()).toBeNull();
    const notFound = githubLatest(
      'x/y',
      (async () => new Response('{}', { status: 404 })) as typeof fetch,
    );
    expect(await notFound()).toBeNull();
  });

  it('aponta o guia de atualização de cada sistema', () => {
    expect(updateGuide('darwin')).toContain('docs/instalar-mac.md');
    expect(updateGuide('linux')).toContain('docs/instalar-ubuntu.md');
  });

  it('GET /api/version informa a versão instalada', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'impressora-test-'));
    const settings = new SettingsStore(dir);
    const store = new JobStore(dir, 3);
    await settings.init();
    await store.init();
    const app = await buildApp({
      store,
      settings,
      driver: new MockPrinterDriver(),
      updates: new UpdateChecker(currentVersion(), async () => release),
    });
    const res = await app.inject({ method: 'GET', url: '/api/version' });
    await app.close();
    await rm(dir, { recursive: true, force: true });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ current: currentVersion(), latest: '0.3.0' });
  });
});
