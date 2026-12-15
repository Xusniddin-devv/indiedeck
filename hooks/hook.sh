#!/bin/bash
# indiedeck hook: appends one line per Claude Code hook event to the events log.
# {"session_id","kind","time","cwd","tty"}. Works on macOS bash 3.2.
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
out="${INDIEDECK_EVENTS:-$here/events.jsonl}"
in=$(cat)
s='[[:space:]]*:[[:space:]]*"(([^"\\]|\\.)*)"'
[[ $in =~ \"hook_event_name\"$s ]] && kind=${BASH_REMATCH[1]}
[[ $in =~ \"session_id\"$s ]] && sid=${BASH_REMATCH[1]}
[[ $in =~ \"cwd\"$s ]] && cwd=${BASH_REMATCH[1]}
[ -n "$kind" ] && [ -n "$sid" ] || exit 0
t=$(ps -o tty= -p "$PPID" 2>/dev/null); t=${t// /}
tty=""; [ -n "$t" ] && [ "$t" != "??" ] && tty="/dev/$t"
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
mkdir -p "${out%/*}"
printf '{"session_id":"%s","kind":"%s","time":"%s","cwd":"%s","tty":"%s"}\n' "$sid" "$kind" "$now" "$cwd" "$tty" >> "$out"
exit 0
