import { Link } from 'react-router-dom';
import { day } from '../format.js';

// "Shipment 2 of 3" for split orders, with links to the other shipments of the same order.
export default function ShipmentsOfOrder({ shipments }) {
  if (!shipments || shipments.length < 2) return null;
  const current = shipments.find((s) => s.current);
  return (
    <nav className="shipments-of-order" aria-label="Shipments of this order">
      {current && <strong>Shipment {current.number} of {shipments.length}</strong>}
      {shipments.filter((s) => !s.current).map((s) => (
        <Link key={s.id} to={`/history/${s.id}`}>Shipment {s.number}{s.completedAt ? ` · ${day(s.completedAt)}` : ''}</Link>
      ))}
    </nav>
  );
}
