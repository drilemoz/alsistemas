#!/usr/bin/env bash
# Atualização local do painel AL Sistemas VPS, pelo mesmo worker da interface.
# Uso: sudo bash atualizar-vps.sh /caminho/AL-Sistemas-vX.Y.Z-VPS.zip
set -Eeuo pipefail
fail() { echo "ERRO: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || fail 'execute com sudo.'
[[ $# -eq 1 && -f "$1" && ! -L "$1" ]] || fail 'informe um ZIP regular.'
BASE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
CLI=/usr/local/libexec/update_cli.py
if [[ ! -f "$CLI" ]]; then
  # Primeira atualização de um painel anterior: execute este script do ZIP extraído confiável.
  CLI="$BASE/vps/admin/update_cli.py"
fi
[[ -f "$CLI" && ! -L "$CLI" ]] || fail 'adaptador ausente; extraia o pacote completo confiável.'
exec /usr/bin/python3 "$CLI" "$1"
