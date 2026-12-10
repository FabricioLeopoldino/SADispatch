// Usage: npm run seed:admin -w server -- --name "Fab" --pin 1234
import { parseArgs } from 'node:util';
import { createDb } from './pool.js';
import { migrate } from './migrate.js';
import { createUser, PIN_RE } from '../auth/pin.js';

const { values } = parseArgs({ options: { name: { type: 'string' }, pin: { type: 'string' } } });
if (!values.name || !PIN_RE.test(values.pin ?? '')) {
  console.error('Usage: --name "Name" --pin 1234 (4 digits)');
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL);
await migrate(db);
const user = await createUser(db, { name: values.name, role: 'admin', pin: values.pin });
console.log(`Admin created: ${user.name} (${user.id})`);
await db.end();
