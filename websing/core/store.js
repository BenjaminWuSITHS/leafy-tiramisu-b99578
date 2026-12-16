// (1.1.10) websing: copied from Cantora src/core/store.js
// Project store with transactional, undoable mutations.
import { Emitter } from './events.js';
import { normalizeProject, createProject } from './model.js';
import { id as newId } from './util.js';

const MAX_HISTORY = 300;
// Marks the saved state as unreachable through undo / redo (the project stays dirty until the next save).
const UNREACHABLE = Object.freeze({ label: '(unreachable saved state)' });

/** Linked voice parts (same linkId) of the project: Map linkId -> parts (project order); null when none. */
export function linkGroups(project) {
  let groups = null;
  for (const t of project?.tracks || []) {
    for (const p of t.parts || []) {
      if (p?.type !== 'voice' || p.linkId == null) continue;
      groups ||= new Map();
      let g = groups.get(p.linkId);
      if (!g) groups.set(p.linkId, (g = []));
      g.push(p);
    }
  }
  return groups;
}

/** True when a transaction changed shared content of a link group (its notes, curves or pitch controls). */
function groupContentTouched(parts, touched) {
  const has = (o) => !!o && typeof o === 'object' && touched.has(o);
  for (const p of parts) if (has(p.notes) || has(p.curves) || has(p.pitchControls)) return true;
  const p = parts[0];
  for (const n of p.notes || []) {
    if (has(n) || has(n.exp) || has(n.trans) || has(n.vibrato) || has(n.pitch) || has(n.phonemeDurations) || has(n.phonemeOffsets)) return true;
    const pts = n.pitch?.points;
    if (pts && (has(pts) || pts.some(has))) return true;
  }
  for (const c of Object.values(p.curves || {})) if (has(c) || has(c?.xs) || has(c?.ys)) return true;
  for (const c of p.pitchControls || []) if (has(c) || has(c?.points)) return true;
  return false;
}

class Tx {
  constructor(store, label) {
    this.store = store;
    this.label = label;
    /** @type {Array<{t:string, obj?:any, key?:string, old?:any, value?:any, arr?:any[], index?:number, item?:any}>} */
    this.ops = [];
    this.touched = new Set();
  }

  set(obj, key, value) {
    const old = obj[key];
    if (Object.is(old, value)) return;
    this.ops.push({ t: 'set', obj, key, old, value, had: Object.prototype.hasOwnProperty.call(obj, key) });
    obj[key] = value;
    this.touched.add(obj);
  }

  /** Assign several fields. */
  assign(obj, fields) {
    for (const k of Object.keys(fields)) this.set(obj, k, fields[k]);
  }

  insert(arr, index, item) {
    index = Math.max(0, Math.min(arr.length, index));
    arr.splice(index, 0, item);
    this.ops.push({ t: 'ins', arr, index, item });
    this.touched.add(arr);
    this.touched.add(item);
  }

  push(arr, item) {
    this.insert(arr, arr.length, item);
  }

  removeAt(arr, index) {
    if (index < 0 || index >= arr.length) return undefined;
    const [item] = arr.splice(index, 1);
    this.ops.push({ t: 'del', arr, index, item });
    this.touched.add(arr);
    this.touched.add(item);
    return item;
  }

  remove(arr, item) {
    const i = arr.indexOf(item);
    if (i >= 0) this.removeAt(arr, i);
    return i >= 0;
  }

  /** Reorder an array in place, undoably (e.g. keep notes sorted). */
  reorder(arr, compare) {
    const before = arr.slice();
    arr.sort(compare);
    let changed = false;
    for (let i = 0; i < arr.length; i++) if (arr[i] !== before[i]) { changed = true; break; }
    if (!changed) return;
    this.ops.push({ t: 'order', arr, old: before, value: arr.slice() });
    this.touched.add(arr);
  }

  sortNotes(part) {
    this.reorder(part.notes, (a, b) => a.position - b.position || a.tone - b.tone);
    this.touched.add(part);
  }

  touch(obj) {
    this.ops.push({ t: 'touch', obj });
    this.touched.add(obj);
  }

  /** Last value-setting op of this transaction on obj[key] (used by link fixups), or null. */
  _lastSet(obj, key) {
    for (let i = this.ops.length - 1; i >= 0; i--) {
      const op = this.ops[i];
      if (op.t === 'set' && op.obj === obj && op.key === key) return op;
    }
    return null;
  }

  /**
   * Append the ops of a later transaction (undo merge). A 'set' on an object field this step already set is
   * folded into the earlier op (first old value, last new value), so a long merged drag stays small.
   */
  _absorb(tx) {
    if (!this._sets) {
      this._sets = new Map();
      for (const op of this.ops) this._registerSet(op);
    }
    for (const op of tx.ops) {
      if (op.t === 'set' && !Array.isArray(op.obj)) {
        const prev = this._sets.get(op.obj)?.get(op.key);
        if (prev) {
          prev.value = op.value;
          continue;
        }
      }
      this.ops.push(op);
      this._registerSet(op);
    }
    for (const o of tx.touched) this.touched.add(o);
  }

  /** Remember the LAST set op per obj/key (folding into an earlier one would be undone wrongly on redo). */
  _registerSet(op) {
    if (op.t !== 'set' || Array.isArray(op.obj)) return;
    let m = this._sets.get(op.obj);
    if (!m) this._sets.set(op.obj, (m = new Map()));
    m.set(op.key, op);
  }

  revert() {
    for (let i = this.ops.length - 1; i >= 0; i--) {
      const op = this.ops[i];
      switch (op.t) {
        case 'set':
          if (op.had) op.obj[op.key] = op.old;
          else delete op.obj[op.key];
          break;
        case 'ins':
          op.arr.splice(op.index, 1);
          break;
        case 'del':
          op.arr.splice(op.index, 0, op.item);
          break;
        case 'order':
          op.arr.splice(0, op.arr.length, ...op.old);
          break;
        default:
          break;
      }
    }
  }

  replay() {
    for (const op of this.ops) {
      switch (op.t) {
        case 'set':
          op.obj[op.key] = op.value;
          break;
        case 'ins':
          op.arr.splice(op.index, 0, op.item);
          break;
        case 'del':
          op.arr.splice(op.index, 1);
          break;
        case 'order':
          op.arr.splice(0, op.arr.length, ...op.value);
          break;
        default:
          break;
      }
    }
  }
}

export class Store extends Emitter {
  constructor(project) {
    super();
    this.project = normalizeProject(project || createProject());
    this.undoStack = [];
    this.redoStack = [];
    this._tx = null;
    this._index = null;
    this._dirty = false;
    this.savedAt = 0;
    /** Undo entry that was on top when the project was last saved (null = empty history). */
    this._savedTx = null;
    /** Merge key of the gesture in progress (see beginGesture). */
    this._gesture = null;
  }

  _top() {
    return this.undoStack[this.undoStack.length - 1] || null;
  }

  _updateDirty() {
    this._dirty = this._top() !== this._savedTx;
  }

  /**
   * Unsaved-changes flag. Undoing / redoing back to the state that was saved clears it again. Writing it
   * from outside is supported: true marks the project modified (the saved point becomes unreachable),
   * false treats the current state as saved (like markSaved() without the 'saved' event).
   */
  get dirty() {
    return this._dirty;
  }

  set dirty(v) {
    if (v) {
      if (this._top() === this._savedTx) this._savedTx = UNREACHABLE;
      this._dirty = true;
    } else {
      this._savedTx = this._top();
      this._dirty = false;
    }
  }

  /**
   * Start a continuous gesture (fader drag, curve stroke …): every transaction with merge key `key` joins one
   * undo step until endGesture(key), however long the user pauses. Without a gesture, merge keys only
   * collapse transactions less than 1.5 s apart (wheel nudges, repeated arrow keys).
   */
  beginGesture(key) {
    if (key == null) return;
    const top = this._top();
    if (top && top.merge === key) top.sealed = true; // a new gesture starts a new undo step
    this._gesture = key;
  }

  /** End the gesture started with beginGesture(key) (default: the current one); later edits start a new step. */
  endGesture(key = this._gesture) {
    if (key == null) return;
    if (this._gesture === key) this._gesture = null;
    const top = this._top();
    if (top && top.merge === key) top.sealed = true;
  }

  get gesture() {
    return this._gesture;
  }

  /**
   * Run fn inside an undoable transaction. Nested calls join the outer transaction.
   * opts.merge: consecutive transactions with the same merge key collapse into one undo step: during a
   *   gesture with that key (beginGesture / endGesture) always, otherwise when less than 1.5 s apart.
   * opts.silent: do not record in history (still emits change; the project counts as modified).
   * opts.keepDirty (with silent): the unsaved-changes flag stays as it was (automatic fix-ups that are not the
   *   user's edits, such as filling in the default voicebank of a fresh project).
   */
  transact(label, fn, opts = {}) {
    if (this._tx) return fn(this._tx);
    const tx = new Tx(this, label);
    this._tx = tx;
    let result;
    try {
      result = fn(tx);
      if (tx.ops.length) this._fixLinks(tx);
    } catch (err) {
      tx.revert();
      this._tx = null;
      this._index = null;
      throw err;
    }
    this._tx = null;
    if (!tx.ops.length) return result;
    this._index = null;
    if (!opts.silent) {
      const top = this._top();
      const now = Date.now();
      const canMerge = opts.merge && top && top.merge === opts.merge && !top.sealed
        && (this._gesture === opts.merge || now - top.time < 1500);
      if (canMerge) {
        top._absorb(tx);
        top.time = now;
        if (top === this._savedTx) this._savedTx = UNREACHABLE; // the saved state was folded into this step
      } else {
        tx.merge = opts.merge || null;
        tx.time = now;
        this.undoStack.push(tx);
        if (this.undoStack.length > MAX_HISTORY) {
          const dropped = this.undoStack.shift();
          if (dropped === this._savedTx || this._savedTx === null) this._savedTx = UNREACHABLE;
        }
      }
      if (this.redoStack.includes(this._savedTx)) this._savedTx = UNREACHABLE;
      this.redoStack.length = 0;
      this._updateDirty();
    } else {
      // Silent writes are live previews that are put back before the real commit (parameter drags) or
      // bookkeeping right before a save (project rename), so they flag the project as modified now but do not
      // move the saved point: undoing back to it after the committed edit reports "saved" again.
      if (!opts.keepDirty) this._dirty = true;
    }
    this.emit('change', { label, source: 'do', touched: tx.touched });
    return result;
  }

  get inTransaction() {
    return !!this._tx;
  }

  /**
   * Keep linked voice parts consistent at the end of every transaction (recorded in the same undo step):
   *  - all parts with one linkId share one notes array: a member whose notes array was replaced or that was
   *    added as an independent copy (cloned content with the same linkId) leaves the group (it keeps its own
   *    content; several such members sharing one array form a new group);
   *  - members share the curves / pitchControls objects: one that was replaced in this transaction wins;
   *  - a linkId left on a single part is cleared;
   *  - a change to shared content reports every member part as touched (renderers and views refresh all of them).
   */
  _fixLinks(tx) {
    const groups = linkGroups(this.project);
    if (!groups) return;
    for (const parts of groups.values()) {
      if (parts.length < 2) {
        tx.set(parts[0], 'linkId', null);
        continue;
      }
      const byNotes = new Map();
      for (const p of parts) {
        let s = byNotes.get(p.notes);
        if (!s) byNotes.set(p.notes, (s = []));
        s.push(p);
      }
      const sets = [...byNotes.values()];
      if (sets.length > 1) {
        // The largest set (first in project order on ties) keeps the link; the others split off.
        let keep = sets[0];
        for (const s of sets) if (s.length > keep.length) keep = s;
        for (const s of sets) {
          if (s === keep && s.length > 1) continue;
          const lid = s === keep || s.length < 2 ? null : newId('lk');
          for (const p of s) tx.set(p, 'linkId', lid);
        }
      }
      for (const s of sets) {
        if (s.length < 2) continue;
        for (const key of ['curves', 'pitchControls']) {
          const vals = new Set(s.map((p) => p[key]));
          if (vals.size < 2) continue;
          // Prefer the value set most recently in this transaction; else the first member's.
          let win = s[0][key];
          let best = -1;
          for (const p of s) {
            const op = tx._lastSet(p, key);
            const at = op ? tx.ops.indexOf(op) : -1;
            if (at > best) {
              best = at;
              win = p[key];
            }
          }
          for (const p of s) if (p[key] !== win) tx.set(p, key, win);
        }
        if (groupContentTouched(s, tx.touched)) for (const p of s) tx.touched.add(p);
      }
    }
  }

  canUndo() {
    return this.undoStack.length > 0;
  }
  canRedo() {
    return this.redoStack.length > 0;
  }
  undoLabel() {
    return this.undoStack[this.undoStack.length - 1]?.label || '';
  }
  redoLabel() {
    return this.redoStack[this.redoStack.length - 1]?.label || '';
  }

  undo() {
    const tx = this.undoStack.pop();
    if (!tx) return false;
    tx.revert();
    tx.sealed = true; // an undone + redone step never merges with later edits
    this.redoStack.push(tx);
    this._index = null;
    this._updateDirty();
    this.emit('change', { label: tx.label, source: 'undo', touched: tx.touched });
    return true;
  }

  redo() {
    const tx = this.redoStack.pop();
    if (!tx) return false;
    tx.replay();
    this.undoStack.push(tx);
    this._index = null;
    this._updateDirty();
    this.emit('change', { label: tx.label, source: 'redo', touched: tx.touched });
    return true;
  }

  /** Replace the whole project (clears history). */
  load(project) {
    this.project = normalizeProject(project && typeof project === 'object' ? project : createProject());
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this._index = null;
    this._savedTx = null;
    this._gesture = null;
    this._dirty = false;
    this.emit('change', { label: 'Load project', source: 'load', touched: new Set([this.project]) });
  }

  markSaved() {
    this._savedTx = this._top();
    this._dirty = false;
    this.savedAt = Date.now();
    this.emit('saved');
  }

  _buildIndex() {
    const idx = new Map();
    for (const track of this.project.tracks) {
      idx.set(track.id, { obj: track, kind: 'track', track, part: null });
      for (const part of track.parts) {
        idx.set(part.id, { obj: part, kind: 'part', track, part });
        // Linked parts share their note objects: a note id resolves to the first part (project order).
        if (part.notes) for (const note of part.notes) if (!idx.has(note.id)) idx.set(note.id, { obj: note, kind: 'note', track, part });
      }
    }
    this._index = idx;
    return idx;
  }

  /** Look up a track / part / note by id -> { obj, kind, track, part } | null */
  find(oid) {
    if (!oid) return null;
    const idx = this._index || this._buildIndex();
    let hit = idx.get(oid);
    if (!hit && !this._tx) return null;
    if (!hit) hit = this._buildIndex().get(oid); // index may be stale inside a running transaction
    return hit || null;
  }

  /**
   * Like find(), preferring a part for notes shared by linked parts: when `partOrId` (a part or part id) holds the
   * note (its notes array is the shared one), the result names that part and its track instead of the first
   * member. Other ids, and notes the part does not hold, resolve as in find().
   */
  findIn(oid, partOrId) {
    const f = this.find(oid);
    if (!f || f.kind !== 'note' || partOrId == null) return f;
    const part = typeof partOrId === 'object' ? partOrId : this.part(partOrId);
    if (!part || part === f.part || part.type !== 'voice' || !Array.isArray(part.notes)) return f;
    if (part.notes !== f.part?.notes && !part.notes.includes(f.obj)) return f;
    return { ...f, part, track: this.trackOfPart(part.id) || f.track };
  }

  track(tid) {
    const f = this.find(tid);
    return f && f.kind === 'track' ? f.obj : null;
  }
  part(pid) {
    const f = this.find(pid);
    return f && f.kind === 'part' ? f.obj : null;
  }
  note(nid) {
    const f = this.find(nid);
    return f && f.kind === 'note' ? f.obj : null;
  }
  /** Track that owns a part id. */
  trackOfPart(pid) {
    return this.find(pid)?.track || null;
  }

  /**
   * Voice parts that share content with a part (same linkId; the part itself included, project order).
   * [part] for an unlinked part, [] for an unknown id.
   */
  linkedParts(pid) {
    const part = this.part(pid);
    if (!part) return [];
    if (part.linkId == null) return [part];
    const out = [];
    for (const { part: p } of this.parts()) if (p.type === 'voice' && p.linkId === part.linkId) out.push(p);
    return out;
  }

  /** Iterate all parts: yields { track, part }. */
  *parts() {
    for (const track of this.project.tracks) for (const part of track.parts) yield { track, part };
  }

  /** Serialize to plain JSON (deep copy). */
  toJSON() {
    return JSON.parse(JSON.stringify(this.project));
  }
}
