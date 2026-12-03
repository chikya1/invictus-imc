// Private orders as seen by a logged-in, approved manufacturer. The buyer's identity is never returned.
import { verifyToken } from './_mfr-session.js';
const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
const SKEY = () => process.env.SUPABASE_SERVICE_KEY;
const sb = (path, opts = {}) => fetch(`${SUPA}/rest/v1/${path}`, { ...opts, headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
const UUID = /^[0-9a-f-]{36}$/i;
const txt = (s, n) => { const v = String(s == null ? '' : s).trim().slice(0, n); return v || null; };

async function canSee(mid, orderId) {
  const o = await sb(`private_orders?id=eq.${orderId}&select=*`).then(r => r.json()).catch(() => null);
  if (!Array.isArray(o) || !o.length) return null;
  const ord = o[0];
  if (ord.visibility === 'members') return ord;
  const a = await sb(`private_order_access?order_id=eq.${orderId}&manufacturer_id=eq.${mid}&select=order_id`).then(r => r.json()).catch(() => null);
  return Array.isArray(a) && a.length ? ord : null;
}

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!SKEY()) return res.status(500).json({ error: 'Server not configured' });
  const mid = verifyToken(req);
  if (!mid) return res.status(401).json({ error: 'Please log in again.' });
  try {
    const m = await sb(`manufacturers?id=eq.${mid}&select=id,status`).then(r => r.json()).catch(() => null);
    if (!Array.isArray(m) || !m.length || m[0].status !== 'approved') return res.status(403).json({ error: 'Your account is not approved yet.' });

    if (req.method === 'GET') {
      const [open, acc, mine] = await Promise.all([
        sb('private_orders?status=eq.open&visibility=eq.members&select=*&order=created_at.desc&limit=200').then(r => r.json()),
        sb(`private_order_access?manufacturer_id=eq.${mid}&select=order_id&limit=500`).then(r => r.json()),
        sb(`private_order_bids?manufacturer_id=eq.${mid}&select=*&limit=500`).then(r => r.json())
      ]);
      if (!Array.isArray(open) || !Array.isArray(acc) || !Array.isArray(mine)) return res.status(500).json({ error: 'Could not load.' });
      let sel = [];
      if (acc.length) {
        const ids = acc.map(x => x.order_id).filter(x => UUID.test(x)).join(',');
        if (ids) sel = await sb(`private_orders?id=in.(${ids})&status=eq.open&select=*&order=created_at.desc`).then(r => r.json()).catch(() => []);
      }
      const bidBy = {}; mine.forEach(b => bidBy[b.order_id] = { price: b.price, quantity: b.quantity, lead_days: b.lead_days, notes: b.notes });
      const seen = new Set(), rows = [];
      [...open, ...(Array.isArray(sel) ? sel : [])].forEach(o => {
        if (seen.has(o.id)) return; seen.add(o.id);
        rows.push({ id: o.id, order_code: o.order_code, part_name: o.part_name, industry: o.industry, annual_quantity: o.annual_quantity, monthly_quantity: o.monthly_quantity,
          material: o.material, process: o.process, details: o.details, bid_deadline: o.bid_deadline, created_at: o.created_at,
          files: (o.files || []).map((f, i) => ({ i, name: f.name || ('File ' + (i + 1)), size: f.size || 0 })), my_interest: bidBy[o.id] || null });
      });
      rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return res.status(200).json({ rows });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};
    const oid = String(b.order_id || ''); if (!UUID.test(oid)) return res.status(400).json({ error: 'Bad order' });
    const ord = await canSee(mid, oid);
    if (!ord) return res.status(403).json({ error: 'This order is not available to you.' });

    if (b.action === 'file_url') {
      const f = (ord.files || [])[parseInt(b.index, 10)]; if (!f || !f.path) return res.status(404).json({ error: 'File not found' });
      const r = await fetch(`${SUPA}/storage/v1/object/sign/private-drawings/${f.path}`, { method: 'POST', headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.signedURL) return res.status(404).json({ error: 'File not found' });
      return res.status(200).json({ url: `${SUPA}/storage/v1${d.signedURL}` });
    }

    if (b.action === 'interest') {
      if (ord.status !== 'open') return res.status(400).json({ error: 'This order is closed.' });
      if (ord.bid_deadline && new Date(ord.bid_deadline) < new Date()) return res.status(400).json({ error: 'The deadline for this order has passed.' });
      const price = txt(b.price, 60); if (!price) return res.status(400).json({ error: 'Please enter your price.' });
      let lead = parseInt(b.lead_days, 10); if (!(lead >= 0 && lead <= 3650)) lead = null;
      const row = { order_id: oid, manufacturer_id: mid, price, quantity: txt(b.quantity, 60), lead_days: lead, notes: txt(b.notes, 1000) };
      const r = await sb('private_order_bids?on_conflict=order_id,manufacturer_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
      if (!r.ok) return res.status(500).json({ error: 'Could not save your interest.' });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
}
