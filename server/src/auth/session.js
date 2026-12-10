import { HttpError } from '../http.js';

export const COOKIE = 'pl_session';
export const IDLE_MS = 5 * 60 * 1000;
const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function createSession(db, userId, now) {
  const { rows } = await db.query(
    'insert into sessions (user_id, expires_at, last_seen_at) values ($1, $2, $3) returning id',
    [userId, new Date(now.getTime() + IDLE_MS), now],
  );
  return rows[0].id;
}

export function cookieOptions() {
  return { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };
}

// Loads req.user from the session cookie and slides the idle window.
export function sessionMiddleware({ db, clock }) {
  return async (req, _res, next) => {
    const id = req.cookies?.[COOKIE];
    if (!id || !UUID_RE.test(id)) return next();
    const now = clock.now();
    const { rows } = await db.query(
      `select s.id, u.id as user_id, u.name, u.role
         from sessions s join users u on u.id = s.user_id
        where s.id = $1 and s.expires_at > $2 and u.active`,
      [id, now],
    );
    if (rows[0]) {
      req.sessionId = rows[0].id;
      req.user = { id: rows[0].user_id, name: rows[0].name, role: rows[0].role };
      await db.query('update sessions set last_seen_at = $2, expires_at = $3 where id = $1',
        [id, now, new Date(now.getTime() + IDLE_MS)]);
    }
    next();
  };
}

export function requireUser(req, _res, next) {
  if (!req.user) throw new HttpError(401, 'not_logged_in');
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) throw new HttpError(401, 'not_logged_in');
  if (req.user.role !== 'admin' && !roles.includes(req.user.role)) throw new HttpError(403, 'forbidden');
  next();
};
