import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLocalStorage, createSharePointStorage, folderName } from '../../src/integrations/storage.js';

test('LocalStorage put/get/remove', async () => {
  const s = createLocalStorage(mkdtempSync(path.join(tmpdir(), 'st-')));
  const out = await s.put('A B/c.jpg', Buffer.from('x'), 'image/jpeg');
  expect(out.key).toBe('A B/c.jpg');
  expect(await s.get('A B/c.jpg')).toEqual(Buffer.from('x'));
  await s.remove('A B/c.jpg');
  await expect(s.get('A B/c.jpg')).rejects.toThrow();
});

test('LocalStorage recusa caminho fora da pasta', async () => {
  const s = createLocalStorage(mkdtempSync(path.join(tmpdir(), 'st-')));
  await expect(s.put('../evil.txt', Buffer.from('x'))).rejects.toThrow();
});

test('folderName limpa caracteres proibidos no SharePoint', () => {
  expect(folderName({ date: '2026-12-10', customer: 'A/B: "C"?', orders: ['1', '2'] })).toBe('2026-12-10 A B C 1-2');
});

test('SharePoint: PUT no caminho certo com Bearer', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'item1', webUrl: 'https://sp/item1' }) });
  const s = createSharePointStorage({ driveId: 'd1', getToken: async () => 'tok', fetch });
  const out = await s.put('PackingLists/x/photos/a.jpg', Buffer.from('x'), 'image/jpeg');
  expect(out).toEqual({ key: 'PackingLists/x/photos/a.jpg', webUrl: 'https://sp/item1' });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://graph.microsoft.com/v1.0/drives/d1/root:/PackingLists/x/photos/a.jpg:/content');
  expect(init.method).toBe('PUT');
  expect(init.headers.Authorization).toBe('Bearer tok');
});

test('SharePoint: arquivo > 4 MB usa upload session em partes', async () => {
  const calls = [];
  const fetch = vi.fn(async (url, init) => {
    calls.push([url, init?.method, init?.headers?.['Content-Range']]);
    if (url.endsWith('createUploadSession')) return { ok: true, status: 200, json: async () => ({ uploadUrl: 'https://up/session' }) };
    const done = init.headers['Content-Range'].endsWith(`/${5 * 1024 * 1024}`) && init.headers['Content-Range'].includes(`-${5 * 1024 * 1024 - 1}/`);
    return { ok: true, status: done ? 201 : 202, json: async () => (done ? { webUrl: 'https://sp/big' } : {}) };
  });
  const s = createSharePointStorage({ driveId: 'd1', getToken: async () => 'tok', fetch });
  const out = await s.put('big.jpg', Buffer.alloc(5 * 1024 * 1024), 'image/jpeg');
  expect(out.webUrl).toBe('https://sp/big');
  expect(calls[0][0]).toContain('createUploadSession');
  expect(calls.slice(1).map((c) => c[2])).toEqual(['bytes 0-3276799/5242880', 'bytes 3276800-5242879/5242880']);
});

test('SharePoint: erro HTTP vira exceção', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => 'denied' });
  const s = createSharePointStorage({ driveId: 'd1', getToken: async () => 'tok', fetch });
  await expect(s.put('a.jpg', Buffer.from('x'))).rejects.toThrow(/403/);
});
