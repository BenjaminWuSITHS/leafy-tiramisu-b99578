// (1.1.10) websing: copied from Cantora src/synth/diffsinger/dictload.js
// DiffSinger dictionary loading for the main-thread frontend, off the main thread: a dsdict*.yaml is downloaded and
// parsed in a module worker (dict-worker.js; up to MAX_WORKERS in parallel, a bank loads all its languages at once)
// and rebuilt here from its compact form in short slices, so a bank with large dictionaries (Qixuan: 55 MB of YAML,
// Andromeda: 14 languages) does not freeze the UI while its first phrase is planned. Without workers (Node, a page
// that may not start one) the file is parsed on this thread.
//
//   loadDictionary(url, { lang, file }) -> Promise<DsDictionary>
//   dictionaryLoaderStatus() -> { mode: 'worker' | 'inline', running, pending, error }
//   releaseDictionaryWorker()                     stop the workers now (they also stop after WORKER_IDLE_MS idle)
import { DsDictionary } from './g2p.js';
import { fetchText } from './dsfs.js';

const WORKER_URL = new URL('./dict-worker.js', import.meta.url);
/** The workers (and the memory their parsing used) are released after this long without a job. */
export const WORKER_IDLE_MS = 20000;
/** Entries rebuilt per slice on the main thread (a few ms each). */
export const REBUILD_CHUNK = 20000;
/** A worker that has not started running after this long is given up (its jobs are parsed on this thread). */
export const START_TIMEOUT_MS = 30000;

/** Parallel dictionary workers: 2 on machines with 8+ logical cores, else 1 (parsing a 27 MB file peaks at a few hundred MB). */
function maxWorkers() {
  const n = Number(globalThis.navigator?.hardwareConcurrency) || 2;
  return n >= 8 ? 2 : 1;
}

/** @type {Worker[]} */
let workers = [];
let bootUrl = null;
let broken = null;
let seq = 0;
let idleTimer = null;
/** id -> { worker, settle(msg), fallback(reason) } */
const pending = new Map();

function workersUsable() {
  return !broken && typeof Worker === 'function' && typeof window !== 'undefined' && typeof Blob === 'function'
    && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
}

/** Yield to the event loop without timer clamping (background tabs throttle setTimeout to 1 s). */
function yieldTask() {
  if (typeof globalThis.scheduler?.yield === 'function') return globalThis.scheduler.yield();
  if (typeof MessageChannel === 'function') {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve();
      };
      ch.port2.postMessage(0);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function clearIdle() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
}

function scheduleIdle() {
  clearIdle();
  if (pending.size || !workers.length) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (!pending.size) releaseDictionaryWorker();
  }, WORKER_IDLE_MS);
}

function dropWorker(w) {
  workers = workers.filter((x) => x !== w);
  try {
    w.terminate();
  } catch {
    /* ignore */
  }
  for (const [id, job] of pending) {
    if (job.worker !== w) continue;
    pending.delete(id);
    job.fallback();
  }
}

/** Stop the dictionary workers (jobs in flight fall back to parsing on this thread). */
export function releaseDictionaryWorker() {
  clearIdle();
  for (const w of [...workers]) dropWorker(w);
}

function failWorker(w, reason) {
  // a worker that never ran (no module workers, a blocked blob: URL, …): parse on this thread from now on
  if (!w.cantoraReady) broken = reason || 'the dictionary worker could not start';
  dropWorker(w);
}

function startWorker() {
  // a same-origin blob module that imports the worker: works when the app is embedded in a page of another origin,
  // and inherits the page's COEP policy
  if (!bootUrl) bootUrl = URL.createObjectURL(new Blob([`import ${JSON.stringify(WORKER_URL.href)};\n`], { type: 'text/javascript' }));
  const w = new Worker(bootUrl, { type: 'module', name: 'cantora-ds-dictionaries' });
  w.cantoraReady = false;
  w.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ready') {
      w.cantoraReady = true;
      return;
    }
    const job = pending.get(m.id);
    if (!job) return;
    pending.delete(m.id);
    job.settle(m);
    scheduleIdle();
  });
  w.addEventListener('error', (e) => {
    try {
      e.preventDefault?.();
    } catch {
      /* ignore */
    }
    failWorker(w, String(e?.message || 'the dictionary worker failed'));
  });
  w.addEventListener('messageerror', () => failWorker(w, 'a dictionary could not be passed back from the worker'));
  // a worker that neither runs nor reports an error (blocked silently): its jobs are parsed here instead
  const t = setTimeout(() => {
    if (!w.cantoraReady && workers.includes(w)) failWorker(w, `the dictionary worker did not start within ${START_TIMEOUT_MS / 1000} s`);
  }, START_TIMEOUT_MS);
  w.addEventListener('message', () => clearTimeout(t), { once: true });
  workers.push(w);
  return w;
}

/** The worker for the next job: a new one while below maxWorkers and all are busy, else the least busy. */
function pickWorker() {
  const load = (w) => {
    let n = 0;
    for (const j of pending.values()) if (j.worker === w) n++;
    return n;
  };
  let best = null;
  let bestLoad = Infinity;
  for (const w of workers) {
    const l = load(w);
    if (l < bestLoad) {
      best = w;
      bestLoad = l;
    }
  }
  if (best && (bestLoad === 0 || workers.length >= maxWorkers())) return best;
  return startWorker();
}

function errorFrom(m) {
  const e = new Error(m.message || 'The dictionary could not be loaded.');
  if (m.transient) e.transient = true;
  if (m.code) e.code = m.code;
  if (m.status) e.status = m.status;
  return e;
}

async function inlineLoad(url, meta) {
  const text = await fetchText(url);
  return new DsDictionary(text, meta);
}

/**
 * Download and parse a DiffSinger dictionary (dsdict*.yaml): in a dictionary worker when this is a browser page,
 * else on this thread.
 * @param {string} url absolute URL
 * @param {{ lang?: string, file?: string }} [meta]
 * @returns {Promise<DsDictionary>}
 */
export function loadDictionary(url, meta = {}) {
  const href = String(url);
  const m = { lang: meta.lang || '', file: meta.file || '' };
  if (!workersUsable()) return inlineLoad(href, m);
  let w;
  try {
    w = pickWorker();
  } catch (err) {
    broken = String(err?.message || err);
    return inlineLoad(href, m);
  }
  clearIdle();
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, {
      worker: w,
      settle: (msg) => {
        if (msg.ok) DsDictionary.fromCompact(msg.dict, m, { chunk: REBUILD_CHUNK, pause: yieldTask }).then(resolve, reject);
        else reject(errorFrom(msg));
      },
      fallback: () => inlineLoad(href, m).then(resolve, reject),
    });
    try {
      w.postMessage({ id, url: href, lang: m.lang, file: m.file });
    } catch (err) {
      pending.delete(id);
      failWorker(w, String(err?.message || err));
      inlineLoad(href, m).then(resolve, reject);
    }
  });
}

/** Where dictionaries are parsed ('worker' | 'inline'), running workers, jobs in flight, why workers are off. */
export function dictionaryLoaderStatus() {
  return { mode: workersUsable() ? 'worker' : 'inline', running: workers.length, pending: pending.size, error: broken };
}
