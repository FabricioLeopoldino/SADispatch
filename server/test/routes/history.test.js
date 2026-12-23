import { makeFinalReview, finishDispatch } from '../helpers/flow.js';

async function completed() {
  const t = await makeFinalReview();
  const cur = await t.get(t.pl.id);
  await t.manager.post(`/api/packing-lists/${t.pl.id}/sign-final`).send({ version: cur.version });
  await finishDispatch(t, t.pl.id);
  return t;
}

test('history lista os finalizados como cards', async () => {
  const t = await completed();
  const res = await t.manager.get('/api/history');
  expect(res.status).toBe(200);
  expect(res.body).toEqual([expect.objectContaining({
    id: t.pl.id, customerName: 'Stylerunner', orderNumbers: ['38020', '38021', '38024'],
    poNumbers: ['2275708', '2276085', '2276399'], palletCount: 6, purged: false, completedAt: expect.any(String),
  })]);
});

test.each(['2276399', '38021', 'stylerun'])('busca %s acha o packing list', async (q) => {
  const t = await completed();
  expect((await t.manager.get(`/api/history?q=${q}`)).body).toHaveLength(1);
});

test('busca sem resultado', async () => {
  const t = await completed();
  expect((await t.manager.get('/api/history?q=nothing')).body).toEqual([]);
});

test('filtro por data', async () => {
  const t = await completed();
  expect((await t.manager.get('/api/history?from=2026-12-11')).body).toEqual([]);
  expect((await t.manager.get('/api/history?from=2026-12-10&to=2026-12-10')).body).toHaveLength(1);
});
