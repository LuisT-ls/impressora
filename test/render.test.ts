import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  autoCode128Tokens,
  code128Widths,
  code39Widths,
  encodeCode128Tokens,
  interleaved2of5Widths,
  totalWidth,
} from '../src/render/barcode/linear.js';
import { detectLanguage } from '../src/render/detect.js';
import { decodeBytes, encodeString } from '../src/render/encoding.js';
import { renderJob } from '../src/render/index.js';
import { upceToUpca } from '../src/render/verify.js';
import { parsePpla } from '../src/render/languages/ppla.js';
import { parsePplb } from '../src/render/languages/pplb.js';
import { decodeZplHex, parseZpl } from '../src/render/languages/zpl.js';

const opts = { dpi: 203, widthDots: 800, heightDots: 400 };
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

describe('Code 128', () => {
  it('usa o subconjunto C para números e calcula o dígito verificador', () => {
    const { codewords } = encodeCode128Tokens(autoCode128Tokens('123456'));
    expect(codewords).toEqual([105, 12, 34, 56]);
    // start + 3 dados + check (11 módulos cada) + stop (13)
    expect(totalWidth(code128Widths(codewords))).toBe(11 * 5 + 13);
  });

  it('no modo N do ZPL começa no subconjunto B sem código de início', () => {
    const r = parseZpl('^XA^BY1^FO0,0^BCN,10,N^FD12^FS^XZ', opts);
    const item = r.labels[0]!.items[0]!;
    expect(item.kind).toBe('linear');
    // Start B, "1", "2", check, stop
    expect(totalWidth((item as { widths: number[] }).widths)).toBe(11 * 4 + 13);
  });

  it('respeita >; (início em C) no ZPL', () => {
    const r = parseZpl('^XA^BY2^FO0,0^BCN,10,N^FD>;1234^FS^XZ', opts);
    const item = r.labels[0]!.items[0] as { widths: number[] };
    expect(totalWidth(item.widths)).toBe((11 * 4 + 13) * 2);
  });
});

describe('Code 39 e 2 de 5', () => {
  it('aplica a razão larga/estreita', () => {
    // *A*: 3 caracteres de 9 elementos (3 largos cada) + 2 espaços entre caracteres.
    expect(totalWidth(code39Widths('A', 2, 6))).toBe(3 * (6 * 2 + 3 * 6) + 2 * 2);
  });

  it('completa o I2of5 com zero à esquerda', () => {
    expect(interleaved2of5Widths('123', 1, 3)).toEqual(interleaved2of5Widths('0123', 1, 3));
  });
});

describe('ZPL', () => {
  it('decodifica ^GF com compressão ASCII', () => {
    // 2 bytes por linha: "FF00" e depois ":" (repete a linha anterior).
    const bytes = decodeZplHex('FF00:', 2, 4);
    expect([...bytes]).toEqual([0xff, 0x00, 0xff, 0x00]);
    expect([...decodeZplHex('J0', 2, 2)]).toEqual([0x00, 0x00]);
    expect([...decodeZplHex(',!', 1, 2)]).toEqual([0x00, 0xff]);
  });

  it('usa ^PW/^LL, ^LH e ^PQ', () => {
    const r = parseZpl('^XA^PW400^LL200^LH10,20^FO5,5^A0N,20,20^FDx^FS^PQ3^XZ', opts);
    const label = r.labels[0]!;
    expect(label).toMatchObject({ widthDots: 400, heightDots: 200, copies: 3 });
    expect(label.items[0]).toMatchObject({ kind: 'text', x: 15, y: 25 });
  });

  it('respeita a página de código (^CI28 = UTF-8; padrão = CP850)', () => {
    const utf8 = encodeString('Ação', 'utf8').toString('latin1');
    const a = parseZpl(`^XA^CI28^FO0,0^FD${utf8}^FS^XZ`, opts).labels[0]!.items[0] as {
      text: string;
    };
    expect(a.text).toBe('Ação');
    const cp850 = encodeString('Ação', 'cp850').toString('latin1');
    const b = parseZpl(`^XA^FO0,0^FD${cp850}^FS^XZ`, opts).labels[0]!.items[0] as { text: string };
    expect(b.text).toBe('Ação');
  });

  it('decodifica ^FH', () => {
    const r = parseZpl('^XA^FO0,0^FH^FD_41_42^FS^XZ', opts);
    expect(r.labels[0]!.items[0]).toMatchObject({ text: 'AB' });
  });

  it('avisa sobre comandos não suportados', () => {
    expect(parseZpl('^XA^ZZZ^XZ', opts).warnings).toEqual([]);
    expect(parseZpl('^XA^QQ1^XZ', opts).warnings[0]).toMatch(/\^QQ/);
  });
});

describe('PPLB / EPL', () => {
  it('lê q/Q, textos e códigos', () => {
    const r = parsePplb(fixture('exemplo.pplb').toString('latin1'), opts);
    expect(r.warnings).toEqual([]);
    expect(r.labels[0]).toMatchObject({ widthDots: 812, heightDots: 406, copies: 1 });
    expect(r.labels[0]!.items.map((i) => i.kind)).toContain('matrix');
  });

  it('imagens GW: bit 0 = ponto preto', () => {
    const data = Buffer.concat([
      Buffer.from('N\nGW0,0,1,2,', 'latin1'),
      Buffer.from([0x0f, 0xff]),
      Buffer.from('\nP1\n'),
    ]);
    const item = parsePplb(data.toString('latin1'), opts).labels[0]!.items[0] as {
      pixels: Uint8Array;
    };
    expect([...item.pixels.slice(0, 8)]).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
    expect([...item.pixels.slice(8)].every((p) => p === 0)).toBe(true);
  });
});

describe('PPLA', () => {
  it('converte linha/coluna (origem embaixo) para coordenadas da imagem', () => {
    const r = parsePpla('\u0002L\r\nD11\r\n121100000500010Oi\r\nE\r\n', opts);
    const item = r.labels[0]!.items[0]!;
    // coluna 0010 = 0,10" = 20,3 pontos; linha 0050 = 0,50" a partir de baixo.
    expect(item).toMatchObject({ kind: 'text', text: 'Oi' });
    expect((item as { x: number }).x).toBeCloseTo(20.3, 1);
    expect((item as { y: number }).y).toBeCloseTo(400 - 101.5, 1);
  });

  it('fonte 9: o campo de tamanho é o código do manual, não pontos', () => {
    // Como o OhVue manda os tamanhos P, M e G: 000 = 5 pt, 002 = 8 pt, 003 = 10 pt.
    const r = parsePpla(
      '\u0002L\r\nD11\r\n190000000100010P\r\n191100200400010M\r\n191100300800010G\r\n' +
        '1911A0801200010Direto\r\n1911S5001600010Soft\r\nE\r\n',
      opts,
    );
    const heights = r.labels[0]!.items.map((i) => (i as { font: { height: number } }).font.height);
    // pontos / 72 × 203 dpi
    expect(heights).toEqual([14, 23, 28, 23, 28]);
    expect(r.labels[0]!.items.map((i) => (i as { text: string }).text)).toEqual([
      'P',
      'M',
      'G',
      'Direto',
      'Soft',
    ]);
    expect(r.warnings).toEqual([expect.stringContaining('Fonte 9 com tamanho "S50"')]);
  });

  it('lê o exemplo sem avisos', () => {
    const r = parsePpla(fixture('exemplo.ppla').toString('latin1'), opts);
    expect(r.warnings).toEqual([]);
    expect(r.labels).toHaveLength(1);
  });
});

describe('detecção e renderização', () => {
  it('detecta a linguagem pelo conteúdo', () => {
    expect(detectLanguage(fixture('exemplo.zpl').toString('latin1'))).toBe('zpl');
    expect(detectLanguage(fixture('exemplo.ppla').toString('latin1'))).toBe('ppla');
    expect(detectLanguage(fixture('exemplo.pplb').toString('latin1'))).toBe('pplb');
    expect(detectLanguage('olá')).toBeNull();
  });

  it('gera PNG do tamanho da etiqueta na resolução escolhida', async () => {
    const r = await renderJob(Buffer.from('^XA^FO10,10^GB100,50,3^FS^XZ'), {
      language: 'auto',
      dpi: 300,
      widthMm: 50,
      heightMm: 30,
    });
    expect(r.pages[0]).toMatchObject({
      widthDots: 591,
      heightDots: 354,
      widthMm: 50,
      heightMm: 30,
    });
    expect(r.pages[0]!.png.subarray(1, 4).toString()).toBe('PNG');
  });

  it('converte entre páginas de código', () => {
    expect(decodeBytes(encodeString('çãé', 'cp850'), 'cp850')).toBe('çãé');
    expect(decodeBytes(encodeString('çãé', 'cp1252'), 'cp1252')).toBe('çãé');
  });
});

describe('margens e o que passa da borda', () => {
  const settings = { language: 'zpl' as const, dpi: 203, widthMm: 100, heightMm: 50 };
  // A 203 dpi, 8 pontos ≈ 1 mm: 80 pontos = 10 mm, 40 pontos = 5 mm.
  const box = (x: number, y: number, w: number, h: number, extra = '') =>
    Buffer.from(`^XA${extra}^PW800^LL400^FO${x},${y}^GB${w},${h},4^FS^XZ`);

  it('mede o papel em branco até cada borda', async () => {
    const { pages, warnings } = await renderJob(box(80, 40, 400, 200), settings);
    expect(pages[0]!.marginsMm).toEqual({ top: 5, right: 40, bottom: 20, left: 10 });
    expect(pages[0]!.overflowMm).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(warnings).toEqual([]);
  });

  it('avisa quanto do desenho passa da borda e seria cortado', async () => {
    const { pages, warnings } = await renderJob(box(700, 40, 200, 100), settings);
    expect(pages[0]!.overflowMm.right).toBe(12.5);
    expect(pages[0]!.marginsMm!.right).toBe(0);
    expect(warnings).toEqual([
      'O desenho passa da borda (12,5 mm à direita); essa parte seria cortada',
    ]);
  });

  it('acompanha a etiqueta girada 180° (^POI)', async () => {
    const { pages } = await renderJob(box(80, 40, 400, 200, '^POI'), settings);
    expect(pages[0]!.marginsMm).toEqual({ top: 20, right: 10, bottom: 5, left: 40 });
  });

  it('etiqueta em branco não tem margens', async () => {
    const { pages } = await renderJob(Buffer.from('^XA^PW800^LL400^XZ'), settings);
    expect(pages[0]!.marginsMm).toBeNull();
  });
});

describe('conferência dos códigos de barras com um leitor', () => {
  const settings = { language: 'auto' as const, dpi: 203, widthMm: 100, heightMm: 120 };
  const zpl = (body: string) => Buffer.from(`^XA^PW800^LL960${body}^XZ`, 'latin1');

  it('lê de volta todas as simbologias do ZPL com o conteúdo enviado', async () => {
    const { pages, warnings } = await renderJob(
      zpl(
        [
          '^FO20,20^BY2^BCN,60,Y,N,N^FDABC-123^FS',
          '^FO20,130^BY2^B3N,N,60,Y,N^FDA+B 12^FS',
          '^FO20,240^BY2^B2N,60,Y,N,N^FD123456^FS',
          '^FO420,240^BY2^BAN,60,Y,N^FDCODE93^FS',
          '^FO20,350^BY2^BEN,60,Y,N^FD789123456789^FS',
          '^FO420,350^BY2^B8N,60,Y,N^FD1234567^FS',
          '^FO20,460^BY2^BUN,60,Y,N^FD01234567890^FS',
          '^FO420,460^BY2^B9N,60,Y,N^FD0123456^FS',
          '^FO20,570^BY2^BKN,N,60,Y,N,A,B^FD12345^FS',
          '^FO420,570^BY2^BCN,60,Y,N,N,D^FD(01)12345678901231(10)AB1^FS',
          '^FO20,680^BQN,2,4^FDQA,Teste QR^FS',
          '^FO250,680^BXN,6,200^FDDM-123^FS',
          '^FO420,680^BY2^B7N,5,0^FDPDF417^FS',
          '^FO650,680^BON,4^FDAztec^FS',
        ].join(''),
      ),
      settings,
    );
    expect(warnings).toEqual([]);
    const barcodes = pages[0]!.barcodes;
    expect(barcodes).toHaveLength(14);
    expect(barcodes.filter((b) => !b.read)).toEqual([]);
    expect(barcodes.map((b) => b.name)).toContain('Code 93');
  });

  it('avisa quando o código está cortado na borda', async () => {
    const { pages, warnings } = await renderJob(
      zpl('^FO600,20^BY2^BCN,60,Y,N,N^FDCORTADO123^FS'),
      settings,
    );
    expect(pages[0]!.barcodes).toEqual([{ name: 'Code 128', text: 'CORTADO123', read: false }]);
    expect(warnings).toContain(
      'Code 128 "CORTADO123" não foi lido na prévia: confira se está cortado, encostado em outro desenho ou com barras finas demais',
    );
  });

  it('avisa quando o leitor lê algo diferente do enviado', async () => {
    // Code 128 não tem "ç": a impressora pula o caractere.
    const { warnings } = await renderJob(
      Buffer.from('^XA^CI28^FO20,20^BY2^BCN,60,Y,N,N^FDMAÇÃ^FS^XZ', 'utf8'),
      settings,
    );
    expect(warnings).toEqual(['Code 128 "MAÇÃ": o leitor leu "MA", diferente do conteúdo enviado']);
  });

  it('avisa sobre barras finas demais para os leitores comuns', async () => {
    const { warnings } = await renderJob(zpl('^FO20,20^BY1^BCN,60,Y,N,N^FDFINO^FS'), settings);
    expect(warnings).toEqual([
      'Code 128 "FINO": barras de 0,13 mm; abaixo de 0,15 mm muitos leitores não conseguem ler. Aumente a largura (no ZPL, ^BY)',
    ]);
  });

  it('confere os códigos do PPLB e do PPLA', async () => {
    const pplb = await renderJob(
      Buffer.from(
        'N\nq800\nQ400,24\nB20,20,0,1,2,4,60,B,"PPLB-1"\nB20,140,0,9,2,4,60,B,"C93"\nP1\n',
      ),
      settings,
    );
    expect(pplb.warnings).toEqual([]);
    expect(pplb.pages[0]!.barcodes.map((b) => b.read)).toEqual([true, true]);

    const ppla = await renderJob(
      Buffer.from('\x02L\nD11\n1E3200000500050PPLA123\n1O3200000500300C93\nE\n', 'latin1'),
      settings,
    );
    expect(ppla.pages[0]!.barcodes.map((b) => [b.name, b.read])).toEqual([
      ['Code 128', true],
      ['Code 93', true],
    ]);
  });

  it('expande UPC-E para UPC-A', () => {
    expect(upceToUpca('0123456')).toBe('01234500006');
    expect(upceToUpca('0123450')).toBe('01200000345');
  });
});

describe('posição dos itens no código (para mover pela prévia)', () => {
  const at = (code: string, c: { start: number; end: number }) => code.slice(c.start, c.end);

  it('ZPL: aponta o ^FO de cada campo, mesmo sem y', () => {
    const code = '^XA\n^FO40,95\n^A0N,20,20^FDA^FS\n^FO7^GB10,10,1^FS^XZ';
    const [text, box] = parseZpl(code, opts).labels[0]!.items;
    expect(at(code, text!.source!)).toBe('^FO40,95\n^A0N,20,20^FDA^FS');
    expect(text!.source!.coords.map((c) => [c.axis, at(code, c), c.value])).toEqual([
      ['x', '40', 40],
      ['y', '95', 95],
    ]);
    const y = box!.source!.coords[1]!;
    expect([y.start, y.end, y.prefix]).toEqual([
      code.indexOf('7^GB') + 1,
      code.indexOf('7^GB') + 1,
      ',',
    ]);
  });

  it('PPLB: x e y do A e as duas pontas do X', () => {
    const code = 'N\n  A30,60,0,2,1,1,N,"x"\nX20,10,3,792,390\nP1';
    const [text, box] = parsePplb(code, opts).labels[0]!.items;
    expect(text!.source!.coords.map((c) => at(code, c))).toEqual(['30', '60']);
    expect(box!.source!.coords.map((c) => `${c.axis}${at(code, c)}`)).toEqual([
      'x20',
      'y10',
      'x792',
      'y390',
    ]);
  });

  it('PPLA: linha e coluna de 4 dígitos, com a linha crescendo para cima', () => {
    const code = '\u0002L\r\nD11\r\n121100000110020Lote\r\nE';
    const item = parsePpla(code, opts).labels[0]!.items[0]!;
    const [row, col] = item.source!.coords;
    expect([at(code, row!), row!.axis, row!.digits]).toEqual(['0011', 'y', 4]);
    expect(row!.dotsPerUnit).toBeLessThan(0);
    expect([at(code, col!), col!.axis]).toEqual(['0020', 'x']);
  });

  it('devolve o retângulo de cada item na imagem, invertido com ^POI', async () => {
    const code = '^XA^PW400^LL200^FO10,20^GB100,50,2^FS^XZ';
    const page = async (c: string) =>
      (
        await renderJob(Buffer.from(c, 'latin1'), {
          language: 'zpl',
          dpi: 203,
          widthMm: 50,
          heightMm: 25,
        })
      ).pages[0]!.items[0]!;
    expect(await page(code)).toMatchObject({ x: 10, y: 20, width: 100, height: 50 });
    const flipped = await page(code.replace('^XA', '^XA^POI'));
    expect(flipped).toMatchObject({ x: 290, y: 130, width: 100, height: 50 });
    expect(flipped.source.coords[0]!.dotsPerUnit).toBe(-1);
  });

  it('acha o texto e os tamanhos que a prévia deixa trocar', () => {
    const fieldsOf = (
      item: {
        source?: { fields?: { key: string; start: number; end: number; prefix?: string }[] };
      },
      code: string,
    ) => item.source!.fields!.map((f) => `${f.key}=${code.slice(f.start, f.end)}${f.prefix ?? ''}`);

    const zpl = '^XA^FO1,2^A0N,40^FDOlá^FS^FO5,5^GB100,50,3^FS^FO9,9^BQN,2,5^FDQA,x^FS^XZ';
    const [text, box, qr] = parseZpl(zpl, opts).labels[0]!.items;
    expect(fieldsOf(text!, zpl)).toEqual(['text=Olá', 'height=40', 'width=,']);
    expect(fieldsOf(box!, zpl)).toEqual(['width=100', 'height=50', 'thickness=3']);
    expect(fieldsOf(qr!, zpl)).toEqual(['text=QA,x', 'size=5']);

    const pplb = 'N\nA30,60,0,2,1,1,N,"diz \\"oi\\""\nB30,100,0,1,2,6,80,B,"123"\nP1';
    const [a, b] = parsePplb(pplb, opts).labels[0]!.items;
    expect(fieldsOf(a!, pplb)).toEqual(['text=diz \\"oi\\"', 'font=2', 'width=1', 'height=1']);
    expect(a!.source!.fields![0]!.escape).toBe('epl');
    expect(fieldsOf(b!, pplb)).toEqual(['text=123', 'height=80', 'narrow=2']);

    const ppla = '\u0002L\nD11\n1911A1001500020Rótulo\n1E1104000020020123456789012\nE';
    const [t, bar] = parsePpla(ppla, opts).labels[0]!.items;
    expect(fieldsOf(t!, ppla)).toEqual(['text=Rótulo', 'width=1', 'height=1']);
    expect(fieldsOf(bar!, ppla)).toEqual(['text=123456789012', 'height=040']);
  });
});
