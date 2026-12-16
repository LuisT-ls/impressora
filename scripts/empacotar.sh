#!/usr/bin/env bash
# Monta o pacote pronto para baixar (zip), já compilado, para um sistema:
#   ./scripts/empacotar.sh windows|mac|ubuntu
# Roda no CI (workflow "Publicar versão"), depois de `npm ci` e `npm run build`. A biblioteca de
# desenho (@napi-rs/canvas) tem um binário por sistema: o Windows e o Ubuntu são montados no
# próprio sistema; o do Mac é montado no Linux (o GitHub nem sempre tem Mac livre), trocando os
# binários do Linux pelos do Mac. Só dá para ligar o pacote e conferir no próprio sistema.
# Gera pacote/impressora-virtual-<sistema>.zip com a pasta impressora-virtual/ dentro.
set -euo pipefail

SISTEMA="${1:?Uso: empacotar.sh windows|mac|ubuntu}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SAIDA="$DIR/pacote"
PASTA="$SAIDA/impressora-virtual"
cd "$DIR"

[[ -f dist/server.js && -f dist/web/index.html ]] || {
  echo "Falta compilar: rode npm ci e npm run build antes." >&2
  exit 1
}

echo "==> Copiando os arquivos"
rm -rf "$SAIDA"
mkdir -p "$PASTA"
cp -R dist docs scripts package.json package-lock.json .nvmrc LICENSE README.md "$PASTA/"
cp ./*.cmd ./*.command "$PASTA/"
rm -f "$PASTA/scripts/empacotar.sh"

echo "==> Instalando só as dependências de uso (sem as de desenvolvimento)"
(cd "$PASTA" && npm ci --omit=dev --no-audit --no-fund)
rm -rf "$PASTA/node_modules/.bin"
# A tela já vem pronta em dist/web: estes só servem para compilá-la.
rm -rf "$PASTA/node_modules/react" "$PASTA/node_modules/react-dom" \
  "$PASTA/node_modules/lucide-react" "$PASTA/node_modules/scheduler"
# No Ubuntu basta o binário para glibc (o musl é do Alpine).
[[ "$SISTEMA" == ubuntu ]] && rm -rf "$PASTA"/node_modules/@napi-rs/canvas-linux-*-musl

case "$(uname -s)" in
  Darwin) HOST=mac ;;
  Linux) HOST=ubuntu ;;
  *) HOST=windows ;;
esac

if [[ "$SISTEMA" == mac ]]; then
  # Fica só com os binários do Mac: chip Apple (arm64) e Intel (x64).
  for dir in "$PASTA"/node_modules/@napi-rs/canvas-*; do
    [[ "$dir" == */canvas-darwin-* ]] || rm -rf "$dir"
  done
  versao="$(node -p "require('$PASTA/node_modules/@napi-rs/canvas/package.json').version")"
  for arq in arm64 x64; do
    destino="$PASTA/node_modules/@napi-rs/canvas-darwin-$arq"
    [[ -d "$destino" ]] && continue
    echo "==> Juntando o binário darwin-$arq"
    tmp="$(mktemp -d)"
    (cd "$tmp" && npm pack --silent "@napi-rs/canvas-darwin-$arq@$versao" >/dev/null)
    mkdir -p "$destino"
    tar -xzf "$tmp"/*.tgz -C "$destino" --strip-components=1
    rm -rf "$tmp"
  done
fi

# Avisa os instaladores que não precisam compilar nem baixar dependências.
node -e "
const v = require('./package.json').version;
require('fs').writeFileSync(process.argv[1], 'versao=' + v + '\nsistema=' + process.argv[2] + '\n');
" "$PASTA/.pacote-pronto" "$SISTEMA"

if [[ "$HOST" != "$SISTEMA" ]]; then
  echo "==> Montado fora do $SISTEMA: o pacote não é ligado aqui (o CI testa o código no $SISTEMA)"
  for arq in arm64 x64; do
    ls "$PASTA"/node_modules/@napi-rs/canvas-darwin-$arq/*.node >/dev/null
  done
else
echo "==> Conferindo se o pacote liga e desenha uma etiqueta"
porta_web=19180
dados="$(mktemp -d)"
(cd "$PASTA" && PORT=$porta_web RAW_PORT=0 DATA_DIR="$dados" PRINTER_DRIVER=mock exec node dist/server.js) &
pid=$!
trap 'kill $pid 2>/dev/null || true' EXIT
ok=0
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$porta_web/api/health" >/dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 1
done
[[ $ok -eq 1 ]] || {
  echo "O pacote não ligou." >&2
  exit 1
}
curl -fsS -X POST "http://127.0.0.1:$porta_web/api/render" -H 'content-type: application/json' \
  -d '{"code":"^XA^FO20,20^A0N,30,30^FDTeste^FS^XZ"}' | grep -q '"png":"data:image/png' || {
  echo "O pacote ligou, mas não desenhou a etiqueta." >&2
  exit 1
}
curl -fsS "http://127.0.0.1:$porta_web/" | grep -qi '<html' || {
  echo "A tela não abriu." >&2
  exit 1
}
kill $pid
wait $pid 2>/dev/null || true
trap - EXIT
rm -rf "$dados"
fi

echo "==> Compactando"
zip_nome="impressora-virtual-$SISTEMA.zip"
cd "$SAIDA"
if [[ "$SISTEMA" == windows ]]; then
  7z a -tzip -bso0 "$zip_nome" impressora-virtual
else
  # -y guarda links como links; -r inclui as subpastas. As permissões de execução vão junto.
  zip -qry "$zip_nome" impressora-virtual
fi
ls -l "$SAIDA/$zip_nome"
