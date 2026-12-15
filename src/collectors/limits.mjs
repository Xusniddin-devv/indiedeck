import fs from 'node:fs';
import path from 'node:path';
import { NeedsSetup } from './runner.mjs';

/** Claude 5h / 7d usage from the newest statusline snapshot (written by indiedeck's statusline wrapper). */
export function readLimits(dir) {
  let newest;
  let files;
  try {
    files = fs.readdirSync(dir);
  } catch {
    return undefined;
  }
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    const p = path.join(dir, f);
    const m = fs.statSync(p).mtimeMs;
    if (!newest || m > newest.m) newest = { p, m };
  }
  if (!newest) return undefined;
  for (const f of [newest.p]) {
    let rl;
    try {
      rl = JSON.parse(fs.readFileSync(f, 'utf8')).rate_limits;
    } catch {
      return undefined;
    }
    if (!rl) return undefined;
    const pick = (x) => (x ? { pct: x.used_percentage, resetsAt: x.resets_at ? x.resets_at * 1000 : undefined } : undefined);
    return { fiveHour: pick(rl.five_hour), sevenDay: pick(rl.seven_day), at: newest.m };
  }
}

export default {
  name: 'limits',
  intervalMs: 30_000,
  async run({ config }) {
    let r;
    try {
      r = readLimits(config.paths.statusline);
    } catch {
      r = undefined;
    }
    if (!r) throw new NeedsSetup('Run `npx indiedeck setup` to show your Claude usage limits');
    return r;
  },
};
