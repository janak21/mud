#!/bin/bash
# Scheduled job: pull past Instantly and OutFlo touches and replies, import them into historical_touches,
# so dedupe (v_recent_touches) and the reply counts stay current. Read-only on both tools; upserts only in Supabase.
#
#   bash scripts/refresh_history.sh <client>            # run now
#   crontab: 0 7 * * 1 cd /path/to/repo && bash scripts/refresh_history.sh <client> >> exports/<client>/refresh.log 2>&1
#
# Reads from clients/<client>/.env: INSTANTLY_API_KEY, OUTFLO_API_KEY, and the campaign filter
#   HISTORY_SINCE   (YYYY-MM-DD, campaigns created on or after)
#   HISTORY_MATCH   (regex on the campaign name, default: all)
#   HISTORY_EXCLUDE (regex that drops a campaign, optional)
#   HISTORY_SENDER  (sender name stored on the rows, optional)
set -euo pipefail
cd "$(dirname "$0")/.."
c="${1:?usage: bash scripts/refresh_history.sh <client>}"
set -a; source "clients/$c/.env"; set +a
: "${HISTORY_SINCE:?set HISTORY_SINCE in clients/$c/.env}"
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"   # cron has a short PATH; supabase and python3 live here on macOS

echo "== $(date '+%F %T') refresh history for $c since $HISTORY_SINCE"
marker=$(mktemp)
python3 scripts/pull_history.py --client "$c" --since "$HISTORY_SINCE" --match "${HISTORY_MATCH:-.}" ${HISTORY_EXCLUDE:+--exclude "$HISTORY_EXCLUDE"}
sender=(); [ -n "${HISTORY_SENDER:-}" ] && sender=(--sender "$HISTORY_SENDER")
ls "exports/$c/instantly/"*.csv >/dev/null 2>&1 && python3 scripts/import_instantly_csv.py --client "$c" "exports/$c/instantly/"*.csv "${sender[@]}" --source instantly_api
ls "exports/$c/outflo/"*.csv >/dev/null 2>&1 && python3 scripts/import_instantly_csv.py --client "$c" "exports/$c/outflo/"*.csv "${sender[@]}" --source outflo_api
new=$(find "supabase/imports/$c" -name '*.sql' -newer "$marker" 2>/dev/null || true)
rm -f "$marker"
[ -n "$new" ] && python3 scripts/db.py --client "$c" apply $new
echo "== done"
