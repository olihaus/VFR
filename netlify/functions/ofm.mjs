import { authorized, denied } from '../lib/auth.mjs';
// Netlify Function: VFR-Verfahren, Meldepunkte und Platzfrequenzen aus open flightmaps (OFMX, Region LSAS)
// Daten © open flightmaps association – indikativ, nicht als primäre Navigationsquelle.
// Aufruf: /.netlify/functions/ofm           (aktuelle AIRAC, sonst vorherige)
//         /.netlify/functions/ofm?airac=2612
const DAY = 864e5, D0 = Date.UTC(2020, 0, 2);          // AIRAC 2001
function airacOf(t){
  const n = Math.floor((t - D0) / (28 * DAY)), eff = D0 + n * 28 * DAY, y = new Date(eff).getUTCFullYear();
  const k = Math.ceil((Date.UTC(y, 0, 1) - D0) / (28 * DAY));
  return { id: String(y).slice(2) + String(n - k + 1).padStart(2, '0'), eff };
}
const tag = (s, t) => { const m = new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>').exec(s); return m ? m[1].trim() : ''; };
const all = (s, t) => s.match(new RegExp('<' + t + '(?:\\s[^>]*)?>[\\s\\S]*?</' + t + '>', 'g')) || [];
const unx = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
function pos(list){
  // "lon,lat lon,lat …" – zur Sicherheit nach Grössenordnung zuordnen (CH: Breite > 40, Länge < 15)
  const out = [];
  for (const p of String(list || '').trim().split(/\s+/)){
    const [a, b] = p.split(',').map(Number);
    if (!isFinite(a) || !isFinite(b)) continue;
    const c = a > 40 && b < 40 ? [b, a] : [a, b];
    const l = out[out.length - 1];
    if (!l || Math.abs(l[0] - c[0]) > 1e-7 || Math.abs(l[1] - c[1]) > 1e-7) out.push([+c[0].toFixed(6), +c[1].toFixed(6)]);
  }
  return out;
}
const deg = s => { const m = /^([\d.]+)([NSEW])$/.exec(String(s).trim()); if (!m) return NaN; const v = +m[1]; return /[SW]/.test(m[2]) ? -v : v; };
const path = (b, t) => { const x = tag(b, t); return x ? pos(tag(x, 'gmlPosList') || x) : []; };

function parse(xml){
  const procs = [], points = [], freqs = {}, types = {};
  for (const b of all(xml, 'Prc')){
    const uid = tag(b, 'PrcUid'), body = b.replace(/<PrcUid[\s\S]*?<\/PrcUid>/, ''), ahp = tag(uid, 'AhpUid') || tag(body, 'AhpUid');
    const codeType = tag(body, 'codeType') || tag(uid, 'codeType');
    let coords = path(b, '_beztrajectory'); if (coords.length < 2) coords = path(b, 'beztrajectory');
    let approx = false;
    if (coords.length < 2){ coords = path(b, '_sceletonPath'); approx = true; }
    if (coords.length < 2) coords = path(b, 'tfc_shapePoints');
    if (coords.length < 2) continue;
    types[codeType] = (types[codeType] || 0) + 1;
    procs.push({ icao: tag(ahp, 'codeId'), type: codeType, dir: tag(uid, 'tfcDir'), name: unx(tag(body, 'txtName') || tag(uid, 'txtName')), rwy: unx(tag(uid, 'txtName')),
      abbr: unx(tag(b, 'txtNameAbbr')), usage: tag(b, 'usageType'),
      altCode: tag(b, 'codeDistVerTfc'), alt: tag(b, 'valDistVerTfc'), uom: tag(b, 'uomDistVerTfc'), approx, coords });
  }
  for (const b of all(xml, 'Dpn')){
    const uid = tag(b, 'DpnUid'), t = tag(b, 'codeType');
    const lat = deg(tag(uid, 'geoLat')), lon = deg(tag(uid, 'geoLong'));
    if (!isFinite(lat) || !isFinite(lon)) continue;
    if (t && !/VFR|RP/i.test(t)) continue;
    points.push({ id: tag(uid, 'codeId'), name: unx(tag(b, 'txtName') || tag(uid, 'codeId')), type: t,
      icao: tag(tag(b, 'AhpUidAssoc'), 'codeId'), lon: +lon.toFixed(6), lat: +lat.toFixed(6) });
  }
  // Frequenzen: Uni (Einheit) -> Flugplatz, Fqy -> Frequenz + Rufname
  const uni = {};
  for (const b of all(xml, 'Uni')){ const n = tag(tag(b, 'UniUid'), 'txtName'), a = tag(tag(b, 'AhpUid'), 'codeId'); if (n && a) uni[n] = a; }
  for (const b of all(xml, 'Fqy')){
    const ser = tag(tag(b, 'FqyUid'), 'SerUid'), u = tag(tag(ser, 'UniUid'), 'txtName'), icao = uni[u];
    const f = tag(b, 'valFreqTrans'); if (!icao || !f) continue;
    (freqs[icao] = freqs[icao] || []).push({ n: unx(tag(b, 'txtCallSign') || u), f, t: tag(ser, 'codeType') });
  }
  return { procs, points, freqs, types };
}

export default async (req) => {
  if (!(await authorized(req))) return denied();
  const u = new URL(req.url), now = Date.now();
  const want = /^\d{4}$/.test(u.searchParams.get('airac') || '') ? [u.searchParams.get('airac')] : [airacOf(now).id, airacOf(now - 28 * DAY).id];
  const tried = [];
  for (const a of want){
    const url = `https://snapshots.openflightmaps.org/live/${a}/ofmx/lsas/latest/isolated/ofmx_ls.xml`;
    tried.push(url);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'swiss-3d-moving-map (netlify)' } });
      if (!r.ok || !/xml/.test(r.headers.get('content-type') || 'xml')) continue;
      const xml = await r.text();
      if (!xml.includes('<OFMX-Snapshot')) continue;
      const d = parse(xml);
      return new Response(JSON.stringify({ airac: a, fetched: now, source: 'open flightmaps association (OFMA), Region LSAS', ...d,
        counts: { procs: d.procs.length, points: d.points.length, freqAhp: Object.keys(d.freqs).length } }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' } });
    } catch (e){ tried.push(String(e.message || e)); }
  }
  return new Response(JSON.stringify({ error: 'OFM-Daten nicht verfügbar', tried }), { status: 502, headers: { 'Content-Type': 'application/json' } });
};
