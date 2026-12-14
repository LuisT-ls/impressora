import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

export const languageSchema = z.enum(['auto', 'zpl', 'ppla', 'pplb']);

export const settingsSchema = z.object({
  /** Linguagem esperada na porta da impressora virtual ('auto' detecta pelo conteúdo). */
  language: languageSchema,
  /** Resolução da cabeça de impressão. */
  dpi: z.union([z.literal(152), z.literal(203), z.literal(300), z.literal(600)]),
  /** Tamanho padrão da etiqueta, usado quando o código não define. */
  widthMm: z.number().min(5).max(500),
  heightMm: z.number().min(5).max(2000),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  language: 'auto',
  dpi: 203,
  widthMm: 100,
  heightMm: 50,
};

/** Configuração da impressora virtual, salva em DATA_DIR/settings.json. */
export class SettingsStore {
  private current: Settings = DEFAULT_SETTINGS;
  private readonly file: string;

  constructor(dir: string) {
    this.file = join(dir, 'settings.json');
  }

  async init(): Promise<void> {
    try {
      const parsed = settingsSchema.partial().parse(JSON.parse(await readFile(this.file, 'utf8')));
      this.current = { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      this.current = { ...DEFAULT_SETTINGS };
    }
  }

  get(): Settings {
    return { ...this.current };
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    this.current = settingsSchema.parse({ ...this.current, ...patch });
    await mkdir(join(this.file, '..'), { recursive: true });
    await writeFile(this.file, JSON.stringify(this.current, null, 2));
    return this.get();
  }
}
