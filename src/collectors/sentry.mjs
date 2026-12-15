import { NeedsSetup } from './runner.mjs';
import { getSecret } from '../secrets.mjs';

export function parseIssues(list) {
  return (list ?? []).map((i) => ({
    id: i.id,
    shortId: i.shortId,
    title: i.title,
    culprit: i.culprit,
    project: i.project?.slug,
    level: i.level,
    count: Number(i.count ?? 0),
    users: i.userCount ?? 0,
    firstSeen: i.firstSeen,
    lastSeen: i.lastSeen,
    link: i.permalink,
  }));
}

/** Unresolved Sentry issues seen in the last 24 h, newest first. */
export default {
  name: 'sentry',
  intervalMs: 10 * 60_000,
  async run({ config, env }) {
    const s = config.sentry;
    if (!s?.org) throw new NeedsSetup('Add "sentry": { "org": "…", "region": "https://us.sentry.io" } to ~/.config/indiedeck/config.json');
    const token = getSecret('sentry', config, env);
    if (!token) throw new NeedsSetup('Sentry: create a read-only auth token (event:read, project:read, org:read) then run: npx indiedeck key sentry');
    const url = `${s.region ?? 'https://sentry.io'}/api/0/organizations/${s.org}/issues/?query=${encodeURIComponent('is:unresolved')}&statsPeriod=24h&sort=date&limit=25`;
    const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Sentry ${r.status}`);
    return parseIssues(await r.json());
  },
};
