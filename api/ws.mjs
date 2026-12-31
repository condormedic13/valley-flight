/* Multiplayer relay. Players in the same room get each other's messages; no player sees another's address.
   Connect to /api/ws?id=<random>&key=<secret>&mode=team|duel&map=valley|arena            any open room of that kind ("Find players")
           or /api/ws?id=<random>&key=<secret>&mode=team|duel&map=valley|arena&room=CODE  that private room, made if it is not there

   The host runs several copies of this server and players land on any of them. The database lists who is in which room, and its
   LISTEN/NOTIFY carries messages between copies. Players on the same copy reach each other directly. */
import http from 'node:http';
import { WebSocketServer } from 'ws';
import pg from 'pg';

const MAX = 4, MAXBYTES = 1024, PERSEC = 60, LOCAL = 300, STALE = 20;
const inst = Math.random().toString(36).slice(2, 10);
const CODE = /^[A-HJ-NP-Z2-9]{5}$/, ID = /^[a-z0-9]{8}$/, KEY = /^[a-z0-9]{16,32}$/, KINDS = ['s', 'm', 'hit', 'dead'];
const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 5 }, () => letters[Math.random() * letters.length | 0]).join('');

const here = new Map();   /* room -> { players: Map id -> player on this copy, away: Set of ids on other copies, out: messages waiting for the bus } */
let count = 0;

/* ---- the database: one connection per copy, open only while someone is playing ---- */
let link = null;
function database() {
  if (link) return link;
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000, query_timeout: 6000, keepAlive: true });
  const drop = () => { if (link === p) { link = null; for (const r of here.values()) for (const x of r.players.values()) x.ws.close(4005, 'reconnect'); } };
  c.on('error', drop); c.on('end', drop);
  c.on('notification', n => { try { arrive(n.channel.slice(2).toUpperCase(), JSON.parse(n.payload)); } catch {} });
  const p = c.connect().then(() => c); p.catch(drop); return link = p;
}
const sql = async (q, v) => (await (await database()).query(q, v)).rows;

const say = (p, m) => { if (p.ws.readyState === 1 && p.ws.bufferedAmount < 65536) p.ws.send(m); };
function local(room, m, text = JSON.stringify(m)) {
  if (m.k === 'hit') { const p = room.players.get(m.to); if (p) say(p, text); return !!p; }
  for (const p of room.players.values()) if (p.id !== m.id) say(p, text);
}
function send(room, code, m) { if (local(room, m) || !room.away.size) return; room.out.push(m); }
/* from another copy */
function arrive(code, { from, list }) {
  const room = here.get(code); if (!room || from === inst) return;
  for (const m of list) { if (m.k === 'join') { if (room.players.has(m.id)) continue; room.away.add(m.id); } else if (m.k === 'leave') { if (room.players.has(m.id)) continue; room.away.delete(m.id); } local(room, m); }
}
const post = (code, list) => sql('select pg_notify($1,$2)', ['r_' + code.toLowerCase(), JSON.stringify({ from: inst, list })]).catch(() => {});
setInterval(() => {
  for (const [code, r] of here) while (r.out.length) { let n = 0, size = 60; while (n < r.out.length && size < 6500) size += Buffer.byteLength(JSON.stringify(r.out[n++])) + 1; post(code, r.out.splice(0, n)); }
}, 33).unref();
/* keep our players' rows fresh, and clear out any whose copy went away without saying so */
setInterval(async () => {
  if (!count) return;
  const conns = [...here.values()].flatMap(r => [...r.players.values()].map(p => p.conn));
  try {
    await sql('update players set seen=now() where conn=any($1)', [conns]);
    for (const g of await sql(`delete from players where seen<now()-interval '${STALE} seconds' returning id,room`)) { const m = { k: 'leave', id: g.id }; post(g.room, [m]); const r = here.get(g.room); if (r && !r.players.has(g.id)) { r.away.delete(g.id); local(r, m); } }
  } catch {}
}, 6000).unref();

/* find or make a room and put this player in it; one at a time across all copies, so a room is never overfilled */
async function enter(me, want, mode, map) {
  const [r] = await sql(`with lock as materialized (select pg_advisory_xact_lock(7421)),
      live as materialized (select p.* from players p, lock where p.seen>now()-interval '${STALE} seconds'),
      mine as (select * from live where id=$1),
      rooms as (select room, min(mode) mode, min(map) map, bool_and(open) open, count(*) filter (where id<>$1) n, min(joined) t from live group by room),
      pick as (select * from rooms where case when $3::text is not null then room=$3 else open and mode=$4 and map=$5 and n<${MAX} end order by n desc,t limit 1),
      put as (insert into players(id,key,room,mode,map,open,inst,conn)
        select $1,$2,coalesce((select room from pick),$3,$6),coalesce((select mode from pick),$4),coalesce((select map from pick),$5),coalesce((select open from pick),$3::text is null),$7,$8 from lock
        where coalesce((select n from pick),0)<${MAX}
        on conflict(id) do update set room=excluded.room,mode=excluded.mode,map=excluded.map,open=excluded.open,inst=excluded.inst,conn=excluded.conn,seen=now() where players.key=excluded.key
        returning *)
    select put.*, (select n from pick) n, (select coalesce(json_agg(json_build_object('id',id,'inst',inst)),'[]') from live where live.room=put.room and live.id<>$1) peers from put`,
    [me.id, me.key, want || null, mode, map, newCode(), inst, me.conn]);
  return r;
}

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end('{"ok":true}');
});
const wss = new WebSocketServer({ server, maxPayload: MAXBYTES });

wss.on('connection', async (ws, req) => {
  ws.on('error', () => {});
  const q = new URL(req.url, 'http://x').searchParams, id = q.get('id') || '', key = q.get('key') || '', want = (q.get('room') || '').toUpperCase(), mode = q.get('mode') === 'duel' ? 'duel' : 'team', map = q.get('map') === 'arena' ? 'arena' : 'valley';
  let from = ''; try { from = new URL(req.headers.origin).host; } catch {}
  if (from !== (req.headers['x-forwarded-host'] || req.headers.host)) return ws.close(4003, 'origin');
  if (!ID.test(id) || !KEY.test(key) || (want && !CODE.test(want))) return ws.close(4000, 'bad request');
  if (count >= LOCAL) return ws.close(4008, 'busy');
  count++;
  const me = { id, key, ws, conn: inst + Math.random().toString(36).slice(2, 10), n: 0, t: 0 };
  let room = null, code = '', closed = false;

  ws.on('message', (data, binary) => {
    const now = Date.now(); if (now - me.t > 1000) { me.t = now; me.n = 0; }
    if (binary || ++me.n > PERSEC || !room) return;
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (m.k === 'ping') return say(me, JSON.stringify({ k: 'pong', t: +m.t || 0 }));
    if (!KINDS.includes(m.k) || room.players.get(id) !== me) return;
    m.id = id; send(room, code, m);
  });
  const leave = async () => {
    if (room?.players.get(id) === me) {
      room.players.delete(id); const m = { k: 'leave', id };
      /* the row is still ours unless this player has already reconnected on another copy */
      const [gone] = await sql('delete from players where id=$1 and conn=$2 returning id', [id, me.conn]).catch(() => [1]);
      if (gone && !room.players.has(id)) { local(room, m); await post(code, [m]); }
      if (!room.players.size && here.get(code) === room) { here.delete(code); await sql(`unlisten "r_${code.toLowerCase()}"`).catch(() => {}); }
    } else if (!room) await sql('delete from players where id=$1 and conn=$2', [id, me.conn]).catch(() => {});
    if (--count === 0 && link) { const l = link; link = null; l.then(c => c.end()).catch(() => {}); }
  };
  ws.on('close', () => { closed = true; if (room) leave(); });

  try {
    const r = await enter(me, want, mode, map);
    if (!r) { ws.close(4002, 'full'); closed = true; leave(); return; }
    if (closed) return leave();
    code = r.room; let rm = here.get(code);
    if (!rm) { rm = { players: new Map(), away: new Set(), out: [] }; here.set(code, rm); }
    await sql(`listen "r_${code.toLowerCase()}"`);
    if (here.get(code) !== rm) here.set(code, rm);
    const old = rm.players.get(id); rm.players.set(id, me); room = rm; if (old) old.ws.close(4001, 'replaced');
    rm.away.delete(id);
    /* read the list again now that we are listening, so nobody who joined in between is missed */
    const peers = await sql(`select id,inst from players where room=$1 and id<>$2 and seen>now()-interval '${STALE} seconds'`, [code, id]);
    for (const p of peers) if (p.inst !== inst) rm.away.add(p.id);
    if (closed) return leave();
    say(me, JSON.stringify({ k: 'hello', room: code, mode: r.mode, map: r.map, open: r.open, inst, peers: peers.map(p => p.id) }));
    const m = { k: 'join', id }; local(rm, m); post(code, [m]);
  } catch (e) { console.error('join', e.message); closed = true; ws.close(4005, 'reconnect'); leave(); }
});

export default server;
