import request from 'supertest';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { buildDeps } from '../src/deps.js';
import { makeTestDb } from './helpers/test-db.js';

test('serve o index.html do client em rotas do app, e /api continua JSON', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dist-'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Packing List</title>');
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'assets', 'app.js'), 'console.log(1)');
  const app = createApp({ db: await makeTestDb(), staticDir: dir });
  expect((await request(app).get('/')).text).toContain('Packing List');
  expect((await request(app).get('/history/abc')).text).toContain('Packing List');
  expect((await request(app).get('/assets/app.js')).text).toContain('console.log');
  const api = await request(app).get('/api/nope');
  expect(api.status).toBe(404);
  expect(api.body).toEqual({ error: 'not_found' });
});

test('buildDeps sem Shopify/SharePoint/Teams usa storage local e deixa o resto vazio', () => {
  const deps = buildDeps({ LOCAL_STORAGE_DIR: mkdtempSync(path.join(tmpdir(), 'st-')) }, { db: {} });
  expect(deps.shopify).toBeUndefined();
  expect(deps.teams).toBeUndefined();
  expect(typeof deps.storage.put).toBe('function');
});

test('buildDeps com todas as variáveis monta Shopify, SharePoint e Teams', () => {
  const deps = buildDeps({
    SHOPIFY_SHOP: 's.myshopify.com', SHOPIFY_ADMIN_TOKEN: 't', GRAPH_TENANT_ID: 'a', GRAPH_CLIENT_ID: 'b',
    GRAPH_CLIENT_SECRET: 'c', SHAREPOINT_DRIVE_ID: 'd', TEAMS_WEBHOOK_URL: 'https://hook', APP_URL: 'https://app',
  }, { db: {} });
  expect(typeof deps.shopify.getOrder).toBe('function');
  expect(typeof deps.storage.folderUrl).toBe('function');
  expect(typeof deps.teams.post).toBe('function');
  expect(deps.appUrl).toBe('https://app');
});

test('SharePoint folderUrl devolve o webUrl da pasta', async () => {
  const { createSharePointStorage } = await import('../src/integrations/storage.js');
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ webUrl: 'https://sp/folder' }) });
  const s = createSharePointStorage({ driveId: 'd', getToken: async () => 't', fetch });
  expect(await s.folderUrl('PackingLists/x')).toBe('https://sp/folder');
  expect(fetch.mock.calls[0][0]).toBe('https://graph.microsoft.com/v1.0/drives/d/root:/PackingLists/x');
});
