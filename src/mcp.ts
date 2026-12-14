/**
 * Servidor MCP (stdio) da impressora virtual: permite que uma IA "imprima" etiquetas
 * e receba de volta a imagem de como elas sairiam no papel.
 *
 * A IA envia para o servidor da impressora virtual (IMPRESSORA_URL), então cada impressão
 * também aparece na interface web. Se o servidor não estiver rodando, renderiza localmente.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { DEFAULT_SETTINGS } from './jobs/settings.js';
import { encodeString, type Encoding } from './render/encoding.js';
import { renderJob } from './render/index.js';

const BASE_URL = (process.env.IMPRESSORA_URL ?? 'http://127.0.0.1:9180').replace(/\/$/, '');

type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

interface ApiJob {
  id: string;
  createdAt: string;
  source: string;
  name?: string;
  bytes: number;
  language: string;
  settings: { dpi: number; widthMm: number; heightMm: number; language: string };
  pages: {
    widthDots: number;
    heightDots: number;
    widthMm: number;
    heightMm: number;
    copies: number;
  }[];
  warnings: string[];
  links: { raw: string; pages: string[] };
}

/** Converte <STX>, <SOH>, <ESC>, <0x1B> escritos como texto nos bytes de controle. */
function controlChars(code: string): string {
  const names: Record<string, number> = { SOH: 1, STX: 2, ETX: 3, ESC: 27, NUL: 0 };
  return code.replace(/<(SOH|STX|ETX|ESC|NUL|0x[0-9a-fA-F]{2})>/g, (_, n: string) =>
    String.fromCharCode(n.startsWith('0x') ? Number.parseInt(n.slice(2), 16) : names[n]!),
  );
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      details?: unknown;
    } | null;
    throw new Error(
      `${body?.error ?? `HTTP ${res.status}`}${body?.details ? ` ${JSON.stringify(body.details)}` : ''}`,
    );
  }
  return (await res.json()) as T;
}

async function pageImages(job: ApiJob): Promise<Content[]> {
  const images: Content[] = [];
  for (const link of job.links.pages) {
    const res = await fetch(`${BASE_URL}${link}`);
    images.push({
      type: 'image',
      data: Buffer.from(await res.arrayBuffer()).toString('base64'),
      mimeType: 'image/png',
    });
  }
  return images;
}

function summary(
  job: Pick<ApiJob, 'language' | 'pages' | 'warnings'> & { settings: { dpi: number } },
  extra = '',
): string {
  const lines = [
    `Linguagem interpretada: ${job.language.toUpperCase()} · ${job.settings.dpi} dpi`,
    ...job.pages.map(
      (p, i) =>
        `Etiqueta ${i + 1}: ${p.widthMm} × ${p.heightMm} mm (${p.widthDots} × ${p.heightDots} pontos)${p.copies > 1 ? `, ${p.copies} cópias` : ''}`,
    ),
  ];
  if (job.pages.length === 0)
    lines.push('Nenhuma etiqueta foi gerada: confira o início e o fim do formato.');
  lines.push(
    job.warnings.length
      ? `Avisos:\n${job.warnings.map((w) => `- ${w}`).join('\n')}`
      : 'Sem avisos: todos os comandos foram interpretados.',
  );
  if (extra) lines.push(extra);
  return lines.join('\n');
}

const server = new McpServer({ name: 'impressora-virtual', version: '0.2.0' });

server.registerTool(
  'imprimir_etiqueta',
  {
    title: 'Imprimir etiqueta na impressora virtual',
    description:
      'Envia o código de uma etiqueta (ZPL, PPLA ou PPLB/EPL) para a impressora virtual e devolve a imagem de como ela ' +
      'sairia no papel, com os avisos de comandos não suportados. A impressão aparece também na interface web. ' +
      'Use para conferir posição, tamanho, fontes e códigos de barras antes de imprimir de verdade. ' +
      'Caracteres de controle do PPLA podem ser escritos como <STX> e <SOH>.',
    inputSchema: {
      codigo: z
        .string()
        .min(1)
        .describe('Código completo da etiqueta, como seria enviado à impressora'),
      linguagem: z
        .enum(['auto', 'zpl', 'ppla', 'pplb'])
        .default('auto')
        .describe("Linguagem; 'auto' detecta pelo conteúdo"),
      dpi: z
        .union([z.literal(152), z.literal(203), z.literal(300), z.literal(600)])
        .optional()
        .describe('Resolução da impressora (padrão: a configurada na impressora virtual)'),
      largura_mm: z
        .number()
        .min(5)
        .max(500)
        .optional()
        .describe('Largura da etiqueta em mm, se o código não definir'),
      altura_mm: z
        .number()
        .min(5)
        .max(2000)
        .optional()
        .describe('Altura da etiqueta em mm, se o código não definir'),
      codificacao: z
        .enum(['utf8', 'cp850', 'cp1252', 'latin1'])
        .default('utf8')
        .describe(
          'Codificação dos bytes enviados (acentos). ZPL com ^CI28 usa utf8; PPLA costuma usar cp850',
        ),
      nome: z
        .string()
        .max(200)
        .optional()
        .describe('Nome para identificar a impressão no histórico'),
    },
  },
  async (args) => {
    const code = controlChars(args.codigo);
    const options = {
      language: args.linguagem,
      dpi: args.dpi,
      widthMm: args.largura_mm,
      heightMm: args.altura_mm,
    };
    try {
      const { job } = await api<{ job: ApiJob }>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          code,
          encoding: args.codificacao,
          name: args.nome,
          source: 'mcp',
          ...options,
        }),
      });
      return {
        content: [
          {
            type: 'text',
            text: summary(job, `Impressão ${job.id} salva no histórico: ${BASE_URL}/`),
          },
          ...(await pageImages(job)),
        ],
      };
    } catch (error) {
      if (!(error instanceof TypeError)) {
        return {
          isError: true,
          content: [
            { type: 'text', text: `Erro da impressora virtual: ${(error as Error).message}` },
          ],
        };
      }
      // Servidor fora do ar: renderiza aqui mesmo.
      const settings = {
        ...DEFAULT_SETTINGS,
        ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)),
      };
      const result = renderJob(encodeString(code, args.codificacao as Encoding), settings);
      return {
        content: [
          {
            type: 'text',
            text: summary(
              { ...result, settings },
              `Atenção: o servidor da impressora virtual (${BASE_URL}) não respondeu; a etiqueta foi renderizada localmente e não aparece na interface web.`,
            ),
          },
          ...result.pages.map((p) => ({
            type: 'image' as const,
            data: p.png.toString('base64'),
            mimeType: 'image/png',
          })),
        ],
      };
    }
  },
);

server.registerTool(
  'listar_impressoes',
  {
    title: 'Listar impressões recebidas',
    description:
      'Lista as últimas impressões recebidas pela impressora virtual (de qualquer origem: OneHealth, API, IA).',
    inputSchema: { limite: z.number().int().min(1).max(100).default(10) },
  },
  async ({ limite }) => {
    const { jobs } = await api<{ jobs: ApiJob[] }>('/api/jobs');
    const lines = jobs.slice(0, limite).map((j) => {
      const p = j.pages[0];
      return `${j.id} · ${new Date(j.createdAt).toLocaleString('pt-BR')} · ${j.language.toUpperCase()} · ${j.source}${j.name ? ` · ${j.name}` : ''}${p ? ` · ${p.widthMm}×${p.heightMm} mm` : ''}${j.warnings.length ? ` · ${j.warnings.length} aviso(s)` : ''}`;
    });
    return {
      content: [
        { type: 'text', text: lines.length ? lines.join('\n') : 'Nenhuma impressão ainda.' },
      ],
    };
  },
);

server.registerTool(
  'ver_impressao',
  {
    title: 'Ver uma impressão',
    description:
      'Mostra a imagem, os avisos e o código de uma impressão do histórico (por exemplo, a que o OneHealth acabou de enviar).',
    inputSchema: {
      id: z.string().describe("ID da impressão (veja listar_impressoes) ou 'ultima'"),
    },
  },
  async ({ id }) => {
    let jobId = id;
    if (id === 'ultima') {
      const { jobs } = await api<{ jobs: ApiJob[] }>('/api/jobs');
      if (!jobs[0]) return { content: [{ type: 'text', text: 'Nenhuma impressão ainda.' }] };
      jobId = jobs[0].id;
    }
    const { job, code } = await api<{ job: ApiJob; code: string }>(`/api/jobs/${jobId}`);
    return {
      content: [
        { type: 'text', text: `${summary(job)}\n\nCódigo recebido:\n${code}` },
        ...(await pageImages(job)),
      ],
    };
  },
);

server.registerTool(
  'configuracao_impressora',
  {
    title: 'Configuração da impressora virtual',
    description:
      'Mostra a linguagem, a resolução e o tamanho padrão de etiqueta configurados na impressora virtual.',
    inputSchema: {},
  },
  async () => {
    const settings = await api<Record<string, unknown>>('/api/settings');
    return { content: [{ type: 'text', text: JSON.stringify(settings, null, 2) }] };
  },
);

await server.connect(new StdioServerTransport());
