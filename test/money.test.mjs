import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { parseOverview, parseRevenueTotal, monthStart } from '../src/collectors/revenuecat.mjs';
import { summarize } from '../src/collectors/paddle.mjs';
import { ascToken, latestVersion } from '../src/collectors/appstore.mjs';

test('RevenueCat overview + revenue total', () => {
  const ov = parseOverview({
    metrics: [
      { id: 'active_trials', value: 2 },
      { id: 'active_subscriptions', value: 7 },
      { id: 'mrr', value: 41.5 },
      { id: 'revenue', value: 120 },
      { id: 'new_customers', value: 92 },
      { id: 'active_users', value: 96 },
    ],
  });
  assert.deepEqual(ov, { mrr: 41.5, activeSubs: 7, activeTrials: 2, revenue28d: 120, newCustomers28d: 92, activeUsers28d: 96 });
  assert.equal(parseRevenueTotal({ summary: { total: { Revenue: 33, Transactions: 4 } } }), 33);
  assert.equal(parseRevenueTotal({ summary: {} }), undefined);
  assert.equal(monthStart(new Date(2026, 11, 14)), '2026-12-01');
});

test('Paddle summarize: minor units, USD total, latest first', () => {
  const s = summarize([
    { id: 'txn_1', currency_code: 'USD', billed_at: '2026-12-02T10:00:00Z', details: { totals: { grand_total: '999' } } },
    { id: 'txn_2', currency_code: 'USD', billed_at: '2026-12-10T10:00:00Z', details: { totals: { grand_total: '2999' } } },
    { id: 'txn_3', currency_code: 'EUR', billed_at: '2026-12-05T10:00:00Z', details: { totals: { grand_total: '500' } } },
  ]);
  assert.equal(s.revenueMtd, 39.98);
  assert.equal(s.byCurrency.EUR, 5);
  assert.equal(s.count, 3);
  assert.equal(s.latest[0].id, 'txn_2');
});

test('ASC JWT verifies with the public key and has the right claims', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const p8 = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const t = ascToken({ keyId: 'ABC123DEFG', issuerId: 'iss-1', p8 }, 1_800_000_000);
  const [h, b, sig] = t.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'ES256', kid: 'ABC123DEFG', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(b, 'base64url'));
  assert.equal(claims.aud, 'appstoreconnect-v1');
  assert.equal(claims.exp - claims.iat, 900);
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});

test('latestVersion picks the newest', () => {
  const v = latestVersion({
    data: [
      { attributes: { versionString: '1.2', appStoreState: 'READY_FOR_SALE', createdDate: '2026-12-01T00:00:00Z' } },
      { attributes: { versionString: '1.3', appStoreState: 'WAITING_FOR_REVIEW', createdDate: '2026-12-09T00:00:00Z' } },
    ],
  });
  assert.deepEqual(v, { version: '1.3', state: 'WAITING_FOR_REVIEW', createdDate: '2026-12-09T00:00:00Z' });
});
