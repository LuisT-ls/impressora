import type { PreviewItem } from './move';

export type { CoordRef, FieldRef, PreviewItem } from './move';
export type CommandLanguage = 'zpl' | 'ppla' | 'pplb';
/** PDF e imagem chegam prontos e a impressora virtual os desenha como o driver faria. */
export type Language = CommandLanguage | 'pdf' | 'imagem';
export type LanguageSetting = CommandLanguage | 'auto';

export interface Settings {
  language: LanguageSetting;
  dpi: 152 | 203 | 300 | 600;
  widthMm: number;
  heightMm: number;
}

export interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface JobPage {
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  copies: number;
  /** Papel em branco até cada borda; null se saiu em branco (ausente em impressões antigas). */
  marginsMm?: Sides | null;
  /** Códigos de barras conferidos com um leitor (ausente em impressões antigas). */
  barcodes?: BarcodeCheck[];
}

export interface BarcodeCheck {
  name: string;
  text: string;
  read: boolean;
}

/**
 * Resumo da leitura dos códigos de barras para a legenda, com a lista completa na dica.
 * No código, conta quantos o leitor leu; em PDF e imagem, mostra quantos encontrou.
 */
export function barcodeSummary(
  barcodes: BarcodeCheck[] | undefined,
  isFile: boolean,
): { text: string; title: string; ok: boolean } | null {
  if (!barcodes || barcodes.length === 0) return null;
  const title = barcodes.map((b) => `${b.read ? '✓' : '✗'} ${b.name}: ${b.text}`).join('\n');
  const n = barcodes.length;
  if (isFile) {
    return {
      text: n === 1 ? '1 código de barras lido' : `${n} códigos de barras lidos`,
      title,
      ok: true,
    };
  }
  const read = barcodes.filter((b) => b.read).length;
  const text =
    n === 1
      ? read
        ? 'Código de barras lido'
        : 'Código de barras não lido'
      : `${read} de ${n} códigos de barras lidos`;
  return { text, title, ok: read === n };
}

export interface Job {
  id: string;
  createdAt: string;
  source: 'porta-raw' | 'api' | 'mcp' | 'editor';
  client?: string;
  name?: string;
  bytes: number;
  language: Language;
  settings: Settings & { imageDpi?: number; copies?: number };
  pages: JobPage[];
  warnings: string[];
  links: { raw: string; pages: string[] };
}

export interface RenderPreview {
  language: Language;
  warnings: string[];
  pages: (JobPage & { png: string; items: PreviewItem[] })[];
}

export interface Printer {
  name: string;
  status: string;
  isDefault: boolean;
}

export type ByteEncoding = 'utf8' | 'cp850' | 'cp1252';

export const ENCODING_LABELS: Record<ByteEncoding, string> = {
  utf8: 'UTF-8',
  cp850: 'CP850 (DOS, padrão do PPLA e do ZPL sem ^CI28)',
  cp1252: 'Windows-1252',
};

export const LANGUAGE_LABELS: Record<LanguageSetting, string> = {
  auto: 'Detectar automaticamente',
  zpl: 'ZPL (Zebra)',
  ppla: 'PPLA (Argox)',
  pplb: 'PPLB / EPL',
};

export const SOURCE_LABELS: Record<Job['source'], string> = {
  'porta-raw': 'Porta RAW',
  api: 'API',
  mcp: 'IA (MCP)',
  editor: 'Editor',
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init.headers } : init?.headers,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Erro ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface VersionInfo {
  current: string;
  latest: string | null;
  newer: boolean;
  releaseUrl: string | null;
  updateGuide: string;
}

export const api = {
  health: () => request<{ status: string; rawPort: number; jobs: number }>('/api/health'),
  version: () => request<VersionInfo>('/api/version'),
  settings: () => request<Settings>('/api/settings'),
  saveSettings: (s: Partial<Settings>) =>
    request<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(s) }),
  jobs: () => request<{ jobs: Job[] }>('/api/jobs').then((r) => r.jobs),
  job: (id: string) =>
    request<{
      job: Job;
      /** null quando a impressão é um PDF ou imagem. */
      code: string | null;
      encoding: string | null;
      file: { kind: 'pdf' | 'imagem'; format: string } | null;
    }>(`/api/jobs/${id}`),
  /** Envia um PDF ou imagem como a impressora o receberia pelo driver. */
  uploadFile: (file: File, s: Settings) => {
    const query = new URLSearchParams({
      name: file.name,
      source: 'editor',
      dpi: String(s.dpi),
      widthMm: String(s.widthMm),
      heightMm: String(s.heightMm),
    });
    return request<{ job: Job }>(`/api/jobs?${query}`, {
      method: 'POST',
      body: file,
      headers: { 'content-type': file.type || 'application/octet-stream' },
    }).then((r) => r.job);
  },
  createJob: (
    body: {
      code: string;
      name?: string;
      source?: 'editor';
      encoding?: ByteEncoding;
    } & Partial<Settings>,
  ) =>
    request<{ job: Job }>('/api/jobs', { method: 'POST', body: JSON.stringify(body) }).then(
      (r) => r.job,
    ),
  render: (body: { code: string; encoding?: ByteEncoding } & Partial<Settings>) =>
    request<RenderPreview>('/api/render', { method: 'POST', body: JSON.stringify(body) }),
  rerender: (id: string, s: Partial<Settings>) =>
    request<{ job: Job }>(`/api/jobs/${id}/render`, {
      method: 'POST',
      body: JSON.stringify(s),
    }).then((r) => r.job),
  remove: (id: string) => request<void>(`/api/jobs/${id}`, { method: 'DELETE' }),
  clear: () => request<void>('/api/jobs', { method: 'DELETE' }),
  printers: () => request<{ driver: string; printers: Printer[] }>('/api/printers'),
  forward: (id: string, printer: string) =>
    request<{ printed: { id: string } }>(`/api/jobs/${id}/forward`, {
      method: 'POST',
      body: JSON.stringify({ printer }),
    }),
};

export interface LiveHandlers {
  added: (job: Job) => void;
  updated: (job: Job) => void;
  removed: (id: string) => void;
  cleared: () => void;
  connection: (online: boolean) => void;
}

/** Recebe as impressões ao vivo. O EventSource reconecta sozinho se o servidor cair. */
export function subscribe(h: LiveHandlers): () => void {
  const es = new EventSource('/api/events');
  es.addEventListener('hello', () => h.connection(true));
  es.addEventListener('added', (e) => h.added(JSON.parse((e as MessageEvent).data) as Job));
  es.addEventListener('updated', (e) => h.updated(JSON.parse((e as MessageEvent).data) as Job));
  es.addEventListener('removed', (e) =>
    h.removed((JSON.parse((e as MessageEvent).data) as { id: string }).id),
  );
  es.addEventListener('cleared', () => h.cleared());
  es.onerror = () => h.connection(false);
  return () => es.close();
}

/** Mostra caracteres de controle (STX, ESC...) de forma legível no código. */
export function showControlChars(code: string): string {
  const names: Record<number, string> = { 1: 'SOH', 2: 'STX', 3: 'ETX', 27: 'ESC', 0: 'NUL' };
  return code.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, (c) => {
    const n = c.charCodeAt(0);
    return `<${names[n] ?? `0x${n.toString(16).padStart(2, '0')}`}>`;
  });
}

/** Faz o caminho inverso: <STX> digitado no editor vira o byte 0x02. */
export function parseControlChars(code: string): string {
  const names: Record<string, number> = { SOH: 1, STX: 2, ETX: 3, ESC: 27, NUL: 0 };
  return code.replace(/<(SOH|STX|ETX|ESC|NUL|0x[0-9a-fA-F]{2})>/g, (_, n: string) =>
    String.fromCharCode(n.startsWith('0x') ? Number.parseInt(n.slice(2), 16) : names[n]!),
  );
}

const mmFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** Medidas no formato brasileiro: 101,6 × 50,8 mm. */
export function formatSize(widthMm: number, heightMm: number): string {
  return `${mmFormat.format(widthMm)} × ${mmFormat.format(heightMm)} mm`;
}

/** Nome de cada tipo de item da etiqueta, para a prévia. */
export const KIND_LABELS: Record<string, string> = {
  text: 'Texto',
  box: 'Caixa',
  ellipse: 'Elipse',
  diagonal: 'Linha diagonal',
  line: 'Linha',
  bitmap: 'Imagem',
  linear: 'Código de barras',
  matrix: 'Código 2D',
};

/** Nome curto da linguagem para listas e legendas: ZPL, PPLA, PPLB. */
export const LANGUAGE_SHORT: Record<Language, string> = {
  zpl: 'ZPL',
  ppla: 'PPLA',
  pplb: 'PPLB',
  pdf: 'PDF',
  imagem: 'Imagem',
};

/** Nome completo do que a impressão era, para o cabeçalho de uma impressão. */
export const JOB_LANGUAGE_LABELS: Record<Language, string> = {
  zpl: 'ZPL (Zebra)',
  ppla: 'PPLA (Argox)',
  pplb: 'PPLB / EPL',
  pdf: 'PDF, pelo driver',
  imagem: 'Imagem, pelo driver',
};

/** É um arquivo pronto (PDF ou imagem), que só sai certo pelo driver da impressora? */
export function isFileJob(job: Pick<Job, 'language'>): boolean {
  return job.language === 'pdf' || job.language === 'imagem';
}

/** Muda quando a impressão é renderizada de novo, para o navegador buscar o PNG novo. */
export function renderVersion(job: Job): string {
  const s = job.settings;
  return `${s.dpi}-${s.language}-${s.widthMm}-${s.heightMm}-${job.language}`;
}

export function jobTitle(job: Job): string {
  return job.name || `Impressão ${job.id.slice(-6)}`;
}
