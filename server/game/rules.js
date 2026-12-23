// Overs per innings in the demo match
export const OVERS = 10;

// Wides and no-balls don't count towards the six balls of an over
export const isLegal = (ball) => ball.extra_type !== 'wide' && ball.extra_type !== 'noball';

// The score is always calculated from balls, never stored, so it can't drift
export function summarize(balls) {
    let runs = 0, wickets = 0, legal = 0;
    for (const ball of balls) {
        runs += ball.runs_bat + ball.extras;
        if (ball.wicket_type) wickets++;
        if (isLegal(ball)) legal++;
    }
    return {
        runs,
        wickets,
        overs: `${Math.floor(legal / 6)}.${legal % 6}`,
        run_rate: legal ? Number(((runs * 6) / legal).toFixed(2)) : 0,
    };
}