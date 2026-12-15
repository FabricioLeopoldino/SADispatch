// Pure packing-list calculations. A pallet is { items: [{ productName, displayName, fullCartons, unitsPerCarton, partials: number[] }] }.

export function itemLines(item) {
  const lines = [];
  if (item.fullCartons > 0) {
    lines.push({ cartons: item.fullCartons, unitsPerCarton: item.unitsPerCarton });
  }
  // Partial cartons holding the same number of units share one line (e.g. "2 × 13").
  const groups = new Map();
  for (const units of item.partials ?? []) groups.set(units, (groups.get(units) ?? 0) + 1);
  for (const [units, count] of groups) lines.push({ cartons: count, unitsPerCarton: units });
  return lines.map((l, i) => ({
    n: i + 1,
    product: item.displayName,
    cartons: l.cartons,
    unitsPerCarton: l.unitsPerCarton,
    totalUnits: l.cartons * l.unitsPerCarton,
  }));
}

export function palletTotals(pallet) {
  let cartons = 0;
  let units = 0;
  for (const item of pallet.items ?? []) {
    for (const l of itemLines(item)) {
      cartons += l.cartons;
      units += l.totalUnits;
    }
  }
  return { cartons, units };
}

export function grandTotals(pallets) {
  return pallets.reduce(
    (acc, p) => {
      const t = palletTotals(p);
      return { cartons: acc.cartons + t.cartons, units: acc.units + t.units, palletCount: acc.palletCount + 1 };
    },
    { cartons: 0, units: 0, palletCount: 0 },
  );
}

// Compares what is packed now with what is still to send. An order line may carry
// shippedBefore (units already sent: the larger of Shopify fulfilled and earlier SA Dispatch shipments).
// With { partial: true } a shortfall is expected (balance to follow) and reads "partial", not "short".
export function compareWithOrders(pallets, orderLines, { partial = false } = {}) {
  const ordered = new Map();
  const shipped = new Map();
  for (const l of orderLines) {
    ordered.set(l.productName, (ordered.get(l.productName) ?? 0) + l.quantity);
    shipped.set(l.productName, (shipped.get(l.productName) ?? 0) + (l.shippedBefore ?? 0));
  }
  const packed = new Map();
  for (const p of pallets) {
    for (const item of p.items ?? []) {
      const units = itemLines(item).reduce((s, l) => s + l.totalUnits, 0);
      packed.set(item.productName, (packed.get(item.productName) ?? 0) + units);
    }
  }
  const names = [...ordered.keys(), ...[...packed.keys()].filter((n) => !ordered.has(n))];
  return names.map((productName) => {
    const o = ordered.get(productName) ?? 0;
    const shippedBefore = Math.min(shipped.get(productName) ?? 0, o);
    const toSend = o - shippedBefore;
    const k = packed.get(productName) ?? 0;
    const diff = k - toSend;
    let status = 'ok';
    if (!ordered.has(productName)) status = 'not_in_order';
    else if (diff > 0) status = 'over';
    else if (diff < 0) status = partial ? 'partial' : 'short';
    return { productName, ordered: o, shippedBefore, toSend, packed: k, remaining: Math.max(0, toSend - k), diff, status };
  });
}

// Products that do not match what is still to send. A declared partial shipment's shortfall is expected, so it is left out.
export function orderMismatches(comparison) {
  return comparison
    .filter((c) => c.status === 'short' || c.status === 'over' || c.status === 'not_in_order')
    .map(({ productName, toSend, packed, diff, status }) => ({ productName, toSend, packed, diff, status }));
}

const isWhole = (n, min) => Number.isInteger(n) && n >= min;

export function validateItem(item) {
  const errors = [];
  if (!isWhole(item.fullCartons, 0)) errors.push('Full cartons must be a whole number (0 or more)');
  if (!isWhole(item.unitsPerCarton, 1)) errors.push('Units per carton must be a whole number above 0');
  const partials = item.partials ?? [];
  if (partials.some((u) => !isWhole(u, 1))) errors.push('Each partial carton must hold at least 1 unit');
  if (errors.length) return errors;
  if (item.fullCartons === 0 && partials.length === 0) errors.push('Add at least one carton');
  if (partials.some((u) => u >= item.unitsPerCarton)) errors.push('Partial carton must hold fewer units than a full carton');
  return errors;
}

// A packing list ships as pallets or as loose cartons; both work the same, only the words change.
const UNIT_WORDS = {
  pallet: { one: 'Pallet', many: 'Pallets', lower: 'pallet', lowerMany: 'pallets', upper: 'PALLET', upperMany: 'PALLETS' },
  carton: { one: 'Carton', many: 'Cartons', lower: 'carton', lowerMany: 'cartons', upper: 'CARTON', upperMany: 'CARTONS' },
};
export const unitWords = (unitType) => UNIT_WORDS[unitType] ?? UNIT_WORDS.pallet;

// "20 cartons · 240 units" for a pallet; for a loose carton the inner cartons only show when there is more than one.
export function unitTotalsText(totals, unitType, num = String) {
  if (unitType === 'carton' && totals.cartons <= 1) return `${num(totals.units)} units`;
  return `${num(totals.cartons)} ${unitType === 'carton' ? 'inner cartons' : 'cartons'} · ${num(totals.units)} units`;
}
