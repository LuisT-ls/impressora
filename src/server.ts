import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDriver } from './drivers/index.js';
import { SettingsStore } from './jobs/settings.js';
import { JobStore } from './jobs/store.js';
import { mmToDots } from './render/model.js';
import { createRawServer } from './raw-server.js';
import { createStatusResponder, onlyStatusQueries } from './status.js';
import { currentVersion, githubLatest, UpdateChecker } from './version.js';

const config = loadConfig();
const dataDir = resolve(config.DATA_DIR);
const settings = new SettingsStore(dataDir);
const store = new JobStore(dataDir, config.MAX_JOBS);
await settings.init();
await store.init();

const here = dirname(fileURLToPath(import.meta.url));
const app = await buildApp({
  store,
  settings,
  driver: createDriver(config.PRINTER_DRIVER),
  rawPort: config.RAW_PORT,
  maxBodyBytes: config.MAX_JOB_MB * 1024 * 1024,
  // Em produção roda de dist/, em desenvolvimento de src/: a interface fica em dist/web.
  webDir: join(here, '..', 'dist', 'web'),
  logger: { level: config.LOG_LEVEL, ...(config.LOG_FILE ? { file: config.LOG_FILE } : {}) },
  updates: new UpdateChecker(currentVersion(), config.UPDATE_CHECK ? githubLatest() : null),
});

const raw =
  config.RAW_PORT > 0
    ? createRawServer({
        host: config.RAW_HOST,
        port: config.RAW_PORT,
        maxBytes: config.MAX_JOB_MB * 1024 * 1024,
        responder: () =>
          createStatusResponder(() => {
            const s = settings.get();
            return { dpi: s.dpi, heightDots: mmToDots(s.heightMm, s.dpi) };
          }),
        onJob: async (data, client) => {
          // Só perguntou o status: já respondeu, não há etiqueta para guardar.
          if (onlyStatusQueries(data)) {
            app.log.debug({ client }, 'Pergunta de status respondida');
            return;
          }
          const job = await store.add(data, { source: 'porta-raw', client }, settings.get());
          app.log.info(
            { id: job.id, client, bytes: data.length, language: job.language },
            'Impressão recebida',
          );
        },
        onError: (error) => app.log.warn({ err: error }, 'Erro na porta da impressora virtual'),
      })
    : null;

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'Encerrando');
    raw?.close();
    void app.close().then(() => process.exit(0));
    // Se alguma conexão ainda segurar o processo, sai assim mesmo.
    setTimeout(() => process.exit(0), 5000).unref();
  });
}

try {
  await app.listen({ host: config.HOST, port: config.PORT });
  if (raw) {
    await new Promise<void>((ok, fail) => {
      raw.once('error', fail);
      raw.listen(config.RAW_PORT, config.RAW_HOST, ok);
    });
    app.log.info(`Impressora virtual escutando em ${config.RAW_HOST}:${config.RAW_PORT} (RAW)`);
  }
  app.log.info(`Interface web: http://${config.HOST}:${config.PORT}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
