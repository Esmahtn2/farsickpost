import pg from 'pg';

let pool = null;

/** DATABASE_URL tanımlıysa tek bir bağlantı havuzu; değilse null. */
export function getDb() {
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString) return null;
  if (!pool) {
    pool = new pg.Pool({ connectionString, max: 3, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 });
    pool.on('error', (err) => console.error('[waitlist] bağlantı koptu:', err.code || err.name));
  }
  return pool;
}
