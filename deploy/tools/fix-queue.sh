#!/bin/bash
# Run on the server (fix-queue-on-server.bat sends it over ssh): makes RabbitMQ reachable for the
# render worker again. RabbitMQ listens only on the server's Tailscale address; when the server or
# Docker starts before Tailscale has that address, the port can't be opened and the worker times out.
cd /root/cshighlite/deploy || exit 1
TS_IP=$(tailscale ip -4 2>/dev/null | head -1)
ENV_IP=$(grep -E '^TAILSCALE_IP=' .env | cut -d= -f2)
echo "Tailscale address now:     ${TS_IP:-none (Tailscale is not running!)}"
echo "Address in .env:           ${ENV_IP:-none}"
if [ -z "$TS_IP" ]; then
  echo "Starting Tailscale..."; systemctl restart tailscaled; sleep 5; tailscale up >/dev/null 2>&1
  TS_IP=$(tailscale ip -4 2>/dev/null | head -1)
  echo "Tailscale address now:     ${TS_IP:-still none}"
fi
if [ -n "$TS_IP" ] && [ "$TS_IP" != "$ENV_IP" ]; then
  sed -i "s/^TAILSCALE_IP=.*/TAILSCALE_IP=$TS_IP/" .env
  grep -q '^TAILSCALE_IP=' .env || echo "TAILSCALE_IP=$TS_IP" >> .env
  echo "Updated .env to $TS_IP"
fi
echo; echo "RabbitMQ before:"; docker compose ps rabbitmq --format '  {{.Name}}  {{.Status}}  {{.Ports}}' 2>&1
echo; echo "Restarting RabbitMQ on the Tailscale address..."
docker compose up -d --force-recreate rabbitmq 2>&1 | tail -3
for i in $(seq 1 30); do ss -ltn | grep -q "${TS_IP}:5672" && break; sleep 2; done
echo; echo "RabbitMQ after:"; docker compose ps rabbitmq --format '  {{.Name}}  {{.Status}}  {{.Ports}}' 2>&1
if ss -ltn | grep -q "${TS_IP}:5672"; then echo; echo "OK: the job queue is listening on ${TS_IP}:5672"; else echo; echo "PROBLEM: still not listening on ${TS_IP}:5672"; docker compose logs --tail 15 rabbitmq; fi
# Next time the server restarts: wait for Tailscale, then recreate RabbitMQ on its address.
CRON='@reboot sleep 45 && cd /root/cshighlite/deploy && docker compose up -d --force-recreate rabbitmq >/dev/null 2>&1'
( crontab -l 2>/dev/null | grep -v 'force-recreate rabbitmq'; echo "$CRON" ) | crontab -
echo "Safeguard for server restarts: on"
