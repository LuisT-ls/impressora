import multipart from '@fastify/multipart';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { ZodError, z } from 'zod';
import type { PrinterDriver } from './drivers/index.js';
import { AppError } from './errors.js';
import { printerRoutes } from './routes/printers.js';

export interface BuildAppOptions {
  driver: PrinterDriver;
  maxUploadBytes?: number;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({
  driver,
  maxUploadBytes = 20 * 1024 * 1024,
  logger = false,
}: BuildAppOptions) {
  const app = Fastify({ logger });

  await app.register(multipart, { limits: { fileSize: maxUploadBytes, files: 1 } });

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

  app.get('/health', async () => ({ status: 'ok', driver: driver.name }));
  await app.register(printerRoutes, { driver });

  return app;
}
