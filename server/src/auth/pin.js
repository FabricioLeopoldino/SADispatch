import bcrypt from 'bcryptjs';

export const MAX_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60 * 1000;
// Logging in accepts the old 4-digit PINs; every PIN set from now on has 6 digits.
export const PIN_RE = /^(\d{4}|\d{6})$/;
export const NEW_PIN_RE = /^\d{6}$/;

const COST = process.env.NODE_ENV === 'test' ? 4 : 10;
export const hashPin = (pin) => bcrypt.hash(pin, COST);

export async function createUser(db, { name, role, pin }) {
  const { rows } = await db.query(
    'insert into users (name, role, pin_hash, pin_length) values ($1, $2, $3, $4) returning id, name, role, active',
    [name, role, await hashPin(pin), pin.length],
  );
  return rows[0];
}

// Compared against when the name is unknown, so a wrong name takes as long as a wrong PIN.
const DUMMY_HASH = bcrypt.hashSync('000000', COST);
const INVALID = { ok: false, status: 401, body: { error: 'invalid_login' } };

// Login by typed name + PIN. A wrong name and a wrong PIN get the same answer, so the screen gives nothing away.
// Returns { ok: true, user } | { ok: false, status, body }.
export async function verifyLogin(db, { name, pin, now }) {
  const { rows } = await db.query(
    'select * from users where active and lower(trim(name)) = lower($1) order by (name = $1) desc', [String(name ?? '').trim()]);
  const user = rows.length === 1 || (rows[0] && rows[0].name === String(name).trim()) ? rows[0] : null;
  if (!user) {
    await bcrypt.compare(pin, DUMMY_HASH);
    return INVALID;
  }
  if (user.locked_until && new Date(user.locked_until) > now) {
    return { ok: false, status: 423, body: { error: 'locked', until: new Date(user.locked_until).toISOString() } };
  }
  if (await bcrypt.compare(pin, user.pin_hash)) {
    await db.query('update users set failed_attempts = 0, locked_until = null where id = $1', [user.id]);
    return { ok: true, user: { id: user.id, name: user.name, role: user.role } };
  }
  const attempts = (user.locked_until ? 0 : user.failed_attempts) + 1;
  if (attempts >= MAX_ATTEMPTS) {
    const until = new Date(now.getTime() + LOCK_MS);
    await db.query('update users set failed_attempts = 0, locked_until = $2 where id = $1', [user.id, until]);
    return { ok: false, status: 423, body: { error: 'locked', until: until.toISOString() } };
  }
  await db.query('update users set failed_attempts = $2, locked_until = null where id = $1', [user.id, attempts]);
  return INVALID;
}
