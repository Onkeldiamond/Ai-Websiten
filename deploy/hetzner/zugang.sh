#!/usr/bin/env bash
# Ohne Angabe:  Einladungslink der Ersteinrichtung anzeigen
# Mit E-Mail:   neuen Einladungs- bzw. Passwort-Link für diese Person erzeugen (Notfall)
#   /opt/struktur-cockpit/deploy/hetzner/zugang.sh
#   /opt/struktur-cockpit/deploy/hetzner/zugang.sh tom@beispiel.de
set -euo pipefail
cd /opt/struktur-cockpit/deploy/hetzner
if [ $# -eq 0 ]; then
  docker compose exec -T app cat /var/data/ersteinrichtung-link.txt
else
  docker compose exec -T app npm run -s invite -- "$1"
fi
