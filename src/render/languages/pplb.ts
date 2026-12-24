/**
 * PPLB (Argox) / EPL2 (Eltron/Zebra). As duas linguagens têm os mesmos comandos básicos:
 * N, q, Q, A, B, b, LO, LE, LW, LS, X, GW, P...
 * Coordenadas em dots, origem no canto superior esquerdo.
 */
import {
  autoCode128Tokens,
  code128Widths,
  code39CheckDigit,
  code39Widths,
  encodeCode128Tokens,
  interleaved2of5Widths,
  mod10CheckDigit,
  type Code128Token,
} from '../barcode/linear.js';
import { EAN_SCAN, GUARD_BARS, linearSymbol, matrixSymbol } from '../barcode/symbols.js';
import { decodeLatin1String, type Encoding } from '../encoding.js';
import type {
  FontSpec,
  LabelDoc,
  LabelItem,
  ParseOptions,
  ParseResult,
  Rotation,
  ScanExpectation,
} from '../model.js';
import { paramCoords, paramField, paramSpans } from '../source.js';

/** Fontes residentes: largura e altura da célula em dots (com espaçamento). */
const FONTS_203: Record<string, { w: number; h: number }> = {
  '1': { w: 10, h: 12 },
  '2': { w: 12, h: 16 },
  '3': { w: 14, h: 20 },
  '4': { w: 16, h: 24 },
  '5': { w: 36, h: 48 },
};
const FONTS_300: Record<string, { w: number; h: number }> = {
  '1': { w: 14, h: 20 },
  '2': { w: 18, h: 28 },
  '3': { w: 22, h: 36 },
  '4': { w: 26, h: 44 },
  '5': { w: 50, h: 80 },
};

const IGNORED = new Set([
  'S',
  'D',
  'O',
  'JF',
  'JB',
  'JC',
  'ZT',
  'ZB',
  'U',
  'UN',
  'UP',
  'UE',
  'UF',
  'UG',
  'UI',
  'UM',
  'US',
  'UA',
  'UB',
  'Y',
  'oH',
  'oR',
  'oW',
  'OD',
  'OC',
  'OE',
  'OF',
  'OP',
  'TS',
  'TT',
  'TD',
  'W',
  'H',
  'xa',
  'EI',
  'EK',
  'ES',
  'GI',
  'GK',
  'GM',
  'GG',
  'f',
  'r',
  'MA',
]);

/** Quais parâmetros de cada comando são a posição (x, y) do item. */
const POSITION_PARAMS: Record<string, ('x' | 'y' | null)[]> = {
  A: ['x', 'y'],
  B: ['x', 'y'],
  b: ['x', 'y'],
  LO: ['x', 'y'],
  LE: ['x', 'y'],
  LW: ['x', 'y'],
  LS: ['x', 'y', null, 'x', 'y'],
  X: ['x', 'y', null, 'x', 'y'],
};

/** Parâmetros de tamanho que a prévia deixa trocar: índice, chave, nome, máximo. */
const SIZE_PARAMS: Record<string, [number, string, string, number][]> = {
  A: [
    [3, 'font', 'Fonte (1 a 5)', 5],
    [4, 'width', 'Largura (vezes)', 6],
    [5, 'height', 'Altura (vezes)', 9],
  ],
  B: [
    [6, 'height', 'Altura das barras', 9999],
    [4, 'narrow', 'Barra estreita', 10],
  ],
  LO: [
    [2, 'width', 'Largura', 9999],
    [3, 'height', 'Altura', 9999],
  ],
  LE: [
    [2, 'width', 'Largura', 9999],
    [3, 'height', 'Altura', 9999],
  ],
  LW: [
    [2, 'width', 'Largura', 9999],
    [3, 'height', 'Altura', 9999],
  ],
  X: [[2, 'thickness', 'Espessura', 9999]],
  LS: [[2, 'thickness', 'Espessura', 9999]],
};

/** Separa parâmetros por vírgula, respeitando aspas e escapes \" e \\. */
export function splitParams(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '\\' && (s[i + 1] === '"' || s[i + 1] === '\\')) {
        cur += s[++i];
      } else if (c === '"') {
        quoted = false;
      } else {
        cur += c;
      }
      continue;
    }
    if (c === '"') {
      quoted = true;
      cur += '\u0000'; // marca de campo entre aspas
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((p) => p.trim());
}

const isQuoted = (p: string | undefined) => p !== undefined && p.startsWith('\u0000');
const unquote = (p: string | undefined) => (p ?? '').replace(/^\u0000/, '');
const num = (v: string | undefined, fallback: number) => {
  const n = Number((v ?? '').trim());
  return v === undefined || v.trim() === '' || !Number.isFinite(n) ? fallback : n;
};
const rot = (v: string | undefined): Rotation => ([0, 90, 180, 270] as const)[num(v, 0)] ?? 0;

function encodingFor(code: string | undefined): Encoding {
  switch ((code ?? '').trim().toUpperCase()) {
    case '1':
      return 'cp850';
    case 'A':
      return 'cp1252';
    default:
      return 'cp437';
  }
}

export function parsePplb(input: string, opts: ParseOptions): ParseResult {
  const warnings = new Set<string>();
  const labels: LabelDoc[] = [];
  const fonts = opts.dpi >= 300 ? FONTS_300 : FONTS_203;
  let width = opts.widthDots;
  let height = opts.heightDots;
  let ref = { x: 0, y: 0 };
  let encoding: Encoding = 'cp437';
  let items: LabelItem[] = [];
  let dirty = false;

  const fixedFont = (id: string, hm: number, vm: number): FontSpec => {
    const f = fonts[id];
    if (!f) {
      warnings.add(`Fonte "${id}" não é residente: usando a fonte escalável`);
      const h = 24 * vm;
      return { kind: 'scalable', height: h, width: h * (hm / vm) };
    }
    return {
      kind: 'fixed',
      cellWidth: f.w * hm,
      cellHeight: f.h * vm,
      glyphWidth: Math.max(1, (f.w - 2) * hm),
      glyphHeight: f.h * vm,
    };
  };

  const text = (p: string | undefined) => decodeLatin1String(unquote(p), encoding);

  // Trabalhamos linha a linha, mas o GW traz dados binários que podem conter quebras de linha.
  let i = 0;
  while (i < input.length) {
    let end = input.indexOf('\n', i);
    if (end < 0) end = input.length;
    let line = input.slice(i, end).replace(/\r$/, '');
    let next = end + 1;

    if (/^GW\d/.test(line)) {
      const m = /^GW(\d+),(\d+),(\d+),(\d+),/.exec(input.slice(i));
      if (m) {
        const [header, xs, ys, bs, hs] = m;
        const bytesPerRow = Number(bs);
        const rows = Number(hs);
        const start = i + header.length;
        const data = Buffer.from(input.slice(start, start + bytesPerRow * rows), 'latin1');
        const pixels = new Uint8Array(bytesPerRow * 8 * rows);
        for (let k = 0; k < bytesPerRow * rows; k++) {
          const byte = data[k] ?? 0xff;
          for (let bit = 0; bit < 8; bit++) {
            // No EPL/PPLB, bit 0 = ponto impresso (preto).
            if (!(byte & (0x80 >> bit))) pixels[k * 8 + bit] = 1;
          }
        }
        items.push({
          kind: 'bitmap',
          source: {
            start: i,
            end: i + header.length,
            coords: paramCoords(header.slice(2), i + 2, ['x', 'y']),
          },
          x: Number(xs) + ref.x,
          y: Number(ys) + ref.y,
          width: bytesPerRow * 8,
          height: rows,
          pixels,
          scaleX: 1,
          scaleY: 1,
          reverse: false,
        });
        dirty = true;
        next = start + bytesPerRow * rows;
        if (input[next] === '\r') next++;
        if (input[next] === '\n') next++;
        i = next;
        continue;
      }
    }
    const at = i + line.length - line.trimStart().length;
    i = next;
    line = line.trimStart();
    if (!line || line.startsWith(';')) continue;

    const cmd =
      /^(LO|LE|LW|LS|GW|GG|GK|GI|GM|JF|JB|JC|ZT|ZB|FK|FS|FE|FI|FR|EI|EK|ES|OD|OC|OE|OF|OP|TS|TT|TD|UN|UP|UE|UF|UG|UI|UM|US|UA|UB|oH|oR|oW|xa|[A-Za-z])/.exec(
        line,
      )?.[1] ?? '';
    const p = splitParams(line.slice(cmd.length));
    const first = items.length;

    switch (cmd) {
      case 'N':
        items = [];
        dirty = false;
        break;
      case 'q':
        width = Math.max(1, num(p[0], width));
        break;
      case 'Q':
        if (p[0] && /^\d+$/.test(p[0])) height = Math.max(1, num(p[0], height));
        break;
      case 'R':
        ref = { x: num(p[0], 0), y: num(p[1], 0) };
        break;
      case 'I':
        encoding = encodingFor(p[1]);
        break;
      case 'A': {
        const [x, y, r, font = '1', hm, vm, rev] = p;
        const data = p[7];
        if (!isQuoted(data)) {
          warnings.add('Texto com variável/contador (V, C, TT, TD) mostrado literalmente');
        }
        items.push({
          kind: 'text',
          x: num(x, 0) + ref.x,
          y: num(y, 0) + ref.y,
          anchor: { kind: 'local', x: 0, y: 0 },
          rotation: rot(r),
          font: fixedFont(font, Math.max(1, num(hm, 1)), Math.max(1, num(vm, 1))),
          text: text(data),
          reverse: (rev ?? 'N').toUpperCase() === 'R',
          invertBox: (rev ?? 'N').toUpperCase() === 'R',
        });
        dirty = true;
        break;
      }
      case 'B':
        addBarcode(p);
        dirty = true;
        break;
      case 'b':
        add2D(p);
        dirty = true;
        break;
      case 'LO':
      case 'LE':
      case 'LW':
        items.push({
          kind: 'box',
          x: num(p[0], 0) + ref.x,
          y: num(p[1], 0) + ref.y,
          width: num(p[2], 1),
          height: num(p[3], 1),
          thickness: Math.min(num(p[2], 1), num(p[3], 1)),
          color: cmd === 'LW' ? 'W' : 'B',
          rounding: 0,
          reverse: cmd === 'LE',
        });
        dirty = true;
        break;
      case 'LS':
        items.push({
          kind: 'line',
          x1: num(p[0], 0) + ref.x,
          y1: num(p[1], 0) + ref.y,
          thickness: num(p[2], 1),
          x2: num(p[3], 0) + ref.x,
          y2: num(p[4], 0) + ref.y,
          color: 'B',
          reverse: false,
        });
        dirty = true;
        break;
      case 'X': {
        const x1 = num(p[0], 0);
        const y1 = num(p[1], 0);
        const t = num(p[2], 1);
        items.push({
          kind: 'box',
          x: x1 + ref.x,
          y: y1 + ref.y,
          width: num(p[3], x1) - x1,
          height: num(p[4], y1) - y1,
          thickness: t,
          color: 'B',
          rounding: 0,
          reverse: false,
        });
        dirty = true;
        break;
      }
      case 'P': {
        const copies = Math.max(1, num(p[0], 1));
        labels.push({
          widthDots: width,
          heightDots: height,
          dpi: opts.dpi,
          copies: copies * Math.max(1, num(p[1], 1)),
          rotate180: false,
          items: [...items],
        });
        dirty = false;
        break;
      }
      case 'FK':
      case 'FS':
      case 'FE':
      case 'FI':
      case 'FR':
      case 'V':
      case 'C':
        warnings.add(`Formulários/variáveis (${cmd}) ainda não são suportados`);
        break;
      default:
        if (!IGNORED.has(cmd))
          warnings.add(`Comando ${cmd || line.slice(0, 4)} não suportado (ignorado)`);
    }

    // Guarda onde estão os números de posição, para a prévia poder mover o item.
    const axes = POSITION_PARAMS[cmd];
    if (axes && items.length > first) {
      const spans = paramSpans(line.slice(cmd.length), at + cmd.length, true);
      const fields = (SIZE_PARAMS[cmd] ?? [])
        .map(([index, key, label, max]) =>
          paramField(spans, index, { key, label, type: 'number', min: 1, max }),
        )
        .filter((f) => f !== null);
      const data =
        cmd === 'A'
          ? spans[7]
          : cmd === 'B'
            ? spans[8]
            : cmd === 'b'
              ? spans.find((sp, k) => k > 2 && sp.quoted)
              : undefined;
      if (data?.quoted) {
        fields.unshift({
          key: 'text',
          label: cmd === 'A' ? 'Texto' : 'Conteúdo',
          start: data.start,
          end: data.end,
          type: 'text',
          escape: 'epl',
        });
      }
      const source = {
        start: at,
        end: at + line.trimEnd().length,
        coords: paramCoords(line.slice(cmd.length), at + cmd.length, axes),
        fields,
      };
      for (const item of items.slice(first)) item.source = source;
    }
  }

  if (dirty) {
    warnings.add('Faltou o comando P no final: mostrando a etiqueta assim mesmo');
    labels.push({
      widthDots: width,
      heightDots: height,
      dpi: opts.dpi,
      copies: 1,
      rotate180: false,
      items,
    });
  }
  return { labels, warnings: [...warnings] };

  function addBarcode(p: string[]) {
    const [xs, ys, r, typeRaw = '1', ns, ws, hs, hr] = p;
    const type = typeRaw.toUpperCase();
    const data = text(p[8]);
    const x = num(xs, 0) + ref.x;
    const y = num(ys, 0) + ref.y;
    const narrow = Math.max(1, num(ns, 2));
    const wide = Math.max(narrow, num(ws, narrow * 2));
    const height = Math.max(1, num(hs, 50));
    const showHri = (hr ?? 'N').toUpperCase() === 'B';
    const hriFont = fixedFont('2', 1, 1);
    const push = (widths: number[], hriText: string, scan: ScanExpectation, guards?: number[]) =>
      items.push({
        kind: 'linear',
        x,
        y,
        anchor: { kind: 'local', x: 0, y: 0 },
        rotation: rot(r),
        widths,
        height,
        hri: showHri ? { text: hriText, above: false, font: hriFont, gap: 2 } : undefined,
        guardBars: guards ? { indices: guards, extra: 5 * narrow } : undefined,
        reverse: false,
        scan,
      });
    const scaled = (w: number[]) => w.map((v) => v * narrow);
    try {
      if (type.startsWith('1') || type === '0') {
        let tokens: Code128Token[];
        if (type === '1A' || type === '1B' || type === '1C') {
          tokens = [{ kind: 'start', subset: type[1] as 'A' | 'B' | 'C' }];
          for (const c of data) tokens.push({ kind: 'char', code: c.charCodeAt(0) });
        } else if (type === '1E' || type === '0') {
          tokens = [
            { kind: 'start', subset: 'C' },
            { kind: 'fnc', n: 1 },
            ...autoCode128Tokens(data).filter((t) => t.kind !== 'start'),
          ];
        } else {
          tokens = autoCode128Tokens(data);
        }
        push(scaled(code128Widths(encodeCode128Tokens(tokens).codewords)), data, {
          format: 'Code128',
          text: data,
        });
      } else if (type === '3' || type === '3C') {
        const full = type === '3C' ? data + code39CheckDigit(data.toUpperCase()) : data;
        push(code39Widths(full, narrow, wide), full, { format: 'Code39', text: data });
      } else if (type === '9') {
        // O Code 93 sempre leva os dois caracteres de verificação; sem eles o leitor não lê.
        push(scaled(linearSymbol('code93', data, { includecheck: true })), data, {
          format: 'Code93',
          text: data,
        });
      } else if (type === '2' || type === '2C' || type === '2D') {
        const digits = type === '2' ? data : data + mod10CheckDigit(data);
        push(interleaved2of5Widths(digits, narrow, wide), digits, {
          format: 'ITF',
          text: data.length % 2 === (type === '2' ? 1 : 0) ? `0${data}` : data,
        });
      } else if (type === 'K') {
        const w = linearSymbol('rationalizedCodabar', data).map((v) => (v > 1 ? wide : narrow));
        push(w, data, { format: 'Codabar', text: data });
      } else if (
        type.startsWith('E3') ||
        type.startsWith('E8') ||
        type.startsWith('UA') ||
        type.startsWith('UE')
      ) {
        const bcid = type.startsWith('E3')
          ? 'ean13'
          : type.startsWith('E8')
            ? 'ean8'
            : type.startsWith('UA')
              ? 'upca'
              : 'upce';
        const len = { ean13: 12, ean8: 7, upca: 11, upce: 7 }[bcid]!;
        const body = data.replace(/\D/g, '').slice(0, len).padStart(len, '0');
        push(
          scaled(linearSymbol(bcid, body)),
          body + mod10CheckDigit(body),
          { format: EAN_SCAN[bcid]!, text: body },
          GUARD_BARS[bcid],
        );
        if (type.length > 2 && type[2] !== '0')
          warnings.add('Adicionais (add-on) de EAN/UPC não são desenhados');
      } else {
        warnings.add(`Tipo de código de barras "${typeRaw}" não suportado`);
      }
    } catch (error) {
      warnings.add(
        `Não foi possível gerar o código "${typeRaw}" com "${data}": ${(error as Error).message}`,
      );
    }
  }

  function add2D(p: string[]) {
    const [xs, ys, type = 'Q'] = p;
    const x = num(xs, 0) + ref.x;
    const y = num(ys, 0) + ref.y;
    const dataParam = p.find((v, idx) => idx > 2 && isQuoted(v));
    const data = text(dataParam);
    const opt = (prefix: string) =>
      p
        .slice(3)
        .find((v) => !isQuoted(v) && v.startsWith(prefix))
        ?.slice(prefix.length);
    try {
      const t = type.toUpperCase();
      if (t === 'Q') {
        const size = Math.max(1, num(opt('s'), 3));
        const eclevel = (opt('e') ?? 'M').toUpperCase();
        const scan: ScanExpectation = { format: 'QRCode', text: data };
        const symbol = matrixSymbol('qrcode', data, {
          eclevel: 'LMQH'.includes(eclevel) ? eclevel : 'M',
        });
        items.push({
          kind: 'matrix',
          x,
          y,
          anchor: { kind: 'topLeft' },
          rotation: 0,
          ...symbol,
          moduleWidth: size,
          moduleHeight: size,
          reverse: false,
          scan,
        });
      } else if (t === 'D') {
        const size = Math.max(1, num(opt('h'), 4));
        const symbol = matrixSymbol('datamatrix', data);
        const scan: ScanExpectation = { format: 'DataMatrix', text: data };
        items.push({
          kind: 'matrix',
          x,
          y,
          anchor: { kind: 'topLeft' },
          rotation: 0,
          ...symbol,
          moduleWidth: size,
          moduleHeight: size,
          reverse: false,
          scan,
        });
      } else if (t === 'P') {
        const symbol = matrixSymbol('pdf417', data, { rowmult: 1 });
        const scan: ScanExpectation = { format: 'PDF417', text: data };
        const mw = Math.max(1, num(opt('x'), 2));
        const mh = Math.max(1, num(opt('y'), mw * 3));
        items.push({
          kind: 'matrix',
          x,
          y,
          anchor: { kind: 'topLeft' },
          rotation: 0,
          ...symbol,
          moduleWidth: mw,
          moduleHeight: mh,
          reverse: false,
          scan,
        });
      } else if (t === 'A') {
        const size = Math.max(1, num(opt('s'), 4));
        const symbol = matrixSymbol('azteccode', data);
        const scan: ScanExpectation = { format: 'Aztec', text: data };
        items.push({
          kind: 'matrix',
          x,
          y,
          anchor: { kind: 'topLeft' },
          rotation: 0,
          ...symbol,
          moduleWidth: size,
          moduleHeight: size,
          reverse: false,
          scan,
        });
      } else {
        warnings.add(`Código 2D "${type}" não suportado`);
      }
    } catch (error) {
      warnings.add(`Não foi possível gerar o código 2D "${type}": ${(error as Error).message}`);
    }
  }
}
