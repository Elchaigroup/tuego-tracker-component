#!/bin/sh
# Campaign and ad statuses every 5 minutes for the HR tracker, called by /etc/cron.d/hr-elchai.
. /opt/hr-elchai/deploy/hr-elchai/.env.production
exec flock -n /tmp/hr-elchai-status.lock curl -fsS --max-time 120 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/statuses" > /var/log/hr-elchai-status.log 2>&1
