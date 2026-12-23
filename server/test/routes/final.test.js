import { makeFinalReview, makeChecking } from '../helpers/flow.js';

const sign = async (t, agent = t.manager, body = {}) => {
  const cur = await t.get(t.pl.id);
  return agent.post(`/api/packing-lists/${t.pl.id}/sign-final`).send({ version: cur.version, ...body });
};

test('sign-final fora de final_review → 409', async () => {
  const t = await makeChecking();
  expect((await sign(t)).status).toBe(409);
});

test('só manager assina o final', async () => {
  const t = await makeFinalReview();
  expect((await sign(t, t.checker)).status).toBe(403);
});

test('sign-final completa, atualiza o carrier e grava os dois PDFs no storage', async () => {
  const t = await makeFinalReview();
  const res = await sign(t, t.manager, { freightCarrier: 'StarTrack' });
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('completed');
  expect(res.body.freightCarrier).toBe('StarTrack');
  expect(res.body.signatures.final).toMatchObject({ name: 'Pamela' });
  const { pallets, general } = res.body.documents;
  expect(pallets.key).toMatch(/\/pallets\.pdf$/);
  expect((await t.storage.get(pallets.key)).subarray(0, 4).toString()).toBe('%PDF');
  expect((await t.storage.get(general.key)).subarray(0, 4).toString()).toBe('%PDF');
});

test('PDF antes de completed → 409; depois → application/pdf', async () => {
  const t = await makeFinalReview();
  expect((await t.manager.get(`/api/packing-lists/${t.pl.id}/pdf/general`)).status).toBe(409);
  await sign(t);
  const res = await t.manager.get(`/api/packing-lists/${t.pl.id}/pdf/pallets`).buffer(true);
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toBe('application/pdf');
});

test('Send to Teams posta o card e registra o evento', async () => {
  const posted = [];
  const t = await makeFinalReview({ teams: { post: async (c) => posted.push(c) } });
  await sign(t);
  const res = await t.manager.post(`/api/packing-lists/${t.pl.id}/teams`).send({});
  expect(res.status).toBe(200);
  expect(posted).toHaveLength(1);
  expect(JSON.stringify(posted[0])).toContain('Guilherme');
  expect(res.body.events.at(-1).type).toBe('teams_sent');
});

test('webhook falha → 502 teams_failed e continua completed', async () => {
  const t = await makeFinalReview({ teams: { post: async () => { throw new Error('HTTP 500'); } } });
  await sign(t);
  const res = await t.manager.post(`/api/packing-lists/${t.pl.id}/teams`).send({});
  expect(res.status).toBe(502);
  expect(res.body.error).toBe('teams_failed');
  expect((await t.get(t.pl.id)).status).toBe('completed');
});

test('reopen por assistant → 403; por manager volta para assembling e invalida as assinaturas', async () => {
  const t = await makeFinalReview();
  await sign(t);
  expect((await t.assistant.post(`/api/packing-lists/${t.pl.id}/reopen`).send({ reason: 'x' })).status).toBe(403);
  t.clock.advance(60000);
  const res = await t.manager.post(`/api/packing-lists/${t.pl.id}/reopen`).send({ reason: 'Customer changed PO' });
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('assembling');
  expect(res.body.signatures).toEqual({ assembly: null, check: null, dispatch: null, final: null });
});

test('reopen sem motivo → 400', async () => {
  const t = await makeFinalReview();
  await sign(t);
  expect((await t.manager.post(`/api/packing-lists/${t.pl.id}/reopen`).send({})).status).toBe(400);
});

test('sign-final grava o endereço de entrega atualizado pelo manager', async () => {
  const t = await makeFinalReview();
  const shipTo = { company: 'ODE TOLL DC', address1: '1 Dock Road', city: 'Truganina', province: 'VIC', zip: '3029' };
  const res = await sign(t, t.manager, { freightCarrier: 'TFM', shipTo });
  expect(res.status).toBe(200);
  expect(res.body.shipTo).toMatchObject(shipTo);
});
