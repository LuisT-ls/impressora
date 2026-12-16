#!/bin/bash
# Dois cliques aqui (no Finder) instalam a impressora virtual de etiquetas no Mac.
cd "$(dirname "$0")" || exit 1
bash scripts/instalar-mac.sh
echo
read -r -p "Aperte Enter para fechar esta janela."
