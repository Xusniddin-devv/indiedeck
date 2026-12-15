// Sites up or down.

export async function checkSite(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'indiedeck/1' } });
    return { url, ok: r.ok, code: r.status, ms: Date.now() - t0 };
  } catch (e) {
    return { url, ok: false, code: 0, ms: Date.now() - t0, error: String(e.cause?.code || e.name) };
  }
}

export const sites = {
  name: 'sites',
  intervalMs: 5 * 60_000,
  run: async ({ config }) => Promise.all((config.sites ?? []).map(checkSite)),
};
