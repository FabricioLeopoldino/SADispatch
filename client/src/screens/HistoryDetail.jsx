import { unitWords } from '../../../shared/calc.js';
import PdfButton from '../components/PdfButton.jsx';
import ConfirmButton from '../components/ConfirmButton.jsx';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { num, stamp, day, plural } from '../format.js';
import PalletTable from '../components/PalletTable.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import SignatureLine from '../components/SignatureLine.jsx';
import DispatchReview from '../components/DispatchReview.jsx';

const EVENT_TEXT = {
  created: (e) => `Created by ${e.userName}`,
  header_updated: (e) => `Details changed by ${e.userName}`,
  order_added: (e) => `Order #${e.data.orderNumber} added by ${e.userName}`,
  order_removed: (e) => `Order #${e.data.orderNumber} removed by ${e.userName}`,
  check_rejected: (e) => `Sent back by ${e.userName}: ${e.data.errors.map((x) => x.comment).join('; ')}`,
  reassembly_started: (e) => `Fixes started by ${e.userName}`,
  pallet_deleted: (e) => `No. ${e.data.position} deleted by ${e.userName}`,
  unit_type_changed: (e) => `Changed to ${e.data.unitType === 'carton' ? 'loose cartons' : 'pallets'} by ${e.userName}`,
  teams_sent: (e) => `Sent to Teams by ${e.userName}`,
  reopened: (e) => `Reopened by ${e.userName}: ${e.data.reason}`,
  export_downloaded: (e) => `Export downloaded by ${e.userName}`,
  export_verified: (e) => `Export verified by ${e.userName}`,
  purged: (e) => `Photos and details deleted by ${e.userName}`,
};

async function sha256Hex(blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default function HistoryDetail({ pl, user, mutate, reload }) {
  const canManage = ['manager', 'admin'].includes(user.role);
  const timeline = pl.events.filter((e) => EVENT_TEXT[e.type]);

  async function exportZip() {
    await mutate(async () => {
      const res = await fetch(`/api/packing-lists/${pl.id}/export`, { credentials: 'include' });
      if (!res.ok) throw Object.assign(new Error('export'), { status: res.status, body: await res.json().catch(() => ({})) });
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `packing-list-${pl.orderNumbers.join('-')}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      await api.post(`/api/packing-lists/${pl.id}/export/verify`, { sha256: await sha256Hex(blob) });
      return api.get(`/api/packing-lists/${pl.id}`);
    }, 'Export downloaded and verified');
  }

  const purge = () => mutate(() => api.del(`/api/packing-lists/${pl.id}/data`), 'Photos and details deleted');
  const navigate = useNavigate();
  // Tests and mistakes can leave the history completely, but only after a verified export (admin only).
  const removeFromHistory = async () => {
    const done = await mutate(async () => { await api.del(`/api/packing-lists/${pl.id}`); return { removed: true }; });
    if (done) navigate('/history');
  };

  return (
    <div className="page">
      <dl className="facts">
        <div><dt>Customer</dt><dd>{pl.customerName}</dd></div>
        <div><dt>Orders</dt><dd>{pl.orderNumbers.map((o) => `#${o}`).join(', ')}</dd></div>
        <div><dt>PO</dt><dd>{pl.poNumbers.join(', ') || '—'}</dd></div>
        <div><dt>Carrier</dt><dd>{pl.freightCarrier || '—'}</dd></div>
        {!pl.purgedAt && <div><dt>Total</dt><dd>{[plural(pl.pallets.length, unitWords(pl.unitType).lower), pl.unitType === 'carton' ? null : plural(pl.totals.cartons, 'carton'), plural(pl.totals.units, 'unit')].filter(Boolean).join(' · ')}</dd></div>}
      </dl>

      <SignatureLine label="Packed by" signature={pl.signatures.assembly} />
      <SignatureLine label="Checked by" signature={pl.signatures.check} />
      <SignatureLine label="Approved by" signature={pl.signatures.final} />

      {pl.purgedAt ? (
        <p className="notice">Photos and details were deleted on {day(pl.purgedAt)} after a verified export. The files are still in SharePoint.</p>
      ) : (
        <>
          {pl.status === 'completed' && (
            <div className="actions">
              <PdfButton url={`/api/packing-lists/${pl.id}/pdf/pallets`} fileName={`${unitWords(pl.unitType).one} labels ${pl.orderNumbers.join("-")}.pdf`}>{unitWords(pl.unitType).one} labels (PDF)</PdfButton>
              <PdfButton url={`/api/packing-lists/${pl.id}/pdf/general`} fileName={`Packing list ${pl.orderNumbers.join("-")}.pdf`}>Packing list (PDF)</PdfButton>
            </div>
          )}
          {pl.pallets.map((p) => (
            <section key={p.id} className="review-pallet">
              <h3>{unitWords(pl.unitType).one} {p.position} of {pl.pallets.length}</h3>
              <PalletTable pallet={p} compact />
              <PhotoCapture palletId={p.id} photos={p.photos} onChange={reload} readOnly />
            </section>
          ))}
          {pl.status === 'completed' && !pl.dispatchPending && <DispatchReview pl={pl} mutate={async () => {}} reload={reload} />}
          {canManage && pl.status === 'completed' && !pl.dispatchPending && (
            <section className="archive">
              <h2>Archive</h2>
              <p className="muted">Download everything (PDFs, photos, data) and check the file. Deleting from the app is optional and only possible after a verified download.</p>
              {pl.exportedAt && <p className="muted">Last verified export: {stamp(pl.exportedAt)}</p>}
              <div className="actions">
                <button className="button" onClick={exportZip}>Download export</button>
                <ConfirmButton label="Delete photos and details" disabled={!pl.exportedAt} onConfirm={purge} typeToConfirm={pl.orderNumbers[0]}
                  message="This removes the photos and details from the app. The downloaded export keeps everything." />
              </div>
            </section>
          )}
        </>
      )}

      <h2>Timeline</h2>
      <ol className="timeline">
        {timeline.map((e, i) => <li key={i}><span className="muted">{stamp(e.at)}</span> {EVENT_TEXT[e.type](e)}</li>)}
      </ol>

      {user?.role === 'admin' && (
        <section className="pl-delete">
          <h2>Remove from history</h2>
          <p className="muted">For tests or packing lists made by mistake. Everything about it leaves the app, including what it counted as sent for the order.
            {!pl.exportedAt && ' Download and check the export first.'}</p>
          <ConfirmButton label="Remove from history" confirmLabel="Yes, remove" disabled={!pl.exportedAt} onConfirm={removeFromHistory}
            typeToConfirm={pl.orderNumbers[0]}
            message="This removes the packing list from the app for good. Only the downloaded export keeps a copy." />
        </section>
      )}
    </div>
  );
}

