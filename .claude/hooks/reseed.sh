#!/bin/bash
# PostToolUse hook: after an edit to clients/<name>/config/*.yaml or its CLAUDE.md, regenerate clients/<name>/seed.sql and apply it to that client's project.
# Upserts only, so running it after every edit is safe. Tells Claude the result either way.
f=$(python3 -c 'import json,sys; d=json.load(sys.stdin); print((d.get("tool_input") or {}).get("file_path",""))')
[[ "$f" =~ (^|/)examples/ ]] && exit 0  # the example client has no database of its own
[[ "$f" =~ (^|/)clients/([a-z0-9][a-z0-9-]*)/(config/.*\.yaml|CLAUDE\.md)$ ]] || exit 0
c="${BASH_REMATCH[2]}"
cd "$CLAUDE_PROJECT_DIR" || exit 0
if out=$(python3 scripts/seed_from_config.py --client "$c" 2>&1 && python3 scripts/db.py --client "$c" apply "clients/$c/seed.sql" 2>&1 >/dev/null); then
  msg="Config changed ($f): clients/$c/seed.sql regenerated and applied to $c's Supabase."
else
  msg="Config changed ($f) but the re-seed of $c FAILED. Fix it before the next stage: ${out: -600}"
fi
python3 -c 'import json,sys; print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": sys.argv[1]}}))' "$msg"
