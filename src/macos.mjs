import { execFile, execFileSync } from 'node:child_process';

/** e.g. "ttys004", or undefined for processes without a terminal. */
export function ttyOfPid(pid) {
  try {
    const t = execFileSync('ps', ['-o', 'tty=', '-p', String(pid)], { encoding: 'utf8' }).trim();
    return t && t !== '??' ? t : undefined;
  } catch {
    return undefined;
  }
}

/** Bring the Terminal.app tab that owns this tty to the front. */
export function focusTerminalTab(tty) {
  const dev = tty.startsWith('/dev/') ? tty : `/dev/${tty}`;
  const script = `
    tell application "Terminal"
      repeat with w in windows
        repeat with t in tabs of w
          if tty of t is "${dev}" then
            set selected of t to true
            set index of w to 1
            activate
            return "ok"
          end if
        end repeat
      end repeat
    end tell
    return "missing"`;
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], (err, out) => resolve(!err && out.trim() === 'ok'));
  });
}
