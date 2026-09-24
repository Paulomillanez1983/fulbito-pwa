#!/usr/bin/env bash
#
# Comprueba que lo que sale al canal tenga IMAGEN y SONIDO.
#
# Mira el propio reproductor del canal (el enlace de reproduccion que da Kick) y lista las pistas que
# trae: si aparece "aac" en la pista de audio, el sonido llego. Si no aparece ninguna pista de audio,
# el canal esta saliendo mudo.
#
# Uso: bash probar-audio.sh

set -uo pipefail

url="$(curl -s https://kick.com/api/v2/channels/fulbitolatam | python3 -c "import json,sys; print(json.load(sys.stdin).get('playback_url',''))" 2>/dev/null)"

if [[ -z "$url" ]]; then
  echo "No pude obtener el enlace de reproduccion del canal (¿esta al aire?)."
  exit 1
fi

echo "enlace del canal: ${url:0:48}…(oculto)"
echo "=== pistas que salen al canal ==="
ffprobe -v error -show_entries stream=index,codec_name,codec_type,width,height,channels,sample_rate -of csv=p=0 "$url" 2>&1 | head -6
