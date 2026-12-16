// (1.1.10) websing: copied from Cantora src/synth/utau/oto.js
// UTAU voicebank text-format parsers + bank description. Pure functions: no DOM, no storage, no network.
// Works in Node (tools/index-voicebanks.mjs, tests), in Web Workers and on the main thread.
//
// Formats: oto.ini, character.txt, character.yaml (small YAML subset), prefix.map, readme.txt, install.txt.
// See docs/research/utau-voicebanks.md §1–§3 for the semantics implemented here.

// (pure: portraits.js has no imports and no DOM; bank colours and fallback pictures follow the track palette)
import { monogramFor, PORTRAIT_PALETTE } from '../voices/portraits.js';

/* ------------------------------------------------------------------ text encodings (§1.10) */

/** Legacy encodings tried (in this order) when a file is not valid UTF-8. */
export const TEXT_FALLBACKS = ['shift_jis', 'gbk', 'big5', 'euc-kr'];

/** Encodings offered in the UI (Singers dialog "Encoding" override). */
export const ENCODINGS = [
  { id: 'shift_jis', name: 'Japanese (Shift-JIS / CP932)' },
  { id: 'utf-8', name: 'Unicode (UTF-8)' },
  { id: 'gbk', name: 'Chinese Simplified (GBK)' },
  { id: 'big5', name: 'Chinese Traditional (Big5)' },
  { id: 'euc-kr', name: 'Korean (CP949 / EUC-KR)' },
];

const ENCODING_ALIASES = {
  'shift-jis': 'shift_jis', sjis: 'shift_jis', 'x-sjis': 'shift_jis', cp932: 'shift_jis', ms932: 'shift_jis',
  'windows-31j': 'shift_jis', ms_kanji: 'shift_jis', csshiftjis: 'shift_jis',
  utf8: 'utf-8', 'utf-8-bom': 'utf-8', 'utf8-bom': 'utf-8',
  gb2312: 'gbk', cp936: 'gbk', 'x-gbk': 'gbk', 'ks_c_5601-1987': 'euc-kr', cp949: 'euc-kr',
  'windows-949': 'euc-kr', 'big5-hkscs': 'big5', unicode: 'utf-16le', 'utf-16': 'utf-16le',
};

/** Normalize an encoding label to a WHATWG TextDecoder label, or null when unknown. */
export function normalizeEncoding(label) {
  if (!label || typeof label !== 'string') return null;
  let l = label.trim().toLowerCase();
  l = ENCODING_ALIASES[l] || l;
  try {
    new TextDecoder(l);
    return l;
  } catch {
    return null;
  }
}

function bomEncoding(b) {
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return 'utf-8';
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return 'utf-16le';
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return 'utf-16be';
  return null;
}

function isAscii(b) {
  for (let i = 0; i < b.length; i++) if (b[i] >= 0x80) return false;
  return true;
}

function tryDecode(bytes, enc, fatal = true) {
  try {
    return new TextDecoder(enc, { fatal }).decode(bytes);
  } catch {
    return null;
  }
}

/** Heuristic CJK plausibility score of decoded text (higher = more plausible). */
export function scoreCJK(str) {
  let s = 0;
  for (const ch of str) {
    const c = ch.codePointAt(0);
    if (c < 0x80) continue;
    if (c >= 0x3040 && c <= 0x30ff) s += 3; // hiragana / katakana
    else if (c >= 0xac00 && c <= 0xd7af) s += 3; // hangul
    else if (c >= 0x4e00 && c <= 0x9fff) s += 1; // CJK ideographs
    else if (c >= 0xff61 && c <= 0xff9f) s -= 2; // half-width katakana: typical GBK-as-SJIS mis-decode
    else if (c >= 0xe000 && c <= 0xf8ff) s -= 5; // private use area
    else if (c === 0xfffd) s -= 10;
  }
  return s;
}

/** Cut a byte sample to at most `max` bytes, ending at a line break so multi-byte chars stay intact. */
export function sampleBytes(bytes, max = 65536) {
  if (!bytes || bytes.length <= max) return bytes;
  let end = max;
  while (end > 0 && bytes[end - 1] !== 0x0a) end--;
  return bytes.subarray(0, end || max);
}

/**
 * Pick the most plausible encoding for one or more byte samples of the same bank.
 * @param {Uint8Array[]} samples
 * @param {string} [hint] preferred legacy encoding on ties (default shift_jis — the UTAU default)
 */
export function detectEncoding(samples, hint = 'shift_jis') {
  const list = (Array.isArray(samples) ? samples : [samples]).filter(Boolean).map((b) => sampleBytes(b));
  let nonAscii = false;
  let utf8 = true;
  for (const b of list) {
    const bom = bomEncoding(b);
    if (bom === 'utf-8') return 'utf-8';
    if (isAscii(b)) continue;
    nonAscii = true;
    if (tryDecode(b, 'utf-8') === null) utf8 = false;
  }
  if (!nonAscii) return normalizeEncoding(hint) || 'shift_jis';
  if (utf8) return 'utf-8';
  const pref = normalizeEncoding(hint) || 'shift_jis';
  let best = null;
  let bestScore = -Infinity;
  for (const enc of TEXT_FALLBACKS) {
    let score = enc === pref ? 0.5 : 0;
    let ok = true;
    for (const b of list) {
      if (isAscii(b)) continue;
      const s = tryDecode(b, enc);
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
  return best || pref;
}

/**
 * Decode a text file of a voicebank.
 * Order: BOM → `#Charset:` header (oto.ini only) → explicit bank encoding → strict UTF-8 → legacy scoring.
 * @returns {{ text: string, encoding: string }}
 */
export function decodeText(bytes, { encoding = null, explicit = false, isOto = false } = {}) {
  if (!bytes || !bytes.length) return { text: '', encoding: encoding || 'utf-8' };
  const bom = bomEncoding(bytes);
  if (bom) return { text: new TextDecoder(bom).decode(bytes), encoding: bom };
  if (isOto) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096)).split(/\r\n|\n|\r/).slice(0, 10);
    for (const l of head) {
      const m = /^#Charset:\s*(\S+)/i.exec(l.trim());
      const enc = m && normalizeEncoding(m[1]);
      if (enc) return { text: new TextDecoder(enc).decode(bytes), encoding: enc };
    }
  }
  const enc = normalizeEncoding(encoding);
  if (enc && explicit) return { text: new TextDecoder(enc).decode(bytes), encoding: enc };
  if (isAscii(bytes)) return { text: new TextDecoder('utf-8').decode(bytes), encoding: enc || 'utf-8' };
  const u = tryDecode(bytes, 'utf-8');
  if (u !== null) return { text: u, encoding: 'utf-8' };
  if (enc && enc !== 'utf-8') {
    const s = tryDecode(bytes, enc);
    if (s !== null) return { text: s, encoding: enc };
  }
  const best = detectEncoding([bytes], enc && enc !== 'utf-8' ? enc : 'shift_jis');
  return { text: new TextDecoder(best).decode(bytes), encoding: best };
}

/* ------------------------------------------------------------------ paths */

/** Normalize a relative path: `\` → `/`, NFC, resolves `.`/`..` (clamped at the root). */
export function normalizeRelPath(p) {
  const segs = [];
  for (const s of String(p || '').replace(/\\/g, '/').normalize('NFC').split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') segs.pop();
    else segs.push(s);
  }
  return segs.join('/');
}

export function joinPath(dir, rel) {
  return normalizeRelPath(dir ? `${dir}/${rel}` : rel);
}

export function dirname(p) {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

export function basename(p) {
  const i = p.lastIndexOf('/');
  return i < 0 ? p : p.slice(i + 1);
}

export function stem(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(0, i) : b;
}

export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i).toLowerCase() : '';
}

// Characters that Shift-JIS decoders map differently (JIS X 0208 vs CP932: 0x8160 is 〜 U+301C or ～ U+FF5E, …).
// An oto.ini decoded one way must still find a WAV whose name an extractor wrote the other way.
const CP932_FOLD = { '〜': '～', '‖': '∥', '−': '－', '¢': '￠', '£': '￡', '¬': '￢', '—': '―' };
const CP932_FOLD_RE = /[〜‖−¢£¬—]/g;

/** Case-, Unicode-normalization- and Shift-JIS-variant-insensitive lookup key. */
export const pathKey = (p) => String(p).normalize('NFC').toLowerCase().replace(CP932_FOLD_RE, (c) => CP932_FOLD[c]);

/** Build a resolver over a file list: exact match first, then case/NFC-insensitive. */
export function makePathResolver(files) {
  const exact = new Set(files);
  const loose = new Map();
  for (const f of files) {
    const k = pathKey(f);
    if (!loose.has(k)) loose.set(k, f);
  }
  return (p) => {
    if (exact.has(p)) return p;
    return loose.get(pathKey(p)) ?? null;
  };
}

/* ------------------------------------------------------------------ mojibake file names */
// An archive unpacked with the wrong code page leaves file names that no longer match oto.ini: Shift-JIS names
// read as GBK on a Chinese system ('吸' -> '媧'), as CP437 / Windows-1252 by Western unzip tools, DOS (CP437)
// names read as Shift-JIS on a Japanese system ('é' + 'o' -> 'Ｐ'), UTF-8 names read as a legacy code page. The
// oto.ini name is re-encoded with the code page it was written in and read back the wrong way; a file of that
// (mangled) name is the one the alias means.

// CP437 0x80..0xFF (not a WHATWG encoding)
const CP437_HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
// [written with, read back as]
const MOJIBAKE_PAIRS = [
  ['shift_jis', 'gbk'], ['shift_jis', 'cp437'], ['shift_jis', 'windows-1252'], ['cp437', 'shift_jis'], ['windows-1252', 'shift_jis'],
  ['utf-8', 'cp437'], ['utf-8', 'windows-1252'], ['utf-8', 'shift_jis'], ['utf-8', 'gbk'], ['gbk', 'shift_jis'],
  ['shift_jis', 'big5'], ['shift_jis', 'euc-kr'],
];
const encoders = new Map();
/** char -> bytes table of a legacy code page (built once, from the browser's / Node's own decoder). */
function encoderTable(enc) {
  if (encoders.has(enc)) return encoders.get(enc);
  const map = new Map();
  try {
    if (enc === 'cp437') {
      [...CP437_HIGH].forEach((c, i) => map.set(c, [0x80 + i]));
    } else if (enc === 'windows-1252') {
      const s = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 128 }, (_, i) => 0x80 + i));
      [...s].forEach((c, i) => { if (!map.has(c)) map.set(c, [0x80 + i]); });
    } else {
      // double-byte code pages: every lead / trail pair decoded at once (pairs separated by '\n', which is never a
      // trail byte, so a bad pair cannot shift the ones after it); the first (lowest) code of a character wins
      const leads = [];
      for (let a = 0x81; a <= 0xfe; a++) leads.push(a);
      const pairs = [];
      for (const a of leads) for (let b = 0x40; b <= 0xfe; b++) if (b !== 0x7f) pairs.push([a, b]);
      const buf = new Uint8Array(pairs.length * 3);
      pairs.forEach(([a, b], i) => buf.set([a, b, 0x0a], i * 3));
      const parts = new TextDecoder(enc).decode(buf).split('\n');
      pairs.forEach((p, i) => {
        const c = parts[i];
        if (c && [...c].length === 1 && c !== '�' && c.codePointAt(0) >= 0x80 && !map.has(c)) map.set(c, p);
      });
      if (enc === 'shift_jis') {
        // half-width katakana (single bytes 0xA1..0xDF)
        const s = new TextDecoder('shift_jis').decode(Uint8Array.from({ length: 63 }, (_, i) => 0xa1 + i));
        [...s].forEach((c, i) => map.set(c, [0xa1 + i]));
      }
    }
  } catch {
    /* this runtime has no such decoder */
  }
  encoders.set(enc, map);
  return map;
}
function encodeAs(enc, str) {
  if (enc === 'utf-8') return new TextEncoder().encode(str);
  const t = encoderTable(enc);
  const out = [];
  for (const c of str) {
    const cp = c.codePointAt(0);
    if (cp < 0x80) out.push(cp);
    else {
      const b = t.get(c);
      if (!b) return null;
      out.push(...b);
    }
  }
  return Uint8Array.from(out);
}
function decodeAs(enc, bytes) {
  if (enc === 'cp437') return [...bytes].map((b) => (b < 0x80 ? String.fromCharCode(b) : CP437_HIGH[b - 0x80])).join('');
  try {
    return new TextDecoder(enc, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
/** `name` written in code page `from` and read back as `to` (null when it cannot be written or read that way). */
export function mojibakeOf(name, from, to) {
  const b = encodeAs(from, name);
  if (!b) return null;
  const s = decodeAs(to, b);
  return s && s !== name && !s.includes('�') ? s : null;
}

/**
 * The file a path means when the bank's file names were mangled on extraction (see above), via `resolve` (a
 * makePathResolver result), else null. Only names with non-ASCII characters can be mangled; the last segments
 * are re-spelled (file name first, then its folders too).
 */
export function resolveMojibake(p, resolve) {
  const path = String(p ?? '');
  if (!/[^\x00-\x7f]/.test(path)) return null;
  const segs = path.split('/');
  for (const [from, to] of MOJIBAKE_PAIRS) {
    const conv = segs.map((s) => (/[^\x00-\x7f]/.test(s) ? mojibakeOf(s, from, to) : s));
    for (let k = 1; k <= segs.length; k++) {
      const tail = conv.slice(segs.length - k);
      if (tail.some((s) => s == null)) break;
      const cand = [...segs.slice(0, segs.length - k), ...tail].join('/');
      if (cand === path) continue;
      const hit = resolve(cand);
      if (hit) return hit;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ notes */

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** 'C4' → 60, 'C#4' → 61, 'Db4' → 61 (OpenUtau MusicMath.NameToTone). NaN when unparsable. */
export function nameToTone(name) {
  const m = /^\s*([A-Ga-g])([#♯b♭]?)(-?\d+)\s*$/.exec(String(name ?? ''));
  if (!m) return NaN;
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return (parseInt(m[3], 10) + 1) * 12 + NOTE_INDEX[m[1].toUpperCase()] + acc;
}

/** 60 → 'C4' */
export function toneToName(t) {
  return NOTE_NAMES[((t % 12) + 12) % 12] + (Math.floor(t / 12) - 1);
}

/**
 * Parse subbank tone ranges. Accepts ['C1-C#4', 'D4'], 'C1-C#4,D4-F#4', [[24, 61]] or [24, 61].
 * @returns {Array<[number, number]>}
 */
export function parseToneRanges(input) {
  const out = [];
  if (input == null) return out;
  let items = input;
  if (typeof items === 'string') items = items.split(',');
  if (!Array.isArray(items)) items = [items];
  if (items.length === 2 && items.every((x) => typeof x === 'number')) items = [items];
  for (const it of items) {
    if (Array.isArray(it) && it.length >= 2 && Number.isFinite(+it[0]) && Number.isFinite(+it[1])) {
      out.push([Math.min(+it[0], +it[1]), Math.max(+it[0], +it[1])]);
      continue;
    }
    if (typeof it === 'number') {
      if (it > 0) out.push([it, it]);
      continue;
    }
    const parts = String(it).trim().split('-');
    if (parts.length === 1) {
      const t = nameToTone(parts[0]);
      if (t > 0) out.push([t, t]);
    } else if (parts.length === 2) {
      const a = nameToTone(parts[0]);
      const b = nameToTone(parts[1]);
      if (a > 0 && b > 0) out.push([Math.min(a, b), Math.max(a, b)]);
    }
  }
  return out;
}

/** [[24, 61]] → ['C1-C#4'] */
export function formatToneRanges(ranges) {
  return (ranges || []).map(([a, b]) => (a === b ? toneToName(a) : `${toneToName(a)}-${toneToName(b)}`));
}

/* ------------------------------------------------------------------ oto.ini (§2) */

function parseNum(s) {
  if (s === undefined) return 0;
  const t = s.trim();
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Parse one oto.ini. WAV names are relative to the oto.ini's folder (`dir`, relative to the bank root).
 * Invalid lines (no `=`, `#Charset:`, unparsable numbers) are skipped.
 * @returns {OtoEntry[]} { alias, file, offset, consonant, cutoff, preutter, overlap, set, line }
 */
export function parseOto(text, { dir = '' } = {}) {
  const out = [];
  const lines = String(text || '').replace(/^\ufeff/, '').split(/\r\n|\n|\r/);
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li].trim();
    if (!line) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const wav = line.slice(0, eq).trim();
    if (!wav || (wav.startsWith('#') && !/\.wav$/i.test(wav))) continue;
    const parts = line.slice(eq + 1).split(',');
    const nums = [parseNum(parts[1]), parseNum(parts[2]), parseNum(parts[3]), parseNum(parts[4]), parseNum(parts[5])];
    if (nums.some(Number.isNaN)) continue;
    const file = joinPath(dir, wav);
    if (!file) continue;
    const alias = parts[0] ? parts[0].normalize('NFC') : stem(file);
    const e = {
      alias,
      file,
      offset: nums[0],
      consonant: nums[1],
      cutoff: nums[2],
      preutter: nums[3],
      overlap: nums[4],
      set: dir,
      line: li,
    };
    // an empty alias field: the WAV's name is the alias (helper sets such as consonant banks have only these)
    if (!parts[0]) e.noAlias = true;
    out.push(e);
  }
  return out;
}

/** Serialize entries back to oto.ini lines (file names relative to `dir`). */
export function serializeOto(entries, { dir = '' } = {}) {
  const pre = dir ? `${dir}/` : '';
  const num = (v) => String(Math.round((+v || 0) * 1000) / 1000);
  return entries
    .map((e) => {
      const f = pre && e.file.startsWith(pre) ? e.file.slice(pre.length) : e.file;
      return `${f}=${e.alias},${num(e.offset)},${num(e.consonant)},${num(e.cutoff)},${num(e.preutter)},${num(e.overlap)}`;
    })
    .join('\r\n');
}

/** Absolute end (ms from file start) of an oto's usable region. */
export function otoEnd(e, durationMs) {
  return e.cutoff < 0 ? e.offset - e.cutoff : durationMs - e.cutoff;
}

/** OpenUtau VoicebankErrorChecker rules for one entry. Returns [{ code, level, message }]. */
export function validateOto(e, durationMs) {
  const issues = [];
  const err = (code, message) => issues.push({ code, level: 'error', message });
  const end = otoEnd(e, durationMs);
  if (e.offset < 0) err('offsetshort', 'Offset is negative');
  if (Number.isFinite(durationMs)) {
    if (e.offset > durationMs) err('offsetoutofduration', 'Offset is beyond the end of the file');
    if (e.preutter + e.offset > durationMs) err('preutteroutofduration', 'Preutterance is beyond the end of the file');
    if (e.consonant + e.offset > durationMs) err('consonantoutofduration', 'Fixed region is beyond the end of the file');
    if (e.overlap + e.offset > durationMs) err('overlapoutofduration', 'Overlap is beyond the end of the file');
    if (end > durationMs + 0.5) err('cutoffoutofduration', 'Cutoff is beyond the end of the file');
  }
  if (e.preutter < 0) err('preuttershort', 'Preutterance is negative');
  if (e.consonant < 0) err('consonantshort', 'Fixed region is negative');
  if (end < e.offset + e.preutter) err('cutoffpreutter', 'Cutoff is before the preutterance');
  if (end < e.offset + e.overlap) err('cutoffoverlap', 'Cutoff is before the overlap');
  if (end <= e.offset + e.consonant) err('cutoffconsonant', 'Cutoff is inside the fixed region');
  const a = e.alias || '';
  if (/^\s|\s$/.test(a)) issues.push({ code: 'aliasstartwithspace', level: 'info', message: 'Alias starts or ends with a space' });
  if (/ {2,}/.test(a)) issues.push({ code: 'aliasmultiplespaces', level: 'info', message: 'Alias has repeated spaces' });
  if (a.includes('\u3000')) issues.push({ code: 'aliasfullwidthspaces', level: 'info', message: 'Alias has a full-width space' });
  return issues;
}

/* ------------------------------------------------------------------ suffix-only subbanks (append banks) */

const KANA_RE = /[぀-ヿ]/;

/** MIDI tone of a pitch tag ('A3', '_C#4', 'As4' = A#4, 'Eb4'), or NaN. */
export function pitchTagTone(tag) {
  const m = /^[_\-\s]*([A-G])([#b♯♭s]?)(-?\d)$/.exec(String(tag ?? ''));
  if (!m) return NaN;
  return nameToTone(`${m[1]}${m[2] === 's' ? '#' : m[2]}${m[3]}`);
}

/**
 * Trailing affix of an alias: the run after its last kana for kana aliases ('あ↑' -> '↑', "か'" -> "'",
 * 'あ_M' -> '_M'), else a '_X' tail ('o ch_M' -> '_M', 'ka_C4' -> '_C4'). Alternate numbers are dropped
 * ('- あ2' -> '', "あ'2" -> "'", '- あ2A3' -> 'A3'). '' = no affix; null = no core part (ignored).
 */
export function aliasSuffix(alias) {
  const s = String(alias ?? '');
  if (KANA_RE.test(s)) {
    const m = /[^぀-ヿ\s]+$/u.exec(s);
    if (!m) return '';
    let x = m[0].replace(/^\d+/, '');
    if (!Number.isFinite(pitchTagTone(x))) x = x.replace(/\d+$/, '');
    return x;
  }
  const m = /_[A-Za-z][A-Za-z#]*\d?$/.exec(s);
  if (!m) return '';
  const core = s.slice(0, m.index).trim();
  return core && core !== '-' ? m[0] : null;
}

/**
 * Subbanks of a bank whose aliases all carry a suffix but which has no character.yaml subbanks / prefix.map
 * (append banks such as TETO's edge "'", weak 弱, shout ↑ sets, multi-colour sets like Raiko's _M / _P / _S / _V).
 * A set (oto.ini folder) counts when one non-empty suffix covers >= 90 % of its aliases and fewer than half of
 * those also exist without it. One suffix for the bank -> one main subbank; pitch tags per set ('A3', '_C4')
 * -> main-colour tone ranges split between the pitches; other per-set suffixes -> the largest set is the main
 * colour, the others become colours named after their folder ('A3-Mellow' -> 'Mellow').
 * @param {{ name: string, aliases: string[] }[]} sets
 * @param {Set<string>} [all] every alias of the bank (for the "also exists without it" test)
 * @returns {object[]|null} subbanks ({ color, prefix, suffix, toneRanges })
 */
export function inferSuffixSubbanks(sets, all = null) {
  const every = all || new Set(sets.flatMap((s) => s.aliases));
  const found = [];
  for (const s of sets) {
    const counts = new Map();
    let total = 0;
    for (const a of new Set(s.aliases)) {
      const x = aliasSuffix(a);
      if (x == null) continue;
      total++;
      if (x) counts.set(x, (counts.get(x) || 0) + 1);
    }
    if (total < 5) continue;
    let top = null;
    let n = 0;
    for (const [x, c] of counts) if (c > n) [top, n] = [x, c];
    if (!top || n < 0.9 * total) continue;
    let bare = 0;
    let withIt = 0;
    for (const a of new Set(s.aliases)) {
      if (!a.endsWith(top) || a.length <= top.length) continue;
      withIt++;
      if (every.has(a.slice(0, -top.length))) bare++;
    }
    if (withIt && bare / withIt >= 0.5) continue;
    found.push({ name: s.name || '', suffix: top, size: withIt });
  }
  if (!found.length) return null;
  const suffixes = [...new Set(found.map((f) => f.suffix))];
  const full = [[24, 107]];
  if (suffixes.length === 1) return [{ color: '', prefix: '', suffix: suffixes[0], toneRanges: full }];
  const tones = suffixes.map((x) => pitchTagTone(x));
  if (tones.every(Number.isFinite)) {
    // recorded pitches: each suffix sings the tones nearest to its pitch
    const order = suffixes.map((x, i) => ({ x, t: tones[i] })).sort((a, b) => a.t - b.t);
    return order.map(({ x, t }, i) => {
      const lo = i === 0 ? 24 : Math.floor((order[i - 1].t + t) / 2) + 1;
      const hi = i === order.length - 1 ? 107 : Math.floor((t + order[i + 1].t) / 2);
      return { color: '', prefix: '', suffix: x, toneRanges: [[lo, hi]] };
    });
  }
  const bySuffix = new Map();
  for (const f of found) {
    const cur = bySuffix.get(f.suffix);
    if (!cur || f.size > cur.size) bySuffix.set(f.suffix, f);
  }
  const list = [...bySuffix.values()].sort((a, b) => b.size - a.size);
  const used = new Set();
  return list.map((f, i) => {
    if (i === 0) return { color: '', prefix: '', suffix: f.suffix, toneRanges: full };
    const folder = basename(f.name || '').replace(/^[A-G][#b♯s]?\d[-_ ]*/, '').trim();
    let color = folder || f.suffix.replace(/^[_\-]+/, '') || `Colour ${i + 1}`;
    while (used.has(color)) color += ' 2';
    used.add(color);
    return { color, prefix: '', suffix: f.suffix, toneRanges: full };
  });
}

/* ------------------------------------------------------------------ placeholder (unconfigured) entries */

const isZero = (x) => Number(x) === 0;
/**
 * An entry whose alias is its own: not an automatic, user-edited or empty-alias entry, and not the WAV's name
 * (also with a subbank affix: 'kO_sO_hO.wav' = 'kO_sO_hO_Sw').
 */
const ownAlias = (e) => {
  if (e.auto || e.edited || e.noAlias) return false;
  const a = String(e.alias ?? '').normalize('NFC');
  const w = stem(String(e.file ?? '')).normalize('NFC');
  return !(w && (a === w || a.startsWith(w) || a.endsWith(w)));
};

/**
 * Whether an oto entry is an unconfigured placeholder of a recording list: all five values 0
 * ('ad_ed_id_od_ud.wav=e d-_C4,0,0,0,0,0') on an alias of its own. A WAV-name alias with zeros ('あ.wav=あ,0,0,0,0,0'
 * or an empty alias field) plays the whole file on purpose, and automatic (unlisted WAV) or user-edited entries
 * are never placeholders.
 */
export function isUnconfiguredOto(e) {
  if (!e || !ownAlias(e)) return false;
  return isZero(e.offset) && isZero(e.consonant) && isZero(e.cutoff) && isZero(e.preutter) && isZero(e.overlap);
}

/**
 * The placeholder entries among a bank's entries (the resolver never sings them; the Singers oto list keeps them
 * so they can be configured): isUnconfiguredOto, plus entries that set only a cutoff (offset, fixed region,
 * preutterance and overlap 0: the '00-CC' lists of recording-list templates, 'ab_kab_mab.wav=b k,0,0,-600,0,0')
 * when every entry of their WAV looks like that and the WAV carries at least two aliases. An alias with only a
 * cutoff next to configured ones of its WAV ('し.wav=sh,0,0,1563,0,0' beside 'し') is a deliberate whole-file alias.
 * @param {object[]} entries
 * @returns {Set<object>}
 */
export function unconfiguredEntries(entries) {
  const out = new Set();
  const byFile = new Map();
  for (const e of entries || []) {
    if (!e || e.file == null) continue;
    if (isUnconfiguredOto(e)) out.add(e);
    let list = byFile.get(e.file);
    if (!list) byFile.set(e.file, (list = []));
    list.push(e);
  }
  const cutoffOnly = (e) => ownAlias(e) && isZero(e.offset) && isZero(e.consonant) && isZero(e.preutter) && isZero(e.overlap);
  for (const list of byFile.values()) {
    if (list.length < 2 || new Set(list.map((e) => e.alias)).size < 2 || !list.every(cutoffOnly)) continue;
    for (const e of list) out.add(e);
  }
  return out;
}

/** Entries -> [{ name: set folder, aliases }] (the input of inferSuffixSubbanks). */
function setsOf(entries) {
  const m = new Map();
  for (const e of entries) {
    const k = e.set ?? '';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(e.alias);
  }
  return [...m].map(([name, aliases]) => ({ name, aliases }));
}

/**
 * Build an OtoSet from parsed entries (load order = precedence: first alias wins).
 * Without subbanks and prefix.map, suffix-only subbanks are inferred from the aliases (inferSuffixSubbanks);
 * pass subbanks: [] to keep none.
 * @returns {{ entries, byAlias: Map<string, OtoEntry[]>, aliases: string[], prefixMap, subbanks, style, language, sets }}
 */
export function buildOtoSet(entries, { prefixMap = null, subbanks = null, style = 'unknown', language = null } = {}) {
  const byAlias = new Map();
  const aliases = [];
  const sets = [];
  const seenSets = new Set();
  // recording-list placeholders (all values 0, or only a cutoff in a multi-alias WAV): listed, never sung
  const placeholders = unconfiguredEntries(entries);
  for (const e of entries) {
    if (placeholders.has(e)) e.unconfigured = true;
    else if (e.unconfigured) delete e.unconfigured;
    let list = byAlias.get(e.alias);
    if (!list) {
      byAlias.set(e.alias, (list = []));
      aliases.push(e.alias);
    }
    list.push(e);
    const s = e.set ?? '';
    if (!seenSets.has(s)) {
      seenSets.add(s);
      sets.push(s);
    }
  }
  const pm = prefixMap instanceof Map ? prefixMap : new Map();
  let sb = Array.isArray(subbanks) && subbanks.length ? subbanks : null;
  if (!sb && pm.size) sb = prefixMapToSubbanks(pm);
  if (!sb && subbanks == null && entries.length) sb = inferSuffixSubbanks(setsOf(entries.filter((e) => !e.auto && !e.missing && !e.unconfigured)), new Set(aliases));
  return { entries, byAlias, aliases, prefixMap: pm, subbanks: sb || [], style, language, sets };
}

/**
 * Alias lookup with voice colour + tone (port of OpenUtau ClassicSinger.TryGetMappedOto).
 * Tries coloured subbanks, then main-colour subbanks for the tone, then the bare alias.
 */
export function findOto(otoSet, phoneme, { tone = 60, color = '' } = {}) {
  if (!otoSet || phoneme == null) return null;
  const get = (a) => otoSet.byAlias.get(a)?.[0] || null;
  const sbs = otoSet.subbanks || [];
  const inRange = (s) => (s.toneRanges || []).some(([lo, hi]) => tone >= lo && tone <= hi);
  if (color) {
    for (const s of sbs) {
      if (s.color === color && inRange(s)) {
        const o = get(`${s.prefix || ''}${phoneme}${s.suffix || ''}`);
        if (o) return o;
      }
    }
  }
  for (const s of sbs) {
    if (!s.color && inRange(s)) {
      const o = get(`${s.prefix || ''}${phoneme}${s.suffix || ''}`);
      if (o) return o;
    }
  }
  return get(phoneme);
}

/* ------------------------------------------------------------------ character.txt (§1.2) */

/** @returns {{ name, image, author, voice, web, sample, version, other: string[] }} */
export function parseCharacterTxt(text) {
  const info = { name: null, image: null, author: null, voice: null, web: null, sample: null, version: null, other: [] };
  let altName = null;
  for (const raw of String(text || '').replace(/^\ufeff/, '').split(/\r\n|\n|\r/)) {
    const t = raw.trim();
    if (!t) continue;
    let i = t.indexOf('=');
    if (i < 0) i = t.indexOf(':');
    if (i < 0) i = t.indexOf('：');
    if (i < 0) {
      info.other.push(t);
      continue;
    }
    const key = t.slice(0, i).trim().toLowerCase();
    const value = t.slice(i + 1).trim();
    if (key === 'name') info.name = value;
    else if (key === '名前') altName = value;
    else if (key === 'image') info.image = value;
    else if (key === 'author' || key === 'created by') info.author = value;
    else if (key === 'cv' || key.startsWith('voice')) info.voice = value;
    else if (key === 'sample') info.sample = value;
    else if (key === 'web') info.web = value;
    else if (key === 'version') info.version = value;
    else info.other.push(t);
  }
  if (!info.name && altName) info.name = altName;
  return info;
}

/* ------------------------------------------------------------------ prefix.map (§1.5) */

/** @returns {Map<number, { prefix: string, suffix: string }>} */
export function parsePrefixMap(text) {
  const map = new Map();
  for (const raw of String(text || '').replace(/^\ufeff/, '').split(/\r\n|\n|\r/)) {
    if (!raw.trim()) continue;
    const parts = raw.split('\t');
    if (parts.length < 3) continue;
    const tone = nameToTone(parts[0]);
    if (!(tone > 0)) continue;
    map.set(tone, { prefix: parts[1].trim(), suffix: parts[2].trim() });
  }
  return map;
}

/** Merge consecutive tones sharing (prefix, suffix) into subbanks of one colour. */
export function prefixMapToSubbanks(map, color = '') {
  const tones = [...map.keys()].sort((a, b) => a - b);
  const byPair = new Map();
  let prevKey = null;
  let prevTone = -10;
  for (const t of tones) {
    const { prefix, suffix } = map.get(t);
    const key = `${prefix}\u0000${suffix}`;
    let sb = byPair.get(key);
    if (!sb) byPair.set(key, (sb = { color, prefix, suffix, toneRanges: [] }));
    const last = sb.toneRanges[sb.toneRanges.length - 1];
    if (prevKey === key && last && t === prevTone + 1) last[1] = t;
    else sb.toneRanges.push([t, t]);
    prevKey = key;
    prevTone = t;
  }
  return [...byPair.values()];
}

/** Serialize a prefix map (B7 → C1 like UTAU). */
export function serializePrefixMap(map) {
  const lines = [];
  for (let t = 107; t >= 24; t--) {
    const e = map.get(t) || { prefix: '', suffix: '' };
    lines.push(`${toneToName(t)}\t${e.prefix}\t${e.suffix}`);
  }
  return lines.join('\r\n');
}

/* ------------------------------------------------------------------ presamp.ini (CVVC syllable tables) */

/**
 * Parse a presamp.ini (UTAU presamp 1.7: the CVVC / VCV syllable tables many non-Japanese CVVC banks ship).
 *   [VOWEL]      name=vowelAlias=lyric,lyric,…=volume   -> the vowel of every listed syllable
 *   [CONSONANT]  name=lyric,lyric,…=flag                 -> the consonant (VC target) of every listed syllable
 *   [PRIORITY] [ENDTYPE] [ENDTYPE1] [ENDTYPE2] [REPLACE] [ALIAS]
 * @returns {{ vowels: Map<string,string>, vowelNames: Set<string>, consonants: Map<string,string>,
 *   consonantNames: Set<string>, priority: Set<string>, endTypes: string[], replace: Map<string,string>,
 *   alias: Record<string,string> } | null} null when the text has no syllable tables
 */
export function parsePresamp(text) {
  const vowels = new Map();
  const vowelNames = new Set();
  const consonants = new Map();
  const consonantNames = new Set();
  const priority = new Set();
  const endTypes = [];
  const replace = new Map();
  const alias = {};
  let section = '';
  for (const raw of String(text || '').replace(/^﻿/, '').split(/\r\n|\n|\r/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('//')) continue;
    const m = /^\[([^\]]+)\]$/.exec(line);
    if (m) {
      section = m[1].trim().toUpperCase();
      continue;
    }
    const parts = line.split('=');
    const list = (s) => String(s ?? '').split(',').map((x) => x.normalize('NFC').trim()).filter(Boolean);
    if (section === 'VOWEL' && parts.length >= 3) {
      // presamp 1.7: name=alias=lyrics=volume; older files: name=lyrics=volume
      const name = parts[0].trim();
      if (!name) continue;
      const va = parts.length >= 4 ? (parts[1].trim() || name) : name;
      vowelNames.add(va);
      for (const l of list(parts.length >= 4 ? parts[2] : parts[1])) if (!vowels.has(l)) vowels.set(l, va);
    } else if (section === 'CONSONANT' && parts.length >= 2) {
      const name = parts[0].trim();
      if (!name) continue;
      consonantNames.add(name);
      for (const l of list(parts[1])) if (!consonants.has(l)) consonants.set(l, name);
    } else if (section === 'PRIORITY') {
      for (const p of list(line)) if (p !== 'N/A') priority.add(p);
    } else if (/^ENDTYPE\d*$/.test(section)) {
      if (line && !/^\d+$/.test(line)) endTypes.push(raw.replace(/^\s+|\s+$/g, ''));
    } else if (section === 'REPLACE' && parts.length >= 2) {
      replace.set(parts[0].trim(), parts.slice(1).join('=').trim());
    } else if (section === 'ALIAS' && parts.length >= 2) {
      alias[parts[0].trim().toUpperCase()] = parts.slice(1).join('=');
    }
  }
  if (!vowels.size && !consonants.size) return null;
  return { vowels, vowelNames, consonants, consonantNames, priority, endTypes, replace, alias };
}

/* ------------------------------------------------------------------ bank dictionaries (OpenUtau G2pDictionary yaml) */

/**
 * Pronunciation dictionaries a voicebank can ship for an OpenUtau phonemizer (the singer-folder file OpenUtau's
 * phonemizer loads before its built-in G2P): root file name -> Cantora phonemizer id, best first.
 * 'en-xsampa*.yaml' also matches copies of OpenUtau's EN X-SAMPA template ('en-xsampa-temp.yaml', the dictionary
 * OpenUtau itself starts from for every X-SAMPA bank).
 */
const DICTIONARY_FILES = [
  [/^arpasing\.ya?ml$/i, 'en-arpasing', 0],
  [/^en-xsampa\.ya?ml$/i, 'en-xsampa', 0],
  [/^xsampa\.ya?ml$/i, 'en-xsampa', 1],
  [/^en-xsampa[^/]*\.ya?ml$/i, 'en-xsampa', 2],
];
/** { phonemizerId: root file } of the dictionaries in a bank's file list (undefined when there are none). */
export function bankDictionaryFiles(files) {
  const best = new Map();
  for (const f of files || []) {
    if (f.includes('/')) continue;
    for (const [re, id, rank] of DICTIONARY_FILES) {
      if (!re.test(f)) continue;
      const cur = best.get(id);
      if (!cur || rank < cur.rank) best.set(id, { f, rank });
      break;
    }
  }
  return best.size ? Object.fromEntries([...best].map(([id, { f }]) => [id, f])) : undefined;
}

const yamlUnquote = (s) => {
  const t = String(s ?? '').trim();
  if (t.length >= 2 && ((t[0] === '"' && t[t.length - 1] === '"') || (t[0] === "'" && t[t.length - 1] === "'"))) {
    const inner = t.slice(1, -1);
    if (t[0] === "'") return inner.includes("''") ? inner.replace(/''/g, "'") : inner;
    return inner.includes('\\') ? inner.replace(/\\(["\\/])/g, '$1').replace(/\\n/g, '\n').replace(/\\t/g, '\t') : inner;
  }
  return t;
};
/** Split a flow collection's inside on commas outside quotes / brackets. */
function flowItems(s) {
  const out = [];
  let q = null;
  let depth = 0;
  let cur = '';
  for (const c of s) {
    if (q) {
      cur += c;
      if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      q = c;
      cur += c;
    } else if (c === '[' || c === '{') {
      depth++;
      cur += c;
    } else if (c === ']' || c === '}') {
      depth--;
      cur += c;
    } else if (c === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const yamlValue = (v) => {
  const t = String(v ?? '').trim();
  if (t.startsWith('[') && t.endsWith(']')) return flowItems(t.slice(1, -1)).map(yamlUnquote).filter((x) => x !== '');
  return yamlUnquote(t);
};
/** 'key: value' (the key may be quoted); null when the text is not a mapping pair. */
function yamlPair(s) {
  const m = /^("[^"]*"|'[^']*'|[^:\s][^:]*?)\s*:(?:\s+(.*)|\s*)$/.exec(s);
  return m ? [yamlUnquote(m[1]), yamlValue(m[2] ?? '')] : null;
}

/**
 * Parse an OpenUtau G2pDictionary yaml (arpasing.yaml, en-xsampa.yaml …): `symbols` [{ symbol, type }],
 * `entries` [{ grapheme, phonemes: [..] }] and `replacements` [{ from, to }], block or flow style. The usual
 * two-line entries are matched in one regex pass (OpenUtau's EN X-SAMPA template has 130 000 of them); other
 * shapes go through a small line parser.
 * @returns {{ symbols: Map<string,string>, vowels: Set<string>, entries: Map<string,string[]>,
 *   replacements: Map<string,string[]> }} graphemes lower-cased (NFC)
 */
export function parseG2pDictionary(text) {
  const it = g2pDictionaryParser(text);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/** parseG2pDictionary() that yields to the event loop every few thousand lines (a big dictionary on the main thread). */
export async function parseG2pDictionaryAsync(text, { chunkLines = 4096 } = {}) {
  const it = g2pDictionaryParser(text, chunkLines);
  let r = it.next();
  while (!r.done) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    r = it.next();
  }
  return r.value;
}

// the usual two-line entry ('  - grapheme: "word"' + '    phonemes: [a, b, c]'), matched in one pass
const ENTRY_RE = /^[ \t]*-[ \t]+grapheme:[ \t]*([^\r\n]*?)[ \t]*\r?\n[ \t]+phonemes:[ \t]*\[([^\]\r\n]*)\][ \t]*$/gm;
const ITEM_RE = /^[ \t]*-(?:[ \t]|$)/gm;
const TOP_KEY_RE = /^([A-Za-z_]+)[ \t]*:[^\r\n]*$/gm;

function* g2pDictionaryParser(text, chunkLines = Infinity) {
  const symbols = new Map();
  const entries = new Map();
  const replacements = new Map();
  const src = String(text || '').replace(/^\ufeff/, '');
  const addEntry = (grapheme, phonemes) => {
    const g0 = String(grapheme);
    const g = (/[^\x00-\x7f]/.test(g0) ? g0.normalize('NFC') : g0).toLowerCase();
    if (g && !entries.has(g)) entries.set(g, phonemes);
  };
  // the generic line parser (symbols, replacements, flow-style or unusual entries)
  function* lineParse(body, section) {
    let item = null;
    const flush = () => {
      if (!item) return;
      if (section === 'symbols' && typeof item.symbol === 'string' && item.symbol) symbols.set(item.symbol, String(item.type || '').toLowerCase());
      else if (section === 'entries' && item.grapheme != null && Array.isArray(item.phonemes)) addEntry(item.grapheme, item.phonemes.map(String));
      else if (section === 'replacements' && item.from != null && item.to != null) {
        const from = Array.isArray(item.from) ? item.from.join(' ') : String(item.from);
        if (from && !replacements.has(from)) replacements.set(from, Array.isArray(item.to) ? item.to.map(String) : [String(item.to)]);
      }
      item = null;
    };
    let n = 0;
    for (const raw of body.split(/\r\n|\n|\r/)) {
      if (++n >= chunkLines) {
        n = 0;
        yield;
      }
      const t = raw.trim();
      if (!t || t[0] === '#') continue;
      let b = t;
      if (t.startsWith('- ') || t === '-') {
        flush();
        item = {};
        b = t.slice(1).trim();
        if (!b) continue;
      }
      if (!item) continue;
      if (b.startsWith('{') && b.endsWith('}')) {
        for (const part of flowItems(b.slice(1, -1))) {
          const kv = yamlPair(part);
          if (kv) item[kv[0]] = kv[1];
        }
        continue;
      }
      const kv = yamlPair(b);
      if (kv) item[kv[0]] = kv[1];
    }
    flush();
  }
  // top-level sections (unindented 'key:' lines)
  const heads = [];
  TOP_KEY_RE.lastIndex = 0;
  for (let m; (m = TOP_KEY_RE.exec(src));) heads.push({ name: m[1].toLowerCase(), from: m.index + m[0].length, at: m.index });
  for (let k = 0; k < heads.length; k++) {
    const { name, from } = heads[k];
    if (name !== 'symbols' && name !== 'entries' && name !== 'replacements') continue;
    const body = src.slice(from, k + 1 < heads.length ? heads[k + 1].at : src.length);
    if (name !== 'entries') {
      yield* lineParse(body, name);
      continue;
    }
    // entries: one regex pass over the usual shape; any other shape in the section -> the line parser
    let count = 0;
    ENTRY_RE.lastIndex = 0;
    for (let m; (m = ENTRY_RE.exec(body));) {
      const inner = m[2];
      const ph = inner.split(',').map((x) => x.trim()).filter(Boolean);
      addEntry(yamlUnquote(m[1]), /["']/.test(inner) ? ph.map(yamlUnquote) : ph);
      if (++count % chunkLines === 0) yield;
    }
    let items = 0;
    ITEM_RE.lastIndex = 0;
    while (ITEM_RE.exec(body)) items++;
    if (items !== count) {
      entries.clear();
      yield* lineParse(body, 'entries');
    }
  }
  const vowels = new Set([...symbols].filter(([, ty]) => ty === 'vowel').map(([sym]) => sym));
  return { symbols, vowels, entries, replacements };
}

/* ------------------------------------------------------------------ install.txt (§1.8) */

/** @returns {{ type, folder, contentsdir, description, [key]: string }} */
export function parseInstallTxt(text) {
  const out = {};
  for (const raw of String(text || '').replace(/^\ufeff/, '').split(/\r\n|\n|\r/)) {
    const t = raw.trim();
    const i = t.indexOf('=');
    if (i <= 0) continue;
    out[t.slice(0, i).trim().toLowerCase()] = t.slice(i + 1).trim();
  }
  if (out.contentsdir) out.contentsdir = normalizeRelPath(out.contentsdir);
  return out;
}

/** First `maxChars` of a readme, line endings normalized, trailing junk trimmed. */
export function parseReadme(text, maxChars = 4096) {
  let t = String(text || '').replace(/^\ufeff/, '').replace(/\r\n|\r/g, '\n');
  if (t.length > maxChars) t = `${t.slice(0, maxChars).replace(/\ufffd+$/, '')}\n…`;
  return t.replace(/\ufffd+$/, '').trimEnd();
}

/* ------------------------------------------------------------------ YAML subset (character.yaml) */

function stripYamlComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\' && q === '"') i++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s[{,:]/.test(s[i - 1])) q = c;
    } else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) {
      return s.slice(0, i);
    }
  }
  return s;
}

function unquote(s) {
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1).replace(/''/g, "'");
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    return s.slice(1, -1).replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (_, e) => {
      if (e[0] === 'u' || e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
      return { n: '\n', t: '\t', r: '\r', 0: '\0', '"': '"', '\\': '\\', '/': '/', ' ': ' ' }[e] ?? e;
    });
  }
  return null;
}

function yamlScalar(raw) {
  const s = raw.trim();
  const q = unquote(s);
  if (q !== null) return q;
  if (s === '' || s === '~' || /^null$/i.test(s)) return null;
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  // Numbers only when they round-trip, so versions like "1.10" or "007" stay strings.
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) && String(Number(s)) === s.replace(/^\+/, '')) return Number(s);
  return s;
}

/** Parse a flow collection `[a, 'b', {c: d}]` / `{a: 1}`. */
function yamlFlow(src) {
  let i = 0;
  const ws = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const value = (stops) => {
    ws();
    const c = src[i];
    if (c === '[') {
      i++;
      const arr = [];
      for (;;) {
        ws();
        if (src[i] === ']') { i++; break; }
        if (i >= src.length) break;
        arr.push(value(',]'));
        ws();
        if (src[i] === ',') i++;
      }
      return arr;
    }
    if (c === '{') {
      i++;
      const obj = {};
      for (;;) {
        ws();
        if (src[i] === '}') { i++; break; }
        if (i >= src.length) break;
        const k = value(':,}');
        ws();
        let v = null;
        if (src[i] === ':') {
          i++;
          v = value(',}');
        }
        obj[String(k)] = v;
        ws();
        if (src[i] === ',') i++;
      }
      return obj;
    }
    if (c === '"' || c === "'") {
      const start = i;
      i++;
      while (i < src.length) {
        if (src[i] === '\\' && c === '"') i += 2;
        else if (src[i] === c) {
          if (c === "'" && src[i + 1] === "'") i += 2;
          else { i++; break; }
        } else i++;
      }
      return unquote(src.slice(start, i));
    }
    const start = i;
    while (i < src.length && !stops.includes(src[i])) i++;
    return yamlScalar(src.slice(start, i));
  };
  return value('');
}

/**
 * Parse the YAML subset used by character.yaml: block maps, block sequences (also at the parent key's
 * indentation), `- key: value` list items, flow `[..]`/`{..}`, quoted/plain scalars, `|`/`>` block scalars,
 * comments and `---` document markers.
 */
export function parseYaml(text) {
  const L = String(text || '').replace(/^\ufeff/, '').replace(/\t/g, '  ').split(/\r\n|\n|\r/);
  let i = 0;
  const indentOf = (s) => s.length - s.trimStart().length;
  const blank = (s) => /^\s*(#.*)?$/.test(s) || /^(---|\.\.\.)(\s.*)?$/.test(s);
  const skip = () => {
    while (i < L.length && blank(L[i])) i++;
  };
  const isSeqItem = (t) => t === '-' || t.startsWith('- ');
  const keyRe = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s'"#,[\]{}:][^:#]*?))\s*:(?:\s+|$)(.*)$/;
  const matchKey = (t) => {
    const m = keyRe.exec(t);
    if (!m) return null;
    const key = m[1] !== undefined ? unquote(`"${m[1]}"`) : m[2] !== undefined ? m[2].replace(/''/g, "'") : m[3].trim();
    return { key, rest: m[4] };
  };

  function blockScalar(parentIndent, header) {
    const folded = header[0] === '>';
    const keep = header.includes('+');
    const strip = header.includes('-');
    const lines = [];
    let ind = -1;
    while (i < L.length) {
      const l = L[i];
      if (l.trim() === '') {
        lines.push('');
        i++;
        continue;
      }
      const li = indentOf(l);
      if (li <= parentIndent) break;
      if (ind < 0) ind = li;
      if (li < ind) break;
      lines.push(l.slice(ind));
      i++;
    }
    while (!keep && lines.length && lines[lines.length - 1] === '') lines.pop();
    let s = lines.join('\n');
    if (folded) {
      s = '';
      for (let k = 0; k < lines.length; k++) s += lines[k] === '' ? '\n' : (k > 0 && lines[k - 1] !== '' ? ' ' : '') + lines[k];
    }
    if (!strip) s += '\n';
    return s;
  }

  function inlineValue(v, ind) {
    if (v[0] === '[' || v[0] === '{') {
      let src = v;
      const balanced = (s) => {
        let depth = 0;
        let q = null;
        for (const c of s) {
          if (q) { if (c === q) q = null; continue; }
          if (c === '"' || c === "'") q = c;
          else if (c === '[' || c === '{') depth++;
          else if (c === ']' || c === '}') depth--;
        }
        return depth <= 0;
      };
      while (!balanced(src) && i < L.length) src += ` ${stripYamlComment(L[i++]).trim()}`;
      return yamlFlow(src);
    }
    if (/^[|>][-+0-9]*$/.test(v)) return blockScalar(ind, v);
    // multi-line plain scalar continuation
    let s = v;
    while (i < L.length && !blank(L[i]) && indentOf(L[i]) > ind && !matchKey(L[i].trim()) && !isSeqItem(L[i].trim())) {
      s += ` ${stripYamlComment(L[i++]).trim()}`;
    }
    return yamlScalar(s);
  }

  function node(minIndent) {
    skip();
    if (i >= L.length) return null;
    const ind = indentOf(L[i]);
    if (ind < minIndent) return null;
    const t = L[i].slice(ind);
    if (isSeqItem(t)) return seq(ind);
    if (matchKey(stripYamlComment(t).trim() || t)) return map(ind);
    i++;
    return inlineValue(stripYamlComment(t).trim(), ind - 1);
  }

  function seq(ind) {
    const arr = [];
    for (;;) {
      skip();
      if (i >= L.length) break;
      const ci = indentOf(L[i]);
      const t = L[i].slice(ci);
      if (ci !== ind || !isSeqItem(t)) break;
      const rest = t === '-' ? '' : t.slice(2);
      const r = stripYamlComment(rest).trim();
      if (!r) {
        i++;
        arr.push(node(ind + 1));
        continue;
      }
      const col = ci + 2 + (rest.length - rest.trimStart().length);
      if (isSeqItem(r)) {
        L[i] = ' '.repeat(col) + rest.trimStart();
        arr.push(seq(col));
      } else if (r[0] !== '[' && r[0] !== '{' && matchKey(r)) {
        L[i] = ' '.repeat(col) + rest.trimStart();
        arr.push(map(col));
      } else {
        i++;
        arr.push(inlineValue(r, ind));
      }
    }
    return arr;
  }

  function map(ind) {
    const obj = {};
    for (;;) {
      skip();
      if (i >= L.length) break;
      const ci = indentOf(L[i]);
      if (ci !== ind) break;
      const t = L[i].slice(ci);
      if (isSeqItem(t)) break;
      const m = matchKey(t);
      i++;
      if (!m) continue;
      const v = stripYamlComment(m.rest).trim();
      if (v === '') {
        skip();
        if (i < L.length) {
          const ni = indentOf(L[i]);
          const nt = L[i].slice(ni);
          if (ni > ind || (ni === ind && isSeqItem(nt))) {
            obj[m.key] = node(ni);
            continue;
          }
        }
        obj[m.key] = null;
      } else {
        obj[m.key] = inlineValue(v, ind);
      }
    }
    return obj;
  }

  skip();
  if (i >= L.length) return null;
  return node(0);
}

/** Minimal YAML serializer (maps, lists, scalars) for writing character.yaml back. */
export function stringifyYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  const scalar = (v) => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    const s = String(v);
    if (/[\n\r\t\\]/.test(s)) return JSON.stringify(s);
    if (s === '' || /^[\s]|[\s]$|[:#\-?&*!|>'"%@`{}[\],]|^(true|false|null|~|[-+]?[\d.]+)$/i.test(s)) return `'${s.replace(/'/g, "''")}'`;
    return s;
  };
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    return value
      .map((v) => {
        if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) {
          const inner = stringifyYaml(v, indent + 2).split('\n');
          inner[0] = inner[0].slice(indent + 2);
          return `${pad}- ${inner.join('\n')}`;
        }
        return `${pad}- ${v && typeof v === 'object' ? stringifyYaml(v, indent + 2).trim() : scalar(v)}`;
      })
      .join('\n');
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (!keys.length) return '{}';
    return keys
      .map((k) => {
        const v = value[k];
        if (v && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length)) {
          return `${pad}${scalar(k)}:\n${stringifyYaml(v, Array.isArray(v) ? indent : indent + 2)}`;
        }
        return `${pad}${scalar(k)}: ${v && typeof v === 'object' ? (Array.isArray(v) ? '[]' : '{}') : scalar(v)}`;
      })
      .join('\n');
  }
  return pad + scalar(value);
}

/* ------------------------------------------------------------------ character.yaml (§1.3) */

const str = (v) => (v === null || v === undefined || v === '' ? null : String(v));

/** Parse + normalize character.yaml. Unknown keys are kept in `raw`. */
export function parseCharacterYaml(text) {
  let raw = null;
  try {
    raw = parseYaml(text);
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
  const subbanks = Array.isArray(raw.subbanks)
    ? raw.subbanks
        .filter((s) => s && typeof s === 'object')
        .map((s) => ({
          color: s.color == null ? '' : String(s.color),
          prefix: s.prefix == null ? '' : String(s.prefix),
          suffix: s.suffix == null ? '' : String(s.suffix),
          toneRanges: parseToneRanges(s.tone_ranges ?? s.toneRanges ?? []),
        }))
    : null;
  const ss = raw.symbol_set && typeof raw.symbol_set === 'object' ? raw.symbol_set : null;
  return {
    raw,
    name: str(raw.name),
    localizedNames: raw.localized_names && typeof raw.localized_names === 'object' ? raw.localized_names : null,
    searchTerms: Array.isArray(raw.search_terms) ? raw.search_terms.map(String) : null,
    singerType: str(raw.singer_type),
    textFileEncoding: str(raw.text_file_encoding),
    image: str(raw.image),
    portrait: str(raw.portrait),
    portraitOpacity: raw.portrait_opacity != null && Number.isFinite(+raw.portrait_opacity) ? +raw.portrait_opacity : 0.67,
    portraitHeight: Number.isFinite(+raw.portrait_height) ? +raw.portrait_height || 0 : 0,
    author: str(raw.author),
    voice: str(raw.voice),
    web: str(raw.web),
    version: str(raw.version),
    sample: str(raw.sample),
    defaultPhonemizer: str(raw.default_phonemizer),
    symbolSet: ss ? { preset: str(ss.preset) || 'unknown', head: ss.head == null ? '-' : String(ss.head), tail: ss.tail == null ? 'R' : String(ss.tail) } : null,
    subbanks,
    useFilenameAsAlias: raw.use_filename_as_alias === true,
  };
}

/* ------------------------------------------------------------------ alias style / language detection */

const ARPA = new Set('aa ae ah ao aw ax ay b ch d dh dx eh er ey f g hh ih iy jh k l m n ng ow oy p r s sh t th uh uw v w y z zh q'.split(' '));
const ARPA_VOWELS = new Set('aa ae ah ao aw ax ay eh er ey ih iy ow oy uh uw'.split(' '));
const KANA = /[\u3040-\u30ff]/;
const HANGUL = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/;
const HANZI = /[\u4e00-\u9fff]/;
const VOWEL_KANA = /^[あいうえおんアイウエオン]$/;
const JA_ROMAJI = /^(?:[kgsztdnhbpmyrwfjv]|ky|gy|sh|ch|ts|ny|hy|by|py|my|ry|dy|ty|j)?[aiueo]$|^n$/;
const PINYIN_FEATURE = /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ang|eng|ing|ong|ian|iao|uai|uan|ai|ao|ei|ou|ia|ie|iu|ua|uo|ui|un|ve|er|v)$|^[xq][a-z]+$/;
/** Every standard toneless Hanyu Pinyin syllable ('v' = ü): Mandarin banks are recognised by how many they record. */
const PINYIN_SYLLABLES = new Set(`a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng
cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan
dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fiao fo fou fu ga
gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang
hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui
kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lun luo lv lve ma mai man mang mao me mei
men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nun
nuo nv nve o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que
qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng
shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te tei teng ti tian tiao tie ting tong
tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi
yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua
zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo`.split(/\s+/).filter(Boolean));
/**
 * An alias token as a toneless pinyin spelling: phrase-start dash, tone marks / digits, the long / alternate
 * markers Chinese banks append ('ba+', 'a0', 'a+0', muffled 'a-') and ü spellings removed ('- lǘ+' -> 'lv').
 */
export function pinyinCore(token) {
  let t = String(token ?? '').normalize('NFD').replace(/u\u0308/g, 'v').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  t = t.replace(/^-\s?/, '').replace(/u:/g, 'v');
  for (let i = 0; i < 3; i++) t = t.replace(/[+\-~_']+$/, '').replace(/\d+$/, '');
  return t.replace(/^([nl])ue$/, '$1ve').replace(/^([jqxy])v/, '$1u');
}
/** Whether a token is a standard pinyin syllable (after pinyinCore). */
export const isPinyinAlias = (token) => PINYIN_SYLLABLES.has(pinyinCore(token));
// Chinese VC / VV / ending aliases: a final or vowel class ('ang', 'en0', 'h-i', 'yan') + an initial (incl. the
// palatal / labial classes of presamp tables: 'xy', 'hw'), 'R' or '-'
const ZH_VC_TARGET = /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw]|[bpmdtnljqxfk]y|[hjqxs]w|shw|R|-)$/;
const ZH_VOWEL_CLASS = /^(?:-i|h-i|i0|ir|e0|en0|vn|v|ii|iii|eh)$/;

// French m2RUg / Fraloids VCCV (OpenUtau FrenchVCCVPhonemizer): X-SAMPA-like vowels A E e 2 9 i o O u y a U 0,
// upper-case consonants R S Z J H, primed vowels (a'), cluster onsets 'pR_' + fallbacks '_Ra', breath ends 'a_hh'.
const M2V = "[aAeEiouOUy029]";
const FR_M2_FEATURE = [
  new RegExp(`^(?:- )?[RSZJH]${M2V}'?$`),
  new RegExp(`^(?:- )?${M2V}'(?: -)?$`),
  /^[bdfgkmnpstvzSZ][RlHjw]_$/,
  new RegExp(`^_[RlHjw]${M2V}$`),
  new RegExp(`^${M2V}_hh$`),
];
// French Gyroflex / Petit Mot CVVC (OpenUtau FrenchCVVCPhonemizer): '-bah', 'bah', 'ahb', 'ahb-', 'ah-'.
const GY_V = '(ah|ae|eh|ee|oe|ih|oh|oo|ou|uh|en|in|on)';
const GY_CV = new RegExp(`^-?(?:sh|[bdfgjklmnprstvzwy])?${GY_V}-?$`);
const GY_VC = new RegExp(`^${GY_V}(?:sh|[bdfgjklmnprstvz])-?$`);
const gyroVowel = (a) => (GY_CV.exec(a) || GY_VC.exec(a))?.[1] || null;
// English X-SAMPA CVVC (OpenUtau EnXSampaPhonemizer, Delta-style lists): '{' (æ), 'V' (ʌ), 'eI', 'oU', 'OI' as
// spaced tokens ('{ D', 'V a', 'oU aI') or ending an unspaced CV ('Z{', 'hV', 'loU'); Cz VCCV and German
// X-SAMPA never use them
const XS_FEATURE = /\{|(?:^|\s)(?:V|eI|oU|OI)(?=\s|-|$)|\S(?:V|eI|oU|OI)$/;
// German VCCV (Yura Gyrolith / YumeWei notation): vocalic-r VCC 'a6 C', uvular 'R;', 'Y' / 'OY' vowels, 'pf'
// Thai script; Vietnamese, Polish and Turkish letters no other supported language writes
const THAI_RE = /[\u0e01-\u0e5b]/;
// (not â ê ô ã õ: Portuguese and French write them too)
const VI_RE = /[ăơưđĂƠƯĐ]|[ạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủũứừửữựỳỷỹỵ]/;
const PL_RE = /[ąęłśźżćńĄĘŁŚŹŻĆŃ]/;
const TR_RE = /[şğıŞĞİ]/;
const CYRILLIC_RE = /[\u0400-\u04ff]/;
const DE_FEATURE = [/^[@aeEiIoOuUyY29]6 \S/, /R;/, /^(?:- ?)?(?:pf|ts|tS|dZ|ch|ng|zh|[bdfghjklmnpstvwxzS])Y$/, /(?:^|\s)OY(?:\s|$)|\SOY$/, /^(?:- ?)?pf\S/, /^\S+ \.\S/];

/** Strip common subbank affixes (pitch suffixes like "A3", "_C4", "↑") before analysis. */
function coreAlias(a) {
  let s = a.replace(/(?:_?[A-G][#b]?[1-7]|[↑↓→←])$/u, '');
  if (/[\u3040-\u30ff\uac00-\ud7af]/.test(s)) s = s.replace(/\d+$/, ''); // alternates: "a か2"
  return s.trim();
}

/**
 * Detect recording style and languages from a bank's aliases.
 * @returns {{ style: 'cv'|'vcv'|'cvvc'|'arpasing'|'vccv'|'xsampa'|'unknown', languages: string[], defaultLanguage: string }}
 */
export function analyzeAliases(aliasList) {
  const { style, languages, defaultLanguage } = aliasAnalysis(aliasList);
  return { style, languages, defaultLanguage };
}

/**
 * analyzeAliases() plus `basis`: what decided it — 'kana' | 'hangul' | 'xsampa' | 'german' | 'french-m2' |
 * 'french-gyro' | 'arpa' (unambiguous alias shapes) or 'vccv' | 'hanzi' | 'pinyin' | 'romaji' | null (weak guesses).
 */
function aliasAnalysis(aliasList) {
  const aliases = [...new Set((aliasList || []).filter((a) => typeof a === 'string' && a))].map(coreAlias).filter(Boolean);
  const n = aliases.length;
  if (!n) return { style: 'unknown', languages: [], defaultLanguage: null, basis: null };
  let kana = 0, hangul = 0, hanzi = 0, vcvKana = 0, vcRomaji = 0, arpa = 0, vccv = 0, romajiCV = 0, romajiVCV = 0, pinyin = 0, hangulVcv = 0;
  let frM2 = 0, frGyro = 0, xs = 0, de = 0, czStrict = 0;
  // Mandarin: distinct pinyin syllables Japanese romaji cannot spell ('zhong', 'xiang', 'lai'), distinct other
  // romanized tokens (Japanese 'ki' / 'tsu', Korean 'geo', English / French spellings), Chinese VC / VV aliases
  const zhOnly = new Set();
  const zhOther = new Set();
  let zhVC = 0;
  // letters only one of the newer languages writes (Thai script, Vietnamese / Polish / Turkish diacritics)
  let thai = 0, vi = 0, pl = 0, tr = 0, spacedVC = 0, cyr = 0;
  const gyroVowels = new Set();
  const arpaVowels = new Set(); // distinct ARPAbet vowels of the ARPAbet-shaped aliases
  for (const a of aliases) {
    if (!KANA.test(a) && XS_FEATURE.test(a)) xs++;
    if (DE_FEATURE.some((re) => re.test(a))) de++;
    if (FR_M2_FEATURE.some((re) => re.test(a))) frM2++;
    const gv = gyroVowel(a);
    if (gv) {
      frGyro++;
      gyroVowels.add(gv);
    }
    const hasKana = KANA.test(a);
    if (hasKana) kana++;
    if (CYRILLIC_RE.test(a)) cyr++;
    if (THAI_RE.test(a)) thai++;
    else if (VI_RE.test(a)) vi++;
    else if (PL_RE.test(a)) pl++;
    else if (TR_RE.test(a)) tr++;
    if (/^\S+ \S+$/.test(a) && !/^- /.test(a)) spacedVC++;
    if (HANGUL.test(a)) {
      hangul++;
      if (/^[a-z]+ \S/.test(a)) hangulVcv++;
    }
    if (!hasKana && HANZI.test(a)) hanzi++;
    const sp = a.split(' ');
    if (sp.length === 2) {
      const [v, c] = sp;
      if (/^[aiueonN]$/.test(v) && KANA.test(c) && !VOWEL_KANA.test(c)) vcvKana++;
      if (/^[aiueon]$/.test(v) && /^[a-z]{1,3}$/.test(c) && !/^[aiueo]$/.test(c)) vcRomaji++;
      if (/^[aiueon-]$/.test(v) && JA_ROMAJI.test(c) && /[aiueo]$/.test(c)) romajiVCV++;
    }
    const toks = sp.filter((t) => t && t !== '-' && t !== 'R' && t !== '_');
    if (toks.length && toks.every((t) => ARPA.has(t)) && toks.some((t) => ARPA_VOWELS.has(t))) {
      arpa++;
      for (const t of toks) if (ARPA_VOWELS.has(t)) arpaVowels.add(t);
    }
    if (!hasKana && (/[@&3]/.test(a) || /^-[a-zA-Z@&]/.test(a) || /^[a-zA-Z@&]+-$/.test(a) || /^_[a-z]/.test(a))) vccv++;
    // shapes only English Cz VCCV writes: '@' / '&' vowels ('b@', '@ n', '&r'), 'dh' CVs ('dhi', '-dhE'); not the
    // generic '-C' / 'C-' / '-V' shapes every romaji CVVC bank has, '3' (Italian open e) or 'th' (Korean / Thai)
    if (!hasKana && (/[@&]/.test(a) || /^-?dh\S/.test(a))) czStrict++;
    if (JA_ROMAJI.test(a.replace(/^- /, ''))) romajiCV++;
    if (!hasKana && PINYIN_FEATURE.test(a.replace(/^- /, ''))) pinyin++;
    if (!hasKana) {
      const bareTok = a.replace(/^- ?/, '');
      if (!/\s/.test(bareTok)) {
        const c = pinyinCore(bareTok);
        if (/^[a-z]+$/.test(c)) {
          if (!PINYIN_SYLLABLES.has(c)) zhOther.add(c);
          else if (!JA_ROMAJI.test(c)) zhOnly.add(c);
        }
      } else if (sp.length === 2 && ZH_VC_TARGET.test(sp[1]) && (ZH_VOWEL_CLASS.test(sp[0]) || PINYIN_SYLLABLES.has(pinyinCore(sp[0])))) zhVC++;
    }
  }
  const r = (x) => x / n;
  let style = 'unknown';
  let lang = null;
  let basis = null;
  if (kana && r(kana) >= 0.3) {
    lang = 'ja';
    basis = 'kana';
    if (vcvKana / kana > 0.2) style = 'vcv';
    else if (vcRomaji >= 10) style = 'cvvc';
    else style = 'cv';
  } else if (hangul && r(hangul) >= 0.3) {
    lang = 'ko';
    basis = 'hangul';
    style = hangulVcv / hangul > 0.35 ? 'vcv' : vcRomaji >= 10 ? 'cvvc' : 'cv';
  } else if (cyr && r(cyr) >= 0.3) {
    // Russian CVC ('- ма', 'ма', 'а м')
    lang = 'ru';
    basis = 'cyrillic';
    style = spacedVC >= 10 ? 'cvvc' : 'cv';
  } else if (zhOnly.size >= 40 && zhOnly.size >= zhOther.size) {
    // Mandarin pinyin aliases ('- zhong', 'xiang', 'ba+', 'a0'; Chinese CV, CV + VC and CVVC lists): many syllables
    // only pinyin spells, at least as many as other romanized tokens (a Japanese bank's romaji, a Korean, English
    // or French bank's spellings record a few dozen pinyin-looking syllables among hundreds of others)
    lang = 'zh';
    basis = 'pinyin';
    style = zhVC >= 10 ? 'cvvc' : 'cv';
  } else if (xs >= 15 && r(xs) >= 0.05) {
    // English X-SAMPA CVVC ('- {', '{ D', 'Z{', '@ S', 'oU aI')
    lang = 'en';
    basis = 'xsampa';
    style = 'xsampa';
  } else if (de >= 15 && r(de) >= 0.03) {
    // German VCCV ('- be', 'bI', 'ach', 'a6 C', 'R;i', '2 9')
    lang = 'de';
    basis = 'german';
    style = 'vccv';
  } else if (frM2 >= 30 && r(frM2) >= 0.05) {
    // French m2RUg / Fraloids VCCV ('- ba', 'ba', 'a t', 'pR_', '_Ra', 'a -', "a'", 'RA', 'Ze')
    lang = 'fr';
    basis = 'french-m2';
    style = 'vccv';
  } else if (frGyro >= 40 && r(frGyro) >= 0.15 && gyroVowels.size >= 8 && ['en', 'in', 'on'].some((v) => gyroVowels.has(v))) {
    // French Gyroflex / Petit Mot CVVC ('-bah', 'bah', 'ahb', 'ahb-', 'ah-')
    lang = 'fr';
    basis = 'french-gyro';
    style = 'cvvc';
  } else if (arpa >= 10 && r(arpa) >= 0.25) {
    lang = 'en';
    basis = 'arpa';
    style = 'arpasing';
  } else if (vccv >= 12 && r(vccv) >= 0.15 && czStrict >= 5 && r(czStrict) >= 0.02) {
    // English Cz VCCV: the '-C' / 'C-' shapes plus English-only ones ('@', 'dh'); Italian / Spanish CVVC lists
    // with '-ka', 'ak-' and '3' alone are not English
    lang = 'en';
    basis = 'vccv';
    style = 'vccv';
  } else if (hanzi && r(hanzi) >= 0.3) {
    lang = 'zh';
    basis = 'hanzi';
    style = 'cv';
  } else if (pinyin >= 10 && r(pinyin) >= 0.15) {
    lang = 'zh';
    basis = 'pinyin-share';
    style = vcRomaji >= 10 ? 'cvvc' : 'cv';
  } else if (thai >= 10 && r(thai) >= 0.05) {
    lang = 'th';
    basis = 'thai';
    style = spacedVC >= 10 ? 'cvvc' : 'cv';
  } else if (vi >= 10 && r(vi) >= 0.03) {
    lang = 'vi';
    basis = 'vietnamese';
    style = spacedVC >= 10 ? 'cvvc' : 'cv';
  } else if (pl >= 10 && r(pl) >= 0.03) {
    lang = 'pl';
    basis = 'polish';
    style = spacedVC >= 10 ? 'cvvc' : 'cv';
  } else if (tr >= 10 && r(tr) >= 0.03) {
    lang = 'tr';
    basis = 'turkish';
    style = spacedVC >= 10 ? 'cvvc' : 'cv';
  } else if (romajiCV + romajiVCV + vcRomaji >= Math.min(10, n)) {
    lang = 'ja';
    basis = 'romaji';
    style = romajiVCV > romajiCV * 0.5 && romajiVCV >= 10 ? 'vcv' : vcRomaji >= 10 ? 'cvvc' : 'cv';
  }
  const languages = lang ? [lang] : [];
  // a second language English only from shapes English banks write: ARPAsing with a real vowel inventory (pinyin
  // 'ao' / 'er' finals look like ARPAbet), X-SAMPA, Cz '@' / 'dh' aliases
  if (lang !== 'en' && lang !== 'fr' && lang !== 'de' && ((arpa >= 20 && arpaVowels.size >= 6) || czStrict >= 30 || xs >= 30)) languages.push('en');
  if (lang !== 'ja' && kana >= 20) languages.push('ja');
  return { style, languages, defaultLanguage: lang || languages[0] || null, basis };
}

/** OpenUtau phonemizer class → Cantora phonemizer id (src/synth/utau/phonemizers.js PHONEMIZERS ids). */
const OU_PHONEMIZERS = {
  JapaneseVCVPhonemizer: 'ja-vcv',
  JapaneseCVVCPhonemizer: 'ja-cvvc',
  JapanesePresampPhonemizer: 'ja-vcv',
  JapaneseCVPhonemizer: 'ja-cv',
  ArpasingPhonemizer: 'en-arpasing',
  ArpasingPlusPhonemizer: 'en-arpasing',
  EnglishVCCVPhonemizer: 'en-vccv',
  EnXSampaPhonemizer: 'en-xsampa',
  FrenchVCCVPhonemizer: 'fr-vccv',
  FrenchCVVCPhonemizer: 'fr-cvvc',
  GermanVCCVPhonemizer: 'de-vccv',
  GermanDiphonePhonemizer: 'de-vccv',
  SpanishSyllableBasedPhonemizer: 'es-syllable',
  SpanishVCCVPhonemizer: 'es-syllable',
  ItalianSyllableBasedPhonemizer: 'it-syllable',
  KoreanCVVCPhonemizer: 'ko-cvvc',
  KoreanCVVCPlusPhonemizer: 'ko-cvvc',
  KoreanCVCPhonemizer: 'ko-cvvc',
  KoreanCVPhonemizer: 'ko-cvvc',
  ChineseCVVCPhonemizer: 'zh-cvvc',
  ChineseCVVPhonemizer: 'zh-cvvc',
  PolishCVCPhonemizer: 'pl-cvc',
  TurkishCVVCPhonemizer: 'tr-cvvc',
  VietnameseCVVCPhonemizer: 'vi-cvvc',
  VietnameseVCVPhonemizer: 'vi-cvvc',
  VietnameseVINAPhonemizer: 'vi-cvvc',
  TagalogCVVCPhonemizer: 'tl-cvvc',
  TagalogVCVPhonemizer: 'tl-cvvc',
  FilipinoCVVCPhonemizer: 'tl-cvvc',
  FilipinoVCVPhonemizer: 'tl-cvvc',
  ThaiCVVCPhonemizer: 'th-cvvc',
  ThaiVCCVPhonemizer: 'th-cvvc',
  ENtoJAPhonemizer: 'en-ja',
  EnglishToJapanesePhonemizer: 'en-ja',
  RussianCVCPhonemizer: 'ru-cvc',
  RussianVCCVPhonemizer: 'ru-cvc',
  BrazilianPortugueseCVCPhonemizer: 'pt-cvc',
  PortugueseCVCPhonemizer: 'pt-cvc',
  CantoneseCVVCPhonemizer: 'yue-cvvc',
  CantoneseSyoPhonemizer: 'yue-cvvc',
};
/** Phonemizer ids that exist in src/synth/utau/phonemizers.js PHONEMIZERS (kept in sync by tests). */
export const UTAU_PHONEMIZER_IDS = new Set([
  'ja-cv', 'ja-vcv', 'ja-cvvc', 'en-arpasing', 'en-vccv', 'en-xsampa', 'fr-vccv', 'fr-cvvc', 'de-vccv', 'es-syllable', 'it-syllable',
  'ko-cvvc', 'zh-cvvc', 'pl-cvc', 'tr-cvvc', 'vi-cvvc', 'tl-cvvc', 'th-cvvc', 'en-ja', 'ru-cvc', 'pt-cvc', 'yue-cvvc',
  'ko-cvc', 'zh-cvv', 'es-vccv', 'de-diphone', 'th-vccv', 'generic',
]);
/** Language + style implied by a phonemizer id. */
const PHONEMIZER_TRAITS = {
  'ja-cv': ['ja', 'cv'], 'ja-vcv': ['ja', 'vcv'], 'ja-cvvc': ['ja', 'cvvc'], 'en-arpasing': ['en', 'arpasing'],
  'en-vccv': ['en', 'vccv'], 'en-xsampa': ['en', 'xsampa'], 'fr-vccv': ['fr', 'vccv'], 'fr-cvvc': ['fr', 'cvvc'], 'de-vccv': ['de', 'vccv'],
  'es-syllable': ['es', 'cvvc'], 'it-syllable': ['it', 'cvvc'], 'ko-cvvc': ['ko', 'cvvc'], 'zh-cvvc': ['zh', 'cvvc'],
  'pl-cvc': ['pl', 'cvvc'], 'tr-cvvc': ['tr', 'cvvc'], 'vi-cvvc': ['vi', 'cvvc'], 'tl-cvvc': ['tl', 'cvvc'], 'th-cvvc': ['th', 'cvvc'],
  'ru-cvc': ['ru', 'cvvc'], 'pt-cvc': ['pt', 'cvvc'], 'yue-cvvc': ['yue', 'cvvc'],
  'ko-cvc': ['ko', 'cvvc'], 'zh-cvv': ['zh', 'cvvc'], 'es-vccv': ['es', 'cvvc'], 'de-diphone': ['de', 'vccv'], 'th-vccv': ['th', 'cvvc'],
};
/** Language -> its UTAU phonemizer when the language alone decides it. */
const LANGUAGE_PHONEMIZER = {
  es: 'es-syllable', it: 'it-syllable', ko: 'ko-cvvc', zh: 'zh-cvvc', de: 'de-vccv', pl: 'pl-cvc', tr: 'tr-cvvc', vi: 'vi-cvvc', tl: 'tl-cvvc', th: 'th-cvvc',
  ru: 'ru-cvc', pt: 'pt-cvc', yue: 'yue-cvvc',
};

/** OpenUtau phonemizer class (character.yaml default_phonemizer) -> Cantora id, or null when there is none. */
export function mapOpenUtauPhonemizer(openUtauClass) {
  if (!openUtauClass) return null;
  const cls = String(openUtauClass).split('.').pop();
  return OU_PHONEMIZERS[cls] || null;
}

/** Pick a default phonemizer id for a bank (always one of UTAU_PHONEMIZER_IDS). */
export function defaultPhonemizerFor(style, lang, openUtauClass = null) {
  const ou = mapOpenUtauPhonemizer(openUtauClass);
  if (ou) return ou;
  if (style === 'arpasing') return 'en-arpasing';
  if (style === 'xsampa') return 'en-xsampa';
  if (lang === 'fr') return style === 'cvvc' ? 'fr-cvvc' : 'fr-vccv';
  if (LANGUAGE_PHONEMIZER[lang]) return LANGUAGE_PHONEMIZER[lang];
  if (style === 'vccv') return 'en-vccv';
  if (lang === 'ja') return style === 'vcv' ? 'ja-vcv' : style === 'cvvc' ? 'ja-cvvc' : 'ja-cv';
  if (lang === 'en') return 'en-arpasing';
  return 'generic';
}

/**
 * Language / style hints from character.yaml + character.txt ("Recording style: FRENCH VCCV", "KYLE (French
 * VCCV)", default_phonemizer). Returns { lang?, style? } or null.
 */
export function bankHints({ cfg = null, info = null, fallbackName = '', readme = '' } = {}) {
  const ou = mapOpenUtauPhonemizer(cfg?.defaultPhonemizer);
  if (ou && PHONEMIZER_TRAITS[ou]) return { lang: PHONEMIZER_TRAITS[ou][0], style: PHONEMIZER_TRAITS[ou][1], source: 'default_phonemizer' };
  const parts = [cfg?.name, info?.name, fallbackName, ...(info?.other || [])];
  for (const [k, v] of Object.entries(cfg?.raw || {})) if (typeof v === 'string' || typeof v === 'number') parts.push(`${k}: ${v}`);
  const t = textHints(parts.filter(Boolean).join('\n'));
  // readme.txt: only its explicit "Language: …" / "Phonemizer supported: …" lines and its opening lines
  // ("Gyrolith is a VCCV format German database"), never the whole text (readmes mention other languages)
  const r = readme ? textHints(readmeHintText(readme)) : { lang: null, style: null };
  if (t.lang || (t.style && !r.lang)) return { lang: t.lang, style: t.style || r.style, source: 'text' };
  if (!r.lang && !r.style) return t.style ? { lang: null, style: t.style, source: 'text' } : null;
  return { lang: r.lang, style: t.style || r.style, source: 'readme' };
}

/** Language / style words of a bank's own description (names, character.txt, character.yaml values, readme lines). */
function textHints(text) {
  const style = /x-?sampa/i.test(text) ? 'xsampa' : /\bvc-?cv\b/i.test(text) ? 'vccv' : /\bcvvc\b/i.test(text) ? 'cvvc' : /\barpasing\b/i.test(text) ? 'arpasing' : /\bvcv\b|連続音/i.test(text) ? 'vcv' : null;
  let lang = null;
  if (/fran[cç]ais|\bfrench\b/i.test(text) || /\bFR\b/.test(text)) lang = 'fr';
  else if (/espa[ñn]ol|spanish/i.test(text) || /\bESP?\b/.test(text)) lang = 'es';
  else if (/italian|italiano/i.test(text) || /\bITA\b/.test(text)) lang = 'it';
  else if (/korean|한국어/i.test(text) || /\bKOR?\b/.test(text)) lang = 'ko';
  else if (/cantonese|粵語|粤语|廣東話|广东话/i.test(text) || /\bZH-YUE\b|\bYUE\b/.test(text)) lang = 'yue';
  else if (/chinese|mandarin|pinyin|中文|普通话|普通話|汉语|漢語|华语|華語|國語|拼音|中国語|中國語/i.test(text) || /\bZH\b|\bCHN\b/.test(text)) lang = 'zh';
  else if (/\bgerman\b|deutsch/i.test(text)) lang = 'de';
  else if (/\bpolish\b|polski/i.test(text) || /\bPL\b/.test(text)) lang = 'pl';
  else if (/\bturkish\b|t[üu]rk[çc]e/i.test(text) || /\bTR\b/.test(text)) lang = 'tr';
  else if (/vietnamese|ti[ếe]ng vi[ệe]t/i.test(text) || /\bVIE\b/.test(text)) lang = 'vi';
  else if (/\btagalog\b|\bfilipino\b|\bpilipino\b/i.test(text) || /\bFIL\b/.test(text)) lang = 'tl';
  else if (/\bthai\b|ภาษาไทย/i.test(text)) lang = 'th';
  else if (/portugu[eê]s|portuguese/i.test(text) || /\bPT-?BR\b/.test(text)) lang = 'pt';
  else if (/\brussian\b|русск/i.test(text)) lang = 'ru';
  else if (/\benglish\b/i.test(text) || /\bENG\b/.test(text)) lang = 'en';
  return { lang, style };
}

/** The readme lines that describe the bank itself: 'Langue : Français (CVVC)', 'Phonemizer supporté : FR CVVC', the first lines. */
function readmeHintText(readme) {
  const lines = String(readme || '').split(/\r\n|\n|\r/).map((l) => l.trim()).filter(Boolean);
  const out = lines.slice(0, 3).filter((l) => !/phonemizer|recommend|recommand|instead|\bmis\)?using\b/i.test(l));
  for (const l of lines.slice(0, 80)) {
    if (/^(?:langue|language|languages|idioma|lingua|sprache|言語|語言|언어)\s*[:：]/i.test(l)) out.push(l);
    else if (/^phonemi[sz]er\s*(?:support[ée]e?s?|supported|compatible)?\s*[:：]/i.test(l)) out.push(l);
  }
  return out.join('\n');
}

/* ------------------------------------------------------------------ bank description (indexer + importer) */

/** Bank colours: the "Nocturne" track palette (core TRACK_COLORS = portraits.js PORTRAIT_PALETTE), violet first. */
export const BANK_COLORS = PORTRAIT_PALETTE;
/** The palette bank colours were picked from before the redesign (stored user banks may still carry one). */
export const LEGACY_BANK_COLORS = Object.freeze(['#ff6f91', '#ff9671', '#ffc75f', '#c2d65c', '#58d68d', '#4ecdc4', '#4ea1ff', '#845ec2', '#d65db1', '#f9a8d4']);

/** A bank's colour from its id (stable): one of the track palette's colours. */
export function bankColor(id) {
  const s = String(id ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return BANK_COLORS[(h >>> 0) % BANK_COLORS.length];
}

/**
 * Picture (SVG markup) for a bank without one: the shared monogram (portraits.js monogramFor: initials on a gradient
 * of the bank colour), the same one the voice library and the mixer draw. seed: the bank id (keeps the colour stable
 * when no colour is given).
 */
export function fallbackAvatar(name, color, seed = '') {
  return monogramFor({ name: String(name || '').trim(), seed: String(seed || name || 'voice'), color: color || '' });
}

/** Encode each path segment for use in a URL. */
export function encodePath(rel) {
  return String(rel).split('/').map(encodeURIComponent).join('/');
}

const isOtoName = (p) => basename(p).toLowerCase() === 'oto.ini';

const isUnder = (root, p) => root === '' || p === root || p.startsWith(`${root}/`);

function commonAncestor(dirs) {
  if (!dirs.length) return '';
  let segs = dirs[0] ? dirs[0].split('/') : [];
  for (const d of dirs.slice(1)) {
    const s = d ? d.split('/') : [];
    let k = 0;
    while (k < segs.length && k < s.length && segs[k] === s[k]) k++;
    segs = segs.slice(0, k);
  }
  return segs.join('/');
}

function groupOtoDirs(dirs) {
  if (!dirs.length) return [];
  const ca = commonAncestor(dirs);
  if (ca !== '' || dirs.includes('')) return [ca];
  const groups = new Map();
  for (const d of dirs) {
    const top = d.split('/')[0];
    if (!groups.has(top)) groups.set(top, []);
    groups.get(top).push(d);
  }
  return [...groups.values()].map(commonAncestor);
}

/**
 * Find voicebank root folders in a file list (paths relative to an archive / folder root).
 * 1. `install.txt` contentsdir (when given and present), 2. shallowest folders holding character.txt
 * (nested ones belong to the outer bank, like OpenUtau's default search), 3. folders holding oto.ini,
 * grouped by their shallowest common ancestor (one bank per top-level folder when they share none).
 * @returns {string[]} root folders ('' = the list's root)
 */
export function findBankRoots(files, { contentsdir = null } = {}) {
  const uniq = (a) => [...new Set(a)];
  const charDirs = uniq(files.filter((f) => basename(f).toLowerCase() === 'character.txt').map(dirname));
  const otoDirs = uniq(files.filter(isOtoName).map(dirname));
  if (contentsdir) {
    const cd = normalizeRelPath(contentsdir);
    const lc = cd.toLowerCase();
    const real = [...charDirs, ...otoDirs, ...files.map(dirname)].find((d) => d.toLowerCase() === lc);
    if (real !== undefined && (charDirs.some((d) => isUnder(real, d)) || otoDirs.some((d) => isUnder(real, d)))) {
      const inner = charDirs.filter((d) => isUnder(real, d));
      if (!inner.length || inner.includes(real)) return [real];
    }
  }
  let roots = charDirs.filter((d) => !charDirs.some((o) => o !== d && isUnder(o, d)));
  const orphan = otoDirs.filter((d) => !roots.some((r) => isUnder(r, d)));
  roots = [...roots, ...groupOtoDirs(orphan)];
  return roots.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Files below `root` (relative to it), excluding files of other roots nested inside it. */
export function filesUnderRoot(files, root, allRoots = []) {
  const nested = allRoots.filter((r) => r !== root && isUnder(root, r));
  const out = [];
  for (const f of files) {
    if (!isUnder(root, f) || f === root) continue;
    if (nested.some((r) => isUnder(r, f))) continue;
    out.push(root ? f.slice(root.length + 1) : f);
  }
  return out;
}

/** Oto files sorted like OpenUtau: root oto.ini first, then sub-folders. */
export function sortOtoFiles(list) {
  return [...list].sort((a, b) => {
    const da = a.split('/').length;
    const db = b.split('/').length;
    if ((da === 1) !== (db === 1)) return da === 1 ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** Up to this many missing WAVs are listed in utau.missingWavs (larger banks are flagged broken instead). */
const MAX_MISSING_LIST = 1500;

/**
 * Basic syllables of every supported alias style; a bank whose main colour resolves none of them (findOto) is an
 * append / helper set rather than a singer: JA kana and romaji, ARPAsing, Cz VCCV, m2RUg, Gyroflex, X-SAMPA,
 * Spanish / Italian / German CV(C), Korean, Chinese.
 */
const BASIC_PROBES = [
  'あ', '- あ', 'a あ', '* あ', 'か', '- か', 'a か', 'ア', '- ア', 'ka', '- ka', '-ka', 'a', '- a', '-a', 'a -', 'a-',
  'ba', '- ba', '-ba', 'la', '- la', 'ma', '- ma', 'aa', '- aa', 'k aa', 'aa -', 'ah', '- ah', '-ah', 'ah-', 'bah', '-bah', 'lah', '-lah',
  'A', '- A', 'bA', '- bA', '{', '- {', '@', '- @', 'h@', 'e', '- e', 'i', '- i', 'o', '- o', 'u', '- u', 'be', '- be',
  '가', '- 가', '아', 'ga', '- ga', 'wo', '- wo', 'ni', '- ni',
  // Chinese banks whose every CV is a '+' (long) take (Xia Yu Yao Outside Pinyin: 'wo+', '- ba+')
  'a+', '- a+', 'ba+', '- ba+', 'wo+', '- wo+', 'ni+', '- ni+',
];
const PROBE_TONES = [48, 55, 60, 64, 67, 72];

/** Recorded pitches (MIDI) of a bank: pitch-tagged subbank affixes, oto folder names, pitch-suffixed aliases. */
function recordedTones({ subbanks = [], otoFiles = [], aliases = [] }) {
  const out = new Set();
  const TAG = /(?:^|[^A-Za-z])([A-G](?:[#b♯♭]|s(?=\d))?\d)(?![0-9])/g;
  const scan = (s) => {
    for (const m of String(s || '').matchAll(TAG)) {
      const t = pitchTagTone(m[1]);
      if (Number.isFinite(t) && t >= 24 && t <= 107) out.add(t);
    }
  };
  for (const s of subbanks) {
    scan(s.prefix);
    scan(s.suffix);
  }
  for (const f of otoFiles) scan(basename(dirname(f)));
  // pitch-suffixed aliases ('かA3', 'a ka_C4'): a tag that ends at least a tenth of the aliases
  const counts = new Map();
  for (const a of new Set(aliases)) {
    const m = /(?:^|[^A-Za-z])([A-G](?:[#b♯♭]|s(?=\d))?\d)$/.exec(a);
    if (m) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  }
  const n = new Set(aliases).size;
  for (const [tag, c] of counts) {
    const t = pitchTagTone(tag);
    if (c >= Math.max(5, 0.1 * n) && Number.isFinite(t) && t >= 24 && t <= 107) out.add(t);
  }
  return [...out];
}

/**
 * Build a VoiceBank descriptor (shared contract) from a bank root's file list.
 * @param {object} o
 * @param {string} o.id                 'utau:<folder>' | 'user:<uuid>'
 * @param {string[]} o.files            all file paths relative to the bank root ('/' separated)
 * @param {(rel:string) => Promise<Uint8Array|null>} o.read   read a file (relative path as listed)
 * @param {'http'|'idb'} o.storage
 * @param {string|null} [o.baseUrl]     bank root URL ending with '/' (http)
 * @param {string} [o.folder]           bank folder relative to the voicebanks dir (http)
 * @param {string} [o.fallbackName]     name when character.txt has none
 * @param {string} [o.encoding]         user encoding override
 * @param {boolean} [o.includeFiles]    include `utau.files` (idb banks)
 * @param {string|number} [o.rev]       revision used for cache busting
 */
export async function describeBank(o) {
  const files = o.files.slice();
  const resolveName = makePathResolver(files);
  // oto.ini names first as written (exact, then case / Unicode-insensitive), then as the mangled names an
  // extraction with the wrong code page leaves (resolveMojibake); found files go into utau.pathMap
  const resolved = new Map();
  const resolve = (p) => {
    if (resolved.has(p)) return resolved.get(p);
    const real = resolveName(p) ?? resolveMojibake(p, resolveName);
    resolved.set(p, real);
    return real;
  };
  const readRel = async (rel) => {
    const real = rel && resolve(rel);
    if (!real) return null;
    try {
      return (await o.read(real)) || null;
    } catch {
      return null;
    }
  };
  const rootFile = (name) => files.find((f) => !f.includes('/') && f.toLowerCase() === name) || null;
  const characterTxt = rootFile('character.txt');
  const characterYaml = rootFile('character.yaml') || rootFile('character.yml');
  const readmeTxt = rootFile('readme.txt') || files.find((f) => !f.includes('/') && /^readme.*\.txt$/i.test(f)) || null;
  const prefixMapFile = rootFile('prefix.map');
  const presampFile = rootFile('presamp.ini');
  const otoFiles = sortOtoFiles(files.filter(isOtoName));

  // character.yaml (always UTF-8)
  let cfg = null;
  if (characterYaml) {
    const b = await readRel(characterYaml);
    if (b) cfg = parseCharacterYaml(new TextDecoder('utf-8').decode(b));
  }
  const yamlEnc = normalizeEncoding(cfg?.textFileEncoding);
  const override = normalizeEncoding(o.encoding);

  const charBytes = characterTxt ? await readRel(characterTxt) : null;
  const otoBytes = [];
  for (const f of otoFiles) otoBytes.push({ f, b: await readRel(f) });
  const encoding = override || yamlEnc || detectEncoding([charBytes, ...otoBytes.map((x) => x.b)].filter(Boolean));
  const explicit = !!(override || yamlEnc);

  const info = charBytes ? parseCharacterTxt(decodeText(charBytes, { encoding, explicit }).text) : parseCharacterTxt('');

  // otos
  const perSet = [];
  for (const { f, b } of otoBytes) {
    if (!b) continue;
    const list = parseOto(decodeText(b, { encoding, explicit, isOto: true }).text, { dir: dirname(f) });
    const refs = new Set(list.map((e) => e.file));
    let found = 0;
    for (const r of refs) if (resolve(r)) found++;
    perSet.push({ f, list, refs: refs.size, found });
  }
  // An oto.ini none of whose WAV files exist (left over from another version or package, e.g. a root oto.ini
  // next to the real per-pitch folders) is skipped when another oto.ini of the bank has its samples: its aliases
  // could only render silence and would hide the working ones.
  const anyHealthy = perSet.some((s) => s.found > 0);
  const absent = anyHealthy ? perSet.filter((s) => s.refs > 0 && s.found === 0) : [];
  const absentSet = new Set(absent.map((s) => s.f));
  const usedOtoFiles = otoFiles.filter((f) => !absentSet.has(f));
  const entries = [];
  for (const s of perSet) if (!absentSet.has(s.f)) entries.push(...s.list);
  const referenced = new Set();
  const pathMap = {};
  const missingList = [];
  let mangled = 0; // WAVs found under a name mangled on extraction (wrong code page)
  for (const e of entries) {
    if (referenced.has(e.file)) continue;
    referenced.add(e.file);
    const real = resolve(e.file);
    if (!real) missingList.push(e.file);
    else if (real !== e.file) {
      pathMap[e.file] = real;
      if (pathKey(real) !== pathKey(e.file)) mangled++;
    }
  }
  const missingFiles = missingList.length;
  // recording-list placeholders (all values 0, or only a cutoff in a multi-alias WAV): never sung (the resolver
  // skips them), counted so the index can say why those aliases are not used
  const placeholders = unconfiguredEntries(entries);
  let unconfiguredAliases = 0;
  if (placeholders.size) {
    const sung = new Set();
    for (const e of entries) if (!placeholders.has(e)) sung.add(e.alias);
    // (a pitch tag of a recording-list sentence file, '_A3' / '_C_A2', is no singable alias: not counted)
    unconfiguredAliases = new Set([...placeholders].map((e) => e.alias).filter((a) => !sung.has(a) && !/^_\S*$/.test(a))).size;
  }
  // WAVs in oto folders without an oto line get an automatic alias (OpenUtau AddAliasForMissingFiles).
  const otoDirs = new Set(usedOtoFiles.map(dirname));
  if (!usedOtoFiles.length) otoDirs.add('');
  // (a WAV found under a mangled name is referenced too: it must not get an automatic alias of its own)
  const referencedKeys = new Set([...referenced, ...Object.values(pathMap)].map(pathKey));
  const wavs = files.filter((f) => extname(f) === '.wav');
  const unlistedWavs = wavs.filter((f) => otoDirs.has(dirname(f)) && !referencedKeys.has(pathKey(f)));

  const aliases = entries.map((e) => e.alias);
  for (const w of unlistedWavs) aliases.push(stem(w));

  // subbanks: character.yaml, else prefix.map (+ prefix/*.map as colours)
  let subbanks = cfg?.subbanks && cfg.subbanks.length ? cfg.subbanks : null;
  if (!subbanks) {
    const maps = [];
    if (prefixMapFile) maps.push({ f: prefixMapFile, color: '' });
    for (const f of files) if (/^prefix\/[^/]+\.map$/i.test(f)) maps.push({ f, color: stem(f) });
    const list = [];
    for (const { f, color } of maps) {
      const b = await readRel(f);
      if (b) list.push(...prefixMapToSubbanks(parsePrefixMap(decodeText(b, { encoding, explicit }).text), color));
    }
    subbanks = list.length ? list : null;
  }
  // no character.yaml subbanks and no prefix.map, but every alias of a set carries a suffix (append banks:
  // TETO edge "'", shout ↑, weak 弱; Raiko 2.0's _M / _P / _S / _V colours): infer the subbanks, so the resolver
  // finds '- あ' as "- あ'" and the Singers "Edit subbanks" tab shows them
  let subbanksInferred = false;
  if (!subbanks) {
    const inferred = inferSuffixSubbanks(perSet.filter((s) => !absentSet.has(s.f)).map((s) => ({ name: dirname(s.f), aliases: s.list.map((e) => e.alias) })), new Set(aliases));
    if (inferred) {
      subbanks = inferred;
      subbanksInferred = true;
    }
  }

  // style / language: aliases without their subbank affixes ('- ba_Co' -> '- ba'), then the bank's own hints
  const affixes = (subbanks || []).filter((s) => s.prefix || s.suffix).sort((a, b) => (b.prefix || '').length + (b.suffix || '').length - (a.prefix || '').length - (a.suffix || '').length);
  const stripped = (a) => {
    for (const s of affixes) {
      const p = s.prefix || '';
      const q = s.suffix || '';
      if (a.length > p.length + q.length && a.startsWith(p) && a.endsWith(q)) return { bare: a.slice(p.length, a.length - q.length), color: s.color || '' };
    }
    return { bare: a, color: '' };
  };
  const strippedAll = affixes.length ? aliases.map(stripped) : aliases.map((a) => ({ bare: a, color: '' }));
  const bare = strippedAll.map((x) => x.bare);
  // WAVs of the main (uncoloured) voice colour: what the bank sings by default. Missing samples of an add-on colour
  // (Raiko Irone FR's 'JA & ES' set) do not make the main voice incomplete.
  const mainFiles = new Set();
  for (const e of entries) if (!affixes.length || !stripped(e.alias).color) mainFiles.add(e.file);
  const missingMain = missingList.filter((f) => mainFiles.has(f)).length;
  const { basis: _basis, ...analysis } = aliasAnalysis(bare);
  // the main (uncoloured) voice colour on its own: what the bank sings by default
  const mainBare = strippedAll.filter((x) => !x.color).map((x) => x.bare);
  const mainAnalysis = mainBare.length && mainBare.length < bare.length ? aliasAnalysis(mainBare) : { ...analysis, basis: _basis };

  let readme = '';
  if (readmeTxt) {
    const b = await readRel(readmeTxt);
    if (b) readme = parseReadme(decodeText(sampleBytes(b, 65536), { encoding, explicit }).text, 4096);
  }

  const hints = bankHints({ cfg, info, fallbackName: o.fallbackName, readme });
  // character.yaml's default_phonemizer naming another language than the main colour records (Raiko Irone FR:
  // JapanesePresampPhonemizer for its 'JA & ES' add-on colour, French CVVC aliases in the main one): the class
  // is kept (openUtauPhonemizer), the language / style come from the aliases, the yaml language second
  // (only unambiguous alias shapes count: romaji read as Japanese is how Spanish / Korean banks look)
  let contradicted = false;
  const strongBasis = ['kana', 'hangul', 'cyrillic', 'pinyin', 'xsampa', 'german', 'french-m2', 'french-gyro', 'arpa', 'thai', 'vietnamese', 'polish', 'turkish'].includes(mainAnalysis.basis);
  if (hints?.source === 'default_phonemizer' && strongBasis && mainAnalysis.defaultLanguage && mainAnalysis.style !== 'unknown' && hints.lang
    && hints.lang !== mainAnalysis.defaultLanguage && !mainAnalysis.languages.includes(hints.lang)) {
    contradicted = true;
    analysis.defaultLanguage = mainAnalysis.defaultLanguage;
    analysis.style = mainAnalysis.style;
    analysis.languages = [...new Set([mainAnalysis.defaultLanguage, hints.lang, ...mainAnalysis.languages, ...analysis.languages])];
  } else if (hints) {
    // kana aliases are unambiguous; only character.yaml's default_phonemizer outranks them
    const kanaShare = bare.length ? bare.filter((a) => KANA.test(a)).length / bare.length : 0;
    const kanaHeavy = kanaShare >= 0.3 && hints.source !== 'default_phonemizer';
    // a readme line only decides when the aliases did not (no style, or romaji read as Japanese)
    const weak = analysis.style === 'unknown' || (analysis.defaultLanguage === 'ja' && kanaShare < 0.05);
    if (hints.source === 'readme' && !weak) {
      /* the aliases are clear: keep their reading */
    } else if (hints.lang && hints.lang !== analysis.defaultLanguage && !kanaHeavy) {
      analysis.defaultLanguage = hints.lang;
      analysis.languages = [hints.lang, ...analysis.languages.filter((l) => l !== hints.lang)];
      if (hints.style) analysis.style = hints.style;
      else if (hints.lang === 'fr' && analysis.style !== 'cvvc') analysis.style = 'vccv';
    } else if (hints.style && (analysis.style === 'unknown' || hints.source === 'default_phonemizer')) {
      analysis.style = hints.style;
    }
  }

  // helper / append sets: a bank whose main colour cannot sing a single basic syllable
  const missingSet = new Set(missingList);
  const usable = entries.filter((e) => !missingSet.has(e.file) && !placeholders.has(e));
  let helper = false;
  let append = false;
  if (usable.length) {
    const probeSet = buildOtoSet(usable, { subbanks: subbanks || [] });
    const sings = BASIC_PROBES.some((p) => PROBE_TONES.some((tone) => findOto(probeSet, p, { tone })));
    if (!sings) {
      // consonant / presamp helper sets (東北きりたん子音: '_ch.wav=,210,…'): every alias field empty
      if (entries.every((e) => e.noAlias)) helper = true;
      else append = true;
    }
  }
  if (helper) {
    analysis.style = 'unknown';
    analysis.languages = [];
    analysis.defaultLanguage = null;
  }

  const fileRef = (p) => (p ? resolve(normalizeRelPath(p)) : null);
  const imageFile = fileRef(cfg?.image || info.image);
  const portraitFile = fileRef(cfg?.portrait);
  const sampleFile = fileRef(cfg?.sample || info.sample);

  const name = cfg?.name || info.name || o.fallbackName || 'Unnamed voicebank';
  const color = bankColor(o.id);
  const fileUrl = (rel) => (rel && o.baseUrl ? o.baseUrl + encodePath(rel) : null);
  // vocal range from the recorded pitches (pitch-tagged subbanks, oto folders, aliases); [48, 76] when unknown
  const recorded = recordedTones({ subbanks: subbanks || [], otoFiles: usedOtoFiles, aliases });
  const range = recorded.length
    ? [Math.max(36, Math.min(...recorded) - 5), Math.min(96, Math.max(...recorded) + 7)]
    : [48, 76];
  const styleName = { cv: 'CV', vcv: 'VCV', cvvc: 'CVVC', arpasing: 'ARPAsing', vccv: 'VCCV', xsampa: 'X-SAMPA', unknown: '' }[analysis.style] || '';
  const langName = {
    ja: 'Japanese', en: 'English', zh: 'Chinese', ko: 'Korean', fr: 'French', es: 'Spanish', it: 'Italian', pt: 'Portuguese', de: 'German',
    pl: 'Polish', tr: 'Turkish', vi: 'Vietnamese', tl: 'Filipino', th: 'Thai', ru: 'Russian', yue: 'Cantonese',
  }[analysis.defaultLanguage] || '';
  const description = [`UTAU voicebank`, [langName, styleName].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const colors = [...new Set((subbanks || []).map((s) => s.color || ''))];

  return {
    id: o.id,
    kind: 'utau',
    name,
    author: cfg?.author || info.author || '',
    voice: cfg?.voice || info.voice || '',
    web: cfg?.web || info.web || '',
    description,
    readme,
    version: String(cfg?.version || info.version || ''),
    languages: analysis.languages,
    defaultLanguage: analysis.defaultLanguage,
    // UTAU banks do not declare a gender: 'other' (contract enum) with utau.genderKnown false, so UIs can hide it
    gender: 'other',
    voiceType: '',
    range,
    tags: [
      'utau', analysis.style !== 'unknown' ? analysis.style : null, o.storage === 'idb' ? 'imported' : 'preinstalled',
      helper ? 'helper' : null, append ? 'append' : null,
    ].filter(Boolean),
    // character.yaml search_terms (OpenUtau): extra words the voice pickers match
    searchTerms: Array.isArray(cfg?.searchTerms) && cfg.searchTerms.length ? cfg.searchTerms : undefined,
    color,
    avatar: ((imageFile || portraitFile) && fileUrl(imageFile || portraitFile)) || fallbackAvatar(name, color, o.id),
    portrait: portraitFile ? fileUrl(portraitFile) : null,
    portraitOpacity: cfg?.portraitOpacity ?? 0.67,
    modes: [],
    utau: {
      storage: o.storage,
      baseUrl: o.baseUrl || null,
      folder: o.folder ?? null,
      otoFiles: usedOtoFiles,
      // oto.ini files skipped because none of their WAV files exist: [{ file, missing }]
      absentOtoFiles: absent.length ? absent.map((s) => ({ file: s.f, missing: s.refs })) : undefined,
      encoding,
      encodingExplicit: explicit,
      ...(o.includeFiles ? { files } : {}),
      prefixMapFile: prefixMapFile || undefined,
      // presamp.ini (CVVC syllable tables: vowel / consonant of every syllable, ending aliases), read by bankfs
      presampFile: presampFile || undefined,
      // pronunciation dictionaries for the phonemizers ({ 'en-arpasing': 'arpasing.yaml', 'en-xsampa': 'en-xsampa.yaml' }),
      // read by bankfs.loadOto (OpenUtau loads them from the singer folder before its own G2P)
      dictionaryFiles: bankDictionaryFiles(files),
      characterYaml: cfg?.raw && Object.keys(cfg.raw).length ? cfg.raw : undefined,
      subbanks: subbanks || undefined,
      // subbanks read from the aliases' suffixes (no character.yaml subbanks, no prefix.map)
      subbanksInferred: subbanksInferred || undefined,
      colors,
      style: analysis.style,
      // character.yaml's class unless the aliases contradict its language (then the analysis decides)
      defaultPhonemizer: defaultPhonemizerFor(analysis.style, analysis.defaultLanguage, contradicted ? null : cfg?.defaultPhonemizer),
      openUtauPhonemizer: cfg?.defaultPhonemizer || undefined,
      // an add-on / append set (only suffixed or extra aliases; use it with its main bank or as a voice colour)
      append: append || undefined,
      // a helper set (consonant / presamp samples with empty alias fields), not a singer on its own
      helper: helper || undefined,
      // where `range` comes from: recorded pitch tags, or the default guess
      rangeSource: recorded.length ? 'recorded' : 'default',
      genderKnown: false,
      symbolSet: cfg?.symbolSet || undefined,
      useFilenameAsAlias: cfg?.useFilenameAsAlias || undefined,
      imageFile: imageFile || undefined,
      portraitFile: portraitFile || undefined,
      sampleFile: sampleFile || undefined,
      characterFile: characterTxt || undefined,
      readmeFile: readmeTxt || undefined,
      otherInfo: info.other.length ? info.other.join('\n') : undefined,
      pathMap: Object.keys(pathMap).length ? pathMap : undefined,
      // how many of them were found under a name mangled by an extraction with the wrong code page
      mangledNames: mangled || undefined,
      unlistedWavs: unlistedWavs.length ? unlistedWavs : undefined,
      otoCount: entries.length,
      aliasCount: new Set(aliases).size,
      wavCount: wavs.length,
      missingFiles,
      // the missing WAVs themselves (when there are not too many): their oto entries are never chosen
      missingWavs: missingFiles && missingFiles <= MAX_MISSING_LIST ? missingList : undefined,
      // aliases whose every oto line is an unconfigured placeholder (isUnconfiguredOto / unconfiguredEntries)
      unconfiguredAliases: unconfiguredAliases || undefined,
      referencedFiles: referenced.size,
      // the same two counts for the main (uncoloured) voice colour only
      missingMain: missingFiles ? missingMain : undefined,
      referencedMain: missingFiles ? mainFiles.size : undefined,
      // most WAVs referenced by oto.ini are missing (mangled Shift-JIS folder names, partial extraction)
      broken: referenced.size > 0 && missingFiles > 0.5 * referenced.size ? true : undefined,
      rev: o.rev ?? undefined,
    },
  };
}
