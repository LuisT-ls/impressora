#!/usr/bin/env bash
# Instala a impressora virtual de etiquetas no Mac:
#   1. compila o projeto;
#   2. cria um LaunchAgent, que liga o servidor sozinho ao entrar no Mac;
#   3. cria a fila "Etiquetas-Virtual" no CUPS (o sistema de impressão do Mac) apontando para a
#      porta RAW e, se você quiser, uma fila a mais para cada impressora instalada (ex.: Zebra).
#
# Uso: dois cliques em instalar-mac.command, ou no Terminal:
#      ./scripts/instalar-mac.sh            (instala tudo)
#      ./scripts/instalar-mac.sh --sem-cups (não cria impressoras)
set -euo pipefail

FILA="${FILA:-Etiquetas-Virtual}"
PORTA_RAW="${RAW_PORT:-9100}"
PORTA_WEB="${PORT:-9180}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DADOS="${DATA_DIR:-$HOME/Library/Application Support/impressora-virtual}"
LOG="$HOME/Library/Logs/impressora-virtual.log"
ROTULO="impressora-virtual"
PLIST="$HOME/Library/LaunchAgents/$ROTULO.plist"
SEM_CUPS=0
[[ "${1:-}" == "--sem-cups" ]] && SEM_CUPS=1

echo "==> Verificando o Node.js"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
  cat >&2 <<'MSG'
É preciso o Node.js 22 ou mais recente.
  - Baixe o instalador para macOS (versão LTS) em https://nodejs.org e instale; ou
  - com o Homebrew: brew install node
Depois, feche esta janela e rode o instalador de novo.
MSG
  exit 1
fi
NODE="$(command -v node)"

echo "==> Desligando a impressora virtual, se já estiver ligada"
launchctl bootout "gui/$(id -u)/$ROTULO" 2>/dev/null || true

cd "$DIR"
if [[ -f .pacote-pronto ]]; then
  # Veio do zip pronto (GitHub Releases): já está compilado. Tira a marca de "baixado da
  # internet", que faria o Mac bloquear a biblioteca de desenho.
  echo "==> Pacote pronto: nada para compilar"
  xattr -dr com.apple.quarantine "$DIR" 2>/dev/null || true
else
  echo "==> Instalando dependências e compilando (leva alguns minutos)"
  npm ci
  npm run build
fi

echo "==> Criando o LaunchAgent (liga sozinha ao entrar no Mac)"
mkdir -p "$HOME/Library/LaunchAgents" "$DADOS" "$(dirname "$LOG")"
# Escapa &, < e > para o XML do plist.
xml() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' <<<"$1"; }
cat >"$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ROTULO</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(xml "$NODE")</string>
    <string>$(xml "$DIR/dist/server.js")</string>
  </array>
  <key>WorkingDirectory</key><string>$(xml "$DIR")</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PORT</key><string>$PORTA_WEB</string>
    <key>RAW_PORT</key><string>$PORTA_RAW</string>
    <key>DATA_DIR</key><string>$(xml "$DADOS")</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>StandardOutPath</key><string>$(xml "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>
</dict>
</plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"

if [[ $SEM_CUPS -eq 0 ]]; then
  # O CUPS vem com o macOS. Criar impressoras pede a senha de administrador.
  echo "==> Criando a impressora \"$FILA\" (pede a senha de administrador do Mac)"
  # Fila "raw": o CUPS repassa os bytes sem converter. Programas comuns do Mac mandam PDF,
  # que a impressora virtual também entende.
  if ! sudo lpadmin -p "$FILA" -E -v "socket://127.0.0.1:$PORTA_RAW" -m raw \
    -D "Impressora virtual de etiquetas" -L "Este Mac" 2>/dev/null; then
    # Versões novas do CUPS podem recusar "-m raw": sem modelo a fila também fica raw.
    sudo lpadmin -p "$FILA" -E -v "socket://127.0.0.1:$PORTA_RAW" \
      -D "Impressora virtual de etiquetas" -L "Este Mac"
  fi
  sudo cupsenable "$FILA" || true
  sudo cupsaccept "$FILA" || true

  # Impressoras de etiquetas já instaladas: cada uma pode ganhar uma "irmã" virtual com o mesmo
  # driver, para ver a etiqueta exatamente como o driver a mandaria para a impressora real.
  FILA="$FILA" PORTA_RAW="$PORTA_RAW" SUDO=sudo "$DIR/scripts/filas-com-driver.sh"
fi

echo "==> Esperando a impressora virtual responder"
for _ in $(seq 1 20); do
  curl -fs "http://127.0.0.1:$PORTA_WEB/api/health" >/dev/null && break
  sleep 0.5
done
if ! curl -fs "http://127.0.0.1:$PORTA_WEB/api/health" >/dev/null; then
  echo "A impressora virtual não respondeu. Veja o log em $LOG" >&2
  exit 1
fi

cat <<FIM

Pronto!
  Tela da impressora:   http://127.0.0.1:$PORTA_WEB
  Porta RAW:            127.0.0.1:$PORTA_RAW
  Impressora:           $FILA
  Log:                  $LOG
  Teste rápido:         printf '^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ' | lp -d $FILA -o raw

Nos programas, escolha a impressora "$FILA" na hora de imprimir.
FIM
open "http://127.0.0.1:$PORTA_WEB" || true
