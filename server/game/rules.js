export const OVERS = 10;

export const isLegal = (ball) => ball.extra_type !== 'wide' && ball.extra_type !== 'noball';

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