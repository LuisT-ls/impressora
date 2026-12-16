import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { PrinterDriver } from '../drivers/index.js';
import { AppError } from '../errors.js';
import {
  jobSettingsSchema,
  languageSchema,
  settingsSchema,
  type JobSettings,
  type SettingsStore,
} from '../jobs/settings.js';
import type { Job, JobSource, JobStore } from '../jobs/store.js';
import { decodeBytes, encodeString } from '../render/encoding.js';
import { detectFile, LANGUAGES, renderJob } from '../render/index.js';
import { currentVersion, UpdateChecker } from '../version.js';

export interface ApiOptions {
  store: JobStore;
  settings: SettingsStore;
  driver: PrinterDriver;
  rawPort: number;
  updates?: UpdateChecker;
}

const renderOptions = z.object({
  language: languageSchema.optional(),
  dpi: z.coerce.number().pipe(settingsSchema.shape.dpi).optional(),
  widthMm: z.coerce.number().pipe(settingsSchema.shape.widthMm).optional(),
  heightMm: z.coerce.number().pipe(settingsSchema.shape.heightMm).optional(),
  /** Resolução de uma imagem recebida (padrão 203, a do PNG que o OneHealth gera). */
  imageDpi: z.coerce.number().pipe(jobSettingsSchema.shape.imageDpi.unwrap()).optional(),
  /** Cópias de um PDF ou imagem. */
  copies: z.coerce.number().pipe(jobSettingsSchema.shape.copies.unwrap()).optional(),
});

const encodingSchema = z.enum(['utf8', 'latin1', 'cp850', 'cp1252', 'cp437']);

const jsonJobBody = renderOptions
  .extend({
    /** Código da etiqueta (ZPL, PPLA ou PPLB). */
    code: z.string().min(1).optional(),
    /** Ou um arquivo em base64 (PDF, PNG, JPEG ou BMP), aceito também como data URL. */
    base64: z.string().min(1).optional(),
    name: z.string().max(200).optional(),
    /** Como converter o texto em bytes antes de "enviar à impressora". */
    encoding: encodingSchema.default('utf8'),
    source: z.enum(['api', 'mcp', 'editor']).default('api'),
  })
  .refine((b) => (b.code === undefined) !== (b.base64 === undefined), {
    message: 'Envie "code" (código da etiqueta) ou "base64" (PDF ou imagem), um dos dois',
  });

const rawJobQuery = renderOptions.extend({
  name: z.string().max(200).optional(),
  source: z.enum(['api', 'mcp', 'editor']).default('api'),
});

const idParams = z.object({ id: z.string().regex(/^[0-9a-z]+-[0-9a-f]+$/) });
const pageParams = idParams.extend({ page: z.coerce.number().int().min(1) });

/** Lê o corpo da requisição: JSON com "code" ou bytes crus (text/plain, octet-stream). */
function readJobInput(request: FastifyRequest) {
  if (Buffer.isBuffer(request.body)) {
    const q = rawJobQuery.parse(request.query);
    return { data: request.body, options: q, name: q.name, source: q.source as JobSource };
  }
  const b = jsonJobBody.parse(request.body);
  let data: Buffer;
  if (b.base64 !== undefined) {
    data = Buffer.from(b.base64.replace(/^data:[^,]*,/, ''), 'base64');
    if (data.length === 0) throw new AppError('O campo "base64" está vazio ou inválido', 400);
  } else {
    data = encodeString(b.code!, b.encoding);
  }
  return {
    data,
    options: b,
    name: b.name,
    source: b.source as JobSource,
  };
}

/**
 * Texto do código para exibição: UTF-8 se for válido, senão CP850. Um PDF ou imagem não tem
 * código: volta o tipo do arquivo.
 */
function displayCode(raw: Buffer): {
  code: string | null;
  encoding: string | null;
  file: { kind: string; format: string } | null;
} {
  const file = detectFile(raw);
  if (file) return { code: null, encoding: null, file };
  try {
    return {
      code: new TextDecoder('utf-8', { fatal: true }).decode(raw),
      encoding: 'utf8',
      file: null,
    };
  } catch {
    return { code: decodeBytes(raw, 'cp850'), encoding: 'cp850', file: null };
  }
}

function withLinks(job: Job) {
  return {
    ...job,
    links: {
      raw: `/api/jobs/${job.id}/raw`,
      pages: job.pages.map((_, i) => `/api/jobs/${job.id}/pages/${i + 1}.png`),
    },
  };
}

function merge(base: JobSettings, o: z.infer<typeof renderOptions>): JobSettings {
  const merged: JobSettings = {
    language: o.language ?? base.language,
    dpi: o.dpi ?? base.dpi,
    widthMm: o.widthMm ?? base.widthMm,
    heightMm: o.heightMm ?? base.heightMm,
  };
  const imageDpi = o.imageDpi ?? base.imageDpi;
  const copies = o.copies ?? base.copies;
  if (imageDpi !== undefined) merged.imageDpi = imageDpi;
  if (copies !== undefined) merged.copies = copies;
  return merged;
}

const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpeg: 'image/jpeg',
  bmp: 'image/bmp',
};

export const apiRoutes: FastifyPluginAsync<ApiOptions> = async (app, opts) => {
  const { store, settings, driver } = opts;

  app.addContentTypeParser(
    [
      'text/plain',
      'application/octet-stream',
      'application/vnd.zebra-zpl',
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/bmp',
    ],
    { parseAs: 'buffer' },
    (_req, body, done) => done(null, body),
  );

  app.get('/health', async () => ({
    status: 'ok',
    rawPort: opts.rawPort,
    jobs: store.list().length,
  }));

  /** Versão instalada e, se a consulta estiver ligada, se há uma mais nova no GitHub. */
  const updates = opts.updates ?? new UpdateChecker(currentVersion(), null);
  app.get('/version', async () => updates.info());

  app.get('/languages', async () => LANGUAGES);

  app.get('/settings', async () => settings.get());
  app.put('/settings', async (request) =>
    settings.update(settingsSchema.partial().parse(request.body)),
  );

  app.get('/jobs', async () => ({ jobs: store.list().map(withLinks) }));

  /** Cria uma impressão, como se tivesse sido enviada para a impressora. */
  app.post('/jobs', async (request, reply) => {
    const input = readJobInput(request);
    const job = await store.add(
      input.data,
      { source: input.source, name: input.name, client: request.ip },
      merge(settings.get(), input.options),
    );
    return reply.code(201).send({ job: withLinks(job) });
  });

  /** Só renderiza, sem guardar no histórico (usado pelo editor ao vivo). */
  app.post('/render', async (request) => {
    const input = readJobInput(request);
    const result = await renderJob(input.data, merge(settings.get(), input.options));
    return {
      language: result.language,
      warnings: result.warnings,
      pages: result.pages.map(({ png, ...page }) => ({
        ...page,
        png: `data:image/png;base64,${png.toString('base64')}`,
      })),
    };
  });

  app.get('/jobs/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    const job = store.get(id);
    const raw = await store.raw(id);
    return { job: withLinks(job), ...displayCode(raw) };
  });

  app.get('/jobs/:id/raw', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    store.get(id);
    const raw = await store.raw(id);
    const file = detectFile(raw);
    const extension = file?.format ?? store.get(id).language;
    return reply
      .type((file && FILE_TYPES[file.format]) ?? 'application/octet-stream')
      .header('content-disposition', `attachment; filename="${id}.${extension}"`)
      .send(raw);
  });

  app.get('/jobs/:id/pages/:page.png', async (request, reply) => {
    const { id, page } = pageParams.parse(request.params);
    return reply
      .type('image/png')
      .header('cache-control', 'no-cache')
      .send(await store.page(id, page));
  });

  /** Renderiza de novo com outra linguagem, resolução ou tamanho. */
  app.post('/jobs/:id/render', async (request) => {
    const { id } = idParams.parse(request.params);
    const job = store.get(id);
    return {
      job: withLinks(
        await store.rerender(id, merge(job.settings, renderOptions.parse(request.body ?? {}))),
      ),
    };
  });

  app.delete('/jobs/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    await store.remove(id);
    return reply.code(204).send();
  });

  app.delete('/jobs', async (_request, reply) => {
    await store.clear();
    return reply.code(204).send();
  });

  // ---------- Impressoras reais (ex.: a Argox), pelo CUPS ou pelo spool do Windows ----------

  app.get('/printers', async () => ({
    driver: driver.name,
    printers: await driver.listPrinters(),
  }));

  /** Envia os bytes originais de uma impressão para uma impressora real, sem conversão. */
  app.post('/jobs/:id/forward', async (request) => {
    const { id } = idParams.parse(request.params);
    const { printer } = z.object({ printer: z.string().min(1) }).parse(request.body);
    const data = await store.raw(id);
    if (detectFile(data)) {
      throw new AppError(
        'Esta impressão é um PDF ou uma imagem: só sai certo pelo driver da impressora, e o envio daqui é em modo raw, sem driver',
        422,
      );
    }
    const dir = await mkdtemp(join(tmpdir(), 'impressora-'));
    const file = join(dir, 'job.bin');
    try {
      await writeFile(file, data);
      const printed = await driver.print(printer, file, {
        raw: true,
        title: `impressora-virtual ${id}`,
      });
      return { printed };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // ---------- Eventos ao vivo (Server-Sent Events) ----------

  // A interface deixa a conexão de eventos sempre aberta. Sem fechá-la, app.close() espera
  // por ela para sempre, e o systemd só derruba o serviço à força, 90 s depois.
  const streams = new Set<FastifyReply['raw']>();
  app.addHook('preClose', async () => {
    for (const res of streams) res.end();
  });

  app.get('/events', (request: FastifyRequest, reply: FastifyReply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const send = (event: string, data: unknown) =>
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const onAdded = (job: Job) => send('added', withLinks(job));
    const onUpdated = (job: Job) => send('updated', withLinks(job));
    const onRemoved = (id: string) => send('removed', { id });
    const onCleared = () => send('cleared', {});
    store.on('added', onAdded);
    store.on('updated', onUpdated);
    store.on('removed', onRemoved);
    store.on('cleared', onCleared);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
    send('hello', { rawPort: opts.rawPort });
    streams.add(res);
    request.raw.on('close', () => {
      streams.delete(res);
      clearInterval(heartbeat);
      store.off('added', onAdded);
      store.off('updated', onUpdated);
      store.off('removed', onRemoved);
      store.off('cleared', onCleared);
    });
  });

  app.setNotFoundHandler((_request, _reply) => {
    throw new AppError('Rota não encontrada', 404);
  });
};
