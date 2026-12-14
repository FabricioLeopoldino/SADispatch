import { useState } from 'react';
import { api, describeError, ApiError } from '../api.js';
import { shrinkPhoto } from '../shrinkPhoto.js';

export const MAX_PHOTOS = 5;

async function uploadWithRetry(palletId, file, attempts, delay) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const form = new FormData();
      form.append('photo', file);
      const res = await fetch(`/api/pallets/${palletId}/photos`, { method: 'POST', body: form, credentials: 'include' });
      if (res.ok) return res.json();
      const body = await res.json().catch(() => ({}));
      throw new ApiError(res.status, body); // server said no: retrying will not help
    } catch (err) {
      if (err instanceof ApiError) throw err;
      lastErr = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, delay * (i + 1)));
    }
  }
  throw lastErr;
}

export default function PhotoCapture({ palletId, photos, onChange, retryDelay = 800, readOnly = false }) {
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(null);

  async function send(file) {
    setBusy(true);
    setFailed(null);
    setStatus('Uploading photo…');
    try {
      await uploadWithRetry(palletId, await shrinkPhoto(file), 3, retryDelay);
      setStatus('Photo saved');
      onChange();
    } catch (err) {
      setFailed(file);
      setStatus(err instanceof ApiError ? describeError(err) : 'Photo not sent. Check the Wi-Fi and retry.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    try {
      await api.del(`/api/photos/${id}`);
      onChange();
    } catch (err) {
      setStatus(describeError(err));
    }
  }

  return (
    <section className="photos" aria-label="Pallet photos">
      <p className={photos.length === 0 ? 'warn-text' : 'muted'}>{photos.length} of {MAX_PHOTOS} photos (2 recommended)</p>
      <div className="thumbs">
        {photos.map((p) => (
          <figure key={p.id} className="thumb">
            <button className="thumb-button" onClick={() => setZoom(p.id)} aria-label="Enlarge photo">
              <img src={`/api/photos/${p.id}/file`} alt="Pallet" loading="lazy" />
            </button>
            {!readOnly && <button className="thumb-remove" onClick={() => remove(p.id)} aria-label="Remove photo">×</button>}
          </figure>
        ))}
        {!readOnly && photos.length < MAX_PHOTOS && (
          <label className={`thumb add-photo ${busy ? 'busy' : ''}`}>
            <span>{busy ? 'Sending…' : 'Add photo'}</span>
            <input type="file" accept="image/*" capture="environment" aria-label="Take or choose a photo" disabled={busy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(f); }} />
          </label>
        )}
      </div>
      {status && <p className={failed ? 'notice error' : 'muted'} role="status">{status}</p>}
      {failed && <button className="button" onClick={() => send(failed)}>Retry upload</button>}
      {zoom && (
        <div className="modal-backdrop" onClick={() => setZoom(null)}>
          <img className="photo-zoom" src={`/api/photos/${zoom}/file`} alt="Pallet, enlarged" />
        </div>
      )}
    </section>
  );
}
