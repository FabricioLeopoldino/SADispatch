import { num } from '../format.js';
import { unitWords } from '../../../shared/calc.js';

// Visual check of what the pallets hold against what the order still needs, product by product.
function verdict(r) {
  if (r.status === 'ok') return { tone: 'ok', text: 'All there' };
  if (r.status === 'short') return { tone: 'warn', text: `${num(-r.diff)} missing` };
  if (r.status === 'over') return { tone: 'warn', text: `${num(r.diff)} too many` };
  if (r.status === 'partial') return { tone: 'info', text: `${num(r.remaining)} to follow later` };
  return { tone: 'error', text: 'Not in the order' };
}

export function summarize(rows) {
  const bad = rows.filter((r) => r.status === 'short' || r.status === 'over' || r.status === 'not_in_order');
  const missing = rows.reduce((s, r) => s + (r.status === 'short' ? -r.diff : 0), 0);
  const extra = rows.reduce((s, r) => s + (r.status === 'over' ? r.diff : r.status === 'not_in_order' ? r.packed : 0), 0);
  const toFollow = rows.reduce((s, r) => s + (r.status === 'partial' ? r.remaining : 0), 0);
  return { bad, missing, extra, toFollow };
}

export function mismatchSentence(rows) {
  const { missing, extra } = summarize(rows);
  return [missing && `${num(missing)} unit${missing === 1 ? '' : 's'} missing`, extra && `${num(extra)} unit${extra === 1 ? '' : 's'} too many`]
    .filter(Boolean).join(' and ');
}

export default function OrderCheck({ rows, unitType = 'pallet' }) {
  const w = unitWords(unitType);
  const { bad, toFollow } = summarize(rows);
  const needed = rows.reduce((s, r) => s + (r.toSend ?? r.ordered), 0);
  const packed = rows.reduce((s, r) => s + r.packed, 0);
  return (
    <section className="order-check" aria-label="Order check">
      <div className={`order-check-head ${bad.length ? 'warn' : 'ok'}`} role="status">
        <p className="order-check-title">
          {bad.length === 0 ? 'Everything matches the order'
            : `${bad.length === 1 ? '1 product does not' : `${bad.length} products do not`} match the order — ${mismatchSentence(rows)}`}
        </p>
        <p className="order-check-totals">Order needs {num(needed)} units · {w.lowerMany} hold {num(packed)}{toFollow > 0 && ` · ${num(toFollow)} to follow later`}</p>
      </div>
      <ul className="order-check-list">
        {rows.map((r) => {
          const need = r.toSend ?? r.ordered;
          const v = verdict(r);
          const pct = need > 0 ? Math.min(100, Math.round((r.packed / need) * 100)) : 100;
          return (
            <li key={r.productName} className={`order-check-row tone-${v.tone}`}>
              <div className="order-check-name">
                <span>{r.productName}</span>
                <span className={`pill pill-${v.tone}`}>{v.text}</span>
              </div>
              <div className="order-check-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
              <dl className="order-check-nums">
                <div><dt>Needed</dt><dd>{num(need)}</dd></div>
                <div><dt>On {w.lowerMany}</dt><dd>{num(r.packed)}</dd></div>
                <div><dt>{r.packed > need ? 'Too many' : 'Missing'}</dt><dd>{num(Math.abs(need - r.packed))}</dd></div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
