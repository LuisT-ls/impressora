import { detectLanguage } from './detect.js';
import { renderLabel, type Rect, type Sides } from './draw.js';
import { DEFAULT_IMAGE_DPI, detectFile, renderFile } from './files.js';
import { parsePpla } from './languages/ppla.js';
import { parsePplb } from './languages/pplb.js';
import { parseZpl } from './languages/zpl.js';
import { verifyBarcodes, type BarcodeCheck } from './verify.js';
import {
  dotsToMm,
  mmToDots,
  type CommandLanguage,
  type ItemSource,
  type LabelDoc,
  type LabelItem,
  type Language,
  type ParseOptions,
  type ParseResult,
} from './model.js';

export type { CommandLanguage, Language } from './model.js';
export { detectLanguage } from './detect.js';
export { detectFile, DEFAULT_IMAGE_DPI } from './files.js';
export type { BarcodeCheck } from './verify.js';

export const LANGUAGES: Record<Language, string> = {
  zpl: 'ZPL (Zebra)',
  ppla: 'PPLA (Argox)',
  pplb: 'PPLB / EPL (Argox / Eltron)',
  pdf: 'PDF (pelo driver)',
  imagem: 'Imagem (pelo driver)',
};

export interface RenderSettings {
  /** 'auto' detecta pelo conteúdo. PDF e imagem são sempre reconhecidos pelos primeiros bytes. */
  language: CommandLanguage | 'auto';
  dpi: number;
  /**
   * Tamanho padrão da etiqueta, usado quando o código não define. Para PDF e imagem, que
   * trazem o próprio tamanho, é o tamanho da etiqueta no rolo, para avisar se a página não cabe.
   */
  widthMm: number;
  heightMm: number;
  /** Resolução das imagens recebidas (padrão: 203, a do PNG que o OneHealth gera). */
  imageDpi?: number;
  /** Cópias de um PDF ou imagem (no código, as cópias vêm do próprio código). */
  copies?: number;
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
  /**
   * Códigos de barras conferidos com um leitor. No código, um por código enviado (read diz
   * se foi lido com o mesmo conteúdo); em PDF e imagem, o que o leitor encontrou.
   */
  barcodes: BarcodeCheck[];
  /** Itens que vieram de um comando no código, para a prévia mover e reescrever o código. */
  items: PreviewItem[];
}

/** Um item na prévia: onde aparece na imagem (em pontos) e de onde veio no código. */
export interface PreviewItem extends Rect {
  kind: LabelItem['kind'];
  /** Posições no texto recebido (1 caractere = 1 byte). */
  source: ItemSource;
}

/**
 * Junta o retângulo de cada item com o trecho do código de onde ele veio. Itens do mesmo
 * comando (a caixa do PPLA vira 4 retângulos) viram um só. Com a etiqueta girada (^POI),
 * mover para a direita na imagem é diminuir o número escrito.
 */
function previewItems(doc: LabelDoc, boxes: (Rect | null)[]): PreviewItem[] {
  const byStart = new Map<number, PreviewItem>();
  doc.items.forEach((item, i) => {
    const box = boxes[i];
    if (!item.source || !box) return;
    const found = byStart.get(item.source.start);
    if (found) {
      const x2 = Math.max(found.x + found.width, box.x + box.width);
      const y2 = Math.max(found.y + found.height, box.y + box.height);
      found.x = Math.min(found.x, box.x);
      found.y = Math.min(found.y, box.y);
      found.width = x2 - found.x;
      found.height = y2 - found.y;
      return;
    }
    const sign = doc.rotate180 ? -1 : 1;
    byStart.set(item.source.start, {
      ...box,
      kind: item.kind,
      source: {
        ...item.source,
        coords: item.source.coords.map((c) => ({ ...c, dotsPerUnit: c.dotsPerUnit * sign })),
      },
    });
  });
  return [...byStart.values()];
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

const PARSERS: Record<CommandLanguage, (input: string, opts: ParseOptions) => ParseResult> = {
  zpl: parseZpl,
  ppla: parsePpla,
  pplb: parsePplb,
};

/** Interpreta os bytes: arquivo pronto (PDF, imagem) ou código numa linguagem de etiqueta. */
async function parse(
  data: Buffer,
  settings: RenderSettings,
  warnings: string[],
): Promise<{ language: Language; result: ParseResult }> {
  const file = detectFile(data);
  if (file) {
    const result = await renderFile(data, file, {
      dpi: settings.dpi,
      imageDpi: settings.imageDpi ?? DEFAULT_IMAGE_DPI,
      copies: settings.copies ?? 1,
      widthMm: settings.widthMm,
      heightMm: settings.heightMm,
    });
    return { language: file.kind, result };
  }

  const text = data.toString('latin1');
  let language: CommandLanguage;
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
  return { language, result };
}

/**
 * Renderiza os bytes enviados à impressora. Os bytes de código são lidos como latin1
 * (1 caractere = 1 byte) e cada linguagem aplica a própria página de código. PDF e imagem
 * são rasterizados como o driver do Windows faria.
 */
export async function renderJob(data: Buffer, settings: RenderSettings): Promise<RenderResult> {
  const warnings: string[] = [];
  const { language, result } = await parse(data, settings, warnings);
  warnings.push(...result.warnings);
  if (result.labels.length === 0) warnings.push('Nenhuma etiqueta encontrada nos dados recebidos');

  const fromFile = language === 'pdf' || language === 'imagem';
  const pages: RenderedPage[] = [];
  for (const [index, label] of result.labels.entries()) {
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
    const prefix = result.labels.length > 1 ? `Etiqueta ${index + 1}: ` : '';
    if (cut) {
      warnings.push(
        `${prefix}${prefix ? 'o' : 'O'} desenho passa da borda (${cut}); essa parte seria cortada`,
      );
    }
    const verified = await verifyBarcodes(label, r.png, fromFile);
    warnings.push(...verified.warnings.map((w) => prefix + w));
    pages.push({
      png: r.png,
      widthDots: r.width,
      heightDots: r.height,
      widthMm: mm(r.width),
      heightMm: mm(r.height),
      copies: label.copies,
      marginsMm: r.margins && toMm(r.margins),
      overflowMm,
      barcodes: verified.checks,
      items: previewItems(label, r.boxes),
    });
  }
  return { language, pages, warnings };
}
