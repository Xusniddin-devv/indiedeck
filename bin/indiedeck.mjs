#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadToken } from '../src/config.mjs';
import { setSecret } from '../src/secrets.mjs';
import { runSetup } from '../src/setup.mjs';
import { startServer } from '../src/server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

const HELP = `indiedeck ${pkg.version}
  npx indiedeck                 open the dashboard (http://127.0.0.1:4790)
  npx indiedeck setup           add hooks + statusline to ~/.claude/settings.json (asks first, keeps a backup)
  npx indiedeck setup --undo    restore settings.json from that backup
  npx indiedeck key <name>      save an API key (macOS Keychain, else ~/.config/indiedeck/config.json)
  options: --port N  --no-open  --demo (fake data, for screenshots)`;

function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question(`${q} [y/N] `, (a) => (rl.close(), r(/^y(es)?$/i.test(a.trim())))));
}

function readHidden(q) {
  return new Promise((resolve) => {
    process.stdout.write(q);
    const rl = readline.createInterface({ input: process.stdin, terminal: true });
    rl._writeToOutput = () => {};
    rl.question('', (a) => (rl.close(), process.stdout.write('\n'), resolve(a.trim())));
  });
}

async function main() {
  if (flag('-h') || flag('--help')) return console.log(HELP);
  const config = loadConfig();

  if (args[0] === 'setup') {
    const r = await runSetup({ home: config.home, configDir: config.dir, ask, undo: flag('--undo'), log: console.log });
    if (r.changed) console.log(r.backup ? `Done. Backup: ${r.backup}` : 'Done.', 'New Claude Code sessions pick this up. Already open ones after a restart.');
    return;
  }

  if (args[0] === 'key') {
    const name = args[1];
    if (!name) return console.log('Usage: npx indiedeck key <name>   e.g. revenuecat:<projectId>, paddle, sentry');
    const value = await readHidden(`Value for ${name} (hidden): `);
    if (!value) return console.log('Nothing saved.');
    if (process.platform === 'darwin') {
      setSecret(name, value);
      console.log(`Saved ${name} in the macOS Keychain (service "indiedeck").`);
    } else {
      const f = path.join(config.dir, 'config.json');
      let c = {};
      try {
        c = JSON.parse(fs.readFileSync(f, 'utf8'));
      } catch {
        /* new file */
      }
      c.keys = { ...(c.keys ?? {}), [name]: value };
      fs.mkdirSync(config.dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(f, JSON.stringify(c, null, 2), { mode: 0o600 });
      console.log(`Saved ${name} in ${f}.`);
    }
    return;
  }

  let tracker, runner;
  if (flag('--demo')) {
    ({ tracker, runner } = (await import('../src/demo.mjs')).demoSources());
  } else {
    const { Seen } = await import('../src/seen.mjs');
    const { Jobs } = await import('../src/sessions/jobs.mjs');
    const { Tracker } = await import('../src/sessions/tracker.mjs');
    const { createRunner } = await import('../src/collectors/index.mjs');
    const jobs = new Jobs({ home: config.home, jobsDir: config.paths.claudeJobs });
    jobs.start().catch(() => {});
    tracker = new Tracker({ config, jobs, seen: new Seen(path.join(config.dir, 'seen.json')) });
    tracker.start();
    runner = createRunner({ config, log: (...a) => process.env.INDIEDECK_DEBUG && console.error(...a) });
    runner.start();
  }

  const token = loadToken();
  const port = opt('--port') !== undefined ? Number(opt('--port')) : config.port;
  const s = await startServer({ config, token, tracker, runner, staticDir: path.join(root, 'web', 'dist'), port, version: pkg.version });
  const url = `http://127.0.0.1:${s.port}/?token=${token}`;
  console.log(`indiedeck ${pkg.version}${flag('--demo') ? ' (demo data)' : ''}\n${url}`);
  if (!flag('--demo') && !fs.existsSync(path.join(config.dir, 'hook.sh'))) console.log('Tip: run `npx indiedeck setup` so it can tell which sessions wait on you, and show your usage limits.');
  if (!flag('--no-open')) execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
}

main().catch((e) => {
  console.error('indiedeck:', e.message);
  process.exit(1);
});
