// (1.1.10) websing: voicebank PACKS in the browser (new; built on Cantora's importer / zip reader / DiffSinger indexer).
//
// A pack is a .zip of one voicebank folder exactly as on disk (the folder itself at the top, or its files at the top),
// plus, for DiffSinger, the OpenUtau packages it needs under `__deps__/<package name>/…` (OpenUtau's Dependencies
// layout, e.g. the vocoder `__deps__/pc_nsf_hifigan_44.1k_hop512_128bin_2025.02/vocoder.yaml + .onnx`).
// Kept in IndexedDB ('map-websing' database, store 'voicebanks') by the pack's content id `cid`:
//   files          `ws-<cid>/<path in the pack>` (synth/packfs.js; UTAU: Cantora's importer writes the bank's own
//                  files there, as an imported bank with storeId `ws-<cid>`; DiffSinger: every file of the pack, large
//                  stored entries as Blob slices, so a 400 MB pack is never copied into memory at once)
//   one record     `__websing_pack__/<cid>` = { cid, id, name, type, langs, size, files, bank (the descriptor Cantora's
//                  engines read), addedAt, … } — the descriptor of an UTAU bank names every file, so it is read only
//                  when the pack sings
//   the list       `__websing_packs__` = { [cid]: the record without its bank } — small: hasPack reads only it (and
//                  index.js reads it itself, without loading the engine). Written LAST, after every file and the
//                  record: a pack half written (the page closed, storage full) is never "there", and what it left is
//                  cleared at its next addPack.
// Packs as the desktop app makes them (bankpack.js): the bank's files at the zip's top, its packages under __deps__/,
// entries STORED (each big file goes into IndexedDB as a slice of the pack's Blob: a 600 MB pack is never read into
// memory whole). A pack the account found already stored comes as an EMPTY Blob with `.stored === true` and `.cid`:
// the cid is looked up first and that Blob is never read.
//
//   addPack(blob, { id, cid, onProgress }) -> { id, cid, name, type: 'utau'|'diffsinger', langs, defaultLanguage,
//                                              size, files, warnings, vocoder?, deps?, already? }
//   hasPack(cid) / dropPack(cid) / listPacks() / packBank(cid) -> the runtime VoiceBank (kind 'utau'|'diffsinger')
//   contentIdOf(blob) -> the account's content id (cloudsync.js: base64url SHA-256 of the 4 MiB pieces' SHA-256s)
import { openZip, readZipEntry } from './synth/utau/zip.js';
import { importSource, deleteBankKeys } from './synth/utau/importer.js';
import { clearCache as clearUtauCache } from './synth/utau/bankfs.js';
import { describeDsPack, depsPrefixOf } from './synth/diffsinger/dsindex.js';
import { dsUrl, encodePath } from './synth/diffsinger/dsfs.js';
import { bankSuggestedExpressions } from './synth/diffsinger/expressions.js';
import { PACK_STORE, packStore, packPrefix, packStoreId, packUrl } from './synth/packfs.js';

export const LIST_KEY = '__websing_packs__';
/** The record of one pack (with its bank descriptor). */
export const recordKey = (cid) => `__websing_pack__/${cid}`;
/** Stored zip entries at least this big go into IndexedDB as Blob slices (no copy in memory). */
const BLOB_MIN = 1024 * 1024;
const PIECE = 4 * 1024 * 1024;

/** The bank id a pack's voicebank gets in the engine ('ws:<cid>'). */
export const bankIdOf = (cid) => `ws:${cid}`;

let listChain = Promise.resolve();
/** Read-modify-write of the pack list, one at a time. */
function updateList(fn) {
  const run = listChain.then(async () => {
    const kv = packStore();
    const cur = (await kv.get(PACK_STORE, LIST_KEY)) || {};
    const next = (await fn({ ...cur })) || cur;
    await kv.set(PACK_STORE, LIST_KEY, next);
    return next;
  });
  listChain = run.catch(() => {});
  return run;
}

/** The stored packs: { [cid]: summary } (no bank descriptors: small). */
export async function listPacks() {
  try {
    const v = await packStore().get(PACK_STORE, LIST_KEY);
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** cids known to be stored, from this page's own reads and writes (hasPack answers these without IndexedDB). */
const known = new Set();

export async function hasPack(cid) {
  if (!cid) return false;
  if (known.has(cid)) return true;
  const there = !!(await listPacks())[cid];
  if (there) known.add(cid);
  return there;
}

/* ------------------------------------------------------------------ content id */

function b64url(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** cloudsync.js's content id of a Blob: base64url(SHA-256 of the SHA-256s of its 4 MiB pieces, one after another). */
export async function contentIdOf(blob) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('This browser cannot work out a content id (no Web Crypto).');
  const n = Math.ceil(blob.size / PIECE); // (no pieces for an empty file: the SHA-256 of nothing, as cloudsync.js)
  const all = new Uint8Array(n * 32);
  for (let i = 0; i < n; i++) {
    const piece = await blob.slice(i * PIECE, Math.min(blob.size, (i + 1) * PIECE)).arrayBuffer();
    all.set(new Uint8Array(await subtle.digest('SHA-256', piece)), i * 32);
  }
  return b64url(new Uint8Array(await subtle.digest('SHA-256', all)));
}

/* ------------------------------------------------------------------ the pack's kind */

const isDsConfig = (p) => /(^|\/)dsconfig\.ya?ml$/i.test(p);
const MODEL_DIRS = /(^|\/)(dsdur|dspitch|dsvariance|dsvocoder)\/dsconfig\.ya?ml$/i;

/** 'diffsinger' | 'utau' | 'enunu' | null from the pack's file names (and character.yaml's singer_type when read). */
export function packKind(names, singerType = '') {
  const deps = depsPrefixOf(names);
  const own = names.filter((n) => !n.startsWith(deps));
  const t = String(singerType || '').trim().toLowerCase();
  if (t === 'diffsinger') return 'diffsinger';
  if (t === 'enunu') return 'enunu';
  if (own.some((n) => isDsConfig(n) && !MODEL_DIRS.test(n))) return 'diffsinger';
  if (own.some((n) => /(^|\/)enuconfig\.ya?ml$/i.test(n))) return 'enunu';
  if (own.some((n) => /(^|\/)(character\.txt|oto\.ini)$/i.test(n))) return 'utau';
  return null;
}

function singerTypeOf(text) {
  const m = /^\s*singer_type\s*:\s*['"]?([A-Za-z]+)/m.exec(String(text || ''));
  return m ? m[1] : '';
}

/** The local header's data offset of a zip entry (for Blob slices of stored entries). */
async function entryDataStart(blob, ent) {
  const h8 = new Uint8Array(await blob.slice(ent.lho, ent.lho + 30).arrayBuffer());
  const h = new DataView(h8.buffer);
  if (h8.length < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error(`Bad local header for "${ent.name}"`);
  return ent.lho + 30 + h.getUint16(26, true) + h.getUint16(28, true);
}

/* ------------------------------------------------------------------ DiffSinger banks */

const ABS_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * The runtime bank of a DiffSinger pack descriptor (as Cantora's diffsinger/install.js resolveDsBank does for banks on
 * a web server): kind 'diffsinger', absolute pack URLs for the bank folder, every model, the vocoder, embeddings and
 * dictionaries.
 */
export function resolveDsPackBank(desc, cid) {
  const bank = JSON.parse(JSON.stringify(desc));
  const ds = bank.ds;
  bank.kind = 'diffsinger';
  ds.baseUrl = packUrl(cid, ds.folder || '');
  const tags = Array.isArray(bank.tags) ? bank.tags.slice() : [];
  for (const t of ['DiffSinger', 'AI']) if (!tags.includes(t)) tags.unshift(t);
  bank.tags = tags;
  if (!Array.isArray(bank.languages) || !bank.languages.length) bank.languages = [bank.defaultLanguage || 'ja'];
  if (!bank.defaultLanguage) bank.defaultLanguage = bank.languages[0];
  if (!Array.isArray(bank.modes)) bank.modes = [];
  const inPack = (rel) => (rel && !ABS_RE.test(String(rel)) ? `${packUrl(cid)}${String(rel).replace(/^\/+/, '')}` : rel || null);
  bank.avatar = inPack(bank.avatar);
  bank.portrait = inPack(bank.portrait);
  const blockUrls = (blk) => {
    if (!blk) return;
    const dir = blk.dir || '';
    const u = {};
    for (const k of ['onnx', 'linguistic', 'phonemes', 'languages']) if (blk[k]) u[k] = dsUrl(ds, blk[k], dir);
    blk.urls = u;
  };
  blockUrls(ds.acoustic);
  blockUrls(ds.dur);
  blockUrls(ds.pitch);
  blockUrls(ds.variance);
  if (ds.vocoder) {
    const v = ds.vocoder;
    v.baseUrl = v.bundled ? packUrl(cid, `${ds.folder ? `${ds.folder}/` : ''}dsvocoder`) : packUrl(cid, v.folder || '');
    v.url = new URL(encodePath(v.onnx || 'model.onnx'), v.baseUrl).href;
  }
  for (const s of ds.speakers || []) {
    s.embedUrls = {};
    for (const [k, rel] of Object.entries(s.embeds || {})) if (rel) s.embedUrls[k] = dsUrl(ds, rel);
  }
  ds.dictionaryUrls = {};
  for (const [k, rel] of Object.entries(ds.dictionaries || {})) ds.dictionaryUrls[k] = dsUrl(ds, rel);
  if (!Array.isArray(bank.suggestedExpressions)) bank.suggestedExpressions = bankSuggestedExpressions(bank);
  return bank;
}

/* ------------------------------------------------------------------ add / drop */

const inflight = new Map();

/**
 * Install a pack (Blob / File / ArrayBuffer / Uint8Array) under its content id. A pack already stored is not stored
 * again (already: true). opts: { id (the singer id as in the .ustx, kept as the pack's `id`), cid (else worked out from
 * the bytes), onProgress(fraction) }.
 */
export function addPack(pack, opts = {}) {
  const blob = pack instanceof Blob ? pack : new Blob([pack]);
  // (the account's empty "already stored" Blob carries its cid)
  const given = opts.cid || (pack && typeof pack.cid === 'string' && pack.cid) || null;
  const key = given;
  if (key && inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const cid = given || (await contentIdOf(blob));
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(cid)) throw new Error(`Not a usable content id: "${cid}"`);
    const have = (await listPacks())[cid];
    if (have) {
      known.add(cid);
      return { ...summary(have), already: true, warnings: [] };
    }
    if (pack && pack.stored === true) {
      const e = new Error('This voice is not in the browser any more (its stored copy was cleared): get it again from the account.');
      e.code = 'NOT_STORED';
      e.cid = cid;
      throw e;
    }
    return installPack(blob, cid, opts);
  })();
  if (key) {
    inflight.set(key, p);
    p.then(() => inflight.delete(key), () => inflight.delete(key));
  }
  return p;
}

function summary(rec) {
  const out = { id: rec.id, cid: rec.cid, name: rec.name, type: rec.type, langs: rec.langs || [], defaultLanguage: rec.defaultLanguage || null, size: rec.size || 0, files: rec.files || 0 };
  if (rec.vocoder) out.vocoder = rec.vocoder;
  if (rec.deps?.length) out.deps = rec.deps;
  return out;
}

async function installPack(blob, cid, opts) {
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
  const kv = packStore();
  const zip = await openZip(blob);
  const names = zip.entries.map((e) => e.name);
  const depsAt = depsPrefixOf(names); // '__deps__/' (or '<bank folder>/__deps__/')
  let singerType = '';
  const chYaml = zip.entries.find((e) => /(^|\/)character\.ya?ml$/i.test(e.name) && !e.name.startsWith(depsAt) && e.name.split('/').length <= 2);
  if (chYaml && chYaml.supported) {
    try {
      singerType = singerTypeOf(new TextDecoder('utf-8').decode(await zip.read(chYaml)));
    } catch {
      /* not readable: decided from the file names */
    }
  }
  const kind = packKind(names, singerType);
  if (kind === 'enunu') throw new Error('ENUNU voicebanks cannot sing on the website (they need the ENUNU server on a PC).');
  if (!kind) throw new Error('The voicebank pack holds no UTAU (character.txt / oto.ini) or DiffSinger (dsconfig.yaml) voicebank.');
  // leftovers of an earlier attempt that never finished
  await deleteBankKeys(packStoreId(cid)).catch(() => {});
  const deps = [...new Set(names.filter((n) => n.startsWith(depsAt)).map((n) => n.slice(depsAt.length).split('/')[0]).filter(Boolean))].sort();
  let rec;
  const warnings = [];
  try {
    if (kind === 'utau') {
      const res = await importSource({
        name: opts.id || 'voicebank.zip',
        kind: 'zip',
        entries: zip.entries.filter((e) => !e.name.startsWith(depsAt)).map((e) => ({ name: e.name, size: e.size, supported: e.supported, read: () => zip.read(e) })),
      }, {
        id: bankIdOf(cid), storeId: packStoreId(cid), register: false,
        onProgress: (p) => onProgress(Math.min(0.99, Number(p?.fraction) || 0)),
      });
      const bank = res.banks[0];
      if (!bank) throw new Error(res.warnings[0] || 'No voicebank found in the pack.');
      warnings.push(...res.warnings);
      bank.kind = 'utau';
      rec = {
        cid, id: opts.id || bank.name, type: 'utau', name: bank.name, langs: bank.languages || [], defaultLanguage: bank.defaultLanguage || null,
        size: blob.size, files: (bank.utau?.files || []).length, bank,
      };
    } else {
      // every file of the pack, as it is (the bank's own and its packages), then the description from those files
      const total = zip.entries.reduce((s, e) => s + (e.size || 0), 0) || 1;
      let done = 0;
      let k = 0;
      for (const e of zip.entries) {
        if (!e.supported) {
          warnings.push(`${e.name} uses unsupported ZIP compression or encryption and was skipped.`);
          continue;
        }
        let value;
        if (e.method === 0 && e.size >= BLOB_MIN) {
          const start = await entryDataStart(blob, e);
          value = blob.slice(start, start + e.size);
        } else {
          const bytes = await readZipEntry(blob, e);
          value = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
        }
        await kv.set(PACK_STORE, `${packPrefix(cid)}${e.name}`, value);
        done += e.size || 0;
        if (++k % 4 === 0 || done === total) onProgress(Math.min(0.95, (0.95 * done) / total));
      }
      const byName = new Map(zip.entries.map((e) => [e.name, e]));
      const read = async (rel) => {
        const e = byName.get(rel);
        return e ? zip.read(e) : null;
      };
      const desc = await describeDsPack({ files: names, read, id: bankIdOf(cid) });
      warnings.push(...(desc.ds.warnings || []));
      const bank = resolveDsPackBank(desc, cid);
      rec = {
        cid, id: opts.id || bank.name, type: 'diffsinger', name: bank.name, langs: bank.languages || [], defaultLanguage: bank.defaultLanguage || null,
        size: blob.size, files: names.length, bank, vocoder: bank.ds.vocoder?.name || null, deps,
      };
      if (!bank.ds.vocoder) warnings.push(`No vocoder for "${bank.name}": the pack has no dsvocoder/ and no __deps__/<vocoder>/vocoder.yaml (it names "${bank.ds.config?.vocoder || '—'}").`);
    }
  } catch (err) {
    await deleteBankKeys(packStoreId(cid)).catch(() => {});
    if (err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '')) {
      throw new Error('Not enough browser storage for this voice. Free some space (other sites\' data, or voices not used any more) and try again.');
    }
    throw err;
  }
  rec.addedAt = Date.now();
  rec.deps = rec.deps || deps;
  try {
    await kv.set(PACK_STORE, recordKey(cid), rec);
    const { bank, ...brief } = rec;
    await updateList((list) => {
      list[cid] = brief;
      return list;
    });
  } catch (err) {
    await deleteBankKeys(packStoreId(cid)).catch(() => {});
    await Promise.resolve(kv.del(PACK_STORE, recordKey(cid))).catch(() => {});
    if (err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '')) {
      throw new Error('Not enough browser storage for this voice. Free some space (other sites\' data, or voices not used any more) and try again.');
    }
    throw err;
  }
  known.add(cid);
  if (globalThis.navigator?.storage?.persist) globalThis.navigator.storage.persist().catch(() => {});
  onProgress(1);
  return { ...summary(rec), warnings };
}

/** The runtime VoiceBank of a stored pack (null when it is not stored). */
export async function packBank(cid) {
  if (!(await listPacks())[cid]) return null;
  let rec = null;
  try {
    rec = await packStore().get(PACK_STORE, recordKey(cid));
  } catch {
    rec = null;
  }
  if (!rec?.bank) return null;
  const bank = JSON.parse(JSON.stringify(rec.bank));
  bank.kind = rec.type === 'diffsinger' ? 'diffsinger' : 'utau';
  return bank;
}

/** Remove a stored pack (its files and its list entry). Resolves true when it was there. */
export async function dropPack(cid) {
  let had = false;
  known.delete(cid);
  await updateList((list) => {
    had = !!list[cid];
    delete list[cid];
    return list;
  });
  await Promise.resolve(packStore().del(PACK_STORE, recordKey(cid))).catch(() => {});
  await deleteBankKeys(packStoreId(cid)).catch(() => {});
  clearUtauCache(bankIdOf(cid));
  return had;
}
