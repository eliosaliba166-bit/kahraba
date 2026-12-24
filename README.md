# Kahraba: check the paper before you pay the man

Demo video: https://youtu.be/qBFpKBLEL_M . Live: https://kahraba.amplify.app (production) and https://preview-5jnc--kahraba.amplify.app (preview). Built on AWS Amplify Gen 3 for the Amplify Your Ideas hackathon. Category: daily life enhancement.

Type what is on your private-generator bill in Lebanon. Kahraba prints a receipt of what it should say under the Energy Ministry tariff, stamps it OVER, CHECKS OUT or UNCONFIRMED, and cites the source of every number.

## The rule it checks
`bill = fixed charge by capacity + kWh on the meter x price per kWh for that month and area`

- Fixed charge: 385,000 LL for 5 A, 685,000 LL for 10 A, plus 300,000 LL for each extra 5 A.
- Price per kWh: set each month by the ministry; one price for cities and below 700 m, one for villages and above 700 m.
- Not allowed on top (ministry notice): VAT unless registered, maintenance or other fees, an extra fee for solar users.

Check by hand: January 2026, 10 A, city, 100 kWh -> 685,000 + 100 x 28,355 = 3,520,500 LL.

## What is real and what is not
- Official (`status: official`, source is an `energyandwater.gov.lb` file, page, or the ministry's generator-price table at `/ar/prices?type=2`): city prices for December 2025 to June 2026 and September to November 2026. February to June and November come from that table (its rows are loaded by the page's own script from `/ajax/pricesCtrl.php`); the table has no village column. Village prices are official for December 2025, January, September and October 2026.
- Press copies (`status: press`, or `villageStatus: press`): August 2026 and the November 2026 village price. They are shown as estimates with the UNCONFIRMED stamp. The app never calls a press-copy price an overcharge and never produces a complaint for one.
- July 2026 is not in the ministry table and is refused.
- A month not in the table is refused, not guessed. December 2026 is not published yet.
- No users yet. The author is the first one. There is no demo data in the tables.

## How it uses Amplify Gen 3
- Hosting with a preview and a production environment, each with its own Postgres backend.
- `tariff_months`: public, read-only ledger with a source URL per row (public Data API). The page reads prices from it and falls back to the bundled `public/tariffs.json` if the backend is unreachable or paused.
- `community_counts(pack)`: a Postgres function (security definer, schema-qualified, fixed search_path) that returns, per official month, only counts: how many different signed-in people saved a check, how many checks, how many were over the tariff, and a pooled percentage. A month is returned only when 5 or more different people reported it (k-anonymity); no user id and no single bill is ever returned. Press-copy months are never counted. Until 5 people report a month, the page shows an honest empty state.
- `saved_checks`: private notebook. Email sign-in (Better Auth) and row-level security: a signed-in person reads and changes only their own rows. Migration: `migrations/*_tariff_months_and_saved_checks.sql`.
- Agent Toolkit: the `aws-amplify` skill was installed with `aws agent-toolkit add-skill --skill-name aws-amplify` and used to build this (proof: `proof/agent-toolkit-add-skill.txt`).

## Architecture
```mermaid
flowchart LR
  P[Visitor browser<br/>static page + engine.mjs] -->|reads prices, public| D[(Amplify Gen 3 Postgres<br/>tariff_months, public read)]
  P -->|sign in, save checks| A[Better Auth]
  A --> S[(saved_checks<br/>row-level security: owner only)]
  P -->|community_counts RPC| C[security-definer function<br/>counts only, k = 5]
  C --> S
  P -.->|fallback if backend is down| T[bundled tariffs.json]
  M[Ministry notices<br/>files and pages] -->|each row cites its source| D
```
The bill maths runs in the browser (`public/engine.mjs`), so a paused free-tier backend cannot stop a check. The database holds the price ledger (public, read-only) and each signed-in person's private notebook.

## Sample bill
`public/sample-bill.png` is an invented example stamped SAMPLE (demo data): January 2026, 10 A, 100 kWh, asked 4,000,000 LL. The "Try the sample bill" button and the demo video use it. It is not a real person's bill and is not presented as one.

## Proof you can open
- `proof/`: real command output for the skill install and each deploy, and a live two-account privacy check.
- Engine tests: `node --test engine.test.mjs` (18 tests: hand-computed bills, rejected inputs, press months cannot claim an overcharge, notice price used and labelled, every ledger row has a source).
- Database rules: `db/rls.test.mjs` runs the actual migration in a real Postgres (PGlite) and checks 25 rules: user B cannot read, change or take over user A's rows; the ledger cannot be written; official rows must point at the ministry; and the community function hides a month until 5 different people reported it, never counts press months and never returns an identifier.
- Lighthouse (mobile, production): Performance 96, Accessibility 100, Best Practices 100, SEO 100, layout shift 0 (proof/lighthouse-summary.txt).
- Lighthouse 13.9.1 agentic-browsing category (preview site): 100, after `llms.txt` got links. The page also registers a WebMCP tool, `check_generator_bill`, where the browser supports it (not measured by Lighthouse in headless mode).
- Installable and offline-capable (blackouts, weak data): a web app manifest and a small service worker (`public/sw.js`, network first so a connected visitor always gets the newest tariff). `offline.test.mjs` drives headless Chrome over the DevTools protocol: it lets the worker save the page, switches the network off, reloads, and checks that the page loads and still prints the 3,520,500 LL receipt with the OVER stamp (output in `proof/offline-test.txt`, run against the preview site).
- Ledger vs the ministry, live: `node ministry-check.mjs` reads the ministry's generator-price table and compares every official city price in `tariffs.json` with it (exit 1 on a difference, and it prints any new month the ministry has published). Output on 23 December 2026 in `proof/ministry-check-2026-12-23.txt`: all 10 official months match; the table has no row for August 2026, which stays a press copy.
- Dollar view: every result also shows the bill in dollars at the 89,700 LL per USD rate that the ministry states in its own notices (rate and its four source links are in `tariffs.json`).
- Not run: the Amplify `db lint` security check (needs Docker or psql, which the author laptop does not have).

## Owner mode (for generator owners)
A second view, opened from the "For generator owners" button (or the link `#owner`): paste one subscriber per line (name or flat label, amps, previous kWh, current kWh) and get a bill per subscriber from the same `check()` engine, a total, a CSV download and a printable A4 wall notice in English and Arabic (month, ministry price, fixed charge by amps, source link). Logic is in `public/owner.mjs`, tests in `owner.test.mjs` (14 tests). Bad lines (negative or non-integer readings, wrong amps, wrong field count) are rejected with the line number, and no total is shown until every line is right. An unconfirmed press month is refused unless the owner types the price from his ministry notice (then it is labelled as notice). Everything runs in the browser; nothing pasted is sent or stored. The demo data is invented and labelled. It is a calculator, not legal advice.

## Run it
```
node serve.mjs                 # local preview at http://127.0.0.1:4173 (prices from the bundled file)
node --test engine.test.mjs owner.test.mjs
node smoke.mjs                 # checks the live site and backend from outside (23 checks)
node build.mjs                 # rebuild public/vendor/backend-client.js (needs the three @aws-amplifygen3 packages in node_modules)
bash deploy.sh                 # deploy to the preview environment (PROD=1 for production)
```

## Adding a country or a month
A tariff pack is data: fixed-charge rule, price per period, banned extras and a source URL for every row. Add the row to `public/tariffs.json` and a migration, then the tests check it has a source.

License: MIT (see LICENSE). Third-party code: THIRD_PARTY.md.
