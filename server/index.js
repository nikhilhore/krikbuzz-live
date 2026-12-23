// Entry point: check settings, start the server, then start bowling.
import 'dotenv/config';
import { app } from './app.js';
import { startSimulator } from './game/simulator.js';

for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
    if (!process.env[key]) throw new Error(`${key} is missing`);
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    startSimulator();
});