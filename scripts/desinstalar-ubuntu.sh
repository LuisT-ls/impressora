#!/usr/bin/env bash
# Remove a impressora virtual de etiquetas do Ubuntu: o serviço, as filas do CUPS que apontam para
# ela e, se você confirmar, o histórico de impressões.
set -euo pipefail

PORTA_RAW="${RAW_PORT:-9100}"
DADOS="${DATA_DIR:-$HOME/.local/share/impressora-virtual}"

echo "==> Desligando o serviço impressora-virtual"
systemctl --user disable --now impressora-virtual.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/impressora-virtual.service"
systemctl --user daemon-reload || true

SUDO=sudo
id -nG | tr ' ' '\n' | grep -qx lpadmin && SUDO=
echo "==> Removendo as filas do CUPS que apontam para a impressora virtual"
LANG=C lpstat -v 2>/dev/null | grep "socket://127.0.0.1:$PORTA_RAW\$" | while IFS= read -r linha; do
  nome="${linha#device for }"
  nome="${nome%%:*}"
  echo "    $nome"
  $SUDO lpadmin -x "$nome" </dev/tty
done

if [[ -d "$DADOS" && -t 0 ]]; then
  read -r -p "Apagar também o histórico de impressões ($DADOS)? [s/N] " resp
  [[ "$resp" =~ ^[sS] ]] && rm -rf "$DADOS"
fi

echo
echo "Pronto! A impressora virtual foi removida."
echo "A pasta do programa ($(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)) pode ser apagada à mão."
