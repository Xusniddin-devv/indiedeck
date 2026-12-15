import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';

const run = promisify(execFile);
const HEAVY_EVERY_MS = 6 * 3600_000;

/** Parse `df -k /` output → bytes. */
export function parseDf(out) {
  const line = out.trim().split('\n').pop().split(/\s+/);
  // Filesystem 1024-blocks Used Available Capacity ...
  return { totalBytes: Number(line[1]) * 1024, usedBytes: Number(line[2]) * 1024, freeBytes: Number(line[3]) * 1024 };
}

let heavy = { at: 0, list: [] };

async function heavyDirs(home) {
  const dirs = [
    'Library/Developer/Xcode/DerivedData',
    'Library/Developer/CoreSimulator',
    'Library/Developer/Xcode/iOS DeviceSupport',
    'Library/Caches',
    '.npm',
    'Library/Containers/com.docker.docker',
  ]
    .map((d) => path.join(home, d))
    .filter((d) => fs.existsSync(d));
  const out = [];
  for (const d of dirs) {
    try {
      const { stdout } = await run('du', ['-sk', d], { timeout: 120_000 });
      out.push({ path: d.replace(home, '~'), bytes: Number(stdout.split('\t')[0]) * 1024 });
    } catch (e) {
      // du exits 1 on unreadable subfolders but still prints a total
      const n = Number(String(e.stdout ?? '').split('\t')[0]);
      if (n) out.push({ path: d.replace(home, '~'), bytes: n * 1024 });
    }
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

export default {
  name: 'disk',
  intervalMs: 5 * 60_000,
  async run({ config }) {
    const { stdout } = await run('df', ['-k', '/']);
    const d = parseDf(stdout);
    if (Date.now() - heavy.at > HEAVY_EVERY_MS) heavy = { at: Date.now(), list: await heavyDirs(config.home) };
    return { ...d, heavy: heavy.list, heavyAt: heavy.at };
  },
};
