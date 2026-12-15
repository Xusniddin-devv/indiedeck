import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { ttyOfPid, focusTerminalTab } from './macos.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function parseUrl(req) {
  try {
    return new URL(req.url ?? '/', 'http://127.0.0.1');
  } catch {
    return null;
  }
}

function tokenFrom(req) {
  const q = parseUrl(req)?.searchParams.get('token');
  if (q) return q;
  return /(?:^|;\s*)indiedeck_token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
}

function listen(server, port, host, tries = 20) {
  return new Promise((resolve, reject) => {
    const attempt = (p, left) => {
      const onError = (e) => {
        server.off('listening', onListening);
        if (e.code === 'EADDRINUSE' && left > 0 && p !== 0) attempt(p + 1, left - 1);
        else reject(e);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(p, host);
    };
    attempt(port, tries);
  });
}

/** Static page + WebSocket on 127.0.0.1. Read only: the page can mark a session seen or bring its Terminal tab forward. */
export async function startServer({ config, token, tracker, runner, staticDir, port = config.port ?? 4790, host = '127.0.0.1', log = () => {}, version = '' }) {
  const server = http.createServer((req, res) => {
    try {
      if (!safeEqual(tokenFrom(req), token)) {
        res.writeHead(401, { 'content-type': 'text/plain' });
        return res.end('indiedeck: open the link printed in your terminal (it carries the access token)');
      }
      const headers = { 'set-cookie': `indiedeck_token=${token}; HttpOnly; SameSite=Strict; Path=/`, 'cache-control': 'no-cache' };
      const url = parseUrl(req);
      let file = path.normalize(path.join(staticDir, decodeURIComponent(url.pathname)));
      if (file !== staticDir && !file.startsWith(staticDir + path.sep)) {
        res.writeHead(403);
        return res.end();
      }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(staticDir, 'index.html');
      if (!fs.existsSync(file)) {
        res.writeHead(404, headers);
        return res.end('indiedeck: web UI not built (npm run build:web)');
      }
      res.writeHead(200, { ...headers, 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    } catch {
      res.writeHead(400);
      res.end();
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    try {
      const origin = req.headers.origin;
      const p = server.address().port;
      if (origin && ![`http://127.0.0.1:${p}`, `http://localhost:${p}`].includes(origin)) {
        socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        if (!safeEqual(tokenFrom(req), token)) return ws.close(4401, 'unauthorized');
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  const clients = new Set();
  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const broadcast = (msg) => {
    const s = JSON.stringify(msg);
    for (const ws of clients) if (ws.readyState === 1) ws.send(s);
  };
  const onSessions = (list) => broadcast({ t: 'sessions', list });
  const onUpdate = () => broadcast({ t: 'overview', panels: runner.panels() });
  tracker.on('sessions', onSessions);
  runner?.on('update', onUpdate);

  wss.on('connection', (ws) => {
    clients.add(ws);
    send(ws, { t: 'hello', home: config.home, version, platform: process.platform });
    send(ws, { t: 'sessions', list: tracker.list() });
    if (runner) send(ws, { t: 'overview', panels: runner.panels() });
    ws.on('message', async (raw) => {
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      try {
        if (m.t === 'seen' && typeof m.key === 'string') tracker.markSeen(m.key);
        else if (m.t === 'focusTerminal' && process.platform === 'darwin') {
          const s = tracker.list().find((x) => x.key === m.key);
          const tty = s?.tty ?? (s?.pid ? ttyOfPid(s.pid) : undefined);
          const ok = tty ? await focusTerminalTab(tty) : false;
          if (!ok) send(ws, { t: 'error', message: 'Could not find that session in Terminal.app' });
        }
      } catch (e) {
        log('ws message failed:', e.message);
      }
    });
    ws.on('close', () => clients.delete(ws));
  });

  await listen(server, port, host);
  const addr = server.address();
  return {
    port: addr.port,
    address: addr.address,
    close: () =>
      new Promise((resolve) => {
        tracker.off('sessions', onSessions);
        runner?.off('update', onUpdate);
        for (const ws of clients) ws.terminate();
        wss.close();
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  };
}
