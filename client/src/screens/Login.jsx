import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { time } from '../format.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];
const MAX_DIGITS = 6;

export default function Login({ onLogin }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const ready = name.trim().length > 0 && (pin.length === 4 || pin.length === 6) && !busy;

  async function submit(e) {
    e?.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      onLogin(await api.post('/api/auth/login', { name: name.trim(), pin }));
    } catch (err) {
      const b = err instanceof ApiError ? err.body : {};
      if (b.error === 'locked') setMessage(`Locked until ${time(b.until)}. Ask a manager to unlock.`);
      else if (err instanceof ApiError && err.status < 500) setMessage('Name or PIN is wrong. Try again.');
      else setMessage('No connection. Check the Wi-Fi and try again.');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  // On the iPad the on-screen keyboard covers the keypad. Closing it once, on purpose, keeps the page from jumping.
  function closeKeyboard() {
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
      window.scrollTo(0, 0);
    }
  }

  function press(k) {
    closeKeyboard();
    if (busy) return;
    setMessage('');
    if (k === 'clear') return setPin('');
    if (k === 'back') return setPin((p) => p.slice(0, -1));
    setPin((p) => (p + k).slice(0, MAX_DIGITS));
  }

  return (
    <main className="login">
      <img className="login-logo" src="/logo.png" alt="Scent Australia" />
      <form className="pin-panel" onSubmit={submit}>
        <h1>Sign in</h1>
        <label className="login-name">
          <span>Your name</span>
          <input value={name} onChange={(e) => { setName(e.target.value); setMessage(''); }}
            autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} maxLength={60}
            enterKeyHint="next" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); closeKeyboard(); } }} />
        </label>
        <p className="login-pin-label">Your PIN</p>
        <div className="pin-dots" data-testid="pin-dots" data-filled={pin.length} aria-label={`${pin.length} digits entered`}>
          {Array.from({ length: MAX_DIGITS }, (_, i) => i).map((i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}
        </div>
        {message && <p className="notice error" role="alert">{message}</p>}
        <div className="keypad">
          {KEYS.map((k) => (
            <button type="button" key={k} className={`key ${k.length > 1 ? 'key-fn' : ''}`} onClick={() => press(k)}
              aria-label={k === 'back' ? 'Delete last digit' : k === 'clear' ? 'Clear PIN' : k}>
              {k === 'back' ? '⌫' : k === 'clear' ? 'Clear' : k}
            </button>
          ))}
        </div>
        <button type="submit" className="button primary login-submit" disabled={!ready}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}
