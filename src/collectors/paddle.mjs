import { NeedsSetup } from './runner.mjs';
import { getSecret } from '../secrets.mjs';

const API = 'https://api.paddle.com';

/** Paddle amounts are strings in the currency's minor unit. */
export function summarize(transactions) {
  const byCurrency = {};
  const latest = [];
  for (const t of transactions) {
    const cur = t.currency_code ?? t.details?.totals?.currency_code ?? 'USD';
    const amount = Number(t.details?.totals?.grand_total ?? 0) / 100;
    byCurrency[cur] = (byCurrency[cur] ?? 0) + amount;
    latest.push({ id: t.id, at: t.billed_at ?? t.created_at, amount, currency: cur });
  }
  latest.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { revenueMtd: byCurrency.USD ?? 0, byCurrency, count: transactions.length, latest: latest.slice(0, 5) };
}

export default {
  name: 'paddle',
  intervalMs: 15 * 60_000,
  async run({ config, env }) {
    const key = getSecret('paddle', config, env);
    if (!key) throw new NeedsSetup('Paddle: create a read-only API key (Developer tools → Authentication, permission transaction.read) then run: npx indiedeck key paddle');
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    let url = `${API}/transactions?status=completed&created_at[GTE]=${encodeURIComponent(start.toISOString())}&per_page=200`;
    const all = [];
    for (let page = 0; url && page < 20; page++) {
      const r = await fetch(url, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`Paddle ${r.status}`);
      const j = await r.json();
      all.push(...(j.data ?? []));
      url = j.meta?.pagination?.has_more ? j.meta.pagination.next : null;
    }
    return summarize(all);
  },
};
