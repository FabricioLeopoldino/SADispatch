// Keeps the app to the company network: with ALLOWED_IPS set, only those public IPs get in.
// Render passes the visitor's IP in X-Forwarded-For; with 'trust proxy' set, Express reads it as req.ip.

export function parseAllowedIps(value) {
  return String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

const clean = (ip) => String(ip ?? '').replace(/^::ffff:/, '');

const blockedPage = (ip) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SA Dispatch</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#1E2A1F}h1{color:#2F4A2D}p{line-height:1.5}code{background:#EEF1EC;padding:.1rem .35rem;border-radius:4px}</style></head>
<body><h1>SA Dispatch</h1><p>SA Dispatch only works on the Scent Australia Wi-Fi. Connect to the warehouse or office Wi-Fi and try again.</p>
<p>Your network: <code>${ip.replace(/[^0-9a-fA-F.:]/g, '')}</code></p></body></html>`;

export function networkGuard(allowedIps = []) {
  const allowed = new Set(allowedIps.map(clean));
  const isAllowed = (req) => allowed.size === 0 || allowed.has(clean(req.ip));
  return {
    isAllowed,
    middleware(req, res, next) {
      if (req.path === '/api/health' || req.path === '/api/network' || isAllowed(req)) return next();
      const ip = clean(req.ip);
      console.warn(`blocked request from ${ip} to ${req.path}`);
      if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'network_not_allowed', ip });
      return res.status(403).type('html').send(blockedPage(ip));
    },
  };
}
