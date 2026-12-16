# Impressora Virtual de Etiquetas

Uma impressora de etiquetas que não gasta papel. Ela recebe os comandos que iriam para uma
impressora térmica (**ZPL**, **PPLA** ou **PPLB/EPL**) e mostra na tela como a etiqueta
sairia no papel: tamanho real em milímetros, resolução da cabeça (203, 300 ou 600 dpi),
fontes, códigos de barras, QR Codes, caixas e imagens.

Também recebe **PDF** e **imagens** (PNG, JPEG, BMP), os rótulos que saem pelo driver da
impressora, e os desenha como o driver faria: em tamanho real, na resolução da impressora, em
preto e branco.

Serve para testar rótulos em linguagens de impressoras que você não tem, por exemplo
modelos ZPL sem ter uma Zebra.

## Como as impressões chegam

```
OneHealth (Wine) ──► fila "Etiquetas-Virtual" (CUPS) ──┐
Qualquer programa ──► TCP 127.0.0.1:9100 (RAW) ────────┤
Scripts / testes ──► POST /api/jobs ───────────────────┼──► renderização ──► interface web (ao vivo)
IA (Claude etc.) ──► MCP "imprimir_etiqueta" ───────────┘                └─► imagem de volta para a IA
```

- **Porta RAW 9100:** a mesma porta das impressoras de rede. Cada conexão TCP é uma impressão.
- **Fila do CUPS:** uma fila "raw" que repassa os bytes para a porta 9100. O Wine lista as
  filas do CUPS, então programas Windows (como o OneHealth) imprimem nela normalmente.
- **API HTTP** e **servidor MCP**, para automação e para a IA.

## Instalação no Ubuntu

Requisitos: Node.js 22+ e CUPS (`sudo apt install cups`).

```bash
git clone https://github.com/LuisT-ls/impressora.git
cd impressora
./scripts/instalar-ubuntu.sh
```

O script compila o projeto, cria o serviço `impressora-virtual` (systemd do usuário, sobe no
login) e cria a fila **Etiquetas-Virtual** no CUPS. Depois:

- abra http://127.0.0.1:9180;
- no OneHealth, escolha a impressora **Etiquetas-Virtual** (se não aparecer, reinicie o OneHealth);
- teste pelo terminal:

```bash
printf '^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ' | lp -d Etiquetas-Virtual -o raw
```

Comandos úteis do serviço:

```bash
systemctl --user status impressora-virtual
```

```bash
journalctl --user -u impressora-virtual -f
```

## Interface web

- **Impressões:** histórico ao vivo, com a miniatura de cada etiqueta. Cada nova impressão abre
  sozinha e sai da "boca" da impressora, sobre o liner, com réguas em milímetros.
- **Visualização:** "Ajustar" (cabe na tela), "Tamanho real" (milímetros reais; calibre com um
  cartão de crédito no botão de ajustes, no canto direito) e "1 ponto = 1 pixel" (cada ponto da
  cabeça térmica).
- **Ver com outra configuração:** renderiza a mesma impressão com outra linguagem, resolução ou tamanho.
- **Imprimir de verdade:** envia os bytes originais para uma impressora do CUPS (ex.: a Argox),
  para comparar a prévia com o papel.
- **Editor:** escreva ou cole o código e veja o resultado enquanto digita.

O visual segue o método [unslop](https://github.com/heydamir/unslop), de Damir Sokolovsky
(CC BY 4.0): interface em grafite, fontes IBM Plex e a cor só na etiqueta.

## Usar com a IA (MCP)

O servidor MCP (`dist/mcp.js`) oferece as ferramentas:

| Ferramenta                | O que faz                                                           |
| ------------------------- | ------------------------------------------------------------------- |
| `imprimir_etiqueta`       | Imprime um código, PDF ou imagem e devolve imagem, margens e avisos |
| `listar_impressoes`       | Lista as últimas impressões (OneHealth, API, IA)                    |
| `ver_impressao`           | Mostra imagem, avisos e código de uma impressão (`id` ou `ultima`)  |
| `configuracao_impressora` | Mostra linguagem, dpi e tamanho padrão configurados                 |

No **Claude Code**, dentro desta pasta o arquivo `.mcp.json` já registra o servidor. Para usar em
outro projeto:

```bash
claude mcp add impressora-virtual -- node /caminho/para/impressora/dist/mcp.js
```

No **Claude Desktop**, adicione em `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "impressora-virtual": { "command": "node", "args": ["/caminho/para/impressora/dist/mcp.js"] }
  }
}
```

O servidor da impressora virtual precisa estar rodando para a impressão aparecer na interface.
Se não estiver, o MCP renderiza sozinho e avisa.

Para usar a impressora virtual a partir de outro projeto (o repositório do OneHealth, por
exemplo), com o fluxo de conferência de cada rótulo e um texto pronto para colar no outro chat,
veja [docs/integracao-ia.md](docs/integracao-ia.md).

## API

| Método    | Rota                         | Descrição                                                         |
| --------- | ---------------------------- | ----------------------------------------------------------------- |
| `POST`    | `/api/jobs`                  | Nova impressão: JSON `{"code": "..."}`, bytes crus ou PDF/imagem  |
| `POST`    | `/api/render`                | Só renderiza (não salva); devolve PNGs em base64                  |
| `GET`     | `/api/jobs`                  | Histórico                                                         |
| `GET`     | `/api/jobs/:id`              | Detalhes + código recebido                                        |
| `GET`     | `/api/jobs/:id/pages/:n.png` | Imagem da etiqueta `n`                                            |
| `GET`     | `/api/jobs/:id/raw`          | Bytes originais (ou o PDF/imagem)                                 |
| `POST`    | `/api/jobs/:id/render`       | Renderiza de novo com outra `language`/`dpi`/`widthMm`/`heightMm` |
| `POST`    | `/api/jobs/:id/forward`      | Envia para uma impressora real do CUPS: `{"printer": "Argox"}`    |
| `DELETE`  | `/api/jobs/:id`, `/api/jobs` | Apaga uma ou todas                                                |
| `GET/PUT` | `/api/settings`              | Linguagem, dpi e tamanho padrão da impressora virtual             |
| `GET`     | `/api/events`                | Eventos ao vivo (Server-Sent Events)                              |

Opções de `POST /api/jobs` e `/api/render`: `language` (`auto`, `zpl`, `ppla`, `pplb`), `dpi`
(152, 203, 300, 600), `widthMm`, `heightMm`, `name` e, no JSON, `encoding` (`utf8`, `cp850`,
`cp1252`, `latin1`): como o texto vira bytes, o que define como os acentos saem.

PDF e imagem: mande os bytes com `content-type: application/pdf`, `image/png`, `image/jpeg` ou
`image/bmp`, ou o JSON `{"base64": "..."}`. O tamanho vem da página; `widthMm` e `heightMm` são o
tamanho da etiqueta no rolo, e a resposta avisa se a página não cabe nela. `imageDpi` (padrão
203, a resolução do PNG que o OneHealth gera) e `copies` só valem para eles. Pela porta 9100 e
pela fila do CUPS, o arquivo é reconhecido pelos primeiros bytes. Detalhes em
[docs/integracao-ia.md](docs/integracao-ia.md#rótulos-que-saem-pelo-driver-pdf-e-imagem).

Cada página da resposta traz `marginsMm` (papel em branco até cada borda) e `overflowMm` (quanto
o desenho passa da borda e seria cortado), em mm, com `top`, `right`, `bottom` e `left`. O que
passa da borda também vira aviso.

`barcodes` lista os códigos de barras da página conferidos com um leitor: `name` (ex.: `Code 128`),
`text` e `read`. No código, cada código enviado aparece com `read: false` se o leitor não o leu ou
leu outro conteúdo; em PDF e imagem, a lista traz o que o leitor encontrou.

```bash
curl -X POST http://127.0.0.1:9180/api/jobs -H 'content-type: application/json' \
  -d '{"code": "^XA^CI28^FO40,40^A0N,40,40^FDOlá^FS^XZ", "dpi": 203, "widthMm": 60, "heightMm": 40}'
```

## O que cada linguagem suporta

**ZPL:** `^XA/^XZ`, `^FO`, `^FT`, `^FD`, `^FS`, `^FH`, `^FR`, `^FB`, `^TB`, `^A` (fonte 0 e
A–H), `^CF`, `^FW`, `^CI` (UTF-8, CP850, CP1252), `^LH`, `^LT`, `^LS`, `^PW`, `^LL`, `^PO`,
`^PQ`, `^LR`, `^BY`, `^GB` (com cantos arredondados), `^GC`, `^GE`, `^GD`, `^GF` (ASCII
comprimido, `:Z64:`, `:B64:`), `~DG` + `^XG`/`^IM`; códigos `^BC` (modos N, A, U, D e códigos de
invocação `>;` `>:` `>5`...), `^B3`, `^B2`, `^BE`, `^B8`, `^BU`, `^B9`, `^BA`, `^BK`, `^BQ`,
`^BX`, `^B7`, `^BO`. Comandos de configuração da impressora são ignorados sem aviso.

**PPLB / EPL:** `N`, `q`, `Q`, `R`, `I`, `A` (fontes 1–5, multiplicadores, reverso), `B`
(Code 128 auto/A/B/C/UCC, Code 39, Code 93, 2 de 5, Codabar, EAN-13, EAN-8, UPC-A, UPC-E),
`b` (QR, DataMatrix, PDF417, Aztec), `LO`, `LE`, `LW`, `LS`, `X`, `GW`, `P`.

**PPLA:** `<STX>L`, `<STX>m/n`, `<STX>c`, `D`, `Q`, `R`, `C`, `E`; registros de texto (fontes
0–8 e fonte suave 9), códigos de barras (Code 39, Code 128, UCC/EAN-128, 2 de 5, EAN, UPC,
Code 93, Codabar, QR `W1D`, DataMatrix `W1c`, PDF417) e linhas/caixas (`X`).

**PDF e imagem:** cada página do PDF vira uma etiqueta (pdf.js, com as fontes padrão do PDF);
PNG, JPEG e BMP são lidos a 203 dpi, ou no `imageDpi` informado.

Comandos não suportados aparecem como **avisos** na interface e na resposta da IA.

### Conferência dos códigos de barras

Depois de desenhar a etiqueta, a prévia lê cada código de barras com um leitor (zxing, o mesmo
motor de muitos aplicativos de celular) e confere com o conteúdo enviado. Aparece um aviso quando
o código não é lido (cortado na borda, encostado em outro desenho) ou quando o leitor lê outra
coisa (por exemplo, um "ç" que o Code 128 não aceita). Também avisa quando as barras têm menos de
0,15 mm, ou os módulos de um código 2D menos de 0,2 mm, porque muitos leitores falham nessa
espessura. Na legenda da etiqueta aparece quantos códigos foram lidos; passe o mouse para ver o
conteúdo de cada um.

A imagem da prévia é perfeita; no papel, a cabeça de impressão e a fita podem engrossar ou
falhar as barras. Um código que a prévia lê ainda pode falhar no papel, mas um que a prévia não lê
quase certamente falha.

### Limitações conhecidas

- **Fontes:** as fontes internas das impressoras são proprietárias (ex.: a CG Triumvirate da
  Zebra). Usamos Roboto Condensed (escalável) e Roboto Mono (matriz fixa), então a largura dos
  textos pode variar um pouco. Posições, caixas e códigos de barras saem no ponto exato.
- **PPLA:** os tamanhos da fonte 9 seguem o [manual de programação PPLA da
  Argox](https://a-one.uz/pdf/PPLA_Programmer_manual_MercurySeries.pdf). A tabela de fontes
  0–8, a origem (canto inferior esquerdo) e o formato dos códigos 2D ainda precisam ser
  conferidos com impressões reais na Argox (`src/render/languages/ppla.ts`, valores marcados
  com CALIBRAR).
- **PDF e imagem:** o cinza vira preto ou branco pelo limiar de 50% (o driver pode pontilhar), e
  os ajustes do driver (deslocamento, escurecimento, ajuste ao papel) não são simulados.
- Ainda não suportados: formatos armazenados (`^DF`/`^XF`, `FK`), contadores e variáveis,
  imagens PCX/BMP do PPLA, MaxiCode.

## Desenvolvimento

```bash
npm install
npm run dev
```

`npm run dev` sobe a API (porta 9180, RAW 9100) e a interface com recarga em http://127.0.0.1:5173.

| Script          | O que faz                                            |
| --------------- | ---------------------------------------------------- |
| `npm run dev`   | API + interface em modo desenvolvimento              |
| `npm run build` | Compila servidor (`dist/`) e interface (`dist/web/`) |
| `npm start`     | Roda a versão compilada                              |
| `npm run mcp`   | Roda o servidor MCP (stdio)                          |
| `npm run check` | Tipos, lint, formatação e testes (igual ao CI)       |

```
src/
  server.ts            sobe a API, a interface e a porta RAW
  raw-server.ts        impressora virtual TCP (porta 9100)
  mcp.ts               servidor MCP para a IA
  routes/api.ts        rotas HTTP
  jobs/                histórico de impressões e configuração
  render/
    languages/         parsers ZPL, PPLA e PPLB/EPL → modelo comum (LabelDoc)
    barcode/           codificadores de códigos de barras
    draw.ts            desenha o LabelDoc em PNG (preto e branco, como a cabeça térmica)
  drivers/             envio para impressoras reais via CUPS
web/                   interface (React + Vite)
scripts/               instalação no Ubuntu
```

## Licença

MIT
