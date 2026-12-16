// (1.1.10) websing: copied from Cantora src/synth/phonemizers/raw.js
// Raw phoneme input -> unified phoneme symbols (src/synth/phonemes.js).
//
// Used for lyrics typed as phonemes: ".hh ax l ow" (Synthesizer V) or "[hh ah l ow]" (OpenUtau), and by
// other phonemizers that need to convert ARPAbet / X-SAMPA / IPA to the unified inventory.
//
// Accepted notations, tried in this order for every space- or comma-separated token:
//   1. unified symbols exactly as defined in phonemes.js ("a", "ch", "ts_h", "N", "sil", "br", "cl" …)
//   2. ARPAbet (CMUdict / Synthesizer V English), upper or lower case, stress digits stripped
//      ("HH AH0 L OW1", "hh ah l ow"); AH0 becomes the schwa "ax", AH1/AH2 the strut vowel "ah".
//      A string written entirely in upper-case ARPAbet ("HH AH0 L OW1") is read as ARPAbet first, so
//      "F" and "N" mean f / n there instead of the unified ɸ / moraic n.
//   3. X-SAMPA ("h @ l oU", "tS", "dZ", "ts\\", "s`" …)
//   4. IPA characters ("h ə l oʊ", "ʃ", "ɹ" …); stress / length marks and diacritics are ignored.
//   5. A token that matches none of the above is segmented greedily (longest match first) using the
//      tables above, so unspaced IPA like "həˈloʊ" or romaji-like "kaze" also works.
// Characters that cannot be mapped are reported in `unknown` and skipped.

import { isPhoneme } from '../phonemes.js';

export const meta = { id: 'raw', name: 'Phonemes', native: 'Phonemes' };

const one = (...syms) => syms;

/** ARPAbet (lower-case, without stress digits) -> unified symbols. 'ah0' is the special schwa key. */
export const ARPABET = {
  aa: one('aa'), ae: one('ae'), ah: one('ah'), ah0: one('ax'), ax: one('ax'), axr: one('er'), axh: one('ax'),
  ao: one('ao'), aw: one('aw'), ay: one('ay'), eh: one('eh'), er: one('er'), ey: one('ey'),
  ih: one('ih'), ix: one('ih'), iy: one('i'), ow: one('ow'), oy: one('oy'), uh: one('uh'), uw: one('u'), ux: one('u'),
  b: one('b'), ch: one('ch'), d: one('d'), dh: one('dh'), dx: one('dx'), f: one('f'), g: one('g'),
  hh: one('h'), h: one('h'), hv: one('h'), jh: one('jh'), k: one('k'), l: one('l'), m: one('m'), n: one('n'),
  ng: one('ng'), nx: one('n'), p: one('p'), q: one('q'), r: one('r'), s: one('s'), sh: one('sh'), t: one('t'),
  th: one('th'), v: one('v'), w: one('w'), wh: one('w'), y: one('y'), z: one('z'), zh: one('zh'),
  el: one('ax', 'l'), em: one('ax', 'm'), en: one('ax', 'n'), eng: one('ax', 'ng'),
  // Synthesizer V English additions / specials
  dr: one('d', 'r'), tr: one('t', 'r'), pau: one('sil'), sil: one('sil'), sp: one('sil'), br: one('br'),
  ap: one('br'), cl: one('cl'), vf: one('q'),
};

/** X-SAMPA -> unified symbols (case-sensitive). */
export const XSAMPA = {
  a: one('a'), A: one('aa'), '{': one('ae'), V: one('ah'), O: one('ao'), o: one('o'), e: one('e'), E: one('eh'),
  i: one('i'), I: one('ih'), u: one('u'), U: one('uh'), M: one('ux'), '@': one('ax'), '@`': one('er'),
  '3': one('er'), '3`': one('er'), '2': one('oe'), '9': one('oe'), '1': one('ix'), 'i\\': one('ix'), 'i`': one('ix'),
  '7': one('ex'), Q: one('aa'), '6': one('ax'), '8': one('ax'), Y: one('ue'), y: one('ue'), '}': one('u'),
  aI: one('ay'), aU: one('aw'), eI: one('ey'), oU: one('ow'), '@U': one('ow'), OI: one('oy'),
  p: one('p'), b: one('b'), t: one('t'), d: one('d'), k: one('k'), g: one('g'), '?': one('q'),
  p_h: one('p_h'), t_h: one('t_h'), k_h: one('k_h'),
  tS: one('ch'), dZ: one('jh'), ts: one('ts'), ts_h: one('ts_h'), dz: one('dz'),
  'ts\\': one('cy'), 'ts\\_h': one('cy_h'), 'dz\\': one('jy'), 'ts`': one('tr'), 'ts`_h': one('tr_h'),
  'tS_h': one('ch'), 't`s`': one('tr'), 't`s`_h': one('tr_h'),
  f: one('f'), v: one('v'), T: one('th'), D: one('dh'), s: one('s'), z: one('z'), S: one('sh'), Z: one('zh'),
  's\\': one('sy'), 'z\\': one('zy'), 's`': one('sr'), 'z`': one('zr'), C: one('hy'), x: one('x'),
  'p\\': one('F'), h: one('h'), 'h\\': one('h'), X: one('x'), R: one('x'), G: one('g'), B: one('v'), P: one('v'),
  m: one('m'), n: one('n'), N: one('ng'), J: one('ny'), 'N\\': one('N'), 'n`': one('n'),
  l: one('l'), '5': one('l'), 'l`': one('l'), L: one('l', 'y'), 'r\\': one('r'), 'r\\`': one('zr'), r: one('rr'),
  '4': one('dx'), w: one('w'), W: one('w'), j: one('y'), 'j\\': one('y'), H: one('y'),
};

/** IPA -> unified symbols. */
export const IPA = {
  a: one('a'), 'ɑ': one('aa'), 'æ': one('ae'), 'ʌ': one('ah'), 'ɔ': one('ao'), o: one('o'), e: one('e'),
  'ɛ': one('eh'), i: one('i'), 'ɪ': one('ih'), u: one('u'), 'ʊ': one('uh'), 'ɯ': one('ux'), 'ə': one('ax'),
  'ɚ': one('er'), 'ɝ': one('er'), 'ɜ': one('er'), 'ə˞': one('er'), 'ɜ˞': one('er'), y: one('ue'), 'ʏ': one('ue'),
  'ø': one('oe'), 'œ': one('oe'), 'ɨ': one('ix'), 'ʉ': one('u'), 'ɤ': one('ex'), 'ɒ': one('aa'), 'ɐ': one('ax'),
  'ɘ': one('ax'), 'ɵ': one('ax'), 'ɞ': one('ax'), 'ɶ': one('a'),
  'aɪ': one('ay'), 'aʊ': one('aw'), 'eɪ': one('ey'), 'oʊ': one('ow'), 'əʊ': one('ow'), 'ɔɪ': one('oy'),
  'ɑɪ': one('ay'), 'ɑʊ': one('aw'),
  p: one('p'), b: one('b'), t: one('t'), d: one('d'), k: one('k'), g: one('g'), 'ɡ': one('g'), 'ʔ': one('q'),
  c: one('k'), 'ɟ': one('g'), 'q': one('k'), 'ɢ': one('g'), 'ʈ': one('t'), 'ɖ': one('d'),
  'pʰ': one('p_h'), 'tʰ': one('t_h'), 'kʰ': one('k_h'),
  'tʃ': one('ch'), 'ʧ': one('ch'), 'dʒ': one('jh'), 'ʤ': one('jh'), ts: one('ts'), 'ʦ': one('ts'),
  'tsʰ': one('ts_h'), 'ʦʰ': one('ts_h'), dz: one('dz'), 'ʣ': one('dz'),
  'tɕ': one('cy'), 'ʨ': one('cy'), 'tɕʰ': one('cy_h'), 'ʨʰ': one('cy_h'), 'dʑ': one('jy'), 'ʥ': one('jy'),
  'ʈʂ': one('tr'), 'ʈʂʰ': one('tr_h'), 'tʂ': one('tr'), 'tʂʰ': one('tr_h'), 'tʃʰ': one('ch'),
  f: one('f'), v: one('v'), 'θ': one('th'), 'ð': one('dh'), s: one('s'), z: one('z'), 'ʃ': one('sh'),
  'ʒ': one('zh'), 'ɕ': one('sy'), 'ʑ': one('zy'), 'ʂ': one('sr'), 'ʐ': one('zr'), 'ç': one('hy'), x: one('x'),
  'ɸ': one('F'), h: one('h'), 'ɦ': one('h'), 'χ': one('x'), 'ʁ': one('x'), 'ʀ': one('x'), 'ħ': one('h'),
  'β': one('v'), 'ɣ': one('g'), 'ʝ': one('y'), 'ʋ': one('v'),
  m: one('m'), 'ɱ': one('m'), n: one('n'), 'ŋ': one('ng'), 'ɲ': one('ny'), 'ɴ': one('N'), 'ɳ': one('n'),
  l: one('l'), 'ɫ': one('l'), 'ɭ': one('l'), 'ʎ': one('l', 'y'), 'ɹ': one('r'), 'ɻ': one('r'), r: one('rr'),
  'ɾ': one('dx'), 'ɽ': one('dx'), w: one('w'), 'ʍ': one('w'), 'ɰ': one('w'), j: one('y'), 'ɥ': one('y'),
};

// Marks that carry no segmental information for us: stress, length, syllable breaks, tie bars, modifiers.
const cp = (...codes) => String.fromCodePoint(...codes);
// combining diacritics U+0300-036F, stress/length marks, modifier letters (palatalized, labialized, …), tie bars
const MARKS = cp(0x300) + '-' + cp(0x36f) + cp(0x2c8, 0x2cc, 0x2d0, 0x2d1, 0x2b2, 0x2b7, 0x2c0, 0x2e0, 0x2e4, 0x2bc, 0x361, 0x35c, 0x203f);
const STRIP_RE = new RegExp('[' + MARKS + "'\"%:=~_0]", 'g');
const SEGMENT_STRIP_RE = new RegExp('[' + cp(0x300) + '-' + cp(0x36f) + cp(0x2c8, 0x2cc, 0x2d0, 0x2d1, 0x2b2, 0x2b7, 0x361, 0x35c) + '.]', 'g');
const IGNORABLE_RE = new RegExp('[\\s\'"' + cp(0x2c8, 0x2cc, 0x2d0, 0x2b0, 0x2de) + '.:%=~_-]');
const IPA_SIGNAL_RE = /[^\x00-\x7f]/; // any non-ASCII character => treat token as IPA when segmenting

function maxKeyLen(table) {
  let m = 1;
  for (const k of Object.keys(table)) if (k.length > m) m = k.length;
  return m;
}
const XSAMPA_MAX = maxKeyLen(XSAMPA);
const IPA_MAX = maxKeyLen(IPA);

const arpaKey = (tok) => {
  const low = tok.toLowerCase();
  if (low === 'ah0') return 'ah0';
  const stripped = low.replace(/[0-9]$/, '');
  return Object.prototype.hasOwnProperty.call(ARPABET, stripped) ? stripped : null;
};

/**
 * Map one token to unified symbols, or null if it is not a known symbol in any notation.
 * @param {string} tok
 * @param {{ arpabetFirst?: boolean }} [opts]
 * @returns {string[]|null}
 */
export function toUnified(tok, opts = {}) {
  if (!tok) return null;
  if (opts.arpabetFirst) {
    const k = arpaKey(tok);
    if (k) return ARPABET[k].slice();
  }
  if (isPhoneme(tok)) return [tok];
  // outside an all-upper-case ARPAbet string, a token with capitals or X-SAMPA marks ("T", "D", "S", "oU", "{")
  // is read as X-SAMPA first (T = θ, not t)
  const xs = Object.prototype.hasOwnProperty.call(XSAMPA, tok);
  if (xs && !opts.arpabetFirst && /[A-Z@{}\\`?0-9]/.test(tok)) return XSAMPA[tok].slice();
  const k = arpaKey(tok);
  if (k) return ARPABET[k].slice();
  if (xs) return XSAMPA[tok].slice();
  const n = tok.normalize('NFC');
  if (Object.prototype.hasOwnProperty.call(IPA, n)) return IPA[n].slice();
  // NFD + strip diacritics / stress / length marks, then retry the tables
  const bare = n.normalize('NFD').replace(STRIP_RE, '').normalize('NFC');
  if (bare && bare !== tok) {
    if (isPhoneme(bare)) return [bare];
    if (Object.prototype.hasOwnProperty.call(XSAMPA, bare)) return XSAMPA[bare].slice();
    if (Object.prototype.hasOwnProperty.call(IPA, bare)) return IPA[bare].slice();
  }
  return null;
}

/** Greedy longest-match segmentation of an unspaced token. Returns { phonemes, unknown }. */
function segment(tok) {
  const out = [];
  const unknown = [];
  const ipa = IPA_SIGNAL_RE.test(tok);
  // keep rhotic hook and aspiration for multi-char IPA keys, strip the rest
  const s = ipa
    ? tok.normalize('NFD').replace(SEGMENT_STRIP_RE, '').normalize('NFC')
    : tok;
  const max = Math.max(XSAMPA_MAX, IPA_MAX, 5);
  let i = 0;
  while (i < s.length) {
    let hit = null;
    let len = 0;
    for (let L = Math.min(max, s.length - i); L >= 1; L--) {
      const sub = s.slice(i, i + L);
      let m = null;
      if (ipa) {
        if (Object.prototype.hasOwnProperty.call(IPA, sub)) m = IPA[sub];
      } else {
        if (isPhoneme(sub)) m = [sub];
        else if (Object.prototype.hasOwnProperty.call(XSAMPA, sub)) m = XSAMPA[sub];
      }
      if (m) { hit = m; len = L; break; }
    }
    if (hit) { out.push(...hit); i += len; continue; }
    const ch = s[i];
    if (!IGNORABLE_RE.test(ch)) unknown.push(ch);
    i++;
  }
  return { phonemes: out, unknown };
}

/**
 * Parse a raw phoneme string. Separators: whitespace and commas. Accepts the optional wrappers
 * "[...]", "/.../" and a leading "." so callers may pass the lyric as typed.
 * @param {string} text
 * @returns {{ phonemes: string[], unknown: string[] }}
 */
export function parseRaw(text) {
  let s = String(text ?? '').trim();
  if (s.startsWith('.')) s = s.slice(1);
  const br = /^\[(.*)\]$/s.exec(s);
  if (br) s = br[1];
  if (/^\/.*\/$/s.test(s) && s.length > 1) s = s.slice(1, -1);
  const tokens = s.split(/[\s,]+/).filter(Boolean);
  const arpabetFirst = tokens.length > 0
    && tokens.every((t) => /^[A-Z]+[0-2]?$/.test(t))
    && tokens.some((t) => /[0-2]$/.test(t) || (t.length >= 2 && arpaKey(t)));
  const phonemes = [];
  const unknown = [];
  for (const tok of tokens) {
    if (tok === '-' || tok === '|' || tok === '.') continue;
    const m = toUnified(tok, { arpabetFirst });
    if (m) { phonemes.push(...m); continue; }
    const seg = segment(tok);
    phonemes.push(...seg.phonemes);
    if (seg.unknown.length) unknown.push(...seg.unknown);
  }
  return { phonemes, unknown };
}

/** Convert an ARPAbet phone list (any case, stress digits allowed) to unified symbols. */
export function arpabetToUnified(list) {
  const out = [];
  for (const p of list) {
    const k = arpaKey(p);
    if (k) out.push(...ARPABET[k]);
  }
  return out;
}

// ---- language-module interface (so 'raw' can be used like any phonemizer) ----

/** @returns {{ phonemes: string[], unknown?: string[] }} */
export function phonemize(lyric) {
  const r = parseRaw(lyric);
  return r.unknown.length ? r : { phonemes: r.phonemes };
}

/** Raw text is already one phoneme string per note when separated by "|" or new lines. */
export function splitLyrics(text) {
  return String(text ?? '').split(/[|\n]+/).map((s) => s.trim()).filter(Boolean);
}

export function score() {
  return 0;
}

