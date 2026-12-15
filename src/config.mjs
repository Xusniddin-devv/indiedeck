import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

/** ~/.config/indiedeck, or $INDIEDECK_CONFIG_DIR. */
export function configDir(env = process.env, home = os.homedir()) {
  return env.INDIEDECK_CONFIG_DIR || path.join(home, '.config', 'indiedeck');
}

export function expandHome(p, home = os.homedir()) {
  return typeof p === 'string' && p.startsWith('~') ? path.join(home, p.slice(1)) : p;
}

function defaults(home, dir) {
  return {
    port: 4790,
    sites: [],
    revenuecat: [],
    appStore: null,
    paddle: { enabled: false },
    sentry: null,
    renewals: { items: [] },
    keys: {},
    paths: {
      claudeSessions: path.join(home, '.claude', 'sessions'),
      claudeProjects: path.join(home, '.claude', 'projects'),
      claudeJobs: path.join(home, '.claude', 'jobs'),
      statusline: path.join(dir, 'statusline'),
      events: path.join(dir, 'events.jsonl'),
    },
  };
}

/** Load <configDir>/config.json merged over defaults. Missing or bad file = defaults. */
export function loadConfig({ home = os.homedir(), env = process.env } = {}) {
  const dir = configDir(env, home);
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch {
    /* no config yet */
  }
  const base = defaults(home, dir);
  const cfg = { ...base, ...user, paths: { ...base.paths, ...(user.paths ?? {}) }, dir, home };
  for (const k of Object.keys(cfg.paths)) cfg.paths[k] = expandHome(cfg.paths[k], home);
  if (cfg.appStore?.p8Path) cfg.appStore = { ...cfg.appStore, p8Path: expandHome(cfg.appStore.p8Path, home) };
  return cfg;
}

/** Random 32 hex token at <configDir>/token (mode 600), created once. */
export function loadToken({ home = os.homedir(), env = process.env } = {}) {
  const dir = configDir(env, home);
  const f = path.join(dir, 'token');
  try {
    const t = fs.readFileSync(f, 'utf8').trim();
    if (/^[0-9a-f]{32}$/.test(t)) return t;
  } catch {
    /* create below */
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const t = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(f, t, { mode: 0o600 });
  fs.chmodSync(f, 0o600);
  return t;
}
