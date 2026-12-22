-- April 2026 had no source link. L'Orient-Le Jour reports the ministry tariff of 49,395 LL per kWh and a 20 L diesel can of 2,480,683 LL.
-- It stays a press copy (status press): never counted as official, never produces a complaint.
update public.tariff_months
   set source = 'https://today.lorientlejour.com/article/1505310/generator-rates-in-lebanon-have-jumped-63-in-two-months.html',
       diesel_can_20l = 2480683,
       fetched = '2026-12-22'
 where pack = 'lebanon-private-generator' and month = '2026-04' and city = 49395;
