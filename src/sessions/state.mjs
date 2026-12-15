const WORKING_WINDOW_MS = 15 * 60 * 1000;
const STOP = new Set(['Stop', 'StopFailure']);
const ACTIVITY = new Set(['UserPromptSubmit', 'PostToolUse']);

function lastIndex(events, pred) {
  for (let i = events.length - 1; i >= 0; i--) if (pred(events[i])) return i;
  return -1;
}

/**
 * Decide a session's status from its hook events (oldest → newest).
 * @returns {{status: 'permission'|'your-turn'|'working'|'idle'|'exited', since: string}}
 */
export function deriveStatus({ events = [], registryStatus, registrySince, seenAt, now = Date.now() }) {
  const nowIso = registrySince ?? new Date(now).toISOString();
  if (events.length === 0) return { status: registryStatus === 'busy' ? 'working' : 'idle', since: nowIso };

  const last = events[events.length - 1];
  if (last.kind === 'SessionEnd') return { status: 'exited', since: last.time };
  if (last.kind === 'PermissionRequest') return { status: 'permission', since: last.time };

  const iPrompt = lastIndex(events, (e) => e.kind === 'UserPromptSubmit');
  const iActivity = lastIndex(events, (e) => ACTIVITY.has(e.kind));
  const iStop = lastIndex(events, (e) => STOP.has(e.kind));

  if (last.kind === 'Notification' && iPrompt >= 0 && iStop < iPrompt) {
    return { status: 'permission', since: last.time };
  }

  if (iStop >= 0 && iStop > iActivity) {
    const stopTime = events[iStop].time;
    if (seenAt && Date.parse(seenAt) >= Date.parse(stopTime)) return { status: 'idle', since: seenAt };
    return { status: 'your-turn', since: stopTime };
  }

  if (iActivity >= 0) {
    const turnStart = iPrompt >= 0 ? events[iPrompt].time : events[iActivity].time;
    const age = now - Date.parse(events[iActivity].time);
    if (registryStatus === 'busy' || age < WORKING_WINDOW_MS) return { status: 'working', since: turnStart };
    return { status: 'idle', since: events[iActivity].time };
  }

  return { status: registryStatus === 'busy' ? 'working' : 'idle', since: last.time };
}
