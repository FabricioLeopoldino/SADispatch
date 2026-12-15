import { useState } from 'react';
import { api } from '../api.js';
import { num } from '../format.js';
import PalletLabel from '../components/PalletLabel.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import SignatureLine from '../components/SignatureLine.jsx';

export default function Check({ pl, mutate }) {
  const [decisions, setDecisions] = useState(() => Object.fromEntries(pl.checks.map((c) => [c.palletItemId, { status: c.status, comment: c.comment ?? '' }])));
  const items = pl.pallets.flatMap((p) => p.items);
  const set = (id, patch) => setDecisions((d) => ({ ...d, [id]: { comment: '', ...d[id], ...patch } }));

  const allOk = items.length > 0 && items.every((i) => decisions[i.id]?.status === 'ok');
  const wrong = items.filter((i) => decisions[i.id]?.status === 'error');
  const canSendBack = wrong.length > 0 && wrong.every((i) => decisions[i.id].comment.trim());
  const payload = () => items.filter((i) => decisions[i.id]).map((i) => ({
    palletItemId: i.id, status: decisions[i.id].status, ...(decisions[i.id].status === 'error' ? { comment: decisions[i.id].comment.trim() } : {}),
  }));

  const finish = (action, done) => mutate(async (cur) => {
    const saved = await api.put(`/api/packing-lists/${pl.id}/checks`, { version: cur.version, checks: payload() });
    return api.post(`/api/packing-lists/${pl.id}/${action}`, { version: saved.version });
  }, done);

  return (
    <div className="page">
      <SignatureLine label="Packed by" signature={pl.signatures.assembly} />
      {pl.pallets.map((p) => (
        <section key={p.id} className="check-pallet">
          <PalletLabel position={p.position} count={pl.pallets.length} totals={p.totals} unitType={pl.unitType} />
          <PhotoCapture palletId={p.id} photos={p.photos} onChange={() => {}} readOnly />
          {p.items.map((item) => {
            const d = decisions[item.id];
            const summary = item.lines.map((l) => `${l.cartons} × ${l.unitsPerCarton}`).join(' + ');
            return (
              <fieldset key={item.id} className={`check-item ${d?.status ?? ''}`} role="group" aria-label={`${item.displayName} — ${summary}`}>
                <legend>{item.displayName}</legend>
                <ul className="check-lines">
                  {item.lines.map((l) => <li key={l.n}>{num(l.cartons)} carton{l.cartons === 1 ? '' : 's'} × {num(l.unitsPerCarton)} = <strong>{num(l.totalUnits)}</strong></li>)}
                </ul>
                <div className="segmented">
                  <button type="button" aria-pressed={d?.status === 'ok'} onClick={() => set(item.id, { status: 'ok' })}>Correct</button>
                  <button type="button" aria-pressed={d?.status === 'error'} onClick={() => set(item.id, { status: 'error' })}>Wrong</button>
                </div>
                {d?.status === 'error' && (
                  <label className="field"><span>What is wrong?</span>
                    <input value={d.comment} onChange={(e) => set(item.id, { comment: e.target.value })} placeholder="Only 19 cartons here" /></label>
                )}
              </fieldset>
            );
          })}
        </section>
      ))}
      <div className="actions sticky">
        <p className="muted">{items.filter((i) => decisions[i.id]).length} of {items.length} lines checked</p>
        <button className="button" disabled={!canSendBack} onClick={() => finish('reject', 'Sent back for fixes')}>Send back for fixes</button>
        <button className="button primary" disabled={!allOk} onClick={() => finish('approve-check', 'Checked and signed')}>Approve and sign</button>
      </div>
    </div>
  );
}
