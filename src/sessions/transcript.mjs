import fs from 'node:fs';

const TAIL_BYTES = 256 * 1024;
const MAX_LEN = 140;

/** Full text of the last assistant message (markdown kept), trimmed to `max` chars. */
export function lastAssistantText(file, max = 1500) {
  let text;
  try {
    const st = fs.statSync(file);
    const start = Math.max(0, st.size - TAIL_BYTES * 2);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    text = buf.toString('utf8');
  } catch {
    return undefined;
  }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"type":"assistant"')) continue;
    let d;
    try {
      d = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (d.isSidechain) continue;
    const parts = (d.message?.content ?? []).filter((c) => c.type === 'text' && c.text?.trim());
    if (!parts.length) continue;
    const t = parts.map((p) => p.text.trim()).join('\n\n');
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
  }
  return undefined;
}

/** Last non-empty line of the last assistant text message in a Claude transcript (.jsonl). */
export function lastAssistantLine(file) {
  let text;
  try {
    const st = fs.statSync(file);
    const start = Math.max(0, st.size - TAIL_BYTES);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    text = buf.toString('utf8');
  } catch {
    return undefined;
  }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.includes('"type":"assistant"')) continue;
    let d;
    try {
      d = JSON.parse(l);
    } catch {
      continue;
    }
    if (d.isSidechain) continue;
    const parts = (d.message?.content ?? []).filter((c) => c.type === 'text' && c.text?.trim());
    if (!parts.length) continue;
    const textLines = parts[parts.length - 1].text.split('\n').map((s) => s.trim()).filter(Boolean);
    const lastLine = textLines[textLines.length - 1]
      .replace(/[*_`#>]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return lastLine.length > MAX_LEN ? lastLine.slice(0, MAX_LEN - 1) + '…' : lastLine;
  }
  return undefined;
}
