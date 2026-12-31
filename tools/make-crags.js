/* Second step after make-terrain.js: carves rock ledges, buttresses and jagged ridges into an eroded heightmap.
   node tools/make-crags.js terrain|arena   reads <name>.png, writes <name>-crags.png (same format) */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const name = process.argv[2] || 'terrain', arena = name === 'arena', dir = path.join(__dirname, '..');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) };
/* read: 16-bit grey, every row Paeth filtered */
const f = fs.readFileSync(path.join(dir, name + '.png')); let NU, NS; const id = [];
for (let p = 8; p < f.length;) { const n = f.readUInt32BE(p), t = f.toString('latin1', p + 4, p + 8); if (t === 'IHDR') { NU = f.readUInt32BE(p + 8); NS = f.readUInt32BE(p + 12) } if (t === 'IDAT') id.push(f.subarray(p + 8, p + 8 + n)); p += n + 12 }
const z = zlib.inflateSync(Buffer.concat(id)), w = NU * 2, raw = new Uint8Array(w * NS), pick = (a, b, c) => { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c };
for (let y = 0, q = 0; y < NS; y++) { q++; for (let x = 0; x < w; x++) { const i = y * w + x; raw[i] = z[q++] + pick(x > 1 ? raw[i - 2] : 0, y ? raw[i - w] : 0, y && x > 1 ? raw[i - w - 2] : 0) } }
const N = NU * NS, C = (arena ? 5600 : 2 * Math.PI * 2880) / NS; let H = new Float32Array(N); for (let i = 0; i < N; i++) H[i] = (raw[2 * i] << 8 | raw[2 * i + 1]) / 20 - 20;
const H0 = H.slice(), row = j => arena ? clamp(j, 0, NS - 1) : (j % NS + NS) % NS, at = (A, i, j) => A[row(j) * NU + clamp(i, 0, NU - 1)];
/* noise that wraps along s */
const hash = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296 };
function pn(i, j, size, k) { const per = Math.max(1, Math.round(NS * C / size)), x = i * C / size, y = j / NS * per, a = Math.floor(x), b = Math.floor(y); let p = x - a, q = y - b; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const g = (u, v) => hash(u + k * 131, (v % per + per) % per + k * 57); return lerp(lerp(g(a, b), g(a + 1, b), p), lerp(g(a, b + 1), g(a + 1, b + 1), p), q) }
const ridge = (i, j, s, k) => 1 - Math.abs(2 * pn(i, j, s, k) - 1);
/* broken rock: every cell is a tilted flat face and the lowest wins, so faces meet in sharp edges. Cells are taller than wide. */
function chips(i, j, size, k, h) { const per = Math.max(1, Math.round(NS * C / size)), x = i * C / size + h / size * .35, y = j / NS * per + .5 * pn(i, j, size * 2.3, k + 40), a = Math.floor(x), b = Math.floor(y); let m = 9;
  for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const X = a + p + k * 131, Y = ((b + q) % per + per) % per + k * 57, u = x - a - p - hash(X, Y), v = y - b - q - hash(X, Y + 5000), t = hash(X, Y + 9000) * 6.283; m = Math.min(m, .62 * Math.hypot(u, v) + .55 * (u * Math.cos(t) + v * Math.sin(t)) + .5 * hash(X, Y + 13000)) } return m }
/* slope of the land at large, so a ledge does not decide where ledges go */
const box = (A, r) => { const B = new Float32Array(N), D = new Float32Array(N); for (let j = 0; j < NS; j++) for (let i = 0; i < NU; i++) { let v = 0; for (let k = -r; k <= r; k++) v += at(A, i + k, j); B[j * NU + i] = v / (2 * r + 1) } for (let j = 0; j < NS; j++) for (let i = 0; i < NU; i++) { let v = 0; for (let k = -r; k <= r; k++) v += at(B, i, j + k); D[j * NU + i] = v / (2 * r + 1) } return D };
const S = box(H, 4), M = new Float32Array(N);
for (let j = 0; j < NS; j++) for (let i = 0; i < NU; i++) { const n = j * NU + i, sl = Math.hypot(at(S, i + 1, j) - at(S, i - 1, j), at(S, i, j + 1) - at(S, i, j - 1)) / (2 * C); M[n] = ss(.42, .85, sl) * ss(arena ? 45 : 26, arena ? 90 : 62, S[n]) }
for (let j = 0; j < NS; j++) for (let i = 0; i < NU; i++) {
  const n = j * NU + i, m = M[n], high = ss(120, 230, S[n]); if (m < .002 && high < .002) continue;
  let h = H[n];
  /* jagged ridges near the tops, buttresses and clefts on the faces */
  const a = ridge(i, j, 120, 1), b = ridge(i, j, 60, 2), c = chips(i, j, 46, 3, h), d = chips(i, j, 21, 4, h);
  h += (a * a - .42) * 20 * Math.max(m * .5, high) + (b * b - .42) * 7 * Math.max(m, high * .7) + (c - .28) * 34 * Math.max(m, high * .6) + (d - .28) * 14 * m;
  /* ledges: beds of uneven thickness; hard ones stand as cliffs, soft ones lie back */
  const wob = 14 * pn(i, j, 210, 5) + 5 * pn(i, j, 60, 6), hh = h + wob;
  const step = (T, k, hard) => { const q = hh / T, e = Math.floor(q), x = q - e, thick = .3 + .4 * hash(e, k); return (e + (x < thick ? x / thick * .22 : .22 + .78 * ss(0, 1, (x - thick) / (1 - thick)))) * T * hard + hh * (1 - hard) };
  const patch = .35 + .65 * ss(.3, .62, pn(i, j, 170, 7)), t = step(30, 11, .62) * .62 + step(11, 12, .6) * .38;
  H[n] = lerp(h, t - wob, m * patch);
}
/* nothing steeper than 66 degrees: loose rock slides down to rest below */
const LIM = Math.tan(66 / 57.2958) * C; for (let q = 0; q < 14; q++) for (let j = 0; j < NS; j++) for (let i = 1; i < NU - 1; i++) { const n = j * NU + i; if (M[n] < .002) continue; for (const o of [row(j) * NU + i + 1, row(j) * NU + i - 1, row(j + 1) * NU + i, row(j - 1) * NU + i]) { const e = H[n] - H[o] - LIM; if (e > 0) { H[n] -= e * .5; H[o] += e * .5 } } }
let up = -1e9, dn = 1e9, ch = 0, k = 0, low = 0; for (let i = 0; i < N; i++) { const d = H[i] - H0[i]; up = Math.max(up, d); dn = Math.min(dn, d); if (M[i] > .1) { ch += Math.abs(d); k++ } if (H0[i] < 10) low = Math.max(low, Math.abs(d)) }
console.log(name, NU + 'x' + NS, `rock on ${(100 * k / N).toFixed(0)}% of the map, changed by ${(ch / k).toFixed(1)} m on average, ${dn.toFixed(0)} to +${up.toFixed(0)} m; valley floor changed by ${low.toFixed(2)} m`);
/* save */
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0 });
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ c >>> 8; o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(~c >>> 0, 4 + b.length); return o };
const px = Buffer.alloc(N * 2), out = Buffer.alloc((w + 1) * NS); for (let i = 0; i < N; i++) px.writeUInt16BE(clamp(Math.round((H[i] + 20) * 5) * 4, 0, 65535), i * 2);   // 20 cm steps: nobody sees finer, and the file stays small
for (let y = 0; y < NS; y++) { out[y * (w + 1)] = 4; for (let x = 0; x < w; x++) { const i = y * w + x; out[y * (w + 1) + 1 + x] = px[i] - pick(x > 1 ? px[i - 2] : 0, y ? px[i - w] : 0, y && x > 1 ? px[i - w - 2] : 0) } }
const ih = Buffer.alloc(13); ih.writeUInt32BE(NU, 0); ih.writeUInt32BE(NS, 4); ih[8] = 16; const file = path.join(dir, name + '-crags.png');
fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))])); console.log(`saved ${name}-crags.png, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
