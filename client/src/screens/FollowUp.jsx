import { useState } from 'react';
import { api } from '../api.js';
import { num, stamp, plural } from '../format.js';
import PalletEditor from './PalletEditor.jsx';
import PalletLabel from '../components/PalletLabel.jsx';
import PalletTable from '../components/PalletTable.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import OrderModal from '../components/OrderModal.jsx';
import OrderCheck from '../components/OrderCheck.jsx';
import ConfirmButton from '../components/ConfirmButton.jsx';
import Acknowledge, { EMPTY_ACK, ackReady } from '../components/Acknowledge.jsx';
import { itemLines, palletTotals, grandTotals, compareWithOrders, orderMismatches, unitWords } from '../../../shared/calc.js';

// The pallets as they are on screen right now: the pallet being edited uses what is typed, not the last save.
export function livePallets(pallets, live) {
  return pallets.map((p) => {
    if (!live || live.palletId !== p.id) return p;
    const items = live.items.map((it, i) => ({ ...it, id: p.items[i]?.id ?? `draft-${i}`, lines: itemLines(it) }));
    const pallet = { ...p, items };
    return { ...pallet, totals: palletTotals(pallet) };
  });
}

export function readinessIssues(pl) {
  const w = unitWords(pl.unitType);
  if (pl.pallets.length === 0) return [`Add at least one ${w.lower}`];
  return pl.pallets.flatMap((p) => [
    ...(p.items.length === 0 ? [`${w.one} ${p.position} has no products`] : []),
    ...(p.photos.length === 0 ? [`${w.one} ${p.position} needs at least one photo`] : []),
  ]);
}

export default function FollowUp({ pl, mutate, reload }) {
  const [selectedId, setSelectedId] = useState(pl.pallets[0]?.id ?? null);
  const [showOrder, setShowOrder] = useState(false);
  const selected = pl.pallets.find((p) => p.id === selectedId) ?? pl.pallets[0];
  const [live, setLive] = useState(null);
  const [pending, setPending] = useState({});
  const [ack, setAck] = useState(EMPTY_ACK);
  const pallets = livePallets(pl.pallets, live);
  const shown = { ...pl, pallets };
  const totals = grandTotals(pallets);
  const comparison = compareWithOrders(pallets, pl.orders.flatMap((o) => o.lines), { partial: Boolean(pl.partial) });
  const mismatches = orderMismatches(comparison);
  const saving = Object.values(pending).some(Boolean);
  const unfinished = pallets.filter((p) => pending[p.id] === 'unfinished').map((p) => p.position);
  const issues = readinessIssues(shown);
  const canSign = issues.length === 0 && !saving && (mismatches.length === 0 || ackReady(ack));
  const id = pl.id;
  const w = unitWords(pl.unitType);
  const setUnitType = (unitType) => unitType !== (pl.unitType ?? 'pallet')
    && mutate((cur) => api.put(`/api/packing-lists/${id}/unit-type`, { version: cur.version, unitType }), `Shipping as ${unitType === 'carton' ? 'loose cartons' : 'pallets'}`);

  const rejection = pl.status === 'rejected' || pl.events.some((e) => e.type === 'check_rejected')
    ? pl.events.filter((e) => e.type === 'check_rejected').at(-1) : null;
  const itemName = Object.fromEntries(pl.pallets.flatMap((p) => p.items.map((i) => [i.id, `${w.one} ${p.position} · ${i.displayName}`])));

  const addPallet = () => mutate(async (cur) => {
    const next = await api.post(`/api/packing-lists/${id}/pallets`, { version: cur.version });
    setSelectedId(next.pallets.at(-1).id);
    return next;
  });
  const deletePallet = (p) => mutate((cur) => api.del(`/api/pallets/${p.id}?version=${cur.version}`));
  const saveItems = (palletId) => (items) => mutate((cur) => api.put(`/api/pallets/${palletId}/items`, { version: cur.version, items }));
  const submit = () => mutate((cur) => api.post(`/api/packing-lists/${id}/submit`, {
    version: cur.version, ...(mismatches.length ? { acknowledgement: { reason: ack.reason.trim() } } : {}),
  }), 'Signed and sent for check');

  return (
    <>
    <div className="unit-choice">
      <span id="unit-choice-label">Shipping as</span>
      <div className="segmented" role="radiogroup" aria-labelledby="unit-choice-label">
        <button type="button" aria-pressed={w.lower === 'pallet'} onClick={() => setUnitType('pallet')}>Pallets</button>
        <button type="button" aria-pressed={w.lower === 'carton'} onClick={() => setUnitType('carton')}>Loose cartons</button>
      </div>
    </div>
    <div className="workspace">
      <aside className="pallet-rail" aria-label={w.many}>
        {pallets.map((p) => (
          <button key={p.id} className={`rail-item ${p.id === selected?.id ? 'active' : ''}`} onClick={() => setSelectedId(p.id)}>
            <span className="rail-title">{w.one} {p.position}</span>
            <span className="rail-meta">{num(p.totals.cartons)} ctn · {num(p.totals.units)} u · {p.photos.length} 📷</span>
          </button>
        ))}
        <button className="button" onClick={addPallet}>Add {w.lower}</button>
        <button className="button quiet" onClick={() => setShowOrder(true)}>View order</button>
      </aside>

      <section className="pallet-main">
        {rejection && (
          <div className="notice warn" role="status">
            <p><strong>{rejection.userName} sent this back on {stamp(rejection.at)}:</strong></p>
            <ul>{rejection.data.errors.map((e) => <li key={e.palletItemId}>{itemName[e.palletItemId] ?? 'A product'}: {e.comment}</li>)}</ul>
          </div>
        )}
        {selected ? (
          <>
            <PalletLabel position={selected.position} count={pl.pallets.length} totals={pallets.find((p) => p.id === selected.id).totals} unitType={pl.unitType} />
            <PalletEditor key={selected.id} pl={pl} pallet={selected} onSave={saveItems(selected.id)}
              onDraftChange={(items) => setLive(items ? { palletId: selected.id, items } : null)}
              onPendingChange={(v) => setPending((m) => ({ ...m, [selected.id]: v }))} />
            <PhotoCapture palletId={selected.id} photos={selected.photos} onChange={reload} />
            <ConfirmButton key={`del-${selected.id}`} label={`Delete ${w.lower} ${selected.position}`}
              message={`Delete ${w.lower} ${selected.position} and its photos?`} onConfirm={() => deletePallet(selected)} />
          </>
        ) : <p className="empty">No {w.lowerMany} yet. Tap “Add {w.lower}” to start the first one.</p>}

        <section className="review">
          <h2>Review and sign</h2>
          <h3>Against the order</h3>
          <OrderCheck rows={comparison} unitType={pl.unitType} />
          <h3>On the {w.lowerMany}</h3>
          {pallets.map((p) => (
            <div key={p.id} className="review-pallet">
              <h3>{w.one} {p.position} of {pallets.length}</h3>
              <PalletTable pallet={p} compact />
            </div>
          ))}
          <p className="grand-total">{plural(totals.cartons, 'carton')} · {plural(totals.units, 'unit')} on {plural(pallets.length, w.lower)}</p>
          {issues.length > 0 && <ul className="issues">{issues.map((s) => <li key={s}>{s}</li>)}</ul>}
          {mismatches.length > 0 && issues.length === 0 && <Acknowledge rows={comparison} value={ack} onChange={setAck} />}
          {unfinished.length > 0 && <p className="issues">{w.one} {unfinished.join(', ')} has a product with missing numbers</p>}
          {saving && unfinished.length === 0 && <p className="saving-note" role="status">Saving your changes…</p>}
          <button className="button primary big" disabled={!canSign} onClick={submit}>Sign and send for check</button>
        </section>
      </section>
      {showOrder && <OrderModal orders={pl.orders} onClose={() => setShowOrder(false)}
        packedByProduct={Object.fromEntries(pl.comparison.map((c) => [c.productName, c.packed]))} />}
    </div>
    </>
  );
}
