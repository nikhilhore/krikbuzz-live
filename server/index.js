// Entry point: check settings, start the server, then start bowling.
import 'dotenv/config';
import { app } from './app.js';
import { startSimulator } from './game/simulator.js';
import { startScoring } from './game/scoring.js';
import { attachHub } from './ws/hub.js';
import { startCommentary } from './ai/commentary.js';
import { generateGame } from './game/generator.js';

for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
    if (!process.env[key]) throw new Error(`${key} is missing`);
}

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, (err) => {
    if (err) throw err;
    console.log(`Server is running on port ${PORT}`);
    startSimulator();
});
attachHub(server);
startScoring();
startCommentary(generateGame()).catch((err) => console.error('Commentary setup failed:', err.message));
