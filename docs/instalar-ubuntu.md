# Instalar no Ubuntu

Guia passo a passo para o **Ubuntu** (e outros Linux parecidos, como o Linux Mint), sem
precisar saber programar. Leva uns 10 minutos. [Voltar ao início](../README.md)

> Prefere que o Claude te acompanhe? Copie o texto pronto em
> [Instalar com a ajuda do Claude](instalar-com-ia.md#ubuntu-e-outros-linux-parecidos) e cole numa conversa com ele.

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
senha. Se você já tem o driver de uma impressora de etiquetas instalado (Zebra, Argox...), ela
pergunta se quer criar uma impressora virtual a mais com esse driver: responda **S** e aperte
Enter se quiser (para que serve: [Onde testar a impressão](onde-testar.md)). No fim aparece a
mensagem **"Pronto!"**.

O que a instalação faz por você:

- prepara a impressora virtual para **ligar sozinha** sempre que você entrar no computador;
- cria no Ubuntu uma impressora chamada **Etiquetas-Virtual**, que aparece na lista de
  impressoras dos programas.

A pasta `impressora` fica dentro da sua pasta pessoal. Não apague nem mova essa pasta: a
impressora virtual roda a partir dela.

**Sem o Git:** dá para usar o pacote pronto, que já vem compilado e instala em menos de um
minuto. Cole os dois comandos abaixo, um de cada vez:

```bash
cd ~ && wget -O impressora-virtual.zip https://github.com/LuisT-ls/impressora/releases/latest/download/impressora-virtual-ubuntu.zip && unzip -o impressora-virtual.zip && rm impressora-virtual.zip
```

```bash
cd ~/impressora-virtual && ./scripts/instalar-ubuntu.sh
```

Nesse caso a pasta se chama `impressora-virtual`. Para atualizar, repita os dois comandos.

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

### Onde testar e como mandar etiquetas de outros programas

- [Onde testar a impressão](onde-testar.md): na tela, pelo driver do fabricante (Zebra,
  Argox) ou no papel de verdade.
- [Usar a API](usar-a-api.md): mandar etiquetas de scripts e de outros sistemas.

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

Cole este comando. Ele desliga a impressora virtual, remove as impressoras **Etiquetas-Virtual**
e pergunta se você quer apagar o histórico de impressões:

```bash
~/impressora/scripts/desinstalar-ubuntu.sh
```

Depois, apague a pasta do programa:

```bash
rm -rf ~/impressora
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
com `^CI28` (UTF-8). Pela API, dá para escolher com a opção `encoding`; veja [Usar a API](usar-a-api.md).

**A porta 9100 ou 9180 já está em uso.**
Outro programa está usando a mesma porta. Feche esse programa, ou instale com outras portas:
`PORT=9181 RAW_PORT=9101 ./scripts/instalar-ubuntu.sh` (depois a tela fica em
http://127.0.0.1:9181).
