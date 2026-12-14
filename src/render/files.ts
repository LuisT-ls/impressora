/**
 * Arquivos prontos (PDF, PNG, JPEG, BMP) que chegam à impressora pelo driver do Windows
 * (o "Caminho 1" do OneHealth): o driver desenha a página na resolução da cabeça térmica e
 * manda pontos, não comandos. Aqui fazemos o mesmo: rasterizamos a página em tamanho real,
 * na resolução da impressora, e entregamos um LabelDoc com o bitmap em preto e branco.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import type * as PdfJs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { LabelDoc, ParseResult } from './model.js';

export type FileKind = 'pdf' | 'imagem';
export type ImageFormat = 'png' | 'jpeg' | 'bmp';

export interface DetectedFile {
  kind: FileKind;
  /** Extensão do arquivo: pdf, png, jpeg, bmp. */
  format: 'pdf' | ImageFormat;
}

/** Resolução em que o OneHealth gera o PNG do rótulo (labelCanvas.js): 1 px = 1 ponto da Argox. */
export const DEFAULT_IMAGE_DPI = 203;

/** Maior página aceita, em pontos, para não estourar a memória (2 m a 600 dpi). */
const MAX_SIDE_DOTS = 48_000;
const MAX_PAGES = 50;

/** Reconhece um arquivo pelos primeiros bytes. Retorna null para código de etiqueta. */
export function detectFile(data: Buffer): DetectedFile | null {
  // O PDF pode ter lixo antes do cabeçalho (até 1 KB, como os leitores aceitam).
  if (data.subarray(0, 1024).includes('%PDF-')) return { kind: 'pdf', format: 'pdf' };
  if (
    data.length >= 8 &&
    data.readUInt32BE(0) === 0x89504e47 &&
    data.readUInt32BE(4) === 0x0d0a1a0a
  )
    return { kind: 'imagem', format: 'png' };
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
    return { kind: 'imagem', format: 'jpeg' };
  // BMP: "BM", tamanho do arquivo no cabeçalho e cabeçalho DIB de tamanho conhecido.
  if (
    data.length >= 26 &&
    data[0] === 0x42 &&
    data[1] === 0x4d &&
    data.readUInt32LE(2) <= data.length + 16 &&
    [12, 40, 52, 56, 108, 124].includes(data.readUInt32LE(14))
  )
    return { kind: 'imagem', format: 'bmp' };
  return null;
}

export interface FileRenderOptions {
  /** Resolução da impressora. */
  dpi: number;
  /** Resolução da imagem recebida (pontos por polegada); o PDF não usa. */
  imageDpi: number;
  /** Cópias pedidas ao driver (o "copias" do imprimir_rotulo_imagem). */
  copies: number;
  /** Tamanho da etiqueta no rolo, para avisar quando a página não cabe nela. */
  widthMm: number;
  heightMm: number;
}

const mmText = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const size = (w: number, h: number) => `${mmText.format(w)} × ${mmText.format(h)} mm`;
const round1 = (n: number) => Math.round(n * 10) / 10;

interface Raster {
  ctx: SKRSContext2D;
  width: number;
  height: number;
  /** Tamanho físico da página, antes de arredondar para pontos. */
  widthMm: number;
  heightMm: number;
}

/** Tela branca do tamanho da página, em pontos da impressora. */
function blankPage(widthDots: number, heightDots: number, dpi: number): Raster {
  const width = Math.max(1, Math.round(widthDots));
  const height = Math.max(1, Math.round(heightDots));
  if (width > MAX_SIDE_DOTS || height > MAX_SIDE_DOTS) {
    throw new Error(`Página grande demais para uma etiqueta (${width} × ${height} pontos)`);
  }
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  const mm = (dots: number) => (dots / dpi) * 25.4;
  return { ctx, width, height, widthMm: mm(widthDots), heightMm: mm(heightDots) };
}

/**
 * Passa para preto e branco (limiar de 50%, como no resto da impressora virtual) e diz se
 * havia áreas cinzentas de verdade: pixels cinza cercados de cinza, não só a borda suavizada
 * de letras e linhas.
 */
function toBitmap({ ctx, width, height }: Raster): { pixels: Uint8Array; grayShare: number } {
  const d = ctx.getImageData(0, 0, width, height).data;
  const lum = new Uint8Array(width * height);
  const pixels = new Uint8Array(width * height);
  for (let i = 0, p = 0; p < lum.length; i += 4, p++) {
    const l = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    lum[p] = l;
    pixels[p] = l < 128 ? 1 : 0;
  }
  const isGray = (v: number) => v > 40 && v < 215;
  let gray = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (
        isGray(lum[p]!) &&
        isGray(lum[p - 1]!) &&
        isGray(lum[p + 1]!) &&
        isGray(lum[p - width]!) &&
        isGray(lum[p + width]!)
      )
        gray++;
    }
  }
  return { pixels, grayShare: gray / (width * height) };
}

function labelFrom(
  raster: Raster,
  opts: FileRenderOptions,
): { label: LabelDoc; grayShare: number } {
  const { pixels, grayShare } = toBitmap(raster);
  return {
    grayShare,
    label: {
      widthDots: raster.width,
      heightDots: raster.height,
      dpi: opts.dpi,
      copies: opts.copies,
      rotate180: false,
      items: [
        {
          kind: 'bitmap',
          x: 0,
          y: 0,
          width: raster.width,
          height: raster.height,
          pixels,
          scaleX: 1,
          scaleY: 1,
          reverse: false,
        },
      ],
    },
  };
}

let pdfjs: Promise<typeof PdfJs> | null = null;
let standardFontDataUrl = '';

function loadPdfJs(): Promise<typeof PdfJs> {
  if (!pdfjs) {
    const require = createRequire(import.meta.url);
    const root = dirname(require.resolve('pdfjs-dist/package.json'));
    standardFontDataUrl = pathToFileURL(join(root, 'standard_fonts')).href + '/';
    pdfjs = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return pdfjs;
}

async function rasterizePdf(data: Buffer, opts: FileRenderOptions): Promise<Raster[]> {
  const lib = await loadPdfJs();
  const task = lib.getDocument({
    data: new Uint8Array(data),
    standardFontDataUrl,
    useSystemFonts: false,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const pages: Raster[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      // 1 ponto PDF = 1/72 polegada; a página sai em tamanho real na resolução da impressora.
      const viewport = page.getViewport({ scale: opts.dpi / 72 });
      const raster = blankPage(viewport.width, viewport.height, opts.dpi);
      await page.render({
        // O canvas do @napi-rs/canvas faz o papel do canvas do navegador.
        canvas: raster.ctx.canvas as never,
        canvasContext: raster.ctx as never,
        viewport,
        background: 'white',
      }).promise;
      pages.push(raster);
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

async function rasterizeImage(data: Buffer, opts: FileRenderOptions): Promise<Raster> {
  const image = await loadImage(data);
  // O driver recebe a imagem com tamanho físico (px ÷ dpi da imagem) e a redesenha nos
  // pontos da impressora. Com os dois em 203 dpi, cada pixel vira exatamente um ponto.
  const scale = opts.dpi / opts.imageDpi;
  const raster = blankPage(image.width * scale, image.height * scale, opts.dpi);
  raster.ctx.imageSmoothingEnabled = scale !== 1;
  raster.ctx.drawImage(image, 0, 0, raster.width, raster.height);
  return raster;
}

/** Rasteriza um PDF ou uma imagem como o driver da impressora faria. */
export async function renderFile(
  data: Buffer,
  file: DetectedFile,
  opts: FileRenderOptions,
): Promise<ParseResult> {
  const warnings: string[] = [];
  let rasters: Raster[];
  try {
    rasters =
      file.kind === 'pdf' ? await rasterizePdf(data, opts) : [await rasterizeImage(data, opts)];
  } catch (error) {
    const what = file.kind === 'pdf' ? 'o PDF' : 'a imagem';
    return {
      labels: [],
      warnings: [`Não foi possível abrir ${what}: ${(error as Error).message}`],
    };
  }

  const labels: LabelDoc[] = [];
  let grayPages = 0;
  rasters.forEach((raster, i) => {
    const { label, grayShare } = labelFrom(raster, opts);
    labels.push(label);
    if (grayShare > 0.002) grayPages++;
    const w = round1(raster.widthMm);
    const h = round1(raster.heightMm);
    // Meio milímetro de folga: arredondamento de pontos e de pixels.
    if (w > opts.widthMm + 0.5 || h > opts.heightMm + 0.5) {
      const which =
        rasters.length > 1 ? `A página ${i + 1}` : file.kind === 'pdf' ? 'A página' : 'A imagem';
      warnings.push(
        `${which} mede ${size(w, h)} e não cabe na etiqueta de ${size(opts.widthMm, opts.heightMm)}; o driver cortaria o excesso ou o levaria para a etiqueta seguinte`,
      );
    }
  });

  if (file.kind === 'pdf' && rasters.length >= MAX_PAGES) {
    warnings.push(`Só as primeiras ${MAX_PAGES} páginas do PDF foram desenhadas`);
  }
  if (grayPages > 0) {
    warnings.push(
      'Há áreas em tons de cinza: a cabeça térmica só imprime preto ou branco, e aqui o cinza virou um dos dois pelo limiar de 50%. O driver pode pontilhar essas áreas, conforme a configuração de meio-tom dele',
    );
  }
  return { labels, warnings };
}
