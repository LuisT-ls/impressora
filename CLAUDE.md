# impressora (Impressora Virtual de Etiquetas)

Recebe comandos de impressoras de etiquetas (ZPL, PPLA, PPLB/EPL) pela porta RAW 9100, pela API
ou pelo MCP, e mostra como a etiqueta sairia no papel. Node 22 + TypeScript + Fastify 5;
interface em React + Vite (`web/`).

## Comandos

- `npm run check`: tipos (servidor e web), lint, formatação e testes. Rode antes de cada commit; é o que o CI roda.
- `npm test`: só os testes (Vitest, `test/**/*.test.ts`).
- `npm run dev`: API (9180) + porta RAW (9100) + interface com recarga (5173). Use `PRINTER_DRIVER=mock` sem CUPS.
- `npm run build`: compila `dist/` e `dist/web/`; o MCP roda de `dist/mcp.js`.

## Arquitetura

- Parsers em `src/render/languages/*.ts` transformam o texto num `LabelDoc` (`src/render/model.ts`),
  com todas as medidas em pontos (dots). `src/render/draw.ts` desenha o `LabelDoc` em PNG.
  Linguagem nova = parser novo que produz `LabelDoc`; não desenhe nada dentro dos parsers.
- Os bytes recebidos são lidos como latin1 (1 caractere = 1 byte) e cada parser decodifica os
  textos com a página de código da linguagem (`src/render/encoding.ts`). Não converta para UTF-8 antes.
- Códigos de barras cuja largura depende de regras da impressora (Code 128, Code 39, 2 de 5) são
  codificados em `src/render/barcode/linear.ts`; os demais vêm da bwip-js (`symbols.ts`).
- Comandos não suportados viram avisos (`warnings`), nunca erro.
- Envio a impressoras reais passa pela interface `PrinterDriver` (`src/drivers/`); comandos do CUPS
  rodam com `execFile` e `LANG=C`.

## Convenções

- ESM puro: imports relativos terminam em `.js` no servidor (no `web/` não).
- Imports só de tipo usam `import type`.
- Validação de entrada com zod nas rotas; `ZodError` vira 400 e `AppError` usa o próprio `statusCode`.
- Testes de rota usam `buildApp` com `JobStore` numa pasta temporária e `MockPrinterDriver`.
- Mudou um parser: adicione um teste em `test/render.test.ts` e confira a imagem gerada.
- Textos para o usuário (interface, avisos, README, descrições do MCP) em português.
