// Receives anonymous visit events from /analytics.js and stores them. No IP address is stored.
const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
const EV = new Set(['pageview', 'leave', 'click', 'funnel']);
const t = (s, n) => { const v = String(s == null ? '' : s).slice(0, n); return v || null; };
const id = s => { const v = String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40); return v || null; };
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).end();
  const key = process.env.SUPABASE_SERVICE_KEY; if (!key) return res.status(204).end();
  try {
    let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
    const list = body && Array.isArray(body.events) ? body.events.slice(0, 20) : [];
    const country = t(req.headers['x-vercel-ip-country'], 8);
    let region = req.headers['x-vercel-ip-country-region']; region = t(region ? decodeURIComponent(region) : '', 60);
    const rows = list.filter(e => e && EV.has(e.ev)).map(e => ({
      vid: id(e.vid), sid: id(e.sid), ev: e.ev, page: t(e.page, 200), label: t(e.label, 80), ref: t(e.ref, 200),
      utm_source: t(e.utm_source, 60), utm_medium: t(e.utm_medium, 60), utm_campaign: t(e.utm_campaign, 80),
      device: ['mobile', 'tablet', 'desktop'].includes(e.device) ? e.device : null, browser: t(e.browser, 30),
      dur: Number.isFinite(+e.dur) ? Math.max(0, Math.min(7200, Math.round(+e.dur))) : null, country, region
    }));
    if (rows.length) await fetch(`${SUPA}/rest/v1/site_events`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(rows) });
  } catch (e) {}
  return res.status(204).end();
}
