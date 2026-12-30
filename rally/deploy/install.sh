#!/bin/bash
set -euo pipefail
umask 077
cd "$HOME/rally-online"
release=$1
[[ "$release" =~ ^[a-f0-9]{16}$ ]]
test -f tunnel.json
test -d "releases/$release"
if ! test -s admin.key; then
  openssl rand -hex 32 > admin.key
fi
python3 - "$release" <<'PY'
from pathlib import Path
import json,sys
from uuid import UUID
uid=UUID(json.loads(Path('tunnel.json').read_text())['TunnelID'])
domain=Path('releases/'+sys.argv[1]+'/hostname').read_text().strip()
config=f"""tunnel: {uid}
credentials-file: /etc/rally/tunnel.json
ingress:
  - hostname: {domain}
    service: http://rally:8392
  - service: http_status:404
"""
path=Path('config.yml')
if path.exists() and path.read_text()!=config:raise SystemExit('Revisar la configuración de Rally')
path.write_text(config)
PY
cd "releases/$release"
chmod 644 hba.conf init.sql
chmod -R u=rwX,go=rX app
cat > .env <<ENV
RALLY_HOST=$(cat hostname)
RELEASE=$release
RALLY_UID=$(id -u)
RALLY_GID=$(id -g)
ENV
docker compose config -q
docker compose build rally > build.log 2>&1
docker compose up -d --wait --wait-timeout 110 db rally
docker compose exec -T rally node health.mjs
docker compose up -d tunnel
ln -sfn "releases/$release" ../../active.new
mv -Tf ../../active.new ../../active
docker compose ps --format '{{.Service}} {{.State}} {{.Health}}'
