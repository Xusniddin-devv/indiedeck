import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Tracker } from '../src/sessions/tracker.mjs';
import { Seen } from '../src/seen.mjs';

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-t-'));
  const config = {
    home: root,
    dir: path.join(root, 'cfg'),
    paths: {
      claudeSessions: path.join(root, 'sessions'),
      claudeProjects: path.join(root, 'projects'),
      claudeJobs: path.join(root, 'jobs'),
      statusline: path.join(root, 'cfg', 'statusline'),
      events: path.join(root, 'cfg', 'events.jsonl'),
    },
  };
  fs.mkdirSync(config.paths.claudeSessions, { recursive: true });
  fs.mkdirSync(config.dir, { recursive: true });
  const reg = (pid, sessionId, status, extra = {}) =>
    fs.writeFileSync(path.join(config.paths.claudeSessions, `${pid}.json`), JSON.stringify({ pid, sessionId, cwd: path.join(root, 'api'), status, ...extra }));
  const evt = (sessionId, kind, minAgo) =>
    fs.appendFileSync(config.paths.events, JSON.stringify({ session_id: sessionId, kind, time: new Date(Date.now() - minAgo * 60000).toISOString(), cwd: path.join(root, 'api') }) + '\n');
  const tracker = () => new Tracker({ config, seen: new Seen(path.join(config.dir, 'seen.json')), pollMs: 60_000 });
  return { root, config, reg, evt, tracker };
}

const settle = () => new Promise((r) => setTimeout(r, 300));

test('live busy session is working, dead pid is dropped', async () => {
  const s = setup();
  s.reg(process.pid, 'live', 'busy');
  s.reg(999999, 'dead', 'busy');
  const t = s.tracker();
  t.start();
  await settle();
  const list = t.list();
  t.stop();
  assert.equal(list.length, 1);
  assert.equal(list[0].key, 'live');
  assert.equal(list[0].status, 'working');
  assert.equal(list[0].name, 'api');
});

test('prompt then Stop is your-turn, markSeen makes it idle', async () => {
  const s = setup();
  s.reg(process.pid, 's1', 'idle');
  s.evt('s1', 'UserPromptSubmit', 5);
  s.evt('s1', 'Stop', 2);
  const t = s.tracker();
  t.start();
  await settle();
  assert.equal(t.list()[0].status, 'your-turn');
  t.markSeen('s1');
  assert.equal(t.list()[0].status, 'idle');
  t.stop();
});

test('Notification after a prompt with no Stop is permission', async () => {
  const s = setup();
  s.reg(process.pid, 's2', 'busy');
  s.evt('s2', 'UserPromptSubmit', 3);
  s.evt('s2', 'Notification', 1);
  const t = s.tracker();
  t.start();
  await settle();
  assert.equal(t.list()[0].status, 'permission');
  t.stop();
});

test('missing registry dir gives empty list', async () => {
  const s = setup();
  fs.rmSync(s.config.paths.claudeSessions, { recursive: true });
  const t = s.tracker();
  t.start();
  await settle();
  assert.deepEqual(t.list(), []);
  t.stop();
});

test('truncated registry file is skipped without throwing', async () => {
  const s = setup();
  fs.writeFileSync(path.join(s.config.paths.claudeSessions, '123.json'), '{"pid":');
  s.reg(process.pid, 'ok', 'idle');
  const t = s.tracker();
  t.start();
  await settle();
  assert.deepEqual(t.list().map((x) => x.key), ['ok']);
  t.stop();
});

test('lastLine comes from the transcript', async () => {
  const s = setup();
  s.reg(process.pid, 's3', 'busy');
  const dir = path.join(s.config.paths.claudeProjects, '-x-api');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 's3.jsonl'), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Running the **migrations** now' }] } }) + '\n');
  const t = s.tracker();
  t.start();
  await settle();
  assert.equal(t.list()[0].lastLine, 'Running the migrations now');
  t.stop();
});

test('Seen persists to disk', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'idk-s-')), 'seen.json');
  new Seen(f).set('k', '2026-12-15T00:00:00.000Z');
  assert.equal(new Seen(f).get('k'), '2026-12-15T00:00:00.000Z');
});
