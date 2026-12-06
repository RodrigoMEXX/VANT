#!/usr/bin/env bash
# VANT managed pilot for localhost only. Never loads a production .env.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
root=$PWD
api_port=3000
web_port=5175
data="$HOME/.vant-local-test/data"
if [[ ${1:-} == --smoke && $# == 1 ]]; then
  umask 077
  api_port=33007
  web_port=35175
  data=$(mktemp -d /tmp/vant-local-smoke.XXXXXX)
elif [[ $# != 0 ]]; then
  printf 'Uso: bash scripts/vant-local.sh [--smoke]\n' >&2
  exit 2
fi
origin="http://localhost:$web_port"
for path in api/node_modules frontend/node_modules/vite/bin/vite.js; do
  [[ -e "$path" ]] || { printf 'Falta %s. Instala dependencias desde los lockfiles.\n' "$path" >&2; exit 1; }
done
# Refuse dotenv overrides in this checkout. Environment vars are allowlisted below.
for dir in "$root" "$root/api" "$root/frontend"; do
  for file in "$dir"/.env "$dir"/.env.*; do
    if [[ -f "$file" && "$file" != "$dir"/.env.example ]]; then
      printf 'No inicio: %s contiene configuración ajena al piloto local.\n' "$file" >&2
      exit 1
    fi
  done
done
if command -v lsof >/dev/null 2>&1; then
  for port in "$api_port" "$web_port"; do
    if lsof -tiTCP:"$port" -sTCP:LISTEN >/dev/null; then
      printf 'No inicio: el puerto %s ya está ocupado. No detuve ningún proceso.\n' "$port" >&2
      exit 1
    fi
  done
fi
umask 077
[[ ! -L "$HOME/.vant-local-test" && ! -L "$data" ]] || { echo 'No inicio: la ruta de datos no debe ser un enlace.' >&2; exit 1; }
mkdir -p -- "$data"
[[ -O "$data" ]] || { echo 'No inicio: no eres dueño de la carpeta de datos.' >&2; exit 1; }
node_path=$(command -v node)
clean=(env -i HOME="$HOME" PATH="$PATH" TMPDIR=/tmp)
api_pid= web_pid=
cleanup() {
  for pid in "$api_pid" "$web_pid"; do
    [[ -z "$pid" ]] || kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"${clean[@]}" DATA_DIR="$data" BIND_HOST=127.0.0.1 PORT="$api_port" ORIGIN="$origin" RP_ID=localhost RP_NAME=VANT \
  VANT_MANAGED_ACCESS=1 TRAINERS=on PASSWORD_LOGIN=1 FIRST_USER_ADMIN=0 ADMIN_DATA_VIEW=0 ALLOW_GUEST=0 INVITE_ONLY=0 \
  "$node_path" "$root/api/server.js" &
api_pid=$!
(
  cd "$root/frontend"
  exec "${clean[@]}" API_TARGET="http://127.0.0.1:$api_port" API_ORIGIN="$origin" \
    "$node_path" node_modules/vite/bin/vite.js --host localhost --port "$web_port" --strictPort
) &
web_pid=$!
printf '\n  VANT local: %s\n  Datos: %s\n  Ctrl+C detiene ambos procesos.\n\n' "$origin" "$data"
while kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null; do sleep 1; done
echo 'Uno de los servicios se detuvo; se cerrará el otro.' >&2
exit 1
