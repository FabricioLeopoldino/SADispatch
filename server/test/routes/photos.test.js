import { makeFlow, jpeg } from '../helpers/flow.js';

async function palletOf(t) {
  const pl = await t.create();
  return { pl, palletId: (await t.addPallet(pl.id)).body.pallets[0].id };
}

test('foto sobe para o storage e aparece no pallet', async () => {
  const t = await makeFlow();
  const { pl, palletId } = await palletOf(t);
  const res = await t.photo(palletId, 'x');
  expect(res.status).toBe(201);
  const after = await t.get(pl.id);
  expect(after.pallets[0].photos).toHaveLength(1);
  const key = after.pallets[0].photos[0].storageKey;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());
  expect(key).toMatch(new RegExp(`^PackingLists/${today} Stylerunner 38020-38021-38024/photos/pallet-1-[0-9a-f]{8}\\.jpg$`));
  expect(await t.storage.get(key)).toEqual(jpeg('x'));
});

test('mesma foto reenviada não duplica', async () => {
  const t = await makeFlow();
  const { pl, palletId } = await palletOf(t);
  const first = await t.photo(palletId, 'same');
  const again = await t.photo(palletId, 'same');
  expect(again.status).toBe(200);
  expect(again.body.id).toBe(first.body.id);
  expect((await t.get(pl.id)).pallets[0].photos).toHaveLength(1);
});

test('6ª foto → 422 photo_limit', async () => {
  const t = await makeFlow();
  const { palletId } = await palletOf(t);
  for (const s of ['1', '2', '3', '4', '5']) expect((await t.photo(palletId, s)).status).toBe(201);
  const res = await t.photo(palletId, '6');
  expect(res.status).toBe(422);
  expect(res.body.error).toBe('photo_limit');
});

test('arquivo que não é imagem → 422', async () => {
  const t = await makeFlow();
  const { palletId } = await palletOf(t);
  const res = await t.assistant.post(`/api/pallets/${palletId}/photos`).attach('photo', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
  expect(res.status).toBe(422);
  expect(res.body.error).toBe('invalid_photo_type');
});

test('apagar foto tira do pallet e do storage', async () => {
  const t = await makeFlow();
  const { pl, palletId } = await palletOf(t);
  const up = await t.photo(palletId, 'del');
  const key = (await t.get(pl.id)).pallets[0].photos[0].storageKey;
  expect((await t.assistant.delete(`/api/photos/${up.body.id}`)).status).toBe(200);
  expect((await t.get(pl.id)).pallets[0].photos).toHaveLength(0);
  await expect(t.storage.get(key)).rejects.toThrow();
});
