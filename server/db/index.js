import pg from 'pg';

export const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
    max: 5,
});

pool.on('error', (err) => {
    console.error('Database pool error:', err.message);
});