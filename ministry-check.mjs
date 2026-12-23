// Compares the ledger (public/tariffs.json) with the ministry's own generator-price table, live.
// The ministry page https://www.energyandwater.gov.lb/ar/prices?type=2 fills its table from POST /ajax/pricesCtrl.php.
// Prints: months whose official city price differs from the ministry table (exit 1), and months the table has that the ledger lacks (new month: add it).
// Month rule: a row dated the 25th or later belongs to that month; a row dated the 1st to the 7th belongs to the previous month.
import { readFileSync } from 'node:fs';
const pack = JSON.parse(readFileSync(new URL('./public/tariffs.json', import.meta.url), 'utf8'));
const ar = { 'كانون ثاني': 1, 'شباط': 2, 'آذار': 3, 'نيسان': 4, 'أيار': 5, 'حزيران': 6, 'تموز': 7, 'آب': 8, 'أيلول': 9, 'تشرين أول': 10, 'تشرين ثاني': 11, 'كانون أول': 12 };
const res = await fetch('https://www.energyandwater.gov.lb/ajax/pricesCtrl.php', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'action=RenderPrices&priceTypeId=2&page=0&fromDate=&toDate=' });
const html = JSON.parse((await res.text()).replace(/^﻿/, '')).html;
const rows = [...html.matchAll(/<tr><td>([^<]*)<\/td><td>[^<]*<\/td><td>([\d,]+)[^<]*<\/td><td>([\d,]+)[^<]*<\/td><td>([\d,]+)[^<]*<i[^>]*><\/i><\/td><td>([\d,]+)/g)].map((m) => {
  const [, label, , fixed10, diesel, city] = m;
  const d = label.match(/(\d{1,2}) (\S+(?: \S+)?) (\d{4})/);
  let day = +d[1], mo = ar[d[2]], yr = +d[3];
  if (day <= 7) { mo -= 1; if (mo === 0) { mo = 12; yr -= 1; } }
  return { month: `${yr}-${String(mo).padStart(2, '0')}`, city: +city.replace(/,/g, ''), diesel: +diesel.replace(/,/g, ''), fixed10: +fixed10.replace(/,/g, ''), label };
});
let bad = 0;
console.log(`ministry table: ${rows.length} rows on page 1`);
for (const r of rows) {
  const m = pack.months.find((x) => x.month === r.month);
  if (!m && r.month < pack.months[0].month) continue; // older than the ledger starts: not needed
  if (!m) { console.log(`NEW  ${r.month}  city ${r.city}  diesel can ${r.diesel}  (${r.label}) is not in the ledger: add it`); continue; }
  if (m.status === 'official' && m.city !== r.city) { console.log(`DIFF ${r.month}  ledger ${m.city}  ministry table ${r.city}`); bad++; }
  else if (m.city !== r.city) console.log(`note ${r.month}  press copy ${m.city}  ministry table ${r.city}: upgrade it`);
  else console.log(`ok   ${r.month}  ${r.city}`);
}
const have = new Set(rows.map((r) => r.month));
for (const m of pack.months) if (!have.has(m.month) && m.month >= rows[rows.length - 1].month) console.log(`note ${m.month} is in the ledger (${m.status}) but not in the ministry table`);
process.exitCode = bad ? 1 : 0;
