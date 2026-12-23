import { authorized, denied } from '../lib/auth.mjs';
// Netlify Function: NOTAMs für die Schweiz holen (Schlüssel bleiben auf dem Server)
// Umgebungsvariablen (Netlify → Site configuration → Environment variables):
//   FAA_CLIENT_ID + FAA_CLIENT_SECRET   (api.faa.gov, NOTAM API)   – oder –
//   ICAO_API_KEY                        (applications.icao.int/dataservices, Realtime NOTAMs)
// Aufruf: /.netlify/functions/notams?loc=LSAS,LSZB
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }
});

async function faa(locs){
  const out = [];
  for (const loc of locs){
    for (let page = 1; page <= 10; page++){
      const u = `https://external-api.faa.gov/notamapi/v1/notams?icaoLocation=${encodeURIComponent(loc)}&pageSize=1000&pageNum=${page}`;
      const r = await fetch(u, { headers: { client_id: process.env.FAA_CLIENT_ID, client_secret: process.env.FAA_CLIENT_SECRET } });
      if (!r.ok) throw new Error(`FAA ${loc}: HTTP ${r.status}`);
      const j = await r.json();
      for (const it of j.items || []){
        const c = it.properties?.coreNOTAMData || {}, n = c.notam || {};
        const icao = (c.notamTranslation || []).find(t => t.type === 'ICAO')?.formattedText;
        out.push({ id: `${n.series || ''}${n.number || n.id || ''}`.trim() || n.id, loc: n.icaoLocation || n.location || loc,
          start: n.effectiveStart, end: n.effectiveEnd, full: icao || n.text || '', lat: n.coordinates, radius: n.radius });
      }
      if (!j.totalPages || page >= j.totalPages) break;
    }
  }
  return out;
}

async function icao(locs){
  const u = `https://applications.icao.int/dataservices/api/notams-realtime-list?api_key=${encodeURIComponent(process.env.ICAO_API_KEY)}&format=json&criticality=&locations=${encodeURIComponent(locs.join(','))}`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('ICAO HTTP ' + r.status);
  const j = await r.json();
  return (Array.isArray(j) ? j : j.data || []).map(n => ({ id: n.id, loc: n.location, start: n.startdate, end: n.enddate, full: n.all || n.message || '' }));
}

export default async (req) => {
  if (!(await authorized(req))) return denied();
  const url = new URL(req.url);
  const locs = (url.searchParams.get('loc') || 'LSAS').toUpperCase().split(/[\s,;]+/).filter(x => /^[A-Z]{4}$/.test(x)).slice(0, 20);
  try {
    if (process.env.FAA_CLIENT_ID && process.env.FAA_CLIENT_SECRET) return json({ source: 'FAA', fetched: Date.now(), notams: await faa(locs) });
    if (process.env.ICAO_API_KEY) return json({ source: 'ICAO', fetched: Date.now(), notams: await icao(locs) });
    return json({ error: 'Keine NOTAM-Quelle konfiguriert (FAA_CLIENT_ID/FAA_CLIENT_SECRET oder ICAO_API_KEY setzen).' }, 501);
  } catch (e){
    return json({ error: String(e.message || e) }, 502);
  }
};
