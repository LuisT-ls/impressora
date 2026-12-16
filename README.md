# Impressora Virtual de Etiquetas

Uma impressora de etiquetas que não gasta papel. Em vez de imprimir, ela mostra na tela como a
etiqueta sairia: no tamanho real, com textos, códigos de barras, QR Codes e imagens.

Serve para conferir etiquetas antes de imprimir de verdade, ou para testar etiquetas de
impressoras que você não tem (por exemplo, uma Zebra). Ela entende as linguagens das
impressoras térmicas (**ZPL**, **PPLA** e **PPLB/EPL**) e também **PDF** e **imagens**.

Este guia tem duas partes:

1. **[Guia para começar](#guia-para-começar)**: instalar e usar, passo a passo, sem precisar
   saber programar.
2. **[Detalhes técnicos](#detalhes-técnicos)**: API, MCP, linguagens suportadas e
   desenvolvimento.

---

# Guia para começar

## Do que você precisa

- Um computador com **Ubuntu** (o guia foi feito para ele; outras versões do Linux parecidas
  com o Ubuntu também costumam funcionar).
- Conexão com a internet durante a instalação.
- A senha do seu usuário no computador (o Ubuntu pede a senha para instalar programas).

Não precisa ter uma impressora de verdade.

## Como abrir o Terminal

Quase todos os passos abaixo são feitos no **Terminal**, uma janela onde você digita comandos.

- Aperte as teclas **Ctrl + Alt + T** ao mesmo tempo, ou
- clique em "Mostrar aplicativos" (os quadradinhos no canto da tela), digite `Terminal` e abra.

Para usar um comando deste guia: copie o texto do quadro cinza, cole no Terminal com
**Ctrl + Shift + V** (no Terminal o atalho tem o Shift) e aperte **Enter**.

Quando o Terminal pedir a **senha**, digite a senha do seu usuário e aperte Enter. Enquanto
você digita, nada aparece na tela (nem bolinhas). Isso é normal.

## Passo 1: instalar os programas necessários

A impressora virtual precisa de três programas: o **Git** (baixa o projeto), o **Node.js**
(faz a impressora funcionar) e o **CUPS** (o sistema de impressão do Ubuntu, que normalmente já
vem instalado).

Cole este comando e aperte Enter. Ele instala o Git, o CUPS e o `curl`:

```bash
sudo apt update && sudo apt install -y git cups curl
```

Agora instale o Node.js (versão 22 ou mais nova). A versão que vem no Ubuntu costuma ser
antiga, então use estes dois comandos, um de cada vez:

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
```

```bash
sudo apt install -y nodejs
```

Confira se deu certo:

```bash
node --version
```

Deve aparecer algo como `v24.x.x` (qualquer número a partir de `v22` serve). Se aparecer
`v18` ou `v20`, o Node.js antigo ainda está ativo: veja
[Problemas comuns](#problemas-comuns).

## Passo 2: baixar e instalar a impressora virtual

Cole os três comandos abaixo, um de cada vez:

```bash
git clone https://github.com/LuisT-ls/impressora.git
```

```bash
cd impressora
```

```bash
./scripts/instalar-ubuntu.sh
```

A instalação leva alguns minutos (ela baixa o que precisa e prepara tudo). Pode pedir a sua
senha. No fim aparece a mensagem **"Pronto!"**.

O que a instalação faz por você:

- prepara a impressora virtual para **ligar sozinha** sempre que você entrar no computador;
- cria no Ubuntu uma impressora chamada **Etiquetas-Virtual**, que aparece na lista de
  impressoras dos programas.

A pasta `impressora` fica dentro da sua pasta pessoal. Não apague nem mova essa pasta: a
impressora virtual roda a partir dela.

## Passo 3: abrir a tela da impressora

Abra o navegador (Firefox, Chrome etc.) e entre neste endereço:

**http://127.0.0.1:9180**

Essa é a tela da impressora virtual. Cada etiqueta que chegar aparece ali na hora, como se
saísse de uma impressora. Dica: salve o endereço nos favoritos.

O endereço só funciona neste computador. Ele não abre em outros computadores nem no celular.

## Passo 4: fazer o primeiro teste

Com a tela da impressora aberta no navegador, cole este comando no Terminal:

```bash
printf '^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ' | lp -d Etiquetas-Virtual -o raw
```

Em um ou dois segundos aparece na tela uma etiqueta escrita **"Teste"**. Funcionou!

Outra forma de testar, sem Terminal: na tela da impressora, abra o **Editor**, escreva ou cole
o código de uma etiqueta e veja o resultado enquanto digita.

## Como usar no dia a dia

### Imprimir de um programa (por exemplo, o OneHealth)

1. No programa, mande imprimir a etiqueta como sempre.
2. Na hora de escolher a impressora, escolha **Etiquetas-Virtual**.
3. Veja a etiqueta na tela da impressora virtual (http://127.0.0.1:9180).

Se a impressora **Etiquetas-Virtual** não aparecer na lista do programa, feche o programa e
abra de novo. Programas do Windows que rodam no Ubuntu pelo Wine (como o OneHealth) só leem a
lista de impressoras quando abrem.

### O que dá para fazer na tela da impressora

- **Impressões:** a lista de tudo que chegou, com uma miniatura de cada etiqueta. Clique numa
  delas para ver de perto.
- **Ver em tamanho real:** o botão "Tamanho real" mostra a etiqueta com as medidas de verdade
  em milímetros. Para acertar a medida na sua tela, use o botão de ajustes (canto direito) e
  encoste um cartão de crédito no monitor.
- **Ver com outra configuração:** mostra a mesma etiqueta como sairia em outra impressora
  (outra linguagem, resolução ou tamanho de etiqueta).
- **Imprimir de verdade:** manda a etiqueta para uma impressora real instalada no computador
  (por exemplo, uma Argox), para comparar a tela com o papel.
- **Editor:** escreva ou cole o código de uma etiqueta e veja o resultado na hora.

### Enviar etiquetas pela API

A **API** é a porta de entrada para outros programas e scripts mandarem etiquetas
automaticamente, sem ninguém clicar em "imprimir". Ela fica no mesmo endereço da tela:
`http://127.0.0.1:9180/api`.

Exemplo: mandar uma etiqueta pelo Terminal (cole tudo de uma vez):

```bash
curl -X POST http://127.0.0.1:9180/api/jobs \
  -H 'content-type: application/json' \
  -d '{"code": "^XA^CI28^FO40,40^A0N,40,40^FDOlá^FS^XZ", "widthMm": 60, "heightMm": 40}'
```

O que cada parte quer dizer:

- `code`: o código da etiqueta (aqui, uma etiqueta ZPL escrita "Olá");
- `widthMm` e `heightMm`: largura e altura da etiqueta, em milímetros.

A etiqueta aparece na tela da impressora, e o Terminal mostra uma resposta com os detalhes da
impressão (tamanho, avisos, margens). Para mandar um PDF ou uma imagem:

```bash
curl -X POST http://127.0.0.1:9180/api/jobs \
  -H 'content-type: application/pdf' --data-binary @minha-etiqueta.pdf
```

Troque `minha-etiqueta.pdf` pelo nome do seu arquivo (o comando precisa ser dado na pasta onde
o arquivo está). Para imagens, use `image/png` ou `image/jpeg` no lugar de `application/pdf`.

A lista completa do que a API faz está em [API](#api), na parte técnica.

## Ligar, desligar e ver se está funcionando

A impressora virtual liga sozinha quando você entra no computador. Se precisar, use estes
comandos no Terminal:

| Para...                          | Comando                                       |
| -------------------------------- | --------------------------------------------- |
| Ver se está ligada               | `systemctl --user status impressora-virtual`  |
| Ligar                            | `systemctl --user start impressora-virtual`   |
| Desligar                         | `systemctl --user stop impressora-virtual`    |
| Reiniciar                        | `systemctl --user restart impressora-virtual` |
| Ver o que ela está fazendo (log) | `journalctl --user -u impressora-virtual -f`  |

No "Ver se está ligada", procure a palavra **active (running)** em verde: quer dizer que está
funcionando. Para sair das telas de status e de log, aperte **q** ou **Ctrl + C**.

## Atualizar para a versão mais nova

```bash
cd ~/impressora && git pull && ./scripts/instalar-ubuntu.sh && systemctl --user restart impressora-virtual
```

As impressões que já estavam na tela continuam lá.

## Desinstalar

Cole os comandos abaixo, um de cada vez. O primeiro desliga a impressora virtual, o segundo
apaga a impressora **Etiquetas-Virtual** da lista e o último apaga os arquivos e o histórico de
impressões:

```bash
systemctl --user disable --now impressora-virtual && rm ~/.config/systemd/user/impressora-virtual.service
```

```bash
sudo lpadmin -x Etiquetas-Virtual
```

```bash
rm -rf ~/impressora ~/.local/share/impressora-virtual
```

## Problemas comuns

**A tela http://127.0.0.1:9180 não abre ("não é possível conectar").**
A impressora virtual está desligada. Rode `systemctl --user restart impressora-virtual`,
espere alguns segundos e recarregue a página. Se continuar, veja o log com
`journalctl --user -u impressora-virtual -n 50` e procure linhas com "error".

**A instalação diz "É preciso o Node.js 22 ou mais recente".**
O Node.js está faltando ou é antigo. Refaça o [Passo 1](#passo-1-instalar-os-programas-necessários).
Se `node --version` continuar mostrando uma versão antiga, feche o Terminal, abra outro e
confira de novo.

**A instalação diz "CUPS não encontrado".**
Rode `sudo apt install -y cups` e depois `./scripts/instalar-ubuntu.sh` de novo (dentro da
pasta `impressora`).

**A impressora Etiquetas-Virtual não aparece no programa.**
Feche e abra o programa. Para conferir se ela existe no Ubuntu, rode
`lpstat -v Etiquetas-Virtual`: deve aparecer `socket://127.0.0.1:9100`.

**Mandei imprimir, mas nada apareceu na tela.**
Confira se a impressora escolhida foi a **Etiquetas-Virtual** e se a impressora virtual está
ligada (veja [Ligar, desligar e ver se está funcionando](#ligar-desligar-e-ver-se-está-funcionando)).
Recarregue a página do navegador.

**A etiqueta aparece, mas com avisos.**
Os avisos indicam comandos da etiqueta que a impressora virtual não conhece ou não desenha
(por exemplo, um comando digitado errado). O resto da etiqueta é mostrado normalmente.

**Os acentos saem errados.**
Cada impressora usa um jeito de guardar letras acentuadas. Em etiquetas ZPL, comece o código
com `^CI28` (UTF-8). Pela API, dá para escolher com a opção `encoding`; veja [API](#api).

**A porta 9100 ou 9180 já está em uso.**
Outro programa está usando a mesma porta. Feche esse programa, ou instale com outras portas:
`PORT=9181 RAW_PORT=9101 ./scripts/instalar-ubuntu.sh` (depois a tela fica em
http://127.0.0.1:9181).

---

# Detalhes técnicos

Esta parte é para quem vai integrar a impressora virtual com outros sistemas ou mexer no
código.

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

## Configuração

A instalação usa estes valores, que podem ser trocados ao rodar `./scripts/instalar-ubuntu.sh`
(por exemplo, `PORT=9181 ./scripts/instalar-ubuntu.sh`). No modo de desenvolvimento, copie
`.env.example` para `.env`.

| Variável         | Padrão                              | O que é                                               |
| ---------------- | ----------------------------------- | ----------------------------------------------------- |
| `PORT`           | `9180`                              | Porta da interface e da API                           |
| `RAW_PORT`       | `9100`                              | Porta RAW (impressão direta); `0` desliga             |
| `DATA_DIR`       | `~/.local/share/impressora-virtual` | Onde ficam as impressões e a configuração             |
| `FILA`           | `Etiquetas-Virtual`                 | Nome da fila criada no CUPS                           |
| `MAX_JOBS`       | `300`                               | Quantas impressões manter no histórico                |
| `PRINTER_DRIVER` | `cups`                              | `cups` ou `mock` (envio a impressoras reais simulado) |

Para criar só o serviço, sem mexer no CUPS: `./scripts/instalar-ubuntu.sh --sem-cups`.

## Licença

MIT
