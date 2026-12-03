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

export const config = { maxDuration: 60 };
const OPEN_BASE = `${SUPA}/storage/v1/object/public/order-drawings/`;
const slugify = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function storageDelete(bucket, names) {
  if (!names.length) return;
  try { await fetch(`${SUPA}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: names }) }); } catch (e) {}
}
const isImgFile = f => /^image\//.test(f.type || '') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name || '');
function parseDeadline(v) { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); }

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
      const files = (Array.isArray(b.files) ? b.files : []).slice(0, 5).filter(f => f && typeof f.path === 'string' && f.path.startsWith(code + '/'))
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

    if (b.action === 'update') {
      const id = String(b.order_id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id' });
      const part = txt(b.part_name, 160); if (!part) return res.status(400).json({ error: 'Part name is required.' });
      const visibility = b.visibility === 'members' ? 'members' : 'selected';
      const mids = [...new Set((Array.isArray(b.manufacturer_ids) ? b.manufacturer_ids : []).map(x => parseInt(x, 10)).filter(Boolean))];
      if (visibility === 'selected' && !mids.length) return res.status(400).json({ error: 'Tick at least one manufacturer, or choose Private Order.' });
      const row = { part_name: part, industry: txt(b.industry, 120), annual_quantity: txt(b.annual_quantity, 80), monthly_quantity: txt(b.monthly_quantity, 80),
        material: txt(b.material, 200), process: txt(b.process, 200), details: txt(b.details, 3000), bid_deadline: parseDeadline(b.bid_deadline), visibility };
      const buyer = parseInt(b.buyer_id, 10); if (buyer) row.buyer_id = buyer;
      const r = await sb(`private_orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      if (!r.ok) return res.status(500).json({ error: 'Could not save the changes.' });
      await sb(`private_order_access?order_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      if (visibility === 'selected') await sb('private_order_access', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(mids.map(m => ({ order_id: id, manufacturer_id: m }))) });
      return res.status(200).json({ ok: true });
    }

    // Move an order between Open (public) and Private / Private Select. Files are copied across buckets.
    if (b.action === 'convert') {
      const id = String(b.order_id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id' });
      const to = ['open', 'members', 'selected'].includes(b.to) ? b.to : null; if (!to) return res.status(400).json({ error: 'Bad order type' });
      const mids = [...new Set((Array.isArray(b.manufacturer_ids) ? b.manufacturer_ids : []).map(x => parseInt(x, 10)).filter(Boolean))];
      if (to === 'selected' && !mids.length) return res.status(400).json({ error: 'Tick at least one manufacturer for a Private Select Order.' });

      if (b.from === 'open') {                      // OPEN -> PRIVATE
        if (to === 'open') return res.status(400).json({ error: 'Already an open order.' });
        const orows = await sb(`manufacturing_orders?id=eq.${id}&select=*`).then(r => r.json()).catch(() => null);
        if (!Array.isArray(orows) || !orows.length) return res.status(404).json({ error: 'Order not found' });
        const o = orows[0];
        const bids = await sb(`order_bids?order_id=eq.${id}&select=id&limit=1`).then(r => r.json()).catch(() => null);
        if (!Array.isArray(bids)) return res.status(500).json({ error: 'Could not check bids.' });
        if (bids.length) return res.status(400).json({ error: 'This order already has bids from manufacturers, so it cannot be made private. Stop accepting bids instead.' });
        const subs = await sb(`manufacturing_orders?parent_order_id=eq.${id}&select=id&limit=1`).then(r => r.json()).catch(() => null);
        if (Array.isArray(subs) && subs.length) return res.status(400).json({ error: 'This order has sub-orders, so it cannot be made private.' });
        const buyer = parseInt(o.buyer_id, 10) || parseInt(b.buyer_id, 10);
        if (!buyer) return res.status(400).json({ error: 'Choose the buyer this private order belongs to.', need_buyer: true });
        let list = Array.isArray(o.drawing_files) && o.drawing_files.length ? o.drawing_files : (o.drawing_url ? [{ url: o.drawing_url, name: String(o.drawing_url).split('/').pop(), type: '' }] : []);
        list = list.slice(0, 5);
        const code = 'PVT-' + Date.now().toString(36).toUpperCase().slice(-6);
        const moved = [], publicNames = [];
        try {
          for (let i = 0; i < list.length; i++) {
            const f = list[i]; const url = String(f.url || '');
            const fr = await fetch(url); if (!fr.ok) throw new Error('Could not read file ' + (f.name || i + 1));
            const buf = Buffer.from(await fr.arrayBuffer());
            const path = `${code}/${Date.now().toString(36)}-${i + 1}-${safeName(f.name)}`;
            const ur = await fetch(`${SUPA}/storage/v1/object/private-drawings/${path}`, { method: 'POST', headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': f.type || fr.headers.get('content-type') || 'application/octet-stream' }, body: buf });
            if (!ur.ok) throw new Error('Could not copy file ' + (f.name || i + 1));
            moved.push({ path, name: String(f.name || '').slice(0, 120), size: buf.length, type: String(f.type || '').slice(0, 80) });
            if (url.startsWith(OPEN_BASE)) publicNames.push(decodeURIComponent(url.slice(OPEN_BASE.length)));
          }
        } catch (e) { await storageDelete('private-drawings', moved.map(m => m.path)); return res.status(500).json({ error: e.message || 'File copy failed.' }); }
        const row = { order_code: code, buyer_id: buyer, part_name: o.part_name, industry: o.industry || null, annual_quantity: o.annual_quantity || null, monthly_quantity: o.monthly_quantity || null,
          material: o.material || null, process: o.primary_process || null, details: o.additional_details || null, bid_deadline: o.bid_deadline || null, visibility: to, files: moved };
        const cr = await sb('private_orders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
        const created = await cr.json().catch(() => null);
        if (!cr.ok || !Array.isArray(created)) { await storageDelete('private-drawings', moved.map(m => m.path)); return res.status(500).json({ error: 'Could not create the private order.' }); }
        const newId = created[0].id;
        const dr = await sb(`manufacturing_orders?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        if (!dr.ok) {
          await sb(`private_orders?id=eq.${newId}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
          await storageDelete('private-drawings', moved.map(m => m.path));
          return res.status(500).json({ error: 'Could not remove the open copy, so nothing was changed.' });
        }
        if (to === 'selected') await sb('private_order_access', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(mids.map(m => ({ order_id: newId, manufacturer_id: m }))) });
        await storageDelete('order-drawings', publicNames);
        return res.status(200).json({ ok: true, new_id: newId, order_code: code });
      }

      // PRIVATE -> OPEN or PRIVATE <-> PRIVATE SELECT
      const prow = await sb(`private_orders?id=eq.${id}&select=*`).then(r => r.json()).catch(() => null);
      if (!Array.isArray(prow) || !prow.length) return res.status(404).json({ error: 'Order not found' });
      const o = prow[0];
      if (to !== 'open') {
        await sb(`private_orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ visibility: to }) });
        await sb(`private_order_access?order_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        if (to === 'selected') await sb('private_order_access', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(mids.map(m => ({ order_id: id, manufacturer_id: m }))) });
        return res.status(200).json({ ok: true, new_id: id });
      }
      const pb = await sb(`private_order_bids?order_id=eq.${id}&select=id&limit=1`).then(r => r.json()).catch(() => null);
      if (!Array.isArray(pb)) return res.status(500).json({ error: 'Could not check interest.' });
      if (pb.length) return res.status(400).json({ error: 'Manufacturers have already shown interest in this private order, so it cannot be made public.' });
      const code = 'IMC-' + Date.now().toString(36).toUpperCase().slice(-6);
      let slug = [slugify(o.industry), slugify(o.part_name)].filter(Boolean).join('-').substring(0, 80) || code.toLowerCase();
      for (let n = 2; n < 50; n++) {
        const ex = await sb(`manufacturing_orders?slug=eq.${slug}&select=id`).then(r => r.json()).catch(() => []);
        if (!Array.isArray(ex) || !ex.length) break;
        slug = slug.replace(/-\d+$/, '') + '-' + n;
      }
      const files = (Array.isArray(o.files) ? o.files : []).slice(0, 5), uploaded = [], publicNames = [];
      try {
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const dr = await fetch(`${SUPA}/storage/v1/object/private-drawings/${f.path}`, { headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}` } });
          if (!dr.ok) throw new Error('Could not read file ' + (f.name || i + 1));
          const buf = Buffer.from(await dr.arrayBuffer());
          const name = `${code}-${i + 1}-${safeName(f.name)}`;
          const ur = await fetch(`${SUPA}/storage/v1/object/order-drawings/${name}`, { method: 'POST', headers: { apikey: SKEY(), Authorization: `Bearer ${SKEY()}`, 'Content-Type': f.type || dr.headers.get('content-type') || 'application/octet-stream' }, body: buf });
          if (!ur.ok) throw new Error('Could not copy file ' + (f.name || i + 1));
          publicNames.push(name);
          uploaded.push({ url: OPEN_BASE + name, name: f.name || '', type: f.type || '', size: buf.length });
        }
      } catch (e) { await storageDelete('order-drawings', publicNames); return res.status(500).json({ error: e.message || 'File copy failed.' }); }
      const primary = (uploaded.find(isImgFile) || uploaded[0] || {}).url || null;
      const row = { order_code: code, slug, part_name: o.part_name, industry: o.industry || null, annual_quantity: o.annual_quantity || null, monthly_quantity: o.monthly_quantity || null,
        material: o.material || null, primary_process: o.process || null, additional_details: o.details || null, bid_deadline: o.bid_deadline || null, drawing_url: primary, drawing_files: uploaded, status: 'open', buyer_id: o.buyer_id || null };
      const cr = await sb('manufacturing_orders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      const created = await cr.json().catch(() => null);
      if (!cr.ok || !Array.isArray(created)) { await storageDelete('order-drawings', publicNames); return res.status(500).json({ error: 'Could not create the open order.' }); }
      await sb(`private_order_access?order_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      const del = await sb(`private_orders?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      if (!del.ok) {
        await sb(`manufacturing_orders?id=eq.${created[0].id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        await storageDelete('order-drawings', publicNames);
        return res.status(500).json({ error: 'Could not remove the private copy, so nothing was changed.' });
      }
      await storageDelete('private-drawings', files.map(f => f.path));
      return res.status(200).json({ ok: true, new_id: created[0].id, order_code: code });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
}
