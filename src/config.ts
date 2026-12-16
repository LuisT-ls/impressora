import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';
import { z } from 'zod';

/** Pasta de dados padrão de cada sistema, a mesma que os instaladores usam. */
export function defaultDataDir(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA ?? win32.join(home, 'AppData', 'Local');
    return win32.join(local, 'impressora-virtual');
  }
  if (platform === 'darwin') {
    return posix.join(home, 'Library', 'Application Support', 'impressora-virtual');
  }
  return posix.join(env.XDG_DATA_HOME ?? posix.join(home, '.local', 'share'), 'impressora-virtual');
}

const envSchema = z.object({
  /** Endereço da interface web e da API. */
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(9180),
  /** Porta da impressora virtual (impressão RAW, como a porta 9100 das impressoras de rede). 0 desliga. */
  RAW_HOST: z.string().default('127.0.0.1'),
  RAW_PORT: z.coerce.number().int().min(0).max(65535).default(9100),
  /** Pasta onde ficam as impressões recebidas e as configurações (padrão: a do sistema). */
  DATA_DIR: z.string().default(() => defaultDataDir()),
  /** Quantas impressões manter no histórico. */
  MAX_JOBS: z.coerce.number().int().positive().default(300),
  /** Tamanho máximo de uma impressão recebida, em MB. */
  MAX_JOB_MB: z.coerce.number().positive().default(20),
  /** Grava o log neste arquivo em vez da saída padrão (no Windows e no Mac não há journalctl). */
  LOG_FILE: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /**
   * Como enviar para impressoras reais (ex.: a Argox): "auto" (Windows no Windows, CUPS no Linux
   * e no Mac), "cups", "windows" ou "mock" (simulado).
   */
  PRINTER_DRIVER: z.enum(['auto', 'cups', 'windows', 'mock']).default('auto'),
  /** Consulta no GitHub se há versão nova, para avisar na tela. "false" desliga. */
  UPDATE_CHECK: z.stringbool().default(true),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Configuração inválida:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
