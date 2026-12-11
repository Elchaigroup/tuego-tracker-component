#!/bin/sh
# Daily backup of the HR database (jobs, applicants, CVs), called by /etc/cron.d/hr-elchai. Keeps 14 days, on this server.
set -e
umask 077
DIR=/root/hr-elchai-backups
mkdir -p "$DIR"
OUT="$DIR/hr-$(date +%Y%m%d-%H%M)"
docker exec hr-elchai-hr-db-1 pg_dump -U hr -Fc hr_elchai > "$OUT.part"
mv "$OUT.part" "$OUT.dump"
find "$DIR" -name 'hr-*' -mtime +14 -delete
