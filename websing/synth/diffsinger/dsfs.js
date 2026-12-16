// (1.1.10) websing: copied from Cantora src/synth/diffsinger/dsfs.js (adapted: fetchBytes reads voicebank packs'
// mapws://pack/… URLs from the browser's store, ../packfs.js)
// DiffSinger file access and small parsers, shared by the main thread (frontend), the render worker
// (backend) and the Node indexer (tools/index-diffsinger.mjs). No DOM access at all.
//
//   fetchBytes(url, { signal, onProgress, cache, retries })  -> Uint8Array   (file: URLs are read with node:fs in
//                                                    Node; transient failures are retried, FETCH_RETRY_DELAYS_MS);
//                                                    errors carry code 'DS_FETCH', status and transient
//   isTransientError(err)                             a download failure that may succeed when retried
//   fetchText(url) / fetchJson(url)
//   parseYaml(text, { raw })                          YAML subset: block/flow maps + lists, quotes, comments,
//                                                    block scalars. raw=true keeps every scalar a string.
//   loadPhonemeTable(url) -> Map<symbol, id>          phonemes.txt (line index) or phonemes.json
//   loadLanguages(url)    -> Map<lang, id>            languages.json
//   loadEmbed(url)        -> Float32Array             speaker embedding (.emb, raw little-endian float32)
//   dsUrl(bankOrDs, rel, dir)                         absolute URL of a bank file (rel to dir, dir rel to root)
//   speakerMix(bank, voice, clr)                      [{ index, weight }] speaker weights (sum 1)
//   normalizeLang(id)                                 'zh-yue' -> 'yue', 'pt-br' -> 'pt', 'jp' -> 'ja' …

import { isPackUrl, readPackUrl } from '../packfs.js'; // (1.1.10)

export const CACHE_NAME = 'cantora-ds';

const IS_NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node)
  && typeof window === 'undefined' && typeof importScripts === 'undefined';

/* ------------------------------------------------------------------ paths / urls */

/** Percent-encode every segment of a relative path ('a b/c#d.onnx' -> 'a%20b/c%23d.onnx'); keeps '.'/'..'. */
export function encodePath(rel) {
  return String(rel ?? '')
    .split('/')
    .map((s) => (s === '.' || s === '..' ? s : encodeURIComponent(s)))
    .join('/');
}

/** Normalise a '/'-separated relative path: backslashes, './', 'a/../' (never climbs above the start). */
export function normalizeRel(rel) {
  const out = [];
  for (const part of String(rel ?? '').replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length && out[out.length - 1] !== '..') out.pop();
      else out.push('..');
    } else out.push(part);
  }
  return out.join('/');
}

/** Join a directory (may be '' or end with '/') and a relative path, normalised. */
export function joinRel(dir, rel) {
  const d = String(dir ?? '');
  return normalizeRel(d ? `${d.replace(/\/?$/, '/')}${rel ?? ''}` : rel);
}

const ABS_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Absolute URL of a bank file. `bankOrDs` is a bank ({ ds }) or its ds object; `rel` is relative to `dir`,
 * and `dir` (e.g. 'dsdur/') is relative to the bank root (ds.baseUrl, which must be absolute).
 */
export function dsUrl(bankOrDs, rel, dir = '') {
  const ds = bankOrDs?.ds || bankOrDs;
  const base = ds?.baseUrl;
  if (!base) throw new Error('This DiffSinger voicebank has no location (baseUrl).');
  if (ABS_RE.test(String(rel))) return String(rel);
  const root = base.endsWith('/') ? base : `${base}/`;
  const d = dir ? new URL(encodePath(String(dir).replace(/\/?$/, '/')), root).href : root;
  return new URL(encodePath(rel), d).href;
}

/** Last path segment of a URL or path (for messages). */
export function fileName(url) {
  const s = String(url ?? '').split(/[?#]/)[0].replace(/\/+$/, '');
  const name = s.slice(s.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function isLocalUrl(href) {
  try {
    const u = new URL(href);
    if (u.protocol === 'file:' || u.protocol === 'blob:' || u.protocol === 'data:') return true;
    const h = u.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost');
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------ fetching */

async function readNodeFile(href) {
  const [{ readFile }, { fileURLToPath }] = await Promise.all([import('node:fs/promises'), import('node:url')]);
  const buf = await readFile(fileURLToPath(href));
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function abortError() {
  const e = new Error('Cancelled');
  e.name = 'AbortError';
  return e;
}

/** HTTP statuses that may succeed when retried (server busy / restarting, gateway errors, rate limits). */
const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 507, 509, 520, 521, 522, 523, 524]);
/** Node file errors that may succeed when retried (too many open files, busy, interrupted). */
const TRANSIENT_FS = new Set(['EMFILE', 'ENFILE', 'EBUSY', 'EAGAIN', 'EINTR', 'ETIMEDOUT', 'ECONNRESET']);

/**
 * A download error: err.code 'DS_FETCH', err.status (HTTP status, 0 for a network failure) and err.transient
 * (network failures, HTTP 5xx / 408 / 429: retrying may succeed; a 404 / 403 is permanent).
 */
function fetchError(message, { status = 0, transient = false, cause = null } = {}) {
  const e = new Error(message);
  e.code = 'DS_FETCH';
  e.status = status;
  e.transient = !!transient;
  if (cause) e.cause = cause;
  return e;
}

/** True for a download failure that may succeed when retried (see fetchError; also wrapped errors' cause). */
export function isTransientError(err) {
  for (let e = err, i = 0; e && i < 4; e = e.cause, i++) if (e.transient === true) return true;
  return false;
}

/**
 * Waits (ms) before the automatic retries of a transient download failure: a reset keep-alive connection (Node's
 * fetch with several requests in flight, measured), a server restarting, HTTP 503. A phrase whose model or
 * embedding still cannot be downloaded after them fails with Retry (backend.js).
 */
export const FETCH_RETRY_DELAYS_MS = Object.freeze([250, 750, 2000]);

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(abortError());
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

/**
 * Download a file as bytes. Remote (non-localhost) files are kept in Cache Storage ('cantora-ds') so a
 * voicebank downloads once; local files are always fetched (they may change while you develop a bank).
 * A transient failure (network error, HTTP 5xx / 408 / 429, a busy file system) is retried automatically
 * (FETCH_RETRY_DELAYS_MS; opts.retries limits the number of retries, 0 = none) before it is reported.
 * @param {string|URL} url
 * @param {{ signal?: AbortSignal, onProgress?: (loaded:number, total:number) => void, cache?: boolean, retries?: number }} [opts]
 * @returns {Promise<Uint8Array>}
 */
export async function fetchBytes(url, opts = {}) {
  const href = String(url instanceof URL ? url.href : url);
  const n = Number(opts.retries);
  const retries = Number.isInteger(n) && n >= 0 ? n : FETCH_RETRY_DELAYS_MS.length;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchOnce(href, opts);
    } catch (err) {
      if (attempt >= retries || err?.name === 'AbortError' || opts.signal?.aborted || !isTransientError(err)) throw err;
      await wait(FETCH_RETRY_DELAYS_MS[Math.min(attempt, FETCH_RETRY_DELAYS_MS.length - 1)], opts.signal);
    }
  }
}

async function fetchOnce(href, opts) {
  if (opts.signal?.aborted) throw abortError();
  // (1.1.10) a voicebank pack's file: from IndexedDB (never the network, never a second copy in Cache Storage)
  if (isPackUrl(href)) {
    try {
      const bytes = await readPackUrl(href);
      if (typeof opts.onProgress === 'function') {
        try {
          opts.onProgress(bytes.byteLength, bytes.byteLength);
        } catch {
          /* ignore */
        }
      }
      return bytes;
    } catch (err) {
      throw fetchError(`Could not read ${fileName(href)} from the stored voicebank: ${err?.message || err}`, { status: err?.status || 0, cause: err });
    }
  }
  if (IS_NODE && href.startsWith('file:')) {
    try {
      return await readNodeFile(href);
    } catch (err) {
      throw fetchError(`Could not read ${fileName(href)}: ${err?.code === 'ENOENT' ? 'file not found' : err?.message || err}`, {
        transient: TRANSIENT_FS.has(err?.code), cause: err,
      });
    }
  }
  const useCache = (opts.cache ?? !isLocalUrl(href)) && typeof caches !== 'undefined';
  let store = null;
  if (useCache) {
    try {
      store = await caches.open(CACHE_NAME);
      const hit = await store.match(href);
      if (hit) return new Uint8Array(await hit.arrayBuffer());
    } catch {
      store = null;
    }
  }
  let res;
  try {
    res = await fetch(href, { signal: opts.signal });
  } catch (err) {
    if (err?.name === 'AbortError' || opts.signal?.aborted) throw abortError();
    throw fetchError(`Could not download ${fileName(href)}: ${err?.message || err}`, { transient: true, cause: err });
  }
  if (!res.ok) {
    throw fetchError(`Could not download ${fileName(href)} (HTTP ${res.status}${res.status === 404 ? ', file not found' : ''}).`, {
      status: res.status, transient: TRANSIENT_STATUS.has(res.status),
    });
  }
  const total = Number(res.headers.get('content-length')) || 0;
  let bytes;
  try {
    if (typeof opts.onProgress === 'function' && res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      let buf = total > 0 ? new Uint8Array(total) : null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (buf && loaded + value.byteLength <= buf.byteLength) buf.set(value, loaded);
        else {
          if (buf) {
            chunks.push(buf.subarray(0, loaded));
            buf = null;
          }
          chunks.push(value);
        }
        loaded += value.byteLength;
        try {
          opts.onProgress(loaded, total);
        } catch {
          /* ignore */
        }
      }
      if (buf && loaded === buf.byteLength) bytes = buf;
      else {
        if (buf) chunks.unshift(buf.subarray(0, Math.min(loaded, buf.byteLength)));
        bytes = new Uint8Array(loaded);
        let o = 0;
        for (const c of chunks) {
          bytes.set(c.subarray(0, Math.min(c.byteLength, loaded - o)), o);
          o += c.byteLength;
        }
      }
    } else {
      bytes = new Uint8Array(await res.arrayBuffer());
    }
  } catch (err) {
    if (err?.name === 'AbortError' || opts.signal?.aborted) throw abortError();
    throw fetchError(`Could not download ${fileName(href)}: ${err?.message || err}`, { transient: true, cause: err });
  }
  if (store) {
    // best effort: quota errors are ignored
    store.put(href, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  }
  return bytes;
}

/** Decode bytes as text (UTF-8 by default; BOM stripped). */
export function decodeText(bytes, encoding = 'utf-8') {
  let text;
  try {
    text = new TextDecoder(encoding).decode(bytes);
  } catch {
    text = new TextDecoder('utf-8').decode(bytes);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Download a text file (UTF-8). */
export async function fetchText(url, opts = {}) {
  return decodeText(await fetchBytes(url, { cache: false, ...opts }), opts.encoding || 'utf-8');
}

/** Download and parse a JSON file. */
export async function fetchJson(url, opts = {}) {
  const text = await fetchText(url, opts);
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`${fileName(url)} is not valid JSON: ${err?.message || err}`);
  }
}

/** Delete the 'cantora-ds' Cache Storage (downloaded remote models). */
export async function clearDownloadCache() {
  try {
    if (typeof caches !== 'undefined') await caches.delete(CACHE_NAME);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ YAML (subset) */

const NUM_RE = /^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/;

function plainScalar(s, raw) {
  if (raw) return s;
  if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
  if (s === 'true' || s === 'True' || s === 'TRUE') return true;
  if (s === 'false' || s === 'False' || s === 'FALSE') return false;
  if (NUM_RE.test(s)) return Number(s);
  if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
  if (/^[-+]?\.(inf|Inf|INF)$/.test(s)) return s[0] === '-' ? -Infinity : Infinity;
  if (/^\.(nan|NaN|NAN)$/.test(s)) return NaN;
  return s;
}

function unescapeDouble(s) {
  return s.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/g, (m, e) => {
    switch (e[0]) {
      case 'n': return '\n';
      case 't': return '\t';
      case 'r': return '\r';
      case '0': return '\0';
      case 'b': return '\b';
      case 'f': return '\f';
      case 'v': return '\v';
      case 'e': return '\x1b';
      case 'a': return '\x07';
      case 'N': return '\u0085';
      case '_': return ' ';
      case ' ': return ' ';
      case 'x':
      case 'u':
      case 'U':
        try {
          return String.fromCodePoint(parseInt(e.slice(1), 16));
        } catch {
          return m;
        }
      default:
        return e;
    }
  });
}

/** Index where a quoted scalar starting at s[i] (a quote) ends (index of the closing quote), or -1. */
function quoteEnd(s, i) {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (q === '"' && c === '\\') {
      j++;
      continue;
    }
    if (c === q) {
      if (q === "'" && s[j + 1] === "'") {
        j++;
        continue;
      }
      return j;
    }
  }
  return -1;
}

function unquote(s) {
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') return unescapeDouble(s.slice(1, -1));
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1).replace(/''/g, "'");
  return null;
}

/** Remove a trailing comment ('#' at the start or after whitespace, outside quotes). */
export function stripComment(s) {
  if (s.indexOf('#') < 0) return s;
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (q === '"' && c === '\\') i++;
      else if (c === q) q = null;
      continue;
    }
    if ((c === '"' || c === "'") && (i === 0 || /[\s[{,:]/.test(s[i - 1]))) q = c;
    else if (c === '#' && (i === 0 || s[i - 1] === ' ' || s[i - 1] === '\t')) return s.slice(0, i);
  }
  return s;
}

/** Index of the ':' separating a mapping key from its value (':' + space/EOL, outside quotes/brackets), or -1. */
function mapColon(s) {
  let i = 0;
  if (s[0] === '"' || s[0] === "'") {
    const e = quoteEnd(s, 0);
    if (e < 0) return -1;
    i = e + 1;
    while (s[i] === ' ') i++;
    return s[i] === ':' && (i + 1 >= s.length || s[i + 1] === ' ' || s[i + 1] === '\t') ? i : -1;
  }
  if (s[0] === '[' || s[0] === '{') return -1;
  for (; i < s.length; i++) {
    if (s[i] === ':' && (i + 1 >= s.length || s[i + 1] === ' ' || s[i + 1] === '\t')) return i;
  }
  return -1;
}

function parseKey(k) {
  const t = k.trim();
  const u = unquote(t);
  return u !== null ? u : t;
}

/**
 * Incremental bracket balance of a flow collection that may span several lines: feed(text) scans only the new
 * text (so a long multi-line collection costs linear time). A quote opens a quoted scalar only where a scalar
 * starts (after '[', '{', ',', ':' or at the start); a quote inside a plain scalar ("ka/t'", "don't") is text.
 * Treating every quote as an opening one made one such symbol swallow the rest of a 600 KB dictionary, re-scanned
 * on every line (minutes of main-thread parsing, measured).
 */
export function flowScanner() {
  const st = { depth: 0, q: null, esc: false, prev: '' };
  st.feed = (s) => {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (st.q) {
        if (st.esc) st.esc = false;
        else if (st.q === '"' && c === '\\') st.esc = true;
        else if (c === st.q) {
          st.q = null;
          st.prev = c;
        }
        continue;
      }
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') continue;
      if ((c === '"' || c === "'") && (st.prev === '' || st.prev === '[' || st.prev === '{' || st.prev === ',' || st.prev === ':')) st.q = c;
      else if (c === '[' || c === '{') st.depth++;
      else if (c === ']' || c === '}') st.depth--;
      st.prev = c;
    }
    return st.depth;
  };
  return st;
}

function flowBalance(s) {
  return flowScanner().feed(s);
}

/** Indentation (spaces / tabs) of a raw line. */
function indentOf(line) {
  let n = 0;
  while (n < line.length && (line[n] === ' ' || line[n] === '\t')) n++;
  return n;
}

/** Parse a flow collection / scalar starting at s[pos]; returns [value, nextPos]. */
function parseFlow(s, pos, raw) {
  const ws = () => {
    for (let c = s.charCodeAt(pos); c === 32 || c === 9 || c === 10 || c === 13; c = s.charCodeAt(pos)) pos++;
  };
  ws();
  const c = s[pos];
  if (c === '[') {
    pos++;
    const arr = [];
    for (;;) {
      ws();
      if (pos >= s.length) break;
      if (s[pos] === ']') {
        pos++;
        break;
      }
      if (s[pos] === ',') {
        pos++;
        continue;
      }
      const [v, p] = parseFlow(s, pos, raw);
      pos = p;
      ws();
      if (s[pos] === ':' ) {
        // single-pair mapping inside a sequence: [a: 1]
        const [v2, p2] = parseFlow(s, pos + 1, raw);
        pos = p2;
        arr.push({ [String(v)]: v2 });
      } else arr.push(v);
    }
    return [arr, pos];
  }
  if (c === '{') {
    pos++;
    const obj = {};
    for (;;) {
      ws();
      if (pos >= s.length) break;
      if (s[pos] === '}') {
        pos++;
        break;
      }
      if (s[pos] === ',') {
        pos++;
        continue;
      }
      const [k, p] = parseFlow(s, pos, true);
      pos = p;
      ws();
      let v = null;
      if (s[pos] === ':') {
        const [v2, p2] = parseFlow(s, pos + 1, raw);
        v = v2;
        pos = p2;
      }
      obj[String(k ?? '')] = v;
    }
    return [obj, pos];
  }
  if (c === '"' || c === "'") {
    const e = quoteEnd(s, pos);
    const end = e < 0 ? s.length - 1 : e;
    const v = unquote(s.slice(pos, end + 1)) ?? s.slice(pos + 1, end + 1);
    return [v, end + 1];
  }
  let end = pos;
  for (; end < s.length; end++) {
    const ch = s[end];
    if (ch === ',' || ch === ']' || ch === '}') break;
    if (ch === ':') {
      const n = s[end + 1];
      if (n === undefined || n === ' ' || n === '\t' || n === '\n' || n === ',' || n === ']' || n === '}') break;
    }
  }
  return [plainScalar(s.slice(pos, end).trim(), raw), end];
}

class YamlParser {
  constructor(text, raw) {
    this.lines = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\r|\n/);
    this.i = 0;
    this.raw = raw;
  }

  /** Next content line { indent, text } without consuming it (skips blanks, comments, '---'). */
  peek() {
    const L = this.lines;
    while (this.i < L.length) {
      const line = L[this.i];
      let ind = 0;
      while (ind < line.length && (line[ind] === ' ' || line[ind] === '\t')) ind++;
      if (ind >= line.length || line[ind] === '#') {
        this.i++;
        continue;
      }
      if (ind === 0 && (line.startsWith('---') || line.startsWith('%'))) {
        const rest = line.startsWith('---') ? stripComment(line.slice(3)).trim() : '';
        if (!rest) {
          this.i++;
          continue;
        }
      }
      if (ind === 0 && line.startsWith('...')) {
        this.i = L.length;
        return null;
      }
      const text = stripComment(line.slice(ind)).replace(/\s+$/, '');
      if (!text) {
        this.i++;
        continue;
      }
      return { indent: ind, text };
    }
    return null;
  }

  parseDocument() {
    const first = this.peek();
    if (!first) return null;
    if (first.text.startsWith('---')) {
      // '--- value' on the document line
      this.i++;
      return this.inlineValue(stripComment(first.text.slice(3)).trim(), -1);
    }
    return this.parseNode(first.indent);
  }

  /** Parse the block node whose first line has exactly `indent` (or more). */
  parseNode(minIndent) {
    const ln = this.peek();
    if (!ln || ln.indent < minIndent) return null;
    if (ln.text === '-' || ln.text.startsWith('- ') || ln.text.startsWith('-\t')) return this.parseSeq(ln.indent);
    if (mapColon(ln.text) >= 0) return this.parseMap(ln.indent);
    this.i++;
    return this.inlineValue(ln.text, ln.indent - 1);
  }

  parseSeq(indent) {
    const arr = [];
    for (;;) {
      const ln = this.peek();
      if (!ln || ln.indent !== indent) break;
      if (!(ln.text === '-' || ln.text.startsWith('- ') || ln.text.startsWith('-\t'))) break;
      this.i++;
      let rest = ln.text.slice(1);
      let off = 1;
      while (rest[0] === ' ' || rest[0] === '\t') {
        rest = rest.slice(1);
        off++;
      }
      if (!rest) {
        arr.push(this.parseNode(indent + 1));
        continue;
      }
      if (rest === '-' || rest.startsWith('- ')) {
        // nested sequence on the same line: "- - a"
        this.lines[--this.i] = ' '.repeat(indent + off) + rest;
        arr.push(this.parseSeq(indent + off));
        continue;
      }
      if (mapColon(rest) >= 0 && rest[0] !== '[' && rest[0] !== '{') {
        // "- key: value" starts a mapping indented at indent+off
        this.lines[--this.i] = ' '.repeat(indent + off) + rest;
        arr.push(this.parseMap(indent + off));
        continue;
      }
      arr.push(this.inlineValue(rest, indent));
    }
    return arr;
  }

  parseMap(indent) {
    const obj = {};
    for (;;) {
      const ln = this.peek();
      if (!ln || ln.indent !== indent) break;
      if (ln.text === '-' || ln.text.startsWith('- ')) break;
      const c = mapColon(ln.text);
      if (c < 0) {
        // not a mapping line (e.g. stray scalar): skip it
        this.i++;
        continue;
      }
      this.i++;
      const key = parseKey(ln.text.slice(0, c));
      const rest = ln.text.slice(c + 1).trim();
      if (!rest) {
        const nx = this.peek();
        if (nx && nx.indent > indent) obj[key] = this.parseNode(nx.indent);
        else if (nx && nx.indent === indent && (nx.text === '-' || nx.text.startsWith('- '))) obj[key] = this.parseSeq(indent);
        else obj[key] = null;
      } else {
        obj[key] = this.inlineValue(rest, indent);
      }
    }
    return obj;
  }

  /** Value written after "key:" or "- " on a line whose parent indentation is `parentIndent`. */
  inlineValue(s, parentIndent) {
    // tags / anchors: drop them (aliases are not supported)
    while (/^(!\S*|&\S+)(\s+|$)/.test(s)) s = s.replace(/^(!\S*|&\S+)\s*/, '');
    if (!s) {
      const nx = this.peek();
      return nx && nx.indent > parentIndent ? this.parseNode(nx.indent) : null;
    }
    const c0 = s[0];
    if (c0 === '|' || c0 === '>') {
      if (/^[|>][+-]?[0-9]?[+-]?$/.test(s)) return this.blockScalar(s, parentIndent);
    }
    // A multi-line flow collection / quoted scalar ends, even unclosed, at a line of its parent's level (or less)
    // that starts the next item or key, so a stray bracket or quote can only swallow its own continuation lines.
    const ends = (raw, closer) => {
      const t = raw.trim();
      if (!t || indentOf(raw) > parentIndent || (closer && closer.test(t))) return false;
      return t === '-' || t.startsWith('- ') || mapColon(stripComment(t).trim()) >= 0;
    };
    if (c0 === '[' || c0 === '{') {
      let text = s;
      const scan = flowScanner();
      scan.feed(text);
      while (scan.depth > 0 && this.i < this.lines.length) {
        const raw = this.lines[this.i];
        if (ends(raw, /^[\]}]/)) break;
        const more = ` ${stripComment(raw).trim()}`;
        text += more;
        scan.feed(more);
        this.i++;
      }
      return parseFlow(text, 0, this.raw)[0];
    }
    if (c0 === '"' || c0 === "'") {
      let text = s;
      while (quoteEnd(text, 0) < 0 && this.i < this.lines.length) {
        const raw = this.lines[this.i];
        if (ends(raw, null)) break;
        const nxt = raw.trim();
        this.i++;
        text += nxt ? ` ${nxt}` : '\n';
      }
      const e = quoteEnd(text, 0);
      const u = unquote(text.slice(0, e < 0 ? text.length : e + 1));
      return u ?? text;
    }
    // plain scalar, possibly continued on more-indented lines
    let text = s;
    for (;;) {
      const nx = this.peek();
      if (!nx || nx.indent <= parentIndent || nx.text.startsWith('- ') || mapColon(nx.text) >= 0) break;
      text += ` ${nx.text}`;
      this.i++;
    }
    return plainScalar(text.trim(), this.raw);
  }

  blockScalar(header, parentIndent) {
    const folded = header[0] === '>';
    const keep = header.includes('+');
    const strip = header.includes('-');
    const lines = [];
    let ind = -1;
    while (this.i < this.lines.length) {
      const line = this.lines[this.i];
      if (!line.trim()) {
        lines.push('');
        this.i++;
        continue;
      }
      let n = 0;
      while (n < line.length && line[n] === ' ') n++;
      if (n <= parentIndent) break;
      if (ind < 0) ind = n;
      if (n < ind) break;
      lines.push(line.slice(ind));
      this.i++;
    }
    let trailing = 0;
    while (lines.length && lines[lines.length - 1] === '') {
      lines.pop();
      trailing++;
    }
    let text = folded ? lines.reduce((acc, l, k) => (k === 0 ? l : acc + (l === '' || lines[k - 1] === '' ? '\n' : ' ') + l), '') : lines.join('\n');
    if (!strip) text += '\n';
    if (keep) text += '\n'.repeat(trailing);
    return text;
  }
}

/**
 * Parse YAML (the subset used by dsconfig.yaml, dsdict*.yaml, character.yaml, vocoder.yaml, …).
 * Never throws for odd input: unparseable lines are skipped.
 * @param {string} text
 * @param {{ raw?: boolean }} [opts] raw: keep every scalar as a string (no number/boolean conversion)
 */
export function parseYaml(text, opts = {}) {
  const p = new YamlParser(text, !!opts.raw);
  try {
    return p.parseDocument();
  } catch (err) {
    throw new Error(`Invalid YAML: ${err?.message || err}`);
  }
}

/**
 * Parse one inline YAML value (flow list / map, quoted or plain scalar) — used by fast line parsers.
 * @param {string} s
 * @param {boolean} [raw=true] keep scalars as strings
 */
export function parseInlineYaml(s, raw = true) {
  const t = stripComment(String(s ?? '')).trim();
  if (!t) return null;
  if (t[0] === '[' || t[0] === '{') return parseFlow(t, 0, raw)[0];
  const u = unquote(t);
  if (u !== null) return u;
  return plainScalar(t, raw);
}

/** Read a config value by any of several key spellings (snake_case / camelCase). */
export function cfgValue(cfg, ...keys) {
  if (!cfg || typeof cfg !== 'object') return undefined;
  for (const k of keys) if (cfg[k] !== undefined && cfg[k] !== null) return cfg[k];
  return undefined;
}

/** Boolean config value (true / 'true' / 1). */
export function cfgBool(cfg, ...keys) {
  const v = cfgValue(cfg, ...keys);
  return v === true || v === 1 || v === 'true' || v === 'True' || v === 'yes';
}

/* ------------------------------------------------------------------ bank tables */

const tableCache = new Map();
const MAX_TABLE_CACHE = 64;

function cached(key, fn) {
  let p = tableCache.get(key);
  if (p) return p;
  p = fn();
  p.catch(() => {
    if (tableCache.get(key) === p) tableCache.delete(key);
  });
  tableCache.set(key, p);
  if (tableCache.size > MAX_TABLE_CACHE) tableCache.delete(tableCache.keys().next().value);
  return p;
}

/** Parse phonemes.txt (token id = line index) or phonemes.json ({ "ja/a": 12 } or ["SP", "AP", …]). */
export function parsePhonemeTable(text, isJson) {
  const map = new Map();
  if (isJson) {
    const data = JSON.parse(text);
    if (Array.isArray(data)) data.forEach((s, i) => s != null && map.set(String(s), i));
    else if (data && typeof data === 'object') for (const [k, v] of Object.entries(data)) map.set(k, Number(v));
    return map;
  }
  const lines = String(text).replace(/^﻿/, '').split(/\r\n|\r|\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  lines.forEach((l, i) => {
    const s = l.trim();
    if (s) map.set(s, i);
  });
  return map;
}

/** Load a bank's phoneme table (cached by URL). */
export function loadPhonemeTable(url) {
  const href = String(url);
  return cached(`ph:${href}`, async () => {
    const text = await fetchText(href);
    try {
      return parsePhonemeTable(text, /\.json$/i.test(href.split(/[?#]/)[0]) || /^\s*[[{]/.test(text));
    } catch (err) {
      throw new Error(`The phoneme list ${fileName(href)} could not be read: ${err?.message || err}`);
    }
  });
}

/** Load languages.json -> Map<lang, id> (cached by URL). */
export function loadLanguages(url) {
  const href = String(url);
  return cached(`lang:${href}`, async () => {
    const data = await fetchJson(href);
    const map = new Map();
    if (Array.isArray(data)) data.forEach((s, i) => map.set(String(s), i));
    else if (data && typeof data === 'object') for (const [k, v] of Object.entries(data)) map.set(k, Number(v));
    return map;
  });
}

/** Load a speaker embedding (.emb: raw float32 little-endian) -> Float32Array (cached by URL). */
export function loadEmbed(url) {
  const href = String(url);
  return cached(`emb:${href}`, async () => {
    const bytes = await fetchBytes(href, { cache: false });
    if (!bytes.byteLength || bytes.byteLength % 4) throw new Error(`Speaker embedding ${fileName(href)} is not a float32 array.`);
    const out = new Float32Array(bytes.byteLength / 4);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < out.length; i++) out[i] = dv.getFloat32(i * 4, true);
    return out;
  });
}

/** Forget cached phoneme tables, language tables and embeddings (all, or those whose URL starts with prefix). */
export function clearTableCache(prefix) {
  for (const k of [...tableCache.keys()]) {
    if (!prefix || k.slice(k.indexOf(':') + 1).startsWith(prefix)) tableCache.delete(k);
  }
}

/* ------------------------------------------------------------------ languages, speakers */

const LANG_ALIASES = {
  'zh-yue': 'yue', zh_yue: 'yue', cantonese: 'yue', yue: 'yue', 'zh-hk': 'yue',
  'zh-cn': 'zh', zh_cn: 'zh', cmn: 'zh', zh: 'zh', chs: 'zh', cn: 'zh', mandarin: 'zh', chinese: 'zh',
  jp: 'ja', ja: 'ja', jpn: 'ja', japanese: 'ja',
  en: 'en', eng: 'en', english: 'en', 'en-us': 'en',
  kr: 'ko', ko: 'ko', kor: 'ko', korean: 'ko',
  'pt-br': 'pt', pt_br: 'pt', ptbr: 'pt', pt: 'pt',
  es: 'es', spa: 'es', it: 'it', fr: 'fr', de: 'de', ru: 'ru', pl: 'pl', th: 'th', id: 'id', tl: 'tl', fil: 'tl', vi: 'vi', la: 'la',
};

/** App language id for a bank language key ('zh-yue' -> 'yue', 'pt-BR' -> 'pt', 'JP' -> 'ja'). */
export function normalizeLang(id) {
  const s = String(id ?? '').trim().toLowerCase();
  if (!s) return '';
  return LANG_ALIASES[s] || s;
}

/** Frame length of a bank in ms (hop_size / sample_rate). */
export function frameMsOf(dsOrConfig) {
  const ds = dsOrConfig || {};
  if (Number.isFinite(ds.frameMs) && ds.frameMs > 0) return ds.frameMs;
  const cfg = ds.config || ds;
  const hop = Number(cfgValue(cfg, 'hop_size', 'hopSize')) || 512;
  const sr = Number(cfgValue(cfg, 'sample_rate', 'sampleRate')) || 44100;
  return (1000 * hop) / sr;
}

/**
 * Speaker weights for a voice: voice.modes (vocal modes = speakers; untouched modes use their default,
 * 100 for the first speaker) or a note's voice colour (clr = speaker id or name, 100%).
 * @returns {{ index: number, weight: number }[]} weights summing to 1 ([] when the bank has no speakers)
 */
export function speakerMix(bank, voice, clr) {
  const spk = bank?.ds?.speakers;
  if (!Array.isArray(spk) || !spk.length) return [];
  if (clr) {
    const c = String(clr);
    const i = spk.findIndex((s) => s && (s.id === c || s.name === c || s.color === c));
    if (i >= 0) return [{ index: i, weight: 1 }];
  }
  const modes = voice?.modes && typeof voice.modes === 'object' ? voice.modes : {};
  const defs = new Map((bank.modes || []).map((m) => [m.id, Number(m.default) || 0]));
  const list = [];
  let total = 0;
  spk.forEach((s, i) => {
    const v = Number(modes[s.id]);
    const w = Number.isFinite(v) ? v : defs.has(s.id) ? defs.get(s.id) : i === 0 ? 100 : 0;
    if (w > 0) {
      list.push({ index: i, weight: w });
      total += w;
    }
  });
  if (!(total > 0)) return [{ index: 0, weight: 1 }];
  return list.map((x) => ({ index: x.index, weight: x.weight / total }));
}

/** Weighted sum of embeddings: mix = [{ index, weight }], embeds[index] = Float32Array|null (missing ones are
 * skipped and the remaining weights renormalised). */
export function mixEmbeds(mix, embeds) {
  let out = null;
  // speakers without an embedding are left out and the others renormalised (a half-strength vector would
  // put the model between a voice and silence)
  let total = 0;
  for (const { index, weight } of mix) if (embeds[index] && weight > 0) total += weight;
  const scale = total > 0 ? 1 / total : 1;
  for (const { index, weight } of mix) {
    const e = embeds[index];
    if (!e) continue;
    if (!out) out = new Float32Array(e.length);
    const n = Math.min(out.length, e.length);
    for (let k = 0; k < n; k++) out[k] += e[k] * weight * scale;
  }
  return out;
}

/**
 * Embeddings per bank speaker for a model whose own speaker list does not line up with the bank's speakers
 * (e.g. one shared pitch speaker for three acoustic voice colours): match by name, else by position when the
 * counts agree, else the model's first speaker.
 */
export function mapOwnEmbeds(speakers, own) {
  if (!own.length) return [];
  if (!speakers.length) return [own[0].emb];
  const norm = (x) => String(x ?? '').trim().toLowerCase();
  return speakers.map((s, i) => {
    const names = [s?.id, s?.name, s?.color].map(norm).filter(Boolean);
    const hit = own.find((o) => names.some((n) => o.key === n || o.key.endsWith(`_${n}`) || o.key.endsWith(`.${n}`) || n.endsWith(o.key)));
    if (hit) return hit.emb;
    return own.length === speakers.length ? own[i].emb : own[0].emb;
  });
}
