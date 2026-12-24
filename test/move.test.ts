import { describe, expect, it } from 'vitest';
import {
  byteOffsets,
  moveItem,
  placeItem,
  readField,
  setField,
  toEditorItems,
} from '../web/src/move.js';
import { renderJob } from '../src/render/index.js';
import { encodeString } from '../src/render/encoding.js';

/** Renderiza como o editor faz e devolve os itens com posições no texto do editor. */
async function items(code: string, encoding: 'utf8' | 'cp850' = 'utf8') {
  const data = encodeString(code.replaceAll('<STX>', '\u0002'), encoding);
  const r = await renderJob(data, { language: 'auto', dpi: 203, widthMm: 100, heightMm: 50 });
  return toEditorItems(r.pages[0]!.items, byteOffsets(code, encoding));
}

describe('mover um item pela prévia', () => {
  it('ZPL: reescreve o ^FO e mantém o resto do código', async () => {
    const code = '^XA\n^FO40,40^A0N,40,40^FDRótulo^FS\n^FO560,60^BQN,2,5^FDQA,x^FS\n^XZ';
    const list = await items(code);
    const qr = list.find((i) => i.kind === 'matrix')!;
    const moved = moveItem(code, list, qr, -20, 5)!;
    expect(moved.code).toBe(code.replace('^FO560,60', '^FO540,65'));
    // A posição nova já vale para mover de novo, sem esperar a prévia.
    const again = moveItem(
      moved.code,
      moved.items,
      moved.items.find((i) => i.kind === 'matrix')!,
      1000,
      0,
    )!;
    expect(again.code).toContain('^FO1540,65^BQ');
  });

  it('acentos em UTF-8 e <STX> antes do item não desalinham as posições', async () => {
    const code = '<STX>L\nD11\n1911A1001500020Rótulo\n121100001100020Lote\nE';
    const list = await items(code);
    const lote = list[1]!;
    // A linha do PPLA cresce para cima: descer 2,03 pontos (a 203 dpi) é diminuir 1.
    const moved = moveItem(code, list, lote, 0, 2.03)!;
    expect(moved.code).toBe(code.replace('121100001100020Lote', '121100001090020Lote'));
  });

  it('insere o y que faltava e não deixa número negativo', async () => {
    const code = '^XA^FO30^GB10,10,1^FS^XZ';
    const list = await items(code);
    expect(moveItem(code, list, list[0]!, -100, 7)!.code).toBe('^XA^FO0,7^GB10,10,1^FS^XZ');
    expect(moveItem(code, list, list[0]!, -100, 0)!.code).toBe('^XA^FO0^GB10,10,1^FS^XZ');
    expect(
      moveItem(
        '^XA^FO0^GB10,10,1^FS^XZ',
        list,
        {
          ...list[0]!,
          source: {
            ...list[0]!.source,
            coords: list[0]!.source.coords.map((c) => ({ ...c, value: 0 })),
          },
        },
        -5,
        0,
      ),
    ).toBeNull();
  });

  it('PPLB: move as duas pontas da caixa X e atualiza as posições dos itens seguintes', async () => {
    const code = 'N\nX20,10,3,792,390\nA5,5,0,2,1,1,N,"a"\nP1';
    const list = await items(code);
    const box = list.find((i) => i.kind === 'box')!;
    const moved = moveItem(code, list, box, 100, 0)!;
    expect(moved.code).toBe('N\nX120,10,3,892,390\nA5,5,0,2,1,1,N,"a"\nP1');
    const text = moved.items.find((i) => i.kind === 'text')!;
    expect(moved.code.slice(text.source.coords[0]!.start, text.source.coords[0]!.end)).toBe('5');
  });

  it('troca o texto e o tamanho e escreve cada um do jeito da linguagem', async () => {
    const zpl = '^XA^FO40,40^A0N,40^FDRótulo^FS^FO9,9^FDb^FS^XZ';
    let list = await items(zpl);
    const text = list[0]!;
    let r = setField(zpl, list, text, 0, 'A ^FORMULA')!;
    expect(r.code).toBe('^XA^FO40,40^A0N,40^FDA FORMULA^FS^FO9,9^FDb^FS^XZ');
    // A largura não estava escrita: entra com a vírgula; o item seguinte continua certo.
    r = setField(r.code, r.items, r.items[0]!, 2, '30')!;
    expect(r.code).toBe('^XA^FO40,40^A0N,40,30^FDA FORMULA^FS^FO9,9^FDb^FS^XZ');
    expect(moveItem(r.code, r.items, r.items[1]!, 1, 0)!.code).toContain('^FO10,9^FDb');
    expect(setField(r.code, r.items, r.items[0]!, 1, '0')).toBeNull();
    expect(readField(r.code, r.items[0]!.source.fields![2]!)).toBe('30');

    const pplb = 'N\nA30,60,0,2,1,1,N,"x"\nP1';
    list = await items(pplb);
    r = setField(pplb, list, list[0]!, 0, 'diz "oi"')!;
    expect(r.code).toBe('N\nA30,60,0,2,1,1,N,"diz \\"oi\\""\nP1');
    expect(readField(r.code, r.items[0]!.source.fields![0]!)).toBe('diz "oi"');

    const ppla = '<STX>L\nD11\n1911A1001500020Rótulo\nE';
    list = await items(ppla);
    r = setField(ppla, list, list[0]!, 2, '12')!;
    expect(r.code).toBe('<STX>L\nD11\n191CA1001500020Rótulo\nE');
    expect(readField(r.code, r.items[0]!.source.fields![2]!)).toBe('12');
    expect(placeItem(r.code, r.items, r.items[0]!, 'y', 20)!.code).toContain('191CA1000200020');
  });
});
