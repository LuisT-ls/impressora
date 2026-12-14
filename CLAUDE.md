# impressora

API HTTP local (Node 22 + TypeScript + Fastify 5) para listar impressoras e enviar/cancelar
trabalhos de impressão via CUPS.

## Comandos

- `npm run check`: typecheck, lint, formatação e testes. Rode antes de cada commit; é o que o CI roda.
- `npm test`: só os testes (Vitest, arquivos em `test/**/*.test.ts`).
- `npm run dev`: servidor com recarga. Use `PRINTER_DRIVER=mock` quando não houver CUPS na máquina.

## Convenções

- ESM puro (`"type": "module"`): imports relativos terminam em `.js`, mesmo em arquivos `.ts`.
- Imports só de tipo usam `import type` (regra do ESLint).
- Toda a comunicação com o sistema de impressão passa pela interface `PrinterDriver`
  (`src/drivers/types.ts`). Rotas nunca chamam `lp`/`lpstat` diretamente.
- Comandos do CUPS rodam com `execFile` (nunca `exec`/shell) e `LANG=C`, e os parsers da saída
  ficam em funções puras testáveis em `src/drivers/cups.ts`.
- Validação de entrada com zod nas rotas; `ZodError` vira 400 e `AppError` usa o próprio
  `statusCode` (veja `src/app.ts`).
- Testes de rota usam `buildApp` com `MockPrinterDriver` e `app.inject`; testes do driver CUPS
  injetam um `CommandRunner` falso.
- Textos para o usuário (mensagens de erro, README) em português.
