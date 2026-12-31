// Builds terrain.png, the one heightmap the game loads. Run: node tools/make-terrain.js
// The map is in valley space: x = offset u from the centre line, y = distance s along the valley.
// It wraps along s, so the valley never ends. 16-bit grey PNG, metres = value / 20 - 20.
// `node tools/make-terrain.js arena` builds arena.png instead: an open field ringed by mountains, 5.6 km on a side.
const fs = require('fs'), zlib = require('zlib'), path = require('path');
const ARENA = process.argv[2] === 'arena';
const LEN = ARENA ? 5600 : 2 * Math.PI * 2880, NS = ARENA ? 1024 : 4608, C = LEN / NS, NU = ARENA ? 1024 : 512, N = NS * NU; // C = 3.93 m per cell, 5.47 in the arena
const DROPS = ARENA ? 1.5e6 : 3e6, MAX_SLOPE = 1.3;                                             // 52 degrees
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) };
let seed = 20261; const rand = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
const hash = (i, j, k) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); n = Math.imul(n ^ n >>> 15, 1911520717); return ((n ^ n >>> 16) >>> 0) / 4294967296 };
const half = s => 118 + 20 * Math.sin(s / 480), river = s => 28 * Math.sin(s / 180); // same as in index.html
const t0 = process.hrtime.bigint(), log = m => console.log(((Number(process.hrtime.bigint() - t0)) / 1e9).toFixed(1).padStart(6) + 's  ' + m);

/* gradient noise, about -1..1, repeating along s; size = feature size in metres */
const GX = [], GY = []; for (let i = 0; i < 64; i++) { GX.push(Math.cos(i / 64 * 2 * Math.PI)); GY.push(Math.sin(i / 64 * 2 * Math.PI)) }
function noise(u, s, size, k) {
  const per = Math.max(1, Math.round(LEN / size)), x = u / size + 100, y = s / LEN * per, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const j0 = ((j % per) + per) % per, j1 = (j0 + 1) % per, d = (a, b, fx, fy) => { const h = hash(a, b, k) * 64 | 0; return GX[h] * fx + GY[h] * fy };
  const p = f * f * f * (f * (f * 6 - 15) + 10), q = g * g * g * (g * (g * 6 - 15) + 10);
  return 1.5 * lerp(lerp(d(i, j0, f, g), d(i + 1, j0, f - 1, g), p), lerp(d(i, j1, f, g - 1), d(i + 1, j1, f - 1, g - 1), p), q);
}
const fbm = (u, s, size, k, oct) => { let v = 0, a = .5; for (let o = 0; o < oct; o++, size /= 2, a /= 2) v += a * noise(u, s, size, k + o); return v };
function ridged(u, s, size, k, oct) { // each octave is strongest on the ridges of the one before
  let v = 0, a = .5, w = 1, sum = 0;
  for (let o = 0; o < oct; o++, size /= 2.03, a *= .5) { let n = 1 - Math.abs(noise(u, s, size, k + o)); n *= n; v += n * a * w; sum += a; w = clamp(n * 1.7, 0, 1) }
  return v / sum;
}

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4 };

/* the arena: rolling grassland with a few low hills, then a ring of mountains whose inner edge wanders in and out */
function arena(n, u, v) { const s = v + LEN / 2, d = Math.hypot(u, v), a = Math.atan2(u, v);
  const hill = ss(-.08, .42, fbm(u, s, 900, 11, 3)), fl = 18 + 16 * fbm(u, s, 1400, 5, 2) + 75 * hill * ss(250, 700, d) + 2 * noise(u, s, 90, 9);
  FL[n] = Math.max(6, fl); const edge = d - 2050 - 130 * Math.sin(a * 3 + 1) - 80 * Math.sin(a * 7) - 110 * fbm(u, s, 500, 14, 2); T0[n] = edge; if (edge <= 0) { H[n] = FL[n]; return }
  const wu = u + 95 * fbm(u, s, 420, 20, 3), ws = s + 95 * fbm(u, s, 420, 30, 3), qu = wu + 38 * fbm(wu, ws, 150, 40, 2), qs = ws + 38 * fbm(wu, ws, 150, 50, 2);
  const r = ridged(qu, qs, 700, 70, 6), spur = ridged(qu * .8, qs * .8, 250, 90, 3), tall = ss(-.4, .45, noise(u, s, 1300, 201));
  /* foothills first, then the wall; much lower towards the sun, which would otherwise leave half the field in shade */
  const k = 1 - .74 * ss(-.1, .8, Math.cos(a + .1745)), climb = edge * edge / (edge + 150) * (.7 + .6 * spur);
  H[n] = FL[n] + k * (smin(climb, 200 + 90 * tall, 70) + (60 + 240 * tall) * r * ss(30, 420, edge)) }

/* 1. ridged noise with domain warping */
const U = i => (i - NU / 2) * C, H = new Float32Array(N), FL = new Float32Array(N), T0 = new Float32Array(N);
for (let j = 0; j < NS; j++) { const s = j * C, hw = half(s), rv = river(s);
  for (let i = 0; i < NU; i++) { const u = U(i), n = j * NU + i, side = u < 0 ? 200 : 300;
    if (ARENA) { arena(n, u, s - LEN / 2); continue }
    const fl = lerp(-6, 5 + 2.5 * noise(u, s, 45, 5), ss(13, 30, Math.abs(u - rv))); FL[n] = fl;
    const edge = Math.abs(u) - hw; T0[n] = edge; if (edge <= 0) { H[n] = fl; continue }
    const wu = u + 95 * fbm(u, s, 420, 20, 3), ws = s + 95 * fbm(u, s, 420, 30, 3);           // warp once,
    const qu = wu + 38 * fbm(wu, ws, 150, 40, 2), qs = ws + 38 * fbm(wu, ws, 150, 50, 2);     // then warp the warp
    const r = ridged(qu, qs, 600, 70, 6), spur = ridged(qu * .6, qs, 250, 90, 3);          // spurs run from the peaks down to the valley
    const tall = ss(-.45, .5, noise(0, s, 620, side + 1)), low = ss(-.04, .34, noise(0, s + .9 * (qs - s) + .25 * edge, 1100, side + 2));
    const t = Math.max(0, edge - 25 * ss(0, .7, noise(0, s, 260, side))), climb = t * (.72 + .62 * spur);
    const high = smin(climb, 240, 60) + (50 + 270 * tall) * r * ss(40, 460, t);
    const front = (40 + 85 * r) * ss(0, 130, t) * (1 - .55 * ss(130, 270, t)), back = (150 + 260 * r) * ss(300, 720, t);
    H[n] = fl + lerp(high, front + back, low);
  } }
log('ridged noise, domain warped');

const wrap = j => j < 0 ? j + NS : j >= NS ? j - NS : j;
/* nothing may stand steeper than MAX_SLOPE: sweep the height field down to the steepest surface allowed */
function limit() { const A = MAX_SLOPE * C, D = A * Math.SQRT2; let cut = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let jj = 0; jj < NS + 200; jj++) { const j = jj % NS, r = j * NU, p = wrap(j - 1) * NU; for (let i = 0; i < NU; i++) { let h = H[r + i], o = h; if (i) h = Math.min(h, H[r + i - 1] + A, H[p + i - 1] + D); h = Math.min(h, H[p + i] + A); if (i < NU - 1) h = Math.min(h, H[p + i + 1] + D); if (h < o) { H[r + i] = h; cut += o - h } } }
    for (let jj = NS + 199; jj >= 0; jj--) { const j = jj % NS, r = j * NU, p = wrap(j + 1) * NU; for (let i = NU - 1; i >= 0; i--) { let h = H[r + i], o = h; if (i < NU - 1) h = Math.min(h, H[r + i + 1] + A, H[p + i + 1] + D); h = Math.min(h, H[p + i] + A); if (i) h = Math.min(h, H[p + i - 1] + D); if (h < o) { H[r + i] = h; cut += o - h } } }
  } let at = 0; for (let j = 0; j < NS; j++) for (let i = 1; i < NU - 1; i++) at += Math.hypot(H[j * NU + i + 1] - H[j * NU + i - 1], H[wrap(j + 1) * NU + i] - H[wrap(j - 1) * NU + i]) > 1.96 * C * MAX_SLOPE; return `${(100 * at / N).toFixed(1)}% of the ground at the limit, ${(cut / N).toFixed(1)} m removed on average` }
/* loose rock slides: move material downhill where the slope passes the angle of rest */
function slide(times, rest) { const m = rest * C, O = new Float32Array(N);
  for (let k = 0; k < times; k++) { O.fill(0);
    for (let j = 0; j < NS; j++) { const r = j * NU, p = wrap(j + 1) * NU; for (let i = 0; i < NU; i++) { const a = r + i; for (let e = 0; e < 2; e++) { if (!e && i === NU - 1) continue; const b = e ? p + i : a + 1, d = H[a] - H[b], x = Math.abs(d) - m; if (x > 0) { const q = Math.sign(d) * x * .2; O[a] -= q; O[b] += q } } } }
    for (let i = 0; i < N; i++) H[i] += O[i] } }
slide(20, 1.2); log('steep slopes limited: ' + limit());

/* 2. gullies that follow the slope: stripes laid along the local downhill direction, three sizes, each following the last */
function blur(src, rad) { let a = src, b = new Float32Array(N); for (const ax of [0, 1, 0, 1]) { for (let j = 0; j < NS; j++) for (let i = 0; i < NU; i++) { let v = 0; for (let k = -rad; k <= rad; k++) v += ax ? a[wrap(j + k) * NU + i] : a[j * NU + clamp(i + k, 0, NU - 1)]; b[j * NU + i] = v / (2 * rad + 1) } a = b; b = new Float32Array(N) } return a }
for (const [wave, depth, rad, k] of [[92, 15, 5, 400], [46, 7.5, 3, 410], [24, 3, 1, 420]]) {
  const B = blur(H, rad), cells = Math.round(LEN / (wave * .9)), cs = LEN / cells, add = new Float32Array(N);
  for (let j = 0; j < NS; j++) { const s = j * C, jn = wrap(j + 1) * NU, jp = wrap(j - 1) * NU, cy = Math.floor(s / cs);
    for (let i = 1; i < NU - 1; i++) { const n = j * NU + i; if (T0[n] < 8) continue;
      const gu = (B[n + 1] - B[n - 1]) / (2 * C), gs = (B[jn + i] - B[jp + i]) / (2 * C), sl = Math.hypot(gu, gs); if (sl < .12) continue;
      const u = U(i), pu = -gs / sl, ps = gu / sl, cx = Math.floor(u / cs); let v = 0, w = 0; // (pu, ps) runs across the slope
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const X = cx + a, Y = cy + b, yw = ((Y % cells) + cells) % cells, dx = u - (X + hash(X, yw, k)) * cs, dy = s - (Y + hash(X, yw, k + 1)) * cs, g = Math.exp(-2.2 * (dx * dx + dy * dy) / (cs * cs)); v += g * Math.cos((dx * pu + dy * ps) * 2 * Math.PI / wave); w += g }
      const c = v / w; add[n] = depth * (c > 0 ? c * .35 : c) * ss(.12, .7, sl) * ss(8, 45, T0[n]);     // cut deeper than it builds
    } }
  for (let i = 0; i < N; i++) H[i] += add[i];
}
log('gullies cut along the slope: ' + limit());

/* 3. hydraulic erosion: droplets run downhill, pick rock up while they can carry more, drop it when they slow */
{ const before = H.slice(), brush = []; let sum = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const w = 1 - Math.hypot(x, y) / 2.9; if (w > 0) { brush.push([x, y, w]); sum += w } }
  for (const b of brush) b[2] /= sum;
  const INERTIA = .08, CAPACITY = .34, MIN_CAP = .012, ERODE = .3, DEPOSIT = .25, DRY = .018, GRAV = 1.1, LIFE = 64;
  for (let i = 0; i < N; i++) H[i] /= C; // work in cells
  let dug = 0, laid = 0, steps = 0, carried = 0;
  for (let d = 0; d < DROPS; d++) { let x = 3 + rand() * (NU - 7), y = rand() * NS, dx = 0, dy = 0, v = 1, water = 1, sed = 0;
    for (let l = 0; l < LIFE; l++) { const i = x | 0, j = y | 0, f = x - i, g = y - j, r0 = j * NU, r1 = wrap(j + 1) * NU, a = H[r0 + i], b = H[r0 + i + 1], c = H[r1 + i], e = H[r1 + i + 1];
      const gx = (b - a) * (1 - g) + (e - c) * g, gy = (c - a) * (1 - f) + (e - b) * f, h = a * (1 - f) * (1 - g) + b * f * (1 - g) + c * (1 - f) * g + e * f * g;
      dx = dx * INERTIA - gx * (1 - INERTIA); dy = dy * INERTIA - gy * (1 - INERTIA); const m = Math.hypot(dx, dy); if (m < 1e-6) break; dx /= m; dy /= m;
      x += dx; y += dy; if (y < 0) y += NS; if (y >= NS) y -= NS; if (x < 3 || x >= NU - 4) break; steps++;
      const i2 = x | 0, j2 = y | 0, f2 = x - i2, g2 = y - j2, q0 = j2 * NU, q1 = wrap(j2 + 1) * NU, dh = H[q0 + i2] * (1 - f2) * (1 - g2) + H[q0 + i2 + 1] * f2 * (1 - g2) + H[q1 + i2] * (1 - f2) * g2 + H[q1 + i2 + 1] * f2 * g2 - h;
      const cap = Math.max(-dh * v * water * CAPACITY, MIN_CAP);
      if (sed > cap || dh > 0) { const q = dh > 0 ? Math.min(dh, sed) : (sed - cap) * DEPOSIT; sed -= q; laid += q; H[r0 + i] += q * (1 - f) * (1 - g); H[r0 + i + 1] += q * f * (1 - g); H[r1 + i] += q * (1 - f) * g; H[r1 + i + 1] += q * f * g }
      else { const q = Math.min((cap - sed) * ERODE, -dh); for (const [bx, by, w] of brush) H[wrap(j + by) * NU + i + bx] -= q * w; sed += q; dug += q }
      v = Math.sqrt(Math.max(0, v * v - dh * GRAV)); water *= 1 - DRY;
    } carried += sed }
  for (let i = 0; i < N; i++) H[i] *= C;
  let ch = 0, up = 0, mx = 0; for (let i = 0; i < N; i++) if (T0[i] > 0) { const q = H[i] - before[i]; ch += Math.abs(q); up += q > .2; mx = Math.max(mx, -q) }
  const land = T0.reduce((a, t) => a + (t > 0), 0);
  log(`eroded: ${DROPS.toLocaleString()} droplets, ${(steps / DROPS).toFixed(0)} steps each; dug ${dug | 0}, laid down ${laid | 0}; mean change ${(ch / land).toFixed(1)} m, deepest ${mx.toFixed(0)} m, built up on ${(100 * up / land).toFixed(0)}%`);
}
slide(12, 1.15);

/* 4. the flight corridor stays valley floor, and the ground may only rise gently right beside it */
for (let i = 0; i < N; i++) { const t = T0[i]; H[i] = t <= 0 ? FL[i] : clamp(H[i], Math.min(FL[i], 3), FL[i] + MAX_SLOPE * t) }
log('final slope limit: ' + limit());
{ let rock = -99, steep = 0, rim = 1e9; for (let j = 0; j < NS; j++) { for (const d of [0, 1]) { let m = 0; for (let i = 0; i < NU / 2; i++) m = Math.max(m, H[j * NU + (d ? NU - 1 - i : i)]); rim = Math.min(rim, m) } for (let i = 1; i < NU - 1; i++) { const n = j * NU + i; if (T0[n] <= 0) rock = Math.max(rock, H[n]); steep = Math.max(steep, Math.hypot(H[n + 1] - H[n - 1], H[wrap(j + 1) * NU + i] - H[wrap(j - 1) * NU + i]) / (2 * C)) } }
  log(`corridor highest ground ${rock.toFixed(1)} m; steepest slope ${(Math.atan(steep) * 57.2958).toFixed(0)} deg; lowest skyline ${rim.toFixed(0)} m`) }

/* 5. save */
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0 });
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ c >>> 8; o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(~c >>> 0, 4 + b.length); return o };
function png(w, h, bytes, px) { // px: big-endian samples; Paeth filter on every row
  const st = w * bytes, out = Buffer.alloc((st + 1) * h); for (let y = 0; y < h; y++) { out[y * (st + 1)] = 4; for (let x = 0; x < st; x++) { const a = x >= bytes ? px[y * st + x - bytes] : 0, b = y ? px[y * st - st + x] : 0, c = y && x >= bytes ? px[y * st - st + x - bytes] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); out[y * (st + 1) + 1 + x] = px[y * st + x] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = bytes * 8; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]) }
const px = Buffer.alloc(N * 2); for (let i = 0; i < N; i++) px.writeUInt16BE(clamp(Math.round((H[i] + 20) * 20), 0, 65535), i * 2);
const file = path.join(__dirname, '..', ARENA ? 'arena.png' : 'terrain.png'); fs.writeFileSync(file, png(NU, NS, 2, px)); log(`saved ${path.basename(file)}, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
if (process.argv[2] && !ARENA) { const w = 1100, o = Buffer.alloc(w * NU); for (let j = 0; j < w; j++) for (let i = 0; i < NU; i++) { const n = (j + 300) * NU + i, gu = (H[j * 0 + n + (i < NU - 1 ? 1 : 0)] - H[n - (i ? 1 : 0)]) / (2 * C), gs = (H[n + NU] - H[n - NU]) / (2 * C); o[i * w + j] = clamp(255 * (.62 - .42 * gu - .42 * gs) / Math.sqrt(1 + gu * gu * .6 + gs * gs * .6), 0, 255) } fs.writeFileSync(process.argv[2], png(w, NU, 1, o)) }
