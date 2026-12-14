import { stat } from 'node:fs/promises';
import { NotFoundError } from '../errors.js';
import type { PrintJob, PrintOptions, Printer, PrinterDriver } from './types.js';

const DEFAULT_PRINTERS: Printer[] = [
  { name: 'Mock_Laser', status: 'idle', isDefault: true },
  { name: 'Mock_Jato_de_Tinta', status: 'idle', isDefault: false },
];

/** Driver em memória: não imprime nada, só registra os trabalhos. */
export class MockPrinterDriver implements PrinterDriver {
  readonly name = 'mock';
  private readonly jobs = new Map<string, PrintJob>();
  private nextId = 1;

  constructor(private readonly printers: Printer[] = DEFAULT_PRINTERS) {}

  async listPrinters(): Promise<Printer[]> {
    return this.printers.map((p) => ({ ...p }));
  }

  async print(printer: string, filePath: string, _options?: PrintOptions): Promise<PrintJob> {
    if (!this.printers.some((p) => p.name === printer)) {
      throw new NotFoundError(`Impressora "${printer}" não encontrada`);
    }
    const { size } = await stat(filePath);
    const job: PrintJob = {
      id: `${printer}-${this.nextId++}`,
      printer,
      user: 'mock',
      sizeBytes: size,
      submittedAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    return { ...job };
  }

  async listJobs(printer?: string): Promise<PrintJob[]> {
    return [...this.jobs.values()]
      .filter((j) => printer === undefined || j.printer === printer)
      .map((j) => ({ ...j }));
  }

  async cancelJob(jobId: string): Promise<void> {
    if (!this.jobs.delete(jobId)) {
      throw new NotFoundError(`Trabalho "${jobId}" não encontrado`);
    }
  }
}
