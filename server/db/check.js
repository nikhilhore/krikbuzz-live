import 'dotenv/config';
import { pool } from '../index.js';

const { rows } = await pool.query('SELECT * FROM matches WHERE id = $1', ['demo']);

console.log(rows);

await pool.end();