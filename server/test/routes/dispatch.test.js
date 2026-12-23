import { makeFinalReview, jpeg } from '../helpers/flow.js';

// Final review (new step): after the Review is signed and everything printed, the warehouse wraps,
// labels and photographs the shipment. Two photos are required, notes are optional.
async function reviewed(extra) {
  const t = await makeFinalReview(extra);
  const cur = await t.get(t.pl.id);
  await t.manager.post(`/api/packing-lists/${t.pl.id}/sign-final`).send({ version: cur.version });
  t.finalPhoto = (seed = 'f', agent = t.checker) => agent.post(`/api/packing-lists/${t.pl.id}/dispatch-photos`)
    .attach('photo', jpeg(seed), { filename: `${seed}.jpg`, contentType: 'image/jpeg' });
  t.signDispatch = async (agent = t.checker, body = {}) => {
    const now = await t.get(t.pl.id);
    return agent.post(`/api/packing-lists/${t.pl.id}/sign-dispatch`).send({ version: now.version, ...body });
  };
  return t;
}

test('depois do Review a lista espera a Final review: sem fotos, sem assinatura de dispatch', async () => {
  const t = await reviewed();
  const pl = await t.get(t.pl.id);
  expect(pl.status).toBe('completed');
  expect(pl.dispatchPending).toBe(true);
  expect(pl.dispatchPhotos).toEqual([]);
  expect(pl.signatures.dispatch).toBeNull();
});

test('a fila da Final review mostra só as listas esperando fotos', async () => {
  const t = await reviewed();
  const queue = (await t.checker.get('/api/packing-lists?status=dispatch')).body;
  expect(queue.map((r) => r.id)).toEqual([t.pl.id]);
  expect(queue[0].stage).toBe('dispatch');
  await t.finalPhoto('a'); await t.finalPhoto('b');
  await t.signDispatch();
  expect((await t.checker.get('/api/packing-lists?status=dispatch')).body).toEqual([]);
});

test('o PDF continua liberado logo depois do Review', async () => {
  const t = await reviewed();
  expect((await t.manager.get(`/api/packing-lists/${t.pl.id}/pdf/pallets`)).status).toBe(200);
});

test('assinar sem as 2 fotos → 422; com 2 fotos fecha, grava as notes e quem fez', async () => {
  const t = await reviewed();
  await t.finalPhoto('a');
  const early = await t.signDispatch();
  expect(early.status).toBe(422);
  expect(early.body).toEqual({ error: 'missing_dispatch_photos', needed: 2, have: 1 });
  await t.finalPhoto('b');
  const res = await t.signDispatch(t.checker, { notes: '  Top pallet has a fragile sticker ' });
  expect(res.status).toBe(200);
  expect(res.body.dispatchPending).toBe(false);
  expect(res.body.dispatchedAt).toEqual(expect.any(String));
  expect(res.body.dispatchNotes).toBe('Top pallet has a fragile sticker');
  expect(res.body.signatures.dispatch).toMatchObject({ name: 'Guilherme' });
  expect(res.body.dispatchPhotos).toHaveLength(2);
});

test('notes são opcionais', async () => {
  const t = await reviewed();
  await t.finalPhoto('a'); await t.finalPhoto('b');
  const res = await t.signDispatch();
  expect(res.status).toBe(200);
  expect(res.body.dispatchNotes).toBe('');
});

test('manager também faz; assistant não', async () => {
  const t = await reviewed();
  expect((await t.finalPhoto('a', t.assistant)).status).toBe(403);
  expect((await t.finalPhoto('a', t.manager)).status).toBe(201);
  await t.finalPhoto('b', t.manager);
  expect((await t.signDispatch(t.assistant)).status).toBe(403);
  expect((await t.signDispatch(t.manager)).status).toBe(200);
});

test('no máximo 2 fotos; dá para apagar uma e tirar de novo', async () => {
  const t = await reviewed();
  const a = await t.finalPhoto('a'); await t.finalPhoto('b');
  const third = await t.finalPhoto('c');
  expect(third.status).toBe(422);
  expect(third.body).toEqual({ error: 'dispatch_photo_limit', max: 2 });
  expect((await t.checker.delete(`/api/dispatch-photos/${a.body.id}`)).status).toBe(200);
  expect((await t.finalPhoto('c')).status).toBe(201);
  const pl = await t.get(t.pl.id);
  expect(pl.dispatchPhotos).toHaveLength(2);
  const file = await t.assistant.get(`/api/dispatch-photos/${pl.dispatchPhotos[0].id}/file`).buffer(true);
  expect(file.status).toBe(200);
});

test('antes do Review não aceita foto final', async () => {
  const t = await makeFinalReview();
  const res = await t.checker.post(`/api/packing-lists/${t.pl.id}/dispatch-photos`)
    .attach('photo', jpeg('x'), { filename: 'x.jpg', contentType: 'image/jpeg' });
  expect(res.status).toBe(409);
});

test('depois de fechada não mexe mais nas fotos nem assina de novo', async () => {
  const t = await reviewed();
  const a = await t.finalPhoto('a'); await t.finalPhoto('b');
  await t.signDispatch();
  expect((await t.finalPhoto('c')).status).toBe(409);
  expect((await t.checker.delete(`/api/dispatch-photos/${a.body.id}`)).status).toBe(409);
  expect((await t.signDispatch()).status).toBe(409);
});

test('histórico só mostra a lista depois da Final review', async () => {
  const t = await reviewed();
  expect((await t.manager.get('/api/history')).body.map((r) => r.id)).not.toContain(t.pl.id);
  await t.finalPhoto('a'); await t.finalPhoto('b');
  await t.signDispatch();
  expect((await t.manager.get('/api/history')).body.map((r) => r.id)).toContain(t.pl.id);
});

test('export espera a Final review e leva as 2 fotos e as notes', async () => {
  const t = await reviewed();
  expect((await t.manager.get(`/api/packing-lists/${t.pl.id}/export`)).status).toBe(409);
  await t.finalPhoto('a'); await t.finalPhoto('b');
  await t.signDispatch(t.checker, { notes: 'All good' });
  const res = await t.manager.get(`/api/packing-lists/${t.pl.id}/export`).buffer(true).parse((r, cb) => {
    const chunks = []; r.on('data', (c) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  expect(res.status).toBe(200);
  const zip = res.body.toString('latin1');
  expect(zip).toContain('photos/final-1.jpg');
  expect(zip).toContain('photos/final-2.jpg');
});

test('reabrir apaga as fotos finais e volta a pedir Final review', async () => {
  const t = await reviewed();
  await t.finalPhoto('a'); await t.finalPhoto('b');
  await t.signDispatch(t.checker, { notes: 'x' });
  await t.manager.post(`/api/packing-lists/${t.pl.id}/reopen`).send({ reason: 'Wrong pallet' });
  const pl = await t.get(t.pl.id);
  expect(pl.dispatchPhotos).toEqual([]);
  expect(pl.dispatchedAt).toBeNull();
  expect(pl.dispatchNotes).toBe('');
  expect(pl.signatures.dispatch).toBeNull();
});
