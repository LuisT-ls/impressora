# Instalar no Mac

Guia passo a passo para o **macOS**, sem precisar saber programar. Leva uns 10 minutos.
[Voltar ao início](../README.md)

> Prefere que o Claude te acompanhe? Copie o texto pronto em
> [Instalar com a ajuda do Claude](instalar-com-ia.md#mac) e cole numa conversa com ele.

## Do que você precisa

- Um Mac com macOS 13 (Ventura) ou mais novo, com chip Apple (M1, M2...) ou Intel.
- Conexão com a internet durante a instalação.
- A senha de administrador do Mac (a mesma que você usa para instalar programas).

Não precisa ter uma impressora de verdade.

## Passo 1: instalar o Node.js

O Node.js é o programa que faz a impressora virtual funcionar.

1. Entre em **https://nodejs.org**.
2. Clique no botão de download da versão **LTS** (a recomendada) para macOS. O arquivo termina
   em `.pkg`.
3. Abra o arquivo baixado e clique em **Continuar** até o fim, sem mudar nada. O Mac vai pedir
   a sua senha.

Quem usa o Homebrew pode instalar com `brew install node`.

## Passo 2: baixar a impressora virtual

1. Baixe o arquivo:
   **[impressora-virtual-mac.zip](https://github.com/LuisT-ls/impressora/releases/latest/download/impressora-virtual-mac.zip)**. Ele já vem pronto
   para instalar e serve para Macs com chip Apple (M1, M2...) e com processador Intel.
2. Na pasta **Transferências** (Downloads), dê dois cliques no **impressora-virtual-mac.zip**.
   O Mac cria a pasta **impressora-virtual**.
3. Arraste a pasta **impressora-virtual** para a sua pasta pessoal (a da casinha, no Finder) ou
   para **Documentos**.

Não apague nem mova essa pasta depois de instalar: a impressora virtual roda a partir dela.

> Se o link não funcionar, baixe o código
> ([impressora-main.zip](https://github.com/LuisT-ls/impressora/archive/refs/heads/main.zip)),
> que funciona igual, mas a instalação demora alguns minutos a mais porque precisa preparar
> tudo. Nesse caso a pasta se chama **impressora-main**. Quem usa o Git pode baixar com
> `git clone https://github.com/LuisT-ls/impressora.git`.

## Passo 3: instalar

1. Abra a pasta **impressora-virtual**.
2. Clique com o **botão direito** (ou Control + clique) em **instalar-mac.command** e escolha
   **Abrir**. Na pergunta que aparece, clique em **Abrir** de novo.
   - Se o Mac disser que não pode abrir porque o desenvolvedor não foi verificado, abra
     **Ajustes do Sistema > Privacidade e Segurança**, role até o fim e clique em **Abrir
     Mesmo Assim** ao lado do nome do arquivo.
3. Uma janela do **Terminal** abre e a instalação começa. Ela leva menos de um minuto.
4. Quando pedir **Password**, digite a senha do Mac e aperte Enter. Enquanto você digita, nada
   aparece na tela (nem bolinhas). Isso é normal.
5. Se você já tem o driver de uma impressora de etiquetas instalado (Zebra, Argox...), a
   instalação pergunta se quer criar uma impressora virtual a mais com esse driver. Responda
   **S** e aperte Enter se quiser. Para que serve: veja [Onde testar a impressão](onde-testar.md).
6. No fim aparece **"Pronto!"** e o navegador abre a tela da impressora. Aperte Enter para
   fechar a janela.

O que a instalação fez:

- criou no Mac a impressora **Etiquetas-Virtual**, que aparece na lista de impressoras de todos
  os programas;
- deixou a impressora virtual **ligando sozinha** sempre que você entrar no Mac.

## Passo 4: abrir a tela da impressora

Abra o navegador (Safari, Chrome, Firefox) e entre em:

**http://127.0.0.1:9180**

Cada etiqueta que chegar aparece ali na hora. Dica: salve o endereço nos favoritos. Ele só
funciona neste Mac.

## Passo 5: fazer o primeiro teste

Abra o **Terminal** (aperte **Command + Espaço**, digite `Terminal` e aperte Enter), cole este
comando e aperte Enter:

```bash
printf '^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ' | lp -d Etiquetas-Virtual -o raw
```

Em um ou dois segundos aparece na tela uma etiqueta escrita **"Teste"**.

Sem Terminal: na tela da impressora, abra o **Editor**, cole o código
`^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ` e veja o resultado.

## Usar no dia a dia

1. No programa, mande imprimir a etiqueta como sempre (**Arquivo > Imprimir**).
2. Escolha a impressora **Etiquetas-Virtual**.
3. Veja a etiqueta em http://127.0.0.1:9180.

Programas comuns do Mac (Preview, Pages, navegador) mandam a etiqueta como PDF, e a impressora
virtual mostra o PDF no tamanho da etiqueta. Para ver o que o driver da Zebra ou da Argox
mandaria, veja [Onde testar a impressão](onde-testar.md).

Para mandar etiquetas de outros programas ou scripts, veja [Usar a API](usar-a-api.md).

## Ligar, desligar e ver se está funcionando

A impressora virtual liga sozinha quando você entra no Mac. Se precisar, use estes comandos no
Terminal:

| Para...                    | Comando                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------- |
| Ver se está ligada         | `launchctl print gui/$(id -u)/impressora-virtual \| grep state`                    |
| Desligar                   | `launchctl bootout gui/$(id -u)/impressora-virtual`                                |
| Ligar                      | `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/impressora-virtual.plist` |
| Ver o que ela está fazendo | `tail -f ~/Library/Logs/impressora-virtual.log`                                    |

Em "Ver se está ligada", `state = running` quer dizer que está funcionando. Para sair do log,
aperte **Control + C**.

## Atualizar para a versão mais nova

1. Baixe o ZIP de novo (Passo 2) e troque a pasta antiga pela nova, no mesmo lugar e com o mesmo
   nome.
2. Abra **instalar-mac.command** de novo (botão direito > Abrir).

As impressões que já estavam na tela continuam lá. Quem instalou pelo Git: `git pull` na pasta
e depois abra **instalar-mac.command** de novo.

## Desinstalar

1. Abra **desinstalar-mac.command** (botão direito > Abrir), na pasta da impressora virtual.
2. Digite a senha do Mac quando pedir.
3. Responda se quer apagar também o histórico de impressões.
4. Depois, apague a pasta **impressora-virtual**.

## Problemas comuns

**O Mac não deixa abrir o instalador.**
Use botão direito > **Abrir**, e não dois cliques. Se ainda não abrir, veja o Passo 3.

**A instalação diz "É preciso o Node.js 22 ou mais recente".**
Instale o Node.js (Passo 1), feche a janela do Terminal e abra o instalador de novo.

**A tela http://127.0.0.1:9180 não abre.**
A impressora virtual está desligada. Ligue com o comando da tabela acima, ou abra o instalador
de novo. Se continuar, veja o log.

**A impressora Etiquetas-Virtual não aparece no programa.**
Feche e abra o programa. Para conferir se ela existe: **Ajustes do Sistema > Impressoras e
Scanners**.

**Mandei imprimir, mas nada apareceu na tela.**
Confira se escolheu a **Etiquetas-Virtual** e se a impressora virtual está ligada. Recarregue a
página do navegador.

**A porta 9100 ou 9180 já está em uso.**
Outro programa usa a mesma porta. No Terminal, dentro da pasta da impressora virtual, instale
com outras portas: `PORT=9181 RAW_PORT=9101 ./scripts/instalar-mac.sh` (depois a tela fica em
http://127.0.0.1:9181).
