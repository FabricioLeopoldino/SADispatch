import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDb } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { buildDeps } from './deps.js';
import { startDbKeepalive } from './jobs/db-keepalive.js';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
await migrate(db);
const deps = buildDeps(env, { db });
const staticDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
const app = createApp({ ...deps, staticDir });
startDbKeepalive({ db });
app.listen(env.PORT, () => {
  console.log(`packing-list listening on ${env.PORT}`);
  console.log(`shopify: ${deps.shopify ? 'on' : 'OFF'} · storage: ${env.SHAREPOINT_DRIVE_ID ? 'SharePoint' : 'local disk'} · teams: ${deps.teams ? 'on' : 'OFF'}`);
});
