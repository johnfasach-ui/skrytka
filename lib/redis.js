const crypto = require('crypto');

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value.replace(/^['"\s]+|['"\s]+$/g, '');
  }
  const e = new Error(`Missing environment variable: ${names[0]}`); e.code = 'missing_env'; e.detail = names[0]; throw e;
}
async function redis(args) {
  let url = env('UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'UPSTASH_REST_URL').replace(/\/+$/, '');
  const token = env('UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_TOKEN', 'UPSTASH_REST_TOKEN');
  if (/^rediss?:\/\//i.test(url)) { const e = new Error('Redis protocol URL'); e.code = 'bad_url'; throw e; }
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  let response;
  try {
    new URL(url);
    response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    });
  } catch (err) { const e = new Error('Cannot reach database host'); e.code = 'unreachable'; e.detail = String(err && err.message || err).slice(0, 100); throw e; }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) {
    const e = new Error('Database request failed'); e.code = (response.status === 401 || response.status === 403) ? 'bad_token' : 'db_error';
    e.detail = `HTTP ${response.status}${result.error ? ': ' + String(result.error).slice(0, 120) : ''}`; throw e;
  }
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
function envReport() {
  const u = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const t = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  return { hasUrl: !!u, urlStart: u.replace(/^['"\s]+/, '').slice(0, 8), hasToken: !!t, tokenLength: t.length };
}
module.exports = { envReport, redis, sha256, session, setSessionCookie, clearSessionCookie, json, readBody };
