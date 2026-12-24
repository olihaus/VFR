import { authorized, denied, settings } from '../lib/auth.mjs';
// Netlify Function: aktuelles DABS-PDF holen (neueste verfügbare Version des Tages)
// Aufruf: /.netlify/functions/dabs?date=2026-12-17
// Optional: DABS_URL_TEMPLATE, z. B. "https://example/dabs/{yymmdd}/{v}" ({yyyy},{mm},{dd},{yymmdd},{v})
// Quellen: eigene (DABS_URL_TEMPLATE) und – nur nach Freigabe durch den Admin (Zustimmung SHV) – das DABS-Archiv des SHV
const SHV_TPL = 'https://airspace.shv-fsvl.ch/dabs-archive/{yymmdd}/{v}';

export default async (req) => {
  if (!(await authorized(req))) return denied();
  const SOURCES = [process.env.DABS_URL_TEMPLATE, (await settings()).shv ? SHV_TPL : null].filter(Boolean);
  if (!SOURCES.length) return new Response(JSON.stringify({ error: 'Keine DABS-Quelle freigegeben (Admin: SHV-Daten freigeben oder DABS_URL_TEMPLATE setzen).' }),
    { status: 501, headers: { 'Content-Type': 'application/json' } });
  const url = new URL(req.url);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '')
    ? url.searchParams.get('date')
    : new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
  const [yyyy, mm, dd] = d.split('-');
  const tried = [];
  for (const tpl of SOURCES){
    for (const v of [6, 5, 4, 3, 2, 1]){
      const u = tpl.replace('{yyyy}', yyyy).replace('{mm}', mm).replace('{dd}', dd)
        .replace('{yymmdd}', yyyy.slice(2) + mm + dd).replace('{v}', v);
      if (tried.includes(u)) continue;
      tried.push(u);
      try {
        const r = await fetch(u, { redirect: 'follow' });
        if (!r.ok) continue;
        const buf = new Uint8Array(await r.arrayBuffer());
        if (buf.length < 1000 || String.fromCharCode(...buf.slice(0, 4)) !== '%PDF') continue;
        return new Response(buf, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store',
          'X-DABS-Date': d, 'X-DABS-Version': String(v), 'X-DABS-Source': u, 'Access-Control-Expose-Headers': 'X-DABS-Date,X-DABS-Version,X-DABS-Source' } });
      } catch (e){ /* nächste Version */ }
    }
  }
  return new Response(JSON.stringify({ error: 'Kein DABS gefunden für ' + d, tried }), { status: 404, headers: { 'Content-Type': 'application/json' } });
};
