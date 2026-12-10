import request from 'supertest';
import { createApp } from '../src/app.js';

test('health não toca no banco', async () => {
  const db = { query: vi.fn() };
  const res = await request(createApp({ db })).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
  expect(db.query).not.toHaveBeenCalled();
});
