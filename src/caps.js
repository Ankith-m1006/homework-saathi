// Spend caps for a public demo: anyone with the link could otherwise use up the Sarvam credits.
// Per visitor (by IP) per hour, and a global daily budget per kind of call. Memory only; resets on restart.
export const LIMITS = {
  photo: { perHour: Number(process.env.CAP_PHOTO_HOUR || 12), perDay: Number(process.env.CAP_PHOTO_DAY || 150) },
  voice: { perHour: Number(process.env.CAP_VOICE_HOUR || 40), perDay: Number(process.env.CAP_VOICE_DAY || 600) },
  clone: { perHour: Number(process.env.CAP_CLONE_HOUR || 6), perDay: Number(process.env.CAP_CLONE_DAY || 60) },
};
const hits = new Map(); // `${kind}|${ip}` -> [timestamps]
const day = { date: '', counts: {} };

export function clientIp(req) {
  // Behind our own Caddy on localhost, trust the first X-Forwarded-For hop; otherwise the socket address.
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const sock = req.socket.remoteAddress || '';
  return xf && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(sock) ? xf : sock;
}

export function allow(kind, ip, now = Date.now()) {
  const L = LIMITS[kind];
  if (!L) return { ok: true };
  const today = new Date(now).toISOString().slice(0, 10);
  if (day.date !== today) { day.date = today; day.counts = {}; }
  if ((day.counts[kind] || 0) >= L.perDay) return { ok: false, why: 'day' };
  const k = `${kind}|${ip}`;
  const list = (hits.get(k) || []).filter((t) => now - t < 3600e3);
  if (list.length >= L.perHour) { hits.set(k, list); return { ok: false, why: 'hour' }; }
  list.push(now); hits.set(k, list);
  day.counts[kind] = (day.counts[kind] || 0) + 1;
  return { ok: true };
}

export const capMessage = (r) => (r.why === 'day'
  ? 'This free demo has used today\'s Sarvam budget. Please try again tomorrow.'
  : 'That is a lot of requests in one hour. Please wait a little and try again.');

export const _reset = () => { hits.clear(); day.date = ''; day.counts = {}; };
