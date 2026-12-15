import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { planSetup, runSetup, HOOK_EVENTS } from '../src/setup.mjs';

const CD = '/cfg/indiedeck';
const hookCmd = `bash '${CD}/hook.sh'`;
const slCmd = `bash '${CD}/statusline.sh'`;

test('planSetup(null) adds 7 hook events and the statusline', () => {
  const { settings, changes, chain } = planSetup(null, { configDir: CD });
  assert.equal(HOOK_EVENTS.length, 7);
  for (const e of HOOK_EVENTS) assert.equal(settings.hooks[e].at(-1).hooks[0].command, hookCmd);
  assert.deepEqual(settings.statusLine, { type: 'command', command: slCmd });
  assert.equal(chain, undefined);
  assert.ok(changes.length >= 2);
});

test('planSetup is idempotent', () => {
  const once = planSetup(null, { configDir: CD }).settings;
  const twice = planSetup(structuredClone(once), { configDir: CD });
  assert.deepEqual(twice.changes, []);
  assert.deepEqual(twice.settings, once);
});

test('existing statusLine becomes the chain', () => {
  const r = planSetup({ statusLine: { type: 'command', command: 'foo --bar' } }, { configDir: CD });
  assert.equal(r.chain, 'foo --bar');
  assert.equal(r.settings.statusLine.command, slCmd);
});

test('user hooks are kept and ours appended once', () => {
  const mine = { hooks: [{ type: 'command', command: 'say done' }] };
  const r = planSetup({ hooks: { Stop: [mine] } }, { configDir: CD });
  assert.deepEqual(r.settings.hooks.Stop[0], mine);
  assert.equal(r.settings.hooks.Stop.length, 2);
  assert.equal(planSetup(r.settings, { configDir: CD }).settings.hooks.Stop.length, 2);
});

function env() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-setup-'));
  const configDir = path.join(home, '.config', 'indiedeck');
  const file = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return { home, configDir, file };
}

test('runSetup: invalid settings.json rejects and leaves file untouched', async () => {
  const e = env();
  fs.writeFileSync(e.file, '{ "a": 1, // comment\n}');
  const before = fs.readFileSync(e.file);
  await assert.rejects(runSetup({ ...e, ask: async () => true }));
  assert.deepEqual(fs.readFileSync(e.file), before);
});

test('runSetup: declining writes nothing', async () => {
  const e = env();
  fs.writeFileSync(e.file, '{"model":"opus"}');
  const r = await runSetup({ ...e, ask: async () => false });
  assert.equal(r.changed, false);
  assert.equal(fs.readFileSync(e.file, 'utf8'), '{"model":"opus"}');
  assert.equal(fs.existsSync(e.configDir), false);
});

test('runSetup: missing settings.json is created, scripts copied, chain saved; undo restores', async () => {
  const e = env();
  fs.writeFileSync(e.file, JSON.stringify({ statusLine: { type: 'command', command: 'old-sl' } }));
  const r = await runSetup({ ...e, ask: async () => true });
  assert.equal(r.changed, true);
  assert.ok(fs.existsSync(r.backup));
  const s = JSON.parse(fs.readFileSync(e.file, 'utf8'));
  assert.equal(s.statusLine.command, `bash '${e.configDir}/statusline.sh'`);
  assert.ok(fs.existsSync(path.join(e.configDir, 'hook.sh')));
  assert.equal(fs.readFileSync(path.join(e.configDir, 'statusline-chain'), 'utf8'), 'old-sl');
  await runSetup({ ...e, ask: async () => true, undo: true });
  assert.equal(JSON.parse(fs.readFileSync(e.file, 'utf8')).statusLine.command, 'old-sl');

  const e2 = env();
  fs.rmSync(e2.file, { force: true });
  await runSetup({ ...e2, ask: async () => true });
  assert.ok(JSON.parse(fs.readFileSync(e2.file, 'utf8')).hooks.Stop);
});

test('hook.sh appends one event line', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-hook-'));
  const out = path.join(dir, 'e.jsonl');
  execFileSync('bash', ['hooks/hook.sh'], {
    input: '{"hook_event_name":"Stop","session_id":"s1","cwd":"/tmp/a b"}',
    env: { ...process.env, INDIEDECK_EVENTS: out },
  });
  const ev = JSON.parse(fs.readFileSync(out, 'utf8').trim());
  assert.equal(ev.kind, 'Stop');
  assert.equal(ev.session_id, 's1');
  assert.equal(ev.cwd, '/tmp/a b');
  assert.match(ev.time, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
});

test('statusline.sh saves snapshot and chains', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-sl-'));
  fs.writeFileSync(path.join(dir, 'statusline-chain'), 'echo chained');
  const o = execFileSync('bash', ['hooks/statusline.sh'], {
    input: '{"session_id":"abc-1","rate_limits":{}}',
    env: { ...process.env, INDIEDECK_CONFIG_DIR: dir },
  }).toString();
  assert.equal(o.trim(), 'chained');
  assert.ok(fs.existsSync(path.join(dir, 'statusline', 'abc-1.json')));
});

// ---- final review fixes ----
const noEnv = () => {
  const e = { ...process.env };
  delete e.INDIEDECK_CONFIG_DIR;
  delete e.INDIEDECK_EVENTS;
  return e;
};

test('installed scripts use their own folder when no env var is set', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-own-'));
  for (const f of ['hook.sh', 'statusline.sh']) fs.copyFileSync(path.join('hooks', f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'statusline-chain'), 'echo MY-STATUSLINE');
  execFileSync('bash', [path.join(dir, 'hook.sh')], { input: '{"hook_event_name":"Stop","session_id":"s9","cwd":"/tmp"}', env: noEnv() });
  assert.match(fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8'), /"kind":"Stop"/);
  const o = execFileSync('bash', [path.join(dir, 'statusline.sh')], { input: '{"session_id":"s9"}', env: noEnv() }).toString();
  assert.equal(o.trim(), 'MY-STATUSLINE');
  assert.ok(fs.existsSync(path.join(dir, 'statusline', 's9.json')));
});

test('undo works without a backup (setup created settings.json)', async () => {
  const e = env();
  fs.rmSync(e.file, { force: true });
  await runSetup({ ...e, ask: async () => true });
  await runSetup({ ...e, ask: async () => true, undo: true });
  const s = JSON.parse(fs.readFileSync(e.file, 'utf8'));
  assert.equal(s.statusLine, undefined);
  assert.equal(JSON.stringify(s.hooks ?? {}).includes('hook.sh'), false);
});

test('setup reinstalls missing scripts even when settings are already set up', async () => {
  const e = env();
  await runSetup({ ...e, ask: async () => true });
  fs.rmSync(e.configDir, { recursive: true });
  await runSetup({ ...e, ask: async () => true });
  assert.ok(fs.existsSync(path.join(e.configDir, 'hook.sh')));
  assert.ok(fs.existsSync(path.join(e.configDir, 'statusline.sh')));
});

test('undo removes only our entries and keeps later settings changes', async () => {
  const e = env();
  fs.writeFileSync(e.file, JSON.stringify({ statusLine: { type: 'command', command: 'old-sl', padding: 0 }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say hi' }] }] } }));
  await runSetup({ ...e, ask: async () => true });
  const mid = JSON.parse(fs.readFileSync(e.file, 'utf8'));
  assert.equal(mid.statusLine.padding, 0);
  mid.permissions = { allow: ['Bash(ls)'] };
  fs.writeFileSync(e.file, JSON.stringify(mid));
  await runSetup({ ...e, ask: async () => true, undo: true });
  const s = JSON.parse(fs.readFileSync(e.file, 'utf8'));
  assert.deepEqual(s.permissions, { allow: ['Bash(ls)'] });
  assert.deepEqual(s.statusLine, { type: 'command', command: 'old-sl', padding: 0 });
  assert.deepEqual(s.hooks.Stop, [{ hooks: [{ type: 'command', command: 'say hi' }] }]);
  assert.equal(s.hooks.PostToolUse, undefined);
});

test('config dir with a space is quoted in commands', () => {
  const { settings } = planSetup(null, { configDir: '/tmp/my dir/indiedeck' });
  assert.equal(settings.statusLine.command, "bash '/tmp/my dir/indiedeck/statusline.sh'");
  assert.equal(settings.hooks.Stop[0].hooks[0].command, "bash '/tmp/my dir/indiedeck/hook.sh'");
});
