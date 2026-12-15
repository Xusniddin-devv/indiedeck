import fs from 'node:fs';
import { EventEmitter } from 'node:events';

/**
 * Follows the hook event log (JSON lines). Reads only the last `maxBytes` on start,
 * survives the file being missing, truncated or rotated.
 */
export class EventTail extends EventEmitter {
  constructor(file, { maxBytes = 2 * 1024 * 1024, pollMs = 1000 } = {}) {
    super();
    this.file = file;
    this.maxBytes = maxBytes;
    this.pollMs = pollMs;
    this.pos = 0;
    this.ino = null;
    this.partial = '';
    this.timer = null;
    this.watcher = null;
    this.started = false;
  }

  start() {
    this.started = true;
    this.#open(true);
    this.timer = setInterval(() => this.#poll(), this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    this.started = false;
    clearInterval(this.timer);
    this.watcher?.close();
    this.watcher = null;
  }

  #open(fromTail) {
    let st;
    try {
      st = fs.statSync(this.file);
    } catch {
      this.ino = null;
      return;
    }
    this.ino = st.ino;
    this.partial = '';
    const start = fromTail ? Math.max(0, st.size - this.maxBytes) : 0;
    this.pos = start;
    this.#read(st.size, start > 0);
    try {
      this.watcher?.close();
      this.watcher = fs.watch(this.file, () => this.#poll());
      this.watcher.on('error', () => {});
    } catch {
      /* poll fallback */
    }
  }

  #poll() {
    if (!this.started) return;
    let st;
    try {
      st = fs.statSync(this.file);
    } catch {
      this.ino = null;
      return;
    }
    if (this.ino === null || st.ino !== this.ino || st.size < this.pos) {
      // new file, rotated, or truncated: read it whole (it is new content)
      this.ino = null;
      this.#open(false);
      return;
    }
    if (st.size > this.pos) this.#read(st.size, false);
  }

  #read(size, dropFirstLine) {
    if (size <= this.pos) return;
    let fd;
    try {
      fd = fs.openSync(this.file, 'r');
    } catch {
      this.ino = null;
      return;
    }
    try {
      const buf = Buffer.alloc(size - this.pos);
      fs.readSync(fd, buf, 0, buf.length, this.pos);
      this.pos = size;
      let text = this.partial + buf.toString('utf8');
      if (dropFirstLine) {
        const nl = text.indexOf('\n');
        text = nl >= 0 ? text.slice(nl + 1) : '';
      }
      const lines = text.split('\n');
      this.partial = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          this.emit('event', JSON.parse(line));
        } catch {
          /* skip bad line */
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  }
}
