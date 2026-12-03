// Manufacturer login that returns a signed session token. Used by /my-account so private orders can be shown securely.
import { signToken } from './_mfr-session.js';
const SUPA = 'https://nmjkzhquoxuuebzyotnx.supabase.co';
const sb = path => { const k = process.env.SUPABASE_SERVICE_KEY; return fetch(`${SUPA}/rest/v1/${path}`, { headers: { apikey: k, Authorization: `Bearer ${k}` } }).then(r => r.json()); };
// Must match simpleHash() used on the sign up and login screens.
function simpleHash(str) { let h = 0; for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h = h & h; } return Math.abs(h).toString(36); }
const wait = ms => new Promise(r => setTimeout(r, ms));
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.SUPABASE_SERVICE_KEY) return res.status(500).json({ error: 'Server not configured' });
  try {
    const id = String((req.body || {}).identifier || '').trim().slice(0, 120), pw = String((req.body || {}).password || '').slice(0, 100);
    if (!id || !pw) return res.status(400).json({ error: 'Missing details' });
    let rows = [];
    if (!id.includes('@')) rows = await sb(`manufacturers?poc_phone=eq.${encodeURIComponent(id)}&select=id,password_hash,status`);
    if (!Array.isArray(rows) || !rows.length) rows = await sb(`manufacturers?poc_email=eq.${encodeURIComponent(id.toLowerCase())}&select=id,password_hash,status`);
    const u = Array.isArray(rows) ? rows[0] : null;
    if (!u || !u.password_hash || u.password_hash !== simpleHash(pw)) { await wait(700); return res.status(401).json({ error: 'Incorrect login' }); }
    if (u.status !== 'approved') return res.status(200).json({ token: null, status: u.status });
    return res.status(200).json({ token: signToken(u.id), status: u.status });
  } catch (e) { return res.status(500).json({ error: 'Server error' }); }
}
