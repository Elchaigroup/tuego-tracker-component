#!/bin/sh
# Ad platform sync for the HR tracker every 5 minutes, called by /etc/cron.d/hr-elchai. flock skips a run while the last one is going.
. /opt/hr-elchai/deploy/hr-elchai/.env.production
exec 9>/tmp/hr-elchai-sync.lock; flock -n 9 || exit 0
/opt/hr-elchai/deploy/hr-elchai/share-logins.sh > /var/log/hr-elchai-logins.log 2>&1
curl -fsS --max-time 300 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/sync" > /var/log/hr-elchai-sync.log 2>&1
