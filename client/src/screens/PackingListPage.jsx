import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmButton from '../components/ConfirmButton.jsx';
import { usePackingList } from '../usePackingList.js';
import { STATUS_LABEL, statusLabel } from '../format.js';
import FollowUp from './FollowUp.jsx';
import Check from './Check.jsx';
import FinalReview from './FinalReview.jsx';
import HistoryDetail from './HistoryDetail.jsx';
import DispatchReview from '../components/DispatchReview.jsx';
import ShipmentsOfOrder from '../components/ShipmentsOfOrder.jsx';

const can = (user, roles) => user.role === 'admin' || roles.includes(user.role);

// Opens the right step for this packing list and this person.
export default function PackingListPage({ user, archive = false }) {
  const { id } = useParams();
  const { pl, notice, mutate, reload } = usePackingList(id);
  const navigate = useNavigate();
  if (!pl) return <main className="page">{notice ? <p className="notice error">{notice}</p> : <p className="muted">Loading…</p>}</main>;

  const props = { pl, mutate, reload, user };
  let body;
  if (!archive && pl.dispatchPending && !can(user, ['manager']) && can(user, ['checker'])) body = <div className="page"><DispatchReview {...props} /></div>;
  else if (archive || (pl.status === 'completed' && !can(user, ['manager']))) body = <HistoryDetail {...props} />;
  else if (['assembling', 'rejected'].includes(pl.status) && can(user, ['assistant', 'manager'])) body = <FollowUp {...props} />;
  else if (pl.status === 'checking' && can(user, ['checker', 'manager'])) body = <Check key={pl.checkRound} {...props} />;
  else if (['final_review', 'completed'].includes(pl.status) && can(user, ['manager'])) body = <FinalReview {...props} />;
  else body = <p className="empty"><strong>{STATUS_LABEL[pl.status]}</strong> <Link to="/">Back to menu</Link></p>;

  return (
    <main className="pl-page">
      <header className="pl-head">
        <div>
          <h1>{pl.customerName}</h1>
          <p className="muted">Orders {pl.orderNumbers.map((o) => `#${o}`).join(', ')} · {statusLabel(pl)}{pl.partial ? ' · Partial shipment' : ''}</p>
          <ShipmentsOfOrder shipments={pl.shipmentsOfOrder} />
        </div>
      </header>
      {notice && <p className="notice" role="status">{notice}</p>}
      {body}
      {pl.status !== 'completed' && !archive && can(user, ['manager']) && (
        <div className="pl-delete">
          <ConfirmButton label="Delete this packing list"
            message={`Delete this packing list for order ${pl.orderNumbers.map((o) => `#${o}`).join(', ')}? Everything packed and its photos are removed.`}
            onConfirm={async () => {
              const done = await mutate(async () => { await api.del(`/api/packing-lists/${pl.id}`); return { deleted: true }; });
              if (done) navigate('/');
            }} />
        </div>
      )}
    </main>
  );
}
