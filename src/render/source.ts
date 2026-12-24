import type { CoordRef, FieldRef } from './model.js';

/**
 * Acha no código os números de posição de um comando, para a prévia poder mover o item.
 * `text` são os parâmetros separados por vírgula, que começam na posição `base` do texto
 * recebido; `axes` diz o que é cada parâmetro (null = não é posição). Um parâmetro que
 * falta vira um ponto de inserção com "," na frente.
 */
export function paramCoords(
  text: string,
  base: number,
  axes: ('x' | 'y' | null)[],
  dotsPerUnit = 1,
): CoordRef[] {
  const refs: CoordRef[] = [];
  let pos: number | null = 0;
  let insertAt = base;
  for (const axis of axes) {
    if (pos === null) {
      if (axis)
        refs.push({ axis, start: insertAt, end: insertAt, value: 0, dotsPerUnit, prefix: ',' });
      continue;
    }
    const comma = text.indexOf(',', pos);
    const stop = comma < 0 ? text.length : comma;
    const raw = text.slice(pos, stop);
    const trimmed = raw.trim();
    const start = base + pos + (raw.length - raw.trimStart().length);
    const end = start + trimmed.length;
    if (axis && /^-?\d*$/.test(trimmed)) {
      refs.push({ axis, start, end, value: Number(trimmed) || 0, dotsPerUnit });
    }
    insertAt = end;
    pos = comma < 0 ? null : comma + 1;
  }
  return refs;
}

export interface ParamSpan {
  start: number;
  end: number;
  /** O parâmetro estava entre aspas (start/end são o conteúdo, sem as aspas). */
  quoted: boolean;
}

/**
 * Posição de cada parâmetro separado por vírgula, sem os espaços em volta. Respeita aspas
 * com \" e \\ dentro (PPLB/EPL) quando `quotes` é verdadeiro.
 */
export function paramSpans(text: string, base: number, quotes = false): ParamSpan[] {
  const spans: ParamSpan[] = [];
  let i = 0;
  for (;;) {
    while (i < text.length && (text[i] === ' ' || text[i] === '\t')) i++;
    let start = i;
    let end: number;
    let quoted = false;
    if (quotes && text[i] === '"') {
      quoted = true;
      start = ++i;
      while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
      end = Math.min(i, text.length);
      const comma = text.indexOf(',', i);
      i = comma < 0 ? text.length : comma;
    } else {
      const comma = text.indexOf(',', i);
      i = comma < 0 ? text.length : comma;
      end = i;
      while (end > start && /\s/.test(text[end - 1]!)) end--;
    }
    spans.push({ start: base + start, end: base + end, quoted });
    if (i >= text.length) break;
    i++;
  }
  return spans;
}

/**
 * Valor do parâmetro `index` como campo editável. Se o parâmetro é o primeiro que falta,
 * vira um ponto de inserção com "," na frente; se falta mais de um, não dá para editar.
 */
export function paramField(
  spans: ParamSpan[],
  index: number,
  field: Omit<FieldRef, 'start' | 'end'>,
): FieldRef | null {
  const span = spans[index];
  if (span) {
    return {
      ...field,
      start: span.start,
      end: span.end,
      ...(span.quoted ? { escape: 'epl' } : {}),
    };
  }
  const last = spans.at(-1);
  if (!last || index !== spans.length) return null;
  const at = last.end + (last.quoted ? 1 : 0);
  return { ...field, start: at, end: at, prefix: ',' };
}
