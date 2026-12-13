#!/usr/bin/env bash
# Installs the systemd timer that runs scripts/update.sh every 15 minutes. Run as root on the server.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)"; exit 1; }
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for unit in family-planner-update.service family-planner-update.timer; do
  sed "s#@APP_DIR@#${APP_DIR}#g" "$APP_DIR/deploy/$unit" > "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --now family-planner-update.timer
echo "Installed. Next runs:"; systemctl list-timers family-planner-update.timer --no-pager
echo "Logs:  journalctl -u family-planner-update -f"
echo "Now:   systemctl start family-planner-update   (or scripts/update.sh --check)"
