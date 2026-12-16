// (1.1.10) websing: copied from Cantora src/synth/render/pool.js
// Render worker pool. Each slot runs one job at a time. Falls back to rendering on the main thread
// (importing the backends directly) when module workers are unavailable.
//
// Worker affinity: a task with `affinity` (e.g. 'diffsinger:<bankId>') always runs on the same worker (the
// first one that took it), so engines with large per-bank state (a DiffSinger bank's ONNX sessions are several
// hundred MB) load each bank once instead of once per worker. Such a task waits while its worker is busy; other
// tasks prefer workers without pinned affinities.
//
// Timeouts: a job is treated as hung after task.timeoutMs (default JOB_TIMEOUT_MS) without any sign of life;
// every progress message restarts that budget, and the first job of a bank on a worker gets task.coldTimeoutMs
// on top (model / sample loading).
import { BACKEND_MODULES } from '../engines.js';
import { packRenderedCurves } from './rendered.js';

const WORKER_URL = new URL('./worker.js', import.meta.url);
const ENGINES_URL = new URL('../engines.js', import.meta.url);
const CANCEL_GRACE_MS = 2500;   // a cancelled job that keeps running this long may get its worker restarted …
const CANCEL_RECHECK_MS = 500;  // … but only while other work waits for a slot (re-checked this often)
const PINNED_CANCEL_GRACE_MS = 15000; // … a worker holding pinned banks (expensive to reload) is given longer
export const JOB_TIMEOUT_MS = 180000; // default: a phrase render silent for longer is treated as hung

/** setTimeout that does not keep a Node process alive (no-op difference in browsers). */
function later(fn, ms) {
  const t = setTimeout(fn, ms);
  t?.unref?.();
  return t;
}

/** True when the page may share memory with an isolated worker (SharedArrayBuffer + Atomics usable). */
function canShareMemory() {
  return typeof SharedArrayBuffer === 'function' && typeof Atomics === 'object' && globalThis.crossOriginIsolated === true;
}

/** True when a same-origin blob module can bootstrap the worker. */
function canBlob() {
  return typeof Blob === 'function' && typeof URL.createObjectURL === 'function';
}

/** Hint appended to start-up warnings on an isolated page (the usual cause there is a missing header). */
function coepHint() {
  return globalThis.crossOriginIsolated ? ' (is Cross-Origin-Embedder-Policy missing on the worker script?)' : '';
}

let seq = 0;

/** Auto thread count: min(4, max(1, hardwareConcurrency - 1)), or the setting when > 0. */
export function autoThreads(setting = 0) {
  const n = Math.round(Number(setting) || 0);
  if (n > 0) return Math.min(16, n);
  const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  return Math.min(4, Math.max(1, hc - 1));
}

export class WorkerPool {
  /**
   * @param {{size?: number, onIdle?: Function, onBackendInfo?: Function, inline?: boolean, loadBackend?: Function,
   *   hasQueued?: Function, hasQueuedFor?: Function}} opts
   *   inline: render on the main thread; loadBackend(kind) -> backend overrides the main-thread backend loader;
   *   hasQueued() -> true when the owner has jobs waiting for a slot (a worker stuck on a cancelled job is only
   *   restarted then, so its backend caches survive otherwise); hasQueuedFor(affinity) -> true when a job with
   *   that affinity waits (for its pinned worker)
   */
  constructor(opts = {}) {
    this.onIdle = opts.onIdle || (() => {});
    this.onBackendInfo = opts.onBackendInfo || (() => {});
    this.hasQueued = typeof opts.hasQueued === 'function' ? opts.hasQueued : () => true;
    this.hasQueuedFor = typeof opts.hasQueuedFor === 'function' ? opts.hasQueuedFor : () => false;
    /** @type {Map<string, object>} affinity -> pinned slot */
    this._pins = new Map();
    this._bootUrl = null;
    this._forceBoot = false; // the worker script failed to start directly: always go through the blob bootstrap
    this._noBlob = false; // the blob bootstrap could not be created
    this.slots = [];
    this.previewSlot = null;
    this.inline = opts.inline === true || typeof Worker === 'undefined';
    this.loadBackend = typeof opts.loadBackend === 'function' ? opts.loadBackend : loadBackendInline;
    this.spawnFailures = 0;
    this.size = 0;
    this.destroyed = false;
    this.resize(opts.size || autoThreads());
  }

  // ---------------------------------------------------------------- slots
  /**
   * Script URL for new workers. A page on another origin (embed.js loaded cross-origin) may not start a worker
   * from Cantora's origin directly, so it gets a same-origin blob module that imports the real worker; the
   * worker's own relative imports still resolve against its real URL (the server sends CORS headers).
   * A same-origin page uses the blob too once a direct start failed (_forceBoot): a cross-origin isolated page
   * (COEP require-corp) may not start a worker whose script response lacks its own COEP header, while a blob
   * worker takes its policy from the page.
   */
  _workerUrl() {
    if (this._bootUrl) return this._bootUrl;
    let sameOrigin = true;
    try {
      sameOrigin = typeof location === 'undefined' || !location.origin || location.origin === WORKER_URL.origin;
    } catch {
      sameOrigin = true;
    }
    if ((sameOrigin && !this._forceBoot) || !canBlob()) return WORKER_URL;
    try {
      this._bootUrl = URL.createObjectURL(new Blob([`import ${JSON.stringify(WORKER_URL.href)};\n`], { type: 'text/javascript' }));
      return this._bootUrl;
    } catch {
      this._noBlob = true; // direct start-up failures count from now on (no endless respawning)
      return WORKER_URL;
    }
  }

  _spawn(preview = false) {
    const slot = {
      worker: null, job: null, banks: new Set(), ready: false, dead: false, retire: false, restart: false,
      preview, inline: false, timer: null, flag: null, graceExpired: false, boot: false, pins: new Set(),
    };
    if (this.inline) {
      slot.inline = true;
      slot.ready = true;
      slot.runner = new InlineRunner(this);
      return slot;
    }
    try {
      const url = this._workerUrl();
      slot.boot = url !== WORKER_URL; // started through the blob bootstrap
      slot.worker = new Worker(url, { type: 'module', name: preview ? 'cantora-preview' : 'cantora-render' });
    } catch (err) {
      console.warn('[cantora] module workers unavailable, rendering on the main thread', err);
      this.inline = true;
      return this._spawn(preview);
    }
    slot.worker.onmessage = (e) => this._onMessage(slot, e.data);
    slot.worker.onerror = (e) => {
      e?.preventDefault?.();
      this._onCrash(slot, e?.message || 'The render worker stopped unexpectedly.');
    };
    slot.worker.onmessageerror = () => this._onCrash(slot, 'The render worker sent an unreadable message.');
    return slot;
  }

  resize(n) {
    n = Math.max(1, Math.min(16, Math.round(n) || 1));
    this.size = n;
    let alive = this.slots.filter((s) => !s.dead && !s.retire);
    while (alive.length < n) {
      const s = this._spawn(false);
      this.slots.push(s);
      alive.push(s);
    }
    // retire extra slots (idle ones immediately, busy ones after their job)
    for (let i = n; i < alive.length; i++) {
      const s = alive[i];
      s.retire = true;
      if (!s.job) this._kill(s);
    }
    this.slots = this.slots.filter((s) => !s.dead);
  }

  _kill(slot) {
    slot.dead = true;
    clearTimeout(slot.timer);
    this._unpin(slot);
    try {
      slot.worker?.terminate();
    } catch {
      /* ignore */
    }
    slot.worker = null;
    slot.runner = null;
  }

  _replace(slot) {
    this._kill(slot);
    if (this.destroyed) return;
    if (slot.preview) {
      this.previewSlot = null;
      return;
    }
    const i = this.slots.indexOf(slot);
    if (slot.retire) {
      if (i >= 0) this.slots.splice(i, 1);
      return;
    }
    const fresh = this._spawn(false);
    if (i >= 0) this.slots[i] = fresh;
    else this.slots.push(fresh);
  }

  /**
   * A worker died (error event, unreadable message or a job timeout). Before 'ready' it is a start-up failure:
   * a direct start that fails switches every later spawn to the blob bootstrap (not counted; neither are the
   * other direct slots spawned alongside it), and two failed blob starts (or direct ones where no blob is
   * possible) switch the pool to main-thread rendering. Its job gets onError(message, { crash, startup }).
   */
  _onCrash(slot, message) {
    if (slot.dead) return;
    const startup = !slot.ready;
    if (startup) {
      if (!slot.boot && canBlob() && !this._noBlob) {
        if (!this._forceBoot) {
          this._forceBoot = true;
          console.warn(`[cantora] render worker script did not start directly${coepHint()}; retrying through a blob bootstrap`, message);
        }
      } else {
        this.spawnFailures++;
        if (this.spawnFailures >= 2 && !this.inline) {
          console.warn(`[cantora] render worker failed to start${coepHint()}; rendering on the main thread instead.`, message);
          this.inline = true;
        }
      }
    }
    const job = slot.job;
    slot.job = null;
    this._replace(slot);
    if (job) {
      clearTimeout(job.timeout);
      if (!job.cancelled) job.handlers.onError?.(String(message || 'Render worker crashed'), startup ? { crash: true, startup: true } : { crash: true });
    }
    this.onIdle();
  }

  _onMessage(slot, msg) {
    if (!msg || slot.dead) return;
    if (msg.type === 'ready') {
      slot.ready = true;
      this.spawnFailures = 0;
      // Both sides isolated: share a cancel flag, so a cancel reaches a backend that is busy synthesising
      // (a 'cancel' message is only handled once the synchronous render returns).
      if (msg.crossOriginIsolated === true && canShareMemory() && !slot.flag) {
        try {
          const flag = new Int32Array(new SharedArrayBuffer(4));
          slot.worker.postMessage({ type: 'init', flag });
          slot.flag = flag;
        } catch {
          slot.flag = null;
        }
      }
      return;
    }
    if (msg.type === 'loaded') {
      this.onBackendInfo(msg.kind, msg.version ?? null, msg.error || null);
      return;
    }
    const job = slot.job;
    if (!job || job.id !== msg.id) return;
    switch (msg.type) {
      case 'progress':
        this._extendTimeout(slot, job); // a job that reports progress is alive
        if (!job.cancelled) job.handlers.onProgress?.(msg.value);
        break;
      case 'done':
        this._finish(slot, job);
        if (msg.version !== undefined) this.onBackendInfo(job.task.req?.kind, msg.version ?? null, null);
        if (!job.cancelled) job.handlers.onDone?.(msg.samples, msg);
        this.onIdle();
        break;
      case 'error':
        if (msg.code === 'NO_BANK' && !job.cancelled && job.task.bank && !job.resent) {
          job.resent = true;
          slot.banks.delete(job.task.bankKey);
          this._post(slot, job);
          break;
        }
        this._finish(slot, job);
        if (!job.cancelled) job.handlers.onError?.(String(msg.message || 'Render failed'), msg);
        this.onIdle();
        break;
      case 'cancelled':
        this._finish(slot, job);
        this.onIdle();
        break;
      default:
        break;
    }
  }

  _finish(slot, job) {
    clearTimeout(job.timeout);
    clearTimeout(slot.timer);
    slot.timer = null;
    slot.job = null;
    slot.graceExpired = false;
    if (slot.retire) this._kill(slot);
    else if (slot.restart) this._replace(slot);
    this.slots = this.slots.filter((s) => !s.dead);
  }

  // ---------------------------------------------------------------- affinity
  /** The live slot an affinity is pinned to (stale pins of dead / retired slots are dropped), or null. */
  _pinnedSlot(affinity) {
    const s = this._pins.get(affinity);
    if (!s) return null;
    if (s.dead || s.retire || !this.slots.includes(s)) {
      this._pins.delete(affinity);
      s.pins.delete(affinity);
      return null;
    }
    return s;
  }

  _pin(slot, affinity) {
    this._pins.set(affinity, slot);
    slot.pins.add(affinity);
  }

  _unpin(slot) {
    for (const a of slot.pins) if (this._pins.get(a) === slot) this._pins.delete(a);
    slot.pins.clear();
  }

  /** Affinity of a task ('' = none). Main-thread rendering shares one module state, so it never pins. */
  _affinityOf(task) {
    if (this.inline || !task) return '';
    const a = task.affinity;
    return a == null || a === '' ? '' : String(a);
  }

  /**
   * The slot a task would run on now, or null when it has to wait. An affinity task runs only on its pinned
   * worker (or, before it is pinned, on the idle worker with the fewest pinned affinities); a preview without
   * affinity uses the preview slot; other tasks prefer idle workers without pins.
   */
  _slotFor(task, preview = false) {
    if (this.destroyed) return null;
    const aff = this._affinityOf(task);
    const idle = (s) => !s.job && !s.dead && !s.retire;
    if (aff) {
      const pinned = this._pinnedSlot(aff);
      if (pinned) return pinned.job ? null : pinned;
      let best = null;
      for (const s of this.slots) if (idle(s) && (!best || s.pins.size < best.pins.size)) best = s;
      return best;
    }
    if (preview) {
      if (!this.previewSlot || this.previewSlot.dead) this.previewSlot = this._spawn(true);
      if (!this.previewSlot.job) return this.previewSlot;
    }
    let any = null;
    for (const s of this.slots) {
      if (!idle(s)) continue;
      if (!s.pins.size) return s;
      if (!any) any = s;
    }
    return any;
  }

  /** True when a task with this affinity (or, without one, any task) could start now. */
  hasIdleFor(affinity, preview = false) {
    if (this.destroyed) return false;
    const aff = this.inline || affinity == null ? '' : String(affinity);
    if (!aff) return this.hasIdle(preview);
    const pinned = this._pinnedSlot(aff);
    if (pinned) return !pinned.job;
    return this.slots.some((s) => !s.job && !s.dead && !s.retire);
  }

  /** Index (in slots) of the worker an affinity is pinned to, or -1. */
  pinnedIndex(affinity) {
    const s = affinity == null ? null : this._pinnedSlot(String(affinity));
    return s ? this.slots.indexOf(s) : -1;
  }

  // ---------------------------------------------------------------- timeouts
  /** Time budget of a job (ms): task.timeoutMs (default JOB_TIMEOUT_MS), plus task.coldTimeoutMs on a cold worker. */
  _budget(slot, task) {
    const t = Number(task?.timeoutMs);
    const base = Number.isFinite(t) && t > 0 ? t : JOB_TIMEOUT_MS;
    const c = Number(task?.coldTimeoutMs);
    const cold = Number.isFinite(c) && c > 0 && (slot.inline || !task?.bankKey || !slot.banks.has(task.bankKey)) ? c : 0;
    return { base, total: base + cold };
  }

  _armTimeout(slot, job, ms) {
    clearTimeout(job.timeout);
    job.deadline = Date.now() + ms;
    job.timeout = later(() => {
      if (slot.job === job) this._onCrash(slot, 'Rendering took too long and was stopped.');
    }, ms);
  }

  /** Progress arrived: the job gets at least its base budget again from now. */
  _extendTimeout(slot, job) {
    if (!job || slot.job !== job || !(job.budgetMs > 0)) return;
    // restarted recently enough (no timer churn on frequent progress)
    if (job.deadline - Date.now() >= job.budgetMs - Math.min(1000, job.budgetMs / 4)) return;
    this._armTimeout(slot, job, job.budgetMs);
  }

  _post(slot, job) {
    const { task } = job;
    const sendBank = !slot.banks.has(task.bankKey);
    if (sendBank) slot.banks.add(task.bankKey);
    const msg = {
      type: 'render', id: job.id, req: task.req, bankKey: task.bankKey, bank: sendBank ? task.bank : null,
      collectCurves: !!task.collectCurves,
    };
    try {
      slot.worker.postMessage(msg);
    } catch (err) {
      slot.banks.delete(task.bankKey);
      throw err;
    }
  }

  // ---------------------------------------------------------------- public
  /** True when a slot can take a job now. */
  hasIdle(preview = false) {
    if (this.destroyed) return false;
    if (preview && (!this.previewSlot || this.previewSlot.dead || !this.previewSlot.job)) return true;
    return this.slots.some((s) => !s.job && !s.dead && !s.retire);
  }

  /** Number of running jobs. */
  get busy() {
    return this.slots.filter((s) => s.job).length + (this.previewSlot?.job ? 1 : 0);
  }

  /**
   * Run a job: task = { req, bank, bankKey, affinity?, timeoutMs?, coldTimeoutMs?, collectCurves? }, handlers =
   * { onDone(samples, info), onError(message, info), onProgress(v) }. affinity: run on the worker pinned to it (see
   * the header); timeoutMs: hung after this long without progress (default JOB_TIMEOUT_MS); coldTimeoutMs: extra
   * time when the worker has not rendered this bankKey yet; collectCurves: ask the engine for its rendered pitch /
   * variance curves, delivered as info.curves (rendered.js packRenderedCurves; null when the engine has none).
   * Returns a job id, or null when no suitable slot is idle (an affinity task whose worker is busy waits, also as
   * a preview).
   */
  run(task, handlers = {}, { preview = false } = {}) {
    if (this.destroyed) return null;
    const slot = this._slotFor(task, preview);
    if (!slot) return null;
    const aff = this._affinityOf(task);
    if (aff && !slot.pins.has(aff)) this._pin(slot, aff);
    const job = { id: ++seq, task, handlers, cancelled: false, started: Date.now(), timeout: null, deadline: 0, budgetMs: 0 };
    slot.job = job;
    slot.graceExpired = false;
    const budget = this._budget(slot, task);
    job.budgetMs = budget.base;
    this._armTimeout(slot, job, budget.total);
    if (slot.inline) {
      slot.runner.run(slot, job);
      return job.id;
    }
    try {
      this._post(slot, job);
    } catch (err) {
      slot.job = null;
      clearTimeout(job.timeout);
      queueMicrotask(() => handlers.onError?.(`Could not send the phrase to the renderer: ${err?.message || err}`, {}));
      return job.id;
    }
    return job.id;
  }

  /**
   * Cancel a running job. Its result is discarded. The worker is told through a shared flag (when the page is
   * cross-origin isolated; backends see it through ctx.isCancelled() even mid-synthesis) and a 'cancel' message.
   * A worker that has not stopped after the grace time is restarted only while other work waits for a slot;
   * otherwise it may finish (keeping its decoded-sample and analysis caches).
   */
  cancel(id) {
    for (const slot of [...this.slots, this.previewSlot]) {
      if (!slot || !slot.job || slot.job.id !== id) continue;
      const job = slot.job;
      if (job.cancelled) return true;
      job.cancelled = true;
      if (slot.inline) {
        slot.runner.cancel(job);
        return true;
      }
      if (slot.flag) {
        try {
          Atomics.store(slot.flag, 0, id | 0);
        } catch {
          /* ignore */
        }
      }
      try {
        slot.worker.postMessage({ type: 'cancel', id });
      } catch {
        /* ignore */
      }
      this._armCancelTimer(slot, job, slot.pins.size ? PINNED_CANCEL_GRACE_MS : CANCEL_GRACE_MS);
      return true;
    }
    return false;
  }

  _armCancelTimer(slot, job, ms) {
    clearTimeout(slot.timer);
    slot.timer = later(() => {
      slot.timer = null;
      if (slot.job !== job || slot.dead || this.destroyed) return;
      slot.graceExpired = true;
      let waiting = false;
      try {
        // other work waits for any slot, or a job waits for this worker in particular (its pinned affinity)
        waiting = !slot.preview && ((!this.hasIdle(false) && !!this.hasQueued()) || [...slot.pins].some((a) => !!this.hasQueuedFor(a)));
      } catch {
        waiting = false;
      }
      if (waiting) this._reclaimSlot(slot);
      else this._armCancelTimer(slot, job, CANCEL_RECHECK_MS);
    }, ms);
  }

  _reclaimSlot(slot) {
    const job = slot.job;
    if (job) clearTimeout(job.timeout);
    slot.job = null;
    this._replace(slot);
    this.onIdle();
  }

  /**
   * Restart workers still busy with a cancelled job after the grace time (call when jobs wait and no slot is
   * idle). Returns the number of slots freed.
   */
  reclaim() {
    let n = 0;
    for (const s of [...this.slots]) {
      if (s.dead || s.inline || !s.job || !s.job.cancelled || !s.graceExpired) continue;
      this._reclaimSlot(s);
      n++;
    }
    return n;
  }

  /**
   * Replace every worker with a fresh one, dropping all backend module state (decoded samples, pitch-mark
   * analysis, cached banks). Busy workers are replaced as soon as their job ends. Main-thread rendering cannot
   * drop its module state; there only the bank copies are forgotten.
   */
  restart() {
    if (this.destroyed) return;
    for (const s of [...this.slots, this.previewSlot]) {
      if (!s || s.dead) continue;
      s.banks.clear();
      if (s.inline) continue;
      if (s.job) s.restart = true;
      else this._replace(s);
    }
    this.slots = this.slots.filter((s) => !s.dead);
  }

  /** Ask a worker to load a backend; the reply arrives through onBackendInfo(kind, version, error). */
  preload(kind) {
    if (this.inline) {
      Promise.resolve(this.loadBackend(kind)).then(
        (b) => this.onBackendInfo(kind, b?.version ?? null, b ? null : 'not installed'),
        (err) => this.onBackendInfo(kind, null, String(err?.message || err)),
      );
      return;
    }
    const slot = this.slots.find((s) => !s.dead) || null;
    try {
      slot?.worker?.postMessage({ type: 'load', kind });
    } catch {
      /* ignore */
    }
  }

  /**
   * Drop the cached copies of one voicebank in all workers (every bankKey `${bankId}:…`), e.g. after its oto
   * entries were edited; other banks stay cached.
   */
  forgetBank(bankId) {
    if (bankId == null || bankId === '') return;
    const prefix = `${bankId}:`;
    for (const s of [...this.slots, this.previewSlot]) {
      if (!s || s.dead) continue;
      for (const k of [...s.banks]) if (typeof k === 'string' && k.startsWith(prefix)) s.banks.delete(k);
      try {
        s.worker?.postMessage({ type: 'forget', bankId: String(bankId) });
      } catch {
        /* ignore */
      }
    }
  }

  /** Drop cached bank copies in all workers (after voicebanks changed). */
  forgetBanks() {
    for (const s of [...this.slots, this.previewSlot]) {
      if (!s || s.dead) continue;
      s.banks.clear();
      try {
        s.worker?.postMessage({ type: 'forget' });
      } catch {
        /* ignore */
      }
    }
  }

  destroy() {
    this.destroyed = true;
    for (const s of [...this.slots, this.previewSlot]) {
      if (!s) continue;
      const job = s.job;
      s.job = null;
      this._kill(s);
      if (job) {
        clearTimeout(job.timeout);
        if (!job.cancelled) {
          job.cancelled = true;
          try {
            job.handlers.onError?.('The renderer was stopped.', { destroyed: true });
          } catch {
            /* ignore */
          }
        }
      }
    }
    this.slots = [];
    this.previewSlot = null;
    this._pins.clear();
    if (this._bootUrl) {
      try {
        URL.revokeObjectURL(this._bootUrl);
      } catch {
        /* ignore */
      }
      this._bootUrl = null;
    }
  }
}

// ------------------------------------------------------------------ main-thread fallback

const inlineBackends = new Map();
function loadBackendInline(kind) {
  let p = inlineBackends.get(kind);
  if (p) return p;
  const rel = BACKEND_MODULES[kind];
  if (!rel) return Promise.resolve(null);
  p = import(new URL(rel, ENGINES_URL).href).then((m) => m.backend || m.default || null);
  p.catch(() => inlineBackends.delete(kind));
  inlineBackends.set(kind, p);
  return p;
}

class InlineRunner {
  constructor(pool) {
    this.pool = pool;
  }

  cancel(job) {
    job.cancelled = true;
    job.abort?.abort?.();
  }

  run(slot, job) {
    job.abort = typeof AbortController === 'function' ? new AbortController() : null;
    const finish = () => {
      clearTimeout(job.timeout);
      if (slot.job === job) slot.job = null;
      if (slot.retire) this.pool._kill(slot);
      this.pool.slots = this.pool.slots.filter((s) => !s.dead);
      this.pool.onIdle();
    };
    setTimeout(async () => {
      try {
        const req = { ...job.task.req, bank: job.task.bank };
        const backend = await this.pool.loadBackend(req.kind);
        if (!backend || typeof backend.render !== 'function') throw new Error(`No synthesis engine is installed for "${req.kind}" voices.`);
        if (job.cancelled) return finish();
        const collectCurves = !!job.task.collectCurves;
        const statsOf = () => {
          try {
            return typeof backend.stats === 'function' ? backend.stats() || null : null;
          } catch {
            return null;
          }
        };
        const statsBefore = collectCurves ? statsOf() : null;
        const ctx = {
          id: job.id,
          signal: job.abort?.signal,
          collectCurves,
          isCancelled: () => job.cancelled,
          // lets a long synchronous backend yield to the event loop; resolves true when the job was cancelled
          checkpoint: () => new Promise((resolve) => setTimeout(resolve, 0)).then(() => job.cancelled),
          progress: (v) => {
            if (job.cancelled) return;
            this.pool._extendTimeout(slot, job);
            job.handlers.onProgress?.(Math.max(0, Math.min(1, Number(v) || 0)));
          },
        };
        const out = await backend.render(req, ctx);
        if (job.cancelled) return finish();
        let curves = null;
        if (collectCurves) {
          const stats = statsOf();
          try {
            curves = packRenderedCurves(out, stats && stats !== statsBefore ? stats : null, req);
          } catch {
            curves = null;
          }
        }
        let samples = out instanceof Float32Array ? out : out?.samples instanceof Float32Array ? out.samples : Array.isArray(out) ? Float32Array.from(out) : null;
        if (!samples) throw new Error('The synthesis engine returned no audio.');
        samples = samples.slice();
        for (let i = 0; i < samples.length; i++) if (!(samples[i] >= -64 && samples[i] <= 64)) samples[i] = 0;
        finish();
        this.pool.onBackendInfo(req.kind, backend.version ?? null, null);
        job.handlers.onDone?.(samples, { sampleRate: req.sampleRate, version: backend.version ?? null, curves });
      } catch (err) {
        finish();
        if (!job.cancelled) job.handlers.onError?.(String(err?.message || err || 'Render failed'), {});
      }
    }, 0);
  }
}
