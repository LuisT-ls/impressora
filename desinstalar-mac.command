#!/bin/bash
# Dois cliques aqui (no Finder) removem a impressora virtual de etiquetas do Mac.
cd "$(dirname "$0")" || exit 1
bash scripts/desinstalar-mac.sh
echo
read -r -p "Aperte Enter para fechar esta janela."
