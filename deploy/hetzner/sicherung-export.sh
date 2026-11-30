#!/usr/bin/env bash
# Aktuelle Datenbank-Sicherung aus dem Container nach /root/sicherungen kopieren,
# z. B. um sie anschließend herunterzuladen (scp) oder in einen zweiten Speicher zu legen.
#   /opt/struktur-cockpit/deploy/hetzner/sicherung-export.sh
set -euo pipefail
cd /opt/struktur-cockpit/deploy/hetzner
mkdir -p /root/sicherungen
ziel="/root/sicherungen/crm-$(date +%Y-%m-%d-%H%M).sqlite"
docker compose exec -T app node -e "
const Database = require('better-sqlite3');
new Database('/var/data/crm.sqlite', { readonly: true }).backup('/tmp/export.sqlite').then(() => console.log('ok'));
"
docker compose cp app:/tmp/export.sqlite "$ziel"
chmod 600 "$ziel"
echo "Sicherung gespeichert: $ziel"
