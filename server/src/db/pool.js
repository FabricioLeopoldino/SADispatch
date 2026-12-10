import pg from 'pg';

// db = { query(sql, params) -> { rows }, tx(fn) }. Accepts a connection string or a PGlite instance.
export function createDb(source) {
  if (typeof source === 'string') {
    const pool = new pg.Pool({
      connectionString: source,
      ssl: source.includes('localhost') ? false : { rejectUnauthorized: true },
      max: 5,
      idleTimeoutMillis: 30000,
    });
    return {
      query: (sql, params) => pool.query(sql, params),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const out = await fn({ query: (s, p) => client.query(s, p) });
          await client.query('commit');
          return out;
        } catch (err) {
          await client.query('rollback');
          throw err;
        } finally {
          client.release();
        }
      },
      end: () => pool.end(),
    };
  }
  const lite = source;
  const db = {
    query: (sql, params) => lite.query(sql, params),
    tx: (fn) => lite.transaction((t) => fn({ query: (s, p) => t.query(s, p) })),
    end: () => lite.close(),
  };
  return db;
}
