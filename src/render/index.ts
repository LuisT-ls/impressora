import { detectLanguage } from './detect.js';
import { renderLabel } from './draw.js';
import { parsePpla } from './languages/ppla.js';
import { parsePplb } from './languages/pplb.js';
import { parseZpl } from './languages/zpl.js';
import { dotsToMm, mmToDots, type Language, type ParseOptions, type ParseResult } from './model.js';

export type { Language } from './model.js';
export { detectLanguage } from './detect.js';

export const LANGUAGES: Record<Language, string> = {
  zpl: 'ZPL (Zebra)',
  ppla: 'PPLA (Argox)',
  pplb: 'PPLB / EPL (Argox / Eltron)',
};

export interface RenderSettings {
  /** 'auto' detecta pelo conteúdo. */
  language: Language | 'auto';
  dpi: number;
  /** Tamanho padrão da etiqueta, usado quando o código não define. */
  widthMm: number;
  heightMm: number;
}

export interface RenderedPage {
  png: Buffer;
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  copies: number;
}

export interface RenderResult {
  language: Language;
  pages: RenderedPage[];
  warnings: string[];
}

const PARSERS: Record<Language, (input: string, opts: ParseOptions) => ParseResult> = {
  zpl: parseZpl,
  ppla: parsePpla,
  pplb: parsePplb,
};

/**
 * Renderiza os bytes enviados à impressora. Os bytes são lidos como latin1
 * (1 caractere = 1 byte) e cada linguagem aplica a própria página de código.
 */
export function renderJob(data: Buffer, settings: RenderSettings): RenderResult {
  const text = data.toString('latin1');
  const warnings: string[] = [];
  let language: Language;
  if (settings.language === 'auto') {
    const detected = detectLanguage(text);
    if (!detected) {
      warnings.push('Não foi possível detectar a linguagem; interpretando como ZPL');
    }
    language = detected ?? 'zpl';
  } else {
    language = settings.language;
  }

  const result = PARSERS[language](text, {
    dpi: settings.dpi,
    widthDots: mmToDots(settings.widthMm, settings.dpi),
    heightDots: mmToDots(settings.heightMm, settings.dpi),
  });
  warnings.push(...result.warnings);
  if (result.labels.length === 0) warnings.push('Nenhuma etiqueta encontrada nos dados recebidos');

  const pages = result.labels.map((label) => {
    const r = renderLabel(label);
    return {
      png: r.png,
      widthDots: r.width,
      heightDots: r.height,
      widthMm: Math.round(dotsToMm(r.width, label.dpi) * 10) / 10,
      heightMm: Math.round(dotsToMm(r.height, label.dpi) * 10) / 10,
      copies: label.copies,
    };
  });
  return { language, pages, warnings };
}
