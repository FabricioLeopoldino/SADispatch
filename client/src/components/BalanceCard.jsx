import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, describeError } from '../api.js';
import { num, day, plural } from '../format.js';

const DAY = 86400000;
// Shopify lets the app read orders up to 60 days old; warn while there is still time to ship the rest.
const WARN_AFTER_DAYS = 45;

// Orders shipped in part (partial shipment) that still have units to follow. Manager and admin only.
export default function BalanceCard() {
  const [balances, setBalances] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setBalances(await api.get('/api/balances?refresh=1')); setError(''); } catch (err) { setError(describeError(err)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <p className="notice warn">Could not load the balances still to follow. {error}</p>;
  if (!balances || balances.length === 0) return null;
  return (
    <section className="balance-card" aria-labelledby="balance-title">
      <header className="balance-head">
        <h2 id="balance-title">Balance to follow</h2>
        <span className="muted">{plural(balances.length, 'order')}</span>
      </header>
      <ul className="balance-list">
        {balances.map((b) => <BalanceRow key={b.orderNumber} b={b} onClosed={load} />)}
      </ul>
    </section>
  );
}

function BalanceRow({ b, onClosed }) {
  const navigate = useNavigate();
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const age = b.orderDate ? Math.floor((Date.now() - new Date(b.orderDate).getTime()) / DAY) : null;

  const start = () => navigate('/new', { state: { prefill: { orderNumber: b.orderNumber, customerName: b.customerName, shipTo: b.shipTo } } });
  async function close() {
    setBusy(true);
    setError('');
    try {
      await api.post(`/api/balances/${encodeURIComponent(b.orderNumber)}/close`, { reason: reason.trim() });
      await onClosed();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <li className="balance-row">
      <div className="balance-main">
        <div>
          <strong className="balance-order">#{b.orderNumber}</strong> <span>{b.customerName}</span>
          <div className="balance-amount">{num(b.toFollow)} of {num(b.ordered)} to follow</div>
          <div className="muted">Last shipment {day(b.lastShipmentAt)} · {plural(b.shipments, 'shipment')} so far</div>
          {age !== null && age > WARN_AFTER_DAYS && (
            <div className="notice warn small">Order placed {age} days ago. Shopify only lets the app read orders up to 60 days old — ship the rest soon.</div>
          )}
          {!b.checkedWithShopify && <div className="muted small">Last known numbers — could not check with Shopify just now.</div>}
        </div>
        <div className="balance-actions">
          {b.inProgress
            ? <Link className="button" to={`/packing-lists/${b.inProgress.id}`}>Open next shipment</Link>
            : <button type="button" className="button primary" onClick={start}>Start next shipment</button>}
          {!closing && <button type="button" className="button quiet" onClick={() => setClosing(true)}>Close balance</button>}
        </div>
      </div>
      {closing && (
        <div className="balance-close">
          <label className="field">
            <span>Why is the rest not being sent?</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Customer cancelled the rest" />
          </label>
          <div className="actions">
            <button type="button" className="button danger" disabled={busy || !reason.trim()} onClick={close}>Confirm close</button>
            <button type="button" className="button quiet" onClick={() => { setClosing(false); setReason(''); }}>Cancel</button>
          </div>
          {error && <p className="notice error" role="alert">{error}</p>}
        </div>
      )}
    </li>
  );
}
