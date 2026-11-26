#!/bin/sh
# Morning campaign analysis (Analyst + Critic), called by /etc/cron.d/tuego-tracker. The run continues on the server
# after this returns; results appear on the Insights page.
. /opt/tuego-tracker/deploy/.env.production
curl -fsS --max-time 60 -H "Authorization: Bearer ${CRON_SECRET}" "https://${TRACKER_DOMAIN}/api/cron/agent?lang=${AGENT_LANG:-en}" > /var/log/tuego-tracker-agent.log 2>&1
