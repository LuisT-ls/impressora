# Integração com outros projetos e outras IAs

Este guia é para quem trabalha num sistema que **gera** etiquetas (por exemplo, o cadastro de
rótulos do OneHealth) e quer ver como cada uma sai no papel antes de imprimir de verdade. Vale
tanto para uma IA (Claude Code, Codex) quanto para um script.

A impressora virtual roda **na sua máquina**, em `http://127.0.0.1:9180`. Só quem roda nessa
mesma máquina a alcança: um chat do Claude Code ou do Codex aberto nela, sim; uma sessão na
nuvem, não.

## O que volta de cada impressão

Para cada etiqueta do código enviado:

| Informação     | Exemplo                                | Para que serve                             |
| -------------- | -------------------------------------- | ------------------------------------------ |
| Imagem PNG     | 1 pixel = 1 ponto da cabeça térmica    | Ver posição, quebras, acentos, barras e QR |
| Tamanho        | `100 × 50 mm`, `799 × 400 pontos`      | Conferir se a etiqueta tem o tamanho certo |
| Linguagem      | `zpl`, `ppla`, `pplb`                  | Confirmar a detecção                       |
| Margem livre   | `3 mm em cima, 2,1 mm à direita…`      | Conferir a margem de segurança             |
| Passa da borda | `12,5 mm à direita` (vira aviso)       | Saber o que a impressora cortaria          |
| Avisos         | `Comando ^XY não suportado (ignorado)` | Achar comandos errados ou não suportados   |

Na API, a margem e o que passa da borda vêm em `marginsMm` e `overflowMm`
(`{ top, right, bottom, left }`, em mm). `marginsMm` é `null` quando nada foi impresso.

## Opção 1: pelo MCP (Claude Code, Codex, Claude Desktop)

É o caminho mais completo para uma IA: a ferramenta devolve a **imagem**, e a IA a enxerga.

Registre o servidor no projeto onde a IA trabalha. O caminho é o do `dist/mcp.js` deste
repositório na sua máquina (rode `npm run build` antes):

```bash
claude mcp add impressora-virtual -- node /home/luist/Documentos/impressora/dist/mcp.js
```

O comando acima vale só para você, naquele projeto. Para todos os seus projetos, acrescente
`--scope user` depois de `add`. Evite `--scope project`: ele grava o caminho da sua máquina num
arquivo versionado do repositório da equipe.

No **Codex**, em `~/.codex/config.toml`:

```toml
[mcp_servers.impressora-virtual]
command = "node"
args = ["/home/luist/Documentos/impressora/dist/mcp.js"]
```

Ferramentas:

| Ferramenta                | Parâmetros                                                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `imprimir_etiqueta`       | `codigo`, `linguagem` (`auto`, `zpl`, `ppla`, `pplb`), `dpi`, `largura_mm`, `altura_mm`, `codificacao`, `nome`, `salvar`, `margem_minima_mm` |
| `listar_impressoes`       | `limite`                                                                                                                                     |
| `ver_impressao`           | `id` ou `ultima`                                                                                                                             |
| `configuracao_impressora` | nenhum                                                                                                                                       |

- `salvar: false` só renderiza, sem encher o histórico: bom enquanto a IA ajusta o código. A
  versão final deve ser salva, para você conferir na interface.
- `margem_minima_mm: 2` faz a resposta dizer quais lados ficam abaixo de 2 mm.
- `codificacao`: `utf8` para ZPL com `^CI28`; `cp850` para PPLA e ZPL sem `^CI28`.
- No PPLA, os caracteres de controle podem ser escritos como `<STX>`, `<SOH>` e `<ESC>`.

O servidor MCP também manda instruções de uso para a IA que se conecta, com o fluxo abaixo.

## Opção 2: pela API HTTP (scripts, Codex sem MCP, testes)

### Salvar no histórico e baixar a imagem

```bash
curl -s -X POST 'http://127.0.0.1:9180/api/jobs?dpi=203&widthMm=100&heightMm=50&name=DEM-0908%20vertical' \
  -H 'content-type: application/octet-stream' --data-binary @etiqueta.prn
```

Os bytes vão como estão, como iriam para a impressora (bom para PPLA em CP850 e com `<STX>` real).
A resposta traz `job.id`, `job.pages[]` (tamanho, `marginsMm`, `overflowMm`), `job.warnings` e
`job.links.pages[]`. A imagem fica em:

```bash
curl -s -o etiqueta-1.png http://127.0.0.1:9180/api/jobs/<id>/pages/1.png
```

### Mandar o código como texto (JSON)

```bash
curl -s -X POST http://127.0.0.1:9180/api/jobs -H 'content-type: application/json' -d '{
  "code": "^XA^CI28^PW799^LL400^FO40,40^A0N,40,40^FDDipirona Sódica^FS^XZ",
  "language": "zpl", "dpi": 203, "widthMm": 100, "heightMm": 50,
  "encoding": "utf8", "name": "Teste dipirona"
}'
```

### Só renderizar, sem salvar

`POST /api/render` aceita o mesmo corpo e devolve `{ language, warnings, pages }`, com cada
imagem em `pages[].png` (`data:image/png;base64,...`).

### Opções

| Campo      | Valores                                                   | Padrão                             |
| ---------- | --------------------------------------------------------- | ---------------------------------- |
| `language` | `auto`, `zpl`, `ppla`, `pplb`                             | o configurado (normalmente `auto`) |
| `dpi`      | 152, 203, 300, 600                                        | o configurado (203)                |
| `widthMm`  | 5 a 500                                                   | o configurado (100)                |
| `heightMm` | 5 a 2000                                                  | o configurado (50)                 |
| `encoding` | `utf8`, `cp850`, `cp1252`, `latin1`, `cp437` (só no JSON) | `utf8`                             |
| `name`     | até 200 caracteres                                        | nenhum                             |

O tamanho definido no próprio código (`^PW`/`^LL` no ZPL, `q`/`Q` no PPLB) tem prioridade sobre
`widthMm` e `heightMm`. O PPLA não define largura, então informe sempre o tamanho do rolo.

### Outras rotas

| Rota                         | Uso                                                      |
| ---------------------------- | -------------------------------------------------------- |
| `GET /api/jobs`              | Histórico, a mais recente primeiro                       |
| `GET /api/jobs/:id`          | Uma impressão e o código recebido                        |
| `POST /api/jobs/:id/render`  | Renderizar de novo com outro `dpi`, tamanho ou linguagem |
| `POST /api/jobs/:id/forward` | Mandar os bytes para uma impressora real do CUPS         |
| `GET /api/settings`          | Configuração padrão da impressora virtual                |
| `GET /api/events`            | Eventos ao vivo (Server-Sent Events)                     |

## Fluxo para cada demanda de rótulo

1. **Gere o código real**, com as mesmas funções que o sistema usa para imprimir, a partir de
   dados de exemplo plausíveis (nada de dados reais de paciente).
   Outra opção: imprima pelo próprio sistema na fila `Etiquetas-Virtual` e leia o resultado com
   `ver_impressao` (`ultima`).
2. **Renderize em cada combinação que vai a produção**: cada linguagem que o cadastro oferece
   (PPLA, PPLB/EPL, ZPL), cada resolução das impressoras dos clientes (a Argox é 203 dpi; Zebras
   costumam ser 203 ou 300) e cada orientação.
3. **Olhe a imagem**: posição, quebras de linha, acentos, códigos de barras e QR legíveis, nada
   sobreposto.
4. **Leia os números**: nenhum aviso, nada passando da borda e a margem livre acima da margem de
   segurança combinada.
5. **Corrija e repita** até passar. Salve a versão final com um nome que identifique a demanda
   (por exemplo, `DEM-0908 PPLA 203 dpi`).
6. **Guarde as evidências**: baixe os PNGs finais para a pasta da demanda e cite o tamanho, a
   margem e "sem avisos" na entrega.
7. Se a etiqueta vai mesmo para a Argox, compare uma impressão real (`POST /api/jobs/:id/forward`
   ou o botão "Imprimir de verdade") com a prévia.

## Limites que a IA precisa conhecer

- **Fontes:** as fontes internas das impressoras são proprietárias. A largura dos textos pode
  variar um pouco; posições, caixas e códigos de barras saem no ponto exato.
- **PPLA:** a tabela de fontes, a origem e os códigos 2D ainda estão sendo calibrados com a Argox
  real. Diferenças de 1 ou 2 pontos são esperadas.
- **Impressão gráfica pelo driver (imagem rasterizada):** só aparece aqui se o driver mandar a
  imagem em comandos que a impressora virtual entende (`^GF` no ZPL, `GW` no PPLB). Imagens do
  PPLA (`1Y`, PCX/BMP) ainda não são suportadas e viram aviso.
- Ainda não suportados: formatos armazenados (`^DF`/`^XF`, `FK`), contadores e variáveis,
  MaxiCode.

## Texto para colar no outro chat

Cole no chat que trabalha no repositório do sistema (ajuste o caminho se mudar a pasta):

```text
Temos uma impressora virtual de etiquetas rodando nesta máquina, em http://127.0.0.1:9180.
Ela recebe código ZPL, PPLA ou PPLB/EPL e devolve a imagem de como sai no papel, o tamanho em
mm, a margem livre de cada lado, o que passaria da borda e os avisos de comandos não suportados.
O guia completo está em /home/luist/Documentos/impressora/docs/integracao-ia.md: leia antes.

1. Registre o servidor MCP dela só para este projeto e para mim, sem gravar nada versionado:
   claude mcp add impressora-virtual -- node /home/luist/Documentos/impressora/dist/mcp.js
   Depois confira com: claude mcp list
   (Se você for o Codex, use a seção [mcp_servers.impressora-virtual] do guia.)

2. Daqui em diante, em toda demanda que crie ou altere rótulos ou etiquetas (cadastro de
   rótulos, rotuloComandos.js, dialogs de impressão, serviço de impressão), siga o "Fluxo para
   cada demanda de rótulo" do guia:
   - gere o código real com as mesmas funções do sistema e dados de exemplo fictícios;
   - renderize com imprimir_etiqueta em cada linguagem que o cadastro oferece (PPLA, PPLB, ZPL),
     em 203 e 300 dpi, no tamanho real do rolo, usando salvar: false enquanto ajusta;
   - só considere pronto sem avisos, sem nada passando da borda e com a margem livre acima da
     margem de segurança da demanda (use margem_minima_mm);
   - salve a versão final com o número da demanda no nome, baixe os PNGs para a pasta da demanda
     (qa-anexos) e cite tamanho, margens e "sem avisos" no parecer e na entrega.

3. Registre esse fluxo nas instruções deste projeto, onde você achar melhor (por exemplo, uma
   skill de rótulos ou o documento de prompt de etiquetas), e me mostre o que vai escrever antes
   de salvar.

4. Para testar a integração agora: gere o rótulo de uma demanda recente nas três linguagens,
   mostre as imagens e me diga o que a impressora virtual apontou.
```
