# Usar a API

A **API** é a porta de entrada para outros programas e scripts mandarem etiquetas para a
impressora virtual automaticamente, sem ninguém clicar em "imprimir". Ela fica no mesmo
endereço da tela: `http://127.0.0.1:9180/api`. [Voltar ao início](../README.md)

Os exemplos abaixo usam o **Terminal** no Mac e no Ubuntu, e o **PowerShell** no Windows
(menu Iniciar, digite `PowerShell` e abra). Em todos, a etiqueta aparece na tela da impressora
(http://127.0.0.1:9180) e a resposta traz os detalhes da impressão: tamanho, avisos e margens.

A impressora virtual precisa estar ligada, e a API só atende no mesmo computador.

## Mandar o código de uma etiqueta

Uma etiqueta ZPL escrita "Olá", de 60 × 40 mm.

**Mac e Ubuntu:**

```bash
curl -X POST http://127.0.0.1:9180/api/jobs \
  -H 'content-type: application/json' \
  -d '{"code": "^XA^CI28^FO40,40^A0N,40,40^FDOlá^FS^XZ", "widthMm": 60, "heightMm": 40}'
```

**Windows (PowerShell):**

```powershell
$etiqueta = @{ code = '^XA^CI28^FO40,40^A0N,40,40^FDOlá^FS^XZ'; widthMm = 60; heightMm = 40 }
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:9180/api/jobs -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes(($etiqueta | ConvertTo-Json)))
```

O que cada parte quer dizer:

| Campo                  | O que é                                                         | Exemplo                |
| ---------------------- | --------------------------------------------------------------- | ---------------------- |
| `code`                 | O código da etiqueta                                            | `^XA...^XZ`            |
| `widthMm` e `heightMm` | Largura e altura da etiqueta, em milímetros                     | `60` e `40`            |
| `language`             | A linguagem: `auto` (descobre sozinha), `zpl`, `ppla` ou `pplb` | `auto`                 |
| `dpi`                  | A resolução da impressora: 152, 203, 300 ou 600                 | `203`                  |
| `name`                 | Um nome para achar a impressão depois na lista                  | `"Etiqueta do pedido"` |

Só `code` é obrigatório. Sem os outros, valem os padrões configurados na tela da impressora.

## Mandar um PDF ou uma imagem

Troque `minha-etiqueta.pdf` pelo nome do seu arquivo. O comando precisa ser dado na pasta onde
o arquivo está.

**Mac e Ubuntu:**

```bash
curl -X POST http://127.0.0.1:9180/api/jobs \
  -H 'content-type: application/pdf' --data-binary @minha-etiqueta.pdf
```

**Windows (PowerShell):**

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:9180/api/jobs -ContentType 'application/pdf' -InFile .\minha-etiqueta.pdf
```

Para imagens, use `image/png`, `image/jpeg` ou `image/bmp` no lugar de `application/pdf`.

## Ver as últimas impressões

**Mac e Ubuntu:** `curl http://127.0.0.1:9180/api/jobs`

**Windows (PowerShell):** `Invoke-RestMethod http://127.0.0.1:9180/api/jobs`

## Mandar pela porta 9100, como para uma impressora de rede

Qualquer programa que sabe imprimir numa impressora de rede pode mandar a etiqueta para
`127.0.0.1`, porta `9100`. Cada conexão é uma impressão.

**Mac e Ubuntu:**

```bash
printf '^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ' | nc -w1 127.0.0.1 9100
```

**Windows (PowerShell):**

```powershell
$c = New-Object Net.Sockets.TcpClient('127.0.0.1', 9100); $b = [Text.Encoding]::ASCII.GetBytes('^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ'); $c.GetStream().Write($b, 0, $b.Length); $c.Close()
```

## Tudo o que a API faz

A lista completa das rotas e opções está na [parte técnica do README](../README.md#api). Para
usar a impressora virtual com uma IA (Claude Code, Codex) ou a partir de outro projeto, veja
[Integração com outros projetos e outras IAs](integracao-ia.md).
