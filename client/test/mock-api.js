// Route-table fetch mock: routes = { 'GET /api/auth/me': (body, url) => [status, json] }.
export function mockApi(routes) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    const path = String(url).split('?')[0];
    const body = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ method, path, url: String(url), body });
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ');
      if (m !== method) return false;
      const re = new RegExp(`^${p.replace(/:[^/]+/g, '[^/]+')}$`);
      return re.test(path);
    });
    const [status, json] = key ? await routes[key](body, String(url)) : [404, { error: 'not_found' }];
    return {
      ok: status < 400, status,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => json, text: async () => JSON.stringify(json), blob: async () => new Blob([JSON.stringify(json)]),
    };
  });
  return calls;
}
