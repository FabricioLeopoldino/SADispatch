import { isWarehouseHours } from '../config/warehouse-hours.js';

// Keeps Neon awake only during warehouse hours, so the free tier lasts the month.
export function startDbKeepalive({ db, clock = { now: () => new Date() }, intervalMs = 240000, log = console.error }) {
  const timer = setInterval(() => {
    if (!isWarehouseHours(clock.now())) return;
    try {
      Promise.resolve(db.query('SELECT 1')).catch((err) => log('db keepalive failed:', err.message));
    } catch (err) {
      log('db keepalive failed:', err.message);
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
