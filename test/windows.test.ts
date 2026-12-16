import { describe, expect, it } from 'vitest';
import { defaultDataDir } from '../src/config.js';
import { resolveDriverKind } from '../src/drivers/index.js';
import {
  WindowsPrinterDriver,
  parseWindowsJobs,
  parseWindowsPrinters,
  type PowerShellRunner,
} from '../src/drivers/windows.js';

describe('parsers do Windows', () => {
  it('lê impressoras, status e a padrão', () => {
    const out = JSON.stringify([
      { name: 'Argox OS-214', isDefault: true, status: 3, offline: false },
      { name: 'Zebra', isDefault: false, status: 4, offline: false },
      { name: 'Antiga', isDefault: false, status: 3, offline: true },
      { name: 'Estranha', isDefault: false, status: 1, offline: false },
    ]);
    expect(parseWindowsPrinters(out)).toEqual([
      { name: 'Argox OS-214', status: 'idle', isDefault: true },
      { name: 'Zebra', status: 'printing', isDefault: false },
      { name: 'Antiga', status: 'disabled', isDefault: false },
      { name: 'Estranha', status: 'unknown', isDefault: false },
    ]);
  });

  it('aceita saída vazia e objeto único', () => {
    expect(parseWindowsPrinters('')).toEqual([]);
    expect(
      parseWindowsPrinters('{"name":"A","isDefault":false,"status":3,"offline":false}'),
    ).toEqual([{ name: 'A', status: 'idle', isDefault: false }]);
  });

  it('lê trabalhos', () => {
    const out = JSON.stringify([
      {
        printer: 'Argox',
        job: 7,
        user: 'luis',
        size: 120,
        submitted: '2026-12-16T17:00:00.0000000Z',
      },
      { printer: 'Zebra', job: 2, user: null, size: null, submitted: null },
    ]);
    expect(parseWindowsJobs(out)).toEqual([
      {
        id: 'Argox-7',
        printer: 'Argox',
        user: 'luis',
        sizeBytes: 120,
        submittedAt: '2026-12-16T17:00:00.0000000Z',
      },
      { id: 'Zebra-2', printer: 'Zebra' },
    ]);
  });
});

describe('WindowsPrinterDriver', () => {
  const printers = JSON.stringify([
    { name: 'Argox-OS 214', isDefault: true, status: 3, offline: false },
  ]);

  it('envia em modo raw, com os valores em variáveis de ambiente', async () => {
    const calls: { script: string; env?: Record<string, string> }[] = [];
    const run: PowerShellRunner = async (script, env) => {
      calls.push({ script, env });
      if (script.includes('Win32_Printer')) return printers;
      if (script.includes('ImpressoraRaw')) return '[41,42]';
      throw new Error('script inesperado');
    };
    const job = await new WindowsPrinterDriver(run).print('Argox-OS 214', 'C:\\Temp\\job.bin', {
      raw: true,
      copies: 2,
      title: 'Teste',
    });
    expect(job.id).toBe('Argox-OS 214-41');
    expect(calls.at(-1)?.env).toEqual({
      IMPRESSORA_IMPRESSORA: 'Argox-OS 214',
      IMPRESSORA_ARQUIVO: 'C:\\Temp\\job.bin',
      IMPRESSORA_TITULO: 'Teste',
      IMPRESSORA_COPIAS: '2',
    });
    // O nome da impressora nunca entra no texto do script.
    expect(calls.at(-1)?.script).not.toContain('Argox');
  });

  it('recusa impressora que não existe', async () => {
    const run: PowerShellRunner = async () => printers;
    await expect(
      new WindowsPrinterDriver(run).print('Zebra', 'x.bin', { raw: true }),
    ).rejects.toThrow('não encontrada');
  });

  it('cancela pelo número, mesmo com hífen no nome', async () => {
    let env: Record<string, string> | undefined;
    const run: PowerShellRunner = async (_script, e) => {
      env = e;
      return '';
    };
    await new WindowsPrinterDriver(run).cancelJob('Argox-OS 214-41');
    expect(env).toEqual({ IMPRESSORA_IMPRESSORA: 'Argox-OS 214', IMPRESSORA_TRABALHO: '41' });
  });
});

describe('escolha do sistema', () => {
  it('"auto" usa o spool no Windows e o CUPS no Linux e no Mac', () => {
    expect(resolveDriverKind('auto', 'win32')).toBe('windows');
    expect(resolveDriverKind('auto', 'darwin')).toBe('cups');
    expect(resolveDriverKind('auto', 'linux')).toBe('cups');
    expect(resolveDriverKind('mock', 'win32')).toBe('mock');
  });

  it('pasta de dados padrão de cada sistema', () => {
    expect(defaultDataDir('linux', {}, '/home/ana')).toBe(
      '/home/ana/.local/share/impressora-virtual',
    );
    expect(defaultDataDir('darwin', {}, '/Users/ana')).toBe(
      '/Users/ana/Library/Application Support/impressora-virtual',
    );
    expect(defaultDataDir('win32', { LOCALAPPDATA: 'L' }, 'H')).toMatch(
      /^L[\\/]impressora-virtual$/,
    );
  });
});

// No CI do Windows, conversa com o spool de verdade (o runner tem "Microsoft Print to PDF").
describe.runIf(process.platform === 'win32')('WindowsPrinterDriver no Windows de verdade', () => {
  it('lista impressoras e trabalhos pelo PowerShell', { timeout: 60_000 }, async () => {
    const driver = new WindowsPrinterDriver();
    const printers = await driver.listPrinters();
    expect(printers.length).toBeGreaterThan(0);
    expect(Array.isArray(await driver.listJobs())).toBe(true);
  });
});
