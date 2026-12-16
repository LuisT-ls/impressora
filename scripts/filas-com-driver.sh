#!/usr/bin/env bash
# Para cada impressora de etiquetas já instalada no CUPS (Zebra, Argox...), oferece criar uma fila
# "irmã" com o mesmo driver, apontando para a impressora virtual. Assim dá para ver a etiqueta
# exatamente como o driver a mandaria para a impressora real (útil para programas que imprimem
# "como imagem"). Usado pelos instaladores do Ubuntu e do Mac; pode rodar sozinho também.
#
# Variáveis: FILA (Etiquetas-Virtual), PORTA_RAW (9100), SUDO ("sudo" ou vazio).
set -euo pipefail

FILA="${FILA:-Etiquetas-Virtual}"
PORTA_RAW="${PORTA_RAW:-9100}"
SUDO="${SUDO-sudo}"
DESTINO="socket://127.0.0.1:$PORTA_RAW"
MARCAS='zebra|zdesigner|argox|seagull|tsc|elgin|datamax|godex|honeywell|intermec|sato|bematech'

# Sem alguém no teclado (ex.: instalação automática), não pergunta nada.
[[ -t 0 ]] || exit 0
command -v lpstat >/dev/null || exit 0

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
perguntou=0

# "device for Zebra_ZD220: usb://Zebra/ZD220" -> nome e endereço de cada impressora.
while IFS= read -r linha; do
  nome="${linha#device for }"
  nome="${nome%%:*}"
  uri="${linha#*: }"
  [[ "$uri" == "$DESTINO" ]] && continue
  # O CUPS entrega o PPD (o driver) de cada fila, sem precisar de administrador.
  ppd="$TMP/$nome.ppd"
  curl -fs "http://localhost:631/printers/$nome.ppd" -o "$ppd" || continue
  grep -Eiq "^\*(Manufacturer|ModelName|NickName):.*($MARCAS)" "$ppd" || continue

  if [[ $perguntou -eq 0 ]]; then
    echo
    echo "Encontrei impressoras de etiquetas com driver instalado neste computador."
    echo "Para cada uma, posso criar uma impressora virtual a mais que usa o mesmo driver"
    echo "(veja docs/onde-testar.md)."
    perguntou=1
  fi
  nova="$FILA-$nome"
  read -r -p "Criar \"$nova\" (driver da $nome)? [S/n] " resp </dev/tty || resp=n
  [[ "$resp" =~ ^[nN] ]] && continue
  $SUDO lpadmin -p "$nova" -E -v "$DESTINO" -P "$ppd" \
    -D "Impressora virtual com o driver de $nome" -L "Este computador"
  $SUDO cupsenable "$nova" || true
  $SUDO cupsaccept "$nova" || true
  echo "    criada: $nova"
done < <(LANG=C lpstat -v 2>/dev/null | grep '^device for ' || true)
