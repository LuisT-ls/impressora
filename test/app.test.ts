import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MockPrinterDriver } from '../src/drivers/mock.js';

function multipartBody(filename: string, content: string) {
  const boundary = '----impressora-test';
  const payload =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: text/plain\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--\r\n`;
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('API', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({ driver: new MockPrinterDriver(), maxUploadBytes: 1024 });
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /health responde ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', driver: 'mock' });
  });

  it('GET /printers lista as impressoras', async () => {
    const res = await app.inject({ method: 'GET', url: '/printers' });
    expect(res.statusCode).toBe(200);
    expect(res.json().printers).toHaveLength(2);
  });

  it('GET /printers/:name devolve 404 para impressora inexistente', async () => {
    const res = await app.inject({ method: 'GET', url: '/printers/Nao_Existe' });
    expect(res.statusCode).toBe(404);
  });

  it('envia, lista e cancela um trabalho de impressão', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/printers/Mock_Laser/jobs?copies=2',
      ...multipartBody('teste.txt', 'olá impressora'),
    });
    expect(created.statusCode).toBe(201);
    const { job } = created.json();
    expect(job).toMatchObject({
      printer: 'Mock_Laser',
      sizeBytes: Buffer.byteLength('olá impressora'),
    });

    const listed = await app.inject({ method: 'GET', url: '/jobs?printer=Mock_Laser' });
    expect(listed.json().jobs).toHaveLength(1);

    const cancelled = await app.inject({ method: 'DELETE', url: `/jobs/${job.id}` });
    expect(cancelled.statusCode).toBe(204);

    const again = await app.inject({ method: 'DELETE', url: `/jobs/${job.id}` });
    expect(again.statusCode).toBe(404);
  });

  it('rejeita cópias inválidas', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/printers/Mock_Laser/jobs?copies=0',
      ...multipartBody('teste.txt', 'x'),
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejeita arquivo maior que o limite', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/printers/Mock_Laser/jobs',
      ...multipartBody('grande.txt', 'x'.repeat(2048)),
    });
    expect(res.statusCode).toBe(413);
  });

  it('devolve 404 ao imprimir em impressora inexistente', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/printers/Nao_Existe/jobs',
      ...multipartBody('teste.txt', 'x'),
    });
    expect(res.statusCode).toBe(404);
  });
});
