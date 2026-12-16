# Onde testar a impressão

A mesma etiqueta pode ser testada em três lugares. Você escolhe na hora de imprimir, pela
impressora que seleciona no programa. [Voltar ao início](../README.md)

| Onde                                  | Impressora que você escolhe                                            | Gasta papel | Para quê                                                        |
| ------------------------------------- | ---------------------------------------------------------------------- | ----------- | --------------------------------------------------------------- |
| 1. Na tela, pelo código               | **Etiquetas-Virtual**                                                  | Não         | Programas que mandam o código da etiqueta (ZPL, PPLA, PPLB)     |
| 2. Na tela, pelo driver do fabricante | **Etiquetas-Virtual (ZDesigner...)** ou **Etiquetas-Virtual-Argox...** | Não         | Programas que imprimem "como imagem", pelo driver da impressora |
| 3. No papel                           | A sua impressora real (ex.: **Argox**)                                 | Sim         | Conferir o resultado final                                      |

Nos três casos, a prévia aparece em **http://127.0.0.1:9180** (menos no papel, claro).

## 1. Na tela, pelo código

É a impressora **Etiquetas-Virtual**, criada pelo instalador. Ela recebe exatamente o que o
programa manda e desenha a etiqueta.

- Serve para programas e sistemas que geram o código da etiqueta (ZPL para Zebra, PPLA ou PPLB
  para Argox), que é o caso mais comum em sistemas de etiquetas.
- No **Mac** e no **Ubuntu**, programas comuns (navegador, leitor de PDF) mandam um PDF para
  ela, e a tela mostra o PDF no tamanho da etiqueta.
- No **Windows**, ela usa o driver "Generic / Text Only", que repassa o código sem mexer. Um
  programa que imprime "como imagem" chega aqui como texto solto ou em branco: use a opção 2.

## 2. Na tela, pelo driver do fabricante

Muitos programas não mandam código: desenham a etiqueta como uma imagem e deixam o **driver**
da impressora (o programa da Zebra ou da Argox que vem com ela) transformar o desenho no código
que a impressora entende.

Para ver essas etiquetas, a impressora virtual usa o **mesmo driver** da sua impressora real,
só que mandando para a tela em vez do papel. A etiqueta aparece exatamente como iria para a
impressora, inclusive com os ajustes do driver.

**Como criar:** o instalador procura drivers de etiquetas já instalados no computador (Zebra,
ZDesigner, Argox, Seagull, TSC, Elgin, Datamax, Godex, Honeywell, Intermec, Sato, Bematech) e
pergunta, para cada um, se você quer criar a impressora virtual com aquele driver. Responda
**S**.

- **Windows:** ela aparece como **Etiquetas-Virtual (nome do driver)**.
- **Mac e Ubuntu:** ela aparece como **Etiquetas-Virtual-nome-da-impressora**.

**Instalou o driver depois?** Rode o instalador de novo: ele mantém o que já existe e pergunta
dos drivers novos. No Mac e no Ubuntu dá para rodar só essa parte, no Terminal, dentro da pasta
da impressora virtual: `./scripts/filas-com-driver.sh`.

**Ainda não tem o driver?** Baixe e instale o driver do fabricante como se fosse instalar a
impressora real (pode ser sem a impressora ligada) e depois rode o instalador de novo:

- Zebra: driver **ZDesigner**, no site de suporte da Zebra.
- Argox: driver **Seagull** (Windows), no site da Argox.

## 3. No papel

Para conferir o resultado final, imprima na impressora real como sempre, escolhendo ela no
programa. A impressora virtual não muda nada na impressora real.

Também dá para mandar para o papel uma etiqueta que já está na tela: abra a etiqueta na tela
da impressora virtual, vá em **Imprimir de verdade**, escolha a impressora real e clique em
enviar. Os bytes vão sem nenhuma conversão, como chegaram. Isso vale para etiquetas em código
(ZPL, PPLA, PPLB). Um PDF ou uma imagem precisa sair pelo programa de origem, porque só o driver
sabe convertê-los.

## Qual escolher?

- Não sabe como o seu programa imprime? Teste primeiro na **Etiquetas-Virtual**. Se a etiqueta
  aparecer certa, pronto. Se aparecer vazia, com texto estranho ou com aviso de comando
  desconhecido, use a opção 2.
- Mudou o layout da etiqueta? Confira na tela (opção 1 ou 2) quantas vezes precisar e, no fim,
  imprima uma no papel (opção 3).
