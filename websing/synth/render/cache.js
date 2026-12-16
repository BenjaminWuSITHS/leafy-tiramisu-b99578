// (1.1.10) websing: copied from Cantora src/synth/render/cache.js
// Render caches: an in-memory LRU of rendered phrases (by byte budget) and an optional IndexedDB layer
// (store 'cache') so rendered audio survives reloads.
import { idb } from '../../core/storage.js';

const MB = 1024 * 1024;
const SAVE_DELAY_MS = 1500;      // index writes are coalesced over this window
const RECONCILE_DELAY_MS = 5000; // orphan cleanup runs this long after load
const REFRESH_MS = 10000;        // a local miss re-reads the shared index at most this often
const ORPHAN_GRACE_MS = 60000;   // records written this recently (by any tab) are never treated as orphans
const LOCK_NAME = 'cantora-render-index';

/** setTimeout that does not keep a Node process alive. */
function later(fn, ms) {
  const t = setTimeout(fn, ms);
  t?.unref?.();
  return t;
}

/** In-memory LRU of { samples: Float32Array, sampleRate, bytes, meta } keyed by phrase hash. */
export class RenderCache {
  constructor({ budgetBytes = 400 * MB } = {}) {
    this.map = new Map();
    this.bytes = 0;
    this.budget = budgetBytes;
  }

  get size() {
    return this.map.size;
  }

  has(key) {
    return this.map.has(key);
  }

  /** Get and mark as recently used. */
  get(key) {
    const e = this.map.get(key);
    if (!e) return null;
    this.map.delete(key);
    this.map.set(key, e);
    return e;
  }

  /** Get without touching the LRU order. */
  peek(key) {
    return this.map.get(key) || null;
  }

  set(key, samples, sampleRate, meta = null) {
    const old = this.map.get(key);
    if (old) {
      this.bytes -= old.bytes;
      this.map.delete(key);
    }
    const e = { samples, sampleRate, bytes: samples.byteLength, meta, time: Date.now() };
    this.map.set(key, e);
    this.bytes += e.bytes;
    return e;
  }

  delete(key) {
    const e = this.map.get(key);
    if (!e) return false;
    this.bytes -= e.bytes;
    this.map.delete(key);
    return true;
  }

  clear() {
    this.map.clear();
    this.bytes = 0;
  }

  /**
   * Evict least-recently-used entries until within budget. Entries for which isReferenced(key) is true are
   * kept as long as possible (evicted only when unreferenced ones are not enough; never with opts.strict).
   * Returns evicted keys.
   */
  trim(isReferenced = () => false, budget = this.budget, opts = {}) {
    const evicted = [];
    if (this.bytes <= budget) return evicted;
    for (const [key, e] of this.map) {
      if (this.bytes <= budget) break;
      if (isReferenced(key)) continue;
      this.map.delete(key);
      this.bytes -= e.bytes;
      evicted.push(key);
    }
    if (this.bytes > budget && !opts?.strict) {
      for (const [key, e] of this.map) {
        if (this.bytes <= budget) break;
        this.map.delete(key);
        this.bytes -= e.bytes;
        evicted.push(key);
      }
    }
    return evicted;
  }
}

/**
 * IndexedDB-backed persistent render cache. Entries live in the 'cache' store under `render:<key>`;
 * an index record (`render:__index__`) tracks sizes and last use so the store stays within budget.
 * Every method fails soft: when IndexedDB is unavailable the cache is simply disabled.
 *
 * Several tabs and embedded instances share the one 'cantora' database, so the index is never overwritten
 * blindly: every save re-reads the on-disk index (under a Web Lock when available) and merges it with this
 * instance's own additions and deletions, the budget is applied to the merged total, and orphan cleanup only
 * removes records that no index knows about and that are not recent.
 */
export class PersistentCache {
  /**
   * @param {{budgetBytes?: number, prefix?: string, store?: {get: Function, set: Function, del: Function, keys: Function}}} [opts]
   *   store: key-value backend with the core/storage.js `idb` interface (for tests); defaults to IndexedDB.
   */
  constructor({ budgetBytes = 512 * MB, prefix = 'render:', store = null } = {}) {
    this.budget = budgetBytes;
    this.prefix = prefix;
    this.indexKey = `${prefix}__index__`;
    this.store = store || idb;
    this.entries = new Map(); // key -> { bytes, time }
    this.bytes = 0;
    this.enabled = !!store || typeof indexedDB !== 'undefined';
    this.startedAt = Date.now();
    this.isReady = false;
    this._saveTimer = null;
    this._writing = new Map(); // key -> write token (a newer put or a delete replaces / removes it)
    this._added = new Set();   // keys written by this instance since the last index sync
    this._deleted = new Set(); // keys removed by this instance since the last index sync
    this._touched = false;     // last-use times changed since the last sync
    this._pendingDeletes = []; // deleteWhere() calls made before the index was loaded
    this._syncing = null;
    this._syncAgain = false;
    this._lastRefresh = Date.now();
    this.ready = (this.enabled ? this._init() : Promise.resolve(false)).then((ok) => {
      this.isReady = true;
      return ok;
    });
  }

  async _init() {
    let ok = true;
    try {
      const idx = await this.store.get('cache', this.indexKey);
      for (const [k, v] of indexEntries(idx)) {
        if (this._deleted.has(k)) continue;
        this._setEntry(k, v);
      }
      // Remove orphans (written but never indexed, e.g. the page closed before the index was saved).
      later(() => this._reconcile(), RECONCILE_DELAY_MS);
    } catch {
      this.enabled = false;
      ok = false;
    }
    // deletions requested while the index was loading apply before anyone can see the entries
    for (const { pred, resolve } of this._pendingDeletes.splice(0)) resolve(ok ? this._deleteMatching(pred) : 0);
    return ok;
  }

  _setEntry(key, e) {
    const old = this.entries.get(key);
    if (old) this.bytes -= old.bytes;
    const v = { bytes: e.bytes, time: e.time || 0 };
    this.entries.set(key, v);
    this.bytes += v.bytes;
    return v;
  }

  async _reconcile() {
    if (!this.enabled) return;
    try {
      await this._sync(); // learn what other tabs indexed first
      const keys = await this.store.keys('cache');
      const cutoff = this.startedAt - ORPHAN_GRACE_MS;
      for (const k of keys || []) {
        if (typeof k !== 'string' || !k.startsWith(this.prefix) || k === this.indexKey) continue;
        const key = k.slice(this.prefix.length);
        if (this.entries.has(key) || this._writing.has(key) || this._added.has(key)) continue;
        let rec;
        try {
          rec = await this.store.get('cache', k);
        } catch {
          continue;
        }
        // a recent record may belong to another tab whose index save is still pending
        if (rec && Number(rec.time) > cutoff) continue;
        if (this.entries.has(key) || this._writing.has(key)) continue;
        await this.store.del('cache', k);
      }
    } catch {
      /* ignore */
    }
  }

  has(key) {
    if (!this.enabled) return false;
    if (this.entries.has(key)) return true;
    this._refreshSoon();
    return false;
  }

  /** -> { samples, sampleRate, curves? } | null (curves: what put() stored with the audio, see put) */
  async get(key) {
    if (!this.enabled || !this.entries.has(key)) return null;
    try {
      const v = await this.store.get('cache', this.prefix + key);
      if (!v || !(v.samples instanceof Float32Array)) {
        this._forget(key);
        return null;
      }
      const e = this.entries.get(key);
      if (e) {
        e.time = Date.now();
        this._touched = true;
      }
      this._scheduleSave();
      const out = { samples: v.samples, sampleRate: v.sampleRate || 44100 };
      if (v.curves && typeof v.curves === 'object') out.curves = v.curves;
      return out;
    } catch {
      return null;
    }
  }

  /**
   * Persist rendered audio. opts: { curves? (structured-clone-safe data stored with the audio and returned by
   * get(), e.g. a phrase's rendered pitch / variance curves), curveBytes? (their size, counted in the budget),
   * replace? (true: overwrite an entry that is already stored, e.g. to add curves to audio stored without them) }.
   * Records written before curves existed simply have none.
   */
  async put(key, samples, sampleRate, opts = null) {
    const replace = opts?.replace === true;
    if (!this.enabled || this._writing.has(key) || (this.entries.has(key) && !replace)) return;
    const extra = Math.max(0, Number(opts?.curveBytes) || 0);
    if (!(samples?.byteLength > 0) || samples.byteLength + extra > this.budget / 4) return;
    const token = {};
    this._writing.set(key, token);
    try {
      await this.ready;
      if (!this.enabled || this._writing.get(key) !== token) return;
      const time = Date.now();
      const rec = { samples, sampleRate, time };
      if (opts?.curves && typeof opts.curves === 'object') rec.curves = opts.curves;
      await this.store.set('cache', this.prefix + key, rec);
      if (this._writing.get(key) !== token) {
        // deleted (or cleared) while writing: do not leave the stale audio on disk
        if (!this._writing.has(key) && !this.entries.has(key)) await this.store.del('cache', this.prefix + key).catch(() => {});
        return;
      }
      this._deleted.delete(key);
      this._added.add(key);
      this._setEntry(key, { bytes: samples.byteLength + extra, time });
      this._scheduleSave();
    } catch (err) {
      // quota exceeded or similar: shrink the budget and stop persisting this entry
      if (/quota/i.test(String(err?.name || err?.message || ''))) {
        this.budget = Math.max(32 * MB, Math.floor(this.bytes * 0.8));
        this._scheduleSave();
      }
    } finally {
      if (this._writing.get(key) === token) this._writing.delete(key);
    }
  }

  _forget(key) {
    this._added.delete(key);
    this._deleted.add(key);
    const e = this.entries.get(key);
    if (e) {
      this.entries.delete(key);
      this.bytes -= e.bytes;
    }
    this._scheduleSave();
  }

  /** Remove one persisted entry (also cancels a write of it that is still in flight). */
  async delete(key) {
    if (!this.enabled) return false;
    this._writing.delete(key);
    this._forget(key);
    try {
      await this.ready;
      if (!this.enabled) return false;
      this._forget(key); // the index may have finished loading meanwhile
      await this.store.del('cache', this.prefix + key);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Remove every persisted entry whose key matches pred(key) (entries indexed by this instance and writes in
   * flight). Before the index has loaded, the deletion is applied as soon as it loads, before has() can see it.
   * Resolves with the number of entries removed.
   */
  deleteWhere(pred) {
    if (!this.enabled || typeof pred !== 'function') return Promise.resolve(0);
    if (!this.isReady) return new Promise((resolve) => this._pendingDeletes.push({ pred, resolve }));
    return this._deleteMatching(pred);
  }

  _deleteMatching(pred) {
    const keys = new Set();
    const test = (k) => {
      try {
        return !!pred(k);
      } catch {
        return false;
      }
    };
    for (const k of this.entries.keys()) if (test(k)) keys.add(k);
    for (const k of this._writing.keys()) if (test(k)) keys.add(k);
    for (const k of keys) {
      this._writing.delete(k);
      this._forget(k);
    }
    return Promise.all([...keys].map((k) => this.store.del('cache', this.prefix + k).catch(() => {}))).then(() => keys.size);
  }

  _pruneMerged() {
    const pruned = [];
    if (this.bytes <= this.budget) return pruned;
    const list = [...this.entries.entries()].sort((a, b) => a[1].time - b[1].time);
    for (const [key, e] of list) {
      if (this.bytes <= this.budget * 0.9) break;
      if (this._writing.has(key)) continue;
      this.entries.delete(key);
      this.bytes -= e.bytes;
      pruned.push(key);
    }
    return pruned;
  }

  _refreshSoon() {
    if (!this.isReady || this._syncing || Date.now() - this._lastRefresh < REFRESH_MS) return;
    this._lastRefresh = Date.now();
    this._sync();
  }

  _scheduleSave() {
    if (!this.enabled || this._saveTimer) return;
    this._saveTimer = later(() => {
      this._saveTimer = null;
      this._sync();
    }, SAVE_DELAY_MS);
  }

  /**
   * Read-merge-write the shared index: on-disk entries (other tabs) + this instance's additions - its deletions,
   * keeping the latest use time, then apply the budget to the merged total. Serialised across tabs with a Web Lock.
   * Resolves (never rejects) when done.
   */
  _sync() {
    if (!this.enabled) return Promise.resolve();
    if (this._syncing) {
      this._syncAgain = true;
      return this._syncing;
    }
    const run = async () => {
      await this.ready;
      if (!this.enabled) return;
      let disk;
      try {
        disk = await this.store.get('cache', this.indexKey);
      } catch {
        // could not read the shared index: keep the local state and try again later (never write blindly)
        this._syncAgain = true;
        return;
      }
      if (!disk || typeof disk !== 'object' || !disk.entries) {
        // no index on disk yet (first run, or it was removed): everything known here is ours to write
        disk = null;
        for (const k of this.entries.keys()) this._added.add(k);
      }
      const merged = new Map(indexEntries(disk));
      for (const k of this._deleted) merged.delete(k);
      for (const [k, e] of this.entries) {
        const d = merged.get(k);
        if (d) {
          if (e.time > d.time) d.time = e.time;
          if (this._added.has(k)) d.bytes = e.bytes; // rewritten here (put with replace)
        } else if (this._added.has(k)) {
          merged.set(k, { bytes: e.bytes, time: e.time });
        }
        // else: another tab removed it from the shared index (pruned or deleted), so drop it here too
      }
      const changed = this._added.size > 0 || this._deleted.size > 0 || this._touched || !disk;
      this.entries = new Map();
      this.bytes = 0;
      for (const [k, v] of merged) this._setEntry(k, v);
      this._added.clear();
      this._deleted.clear();
      this._touched = false;
      const pruned = this._pruneMerged();
      this._lastRefresh = Date.now();
      if (changed || pruned.length) {
        const entries = {};
        for (const [k, v] of this.entries) entries[k] = v;
        try {
          await this.store.set('cache', this.indexKey, { entries, time: Date.now() });
        } catch {
          /* ignore */
        }
      }
      for (const k of pruned) {
        try {
          await this.store.del('cache', this.prefix + k);
        } catch {
          /* ignore */
        }
      }
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : null;
    const locked = locks && typeof locks.request === 'function' ? () => locks.request(LOCK_NAME, run) : run;
    this._syncing = Promise.resolve()
      .then(locked)
      .catch(() => {})
      .finally(() => {
        this._syncing = null;
        if (this._syncAgain) {
          this._syncAgain = false;
          this._scheduleSave();
        }
      });
    return this._syncing;
  }

  /** Remove every persisted render entry (including orphans) and the index. */
  async clear() {
    if (!this.enabled) return;
    await this.ready;
    if (!this.enabled) return;
    this.entries.clear();
    this.bytes = 0;
    this._writing.clear(); // writes in flight drop their record when they finish
    this._added.clear();
    this._deleted.clear();
    this._touched = false;
    try {
      const keys = await this.store.keys('cache');
      for (const k of keys || []) {
        if (typeof k === 'string' && k.startsWith(this.prefix) && k !== this.indexKey) await this.store.del('cache', k);
      }
      await this.store.set('cache', this.indexKey, { entries: {}, time: Date.now() });
    } catch {
      /* ignore */
    }
  }
}

/** [key, { bytes, time }] pairs of a stored index record (invalid rows skipped). */
function indexEntries(idx) {
  const out = [];
  if (!idx || typeof idx !== 'object' || !idx.entries || typeof idx.entries !== 'object') return out;
  for (const [k, v] of Object.entries(idx.entries)) {
    if (!v || !(Number(v.bytes) > 0)) continue;
    out.push([k, { bytes: Number(v.bytes), time: Number(v.time) || 0 }]);
  }
  return out;
}
