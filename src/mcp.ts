/**
 * Servidor MCP (stdio) da impressora virtual: permite que uma IA "imprima" etiquetas
 * e receba de volta a imagem de como elas sairiam no papel.
 *
 * A IA envia para o servidor da impressora virtual (IMPRESSORA_URL), então cada impressão
 * também aparece na interface web. Se o servidor não estiver rodando, renderiza localmente.
 */
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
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
  pages: PageInfo[];
  warnings: string[];
  links: { raw: string; pages: string[] };
}

interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface PageInfo {
  widthDots: number;
  heightDots: number;
  widthMm: number;
  heightMm: number;
  copies: number;
  marginsMm?: Sides | null;
  overflowMm?: Sides;
  barcodes?: { name: string; text: string; read: boolean }[];
}

const mm = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const SIDES: [keyof Sides, string][] = [
  ['top', 'em cima'],
  ['right', 'à direita'],
  ['bottom', 'embaixo'],
  ['left', 'à esquerda'],
];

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

function pageLines(p: PageInfo, i: number, minMarginMm?: number): string[] {
  const lines = [
    `Etiqueta ${i + 1}: ${mm.format(p.widthMm)} × ${mm.format(p.heightMm)} mm (${p.widthDots} × ${p.heightDots} pontos)${p.copies > 1 ? `, ${p.copies} cópias` : ''}`,
  ];
  if (p.marginsMm === null) {
    lines.push('  Saiu em branco: nada foi impresso dentro da etiqueta.');
  } else if (p.marginsMm) {
    const m = p.marginsMm;
    lines.push(
      `  Margem livre: ${SIDES.map(([k, name]) => `${mm.format(m[k])} mm ${name}`).join(', ')}`,
    );
    if (minMarginMm !== undefined) {
      const tight = SIDES.filter(([k]) => m[k] < minMarginMm);
      lines.push(
        tight.length
          ? `  Abaixo da margem mínima de ${mm.format(minMarginMm)} mm: ${tight.map(([k, name]) => `${name} (${mm.format(m[k])} mm)`).join(', ')}`
          : `  Respeita a margem mínima de ${mm.format(minMarginMm)} mm em todos os lados.`,
      );
    }
  }
  if (p.barcodes?.length) {
    lines.push(
      `  Códigos de barras conferidos com um leitor: ${p.barcodes
        .map((b) => `${b.name} "${b.text}" ${b.read ? 'lido' : 'NÃO lido'}`)
        .join('; ')}`,
    );
  }
  return lines;
}

function summary(
  job: Pick<ApiJob, 'language' | 'pages' | 'warnings'> & { settings: { dpi: number } },
  extra = '',
  minMarginMm?: number,
): string {
  const kind =
    job.language === 'pdf'
      ? 'Recebido: PDF, desenhado como o driver da impressora faria'
      : job.language === 'imagem'
        ? 'Recebido: imagem, desenhada como o driver da impressora faria'
        : `Linguagem interpretada: ${job.language.toUpperCase()}`;
  const lines = [
    `${kind} · ${job.settings.dpi} dpi`,
    ...job.pages.flatMap((p, i) => pageLines(p, i, minMarginMm)),
  ];
  if (job.pages.length === 0)
    lines.push('Nenhuma etiqueta foi gerada: confira o início e o fim do formato.');
  lines.push(
    job.warnings.length
      ? `Avisos:\n${job.warnings.map((w) => `- ${w}`).join('\n')}`
      : job.language === 'pdf' || job.language === 'imagem'
        ? 'Sem avisos: a página cabe na etiqueta, nada passa da borda e não há áreas em cinza.'
        : 'Sem avisos: todos os comandos foram interpretados e nada passa da borda.',
  );
  if (extra) lines.push(extra);
  return lines.join('\n');
}

const INSTRUCTIONS = `Impressora virtual de etiquetas térmicas (ZPL da Zebra, PPLA da Argox, PPLB/EPL). Mostra como o código sai no papel, sem impressora física.

Fluxo para qualquer rótulo ou etiqueta:
1. Gere o código exatamente como o sistema enviaria à impressora.
2. Chame imprimir_etiqueta com a linguagem, a resolução (dpi) e o tamanho da etiqueta reais. A resolução muda o tamanho físico: o mesmo ZPL de 799 × 400 pontos mede 100 × 50 mm a 203 dpi e 67,6 × 33,9 mm a 300 dpi.
3. Olhe a imagem devolvida e confira posição, quebras de linha, acentos, códigos de barras e QR.
4. Leia os avisos: comandos não suportados ou ignorados e o desenho que passa da borda (seria cortado). Leia a margem livre de cada lado; passe margem_minima_mm quando houver uma margem de segurança a respeitar.
5. Corrija e repita até não haver avisos. Use salvar: false enquanto itera e salve a versão final, que aparece na interface web para o usuário conferir.

Rótulo que sai pelo driver da impressora (PNG que o OneHealth gera no editor de rótulos, PDF do rótulo personalizado): passe o arquivo em "arquivo" em vez de "codigo". A impressora virtual desenha a página em tamanho real na resolução da impressora, em preto e branco, e avisa se ela não cabe na etiqueta (largura_mm e altura_mm = tamanho da etiqueta no rolo) ou se tem áreas em cinza. A imagem é lida a 203 dpi (1 pixel = 1 ponto da Argox), como o OneHealth gera; mude com dpi_imagem.

Para conferir o que outro sistema imprimiu (por exemplo, o OneHealth pela fila Etiquetas-Virtual), use listar_impressoes e ver_impressao.
Acentos: ZPL com ^CI28 usa codificacao utf8; PPLA e ZPL sem ^CI28 usam cp850. Caracteres de controle do PPLA podem ser escritos como <STX>, <SOH> e <ESC>.
As medidas do PPLA ainda estão sendo calibradas com a Argox real; diferenças de 1 ou 2 pontos na fonte e no código de barras são esperadas.`;

const server = new McpServer(
  { name: 'impressora-virtual', version: '0.4.0' },
  { instructions: INSTRUCTIONS },
);

server.registerTool(
  'imprimir_etiqueta',
  {
    title: 'Imprimir etiqueta na impressora virtual',
    description:
      'Envia o código de uma etiqueta (ZPL, PPLA ou PPLB/EPL), ou um PDF ou imagem que sairia pelo driver, para a impressora virtual e devolve a imagem de como ela ' +
      'sairia no papel, com o tamanho em mm, a margem livre de cada lado e os avisos (comandos não suportados e ' +
      'desenho que passa da borda). A impressão aparece também na interface web. ' +
      'Use para conferir posição, tamanho, fontes e códigos de barras antes de imprimir de verdade. ' +
      'Caracteres de controle do PPLA podem ser escritos como <STX> e <SOH>.',
    inputSchema: {
      codigo: z
        .string()
        .min(1)
        .optional()
        .describe('Código completo da etiqueta, como seria enviado à impressora'),
      arquivo: z
        .string()
        .min(1)
        .optional()
        .describe(
          'No lugar de codigo: caminho absoluto de um PDF ou imagem (PNG, JPEG, BMP) que iria para a impressora pelo driver',
        ),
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
        .describe(
          'Largura da etiqueta em mm, se o código não definir. Para PDF e imagem: a largura da etiqueta no rolo',
        ),
      altura_mm: z
        .number()
        .min(5)
        .max(2000)
        .optional()
        .describe(
          'Altura da etiqueta em mm, se o código não definir. Para PDF e imagem: a altura da etiqueta no rolo',
        ),
      dpi_imagem: z
        .number()
        .int()
        .min(50)
        .max(1200)
        .optional()
        .describe(
          'Só para imagem: resolução em que ela foi gerada (padrão 203, a do PNG do editor de rótulos do OneHealth)',
        ),
      copias: z
        .number()
        .int()
        .min(1)
        .max(1000)
        .optional()
        .describe('Só para PDF e imagem: cópias pedidas ao driver'),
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
        .describe(
          'Nome para identificar a impressão no histórico, ex.: "DEM-0908 rótulo vertical"',
        ),
      salvar: z
        .boolean()
        .default(true)
        .describe(
          'false só renderiza, sem guardar no histórico nem aparecer na interface: use enquanto ajusta o código',
        ),
      margem_minima_mm: z
        .number()
        .min(0)
        .max(50)
        .optional()
        .describe('Margem de segurança a respeitar; a resposta diz quais lados ficam abaixo dela'),
    },
  },
  async (args) => {
    if ((args.codigo === undefined) === (args.arquivo === undefined)) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: 'Passe "codigo" (código da etiqueta) ou "arquivo" (PDF ou imagem), um dos dois.',
          },
        ],
      };
    }
    let input: { code: string; encoding: string } | { base64: string };
    if (args.arquivo !== undefined) {
      if (!isAbsolute(args.arquivo)) {
        return {
          isError: true,
          content: [
            { type: 'text', text: `Use um caminho absoluto em "arquivo": ${args.arquivo}` },
          ],
        };
      }
      try {
        input = { base64: (await readFile(args.arquivo)).toString('base64') };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Não foi possível ler ${args.arquivo}: ${(error as Error).message}`,
            },
          ],
        };
      }
    } else {
      input = { code: controlChars(args.codigo!), encoding: args.codificacao };
    }
    const options = {
      language: args.linguagem,
      dpi: args.dpi,
      widthMm: args.largura_mm,
      heightMm: args.altura_mm,
      imageDpi: args.dpi_imagem,
      copies: args.copias,
    };
    const min = args.margem_minima_mm;
    try {
      if (!args.salvar) {
        const preview = await api<{
          language: string;
          warnings: string[];
          pages: (PageInfo & { png: string })[];
        }>('/api/render', {
          method: 'POST',
          body: JSON.stringify({ ...input, ...options }),
        });
        const dpi = options.dpi ?? (await api<{ dpi: number }>('/api/settings')).dpi;
        return {
          content: [
            {
              type: 'text',
              text: summary(
                { ...preview, settings: { dpi } },
                'Só renderizada: não foi salva no histórico.',
                min,
              ),
            },
            ...preview.pages.map((p) => ({
              type: 'image' as const,
              data: p.png.replace(/^data:image\/png;base64,/, ''),
              mimeType: 'image/png',
            })),
          ],
        };
      }
      const { job } = await api<{ job: ApiJob }>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          ...input,
          name: args.nome,
          source: 'mcp',
          ...options,
        }),
      });
      return {
        content: [
          {
            type: 'text',
            text: summary(job, `Impressão ${job.id} salva no histórico: ${BASE_URL}/`, min),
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
      const data =
        'base64' in input
          ? Buffer.from(input.base64, 'base64')
          : encodeString(input.code, args.codificacao as Encoding);
      const result = await renderJob(data, settings);
      return {
        content: [
          {
            type: 'text',
            text: summary(
              { ...result, settings },
              `Atenção: o servidor da impressora virtual (${BASE_URL}) não respondeu; a etiqueta foi renderizada localmente e não aparece na interface web.`,
              min,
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
    const { job, code, file } = await api<{
      job: ApiJob;
      code: string | null;
      file: { format: string } | null;
    }>(`/api/jobs/${jobId}`);
    const received = file
      ? `Arquivo recebido: ${file.format.toUpperCase()} de ${job.bytes.toLocaleString('pt-BR')} bytes (sem código: o driver desenha a página).`
      : `Código recebido:\n${code ?? ''}`;
    return {
      content: [
        { type: 'text', text: `${summary(job)}\n\n${received}` },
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
