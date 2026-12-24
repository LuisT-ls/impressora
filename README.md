# Impressora Virtual de Etiquetas

Uma impressora de etiquetas que não gasta papel. Em vez de imprimir, ela mostra na tela como a
etiqueta sairia: no tamanho real, com textos, códigos de barras, QR Codes e imagens.

Serve para conferir etiquetas antes de imprimir de verdade, ou para testar etiquetas de
impressoras que você não tem (por exemplo, uma Zebra). Ela entende as linguagens das
impressoras térmicas (**ZPL**, **PPLA** e **PPLB/EPL**) e também **PDF** e **imagens**.

Funciona no **Windows**, no **Mac** e no **Ubuntu**.

## Instalar

Escolha o seu sistema. Cada guia é um passo a passo para quem não é da área de tecnologia, e
leva uns 10 minutos.

| Sistema                | Guia                                            | Como instala                           |
| ---------------------- | ----------------------------------------------- | -------------------------------------- |
| Windows 10 ou 11       | [Instalar no Windows](docs/instalar-windows.md) | Dois cliques em `instalar-windows.cmd` |
| Mac (macOS 13 ou mais) | [Instalar no Mac](docs/instalar-mac.md)         | Abrir `instalar-mac.command`           |
| Ubuntu e Linux Mint    | [Instalar no Ubuntu](docs/instalar-ubuntu.md)   | Três comandos no Terminal              |

Prefere ter ajuda? Em [Instalar com a ajuda do Claude](docs/instalar-com-ia.md) há um texto
pronto para cada sistema: é só colar numa conversa com o Claude, e ele te guia (ou faz por você).

Nos três, a instalação cria a impressora **Etiquetas-Virtual**, que aparece na lista de
impressoras de todos os programas, e deixa a impressora virtual ligando sozinha quando você
entra no computador.

## Depois de instalar

1. Abra **http://127.0.0.1:9180** no navegador. É a tela da impressora.
2. Em qualquer programa, mande imprimir e escolha a impressora **Etiquetas-Virtual**.
3. A etiqueta aparece na tela na hora.

O que dá para fazer na tela:

- **Impressões:** a lista de tudo que chegou, com uma miniatura de cada etiqueta. Clique numa
  delas para ver de perto.
- **Ver em tamanho real:** o botão "Tamanho real" mostra a etiqueta com as medidas de verdade
  em milímetros. Para acertar a medida na sua tela, use o botão de ajustes (canto direito) e
  encoste um cartão de crédito no monitor.
- **Ver com outra configuração:** mostra a mesma etiqueta como sairia em outra impressora
  (outra linguagem, resolução ou tamanho de etiqueta).
- **Imprimir de verdade:** manda a etiqueta para uma impressora real instalada no computador
  (por exemplo, uma Argox), para comparar a tela com o papel.
- **Editor:** escreva ou cole o código de uma etiqueta e veja o resultado na hora. Clique num
  item da prévia para trocar o texto, o tamanho ou a posição, ou arraste o item para movê-lo;
  o código se atualiza sozinho (setas movem 1 ponto; clique duas vezes no item para ir ao
  comando no código).

## Mais guias

| Guia                                                          | Para quê                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Instalar com a ajuda do Claude](docs/instalar-com-ia.md)     | Textos prontos para o Claude te guiar na instalação                        |
| [Onde testar a impressão](docs/onde-testar.md)                | Testar na tela pelo código, na tela pelo driver da Zebra/Argox ou no papel |
| [Usar a API](docs/usar-a-api.md)                              | Mandar etiquetas de scripts e de outros sistemas, com exemplos             |
| [Integração com outros projetos e IAs](docs/integracao-ia.md) | Usar com o Claude Code, o Codex ou a partir de outro projeto               |
| [Publicar uma versão](docs/publicar-versao.md)                | Gerar os zips prontos para baixar (para quem cuida do projeto)             |

---

# Detalhes técnicos

Esta parte é para quem vai integrar a impressora virtual com outros sistemas ou mexer no
código.

## Como as impressões chegam

```
Programas ──► impressora "Etiquetas-Virtual" ──┐
Qualquer programa ──► TCP 127.0.0.1:9100 (RAW) ─┤
Scripts / testes ──► POST /api/jobs ────────────┼──► renderização ──► interface web (ao vivo)
IA (Claude etc.) ──► MCP "imprimir_etiqueta" ────┘                └─► imagem de volta para a IA
```

- **Porta RAW 9100:** a mesma porta das impressoras de rede. Cada conexão TCP é uma impressão.
- **Impressora do sistema:** repassa os bytes para a porta 9100.
  - **Ubuntu e Mac:** fila "raw" do CUPS (`socket://127.0.0.1:9100`). No Ubuntu, o Wine lista
    as filas do CUPS, então programas Windows (como o OneHealth) imprimem nela normalmente. No
    Mac, programas comuns mandam PDF.
  - **Windows:** porta TCP/IP padrão `IMPRESSORA_VIRTUAL` (127.0.0.1:9100) com o driver
    "Generic / Text Only", que repassa o código sem mexer.
  - **Com o driver do fabricante:** filas a mais, com o driver da Zebra ou da Argox, na mesma
    porta, para programas que imprimem "como imagem" (veja [docs/onde-testar.md](docs/onde-testar.md)).
- **API HTTP** e **servidor MCP**, para automação e para a IA.

## Interface web

- **Impressões:** histórico ao vivo, com a miniatura de cada etiqueta. Cada nova impressão abre
  sozinha e sai da "boca" da impressora, sobre o liner, com réguas em milímetros.
- **Visualização:** "Ajustar" (cabe na tela), "Tamanho real" (milímetros reais; calibre com um
  cartão de crédito no botão de ajustes, no canto direito) e "1 ponto = 1 pixel" (cada ponto da
  cabeça térmica).
- **Ver com outra configuração:** renderiza a mesma impressão com outra linguagem, resolução ou tamanho.
- **Imprimir de verdade:** envia os bytes originais para uma impressora real (ex.: a Argox), pelo CUPS ou pelo spool do Windows,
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
| `POST`    | `/api/jobs/:id/forward`      | Envia para uma impressora real: `{"printer": "Argox"}`            |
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
pela impressora Etiquetas-Virtual, o arquivo é reconhecido pelos primeiros bytes. Detalhes em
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

### Perguntas de status

Alguns programas perguntam à impressora se ela está pronta antes de mandar a etiqueta. Pela porta
9100, a impressora virtual responde na hora, sempre dizendo que está tudo em ordem (com papel, sem
pausa, cabeça fechada):

- **ZPL `~HS`:** as três linhas de status da Zebra; o comprimento da etiqueta vem da configuração.
- **ZPL `~HI`:** identificação, com o modelo `IMPRESSORA-VIRTUAL` e os pontos por mm da resolução.
- **PPLA `<SOH>A`:** as 8 letras de status, todas `N` (nenhum erro).

Uma conexão que só traz perguntas de status não vira impressão no histórico. A resposta vale para
programas que se conectam direto à porta 9100; quem imprime por uma fila do Windows ou do CUPS
normalmente não faz essa pergunta, porque a fila não devolve a resposta ao programa.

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
  drivers/             envio para impressoras reais (CUPS no Linux e no Mac, spool no Windows)
web/                   interface (React + Vite)
scripts/               instalação e remoção (Ubuntu, Mac e Windows)
docs/                  guias de instalação e de uso
```

## Configuração

Variáveis de ambiente do servidor. No modo de desenvolvimento, copie `.env.example` para `.env`.
Os instaladores gravam as suas: no systemd (Ubuntu), no LaunchAgent (Mac) ou em
`%LOCALAPPDATA%\impressora-virtual\impressora.env` (Windows).

| Variável         | Padrão                         | O que é                                                                   |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------- |
| `PORT`           | `9180`                         | Porta da interface e da API                                               |
| `RAW_PORT`       | `9100`                         | Porta RAW (impressão direta); `0` desliga                                 |
| `DATA_DIR`       | pasta de dados do sistema (\*) | Onde ficam as impressões e a configuração                                 |
| `LOG_FILE`       | (nenhum)                       | Grava o log neste arquivo em vez da saída padrão                          |
| `MAX_JOBS`       | `300`                          | Quantas impressões manter no histórico                                    |
| `PRINTER_DRIVER` | `auto`                         | `auto` (Windows no Windows, CUPS no resto), `cups`, `windows` ou `mock`   |
| `UPDATE_CHECK`   | `true`                         | Consulta no GitHub se há versão nova para avisar na tela; `false` desliga |

(\*) `~/.local/share/impressora-virtual` (Linux), `~/Library/Application Support/impressora-virtual`
(Mac) ou `%LOCALAPPDATA%\impressora-virtual` (Windows).

**Aviso de versão nova:** quando há uma versão publicada mais nova que a instalada, a tela mostra
um aviso com o link para o guia de atualização do seu sistema. O servidor consulta o GitHub no
máximo a cada 6 horas (só o número da versão, nada é enviado) e, sem internet, simplesmente não
avisa. `GET /api/version` devolve a versão instalada e a mais nova.

Os instaladores aceitam `PORT` e `RAW_PORT` (ex.: `PORT=9181 ./scripts/instalar-ubuntu.sh`). No
Ubuntu e no Mac, `FILA` muda o nome da impressora e `--sem-cups` instala sem criar impressoras;
no Windows, `-SemImpressora` faz o mesmo.

| Sistema | Instalar                     | Desinstalar                     | Liga sozinha com                     |
| ------- | ---------------------------- | ------------------------------- | ------------------------------------ |
| Ubuntu  | `scripts/instalar-ubuntu.sh` | `scripts/desinstalar-ubuntu.sh` | serviço do systemd do usuário        |
| Mac     | `instalar-mac.command`       | `desinstalar-mac.command`       | LaunchAgent `impressora-virtual`     |
| Windows | `instalar-windows.cmd`       | `desinstalar-windows.cmd`       | tarefa agendada "Impressora Virtual" |

## Licença

MIT
