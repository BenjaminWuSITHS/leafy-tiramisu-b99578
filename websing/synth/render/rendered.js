// (1.1.10) websing: copied from Cantora src/synth/render/rendered.js
// Rendered curves: what an engine that sings its own pitch (DiffSinger with a pitch model) actually produced for a
// phrase — the predicted pitch and variance curves — so the editor can show and bake what is heard (OpenUtau
// Ctrl+R "Load rendered pitch", "Show real curves"; Synthesizer V getComputedPitchForGroup). Pure functions, no
// DOM; used by the render worker (packRenderedCurves: pick the curves out of a backend result) and by the
// RenderManager (toEditorCurves: model frames -> the phrase's editor frame grid).
//
// Worker payload (the 'done' message's `curves`, model frames, frame headFrames = phrase ms 0):
//   { frameMs, headFrames, pitchSource: 'ai' | 'editor' | null, pitch?: Float32Array (MIDI),
//     energy?, breathiness?, voicing?: Float32Array (dB), tension?: Float32Array (model tension units) }
// Editor curves (per phrase, editor frames: frame i = phrase ms i * frameMs):
//   { nFrames, frameMs, pitchSource, cents: Float32Array | null (absolute MIDI cents, NaN where none),
//     ene?, bre?, voic?, tenc?: Float32Array (the variance curves above, same units) }

/** Variance names of the worker payload -> editor curve ids. */
export const RENDERED_CURVE_IDS = Object.freeze({ energy: 'ene', breathiness: 'bre', voicing: 'voic', tension: 'tenc' });
/** Units of the editor curves returned by RenderManager.getRealCurves(). */
export const RENDERED_CURVE_UNITS = Object.freeze({ ene: 'dB', bre: 'dB', voic: 'dB', tenc: 'tension' });

const PAYLOAD_FIELDS = ['pitch', ...Object.keys(RENDERED_CURVE_IDS)];
const EDITOR_FIELDS = ['cents', ...Object.values(RENDERED_CURVE_IDS)];

/** A fresh Float32Array copy of a numeric array-like (its own buffer, safe to transfer), or null. */
function copyF32(a) {
  if (!a || typeof a.length !== 'number' || !a.length) return null;
  if (a instanceof Float32Array) return a.slice();
  if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const v = Number(a[i]);
      out[i] = Number.isFinite(v) ? v : NaN;
    }
    return out;
  }
  return null;
}

/**
 * The rendered curves of one backend result, as the worker payload above (copies, never views into engine-owned
 * memory), or null when there are none. Taken from out.curves (a backend that returns { samples, curves }), else
 * from stats.curves (the backend's last-render stats, e.g. DiffSinger lastRenderStats() with ctx.collectCurves);
 * stats from another render (other duration or bank than req) are ignored. The mel spectrogram is dropped.
 */
export function packRenderedCurves(out, stats = null, req = null) {
  let src = out && typeof out === 'object' && !ArrayBuffer.isView(out) && out.curves && typeof out.curves === 'object' ? out.curves : null;
  let source = src ? (src.pitchSource ?? src.source ?? null) : null;
  if (!src && stats && typeof stats === 'object' && stats.curves && typeof stats.curves === 'object') {
    const sameDuration = !Number.isFinite(Number(stats.durationMs)) || !req || !Number.isFinite(Number(req.durationMs))
      || Math.abs(Number(stats.durationMs) - Number(req.durationMs)) < 1e-6;
    const sameBank = stats.bank == null || !req?.bank || req.bank.id == null || String(stats.bank) === String(req.bank.id);
    if (!sameDuration || !sameBank) return null;
    src = stats.curves;
    source = src.pitchSource ?? src.source ?? (typeof stats.pitch === 'string' ? stats.pitch : null);
  }
  if (!src) return null;
  const frameMs = Number(src.frameMs);
  if (!(frameMs > 0)) return null;
  const headFrames = Math.max(0, Number(src.headFrames) || 0);
  const res = { frameMs, headFrames, pitchSource: typeof source === 'string' ? source : null };
  let any = false;
  for (const k of PAYLOAD_FIELDS) {
    const a = copyF32(src[k]);
    if (!a) continue;
    res[k] = a;
    any = true;
  }
  return any ? res : null;
}

/** Buffers of a packRenderedCurves() payload (for a postMessage transfer list). */
export function renderedCurveBuffers(c) {
  if (!c || typeof c !== 'object') return [];
  const out = [];
  for (const k of PAYLOAD_FIELDS) if (c[k] instanceof Float32Array && c[k].buffer.byteLength) out.push(c[k].buffer);
  return out;
}

/** Linear interpolation of model frames at fractional frame x (clamped to the ends; NaN-safe: nearest finite). */
function sampleAt(arr, x) {
  const n = arr.length;
  if (!n) return NaN;
  if (x <= 0) return arr[0];
  if (x >= n - 1) return arr[n - 1];
  const k = Math.floor(x);
  const t = x - k;
  const a = arr[k];
  const b = arr[k + 1];
  if (a === a && b === b) return a + (b - a) * t;
  return t < 0.5 ? (a === a ? a : b) : (b === b ? b : a);
}

/**
 * A worker payload (model frames) on a phrase's editor frame grid: editor frame i (phrase ms i * editorFrameMs) is
 * model frame headFrames + i * editorFrameMs / frameMs. pitch (MIDI) becomes absolute MIDI cents (x100); the
 * variances keep their units under the editor ids (RENDERED_CURVE_IDS). null when the payload is unusable.
 */
export function toEditorCurves(c, nFrames, editorFrameMs) {
  const n = Math.max(0, Math.floor(Number(nFrames) || 0));
  const ef = Number(editorFrameMs) > 0 ? Number(editorFrameMs) : 5;
  if (!c || typeof c !== 'object' || !n || !(Number(c.frameMs) > 0)) return null;
  const head = Math.max(0, Number(c.headFrames) || 0);
  const step = ef / Number(c.frameMs);
  const resample = (src, scale) => {
    if (!src || !src.length) return null;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = sampleAt(src, head + i * step);
      out[i] = Number.isFinite(v) ? v * scale : NaN;
    }
    return out;
  };
  const res = { nFrames: n, frameMs: ef, pitchSource: typeof c.pitchSource === 'string' ? c.pitchSource : null, cents: resample(c.pitch, 100) };
  let any = !!res.cents;
  for (const [name, id] of Object.entries(RENDERED_CURVE_IDS)) {
    const a = resample(c[name], 1);
    if (!a) continue;
    res[id] = a;
    any = true;
  }
  return any ? res : null;
}

/**
 * Editor curves read back from storage (IndexedDB) for a phrase of nFrames frames: a sanitized copy, or null
 * when the record does not fit the phrase.
 */
export function validEditorCurves(x, nFrames, frameMs) {
  if (!x || typeof x !== 'object') return null;
  const n = Math.floor(Number(nFrames) || 0);
  if (!n || Number(x.nFrames) !== n) return null;
  if (Number.isFinite(Number(frameMs)) && Math.abs(Number(x.frameMs) - Number(frameMs)) > 1e-9) return null;
  const res = { nFrames: n, frameMs: Number(x.frameMs), pitchSource: typeof x.pitchSource === 'string' ? x.pitchSource : null, cents: null };
  let any = false;
  for (const k of EDITOR_FIELDS) {
    const a = x[k];
    if (!(a instanceof Float32Array) || a.length !== n) continue;
    res[k] = a;
    any = true;
  }
  return any ? res : null;
}

/** Bytes held by editor curves (for cache accounting). */
export function editorCurveBytes(x) {
  if (!x || typeof x !== 'object') return 0;
  let b = 0;
  for (const k of EDITOR_FIELDS) if (x[k] instanceof Float32Array) b += x[k].byteLength;
  return b;
}

/** True when the rendered pitch of these editor curves is the engine's own (not the editor pitch sent to it). */
export function hasEnginePitch(x) {
  return !!(x && x.cents instanceof Float32Array && x.pitchSource !== 'editor');
}
