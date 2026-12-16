/**
 * Modelo intermediário de uma etiqueta, independente da linguagem.
 * Os parsers (ZPL, PPLA, PPLB/EPL) produzem LabelDoc e o desenhista transforma em PNG.
 * Todas as medidas estão em dots (pontos da cabeça de impressão).
 */

export type Rotation = 0 | 90 | 180 | 270;

/** Como (x, y) se relaciona com o objeto: canto superior esquerdo da área ocupada, ou um ponto âncora. */
export type Anchor =
  | { kind: 'topLeft' }
  /** Ponto no sistema local do objeto (antes da rotação) que deve cair em (x, y). */
  | { kind: 'local'; x: number; y: number };

export type FontSpec =
  /** Fonte escalável (ex.: ZPL fonte 0). height = altura da célula, width = largura nominal. */
  | { kind: 'scalable'; height: number; width: number }
  /** Fonte de matriz fixa: cada caractere ocupa cellWidth; o glifo ocupa glyphWidth x glyphHeight. */
  | {
      kind: 'fixed';
      cellWidth: number;
      cellHeight: number;
      glyphWidth: number;
      glyphHeight: number;
    };

export interface TextBlock {
  width: number;
  maxLines: number;
  lineSpacing: number;
  justify: 'L' | 'C' | 'R' | 'J';
  hangingIndent: number;
}

export interface TextItem {
  kind: 'text';
  x: number;
  y: number;
  anchor: Anchor | 'baseline';
  rotation: Rotation;
  font: FontSpec;
  text: string;
  reverse: boolean;
  /** Inverte também o fundo do texto (texto branco sobre preto, como o "R" do EPL). */
  invertBox?: boolean;
  block?: TextBlock;
}

export type LineColor = 'B' | 'W';

export interface BoxItem {
  kind: 'box';
  x: number;
  y: number;
  width: number;
  height: number;
  thickness: number;
  color: LineColor;
  /** 0 a 8, como no ZPL ^GB. */
  rounding: number;
  reverse: boolean;
}

export interface EllipseItem {
  kind: 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
  thickness: number;
  color: LineColor;
  reverse: boolean;
}

export interface DiagonalItem {
  kind: 'diagonal';
  x: number;
  y: number;
  width: number;
  height: number;
  thickness: number;
  color: LineColor;
  /** R = sobe para a direita (/), L = desce para a direita (\). */
  direction: 'R' | 'L';
  reverse: boolean;
}

/** Linha arbitrária entre dois pontos (EPL LS). */
export interface LineItem {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  color: LineColor;
  reverse: boolean;
}

export interface BitmapItem {
  kind: 'bitmap';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Um byte por pixel: 1 = preto, 0 = branco. */
  pixels: Uint8Array;
  /** Fator de ampliação (ZPL ^XG). */
  scaleX: number;
  scaleY: number;
  reverse: boolean;
}

/** Simbologias que a prévia sabe conferir com um leitor de código de barras. */
export type ScanFormat =
  | 'Code128'
  | 'Code39'
  | 'ITF'
  | 'EAN13'
  | 'EAN8'
  | 'UPCA'
  | 'UPCE'
  | 'Code93'
  | 'Codabar'
  | 'QRCode'
  | 'DataMatrix'
  | 'PDF417'
  | 'Aztec';

/** O que um leitor deveria ler neste código: a simbologia e o conteúdo enviado. */
export interface ScanExpectation {
  format: ScanFormat;
  /** Conteúdo sem dígito verificador (o leitor pode devolvê-lo a mais). */
  text: string;
}

/** Código de barras 1D já codificado em módulos: lista de larguras alternando barra/espaço. */
export interface LinearBarcodeItem {
  kind: 'linear';
  x: number;
  y: number;
  /** 'barsBottom' = (x, y) é o canto inferior esquerdo das barras (ZPL ^FT). */
  anchor: Anchor | 'barsBottom';
  rotation: Rotation;
  /** Larguras em dots, começando por uma barra. */
  widths: number[];
  height: number;
  /** Texto legível (interpretação), se impresso. */
  hri?: { text: string; above: boolean; font: FontSpec; gap: number };
  reverse: boolean;
  /** Ex.: EAN/UPC com barras-guia mais longas. Índices de barras (pares) que descem mais. */
  guardBars?: { indices: number[]; extra: number };
  scan?: ScanExpectation;
}

/** Código 2D (ou qualquer símbolo) gerado como matriz de módulos. */
export interface MatrixBarcodeItem {
  kind: 'matrix';
  x: number;
  y: number;
  anchor: Anchor;
  rotation: Rotation;
  /** Matriz de módulos: 1 = preto. */
  modules: Uint8Array;
  columns: number;
  rows: number;
  moduleWidth: number;
  moduleHeight: number;
  reverse: boolean;
  scan?: ScanExpectation;
}

export type LabelItem =
  | TextItem
  | BoxItem
  | EllipseItem
  | DiagonalItem
  | LineItem
  | BitmapItem
  | LinearBarcodeItem
  | MatrixBarcodeItem;

export interface LabelDoc {
  widthDots: number;
  heightDots: number;
  dpi: number;
  copies: number;
  /** Gira a etiqueta inteira em 180° (ZPL ^POI). */
  rotate180: boolean;
  items: LabelItem[];
}

/** Linguagens de comando, interpretadas por um parser. */
export type CommandLanguage = 'zpl' | 'ppla' | 'pplb';

/** O que a impressão era: comandos, ou um arquivo pronto que o driver rasteriza (PDF, imagem). */
export type Language = CommandLanguage | 'pdf' | 'imagem';

export interface ParseOptions {
  dpi: number;
  /** Tamanho padrão da etiqueta, usado quando o código não define. */
  widthDots: number;
  heightDots: number;
}

export interface ParseResult {
  labels: LabelDoc[];
  warnings: string[];
}

export function mmToDots(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi);
}

export function dotsToMm(dots: number, dpi: number): number {
  return (dots / dpi) * 25.4;
}
