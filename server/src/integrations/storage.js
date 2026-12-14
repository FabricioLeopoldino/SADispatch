import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';

// Storage = { put(key, buffer, contentType) -> { key, webUrl }, get(key) -> Buffer, remove(key) }.

export function folderName({ date, customer, orders }) {
  const clean = (s) => String(s).replace(/["*:<>?/\\|#%]/g, ' ').replace(/\s+/g, ' ').trim();
  return clean(`${date} ${clean(customer)} ${orders.join('-')}`);
}

export function createLocalStorage(dir) {
  const root = path.resolve(dir);
  const resolve = (key) => {
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error('Invalid storage key');
    return full;
  };
  return {
    kind: 'local',
    async put(key, buffer) {
      const full = resolve(key);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, buffer);
      return { key, webUrl: null };
    },
    get: (key) => readFile(resolve(key)),
    remove: (key) => rm(resolve(key), { force: true }),
  };
}

// Keeps files in Postgres (table stored_files). Used when SharePoint is not set up: the host's disk is temporary.
export function createDbStorage(db) {
  return {
    kind: 'db',
    async put(key, buffer, contentType) {
      await db.query(
        `insert into stored_files (key, content, content_type, bytes) values ($1, $2, $3, $4)
         on conflict (key) do update set content = excluded.content, content_type = excluded.content_type, bytes = excluded.bytes, created_at = now()`,
        [key, buffer, contentType ?? null, buffer.length]);
      return { key, webUrl: null };
    },
    async get(key) {
      const { rows } = await db.query('select content from stored_files where key = $1', [key]);
      if (!rows[0]) throw new Error(`File not found: ${key}`);
      return Buffer.from(rows[0].content);
    },
    async remove(key) {
      await db.query('delete from stored_files where key = $1', [key]);
    },
  };
}

const GRAPH = 'https://graph.microsoft.com/v1.0';
const SIMPLE_LIMIT = 4 * 1024 * 1024;
const CHUNK = 10 * 320 * 1024; // Graph requires multiples of 320 KiB

// SharePoint document library via Microsoft Graph (app permission Sites.Selected on one site).
export function createSharePointStorage({ driveId, getToken, fetch = globalThis.fetch }) {
  const itemUrl = (key) => `${GRAPH}/drives/${driveId}/root:/${key.split('/').map(encodeURIComponent).join('/')}`;

  async function call(url, init = {}) {
    const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await getToken()}`, ...(init.headers ?? {}) } });
    if (!res.ok) throw new Error(`SharePoint HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res;
  }

  return {
    async put(key, buffer, contentType = 'application/octet-stream') {
      if (buffer.length <= SIMPLE_LIMIT) {
        const res = await call(`${itemUrl(key)}:/content`, { method: 'PUT', headers: { 'Content-Type': contentType }, body: buffer });
        return { key, webUrl: (await res.json()).webUrl ?? null };
      }
      const session = await (await call(`${itemUrl(key)}:/createUploadSession`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }),
      })).json();
      let last;
      for (let start = 0; start < buffer.length; start += CHUNK) {
        const end = Math.min(start + CHUNK, buffer.length) - 1;
        // The upload URL is pre-authorised: no Authorization header.
        last = await fetch(session.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${buffer.length}` },
          body: buffer.subarray(start, end + 1),
        });
        if (!last.ok) throw new Error(`SharePoint upload HTTP ${last.status}`);
      }
      return { key, webUrl: (await last.json()).webUrl ?? null };
    },
    async get(key) {
      const res = await call(`${itemUrl(key)}:/content`);
      return Buffer.from(await res.arrayBuffer());
    },
    async remove(key) {
      await call(itemUrl(key), { method: 'DELETE' });
    },
    async folderUrl(folder) {
      return (await (await call(itemUrl(folder))).json()).webUrl ?? null;
    },
  };
}
