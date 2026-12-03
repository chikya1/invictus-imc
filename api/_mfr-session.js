// Signed session tokens for manufacturers (server side only). The signing key is derived from a server secret.
import crypto from 'crypto';
const key = () => crypto.createHash('sha256').update('mfr-session:' + (process.env.SUPABASE_SERVICE_KEY || '')).digest();
export function signToken(mid, hours = 12) {
  const body = Buffer.from(JSON.stringify({ m: mid, e: Date.now() + hours * 3600e3 })).toString('base64url');
  const sig = crypto.createHmac('sha256', key()).update(body).digest('base64url');
  return body + '.' + sig;
}
// Returns the manufacturer id (number) or null.
export function verifyToken(req) {
  try {
    const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const [body, sig] = t.split('.'); if (!body || !sig) return null;
    const want = crypto.createHmac('sha256', key()).update(body).digest('base64url');
    const a = Buffer.from(sig), b = Buffer.from(want);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.m || !(p.e > Date.now())) return null;
    return Number(p.m);
  } catch (e) { return null; }
}
