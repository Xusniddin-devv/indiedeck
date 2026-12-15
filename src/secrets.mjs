import { execFileSync } from 'node:child_process';

const SERVICE = 'indiedeck';

const envName = (name) => 'INDIEDECK_' + name.toUpperCase().replace(/[^A-Z0-9]/g, '_');

/** Secret lookup: env INDIEDECK_<NAME>, then config.keys[name], then macOS Keychain (service "indiedeck"). */
export function getSecret(name, config = {}, env = process.env) {
  const v = env[envName(name)];
  if (v) return v;
  if (config.keys?.[name]) return config.keys[name];
  if (process.platform !== 'darwin') return null;
  try {
    return (
      execFileSync('security', ['find-generic-password', '-s', SERVICE, '-a', name, '-w'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 5000,
        env: { ...process.env, ...env },
      }).trim() || null
    );
  } catch {
    return null;
  }
}

/** Saves to the macOS Keychain via `security -i` on stdin (value never in the process list). */
export function setSecret(name, value) {
  const q = (s) => `"${String(s).replace(/["\\]/g, '\\$&')}"`;
  execFileSync('security', ['-i'], {
    input: `add-generic-password -U -s ${q(SERVICE)} -a ${q(name)} -w ${q(value)}\n`,
    stdio: ['pipe', 'ignore', 'ignore'],
    timeout: 10000,
  });
}

export { envName };
