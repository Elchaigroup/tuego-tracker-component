#!/bin/sh
# Ad platform and GA4 sync every 5 minutes, called by /etc/cron.d/tuego-tracker. flock skips a run while the last one is going.
. /opt/tuego-tracker/deploy/.env.production
exec flock -n /tmp/tuego-tracker-sync.lock curl -fsS --max-time 300 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/sync" > /var/log/tuego-tracker-sync.log 2>&1
