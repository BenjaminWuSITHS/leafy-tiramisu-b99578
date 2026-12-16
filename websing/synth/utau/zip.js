// (1.1.10) websing: copied from Cantora src/synth/utau/zip.js
// Zero-dependency ZIP reader for voicebank archives (.zip / .uar).
// Reads the central directory from the end of a Blob/File and inflates entries lazily via
// Blob.slice() + DecompressionStream('deflate-raw'), so 100+ MB archives never sit in memory at once.
// Works in browsers, Web Workers and Node 18+ (tests).
//
//   const zip = await openZip(file);            // { entries, nameEncoding, skipped, read(entry) }
//   for (const e of zip.entries) bytes = await zip.read(e);
//
// Entry names: UTF-8 when general-purpose bit 11 is set (or an Info-ZIP 0x7075 Unicode Path field is
// present), otherwise one legacy encoding is chosen for the whole archive (UTF-8 if every name is valid
// UTF-8, else the best of Shift-JIS / GBK / Big5 / EUC-KR — UTAU archives are usually Shift-JIS).
// Directories, __MACOSX/, .DS_Store, ._*, Thumbs.db and desktop.ini are skipped; names containing `..`,
// absolute paths and drive letters are rejected (zip-slip safe).
import { scoreCJK, normalizeEncoding } from './oto.js';

const SIG = { EOCD: 0x06054b50, LOC64: 0x07064b50, EOCD64: 0x06064b50, CDH: 0x02014b50, LFH: 0x04034b50 };

const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (IEEE) of bytes; pass the previous value to continue a running CRC. */
export function crc32(u8, prev = 0) {
  let c = (prev ^ 0xffffffff) >>> 0;
  for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function toBlob(src) {
  if (typeof Blob !== 'undefined' && src instanceof Blob) return src;
  if (src instanceof ArrayBuffer) return new Blob([src]);
  if (ArrayBuffer.isView(src)) return new Blob([src]);
  if (src && typeof src.slice === 'function' && typeof src.size === 'number') return src; // Blob-like
  throw new TypeError('openZip: expected a Blob, File, ArrayBuffer or Uint8Array');
}

async function readRange(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

const JUNK_SEGMENTS = new Set(['__macosx']);
const JUNK_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', 'ehthumbs.db']);

/** True for archive clutter that should never be imported. */
export function isJunkPath(path) {
  const segs = path.split('/');
  if (segs.some((s) => JUNK_SEGMENTS.has(s.toLowerCase()))) return true;
  const base = segs[segs.length - 1];
  return JUNK_FILES.has(base.toLowerCase()) || base.startsWith('._');
}

/**
 * Sanitize an archive path: `\` → `/`, NFC, strip drive letters / leading slashes, drop `.` segments.
 * Returns null for unsafe paths (`..` segments, NUL bytes) or empty names.
 */
export function sanitizeZipPath(name) {
  let p = String(name).replace(/\\/g, '/');
  if (p.includes('\0')) return null;
  p = p.normalize('NFC').replace(/^[a-zA-Z]:/, '').replace(/^\/+/, '');
  const segs = [];
  for (const s of p.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') return null;
    segs.push(s);
  }
  return segs.length ? segs.join('/') : null;
}

const LEGACY = ['shift_jis', 'gbk', 'big5', 'euc-kr'];

function decodeStrict(bytes, enc) {
  try {
    return new TextDecoder(enc, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Choose one encoding for all legacy (non-UTF-8-flagged) names of an archive. */
export function chooseNameEncoding(nameBytesList) {
  const nonAscii = nameBytesList.filter((b) => b.some((x) => x >= 0x80));
  if (!nonAscii.length) return 'utf-8';
  if (nonAscii.every((b) => decodeStrict(b, 'utf-8') !== null)) return 'utf-8';
  let best = null;
  let bestScore = -Infinity;
  for (const enc of LEGACY) {
    let score = enc === 'shift_jis' ? 0.5 : 0;
    let ok = true;
    for (const b of nonAscii) {
      const s = decodeStrict(b, enc);
      if (s === null) {
        ok = false;
        break;
      }
      score += scoreCJK(s);
    }
    if (ok && score > bestScore) {
      best = enc;
      bestScore = score;
    }
  }
  return best || 'shift_jis'; // lossy last resort (UTAU default)
}

/**
 * List the central directory.
 * @returns {Promise<RawEntry[]>} { nameBytes, utf8, unicodeName, encrypted, method, crc, csize, usize, lho, flags }
 */
export async function listZipRaw(source) {
  const blob = toBlob(source);
  const size = blob.size;
  if (size < 22) throw new Error('Not a ZIP file (too small)');
  const tailLen = Math.min(size, 22 + 0xffff + 20);
  const tailStart = size - tailLen;
  const tailU8 = await readRange(blob, tailStart, size);
  const tail = new DataView(tailU8.buffer, tailU8.byteOffset, tailU8.byteLength);
  let e = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === SIG.EOCD) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error('Not a ZIP file (no end-of-central-directory record). RAR/7z archives must be re-zipped.');
  let count = tail.getUint16(e + 10, true);
  let cdSize = tail.getUint32(e + 12, true);
  let cdOff = tail.getUint32(e + 16, true);
  if ((count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) && e >= 20 && tail.getUint32(e - 20, true) === SIG.LOC64) {
    const off64 = Number(tail.getBigUint64(e - 20 + 8, true));
    const z8 = await readRange(blob, off64, off64 + 56);
    const z = new DataView(z8.buffer, z8.byteOffset, z8.byteLength);
    if (z.getUint32(0, true) !== SIG.EOCD64) throw new Error('Bad ZIP64 end-of-central-directory record');
    count = Number(z.getBigUint64(32, true));
    cdSize = Number(z.getBigUint64(40, true));
    cdOff = Number(z.getBigUint64(48, true));
  }
  const startsWithCDH = (b) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x01 && b[3] === 0x02;
  let u8 = await readRange(blob, cdOff, cdOff + cdSize);
  let shift = 0; // bytes prepended before the archive (self-extractors); applied to every offset
  if (count && !startsWithCDH(u8)) {
    const guess = tailStart + e - cdSize;
    if (guess >= 0 && guess !== cdOff) {
      const alt = await readRange(blob, guess, guess + cdSize);
      if (startsWithCDH(alt)) {
        shift = guess - cdOff;
        u8 = alt;
      }
    }
  }
  const cd = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const entries = [];
  for (let p = 0, k = 0; k < count && p + 46 <= cd.byteLength; k++) {
    if (cd.getUint32(p, true) !== SIG.CDH) throw new Error('Corrupt ZIP central directory');
    const flags = cd.getUint16(p + 8, true);
    const method = cd.getUint16(p + 10, true);
    const crc = cd.getUint32(p + 16, true);
    let csize = cd.getUint32(p + 20, true);
    let usize = cd.getUint32(p + 24, true);
    const n = cd.getUint16(p + 28, true);
    const m = cd.getUint16(p + 30, true);
    const c = cd.getUint16(p + 32, true);
    const extAttr = cd.getUint32(p + 38, true);
    let lho = cd.getUint32(p + 42, true);
    const nameBytes = u8.slice(p + 46, p + 46 + n);
    let unicodeName = null;
    for (let x = p + 46 + n, xe = Math.min(x + m, cd.byteLength); x + 4 <= xe;) {
      const id = cd.getUint16(x, true);
      const sz = cd.getUint16(x + 2, true);
      let d = x + 4;
      if (id === 0x0001) {
        if (usize === 0xffffffff && d + 8 <= xe) { usize = Number(cd.getBigUint64(d, true)); d += 8; }
        if (csize === 0xffffffff && d + 8 <= xe) { csize = Number(cd.getBigUint64(d, true)); d += 8; }
        if (lho === 0xffffffff && d + 8 <= xe) { lho = Number(cd.getBigUint64(d, true)); d += 8; }
      } else if (id === 0x7075 && sz > 5 && x + 4 + sz <= xe && cd.getUint32(x + 5, true) === crc32(nameBytes)) {
        unicodeName = decodeStrict(u8.subarray(x + 9, x + 4 + sz), 'utf-8');
      }
      x += 4 + sz;
    }
    entries.push({
      nameBytes,
      utf8: (flags & 0x800) !== 0,
      unicodeName,
      encrypted: (flags & 1) !== 0,
      flags,
      method,
      crc,
      csize,
      usize,
      lho: lho + shift,
      dirAttr: (extAttr & 0x10) !== 0,
    });
    p += 46 + n + m + c;
  }
  return entries;
}

/**
 * Open an archive.
 * @param {Blob|File|ArrayBuffer|Uint8Array} source
 * @param {{ nameEncoding?: string }} [opts]  force the legacy name encoding
 * @returns {Promise<{ entries: ZipEntry[], nameEncoding: string, skipped: number, size: number,
 *                     read: (entry: ZipEntry, opts?: { verify?: boolean }) => Promise<Uint8Array> }>}
 * ZipEntry = { name, size, csize, method, crc, encrypted, lho, supported }
 */
export async function openZip(source, { nameEncoding = null } = {}) {
  const blob = toBlob(source);
  const raw = await listZipRaw(blob);
  const legacy = raw.filter((r) => !r.utf8 && !r.unicodeName);
  const enc = normalizeEncoding(nameEncoding) || chooseNameEncoding(legacy.map((r) => r.nameBytes));
  const legacyDecoder = new TextDecoder(enc);
  const utf8 = new TextDecoder('utf-8');
  const entries = [];
  let skipped = 0;
  const seen = new Set();
  for (const r of raw) {
    const rawName = r.utf8 ? utf8.decode(r.nameBytes) : r.unicodeName ?? legacyDecoder.decode(r.nameBytes);
    const isDir = /[\\/]$/.test(rawName) || (r.dirAttr && r.usize === 0);
    const name = sanitizeZipPath(rawName);
    if (isDir || !name || isJunkPath(name) || seen.has(name)) {
      skipped++;
      continue;
    }
    seen.add(name);
    entries.push({
      name,
      size: r.usize,
      csize: r.csize,
      method: r.method,
      crc: r.crc,
      encrypted: r.encrypted,
      lho: r.lho,
      supported: !r.encrypted && (r.method === 0 || r.method === 8),
    });
  }
  return {
    entries,
    nameEncoding: enc,
    skipped,
    size: blob.size,
    read: (entry, opts) => readZipEntry(blob, entry, opts),
  };
}

/** Read and decompress one entry. */
export async function readZipEntry(source, ent, { verify = false } = {}) {
  const blob = toBlob(source);
  if (ent.encrypted) throw new Error(`"${ent.name}" is encrypted (password-protected ZIPs are not supported)`);
  const h8 = await readRange(blob, ent.lho, ent.lho + 30);
  const h = new DataView(h8.buffer, h8.byteOffset, h8.byteLength);
  if (h8.length < 30 || h.getUint32(0, true) !== SIG.LFH) throw new Error(`Bad local header for "${ent.name}"`);
  const start = ent.lho + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  const slice = blob.slice(start, start + ent.csize); // exact slice: no junk after the deflate stream
  let data;
  if (ent.method === 0) {
    data = new Uint8Array(await slice.arrayBuffer());
  } else if (ent.method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress ZIP files (DecompressionStream missing)');
    if (ent.csize === 0) data = new Uint8Array(0);
    else data = new Uint8Array(await new Response(slice.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  } else {
    const names = { 9: 'Deflate64', 12: 'BZIP2', 14: 'LZMA', 93: 'Zstandard', 95: 'XZ', 98: 'PPMd', 99: 'AES' };
    throw new Error(`"${ent.name}" uses unsupported compression (${names[ent.method] || `method ${ent.method}`}). Re-zip it with normal "Deflate" compression.`);
  }
  if (verify && crc32(data) !== ent.crc) throw new Error(`CRC mismatch in "${ent.name}" (damaged archive?)`);
  return data;
}

/**
 * Write a ZIP (stored or deflated) — used for exporting voicebanks / otos and by tests.
 * files: [{ name, data: Uint8Array, deflate?: (u8) => Uint8Array }]
 * opts.blob: return a Blob made of the chunks (no second full-size copy; for whole voicebanks).
 */
export function writeZip(files, opts = {}) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const raw = f.data;
    const comp = f.deflate ? f.deflate(raw) : raw;
    const method = f.deflate ? 8 : 0;
    const crc = crc32(raw);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, SIG.LFH, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x800, true);
    lh.setUint16(8, method, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, comp.length, true);
    lh.setUint32(22, raw.length, true);
    lh.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(lh.buffer), name, comp);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, SIG.CDH, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x800, true);
    ch.setUint16(10, method, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, comp.length, true);
    ch.setUint32(24, raw.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + comp.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, SIG.EOCD, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  if (opts.blob && typeof Blob !== 'undefined') return new Blob(all, { type: 'application/zip' });
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}
