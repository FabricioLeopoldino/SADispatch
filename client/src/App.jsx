import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom';
import { api, setUnauthorizedHandler } from './api.js';
import Login from './screens/Login.jsx';
import Home from './screens/Home.jsx';
import NewPackingList from './screens/NewPackingList.jsx';
import Settings from './screens/Settings.jsx';
import History from './screens/History.jsx';
import Queue from './screens/Queue.jsx';
import PackingListPage from './screens/PackingListPage.jsx';

const IDLE_MS = 5 * 60 * 1000;

export function AppRoutes({ user }) {
  const allow = (roles, el) => (user.role === 'admin' || roles.includes(user.role) ? el : <Navigate to="/" replace />);
  return (
    <Routes>
      <Route path="/" element={<Home user={user} />} />
      <Route path="/new" element={allow(['manager'], <NewPackingList />)} />
      <Route path="/build" element={allow(['assistant', 'manager'], <Queue title="Build pallets" statuses={['assembling', 'rejected']} empty="Nothing to build. New packing lists appear here once the manager creates them." />)} />
      <Route path="/check" element={allow(['checker', 'manager'], <Queue title="Check pallets" statuses={['checking']} empty="Nothing waiting for a check." />)} />
      <Route path="/final" element={allow(['manager'], <Queue title="Review" statuses={['final_review']} empty="Nothing waiting for review." />)} />
      <Route path="/dispatch" element={allow(['checker', 'manager'], <Queue title="Final review" statuses={['dispatch']} empty="Nothing waiting for the final photos." />)} />
      <Route path="/packing-lists/:id" element={<PackingListPage user={user} />} />
      <Route path="/history" element={<History />} />
      <Route path="/history/:id" element={<PackingListPage user={user} archive />} />
      <Route path="/settings" element={allow([], <Settings />)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const timer = useRef(null);

  const logout = useCallback(async () => {
    await api.post('/api/auth/logout').catch(() => {});
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api.get('/api/auth/me').then(setUser).catch(() => setUser(null));
  }, []);

  // Shared iPad: sign out after 5 minutes without a touch, so nobody signs as someone else.
  useEffect(() => {
    if (!user) return undefined;
    const reset = () => { clearTimeout(timer.current); timer.current = setTimeout(logout, IDLE_MS); };
    reset();
    const events = ['pointerdown', 'keydown'];
    events.forEach((e) => window.addEventListener(e, reset));
    return () => { clearTimeout(timer.current); events.forEach((e) => window.removeEventListener(e, reset)); };
  }, [user, logout]);

  if (user === undefined) return null;
  if (!user) return <Login onLogin={setUser} />;
  return (
    <BrowserRouter>
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Menu"><img src="/logo.png" alt="Scent Australia" /></Link>
        <span className="topbar-user">{user.name}</span>
        <button className="button quiet" onClick={logout}>Sign out</button>
      </header>
      <AppRoutes user={user} />
    </BrowserRouter>
  );
}
