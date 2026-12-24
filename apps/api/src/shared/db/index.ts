import { Pool } from 'pg';
import { env } from '../../config/env.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from "./schema/index.js"

export const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
});

// A pool-level error (e.g. Postgres restart) must not crash the process as an
// unhandled event. Queries will surface their own errors; idle clients are replaced.
pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
});

export const db = drizzle(pool, {schema});
