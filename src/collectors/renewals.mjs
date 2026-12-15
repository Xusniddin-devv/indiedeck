import tls from 'node:tls';

const SHARED_HOSTS = /(\.workers\.dev|\.github\.io|\.vercel\.app|\.netlify\.app|\.onrender\.com|\.herokuapp\.com|\.pages\.dev)$/;

/** Registrable domain of a site URL (last two labels), or undefined for shared hosts we don't own. */
export function ownedDomain(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return undefined;
  }
  if (SHARED_HOSTS.test(host)) return undefined;
  return host.split('.').slice(-2).join('.');
}

export const daysUntil = (iso, now = Date.now()) => Math.floor((Date.parse(iso) - now) / 86400_000);

async function domainExpiry(domain) {
  const r = await fetch(`https://rdap.org/domain/${domain}`, {
    signal: AbortSignal.timeout(15000),
    redirect: 'follow',
    headers: { accept: 'application/rdap+json, application/json', 'user-agent': 'indiedeck/0.1 (+https://github.com/Xusniddin-devv/indiedeck)' },
  });
  if (!r.ok) throw new Error(`RDAP ${r.status}`);
  const j = await r.json();
  return j.events?.find((e) => e.eventAction === 'expiration')?.eventDate;
}

function certExpiry(host) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host, port: 443, servername: host, timeout: 10000 }, () => {
      const c = s.getPeerCertificate();
      s.end();
      c?.valid_to ? resolve(new Date(c.valid_to).toISOString()) : reject(new Error('no certificate'));
    });
    s.on('error', reject);
    s.on('timeout', () => (s.destroy(), reject(new Error('timeout'))));
  });
}

/** Domain registrations, SSL certificates and manual dates (Apple Developer membership and so on), soonest first. */
export default {
  name: 'renewals',
  intervalMs: 12 * 3600_000,
  async run({ config }) {
    const r = config.renewals ?? {};
    const domains = [...new Set([...(r.domains ?? []), ...(config.sites ?? []).map(ownedDomain).filter(Boolean)])];
    // Managed hosts (Cloudflare workers, GitHub Pages…) renew their own certificates: skip them.
    const hosts = [...new Set((config.sites ?? []).map((u) => new URL(u).hostname))].filter((h) => !SHARED_HOSTS.test(h));
    const out = [];
    await Promise.all([
      ...domains.map(async (d) => {
        try {
          out.push({ kind: 'domain', name: d, expires: await domainExpiry(d) });
        } catch (e) {
          out.push({ kind: 'domain', name: d, error: e.message });
        }
      }),
      ...hosts.map(async (h) => {
        try {
          out.push({ kind: 'ssl', name: h, expires: await certExpiry(h) });
        } catch (e) {
          out.push({ kind: 'ssl', name: h, error: e.message });
        }
      }),
    ]);
    for (const m of r.items ?? []) out.push({ kind: 'manual', name: m.name, expires: m.date ?? m.expires });
    for (const x of out) if (x.expires) x.daysLeft = daysUntil(x.expires);
    return out.sort((a, b) => (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9));
  },
};
