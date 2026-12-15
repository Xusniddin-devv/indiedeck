#!/bin/bash
# indiedeck statusLine wrapper: saves the statusline JSON (it holds rate_limits)
# per session, then runs your previous statusLine command with the same input,
# so what you see in Claude Code does not change.
DIR="${INDIEDECK_CONFIG_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
STATE="$DIR/statusline"
in=$(cat)
if [[ $in =~ \"session_id\"[[:space:]]*:[[:space:]]*\"([A-Za-z0-9-]+)\" ]]; then
  sid=${BASH_REMATCH[1]}
  [ -d "$STATE" ] || mkdir -p "$STATE"
  tmp="$STATE/.$sid.$$"
  printf '%s' "$in" > "$tmp" && mv -f "$tmp" "$STATE/$sid.json"
fi
if [ -s "$DIR/statusline-chain" ]; then
  printf '%s' "$in" | bash -c "$(<"$DIR/statusline-chain")"
fi
exit 0
