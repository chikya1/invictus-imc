// Public: tells the Instant Quote page whether quotes are charged and the price (so it can show a message).
import { quoteSettings } from './_quote-pricing.js';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=60');
  const s = await quoteSettings();
  if (!s) return res.status(200).json({ charge: false, price: 0, free_quotes: 0 });
  return res.status(200).json({ charge: s.charge && s.price > 0, price: s.price, free_quotes: s.free });
}
