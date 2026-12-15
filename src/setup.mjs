import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOOK_EVENTS = ['UserPromptSubmit', 'PostToolUse', 'Notification', 'PermissionRequest', 'Stop', 'StopFailure', 'SessionEnd'];
const HOOKS_SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hooks');
const SCRIPTS = ['hook.sh', 'statusline.sh'];

const q = (p) => `'${p.replace(/'/g, `'\\''`)}'`;
const hookCommand = (configDir) => `bash ${q(path.join(configDir, 'hook.sh'))}`;
const statuslineCommand = (configDir) => `bash ${q(path.join(configDir, 'statusline.sh'))}`;
const isOurs = (cmd, configDir, file) => typeof cmd === 'string' && cmd.includes(path.join(configDir, file));

/** Pure: what settings.json should look like with indiedeck's hooks and statusline. */
export function planSetup(settings, { configDir }) {
  const s = structuredClone(settings ?? {});
  const changes = [];
  const hookCmd = hookCommand(configDir);
  const slCmd = statuslineCommand(configDir);
  s.hooks ??= {};
  const added = [];
  for (const e of HOOK_EVENTS) {
    const groups = (s.hooks[e] ??= []);
    if (groups.some((g) => (g.hooks ?? []).some((h) => isOurs(h.command, configDir, 'hook.sh')))) continue;
    groups.push({ hooks: [{ type: 'command', command: hookCmd }] });
    added.push(e);
  }
  if (added.length) changes.push(`add a hook for ${added.join(', ')} that logs the event to ${path.join(configDir, 'events.jsonl')}`);
  let chain;
  if (!isOurs(s.statusLine?.command, configDir, 'statusline.sh')) {
    chain = s.statusLine?.command;
    s.statusLine = { ...(s.statusLine ?? {}), type: 'command', command: slCmd };
    changes.push(chain ? `wrap your statusLine (${chain}) so indiedeck can read your usage limits. It still shows the same thing` : 'add a statusLine so indiedeck can read your usage limits');
  }
  return { settings: s, changes, chain };
}

/** Pure: settings.json with indiedeck's entries taken out again. `chain` = the statusLine command we wrapped. */
export function planUndo(settings, { configDir, chain }) {
  const s = structuredClone(settings ?? {});
  const changes = [];
  for (const [e, groups] of Object.entries(s.hooks ?? {})) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isOurs(h.command, configDir, 'hook.sh')) }))
      .filter((g) => g.hooks.length);
    if (kept.length !== groups.length || kept.some((g, i) => g.hooks.length !== groups[i].hooks?.length)) changes.push(`remove the ${e} hook`);
    if (kept.length) s.hooks[e] = kept;
    else delete s.hooks[e];
  }
  if (s.hooks && !Object.keys(s.hooks).length) delete s.hooks;
  if (isOurs(s.statusLine?.command, configDir, 'statusline.sh')) {
    if (chain) {
      s.statusLine = { ...s.statusLine, command: chain };
      changes.push(`put your statusLine back to: ${chain}`);
    } else {
      delete s.statusLine;
      changes.push('remove the statusLine indiedeck added');
    }
  }
  return { settings: s, changes };
}

const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);

function readSettings(file) {
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} is not valid JSON (${e.message}). Fix it first, nothing was changed.`);
  }
}

function installScripts(configDir) {
  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  let updated = false;
  for (const f of SCRIPTS) {
    const src = fs.readFileSync(path.join(HOOKS_SRC, f));
    const dst = path.join(configDir, f);
    if (fs.existsSync(dst) && fs.readFileSync(dst).equals(src)) continue;
    fs.writeFileSync(dst, src, { mode: 0o755 });
    updated = true;
  }
  return updated;
}

function backupAndWrite(file, before, after) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let backup;
  if (before) {
    backup = `${file}.indiedeck-backup-${stamp()}`;
    fs.copyFileSync(file, backup);
  }
  fs.writeFileSync(file, JSON.stringify(after, null, 2) + '\n');
  return backup;
}

/** Add (or with undo, remove) indiedeck's hooks and statusline in ~/.claude/settings.json, after asking. */
export async function runSetup({ home, configDir, file = path.join(home, '.claude', 'settings.json'), ask, undo = false, log = () => {} }) {
  const current = readSettings(file);
  const chainFile = path.join(configDir, 'statusline-chain');

  if (undo) {
    const chain = fs.existsSync(chainFile) ? fs.readFileSync(chainFile, 'utf8') : undefined;
    const plan = planUndo(current, { configDir, chain });
    if (!plan.changes.length) {
      log('indiedeck is not in your settings, nothing to undo.');
      return { changed: false };
    }
    if (!(await ask(`indiedeck will change ${file}:\n${plan.changes.map((c) => '  - ' + c).join('\n')}\nYour other settings stay as they are. A backup is saved first.\nContinue?`))) return { changed: false };
    const backup = backupAndWrite(file, current, plan.settings);
    return { changed: true, backup };
  }

  const plan = planSetup(current, { configDir });
  if (!plan.changes.length) {
    const updated = installScripts(configDir);
    log(updated ? 'Settings were already set up. Reinstalled the indiedeck scripts.' : 'Already set up, nothing to change.');
    return { changed: updated };
  }
  if (!(await ask(`indiedeck will change ${file}:\n${plan.changes.map((c) => '  - ' + c).join('\n')}\nA backup is saved first. Undo any time with: npx indiedeck setup --undo\nContinue?`))) return { changed: false };
  installScripts(configDir);
  if (plan.chain) fs.writeFileSync(chainFile, plan.chain);
  const backup = backupAndWrite(file, current, plan.settings);
  return { changed: true, backup };
}
