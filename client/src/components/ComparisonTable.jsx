import { num } from '../format.js';

const STATUS = {
  ok: () => 'Matches the order',
  short: (r) => `${num(-r.diff)} short`,
  over: (r) => `${num(r.diff)} over`,
  not_in_order: () => 'Not in the order',
};

export default function ComparisonTable({ rows }) {
  return (
    <div className="table-wrap"><table className="table comparison">
      <thead><tr><th>Product in Shopify</th><th className="n">Ordered</th><th className="n">Packed</th><th>Result</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.productName} className={`cmp-${r.status}`}>
            <td>{r.productName}</td><td className="n">{num(r.ordered)}</td><td className="n">{num(r.packed)}</td>
            <td><span className={`pill ${r.status === 'ok' ? 'pill-ok' : r.status === 'not_in_order' ? 'pill-error' : 'pill-warn'}`}>{STATUS[r.status](r)}</span></td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
