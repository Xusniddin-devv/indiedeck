import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveStatus } from '../src/sessions/state.mjs';

const T = (min) => new Date(Date.UTC(2026, 11, 14, 12, min)).toISOString();
const NOW = Date.parse(T(50));
const ev = (kind, min) => ({ kind, time: T(min) });

test('SessionEnd → exited', () => {
  assert.equal(deriveStatus({ events: [ev('UserPromptSubmit', 0), ev('SessionEnd', 1)], now: NOW }).status, 'exited');
});

test('PermissionRequest last → permission since its time', () => {
  const r = deriveStatus({ events: [ev('UserPromptSubmit', 0), ev('PermissionRequest', 2)], now: NOW });
  assert.deepEqual(r, { status: 'permission', since: T(2) });
});

test('Notification after prompt with no Stop → permission', () => {
  const r = deriveStatus({ events: [ev('UserPromptSubmit', 0), ev('PostToolUse', 1), ev('Notification', 3)], now: NOW });
  assert.deepEqual(r, { status: 'permission', since: T(3) });
});

test('Stop after work → your-turn since stop', () => {
  const events = [ev('UserPromptSubmit', 0), ev('PostToolUse', 1), ev('Stop', 2)];
  assert.deepEqual(deriveStatus({ events, now: NOW }), { status: 'your-turn', since: T(2) });
});

test('your-turn becomes idle once seen', () => {
  const events = [ev('UserPromptSubmit', 0), ev('PostToolUse', 1), ev('Stop', 2)];
  assert.deepEqual(deriveStatus({ events, seenAt: T(3), now: NOW }), { status: 'idle', since: T(3) });
});

test('Notification after Stop (idle reminder) stays your-turn since stop', () => {
  const events = [ev('UserPromptSubmit', 0), ev('Stop', 2), ev('Notification', 4)];
  assert.deepEqual(deriveStatus({ events, now: NOW }), { status: 'your-turn', since: T(2) });
});

test('StopFailure counts as your-turn', () => {
  const events = [ev('UserPromptSubmit', 0), ev('StopFailure', 2)];
  assert.equal(deriveStatus({ events, now: NOW }).status, 'your-turn');
});

test('recent tool use → working', () => {
  const events = [ev('UserPromptSubmit', 40), ev('PostToolUse', 45)];
  assert.deepEqual(deriveStatus({ events, now: NOW }), { status: 'working', since: T(40) });
});

test('old tool use but registry busy → working', () => {
  const events = [ev('UserPromptSubmit', 0), ev('PostToolUse', 10)];
  assert.equal(deriveStatus({ events, registryStatus: 'busy', now: NOW }).status, 'working');
});

test('old tool use and registry idle → idle', () => {
  const events = [ev('UserPromptSubmit', 0), ev('PostToolUse', 10)];
  assert.equal(deriveStatus({ events, registryStatus: 'idle', now: NOW }).status, 'idle');
});

test('no events → by registry', () => {
  assert.equal(deriveStatus({ events: [], registryStatus: 'busy', now: NOW }).status, 'working');
  assert.equal(deriveStatus({ events: [], registryStatus: 'idle', now: NOW }).status, 'idle');
  assert.equal(deriveStatus({ events: [], now: NOW }).since, new Date(NOW).toISOString());
});

test('fresh SessionStart only → idle', () => {
  assert.equal(deriveStatus({ events: [ev('SessionStart', 49)], registryStatus: 'idle', now: NOW }).status, 'idle');
});

test('new prompt after Stop → working again', () => {
  const events = [ev('UserPromptSubmit', 40), ev('Stop', 42), ev('UserPromptSubmit', 48)];
  assert.equal(deriveStatus({ events, now: NOW }).status, 'working');
});

test('seen in the same second as Stop (ms vs s precision) clears your-turn', () => {
  const events = [{ kind: 'UserPromptSubmit', time: '2026-12-14T12:00:00Z' }, { kind: 'Stop', time: '2026-12-14T12:00:35Z' }];
  assert.equal(deriveStatus({ events, seenAt: '2026-12-14T12:00:35.123Z', now: Date.parse('2026-12-14T12:05:00Z') }).status, 'idle');
});

test('no hook events: since comes from the registry, not now', () => {
  const since = T(10);
  assert.equal(deriveStatus({ events: [], registryStatus: 'busy', registrySince: since, now: NOW }).since, since);
});
