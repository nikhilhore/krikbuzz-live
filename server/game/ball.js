// one shape for a ball, used by the REST API now and the WebSocket later
export function toBall(row) {
    return {
        type: 'ball',
        seq: row.seq,
        match_id: row.match_id,
        game_no: row.game_no,
        innings: row.innings,
        over: row.over_no,
        ball: row.ball_no,
        batter: row.batter,
        bowler: row.bowler,
        runs_bat: row.runs_bat,
        extras: row.extras,
        extra_type: row.extra_type,
        wicket_type: row.wicket_type,
        player_out: row.player_out,
        commentary: row.commentary,
    };
}