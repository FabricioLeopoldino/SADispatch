export class HttpError extends Error {
  constructor(status, error, extra = {}) {
    super(error);
    this.status = status;
    this.body = { error, ...extra };
  }
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json(err.body);
  if (err?.name === 'ZodError') return res.status(400).json({ error: 'invalid_input', issues: err.issues });
  if (err?.code === '23505') return res.status(409).json({ error: 'duplicate' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
  console.error(err);
  return res.status(500).json({ error: 'server_error' });
}
