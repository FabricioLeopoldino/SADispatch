// Stylerunner as returned by GET /api/packing-lists/:id after final sign-off.
import { itemLines, palletTotals, grandTotals, compareWithOrders } from '../../src/domain/calc.js';
import * as sr from './stylerunner.js';

export function stylerunnerView(overrides = {}) {
  const pallets = sr.pallets.map((p, i) => {
    const items = p.items.map((it, k) => ({ id: `i${i}-${k}`, ...it, lines: itemLines(it) }));
    return { id: `p${i}`, position: p.position, items, photos: [], totals: palletTotals({ items }) };
  });
  return {
    id: 'pl1', status: 'completed', customerName: 'Stylerunner', shipTo: sr.shipTo,
    poNumbers: sr.header.poNumbers, orderPos: { 38020: '2275708', 38021: '2276085', 38024: '2276399' },
    orderNumbers: sr.header.orderNumbers, freightCarrier: 'TFM EXPRESS', shipDate: '2026-11-19', notes: '',
    orders: sr.orders, pallets, totals: grandTotals(pallets), comparison: compareWithOrders(pallets, sr.orderLines),
    events: [],
    signatures: {
      assembly: { name: 'Jack', at: '2026-11-19T00:10:00.000Z' },
      check: { name: 'Guilherme', at: '2026-11-19T01:20:00.000Z' },
      final: { name: 'Pamela', at: '2026-11-19T02:30:00.000Z' },
    },
    ...overrides,
  };
}
