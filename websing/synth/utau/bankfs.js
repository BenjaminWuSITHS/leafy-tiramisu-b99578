// (1.1.10) websing: copied from Cantora src/synth/utau/bankfs.js
// UTAU voicebank file access. Shared by the main thread (engine frontend, Singers dialog) and the render
// worker (engine backend), so this module must never touch the DOM.
//
//   readBankFile(bank, relPath) -> Promise<Uint8Array>
//   loadOto(bank)               -> Promise<OtoSet>        (cached per bank id + version/revisions; with the bank's
//                                                         pronunciation dictionaries as OtoSet.dictionaries)
//   loadBankDictionaries(bank)  -> Promise<{ [phonemizerId]: dictionary }> (arpasing.yaml, en-xsampa.yaml …)
//   loadSample(bank, file)      -> Promise<{ sampleRate, data: Float32Array, channels, bits, durationMs }>
//   clearCache(bankId?)
//
// bank.utau.storage === 'http': files are fetched from bank.utau.baseUrl (absolute URL ending with '/').
// bank.utau.storage === 'idb' : files live in IndexedDB store 'voicebanks' under `${storeId}/${relPath}`, where
//                               storeId = bank.utau.storeId || bank.id (a replaced bank is written under a new
//                               storeId first, so a failed re-install never destroys the installed copy).
// Oto edits from the Singers dialog live in `${bank.id}/__oto_overrides.json` ({ 'file|alias': partial }), user
// bank settings (encoding, subbanks, default phonemizer, ...) in `${bank.id}/__bank_settings.json`.
import { idb } from '../../core/storage.js';
import {
  decodeText, parseOto, buildOtoSet, parsePrefixMap, parsePresamp, normalizeRelPath, encodePath, stem, dirname, makePathResolver, extname,
  parseG2pDictionaryAsync,
} from './oto.js';

export const STORE = 'voicebanks';
export const BANKS_KEY = '__banks';
export const fileKey = (bankId, relPath) => `${bankId}/${relPath}`;
export const overridesKey = (bankId) => `${bankId}/__oto_overrides.json`;
/** Per-bank user settings (e.g. encoding override for preinstalled banks). */
export const settingsKey = (bankId) => `${bankId}/__bank_settings.json`;
/** Storage prefix of an idb bank's files (differs from the id after an atomic replace). */
export const storeIdOf = (bank) => bank?.utau?.storeId || bank?.id;

const OTO_FIELDS = ['offset', 'consonant', 'cutoff', 'preutter', 'overlap'];

/** Key-value backend ({ get, set, del, keys }(store, key, value)); defaults to IndexedDB (core/storage.js). */
let kv = idb;
/** Replace the storage backend (tests, non-browser hosts). Pass null to restore IndexedDB. */
export function setBankStore(backend) {
  kv = backend || idb;
}
/** The active storage backend (shared with the importer). */
export const bankStore = () => kv;

/* ------------------------------------------------------------------ raw files */

function absoluteBase(baseUrl) {
  const b = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  try {
    return new URL(b).href;
  } catch {
    const loc = globalThis.location?.href;
    if (loc) return new URL(b, loc).href;
    throw new Error(`Voicebank base URL is not absolute: ${baseUrl}`);
  }
}

/** Absolute URL of a file of an http bank (null for idb banks). */
export function bankFileUrl(bank, relPath) {
  const u = bank?.utau;
  if (!u?.baseUrl || u.storage === 'idb') return null;
  return new URL(encodePath(normalizeRelPath(relPath)), absoluteBase(u.baseUrl)).href;
}

async function toBytes(v) {
  if (v == null) return null;
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  if (typeof Blob !== 'undefined' && v instanceof Blob) return new Uint8Array(await v.arrayBuffer());
  if (typeof v === 'string') return new TextEncoder().encode(v);
  if (v && typeof v === 'object' && v.data != null) return toBytes(v.data);
  return null;
}

const resolvers = new WeakMap();
function resolverFor(u) {
  if (!Array.isArray(u.files)) return null;
  let r = resolvers.get(u.files);
  if (!r) resolvers.set(u.files, (r = makePathResolver(u.files)));
  return r;
}

function notFound(bank, rel, detail = '') {
  const err = new Error(`File "${rel}" not found in voicebank "${bank.name || bank.id}"${detail ? ` (${detail})` : ''}`);
  err.code = 'ENOENT';
  return err;
}

/**
 * Files of a merged voicebank (Singers ⚙ "Merge with another voicebank", OpenUtau classic merge) are addressed as
 * '::merge/<i>/<path inside that bank>', i = index into bank.utau.merged (compact descriptors embedded by the
 * main thread, so render workers can read them too).
 */
export const MERGE_DIR = '::merge';
const MERGE_RE = /^::merge\/(\d+)\/(.+)$/;

/** { bank, rel } of a '::merge/<i>/…' path (the merged bank's descriptor and the path in it), else null. */
export function mergedFile(bank, relPath) {
  const m = MERGE_RE.exec(String(relPath ?? ''));
  if (!m) return null;
  const ref = bank?.utau?.merged?.[Number(m[1])];
  return ref?.utau ? { bank: ref, rel: m[2] } : null;
}

/** Read one file of a bank as bytes. Falls back to case/Unicode-insensitive matches. */
export async function readBankFile(bank, relPath) {
  const u = bank?.utau;
  if (!u) throw new Error('Not an UTAU voicebank');
  const rel = normalizeRelPath(relPath);
  if (!rel) throw new Error('Empty voicebank file path');
  if (rel.startsWith(`${MERGE_DIR}/`)) {
    const mf = mergedFile(bank, rel);
    if (!mf) throw notFound(bank, rel, 'the merged voicebank is not available');
    return readBankFile(mf.bank, mf.rel);
  }
  const path = u.pathMap?.[rel] || rel;
  if (u.storage === 'idb') {
    const sid = storeIdOf(bank);
    let v = await kv.get(STORE, fileKey(sid, path));
    if (v == null) {
      const alt = resolverFor(u)?.(path);
      if (alt && alt !== path) v = await kv.get(STORE, fileKey(sid, alt));
    }
    const bytes = await toBytes(v);
    if (!bytes) throw notFound(bank, rel);
    return bytes;
  }
  if (!u.baseUrl) throw new Error(`Voicebank "${bank.name || bank.id}" has no base URL`);
  let res = await fetch(bankFileUrl(bank, path));
  if (!res.ok && (res.status === 404 || res.status === 410)) {
    const alts = [];
    const nfd = path.normalize('NFD');
    if (nfd !== path) alts.push(nfd);
    const alt = resolverFor(u)?.(path);
    if (alt && alt !== path) alts.push(alt);
    for (const a of alts) {
      const r = await fetch(bankFileUrl(bank, a));
      if (r.ok) {
        res = r;
        break;
      }
    }
  }
  if (!res.ok) {
    if (res.status === 404) throw notFound(bank, rel, 'HTTP 404');
    throw new Error(`Could not load "${rel}" from voicebank "${bank.name || bank.id}" (HTTP ${res.status})`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Read a text file of a bank using the bank's encoding rules. */
export async function readBankText(bank, relPath, { isOto = false } = {}) {
  const bytes = await readBankFile(bank, relPath);
  const u = bank.utau || {};
  return decodeText(bytes, { encoding: u.encoding, explicit: !!u.encodingExplicit, isOto }).text;
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp', '.webp': 'image/webp', '.wav': 'audio/wav', '.txt': 'text/plain' };
export const mimeFor = (path) => MIME[extname(path)] || 'application/octet-stream';

const objectUrls = new Map();
/**
 * URL usable in <img>/<audio> for a bank file: the http URL, or an object URL for idb banks
 * (cached; released by clearCache(bankId)).
 */
export async function bankAssetUrl(bank, relPath) {
  if (!relPath) return null;
  if (bank?.utau?.storage !== 'idb') return bankFileUrl(bank, relPath);
  // keyed by bank id (clearCache(bankId) releases them) + storage prefix (a replaced bank gets new URLs)
  const key = `${fileKey(bank.id, normalizeRelPath(relPath))}\u0000${storeIdOf(bank)}`;
  if (objectUrls.has(key)) return objectUrls.get(key);
  const bytes = await readBankFile(bank, relPath);
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeFor(relPath) }));
  objectUrls.set(key, url);
  return url;
}

/* ------------------------------------------------------------------ JSON values in idb */

async function readJsonValue(key) {
  let v;
  try {
    v = await kv.get(STORE, key);
  } catch {
    return null; // IndexedDB unavailable (Node tests, private mode)
  }
  if (v == null) return null;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v) || (typeof Blob !== 'undefined' && v instanceof Blob)) {
    try {
      return JSON.parse(new TextDecoder().decode(await toBytes(v)));
    } catch {
      return null;
    }
  }
  return typeof v === 'object' ? v : null;
}

/** Oto overrides of a bank: { 'file|alias': { offset?, consonant?, cutoff?, preutter?, overlap? } } */
export async function getOtoOverrides(bank) {
  return (await readJsonValue(overridesKey(bank.id))) || {};
}

function cleanOverrides(overrides) {
  const clean = {};
  for (const [k, v] of Object.entries(overrides || {})) {
    if (!v || typeof v !== 'object') continue;
    const o = {};
    for (const f of OTO_FIELDS) if (Number.isFinite(v[f])) o[f] = v[f];
    if (Object.keys(o).length) clean[k] = o;
  }
  return clean;
}

function fnv36(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** JSON with sorted keys (stable across insertion orders). */
function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/**
 * Content signature of a bank's oto overrides ('' when there are none). Stored as bank.utau.overridesRev, so the
 * render pipeline's bank signature (and every cache keyed by it) changes with the edits, also after a page
 * reload or "Refresh Voicebanks", when the providers recompute it from the stored overrides.
 */
export function overridesSignature(overrides) {
  const clean = cleanOverrides(overrides);
  return Object.keys(clean).length ? `ov${fnv36(stableJson(clean))}` : '';
}

/** Replace a bank's oto overrides (empty object deletes them) and invalidate caches. */
export async function setOtoOverrides(bank, overrides) {
  const clean = cleanOverrides(overrides);
  if (Object.keys(clean).length) await kv.set(STORE, overridesKey(bank.id), clean);
  else await kv.del(STORE, overridesKey(bank.id));
  if (bank?.utau) bank.utau.overridesRev = overridesSignature(clean);
  dropOtoCache(bank);
  return clean;
}

/**
 * Per-bank settings ({ encoding?, subbanks?, defaultPhonemizer?, useFilenameAsAlias?, singerType?, mergedBanks?,
 * icon?, portrait?, searchTerms? }).
 */
export async function getBankSettings(bankId) {
  return (await readJsonValue(settingsKey(bankId))) || {};
}

export async function setBankSettings(bankId, settings) {
  if (settings && Object.keys(settings).length) await kv.set(STORE, settingsKey(bankId), settings);
  else await kv.del(STORE, settingsKey(bankId));
}

/** Merge fields into a bank's settings (null / undefined deletes a field). Returns the new settings. */
export async function updateBankSettings(bankId, patch) {
  const cur = await getBankSettings(bankId);
  const next = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v == null) delete next[k];
    else next[k] = v;
  }
  await setBankSettings(bankId, next);
  return next;
}

/** Drop this module's cached OtoSet of a bank (its descriptor fields already describe what changed). */
export function dropOtoCache(bank) {
  if (bank?.id) otoCache.delete(bank.id);
}

/** Older name of dropOtoCache (kept for callers outside this module). */
export function touchBank(bank) {
  dropOtoCache(bank);
}

/* ------------------------------------------------------------------ oto sets */

const otoCache = new Map(); // bankId -> { key, promise }

/** Freshness signature of the voicebanks merged into a bank ('' when none). */
export function mergeSignature(bank) {
  const list = bank?.utau?.merged;
  return Array.isArray(list) && list.length ? list.map((r) => `${r.id}:${r.version || ''}:${r.utau?.rev ?? ''}:${(r.utau?.otoFiles || []).length}`).join(',') : '';
}

function otoKey(bank) {
  const u = bank.utau || {};
  return [
    bank.version || '', u.rev ?? '', u.storeId || '', u.reloadRev || '', u.encoding || '', u.encodingExplicit ? 1 : 0, u.overridesRev || 0,
    u.useFilenameAsAlias ? 1 : 0, u.subbanksEdited ? JSON.stringify(u.subbanks || []) : '', (u.otoFiles || []).join('\u0001'),
    Array.isArray(u.missingWavs) ? u.missingWavs.length : 0, mergeSignature(bank),
  ].join('|');
}

/**
 * Load and parse every oto.ini of a bank (root first, then sub-folders), apply overrides.
 * @returns {Promise<OtoSet>} { entries, byAlias, aliases, prefixMap, subbanks, style, language, sets, errors, bankId }
 */
export function loadOto(bank) {
  if (!bank?.utau) return Promise.reject(new Error('Not an UTAU voicebank'));
  const key = otoKey(bank);
  const hit = otoCache.get(bank.id);
  if (hit && hit.key === key) return hit.promise;
  const promise = buildOto(bank).catch((err) => {
    if (otoCache.get(bank.id)?.promise === promise) otoCache.delete(bank.id);
    throw err;
  });
  otoCache.set(bank.id, { key, promise });
  return promise;
}

/** Like loadOto but without user overrides (uncached) — the Singers dialog edits on top of it. */
export function loadOtoRaw(bank) {
  if (!bank?.utau) return Promise.reject(new Error('Not an UTAU voicebank'));
  return buildOto(bank, { overrides: false, dictionaries: false });
}

const dictCache = new Map(); // bankId -> { key, promise }
const dictKey = (bank) => {
  const u = bank.utau || {};
  return [bank.version || '', u.rev ?? '', u.storeId || '', u.reloadRev || '', JSON.stringify(u.dictionaryFiles || {})].join('|');
};
/**
 * The bank's pronunciation dictionaries (bank.utau.dictionaryFiles, OpenUtau G2pDictionary yaml files the phonemizers
 * read before their own G2P: arpasing.yaml, en-xsampa.yaml): { [phonemizerId]: { symbols, vowels, entries,
 * replacements, file } }. Cached per bank; a dictionary that cannot be read is left out.
 */
export function loadBankDictionaries(bank) {
  const files = bank?.utau?.dictionaryFiles;
  if (!files || typeof files !== 'object' || !Object.keys(files).length) return Promise.resolve({ dictionaries: {}, errors: [] });
  const key = dictKey(bank);
  const hit = dictCache.get(bank.id);
  if (hit && hit.key === key) return hit.promise;
  const promise = (async () => {
    const dictionaries = {};
    const errors = [];
    for (const [id, file] of Object.entries(files)) {
      try {
        const text = new TextDecoder('utf-8').decode(await readBankFile(bank, file)); // OpenUtau reads these as UTF-8
        const d = await parseG2pDictionaryAsync(text);
        d.file = file;
        dictionaries[id] = d;
      } catch (err) {
        errors.push({ file, message: String(err?.message || err) });
      }
    }
    // a failed read is tried again next time (the file may have been unreachable for a moment)
    if (errors.length && dictCache.get(bank.id)?.promise === promise) dictCache.delete(bank.id);
    return { dictionaries, errors };
  })();
  dictCache.set(bank.id, { key, promise });
  return promise;
}

async function buildOto(bank, { overrides = true, dictionaries = overrides } = {}) {
  const u = bank.utau;
  const errors = [];
  const loaded = await Promise.all(
    (u.otoFiles || []).map(async (f) => {
      try {
        return { f, b: await readBankFile(bank, f) };
      } catch (err) {
        errors.push({ file: f, message: String(err?.message || err) });
        return { f, b: null };
      }
    }),
  );
  const entries = [];
  // WAVs the index found missing (utau.missingWavs): their entries stay listed (Singers) but are marked, so the
  // alias resolver never picks a sample that cannot be loaded
  const missing = Array.isArray(u.missingWavs) && u.missingWavs.length ? new Set(u.missingWavs) : null;
  for (const { f, b } of loaded) {
    if (!b) continue;
    const { text } = decodeText(b, { encoding: u.encoding, explicit: !!u.encodingExplicit, isOto: true });
    for (const e of parseOto(text, { dir: dirname(f) })) {
      if (missing && missing.has(e.file)) e.missing = true;
      entries.push(e);
    }
  }
  for (const w of u.unlistedWavs || []) {
    entries.push({ alias: stem(w), file: w, offset: 0, consonant: 0, cutoff: 0, preutter: 0, overlap: 0, set: dirname(w), auto: true });
  }
  // voicebanks merged into this one (Singers ⚙ "Merge with another voicebank"): their oto entries follow the
  // bank's own (the bank's aliases win), their files addressed as '::merge/<i>/<path>'
  if (Array.isArray(u.merged)) {
    for (let i = 0; i < u.merged.length; i++) {
      const ref = u.merged[i];
      const ru = ref?.utau;
      if (!ru || ref.id === bank.id) continue;
      const gone = Array.isArray(ru.missingWavs) && ru.missingWavs.length ? new Set(ru.missingWavs) : null;
      const pre = `${MERGE_DIR}/${i}`;
      for (const f of ru.otoFiles || []) {
        let b = null;
        try {
          b = await readBankFile(ref, f);
        } catch (err) {
          errors.push({ file: `${pre}/${f}`, message: String(err?.message || err) });
          continue;
        }
        const { text } = decodeText(b, { encoding: ru.encoding, explicit: !!ru.encodingExplicit, isOto: true });
        for (const e of parseOto(text, { dir: dirname(f) })) {
          entries.push({ ...e, file: `${pre}/${e.file}`, set: e.set ? `${pre}/${e.set}` : pre, merged: ref.id, ...(gone && gone.has(e.file) ? { missing: true } : {}) });
        }
      }
    }
  }
  if (u.useFilenameAsAlias) {
    const have = new Set(entries.map((e) => e.alias));
    const lowest = new Map();
    for (const e of entries) {
      const p = lowest.get(e.file);
      if (!p || e.offset < p.offset) lowest.set(e.file, e);
    }
    for (const [file, e] of lowest) {
      const a = stem(file);
      if (!have.has(a)) {
        have.add(a);
        entries.push({ ...e, alias: a, auto: true });
      }
    }
  }
  const ov = overrides ? await getOtoOverrides(bank) : null;
  if (ov && Object.keys(ov).length) {
    for (const e of entries) {
      const o = ov[`${e.file}|${e.alias}`];
      if (!o) continue;
      for (const k of OTO_FIELDS) if (Number.isFinite(o[k])) e[k] = o[k];
      e.edited = true;
    }
  }
  let prefixMap = null;
  // subbanks edited in the Singers dialog replace prefix.map (otherwise its affixes would still apply)
  if (u.prefixMapFile && !u.subbanksEdited) {
    try {
      prefixMap = parsePrefixMap(await readBankText(bank, u.prefixMapFile));
    } catch (err) {
      errors.push({ file: u.prefixMapFile, message: String(err?.message || err) });
    }
  }
  // presamp.ini: the syllable tables of CVVC banks (vowel / consonant of every syllable) for the presamp-style
  // phonemizers (Korean, Chinese CVVC)
  let presamp = null;
  if (u.presampFile) {
    try {
      presamp = parsePresamp(await readBankText(bank, u.presampFile));
    } catch (err) {
      errors.push({ file: u.presampFile, message: String(err?.message || err) });
    }
  }
  // pronunciation dictionaries (arpasing.yaml / en-xsampa.yaml) for the phonemizers; not enumerable (big, main thread only)
  const dicts = dictionaries && u.dictionaryFiles ? await loadBankDictionaries(bank) : null;
  if (dicts?.errors?.length) errors.push(...dicts.errors);
  const set = buildOtoSet(entries, { prefixMap, subbanks: u.subbanks, style: u.style || 'unknown', language: bank.defaultLanguage || null });
  set.bankId = bank.id;
  set.errors = errors;
  if (presamp) set.presamp = presamp;
  if (dicts && Object.keys(dicts.dictionaries).length) Object.defineProperty(set, 'dictionaries', { value: dicts.dictionaries, enumerable: false, configurable: true, writable: true });
  return set;
}

/* ------------------------------------------------------------------ WAV decoding (§6.6) */

/**
 * Decode a RIFF/WAVE file to mono Float32 at its native sample rate.
 * Supports PCM 8/16/24/32-bit, IEEE float 32/64, WAVE_FORMAT_EXTENSIBLE, any channel count (averaged).
 */
export function decodeWav(input) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (u8.length < 12 || (tag(0) !== 'RIFF' && tag(0) !== 'RF64') || tag(8) !== 'WAVE') throw new Error('Not a RIFF/WAVE file');
  let p = 12;
  let fmt = null;
  let dataOff = -1;
  let dataLen = 0;
  while (p + 8 <= u8.length) {
    const id = tag(p);
    let len = dv.getUint32(p + 4, true);
    const body = p + 8;
    if (id === 'fmt ' && body + 16 <= u8.length) {
      let format = dv.getUint16(body, true);
      if (format === 0xfffe && len >= 40 && body + 26 <= u8.length) format = dv.getUint16(body + 24, true);
      fmt = {
        format,
        channels: dv.getUint16(body + 2, true),
        sampleRate: dv.getUint32(body + 4, true),
        blockAlign: dv.getUint16(body + 12, true),
        bits: dv.getUint16(body + 14, true),
      };
    } else if (id === 'data') {
      if (len === 0 || len === 0xffffffff || body + len > u8.length) len = u8.length - body;
      dataOff = body;
      dataLen = len;
      if (fmt) break;
    }
    p = body + len + (len & 1);
  }
  if (!fmt || dataOff < 0) throw new Error('WAV file has no fmt or data chunk');
  const { format, channels, bits, sampleRate } = fmt;
  if (!channels || !sampleRate) throw new Error('Invalid WAV header');
  if (format !== 1 && format !== 3) throw new Error(`Unsupported WAV encoding (format ${format}); use PCM or float`);
  const bps = bits >> 3;
  const blockAlign = fmt.blockAlign || bps * channels;
  const frames = Math.floor(dataLen / blockAlign);
  const out = new Float32Array(frames);
  const inv = 1 / channels;
  if (format === 1 && bits === 16 && channels === 1) {
    for (let i = 0, o = dataOff; i < frames; i++, o += 2) out[i] = dv.getInt16(o, true) / 32768;
  } else {
    for (let i = 0; i < frames; i++) {
      let acc = 0;
      const base = dataOff + i * blockAlign;
      for (let ch = 0; ch < channels; ch++) {
        const o = base + ch * bps;
        if (format === 3) acc += bits === 64 ? dv.getFloat64(o, true) : dv.getFloat32(o, true);
        else if (bits === 8) acc += (u8[o] - 128) / 128;
        else if (bits === 16) acc += dv.getInt16(o, true) / 32768;
        else if (bits === 24) acc += (u8[o] | (u8[o + 1] << 8) | (dv.getInt8(o + 2) << 16)) / 8388608;
        else if (bits === 32) acc += dv.getInt32(o, true) / 2147483648;
      }
      out[i] = acc * inv;
    }
  }
  return { sampleRate, data: out, channels, bits, durationMs: (frames / sampleRate) * 1000 };
}

/** Format + length of a WAV from its header bytes (the data chunk does not have to be complete). */
export function parseWavHeader(input) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (u8.length < 12 || (tag(0) !== 'RIFF' && tag(0) !== 'RF64') || tag(8) !== 'WAVE') throw new Error('Not a RIFF/WAVE file');
  let p = 12;
  let fmt = null;
  while (p + 8 <= u8.length) {
    const id = tag(p);
    const len = dv.getUint32(p + 4, true);
    const body = p + 8;
    if (id === 'fmt ' && body + 16 <= u8.length) {
      fmt = { format: dv.getUint16(body, true), channels: dv.getUint16(body + 2, true), sampleRate: dv.getUint32(body + 4, true), blockAlign: dv.getUint16(body + 12, true), bits: dv.getUint16(body + 14, true) };
    } else if (id === 'data' && fmt) {
      const block = fmt.blockAlign || ((fmt.bits >> 3) * fmt.channels) || 1;
      const frames = Math.floor((len === 0xffffffff ? 0 : len) / block);
      return { ...fmt, frames, durationMs: fmt.sampleRate ? (frames / fmt.sampleRate) * 1000 : NaN };
    }
    p = body + len + (len & 1);
  }
  throw new Error('WAV file has no fmt or data chunk in its header');
}

/** WAV header info of a bank file (http banks only fetch the first 64 KB when the server allows ranges). */
export async function readWavInfo(bank, relPath) {
  const u = bank?.utau;
  if (u && u.storage !== 'idb' && u.baseUrl && typeof fetch === 'function') {
    const rel = normalizeRelPath(relPath);
    const res = await fetch(bankFileUrl(bank, u.pathMap?.[rel] || rel), { headers: { Range: 'bytes=0-65535' } });
    if (res.ok) {
      try {
        return parseWavHeader(new Uint8Array(await res.arrayBuffer()));
      } catch {
        /* odd header: read the whole file below */
      }
    }
  }
  return parseWavHeader(await readBankFile(bank, relPath));
}

/* ------------------------------------------------------------------ sample cache (LRU) */

let sampleBudget = 192 * 1024 * 1024;
let sampleTotal = 0;
const samples = new Map(); // key -> { bytes, promise, bankId }

/** Set the decoded-sample cache budget in bytes (default 192 MB). */
export function setSampleCacheBudget(bytes) {
  sampleBudget = Math.max(8 * 1024 * 1024, bytes | 0);
  evictSamples();
}

function evictSamples() {
  for (const [k, e] of samples) {
    if (sampleTotal <= sampleBudget || samples.size <= 1) break;
    if (!e.bytes) continue;
    samples.delete(k);
    sampleTotal -= e.bytes;
  }
}

/** Load + decode a WAV of a bank (mono Float32 at native rate). LRU-cached and de-duplicated. */
export function loadSample(bank, file) {
  const rel = normalizeRelPath(file);
  const key = `${bank.id}/${rel}|${bank.utau?.rev ?? ''}|${bank.utau?.storeId || ''}|${bank.utau?.reloadRev || ''}`;
  const hit = samples.get(key);
  if (hit) {
    samples.delete(key);
    samples.set(key, hit);
    return hit.promise;
  }
  const entry = { bytes: 0, promise: null, bankId: bank.id };
  entry.promise = readBankFile(bank, rel).then(
    (bytes) => {
      const s = decodeWav(bytes);
      if (samples.get(key) === entry) {
        entry.bytes = s.data.byteLength;
        sampleTotal += entry.bytes;
        evictSamples();
      }
      return s;
    },
    (err) => {
      if (samples.get(key) === entry) samples.delete(key);
      throw err;
    },
  );
  samples.set(key, entry);
  return entry.promise;
}

/** Drop cached otos/samples (and object URLs) of one bank, or of every bank. */
export function clearCache(bankId, { keepAssets = false } = {}) {
  const match = (id) => bankId == null || id === bankId;
  for (const id of [...otoCache.keys()]) if (match(id)) otoCache.delete(id);
  for (const id of [...dictCache.keys()]) if (match(id)) dictCache.delete(id);
  for (const [k, e] of [...samples]) {
    if (match(e.bankId)) {
      samples.delete(k);
      sampleTotal -= e.bytes;
    }
  }
  if (!keepAssets) {
    for (const [k, url] of [...objectUrls]) {
      if (bankId == null || k.startsWith(`${bankId}/`)) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
        objectUrls.delete(k);
      }
    }
  }
}

/** Cache statistics (for diagnostics UI). */
export function cacheStats() {
  return { otoSets: otoCache.size, samples: samples.size, sampleBytes: sampleTotal, sampleBudget };
}
