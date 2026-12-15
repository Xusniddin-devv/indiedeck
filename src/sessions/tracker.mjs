import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { readRegistry } from './registry.mjs';
import { EventTail } from './events.mjs';
import { deriveStatus } from './state.mjs';
import { lastAssistantLine } from './transcript.mjs';
import { jobStatus } from './jobs.mjs';

const MAX_EVENTS = 200;
const LAST_LINE_TTL_MS = 10_000;
const ORDER = { permission: 0, 'your-turn': 1, working: 2, idle: 3, exited: 4 };

/**
 * Merges Claude Code's session registry, hook events and background jobs into one
 * sorted Session[] list. Read only. Emits 'sessions' whenever the list changes.
 */
export class Tracker extends EventEmitter {
  constructor({ config, jobs, seen, pollMs = 2000, now = () => Date.now() }) {
    super();
    this.config = config;
    this.jobs = jobs;
    this.seen = seen;
    this.pollMs = pollMs;
    this.now = now;
    this.events = new Map();
    this.lastLines = new Map();
    this.transcripts = new Map();
    this._list = [];
    this.json = '';
    this.tail = new EventTail(config.paths.events);
    this.tail.on('event', (e) => this.addEvent(e));
  }

  start() {
    this.tail.start();
    this.refresh();
    this.timer = setInterval(() => this.refresh(), this.pollMs);
    this.timer.unref?.();
    this.jobs?.on?.('change', () => this.schedule());
  }

  stop() {
    clearInterval(this.timer);
    clearTimeout(this.debounce);
    this.tail.stop();
  }

  list() {
    return this._list;
  }

  addEvent(e) {
    if (!e?.session_id || !e.kind || !e.time) return;
    let arr = this.events.get(e.session_id);
    if (!arr) this.events.set(e.session_id, (arr = []));
    arr.push({ kind: e.kind, time: e.time, cwd: e.cwd, tty: e.tty });
    if (arr.length > MAX_EVENTS) arr.splice(0, arr.length - MAX_EVENTS);
    this.schedule();
  }

  schedule() {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.refresh(), 150);
    this.debounce.unref?.();
  }

  markSeen(key) {
    this.seen?.set(key, new Date(this.now()).toISOString());
    this.refresh();
  }

  transcriptPath(sessionId) {
    if (this.transcripts.has(sessionId)) return this.transcripts.get(sessionId);
    let p;
    try {
      p = JSON.parse(fs.readFileSync(path.join(this.config.paths.statusline, `${sessionId}.json`), 'utf8')).transcript_path;
    } catch {
      /* no statusline snapshot */
    }
    if (!p) {
      try {
        for (const d of fs.readdirSync(this.config.paths.claudeProjects)) {
          const c = path.join(this.config.paths.claudeProjects, d, `${sessionId}.jsonl`);
          if (fs.existsSync(c)) {
            p = c;
            break;
          }
        }
      } catch {
        /* no projects dir */
      }
    }
    if (p) this.transcripts.set(sessionId, p);
    return p;
  }

  lastLine(sessionId) {
    const cached = this.lastLines.get(sessionId);
    const t = this.now();
    if (cached && t - cached.at < LAST_LINE_TTL_MS) return cached.value;
    const p = this.transcriptPath(sessionId);
    const value = p ? lastAssistantLine(p) : undefined;
    this.lastLines.set(sessionId, { at: t, value });
    return value;
  }

  build() {
    const now = this.now();
    const home = this.config.home;
    const label = (cwd) => (cwd === home ? 'Home' : path.basename(cwd ?? ''));
    const out = [];
    const jobs = this.jobs?.visible(now) ?? [];
    const known = new Set((this.jobs?.jobs ?? []).flatMap((j) => [j.id, j.pid].filter(Boolean)));

    for (const r of readRegistry(this.config.paths.claudeSessions)) {
      if (r.kind === 'bg' && (known.has(r.jobId) || known.has(r.pid))) continue;
      const evs = this.events.get(r.sessionId) ?? [];
      const cwd = [...evs].reverse().find((e) => e.cwd)?.cwd ?? r.cwd;
      const tty = [...evs].reverse().find((e) => e.tty)?.tty;
      const t0 = r.statusUpdatedAt ?? r.updatedAt;
      const registrySince = Number.isFinite(t0) ? new Date(t0).toISOString() : undefined;
      const { status, since } = deriveStatus({ events: evs, registryStatus: r.status, registrySince, seenAt: this.seen?.get(r.sessionId), now });
      if (status === 'exited') continue;
      out.push({
        key: r.sessionId,
        sessionId: r.sessionId,
        pid: r.pid,
        kind: r.kind === 'bg' ? 'bg' : 'terminal',
        name: r.nameSource === 'derived' || !r.name ? label(cwd) : r.name,
        project: label(cwd),
        cwd,
        tty,
        status,
        since,
        lastLine: this.lastLine(r.sessionId),
      });
    }

    for (const j of jobs) {
      const key = `bg:${j.id}`;
      out.push({
        key,
        jobId: j.id,
        pid: j.pid,
        kind: 'bg',
        name: j.name,
        project: label(j.cwd),
        cwd: j.cwd,
        status: jobStatus(j, this.seen?.get(key)),
        since: j.updatedAt,
        lastLine: j.needs || j.detail || j.result,
        job: { state: j.state, detail: j.detail, needs: j.needs, question: j.question, result: j.result, alive: j.alive },
      });
    }

    out.sort((a, b) => ORDER[a.status] - ORDER[b.status] || Date.parse(a.since) - Date.parse(b.since));
    return out;
  }

  refresh() {
    const list = this.build();
    const json = JSON.stringify(list);
    if (json === this.json) return;
    this.json = json;
    this._list = list;
    this.emit('sessions', list);
  }
}
