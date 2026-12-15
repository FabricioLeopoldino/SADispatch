import { plural } from '../format.js';
import { unitWords } from '../../../shared/calc.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, describeError } from '../api.js';
import { day } from '../format.js';

export default function History() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      api.get(`/api/history${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then(setRows).catch((e) => setError(describeError(e)));
    }, q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <main className="page">
      <h1>History</h1>
      <label className="field"><span>Search by customer, order or PO</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="38024" /></label>
      {error && <p className="notice error">{error}</p>}
      {rows && rows.length === 0 && <p className="empty">{q ? 'Nothing matches that search.' : 'Finished packing lists will show up here.'}</p>}
      <ul className="cards">
        {rows?.map((r) => (
          <li key={r.id}>
            <Link className="card" to={`/history/${r.id}`}>
              <span className="card-title">{r.customerName}</span>
              <span>Orders {r.orderNumbers.map((o) => `#${o}`).join(', ')}{r.poNumbers.length ? ` · PO ${r.poNumbers.join(', ')}` : ''}</span>
              <span className="muted">{day(r.completedAt)} · {plural(r.palletCount, unitWords(r.unitType).lower)}{r.purged ? ' · archived' : ''}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
