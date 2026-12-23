import { authorized, denied } from '../lib/auth.mjs';
// Netlify Function: ADS-B-Verkehr über den Server holen (umgeht CORS-Sperren der Anbieter)
// Aufruf: /.netlify/functions/adsb?lat=46.9&lon=7.5&r=25&prov=lol
const PROV = {
  lol:  (la, lo, r) => `https://api.adsb.lol/v2/lat/${la}/lon/${lo}/dist/${r}`,
  live: (la, lo, r) => `https://api.airplanes.live/v2/point/${la}/${lo}/${r}`
};

export default async (req) => {
  if (!(await authorized(req))) return denied();
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'));
  const r = Math.min(Math.max(Number(u.searchParams.get('r')) || 25, 1), 250);
  if (!u.searchParams.get('lat') || !u.searchParams.get('lon') || !isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return new Response(JSON.stringify({ error: 'lat/lon fehlen' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  const first = PROV[u.searchParams.get('prov')] ? u.searchParams.get('prov') : 'lol';
  const order = [first, ...Object.keys(PROV).filter(k => k !== first)];
  const errors = [];
  for (const k of order){
    try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 7000);
      const res = await fetch(PROV[k](lat.toFixed(4), lon.toFixed(4), Math.round(r)), {
        signal: c.signal, headers: { 'User-Agent': 'swiss-3d-moving-map (netlify)', Accept: 'application/json' } }).finally(() => clearTimeout(t));
      if (!res.ok){ errors.push(`${k}: HTTP ${res.status}`); continue; }
      const j = await res.json();
      const ac = j.ac || j.aircraft || [];
      return new Response(JSON.stringify({ prov: k, now: j.now || Date.now() / 1000, ac }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    } catch (e){ errors.push(`${k}: ${e.name === 'AbortError' ? 'Timeout' : e.message}`); }
  }
  return new Response(JSON.stringify({ error: 'Alle Anbieter fehlgeschlagen', errors }), {
    status: 502, headers: { 'Content-Type': 'application/json' } });
};
