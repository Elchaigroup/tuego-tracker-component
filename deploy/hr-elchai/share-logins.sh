#!/bin/sh
# Gives HR the ad platform logins that are connected in marketing (TUEGO), so nothing is connected twice. Called before every
# sync. The tokens stay encrypted on the way: both apps have the same TOKEN_ENCRYPTION_KEY. HR's own choice of ad account is kept;
# a platform HR has not seen before starts with marketing's account. Nothing is written to marketing's database.
set -e
FIELDS="platform, account_id, account_name, currency, available_accounts, access_token_enc, refresh_token_enc, token_expires_at, refresh_token_expires_at, scope, connected_by, connected_at, updated_at"
TMP=$(mktemp); trap 'rm -f "$TMP"' EXIT; chmod 600 "$TMP"
docker exec tuego-tracker-db-1 psql -v ON_ERROR_STOP=1 -U tuego -d tuego_tracker -qc "copy (select $FIELDS from public.platform_connections where access_token_enc is not null) to stdout" </dev/null > "$TMP"
{
  echo "begin; create temp table shared (like platform_connections) on commit drop; copy shared ($FIELDS) from stdin;"
  cat "$TMP"
  echo '\.'
  cat <<'SQL'
insert into platform_connections as c select * from shared
on conflict (platform) do update set
  available_accounts = excluded.available_accounts, access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc,
  token_expires_at = excluded.token_expires_at, refresh_token_expires_at = excluded.refresh_token_expires_at, scope = excluded.scope,
  connected_by = excluded.connected_by, connected_at = excluded.connected_at,
  account_id = coalesce(c.account_id, excluded.account_id),
  account_name = case when c.account_id is null then excluded.account_name else c.account_name end,
  currency = case when c.account_id is null then excluded.currency else c.currency end,
  updated_at = now();
commit;
SQL
} | docker exec -i hr-elchai-hr-db-1 psql -v ON_ERROR_STOP=1 -U hr -d hr_elchai -q
