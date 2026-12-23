import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../index.js';

export const authRouter = Router();

function reply(res, status, row) {
    const user = { id: row.id, email: row.email, name: row.name, role: row.role };
    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.status(status).json({ token, user });
}

authRouter.post('/signup', async (req, res) => {
    const { email, password, name } = req.body ?? {};

    if (typeof email !== 'string' || !email.includes('@')
        || typeof password !== 'string' || password.length < 8 || password.length > 72
        || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Valid email, name and 8-72 character password required' });
    }

    const hash = await bcrypt.hash(password, 10);

    try {
        const { rows } = await pool.query(
            'INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING *',
            [email.trim().toLowerCase(), hash, name.trim()]
        );

        reply(res, 201, rows[0]);
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ error: 'Email already registered' });
        }

        throw err;
    }
});

authRouter.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Email and password required' });
    }

    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email.trim().toLowerCase()]);
    const ok = rows[0] && await bcrypt.compare(password, rows[0].password_hash);

    if (!ok) {
        return res.status(401).json({ error: 'Invalid email or password' });
    }

    reply(res, 200, rows[0]);
});