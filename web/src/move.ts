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
  source: { start: number; end: number; coords: CoordRef[] };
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
  coord: number;
  value: number;
  /** Onde o texto novo começa no código novo. */
  at: number;
}

/**
 * Move o item dx, dy pontos: reescreve os números de posição no código e atualiza as
 * posições de todos os itens (o texto depois da troca anda). Devolve null se nada mudou.
 */
export function moveItem(
  code: string,
  items: EditorItem[],
  target: EditorItem,
  dx: number,
  dy: number,
): { code: string; items: EditorItem[] } | null {
  const edits: Edit[] = [];
  target.source.coords.forEach((c, coord) => {
    const d = c.axis === 'x' ? dx : dy;
    const value = movedValue(c, d);
    if (d === 0 || value === c.value) return;
    const text = (c.prefix ?? '') + String(value).padStart(c.digits ?? 0, '0');
    edits.push({ start: c.start, end: c.end, text, coord, value, at: 0 });
  });
  if (edits.length === 0) return null;
  // Inserções no mesmo lugar: a de x vai antes da de y.
  edits.sort((a, b) => a.start - b.start || a.coord - b.coord);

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

  // Quanto o item andou de verdade na imagem (o número é arredondado e não fica negativo).
  const moved = { x: 0, y: 0 };
  for (const e of edits) {
    const c = target.source.coords[e.coord]!;
    if (moved[c.axis] === 0) moved[c.axis] = (e.value - c.value) * c.dotsPerUnit;
  }

  const next = items.map((item): EditorItem => {
    const own = item === target;
    return {
      ...item,
      x: own ? item.x + moved.x : item.x,
      y: own ? item.y + moved.y : item.y,
      shift: own ? { x: item.shift.x + moved.x, y: item.shift.y + moved.y } : item.shift,
      source: {
        start: shift(item.source.start),
        end: shift(item.source.end),
        coords: item.source.coords.map((c, i) => {
          const edit = own ? edits.find((e) => e.coord === i) : undefined;
          if (!edit) return { ...c, start: shift(c.start), end: shift(c.end) };
          const start = edit.at + (c.prefix?.length ?? 0);
          return {
            ...c,
            start,
            end: edit.at + edit.text.length,
            value: edit.value,
            prefix: undefined,
          };
        }),
      },
    };
  });
  return { code: out, items: next };
}
