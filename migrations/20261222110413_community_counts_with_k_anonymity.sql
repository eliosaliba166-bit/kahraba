-- Community counts: how many different signed-in people saved a check for an OFFICIAL month, and how many of those were over the tariff.
-- saved_checks stays owner-only (no `using (true)`). Only this definer function reads across users, and it:
--   * returns a month only when at least 5 different people reported it (k-anonymity, k = 5), so no row can be traced to one person;
--   * returns no user id, no amounts of any single bill, no amps or kWh, only counts and a pooled percentage;
--   * counts only months whose tariff row is official, and only checks that state what was charged;
--   * fixes search_path and schema-qualifies every name.
-- The fixed charge rule is the ministry's: 385,000 LL for 5 A plus 300,000 LL for each extra 5 A (the same rule as public/engine.mjs).
create function public.community_counts(p_pack text)
returns table (month text, reporters integer, checks integer, over_count integer, pooled_over_pct numeric)
language sql stable security definer set search_path = ''
as $$
  with priced as (
    select c.month, c.user_id,
           c.charged::numeric as charged,
           (385000 + 300000 * ((c.amps / 5) - 1))::numeric
             + c.kwh::numeric * (case when c.zone = 'city' then t.city else t.village end)::numeric as lawful
      from public.saved_checks c
      join public.tariff_months t on t.pack = c.pack and t.month = c.month
     where c.pack = p_pack
       and c.charged is not null
       and t.status = 'official'
       and (case when c.zone = 'city' then t.city else t.village end) is not null
  )
  select p.month,
         count(distinct p.user_id)::integer,
         count(*)::integer,
         (count(*) filter (where p.charged > p.lawful))::integer,
         round(100.0 * sum(p.charged - p.lawful) filter (where p.charged > p.lawful)
               / nullif(sum(p.lawful) filter (where p.charged > p.lawful), 0), 1)
    from priced p
   group by p.month
  having count(distinct p.user_id) >= 5
   order by p.month
$$;

revoke execute on function public.community_counts(text) from public;
grant execute on function public.community_counts(text) to anon, authenticated;
