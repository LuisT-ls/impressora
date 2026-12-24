import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { FIXED_FAMILY, FONT_METRICS, SCALABLE_FAMILY, ensureFonts } from './fonts.js';
import type {
  Anchor,
  BitmapItem,
  FontSpec,
  LabelDoc,
  LabelItem,
  LinearBarcodeItem,
  MatrixBarcodeItem,
  Rotation,
  TextItem,
} from './model.js';

/** Limite de segurança para não alocar imagens gigantes por engano (ex.: 600 dpi, 1 metro). */
const MAX_DIMENSION = 12_000;

/** Folga máxima desenhada em volta da etiqueta para medir o que passa da borda. */
const MAX_OVERFLOW_PAD = 800;

export interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface RenderedLabel {
  png: Buffer;
  width: number;
  height: number;
  /** Papel em branco entre o desenho e cada borda, em pontos; null se nada foi impresso. */
  margins: Sides | null;
  /** Quanto o desenho passa de cada borda e seria cortado pela impressora, em pontos. */
  overflow: Sides;
  /** Retângulo que cada item ocupa na imagem (na ordem de doc.items), em pontos. */
  boxes: (Rect | null)[];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Ctx = SKRSContext2D;

/**
 * Onde fica o canto da etiqueta dentro do canvas. O desenho é feito com uma folga em
 * volta, para descobrir o que passa da borda; os itens usam transformações absolutas,
 * então todas elas somam esse deslocamento.
 */
let origin = 0;

/** Retângulo ocupado pelo último item desenhado, no sistema da etiqueta. */
let bounds: Rect | null = null;

function setPaint(ctx: Ctx, color: 'B' | 'W', reverse: boolean) {
  if (reverse) {
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = color === 'B' ? '#000' : '#fff';
    ctx.strokeStyle = ctx.fillStyle;
  }
}

/**
 * Posiciona o sistema de coordenadas para desenhar um objeto de tamanho (w, h)
 * rotacionado, de modo que a âncora caia em (x, y).
 */
function place(
  ctx: Ctx,
  x: number,
  y: number,
  rotation: Rotation,
  w: number,
  h: number,
  anchor: Anchor,
) {
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const map = (lx: number, ly: number) => [cos * lx - sin * ly, sin * lx + cos * ly] as const;
  let tx: number;
  let ty: number;
  if (anchor.kind === 'topLeft') {
    const corners = [map(0, 0), map(w, 0), map(0, h), map(w, h)];
    tx = x - Math.min(...corners.map((c) => c[0]));
    ty = y - Math.min(...corners.map((c) => c[1]));
  } else {
    const [ax, ay] = map(anchor.x, anchor.y);
    tx = x - ax;
    ty = y - ay;
  }
  ctx.setTransform(cos, sin, -sin, cos, tx + origin, ty + origin);
  const corners = [map(0, 0), map(w, 0), map(0, h), map(w, h)];
  const xs = corners.map((c) => c[0] + tx);
  const ys = corners.map((c) => c[1] + ty);
  bounds = rect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
}

const rect = (x1: number, y1: number, x2: number, y2: number): Rect => ({
  x: x1,
  y: y1,
  width: x2 - x1,
  height: y2 - y1,
});

// ---------- Texto ----------

function fontHeight(font: FontSpec): number {
  return font.kind === 'scalable' ? font.height : font.cellHeight;
}

function textWidth(ctx: Ctx, font: FontSpec, text: string): number {
  if (font.kind === 'fixed') return [...text].length * font.cellWidth;
  ctx.font = `${font.height}px "${SCALABLE_FAMILY}"`;
  return ctx.measureText(text).width * (font.width / font.height);
}

/** Desenha uma linha de texto com a linha de base em (0, baseline) no sistema local. */
function drawTextLine(ctx: Ctx, font: FontSpec, text: string, x: number, top: number) {
  if (font.kind === 'scalable') {
    ctx.save();
    ctx.font = `${font.height}px "${SCALABLE_FAMILY}"`;
    ctx.textBaseline = 'alphabetic';
    ctx.translate(x, top + font.height * FONT_METRICS.baselineRatio);
    ctx.scale(font.width / font.height, 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
    return;
  }
  const size = font.glyphHeight;
  const scaleX = font.glyphWidth / (FONT_METRICS.monoAdvance * size);
  ctx.save();
  ctx.font = `${size}px "${FIXED_FAMILY}"`;
  ctx.textBaseline = 'alphabetic';
  let i = 0;
  for (const ch of text) {
    ctx.save();
    ctx.translate(x + i * font.cellWidth, top + size * FONT_METRICS.baselineRatio);
    ctx.scale(scaleX, 1);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    i++;
  }
  ctx.restore();
}

function wrapLines(ctx: Ctx, font: FontSpec, text: string, maxWidth: number, maxLines: number) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(' ')) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && textWidth(ctx, font, candidate) > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    lines.push(current);
  }
  // Como nas impressoras, linhas além do limite sobrepõem a última.
  if (lines.length > maxLines) {
    const extra = lines.splice(maxLines - 1);
    lines.push(extra.at(-1) ?? '');
  }
  return lines;
}

function drawText(ctx: Ctx, item: TextItem) {
  const h = fontHeight(item.font);
  const baseline = h * FONT_METRICS.baselineRatio;
  if (!item.block) {
    const w = textWidth(ctx, item.font, item.text);
    const anchor: Anchor =
      item.anchor === 'baseline' ? { kind: 'local', x: 0, y: baseline } : item.anchor;
    place(ctx, item.x, item.y, item.rotation, w, h, anchor);
    if (item.invertBox) ctx.fillRect(0, 0, w, h);
    drawTextLine(ctx, item.font, item.text, 0, 0);
    return;
  }
  const block = item.block;
  const lines = wrapLines(ctx, item.font, item.text, block.width, Math.max(1, block.maxLines));
  const lineHeight = h + block.lineSpacing;
  const totalH = lines.length * lineHeight - block.lineSpacing;
  const anchor: Anchor =
    item.anchor === 'baseline'
      ? { kind: 'local', x: 0, y: (lines.length - 1) * lineHeight + baseline }
      : item.anchor;
  place(ctx, item.x, item.y, item.rotation, block.width, totalH, anchor);
  lines.forEach((line, i) => {
    const w = textWidth(ctx, item.font, line);
    let x = 0;
    if (block.justify === 'C') x = (block.width - w) / 2;
    else if (block.justify === 'R') x = block.width - w;
    else if (i > 0) x = block.hangingIndent;
    drawTextLine(ctx, item.font, line, x, i * lineHeight);
  });
}

// ---------- Formas ----------

function roundedRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  if (r <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.roundRect(x, y, w, h, r);
}

function drawBitmap(ctx: Ctx, item: BitmapItem) {
  if (item.width <= 0 || item.height <= 0) return;
  const img = createCanvas(item.width, item.height);
  const ictx = img.getContext('2d');
  const data = ictx.createImageData(item.width, item.height);
  const on = item.reverse ? 255 : 0;
  for (let i = 0; i < item.pixels.length && i < item.width * item.height; i++) {
    if (!item.pixels[i]) continue;
    data.data[i * 4] = on;
    data.data[i * 4 + 1] = on;
    data.data[i * 4 + 2] = on;
    data.data[i * 4 + 3] = 255;
  }
  ictx.putImageData(data, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = item.reverse ? 'difference' : 'source-over';
  ctx.drawImage(img, item.x, item.y, item.width * item.scaleX, item.height * item.scaleY);
}

function drawLinear(ctx: Ctx, item: LinearBarcodeItem) {
  const totalW = item.widths.reduce((a, b) => a + b, 0);
  const hriH = item.hri ? fontHeight(item.hri.font) + item.hri.gap : 0;
  const guardExtra = item.guardBars?.extra ?? 0;
  const barsTop = item.hri?.above ? hriH : 0;
  const totalH = item.height + Math.max(hriH, guardExtra);
  const anchor: Anchor =
    item.anchor === 'barsBottom' ? { kind: 'local', x: 0, y: barsTop + item.height } : item.anchor;
  place(ctx, item.x, item.y, item.rotation, totalW, totalH, anchor);
  const guards = new Set(item.guardBars?.indices ?? []);
  let x = 0;
  item.widths.forEach((w, i) => {
    if (i % 2 === 0) {
      const extra = guards.has(i / 2) ? guardExtra : 0;
      ctx.fillRect(x, barsTop, w, item.height + extra);
    }
    x += w;
  });
  if (item.hri) {
    const textW = textWidth(ctx, item.hri.font, item.hri.text);
    const tx = Math.max(0, (totalW - textW) / 2);
    const ty = item.hri.above ? 0 : item.height + item.hri.gap;
    drawTextLine(ctx, item.hri.font, item.hri.text, tx, ty);
  }
}

function drawMatrix(ctx: Ctx, item: MatrixBarcodeItem) {
  const w = item.columns * item.moduleWidth;
  const h = item.rows * item.moduleHeight;
  place(ctx, item.x, item.y, item.rotation, w, h, item.anchor);
  for (let r = 0; r < item.rows; r++) {
    for (let c = 0; c < item.columns; c++) {
      if (item.modules[r * item.columns + c]) {
        ctx.fillRect(
          c * item.moduleWidth,
          r * item.moduleHeight,
          item.moduleWidth,
          item.moduleHeight,
        );
      }
    }
  }
}

function drawItem(ctx: Ctx, item: LabelItem): Rect | null {
  bounds = null;
  ctx.setTransform(1, 0, 0, 1, origin, origin);
  ctx.beginPath();
  switch (item.kind) {
    case 'text':
      setPaint(ctx, 'B', item.reverse);
      drawText(ctx, item);
      break;
    case 'box': {
      setPaint(ctx, item.color, item.reverse);
      const w = Math.max(item.width, item.thickness);
      const h = Math.max(item.height, item.thickness);
      bounds = { x: item.x, y: item.y, width: w, height: h };
      const r = (item.rounding / 8) * (Math.min(w, h) / 2);
      roundedRectPath(ctx, item.x, item.y, w, h, r);
      const t = item.thickness;
      if (t * 2 < w && t * 2 < h) {
        roundedRectPath(ctx, item.x + t, item.y + t, w - 2 * t, h - 2 * t, Math.max(0, r - t));
      }
      ctx.fill('evenodd');
      break;
    }
    case 'ellipse': {
      setPaint(ctx, item.color, item.reverse);
      const rx = item.width / 2;
      const ry = item.height / 2;
      const cx = item.x + rx;
      const cy = item.y + ry;
      bounds = { x: item.x, y: item.y, width: item.width, height: item.height };
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      const t = item.thickness;
      if (t < rx && t < ry) {
        ctx.moveTo(cx + rx - t, cy);
        ctx.ellipse(cx, cy, rx - t, ry - t, 0, 0, Math.PI * 2);
      }
      ctx.fill('evenodd');
      break;
    }
    case 'diagonal': {
      setPaint(ctx, item.color, item.reverse);
      const { x, y, width: w, height: h, thickness: t } = item;
      bounds = { x, y, width: w, height: h };
      if (item.direction === 'R') {
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + t, y + h);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w - t, y);
      } else {
        ctx.moveTo(x, y);
        ctx.lineTo(x + t, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x + w - t, y + h);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'line': {
      setPaint(ctx, item.color, item.reverse);
      const t = item.thickness;
      bounds = rect(
        Math.min(item.x1, item.x2),
        Math.min(item.y1, item.y2),
        Math.max(item.x1, item.x2) + t,
        Math.max(item.y1, item.y2) + t,
      );
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x1 + t, item.y1);
      ctx.lineTo(item.x2 + t, item.y2);
      ctx.lineTo(item.x2, item.y2);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'bitmap':
      bounds = {
        x: item.x,
        y: item.y,
        width: item.width * item.scaleX,
        height: item.height * item.scaleY,
      };
      drawBitmap(ctx, item);
      break;
    case 'linear':
      setPaint(ctx, 'B', item.reverse);
      drawLinear(ctx, item);
      break;
    case 'matrix':
      setPaint(ctx, 'B', item.reverse);
      drawMatrix(ctx, item);
      break;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  return bounds;
}

/** Converte para preto e branco puro, como a cabeça térmica imprime. */
function threshold(ctx: Ctx, width: number, height: number) {
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    const v = lum < 128 ? 0 : 255;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Mede a tinta: o que ficou dentro da etiqueta (margens) e o que passou da borda. */
function measureInk(
  ctx: Ctx,
  pad: number,
  width: number,
  height: number,
): Pick<RenderedLabel, 'margins' | 'overflow'> {
  const fullW = width + 2 * pad;
  const fullH = height + 2 * pad;
  const d = ctx.getImageData(0, 0, fullW, fullH).data;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let inMinX = Infinity;
  let inMinY = Infinity;
  let inMaxX = -1;
  let inMaxY = -1;
  for (let y = 0; y < fullH; y++) {
    const row = y * fullW * 4;
    const insideY = y >= pad && y < pad + height;
    for (let x = 0; x < fullW; x++) {
      if (d[row + x * 4] !== 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (insideY && x >= pad && x < pad + width) {
        if (x < inMinX) inMinX = x;
        if (x > inMaxX) inMaxX = x;
        if (y < inMinY) inMinY = y;
        if (y > inMaxY) inMaxY = y;
      }
    }
  }
  const overflow: Sides =
    maxX < 0
      ? { top: 0, right: 0, bottom: 0, left: 0 }
      : {
          top: Math.max(0, pad - minY),
          right: Math.max(0, maxX + 1 - (pad + width)),
          bottom: Math.max(0, maxY + 1 - (pad + height)),
          left: Math.max(0, pad - minX),
        };
  const margins: Sides | null =
    inMaxX < 0
      ? null
      : {
          top: inMinY - pad,
          right: pad + width - 1 - inMaxX,
          bottom: pad + height - 1 - inMaxY,
          left: inMinX - pad,
        };
  return { margins, overflow };
}

const flip = (s: Sides): Sides => ({
  top: s.bottom,
  right: s.left,
  bottom: s.top,
  left: s.right,
});

export function renderLabel(doc: LabelDoc): RenderedLabel {
  ensureFonts();
  const width = Math.min(Math.max(1, Math.round(doc.widthDots)), MAX_DIMENSION);
  const height = Math.min(Math.max(1, Math.round(doc.heightDots)), MAX_DIMENSION);
  // Desenha com folga em volta para saber o que a impressora cortaria.
  const pad = Math.min(MAX_OVERFLOW_PAD, Math.max(width, height));
  const full = createCanvas(width + 2 * pad, height + 2 * pad);
  const fctx = full.getContext('2d');
  fctx.fillStyle = '#fff';
  fctx.fillRect(0, 0, full.width, full.height);
  origin = pad;
  let boxes: (Rect | null)[];
  try {
    boxes = doc.items.map((item) => drawItem(fctx, item));
  } finally {
    origin = 0;
  }
  threshold(fctx, full.width, full.height);
  const ink = measureInk(fctx, pad, width, height);

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (doc.rotate180) {
    ctx.translate(width, height);
    ctx.rotate(Math.PI);
  }
  ctx.drawImage(full, pad, pad, width, height, 0, 0, width, height);
  return {
    png: canvas.toBuffer('image/png'),
    width,
    height,
    margins: ink.margins && doc.rotate180 ? flip(ink.margins) : ink.margins,
    overflow: doc.rotate180 ? flip(ink.overflow) : ink.overflow,
    boxes: doc.rotate180
      ? boxes.map((b) => b && { ...b, x: width - b.x - b.width, y: height - b.y - b.height })
      : boxes,
  };
}
