#!/bin/sh
# Daily platform and GA4 sync, called by /etc/cron.d/tuego-tracker (the self-hosted stand-in for Vercel Cron).
. /opt/tuego-tracker/deploy/.env.production
curl -fsS --max-time 300 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/sync" > /var/log/tuego-tracker-sync.log 2>&1
