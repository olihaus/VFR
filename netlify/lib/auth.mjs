// Gemeinsame Prüfung des Anmelde-Cookies für die Netlify Functions (Node) – gleiche Logik wie edge-functions/auth.js
import { getStore } from '@netlify/blobs';
const enc = new TextEncoder();
const secret = () => process.env.APP_SECRET || process.env.APP_USERS || '';
function envUsers(){
  const raw = (process.env.APP_USERS || '').trim(), out = {};
  if (!raw) return out;
  if (raw.startsWith('{')){ try { for (const [k, v] of Object.entries(JSON.parse(raw))) out[k.toLowerCase()] = String(v); } catch(e){} return out; }
  for (const part of raw.split(';')){ const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1); }
  return out;
}
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(key, msg){
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
async function getUser(u){
  const e = envUsers()[u];
  if (e) return { status: 'active', key: 'env:' + e };
  const r = await getStore('users').get(u, { type: 'json' }).catch(() => null);
  return r ? { status: r.status, key: 'h:' + r.hash } : null;
}
export async function authorized(req){
  const m = /(?:^|;\s*)smm_auth=([^;]+)/.exec(req.headers.get('cookie') || '');
  if (!m) return null;
  const [u, exp, sig] = decodeURIComponent(m[1]).split('|');
  if (!u || !exp || !sig || Number(exp) < Date.now() / 1000) return null;
  const rec = await getUser(u);
  if (!rec || rec.status !== 'active') return null;
  return sig === await hmac(rec.key + '|' + secret(), u + '|' + exp) ? u : null;
}
export const denied = () => new Response(JSON.stringify({ error: 'Nicht angemeldet' }), { status: 401, headers: { 'Content-Type': 'application/json' } });

export const settings = async () => (await getStore('settings').get('app', { type: 'json' }).catch(() => null)) || { shv: false };
