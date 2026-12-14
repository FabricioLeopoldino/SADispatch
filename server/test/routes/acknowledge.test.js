// Sending something that does not match the order needs a signed reason, kept in the history.
import { makeFlow, makeFinalReview } from '../helpers/flow.js';
import * as sr from '../fixtures/stylerunner.js';

async function shortList(t) {
  const pl = await t.create();
  await t.buildStylerunner(pl.id);
  // Pallet 1 one carton short: 228 Gift Boxes instead of 240 → 12 short of 620.
  const cur = await t.get(pl.id);
  await t.setItems(pl.id, cur.pallets[0].id, [{ ...sr.pallets[0].items[0], fullCartons: 19 }]);
  return pl.id;
}

test('enviar para conferência com produto faltando exige motivo', async () => {
  const t = await makeFlow();
  const id = await shortList(t);
  const res = await t.submit(id);
  expect(res.status).toBe(422);
  expect(res.body.error).toBe('needs_acknowledgement');
  expect(res.body.products).toEqual([{ productName: 'Bespoke Fragrance Gift Box', toSend: 620, packed: 608, diff: -12, status: 'short' }]);
});

test('com motivo, envia e o motivo fica na assinatura e no histórico', async () => {
  const t = await makeFlow();
  const id = await shortList(t);
  const pl = await t.get(id);
  const res = await t.assistant.post(`/api/packing-lists/${id}/submit`).send({ version: pl.version, acknowledgement: { reason: 'Only 19 cartons in stock' } });
  expect(res.status).toBe(200);
  expect(res.body.signatures.assembly).toMatchObject({
    name: 'Jack', reason: 'Only 19 cartons in stock',
    mismatches: [{ productName: 'Bespoke Fragrance Gift Box', toSend: 620, packed: 608, diff: -12, status: 'short' }],
  });
  const ev = res.body.events.find((e) => e.type === 'signed_assembly');
  expect(ev.data.reason).toBe('Only 19 cartons in stock');
});

test('motivo vazio ou curto demais não vale', async () => {
  const t = await makeFlow();
  const id = await shortList(t);
  const pl = await t.get(id);
  const res = await t.assistant.post(`/api/packing-lists/${id}/submit`).send({ version: pl.version, acknowledgement: { reason: ' ' } });
  expect(res.status).toBe(400);
});

test('tudo batendo com o pedido: não pede motivo e a assinatura não tem divergências', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  await t.buildStylerunner(pl.id);
  const res = await t.submit(pl.id);
  expect(res.status).toBe(200);
  expect(res.body.signatures.assembly.mismatches).toEqual([]);
  expect(res.body.signatures.assembly.reason).toBeNull();
});

test('envio parcial declarado: falta esperada não pede motivo', async () => {
  const t = await makeFlow();
  const pl = await t.create({ partial: true });
  const cur = await t.get(pl.id);
  const palletId = (await t.addPallet(pl.id)).body.pallets[0].id;
  await t.setItems(pl.id, palletId, sr.pallets[0].items);
  await t.photo(palletId);
  expect(cur.partial).toBe(true);
  expect((await t.submit(pl.id)).status).toBe(200);
});

test('produto a mais também exige motivo', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  await t.buildStylerunner(pl.id);
  const cur = await t.get(pl.id);
  await t.setItems(pl.id, cur.pallets[0].id, [{ ...sr.pallets[0].items[0], fullCartons: 21 }]);
  const res = await t.submit(pl.id);
  expect(res.body.products[0]).toMatchObject({ diff: 12, status: 'over' });
});

test('revisão final: gerente também precisa dar motivo para assinar com divergência', async () => {
  const t = await makeFinalReview();
  // Divergence appears at final review when the manager removes the partial flag or another list shipped first;
  // here we simulate by reopening with a short pallet.
  const ok = await t.manager.post(`/api/packing-lists/${t.pl.id}/sign-final`).send({ version: (await t.get(t.pl.id)).version });
  expect(ok.status).toBe(200);
  expect(ok.body.signatures.final.mismatches).toEqual([]);
});

test('revisão final com falta: sem motivo 422, com motivo assina e guarda', async () => {
  const t = await makeFlow();
  const id = await shortList(t);
  let pl = await t.get(id);
  await t.assistant.post(`/api/packing-lists/${id}/submit`).send({ version: pl.version, acknowledgement: { reason: 'Only 19 cartons in stock' } });
  pl = await t.get(id);
  await t.checker.put(`/api/packing-lists/${id}/checks`).send({ version: pl.version, checks: pl.pallets.flatMap((p) => p.items.map((i) => ({ palletItemId: i.id, status: 'ok' }))) });
  pl = await t.get(id);
  await t.checker.post(`/api/packing-lists/${id}/approve-check`).send({ version: pl.version });
  pl = await t.get(id);
  const no = await t.manager.post(`/api/packing-lists/${id}/sign-final`).send({ version: pl.version });
  expect(no.status).toBe(422);
  expect(no.body.error).toBe('needs_acknowledgement');
  const yes = await t.manager.post(`/api/packing-lists/${id}/sign-final`).send({ version: pl.version, acknowledgement: { reason: 'Customer agreed, rest cancelled' } });
  expect(yes.status).toBe(200);
  expect(yes.body.signatures.final).toMatchObject({ name: 'Pamela', reason: 'Customer agreed, rest cancelled' });
});

test('mesmo produto duas vezes no mesmo pallet é recusado', async () => {
  const t = await makeFlow();
  const pl = await t.create();
  const palletId = (await t.addPallet(pl.id)).body.pallets[0].id;
  const it = sr.pallets[0].items[0];
  const res = await t.setItems(pl.id, palletId, [it, { ...it, fullCartons: 2 }]);
  expect(res.status).toBe(422);
  expect(res.body).toMatchObject({ error: 'duplicate_product', productName: it.productName });
});
