import fs from 'node:fs';
import path from 'node:path';

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** JSON.parse, tolerating trailing junk after the object (seen in real registry files: a stray "}"). */
export function parseLoose(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    let end = text.lastIndexOf('}');
    while (end > 0) {
      try {
        return JSON.parse(text.slice(0, end + 1));
      } catch {
        end = text.lastIndexOf('}', end - 1);
      }
    }
    throw e;
  }
}

/** Claude Code's own session registry: ~/.claude/sessions/<pid>.json, live pids only. */
export function readRegistry(dir) {
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => /^\d+\.json$/.test(f));
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    try {
      const d = parseLoose(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (!d.pid || !alive(d.pid)) continue;
      out.push({
        pid: d.pid,
        sessionId: d.sessionId,
        cwd: d.cwd,
        name: d.name,
        nameSource: d.nameSource,
        status: d.status,
        kind: d.kind,
        jobId: d.jobId,
        updatedAt: d.updatedAt,
        statusUpdatedAt: d.statusUpdatedAt,
      });
    } catch {
      /* half-written or bad file */
    }
  }
  return out;
}
