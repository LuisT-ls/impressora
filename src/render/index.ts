import { detectLanguage } from './detect.js';
import { renderLabel, type Sides } from './draw.js';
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

/** Medida de cada lado da etiqueta, em milímetros. */
export type SidesMm = Sides;

export interface RenderedPage {
  png: Buffer;
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  copies: number;
  /** Papel em branco entre o desenho e cada borda; null se a etiqueta saiu em branco. */
  marginsMm: SidesMm | null;
  /** Quanto o desenho passa de cada borda (a impressora corta); tudo 0 quando cabe. */
  overflowMm: SidesMm;
}

export interface RenderResult {
  language: Language;
  pages: RenderedPage[];
  warnings: string[];
}

const mmText = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const SIDE_NAMES: Record<keyof Sides, string> = {
  top: 'em cima',
  right: 'à direita',
  bottom: 'embaixo',
  left: 'à esquerda',
};

/** "3,2 mm à direita e 1 mm embaixo", ou null se nada passa da borda. */
function overflowWarning(o: SidesMm): string | null {
  const parts = (Object.keys(SIDE_NAMES) as (keyof Sides)[])
    .filter((k) => o[k] > 0)
    .map((k) => `${mmText.format(o[k])} mm ${SIDE_NAMES[k]}`);
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`;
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

  const pages = result.labels.map((label, index) => {
    const r = renderLabel(label);
    const mm = (dots: number) => Math.round(dotsToMm(dots, label.dpi) * 10) / 10;
    const toMm = (s: Sides): SidesMm => ({
      top: mm(s.top),
      right: mm(s.right),
      bottom: mm(s.bottom),
      left: mm(s.left),
    });
    const overflowMm = toMm(r.overflow);
    const cut = overflowWarning(overflowMm);
    if (cut) {
      const which = result.labels.length > 1 ? `Etiqueta ${index + 1}: o` : 'O';
      warnings.push(`${which} desenho passa da borda (${cut}); essa parte seria cortada`);
    }
    return {
      png: r.png,
      widthDots: r.width,
      heightDots: r.height,
      widthMm: mm(r.width),
      heightMm: mm(r.height),
      copies: label.copies,
      marginsMm: r.margins && toMm(r.margins),
      overflowMm,
    };
  });
  return { language, pages, warnings };
}
