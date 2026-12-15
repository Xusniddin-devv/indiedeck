import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

function start(args, env = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'idk-cli-'));
  const p = spawn(process.execPath, ['bin/indiedeck.mjs', ...args], { env: { ...process.env, HOME: home, INDIEDECK_CONFIG_DIR: path.join(home, 'cfg'), ...env } });
  const url = new Promise((resolve, reject) => {
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
      const m = /(http:\/\/127\.0\.0\.1:\d+\/\?token=[0-9a-f]{32})/.exec(out);
      if (m) resolve(m[1]);
    });
    p.on('exit', (c) => reject(new Error('exited ' + c + ' ' + out)));
  });
  return { p, url, home };
}

const firstMessages = (url, n) =>
  new Promise((resolve) => {
    const ws = new WebSocket(url.replace('http', 'ws').replace('/?', '/ws?'));
    const got = [];
    ws.on('message', (m) => { got.push(JSON.parse(m)); if (got.length === n) { ws.close(); resolve(got); } });
  });

test('--demo serves fixture sessions without touching real files', async () => {
  const s = start(['--demo', '--no-open', '--port', '0']);
  try {
    const msgs = await firstMessages(await s.url, 3);
    const list = msgs.find((m) => m.t === 'sessions').list;
    assert.ok(list.some((x) => x.status === 'permission'));
    assert.ok(list.some((x) => x.status === 'working'));
    const panels = msgs.find((m) => m.t === 'overview').panels;
    assert.equal(panels.revenuecat.state, 'ok');
  } finally {
    s.p.kill();
  }
});

test('fresh HOME: real mode starts with empty sessions', async () => {
  const s = start(['--no-open', '--port', '0']);
  try {
    const msgs = await firstMessages(await s.url, 2);
    assert.deepEqual(msgs[1].list, []);
  } finally {
    s.p.kill();
  }
});
