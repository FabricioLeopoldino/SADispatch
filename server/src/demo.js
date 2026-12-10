// Try the app without any accounts: in-memory database, sample Stylerunner orders, sample users.
//   npm run build && npm run demo -w server   →   http://localhost:3000
// PINs: Fab (admin) 1111 · Pamela (manager) 2222 · Jack (assistant) 3333 · Guilherme (checker) 4444
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createApp } from './app.js';
import { createDb } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { createUser } from './auth/pin.js';
import { createFakeShopify } from './integrations/shopify.js';
import { createLocalStorage } from './integrations/storage.js';

const shipTo = { name: 'Attn: Manager', company: 'STYLERUNNER DC', address1: '35 Yarrunga Street', address2: 'Entrance 2, Warehouse 5', city: 'Prestons', province: 'NSW', zip: '2170' };
const orders = [
  { orderNumber: '38020', company: 'Stylerunner DC', shipTo, lines: [
    { productName: 'Stylerunner ODE Candle Dawn (240g)', quantity: 200 }, { productName: 'Stylerunner ODE Room Spray Dawn (100ml)', quantity: 380 },
    { productName: 'Stylerunner ODE Reed Diffuser Dawn (200ml)', quantity: 350 }] },
  { orderNumber: '38021', company: 'ODE TOLL DC', shipTo, lines: [
    { productName: 'Stylerunner ODE Candle Dawn (240g)', quantity: 60 }, { productName: 'Stylerunner ODE Room Spray Dawn (100ml)', quantity: 60 },
    { productName: 'Stylerunner ODE Reed Diffuser Dawn (200ml)', quantity: 60 }] },
  { orderNumber: '38024', company: 'STYLERUNNER DC', shipTo, lines: [
    { productName: 'Stylerunner Bespoke Reed Diffuser (200ml)', quantity: 1000 }, { productName: 'Stylerunner Bespoke Candle (240g)', quantity: 30 },
    { productName: 'Stylerunner Bespoke Room Spray (50ml)', quantity: 470 }, { productName: 'Bespoke Fragrance Gift Box', quantity: 620 }] },
];

const db = createDb(await PGlite.create({ extensions: { pgcrypto } }));
await migrate(db);
for (const [name, role, pin] of [['Fab', 'admin', '1111'], ['Pamela', 'manager', '2222'], ['Jack', 'assistant', '3333'], ['Guilherme', 'checker', '4444']]) {
  await createUser(db, { name, role, pin });
}
const app = createApp({
  db,
  shopify: createFakeShopify(orders),
  storage: createLocalStorage(mkdtempSync(path.join(tmpdir(), 'packing-demo-'))),
  teams: { post: async (card) => console.log('[demo] Teams card:', JSON.stringify(card).slice(0, 200), '…') },
  staticDir: fileURLToPath(new URL('../../client/dist', import.meta.url)),
});
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Demo running on http://localhost:${port} — orders 38020, 38021, 38024`));
