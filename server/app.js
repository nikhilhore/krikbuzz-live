// Builds the Express app. No listening or simulator here, so tests can import it.
import express from 'express';
import { join } from 'node:path';
import { authRouter } from './routes/auth.js';
import { matchesRouter } from './routes/matches.js';
import { predictionsRouter } from './routes/predictions.js';
import { chatRouter } from './routes/chat.js';
import { askRouter } from './routes/ask.js';

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

// the built React app
app.use(express.static(join(import.meta.dirname, '../client/dist')));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/matches', predictionsRouter);
app.use('/api/matches', chatRouter);
app.use('/api/matches', askRouter);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// last stop for errors: log the details, but don't leak them to the user
app.use((err, req, res, next) => {
    console.error(err);
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message });
});
