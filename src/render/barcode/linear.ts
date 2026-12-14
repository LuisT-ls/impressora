/**
 * Codificadores de códigos de barras lineares que dependem de detalhes que as
 * impressoras controlam (subconjunto do Code 128, razão barra larga/estreita).
 * Retornam a sequência de larguras em módulos (barra, espaço, barra, ...).
 */

// Tabela oficial do Code 128 (valores 0 a 105) + padrão de parada (106).
const CODE128_PATTERNS =
  '212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112'.split(
    ',',
  );

export const C128 = {
  START_A: 103,
  START_B: 104,
  START_C: 105,
  CODE_A: 101,
  CODE_B: 100,
  CODE_C: 99,
  SHIFT: 98,
  FNC1: 102,
  FNC2: 97,
  FNC3: 96,
  STOP: 106,
} as const;

export type Subset = 'A' | 'B' | 'C';

export interface Code128Result {
  codewords: number[];
  /** Texto legível (sem os caracteres de controle). */
  text: string;
}

function valueInSubset(ch: number, subset: 'A' | 'B'): number | null {
  if (subset === 'A') {
    if (ch >= 32 && ch <= 95) return ch - 32;
    if (ch >= 0 && ch <= 31) return ch + 64;
    return null;
  }
  if (ch >= 32 && ch <= 127) return ch - 32;
  return null;
}

/**
 * Codifica Code 128 a partir de um texto e do subconjunto inicial, sem otimização
 * automática (como o ZPL ^BC no modo N). Trocas de subconjunto vêm de `switches`
 * já interpretados pelo chamador como tokens.
 */
export type Code128Token =
  | { kind: 'char'; code: number }
  | { kind: 'start'; subset: Subset }
  | { kind: 'switch'; subset: Subset }
  | { kind: 'shift' }
  | { kind: 'fnc'; n: 1 | 2 | 3 | 4 };

export function encodeCode128Tokens(tokens: Code128Token[]): Code128Result {
  const codewords: number[] = [];
  let subset: Subset = 'B';
  let started = false;
  let text = '';
  const ensureStart = () => {
    if (!started) {
      codewords.push(C128.START_B);
      subset = 'B';
      started = true;
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (tok.kind === 'start' && !started) {
      subset = tok.subset;
      codewords.push(
        tok.subset === 'A' ? C128.START_A : tok.subset === 'B' ? C128.START_B : C128.START_C,
      );
      started = true;
      continue;
    }
    if (tok.kind === 'start' || tok.kind === 'switch') {
      ensureStart();
      if (tok.subset !== subset) {
        codewords.push(
          tok.subset === 'A' ? C128.CODE_A : tok.subset === 'B' ? C128.CODE_B : C128.CODE_C,
        );
        subset = tok.subset;
      }
      continue;
    }
    ensureStart();
    if (tok.kind === 'shift') {
      codewords.push(C128.SHIFT);
      continue;
    }
    if (tok.kind === 'fnc') {
      if (tok.n === 1) codewords.push(C128.FNC1);
      else if (tok.n === 2) codewords.push(C128.FNC2);
      else if (tok.n === 3) codewords.push(C128.FNC3);
      else codewords.push(subset === 'A' ? 101 : 100);
      continue;
    }
    if (subset === 'C') {
      const next = tokens[i + 1];
      const d1 = tok.code - 48;
      const d2 = next && next.kind === 'char' ? next.code - 48 : -1;
      if (d1 >= 0 && d1 <= 9 && d2 >= 0 && d2 <= 9) {
        codewords.push(d1 * 10 + d2);
        text += String.fromCharCode(tok.code, (next as { code: number }).code);
        i++;
        continue;
      }
      // Caractere que não cabe no subconjunto C: troca para B.
      codewords.push(C128.CODE_B);
      subset = 'B';
    }
    const v =
      valueInSubset(tok.code, subset) ?? valueInSubset(tok.code, subset === 'A' ? 'B' : 'A');
    if (v === null) continue;
    if (valueInSubset(tok.code, subset) === null) {
      codewords.push(C128.SHIFT);
    }
    codewords.push(v);
    if (tok.code >= 32) text += String.fromCharCode(tok.code);
  }
  ensureStart();
  return { codewords, text };
}

/** Escolhe subconjuntos automaticamente (menor código), como o modo A do ZPL e o tipo 1 do EPL. */
export function autoCode128Tokens(data: string): Code128Token[] {
  const tokens: Code128Token[] = [];
  const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
  let subset: Subset | null = null;
  const use = (s: Subset) => {
    if (subset === s) return;
    tokens.push({ kind: subset === null ? 'start' : 'switch', subset: s });
    subset = s;
  };
  let i = 0;
  while (i < data.length) {
    let run = 0;
    while (isDigit(data[i + run])) run++;
    const atStart = subset === null;
    const atEnd = i + run === data.length;
    const threshold = atStart && atEnd ? 2 : atStart || atEnd ? 4 : 6;
    if (subset !== 'C' && run >= threshold) {
      if (run % 2 === 1) {
        // Trecho ímpar: o primeiro dígito vai no subconjunto atual.
        if (subset === null) use('B');
        tokens.push({ kind: 'char', code: data.charCodeAt(i) });
        i++;
        run--;
      }
      use('C');
    }
    if (subset === 'C' && run >= 2) {
      const even = run - (run % 2);
      for (let k = 0; k < even; k++) tokens.push({ kind: 'char', code: data.charCodeAt(i + k) });
      i += even;
      continue;
    }
    const code = data.charCodeAt(i);
    if (code < 32) use('A');
    else if (subset !== 'A' || code >= 96) use('B');
    tokens.push({ kind: 'char', code });
    i++;
  }
  if (subset === null) use('B');
  return tokens;
}

/** Converte codewords (sem dígito verificador) em larguras de módulos, incluindo check e stop. */
export function code128Widths(codewords: number[]): number[] {
  let sum = codewords[0] ?? 0;
  for (let i = 1; i < codewords.length; i++) sum += codewords[i]! * i;
  const all = [...codewords, sum % 103, C128.STOP];
  const widths: number[] = [];
  for (const cw of all) {
    for (const d of CODE128_PATTERNS[cw]!) widths.push(Number(d));
  }
  return widths;
}

const CODE39_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*';
const CODE39_PATTERNS =
  '1113313111,3113111131,1133111131,3133111111,1113311131,3113311111,1133311111,1113113131,3113113111,1133113111,3111131131,1131131131,3131131111,1111331131,3111331111,1131331111,1111133131,3111133111,1131133111,1111333111,3111111331,1131111331,3131111311,1111311331,3111311311,1131311311,1111113331,3111113311,1131113311,1111313311,3311111131,1331111131,3331111111,1311311131,3311311111,1331311111,1311113131,3311113111,1331113111,1313131111,1313111311,1311131311,1113131311,1311313111'.split(
    ',',
  );

export function code39CheckDigit(data: string): string {
  let sum = 0;
  for (const ch of data) {
    const idx = CODE39_CHARS.indexOf(ch);
    if (idx >= 0 && idx < 43) sum += idx;
  }
  return CODE39_CHARS[sum % 43]!;
}

/**
 * Code 39 com razão larga/estreita configurável. Retorna larguras em dots.
 * O caractere * de início/fim é adicionado aqui.
 */
export function code39Widths(data: string, narrow: number, wide: number): number[] {
  const widths: number[] = [];
  const text = `*${data.toUpperCase().replace(/\*/g, '')}*`;
  for (let c = 0; c < text.length; c++) {
    const idx = CODE39_CHARS.indexOf(text[c]!);
    if (idx < 0) continue;
    const pattern = CODE39_PATTERNS[idx]!;
    const last = c === text.length - 1 ? 9 : 10;
    for (let k = 0; k < last; k++) widths.push(pattern[k] === '3' ? wide : narrow);
  }
  return widths;
}

const I25_PATTERNS = [
  'nnwwn',
  'wnnnw',
  'nwnnw',
  'wwnnn',
  'nnwnw',
  'wnwnn',
  'nwwnn',
  'nnnww',
  'wnnwn',
  'nwnwn',
];

export function mod10CheckDigit(digits: string): string {
  let sum = 0;
  const rev = digits.split('').reverse();
  rev.forEach((d, i) => {
    sum += Number(d) * (i % 2 === 0 ? 3 : 1);
  });
  return String((10 - (sum % 10)) % 10);
}

/** Interleaved 2 of 5. Completa com zero à esquerda se o número de dígitos for ímpar. */
export function interleaved2of5Widths(data: string, narrow: number, wide: number): number[] {
  let digits = data.replace(/\D/g, '');
  if (digits.length % 2 === 1) digits = `0${digits}`;
  const w = (c: string) => (c === 'w' ? wide : narrow);
  const widths = [narrow, narrow, narrow, narrow];
  for (let i = 0; i < digits.length; i += 2) {
    const a = I25_PATTERNS[Number(digits[i])]!;
    const b = I25_PATTERNS[Number(digits[i + 1])]!;
    for (let k = 0; k < 5; k++) widths.push(w(a[k]!), w(b[k]!));
  }
  widths.push(wide, narrow, narrow);
  return widths;
}

/** Converte larguras em módulos (1, 2, 3, 4) para dots com a largura do módulo. */
export function scaleWidths(widths: number[], moduleDots: number): number[] {
  return widths.map((w) => w * moduleDots);
}

/** Soma das larguras. */
export function totalWidth(widths: number[]): number {
  return widths.reduce((a, b) => a + b, 0);
}
