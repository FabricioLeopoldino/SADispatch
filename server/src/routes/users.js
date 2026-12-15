import { Router } from 'express';
import { z } from 'zod';
import { hashPin, NEW_PIN_RE } from '../auth/pin.js';
import { requireRole } from '../auth/session.js';
import { HttpError } from '../http.js';

const ROLES = ['assistant', 'checker', 'manager', 'admin'];
const createSchema = z.object({ name: z.string().trim().min(1).max(60), role: z.enum(ROLES), pin: z.string().regex(NEW_PIN_RE) });
const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  role: z.enum(ROLES).optional(),
  pin: z.string().regex(NEW_PIN_RE).optional(),
  active: z.boolean().optional(),
  unlock: z.boolean().optional(),
});

const view = (u, now) => ({
  id: u.id, name: u.name, role: u.role, active: u.active, pinLength: u.pin_length,
  locked: Boolean(u.locked_until && new Date(u.locked_until) > now),
});

export function userRoutes({ db, clock }) {
  const r = Router();

  r.get('/', requireRole('manager'), async (_req, res) => {
    const { rows } = await db.query('select * from users order by name');
    res.json(rows.map((u) => view(u, clock.now())));
  });

  r.post('/', requireRole(), async (req, res) => {
    const body = createSchema.parse(req.body);
    const { rows } = await db.query(
      'insert into users (name, role, pin_hash, pin_length) values ($1, $2, $3, $4) returning *',
      [body.name, body.role, await hashPin(body.pin), body.pin.length],
    );
    res.status(201).json(view(rows[0], clock.now()));
  });

  r.patch('/:id', requireRole('manager'), async (req, res) => {
    const body = patchSchema.parse(req.body);
    const onlyUnlock = Object.keys(body).every((k) => k === 'unlock');
    if (req.user.role !== 'admin' && !onlyUnlock) throw new HttpError(403, 'forbidden');
    const { rows: found } = await db.query('select * from users where id = $1', [req.params.id]);
    if (!found[0]) throw new HttpError(404, 'not_found');
    if (body.name) await db.query('update users set name = $2 where id = $1', [req.params.id, body.name]);
    if (body.role) await db.query('update users set role = $2 where id = $1', [req.params.id, body.role]);
    if (body.pin) await db.query('update users set pin_hash = $2, pin_length = $3 where id = $1', [req.params.id, await hashPin(body.pin), body.pin.length]);
    if (body.active !== undefined) {
      await db.query('update users set active = $2 where id = $1', [req.params.id, body.active]);
      if (!body.active) await db.query('delete from sessions where user_id = $1', [req.params.id]);
    }
    if (body.unlock) await db.query('update users set failed_attempts = 0, locked_until = null where id = $1', [req.params.id]);
    const { rows } = await db.query('select * from users where id = $1', [req.params.id]);
    res.json(view(rows[0], clock.now()));
  });

  return r;
}
