#!/usr/bin/env bash
# Neue Version von GitHub holen und das CRM neu starten. Daten bleiben erhalten,
# Datenbank-Migrationen laufen beim Start automatisch.
# Aufruf auf dem Server:  /opt/struktur-cockpit/deploy/hetzner/update.sh
set -euo pipefail
cd /opt/struktur-cockpit
git pull --ff-only
cd deploy/hetzner
docker compose up -d --build
docker image prune -f >/dev/null
echo "Aktualisiert auf $(git -C /opt/struktur-cockpit log -1 --format='%h %s')"
