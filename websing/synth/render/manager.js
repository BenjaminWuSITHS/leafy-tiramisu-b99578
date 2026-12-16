// (1.1.10) websing: copied from Cantora src/synth/render/manager.js
// RenderManager (app.render): keeps every voice part planned into phrases and rendered in background workers.
//
//   store/voices/settings change ──debounce──► phase A: fingerprint changed parts, split into phrases, pitch,
//                                              curves, phrase hash (fast, sliced)            ─► 'plan'
//                                              phase B: engine frontend plan() per phrase (async, sliced,
//                                              prioritised; a slow plan never holds up phase A) ─► 'plan'
//   phrases with a timeline ──priority queue──► worker pool ──► LRU cache (+ IndexedDB)     ─► 'phrase', 'progress'
//
// Scheduling: DiffSinger jobs of one bank always run on one worker (pool affinity, PINNED_KINDS); job time limits
// scale with the phrase length and the engine (KIND_TIMEOUTS). Settings read here: renderThreads,
// renderCachePersist, prerender (false: only phrases near the playhead / on screen are rendered ahead),
// skipMutedTracks (true: tracks that are not heard are not rendered), autoLanguageDetect (false: no per-note
// language detection) and the engine settings handed to backends as req.settings (frontend.settingsKeys, by
// default ENGINE_SETTING_KEYS). Exports (renderAll) render their tracks regardless of prerender / skipMutedTracks.
//
// Engines that sing their own pitch (DiffSinger's pitch model, OWN_PITCH_KINDS) get the pitd / vibe curves as
// req.curves and report what they sang (ctx.collectCurves -> pool info.curves, stored per phrase key in
// renderedCurves and in IndexedDB next to the audio): getPitchCurve(partId, { rendered: true }) and getRealCurves().
// A phrase whose timeline starts before it (seg.data.t0 < 0: a long UTAU preutterance) is planned again with a
// longer lead-in before it is rendered (_leadInShort).
//
// Public API beyond contract B: getRapAttributes(partId), invalidatePhrase(partId, noteId?), stats().deferred,
// getPitchCurve(partId, { rendered, humanize }), getRealCurves(partId), whenRenderedCurves(partId?, { trackIds? }).
// See docs/ARCHITECTURE.md "Synthesis pipeline" and the cross-module contract B.
import { Emitter } from '../../core/events.js';
import * as model from '../../core/model.js';
import { getFrontend } from '../engines.js';
import { lyricsLanguageHint } from '../voices/registry.js';
import {
  planPartIter, planSegments, phraseRequest, bankSignature, sanitizeBank, resolveLanguage,
  invalidateBankCaches, invalidateBankCache, buildPreviewInput, phonemesByNote, trackExpressionDefaults,
  trackDefaultFor, MAX_LEAD_IN_MS,
} from './planner.js';
import { pitchDefaultsForBank, rapAttributes, isRapNote, NEW_ATTACK_GAP_MS } from './pitch.js';
import { RenderCache, PersistentCache } from './cache.js';
import {
  toEditorCurves, validEditorCurves, editorCurveBytes, hasEnginePitch, RENDERED_CURVE_IDS, RENDERED_CURVE_UNITS,
} from './rendered.js';
import { WorkerPool, autoThreads } from './pool.js';
import { Hasher, stableStringify } from './hash.js';
import { hashString } from '../../core/util.js';

const DEBOUNCE_MS = 120;         // re-plan this long after the last change …
const MAX_WAIT_MS = 250;         // … but at least this often during continuous edits (drags)
const SLICE_MS = 8;              // main-thread work slice before yielding
const PLAN_CACHE_MAX = 6000;     // phoneme timelines kept by phrase hash
const MEMORY_BUDGET = 400 * 1024 * 1024;
const PERSIST_DELAY_MS = 3000;   // only persist phrases that are still current after this delay
const PLAN_EVENT_MS = 40;        // coalescing window for 'plan' events from phase B
const MAX_PLANS_IN_FLIGHT = 4;   // frontend plan() calls left running while phase A goes ahead
const PLAN_TIMEOUT_MS = 120000;  // a frontend plan() taking longer fails (and is retried automatically)
const AUTO_RETRY_MAX = 2;        // automatic retries per phrase key after a transient failure …
const AUTO_RETRY_BASE_MS = 5000; // … after 5 s, then 10 s
const PLAY_HORIZON_MS = 60000;   // while playing, evicted audio comes back only this far ahead of the playhead
const IDLE_HORIZON_MS = 10000;   // while stopped: visible phrases plus this much after the playhead
const POSITION_PUMP_MS = 500;    // while playing, deferred / evicted phrases are re-checked this often
const PHONEMIZER_URL = new URL('../phonemizers/index.js', import.meta.url).href;
/** Built-in note expression ids (never custom expressions, see _exprContext). */
const BUILTIN_NOTE_EXPS = new Set(['vel', 'vol', 'atk', 'dec', 'mod', 'clr']);
/** Extra lead-in beyond what a timeline that starts before its phrase needs (see _leadInShort). */
const LEAD_IN_MARGIN_MS = 20;

/**
 * Engine kinds that sing their own pitch (DiffSinger's pitch model): they get the pitd / vibe curves as
 * req.curves (planner pitchCurves) and return their rendered pitch / variance curves (ctx.collectCurves), shown by
 * getPitchCurve(partId, { rendered: true }) and getRealCurves(). A frontend can opt in / out with
 * supports.ownPitch / supports.renderedCurves (true / false).
 */
const OWN_PITCH_KINDS = new Set(['diffsinger']);

/**
 * Engine kinds with large per-bank state (a DiffSinger bank's ONNX sessions): every job of one bank runs on one
 * worker (pool affinity), so a bank is loaded once instead of once per worker. A frontend or bank can opt in
 * with workerAffinity: 'bank' (or out with workerAffinity: 'none').
 */
const PINNED_KINDS = new Set(['diffsinger']);

/**
 * Render time budgets per engine kind (hung-job detection, pool.js): a job is stopped after
 * JOB_BASE_TIMEOUT_MS + perMs x phrase length without progress; the first job of a bank on a worker gets coldMs
 * more (models / samples loading). DiffSinger was measured at 7-25x slower than real time.
 */
const JOB_BASE_TIMEOUT_MS = 180000;
const KIND_TIMEOUTS = {
  utau: { perMs: 8, coldMs: 60000 },
  diffsinger: { perMs: 40, coldMs: 300000 },
};
const DEFAULT_KIND_TIMEOUT = { perMs: 10, coldMs: 60000 };
/** Extra time for a DiffSinger frontend plan() (duration model loading on the main thread). */
const PLAN_EXTRA_MS = { diffsinger: 120000 };

/**
 * App settings handed to an engine as req.settings (worker backends cannot read app.settings) when its frontend
 * declares no `settingsKeys` of its own. Their values are part of the phrase key, so a change re-renders.
 */
const ENGINE_SETTING_KEYS = {
  diffsinger: ['dsStepsAcoustic', 'dsStepsVariance', 'dsStepsPitch', 'dsDepth'],
};

const { FRAME_MS, SAMPLE_RATE, defaultVoiceSettings } = model;
/** Track voice with the part's own override on top (core effectiveVoice when available). */
const effectiveVoiceOf = typeof model.effectiveVoice === 'function'
  ? model.effectiveVoice
  : (track, part) => {
    const o = part?.voice;
    return o && typeof o === 'object' ? { ...(track?.voice || {}), ...o } : track?.voice || {};
  };

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const yieldNow = (() => {
  if (typeof setImmediate === 'function') return () => new Promise((resolve) => setImmediate(resolve));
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

/** setTimeout that does not keep a Node process alive (no-op difference in browsers). */
function later(fn, ms) {
  const t = setTimeout(fn, ms);
  t?.unref?.();
  return t;
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([
    promise,
    new Promise((resolve) => { t = later(resolve, ms); }),
  ]).finally(() => clearTimeout(t));
}

/** Like withTimeout, but rejects with `message` when the time runs out. */
function rejectAfter(promise, ms, message) {
  let t;
  return Promise.race([
    promise,
    new Promise((resolve, reject) => { t = later(() => reject(new Error(message)), ms); }),
  ]).finally(() => clearTimeout(t));
}

function friendlyError(err) {
  const msg = String(err?.message || err || 'Unknown error');
  return msg.length > 400 ? `${msg.slice(0, 400)}…` : msg;
}

/** Drop leading near-silence (keeps 5 ms before the first audible sample). */
function trimLeadingSilence(samples, sampleRate) {
  let i = 0;
  while (i < samples.length && Math.abs(samples[i]) < 1e-4) i++;
  if (i >= samples.length) return samples;
  const start = Math.max(0, i - Math.round(sampleRate * 0.005));
  return start > 0 ? samples.slice(start) : samples;
}

const HEAD_FADE_MS = 4; // fade-in where getTrackAudio cuts off audio before 0 ms

/**
 * samples without the first `skip` samples, faded in over HEAD_FADE_MS (raised cosine) so the cut does not
 * click. A head that is already near-silent is returned as a zero-copy view.
 */
function headCut(samples, skip, sampleRate) {
  const n = samples.length - skip;
  const fl = Math.min(n, Math.max(1, Math.round((sampleRate || SAMPLE_RATE) * HEAD_FADE_MS / 1000)));
  let peak = 0;
  for (let i = 0; i < fl; i++) {
    const a = Math.abs(samples[skip + i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-4) return samples.subarray(skip);
  const out = new Float32Array(n);
  out.set(samples.subarray(skip));
  for (let i = 0; i < fl; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / fl);
  return out;
}

/** Object-valued note fields whose in-place edits must re-plan the note's part. */
const NOTE_OBJECT_FIELDS = [
  'exp', 'trans', 'vibrato', 'pitch', 'phonemeDurations', 'phonemeOffsets', 'phonemeOverrides', 'phonemeExps',
  'phonemeStrengths', 'phonemeAlts', 'seed', 'takes', 'expPad', 'rap',
];

const looksLikeChild = (o) => !!o && typeof o === 'object' && (
  ('tone' in o && 'lyric' in o)            // note inserted into a touched notes array
  || ('notes' in o && 'position' in o)     // part inserted into a touched parts array
  || ('xs' in o && 'ys' in o)              // curve object
  || ('x' in o && 'y' in o && 'shape' in o) // pitch point
);

export class RenderManager extends Emitter {
  /**
   * @param {object} app
   * @param {{getFrontend?: Function, loadBackend?: Function, useWorkers?: boolean, memoryBudget?: number, phonemizer?: object|null,
   *   persistDelayMs?: number, autoRetryMs?: number}} [options]
   *   overrides for embedding/testing: frontend loader (kind -> frontend), backend loader for main-thread rendering
   *   (kind -> backend), useWorkers=false to render on the main thread, phonemizer module ({ phonemize,
   *   detectLanguage }) or null to run without one; persistDelayMs (default 3000) delay before rendered audio is
   *   written to IndexedDB; autoRetryMs (default 5000) delay of the first automatic retry of a failed phrase.
   */
  constructor(app, options = {}) {
    super();
    this.app = app;
    this.options = options;
    this._persistDelay = Number.isFinite(options.persistDelayMs) ? Math.max(0, options.persistDelayMs) : PERSIST_DELAY_MS;
    this._autoRetryMs = Number.isFinite(options.autoRetryMs) ? Math.max(0, options.autoRetryMs) : AUTO_RETRY_BASE_MS;
    this._getFrontend = typeof options.getFrontend === 'function' ? options.getFrontend : getFrontend;
    /** @type {Map<string, any>} partId -> part state */
    this.parts = new Map();
    /** @type {Map<string, Set<any>>} phrase key -> phrase states using it */
    this.keyRefs = new Map();
    this.cache = new RenderCache({ budgetBytes: options.memoryBudget || MEMORY_BUDGET });
    this.persist = null;
    this.planCache = new Map();
    this.renderErrors = new Map();
    /** @type {Map<string, any>} key -> job { key, state: 'queued'|'waiting'|'loading'|'active', id, tries, progress } */
    this.jobs = new Map();
    this.backendInfo = new Map(); // kind -> { version, error } (undefined = unknown, null = requested)
    this.pool = null;
    this._objIndex = new WeakMap();
    this._partLink = new Map();   // partId -> linkId (linked parts)
    this._linkMembers = new Map(); // linkId -> Set(partId)
    this._dirtyParts = new Set();
    this._dirtyTracks = new Set();
    this._full = true;
    this._needPhaseA = false;
    this._timer = null;
    this._firstDirty = 0;
    this._loop = null;
    this._unplanned = new Set();
    /** phrase keys whose frontend plan() is still running (possibly in the background of phase A) */
    this._planningKeys = new Set();
    this._wakeP = null;
    this._wakeR = null;
    this._settleP = null;
    this._settleR = null;
    this._planGen = 0;     // bumped when cached timelines become invalid; plans started before are discarded
    this._persistGen = 0;  // bumped by invalidate(); delayed IndexedDB writes from before are dropped
    this._retryGen = 0;
    this._autoRetry = new Map(); // key -> automatic retries scheduled so far
    this._segHashes = new WeakMap();
    this._sliceStart = 0;
    this._depsVersion = 0;
    this._phon = null;
    this._phonPromise = null;
    this._phonFailures = 0;
    this._phonState = 'idle'; // 'idle' | 'loading' | 'ready' | 'failed' | 'none'
    this._voicesWaited = false;
    if (Object.prototype.hasOwnProperty.call(options, 'phonemizer')) {
      this._phon = options.phonemizer || null;
      this._phonState = this._phon ? 'ready' : 'none';
    }
    this._renderAllCount = 0;
    this._evictedRefs = new Set();
    this._stats = null;
    this._progressQueued = false;
    this._planEventParts = new Set();
    this._planEventTimer = null;
    this._previewQueue = [];
    this._previewPending = new Map();
    this._pumpQueued = false;
    this._unsubs = [];
    this._destroyed = false;
    this._playerHooked = false;
    this._idleWaiters = [];
    /** queued phrase keys held back by settings 'prerender' / 'skipMutedTracks' (recomputed by every pump) */
    this._deferred = new Set();
    this._forceAll = 0;             // renderAll() calls without trackIds in progress
    this._forceTracks = new Map();  // trackId -> renderAll() calls that need it
    this._freshKeys = new Set();    // keys re-rendered by invalidatePhrase (req.fresh, no IndexedDB lookup)
    this._keyGen = new Map();       // key -> generation bumped by invalidatePhrase (delayed IndexedDB writes)
    this._settingKeys = new Map();  // engine kind -> settings keys its frontend declared (settingsKeys)
    /** @type {Map<string, object>} phrase key -> rendered curves on its editor frames (rendered.js toEditorCurves) */
    this.renderedCurves = new Map();
    this._curveKeys = new Set();    // keys with audio but no rendered curves yet, re-rendered for them (whenRenderedCurves)
    this._curveWaits = new Set();   // whenRenderedCurves() checks (run once more on destroy)
    /** partId -> Map(`${bankKey}|${firstNoteId}` -> ms): lead-in phrases need beyond LEAD_IN_MS (see _leadInShort) */
    this._leadInNeed = new Map();
    this._leadInGen = new Map();    // partId -> bumped when a lead-in of the part grew (part of its fingerprint)
    this._leadDeficits = new WeakMap(); // timeline -> ms its audio starts before the phrase (seg.data.t0 < 0)
    this._lastPositionPump = 0;
    this.ready = new Promise((resolve) => { this._resolveReady = resolve; });
  }

  // =================================================================== lifecycle
  start() {
    const app = this.app;
    const on = (em, type, fn) => {
      if (!em || typeof em.on !== 'function') return;
      const off = em.on(type, fn);
      this._unsubs.push(typeof off === 'function' ? off : () => em.off?.(type, fn));
    };
    on(app.store, 'change', (e) => this._onStoreChange(e));
    on(app.voices, 'change', () => this._onVoicesChange());
    on(app.settings, 'change', (k) => {
      if (k === 'renderThreads' || k === '*') this._resizePool();
      if (k === 'defaultBankId' || k === '*') this._markFull();
      // a user dictionary, the per-note language detection switch or an engine setting changed: parts compare
      // the fingerprint (which includes them) and re-plan where it changed
      else if (k === 'userDictionaries' || k === 'autoLanguageDetect' || this._isEngineSettingKey(k)) this._markFull();
      // OpenUtau Preferences > Rendering: Pre-render / Skip muted tracks only change what is scheduled
      if (k === 'prerender' || k === 'skipMutedTracks' || k === '*') this._schedulingChanged();
      if (k === 'renderCachePersist' && app.settings.get('renderCachePersist') === false) this.persist = null;
    });
    on(app.view, 'change', (keys) => {
      if (Array.isArray(keys) && (keys.includes('activePartId') || keys.includes('rollX') || keys.includes('playheadTick'))) this._pumpSoon();
    });
    on(app, 'ready', () => this._hookPlayer());
    on(app, 'project-loaded', () => this._markFull(true));
    // one bank's oto entries / settings changed (Singers, encoding, bank options): only its parts are re-planned
    on(app, 'voicebank-otos-changed', (e) => this._onBankChanged(e && typeof e === 'object' ? e.bankId : e));
    on(app, 'destroy', () => this.destroy());
    this._hookPlayer();
    this._markFull(true);
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    for (const off of this._unsubs) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
    this._unsubs = [];
    clearTimeout(this._timer);
    clearTimeout(this._planEventTimer);
    this._wake();
    this._notifySettled();
    this.pool?.destroy();
    this.pool = null;
    for (const p of this._previewQueue) p.reject(new Error('Renderer stopped'));
    this._previewQueue = [];
    this.cache.clear();
    this.jobs.clear();
    this.renderedCurves.clear();
    this._curveKeys.clear();
    for (const check of [...this._curveWaits]) {
      try {
        check();
      } catch {
        /* ignore */
      }
    }
  }

  _hookPlayer() {
    const player = this.app.player;
    if (this._playerHooked || !player || typeof player.on !== 'function') return;
    this._playerHooked = true;
    const off = player.on('state', () => this._pumpSoon());
    this._unsubs.push(typeof off === 'function' ? off : () => {});
    // while playing, phrases held back (Pre-render off, evicted audio) come in as the playhead approaches them
    const onPos = () => this._onPlayPosition();
    const offPos = player.on('position', onPos);
    this._unsubs.push(typeof offPos === 'function' ? offPos : () => player.off?.('position', onPos));
  }

  _onPlayPosition() {
    if (this._destroyed || (!this._deferred.size && !this._evictedRefs.size)) return;
    const t = Date.now();
    if (t - this._lastPositionPump < POSITION_PUMP_MS) return;
    this._lastPositionPump = t;
    this._pumpSoon();
  }

  /** settings 'prerender' / 'skipMutedTracks' changed: schedule again and refresh the stats. */
  _schedulingChanged() {
    this._statsDirty();
    this._pumpSoon();
    this._progressSoon();
  }

  _ensurePool() {
    if (!this.pool && !this._destroyed) {
      this.pool = new WorkerPool({
        size: autoThreads(this.app.settings?.get?.('renderThreads')),
        inline: this.options.useWorkers === false,
        loadBackend: this.options.loadBackend,
        onIdle: () => this._pumpSoon(),
        onBackendInfo: (kind, version, error) => this._onBackendInfo(kind, version, error),
        hasQueued: () => this._hasQueuedJobs(),
        hasQueuedFor: (affinity) => this._hasQueuedJobs(affinity),
      });
    }
    return this.pool;
  }

  _resizePool() {
    this.pool?.resize(autoThreads(this.app.settings?.get?.('renderThreads')));
    this._pumpSoon();
  }

  /** Change the number of render threads (0 = automatic). Also stored in settings. */
  setThreads(n) {
    this.app.settings?.set?.('renderThreads', Math.max(0, Math.round(Number(n) || 0)));
    this._resizePool();
  }

  // =================================================================== change tracking
  _onStoreChange(e) {
    if (!e || e.source === 'load' || !(e.touched instanceof Set)) {
      this._markFull();
      return;
    }
    let full = false;
    for (const obj of e.touched) {
      const ref = this._objIndex.get(obj);
      if (ref === undefined) {
        if (looksLikeChild(obj)) continue;
        full = true;
        break;
      }
      if (typeof ref === 'string') this._markPartDirty(ref);
      else if (ref && ref.track) this._dirtyTracks.add(ref.track);
    }
    if (full) this._full = true;
    this._schedule();
  }

  /**
   * Voicebanks were added, removed or changed. Only parts whose voicebank is affected are planned again: the
   * track resolves to another bank object, the bank's signature changed (an in-place edit), or the part had no
   * usable bank / engine before. Workers forget only those banks. Before anything is planned, everything is.
   */
  _onVoicesChange() {
    if (this._destroyed) return;
    const project = this.app.store?.project;
    if (!this.parts.size || !project) {
      invalidateBankCaches();
      this.pool?.forgetBanks();
      this._leadInNeed.clear();
      this._depsVersion++;
      this._planGen++;
      this.renderErrors.clear();
      this._autoRetry.clear();
      this._retryGen++;
      this._retryPlanErrors();
      this._markFull();
      return;
    }
    const tokens = new Map(); // bank object -> fresh token (each bank's signature is recomputed once)
    const tokenOf = (bank) => {
      if (!bank) return 'none';
      let t = tokens.get(bank);
      if (t === undefined) {
        t = this._bankToken(bank, true);
        tokens.set(bank, t);
      }
      return t;
    };
    const changedIds = new Set();
    const changed = [];
    for (const track of project.tracks || []) {
      for (const part of track.parts || []) {
        if (!part || part.type === 'audio' || !Array.isArray(part.notes)) continue;
        const st = this.parts.get(part.id);
        if (!st) continue; // never planned: phase A plans it anyway
        const bank = this._resolveBank(this._voiceFor(track, part).bankId, this._voiceFor(track, part), part);
        const same = !!st.bank && !!st.frontend && bank === st.bank && st.trackId === track.id && tokenOf(bank) === st.bankToken;
        if (same) continue;
        changed.push(st);
        if (st.bank) changedIds.add(String(st.bank.id));
        if (bank) changedIds.add(String(bank.id));
      }
    }
    // banks no part sings (previews only) are signed again lazily, the next time they are used
    try {
      for (const b of this.app.voices?.list?.() || []) if (!tokens.has(b)) invalidateBankCache(b);
    } catch {
      /* ignore */
    }
    if (!changed.length) return;
    for (const id of changedIds) {
      this.pool?.forgetBank(id);
      this._forgetLeadIns(id);
    }
    this._planGen++; // plans still running were made against the old bank data
    for (const st of changed) {
      st.incomplete = true; // re-planned even when its fingerprint looks unchanged (another bank object)
      this._dirtyParts.add(st.partId);
      for (const ph of st.phrases) {
        this.renderErrors.delete(ph.key);
        this._autoRetry.delete(ph.key);
      }
    }
    this._retryPlanErrors();
    this._schedule();
  }

  /**
   * One voicebank changed in place (app event 'voicebank-otos-changed' { bankId }: oto edits in Singers, a new
   * encoding, bank options). Drops that bank's cached signature, worker copies, engine tables and phoneme
   * timelines, and plans again only the parts sung by it. When its signature did not change (so phrase keys stay
   * the same), the rendered audio of those parts is dropped too.
   */
  _onBankChanged(bankId) {
    if (this._destroyed) return;
    if (bankId == null || bankId === '') {
      this._onVoicesChange();
      return;
    }
    const id = String(bankId);
    const reg = this.app.voices?.get?.(id) || null;
    const objs = new Set(reg ? [reg] : []);
    const affected = [];
    for (const st of this.parts.values()) {
      if (st.bank && String(st.bank.id) === id) {
        affected.push(st);
        objs.add(st.bank);
      }
    }
    for (const b of objs) invalidateBankCache(b);
    this.pool?.forgetBank(id);
    this._forgetLeadIns(id); // preutterances may have changed: lead-ins are learnt again
    const fronts = new Set();
    for (const st of affected) if (st.frontend) fronts.add(st.frontend);
    for (const f of fronts) {
      try {
        f.invalidate?.(id);
      } catch {
        /* ignore */
      }
    }
    if (!affected.length) return;
    const sameKeys = new Set();
    const sigNow = reg ? bankSignature(reg) : null; // fresh: its cache entry was just dropped
    for (const st of affected) {
      // same signature = same phrase keys: the audio rendered before the change would be reused
      const stale = sigNow != null && sigNow === st.bankSig;
      st.incomplete = true;
      this._dirtyParts.add(st.partId);
      for (const ph of st.phrases) {
        this.planCache.delete(ph.key); // the timeline may change even under the same key
        this.renderErrors.delete(ph.key);
        this._autoRetry.delete(ph.key);
        if (stale) sameKeys.add(ph.key);
      }
    }
    if (sameKeys.size) {
      for (const key of sameKeys) {
        this._cancelJob(key);
        this.cache.delete(key);
        this._evictedRefs.delete(key);
        this._dropRenderedCurves(key);
      }
      let persist = null;
      try {
        persist = this._persistStore();
        persist?.deleteWhere((pkey) => {
          const i = pkey.indexOf('|');
          return sameKeys.has(i < 0 ? pkey : pkey.slice(0, i));
        });
      } catch {
        /* ignore */
      }
      this._persistGen++;
    }
    this._planGen++;
    this._retryPlanErrors();
    this._statsDirty();
    this._schedule();
  }

  /** Bank state that affects planning: its signature plus the languages it offers. */
  _bankToken(bank, fresh = false) {
    if (!bank) return 'none';
    let langs = '';
    try {
      langs = JSON.stringify([bank.languages ?? null, bank.defaultLanguage ?? null]);
    } catch {
      langs = '?';
    }
    return `${bankSignature(bank, { fresh })}|${langs}`;
  }

  /**
   * The bank a part sings with: its voicebank, or for an automatic id ('') / a bank that is not installed the default
   * bank (app.voices.resolve) for the voice's language, else the writing system of the part's lyrics.
   */
  _resolveBank(bankId, voice = null, part = null) {
    try {
      const voices = this.app.voices;
      const own = bankId ? voices?.get?.(bankId) : null;
      if (own) return own;
      let lang = voice?.language && voice.language !== 'auto' ? voice.language : null;
      if (!lang && Array.isArray(part?.notes)) lang = lyricsLanguageHint(part.notes.slice(0, 200));
      return voices?.resolve?.(bankId, lang) || null;
    } catch {
      return null;
    }
  }

  /**
   * Voice settings of a part: defaults < track.voice < part.voice (an optional per-part override, Synthesizer V
   * group voice settings; it may name another bankId).
   */
  _voiceFor(track, part) {
    const pv = part?.voice && typeof part.voice === 'object' && !Array.isArray(part.voice) ? part : null;
    return { ...defaultVoiceSettings(), ...effectiveVoiceOf(track, pv) };
  }

  _markFull(immediate = false) {
    this._full = true;
    this._schedule(immediate);
  }

  _schedule(immediate = false) {
    if (this._destroyed) return;
    const t = Date.now();
    if (!this._firstDirty) this._firstDirty = t;
    const wait = immediate ? 0 : Math.max(0, Math.min(DEBOUNCE_MS, this._firstDirty + MAX_WAIT_MS - t));
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      this._firstDirty = 0;
      this._requestPhaseA();
      this._kick();
    }, wait);
    this._statsDirty();
  }

  /** Run any pending debounced re-plan right away. */
  flush() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
      this._firstDirty = 0;
      this._requestPhaseA();
    }
    this._kick();
  }

  /** Ask for a phase A pass; wakes a phase B loop that is waiting on a slow frontend plan(). */
  _requestPhaseA() {
    this._needPhaseA = true;
    this._wake();
  }

  _wake() {
    const r = this._wakeR;
    this._wakeP = null;
    this._wakeR = null;
    if (r) r(true);
  }

  /** Resolves (true) as soon as phase A is requested (or the manager stops). */
  _phaseAWake() {
    if (this._needPhaseA || this._destroyed) return Promise.resolve(true);
    if (!this._wakeP) this._wakeP = new Promise((resolve) => { this._wakeR = resolve; });
    return this._wakeP;
  }

  /** Resolves when any in-flight frontend plan() settles. */
  _planSettled() {
    if (this._destroyed) return Promise.resolve();
    if (!this._settleP) this._settleP = new Promise((resolve) => { this._settleR = resolve; });
    return this._settleP;
  }

  _notifySettled() {
    const r = this._settleR;
    this._settleP = null;
    this._settleR = null;
    if (r) r();
  }

  _kick() {
    if (this._loop || this._destroyed) return;
    this._loop = this._runLoop().catch((err) => {
      console.error('[cantora] render planning failed', err);
    }).finally(() => {
      this._loop = null;
      if (this._needPhaseA || (this._unplanned.size && !this._destroyed)) {
        // more work arrived at the very end
        if (this._needPhaseA || this._hasPlannable()) this._kick();
      }
      if (!this._loop) {
        this._resolveReady?.();
        this._resolveReady = null;
        const waiters = this._idleWaiters;
        this._idleWaiters = [];
        for (const w of waiters) w();
        this._progressSoon();
      }
    });
  }

  /** Resolves when planning is idle (no pending re-plan and no phrase waiting for a phoneme timeline). */
  whenIdle() {
    if (!this._loop && !this._timer && !this._hasPlannable()) return Promise.resolve();
    return new Promise((resolve) => this._idleWaiters.push(resolve));
  }

  async _maybeYield() {
    if (now() - this._sliceStart > SLICE_MS) {
      await yieldNow();
      this._sliceStart = now();
    }
  }

  async _runLoop() {
    this._sliceStart = now();
    if (!this._voicesWaited) {
      this._voicesWaited = true;
      const ready = this.app.voices?.ready;
      if (ready && typeof ready.then === 'function') await withTimeout(ready.catch(() => {}), 5000);
    }
    while (!this._destroyed) {
      if (this._needPhaseA) {
        this._needPhaseA = false;
        await this._phaseA();
        continue;
      }
      if (!this._hasPlannable()) break;
      // Phoneme timelines need the phonemizer: wait for it while it loads, but keep phase A responsive.
      if (this._phonState === 'idle') this._ensurePhonemizer();
      if (this._phonState === 'loading') {
        await Promise.race([withTimeout(this._phonPromise || Promise.resolve(), 200), this._phaseAWake()]);
        this._sliceStart = now();
        continue;
      }
      const batch = this._nextUnplanned(12);
      if (!batch.length) {
        if (this._planningKeys.size) {
          // only plans that are still running remain: wait for one of them (or for an edit)
          await Promise.race([this._planSettled(), this._phaseAWake()]);
          this._sliceStart = now();
          continue;
        }
        break;
      }
      for (const ph of batch) {
        if (this._needPhaseA || this._destroyed) break;
        if (this._planningKeys.has(ph.key)) continue;
        if (this._planningKeys.size >= MAX_PLANS_IN_FLIGHT) {
          await Promise.race([this._planSettled(), this._phaseAWake()]);
          if (this._needPhaseA || this._destroyed) break;
        }
        const p = this._planPhrase(ph);
        if (this._planningKeys.has(ph.key)) {
          // A slow plan (e.g. an UTAU bank still loading its oto.ini) keeps running in the background when an
          // edit needs phase A; its timeline is applied to every current phrase with that key when it settles.
          const phaseA = await Promise.race([p.then(() => false, () => false), this._phaseAWake()]);
          if (phaseA === true) break;
        } else {
          await p;
        }
        await this._maybeYield();
      }
    }
  }

  // =================================================================== phase A
  _indexTrack(track) {
    const m = this._objIndex;
    const ref = { track: track.id };
    m.set(track, ref);
    if (track.voice && typeof track.voice === 'object') {
      m.set(track.voice, ref);
      if (track.voice.modes && typeof track.voice.modes === 'object') m.set(track.voice.modes, ref);
    }
    if (Array.isArray(track.parts)) m.set(track.parts, ref);
    // track expression default overrides (OpenUtau track_expressions), edited in place by the Expressions dialog
    const te = track.expressions;
    if (te && typeof te === 'object') {
      m.set(te, ref);
      for (const v of Object.values(te)) if (v && typeof v === 'object') m.set(v, ref);
    }
  }

  _indexPart(part) {
    const m = this._objIndex;
    const pid = part.id;
    m.set(part, pid);
    this._indexLink(part);
    if (Array.isArray(part.notes)) m.set(part.notes, pid);
    if (part.voice && typeof part.voice === 'object') {
      m.set(part.voice, pid);
      if (part.voice.modes && typeof part.voice.modes === 'object') m.set(part.voice.modes, pid);
    }
    if (Array.isArray(part.pitchControls)) {
      m.set(part.pitchControls, pid);
      for (const c of part.pitchControls) {
        if (!c || typeof c !== 'object') continue;
        m.set(c, pid);
        if (Array.isArray(c.points)) {
          m.set(c.points, pid);
          for (const p of c.points) if (p && typeof p === 'object') m.set(p, pid);
        }
      }
    }
    if (part.curves && typeof part.curves === 'object') {
      m.set(part.curves, pid);
      for (const c of Object.values(part.curves)) {
        if (!c || typeof c !== 'object') continue;
        m.set(c, pid);
        if (Array.isArray(c.xs)) m.set(c.xs, pid);
        if (Array.isArray(c.ys)) m.set(c.ys, pid);
      }
    }
    for (const n of part.notes || []) {
      if (!n || typeof n !== 'object') continue;
      m.set(n, pid);
      for (const k of NOTE_OBJECT_FIELDS) {
        const v = n[k];
        if (v && typeof v === 'object') m.set(v, pid);
      }
      const takes = n.takes?.list;
      if (Array.isArray(takes)) {
        m.set(takes, pid);
        for (const t of takes) if (t && typeof t === 'object') m.set(t, pid);
      }
      for (const k of ['phonemeOverrides', 'phonemeExps']) {
        const list = n[k];
        if (Array.isArray(list)) for (const o of list) if (o && typeof o === 'object') m.set(o, pid);
      }
      const pts = n.pitch?.points;
      if (Array.isArray(pts)) {
        m.set(pts, pid);
        for (const p of pts) if (p && typeof p === 'object') m.set(p, pid);
      }
    }
  }

  /**
   * Linked parts (Synthesizer V linked groups, part.linkId) share their notes / curves / pitchControls objects, so
   * an edit inside one is an edit of every member: remember the members of each link group.
   */
  _indexLink(part) {
    const pid = part.id;
    const lid = part.linkId != null && part.linkId !== '' ? String(part.linkId) : null;
    const old = this._partLink.get(pid) ?? null;
    if (old === lid) return;
    if (old != null) {
      const set = this._linkMembers.get(old);
      set?.delete(pid);
      if (set && !set.size) this._linkMembers.delete(old);
    }
    if (lid == null) {
      this._partLink.delete(pid);
      return;
    }
    this._partLink.set(pid, lid);
    let set = this._linkMembers.get(lid);
    if (!set) this._linkMembers.set(lid, (set = new Set()));
    set.add(pid);
  }

  /** Mark a part dirty, with every part linked to it. */
  _markPartDirty(pid) {
    this._dirtyParts.add(pid);
    const lid = this._partLink.get(pid);
    const set = lid != null ? this._linkMembers.get(lid) : null;
    if (set) for (const p of set) this._dirtyParts.add(p);
  }

  async _phaseA() {
    const app = this.app;
    const project = app.store.project;
    const full = this._full;
    const dirtyParts = this._dirtyParts;
    const dirtyTracks = this._dirtyTracks;
    this._full = false;
    this._dirtyParts = new Set();
    this._dirtyTracks = new Set();

    const tempoSig = hashString(JSON.stringify([project.tempos, project.resolution]));
    const st = app.view?.state || {};
    const list = [];
    const seen = new Set();
    for (const track of project.tracks || []) {
      this._indexTrack(track);
      for (const part of track.parts || []) {
        if (!part || part.type === 'audio' || !Array.isArray(part.notes)) continue;
        seen.add(part.id);
        const cur = this.parts.get(part.id);
        const candidate = full || !cur || cur.incomplete || cur.trackId !== track.id || dirtyParts.has(part.id) || dirtyTracks.has(track.id);
        if (!candidate) continue;
        const prio = part.id === st.activePartId ? 0 : track.id === st.activeTrackId ? 1 : 2;
        list.push({ track, part, prio });
      }
    }
    list.sort((a, b) => a.prio - b.prio);
    for (const { track, part } of list) {
      if (this._destroyed) return;
      // The part may have been deleted / moved while we yielded.
      const found = app.store.find(part.id);
      if (!found || found.kind !== 'part' || !found.track) continue;
      await this._planPartA(found.track, found.obj, tempoSig);
      await this._maybeYield();
    }
    if (full) {
      for (const id of [...this.parts.keys()]) if (!seen.has(id)) this._dropPart(id);
    } else {
      for (const id of [...this.parts.keys()]) if (!app.store.find(id)) this._dropPart(id);
    }
    this._statsDirty();
    this._progressSoon();
    this._pumpSoon();
  }

  _fingerprint(track, part, bank, bankSig, tempoSig, voice = null) {
    return [
      hashString(JSON.stringify(part)), // includes part.voice (per-part override), mute and pitchControls
      hashString(stableStringify(track.voice || {})),
      tempoSig,
      bank ? bank.id : 'none',
      bankSig,
      this._depsVersion,
      this._phonToken(),
      this._dictSig(voice || track.voice),
      this._exprSig(),
      track.expressions && typeof track.expressions === 'object' ? hashString(stableStringify(track.expressions)) : '',
      this._autoLanguage() ? '' : 'nolang',
      this._engineSettings(bank?.kind)?.sig || '',
      this._leadInGen.get(part.id) || 0, // a phrase asked for a longer lead-in (see _leadInShort)
    ].join(':');
  }

  /** True when the engine sings its own pitch (it gets pitd / vibe as req.curves; see OWN_PITCH_KINDS). */
  _ownsPitch(bank, frontend) {
    const flag = frontend?.supports?.ownPitch ?? frontend?.ownPitch;
    if (flag === true || flag === false) return flag;
    return !!bank && OWN_PITCH_KINDS.has(bank.kind);
  }

  /** True when a part's engine returns rendered pitch / variance curves (ctx.collectCurves; see OWN_PITCH_KINDS). */
  _wantsCurves(st) {
    if (!st || !st.bank) return false;
    const f = st.frontend;
    const flag = f?.supports?.renderedCurves ?? f?.renderedCurves;
    if (flag === true || flag === false) return flag;
    return OWN_PITCH_KINDS.has(st.kind || st.bank.kind);
  }

  // =================================================================== lead-in
  /** Lead-in (ms) a phrase starting with note `noteId` of a part needs, as learnt by _leadInShort (0: the default). */
  _leadInFor(partId, bankKey, noteId) {
    return this._leadInNeed.get(partId)?.get(`${bankKey}|${noteId ?? ''}`) || 0;
  }

  /** Forget the learnt lead-ins of one bank's phrases (every bank when bankId is omitted). */
  _forgetLeadIns(bankId = null) {
    if (bankId == null) {
      this._leadInNeed.clear();
      return;
    }
    const prefix = `${bankId}:`;
    for (const [pid, m] of this._leadInNeed) {
      for (const k of [...m.keys()]) if (k.startsWith(prefix)) m.delete(k);
      if (!m.size) this._leadInNeed.delete(pid);
    }
  }

  /** ms a phoneme timeline's audio starts before its phrase (the lowest seg.data.t0 below 0), else 0. Cached. */
  _leadDeficit(segs) {
    if (!Array.isArray(segs) || !segs.length) return 0;
    let d = this._leadDeficits.get(segs);
    if (d === undefined) {
      let min = 0;
      for (const s of segs) {
        const t = Number(s?.data?.t0);
        if (Number.isFinite(t) && t < min) min = t;
      }
      d = -min;
      this._leadDeficits.set(segs, d);
    }
    return d;
  }

  /**
   * Before a key is rendered: does a phrase's timeline start before the phrase (a long UTAU preutterance: start
   * aliases, breaths, low velocity, Consonant Duration above 100 %)? Its audio would be cut with a hard edge at
   * the phrase start, so the lead-in it needs (capped at MAX_LEAD_IN_MS; it only grows) is remembered per
   * part / first note and the part is planned again (the longer phrase gets a new key). True while such a
   * re-plan is pending for a phrase using the key (it is not rendered meanwhile).
   */
  _leadInShort(key) {
    const refs = this.keyRefs.get(key);
    if (!refs) return false;
    let pending = false;
    let grew = false;
    for (const p of refs) {
      const st = p.state;
      if (!st || !st.bankKey || !p.relSegments || p.planError || this.parts.get(p.partId) !== st) continue;
      const inp = p.input;
      const cur = inp.firstNoteMs - inp.startMs;
      const noteId = p.notes?.[0]?.id;
      let need = this._leadInFor(p.partId, st.bankKey, noteId);
      const deficit = this._leadDeficit(p.relSegments);
      if (deficit > FRAME_MS) {
        const want = Math.min(MAX_LEAD_IN_MS, cur + Math.ceil((deficit + LEAD_IN_MARGIN_MS) / FRAME_MS) * FRAME_MS);
        if (want > need + 1e-6 && want > cur + 1e-6) {
          need = want;
          let m = this._leadInNeed.get(p.partId);
          if (!m) this._leadInNeed.set(p.partId, (m = new Map()));
          m.set(`${st.bankKey}|${noteId ?? ''}`, need);
          this._leadInGen.set(p.partId, (this._leadInGen.get(p.partId) || 0) + 1);
          this._dirtyParts.add(p.partId);
          grew = true;
        }
      }
      if (need > cur + 1e-6) pending = true;
    }
    if (grew) {
      this._requestPhaseA();
      this._kick();
    }
    return pending;
  }

  /** settings.autoLanguageDetect (Synthesizer V "Automatic Language Detection" for notes; default on). */
  _autoLanguage() {
    try {
      return this.app.settings?.get?.('autoLanguageDetect') !== false;
    } catch {
      return true;
    }
  }

  /** Settings keys an engine kind receives as req.settings (its frontend's settingsKeys, else the defaults). */
  _settingKeysFor(kind) {
    if (!kind) return null;
    return this._settingKeys.get(kind) || ENGINE_SETTING_KEYS[kind] || null;
  }

  /** Remember the settings keys a frontend declares; true when they differ from what was assumed. */
  _learnSettingKeys(kind, frontend) {
    if (!kind || !frontend || !Array.isArray(frontend.settingsKeys)) return false;
    const keys = frontend.settingsKeys.filter((k) => typeof k === 'string' && k);
    const before = this._settingKeysFor(kind);
    this._settingKeys.set(kind, keys);
    return JSON.stringify(before || []) !== JSON.stringify(keys);
  }

  _isEngineSettingKey(key) {
    if (typeof key !== 'string' || !key) return false;
    for (const list of Object.values(ENGINE_SETTING_KEYS)) if (list.includes(key)) return true;
    for (const list of this._settingKeys.values()) if (list.includes(key)) return true;
    return false;
  }

  /** { values, sig } of the app settings an engine kind receives (req.settings), or null when none are set. */
  _engineSettings(kind) {
    const keys = this._settingKeysFor(kind);
    if (!keys || !keys.length) return null;
    let values = null;
    for (const k of keys) {
      let v;
      try {
        v = this.app.settings?.get?.(k);
      } catch {
        v = undefined;
      }
      if (v === undefined || v === null || typeof v === 'function') continue;
      (values || (values = {}))[k] = v;
    }
    return values ? { values, sig: hashString(stableStringify(values)) } : null;
  }

  /**
   * Expression context of a track: the project expression descriptors with the track's default overrides
   * (track.expressions, OpenUtau track_expressions) applied, their signature, the overrides themselves (built-in
   * expressions and curves), custom note-expression defaults that differ from the project's, and the custom
   * curve expressions to sample per frame.
   */
  _exprContext(track) {
    const list = this._expressions();
    const defs = trackExpressionDefaults(track);
    let expressions = list;
    let customDefaults = null;
    if (list && defs) {
      expressions = list.map((d) => {
        if (!d || typeof d.abbr !== 'string' || !d.abbr) return d;
        const o = trackDefaultFor(defs, d.abbr);
        if (o === undefined || Number(d.def) === o) return d;
        if (d.type !== 'curve' && !BUILTIN_NOTE_EXPS.has(d.abbr)) (customDefaults || (customDefaults = {}))[d.abbr] = o;
        return { ...d, def: o };
      });
    }
    const curveExpressions = expressions
      ? expressions.filter((d) => d && d.type === 'curve' && typeof d.abbr === 'string' && d.abbr).map((d) => ({ abbr: d.abbr, def: d.def, min: d.min, max: d.max }))
      : null;
    return {
      expressions,
      expressionsSig: expressions ? hashString(stableStringify(expressions)) : '',
      expDefaults: defs,
      customDefaults,
      curveExpressions: curveExpressions && curveExpressions.length ? curveExpressions : null,
    };
  }

  /** Pool affinity of a part's jobs: `${kind}:${bankId}` for engines with large per-bank state, else ''. */
  _affinityOf(st) {
    const bank = st?.bank;
    if (!bank || bank.id == null) return '';
    const kind = st.kind || bank.kind;
    const pin = st.frontend?.workerAffinity ?? bank.workerAffinity ?? (PINNED_KINDS.has(kind) ? 'bank' : 'none');
    return pin === 'bank' ? `${kind}:${bank.id}` : '';
  }

  /** { timeoutMs, coldTimeoutMs } for a render job of `kind` with `durationMs` of audio (see KIND_TIMEOUTS). */
  _jobTimeouts(kind, durationMs) {
    const t = KIND_TIMEOUTS[kind] || DEFAULT_KIND_TIMEOUT;
    const d = Math.max(0, Number(durationMs) || 0);
    return { timeoutMs: Math.round(JOB_BASE_TIMEOUT_MS + d * t.perMs), coldTimeoutMs: t.coldMs };
  }

  /** Time limit of a frontend plan() for a phrase. */
  _planTimeout(kind, durationMs) {
    const extra = PLAN_EXTRA_MS[kind] || 0;
    return PLAN_TIMEOUT_MS + (extra ? extra + Math.max(0, Number(durationMs) || 0) * 4 : 0);
  }

  /** The project's custom expression descriptors (core project.expressions) when there are any, else null. */
  _expressions() {
    const list = this.app.store?.project?.expressions;
    return Array.isArray(list) && list.length ? list : null;
  }

  /** Signature of the project expressions ('' when none; they reach the frontends, e.g. UTAU flag expressions). */
  _exprSig() {
    const list = this._expressions();
    return list ? hashString(stableStringify(list)) : '';
  }

  /** The user pronunciation dictionaries for a voice (settings.userDictionaries) when it uses one, else null. */
  _dictionariesFor(voice) {
    if (!voice || voice.dictionary == null || voice.dictionary === '') return null;
    let list = null;
    try {
      list = this.app.settings?.get?.('userDictionaries');
    } catch {
      list = null;
    }
    return Array.isArray(list) && list.length ? list : null;
  }

  /** Content hash of the dictionary a voice uses ('' when none), so editing it re-plans exactly its parts. */
  _dictSig(voice) {
    const list = this._dictionariesFor(voice);
    if (!list) return '';
    const d = list.find((x) => x && String(x.id) === String(voice.dictionary));
    return d ? hashString(stableStringify(d)) : '-';
  }

  async _frontend(kind) {
    if (!kind) return null;
    try {
      return (await this._getFrontend(kind)) || null;
    } catch {
      return null;
    }
  }

  /**
   * Identity of the lyrics converter in use ('none' while it is loading or unavailable, so timelines made with
   * the fallback G2P never share a key with real ones): version + the languages that are actually loaded.
   */
  _phonToken() {
    const m = this._phon;
    if (!m) return 'none';
    let langs = '';
    try {
      const list = Array.isArray(m.LANGUAGES) ? m.LANGUAGES : [];
      const has = typeof m.hasLanguage === 'function' ? (id) => m.hasLanguage(id) : () => true;
      langs = list.map((l) => (l && typeof l === 'object' ? l.id : l)).filter((id) => typeof id === 'string' && has(id)).join(',');
    } catch {
      langs = '?';
    }
    return `${m.VERSION ?? 1}:${langs}`;
  }

  /** frontendVersion part of phrase keys: engine frontend version + phonemizer identity. */
  _frontendVersion(frontend) {
    return `${frontend?.version ?? ''}|ph:${this._phonToken()}`;
  }

  async _planPartA(track, part, tempoSig) {
    const app = this.app;
    const voice = this._voiceFor(track, part);
    const bank = this._resolveBank(voice.bankId, voice, part);
    const bankSig = bankSignature(bank);
    let fp = this._fingerprint(track, part, bank, bankSig, tempoSig, voice);
    const prev = this.parts.get(part.id);
    this._indexPart(part);
    if (prev && prev.fp === fp && prev.trackId === track.id && !prev.incomplete) return;

    const frontend = bank ? await this._frontend(bank.kind) : null;
    // the frontend names other engine settings than assumed: they are part of the fingerprint
    if (this._learnSettingKeys(bank?.kind, frontend)) fp = this._fingerprint(track, part, bank, bankSig, tempoSig, voice);
    if (frontend && typeof frontend.prepare === 'function') {
      // warm engine caches (e.g. UTAU oto tables) while we compute pitch and hashes
      try {
        Promise.resolve(frontend.prepare(bank)).catch(() => {});
      } catch {
        /* ignore */
      }
    }
    const detectLanguage = typeof this._phon?.detectLanguage === 'function' ? this._phon.detectLanguage : undefined;
    // "Automatic Language Detection" off: a part set to 'auto' sings the voice's own language
    const autoLanguage = this._autoLanguage();
    const language = bank ? resolveLanguage(voice, bank, part.notes, autoLanguage ? detectLanguage : undefined) : 'en';
    const bankParams = pitchDefaultsForBank(bank, voice);
    const ex = this._exprContext(track);
    const es = this._engineSettings(bank?.kind);
    const bankKey = bank ? `${bank.id}:${bankSig}` : '';
    const state = {
      partId: part.id,
      trackId: track.id,
      fp,
      bank,
      bankSig,
      bankToken: this._bankToken(bank),
      bankKey,
      kind: bank?.kind || null,
      frontend,
      voice,
      language,
      expressions: ex.expressions,
      engineSettings: es ? es.values : null,
      phrases: [],
      pitch: null,
      plan: null,
      incomplete: true,
      version: (prev?.version || 0) + 1,
      _phonemes: null,
      _rap: null,
    };
    let planError = null;
    if (!bank) {
      planError = app.voices?.size === 0
        ? 'No voicebank is installed, so nothing can sing yet. Install a voicebank (Tools ▸ Install Voicebank).'
        : 'No voicebank is available. Choose a voice in the Voice panel or import a voicebank.';
    }
    else if (!frontend) planError = `The synthesis engine for "${bank.kind}" voices could not be loaded.`;

    const phrases = [];
    try {
      const iter = planPartIter({
        part, tempo: app.tempo, bank, voice, bankParams, language, bankSig, frontendVersion: this._frontendVersion(frontend),
        detectLanguage, frameMs: FRAME_MS, sampleRate: SAMPLE_RATE, userDictionaries: this._dictionariesFor(voice),
        expressionsSig: state.expressions ? ex.expressionsSig : '',
        noteLanguages: autoLanguage,
        expDefaults: ex.expDefaults,
        customDefaults: ex.customDefaults,
        curveExpressions: ex.curveExpressions,
        settingsSig: es ? es.sig : '',
        pitchCurves: this._ownsPitch(bank, frontend),
        leadInFor: bankKey ? (group) => this._leadInFor(part.id, bankKey, group?.[0]?.note?.id) : null,
      });
      for (const input of iter) {
        phrases.push(this._makePhrase(state, input, planError));
        if (now() - this._sliceStart > SLICE_MS) {
          await yieldNow();
          this._sliceStart = now();
          if (this._destroyed) return;
        }
      }
    } catch (err) {
      console.error('[cantora] planning part failed', err);
      planError = `Could not prepare this part for singing: ${friendlyError(err)}`;
      for (const ph of phrases) ph.planError = planError;
    }
    // A newer pass may have replaced this part while we yielded.
    const latest = this.parts.get(part.id);
    if (latest && latest !== prev) return;
    state.incomplete = false;
    state.pitch = this._assemblePitch(phrases);
    state.plan = { partId: part.id, trackId: track.id, phrases };
    this._setPartState(state, phrases);
    this.emit('plan', part.id);
    if (planError) {
      this.emit('error', { stage: 'plan', partId: part.id, trackId: track.id, key: null, message: planError });
    }
  }

  _makePhrase(state, input, planError) {
    const ph = {
      key: input.key,
      partId: state.partId,
      trackId: state.trackId,
      index: input.index,
      startMs: input.startMs,
      endMs: input.endMs,
      durationMs: input.durationMs,
      notes: input.noteRefs,
      segments: [],
      status: 'pending',
      progress: 0,
      error: null,
      planError,
      relSegments: null,
      input,
    };
    // back-reference kept non-enumerable so plans stay JSON-serialisable
    Object.defineProperty(ph, 'state', { value: state, enumerable: false, writable: true });
    if (!planError) {
      const cached = this.planCache.get(input.key);
      if (cached) {
        // refresh LRU position
        this.planCache.delete(input.key);
        this.planCache.set(input.key, cached);
        this._setSegments(ph, cached);
      }
    }
    return ph;
  }

  _setSegments(ph, rel) {
    ph.relSegments = rel;
    const off = ph.startMs;
    ph.segments = rel.map((s) => ({ ...s, startMs: s.startMs + off, endMs: s.endMs + off }));
    ph.state._phonemes = null;
  }

  _setPartState(state, phrases) {
    const old = this.parts.get(state.partId);
    const oldPhrases = old ? old.phrases : [];
    for (const ph of phrases) this._addRef(ph);
    for (const ph of oldPhrases) {
      this._removeRef(ph);
      this._unplanned.delete(ph);
    }
    state.phrases = phrases;
    this.parts.set(state.partId, state);
    for (const ph of oldPhrases) if (!this.keyRefs.has(ph.key)) this._cancelJob(ph.key);
    for (const ph of phrases) {
      this._refreshStatus(ph);
      if (!ph.relSegments && !ph.planError) this._unplanned.add(ph);
      else this._syncJob(ph.key);
    }
    this._statsDirty();
  }

  _dropPart(partId) {
    const st = this.parts.get(partId);
    if (!st) return;
    this.parts.delete(partId);
    this._indexLink({ id: partId, linkId: null });
    this._leadInNeed.delete(partId);
    this._leadInGen.delete(partId);
    for (const ph of st.phrases) {
      this._removeRef(ph);
      this._unplanned.delete(ph);
      if (!this.keyRefs.has(ph.key)) this._cancelJob(ph.key);
    }
    this._statsDirty();
    this.emit('plan', partId);
  }

  _addRef(ph) {
    let set = this.keyRefs.get(ph.key);
    if (!set) this.keyRefs.set(ph.key, (set = new Set()));
    set.add(ph);
  }

  _removeRef(ph) {
    const set = this.keyRefs.get(ph.key);
    if (!set) return;
    set.delete(ph);
    if (!set.size) {
      this.keyRefs.delete(ph.key);
      // nobody needs this audio any more: do not bring it back after an eviction
      this._evictedRefs.delete(ph.key);
      this._freshKeys.delete(ph.key);
      this.renderedCurves.delete(ph.key);
      this._curveKeys.delete(ph.key);
    }
  }

  // =================================================================== rendered curves
  /** Store (or with null drop) the rendered curves of a key; the parts using it redraw their rendered lines. */
  _setRenderedCurves(key, curves) {
    const had = this.renderedCurves.has(key);
    if (curves) this.renderedCurves.set(key, curves);
    else this.renderedCurves.delete(key);
    this._curveKeys.delete(key);
    if (curves || had) this._renderedChanged(key);
  }

  _dropRenderedCurves(key) {
    this._curveKeys.delete(key);
    if (this.renderedCurves.delete(key)) this._renderedChanged(key);
  }

  /** Forget the assembled rendered lines of every part using a key (getPitchCurve rendered / getRealCurves). */
  _renderedChanged(key) {
    const refs = this.keyRefs.get(key);
    if (!refs) return;
    for (const ph of refs) {
      const st = ph.state;
      if (!st) continue;
      st._pitchRendered = null;
      st._pitchRenderedPlain = null;
      st._realCurves = null;
    }
  }

  _assemblePitch(phrases) {
    if (!phrases.length) return null;
    const fm = FRAME_MS;
    let s = Infinity;
    let e = -Infinity;
    for (const ph of phrases) {
      if (ph.input.firstNoteMs < s) s = ph.input.firstNoteMs;
      if (ph.input.lastNoteMs > e) e = ph.input.lastNoteMs;
    }
    if (!(e > s)) return null;
    const startMs = Math.floor(s / fm) * fm;
    const n = Math.ceil((e - startMs) / fm) + 1;
    const cents = new Float32Array(n).fill(NaN);
    for (const ph of phrases) {
      const inp = ph.input;
      const off = Math.round((inp.startMs - startMs) / fm);
      const a = Math.max(0, Math.floor((inp.firstNoteMs - inp.startMs) / fm));
      const b = Math.min(inp.nFrames, Math.ceil((inp.lastNoteMs - inp.startMs) / fm) + 1);
      for (let i = a; i < b; i++) {
        const j = off + i;
        if (j >= 0 && j < n) cents[j] = inp.cents[i];
      }
    }
    return { startMs, frameMs: fm, cents };
  }

  // =================================================================== phase B (frontend planning)
  /** True while a phrase waits for a phoneme timeline (or a frontend plan() is still running). */
  _hasPlannable() {
    if (this._planningKeys.size) return true;
    for (const ph of this._unplanned) if (!ph.relSegments && !ph.planError) return true;
    return false;
  }

  /** Up to `count` phrases waiting for a phoneme timeline, most urgent first (keys being planned are skipped). */
  _nextUnplanned(count = 12) {
    if (!this._unplanned.size) return [];
    const focus = this._focus();
    const scored = [];
    for (const ph of this._unplanned) {
      if (ph.relSegments || ph.planError || this.parts.get(ph.partId) !== ph.state) {
        this._unplanned.delete(ph);
        continue;
      }
      if (this._planningKeys.has(ph.key)) continue;
      scored.push({ ph, s: this._score(ph, focus) });
    }
    if (scored.length > count) {
      // partial selection: sort is fine for the sizes involved (thousands at most)
      scored.sort((a, b) => a.s - b.s);
      scored.length = count;
    } else {
      scored.sort((a, b) => a.s - b.s);
    }
    return scored.map((x) => x.ph);
  }

  /** Start loading the phonemizer (src/synth/phonemizers/index.js) once; resolves with the module or null. */
  _ensurePhonemizer() {
    if (this._phonState === 'ready') return Promise.resolve(this._phon);
    if (this._phonState === 'none' || this._phonState === 'failed') return Promise.resolve(null);
    if (this._phonPromise) return this._phonPromise;
    this._phonState = 'loading';
    this._phonPromise = (async () => {
      try {
        const m = await import(PHONEMIZER_URL);
        const r = typeof m.ready === 'function' ? m.ready() : m.ready;
        let settled = true;
        if (r && typeof r.then === 'function') {
          settled = false;
          const done = Promise.resolve(r).then(
            () => { settled = true; },
            (err) => {
              settled = true;
              console.warn('[cantora] phonemizer init failed', err);
            },
          );
          await withTimeout(done, 20000);
          if (!settled) {
            // languages that finish loading later still re-plan the song (the phonemizer key changes then)
            done.then(() => {
              if (!this._destroyed && this._phon === m) this._onPhonemizerChanged();
            });
          }
        }
        if (this._destroyed) return m;
        this._phon = m;
        this._phonState = 'ready';
        this._onPhonemizerChanged();
        return m;
      } catch (err) {
        this._phonFailures++;
        this._phonState = 'failed';
        console.warn('[cantora] phonemizer unavailable', err);
        if (this._phonFailures < 3) {
          later(() => {
            if (this._destroyed || this._phonState !== 'failed') return;
            this._phonState = 'idle';
            this._ensurePhonemizer();
          }, 15000);
        }
        this._dropPhonemizerTimelines();
        this._kick(); // continue planning with the fallback (explicit phonemes still work)
        return null;
      } finally {
        this._phonPromise = null;
      }
    })();
    return this._phonPromise;
  }

  /** The phonemizer became available (or its languages changed): every timeline is planned again. */
  _onPhonemizerChanged() {
    this._depsVersion++;
    this._dropPhonemizerTimelines();
    // language detection is available now and failed timelines may succeed: re-plan
    this._retryPlanErrors();
    this._markFull(true);
  }

  /** Forget timelines and preview audio that were made with another phonemizer state. */
  _dropPhonemizerTimelines() {
    this._planGen++;
    this.planCache.clear();
    for (const k of [...this.cache.map.keys()]) if (typeof k === 'string' && k.startsWith('pv:')) this.cache.delete(k);
  }

  _phonemizeFn() {
    const fn = this._phon?.phonemize;
    if (typeof fn === 'function') return fn;
    return () => {
      throw new Error('The lyrics converter (phonemizer) is not available, so lyrics cannot be turned into sounds yet. Reload the page, or type phonemes for the note manually.');
    };
  }

  _retryPlanErrors() {
    for (const st of this.parts.values()) {
      for (const ph of st.phrases) {
        if (!ph.planError || !st.bank || !st.frontend) continue;
        ph.planError = null;
        ph.error = null;
        this._refreshStatus(ph);
        this._unplanned.add(ph);
      }
    }
    this._statsDirty();
    this._kick();
  }

  async _planPhrase(ph) {
    const st = ph.state;
    if (ph.relSegments || ph.planError || this.parts.get(ph.partId) !== st) {
      this._unplanned.delete(ph);
      return;
    }
    const key = ph.key;
    const cached = this.planCache.get(key);
    let segs = cached || null;
    let error = null;
    if (!segs) {
      const gen = this._planGen;
      this._planningKeys.add(key);
      try {
        segs = await rejectAfter(
          planSegments(ph.input, {
            frontend: st.frontend, bank: st.bank, voice: st.voice, phonemize: this._phonemizeFn(), expressions: st.expressions,
            settings: st.engineSettings,
          }),
          this._planTimeout(st.kind, ph.durationMs),
          'The voice engine took too long to prepare this phrase.',
        );
      } catch (err) {
        error = friendlyError(err);
      } finally {
        this._planningKeys.delete(key);
        this._notifySettled();
      }
      if (this._destroyed) return;
      if (gen !== this._planGen) {
        // planned against data that has been invalidated meanwhile (voicebanks, phonemizer): plan again
        if (this.parts.get(ph.partId) !== st) this._unplanned.delete(ph);
        return;
      }
      if (segs) {
        this.planCache.set(key, segs);
        if (this.planCache.size > PLAN_CACHE_MAX) {
          const drop = this.planCache.size - PLAN_CACHE_MAX;
          let i = 0;
          for (const k of this.planCache.keys()) {
            if (i++ >= drop) break;
            if (!this.keyRefs.has(k)) this.planCache.delete(k);
          }
        }
      }
    }
    this._unplanned.delete(ph);
    // apply to every current phrase using this key
    const refs = this.keyRefs.get(key) || new Set([ph]);
    for (const p of refs) {
      if (p.relSegments || p.planError) continue;
      this._unplanned.delete(p);
      if (segs) this._setSegments(p, segs);
      else p.planError = error;
      this._refreshStatus(p);
      this._queuePlanEvent(p.partId);
    }
    if (error) {
      this.emit('error', { stage: 'plan', partId: ph.partId, trackId: ph.trackId, key, message: error });
      this._scheduleAutoRetry(key);
    } else {
      this._syncJob(key);
    }
    this._statsDirty();
    this._progressSoon();
  }

  _queuePlanEvent(partId) {
    this._planEventParts.add(partId);
    if (this._planEventTimer) return;
    this._planEventTimer = setTimeout(() => {
      this._planEventTimer = null;
      const ids = [...this._planEventParts];
      this._planEventParts.clear();
      for (const id of ids) this.emit('plan', id);
    }, PLAN_EVENT_MS);
  }

  // =================================================================== automatic retries
  /** A phrase failed for a possibly transient reason (plan error, worker crash / timeout): try again later. */
  _scheduleAutoRetry(key) {
    if (this._destroyed || !key) return;
    const n = this._autoRetry.get(key) || 0;
    if (n >= AUTO_RETRY_MAX) return;
    this._autoRetry.set(key, n + 1);
    const gen = this._retryGen;
    later(() => {
      if (this._destroyed || gen !== this._retryGen || !this.keyRefs.has(key)) return;
      this._retryKey(key);
    }, this._autoRetryMs * 2 ** n);
  }

  /** Clear the errors of one phrase key and plan / render it again. */
  _retryKey(key) {
    const refs = this.keyRefs.get(key);
    if (!refs) return;
    this.renderErrors.delete(key);
    for (const ph of refs) {
      const st = ph.state;
      if (ph.planError && st && st.bank && st.frontend && this.parts.get(ph.partId) === st) {
        ph.planError = null;
        ph.error = null;
        if (!ph.relSegments) this._unplanned.add(ph);
      }
      this._refreshStatus(ph);
      this._queuePlanEvent(ph.partId);
    }
    this._syncJob(key);
    this._statsDirty();
    this._progressSoon();
    this._kick();
  }

  // =================================================================== status / stats
  _refreshStatus(ph) {
    if (ph.planError) {
      ph.status = 'error';
      ph.error = ph.planError;
      ph.progress = 0;
      return;
    }
    if (this.cache.has(ph.key)) {
      ph.status = 'done';
      ph.progress = 1;
      ph.error = null;
      return;
    }
    const err = this.renderErrors.get(ph.key);
    if (err) {
      ph.status = 'error';
      ph.error = err;
      ph.progress = 0;
      return;
    }
    const job = this.jobs.get(ph.key);
    ph.error = null;
    ph.status = job && job.state === 'active' ? 'rendering' : 'pending';
    ph.progress = job ? job.progress || 0 : 0;
  }

  _refreshKey(key) {
    const refs = this.keyRefs.get(key);
    if (refs) for (const ph of refs) this._refreshStatus(ph);
  }

  _statsDirty() {
    this._stats = null;
  }

  /**
   * { total, done, rendering, pending, errors, planning, deferred } over all current phrases (optionally of some
   * tracks). deferred: phrases held back by the settings 'prerender' (off: only near the playhead / on screen)
   * and 'skipMutedTracks'; they are not counted in total / pending (nothing is working on them).
   */
  stats(trackIds = null) {
    if (!trackIds && this._stats) return this._stats;
    const only = trackIds ? new Set(trackIds) : null;
    const held = this._deferred;
    let total = 0;
    let done = 0;
    let rendering = 0;
    let errors = 0;
    let deferred = 0;
    for (const st of this.parts.values()) {
      if (only && !only.has(st.trackId)) continue;
      for (const ph of st.phrases) {
        if (held.size && ph.status === 'pending' && held.has(ph.key)) {
          deferred++;
          continue;
        }
        total++;
        if (ph.status === 'done') done++;
        else if (ph.status === 'rendering') rendering++;
        else if (ph.status === 'error') errors++;
      }
    }
    const s = {
      total, done, rendering, errors,
      pending: total - done - rendering - errors,
      planning: !!(this._loop || this._timer),
      deferred,
    };
    if (!trackIds) this._stats = s;
    return s;
  }

  get busy() {
    const s = this.stats();
    return s.planning || s.done + s.errors < s.total;
  }

  _progressSoon() {
    if (this._progressQueued || this._destroyed) return;
    this._progressQueued = true;
    queueMicrotask(() => {
      this._progressQueued = false;
      this._statsDirty();
      this.emit('progress', this.stats());
    });
  }

  // =================================================================== priority
  _focus() {
    const app = this.app;
    const tempo = app.tempo;
    const st = app.view?.state || {};
    const player = app.player;
    const playing = !!player?.playing;
    let tick = Number(playing ? player.positionTick : st.playheadTick);
    if (!Number.isFinite(tick)) tick = 0;
    const playMs = tempo ? tempo.tickToMs(Math.max(0, tick)) : 0;
    let v0 = 0;
    let v1 = 0;
    try {
      const vis = app.pianoroll?.visibleTicks?.();
      if (vis && tempo) {
        v0 = tempo.tickToMs(Math.max(0, vis[0]));
        v1 = tempo.tickToMs(Math.max(0, vis[1]));
      }
    } catch {
      /* ignore */
    }
    if (!(v1 > v0) && tempo) {
      const rx = st.rollX || {};
      const ppt = rx.pxPerTick > 0 ? rx.pxPerTick : 0.2;
      const t0 = Math.max(0, Number(rx.scrollTick) || 0);
      v0 = tempo.tickToMs(t0);
      v1 = tempo.tickToMs(t0 + 1400 / ppt);
    }
    const tracks = app.store.project.tracks || [];
    const anySolo = tracks.some((t) => t.solo);
    const audible = new Set();
    for (const t of tracks) if (anySolo ? t.solo : !t.mute) audible.add(t.id);
    return { playing, playMs, v0, v1, activePartId: st.activePartId, audible };
  }

  _score(ph, f) {
    let s;
    if (f.playing) {
      s = ph.endMs < f.playMs ? 5e7 + (f.playMs - ph.endMs) : Math.max(0, ph.startMs - f.playMs);
      if (ph.partId === f.activePartId) s -= 300;
    } else if (ph.endMs >= f.v0 && ph.startMs <= f.v1) {
      s = Math.max(0, ph.startMs - f.v0) * 0.01 + (ph.partId === f.activePartId ? 0 : 2e5);
    } else {
      const d = ph.startMs > f.v1 ? ph.startMs - f.v1 : f.v0 - ph.endMs;
      s = 1e6 + d;
      const dp = ph.startMs - f.playMs;
      if (dp >= 0) s = Math.min(s, 1e6 + dp * 0.5);
    }
    if (!f.audible.has(ph.trackId)) s += 1e8;
    return s;
  }

  /** Is this phrase's audio needed soon (playback horizon, or visible / just after the playhead while stopped)? */
  _isNear(ph, f) {
    if (f.playing) {
      if (!f.audible.has(ph.trackId)) return false;
      return ph.endMs >= f.playMs && ph.startMs <= f.playMs + PLAY_HORIZON_MS;
    }
    if (ph.endMs >= f.v0 && ph.startMs <= f.v1) return true;
    return ph.endMs >= f.playMs && ph.startMs <= f.playMs + IDLE_HORIZON_MS;
  }

  _keyNear(key, f) {
    const refs = this.keyRefs.get(key);
    if (!refs) return false;
    for (const ph of refs) if (this._isNear(ph, f)) return true;
    return false;
  }

  /** Bytes of cached audio that may be evicted to make room for needed phrases (memoised on the focus object). */
  _evictableBytes(f) {
    if (f._evictable != null) return f._evictable;
    let bytes = 0;
    for (const [k, e] of this.cache.map) if (!this.keyRefs.has(k) || !this._keyNear(k, f)) bytes += e.bytes;
    f._evictable = bytes;
    return bytes;
  }

  /** Should a referenced phrase that was evicted from memory be rendered again now? */
  _wantsEvicted(key, ph, f) {
    if (!this._keyNear(key, f)) return false;
    const est = Math.ceil(((ph.durationMs || 0) * (ph.input?.sampleRate || SAMPLE_RATE)) / 1000) * 4;
    if (this.cache.bytes + est <= this.cache.budget) return true;
    // only when something less needed can make room, so needed phrases never evict each other in a loop
    return this._evictableBytes(f) >= est;
  }

  /**
   * Evict audio until the cache is within budget: unreferenced audio first, then referenced phrases that are not
   * needed soon, and phrases near the playhead / on screen last. keepKey (just rendered) is never evicted.
   * Referenced keys that were evicted are remembered so they come back when they are needed.
   */
  _trimCache(keepKey = null) {
    const cache = this.cache;
    if (cache.bytes <= cache.budget) return [];
    const refd = (k) => this.keyRefs.has(k);
    const evicted = cache.trim((k) => k === keepKey || refd(k), cache.budget, { strict: true });
    if (cache.bytes > cache.budget) {
      const f = this._focus();
      evicted.push(...cache.trim((k) => k === keepKey || (refd(k) && this._keyNear(k, f)), cache.budget, { strict: true }));
    }
    if (cache.bytes > cache.budget) evicted.push(...cache.trim((k) => k === keepKey, cache.budget, { strict: true }));
    let any = false;
    for (const k of evicted) {
      if (!refd(k)) continue;
      // its rendered curves go with the audio (a re-render brings both back)
      this._dropRenderedCurves(k);
      this._evictedRefs.add(k);
      this._refreshKey(k);
      any = true;
    }
    if (any) {
      this._statsDirty();
      this._progressSoon();
    }
    return evicted;
  }

  // =================================================================== jobs
  /**
   * True when a job waits for a worker (held-back phrases do not count); with `affinity`, only jobs of that
   * pool affinity (they wait for their pinned worker).
   */
  _hasQueuedJobs(affinity = null) {
    for (const job of this.jobs.values()) {
      if (job.state !== 'queued' || this._deferred.has(job.key)) continue;
      if (affinity == null) return true;
      const ph = this._repr(job.key);
      if (ph && this._affinityOf(ph.state) === affinity) return true;
    }
    return false;
  }

  /** The scheduling rules in force: null when everything is rendered ahead (the default), else the switches. */
  _deferralMode() {
    let prerender = true;
    let skipMuted = false;
    try {
      prerender = this.app.settings?.get?.('prerender') !== false;
      skipMuted = this.app.settings?.get?.('skipMutedTracks') === true;
    } catch {
      /* defaults */
    }
    if (this._forceAll > 0 || (prerender && !skipMuted)) return null;
    return { prerender, skipMuted };
  }

  /** A renderAll() (export) needs this track's audio: nothing of it is held back. */
  _forced(trackId) {
    return this._forceAll > 0 || (this._forceTracks.get(trackId) || 0) > 0;
  }

  /**
   * Is a key held back? With 'skipMutedTracks', phrases of tracks that are not heard (muted, or another track
   * soloed) are not rendered; with 'prerender' false, only phrases near the playhead (playing: up to
   * PLAY_HORIZON_MS ahead; stopped: on screen or IDLE_HORIZON_MS after the playhead) are. A key used by several
   * phrases is rendered when any of them needs it.
   */
  _isDeferred(key, f, mode) {
    if (!mode) return false;
    const refs = this.keyRefs.get(key);
    if (!refs || !refs.size) return false;
    for (const ph of refs) {
      if (this._forced(ph.trackId)) return false;
      if (mode.skipMuted && !f.audible.has(ph.trackId)) continue;
      if (!mode.prerender && !this._isNear(ph, f)) continue;
      return false;
    }
    return true;
  }

  /** Replace the set of held-back keys (stats change when it does). */
  _setDeferred(next) {
    const cur = this._deferred;
    let same = cur.size === next.size;
    if (same) for (const k of next) if (!cur.has(k)) { same = false; break; }
    if (same) return;
    this._deferred = next;
    this._statsDirty();
    this._progressSoon();
  }

  /**
   * Queue a render job for a key when it has a planned phrase and no audio. getFocus (optional) returns the
   * current focus, computed once per pump.
   */
  _syncJob(key, getFocus = null) {
    const refs = this.keyRefs.get(key);
    if (!refs || !refs.size) {
      this._cancelJob(key);
      this._evictedRefs.delete(key);
      return;
    }
    // audio without rendered curves is rendered again only when they were asked for (whenRenderedCurves)
    const curvesOnly = this.cache.has(key);
    if ((curvesOnly && !this._curveKeys.has(key)) || this.renderErrors.has(key) || this.jobs.has(key)) return;
    let ph = null;
    for (const p of refs) {
      if (p.relSegments && !p.planError) {
        ph = p;
        break;
      }
    }
    if (!ph) return;
    // a timeline that starts before its phrase: the part is planned again with a longer lead-in first
    if (this._leadInShort(key)) return;
    if (this._evictedRefs.has(key) && !this._renderAllCount && !this._curveKeys.has(key)) {
      const f = typeof getFocus === 'function' ? getFocus() : this._focus();
      if (!this._wantsEvicted(key, ph, f)) return;
    }
    // a phrase cleared by invalidatePhrase is rendered fresh: no IndexedDB lookup, engines skip their caches;
    // a re-render for rendered curves skips the IndexedDB copy too (it is the audio already here)
    const fresh = this._freshKeys.has(key);
    this.jobs.set(key, { key, state: 'queued', id: null, tries: 0, progress: 0, persistTried: fresh || curvesOnly, fresh, curvesOnly });
    this._pumpSoon();
  }

  _cancelJob(key) {
    const job = this.jobs.get(key);
    if (!job) return;
    this.jobs.delete(key);
    if (job.state === 'active' && job.id != null) this.pool?.cancel(job.id);
    this._statsDirty();
  }

  _repr(key) {
    const refs = this.keyRefs.get(key);
    if (!refs) return null;
    for (const p of refs) if (p.relSegments && !p.planError) return p;
    return null;
  }

  _pumpSoon() {
    if (this._pumpQueued || this._destroyed) return;
    this._pumpQueued = true;
    queueMicrotask(() => {
      this._pumpQueued = false;
      try {
        this._pump();
      } catch (err) {
        console.error('[cantora] render scheduling failed', err);
      }
    });
  }

  _createPersist() {
    this.persist = new PersistentCache();
    this.persist.ready.then(() => this._wakeWaiting(), () => this._wakeWaiting());
    return this.persist;
  }

  _persistOn() {
    if (this.app.settings?.get?.('renderCachePersist') === false || typeof indexedDB === 'undefined') return false;
    if (!this.persist) this._createPersist();
    return this.persist.enabled;
  }

  /** The IndexedDB render cache for maintenance (deleting / clearing), created when needed; null without IndexedDB. */
  _persistStore() {
    if (typeof indexedDB === 'undefined') return null;
    return this.persist || this._createPersist();
  }

  _wakeWaiting() {
    let woke = false;
    for (const job of this.jobs.values()) {
      if (job.state === 'waiting') {
        job.state = 'queued';
        woke = true;
      }
    }
    if (woke) this._pumpSoon();
  }

  /** Hash of a phoneme timeline: persisted audio is only reused for exactly the same timeline. */
  _segHash(segs) {
    if (!segs || typeof segs !== 'object') return '0';
    let h = this._segHashes.get(segs);
    if (!h) {
      h = new Hasher().str(stableStringify(segs)).digest();
      this._segHashes.set(segs, h);
    }
    return h;
  }

  /** IndexedDB key: phrase key | engine kind @ backend version | timeline hash (null while the version is unknown). */
  _persistKey(key, kind, segHash, version) {
    let v = version;
    if (v == null) {
      const info = this.backendInfo.get(kind);
      if (!info || info.version == null) return null;
      v = info.version;
    }
    return `${key}|${kind}@${v}|${segHash || '0'}`;
  }

  _onBackendInfo(kind, version, error) {
    if (!kind) return;
    const cur = this.backendInfo.get(kind);
    if (cur && cur.version === version && cur.error === error) return;
    if (cur && cur.version != null && version == null && !error) return;
    this.backendInfo.set(kind, { version: version ?? null, error: error || null });
    this._wakeWaiting();
  }

  _pump() {
    if (this._destroyed) return;
    const hasWork = this._previewQueue.length || this.jobs.size || this._evictedRefs.size;
    if (!hasWork) {
      if (this._deferred.size) this._setDeferred(new Set());
      return;
    }
    let focus = null;
    const getFocus = () => focus || (focus = this._focus());
    // phrases evicted from memory come back when they are needed (visible / near the playhead)
    if (this._evictedRefs.size) {
      for (const k of [...this._evictedRefs]) if (!this.jobs.has(k)) this._syncJob(k, getFocus);
    }
    // phrases held back by 'prerender' / 'skipMutedTracks' (recomputed on every pump: the focus moves)
    const mode = this._deferralMode();
    const deferred = new Set();
    if (mode) {
      for (const job of this.jobs.values()) {
        if (job.state === 'queued' && this._isDeferred(job.key, getFocus(), mode)) deferred.add(job.key);
      }
    }
    this._setDeferred(deferred);
    if (!this._previewQueue.length && !this.jobs.size) return;
    const pool = this._ensurePool();
    if (!pool) return;
    const canAff = typeof pool.hasIdleFor === 'function';
    // previews first (they have a dedicated slot; a preview of a pinned bank waits for that bank's worker)
    if (this._previewQueue.length) {
      const keep = [];
      for (const item of this._previewQueue) {
        const aff = item.task.affinity || null;
        if (!(canAff ? pool.hasIdleFor(aff, true) : pool.hasIdle(true))) {
          keep.push(item);
          continue;
        }
        const id = pool.run(item.task, {
          onDone: (samples) => item.resolve(samples),
          onError: (message) => item.reject(new Error(message)),
        }, { preview: true });
        if (id == null) keep.push(item);
      }
      this._previewQueue = keep;
    }
    const blocked = new Set(); // affinities whose pinned worker is busy
    for (;;) {
      if (!pool.hasIdle(false)) {
        // a worker still busy with a cancelled phrase is restarted when other phrases are waiting
        if (this._hasQueuedJobs() && typeof pool.reclaim === 'function' && pool.reclaim() > 0) continue;
        break;
      }
      let best = null;
      let bestPh = null;
      let bestAff = '';
      let bestScore = Infinity;
      for (const job of this.jobs.values()) {
        if (job.state !== 'queued' || deferred.has(job.key)) continue;
        const ph = this._repr(job.key);
        if (!ph) continue;
        const aff = this._affinityOf(ph.state);
        if (aff && blocked.has(aff)) continue;
        const s = this._score(ph, getFocus());
        if (s < bestScore) {
          bestScore = s;
          best = job;
          bestPh = ph;
          bestAff = aff;
        }
      }
      if (!best) break;
      if (bestAff && canAff && !pool.hasIdleFor(bestAff)) {
        blocked.add(bestAff);
        continue;
      }
      const r = this._dispatch(best, bestPh, bestAff);
      if (r === 'blocked') blocked.add(bestAff);
      else if (!r) break;
    }
  }

  /** Start a job. Returns false when the pool could not take it, 'blocked' when its pinned worker is busy. */
  _dispatch(job, ph, affinity = '') {
    const st = ph.state;
    const kind = st.kind;
    if (!st.bank || !kind) {
      this.jobs.delete(job.key);
      return true;
    }
    job.segHash = this._segHash(ph.relSegments);
    if (!job.persistTried && this._persistOn()) {
      if (!this.persist.isReady) {
        job.state = 'waiting';
        return true;
      }
      const info = this.backendInfo.get(kind);
      if (info === undefined) {
        // learn the backend version first (persisted audio is only valid for the same engine version)
        this.backendInfo.set(kind, null);
        this.pool.preload(kind);
        later(() => {
          if (this.backendInfo.get(kind) === null) this._onBackendInfo(kind, null, 'timeout');
        }, 4000);
        job.state = 'waiting';
        return true;
      }
      if (info === null) {
        job.state = 'waiting';
        return true;
      }
      job.persistTried = true;
      const pkey = this._persistKey(job.key, kind, job.segHash);
      if (pkey && this.persist.has(pkey)) {
        job.state = 'loading';
        const persist = this.persist;
        persist.get(pkey).then((r) => {
          if (this.jobs.get(job.key) !== job) return;
          if (r && r.samples) {
            this.jobs.delete(job.key);
            // rendered curves stored with the audio (records from before they were stored have none)
            const rp = r.curves ? this._repr(job.key) : null;
            const curves = rp ? validEditorCurves(r.curves, rp.input.nFrames, rp.input.frameMs) : null;
            if (curves) this._setRenderedCurves(job.key, curves);
            this._onRendered(job.key, r.samples, r.sampleRate, { fromDisk: true, kind });
            // asked for curves the stored copy does not have: render it again for them
            if (!curves && this._curveKeys.has(job.key)) this._syncJob(job.key);
          } else {
            job.state = 'queued';
            this._pumpSoon();
          }
        }, () => {
          if (this.jobs.get(job.key) !== job) return;
          job.state = 'queued';
          this._pumpSoon();
        });
        return true;
      }
    }
    let req;
    try {
      req = phraseRequest(ph.input, {
        kind, voice: st.voice, segments: ph.relSegments, expressions: st.expressions, settings: st.engineSettings, fresh: !!job.fresh,
      });
    } catch (err) {
      this.jobs.delete(job.key);
      this._failKey(job.key, friendlyError(err));
      return true;
    }
    const task = {
      req, bank: sanitizeBank(st.bank), bankKey: st.bankKey, affinity: affinity || this._affinityOf(st) || null,
      ...this._jobTimeouts(kind, ph.durationMs),
    };
    // engines that sing their own pitch return what they sang (getPitchCurve rendered, getRealCurves)
    if (this._wantsCurves(st)) task.collectCurves = true;
    job.state = 'active';
    job.progress = 0;
    job.kind = kind;
    job.collectCurves = !!task.collectCurves;
    const id = this.pool.run(task, {
      onDone: (samples, info) => this._onJobDone(job, samples, info),
      onError: (message, info) => this._onJobError(job, message, info),
      onProgress: (v) => {
        if (this.jobs.get(job.key) !== job) return;
        job.progress = Number(v) || 0;
        const refs = this.keyRefs.get(job.key);
        if (refs) for (const p of refs) p.progress = job.progress;
        this._progressSoon();
      },
    });
    if (id == null) {
      job.state = 'queued';
      return task.affinity ? 'blocked' : false;
    }
    job.id = id;
    if (job.fresh) this._freshKeys.delete(job.key);
    this._refreshKey(job.key);
    this._statsDirty();
    this._progressSoon();
    return true;
  }

  _onJobDone(job, samples, info) {
    if (this._destroyed || this.jobs.get(job.key) !== job) return;
    this.jobs.delete(job.key);
    if (!(samples instanceof Float32Array)) {
      this._curveKeys.delete(job.key);
      this._failKey(job.key, 'The synthesis engine returned no audio.');
      return;
    }
    let curves = null;
    if (job.collectCurves) {
      // the engine's predicted pitch / variances, on the phrase's editor frames (set before 'phrase' is emitted)
      const ph = this._repr(job.key);
      try {
        curves = info?.curves && ph ? toEditorCurves(info.curves, ph.input.nFrames, ph.input.frameMs) : null;
      } catch {
        curves = null;
      }
      this._setRenderedCurves(job.key, curves);
    } else {
      this._curveKeys.delete(job.key);
    }
    this._onRendered(job.key, samples, info?.sampleRate || SAMPLE_RATE, {
      version: info?.version ?? null, kind: job.kind, segHash: job.segHash, curves,
    });
  }

  _onJobError(job, message, info) {
    if (this._destroyed || this.jobs.get(job.key) !== job) return;
    // A worker that died before it started (pool.js then retries through a blob bootstrap or falls back to the
    // main thread) says nothing about the phrase: queue it again without using up its retry (bounded).
    const startup = info?.crash && info.startup && (job.startupCrashes || 0) < 4;
    if (startup || (info?.crash && job.tries < 1)) {
      if (startup) job.startupCrashes = (job.startupCrashes || 0) + 1;
      else job.tries++;
      job.state = 'queued';
      job.id = null;
      this._refreshKey(job.key);
      this._pumpSoon();
      return;
    }
    this.jobs.delete(job.key);
    if (job.curvesOnly && this.cache.has(job.key)) {
      // only the rendered curves were missing: the audio is still good, so this is no phrase error
      this._curveKeys.delete(job.key);
      const first = [...(this.keyRefs.get(job.key) || [])][0] || null;
      this.emit('error', { stage: 'curves', key: job.key, partId: first?.partId, trackId: first?.trackId, message });
      this._refreshKey(job.key);
      this._progressSoon();
      for (const ph of this.keyRefs.get(job.key) || []) this.emit('phrase', { trackId: ph.trackId, partId: ph.partId, key: job.key, status: 'done' });
      return;
    }
    this._curveKeys.delete(job.key);
    this._failKey(job.key, message);
    // a crashed or hung worker is usually transient (memory pressure, a stuck engine): try again later
    if (info?.crash) this._scheduleAutoRetry(job.key);
  }

  _failKey(key, message) {
    this.renderErrors.set(key, message);
    this._refreshKey(key);
    const refs = this.keyRefs.get(key);
    const first = refs ? [...refs][0] : null;
    if (refs) for (const ph of refs) this.emit('phrase', { trackId: ph.trackId, partId: ph.partId, key, status: 'error' });
    this.emit('error', { stage: 'render', key, partId: first?.partId, trackId: first?.trackId, message });
    this._statsDirty();
    this._progressSoon();
    this._pumpSoon();
  }

  _onRendered(key, samples, sampleRate, meta = {}) {
    this.cache.set(key, samples, sampleRate);
    this.renderErrors.delete(key);
    this._evictedRefs.delete(key);
    this._autoRetry.delete(key);
    this._trimCache(key);
    this._refreshKey(key);
    const refs = this.keyRefs.get(key);
    if (refs) for (const ph of refs) this.emit('phrase', { trackId: ph.trackId, partId: ph.partId, key, status: 'done' });
    if (!meta.fromDisk && meta.kind && meta.version != null && meta.segHash && this._persistOn()) {
      const gen = this._persistGen;
      const keyGen = this._keyGen.get(key) || 0;
      const persist = this.persist;
      const pkey = this._persistKey(key, meta.kind, meta.segHash, meta.version);
      // rendered curves are stored with the audio (replacing a copy stored without them)
      const curves = meta.curves || null;
      const opts = curves ? { curves, curveBytes: editorCurveBytes(curves), replace: true } : null;
      later(() => {
        // skipped when the phrase is gone or the cache was invalidated / cleared meanwhile
        if (this._destroyed || gen !== this._persistGen || this.persist !== persist || !this.keyRefs.has(key)) return;
        if ((this._keyGen.get(key) || 0) !== keyGen) return; // this phrase was cleared (invalidatePhrase) since
        if (pkey) persist.put(pkey, samples, sampleRate, opts);
      }, this._persistDelay);
    }
    this._statsDirty();
    this._progressSoon();
    this._pumpSoon();
  }

  // =================================================================== public API (contract B)
  /** -> { partId, trackId, phrases: [{ key, startMs, endMs, segments, notes, status, progress, error }] } | null (absolute ms). */
  getPartPlan(partId) {
    return this.parts.get(partId)?.plan || null;
  }

  /**
   * -> { startMs, frameMs, cents: Float32Array } | null (absolute MIDI cents, NaN where no pitch): the pitch the
   * editor computes from the notes, transitions, vibrato and pitch curves (what the UTAU engine sings).
   * opts.humanize === false returns the same line without the slow humanize drift (for edits that bake the
   * rendered pitch into notes / curves, which would otherwise count the drift twice).
   * opts.rendered === true returns what was actually sung where the engine sings its own pitch (DiffSinger's
   * pitch model, its prediction plus the drawn pitd / note vibrato; OpenUtau Ctrl+R "Load rendered pitch"):
   * those phrases' rendered pitch (once rendered; see whenRenderedCurves), the editor line elsewhere, plus
   * `rendered: Uint8Array` (1 on frames taken from the rendered pitch) when any frame is. The rendered pitch has no
   * humanize drift of its own. Cached per plan.
   */
  getPitchCurve(partId, opts = null) {
    const st = this.parts.get(partId);
    if (!st || !st.pitch) return null;
    const plain = !!opts && opts.humanize === false;
    if (opts && opts.rendered === true) return this._renderedPitch(st, plain);
    if (!plain) return st.pitch;
    return this._plainPitch(st);
  }

  /** The editor line of a part's state with every phrase's rendered pitch on top (getPitchCurve rendered). */
  _renderedPitch(st, plain) {
    const slot = plain ? '_pitchRenderedPlain' : '_pitchRendered';
    if (st[slot]) return st[slot];
    const base = plain ? this._plainPitch(st) : st.pitch;
    const fm = base.frameMs;
    let cents = null;
    let mask = null;
    for (const ph of st.phrases) {
      const rc = this.renderedCurves.get(ph.key);
      if (!hasEnginePitch(rc)) continue;
      const inp = ph.input;
      if (!cents) {
        cents = base.cents.slice();
        mask = new Uint8Array(cents.length);
      }
      const off = Math.round((inp.startMs - base.startMs) / fm);
      const a = Math.max(0, Math.floor((inp.firstNoteMs - inp.startMs) / fm));
      const b = Math.min(inp.nFrames, rc.cents.length, Math.ceil((inp.lastNoteMs - inp.startMs) / fm) + 1);
      for (let i = a; i < b; i++) {
        const j = off + i;
        if (j < 0 || j >= cents.length) continue;
        const c = rc.cents[i];
        if (c === c) {
          cents[j] = c;
          mask[j] = 1;
        }
      }
    }
    const res = cents ? { startMs: base.startMs, frameMs: fm, cents, rendered: mask } : base;
    st[slot] = res;
    return res;
  }

  /**
   * Real curves of a part (OpenUtau "Show real curves"): the variance curves the engine predicted and sang —
   * { startMs, frameMs, curves: { ene?, bre?, voic?, tenc? }: Float32Array (NaN where no phrase has them),
   * units: { ene: 'dB', bre: 'dB', voic: 'dB', tenc: 'tension' } } (DiffSinger energy / breathiness / voicing in
   * dB, tension in its model units, after the part's own curves were applied), or null when no phrase of the part
   * has them yet (only engines that sing their own pitch report them; audio restored from the browser's render
   * cache without them gets them through whenRenderedCurves). Absolute ms on the editor frame grid. Cached.
   */
  getRealCurves(partId) {
    const st = this.parts.get(partId);
    if (!st || !st.phrases.length) return null;
    if (st._realCurves) return st._realCurves;
    if (st._realCurves === false) return null;
    const ids = Object.values(RENDERED_CURVE_IDS);
    const fm = FRAME_MS;
    let s = Infinity;
    let e = -Infinity;
    const have = new Set();
    const list = [];
    for (const ph of st.phrases) {
      const rc = this.renderedCurves.get(ph.key);
      if (!rc) continue;
      let any = false;
      for (const id of ids) {
        if (rc[id] instanceof Float32Array) {
          have.add(id);
          any = true;
        }
      }
      if (!any) continue;
      list.push({ ph, rc });
      if (ph.startMs < s) s = ph.startMs;
      if (ph.endMs > e) e = ph.endMs;
    }
    if (!list.length || !(e > s)) {
      st._realCurves = false;
      return null;
    }
    const startMs = Math.floor(s / fm) * fm;
    const n = Math.max(1, Math.ceil((e - startMs) / fm));
    const curves = {};
    for (const id of have) curves[id] = new Float32Array(n).fill(NaN);
    // whole phrases first (lead-in / tail included), then every phrase's sung range on top of its neighbours'
    for (const core of [false, true]) {
      for (const { ph, rc } of list) {
        const inp = ph.input;
        const off = Math.round((inp.startMs - startMs) / fm);
        const a = core ? Math.max(0, Math.floor((inp.firstNoteMs - inp.startMs) / fm)) : 0;
        const b = core ? Math.min(inp.nFrames, Math.ceil((inp.lastNoteMs - inp.startMs) / fm) + 1) : inp.nFrames;
        for (const id of have) {
          const src = rc[id];
          if (!(src instanceof Float32Array)) continue;
          const dst = curves[id];
          const lim = Math.min(b, src.length);
          for (let i = a; i < lim; i++) {
            const j = off + i;
            if (j >= 0 && j < n && src[i] === src[i]) dst[j] = src[i];
          }
        }
      }
    }
    const units = {};
    for (const id of have) units[id] = RENDERED_CURVE_UNITS[id];
    st._realCurves = { startMs, frameMs: fm, curves, units };
    return st._realCurves;
  }

  /**
   * Make sure the phrases of a part (all parts when partId is null; opts.trackIds limits them to some tracks)
   * whose engine sings its own pitch have rendered curves: phrases still to be rendered are rendered (whatever
   * Pre-render / Skip muted tracks say), and audio restored from the browser's render cache without curves is
   * rendered again for them (cheap while the engine still has the phrase in its memo). Resolves with { total,
   * ready, failed } counts of those phrases once nothing is pending; never rejects. Other engines have nothing to
   * wait for ({ total: 0 }).
   */
  async whenRenderedCurves(partId = null, opts = {}) {
    if (partId && typeof partId === 'object' && !Array.isArray(partId)) {
      opts = partId;
      partId = null;
    }
    opts = opts || {};
    const trackIds = Array.isArray(opts.trackIds) ? new Set(opts.trackIds.map(String)) : null;
    const empty = { total: 0, ready: 0, failed: 0 };
    if (this._destroyed) return empty;
    this.flush();
    await this.whenIdle();
    if (this._destroyed) return empty;
    const select = () => {
      const out = [];
      for (const st of this.parts.values()) {
        if (partId != null && String(st.partId) !== String(partId)) continue;
        if (trackIds && !trackIds.has(String(st.trackId))) continue;
        if (this._wantsCurves(st)) out.push(st);
      }
      return out;
    };
    // nothing of these tracks is held back while waiting (like renderAll)
    const forced = [...new Set(select().map((st) => st.trackId))];
    for (const id of forced) this._forceTracks.set(id, (this._forceTracks.get(id) || 0) + 1);
    const asked = new Set();
    try {
      return await new Promise((resolve) => {
        let finished = false;
        const offs = [];
        const finish = (res) => {
          if (finished) return;
          finished = true;
          this._curveWaits.delete(check);
          for (const off of offs) off();
          // a request that got no job (failed, or its phrase was planned again) is not left behind
          for (const k of asked) if (!this.jobs.has(k)) this._curveKeys.delete(k);
          resolve(res);
        };
        const check = () => {
          if (finished) return;
          if (this._destroyed) {
            finish(empty);
            return;
          }
          let total = 0;
          let ready = 0;
          let failed = 0;
          let pending = 0;
          for (const st of select()) {
            for (const ph of st.phrases) {
              total++;
              const key = ph.key;
              if (this.renderedCurves.has(key)) {
                ready++;
                continue;
              }
              if (ph.planError || this.renderErrors.has(key)) {
                failed++;
                continue;
              }
              if (!ph.relSegments || this.jobs.has(key) || this._planningKeys.has(key)) {
                pending++;
                continue;
              }
              if (!asked.has(key)) {
                // cached audio without curves is rendered again; evicted audio comes back whatever the focus
                asked.add(key);
                this._curveKeys.add(key);
                this._syncJob(key);
              }
              if (this.jobs.has(key) || this._leadInShort(key)) pending++;
              else failed++;
            }
          }
          const planning = !!(this._loop || this._timer) || this._hasPlannable();
          if (!planning && !pending) finish({ total, ready, failed });
        };
        this._curveWaits.add(check);
        offs.push(this.on('phrase', check), this.on('plan', check), this.on('progress', check));
        this.whenIdle().then(check);
        check();
      });
    } finally {
      for (const id of forced) {
        const k = (this._forceTracks.get(id) || 0) - 1;
        if (k > 0) this._forceTracks.set(id, k);
        else this._forceTracks.delete(id);
      }
      this._pumpSoon();
    }
  }

  /** getPitchCurve without the humanize drift (cached per plan). */
  _plainPitch(st) {
    if (st._pitchPlain) return st._pitchPlain;
    const fm = st.pitch.frameMs;
    const cents = st.pitch.cents.slice();
    for (const ph of st.phrases) {
      const inp = ph.input;
      const drift = inp.drift; // the drift computePitch added to this phrase (null: none)
      if (!drift) continue;
      const off = Math.round((inp.startMs - st.pitch.startMs) / fm);
      const a = Math.max(0, Math.floor((inp.firstNoteMs - inp.startMs) / fm));
      const b = Math.min(inp.nFrames, Math.ceil((inp.lastNoteMs - inp.startMs) / fm) + 1);
      for (let i = a; i < b; i++) {
        const j = off + i;
        if (j < 0 || j >= cents.length) continue;
        const c = inp.cents[i];
        if (c === c) cents[j] = c - drift[i];
      }
    }
    st._pitchPlain = { startMs: st.pitch.startMs, frameMs: fm, cents };
    return st._pitchPlain;
  }

  /** -> [{ noteId, phonemes: string[] }] for every planned note of a part. */
  getPhonemes(partId) {
    const st = this.parts.get(partId);
    if (!st) return [];
    if (st._phonemes) return st._phonemes;
    const out = [];
    for (const ph of st.phrases) {
      for (const r of phonemesByNote(ph.input.notes, ph.relSegments || [])) out.push(r);
    }
    st._phonemes = out;
    return out;
  }

  /**
   * Rap Tone / Intonation the renderer sings for the rapped notes of a part (Synthesizer V Rap Intonation lane;
   * SV getComputedAttributesForGroup rapTone / rapIntonation; see pitch.js rapAttributes):
   * Map(noteId -> { tone, intonation, accent, auto: { tone, intonation }, final }). tone in semitones above the
   * note at its start, intonation = rise to the note end (1 = 400 cents); auto.* true where the automatic value
   * applies (note.rap.tone / intonation unset). Sung (non-rap) and muted notes are absent. Cached per plan.
   */
  getRapAttributes(partId) {
    const st = this.parts.get(partId);
    if (!st) return new Map();
    if (st._rap) return st._rap;
    const out = new Map();
    const voice = st.voice || {};
    for (const ph of st.phrases) {
      const notes = ph.input?.notes || [];
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (!n || n.id == null || !isRapNote(n, voice)) continue;
        const next = notes[i + 1];
        const final = !next || next.startMs - n.endMs > NEW_ATTACK_GAP_MS;
        out.set(n.id, rapAttributes(n, voice, final));
      }
    }
    st._rap = out;
    return out;
  }

  /** Phrase of a part that covers an absolute ms position (or null). */
  phraseAt(partId, ms) {
    const st = this.parts.get(partId);
    if (!st) return null;
    for (const ph of st.phrases) if (ms >= ph.startMs && ms < ph.endMs) return ph;
    return null;
  }

  /**
   * Rendered audio of a track's current phrases: [{ startMs, samples, sampleRate, key, partId }] (absolute ms, >= 0).
   * `samples` keeps its identity between calls until the phrase's audio changes (consumers cache buffers and
   * waveform peaks by it); a phrase starting before 0 ms gets a cached copy without the part before 0, faded in
   * over 4 ms (playback and mixdown only fade where they cut a clip themselves, so a hard cut here would click).
   */
  getTrackAudio(trackId) {
    const out = [];
    const track = this.app.store.track(trackId);
    if (!track) return out;
    for (const part of track.parts || []) {
      if (!part || part.type === 'audio') continue;
      const st = this.parts.get(part.id);
      if (!st) continue;
      for (const ph of st.phrases) {
        const e = this.cache.peek(ph.key);
        if (!e) continue;
        let samples = e.samples;
        let startMs = ph.startMs;
        if (startMs < 0) {
          const skip = Math.round((-startMs * e.sampleRate) / 1000);
          if (skip >= samples.length) continue;
          // cached per entry: a new cache entry (new audio for the key) gets new copies
          if (!e.views) e.views = new Map();
          let view = e.views.get(skip);
          if (!view) {
            view = headCut(samples, skip, e.sampleRate);
            e.views.set(skip, view);
          }
          samples = view;
          startMs = 0;
        }
        out.push({ startMs, samples, sampleRate: e.sampleRate, key: ph.key, partId: part.id });
      }
    }
    return out;
  }

  /**
   * Make sure every phrase (optionally only of opts.trackIds) is rendered. onProgress({ done, total, … }) is
   * called as phrases finish. Resolves with the final stats (phrases that failed count as errors).
   */
  async renderAll(onProgress, opts = {}) {
    if (typeof onProgress === 'object' && onProgress) {
      opts = onProgress;
      onProgress = opts.onProgress;
    }
    const trackIds = Array.isArray(opts.trackIds) ? opts.trackIds : null;
    this._renderAllCount++;
    if (this._renderAllCount === 1) this._savedBudget = this.cache.budget;
    // an export renders its tracks whatever 'prerender' / 'skipMutedTracks' say
    if (trackIds) for (const id of trackIds) this._forceTracks.set(id, (this._forceTracks.get(id) || 0) + 1);
    else this._forceAll++;
    if (this._deferred.size) {
      const next = new Set();
      for (const k of this._deferred) if (this._isDeferred(k, this._focus(), this._deferralMode())) next.add(k);
      this._setDeferred(next);
    }
    try {
      this.flush();
      await this.whenIdle();
      // Everything must fit in memory at once while exporting: raise the budget for the duration.
      const need = this._estimateBytes(trackIds);
      if (need > this.cache.budget) this.cache.budget = Math.min(Math.ceil(need * 1.15), 3 * 1024 * 1024 * 1024);
      for (const key of [...this._evictedRefs]) this._syncJob(key);
      this._pumpSoon();
      await new Promise((resolve) => {
        let finished = false;
        const offs = [];
        const check = () => {
          if (finished) return;
          const s = this.stats(trackIds);
          try {
            onProgress?.(s);
          } catch (err) {
            console.error(err);
          }
          const planning = !!(this._loop || this._timer) || this._hasPlannable();
          if (!planning && s.done + s.errors >= s.total) {
            finished = true;
            for (const off of offs) off();
            resolve();
          }
        };
        offs.push(this.on('progress', check), this.on('plan', check), this.on('phrase', check));
        this.whenIdle().then(check);
        check();
      });
      return this.stats(trackIds);
    } finally {
      this._renderAllCount--;
      if (trackIds) {
        for (const id of trackIds) {
          const n = (this._forceTracks.get(id) || 0) - 1;
          if (n > 0) this._forceTracks.set(id, n);
          else this._forceTracks.delete(id);
        }
      } else this._forceAll = Math.max(0, this._forceAll - 1);
      this._pumpSoon(); // held-back phrases are held back again
      if (this._renderAllCount === 0 && this._savedBudget) {
        this.cache.budget = this._savedBudget;
        this._savedBudget = 0;
        // give the export's extra memory back (needed phrases are kept longest and come back when evicted)
        if (!this._destroyed) this._trimCache(null);
      }
    }
  }

  /** Bytes needed to hold the rendered audio of all current phrases (optionally of some tracks). */
  _estimateBytes(trackIds = null) {
    const only = trackIds ? new Set(trackIds) : null;
    const keys = new Map();
    for (const st of this.parts.values()) {
      if (only && !only.has(st.trackId)) continue;
      for (const ph of st.phrases) keys.set(ph.key, ph.durationMs);
    }
    let bytes = 0;
    for (const ms of keys.values()) bytes += Math.ceil((ms * SAMPLE_RATE) / 1000) * 4;
    return bytes;
  }

  /**
   * Render a single note (voice library audition, lyric preview). -> Promise<Float32Array> at 44100 Hz.
   * opts: { bankId, tone, lyric, durationMs, language, voice }
   */
  async previewNote(opts = {}) {
    const app = this.app;
    if (this._destroyed) throw new Error('The renderer has been stopped.');
    await withTimeout(this._ensurePhonemizer(), 8000);
    let bank = app.voices?.get?.(opts.bankId) || null;
    if (!bank) bank = app.voices?.resolve?.(opts.bankId, opts.language || null) || null;
    if (!bank) throw new Error('No voicebank is installed. Install a voicebank to hear a preview.');
    const frontend = await this._frontend(bank.kind);
    if (!frontend) throw new Error(`The synthesis engine for "${bank.kind}" voices could not be loaded.`);
    const tv = app.activeTrack?.voice;
    const voice = {
      ...defaultVoiceSettings(bank.id),
      ...(tv && tv.bankId === bank.id ? tv : {}),
      ...(opts.voice || {}),
      bankId: bank.id,
    };
    if (opts.language) voice.language = opts.language;
    const lyric = String(opts.lyric ?? app.settings?.get?.('defaultLyric') ?? 'la');
    const detectLanguage = typeof this._phon?.detectLanguage === 'function' ? this._phon.detectLanguage : undefined;
    const autoLanguage = this._autoLanguage();
    const language = resolveLanguage(voice, bank, [{ lyric }], autoLanguage ? detectLanguage : undefined);
    const bankSig = bankSignature(bank);
    this._learnSettingKeys(bank.kind, frontend);
    const es = this._engineSettings(bank.kind);
    const previewOpts = {
      bank, voice, bankParams: pitchDefaultsForBank(bank, voice), lyric,
      tone: Number.isFinite(opts.tone) ? opts.tone : 60,
      durationMs: Number.isFinite(opts.durationMs) ? opts.durationMs : 600,
      language, bankSig, frontendVersion: this._frontendVersion(frontend), detectLanguage,
      userDictionaries: this._dictionariesFor(voice),
      expressionsSig: this._exprSig(),
      settingsSig: es ? es.sig : '',
      noteLanguages: autoLanguage,
    };
    const input = buildPreviewInput(previewOpts);
    if (!input) throw new Error('Nothing to preview.');
    const key = `pv:${input.key}`;
    const hit = this.cache.get(key);
    if (hit) return hit.samples;
    const pending = this._previewPending.get(key);
    if (pending) return pending;
    const settings = es ? es.values : null;
    const p = (async () => {
      const planOpts = { frontend, bank, voice, phonemize: this._phonemizeFn(), expressions: this._expressions(), settings };
      let inp = input;
      let segments = await planSegments(inp, planOpts);
      // a preutterance longer than the preview's lead-in (start aliases, breaths): plan once more with room for it
      const deficit = this._leadDeficit(segments);
      if (deficit > FRAME_MS) {
        const lead = Math.min(MAX_LEAD_IN_MS, (inp.firstNoteMs - inp.startMs) + Math.ceil((deficit + LEAD_IN_MARGIN_MS) / FRAME_MS) * FRAME_MS);
        const longer = buildPreviewInput({ ...previewOpts, leadInMs: lead });
        if (longer) {
          inp = longer;
          segments = await planSegments(inp, planOpts);
        }
      }
      const req = phraseRequest(inp, { kind: bank.kind, voice, segments, expressions: this._expressions(), settings });
      // a bank pinned to one worker (DiffSinger) is previewed there too, so it is not loaded a second time
      const affinity = this._affinityOf({ bank, kind: bank.kind, frontend }) || null;
      const task = { req, bank: sanitizeBank(bank), bankKey: `${bank.id}:${bankSig}`, affinity, ...this._jobTimeouts(bank.kind, inp.durationMs) };
      const samples = await new Promise((resolve, reject) => {
        this._previewQueue.push({ task, resolve, reject });
        this._pumpSoon();
      });
      if (!(samples instanceof Float32Array)) throw new Error('The synthesis engine returned no audio.');
      const out = trimLeadingSilence(samples, inp.sampleRate);
      this.cache.set(key, out, inp.sampleRate, { preview: true });
      this._trimCache(key);
      return out;
    })();
    this._previewPending.set(key, p);
    try {
      return await p;
    } finally {
      this._previewPending.delete(key);
    }
  }

  /**
   * Forget plans and rendered audio and render everything again (e.g. after a voicebank's files changed).
   * The persisted (IndexedDB) audio of the current phrases is deleted too, so nothing is replayed from disk,
   * unless opts.keepPersistent; opts.persistent clears the whole IndexedDB render cache. The render workers are
   * restarted so engine caches (decoded samples, analysis) are rebuilt. Resolves (never rejects) when the
   * persisted audio has been removed.
   */
  invalidate(opts = {}) {
    const referenced = new Set(this.keyRefs.keys());
    for (const key of [...this.jobs.keys()]) this._cancelJob(key);
    this.cache.clear();
    this.planCache.clear();
    this.renderErrors.clear();
    this._evictedRefs.clear();
    for (const key of [...this.renderedCurves.keys()]) this._dropRenderedCurves(key);
    this._curveKeys.clear();
    this._forgetLeadIns();
    this._autoRetry.clear();
    this._retryGen++;
    this._persistGen++;
    this._planGen++;
    invalidateBankCaches();
    if (this.pool) {
      if (typeof this.pool.restart === 'function') this.pool.restart();
      else this.pool.forgetBanks();
    }
    this._depsVersion++;
    const fronts = new Set();
    for (const st of this.parts.values()) if (st.frontend) fronts.add(st.frontend);
    for (const f of fronts) {
      try {
        f.invalidate?.(); // no bank id: every bank's engine tables
      } catch {
        /* ignore */
      }
    }
    let done = Promise.resolve();
    const persist = opts.persistent || !opts.keepPersistent ? this._persistStore() : null;
    if (persist) {
      try {
        if (opts.persistent) done = persist.clear();
        else if (referenced.size) {
          done = persist.deleteWhere((pkey) => {
            const i = pkey.indexOf('|');
            return referenced.has(i < 0 ? pkey : pkey.slice(0, i));
          });
        }
      } catch {
        done = Promise.resolve();
      }
    }
    for (const st of this.parts.values()) st.incomplete = true;
    this._statsDirty();
    this._markFull(true);
    return Promise.resolve(done).then(() => undefined, () => undefined);
  }

  /**
   * OpenUtau "Clear cache of phrase": forget the rendered audio (memory and the IndexedDB render cache) of the
   * phrase of a part that contains noteId (every phrase of the part when noteId is omitted) and render only that
   * phrase again, asking the engine to bypass its own caches (req.fresh). A phrase that failed to plan is
   * planned again. Linked parts share the phrase. Resolves (never rejects) with the number of phrases cleared,
   * once their persisted audio is deleted (0 when the note is not sung, e.g. muted).
   */
  invalidatePhrase(partId, noteId = null) {
    const st = partId == null ? null : this.parts.get(String(partId)) || this.parts.get(partId);
    if (!st || this._destroyed) return Promise.resolve(0);
    const want = noteId == null || noteId === '' ? null : String(noteId);
    const phrases = st.phrases.filter((ph) => !want || (ph.notes || []).some((n) => n && String(n.id) === want));
    if (!phrases.length) return Promise.resolve(0);
    const keys = new Set(phrases.map((ph) => ph.key));
    for (const key of keys) {
      this._cancelJob(key);
      this.cache.delete(key);
      this._evictedRefs.delete(key);
      this._dropRenderedCurves(key);
      this.renderErrors.delete(key);
      this._autoRetry.delete(key);
      this._keyGen.set(key, (this._keyGen.get(key) || 0) + 1);
      this._freshKeys.add(key);
    }
    let done = Promise.resolve();
    try {
      const persist = this._persistStore();
      if (persist) {
        done = persist.deleteWhere((pkey) => {
          const i = pkey.indexOf('|');
          return keys.has(i < 0 ? pkey : pkey.slice(0, i));
        });
      }
    } catch {
      done = Promise.resolve();
    }
    for (const key of keys) {
      for (const p of this.keyRefs.get(key) || []) {
        const ps = p.state;
        if (p.planError && ps && ps.bank && ps.frontend && this.parts.get(p.partId) === ps) {
          p.planError = null;
          p.error = null;
          this.planCache.delete(key);
          if (!p.relSegments) this._unplanned.add(p);
        }
        this._refreshStatus(p);
        this._queuePlanEvent(p.partId);
      }
      this._syncJob(key);
    }
    this._statsDirty();
    this._progressSoon();
    this._kick();
    return Promise.resolve(done).then(() => keys.size, () => keys.size);
  }

  /**
   * Delete all rendered audio (memory and the IndexedDB render cache) and render everything again.
   * Resolves when the persistent cache has been emptied.
   */
  async clearCache() {
    await this.invalidate({ persistent: true });
  }

  /** Retry phrases that failed to plan or render. */
  retry() {
    this.renderErrors.clear();
    this._autoRetry.clear();
    this._retryGen++;
    for (const key of this.keyRefs.keys()) this._refreshKey(key);
    this._retryPlanErrors();
    for (const key of this.keyRefs.keys()) this._syncJob(key);
    for (const st of this.parts.values()) this._queuePlanEvent(st.partId);
    this._statsDirty();
    this._progressSoon();
  }

  /** Memory used by rendered audio, in bytes. */
  get cacheBytes() {
    return this.cache.bytes;
  }
}

/** Tools menu entries for the renderer (retry failed phrases, re-render everything). */
function registerActions(app, manager) {
  const reg = app.actions;
  if (!reg || typeof reg.register !== 'function') return;
  const has = (id) => typeof reg.has === 'function' && reg.has(id);
  const list = [];
  if (!has('render.retry')) {
    list.push({
      id: 'render.retry',
      label: 'Retry Failed Phrases',
      category: 'Tools',
      icon: 'redo',
      help: 'Render again the phrases that could not be prepared or rendered (shown as hatched red in the piano roll).',
      enabled: () => manager.stats().errors > 0,
      run: () => {
        const n = manager.stats().errors;
        manager.retry();
        app.ui?.toast?.(n ? `Trying ${n} failed phrase${n === 1 ? '' : 's'} again…` : 'No phrases have failed.', { type: 'info' });
      },
    });
  }
  if (!has('render.refresh')) {
    list.push({
      id: 'render.refresh',
      label: 'Re-render All Phrases',
      category: 'Tools',
      icon: 'wave',
      help: 'Throw away the cached audio (also the copy saved in this browser) and render the whole song again, for example after a voicebank\'s files changed.',
      run: () => {
        manager.invalidate();
        app.ui?.toast?.('The voice will be rendered again.', { type: 'info' });
      },
    });
  }
  if (!list.length) return;
  reg.register(list);
  app.ui?.addMenuItems?.('tools', list.map((a) => ({ action: a.id })), { order: 40 });
}

/** Module entry point: creates app.render. */
export function install(app) {
  const manager = new RenderManager(app, app.options?.render || {});
  app.render = manager;
  manager.start();
  try {
    registerActions(app, manager);
  } catch (err) {
    console.warn('[cantora] could not register render actions', err);
  }
  return manager;
}
