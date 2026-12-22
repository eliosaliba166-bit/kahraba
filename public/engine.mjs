// Kahraba engine: integer lira maths only. A bill is fixed(capacity) + kWh x price(month, zone).
export function fixedCharge(pack, amps) {
  const r = pack.capacityRule;
  if (!Number.isInteger(amps) || amps < r.stepAmps || amps % r.stepAmps !== 0) {
    return { error: `capacity must be a multiple of ${r.stepAmps} A, at least ${r.stepAmps} A` };
  }
  return { value: r.fixedFor5A + r.addPerExtraStep * (amps / r.stepAmps - 1) };
}

export function findMonth(pack, month) {
  return pack.months.find((m) => m.month === month) || null;
}

// Price per kWh in lira for a zone, or an error that says why we cannot answer.
export function priceFor(pack, month, zone) {
  const m = findMonth(pack, month);
  if (!m) return { error: `no published tariff for ${month} in this pack` };
  if (zone !== 'city' && zone !== 'village') return { error: 'zone must be city or village' };
  const p = m[zone];
  if (!Number.isInteger(p)) return { error: `${zone} price for ${month} not recorded yet` };
  // a month can have an official city price and a village price that is still a press copy
  if (zone === 'village' && m.villageStatus) return { value: p, status: m.villageStatus, source: m.villageSource || m.source };
  return { value: p, status: m.status, source: m.source };
}

export function check(pack, input) {
  const { month, zone, amps, kwh, charged, priceOverride } = input;
  if (!Number.isInteger(kwh) || kwh < 0) return { ok: false, error: 'kWh must be a whole number, 0 or more' };
  if (charged !== undefined && (!Number.isInteger(charged) || charged < 0)) {
    return { ok: false, error: 'charged amount must be a whole number of lira' };
  }
  const fx = fixedCharge(pack, amps);
  if (fx.error) return { ok: false, error: fx.error };
  let pr;
  if (priceOverride !== undefined) {
    // the customer holds the ministry notice for this month and types its price: used as given, labelled as theirs
    if (!Number.isInteger(priceOverride) || priceOverride <= 0) return { ok: false, error: 'price on your notice must be a whole number of lira, above 0' };
    pr = { value: priceOverride, status: 'notice', source: 'ministry notice held by the customer' };
  } else {
    pr = priceFor(pack, month, zone);
    if (pr.error) return { ok: false, error: pr.error };
  }
  const energy = kwh * pr.value;
  const lawful = fx.value + energy;
  const out = { ok: true, month, zone, amps, kwh, fixed: fx.value, pricePerKwh: pr.value, energy, lawful, tariffStatus: pr.status, source: pr.source };
  if (charged !== undefined) {
    out.charged = charged;
    out.difference = charged - lawful;
    out.verdict = charged > lawful ? 'over' : charged < lawful ? 'under' : 'exact';
    out.effectivePricePerKwh = kwh > 0 ? Math.round(charged / kwh) : null;
  }
  // dollars at the rate the ministry itself states in its notices; for understanding only, the law is in lira
  if (pack.usdRate && Number.isInteger(pack.usdRate.value) && pack.usdRate.value > 0) {
    const r = pack.usdRate.value; const usd = (ll) => Math.round((ll / r) * 100) / 100;
    out.usd = { rate: r, lawful: usd(lawful) };
    if (charged !== undefined) { out.usd.charged = usd(charged); out.usd.difference = Math.round((charged - lawful) / r * 100) / 100; }
  }
  // an overcharge is a legal claim only when the tariff row comes from the ministry document itself
  out.canClaimOvercharge = pr.status === 'official' || pr.status === 'notice';
  return out;
}
