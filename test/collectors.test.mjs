import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Runner, NeedsSetup } from '../src/collectors/runner.mjs';
import { readLimits } from '../src/collectors/limits.mjs';
import { parseDf } from '../src/collectors/disk.mjs';
import { parseIssues } from '../src/collectors/sentry.mjs';
import { parseReviews } from '../src/collectors/reviews.mjs';
import { ownedDomain, daysUntil } from '../src/collectors/renewals.mjs';
import { createRunner } from '../src/collectors/index.mjs';

test('runner: needs-setup, ok, stale', async () => {
  let clock = 1_000_000;
  let fail = true;
  const c = { name: 'x', intervalMs: 1000, run: async () => { if (fail) throw new NeedsSetup('add key'); return { v: 1 }; } };
  const r = new Runner({ config: {}, collectors: [c], now: () => clock });
  await r.refresh('x');
  assert.equal(r.panels().x.state, 'needs-setup');
  assert.equal(r.panels().x.error, 'add key');
  fail = false;
  await r.refresh('x');
  assert.equal(r.panels().x.state, 'ok');
  clock += 3500;
  assert.equal(r.panels().x.state, 'stale');
});

test('runner: a plain error after a success keeps data and shows stale', async () => {
  let n = 0;
  const c = { name: 'y', intervalMs: 1000, run: async () => { if (n++) throw new Error('boom'); return 5; } };
  const r = new Runner({ config: {}, collectors: [c] });
  await r.refresh('y');
  await r.refresh('y');
  assert.equal(r.panels().y.state, 'stale');
  assert.equal(r.panels().y.data, 5);
});

test('runner passes latest(name) to collectors', async () => {
  const a = { name: 'a', intervalMs: 1000, run: async () => [1, 2] };
  const b = { name: 'b', intervalMs: 1000, run: async ({ latest }) => latest('a') };
  const r = new Runner({ config: {}, collectors: [a, b] });
  await r.refresh('a');
  await r.refresh('b');
  assert.deepEqual(r.panels().b.data, [1, 2]);
});

test('readLimits uses the newest statusline snapshot', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-sl-'));
  fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify({ rate_limits: { five_hour: { used_percentage: 1, resets_at: 1 } } }));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'old.json'), old, old);
  fs.writeFileSync(path.join(dir, 'new.json'), JSON.stringify({ rate_limits: { five_hour: { used_percentage: 55, resets_at: 1797262200 }, seven_day: { used_percentage: 28, resets_at: 1797696000 } } }));
  const r = readLimits(dir);
  assert.deepEqual(r.fiveHour, { pct: 55, resetsAt: 1797262200000 });
  assert.equal(r.sevenDay.pct, 28);
});

test('readLimits: missing dir, empty dir, truncated file give undefined', () => {
  assert.equal(readLimits('/nonexistent/idk'), undefined);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-sl-'));
  assert.equal(readLimits(dir), undefined);
  fs.writeFileSync(path.join(dir, 'a.json'), '{"rate_limits":');
  assert.equal(readLimits(dir), undefined);
});

test('parseDf', () => {
  const out = 'Filesystem   1024-blocks     Used Available Capacity iused ifree %iused  Mounted on\n/dev/disk3s1s1 239362496 16777216 10485760    62%  459k  105M    0%   /\n';
  assert.deepEqual(parseDf(out), { totalBytes: 239362496 * 1024, usedBytes: 16777216 * 1024, freeBytes: 10485760 * 1024 });
});

test('parseIssues and parseReviews', () => {
  const i = parseIssues([{ id: '1', title: 'TypeError', count: '3', userCount: 2, firstSeen: 'a', project: { slug: 'web' } }]);
  assert.deepEqual([i[0].title, i[0].count, i[0].users, i[0].project], ['TypeError', 3, 2, 'web']);
  const r = parseReviews('MyApp', { data: [{ id: 'r1', attributes: { rating: 5, title: 'Great', body: 'x'.repeat(500), reviewerNickname: 'n', createdDate: 'd' } }] });
  assert.equal(r[0].rating, 5);
  assert.equal(r[0].body.length, 400);
});

test('ownedDomain and daysUntil', () => {
  assert.equal(ownedDomain('https://www.example.com/x'), 'example.com');
  assert.equal(ownedDomain('https://foo.github.io'), undefined);
  assert.equal(daysUntil('2026-01-11T00:00:00Z', Date.parse('2026-01-01T00:00:00Z')), 10);
});

test('zero config: business collectors are needs-setup, not error', async () => {
  const config = { home: os.tmpdir(), keys: {}, revenuecat: [], appStore: null, paddle: { enabled: false }, sentry: null, sites: [], renewals: { items: [] }, paths: { statusline: '/nonexistent/idk' } };
  const r = createRunner({ config, env: { PATH: '/nonexistent' } });
  for (const n of ['revenuecat', 'paddle', 'appstore', 'reviews', 'sentry', 'limits']) await r.refresh(n);
  const p = r.panels();
  for (const n of ['revenuecat', 'paddle', 'appstore', 'reviews', 'sentry', 'limits']) assert.equal(p[n].state, 'needs-setup', n);
  assert.match(p.limits.error, /npx indiedeck setup/);
});
