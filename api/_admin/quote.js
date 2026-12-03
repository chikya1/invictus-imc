// Admin: Instant Quote settings and dashboard numbers. Protected by ADMIN_API_KEY.
import crypto from 'crypto';
const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
const SKEY = () => process.env.SUPABASE_SERVICE_KEY;
const sb = (path, opts = {}) => fetch(`${SUPA}/rest/v1/${path}`, { ...opts, headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
function authorised(req) {
  const k = process.env.ADMIN_API_KEY; if (!k || k.length < 12) return false;
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got), b = Buffer.from(k);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const dayKey = d => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10); // India date

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!process.env.ADMIN_API_KEY) return res.status(500).json({ error: 'ADMIN_API_KEY is not set in Vercel yet.' });
  if (!authorised(req)) return res.status(401).json({ error: 'Wrong admin key.' });
  if (!SKEY()) return res.status(500).json({ error: 'Server not configured' });
  try {
    if (req.method === 'GET') {
      const sr = await sb('quote_settings?id=eq.1&select=*'); const srows = await sr.json().catch(() => null);
      if (!sr.ok || !Array.isArray(srows) || !srows.length) return res.status(500).json({ error: 'Could not load settings. Has the phase 18 SQL been run?' });
      const since = new Date(Date.now() - 90 * 86400e3).toISOString();
      const [q, p] = await Promise.all([
        sb(`quote_requests?created_at=gte.${encodeURIComponent(since)}&select=created_at,email,phone,selected_process&order=created_at.desc&limit=10000`).then(r => r.json()),
        sb(`payments?action=eq.quote_analysis&status=eq.paid&select=amount_paise,paid_at&order=paid_at.desc&limit=10000`).then(r => r.json())
      ]);
      const qs = Array.isArray(q) ? q : [], ps = Array.isArray(p) ? p : [];
      const now = Date.now(), today = dayKey(now);
      const within = (t, days) => now - new Date(t).getTime() < days * 86400e3;
      const people = new Set(qs.map(x => (x.email || x.phone || '').toLowerCase()).filter(Boolean));
      const perDay = {}; qs.forEach(x => { const k = dayKey(x.created_at); perDay[k] = (perDay[k] || 0) + 1; });
      const days = []; for (let i = 13; i >= 0; i--) { const k = dayKey(now - i * 86400e3); days.push({ day: k, quotes: perDay[k] || 0 }); }
      const rev = list => list.reduce((a, x) => a + (x.amount_paise || 0), 0) / 100;
      return res.status(200).json({
        settings: srows[0],
        stats: {
          today: qs.filter(x => dayKey(x.created_at) === today).length, last7: qs.filter(x => within(x.created_at, 7)).length, last30: qs.filter(x => within(x.created_at, 30)).length,
          total90: qs.length, people90: people.size, chosen90: qs.filter(x => x.selected_process).length,
          paid_count: ps.length, revenue_total: rev(ps), revenue_30: rev(ps.filter(x => x.paid_at && within(x.paid_at, 30))), days
        }
      });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};
    const price = Number(b.price_inr), free = parseInt(b.free_quotes, 10);
    if (!(price >= 0) || price > 100000) return res.status(400).json({ error: 'Price must be between 0 and 100000.' });
    if (!(free >= 0) || free > 1000) return res.status(400).json({ error: 'Free quotes must be between 0 and 1000.' });
    const row = { charge_enabled: !!b.charge_enabled, price_inr: price, free_quotes: free, app_free: !!b.app_free, updated_at: new Date().toISOString() };
    const r = await sb('quote_settings?id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
    if (!r.ok) return res.status(500).json({ error: 'Could not save.' });
    return res.status(200).json({ ok: true });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
}
