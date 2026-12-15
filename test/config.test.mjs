import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, loadToken, configDir } from '../src/config.mjs';
import { getSecret } from '../src/secrets.mjs';

const tmpHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'idk-home-'));

test('loadConfig defaults with no file', () => {
  const home = tmpHome();
  const c = loadConfig({ home, env: {} });
  assert.equal(c.port, 4790);
  assert.ok(c.paths.events.endsWith('/.config/indiedeck/events.jsonl'));
  assert.equal(c.paths.claudeSessions, path.join(home, '.claude', 'sessions'));
  assert.deepEqual(c.revenuecat, []);
});

test('INDIEDECK_CONFIG_DIR moves statusline dir', () => {
  const c = loadConfig({ home: tmpHome(), env: { INDIEDECK_CONFIG_DIR: '/tmp/x' } });
  assert.equal(c.paths.statusline, '/tmp/x/statusline');
  assert.equal(configDir({ INDIEDECK_CONFIG_DIR: '/tmp/x' }), '/tmp/x');
});

test('loadConfig merges user file and expands ~', () => {
  const home = tmpHome();
  const dir = path.join(home, '.config', 'indiedeck');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ port: 5000, appStore: { p8Path: '~/k.p8' } }));
  const c = loadConfig({ home, env: {} });
  assert.equal(c.port, 5000);
  assert.equal(c.appStore.p8Path, path.join(home, 'k.p8'));
});

test('loadToken creates a 32 hex token with mode 600 and reuses it', () => {
  const home = tmpHome();
  const t = loadToken({ home, env: {} });
  assert.match(t, /^[0-9a-f]{32}$/);
  const f = path.join(home, '.config', 'indiedeck', 'token');
  assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  assert.equal(loadToken({ home, env: {} }), t);
});

test('getSecret: env first, then config.keys, else null', () => {
  const cfg = { keys: { 'revenuecat:proj1': 'fromcfg' } };
  const env = { INDIEDECK_REVENUECAT_PROJ1: 'fromenv', PATH: '/nonexistent' };
  assert.equal(getSecret('revenuecat:proj1', cfg, env), 'fromenv');
  assert.equal(getSecret('revenuecat:proj1', cfg, { PATH: '/nonexistent' }), 'fromcfg');
  assert.equal(getSecret('sentry', cfg, { PATH: '/nonexistent' }), null);
});
