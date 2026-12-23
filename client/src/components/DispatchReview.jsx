import { useState } from 'react';
import { api } from '../api.js';
import PhotoCapture from './PhotoCapture.jsx';
import SignatureLine from './SignatureLine.jsx';

export const DISPATCH_PHOTOS = 2;

// Final review: the warehouse's proof of how the shipment left, taken once it is wrapped and labelled.
export default function DispatchReview({ pl, mutate, reload }) {
  const [notes, setNotes] = useState(pl.dispatchNotes ?? '');
  const photos = pl.dispatchPhotos ?? [];
  const open = pl.dispatchPending;
  const sign = () => mutate((cur) => api.post(`/api/packing-lists/${pl.id}/sign-dispatch`, {
    version: cur.version, notes: notes.trim(),
  }), 'Final review signed');

  return (
    <section className="dispatch-review" aria-labelledby="dispatch-title">
      <h2 id="dispatch-title">Final review</h2>
      {open && (
        <p className="muted">Take 2 photos after the stretch wrap, labels and printed sheets are on. They show it left well packed and correctly labelled.</p>
      )}
      <PhotoCapture photos={photos} onChange={reload} readOnly={!open} max={DISPATCH_PHOTOS}
        uploadUrl={`/api/packing-lists/${pl.id}/dispatch-photos`} photoUrl={(id) => `/api/dispatch-photos/${id}/file`}
        deleteUrl={(id) => `/api/dispatch-photos/${id}`} counter={`${photos.length} of ${DISPATCH_PHOTOS} photos`}
        label="Final review photos" alt="Wrapped and labelled shipment" />
      {open ? (
        <>
          <label className="field"><span>Notes (optional)</span>
            <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="actions">
            <button className="button primary big" disabled={photos.length < DISPATCH_PHOTOS} onClick={sign}>Sign as dispatched</button>
          </div>
        </>
      ) : (
        <>
          {pl.dispatchNotes && <p className="dispatch-notes">{pl.dispatchNotes}</p>}
          <SignatureLine label="Dispatched by" signature={pl.signatures?.dispatch} />
        </>
      )}
    </section>
  );
}
