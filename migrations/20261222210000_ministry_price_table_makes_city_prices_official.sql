-- The ministry's own generator-price table (https://www.energyandwater.gov.lb/ar/prices?type=2, the page loads its rows from
-- /ajax/pricesCtrl.php) lists, for each monthly decision, the fixed charges (5 A 385,000 and 10 A 685,000), the price of a 20 L diesel can
-- and the city price per kWh. It confirms the city price of March, April, June and November 2026 (they were press copies) and adds
-- February and May 2026. It has no village column, so the village price of November stays a press copy: village_status says so.
-- Aug 2026 (48,241) is not in the ministry table and stays a press copy; July 2026 is not in it either and is not in the ledger.

alter table public.tariff_months add column village_status text check (village_status in ('official','press'));
alter table public.tariff_months add column village_source text;
alter table public.tariff_months add column source_note text;

do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.tariff_months'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%energyandwater%';
  if c is not null then
    execute format('alter table public.tariff_months drop constraint %I', c);
  end if;
end $$;

alter table public.tariff_months add constraint tariff_official_source check (
  status <> 'official'
  or source like 'https://energyandwater.gov.lb/mediafiles/prices/%'
  or source like 'https://www.energyandwater.gov.lb/ar/details/%'
  or source = 'https://www.energyandwater.gov.lb/ar/prices?type=2'
);

-- city prices confirmed by the ministry table (press link kept only for the village price that still depends on it)
update public.tariff_months set status = 'official', source = 'https://www.energyandwater.gov.lb/ar/prices?type=2', diesel_can_20l = 1982753,
       source_note = 'row dated Monday 30 March 2026 in the ministry table', fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-03' and city = 40580;
update public.tariff_months set status = 'official', source = 'https://www.energyandwater.gov.lb/ar/prices?type=2', diesel_can_20l = 2480683,
       source_note = 'row dated Thursday 30 April 2026 in the ministry table', fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-04' and city = 49395;
update public.tariff_months set status = 'official', source = 'https://www.energyandwater.gov.lb/ar/prices?type=2', diesel_can_20l = 2061450,
       source_note = 'row dated Tuesday 30 June 2026 in the ministry table', fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-06' and city = 41973;
update public.tariff_months set status = 'official', village_status = 'press', village_source = 'https://www.tayyar.org/News/Lebanon/750889/_guid=750889',
       source = 'https://www.energyandwater.gov.lb/ar/prices?type=2', diesel_can_20l = 2536417,
       source_note = 'row dated Thursday 26 November 2026 in the ministry table (it has no village price)', fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-11' and city = 50382 and village = 55420;

insert into public.tariff_months (pack, month, city, village, diesel_can_20l, status, source, source_note, fetched) values
  ('lebanon-private-generator', '2026-02', 30244, null, 1398957, 'official', 'https://www.energyandwater.gov.lb/ar/prices?type=2', 'row dated Monday 2 March 2026 in the ministry table', '2026-12-22'),
  ('lebanon-private-generator', '2026-05', 46289, null, 2305205, 'official', 'https://www.energyandwater.gov.lb/ar/prices?type=2', 'row dated Friday 29 May 2026 in the ministry table', '2026-12-22');
