import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, fixedCharge, priceFor } from './public/engine.mjs';

const pack = JSON.parse(readFileSync(new URL('./public/tariffs.json', import.meta.url), 'utf8'));

test('fixed charge matches the ministry table', () => {
  assert.equal(fixedCharge(pack, 5).value, 385000);
  assert.equal(fixedCharge(pack, 10).value, 685000);
  assert.equal(fixedCharge(pack, 15).value, 985000);
  assert.equal(fixedCharge(pack, 45).value, 2785000);
});

test('bad capacity is refused, not rounded', () => {
  for (const a of [0, 4, 7, 12, -5, 2.5, NaN]) assert.ok(fixedCharge(pack, a).error, String(a));
});

test('Jan 2026, 10 A, city, 100 kWh: 685000 + 100*28355 = 3520500', () => {
  const r = check(pack, { month: '2026-01', zone: 'city', amps: 10, kwh: 100 });
  assert.equal(r.lawful, 3520500);
  assert.equal(r.canClaimOvercharge, true);
});

test('Dec 2025, 15 A, village, 50 kWh: 985000 + 50*32972 = 2633600', () => {
  assert.equal(check(pack, { month: '2025-12', zone: 'village', amps: 15, kwh: 50 }).lawful, 2633600);
});

test('overcharge is the exact difference and the effective price is shown', () => {
  const r = check(pack, { month: '2026-01', zone: 'city', amps: 10, kwh: 100, charged: 4000000 });
  assert.equal(r.difference, 479500);
  assert.equal(r.verdict, 'over');
  assert.equal(r.effectivePricePerKwh, 40000);
});

test('undercharge and exact are reported as such', () => {
  assert.equal(check(pack, { month: '2026-01', zone: 'city', amps: 5, kwh: 0, charged: 385000 }).verdict, 'exact');
  assert.equal(check(pack, { month: '2026-01', zone: 'city', amps: 5, kwh: 0, charged: 300000 }).verdict, 'under');
});

test('press-only months compute but cannot claim a legal overcharge', () => {
  const r = check(pack, { month: '2026-08', zone: 'city', amps: 10, kwh: 100, charged: 9000000 });
  assert.equal(r.lawful, 685000 + 100 * 48241);
  assert.equal(r.canClaimOvercharge, false);
  assert.equal(r.tariffStatus, 'press');
});

test('November 2026: the city price is in the ministry table (official), the village price is still a press copy', () => {
  const city = check(pack, { month: '2026-11', zone: 'city', amps: 10, kwh: 100, charged: 9000000 });
  assert.equal(city.lawful, 685000 + 100 * 50382);
  assert.equal(city.canClaimOvercharge, true);
  const village = check(pack, { month: '2026-11', zone: 'village', amps: 10, kwh: 100, charged: 9000000 });
  assert.equal(village.lawful, 685000 + 100 * 55420);
  assert.equal(village.canClaimOvercharge, false);
});

test('months confirmed by the ministry table: Feb to Jun 2026 city prices', () => {
  const want = { '2026-02': 30244, '2026-03': 40580, '2026-04': 49395, '2026-05': 46289, '2026-06': 41973 };
  for (const [m, price] of Object.entries(want)) {
    const r = check(pack, { month: m, zone: 'city', amps: 5, kwh: 10 });
    assert.equal(r.pricePerKwh, price, m);
    assert.equal(r.tariffStatus, 'official', m);
    assert.ok(check(pack, { month: m, zone: 'village', amps: 5, kwh: 10 }).error, m + ' village is not recorded');
  }
});

test('unknown months and missing zone prices say so', () => {
  assert.ok(check(pack, { month: '2026-12', zone: 'city', amps: 5, kwh: 1 }).error);
  assert.ok(priceFor(pack, '2026-03', 'village').error);
  assert.ok(check(pack, { month: '2026-01', zone: 'moon', amps: 5, kwh: 1 }).error);
});

test('no fractions or negatives accepted', () => {
  assert.ok(check(pack, { month: '2026-01', zone: 'city', amps: 5, kwh: 1.5 }).error);
  assert.ok(check(pack, { month: '2026-01', zone: 'city', amps: 5, kwh: -1 }).error);
});

test('ledger rows: official rows point at a ministry file; every row has a month and a source', () => {
  for (const m of pack.months) {
    assert.match(m.month, /^\d{4}-\d{2}$/);
    assert.ok(m.source);
    if (m.status === 'official') assert.match(m.source, /^https:\/\/(www\.)?energyandwater\.gov\.lb\/(mediafiles\/prices\/|ar\/details\/|ar\/prices\?type=2$)/);
  }
});

test('September and October 2026 are official rows read from the ministry pages', () => {
  const sep = check(pack, { month: '2026-09', zone: 'city', amps: 10, kwh: 100, charged: 7000000 });
  assert.equal(sep.lawful, 685000 + 100 * 52840);
  assert.equal(sep.canClaimOvercharge, true);
  const oct = check(pack, { month: '2026-10', zone: 'village', amps: 5, kwh: 40 });
  assert.equal(oct.lawful, 385000 + 40 * 57884);
  assert.equal(oct.tariffStatus, 'official');
});

test('a price typed from the notice the customer holds is used, labelled, and can support a complaint', () => {
  const r = check(pack, { month: '2026-11', zone: 'city', amps: 10, kwh: 100, charged: 9000000, priceOverride: 50382 });
  assert.equal(r.lawful, 685000 + 100 * 50382);
  assert.equal(r.tariffStatus, 'notice');
  assert.equal(r.canClaimOvercharge, true);
  assert.equal(r.source, 'ministry notice held by the customer');
});

test('a bad notice price is refused', () => {
  for (const p of [0, -5, 1.5, NaN]) assert.ok(check(pack, { month: '2026-11', zone: 'city', amps: 10, kwh: 1, priceOverride: p }).error, String(p));
});

test('a notice price also works for a month or zone the ledger does not have', () => {
  assert.equal(check(pack, { month: '2026-03', zone: 'village', amps: 5, kwh: 10, priceOverride: 44000 }).lawful, 385000 + 10 * 44000);
});

test('dollars at the ministry stated rate of 89,700 LL per USD, rounded to cents', () => {
  const r = check(pack, { month: '2026-01', zone: 'city', amps: 10, kwh: 100, charged: 4000000 });
  assert.equal(r.usd.rate, 89700);
  assert.equal(r.usd.lawful, 39.25);       // 3,520,500 / 89,700
  assert.equal(r.usd.charged, 44.59);      // 4,000,000 / 89,700
  assert.equal(r.usd.difference, 5.35);    // 479,500 / 89,700
});

test('the usd rate row has a source for every notice it comes from', () => {
  assert.ok(pack.usdRate.sources.length >= 4);
  for (const s of pack.usdRate.sources) assert.match(s, /^https:\/\/(www\.)?energyandwater\.gov\.lb\//);
});
