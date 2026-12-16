// (1.1.10) websing: copied from Cantora src/synth/diffsinger/ort-remote.js
// onnxruntime-web off the main thread for the DiffSinger frontend: the same calls as ort.js (loadOrt, getSession,
// runSession, releaseSessions, inputInfo, makeTensor), answered by a module worker (ort-worker.js). The frontend
// uses these deps on a browser page, so creating its duration models (1.9-2.4 s of WASM work each, measured as
// long frames) and running them never freeze the UI. Without workers (Node, a page that may not start one) the
// frontend keeps ort.js on its own thread.
//
//   remoteOrtUsable() -> boolean                  a browser page that can start module workers from blob: URLs
//   createRemoteOrtDeps() -> deps                 { loadOrt, getSession, runSession, releaseSessions, inputInfo,
//                                                   makeTensor, status, terminate }; tensors are RemoteTensor
//                                                   { type, data, dims }. A worker that stops (crash, out of memory)
//                                                   fails the calls in flight and those on its sessions with code
//                                                   'ORT_WORKER_GONE'; the next call starts a new worker.
import { makeTensor as localMakeTensor } from './ort.js';

const WORKER_URL = new URL('./ort-worker.js', import.meta.url);
/** A worker that has not started running after this long is given up. */
export const START_TIMEOUT_MS = 30000;

/** A tensor for the remote engine (plain data; the worker makes ORT tensors of it). */
export class RemoteTensor {
  constructor(type, data, dims) {
    this.type = type;
    this.data = data;
    this.dims = Array.from(dims || []);
  }
}

/** The ort namespace stand-in callers make tensors with (makeTensor(ort, …) -> new ort.Tensor(…)). */
export const REMOTE_ORT = Object.freeze({ Tensor: RemoteTensor, remote: true });

export function remoteOrtUsable() {
  return typeof Worker === 'function' && typeof window !== 'undefined' && typeof Blob === 'function'
    && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
}

function goneError(why) {
  const e = new Error(`The AI engine helper stopped (${why}); the model is loaded again for the next phrase.`);
  e.code = 'ORT_WORKER_GONE';
  return e;
}

/**
 * Remote ORT deps for the frontend.
 * @param {{ workerUrl?: string|URL, Worker?: Function }} [opts] tests: another worker script / constructor
 */
export function createRemoteOrtDeps(opts = {}) {
  const W = opts.Worker || globalThis.Worker;
  const scriptUrl = String(opts.workerUrl || WORKER_URL.href);
  let worker = null;
  let gen = 0;
  let seq = 0;
  let bootUrl = null;
  let everReady = false;
  let startFailures = 0;
  /** id -> { resolve, reject, gen } */
  const pending = new Map();

  function fail(w, why) {
    if (!w || w.cantoraGone) return;
    w.cantoraGone = true;
    if (!w.cantoraReady) startFailures++;
    if (worker === w) worker = null;
    try {
      w.terminate();
    } catch {
      /* ignore */
    }
    for (const [id, p] of [...pending]) {
      if (p.gen !== w.cantoraGen) continue;
      pending.delete(id);
      p.reject(goneError(why));
    }
  }

  function start() {
    if (worker) return worker;
    let url = scriptUrl;
    if (!opts.workerUrl && typeof Blob === 'function' && typeof URL.createObjectURL === 'function') {
      // a same-origin blob module that imports the worker: works when the app is embedded in another origin's page
      bootUrl ||= URL.createObjectURL(new Blob([`import ${JSON.stringify(scriptUrl)};\n`], { type: 'text/javascript' }));
      url = bootUrl;
    }
    const w = new W(url, { type: 'module', name: 'cantora-ds-frontend-ai' });
    w.cantoraGen = ++gen;
    w.cantoraReady = false;
    w.cantoraGone = false;
    w.addEventListener('message', (e) => {
      const m = e.data;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'ready') {
        w.cantoraReady = true;
        everReady = true;
        return;
      }
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok) p.resolve(m.out);
      else {
        const err = new Error(m.message || 'AI engine error');
        if (m.code) err.code = m.code;
        if (m.timeout) err.timeout = true;
        if (m.transient) err.transient = true;
        p.reject(err);
      }
    });
    w.addEventListener('error', (e) => {
      try {
        e.preventDefault?.();
      } catch {
        /* ignore */
      }
      fail(w, String(e?.message || 'worker error'));
    });
    w.addEventListener('messageerror', () => fail(w, 'a message could not be read'));
    const t = setTimeout(() => {
      if (!w.cantoraReady) fail(w, `it did not start within ${START_TIMEOUT_MS / 1000} s`);
    }, START_TIMEOUT_MS);
    w.addEventListener('message', () => clearTimeout(t), { once: true });
    worker = w;
    return w;
  }

  /** Send a request; resolves with the reply (withGen: { out, gen } — the helper generation that answered). */
  function call(op, args = {}, onGen = null, withGen = false) {
    return new Promise((resolve, reject) => {
      let w;
      try {
        w = start();
      } catch (err) {
        reject(goneError(String(err?.message || err)));
        return;
      }
      if (onGen !== null && onGen !== w.cantoraGen) {
        reject(goneError('the model belonged to an earlier helper'));
        return;
      }
      const id = ++seq;
      const g = w.cantoraGen;
      pending.set(id, { resolve: (out) => resolve(withGen ? { out, gen: g } : out), reject, gen: g });
      try {
        w.postMessage({ id, op, ...args });
      } catch (err) {
        pending.delete(id);
        reject(err);
      }
    });
  }

  const deps = {
    remote: true,
    async loadOrt(o = {}) {
      await call('load', { numThreads: o.numThreads });
      return REMOTE_ORT;
    },
    async getSession(url, o = {}) {
      const { out: r, gen: g } = await call('session', { url: String(url), numThreads: o.numThreads }, null, true);
      return {
        remote: true, url: String(url), sid: r.sid, gen: g, inputNames: r.inputNames, outputNames: r.outputNames, info: new Map(r.info || []),
      };
    },
    async runSession(session, feeds) {
      const plain = {};
      for (const [k, t] of Object.entries(feeds || {})) plain[k] = { type: t.type, data: t.data, dims: Array.from(t.dims || []) };
      const r = await call('run', { sid: session.sid, feeds: plain }, session.gen);
      const out = {};
      for (const [k, t] of Object.entries(r.outputs || {})) out[k] = new RemoteTensor(t.type, t.data, t.dims);
      return out;
    },
    async releaseSessions(prefix) {
      if (!worker) return;
      try {
        await call('release', { prefix: prefix ? String(prefix) : '' });
      } catch {
        /* a stopped helper has nothing loaded */
      }
    },
    inputInfo(session) {
      return session?.info instanceof Map ? session.info : new Map();
    },
    makeTensor(ort, type, data, dims) {
      return localMakeTensor(ort && ort.Tensor ? ort : REMOTE_ORT, type, data, dims);
    },
    async status() {
      return worker ? call('status') : null;
    },
    terminate() {
      if (worker) fail(worker, 'stopped');
    },
    /** True when the helper never started (no module workers here, blocked blob: URLs …): use ort.js in-thread. */
    unusable() {
      return !everReady && startFailures > 0;
    },
  };
  return deps;
}
