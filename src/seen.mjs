import fs from 'node:fs';
import path from 'node:path';

/** When the user last looked at each session (key -> ISO time), kept in a small JSON file. */
export class Seen {
  constructor(file) {
    this.file = file;
    try {
      this.map = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      this.map = {};
    }
  }

  get(key) {
    return this.map[key];
  }

  set(key, iso = new Date().toISOString()) {
    this.map[key] = iso;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.map));
    } catch {
      /* read-only home: keep in memory */
    }
  }
}
