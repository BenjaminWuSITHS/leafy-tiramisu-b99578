/* Multi Audio Player — more score files in, and the edited score out ((tlq-formats), the TuneLab Q editor round):
   window.MAPScoreIO. One file for the page (desktop and website) and for Node (module.exports: tests/scoreio.test.js).
   No DOM, no sound, nothing of the page: what it needs from there is handed in (index.html parseScoreFile).

   IN — the kinds of file the page's own readers don't know (MAPScoreIO.KINDS, read(kind, bytes) → a song counted in
   ticks, the shape index.html scoreOfTicks takes):
     ACE Studio      .acep   JSON { compressMethod: 'zstd', content: base64 } around the project's JSON (the Zstandard
                             unpacker is here: no browser has one)
     TuneLab         .tlp    JSON · .tlpx the same tree as CBOR (TuneLab Q's own project)
     VocalShifter    .vshp   chunks: the project, tracks, items with their pitch points and notes
   … and what the page's readers leave in a file they do read (more(kind, …)): a VOCALOID5 – 7 part's parameter
   curves, a .vsqx part's, an OpenUtau part's dynamics, a .ufdata track's pitch — as lanes on the score's notes (n.cv,
   what vocaledit.js scorePart takes: the same road a .svp's lanes come in by).

   OUT — write(format, song, options) → { name, bytes, type }: the song (songOfParts: the editor's parts, VParts, as
   one song in ticks) as a file of another program. FORMATS lists them with what each keeps:
     svp (Synthesizer V) · ustx (OpenUtau) · vsqx (VOCALOID4) · vpr (VOCALOID5 / 6) · vsq (VOCALOID2) · mid (MIDI
     with lyrics) · ust (UTAU, a track a file) · ccs (CeVIO) · musicxml · ufdata (UtaFormatix) · tlp / tlpx (TuneLab)
     · acep (ACE Studio)
   Every writer is made from what the format is known to be (the page's own readers and their tests' builders, the
   formats' public descriptions); what a format has no place for is left out and said in FORMATS[…].keeps.

   The song, in ticks (480 a quarter note):
     { name, tpq: 480, tempos: [{ c, bpm }], sigs: [{ bar, num, den }], tracks: [{ name, mix: { vol (dB), pan (−1 … 1),
       mute, solo } | null, notes: [{ c, d, p, l (lyric), ph (phonemes typed), glue (goes on with the word before),
       vib: { depth, rate, start, fadeIn, fadeOut } | null }], dev: [[tick, cents | null]] (the drawn pitch, how far off
       the note; null: a break), cv: { loudness | tension | breathiness | gender | …: { pts: [[tick, value]], min, max,
       def } } }] } */
(function () {
'use strict';
const IO = {};
const fin = x => typeof x === 'number' && isFinite(x);
const num = (x, d) => { const v = typeof x === 'string' && x.trim() !== '' ? +x : x; return fin(v) ? v : d; };
const list = x => (Array.isArray(x) ? x : []);
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
const str = x => (x == null ? '' : String(x));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const err = why => Object.assign(new Error(why), { say: why }); // (as the page's scoreErr: loadScore says it after the file's name)
const u8of = b => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b || 0));
const utf8 = s => new TextEncoder().encode(String(s));
const text = b => new TextDecoder('utf-8').decode(u8of(b)).replace(/^\uFEFF/, '').replace(/\0+$/, '');
function concat(parts) { let n = 0; for (const p of parts) n += p.length; const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
function b64dec(s) { const bin = atob(String(s).replace(/[^A-Za-z0-9+/=]/g, '')), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function b64enc(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

/* ===================================================================== Zstandard ==================================
   unzstd(bytes) → the data. The whole format as RFC 8878 says it, but for dictionaries: frames (and skippable ones),
   raw / RLE / compressed blocks, literals raw, RLE, Huffman-coded (one stream or four; the tree's weights plain or
   FSE-coded; "treeless": the tree before), sequences with predefined, RLE, FSE-coded and repeated tables, the three
   repeat offsets. The checksum at a frame's end is passed over. zstdStore(bytes) → a frame of raw blocks: what any
   Zstandard reader opens (nothing is made smaller). */
const ZLL_BASE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const ZLL_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ZML_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539];
const ZML_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ZLL_DEF = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
const ZML_DEF = [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1];
const ZOF_DEF = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];
const zbad = () => err('its packed data is damaged');
const hib = v => 31 - Math.clz32(v); // the highest set bit's place
/* bits read forwards (a table's description) */
function zFwd(u8, at, end) {
  let bit = at * 8;
  return {
    read(n) { let v = 0; for (let i = 0; i < n; i++, bit++) { const B = bit >> 3; if (B >= end) throw zbad(); v |= ((u8[B] >> (bit & 7)) & 1) << i; } return v >>> 0; },
    back(n) { bit -= n; },
    get at() { return (bit + 7) >> 3; },
  };
}
/* bits read backwards (the coded streams): from the last byte's highest set bit down; past the start: zeros */
function zBack(u8, at, end) {
  if (end <= at || !u8[end - 1]) throw zbad();
  let pos = (end - at) * 8 - (8 - hib(u8[end - 1])); // bits left
  return {
    read(n) {
      if (!n) return 0;
      pos -= n;
      let v = 0;
      for (let i = 0; i < n; i++) { const b = pos + i; if (b < 0) continue; v += ((u8[at + (b >> 3)] >> (b & 7)) & 1) * Math.pow(2, i); }
      return v;
    },
    get left() { return pos; },
  };
}
/* an FSE table from its normalized counts (−1: "less than one") */
function zFseTable(norm, log) {
  const size = 1 << log, sym = new Uint16Array(size), bits = new Uint8Array(size), base = new Uint16Array(size), next = new Uint16Array(norm.length);
  let high = size;
  for (let s = 0; s < norm.length; s++) if (norm[s] === -1) { sym[--high] = s; next[s] = 1; }
  const step = (size >> 1) + (size >> 3) + 3, mask = size - 1;
  let pos = 0;
  for (let s = 0; s < norm.length; s++) {
    if (norm[s] <= 0) continue;
    next[s] = norm[s];
    for (let i = 0; i < norm[s]; i++) { sym[pos] = s; do { pos = (pos + step) & mask; } while (pos >= high); }
  }
  if (pos !== 0) throw zbad();
  for (let i = 0; i < size; i++) { const n = next[sym[i]]++; bits[i] = log - hib(n); base[i] = (n << bits[i]) - size; }
  return { log, sym, bits, base };
}
/* an FSE table's description → { table, at: where it ends } */
function zFseRead(u8, at, end, maxLog, maxSym) {
  const r = zFwd(u8, at, end), log = 5 + r.read(4);
  if (log > maxLog) throw zbad();
  let left = 1 << log, s = 0;
  const norm = [];
  while (left > 0 && s <= maxSym) {
    const nb = hib(left + 1) + 1, v0 = r.read(nb), low = (1 << (nb - 1)) - 1, thr = (1 << nb) - 1 - (left + 1);
    let v = v0;
    if ((v0 & low) < thr) { r.back(1); v = v0 & low; } else if (v0 > low) v = v0 - thr;
    const p = v - 1;
    left -= p < 0 ? 1 : p;
    norm[s++] = p;
    if (p === 0) { let rep = r.read(2); for (;;) { for (let i = 0; i < rep && s <= maxSym; i++) norm[s++] = 0; if (rep === 3) rep = r.read(2); else break; } }
  }
  if (left !== 0 || s > maxSym + 1) throw zbad();
  return { table: zFseTable(norm, log), at: r.at };
}
/* a Huffman tree's description → { table: { log, sym, bits }, at } */
function zHufRead(u8, at, end) {
  if (at >= end) throw zbad();
  const h = u8[at++], w = [];
  if (h >= 128) {
    const n = h - 127;
    if (at + ((n + 1) >> 1) > end) throw zbad();
    for (let i = 0; i < n; i++) w.push(i & 1 ? u8[at + (i >> 1)] & 15 : u8[at + (i >> 1)] >> 4);
    at += (n + 1) >> 1;
  } else {
    if (at + h > end) throw zbad();
    const F = zFseRead(u8, at, at + h, 6, 255), T = F.table, b = zBack(u8, F.at, at + h);
    let s1 = b.read(T.log), s2 = b.read(T.log);
    for (;;) {
      w.push(T.sym[s1]); s1 = T.base[s1] + b.read(T.bits[s1]);
      if (b.left < 0) { w.push(T.sym[s2]); break; }
      w.push(T.sym[s2]); s2 = T.base[s2] + b.read(T.bits[s2]);
      if (b.left < 0) { w.push(T.sym[s1]); break; }
      if (w.length > 255) throw zbad();
    }
    at += h;
  }
  let sum = 0;
  for (const x of w) { if (x > 12) throw zbad(); if (x) sum += 1 << (x - 1); }
  if (!sum) throw zbad();
  const log = hib(sum) + 1, rest = (1 << log) - sum;
  if (rest & (rest - 1)) throw zbad(); // (what is left for the last one is a power of two)
  w.push(hib(rest) + 1);
  if (log > 11 || w.length > 256) throw zbad();
  const size = 1 << log, sym = new Uint8Array(size), bits = new Uint8Array(size);
  let pos = 0;
  for (let wt = 1; wt <= log; wt++) for (let s = 0; s < w.length; s++) if (w[s] === wt) { const n = 1 << (wt - 1); for (let i = 0; i < n; i++) { sym[pos] = s; bits[pos] = log + 1 - wt; pos++; } }
  if (pos !== size) throw zbad();
  return { table: { log, sym, bits }, at };
}
function zHufStream(u8, at, end, T, out, o, n) {
  const b = zBack(u8, at, end), mask = (1 << T.log) - 1;
  let st = b.read(T.log);
  for (let i = 0; i < n; i++) { out[o + i] = T.sym[st]; const nb = T.bits[st]; st = ((st << nb) & mask) | b.read(nb); }
  if (b.left !== -T.log) throw zbad();
}
function zBlock(u8, at, end, S) {
  /* ---- the literals ---- */
  if (at >= end) throw zbad();
  const b0 = u8[at], kind = b0 & 3, sf = (b0 >> 2) & 3;
  let lit, regen, comp = 0, four = false;
  if (kind < 2) {
    if (sf === 0 || sf === 2) { regen = b0 >> 3; at += 1; } else if (sf === 1) { regen = (b0 >> 4) + (u8[at + 1] << 4); at += 2; } else { regen = (b0 >> 4) + (u8[at + 1] << 4) + (u8[at + 2] << 12); at += 3; }
    if (kind === 0) { if (at + regen > end) throw zbad(); lit = u8.subarray(at, at + regen); at += regen; } else { if (at >= end) throw zbad(); lit = new Uint8Array(regen).fill(u8[at]); at += 1; }
  } else {
    if (at + 5 > end + 2) throw zbad();
    const v = u8[at] + u8[at + 1] * 256 + u8[at + 2] * 65536 + (u8[at + 3] || 0) * 16777216 + (u8[at + 4] || 0) * 4294967296;
    if (sf === 0 || sf === 1) { regen = Math.floor(v / 16) % 1024; comp = Math.floor(v / 16384) % 1024; at += 3; four = sf === 1; }
    else if (sf === 2) { regen = Math.floor(v / 16) % 16384; comp = Math.floor(v / 262144) % 16384; at += 4; four = true; }
    else { regen = Math.floor(v / 16) % 262144; comp = Math.floor(v / 4194304) % 262144; at += 5; four = true; }
    const lend = at + comp;
    if (lend > end) throw zbad();
    if (kind === 2) { const H = zHufRead(u8, at, lend); S.huf = H.table; at = H.at; } else if (!S.huf) throw zbad();
    lit = new Uint8Array(regen);
    if (!four) zHufStream(u8, at, lend, S.huf, lit, 0, regen);
    else {
      if (at + 6 > lend) throw zbad();
      const n1 = u8[at] | (u8[at + 1] << 8), n2 = u8[at + 2] | (u8[at + 3] << 8), n3 = u8[at + 4] | (u8[at + 5] << 8), each = (regen + 3) >> 2, a = at + 6;
      if (a + n1 + n2 + n3 > lend || each * 3 > regen) throw zbad();
      zHufStream(u8, a, a + n1, S.huf, lit, 0, each);
      zHufStream(u8, a + n1, a + n1 + n2, S.huf, lit, each, each);
      zHufStream(u8, a + n1 + n2, a + n1 + n2 + n3, S.huf, lit, each * 2, each);
      zHufStream(u8, a + n1 + n2 + n3, lend, S.huf, lit, each * 3, regen - each * 3);
    }
    at = lend;
  }
  /* ---- the sequences ---- */
  if (at >= end) throw zbad();
  let nseq = u8[at++];
  if (nseq >= 128) { if (nseq === 255) { nseq = u8[at] + (u8[at + 1] << 8) + 0x7f00; at += 2; } else { nseq = ((nseq - 128) << 8) + u8[at]; at += 1; } }
  const out = S.out;
  if (!nseq) { out.push(lit); return; }
  if (at >= end) throw zbad();
  const modes = u8[at++];
  const tableOf = (mode, key, def, defLog, maxLog, maxSym) => {
    if (mode === 0) return S[key] = zFseTable(def, defLog);
    if (mode === 1) { if (at >= end) throw zbad(); const s = u8[at++]; if (s > maxSym) throw zbad(); return S[key] = { log: 0, sym: Uint16Array.of(s), bits: Uint8Array.of(0), base: Uint16Array.of(0) }; }
    if (mode === 2) { const F = zFseRead(u8, at, end, maxLog, maxSym); at = F.at; return S[key] = F.table; }
    if (!S[key]) throw zbad();
    return S[key];
  };
  const LL = tableOf(modes >> 6, 'll', ZLL_DEF, 6, 9, 35), OF = tableOf((modes >> 4) & 3, 'of', ZOF_DEF, 5, 8, 31), ML = tableOf((modes >> 2) & 3, 'ml', ZML_DEF, 6, 9, 52);
  const b = zBack(u8, at, end);
  let sl = b.read(LL.log), so = b.read(OF.log), sm = b.read(ML.log), lp = 0;
  const rep = S.rep;
  for (let i = 0; i < nseq; i++) {
    const oc = OF.sym[so], mc = ML.sym[sm], lc = LL.sym[sl];
    if (oc > 31 || mc > 52 || lc > 35) throw zbad();
    const ov = Math.pow(2, oc) + b.read(oc), mlen = ZML_BASE[mc] + b.read(ZML_BITS[mc]), llen = ZLL_BASE[lc] + b.read(ZLL_BITS[lc]);
    let off;
    if (ov > 3) { off = ov - 3; rep[2] = rep[1]; rep[1] = rep[0]; rep[0] = off; }
    else {
      const k = llen ? ov - 1 : ov; // (0, 1, 2: a repeat offset; 3: the first one less one)
      off = k === 3 ? rep[0] - 1 : rep[k];
      if (k === 1) { rep[1] = rep[0]; rep[0] = off; } else if (k >= 2) { rep[2] = rep[1]; rep[1] = rep[0]; rep[0] = off; }
    }
    if (i + 1 < nseq) { sl = LL.base[sl] + b.read(LL.bits[sl]); sm = ML.base[sm] + b.read(ML.bits[sm]); so = OF.base[so] + b.read(OF.bits[so]); }
    if (lp + llen > lit.length) throw zbad();
    out.push(lit.subarray(lp, lp + llen));
    lp += llen;
    if (!(off > 0) || off > out.len) throw zbad();
    out.copy(off, mlen);
  }
  if (b.left !== 0) throw zbad();
  if (lp < lit.length) out.push(lit.subarray(lp));
}
function unzstd(src, max) {
  const u8 = u8of(src), LIMIT = max > 0 ? max : 512 * 1048576;
  let buf = new Uint8Array(Math.min(LIMIT, Math.max(65536, u8.length * 4))), len = 0;
  const room = n => { if (len + n > LIMIT) throw err('it is too big'); if (len + n > buf.length) { const nb = new Uint8Array(Math.min(LIMIT, Math.max(buf.length * 2, len + n))); nb.set(buf.subarray(0, len)); buf = nb; } };
  const out = {
    get len() { return len; },
    push(b) { room(b.length); buf.set(b, len); len += b.length; },
    copy(off, n) { room(n); let from = len - off; if (off >= n) { buf.copyWithin(len, from, from + n); len += n; } else for (let i = 0; i < n; i++) buf[len++] = buf[from++]; },
  };
  let at = 0, frames = 0;
  while (at + 4 <= u8.length) {
    const magic = (u8[at] | (u8[at + 1] << 8) | (u8[at + 2] << 16) | (u8[at + 3] << 24)) >>> 0;
    if ((magic & 0xfffffff0) === 0x184d2a50) { if (at + 8 > u8.length) throw zbad(); at += 8 + ((u8[at + 4] | (u8[at + 5] << 8) | (u8[at + 6] << 16) | (u8[at + 7] << 24)) >>> 0); continue; }
    if (magic !== 0xfd2fb528) { if (frames) break; throw err("it isn't packed the way the player knows"); }
    at += 4;
    const fhd = u8[at++], single = (fhd >> 5) & 1, did = fhd & 3, fcs = fhd >> 6;
    if (fhd & 8) throw zbad();
    if (!single) at += 1;
    if (did) throw err('it is packed with a dictionary the player has not got');
    at += single && !fcs ? 1 : fcs === 1 ? 2 : fcs === 2 ? 4 : fcs === 3 ? 8 : 0;
    const S = { out, rep: [1, 4, 8], huf: null, ll: null, of: null, ml: null };
    for (;;) {
      if (at + 3 > u8.length) throw zbad();
      const h = u8[at] | (u8[at + 1] << 8) | (u8[at + 2] << 16), size = h >> 3, type = (h >> 1) & 3;
      at += 3;
      if (type === 0) { if (at + size > u8.length) throw zbad(); out.push(u8.subarray(at, at + size)); at += size; }
      else if (type === 1) { if (at >= u8.length) throw zbad(); room(size); buf.fill(u8[at], len, len + size); len += size; at += 1; }
      else if (type === 2) { if (at + size > u8.length) throw zbad(); zBlock(u8, at, at + size, S); at += size; }
      else throw zbad();
      if (h & 1) break;
    }
    if (fhd & 4) at += 4;
    frames++;
  }
  if (!frames) throw err("it isn't packed the way the player knows");
  return buf.slice(0, len);
}
function zstdStore(src) {
  const u8 = u8of(src), parts = [Uint8Array.of(0x28, 0xb5, 0x2f, 0xfd, 0xa0, u8.length & 255, (u8.length >>> 8) & 255, (u8.length >>> 16) & 255, (u8.length >>> 24) & 255)], MAX = 0x1ffff;
  for (let at = 0; ;) {
    const n = Math.min(MAX, u8.length - at), last = at + n >= u8.length, h = (n << 3) | (last ? 1 : 0);
    parts.push(Uint8Array.of(h & 255, (h >> 8) & 255, (h >> 16) & 255), u8.subarray(at, at + n));
    at += n;
    if (last) break;
  }
  return concat(parts);
}

/* ===================================================================== CBOR (RFC 8949) ============================
   cborRead(bytes) → the value: maps as objects (their keys as text), arrays, text, numbers, true / false / null; byte
   strings as Uint8Array; a tag's content without its tag. Lists and maps of no said length (ending in a "break") too.
   cborWrite(value) → bytes: a whole number is written as one, any other as a 64-bit float — CF(x) says "a float,
   whatever it is" (a reader that asks for a float won't take a whole number: TuneLab's positions and gains). */
class CborFloat { constructor(v) { this.v = +v; } toJSON() { return this.v; } }
const CF = x => new CborFloat(x);
function cborRead(src) {
  const u8 = u8of(src), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder('utf-8');
  let p = 0;
  const need = n => { if (p + n > u8.length) throw err('it ends too soon'); };
  const half = h => { const e = (h >> 10) & 31, f = h & 1023, v = e === 0 ? f * Math.pow(2, -24) : e === 31 ? (f ? NaN : Infinity) : (f + 1024) * Math.pow(2, e - 25); return h & 0x8000 ? -v : v; };
  const arg = ai => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return u8[p++]; }
    if (ai === 25) { need(2); p += 2; return dv.getUint16(p - 2); }
    if (ai === 26) { need(4); p += 4; return dv.getUint32(p - 4); }
    if (ai === 27) { need(8); p += 8; return dv.getUint32(p - 8) * 4294967296 + dv.getUint32(p - 4); }
    if (ai === 31) return -1;
    throw err('it is damaged');
  };
  const val = depth => {
    if (depth > 200) throw err('it is damaged');
    need(1);
    const b = u8[p++], mt = b >> 5, ai = b & 31;
    if (mt === 7) {
      if (ai === 20) return false;
      if (ai === 21) return true;
      if (ai === 22 || ai === 23) return null;
      if (ai === 25) { need(2); p += 2; return half(dv.getUint16(p - 2)); }
      if (ai === 26) { need(4); p += 4; return dv.getFloat32(p - 4); }
      if (ai === 27) { need(8); p += 8; return dv.getFloat64(p - 8); }
      if (ai === 31) return val.BREAK;
      arg(ai);
      return null;
    }
    const n = arg(ai);
    if (mt === 0) return n;
    if (mt === 1) return -1 - n;
    if (mt === 2 || mt === 3) {
      let bytes;
      if (n < 0) { const parts = []; for (;;) { const c = val(depth + 1); if (c === val.BREAK) break; parts.push(typeof c === 'string' ? utf8(c) : u8of(c)); } bytes = concat(parts); }
      else { need(n); bytes = u8.subarray(p, p + n); p += n; }
      return mt === 3 ? td.decode(bytes) : bytes.slice();
    }
    if (mt === 4) { const a = []; for (let i = 0; n < 0 || i < n; i++) { const v = val(depth + 1); if (v === val.BREAK) { if (n < 0) break; throw err('it is damaged'); } a.push(v); } return a; }
    if (mt === 5) {
      const o = {};
      for (let i = 0; n < 0 || i < n; i++) { const k = val(depth + 1); if (k === val.BREAK) { if (n < 0) break; throw err('it is damaged'); } const v = val(depth + 1); if (v === val.BREAK) throw err('it is damaged'); o[String(k)] = v; }
      return o;
    }
    return val(depth + 1); // (a tag: what it tags)
  };
  val.BREAK = {};
  const v = val(0);
  if (v === val.BREAK) throw err('it is damaged');
  return v;
}
function cborWrite(v) {
  const parts = [];
  const head = (mt, n) => {
    if (n < 24) parts.push(Uint8Array.of((mt << 5) | n));
    else if (n < 256) parts.push(Uint8Array.of((mt << 5) | 24, n));
    else if (n < 65536) parts.push(Uint8Array.of((mt << 5) | 25, n >> 8, n & 255));
    else if (n < 4294967296) parts.push(Uint8Array.of((mt << 5) | 26, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255));
    else { const hi = Math.floor(n / 4294967296), lo = n >>> 0; parts.push(Uint8Array.of((mt << 5) | 27, (hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255)); }
  };
  const f64 = x => { const b = new Uint8Array(9); b[0] = 0xfb; new DataView(b.buffer).setFloat64(1, x); parts.push(b); };
  const put = x => {
    if (x === null || x === undefined) parts.push(Uint8Array.of(0xf6));
    else if (x === true) parts.push(Uint8Array.of(0xf5));
    else if (x === false) parts.push(Uint8Array.of(0xf4));
    else if (x instanceof CborFloat) f64(x.v);
    else if (typeof x === 'number') { if (Number.isInteger(x) && Math.abs(x) < 9007199254740992) { if (x >= 0) head(0, x); else head(1, -1 - x); } else f64(x); }
    else if (typeof x === 'string') { const b = utf8(x); head(3, b.length); parts.push(b); }
    else if (x instanceof Uint8Array) { head(2, x.length); parts.push(x); }
    else if (Array.isArray(x)) { head(4, x.length); for (const y of x) put(y); }
    else { const ks = Object.keys(x).filter(k => x[k] !== undefined); head(5, ks.length); for (const k of ks) { put(k); put(x[k]); } }
  };
  put(v);
  return concat(parts);
}

/* ===================================================================== a zip, written =============================
   zipStore([{ name, bytes }]) → a zip whose entries are stored as they are (any reader opens it). */
let CRC = null;
function crc32(u8) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; CRC[n] = c >>> 0; } }
  let c = ~0;
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
function zipStore(entries) {
  const parts = [], dir = [];
  let at = 0;
  const le = (n, len) => { const b = new Uint8Array(len); for (let i = 0; i < len; i++) b[i] = (n / Math.pow(256, i)) & 255; return b; };
  for (const e of entries) {
    const name = utf8(e.name), data = u8of(e.bytes), crc = crc32(data);
    const h = concat([le(0x04034b50, 4), le(20, 2), le(0x800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(data.length, 4), le(data.length, 4), le(name.length, 2), le(0, 2)]);
    dir.push(concat([le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(data.length, 4), le(data.length, 4), le(name.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4), name]));
    parts.push(h, name, data);
    at += h.length + name.length + data.length;
  }
  const cd = concat(dir);
  return concat([...parts, cd, le(0x06054b50, 4), le(0, 2), le(0, 2), le(entries.length, 2), le(entries.length, 2), le(cd.length, 4), le(at, 4), le(0, 2)]);
}

/* ===================================================================== the song ===================================
   tidy(song) → the song as every writer may count on it: whole ticks, a tempo at tick 0, a time signature at bar 0,
   each track's notes in order with no length below one tick, the names as text. */
const TPQ = 480;
function tidy(S) {
  S = obj(S) || {};
  let tempos = list(S.tempos).filter(t => t && fin(t.c) && t.bpm > 0 && fin(t.bpm)).map(t => ({ c: Math.max(0, Math.round(t.c)), bpm: +t.bpm })).sort((a, b) => a.c - b.c);
  tempos = tempos.filter((t, i) => !(tempos[i + 1] && tempos[i + 1].c === t.c));
  if (!tempos.length || tempos[0].c > 0) tempos.unshift({ c: 0, bpm: tempos.length ? tempos[0].bpm : 120 });
  let sigs = list(S.sigs).filter(g => g && g.bar >= 0 && g.num > 0 && g.den > 0).map(g => ({ bar: Math.round(g.bar), num: Math.round(g.num), den: Math.round(g.den) })).sort((a, b) => a.bar - b.bar);
  sigs = sigs.filter((g, i) => !(sigs[i + 1] && sigs[i + 1].bar === g.bar));
  if (!sigs.length || sigs[0].bar > 0) sigs.unshift({ bar: 0, num: sigs.length ? sigs[0].num : 4, den: sigs.length ? sigs[0].den : 4 });
  const tracks = list(S.tracks).filter(obj).map((T, i) => {
    const notes = list(T.notes).filter(n => n && fin(n.c) && n.d > 0 && fin(n.d) && fin(n.p) && n.c + n.d > 0).map(n => {
      const c = Math.max(0, Math.round(n.c)), o = { c, d: Math.max(1, Math.round(n.c + n.d) - c), p: clamp(Math.round(n.p), 0, 127), l: str(n.l).trim(), ph: str(n.ph).trim() };
      if (n.glue) o.glue = true;
      if (obj(n.vib) && n.vib.depth > 0 && n.vib.rate > 0) o.vib = { depth: +n.vib.depth, rate: +n.vib.rate, start: Math.max(0, num(n.vib.start, 0.25)), fadeIn: Math.max(0, num(n.vib.fadeIn, 0.2)), fadeOut: Math.max(0, num(n.vib.fadeOut, 0.2)) };
      return o;
    }).sort((a, b) => a.c - b.c);
    const dev = list(T.dev).filter(q => Array.isArray(q) && fin(q[0])).map(q => [Math.max(0, Math.round(q[0])), fin(q[1]) ? q[1] : null]).sort((a, b) => a[0] - b[0]);
    const cv = {};
    for (const id of Object.keys(obj(T.cv) || {})) {
      const C = T.cv[id], pts = list(C && C.pts).filter(q => Array.isArray(q) && fin(q[0]) && fin(q[1])).map(q => [Math.max(0, Math.round(q[0])), +q[1]]).sort((a, b) => a[0] - b[0]);
      if (pts.length) cv[id] = { pts: pts.filter((q, k) => !(pts[k + 1] && pts[k + 1][0] === q[0])), min: num(C.min, 0), max: num(C.max, 1), def: num(C.def, 0) };
    }
    const m = obj(T.mix), mix = m ? { vol: fin(m.vol) ? clamp(m.vol, -60, 24) : m.vol === -Infinity ? -60 : 0, pan: fin(m.pan) ? clamp(m.pan, -1, 1) : 0, mute: m.mute === true, solo: m.solo === true } : { vol: 0, pan: 0, mute: false, solo: false };
    return { name: str(T.name).trim() || 'Track ' + (i + 1), mix, notes, dev: dev.some(q => q[1] !== null) ? dev : [], cv, singer: T.singer || null };
  });
  return { name: str(S.name).trim() || 'Song', tpq: TPQ, tempos, sigs, tracks };
}
/* where things are: a tick's second, a second's tick, a bar's first tick, the bar a tick is in */
function clock(S) {
  const T = S.tempos, sec = [0];
  for (let i = 1; i < T.length; i++) sec.push(sec[i - 1] + (T[i].c - T[i - 1].c) * 60 / (T[i - 1].bpm * S.tpq));
  const bars = [];
  S.sigs.forEach((g, i) => { const len = g.num * S.tpq * 4 / g.den; bars.push({ bar: g.bar, at: i ? bars[i - 1].at + (g.bar - bars[i - 1].bar) * bars[i - 1].len : 0, len, num: g.num, den: g.den }); });
  const lastLE = (arr, key, v) => { let k = 0; for (let i = 0; i < arr.length; i++) if (key(arr[i]) <= v) k = i; else break; return k; };
  return {
    secOf(tick) { const i = lastLE(T, t => t.c, tick); return sec[i] + (tick - T[i].c) * 60 / (T[i].bpm * S.tpq); },
    tickOf(s) { const i = lastLE(sec, x => x, s); return T[i].c + (s - sec[i]) * T[i].bpm * S.tpq / 60; },
    bpmAt(tick) { return T[lastLE(T, t => t.c, tick)].bpm; },
    barTick(bar) { const B = bars[lastLE(bars, b => b.bar, bar)]; return B.at + (bar - B.bar) * B.len; },
    barAt(tick) { const B = bars[lastLE(bars, b => b.at, tick)], k = Math.max(0, Math.floor((tick - B.at) / B.len + 1e-9)); return { bar: B.bar + k, at: B.at + k * B.len, len: B.len, num: B.num, den: B.den }; },
    bars,
  };
}
const songEnd = S => S.tracks.reduce((m, T) => Math.max(m, T.notes.length ? T.notes[T.notes.length - 1].c + T.notes[T.notes.length - 1].d : 0), 0);
const trackEnd = T => T.notes.reduce((m, n) => Math.max(m, n.c + n.d), 0);
/* the note a tick belongs to: the one it is in, else the last one that began before it, else the first */
function noteAt(notes, tick) {
  let lo = 0, hi = notes.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (notes[m].c <= tick) { k = m; lo = m + 1; } else hi = m - 1; }
  return k < 0 ? notes[0] || null : notes[k];
}
/* a track's drawn pitch as stretches of the pitch itself: [[[tick, MIDI pitch], …], …] (one list a drawn stretch) */
function absRuns(T) {
  const runs = [];
  let cur = null;
  for (const q of T.dev) {
    if (q[1] === null) { cur = null; continue; }
    const n = noteAt(T.notes, q[0]);
    if (!n) continue;
    if (!cur) runs.push(cur = []);
    cur.push([q[0], n.p + q[1] / 100]);
  }
  return runs.filter(r => r.length > 1);
}
/* a track's drawn pitch as it is off the notes, in semitones, along the song: [[tick, semitones]] — 0 put right
   before and after every drawn stretch (a program that holds a curve's last value comes back to the note) */
function devPoints(T) {
  const out = [];
  let open = false, last = -1;
  const shut = () => { if (open) { last += 1; out.push([last, 0]); } open = false; };
  for (const q of T.dev) {
    if (q[1] === null) { shut(); continue; }
    if (q[0] <= last) continue;
    if (!open && q[0] - 1 > last) out.push([q[0] - 1, 0]);
    out.push([q[0], q[1] / 100]);
    last = q[0]; open = true;
  }
  shut();
  return out;
}
/* a curve's value as another program counts it: from this one's lowest … usual … highest to that one's, each side of
   the usual value on its own (so "nothing set" stays "nothing set") */
function rescale(C, lo, def, hi) {
  return v => {
    if (v >= C.def) { const span = C.max - C.def; return span > 0 ? def + (hi - def) * clamp((v - C.def) / span, 0, 1) : def; }
    const span = C.def - C.min;
    return span > 0 ? def - (def - lo) * clamp((C.def - v) / span, 0, 1) : def;
  };
}
/* The editor's parts → one song. parts: VParts (vocaledit.js: notes on / dur / key / lyric / phon / vib / glue in the
   part's own ticks, pitch [[tick, cents | null]], params by the singer's own ids with paramDefs saying which shared
   name each has — d.common); o: { name, mix: [{ vol, pan, mute, solo } | null] by part, pitch: false leaves the drawn
   pitch out, params: false the parameter curves, words: false the lyrics (every note "la") }. The tempo and the bars
   are the first part's. */
const COMMON = ['loudness', 'tension', 'breathiness', 'voicing', 'gender', 'tone', 'brightness', 'clearness', 'growl'];
function songOfParts(parts, o) {
  parts = list(parts).filter(p => p && Array.isArray(p.notes));
  o = o || {};
  const P0 = parts[0] || {}, k0 = TPQ / (P0.tpq > 0 ? P0.tpq : TPQ);
  const S = { name: o.name || P0.name || 'Song', tpq: TPQ, tempos: list(P0.tempo).map(t => ({ c: t.tick * k0, bpm: t.bpm })), sigs: list(P0.meter).map(m => ({ bar: m.bar, num: m.num, den: m.den })), tracks: [] };
  parts.forEach((P, i) => {
    const k = TPQ / (P.tpq > 0 ? P.tpq : TPQ), T = { name: P.name, mix: (Array.isArray(o.mix) && o.mix[i]) || P.mix || null, notes: [], dev: [], cv: {} };
    for (const n of P.notes) T.notes.push({ c: n.on * k, d: n.dur * k, p: n.key, l: o.words === false ? '' : n.lyric, ph: o.words === false ? '' : n.phon, glue: !!n.glue, vib: n.vib || null });
    if (o.pitch !== false) for (const q of list(P.pitch)) if (Array.isArray(q) && fin(q[0])) T.dev.push([q[0] * k, q[1] == null || !fin(q[1]) ? null : q[1]]);
    if (o.params !== false) for (const d of list(P.paramDefs)) {
      const id = d && (typeof d.common === 'string' ? d.common : COMMON.includes(d.id) ? d.id : d.id === 'toneShift' ? 'tone' : ''), pts = d && P.params && P.params[d.id];
      if (!id || !Array.isArray(pts) || !pts.length || T.cv[id] || id === 'pitchDelta') continue;
      T.cv[id] = { pts: pts.map(q => [q[0] * k, q[1]]), min: num(d.min, 0), max: num(d.max, 1), def: num(d.def, 0) };
    }
    S.tracks.push(T);
  });
  return tidy(S);
}
/* The page's score (seconds, its grid) → a song, where there are no editor parts to go by (score.notes s / e / p / l /
   t, score.names, score.grid { tempo: [{ q, bpm }], meter }, score.mix). picks: the part numbers wanted (all). */
function songOfScore(sc, o) {
  o = o || {};
  const g = obj(sc && sc.grid) || {}, S0 = tidy({ tempos: list(g.tempo).map(t => ({ c: t.q * TPQ, bpm: t.bpm })), sigs: list(g.meter), tracks: [] }), K = clock(S0);
  const names = list(sc && sc.names), picks = Array.isArray(o.picks) ? o.picks : names.map((_, i) => i);
  const tracks = picks.map(t => ({ name: names[t], mix: list(sc.mix)[t] || null, dev: [], cv: {},
    notes: list(sc.notes).filter(n => n && n.t === t).map(n => { const c = Math.round(K.tickOf(n.s)); return { c, d: Math.max(1, Math.round(K.tickOf(n.e)) - c), p: n.p, l: o.words === false ? '' : n.l, ph: n.ph || '', glue: !!n.glue }; }) }));
  return tidy({ name: o.name || (sc && sc.fileName) || 'Song', tempos: S0.tempos, sigs: S0.sigs, tracks });
}
/* ===================================================================== reading ====================================
   Each reader: the file's bytes → a song in ticks as index.html scoreOfTicks takes it ({ tpq, tempos, sigs, pre,
   tracks: [{ name, singer: null, mix, notes: [{ c, d, p, l, vb? }], pit: { abs: [[tick, pitch | NaN]], gap } }] }),
   plus what `dress` puts on the score's notes afterwards: a note's ph (its phonemes), a track's cvs ({ loudness:
   [[tick, dB]] … } — the lanes a score's part has: Synthesizer V's, vocaledit.js scorePart). They name no singers. */
const KINDS = [
  { kind: 'ACE Studio', re: /\.acep$/i, ext: ['acep'] },
  { kind: 'TuneLab', re: /\.(tlp|tlpx)$/i, ext: ['tlp', 'tlpx'] },
  { kind: 'VocalShifter', re: /\.vshp$/i, ext: ['vshp'] },
];
const reads = kind => KINDS.some(k => k.kind === kind);
const mixIn = (vol, pan, mute, solo) => { const m = {}; if (fin(vol)) m.vol = clamp(vol, -60, 24); if (fin(pan)) m.pan = clamp(pan, -1, 1); if (typeof mute === 'boolean') m.mute = mute; if (typeof solo === 'boolean') m.solo = solo; return Object.keys(m).length ? m : null; };
/* VOCALOID's Dynamics (0 … 127, 64 as it is) as decibels, and back: twice as loud is 6 dB */
const dynToDb = v => clamp(20 * Math.log10(Math.max(0.25, v) / 64), -48, 12);
const dbToDyn = d => clamp(Math.round(64 * Math.pow(10, d / 20)), 0, 127);

/* ---- ACE Studio (.acep) ----
   JSON { compressMethod: 'zstd', content: base64 }; unpacked, JSON again: tempos [{ position, bpm }], timeSignatures
   [{ barPos, numerator, denominator }], tracks [{ type ('sing'; 'audio': no notes), name, gain (dB), pan, mute, solo,
   patterns [{ pos, dur, clipPos, clipDur, notes [{ pos, dur, pitch, lyric }], parameters { pitchDelta [{ type: 'data',
   offset, values } | { type: 'anchor', points [x, y, …] }] } }] }]; 480 ticks a beat. A note's and a curve's place is
   counted from its pattern's; only what lies inside the pattern's clip (clipPos … clipPos + clipDur) sounds. pitchDelta
   is how far off the notes the pitch is, in semitones — 'data': a value a tick from offset on; 'anchor': points (a file
   TuneLab wrote keeps the pitch itself there: told by the size of the values). The pan is −10 … 10. */
function readAcep(bytes) {
  let j;
  try { j = JSON.parse(text(bytes)); } catch (e) { throw err("it isn't an ACE Studio project the player knows"); }
  if (!obj(j)) throw err("it isn't an ACE Studio project the player knows");
  let P = j;
  if (typeof j.content === 'string') {
    if (j.compressMethod && j.compressMethod !== 'zstd') throw err('it is packed in a way the player does not know (' + j.compressMethod + ')');
    const raw = b64dec(j.content);
    try { P = JSON.parse(text(j.compressMethod === 'zstd' ? unzstd(raw) : raw)); } catch (e) { throw e && e.say ? e : err('its packed data is damaged'); }
  }
  if (!obj(P) || !Array.isArray(P.tracks)) throw err("it isn't an ACE Studio project the player knows");
  const tracks = [];
  P.tracks.filter(obj).forEach(t => {
    if (t.type === 'audio' || !Array.isArray(t.patterns)) return;
    const pan = num(t.pan, NaN), T = { name: str(t.name).trim() || 'Track ' + (tracks.length + 1), singer: null, mix: mixIn(num(t.gain, NaN), fin(pan) ? pan / (Math.abs(pan) <= 1 ? 1 : Math.abs(pan) <= 10 ? 10 : 100) : NaN, typeof t.mute === 'boolean' ? t.mute : undefined, typeof t.solo === 'boolean' ? t.solo : undefined), notes: [], pit: null };
    const dv = []; // [tick, semitones off the note | NaN] or, from TuneLab, the pitch itself
    let isAbs = false;
    for (const pt of t.patterns.filter(obj)) {
      if (pt.enabled === false) continue;
      const at = num(pt.pos, 0), cp = num(pt.clipPos, 0), cd = num(pt.clipDur, 0), lo = cd > 0 ? at + cp : -Infinity, hi = cd > 0 ? at + cp + cd : Infinity;
      for (const n of list(pt.notes).filter(obj)) {
        const c = at + num(n.pos, 0), d = num(n.dur, 0);
        if (!(d > 0) || c < lo || c >= hi) continue;
        const l = str(n.lyric).trim(), o = { c, d: Math.min(d, hi - c), p: num(n.pitch, NaN), l: l || 'a' };
        const ph = str(n.pronunciation || n.syllable).trim();
        if (ph) o.ph = ph;
        T.notes.push(o);
      }
      for (const cv of list(obj(pt.parameters) && pt.parameters.pitchDelta).filter(obj)) {
        if (Array.isArray(cv.points)) {
          const ps = cv.points.map(x => num(x, NaN));
          if (ps.some((y, i) => (i & 1) && Math.abs(y) > 36)) isAbs = true;
          for (let i = 0; i + 1 < ps.length; i += 2) if (fin(ps[i]) && fin(ps[i + 1])) dv.push([at + ps[i], ps[i + 1]]);
          dv.push([NaN, NaN]);
        } else if (Array.isArray(cv.values)) {
          const off = at + num(cv.offset, 0);
          cv.values.forEach((y, i) => { y = num(y, NaN); if (fin(y)) dv.push([off + i, y]); });
          dv.push([NaN, NaN]);
        }
      }
    }
    if (!T.notes.length) return;
    T.notes.sort((a, b) => a.c - b.c);
    T.pit = pitOf(T.notes, dv, isAbs);
    tracks.push(T);
  });
  if (!tracks.length) throw err('it has no notes');
  return { tpq: 480, tempos: list(P.tempos).filter(obj).map(t => ({ c: num(t.position, 0), bpm: num(t.bpm, NaN) })),
    sigs: list(P.timeSignatures).filter(obj).map(g => ({ bar: num(g.barPos, num(g.measurePosition, 0)), num: num(g.numerator, NaN), den: num(g.denominator, NaN) })), pre: 0, tracks };
}
/* drawn pitch → what scoreOfTicks takes (pit.abs: the pitch itself, NaN where a stretch ends). pts: [tick, value] in
   file order with [NaN, NaN] between stretches; abs: the values are the pitch itself — else semitones off the note */
function pitOf(notes, pts, isAbs) {
  const out = [];
  let open = false, last = -Infinity;
  for (const q of pts) {
    if (!fin(q[0]) || !fin(q[1])) { if (open) out.push([last + 1e-3, NaN]); open = false; continue; }
    if (q[0] <= last) continue;
    let y = q[1];
    if (!isAbs) { const n = noteAt(notes, q[0]); if (!n) continue; y += n.p; }
    out.push([q[0], y]); last = q[0]; open = true;
  }
  if (open) out.push([last + 1e-3, NaN]);
  return out.filter(q => fin(q[1])).length > 1 ? { abs: out, gap: 0 } : null; // (gap 0: only the breaks said are holes — drawn points may lie far apart)
}

/* ---- TuneLab (.tlp: JSON; .tlpx: the same as CBOR) ----
   { version (0), tempos [{ pos, bpm }], timeSignatures [{ barIndex, numerator, denominator }], tracks [{ name, gain
   (dB), pan (−1 … 1), mute, solo, parts [{ type: 'midi' | 'audio', name, pos, dur, voice { type, id }, notes [{ pos,
   dur, pitch, lyric, pronunciation, leadingPhonemes / bodyPhonemes [{ symbol }] }], pitch [[x, y, x, y, …], …] (the
   pitch itself, a list a drawn stretch), vibratos [{ pos, dur, frequency (Hz), amplitude (semitones) }], automations {
   Volume: { default, values [x, y, …] } (dB) … } }] }] }; 480 ticks a beat; everything in a part is counted from the
   part's pos. A track is its midi parts, one after the other. */
function readTlp(bytes) {
  const u8 = u8of(bytes);
  let j = null;
  const first = u8.find(b => b > 32 && b !== 0xef && b !== 0xbb && b !== 0xbf);
  try { j = first === 0x7b ? JSON.parse(text(u8)) : cborRead(u8); } catch (e) { throw err("it isn't a TuneLab project the player knows"); }
  if (!obj(j) || !Array.isArray(j.tracks)) throw err("it isn't a TuneLab project the player knows");
  if (num(j.version, 0) > 0) throw err('it was made by a newer TuneLab than the player knows');
  const tracks = [];
  j.tracks.filter(obj).forEach(t => {
    const T = { name: str(t.name).trim() || 'Track ' + (tracks.length + 1), singer: null, mix: mixIn(num(t.gain, NaN), num(t.pan, NaN), typeof t.mute === 'boolean' ? t.mute : undefined, typeof t.solo === 'boolean' ? t.solo : undefined), notes: [], pit: null, cvs: {} };
    const abs = [], vibs = [];
    for (const pt of list(t.parts).filter(obj)) {
      if (pt.type !== 'midi') continue;
      const at = num(pt.pos, 0);
      for (const n of list(pt.notes).filter(obj)) {
        const o = { c: at + num(n.pos, 0), d: num(n.dur, 0), p: num(n.pitch, NaN), l: str(n.lyric).trim() };
        const ph = list(n.leadingPhonemes).concat(list(n.bodyPhonemes)).map(x => str(x && x.symbol).trim()).filter(Boolean).join(' ');
        if (ph) o.ph = ph;
        T.notes.push(o);
      }
      for (const run of list(pt.pitch)) { const a = list(run).map(x => num(x, NaN)); for (let i = 0; i + 1 < a.length; i += 2) abs.push([at + a[i], a[i + 1]]); abs.push([NaN, NaN]); }
      for (const v of list(pt.vibratos).filter(obj)) vibs.push({ c: at + num(v.pos, 0), d: num(v.dur, 0), f: num(v.frequency, 0), a: num(v.amplitude, 0) });
      const A = obj(pt.automations) || {}, vol = obj(A.Volume) && list(A.Volume.values).map(x => num(x, NaN));
      if (vol) for (let i = 0; i + 1 < vol.length; i += 2) if (fin(vol[i]) && fin(vol[i + 1])) (T.cvs.loudness || (T.cvs.loudness = [])).push([at + vol[i], clamp(vol[i + 1], -48, 12)]);
    }
    if (!T.notes.length) return;
    T.notes.sort((a, b) => a.c - b.c);
    for (const v of vibs) { const n = T.notes.find(x => v.c >= x.c && v.c < x.c + x.d); if (n && !n.vb && v.d > 0 && v.f > 0 && v.a > 0) n.vb = v; }
    T.pit = pitOf(T.notes, abs, true);
    tracks.push(T);
  });
  if (!tracks.length) throw err('it has no notes');
  return { tpq: 480, tempos: list(j.tempos).filter(obj).map(t => ({ c: num(t.pos, 0), bpm: num(t.bpm, NaN) })),
    sigs: list(j.timeSignatures).filter(obj).map(g => ({ bar: num(g.barIndex, 0), num: num(g.numerator, NaN), den: num(g.denominator, NaN) })), pre: 0, tracks };
}

/* ---- VocalShifter (.vshp) ----
   Chunks, each a 4-letter tag, its length (32 bits, little-endian) and that many bytes: PRJP the project (sample rate
   at 16, the time signature at 20 and 24, the tempo — a 64-bit float — at 32), TRKP a track begins, ITMP an item's
   file name, ITMD the item's data — chunks again: Itmp (the sound's sample count at 0, its sample rate at 4, how many
   pitch points at 20), Ctrp a pitch point (at least 96 bytes: the pitch in cents, 16 bits, at 2; how loud, a 64-bit
   float, at 40), Note the notes (32 bytes each: the first pitch point, how many, the pitch in cents). The points are
   evenly spread over the sound. It is a project for tuning a recording: its notes have no words ("a"; a note that
   begins where the one before ends goes on with it: "-"), the points are the pitch drawn, how loud they are the
   Loudness lane (the loudest point 12 dB up, as TuneLab reads it — so the shape is what counts). */
function readVshp(bytes) {
  const u8 = u8of(bytes), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = p => String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
  const i32 = (p, d, end) => (p + 4 <= (end == null ? u8.length : end) ? dv.getInt32(p, true) : d);
  let bpm = 120, sn = 4, sd = 4, rate = 44100, T = null, itemName = '', seen = 0;
  const tracks = [];
  for (let p = 0; p + 8 <= u8.length;) {
    const id = tag(p), len = dv.getInt32(p + 4, true), a = p + 8, e = a + len;
    if (len < 0 || e > u8.length) { if (!seen) throw err("it isn't a VocalShifter project the player knows"); break; }
    seen++;
    if (id === 'PRJP') {
      if (len >= 20) rate = i32(a + 16, rate, e) || rate;
      if (len >= 28) { sn = Math.max(1, i32(a + 20, sn, e)); sd = Math.max(1, i32(a + 24, sd, e)); }
      if (len >= 40) { const b = dv.getFloat64(a + 32, true); if (b > 0 && isFinite(b)) bpm = b; }
    } else if (id === 'TRKP') { T = { name: 'Track ' + (tracks.length + 1), singer: null, mix: null, notes: [], abs: [], cvs: {} }; tracks.push(T); }
    else if (id === 'ITMP') { let z = a; while (z < e && u8[z]) z++; itemName = z > a ? new TextDecoder('utf-8').decode(u8.subarray(a, z)).replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '') : ''; }
    else if (id === 'ITMD') {
      if (!T) { T = { name: 'Track 1', singer: null, mix: null, notes: [], abs: [], cvs: {} }; tracks.push(T); }
      let samples = 0, irate = rate, count = 0, noteAt0 = -1, noteLen = 0;
      const pts = [];
      for (let q = a; q + 8 <= e;) {
        const sid = tag(q), sl = dv.getInt32(q + 4, true), sa = q + 8;
        if (sl < 0 || sa + sl > e) break;
        if (sid === 'Itmp') { if (sl >= 8) { samples = i32(sa, 0, e); irate = i32(sa + 4, irate, e) || irate; } if (sl >= 24) count = i32(sa + 20, 0, e); }
        else if (sid === 'Ctrp' && sl >= 96) { const dyn = dv.getFloat64(sa + 40, true); pts.push([dv.getInt16(sa + 2, true), dyn > 0 && isFinite(dyn) ? dyn : 0]); }
        else if (sid === 'Note') { noteAt0 = sa; noteLen = sl; }
        q = sa + sl;
      }
      if (pts.length) {
        const n = count > 0 ? count : pts.length, each = samples > 0 && irate > 0 ? samples / irate / n : 0.005, tk = i => i * each * bpm / 60 * 480;
        const mine = [];
        let before = -1;
        for (let r = 0; noteAt0 >= 0 && r + 32 <= noteLen; r += 32) {
          const i0 = dv.getInt32(noteAt0 + r, true), k = dv.getInt32(noteAt0 + r + 4, true), key = Math.round(dv.getInt32(noteAt0 + r + 8, true) / 100);
          if (i0 < 0 || k <= 0 || key < 0 || key > 127) continue;
          const c = tk(i0), d = Math.max(1, tk(i0 + k) - c);
          mine.push({ c, d, p: key, l: Math.abs(c - before) < 1 ? '-' : 'a' });
          before = c + d;
        }
        const inNote = t => !mine.length || mine.some(x => t >= x.c && t <= x.c + x.d);
        pts.forEach((pt, i) => { const t = tk(i); if (pt[0] > 0 && pt[0] < 12700 && inNote(t)) T.abs.push([t, pt[0] / 100]); else T.abs.push([NaN, NaN]); });
        T.abs.push([NaN, NaN]);
        const top = pts.reduce((m, x) => Math.max(m, x[1]), 0);
        if (top > 0) {
          const L = T.cvs.loudness || (T.cvs.loudness = []);
          let lastV = null;
          pts.forEach((pt, i) => { const v = pt[1] > 0 ? clamp(20 * Math.log10(pt[1] / top) + 12, -12, 12) : -12; if (lastV === null || Math.abs(v - lastV) > 0.02 || i === pts.length - 1) { L.push([tk(i), v]); lastV = v; } });
        }
        if (mine.length && itemName && /^Track \d+$/.test(T.name)) T.name = itemName;
        T.notes.push(...mine);
      }
      itemName = '';
    }
    p = e;
  }
  const out = tracks.filter(t => t.notes.length).map(t => { t.notes.sort((a, b) => a.c - b.c); const pit = pitOf(t.notes, t.abs, true); return { name: t.name, singer: null, mix: null, notes: t.notes, pit, cvs: t.cvs }; });
  if (!seen) throw err("it isn't a VocalShifter project the player knows");
  if (!out.length) throw err('it has no notes');
  return { tpq: 480, tempos: [{ c: 0, bpm }], sigs: [{ bar: 0, num: sn, den: sd }], pre: 0, tracks: out };
}

/* read(kind, bytes) → the song for scoreOfTicks (its tracks keep what dress wants: cvs, the notes' ph) */
function read(kind, bytes) {
  if (kind === 'ACE Studio') return readAcep(bytes);
  if (kind === 'TuneLab') return readTlp(bytes);
  if (kind === 'VocalShifter') return readVshp(bytes);
  throw err("it isn't a kind of file the player knows");
}
/* What a song has more than scoreOfTicks takes, onto the score it made: each note's phonemes (n.ph) and the tracks'
   lanes (n.cv: { lane: [[second, value]] } on the note a point falls in or after — vocaledit.js scorePart). song: as
   read() gave it (tracks[i].notes in the order given; .cvs: { lane: [[tick, value]] }); the ticks are the song's own,
   before `pre`. Never throws: a score it can't match is left as it is. */
function dress(score, song) {
  try {
    if (!score || !Array.isArray(score.notes) || !song) return score;
    const tpq = song.tpq > 0 ? song.tpq : 480, K = gridClock(score.grid), sec = tick => K.secOf((tick - (song.prefix || 0)) / tpq * TPQ);
    list(song.tracks).forEach((T, ti) => {
      const mine = score.notes.filter(n => n.t === ti);
      const src = list(T.notes).filter(n => n && n.d > 0 && fin(n.d) && fin(n.p) && fin(n.c) && n.c - (song.prefix || 0) + n.d > 0).map((n, i) => [n, i]).sort((a, b) => a[0].c - b[0].c || a[1] - b[1]).map(x => x[0]);
      if (src.length === mine.length) src.forEach((n, i) => { if (n.ph && !mine[i].ph && mine[i].p === n.p) mine[i].ph = String(n.ph); });
      if (!mine.length || !obj(T.cvs)) return;
      const at = s => { let lo = 0, hi = mine.length - 1, k = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (mine[m].s <= s) { k = m; lo = m + 1; } else hi = m - 1; } return mine[k]; };
      for (const id of Object.keys(T.cvs)) {
        const pts = list(T.cvs[id]).filter(q => Array.isArray(q) && fin(q[0]) && fin(q[1])).sort((a, b) => a[0] - b[0]);
        if (pts.length > 400000) continue;
        for (const q of pts) { const s = sec(q[0]); if (!(s >= 0)) continue; const n = at(s), cv = n.cv || (n.cv = {}); (cv[id] || (cv[id] = [])).push([s, q[1]]); }
      }
    });
  } catch (e) {}
  return score;
}
/* a score's own clock (score.grid.tempo: [{ q: quarter notes, bpm }]) counted in 480 ticks */
function gridClock(grid) {
  const g = obj(grid) || {};
  return clock(tidy({ tempos: list(g.tempo).map(t => ({ c: t.q * TPQ, bpm: t.bpm })), sigs: list(g.meter), tracks: [] }));
}

/* A score (seconds) whose notes keep their BEATS under another tempo: each time is counted in beats by the score's own
   grid and put where `grid` has that beat — the notes, the pitch lines, the lanes and drawn pitch on the notes. →
   a new score with that grid (the one given is not changed). Import tracks' "Keep the beats". */
function alignScore(sc, grid) {
  if (!sc || !Array.isArray(sc.notes)) return sc;
  const A = gridClock(sc.grid), B = gridClock(grid), f = s => (fin(s) ? B.secOf(A.tickOf(Math.max(0, s))) : s);
  const notes = sc.notes.map(n => {
    const o = Object.assign({}, n, { s: f(n.s), e: f(n.e) });
    if (obj(n.cv)) { o.cv = {}; for (const id of Object.keys(n.cv)) o.cv[id] = list(n.cv[id]).map(q => (Array.isArray(q) ? [f(q[0]), q[1]] : q)); }
    if (Array.isArray(n.pd)) o.pd = n.pd.map(q => (Array.isArray(q) ? [f(q[0]), q[1]] : q));
    return o;
  });
  const pitch = Array.isArray(sc.pitch) ? sc.pitch.map(L => (L && L.s && typeof L.s.length === 'number' ? Object.assign({}, L, { s: Float32Array.from(L.s, f) }) : L)) : sc.pitch;
  return Object.assign({}, sc, { notes, pitch, grid: grid || sc.grid });
}
/* ---- more(kind, score, get) : what the page's own readers leave in a file they read ----
   kind: the page's name for the file's kind; get: { bytes(): the file's bytes, json(): a VOCALOID project's
   sequence.json (the page opens the zip) }. → the score, dressed (never throws, never waits where there is nothing).
     VOCALOID (.vpr / .vprx)  a part's controllers by name → Loudness (dynamics), Breathiness (breathiness, air),
                              Tension (brightness), Gender (character)
     VOCALOID (.vsqx)         a part's control changes: DYN, BRE, BRI, GEN the same way
     USTX                     a part's curve "dyn" (tenths of a dB) → Loudness */
const V_LANES = { dynamics: ['loudness', dynToDb], breathiness: ['breathiness', v => clamp(v / 127, 0, 1)], air: ['breathiness', v => clamp(v / 127, 0, 1)], brightness: ['tension', v => clamp((v - 64) / 64, -1, 1)], character: ['gender', v => clamp(v / 64, -1, 1)] };
const X_LANES = { D: 'dynamics', DYN: 'dynamics', B: 'breathiness', BRE: 'breathiness', R: 'brightness', BRI: 'brightness', G: 'gender', GEN: 'gender' };
function lanesOfVpr(j) {
  const tracks = [];
  for (const tr of list(j && j.tracks).filter(obj)) {
    if (!list(tr.parts).some(p => obj(p) && Array.isArray(p.notes) && p.notes.length)) continue; // (a track with no notes is no part of the score: an audio track)
    const cvs = {};
    for (const P of list(tr.parts).filter(obj)) {
      const at = num(P.pos, 0);
      for (const C of list(P.controllers).filter(obj)) {
        const L = V_LANES[str(C.name)];
        if (!L) continue;
        for (const e of list(C.events).filter(obj)) if (fin(num(e.pos, NaN)) && fin(num(e.value, NaN))) (cvs[L[0]] || (cvs[L[0]] = [])).push([at + num(e.pos, 0), L[1](num(e.value, 0))]);
      }
    }
    tracks.push({ cvs });
  }
  return { tpq: 480, prefix: 0, tracks };
}
function lanesOfVsqx(xml) {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(String(xml).replace(/^\uFEFF/, ''), 'application/xml'), root = doc && doc.documentElement;
  if (!root) return null;
  const kids = (el, name) => [...el.children].filter(c => c.tagName === name), one = (el, name) => kids(el, name)[0] || null, tx = (el, name) => { const k = el && one(el, name); return k ? k.textContent : ''; };
  const v3 = root.tagName === 'vsq3', M = one(root, 'masterTrack');
  const pre = Math.max(0, Math.round(num(tx(M, 'preMeasure'), 0))), sg = M && one(M, 'timeSig'), nu = num(tx(sg, v3 ? 'nume' : 'nu'), 4), de = num(tx(sg, v3 ? 'denomi' : 'de'), 4), tpq = num(tx(M, 'resolution'), 480);
  const tracks = [];
  for (const tr of kids(root, 'vsTrack')) {
    const cvs = {};
    let any = false;
    for (const P of kids(tr, v3 ? 'musicalPart' : 'vsPart')) {
      const at = num(tx(P, v3 ? 'posTick' : 't'), 0);
      if (kids(P, 'note').length) any = true;
      for (const cc of kids(P, v3 ? 'mCtrl' : 'cc')) {
        const t = num(tx(cc, v3 ? 'posTick' : 't'), NaN), a = one(cc, v3 ? 'attr' : 'v'), idA = a ? [...a.attributes].find(x => x.name === 'id') : null, id = idA ? X_LANES[str(idA.value)] : null, val = a ? num(a.textContent, NaN) : NaN;
        if (!id || !fin(t) || !fin(val)) continue;
        const L = id === 'gender' ? ['gender', v => clamp((v - 64) / 64, -1, 1)] : V_LANES[id];
        (cvs[L[0]] || (cvs[L[0]] = [])).push([at + t, L[1](val)]);
      }
    }
    if (any) tracks.push({ cvs });
  }
  return { tpq, prefix: pre * nu * tpq * 4 / de, tracks };
}
/* an OpenUtau project's text: each voice part's "dyn" curve (xs: ticks in the part, ys: tenths of a dB), by its
   track_no. Read line by line (the page's own reader has the notes; this takes only the curves) */
function lanesOfUstx(txt) {
  const lines = String(txt).split(/\r?\n/), parts = [];
  let inVoice = false, cur = null, cv = null, key = '';
  const nums = s => { const m = /\[(.*)\]/.exec(s); return m ? m[1].split(',').map(x => +x.trim()).filter(x => isFinite(x)) : null; };
  for (const ln of lines) {
    if (/^[A-Za-z_]/.test(ln)) { inVoice = /^voice_parts:/.test(ln); cur = null; cv = null; continue; }
    if (!inVoice) continue;
    let m;
    if (/^- /.test(ln)) { cur = { at: 0, track: 0, curves: [] }; parts.push(cur); cv = null; }
    if (!cur) continue;
    if ((m = /^[- ] position:\s*(-?\d+)/.exec(ln))) cur.at = +m[1];
    else if ((m = /^[- ] track_no:\s*(\d+)/.exec(ln))) cur.track = +m[1];
    else if (/^  curves:/.test(ln)) cv = null;
    else if ((m = /^  - (xs|ys|abbr):\s*(.*)$/.exec(ln))) { cv = { xs: [], ys: [], abbr: '' }; cur.curves.push(cv); key = m[1]; if (key === 'abbr') cv.abbr = m[2].trim(); else { const a = nums(m[2]); if (a) cv[key] = a; } }
    else if (cv && (m = /^    (xs|ys|abbr):\s*(.*)$/.exec(ln))) { key = m[1]; if (key === 'abbr') cv.abbr = m[2].trim(); else { const a = nums(m[2]); if (a) cv[key] = a; } }
    else if (cv && (key === 'xs' || key === 'ys') && (m = /^\s+- (-?[\d.]+)\s*$/.exec(ln))) cv[key].push(+m[1]);
  }
  return parts;
}
async function more(kind, score, get, name) {
  try {
    if (!score || !Array.isArray(score.notes) || !get) return score;
    if (kind === 'VOCALOID' && /\.vprx?$/i.test(name || '')) { const j = await get.json(); if (j) dress(score, lanesOfVpr(j)); }
    else if (kind === 'VOCALOID' && /\.vsqx$/i.test(name || '')) { const L = lanesOfVsqx(text(await get.bytes())); if (L) dress(score, L); }
    else if (kind === 'USTX') {
      const parts = lanesOfUstx(text(await get.bytes())), by = new Map();
      for (const P of parts) for (const C of P.curves) if (C.abbr === 'dyn' && C.xs.length && C.xs.length === C.ys.length) { const a = by.get(P.track) || []; C.xs.forEach((x, i) => a.push([P.at + x, clamp(C.ys[i] / 10, -48, 12)])); by.set(P.track, a); }
      // (the page's reader numbers the parts by the tracks that have notes, in the file's order of tracks)
      const used = [...new Set(parts.map(p => p.track))].sort((a, b) => a - b);
      if (by.size && used.length === list(score.names).length) dress(score, { tpq: 480, prefix: 0, tracks: used.map(t => ({ cvs: by.has(t) ? { loudness: by.get(t) } : {} })) });
    }
  } catch (e) {}
  return score;
}
/* a UtaFormatix track's pitch → what scoreOfTicks takes (T.pit). pitch: { ticks: [], values: [] (semitones; null: a
   break), isAbsolute } — off the notes unless it says the pitch itself */
function ufPit(track) {
  try {
    const P = obj(track && track.pitch), tk = list(P && P.ticks), vs = list(P && P.values);
    if (!P || tk.length < 2 || tk.length !== vs.length) return null;
    const notes = list(track.notes).filter(obj).map(n => ({ c: num(n.tickOn, 0), d: num(n.tickOff, 0) - num(n.tickOn, 0), p: num(n.key, NaN) })).filter(n => n.d > 0 && fin(n.p)).sort((a, b) => a.c - b.c);
    return pitOf(notes, tk.map((t, i) => (vs[i] == null || !fin(num(vs[i], NaN)) ? [NaN, NaN] : [num(t, NaN), num(vs[i], NaN)])), P.isAbsolute === true);
  } catch (e) { return null; }
}
Object.assign(IO, { KINDS, reads, read, dress, more, ufPit, alignScore, dynToDb, dbToDyn, _r: { readAcep, readTlp, readVshp, lanesOfVpr, lanesOfVsqx, lanesOfUstx, pitOf, gridClock } });
/* ===================================================================== writing ====================================
   write(format, song, o) → { name, bytes (Uint8Array), type }. song: any song (tidy makes it sure); o: { name: the
   file's name without its ending (the song's name), lead: false leaves out the empty bar VOCALOID's and CeVIO's files
   begin with, charset: 'utf8' for a .ust / .vsq in UTF-8 whatever its words (else Shift_JIS where every word fits, as
   UTAU and VOCALOID2 themselves write) }. */
const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const cdata = s => '<![CDATA[' + String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/]]>/g, ']]]]><![CDATA[>') + ']]>';
const fileBase = s => (String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Song');
const r3 = v => Math.round(v * 1000) / 1000;
const isWord = l => !!l && l !== '-' && l !== '+';
/* the notes' words as a program wants them. how: 'hyphen' — a word over several notes is typed "sum-" "mer" (VOCALOID,
   as the page reads it back) · 'plus' — the whole word on its first note, "+" on the others (Synthesizer V, OpenUtau)
   · 'plain' — as they are. blank: what a note with no word gets. hold: what "-" (the note goes on) is there. */
function wordsOf(notes, how, blank, hold) {
  const out = notes.map(n => n.l);
  for (let i = 0; i < notes.length; i++) {
    if (!out[i]) { out[i] = blank; continue; }
    if (out[i] === '-') { out[i] = hold || '-'; continue; }
    if (how === 'hyphen' && isWord(notes[i].l) && notes[i + 1] && notes[i + 1].glue && isWord(notes[i + 1].l) && !/-$/.test(out[i])) out[i] += '-';
    if (how === 'plus' && notes[i].glue && i > 0 && isWord(notes[i].l)) { let k = i - 1; while (k > 0 && out[k] === '+') k--; if (isWord(notes[k].l) && out[k] !== blank) { out[k] += notes[i].l; out[i] = '+'; } }
  }
  return out;
}
/* the drawn pitch as steps a program that holds each value can take: [[tick, semitones off the note]] every `step`
   ticks along each drawn stretch, 0 after it */
function devSteps(T, step) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length) {
      let k = 0;
      const a = run[0][0], b = run[run.length - 1][0];
      for (let x = a; x <= b; x += step) { while (k + 1 < run.length && run[k + 1][0] <= x) k++; const p = run[k], q = run[k + 1]; const v = q && q[0] > p[0] ? p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]) : p[1]; if (!out.length || out[out.length - 1][0] < x) out.push([x, v / 100]); }
      const end = Math.max(b, out[out.length - 1][0]) + 1;
      out.push([end, 0]);
    }
    run = [];
  };
  for (const q of T.dev) { if (q[1] === null) flush(); else if (!run.length || q[0] > run[run.length - 1][0]) run.push(q); }
  flush();
  return out.filter((q, i) => !(i && out[i - 1][1] === q[1]));
}
const bendRange = pts => { const m = pts.reduce((a, q) => Math.max(a, Math.abs(q[1])), 0); return m <= 2 ? 2 : m <= 12 ? 12 : 24; };
const bendOf = (semi, range) => clamp(Math.round(semi / range * (semi >= 0 ? 8191 : 8192)), -8192, 8191);
/* a curve as another program's numbers: [[tick, value]] (whole numbers unless said), one a tick, no value twice running */
function lane(T, id, lo, def, hi, whole) {
  const C = T.cv[id];
  if (!C) return [];
  const f = id === 'loudness' && lo === 0 && hi === 127 && C.def === 0 && C.min < 0 && C.max > 0 && C.max <= 24 ? dbToDyn : rescale(C, lo, def, hi);
  const out = [];
  for (const q of C.pts) { const v = whole === false ? r3(f(q[1])) : Math.round(f(q[1])); if (!out.length || out[out.length - 1][1] !== v) out.push([q[0], v]); }
  return out;
}
const loudDb = (T, lo, hi) => { const C = T.cv.loudness; if (!C) return []; const dB = C.def === 0 && C.min < 0 && C.max > 0 && C.max <= 24; return C.pts.map(q => [q[0], r3(dB ? clamp(q[1], lo, hi) : rescale(C, lo, 0, hi)(q[1]))]); };
let SJ = null;
/* text → Shift_JIS bytes, or null where a character has no place in it (the table is found by decoding every code) */
function sjis(s) {
  if (!SJ) {
    SJ = new Map();
    try {
      const td = new TextDecoder('shift_jis', { fatal: true });
      for (let a = 0xa1; a <= 0xdf; a++) { try { const ch = td.decode(Uint8Array.of(a)); if (ch.length === 1 && !SJ.has(ch)) SJ.set(ch, [a]); } catch (e) {} }
      for (let a = 0x81; a <= 0xfc; a++) { if (a >= 0xa0 && a <= 0xdf) continue; for (let b = 0x40; b <= 0xfc; b++) { try { const ch = td.decode(Uint8Array.of(a, b)); if (ch.length === 1 && ch !== '\ufffd' && !SJ.has(ch)) SJ.set(ch, [a, b]); } catch (e) {} } }
    } catch (e) {}
  }
  const out = [];
  for (const ch of String(s)) { const c = ch.charCodeAt(0); if (ch.length === 1 && c < 0x80) out.push(c); else { const b = SJ.get(ch); if (!b) return null; out.push(...b); } }
  return Uint8Array.from(out);
}
const uuid = () => { const h = n => { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16); return s; }; return h(8) + '-' + h(4) + '-4' + h(3) + '-a' + h(3) + '-' + h(12); };

/* ---- Synthesizer V (.svp, the kind Studio 1 and Studio 2 both open) ---- */
const BLICK = 705600000;
function writeSvp(S) {
  const b = tick => Math.round(tick * BLICK / S.tpq), COL = ['ff7db235', 'ff3b8fd9', 'ffd98f3b', 'ffb23b7d', 'ff3bb2a4', 'ff8f6bd9'];
  const flat = pts => { const a = []; for (const q of pts) a.push(b(q[0]), q[1]); return a; };
  const tracks = S.tracks.map((T, i) => {
    const id = uuid(), words = wordsOf(T.notes, 'plus', 'la'), par = {};
    par.pitchDelta = { mode: 'cubic', points: flat(devPoints(T).map(q => [q[0], clamp(q[1] * 100, -1198, 1200)])) };
    par.vibratoEnv = { mode: 'cubic', points: [] };
    par.loudness = { mode: 'cubic', points: flat(loudDb(T, -48, 12)) };
    for (const [id2, src, lo, def, hi] of [['tension', 'tension', -1, 0, 1], ['breathiness', 'breathiness', -1, 0, 1], ['voicing', 'voicing', 0, 1, 1], ['gender', 'gender', -1, 0, 1], ['toneShift', 'tone', -1200, 0, 1200]]) par[id2] = { mode: 'cubic', points: flat(lane(T, src, lo, def, hi, false)) };
    if (!T.cv.tension && T.cv.brightness) par.tension.points = flat(lane(T, 'brightness', -1, 0, 1, false));
    return { name: T.name, dispColor: COL[i % COL.length], dispOrder: i, renderEnabled: false, mixer: { gainDecibel: T.mix.vol, pan: T.mix.pan, mute: T.mix.mute, solo: T.mix.solo, display: true },
      mainGroup: { name: 'main', uuid: id, parameters: par, notes: T.notes.map((n, k) => {
        const attributes = {};
        if (n.vib) { attributes.tF0VbrStart = n.vib.start; attributes.tF0VbrLeft = n.vib.fadeIn; attributes.tF0VbrRight = n.vib.fadeOut; attributes.dF0Vbr = n.vib.depth; attributes.fF0Vbr = n.vib.rate; }
        return { onset: b(n.c), duration: Math.max(1, b(n.c + n.d) - b(n.c)), lyrics: words[k], phonemes: n.ph, pitch: n.p, detune: 0, attributes };
      }) },
      mainRef: { groupID: id, blickOffset: 0, pitchOffset: 0, isInstrumental: false, database: { name: '', language: '', phoneset: '' }, dictionary: '', voice: {} }, groups: [] };
  });
  return utf8(JSON.stringify({ version: 119, time: { meter: S.sigs.map(g => ({ index: g.bar, numerator: g.num, denominator: g.den })), tempo: S.tempos.map(t => ({ position: b(t.c), bpm: t.bpm })) }, library: [], tracks,
    renderConfig: { destination: './', filename: 'untitled', numChannels: 1, aspirationFormat: 'noAspiration', bitDepth: 16, sampleRate: 44100, exportMixDown: true } }));
}

/* ---- OpenUtau (.ustx): YAML ---- */
function writeUstx(S) {
  const K = clock(S), q = s => JSON.stringify(String(s)), L = [];
  L.push('name: ' + q(S.name), "comment: ''", 'output_dir: Vocal', 'cache_dir: UCache', 'ustx_version: "0.6"', 'resolution: 480', 'bpm: ' + r3(S.tempos[0].bpm), 'beat_per_bar: ' + S.sigs[0].num, 'beat_unit: ' + S.sigs[0].den, 'expressions: {}');
  L.push('time_signatures:');
  for (const g of S.sigs) L.push('- bar_position: ' + g.bar, '  beat_per_bar: ' + g.num, '  beat_unit: ' + g.den);
  L.push('tempos:');
  for (const t of S.tempos) L.push('- position: ' + t.c, '  bpm: ' + r3(t.bpm));
  L.push('tracks:');
  S.tracks.forEach(T => L.push("- singer: ''", '  phonemizer: OpenUtau.Core.DefaultPhonemizer', '  renderer_settings: {}', '  track_name: ' + q(T.name), '  track_color: Blue', '  mute: ' + T.mix.mute, '  solo: ' + T.mix.solo, '  volume: ' + r3(clamp(T.mix.vol, -24, 12)), '  pan: ' + r3(T.mix.pan * 100)));
  L.push('voice_parts:');
  S.tracks.forEach((T, i) => {
    const words = wordsOf(T.notes, 'plus', 'a', '+~');
    L.push('- name: ' + q(T.name), "  comment: ''", '  track_no: ' + i, '  position: 0', '  notes:' + (T.notes.length ? '' : ' []'));
    T.notes.forEach((n, k) => {
      let vib = '{length: 0, period: 175, depth: 25, in: 10, out: 10, shift: 0, drift: 0, vol_link: 0}';
      if (n.vib) { const s0 = K.secOf(n.c), len = K.secOf(n.c + n.d) - s0, vl = Math.max(0, len - n.vib.start); if (vl > 0 && len > 0) vib = '{length: ' + r3(clamp(vl / len * 100, 0, 100)) + ', period: ' + r3(clamp(1000 / n.vib.rate, 5, 500)) + ', depth: ' + r3(clamp(n.vib.depth * 100, 5, 200)) + ', in: ' + r3(clamp(n.vib.fadeIn / vl * 100, 0, 100)) + ', out: ' + r3(clamp(Math.min(n.vib.fadeOut, vl - Math.min(vl, n.vib.fadeIn)) / vl * 100, 0, 100)) + ', shift: 0, drift: 0, vol_link: 0}'; }
      L.push('  - position: ' + n.c, '    duration: ' + n.d, '    tone: ' + n.p, '    lyric: ' + q(words[k]), '    pitch:', '      data:', '      - {x: -25, y: 0, shape: io}', '      - {x: 25, y: 0, shape: io}', '      snap_first: true', '    vibrato: ' + vib, '    phoneme_expressions: []', '    phoneme_overrides: []');
    });
    const curves = [], pd = devPoints(T), dyn = loudDb(T, -24, 12);
    if (pd.length) curves.push(['pitd', pd.map(p => p[0]), pd.map(p => Math.round(clamp(p[1] * 100, -1200, 1200)))]);
    if (dyn.length) curves.push(['dyn', dyn.map(p => p[0]), dyn.map(p => Math.round(p[1] * 10))]);
    L.push('  curves:' + (curves.length ? '' : ' []'));
    for (const c of curves) L.push('  - xs: [' + c[1].join(', ') + ']', '    ys: [' + c[2].join(', ') + ']', '    abbr: ' + c[0]);
  });
  L.push('wave_parts: []');
  return utf8(L.join('\n') + '\n');
}

/* ---- VOCALOID: what its three kinds of file share ---- */
const V_CC = [['dynamics', 'loudness', 0, 64, 127], ['breathiness', 'breathiness', 0, 0, 127], ['brightness', 'brightness', 0, 64, 127], ['clearness', 'clearness', 0, 0, 127], ['character', 'gender', 0, 64, 127], ['growl', 'growl', 0, 0, 127]];
function vLanes(T) { // { name: [[tick, 0 … 127]] } + the pitch bend and its range
  const out = {};
  for (const [name, id, lo, def, hi] of V_CC) { let a = lane(T, id, lo, def, hi); if (name === 'brightness' && !a.length && T.cv.tension) a = lane(T, 'tension', lo, def, hi); if (a.length) out[name] = a; }
  const pd = devSteps(T, 5);
  if (pd.length) { const range = bendRange(pd); out.pbs = range; out.pit = pd.map(q => [q[0], bendOf(q[1], range)]).filter((q, i, A) => !(i && A[i - 1][1] === q[1])); }
  return out;
}
const leadTicks = (S, o) => (o && o.lead === false ? 0 : S.sigs[0].num * S.tpq * 4 / S.sigs[0].den);

/* ---- VOCALOID4 (.vsqx) ---- */
function writeVsqx(S, o) {
  const lead = leadTicks(S, o), pre = lead ? 1 : 0, el = (n, v) => '<' + n + '>' + v + '</' + n + '>', cd = (n, v) => '<' + n + '>' + cdata(v) + '</' + n + '>';
  const X = ['<?xml version="1.0" encoding="UTF-8" standalone="no"?>', '<vsq4 xmlns="http://www.yamaha.co.jp/vocaloid/schema/vsq4/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.yamaha.co.jp/vocaloid/schema/vsq4/ vsq4.xsd">',
    cd('vender', 'Yamaha corporation'), cd('version', '4.0.0.3'),
    '<vVoiceTable><vVoice>' + el('bs', 0) + el('pc', 0) + cd('id', 'BCNFCY43LB2LZCD4') + cd('name', 'Voice') + '<vPrm>' + el('bre', 0) + el('bri', 0) + el('cle', 0) + el('gen', 0) + el('ope', 0) + '</vPrm></vVoice></vVoiceTable>',
    '<mixer><masterUnit>' + el('oDev', 0) + el('rLvl', 0) + el('vol', 0) + '</masterUnit>' + S.tracks.map((T, i) => '<vsUnit>' + el('tNo', i) + el('iGin', 0) + el('sLvl', -898) + el('sEnable', 0) + el('m', T.mix.mute ? 1 : 0) + el('s', T.mix.solo ? 1 : 0) + el('pan', clamp(64 + Math.round(T.mix.pan * 64), 0, 127)) + el('vol', clamp(Math.round(T.mix.vol * 10), -898, 60)) + '</vsUnit>').join('') +
      '<monoUnit>' + el('iGin', 0) + el('sLvl', -898) + el('sEnable', 0) + el('m', 0) + el('s', 0) + el('pan', 64) + el('vol', 0) + '</monoUnit><stUnit>' + el('iGin', 0) + el('m', 0) + el('s', 0) + el('vol', -129) + '</stUnit></mixer>',
    '<masterTrack>' + cd('seqName', S.name) + cd('comment', '') + el('resolution', S.tpq) + el('preMeasure', pre) + S.sigs.map(g => '<timeSig>' + el('m', g.bar ? g.bar + pre : 0) + el('nu', g.num) + el('de', g.den) + '</timeSig>').join('') +
      S.tempos.map(t => '<tempo>' + el('t', t.c ? t.c + lead : 0) + el('v', Math.round(t.bpm * 100)) + '</tempo>').join('') + '</masterTrack>'];
  S.tracks.forEach((T, i) => {
    const words = wordsOf(T.notes, 'hyphen', 'a'), V = vLanes(T), cc = [];
    if (V.pit) { cc.push([0, 'S', V.pbs]); for (const q of V.pit) cc.push([q[0], 'P', q[1]]); }
    for (const [name, id] of [['dynamics', 'D'], ['breathiness', 'B'], ['brightness', 'R'], ['clearness', 'C'], ['character', 'G']]) for (const q of V[name] || []) cc.push([q[0], id, q[1]]);
    cc.sort((a, b) => a[0] - b[0]);
    const style = '<nStyle><v id="accent">50</v><v id="bendDep">8</v><v id="bendLen">0</v><v id="decay">50</v><v id="fallPort">0</v><v id="opening">127</v><v id="risePort">0</v><v id="vibLen">0</v><v id="vibType">0</v></nStyle>';
    X.push('<vsTrack>' + el('tNo', i) + cd('name', T.name) + cd('comment', '') +
      (T.notes.length ? '<vsPart>' + el('t', lead) + el('playTime', Math.max(S.tpq, trackEnd(T))) + cd('name', T.name) + cd('comment', '') +
        '<sPlug>' + cd('id', 'ACA9C502-A04B-42b5-B2EB-5CEA36D16FCE') + cd('name', 'VOCALOID2 Compatible Style') + cd('version', '3.0.0.1') + '</sPlug>' +
        '<pStyle><v id="accent">50</v><v id="bendDep">8</v><v id="bendLen">0</v><v id="decay">50</v><v id="fallPort">0</v><v id="opening">127</v><v id="risePort">0</v></pStyle>' +
        '<singer>' + el('t', 0) + el('bs', 0) + el('pc', 0) + '</singer>' + cc.map(c => '<cc>' + el('t', c[0]) + '<v id="' + c[1] + '">' + c[2] + '</v></cc>').join('') +
        T.notes.map((n, k) => '<note>' + el('t', n.c) + el('dur', n.d) + el('n', n.p) + el('v', 64) + cd('y', words[k]) + '<p' + (n.ph ? ' lock="1"' : '') + '>' + cdata(n.ph || 'a') + '</p>' + style + '</note>').join('') + '</vsPart>' : '') + '</vsTrack>');
  });
  X.push('<monoTrack></monoTrack><stTrack></stTrack><aux>' + cd('id', 'AUX_VST_HOST_CHUNK_INFO') + cd('content', 'VlNDSwAAAAADAAAASVZXVQAAAAABAAAAAAAAAAAAAADAAA==') + '</aux>', '</vsq4>');
  return utf8(X.join('\n'));
}

/* ---- VOCALOID5 / 6 (.vpr): a zip holding Project/sequence.json ---- */
function writeVpr(S) {
  const evs = v => ({ isFolded: true, height: 40, events: [{ pos: 0, value: v }] });
  const j = { version: { major: 5, minor: 0, revision: 0 }, vender: 'Yamaha Corporation', title: S.name,
    masterTrack: { samplingRate: 44100, loop: { isEnabled: false, begin: 0, end: 7680 }, tempo: { isFolded: false, height: 0, global: { isEnabled: false, value: 12000 }, events: S.tempos.map(t => ({ pos: t.c, value: Math.round(t.bpm * 100) })) },
      timeSig: { isFolded: false, events: S.sigs.map(g => ({ bar: g.bar, numer: g.num, denom: g.den })) }, volume: { isFolded: false, height: 0, events: [{ pos: 0, value: 0 }] } },
    voices: [{ compID: 'BCNFCY43LB2LZCD4', name: 'Voice' }], tracks: [] };
  S.tracks.forEach((T, i) => {
    const words = wordsOf(T.notes, 'hyphen', 'a'), V = vLanes(T), controllers = [];
    for (const name of ['dynamics', 'breathiness', 'brightness', 'clearness', 'character', 'growl']) if (V[name]) controllers.push({ name, events: V[name].map(q => ({ pos: q[0], value: name === 'character' ? q[1] - 64 : q[1] })) });
    if (V.pit) controllers.push({ name: 'pitchBendSens', events: [{ pos: 0, value: V.pbs }] }, { name: 'pitchBend', events: V.pit.map(q => ({ pos: q[0], value: q[1] })) });
    j.tracks.push({ type: 0, name: T.name, color: i % 16, busNo: 0, isFolded: false, height: 0, volume: evs(clamp(Math.round(T.mix.vol * 10), -898, 60)), panpot: evs(clamp(Math.round(T.mix.pan * 64), -64, 64)), isMuted: T.mix.mute, isSoloMode: T.mix.solo,
      parts: T.notes.length ? [{ pos: 0, duration: Math.max(S.tpq * 4, Math.ceil(trackEnd(T) / 1920) * 1920), styleName: 'No Effect', voice: { compID: 'BCNFCY43LB2LZCD4', langID: 0 }, midiEffects: [],
        notes: T.notes.map((n, k) => ({ lyric: words[k], phoneme: n.ph || 'a', isProtected: !!n.ph, pos: n.c, duration: n.d, number: n.p, velocity: 64, exp: { opening: 127 }, singingSkill: { duration: Math.min(158, n.d), weight: { pre: 64, post: 64 } }, vibrato: { type: 0, duration: 0 } })),
        controllers }] : [] });
  });
  return zipStore([{ name: 'Project/sequence.json', bytes: utf8(JSON.stringify(j)) }]);
}

/* ---- MIDI: what the .mid and the .vsq writers share ---- */
const vlq = n => { n = Math.max(0, Math.round(n)); const out = [n & 0x7f]; while ((n = Math.floor(n / 128))) out.unshift((n & 0x7f) | 0x80); return out; };
function midiFile(tpq, tracks) { // tracks: [[{ c, b: [bytes], o: order at one tick }]] → a format 1 file
  const chunk = (id, body) => concat([Uint8Array.from([...id].map(ch => ch.charCodeAt(0))), Uint8Array.of((body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255), body]);
  const out = [chunk('MThd', Uint8Array.of(0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (tpq >> 8) & 255, tpq & 255))];
  for (const evs of tracks) {
    const sorted = evs.map((e, i) => [e, i]).sort((a, b) => a[0].c - b[0].c || (a[0].o || 0) - (b[0].o || 0) || a[1] - b[1]).map(x => x[0]), body = [];
    let last = 0;
    for (const e of sorted) { body.push(Uint8Array.from(vlq(e.c - last)), e.b instanceof Uint8Array ? e.b : Uint8Array.from(e.b)); last = e.c; }
    body.push(Uint8Array.of(0, 0xff, 0x2f, 0));
    out.push(chunk('MTrk', concat(body)));
  }
  return concat(out);
}
const meta = (type, data) => concat([Uint8Array.of(0xff, type), Uint8Array.from(vlq(data.length)), data instanceof Uint8Array ? data : Uint8Array.from(data)]);
function masterTrack(S, lead, name) {
  const K = clock(S), evs = [{ c: 0, b: meta(0x03, utf8(name)), o: -1 }];
  for (const t of S.tempos) { const us = clamp(Math.round(60e6 / t.bpm), 1, 0xffffff); evs.push({ c: t.c ? t.c + lead : 0, b: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] }); }
  for (const g of S.sigs) evs.push({ c: g.bar ? K.barTick(g.bar) + lead : 0, b: [0xff, 0x58, 4, g.num, Math.round(Math.log2(g.den)), 24, 8] });
  return evs;
}
/* ---- a MIDI file with the words as lyric events ---- */
function writeMid(S) {
  const tracks = [masterTrack(S, 0, S.name)];
  S.tracks.forEach((T, i) => {
    const ch = (i % 15) + (i % 15 >= 9 ? 1 : 0), evs = [{ c: 0, b: meta(0x03, utf8(T.name)), o: -3 }], words = wordsOf(T.notes, 'hyphen', '');
    evs.push({ c: 0, b: [0xb0 | ch, 7, clamp(Math.round(100 * Math.pow(10, T.mix.vol / 40)), 0, 127)], o: -2 }, { c: 0, b: [0xb0 | ch, 10, clamp(Math.round(64 + T.mix.pan * 63), 0, 127)], o: -2 });
    const pd = devSteps(T, 5);
    if (pd.length) {
      const range = bendRange(pd);
      for (const m of [[101, 0], [100, 0], [6, range], [38, 0]]) evs.push({ c: 0, b: [0xb0 | ch, m[0], m[1]], o: -2 });
      let was = null;
      for (const q of pd) { const v = bendOf(q[1], range) + 8192; if (v !== was) evs.push({ c: q[0], b: [0xe0 | ch, v & 127, (v >> 7) & 127], o: 1 }); was = v; }
    }
    T.notes.forEach((n, k) => {
      if (words[k] && words[k] !== '-') evs.push({ c: n.c, b: meta(0x05, utf8(words[k])), o: 2 });
      evs.push({ c: n.c, b: [0x90 | ch, n.p, 100], o: 3 }, { c: n.c + n.d, b: [0x80 | ch, n.p, 0], o: 0 });
    });
    tracks.push(evs);
  });
  return midiFile(S.tpq, tracks);
}
/* ---- VOCALOID2 (.vsq): a MIDI file whose tracks hold the song as text, in pieces ---- */
function writeVsq(S, o) {
  const lead = leadTicks(S, o), pre = lead ? 1 : 0, id4 = n => String(n).padStart(4, '0');
  const texts = S.tracks.map((T, ti) => {
    const L = ['[Common]', 'Version=DSB301', 'Name=' + T.name.replace(/[\r\n]/g, ' '), 'Color=181,162,123', 'DynamicsMode=1', 'PlayMode=1'], ids = [], handles = [], evs = [];
    if (ti === 0) {
      L.push('[Master]', 'PreMeasure=' + pre, '[Mixer]', 'MasterFeder=0', 'MasterPanpot=0', 'MasterMute=0', 'OutputMode=0', 'Tracks=' + S.tracks.length);
      S.tracks.forEach((X, k) => L.push('Feder' + k + '=' + clamp(Math.round(X.mix.vol * 10), -898, 60), 'Panpot' + k + '=' + clamp(Math.round(X.mix.pan * 64), -64, 64), 'Mute' + k + '=' + (X.mix.mute ? 1 : 0), 'Solo' + k + '=' + (X.mix.solo ? 1 : 0)));
    }
    const hnd = ls => { handles.push(ls); return 'h#' + id4(handles.length - 1); }, add = (c, ls) => { ids.push(ls); evs.push([c, 'ID#' + id4(ids.length - 1)]); };
    add(0, ['Type=Singer', 'IconHandle=' + hnd(['IconID=$07010000', 'IDS=Voice', 'Original=0', 'Caption=', 'Length=1', 'Language=0', 'Program=0'])]);
    const words = wordsOf(T.notes, 'hyphen', 'a');
    T.notes.forEach((n, k) => { const ph = (n.ph || 'a').replace(/"/g, ''), adj = ph.split(/\s+/).map((_, i, A) => (i + 1 < A.length ? 64 : 0)); add(lead + n.c, ['Type=Anote', 'Length=' + n.d, 'Note#=' + n.p, 'Dynamics=64', 'PMBendDepth=8', 'PMBendLength=0', 'PMbPortamentoUse=0', 'DEMdecGainRate=50', 'DEMaccent=50', 'LyricHandle=' + hnd(['L0="' + words[k].replace(/["\r\n]/g, '') + '","' + ph + '",0.000000,' + adj.join(',') + ',' + (n.ph ? 1 : 0)])]); });
    L.push('[EventList]');
    const byTick = new Map();
    for (const [c, id] of evs) byTick.set(c, (byTick.get(c) || []).concat(id));
    for (const [c, ls] of [...byTick].sort((a, b) => a[0] - b[0])) L.push(c + '=' + ls.join(','));
    L.push((lead + Math.max(S.tpq, trackEnd(T)) + S.tpq) + '=EOS');
    ids.forEach((ls, i) => L.push('[ID#' + id4(i) + ']', ...ls));
    handles.forEach((ls, i) => L.push('[h#' + id4(i) + ']', ...ls));
    const V = vLanes(T), bp = (name, pts) => { if (pts && pts.length) { L.push('[' + name + ']'); for (const q of pts) L.push((lead + q[0]) + '=' + q[1]); } };
    if (V.pit) { bp('PitchBendBPList', V.pit); bp('PitchBendSensBPList', [[0, V.pbs]]); }
    bp('DynamicsBPList', V.dynamics); bp('BreathinessBPList', V.breathiness); bp('BrightnessBPList', V.brightness); bp('ClearnessBPList', V.clearness); bp('GenderFactorBPList', V.character);
    return L.join('\n') + '\n';
  });
  const sj = o && o.charset === 'utf8' ? null : S.tracks.map((T, i) => [sjis(texts[i]), sjis(T.name)]), enc = sj && sj.every(x => x[0] && x[1]) ? s => sjis(s) : utf8;
  const tracks = [masterTrack(S, lead, 'Master Track')];
  S.tracks.forEach((T, i) => {
    const txt = enc(texts[i]), evs = [{ c: 0, b: meta(0x03, enc(T.name)), o: -3 }], CUT = 119;
    for (let at = 0, k = 0; at < txt.length; at += CUT, k++) evs.push({ c: 0, b: meta(0x01, concat([utf8('DM:' + id4(k) + ':'), txt.subarray(at, at + CUT)])), o: -2 });
    for (const m of [[0x63, 0x60], [0x62, 0x00], [0x06, 0x00], [0x26, 0x00]]) evs.push({ c: 0, b: [0xb0, m[0], m[1]], o: -1 });
    tracks.push(evs);
  });
  return midiFile(S.tpq, tracks);
}

/* ---- UTAU (.ust): one track; rests are notes called R, a tempo change sits on the note it begins at ---- */
function ustText(S, T, utf) {
  const L = ['[#VERSION]', 'UST Version1.2', '[#SETTING]', 'Tempo=' + S.tempos[0].bpm.toFixed(2), 'Tracks=1', 'ProjectName=' + T.name.replace(/[\r\n]/g, ' '), 'Mode2=True'];
  if (utf) L.splice(2, 0, 'Charset=UTF-8');
  const words = wordsOf(T.notes, 'plain', 'a'), K = clock(S);
  let at = 0, k = 0, bpm = S.tempos[0].bpm;
  const put = (len, word, key) => { const now = K.bpmAt(at); L.push('[#' + String(k++).padStart(4, '0') + ']', 'Length=' + len, 'Lyric=' + word, 'NoteNum=' + key, 'PreUtterance='); if (Math.abs(now - bpm) > 1e-9) { L.push('Tempo=' + now.toFixed(2)); bpm = now; } at += len; };
  const rest = to => { while (at < to) { const next = S.tempos.find(t => t.c > at && t.c < to); put((next ? next.c : to) - at, 'R', 60); } }; // (a rest is cut where the tempo changes, so the change lands on its tick)
  T.notes.forEach((n, i) => {
    const c = Math.max(at, n.c), end = Math.min(n.c + n.d, T.notes[i + 1] ? Math.max(c + 1, T.notes[i + 1].c) : Infinity);
    if (end <= c) return;
    rest(c);
    put(end - c, words[i].replace(/[\r\n]/g, ' '), n.p);
  });
  L.push('[#TRACKEND]');
  return L.join('\r\n') + '\r\n';
}
function writeUst(S, o) {
  const files = S.tracks.filter(T => T.notes.length).map(T => { const sj = o && o.charset === 'utf8' ? null : sjis(ustText(S, T, false)); return { name: fileBase(T.name) + '.ust', bytes: sj || utf8(ustText(S, T, true)) }; });
  if (files.length === 1) return files[0].bytes;
  const seen = new Map();
  for (const f of files) { const n = (seen.get(f.name.toLowerCase()) || 0) + 1; seen.set(f.name.toLowerCase(), n); if (n > 1) f.name = f.name.replace(/\.ust$/, ' ' + n + '.ust'); }
  return { zip: zipStore(files) };
}

/* ---- CeVIO (.ccs): XML, 960 ticks a beat; the song begins after one empty bar (CeVIO's own way); the drawn pitch is
   LogF0: ln(Hz), a value every 5 ms (the page's reader, voisonaF0, says how it is counted) ---- */
function writeCcs(S, o) {
  const lead = leadTicks(S, o), K = clock(S), a = (k, v) => ' ' + k + '="' + xmlEsc(v) + '"', ck = tick => Math.round((tick + lead) * 2);
  const leadSec = lead * 60 / (S.tempos[0].bpm * S.tpq), total = leadSec + K.secOf(songEnd(S)) + 2, hms = s => { const t = Math.ceil(s); return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map(x => String(x).padStart(2, '0')).join(':'); };
  const units = [], groups = [];
  S.tracks.forEach(T => {
    if (!T.notes.length) return;
    const g = uuid(), words = wordsOf(T.notes, 'plain', 'ら');
    const f0 = [];
    for (const run of absRuns(T)) {
      const s0 = K.secOf(run[0][0]) + leadSec, s1 = K.secOf(run[run.length - 1][0]) + leadSec;
      let k = 0;
      for (let f = Math.ceil(s0 / 0.005 - 1e-9); f * 0.005 <= s1 + 1e-9; f++) {
        const tick = K.tickOf(f * 0.005 - leadSec);
        while (k + 1 < run.length && run[k + 1][0] <= tick) k++;
        const p = run[k], q = run[k + 1], y = q && q[0] > p[0] ? p[1] + (q[1] - p[1]) * clamp((tick - p[0]) / (q[0] - p[0]), 0, 1) : p[1];
        if (!f0.length || f0[f0.length - 1][0] < f) f0.push([f, Math.log(440 * Math.pow(2, (y - 69) / 12))]);
      }
    }
    units.push('<Unit Version="1.0" Id="" Category="SingerSong"' + a('Group', g) + ' StartTime="00:00:00"' + a('Duration', hms(total)) + ' CastId="XSV-JPF-W" Language="Japanese"><Song Version="1.07">' +
      '<Tempo>' + S.tempos.map(t => '<Sound' + a('Clock', t.c ? ck(t.c) : 0) + a('Tempo', r3(t.bpm)) + '/>').join('') + '</Tempo>' +
      '<Beat>' + S.sigs.map(s => '<Time' + a('Clock', s.bar ? ck(K.barTick(s.bar)) : 0) + a('Beats', s.num) + a('BeatType', s.den) + '/>').join('') + '</Beat>' +
      '<Score><Key Clock="0" Fifths="0" Mode="0"/><Dynamics Clock="0" Value="5"/>' + T.notes.map((n, k) => '<Note' + a('Clock', ck(n.c)) + a('PitchStep', n.p % 12) + a('PitchOctave', Math.floor(n.p / 12) - 1) + a('Duration', Math.max(1, ck(n.c + n.d) - ck(n.c))) + a('Lyric', words[k]) + ' DoReMi="false"' + (n.ph ? a('Phonetic', n.ph.trim().split(/\s+/).join(',')) : '') + '/>').join('') + '</Score>' +
      (f0.length ? '<Parameter><LogF0' + a('Length', f0[f0.length - 1][0] + 1) + '>' + f0.map(q => '<Data' + a('Index', q[0]) + ' Repeat="1">' + q[1].toFixed(6) + '</Data>').join('') + '</LogF0></Parameter>' : '') + '</Song></Unit>');
    groups.push('<Group Version="1.0"' + a('Id', g) + ' Category="SingerSong"' + a('Name', T.name) + ' Color="#FFAF1F14" Volume="0" Pan="0"' + a('IsSolo', T.mix.solo) + a('IsMuted', T.mix.mute) + ' CastId="XSV-JPF-W" Language="Japanese"/>');
  });
  return utf8('<?xml version="1.0" encoding="utf-8"?>\n<Scenario Code="7251BC4B6168E7B2992FA620BD3E1E77"><Generation><Author Version="3.2.21.2"/><TTS Version="3.1.0"><Dictionary Version="1.4.0"/><SoundSources/></TTS><SVSS Version="3.0.5"><Dictionary Version="1.0.0"/><SoundSources><SoundSource Version="1.0.0" Id="XSV-JPF-W" Name="Voice"/></SoundSources></SVSS></Generation>' +
    '<Sequence Id=""><Scene Id=""><Units>' + units.join('') + '</Units><Groups>' + groups.join('') + '</Groups><SoundSetting' + a('Rhythm', S.sigs[0].num + '/' + S.sigs[0].den) + a('Tempo', r3(S.tempos[0].bpm)) + '/></Scene></Sequence></Scenario>\n');
}

/* ---- MusicXML: a part a track, 480 divisions a quarter note; a note that crosses a bar line is cut and tied; one
   voice (a note that begins before the one before it ends cuts that one short); rests fill the gaps ---- */
function writeMusicXml(S) {
  const K = clock(S), STEPS = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]], end = Math.max(1, songEnd(S)), bars = [];
  for (let at = 0; at < end;) { const B = K.barAt(at); bars.push(B); at = B.at + B.len; }
  const X = ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">', '<score-partwise version="4.0">', '<work><work-title>' + xmlEsc(S.name) + '</work-title></work>',
    '<part-list>' + S.tracks.map((T, i) => '<score-part id="P' + (i + 1) + '"><part-name>' + xmlEsc(T.name) + '</part-name><midi-instrument id="P' + (i + 1) + '-I1"><volume>' + r3(clamp(100 / 127 * 100 * Math.pow(10, T.mix.vol / 40), 0, 100)) + '</volume><pan>' + Math.round(T.mix.pan * 90) + '</pan></midi-instrument></score-part>').join('') + '</part-list>'];
  S.tracks.forEach((T, ti) => {
    const ns = T.notes.map((n, i) => ({ c: n.c, e: Math.min(n.c + n.d, T.notes[i + 1] ? Math.max(n.c + 1, T.notes[i + 1].c) : Infinity), n })).filter(x => x.e > x.c);
    const syl = ns.map((x, i) => { const w = isWord(x.n.l), nx = ns[i + 1] && ns[i + 1].n.glue && isWord(ns[i + 1].n.l), pv = x.n.glue && i > 0 && isWord(ns[i - 1].n.l); return !w ? '' : nx && pv ? 'middle' : nx ? 'begin' : pv ? 'end' : 'single'; });
    X.push('<part id="P' + (ti + 1) + '">');
    let k = 0, seenSig = '', tk = 0;
    bars.forEach((B, bi) => {
      const out = [], sig = B.num + '/' + B.den;
      if (bi === 0 || sig !== seenSig) out.push('<attributes>' + (bi === 0 ? '<divisions>' + S.tpq + '</divisions>' : '') + '<time><beats>' + B.num + '</beats><beat-type>' + B.den + '</beat-type></time>' + (bi === 0 ? '<clef><sign>G</sign><line>2</line></clef>' : '') + '</attributes>');
      seenSig = sig;
      let at = B.at;
      const bend = B.at + B.len;
      const tempo = () => { while (ti === 0 && tk < S.tempos.length && S.tempos[tk].c <= at) { out.push('<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' + r3(S.tempos[tk].bpm) + '</per-minute></metronome></direction-type><sound tempo="' + r3(S.tempos[tk].bpm) + '"/></direction>'); tk++; } };
      const rest = to => { while (at < to) { tempo(); const nt = ti === 0 && tk < S.tempos.length && S.tempos[tk].c < to ? S.tempos[tk].c : to; out.push('<note><rest/><duration>' + (nt - at) + '</duration><voice>1</voice></note>'); at = nt; } };
      while (k < ns.length && ns[k].e <= at) k++;
      for (let i = k; i < ns.length && ns[i].c < bend; i++) {
        const x = ns[i], c = Math.max(x.c, B.at), e = Math.min(x.e, bend);
        if (e <= c) continue;
        rest(c);
        tempo();
        const st = STEPS[x.n.p % 12], first = c === x.c, last = e === x.e;
        out.push('<note><pitch><step>' + st[0] + '</step>' + (st[1] ? '<alter>1</alter>' : '') + '<octave>' + (Math.floor(x.n.p / 12) - 1) + '</octave></pitch><duration>' + (e - c) + '</duration>' + (!first ? '<tie type="stop"/>' : '') + (!last ? '<tie type="start"/>' : '') + '<voice>1</voice>' +
          (!first || !last ? '<notations>' + (!first ? '<tied type="stop"/>' : '') + (!last ? '<tied type="start"/>' : '') + '</notations>' : '') +
          (first && syl[i] ? '<lyric number="1"><syllabic>' + syl[i] + '</syllabic><text>' + xmlEsc(x.n.l) + '</text></lyric>' : '') + '</note>');
        at = e;
      }
      rest(bend);
      X.push('<measure number="' + (bi + 1) + '">' + out.join('') + '</measure>');
    });
    X.push('</part>');
  });
  X.push('</score-partwise>');
  return utf8(X.join('\n') + '\n');
}

/* ---- UtaFormatix (.ufdata) ---- */
function writeUfdata(S) {
  return utf8(JSON.stringify({ formatVersion: 1, project: { name: S.name, tracks: S.tracks.map(T => {
    const words = wordsOf(T.notes, 'plain', 'a'), runs = absRuns(T), ticks = [], values = [];
    for (const r of runs) { for (const q of r) { ticks.push(q[0]); values.push(r3(q[1])); } ticks.push(r[r.length - 1][0] + 1); values.push(null); }
    return { name: T.name, notes: T.notes.map((n, k) => ({ key: n.p, tickOn: n.c, tickOff: n.c + n.d, lyric: words[k], phoneme: n.ph || null })), pitch: ticks.length ? { ticks, values, isAbsolute: true } : null };
  }), timeSignatures: S.sigs.map(g => ({ measurePosition: g.bar, numerator: g.num, denominator: g.den })), tempos: S.tempos.map(t => ({ tickPosition: t.c, bpm: t.bpm })), measurePrefix: 0 } }));
}

/* ---- TuneLab (.tlp: JSON; .tlpx: CBOR). f: how a number that must be a float is written ---- */
function tlpTree(S, f) {
  const K = clock(S);
  return { version: 0, tempos: S.tempos.map(t => ({ pos: f(t.c), bpm: f(t.bpm) })), timeSignatures: S.sigs.map(g => ({ barIndex: g.bar, numerator: g.num, denominator: g.den })),
    tracks: S.tracks.map(T => {
      const dur = Math.max(S.tpq * 4, trackEnd(T) + S.tpq), words = wordsOf(T.notes, 'plain', 'a'), vol = loudDb(T, -12, 12), automations = {};
      if (vol.length) { const values = []; for (const q of vol) values.push(f(q[0]), f(q[1])); automations.Volume = { default: f(0), values }; }
      const vibratos = [];
      for (const n of T.notes) if (n.vib) { const s0 = K.secOf(n.c), a = Math.min(n.c + n.d - 1, Math.round(K.tickOf(s0 + n.vib.start))), d = n.c + n.d - a, tk = s => Math.max(0, K.tickOf(K.secOf(a) + s) - a); if (d > 0) vibratos.push({ pos: f(a), dur: f(d), frequency: f(n.vib.rate), amplitude: f(n.vib.depth), phase: f(0), attack: f(Math.min(d, tk(n.vib.fadeIn))), release: f(Math.min(d, tk(n.vib.fadeOut))) }); }
      return { name: T.name, gain: f(T.mix.vol), pan: f(T.mix.pan), mute: T.mix.mute, solo: T.mix.solo, color: '', asRefer: false, exportEnabled: true, exportChannels: 2, properties: {},
        parts: T.notes.length ? [{ type: 'midi', name: T.name, pos: f(0), dur: f(dur), gain: f(0), pitchManualMode: true, voice: { type: '', id: '' }, properties: {},
          notes: T.notes.map((n, k) => Object.assign({ pos: f(n.c), dur: f(n.d), pitch: n.p, lyric: words[k], pronunciation: '', properties: {} }, n.ph ? { bodyPhonemes: n.ph.trim().split(/\s+/).map(s => ({ duration: f(0), stretchWeight: f(1), symbol: s })), bodyOffset: f(0), phonemeLocked: true } : null)),
          pitch: absRuns(T).map(r => { const a = []; for (const q of r) a.push(f(q[0]), f(q[1])); return a; }), vibratos, automations }] : [] };
    }),
    exportConfig: { exportPath: '', fileName: '', sampleRate: 44100, bitDepth: 16, masterExportEnabled: true, masterExportChannels: 2 } };
}
const writeTlp = S => utf8(JSON.stringify(tlpTree(S, x => x)));
const writeTlpx = S => cborWrite(tlpTree(S, CF));

/* ---- ACE Studio (.acep): the project's JSON as a Zstandard frame, in base64, inside JSON. The drawn pitch as
   ACE Studio keeps it: 'data' curves, a value a tick, semitones off the note ---- */
function writeAcep(S) {
  let total = 0;
  const tracks = S.tracks.map((T, i) => {
    const dur = Math.max(S.tpq * 4, trackEnd(T) + S.tpq), words = wordsOf(T.notes, 'plain', 'a'), pitchDelta = [];
    total = Math.max(total, dur + S.tpq);
    let run = [];
    const flush = () => {
      if (run.length > 1) { const values = []; let k = 0; for (let x = run[0][0]; x <= run[run.length - 1][0]; x++) { while (k + 1 < run.length && run[k + 1][0] <= x) k++; const p = run[k], q = run[k + 1]; values.push(r3((q && q[0] > p[0] ? p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]) : p[1]) / 100)); } pitchDelta.push({ type: 'data', offset: run[0][0], values }); }
      run = [];
    };
    for (const q of T.dev) { if (q[1] === null) flush(); else if (!run.length || q[0] > run[run.length - 1][0]) run.push(q); }
    flush();
    return { type: 'sing', name: T.name, channel: i, color: '#c0cf63', extraInfo: {}, gain: r3(clamp(T.mix.vol, -60, 6)), pan: r3(T.mix.pan * 10), mute: T.mix.mute, solo: T.mix.solo, listen: false, record: false, language: 'CHN',
      patterns: T.notes.length ? [{ name: T.name, pos: 0, dur, clipPos: 0, clipDur: dur, color: '', enabled: true, extraInfo: {},
        notes: T.notes.map((n, k) => ({ pos: n.c, dur: n.d, pitch: n.p, lyric: words[k], language: 'CHN', syllable: '', brLen: 0, headConsonants: [], tailConsonants: [], extraInfo: {} })),
        parameters: { pitchDelta, breathiness: [], energy: [], falsetto: [], gender: [], tension: [], realBreathiness: [], realEnergy: [], realFalsetto: [], realTension: [], vuv: [] } }] : [] };
  });
  const P = { version: 6, colorIndex: 4, duration: total, extraInfo: {}, loop: false, loopStart: 0, loopEnd: 0, master: { gain: 0 }, mergedPatternIndex: 0, patternIndividualColorIndex: 7, pianoCells: 2147483646, recordPatternIndex: 0, trackCells: 2147483646, trackControlPanelW: 0,
    tempos: S.tempos.map(t => ({ bpm: r3(t.bpm), isLerp: false, position: t.c })), timeSignatures: S.sigs.map(g => ({ barPos: g.bar, numerator: g.num, denominator: g.den })), tracks };
  return utf8(JSON.stringify({ compressMethod: 'zstd', content: b64enc(zstdStore(utf8(JSON.stringify(P)))), salt: '', version: 1000 }));
}

/* What can be written. keeps: what goes into the file besides the notes, in the user's words (the Export panel shows
   it); lead: the kind begins with an empty bar (o.lead false leaves it out); pitch: false, params: false: it has no place for
   the drawn pitch, for the parameters ('loudness': only for that one) */
const FORMATS = [
  { id: 'svp', ext: 'svp', label: 'Synthesizer V', type: 'application/json', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, vibrato, parameters, mixer', fn: writeSvp },
  { id: 'ustx', ext: 'ustx', label: 'OpenUtau', type: 'text/yaml', keeps: 'Words, tempo, time signatures, drawn pitch, vibrato, loudness, mixer', params: 'loudness', fn: writeUstx },
  { id: 'vsqx', ext: 'vsqx', label: 'VOCALOID4', type: 'application/xml', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, parameters, mixer', lead: true, fn: writeVsqx },
  { id: 'vpr', ext: 'vpr', label: 'VOCALOID5 and 6', type: 'application/zip', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, parameters, mixer', fn: writeVpr },
  { id: 'vsq', ext: 'vsq', label: 'VOCALOID2', type: 'audio/midi', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, parameters, mixer', lead: true, fn: writeVsq },
  { id: 'mid', ext: 'mid', label: 'MIDI', type: 'audio/midi', keeps: 'Words, tempo, time signatures, drawn pitch as pitch bend, the mixer\'s volume and pan', params: false, fn: writeMid },
  { id: 'ust', ext: 'ust', label: 'UTAU', type: 'text/plain', keeps: 'Words and tempo. One file for each track', each: true, pitch: false, params: false, fn: writeUst },
  { id: 'ccs', ext: 'ccs', label: 'CeVIO', type: 'application/xml', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, mute and solo', lead: true, params: false, fn: writeCcs },
  { id: 'musicxml', ext: 'musicxml', label: 'MusicXML', type: 'application/xml', keeps: 'Words, tempo, time signatures, the mixer\'s volume and pan', pitch: false, params: false, fn: writeMusicXml },
  { id: 'ufdata', ext: 'ufdata', label: 'UtaFormatix', type: 'application/json', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch', params: false, fn: writeUfdata },
  { id: 'tlpx', ext: 'tlpx', label: 'TuneLab', type: 'application/cbor', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, vibrato, loudness, mixer', params: 'loudness', fn: writeTlpx },
  { id: 'tlp', ext: 'tlp', label: 'TuneLab (older)', type: 'application/json', keeps: 'Words, phonemes, tempo, time signatures, drawn pitch, vibrato, loudness, mixer', params: 'loudness', fn: writeTlp },
  { id: 'acep', ext: 'acep', label: 'ACE Studio', type: 'application/json', keeps: 'Words, tempo, time signatures, drawn pitch, mixer', params: false, fn: writeAcep },
];
function write(format, song, o) {
  const F = FORMATS.find(f => f.id === format);
  if (!F) throw err("That kind of file can't be written");
  const S = tidy(song);
  if (!S.tracks.some(T => T.notes.length)) throw err('There are no notes to export');
  o = o || {};
  const base = fileBase(o.name || S.name), out = F.fn(S, o);
  if (out && out.zip) return { name: base + ' (' + F.label + ').zip', bytes: out.zip, type: 'application/zip', count: S.tracks.filter(T => T.notes.length).length };
  return { name: base + '.' + F.ext, bytes: out, type: F.type, count: 1 };
}
/* the notes' phonemes, one a line, as a timing label file takes them (HTK's: start and end in units of 100 ns) —
   spans: [{ s, e, ph }] in seconds, in order; a gap becomes "pau" */
function labOf(spans) {
  const L = [], u = s => Math.max(0, Math.round(s * 1e7));
  let at = 0;
  for (const x of list(spans).filter(x => x && fin(x.s) && fin(x.e) && x.e > x.s && str(x.ph).trim()).sort((a, b) => a.s - b.s)) {
    const a = Math.max(u(x.s), at), b = u(x.e);
    if (b <= a) continue;
    if (a > at) L.push(at + ' ' + a + ' pau');
    L.push(a + ' ' + b + ' ' + str(x.ph).trim());
    at = b;
  }
  return L.join('\n') + (L.length ? '\n' : '');
}
Object.assign(IO, { FORMATS, write, labOf, wordsOf, devSteps, sjis, _w: { ustText, vLanes, lane, loudDb, fileBase } });
Object.assign(IO, { unzstd, zstdStore, cborRead, cborWrite, CF, zipStore, crc32, tidy, clock, songOfParts, songOfScore, absRuns, devPoints, rescale, noteAt, b64dec, b64enc, TPQ });
IO._ = { fin, num, list, obj, str, clamp, err, u8of, utf8, text, concat, songEnd, trackEnd };
if (typeof window !== 'undefined') window.MAPScoreIO = IO;
if (typeof module === 'object' && module && module.exports) module.exports = IO;
})();
