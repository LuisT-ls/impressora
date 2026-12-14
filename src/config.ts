import { z } from 'zod';

const envSchema = z.object({
  /** Endereço da interface web e da API. */
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(9180),
  /** Porta da impressora virtual (impressão RAW, como a porta 9100 das impressoras de rede). 0 desliga. */
  RAW_HOST: z.string().default('127.0.0.1'),
  RAW_PORT: z.coerce.number().int().min(0).max(65535).default(9100),
  /** Pasta onde ficam as impressões recebidas e as configurações. */
  DATA_DIR: z.string().default('./data'),
  /** Quantas impressões manter no histórico. */
  MAX_JOBS: z.coerce.number().int().positive().default(300),
  /** Tamanho máximo de uma impressão recebida, em MB. */
  MAX_JOB_MB: z.coerce.number().positive().default(20),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Como enviar para impressoras reais (ex.: a Argox): "cups" ou "mock". */
  PRINTER_DRIVER: z.enum(['cups', 'mock']).default('cups'),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Configuração inválida:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
