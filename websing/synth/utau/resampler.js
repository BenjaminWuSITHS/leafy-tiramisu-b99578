// (1.1.10) websing: copied from Cantora src/synth/utau/resampler.js
// Built-in UTAU resampler: TD-PSOLA (voiced) + OLA (unvoiced) over the UTAU time map.
// No DOM: runs inside the render worker (and in Node tests).
//
//   parseFlags(str)                        -> Map(flag -> number|null)   e.g. "g-5B60H20" -> g:-5, B:60, H:20
//   resampleSegment(opts)                  -> Float32Array (segment audio, t = 0 at the segment start)
//   applyVoiceEffects(buf, len, opts)      -> breathiness / voicing noise + tension tilt (per frame curves)
//   lowpassFlag(buf, len, H, sr), normalizePeak(buf, len, P), consonantFlags (b, Y, h), brightnessFlag (O)
//   FLAG_INFO / SUPPORTED_FLAGS            -> which classic flags the built-in resampler implements
//
// Time map (docs/research/utau-voicebanks.md §4.2, §6.8): output time t (ms, + skipMs) maps to source
//   t < consonant*v : src = offset + t / v                       (fixed region, velocity-scaled only)
//   else            : src = conEnd + (t - consonant*v) * rate    (stretch region; rate <= 1: stretch only)
// Pitch follows a per-frame Hz curve with pitch-synchronous grains from the analysis marks (pitchmarks.js);
// grains are interpolated between neighbouring marks so long stretches morph smoothly instead of looping.
// Formant (gender) shift resamples each grain; unvoiced regions are copied (OLA) without pitch change.

const HANN_N = 4096;
const HANN = new Float32Array(HANN_N + 2);
for (let i = 0; i <= HANN_N + 1; i++) HANN[i] = i > HANN_N ? 0 : 0.5 * (1 + Math.cos((Math.PI * i) / HANN_N));

const KNOWN_FLAGS = ['Mt', 'Mb', 'Mv', 'Me', 'g', 'B', 'H', 'P', 't', 'e', 'Y', 'h', 'F', 'L', 'C', 'D', 'E', 'b', 'A', 'O', 'W', 'N', 'G', 'T'];

/**
 * Classic UTAU resampler flags and what the built-in resampler does with them (UI help / flag chips:
 * frontend.flags). supported: false = accepted in the flag string but ignored here.
 */
export const FLAG_INFO = Object.freeze([
  { flag: 'g', name: 'Gender', min: -100, max: 100, def: 0, supported: true, help: 'Gender / formant shift (−100…100; + = deeper)' },
  { flag: 'B', name: 'Breathiness', min: 0, max: 100, def: 50, supported: true, help: 'Breathiness (0…100, 50 = neutral)' },
  { flag: 't', name: 'Pitch offset', min: -1200, max: 1200, def: 0, supported: true, help: 'Pitch offset in cents' },
  { flag: 'P', name: 'Normalize', min: 0, max: 100, def: 86, supported: true, help: 'Peak normalization strength (0…100, default 86)' },
  { flag: 'H', name: 'Low-pass', min: 0, max: 99, def: 0, supported: true, help: 'Low-pass filter (0…99): softer, less metallic' },
  { flag: 'Y', name: 'Consonant breath', min: 0, max: 100, def: 100, supported: true, help: 'Breath (noise) level of the consonant (0…100, default 100)' },
  { flag: 'h', name: 'Consonant low-pass', min: 0, max: 99, def: 0, supported: true, help: 'Low-pass on the consonant breath (0…99)' },
  { flag: 'b', name: 'Consonant strength', min: -100, max: 100, def: 0, supported: true, help: 'Consonant strength (−100…100; +10 = 5 % louder)' },
  { flag: 'O', name: 'Brightness', min: -100, max: 100, def: 0, supported: true, help: 'Brightness (−100…100): + cuts lows and boosts highs' },
  { flag: 'A', name: 'Pitch → volume', min: -100, max: 100, def: 0, supported: true, help: 'Volume follows pitch movement (tremolo with vibrato)' },
  { flag: 'e', name: 'Plain stretch', min: null, max: null, def: null, supported: true, help: 'Plain stretch instead of looping (the default; turns Me off)' },
  { flag: 'Me', name: 'Loop stretch', min: null, max: null, def: null, supported: true, help: 'Loop the stretch region instead of slowing it down (Moresampler)' },
  { flag: 'Mt', name: 'Tension', min: -100, max: 100, def: 0, supported: true, help: 'Tension (−100…100)' },
  { flag: 'Mb', name: 'Breathiness (M)', min: -100, max: 100, def: 0, supported: true, help: 'Breathiness (−100…100)' },
  { flag: 'Mv', name: 'Voicing', min: 0, max: 100, def: 100, supported: true, help: 'Voicing (0…100)' },
  { flag: 'F', name: 'Formant filter', min: 0, max: null, def: 3, supported: false, help: 'Formant filter strength (resampler.exe)' },
  { flag: 'L', name: 'Fixed formant filter', min: 0, max: null, def: 0, supported: false, help: 'Fixed formant filter (resampler.exe)' },
  { flag: 'C', name: 'Fixed low-pass', min: 0, max: 100, def: 0, supported: false, help: 'Fixed low-pass filter (resampler.exe)' },
  { flag: 'D', name: 'Mid cut', min: 0, max: 100, def: 0, supported: false, help: 'Mid-range cut (resampler.exe)' },
  { flag: 'E', name: 'Band cut', min: 0, max: 100, def: 0, supported: false, help: 'Band cut (resampler.exe)' },
  { flag: 'W', name: 'Engine specific', min: null, max: null, def: null, supported: false, help: 'Engine specific (forced frequency / robotic voice)' },
  { flag: 'N', name: 'No formant filter', min: null, max: null, def: null, supported: false, help: 'No formant filter (resampler.exe)' },
  { flag: 'G', name: 'Re-analyse', min: null, max: null, def: null, supported: false, help: 'Re-analyse the sample (not needed: samples are analysed automatically)' },
  { flag: 'T', name: 'Text frequency file', min: null, max: null, def: null, supported: false, help: 'Use a text frequency file (resampler.exe)' },
]);
/** Flags the built-in resampler implements. */
export const SUPPORTED_FLAGS = Object.freeze(FLAG_INFO.filter((f) => f.supported).map((f) => f.flag));
const FLAG_INFO_MAP = new Map(FLAG_INFO.map((f) => [f.flag, f]));
/** Description of one flag (null when unknown). */
export const flagInfo = (flag) => FLAG_INFO_MAP.get(flag) || null;

/** Parse an UTAU flag string ("g-5B40H20"); longest known flag name first, optional signed value. */
export function parseFlags(str, known = KNOWN_FLAGS) {
  const out = new Map();
  if (!str || typeof str !== 'string') return out;
  const s = str.replace(/["/\s]/g, '');
  const names = [...known].sort((a, b) => b.length - a.length);
  for (let i = 0; i < s.length; ) {
    const n = names.find((k) => s.startsWith(k, i));
    if (!n) {
      i++;
      continue;
    }
    i += n.length;
    const m = /^[+-]?\d+(\.\d+)?/.exec(s.slice(i));
    out.set(n, m ? Number(m[0]) : null);
    i += m ? m[0].length : 0;
  }
  return out;
}

/** Deterministic xorshift32 in [0, 1). */
export function makeRng(seed = 1) {
  let s = (seed | 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Overlap-add one Hann-windowed grain. centerSrc: fractional source index; tCenter: output index. */
function addGrain(out, len, x, centerSrc, tCenter, half, step, gain, dc) {
  if (gain === 0 || half < 1) return;
  let j0 = Math.ceil(tCenter - half);
  let j1 = Math.floor(tCenter + half);
  if (j0 < 0) j0 = 0;
  if (j1 > len - 1) j1 = len - 1;
  const n1 = x.length - 1;
  const scale = HANN_N / half;
  for (let j = j0; j <= j1; j++) {
    const d = j - tCenter;
    const wi = ((d < 0 ? -d : d) * scale) | 0;
    if (wi > HANN_N) continue;
    const s = centerSrc + d * step;
    const i0 = Math.floor(s);
    if (i0 < 0 || i0 >= n1) continue;
    const fr = s - i0;
    const a = x[i0];
    out[j] += gain * HANN[wi] * (a + fr * (x[i0 + 1] - a) - dc);
  }
}

const frameValue = (arr, frame, def) => {
  if (!arr || !arr.length) return def;
  if (frame <= 0) return arr[0];
  const k = Math.floor(frame);
  if (k >= arr.length - 1) return arr[arr.length - 1];
  const a = arr[k];
  return a + (arr[k + 1] - a) * (frame - k);
};

/**
 * Render one UTAU segment.
 * @param {object} o
 *   sample   { sampleRate, data: Float32Array }       decoded source WAV (mono)
 *   analysis from pitchmarks.getAnalysis()
 *   outRate  output sample rate (44100)
 *   length   output length in samples
 *   stretch  { velocity, skipMs, srcStartMs, srcConsonantEndMs, srcEndMs }  (ms, source timeline)
 *   hz       Float32Array target F0 (Hz) per frame from the segment start (0 = keep source pitch)
 *   frameMs  frame length of hz / formant arrays (5)
 *   formant  Float32Array grain resampling factor per frame (1 = none; < 1 lowers formants) or number
 *   modulation 0..100 (% of the source pitch deviation kept)
 *   avgHz    reference source F0 for modulation (default: analysis average)
 *   seed     integer for the deterministic micro-variation
 *   loop     true: loop the stretch region at natural speed (ping-pong, moresampler 'Me') instead of slowing it
 *   out      optional reusable Float32Array (>= length)
 */
export function resampleSegment(o) {
  const len = Math.max(0, o.length | 0);
  const out = o.out && o.out.length >= len ? o.out : new Float32Array(len);
  out.fill(0, 0, len);
  const x = o.sample?.data;
  const an = o.analysis;
  if (!len || !x || !x.length || !an || !an.marks || !an.marks.length) return out;
  const srcRate = o.sample.sampleRate || 44100;
  const outRate = o.outRate || 44100;
  const st = o.stretch || {};
  const v = Math.max(0.05, Number(st.velocity) || 1);
  const skip = Number(st.skipMs) || 0;
  const fileMs = (x.length / srcRate) * 1000;
  const startMs = Math.max(0, Math.min(fileMs, Number(st.srcStartMs) || 0));
  let endMs = Number.isFinite(st.srcEndMs) ? st.srcEndMs : fileMs;
  endMs = Math.min(fileMs, endMs);
  if (endMs <= startMs + 1) return out;
  let conEndMs = Number.isFinite(st.srcConsonantEndMs) ? st.srcConsonantEndMs : startMs;
  conEndMs = Math.max(startMs, Math.min(endMs - 1, conEndMs));
  const outConMs = (conEndMs - startMs) * v;
  const lenMs = (len / outRate) * 1000;
  const dstStr = lenMs + skip - outConMs;
  const srcStr = endMs - conEndMs;
  const rate = dstStr > srcStr && dstStr > 0 ? srcStr / dstStr : 1;
  // loop mode: the stretch region plays at its natural speed back and forth (continuous source position, so
  // the pitch-synchronous grains need no extra cross-fade); the last 10% (release / cutoff edge) is not looped
  const loopLen = srcStr * 0.9;
  const loopMode = !!o.loop && dstStr > srcStr && loopLen > 20;
  const msPerOut = 1000 / outRate;
  const srcPerMs = srcRate / 1000;
  const ratio = srcRate / outRate; // source samples per output sample
  const frameMs = o.frameMs || 5;
  const outPerFrame = frameMs / msPerOut;
  const hzArr = o.hz || null;
  const formArr = o.formant instanceof Float32Array || Array.isArray(o.formant) ? o.formant : null;
  const formConst = typeof o.formant === 'number' && o.formant > 0 ? o.formant : 1;
  const mod = Math.max(0, Math.min(100, Number(o.modulation) || 0)) / 100;
  const avgHz = o.avgHz || an.avgF0 || 0;
  const marks = an.marks;
  const periods = an.periods;
  const vm = an.voiced;
  const M = marks.length;
  const Hout = Math.max(16, Math.round(outRate * 0.005));
  const rng = makeRng((o.seed | 0) * 2654435761 + 12345);
  const longStretch = rate < 0.5;
  const srcLimit = endMs * srcPerMs;
  const dc = Number.isFinite(an.dc) ? an.dc : 0;
  // highest target pitch: C7 and above (2093 Hz+) must not be capped flat; a tenth of the output rate keeps the
  // grain spacing at >= 10 samples
  const HZ_MAX = Math.min(4000, outRate / 10);

  let k = 0;
  let t = 0;
  const tEnd = len + Hout;
  while (t < tEnd) {
    const tm = t * msPerOut + skip;
    const inStretch = tm >= outConMs;
    let sm;
    if (!inStretch) sm = startMs + tm / v;
    else if (loopMode) {
      const ph = (tm - outConMs) % (2 * loopLen);
      sm = conEndMs + (ph <= loopLen ? ph : 2 * loopLen - ph);
    } else sm = conEndMs + (tm - outConMs) * rate;
    const sp = Math.min(sm * srcPerMs, srcLimit);
    while (k + 1 < M && marks[k + 1] <= sp) k++;
    while (k > 0 && marks[k] > sp) k--; // loop mode moves backwards too
    const inside = sp >= marks[0] && k + 1 < M;
    const frame = t / outPerFrame;
    let hz = hzArr ? frameValue(hzArr, frame, 0) : 0;
    if (inside && vm[k] && vm[k + 1]) {
      const m0 = marks[k];
      const m1 = marks[k + 1];
      let f = m1 > m0 ? (sp - m0) / (m1 - m0) : 0;
      if (f < 0) f = 0;
      else if (f > 1) f = 1;
      const Pa = periods[k] * (1 - f) + periods[k + 1] * f; // source samples
      const srcHz = srcRate / Pa;
      if (!(hz > 0)) hz = srcHz; // no target: keep the source pitch
      else if (mod > 0 && avgHz > 0) hz *= Math.pow(srcHz / avgHz, mod);
      if (hz < 30) hz = 30;
      else if (hz > HZ_MAX) hz = HZ_MAX;
      const alpha = formArr ? frameValue(formArr, frame, 1) : formConst;
      const step = ratio * (alpha > 0.25 ? alpha : 0.25);
      const half = Pa / step; // grain half-width in output samples
      let Ps = outRate / hz;
      let g = Math.sqrt(Ps / half);
      if (g < 0.4) g = 0.4;
      else if (g > 2) g = 2;
      if (longStretch && inStretch) {
        Ps *= 1 + (rng() - 0.5) * 0.004; // jitter
        g *= 1 + (rng() - 0.5) * 0.03; // shimmer
      }
      const tc = step === 1 ? Math.round(t) : t;
      addGrain(out, len, x, m0, tc, half, step, (1 - f) * g, dc);
      addGrain(out, len, x, m1, tc, half, step, f * g, dc);
      t += Ps;
    } else {
      // unvoiced (or outside the analysed region): plain OLA copy at the time-mapped position
      let c = sp;
      if (inStretch && (rate < 0.95 || loopMode)) c += (rng() - 0.5) * Hout * ratio; // decorrelate stretched noise
      addGrain(out, len, x, c, t, Hout, ratio, 1, dc);
      t += Hout;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Post-processing (per segment)

/** 'H' flag: biquad low-pass, fc = 20000 * (1 - H/100)^2 + 800. */
export function lowpassFlag(buf, len, H, sr) {
  if (!(H > 0)) return buf;
  const fc = Math.min(sr * 0.45, 20000 * Math.pow(1 - Math.min(99, H) / 100, 2) + 800);
  const w0 = (2 * Math.PI * fc) / sr;
  const cs = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 - cs) / 2 / a0;
  const b1 = (1 - cs) / a0;
  const a1 = (-2 * cs) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < len; i++) {
    const x0 = buf[i];
    const y0 = b0 * x0 + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    buf[i] = y0;
  }
  return buf;
}

/**
 * 'A' flag: amplitude follows pitch fluctuation (vibrato -> tremolo). The gain per frame is
 * 1 + amount * 0.5 * (cents above the ~100 ms average pitch) / 100, clamped to [0.3, 1.7].
 * @param {Float32Array} hz target F0 per frame (0 = unvoiced, ignored)
 * @param {object} o { sr, frameMs, amount (-1..1), smoothMs = 100 }
 */
export function pitchAmplitude(buf, len, hz, o = {}) {
  const amount = Math.max(-1, Math.min(1, Number(o.amount) || 0));
  if (!amount || !hz || !hz.length || !(len > 0)) return buf;
  const sr = o.sr || 44100;
  const frameMs = o.frameMs || 5;
  const n = hz.length;
  const lg = new Float64Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    if (hz[i] > 0) last = Math.log2(hz[i]);
    lg[i] = last;
  }
  for (let i = n - 1, nxt = 0; i >= 0; i--) {
    if (hz[i] > 0) nxt = lg[i];
    else if (!lg[i]) lg[i] = nxt;
  }
  const w = Math.max(1, Math.round((o.smoothMs || 100) / frameMs / 2));
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + lg[i];
  const gain = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w);
    const b = Math.min(n, i + w + 1);
    const avg = (pre[b] - pre[a]) / (b - a);
    const cents = lg[i] && avg ? 1200 * (lg[i] - avg) : 0;
    gain[i] = Math.max(0.3, Math.min(1.7, 1 + amount * 0.5 * (cents / 100)));
  }
  const perFrame = (frameMs * sr) / 1000;
  for (let i = 0; i < len; i++) buf[i] *= frameValue(gain, i / perFrame, 1);
  return buf;
}

/**
 * Consonant flags of the classic resampler, applied to the fixed (consonant) region of a segment, i.e. output
 * samples [0, conLen), and blended back to the untouched audio over the following 10 ms:
 *   b  consonant strength: gain 1 + b/200 (tn_fnds: b10 = +5 %), -100…100
 *   Y  breath (noise) level of the consonant: the band above ~1.8 kHz is scaled by Y/100 (default 100 = unchanged)
 *   h  low-pass on the consonant's breath band, cut-off 20000 * (1 - h/100)^2 + 800 Hz (like H), 0…99
 *   gain  extra consonant gain (Synthesizer V Consonant Strength x phoneme strength), 0…4, default 1
 *   region  where `gain` applies instead of the fixed region: { from, to } output samples (a 24 ms raised-cosine
 *           crossfade at both edges, so the vowel after a CV's preutterance keeps its level), or null for nowhere
 * The split is complementary (low + high = input), so neutral values leave the audio bit-exact.
 */
export function consonantFlags(buf, len, conLen, o = {}) {
  const sr = o.sr || 44100;
  const extra0 = Number.isFinite(Number(o.gain)) && o.gain != null ? Math.max(0, Math.min(4, Number(o.gain))) : 1;
  if (o.region !== undefined) {
    if (o.region && extra0 !== 1) regionGain(buf, len, o.region.from, o.region.to, extra0, sr);
    return o.b || (o.Y != null && Number(o.Y) !== 100) || o.h ? consonantFlags(buf, len, conLen, { sr, b: o.b, Y: o.Y, h: o.h }) : buf;
  }
  const n = Math.max(0, Math.min(len | 0, Math.round(conLen) || 0));
  const b = Math.max(-100, Math.min(100, Number(o.b) || 0));
  const Y = Number.isFinite(Number(o.Y)) && o.Y != null ? Math.max(0, Math.min(100, Number(o.Y))) : 100;
  const h = Math.max(0, Math.min(99, Number(o.h) || 0));
  const extra = extra0;
  if (n < 8 || (b === 0 && Y === 100 && h === 0 && extra === 1)) return buf;
  const gain = Math.max(0, 1 + b / 200) * extra;
  const breath = Y / 100;
  const filter = breath !== 1 || h > 0;
  const aSplit = Math.exp((-2 * Math.PI * 1800) / sr);
  const fcH = Math.min(sr * 0.45, 20000 * Math.pow(1 - h / 100, 2) + 800);
  const aH = Math.exp((-2 * Math.PI * fcH) / sr);
  const fade = Math.max(1, Math.round(sr * 0.01));
  const end = Math.min(len, n + fade);
  let lp = 0;
  let hl = 0;
  for (let i = 0; i < end; i++) {
    const x = buf[i];
    let y = x;
    if (filter) {
      lp = (1 - aSplit) * x + aSplit * lp;
      let hp = x - lp;
      if (h > 0) {
        hl = (1 - aH) * hp + aH * hl;
        hp = hl;
      }
      y = lp + breath * hp;
    }
    y *= gain;
    const w = i < n ? 1 : 1 - (i - n + 1) / (fade + 1);
    buf[i] = x + (y - x) * w;
  }
  return buf;
}

/**
 * Gain over output samples [from, to) with raised-cosine crossfades of `fadeMs` centred on both edges (an edge at
 * the buffer start / end has none). Used for Consonant Strength on a segment's real consonant.
 */
export function regionGain(buf, len, from, to, gain, sr = 44100, fadeMs = 24) {
  const g = Number(gain);
  if (!Number.isFinite(g) || g === 1) return buf;
  const a = Math.max(0, Math.min(len, Math.round(from) || 0));
  const b = Math.max(a, Math.min(len, Math.round(to) || 0));
  if (b - a < 8) return buf;
  const half = Math.max(1, Math.round((sr * fadeMs) / 2000));
  const rc = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x));
  const i0 = a > 0 ? Math.max(0, a - half) : 0;
  const i1 = b < len ? Math.min(len, b + half) : len;
  for (let i = i0; i < i1; i++) {
    let w = 1;
    if (a > 0) w = Math.min(w, rc((i - (a - half)) / (2 * half)));
    if (b < len) w = Math.min(w, rc((b + half - i) / (2 * half)));
    buf[i] *= 1 + (g - 1) * w;
  }
  return buf;
}

/** 'O' flag (tn_fnds brightness, -100…100): + cuts the lows and boosts the highs, - darkens. Split at 1.5 kHz. */
export function brightnessFlag(buf, len, O, sr = 44100) {
  const k = Math.max(-1, Math.min(1, (Number(O) || 0) / 100));
  if (!k) return buf;
  const a = Math.exp((-2 * Math.PI * 1500) / sr);
  const lowGain = 1 - 0.5 * k;
  const highGain = 1 + k;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const x = buf[i];
    lp = (1 - a) * x + a * lp;
    buf[i] = lowGain * lp + highGain * (x - lp);
  }
  return buf;
}

/** 'P' flag (worldline semantics): gain = (0.5 / peak)^(P/100). Returns the gain applied. */
export function normalizePeak(buf, len, P = 86) {
  if (!(P > 0)) return 1;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const a = buf[i] < 0 ? -buf[i] : buf[i];
    if (a > peak) peak = a;
  }
  if (peak < 1e-5) return 1;
  const g = Math.min(8, Math.pow(0.5 / peak, Math.min(100, P) / 100));
  for (let i = 0; i < len; i++) buf[i] *= g;
  return g;
}

/**
 * Breathiness / voicing noise and tension tilt.
 * @param {Float32Array} buf
 * @param {number} len
 * @param {object} o { sr, frameMs, breath: Float32Array|number (0..1 extra noise), voicing: Float32Array|number
 *                     (0..1), tension: Float32Array|number (-1..1), seed }
 */
export function applyVoiceEffects(buf, len, o = {}) {
  const sr = o.sr || 44100;
  const frameMs = o.frameMs || 5;
  const perFrame = (frameMs * sr) / 1000;
  const val = (src, i, def) => (typeof src === 'number' ? src : src ? frameValue(src, i / perFrame, def) : def);
  const anyNonZero = (src, def) => {
    if (typeof src === 'number') return src !== def;
    if (!src) return false;
    for (let i = 0; i < src.length; i++) if (Math.abs(src[i] - def) > 1e-4) return true;
    return false;
  };
  const doTilt = anyNonZero(o.tension, 0);
  const doNoise = anyNonZero(o.breath, 0) || anyNonZero(o.voicing, 1);
  if (!doTilt && !doNoise) return buf;
  // tension: split at ~1.5 kHz, scale the high band by (1 + 0.6 * t), compensate level slightly
  if (doTilt) {
    const a = Math.exp((-2 * Math.PI * 1500) / sr);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = buf[i];
      lp = (1 - a) * x + a * lp;
      const tn = Math.max(-1, Math.min(1, val(o.tension, i, 0)));
      const hi = x - lp;
      buf[i] = (lp + hi * (1 + 0.6 * tn)) / (1 + 0.15 * Math.max(0, tn));
    }
  }
  if (doNoise) {
    const rng = makeRng((o.seed | 0) + 777);
    const att = Math.exp(-1 / (0.002 * sr));
    const rel = Math.exp(-1 / (0.03 * sr));
    const hpA = Math.exp((-2 * Math.PI * 1200) / sr);
    const lpA = Math.exp((-2 * Math.PI * 9000) / sr);
    let env = 0, hpLp = 0, lp2 = 0;
    for (let i = 0; i < len; i++) {
      const x = buf[i];
      const ax = x < 0 ? -x : x;
      env = ax > env ? att * env + (1 - att) * ax : rel * env + (1 - rel) * ax;
      const w = rng() * 2 - 1;
      hpLp = (1 - hpA) * w + hpA * hpLp;
      const hp = w - hpLp; // high-passed white noise
      lp2 = (1 - lpA) * hp + lpA * lp2; // gentle top roll-off
      const br = Math.max(0, Math.min(1, val(o.breath, i, 0)));
      const vc = Math.max(0, Math.min(1, val(o.voicing, i, 1)));
      // equal-power crossfade of the voiced signal and the (uncorrelated) noise: the level moves monotonically
      // from voiced to unvoiced (a linear amplitude crossfade dipped ~1.5 dB below both ends around 25 %)
      const noiseAmt = Math.min(1.2, br + Math.sqrt(1 - vc));
      const dry = Math.sqrt(vc) * (1 - 0.35 * Math.min(1, br));
      buf[i] = x * dry + lp2 * env * noiseAmt * 1.1;
    }
  }
  return buf;
}
