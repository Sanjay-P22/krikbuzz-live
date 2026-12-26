// Run while the server is running: npm test
import assert from 'node:assert';
const base = process.env.URL || 'http://localhost:3000';
const call = async (p, body, token) => { const r = await fetch(base + p, body && { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
const [, login] = await call('/api/auth/login', { name: 'demo1', password: 'demo1234' });
assert(login.token, 'login');
assert.equal((await call('/api/matches/demo'))[1].id, 'demo');
assert.equal((await call('/api/matches/demo/predictions', { pick: '4' }, 'bad'))[0], 401);
assert((await call('/api/matches/demo/predictions', { pick: '4' }, login.token))[0] < 500);
assert.equal((await call('/api/matches/demo/chat', { text: 'you idiot' }, login.token))[0], 422);
assert((await call('/api/matches/demo/ask', { question: 'score?' }))[1].answer);
await new Promise((ok, no) => { const ws = new WebSocket(base.replace('http', 'ws') + '/ws'); setTimeout(no, 6000); ws.onmessage = e => { if (JSON.parse(e.data).type === 'ball') { ws.close(); ok(); } }; });
console.log('All checks passed');
process.exit(0);
