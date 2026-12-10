import { useEffect, useRef } from 'react';
import { num } from '../format.js';

// Read-only view of Shopify order lines, opened from any step.
export default function OrderModal({ orders, onClose, packedByProduct }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Shopify order" tabIndex={-1} ref={ref}
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header className="modal-head">
          <h2>{orders.length === 1 ? `Order #${orders[0].orderNumber}` : `Orders ${orders.map((o) => `#${o.orderNumber}`).join(', ')}`}</h2>
          <button className="button quiet" onClick={onClose}>Close</button>
        </header>
        {orders.map((o) => { const split = o.lines.some((l) => (l.shippedBefore ?? 0) > 0); return (
          <section key={o.orderNumber} className="order-block">
            {orders.length > 1 && <h3>#{o.orderNumber} · {o.company}</h3>}
            <table className="table">
              <thead><tr>
                <th>Product</th><th className="n">Ordered</th>
                {split && <><th className="n">Already sent</th><th className="n">To send</th></>}
                {packedByProduct && <th className="n">Packed</th>}
              </tr></thead>
              <tbody>
                {o.lines.map((l) => (
                  <tr key={l.productName}>
                    <td>{l.productName}</td>
                    <td className="n">{num(l.quantity)}</td>
                    {split && <><td className="n">{num(l.shippedBefore ?? 0)}</td><td className="n">{num(l.quantity - (l.shippedBefore ?? 0))}</td></>}
                    {packedByProduct && <td className="n">{num(packedByProduct[l.productName] ?? 0)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ); })}
      </div>
    </div>
  );
}
