// Checks the admin key on the server. The key lives only in the ADMIN_API_KEY Vercel setting, never in the page code.
import crypto from 'crypto';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?invictusimc\.com$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const k = process.env.ADMIN_API_KEY;
  if (!k || k.length < 12) return res.status(500).json({ error: 'ADMIN_API_KEY is not set in Vercel yet.' });
  const got = String((req.body && req.body.key) || '');
  const a = Buffer.from(got), b = Buffer.from(k);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) { await sleep(800); return res.status(401).json({ error: 'Wrong key' }); }
  return res.status(200).json({ ok: true });
}
