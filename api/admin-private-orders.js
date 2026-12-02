// Admin API for PRIVATE orders (visible to members only, or only to manufacturers the admin selects).
// Protected by ADMIN_API_KEY. Drawings live in the private-drawings bucket and are only ever opened with short-lived links.
import crypto from 'crypto';

const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
const SKEY = () => process.env.SUPABASE_SERVICE_KEY;
function sb(path, opts = {}) {
  return fetch(`${SUPA}/rest/v1/${path}`, { ...opts, headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
}
function authorised(req) {
  const k = process.env.ADMIN_API_KEY; if (!k || k.length < 12) return false;
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got), b = Buffer.from(k);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const txt = (s, n) => { const v = String(s == null ? '' : s).trim().slice(0, n); return v || null; };
const CODE = /^PVT-[A-Z0-9]{4,12}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const safeName = n => String(n || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);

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
      const view = String((req.query && req.query.view) || 'list');
      if (view === 'meta') {
        const [b, m] = await Promise.all([
          sb('buyers?select=id,company_name,poc_phone,managed_by_admin&order=company_name.asc&limit=1000').then(r => r.json()),
          sb('manufacturers?select=*&order=company_name.asc&limit=1000').then(r => r.json())
        ]);
        if (!Array.isArray(b) || !Array.isArray(m)) return res.status(500).json({ error: 'Could not load buyers or manufacturers.' });
        return res.status(200).json({
          buyers: b.map(x => ({ id: x.id, name: x.company_name, mobile: x.poc_phone, managed: !!x.managed_by_admin })),
          manufacturers: m.map(x => ({ id: x.id, name: x.company_name, city: x.city || '', state: x.state || '', status: x.status || '' }))
        });
      }
      if (view === 'order') {
        const id = String(req.query.id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id' });
        const [o, a, bd] = await Promise.all([
          sb(`private_orders?id=eq.${id}&select=*`).then(r => r.json()),
          sb(`private_order_access?order_id=eq.${id}&select=manufacturer_id`).then(r => r.json()),
          sb(`private_order_bids?order_id=eq.${id}&select=*&order=created_at.desc`).then(r => r.json())
        ]);
        if (!Array.isArray(o) || !o.length) return res.status(404).json({ error: 'Order not found' });
        return res.status(200).json({ order: o[0], access: (a || []).map(x => x.manufacturer_id), bids: bd || [] });
      }
      // list
      const [o, a, bd, b] = await Promise.all([
        sb('private_orders?select=*&order=created_at.desc&limit=500').then(r => r.json()),
        sb('private_order_access?select=order_id&limit=10000').then(r => r.json()),
        sb('private_order_bids?select=order_id&limit=10000').then(r => r.json()),
        sb('buyers?select=id,company_name&limit=2000').then(r => r.json())
      ]);
      if (!Array.isArray(o)) return res.status(500).json({ error: 'Could not load. Has the phase 17 SQL been run?' });
      const bn = {}; (Array.isArray(b) ? b : []).forEach(x => bn[x.id] = x.company_name);
      const ac = {}, bc = {}; (a || []).forEach(x => ac[x.order_id] = (ac[x.order_id] || 0) + 1); (bd || []).forEach(x => bc[x.order_id] = (bc[x.order_id] || 0) + 1);
      return res.status(200).json({ rows: o.map(x => ({ ...x, buyer_name: bn[x.buyer_id] || '', invited: ac[x.id] || 0, interest: bc[x.id] || 0 })) });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};

    if (b.action === 'upload_url') {
      if (!CODE.test(String(b.code || ''))) return res.status(400).json({ error: 'Bad order code' });
      const path = `${b.code}/${Date.now().toString(36)}-${safeName(b.filename)}`;
      const r = await fetch(`${SUPA}/storage/v1/object/upload/sign/private-drawings/${path}`, { method: 'POST', headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.token && !d.url) return res.status(500).json({ error: 'Could not prepare the upload. Has the phase 17 SQL been run?' });
      let token = d.token; if (!token && d.url) { try { token = new URL(d.url, SUPA).searchParams.get('token'); } catch (e) {} }
      return res.status(200).json({ path, token });
    }

    if (b.action === 'file_url') {
      const path = String(b.path || '');
      if (!/^PVT-[A-Z0-9]{4,12}\/[A-Za-z0-9._-]+$/.test(path)) return res.status(400).json({ error: 'Bad file' });
      const r = await fetch(`${SUPA}/storage/v1/object/sign/private-drawings/${path}`, { method: 'POST', headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.signedURL) return res.status(404).json({ error: 'File not found' });
      return res.status(200).json({ url: `${SUPA}/storage/v1${d.signedURL}` });
    }

    if (b.action === 'create') {
      const code = String(b.code || ''); if (!CODE.test(code)) return res.status(400).json({ error: 'Bad order code' });
      const part = txt(b.part_name, 160); if (!part) return res.status(400).json({ error: 'Part name is required.' });
      const buyer = parseInt(b.buyer_id, 10); if (!buyer) return res.status(400).json({ error: 'Choose the buyer this order belongs to.' });
      const visibility = b.visibility === 'members' ? 'members' : 'selected';
      const mids = [...new Set((Array.isArray(b.manufacturer_ids) ? b.manufacturer_ids : []).map(x => parseInt(x, 10)).filter(Boolean))];
      if (visibility === 'selected' && !mids.length) return res.status(400).json({ error: 'Tick at least one manufacturer, or choose Members only.' });
      const files = (Array.isArray(b.files) ? b.files : []).slice(0, 20).filter(f => f && typeof f.path === 'string' && f.path.startsWith(code + '/'))
        .map(f => ({ path: f.path, name: String(f.name || '').slice(0, 120), size: Number(f.size) || 0, type: String(f.type || '').slice(0, 80) }));
      let dl = null; if (b.bid_deadline) { const d = new Date(b.bid_deadline); if (!isNaN(d)) dl = d.toISOString(); }
      const row = { order_code: code, buyer_id: buyer, part_name: part, industry: txt(b.industry, 120), annual_quantity: txt(b.annual_quantity, 80), monthly_quantity: txt(b.monthly_quantity, 80),
        material: txt(b.material, 200), process: txt(b.process, 200), details: txt(b.details, 3000), bid_deadline: dl, visibility, files };
      const r = await sb('private_orders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      const out = await r.json().catch(() => null);
      if (!r.ok) return res.status(500).json({ error: 'Could not save the order. ' + (out && out.message ? out.message : '') });
      const id = out[0].id;
      if (visibility === 'selected' && mids.length) await sb('private_order_access', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(mids.map(m => ({ order_id: id, manufacturer_id: m }))) });
      return res.status(200).json({ id, order_code: code });
    }

    if (b.action === 'set_access') {
      const id = String(b.order_id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id' });
      const visibility = b.visibility === 'members' ? 'members' : 'selected';
      const mids = [...new Set((Array.isArray(b.manufacturer_ids) ? b.manufacturer_ids : []).map(x => parseInt(x, 10)).filter(Boolean))];
      if (visibility === 'selected' && !mids.length) return res.status(400).json({ error: 'Tick at least one manufacturer, or choose Members only.' });
      await sb(`private_orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ visibility }) });
      await sb(`private_order_access?order_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      if (visibility === 'selected') await sb('private_order_access', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(mids.map(m => ({ order_id: id, manufacturer_id: m }))) });
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'set_status') {
      const id = String(b.order_id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id' });
      const status = ['open', 'closed', 'awarded'].includes(b.status) ? b.status : null; if (!status) return res.status(400).json({ error: 'Bad status' });
      await sb(`private_orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status }) });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
}
