import { useState } from 'react';
import { api } from '../api.js';
import { num, stamp, plural } from '../format.js';
import ComparisonTable from '../components/ComparisonTable.jsx';
import PalletTable from '../components/PalletTable.jsx';
import SignatureLine from '../components/SignatureLine.jsx';
import PdfButton from '../components/PdfButton.jsx';
import AddressFields, { EMPTY_ADDRESS, hasAddress } from '../components/AddressFields.jsx';
import Acknowledge, { EMPTY_ACK, ackReady } from '../components/Acknowledge.jsx';
import DispatchReview from '../components/DispatchReview.jsx';
import { orderMismatches, unitWords } from '../../../shared/calc.js';

export default function FinalReview({ pl, mutate, reload }) {
  const [carrier, setCarrier] = useState(pl.freightCarrier ?? '');
  const [shipTo, setShipTo] = useState({ ...EMPTY_ADDRESS, ...(pl.shipTo ?? {}) });
  const missing = [!carrier.trim() && 'Freight carrier', !hasAddress(shipTo) && 'delivery address'].filter(Boolean);
  const done = pl.status === 'completed';
  const teamsSent = pl.events.filter((e) => e.type === 'teams_sent').at(-1);
  const [ack, setAck] = useState(EMPTY_ACK);
  const w = unitWords(pl.unitType);
  const innerCartons = pl.unitType === 'carton' ? null : plural(pl.totals.cartons, 'carton');
  const mismatchRows = orderMismatches(pl.comparison);
  const mismatches = mismatchRows.length;
  const toFollow = pl.comparison.reduce((s, c) => s + (c.status === 'partial' ? c.remaining : 0), 0);
  const setPartial = (value) => mutate((cur) => api.patch(`/api/packing-lists/${pl.id}`, { version: cur.version, partial: value }), value ? 'Marked as partial shipment' : 'Marked as full shipment');

  const sign = () => mutate((cur) => api.post(`/api/packing-lists/${pl.id}/sign-final`, {
    version: cur.version, freightCarrier: carrier, shipTo, ...(mismatches ? { acknowledgement: { reason: ack.reason.trim() } } : {}),
  }), 'Approved and signed');
  const toTeams = () => mutate(() => api.post(`/api/packing-lists/${pl.id}/teams`), 'Sent to Teams');

  return (
    <div className="page">
      <dl className="facts">
        <div><dt>Customer</dt><dd>{pl.customerName}</dd></div>
        <div><dt>Orders</dt><dd>{pl.orderNumbers.map((o) => `#${o}`).join(', ')}</dd></div>
        <div><dt>PO</dt><dd>{pl.poNumbers.join(', ') || '—'}</dd></div>
        <div><dt>Total</dt><dd>{[plural(pl.pallets.length, w.lower), innerCartons, plural(pl.totals.units, 'unit')].filter(Boolean).join(' · ')}</dd></div>
      </dl>

      <h2>Packed against the Shopify order</h2>
      {!done && (
        <label className="check-field">
          <input type="checkbox" checked={Boolean(pl.partial)} onChange={(e) => setPartial(e.target.checked)} />
          <span>Partial shipment — the rest of the order will be sent later</span>
        </label>
      )}
      {pl.partial && toFollow > 0 && <p className="notice info">Partial shipment — {num(toFollow)} units to follow in a later shipment.</p>}
      {mismatches > 0 && <p className="notice warn">{mismatches === 1 ? '1 product does not' : `${mismatches} products do not`} match the order. Check before signing.</p>}
      <ComparisonTable rows={pl.comparison} />

      <h2>{w.many}</h2>
      {pl.pallets.map((p) => (
        <div key={p.id} className="review-pallet">
          <h3>{w.one} {p.position} of {pl.pallets.length}</h3>
          <PalletTable pallet={p} compact />
        </div>
      ))}

      <h2>Sign-off</h2>
      <SignatureLine label="Packed by" signature={pl.signatures.assembly} />
      <SignatureLine label="Checked by" signature={pl.signatures.check} />
      <SignatureLine label="Approved by" signature={pl.signatures.final} />

      {!done ? (
        <section className="final-details">
          <h2>Freight and delivery</h2>
          <label className="field"><span>Freight carrier</span><input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="TFM Express" /></label>
          <AddressFields value={shipTo} onChange={setShipTo} />
          {missing.length > 0 && (
            <p className="notice warn">{missing.join(' and ').replace(/^./, (c) => c.toUpperCase())} {missing.length > 1 ? 'are' : 'is'} empty. The printed packing list will show a blank.</p>
          )}
          <div className="actions">
            {mismatches > 0 && <Acknowledge rows={pl.comparison} value={ack} onChange={setAck} />}
            <button className="button primary big" disabled={mismatches > 0 && !ackReady(ack)} onClick={sign}>Approve and sign</button>
          </div>
        </section>
      ) : (
        <div className="actions">
          <PdfButton className="button primary" url={`/api/packing-lists/${pl.id}/pdf/pallets`} fileName={`${w.one} labels ${pl.orderNumbers.join("-")}.pdf`}>Print {w.lower} labels</PdfButton>
          <PdfButton className="button primary" url={`/api/packing-lists/${pl.id}/pdf/general`} fileName={`Packing list ${pl.orderNumbers.join("-")}.pdf`}>Print packing list</PdfButton>
          <button className="button" onClick={toTeams}>{teamsSent ? 'Send to Teams again' : 'Send to Teams'}</button>
          {teamsSent && <p className="muted">Sent to Teams by {teamsSent.userName} · {stamp(teamsSent.at)}</p>}
        </div>
      )}
      {done && <DispatchReview pl={pl} mutate={mutate} reload={reload} />}
    </div>
  );
}
