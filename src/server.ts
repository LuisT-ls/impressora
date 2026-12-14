import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDriver } from './drivers/index.js';

const config = loadConfig();
const app = await buildApp({
  driver: createDriver(config.PRINTER_DRIVER),
  maxUploadBytes: config.MAX_UPLOAD_MB * 1024 * 1024,
  logger: { level: config.LOG_LEVEL },
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'Encerrando servidor');
    void app.close().then(() => process.exit(0));
  });
}

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
