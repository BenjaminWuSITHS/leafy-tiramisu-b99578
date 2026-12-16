// (1.1.10) websing: copied from Cantora src/synth/utau/pitchmarks.js
// YIN F0 estimation + TD-PSOLA pitch-mark (analysis epoch) placement for UTAU samples.
// Pure functions with no DOM access: usable on the main thread, inside the render worker and in Node tests.
//
//   yin(x, sr, opts)            -> F0 track { hop, sr, frames, f0, ap, voiced }        (5 ms hop by default)
//   estimateF0(x, sr, opts)     -> median F0 (Hz) of the voiced frames of x (0 if unvoiced)
//   pitchMarks(x, sr, track)    -> { marks: Int32Array, periods: Float32Array, voiced: Uint8Array }
//   analyzeSample(x, sr, opts)  -> track + marks + avgF0 (what the resampler needs)
//   getAnalysis(sample, key, range?) -> cached analyzeSample() for a { sampleRate, data } sample
//   analysisRange(n, sr, range) -> the sample range getAnalysis() analyses for a requested range (null = the file)
//
// YIN runs on a decimated copy (~11 kHz) for speed and the lag is then refined on the full-rate signal,
// so the F0 estimate is accurate to a small fraction of a percent.
//
// Region analysis: VCV / CVVC / ARPAsing recordings hold many aliases in one long file (often 4-8 s), and a
// phrase uses a few hundred ms of each. getAnalysis() with a `range` (the source samples the resampler reads)
// analyses only that region (plus a margin, widened to the unvoiced gaps around the voiced runs reaching into it)
// when it is a small part of a long file (about 5-10x less work for such banks). Every analysed F0 frame gets
// exactly the value of a whole-file analysis (the decimated signal and the YIN windows use the real neighbouring
// samples); a voiced run that ends within 100 ms of the region gets the whole-file pitch marks, a longer one the
// same periods at a possibly different phase. Outside the analysed part the marks are plain 5 ms unvoiced marks.
// The analysed region depends only on the request (never on what was analysed before), so a phrase renders the
// same whatever the cache holds.

export const ANALYSIS_VERSION = 1;

const DEFAULTS = {
  f0Min: 55, // Hz
  f0Max: 1200, // Hz
  hopMs: 5,
  threshold: 0.15, // YIN absolute threshold on the cumulative-mean-normalized difference
  voicedThreshold: 0.3, // frames whose aperiodicity is above this are unvoiced
  silenceDb: -45, // frames quieter than (file peak + silenceDb) are unvoiced
  minVoicedMs: 30, // shorter voiced islands are dropped
};

// ---------------------------------------------------------------------------------------------------------
// Decimation (windowed-sinc low-pass FIR evaluated only at the kept samples)

const decimTaps = new Map(); // D -> normalized FIR taps

function decimationTaps(D) {
  let taps = decimTaps.get(D);
  if (taps) return taps;
  const half = 4 * D;
  taps = new Float32Array(2 * half + 1);
  const fc = 0.45 / D;
  let sum = 0;
  for (let k = 0; k < taps.length; k++) {
    const n = k - half;
    const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * k) / (taps.length - 1)) + 0.08 * Math.cos((4 * Math.PI * k) / (taps.length - 1));
    taps[k] = sinc * w;
    sum += taps[k];
  }
  for (let k = 0; k < taps.length; k++) taps[k] /= sum;
  decimTaps.set(D, taps);
  return taps;
}

/** Fill y[from, to) with the decimated (low-passed, every D-th sample) signal x; y.length = floor(x.length / D). */
function decimateInto(y, x, D, from, to) {
  const taps = decimationTaps(D);
  const half = 4 * D;
  const n = x.length;
  const i1 = Math.min(y.length, to);
  for (let i = Math.max(0, from); i < i1; i++) {
    const c = i * D;
    let acc = 0;
    const k0 = Math.max(0, half - c);
    const k1 = Math.min(taps.length, n - c + half);
    for (let k = k0; k < k1; k++) acc += taps[k] * x[c - half + k];
    y[i] = acc;
  }
  return y;
}

/** Plain difference function d(tau) on the full-rate signal around lag T, for sub-sample refinement. */
function refineLag(x, center, T, D, Wf) {
  if (!Number.isFinite(T) || T < 2) return T;
  const r = Math.round(T);
  const span = Math.ceil(D / 2) + 1; // the decimated estimate is good to about half a decimated sample
  const t0 = Math.max(2, r - span);
  const t1 = r + span;
  if (t1 < t0) return T;
  let s = Math.round(center - (Wf + t1) / 2);
  if (s < 0) s = 0;
  if (s + Wf + t1 >= x.length) s = x.length - Wf - t1 - 1;
  if (s < 0) return T;
  let best = -1;
  let bestVal = Infinity;
  const vals = new Float64Array(t1 - t0 + 1);
  for (let tau = t0; tau <= t1; tau++) {
    let acc = 0;
    for (let j = 0; j < Wf; j++) {
      const dd = x[s + j] - x[s + j + tau];
      acc += dd * dd;
    }
    vals[tau - t0] = acc;
    if (acc < bestVal) {
      bestVal = acc;
      best = tau;
    }
  }
  if (best <= t0 || best >= t1) return best > 0 ? best : T;
  const y0 = vals[best - 1 - t0];
  const y1 = vals[best - t0];
  const y2 = vals[best + 1 - t0];
  const den = y0 - 2 * y1 + y2;
  return den > 0 ? best + (0.5 * (y0 - y2)) / den : best;
}

// ---------------------------------------------------------------------------------------------------------
// YIN

/** Largest absolute sample value. */
function peakOf(x) {
  let peak = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i] < 0 ? -x[i] : x[i];
    if (a > peak) peak = a;
  }
  return peak;
}

/** Mean of the samples (DC offset). */
function meanOf(x) {
  let dc = 0;
  for (let i = 0; i < x.length; i++) dc += x[i];
  return x.length ? dc / x.length : 0;
}

/** Raw-unvoiced frames that separate an analysed region from a voiced run it would cut (see yin opts.range). */
const REGION_GAP_FRAMES = 5;
/** Frames added per step when a region analysis widens to reach such a gap. */
const REGION_STEP_FRAMES = 10;
/** At most this many frames (100 ms) are added on each side: a longer voiced run is cut at the edge. */
const REGION_MAX_WIDEN_FRAMES = 20;

/**
 * YIN F0 track.
 * @param {Float32Array} x mono samples
 * @param {number} sr sample rate
 * @param {object} [opts] { f0Min, f0Max, hopMs, threshold, voicedThreshold, silenceDb, minVoicedMs, downsample,
 *   peak (the file's peak when known; the silence gate is relative to it),
 *   range: [from, to) samples: analyse only the frames there (each gets the value of the whole-file analysis),
 *   widened on each side, by up to REGION_MAX_WIDEN_FRAMES, until a gap of REGION_GAP_FRAMES raw-unvoiced frames
 *   separates the voiced runs reaching into the range from the edge; the other frames stay unvoiced }
 * @returns {{ hop, sr, frames, f0, ap, voiced, analysed: [fromFrame, toFrame) }}
 */
export function yin(x, sr, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const n = x.length;
  const hop = Math.max(1, Math.round((o.hopMs * sr) / 1000));
  const frames = Math.max(1, Math.ceil(n / hop));
  const f0 = new Float32Array(frames);
  const ap = new Float32Array(frames).fill(1);
  const voiced = new Uint8Array(frames);
  const D = Math.max(1, o.downsample ?? Math.floor(sr / 11025));
  const srd = sr / D;
  const tauMin = Math.max(2, Math.floor(srd / o.f0Max));
  const tauMax = Math.max(tauMin + 2, Math.ceil(srd / o.f0Min));
  const W = tauMax; // integration window (decimated samples)
  const result = { hop, sr, frames, f0, ap, voiced, analysed: [0, frames] };
  const yLen = D > 1 ? Math.floor(n / D) : n;
  if (yLen < W + tauMax + 2) return result;

  const peak = Number.isFinite(o.peak) ? o.peak : peakOf(x);
  if (peak <= 1e-6) return result;
  const silence = Math.max(1e-5, peak * Math.pow(10, o.silenceDb / 20));
  const d = new Float64Array(tauMax + 2);
  const cm = new Float64Array(tauMax + 2);
  const rmsHalf = Math.round((W * D) / 2);
  const winStart = (c) => {
    let s = Math.round(c / D - (W + tauMax) / 2);
    if (s < 0) s = 0;
    if (s + W + tauMax + 1 > yLen) s = yLen - W - tauMax - 1;
    return s;
  };
  // the decimated signal, computed only where the analysed frames read it (the whole file without a range)
  const y = D > 1 ? new Float32Array(yLen) : x;
  let yA = 0;
  let yB = 0;
  const needY = (fa, fb) => {
    if (D <= 1 || fb <= fa) return;
    const a = Math.max(0, winStart(fa * hop));
    const b = Math.min(yLen, winStart((fb - 1) * hop) + W + tauMax + 1);
    if (yB <= yA) {
      decimateInto(y, x, D, a, b);
      yA = a;
      yB = b;
      return;
    }
    if (a < yA) decimateInto(y, x, D, a, yA);
    if (b > yB) decimateInto(y, x, D, yB, b);
    yA = Math.min(yA, a);
    yB = Math.max(yB, b);
  };

  const analyse = (fa, fb) => {
    needY(fa, fb);
    for (let i = fa; i < fb; i++) {
      const c = i * hop;
      // frame RMS (full rate)
      const r0 = Math.max(0, c - rmsHalf);
      const r1 = Math.min(n, c + rmsHalf);
      let e = 0;
      for (let j = r0; j < r1; j++) e += x[j] * x[j];
      const rms = r1 > r0 ? Math.sqrt(e / (r1 - r0)) : 0;
      if (rms < silence) continue;

      const s = winStart(c);
      if (s < 0) continue;
      // difference function + cumulative-mean normalization, computed lag by lag so the search can stop
      // right after the first dip below the threshold has reached its minimum (most voiced frames)
      d[0] = 0;
      cm[0] = 1;
      let running = 0;
      let tau = -1;
      let inDip = false;
      let computed = tauMax;
      for (let t = 1; t <= tauMax; t++) {
        let acc = 0;
        for (let j = 0; j < W; j++) {
          const dd = y[s + j] - y[s + j + t];
          acc += dd * dd;
        }
        d[t] = acc;
        running += acc;
        cm[t] = running > 0 ? (acc * t) / running : 1;
        if (t <= tauMin) continue;
        if (inDip) {
          if (cm[t] >= cm[t - 1]) {
            tau = t - 1;
            computed = t;
            break;
          }
        } else if (cm[t - 1] < o.threshold && t - 1 >= tauMin) {
          inDip = true;
          if (cm[t] >= cm[t - 1]) {
            tau = t - 1;
            computed = t;
            break;
          }
        }
      }
      if (tau < 0) {
        let best = Infinity;
        for (let t = tauMin; t < computed; t++) {
          if (cm[t] < best) {
            best = cm[t];
            tau = t;
          }
        }
      }
      if (tau < 0) continue;
      let tf = tau;
      if (tau > 1 && tau < tauMax) {
        const a0 = cm[tau - 1];
        const a1 = cm[tau];
        const a2 = cm[tau + 1];
        // parabolic refinement only at a local minimum: after an early exit tau can sit on a rising slope (breathy /
        // fricative frames), where the unbounded correction made the lag negative
        if (a1 <= a0 && a1 <= a2) {
          const den = a0 - 2 * a1 + a2;
          if (den > 0) tf = tau + Math.max(-1, Math.min(1, (0.5 * (a0 - a2)) / den));
        }
      }
      let T = tf * D;
      if (D > 1 && T > 2) T = refineLag(x, c, T, D, Math.min(W * D, Math.max(512, Math.round(2.5 * T))));
      if (!(T > 1) || !Number.isFinite(T)) continue;
      const hz = sr / T;
      ap[i] = cm[tau];
      f0[i] = hz;
      voiced[i] = cm[tau] < o.voicedThreshold && hz >= o.f0Min * 0.9 && hz <= o.f0Max * 1.1 ? 1 : 0;
    }
  };

  const range = Array.isArray(o.range) ? o.range : null;
  if (!range) {
    analyse(0, frames);
    postProcess(result, o);
    return result;
  }
  // the requested ("core") frames, then wider until a gap of unvoiced frames separates the voiced runs reaching into
  // the core from both edges: such a complete run gets exactly the post-processing and pitch marks of the whole-file
  // analysis. A run that goes on past the widening limit is cut: its marks keep their periods but may sit at
  // another phase of the period (a sub-period time shift of that run, inaudible), and the fade-out marks pruned
  // at its far end may differ.
  const coreA = Math.max(0, Math.min(frames, Math.floor(Math.max(0, Number(range[0]) || 0) / hop)));
  const coreB = Math.max(coreA, Math.min(frames, Math.ceil(Math.min(n, Number(range[1]) || 0) / hop) + 1));
  result.analysed = [coreA, coreB];
  if (coreB <= coreA) return result;
  analyse(coreA, coreB);
  let v0 = coreA;
  while (v0 < coreB && !voiced[v0]) v0++;
  let v1 = coreB - 1;
  while (v1 >= coreA && !voiced[v1]) v1--;
  let fa = coreA;
  let fb = coreB;
  if (v0 < coreB) {
    for (;;) {
      let run = 0;
      let found = false;
      for (let i = v0 - 1; i >= fa; i--) {
        if (voiced[i]) run = 0;
        else if (++run >= REGION_GAP_FRAMES) {
          found = true;
          break;
        }
      }
      if (found || fa === 0 || coreA - fa >= REGION_MAX_WIDEN_FRAMES) break;
      const na = Math.max(0, fa - Math.min(REGION_STEP_FRAMES, REGION_MAX_WIDEN_FRAMES - (coreA - fa)));
      analyse(na, fa);
      fa = na;
    }
    for (;;) {
      let run = 0;
      let found = false;
      for (let i = v1 + 1; i < fb; i++) {
        if (voiced[i]) run = 0;
        else if (++run >= REGION_GAP_FRAMES) {
          found = true;
          break;
        }
      }
      if (found || fb === frames || fb - coreB >= REGION_MAX_WIDEN_FRAMES) break;
      const nb = Math.min(frames, fb + Math.min(REGION_STEP_FRAMES, REGION_MAX_WIDEN_FRAMES - (fb - coreB)));
      analyse(fb, nb);
      fb = nb;
    }
  }
  result.analysed = [fa, fb];
  postProcess(result, o);
  return result;
}

function postProcess(t, o) {
  const { f0, voiced, frames } = t;
  // 1. fill 1-2 frame unvoiced holes inside voiced runs
  for (let i = 1; i < frames - 1; i++) {
    if (voiced[i]) continue;
    let j = i;
    while (j < frames && !voiced[j] && j - i < 3) j++;
    if (j - i <= 2 && j < frames && voiced[j] && voiced[i - 1]) {
      const a = f0[i - 1];
      const b = f0[j];
      if (b > 0 && a > 0 && Math.abs(Math.log2(b / a)) < 0.25) {
        for (let k = i; k < j; k++) {
          f0[k] = a + ((b - a) * (k - i + 1)) / (j - i + 1);
          voiced[k] = 1;
        }
      }
      i = j;
    }
  }
  // 2. octave-jump repair against the local median
  const tmp = [];
  const med = (i) => {
    tmp.length = 0;
    for (let k = Math.max(0, i - 4); k <= Math.min(frames - 1, i + 4); k++) if (voiced[k] && k !== i) tmp.push(f0[k]);
    if (tmp.length < 2) return 0;
    tmp.sort((p, q) => p - q);
    return tmp[tmp.length >> 1];
  };
  const repair = (i, m) => {
    const r = f0[i] / m;
    if (r > 1.25) {
      const k = Math.round(r);
      if (k >= 2 && k <= 4 && Math.abs(r - k) < 0.12 * k) f0[i] /= k;
    } else if (r < 0.8) {
      const k = Math.round(1 / r);
      if (k >= 2 && k <= 4 && Math.abs(1 / r - k) < 0.12 * k) f0[i] *= k;
    }
  };
  for (let i = 0; i < frames; i++) {
    if (!voiced[i]) continue;
    const m = med(i);
    if (m) repair(i, m);
  }
  // sub/super-harmonic outliers against the median of the whole voiced run (edges of runs)
  for (let i = 0; i < frames; ) {
    if (!voiced[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < frames && voiced[j]) j++;
    if (j - i >= 5) {
      const run = Array.from(f0.subarray(i, j)).sort((p, q) => p - q);
      const m = run[run.length >> 1];
      for (let k = i; k < j; k++) if (Math.abs(Math.log2(f0[k] / m)) > 0.7) repair(k, m);
    }
    i = j;
  }
  // 3. 5-frame median filter inside voiced runs
  const src = Float32Array.from(f0);
  const win = [];
  for (let i = 0; i < frames; i++) {
    if (!voiced[i]) continue;
    win.length = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(frames - 1, i + 2); k++) if (voiced[k]) win.push(src[k]);
    win.sort((p, q) => p - q);
    f0[i] = win[win.length >> 1];
  }
  // 4. drop short voiced islands
  const minFrames = Math.max(1, Math.round(o.minVoicedMs / o.hopMs));
  for (let i = 0; i < frames; ) {
    if (!voiced[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < frames && voiced[j]) j++;
    if (j - i < minFrames) for (let k = i; k < j; k++) voiced[k] = 0;
    i = j;
  }
  for (let i = 0; i < frames; i++) if (!voiced[i]) f0[i] = 0;
}

/** Median F0 (Hz) of the voiced frames of x (or of x[start, end) when given); 0 when nothing is voiced. */
export function estimateF0(x, sr, opts = {}) {
  const s = Math.max(0, opts.start ?? 0);
  const e = Math.min(x.length, opts.end ?? x.length);
  const t = yin(s || e < x.length ? x.subarray(s, e) : x, sr, opts);
  const v = [];
  for (let i = 0; i < t.frames; i++) if (t.voiced[i]) v.push(t.f0[i]);
  if (!v.length) return 0;
  v.sort((a, b) => a - b);
  return v[v.length >> 1];
}

// ---------------------------------------------------------------------------------------------------------
// Pitch marks

function biquadLowpassZeroPhase(buf, fc, sr) {
  const w0 = (2 * Math.PI * Math.min(fc, sr * 0.45)) / sr;
  const cs = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 - cs) / 2 / a0;
  const b1 = (1 - cs) / a0;
  const b2 = b0;
  const a1 = (-2 * cs) / a0;
  const a2 = (1 - alpha) / a0;
  const pass = (from, to, step) => {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = from; i !== to; i += step) {
      const x0 = buf[i];
      const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      buf[i] = y0;
    }
  };
  pass(0, buf.length, 1);
  pass(buf.length - 1, -1, -1);
  return buf;
}

/**
 * Place analysis pitch marks: one per glottal period in voiced runs (consistent phase, centred near the
 * period's energy peak), and every 5 ms in unvoiced regions.
 */
export function pitchMarks(x, sr, track) {
  const n = x.length;
  const H = Math.max(1, Math.round(sr * 0.005));
  const { hop, f0, voiced: vf, frames } = track;
  const marks = [];
  const periods = [];
  const voiced = [];
  let next = 0; // next free sample position for unvoiced marks

  const pushUnvoicedUntil = (limit) => {
    for (let p = next; p < limit; p += H) {
      marks.push(p);
      periods.push(H);
      voiced.push(0);
      next = p + H;
    }
  };

  for (let i = 0; i < frames; ) {
    if (!vf[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < frames && vf[j]) j++;
    // voiced run of frames [i, j)
    const s0 = Math.max(0, Math.round((i - 0.5) * hop));
    const s1 = Math.min(n, Math.round((j - 0.5) * hop));
    if (s1 - s0 < 8) {
      i = j;
      continue;
    }
    const f0At = (pos) => {
      const fr = Math.min(j - 1, Math.max(i, pos / hop));
      const k = Math.floor(fr);
      const k2 = Math.min(j - 1, k + 1);
      const fa = f0[k];
      const fb = f0[k2];
      return fa + (fb - fa) * (fr - k);
    };
    const runF0 = [];
    for (let k = i; k < j; k++) runF0.push(f0[k]);
    runF0.sort((a, b) => a - b);
    const medF0 = runF0[runF0.length >> 1];
    const margin = Math.round((2 * sr) / medF0);
    const b0 = Math.max(0, s0 - margin);
    const b1 = Math.min(n, s1 + margin);
    const lp = biquadLowpassZeroPhase(x.slice(b0, b1), Math.max(80, Math.min(1500, 1.5 * medF0)), sr);
    const at = (pos) => lp[pos - b0];
    const T = (pos) => sr / Math.max(20, f0At(pos));

    // seed: strongest peak of the low-passed signal (steady part of the run), then walk both ways
    let seed = s0;
    let best = -Infinity;
    for (let p = s0; p < s1; p++) {
      if (at(p) > best) {
        best = at(p);
        seed = p;
      }
    }
    const run = [seed];
    // forward
    for (let m = seed; ; ) {
      const t = T(m);
      const lo = Math.round(m + 0.7 * t);
      const hi = Math.round(m + 1.3 * t);
      if (lo >= s1) break;
      let bp = -1;
      let bv = -Infinity;
      for (let p = lo; p <= Math.min(hi, b1 - 1); p++) {
        if (at(p) > bv) {
          bv = at(p);
          bp = p;
        }
      }
      if (bp < 0 || bp >= s1) break;
      run.push(bp);
      m = bp;
    }
    // backward
    const back = [];
    for (let m = seed; ; ) {
      const t = T(m);
      const hi = Math.round(m - 0.7 * t);
      const lo = Math.round(m - 1.3 * t);
      if (hi < s0) break;
      let bp = -1;
      let bv = -Infinity;
      for (let p = Math.max(lo, b0); p <= hi; p++) {
        if (at(p) > bv) {
          bv = at(p);
          bp = p;
        }
      }
      if (bp < s0) break;
      back.push(bp);
      m = bp;
    }
    back.reverse();
    let all = back.concat(run);
    // prune edge marks that sit in (near) silence: filter pre-ringing before onsets / after offsets
    if (all.length > 4) {
      const en = all.map((m) => {
        const h = Math.round(T(m) / 2);
        let e = 0;
        for (let p = Math.max(0, m - h); p < Math.min(n, m + h); p++) e += x[p] * x[p];
        return e;
      });
      const sorted = en.slice().sort((a, b) => a - b);
      const floor = 0.05 * sorted[sorted.length >> 1];
      let a = 0;
      let b = all.length;
      while (a < b - 1 && en[a] < floor) a++;
      while (b - 1 > a && en[b - 1] < floor) b--;
      all = all.slice(a, b);
    }
    // shift the whole run so marks sit near the energy peak of each period (consistent phase is kept)
    const offs = [];
    for (const m of all) {
      const t = T(m);
      const lo = Math.max(0, Math.round(m - t / 2));
      const hi = Math.min(n - 1, Math.round(m + t / 2));
      let bp = m;
      let bv = -1;
      for (let p = lo; p <= hi; p++) {
        const a = x[p] < 0 ? -x[p] : x[p];
        if (a > bv) {
          bv = a;
          bp = p;
        }
      }
      offs.push(bp - m);
    }
    offs.sort((a, b) => a - b);
    const shift = offs.length ? offs[offs.length >> 1] : 0;
    const first = all.length ? all[0] + shift : s0;
    pushUnvoicedUntil(first - Math.round(H / 2));
    let last = -1;
    for (const m0 of all) {
      const m = m0 + shift;
      if (m < 0 || m > n - 1 || m <= last) continue;
      marks.push(m);
      periods.push(T(m));
      voiced.push(1);
      last = m;
    }
    if (last >= 0) next = Math.max(next, Math.round(last + T(last)));
    i = j;
  }
  pushUnvoicedUntil(n);
  if (!marks.length) {
    marks.push(0);
    periods.push(H);
    voiced.push(0);
  }
  return { marks: Int32Array.from(marks), periods: Float32Array.from(periods), voiced: Uint8Array.from(voiced) };
}

// ---------------------------------------------------------------------------------------------------------
// Combined analysis + cache

/**
 * Full analysis needed by the PSOLA resampler. opts.range = [from, to) samples analyses only that region (see the
 * file header; the result then carries `range`, and its avgF0 is the region's). opts.peak / opts.dc: the file's
 * peak and mean when already known (getAnalysis computes them once per file for its region analyses).
 */
export function analyzeSample(x, sr, opts = {}) {
  const track = yin(x, sr, opts);
  const pm = pitchMarks(x, sr, track);
  let logSum = 0;
  let cnt = 0;
  for (let i = 0; i < track.frames; i++) {
    if (track.voiced[i] && track.f0[i] > 0) {
      logSum += Math.log(track.f0[i]);
      cnt++;
    }
  }
  const dc = Number.isFinite(opts.dc) ? opts.dc : meanOf(x);
  return {
    version: ANALYSIS_VERSION,
    sr,
    length: x.length,
    dc, // mean of the file (removed from every grain)
    hop: track.hop,
    f0: track.f0,
    voicedFrames: track.voiced,
    marks: pm.marks,
    periods: pm.periods,
    voiced: pm.voiced,
    avgF0: cnt ? Math.exp(logSum / cnt) : 0,
    // analysed sample range of a region analysis (null = the whole file)
    range: Array.isArray(opts.range) ? [track.analysed[0] * track.hop, Math.min(x.length, track.analysed[1] * track.hop)] : null,
  };
}

/**
 * Analysis of a sample treated as fully unvoiced (marks every 5 ms): the resampler then copies it at the mapped
 * position without pitch change. Fallback when the real analysis fails, so a sample is never dropped.
 */
export function flatAnalysis(sample) {
  const x = sample?.data || new Float32Array(0);
  const sr = sample?.sampleRate || 44100;
  const hop = Math.max(1, Math.round(sr * 0.005));
  const frames = Math.max(1, Math.ceil(x.length / hop));
  const marks = new Int32Array(frames);
  for (let i = 0; i < frames; i++) marks[i] = i * hop;
  let dc = 0;
  for (let i = 0; i < x.length; i++) dc += x[i];
  return {
    version: ANALYSIS_VERSION,
    sr,
    length: x.length,
    dc: x.length ? dc / x.length : 0,
    hop,
    f0: new Float32Array(frames),
    voicedFrames: new Uint8Array(frames),
    marks,
    periods: new Float32Array(frames).fill(hop),
    voiced: new Uint8Array(frames),
    avgF0: 0,
    flat: true,
  };
}

/** Geometric-mean F0 of the voiced frames inside [s0, s1) (samples); falls back to the file average. */
export function averageF0(an, s0, s1) {
  const f0 = an.f0;
  const a = Math.max(0, Math.floor(s0 / an.hop));
  const b = Math.min(f0.length, Math.ceil(s1 / an.hop));
  let logSum = 0;
  let cnt = 0;
  for (let i = a; i < b; i++) {
    if (an.voicedFrames[i] && f0[i] > 0) {
      logSum += Math.log(f0[i]);
      cnt++;
    }
  }
  return cnt ? Math.exp(logSum / cnt) : an.avgF0;
}

/** Files shorter than this are always analysed whole (seconds). */
const REGION_MIN_FILE_S = 1.5;
/** A region is analysed alone only when it (with its margins) is at most this share of the file. */
const REGION_MAX_SHARE = 0.5;
/** Margin on both sides of a requested region (ms): post-processing near the analysed edges (median windows, short
 *  islands dropped) and a voiced run starting just after the samples the resampler reads (whose first mark may sit
 *  half a period early) stay away from what is read; yin() then widens the region to the gaps around its runs. */
const REGION_MARGIN_MS = 50;
/** Region edges snap outwards to this grid (ms), so nearby requests share one analysis. */
const REGION_GRID_MS = 50;
/** Region analyses kept per file (least recently used dropped first). */
const REGIONS_PER_FILE = 24;

/**
 * The sample range getAnalysis(sample, key, range) analyses for a requested [from, to) range of an n-sample file:
 * the range widened by REGION_MARGIN_MS and snapped to REGION_GRID_MS, or null (= the whole file) for no range, a
 * short file or a region that is a large part of the file. A pure function of its arguments.
 */
export function analysisRange(n, sr, range) {
  if (!Array.isArray(range) || !(n > 0) || !(sr > 0)) return null;
  const a0 = Number(range[0]);
  const b0 = Number(range[1]);
  if (!Number.isFinite(a0) || !Number.isFinite(b0) || n < REGION_MIN_FILE_S * sr) return null;
  const grid = Math.max(1, Math.round((REGION_GRID_MS * sr) / 1000));
  const margin = (REGION_MARGIN_MS * sr) / 1000;
  const a = Math.max(0, Math.floor((Math.min(a0, b0) - margin) / grid) * grid);
  const b = Math.min(n, Math.ceil((Math.max(a0, b0) + margin) / grid) * grid);
  if (b <= a || b - a > REGION_MAX_SHARE * n) return null;
  return [a, b];
}

const byData = new WeakMap(); // sample data -> cache entry
const byKey = new Map(); // `${key}|${length}|${rate}` -> cache entry (LRU)
const KEY_LIMIT = 192;

/**
 * Cached analysis for a decoded sample { sampleRate, data }. `key` (e.g. `${bankId}|${file}`) lets the cache
 * survive the sample being re-decoded into a new array; the WeakMap covers the common same-object case.
 * `range` = [from, to) source samples the caller reads: a long file is then analysed only around them
 * (analysisRange); the analysis returned for a request never depends on earlier requests.
 */
export function getAnalysis(sample, key = null, range = null) {
  const data = sample.data;
  const k = key ? `${key}|${data.length}|${sample.sampleRate}` : null;
  let entry = byData.get(data);
  if (!entry || entry.length !== data.length) {
    entry = k ? byKey.get(k) : null;
    if (!entry) entry = { length: data.length, full: null, regions: new Map(), peak: null, dc: null };
    byData.set(data, entry);
  }
  if (k) {
    byKey.delete(k);
    byKey.set(k, entry); // LRU touch
    while (byKey.size > KEY_LIMIT) byKey.delete(byKey.keys().next().value);
  }
  const r = analysisRange(data.length, sample.sampleRate, range);
  if (!r) {
    if (!entry.full) entry.full = analyzeSample(data, sample.sampleRate);
    return entry.full;
  }
  const rk = `${r[0]}:${r[1]}`;
  let an = entry.regions.get(rk);
  if (an) {
    entry.regions.delete(rk);
  } else {
    if (entry.peak == null) {
      entry.peak = peakOf(data);
      entry.dc = meanOf(data);
    }
    an = analyzeSample(data, sample.sampleRate, { range: r, peak: entry.peak, dc: entry.dc });
    if (entry.regions.size >= REGIONS_PER_FILE) entry.regions.delete(entry.regions.keys().next().value);
  }
  entry.regions.set(rk, an);
  return an;
}

/** Drop cached analyses whose key starts with prefix (e.g. a bank id), or all of them. */
export function clearAnalysisCache(prefix = null) {
  if (!prefix) {
    byKey.clear();
    return;
  }
  for (const k of [...byKey.keys()]) if (k.startsWith(prefix)) byKey.delete(k);
}
