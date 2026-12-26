// Swiss 3D Moving Map – Service Worker (Offline-Betrieb)
const V = 'v5.9';
const SHELL = 'smm-shell-' + V, TILES = 'smm-tiles', DATA = 'smm-data';
const TILE_HOSTS = ['wmts.geo.admin.ch', '3d.geo.admin.ch'];
const strip = u => { const x = new URL(u); return x.origin + x.pathname; };

function fetchT(req, ms, opt = {}){
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  return fetch(req, Object.assign({}, opt, { signal: c.signal })).finally(() => clearTimeout(t));
}

// Vorab speichern: einzeln und fehlertolerant (vor dem Login antwortet der Server mit 401)
async function precacheAll(){
  const c = await caches.open(SHELL);
  let list = [];
  try { const r = await fetch('cesium-files.json', { cache: 'no-cache' }); if (r.ok) list = await r.json(); else return false; } catch(e){ return false; }
  const items = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'lib/pdf.min.js', 'lib/pdf.worker.min.js',
    'models/light.glb', 'models/jet.glb', 'models/heli.glb', 'models/glider.glb', ...list.map(f => 'cesium/' + f)];
  let ok = true;
  for (let i = 0; i < items.length; i += 12){
    await Promise.all(items.slice(i, i + 12).map(async it => {
      try {
        if (it !== './' && it !== 'index.html' && await c.match(it)) return;
        const r = await fetch(new Request(it, { cache: 'reload' }));
        if (r.ok) await c.put(it, r); else ok = false;
      } catch(e){ ok = false; }
    }));
  }
  return ok;
}
async function dropOld(){ for (const k of await caches.keys()) if (k.startsWith('smm-shell-') && k !== SHELL) await caches.delete(k); }

self.addEventListener('install', e => e.waitUntil((async () => {
  try { self.__complete = await precacheAll(); } catch(err){}
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  if (self.__complete) await dropOld();     // alte Offline-Version erst entfernen, wenn die neue vollständig ist
  await self.clients.claim();
})()));

// Nach erfolgreicher Anmeldung meldet die App: jetzt vollständig speichern
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'precache') e.waitUntil((async () => { if (await precacheAll()) await dropOld(); })());
});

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
    return (await c.match('index.html')) || (await caches.match('index.html')) || (await c.match('./')) || new Response('offline', { status: 504 });
  }
  const hit = (await c.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }));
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
