import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import { authRouter } from './routes/auth.js';
import { matchesRouter } from './routes/matches.js';
import { startSimulator } from './game/simulator.js';

const app = express();
const PORT = process.env.PORT || 3000;

export const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
});

pool.on('error', (err) => {
    console.error('Database pool error:', err.message);
});

app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (req, res) => {
    res.status(200).json({ "status": "ok" });
});

app.use('/api/auth', authRouter);

app.use('/api/matches', matchesRouter);

app.use((err, req, res, next) => {
    console.error(err);
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message });
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    startSimulator();
});