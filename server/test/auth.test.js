import request from 'supertest';
import { makeTestApp } from './helpers/app.js';

test('PIN correto loga e /me devolve o usuário', async () => {
  const { as } = await makeTestApp();
  const agent = await as('manager');
  const me = await agent.get('/api/auth/me');
  expect(me.body).toEqual({ id: expect.any(String), name: 'Pamela', role: 'manager' });
});

test('a tela de login não lista mais os nomes de ninguém', async () => {
  const { app } = await makeTestApp();
  expect((await request(app).get('/api/auth/users')).status).toBe(404);
});

test('login com nome digitado: sem diferença de maiúsculas e espaços', async () => {
  const { app } = await makeTestApp();
  const res = await request(app).post('/api/auth/login').send({ name: '  pamela ', pin: '2222' });
  expect(res.status).toBe(200);
  expect(res.body.name).toBe('Pamela');
});

test('nome inexistente e PIN errado dão exatamente a mesma resposta', async () => {
  const { app } = await makeTestApp();
  const unknown = await request(app).post('/api/auth/login').send({ name: 'Nobody', pin: '9999' });
  const wrong = await request(app).post('/api/auth/login').send({ name: 'Pamela', pin: '9999' });
  expect(unknown.status).toBe(401);
  expect(wrong.status).toBe(401);
  expect(unknown.body).toEqual({ error: 'invalid_login' });
  expect(wrong.body).toEqual({ error: 'invalid_login' });
});

test.each(['123', '12345', 'abcd'])('PIN %s é 400', async (pin) => {
  const { app, users } = await makeTestApp();
  const res = await request(app).post('/api/auth/login').send({ name: 'Pamela', pin });
  expect(res.status).toBe(400);
});

test('5 erros bloqueiam por 15 min e o 6º, mesmo correto, é 423', async () => {
  const { app, users, clock } = await makeTestApp();
  let res;
  for (let i = 0; i < 5; i++) res = await request(app).post('/api/auth/login').send({ name: 'Pamela', pin: '9999' });
  expect(res.status).toBe(423);
  const blocked = await request(app).post('/api/auth/login').send({ name: 'Pamela', pin: '2222' });
  expect(blocked.status).toBe(423);
  clock.advance(15 * 60 * 1000 + 1000);
  const ok = await request(app).post('/api/auth/login').send({ name: 'Pamela', pin: '2222' });
  expect(ok.status).toBe(200);
});

test('PIN errado conta tentativa mesmo sem dizer quantas faltam', async () => {
  const { app } = await makeTestApp();
  for (let i = 0; i < 4; i++) expect((await request(app).post('/api/auth/login').send({ name: 'Pamela', pin: '9999' })).status).toBe(401);
  expect((await request(app).post('/api/auth/login').send({ name: 'Pamela', pin: '9999' })).status).toBe(423);
});

test('manager desbloqueia um usuário', async () => {
  const { app, users, as } = await makeTestApp();
  for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').send({ name: 'Jack', pin: '9999' });
  const mgr = await as('manager');
  expect((await mgr.patch(`/api/users/${users.assistant.id}`).send({ unlock: true })).status).toBe(200);
  const ok = await request(app).post('/api/auth/login').send({ name: 'Jack', pin: '3333' });
  expect(ok.status).toBe(200);
});

test('sessão expira após 5 min parada e renova com uso', async () => {
  const { as, clock } = await makeTestApp();
  const agent = await as('checker');
  clock.advance(4 * 60 * 1000);
  expect((await agent.get('/api/auth/me')).status).toBe(200);
  clock.advance(4 * 60 * 1000);
  expect((await agent.get('/api/auth/me')).status).toBe(200);
  clock.advance(5 * 60 * 1000 + 1000);
  expect((await agent.get('/api/auth/me')).status).toBe(401);
});

test('logout encerra a sessão', async () => {
  const { as } = await makeTestApp();
  const agent = await as('checker');
  await agent.post('/api/auth/logout');
  expect((await agent.get('/api/auth/me')).status).toBe(401);
});

test('usuário inativo não loga', async () => {
  const { app, users, as } = await makeTestApp();
  const admin = await as('admin');
  await admin.patch(`/api/users/${users.assistant.id}`).send({ active: false });
  const res = await request(app).post('/api/auth/login').send({ name: 'Jack', pin: '3333' });
  expect(res.status).toBe(401);
});
