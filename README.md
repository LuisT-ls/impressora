# impressora

Serviço local em Node.js + TypeScript que expõe uma API HTTP para listar impressoras,
enviar arquivos para impressão e acompanhar ou cancelar trabalhos. No Linux e no macOS
ele usa o CUPS (`lp`, `lpstat`, `cancel`); para desenvolvimento há um driver simulado,
em memória, que não precisa de impressora.

## Requisitos

- Node.js 22 ou mais recente
- CUPS instalado, para usar impressoras reais (no Debian/Ubuntu: `sudo apt install cups-client`)

## Como rodar

```bash
npm install
cp .env.example .env   # ajuste as variáveis se quiser
npm run dev            # servidor com recarga automática em http://127.0.0.1:3000
```

Para produção:

```bash
npm run build
npm start
```

## Configuração

Variáveis de ambiente (veja `.env.example`):

| Variável         | Padrão      | Descrição                                                      |
| ---------------- | ----------- | -------------------------------------------------------------- |
| `HOST`           | `127.0.0.1` | Endereço em que o servidor escuta                              |
| `PORT`           | `3000`      | Porta HTTP                                                     |
| `LOG_LEVEL`      | `info`      | `fatal`, `error`, `warn`, `info`, `debug`, `trace` ou `silent` |
| `PRINTER_DRIVER` | `cups`      | `cups` (impressoras reais) ou `mock` (simulado)                |
| `MAX_UPLOAD_MB`  | `20`        | Tamanho máximo do arquivo enviado                              |

## API

| Método   | Rota                   | Descrição                                                  |
| -------- | ---------------------- | ---------------------------------------------------------- |
| `GET`    | `/health`              | Verifica se o serviço está no ar                           |
| `GET`    | `/printers`            | Lista as impressoras e seus status                         |
| `GET`    | `/printers/:name`      | Detalhes de uma impressora                                 |
| `POST`   | `/printers/:name/jobs` | Envia um arquivo (multipart, campo `file`) para impressão  |
| `GET`    | `/jobs?printer=:name`  | Lista os trabalhos na fila (filtro de impressora opcional) |
| `DELETE` | `/jobs/:id`            | Cancela um trabalho                                        |

Opções de impressão vão na querystring: `copies` (1 a 999) e `title`.

```bash
curl http://127.0.0.1:3000/printers
curl -F file=@documento.pdf "http://127.0.0.1:3000/printers/HP_LaserJet/jobs?copies=2"
curl -X DELETE http://127.0.0.1:3000/jobs/HP_LaserJet-12
```

## Scripts

| Script              | O que faz                                            |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | Servidor em modo desenvolvimento (tsx watch)         |
| `npm run build`     | Compila para `dist/`                                 |
| `npm start`         | Roda a versão compilada                              |
| `npm test`          | Testes (Vitest)                                      |
| `npm run lint`      | ESLint                                               |
| `npm run format`    | Formata com Prettier                                 |
| `npm run typecheck` | Verificação de tipos                                 |
| `npm run check`     | typecheck + lint + formatação + testes (igual ao CI) |

## Estrutura

```
src/
  server.ts          ponto de entrada: lê a configuração e sobe o servidor
  app.ts             monta a aplicação Fastify (usado também nos testes)
  config.ts          variáveis de ambiente validadas com zod
  errors.ts          erros com código HTTP
  routes/printers.ts rotas de impressoras e trabalhos
  drivers/
    types.ts         interface PrinterDriver
    cups.ts          driver real (lp/lpstat/cancel)
    mock.ts          driver em memória
test/                testes com Vitest
```

## Segurança

O serviço não tem autenticação e, por padrão, escuta só em `127.0.0.1`. Antes de expô-lo
na rede (`HOST=0.0.0.0`), adicione autenticação.

## Licença

MIT
