import { num } from '../format.js';

// Big header that mirrors the printed label: what you see here is what goes on the pallet.
export default function PalletLabel({ position, count, totals }) {
  return (
    <div className="pallet-label">
      <p className="pallet-label-title">Pallet {position} of {count}</p>
      <p className="pallet-label-totals">{num(totals.cartons)} cartons · {num(totals.units)} units</p>
    </div>
  );
}
