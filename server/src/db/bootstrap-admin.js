import { createUser, PIN_RE } from '../auth/pin.js';

// First-run helper for hosts without a shell (e.g. Render free): when the
// database has no users and a name + 4-digit PIN are supplied, create the first admin.
export async function bootstrapAdmin(db, { name, pin } = {}) {
  if (!name || !PIN_RE.test(pin ?? '')) return { created: false };
  const { rows } = await db.query('select count(*)::int as n from users');
  if (rows[0].n > 0) return { created: false };
  const user = await createUser(db, { name, role: 'admin', pin });
  return { created: true, user };
}
