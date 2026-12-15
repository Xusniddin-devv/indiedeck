import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Jobs, toJob, jobStatus } from '../src/sessions/jobs.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'idk-j-'));
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();

// Shapes copied from real `claude agents --json --all` rows and ~/.claude/jobs/<id>/state.json.
const waitingAgent = { pid: 588, id: '96c6c56d', cwd: '/h', kind: 'background', sessionId: '96c6c56d-x', name: 'Grow on X', status: 'waiting', waitingFor: 'input needed', state: 'blocked' };
const waitingState = {
  state: 'blocked',
  detail: "You've hit your 5-hour limit",
  needs: 'answer: This session still has 2 X crons running',
  block: { questions: [{ question: 'Delete both crons here?', options: [{ label: 'Delete both' }, { label: 'Keep running here' }] }] },
  tokens: 8382156,
  updatedAt: iso(60_000),
};

test('toJob merges the CLI row with state.json detail', () => {
  const j = toJob(waitingAgent, waitingState);
  assert.equal(j.alive, true);
  assert.equal(j.needs, 'This session still has 2 X crons running');
  assert.deepEqual(j.question, { text: 'Delete both crons here?', options: ['Delete both', 'Keep running here'] });
  assert.equal(j.detail, "You've hit your 5-hour limit");
  const bare = toJob({ id: 'ab', kind: 'background', state: 'done', startedAt: 1 });
  assert.equal(bare.alive, false);
  assert.equal(bare.name, 'ab');
});

test('jobStatus: waiting → your-turn until seen, working, idle, exited', () => {
  const j = toJob(waitingAgent, waitingState);
  assert.equal(jobStatus(j), 'your-turn');
  assert.equal(jobStatus(j, iso(0)), 'your-turn'); // a question stays until answered
  const n = toJob(waitingAgent, { ...waitingState, block: undefined });
  assert.equal(jobStatus(n, iso(0)), 'idle');
  assert.equal(jobStatus(n, iso(120_000)), 'your-turn'); // seen before it asked
  assert.equal(jobStatus(toJob({ id: 'w', pid: 1, kind: 'background', state: 'working' })), 'working');
  assert.equal(jobStatus(toJob({ id: 'd', pid: 1, kind: 'background', state: 'done', status: 'idle' })), 'idle');
  assert.equal(jobStatus(toJob({ id: 'x', kind: 'background', state: 'done' })), 'exited');
});

test('Jobs reads state.json, skips interactive rows, keeps ended jobs for 3 days', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '96c6c56d'));
  fs.writeFileSync(path.join(dir, '96c6c56d', 'state.json'), JSON.stringify(waitingState));
  fs.mkdirSync(path.join(dir, 'old'));
  fs.writeFileSync(path.join(dir, 'old', 'state.json'), JSON.stringify({ state: 'done', updatedAt: iso(10 * 86400_000) }));
  fs.mkdirSync(path.join(dir, 'dead'));
  fs.writeFileSync(path.join(dir, 'dead', 'state.json'), JSON.stringify({ state: 'blocked', updatedAt: iso(20 * 86400_000) }));
  const rows = [waitingAgent, { id: 'old', kind: 'background', state: 'done' }, { id: 'dead', kind: 'background', state: 'blocked' }, { pid: 5, kind: 'interactive', sessionId: 'i' }];
  const jobs = new Jobs({ home: dir, jobsDir: dir, list: async () => rows });
  let changes = 0;
  jobs.on('change', () => changes++);
  await jobs.poll();
  await jobs.poll();
  assert.equal(changes, 1);
  assert.deepEqual(jobs.jobs.map((j) => j.id), ['96c6c56d', 'old', 'dead']);
  // unfinished-but-stopped jobs stay listed however old; finished ones age out
  assert.deepEqual(jobs.visible().map((j) => j.id), ['96c6c56d', 'dead']);
});

test('Jobs survives a failing CLI and keeps the last list', async () => {
  let fail = false;
  const jobs = new Jobs({ home: tmp(), list: async () => (fail ? Promise.reject(new Error('boom')) : [waitingAgent]) });
  await jobs.poll();
  fail = true;
  await jobs.poll();
  assert.equal(jobs.jobs.length, 1);
  assert.equal(jobs.failing, true);
});

