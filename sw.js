// Swiss 3D Moving Map – Service Worker (Offline-Betrieb)
const V = 'v5.0';
const SHELL = 'smm-shell-' + V, TILES = 'smm-tiles', DATA = 'smm-data';
const TILE_HOSTS = ['wmts.geo.admin.ch', '3d.geo.admin.ch'];
const strip = u => { const x = new URL(u); return x.origin + x.pathname; };

function fetchT(req, ms, opt = {}){
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  return fetch(req, Object.assign({}, opt, { signal: c.signal })).finally(() => clearTimeout(t));
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  const list = await (await fetch('cesium-files.json', { cache: 'no-cache' })).json();
  await c.addAll([new Request('./', { cache: 'reload' }), new Request('index.html', { cache: 'reload' }), 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'lib/pdf.min.js', 'models/light.glb', 'models/jet.glb', 'models/heli.glb', 'models/glider.glb', 'lib/pdf.worker.min.js', ...list.map(f => 'cesium/' + f)]);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('smm-shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

async function meta(){
  try {
    const c = await caches.open(DATA);
    const r = await c.match(new URL('__data/meta.json', self.registration.scope).href);
    return r ? await r.json() : null;
  } catch(e){ return null; }
}

// Gelände-Metadaten: online frisch, offline aus dem Cache – Verfügbarkeit auf gespeicherte Stufen begrenzt
async function layerJson(req){
  const key = strip(req.url), c = await caches.open(TILES);
  try {
    const r = await fetchT(req, 6000);
    if (r.ok){ c.put(key, r.clone()); return r; }
  } catch(e){}
  const r = await c.match(key);
  if (!r) return new Response('offline', { status: 504 });
  const m = await meta(), j = await r.json();
  if (m && m.ter != null){
    if (Array.isArray(j.available)) j.available = j.available.slice(0, m.ter + 1);
    j.maxzoom = Math.min(j.maxzoom ?? 99, m.ter);
  }
  return new Response(JSON.stringify(j), { headers: { 'Content-Type': 'application/json' } });
}

// Kacheln: zuerst Cache, sonst Netz (und merken)
async function tile(req){
  const key = strip(req.url), c = await caches.open(TILES);
  const hit = await c.match(key);
  if (hit) return hit;
  try {
    const r = await fetchT(req, 10000);
    if (r.ok) c.put(key, r.clone());
    return r;
  } catch(e){ return new Response('offline', { status: 504 }); }
}

// App-Shell: index.html online frisch, sonst Cache; Cesium & Icons aus dem Cache
async function shell(req){
  const c = await caches.open(SHELL);
  if (req.mode === 'navigate' || /\/(index\.html)?$/.test(new URL(req.url).pathname)){
    try { const r = await fetchT(req.url, 5000, { cache: 'no-store' }); if (r.ok){ c.put('index.html', r.clone()); return r; } if (r.status === 401 || r.status === 503) return r; } catch(e){}
    return (await c.match('index.html')) || (await c.match('./')) || new Response('offline', { status: 504 });
  }
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try { return await fetch(req); } catch(e){ return new Response('offline', { status: 504 }); }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin){
    if (u.pathname.startsWith('/.netlify/') || u.pathname.startsWith('/__')) return;   // Functions, Login, Protokoll immer ans Netz
    e.respondWith(shell(req)); return;
  }
  if (TILE_HOSTS.includes(u.hostname)){
    e.respondWith(u.pathname.endsWith('layer.json') ? layerJson(req) : tile(req));
  }
  // Lufträume, Hindernisse, ADS-B: direkt ans Netz (die App speichert Lufträume/Hindernisse selbst)
});
