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

export function compareWithOrders(pallets, orderLines) {
  const ordered = new Map();
  for (const l of orderLines) ordered.set(l.productName, (ordered.get(l.productName) ?? 0) + l.quantity);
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
    const k = packed.get(productName) ?? 0;
    const diff = k - o;
    let status = 'ok';
    if (!ordered.has(productName)) status = 'not_in_order';
    else if (diff > 0) status = 'over';
    else if (diff < 0) status = 'short';
    return { productName, ordered: o, packed: k, diff, status };
  });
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
