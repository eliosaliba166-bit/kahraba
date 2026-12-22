// Proves the migration's row-level security in a real Postgres (PGlite, Apache-2.0), with the platform's roles and auth.uid() stubbed.
// Run: copy this file to a scratch folder, `npm install @electric-sql/pglite`, set KAHRABA_DIR to aws/kahraba, `node rls.test.mjs`.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = process.env.KAHRABA_DIR || 'C:/Users/Admin/Desktop/MoneyMaker/next-competition/aws/kahraba';
const files = readdirSync(root + '/migrations').filter((f) => f.endsWith('.sql')).sort();
const sqls = files.map((f) => readFileSync(root + '/migrations/' + f, 'utf8'));
const pack = JSON.parse(readFileSync(root + '/public/tariffs.json', 'utf8'));
const A = 'user-a', B = 'user-b';

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth."user" (id text primary key);
  insert into auth."user" values ('${A}'), ('${B}');
  create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant select on auth."user" to authenticated;
`);
for (const s of sqls) await db.exec(s);
await db.exec('grant usage on all sequences in schema public to authenticated');

let passed = 0;
const ok = (name) => { passed++; console.log('ok', name); };
const as = async (role, uid, fn) => {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('test.uid', $1, false)", [uid ?? '']);
  try { return await fn(); } finally { await db.exec('reset role'); }
};
const denied = async (fn) => { try { await fn(); return false; } catch (e) { return /permission denied|row-level security|violates/.test(String(e.message)); } };
const count = async (role, uid, table) => (await as(role, uid, () => db.query(`select count(*)::int c from ${table}`))).rows[0].c;

assert.equal(await count('anon', '', 'tariff_months'), pack.months.length); ok('anon reads the whole seeded ledger');
assert.equal(await count('authenticated', A, 'tariff_months'), pack.months.length); ok('signed-in user reads the ledger');
const official = (await db.query("select count(*)::int c from tariff_months where status='official' and (source like 'https://energyandwater.gov.lb/%' or source like 'https://www.energyandwater.gov.lb/%')")).rows[0].c;
assert.equal(official, pack.months.filter((m) => m.status === 'official').length); ok('every official row points at the ministry site, and the database agrees with tariffs.json on which rows are official');
{ // every price, status and village status in the database equals the bundled tariffs.json
  const rows = (await db.query('select month, city, village, status, village_status from tariff_months order by month')).rows;
  const want = pack.months.map((m) => ({ month: m.month, city: m.city ?? null, village: m.village ?? null, status: m.status, village_status: m.villageStatus ?? null })).sort((x, y) => (x.month < y.month ? -1 : 1));
  assert.deepEqual(rows, want); ok('prices, statuses and village statuses in the database equal tariffs.json, month by month');
}
assert.ok(await as('authenticated', A, () => denied(() => db.query("insert into tariff_months values ('x','2026-12',1,1,null,'press','s','2026-12-22')")))); ok('signed-in user cannot write the ledger');
assert.ok(await as('anon', '', () => denied(() => db.query('update tariff_months set city=1')))); ok('anon cannot change the ledger');
assert.ok(await as('anon', '', () => denied(() => db.query('select * from saved_checks')))); ok('anon has no grant on private bills');
assert.ok(await as('authenticated', A, () => denied(() => db.query("insert into tariff_months values ('x','2026-12',1,1,null,'official','https://example.com','2026-12-22')")))); ok('official row with a non-ministry source is refused');

await as('authenticated', A, () => db.query("insert into saved_checks(pack,month,zone,amps,kwh,charged) values ($1,'2026-01','city',10,100,4000000)", [pack.pack]));
assert.equal(await count('authenticated', A, 'saved_checks'), 1); ok('A sees own row (user_id defaults to auth.uid())');
assert.equal(await count('authenticated', B, 'saved_checks'), 0); ok('B does not see As row');
assert.equal(await count('authenticated', '', 'saved_checks'), 0); ok('signed-in with no uid sees nothing');
assert.ok(await as('authenticated', B, () => denied(() => db.query("insert into saved_checks(user_id,pack,month,zone,amps,kwh) values ($1,$2,'2026-01','city',5,1)", [A, pack.pack])))); ok('B cannot insert a row as A');
let u = await as('authenticated', B, () => db.query('update saved_checks set kwh=0')); assert.equal(u.affectedRows, 0); ok('B update touches 0 rows');
let d = await as('authenticated', B, () => db.query('delete from saved_checks')); assert.equal(d.affectedRows, 0); ok('B delete touches 0 rows');
assert.ok(await as('authenticated', A, () => denied(() => db.query('update saved_checks set user_id=$1', [B])))); ok('A cannot hand a row to B');
assert.ok(await as('authenticated', A, () => denied(() => db.query("insert into saved_checks(pack,month,zone,amps,kwh) values ($1,'2026-01','city',7,1)", [pack.pack])))); ok('capacity check rejects 7 A');
assert.ok(await as('authenticated', A, () => denied(() => db.query("insert into saved_checks(pack,month,zone,amps,kwh) values ($1,'2030-01','city',5,1)", [pack.pack])))); ok('unknown month rejected by foreign key');
d = await as('authenticated', A, () => db.query('delete from saved_checks')); assert.equal(d.affectedRows, 1); ok('A can delete own row');
await db.exec("delete from auth.\"user\" where id='user-a'");
await as('authenticated', B, () => db.query("insert into saved_checks(pack,month,zone,amps,kwh) values ($1,'2026-01','city',5,1)", [pack.pack]));
await db.exec("delete from auth.\"user\" where id='user-b'");
assert.equal((await db.query('select count(*)::int c from saved_checks')).rows[0].c, 0); ok('deleting a user deletes their saved checks');


// community counts: k-anonymity (k = 5), official months only, no identifiers
const users = ['c1', 'c2', 'c3', 'c4', 'c5'];
for (const u of users) await db.query('insert into auth."user" values ($1)', [u]);
const addCheck = (u, month, charged) => as('authenticated', u, () => db.query("insert into saved_checks(pack,month,zone,amps,kwh,charged) values ($1,$2,'city',10,100,$3)", [pack.pack, month, charged]));
const counts = (role, uid) => as(role, uid, () => db.query('select * from community_counts($1)', [pack.pack]));
for (const u of users.slice(0, 4)) await addCheck(u, '2026-01', 4000000);
assert.equal((await counts('anon', '')).rows.length, 0); ok('4 reporters: the community month is hidden (k = 5)');
await addCheck('c5', '2026-01', 3520500);
const cc = (await counts('anon', '')).rows;
assert.equal(cc.length, 1); assert.equal(cc[0].reporters, 5); assert.equal(cc[0].checks, 5); assert.equal(cc[0].over_count, 4);
assert.equal(Number(cc[0].pooled_over_pct), 13.6); ok('5 reporters: month appears with counts 5/5/4 and pooled 13.6% over');
assert.deepEqual(Object.keys(cc[0]).sort(), ['checks', 'month', 'over_count', 'pooled_over_pct', 'reporters']); ok('the function returns no user id and no single-bill amounts');
for (const u of users) await addCheck(u, '2026-08', 9000000);
assert.ok(!(await counts('authenticated', 'c1')).rows.some((r) => r.month === '2026-08')); ok('a press month is never counted, even with 5 reporters');
assert.ok(await as('anon', '', () => denied(() => db.query('select * from saved_checks')))); ok('anon still cannot read saved_checks directly');
assert.equal((await counts('authenticated', 'c1')).rows.length, 1); ok('signed-in users see the same public counts');

console.log('RLS assertions passed:', passed);
