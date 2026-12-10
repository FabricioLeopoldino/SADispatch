import { makeChecking } from '../helpers/flow.js';

test('aprovar com uma linha sem check → 422 incomplete', async () => {
  const t = await makeChecking();
  const cur = await t.get(t.pl.id);
  await t.checker.put(`/api/packing-lists/${t.pl.id}/checks`).send({
    version: cur.version, checks: [{ palletItemId: t.itemIds[0], status: 'ok' }],
  });
  const res = await t.action('approve-check');
  expect(res.status).toBe(422);
  expect(res.body).toEqual({ error: 'incomplete', remaining: t.itemIds.length - 1 });
});

test('aprovar com um error → 422 has_errors', async () => {
  const t = await makeChecking();
  await t.checkAll(t.checker, { [t.itemIds[2]]: { palletItemId: t.itemIds[2], status: 'error', comment: 'Only 10 cartons' } });
  expect((await t.action('approve-check')).body.error).toBe('has_errors');
});

test('error sem comentário → 422', async () => {
  const t = await makeChecking();
  const res = await t.checkAll(t.checker, { [t.itemIds[0]]: { palletItemId: t.itemIds[0], status: 'error' } });
  expect(res.status).toBe(422);
  expect(res.body.error).toBe('comment_required');
});

test('item de outro packing list → 422', async () => {
  const t = await makeChecking();
  const cur = await t.get(t.pl.id);
  const res = await t.checker.put(`/api/packing-lists/${t.pl.id}/checks`).send({
    version: cur.version, checks: [{ palletItemId: '00000000-0000-0000-0000-000000000000', status: 'ok' }],
  });
  expect(res.status).toBe(422);
  expect(res.body.error).toBe('unknown_item');
});

test('tudo ok → signed_check e final_review', async () => {
  const t = await makeChecking();
  await t.checkAll();
  const res = await t.action('approve-check');
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('final_review');
  expect(res.body.signatures.check).toMatchObject({ name: 'Guilherme' });
});

test('rejeitar volta para o assistant e a 2ª rodada começa sem checks', async () => {
  const t = await makeChecking();
  await t.checkAll(t.checker, { [t.itemIds[0]]: { palletItemId: t.itemIds[0], status: 'error', comment: 'Wrong count' } });
  const rej = await t.action('reject');
  expect(rej.status).toBe(200);
  expect(rej.body.status).toBe('rejected');
  expect(rej.body.events.at(-1)).toMatchObject({ type: 'check_rejected', data: { errors: [{ palletItemId: t.itemIds[0], comment: 'Wrong count' }] } });
  // assistant fixes pallet 1 and resubmits
  const p1 = rej.body.pallets[0];
  const fix = await t.setItems(t.pl.id, p1.id, p1.items.map(({ id, lines, ...rest }) => rest));
  expect(fix.body.status).toBe('assembling');
  const again = await t.submit(t.pl.id);
  expect(again.body.status).toBe('checking');
  expect(again.body.checkRound).toBe(2);
  expect(again.body.checks).toEqual([]);
});

test('rejeitar sem nenhum error → 422 no_errors', async () => {
  const t = await makeChecking();
  await t.checkAll();
  expect((await t.action('reject')).body.error).toBe('no_errors');
});

test('conferente = quem montou → 403 separation_rule', async () => {
  const t = await makeChecking();
  // assistant tries to check his own work
  await t.db.query("update users set role = 'checker' where name = 'Jack'");
  await t.checkAll(t.assistant);
  const res = await t.action('approve-check', t.assistant);
  expect(res.status).toBe(403);
  expect(res.body.error).toBe('separation_rule');
});

test('assistant não confere → 403', async () => {
  const t = await makeChecking();
  expect((await t.checkAll(t.assistant)).status).toBe(403);
});

test('checks fora de checking → 409', async () => {
  const t = await makeChecking();
  await t.checkAll();
  await t.action('approve-check');
  expect((await t.checkAll()).status).toBe(409);
});
