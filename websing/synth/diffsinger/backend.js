// (1.1.10) websing: copied from Cantora src/synth/diffsinger/backend.js (adapted: the missing-vocoder message speaks of
// the voice's pack, not of Cantora's folders)
// DiffSinger engine backend (render worker; no DOM). Runs OpenUtau's DiffSinger pipeline per phrase with the
// vendored onnxruntime-web:
//
//   segments (ms) --frames.js--> phones in model frames (+8 SP pad frames at head and tail)
//   pitch:    voice.dsPitch !== 'editor' and a dspitch model -> linguistic + pitch.onnx -> MIDI per frame,
//             + pitd curve (cents) + explicit note vibrato;  otherwise the editor's f0 (req.f0). The note MIDI
//             the model sees includes the track's Key Shift / Pitch Shift (voice.transposeSemitones /
//             transposeCents, the editor f0 has them too) and a note's own detune (cents, when the PlanNote has it)
//   variance: dsvariance model -> energy / breathiness / voicing / tension (those the acoustic model takes),
//             + curve offsets (bre, voic, tenc, dyn, ene);  defaults when the bank has no variance model
//   acoustic: acoustic.onnx -> mel, chunked at silences so that one model run is expected to take at most
//             RUN_TARGET_MS (measured per model and device; 30 s chunks at most, 3 s at least): a WASM run blocks
//             the worker, and cancellation is only checked between runs; velocity from note vel x velc curve
//   vocoder:  mel (+ ln/log10 base conversion) + f0 -> waveform (chunked at quiet frames for long phrases, sized
//             the same way; leading / trailing silence is not vocoded, see vocoder.activeRange)
//   post:     resample to req.sampleRate, dyn (dB) / vol (%) / note volume gain, the bank's level calibration
//             (LEVEL_TARGET_DB, shared engine output level), DC blocker + safety ceiling (float headroom), exact length
//
// Curves (req.curves, editor frames) beyond the built-in ones: OpenUtau's DiffSinger expressions velc (velocity
// 0..200), ene (energy -100..100), pexp (pitch expressiveness 0..100) and voice-colour curves cl01, cl02 … (speaker
// weights 0..100), plus 'mode:<speaker id>' vocal-mode lanes (speaker weights). See frontend.supports.
//
// Devices: when this thread has WebGPU (navigator.gpu) and ORT's WebGPU bundle passes its self test, every model
// runs on the WebGPU EP (ORT assigns unsupported nodes such as Loop / If / RandomNormal to its WASM EP), in one
// ORT instance (the WebGPU build); ort.js places float64 models elsewhere (vocoders: the JSEP bundle on the GPU;
// other models: the plain WASM bundle). With dsDevice 'auto' the acoustic model is kept on WebGPU once a warm
// run is faster than real time (GPU_FAST_RTF), otherwise it is timed on both devices over its first phrases
// and kept on the faster one (DEVICE_TRIALS); the vocoder and the predictors stay on WebGPU (measured 2-14x faster
// than 4 WASM threads). 'webgpu' forces the GPU, 'wasm' (or dsGpu false) keeps everything on WASM;
// voice.dsPredictors 'wasm' keeps only pitch / variance on WASM. A GPU session that fails to load, fails to run
// or returns implausible output (non-finite mel, pitch / variance out of range, audio far below its mel level)
// is replaced by its WASM session for the rest of the worker's life; a missing / broken WebGPU bundle means
// WASM only.
//
// Reuse: sessions are cached per URL for the worker's lifetime (ort.js; this module keeps at most
// MAX_RESIDENT_BANKS banks loaded); linguistic encoders that a bank ships twice with identical bytes share one
// session (dedupe by content hash); and model outputs are memoised by (session, inputs, seed) in a 64 MB LRU,
// so a re-render whose inputs only partly changed (dyn / vol edits, the shared linguistic encoder, a phrase
// evicted from the main thread's cache) only re-runs the stages whose inputs changed. Because the diffusion
// models sample noise, the memo also makes re-renders of the same phrase and seed identical (OpenUtau-like
// caching); a different req.seed / voice.seed gives a new take.
//
//   backend.render(req, ctx) -> Promise<Float32Array>   (req per docs/ARCHITECTURE.md; ctx = { isCancelled,
//                                                       progress, signal, collectCurves? })
//   renderDiffSinger(req, ctx, deps)                    same with injectable deps (tests / Node)
//   backend.release()                                   free every loaded model
//   lastRenderStats()                                   timings, sources, warnings, peak/rms of the last render
//                                                       (+ predicted pitch / variances / mel with collectCurves)
//
// VoiceSettings read here: dsPitch 'ai' (default) | 'editor'; dsQuality 'draft' | 'normal' | 'high' (sampling
// steps, see QUALITY; unset = the app preferences, else 'normal'); optional dsSteps / dsPitchSteps /
// dsVarianceSteps (numbers), dsDepth (0..1, shallow-diffusion depth, capped by max_depth), dsDevice 'auto'
// (default) | 'webgpu' | 'wasm', dsGpu (legacy boolean: false = 'wasm'), dsPredictors 'wasm'; dsCache false (no
// output memo); dsTrim false (vocode the silent edges too); dsLevel false (no level calibration); expression
// (% -> pitch model expr); modes (speaker / vocal-mode weights); seed (with req.seed: the take).
// App settings (req.settings, SETTINGS_KEYS): dsStepsAcoustic / dsStepsVariance / dsStepsPitch (OpenUtau
// Preferences > DiffSinger > Render Steps), dsDepth (Render Depth), dsNormalize false (no level calibration),
// dsLocalVarianceUpdate false (the variance model ignores the drawn pitch deviation / vibrato).
//
// Banks idle for IDLE_RELEASE_MS are released. Pitch / variance failures fall back (editor pitch, default
// variances) with a console warning and lastStats.degraded; acoustic / vocoder failures throw a helpful Error.
// A transient download failure (dsfs.isTransientError: network error, HTTP 5xx) of any model or embedding fails
// the render instead (the phrase shows an error with Retry rather than a degraded take that would be cached).
// req.fresh (re-render on request, "Clear cache of phrase"): model outputs memoised before this render are not
// reused (a new take), the new outputs replace them.
// ctx.progress(value, stage): stage 'loading' | 'pitch' | 'variance' | 'acoustic' | 'vocoder' | 'post'.
import {
  buildPhonemeSequence, buildNoteSequence, editorToModel, fillUnvoiced, explicitVibrato, speakerWeights,
  mixSpeakerEmbeds, modelFrameMs, midiToHz, hzToMidi, sliceSequence, cutScores, cfg, toNum, EDITOR_FRAME_MS,
} from './frames.js';
import { Residency, CancelledError, isCancelledError, hasInput, RunMemo, memoRunner } from './inference.js';
import { isTransientError, mapOwnEmbeds } from './dsfs.js';
import { predictPitch, predictVariances, applyVarianceOffsets, defaultVariances, VARIANCE_NAMES } from './variance.js';
import { runAcoustic, keyShiftCurve, velocityFrames } from './acoustic.js';
import {
  runVocoder, resolveMelBases, melBaseFactor, resample, gainCurve, applyGain, finishAudio, planChunks, stitchFrames, audioStats,
  melLevelDelta, MEL_LEVEL_SLOPE, MEL_LEVEL_OFFSET,
} from './vocoder.js';

/** Render-cache version (part of the main thread's phrase cache key): bump when the audio for the same input changes. */
export const VERSION = 'ds-4';
export const MAX_RESIDENT_BANKS = 2;
export const IDLE_RELEASE_MS = 10 * 60 * 1000;
/** Acoustic chunk limit (frames are counted at the model's frame rate). */
export const ACOUSTIC_MAX_MS = 30000;
/** Vocoder chunk limit: the vocoder's activations grow with T * hop, so it is chunked earlier. */
export const VOCODER_MAX_MS = 20000;
/**
 * Expected length of one model run the chunking aims for (ms): below the render pool's pinned-cancel grace
 * (15 s), so a cancelled render stops between runs and the worker (its loaded models, the output memo) survives.
 */
export const RUN_TARGET_MS = 8000;
/** Shortest chunk of audio (ms) a model run gets, however slow the model is (shorter chunks lose context). */
export const MIN_CHUNK_MS = 3000;
/** First-run chunk (ms) of a model known to be slow before it was timed (float64 on the CPU, very large files). */
export const HEAVY_CHUNK_MS = 6000;
/** A model file this large (bytes) is treated as slow until it has been timed. */
export const HEAVY_MODEL_BYTES = 250 * 1024 * 1024;
/** Chunk lengths (ms) the adaptive chunking picks from (few levels: stable chunk plans keep the memo useful). */
export const CHUNK_LEVELS_MS = Object.freeze([30000, 20000, 15000, 12000, 10000, 8000, 6000, 5000, 4000, 3000]);

/**
 * Sampling steps per quality (voice.dsQuality); OpenUtau's own default is 20 acoustic steps ('high').
 * Measured on Alemon v3.5 (reflow, shallow depth 0.6; 1.6 s phrase, Node, one WASM thread on a P-core):
 *   acoustic: ~0.36 s per step + 0.2 s. Mel detail (mean |frame-to-frame change|, an over-smoothing proxy)
 *             relative to 40 steps: 2 -> 64 %, 4 -> 68 %, 6 -> 76 %, 8 -> 82 %, 10 -> 83 %, 20 -> 96 %.
 *   pitch:    ~0.13 s per step; curves at 6+ steps are within the run-to-run spread of 40-step curves
 *             (mean abs difference 0.03-0.07 vs 0.11 semitones between two 40-step takes).
 *   variance: ~0.08 s per step; no measurable difference from 4 steps up (spread between takes dominates).
 *   draft  = fast previews: blurrier timbre (68 %), ~2.3x faster acoustic than normal.
 *   normal = 8 / 8 / 6: the detail of 10 acoustic steps for 20 % less time; pitch / variance at their plateau.
 *   high   = 20 acoustic steps (96 % detail, ~2.4x the acoustic time of normal), 20 for pitch / variance.
 * The vocoder (constant cost, ~1.9x real time per WASM thread for NSF-HiFiGAN) does not depend on quality.
 */
export const QUALITY = {
  draft: { acoustic: 4, variance: 4, pitch: 4 },
  normal: { acoustic: 8, variance: 6, pitch: 8 },
  high: { acoustic: 20, variance: 20, pitch: 20 },
};

/** Sampling steps a setting / voice value may ask for (OpenUtau's Preferences offer 2 ... 1000). */
export const STEP_RANGE = [1, 1000];

const finiteNum = (v) => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Sampling steps of a render: per stage, the track's own value (voice.dsSteps / dsVarianceSteps / dsPitchSteps),
 * else (unless the track picked a quality preset, voice.dsQuality) the app preference (req.settings
 * dsStepsAcoustic / dsStepsVariance / dsStepsPitch, OpenUtau Preferences > DiffSinger > Render Steps), else the
 * quality preset ('normal' by default). Values outside STEP_RANGE are clamped; 'auto' / empty = not set.
 */
export function renderSteps(voice = {}, settings = null) {
  const v = voice || {};
  const s = settings || {};
  const preset = QUALITY[v.dsQuality] ? v.dsQuality : null;
  const q = QUALITY[preset || 'normal'];
  const clampSteps = (n) => Math.max(STEP_RANGE[0], Math.min(STEP_RANGE[1], Math.round(n)));
  const pick = (own, key, def) => {
    const a = finiteNum(own);
    if (a >= 1) return clampSteps(a);
    if (!preset) {
      const b = finiteNum(s[key]);
      if (b >= 1) return clampSteps(b);
    }
    return def;
  };
  return {
    acoustic: pick(v.dsSteps, 'dsStepsAcoustic', q.acoustic),
    variance: pick(v.dsVarianceSteps, 'dsStepsVariance', q.variance),
    pitch: pick(v.dsPitchSteps, 'dsStepsPitch', q.pitch),
  };
}

/** Shallow-diffusion depth 0..1 (capped by the model's max_depth later): voice.dsDepth, else settings.dsDepth, else 1. */
export function renderDepth(voice = {}, settings = null) {
  const a = finiteNum(voice?.dsDepth);
  const b = finiteNum(settings?.dsDepth);
  const d = Number.isFinite(a) ? a : Number.isFinite(b) ? b : 1;
  return Math.max(0, Math.min(1, d));
}

/**
 * App settings the DiffSinger engine reads (req.settings; frontend.settingsKeys). dsLocalVarianceUpdate false
 * (OpenUtau "Local Variance Update for Pitch Edits" off): the variance model sees the AI pitch without the drawn
 * pitch deviation / vibrato, so pitch edits do not change breathiness / energy / tension (and do not re-run it).
 */
export const SETTINGS_KEYS = Object.freeze(['dsStepsAcoustic', 'dsStepsVariance', 'dsStepsPitch', 'dsDepth', 'dsNormalize', 'dsLocalVarianceUpdate']);

/** Copy of a curve scaled by k. */
function scaled(arr, k) {
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] * k;
  return out;
}

/**
 * Speaker automation curves on model frames for speakerWeights: { n, mode: [...], color: [...] } (one entry per
 * bank speaker, null = none), from req.curves 'mode:<speaker id>' (vocal-mode lanes) and OpenUtau's voice-colour
 * curves 'cl01', 'cl02' … (1-based speaker order). null when there are none.
 */
export function speakerCurves(speakers, curves, toModel) {
  const n = Array.isArray(speakers) ? speakers.length : 0;
  if (!n || !curves || typeof curves !== 'object') return null;
  const mode = new Array(n).fill(null);
  const color = new Array(n).fill(null);
  let any = false;
  for (let i = 0; i < n; i++) {
    const id = speakers[i]?.id;
    const m = id != null ? curves[`mode:${id}`] : null;
    if (m && m.length) {
      mode[i] = toModel(m, 0);
      any = true;
    }
    const c = curves[`cl${String(i + 1).padStart(2, '0')}`] || curves[`cl${i + 1}`];
    if (c && c.length) {
      color[i] = toModel(c, 0);
      any = true;
    }
  }
  return any ? { n, mode, color } : null;
}

/**
 * Sanity check of a pitch prediction (GPU outputs): few frames out of range, and within 7 semitones of the
 * editor pitch over the phrase (median).
 */
export function plausiblePitch(pred, editorMidi, seq) {
  if (!pred || !pred.length) return false;
  if ((pred.invalid || 0) > pred.length * 0.05) return false;
  const a = Math.max(0, seq?.headFrames || 0);
  const b = Math.min(pred.length, a + Math.max(1, seq?.phraseFrames || pred.length));
  const d = [];
  for (let i = a; i < b; i++) {
    const e = editorMidi[i];
    if (Number.isFinite(e) && Number.isFinite(pred[i])) d.push(Math.abs(pred[i] - e));
  }
  if (!d.length) return true;
  d.sort((x, y) => x - y);
  return d[d.length >> 1] < 7;
}

/**
 * Voice tuning in semitones (Synthesizer V Key Shift / Pitch Shift: voice.transposeSemitones -12..12 +
 * transposeCents -50..50 / 100), clamped like render/pitch.js voiceTuningCents (core VOICE_RANGES).
 */
export function voiceTuningSemis(voice) {
  const st = Number(voice?.transposeSemitones);
  const ct = Number(voice?.transposeCents);
  const s = Number.isFinite(st) ? Math.max(-12, Math.min(12, st)) : 0;
  const c = Number.isFinite(ct) ? Math.max(-50, Math.min(50, ct)) : 0;
  return s + c / 100;
}

// ------------------------------------------------------------------ adaptive chunk length

/** Measured run cost per model URL and device: { rate (ms per frame x step), runs, levelMs (chosen chunk) }. */
const runRates = new Map();

/** Key of a model's run-rate record. */
export function rateKey(url, gpu) {
  return `${url}|${gpu ? 'webgpu' : 'wasm'}`;
}

/**
 * Record one model run: `ms` for `units` = frames x steps (vocoder: frames). The rate is a running mean (the
 * first, cold run counts fully, later runs half), so a slow first run errs towards shorter chunks.
 */
export function noteRunRate(key, ms, units, levelMs = 0) {
  if (!(units > 0) || !(ms >= 0) || !key) return;
  const r = ms / units;
  const st = runRates.get(key);
  if (!st) runRates.set(key, { rate: r, runs: 1, levelMs: levelMs > 0 ? levelMs : 0 });
  else {
    st.rate = 0.5 * st.rate + 0.5 * r;
    st.runs++;
    if (levelMs > 0 && !st.levelMs) st.levelMs = levelMs;
  }
}

/** Measured rate (ms per frame x step) for a key, or NaN. */
export function runRateOf(key) {
  return runRates.get(key)?.rate ?? NaN;
}

/** Forget measured run rates (tests). */
export function clearRunRates() {
  runRates.clear();
}

/**
 * Chunk length (ms of audio) for one model run: the longest CHUNK_LEVELS_MS level (at most maxMs) whose expected
 * run time ((ms / frameMs) * steps * rate) fits RUN_TARGET_MS, at least MIN_CHUNK_MS. Without a measured rate:
 * maxMs, or HEAVY_CHUNK_MS for a model known to be slow. `prevMs` (the level chosen before) is kept while its
 * expected run time stays within 0.4-1.5x the target, so the chunk plan (and with it the output memo) is stable.
 */
export function chunkMsFor({ rate = NaN, steps = 1, frameMs = 11.61, heavy = false, maxMs = ACOUSTIC_MAX_MS, prevMs = 0 } = {}) {
  const top = Math.max(MIN_CHUNK_MS, maxMs);
  if (!(rate > 0)) return heavy ? Math.min(top, HEAVY_CHUNK_MS) : top;
  const perMs = (Math.max(1, steps) * rate) / Math.max(1e-6, frameMs);
  if (prevMs > 0 && prevMs <= top) {
    const expected = prevMs * perMs;
    if (expected <= RUN_TARGET_MS * 1.5 && (prevMs >= top || expected >= RUN_TARGET_MS * 0.4)) return prevMs;
  }
  const fit = RUN_TARGET_MS / perMs;
  if (fit >= top) return top;
  for (const L of CHUNK_LEVELS_MS) if (L <= top && L <= fit) return L;
  return MIN_CHUNK_MS;
}

/**
 * Whether a model is known to be slow before it has been timed: float64 on the CPU (ort.js modelInfo: ORT's WASM
 * kernels for double are far slower, e.g. NamineRitsu's acoustic model ~17x real time) or a file over
 * HEAVY_MODEL_BYTES.
 */
function heavyModel(D, url, gpu) {
  try {
    const info = typeof D.modelInfo === 'function' ? D.modelInfo(url) : null;
    if (!gpu && info?.double) return true;
    const list = typeof D.sessionList === 'function' ? D.sessionList() : null;
    const e = Array.isArray(list) ? list.find((x) => x && x.url === url) : null;
    return !!(e && e.bytes > HEAVY_MODEL_BYTES);
  } catch {
    return false;
  }
}

/** chunkMsFor for a model key, remembering the chosen level (see prevMs). */
function chunkMsForKey(key, o) {
  const st = runRates.get(key);
  const ms = chunkMsFor({ ...o, rate: st?.rate ?? NaN, prevMs: st?.levelMs || 0 });
  if (st) st.levelMs = ms;
  return ms;
}

/** Sanity check of variance predictions (GPU outputs): finite and within twice the trained ranges. */
export function plausibleVariances(pred) {
  for (const [name, arr] of Object.entries(pred || {})) {
    if (!arr) continue;
    const lim = name === 'tension' ? 40 : 200;
    let bad = 0;
    for (let i = 0; i < arr.length; i++) if (!(arr[i] >= -lim && arr[i] <= lim)) bad++;
    if (bad > arr.length * 0.02) return false;
  }
  return true;
}

/**
 * A GPU vocoder result whose loud frames sit this far below the level their mel implies is broken (see
 * vocoder.melLevelDelta; working vocoders measured within about ±8 dB).
 */
export const VOCODER_MIN_DELTA_DB = -24;

/** Output memo budget per render worker (bytes). */
export const MEMO_BYTES = 64 * 1024 * 1024;
/** Silent frames of context kept around the vocoded range (see vocoder.activeRange). */
export const VOCODER_TRIM_MARGIN = 12;

// ------------------------------------------------------------------ dependencies

let depsOverride = null;
let defaultDepsPromise = null;

/** Replace the ORT / file dependencies (tests, Node tools). Pass null to restore the defaults. */
export function setDiffSingerDeps(deps) {
  depsOverride = deps || null;
}

function loadDefaultDeps() {
  if (!defaultDepsPromise) {
    defaultDepsPromise = Promise.all([import('./ort.js'), import('./dsfs.js')]).then(([o, f]) => ({
      loadOrt: o.loadOrt,
      getSession: o.getSession,
      releaseSessions: o.releaseSessions,
      runSession: o.runSession,
      sessionOrt: o.sessionOrt,
      sessionDevice: o.sessionDevice,
      ortStatus: o.ortStatus,
      webGpuState: o.webGpuState,
      modelInfo: o.modelInfo,
      sessionList: o.sessionList,
      loadPhonemeTable: f.loadPhonemeTable,
      loadLanguages: f.loadLanguages,
      loadEmbed: f.loadEmbed,
      dsUrl: f.dsUrl,
    }));
    defaultDepsPromise.catch(() => {
      defaultDepsPromise = null;
    });
  }
  return defaultDepsPromise;
}

async function resolveDeps(deps) {
  if (deps) return deps;
  if (depsOverride) return depsOverride;
  try {
    return await loadDefaultDeps();
  } catch (err) {
    throw new Error(`The AI voice engine could not start (onnxruntime-web / DiffSinger runtime missing): ${err?.message || err}`);
  }
}

// ------------------------------------------------------------------ residency

let residencyRelease = null;
const residency = new Residency({
  maxBanks: MAX_RESIDENT_BANKS,
  idleMs: IDLE_RELEASE_MS,
  release: (url) => residencyRelease?.(url),
});

let lastStats = null;
/** Timings / diagnostics of the last render (for tests and the debug UI). */
export function lastRenderStats() {
  return lastStats;
}

/** Model outputs memoised by (session, inputs, seed); cleared by releaseAll(). */
const memo = new RunMemo({ maxBytes: MEMO_BYTES });
/** Model URLs whose WebGPU session failed (load, run or output check): WASM from then on. */
const gpuBroken = new Set();
/** Set once the WebGPU build failed to start in this thread (no adapter, missing runtime files...; not a slow start). */
let gpuUnavailable = null;
/** WebGPU / thread fallback messages already printed to the console (once per worker, not per phrase). */
const gpuNotes = new Set();

/**
 * 'auto' device choice per model URL, measured in this worker: the first DEVICE_TRIALS phrases run on WebGPU,
 * the next DEVICE_TRIALS on WASM, then the faster device (time per frame x step, first run of each device not
 * counted: shader compilation / warm-up) is kept and the other session released. Measured on an Intel Xe iGPU
 * (Chrome, ORT 1.30): the vocoder is ~3x faster on WebGPU than on 4 WASM threads, while a reflow acoustic model is
 * ~1.75x slower (its sampling Loop, If and RandomNormal nodes run on the CPU, with copies every step), so a fixed
 * rule would be wrong on some machines.
 */
export const DEVICE_TRIALS = 2;
const deviceStats = new Map();

/** 'webgpu' | 'wasm' | null (undecided) for a model URL. */
export function deviceDecision(url) {
  return deviceStats.get(url)?.decided || null;
}

/** Whether the next session / phrase for this model URL should use WebGPU (see DEVICE_TRIALS). */
export function wantsGpu(url, mode, gpuReady) {
  if (!gpuReady || mode === 'wasm' || gpuBroken.has(url)) return false;
  if (mode === 'webgpu') return true;
  const st = deviceStats.get(url);
  if (!st) return true;
  if (st.decided) return st.decided === 'webgpu';
  return st.webgpu.runs < DEVICE_TRIALS || st.wasm.runs >= DEVICE_TRIALS;
}

/**
 * A warm WebGPU run at most this fraction of the phrase length (real time) decides 'auto' for WebGPU without a
 * WASM trial: the trial costs a second copy of the model (100-330 MB, 10+ s to load) and slow runs, and a CPU
 * that beats a faster-than-real-time GPU is rare (measured on an Intel Xe iGPU: GPU 0.4-1.3x real time for the
 * acoustic models, WASM 2-6x).
 */
export const GPU_FAST_RTF = 1;

/**
 * A first (cold) WASM trial run this many times slower per frame x step than the best warm WebGPU run decides
 * 'auto' for WebGPU at once: a warm WASM run is not that much faster than a cold one, and every further trial
 * phrase renders on the slow device (measured: a second re-render of Qixuan in headless Chrome took 128 s on the
 * WASM trial after 11 s on the GPU).
 */
export const WASM_EARLY_LOSS = 1.5;

/**
 * Record one stage timing (`units` = frames x steps, or frames; `phraseMs` = the phrase's length, optional).
 * Returns the device that lost when this sample decided the comparison (its session can be released), else null.
 */
export function noteDeviceRun(url, gpu, ms, units, phraseMs = 0) {
  if (!(units > 0) || !(ms >= 0)) return null;
  let st = deviceStats.get(url);
  if (!st) {
    st = { decided: null, webgpu: { runs: 0, best: Infinity }, wasm: { runs: 0, best: Infinity } };
    deviceStats.set(url, st);
  }
  if (st.decided) return null;
  const d = st[gpu ? 'webgpu' : 'wasm'];
  d.runs++;
  if (d.runs > 1) d.best = Math.min(d.best, ms / units);
  if (gpu && d.runs > 1 && phraseMs > 0 && ms <= phraseMs * GPU_FAST_RTF && !st.wasm.runs) {
    st.decided = 'webgpu';
    return 'wasm';
  }
  if (!gpu && d.runs === 1 && Number.isFinite(st.webgpu.best) && ms / units > st.webgpu.best * WASM_EARLY_LOSS) {
    st.decided = 'webgpu';
    return 'wasm';
  }
  if (st.webgpu.runs >= DEVICE_TRIALS && st.wasm.runs >= DEVICE_TRIALS) {
    st.decided = st.webgpu.best <= st.wasm.best ? 'webgpu' : 'wasm';
    return st.decided === 'webgpu' ? 'wasm' : 'webgpu';
  }
  return null;
}

/** True when this thread exposes WebGPU. */
function threadHasGpu() {
  try {
    return typeof globalThis.navigator !== 'undefined' && !!globalThis.navigator?.gpu;
  } catch {
    return false;
  }
}

/** 'auto' | 'webgpu' | 'wasm' from voice.dsDevice / voice.dsGpu. */
export function deviceMode(voice) {
  const d = String(voice?.dsDevice ?? '').trim().toLowerCase();
  if (d === 'wasm' || d === 'cpu' || voice?.dsGpu === false) return 'wasm';
  if (d === 'webgpu' || d === 'gpu' || voice?.dsGpu === true) return 'webgpu';
  return 'auto';
}

/** True when every value is finite and |v| <= limit (sanity check of GPU outputs). */
export function saneOutput(arr, limit) {
  if (!arr || !arr.length) return false;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!(v >= -limit && v <= limit)) return false;
  }
  return true;
}

// ------------------------------------------------------------------ urls

const ABS_RE = /^[a-z][a-z0-9+.-]*:/i;

function encodePath(rel) {
  return String(rel ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => (s === '.' || s === '..' ? s : encodeURIComponent(s)))
    .join('/');
}

/** Absolute URL of a bank file: rel is relative to dir, dir relative to the bank root (dsfs.dsUrl rules). */
function fileUrl(deps, base, rel, dir = '') {
  if (!rel) return null;
  if (ABS_RE.test(String(rel))) return String(rel);
  if (typeof deps.dsUrl === 'function') return deps.dsUrl({ baseUrl: base }, rel, dir);
  const root = String(base).endsWith('/') ? String(base) : `${base}/`;
  const d = dir ? new URL(encodePath(String(dir).replace(/\/?$/, '/')), root).href : root;
  return new URL(encodePath(rel), d).href;
}

function fileName(url) {
  const s = String(url ?? '').split(/[?#]/)[0];
  try {
    return decodeURIComponent(s.slice(s.lastIndexOf('/') + 1));
  } catch {
    return s.slice(s.lastIndexOf('/') + 1);
  }
}

function missingVocoderMessage(bank) {
  const want = cfg(bank?.ds?.config, 'vocoder', '') || 'nsf_hifigan';
  // (1.1.10) websing: the vocoder comes with the voice's pack (__deps__/<package>/), from the desktop app's OpenUtau
  return `"${bank?.name || 'This voicebank'}" needs the vocoder "${want}", which is not in its voice pack. `
    + 'Open the project once in the desktop app with OpenUtau\'s package for it installed, so the voice is synced with it.';
}

// ------------------------------------------------------------------ model loading

/**
 * Bank-scoped loader: sessions (through deps.getSession, recorded in the residency LRU), phoneme / language
 * tables and speaker embeddings.
 */
/** An Error with `message` that keeps the download flags (transient / code / status) of `err`. */
function rewrap(message, err) {
  const e = new Error(message);
  if (err && typeof err === 'object') {
    e.cause = err;
    if (isTransientError(err)) e.transient = true;
    if (err.code) e.code = err.code;
    if (err.status) e.status = err.status;
  }
  return e;
}

function makeLoader(deps, bank, bankKey, progress, build = 'wasm', gpuFor = () => false, onDegraded = () => {}) {
  const ds = bank.ds;
  const base = ds.baseUrl;
  if (!base) throw new Error(`"${bank.name || bank.id}" has no location (ds.baseUrl).`);
  const session = async (url, label, p0 = null, p1 = null, extra = null) => {
    residency.touch(bankKey, url);
    const opts = {
      onProgress: p0 !== null ? (loaded, total) => total > 0 && progress(p0 + ((p1 - p0) * loaded) / total, 'loading') : undefined,
      build,
      ...(extra || {}),
    };
    try {
      try {
        return await deps.getSession(url, opts);
      } catch (err) {
        // out of memory: free every other bank's models and try once more
        if (!isCancelledError(err) && /memory|allocation|RangeError/i.test(String(err?.message || err)) && residency.banks.size > 1) {
          residency.maxBanks = 1;
          residency.evict(bankKey);
          residency.maxBanks = MAX_RESIDENT_BANKS;
          return await deps.getSession(url, opts);
        }
        throw err;
      }
    } catch (err) {
      if (isCancelledError(err)) throw err;
      const msg = String(err?.message || err);
      throw rewrap(msg.includes(fileName(url)) ? `${label}: ${msg}` : `${label} (${fileName(url)}) could not be loaded: ${msg}`, err);
    }
  };
  const table = async (url, label) => {
    if (!url) return new Map();
    try {
      return await deps.loadPhonemeTable(url);
    } catch (err) {
      throw rewrap(`${label}: the phoneme list ${fileName(url)} could not be read: ${err?.message || err}`, err);
    }
  };
  const langs = async (url) => {
    if (!url) return new Map();
    try {
      return await deps.loadLanguages(url);
    } catch (err) {
      if (isTransientError(err)) throw rewrap(`The languages file ${fileName(url)} could not be downloaded: ${err?.message || err}`, err);
      console.warn('[cantora] DiffSinger: languages file unreadable, using language 0', err);
      onDegraded(`languages file ${fileName(url)} unreadable`);
      return new Map();
    }
  };
  const acousticPart = () => {
    const a = ds.acoustic || {};
    return {
      url: a.urls?.onnx || fileUrl(deps, base, a.onnx, a.dir || ''),
      phonemes: a.urls?.phonemes || fileUrl(deps, base, a.phonemes || cfg(ds.config, 'phonemes', 'phonemes.txt'), a.dir || ''),
      languages: a.urls?.languages || (a.languages ? fileUrl(deps, base, a.languages, a.dir || '') : null),
      config: a.config || ds.config || {},
    };
  };
  /**
   * A session on the WebGPU EP when `gpu` (and it has not failed before), else on WASM. ort.js may place a
   * model the requested bundle cannot run (float64 ops) on the CPU: sessionDevice tells.
   */
  const deviceSession = async (url, label, p0, p1, gpu, extra = null) => {
    if (gpu && gpuFor(url)) {
      try {
        const s = await session(url, label, p0, p1, { webgpu: true, ...(extra || {}) });
        const dev = typeof deps.sessionDevice === 'function' ? deps.sessionDevice(s) : null;
        return { session: s, gpu: dev ? dev === 'webgpu' : true };
      } catch (err) {
        // a download failure is not a WebGPU failure
        if (isCancelledError(err) || isTransientError(err)) throw err;
        gpuBroken.add(url);
        console.warn(`[cantora] DiffSinger: ${label} could not use WebGPU, using WASM`, err);
      }
    }
    return { session: await session(url, label, p0, p1), gpu: false };
  };
  return {
    session,
    async acoustic(p0, p1, gpu = true) {
      const a = acousticPart();
      const [t, l] = await Promise.all([table(a.phonemes, 'Acoustic model'), langs(a.languages)]);
      const s = await deviceSession(a.url, 'The acoustic model', p0, p1, gpu);
      return { session: s.session, gpu: s.gpu, table: t, langs: l, config: a.config, url: a.url, label: 'The acoustic model' };
    },
    /**
     * Pitch / variance predictor (linguistic encoder + predictor). On the WebGPU EP when `gpu` (and neither
     * model failed there before); a GPU load failure falls back to WASM.
     */
    async predictor(kind, p0, p1, gpu = false) {
      const part = ds[kind];
      if (!part || !part.onnx) return null;
      const dir = part.dir || '';
      const label = kind === 'pitch' ? 'The pitch model' : 'The variance model';
      const ac = acousticPart();
      const u = part.urls || {};
      const phon = u.phonemes || (part.phonemes ? fileUrl(deps, base, part.phonemes, dir) : ac.phonemes);
      const lang = u.languages || (part.languages ? fileUrl(deps, base, part.languages, dir) : ac.languages);
      const [t, l] = await Promise.all([table(phon, label), langs(lang)]);
      const lingUrl = u.linguistic || (part.linguistic ? fileUrl(deps, base, part.linguistic, dir) : null);
      if (!lingUrl) throw new Error(`${label} has no linguistic encoder (dsconfig "linguistic").`);
      const predUrl = u.onnx || fileUrl(deps, base, part.onnx, dir);
      const mid = p0 !== null ? p0 + (p1 - p0) * 0.3 : null;
      const useGpu = !!gpu && gpuFor(predUrl) && gpuFor(lingUrl);
      const dev = useGpu ? { webgpu: true } : {};
      let linguistic;
      let predictor;
      try {
        // dedupe: banks often ship the same encoder file in dspitch/ and dsvariance/ (one session, and with the
        // output memo one encoder run per phrase)
        linguistic = await session(lingUrl, `${label}'s linguistic encoder`, p0, mid, { dedupe: true, ...dev });
        predictor = await session(predUrl, label, mid, p1, dev);
      } catch (err) {
        if (!useGpu || isCancelledError(err) || isTransientError(err)) throw err;
        gpuBroken.add(predUrl);
        gpuBroken.add(lingUrl);
        console.warn(`[cantora] DiffSinger: ${label} could not use WebGPU, using WASM`, err);
        return this.predictor(kind, p0, p1, false);
      }
      const onGpu = (s) => (typeof deps.sessionDevice === 'function' && deps.sessionDevice(s) ? deps.sessionDevice(s) === 'webgpu' : useGpu);
      return {
        linguistic, predictor, table: t, langs: l, config: part.config || {}, dir, url: predUrl, lingUrl, kind, label,
        gpu: useGpu && (onGpu(predictor) || onGpu(linguistic)),
      };
    },
    /** After a predictor failed (or gave implausible output) on WebGPU: mark both models broken, WASM sessions. */
    async predictorFallback(m, err) {
      gpuBroken.add(m.url);
      gpuBroken.add(m.lingUrl);
      console.warn(`[cantora] DiffSinger: ${m.label} failed on WebGPU, using WASM from now on`, err);
      return this.predictor(m.kind, null, null, false);
    },
    /**
     * The vocoder session: on the WebGPU EP when `gpu` (a plain conv net, the best WebGPU candidate), any
     * failure falls back to WASM. `altGpu`: a float64 vocoder (NSF sine generator) may use the JSEP bundle
     * when the main WebGPU bundle lacks float64 kernels (ort.js routing; its outputs are checked below).
     */
    async vocoder(p0, p1, gpu = true) {
      const v = ds.vocoder;
      if (!v || !v.onnx) throw new Error(missingVocoderMessage(bank));
      const url = v.url || fileUrl(deps, v.baseUrl || base, v.onnx, v.baseUrl ? '' : v.dir || '');
      const label = `The vocoder "${v.name || fileName(url)}"`;
      const s = await deviceSession(url, label, p0, p1, gpu, { altGpu: true });
      return { session: s.session, gpu: s.gpu, config: v.config || {}, name: v.name || '', url, label };
    },
    /** After a GPU session failed at run time: mark it broken and return the WASM session. */
    async cpuFallback(m, err) {
      gpuBroken.add(m.url);
      console.warn(`[cantora] DiffSinger: ${m.label} failed on WebGPU, using WASM from now on`, err);
      return { ...m, session: await session(m.url, m.label), gpu: false };
    },
    /**
     * Speaker embeddings for a model kind ('acoustic' | 'pitch' | 'variance'): Array<Float32Array|null>. A transient
     * download failure rejects (the render fails with a retryable error instead of mixing the wrong voice).
     */
    async embeds(kind) {
      const speakers = Array.isArray(ds.speakers) ? ds.speakers : [];
      return Promise.all(speakers.map(async (s) => {
        const rel = s?.embeds?.[kind];
        if (!rel && !s?.embedUrls?.[kind]) return null;
        const url = s?.embedUrls?.[kind] || fileUrl(deps, base, rel, '');
        try {
          return await deps.loadEmbed(url);
        } catch (err) {
          if (isCancelledError(err)) throw err;
          if (isTransientError(err)) throw rewrap(`The speaker embedding ${fileName(url)} could not be downloaded: ${err?.message || err}`, err);
          console.warn(`[cantora] DiffSinger: speaker embedding ${fileName(url)} unreadable`, err);
          onDegraded(`speaker embedding ${fileName(url)} unreadable`);
          return null;
        }
      }));
    },
    /**
     * The model's own speaker list (its dsconfig.yaml "speakers", relative to its folder) when the bank's
     * speakers have no embedding for it: [{ key, emb }] (key = file name without .emb, lower case).
     */
    async ownEmbeds(kind) {
      const part = kind === 'acoustic' ? { dir: ds.acoustic?.dir || '', config: ds.acoustic?.config || ds.config } : ds[kind];
      const list = part?.config ? cfg(part.config, 'speakers', null) : null;
      if (!Array.isArray(list) || !list.length) return [];
      const out = await Promise.all(list.map(async (raw) => {
        const r = String(raw ?? '').trim();
        if (!r) return null;
        const rel = /\.emb$/i.test(r) ? r : `${r}.emb`;
        const url = fileUrl(deps, base, rel, part.dir || '');
        try {
          return { key: r.slice(r.lastIndexOf('/') + 1).replace(/\.emb$/i, '').toLowerCase(), emb: await deps.loadEmbed(url) };
        } catch (err) {
          if (isCancelledError(err)) throw err;
          if (isTransientError(err)) throw rewrap(`The speaker embedding ${fileName(url)} could not be downloaded: ${err?.message || err}`, err);
          return null;
        }
      }));
      return out.filter(Boolean);
    },
  };
}

/** mapOwnEmbeds (dsfs.js; shared with the frontend's duration model) is re-exported for tests / callers. */
export { mapOwnEmbeds };

// ------------------------------------------------------------------ render

function checkCancel(ctx) {
  if (ctx?.isCancelled?.() || ctx?.signal?.aborted) throw new CancelledError();
}

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

/**
 * Speaker embedding per frame [T*H] for a model, or null when the model takes none.
 * @throws when the model needs one and the bank provides none
 */
async function frameSpeakerEmbed(loader, kind, sessionObj, bank, voice, seq, notes, spkCurves = null) {
  if (!hasInput(sessionObj, 'spk_embed')) return null;
  let speakers = Array.isArray(bank.ds.speakers) ? bank.ds.speakers : [];
  let embeds = speakers.length ? await loader.embeds(kind) : [];
  if (!embeds.some(Boolean)) {
    // fall back to the model's own speaker list (its dsconfig.yaml), mapped onto the bank's speakers
    const own = await loader.ownEmbeds(kind);
    embeds = mapOwnEmbeds(speakers, own);
    if (!speakers.length && embeds.length) speakers = [{ id: own[0].key, name: own[0].key }];
  }
  const avail = embeds.filter(Boolean);
  if (!avail.length) {
    throw new Error(`The ${kind} model of "${bank.name || bank.id}" needs speaker embeddings (.emb files listed under "speakers" in its dsconfig.yaml), but none could be loaded.`);
  }
  const H = avail[0].length;
  for (let k = 0; k < embeds.length; k++) {
    if (embeds[k] && embeds[k].length !== H) {
      console.warn(`[cantora] DiffSinger: speaker embedding ${k} has ${embeds[k].length} values, expected ${H}; ignored`);
      embeds[k] = null;
    }
  }
  const sw = speakerWeights(speakers, voice, seq, notes, 3, bank.modes, spkCurves && spkCurves.n === speakers.length ? spkCurves : null);
  // speakers without an embedding for this model: drop them and renormalise
  const T = seq.totalFrames;
  for (let k = 0; k < sw.weights.length; k++) if (sw.weights[k] && !embeds[k]) sw.weights[k] = null;
  const sum = new Float32Array(T);
  for (const w of sw.weights) if (w) for (let f = 0; f < T; f++) sum[f] += w[f];
  const fallback = embeds.findIndex(Boolean);
  for (let f = 0; f < T; f++) {
    const s = sum[f];
    if (s > 0 && Math.abs(s - 1) > 1e-6) for (const w of sw.weights) if (w) w[f] /= s;
    if (!(s > 0)) {
      if (!sw.weights[fallback]) sw.weights[fallback] = new Float32Array(T);
      sw.weights[fallback][f] = 1;
    }
  }
  return mixSpeakerEmbeds(embeds, sw, T, H);
}

/**
 * Render one phrase. See the module header.
 * @param {object} req  { bank, voice, sampleRate, durationMs, frameMs, segments, notes, f0, curves, seed, language?, fresh? }
 * @param {object} [ctx] { isCancelled(), progress(v, stage), signal }; after the render ctx.degraded is true when a
 *   fallback was taken (editor pitch, default variances, missing embedding / level calibration)
 * @param {object} [deps] { loadOrt, getSession, releaseSessions, runSession?, loadPhonemeTable, loadLanguages, loadEmbed, dsUrl?,
 *   modelInfo?, sessionList? }
 * @returns {Promise<Float32Array>}
 */
export async function renderDiffSinger(req, ctx = {}, deps = null) {
  const t0 = now();
  const times = {};
  const warnings = [];
  const degraded = [];
  const seen = new Set();
  const warn = (msg) => {
    if (seen.has(msg)) return;
    seen.add(msg);
    warnings.push(msg);
    console.warn(`[cantora] DiffSinger: ${msg}`);
  };
  const degrade = (why) => {
    if (!degraded.includes(why)) degraded.push(why);
  };
  let lastP = 0;
  let lastStage = '';
  const progress = (v, stage = '') => {
    const moved = v > lastP;
    if (!moved && (!stage || stage === lastStage)) return;
    if (moved) lastP = Math.min(1, v);
    if (stage) lastStage = stage;
    try {
      ctx?.progress?.(lastP, lastStage || undefined);
    } catch {
      /* ignore */
    }
  };

  const bank = req?.bank;
  const ds = bank?.ds;
  if (!bank || !ds) throw new Error('This voice is not a DiffSinger voicebank (its model data is missing).');
  if (!ds.acoustic || !ds.acoustic.onnx) throw new Error(`"${bank.name || bank.id}" has no acoustic model ("acoustic" in dsconfig.yaml).`);
  if (!ds.vocoder || !ds.vocoder.onnx) throw new Error(missingVocoderMessage(bank));

  const sr = Number(req.sampleRate) > 0 ? Number(req.sampleRate) : 44100;
  const durationMs = Math.max(0, Number(req.durationMs) || 0);
  const outLen = Math.max(0, Math.ceil((durationMs * sr) / 1000));
  if (!outLen) return new Float32Array(0);
  const editorFrameMs = Number(req.frameMs) > 0 ? Number(req.frameMs) : EDITOR_FRAME_MS;
  const voice = req.voice || {};
  const settings = req.settings && typeof req.settings === 'object' ? req.settings : null;
  const steps = renderSteps(voice, settings);
  const depth = renderDepth(voice, settings);

  const D = await resolveDeps(deps);
  residencyRelease = (url) => D.releaseSessions?.(url);
  const bankKey = `${bank.id}|${ds.baseUrl}`;
  residency.touch(bankKey);
  residency.evict(bankKey);
  checkCancel(ctx);

  // one ORT instance for the whole render: the WebGPU build when the GPU is used (its WASM EP runs the CPU
  // models), else the plain WASM build. A WebGPU build that is slow to start (ort.js start timeout) is not given
  // up: this render uses WASM and a later one the GPU once it has started (ort.js lateStart).
  const gpuState = typeof D.webGpuState === 'function' ? D.webGpuState() : null;
  let gpu = deviceMode(voice) !== 'wasm' && threadHasGpu() && !gpuUnavailable && gpuState !== 'failed';
  let ort;
  try {
    ort = await D.loadOrt({ webgpu: gpu });
  } catch (err) {
    if (!gpu) throw new Error(`The AI voice engine (onnxruntime-web) could not be loaded: ${err?.message || err}`);
    const why = String(err?.message || err);
    const slow = err?.timeout === true || /did not finish within/i.test(why);
    if (!slow) gpuUnavailable = why;
    if (!gpuNotes.has(why)) {
      gpuNotes.add(why);
      warn(`WebGPU is not available${slow ? ' yet (still starting; used once it is ready)' : ''}, using WASM: ${why}`);
    } else warnings.push(`WebGPU is not available, using WASM: ${why}`);
    gpu = false;
    try {
      ort = await D.loadOrt({ webgpu: false });
    } catch (err2) {
      throw new Error(`The AI voice engine (onnxruntime-web) could not be loaded: ${err2?.message || err2}`);
    }
  }
  const build = gpu ? 'webgpu' : 'wasm';
  // the engine's thread count (ort.js): one thread on a cross-origin isolated page means the threaded runtime did
  // not start (yet); float64 vocoders then take many times real time, so say so (once per worker)
  let threads = 0;
  try {
    const os = typeof D.ortStatus === 'function' ? D.ortStatus() : null;
    threads = Number(os?.threads) || 0;
    if (os && os.crossOriginIsolated && threads === 1 && os.threadError && !gpu) {
      const note = `the AI engine runs on one CPU thread (${os.threadError}); AI voices render several times slower`;
      if (!gpuNotes.has(note)) {
        gpuNotes.add(note);
        warn(note);
      } else warnings.push(note);
    }
  } catch {
    /* diagnostics only */
  }
  let memoHits = 0;
  let memoRuns = 0;
  const useMemo = ctx?.memo !== false && voice.dsCache !== false;
  const fresh = req.fresh === true;
  const salt = String(req.seed ?? voice.seed ?? 0);
  // a fresh take: outputs memoised before this render are not reused (only those of this render, e.g. the
  // linguistic encoder shared by the pitch and variance models); the new outputs replace the old ones
  const freshKeys = fresh ? new Set() : null;
  const run = useMemo
    ? memoRunner(memo, D.runSession || null, salt, () => memoHits++, {
      read: fresh ? (key) => freshKeys.has(key) : true,
      onRun: () => memoRuns++,
      onStore: (key) => freshKeys?.add(key),
    })
    : D.runSession;
  /** tensors must be made by the ORT instance that owns their session (ort.js routes some models elsewhere) */
  const ortOf = (s) => (D.sessionOrt && D.sessionOrt(s)) || ort;
  const env = { ort: ortOf, run, warn, isCancelled: () => !!(ctx?.isCancelled?.() || ctx?.signal?.aborted) };
  const envFor = (s, extra = null) => ({ ...env, ...(extra || {}) });
  const mode = deviceMode(voice);
  const loader = makeLoader(D, bank, bankKey, progress, build, (url) => wantsGpu(url, mode, gpu), degrade);
  progress(0.01, 'loading');

  // ---- models every phrase needs (fail early)
  let ta = now();
  let ac = await loader.acoustic(0.01, 0.08);
  checkCancel(ctx);
  let voc = await loader.vocoder(0.08, 0.12);
  times.load = now() - ta;
  checkCancel(ctx);
  progress(0.12, 'pitch');

  // ---- timeline
  const frameMs = modelFrameMs(ds);
  const seq = buildPhonemeSequence(req.segments, { durationMs, frameMs });
  const T = seq.totalFrames;
  const toModel = (arr, def = 0) => editorToModel(arr, { editorFrameMs, frameMs, totalFrames: T, headFrames: seq.headFrames, def });
  const curves = req.curves || {};
  // Key Shift / Pitch Shift of the track (req.f0 already carries it, the notes' tones do not)
  const tuneSemis = voiceTuningSemis(voice);
  const firstTone = Number((req.notes || []).find((n) => Number.isFinite(Number(n?.tone)))?.tone ?? 60) + tuneSemis;
  const editorHz = fillUnvoiced(toModel(fillUnvoiced(req.f0 || [], midiToHz(firstTone)), 0), midiToHz(firstTone));
  let midi = new Float32Array(T);
  for (let i = 0; i < T; i++) midi[i] = hzToMidi(editorHz[i]);
  const editorMidi = midi;
  // speaker / voice-colour automation ('mode:<id>' lanes, OpenUtau 'clNN' curves) on model frames
  const spkCurves = speakerCurves(ds.speakers, curves, toModel);
  const devices = {};
  // pitch / variance predictors on the GPU too ('auto' / 'webgpu'; voice.dsPredictors 'wasm' keeps them on WASM)
  const predGpu = gpu && voice.dsPredictors !== 'wasm';

  // ---- pitch
  ta = now();
  let pitchSource = 'editor';
  /** the AI pitch before the drawn deviation / vibrato (for dsLocalVarianceUpdate false) */
  let aiPitch = null;
  if (voice.dsPitch !== 'editor' && ds.pitch && ds.pitch.onnx) {
    try {
      let pm = await loader.predictor('pitch', 0.12, 0.17, predGpu);
      checkCancel(ctx);
      // the note MIDI in the register the track sings: Key Shift / Pitch Shift (already in the editor f0, i.e. in
      // initPitch / editorMidi) and the note's own detune, so the prediction, its plausibility check and the
      // variance / acoustic models all see the shifted pitch
      const noteSeq = buildNoteSequence(req.notes, seq, {
        offsetOf: (n) => tuneSemis + (Number(n?.detune) || 0) / 100,
        defaultOffset: tuneSemis,
      });
      const expr = Number.isFinite(Number(voice.expression)) ? Number(voice.expression) / 100 : 1;
      const exprCurve = curves.pexp && curves.pexp.length ? scaled(toModel(curves.pexp, 100), 0.01) : null;
      const runPitch = async (m) => predictPitch(envFor(m.predictor), m, seq, noteSeq, {
        steps: steps.pitch, depth, maxDepth: toNum(cfg(m.config, 'max_depth'), -1), expr, exprCurve, initPitch: editorMidi,
        spkEmbed: await frameSpeakerEmbed(loader, 'pitch', m.predictor, bank, voice, seq, req.notes, spkCurves),
      });
      let pred;
      try {
        pred = await runPitch(pm);
        if (pm.gpu && !plausiblePitch(pred, editorMidi, seq)) throw new Error('implausible pitch curve');
      } catch (err) {
        if (!pm.gpu || isCancelledError(err) || env.isCancelled() || isTransientError(err)) throw err;
        pm = await loader.predictorFallback(pm, err);
        warn(`the pitch model failed on WebGPU (${err?.message || err}); using WASM`);
        pred = await runPitch(pm);
      }
      devices.pitch = pm.gpu ? 'webgpu' : 'wasm';
      const pitd = curves.pitd && curves.pitd.length ? toModel(curves.pitd, 0) : null;
      const vib = explicitVibrato(req.notes, seq, curves.vibe || null, editorFrameMs);
      if (settings?.dsLocalVarianceUpdate === false && (pitd || vib)) aiPitch = Float32Array.from(pred);
      for (let i = 0; i < T; i++) {
        let m = pred[i];
        if (pitd) m += pitd[i] / 100;
        if (vib) m += vib[i] / 100;
        pred[i] = m;
      }
      midi = pred;
      pitchSource = 'ai';
    } catch (err) {
      if (isCancelledError(err) || env.isCancelled()) throw new CancelledError();
      // a download that may succeed on retry: fail the phrase (Retry) instead of caching an editor-pitch take
      if (isTransientError(err)) throw err;
      warn(`AI pitch is unavailable, using the editor pitch instead: ${err?.message || err}`);
      degrade('editor pitch instead of AI pitch');
    }
  }
  times.pitch = now() - ta;
  checkCancel(ctx);
  progress(0.3, 'variance');
  const f0Hz = new Float32Array(T);
  for (let i = 0; i < T; i++) {
    const hz = midiToHz(midi[i]);
    f0Hz[i] = Number.isFinite(hz) && hz > 20 ? Math.min(hz, 4000) : editorHz[i];
  }

  // ---- variances
  ta = now();
  const needed = VARIANCE_NAMES.filter((n) => hasInput(ac.session, n));
  let variances = {};
  let varianceSource = 'none';
  if (needed.length) {
    let pred = {};
    if (ds.variance && ds.variance.onnx) {
      try {
        let vm = await loader.predictor('variance', 0.3, 0.36, predGpu);
        checkCancel(ctx);
        const runVariance = async (m) => predictVariances(envFor(m.predictor), m, seq, aiPitch || midi, {
          steps: steps.variance, depth, maxDepth: toNum(cfg(m.config, 'max_depth'), -1),
          spkEmbed: await frameSpeakerEmbed(loader, 'variance', m.predictor, bank, voice, seq, req.notes, spkCurves),
        });
        try {
          pred = await runVariance(vm);
          if (vm.gpu && !plausibleVariances(pred)) throw new Error('implausible variance curves');
        } catch (err) {
          if (!vm.gpu || isCancelledError(err) || env.isCancelled() || isTransientError(err)) throw err;
          vm = await loader.predictorFallback(vm, err);
          warn(`the variance model failed on WebGPU (${err?.message || err}); using WASM`);
          pred = await runVariance(vm);
        }
        devices.variance = vm.gpu ? 'webgpu' : 'wasm';
        varianceSource = 'ai';
      } catch (err) {
        if (isCancelledError(err) || env.isCancelled()) throw new CancelledError();
        if (isTransientError(err)) throw err;
        warn(`AI variance is unavailable, using default levels: ${err?.message || err}`);
        degrade('default variances instead of AI variance');
        pred = {};
      }
    }
    const missing = needed.filter((n) => !pred[n]);
    if (missing.length) {
      Object.assign(pred, defaultVariances(seq, missing));
      if (varianceSource === 'none') varianceSource = 'default';
    }
    const picked = {};
    for (const n of needed) picked[n] = pred[n];
    variances = applyVarianceOffsets(picked, {
      bre: curves.bre ? toModel(curves.bre, 0) : null,
      voic: curves.voic ? toModel(curves.voic, 100) : null,
      tenc: curves.tenc ? toModel(curves.tenc, 0) : null,
      dyn: curves.dyn ? toModel(curves.dyn, 0) : null,
      ene: curves.ene ? toModel(curves.ene, 0) : null,
    });
  }
  times.variance = now() - ta;
  checkCancel(ctx);
  progress(0.4, 'acoustic');

  // ---- acoustic (chunked for very long phrases)
  ta = now();
  const hitsBeforeAcoustic = memoHits;
  const keyShift = keyShiftCurve(curves.gen ? toModel(curves.gen, 0) : null, curves.shft ? toModel(curves.shft, 0) : null, T);
  const velocity = velocityFrames(seq, req.notes, curves.velc && curves.velc.length ? toModel(curves.velc, 100) : null);
  const acSpk = await frameSpeakerEmbed(loader, 'acoustic', ac.session, bank, voice, seq, req.notes, spkCurves);
  const H = acSpk ? acSpk.length / T : 0;
  // chunk length: one run is expected to take at most RUN_TARGET_MS (the measured rate of this model on this
  // device; before its first run: ACOUSTIC_MAX_MS, or HEAVY_CHUNK_MS for a model known to be slow)
  const acChunkMs = chunkMsForKey(rateKey(ac.url, ac.gpu), {
    steps: steps.acoustic, frameMs, heavy: heavyModel(D, ac.url, ac.gpu), maxMs: ACOUSTIC_MAX_MS,
  });
  const maxAc = Math.max(64, Math.round(acChunkMs / frameMs));
  const scores = T > maxAc ? cutScores(seq) : null;
  const acChunks = planChunks(T, maxAc, scores ? (f) => scores[f] : null, 16);
  const acMaxDepth = toNum(cfg(ac.config, 'max_depth', cfg(ds.config, 'max_depth')), -1);
  const melParts = [];
  let bins = 0;
  for (let k = 0; k < acChunks.length; k++) {
    checkCancel(ctx);
    const tr = now();
    const hits0 = memoHits;
    let fellBack = false;
    const c = acChunks[k];
    const one = acChunks.length === 1;
    const sub = one ? seq : sliceSequence(seq, c.start, c.end);
    const sl = (a) => (a ? (one ? a : a.slice(c.start, c.end)) : null);
    const vars = {};
    for (const [n, a] of Object.entries(variances)) vars[n] = sl(a);
    const acIn = {
      f0: sl(f0Hz),
      variances: vars,
      keyShift: sl(keyShift),
      velocity: sl(velocity),
      spkEmbed: acSpk ? (one ? acSpk : acSpk.slice(c.start * H, c.end * H)) : null,
      steps: steps.acoustic,
      depth,
      maxDepth: acMaxDepth,
    };
    let res;
    if (ac.gpu) {
      // WebGPU: any failure or non-finite / absurd mel -> the WASM session (once per worker)
      try {
        res = await runAcoustic(envFor(ac.session), ac, sub, acIn);
        if (!saneOutput(res.mel, 1e3)) throw new Error('non-finite mel');
      } catch (err) {
        if (isCancelledError(err) || env.isCancelled()) throw new CancelledError();
        if (isTransientError(err)) throw err;
        ac = await loader.cpuFallback(ac, err);
        warn(`the acoustic model failed on WebGPU (${err?.message || err}); using WASM`);
        res = null;
        fellBack = true;
      }
    }
    if (!res) res = await runAcoustic(envFor(ac.session), ac, sub, acIn);
    if (bins && res.bins !== bins) throw new Error('The acoustic model returned inconsistent mel sizes.');
    bins = res.bins;
    const n = c.end - c.start;
    if (memoHits === hits0 && !fellBack) noteRunRate(rateKey(ac.url, ac.gpu), now() - tr, n * Math.max(1, steps.acoustic), acChunkMs);
    let mel = res.mel;
    if (res.frames !== n) {
      warn(`acoustic model returned ${res.frames} frames instead of ${n}`);
      const fixed = new Float32Array(n * bins);
      fixed.set(mel.subarray(0, Math.min(mel.length, fixed.length)));
      for (let f = res.frames; f < n && res.frames > 0; f++) fixed.copyWithin(f * bins, (res.frames - 1) * bins, res.frames * bins);
      mel = fixed;
    }
    melParts.push(mel);
    progress(0.4 + (0.4 * (k + 1)) / acChunks.length, 'acoustic');
  }
  let mel = stitchFrames(melParts, acChunks, T, bins, 4);
  times.acoustic = now() - ta;
  const deviceNotes = [];
  if (gpu && mode === 'auto' && memoHits === hitsBeforeAcoustic && !ctx?.calibrating) {
    const loser = noteDeviceRun(ac.url, ac.gpu, times.acoustic, T * Math.max(1, steps.acoustic), T * frameMs);
    if (loser) deviceNotes.push({ url: ac.url, loser });
  }
  checkCancel(ctx);
  if (ctx?.calibrating) {
    // a level-calibration render (see bankLevel): the sung level estimated from the mel, no vocoder run
    const b0 = resolveMelBases({ ...(ds.config || {}), ...(ac.config || {}) }, voc.config || {}, mel);
    ctx.calibration = { db: melCalibrationDb(mel, bins, b0.ac, seq.headFrames, frameMs) };
    lastStats = { calibration: true, times, devices: { acoustic: ac.gpu ? 'webgpu' : 'wasm', build }, warnings };
    return new Float32Array(0);
  }

  // ---- vocoder
  ta = now();
  progress(0.8, 'vocoder');
  const hitsBeforeVocoder = memoHits;
  const vcfg = voc.config || {};
  const vocBins = toNum(cfg(vcfg, 'num_mel_bins'), bins);
  if (vocBins !== bins) {
    throw new Error(`The vocoder "${voc.name || fileName(voc.url)}" expects ${vocBins} mel bins but "${bank.name || bank.id}" produces ${bins}. Install the vocoder named in the bank's dsconfig.yaml ("${cfg(ds.config, 'vocoder', '?')}").`);
  }
  const hop = toNum(ds.hopSize, NaN) || toNum(cfg(ds.config, 'hop_size'), 512);
  const vocHop = toNum(cfg(vcfg, 'hop_size'), hop);
  if (vocHop !== hop) {
    throw new Error(`The vocoder "${voc.name || fileName(voc.url)}" uses hop size ${vocHop} but the voicebank uses ${hop}; they are not compatible.`);
  }
  const bases = resolveMelBases({ ...(ds.config || {}), ...(ac.config || {}) }, vcfg, mel);
  const factor = melBaseFactor(bases.ac, bases.voc);
  const melForStats = ctx?.collectCurves ? mel : null;
  if (factor !== 1) {
    const m2 = new Float32Array(mel.length);
    for (let i = 0; i < mel.length; i++) m2[i] = mel[i] * factor;
    mel = m2;
  }
  const vocSr = toNum(cfg(vcfg, 'sample_rate'), toNum(ds.sampleRate, 44100));
  const vocInfo = {};
  // chunked like the acoustic model: one vocoder run is expected to take at most RUN_TARGET_MS
  const vocChunkMs = chunkMsForKey(rateKey(voc.url, voc.gpu), {
    steps: 1, frameMs, heavy: heavyModel(D, voc.url, voc.gpu), maxMs: VOCODER_MAX_MS,
  });
  const vocOpts = {
    T, bins, hop, sr: vocSr, maxFrames: Math.max(128, Math.round(vocChunkMs / frameMs)), context: 32, info: vocInfo,
    // leading / trailing silence (below ~-70 dBFS) is not vocoded
    trim: voice.dsTrim === false ? false : {
      base: bases.voc, margin: VOCODER_TRIM_MARGIN, fade: 4, from: seq.headFrames, to: seq.headFrames + seq.phraseFrames,
    },
  };
  const vocEnv = () => envFor(voc.session, { progress: (v) => progress(0.8 + 0.17 * v, 'vocoder') });
  // level of the vocoded audio vs its mel (see vocoder.melLevelDelta): a GPU result far below is broken
  const levelCheck = (w) => melLevelDelta(mel, w, T, bins, hop, { base: bases.voc, from: seq.headFrames, to: seq.headFrames + seq.phraseFrames });
  let wav = null;
  let vocCheck = null;
  let vocFellBack = false;
  if (voc.gpu) {
    try {
      wav = await runVocoder(vocEnv(), voc.session, mel, f0Hz, vocOpts);
      if (!saneOutput(wav, 16)) throw new Error('non-finite audio');
      vocCheck = levelCheck(wav);
      if (vocCheck.deltaDb < VOCODER_MIN_DELTA_DB) throw new Error(`audio ${Math.round(-vocCheck.deltaDb)} dB below what its mel spectrogram implies`);
    } catch (err) {
      if (isCancelledError(err) || env.isCancelled()) throw new CancelledError();
      if (isTransientError(err)) throw err;
      voc = await loader.cpuFallback(voc, err);
      warn(`the vocoder failed on WebGPU (${err?.message || err}); using WASM`);
      wav = null;
      vocFellBack = true;
    }
  }
  if (!wav) {
    wav = await runVocoder(vocEnv(), voc.session, mel, f0Hz, vocOpts);
    vocCheck = levelCheck(wav);
  }
  times.vocoder = now() - ta;
  const vocFrames = Math.max(0, (vocInfo.end ?? T) - (vocInfo.start ?? 0));
  if (memoHits === hitsBeforeVocoder && !vocFellBack && vocFrames > 0) noteRunRate(rateKey(voc.url, voc.gpu), times.vocoder, vocFrames, vocChunkMs);
  // (the vocoder is not compared with WASM in 'auto': WebGPU was 3-14x faster on every machine measured)
  // the comparison is decided: free the slower device's copy of the model
  for (const n of deviceNotes) {
    try {
      D.releaseSessions?.(n.url, { device: n.loser });
    } catch {
      /* ignore */
    }
  }
  checkCancel(ctx);

  // ---- post: phrase-aligned slice at the output rate, gain, safety
  ta = now();
  progress(0.97, 'post');
  const headSamples = seq.headFrames * hop;
  let phrase;
  if (vocSr === sr) {
    phrase = new Float32Array(outLen);
    phrase.set(wav.subarray(headSamples, Math.min(wav.length, headSamples + outLen)));
  } else {
    const need = Math.ceil((outLen * vocSr) / sr) + 64;
    const src = wav.subarray(headSamples, Math.min(wav.length, headSamples + need));
    const rs = resample(src, vocSr, sr);
    phrase = new Float32Array(outLen);
    phrase.set(rs.subarray(0, Math.min(outLen, rs.length)));
  }
  // level calibration: this bank's sung level -> LEVEL_TARGET_DB (shared engine output level)
  let level = null;
  let calLang = '';
  if (voice.dsLevel !== false && settings?.dsNormalize !== false && ctx?.calibrate !== false) {
    const tc = now();
    // calibrated in the language the phrase is sung in (banks differ in level by language, measured up to ~2 dB)
    calLang = phraseLanguage(req, bank);
    level = await bankLevel({ req, ctx, deps: D, bank, voice, table: ac.table, key: `${bankKey}|${ac.url}|${voc.url}`, warn, lang: calLang });
    if (!level) degrade('raw model level (level calibration failed)');
    times.calibrate = now() - tc;
  }
  const nEditor = Math.max(1, Math.ceil(durationMs / editorFrameMs));
  const gain = gainCurve(curves, nEditor, req.notes, req.segments, editorFrameMs);
  if (gain) applyGain(phrase, sr, gain, editorFrameMs);
  if (level && level.gain !== 1) for (let i = 0; i < phrase.length; i++) phrase[i] *= level.gain;
  finishAudio(phrase, sr);
  times.post = now() - ta;
  times.total = now() - t0;
  progress(1, 'post');
  if (ctx && typeof ctx === 'object') ctx.degraded = degraded.length > 0;

  lastStats = {
    bank: bank.id,
    frames: T,
    frameMs,
    durationMs,
    chunks: { acoustic: acChunks.length, acousticMs: acChunkMs, vocoderMs: vocChunkMs },
    pitch: pitchSource,
    tuning: tuneSemis,
    degraded: degraded.length > 0,
    degradedReasons: degraded.slice(),
    variance: varianceSource,
    vocoderDevice: voc.gpu ? 'webgpu' : 'wasm',
    devices: {
      acoustic: ac.gpu ? 'webgpu' : 'wasm', vocoder: voc.gpu ? 'webgpu' : 'wasm', build, ...(threads ? { threads } : {}),
      ...(devices.pitch ? { pitch: devices.pitch } : {}), ...(devices.variance ? { variance: devices.variance } : {}),
    },
    deviceChoice: { mode, acoustic: deviceDecision(ac.url), vocoder: deviceDecision(voc.url) },
    vocoded: { start: vocInfo.start ?? 0, end: vocInfo.end ?? T, skipped: vocInfo.trimmed ?? 0 },
    vocoderCheck: vocCheck,
    level: level ? { bankDb: level.db, gainDb: level.gainDb, targetDb: LEVEL_TARGET_DB, lang: calLang, noteDb: vowelLevelDb(phrase, sr, req.segments) } : null,
    memo: { hits: memoHits, runs: memoRuns, entries: memo.size, bytes: memo.bytes, enabled: useMemo, fresh },
    steps,
    depth,
    times,
    rtf: durationMs > 0 ? times.total / durationMs : 0,
    warnings,
    ...audioStats(phrase),
  };
  if (ctx?.collectCurves) {
    // predicted curves on model frames (frame headFrames = phrase ms 0), e.g. for "load rendered pitch"
    lastStats.curves = { frameMs, headFrames: seq.headFrames, pitch: midi, ...variances, mel: melForStats, melBins: bins, melFactor: factor, melBases: bases };
  }
  return phrase;
}

// ------------------------------------------------------------------ level calibration

/**
 * Shared engine output level (docs/ARCHITECTURE.md "Output level"): a sustained note at the default Loudness sits
 * at about -18..-15 dBFS RMS. DiffSinger banks differ by up to ~15 dB (measured: -29 to -14 dBFS on the same
 * phrase), so every bank is calibrated once per worker and phrase language: the calibration phrase
 * (calibrationRequest: four 'la' notes A3 C4 E4 G4 in the phrase's language, the editor pitch, the bank's own
 * variance prediction, draft steps) goes through the acoustic model, the level of its four steady vowels is
 * estimated from the mel (melCalibrationDb: the vocoder's frame level follows the loudest mel bin, see
 * vocoder.melLevelDelta; measured within about ±1.5 dB of the vocoded RMS) and brought to LEVEL_TARGET_DB (gain
 * clamped to LEVEL_GAIN_RANGE). Some banks' level depends on the language and the register far more than others'
 * (Evelyn: es/ 1.7 dB quieter than de/, a C4-F4 melody several dB below E4/G4), hence the language and the wider
 * pitch span. No vocoder run: on CPU-only machines it costs 3-14 s. The user's dyn / vol / note volume curves act
 * on top, so they keep their meaning; phrases keep float headroom (no limiting, see vocoder.SAFE_CEILING).
 * voice.dsLevel false (or settings.dsNormalize false) turns this off (raw model level). lastStats.level.noteDb is
 * the RMS of the rendered phrase's vowels (diagnostics: a level that is still off shows there).
 */
export const LEVEL_TARGET_DB = -16.5;
export const LEVEL_GAIN_RANGE = [-12, 18];
/**
 * Typical melLevelDelta of a working vocoder (frame RMS minus the level its loudest mel bin implies), measured on
 * NSF-HiFiGAN 2024.02 / PC-NSF-HiFiGAN / TGM-HiFiGAN / TitaniaGAN / meowcoder renders: -4.4 to -6.7 dB.
 */
export const VOCODER_LEVEL_DELTA_DB = -5.6;
/** MIDI notes of the calibration phrase (A3, C4, E4, G4). */
export const CAL_TONES = Object.freeze([57, 60, 64, 67]);
/** Calibration phrase timing (ms): first note start, note length (consonant included), tail. */
const CAL_START_MS = 400;
const CAL_NOTE_MS = 480;
const CAL_CONS_MS = 60;
const CAL_TAIL_MS = 300;
/** ms windows of the calibration phrase's steady vowels (80 ms after the onset, up to 60 ms before the next consonant) */
const CAL_WINDOWS = CAL_TONES.map((_, k) => [CAL_START_MS + k * CAL_NOTE_MS + 80, CAL_START_MS + (k + 1) * CAL_NOTE_MS - CAL_CONS_MS - 60]);
const levelCache = new Map();

/**
 * Sung level (dBFS RMS) of the calibration phrase's steady vowels estimated from its mel ([T x bins], log base
 * `base`; model frame headFrames = phrase ms 0): power mean of MEL_LEVEL_SLOPE * max ln mel + MEL_LEVEL_OFFSET
 * over the vowel frames of all calibration notes, plus VOCODER_LEVEL_DELTA_DB.
 */
export function melCalibrationDb(mel, bins, base, headFrames, frameMs) {
  const k = base === '10' ? Math.LN10 : 1;
  const T = Math.floor(mel.length / Math.max(1, bins));
  let p = 0;
  let n = 0;
  for (const [a, b] of CAL_WINDOWS) {
    const f0 = Math.max(0, headFrames + Math.ceil(a / frameMs));
    const f1 = Math.min(T, headFrames + Math.floor(b / frameMs));
    for (let f = f0; f < f1; f++) {
      let mx = -Infinity;
      for (let j = 0; j < bins; j++) if (mel[f * bins + j] > mx) mx = mel[f * bins + j];
      mx *= k;
      if (!(mx <= 4)) continue; // not a log-mel spectrogram (a real peak stays below ~2.5)
      const db = MEL_LEVEL_SLOPE * mx + MEL_LEVEL_OFFSET;
      if (!Number.isFinite(db)) continue;
      p += Math.pow(10, db / 10);
      n++;
    }
  }
  return n ? 10 * Math.log10(p / n) + VOCODER_LEVEL_DELTA_DB : -Infinity;
}

/**
 * The language a phrase is sung in, for its level calibration: the most frequent language of its vowel segments
 * (data.lang, or the prefix of a lang-prefixed symbol), else req.language when the bank sings it, else the
 * bank's default language.
 */
export function phraseLanguage(req, bank) {
  const count = new Map();
  for (const s of req?.segments || []) {
    if (!s || s.kind !== 'vowel') continue;
    const sym = String(s.sym ?? '');
    const i = sym.indexOf('/');
    const l = String(s.data?.lang || (i > 0 ? sym.slice(0, i) : '') || '').trim().toLowerCase();
    if (l) count.set(l, (count.get(l) || 0) + 1);
  }
  let best = '';
  let bestN = 0;
  for (const [l, n] of count) {
    if (n > bestN) {
      best = l;
      bestN = n;
    }
  }
  if (best) return best;
  const rl = String(req?.language || '').trim().toLowerCase();
  if (rl && rl !== 'auto' && (!Array.isArray(bank?.languages) || bank.languages.includes(rl))) return rl;
  return String(bank?.defaultLanguage || '');
}

/**
 * Vowel / consonant of a bank's phoneme table for the calibration phrase (lang-prefixed when multilingual):
 * the phrase's language `lang` first, then the bank's default language.
 */
export function calibrationPhonemes(table, bank, lang = '') {
  const syms = [...(table instanceof Map ? table.keys() : [])];
  const def = String(bank?.defaultLanguage || '');
  const keys = bank?.ds?.langKeys || {};
  const want = String(lang || '').trim();
  const prefixes = [...new Set([want && keys[want], want, keys[def], def].filter(Boolean))];
  const pick = (cands) => {
    for (const p of prefixes) for (const c of cands) if (syms.includes(`${p}/${c}`)) return `${p}/${c}`;
    for (const c of cands) if (syms.includes(c)) return c;
    for (const c of cands) {
      const hit = syms.find((s) => s.endsWith(`/${c}`));
      if (hit) return hit;
    }
    return null;
  };
  const vowel = pick(['a', 'aa', 'ah', 'A']) || syms.find((s) => s !== 'SP' && s !== 'AP' && !/^<.*>$/.test(s)) || 'a';
  const vp = vowel.includes('/') ? vowel.slice(0, vowel.indexOf('/')) : '';
  // the consonant in the vowel's language
  const consCands = ['l', 'm', 'n', 'k', 's'];
  let cons = vp ? consCands.map((c) => `${vp}/${c}`).find((c) => syms.includes(c)) : null;
  if (!cons) cons = pick(consCands) || vowel;
  return { vowel, cons, lang: vp };
}

/**
 * The calibration request for a bank (see LEVEL_TARGET_DB): four 'la' notes (CAL_TONES) of the phrase's
 * language `lang` (default: the bank's default language).
 */
export function calibrationRequest(bank, table, voice = {}, sampleRate = 44100, lang = '') {
  const { vowel, cons, lang: plang } = calibrationPhonemes(table, bank, lang);
  const N = CAL_TONES.length;
  const endMs = CAL_START_MS + N * CAL_NOTE_MS - CAL_CONS_MS;
  const durationMs = endMs + CAL_TAIL_MS;
  const seg = (sym, kind, startMs, endMs2, noteIndex, isOnset) => ({ sym, kind, startMs, endMs: endMs2, noteIndex, data: { lang: plang, wordIndex: noteIndex, isOnset } });
  const segments = [{ sym: 'SP', kind: 'silence', startMs: 0, endMs: CAL_START_MS - 70, noteIndex: -1 }];
  const notes = [];
  for (let k = 0; k < N; k++) {
    const start = CAL_START_MS + k * CAL_NOTE_MS;
    const vowelEnd = k + 1 < N ? start + CAL_NOTE_MS - CAL_CONS_MS : endMs;
    segments.push(seg(cons, 'consonant', k ? start - CAL_CONS_MS : CAL_START_MS - 70, start, k, false));
    segments.push(seg(vowel, 'vowel', start, vowelEnd, k, true));
    notes.push({ index: k, lyric: 'la', tone: CAL_TONES[k], startMs: start, endMs: k + 1 < N ? start + CAL_NOTE_MS : endMs, vel: 100, vol: 100, clr: '' });
  }
  segments.push({ sym: 'SP', kind: 'silence', startMs: endMs, endMs: durationMs, noteIndex: -1 });
  const nF = Math.ceil(durationMs / EDITOR_FRAME_MS);
  const f0 = new Float32Array(nF);
  for (let i = 0; i < nF; i++) {
    const t = i * EDITOR_FRAME_MS;
    const k = Math.max(0, Math.min(N - 1, Math.floor((t - CAL_START_MS) / CAL_NOTE_MS)));
    f0[i] = midiToHz(CAL_TONES[k]);
  }
  return {
    kind: 'diffsinger', bank, sampleRate, durationMs, frameMs: EDITOR_FRAME_MS, segments, notes, f0, curves: {}, seed: 0,
    language: plang || lang || bank?.defaultLanguage || '',
    voice: {
      dsQuality: 'draft', dsPitch: 'editor', dsDevice: voice.dsDevice, dsGpu: voice.dsGpu, dsPredictors: voice.dsPredictors,
      modes: voice.modes, dsLevel: false,
    },
  };
}

/** RMS (dBFS) of the calibration phrase's steady vowels. */
export function calibrationLevelDb(samples, sampleRate = 44100) {
  let s = 0;
  let n = 0;
  for (const [a, b] of CAL_WINDOWS) {
    const i0 = Math.max(0, Math.round((a * sampleRate) / 1000));
    const i1 = Math.min(samples.length, Math.round((b * sampleRate) / 1000));
    for (let i = i0; i < i1; i++) {
      s += samples[i] * samples[i];
      n++;
    }
  }
  return n ? 10 * Math.log10(s / n + 1e-20) : -Infinity;
}

/** RMS (dBFS) of a rendered phrase over its vowel segments (diagnostics), or null when it has none. */
export function vowelLevelDb(samples, sampleRate, segments) {
  let s = 0;
  let n = 0;
  for (const g of segments || []) {
    if (!g || g.kind !== 'vowel') continue;
    const i0 = Math.max(0, Math.round((Number(g.startMs) * sampleRate) / 1000));
    const i1 = Math.min(samples.length, Math.round((Number(g.endMs) * sampleRate) / 1000));
    for (let i = i0; i < i1; i++) {
      s += samples[i] * samples[i];
      n++;
    }
  }
  return n ? Math.round(100 * 10 * Math.log10(s / n + 1e-20)) / 100 : null;
}

/** Gain (linear and dB) that brings a bank level (dBFS) to LEVEL_TARGET_DB, clamped; 1 for silence. */
export function levelGainFor(db) {
  if (!Number.isFinite(db) || db < -80) return { gain: 1, gainDb: 0 };
  const gainDb = Math.max(LEVEL_GAIN_RANGE[0], Math.min(LEVEL_GAIN_RANGE[1], LEVEL_TARGET_DB - db));
  return { gain: Math.pow(10, gainDb / 20), gainDb };
}

async function bankLevel({ req, ctx, deps, bank, voice, table, key, warn, lang = '' }) {
  // keyed by the phonemes the calibration sings (a language the bank has no own symbols for shares its default)
  const ph = calibrationPhonemes(table, bank, lang);
  const k = `${key}|${ph.vowel}|${ph.cons}|${JSON.stringify(voice.modes || {})}|${voice.dsPredictors || ''}`;
  let p = levelCache.get(k);
  if (!p) {
    p = (async () => {
      const saved = lastStats;
      try {
        const cal = calibrationRequest(bank, table, voice, Number(req.sampleRate) > 0 ? Number(req.sampleRate) : 44100, lang);
        const c = { calibrating: true, isCancelled: ctx?.isCancelled, signal: ctx?.signal, memo: ctx?.memo };
        await renderDiffSinger(cal, c, deps);
        const db = c.calibration?.db;
        return { db, ...levelGainFor(db) };
      } finally {
        lastStats = saved;
      }
    })();
    levelCache.set(k, p);
    p.catch(() => {
      if (levelCache.get(k) === p) levelCache.delete(k);
    });
  }
  try {
    return await p;
  } catch (err) {
    if (isCancelledError(err)) throw err;
    if (isTransientError(err)) throw err;
    warn(`level calibration failed (${err?.message || err}); using the raw model level`);
    return null;
  }
}

/** Forget the level calibrations (tests; releaseAll). */
export function clearLevelCache() {
  levelCache.clear();
}

/** Release every loaded DiffSinger model in this thread. */
export async function releaseAll(deps = null) {
  memo.clear();
  levelCache.clear();
  const urls = residency.releaseAll();
  try {
    const D = await resolveDeps(deps);
    if (!urls.length) await D.releaseSessions?.();
  } catch {
    /* ignore */
  }
}

export const backend = {
  kind: 'diffsinger',
  version: VERSION,
  async render(req, ctx) {
    return renderDiffSinger(req, ctx || {});
  },
  release: () => releaseAll(),
  stats: () => lastStats,
};

export default backend;
