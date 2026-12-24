import type { CoordRef } from './model.js';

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
