// Admin: summary of visitor analytics. Protected by ADMIN_API_KEY.
import crypto from 'crypto';
const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
const SKEY = () => process.env.SUPABASE_SERVICE_KEY;
function authorised(req) {
  const k = process.env.ADMIN_API_KEY; if (!k || k.length < 12) return false;
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got), b = Buffer.from(k);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const day = d => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
function source(e) {
  const u = (e.utm_source || '').toLowerCase(), r = (e.ref || '').toLowerCase();
  const x = u || r; if (!x) return 'Direct';
  if (/google/.test(x)) return u ? 'Google (' + (e.utm_medium || 'campaign') + ')' : 'Google search';
  if (/linkedin|lnkd/.test(x)) return 'LinkedIn'; if (/whatsapp|wa\.me/.test(x)) return 'WhatsApp';
  if (/instagram/.test(x)) return 'Instagram'; if (/facebook|fb\./.test(x)) return 'Facebook';
  if (/t\.co|twitter|x\.com/.test(x)) return 'X / Twitter'; if (/bing|duckduckgo|yahoo/.test(x)) return 'Other search';
  if (/mail|gmail|outlook/.test(x)) return 'Email'; return u ? u : r;
}
const top = (m, n = 10) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ k, v }));
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization'); res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!process.env.ADMIN_API_KEY) return res.status(500).json({ error: 'ADMIN_API_KEY is not set in Vercel yet.' });
  if (!authorised(req)) return res.status(401).json({ error: 'Wrong admin key.' });
  if (!SKEY()) return res.status(500).json({ error: 'Server not configured' });
  try {
    const days = Math.max(1, Math.min(90, parseInt(req.query && req.query.days, 10) || 30));
    const since = new Date(Date.now() - days * 86400e3).toISOString();
    const rows = [];
    for (let p = 0; p < 50; p++) {
      const r = await fetch(`${SUPA}/rest/v1/site_events?created_at=gte.${encodeURIComponent(since)}&select=created_at,vid,sid,ev,page,label,ref,utm_source,utm_medium,device,browser,dur,country,region&order=created_at.asc`, { headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, Range: `${p * 1000}-${p * 1000 + 999}` } });
      const part = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(part)) return res.status(500).json({ error: 'Could not load. Has the phase 20 SQL been run?' });
      rows.push(...part); if (part.length < 1000) break;
    }
    const vis = new Set(), ses = new Set(), pv = rows.filter(e => e.ev === 'pageview');
    const perDay = {}, pages = {}, pageDur = {}, srcS = {}, dev = {}, geo = {}, clicks = {}, br = {};
    const sessionFirst = {}, durs = [];
    const step = {}; // funnel label -> set of sessions
    rows.forEach(e => { if (e.vid) vis.add(e.vid); if (e.sid) ses.add(e.sid); });
    pv.forEach(e => {
      const d = day(e.created_at); (perDay[d] = perDay[d] || { v: new Set(), pv: 0 }).pv++; if (e.vid) perDay[d].v.add(e.vid);
      pages[e.page || '/'] = (pages[e.page || '/'] || 0) + 1;
      if (e.sid && !(e.sid in sessionFirst)) sessionFirst[e.sid] = e;
    });
    Object.values(sessionFirst).forEach(e => {
      const s = source(e); srcS[s] = (srcS[s] || 0) + 1; dev[e.device || 'unknown'] = (dev[e.device || 'unknown'] || 0) + 1;
      br[e.browser || 'Other'] = (br[e.browser || 'Other'] || 0) + 1;
      const g = [e.country, e.region].filter(Boolean).join(' / ') || 'Unknown'; geo[g] = (geo[g] || 0) + 1;
    });
    rows.forEach(e => {
      if (e.ev === 'leave' && e.dur != null) { durs.push(e.dur); const k = e.page || '/'; (pageDur[k] = pageDur[k] || []).push(e.dur); }
      if (e.ev === 'click') { const k = (e.label || '') + '  [' + (e.page || '/') + ']'; clicks[k] = (clicks[k] || 0) + 1; }
      if (e.ev === 'funnel' && e.sid) (step[e.label] = step[e.label] || new Set()).add(e.sid);
    });
    const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
    const series = []; for (let i = days - 1; i >= 0; i--) { const k = day(Date.now() - i * 86400e3); const o = perDay[k]; series.push({ day: k, visitors: o ? o.v.size : 0, views: o ? o.pv : 0 }); }
    const qSessions = new Set(pv.filter(e => e.page === '/quote-estimator').map(e => e.sid));
    const funnel = [['Opened the quote page', qSessions.size], ['Uploaded a design (step 2)', (step.quote_step_2 || new Set()).size], ['Saw options (step 3)', (step.quote_step_3 || new Set()).size],
      ['Chose a process', (step.quote_process_chosen || new Set()).size], ['Saw the quote (step 4)', (step.quote_step_4 || new Set()).size], ['Finalised', (step.quote_finalised || new Set()).size]].map(([k, v]) => ({ k, v }));
    return res.status(200).json({
      days, totals: { visitors: vis.size, sessions: ses.size, pageviews: pv.length, avg_seconds: avg(durs) },
      series, pages: top(pages, 12).map(x => ({ ...x, avg: avg(pageDur[x.k] || []) })), sources: top(srcS), devices: top(dev), browsers: top(br, 6), places: top(geo, 10), clicks: top(clicks, 15), funnel
    });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
}
