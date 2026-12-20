const { redis, session, json, readBody, envReport } = require('../lib/redis');

function validPath(path, userId, isCollection) {
  if (typeof path !== 'string' || path.length > 240) return false;
  const parts = path.split('/');
  if (parts.some(x => !x || x === '.' || x === '..' || !/^[a-zA-Z0-9_-]{1,80}$/.test(x))) return false;
  if (parts[0] !== 'users' || parts[1] !== userId) return false;
  if (isCollection) return parts.length === 3 && parts[2] === 'entries';
  return (parts.length === 4 && parts[2] === 'meta' && parts[3] === 'categories') || (parts.length === 4 && parts[2] === 'entries' && parts[3].length <= 80);
}
function redisKey(path) {
  const parts = path.split('/');
  const isCollection = parts.length === 3;
  const collection = (isCollection ? parts : parts.slice(0, -1)).join(':');
  const field = isCollection ? null : parts[parts.length - 1];
  return { key: `skrytka:${parts[1]}:${collection}`, field };
}
module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET' && req.query && req.query.health === '1') {
      try { await redis(['PING']); return json(res, 200, { ok: true, v: 3 }); }
      catch (e) { return json(res, 503, { ok: false, v: 3, reason: e.code || 'error', detail: e.detail || e.message || '', env: envReport() }); }
    }
    const user = await session(req);
    if (!user) return json(res, 401, { error: 'Sesja wygasła. Zaloguj się ponownie.' });
    if (req.method === 'GET') {
      if (typeof req.query.path === 'string') {
        const path = req.query.path; if (!validPath(path, user.userId, false)) return json(res, 403, { error: 'Niedozwolona ścieżka danych.' });
        const { key, field } = redisKey(path); const raw = await redis(['HGET', key, field]);
        return json(res, 200, { data: raw ? JSON.parse(raw) : null });
      }
      if (typeof req.query.collection === 'string') {
        const path = req.query.collection; if (!validPath(path, user.userId, true)) return json(res, 403, { error: 'Niedozwolona ścieżka danych.' });
        const { key } = redisKey(path); const flat = await redis(['HGETALL', key]); const docs = [];
        for (let i = 0; i + 1 < flat.length; i += 2) { try { docs.push({ id: flat[i], data: JSON.parse(flat[i + 1]) }); } catch {} }
        return json(res, 200, { docs });
      }
      return json(res, 400, { error: 'Brak ścieżki danych.' });
    }
    if (req.method === 'PUT' || req.method === 'DELETE') {
      const body = await readBody(req); const path = body.path;
      if (!validPath(path, user.userId, false)) return json(res, 403, { error: 'Niedozwolona ścieżka danych.' });
      const { key, field } = redisKey(path);
      if (req.method === 'PUT') {
        if (!body.data || typeof body.data !== 'object') return json(res, 400, { error: 'Nieprawidłowe dane.' });
        await redis(['HSET', key, field, JSON.stringify(body.data)]);
      } else await redis(['HDEL', key, field]);
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    console.error('data error:', error.message);
    return json(res, 500, { error: 'Błąd serwera lub połączenia z bazą danych.' });
  }
};
