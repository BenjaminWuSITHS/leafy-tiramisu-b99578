// (1.1.10) websing: the files of a voicebank pack in the browser's store (new; not from Cantora).
//
// A pack (MAPWebSing.addBank) is kept in IndexedDB ('map-websing' database, store 'voicebanks', core/storage.js) under
// `${packPrefix(cid)}${path in the pack}`: the bank folder's files and its OpenUtau packages under `__deps__/<name>/`.
// UTAU banks are read through utau/bankfs.js (storage 'idb', storeId = packPrefix(cid) without the slash);
// DiffSinger banks through diffsinger/dsfs.js, whose fetchBytes reads the pack URLs made here:
//
//   mapws://pack/<cid>/<percent-encoded path>      (PACK_URL_PREFIX)
//
// so Cantora's DiffSinger code (main thread, render worker, ORT worker, dictionary worker) loads a pack's models with
// the same calls it uses for files on a web server — and never puts a second copy into Cache Storage.
// No DOM: used by the main thread and the workers.
import { idb } from '../core/storage.js';

export const PACK_STORE = 'voicebanks';
export const PACK_URL_PREFIX = 'mapws://pack/';
/** Store key prefix of a pack's files. */
export const packPrefix = (cid) => `ws-${cid}/`;
/** The storeId bankfs uses for an UTAU pack (its files are `${storeId}/${rel}`). */
export const packStoreId = (cid) => `ws-${cid}`;

let kv = idb;
/** Replace the key-value backend ({ get, set, del, keys }(store, key, value)); null = IndexedDB again. */
export function setPackStore(backend) {
  kv = backend || idb;
}
export const packStore = () => kv;

const encodePath = (rel) => String(rel ?? '').split('/').map((s) => encodeURIComponent(s)).join('/');

/** Base URL (ends with '/') of a folder inside a pack ('' = the pack's top). */
export function packUrl(cid, rel = '') {
  const r = String(rel ?? '').replace(/^\/+|\/+$/g, '');
  return `${PACK_URL_PREFIX}${encodeURIComponent(cid)}/${r ? `${encodePath(r)}/` : ''}`;
}

/** True for a URL made by packUrl. */
export const isPackUrl = (href) => String(href ?? '').startsWith(PACK_URL_PREFIX);

/** { cid, rel } of a pack URL (rel decoded, '..' and '.' never leave the pack), else null. */
export function parsePackUrl(href) {
  const s = String(href ?? '').split(/[?#]/)[0];
  if (!s.startsWith(PACK_URL_PREFIX)) return null;
  const rest = s.slice(PACK_URL_PREFIX.length);
  const i = rest.indexOf('/');
  if (i <= 0) return null;
  let cid;
  const segs = [];
  try {
    cid = decodeURIComponent(rest.slice(0, i));
    for (const raw of rest.slice(i + 1).split('/')) {
      const seg = decodeURIComponent(raw);
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        segs.pop();
        continue;
      }
      segs.push(seg);
    }
  } catch {
    return null;
  }
  return segs.length ? { cid, rel: segs.join('/') } : null;
}

function bytesOf(v) {
  if (v == null) return null;
  if (v instanceof Uint8Array) return Promise.resolve(v);
  if (v instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(v));
  if (ArrayBuffer.isView(v)) return Promise.resolve(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
  if (typeof Blob !== 'undefined' && v instanceof Blob) return v.arrayBuffer().then((b) => new Uint8Array(b));
  return null;
}

/** Read one file of a pack by its URL; a missing file throws with code 'ENOENT' (status 404, not transient). */
export async function readPackUrl(href) {
  const p = parsePackUrl(href);
  if (!p) {
    const e = new Error(`Not a voicebank pack address: ${href}`);
    e.code = 'ENOENT';
    throw e;
  }
  const v = await kv.get(PACK_STORE, `${packPrefix(p.cid)}${p.rel}`);
  const b = await bytesOf(v);
  if (!b) {
    const e = new Error(`"${p.rel}" is not in the voicebank pack`);
    e.code = 'ENOENT';
    e.status = 404;
    throw e;
  }
  return b;
}
