// A packing list as the API returns it (subset used by the screens).
import { itemLines, palletTotals, grandTotals, compareWithOrders } from '../../shared/calc.js';

const ORDERS = [{ orderNumber: '38024', company: 'STYLERUNNER DC', lines: [
  { productName: 'Bespoke Fragrance Gift Box', quantity: 140 },
  { productName: 'Stylerunner Bespoke Candle (240g)', quantity: 30 },
] }];

export function makePl({ status = 'assembling', items = [[]], photos = [[]], extra = {} } = {}) {
  const pallets = items.map((its, i) => {
    const withLines = its.map((it, k) => ({ id: `i${i}${k}`, partials: [], ...it, lines: itemLines({ partials: [], ...it }) }));
    return { id: `p${i + 1}`, position: i + 1, items: withLines, photos: photos[i] ?? [], totals: palletTotals({ items: withLines }) };
  });
  return {
    id: 'pl1', status, version: 3, customerName: 'Stylerunner', orderNumbers: ['38024'], poNumbers: ['2276399'],
    orderPos: { 38024: '2276399' }, freightCarrier: 'TFM EXPRESS', shipDate: '2026-11-19', notes: '', shipTo: {},
    orders: ORDERS, pallets, totals: grandTotals(pallets),
    comparison: compareWithOrders(pallets, ORDERS.flatMap((o) => o.lines)),
    checks: [], checkRound: 1, events: [], documents: {},
    signatures: { assembly: null, check: null, final: null }, exportedAt: null, purgedAt: null,
    ...extra,
  };
}

export const gift = (fullCartons, partials = []) => ({
  productName: 'Bespoke Fragrance Gift Box', displayName: 'Bespoke Gift Box', fullCartons, unitsPerCarton: 12, partials,
});
