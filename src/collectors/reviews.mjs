import fs from 'node:fs';
import { ascToken, SETUP } from './appstore.mjs';
import { NeedsSetup } from './runner.mjs';

const API = 'https://api.appstoreconnect.apple.com';

export function parseReviews(app, json) {
  return (json.data ?? []).map((r) => ({
    app,
    id: r.id,
    rating: r.attributes.rating,
    title: r.attributes.title ?? '',
    body: (r.attributes.body ?? '').slice(0, 400),
    nickname: r.attributes.reviewerNickname,
    date: r.attributes.createdDate,
    territory: r.attributes.territory,
  }));
}

/** Newest App Store reviews across all apps (app ids come from the appstore collector's last result). */
export default {
  name: 'reviews',
  intervalMs: 30 * 60_000,
  async run({ config, latest }) {
    const k = config.appStore;
    if (!k?.keyId) throw new NeedsSetup(SETUP);
    const known = new Map((latest('appstore') ?? []).filter((a) => a.appId).map((a) => [a.name, a.appId]));
    const out = [];
    {
      const token = ascToken({ keyId: k.keyId, issuerId: k.issuerId, p8: fs.readFileSync(k.p8Path, 'utf8') });
      for (const app of k.apps ?? []) {
        const appId = app.appId ?? known.get(app.name);
        if (!appId) continue;
        const r = await fetch(`${API}/v1/apps/${appId}/customerReviews?sort=-createdDate&limit=10`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(`App Store Connect ${r.status}`);
        out.push(...parseReviews(app.name, await r.json()));
      }
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40);
  },
};
