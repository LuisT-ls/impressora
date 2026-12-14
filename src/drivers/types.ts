export type PrinterStatus = 'idle' | 'printing' | 'disabled' | 'unknown';

export interface Printer {
  name: string;
  status: PrinterStatus;
  isDefault: boolean;
}

export interface PrintJob {
  id: string;
  printer: string;
  user?: string;
  sizeBytes?: number;
  submittedAt?: string;
}

export interface PrintOptions {
  copies?: number;
  title?: string;
  /** Envia os bytes sem conversão (comandos ZPL/PPLA/PPLB direto para a impressora). */
  raw?: boolean;
}

/**
 * Abstração sobre o sistema de impressão. A API só conversa com esta interface,
 * o que permite trocar CUPS por um driver em memória em desenvolvimento e testes.
 */
export interface PrinterDriver {
  readonly name: string;
  listPrinters(): Promise<Printer[]>;
  print(printer: string, filePath: string, options?: PrintOptions): Promise<PrintJob>;
  listJobs(printer?: string): Promise<PrintJob[]>;
  cancelJob(jobId: string): Promise<void>;
}
