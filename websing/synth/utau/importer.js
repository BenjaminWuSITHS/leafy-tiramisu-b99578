// (1.1.10) websing: copied from Cantora src/synth/utau/importer.js (adapted: importSource opts.id / opts.storeId /
// opts.register for voicebank packs kept by content id, see websing/bankstore.js)
// Voicebank import: .zip/.uar archives or folders → IndexedDB ('voicebanks' store) + bank descriptors.
// DOM-free (UI wrappers live in install.js) so the whole pipeline is testable in Node with an in-memory store.
//
// Only safe file types are stored (.wav .ini .txt .yaml .yml .map .png .jpg .jpeg .bmp .gif .frq .json);
// executables (.exe .dll .bat …) and everything else are never stored, let alone run.
import { openZip, sanitizeZipPath, isJunkPath } from './zip.js';
import {
  describeBank, findBankRoots, filesUnderRoot, parseInstallTxt, decodeText, extname, basename, stem, bankColor, fallbackAvatar,
  normalizeEncoding, detectEncoding, sampleBytes, parseCharacterTxt, parseReadme,
} from './oto.js';
import {
  STORE, BANKS_KEY, fileKey, overridesKey, settingsKey, clearCache, bankStore, readBankFile, readBankText, dropOtoCache, updateBankSettings,
  storeIdOf,
} from './bankfs.js';
import { idb } from '../../core/storage.js';

export const SAFE_EXTENSIONS = new Set(['.wav', '.ini', '.txt', '.yaml', '.yml', '.map', '.png', '.jpg', '.jpeg', '.bmp', '.gif', '.frq', '.json']);
export const ARCHIVE_EXTENSIONS = new Set(['.zip', '.uar']);
export const UNSUPPORTED_ARCHIVES = new Set(['.rar', '.7z', '.lzh', '.tar', '.gz', '.xz', '.bz2']);

/** True when a path may be stored (safe type, not archive junk). */
export const isSafeFile = (p) => SAFE_EXTENSIONS.has(extname(p)) && !isJunkPath(p);

/** True for files the voicebank installer should handle (.zip / .uar). */
export const isVoicebankArchive = (name) => ARCHIVE_EXTENSIONS.has(extname(String(name || '')));

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = (Math.random() * 256) | 0;
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const toArrayBuffer = (u8) => (u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8.buffer : u8.slice().buffer);

/* ------------------------------------------------------------------ sources */

/**
 * A source is { name, kind: 'zip'|'folder', entries: [{ name, size, read() -> Promise<Uint8Array> }], nameEncoding? }.
 */
export async function zipSource(file, { nameEncoding = null } = {}) {
  const zip = await openZip(file, { nameEncoding });
  return {
    name: file.name || 'archive.zip',
    kind: 'zip',
    nameEncoding: zip.nameEncoding,
    skipped: zip.skipped,
    entries: zip.entries.map((e) => ({ name: e.name, size: e.size, supported: e.supported, read: () => zip.read(e) })),
  };
}

/** Source from File objects of a folder pick (webkitRelativePath) or [{ path, file }] pairs. */
export function filesSource(files, name = 'folder') {
  const entries = [];
  for (const it of files) {
    const file = it.file || it;
    const p = sanitizeZipPath(it.path || file.webkitRelativePath || file.relativePath || file.name);
    if (!p || isJunkPath(p)) continue;
    entries.push({ name: p, size: file.size, supported: true, read: async () => new Uint8Array(await file.arrayBuffer()) });
  }
  const tops = new Set(entries.map((e) => e.name.split('/')[0]));
  return { name: tops.size === 1 && entries.some((e) => e.name.includes('/')) ? [...tops][0] : name, kind: 'folder', entries };
}

/** Walk a dropped FileSystemDirectoryEntry (DataTransferItem.webkitGetAsEntry()) into [{ path, file }]. */
export async function filesFromEntry(entry, { limit = 100000 } = {}) {
  const out = [];
  const fileOf = (e) => new Promise((res, rej) => e.file(res, rej));
  const readAll = async (dir) => {
    const reader = dir.createReader();
    const all = [];
    for (;;) {
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      all.push(...batch);
    }
    return all;
  };
  const walk = async (e) => {
    if (out.length >= limit) return;
    if (e.isFile) {
      const path = String(e.fullPath || e.name).replace(/^\/+/, '');
      if (isSafeFile(path)) out.push({ path, file: await fileOf(e) });
    } else if (e.isDirectory) {
      for (const c of await readAll(e)) await walk(c);
    }
  };
  await walk(entry);
  return out;
}

/* ------------------------------------------------------------------ bank list */

/** Stored descriptors of imported banks (idb '__banks'). */
export async function loadUserBankList() {
  try {
    const v = await bankStore().get(STORE, BANKS_KEY);
    return Array.isArray(v) ? v.filter((b) => b && typeof b.id === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveUserBankList(list) {
  await bankStore().set(STORE, BANKS_KEY, list.map(storableDescriptor));
}

/** Strip runtime-only fields (object URLs) before storing a descriptor. */
export function storableDescriptor(bank) {
  const b = JSON.parse(JSON.stringify(bank));
  if (typeof b.avatar === 'string' && b.avatar.startsWith('blob:')) b.avatar = fallbackAvatar(b.name, b.color, b.id);
  if (typeof b.portrait === 'string' && b.portrait.startsWith('blob:')) b.portrait = null;
  if (b.utau) delete b.utau.overridesRev;
  return b;
}

/** Merge fields into a stored descriptor (e.g. encoding override). Returns the updated stored descriptor. */
export async function updateUserBank(bankId, patch) {
  const list = await loadUserBankList();
  const i = list.findIndex((b) => b.id === bankId);
  if (i < 0) return null;
  const cur = list[i];
  list[i] = { ...cur, ...patch, utau: { ...cur.utau, ...(patch.utau || {}) } };
  await saveUserBankList(list);
  return list[i];
}

/**
 * Delete every key below `${prefixId}/` except `keep`. On IndexedDB this is one key-range delete per gap between
 * the kept keys (a bank holds thousands of WAVs; one transaction per key took tens of seconds); other backends
 * (tests, custom hosts) delete concurrently in batches.
 */
export async function deleteBankKeys(prefixId, { keepUserData = false, keep = null, onProgress = null } = {}) {
  const store = bankStore();
  const prefix = `${prefixId}/`;
  const keepKeys = new Set(keep || (keepUserData ? [overridesKey(prefixId), settingsKey(prefixId)] : []));
  if (store === idb && typeof IDBKeyRange !== 'undefined') {
    const end = `${prefix}\uffff`;
    const kept = [...keepKeys].filter((k) => k.startsWith(prefix) && k < end).sort();
    let lo = prefix;
    let loOpen = false;
    for (const k of [...kept, null]) {
      const hi = k ?? end;
      if (lo < hi || (lo === hi && !loOpen && k == null)) await store.del(STORE, IDBKeyRange.bound(lo, hi, loOpen, k != null));
      lo = hi;
      loOpen = true;
    }
    onProgress?.(1);
    return;
  }
  let keys = [];
  try {
    keys = await store.keys(STORE);
  } catch {
    return;
  }
  const doomed = keys.filter((k) => typeof k === 'string' && k.startsWith(prefix) && !keepKeys.has(k));
  for (let i = 0; i < doomed.length; i += 64) {
    await Promise.all(doomed.slice(i, i + 64).map((k) => store.del(STORE, k)));
    onProgress?.(Math.min(1, (i + 64) / doomed.length));
  }
}

/** Delete an imported bank: files (under its id and its storage prefix), overrides, settings, '__banks' entry. */
export async function removeUserBank(bankId, { onProgress = null } = {}) {
  if (!String(bankId).startsWith('user:')) throw new Error('Only imported voicebanks can be removed');
  const all = await loadUserBankList();
  const desc = all.find((b) => b.id === bankId);
  const sid = desc ? storeIdOf(desc) : bankId;
  const list = all.filter((b) => b.id !== bankId);
  await saveUserBankList(list);
  if (sid !== bankId) await deleteBankKeys(sid, { onProgress });
  await deleteBankKeys(bankId, { onProgress });
  clearCache(bankId);
}

/**
 * Change (or reset with null) the text encoding of a bank: updates the live descriptor in place
 * (encoding, name/author/readme re-decoded), invalidates oto caches and persists the choice
 * (imported banks: '__banks'; preinstalled banks: `${id}/__bank_settings.json`).
 */
export async function applyBankEncoding(bank, encoding, { persist = true } = {}) {
  const u = bank?.utau;
  if (!u) return bank;
  const enc = normalizeEncoding(encoding);
  const yamlEnc = normalizeEncoding(u.characterYaml?.text_file_encoding);
  if (enc) {
    u.encoding = enc;
    u.encodingExplicit = true;
  } else if (yamlEnc) {
    u.encoding = yamlEnc;
    u.encodingExplicit = true;
  } else {
    const samples = [];
    for (const f of [u.characterFile, ...(u.otoFiles || []).slice(0, 6)]) {
      if (!f) continue;
      try {
        samples.push(sampleBytes(await readBankFile(bank, f)));
      } catch {
        /* missing file */
      }
    }
    u.encoding = detectEncoding(samples);
    u.encodingExplicit = false;
  }
  const cfg = u.characterYaml || {};
  if (u.characterFile) {
    try {
      const info = parseCharacterTxt(await readBankText(bank, u.characterFile));
      bank.name = (cfg.name && String(cfg.name)) || info.name || bank.name;
      bank.author = (cfg.author && String(cfg.author)) || info.author || bank.author;
      bank.web = (cfg.web && String(cfg.web)) || info.web || bank.web;
      bank.voice = (cfg.voice && String(cfg.voice)) || info.voice || bank.voice;
    } catch {
      /* keep old values */
    }
  }
  if (u.readmeFile) {
    try {
      bank.readme = parseReadme(await readBankText(bank, u.readmeFile), 4096);
    } catch {
      /* keep */
    }
  }
  // the encoding is part of the descriptor (oto cache keys, bank signature): only the cached OtoSet goes
  dropOtoCache(bank);
  if (persist) {
    if (u.storage === 'idb') {
      await updateUserBank(bank.id, {
        name: bank.name, author: bank.author, web: bank.web, voice: bank.voice, readme: bank.readme,
        utau: { encoding: u.encoding, encodingExplicit: u.encodingExplicit, userEncoding: enc || undefined },
      });
    } else {
      // merge: the settings also hold subbanks / default phonemizer edits
      await updateBankSettings(bank.id, { encoding: enc || null });
    }
  }
  u.userEncoding = enc || undefined;
  return bank;
}

/* ------------------------------------------------------------------ import */

function retarget(desc, id) {
  const fallback = typeof desc.avatar === 'string' && desc.avatar.startsWith('<svg');
  desc.id = id;
  desc.color = bankColor(id);
  if (fallback) desc.avatar = fallbackAvatar(desc.name, desc.color, id);
  return desc;
}

/**
 * Import every bank found in a source.
 * @param {object} source  see zipSource / filesSource
 * @param {object} [opts]
 * @param {(p: { phase: 'scan'|'write'|'done', bank?: string, done: number, total: number, fraction: number }) => void} [opts.onProgress]
 * @param {(desc, existing) => Promise<'replace'|'copy'|'skip'>|string} [opts.onDuplicate]  same-name bank already installed
 * @param {string} [opts.encoding]  text encoding override
 * @param {string} [opts.id]  (1.1.10) the bank's id (one bank: the first root found); no same-name check
 * @param {string} [opts.storeId]  (1.1.10) storage prefix of its files (default: the id)
 * @param {boolean} [opts.register]  (1.1.10) false: not added to the '__banks' list of imported banks
 * @returns {Promise<{ banks: object[], warnings: string[], skipped: number }>}
 */
export async function importSource(source, opts = {}) {
  const onProgress = opts.onProgress || (() => {});
  const warnings = [];
  const store = bankStore();
  const all = source.entries;
  const usable = all.filter((e) => isSafeFile(e.name));
  const rejected = all.length - usable.length;
  if (rejected) warnings.push(`${rejected} file(s) of unsupported type were not installed (only audio, text, oto/config and image files are kept).`);
  const unsupported = usable.filter((e) => e.supported === false);
  if (unsupported.length) warnings.push(`${unsupported.length} file(s) use unsupported ZIP compression or encryption and were skipped.`);
  const entries = usable.filter((e) => e.supported !== false);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const names = entries.map((e) => e.name);
  onProgress({ phase: 'scan', done: 0, total: 1, fraction: 0 });

  // install.txt (UTAU installer format) at the archive root
  let install = null;
  const inst = entries.find((e) => e.name.toLowerCase() === 'install.txt');
  if (inst) {
    try {
      install = parseInstallTxt(decodeText(await inst.read()).text);
    } catch {
      install = null;
    }
  }
  if (install?.type && install.type.toLowerCase() !== 'voiceset') throw new Error(`"${source.name}" is not a voicebank (install.txt type=${install.type}).`);
  let roots = findBankRoots(names, { contentsdir: install?.contentsdir });
  if (!roots.length) throw new Error(`No voicebank found in "${source.name}" (it has no character.txt or oto.ini).`);
  // (1.1.10) a pack is one bank: the outermost root (the shortest path) is it
  if (opts.id) roots = [roots.slice().sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1))[0]];

  const existingList = await loadUserBankList();
  const results = [];
  let skipped = 0;
  let bytesTotal = 0;
  const plans = [];
  for (const root of roots) {
    const files = filesUnderRoot(names, root, roots).filter((f) => !(root === '' && f.toLowerCase() === 'install.txt'));
    const cache = new Map();
    const fullName = (rel) => (root ? `${root}/${rel}` : rel);
    const read = async (rel) => {
      if (cache.has(rel)) return cache.get(rel);
      const e = byName.get(fullName(rel));
      if (!e) return null;
      const b = await e.read();
      if (b.length < 4 * 1024 * 1024) cache.set(rel, b);
      return b;
    };
    const fallbackName = (roots.length === 1 && install?.folder) || basename(root) || stem(source.name) || 'Imported voicebank';
    const tmpId = opts.id || `user:${uuid()}`; // (1.1.10) opts.id
    let desc;
    try {
      desc = await describeBank({ id: tmpId, files, read, storage: 'idb', baseUrl: null, includeFiles: true, fallbackName, encoding: opts.encoding, rev: Date.now().toString(36) });
    } catch (err) {
      warnings.push(`Skipped "${fallbackName}": ${err?.message || err}`);
      continue;
    }
    if (!desc.utau.otoFiles.length && !desc.utau.unlistedWavs) {
      warnings.push(`Skipped "${desc.name}": no oto.ini and no WAV files.`);
      continue;
    }
    if (desc.utau.missingFiles) {
      warnings.push(`"${desc.name}": ${desc.utau.missingFiles} WAV file(s) referenced by oto.ini are missing from the archive${desc.utau.missingMain === 0 ? ' (all in add-on voice colours; the main voice is complete)' : ''}.`);
    }
    if (desc.utau.mangledNames) warnings.push(`"${desc.name}": ${desc.utau.mangledNames} WAV file name(s) were garbled (packed with another code page); they are matched to their oto.ini names.`);
    for (const a of desc.utau.absentOtoFiles || []) warnings.push(`"${desc.name}": ${a.file} was skipped — none of its ${a.missing} WAV file(s) are in the archive.`);
    if (install?.description && roots.length === 1 && !desc.readme) desc.readme = install.description;
    desc.importedAt = Date.now();
    desc.source = source.name;
    const dup = opts.id ? null : existingList.find((b) => b.name === desc.name && b.id.startsWith('user:')); // (1.1.10)
    let replaceId = null;
    if (dup) {
      const choice = opts.onDuplicate ? await opts.onDuplicate(desc, dup) : 'replace';
      if (choice === 'skip' || choice === false || choice == null) {
        skipped++;
        continue;
      }
      if (choice === 'replace' || choice === true) replaceId = dup.id;
    }
    retarget(desc, replaceId || tmpId);
    // a replacement keeps the bank id (tracks, overrides, settings) but writes its files under a fresh storage
    // prefix; the installed copy is only deleted once the new one is complete
    if (replaceId) desc.utau.storeId = tmpId;
    if (opts.storeId && opts.storeId !== desc.id) desc.utau.storeId = opts.storeId; // (1.1.10)
    const size = files.reduce((s, f) => s + (byName.get(fullName(f))?.size || 0), 0);
    bytesTotal += size;
    plans.push({ desc, files, fullName, read, cache, replaceId, size, old: dup || null });
  }

  let bytesDone = 0;
  for (const plan of plans) {
    const { desc, files, fullName, cache, replaceId } = plan;
    const sid = storeIdOf(desc);
    const written = [];
    // small text files first so a partially written bank is at least inspectable
    const ordered = [...files].sort((a, b) => (extname(a) === '.wav') - (extname(b) === '.wav'));
    try {
      let k = 0;
      let writeErr = null;
      const pending = new Set();
      for (const rel of ordered) {
        if (writeErr) throw writeErr;
        const e = byName.get(fullName(rel));
        const bytes = cache.get(rel) || (await e.read());
        cache.delete(rel);
        const p = store.set(STORE, fileKey(sid, rel), toArrayBuffer(bytes)).then(
          () => pending.delete(p),
          (err) => {
            pending.delete(p);
            writeErr ||= err;
          },
        );
        pending.add(p);
        written.push(rel);
        if (pending.size >= 4) await Promise.race(pending);
        bytesDone += e.size || bytes.length;
        k++;
        if (k % 8 === 0 || k === ordered.length) {
          onProgress({ phase: 'write', bank: desc.name, done: k, total: ordered.length, fraction: bytesTotal ? Math.min(1, bytesDone / bytesTotal) : k / ordered.length });
        }
      }
      await Promise.all(pending);
      if (writeErr) throw writeErr;
    } catch (err) {
      // only the new copy's keys go: a replaced bank stays installed and playable
      if (replaceId && sid !== desc.id) await deleteBankKeys(sid).catch(() => {});
      else await Promise.all(written.map((rel) => Promise.resolve(store.del(STORE, fileKey(sid, rel))).catch(() => {})));
      if (err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '')) {
        throw new Error(`Not enough browser storage to install "${desc.name}". Free some space (remove other imported voicebanks) and try again.`);
      }
      throw err;
    }
    if (opts.register === false) { // (1.1.10) kept by the caller (websing/bankstore.js)
      results.push(desc);
      continue;
    }
    const current = await loadUserBankList();
    const prev = current.find((b) => b.id === desc.id) || plan.old;
    const list = current.filter((b) => b.id !== desc.id);
    list.push(storableDescriptor(desc));
    await saveUserBankList(list);
    if (replaceId && prev) {
      // the new copy is registered: now the old files can go (overrides / settings are keyed by the bank id)
      const oldSid = storeIdOf(prev);
      if (oldSid !== sid) await deleteBankKeys(oldSid, { keepUserData: oldSid === desc.id }).catch((e) => warnings.push(`Old files of "${desc.name}" could not be deleted: ${e?.message || e}`));
      clearCache(replaceId);
    }
    results.push(desc);
  }
  onProgress({ phase: 'done', done: 1, total: 1, fraction: 1 });
  if (results.length && globalThis.navigator?.storage?.persist) globalThis.navigator.storage.persist().catch(() => {});
  return { banks: results, warnings, skipped };
}

/** Import a .zip / .uar File (or Blob with a name). */
export async function importZipFile(file, opts = {}) {
  const ext = extname(file.name || '');
  if (UNSUPPORTED_ARCHIVES.has(ext)) throw new Error(`${ext.slice(1).toUpperCase()} archives are not supported. Extract "${file.name}" and install the folder, or re-zip it as .zip.`);
  return importSource(await zipSource(file, opts), opts);
}

/** Import from folder files (input[webkitdirectory] File list, or [{ path, file }] from a dropped folder). */
export async function importFolderFiles(files, opts = {}) {
  const src = filesSource(files, opts.name || 'folder');
  if (!src.entries.length) throw new Error('The folder contains no voicebank files.');
  return importSource(src, opts);
}
