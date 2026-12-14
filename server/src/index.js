import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDb } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { bootstrapAdmin } from './db/bootstrap-admin.js';
import { buildDeps } from './deps.js';
import { parseAllowedIps } from './network.js';
import { startDbKeepalive } from './jobs/db-keepalive.js';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
await migrate(db);
const boot = await bootstrapAdmin(db, { name: env.BOOTSTRAP_ADMIN_NAME, pin: env.BOOTSTRAP_ADMIN_PIN });
if (boot.created) console.log(`first admin created: ${boot.user.name} — remove BOOTSTRAP_ADMIN_PIN from the environment now`);
const deps = buildDeps(env, { db });
const staticDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
const allowedIps = parseAllowedIps(env.ALLOWED_IPS);
const app = createApp({ ...deps, staticDir, allowedIps });
startDbKeepalive({ db });
app.listen(env.PORT, () => {
  console.log(`packing-list listening on ${env.PORT}`);
  console.log(`shopify: ${deps.shopify ? 'on' : 'OFF'} · storage: ${deps.storage?.kind ?? 'sharepoint'} · teams: ${deps.teams ? 'on' : 'OFF'}`);
  console.log(allowedIps.length ? `network: only ${allowedIps.join(', ')}` : 'network: open to any IP (set ALLOWED_IPS to restrict)');
});
