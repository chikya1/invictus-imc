// Admin API for manufacturer accounts created by Invictus on behalf of a manufacturer.
// Protected by ADMIN_API_KEY (Bearer). The password is generated here, shown to the admin ONCE and never stored in plain text.
// POST { action: 'create' | 'reset_password', ... }   GET -> list of admin-created accounts
import crypto from 'crypto';

const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
function sb(path, opts = {}) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  return fetch(`${SUPA}/rest/v1/${path}`, { ...opts, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
}
function authorised(req) {
  const k = process.env.ADMIN_API_KEY; if (!k || k.length < 12) return false;
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got), b = Buffer.from(k);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Must match simpleHash() in my-account.html so the manufacturer can log in with the normal login screen.
function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h = h & h; }
  return Math.abs(h).toString(36);
}
function newPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let p = ''; const buf = crypto.randomBytes(10);
  for (let i = 0; i < 10; i++) p += chars[buf[i] % chars.length];
  return p;
}
const cleanMobile = s => { const d = String(s || '').replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; };
const cleanEmail = s => String(s || '').trim().toLowerCase();
const txt = (s, n) => String(s || '').trim().slice(0, n);

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!process.env.ADMIN_API_KEY) return res.status(500).json({ error: 'ADMIN_API_KEY is not set in Vercel yet.' });
  if (!authorised(req)) return res.status(401).json({ error: 'Wrong admin key.' });
  if (!process.env.SUPABASE_SERVICE_KEY) return res.status(500).json({ error: 'Server not configured' });

  try {
    if (req.method === 'GET') {
      const r = await sb('manufacturers?managed_by_admin=eq.true&order=submitted_at.desc&select=id,company_name,poc_name,poc_phone,poc_email,city,state,status,last_login,submitted_at&limit=500');
      const rows = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(rows)) return res.status(500).json({ error: 'Could not load. Has the phase 19 SQL been run?' });
      return res.status(200).json({ rows });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};

    if (b.action === 'create') {
      const company = txt(b.company, 120), contact = txt(b.contact, 80), city = txt(b.city, 80), state = txt(b.state, 60);
      const mobile = cleanMobile(b.mobile), email = cleanEmail(b.email);
      if (!company) return res.status(400).json({ error: 'Company name is required.' });
      if (mobile.length !== 10) return res.status(400).json({ error: 'Enter a 10 digit mobile number.' });
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'That email does not look right.' });
      // Same uniqueness rule as normal sign up: one manufacturer account per mobile and per email.
      const m = await (await sb(`manufacturers?poc_phone=eq.${encodeURIComponent(mobile)}&select=id,company_name`)).json();
      if (Array.isArray(m) && m.length) return res.status(409).json({ error: `This mobile already has a manufacturer account (${m[0].company_name}).` });
      if (email) {
        const e = await (await sb(`manufacturers?poc_email=eq.${encodeURIComponent(email)}&select=id,company_name`)).json();
        if (Array.isArray(e) && e.length) return res.status(409).json({ error: `This email already has a manufacturer account (${e[0].company_name}).` });
      }
      const password = newPassword();
      const row = { company_name: company, poc_name: contact || null, poc_phone: mobile, mobile, poc_email: email || null, city: city || null, state: state || null,
        password_hash: simpleHash(password), status: 'approved', managed_by_admin: true, submitted_at: new Date().toISOString() };
      const r = await sb('manufacturers', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      const out = await r.json().catch(() => null);
      if (!r.ok) return res.status(500).json({ error: 'Could not create the account. ' + (out && out.message ? out.message : 'Has the phase 19 SQL been run?') });
      return res.status(200).json({ id: out[0].id, company, mobile, email, password });
    }

    if (b.action === 'reset_password') {
      const id = parseInt(b.id, 10); if (!id) return res.status(400).json({ error: 'Missing account.' });
      const cur = await (await sb(`manufacturers?id=eq.${id}&managed_by_admin=eq.true&select=id,company_name,poc_phone,poc_email`)).json();
      if (!Array.isArray(cur) || !cur.length) return res.status(404).json({ error: 'Account not found (only admin-created accounts can be reset here).' });
      const password = newPassword();
      const r = await sb(`manufacturers?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ password_hash: simpleHash(password) }) });
      if (!r.ok) return res.status(500).json({ error: 'Could not reset.' });
      return res.status(200).json({ id, company: cur[0].company_name, mobile: cur[0].poc_phone, email: cur[0].poc_email, password });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(500).json({ error: 'Server error' });
  }
}
