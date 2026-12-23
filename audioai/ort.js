// (1.1.15) audioai: the ONNX Runtime Web loader of the AI models for Extract Notes from Audio (GAME, RMVPE; the
// lead points Transformers.js at the same runtime for Whisper). The same idea as websing/synth/diffsinger/ort.js,
// kept small: the vendored 1.30 files in vendor/onnxruntime-web/, found next to this module (import.meta.url).
//
//   const ort = await loadOrt({ webgpu?, numThreads?, proxy? })   the ort module: the WebGPU bundle (after a tiny
//                                                  self test on the GPU; rejects where WebGPU does not work) or
//                                                  the WASM (CPU) bundle. One instance of each per thread.
//   const s = await createSession(src, { webgpu?, numThreads?, proxy?, sessionOptions?, signal? })
//                                                  src = model bytes (Uint8Array / ArrayBuffer) or a URL. WebGPU
//                                                  first where it works (webgpu: false = CPU only), else WASM;
//                                                  a model the GPU bundle cannot load is loaded on WASM.
//     s.device       'webgpu' | 'wasm'             what this session really runs on (also sessionDevice(s))
//     s.ort          the ort module that owns it   s.session = the InferenceSession, s.inputNames, s.outputNames
//     s.tensor(type, data, dims)                   a tensor of that module
//     await s.run({ name: tensor | [type, data, dims] })   runs one after the other (ORT Web needs that)
//     await s.release()
//   hasWebGpu(), ortStatus(), ortModule(kind?)     ortModule() = the module loaded last ('webgpu' | 'wasm' to pick)
//
// In a page the WASM bundle runs in ORT's own worker (env.wasm.proxy), so a long CPU run never freezes the
// window; the worker takes the buffers it is given, so a proxied session copies its feeds, and model bytes handed
// to createSession are used up (hand over a fresh copy, or a URL). In a worker and in Node it runs in place. More
// than one WASM thread needs a cross-origin isolated page (SharedArrayBuffer); Node runs one thread (ORT Web's
// threaded start-up fetches its files, which Node cannot do from disk). The WebGPU bundle never runs proxied:
// the GPU work is asynchronous anyway.
//
// Measured in Chromium (2026-12, 12 cores, cross-origin isolated): GAME's three big models load and give the same
// notes on WebGPU; RMVPE does not load in the WebGPU bundle ("Provider type for Cast node ... is not set") and
// runs on WASM. 4 WASM threads are the limit on purpose: 8 were several times slower.

const VENDOR = new URL('./vendor/onnxruntime-web/', import.meta.url);
const BUNDLES = Object.freeze({ wasm: 'ort.wasm.min.mjs', webgpu: 'ort.webgpu.min.mjs' });

/** Node (tests): no document and no worker scope. An Electron page has a document. */
const IS_NODE = typeof document === 'undefined' && typeof WorkerGlobalScope === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;
const IN_PAGE = typeof document !== 'undefined' && typeof Worker === 'function';

/** Errors only: ORT Web prints a warning for every node the GPU does not take otherwise. */
const LOG = Object.freeze({ logSeverityLevel: 3, logVerbosityLevel: 0 });
const SESSION_OPTIONS = Object.freeze({ graphOptimizationLevel: 'all', executionMode: 'sequential', ...LOG });
/** Longest wait for a bundle's start (compile, threads, the self test): threads that cannot start hang. */
const START_MS = 45000;

const state = { wasm: null, webgpu: null, threads: 0, proxy: false, gpuError: null, wasmError: null, last: null };
const loads = new Map(); // 'wasm' | 'webgpu' -> Promise<ort>
const owners = new WeakMap(); // InferenceSession -> wrapper

export function hasWebGpu() {
  try {
    return !IS_NODE && !!globalThis.navigator?.gpu;
  } catch {
    return false;
  }
}

/** What was loaded: { wasm, webgpu (true when loaded), threads, proxy, gpuError, wasmError }. */
export function ortStatus() {
  return { wasm: !!state.wasm, webgpu: !!state.webgpu, threads: state.threads, proxy: state.proxy, gpuError: state.gpuError, wasmError: state.wasmError };
}

/** The ort module already loaded ('webgpu' | 'wasm', default: the one loaded last), or null. */
export function ortModule(kind) {
  return kind ? state[kind] : state.last;
}

function defaultThreads() {
  if (IS_NODE || globalThis.crossOriginIsolated !== true) return 1;
  const n = Number(globalThis.navigator?.hardwareConcurrency) || 1;
  return Math.max(1, Math.min(4, n));
}

function withTimeout(promise, ms, what) {
  let timer = null;
  const t = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(what + ' did not start within ' + Math.round(ms / 1000) + ' s')), ms);
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

/** y = x + x on float32 [N]: an ONNX model of a few bytes for the start-up self test. */
function tinyAddModel() {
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
  const vinfo = (name) => [...str(1, name), ...bytes(2, bytes(1, [...int(1, 1), ...bytes(2, bytes(1, str(2, 'N')))]))];
  const node = [...str(1, 'x'), ...str(1, 'x'), ...str(2, 'y'), ...str(4, 'Add')];
  const graph = [...bytes(1, node), ...str(2, 'selftest'), ...bytes(11, vinfo('x')), ...bytes(12, vinfo('y'))];
  return new Uint8Array([...int(1, 7), ...bytes(7, graph), ...bytes(8, int(2, 13))]);
}

/** Create and run the tiny model on `eps`; throws when the runtime or the device does not work. */
async function selfTest(ort, eps) {
  const s = await ort.InferenceSession.create(tinyAddModel(), { executionProviders: eps, ...LOG });
  try {
    const out = await s.run({ x: new ort.Tensor('float32', Float32Array.from([1, 2, 3, 4]), [4]) }, { ...LOG });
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

/** Import a bundle as a fresh instance (a query makes a second one after a start that failed). */
async function importBundle(kind, attempt) {
  const url = new URL(BUNDLES[kind] + (attempt ? '?try=' + attempt : ''), VENDOR).href;
  const mod = await import(url);
  const ort = mod.default && mod.default.InferenceSession ? mod.default : mod;
  if (!ort?.InferenceSession) throw new Error('ONNX Runtime Web is incomplete.');
  return ort;
}

/**
 * Threads inside ORT's own worker (proxy) only start when the runtime .mjs comes from a blob: URL: with its
 * plain URL the start hangs (measured in Chromium 2026-12, cross-origin isolated; the same trick as websing's
 * loader, whose reason is the COEP rule for worker scripts).
 */
async function blobPaths(runtime) {
  const mjs = new URL(runtime, VENDOR).href;
  const text = await (await fetch(mjs)).text();
  return { mjs: URL.createObjectURL(new Blob([text], { type: 'text/javascript' })), wasm: mjs.replace(/\.mjs$/, '.wasm') };
}

async function configure(ort, threads, proxy) {
  const w = ort.env.wasm;
  w.numThreads = threads;
  w.proxy = proxy;
  // Node finds the files next to the bundle by itself (from disk); a page gets absolute URLs, so they load from
  // the app's own origin wherever the page sits
  if (!IS_NODE) w.wasmPaths = threads > 1 && proxy ? await blobPaths('ort-wasm-simd-threaded.mjs') : VENDOR.href;
  ort.env.logLevel = 'error';
}

async function startWasm(opts) {
  const threads = Math.max(1, Math.floor(Number(opts.numThreads) || defaultThreads()));
  const proxy = opts.proxy === undefined ? IN_PAGE : !!opts.proxy && IN_PAGE;
  // each try is a fresh instance: a start that failed cannot be repeated in the same one
  const tries = [{ threads: IS_NODE || globalThis.crossOriginIsolated !== true ? 1 : threads, proxy }];
  if (tries[0].threads > 1) tries.push({ threads: 1, proxy });
  if (proxy) tries.push({ threads: 1, proxy: false });
  let last = null;
  for (let i = 0; i < tries.length; i++) {
    try {
      const ort = await importBundle('wasm', i);
      await configure(ort, tries[i].threads, tries[i].proxy);
      await withTimeout(selfTest(ort, ['wasm']), START_MS, 'ONNX Runtime Web');
      state.wasm = ort;
      state.threads = tries[i].threads;
      state.proxy = tries[i].proxy;
      state.wasmError = last ? String(last?.message || last) : null;
      return ort;
    } catch (err) {
      last = err;
    }
  }
  state.wasmError = String(last?.message || last);
  throw new Error('ONNX Runtime Web could not start: ' + (last?.message || last));
}

async function startWebGpu(opts) {
  try {
    if (!hasWebGpu()) throw new Error('This device has no WebGPU.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('WebGPU found no graphics adapter.');
    const threads = Math.max(1, Math.floor(Number(opts.numThreads) || defaultThreads()));
    const tries = globalThis.crossOriginIsolated === true && threads > 1 ? [threads, 1] : [1];
    let last = null;
    for (let i = 0; i < tries.length; i++) {
      try {
        const ort = await importBundle('webgpu', i);
        await configure(ort, tries[i], false);
        try {
          ort.env.webgpu.powerPreference = 'high-performance';
        } catch {
          /* read-only in some builds */
        }
        await withTimeout(selfTest(ort, ['webgpu']), START_MS, 'WebGPU');
        state.webgpu = ort;
        state.gpuError = null;
        return ort;
      } catch (err) {
        last = err;
      }
    }
    throw last;
  } catch (err) {
    state.gpuError = String(err?.message || err);
    throw err;
  }
}

/**
 * The ort module. { webgpu: true } = the WebGPU bundle (rejects where WebGPU does not work: ask again without it);
 * otherwise the WASM bundle. numThreads / proxy count for the first load only.
 */
export function loadOrt(opts = {}) {
  const kind = opts.webgpu ? 'webgpu' : 'wasm';
  let p = loads.get(kind);
  if (!p) {
    p = kind === 'webgpu' ? startWebGpu(opts) : startWasm(opts);
    loads.set(kind, p);
    // a failed CPU start may be tried again (a network hiccup); a failed GPU stays failed for this thread
    if (kind === 'wasm') p.catch(() => loads.get(kind) === p && loads.delete(kind));
  }
  return p.then((ort) => (state.last = ort));
}

function abortError() {
  const e = new Error('Stopped.');
  e.name = 'AbortError';
  return e;
}

/** Model source for ORT: bytes as they are; a URL made absolute (ORT's worker has another base); Node reads files. */
async function modelSource(src) {
  if (src instanceof Uint8Array) return src;
  if (src instanceof ArrayBuffer) return new Uint8Array(src);
  if (ArrayBuffer.isView(src)) return new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
  if (src instanceof URL) src = src.href;
  if (typeof src !== 'string') throw new Error('createSession: the model must be bytes or a URL');
  if (IS_NODE && !/^https?:/i.test(src)) {
    const fs = await import('node:fs/promises');
    const { fileURLToPath } = await import('node:url');
    return new Uint8Array(await fs.readFile(src.startsWith('file:') ? fileURLToPath(src) : src));
  }
  try {
    return new URL(src, globalThis.location?.href).href;
  } catch {
    return src;
  }
}

function wrap(ort, session, device, proxied) {
  let queue = Promise.resolve();
  const tensor = (type, data, dims) => new ort.Tensor(type, data, dims);
  const feed = (v) => {
    const [type, data, dims] = Array.isArray(v) ? v : [v.type, v.data, v.dims];
    // ORT's worker takes the buffers it is sent: a copy goes, the caller keeps its data for the next run
    return tensor(type, proxied && data?.slice ? data.slice() : data, dims);
  };
  const s = {
    ort, session, device, proxied, tensor,
    inputNames: session.inputNames, outputNames: session.outputNames,
    run(feeds) {
      const job = queue.then(() => {
        const f = {};
        for (const name of session.inputNames) if (feeds[name] !== undefined) f[name] = feed(feeds[name]);
        return session.run(f, { ...LOG });
      });
      queue = job.catch(() => {});
      return job;
    },
    async release() {
      try {
        await queue;
        await session.release?.();
      } catch {
        /* ignore */
      }
    },
  };
  owners.set(session, s);
  return s;
}

/**
 * A session for a model: on WebGPU where that works (unless webgpu: false), else on WASM. See the top.
 */
export async function createSession(src, opts = {}) {
  if (opts.signal?.aborted) throw abortError();
  const source = await modelSource(src);
  const extra = opts.sessionOptions || {};
  if (opts.webgpu !== false && hasWebGpu()) {
    let gpu = null;
    try {
      gpu = await loadOrt({ ...opts, webgpu: true });
    } catch {
      /* no usable GPU: WASM below */
    }
    if (gpu) {
      try {
        const session = await gpu.InferenceSession.create(source, { ...SESSION_OPTIONS, ...extra, executionProviders: ['webgpu', 'wasm'] });
        return wrap(gpu, session, 'webgpu', false);
      } catch (err) {
        // e.g. an operator this bundle has no kernel for: the CPU bundle has them all
        state.gpuError = String(err?.message || err);
      }
    }
  }
  if (opts.signal?.aborted) throw abortError();
  const ort = await loadOrt({ ...opts, webgpu: false });
  const session = await ort.InferenceSession.create(source, { ...SESSION_OPTIONS, ...extra, executionProviders: ['wasm'] });
  return wrap(ort, session, 'wasm', state.proxy);
}

/** 'webgpu' | 'wasm' for a session made here (the wrapper or its InferenceSession). */
export function sessionDevice(s) {
  return (s && (s.device || owners.get(s)?.device)) || null;
}
