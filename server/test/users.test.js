import { makeTestApp } from './helpers/app.js';

test('admin cria usuário e pin_hash não aparece', async () => {
  const { as } = await makeTestApp();
  const admin = await as('admin');
  const res = await admin.post('/api/users').send({ name: 'Mia', role: 'assistant', pin: '555555' });
  expect(res.status).toBe(201);
  expect(res.body).toEqual({ id: expect.any(String), name: 'Mia', role: 'assistant', active: true, locked: false, pinLength: 6 });
  const list = await admin.get('/api/users');
  expect(JSON.stringify(list.body)).not.toContain('pin_hash');
  expect(JSON.stringify(list.body)).not.toContain('$2');
});

test('assistant recebe 403 em POST /api/users', async () => {
  const { as } = await makeTestApp();
  const a = await as('assistant');
  expect((await a.post('/api/users').send({ name: 'X', role: 'assistant', pin: '5555' })).status).toBe(403);
});

test('manager não pode trocar papel', async () => {
  const { as, users } = await makeTestApp();
  const m = await as('manager');
  expect((await m.patch(`/api/users/${users.assistant.id}`).send({ role: 'admin' })).status).toBe(403);
});

test('sem login é 401', async () => {
  const { app } = await makeTestApp();
  const request = (await import('supertest')).default;
  expect((await request(app).get('/api/users')).status).toBe(401);
});

test('nome repetido é 409', async () => {
  const { as } = await makeTestApp();
  const admin = await as('admin');
  expect((await admin.post('/api/users').send({ name: 'Jack', role: 'assistant', pin: '555555' })).status).toBe(409);
});

test('admin renomeia um usuário; nome repetido é 409; vazio é 400', async () => {
  const { as, users } = await makeTestApp();
  const admin = await as('admin');
  const res = await admin.patch(`/api/users/${users.assistant.id}`).send({ name: '  Mari ' });
  expect(res.status).toBe(200);
  expect(res.body.name).toBe('Mari');
  expect((await admin.get('/api/auth/users')).body.map((u) => u.name)).toContain('Mari');
  expect((await admin.patch(`/api/users/${users.assistant.id}`).send({ name: 'Pamela' })).status).toBe(409);
  expect((await admin.patch(`/api/users/${users.assistant.id}`).send({ name: '   ' })).status).toBe(400);
});

test('gerente não renomeia', async () => {
  const { as, users } = await makeTestApp();
  const manager = await as('manager');
  expect((await manager.patch(`/api/users/${users.assistant.id}`).send({ name: 'Mari' })).status).toBe(403);
});
