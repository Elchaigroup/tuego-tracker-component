#!/bin/sh
# Ad platform sync for the HR tracker, called by /etc/cron.d/hr-elchai.
. /opt/hr-elchai/deploy/hr-elchai/.env.production
/opt/hr-elchai/deploy/hr-elchai/share-logins.sh > /var/log/hr-elchai-logins.log 2>&1
curl -fsS --max-time 300 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/sync" > /var/log/hr-elchai-sync.log 2>&1
