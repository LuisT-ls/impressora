import { describe, expect, it } from 'vitest';
import {
  CupsPrinterDriver,
  parseDefaultPrinter,
  parseJobs,
  parsePrinters,
  parseRequestId,
  type CommandRunner,
} from '../src/drivers/cups.js';

describe('parsers do CUPS', () => {
  it('lê impressoras e status do lpstat -p', () => {
    const out = [
      'printer HP_LaserJet is idle.  enabled since Mon 14 Dec 2026 10:00:00 AM UTC',
      'printer Epson now printing Epson-7.  enabled since Mon 14 Dec 2026 10:00:00 AM UTC',
      'printer Antiga disabled since Mon 14 Dec 2026 10:00:00 AM UTC -',
      '\treason unknown',
    ].join('\n');
    expect(parsePrinters(out, 'Epson')).toEqual([
      { name: 'HP_LaserJet', status: 'idle', isDefault: false },
      { name: 'Epson', status: 'printing', isDefault: true },
      { name: 'Antiga', status: 'disabled', isDefault: false },
    ]);
  });

  it('lê a impressora padrão do lpstat -d', () => {
    expect(parseDefaultPrinter('system default destination: HP_LaserJet\n')).toBe('HP_LaserJet');
    expect(parseDefaultPrinter('no system default destination\n')).toBeNull();
  });

  it('lê trabalhos do lpstat -o', () => {
    const out =
      'HP_LaserJet-12          luis              1024   Mon 14 Dec 2026 10:00:00 AM UTC\n';
    expect(parseJobs(out)).toEqual([
      {
        id: 'HP_LaserJet-12',
        printer: 'HP_LaserJet',
        user: 'luis',
        sizeBytes: 1024,
        submittedAt: expect.any(String),
      },
    ]);
  });

  it('lê o id do trabalho na saída do lp', () => {
    expect(parseRequestId('request id is HP_LaserJet-13 (1 file(s))\n')).toBe('HP_LaserJet-13');
    expect(parseRequestId('algo inesperado')).toBeNull();
  });
});

describe('CupsPrinterDriver', () => {
  it('monta os argumentos do lp corretamente', async () => {
    const calls: [string, string[]][] = [];
    const run: CommandRunner = async (command, args) => {
      calls.push([command, args]);
      if (command === 'lpstat' && args[0] === '-p') {
        return { stdout: 'printer HP is idle.  enabled since ...\n', stderr: '' };
      }
      if (command === 'lpstat' && args[0] === '-d') {
        return { stdout: 'system default destination: HP\n', stderr: '' };
      }
      if (command === 'lp') return { stdout: 'request id is HP-1 (1 file(s))\n', stderr: '' };
      throw new Error(`comando inesperado: ${command}`);
    };

    const job = await new CupsPrinterDriver(run).print('HP', '/tmp/arquivo.pdf', {
      copies: 3,
      title: 'Relatório',
    });

    expect(job.id).toBe('HP-1');
    expect(calls.at(-1)).toEqual([
      'lp',
      ['-d', 'HP', '-n', '3', '-t', 'Relatório', '--', '/tmp/arquivo.pdf'],
    ]);
  });

  it('trata "sem impressoras" como lista vazia', async () => {
    const run: CommandRunner = async () => {
      throw Object.assign(new Error('falhou'), { stderr: 'lpstat: No destinations added.' });
    };
    expect(await new CupsPrinterDriver(run).listPrinters()).toEqual([]);
  });
});
