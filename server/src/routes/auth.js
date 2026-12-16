import { Router } from 'express';
import { z } from 'zod';
import { verifyLogin, PIN_RE } from '../auth/pin.js';
import { COOKIE, createSession, cookieOptions, requireUser } from '../auth/session.js';
import { HttpError } from '../http.js';

const loginSchema = z.object({ name: z.string().trim().min(1).max(60), pin: z.string().regex(PIN_RE) });

export function authRoutes({ db, clock }) {
  const r = Router();

  r.post('/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'invalid_input');
    const now = clock.now();
    const out = await verifyLogin(db, { ...parsed.data, now });
    if (!out.ok) return res.status(out.status).json(out.body);
    const sid = await createSession(db, out.user.id, now);
    res.cookie(COOKIE, sid, cookieOptions());
    res.json(out.user);
  });

  r.post('/logout', async (req, res) => {
    if (req.sessionId) await db.query('delete from sessions where id = $1', [req.sessionId]);
    res.clearCookie(COOKIE, cookieOptions());
    res.json({ ok: true });
  });

  r.get('/me', requireUser, (req, res) => res.json(req.user));

  return r;
}
