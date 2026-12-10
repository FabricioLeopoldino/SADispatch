import { itemLines, palletTotals, grandTotals, compareWithOrders, validateItem } from '../../src/domain/calc.js';
import * as sr from '../fixtures/stylerunner.js';

test('Gift Box 11×12 + fracionada 8', () => {
  expect(itemLines({ displayName: 'Bespoke Gift Box', fullCartons: 11, unitsPerCarton: 12, partials: [8] }))
    .toEqual([
      { n: 1, product: 'Bespoke Gift Box', cartons: 11, unitsPerCarton: 12, totalUnits: 132 },
      { n: 2, product: 'Bespoke Gift Box', cartons: 1, unitsPerCarton: 8, totalUnits: 8 },
    ]);
});

test('fracionadas iguais viram uma linha (Dawn Reeds 2 × 13)', () => {
  const lines = itemLines(sr.pallets[5].items[0]);
  expect(lines[1]).toEqual({ n: 2, product: 'Dawn Reeds', cartons: 2, unitsPerCarton: 13, totalUnits: 26 });
  expect(lines).toHaveLength(2);
});

test('sem caixas cheias, só as fracionadas', () => {
  expect(itemLines({ displayName: 'X', fullCartons: 0, unitsPerCarton: 12, partials: [5] }))
    .toEqual([{ n: 1, product: 'X', cartons: 1, unitsPerCarton: 5, totalUnits: 5 }]);
});

test('pallet 3 = 28 caixas, 640 unidades', () => {
  expect(palletTotals(sr.pallets[2])).toEqual({ cartons: 28, units: 640 });
});

test('pallet 6 = 42 caixas, 1110 unidades', () => {
  expect(palletTotals(sr.pallets[5])).toEqual({ cartons: 42, units: 1110 });
});

test('grand total Stylerunner', () => {
  expect(grandTotals(sr.pallets)).toEqual({ cartons: 152, units: 3230, palletCount: 6 });
});

test('comparação soma #38020 + #38021 e bate 100%', () => {
  const r = compareWithOrders(sr.pallets, sr.orderLines);
  expect(r.every((x) => x.status === 'ok')).toBe(true);
  expect(r.find((x) => x.productName === 'Stylerunner ODE Candle Dawn (240g)')).toMatchObject({ ordered: 260, packed: 260, diff: 0 });
  expect(r).toHaveLength(7);
});

test('over, short e not_in_order', () => {
  const pallets = [{ items: [
    { productName: 'A', displayName: 'A', fullCartons: 1, unitsPerCarton: 20, partials: [] },
    { productName: 'B', displayName: 'B', fullCartons: 1, unitsPerCarton: 5, partials: [] },
    { productName: 'X', displayName: 'X', fullCartons: 1, unitsPerCarton: 3, partials: [] },
  ] }];
  const r = compareWithOrders(pallets, [{ productName: 'A', quantity: 10 }, { productName: 'B', quantity: 6 }, { productName: 'C', quantity: 4 }]);
  const by = Object.fromEntries(r.map((x) => [x.productName, x]));
  expect(by.A).toMatchObject({ status: 'over', diff: 10 });
  expect(by.B).toMatchObject({ status: 'short', diff: -1 });
  expect(by.C).toMatchObject({ status: 'short', packed: 0, diff: -4 });
  expect(by.X).toMatchObject({ status: 'not_in_order', ordered: 0, packed: 3 });
});

test('fracionada >= caixa cheia é erro', () => {
  expect(validateItem({ productName: 'A', displayName: 'A', fullCartons: 1, unitsPerCarton: 12, partials: [12] }))
    .toEqual(['Partial carton must hold fewer units than a full carton']);
});

test('item sem nenhuma caixa é erro', () => {
  expect(validateItem({ productName: 'A', displayName: 'A', fullCartons: 0, unitsPerCarton: 12, partials: [] }))
    .toEqual(['Add at least one carton']);
});

test('valores não inteiros ou negativos são erro', () => {
  expect(validateItem({ productName: 'A', displayName: 'A', fullCartons: 1.5, unitsPerCarton: 0, partials: [-1] }).length).toBeGreaterThan(0);
});

test('item válido não tem erro', () => {
  expect(validateItem(sr.pallets[2].items[0])).toEqual([]);
});

describe('envio parcial', () => {
  const pallet = (units) => [{ items: [{ productName: 'Box', displayName: 'Box', fullCartons: units / 10, unitsPerCarton: 10, partials: [] }] }];

  test('desconta o já enviado: pedido 5000, já enviado 2500, montado 2500 → ok', () => {
    const [r] = compareWithOrders(pallet(2500), [{ productName: 'Box', quantity: 5000, shippedBefore: 2500 }]);
    expect(r).toMatchObject({ ordered: 5000, shippedBefore: 2500, toSend: 2500, packed: 2500, remaining: 0, diff: 0, status: 'ok' });
  });

  test('envio parcial marcado: falta vira "partial", não erro', () => {
    const [r] = compareWithOrders(pallet(1000), [{ productName: 'Box', quantity: 5000, shippedBefore: 2500 }], { partial: true });
    expect(r).toMatchObject({ toSend: 2500, packed: 1000, remaining: 1500, status: 'partial' });
  });

  test('sem marcar envio parcial, a falta continua "short"', () => {
    const [r] = compareWithOrders(pallet(1000), [{ productName: 'Box', quantity: 5000, shippedBefore: 2500 }]);
    expect(r).toMatchObject({ status: 'short', diff: -1500 });
  });

  test('produto já todo enviado e não montado agora → ok', () => {
    const [r] = compareWithOrders([], [{ productName: 'Box', quantity: 300, shippedBefore: 300 }]);
    expect(r).toMatchObject({ toSend: 0, packed: 0, status: 'ok' });
  });
});
