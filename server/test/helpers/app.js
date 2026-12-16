import request from 'supertest';
import { makeTestDb } from './test-db.js';
import { createApp } from '../../src/app.js';
import { createUser } from '../../src/auth/pin.js';

export function fakeClock(iso = '2026-12-09T23:00:00Z') {
  let t = new Date(iso).getTime();
  return { now: () => new Date(t), advance: (ms) => { t += ms; } };
}

export async function makeTestApp(extra = {}) {
  const db = extra.db ?? await makeTestDb();
  const clock = extra.clock ?? fakeClock();
  const app = createApp({ db, clock, ...extra });
  const users = {
    admin: await createUser(db, { name: 'Fab', role: 'admin', pin: '1111' }),
    manager: await createUser(db, { name: 'Pamela', role: 'manager', pin: '2222' }),
    assistant: await createUser(db, { name: 'Jack', role: 'assistant', pin: '3333' }),
    checker: await createUser(db, { name: 'Guilherme', role: 'checker', pin: '4444' }),
  };
  const pins = { admin: '1111', manager: '2222', assistant: '3333', checker: '4444' };
  async function as(role) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ name: users[role].name, pin: pins[role] });
    if (res.status !== 200) throw new Error(`login failed for ${role}: ${res.status}`);
    return agent;
  }
  return { app, db, clock, users, as };
}
