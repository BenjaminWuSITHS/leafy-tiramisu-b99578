// (1.1.10) websing: copied from Cantora src/synth/utau/wavtool.js
// UTAU wavtool: envelopes + overlap-add of resampled segments into the phrase buffer, then phrase-level
// dynamics (dyn dB / vol % curves), DC blocking and a safety ceiling at about +12 dBFS (float headroom: peaks
// are the master limiter's job, like every engine). No DOM (render worker).
//
// Mixing follows OpenUtau's SharpWavtool: every segment is multiplied by its 5-point envelope and summed.
// The envelope ramps over the overlap form the cross-fade (linear by default, which keeps the amplitude of
// coherent material constant; 'equal-power' keeps the power of uncorrelated material constant).

/** UTAU default envelope (wavtool args p1 p2 p3 v1 v2 v3 v4) -> 5 points over a segment of lengthMs. */
export function defaultEnvelope(lengthMs, { fadeIn = 5, fadeOut = 35, vol = 100 } = {}) {
  const L = Math.max(1, lengthMs);
  const a = Math.min(Math.max(1, fadeIn), L / 2);
  const b = Math.min(Math.max(1, fadeOut), L - a);
  return [
    { x: 0, y: 0 },
    { x: a, y: vol },
    { x: a, y: vol },
    { x: L - b, y: vol },
    { x: L, y: 0 },
  ];
}

/**
 * UTAU/wavtool envelope arguments -> points (ms from the segment start), per wavtool-pl:
 * P1 = p1 (v1), P2 = P1 + p2 (v2), P3 = P2 + p5 (v5), P5 = L - p4 (v4), P4 = P5 - p3 (v3).
 * @param {{p: number[], v: number[]}} env p = [p1..p5], v = [v1..v5] (%)
 */
export function utauEnvelopeToPoints(env, lengthMs) {
  const p = env?.p || [];
  const v = env?.v || [];
  const P = (i, d) => (Number.isFinite(p[i]) ? p[i] : d);
  const V = (i, d) => (Number.isFinite(v[i]) ? v[i] : d);
  const L = Math.max(1, lengthMs);
  const p1 = Math.max(0, P(0, 0));
  const p2x = p1 + Math.max(0, P(1, 5));
  const p3x = p2x + Math.max(0, P(4, 0));
  const p5x = L - Math.max(0, P(3, 0));
  const p4x = p5x - Math.max(0, P(2, 35));
  const pts = [
    { x: 0, y: 0 },
    { x: p1, y: V(0, 0) },
    { x: p2x, y: V(1, 100) },
    { x: p3x, y: V(4, V(1, 100)) },
    { x: p4x, y: V(2, 100) },
    { x: p5x, y: V(3, 0) },
    { x: L, y: 0 },
  ];
  // keep x monotonic
  for (let i = 1; i < pts.length; i++) if (pts[i].x < pts[i - 1].x) pts[i].x = pts[i - 1].x;
  for (const q of pts) q.x = Math.min(L, q.x);
  return pts;
}

/**
 * Multiply buf[0, len) by a piecewise envelope. points: [{x (ms from buf start), y (%)}], sorted by x.
 * Outside [first.x, last.x] the gain is the end-point value. shape: 'linear' | 'equal-power'.
 */
export function applyEnvelope(buf, len, points, sr, shape = 'linear') {
  if (!points || !points.length) return buf;
  const toS = sr / 1000;
  const pts = points.map((p) => ({ s: p.x * toS, g: (Number(p.y) || 0) / 100 }));
  const eq = shape === 'equal-power';
  let k = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 0; i < len; i++) {
    let g;
    if (i <= first.s) g = first.g;
    else if (i >= last.s) g = last.g;
    else {
      while (k + 1 < pts.length - 1 && i >= pts[k + 1].s) k++;
      const a = pts[k];
      const b = pts[k + 1];
      if (b.s <= a.s) g = b.g;
      else {
        const u = (i - a.s) / (b.s - a.s);
        if (!eq || a.g === b.g) g = a.g + (b.g - a.g) * u;
        else if (b.g > a.g) g = a.g + (b.g - a.g) * Math.sin((u * Math.PI) / 2);
        else g = b.g + (a.g - b.g) * Math.cos((u * Math.PI) / 2);
      }
    }
    buf[i] *= g;
  }
  return buf;
}

/** out[offset + i] += buf[i] for the overlapping range. */
export function mixInto(out, buf, len, offset) {
  const o = Math.round(offset);
  const i0 = Math.max(0, -o);
  const i1 = Math.min(len, out.length - o);
  for (let i = i0; i < i1; i++) out[o + i] += buf[i];
  return out;
}

const frameAt = (arr, f, def) => {
  if (!arr || !arr.length) return def;
  if (f <= 0) return arr[0];
  const k = Math.floor(f);
  if (k >= arr.length - 1) return arr[arr.length - 1];
  return arr[k] + (arr[k + 1] - arr[k]) * (f - k);
};

/** dB -> linear; values at/below -48 dB (the dyn curve minimum) are silence. */
export const dbToGain = (db) => (db <= -47.99 ? 0 : Math.pow(10, db / 20));

/**
 * Apply per-frame gain curves: dyn (dB) and vol (%, 100 = unity). Linear interpolation between frames.
 * @param {Float32Array} out phrase buffer (t = 0 at frame 0)
 * @param {{dyn?: Float32Array, vol?: Float32Array}} curves
 */
export function applyGainCurves(out, curves, sr, frameMs = 5) {
  const dyn = curves?.dyn;
  const vol = curves?.vol;
  const hasDyn = dyn && dyn.length && dyn.some((d) => d !== 0);
  const hasVol = vol && vol.length && vol.some((v) => v !== 100);
  if (!hasDyn && !hasVol) return out;
  const perFrame = (frameMs * sr) / 1000;
  const frames = Math.ceil(out.length / perFrame) + 1;
  const gains = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let g = 1;
    if (hasDyn) g *= dbToGain(frameAt(dyn, f, 0));
    if (hasVol) g *= Math.max(0, frameAt(vol, f, 100)) / 100;
    gains[f] = g;
  }
  for (let i = 0; i < out.length; i++) {
    const f = i / perFrame;
    const k = Math.floor(f);
    const a = gains[k];
    const b = k + 1 < frames ? gains[k + 1] : a;
    out[i] *= a + (b - a) * (f - k);
  }
  return out;
}

/** One-pole DC blocker (~10 Hz). */
export function dcBlock(out, sr = 44100) {
  const R = 1 - (2 * Math.PI * 10) / sr;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    const y = x - x1 + R * y1;
    x1 = x;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/**
 * Soft limiter: transparent below `threshold`, tanh knee above, never exceeds `ceiling` (< 1). Not used on phrases
 * any more (see safetyCeiling); kept for callers that want a hard-bounded buffer.
 */
export function softLimit(out, threshold = 0.89, ceiling = 0.98) {
  const t = Math.min(threshold, ceiling - 0.01);
  const r = ceiling - t;
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    const a = x < 0 ? -x : x;
    if (a > t) out[i] = (x < 0 ? -1 : 1) * (t + r * Math.tanh((a - t) / r));
    else if (x !== x) out[i] = 0; // NaN guard
  }
  return out;
}

/**
 * Shared engine output contract (docs/ARCHITECTURE.md "Output level", same as the DiffSinger vocoder's safety stage): phrases are Float32 and may go
 * above full scale; peak control is the master limiter's job (src/audio/limiter.js), so a hot Loudness / volume
 * reaches the track fader unflattened. Only NaN / Infinity are removed, and a soft ceiling that leaves everything
 * below SAFE_KNEE (+6 dBFS) untouched approaches (never reaches) SAFE_CEILING (about +12 dBFS) to bound runaway
 * gain stacks.
 */
const SAFE_KNEE = 2.0;
const SAFE_ROOM = 1.98;
/** Upper bound of UTAU phrase samples (|x| < SAFE_CEILING, about +12 dBFS). */
export const SAFE_CEILING = SAFE_KNEE + SAFE_ROOM;
export function safetyCeiling(out, knee = SAFE_KNEE, room = SAFE_ROOM) {
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (v >= -knee && v <= knee) continue;
    if (!Number.isFinite(v)) {
      out[i] = 0;
      continue;
    }
    const a = v < 0 ? -v : v;
    const y = knee + room * Math.tanh((a - knee) / room);
    out[i] = v < 0 ? -y : y;
  }
  return out;
}

/**
 * Overlap-add rendered segments into a phrase buffer.
 * @param {Float32Array} out phrase buffer
 * @param {{ samples: Float32Array, length?: number, offset: number (samples), envelope?: {x,y}[],
 *           utauEnvelope?: {p,v}, shape?: string }[]} items
 */
export function concatenate(out, items, sr = 44100) {
  for (const it of items) {
    const len = it.length ?? it.samples.length;
    if (it.utauEnvelope) applyEnvelope(it.samples, len, utauEnvelopeToPoints(it.utauEnvelope, (len / sr) * 1000), sr, it.shape);
    else if (it.envelope) applyEnvelope(it.samples, len, it.envelope, sr, it.shape);
    mixInto(out, it.samples, len, it.offset);
  }
  return out;
}

/** Final phrase processing: gain curves, DC block, safety ceiling (float headroom, no per-phrase limiting). */
export function finishPhrase(out, curves, sr = 44100, frameMs = 5) {
  applyGainCurves(out, curves, sr, frameMs);
  // a NaN must not poison the DC blocker's state
  for (let i = 0; i < out.length; i++) if (out[i] - out[i] !== 0) out[i] = 0;
  dcBlock(out, sr);
  safetyCeiling(out);
  return out;
}
