import 'dotenv/config';
import express from 'express';
import pg from 'pg';

const app = express();
const PORT = process.env.PORT || 3000;

export const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
    console.error('Database pool error:', err.message);
});

app.get('/api/health', (req, res) => {
    res.status(200).json({ "status": "ok" });
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});