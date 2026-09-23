#!/usr/bin/env bash
#
# Abre los puertos del video en el cortafuegos DEL SERVIDOR.
#
# Por que hace falta: las imagenes de Oracle traen una regla que rechaza todo el trafico nuevo menos el
# 22 (SSH). Por eso el panel de la nube puede estar perfecto y el puerto igual no contesta: el rechazo
# pasa antes, adentro de la maquina.
#
# Puertos que abre: 8889/tcp (el saludo), 8189/tcp y 8189/udp (el video).
# Uso: sudo bash abrir-puertos.sh

set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Hay que ejecutarlo como root (sudo)." >&2
  exit 1
fi

# Se insertan ANTES de la regla que rechaza (que es la numero 5 en la imagen de Oracle).
iptables -I INPUT 5 -p tcp --dport 8889 -j ACCEPT
iptables -I INPUT 5 -p tcp --dport 8189 -j ACCEPT
iptables -I INPUT 5 -p udp --dport 8189 -j ACCEPT

echo "=== reglas de entrada ahora ==="
iptables -L INPUT -n --line-numbers | head -12

# Que sobrevivan a un reinicio del servidor.
export DEBIAN_FRONTEND=noninteractive
if ! dpkg -s iptables-persistent >/dev/null 2>&1; then
  apt-get install -y -qq iptables-persistent >/dev/null
fi
mkdir -p /etc/iptables
iptables-save > /etc/iptables/rules.v4
netfilter-persistent save >/dev/null 2>&1 || true

echo "=== listo: los puertos del video quedaron abiertos y guardados ==="
