/*
 * Mover itens pela prévia. Sem imports: os testes (no Node) usam este arquivo direto.
 */

/** Um número de posição escrito no código (posições nos bytes enviados). */
export interface CoordRef {
  axis: 'x' | 'y';
  start: number;
  end: number;
  value: number;
  /** Pontos que cada unidade escrita anda na imagem; negativo quando cresce ao contrário. */
  dotsPerUnit: number;
  digits?: number;
  prefix?: string;
}

/** Um item da etiqueta na prévia: retângulo na imagem (em pontos) e de onde veio no código. */
export interface PreviewItem {
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  source: { start: number; end: number; coords: CoordRef[]; fields?: FieldRef[] };
}

/** Outro valor do item escrito no código: texto, altura da letra, tamanho do código... */
export interface FieldRef {
  key: string;
  label: string;
  start: number;
  end: number;
  /** multiplier = um caractere 1-9 ou A-O (10 a 24), como no PPLA. */
  type: 'text' | 'number' | 'multiplier';
  min?: number;
  max?: number;
  digits?: number;
  prefix?: string;
  /** epl = entre aspas, com \" e \\; zpl = sem ^ e ~. */
  escape?: 'epl' | 'zpl';
}

/** Mesmos nomes que parseControlChars troca por um byte. */
const CONTROL = /<(?:SOH|STX|ETX|ESC|NUL|0x[0-9a-fA-F]{2})>/y;

const utf8Length = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

/**
 * Para cada byte que o editor envia, a posição correspondente no texto do editor. O
 * servidor conta posições em bytes; no editor, <STX> são 5 caracteres e um acento em UTF-8
 * são 2 bytes. O último elemento é o fim do texto.
 */
export function byteOffsets(code: string, encoding: 'utf8' | 'cp850' | 'cp1252'): number[] {
  const map: number[] = [];
  let i = 0;
  while (i < code.length) {
    CONTROL.lastIndex = i;
    const m = CONTROL.exec(code);
    if (m) {
      map.push(i);
      i += m[0].length;
      continue;
    }
    const cp = code.codePointAt(i)!;
    const bytes = encoding === 'utf8' ? utf8Length(cp) : 1;
    for (let k = 0; k < bytes; k++) map.push(i);
    i += cp > 0xffff ? 2 : 1;
  }
  map.push(code.length);
  return map;
}

/** Item da prévia com as posições já no texto do editor (não mais em bytes). */
export interface EditorItem extends PreviewItem {
  /** Quanto o item já andou desde a última imagem, em pontos (a imagem ainda é a antiga). */
  shift: { x: number; y: number };
}

/** Converte as posições em bytes do servidor para posições no texto do editor. */
export function toEditorItems(items: PreviewItem[], map: number[]): EditorItem[] {
  const at = (byte: number) => map[byte] ?? map[map.length - 1]!;
  return items.map((item) => ({
    ...item,
    shift: { x: 0, y: 0 },
    source: {
      start: at(item.source.start),
      end: at(item.source.end),
      coords: item.source.coords.map((c) => ({ ...c, start: at(c.start), end: at(c.end) })),
      fields: item.source.fields?.map((f) => ({ ...f, start: at(f.start), end: at(f.end) })),
    },
  }));
}

/** Novo número a escrever para mover d pontos na imagem. */
export function movedValue(c: CoordRef, d: number): number {
  const v = Math.max(0, Math.round(c.value + d / c.dotsPerUnit));
  return c.digits ? Math.min(v, 10 ** c.digits - 1) : v;
}

interface Edit {
  start: number;
  end: number;
  text: string;
  /** O que é trocado: um número de posição ou outro valor do item. */
  ref: 'coord' | 'field';
  index: number;
  /** Número novo (posição). */
  value?: number;
  /** Onde o texto novo começa no código novo. */
  at: number;
}

/**
 * Aplica as trocas no código e atualiza as posições de todos os itens (o texto depois de
 * uma troca anda). `moved` é quanto o item andou na imagem, em pontos.
 */
function applyEdits(
  code: string,
  items: EditorItem[],
  target: EditorItem,
  edits: Edit[],
  moved = { x: 0, y: 0 },
): { code: string; items: EditorItem[] } {
  // Inserções no mesmo lugar: a primeira da lista vai antes.
  edits.sort((a, b) => a.start - b.start || a.index - b.index);

  let out = '';
  let last = 0;
  for (const e of edits) {
    out += code.slice(last, e.start);
    e.at = out.length;
    out += e.text;
    last = e.end;
  }
  out += code.slice(last);

  /** Para onde vai uma posição do texto antigo (o fim de uma troca anda com ela). */
  const shift = (pos: number) => {
    let delta = 0;
    for (const e of edits)
      if (e.end <= pos && e.start < pos) delta += e.text.length - (e.end - e.start);
    return pos + delta;
  };

  /** Posição nova de uma referência: a trocada passa a cobrir o texto novo. */
  const relocate = <T extends { start: number; end: number; prefix?: string }>(
    r: T,
    edit: Edit | undefined,
  ): T =>
    edit
      ? {
          ...r,
          start: edit.at + (r.prefix?.length ?? 0),
          end: edit.at + edit.text.length,
          prefix: undefined,
        }
      : { ...r, start: shift(r.start), end: shift(r.end) };

  const next = items.map((item): EditorItem => {
    const own = item === target;
    const find = (ref: Edit['ref'], index: number) =>
      own ? edits.find((e) => e.ref === ref && e.index === index) : undefined;
    return {
      ...item,
      x: own ? item.x + moved.x : item.x,
      y: own ? item.y + moved.y : item.y,
      shift: own ? { x: item.shift.x + moved.x, y: item.shift.y + moved.y } : item.shift,
      source: {
        start: shift(item.source.start),
        end: shift(item.source.end),
        coords: item.source.coords.map((c, i) => {
          const edit = find('coord', i);
          const r = relocate(c, edit);
          return edit?.value !== undefined ? { ...r, value: edit.value } : r;
        }),
        fields: item.source.fields?.map((f, i) => relocate(f, find('field', i))),
      },
    };
  });
  return { code: out, items: next };
}

/**
 * Move o item dx, dy pontos: reescreve os números de posição no código e atualiza as
 * posições de todos os itens. Devolve null se nada mudou.
 */
export function moveItem(
  code: string,
  items: EditorItem[],
  target: EditorItem,
  dx: number,
  dy: number,
): { code: string; items: EditorItem[] } | null {
  const edits: Edit[] = [];
  target.source.coords.forEach((c, index) => {
    const d = c.axis === 'x' ? dx : dy;
    const value = movedValue(c, d);
    if (d === 0 || value === c.value) return;
    const text = (c.prefix ?? '') + String(value).padStart(c.digits ?? 0, '0');
    edits.push({ start: c.start, end: c.end, text, ref: 'coord', index, value, at: 0 });
  });
  if (edits.length === 0) return null;

  // Quanto o item andou de verdade na imagem (o número é arredondado e não fica negativo).
  const moved = { x: 0, y: 0 };
  for (const e of edits) {
    const c = target.source.coords[e.index]!;
    if (moved[c.axis] === 0) moved[c.axis] = (e.value! - c.value) * c.dotsPerUnit;
  }
  return applyEdits(code, items, target, edits, moved);
}

/** Põe o item na posição escrita `value` (o número que aparece no código) num eixo. */
export function placeItem(
  code: string,
  items: EditorItem[],
  target: EditorItem,
  axis: 'x' | 'y',
  value: number,
): { code: string; items: EditorItem[] } | null {
  const c = target.source.coords.find((r) => r.axis === axis);
  if (!c) return null;
  const d = (value - c.value) * c.dotsPerUnit;
  return moveItem(code, items, target, axis === 'x' ? d : 0, axis === 'y' ? d : 0);
}

/** Multiplicador do PPLA: 1-9 e A-O (10 a 24). */
const fromMultiplier = (c: string) => {
  if (/^[1-9]$/.test(c)) return Number(c);
  const code = c.toUpperCase().charCodeAt(0);
  return code >= 65 && code <= 79 ? code - 55 : Number.NaN;
};
const toMultiplier = (n: number) => (n < 10 ? String(n) : String.fromCharCode(55 + n));

/** O valor de um campo como aparece para o usuário (texto sem escapes, número). */
export function readField(code: string, f: FieldRef): string {
  if (f.prefix) return '';
  const raw = code.slice(f.start, f.end);
  if (f.type === 'multiplier') {
    const n = fromMultiplier(raw);
    return Number.isNaN(n) ? raw : String(n);
  }
  if (f.type === 'number') return raw.replace(/^0+(?=\d)/, '');
  return f.escape === 'epl' ? raw.replace(/\\(["\\])/g, '$1') : raw;
}

/** Limites de um campo numérico. */
export function fieldLimits(f: FieldRef): { min: number; max: number } {
  if (f.type === 'multiplier') return { min: 1, max: 24 };
  const max = f.digits ? 10 ** f.digits - 1 : 32000;
  return { min: f.min ?? 0, max: Math.min(f.max ?? max, max) };
}

/** Como o valor vai escrito no código; null se não é um valor válido para o campo. */
export function writeField(f: FieldRef, value: string): string | null {
  if (f.type === 'text') {
    let text = value.replace(/[\r\n]/g, ' ');
    if (f.escape === 'zpl') text = text.replace(/[\^~]/g, '');
    if (f.escape === 'epl') text = text.replace(/[\\"]/g, '\\$&');
    return text;
  }
  if (!/^\d+$/.test(value.trim())) return null;
  const { min, max } = fieldLimits(f);
  const n = Number(value);
  if (n < min || n > max) return null;
  return f.type === 'multiplier' ? toMultiplier(n) : String(n).padStart(f.digits ?? 0, '0');
}

/**
 * Troca o valor de um campo do item (texto, tamanho). Devolve null se o valor não vale
 * para o campo ou se nada mudou.
 */
export function setField(
  code: string,
  items: EditorItem[],
  target: EditorItem,
  index: number,
  value: string,
): { code: string; items: EditorItem[] } | null {
  const f = target.source.fields?.[index];
  if (!f) return null;
  const written = writeField(f, value);
  if (written === null) return null;
  const text = (f.prefix ?? '') + written;
  if (text === code.slice(f.start, f.end)) return null;
  return applyEdits(code, items, target, [
    { start: f.start, end: f.end, text, ref: 'field', index, at: 0 },
  ]);
}
