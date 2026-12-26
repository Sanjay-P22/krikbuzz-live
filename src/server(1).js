import express from 'express';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { randomBytes, scryptSync, createHmac, timingSafeEqual } from 'node:crypto';
import { q, one, run, parse } from './db.js';
import { nextBall, settle, latest } from './sim.js';
import { commentary, allowed, ask } from './ai.js';

const SECRET = process.env.SECRET || randomBytes(32).toString('hex');
const hash = (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
const sign = id => `${id}.${createHmac('sha256', SECRET).update(String(id)).digest('hex')}`;
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
for (const n of ['demo1', 'demo2']) run('INSERT OR IGNORE INTO users(name,pass) VALUES(?,?)', n, hash('demo1234'));

const app = express();
app.use(express.json({ limit: '5kb' }), express.static('public'));
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
const broadcast = msg => { const s = JSON.stringify(msg); for (const c of wss.clients) if (c.readyState === 1) c.send(s); };

const hits = new Map();
setInterval(() => hits.clear(), 10000);
const limit = (req, res, next) => {
  const k = req.socket.remoteAddress + req.path, n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  n > 30 ? res.status(429).json({ error: 'Too many requests' }) : next();
};
const auth = (req, res, next) => {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const id = t.split('.')[0];
  req.user = same(t, sign(id)) && one('SELECT id,name,points FROM users WHERE id=?', Number(id));
  req.user ? next() : res.status(401).json({ error: 'Log in first' });
};
const demoOnly = (req, res, next) => req.params.id === 'demo' ? next() : res.status(404).json({ error: 'No such match' });
const match = () => ({ id: 'demo', title: 'Mumbai Mavericks batting v Bengaluru Blasters', status: 'live', latest: latest() || null });
const since = after => q('SELECT * FROM balls WHERE seq>? ORDER BY seq DESC LIMIT 200', after).reverse().map(parse);

app.post('/api/auth/:mode', limit, (req, res) => {
  const { name, password } = req.body || {};
  if (!/^\w{3,20}$/.test(name) || typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Name 3-20 letters or digits, password 8+ characters' });
  if (req.params.mode === 'register') {
    if (one('SELECT 1 FROM users WHERE name=?', name)) return res.status(409).json({ error: 'Name taken' });
    run('INSERT INTO users(name,pass) VALUES(?,?)', name, hash(password));
  } else if (req.params.mode !== 'login') return res.sendStatus(404);
  const u = one('SELECT * FROM users WHERE name=?', name);
  if (!u || !same(hash(password, u.pass.split(':')[0]), u.pass)) return res.status(401).json({ error: 'Wrong name or password' });
  res.json({ token: sign(u.id), name: u.name });
});
app.get('/api/matches', (req, res) => res.json([match()]));
app.get('/api/matches/:id', demoOnly, (req, res) => res.json(match()));
app.get('/api/matches/:id/balls', demoOnly, (req, res) => res.json(since(Number(req.query.after) || 0)));
app.post('/api/matches/:id/predictions', demoOnly, limit, auth, (req, res) => {
  const pick = String(req.body?.pick);
  if (!['0','1','2','3','4','6','W'].includes(pick)) return res.status(400).json({ error: 'Invalid pick' });
  const seq = (latest()?.seq || 0) + 2; // server chooses the ball, so late picks are impossible
  const r = run('INSERT OR IGNORE INTO predictions(user_id,seq,pick) VALUES(?,?,?)', req.user.id, seq, pick);
  r.changes ? res.json({ seq, pick }) : res.status(409).json({ error: 'Already picked for this ball' });
});
app.get('/api/leaderboard', (req, res) => res.json(q('SELECT name,points FROM users ORDER BY points DESC, name LIMIT 10')));
app.get('/api/matches/:id/chat', demoOnly, (req, res) => res.json(q('SELECT name,text,at FROM chat ORDER BY id DESC LIMIT 50').reverse()));
app.post('/api/matches/:id/chat', demoOnly, limit, auth, async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 200);
  if (!text) return res.status(400).json({ error: 'Empty message' });
  if (!await allowed(text)) return res.status(422).json({ error: 'Message blocked by moderation' });
  const m = { name: req.user.name, text, at: Date.now() };
  run('INSERT INTO chat(name,text,at) VALUES(?,?,?)', m.name, m.text, m.at);
  broadcast({ type: 'chat', ...m });
  res.json(m);
});
app.post('/api/matches/:id/ask', demoOnly, limit, async (req, res) => {
  const question = String(req.body?.question || '').slice(0, 300);
  question ? res.json(await ask(question)) : res.status(400).json({ error: 'Ask a question' });
});

wss.on('connection', (ws, req) => {
  const after = Number(new URL(req.url, 'http://x').searchParams.get('after')) || 0;
  ws.send(JSON.stringify({ type: 'catchup', balls: since(after) }));
  ws.on('error', () => {});
});

setInterval(async () => {
  const ball = nextBall();
  settle(ball);
  broadcast({ type: 'ball', ball });
  // LLM runs after the score is sent, only for big moments with someone watching
  if (wss.clients.size && ['4','6','W'].includes(ball.outcome)) {
    const text = await commentary(ball);
    if (text) broadcast({ type: 'commentary', seq: ball.seq, text });
  }
}, 2500);
server.listen(process.env.PORT || 3000, () => console.log(`Open http://localhost:${process.env.PORT || 3000}`));
