#!/usr/bin/env bash
#
# Prueba si el destino del canal (el RTMPS con su clave) acepta video, usando ffmpeg.
#
# Sirve para separar dos cosas: si el problema es el destino/clave, o si es el reenvio del puente.
# Manda 8 segundos de video de prueba y muestra lo que responde el servidor del canal.
#
# Uso: sudo bash probar-destino.sh

set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Hay que ejecutarlo como root (sudo)." >&2
  exit 1
fi

# shellcheck disable=SC1091
source /etc/fulbito-puente/secretos.env
if [[ -z "${DESTINO:-}" ]]; then
  echo "Falta DESTINO en secretos.env" >&2
  exit 1
fi

# Se oculta la clave en el mensaje: solo se muestra el principio.
echo "destino: $(echo "$DESTINO" | cut -c1-60)…(oculto)"

if ! command -v ffmpeg >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get install -y -qq ffmpeg >/dev/null 2>&1
fi

ffmpeg -hide_banner -loglevel info -re -f lavfi -i testsrc=size=640x360:rate=25 -t 8 \
  -c:v libx264 -preset ultrafast -g 50 -f flv "$DESTINO" 2>&1 | tail -12
