#!/usr/bin/env bash
# Instala a impressora virtual de etiquetas no Ubuntu:
#   1. compila o projeto;
#   2. cria um serviço do usuário (systemd) que sobe o servidor no login;
#   3. cria a fila "Etiquetas-Virtual" no CUPS apontando para a porta RAW e, se você quiser,
#      uma fila a mais para cada impressora de etiquetas instalada (ex.: a Argox).
# O Wine enxerga as filas do CUPS, então o OneHealth passa a ver a nova impressora.
#
# Uso: ./scripts/instalar-ubuntu.sh            (instala tudo)
#      ./scripts/instalar-ubuntu.sh --sem-cups  (não mexe no CUPS)
set -euo pipefail

FILA="${FILA:-Etiquetas-Virtual}"
PORTA_RAW="${RAW_PORT:-9100}"
PORTA_WEB="${PORT:-9180}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DADOS="${DATA_DIR:-$HOME/.local/share/impressora-virtual}"
SEM_CUPS=0
[[ "${1:-}" == "--sem-cups" ]] && SEM_CUPS=1

echo "==> Verificando o Node.js"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
  echo "É preciso o Node.js 22 ou mais recente (https://nodejs.org)." >&2
  exit 1
fi
NODE="$(command -v node)"

cd "$DIR"
if [[ -f .pacote-pronto ]]; then
  # Veio do zip pronto (GitHub Releases): já está compilado.
  echo "==> Pacote pronto: nada para compilar"
else
  echo "==> Instalando dependências e compilando"
  npm ci
  npm run build
fi

echo "==> Criando o serviço impressora-virtual (systemd do usuário)"
mkdir -p "$HOME/.config/systemd/user" "$DADOS"
cat > "$HOME/.config/systemd/user/impressora-virtual.service" <<UNIT
[Unit]
Description=Impressora virtual de etiquetas (ZPL, PPLA, PPLB)
After=network.target

[Service]
WorkingDirectory=$DIR
ExecStart=$NODE $DIR/dist/server.js
Environment=PORT=$PORTA_WEB
Environment=RAW_PORT=$PORTA_RAW
Environment=DATA_DIR=$DADOS
Restart=on-failure

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now impressora-virtual.service
sleep 1
systemctl --user --no-pager --lines=3 status impressora-virtual.service || true

if [[ $SEM_CUPS -eq 0 ]]; then
  if ! command -v lpadmin >/dev/null; then
    echo "CUPS não encontrado. Instale com: sudo apt install cups" >&2
    exit 1
  fi
  # Quem está no grupo lpadmin (o padrão do primeiro usuário do Ubuntu) administra o CUPS sem sudo.
  SUDO=sudo
  if id -nG | tr ' ' '\n' | grep -qx lpadmin; then
    SUDO=
    echo "==> Criando a fila \"$FILA\" no CUPS"
  else
    echo "==> Criando a fila \"$FILA\" no CUPS (pede a senha do sudo)"
  fi
  # Fila "raw": o CUPS repassa os bytes sem converter, como faz com a Argox.
  if ! $SUDO lpadmin -p "$FILA" -E -v "socket://127.0.0.1:$PORTA_RAW" -m raw \
    -D "Impressora virtual de etiquetas" -L "Esta máquina" 2>/dev/null; then
    # Versões novas do CUPS podem recusar "-m raw": sem modelo a fila também fica raw.
    $SUDO lpadmin -p "$FILA" -E -v "socket://127.0.0.1:$PORTA_RAW" \
      -D "Impressora virtual de etiquetas" -L "Esta máquina"
  fi
  $SUDO cupsenable "$FILA" || true
  $SUDO cupsaccept "$FILA" || true
  lpstat -v "$FILA"

  # Impressoras de etiquetas já instaladas: cada uma pode ganhar uma "irmã" virtual com o mesmo
  # driver, para ver a etiqueta exatamente como o driver a mandaria para a impressora real.
  FILA="$FILA" PORTA_RAW="$PORTA_RAW" SUDO="$SUDO" "$DIR/scripts/filas-com-driver.sh"
fi

cat <<FIM

Pronto!
  Interface web:        http://127.0.0.1:$PORTA_WEB
  Porta RAW:            127.0.0.1:$PORTA_RAW
  Fila do CUPS:         $FILA
  Teste rápido:         printf '^XA^FO50,50^A0N,40,40^FDTeste^FS^XZ' | lp -d $FILA -o raw

No OneHealth (Wine), escolha a impressora "$FILA". Se ela não aparecer, feche e abra o
OneHealth (o Wine lê as impressoras do CUPS ao iniciar).
FIM
