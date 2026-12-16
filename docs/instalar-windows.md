# Instalar no Windows

Guia passo a passo para o **Windows 10 ou 11**, sem precisar saber programar. Leva uns 10
minutos. [Voltar ao início](../README.md)

> Prefere que o Claude te acompanhe? Copie o texto pronto em
> [Instalar com a ajuda do Claude](instalar-com-ia.md#windows) e cole numa conversa com ele.

## Do que você precisa

- Windows 10 ou 11.
- Conexão com a internet durante a instalação.
- Poder aprovar a pergunta "Deseja permitir que este aplicativo faça alterações?" (permissão
  de administrador). Se o computador é da empresa e você não tem essa permissão, peça ajuda ao
  suporte de TI.

Não precisa ter uma impressora de verdade.

## Passo 1: instalar o Node.js

O Node.js é o programa que faz a impressora virtual funcionar.

1. Entre em **https://nodejs.org**.
2. Clique no botão de download da versão **LTS** (a recomendada).
3. Abra o arquivo baixado e clique em **Next** (Avançar) até o fim, sem mudar nada.

Se você pular este passo, o instalador da impressora virtual oferece instalar o Node.js
sozinho (pelo winget, que vem no Windows 11). Se ele não conseguir, volte aqui.

## Passo 2: baixar a impressora virtual

1. Baixe o arquivo:
   **[impressora-virtual-windows.zip](https://github.com/LuisT-ls/impressora/releases/latest/download/impressora-virtual-windows.zip)**. Ele já vem
   pronto para instalar.
2. Abra a pasta **Downloads**, clique com o botão direito no arquivo
   **impressora-virtual-windows.zip** e escolha **Extrair tudo...**.
3. Em "Os arquivos serão extraídos para esta pasta", troque o caminho por uma pasta fixa, por
   exemplo `C:\Users\SeuNome\Documents`, e clique em **Extrair**.

Vai aparecer a pasta **impressora-virtual**. Não apague nem mova essa pasta depois de instalar: a
impressora virtual roda a partir dela.

> Se o link não funcionar, baixe o código
> ([impressora-main.zip](https://github.com/LuisT-ls/impressora/archive/refs/heads/main.zip)),
> que funciona igual, mas a instalação demora alguns minutos a mais porque precisa preparar
> tudo. Nesse caso a pasta se chama **impressora-main**. Quem usa o Git pode baixar com
> `git clone https://github.com/LuisT-ls/impressora.git`.

## Passo 3: instalar

1. Abra a pasta **impressora-virtual** (a que você extraiu).
2. Dê **dois cliques** em **instalar-windows** (o arquivo `instalar-windows.cmd`).
3. Se aparecer a tela azul **"O Windows protegeu o computador"**, clique em **Mais
   informações** e depois em **Executar assim mesmo**. O aviso aparece porque o arquivo veio da
   internet.
4. Uma janela preta abre e a instalação começa. Ela leva menos de um minuto.
5. Quando o Windows perguntar **"Deseja permitir que este aplicativo faça alterações?"**,
   clique em **Sim**. Essa permissão é para criar a impressora no Windows.
6. Se você já tem o driver de uma impressora de etiquetas instalado (Zebra, Argox...), a
   instalação pergunta se quer criar uma impressora virtual a mais com esse driver. Responda
   **S** e aperte Enter se quiser. Para que serve: veja [Onde testar a impressão](onde-testar.md).
7. No fim aparece **"Pronto!"** e o navegador abre a tela da impressora. Pode fechar a janela
   preta (aperte qualquer tecla).

O que a instalação fez:

- criou no Windows a impressora **Etiquetas-Virtual**, que aparece na lista de impressoras de
  todos os programas;
- deixou a impressora virtual **ligando sozinha** sempre que você entrar no Windows, sem abrir
  nenhuma janela.

## Passo 4: abrir a tela da impressora

Abra o navegador (Edge, Chrome, Firefox) e entre em:

**http://127.0.0.1:9180**

Cada etiqueta que chegar aparece ali na hora. Dica: salve o endereço nos favoritos. Ele só
funciona neste computador.

## Passo 5: fazer o primeiro teste

**Pela tela, sem nada instalado:** na tela da impressora, abra o **Editor**, cole o código
abaixo e veja a etiqueta aparecer enquanto digita.

```
^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ
```

**Pela impressora Etiquetas-Virtual:** abra o **Bloco de Notas**, cole o mesmo código, clique
em **Arquivo > Imprimir**, escolha **Etiquetas-Virtual** e clique em **Imprimir**. A etiqueta
escrita "Teste" aparece na tela da impressora virtual.

**Pelo PowerShell** (para quem prefere): abra o menu Iniciar, digite `PowerShell`, abra e cole:

```powershell
$c = New-Object Net.Sockets.TcpClient('127.0.0.1', 9100); $b = [Text.Encoding]::ASCII.GetBytes('^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ'); $c.GetStream().Write($b, 0, $b.Length); $c.Close()
```

## Usar no dia a dia

1. No programa, mande imprimir a etiqueta como sempre.
2. Na hora de escolher a impressora, escolha **Etiquetas-Virtual**.
3. Veja a etiqueta em http://127.0.0.1:9180.

Se a etiqueta não sair certa, ou chegar como texto solto, o programa provavelmente imprime
"como imagem". Veja [Onde testar a impressão](onde-testar.md) para usar o driver do fabricante.

Para mandar etiquetas de outros programas ou scripts, veja [Usar a API](usar-a-api.md).

## Ligar, desligar e ver se está funcionando

A impressora virtual liga sozinha quando você entra no Windows. Para mexer nela:

1. Abra o menu Iniciar, digite **Agendador de Tarefas** e abra.
2. Clique em **Biblioteca do Agendador de Tarefas** e procure **Impressora Virtual**.
3. Clique com o botão direito nela: **Executar** liga, **Finalizar** desliga.

O registro do que ela está fazendo (log) fica no arquivo
`%LOCALAPPDATA%\impressora-virtual\impressora.log`. Para abrir: aperte **Windows + R**, cole
esse caminho e aperte Enter.

## Atualizar para a versão mais nova

1. Baixe o ZIP de novo (Passo 2) e extraia **por cima** da pasta antiga, substituindo os
   arquivos.
2. Dê dois cliques em **instalar-windows** de novo.

As impressões que já estavam na tela continuam lá. Quem instalou pelo Git: `git pull` na pasta
e depois dois cliques em **instalar-windows**.

## Desinstalar

1. Dê dois cliques em **desinstalar-windows** (na pasta da impressora virtual).
2. Clique em **Sim** quando o Windows pedir permissão.
3. Responda se quer apagar também o histórico de impressões.
4. Depois, apague a pasta **impressora-virtual**.

## Problemas comuns

**O Windows não deixa abrir o instalador ("O Windows protegeu o computador").**
Clique em **Mais informações** e depois em **Executar assim mesmo**.

**A instalação diz "É preciso o Node.js 22 ou mais recente".**
Instale o Node.js (Passo 1), **feche a janela preta** e dê dois cliques no instalador de novo.

**A janela preta fecha logo ou mostra erro em vermelho.**
Leia a mensagem em vermelho. Se for sobre permissão, rode de novo e clique em **Sim** na
pergunta do Windows. Se for sobre a internet, confira a conexão e rode de novo.

**A tela http://127.0.0.1:9180 não abre.**
A impressora virtual está desligada. Ligue pelo Agendador de Tarefas (veja acima) ou rode o
instalador de novo. Se continuar, abra o log e procure linhas com `"level":50` (erros).

**A impressora Etiquetas-Virtual não aparece no programa.**
Feche e abra o programa. Para conferir se ela existe: **Configurações > Bluetooth e
dispositivos > Impressoras e scanners**.

**Mandei imprimir, mas nada apareceu na tela.**
Confira se escolheu a **Etiquetas-Virtual** e se a impressora virtual está ligada. Recarregue a
página do navegador.

**A porta 9100 ou 9180 já está em uso.**
Outro programa usa a mesma porta. No PowerShell, dentro da pasta da impressora virtual, instale
com outras portas:

```powershell
$env:PORT = 9181; $env:RAW_PORT = 9101; .\instalar-windows.cmd
```

Depois a tela fica em http://127.0.0.1:9181.
