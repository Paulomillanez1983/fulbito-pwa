#!/usr/bin/env bash
#
# Hace que el puente reenvie el video CON SONIDO.
#
# El problema: el navegador manda el sonido en formato Opus (es lo que usan las videollamadas), y RTMP
# (el que piden Kick y YouTube) solo lleva AAC. El reenvio nativo del puente copia tal cual, asi que el
# sonido se perdia: el video llegaba y no se escuchaba nada.
#
# La solucion: en vez del reenvio nativo, se usa ffmpeg tomando la misma senal: la imagen se COPIA (no se
# re-comprime, no se pierde calidad ni hace falta mas maquina) y el sonido se convierte a AAC.
#
# Uso: sudo bash relay-con-audio.sh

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

# OJO: ffmpeg quiere la clave pegada con barra (rtmps://host:443/app/clave), al reves que el reenvio
# nativo del puente, que la quiere con "#". Aca se usa tal cual viene en secretos.env.
DESTINO_PUENTE="$DESTINO"

echo "destino: $(echo "$DESTINO_PUENTE" | cut -c1-58)…(oculto)"

if ! command -v ffmpeg >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get install -y -qq ffmpeg >/dev/null 2>&1
fi

python3 - "$DESTINO_PUENTE" <<'PY'
import pathlib
import re
import sys

destino = sys.argv[1]
ruta = pathlib.Path("/etc/fulbito-puente/mediamtx.yml")
texto = ruta.read_text()

# Fuera el reenvio nativo (se copiaba el sonido Opus, que RTMP no entiende).
texto = re.sub(r"\n    forward:\n      - dest: .*", "", texto)
texto = texto.replace("    forward: []", "")

# Y en su lugar, ffmpeg: imagen copiada tal cual, sonido convertido a AAC.
orden = (
    "    runOnReady: \"ffmpeg -hide_banner -loglevel warning -nostdin "
    "-i rtsp://127.0.0.1:$RTSP_PORT/$MTX_PATH "
    f"-c:v copy -c:a aac -b:a 128k -ar 48000 -f flv {destino}\"\n"
    "    runOnReadyRestart: yes\n"
)

# Se limpia el comentario que quedo de la instalacion (cuando no habia destino).
texto = re.sub(r"\n    # Falta DESTINO[^\n]*", "", texto)

if "runOnReady:" in texto:
    texto = re.sub(r"    runOnReady: .*\n(    runOnReadyRestart: .*\n)?", orden, texto, count=1)
else:
    # Se mete justo despues de la clave de publicacion (ancla simple: no depende de que haya comentarios
    # ni de como este ordenado el resto del camino).
    texto = re.sub(r"(    publishPass: [^\n]*\n)", r"\1" + orden, texto, count=1)

ruta.write_text(texto)
print("configuracion actualizada")
PY

systemctl restart fulbito-puente
sleep 3
echo -n "estado del servicio: "
systemctl is-active fulbito-puente
echo -n "linea de reenvio puesta: "
grep -c "runOnReady: \"ffmpeg" /etc/fulbito-puente/mediamtx.yml || true
