import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createDb } from '../../src/db/pool.js';
import { migrate } from '../../src/db/migrate.js';

let template; // migrated data dir, built once per worker

export async function makeTestDb() {
  if (!template) {
    const seed = await PGlite.create({ extensions: { pgcrypto } });
    await migrate(createDb(seed));
    template = await seed.dumpDataDir('none');
    await seed.close();
  }
  const lite = await PGlite.create({ extensions: { pgcrypto }, loadDataDir: template });
  return createDb(lite);
}
