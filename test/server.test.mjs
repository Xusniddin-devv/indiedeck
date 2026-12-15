import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { startServer } from '../src/server.mjs';

const TOKEN = 'a'.repeat(32);

function fakes() {
  const tracker = Object.assign(new EventEmitter(), { list: () => [{ key: 's1', status: 'working' }], markSeen() {} });
  const runner = Object.assign(new EventEmitter(), { panels: () => ({ disk: { state: 'ok', data: { freeBytes: 1 } } }) });
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-www-'));
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><title>indiedeck</title>');
  return { config: { home: os.tmpdir() }, token: TOKEN, tracker, runner, staticDir };
}

const get = (url) => new Promise((resolve, reject) => http.get(url, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => resolve({ status: r.statusCode, body: b })); }).on('error', reject));

test('page needs the token', async () => {
  const s = await startServer({ ...fakes(), port: 0 });
  try {
    assert.equal((await get(`http://127.0.0.1:${s.port}/`)).status, 401);
    const ok = await get(`http://127.0.0.1:${s.port}/?token=${TOKEN}`);
    assert.equal(ok.status, 200);
    assert.match(ok.body, /indiedeck/);
  } finally {
    await s.close();
  }
});

test('websocket: no token closes 4401, token gets hello then sessions then overview', async () => {
  const s = await startServer({ ...fakes(), port: 0 });
  try {
    const code = await new Promise((r) => new WebSocket(`ws://127.0.0.1:${s.port}/ws`).on('close', r));
    assert.equal(code, 4401);
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws?token=${TOKEN}`);
    const msgs = await new Promise((resolve) => {
      const got = [];
      ws.on('message', (m) => { got.push(JSON.parse(m)); if (got.length === 3) resolve(got); });
    });
    ws.close();
    assert.deepEqual(msgs.map((m) => m.t), ['hello', 'sessions', 'overview']);
    assert.equal(msgs[1].list[0].key, 's1');
  } finally {
    await s.close();
  }
});

test('busy port falls through to the next free one, bound to 127.0.0.1', async () => {
  const blocker = http.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => blocker.once('listening', r));
  const busy = blocker.address().port;
  const s = await startServer({ ...fakes(), port: busy });
  try {
    assert.notEqual(s.port, busy);
    assert.equal(s.address, '127.0.0.1');
  } finally {
    await s.close();
    blocker.close();
  }
});

test('path traversal is refused', async () => {
  const s = await startServer({ ...fakes(), port: 0 });
  try {
    const r = await get(`http://127.0.0.1:${s.port}/..%2f..%2fetc%2fpasswd?token=${TOKEN}`);
    assert.notEqual(r.body.includes('root:'), true);
  } finally {
    await s.close();
  }
});
