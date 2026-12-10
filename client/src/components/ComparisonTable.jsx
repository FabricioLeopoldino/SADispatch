import { num } from '../format.js';

const STATUS = {
  ok: () => 'Matches the order',
  short: (r) => `${num(-r.diff)} short`,
  over: (r) => `${num(r.diff)} over`,
  partial: (r) => `Partial · ${num(r.remaining)} to follow`,
  not_in_order: () => 'Not in the order',
};

const PILL = { ok: 'pill-ok', not_in_order: 'pill-error', partial: 'pill-info' };

// "Already sent" and "To send" only appear when part of an order left in an earlier shipment.
export default function ComparisonTable({ rows }) {
  const split = rows.some((r) => (r.shippedBefore ?? 0) > 0);
  return (
    <div className="table-wrap"><table className="table comparison">
      <thead><tr>
        <th>Product in Shopify</th><th className="n">Ordered</th>
        {split && <><th className="n">Already sent</th><th className="n">To send</th></>}
        <th className="n">Packed</th><th>Result</th>
      </tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.productName} className={`cmp-${r.status}`}>
            <td>{r.productName}</td><td className="n">{num(r.ordered)}</td>
            {split && <><td className="n">{num(r.shippedBefore ?? 0)}</td><td className="n">{num(r.toSend ?? r.ordered)}</td></>}
            <td className="n">{num(r.packed)}</td>
            <td><span className={`pill ${PILL[r.status] ?? 'pill-warn'}`}>{STATUS[r.status](r)}</span></td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
