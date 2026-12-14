import { useEffect, useState } from 'react';
import { api, describeError } from '../api.js';

const ROLES = [['assistant', 'Warehouse assistant'], ['checker', 'Checker'], ['manager', 'Warehouse manager'], ['admin', 'Admin (IT)']];
const roleName = Object.fromEntries(ROLES);

export default function Settings() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ name: '', role: 'assistant', pin: '' });
  const [message, setMessage] = useState('');

  useEffect(() => { api.get('/api/users').then(setUsers).catch((e) => setMessage(describeError(e))); }, []);

  const replace = (u) => setUsers((list) => list.map((x) => (x.id === u.id ? u : x)));

  async function add(e) {
    e.preventDefault();
    try {
      const u = await api.post('/api/users', form);
      setUsers((list) => [...list, u].sort((a, b) => a.name.localeCompare(b.name)));
      setForm({ name: '', role: 'assistant', pin: '' });
      setMessage(`${u.name} added`);
    } catch (err) {
      setMessage(err.body?.error === 'duplicate' ? 'Someone already has that name' : describeError(err));
    }
  }

  async function patch(u, body, done) {
    try {
      replace(await api.patch(`/api/users/${u.id}`, body));
      setMessage(done);
    } catch (err) {
      setMessage(describeError(err));
    }
  }

  async function resetPin(u) {
    const pin = window.prompt(`New 6-digit PIN for ${u.name}`);
    if (pin && /^\d{6}$/.test(pin)) await patch(u, { pin }, `PIN changed for ${u.name}`);
    else if (pin) setMessage('PINs are exactly 6 digits');
  }

  const valid = form.name.trim() && /^\d{6}$/.test(form.pin);
  return (
    <main className="page">
      <h1>People and PINs</h1>
      {message && <p className="notice" role="status">{message}</p>}
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Name</th><th>Role</th><th>Status</th><th /></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className={u.active ? '' : 'inactive'}>
              <td>{u.name}</td>
              <td>
                <select aria-label={`Role for ${u.name}`} value={u.role} onChange={(e) => patch(u, { role: e.target.value }, `${u.name} is now ${roleName[e.target.value]}`)}>
                  {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </td>
              <td>
                {!u.active ? 'Inactive' : u.locked ? 'Locked' : 'Active'}
                {u.active && u.pinLength === 4 && <span className="pill pill-warn pin-old">Old 4-digit PIN — change it</span>}
              </td>
              <td className="row-actions">
                {u.locked && <button className="button quiet" onClick={() => patch(u, { unlock: true }, `${u.name} unlocked`)}>Unlock</button>}
                <button className="button quiet" onClick={() => resetPin(u)}>Change PIN</button>
                <button className="button quiet" onClick={() => patch(u, { active: !u.active }, `${u.name} ${u.active ? 'deactivated' : 'reactivated'}`)}>
                  {u.active ? 'Deactivate' : 'Reactivate'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <h2>Add a person</h2>
      <form className="row-form" onSubmit={add}>
        <label className="field grow"><span>Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field"><span>Role</span>
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="field"><span>6-digit PIN</span>
          <input inputMode="numeric" maxLength={6} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })} />
        </label>
        <button className="button primary" type="submit" disabled={!valid}>Add person</button>
      </form>
    </main>
  );
}
