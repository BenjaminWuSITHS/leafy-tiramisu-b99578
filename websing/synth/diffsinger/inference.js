// (1.1.10) websing: copied from Cantora src/synth/diffsinger/inference.js
// ONNX Runtime helpers for the DiffSinger backend (render worker; no DOM).
//
//   makeTensor(ort, type, data, dims)            int64 / float32 / bool / int32 tensors from plain arrays
//   inputMeta(session, name)                     { type, shape } from session.inputMetadata (ORT >= 1.20)
//   runModel(ort, session, values, label)        builds the feeds from session.inputNames (OpenUtau checks the
//                                                names exactly; so do we), runs, returns { name: { data, dims } }
//   samplingValues(session, { steps, depth, maxDepth })   steps | speedup (+ depth) inputs per the model's
//                                                own declaration (rectified flow vs DDPM, float vs int64 depth)
//   ModelCache                                   per-URL promise cache for phoneme tables / embeddings
//   Residency                                    LRU of loaded banks; releases the ORT sessions of banks that
//                                                were not used recently (memory: one bank is ~0.5-1 GB)
//   hashBytes(view) / feedsKey(session, feeds)   64-bit content hash of typed arrays / of a run's inputs
//   RunMemo + memoRunner(memo, run, salt)        LRU of model outputs keyed by (session, inputs, salt): a
//                                                phrase re-rendered with partly unchanged inputs (a dyn / vol
//                                                edit, an identical linguistic encoder shared by the pitch and
//                                                variance models, a re-render after a cache eviction) skips
//                                                the stages whose inputs did not change

/** Error thrown when a render was cancelled between stages. */
export class CancelledError extends Error {
  constructor() {
    super('Render cancelled');
    this.name = 'CancelledError';
    this.cancelled = true;
  }
}

export function isCancelledError(err) {
  return !!(err && (err.cancelled === true || err.name === 'CancelledError' || err.name === 'AbortError'));
}

function toBigInt64(data) {
  if (data instanceof BigInt64Array) return data;
  const n = data.length;
  const out = new BigInt64Array(n);
  for (let i = 0; i < n; i++) {
    const v = data[i];
    out[i] = typeof v === 'bigint' ? v : BigInt(Math.round(Number(v) || 0));
  }
  return out;
}

function toFloat32(data) {
  if (data instanceof Float32Array) return data;
  const n = data.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = data[i];
    out[i] = typeof v === 'bigint' ? Number(v) : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v);
  }
  return out;
}

function toBool(data) {
  if (data instanceof Uint8Array) return data;
  const n = data.length;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = data[i] ? 1 : 0;
  return out;
}

function toInt32(data) {
  if (data instanceof Int32Array) return data;
  const n = data.length;
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(Number(data[i]) || 0);
  return out;
}

/** Create an ORT tensor of `type` from any array-like (numbers, bigints or booleans). */
export function makeTensor(ort, type, data, dims) {
  let arr;
  switch (type) {
    case 'int64':
      arr = toBigInt64(data);
      break;
    case 'bool':
      arr = toBool(data);
      break;
    case 'int32':
      arr = toInt32(data);
      break;
    case 'float32':
    default:
      type = 'float32';
      arr = toFloat32(data);
      break;
  }
  const size = dims.reduce((a, b) => a * b, 1);
  if (arr.length !== size) throw new Error(`tensor size mismatch (${arr.length} values for shape [${dims.join(', ')}])`);
  return new ort.Tensor(type, arr, dims);
}

const TYPE_ALIASES = {
  'tensor(float)': 'float32', float: 'float32', float32: 'float32',
  'tensor(int64)': 'int64', int64: 'int64',
  'tensor(bool)': 'bool', bool: 'bool',
  'tensor(int32)': 'int32', int32: 'int32',
  'tensor(float16)': 'float16', float16: 'float16',
};

/** { type, shape } of a model input from session.inputMetadata (array or record form), or null. */
export function inputMeta(session, name) {
  const md = session?.inputMetadata;
  if (!md) return null;
  let m = null;
  if (Array.isArray(md)) {
    const i = session.inputNames ? session.inputNames.indexOf(name) : -1;
    m = md.find((x) => x && x.name === name) || (i >= 0 ? md[i] : null);
  } else if (typeof md === 'object') m = md[name] || null;
  if (!m) return null;
  const rawType = m.type ?? m.dataType ?? m.elementType;
  return {
    type: rawType ? TYPE_ALIASES[String(rawType)] || String(rawType) : null,
    shape: Array.isArray(m.shape) ? m.shape : Array.isArray(m.dimensions) ? m.dimensions : null,
  };
}

export function hasInput(session, name) {
  return Array.isArray(session?.inputNames) && session.inputNames.includes(name);
}

/**
 * Run a session with inputs picked by name from `values` ({ name: { type, data, dims, scalar? } }).
 * `ort` is the ort namespace, or a function session -> namespace (the tensors must come from the ORT instance
 * that owns the session: ort.js may place a model in another bundle, see its "Routing" notes).
 * `run(session, feeds)` optionally replaces session.run (ort.js runSession serialises runs per session).
 * Every input the model declares must be present in `values`; extra values are ignored. Numeric types follow
 * the model's metadata when it is known (e.g. a float32 'depth' vs an int64 one). Scalar inputs (steps,
 * speedup, depth) take the model's declared rank ([] or [1]).
 * @returns {Promise<Record<string, { data: any, dims: number[], type: string }>>}
 */
export async function runModel(ort, session, values, label = 'model', run = null) {
  if (!session || typeof session.run !== 'function') throw new Error(`${label}: the model is not loaded.`);
  if (typeof ort === 'function' && !ort.Tensor) ort = ort(session);
  const names = Array.isArray(session.inputNames) ? session.inputNames : Object.keys(values);
  const feeds = {};
  const missing = [];
  for (const name of names) {
    const v = values[name];
    if (!v) {
      missing.push(name);
      continue;
    }
    const meta = inputMeta(session, name);
    let type = v.type;
    if (meta?.type && meta.type !== type && ['float32', 'int64', 'bool', 'int32'].includes(meta.type)) type = meta.type;
    if (meta?.type === 'float16') {
      throw new Error(`${label}: input "${name}" is float16, which this engine does not support yet.`);
    }
    let dims = v.dims;
    if (v.scalar && meta?.shape) dims = meta.shape.length === 0 ? [] : [1];
    try {
      feeds[name] = makeTensor(ort, type, v.data, dims);
    } catch (err) {
      throw new Error(`${label}: bad input "${name}": ${err?.message || err}`);
    }
  }
  if (missing.length) {
    throw new Error(`${label}: the model needs input${missing.length > 1 ? 's' : ''} ${missing.map((s) => `"${s}"`).join(', ')}, which Cantora's DiffSinger engine does not provide.`);
  }
  let results;
  try {
    results = await (typeof run === 'function' ? run(session, feeds) : session.run(feeds));
  } catch (err) {
    const msg = String(err?.message || err);
    throw new Error(`${label} failed: ${msg.length > 400 ? `${msg.slice(0, 400)}…` : msg}`);
  }
  const out = {};
  const outNames = Array.isArray(session.outputNames) && session.outputNames.length ? session.outputNames : Object.keys(results || {});
  for (const name of outNames) {
    const t = results?.[name];
    if (!t) continue;
    out[name] = { data: t.data, dims: Array.from(t.dims || []), type: t.type };
  }
  // release input tensors that own GPU / wasm memory (no-op for CPU tensors)
  for (const k of Object.keys(feeds)) {
    try {
      feeds[k].dispose?.();
    } catch {
      /* ignore */
    }
  }
  return out;
}

/** First output matching one of `names`, else the first output. */
export function pickOutput(outputs, names) {
  for (const n of names) if (outputs[n]) return outputs[n];
  const keys = Object.keys(outputs);
  return keys.length ? outputs[keys[0]] : null;
}

/**
 * Largest speedup <= span / steps that divides 1000 (OpenUtau's DDPM rule uses span = 1000; with shallow
 * diffusion the span is the depth in k-steps, so `steps` stays the number of denoising steps actually run).
 */
export function speedupFor(steps, span = 1000) {
  let s = Math.max(1, Math.floor(Math.max(1, span) / Math.max(1, Math.round(steps))));
  while (s > 1 && 1000 % s !== 0) s--;
  return s;
}

/**
 * Sampling-acceleration inputs for a diffusion / rectified-flow model, from the inputs it declares:
 *   steps  (rectified flow, continuous acceleration)  int64 [1]
 *   speedup (DDPM)                                     int64 [1], divisor of 1000 giving ~`steps` denoising steps
 *   depth  float32 in [0, maxDepth] (reflow) or int64 k-steps out of 1000, a multiple of speedup (DDPM)
 */
export function samplingValues(session, o = {}) {
  const names = Array.isArray(session?.inputNames) ? session.inputNames : [];
  const steps = Math.max(1, Math.round(Number(o.steps) || 10));
  const values = {};
  if (names.includes('steps')) values.steps = { type: 'int64', data: [steps], dims: [1], scalar: true };
  const meta = names.includes('depth') ? inputMeta(session, 'depth') : null;
  const depthType = names.includes('depth') ? meta?.type || (names.includes('speedup') ? 'int64' : 'float32') : null;
  let d = Number.isFinite(Number(o.depth)) ? Number(o.depth) : 1;
  d = Math.max(0, Math.min(1, d));
  const maxDepth = Number(o.maxDepth);
  const intDepth = depthType === 'int64' || depthType === 'int32';
  let k = 1000;
  if (intDepth) {
    k = Math.round(d * 1000);
    if (maxDepth > 1) k = Math.min(k, Math.round(maxDepth));
    else if (maxDepth > 0) k = Math.min(k, Math.round(maxDepth * 1000));
    k = Math.max(1, k);
  }
  let speedup = 1;
  if (names.includes('speedup')) {
    speedup = speedupFor(steps, k);
    values.speedup = { type: 'int64', data: [speedup], dims: [1], scalar: true };
  }
  if (depthType) {
    if (intDepth) {
      k -= k % speedup;
      if (k < speedup) k = speedup;
      values.depth = { type: depthType, data: [k], dims: [1], scalar: true };
    } else {
      if (maxDepth > 0 && maxDepth <= 1) d = Math.min(d, maxDepth);
      values.depth = { type: 'float32', data: [d], dims: [1], scalar: true };
    }
  }
  return values;
}

// ------------------------------------------------------------------ content hashing + run memo

/**
 * 64-bit content hash (two independent 32-bit lanes: murmur3-style and FNV-1a over 32-bit words) of the bytes of a
 * typed array / ArrayBuffer view, continuing from `seed` ([h1, h2]). ~1 ns per word; not cryptographic, but two
 * different model inputs (or model files of the same size) colliding is a ~2^-64 event.
 * @param {ArrayBufferView|ArrayBuffer} view
 * @param {[number, number]} [seed]
 * @returns {[number, number]}
 */
export function hashBytes(view, seed = [0x9747b28c, 0x811c9dc5]) {
  let h1 = seed[0] | 0;
  let h2 = seed[1] | 0;
  let buf = view instanceof ArrayBuffer ? view : view.buffer;
  let off = view instanceof ArrayBuffer ? 0 : view.byteOffset;
  const len = view.byteLength;
  if (off % 4 !== 0) {
    // the hash must not depend on alignment: hash an aligned copy (rare: odd-offset byte views)
    buf = new Uint8Array(buf, off, len).slice().buffer;
    off = 0;
  }
  let i = 0;
  {
    const words = new Uint32Array(buf, off, len >>> 2);
    const n = words.length;
    for (; i < n; i++) {
      const w = words[i];
      let k = Math.imul(w, 0xcc9e2d51);
      k = (k << 15) | (k >>> 17);
      h1 ^= Math.imul(k, 0x1b873593);
      h1 = (h1 << 13) | (h1 >>> 19);
      h1 = (Math.imul(h1, 5) + 0xe6546b64) | 0;
      h2 = Math.imul(h2 ^ w, 0x01000193);
    }
    i = n * 4;
  }
  if (i < len) {
    const bytes = new Uint8Array(buf, off, len);
    for (; i < len; i++) {
      const b = bytes[i];
      h1 = Math.imul(h1 ^ b, 0x5bd1e995);
      h1 ^= h1 >>> 15;
      h2 = Math.imul(h2 ^ b, 0x01000193);
    }
  }
  // finalise (murmur3 fmix32) with the length
  const fmix = (h) => {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  };
  return [fmix(h1 ^ len), fmix(h2 ^ Math.imul(len, 0x9e3779b1))];
}

const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

const sessionIds = new WeakMap();
let nextSessionId = 1;
/** A stable small id per session object (identity, not content). */
export function sessionId(session) {
  if (!session || (typeof session !== 'object' && typeof session !== 'function')) return 0;
  let id = sessionIds.get(session);
  if (!id) {
    id = nextSessionId++;
    sessionIds.set(session, id);
  }
  return id;
}

function viewOf(data) {
  if (ArrayBuffer.isView(data)) return data;
  if (Array.isArray(data)) return Float64Array.from(data, (v) => (typeof v === 'bigint' ? Number(v) : Number(v)));
  return null;
}

/**
 * Cache key of one model run: session identity + `salt` + every feed's name, type, dims and content hash.
 * Returns null when a feed has no hashable data (e.g. a GPU tensor), so the run is not memoised.
 */
export function feedsKey(session, feeds, salt = '') {
  const names = Object.keys(feeds).sort();
  let key = `${sessionId(session)}|${salt}`;
  for (const name of names) {
    const t = feeds[name];
    const v = viewOf(t?.data);
    if (!v) return null;
    const [a, b] = hashBytes(v);
    key += `|${name}:${t.type}:${(t.dims || []).join('x')}:${hex8(a)}${hex8(b)}`;
  }
  return key;
}

function byteSize(results) {
  let n = 0;
  for (const r of Object.values(results)) n += r?.data?.byteLength || (r?.data?.length || 0) * 8;
  return n;
}

function copyResults(results) {
  const out = {};
  for (const [k, r] of Object.entries(results)) {
    const d = r?.data;
    out[k] = { data: d && typeof d.slice === 'function' ? d.slice() : d, dims: Array.from(r?.dims || []), type: r?.type };
  }
  return out;
}

/**
 * LRU of model outputs ({ name: { data, dims, type } }) with a byte budget. Entries are copied in and out, so
 * callers may mutate what they get.
 */
export class RunMemo {
  constructor({ maxBytes = 64 * 1024 * 1024, maxEntries = 512 } = {}) {
    this.maxBytes = maxBytes;
    this.maxEntries = maxEntries;
    this.map = new Map();
    this.bytes = 0;
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    if (key == null) return undefined;
    const e = this.map.get(key);
    if (!e) {
      this.misses++;
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, e);
    this.hits++;
    return copyResults(e.results);
  }

  set(key, results) {
    if (key == null || !results) return;
    const stored = copyResults(results);
    const bytes = byteSize(stored);
    if (bytes > this.maxBytes / 2) return; // one huge output must not flush everything else
    const old = this.map.get(key);
    if (old) {
      this.bytes -= old.bytes;
      this.map.delete(key);
    }
    this.map.set(key, { results: stored, bytes });
    this.bytes += bytes;
    while ((this.bytes > this.maxBytes || this.map.size > this.maxEntries) && this.map.size) {
      const [k, e] = this.map.entries().next().value;
      this.map.delete(k);
      this.bytes -= e.bytes;
    }
  }

  clear() {
    this.map.clear();
    this.bytes = 0;
  }

  get size() {
    return this.map.size;
  }
}

/**
 * Wrap a runner (session, feeds) -> results so identical runs come from `memo`. `salt` separates takes (the
 * render seed): the diffusion models sample noise, so a different seed must give a new result. `onHit(key)`
 * is called for every cache hit. opts.read false: never answer from the memo but still store the outputs (a
 * fresh take, "Clear cache of phrase": the new outputs replace the old ones, so later identical renders reuse
 * the new take); opts.read may also be a function (key) -> boolean. opts.onRun(key) is called for every model
 * run, opts.onStore(key) for every output kept in the memo.
 */
export function memoRunner(memo, run, salt = '', onHit = null, opts = {}) {
  const canRead = typeof opts?.read === 'function' ? opts.read : opts?.read === false ? () => false : () => true;
  const onRun = typeof opts?.onRun === 'function' ? opts.onRun : null;
  const onStore = typeof opts?.onStore === 'function' ? opts.onStore : null;
  return async (session, feeds) => {
    let key = null;
    try {
      key = memo ? feedsKey(session, feeds, salt) : null;
    } catch {
      key = null;
    }
    if (key && canRead(key)) {
      const hit = memo.get(key);
      if (hit) {
        onHit?.(key);
        return hit;
      }
    }
    onRun?.(key);
    const res = await (typeof run === 'function' ? run(session, feeds) : session.run(feeds));
    if (key && res) {
      const plain = {};
      for (const [k, t] of Object.entries(res)) plain[k] = { data: t?.data, dims: Array.from(t?.dims || []), type: t?.type };
      // only CPU-side outputs can be kept (GPU tensors have no .data)
      if (Object.values(plain).every((r) => r.data && typeof r.data.length === 'number')) {
        memo.set(key, plain);
        onStore?.(key);
      }
    }
    return res;
  };
}

// ------------------------------------------------------------------ caches

/** Promise cache keyed by URL (failed loads are not cached). */
export class ModelCache {
  constructor() {
    this.map = new Map();
  }

  get(key, load) {
    let p = this.map.get(key);
    if (p) return p;
    p = Promise.resolve().then(load);
    this.map.set(key, p);
    p.catch(() => {
      if (this.map.get(key) === p) this.map.delete(key);
    });
    return p;
  }

  deletePrefix(prefix) {
    for (const k of [...this.map.keys()]) if (!prefix || k.startsWith(prefix)) this.map.delete(k);
  }

  clear() {
    this.map.clear();
  }
}

/**
 * Loaded-bank residency. touch(bankKey, url) records that a bank uses a session URL; evict() releases the
 * sessions of the least-recently used banks beyond `maxBanks`, and of banks idle for longer than `idleMs`,
 * except URLs still used by a resident bank (shared vocoders).
 */
export class Residency {
  constructor({ maxBanks = 2, idleMs = 10 * 60 * 1000, release = null, now = () => Date.now() } = {}) {
    this.maxBanks = maxBanks;
    this.idleMs = idleMs;
    this.release = release;
    this.now = now;
    this.banks = new Map(); // key -> { urls: Set<string>, last: number }
    this.timer = null;
  }

  touch(bankKey, url) {
    let b = this.banks.get(bankKey);
    if (!b) {
      b = { urls: new Set(), last: this.now() };
      this.banks.set(bankKey, b);
    }
    b.last = this.now();
    if (url) b.urls.add(url);
    // keep Map order = LRU order
    this.banks.delete(bankKey);
    this.banks.set(bankKey, b);
    this._schedule();
  }

  /** Release banks beyond maxBanks (LRU) and idle banks. `keep` is never released. Returns released URLs. */
  evict(keep = null) {
    const now = this.now();
    const victims = [];
    const keys = [...this.banks.keys()];
    const excess = Math.max(0, keys.length - this.maxBanks);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === keep) continue;
      const b = this.banks.get(k);
      if (i < excess || now - b.last > this.idleMs) victims.push(k);
    }
    const released = [];
    for (const k of victims) {
      const b = this.banks.get(k);
      this.banks.delete(k);
      for (const url of b.urls) {
        let shared = false;
        for (const other of this.banks.values()) if (other.urls.has(url)) shared = true;
        if (shared) continue;
        released.push(url);
        try {
          this.release?.(url);
        } catch {
          /* ignore */
        }
      }
    }
    return released;
  }

  releaseAll() {
    const urls = new Set();
    for (const b of this.banks.values()) for (const u of b.urls) urls.add(u);
    this.banks.clear();
    for (const u of urls) {
      try {
        this.release?.(u);
      } catch {
        /* ignore */
      }
    }
    return [...urls];
  }

  _schedule() {
    if (this.timer || !(this.idleMs > 0) || typeof setTimeout !== 'function') return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.evict();
      if (this.banks.size) this._schedule();
    }, Math.min(this.idleMs, 60 * 1000) + 1000);
    this.timer?.unref?.();
  }
}
