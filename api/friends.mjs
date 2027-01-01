/* Friends list. No accounts: a browser makes up a secret key, and gets a friend code for it.
   POST /api/friends {do, key, ...}
     new     {name}         -> a code of your own
     see                    marks you as online and returns your friends
     name    {name}         changes the name friends see
     add     {code}         asks someone to be friends (or accepts, if they already asked you)
     yes, no {code}         answers a request
     remove  {code}
   Only people who have both agreed can see each other's times. Every answer but an error is the whole list. */
import crypto from 'node:crypto';
import pg from 'pg';

const ONLINE = 100, MOST = 100, CODE = /^[A-HJ-NP-Z2-9]{8}$/, KEY = /^[a-z0-9]{32}$/, letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 8 }, () => letters[crypto.randomInt(letters.length)]).join('');
const hash = k => crypto.createHash('sha256').update(k).digest('hex');
const clean = n => typeof n === 'string' ? n.normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim() : '';

let pool = null;
const sql = async (q, v) => {
  if (!pool) { pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 8000, query_timeout: 6000, allowExitOnIdle: true }); pool.on('error', () => {}); }
  return (await pool.query(q, v)).rows;
};

async function body(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let s = ''; for await (const c of req) { s += c; if (s.length > 1000) throw new Error('long'); } return JSON.parse(s);
}
async function list(me) {
  const rows = await sql(`select p.code, p.name, f.ok, f.a=$1 as mine, extract(epoch from now()-p.seen)::int as ago
    from friends f join people p on p.code = case when f.a=$1 then f.b else f.a end where f.a=$1 or f.b=$1 order by p.seen desc limit 300`, [me.code]);
  const friends = [], asks = [], sent = [];
  for (const r of rows) {
    if (r.ok) friends.push({ code: r.code, name: r.name, ago: Math.max(0, r.ago), on: r.ago < ONLINE });
    else if (r.mine) sent.push({ code: r.code });   /* never say that they turned it down, or who they are */
    else if (r.ok === null) asks.push({ code: r.code, name: r.name });
  }
  return { code: me.code, name: me.name, friends, asks, sent };
}

export default async function handler(req, res) {
  const out = (status, o) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(o)); };
  if (req.method !== 'POST') return out(405, { error: 'post' });
  let from = ''; try { from = new URL(req.headers.origin).host; } catch {}
  if (from !== (req.headers['x-forwarded-host'] || req.headers.host)) return out(403, { error: 'origin' });
  let m; try { m = await body(req); } catch { return out(400, { error: 'bad' }); }
  if (!m || typeof m !== 'object' || !KEY.test(m.key || '')) return out(400, { error: 'bad' });
  try {
    const key = hash(m.key);
    if (m.do === 'new') {
      const name = clean(m.name); if (!name) return out(400, { error: 'name' });
      let me = (await sql('select code,name from people where key=$1', [key]))[0];
      for (let i = 0; !me && i < 5; i++) me = (await sql('insert into people(code,key,name) values($1,$2,$3) on conflict do nothing returning code,name', [newCode(), key, name]))[0];
      return me ? out(200, await list(me)) : out(503, { error: 'busy' });
    }
    const me = (await sql('update people set seen=now() where key=$1 returning code,name', [key]))[0];
    if (!me) return out(404, { error: 'unknown' });
    const code = typeof m.code === 'string' ? m.code.toUpperCase() : '';
    if (m.do === 'name') { const name = clean(m.name); if (!name) return out(400, { error: 'name' }); await sql('update people set name=$2 where code=$1', [me.code, name]); me.name = name; }
    else if (m.do !== 'see') {
      if (!CODE.test(code)) return out(400, { error: 'code' });
      if (code === me.code) return out(400, { error: 'self' });
      if (m.do === 'add') {
        if (!(await sql('select 1 from people where code=$1', [code])).length) return out(404, { error: 'nobody' });
        /* if they asked first (even if it was turned down), this is a yes */
        if (!(await sql('update friends set ok=true where a=$1 and b=$2 returning 1', [code, me.code])).length) {
          const [n] = await sql('select (select count(*) from friends where a=$1)::int as mine, (select count(*) from friends where b=$2 and ok is null)::int as theirs', [me.code, code]);
          if (n.mine >= MOST || n.theirs >= MOST) return out(409, { error: 'full' });
          await sql('insert into friends(a,b) values($1,$2) on conflict do nothing', [me.code, code]);
        }
      } else if (m.do === 'yes') await sql('update friends set ok=true where a=$1 and b=$2', [code, me.code]);
      else if (m.do === 'no') await sql('update friends set ok=false where a=$1 and b=$2 and ok is null', [code, me.code]);
      else if (m.do === 'remove') await sql('delete from friends where (a=$1 and b=$2) or (a=$2 and b=$1 and ok)', [me.code, code]);
      else return out(400, { error: 'bad' });
    }
    out(200, await list(me));
  } catch (e) { console.error('friends', e.message); out(503, { error: 'busy' }); }
}
