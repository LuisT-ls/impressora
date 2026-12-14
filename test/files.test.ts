import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { MockPrinterDriver } from '../src/drivers/mock.js';
import { SettingsStore } from '../src/jobs/settings.js';
import { JobStore } from '../src/jobs/store.js';
import { detectFile } from '../src/render/files.js';
import { renderJob } from '../src/render/index.js';

const pt = (mm: number) => ((mm / 25.4) * 72).toFixed(2);

/**
 * PDF mínimo com uma página por conteúdo. Os retângulos são dados em mm a partir do canto
 * superior esquerdo, como numa etiqueta; o PDF conta a partir do canto inferior esquerdo.
 */
function makePdf(
  widthMm: number,
  heightMm: number,
  pages: { x: number; y: number; w: number; h: number; gray?: number }[][],
): Buffer {
  const objs: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const kids: string[] = [];
  for (const rects of pages) {
    const content = rects
      .map(
        (r) => `${r.gray ?? 0} g ${pt(r.x)} ${pt(heightMm - r.y - r.h)} ${pt(r.w)} ${pt(r.h)} re f`,
      )
      .join('\n');
    const pageNo = objs.length + 1;
    kids.push(`${pageNo} 0 R`);
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(widthMm)} ${pt(heightMm)}] /Contents ${pageNo + 1} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** PNG branco com um retângulo, em pixels. */
async function makePng(
  width: number,
  height: number,
  rect: { x: number; y: number; w: number; h: number; color?: string },
): Promise<Buffer> {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = rect.color ?? '#000';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  return canvas.encode('png');
}

const settings = { language: 'auto' as const, dpi: 203, widthMm: 100, heightMm: 50 };

describe('PDF e imagem pelo driver', () => {
  it('reconhece o arquivo pelos primeiros bytes', async () => {
    expect(detectFile(makePdf(10, 10, [[]]))).toEqual({ kind: 'pdf', format: 'pdf' });
    expect(detectFile(await makePng(4, 4, { x: 0, y: 0, w: 1, h: 1 }))).toEqual({
      kind: 'imagem',
      format: 'png',
    });
    expect(detectFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      kind: 'imagem',
      format: 'jpeg',
    });
    expect(detectFile(Buffer.from('^XA^FO10,10^FDBM^FS^XZ'))).toBeNull();
    expect(detectFile(Buffer.from('BM teste de texto qualquer que não é imagem'))).toBeNull();
  });

  it('desenha o PDF em tamanho real e mede as margens', async () => {
    const pdf = makePdf(100, 50, [[{ x: 10, y: 5, w: 40, h: 20 }]]);
    const r = await renderJob(pdf, settings);
    expect(r.language).toBe('pdf');
    expect(r.warnings).toEqual([]);
    expect(r.pages).toHaveLength(1);
    const page = r.pages[0]!;
    expect(page).toMatchObject({ widthDots: 799, heightDots: 400, widthMm: 100, heightMm: 50 });
    const m = page.marginsMm!;
    expect(m.top).toBeCloseTo(5, 0);
    expect(m.left).toBeCloseTo(10, 0);
    expect(m.right).toBeCloseTo(50, 0);
    expect(m.bottom).toBeCloseTo(25, 0);
  });

  it('cada página do PDF vira uma etiqueta, e as cópias valem para todas', async () => {
    const pdf = makePdf(60, 40, [[{ x: 5, y: 5, w: 10, h: 10 }], [{ x: 20, y: 20, w: 10, h: 10 }]]);
    const r = await renderJob(pdf, { ...settings, copies: 3 });
    expect(r.pages).toHaveLength(2);
    for (const p of r.pages) {
      expect(p.widthMm).toBeCloseTo(60, 0);
      expect(p.heightMm).toBeCloseTo(40, 0);
      expect(p.copies).toBe(3);
    }
  });

  it('avisa quando a página é maior que a etiqueta no rolo', async () => {
    const pdf = makePdf(100, 70, [[{ x: 10, y: 10, w: 20, h: 20 }]]);
    const r = await renderJob(pdf, settings);
    expect(r.warnings).toEqual([
      'A página mede 100 × 70 mm e não cabe na etiqueta de 100 × 50 mm; o driver cortaria o excesso ou o levaria para a etiqueta seguinte',
    ]);
  });

  it('avisa sobre áreas em cinza, que a cabeça térmica não imprime', async () => {
    const pdf = makePdf(100, 50, [[{ x: 10, y: 10, w: 40, h: 20, gray: 0.6 }]]);
    const r = await renderJob(pdf, settings);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/^Há áreas em tons de cinza/);
    // Cinza claro (60%) fica branco no limiar de 50%.
    expect(r.pages[0]!.marginsMm).toBeNull();
  });

  it('lê o PNG a 203 dpi: cada pixel vira um ponto da Argox', async () => {
    const png = await makePng(400, 200, { x: 40, y: 16, w: 100, h: 50 });
    const r = await renderJob(png, settings);
    expect(r.language).toBe('imagem');
    expect(r.warnings).toEqual([]);
    expect(r.pages[0]).toMatchObject({ widthDots: 400, heightDots: 200 });
    expect(r.pages[0]!.marginsMm).toMatchObject({ top: 2, left: 5 });
  });

  it('redimensiona a imagem pelo tamanho físico quando a impressora tem outra resolução', async () => {
    const png = await makePng(406, 203, { x: 0, y: 0, w: 203, h: 203 });
    const at300 = await renderJob(png, { ...settings, dpi: 300 });
    expect(at300.pages[0]).toMatchObject({ widthDots: 600, heightDots: 300 });
    expect(at300.pages[0]!.widthMm).toBeCloseTo(50.8, 1);

    const hiRes = await renderJob(png, { ...settings, imageDpi: 406 });
    expect(hiRes.pages[0]).toMatchObject({ widthDots: 203, heightDots: 102 });
  });

  it('transforma um arquivo que não abre em aviso, não em erro', async () => {
    const r = await renderJob(Buffer.from('%PDF-1.4\nisto não é um PDF de verdade'), settings);
    expect(r.language).toBe('pdf');
    expect(r.pages).toEqual([]);
    expect(r.warnings[0]).toMatch(/^Não foi possível abrir o PDF/);
  });
});

describe('API com PDF e imagem', () => {
  let app: FastifyInstance;
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'impressora-test-'));
    const settingsStore = new SettingsStore(dir);
    const store = new JobStore(dir, 10);
    await settingsStore.init();
    await store.init();
    app = await buildApp({ store, settings: settingsStore, driver: new MockPrinterDriver() });
  });

  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('recebe o PDF cru, guarda o arquivo e não deixa reenviar sem driver', async () => {
    const pdf = makePdf(100, 50, [[{ x: 10, y: 5, w: 40, h: 20 }]]);
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs?name=Rótulo%20personalizado',
      headers: { 'content-type': 'application/pdf' },
      payload: pdf,
    });
    expect(res.statusCode).toBe(201);
    const { job } = res.json();
    expect(job).toMatchObject({ language: 'pdf', name: 'Rótulo personalizado', warnings: [] });

    const detail = await app.inject({ method: 'GET', url: `/api/jobs/${job.id}` });
    expect(detail.json()).toMatchObject({ code: null, file: { kind: 'pdf', format: 'pdf' } });

    const raw = await app.inject({ method: 'GET', url: job.links.raw });
    expect(raw.headers['content-type']).toBe('application/pdf');
    expect(raw.headers['content-disposition']).toContain(`${job.id}.pdf`);

    const forward = await app.inject({
      method: 'POST',
      url: `/api/jobs/${job.id}/forward`,
      payload: { printer: 'Argox' },
    });
    expect(forward.statusCode).toBe(422);
  });

  it('aceita a imagem em base64, também como data URL, com as cópias', async () => {
    const png = await makePng(400, 200, { x: 40, y: 16, w: 100, h: 50 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: { base64: `data:image/png;base64,${png.toString('base64')}`, copies: 2 },
    });
    expect(res.statusCode).toBe(201);
    const { job } = res.json();
    expect(job.language).toBe('imagem');
    expect(job.pages[0]).toMatchObject({ widthDots: 400, heightDots: 200, copies: 2 });

    // Renderizar de novo a 300 dpi mantém as cópias e redimensiona a imagem.
    const again = await app.inject({
      method: 'POST',
      url: `/api/jobs/${job.id}/render`,
      payload: { dpi: 300 },
    });
    expect(again.json().job.pages[0]).toMatchObject({ widthDots: 591, copies: 2 });
  });

  it('exige code ou base64, um dos dois', async () => {
    const none = await app.inject({ method: 'POST', url: '/api/render', payload: {} });
    expect(none.statusCode).toBe(400);
    const both = await app.inject({
      method: 'POST',
      url: '/api/render',
      payload: { code: '^XA^XZ', base64: 'AAAA' },
    });
    expect(both.statusCode).toBe(400);
  });
});
