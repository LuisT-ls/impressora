import { inflateSync } from 'node:zlib';
import {
  autoCode128Tokens,
  code128Widths,
  code39CheckDigit,
  code39Widths,
  encodeCode128Tokens,
  interleaved2of5Widths,
  mod10CheckDigit,
  scaleWidths,
  type Code128Token,
} from '../barcode/linear.js';
import { EAN_SCAN, GUARD_BARS, linearSymbol, matrixSymbol } from '../barcode/symbols.js';
import { decodeLatin1String, type Encoding } from '../encoding.js';
import type {
  Anchor,
  CoordRef,
  FieldRef,
  FontSpec,
  LabelDoc,
  LabelItem,
  ParseOptions,
  ParseResult,
  Rotation,
  ScanExpectation,
  TextBlock,
} from '../model.js';
import { paramCoords, paramField, paramSpans } from '../source.js';

/** Fontes de matriz da Zebra (203 dpi): altura e largura da matriz e largura da célula (com espaço). */
const BITMAP_FONTS: Record<string, { h: number; w: number; cell: number }> = {
  A: { h: 9, w: 5, cell: 6 },
  B: { h: 11, w: 7, cell: 9 },
  C: { h: 18, w: 10, cell: 12 },
  D: { h: 18, w: 10, cell: 12 },
  E: { h: 28, w: 15, cell: 20 },
  F: { h: 26, w: 13, cell: 16 },
  G: { h: 60, w: 40, cell: 48 },
  H: { h: 21, w: 13, cell: 19 },
  GS: { h: 24, w: 24, cell: 24 },
};

/** Comandos de configuração da impressora que não afetam o desenho da etiqueta. */
const IGNORED = new Set([
  'MC',
  'MD',
  'MM',
  'MN',
  'MT',
  'MU',
  'MF',
  'ML',
  'MP',
  'PR',
  'PM',
  'PF',
  'PP',
  'PH',
  'PS',
  'JA',
  'JB',
  'JC',
  'JD',
  'JE',
  'JF',
  'JG',
  'JH',
  'JI',
  'JJ',
  'JL',
  'JN',
  'JO',
  'JP',
  'JR',
  'JS',
  'JT',
  'JU',
  'JW',
  'JX',
  'JZ',
  'SD',
  'SS',
  'ST',
  'SZ',
  'SL',
  'SE',
  'SC',
  'SP',
  'SQ',
  'SR',
  'SX',
  'TA',
  'HH',
  'HM',
  'HS',
  'HV',
  'HW',
  'HZ',
  'HB',
  'HD',
  'HF',
  'HG',
  'HI',
  'HL',
  'HR',
  'HT',
  'HU',
  'KD',
  'KL',
  'KN',
  'KP',
  'KV',
  'NC',
  'NI',
  'NN',
  'NP',
  'NS',
  'NT',
  'NW',
  'CM',
  'CN',
  'CO',
  'CV',
  'CW',
  'ID',
  'IS',
  'DN',
  'DU',
  'DY',
  'EG',
  'RT',
  'RS',
  'RF',
  'RW',
  'RZ',
  'WD',
  'WT',
  'XB',
  'ZZ',
  'FX',
  'LF',
  'CP',
  'PA',
  'PN',
  'PW_',
  'TO',
  'WF',
  'WV',
  'MW',
  'EF',
  'XS',
  'FL',
  'IA',
]);

interface Command {
  prefix: '^' | '~';
  name: string;
  params: string;
  /** Posição do ^ ou ~ no texto, do primeiro parâmetro e do fim do comando. */
  start: number;
  paramsStart: number;
  end: number;
}

/** Quebra o texto em comandos. O texto está em latin1 (1 caractere = 1 byte). */
function tokenize(input: string): Command[] {
  const commands: Command[] = [];
  let caret = '^';
  let tilde = '~';
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (ch !== caret && ch !== tilde) {
      i++;
      continue;
    }
    const prefix = ch === caret ? '^' : '~';
    let name = input.slice(i + 1, i + 3).toUpperCase();
    // ^A tem o nome da fonte colado: ^A0N,30,30 / ^A@N,...
    if (prefix === '^' && name[0] === 'A') name = 'A';
    let j = i + 1 + name.length;
    // Dados de campo podem conter qualquer coisa até o próximo ^ (ou ~ em comandos ~).
    while (j < input.length && input[j] !== caret && !(input[j] === tilde && name !== 'FD')) j++;
    const params = input.slice(i + 1 + name.length, j);
    commands.push({ prefix, name, params, start: i, paramsStart: i + 1 + name.length, end: j });
    if (name === 'CC' || name === 'CT') {
      const newChar = params.trim()[0];
      if (newChar) {
        if (name === 'CC') caret = newChar;
        else tilde = newChar;
      }
    }
    i = j;
  }
  return commands;
}

const num = (v: string | undefined, fallback: number): number => {
  if (v === undefined || v.trim() === '') return fallback;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : fallback;
};

const rotationOf = (c: string | undefined, fallback: Rotation): Rotation => {
  switch ((c ?? '').trim().toUpperCase()) {
    case 'N':
      return 0;
    case 'R':
      return 90;
    case 'I':
      return 180;
    case 'B':
      return 270;
    default:
      return fallback;
  }
};

const yes = (v: string | undefined, fallback: boolean) => {
  const t = (v ?? '').trim().toUpperCase();
  if (t === 'Y') return true;
  if (t === 'N') return false;
  return fallback;
};

function encodingForCI(n: number): Encoding {
  if (n === 28) return 'utf8';
  if (n === 27) return 'cp1252';
  if (n >= 0 && n <= 13) return 'cp850';
  return 'latin1';
}

/** Decodifica dados hexadecimais com a compressão ASCII do ZPL (G-Y, g-z, ',', '!', ':'). */
export function decodeZplHex(data: string, bytesPerRow: number, totalBytes: number): Uint8Array {
  const out = new Uint8Array(totalBytes);
  const rowHex = bytesPerRow * 2;
  let pos = 0; // posição em nibbles
  let repeat = 0;
  const putNibble = (v: number) => {
    const byte = pos >> 1;
    if (byte >= totalBytes) return;
    if (pos % 2 === 0) out[byte] = v << 4;
    else out[byte] = out[byte]! | v;
    pos++;
  };
  const rowStart = () => Math.floor(pos / rowHex) * rowHex;
  for (const c of data) {
    if (pos >= totalBytes * 2) break;
    const code = c.charCodeAt(0);
    if (c >= 'G' && c <= 'Y') {
      repeat += code - 70; // G = 1
      continue;
    }
    if (c >= 'g' && c <= 'z') {
      repeat += (code - 102) * 20; // g = 20
      continue;
    }
    if (c === ',' || c === '!') {
      const end = rowStart() + rowHex;
      const fill = c === ',' ? 0 : 15;
      // Se estamos exatamente no início de uma linha, preenche a linha inteira.
      while (pos < end) putNibble(fill);
      repeat = 0;
      continue;
    }
    if (c === ':') {
      const start = rowStart();
      const rowIndex = start / rowHex;
      if (rowIndex > 0) {
        const prevRow = out.slice((rowIndex - 1) * bytesPerRow, rowIndex * bytesPerRow);
        out.set(prevRow, rowIndex * bytesPerRow);
      }
      pos = start + rowHex;
      repeat = 0;
      continue;
    }
    const v = Number.parseInt(c, 16);
    if (Number.isNaN(v)) continue;
    const times = repeat || 1;
    for (let k = 0; k < times; k++) putNibble(v);
    repeat = 0;
  }
  return out;
}

/** Interpreta os dados de ^GF / ~DG, inclusive :Z64: e :B64:. */
export function decodeGraphicData(
  format: string,
  data: string,
  bytesPerRow: number,
  totalBytes: number,
): Uint8Array {
  const trimmed = data.replace(/[\r\n]/g, '');
  const enc = /^:(Z64|B64):([^:]*)(?::.*)?$/.exec(trimmed);
  if (enc) {
    const buf = Buffer.from(enc[2]!, 'base64');
    const bytes = enc[1] === 'Z64' ? inflateSync(buf) : buf;
    return new Uint8Array(bytes.subarray(0, totalBytes));
  }
  if (format === 'B' || format === 'C') {
    return new Uint8Array(Buffer.from(trimmed, 'latin1').subarray(0, totalBytes));
  }
  return decodeZplHex(trimmed, bytesPerRow, totalBytes);
}

function bytesToPixels(bytes: Uint8Array, bytesPerRow: number, rows: number): Uint8Array {
  const width = bytesPerRow * 8;
  const pixels = new Uint8Array(width * rows);
  for (let r = 0; r < rows; r++) {
    for (let b = 0; b < bytesPerRow; b++) {
      const byte = bytes[r * bytesPerRow + b] ?? 0;
      for (let bit = 0; bit < 8; bit++) {
        if (byte & (0x80 >> bit)) pixels[r * width + b * 8 + bit] = 1;
      }
    }
  }
  return pixels;
}

interface StoredGraphic {
  bytesPerRow: number;
  rows: number;
  pixels: Uint8Array;
}

interface FieldState {
  x: number;
  y: number;
  /** FO = canto superior esquerdo; FT = linha de base / base das barras. */
  origin: 'FO' | 'FT';
  font: FontSpec | null;
  rotation: Rotation | null;
  reverse: boolean;
  block: TextBlock | null;
  hexIndicator: string | null;
  data: string | null;
  barcode: Command | null;
  graphic: Command | null;
  /** Onde o campo começa no código (o ^FO/^FT) e os números da posição. */
  source: { start: number; coords: CoordRef[] } | null;
  /** Comandos da fonte (^A) e dos dados (^FD), para a prévia mostrar e trocar os valores. */
  fontCmd: Command | null;
  dataCmd: Command | null;
}

export function parseZpl(input: string, opts: ParseOptions): ParseResult {
  const warnings = new Set<string>();
  const labels: LabelDoc[] = [];
  const graphics = new Map<string, StoredGraphic>();
  const scale = opts.dpi / 203;

  let inLabel = false;
  let doc!: LabelDoc;
  let items: LabelItem[] = [];
  // Estado que persiste entre etiquetas (como na impressora).
  let defaultFont: { name: string; h: number; w: number } = { name: 'A', h: 9, w: 5 };
  let defaultRotation: Rotation = 0;
  let by = { module: 2, ratio: 3, height: 10 };
  let ci: Encoding = 'cp850';
  let lh = { x: 0, y: 0 };
  let lt = 0;
  let ls = 0;
  let labelReverse = false;
  let field: FieldState;

  const newField = (): FieldState => ({
    x: 0,
    y: 0,
    origin: 'FO',
    font: null,
    rotation: null,
    reverse: false,
    block: null,
    hexIndicator: null,
    data: null,
    barcode: null,
    graphic: null,
    source: null,
    fontCmd: null,
    dataCmd: null,
  });
  field = newField();

  const fontSpec = (name: string, h: number | undefined, w: number | undefined): FontSpec => {
    const key = name.toUpperCase();
    const bitmap = BITMAP_FONTS[key];
    if (bitmap) {
      const baseH = Math.round(bitmap.h * scale);
      const baseW = Math.round(bitmap.w * scale);
      const cell = Math.round(bitmap.cell * scale);
      const hm = h ? Math.max(1, Math.round(h / baseH)) : 1;
      const wm = w ? Math.max(1, Math.round(w / baseW)) : hm;
      return {
        kind: 'fixed',
        glyphHeight: baseH * hm,
        glyphWidth: baseW * wm,
        cellWidth: cell * wm,
        cellHeight: baseH * hm,
      };
    }
    if (key !== '0' && !/^[P-V1-9@]$/.test(key)) {
      warnings.add(`Fonte ^A${name} não reconhecida: usando a fonte escalável`);
    }
    const height = Math.max(1, h ?? 15 * scale);
    return { kind: 'scalable', height, width: Math.max(1, w ?? height) };
  };

  const currentFont = (): FontSpec =>
    field.font ?? fontSpec(defaultFont.name, defaultFont.h, defaultFont.w);

  const startLabel = () => {
    inLabel = true;
    items = [];
    doc = {
      widthDots: opts.widthDots,
      heightDots: opts.heightDots,
      dpi: opts.dpi,
      copies: 1,
      rotate180: false,
      items,
    };
    lh = { x: 0, y: 0 };
    lt = 0;
    ls = 0;
    labelReverse = false;
    field = newField();
  };

  const position = () => ({ x: lh.x + field.x - ls, y: lh.y + field.y + lt });
  const anchorFor = (): Anchor => ({ kind: 'topLeft' });

  const fieldData = (): string => {
    let data = field.data ?? '';
    if (field.hexIndicator) {
      const ind = field.hexIndicator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      data = data.replace(new RegExp(`${ind}([0-9A-Fa-f]{2})`, 'g'), (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
    }
    return decodeLatin1String(data, ci);
  };

  const hriFont = (module: number): FontSpec => {
    const name = module <= 1 ? 'A' : module === 2 ? 'D' : 'E';
    return fontSpec(name, undefined, undefined);
  };

  const finishField = (end: number) => {
    const first = items.length;
    const { x, y } = position();
    const rotation = field.rotation ?? defaultRotation;
    const reverse = field.reverse !== labelReverse;
    if (field.graphic) {
      addGraphic(field.graphic, x, y, reverse);
    } else if (field.barcode) {
      addBarcode(field.barcode, x, y, reverse);
    } else if (field.data !== null) {
      let text = fieldData();
      if (field.block) text = text.replace(/\\&/g, '\n');
      items.push({
        kind: 'text',
        x,
        y,
        anchor: field.origin === 'FT' ? 'baseline' : anchorFor(),
        rotation,
        font: currentFont(),
        text,
        reverse,
        block: field.block ?? undefined,
      });
    }
    const source = field.source;
    if (source) {
      const fields = fieldRefs();
      for (const item of items.slice(first)) {
        item.source = { start: source.start, end, coords: source.coords, fields };
      }
    }
    field = newField();
  };

  /** Valores do campo que a prévia deixa trocar: texto, tamanho da letra, do código, da caixa. */
  const fieldRefs = (): FieldRef[] => {
    const fields: (FieldRef | null)[] = [];
    const { dataCmd, fontCmd, barcode, graphic } = field;
    if (dataCmd && !graphic) {
      let end = dataCmd.end;
      while (end > dataCmd.paramsStart && /[\r\n]/.test(input[end - 1]!)) end--;
      fields.push({
        key: 'text',
        label: barcode ? 'Conteúdo' : 'Texto',
        start: dataCmd.paramsStart,
        end,
        type: 'text',
        escape: 'zpl',
      });
    }
    const number = (key: string, label: string, max = 32000) =>
      ({ key, label, type: 'number', min: 1, max }) as const;
    if (barcode) {
      const spans = paramSpans(barcode.params, barcode.paramsStart);
      const size = BARCODE_SIZE[barcode.name];
      if (size) fields.push(paramField(spans, size.index, number(size.key, size.label, size.max)));
    } else if (graphic) {
      const spans = paramSpans(graphic.params, graphic.paramsStart);
      const sizes = GRAPHIC_SIZES[graphic.name] ?? [];
      sizes.forEach(([key, label], i) => fields.push(paramField(spans, i, number(key, label))));
    } else if (fontCmd) {
      // ^A0N,40,40: o primeiro parâmetro é a fonte com a orientação.
      const spans = paramSpans(fontCmd.params, fontCmd.paramsStart);
      fields.push(paramField(spans, 1, number('height', 'Altura da letra')));
      fields.push(paramField(spans, 2, number('width', 'Largura da letra')));
    }
    return fields.filter((f) => f !== null);
  };

  const addGraphic = (cmd: Command, x: number, y: number, reverse: boolean) => {
    const p = cmd.params.split(',');
    switch (cmd.name) {
      case 'GB': {
        const t = num(p[2], 1);
        items.push({
          kind: 'box',
          x,
          y,
          width: num(p[0], t),
          height: num(p[1], t),
          thickness: t,
          color: (p[3] ?? 'B').trim().toUpperCase() === 'W' ? 'W' : 'B',
          rounding: Math.min(8, Math.max(0, num(p[4], 0))),
          reverse,
        });
        break;
      }
      case 'GC': {
        const d = num(p[0], 3);
        items.push({
          kind: 'ellipse',
          x,
          y,
          width: d,
          height: d,
          thickness: num(p[1], 1),
          color: (p[2] ?? 'B').trim().toUpperCase() === 'W' ? 'W' : 'B',
          reverse,
        });
        break;
      }
      case 'GE': {
        const t = num(p[2], 1);
        items.push({
          kind: 'ellipse',
          x,
          y,
          width: num(p[0], t),
          height: num(p[1], t),
          thickness: t,
          color: (p[3] ?? 'B').trim().toUpperCase() === 'W' ? 'W' : 'B',
          reverse,
        });
        break;
      }
      case 'GD': {
        const t = num(p[2], 1);
        const dir = (p[4] ?? 'R').trim().toUpperCase();
        items.push({
          kind: 'diagonal',
          x,
          y,
          width: num(p[0], t),
          height: num(p[1], t),
          thickness: t,
          color: (p[3] ?? 'B').trim().toUpperCase() === 'W' ? 'W' : 'B',
          direction: dir === 'L' || dir === '\\' ? 'L' : 'R',
          reverse,
        });
        break;
      }
      case 'GF': {
        const [format = 'A', , total, perRow] = p;
        const totalBytes = num(total, 0);
        const bytesPerRow = num(perRow, 0);
        if (!totalBytes || !bytesPerRow) {
          warnings.add('^GF com tamanho inválido foi ignorado');
          break;
        }
        const data = p.slice(4).join(',');
        const bytes = decodeGraphicData(format.trim().toUpperCase(), data, bytesPerRow, totalBytes);
        const rows = Math.ceil(totalBytes / bytesPerRow);
        items.push({
          kind: 'bitmap',
          x,
          y,
          width: bytesPerRow * 8,
          height: rows,
          pixels: bytesToPixels(bytes, bytesPerRow, rows),
          scaleX: 1,
          scaleY: 1,
          reverse,
        });
        break;
      }
      case 'XG':
      case 'IM': {
        const name = normalizeGraphicName(p[0] ?? '');
        const g = graphics.get(name);
        if (!g) {
          warnings.add(`Imagem "${p[0]}" não foi carregada antes (~DG)`);
          break;
        }
        items.push({
          kind: 'bitmap',
          x,
          y,
          width: g.bytesPerRow * 8,
          height: g.rows,
          pixels: g.pixels,
          scaleX: cmd.name === 'XG' ? num(p[1], 1) : 1,
          scaleY: cmd.name === 'XG' ? num(p[2], 1) : 1,
          reverse,
        });
        break;
      }
    }
  };

  const addBarcode = (cmd: Command, x: number, y: number, reverse: boolean) => {
    const p = cmd.params.split(',');
    const rotation = rotationOf(p[0], field.rotation ?? defaultRotation);
    const anchor: Anchor | 'barsBottom' =
      field.origin === 'FT' ? 'barsBottom' : { kind: 'topLeft' };
    const matrixAnchor: Anchor = { kind: 'topLeft' };
    const raw = fieldData();
    const module = by.module;
    const narrow = module;
    const wide = Math.round(module * by.ratio);

    const linear = (
      widths: number[],
      height: number,
      hri: { text: string; show: boolean; above: boolean } | null,
      scan: ScanExpectation,
      guards?: number[],
    ) => {
      items.push({
        kind: 'linear',
        x,
        y,
        anchor,
        rotation,
        widths,
        height,
        hri: hri?.show
          ? { text: hri.text, above: hri.above, font: hriFont(module), gap: Math.max(2, module) }
          : undefined,
        guardBars: guards ? { indices: guards, extra: Math.round(5 * module) } : undefined,
        reverse,
        scan,
      });
    };

    const matrix = (
      symbol: { modules: Uint8Array; columns: number; rows: number },
      mw: number,
      mh: number,
      scan: ScanExpectation,
    ) => {
      items.push({
        kind: 'matrix',
        x,
        y,
        anchor: matrixAnchor,
        rotation,
        modules: symbol.modules,
        columns: symbol.columns,
        rows: symbol.rows,
        moduleWidth: mw,
        moduleHeight: mh,
        reverse,
        scan,
      });
    };

    try {
      switch (cmd.name) {
        case 'BC': {
          const height = num(p[1], by.height);
          const show = yes(p[2], true);
          const above = yes(p[3], false);
          const mode = (p[5] ?? 'N').trim().toUpperCase();
          let tokens: Code128Token[];
          let hriText: string;
          let scanText: string | null = null;
          if (mode === 'A') {
            tokens = autoCode128Tokens(raw);
            hriText = raw;
          } else if (mode === 'D') {
            const plain = raw.replace(/[()]/g, '');
            scanText = plain;
            tokens = [
              { kind: 'start', subset: 'C' },
              { kind: 'fnc', n: 1 },
              ...autoCode128Tokens(plain).filter((t) => t.kind !== 'start'),
            ];
            hriText = raw;
          } else if (mode === 'U') {
            const digits = raw.replace(/\D/g, '').padEnd(19, '0').slice(0, 19);
            const withCheck = digits + mod10CheckDigit(digits);
            tokens = [
              { kind: 'start', subset: 'C' },
              { kind: 'fnc', n: 1 },
            ];
            for (const c of withCheck) tokens.push({ kind: 'char', code: c.charCodeAt(0) });
            hriText = withCheck;
          } else {
            const parsed = parseZplCode128(raw);
            tokens = parsed.tokens;
            hriText = parsed.text;
          }
          const encoded = encodeCode128Tokens(tokens);
          linear(
            scaleWidths(code128Widths(encoded.codewords), module),
            height,
            { text: mode === 'N' ? encoded.text : hriText, show, above },
            { format: 'Code128', text: scanText ?? hriText },
          );
          break;
        }
        case 'B3': {
          const check = yes(p[1], false);
          const height = num(p[2], by.height);
          const data = raw.toUpperCase();
          const full = check ? data + code39CheckDigit(data) : data;
          linear(
            code39Widths(full, narrow, wide),
            height,
            { text: `*${full}*`, show: yes(p[3], true), above: yes(p[4], false) },
            { format: 'Code39', text: data },
          );
          break;
        }
        case 'B2': {
          const height = num(p[1], by.height);
          const check = yes(p[4], false);
          let digits = raw.replace(/\D/g, '');
          if (check) digits += mod10CheckDigit(digits);
          const printed = digits.length % 2 ? `0${digits}` : digits;
          linear(
            interleaved2of5Widths(digits, narrow, wide),
            height,
            { text: printed, show: yes(p[2], true), above: yes(p[3], false) },
            { format: 'ITF', text: check ? printed.slice(0, -1) : printed },
          );
          break;
        }
        case 'BE':
        case 'B8':
        case 'BU':
        case 'B9': {
          const height = num(p[1], by.height);
          const bcid = { BE: 'ean13', B8: 'ean8', BU: 'upca', B9: 'upce' }[cmd.name]!;
          const digits = raw.replace(/\D/g, '');
          const len = { ean13: 12, ean8: 7, upca: 11, upce: 7 }[bcid]!;
          const body = digits.slice(0, len).padStart(len, '0');
          const text = body + mod10CheckDigit(bcid === 'upce' ? body : body);
          const widths = scaleWidths(linearSymbol(bcid, body), module);
          linear(
            widths,
            height,
            { text: bcid === 'upce' ? body : text, show: yes(p[2], true), above: yes(p[3], false) },
            { format: EAN_SCAN[bcid]!, text: body },
            GUARD_BARS[bcid],
          );
          break;
        }
        case 'BA': {
          const height = num(p[1], by.height);
          // O Code 93 sempre leva os dois caracteres de verificação (C e K); sem eles o
          // leitor não lê. O parâmetro do ^BA só decide se aparecem no texto legível.
          linear(
            scaleWidths(linearSymbol('code93', raw, { includecheck: true }), module),
            height,
            { text: raw, show: yes(p[2], true), above: yes(p[3], false) },
            { format: 'Code93', text: raw },
          );
          break;
        }
        case 'BK': {
          const height = num(p[2], by.height);
          const start = (p[5] ?? 'A').trim() || 'A';
          const stop = (p[6] ?? 'A').trim() || 'A';
          const widths = linearSymbol('rationalizedCodabar', `${start}${raw}${stop}`, {
            includecheck: yes(p[1], false),
          }).map((w) => (w > 1 ? wide : narrow));
          linear(
            widths,
            height,
            { text: raw, show: yes(p[3], true), above: yes(p[4], false) },
            { format: 'Codabar', text: raw },
          );
          break;
        }
        case 'BQ': {
          const mag = Math.min(10, Math.max(1, num(p[2], opts.dpi > 300 ? 6 : 2)));
          const m = /^([HQML])([AM]),?(.*)$/s.exec(raw);
          const eclevel = m ? m[1]! : 'Q';
          const data = m ? m[3]! : raw;
          matrix(matrixSymbol('qrcode', data, { eclevel }), mag, mag, {
            format: 'QRCode',
            text: data,
          });
          break;
        }
        case 'BX': {
          const size = Math.max(1, num(p[1], Math.max(1, Math.round(by.height / 10))));
          const rows = num(p[3], 0);
          const cols = num(p[4], 0);
          const options: Record<string, number> = {};
          if (rows && cols) {
            options.rows = rows;
            options.columns = cols;
          }
          matrix(matrixSymbol('datamatrix', raw, options), size, size, {
            format: 'DataMatrix',
            text: raw,
          });
          break;
        }
        case 'B7': {
          const rowHeight = Math.max(1, num(p[1], Math.max(1, Math.round(by.height / 10))));
          const options: Record<string, number> = { rowmult: 1 };
          const sec = num(p[2], 0);
          if (sec) options.eclevel = sec;
          const cols = num(p[3], 0);
          const rows = num(p[4], 0);
          if (cols) options.columns = cols;
          if (rows) options.rows = rows;
          matrix(matrixSymbol('pdf417', raw, options), module, rowHeight, {
            format: 'PDF417',
            text: raw,
          });
          break;
        }
        case 'BO':
        case 'B0': {
          const mag = Math.max(1, num(p[1], 3));
          matrix(matrixSymbol('azteccode', raw), mag, mag, { format: 'Aztec', text: raw });
          break;
        }
        default:
          warnings.add(`Código de barras ^${cmd.name} não suportado`);
      }
    } catch (error) {
      warnings.add(
        `Não foi possível gerar ^${cmd.name} com os dados "${raw}": ${(error as Error).message}`,
      );
    }
  };

  for (const cmd of tokenize(input)) {
    const p = cmd.params.split(',');
    const key = cmd.name;

    if (cmd.prefix === '~') {
      if (key === 'DG') {
        const [name = '', total, perRow] = p;
        const totalBytes = num(total, 0);
        const bytesPerRow = num(perRow, 0);
        if (totalBytes && bytesPerRow) {
          const bytes = decodeGraphicData('A', p.slice(3).join(','), bytesPerRow, totalBytes);
          const rows = Math.ceil(totalBytes / bytesPerRow);
          graphics.set(normalizeGraphicName(name), {
            bytesPerRow,
            rows,
            pixels: bytesToPixels(bytes, bytesPerRow, rows),
          });
        }
      } else if (!IGNORED.has(key) && key !== 'CC' && key !== 'CT' && key !== 'CD') {
        warnings.add(`Comando ~${key} ignorado`);
      }
      continue;
    }

    if (key === 'XA') {
      startLabel();
      continue;
    }
    if (!inLabel) {
      if (key !== 'XZ' && !IGNORED.has(key))
        warnings.add(`Comando ^${key} fora de ^XA...^XZ ignorado`);
      continue;
    }

    switch (key) {
      case 'XZ':
        if (field.data !== null || field.barcode || field.graphic) finishField(cmd.start);
        labels.push(doc);
        inLabel = false;
        break;
      case 'FO':
      case 'FT':
        field.x = Math.round(num(p[0], 0));
        field.y = Math.round(num(p[1], 0));
        field.origin = key;
        field.source = {
          start: cmd.start,
          coords: paramCoords(cmd.params, cmd.paramsStart, ['x', 'y']),
        };
        break;
      case 'FS':
        finishField(cmd.paramsStart);
        break;
      case 'FD':
      case 'FV':
        field.data = cmd.params;
        field.dataCmd = cmd;
        break;
      case 'SN':
        field.data = p[0] ?? '';
        warnings.add('^SN (numeração serial) mostra apenas o valor inicial');
        break;
      case 'FH':
        field.hexIndicator = (cmd.params[0] ?? '_') || '_';
        break;
      case 'FR':
        field.reverse = true;
        break;
      case 'FB': {
        field.block = {
          width: num(p[0], 0),
          maxLines: Math.max(1, num(p[1], 1)),
          lineSpacing: num(p[2], 0),
          justify: ((p[3] ?? 'L').trim().toUpperCase() || 'L') as TextBlock['justify'],
          hangingIndent: num(p[4], 0),
        };
        break;
      }
      case 'TB': {
        const h = num(p[2], 0);
        const fh =
          currentFont().kind === 'scalable'
            ? (currentFont() as { height: number }).height
            : (currentFont() as { cellHeight: number }).cellHeight;
        field.rotation = rotationOf(p[0], field.rotation ?? defaultRotation);
        field.block = {
          width: num(p[1], 0),
          maxLines: Math.max(1, Math.floor(h / Math.max(1, fh))),
          lineSpacing: 0,
          justify: 'L',
          hangingIndent: 0,
        };
        break;
      }
      case 'A': {
        const name = cmd.params[0] ?? '0';
        const rest = cmd.params.slice(1).split(',');
        const orient = rest[0]?.trim();
        if (orient) field.rotation = rotationOf(orient, defaultRotation);
        const h = rest[1]?.trim() ? num(rest[1], 0) : defaultFont.h;
        const w = rest[2]?.trim() ? num(rest[2], 0) : rest[1]?.trim() ? undefined : defaultFont.w;
        field.font = fontSpec(name === '@' ? '0' : name, h || undefined, w || undefined);
        field.fontCmd = cmd;
        if (name === '@')
          warnings.add('Fontes carregadas (^A@) são desenhadas com a fonte escalável');
        break;
      }
      case 'CF': {
        const name = (p[0] ?? '').trim() || defaultFont.name;
        const h = num(p[1], 0);
        const w = num(p[2], 0);
        const isBitmap = Boolean(BITMAP_FONTS[name.toUpperCase()]);
        defaultFont = {
          name,
          h: h || (isBitmap ? BITMAP_FONTS[name.toUpperCase()]!.h : defaultFont.h),
          w: w || (h ? (isBitmap ? 0 : h) : defaultFont.w),
        };
        break;
      }
      case 'FW':
        defaultRotation = rotationOf(p[0], defaultRotation);
        break;
      case 'BY':
        by = {
          module: Math.max(1, num(p[0], by.module)),
          ratio: Math.min(3, Math.max(2, num(p[1], by.ratio))),
          height: num(p[2], by.height),
        };
        break;
      case 'LH':
        lh = { x: num(p[0], 0), y: num(p[1], 0) };
        break;
      case 'LT':
        lt = num(p[0], 0);
        break;
      case 'LS':
        ls = num(p[0], 0);
        break;
      case 'PW':
        doc.widthDots = Math.max(2, num(p[0], doc.widthDots));
        break;
      case 'LL':
        doc.heightDots = Math.max(1, num(p[0], doc.heightDots));
        break;
      case 'PO':
        doc.rotate180 = (p[0] ?? '').trim().toUpperCase() === 'I';
        break;
      case 'PQ':
        doc.copies = Math.max(1, num(p[0], 1));
        break;
      case 'LR':
        labelReverse = yes(p[0], false);
        break;
      case 'CI':
        ci = encodingForCI(num(p[0], 0));
        break;
      case 'FX':
        break;
      case 'GB':
      case 'GC':
      case 'GE':
      case 'GD':
      case 'GF':
      case 'XG':
      case 'IM':
        field.graphic = cmd;
        break;
      case 'DF':
      case 'XF':
      case 'FN':
        warnings.add(`Formatos armazenados (^${key}) ainda não são suportados`);
        break;
      default:
        if (key.startsWith('B') && key !== 'BY') {
          field.barcode = cmd;
        } else if (!IGNORED.has(key)) {
          warnings.add(`Comando ^${key} não suportado (ignorado)`);
        }
    }
  }

  if (inLabel) {
    warnings.add('Etiqueta sem ^XZ no final: mostrando assim mesmo');
    labels.push(doc);
  }
  return { labels, warnings: [...warnings] };
}

/** Qual parâmetro de cada código de barras é o tamanho que a prévia deixa trocar. */
const BARCODE_SIZE: Record<string, { index: number; key: string; label: string; max?: number }> = {
  BC: { index: 1, key: 'height', label: 'Altura das barras' },
  B3: { index: 2, key: 'height', label: 'Altura das barras' },
  B2: { index: 1, key: 'height', label: 'Altura das barras' },
  BE: { index: 1, key: 'height', label: 'Altura das barras' },
  B8: { index: 1, key: 'height', label: 'Altura das barras' },
  BU: { index: 1, key: 'height', label: 'Altura das barras' },
  B9: { index: 1, key: 'height', label: 'Altura das barras' },
  BA: { index: 1, key: 'height', label: 'Altura das barras' },
  BK: { index: 2, key: 'height', label: 'Altura das barras' },
  BQ: { index: 2, key: 'size', label: 'Ampliação (1 a 10)', max: 10 },
  BX: { index: 1, key: 'size', label: 'Tamanho do módulo' },
  B7: { index: 1, key: 'height', label: 'Altura de cada linha' },
  BO: { index: 1, key: 'size', label: 'Ampliação' },
  B0: { index: 1, key: 'size', label: 'Ampliação' },
};

/** Parâmetros de tamanho das formas, na ordem em que aparecem. */
const GRAPHIC_SIZES: Record<string, [string, string][]> = {
  GB: [
    ['width', 'Largura'],
    ['height', 'Altura'],
    ['thickness', 'Espessura'],
  ],
  GC: [
    ['diameter', 'Diâmetro'],
    ['thickness', 'Espessura'],
  ],
  GE: [
    ['width', 'Largura'],
    ['height', 'Altura'],
    ['thickness', 'Espessura'],
  ],
  GD: [
    ['width', 'Largura'],
    ['height', 'Altura'],
    ['thickness', 'Espessura'],
  ],
};

function normalizeGraphicName(name: string): string {
  let n = name.trim().toUpperCase();
  if (!/^[A-Z]:/.test(n)) n = `R:${n}`;
  if (!/\.[A-Z]{3}$/.test(n)) n = `${n}.GRF`;
  return n;
}

/** Interpreta os códigos de invocação do ZPL (>;, >:, >5, >8...) no Code 128 modo N. */
function parseZplCode128(raw: string): { tokens: Code128Token[]; text: string } {
  const tokens: Code128Token[] = [];
  let text = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (c === '>' && i + 1 < raw.length) {
      const n = raw[++i]!;
      switch (n) {
        case '9':
          tokens.push({ kind: 'start', subset: 'A' });
          continue;
        case ':':
          tokens.push({ kind: 'start', subset: 'B' });
          continue;
        case ';':
          tokens.push({ kind: 'start', subset: 'C' });
          continue;
        case '5':
          tokens.push({ kind: 'switch', subset: 'C' });
          continue;
        case '6':
          tokens.push({ kind: 'switch', subset: 'B' });
          continue;
        case '7':
          tokens.push({ kind: 'switch', subset: 'A' });
          continue;
        case '8':
          tokens.push({ kind: 'fnc', n: 1 });
          continue;
        case '2':
          tokens.push({ kind: 'fnc', n: 3 });
          continue;
        case '3':
          tokens.push({ kind: 'fnc', n: 2 });
          continue;
        case '4':
          tokens.push({ kind: 'shift' });
          continue;
        case '<':
          tokens.push({ kind: 'char', code: 62 });
          text += '>';
          continue;
        case '0':
          tokens.push({ kind: 'char', code: 30 });
          continue;
        case '=':
          tokens.push({ kind: 'char', code: 126 });
          text += '~';
          continue;
        default:
          tokens.push({ kind: 'char', code: 62 });
          text += '>';
          i--;
          continue;
      }
    }
    tokens.push({ kind: 'char', code: c.charCodeAt(0) });
    text += c;
  }
  return { tokens, text };
}
