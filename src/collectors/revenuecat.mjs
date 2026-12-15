import { NeedsSetup } from './runner.mjs';
import { getSecret } from '../secrets.mjs';

const API = 'https://api.revenuecat.com/v2';

/** Overview metrics response → flat numbers. */
export function parseOverview(json) {
  const by = Object.fromEntries((json.metrics ?? []).map((m) => [m.id, m.value]));
  return {
    mrr: by.mrr ?? 0,
    activeSubs: by.active_subscriptions ?? 0,
    activeTrials: by.active_trials ?? 0,
    revenue28d: by.revenue ?? 0,
    newCustomers28d: by.new_customers ?? 0,
    activeUsers28d: by.active_users ?? 0,
  };
}

/** Revenue chart (aggregate=total) → month-to-date gross revenue. */
export function parseRevenueTotal(json) {
  const v = json?.summary?.total?.Revenue;
  return typeof v === 'number' ? v : undefined;
}

export function monthStart(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function today(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function get(url, key) {
  const r = await fetch(url, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`RevenueCat ${r.status}`);
  return r.json();
}

export default {
  name: 'revenuecat',
  intervalMs: 15 * 60_000,
  async run({ config, env }) {
    const projects = config.revenuecat ?? [];
    if (!projects.length) throw new NeedsSetup('Add your RevenueCat projects to ~/.config/indiedeck/config.json: "revenuecat": [{ "projectId": "…", "app": "My App" }]');
    const out = [];
    const missing = [];
    for (const p of projects) {
      const key = getSecret(`revenuecat:${p.projectId}`, config, env) ?? getSecret('revenuecat', config, env);
      if (!key) {
        missing.push(p.app);
        continue;
      }
      const ov = parseOverview(await get(`${API}/projects/${p.projectId}/metrics/overview?currency=USD`, key));
      let revenueMtd;
      let mtdIsApprox = false;
      try {
        revenueMtd = parseRevenueTotal(
          await get(`${API}/projects/${p.projectId}/charts/revenue?start_date=${monthStart()}&end_date=${today()}&currency=USD&aggregate=total`, key),
        );
      } catch {
        /* chart not available for this key */
      }
      if (revenueMtd === undefined) {
        revenueMtd = ov.revenue28d;
        mtdIsApprox = true;
      }
      out.push({ app: p.app, projectId: p.projectId, ...ov, revenueMtd, mtdIsApprox });
    }
    if (!out.length)
      throw new NeedsSetup(`RevenueCat: add a read-only v2 secret key per project: npx indiedeck key revenuecat:<projectId>  (missing: ${missing.join(', ')})`);
    return out;
  },
};
