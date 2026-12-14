import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NotFoundError, PrinterCommandError } from '../errors.js';
import type { PrintJob, PrintOptions, Printer, PrinterDriver, PrinterStatus } from './types.js';

const execFileAsync = promisify(execFile);

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export type CommandRunner = (command: string, args: string[]) => Promise<CommandResult>;

/** Executa os comandos do CUPS com locale fixo, para que a saída seja sempre em inglês. */
export const runCommand: CommandRunner = async (command, args) => {
  const { stdout, stderr } = await execFileAsync(command, args, {
    env: { ...process.env, LANG: 'C', LC_ALL: 'C' },
    timeout: 15_000,
  });
  return { stdout, stderr };
};

export function parsePrinters(lpstatP: string, defaultPrinter: string | null): Printer[] {
  const printers: Printer[] = [];
  for (const line of lpstatP.split('\n')) {
    const match = /^printer (\S+) (.*)$/.exec(line.trim());
    if (!match) continue;
    const [, name = '', rest = ''] = match;
    let status: PrinterStatus = 'unknown';
    if (rest.startsWith('is idle')) status = 'idle';
    else if (rest.startsWith('now printing')) status = 'printing';
    else if (rest.startsWith('disabled')) status = 'disabled';
    printers.push({ name, status, isDefault: name === defaultPrinter });
  }
  return printers;
}

export function parseDefaultPrinter(lpstatD: string): string | null {
  const match = /system default destination:\s*(\S+)/.exec(lpstatD);
  return match?.[1] ?? null;
}

export function parseJobs(lpstatO: string): PrintJob[] {
  const jobs: PrintJob[] = [];
  for (const line of lpstatO.split('\n')) {
    const match = /^(\S+)-(\d+)\s+(\S+)\s+(\d+)\s+(.+)$/.exec(line.trim());
    if (!match) continue;
    const [, printer = '', num = '', user, size = '0', date = ''] = match;
    const parsedDate = new Date(date.trim());
    jobs.push({
      id: `${printer}-${num}`,
      printer,
      user,
      sizeBytes: Number(size),
      submittedAt: Number.isNaN(parsedDate.getTime()) ? date.trim() : parsedDate.toISOString(),
    });
  }
  return jobs;
}

export function parseRequestId(lpOutput: string): string | null {
  return /request id is (\S+)/.exec(lpOutput)?.[1] ?? null;
}

function commandError(error: unknown): string {
  if (error && typeof error === 'object' && 'stderr' in error && error.stderr) {
    return String(error.stderr).trim();
  }
  return error instanceof Error ? error.message : String(error);
}

/** Driver que usa os utilitários de linha de comando do CUPS (lp, lpstat, cancel). */
export class CupsPrinterDriver implements PrinterDriver {
  readonly name = 'cups';

  constructor(private readonly run: CommandRunner = runCommand) {}

  async listPrinters(): Promise<Printer[]> {
    let printersOut: string;
    try {
      printersOut = (await this.run('lpstat', ['-p'])).stdout;
    } catch (error) {
      // Sem impressoras cadastradas o lpstat termina com erro: tratamos como lista vazia.
      if (/no destinations added/i.test(commandError(error))) return [];
      throw new PrinterCommandError(`Falha ao listar impressoras: ${commandError(error)}`);
    }
    let defaultOut = '';
    try {
      defaultOut = (await this.run('lpstat', ['-d'])).stdout;
    } catch {
      // Não ter impressora padrão não é um erro.
    }
    return parsePrinters(printersOut, parseDefaultPrinter(defaultOut));
  }

  async print(printer: string, filePath: string, options: PrintOptions = {}): Promise<PrintJob> {
    const printers = await this.listPrinters();
    if (!printers.some((p) => p.name === printer)) {
      throw new NotFoundError(`Impressora "${printer}" não encontrada`);
    }
    const args = ['-d', printer];
    if (options.copies !== undefined) args.push('-n', String(options.copies));
    if (options.title !== undefined) args.push('-t', options.title);
    if (options.raw) args.push('-o', 'raw');
    args.push('--', filePath);

    let stdout: string;
    try {
      ({ stdout } = await this.run('lp', args));
    } catch (error) {
      throw new PrinterCommandError(`Falha ao enviar trabalho: ${commandError(error)}`);
    }
    const id = parseRequestId(stdout);
    if (!id) throw new PrinterCommandError(`Resposta inesperada do lp: ${stdout.trim()}`);
    return { id, printer, submittedAt: new Date().toISOString() };
  }

  async listJobs(printer?: string): Promise<PrintJob[]> {
    try {
      const { stdout } = await this.run('lpstat', printer ? ['-o', printer] : ['-o']);
      return parseJobs(stdout);
    } catch (error) {
      throw new PrinterCommandError(`Falha ao listar trabalhos: ${commandError(error)}`);
    }
  }

  async cancelJob(jobId: string): Promise<void> {
    try {
      await this.run('cancel', [jobId]);
    } catch (error) {
      const message = commandError(error);
      if (/does not exist|not found|unknown/i.test(message)) {
        throw new NotFoundError(`Trabalho "${jobId}" não encontrado`);
      }
      throw new PrinterCommandError(`Falha ao cancelar trabalho: ${message}`);
    }
  }
}
