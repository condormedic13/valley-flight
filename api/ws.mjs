/* Multiplayer relay. Players in the same room get each other's messages; nothing is stored, and no player sees another's address.
   Connect to /api/ws?id=<random>&key=<secret>&mode=team|duel            any open room of that kind ("Find players")
           or /api/ws?id=<random>&key=<secret>&mode=team|duel&room=CODE  that private room, made if it is not there */
import http from 'node:http';
import { WebSocketServer } from 'ws';

const MAX = 4, MAXBYTES = 2048, PERSEC = 60, ROOMS = 200;
const inst = Math.random().toString(36).slice(2, 8), rooms = new Map();
const CODE = /^[A-HJ-NP-Z2-9]{5}$/, ID = /^[a-z0-9]{8}$/, KEY = /^[a-z0-9]{16,32}$/;
const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let c; do { c = Array.from({ length: 5 }, () => letters[Math.random() * letters.length | 0]).join(''); } while (rooms.has(c)); return c; };

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify({ ok: true }));
});
const wss = new WebSocketServer({ server, maxPayload: MAXBYTES });
const say = (p, m) => { if (p.ws.readyState === 1 && p.ws.bufferedAmount < 65536) p.ws.send(m); };
const others = (room, id, m) => { for (const p of room.players.values()) if (p.id !== id) say(p, m); };

wss.on('connection', (ws, req) => {
  ws.on('error', () => {});
  const q = new URL(req.url, 'http://x').searchParams, id = q.get('id') || '', key = q.get('key') || '', want = (q.get('room') || '').toUpperCase(), mode = q.get('mode') === 'duel' ? 'duel' : 'team';
  let from = ''; try { from = new URL(req.headers.origin).host; } catch {}
  if (from !== (req.headers['x-forwarded-host'] || req.headers.host)) return ws.close(4003, 'origin');
  if (!ID.test(id) || !KEY.test(key) || (want && !CODE.test(want))) return ws.close(4000, 'bad request');

  let room = want ? rooms.get(want) : [...rooms.values()].find(r => r.open && r.mode === mode && (r.players.size < MAX || r.players.has(id)));
  if (!room) {
    if (rooms.size >= ROOMS) return ws.close(4008, 'busy');
    const code = want || newCode(); room = { code, mode, open: !want, players: new Map() }; rooms.set(code, room);
  }
  const old = room.players.get(id);
  if (old) { if (old.key !== key) return ws.close(4000, 'bad request'); old.gone = true; old.ws.close(4001, 'replaced'); }
  else if (room.players.size >= MAX) return ws.close(4002, 'full');

  const me = { id, key, ws, last: null, gone: false, n: 0, t: 0 };
  room.players.set(id, me);
  say(me, JSON.stringify({ k: 'hello', room: room.code, mode: room.mode, open: room.open, inst, peers: [...room.players.values()].filter(p => p !== me).map(p => ({ id: p.id, last: p.last })) }));
  if (!old) others(room, id, JSON.stringify({ k: 'join', id }));

  ws.on('message', (data, binary) => {
    const now = Date.now(); if (now - me.t > 1000) { me.t = now; me.n = 0; }
    if (binary || ++me.n > PERSEC || me.gone) return;
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (m.k === 'ping') return say(me, JSON.stringify({ k: 'pong', t: m.t }));
    if (!['s', 'm', 'hit', 'dead'].includes(m.k)) return;
    m.id = id; if (m.k === 's') me.last = m;
    if (m.k === 'hit') { const p = room.players.get(m.to); if (p) say(p, JSON.stringify(m)); return; }
    others(room, id, JSON.stringify(m));
  });
  ws.on('close', () => {
    if (me.gone) return; me.gone = true; room.players.delete(id);
    if (room.players.size) others(room, id, JSON.stringify({ k: 'leave', id })); else rooms.delete(room.code);
  });
});

export default server;
