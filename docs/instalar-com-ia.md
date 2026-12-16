# Instalar com a ajuda do Claude

Prefere que uma IA te acompanhe na instalação? Copie o texto do seu sistema e cole numa conversa
com o **Claude** (em claude.ai, no aplicativo do Claude ou no Claude Code). Para copiar, passe o
mouse sobre o quadro e clique no ícone de copiar, no canto direito. [Voltar ao início](../README.md)

O Claude vai funcionar de um destes dois jeitos:

- **Ele te guia:** na conversa comum (claude.ai ou aplicativo), ele explica um passo de cada
  vez, você faz no computador e conta o que apareceu.
- **Ele faz por você:** no Claude Code ou no aplicativo do Claude com acesso ao computador, ele
  roda os comandos sozinho e pede a sua aprovação antes de cada um.

Nos dois casos, quem aprova a senha do computador e a permissão de administrador é sempre você.

## Windows

```text
Quero instalar a "Impressora Virtual de Etiquetas" no meu computador com Windows. É um programa
gratuito e de código aberto: https://github.com/LuisT-ls/impressora

Siga o guia oficial de instalação para Windows:
https://raw.githubusercontent.com/LuisT-ls/impressora/main/docs/instalar-windows.md

Como quero que você me ajude:
- Eu não sou da área de tecnologia. Use palavras simples, em português, e me diga exatamente onde
  clicar ou o que colar.
- Se você consegue rodar comandos no meu computador, faça você mesmo, explicando antes o que cada
  passo faz. Se não consegue, me guie um passo de cada vez e espere eu dizer o que apareceu antes
  de seguir.
- Siga a ordem do guia: instalar o Node.js (versão LTS), baixar o ZIP da impressora virtual,
  extrair numa pasta fixa (ex.: Documentos) e rodar o instalar-windows.cmd.
- Avise antes de qualquer passo que vai pedir permissão de administrador.
- No fim, me ajude a fazer o primeiro teste e a abrir http://127.0.0.1:9180.
- Se aparecer um erro, use a seção "Problemas comuns" do guia antes de tentar outra coisa.
```

## Mac

```text
Quero instalar a "Impressora Virtual de Etiquetas" no meu Mac. É um programa gratuito e de
código aberto: https://github.com/LuisT-ls/impressora

Siga o guia oficial de instalação para Mac:
https://raw.githubusercontent.com/LuisT-ls/impressora/main/docs/instalar-mac.md

Como quero que você me ajude:
- Eu não sou da área de tecnologia. Use palavras simples, em português, e me diga exatamente onde
  clicar ou o que colar.
- Se você consegue rodar comandos no meu computador, faça você mesmo, explicando antes o que cada
  passo faz. Se não consegue, me guie um passo de cada vez e espere eu dizer o que apareceu antes
  de seguir.
- Siga a ordem do guia: instalar o Node.js (versão LTS), baixar o ZIP da impressora virtual,
  colocar a pasta num lugar fixo (ex.: Documentos) e abrir o instalar-mac.command.
- Avise antes de qualquer passo que vai pedir a senha do Mac, e me lembre que a senha não aparece
  enquanto eu digito.
- No fim, me ajude a fazer o primeiro teste e a abrir http://127.0.0.1:9180.
- Se aparecer um erro, use a seção "Problemas comuns" do guia antes de tentar outra coisa.
```

## Ubuntu (e outros Linux parecidos)

```text
Quero instalar a "Impressora Virtual de Etiquetas" no meu computador com Ubuntu. É um programa
gratuito e de código aberto: https://github.com/LuisT-ls/impressora

Siga o guia oficial de instalação para Ubuntu:
https://raw.githubusercontent.com/LuisT-ls/impressora/main/docs/instalar-ubuntu.md

Como quero que você me ajude:
- Eu não sou da área de tecnologia. Use palavras simples, em português, e me diga exatamente o que
  colar no Terminal (e lembre que no Terminal o colar é Ctrl + Shift + V).
- Se você consegue rodar comandos no meu computador, faça você mesmo, explicando antes o que cada
  passo faz. Se não consegue, me guie um passo de cada vez e espere eu dizer o que apareceu antes
  de seguir.
- Siga a ordem do guia: instalar Git, CUPS e Node.js (22 ou mais novo), baixar o projeto e rodar
  o scripts/instalar-ubuntu.sh.
- Avise antes de qualquer comando com sudo, e me lembre que a senha não aparece enquanto eu digito.
- No fim, me ajude a fazer o primeiro teste e a abrir http://127.0.0.1:9180.
- Se aparecer um erro, use a seção "Problemas comuns" do guia antes de tentar outra coisa.
```

## Depois de instalar

O mesmo vale para outras dúvidas. Exemplos do que dá para pedir ao Claude:

- "Leia https://raw.githubusercontent.com/LuisT-ls/impressora/main/docs/onde-testar.md e me
  ajude a criar a impressora virtual com o driver da minha Zebra."
- "Leia https://raw.githubusercontent.com/LuisT-ls/impressora/main/docs/usar-a-api.md e me
  mostre como mandar uma etiqueta do meu sistema para a impressora virtual."
- "Leia o guia de instalação do meu sistema e me ajude a desinstalar a impressora virtual."

Se o Claude não conseguir abrir os endereços, abra o guia aqui no GitHub, copie o texto todo e
cole na conversa junto com o pedido.
