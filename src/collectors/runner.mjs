import { EventEmitter } from 'node:events';

export class NeedsSetup extends Error {
  constructor(message) {
    super(message);
    this.name = 'NeedsSetup';
  }
}

/** Runs collectors on their intervals and keeps the latest result of each in memory. Emits 'update'. */
export class Runner extends EventEmitter {
  constructor({ config, collectors, env = process.env, now = () => Date.now(), log = () => {} }) {
    super();
    this.config = config;
    this.collectors = collectors;
    this.env = env;
    this.now = now;
    this.log = log;
    this.state = new Map();
    this.timers = [];
    this.running = new Set();
  }

  start() {
    for (const c of this.collectors) {
      this.refresh(c.name);
      const t = setInterval(() => this.refresh(c.name), c.intervalMs);
      t.unref?.();
      this.timers.push(t);
    }
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }

  latest(name) {
    return this.state.get(name)?.data;
  }

  async refresh(name) {
    const c = this.collectors.find((x) => x.name === name);
    if (!c || this.running.has(name)) return;
    this.running.add(name);
    const prev = this.state.get(name) ?? {};
    try {
      const data = await c.run({ config: this.config, env: this.env, latest: (n) => this.latest(n) });
      const at = this.now();
      this.state.set(name, { data, updatedAt: at, lastOk: at, state: 'ok' });
    } catch (e) {
      const setup = e instanceof NeedsSetup || e?.name === 'NeedsSetup';
      if (!setup) this.log(`collector ${name} failed: ${e.message}`);
      this.state.set(name, { ...prev, error: e.message, state: setup ? 'needs-setup' : 'error', updatedAt: prev.updatedAt });
    } finally {
      this.running.delete(name);
      this.emit('update', name);
    }
  }

  panels() {
    const out = {};
    const t = this.now();
    for (const c of this.collectors) {
      const s = this.state.get(c.name);
      if (!s) {
        out[c.name] = { state: 'loading' };
        continue;
      }
      let state = s.state;
      if (state === 'ok' && t - s.lastOk > 3 * c.intervalMs) state = 'stale';
      if (state === 'error' && s.data !== undefined) state = 'stale';
      out[c.name] = { data: s.data, updatedAt: s.updatedAt, error: s.error, state };
    }
    return out;
  }
}
