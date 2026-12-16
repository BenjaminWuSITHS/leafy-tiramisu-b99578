// (1.1.10) websing: copied from Cantora src/synth/render/hash.js
// Fast, deterministic, non-cryptographic hashing for render cache keys (pure, no DOM).
// Two 32-bit lanes (cyrb53 style) give a 64-bit key, which is plenty for phrase caches.

export class Hasher {
  constructor(seed = 0) {
    this.h1 = 0xdeadbeef ^ seed;
    this.h2 = 0x41c6ce57 ^ seed;
  }

  _mix(c) {
    this.h1 = Math.imul(this.h1 ^ c, 2654435761);
    this.h2 = Math.imul(this.h2 ^ c, 1597334677);
  }

  /** Add a string (length-delimited, so ['ab','c'] != ['a','bc']). */
  str(s) {
    s = s == null ? '\u0000null' : String(s);
    for (let i = 0; i < s.length; i++) this._mix(s.charCodeAt(i));
    this._mix(0x9e3779b9 ^ s.length);
    return this;
  }

  /** Add a number (exact decimal representation). */
  num(v) {
    return this.str(Number.isFinite(v) ? String(v) : `#${v}`);
  }

  /** Add the raw bits of a Float32Array (null/undefined allowed). */
  f32(arr) {
    if (!arr) {
      this._mix(0x7f4a7c15);
      return this;
    }
    const u = new Uint32Array(arr.buffer, arr.byteOffset, arr.length);
    for (let i = 0; i < u.length; i++) this._mix(u[i]);
    this._mix(0x85ebca6b ^ u.length);
    return this;
  }

  /** 64-bit digest as a 14-char base36 string. */
  digest() {
    let h1 = this.h1;
    let h2 = this.h2;
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36).padStart(7, '0') + (h1 >>> 0).toString(36).padStart(7, '0');
  }
}

/** 32-bit FNV-1a of a string, as an unsigned integer (for seeding PRNGs). */
export function hash32(str) {
  str = String(str);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const isView = (v) => typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(v);

/**
 * JSON.stringify with sorted object keys (stable across key insertion order).
 * Functions are skipped; typed arrays are summarised by length + content hash.
 */
export function stableStringify(value, depth = 0) {
  if (value === undefined || typeof value === 'function') return 'null';
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return JSON.stringify(String(value));
    return JSON.stringify(value);
  }
  if (depth > 24) return '"<deep>"';
  if (isView(value)) {
    const h = new Hasher();
    if (value instanceof Float32Array) h.f32(value);
    else h.str(Array.prototype.join.call(value, ','));
    return JSON.stringify(`<${value.constructor?.name || 'view'}:${value.length}:${h.digest()}>`);
  }
  if (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) return JSON.stringify(`<buffer:${value.byteLength}>`);
  if (Array.isArray(value)) {
    let s = '[';
    for (let i = 0; i < value.length; i++) {
      if (i) s += ',';
      s += stableStringify(value[i], depth + 1);
    }
    return s + ']';
  }
  if (value instanceof Map) return stableStringify(Object.fromEntries(value), depth + 1);
  if (value instanceof Set) return stableStringify([...value], depth + 1);
  const keys = Object.keys(value).sort();
  let s = '{';
  let first = true;
  for (const k of keys) {
    const v = value[k];
    if (v === undefined || typeof v === 'function') continue;
    if (!first) s += ',';
    first = false;
    s += JSON.stringify(k) + ':' + stableStringify(v, depth + 1);
  }
  return s + '}';
}
