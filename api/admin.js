// One function for all Admin APIs (the free Vercel plan allows only 12 functions).
// The old addresses such as /api/admin-buyers still work: vercel.json sends them here with ?route=buyers.
import analytics from './_admin/analytics.js';
import buyers from './_admin/buyers.js';
import login from './_admin/login.js';
import manufacturers from './_admin/manufacturers.js';
import privateOrders from './_admin/private-orders.js';
import quote from './_admin/quote.js';
import rates from './_admin/rates.js';

export const config = { maxDuration: 60 };

const ROUTES = { analytics, buyers, login, manufacturers, 'private-orders': privateOrders, quote, rates };

export default async function handler(req, res) {
  const route = String((req.query && req.query.route) || '');
  const h = Object.prototype.hasOwnProperty.call(ROUTES, route) ? ROUTES[route] : null;
  if (!h) return res.status(404).json({ error: 'Not found' });
  return h(req, res);
}
