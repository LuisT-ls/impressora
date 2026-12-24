/**
 * PPLA (Argox), linguagem compatível com o DPL da Datamax.
 *
 * Estrutura:
 *   <STX>L            entra no modo de formatação
 *   D11               tamanho do ponto (largura e altura)
 *   1911A1000100010Texto   registro: rotação, fonte, mult. horizontal, mult. vertical,
 *                     tamanho (3), linha (4), coluna (4), dados
 *   E                 fim: imprime
 *
 * Linha/coluna em centésimos de polegada (padrão) ou décimos de mm (após "m").
 * A origem é o canto INFERIOR esquerdo da etiqueta: a linha cresce para cima.
 *
 * Os valores marcados como CALIBRAR devem ser conferidos com impressões reais na Argox.
 */
import {
  autoCode128Tokens,
  code128Widths,
  code39Widths,
  encodeCode128Tokens,
  interleaved2of5Widths,
  mod10CheckDigit,
} from '../barcode/linear.js';
import { EAN_SCAN, GUARD_BARS, linearSymbol, matrixSymbol } from '../barcode/symbols.js';
import { decodeLatin1String } from '../encoding.js';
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
} from '../model.js';

const STX = '\u0002';
const SOH = '\u0001';

/** CALIBRAR: fontes residentes 0-8 em dots a 203 dpi (altura x largura da célula). */
export const PPLA_FONTS_203: Record<string, { h: number; w: number }> = {
  '0': { h: 7, w: 6 },
  '1': { h: 13, w: 9 },
  '2': { h: 18, w: 12 },
  '3': { h: 27, w: 16 },
  '4': { h: 36, w: 20 },
  '5': { h: 52, w: 34 },
  '6': { h: 64, w: 36 },
  '7': { h: 27, w: 17 },
  '8': { h: 27, w: 17 },
};

/** Multiplicadores: 1-9 e A-O (10 a 24). */
function multiplier(c: string | undefined): number {
  if (!c) return 1;
  if (/[1-9]/.test(c)) return Number(c);
  const code = c.toUpperCase().charCodeAt(0);
  if (code >= 65 && code <= 79) return code - 55;
  return 1;
}

/**
 * Fonte 9 (ASD smooth): o campo de 3 caracteres é um CÓDIGO de tamanho, não pontos.
 * "000" a "010" seguem a tabela do manual de programação PPLA da Argox
 * (https://a-one.uz/pdf/PPLA_Programmer_manual_MercurySeries.pdf, seção "Text");
 * "Ann" é o tamanho direto em pontos (ex.: "A08" = 8 pt), como no DPL da Datamax.
 * Outro valor é o número de uma fonte carregada na impressora (soft font): devolve null.
 */
const SMOOTH_FONT_POINTS = [5, 6, 8, 10, 12, 14, 18, 24, 30, 36, 48];

function smoothFontPoints(code: string): number | null {
  const direct = /^[Aa](\d\d)$/.exec(code);
  if (direct) return Number(direct[1]) || null;
  if (/^\d{3}$/.test(code)) return SMOOTH_FONT_POINTS[Number(code)] ?? null;
  return null;
}

/** Rotação do PPLA: 1 = 0°, 2 = 90° (anti-horário), 3 = 180°, 4 = 270°. */
function rotation(c: string): Rotation {
  // No canvas o ângulo positivo é horário; 90° anti-horário = 270° horário.
  return ({ '1': 0, '2': 270, '3': 180, '4': 90 } as const)[c as '1'] ?? 0;
}

export function parsePpla(input: string, opts: ParseOptions): ParseResult {
  const warnings = new Set<string>();
  const labels: LabelDoc[] = [];
  const scale = opts.dpi / 203;
  let metric = false;
  let heightDots = opts.heightDots;
  const widthDots = opts.widthDots;

  let inFormat = false;
  let items: LabelItem[] = [];
  let dot = { w: 1, h: 1 };
  let copies = 1;
  let offset = { row: 0, col: 0 };

  const toDots = (v: number) => (metric ? (v / 10 / 25.4) * opts.dpi : (v / 100) * opts.dpi);

  // Separa por linhas (CR, LF ou CRLF), mantendo comandos <STX> que podem vir colados.
  // Guarda onde cada linha começa no texto, para a prévia achar os números de posição.
  const lineBreak = /\r\n|\r|\n/g;
  let lineStart = 0;
  while (lineStart <= input.length) {
    const brk = lineBreak.exec(input);
    const rawLine = input.slice(lineStart, brk ? brk.index : input.length);
    let at = lineStart;
    lineStart = brk ? brk.index + brk[0].length : input.length + 1;
    let line = rawLine;
    // Comandos de sistema <STX>x podem aparecer vários na mesma linha.
    while (line.startsWith(STX) || line.startsWith(SOH)) {
      const isSoh = line.startsWith(SOH);
      const c = line[1] ?? '';
      const nextCtl = line.slice(2).search(/[\u0001\u0002]/);
      const rest = nextCtl >= 0 ? line.slice(2, 2 + nextCtl) : line.slice(2);
      const restAt = at + 2;
      line = nextCtl >= 0 ? line.slice(2 + nextCtl) : '';
      at = nextCtl >= 0 ? at + 2 + nextCtl : at;
      if (isSoh) continue;
      switch (c) {
        case 'L':
          inFormat = true;
          items = [];
          dot = { w: 1, h: 1 };
          copies = 1;
          offset = { row: 0, col: 0 };
          line = rest; // o resto da linha pode já ser um comando de formatação
          at = restAt;
          break;
        case 'm':
          metric = true;
          break;
        case 'n':
          metric = false;
          break;
        case 'c': {
          const v = Number(rest.slice(0, 4));
          if (v > 0) heightDots = Math.round(toDots(v));
          break;
        }
        case 'M': {
          // Comprimento máximo da etiqueta: não muda o tamanho mostrado.
          break;
        }
        case 'I':
          warnings.add('Imagens carregadas por <STX>I ainda não são suportadas');
          line = '';
          break;
        default:
          // KI, O, f, e, V, S, F, d... são de configuração da impressora.
          break;
      }
    }
    if (!inFormat) continue;
    at += line.length - line.trimStart().length;
    line = line.trimStart();
    if (!line) continue;

    // Registro de campo: começa com dígito de rotação 1-4 seguido do tipo.
    const rec = /^([1-4])([0-9A-Za-z])([0-9A-Oa-o])([0-9A-Oa-o])(.{3})(\d{4})(\d{4})(.*)$/s.exec(
      line,
    );
    if (rec) {
      const [, rot, id, c, d, eee, rowS, colS, data] = rec as unknown as string[];
      const first = items.length;
      addField(
        rot!,
        id!,
        c!,
        d!,
        eee!,
        Number(rowS) + offset.row,
        Number(colS) + offset.col,
        data ?? '',
      );
      // Linha (4 dígitos, cresce para cima) na posição 7 e coluna na 11.
      const perUnit = toDots(1);
      const kind = items[first]?.kind;
      const fields: FieldRef[] = [];
      const lineEnd = at + line.trimEnd().length;
      if (kind === 'text') {
        fields.push(
          { key: 'text', label: 'Texto', start: at + 15, end: lineEnd, type: 'text' },
          {
            key: 'width',
            label: 'Largura (vezes)',
            start: at + 2,
            end: at + 3,
            type: 'multiplier',
          },
          {
            key: 'height',
            label: 'Altura (vezes)',
            start: at + 3,
            end: at + 4,
            type: 'multiplier',
          },
        );
      } else if (kind === 'linear' || kind === 'matrix') {
        fields.push({ key: 'text', label: 'Conteúdo', start: at + 15, end: lineEnd, type: 'text' });
        if (kind === 'linear') {
          fields.push({
            key: 'height',
            label: metric ? 'Altura das barras (0,1 mm)' : 'Altura das barras (0,01 pol.)',
            start: at + 4,
            end: at + 7,
            type: 'number',
            min: 1,
            max: 999,
            digits: 3,
          });
        }
      }
      const source = {
        fields,
        start: at,
        end: at + line.trimEnd().length,
        coords: [
          {
            axis: 'y',
            start: at + 7,
            end: at + 11,
            value: Number(rowS),
            dotsPerUnit: -perUnit,
            digits: 4,
          },
          {
            axis: 'x',
            start: at + 11,
            end: at + 15,
            value: Number(colS),
            dotsPerUnit: perUnit,
            digits: 4,
          },
        ] satisfies CoordRef[],
      };
      for (const item of items.slice(first)) item.source = source;
      continue;
    }

    const cmd = line[0];
    const arg = line.slice(1);
    switch (cmd) {
      case 'D':
        dot = { w: Math.max(1, Number(arg[0]) || 1), h: Math.max(1, Number(arg[1]) || 1) };
        break;
      case 'Q':
        copies = Math.max(1, Number(arg) || 1);
        break;
      case 'm':
        metric = true;
        break;
      case 'n':
        metric = false;
        break;
      case 'R':
        offset.row = Number(arg) || 0;
        break;
      case 'C':
        offset.col = Number(arg) || 0;
        break;
      case 'E':
        labels.push({
          widthDots,
          heightDots,
          dpi: opts.dpi,
          copies,
          rotate180: false,
          items,
        });
        inFormat = false;
        items = [];
        break;
      case 'H':
      case 'P':
      case 'S':
      case 'A':
      case 'z':
      case 'M':
      case 'T':
      case 'U':
      case 'y':
      case ':':
        break;
      case '+':
      case '-':
      case '^':
        warnings.add('Campos incrementais (+, -, ^) mostram apenas o primeiro valor');
        break;
      default:
        warnings.add(`Linha de formatação não reconhecida: "${line.slice(0, 20)}"`);
    }
  }

  if (inFormat && items.length) {
    warnings.add('Faltou o comando E no final: mostrando a etiqueta assim mesmo');
    labels.push({ widthDots, heightDots, dpi: opts.dpi, copies, rotate180: false, items });
  }
  return { labels, warnings: [...warnings] };

  function addField(
    rot: string,
    id: string,
    c: string,
    d: string,
    eee: string,
    row: number,
    col: number,
    rawData: string,
  ) {
    const r = rotation(rot);
    const x = toDots(col);
    // Origem embaixo: converte para coordenada de tela (de cima para baixo).
    const yBottom = heightDots - toDots(row);
    // O ponto (coluna, linha) é o canto inferior esquerdo do campo, no sentido do campo.
    const bottomLeft = (h: number): Anchor => ({ kind: 'local', x: 0, y: h });
    const data = decodeLatin1String(rawData, 'cp850');

    if (id === 'X') {
      addGraphic(rawData, x, yBottom);
      return;
    }
    if (id === 'Y') {
      warnings.add('Imagens (campo Y) ainda não são suportadas');
      return;
    }
    if (/[0-9]/.test(id)) {
      const hm = multiplier(c) * dot.w;
      const vm = multiplier(d) * dot.h;
      let font: FontSpec;
      if (id === '9') {
        const pt = smoothFontPoints(eee);
        if (pt === null) {
          warnings.add(
            `Fonte 9 com tamanho "${eee}": seria uma fonte carregada na impressora (soft font), que não temos; mostrada em 10 pt`,
          );
        }
        const h = Math.round(((pt ?? 10) / 72) * opts.dpi);
        font = { kind: 'scalable', height: h * multiplier(d), width: h * multiplier(c) };
      } else {
        const f = PPLA_FONTS_203[id]!;
        const fh = Math.round(f.h * scale);
        const fw = Math.round(f.w * scale);
        font = {
          kind: 'fixed',
          cellWidth: fw * hm,
          cellHeight: fh * vm,
          glyphWidth: Math.max(1, (fw - 1) * hm),
          glyphHeight: fh * vm,
        };
      }
      const h = font.kind === 'scalable' ? font.height : font.cellHeight;
      items.push({
        kind: 'text',
        x,
        y: yBottom,
        anchor: bottomLeft(h),
        rotation: r,
        font,
        text: data,
        reverse: false,
      });
      return;
    }

    // Códigos de barras: maiúscula = com texto legível, minúscula = sem.
    const showHri = id === id.toUpperCase();
    const wide = Math.max(1, multiplier(c));
    const narrow = Math.max(1, multiplier(d));
    const barHeight = Math.max(1, Math.round(toDots(Number(eee) || 50)));
    const hriFont: FontSpec = {
      kind: 'fixed',
      cellWidth: 12,
      cellHeight: 18,
      glyphWidth: 10,
      glyphHeight: 18,
    };
    const pushLinear = (
      widths: number[],
      text: string,
      scan: ScanExpectation,
      guards?: number[],
    ) => {
      const hriH = showHri ? 18 + 2 : 0;
      items.push({
        kind: 'linear',
        x,
        y: yBottom,
        anchor: { kind: 'local', x: 0, y: barHeight + hriH },
        rotation: r,
        widths,
        height: barHeight,
        hri: showHri ? { text, above: false, font: hriFont, gap: 2 } : undefined,
        guardBars: guards ? { indices: guards, extra: 5 * narrow } : undefined,
        reverse: false,
        scan,
      });
    };
    const scaled = (w: number[]) => w.map((v) => v * narrow);
    try {
      switch (id.toUpperCase()) {
        case 'A':
          pushLinear(code39Widths(data, narrow, wide), `*${data}*`, {
            format: 'Code39',
            text: data,
          });
          break;
        case 'E': {
          // Code 128: subconjunto automático (CALIBRAR com leitura real).
          const tokens = autoCode128Tokens(data);
          pushLinear(scaled(code128Widths(encodeCode128Tokens(tokens).codewords)), data, {
            format: 'Code128',
            text: data,
          });
          break;
        }
        case 'Q': {
          const tokens = [
            { kind: 'start', subset: 'C' } as const,
            { kind: 'fnc', n: 1 } as const,
            ...autoCode128Tokens(data).filter((t) => t.kind !== 'start'),
          ];
          pushLinear(scaled(code128Widths(encodeCode128Tokens(tokens).codewords)), data, {
            format: 'Code128',
            text: data,
          });
          break;
        }
        case 'D':
        case 'J': {
          const digits = id.toUpperCase() === 'J' ? data + mod10CheckDigit(data) : data;
          const padded = digits.length % 2 ? `0${digits}` : digits;
          pushLinear(interleaved2of5Widths(digits, narrow, wide), digits, {
            format: 'ITF',
            text: digits === data ? padded : padded.slice(0, -1),
          });
          break;
        }
        case 'F':
        case 'G':
        case 'B':
        case 'C': {
          const bcid = { F: 'ean13', G: 'ean8', B: 'upca', C: 'upce' }[id.toUpperCase() as 'F']!;
          const len = { ean13: 12, ean8: 7, upca: 11, upce: 7 }[bcid]!;
          const body = data.replace(/\D/g, '').slice(0, len).padStart(len, '0');
          pushLinear(
            scaled(linearSymbol(bcid, body)),
            body + mod10CheckDigit(body),
            { format: EAN_SCAN[bcid]!, text: body },
            GUARD_BARS[bcid],
          );
          break;
        }
        case 'O':
          // O Code 93 sempre leva os dois caracteres de verificação; sem eles o leitor não lê.
          pushLinear(scaled(linearSymbol('code93', data, { includecheck: true })), data, {
            format: 'Code93',
            text: data,
          });
          break;
        case 'I':
          pushLinear(
            linearSymbol('rationalizedCodabar', data).map((v) => (v > 1 ? wide : narrow)),
            data,
            { format: 'Codabar', text: data },
          );
          break;
        case 'W': {
          // 2D: W1D = QR Code, W1c = DataMatrix (CALIBRAR).
          const sub = rawData.slice(0, 2);
          const payload = decodeLatin1String(rawData.slice(2), 'cp850');
          const size = Math.max(1, multiplier(c));
          let symbol;
          let scan: ScanExpectation;
          if (sub === '1D') {
            const m = /^([HQML])([AM]),?(.*)$/s.exec(payload);
            const text = m ? m[3]! : payload;
            symbol = matrixSymbol('qrcode', text, { eclevel: m ? m[1]! : 'M' });
            scan = { format: 'QRCode', text };
          } else if (sub === '1c' || sub === '1C') {
            symbol = matrixSymbol('datamatrix', payload);
            scan = { format: 'DataMatrix', text: payload };
          } else {
            warnings.add(`Código 2D W${sub} não suportado`);
            break;
          }
          const h = symbol.rows * size;
          items.push({
            kind: 'matrix',
            x,
            y: yBottom,
            anchor: { kind: 'local', x: 0, y: h },
            rotation: r,
            ...symbol,
            moduleWidth: size,
            moduleHeight: size,
            reverse: false,
            scan,
          });
          break;
        }
        case 'Z': {
          const symbol = matrixSymbol('pdf417', data, { rowmult: 1 });
          const mh = Math.max(1, narrow * 3);
          items.push({
            kind: 'matrix',
            x,
            y: yBottom,
            anchor: { kind: 'local', x: 0, y: symbol.rows * mh },
            rotation: r,
            ...symbol,
            moduleWidth: narrow,
            moduleHeight: mh,
            reverse: false,
            scan: { format: 'PDF417', text: data },
          });
          break;
        }
        default:
          warnings.add(`Código de barras "${id}" não suportado`);
      }
    } catch (error) {
      warnings.add(
        `Não foi possível gerar o código "${id}" com "${data}": ${(error as Error).message}`,
      );
    }
  }

  /** Linhas e caixas: 1X11000rrrrccccLhhhvvv / 1X11000rrrrccccBhhhvvvbbbsss. */
  function addGraphic(data: string, x: number, yBottom: number) {
    // Em polegadas os valores têm 3 dígitos; em milímetros, 4.
    const n = metric ? 4 : 3;
    const m = new RegExp(`^([LlBb])(\\d{${n}})(\\d{${n}})(\\d{${n}})?(\\d{${n}})?`).exec(data);
    if (!m) {
      warnings.add(`Gráfico não reconhecido: "${data.slice(0, 20)}"`);
      return;
    }
    const [, kind, hS, vS, bS, sS] = m;
    const w = Math.max(1, Math.round(toDots(Number(hS))));
    const h = Math.max(1, Math.round(toDots(Number(vS))));
    if (kind!.toUpperCase() === 'L') {
      items.push({
        kind: 'box',
        x,
        y: yBottom - h,
        width: w,
        height: h,
        thickness: Math.min(w, h),
        color: 'B',
        rounding: 0,
        reverse: false,
      });
      return;
    }
    const tb = Math.max(1, Math.round(toDots(Number(bS ?? 1))));
    const ts = Math.max(1, Math.round(toDots(Number(sS ?? bS ?? 1))));
    // Caixa com espessuras diferentes em cima/baixo e nas laterais: desenha 4 retângulos.
    const top = yBottom - h;
    const sides: [number, number, number, number][] = [
      [x, top, w, tb],
      [x, yBottom - tb, w, tb],
      [x, top, ts, h],
      [x + w - ts, top, ts, h],
    ];
    for (const [bx, by, bw, bh] of sides) {
      items.push({
        kind: 'box',
        x: bx,
        y: by,
        width: bw,
        height: bh,
        thickness: Math.min(bw, bh),
        color: 'B',
        rounding: 0,
        reverse: false,
      });
    }
  }
}
