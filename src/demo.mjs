import { EventEmitter } from 'node:events';

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

/** Fake sessions and business numbers for screenshots and the demo video. Touches no real files. */
export function demoSessions() {
  return [
    { key: 'd1', kind: 'terminal', name: 'api', project: 'api', cwd: '~/dev/api', status: 'permission', since: ago(2), lastLine: 'Claude wants to run: npm run migrate' },
    { key: 'd2', kind: 'terminal', name: 'landing', project: 'landing', cwd: '~/dev/landing', status: 'your-turn', since: ago(6), lastLine: 'Hero is done. Want the pricing section next, or the FAQ?' },
    { key: 'd3', kind: 'terminal', name: 'ios-app', project: 'ios-app', cwd: '~/dev/ios-app', status: 'working', since: ago(4), lastLine: 'Building for iPhone 17 simulator' },
    { key: 'd4', kind: 'terminal', name: 'billing', project: 'billing', cwd: '~/dev/billing', status: 'working', since: ago(9), lastLine: 'Writing tests for the webhook handler' },
    { key: 'd5', kind: 'terminal', name: 'docs', project: 'docs', cwd: '~/dev/docs', status: 'working', since: ago(1), lastLine: 'Updating the README install steps' },
    { key: 'bg:d6', kind: 'bg', name: 'Weekly changelog', project: 'api', cwd: '~/dev/api', status: 'working', since: ago(12), lastLine: 'Collecting merged PRs since Monday', job: { state: 'working', alive: true } },
    { key: 'd7', kind: 'terminal', name: 'android', project: 'android', cwd: '~/dev/android', status: 'idle', since: ago(40), lastLine: 'Release build uploaded to internal testing' },
  ];
}

export function demoPanels() {
  const at = Date.now();
  const ok = (data) => ({ state: 'ok', data, updatedAt: at });
  return {
    limits: ok({ fiveHour: { pct: 41, resetsAt: at + 2.3 * 3600e3 }, sevenDay: { pct: 39, resetsAt: at + 4.2 * 86400e3 }, at }),
    disk: ok({ totalBytes: 494e9, usedBytes: 431e9, freeBytes: 63e9, heavy: [{ path: '~/Library/Developer/CoreSimulator', bytes: 12.4e9 }, { path: '~/Library/Developer/Xcode/DerivedData', bytes: 7.9e9 }] }),
    sites: ok([{ url: 'https://example.app', ok: true, code: 200, ms: 182 }, { url: 'https://api.example.app/health', ok: true, code: 200, ms: 96 }]),
    revenuecat: ok([
      { app: 'Habit app', mrr: 412, activeSubs: 61, activeTrials: 9, revenue28d: 455, newCustomers28d: 820, revenueMtd: 301 },
      { app: 'Photo app', mrr: 88, activeSubs: 14, activeTrials: 3, revenue28d: 97, newCustomers28d: 240, revenueMtd: 64 },
    ]),
    paddle: ok({ revenueMtd: 129, byCurrency: { USD: 129 }, count: 6, latest: [] }),
    appstore: ok([{ name: 'Habit app', version: '2.4', state: 'READY_FOR_SALE' }, { name: 'Photo app', version: '1.3', state: 'WAITING_FOR_REVIEW' }]),
    reviews: ok([{ app: 'Habit app', id: 'r1', rating: 5, title: 'Finally sticks', body: 'Third habit app I tried, first one I still open after a month.', date: new Date(at - 3 * 3600e3).toISOString() }]),
    sentry: ok([{ id: 's1', title: "TypeError: Cannot read properties of undefined (reading 'plan')", project: 'web', count: 14, users: 6, firstSeen: new Date(at - 50 * 60e3).toISOString() }]),
    renewals: ok([{ kind: 'ssl', name: 'example.app', daysLeft: 12 }, { kind: 'domain', name: 'example.app', daysLeft: 71 }]),
  };
}

/** Tracker/runner stand-ins. Every 12 s a working session finishes, so notifications can be filmed. */
export function demoSources() {
  const tracker = new EventEmitter();
  let list = demoSessions();
  tracker.list = () => list;
  tracker.markSeen = (key) => {
    list = list.map((s) => (s.key === key && s.status === 'your-turn' ? { ...s, status: 'idle' } : s));
    tracker.emit('sessions', list);
  };
  let flip = 0;
  setInterval(() => {
    const w = list.filter((s) => s.status === 'working' && s.kind === 'terminal');
    if (!w.length) return;
    const pick = w[flip++ % w.length];
    list = list.map((s) => (s.key === pick.key ? { ...s, status: 'your-turn', since: new Date().toISOString(), lastLine: 'Done. All tests pass, ready for you to look.' } : s));
    tracker.emit('sessions', list);
  }, 12_000).unref();
  const runner = new EventEmitter();
  runner.panels = demoPanels;
  return { tracker, runner };
}
