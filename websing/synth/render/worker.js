// (1.1.10) websing: copied from Cantora src/synth/render/worker.js
// Render worker (module worker, no DOM). Loads engine backends by bank kind and renders phrases.
//
// Protocol (main -> worker):
//   { type: 'render', id, req, bankKey, bank?, collectCurves? }
//                                                 bank is sent once per worker per bankKey, then cached here;
//                                                 collectCurves true: return the engine's rendered curves too
//   { type: 'cancel', id }
//   { type: 'init', flag }                        flag: Int32Array on a SharedArrayBuffer; the pool stores the id
//                                                 of a cancelled job in flag[0] (seen even mid-synthesis)
//   { type: 'load', kind }                        preload a backend; replies { type: 'loaded', kind, version, error? }
//   { type: 'forget', bankKey?, bankId? }         drop cached banks: one bankKey, every key of one bankId
//                                                 (`${bankId}:…`), or all when both are omitted
// Protocol (worker -> main):
//   { type: 'ready', crossOriginIsolated }
//   { type: 'progress', id, value }               0..1
//   { type: 'done', id, samples, sampleRate, version, curves? }
//                                                 samples (Float32Array) is transferred; curves (only with
//                                                 collectCurves, when the engine has them): the predicted pitch /
//                                                 variance curves, see rendered.js packRenderedCurves (buffers
//                                                 transferred; no mel)
//   { type: 'error', id, message, code? }         code 'NO_BANK': resend with the bank
//   { type: 'cancelled', id }
//
// Backend ctx: { id, signal, isCancelled(), checkpoint() -> Promise<boolean>, progress(v), collectCurves }.
// checkpoint() yields to the event loop (so a 'cancel' message can arrive) and resolves true when the job was
// cancelled. With collectCurves a backend returns { samples, curves } or leaves the curves in its last-render stats
// (backend.stats() / the module's lastRenderStats(), e.g. DiffSinger).
import { BACKEND_MODULES } from '../engines.js';
import { packRenderedCurves, renderedCurveBuffers } from './rendered.js';

const ENGINES_URL = new URL('../engines.js', import.meta.url);
/** @type {Map<string, Promise<any>>} kind -> backend */
const backends = new Map();
/** @type {Map<string, any>} kind -> backend module namespace (lastRenderStats fallback) */
const modules = new Map();
/** @type {Map<string, any>} bankKey -> bank */
const banks = new Map();
/** @type {Map<any, {cancelled: boolean, abort: AbortController|null}>} */
const jobs = new Map();
/** @type {Int32Array|null} shared cancel flag (cross-origin isolated pages only) */
let cancelFlag = null;

/** Fast macrotask yield (a MessageChannel message), falling back to setTimeout. */
const yieldTask = (() => {
  if (typeof MessageChannel === 'function') {
    const ch = new MessageChannel();
    const queue = [];
    ch.port1.onmessage = () => {
      const r = queue.shift();
      if (r) r();
    };
    return () => new Promise((resolve) => {
      queue.push(resolve);
      ch.port2.postMessage(0);
    });
  }
  return () => new Promise((resolve) => setTimeout(resolve, 0));
})();

function flagged(id) {
  if (!cancelFlag) return false;
  try {
    return Atomics.load(cancelFlag, 0) === (id | 0);
  } catch {
    return false;
  }
}

function post(msg, transfer) {
  try {
    if (transfer && transfer.length) self.postMessage(msg, transfer);
    else self.postMessage(msg);
  } catch (err) {
    // e.g. non-cloneable payload: report as an error for that job
    if (msg && msg.id !== undefined && msg.type !== 'error') {
      self.postMessage({ type: 'error', id: msg.id, message: `Could not return the rendered audio: ${err?.message || err}` });
    }
  }
}

function loadBackend(kind) {
  let p = backends.get(kind);
  if (p) return p;
  const rel = BACKEND_MODULES[kind];
  if (!rel) return Promise.resolve(null);
  p = import(new URL(rel, ENGINES_URL).href).then(
    (m) => {
      const b = m.backend || m.default || null;
      if (!b || typeof b.render !== 'function') throw new Error(`Engine "${kind}" has no render() function.`);
      modules.set(kind, m);
      return b;
    },
  );
  // Do not cache failures forever: a later request may succeed (e.g. module added during development).
  p.catch(() => {
    if (backends.get(kind) === p) backends.delete(kind);
  });
  backends.set(kind, p);
  return p;
}

/** The backend's last-render stats (backend.stats(), else the module's lastRenderStats()), or null. */
function statsOf(kind, backend) {
  try {
    if (typeof backend?.stats === 'function') return backend.stats() || null;
    const m = modules.get(kind);
    if (typeof m?.lastRenderStats === 'function') return m.lastRenderStats() || null;
  } catch {
    /* ignore */
  }
  return null;
}

function toFloat32(out) {
  if (out instanceof Float32Array) return out;
  if (out && out.samples instanceof Float32Array) return out.samples;
  if (out && Array.isArray(out.samples)) return Float32Array.from(out.samples);
  if (Array.isArray(out)) return Float32Array.from(out);
  if (out && ArrayBuffer.isView(out)) return Float32Array.from(out);
  return null;
}

function cancelJob(job) {
  if (job.cancelled) return;
  job.cancelled = true;
  try {
    job.abort?.abort();
  } catch {
    /* ignore */
  }
}

async function handleRender(msg) {
  const { id, req } = msg;
  const job = { cancelled: false, abort: typeof AbortController === 'function' ? new AbortController() : null };
  jobs.set(id, job);
  // the shared flag is read on every call, so cancellation is seen inside synchronous synthesis loops
  const isCancelled = () => {
    if (!job.cancelled && flagged(id)) cancelJob(job);
    return job.cancelled;
  };
  try {
    if (!req || typeof req !== 'object') throw new Error('Invalid render request.');
    if (msg.bank) {
      if (msg.bankKey) banks.set(msg.bankKey, msg.bank);
      req.bank = msg.bank;
    } else if (msg.bankKey) {
      const b = banks.get(msg.bankKey);
      if (!b) {
        post({ type: 'error', id, code: 'NO_BANK', message: 'Voicebank data missing in worker.' });
        return;
      }
      req.bank = b;
    }
    let backend;
    try {
      backend = await loadBackend(req.kind);
    } catch (err) {
      throw new Error(`The "${req.kind}" synthesis engine failed to load: ${err?.message || err}`);
    }
    if (!backend) throw new Error(`No synthesis engine is installed for "${req.kind}" voices.`);
    if (isCancelled()) {
      post({ type: 'cancelled', id });
      return;
    }
    let lastProgress = 0;
    const collectCurves = msg.collectCurves === true;
    const ctx = {
      id,
      signal: job.abort ? job.abort.signal : undefined,
      collectCurves,
      isCancelled,
      checkpoint: () => yieldTask().then(isCancelled),
      progress: (value) => {
        const now = Date.now();
        if (now - lastProgress < 80 || isCancelled()) return;
        lastProgress = now;
        const v = Number(value);
        post({ type: 'progress', id, value: Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0 });
      },
    };
    const statsBefore = collectCurves ? statsOf(req.kind, backend) : null;
    const out = await backend.render(req, ctx);
    if (isCancelled()) {
      post({ type: 'cancelled', id });
      return;
    }
    let curves = null;
    if (collectCurves) {
      // stats left over from an earlier render (this one kept none) are not this phrase's curves
      const stats = statsOf(req.kind, backend);
      try {
        curves = packRenderedCurves(out, stats && stats !== statsBefore ? stats : null, req);
      } catch {
        curves = null;
      }
    }
    let samples = toFloat32(out);
    if (!samples) throw new Error('The synthesis engine returned no audio.');
    // Never transfer a view into a larger (possibly engine-owned) buffer.
    if (samples.byteOffset !== 0 || samples.byteLength !== samples.buffer.byteLength) samples = samples.slice();
    // Guard the mix against NaN / Infinity from a misbehaving engine.
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (!(s >= -64 && s <= 64)) samples[i] = 0;
    }
    const done = { type: 'done', id, samples, sampleRate: req.sampleRate, version: backend.version ?? null };
    if (curves) done.curves = curves;
    post(done, [samples.buffer, ...renderedCurveBuffers(curves)]);
  } catch (err) {
    if (isCancelled()) post({ type: 'cancelled', id });
    else post({ type: 'error', id, message: String(err?.message || err || 'Render failed') });
  } finally {
    jobs.delete(id);
  }
}

self.addEventListener('message', (e) => {
  const msg = e.data;
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'render':
      handleRender(msg);
      break;
    case 'cancel': {
      const job = jobs.get(msg.id);
      if (job) cancelJob(job);
      break;
    }
    case 'init':
      if (typeof Int32Array === 'function' && msg.flag instanceof Int32Array && msg.flag.length >= 1) cancelFlag = msg.flag;
      break;
    case 'load':
      loadBackend(msg.kind).then(
        (b) => post({ type: 'loaded', kind: msg.kind, version: b?.version ?? null, error: b ? null : 'not installed' }),
        (err) => post({ type: 'loaded', kind: msg.kind, version: null, error: String(err?.message || err) }),
      );
      break;
    case 'forget':
      if (msg.bankKey) banks.delete(msg.bankKey);
      else if (msg.bankId) {
        const prefix = `${msg.bankId}:`;
        for (const k of [...banks.keys()]) if (typeof k === 'string' && k.startsWith(prefix)) banks.delete(k);
      } else banks.clear();
      break;
    default:
      break;
  }
});

self.addEventListener('unhandledrejection', (e) => {
  console.error('[cantora render worker] unhandled rejection', e.reason);
});

post({ type: 'ready', crossOriginIsolated: self.crossOriginIsolated === true });
