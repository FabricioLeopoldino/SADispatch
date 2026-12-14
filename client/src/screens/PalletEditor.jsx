import { useEffect, useMemo, useRef, useState } from 'react';
import { itemLines, validateItem } from '../../../shared/calc.js';
import PartialCartonCards from '../components/PartialCartonCards.jsx';
import { num } from '../format.js';

const int = (s) => (s === '' || s === undefined ? NaN : Number(s));

function toDraft(item) {
  return {
    productName: item.productName, displayName: item.displayName,
    fullCartons: String(item.fullCartons ?? ''), unitsPerCarton: String(item.unitsPerCarton ?? ''),
    hasPartials: (item.partials ?? []).length > 0, partials: (item.partials ?? []).map(String),
  };
}

// Returns { item } when complete and valid, { errors } when invalid, { incomplete: true } while typing.
function evaluate(d) {
  if (d.fullCartons === '' || d.unitsPerCarton === '' || (d.hasPartials && d.partials.some((p) => p === ''))) return { incomplete: true };
  const item = {
    productName: d.productName, displayName: d.displayName.trim() || d.productName,
    fullCartons: int(d.fullCartons), unitsPerCarton: int(d.unitsPerCarton), partials: d.hasPartials ? d.partials.map(int) : [],
  };
  const errors = validateItem(item);
  return errors.length ? { errors } : { item };
}

export default function PalletEditor({ pl, pallet, onSave, onDraftChange, onPendingChange, saveDelay = 800, readOnly = false }) {
  const draftKey = `draft:${pallet.id}`;
  const [drafts, setDrafts] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) ?? 'null');
      if (saved) return saved;
    } catch { /* storage unavailable */ }
    return pallet.items.map(toDraft);
  });
  const lastSaved = useRef(JSON.stringify(pallet.items.map(({ productName, displayName, fullCartons, unitsPerCarton, partials }) =>
    ({ productName, displayName, fullCartons, unitsPerCarton, partials }))));

  const evaluated = drafts.map(evaluate);
  const pending = useRef(null); // items typed but not saved yet
  const save = async (items, json) => {
    pending.current = null;
    lastSaved.current = json;
    const ok = await onSave(items);
    if (ok !== false) {
      try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
    }
    onPendingChange?.(pending.current !== null && 'saving');
  };

  useEffect(() => {
    try { localStorage.setItem(draftKey, JSON.stringify(drafts)); } catch { /* ignore */ }
    const valid = evaluated.every((e) => e.item);
    // The pallet header and the review show what is typed now, not what the server had a moment ago.
    onDraftChange?.(valid ? evaluated.map((e) => e.item) : null);
    if (readOnly) return undefined;
    if (!valid) { onPendingChange?.('unfinished'); return undefined; }
    const items = evaluated.map((e) => e.item);
    const json = JSON.stringify(items);
    if (json === lastSaved.current) { pending.current = null; onPendingChange?.(false); return undefined; }
    pending.current = { items, json };
    onPendingChange?.('saving');
    const timer = setTimeout(() => save(items, json), saveDelay);
    return () => clearTimeout(timer);
  }, [drafts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving this pallet before the save timer fires still saves what was typed.
  useEffect(() => () => {
    if (pending.current) save(pending.current.items, pending.current.json);
    onDraftChange?.(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Ordered vs packed for each product, counting the other pallets too.
  const ordered = useMemo(() => {
    const m = {};
    // What this shipment still has to send: ordered minus what earlier shipments already sent.
    for (const o of pl.orders) for (const l of o.lines) m[l.productName] = (m[l.productName] ?? 0) + l.quantity - Math.min(l.quantity, l.shippedBefore ?? 0);
    return m;
  }, [pl.orders]);
  const packedElsewhere = useMemo(() => {
    const m = {};
    for (const p of pl.pallets) if (p.id !== pallet.id) for (const it of p.items) {
      m[it.productName] = (m[it.productName] ?? 0) + it.lines.reduce((s, l) => s + l.totalUnits, 0);
    }
    return m;
  }, [pl.pallets, pallet.id]);

  const update = (i, patch) => setDrafts((ds) => ds.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  // A product appears once per pallet: to pack more of it, change its cartons.
  const products = Object.keys(ordered).filter((p) => !drafts.some((d) => d.productName === p));

  return (
    <div className="pallet-editor">
      {drafts.map((d, i) => {
        const ev = evaluated[i];
        const lines = ev.item ? itemLines(ev.item) : [];
        const units = lines.reduce((s, l) => s + l.totalUnits, 0);
        const cartons = lines.reduce((s, l) => s + l.cartons, 0);
        const sameProductHere = evaluated.reduce((s, e, k) => (k !== i && e.item && drafts[k].productName === d.productName
          ? s + itemLines(e.item).reduce((a, l) => a + l.totalUnits, 0) : s), 0);
        const remaining = (ordered[d.productName] ?? 0) - (packedElsewhere[d.productName] ?? 0) - sameProductHere - units;
        const label = d.displayName || d.productName;
        return (
          <fieldset key={i} className="item-card" role="group" aria-label={label} disabled={readOnly}>
            <legend>{label}</legend>
            <p className="muted small">{d.productName}</p>
            <div className="grid-3">
              <label className="field"><span>Name on document</span>
                <input value={d.displayName} onChange={(e) => update(i, { displayName: e.target.value })} /></label>
              <label className="field"><span>Full cartons</span>
                <input inputMode="numeric" value={d.fullCartons} onChange={(e) => update(i, { fullCartons: e.target.value.replace(/\D/g, '') })} /></label>
              <label className="field"><span>Units per carton</span>
                <input inputMode="numeric" value={d.unitsPerCarton} onChange={(e) => update(i, { unitsPerCarton: e.target.value.replace(/\D/g, '') })} /></label>
            </div>
            <div className="partial-row">
              <span id={`pq-${pallet.id}-${i}`}>Any partial cartons?</span>
              <div className="segmented" role="radiogroup" aria-labelledby={`pq-${pallet.id}-${i}`}>
                <button type="button" aria-pressed={!d.hasPartials} onClick={() => update(i, { hasPartials: false, partials: [] })}>No</button>
                <button type="button" aria-pressed={d.hasPartials} onClick={() => update(i, { hasPartials: true, partials: d.partials.length ? d.partials : [''] })}>Yes</button>
              </div>
              {d.hasPartials && (
                <label className="field compact"><span>How many partial cartons?</span>
                  <input inputMode="numeric" value={d.partials.length ? String(d.partials.length) : ''}
                    onChange={(e) => {
                      const n = Math.min(Number(e.target.value.replace(/\D/g, '') || 0), 20);
                      update(i, { partials: Array.from({ length: n }, (_, k) => d.partials[k] ?? '') });
                    }} />
                </label>
              )}
            </div>
            {d.hasPartials && <PartialCartonCards values={d.partials} onChange={(partials) => update(i, { partials })} />}
            {ev.errors && <p className="notice error" role="alert">{ev.errors.join('. ')}</p>}
            <div className="item-foot">
              <p data-testid="item-total" className="item-total">{num(units)} units in {num(cartons)} cartons</p>
              {ordered[d.productName] === undefined
                ? <p className="pill pill-error">Not in the order</p>
                : remaining < 0 ? <p className="pill pill-warn">Over the order by {num(-remaining)}</p>
                  : remaining > 0 ? <p className="pill">{num(remaining)} still to pack</p>
                    : <p className="pill pill-ok">All packed</p>}
              {!readOnly && <button type="button" className="button quiet" onClick={() => setDrafts((ds) => ds.filter((_, k) => k !== i))}>Remove product</button>}
            </div>
          </fieldset>
        );
      })}
      {!readOnly && (
        <label className="field">
          <span>Add a product from the order</span>
          <select value="" onChange={(e) => e.target.value && setDrafts((ds) => [...ds, {
            productName: e.target.value, displayName: e.target.value, fullCartons: '', unitsPerCarton: '', hasPartials: false, partials: [],
          }])}>
            <option value="">Choose a product…</option>
            {products.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
