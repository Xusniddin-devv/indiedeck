// WebSocket client + tiny store. Reconnects with backoff.
import { useSyncExternalStore } from 'react';

const listeners = new Set();
let state = { connected: false, sessions: [], panels: {}, home: '', error: null, loaded: false };
let ws = null;
let backoff = 1000;

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => {
    backoff = 1000;
    set({ connected: true });
  };
  ws.onclose = (e) => {
    set({ connected: false });
    if (e.code === 4401) return set({ error: 'Not authorized. Open the link printed in your terminal.' });
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 10_000);
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'sessions') set({ sessions: m.list, loaded: true });
    else if (m.t === 'overview') set({ panels: m.panels });
    else if (m.t === 'hello') set({ home: m.home, version: m.version, platform: m.platform });
    else if (m.t === 'error') {
      set({ error: m.message });
      setTimeout(() => set({ error: null }), 4000);
    }
  };
}
connect();

export function send(msg) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}

export function useStore() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}
