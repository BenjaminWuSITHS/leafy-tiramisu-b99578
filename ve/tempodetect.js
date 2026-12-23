/* Multi Audio Player: Detect Tempo (1.1.15): window.MAPTempoDetect. The beat of an audio track, found in the track's own
   sound; nothing is sent anywhere, no model. The Arrangement's right-click menu and Auto-Process → Detect Tempo use it
   (vocalarrange.js), as Synthesizer V Studio 2 has it there.
     detect(file) → Promise<[bpm, …]>: up to three, the likeliest first ([]: no beat found). A file is listened to once.
     cached(file) → that list, or null.
   How: where the sound gets louder, band by band, a hundred times a second (onsets); how well that repeats at every
   tempo from 40 to 240 (the beat and the next three after it), weighed toward the tempos songs have; then the best one
   made exact over the whole length, and its half, double and thirds beside it. */
(() => {
'use strict';
const SR = 11025, HOP = 110, N = 512, RATE = SR / HOP, LO = 40, HI = 240, MOST = 300; // (seconds listened to at most)

function fft(re, im, cos, sin) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, st = n / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) {
      const c = cos[k * st], s = sin[k * st], a = i + k, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
/* the onsets of x (one voice at SR) → how much louder each hundredth is than the one before it. rest(): now and then */
async function onsets(x, rest) {
  const n = Math.max(0, Math.floor((x.length - N) / HOP) + 1), out = new Float32Array(n), re = new Float64Array(N), im = new Float64Array(N);
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const cos = Float64Array.from({ length: N / 2 }, (_, k) => Math.cos(2 * Math.PI * k / N)), sin = Float64Array.from({ length: N / 2 }, (_, k) => -Math.sin(2 * Math.PI * k / N));
  const edges = [1];
  while (edges[edges.length - 1] < N / 2) edges.push(Math.max(edges[edges.length - 1] + 1, Math.min(N / 2, Math.round(edges[edges.length - 1] * 1.18))));
  let was = null;
  for (let f = 0; f < n; f++) {
    const at = f * HOP;
    for (let i = 0; i < N; i++) { re[i] = x[at + i] * win[i]; im[i] = 0; }
    fft(re, im, cos, sin);
    const now = new Float32Array(edges.length - 1);
    let up = 0;
    for (let b = 0; b + 1 < edges.length; b++) {
      let e = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) e += re[k] * re[k] + im[k] * im[k];
      now[b] = Math.log1p(100 * Math.sqrt(e / (edges[b + 1] - edges[b])));
      if (was && now[b] > was[b]) up += (now[b] - was[b]) * (edges[b] * SR / N < 220 ? 3 : edges[b] * SR / N < 2200 ? 1 : 0.4); // (the kick counts most, the hi-hat least)
    }
    out[f] = up; was = now;
    if (rest && f % 1500 === 1499) await rest();
  }
  // (what stands out from the second around it)
  const w = Math.round(RATE * 0.5), sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + out[i];
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n, i + w + 1); o[i] = Math.max(0, out[i] - (sum[b] - sum[a]) / (b - a)); }
  return o;
}
/* onsets → [bpm, …], the likeliest first */
function tempos(o) {
  const n = o.length;
  if (n < RATE * 4) return [];
  let mean = 0, loud = 0;
  for (const v of o) { mean += v / n; if (v > loud) loud = v; }
  if (loud < 3) return []; // (nothing starts anywhere: a held sound)
  const d = Float32Array.from(o, v => v - mean);
  let e0 = 0;
  for (const v of d) e0 += v * v;
  if (!(e0 > 1e-6)) return [];
  const most = Math.min(n - 1, Math.ceil(4 * 60 / LO * RATE) + 2), ac = new Float32Array(most + 1);
  for (let L = 1; L <= most; L++) { let s = 0; for (let i = L; i < n; i++) s += d[i] * d[i - L]; ac[L] = s / (n - L) * n / e0; }
  const at = L => { const i = Math.floor(L), f = L - i; return i + 1 <= most ? ac[i] * (1 - f) + ac[i + 1] * f : 0; };
  const near = L => { let m = at(L); const w = L * 0.006; for (const k of [-w, -w / 2, w / 2, w]) m = Math.max(m, at(L + k)); return m; };
  const plain = bpm => { const L = 60 / bpm * RATE; return near(L) + 0.8 * near(2 * L) + 0.5 * near(3 * L) + 0.6 * near(4 * L); };
  // (a beat with something stronger every second time around is half a beat: the kick and the snare, not the hi-hat between)
  const whole = bpm => { const L = 60 / bpm * RATE, a = Math.max(0, near(L)), b = Math.max(1e-6, near(2 * L)); return Math.min(1, a / b); };
  const score = bpm => { const s = plain(bpm); return s > 0 ? s * whole(bpm) ** 2 * Math.exp(-0.5 * (Math.log2(bpm / 116) / 0.8) ** 2) : 0; };
  let best = 0, top = 0;
  for (let b = LO; b <= HI; b += b < 100 ? 0.25 : 0.5) { const s = score(b); if (s > top) { top = s; best = b; } }
  if (!best || plain(best) < 0.12) return []; // (nothing that repeats: speech, a held chord)
  // exact: the tempo whose beats fall on the onsets all the way through
  const pull = bpm => {
    let all = 0;
    for (const h of [1, 2, 4]) {
      const w = 2 * Math.PI * h * bpm / 60 / RATE, cw = Math.cos(w), sw = Math.sin(w);
      let c = 1, s = 0, re = 0, im = 0;
      for (let i = 0; i < n; i++) { re += d[i] * c; im += d[i] * s; const c2 = c * cw - s * sw; s = s * cw + c * sw; c = c2; }
      all += re * re + im * im;
    }
    return all;
  };
  let x = best, m = -1;
  const step = Math.max(0.02, 60 / (n / RATE) / 8);
  for (let b = best * 0.982; b <= best * 1.018; b += step) { const v = pull(b); if (v > m) { m = v; x = b; } }
  for (let s = step / 2; s > 0.002; s /= 2) for (const b of [x - s, x + s]) { const v = pull(b); if (v > m) { m = v; x = b; } }
  const neat = b => { const r = Math.round(b); return Math.abs(b - r) < 0.07 ? r : Math.round(b * 100) / 100; };
  const main = neat(x), more = [2, 0.5, 1.5, 2 / 3, 4 / 3, 0.75].map(k => neat(main * k)).filter(b => b >= LO && b <= HI).map(b => [b, score(b) * (b === neat(main * 2) || b === neat(main / 2) ? 1.6 : 1)]).sort((p, q) => q[1] - p[1]);
  return [main, ...more.map(p => p[0])].filter((b, i, l) => l.indexOf(b) === i).slice(0, 3);
}

const KNOWN = new WeakMap();
async function detect(file) {
  if (!file || typeof file.arrayBuffer !== 'function') return [];
  const had = KNOWN.get(file);
  if (had) return had.p;
  const w = { list: null, p: null };
  KNOWN.set(file, w);
  w.p = (async () => {
    const buf = await new OfflineAudioContext(1, 1, SR).decodeAudioData(await file.arrayBuffer()), n = Math.min(buf.length, MOST * SR), x = new Float32Array(n);
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
    w.list = tempos(await onsets(x, () => new Promise(r => setTimeout(r, 0))));
    return w.list;
  })();
  w.p.catch(() => KNOWN.delete(file));
  return w.p;
}
const API = { detect, cached: f => { const w = f ? KNOWN.get(f) : null; return w && w.list ? w.list.slice() : null; }, pure: { onsets, tempos, SR } };
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') window.MAPTempoDetect = API;
})();
