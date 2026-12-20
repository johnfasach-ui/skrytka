const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const { redis, sha256, setSessionCookie, clearSessionCookie, json, readBody } = require('../lib/redis');
const ITER = 250000;

function validEmail(email) { return typeof email === 'string' && email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
function passwordHash(password, salt) { return scrypt(password, Buffer.from(salt, 'base64'), 64, { N: 16384, r: 8, p: 1 }).then(x => x.toString('hex')); }
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = await readBody(req);
    const action = body.action;
    if (action === 'logout') { const c = String(req.headers.cookie || '').match(/(?:^|;\s*)skrytka_session=([^;]+)/); if (c) await redis(['DEL', `skrytka:session:${sha256(decodeURIComponent(c[1]))}`]); clearSessionCookie(res); return json(res, 200, { ok: true }); }
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!validEmail(email) || password.length < 8 || password.length > 200) return json(res, 400, { error: 'Podaj poprawny e-mail i hasło (minimum 8 znaków).' });
    const accountKey = `skrytka:account:${sha256(email)}`;
    let account = await redis(['GET', accountKey]);
    if (action === 'register') {
      if (account) return json(res, 409, { error: 'Konto z tym adresem już istnieje. Wybierz „Zaloguj”.' });
      const userId = crypto.randomBytes(16).toString('hex');
      const salt = crypto.randomBytes(16).toString('base64');
      const hash = await passwordHash(password, salt);
      const record = JSON.stringify({ userId, email, salt, hash, created: Date.now() });
      const created = await redis(['SET', accountKey, record, 'NX']);
      if (created !== 'OK') return json(res, 409, { error: 'Konto z tym adresem już istnieje. Wybierz „Zaloguj”.' });
      account = record;
    } else if (action === 'login') {
      if (!account) { await passwordHash(password, crypto.randomBytes(16).toString('base64')); return json(res, 401, { error: 'Nieprawidłowy e-mail lub hasło.' }); }
      account = JSON.parse(account);
      const candidate = await passwordHash(password, account.salt);
      const a = Buffer.from(candidate, 'hex'), b = Buffer.from(account.hash, 'hex');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json(res, 401, { error: 'Nieprawidłowy e-mail lub hasło.' });
    } else return json(res, 400, { error: 'Nieznana operacja.' });
    if (typeof account === 'string') account = JSON.parse(account);
    const token = crypto.randomBytes(32).toString('base64url');
    await redis(['SET', `skrytka:session:${sha256(token)}`, JSON.stringify({ userId: account.userId, email: account.email }), 'EX', 28800]);
    setSessionCookie(res, token);
    return json(res, 200, { ok: true, userId: account.userId, salt: account.salt, iter: ITER });
  } catch (error) {
    console.error('auth error:', error.message, error.detail || '');
    const hints = { missing_env: 'Na serwerze brakuje zmiennych środowiskowych Upstash (po dodaniu zrób Redeploy).', bad_url: 'Adres bazy w Vercel to adres Redis. Potrzebny jest adres REST (https://….upstash.io).', bad_token: 'Upstash odrzucił token. Wklej token zapisu (nie Read-Only) z zakładki REST API.', unreachable: 'Serwer nie może połączyć się z adresem bazy. Sprawdź UPSTASH_REDIS_REST_URL.', db_error: 'Upstash zwrócił błąd. Sprawdź adres i token w Vercel.' };
    return json(res, 500, { error: hints[error.code] || 'Błąd serwera lub połączenia z bazą danych.' });
  }
};
