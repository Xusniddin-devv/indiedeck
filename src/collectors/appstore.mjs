import crypto from 'node:crypto';
import fs from 'node:fs';
import { NeedsSetup } from './runner.mjs';

const API = 'https://api.appstoreconnect.apple.com';
export const SETUP = 'Add "appStore": { "keyId", "issuerId", "p8Path", "apps": [{ "name", "bundleId" }] } to ~/.config/indiedeck/config.json (App Store Connect API key with Developer access)';

/** ES256 JWT for the App Store Connect API (20 min max; we use 15). */
export function ascToken({ keyId, issuerId, p8 }, now = Math.floor(Date.now() / 1000)) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'ES256', kid: keyId, typ: 'JWT' });
  const body = b64({ iss: issuerId, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: p8, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}

/** Newest iOS version from /v1/apps/{id}/appStoreVersions. */
export function latestVersion(json) {
  const v = [...(json.data ?? [])].sort((a, b) => (a.attributes.createdDate < b.attributes.createdDate ? 1 : -1))[0];
  if (!v) return undefined;
  return { version: v.attributes.versionString, state: v.attributes.appStoreState ?? v.attributes.appVersionState, createdDate: v.attributes.createdDate };
}

async function get(path, token) {
  const r = await fetch(API + path, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`App Store Connect ${r.status}`);
  return r.json();
}

export default {
  name: 'appstore',
  intervalMs: 15 * 60_000,
  async run({ config }) {
    const k = config.appStore;
    if (!k?.keyId) throw new NeedsSetup(SETUP);
    const out = [];
    {
      const p8 = fs.readFileSync(k.p8Path, 'utf8');
      const token = ascToken({ keyId: k.keyId, issuerId: k.issuerId, p8 });
      for (const app of k.apps ?? []) {
        try {
          let appId = app.appId;
          if (!appId && app.bundleId) {
            const found = await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(app.bundleId)}&fields[apps]=bundleId`, token);
            appId = found.data?.[0]?.id;
          }
          if (!appId) {
            out.push({ name: app.name, error: 'app not found' });
            continue;
          }
          const v = latestVersion(
            await get(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=5&fields[appStoreVersions]=versionString,appStoreState,appVersionState,createdDate`, token),
          );
          out.push({ name: app.name, appId, ...(v ?? { error: 'no versions' }) });
        } catch (e) {
          out.push({ name: app.name, error: e.message });
        }
      }
    }
    return out;
  },
};
