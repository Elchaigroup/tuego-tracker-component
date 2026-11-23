#!/bin/sh
# Store one secret on the tracker server without showing it on screen.
# Usage: deploy/set-secret.sh NAME   (e.g. LINKEDIN_CLIENT_SECRET). Paste the value when asked; nothing is echoed.
set -e
NAME="$1"
case "$NAME" in ''|*[!A-Z0-9_]*) echo "Usage: $0 VARIABLE_NAME (capitals, digits, underscores)"; exit 1;; esac
printf "Paste %s (hidden), then press Enter: " "$NAME"
stty -echo; IFS= read -r VALUE; stty echo; echo
[ -n "$VALUE" ] || { echo "Nothing entered; no change."; exit 1; }
printf '%s' "$VALUE" | ssh tuego-vps "NAME=$NAME sh -c '
  F=/opt/tuego-tracker/deploy/.env.production
  V=\$(cat)
  grep -v \"^\$NAME=\" \$F > \$F.tmp || true
  printf \"%s=%s\n\" \"\$NAME\" \"\$V\" >> \$F.tmp
  mv \$F.tmp \$F && chmod 600 \$F
  cd /opt/tuego-tracker/deploy && docker compose --env-file .env.production up -d --force-recreate web >/dev/null 2>&1
  echo \"Saved \$NAME on the server and restarted the tracker.\"
'"
