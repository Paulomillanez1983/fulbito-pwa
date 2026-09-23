#!/usr/bin/env bash
#
# Corrige el destino del reenvio: la clave tiene que ir con "#", no pegada como si fuera parte de la
# ruta. El puente entiende "rtmp(s)://host:puerto/app#clave"; con la clave pegada con "/" se conectaba
# y el servidor del canal le cortaba la conexion con "EOF".
#
# Uso: sudo bash arreglar-destino2.sh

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

# De rtmps://host:443/app/clave  a  rtmps://host:443/app#clave
if [[ "${DESTINO}" == *"#"* ]]; then
  DESTINO_PUENTE="$DESTINO"
else
  DESTINO_PUENTE="${DESTINO%/*}#${DESTINO##*/}"
fi

echo "destino para el puente: $(echo "$DESTINO_PUENTE" | cut -c1-60)…(oculto)"

python3 - "$DESTINO_PUENTE" <<'PY'
import pathlib
import re
import sys

destino = sys.argv[1]
ruta = pathlib.Path("/etc/fulbito-puente/mediamtx.yml")
texto = ruta.read_text()

if re.search(r"^      - dest: ", texto, re.M):
    texto = re.sub(r"^      - dest: .*$", f"      - dest: {destino}", texto, count=1, flags=re.M)
    aviso = "destino corregido"
else:
    texto = texto.replace("    forward: []", f"    forward:\n      - dest: {destino}")
    aviso = "destino agregado"

ruta.write_text(texto)
print(aviso)
PY

systemctl restart fulbito-puente
sleep 3
echo -n "estado: "
systemctl is-active fulbito-puente
