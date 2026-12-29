#!/bin/bash
# SessionStart hook: for each client, pull pain library and campaign step edits made in the app (Supabase) into
# clients/<client>/config/pain_library.yaml and campaigns/<slug>.yaml, delta only. The engine reads the YAML and only runs inside a Claude Code
# session, so pulling here means it never runs on an old copy. Says nothing when there is nothing to pull; skips a
# client with no keys on this computer (exit 2: the engine can't run for it here either).
cd "$CLAUDE_PROJECT_DIR/app" 2>/dev/null || exit 0
if [ ! -x node_modules/.bin/jiti ]; then
  msg="pull-pains did not run: app/node_modules is missing (run npm install in app/). Pain edits made in the app may not be in the YAML yet."
else
  for d in ../clients/*/config; do
    c=$(basename "$(dirname "$d")")
    out=$(node_modules/.bin/jiti scripts/pull-pains.ts --client "$c" 2>&1); code=$?
    out=$(printf '%s' "$out" | tail -3)
    case "$out" in *"nothing to pull"*) continue ;; esac
    [ "$code" = 2 ] && continue
    msg="${msg:+$msg }$out"
  done
fi
[ -z "$msg" ] && exit 0
python3 -c 'import json,sys; print(json.dumps({"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": sys.argv[1]}}))' "$msg"
