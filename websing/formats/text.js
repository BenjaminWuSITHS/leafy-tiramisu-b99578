// (1.1.10) websing: copied from Cantora src/formats/text.js
// Text encoding helpers for the format converters (no DOM).
// Decoding with BOM / charset detection, and a Shift-JIS encoder built from the platform decoder.

/** Normalize input (string | ArrayBuffer | TypedArray | DataView) to a Uint8Array view (no copy when possible). */
export function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (typeof input === 'string') return new TextEncoder().encode(input);
  throw new TypeError('Expected bytes (ArrayBuffer / Uint8Array) or a string');
}

/** True when the platform TextDecoder supports the given label. */
export function hasDecoder(label) {
  try {
    new TextDecoder(label);
    return true;
  } catch {
    return false;
  }
}

/** Decode bytes strictly as UTF-8; returns null when the bytes are not valid UTF-8. */
export function tryUtf8(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Decode bytes to text.
 * opts.charset: explicit encoding label (wins unless a BOM says otherwise).
 * opts.fallbacks: labels tried (non-fatal for the last) when the bytes are not valid UTF-8. Default ['shift_jis'].
 * Returns { text, encoding }.
 */
export function decodeTextInfo(input, opts = {}) {
  if (typeof input === 'string') return { text: input.replace(/^\ufeff/, ''), encoding: 'utf-8' };
  const bytes = toBytes(input);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
  }
  if (opts.charset) {
    const label = normalizeCharset(opts.charset);
    if (hasDecoder(label)) return { text: new TextDecoder(label).decode(bytes), encoding: label };
  }
  const utf8 = tryUtf8(bytes);
  if (utf8 !== null) return { text: utf8, encoding: 'utf-8' };
  const fallbacks = opts.fallbacks || ['shift_jis'];
  for (let i = 0; i < fallbacks.length; i++) {
    const label = fallbacks[i];
    if (!hasDecoder(label)) continue;
    try {
      const fatal = i < fallbacks.length - 1;
      return { text: new TextDecoder(label, { fatal }).decode(bytes), encoding: label };
    } catch {
      /* try next */
    }
  }
  return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' };
}

export function decodeText(input, opts) {
  return decodeTextInfo(input, opts).text;
}

/** Map common charset spellings to WHATWG labels. */
export function normalizeCharset(name) {
  const n = String(name || '').trim().toLowerCase().replace(/^["']|["']$/g, '');
  if (!n) return 'utf-8';
  if (n === 'utf8' || n === 'utf-8') return 'utf-8';
  if (['shift-jis', 'shift_jis', 'sjis', 'cp932', 'windows-31j', 'ms932', 'x-sjis', 'ms_kanji'].includes(n)) return 'shift_jis';
  if (n === 'gb2312' || n === 'gbk' || n === 'cp936') return 'gbk';
  if (n === 'big5' || n === 'cp950') return 'big5';
  if (n === 'euc-kr' || n === 'cp949' || n === 'ks_c_5601-1987') return 'euc-kr';
  return n;
}

// ---- Shift-JIS encoder (reverse table built once from the platform decoder) ----

let SJIS = null;

function buildSjisTable() {
  const map = new Map();
  for (let b = 0; b < 0x80; b++) map.set(b, [b]);
  if (!hasDecoder('shift_jis')) return map;
  const dec = new TextDecoder('shift_jis');
  for (let b = 0xa1; b <= 0xdf; b++) {
    const s = dec.decode(new Uint8Array([b]));
    if (s.length === 1 && s !== '�') map.set(s.codePointAt(0), [b]);
  }
  const pair = new Uint8Array(2);
  for (let lead = 0x81; lead <= 0xfc; lead++) {
    if (lead >= 0xa0 && lead <= 0xdf) continue;
    pair[0] = lead;
    for (let trail = 0x40; trail <= 0xfc; trail++) {
      if (trail === 0x7f) continue;
      pair[1] = trail;
      const s = dec.decode(pair);
      if (s.length !== 1 || s === '�') continue;
      const cp = s.codePointAt(0);
      if (!map.has(cp)) map.set(cp, [lead, trail]);
    }
  }
  // Common Unicode variants that Windows tools map to CP932 glyphs.
  const alias = { 0x2212: 0xff0d, 0x301c: 0xff5e, 0x2016: 0x2225, 0x00a2: 0xffe0, 0x00a3: 0xffe1, 0x00ac: 0xffe2 };
  for (const [from, to] of Object.entries(alias)) {
    const k = Number(from);
    if (!map.has(k) && map.has(to)) map.set(k, map.get(to));
  }
  return map;
}

/** True if Shift-JIS encoding is available on this platform. */
export function canEncodeShiftJis() {
  return hasDecoder('shift_jis');
}

/**
 * Encode text as Shift-JIS (CP932). Unmappable characters become '?'.
 * Returns { bytes: Uint8Array, unmappable: string[] }.
 */
export function encodeShiftJisInfo(text) {
  if (!SJIS) SJIS = buildSjisTable();
  const out = [];
  const bad = new Set();
  for (const ch of String(text)) {
    const cp = ch.codePointAt(0);
    const b = SJIS.get(cp);
    if (b) out.push(...b);
    else {
      out.push(0x3f);
      bad.add(ch);
    }
  }
  return { bytes: Uint8Array.from(out), unmappable: [...bad] };
}

export function encodeShiftJis(text) {
  return encodeShiftJisInfo(text).bytes;
}

export function encodeUtf8(text) {
  return new TextEncoder().encode(String(text));
}

/** Read up to n bytes as Latin-1 (for sniffing ASCII markers in binary or unknown-encoding files). */
export function asciiHead(bytes, n = 4096) {
  const b = toBytes(bytes);
  const len = Math.min(n, b.length);
  let s = '';
  for (let i = 0; i < len; i++) s += String.fromCharCode(b[i]);
  return s;
}
