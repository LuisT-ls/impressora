import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NotFoundError, PrinterCommandError } from '../errors.js';
import type { PrintJob, PrintOptions, Printer, PrinterDriver, PrinterStatus } from './types.js';

const execFileAsync = promisify(execFile);

/**
 * Roda um script do PowerShell e devolve o que ele escreveu na saída.
 * Os valores vindos do usuário (nome da impressora, caminho do arquivo) vão em variáveis de
 * ambiente, nunca dentro do texto do script.
 */
export type PowerShellRunner = (script: string, env?: Record<string, string>) => Promise<string>;

export const runPowerShell: PowerShellRunner = async (script, env = {}) => {
  // Saída em UTF-8, para nomes de impressoras com acento; erros param o script.
  const full = `$ErrorActionPreference = 'Stop'\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${script}`;
  const { stdout } = await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      Buffer.from(full, 'utf16le').toString('base64'),
    ],
    { env: { ...process.env, ...env }, timeout: 30_000, windowsHide: true },
  );
  return stdout;
};

const LIST_PRINTERS = `
$lista = @(Get-CimInstance Win32_Printer | ForEach-Object {
  [pscustomobject]@{ name = $_.Name; isDefault = [bool]$_.Default; status = [int]$_.PrinterStatus; offline = [bool]$_.WorkOffline }
})
ConvertTo-Json -InputObject $lista -Compress
`;

const LIST_JOBS = `
$lista = @(Get-CimInstance Win32_PrintJob | ForEach-Object {
  [pscustomobject]@{
    printer = ($_.Name -replace ',\\s*\\d+$', '')
    job = [int]$_.JobId
    user = $_.Owner
    size = [long]$_.Size
    submitted = $(if ($_.TimeSubmitted) { $_.TimeSubmitted.ToUniversalTime().ToString('o') } else { $null })
  }
})
ConvertTo-Json -InputObject $lista -Compress
`;

const CANCEL_JOB = `Remove-PrintJob -PrinterName $env:IMPRESSORA_IMPRESSORA -ID ([int]$env:IMPRESSORA_TRABALHO)`;

/** Envia os bytes sem conversão (tipo de dados RAW), pela API de spool do Windows. */
const PRINT_RAW = `
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class ImpressoraRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DocInfo { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In] DocInfo info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] data, int count, out int written);
  public static int Send(string printer, string title, byte[] data) {
    IntPtr handle;
    if (!OpenPrinter(printer, out handle, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
    try {
      int job = StartDocPrinter(handle, 1, new DocInfo { pDocName = title, pDataType = "RAW" });
      if (job == 0) throw new Win32Exception(Marshal.GetLastWin32Error());
      try {
        StartPagePrinter(handle);
        int written;
        if (!WritePrinter(handle, data, data.Length, out written) || written != data.Length)
          throw new Win32Exception(Marshal.GetLastWin32Error());
        EndPagePrinter(handle);
      } finally { EndDocPrinter(handle); }
      return job;
    } finally { ClosePrinter(handle); }
  }
}
'@
$dados = [IO.File]::ReadAllBytes($env:IMPRESSORA_ARQUIVO)
$ids = @(for ($i = 0; $i -lt [int]$env:IMPRESSORA_COPIAS; $i++) {
  [ImpressoraRaw]::Send($env:IMPRESSORA_IMPRESSORA, $env:IMPRESSORA_TITULO, $dados)
})
ConvertTo-Json -InputObject $ids -Compress
`;

interface RawPrinter {
  name: string;
  isDefault: boolean;
  status: number;
  offline: boolean;
}

interface RawJob {
  printer: string;
  job: number;
  user?: string | null;
  size?: number | null;
  submitted?: string | null;
}

/** Status do Win32_Printer: 3 = ocioso, 4 = imprimindo, 6 = parado, 7 = offline. */
function printerStatus(status: number, offline: boolean): PrinterStatus {
  if (offline || status === 6 || status === 7) return 'disabled';
  if (status === 3) return 'idle';
  if (status === 4) return 'printing';
  return 'unknown';
}

/** O PowerShell devolve "" quando não há saída; trata como lista vazia. */
function parseList<T>(stdout: string): T[] {
  const text = stdout.trim();
  if (!text) return [];
  const value: unknown = JSON.parse(text);
  return (Array.isArray(value) ? value : [value]) as T[];
}

export function parseWindowsPrinters(stdout: string): Printer[] {
  return parseList<RawPrinter>(stdout).map((p) => ({
    name: p.name,
    status: printerStatus(p.status, p.offline),
    isDefault: p.isDefault,
  }));
}

export function parseWindowsJobs(stdout: string): PrintJob[] {
  return parseList<RawJob>(stdout).map((j) => ({
    id: `${j.printer}-${j.job}`,
    printer: j.printer,
    ...(j.user ? { user: j.user } : {}),
    ...(j.size != null ? { sizeBytes: j.size } : {}),
    ...(j.submitted ? { submittedAt: j.submitted } : {}),
  }));
}

function commandError(error: unknown): string {
  if (error && typeof error === 'object' && 'stderr' in error && error.stderr) {
    return String(error.stderr).trim();
  }
  return error instanceof Error ? error.message : String(error);
}

/** Driver para o Windows: usa o PowerShell, que já vem instalado, sem nada a mais. */
export class WindowsPrinterDriver implements PrinterDriver {
  readonly name = 'windows';

  constructor(private readonly run: PowerShellRunner = runPowerShell) {}

  async listPrinters(): Promise<Printer[]> {
    try {
      return parseWindowsPrinters(await this.run(LIST_PRINTERS));
    } catch (error) {
      throw new PrinterCommandError(`Falha ao listar impressoras: ${commandError(error)}`);
    }
  }

  async print(printer: string, filePath: string, options: PrintOptions = {}): Promise<PrintJob> {
    const printers = await this.listPrinters();
    if (!printers.some((p) => p.name === printer)) {
      throw new NotFoundError(`Impressora "${printer}" não encontrada`);
    }
    if (!options.raw) {
      // Só o envio raw existe hoje (é o único que a API usa); um PDF precisaria do driver.
      throw new PrinterCommandError('No Windows, o envio daqui é só em modo raw');
    }
    let stdout: string;
    try {
      stdout = await this.run(PRINT_RAW, {
        IMPRESSORA_IMPRESSORA: printer,
        IMPRESSORA_ARQUIVO: filePath,
        IMPRESSORA_TITULO: options.title ?? 'impressora-virtual',
        IMPRESSORA_COPIAS: String(options.copies ?? 1),
      });
    } catch (error) {
      throw new PrinterCommandError(`Falha ao enviar trabalho: ${commandError(error)}`);
    }
    const ids = parseList<number>(stdout);
    const first = ids[0];
    if (first === undefined) {
      throw new PrinterCommandError(`Resposta inesperada do Windows: ${stdout.trim()}`);
    }
    return { id: `${printer}-${first}`, printer, submittedAt: new Date().toISOString() };
  }

  async listJobs(printer?: string): Promise<PrintJob[]> {
    let jobs: PrintJob[];
    try {
      jobs = parseWindowsJobs(await this.run(LIST_JOBS));
    } catch (error) {
      throw new PrinterCommandError(`Falha ao listar trabalhos: ${commandError(error)}`);
    }
    return printer ? jobs.filter((j) => j.printer === printer) : jobs;
  }

  async cancelJob(jobId: string): Promise<void> {
    // O id é "<impressora>-<número>"; o nome da impressora pode ter hífens.
    const match = /^(.+)-(\d+)$/.exec(jobId);
    if (!match) throw new NotFoundError(`Trabalho "${jobId}" não encontrado`);
    const [, printer = '', num = ''] = match;
    try {
      await this.run(CANCEL_JOB, { IMPRESSORA_IMPRESSORA: printer, IMPRESSORA_TRABALHO: num });
    } catch (error) {
      const message = commandError(error);
      if (/no.*found|não.*encontr|ObjectNotFound|does not exist/i.test(message)) {
        throw new NotFoundError(`Trabalho "${jobId}" não encontrado`);
      }
      throw new PrinterCommandError(`Falha ao cancelar trabalho: ${message}`);
    }
  }
}
