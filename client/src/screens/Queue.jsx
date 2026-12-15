import { plural } from '../format.js';
import { unitWords } from '../../../shared/calc.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, describeError } from '../api.js';
import { day, STATUS_LABEL } from '../format.js';

// Lists packing lists waiting at one step.
export default function Queue({ title, statuses, empty }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all(statuses.map((s) => api.get(`/api/packing-lists?status=${s}`)))
      .then((lists) => setRows(lists.flat()))
      .catch((e) => setError(describeError(e)));
  }, [statuses.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="page">
      <h1>{title}</h1>
      {error && <p className="notice error">{error}</p>}
      {rows && rows.length === 0 && <p className="empty">{empty}</p>}
      <ul className="cards">
        {rows?.map((r) => (
          <li key={r.id}>
            <Link className="card" to={`/packing-lists/${r.id}`}>
              <span className="card-title">{r.customerName}</span>
              <span>Orders {r.orderNumbers.map((o) => `#${o}`).join(', ')} · {plural(r.palletCount, unitWords(r.unitType).lower)}</span>
              <span className="muted">{STATUS_LABEL[r.status]} · started {day(r.createdAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
