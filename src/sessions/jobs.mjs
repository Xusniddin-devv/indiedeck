import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';

const ENDED_DAYS = 3;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

function run(bin, args, timeout = 15_000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1' } }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message).trim().split('\n').pop()));
      resolve(stdout);
    });
  });
}

/** Find `claude` the way the login shell does. */
export function resolveClaude(shell = '/bin/zsh') {
  return new Promise((resolve) => {
    execFile(shell, ['-lc', 'command -v claude'], { timeout: 10_000 }, (err, out) => {
      const p = String(out ?? '').trim().split('\n').pop();
      resolve(!err && p && fs.existsSync(p) ? p : 'claude');
    });
  });
}

/**
 * One Claude background job as the dashboard shows it.
 * `agent` is a row from `claude agents --json --all`; `state` is ~/.claude/jobs/<id>/state.json (internal, best effort).
 */
export function toJob(agent, state = {}) {
  const alive = !!agent.pid;
  const q = state.block?.questions?.[0];
  const needs = state.needs || (agent.status === 'waiting' ? agent.waitingFor : undefined);
  return {
    id: agent.id,
    pid: agent.pid,
    alive,
    sessionId: agent.sessionId,
    name: agent.name || state.name || agent.id,
    cwd: agent.cwd || state.cwd,
    state: agent.state || state.state, // working | blocked | done
    status: agent.status, // registry: busy | idle | waiting | shell
    detail: state.detail,
    needs: needs ? String(needs).replace(/^answer:\s*/, '') : undefined,
    question: q ? { text: q.question, options: (q.options ?? []).map((o) => o.label) } : undefined,
    suggestedReply: state.suggestedReply,
    result: state.output?.result,
    tokens: state.tokens,
    updatedAt: state.updatedAt ?? new Date(agent.startedAt ?? Date.now()).toISOString(),
    startedAt: agent.startedAt,
  };
}

/**
 * Claude Code background jobs (`claude --bg`, /bg). Lists them with the official
 * `claude agents --json --all` and adds detail from ~/.claude/jobs/<id>/state.json.
 * Never calls an LLM.
 */
export class Jobs extends EventEmitter {
  constructor({ home, claudeBin, jobsDir = path.join(home, '.claude', 'jobs'), pollMs = 4000, list, log = () => {} }) {
    super();
    this.home = home;
    this.bin = claudeBin;
    this.jobsDir = jobsDir;
    this.pollMs = pollMs;
    this.listFn = list; // tests inject this
    this.log = log;
    this.jobs = [];
    this.json = '';
    this.failing = false;
  }

  async start() {
    if (!this.bin && !this.listFn) this.bin = await resolveClaude();
    await this.poll();
    this.timer = setInterval(() => this.poll(), this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
  }

  async listAgents() {
    if (this.listFn) return this.listFn();
    return JSON.parse(await run(this.bin, ['agents', '--json', '--all']));
  }

  async poll() {
    if (this.polling) return;
    this.polling = true;
    try {
      const agents = (await this.listAgents()).filter((a) => a.kind === 'background' && a.id);
      const jobs = agents.map((a) => toJob(a, readJson(path.join(this.jobsDir, a.id, 'state.json'))));
      if (this.failing) this.log('jobs: listing works again');
      this.failing = false;
      const json = JSON.stringify(jobs);
      if (json !== this.json) {
        this.json = json;
        this.jobs = jobs;
        this.emit('change');
      }
    } catch (e) {
      if (!this.failing) this.log('jobs: claude agents failed:', e.message);
      this.failing = true;
    } finally {
      this.polling = false;
    }
  }

  get(id) {
    return this.jobs.find((j) => j.id === id);
  }

  /** Running jobs, unfinished ones that stopped (crash, restart, `claude stop`), and finished ones from the last few days. */
  visible(now = Date.now()) {
    const cutoff = now - ENDED_DAYS * 86400_000;
    return this.jobs.filter((j) => j.alive || j.state !== 'done' || Date.parse(j.updatedAt) > cutoff);
  }

  async stopJob(id) {
    if (!this.get(id)) throw new Error('no such background job');
    await run(this.bin, ['stop', id]);
    setTimeout(() => this.poll(), 500);
  }
}

/** Hub status for a job. `seenAt` = when the owner last looked at it. */
export function jobStatus(job, seenAt) {
  if (!job.alive) return 'exited';
  if (job.question) return 'your-turn'; // blocked on a question: looking at it does not answer it
  if (job.needs) {
    if (seenAt && Date.parse(seenAt) >= Date.parse(job.updatedAt)) return 'idle';
    return 'your-turn';
  }
  if (job.state === 'working' || job.status === 'busy') return 'working';
  return 'idle';
}
