import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, describeError } from '../api.js';
import OrderModal from '../components/OrderModal.jsx';
import AddressFields, { EMPTY_ADDRESS } from '../components/AddressFields.jsx';

export default function NewPackingList() {
  const navigate = useNavigate();
  // Coming from "Balance to follow": the next shipment of a split order.
  const prefill = useLocation().state?.prefill;
  const [orders, setOrders] = useState([]);
  const [orderInput, setOrderInput] = useState('');
  const [pos, setPos] = useState({});
  const [customerName, setCustomerName] = useState(prefill?.customerName ?? '');
  const [freightCarrier, setFreightCarrier] = useState('');
  const [shipDate, setShipDate] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date()));
  const [notes, setNotes] = useState('');
  const [shipTo, setShipTo] = useState({ ...EMPTY_ADDRESS, ...(prefill?.shipTo ?? {}) });
  const [partial, setPartial] = useState(Boolean(prefill));
  const [unitType, setUnitType] = useState('pallet');
  const [error, setError] = useState('');
  const [openListId, setOpenListId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);

  const prefilled = useRef(false);
  useEffect(() => {
    if (prefill?.orderNumber && !prefilled.current) { prefilled.current = true; fetchOrder(prefill.orderNumber); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function addOrder(e) {
    e.preventDefault();
    await fetchOrder(orderInput);
  }

  async function fetchOrder(input) {
    const n = String(input).replace(/[#\s]/g, '');
    if (!n) return;
    if (orders.some((o) => o.orderNumber === n)) { setOrderInput(''); return; }
    setBusy(true);
    setError('');
    try {
      const order = await api.get(`/api/orders/${encodeURIComponent(n)}`);
      setOrders((list) => [...list, order]);
      if (!customerName && order.company) setCustomerName(order.company);
      setOrderInput('');
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    setError('');
    try {
      const pl = await api.post('/api/packing-lists', {
        orderNumbers: orders.map((o) => o.orderNumber), orderPos: pos, poNumbers: [],
        customerName: customerName.trim() || undefined, shipTo, partial, unitType, freightCarrier, shipDate, notes,
      });
      navigate(`/packing-lists/${pl.id}`);
    } catch (err) {
      setError(describeError(err));
      setOpenListId(err?.body?.error === 'order_in_progress' ? err.body.packingListId : null);
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>New packing list</h1>
      <div className="order-header">
        <form className="row-form" onSubmit={addOrder}>
          <label className="field grow">
            <span>Shopify order number</span>
            <input inputMode="numeric" value={orderInput} onChange={(e) => setOrderInput(e.target.value)} placeholder="38024" />
          </label>
          <button className="button" type="submit" disabled={busy || !orderInput.trim()}>Add order</button>
        </form>
        <label className="field">
          <span>Customer name</span>
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} required aria-required="true" />
        </label>
      </div>
      {error && <p className="notice error" role="alert">{error}{openListId && <> <Link to={`/packing-lists/${openListId}`}>Open it</Link></>}</p>}

      {orders.length > 0 && (
        <ul className="order-list">
          {orders.map((o) => (
            <li key={o.orderNumber} className="order-row">
              <div>
                <strong>#{o.orderNumber}</strong>
                <span className="muted"> {o.company ? `${o.company} · ` : ''}{o.lines.length} products</span>
              </div>
              <label className="field compact">
                <span>PO for order #{o.orderNumber}</span>
                <input value={pos[o.orderNumber] ?? ''} onChange={(e) => setPos({ ...pos, [o.orderNumber]: e.target.value })} />
              </label>
              <button type="button" className="button quiet" onClick={() => setViewing([o])} aria-label={`View order #${o.orderNumber}`}>View</button>
              <button type="button" className="button quiet" onClick={() => setOrders(orders.filter((x) => x !== o))} aria-label={`Remove order #${o.orderNumber}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}

      <div className="unit-choice">
        <span id="new-unit-label">Shipping as</span>
        <div className="segmented" role="radiogroup" aria-labelledby="new-unit-label">
          <button type="button" aria-pressed={unitType === 'pallet'} onClick={() => setUnitType('pallet')}>Pallets</button>
          <button type="button" aria-pressed={unitType === 'carton'} onClick={() => setUnitType('carton')}>Loose cartons</button>
        </div>
      </div>
      <label className="check-field">
        <input type="checkbox" checked={partial} onChange={(e) => setPartial(e.target.checked)} />
        <span>Partial shipment — the rest of the order will be sent later</span>
      </label>
      <p className="muted">Freight and delivery address can be filled in now or at final review.</p>
      <div className="grid-2">
        <label className="field">
          <span>Freight carrier</span>
          <input value={freightCarrier} onChange={(e) => setFreightCarrier(e.target.value)} placeholder="TFM Express" />
        </label>
        <label className="field">
          <span>Dispatch date</span>
          <input type="date" value={shipDate} onChange={(e) => setShipDate(e.target.value)} />
        </label>
      </div>
      <AddressFields value={shipTo} onChange={setShipTo} />
      <label className="field">
        <span>Notes or special instructions</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="actions">
        <button className="button primary" onClick={create} disabled={busy || orders.length === 0 || !customerName.trim()}>Create packing list</button>
      </div>
      {viewing && <OrderModal orders={viewing} onClose={() => setViewing(null)} />}
    </main>
  );
}
