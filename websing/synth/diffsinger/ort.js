// (1.1.10) websing: copied from Cantora src/synth/diffsinger/ort.js (adapted: the ORT files are websing/vendor/onnxruntime-web/)
// onnxruntime-web loader shared by the main thread (DiffSinger frontend: duration model) and the render
// worker (backend: pitch / variance / acoustic / vocoder). One ORT instance per thread and bundle.
//
//   const ort = await loadOrt({ webgpu?: false, numThreads? })   vendored ort.wasm.min.mjs, or the WebGPU bundle
//   const s = await getSession(url, { webgpu?, build?, dedupe?, signal?, onProgress?, sessionOptions? })
//                                                  cached by url + build (+ GPU); `webgpu: true` = WebGPU EP with
//                                                  WASM fallback per node; `build: 'webgpu'` = a CPU session in
//                                                  the WebGPU build (one ORT instance per thread when the GPU is
//                                                  used); `dedupe: true` = share one session between URLs whose
//                                                  bytes are identical (content hash), e.g. the linguistic
//                                                  encoders a bank ships twice for its pitch and variance models
//   sessionOrt(s) -> the ort namespace that owns s (tensors must come from the same instance)
//   sessionDevice(s) -> 'webgpu' | 'wasm'          the device a session really runs on (see routing below)
//   const out = await runSession(s, feeds)        runs are serialised per session (ORT-web needs this)
//   SESSION_OPTIONS / RUN_OPTIONS                  every session and run logs errors only (logSeverityLevel 3;
//                                                  ORT-web's default 2 prints WebGPU EP placement warnings)
//   inputInfo(s) -> Map<name, { type, shape }>    makeTensor(ort, type, data, dims)
//   releaseSessions(prefix?)                       free sessions (all, or those whose url starts with prefix)
//   modelInfo(url) -> { double, scan } | null      what the model scan found (after the model was loaded once)
//   bundleHasDoubles(ort), isMissingKernelError(err), VARIANTS, GPU_ORDER   (routing pieces, tests)
//   hasWebGpu(), ortStatus()                       ortStatus().routed lists the models placed on another bundle
//   webGpuState() -> 'ready'|'starting'|'failed'|'unused'|'none'    isStartTimeout(err)
//
// Start-up: a bundle's runtime .wasm is downloaded first (DOWNLOAD_STALL_MS without data, no total limit) and
// handed to ORT as env.wasm.wasmBinary; then SELF_TEST_MS limits the start (compile, threads, a tiny model). A
// start that misses it keeps going in the background: WebGPU rejects for now (callers use WASM) and becomes usable
// when it finishes (lateStart); 4 WASM threads get a single-threaded instance alongside, whichever is ready first is
// used and a threaded one that is ready later takes over for the models loaded from then on.
//
// Routing (float64): onnxruntime-web 1.30's native-WebGPU bundles (ort.webgpu.min.mjs + the asyncify runtime,
// and the JSPI one) are built without float64 CPU kernels: a model with a Cast to / from DOUBLE fails to load
// with "Could not find an implementation for Cast(13)" (the NSF sine generator of nsf_hifigan 2024.02,
// tgm_hifigan, titaniagan, meowcoder, hifipln; NamineRitsu's acoustic and pitch models). The plain WASM bundle
// and the JSEP WebGPU bundle (ort.min.mjs + the jsep runtime) have them. Every model is scanned before its
// session is created (onnx-scan.js, read-only) and every loaded bundle is checked once with a tiny
// float -> double -> float model; a float64 model whose requested bundle lacks those kernels is created in the
// JSEP bundle on WebGPU (only with `altGpu`, which the backend passes for vocoders and checks their output: JSEP
// returned wrong or NaN mel spectrograms for some acoustic models, measured) or in the plain WASM bundle (CPU).
// A load that still fails with a missing kernel is retried on the plain WASM bundle. sessionOrt / sessionDevice
// report the result. The native WebGPU bundle stays the main GPU build (correct on every model tested).
//
// Models are loaded from the original .onnx bytes (never converted or modified). The ORT .mjs / .wasm files
// are resolved against this module's URL (vendor/onnxruntime-web/), so they load from the app's own origin
// even when the app is embedded in a page of another origin. Multi-threaded WASM needs a cross-origin
// isolated context (COOP / COEP headers, see server.mjs); otherwise one thread is used.

import { fetchBytes, fetchText, fileName } from './dsfs.js';
import { hashBytes } from './inference.js';
import { scanModel, needsDouble, scanSummary } from './onnx-scan.js';

const VENDOR_DIR = new URL('../../vendor/onnxruntime-web/', import.meta.url); // (1.1.10) websing/vendor/

/**
 * ORT bundles, with the emscripten runtime each one imports (and starts its WASM threads from).
 * onnxruntime-web 1.30: ort.wasm.min.mjs = CPU only; ort.webgpu.min.mjs = native WebGPU EP (asyncify runtime);
 * ort.min.mjs = JSEP WebGPU EP (jsep runtime). `doubles`: has the float64 CPU kernels (measured, and checked
 * again at load time by doubleTest).
 */
export const VARIANTS = Object.freeze({
  wasm: Object.freeze({ id: 'wasm', js: 'ort.wasm.min.mjs', runtime: 'ort-wasm-simd-threaded.mjs', gpu: false }),
  webgpu: Object.freeze({ id: 'webgpu', js: 'ort.webgpu.min.mjs', runtime: 'ort-wasm-simd-threaded.asyncify.mjs', gpu: true }),
  jsep: Object.freeze({ id: 'jsep', js: 'ort.min.mjs', runtime: 'ort-wasm-simd-threaded.jsep.mjs', gpu: true }),
});
/** WebGPU bundles in order of preference: whichever is vendored and passes the self test is "the" GPU build. */
export const GPU_ORDER = Object.freeze(['webgpu', 'jsep']);

/** GPU_ORDER, or globalThis.CANTORA_ORT_GPU_ORDER (diagnostics: e.g. ['jsep'] to compare the bundles). */
function gpuOrder() {
  try {
    const o = globalThis.CANTORA_ORT_GPU_ORDER;
    if (Array.isArray(o)) {
      const list = o.filter((id) => VARIANTS[id]?.gpu);
      if (list.length) return list;
    }
  } catch {
    /* ignore */
  }
  return GPU_ORDER;
}

/**
 * ORT's native log severity for sessions and runs: 3 = errors only. onnxruntime-web defaults every session and run
 * to 2 (warnings) whatever env.logLevel says, so without this the WebGPU EP prints "Some nodes were not assigned to
 * the preferred execution providers ..." (and graph-optimiser notes such as "Removing initializer ...") to the
 * console for every model it loads. Real failures still surface as errors.
 */
export const LOG_SEVERITY = 3;
/** Run options for every run of a session made here (see LOG_SEVERITY). A template: ORT-web writes into the run
 * options it is given (terminate), so every run gets a copy (runOptions()). */
export const RUN_OPTIONS = Object.freeze({ logSeverityLevel: LOG_SEVERITY, logVerbosityLevel: 0 });
const runOptions = (extra) => ({ ...RUN_OPTIONS, ...(extra || {}) });

/** Session options for every model: full graph optimisation, sequential execution (ORT-web has no inter-op
 * pool), CPU arena and memory-pattern planning on (the defaults, stated explicitly), errors-only logging. */
export const SESSION_OPTIONS = Object.freeze({
  graphOptimizationLevel: 'all',
  executionMode: 'sequential',
  enableCpuMemArena: true,
  enableMemPattern: true,
  logSeverityLevel: LOG_SEVERITY,
  logVerbosityLevel: 0,
});

/** Options for the tiny self-test sessions (execution providers + errors-only logging). */
const testOptions = (eps) => ({ executionProviders: eps, logSeverityLevel: LOG_SEVERITY, logVerbosityLevel: 0 });

/** @type {Map<string, Promise<any>>} build ('wasm' | 'webgpu') -> ort module */
const ortPromises = new Map();
/** @type {Map<string, Promise<any>>} variant id -> ort module (each bundle loaded at most once per thread) */
const variantPromises = new Map();
/** ort namespace -> { variant, doubles: Promise<boolean> | boolean } */
const caps = new WeakMap();
/**
 * key -> { url, key, build, gpu, promise, core }. core is shared by the keys of one model on one route (and by
 * identical files with dedupe): { promise, session, bytes, digest, refs: Set<key>, lastUsed, gpu, variant, ckeys }.
 * @type {Map<string, any>}
 */
const sessions = new Map();
/** `${variant}|${gpu}|${url}` and `${variant}|${gpu}|#${digest}` -> core */
const cores = new Map();
/** url -> { double, scan, digest } (what the model scan found; kept for the thread's lifetime, tiny) */
const features = new Map();
/** session -> { ort, variant, gpu } */
const owners = new WeakMap();
/** @type {WeakMap<object, Promise<any>>} per-session run queue */
const queues = new WeakMap();

const state = {
  build: null, builds: [], variant: null, variants: [], threads: 0, error: null, loaded: false, gpuError: null, threadError: null,
  routed: [], doubles: {}, gpuReady: false, gpuLate: false, gpuStarting: 0,
};

function hardwareThreads() {
  try {
    const n = Number(globalThis.navigator?.hardwareConcurrency);
    return Number.isFinite(n) && n > 0 ? n : 1;
  } catch {
    return 1;
  }
}

/** Intra-op WASM threads: up to 4 when the context is cross-origin isolated (SharedArrayBuffer), else 1. */
function defaultThreads() {
  return globalThis.crossOriginIsolated === true ? Math.max(1, Math.min(4, hardwareThreads())) : 1;
}

/** True when this thread exposes WebGPU (navigator.gpu; Chrome / Edge workers, recent Safari / Firefox). */
export function hasWebGpu() {
  try {
    return !!globalThis.navigator?.gpu;
  } catch {
    return false;
  }
}

/**
 * Longest wait for a build to start once its runtime .wasm is downloaded: compile, start the WASM threads (a
 * threaded runtime whose workers cannot start hangs) and run the tiny self-test model. The download itself is not
 * counted (see DOWNLOAD_STALL_MS): on a busy machine fetching the 14-28 MB runtime took 15-40 s (measured in
 * headless Chrome next to parallel test runs), and with one limit for both the WebGPU build and 4 WASM threads were
 * given up although nothing was wrong. A start that misses the limit is not abandoned: it keeps going in the
 * background, and when it succeeds later its instance is used from then on (late start, see loadVariant).
 */
export const SELF_TEST_MS = 45000;
/** A runtime download that receives no data for this long is given up (its total time is not limited). */
export const DOWNLOAD_STALL_MS = 60000;

// ------------------------------------------------------------------ tiny self-test models

function protoWriter() {
  const varint = (n) => {
    const o = [];
    while (n > 127) {
      o.push((n & 127) | 128);
      n >>>= 7;
    }
    o.push(n);
    return o;
  };
  const key = (f, w) => varint((f << 3) | w);
  const bytes = (f, b) => [...key(f, 2), ...varint(b.length), ...b];
  const str = (f, t) => bytes(f, [...new TextEncoder().encode(t)]);
  const int = (f, v) => [...key(f, 0), ...varint(v)];
  /** ValueInfoProto of a 1-D tensor [N] of an element type */
  const vinfo = (name, elem = 1) => [...str(1, name), ...bytes(2, bytes(1, [...int(1, elem), ...bytes(2, bytes(1, str(2, 'N')))]))];
  const node = (inputs, outputs, op, attrs = []) => [...inputs.flatMap((i) => str(1, i)), ...outputs.flatMap((o) => str(2, o)), ...str(4, op), ...attrs.flatMap((a) => bytes(5, a))];
  const attrInt = (name, v) => [...str(1, name), ...int(3, v), ...int(20, 2)];
  const model = (graph) => new Uint8Array([...int(1, 7), ...bytes(7, graph), ...bytes(8, int(2, 13))]);
  return { bytes, str, vinfo, node, attrInt, model };
}

/** y = x + x on float32 [N]: an ONNX model of a few bytes for the start-up self test. */
function tinyAddModel() {
  const w = protoWriter();
  const graph = [...w.bytes(1, w.node(['x', 'x'], ['y'], 'Add')), ...w.str(2, 'selftest'), ...w.bytes(11, w.vinfo('x')), ...w.bytes(12, w.vinfo('y'))];
  return w.model(graph);
}

/** y = float(double(x) * double(x)): checks the float64 Cast / Mul CPU kernels of a bundle. */
export function tinyDoubleModel() {
  const w = protoWriter();
  const graph = [
    ...w.bytes(1, w.node(['x'], ['xd'], 'Cast', [w.attrInt('to', 11)])),
    ...w.bytes(1, w.node(['xd', 'xd'], ['yd'], 'Mul')),
    ...w.bytes(1, w.node(['yd'], ['y'], 'Cast', [w.attrInt('to', 1)])),
    ...w.str(2, 'doubletest'),
    ...w.bytes(11, w.vinfo('x')),
    ...w.bytes(12, w.vinfo('y')),
  ];
  return w.model(graph);
}

function withTimeout(promise, ms, what) {
  let timer = null;
  const t = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(`${what} did not finish within ${Math.round(ms / 1000)} s`);
      e.timeout = true;
      reject(e);
    }, ms);
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

/** True for a start-up time limit (withTimeout), as opposed to a definite failure. */
export function isStartTimeout(err) {
  return !!err && (err.timeout === true || /did not finish within/i.test(String(err?.message || '')));
}

/** variant id -> Promise<Uint8Array> of its runtime .wasm (kept only while the variant starts) */
const binaries = new Map();

/**
 * Download a bundle's runtime .wasm (handed to ORT as env.wasm.wasmBinary, so the start-up limit does not include
 * the download, and a single-threaded retry does not download it again). Gives up only when no data arrives for
 * DOWNLOAD_STALL_MS; transient failures are retried by fetchBytes.
 */
function runtimeBinary(variant) {
  let p = binaries.get(variant.id);
  if (p) return p;
  const url = new URL(variant.runtime.replace(/\.mjs$/, '.wasm'), VENDOR_DIR).href;
  p = (async () => {
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    const arm = () => {
      if (!ac) return;
      clearTimeout(timer);
      timer = setTimeout(() => ac.abort(), DOWNLOAD_STALL_MS);
    };
    arm();
    try {
      // cache: false — the browser's HTTP cache keeps it; no second copy in Cache Storage
      return await fetchBytes(url, { signal: ac?.signal, onProgress: arm, cache: false });
    } catch (err) {
      if (ac?.signal.aborted) throw new Error(`${fileName(url)} stopped downloading (no data for ${Math.round(DOWNLOAD_STALL_MS / 1000)} s)`);
      throw new Error(`The AI voice engine (onnxruntime-web) could not be downloaded: ${err?.message || err}`);
    } finally {
      clearTimeout(timer);
    }
  })();
  p.catch(() => {
    if (binaries.get(variant.id) === p) binaries.delete(variant.id);
  });
  binaries.set(variant.id, p);
  return p;
}

/** Create and run the tiny model on `eps`; throws when the runtime or the device does not work. */
async function selfTest(ort, eps) {
  const s = await ort.InferenceSession.create(tinyAddModel(), testOptions(eps));
  try {
    const out = await s.run({ x: new ort.Tensor('float32', Float32Array.from([1, 2, 3, 4]), [4]) }, runOptions());
    const y = out?.y?.data;
    if (!y || y[0] !== 2 || y[3] !== 8) throw new Error('wrong results');
  } finally {
    try {
      await s.release?.();
    } catch {
      /* ignore */
    }
  }
}

/** True when the bundle runs float64 Cast / Mul on its CPU (WASM) EP. */
async function doubleTest(ort) {
  let s = null;
  try {
    s = await ort.InferenceSession.create(tinyDoubleModel(), testOptions(['wasm']));
    const out = await s.run({ x: new ort.Tensor('float32', Float32Array.from([1.5, -2]), [2]) }, runOptions());
    const y = out?.y?.data;
    return !!y && y[0] === 2.25 && y[1] === 4;
  } catch {
    return false;
  } finally {
    try {
      await s?.release?.();
    } catch {
      /* ignore */
    }
  }
}

/** Whether an ORT instance has the float64 CPU kernels (checked once per instance). */
export async function bundleHasDoubles(ort) {
  return hasDoubles(ort);
}

async function hasDoubles(ort) {
  const c = caps.get(ort);
  if (!c) return doubleTest(ort);
  if (c.doubles === undefined || c.doubles === null) {
    c.doubles = doubleTest(ort).then((ok) => {
      c.doubles = ok;
      state.doubles[c.variant] = ok;
      return ok;
    });
  }
  return c.doubles;
}

/**
 * Start ORT's threaded runtime from a blob: URL. Under COEP require-corp, a dedicated worker started from a
 * plain URL needs a COEP header on that script's response (Chrome blocks it otherwise, measured), and ORT
 * starts its WASM threads from its runtime .mjs; workers started from a blob: URL inherit the page's policy.
 * (ORT does the same itself for cross-origin runtimes, which is why only the same-origin case failed.)
 */
async function threadedPaths(variant) {
  const mjs = new URL(variant.runtime, VENDOR_DIR).href;
  const wasm = mjs.replace(/\.mjs$/, '.wasm');
  if (typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') return VENDOR_DIR.href;
  let text;
  try {
    text = await fetchText(mjs); // transient failures retried
  } catch (err) {
    throw new Error(`${variant.runtime} could not be downloaded: ${err?.message || err}`);
  }
  const blob = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  return { mjs: blob, wasm };
}

async function importBuild(variant, query = '') {
  let mod;
  try {
    mod = await import(new URL(variant.js + query, VENDOR_DIR).href);
  } catch (err) {
    throw new Error(`The AI voice engine (onnxruntime-web) could not be loaded: ${err?.message || err}`);
  }
  const ort = mod.default && mod.default.InferenceSession ? mod.default : mod;
  if (!ort?.InferenceSession) throw new Error('The AI voice engine (onnxruntime-web) is incomplete.');
  return ort;
}

async function configure(ort, variant, threads, binary = null) {
  const env = ort.env;
  if (env?.wasm) {
    env.wasm.numThreads = threads;
    // absolute URLs from import.meta.url: the runtime loads from the app's origin even when the app is embedded
    // in a page of another origin
    env.wasm.wasmPaths = threads > 1 ? await threadedPaths(variant) : VENDOR_DIR.href;
    // the runtime .wasm downloaded beforehand (runtimeBinary): ORT compiles these bytes instead of fetching it
    if (binary) env.wasm.wasmBinary = binary;
    env.wasm.proxy = false; // already off the main thread in the render worker
  }
  if (variant.gpu && env?.webgpu) {
    try {
      env.webgpu.powerPreference = 'high-performance';
    } catch {
      /* read-only in some builds */
    }
  }
  if (env) env.logLevel = 'error';
}

function threadCount(numThreads) {
  if (!state.threads) {
    const n = Number(numThreads);
    state.threads = Number.isFinite(n) && n >= 1 ? Math.floor(n) : defaultThreads();
    if (globalThis.crossOriginIsolated !== true) state.threads = 1;
  }
  return state.threads;
}

function registerInstance(ort, id) {
  if (!caps.has(ort)) caps.set(ort, { variant: id, doubles: null });
  if (!state.variants.includes(id)) state.variants.push(id);
  state.loaded = true;
}

/**
 * A start that missed SELF_TEST_MS but succeeded afterwards (a busy machine): its instance replaces the fallback
 * for every session created from now on (sessions already made keep their instance until they are released).
 * WebGPU bundle: the WebGPU build becomes usable (loadOrt({ webgpu: true }) resolves again). Threaded WASM: the
 * single-threaded stand-in is replaced by the threaded instance.
 */
function lateStart(id, ort, threads = 0) {
  const v = VARIANTS[id];
  registerInstance(ort, id);
  const done = Promise.resolve(ort);
  variantPromises.set(id, done);
  if (v.gpu) {
    if (state.gpuReady) return;
    state.gpuReady = true;
    state.gpuError = null;
    state.gpuLate = true;
    state.variant = v.js;
    if (!state.builds.includes('webgpu')) state.builds.push('webgpu');
    ortPromises.set('webgpu', done);
    console.info(`[cantora] onnxruntime-web: WebGPU (${v.js}) started late; used from the next phrase on`);
  } else {
    state.threads = threads;
    state.threadError = `${state.threadError || 'slow start'} (started late: ${threads} threads from the next model on)`;
    ortPromises.set('wasm', done);
    console.info(`[cantora] onnxruntime-web: ${threads} WASM threads started late; used for models loaded from now on`);
  }
}

/**
 * Load one bundle (once per thread): download its runtime .wasm (no time limit, DOWNLOAD_STALL_MS without data),
 * import, configure and self test it (on WebGPU for the GPU bundles; SELF_TEST_MS). A GPU bundle that misses the
 * limit rejects with a start timeout (isStartTimeout) and keeps starting in the background (lateStart). The plain
 * WASM bundle with threads that miss the limit (or fail) starts a single-threaded instance alongside and uses
 * whichever is ready first; a threaded instance that becomes ready later takes over (lateStart). One thread has
 * no time limit (nothing in it can hang; a busy machine is only slow).
 */
function loadVariant(id, numThreads) {
  let p = variantPromises.get(id);
  if (p) return p;
  const v = VARIANTS[id];
  p = (async () => {
    if (!v) throw new Error(`Unknown onnxruntime-web bundle "${id}"`);
    const threads = threadCount(numThreads);
    const binary = await runtimeBinary(v);
    let ort = await importBuild(v);
    const started = (o, n, eps) => (async () => {
      await configure(o, v, n, binary);
      await selfTest(o, eps);
      return o;
    })();
    if (v.gpu) {
      const run = started(ort, threads, ['webgpu']);
      try {
        await withTimeout(run, SELF_TEST_MS, 'Starting the AI voice engine');
      } catch (err) {
        if (isStartTimeout(err)) {
          state.gpuStarting++;
          run.then((o) => {
            state.gpuStarting--;
            lateStart(id, o);
          }, (e) => {
            state.gpuStarting--;
            state.gpuError = `${state.gpuError || ''}; then failed: ${e?.message || e}`.replace(/^; /, '');
          });
        }
        throw err;
      }
    } else if (threads <= 1) {
      try {
        await started(ort, 1, ['wasm']);
      } catch (err) {
        throw new Error(`The AI voice engine (onnxruntime-web) could not start: ${err?.message || err}`);
      }
    } else {
      const threaded = started(ort, threads, ['wasm']);
      try {
        await withTimeout(threaded, SELF_TEST_MS, 'Starting the AI voice engine');
      } catch (err) {
        const msg = String(err?.message || err);
        state.threadError = msg;
        console.warn(`[cantora] onnxruntime-web: ${threads} threads ${isStartTimeout(err) ? 'are slow to start' : 'failed'} (${msg}); starting a single-threaded engine alongside`);
        // a fresh module instance (an ORT instance initialises once), single-threaded, from the same bytes
        const single = importBuild(v, '?threads=1').then((o) => started(o, 1, ['wasm']));
        // whichever is ready first; the single-threaded one failing ends the wait (a hung threaded start never settles)
        let first;
        try {
          first = await new Promise((resolve, reject) => {
            threaded.then((o) => resolve({ o, n: threads }), () => {});
            single.then((o) => resolve({ o, n: 1 }), reject);
          });
        } catch (why) {
          throw new Error(`The AI voice engine (onnxruntime-web) could not start: ${why?.message || why}`);
        }
        ort = first.o;
        state.threads = first.n;
        if (first.n > 1) state.threadError = `${msg} (started late: ${threads} threads in use)`;
        else {
          console.warn(`[cantora] onnxruntime-web: using 1 thread for now; AI voices render several times slower until ${threads} threads start`);
          threaded.then((o) => lateStart(id, o, threads), () => {});
        }
      }
    }
    registerInstance(ort, id);
    binaries.delete(id); // ORT has compiled the bytes
    return ort;
  })();
  p.catch(() => {
    binaries.delete(id);
    // a GPU bundle that failed stays failed (do not retry an unusable GPU on every phrase; a slow one replaces
    // this rejection itself when it starts, lateStart); WASM may retry
    if (!v?.gpu && variantPromises.get(id) === p) variantPromises.delete(id);
  });
  variantPromises.set(id, p);
  return p;
}

/** The variant id of a loaded ORT instance ('wasm' | 'webgpu' | 'jsep'), or null. */
export function ortVariant(ort) {
  return caps.get(ort)?.variant || null;
}

/**
 * Load onnxruntime-web (once per thread and build) and check it with a tiny model. The first call decides the
 * thread count (up to 4 when cross-origin isolated). If the threaded runtime does not start, a fresh
 * single-threaded instance is used instead. The WebGPU build is the first bundle of GPU_ORDER that passes its
 * self test on the WebGPU EP (adapter, device and runtime files present); when none does it rejects (cached for
 * the thread's lifetime) and callers use the WASM build.
 * @param {{ webgpu?: boolean, numThreads?: number }} [opts]
 * @returns {Promise<any>} the ort namespace (InferenceSession, Tensor, env)
 */
export function loadOrt(opts = {}) {
  const build = opts.webgpu && hasWebGpu() ? 'webgpu' : 'wasm';
  let p = ortPromises.get(build);
  if (p) return p;
  p = (async () => {
    let ort = null;
    if (build === 'webgpu') {
      const errors = [];
      let slow = false;
      state.gpuStarting++;
      for (const id of gpuOrder()) {
        try {
          ort = await loadVariant(id, opts.numThreads);
          state.variant = VARIANTS[id].js;
          state.gpuReady = true;
          break;
        } catch (err) {
          errors.push(`${VARIANTS[id].js}: ${err?.message || err}`);
          // slow, not broken: it keeps starting (lateStart); starting the next bundle too would only add load
          if (isStartTimeout(err)) {
            slow = true;
            break;
          }
        }
      }
      state.gpuStarting--;
      if (!ort) {
        state.gpuError = errors.join('; ');
        const e = new Error(`WebGPU is not usable here${slow ? ' yet' : ''} (${state.gpuError}).`);
        if (slow) e.timeout = true;
        throw e;
      }
    } else {
      ort = await loadVariant('wasm', opts.numThreads);
    }
    state.build = state.build || build;
    if (!state.builds.includes(build)) state.builds.push(build);
    return ort;
  })();
  p.catch((err) => {
    // keep the rejection: do not retry an unusable GPU on every phrase (a slow one that starts later replaces it,
    // see lateStart)
    if (build === 'webgpu') return;
    state.error = String(err?.message || err);
    if (ortPromises.get(build) === p) ortPromises.delete(build);
  });
  ortPromises.set(build, p);
  return p;
}

/** True when the WebGPU build failed its self test in this thread (then only WASM is used). */
export function webGpuFailed() {
  return !!state.gpuError;
}

/**
 * 'ready' | 'starting' (a start that missed SELF_TEST_MS is still running; WASM meanwhile) | 'failed' | 'unused'
 * (not requested yet) | 'none' (no navigator.gpu in this thread): the WebGPU build of this thread.
 */
export function webGpuState() {
  if (!hasWebGpu()) return 'none';
  if (state.gpuReady) return 'ready';
  if (state.gpuStarting > 0) return 'starting';
  return ortPromises.has('webgpu') ? 'failed' : 'unused';
}

function friendlyOrtError(err, url) {
  const msg = String(err?.message || err || 'unknown error');
  if (/allocation failed|out of memory|Aborted\(\)|memory access out of bounds|RangeError/i.test(msg)) {
    return `The AI model "${fileName(url)}" did not fit into memory (${msg}). Close other tabs or AI voices and try again.`;
  }
  if (/Could not find an implementation|NOT_IMPLEMENTED|not implemented/i.test(msg)) {
    return `The AI model "${fileName(url)}" uses an operation this browser's AI engine cannot run (${msg}).`;
  }
  if (/protobuf|parse|invalid model|Failed to load model/i.test(msg)) {
    return `The AI model "${fileName(url)}" could not be opened (${msg}). The file may be incomplete or damaged.`;
  }
  return `The AI model "${fileName(url)}" could not be loaded: ${msg}`;
}

/** Errors that mean "this bundle lacks a kernel", worth a retry on the plain WASM bundle. */
export function isMissingKernelError(err) {
  return /Could not find an implementation|NOT_IMPLEMENTED|not implemented for|is not supported/i.test(String(err?.message || err || ''));
}

/** Content digest of model bytes (64-bit hash + size). */
export function modelDigest(bytes) {
  const [a, b] = hashBytes(bytes);
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}:${bytes.byteLength}`;
}

function sessionKey(href, build, gpu) {
  if (gpu) return `${href}#webgpu`;
  return build === 'webgpu' ? `${href}#cpu@webgpu` : href;
}

/** What the model scan found for a URL (null before its first load in this thread). */
export function modelInfo(url) {
  const f = features.get(String(url));
  return f ? { double: f.double, scan: f.scan } : null;
}

function featuresOf(href, bytes) {
  let f = features.get(href);
  if (f && f.size === bytes.byteLength) return f;
  const scan = scanModel(bytes);
  f = { double: needsDouble(scan), scan: scanSummary(scan), size: bytes.byteLength, digest: null };
  features.set(href, f);
  return f;
}

/**
 * Where a model runs: the requested build, unless it computes in float64 and that build lacks the float64
 * kernels; then another WebGPU bundle with them (JSEP; only with `altGpu`, i.e. for models whose GPU output the
 * caller checks: JSEP returned wrong mel spectrograms for some acoustic models, measured) or the plain WASM
 * bundle (CPU).
 * @returns {Promise<{ ort, variant: string, gpu: boolean, routed: boolean }>}
 */
async function routeFor(build, gpu, feats, numThreads, altGpu = false) {
  const main = await loadOrt({ webgpu: build === 'webgpu', numThreads });
  const variant = ortVariant(main) || (build === 'webgpu' ? 'webgpu' : 'wasm');
  if (!feats?.double || variant === 'wasm' || (await hasDoubles(main))) return { ort: main, variant, gpu, routed: false };
  if (gpu && altGpu) {
    for (const id of [...new Set([...gpuOrder(), ...GPU_ORDER])]) {
      if (id === variant) continue;
      try {
        const o = await loadVariant(id, numThreads);
        if (await hasDoubles(o)) return { ort: o, variant: id, gpu: true, routed: true };
      } catch {
        /* not vendored / not usable */
      }
    }
  }
  const w = await loadOrt({ webgpu: false, numThreads });
  return { ort: w, variant: 'wasm', gpu: false, routed: true };
}

function coreKey(variant, gpu, id) {
  return `${variant}|${gpu ? 1 : 0}|${id}`;
}

function registerCore(core, ckey) {
  cores.set(ckey, core);
  if (!core.ckeys.includes(ckey)) core.ckeys.push(ckey);
}

function dropCore(core) {
  for (const k of core.ckeys) if (cores.get(k) === core) cores.delete(k);
}

/**
 * An InferenceSession for a model URL (cached by URL, build and device). Created from the fetched original bytes.
 * @param {string} url absolute URL of the .onnx file
 * @param {{ webgpu?: boolean, build?: 'wasm'|'webgpu', dedupe?: boolean, signal?: AbortSignal, onProgress?: Function,
 *   sessionOptions?: object, numThreads?: number, altGpu?: boolean }} [opts]  altGpu: a float64 model may use
 *   another WebGPU bundle (see routeFor)
 */
export function getSession(url, opts = {}) {
  const href = String(url);
  const wantGpu = !!opts.webgpu && hasWebGpu();
  const build = wantGpu || (opts.build === 'webgpu' && hasWebGpu()) ? 'webgpu' : 'wasm';
  const key = sessionKey(href, build, wantGpu);
  const hit = sessions.get(key);
  if (hit) {
    if (hit.core) hit.core.lastUsed = Date.now();
    return hit.promise;
  }
  const entry = { url: href, key, build, gpu: wantGpu, promise: null, core: null };
  const attach = (core) => {
    core.refs.add(key);
    core.lastUsed = Date.now();
    entry.core = core;
    entry.gpu = core.gpu;
    return core.promise;
  };
  entry.promise = (async () => {
    // a model loaded before in this thread: its route (and digest) is known without downloading it again
    let feats = features.get(href) || null;
    let route = feats ? await routeFor(build, wantGpu, feats, opts.numThreads, !!opts.altGpu) : null;
    if (route) {
      const known = cores.get(coreKey(route.variant, route.gpu, href)) || (opts.dedupe && feats.digest ? cores.get(coreKey(route.variant, route.gpu, `#${feats.digest}`)) : null);
      if (known && known.refs.size) return attach(known);
    }
    let bytes = await fetchBytes(href, { signal: opts.signal, onProgress: opts.onProgress });
    if (!feats || feats.size !== bytes.byteLength) {
      feats = featuresOf(href, bytes);
      route = await routeFor(build, wantGpu, feats, opts.numThreads, !!opts.altGpu);
    }
    if (opts.dedupe && !feats.digest) feats.digest = modelDigest(bytes);
    {
      const known = cores.get(coreKey(route.variant, route.gpu, href)) || (opts.dedupe ? cores.get(coreKey(route.variant, route.gpu, `#${feats.digest}`)) : null);
      if (known && known.refs.size) {
        // identical file already loaded (or loading) under another URL / request: share its session
        bytes = null;
        return attach(known);
      }
    }
    if (route.routed) {
      const note = `${fileName(href)}: float64 model -> ${route.variant}${route.gpu ? ' (WebGPU)' : ' (CPU)'}`;
      if (!state.routed.includes(note)) state.routed.push(note);
    }
    const core = {
      promise: null, session: null, bytes: bytes.byteLength, digest: opts.dedupe ? feats.digest : null, refs: new Set([key]),
      lastUsed: Date.now(), gpu: route.gpu, variant: route.variant, ckeys: [],
    };
    entry.core = core;
    entry.gpu = core.gpu;
    registerCore(core, coreKey(route.variant, route.gpu, href));
    if (core.digest) registerCore(core, coreKey(route.variant, route.gpu, `#${core.digest}`));
    core.promise = (async () => {
      const so = (gpu) => ({
        executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'],
        ...SESSION_OPTIONS,
        ...(opts.sessionOptions || {}),
      });
      let ort = route.ort;
      try {
        let s;
        try {
          s = await ort.InferenceSession.create(bytes, so(core.gpu));
        } catch (err) {
          if (core.variant === 'wasm' || !isMissingKernelError(err)) throw err;
          // this bundle lacks a kernel the model needs (a float64 op the scan did not catch, ...): plain WASM, CPU
          ort = await loadOrt({ webgpu: false, numThreads: opts.numThreads });
          s = await ort.InferenceSession.create(bytes, so(false));
          const note = `${fileName(href)}: ${core.variant} lacks a kernel -> wasm (CPU)`;
          if (!state.routed.includes(note)) state.routed.push(note);
          core.variant = 'wasm';
          core.gpu = false;
          entry.gpu = false;
          registerCore(core, coreKey('wasm', false, href));
        }
        core.session = s;
        owners.set(s, { ort, variant: core.variant, gpu: core.gpu });
        return s;
      } catch (err) {
        if (core.gpu) state.gpuError = String(err?.message || err);
        throw new Error(friendlyOrtError(err, href));
      } finally {
        bytes = null;
      }
    })();
    core.promise.catch(() => dropCore(core));
    return core.promise;
  })();
  entry.promise.catch(() => {
    if (sessions.get(key) === entry) sessions.delete(key);
    if (entry.core) entry.core.refs.delete(key);
  });
  sessions.set(key, entry);
  return entry.promise;
}

/** The ort namespace (build) that created a session, or null for sessions made elsewhere (test doubles). */
export function sessionOrt(session) {
  return (session && owners.get(session)?.ort) || null;
}

/** 'webgpu' | 'wasm': the device a session made here runs on (null for sessions made elsewhere). */
export function sessionDevice(session) {
  const o = session && owners.get(session);
  return o ? (o.gpu ? 'webgpu' : 'wasm') : null;
}

/** True when a session for this URL is loaded (or loading), in any build. */
export function hasSession(url) {
  const href = String(url);
  return sessions.has(href) || sessions.has(`${href}#webgpu`) || sessions.has(`${href}#cpu@webgpu`);
}

/**
 * Release cached sessions (all, or those whose URL starts with prefix; `device` 'webgpu' | 'wasm' limits it to
 * the sessions on that device). A session shared by several requests or identical files (dedupe) is released
 * when its last one is. Resolves when released.
 * @param {string} [prefix]
 * @param {{ device?: 'webgpu'|'wasm' }} [opts]
 */
export async function releaseSessions(prefix, opts = {}) {
  const jobs = [];
  for (const [key, entry] of [...sessions]) {
    if (prefix && !entry.url.startsWith(String(prefix))) continue;
    if (opts?.device && (entry.gpu ? 'webgpu' : 'wasm') !== opts.device) continue;
    sessions.delete(key);
    jobs.push(entry.promise.then(() => {
      const core = entry.core;
      if (!core) return undefined;
      core.refs.delete(key);
      if (core.refs.size) return undefined;
      dropCore(core);
      const s = core.session;
      if (!s) return undefined;
      const q = queues.get(s) || Promise.resolve();
      return q.catch(() => {}).then(() => s.release?.());
    }).catch(() => {}));
  }
  await Promise.all(jobs);
}

/** Loaded sessions: [{ url, bytes, lastUsed, ready, device, build, variant, shared }]. */
export function sessionList() {
  return [...sessions.values()].map((e) => ({
    url: e.url,
    bytes: e.core?.bytes || 0,
    lastUsed: e.core?.lastUsed || 0,
    ready: !!e.core?.session,
    device: e.gpu ? 'webgpu' : 'wasm',
    build: e.build,
    variant: e.core?.variant || null,
    shared: !!(e.core && e.core.refs.size > 1),
  }));
}

/** ORT status for diagnostics. */
export function ortStatus() {
  return {
    loaded: state.loaded,
    build: state.build,
    builds: state.builds.slice(),
    gpuBundle: state.variant,
    bundles: state.variants.slice(),
    doubles: { ...state.doubles },
    routed: state.routed.slice(),
    threads: state.threads || defaultThreads(),
    crossOriginIsolated: globalThis.crossOriginIsolated === true,
    webgpu: hasWebGpu(),
    gpuState: webGpuState(),
    gpuLate: state.gpuLate,
    gpuError: state.gpuError,
    threadError: state.threadError,
    error: state.error,
    sessions: sessionList(),
  };
}

/**
 * Run a session; runs on the same session are queued (ORT-web does not allow concurrent runs). Sessions made
 * here run with RUN_OPTIONS (errors-only logging) unless the caller passes its own options.
 * @param {any} session
 * @param {Record<string, any>} feeds
 * @param {object|string[]} [opts] run options, or the fetches (output names / a fetch map) as ORT takes them
 */
export function runSession(session, feeds, opts) {
  const prev = queues.get(session) || Promise.resolve();
  const own = owners.has(session);
  const call = () => {
    if (!opts) return own ? session.run(feeds, runOptions()) : session.run(feeds);
    if (!own) return session.run(feeds, opts);
    if (Array.isArray(opts)) return session.run(feeds, opts, runOptions());
    const outs = Array.isArray(session.outputNames) ? session.outputNames : [];
    const fetchMap = Object.keys(opts).some((k) => outs.includes(k));
    return fetchMap ? session.run(feeds, opts, runOptions()) : session.run(feeds, runOptions(opts));
  };
  const p = prev.catch(() => {}).then(call);
  queues.set(session, p.catch(() => {}));
  return p;
}

/** Map<inputName, { type, shape }> from session.inputMetadata (empty when the build has no metadata). */
export function inputInfo(session) {
  const map = new Map();
  try {
    const meta = session?.inputMetadata;
    const names = session?.inputNames || [];
    if (Array.isArray(meta)) {
      meta.forEach((m, i) => {
        const name = m?.name ?? names[i];
        if (name) map.set(name, { type: m?.type ?? null, shape: m?.shape ?? null });
      });
    } else if (meta && typeof meta === 'object') {
      for (const name of names) if (meta[name]) map.set(name, { type: meta[name].type ?? null, shape: meta[name].dimensions ?? meta[name].shape ?? null });
    }
  } catch {
    /* no metadata */
  }
  return map;
}

const TYPED = {
  float32: Float32Array,
  float64: Float64Array,
  int32: Int32Array,
  int64: typeof BigInt64Array !== 'undefined' ? BigInt64Array : null,
  uint8: Uint8Array,
  int8: Int8Array,
  int16: Int16Array,
  uint16: Uint16Array,
  bool: Uint8Array,
};

/**
 * Build an ort.Tensor of `type` from numbers / booleans / typed arrays (converted as needed).
 * @param {any} ort
 * @param {'float32'|'int64'|'int32'|'bool'|string} type
 * @param {ArrayLike<number|bigint|boolean>} data
 * @param {number[]} dims
 */
export function makeTensor(ort, type, data, dims) {
  const T = TYPED[type];
  if (!T) throw new Error(`Unsupported tensor type ${type}`);
  let arr;
  if (data instanceof T && type !== 'bool') arr = data;
  else {
    const n = data.length;
    arr = new T(n);
    if (type === 'int64') for (let i = 0; i < n; i++) arr[i] = BigInt(Math.round(Number(data[i]) || 0));
    else if (type === 'bool') for (let i = 0; i < n; i++) arr[i] = data[i] ? 1 : 0;
    else if (type === 'int32' || type === 'int8' || type === 'int16' || type === 'uint8' || type === 'uint16') for (let i = 0; i < n; i++) arr[i] = Math.round(Number(data[i]) || 0);
    else for (let i = 0; i < n; i++) arr[i] = Number(data[i]) || 0;
  }
  return new ort.Tensor(type, arr, dims);
}

/** Number[] from an output tensor (int64 BigInts converted). */
export function tensorToArray(t) {
  const d = t?.data;
  if (!d) return [];
  if (typeof BigInt64Array !== 'undefined' && (d instanceof BigInt64Array || d instanceof BigUint64Array)) return Array.from(d, Number);
  return Array.from(d);
}
