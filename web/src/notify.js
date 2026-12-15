// Browser notification when a session newly needs you. Permission is asked on a click, never on load.
const NEEDS = new Set(['permission', 'your-turn']);
let prev = null;

export function notifyChanges(sessions) {
  const now = new Map(sessions.map((s) => [s.key, s.status]));
  if (prev && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    for (const s of sessions) {
      if (NEEDS.has(s.status) && !NEEDS.has(prev.get(s.key) ?? '')) {
        const n = new Notification(`${s.name}: ${s.status === 'permission' ? 'needs permission' : 'your turn'}`, { body: s.lastLine ?? '', tag: s.key, silent: false });
        n.onclick = () => window.focus();
      }
    }
  }
  prev = now;
}

export const canAsk = () => typeof Notification !== 'undefined' && Notification.permission === 'default';
export const ask = () => Notification.requestPermission();
