-- Kahraba: public tariff ledger and private saved checks. Written to the Amplify Gen 3 rules
-- (aws-amplify skill): tables in public, grants and RLS in the same migration, one policy per operation with an owner check,
-- (select auth.uid()), owner column is text and references auth."user", no USING (true) on private data, no SECURITY DEFINER.
-- tariff_months is public reference data (read-only for anon and signed-in users); its rows are seeded below with their source URLs.

create table public.tariff_months (
  pack           text    not null,
  month          text    not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  city           integer check (city > 0),
  village        integer check (village > 0),
  diesel_can_20l integer check (diesel_can_20l > 0),
  status         text    not null check (status in ('official','press')),
  source         text    not null check (length(source) > 0),
  fetched        date    not null,
  primary key (pack, month),
  check (status <> 'official' or source like 'https://energyandwater.gov.lb/mediafiles/prices/%')
);

create table public.saved_checks (
  id         bigint generated always as identity primary key,
  user_id    text    not null default auth.uid() references auth."user"(id) on delete cascade,
  pack       text    not null,
  month      text    not null,
  zone       text    not null check (zone in ('city','village')),
  amps       integer not null check (amps >= 5 and amps % 5 = 0),
  kwh        integer not null check (kwh >= 0),
  charged    integer check (charged >= 0),
  created_at timestamptz not null default now(),
  foreign key (pack, month) references public.tariff_months (pack, month)
);
create index saved_checks_user_idx on public.saved_checks (user_id);

alter table public.tariff_months enable row level security;
alter table public.saved_checks  enable row level security;

create policy tariff_read_anon on public.tariff_months for select to anon using (true);
create policy tariff_read_auth on public.tariff_months for select to authenticated using (true);

create policy checks_select on public.saved_checks for select to authenticated using ((select auth.uid()) = user_id);
create policy checks_insert on public.saved_checks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy checks_update on public.saved_checks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy checks_delete on public.saved_checks for delete to authenticated using ((select auth.uid()) = user_id);

grant select on public.tariff_months to anon, authenticated;
grant select, insert, update, delete on public.saved_checks to authenticated;

insert into public.tariff_months (pack, month, city, village, diesel_can_20l, status, source, fetched) values
  ('lebanon-private-generator', '2025-12', 29975, 32972, 1383753, 'official', 'https://energyandwater.gov.lb/mediafiles/prices/2-2025-12-31.doc', '2026-12-22'),
  ('lebanon-private-generator', '2026-01', 28355, 31190, 1292237, 'official', 'https://energyandwater.gov.lb/mediafiles/prices/2-2026-02-05.doc', '2026-12-22'),
  ('lebanon-private-generator', '2026-03', 40580, null, null, 'press', 'https://today.lorientlejour.com/article/1501519/generator-rates-rise-again-in-lebanon-on-march-bills.html', '2026-12-22'),
  ('lebanon-private-generator', '2026-04', 49395, null, null, 'press', 'needs a page URL', '2026-12-22'),
  ('lebanon-private-generator', '2026-06', 41973, null, null, 'press', 'https://today.lorientlejour.com/article/1539683/generator-tariffs-drop-by-nearly-10-in-lebanon.html', '2026-12-22'),
  ('lebanon-private-generator', '2026-08', 48241, null, null, 'press', 'https://www.annahar.com/lebanon/342933/', '2026-12-22'),
  ('lebanon-private-generator', '2026-09', 52840, 58124, null, 'press', 'https://www.lebanondebate.com/article/884109-', '2026-12-22'),
  ('lebanon-private-generator', '2026-10', 52622, 57884, null, 'press', 'https://www.elnashra.com/news/show/1806878/', '2026-12-22'),
  ('lebanon-private-generator', '2026-11', 50382, 55420, 2536417, 'press', 'https://www.tayyar.org/News/Lebanon/750889/_guid=750889', '2026-12-22');
