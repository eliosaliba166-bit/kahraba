# Kahraba: check the paper before you pay the man

Live: https://kahraba.amplify.app (production) and https://preview-5jnc--kahraba.amplify.app (preview). Built on AWS Amplify Gen 3 for the Amplify Your Ideas hackathon. Category: daily life enhancement.

Type what is on your private-generator bill in Lebanon. Kahraba prints a receipt of what it should say under the Energy Ministry tariff, stamps it OVER, CHECKS OUT or UNCONFIRMED, and cites the source of every number.

## The rule it checks
`bill = fixed charge by capacity + kWh on the meter x price per kWh for that month and area`

- Fixed charge: 385,000 LL for 5 A, 685,000 LL for 10 A, plus 300,000 LL for each extra 5 A.
- Price per kWh: set each month by the ministry; one price for cities and below 700 m, one for villages and above 700 m.
- Not allowed on top (ministry notice): VAT unless registered, maintenance or other fees, an extra fee for solar users.

Check by hand: January 2026, 10 A, city, 100 kWh -> 685,000 + 100 x 28,355 = 3,520,500 LL.

## What is real and what is not
- Official, read from the ministry's own files: December 2025 and January 2026 (`status: official`, source is an `energyandwater.gov.lb` file).
- Press copies of later ministry notices (`status: press`): shown as estimates with the UNCONFIRMED stamp. The app never calls a press-copy month an overcharge and never produces a complaint for one.
- A month not in the table is refused, not guessed. December 2026 is not published yet.
- No users yet. The author is the first one. There is no demo data in the tables.

## How it uses Amplify Gen 3
- Hosting with a preview and a production environment, each with its own Postgres backend.
- `tariff_months`: public, read-only ledger with a source URL per row (public Data API). The page reads prices from it and falls back to the bundled `public/tariffs.json` if the backend is unreachable or paused.
- `saved_checks`: private notebook. Email sign-in (Better Auth) and row-level security: a signed-in person reads and changes only their own rows. Migration: `migrations/*_tariff_months_and_saved_checks.sql`.
- Agent Toolkit: the `aws-amplify` skill was installed with `aws agent-toolkit add-skill --skill-name aws-amplify` and used to build this (proof: `proof/agent-toolkit-add-skill.txt`).

## Proof you can open
- `proof/`: real command output for the skill install and each deploy, and a live two-account privacy check.
- Engine tests: `node --test engine.test.mjs` (10 tests: hand-computed bills, rejected inputs, press months cannot claim an overcharge, every ledger row has a source).
- Database rules: `db/rls.test.mjs` runs the actual migration in a real Postgres (PGlite) and checks 18 rules, including that user B cannot read, change or take over user A's rows.
- Not run: the Amplify `db lint` security check (needs Docker or psql, which the author's laptop does not have).

## Run it
```
node serve.mjs                 # local preview at http://127.0.0.1:4173 (prices from the bundled file)
node --test engine.test.mjs
node build.mjs                 # rebuild public/vendor/backend-client.js (needs the three @aws-amplifygen3 packages in node_modules)
bash deploy.sh                 # deploy to the preview environment (PROD=1 for production)
```

## Adding a country or a month
A tariff pack is data: fixed-charge rule, price per period, banned extras and a source URL for every row. Add the row to `public/tariffs.json` and a migration, then the tests check it has a source.

License: MIT (see LICENSE). Third-party code: THIRD_PARTY.md.
