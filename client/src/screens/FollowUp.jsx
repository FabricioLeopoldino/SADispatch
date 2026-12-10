import { useState } from 'react';
import { api } from '../api.js';
import { num, stamp, plural } from '../format.js';
import PalletEditor from './PalletEditor.jsx';
import PalletLabel from '../components/PalletLabel.jsx';
import PalletTable from '../components/PalletTable.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import OrderModal from '../components/OrderModal.jsx';

export function readinessIssues(pl) {
  if (pl.pallets.length === 0) return ['Add at least one pallet'];
  return pl.pallets.flatMap((p) => [
    ...(p.items.length === 0 ? [`Pallet ${p.position} has no products`] : []),
    ...(p.photos.length === 0 ? [`Pallet ${p.position} needs at least one photo`] : []),
  ]);
}

export default function FollowUp({ pl, mutate, reload }) {
  const [selectedId, setSelectedId] = useState(pl.pallets[0]?.id ?? null);
  const [showOrder, setShowOrder] = useState(false);
  const selected = pl.pallets.find((p) => p.id === selectedId) ?? pl.pallets[0];
  const issues = readinessIssues(pl);
  const id = pl.id;

  const rejection = pl.status === 'rejected' || pl.events.some((e) => e.type === 'check_rejected')
    ? pl.events.filter((e) => e.type === 'check_rejected').at(-1) : null;
  const itemName = Object.fromEntries(pl.pallets.flatMap((p) => p.items.map((i) => [i.id, `Pallet ${p.position} · ${i.displayName}`])));

  const addPallet = () => mutate(async (cur) => {
    const next = await api.post(`/api/packing-lists/${id}/pallets`, { version: cur.version });
    setSelectedId(next.pallets.at(-1).id);
    return next;
  });
  const deletePallet = (p) => {
    if (!window.confirm(`Delete pallet ${p.position} and its photos?`)) return;
    mutate((cur) => api.del(`/api/pallets/${p.id}?version=${cur.version}`));
  };
  const saveItems = (palletId) => (items) => mutate((cur) => api.put(`/api/pallets/${palletId}/items`, { version: cur.version, items }));
  const submit = () => mutate((cur) => api.post(`/api/packing-lists/${id}/submit`, { version: cur.version }), 'Signed and sent for check');

  return (
    <div className="workspace">
      <aside className="pallet-rail" aria-label="Pallets">
        {pl.pallets.map((p) => (
          <button key={p.id} className={`rail-item ${p.id === selected?.id ? 'active' : ''}`} onClick={() => setSelectedId(p.id)}>
            <span className="rail-title">Pallet {p.position}</span>
            <span className="rail-meta">{num(p.totals.cartons)} ctn · {num(p.totals.units)} u · {p.photos.length} 📷</span>
          </button>
        ))}
        <button className="button" onClick={addPallet}>Add pallet</button>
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
            <PalletLabel position={selected.position} count={pl.pallets.length} totals={selected.totals} />
            <PalletEditor key={selected.id} pl={pl} pallet={selected} onSave={saveItems(selected.id)} />
            <PhotoCapture palletId={selected.id} photos={selected.photos} onChange={reload} />
            <button className="button danger-quiet" onClick={() => deletePallet(selected)}>Delete pallet {selected.position}</button>
          </>
        ) : <p className="empty">No pallets yet. Tap “Add pallet” to start the first one.</p>}

        <section className="review">
          <h2>Review and sign</h2>
          {pl.pallets.map((p) => (
            <div key={p.id} className="review-pallet">
              <h3>Pallet {p.position} of {pl.pallets.length}</h3>
              <PalletTable pallet={p} compact />
            </div>
          ))}
          <p className="grand-total">{plural(pl.totals.cartons, 'carton')} · {plural(pl.totals.units, 'unit')} on {plural(pl.pallets.length, 'pallet')}</p>
          {issues.length > 0 && <ul className="issues">{issues.map((s) => <li key={s}>{s}</li>)}</ul>}
          <button className="button primary big" disabled={issues.length > 0} onClick={submit}>Sign and send for check</button>
        </section>
      </section>
      {showOrder && <OrderModal orders={pl.orders} onClose={() => setShowOrder(false)}
        packedByProduct={Object.fromEntries(pl.comparison.map((c) => [c.productName, c.packed]))} />}
    </div>
  );
}
