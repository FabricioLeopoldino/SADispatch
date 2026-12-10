import { makeTestDb } from '../helpers/test-db.js';
import { migrate } from '../../src/db/migrate.js';

const TABLES = ['users', 'sessions', 'settings', 'packing_lists', 'order_snapshots', 'order_lines',
  'pallets', 'pallet_items', 'partial_cartons', 'photos', 'line_checks', 'events'];

test('migrate roda duas vezes sem erro e cria as 12 tabelas', async () => {
  const db = await makeTestDb();
  await migrate(db);
  const { rows } = await db.query(
    "select table_name from information_schema.tables where table_schema = 'public'");
  const names = rows.map((r) => r.table_name);
  for (const t of TABLES) expect(names).toContain(t);
});

test('unique (pallet_id, sha256) recusa foto repetida', async () => {
  const db = await makeTestDb();
  const pl = (await db.query("insert into packing_lists (status) values ('assembling') returning id")).rows[0];
  const pa = (await db.query('insert into pallets (packing_list_id, position) values ($1, 1) returning id', [pl.id])).rows[0];
  const ins = () => db.query("insert into photos (pallet_id, storage_key, sha256, bytes) values ($1, 'k', 'abc', 1)", [pa.id]);
  await ins();
  await expect(ins()).rejects.toThrow();
});
