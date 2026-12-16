import { createRequire } from 'node:module';

/** Repositório onde as versões são publicadas (GitHub Releases). */
export const REPO = 'LuisT-ls/impressora';

export interface VersionInfo {
  /** Versão instalada (a do package.json). */
  current: string;
  /** Versão mais nova publicada; null se não deu para consultar ou a consulta está desligada. */
  latest: string | null;
  /** Há versão mais nova que a instalada. */
  newer: boolean;
  /** Página da versão mais nova (o que mudou e os arquivos para baixar). */
  releaseUrl: string | null;
  /** Guia de atualização do sistema em que a impressora virtual está rodando. */
  updateGuide: string;
}

export type FetchLatest = () => Promise<{ version: string; url: string } | null>;

/** Versão instalada. O package.json fica um nível acima de src/ e de dist/. */
export function currentVersion(): string {
  const require = createRequire(import.meta.url);
  return (require('../package.json') as { version: string }).version;
}

/** Compara "1.2.3" com "1.10.0" número a número (ignora sufixos como "-beta"). */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .replace(/^v/, '')
      .split('-')[0]!
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

const GUIDES: Partial<Record<NodeJS.Platform, string>> = {
  win32: 'instalar-windows',
  darwin: 'instalar-mac',
};

export function updateGuide(platform: NodeJS.Platform = process.platform): string {
  const doc = GUIDES[platform] ?? 'instalar-ubuntu';
  return `https://github.com/${REPO}/blob/main/docs/${doc}.md#atualizar-para-a-versão-mais-nova`;
}

/** Consulta a versão mais nova publicada no GitHub. Sem internet, devolve null. */
export function githubLatest(repo = REPO, fetchImpl: typeof fetch = fetch): FetchLatest {
  return async () => {
    try {
      const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'impressora-virtual' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { tag_name?: string; html_url?: string };
      if (!body.tag_name) return null;
      return {
        version: body.tag_name.replace(/^v/, ''),
        url: body.html_url ?? `https://github.com/${repo}/releases/latest`,
      };
    } catch {
      return null;
    }
  };
}

const HOUR = 60 * 60 * 1000;

/**
 * Diz se há versão nova. Consulta o GitHub no máximo a cada 6 horas (30 minutos depois de uma
 * falha), para não pesar a cada vez que a tela abre.
 */
export class UpdateChecker {
  private cache: {
    at: number;
    ok: boolean;
    latest: { version: string; url: string } | null;
  } | null = null;
  private pending: Promise<void> | null = null;

  constructor(
    private readonly current: string,
    private readonly fetchLatest: FetchLatest | null,
    private readonly now: () => number = Date.now,
    private readonly platform: NodeJS.Platform = process.platform,
  ) {}

  async info(): Promise<VersionInfo> {
    if (this.fetchLatest && this.stale()) {
      this.pending ??= this.refresh().finally(() => {
        this.pending = null;
      });
      await this.pending;
    }
    const latest = this.cache?.latest ?? null;
    return {
      current: this.current,
      latest: latest?.version ?? null,
      newer: latest ? compareVersions(latest.version, this.current) > 0 : false,
      releaseUrl: latest?.url ?? null,
      updateGuide: updateGuide(this.platform),
    };
  }

  private stale(): boolean {
    if (!this.cache) return true;
    const ttl = this.cache.ok ? 6 * HOUR : HOUR / 2;
    return this.now() - this.cache.at > ttl;
  }

  private async refresh(): Promise<void> {
    const latest = await this.fetchLatest!();
    // Numa falha, mantém a última resposta boa.
    this.cache = {
      at: this.now(),
      ok: latest !== null,
      latest: latest ?? this.cache?.latest ?? null,
    };
  }
}
