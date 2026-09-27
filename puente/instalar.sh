#!/usr/bin/env bash
#
# Instalador del puente de transmision de Fulbito TV.
#
# Que hace: deja andando, en un servidor Linux limpio (Ubuntu 22.04/24.04), el "traductor" que recibe el
# video desde el navegador del telefono (WebRTC / WHIP) y lo reenvia al canal de Fulbito en RTMP.
#
# Uso:
#   1) copiar este script al servidor y entrar por SSH
#   2) sudo bash instalar.sh
#   3) llenar el DESTINO en /etc/fulbito-puente/secretos.env (la direccion RTMPS del canal con su clave)
#   4) sudo systemctl restart fulbito-puente
#
# NO hace falta dominio ni certificado: el telefono no habla directo con este servidor. El "apreton de
# manos" pasa por una ruta de la app (que es https y ademas revisa los permisos), y el video viaja
# directo por UDP, que ningun proxy puede llevar. El puente escucha en http, adentro de la nube.
#
# Puertos que hay que abrir tambien en el cortafuegos de la NUBE (no alcanza con ufw):
#   8889/tcp  el apreton de manos
#   8189/udp  el video (sin este no se ve nada)
#   8189/tcp  el video por TCP, para redes de celular que bloquean UDP
#
# El archivo se valido en cuanto a las claves de configuracion contra el mediamtx.yml de fabrica y
# arrancando el puente con esta misma configuracion. Todavia no se corrio en un servidor real.

set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Hay que ejecutarlo como root (sudo)." >&2
  exit 1
fi

CASA="/etc/fulbito-puente"
VERSION_MEDIAMTX="${MEDIAMTX_VERSION:-v1.21.1}"
PUERTO_APRETON=8889
PUERTO_VIDEO=8189
PUERTO_RTMP=1935

echo "==> 1/7 Paquetes base"
apt-get update -qq
apt-get install -y -qq curl tar ufw >/dev/null

echo "==> 2/7 Usuario y carpetas"
id -u fulbito-puente >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin fulbito-puente
mkdir -p "$CASA"

echo "==> 3/7 MediaMTX"
if [[ ! -x /usr/local/bin/mediamtx ]]; then
  # La version se fija para que una actualizacion no cambie el comportamiento sin que nos enteremos.
  COMODO="$(uname -m)"
  case "$COMODO" in
    x86_64) ARQUITECTURA="amd64" ;;
    aarch64) ARQUITECTURA="arm64" ;;
    *) echo "Arquitectura no soportada: $COMODO" >&2; exit 1 ;;
  esac
  curl -sSL -o /tmp/mediamtx.tar.gz "https://github.com/bluenviron/mediamtx/releases/download/${VERSION_MEDIAMTX}/mediamtx_${VERSION_MEDIAMTX}_linux_${ARQUITECTURA}.tar.gz"
  tar -xzf /tmp/mediamtx.tar.gz -C /tmp mediamtx
  install -m 0755 /tmp/mediamtx /usr/local/bin/mediamtx
  rm -f /tmp/mediamtx.tar.gz /tmp/mediamtx
fi

echo "==> 4/7 Secretos"
if [[ ! -f "$CASA/secretos.env" ]]; then
  CLAVE="$(openssl rand -hex 16 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  cat > "$CASA/secretos.env" <<SECRETOS
# Datos del canal de Fulbito (los muestra la app, en "Ver los datos").
# DESTINO: la direccion RTMPS del canal con la clave pegada al final, todo en una linea. Por ejemplo:
#   DESTINO="rtmps://host.global-contribute.live-video.net:443/app/sk_us-xxxx"
DESTINO=""

# Usuario y clave con los que la app le habla al puente. Van en la app (Vercel).
PUENTE_USUARIO="fulbito"
PUENTE_CLAVE="${CLAVE}"
SECRETOS
  chmod 600 "$CASA/secretos.env"
  echo "   (se creo $CASA/secretos.env: hay que completar DESTINO)"
fi
# shellcheck disable=SC1090
source "$CASA/secretos.env"

# La IP publica: es la que el telefono necesita para mandar el video.
IP_PUBLICA="$(curl -s --max-time 10 https://api.ipify.org || true)"
[[ -z "$IP_PUBLICA" ]] && IP_PUBLICA="$(hostname -I 2>/dev/null | awk '{print $1}')"
[[ -z "$IP_PUBLICA" ]] && IP_PUBLICA="127.0.0.1"

# Sin destino no hay reenvio: se deja dicho en el archivo en vez de romper el arranque.
#
# El reenvio NO se hace con el que trae MediaMTX. El navegador manda el sonido en Opus (lo mismo que usan
# las videollamadas) y RTMP lleva unicamente AAC: el reenvio nativo copiaba el Opus y el canal salia MUDO.
# Por eso el reenvio lo hace ffmpeg, que COPIA la imagen (no la vuelve a comprimir: no pierde calidad ni
# gasta el servidor) y convierte el sonido a AAC.
if [[ -n "${DESTINO:-}" ]]; then
  # Ojo con la clave del canal: ffmpeg la quiere pegada con una BARRA; el reenvio nativo la queria con #.
  DESTINO_PUENTE="$DESTINO"
  BLOQUE_DESTINO="    # El reenvio al canal de Fulbito: la imagen se copia y el sonido se pasa a AAC.
    # La clave del canal vive aca, nunca en la pagina.
    # Los numeros estan elegidos para que la maquina gratis de Oracle casi no gaste: la imagen se copia
    # (-c:v copy, no se re-comprime), el sonido va en MONO y a 64 kbps (-ac 1 -b:a 64k: la mitad de datos
    # que 128 kbps estereo), ffmpeg se limita a UN hilo (-threads 1, para no comerse los nucleos y que no
    # se corte el video que sube el telefono) y sin buffer (-fflags nobuffer -flags low_delay), para que
    # lo que se ve en el canal este cerca en el tiempo de lo que pasa en el venue.
    runOnReady: \"ffmpeg -hide_banner -loglevel warning -nostdin -threads 1 -fflags nobuffer -flags low_delay -i rtsp://127.0.0.1:\$RTSP_PORT/\$MTX_PATH -c:v copy -c:a aac -b:a 64k -ac 1 -ar 48000 -flvflags no_duration_filesize -f flv ${DESTINO_PUENTE}\"
    # Si el canal se cae, la red se corta o el telefono se reconecta, el reenvio vuelve solo.
    runOnReadyRestart: yes"
else
  BLOQUE_DESTINO="    # Falta DESTINO en secretos.env: sin esto ni el video ni el sonido llegan al canal.
    runOnReady: \"\""
fi

echo "==> 5/7 Configuracion del puente"
cat > "$CASA/mediamtx.yml" <<CONFIG
# Puente de Fulbito TV. Generado por instalar.sh el $(date -u +%Y-%m-%dT%H:%M:%SZ).
logLevel: info

# La API queda solo para adentro (diagnostico por SSH): curl -s localhost:9997/v3/paths/list
api: true
apiAddress: 127.0.0.1:9997

# Por aca entra el video: WebRTC (WHIP) del navegador del telefono. Con usuario y clave.
webrtc: true
webrtcAddress: :${PUERTO_APRETON}
# Es lo que hace que el telefono sepa a que direccion mandar el video: sin esto manda a la IP interna.
webrtcAdditionalHosts: [${IP_PUBLICA}]
webrtcLocalUDPAddress: :${PUERTO_VIDEO}
# Y por aca el mismo video, pero por TCP: hay redes de celular que no dejan pasar UDP.
webrtcLocalTCPAddress: :${PUERTO_VIDEO}
webrtcAllowOrigins: ["*"]

# El video que entra se reenvia por RTMP a este mismo servidor y de ahi al canal.
rtmp: true
rtmpAddress: :${PUERTO_RTMP}

# El reenvio con ffmpeg lee el video por RTSP desde el propio servidor (de ahi saca la imagen y el sonido
# para reenviarlos). Va atado a 127.0.0.1 a proposito: RTSP no tiene usuario ni clave, que no salga a la red.
rtsp: true
rtspAddress: 127.0.0.1:8554

# HLS apagado: el video no se sirve por aca, solo se reenvia.
hls: false

paths:
  celular:
    # Nadie puede publicar sin estas credenciales: las pone la app, no el navegador.
    publishUser: ${PUENTE_USUARIO:-fulbito}
    publishPass: ${PUENTE_CLAVE:-cambiame}
${BLOQUE_DESTINO}
CONFIG
chown fulbito-puente:fulbito-puente "$CASA/mediamtx.yml"
chmod 600 "$CASA/mediamtx.yml"

cat > /etc/systemd/system/fulbito-puente.service <<SERVICIO
[Unit]
Description=Puente de transmision de Fulbito TV
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=fulbito-puente
ExecStart=/usr/local/bin/mediamtx ${CASA}/mediamtx.yml
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
SERVICIO

echo "==> 6/7 Cortafuegos y arranque"
ufw allow "${PUERTO_APRETON}/tcp" >/dev/null 2>&1 || true
ufw allow "${PUERTO_VIDEO}/udp" >/dev/null 2>&1 || true
ufw allow "${PUERTO_VIDEO}/tcp" >/dev/null 2>&1 || true
ufw allow 22/tcp >/dev/null 2>&1 || true
systemctl daemon-reload
systemctl enable fulbito-puente >/dev/null 2>&1 || true
systemctl restart fulbito-puente
sleep 2

echo "==> 7/7 Estado"
systemctl --no-pager --lines=6 status fulbito-puente || true

cat <<RESUMEN

Listo. Para revisarlo en cualquier momento:
   systemctl status fulbito-puente
   curl -s localhost:9997/v3/paths/list

Lo que falta:
1) Completar DESTINO en ${CASA}/secretos.env y correr: sudo systemctl restart fulbito-puente
2) Abrir en el cortafuegos de la NUBE los puertos:
   ${PUERTO_APRETON}/tcp, ${PUERTO_VIDEO}/udp y ${PUERTO_VIDEO}/tcp
3) Cargar estas variables en la app (Vercel, Production):

    PUENTE_WHIP_URL = http://${IP_PUBLICA}:${PUERTO_APRETON}/celular/whip
    PUENTE_USUARIO  = ${PUENTE_USUARIO:-fulbito}
    PUENTE_CLAVE    = ${PUENTE_CLAVE:-<ver ${CASA}/secretos.env>}

 RESUMEN

cat <<COMO_SE_REVISA

 Como se revisa que el SONIDO este saliendo (es lo que mas se rompe si se toca la configuracion):

   # 1) que el reenvio este corriendo y sin errores
   journalctl -u fulbito-puente -n 40 | grep -i ffmpeg

   # 2) que el canal publico tenga las dos pistas: sonido (aac) e imagen (h264)
   bash $(dirname "$0")/probar-audio.sh

 COMO_SE_REVISA
