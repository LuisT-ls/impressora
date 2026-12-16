import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { ZodError, z } from 'zod';
import type { PrinterDriver } from './drivers/index.js';
import { AppError } from './errors.js';
import type { SettingsStore } from './jobs/settings.js';
import type { JobStore } from './jobs/store.js';
import { apiRoutes } from './routes/api.js';
import type { UpdateChecker } from './version.js';

export interface BuildAppOptions {
  store: JobStore;
  settings: SettingsStore;
  driver: PrinterDriver;
  rawPort?: number;
  maxBodyBytes?: number;
  /** Pasta com a interface web compilada (dist/web). */
  webDir?: string;
  logger?: FastifyServerOptions['logger'];
  /** Avisa se há versão nova. Sem ele, /api/version só informa a versão instalada. */
  updates?: UpdateChecker;
}

export async function buildApp(opts: BuildAppOptions) {
  const app = Fastify({
    logger: opts.logger ?? false,
    bodyLimit: opts.maxBodyBytes ?? 20 * 1024 * 1024,
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'Requisição inválida', details: z.flattenError(error) });
    }
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    if (statusCode >= 500) request.log.error(error);
    return reply
      .code(statusCode)
      .send({ error: statusCode >= 500 ? 'Erro interno' : (error as Error).message });
  });

  await app.register(apiRoutes, {
    prefix: '/api',
    store: opts.store,
    settings: opts.settings,
    driver: opts.driver,
    rawPort: opts.rawPort ?? 0,
    updates: opts.updates,
  });

  const webDir = opts.webDir;
  if (webDir && existsSync(join(webDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDir });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/'))
        return reply.code(404).send({ error: 'Rota não encontrada' });
      return reply.sendFile('index.html');
    });
  } else {
    app.get('/', async (_request, reply) =>
      reply
        .type('text/html')
        .send(
          '<p>Interface web não compilada. Rode <code>npm run build</code> ou use <code>npm run dev</code>.</p>',
        ),
    );
  }

  return app;
}
