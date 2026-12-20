const crypto = require('crypto');

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value.replace(/^['"]|['"]$/g, '').trim();
}
async function redis(args) {
  const url = env('UPSTASH_REDIS_REST_URL').replace(/\/+$/, '');
  const token = env('UPSTASH_REDIS_REST_TOKEN');
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) throw new Error('Database request failed');
  return result.result;
}
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf('='); return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
  }));
}
async function session(req) {
  const token = cookies(req).skrytka_session;
  if (!token) return null;
  const raw = await redis(['GET', `skrytka:session:${sha256(token)}`]);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `skrytka_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=28800`);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'skrytka_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
}
function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
  if (typeof req.body === 'string') { try { return Promise.resolve(JSON.parse(req.body || '{}')); } catch { return Promise.reject(new Error('Invalid JSON')); } }
  return new Promise((resolve, reject) => {
    let raw = ''; req.on('data', chunk => { raw += chunk; if (raw.length > 150000) reject(new Error('Request too large')); });
    req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
module.exports = { redis, sha256, session, setSessionCookie, clearSessionCookie, json, readBody };
