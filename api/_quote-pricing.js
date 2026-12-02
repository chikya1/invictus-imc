// Instant Quote pricing, controlled from Admin (quote_settings table, one row).
const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
export async function quoteSettings() {
  try {
    const key = process.env.SUPABASE_SERVICE_KEY;
    const r = await fetch(`${SUPA}/rest/v1/quote_settings?id=eq.1&select=*`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    const rows = await r.json();
    if (!r.ok || !Array.isArray(rows) || !rows.length) return null;
    const s = rows[0];
    return { charge: !!s.charge_enabled, price: Number(s.price_inr) || 0, free: parseInt(s.free_quotes, 10) || 0, appFree: s.app_free !== false };
  } catch (e) { return null; }
}
// Price for this person's next quote. used = quotes they already had. isApp = request came from the Estima app.
export function priceFor(s, used, isApp) {
  if (!s.charge) return 0;
  if (isApp && s.appFree) return 0;
  if (used < s.free) return 0;
  return s.price;
}
