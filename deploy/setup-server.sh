#!/usr/bin/env bash
# One-time server setup for CSHighlite (Ubuntu 22.04/24.04). Run as root:  bash setup-server.sh
set -euo pipefail
cd "$(dirname "$0")"

echo "== Updating Ubuntu and installing Docker"
apt-get update -y
apt-get upgrade -y
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi

echo "== Swap file (helps the 4 GB server while building)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== Firewall: only SSH, HTTP and HTTPS are open to the internet"
apt-get install -y ufw
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443
ufw --force enable

echo "== Tailscale (private link to the render PC)"
if ! command -v tailscale >/dev/null; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
if ! tailscale ip -4 >/dev/null 2>&1; then
  echo
  echo ">> Open the link below in your browser and sign in to Tailscale (same account as on your PC):"
  tailscale up
fi
TS_IP=$(tailscale ip -4 | head -1)
sed -i "s/^TAILSCALE_IP=.*/TAILSCALE_IP=$TS_IP/" .env
echo "Tailscale address: $TS_IP"

echo "== Building and starting CSHighlite (first build takes 10-15 minutes)"
docker compose up -d --build
docker compose ps
echo
echo "Done. Site: https://$(grep ^DOMAIN= .env | cut -d= -f2)"
echo "Render worker AMQP_URL host: $TS_IP"
