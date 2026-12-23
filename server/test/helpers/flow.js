// Helpers that drive a packing list through the workflow in route tests.
import { makeTestApp } from './app.js';
import { createFakeShopify } from '../../src/integrations/shopify.js';
import { createLocalStorage } from '../../src/integrations/storage.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as sr from '../fixtures/stylerunner.js';

export const jpeg = (seed = 'a') => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`photo-${seed}`)]);

export async function makeFlow(extra = {}) {
  const storageDir = mkdtempSync(path.join(tmpdir(), 'pl-'));
  const storage = createLocalStorage(storageDir);
  const t = await makeTestApp({
    shopify: createFakeShopify(sr.orders.map((o) => ({ ...o, shipTo: sr.shipTo }))), storage, ...extra,
  });
  t.storage = storage;
  t.manager = await t.as('manager');
  t.assistant = await t.as('assistant');
  t.checker = await t.as('checker');
  t.get = async (id) => (await t.manager.get(`/api/packing-lists/${id}`)).body;

  t.create = async (body = {}) => (await t.manager.post('/api/packing-lists').send({
    orderNumbers: sr.header.orderNumbers, poNumbers: sr.header.poNumbers, customerName: 'Stylerunner',
    freightCarrier: 'TFM EXPRESS', shipDate: '2026-11-19', ...body,
  })).body;

  t.addPallet = async (id, agent = t.assistant) => {
    const pl = await t.get(id);
    return agent.post(`/api/packing-lists/${id}/pallets`).send({ version: pl.version });
  };

  t.setItems = async (id, palletId, items, agent = t.assistant) => {
    const pl = await t.get(id);
    return agent.put(`/api/pallets/${palletId}/items`).send({ version: pl.version, items });
  };

  t.photo = (palletId, seed = 'a', agent = t.assistant) =>
    agent.post(`/api/pallets/${palletId}/photos`).attach('photo', jpeg(seed), { filename: `${seed}.jpg`, contentType: 'image/jpeg' });

  // Builds all 6 Stylerunner pallets with one photo each.
  t.buildStylerunner = async (id, agent = t.assistant) => {
    for (const p of sr.pallets) {
      const res = await t.addPallet(id, agent);
      const palletId = res.body.pallets.at(-1).id;
      await t.setItems(id, palletId, p.items, agent);
      await t.photo(palletId, `p${p.position}`, agent);
    }
    return t.get(id);
  };

  t.submit = async (id, agent = t.assistant) => {
    const pl = await t.get(id);
    return agent.post(`/api/packing-lists/${id}/submit`).send({ version: pl.version });
  };
  return t;
}

// Puts a full Stylerunner packing list into 'checking'.
export async function makeChecking(extra) {
  const t = await makeFlow(extra);
  const pl = await t.create();
  await t.buildStylerunner(pl.id);
  await t.submit(pl.id);
  t.pl = await t.get(pl.id);
  t.itemIds = t.pl.pallets.flatMap((p) => p.items.map((i) => i.id));
  t.checkAll = async (agent = t.checker, overrides = {}) => {
    const cur = await t.get(t.pl.id);
    return agent.put(`/api/packing-lists/${t.pl.id}/checks`).send({
      version: cur.version,
      checks: cur.pallets.flatMap((p) => p.items.map((i) => overrides[i.id] ?? { palletItemId: i.id, status: 'ok' })),
    });
  };
  t.action = async (action, agent = t.checker, body = {}) => {
    const cur = await t.get(t.pl.id);
    return agent.post(`/api/packing-lists/${t.pl.id}/${action}`).send({ version: cur.version, ...body });
  };
  return t;
}

// Puts a full Stylerunner packing list into 'final_review'.
export async function makeFinalReview(extra) {
  const t = await makeChecking(extra);
  await t.checkAll();
  await t.action('approve-check');
  return t;
}

// Final review: 2 photos of the wrapped, labelled shipment, then the dispatch signature.
export async function finishDispatch(t, id) {
  for (const seed of ['final-a', 'final-b']) {
    await t.checker.post(`/api/packing-lists/${id}/dispatch-photos`).attach('photo', jpeg(seed), { filename: `${seed}.jpg`, contentType: 'image/jpeg' });
  }
  const pl = (await t.manager.get(`/api/packing-lists/${id}`)).body;
  const res = await t.checker.post(`/api/packing-lists/${id}/sign-dispatch`).send({ version: pl.version });
  if (res.status !== 200) throw new Error(`dispatch failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}
