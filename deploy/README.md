# Running CSHighlite on a server

The server (Ubuntu, 4 GB RAM) runs the website, backend, database, parser, RabbitMQ and video storage
behind Caddy (automatic HTTPS). Rendering stays on the Windows PC with CS2: the render worker connects to
RabbitMQ over Tailscale and uploads videos to https://files.<DOMAIN>.

DNS (A records, all to the server IP): `@`, `www`, `files`.
FACEIT developer portal redirect URL: `https://<DOMAIN>/login/oauth2/code/faceit`.

First time (PowerShell on the PC, in the clutchcut folder):

    scp cshighlite-server.tar.gz root@SERVER_IP:/root/
    ssh root@SERVER_IP
    mkdir -p cshighlite && tar -xzf cshighlite-server.tar.gz -C cshighlite && bash cshighlite/deploy/setup-server.sh

Updates: copy a new bundle the same way, unpack it over the old one, then `bash cshighlite/deploy/update.sh`.

`deploy/.env` holds the passwords and FACEIT keys: never put it on GitHub.
