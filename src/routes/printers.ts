import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { PrinterDriver } from '../drivers/index.js';
import { AppError, NotFoundError } from '../errors.js';

const printerParams = z.object({ name: z.string().min(1) });
const jobParams = z.object({ id: z.string().min(1) });
const jobsQuery = z.object({ printer: z.string().min(1).optional() });
const printQuery = z.object({
  copies: z.coerce.number().int().min(1).max(999).optional(),
  title: z.string().min(1).max(255).optional(),
});

export interface PrinterRoutesOptions {
  driver: PrinterDriver;
}

export const printerRoutes: FastifyPluginAsync<PrinterRoutesOptions> = async (app, { driver }) => {
  app.get('/printers', async () => ({ printers: await driver.listPrinters() }));

  app.get('/printers/:name', async (request) => {
    const { name } = printerParams.parse(request.params);
    const printer = (await driver.listPrinters()).find((p) => p.name === name);
    if (!printer) throw new NotFoundError(`Impressora "${name}" não encontrada`);
    return { printer };
  });

  app.get('/jobs', async (request) => {
    const { printer } = jobsQuery.parse(request.query);
    return { jobs: await driver.listJobs(printer) };
  });

  // Recebe um arquivo (multipart, campo "file") e envia para a impressora.
  // Opções vão na querystring: ?copies=2&title=Relatorio
  app.post('/printers/:name/jobs', async (request, reply) => {
    const { name } = printerParams.parse(request.params);
    const options = printQuery.parse(request.query);

    const file = await request.file();
    if (!file) throw new AppError('Envie o arquivo no campo "file" (multipart/form-data)', 400);

    const tmpPath = join(tmpdir(), `impressora-${randomUUID()}`);
    try {
      await pipeline(file.file, createWriteStream(tmpPath));
      if (file.file.truncated) throw new AppError('Arquivo excede o tamanho máximo permitido', 413);
      const job = await driver.print(name, tmpPath, {
        ...options,
        title: options.title ?? file.filename,
      });
      return reply.code(201).send({ job });
    } finally {
      await rm(tmpPath, { force: true });
    }
  });

  app.delete('/jobs/:id', async (request, reply) => {
    const { id } = jobParams.parse(request.params);
    await driver.cancelJob(id);
    return reply.code(204).send();
  });
};
