-- September and October 2026 were read on the ministry's own site (https://www.energyandwater.gov.lb/ar/details/101205 and /101222),
-- so they become official rows. The first migration only allowed ministry .doc files as an official source: widen that rule to the ministry's own notice pages.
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
);

update public.tariff_months set status = 'official', source = 'https://www.energyandwater.gov.lb/ar/details/101205/sep-2026', diesel_can_20l = 2675217, fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-09' and city = 52840 and village = 58124;
update public.tariff_months set status = 'official', source = 'https://www.energyandwater.gov.lb/ar/details/101222/oct-2026', diesel_can_20l = 2662915, fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-10' and city = 52622 and village = 57884;
