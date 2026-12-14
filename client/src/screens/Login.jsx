import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { time } from '../format.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];

export default function Login({ onLogin }) {
  const [users, setUsers] = useState([]);
  const [user, setUser] = useState(null);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get('/api/auth/users').then(setUsers).catch(() => setMessage('No connection. Check the Wi-Fi.')); }, []);

  async function submit(full) {
    setBusy(true);
    try {
      onLogin(await api.post('/api/auth/login', { userId: user.id, pin: full }));
    } catch (err) {
      const b = err instanceof ApiError ? err.body : {};
      if (b.error === 'invalid_pin') setMessage(`Wrong PIN — ${b.attemptsLeft} attempt${b.attemptsLeft === 1 ? '' : 's'} left`);
      else if (b.error === 'locked') setMessage(`Locked until ${time(b.until)}. Ask a manager to unlock.`);
      else setMessage('No connection. Check the Wi-Fi and try again.');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  const digits = user?.pinLength ?? 4;

  function press(k) {
    if (busy) return;
    if (k === 'clear') return setPin('');
    if (k === 'back') return setPin((p) => p.slice(0, -1));
    const next = (pin + k).slice(0, digits);
    setPin(next);
    setMessage('');
    if (next.length === digits) submit(next);
  }

  return (
    <main className="login">
      <img className="login-logo" src="/logo.png" alt="Scent Australia" />
      {!user ? (
        <section>
          <h1>Who is packing today?</h1>
          <div className="name-grid">
            {users.map((u) => <button key={u.id} className="name-tile" onClick={() => { setUser(u); setPin(''); setMessage(''); }}>{u.name}</button>)}
          </div>
          {message && <p className="notice error" role="alert">{message}</p>}
        </section>
      ) : (
        <section className="pin-panel">
          <h1>Hi {user.name}, enter your PIN</h1>
          <div className="pin-dots" data-testid="pin-dots" data-filled={pin.length} aria-label={`${pin.length} of ${digits} digits entered`}>
            {Array.from({ length: digits }, (_, i) => i).map((i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}
          </div>
          {message && <p className="notice error" role="alert">{message}</p>}
          <div className="keypad">
            {KEYS.map((k) => (
              <button key={k} className={`key ${k.length > 1 ? 'key-fn' : ''}`} onClick={() => press(k)}
                aria-label={k === 'back' ? 'Delete last digit' : k === 'clear' ? 'Clear PIN' : k}>
                {k === 'back' ? '⌫' : k === 'clear' ? 'Clear' : k}
              </button>
            ))}
          </div>
          <button className="link-button" onClick={() => setUser(null)}>Not {user.name}? Pick another name</button>
        </section>
      )}
    </main>
  );
}
