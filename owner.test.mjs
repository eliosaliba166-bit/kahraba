import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSubscribers, computeBills, billsToCsv, csvCell, noticeData, splitLine, DEMO_TEXT, NOTICE_AMPS } from './public/owner.mjs';

const pack = JSON.parse(readFileSync(new URL('./public/tariffs.json', import.meta.url), 'utf8'));
const base = { month: '2026-01', zone: 'city' };
// January 2026 city price 28,355 LL/kWh (official)
const TEXT = 'Flat 1,5,1000,1060\nFlat 2,10,2500,2640\nFlat 3,15,300,300\nShop,20,8000,8210';

test('hand-computed bills: fixed + kWh x 28,355', () => {
  const r = computeBills(pack, { ...base, text: TEXT });
  assert.equal(r.ok, true);
  assert.deepEqual(r.bills.map((b) => b.kwh), [60, 140, 0, 210]);
  assert.deepEqual(r.bills.map((b) => b.total), [2086300, 4654700, 985000, 7239550]);
  assert.equal(r.bills[0].fixed, 385000);
  assert.equal(r.bills[0].energy, 60 * 28355);
  assert.equal(r.priceStatus, 'official');
});

test('totals add up and match fixed + energy', () => {
  const r = computeBills(pack, { ...base, text: TEXT });
  assert.deepEqual(r.totals, { subscribers: 4, kwh: 410, fixed: 3340000, energy: 11625550, total: 14965550 });
  assert.equal(r.totals.fixed + r.totals.energy, r.totals.total);
});

test('bad lines are rejected with the line number, and no total is produced', () => {
  const cases = [
    ['Ali,10,500,400', 'negative'],
    ['Ali,10,500.5,600', 'whole'],
    ['Ali,10,5e2,600', 'whole'],
    ['Ali,10,-5,600', 'whole'],
    ['Ali,10,500', 'fields'],
    ['Ali,10,500,600,7', 'fields'],
    [',10,500,600', 'name'],
    ['Ali,10,,600', 'whole'],
    ['Ali,7,500,600', 'amps'],
    ['Ali,0,500,600', 'amps'],
    ['"Ali,10,500,600', 'quote'],
  ];
  for (const [line, code] of cases) {
    const r = computeBills(pack, { ...base, text: 'Good,5,0,10\n' + line });
    assert.equal(r.ok, false, line);
    assert.equal(r.errors.length, 1, line);
    assert.equal(r.errors[0].line, 2, line);
    assert.equal(r.errors[0].code, code, line);
    assert.equal(r.totals, undefined);
  }
});

test('every bad line is reported, not just the first', () => {
  const r = computeBills(pack, { ...base, text: 'A,10,5,1\nB,10,1,2\nC,7,1,2' });
  assert.deepEqual(r.errors.map((e) => e.line), [1, 3]);
});

test('empty input is an error, blank lines and a header row are skipped', () => {
  assert.equal(computeBills(pack, { ...base, text: '  \n' }).ok, false);
  const p = parseSubscribers('name,amps,previous,current\n\nFlat,5,0,1\n');
  assert.equal(p.errors.length, 0);
  assert.equal(p.rows[0].line, 3);
  assert.equal(p.rows[0].kwh, 1);
});

test('quoted names with commas and quotes, tab-separated paste, CRLF', () => {
  assert.deepEqual(splitLine('"Smith, A ""Abu""",10,1,2').fields, ['Smith, A "Abu"', '10', '1', '2']);
  const p = parseSubscribers('Flat\t5\t10\t20\r\nB,10,0,5');
  assert.deepEqual(p.rows.map((r) => [r.name, r.kwh]), [['Flat', 10], ['B', 5]]);
});

test('Arabic-Indic digits are accepted but never required', () => {
  const a = computeBills(pack, { ...base, text: 'شقة ١,١٠,١٠٠,٢٤٠' });
  const b = computeBills(pack, { ...base, text: 'شقة ١,10,100,240' });
  assert.equal(a.ok, true);
  assert.equal(a.bills[0].total, 685000 + 140 * 28355);
  assert.equal(a.bills[0].total, b.bills[0].total);
  assert.equal(computeBills(pack, { ...base, text: 'Flat,10,100,240' }).ok, true);
});

test('press (unconfirmed) month is refused without the notice price', () => {
  const r = computeBills(pack, { month: '2026-08', zone: 'city', text: TEXT });
  assert.equal(r.ok, false);
  assert.equal(r.refused, 'unconfirmed');
  assert.equal(r.bills, undefined);
  // a village price that is a press copy inside an otherwise official month is refused too
  assert.equal(computeBills(pack, { month: '2026-11', zone: 'village', text: TEXT }).refused, 'unconfirmed');
  assert.equal(computeBills(pack, { month: '2026-11', zone: 'city', text: TEXT }).ok, true);
  assert.equal(noticeData(pack, '2026-08', 'city').ok, false);
});

test('press month with the owner notice price: used and labelled as notice', () => {
  const r = computeBills(pack, { month: '2026-08', zone: 'city', priceOverride: 50000, text: 'Flat,10,0,100' });
  assert.equal(r.ok, true);
  assert.equal(r.priceStatus, 'notice');
  assert.equal(r.bills[0].total, 685000 + 100 * 50000);
  assert.match(r.source, /notice/);
  assert.match(billsToCsv(r), /notice/);
  for (const bad of [0, -5, 12.5, NaN]) assert.equal(computeBills(pack, { month: '2026-08', zone: 'city', priceOverride: bad, text: TEXT }).ok, false, String(bad));
});

test('month not in the ledger is refused, not guessed', () => {
  assert.equal(computeBills(pack, { month: '2026-12', zone: 'city', text: TEXT }).ok, false);
  assert.equal(computeBills(pack, { month: '2026-07', zone: 'city', text: TEXT }).ok, false);
});

test('CSV escaping: commas, quotes, newlines, formula characters', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('a\nb'), '"a\nb"');
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('@x'), "'@x");
  assert.equal(csvCell(5), '5');
});

test('CSV has a header, one row per subscriber and a TOTAL row that matches', () => {
  const r = computeBills(pack, { ...base, text: '"Smith, A",10,0,100\nB,5,0,0' });
  const rows = billsToCsv(r).trim().split('\r\n');
  assert.equal(rows.length, 4);
  assert.match(rows[0], /^month,area,name,amps,previous_kwh,current_kwh,kwh,fixed_ll/);
  assert.match(rows[1], /^2026-01,city,"Smith, A",10,0,100,100,685000,28355,2835500,3520500,official,/);
  assert.match(rows[3], /TOTAL \(2 subscribers\)/);
  assert.ok(rows[3].includes(String(3520500 + 385000)));
  assert.equal(billsToCsv({ ok: false }), '');
});

test('wall notice data: price, fixed table 5 A to 50 A, source', () => {
  const n = noticeData(pack, '2026-01', 'city');
  assert.equal(n.ok, true);
  assert.equal(n.pricePerKwh, 28355);
  assert.equal(n.fixed.length, NOTICE_AMPS.length);
  assert.deepEqual(n.fixed.slice(0, 3), [{ amps: 5, fixed: 385000 }, { amps: 10, fixed: 685000 }, { amps: 15, fixed: 985000 }]);
  assert.equal(n.fixed.at(-1).fixed, 385000 + 9 * 300000);
  assert.match(n.source, /^https?:\/\//);
});

test('demo data computes, is labelled invented, and sums by hand', () => {
  assert.match(DEMO_TEXT, /invented/);
  const r = computeBills(pack, { ...base, text: DEMO_TEXT });
  assert.equal(r.ok, true);
  assert.equal(r.totals.total, 14965550);
  assert.ok(r.bills.every((b) => /invented/.test(b.name)));
});
