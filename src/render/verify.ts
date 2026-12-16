import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { prepareZXingModule, readBarcodes, type ReadInputBarcodeFormat } from 'zxing-wasm/reader';
import { dotsToMm, type LabelDoc, type ScanExpectation, type ScanFormat } from './model.js';

/** Resultado da conferência de um código de barras da etiqueta. */
export interface BarcodeCheck {
  /** Nome da simbologia para o usuário, ex.: "Code 128". */
  name: string;
  /** O que foi enviado (código) ou o que o leitor leu (PDF e imagem). */
  text: string;
  /** O leitor leu o conteúdo esperado. */
  read: boolean;
}

export const SCAN_NAMES: Record<ScanFormat, string> = {
  Code128: 'Code 128',
  Code39: 'Code 39',
  ITF: '2 de 5 intercalado',
  EAN13: 'EAN-13',
  EAN8: 'EAN-8',
  UPCA: 'UPC-A',
  UPCE: 'UPC-E',
  Code93: 'Code 93',
  Codabar: 'Codabar',
  QRCode: 'QR Code',
  DataMatrix: 'DataMatrix',
  PDF417: 'PDF417',
  Aztec: 'Aztec',
};

/** Formatos pedidos ao leitor. Code39Std: sem o modo estendido, que trocaria "+B" por "b". */
const READ_FORMATS: ReadInputBarcodeFormat[] = [
  'Code128',
  'Code39Std',
  'ITF',
  'EAN13',
  'EAN8',
  'UPCA',
  'UPCE',
  'Code93',
  'Codabar',
  'QRCode',
  'DataMatrix',
  'PDF417',
  'Aztec',
];

/** Converte o formato devolvido pelo leitor no nosso. EAN e UPC formam uma família só. */
function familyOf(format: string): string {
  if (format.startsWith('Code39')) return 'Code39';
  if (format === 'EAN13' || format === 'UPCA' || format === 'UPCE') return 'EANUPC';
  if (format.startsWith('QRCode')) return 'QRCode';
  if (format.startsWith('Aztec')) return 'Aztec';
  return format;
}

/** Barras mais finas que isto costumam falhar em leitores comuns (mm). */
export const MIN_BAR_MM = 0.15;
/** Módulos de códigos 2D menores que isto costumam falhar (mm). */
export const MIN_MODULE_MM = 0.2;

let ready: Promise<void> | null = null;

/** Carrega o leitor (WebAssembly) do próprio pacote, sem buscar nada na internet. */
function loadReader(): Promise<void> {
  ready ??= (async () => {
    const require = createRequire(import.meta.url);
    const wasm = await readFile(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
    const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength);
    await prepareZXingModule({
      overrides: { wasmBinary: wasmBinary as ArrayBuffer },
      fireImmediately: true,
    });
  })();
  return ready;
}

const CONTROL = /[\x00-\x1f\x7f]/g;
const CODABAR_ENDS = /^[A-DTNE*]|[A-DTNE*]$/gi;

/** UPC-E (7 dígitos: sistema + 6) expandido para os 11 dígitos do UPC-A, sem o verificador. */
export function upceToUpca(body: string): string {
  const s = body[0]!;
  const d = body.slice(1);
  const last = d[5]!;
  if (last <= '2') return `${s}${d.slice(0, 2)}${last}0000${d.slice(2, 5)}`;
  if (last === '3') return `${s}${d.slice(0, 3)}00000${d.slice(3, 5)}`;
  if (last === '4') return `${s}${d.slice(0, 4)}00000${d[4]}`;
  return `${s}${d.slice(0, 5)}0000${last}`;
}

/** O texto lido corresponde ao enviado? Aceita um dígito verificador a mais no fim. */
export function matches(expected: ScanExpectation, format: string, read: string): boolean {
  let want = expected.text.replace(CONTROL, '');
  let got = read.replace(CONTROL, '');
  if (expected.format === 'Codabar') {
    want = want.replace(CODABAR_ENDS, '');
    got = got.replace(CODABAR_ENDS, '');
  }
  if (familyOf(format) === 'EANUPC') {
    // O leitor pode devolver UPC-A como EAN-13 (com 0 na frente) e UPC-E expandido.
    const digits = expected.format === 'UPCE' ? upceToUpca(want) : want;
    const candidates = [digits, `0${digits}`, want];
    return candidates.some((c) => got.startsWith(c) && got.length - c.length <= 1);
  }
  return got === want || (got.length === want.length + 1 && got.startsWith(want));
}

const mm = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

function describe(scan: ScanExpectation): string {
  const text = scan.text.replace(CONTROL, '');
  return `${SCAN_NAMES[scan.format]} "${text.length > 40 ? `${text.slice(0, 40)}…` : text}"`;
}

/**
 * Lê os códigos de barras da imagem como um leitor faria e confere com o que foi enviado.
 * Devolve o resultado de cada código e os avisos (não lido, lido diferente, barras finas).
 */
export async function verifyBarcodes(
  label: LabelDoc,
  png: Buffer,
  fromFile: boolean,
): Promise<{ checks: BarcodeCheck[]; warnings: string[] }> {
  const warnings: string[] = [];
  const expected: ScanExpectation[] = [];
  for (const item of label.items) {
    if ((item.kind !== 'linear' && item.kind !== 'matrix') || !item.scan) continue;
    expected.push(item.scan);
    const size =
      item.kind === 'linear'
        ? Math.min(...item.widths)
        : Math.min(item.moduleWidth, item.moduleHeight);
    const sizeMm = dotsToMm(size, label.dpi);
    const min = item.kind === 'linear' ? MIN_BAR_MM : MIN_MODULE_MM;
    if (sizeMm < min) {
      warnings.push(
        `${describe(item.scan)}: ${item.kind === 'linear' ? 'barras' : 'módulos'} de ${mm.format(sizeMm)} mm; abaixo de ${mm.format(min)} mm muitos leitores não conseguem ler. Aumente a largura (no ZPL, ^BY)`,
      );
    }
  }
  if (expected.length === 0 && !fromFile) return { checks: [], warnings };

  await loadReader();
  const found = await readBarcodes(new Uint8Array(png), {
    formats: READ_FORMATS,
    maxNumberOfSymbols: 255,
    textMode: 'Plain',
    tryCode39ExtendedMode: false,
  });
  const results = found.filter((r) => r.isValid);

  if (fromFile) {
    // Sem o código original não dá para saber o que deveria sair: lista o que foi lido.
    const checks = results.map((r) => ({
      name: SCAN_NAMES[familyOf(r.format) as ScanFormat] ?? r.format,
      text: r.text.replace(CONTROL, ''),
      read: true,
    }));
    return { checks, warnings };
  }

  const used = new Set<number>();
  const missing: number[] = [];
  const checks = expected.map((scan, i) => {
    const hit = results.findIndex(
      (r, j) =>
        !used.has(j) &&
        familyOf(r.format) === familyOf(scan.format) &&
        matches(scan, r.format, r.text),
    );
    if (hit >= 0) used.add(hit);
    else missing.push(i);
    return { name: SCAN_NAMES[scan.format], text: scan.text.replace(CONTROL, ''), read: hit >= 0 };
  });

  for (const i of missing) {
    const scan = expected[i]!;
    const family = familyOf(scan.format);
    const others = results.filter((r, j) => !used.has(j) && familyOf(r.format) === family);
    const sameFamilyMissing = missing.filter((k) => familyOf(expected[k]!.format) === family);
    if (others.length === 1 && sameFamilyMissing.length === 1) {
      warnings.push(
        `${describe(scan)}: o leitor leu "${others[0]!.text.replace(CONTROL, '')}", diferente do conteúdo enviado`,
      );
    } else {
      warnings.push(
        `${describe(scan)} não foi lido na prévia: confira se está cortado, encostado em outro desenho ou com barras finas demais`,
      );
    }
  }
  return { checks, warnings };
}
