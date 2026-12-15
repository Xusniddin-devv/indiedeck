import { useEffect, useState } from 'react';
import { Bell, Sparkles, HardDrive, DollarSign, Package, Bug, CalendarClock, Globe, Star } from 'lucide-react';
import { useStore, send } from './api.js';
import { notifyChanges, canAsk, ask } from './notify.js';
import { ago, gb, usd, clock, STATUS_TEXT } from './format.js';

const NEEDS = new Set(['permission', 'your-turn']);
const COLORS = ['#0a84ff', '#30b0c7', '#ff9f0a', '#30c048', '#bf5af2', '#ff375f', '#64d2ff', '#a16207'];
const hue = (s) => COLORS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

function Letter({ name, size = 30 }) {
  return (
    <span className="tile" style={{ background: hue(name || '?'), width: size, height: size, borderRadius: size * 0.27, fontWeight: 650, fontSize: size * 0.46 }}>
      {(name || '?').replace(/^[^a-z0-9]+/i, '').charAt(0).toUpperCase()}
    </span>
  );
}

function Tile({ Icon, color }) {
  return (
    <span className="tile" style={{ background: color, width: 20, height: 20, borderRadius: 5 }}>
      <Icon size={12.5} strokeWidth={2.4} />
    </span>
  );
}

const open = (s) => {
  send({ t: 'seen', key: s.key });
  if (s.kind === 'terminal') send({ t: 'focusTerminal', key: s.key });
};

function NeedCard({ s }) {
  return (
    <div className={`card need ${s.status}`}>
      <div className="card-head">
        <Letter name={s.project || s.name} size={34} />
        <div className="card-title">
          <b>{s.name}</b>
          <span>{s.project} · {s.kind === 'bg' ? 'background job' : 'Terminal'}</span>
        </div>
        <span className="state">
          <span className={`dot ${s.status}`} />
          {STATUS_TEXT[s.status]} · {ago(s.since)}
        </span>
      </div>
      {s.lastLine && <p className="quote">{s.lastLine}</p>}
      <div className="actions">
        {s.kind === 'terminal' && (
          <button className="primary" onClick={() => open(s)}>
            Show in Terminal
          </button>
        )}
        {s.status === 'your-turn' && <button onClick={() => send({ t: 'seen', key: s.key })}>Mark done</button>}
      </div>
    </div>
  );
}

function MiniCard({ s }) {
  return (
    <button className="card mini" onClick={() => open(s)}>
      <div className="card-head">
        <Letter name={s.project || s.name} size={24} />
        <b className="ellipsis">{s.name}</b>
      </div>
      <p className="mini-line">{s.lastLine || s.project}</p>
      <span className="state small">
        <span className={`dot ${s.status}`} />
        {STATUS_TEXT[s.status]} · {ago(s.since)}
        <span className="faint"> · {s.kind === 'bg' ? 'background' : 'Terminal'}</span>
      </span>
    </button>
  );
}

function Panel({ p, Icon, color, label, children, empty }) {
  const setup = p?.state === 'needs-setup';
  return (
    <div className="tile-card">
      <div className="tile-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Tile Icon={Icon} color={color} /> {label}
        {p?.state === 'stale' && <span className="faint small" style={{ marginLeft: 'auto' }}>stale</span>}
      </div>
      {setup ? <p className="faint small hint">{p.error}</p> : p?.state === 'error' ? <p className="red small">{p.error}</p> : p?.data ? children : <p className="faint small">{empty ?? 'Loading…'}</p>}
    </div>
  );
}

function Ring({ pct }) {
  const C = 2 * Math.PI * 18;
  const color = pct >= 85 ? 'var(--red)' : pct >= 70 ? 'var(--amber)' : 'var(--text)';
  return (
    <svg width="46" height="46" viewBox="0 0 44 44">
      <circle cx="22" cy="22" r="18" fill="none" stroke="var(--track)" strokeWidth="5" />
      <circle cx="22" cy="22" r="18" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(C * Math.min(pct, 100)) / 100} ${C}`} transform="rotate(-90 22 22)" />
    </svg>
  );
}

const STORE = { READY_FOR_SALE: ['Live', 'green'], READY_FOR_DISTRIBUTION: ['Live', 'green'], WAITING_FOR_REVIEW: ['Waiting for review', 'amber'], IN_REVIEW: ['In review', 'amber'], PENDING_DEVELOPER_RELEASE: ['Approved, release it', 'amber'], REJECTED: ['Rejected', 'red'], METADATA_REJECTED: ['Metadata rejected', 'red'], PREPARE_FOR_SUBMISSION: ['Draft', ''] };

function Aside({ panels: P }) {
  const rc = P.revenuecat?.data ?? [];
  const pd = P.paddle?.data;
  const mrr = rc.reduce((a, x) => a + (x.mrr ?? 0), 0);
  const fresh = (P.sentry?.data ?? []).filter((i) => Date.now() - Date.parse(i.firstSeen) < 86400_000);
  return (
    <aside className="ov-aside">
      <Panel p={P.limits} Icon={Sparkles} color="#d97757" label="Claude usage">
        <div className="rings">
          {[['5 hours', P.limits?.data?.fiveHour], ['7 days', P.limits?.data?.sevenDay]].map(([label, l]) =>
            l ? (
              <div className="ring" key={label}>
                <Ring pct={l.pct} />
                <div>
                  <small>{label}</small>
                  <b>{Math.round(l.pct)}%</b>
                  <small>resets {clock(l.resetsAt)}</small>
                </div>
              </div>
            ) : null,
          )}
        </div>
      </Panel>
      <Panel p={P.revenuecat?.state === 'ok' || !pd ? P.revenuecat : P.paddle} Icon={DollarSign} color="#30c048" label="Revenue">
        <div className="big">
          {usd(mrr)} <span className="unit">MRR</span>
        </div>
        {rc.map((a) => (
          <div className="row-line" key={a.app}>
            <span className="grow ellipsis">{a.app}</span>
            <span className="faint small">{a.newCustomers28d} new · 28d</span>
            <b className="num">{usd(a.mrr)}</b>
          </div>
        ))}
        {pd && (
          <div className="row-line">
            <span className="grow">Paddle this month</span>
            <b className="num">{usd(pd.revenueMtd)}</b>
          </div>
        )}
      </Panel>
      <Panel p={P.appstore} Icon={Package} color="#ff9f0a" label="App Store">
        {(P.appstore?.data ?? []).map((a) => {
          const [label, tone] = STORE[a.state] ?? [a.state?.toLowerCase().replace(/_/g, ' ') ?? a.error ?? '', ''];
          return (
            <div className="row-line" key={a.name}>
              <Letter name={a.name} size={22} />
              <span className="grow ellipsis">{a.name} {a.version}</span>
              <span className={`small ${tone}`}>{label}</span>
            </div>
          );
        })}
        {(P.reviews?.data ?? []).slice(0, 2).map((r) => (
          <p className="review" key={r.id}>
            <span className="amber">{'★'.repeat(r.rating)}</span> <b>{r.title}</b> <span className="faint">{r.app} · {ago(r.date)}</span>
          </p>
        ))}
      </Panel>
      <Panel p={P.sentry} Icon={Bug} color="#b42318" label="Crashes, last 24 h">
        {fresh.length ? (
          fresh.slice(0, 3).map((i) => (
            <div className="row-line" key={i.id}>
              <span className="grow ellipsis red">{i.title}</span>
              <span className="faint small">{i.users} users</span>
            </div>
          ))
        ) : (
          <p className="faint small">No new issues</p>
        )}
      </Panel>
      <Panel p={P.renewals} Icon={CalendarClock} color="#a16207" label="Renewals" empty="Add sites to see domain and SSL dates">
        {!(P.renewals?.data ?? []).length && <p className="faint small">Add "sites" or "renewals" to your config to track domain and SSL dates</p>}
        {(P.renewals?.data ?? []).slice(0, 4).map((x) => (
          <div className="row-line" key={x.kind + x.name}>
            <span className="grow ellipsis">{x.kind === 'ssl' ? 'SSL ' : x.kind === 'domain' ? 'Domain ' : ''}{x.name}</span>
            <span className={`small ${x.daysLeft <= 7 ? 'red' : x.daysLeft <= 30 ? 'amber' : 'faint'}`}>{x.daysLeft == null ? x.error : `${x.daysLeft} days`}</span>
          </div>
        ))}
      </Panel>
      {(P.sites?.data ?? []).length > 0 && (
        <Panel p={P.sites} Icon={Globe} color="#40b8e8" label="Sites">
          {P.sites.data.map((s) => (
            <div className="row-line" key={s.url}>
              <span className={`dot ${s.ok ? 'ok' : 'permission'}`} />
              <span className="grow ellipsis">{s.url.replace(/^https?:\/\//, '')}</span>
              <span className="faint small">{s.ok ? `${s.ms} ms` : 'down'}</span>
            </div>
          ))}
        </Panel>
      )}
      <Panel p={P.disk} Icon={HardDrive} color="#8e8e93" label="Storage">
        {P.disk?.data && (
          <>
            <div className={`big ${P.disk.data.freeBytes < 15e9 ? 'amber' : ''}`}>
              {gb(P.disk.data.freeBytes)} <span className="unit">free of {gb(P.disk.data.totalBytes)}</span>
            </div>
            <div className="meter">
              <i style={{ width: `${((P.disk.data.totalBytes - P.disk.data.freeBytes) / P.disk.data.totalBytes) * 100}%` }} />
            </div>
            <p className="faint small ellipsis">{(P.disk.data.heavy ?? []).slice(0, 2).map((h) => `${h.path.split('/').pop()} ${gb(h.bytes)}`).join(' · ')}</p>
          </>
        )}
      </Panel>
    </aside>
  );
}

function Sidebar({ sessions, connected }) {
  const groups = [
    ['Needs you', sessions.filter((s) => NEEDS.has(s.status))],
    ['Working', sessions.filter((s) => s.status === 'working')],
    ['Idle', sessions.filter((s) => s.status === 'idle' || s.status === 'exited')],
  ];
  return (
    <nav className="side">
      <div className="brand">
        <b>indiedeck</b>
        {!connected && <span className="offline">reconnecting…</span>}
      </div>
      <div className="side-scroll">
        {groups.map(([label, list]) =>
          list.length ? (
            <div key={label}>
              <div className="side-label">{label}</div>
              {list.map((s) => (
                <button className="side-item" key={s.key} onClick={() => open(s)} title={s.lastLine}>
                  <Letter name={s.project || s.name} size={22} />
                  <span className="grow ellipsis">{s.name}</span>
                  <span className={`dot ${s.status}`} />
                </button>
              ))}
            </div>
          ) : null,
        )}
        {!sessions.length && <p className="side-empty">No Claude Code sessions running</p>}
      </div>
    </nav>
  );
}

export default function App() {
  const { sessions, panels, connected, error, loaded } = useStore();
  const [, tick] = useState(0);
  const [askable, setAskable] = useState(canAsk());
  useEffect(() => notifyChanges(sessions), [sessions]);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const needs = sessions.filter((s) => NEEDS.has(s.status));
  const working = sessions.filter((s) => s.status === 'working');
  const idle = sessions.filter((s) => s.status === 'idle');
  useEffect(() => {
    document.title = needs.length ? `(${needs.length}) indiedeck` : 'indiedeck';
  }, [needs.length]);
  return (
    <div className="app">
      <Sidebar sessions={sessions} connected={connected} />
      <main className="main">
        <div className="page ov">
          <div className="ov-main">
            <header className="page-head">
              <div>
                <h1>{needs.length ? `${needs.length} ${needs.length === 1 ? 'session needs' : 'sessions need'} you` : 'Nothing needs you'}</h1>
                <p className="muted">
                  {working.length} working · {idle.length} idle
                </p>
              </div>
              {askable && (
                <button onClick={() => ask().then(() => setAskable(canAsk()))}>
                  <Bell size={14} /> Notify me when one needs me
                </button>
              )}
            </header>
            {error && <div className="alert amber">{error}</div>}
            {needs.length > 0 && (
              <>
                <h2 className="sec">Needs you</h2>
                <div className="need-grid">{needs.map((s) => <NeedCard key={s.key} s={s} />)}</div>
              </>
            )}
            {working.length > 0 && (
              <>
                <h2 className="sec">Working <span>{working.length}</span></h2>
                <div className="mini-grid">{working.map((s) => <MiniCard key={s.key} s={s} />)}</div>
              </>
            )}
            {idle.length > 0 && (
              <>
                <h2 className="sec">Idle <span>{idle.length}</span></h2>
                <div className="mini-grid">{idle.map((s) => <MiniCard key={s.key} s={s} />)}</div>
              </>
            )}
            {loaded && !sessions.length && <p className="calm">No Claude Code sessions running. Start one in any terminal and it shows up here.</p>}
          </div>
          <Aside panels={panels} />
        </div>
      </main>
    </div>
  );
}
