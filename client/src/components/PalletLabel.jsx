import { num } from '../format.js';
import { unitWords, unitTotalsText } from '../../../shared/calc.js';

// Big header that mirrors the printed label: what you see here is what goes on the pallet.
export default function PalletLabel({ position, count, totals, unitType = 'pallet' }) {
  return (
    <div className="pallet-label">
      <p className="pallet-label-title">{unitWords(unitType).one} {position} of {count}</p>
      <p className="pallet-label-totals">{unitTotalsText(totals, unitType, num)}</p>
    </div>
  );
}
