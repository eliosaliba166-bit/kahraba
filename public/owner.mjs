// Kahraba owner mode: pure logic for a generator owner. No DOM, no network, integer lira only.
// One subscriber per line: name or flat label, amps, previous reading (kWh), current reading (kWh).
import { check, fixedCharge, priceFor } from './engine.mjs';

export const MAX_LINES = 2000;
export const NOTICE_AMPS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
// Arabic-Indic digits are accepted and read as the same number; nothing else is converted.
const latin = (s) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

// Split one CSV line (comma, or tab when pasted from a spreadsheet). Quotes may hold commas; "" is a quote.
export function splitLine(line) {
  const delim = line.includes('\t') && !line.includes(',') ? '\t' : ',';
  const out = []; let cur = ''; let q = false; let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i += 2; continue; } q = false; i++; continue; }
      cur += c; i++;
    } else if (c === '"' && cur === '') { q = true; i++; }
    else if (c === delim) { out.push(cur); cur = ''; i++; }
    else { cur += c; i++; }
  }
  if (q) return { error: true };
  out.push(cur);
  return { fields: out.map((f) => f.trim()) };
}

const err = (line, code, message, params = {}) => ({ line, code, message, ...params });
const WHOLE = /^[0-9٠-٩]+$/;

// Parse the pasted table. Never guesses: a bad line gets an error and no number.
export function parseSubscribers(text) {
  const rows = []; const errors = [];
  const lines = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\n|\r/);
  if (lines.length > MAX_LINES) return { rows, errors: [err(0, 'too_many', `more than ${MAX_LINES} lines`)] };
  let seenData = false;
  lines.forEach((raw, idx) => {
    const n = idx + 1;
    if (raw.trim() === '') return;
    const s = splitLine(raw);
    if (s.error) { errors.push(err(n, 'quote', 'a quote is opened and never closed')); return; }
    const f = s.fields;
    // an optional header row: only the first non-empty line, and only if it holds no digit at all
    if (!seenData && f.length === 4 && !/[0-9٠-٩]/.test(raw)) { seenData = true; return; }
    seenData = true;
    if (f.length !== 4) { errors.push(err(n, 'fields', `needs 4 values (name, amps, previous, current) but has ${f.length}`, { count: f.length })); return; }
    const [name, ampsS, prevS, currS] = f;
    if (name === '') { errors.push(err(n, 'name', 'name or flat label is empty')); return; }
    for (const [key, v] of [['amps', ampsS], ['previous', prevS], ['current', currS]]) {
      if (!WHOLE.test(v)) { errors.push(err(n, 'whole', `${key} must be a whole number (0-9 digits only), got "${v}"`, { field: key, value: v })); return; }
    }
    const amps = Number(latin(ampsS)); const prev = Number(latin(prevS)); const curr = Number(latin(currS));
    if (!Number.isSafeInteger(prev) || !Number.isSafeInteger(curr)) { errors.push(err(n, 'whole', 'reading is too large', { field: 'previous', value: prevS })); return; }
    if (curr < prev) { errors.push(err(n, 'negative', `current reading ${curr} is lower than previous ${prev}`, { prev, curr })); return; }
    rows.push({ line: n, name, amps, prev, curr, kwh: curr - prev });
  });
  if (!rows.length && !errors.length) errors.push(err(0, 'empty', 'no subscriber lines'));
  return { rows, errors };
}

// The price rules: an unconfirmed (press) month is refused unless the owner types the price from his notice.
export function resolvePrice(pack, month, zone, priceOverride) {
  if (priceOverride !== undefined && priceOverride !== null) {
    if (!Number.isInteger(priceOverride) || priceOverride <= 0) return { ok: false, code: 'override', error: 'price on your notice must be a whole number of lira, above 0' };
    return { ok: true, price: priceOverride, status: 'notice', source: 'ministry notice held by the owner' };
  }
  const p = priceFor(pack, month, zone);
  if (p.error) return { ok: false, code: 'noprice', error: p.error };
  if (p.status !== 'official') return { ok: false, code: 'unconfirmed', error: `the ${zone} price for ${month} is an unconfirmed press copy; type the price printed on your ministry notice to continue` };
  return { ok: true, price: p.value, status: p.status, source: p.source };
}

// Bills for every subscriber. If anything is wrong, no total and no bills are produced (never a partial total).
export function computeBills(pack, { month, zone, text, priceOverride }) {
  const pr = resolvePrice(pack, month, zone, priceOverride);
  if (!pr.ok) return { ok: false, refused: pr.code, error: pr.error, errors: [] };
  const parsed = parseSubscribers(text);
  const errors = [...parsed.errors];
  const bills = [];
  for (const r of parsed.rows) {
    const c = check(pack, { month, zone, amps: r.amps, kwh: r.kwh, ...(pr.status === 'notice' ? { priceOverride: pr.price } : {}) });
    if (!c.ok) { errors.push(err(r.line, 'amps', c.error)); continue; }
    bills.push({ line: r.line, name: r.name, amps: r.amps, prev: r.prev, curr: r.curr, kwh: r.kwh, fixed: c.fixed, pricePerKwh: c.pricePerKwh, energy: c.energy, total: c.lawful });
  }
  errors.sort((a, b) => a.line - b.line);
  if (errors.length) return { ok: false, refused: 'lines', error: `${errors.length} line(s) need fixing`, errors };
  const sum = (k) => bills.reduce((a, b) => a + b[k], 0);
  return { ok: true, month, zone, priceStatus: pr.status, source: pr.source, pricePerKwh: pr.price, bills, totals: { subscribers: bills.length, kwh: sum('kwh'), fixed: sum('fixed'), energy: sum('energy'), total: sum('total') }, errors: [] };
}

// CSV cell: quoted when needed; a leading = + - @ is neutralised so a spreadsheet never runs a name as a formula.
export function csvCell(v) {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function billsToCsv(res) {
  if (!res || !res.ok) return '';
  const head = ['month', 'area', 'name', 'amps', 'previous_kwh', 'current_kwh', 'kwh', 'fixed_ll', 'price_per_kwh_ll', 'energy_ll', 'total_ll', 'price_status', 'price_source'];
  const lines = [head.join(',')];
  for (const b of res.bills) {
    lines.push([res.month, res.zone, b.name, b.amps, b.prev, b.curr, b.kwh, b.fixed, b.pricePerKwh, b.energy, b.total, res.priceStatus, res.source].map(csvCell).join(','));
  }
  const t = res.totals;
  lines.push([res.month, res.zone, 'TOTAL (' + t.subscribers + ' subscribers)', '', '', '', t.kwh, t.fixed, '', t.energy, t.total, res.priceStatus, res.source].map(csvCell).join(','));
  return lines.join('\r\n') + '\r\n';
}

// Data for the wall notice: month, ministry price, fixed charge by amps, source. Same refusal rule as the bills.
export function noticeData(pack, month, zone, priceOverride) {
  const pr = resolvePrice(pack, month, zone, priceOverride);
  if (!pr.ok) return { ok: false, refused: pr.code, error: pr.error };
  const fixed = NOTICE_AMPS.map((a) => ({ amps: a, fixed: fixedCharge(pack, a).value }));
  return { ok: true, month, zone, pricePerKwh: pr.price, priceStatus: pr.status, source: pr.source, fixed };
}

// Invented sample subscribers for the demo button. Not real people.
export const DEMO_TEXT = [
  'DEMO flat 1 (invented),5,1000,1060',
  'DEMO flat 2 (invented),10,2500,2640',
  'DEMO flat 3 (invented),15,300,300',
  'DEMO shop (invented),20,8000,8210',
].join('\n');
