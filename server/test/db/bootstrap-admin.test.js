import { describe, it, expect } from 'vitest';
import { makeTestDb } from '../helpers/test-db.js';
import { bootstrapAdmin } from '../../src/db/bootstrap-admin.js';
import { createUser } from '../../src/auth/pin.js';

describe('bootstrapAdmin', () => {
  it('creates the first admin when the database has no users', async () => {
    const db = await makeTestDb();
    const out = await bootstrapAdmin(db, { name: 'Fab', pin: '1234' });
    expect(out.created).toBe(true);
    const { rows } = await db.query('select name, role from users');
    expect(rows).toEqual([{ name: 'Fab', role: 'admin' }]);
  });

  it('does nothing when users already exist', async () => {
    const db = await makeTestDb();
    await createUser(db, { name: 'Pamela', role: 'manager', pin: '2222' });
    const out = await bootstrapAdmin(db, { name: 'Fab', pin: '1234' });
    expect(out.created).toBe(false);
    const { rows } = await db.query('select count(*)::int as n from users');
    expect(rows[0].n).toBe(1);
  });

  it('does nothing when name or PIN is missing or the PIN is not 4 digits', async () => {
    const db = await makeTestDb();
    expect((await bootstrapAdmin(db, {})).created).toBe(false);
    expect((await bootstrapAdmin(db, { name: 'Fab', pin: '12' })).created).toBe(false);
    const { rows } = await db.query('select count(*)::int as n from users');
    expect(rows[0].n).toBe(0);
  });
});
