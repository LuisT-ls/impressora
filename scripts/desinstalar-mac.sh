#!/usr/bin/env bash
# Remove a impressora virtual de etiquetas do Mac: o LaunchAgent, as impressoras que apontam para
# ela e, se você confirmar, o histórico de impressões.
set -euo pipefail

PORTA_RAW="${RAW_PORT:-9100}"
ROTULO="impressora-virtual"
DADOS="$HOME/Library/Application Support/impressora-virtual"

echo "==> Desligando a impressora virtual"
launchctl bootout "gui/$(id -u)/$ROTULO" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$ROTULO.plist"

echo "==> Removendo as impressoras virtuais (pede a senha de administrador do Mac)"
LANG=C lpstat -v 2>/dev/null | grep "socket://127.0.0.1:$PORTA_RAW\$" | while IFS= read -r linha; do
  nome="${linha#device for }"
  nome="${nome%%:*}"
  echo "    $nome"
  sudo lpadmin -x "$nome" </dev/tty
done

if [[ -d "$DADOS" && -t 0 ]]; then
  read -r -p "Apagar também o histórico de impressões ($DADOS)? [s/N] " resp
  [[ "$resp" =~ ^[sS] ]] && rm -rf "$DADOS"
fi

echo
echo "Pronto! A impressora virtual foi removida."
echo "A pasta do programa ($(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)) pode ser apagada à mão."
