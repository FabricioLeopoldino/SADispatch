import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, describeError } from '../api.js';
import OrderModal from '../components/OrderModal.jsx';

export default function NewPackingList() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [orderInput, setOrderInput] = useState('');
  const [pos, setPos] = useState({});
  const [customerName, setCustomerName] = useState('');
  const [freightCarrier, setFreightCarrier] = useState('');
  const [shipDate, setShipDate] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date()));
  const [notes, setNotes] = useState('');
  const [shipTo, setShipTo] = useState({ company: '', address1: '', address2: '', city: '', province: '', zip: '' });
  const setAddr = (key) => (e) => setShipTo({ ...shipTo, [key]: e.target.value });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);

  async function addOrder(e) {
    e.preventDefault();
    const n = orderInput.replace(/[#\s]/g, '');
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
        customerName: customerName.trim() || undefined, shipTo, freightCarrier, shipDate, notes,
      });
      navigate(`/packing-lists/${pl.id}`);
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>New packing list</h1>
      <form className="row-form" onSubmit={addOrder}>
        <label className="field grow">
          <span>Shopify order number</span>
          <input inputMode="numeric" value={orderInput} onChange={(e) => setOrderInput(e.target.value)} placeholder="38024" />
        </label>
        <button className="button" type="submit" disabled={busy || !orderInput.trim()}>Add order</button>
      </form>
      {error && <p className="notice error" role="alert">{error}</p>}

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

      <div className="grid-2">
        <label className="field">
          <span>Customer name</span>
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        </label>
        <label className="field">
          <span>Freight carrier</span>
          <input value={freightCarrier} onChange={(e) => setFreightCarrier(e.target.value)} placeholder="TFM Express" />
        </label>
        <label className="field">
          <span>Dispatch date</span>
          <input type="date" value={shipDate} onChange={(e) => setShipDate(e.target.value)} />
        </label>
      </div>
      <fieldset className="address-fields">
        <legend>Deliver to</legend>
        <label className="field">
          <span>Deliver to — company / attention</span>
          <input value={shipTo.company} onChange={setAddr('company')} placeholder="STYLERUNNER DC" />
        </label>
        <label className="field">
          <span>Street address</span>
          <input value={shipTo.address1} onChange={setAddr('address1')} autoComplete="off" />
        </label>
        <label className="field">
          <span>Address line 2</span>
          <input value={shipTo.address2} onChange={setAddr('address2')} placeholder="Entrance, unit, warehouse" />
        </label>
        <div className="grid-3">
          <label className="field">
            <span>Suburb</span>
            <input value={shipTo.city} onChange={setAddr('city')} />
          </label>
          <label className="field">
            <span>State</span>
            <input value={shipTo.province} onChange={setAddr('province')} placeholder="VIC" maxLength={20} />
          </label>
          <label className="field">
            <span>Postcode</span>
            <input value={shipTo.zip} onChange={setAddr('zip')} inputMode="numeric" maxLength={12} />
          </label>
        </div>
      </fieldset>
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
