import { q, one, run, parse } from './db.js';
const BAT = ['Arjun','Vikram','Rahul','Imran','Dev','Karan','Sameer','Nikhil','Ravi','Ajay','Manoj'];
const BOWL = ['Fernando','Smith','Khan','Taylor','Perera'];
const OUTCOMES = [['0',34],['1',34],['2',9],['3',1],['4',13],['6',5],['W',4]];
function pick() {
  let r = Math.random() * 100;
  for (const [o, w] of OUTCOMES) if ((r -= w) < 0) return o;
  return '0';
}
const LINES = { 0: ['no run, tight line.', 'dot ball, straight to the fielder.'], 1: ['a quick single.', 'worked away for one.'],
  2: ['two runs, sharp running.'], 3: ['three, chased down near the rope.'], 4: ['FOUR! Races to the boundary.', 'FOUR! Timed beautifully.'],
  6: ['SIX! That is huge.', 'SIX! Into the crowd.'], W: ['OUT! The batter has to go.', 'OUT! A big breakthrough.'] };
const line = o => LINES[o][Math.floor(Math.random() * LINES[o].length)];
export const latest = () => { const r = one('SELECT * FROM balls ORDER BY seq DESC LIMIT 1'); return r && parse(r); };

// State comes from the last saved ball, so a server restart continues the match.
export function nextBall() {
  const p = latest();
  const fresh = !p || p.balls >= 120 || p.wickets >= 10;
  const s = fresh
    ? { game: (p?.game || 0) + 1, runs: 0, wickets: 0, balls: 0, striker: BAT[0], other: BAT[1] }
    : { game: p.game, runs: p.runs, wickets: p.wickets, balls: p.balls, striker: p.nextStriker, other: p.nextOther };
  const outcome = pick();
  const scored = outcome === 'W' ? 0 : Number(outcome);
  const over = Math.floor(s.balls / 6);
  const bowler = BOWL[over % BOWL.length];
  let striker = s.striker, other = s.other;
  const b = { batter: striker, bowler, outcome, scored, over: `${over}.${(s.balls % 6) + 1}`,
    runs: s.runs + scored, wickets: s.wickets + (outcome === 'W'), balls: s.balls + 1 };
  if (outcome === 'W') striker = BAT[Math.min(b.wickets + 1, 10)];
  else if (scored % 2) [striker, other] = [other, striker];
  if (b.balls % 6 === 0) [striker, other] = [other, striker];
  Object.assign(b, { nextStriker: striker, nextOther: other,
    text: `${bowler} to ${b.batter}: ${line(outcome)}` });
  const { lastInsertRowid } = run('INSERT INTO balls(game,data) VALUES(?,?)', s.game, JSON.stringify(b));
  run('DELETE FROM balls WHERE game < ?', s.game - 1);
  return { ...b, seq: Number(lastInsertRowid), game: s.game };
}

export function settle(ball) {
  const winners = q('SELECT user_id FROM predictions WHERE seq=? AND pick=?', ball.seq, ball.outcome);
  run('UPDATE predictions SET correct = (pick = ?) WHERE seq=?', ball.outcome, ball.seq);
  for (const w of winners) run('UPDATE users SET points = points + ? WHERE id=?', ['4','6','W'].includes(ball.outcome) ? 30 : 10, w.user_id);
}
