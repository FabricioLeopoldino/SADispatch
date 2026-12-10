import { num } from '../format.js';

// The same table that is printed on the pallet label.
export default function PalletTable({ pallet, compact = false }) {
  return (
    <div className="table-wrap"><table className={`table pallet-table ${compact ? 'compact' : ''}`}>
      <thead>
        <tr><th className="c">#</th><th>Product</th><th className="n">Cartons</th><th className="n">Units per carton</th><th className="n">Total units</th></tr>
      </thead>
      <tbody>
        {pallet.items.flatMap((item) => item.lines.map((l) => (
          <tr key={`${item.id}-${l.n}`}>
            <td className="c">{l.n}</td><td>{l.product}</td><td className="n">{num(l.cartons)}</td>
            <td className="n">{num(l.unitsPerCarton)}</td><td className="n">{num(l.totalUnits)}</td>
          </tr>
        )))}
      </tbody>
      <tfoot>
        <tr><td /><td>Total</td><td className="n">{num(pallet.totals.cartons)}</td><td /><td className="n">{num(pallet.totals.units)}</td></tr>
      </tfoot>
    </table></div>
  );
}
