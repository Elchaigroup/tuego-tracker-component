#!/bin/sh
# Campaign and ad statuses every 5 minutes, called by /etc/cron.d/tuego-tracker. flock skips a run while the last one is going.
. /opt/tuego-tracker/deploy/.env.production
exec flock -n /tmp/tuego-tracker-status.lock curl -fsS --max-time 120 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/statuses" > /var/log/tuego-tracker-status.log 2>&1
