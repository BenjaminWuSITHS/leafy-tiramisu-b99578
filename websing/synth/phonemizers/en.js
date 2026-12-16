// (1.1.10) websing: copied from Cantora src/synth/phonemizers/en.js
// English phonemizer (General American).
//
// Pipeline for every word of a lyric:
//   1. pronunciation dictionary (en-dict.js, CMUdict-style ARPAbet, lazily parsed)
//   2. morphology on dictionary stems: plurals / 3rd person (-s, -es, -ies, -ves), past tense (-ed, -ied,
//      doubled consonants), -ing (incl. dropped silent e, "dying"), -er/-est, -ly, -ness, -ful, -less, -ment,
//      -able, -y, -ish …, possessives and contractions ('s 'll 're 've 'd n't, singin'), common prefixes
//      (un-, re-, dis-, mis-, pre-, non- …) and two-word compounds ("heartbeat", "moonlight")
//   3. letter-to-sound rules (NRL-style context rules: digraphs, magic e, -tion, -ight, -ough …)
// Numbers are spelled out ("21" -> twenty one, "1999" -> nineteen ninety nine, "2nd" -> second), "&" -> and,
// short all-caps words that are not in the dictionary are spelled letter by letter ("DJ", "TV").
// ARPAbet is mapped to unified symbols (AH0 -> ax, AH1/2 -> ah, IY -> i, UW -> u, HH -> h …) and words are
// split into syllables at vowels using maximal onset with legal English onsets.
//
// Context: "the" is sung "dh i" before a vowel sound (ctx.next or the next word in the same lyric).
// Synthesizer V 2.3 syllable-break hyphens ("beau-", "-ti-", "-ful") are rebuilt into the whole word when
// the neighbouring lyrics (ctx.prev / ctx.next) complete it, and this note gets its own syllable.
//
// splitLyrics: whitespace separated words; a word written with hyphens between syllables ("beau-ti-ful")
// becomes the whole word followed by one melisma note per extra syllable: ['beautiful', '-', '-'] — the
// render engine then sings one syllable per note (Synthesizer V behaviour). Pass { extension: '+' } as the
// second argument to get OpenUtau-style '+' notes instead. Hyphenated repeats of known words ("oh-oh",
// "la-la-la") are not one word, so they become one note per word.

import { DICT_TEXT } from './en-dict.js';
import { ARPABET } from './raw.js';
import { isVowel } from '../phonemes.js';

export const meta = { id: 'en', name: 'English', native: 'English' };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const chr = (...codes) => String.fromCharCode(...codes);

// ---------------------------------------------------------------- text normalization

const APOS_RE = new RegExp('[' + chr(0x2018, 0x2019, 0x201b, 0x02bc, 0x00b4, 0x60, 0x2032, 0xff07) + ']', 'g');
const DQUOTE_RE = new RegExp('[' + chr(0x201c, 0x201d, 0x201e, 0x00ab, 0x00bb, 0xff02) + ']', 'g');
const HYPHEN_RE = new RegExp('[' + chr(0x2010, 0x2011, 0x2012, 0x2013, 0x2212, 0xff0d) + ']', 'g');
const DASH_RE = new RegExp('[' + chr(0x2014, 0x2015, 0x2026) + ']', 'g'); // em dash, bar, ellipsis
const MARK_RE = new RegExp('[' + chr(0x300) + '-' + chr(0x36f) + ']', 'g');
const LATIN_EXT_RE = new RegExp('[' + chr(0xc0) + '-' + chr(0x24f) + ']');

/** NFC, typographic apostrophes/quotes/dashes to ASCII, trims. */
function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(APOS_RE, "'")
    .replace(DQUOTE_RE, '"')
    .replace(HYPHEN_RE, '-')
    .replace(DASH_RE, ' ')
    .trim();
}

/** Strip accents from Latin letters (café -> cafe, naïve -> naive). */
const stripAccents = (s) => s.normalize('NFD').replace(MARK_RE, '').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ß/g, 'ss');

// ---------------------------------------------------------------- dictionary

let DICT = null;

function dict() {
  if (DICT) return DICT;
  const m = new Map();
  const text = typeof DICT_TEXT === 'string' ? DICT_TEXT : '';
  for (const raw of text.split(/[,\n]/)) {
    const e = raw.trim();
    if (!e || e[0] === '#') continue;
    const sp = e.search(/\s/);
    if (sp < 1) continue;
    const w = e.slice(0, sp).toLowerCase();
    if (m.has(w)) continue;
    const ph = e.slice(sp + 1).trim().toLowerCase().split(/\s+/);
    m.set(w, ph);
  }
  DICT = m;
  return m;
}

/** Number of dictionary entries (parses the dictionary on first call). */
export function dictionarySize() {
  return dict().size;
}

// ---------------------------------------------------------------- ARPAbet helpers (internal lower-case notation)

const A_VOWELS = new Set(['aa', 'ae', 'ah', 'ax', 'ao', 'aw', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw', 'axr', 'ix', 'ux']);
const A_VOICELESS = new Set(['p', 't', 'k', 'f', 'th', 's', 'sh', 'ch', 'hh']);
const A_SIBILANT = new Set(['s', 'z', 'sh', 'zh', 'ch', 'jh']);
const base = (p) => (p === 'ah0' ? 'ax' : p.replace(/[0-9]$/, ''));
const isAV = (p) => !!p && A_VOWELS.has(base(p));
const last = (a) => (a.length ? base(a[a.length - 1]) : '');

function arpaToUnified(list) {
  const out = [];
  const map = []; // arpa index -> unified index (for morpheme boundaries)
  for (const p0 of list) {
    map.push(out.length);
    const p = String(p0).toLowerCase();
    const k = p === 'ah0' ? 'ah0' : p.replace(/[0-9]$/, '');
    const m = own(ARPABET, k) ? ARPABET[k] : null;
    if (m) out.push(...m);
  }
  if (list.mb && list.mb.length) out.mb = list.mb.map((i) => (i < map.length ? map[i] : out.length));
  return out;
}

/**
 * Concatenate two pronunciations and remember the morpheme boundary between them (hope|less|ness,
 * heart|beat) so syllabification does not move consonants across it. Optionally merges a doubled
 * consonant at the junction (book|keeper -> one k).
 */
function joinMorph(a, b, mergeDouble = true) {
  let bb = b;
  if (mergeDouble && a.length && b.length && base(a[a.length - 1]) === base(b[0]) && !isAV(b[0])) bb = b.slice(1);
  const out = [...a, ...bb];
  const shift = a.length - (b.length - bb.length);
  const mb = [...(a.mb || []), a.length];
  for (const i of b.mb || []) if (i + shift > a.length) mb.push(i + shift);
  out.mb = mb.filter((i) => i > 0 && i < out.length);
  return out;
}

function addS(ph) {
  const l = last(ph);
  if (A_SIBILANT.has(l)) return [...ph, 'ih', 'z'];
  if (A_VOICELESS.has(l)) return [...ph, 's'];
  return [...ph, 'z'];
}

function addEd(ph) {
  const l = last(ph);
  if (l === 't' || l === 'd') return [...ph, 'ih', 'd'];
  if (A_VOICELESS.has(l)) return [...ph, 't'];
  return [...ph, 'd'];
}

// ---------------------------------------------------------------- numbers

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
const NUMBER_WORDS = new Set([...ONES, ...TENS.filter(Boolean), 'hundred', 'thousand', 'million', 'billion', 'trillion']);

/** Cardinal number words for a non-negative integer (American style, no "and"). */
export function numberToWords(n) {
  n = Math.floor(Math.abs(Number(n)));
  if (!Number.isFinite(n)) return '';
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numberToWords(n % 100) : '');
  for (const [v, name] of SCALES) {
    if (n >= v) {
      const hi = Math.floor(n / v);
      const lo = n - hi * v;
      return numberToWords(hi) + ' ' + name + (lo ? ' ' + numberToWords(lo) : '');
    }
  }
  return String(n);
}

function yearToWords(n) {
  const hi = Math.floor(n / 100);
  const lo = n % 100;
  if (lo === 0) return numberToWords(hi) + ' hundred';
  if (lo < 10) return numberToWords(hi) + ' oh ' + ONES[lo];
  return numberToWords(hi) + ' ' + numberToWords(lo);
}

function ordinalWords(words) {
  const parts = words.split(' ');
  const w = parts.pop();
  const irregular = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
  let o;
  if (own(irregular, w)) o = irregular[w];
  else if (w.endsWith('y')) o = w.slice(0, -1) + 'ieth';
  else o = w + 'th';
  return [...parts, o].join(' ');
}

function pluralWords(words) {
  const parts = words.split(' ');
  const w = parts.pop();
  const o = w.endsWith('y') ? w.slice(0, -1) + 'ies' : w.endsWith('x') || w.endsWith('s') ? w + 'es' : w + 's';
  return [...parts, o].join(' ');
}

/** Replace digits and a few symbols inside a lyric with words. */
function expandNumbers(s) {
  if (!/[0-9&@%$+]/.test(s)) return s;
  s = s.replace(/(\d)\s*%/g, '$1 percent ').replace(/&/g, ' and ').replace(/@/g, ' at ').replace(/(\w)\+(\w)/g, '$1 plus $2');
  return s.replace(/(\$)?'?(\d[\d,]*)(?:\.(\d+))?(st|nd|rd|th|'s|s)?/gi, (m, dollar, intPart, frac, suf) => {
    let digits = intPart;
    if (/^\d{1,3}(,\d{3})+$/.test(intPart)) digits = intPart.replace(/,/g, '');
    else if (intPart.includes(',')) digits = intPart.split(',')[0];
    const n = Number(digits);
    if (!Number.isFinite(n)) return ' ';
    let words;
    const plainYear = !frac && !dollar && digits.length === 4 && !intPart.includes(',')
      && ((n >= 1100 && n <= 1999) || (n >= 2010 && n <= 2099));
    if (plainYear) words = yearToWords(n);
    else if (digits.length > 15) words = digits.split('').map((d) => ONES[Number(d)]).join(' ');
    else words = numberToWords(n);
    if (frac) words += ' point ' + frac.split('').map((d) => ONES[Number(d)]).join(' ');
    const sx = (suf || '').toLowerCase();
    if (sx === 'st' || sx === 'nd' || sx === 'rd' || sx === 'th') words = ordinalWords(words);
    else if (sx === 's' || sx === "'s") words = pluralWords(words);
    if (dollar) words += n === 1 && !frac ? ' dollar' : ' dollars';
    return ' ' + words + ' ';
  });
}

// ---------------------------------------------------------------- letters (spelling acronyms)

const LETTERS = {
  a: 'ey', b: 'b iy', c: 's iy', d: 'd iy', e: 'iy', f: 'eh f', g: 'jh iy', h: 'ey ch', i: 'ay', j: 'jh ey',
  k: 'k ey', l: 'eh l', m: 'eh m', n: 'eh n', o: 'ow', p: 'p iy', q: 'k y uw', r: 'aa r', s: 'eh s', t: 't iy',
  u: 'y uw', v: 'v iy', w: 'd ah b ax l y uw', x: 'eh k s', y: 'w ay', z: 'z iy',
};
const spell = (w) => w.split('').filter((c) => own(LETTERS, c)).flatMap((c) => LETTERS[c].split(' '));

// ---------------------------------------------------------------- morphology

const DERIVE_CACHE = new Map();
const CACHE_LIMIT = 20000;

function cacheSet(map, k, v) {
  if (map.size >= CACHE_LIMIT) map.clear();
  map.set(k, v);
}

/** dictionary or derived pronunciation (ARPAbet array) for a lower-case word, or null. */
function lookupCore(w, depth, mode = 'full') {
  const hit = dict().get(w);
  if (hit) return annotate(w, hit);
  return derive(w, depth, mode);
}

const ANNOT_CACHE = new Map();
const BOUNDARY_SUFFIXES = new Set(['ness', 'less', 'ful', 'fully', 'ment', 'ments', 'ly', 'ship', 'hood', 'ward', 'wards',
  'like', 'dom', 'some', 'wise', 'self', 'selves', 'man', 'men']);

/**
 * Dictionary entries carry no morpheme boundaries; recover one for words that are a dictionary word plus a
 * consonant-initial suffix or a second dictionary word (hopeless = hope|less, heartbeat = heart|beat) so that
 * syllabification keeps "hope" + "less" instead of "ho" + "pless".
 */
function annotate(w, pron) {
  if (w.length < 5 || pron.length < 3) return pron;
  const cached = ANNOT_CACHE.get(w);
  if (cached) return cached;
  const d = dict();
  let res = pron;
  for (let i = w.length - 2; i >= 2; i--) {
    const a = w.slice(0, i);
    const b = w.slice(i);
    const pa = d.get(a);
    if (!pa || pa.length >= pron.length) continue;
    let prefix = true;
    for (let k = 0; k < pa.length; k++) if (base(pa[k]) !== base(pron[k])) { prefix = false; break; }
    if (!prefix || isAV(pron[pa.length])) continue;
    if (!BOUNDARY_SUFFIXES.has(b) && !(b.length >= 3 && d.has(b))) continue;
    res = pron.slice();
    res.mb = [pa.length];
    break;
  }
  cacheSet(ANNOT_CACHE, w, res);
  return res;
}

const isCVC = (st) => /(^|[^aeiou])[aeiouy][^aeiouwxy]$/.test(st);
const doubled = (st) => st.length > 2 && st[st.length - 1] === st[st.length - 2] && !/[aeiouls]/.test(st[st.length - 1]);

function stemCandidates(st, vowelSuffix) {
  const c = [];
  if (vowelSuffix) {
    if (isCVC(st)) c.push(st + 'e', st);
    else c.push(st, st + 'e');
    if (doubled(st)) c.push(st.slice(0, -1));
  } else {
    c.push(st);
  }
  if (st.endsWith('i')) c.push(st.slice(0, -1) + 'y');
  return c.filter((x) => x.length >= 2);
}

const SUFFIXES = [
  // [suffix, ARPAbet, starts with vowel]
  ['ness', ['n', 'ax', 's'], false], ['less', ['l', 'ax', 's'], false], ['fully', ['f', 'ax', 'l', 'iy'], false],
  ['ful', ['f', 'ax', 'l'], false], ['ment', ['m', 'ax', 'n', 't'], false], ['ments', ['m', 'ax', 'n', 't', 's'], false],
  ['ship', ['sh', 'ih', 'p'], false], ['hood', ['hh', 'uh', 'd'], false], ['wards', ['w', 'er', 'd', 'z'], false],
  ['ward', ['w', 'er', 'd'], false], ['like', ['l', 'ay', 'k'], false], ['dom', ['d', 'ax', 'm'], false],
  ['some', ['s', 'ax', 'm'], false], ['wise', ['w', 'ay', 'z'], false],
  ['able', ['ax', 'b', 'ax', 'l'], true], ['ably', ['ax', 'b', 'l', 'iy'], true], ['ish', ['ih', 'sh'], true],
  ['ism', ['ih', 'z', 'ax', 'm'], true], ['ist', ['ih', 's', 't'], true], ['ists', ['ih', 's', 't', 's'], true],
];

const PREFIXES = [
  ['un', ['ah', 'n']], ['re', ['r', 'iy']], ['dis', ['d', 'ih', 's']], ['mis', ['m', 'ih', 's']], ['pre', ['p', 'r', 'iy']],
  ['non', ['n', 'aa', 'n']], ['anti', ['ae', 'n', 't', 'iy']], ['inter', ['ih', 'n', 't', 'er']], ['sub', ['s', 'ah', 'b']],
  ['super', ['s', 'uw', 'p', 'er']], ['multi', ['m', 'ah', 'l', 't', 'iy']], ['semi', ['s', 'eh', 'm', 'iy']],
  ['counter', ['k', 'aw', 'n', 't', 'er']], ['ultra', ['ah', 'l', 't', 'r', 'ax']], ['de', ['d', 'iy']],
  ['in', ['ih', 'n']], ['im', ['ih', 'm']], ['en', ['eh', 'n']], ['be', ['b', 'ih']],
  ['fore', ['f', 'ao', 'r']], ['mid', ['m', 'ih', 'd']], ['self', ['s', 'eh', 'l', 'f']],
];

const SHORT_COMPOUND_LEFT = new Set(['up', 'in', 'on', 'no', 'by', 'be', 'to', 'so', 'we', 'me', 'my', 'he', 'go']);
// left parts that are really Latin prefixes (con-temporary, pro-ject): never split a compound there
const COMPOUND_LEFT_BLOCK = new Set(['con', 'com', 'pro', 'per', 'pre', 'dis', 'mis', 'sub', 'ex', 'ad', 'ab', 'ob']);
// three-letter words that commonly end compounds (bobcat, highway, sunday); other 3-letter tails are too
// ambiguous (bar-bed, can-did, book-let)
const COMPOUND_HEAD3 = new Set(['man', 'men', 'way', 'day', 'one', 'all', 'out', 'off', 'set', 'top', 'pot', 'bag', 'cap', 'box',
  'cat', 'dog', 'fly', 'eye', 'arm', 'car', 'boy', 'cup', 'hat', 'pin', 'pan', 'gun', 'job', 'key', 'law', 'lid', 'map',
  'oil', 'pad', 'pig', 'rag', 'ray', 'rod', 'saw', 'sea', 'sun', 'tea', 'toe', 'toy', 'van', 'war', 'web', 'end',
  'air', 'ape', 'bat', 'bee', 'bug', 'bus', 'cow', 'fox', 'hen', 'hog', 'ink', 'jar', 'kid', 'leg', 'mob',
  'mud', 'owl', 'pit', 'rat', 'rib', 'sky', 'tip', 'tub', 'wig']);
// tails that look like words but are usually suffixes (affection-ate, cover-age, assist-ant)
const COMPOUND_TAIL_BLOCK = new Set(['ate', 'age', 'ant', 'ent', 'ion', 'ice', 'ive', 'ous', 'ure', 'ory', 'ary', 'ery', 'ity',
  'ism', 'ist', 'ise', 'ize', 'ide', 'ine', 'ile', 'ish', 'ess', 'tion', 'sion', 'able', 'ible', 'less', 'ness', 'ally']);

/**
 * Morphological derivation. mode 'full' tries every rule; 'inflect' only contractions and the inflections
 * -s / -ed / -ing (used for compound tails and for stems of vowel-initial suffixes, where guessing is risky).
 */
function derive(w, depth = 0, mode = 'full') {
  if (w.length < 3 || depth > 3) return null;
  const key = mode[0] + depth + '|' + w;
  if (DERIVE_CACHE.has(key)) return DERIVE_CACHE.get(key);
  cacheSet(DERIVE_CACHE, key, null); // guard against cycles
  const r = deriveUncached(w, depth, mode);
  cacheSet(DERIVE_CACHE, key, r);
  return r;
}

function deriveUncached(w, depth, mode) {
  const d = dict();
  const exact = (x) => (x && d.has(x) ? annotate(x, d.get(x)) : null);
  const full = (x) => (x && x.length >= 1 ? lookupCore(x, depth + 1, mode) : null);
  // pass 1: affix rules whose stem is itself a dictionary word (pleasing = please + ing)
  let r = affixRules(w, depth, mode, exact);
  if (r) return r;
  if (mode === 'full' && !w.includes("'")) {
    // pass 2: two dictionary words (out|number, sun|flowers)
    if ((r = compound(w, depth, true))) return r;
  }
  // pass 3: affix rules on derived stems (lovers = lover + s = love + er + s)
  if ((r = affixRules(w, depth, mode, full))) return r;
  if (mode === 'inflect' || w.includes("'")) return null;

  // ---- prefixes
  for (const [pre, ph] of PREFIXES) {
    if (w.length >= pre.length + 3 && w.startsWith(pre)) {
      const rest = w.slice(pre.length);
      if (pre.length <= 2 && rest.length < 4) continue;
      if ((r = full(rest))) return joinMorph(ph, r);
    }
  }
  // ---- looser compounds: dictionary word + inflected dictionary word
  return compound(w, depth, false);
}

/** dictionary word + dictionary word (strong) or + a plain inflection of one (weak). */
function compound(w, depth, strong) {
  if (depth > 1 || w.length < 5) return null;
  const d = dict();
  for (let i = w.length - 3; i >= 2; i--) {
    const a = w.slice(0, i);
    const b = w.slice(i);
    if (a.length < 3 && !SHORT_COMPOUND_LEFT.has(a)) continue;
    if (COMPOUND_LEFT_BLOCK.has(a) || COMPOUND_TAIL_BLOCK.has(b)) continue;
    if (b.length < (strong ? 4 : 3) || (b.length < 4 && !COMPOUND_HEAD3.has(b))) continue;
    // drums|tick vs drum|stick: prefer the split that keeps the s on the tail
    if (a.endsWith('s') && d.has(a.slice(0, -1)) && d.has('s' + b)) continue;
    const ra = d.get(a);
    if (!ra) continue;
    const rb = d.get(b) || (strong ? null : derive(b, depth + 2, 'inflect'));
    if (!rb) continue;
    return joinMorph(annotate(a, ra), rb); // book + keeper: one k at the junction
  }
  return null;
}

/** Contractions, inflections and suffixes; L looks a stem up (exact dictionary or full derivation). */
function affixRules(w, depth, mode, L) {
  const strict = (x) => (x && x.length >= 2 ? dict().get(x) || derive(x, depth + 1, 'inflect') : null);
  let r;

  // ---- apostrophes: contractions, possessives, dropped g, elisions
  if (w.includes("'")) {
    if (w.endsWith("n't") && (r = L(w.slice(0, -3)))) return [...r, 'ax', 'n', 't'];
    if (w.endsWith("'s") && (r = L(w.slice(0, -2)))) return addS(r);
    if (w.endsWith("s'") && (r = L(w.slice(0, -1)))) return r;
    if (w.endsWith("'ll") && (r = L(w.slice(0, -3)))) return isAV(r[r.length - 1]) ? [...r, 'l'] : [...r, 'ax', 'l'];
    if (w.endsWith("'re") && (r = L(w.slice(0, -3)))) return [...r, 'er'];
    if (w.endsWith("'ve") && (r = L(w.slice(0, -3)))) return isAV(r[r.length - 1]) ? [...r, 'v'] : [...r, 'ax', 'v'];
    if (w.endsWith("'d") && (r = L(w.slice(0, -2)))) return isAV(r[r.length - 1]) ? [...r, 'd'] : [...r, 'ax', 'd'];
    if (w.endsWith("'m") && (r = L(w.slice(0, -2)))) return [...r, 'm'];
    if (w.endsWith("in'") && (r = L(w.slice(0, -1) + 'g')) && last(r) === 'ng') return [...r.slice(0, -1), 'n'];
    if (w.startsWith("'") && (r = L(w.slice(1)))) return r;
    if (w.endsWith("'") && (r = L(w.slice(0, -1)))) return r;
    const plain = w.replace(/'/g, '');
    if (plain !== w && (r = L(plain))) return r;
    return null;
  }

  // ---- dropped g without apostrophe: "lovin", "nothin"
  if (w.length > 4 && w.endsWith('in')) {
    r = L(w + 'g');
    if (r && last(r) === 'ng' && base(r[r.length - 2] || '') === 'ih') return [...r.slice(0, -1), 'n'];
  }

  // ---- plural / 3rd person -s
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) {
    if (w.endsWith('ies')) {
      if ((r = L(w.slice(0, -3) + 'y'))) return addS(r);
      if ((r = L(w.slice(0, -1)))) return addS(r);
    } else if (w.endsWith('es')) {
      if ((r = L(w.slice(0, -1)))) return addS(r);
      if ((r = L(w.slice(0, -2)))) return addS(r);
      if (w.endsWith('ves')) {
        for (const st of [w.slice(0, -3) + 'f', w.slice(0, -3) + 'fe']) {
          r = L(st);
          if (r && last(r) === 'f') return [...r.slice(0, -1), 'v', 'z'];
        }
      }
    } else if ((r = L(w.slice(0, -1)))) {
      return addS(r);
    }
  }

  // ---- past tense -ed
  if (w.length > 3 && w.endsWith('ed')) {
    if (w.endsWith('ied') && (r = L(w.slice(0, -3) + 'y'))) return addEd(r);
    if ((r = L(w.slice(0, -1)))) return addEd(r);
    if ((r = L(w.slice(0, -2)))) return addEd(r);
    const st = w.slice(0, -2);
    if (doubled(st) && (r = L(st.slice(0, -1)))) return addEd(r);
  }

  // ---- -ing
  if (w.length > 4 && w.endsWith('ing')) {
    const st = w.slice(0, -3);
    const cands = [];
    if (st.endsWith('y') && st.length >= 2) cands.push(st, st.slice(0, -1) + 'ie');
    cands.push(...stemCandidates(st, true));
    for (const c of cands) if ((r = L(c))) return [...r, 'ih', 'ng'];
  }
  if (mode === 'inflect') return null;

  // ---- comparative / agentive -er, superlative -est
  for (const [suf, add] of [['er', ['er']], ['est', ['ih', 's', 't']]]) {
    if (w.length > suf.length + 2 && w.endsWith(suf)) {
      const st = w.slice(0, -suf.length);
      for (const c of stemCandidates(st, true).filter((x) => x.length >= 3)) {
        if ((r = L(c))) {
          if (suf === 'er' && last(r) === 'er') return r; // flower / power stems already end in -er
          return [...r, ...add];
        }
      }
    }
  }

  // ---- adverbs -ly
  if (w.length > 4 && w.endsWith('ly')) {
    const st = w.slice(0, -2);
    if (st.endsWith('i')) {
      r = L(st.slice(0, -1) + 'y');
      if (r && last(r) === 'iy') return [...r.slice(0, -1), 'ax', 'l', 'iy'];
    }
    if (/[bcdfgkpstz]ly$/.test(w)) {
      r = L(w.slice(0, -1) + 'e'); // gently -> gentle, simply -> simple
      if (r && last(r) === 'l') return [...r.slice(0, base(r[r.length - 2] || '') === 'ax' ? -2 : -1), 'l', 'iy'];
    }
    if (st.endsWith('l') && (r = L(st))) return [...r, 'iy'];
    const yStem = dict().get(w.slice(0, -1)); // curly = curl + y
    if (yStem && last(yStem) === 'l') return [...yStem, 'iy'];
    if ((r = L(st)) || (r = L(st + 'e'))) return joinMorph(r, ['l', 'iy'], false);
  }

  // ---- other suffixes
  for (const [suf, add, vowelInitial] of SUFFIXES) {
    if (w.length >= suf.length + 2 && w.endsWith(suf)) {
      const st = w.slice(0, -suf.length);
      for (const c of stemCandidates(st, vowelInitial)) {
        if (vowelInitial && c.length < 3) continue;
        if ((r = vowelInitial ? strict(c) : L(c))) return vowelInitial ? [...r, ...add] : joinMorph(r, add, false);
      }
    }
  }

  // ---- adjective -y (dreamy, shiny, sunny)
  if (w.length > 4 && w.endsWith('y') && !/[aeiou]y$/.test(w)) {
    const st = w.slice(0, -1);
    for (const c of stemCandidates(st, true)) if ((r = strict(c)) && !isAV(r[r.length - 1])) return [...r, 'iy'];
  }

  // ---- -en from a dictionary stem (golden, brighten)
  if (w.length > 4 && w.endsWith('en')) {
    const dd = dict().get(w.slice(0, -2));
    if (dd && !isAV(dd[dd.length - 1])) return [...dd, 'ax', 'n'];
  }

  // ---- ordinal -th on number words
  if (w.length > 4 && w.endsWith('th')) {
    const st = w.slice(0, -2);
    if (st.endsWith('ie') && NUMBER_WORDS.has(st.slice(0, -2) + 'y') && (r = L(st.slice(0, -2) + 'y'))) return [...r, 'ax', 'th'];
    for (const c of [st, st + 'e']) if (NUMBER_WORDS.has(c) && (r = L(c))) return [...r, 'th'];
  }
  return null;
}

// ---------------------------------------------------------------- letter-to-sound rules
//
// Rule syntax:  left[match]right=phones   (phones in ARPAbet, empty = silent)
// Context symbols:  ' ' word boundary   '#' one or more vowels   ':' zero or more consonants
//   '*' one or more consonants   '^' one consonant   '.' one voiced consonant (b d g j l m n r v w z)
//   '+' front vowel (e i y)   '&' sibilant (s c g z x j ch sh)   '@' t s r d l z n j th ch sh
//   '%' word-final suffix (e er es ed ing ely)   any other letter matches itself.
// Rules for a letter are tried in order; the first match wins.

const RULE_TEXT = {
  a: [
    ' [a] =ax', ' :[a] =aa', ' :[a]h =aa', ' :[a]hh =aa', '[a] =ax', ' [are] =aa r', '[are] =eh r', ' [ar]o=ax r', '[ar]#=eh r', '[a]wa=ax', '[aw]=ao',
    ' :[any]=eh n iy', '[augh]=ao', '[au]=ao', '[air]=eh r', '[ai]=ey', '[ay]=ey', '[alk]=ao k', '[alm]=aa m',
    '[all] =ao l', '[all]s =ao l', '#:[ally] =ax l iy', '#:[al] =ax l', '#:[als] =ax l z', ' [al]#=ax l', '[al]l=ae l',
    '[al]t=ao l', '[al]s=ao l', '[al]d=ao l', '[al]w=ao l',
    '[again]=ax g eh n', '#:[ages] =ih jh ih z', '#:[age] =ih jh', ' :[able]=ey b ax l', '#:[able]=ax b ax l',
    '[ation]=ey sh ax n', ' [ang]er=ae ng g', ' h[ave] =ae v', '[ang]e=ey n jh', '#:[ance] =ax n s', '#:[ant] =ax n t', '#:[ary] =eh r iy',
    'w[ar]=ao r', 'qu[ar]=ao r', 'w[a]tch=aa', 'w[a]sh=aa', 'w[a]nt=aa', 'w[a]nd=aa', 'qu[a]l=aa', 'squ[a]=aa',
    '[a]^le =ey', '[a]^les =ey', '[a]^y =ey', '[a]^+#=ey', '[a]^%=ey', ' [arr]=ax r', '[arr]=ae r', ' :[ar] =aa r', '#:[ar] =er', '[ar]=aa r', '[a]=ae',
  ],
  b: [' [be]^#=b ih', 'm[b] =', 'm[b]s =', '[b]t=', '[b]=b'],
  c: [
    '[ch]r=k', 's[ch]=k', ' [chem]=k eh m', ' [chor]u=k ao r', ' [chor]d=k ao r', ' [cha]o=k ey', ' [char]a=k eh r', 'e[ch]o=k', 'a[ch]e =k',
    'r[ch]i=k', 'e[ch]a=k', 'n[ch]o=k', '[ch]=ch', '[cc]+=k s', '[cc]=k', '[ck]=k', '[cial]=sh ax l', '[cian]=sh ax n',
    '[cious]=sh ax s', '[cient]=sh ax n t', '#:[cle] =k ax l', 's[c]+=', '[c]+=s', '[c]=k',
  ],
  d: ['[dg]=jh', '[d]=d'],
  e: [
    '#^[e]ly =', '#^[e]ful=', '#^[e]less=', '#^[e]ness=', '#^[e]ment=', '#^[e]some=',
    ' [e]ven=iy', ' [e]vil=iy', '#:[e] =', ' :[e] =iy', '&[es] =ih z', '#:[e]s =', '#:t[ed] =ih d', '#:d[ed] =ih d', '#:[ed] =d',
    'b[eau]t=y uw', '[eau]=ow', '[eye]=ay', '[eigh]=ey', '[ei]=iy', 'r[ey] =ey', ' th[ey]=ey', 'b[ey] =ey', 'v[ey] =ey', '[ey] =iy', '[ey]=ey', '@[ew]=uw', '[ew]=y uw',
    '[e]ation=iy', '#:[ea] =iy ax', 'br[ea]k=ey', 'gr[ea]t=ey', 'st[ea]k=ey', '[eer]=ih r', '[ee]=iy', '[ear] =ih r', '[ears] =ih r z', '[ear]^=er', '[ear]=ih r', '[ead]=eh d',
    '[eath] =eh th', '[eath]er=eh dh', '[eath]e=iy dh', '[eal]th=eh l', '[easure]=eh zh er', '[eav]y=eh v', '[ea]=iy',
    'wh[ere]=eh r', ' th[ere]=eh r', '[ere] =ih r', '#:[ery] =er iy', '[err]=eh r', '[er]i#=ih r', '[er]o =ih r', '[er]#=eh r', '[er]=er', '@[eu]=uw', '[eu]=y uw', '[e]^e =iy',
    '#:[el] =ax l', '#:[en] =ax n', '#:[ens] =ax n z', '#:[ent] =ax n t', '#:[ents] =ax n t s', '#:[ence] =ax n s',
    '#:[ess] =ax s', '#:[est] =ax s t', '#:[et] =ih t', '[e]=eh',
  ],
  f: ['[f]=f'],
  g: [
    '[gg]=g', ' [gh]=g', '[gh]=', ' [gn]=n', '[gn] =n', '[gue] =g', ' [gu]a=g', '[gu]a=g w', ' [gu]+=g',
    ' [ge]t=g eh', ' [gi]v=g ih', ' [gi]f=g ih', '#[g]er =g', 'in[g]er=g', 'un[g]er=g', 'on[g]er=g', '[g]+=jh', '[g]=g',
  ],
  h: [' [h]onest=', ' [h]onor=', ' [h]onour=', ' [h]our=', ' [h]eir=', '[h]#=hh', '[h]='],
  i: [
    ' [i] =ay', '[igh]=ay', '[ild] =ay l d', '[ind] =ay n d', '[ind]%=ay n d', '[ind]ly=ay n d', '[ind]f=ay n d', '[ind]n=ay n d', '[ign] =ay n', '[ign]%=ay n',
    '[ique]=iy k', 'rr[ier] =iy er', 'rr[ied] =iy d', 'rr[ies] =iy z', '^l[ier] =ay er', '^r[ier] =ay er', '#:[ier] =iy er', '^l[ied] =ay d', '^r[ied] =ay d', '#:[ied] =iy d',
    '[ied] =ay d', '^l[ies] =ay z', '^r[ies] =ay z', 'sk[ies] =ay z', 'sp[ies] =ay z', '#:[ies] =iy z', '[ies] =ay z',
    '#:[ie] =iy', '[ie] =ay', '[iew]=y uw', '[ie]=iy', '[ire]=ay er', '[irr]=ih r', '[ir]#=ay r', '[ir]=er',
    'll[i]#=y', 'n[i]on=y', 'n[i]or=y', 'l[i]ar=y', 'v[i]or=y', '#:[ible]=ax b ax l', '#:g[ine] =ih n',
    'z[ine] =iy n', 'ch[ine] =iy n', 'r[ine] =iy n', '#:or[ite]=ih t', '#:in[ite] =ax t', '#:[i]^o =iy', '#:[i]^a =iy',
    ' :[i]ve =ay', '#:[ive] =ih v', '[i]^e =ay', '[i]^es =ay', '[i]^ed =ay', '[i]^ing =ay', '[i]^ely =ay',
    ' :[i]^le =ay', ' :[i]^les =ay', '#:[ity] =ih t iy', '#:[i] =iy', '#:[i]o=iy', '#:[i]a=iy', ' :[i]a=ay', '[i]=ih',
  ],
  j: ['[j]=jh'],
  k: [' [k]n=', '[k]=k'],
  l: ['^[l]e =ax l', '^[l]es =ax l', '^[l]ed =ax l', '[l]=l'],
  m: ['[m]=m'],
  n: ['m[n] =', '[ngth]=ng k th', 'i[n]ger=ng', 'u[n]ger=ng', 'o[n]ger=ng', '[n]ge=n', '[ng]l=ng g', '[ng]r=ng g', '[ng]o=ng g', '[ng]u=ng g', '[ng]=ng', '[nk]=ng k',
    '[n]ct=ng', '[n]c =ng', 'u[n]cle=ng', '[n]=n'],
  o: [
    ' [of] =ah v', '[oar]=ao r', '[oa]=ow', '[oor]=ao r', '[ook]=uh k', '[ood]=uh d', '[oo]=uw',
    '[ought]=ao t', 'thr[ough]=uw', 'b[ough]=aw', 'pl[ough]=aw', 'c[ough]=ao f', 'tr[ough]=ao f', 'r[ough]=ah f',
    't[ough]=ah f', 'n[ough]=ah f', '[ough]=ow', '[ould]=uh d', '[oul]=ow l', ' d[o] =uw', ' t[o] =uw', 'nt[o] =uw', ' m[ove]=uw v', 'pr[ove]=uw v',
    ' l[ose]=uw z', 'm[o]st =ow', 'p[o]st =ow', 'h[o]st =ow', 'gh[o]st =ow', '[o]^en =ow', '[o]^us =ow', '[our] =aw er', '[our]^=ao r',
    'c[our]a=er', 'j[our]=er', '[our]ish=er', '[our]=aw er', '#:[ous] =ax s', '#:[ous]l=ax s', '[ou]ble=ah', '[ou]ple=ah',
    '[ou]ng=ah', '[ou]ntry=ah', 'y[ou]=uw', '[ou]p=uw', 'r[ou]te=uw', '[ou]=aw', '[ow]ing=ow', '[ow]ed =ow', '[ow]th=ow', '#:[ow] =ow', '#:[ows] =ow z', ' c[ow]s =aw', ' v[ow]s =aw', ' h[ow] =aw', ' n[ow] =aw', ' c[ow] =aw',
    ' w[ow] =aw', ' v[ow] =aw', 'ch[ow] =aw', 'br[ow] =aw', 'pl[ow] =aw', 'all[ow] =aw', '[ow] =ow', ' [own]=ow n',
    'kn[own]=ow n', 'sh[own]=ow n', 'gr[own]=ow n', 'bl[own]=ow n', 'fl[own]=ow n', 'thr[own]=ow n', ' :[ow]s =ow', '[ow]=aw',
    '[oy]=oy', '[oi]=oy', '[oe] =ow', '[orr]=ao r', '[o]th =ao', '[o]th#=ah', '[o]ney=ah', '[old]=ow l d', '[olt]=ow l t', '[oll] =ow l', '[ong]=ao ng',
    '#:[on] =ax n', '#:[or] =er', 'w[orr]=er', 'w[or]=er', '[ore] =ao r', '[ores] =ao r z', '[ored] =ao r d', '[or]=ao r',
    '[o]^e =ow', '[o]^es =ow', '[o]^ed =ow', '[o]^ing =ow', '[o]^ely =ow', ' :[o]^er =ow', '[o]^le =ow', '[o]^+#=ow', '[o] =ow', '[o]=aa',
  ],
  p: ['[ph]=f', ' [p]s=', ' [p]n=', '[p]=p'],
  q: ['[que] =k', '[qu]=k w', '[q]=k'],
  r: ['[rh]=r', '^[re] =er', '[r]=r'],
  s: [
    '[sh]=sh', '[sch]=s k', '#[sion]=zh ax n', '[ssion]=sh ax n', '[sion]=sh ax n', ' [sure]=sh uh r', '#[sure]=zh er',
    '[ssure]=sh er', '#[sten] =s ax n', '[stle] =s ax l', '[sm] =z ax m', '#[s]#=z', '.[s] =z', '#:e[s] =z',
    'y[s] =z', 'w[s] =z', 'a[s] =z', 'o[s] =z', '[s]=s',
  ],
  t: [
    '#[th]er=dh', '#[th]e =dh', '[th]=th', '[tch]=ch', 's[tion]=ch ax n', '[tion]=sh ax n', '[tial]=sh ax l',
    '[tious]=sh ax s', '[tient]=sh ax n t', '[ture]=ch er', '#[tu]a=ch uw', '[t]=t',
  ],
  u: [
    '[uy]=ay', 'b[ui]=ih', 'g[u]a=w', 'g[u]i=w', ' [un]i=y uw n', ' [un]^=ah n', '[ui]t=uw', '[ue] =uw', '[ue]=uw', '@[ure] =uh r', '[ure] =y uh r',
    '@[u]^%=uw', '[u]^%=y uw', '[urr]=er', '@[ur]#=uh r', '[ur]#=y uh r', '[ur]=er', 'p[ull]=uh l', 'b[ull]=uh l', 'f[ull]=uh l',
    '#:f[ul] =ax l', 'p[u]sh=uh', 'b[u]sh=uh', '#:[us] =ax s', '[u]^le =y uw', '@[u]^#=uw', '^[u]^#=y uw', '[u]=ah',
  ],
  v: ['[v]=v'],
  w: [' [who]=hh uw', ' [whol]=hh ow l', '[wh]=w', ' [wr]=r', '[w]=w'],
  x: [' [x]=z', ' e[x]#=g z', '[x]=k s'],
  y: ['^[y]ing=ay', '^[y]er=ay', '#:if[y] =ay', '#:fl[y] =ay', ' b[y]=ay', '[y]#=y', ' :[y] =ay', ' :[y]^e =ay', '#:[y] =iy', '[y]=ih'],
  z: ['[z]=z'],
};

let RULES = null;

function rules() {
  if (RULES) return RULES;
  const out = {};
  for (const [letter, list] of Object.entries(RULE_TEXT)) {
    out[letter] = list.map((src) => {
      const a = src.indexOf('[');
      const b = src.indexOf(']', a);
      const eq = src.indexOf('=', b);
      const left = src.slice(0, a);
      return {
        left: left.split('').reverse().join(''),
        match: src.slice(a + 1, b),
        right: src.slice(b + 1, eq),
        out: src.slice(eq + 1).trim().split(/\s+/).filter(Boolean),
      };
    });
  }
  RULES = out;
  return out;
}

const VOWEL_LETTERS = 'aeiou';
function isVL(w, j) {
  const c = w[j];
  if (!c) return false;
  if (VOWEL_LETTERS.includes(c)) return true;
  if (c === 'y') {
    const nxt = w[j + 1];
    return j > 0 && !(nxt && VOWEL_LETTERS.includes(nxt));
  }
  return false;
}
const isCL = (w, j) => {
  const c = w[j];
  return !!c && c >= 'a' && c <= 'z' && !isVL(w, j);
};
const VOICED = 'bdgjlmnrvwz';
const SUFFIX_PCT = ['ings', 'ing', 'ely', 'ers', 'er', 'es', 'ed', 'e'];

function matchRight(p, pi, w, j) {
  if (pi >= p.length) return true;
  const c = p[pi];
  switch (c) {
    case ' ':
      return j >= w.length && matchRight(p, pi + 1, w, j);
    case '#': {
      let k = j;
      while (isVL(w, k)) k++;
      for (let e = k; e > j; e--) if (matchRight(p, pi + 1, w, e)) return true;
      return false;
    }
    case ':':
    case '*': {
      let k = j;
      while (isCL(w, k)) k++;
      const min = c === '*' ? j + 1 : j;
      for (let e = k; e >= min; e--) if (matchRight(p, pi + 1, w, e)) return true;
      return false;
    }
    case '^':
      return isCL(w, j) && w[j] !== 'x' && matchRight(p, pi + 1, w, j + 1);
    case '.':
      return !!w[j] && VOICED.includes(w[j]) && matchRight(p, pi + 1, w, j + 1);
    case '+':
      return !!w[j] && 'eiy'.includes(w[j]) && matchRight(p, pi + 1, w, j + 1);
    case '&':
      if ((w.startsWith('ch', j) || w.startsWith('sh', j)) && matchRight(p, pi + 1, w, j + 2)) return true;
      return !!w[j] && 'scgzxj'.includes(w[j]) && matchRight(p, pi + 1, w, j + 1);
    case '@':
      if ((w.startsWith('th', j) || w.startsWith('ch', j) || w.startsWith('sh', j)) && matchRight(p, pi + 1, w, j + 2)) return true;
      return !!w[j] && 'tsrdlznj'.includes(w[j]) && matchRight(p, pi + 1, w, j + 1);
    case '%':
      for (const s of SUFFIX_PCT) if (w.startsWith(s, j) && j + s.length === w.length) return true;
      return false;
    default:
      return w[j] === c && matchRight(p, pi + 1, w, j + 1);
  }
}

function matchLeft(p, pi, w, j) {
  if (pi >= p.length) return true;
  const c = p[pi];
  switch (c) {
    case ' ':
      return j < 0 && matchLeft(p, pi + 1, w, j);
    case '#': {
      let k = j;
      while (isVL(w, k)) k--;
      for (let e = k; e < j; e++) if (matchLeft(p, pi + 1, w, e)) return true;
      return false;
    }
    case ':':
    case '*': {
      let k = j;
      while (isCL(w, k)) k--;
      const max = c === '*' ? j - 1 : j;
      for (let e = k; e <= max; e++) if (matchLeft(p, pi + 1, w, e)) return true;
      return false;
    }
    case '^':
      return isCL(w, j) && w[j] !== 'x' && matchLeft(p, pi + 1, w, j - 1);
    case '.':
      return !!w[j] && VOICED.includes(w[j]) && matchLeft(p, pi + 1, w, j - 1);
    case '+':
      return !!w[j] && 'eiy'.includes(w[j]) && matchLeft(p, pi + 1, w, j - 1);
    case '&': {
      const two = j >= 1 ? w.slice(j - 1, j + 1) : '';
      if ((two === 'ch' || two === 'sh') && matchLeft(p, pi + 1, w, j - 2)) return true;
      return !!w[j] && 'scgzxj'.includes(w[j]) && matchLeft(p, pi + 1, w, j - 1);
    }
    case '@': {
      const two = j >= 1 ? w.slice(j - 1, j + 1) : '';
      if ((two === 'th' || two === 'ch' || two === 'sh') && matchLeft(p, pi + 1, w, j - 2)) return true;
      return !!w[j] && 'tsrdlznj'.includes(w[j]) && matchLeft(p, pi + 1, w, j - 1);
    }
    default:
      return w[j] === c && matchLeft(p, pi + 1, w, j - 1);
  }
}

const LTS_CACHE = new Map();

/** Letter-to-sound rules only. Returns ARPAbet (internal lower-case notation). */
function ltsArpa(word) {
  const w = stripAccents(String(word).toLowerCase()).replace(/[^a-z]/g, '');
  if (!w) return [];
  if (LTS_CACHE.has(w)) return LTS_CACHE.get(w);
  const R = rules();
  const out = [];
  let i = 0;
  while (i < w.length) {
    const list = R[w[i]];
    let advanced = false;
    if (list) {
      for (const r of list) {
        if (!w.startsWith(r.match, i)) continue;
        if (r.left && !matchLeft(r.left, 0, w, i - 1)) continue;
        if (r.right && !matchRight(r.right, 0, w, i + r.match.length)) continue;
        out.push(...r.out);
        i += r.match.length;
        advanced = true;
        break;
      }
    }
    if (!advanced) i++;
  }
  const res = postLts(w, out);
  cacheSet(LTS_CACHE, w, res);
  return res;
}

const LONG_V = new Set(['ey', 'ay', 'ow', 'aw', 'oy', 'iy', 'uw']);

/** about, afraid, alive, amaze, apart, appear: initial a- before a stressed long vowel is a schwa. */
function initialSchwa(w, out) {
  if (!/^a(bb|cc|dd|ff|gg|ll|mm|nn|pp|rr|ss|tt|[bcdfgjklmnpqrstvwz])[aeiouy]/.test(w) && !/^a(bl|br|cl|cr|fl|fr|gl|gr|pl|pr|sc|sk|sl|sp|st|sw|tr)[aeiouy]/.test(w)) return out;
  if (out[0] !== 'ae') return out;
  let k = 1;
  while (k < out.length && !A_VOWELS.has(out[k])) k++;
  if (k >= out.length) return out;
  const v = out[k];
  if (k === out.length - 1 && (v === 'iy' || v === 'ay')) return out; // alley, ally: the final -y is not the stress
  const rColored = out[k + 1] === 'r' && (v === 'aa' || v === 'ao' || v === 'ih' || v === 'eh');
  const stressedEr = v === 'er' && k + 1 < out.length;
  if (!LONG_V.has(v) && !rColored && !stressedEr) return out;
  const res = out.slice();
  res[0] = 'ax';
  return res;
}

function postLts(w, ph) {
  // collapse doubled consonants produced by doubled letters ("summer", "ll", "ss", "x"+"c")
  const out = [];
  for (const p of ph) {
    if (out.length && out[out.length - 1] === p && !A_VOWELS.has(p)) continue;
    out.push(p);
  }
  // voicing of -ed / -s endings after voiceless consonants
  const n = out.length;
  if (n >= 2 && A_VOICELESS.has(out[n - 2])) {
    if (out[n - 1] === 'd' && w.endsWith('ed')) out[n - 1] = 't';
    else if (out[n - 1] === 'z' && w.endsWith('s')) out[n - 1] = 's';
  }
  return initialSchwa(w, reduceUnstressed(w, out));
}

/** Rough stress guess for rule-based words; unstressed strut vowels become schwa. */
function reduceUnstressed(w, ph) {
  const vi = [];
  ph.forEach((p, i) => { if (A_VOWELS.has(p)) vi.push(i); });
  if (vi.length < 2) return ph;
  let stress = 0;
  if (/(tion|sion|cian|cial|tial|cious|tious|ic|ics)$/.test(w)) stress = vi.length - 2;
  else if (/(ity|ical|ify|ogy|graphy|ian|ious|ia)$/.test(w)) stress = vi.length - 3;
  else if (/^(be|de|re|pre)[^aeiouy][aeiouy]/.test(w) || /^(dis|mis)[^aeiou]/.test(w) || /^ex[^aeiou]/.test(w)) stress = 1;
  stress = Math.max(0, Math.min(vi.length - 1, stress));
  const out = ph.slice();
  vi.forEach((idx, k) => {
    if (k === stress) return;
    if (out[idx] === 'ah') out[idx] = 'ax';
    // pretonic syllables reduce (pacific, collection, december); with stress two or more syllables in, the
    // first syllable keeps a secondary stress (celebration)
    else if (k < stress && (stress === 1 || k > 0)) {
      if (out[idx] === 'ae' || out[idx] === 'aa') out[idx] = 'ax';
      else if (out[idx] === 'eh') out[idx] = 'ih';
    }
  });
  return out;
}

// ---------------------------------------------------------------- word -> pronunciation

const WORD_CACHE = new Map();

/** Full pipeline for one word (keeps the original case for acronym detection). ARPAbet result. */
function wordArpa(orig) {
  const cached = WORD_CACHE.get(orig);
  if (cached) return cached;
  let w = stripAccents(orig).toLowerCase();
  let r = null;
  const d = dict();
  r = d.has(w) ? annotate(w, d.get(w)) : null;
  if (!r) {
    const letters = w.replace(/[^a-z]/g, '');
    const caps = orig.replace(/[^A-Za-z]/g, '');
    const acronym = caps.length >= 2 && caps === caps.toUpperCase() && (caps.length <= 3 || !/[AEIOUY]/.test(caps));
    if (acronym && !derive(w, 0)) r = spell(letters);
  }
  if (!r && /^'[a-z]/.test(w)) {
    // SynthV: a leading apostrophe means a glottal stop / hard onset ('oh), unless it is an elision ('cause)
    const t = w.slice(1);
    const rt = d.get(t) || derive(t, 0);
    if (rt) r = isAV(rt[0]) ? ['q', ...rt] : rt;
  }
  if (!r) r = derive(w, 0);
  if (!r) {
    const t = w.replace(/^'+|'+$/g, '');
    if (t && t !== w) {
      r = d.get(t) || derive(t, 0);
      if (r && w.startsWith("'") && isAV(r[0])) r = ['q', ...r]; // SynthV: leading ' = glottal stop / hard onset
    }
    w = t;
  }
  if (!r) {
    const letters = w.replace(/[^a-z]/g, '');
    if (letters.length === 1) r = LETTERS[letters].split(' ');
    else r = ltsArpa(letters);
  }
  cacheSet(WORD_CACHE, orig, r);
  return r;
}

/** Split a lyric into words (after number expansion). Keeps apostrophes, original case. */
function words(text) {
  // dotted acronyms (U.S.A., O.K.) are read as one all-caps word
  const s = stripAccents(expandNumbers(normalizeText(text)))
    .replace(/\b(?:[A-Za-z]\.){2,}/g, (m) => m.replace(/\./g, '').toUpperCase() + ' ');
  const out = [];
  const add = (t) => {
    const x = t.replace(/'{2,}/g, "'");
    if (/[A-Za-z]/.test(x) || x === "'") out.push(x);
  };
  for (const tok of s.split(/[^A-Za-z'-]+/)) {
    const t = tok.replace(/^-+|-+$/g, '');
    if (!t) continue;
    if (!t.includes('-')) { add(t); continue; }
    // "beau-ti-ful" -> the whole word when it is known; "rock-n-roll" -> its parts
    const joined = t.replace(/-+/g, '');
    const low = joined.toLowerCase();
    if (dict().has(low) || derive(low, 0)) add(joined);
    else for (const p of t.split(/-+/)) add(p);
  }
  return out;
}

function startsWithVowelSound(word) {
  if (!word) return false;
  const a = wordArpa(word);
  return a.length > 0 && isAV(a[0]);
}

function firstWordOf(lyric) {
  if (typeof lyric !== 'string') return null;
  const s = lyric.trim();
  if (!s || /^[-+~]/.test(s) || s.startsWith('.') || s.startsWith('[') || /^(r|sil|pau|br|breath)$/i.test(s)) return null;
  const ws = words(s);
  return ws.length ? ws[0] : null;
}

/** Unified phonemes for one word, with "the" + vowel handling. */
function wordUnified(w, following) {
  if (w === "'") return ['q'];
  if (w.toLowerCase() === 'the' && following && startsWithVowelSound(following)) return ['dh', 'i'];
  return arpaToUnified(wordArpa(w));
}

// ---------------------------------------------------------------- syllabification

const SINGLE_ONSETS = ['p', 'b', 't', 'd', 'k', 'g', 'ch', 'jh', 'f', 'v', 'th', 'dh', 's', 'z', 'sh', 'zh', 'h', 'm', 'n',
  'l', 'r', 'w', 'y', 'dx', 'q'];
const ONSETS = new Set([
  ...SINGLE_ONSETS,
  'p r', 'b r', 't r', 'd r', 'k r', 'g r', 'f r', 'th r', 'sh r', 'v r',
  'p l', 'b l', 'k l', 'g l', 'f l', 's l',
  's p', 's t', 's k', 's m', 's n', 's w', 's f',
  't w', 'd w', 'k w', 'g w', 'th w', 'h w',
  'p y', 'b y', 'k y', 'g y', 'f y', 'v y', 'm y', 'h y',
  's p r', 's t r', 's k r', 's p l', 's k w', 's p y', 's k y', 's k l',
]);

/** Split unified phonemes of ONE word into syllables (maximal onset with legal English onsets). */
export function syllabify(ph, bounds = ph.mb) {
  if (!ph.length) return [];
  const nuclei = [];
  ph.forEach((p, i) => { if (isVowel(p)) nuclei.push(i); });
  if (nuclei.length <= 1) return [ph.slice()];
  const mb = Array.isArray(bounds) ? bounds : [];
  const starts = [0];
  for (let s = 1; s < nuclei.length; s++) {
    const a = nuclei[s - 1] + 1;
    const b = nuclei[s];
    // a morpheme boundary inside the consonant cluster wins (hope|less), if what follows is a legal onset
    const m = mb.find((i) => i >= a && i <= b && (i === b || ONSETS.has(ph.slice(i, b).join(' '))));
    if (m !== undefined) { starts.push(m); continue; }
    let k = a;
    while (k < b && !ONSETS.has(ph.slice(k, b).join(' '))) k++;
    starts.push(k);
  }
  return starts.map((st, i) => ph.slice(st, i + 1 < starts.length ? starts[i + 1] : ph.length));
}

// ---------------------------------------------------------------- public API

/** ARPAbet-free lookup for tests/tools: unified phonemes from the dictionary/morphology, or null. */
export function lookup(word) {
  const w = stripAccents(normalizeText(word)).toLowerCase();
  const r = dict().get(w) || derive(w, 0);
  return r ? arpaToUnified(r) : null;
}

/** Letter-to-sound rules only (unified symbols). */
export function lts(word) {
  return arpaToUnified(ltsArpa(word));
}

/** Full G2P for a single word (unified symbols). */
export function g2p(word) {
  return arpaToUnified(wordArpa(normalizeText(word)));
}

function phonemizeWords(text, ctx) {
  const ws = words(text);
  const phonemes = [];
  const syllables = [];
  const nextWord = firstWordOf(ctx?.next);
  ws.forEach((w, i) => {
    const ph = wordUnified(w, i + 1 < ws.length ? ws[i + 1] : nextWord);
    if (!ph.length) return;
    phonemes.push(...ph);
    syllables.push(...syllabify(ph));
  });
  return { phonemes, syllables };
}

const stripHyphens = (s) => s.replace(/^-+|-+$/g, '');

/** SynthV 2.3 hyphen syllable breaks: rebuild the word from neighbours and return this note's syllable. */
function fragment(core, lead, trail, ctx) {
  const prev = typeof ctx?.prev === 'string' ? normalizeText(ctx.prev) : '';
  const next = typeof ctx?.next === 'string' ? normalizeText(ctx.next) : '';
  const okNeighbour = (s) => /[A-Za-z]/.test(s) && !/\s/.test(s) && !s.startsWith('.') && !s.startsWith('[');
  const leftLinked = okNeighbour(prev) && (lead || prev.endsWith('-'));
  const rightLinked = okNeighbour(next) && (trail || next.startsWith('-'));
  // a neighbour may itself hold several syllables ("beau-ti-" before "-ful")
  const pieces = (s) => s.split(/-+/).filter(Boolean);
  const left = leftLinked ? pieces(prev) : [];
  const right = rightLinked ? pieces(next) : [];
  const candidates = [];
  if (left.length && right.length) candidates.push({ parts: [...left, core, ...right], idx: left.length });
  if (left.length) candidates.push({ parts: [...left, core], idx: left.length });
  if (right.length) candidates.push({ parts: [core, ...right], idx: 0 });
  for (const { parts, idx } of candidates) {
    const word = stripAccents(parts.join('')).toLowerCase();
    if (!/^[a-z']+$/.test(word)) continue;
    const arpa = dict().get(word) || derive(word, 0);
    if (!arpa) continue;
    const syl = syllabify(arpaToUnified(arpa));
    if (syl.length < parts.length) continue;
    // when the word has more syllables than notes, the last note takes the remaining syllables
    const mine = idx === parts.length - 1 ? syl.slice(idx) : [syl[idx]];
    return { phonemes: mine.flat(), syllables: mine.map((x) => x.slice()) };
  }
  return null;
}

/**
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables: string[][] }}
 */
export function phonemize(lyric, ctx = {}) {
  const s = normalizeText(lyric);
  if (!s) return { phonemes: [], syllables: [] };
  const lead = s.length > 1 && s.startsWith('-');
  const trail = s.length > 1 && s.endsWith('-');
  if (lead || trail) {
    const core = stripHyphens(s);
    if (core && !/[\s-]/.test(core)) {
      const f = fragment(core, lead, trail, ctx);
      if (f) return f;
    }
    return phonemizeWords(core, ctx);
  }
  return phonemizeWords(s, ctx);
}

/** In the dictionary or derivable from it (not letter-to-sound guesswork). */
function knownWord(x) {
  const l = stripAccents(String(x)).toLowerCase().replace(/^'+|'+$/g, '');
  return !!l && (dict().has(l) || !!derive(l, 0));
}

const LYRIC_PUNCT_RE =/^[.,!?;:"()[\]{}<>/\\|*_~^]+|[.,!?;:"()[\]{}<>/\\|*_~^]+$/g;

/**
 * Split pasted English text into per-note lyrics.
 * Words are separated by whitespace (and em dashes / slashes). A word with hyphens between its syllables
 * ("beau-ti-ful") becomes the whole word followed by melisma notes: ['beautiful', '-', '-'], while hyphenated
 * repeats of known words ("oh-oh") become separate notes.
 * Raw phoneme groups in brackets ("[hh ax l ow]") and special lyrics (-, +, R, br) are kept as they are.
 * @param {string} text
 * @param {{ extension?: '-'|'+' }} [opts]
 */
export function splitLyrics(text, opts = {}) {
  const ext = opts && (opts.extension === '+' || opts.extension === '-') ? opts.extension : '-';
  const src = String(text ?? '')
    .normalize('NFC')
    .replace(APOS_RE, "'")
    .replace(DQUOTE_RE, '"')
    .replace(HYPHEN_RE, '-')
    .replace(DASH_RE, ' ');
  const out = [];
  // keep [ ... ] groups together, everything else splits on whitespace
  const re = /\S*\[[^\]]*\]\S*|[^\s/]+/g;
  let m;
  while ((m = re.exec(src))) {
    let tok = m[0];
    if (tok.includes('[')) { out.push(tok); continue; }
    if (/^(-+|\+[~*]?|\+)$/.test(tok)) { out.push(tok.startsWith('-') ? '-' : tok); continue; }
    if (/^(R|r|sil|pau|br|breath)$/.test(tok)) { out.push(tok); continue; }
    if (tok.startsWith('.') && tok.length > 1 && /^\.[A-Za-z]/.test(tok)) { out.push(tok); continue; }
    tok = tok.replace(LYRIC_PUNCT_RE, '');
    // keep a leading apostrophe ('cause) and a trailing one for dropped g (singin'); strip other quotes
    if (tok.startsWith("'") && !dict().has(tok.toLowerCase()) && !/^'[a-z]/i.test(tok)) tok = tok.slice(1);
    if (tok.endsWith("'") && !/in'$/i.test(tok) && !dict().has(tok.toLowerCase())) tok = tok.replace(/'+$/, '');
    tok = tok.replace(/^-+|-+$/g, '');
    if (!tok) continue;
    const parts = tok.split('-').filter(Boolean);
    if (parts.length > 1) {
      const joined = parts.join('');
      // "oh-oh", "la-la-la": repeated words are separate notes; "beau-ti-ful" is one word over several notes
      if (!knownWord(joined) && parts.every(knownWord)) out.push(...parts);
      else {
        out.push(joined);
        for (let i = 1; i < parts.length; i++) out.push(ext);
      }
    } else {
      out.push(tok);
    }
  }
  return out;
}

/** 0..1 likelihood that the lyric is English. */
export function score(lyric) {
  const s0 = normalizeText(lyric);
  if (!s0) return 0;
  // other scripts (CJK, Hangul, Cyrillic …) are not English
  if (/[^\x00-\x7f]/.test(s0.replace(new RegExp(LATIN_EXT_RE.source, 'g'), ''))) return 0;
  const accented = LATIN_EXT_RE.test(s0);
  const s = stripAccents(s0).toLowerCase();
  const ws = s.split(/[^a-z']+/).filter((w) => /[a-z]/.test(w));
  if (!ws.length) return /\d/.test(s) ? 0.5 : 0;
  const d = dict();
  let total = 0;
  for (const w0 of ws) {
    const w = w0.replace(/^'+|'+$/g, '');
    if (d.has(w0) || d.has(w)) total += 0.95;
    else if (derive(w, 0)) total += 0.8;
    else total += heuristicScore(w);
  }
  let sc = total / ws.length;
  if (accented) sc *= 0.3;
  return Math.max(0, Math.min(1, sc));
}

function heuristicScore(w) {
  let sc = 0.35;
  if (/(th|wh|sh|ck|ght|ph|ee|oo|ea|ou|ow|aw|ing$|ed$|tion|[^aeiou]y$|w)/.test(w)) sc += 0.25;
  if (/^(([kgsztdnhbpmr]|sh|ch|ts|ky|gy|ny|hy|my|ry|j|f|w|y)?[aiueo]n?)+$/.test(w)) sc -= 0.15; // romaji-like
  if (/[^aeiouy']{5,}|[qx]{2}|^[^aeiouy]+$/.test(w)) sc -= 0.2;
  return Math.max(0.05, Math.min(0.75, sc));
}
