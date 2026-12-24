import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NotFoundError } from '../errors.js';
import { renderJob, type BarcodeCheck, type Language, type SidesMm } from '../render/index.js';
import type { JobSettings } from './settings.js';

export type JobSource = 'porta-raw' | 'api' | 'mcp' | 'editor';

export interface JobPage {
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  copies: number;
  /** Papel em branco até cada borda (ausente em impressões antigas). */
  marginsMm?: SidesMm | null;
  /** Quanto o desenho passa de cada borda (ausente em impressões antigas). */
  overflowMm?: SidesMm;
  /** Códigos de barras conferidos com um leitor (ausente em impressões antigas). */
  barcodes?: BarcodeCheck[];
}

export interface Job {
  id: string;
  createdAt: string;
  source: JobSource;
  /** Quem enviou (ex.: endereço do cliente TCP). */
  client?: string;
  name?: string;
  bytes: number;
  language: Language;
  settings: JobSettings;
  pages: JobPage[];
  warnings: string[];
}

export interface NewJob {
  source: JobSource;
  client?: string;
  name?: string;
}

export interface JobStoreEvents {
  added: [Job];
  updated: [Job];
  removed: [string];
  cleared: [];
}

function newId(): string {
  // Ordenável pelo horário de criação.
  return `${Date.now().toString(36).padStart(9, '0')}-${randomBytes(3).toString('hex')}`;
}

/** Histórico de impressões: dados brutos, PNG de cada página e metadados em disco. */
export class JobStore extends EventEmitter<JobStoreEvents> {
  private readonly jobs = new Map<string, Job>();
  private readonly dir: string;

  constructor(
    dataDir: string,
    private readonly maxJobs: number,
  ) {
    super();
    this.dir = join(dataDir, 'jobs');
  }

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const entries = await readdir(this.dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const job = JSON.parse(
          await readFile(join(this.dir, entry.name, 'job.json'), 'utf8'),
        ) as Job;
        this.jobs.set(job.id, job);
      } catch {
        // Pasta incompleta (ex.: processo interrompido): ignora.
      }
    }
  }

  list(): Job[] {
    return [...this.jobs.values()].sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  get(id: string): Job {
    const job = this.jobs.get(id);
    if (!job) throw new NotFoundError(`Impressão "${id}" não encontrada`);
    return job;
  }

  async add(data: Buffer, meta: NewJob, settings: JobSettings): Promise<Job> {
    const id = newId();
    const jobDir = join(this.dir, id);
    await mkdir(jobDir, { recursive: true });
    await writeFile(join(jobDir, 'raw.bin'), data);
    const job = await this.renderInto(
      {
        id,
        createdAt: new Date().toISOString(),
        ...meta,
        bytes: data.length,
        language: 'zpl',
        settings,
        pages: [],
        warnings: [],
      },
      data,
    );
    this.jobs.set(id, job);
    this.emit('added', job);
    await this.prune();
    return job;
  }

  async rerender(id: string, settings: JobSettings): Promise<Job> {
    const job = this.get(id);
    const updated = await this.renderInto({ ...job, settings }, await this.raw(id));
    this.jobs.set(id, updated);
    this.emit('updated', updated);
    return updated;
  }

  async raw(id: string): Promise<Buffer> {
    this.get(id);
    return readFile(join(this.dir, id, 'raw.bin'));
  }

  async page(id: string, index: number): Promise<Buffer> {
    const job = this.get(id);
    if (index < 1 || index > job.pages.length) {
      throw new NotFoundError(`A impressão "${id}" não tem a página ${index}`);
    }
    return readFile(join(this.dir, id, `page-${index}.png`));
  }

  async remove(id: string): Promise<void> {
    this.get(id);
    this.jobs.delete(id);
    await rm(join(this.dir, id), { recursive: true, force: true });
    this.emit('removed', id);
  }

  async clear(): Promise<void> {
    const ids = [...this.jobs.keys()];
    this.jobs.clear();
    await Promise.all(ids.map((id) => rm(join(this.dir, id), { recursive: true, force: true })));
    this.emit('cleared');
  }

  private async renderInto(job: Job, data: Buffer): Promise<Job> {
    const jobDir = join(this.dir, job.id);
    const result = await renderJob(data, job.settings);
    // Apaga páginas antigas de uma renderização anterior.
    for (const name of await readdir(jobDir)) {
      if (name.startsWith('page-')) await rm(join(jobDir, name), { force: true });
    }
    await Promise.all(
      result.pages.map((p, i) => writeFile(join(jobDir, `page-${i + 1}.png`), p.png)),
    );
    const rendered: Job = {
      ...job,
      language: result.language,
      pages: result.pages.map(({ png: _png, items: _items, ...page }) => page),
      warnings: result.warnings,
    };
    await writeFile(join(jobDir, 'job.json'), JSON.stringify(rendered, null, 2));
    return rendered;
  }

  private async prune(): Promise<void> {
    const all = this.list();
    for (const job of all.slice(this.maxJobs)) await this.remove(job.id);
  }
}
