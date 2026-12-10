import { startDbKeepalive } from '../src/jobs/db-keepalive.js';

afterEach(() => vi.useRealTimers());

function run(iso) {
  vi.useFakeTimers();
  const db = { query: vi.fn().mockResolvedValue({ rows: [] }) };
  const clock = { now: () => new Date(iso) };
  const stop = startDbKeepalive({ db, clock, intervalMs: 240000 });
  vi.advanceTimersByTime(240000 * 3);
  stop();
  return db;
}

test('pinga 3 vezes dentro do horário', () => {
  const db = run('2026-12-09T23:00:00Z'); // qui 10:00
  expect(db.query).toHaveBeenCalledTimes(3);
  expect(db.query).toHaveBeenCalledWith('SELECT 1');
});

test('não pinga no sábado', () => {
  expect(run('2026-12-12T00:00:00Z').query).not.toHaveBeenCalled();
});

test('erro no ping não derruba o processo', () => {
  vi.useFakeTimers();
  const db = { query: vi.fn().mockRejectedValue(new Error('down')) };
  const stop = startDbKeepalive({ db, clock: { now: () => new Date('2026-12-09T23:00:00Z') }, intervalMs: 1000, log: () => {} });
  expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  stop();
});
