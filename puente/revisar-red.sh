#!/usr/bin/env bash
#
# Diagnostico: por que no se llega al puente desde afuera.
#
# Que mira: si el puente esta escuchando, y si el cortafuegos del sistema (iptables o nftables) deja
# entrar a los puertos del video. Las imagenes de Oracle suelen traer reglas que solo permiten el 22.
#
# Uso: sudo bash revisar-red.sh

echo "=== escuchando (TCP) ==="
ss -ltnp | head -20

echo "=== escuchando (UDP) ==="
ss -lunp | head -20

echo "=== iptables INPUT ==="
iptables -L INPUT -n --line-numbers 2>/dev/null | head -30

echo "=== nftables (tabla inet) ==="
nft list ruleset 2>/dev/null | head -60

echo "=== servicio ==="
systemctl is-active fulbito-puente
