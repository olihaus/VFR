// Netlify Edge Function: privater Zugang – Benutzer beantragen Zugang, Admin gibt frei; Zugriffsprotokoll
// Umgebungsvariablen (Netlify):
//   APP_USERS  = "olivier=LangesPasswort"   feste Benutzer/Admins (immer aktiv), mehrere mit ; trennen (oder JSON)
//   APP_ADMINS = "olivier"                  wer freigeben und das Protokoll sehen darf
//   APP_SECRET = lange Zufallszeichenfolge  Signatur der Anmelde-Cookies (ändern = alle abmelden)
import { getStore } from '@netlify/blobs';

const enc = new TextEncoder(), DAYS = 90;
const env = k => (globalThis.Netlify && Netlify.env.get(k)) || '';
const secret = () => env('APP_SECRET') || env('APP_USERS');
function envUsers(){
  const raw = env('APP_USERS').trim(), out = {};
  if (!raw) return out;
  if (raw.startsWith('{')){ try { for (const [k, v] of Object.entries(JSON.parse(raw))) out[k.toLowerCase()] = String(v); } catch(e){} return out; }
  for (const part of raw.split(';')){ const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1); }
  return out;
}
const admins = () => { const a = env('APP_ADMINS').toLowerCase().split(/[,;\s]+/).filter(Boolean); return a.length ? a : Object.keys(envUsers()).slice(0, 1); };
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64u = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(key, msg){
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
async function pbkdf2(pw, salt){
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 120000, hash: 'SHA-256' }, k, 256));
}
function same(a, b){ a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ustore = () => getStore('users');
const getSettings = async () => (await getStore('settings').get('app', { type: 'json' }).catch(() => null)) || { shv: false };

// Benutzer laden: fest (Umgebungsvariable) oder beantragt (Blobs). key = geheimer Teil für die Cookie-Signatur
async function getUser(u){
  const e = envUsers()[u];
  if (e) return { user: u, status: 'active', env: true, key: 'env:' + e };
  const r = await ustore().get(u, { type: 'json' }).catch(() => null);
  return r ? Object.assign(r, { key: 'h:' + r.hash }) : null;
}
const cookieOf = async (u, rec, exp) => encodeURIComponent(u + '|' + exp + '|' + await hmac(rec.key + '|' + secret(), u + '|' + exp));
async function whoami(req){
  const m = /(?:^|;\s*)smm_auth=([^;]+)/.exec(req.headers.get('cookie') || '');
  if (!m) return null;
  const [u, exp, sig] = decodeURIComponent(m[1]).split('|');
  if (!u || !exp || !sig || Number(exp) < Date.now() / 1000) return null;
  const rec = await getUser(u);
  if (!rec || rec.status !== 'active') return null;
  return same(sig, await hmac(rec.key + '|' + secret(), u + '|' + exp)) ? u : null;
}
function device(ua){
  ua = ua || '';
  const os = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? (/Mobile/.test(ua) ? 'iPad' : 'Mac') : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Unbekannt';
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : /AppleWebKit/.test(ua) ? 'Web-App' : '?';
  return os + ' · ' + br;
}
async function log(context, req, ev, user, extra = {}){
  try {
    const store = getStore('access-log'), now = new Date();
    const geo = context.geo ? [context.geo.city, context.geo.country && context.geo.country.code].filter(Boolean).join(', ') : '';
    const rec = { t: now.toISOString(), ev, user: user || '', ip: context.ip || '', geo, ua: req.headers.get('user-agent') || '', dev: extra.dev || '', v: extra.v || '', by: extra.by || '', msg: extra.msg || '' };
    const p = store.setJSON(`log/${rec.t.slice(0, 10)}/${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`, rec);
    if (context.waitUntil) context.waitUntil(p); else await p;
  } catch(e){ /* Protokoll darf den Zugang nie blockieren */ }
}

const H = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const CSS = `body{margin:0;min-height:100vh;background:#0d1117;color:#e6edf3;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:20px;box-sizing:border-box}
.l{max-width:400px;margin:6vh auto;background:#12181f;border:3px solid #ff3030;border-radius:14px;padding:24px}
h1{margin:0 0 4px;font-size:24px}.w{color:#ff4b4b;font-weight:800;margin:0 0 14px}.e{color:#ffb400}.ok{color:#3ddc84}.bad{color:#ff5c5c}.n{color:#8b98a5;font-size:12px}
input,textarea{width:100%;box-sizing:border-box;font:inherit;font-size:17px;padding:11px;border-radius:8px;border:1px solid #33414e;background:#0b1016;color:#e6edf3;margin:5px 0 11px}
button{min-height:44px;font-size:15px;font-weight:700;border:0;border-radius:8px;background:#ff3030;color:#fff;padding:0 14px;cursor:pointer}
button.g{background:#1f8f4e}button.s{background:#33414e}.full{width:100%;min-height:50px;font-size:17px}
details{margin-top:16px;border-top:1px solid #26313b;padding-top:12px}summary{cursor:pointer;color:#2fd3ff;font-weight:600}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:6px 8px;border-bottom:1px solid #26313b;text-align:left;vertical-align:top}th{color:#8b98a5}
a{color:#2fd3ff}.wrap{overflow-x:auto}form.i{display:inline}.card{background:#12181f;border:1px solid #26313b;border-radius:10px;padding:10px 14px;margin:0 0 8px}`;
const shell = (title, body, status = 200) => new Response(`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`, { status, headers: H });
const NOTE = `<p class="n">Zugriffe werden protokolliert (Benutzer, Zeitpunkt, Gerät/Browser, IP-Adresse, ungefährer Ort) und nach 180 Tagen gelöscht. Einsicht hat nur der Administrator.</p>`;
const loginPage = (msg, status, open) => shell('Swiss 3D Moving Map – Anmeldung', `<div class="l"><h1>PRIVATE ACCESS</h1><p class="w">DATA NOT SUITABLE FOR REAL-WORLD AVIATION USE!</p>
${msg ? `<p class="${/eingereicht/.test(msg) ? 'ok' : 'e'}">${esc(msg)}</p>` : ''}
<form method="post" action="/__login"><label for="u">Benutzer</label><input id="u" name="user" autocomplete="username" autocapitalize="none" required>
<label for="p">Passwort</label><input id="p" name="password" type="password" autocomplete="current-password" required><button class="full" type="submit">Anmelden</button></form>
<details ${open ? 'open' : ''}><summary>Zugang beantragen</summary>
<form method="post" action="/__register"><p class="n">Der Administrator muss den Zugang freigeben, bevor du dich anmelden kannst.</p>
<label for="ru">Benutzername (3–30 Zeichen: a–z, 0–9, . _ -)</label><input id="ru" name="user" autocomplete="username" autocapitalize="none" pattern="[A-Za-z0-9._\\-]{3,30}" required>
<label for="rp">Passwort (mind. 10 Zeichen)</label><input id="rp" name="password" type="password" autocomplete="new-password" minlength="10" required>
<label for="rp2">Passwort wiederholen</label><input id="rp2" name="password2" type="password" autocomplete="new-password" minlength="10" required>
<label for="rn">Wer bist du? (Name, Bezug – für den Administrator)</label><textarea id="rn" name="note" rows="2" maxlength="300" required></textarea>
<button class="full s" type="submit">Antrag senden</button></form></details>${NOTE}</div>`, status);

async function listUsers(){
  const st = ustore(), { blobs } = await st.list();
  const recs = (await Promise.all(blobs.map(b => st.get(b.key, { type: 'json' }).catch(() => null)))).filter(Boolean);
  for (const u of Object.keys(envUsers())) recs.push({ user: u, status: 'active', env: true });
  return recs;
}
async function adminPage(url, me, msg){
  const set = await getSettings();
  const store = getStore('access-log'), days = Math.min(Number(url.searchParams.get('tage')) || 14, 180), fu = (url.searchParams.get('user') || '').toLowerCase();
  const keys = [];
  for (let d = 0; d < days; d++){
    const { blobs } = await store.list({ prefix: `log/${new Date(Date.now() - d * 864e5).toISOString().slice(0, 10)}/` });
    keys.push(...blobs.map(b => b.key)); if (keys.length > 1500) break;
  }
  keys.sort().reverse();
  const recs = [];
  for (let i = 0; i < Math.min(keys.length, 600); i += 25)
    recs.push(...(await Promise.all(keys.slice(i, i + 25).map(k => store.get(k, { type: 'json' }).catch(() => null)))).filter(Boolean));
  try { const { blobs } = await store.list({ prefix: `log/${new Date(Date.now() - 181 * 864e5).toISOString().slice(0, 10)}/` }); await Promise.all(blobs.map(b => store.delete(b.key))); } catch(e){}
  const us = await listUsers(), pend = us.filter(u => u.status === 'pending'), rest = us.filter(u => u.status !== 'pending');
  const last = {}; for (const r of recs) if (r.user && ['start', 'login'].includes(r.ev) && !last[r.user]) last[r.user] = r;
  const fmt = t => t ? new Date(t).toLocaleString('de-CH', { timeZone: 'Europe/Zurich' }) : '–';
  const act = (u, a, label, cls = '') => `<form class="i" method="post" action="/__admin"><input type="hidden" name="u" value="${esc(u)}"><input type="hidden" name="act" value="${a}"><button class="${cls}" ${a === 'delete' || a === 'reject' ? `onclick="return confirm('${label}: ${esc(u)}?')"` : ''}>${label}</button></form>`;
  const EV = { login: '<span class="ok">Anmeldung</span>', start: 'App-Start', logout: 'Abmeldung', 'login-fehler': '<span class="bad">Fehlversuch</span>', 'login-wartend': 'Anmeldung (nicht freigegeben)',
    antrag: '<b>Antrag</b>', freigabe: '<span class="ok">Freigabe</span>', abgelehnt: 'Abgelehnt', gesperrt: '<span class="bad">Gesperrt</span>', entsperrt: 'Entsperrt', geloescht: 'Gelöscht', 'shv-ein': 'SHV-Daten freigegeben', 'shv-aus': 'SHV-Daten gesperrt', absturz: '<span class="bad">Absturz</span>', fehler: '<span class="e">Fehler</span>' };
  const ST = { active: '<span class="ok">aktiv</span>', blocked: '<span class="bad">gesperrt</span>', pending: 'wartet' };
  const rows = recs.filter(r => !fu || r.user === fu);
  return shell('Administration', `<h1>Administration</h1><p><a href="/">← zur App</a> · angemeldet als ${esc(me)}</p>${msg ? `<p class="ok">${esc(msg)}</p>` : ''}
<h3>Einstellungen</h3><div class="card"><form method="post" action="/__admin"><input type="hidden" name="act" value="settings">
<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="shv" value="1" ${set.shv ? 'checked' : ''} style="width:auto;margin:0">
SHV-Daten freigeben (Luftraum-API mit Klassen/LS-R/LS-D und DABS-PDF) – nur mit schriftlicher Zustimmung des SHV</label>
<button class="g" type="submit" style="margin-top:8px">Speichern</button></form><small class="n">Aktuell: ${set.shv ? '<span class="ok">freigegeben</span>' + (set.by ? ' durch ' + esc(set.by) + ', ' + esc(fmt(set.at)) : '') : 'gesperrt'}. Gilt sofort für alle Benutzer.</small></div>
<h3>Offene Anträge (${pend.length})</h3>${pend.length ? pend.map(u => `<div class="card"><b>${esc(u.user)}</b> · beantragt ${esc(fmt(u.created))}<br>„${esc(u.note)}“<br>
<small class="n">${esc(device(u.ua))}${u.geo ? ' · ' + esc(u.geo) : ''} · IP ${esc(u.ip)}</small><br>${act(u.user, 'approve', 'Akzeptieren', 'g')} ${act(u.user, 'reject', 'Ablehnen')}</div>`).join('') : '<p class="n">Keine offenen Anträge.</p>'}
<h3>Benutzer</h3><div class="wrap"><table><tr><th>Benutzer</th><th>Status</th><th>Freigegeben</th><th>Zuletzt</th><th>Gerät / Ort</th><th></th></tr>
${rest.sort((a, b) => a.user.localeCompare(b.user)).map(u => `<tr><td><a href="?tage=${days}&user=${encodeURIComponent(u.user)}">${esc(u.user)}</a>${admins().includes(u.user) ? ' (Admin)' : ''}${u.note ? `<br><small class="n">${esc(u.note)}</small>` : ''}</td>
<td>${ST[u.status] || esc(u.status)}${u.env ? ' <small class="n">(fest)</small>' : ''}</td><td>${esc(u.env ? '–' : fmt(u.approved))}</td><td>${esc(fmt(last[u.user] && last[u.user].t))}</td>
<td>${last[u.user] ? esc(device(last[u.user].ua)) + (last[u.user].geo ? ' · ' + esc(last[u.user].geo) : '') : '–'}</td>
<td>${u.env ? '' : (u.status === 'active' ? act(u.user, 'block', 'Sperren', 's') : act(u.user, 'unblock', 'Entsperren', 'g')) + ' ' + act(u.user, 'delete', 'Löschen')}</td></tr>`).join('')}</table></div>
<h3>Zugriffe</h3><p>Zeitraum: ${[1, 7, 14, 30, 90, 180].map(d => `<a href="?tage=${d}${fu ? '&user=' + encodeURIComponent(fu) : ''}">${d} T</a>`).join(' · ')}${fu ? ` · Filter: ${esc(fu)} (<a href="?tage=${days}">alle</a>)` : ''}</p>
<div class="wrap"><table><tr><th>Zeit</th><th>Benutzer</th><th>Ereignis</th><th>Gerät</th><th>Geräte-ID</th><th>IP</th><th>Ort</th><th>Version</th></tr>
${rows.map(r => `<tr><td>${esc(fmt(r.t))}</td><td>${esc(r.user || '–')}</td><td>${EV[r.ev] || esc(r.ev)}${r.by ? ' <small class="n">durch ' + esc(r.by) + '</small>' : ''}${r.msg ? '<br><small class="n">' + esc(r.msg) + '</small>' : ''}</td><td title="${esc(r.ua)}">${esc(device(r.ua))}</td>
<td>${esc((r.dev || '').slice(0, 8))}</td><td>${esc(r.ip)}</td><td>${esc(r.geo)}</td><td>${esc(r.v)}</td></tr>`).join('')}</table></div>
<p class="n">${rows.length} Einträge${keys.length > 600 ? ' (neueste 600)' : ''}. Geräte-ID: zufällige Kennung, die die App beim ersten Start auf dem Gerät speichert. Protokolle werden nach 180 Tagen gelöscht.</p>`);
}

export default async (req, context) => {
  const url = new URL(req.url), p = url.pathname;
  if (!Object.keys(envUsers()).length) return loginPage('Zugang ist noch nicht eingerichtet (APP_USERS fehlt in Netlify).', 503);

  if (p === '/__login' && req.method === 'POST'){
    const f = await req.formData(), u = String(f.get('user') || '').trim().toLowerCase(), pw = String(f.get('password') || '');
    const rec = await getUser(u);
    let ok = false;
    if (rec && rec.env) ok = same(pw, envUsers()[u]);
    else if (rec) ok = same(await pbkdf2(pw, rec.salt), rec.hash);
    if (ok && rec.status === 'active'){
      const exp = String(Math.floor(Date.now() / 1000) + DAYS * 86400);
      await log(context, req, 'login', u);
      return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store',
        'Set-Cookie': `smm_auth=${await cookieOf(u, rec, exp)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` } });
    }
    if (ok && rec.status === 'pending'){ await log(context, req, 'login-wartend', u); return loginPage('Dein Antrag wartet noch auf die Freigabe durch den Administrator.', 401); }
    if (ok && rec.status === 'blocked'){ await log(context, req, 'login-fehler', u); return loginPage('Dieser Zugang ist gesperrt.', 401); }
    await log(context, req, 'login-fehler', u);
    await new Promise(r => setTimeout(r, 1200));   // Bremse gegen Durchprobieren
    return loginPage('Benutzer oder Passwort falsch.', 401);
  }

  if (p === '/__register' && req.method === 'POST'){
    const f = await req.formData(), u = String(f.get('user') || '').trim().toLowerCase(), pw = String(f.get('password') || ''), pw2 = String(f.get('password2') || '');
    const note = String(f.get('note') || '').trim().slice(0, 300);
    if (!/^[a-z0-9._-]{3,30}$/.test(u)) return loginPage('Ungültiger Benutzername.', 400, true);
    if (pw.length < 10 || pw !== pw2) return loginPage('Passwort zu kurz oder nicht identisch.', 400, true);
    if (!note) return loginPage('Bitte angeben, wer du bist.', 400, true);
    if (await getUser(u)) return loginPage('Dieser Benutzername ist bereits vergeben.', 409, true);
    const all = await listUsers();
    if (all.filter(x => x.status === 'pending').length >= 25) return loginPage('Zu viele offene Anträge – bitte später nochmals versuchen.', 429, true);
    const salt = crypto.randomUUID();
    await ustore().setJSON(u, { user: u, status: 'pending', salt, hash: await pbkdf2(pw, salt), note, created: new Date().toISOString(),
      ua: req.headers.get('user-agent') || '', ip: context.ip || '', geo: context.geo ? [context.geo.city, context.geo.country && context.geo.country.code].filter(Boolean).join(', ') : '' });
    await log(context, req, 'antrag', u);
    return loginPage('Antrag eingereicht. Du kannst dich anmelden, sobald der Administrator den Zugang freigegeben hat.', 200);
  }

  const user = await whoami(req);
  if (p === '/__logout'){
    if (user) await log(context, req, 'logout', user);
    return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': 'smm_auth=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' } });
  }
  if (!user){
    if (p.startsWith('/.netlify/functions/') || p === '/__ping')
      return new Response(JSON.stringify({ error: 'Nicht angemeldet' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    return loginPage('', 401);
  }
  const isAdmin = admins().includes(user);

  if (p === '/__log' && req.method === 'POST'){
    let list = []; try { list = JSON.parse((await req.text()).slice(0, 8000)); } catch(err){}
    for (const it of (Array.isArray(list) ? list : []).slice(0, 10))
      await log(context, req, it.ev === 'absturz' ? 'absturz' : 'fehler', user, { v: String(it.v || '').slice(0, 12), msg: String(it.msg || '').slice(0, 600) + (it.safe ? ' [sicherer Modus]' : '') });
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
  }
  if (p === '/__ping'){
    await log(context, req, url.searchParams.get('ev') === 'start' ? 'start' : 'ping', user, { dev: (url.searchParams.get('dev') || '').slice(0, 40), v: (url.searchParams.get('v') || '').slice(0, 12) });
    let pending = 0;
    if (isAdmin) pending = (await listUsers()).filter(x => x.status === 'pending').length;
    const set = await getSettings();
    return new Response(JSON.stringify({ user, admin: isAdmin, pending, shv: !!set.shv }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  if (p === '/__admin'){
    if (!isAdmin) return shell('Kein Zugriff', '<p>Nur für Administratoren. <a href="/">Zur App</a></p>', 403);
    if (req.method === 'POST'){
      const f = await req.formData(), u = String(f.get('u') || '').toLowerCase(), a = String(f.get('act') || ''), st = ustore();
      if (a === 'settings'){
        const shv = f.get('shv') === '1';
        await getStore('settings').setJSON('app', { shv, by: user, at: new Date().toISOString() });
        await log(context, req, shv ? 'shv-ein' : 'shv-aus', user, { by: user });
        return adminPage(url, user, shv ? 'SHV-Daten sind freigegeben.' : 'SHV-Daten sind gesperrt.');
      }
      const rec = envUsers()[u] ? null : await st.get(u, { type: 'json' }).catch(() => null);
      let msg = '';
      if (!rec) msg = 'Benutzer nicht gefunden oder fest hinterlegt.';
      else if (a === 'approve' || a === 'unblock'){ rec.status = 'active'; if (a === 'approve') rec.approved = new Date().toISOString(); await st.setJSON(u, rec); await log(context, req, a === 'approve' ? 'freigabe' : 'entsperrt', u, { by: user }); msg = `${u} ist freigegeben.`; }
      else if (a === 'block'){ rec.status = 'blocked'; await st.setJSON(u, rec); await log(context, req, 'gesperrt', u, { by: user }); msg = `${u} ist gesperrt.`; }
      else if (a === 'reject' || a === 'delete'){ await st.delete(u); await log(context, req, a === 'reject' ? 'abgelehnt' : 'geloescht', u, { by: user }); msg = `${u} wurde ${a === 'reject' ? 'abgelehnt' : 'gelöscht'}.`; }
      return adminPage(url, user, msg);
    }
    return adminPage(url, user, '');
  }

  const res = await context.next();
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
};
