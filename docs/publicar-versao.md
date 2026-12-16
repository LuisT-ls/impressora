# Publicar uma versão (zip pronto para baixar)

Este guia é para quem cuida do projeto. Quem só quer instalar não precisa dele.

Cada versão publicada gera três arquivos prontos, já compilados, em
[Releases](https://github.com/LuisT-ls/impressora/releases):

| Arquivo                          | Sistema                            |
| -------------------------------- | ---------------------------------- |
| `impressora-virtual-windows.zip` | Windows 10 e 11 (64 bits)          |
| `impressora-virtual-mac.zip`     | Mac com chip Apple e com Intel     |
| `impressora-virtual-ubuntu.zip`  | Ubuntu e Linux Mint (64 bits, x86) |

Os guias de instalação apontam para
`https://github.com/LuisT-ls/impressora/releases/latest/download/<arquivo>`, que sempre baixa a
versão mais nova. Quem instala ainda precisa do Node.js 22 ou mais recente, mas não precisa do
Git nem de compilar nada: o instalador vê o arquivo `.pacote-pronto` e pula essa parte.

## Como publicar

1. Aumente o número em `"version"` no `package.json` (ex.: de `0.1.0` para `0.2.0`) e mescle
   essa mudança na `main`. A mesma versão não pode ser publicada duas vezes.
2. No GitHub, abra **Actions > Publicar versão** e clique em **Run workflow** (deixe a branch
   `main`).
3. Em uns 10 minutos aparece a versão `v0.2.0` em Releases, com os três zips e a lista do que
   mudou desde a anterior.

Antes de montar os zips, o workflow roda os testes nos três sistemas e confere se cada pacote
liga, desenha uma etiqueta e abre a tela. Se algo falhar, nada é publicado.

## Como o zip é montado

O script [`scripts/empacotar.sh`](../scripts/empacotar.sh) copia `dist/`, `docs/`, `scripts/`
e os instaladores, instala só as dependências de uso (`npm ci --omit=dev`) e tira o que só serve
para compilar a tela. A biblioteca de desenho tem um binário diferente para cada sistema:

- **Windows e Ubuntu:** o zip é montado no próprio sistema, e o pacote é ligado para conferir.
- **Mac:** o zip é montado no Linux, trocando os binários do Linux pelos do Mac (chip Apple e
  Intel). O GitHub muitas vezes fica sem Mac livre, e a publicação travava esperando. Aqui o
  pacote não é ligado; o código já é testado no Mac pelo CI de cada PR.

Num PR que mexe no empacotamento (o script, os instaladores, o workflow ou o `package.json`),
o mesmo workflow gera os zips sem publicar, para conferir. Eles ficam por 7 dias na página da
execução, em **Artifacts**.
