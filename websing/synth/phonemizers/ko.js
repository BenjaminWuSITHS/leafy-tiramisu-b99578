// (1.1.10) websing: copied from Cantora src/synth/phonemizers/ko.js
// Korean phonemizer (G2P): Hangul syllables, compatibility / conjoining jamo and Revised Romanization ->
// unified phoneme symbols (src/synth/phonemes.js).
//
// Pronunciation rules applied inside a lyric AND across neighbouring notes (ctx.prev / ctx.next), so that
// both notes of a boundary agree (the coda that moves to the next note is dropped on this one):
//   * lenis ㄱㄷㅂㅈ: voiceless k t p cy at a phrase start or after an obstruent coda, voiced g d b jy
//     between voiced sounds; tense ㄲㄸㅃㅆㅉ -> plain k t p s cy; aspirated ㅋㅌㅍㅊ -> k_h t_h p_h cy_h
//   * ㅅ/ㅆ before i or a y-glide -> sy; y-glides after cy/jy/cy_h/sy are absorbed (져 = cy ah)
//   * ㄹ: dx at a syllable start, l in the coda, l l for ㄹㄹ and ㄴㄹ / ㄹㄴ (lateralisation)
//   * coda neutralisation (ㄱㅋㄲ k, ㄷㅌㅅㅆㅈㅊㅎ t, ㅂㅍ p, ㄴ n, ㅁ m, ㅇ ng, ㄹ l) and cluster simplification
//   * liaison (연음): a coda moves onto a following ㅇ-initial syllable (먹어 = m ah | g ah), complex codas
//     split (닭이 = t a l | g i), ㅎ drops (좋아 = cy o | a), ㄷ/ㅌ + 이 palatalise (같이 = k a | cy_h i)
//   * nasalisation (합니다 = h a m | n i | d a, 국물 = k u ng | m u l), ㄹ -> n after other consonants
//   * aspiration with ㅎ (축하 = cy_h u | k_h a, 좋다 = cy o | t_h a)
//   * ㅢ after a consonant -> i (희 = h i)
// Vowels: ㅏ a, ㅓ ah, ㅗ o, ㅜ u, ㅡ ux, ㅣ i, ㅐ/ㅔ e, ㅚ/ㅙ/ㅞ w e, ㅟ w i, ㅢ ux i, ㅑ y a, ㅕ y ah, ㅛ y o,
// ㅠ y u, ㅒ/ㅖ y e, ㅘ w a, ㅝ w ah.

export const meta = { id: 'ko', name: 'Korean', native: '한국어' };

// ---------------------------------------------------------------------------------------------------------
// Jamo tables

const INITIALS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const MEDIALS = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const INITIAL_SET = new Set(INITIALS);
const MEDIAL_SET = new Set(MEDIALS);
const FINAL_SET = new Set(FINALS.slice(1));

const VOWEL_PH = {
  'ㅏ': ['a'], 'ㅐ': ['e'], 'ㅑ': ['y', 'a'], 'ㅒ': ['y', 'e'], 'ㅓ': ['ah'], 'ㅔ': ['e'], 'ㅕ': ['y', 'ah'],
  'ㅖ': ['y', 'e'], 'ㅗ': ['o'], 'ㅘ': ['w', 'a'], 'ㅙ': ['w', 'e'], 'ㅚ': ['w', 'e'], 'ㅛ': ['y', 'o'],
  'ㅜ': ['u'], 'ㅝ': ['w', 'ah'], 'ㅞ': ['w', 'e'], 'ㅟ': ['w', 'i'], 'ㅠ': ['y', 'u'], 'ㅡ': ['ux'],
  'ㅢ': ['ux', 'i'], 'ㅣ': ['i'],
};

/** compatibility-jamo vowel pairs that form one medial */
const COMBINE_V = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
/** consonant pairs that form one complex final */
const COMBINE_T = {
  'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ',
  'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ',
};
/** complex final -> [first, second] */
const COMPLEX = {};
for (const [k, v] of Object.entries(COMBINE_T)) COMPLEX[v] = [...k];

/** lenis consonants: [voiceless, voiced] */
const LENIS = { 'ㄱ': ['k', 'g'], 'ㄷ': ['t', 'd'], 'ㅂ': ['p', 'b'], 'ㅈ': ['cy', 'jy'], 'ㅅ': ['s', 's'] };
const FIXED_ONSET = {
  'ㄲ': 'k', 'ㄸ': 't', 'ㅃ': 'p', 'ㅆ': 's', 'ㅉ': 'cy', 'ㅋ': 'k_h', 'ㅌ': 't_h', 'ㅍ': 'p_h', 'ㅊ': 'cy_h',
  'ㅎ': 'h', 'ㅁ': 'm', 'ㄴ': 'n',
};
const CODA_SIMPLE = {
  'ㄱ': 'k', 'ㄲ': 'k', 'ㅋ': 'k', 'ㄷ': 't', 'ㅅ': 't', 'ㅆ': 't', 'ㅈ': 't', 'ㅊ': 't', 'ㅌ': 't', 'ㅎ': 't',
  'ㅂ': 'p', 'ㅍ': 'p', 'ㄴ': 'n', 'ㅁ': 'm', 'ㅇ': 'ng', 'ㄹ': 'l',
};
const COMPLEX_CODA = {
  'ㄳ': 'k', 'ㄵ': 'n', 'ㄶ': 'n', 'ㄺ': 'k', 'ㄻ': 'm', 'ㄼ': 'l', 'ㄽ': 'l', 'ㄾ': 'l', 'ㄿ': 'p', 'ㅀ': 'l',
  'ㅄ': 'p',
};
/** a coda consonant re-syllabified onto a following vowel */
const MOVED = {
  'ㄱ': 'g', 'ㄲ': 'k', 'ㅋ': 'k_h', 'ㄷ': 'd', 'ㅌ': 't_h', 'ㅂ': 'b', 'ㅍ': 'p_h', 'ㅅ': 's', 'ㅆ': 's',
  'ㅈ': 'jy', 'ㅊ': 'cy_h', 'ㄴ': 'n', 'ㅁ': 'm', 'ㄹ': 'dx',
};
/** obstruent + ㅎ -> aspirated */
const ASPIRATE = {
  'ㄱ': 'k_h', 'ㄲ': 'k_h', 'ㅋ': 'k_h', 'ㄷ': 't_h', 'ㅌ': 't_h', 'ㅅ': 't_h', 'ㅆ': 't_h', 'ㅈ': 'cy_h',
  'ㅊ': 'cy_h', 'ㅂ': 'p_h', 'ㅍ': 'p_h',
};
const OBSTRUENT_CODA = new Set(['k', 't', 'p']);
const PALATAL = new Set(['cy', 'jy', 'cy_h', 'sy']);
const nasalize = (c) => (c === 'k' ? 'ng' : c === 't' ? 'n' : c === 'p' ? 'm' : c);

/** Lyrics that mean rest / breath when they appear as a neighbour. */
const REST_LYRICS = new Set(['', 'r', 'sil', 'pau', 'sp', 'ap', 'br', 'breath', '息', 'rest']);
const BREATH_LYRICS = new Set(['br', 'breath', '息', 'ap']);

/** Rest / breath / melisma lyrics (normally handled by index.js; handled here too for direct callers). */
function specialLyric(lyric) {
  const raw = String(lyric ?? '').trim();
  const low = raw.toLowerCase();
  if (/^(?:-|\+[~*]?|\+\d+)$/.test(raw)) return { phonemes: [], extension: true };
  if (BREATH_LYRICS.has(low)) return { phonemes: ['br'] };
  if (REST_LYRICS.has(low)) return { phonemes: ['sil'] };
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Hangul composition helpers

const S_BASE = 0xAC00;
const isSyllableCode = (c) => c >= 0xAC00 && c <= 0xD7A3;

/**
 * Decompose one precomposed Hangul syllable into compatibility jamo, or null.
 * @param {string} ch @returns {{ L: string, V: string, T: string } | null}
 */
export function decomposeHangul(ch) {
  const c = String(ch ?? '').codePointAt(0);
  if (!isSyllableCode(c)) return null;
  const s = c - S_BASE;
  return { L: INITIALS[Math.floor(s / 588)], V: MEDIALS[Math.floor((s % 588) / 28)], T: FINALS[s % 28] };
}

/**
 * Compose compatibility jamo into a precomposed syllable, or null if invalid.
 * @param {string} L @param {string} V @param {string} [T] @returns {string|null}
 */
export function composeHangul(L, V, T = '') {
  const li = INITIALS.indexOf(L), vi = MEDIALS.indexOf(V), ti = FINALS.indexOf(T || '');
  if (li < 0 || vi < 0 || ti < 0) return null;
  return String.fromCodePoint(S_BASE + (li * 21 + vi) * 28 + ti);
}

/** conjoining jamo (U+1100 block) -> compatibility jamo */
function conjoiningToCompat(c) {
  if (c >= 0x1100 && c <= 0x1112) return INITIALS[c - 0x1100];
  if (c >= 0x1161 && c <= 0x1175) return MEDIALS[c - 0x1161];
  if (c >= 0x11A8 && c <= 0x11C2) return FINALS[c - 0x11A8 + 1];
  return null;
}

const isCompatCons = (ch) => INITIAL_SET.has(ch) || FINAL_SET.has(ch);
const isCompatVowel = (ch) => MEDIAL_SET.has(ch);
const isJamoChar = (ch) => {
  const c = ch.codePointAt(0);
  return (c >= 0x3131 && c <= 0x3163) || (c >= 0x1100 && c <= 0x11FF) || (c >= 0xFFA0 && c <= 0xFFDC);
};

/** Halfwidth Hangul letters (U+FFA1..) -> compatibility jamo. */
function halfwidthToCompat(ch) {
  const c = ch.codePointAt(0);
  if (c >= 0xFFA1 && c <= 0xFFDC) {
    const n = ch.normalize('NFKC');
    const cc = n.codePointAt(0);
    if (cc >= 0x1100 && cc <= 0x11FF) return conjoiningToCompat(cc);
    if (cc >= 0x3131 && cc <= 0x3163) return n;
  }
  return null;
}

/**
 * Compose a run of compatibility jamo into syllables (and lone consonants).
 * @param {string[]} chars @returns {Unit[]}
 */
function composeJamo(chars) {
  /** @type {Unit[]} */
  const out = [];
  let i = 0;
  const n = chars.length;
  while (i < n) {
    const c = chars[i];
    let L, V;
    if (isCompatVowel(c)) {
      L = 'ㅇ';
      V = c;
      i++;
    } else if (INITIAL_SET.has(c) && isCompatVowel(chars[i + 1])) {
      L = c;
      V = chars[i + 1];
      i += 2;
    } else {
      out.push({ kind: 'cons', ph: loneConsonant(c), src: c });
      i++;
      continue;
    }
    if (isCompatVowel(chars[i]) && COMBINE_V[V + chars[i]]) { V = COMBINE_V[V + chars[i]]; i++; }
    let T = '';
    const t0 = chars[i], t1 = chars[i + 1];
    if (t0 && isCompatCons(t0) && !isCompatVowel(t1)) {
      const pair = t1 && COMBINE_T[t0 + t1];
      if (pair && !isCompatVowel(chars[i + 2])) { T = pair; i += 2; } else if (FINAL_SET.has(t0)) { T = t0; i++; }
    } else if (t0 && FINAL_SET.has(t0) && COMPLEX[t0]) {
      // a single complex-final jamo (ㄳ, ㄺ …) before a vowel: split it, second part goes to the next syllable
      T = t0;
      i++;
    }
    out.push({ kind: 'syl', L, V, T, src: '' });
  }
  return out;
}

function loneConsonant(c) {
  if (c === 'ㅇ') return ['ng'];
  if (c === 'ㄹ') return ['l'];
  if (COMPLEX[c]) return [COMPLEX_CODA[c]];
  if (LENIS[c]) return [LENIS[c][0]];
  return FIXED_ONSET[c] ? [FIXED_ONSET[c]] : [];
}

// ---------------------------------------------------------------------------------------------------------
// Revised Romanization parsing

const RR_VOWELS = [
  ['yae', 'ㅒ'], ['yeo', 'ㅕ'], ['wae', 'ㅙ'],
  ['ae', 'ㅐ'], ['ya', 'ㅑ'], ['eo', 'ㅓ'], ['ye', 'ㅖ'], ['wa', 'ㅘ'], ['oe', 'ㅚ'], ['yo', 'ㅛ'], ['wo', 'ㅝ'],
  ['we', 'ㅞ'], ['wi', 'ㅟ'], ['yu', 'ㅠ'], ['eu', 'ㅡ'], ['ui', 'ㅢ'],
  ['a', 'ㅏ'], ['e', 'ㅔ'], ['o', 'ㅗ'], ['u', 'ㅜ'], ['i', 'ㅣ'],
];
const RR_CONS = ['kk', 'tt', 'pp', 'ss', 'jj', 'ch', 'ng', 'sh', 'g', 'n', 'd', 'r', 'l', 'm', 'b', 's', 'j', 'k', 't',
  'p', 'h', 'f', 'v', 'z'];
const RR_LENIENT_ONLY = new Set(['sh', 'f', 'v', 'z']);
const RR_ONSET = {
  g: 'ㄱ', kk: 'ㄲ', n: 'ㄴ', d: 'ㄷ', tt: 'ㄸ', r: 'ㄹ', l: 'ㄹ', m: 'ㅁ', b: 'ㅂ', pp: 'ㅃ', s: 'ㅅ', sh: 'ㅅ',
  ss: 'ㅆ', j: 'ㅈ', jj: 'ㅉ', ch: 'ㅊ', k: 'ㅋ', t: 'ㅌ', p: 'ㅍ', h: 'ㅎ', f: 'ㅍ', v: 'ㅂ', z: 'ㅈ',
};
const RR_CODA = {
  k: 'ㄱ', g: 'ㄱ', kk: 'ㄲ', n: 'ㄴ', t: 'ㄷ', d: 'ㄷ', tt: 'ㄷ', l: 'ㄹ', r: 'ㄹ', m: 'ㅁ', p: 'ㅂ', b: 'ㅂ',
  pp: 'ㅂ', ng: 'ㅇ', s: 'ㅅ', sh: 'ㅅ', ss: 'ㅆ', j: 'ㅈ', jj: 'ㅈ', ch: 'ㅊ', h: 'ㅎ', f: 'ㅍ', v: 'ㅂ', z: 'ㅈ',
};
const RR_STRICT_CODA = new Set(['k', 'n', 't', 'l', 'm', 'p', 'ng']);
const RR_DISTINCT_VOWELS = new Set(['eo', 'eu', 'yeo', 'yae', 'wae', 'oe', 'ui', 'ae']);

/**
 * Parse a Latin word as Revised Romanization.
 * @param {string} word
 * @returns {{ units: Unit[], ok: boolean, distinct: boolean }} ok = strictly valid RR; distinct = has
 *   spellings typical of Korean (eo, eu, ae, ng coda, tense doubles…)
 */
function parseRR(word) {
  const s = word.toLowerCase();
  /** @type {{t:'V'|'C'|'B', key?: string, jamo?: string, start: number, end: number}[]} */
  const items = [];
  let ok = true;
  let distinct = false;
  let i = 0;
  outer: while (i < s.length) {
    const c = s[i];
    if (c === '-' || c === "'") { items.push({ t: 'B', start: i, end: i + 1 }); i++; continue; }
    for (const [k, j] of RR_VOWELS) {
      if (s.startsWith(k, i)) {
        items.push({ t: 'V', key: k, jamo: j, start: i, end: i + k.length });
        if (RR_DISTINCT_VOWELS.has(k)) distinct = true;
        i += k.length;
        continue outer;
      }
    }
    for (const k of RR_CONS) {
      if (s.startsWith(k, i)) {
        items.push({ t: 'C', key: k, start: i, end: i + k.length });
        if (RR_LENIENT_ONLY.has(k)) ok = false;
        if (k.length === 2 && k[0] === k[1]) distinct = true;
        i += k.length;
        continue outer;
      }
    }
    ok = false; // letters RR never uses (c, q, x, w/y without a vowel …)
    i++;
  }
  /** @type {Unit[]} */
  const units = [];
  let cluster = [];
  let boundaryAt = -1;
  let lastSyl = null;
  let wordStart = 0;
  const vowelsSeen = items.some((it) => it.t === 'V');
  if (!vowelsSeen) {
    for (const it of items) if (it.t === 'C') units.push({ kind: 'cons', ph: rrLone(it.key), src: word.slice(it.start, it.end) });
    return { units, ok: false, distinct: false };
  }
  const setCoda = (syl, cons) => {
    if (!cons.length) return;
    if (cons.length > 1) {
      const pair = COMBINE_T[(RR_CODA[cons[0].key] || '') + (RR_CODA[cons[1].key] || '')];
      if (pair && cons.length === 2) { syl.T = pair; syl.end = cons[1].end; ok = false; return; }
      ok = false;
    }
    const k = cons[0].key;
    if (!RR_STRICT_CODA.has(k)) ok = false;
    if (k === 'ng') distinct = true;
    syl.T = RR_CODA[k] || '';
    syl.end = cons[0].end;
  };
  for (const it of items) {
    if (it.t === 'C') { cluster.push(it); continue; }
    if (it.t === 'B') { boundaryAt = cluster.length; continue; }
    // vowel: distribute the consonant cluster between the previous coda and this onset
    let coda = [], onset = [];
    if (!lastSyl) onset = cluster;
    else if (boundaryAt >= 0) { coda = cluster.slice(0, boundaryAt); onset = cluster.slice(boundaryAt); } else if (cluster.length === 1) {
      if (cluster[0].key === 'ng') coda = cluster; else onset = cluster;
    } else if (cluster.length >= 2) {
      coda = cluster.slice(0, cluster.length - 1);
      onset = cluster.slice(cluster.length - 1);
    }
    if (lastSyl) setCoda(lastSyl, coda);
    let L = 'ㅇ';
    let start = it.start;
    if (onset.length) {
      if (onset.length > 1) ok = false;
      const o = onset[onset.length - 1];
      if (o.key === 'ng') ok = false; else L = RR_ONSET[o.key] || 'ㅇ';
      start = onset[0].start;
    } else if (!lastSyl) start = wordStart;
    const syl = { kind: 'syl', L, V: it.jamo, T: '', start, end: it.end, src: '' };
    units.push(syl);
    lastSyl = syl;
    cluster = [];
    boundaryAt = -1;
  }
  if (lastSyl) setCoda(lastSyl, cluster);
  for (const u of units) {
    u.src = word.slice(u.start, u.end).replace(/['-]/g, '');
    delete u.start;
    delete u.end;
  }
  return { units, ok, distinct };
}

function rrLone(key) {
  const j = RR_CODA[key];
  if (!j) return [];
  return loneConsonant(j);
}

// ---------------------------------------------------------------------------------------------------------
// Tokenizer

/** @typedef {{ kind: 'syl', L: string, V: string, T: string, src: string } | { kind: 'cons', ph: string[], src: string }} Unit */

/** NFC + full-width ASCII -> ASCII (NFKC is avoided: it would turn compatibility jamo into initials). */
function norm(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/　/g, ' ');
}

function stripLangTag(s) {
  return s.replace(/^[a-z]{2,3}(?:-[a-z]{2,4})?:(?=\S)/i, '');
}

function stripToneSuffix(s) {
  const r = s.replace(/_?[A-G](?:#|b|♯|♭)?[1-7]$/, '');
  return r.trim() ? r : s;
}

const HANGUL_RE = /[가-힣ㄱ-ㆎᄀ-ᇿﾠ-ￜ]/;
const LATIN_CHAR = /[A-Za-z'\-]/;
const VCV_HEADS = new Set(['a', 'e', 'i', 'o', 'u', 'eo', 'eu', 'n', 'ng', 'l', 'm', 'k', 't', 'p', '-', 'R', 'r', '*',
  '_', ...MEDIALS, 'ㄴ', 'ㅇ', 'ㄹ', 'ㅁ', 'ㄱ', 'ㄷ', 'ㅂ']);

/** OpenUtau KO VCV lyrics ("a 가", "- 가") -> the syllable part. */
function stripVCV(s) {
  const m = /^(\S+)\s+(\S[\s\S]*)$/.exec(s);
  if (m && VCV_HEADS.has(m[1]) && HANGUL_RE.test(m[2])) return m[2].trim();
  return s;
}

function prepare(lyric) {
  let s = norm(lyric).trim();
  s = stripLangTag(s);
  s = stripVCV(s);
  s = stripToneSuffix(s);
  return s.trim();
}

/**
 * @param {string} s prepared text
 * @returns {{ units: Unit[], unknown: boolean, hangul: boolean, rrOk: boolean, rrDistinct: boolean }}
 */
function tokenize(s) {
  /** @type {Unit[]} */
  const units = [];
  let unknown = false, hangul = false, sawLatin = false, rrOk = true, rrDistinct = false;
  let i = 0;
  while (i < s.length) {
    const cp = s.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    if (/\s/.test(ch)) { i += ch.length; continue; }
    if (isSyllableCode(cp)) {
      hangul = true;
      units.push({ kind: 'syl', ...decomposeHangul(ch), src: ch });
      i += 1;
      continue;
    }
    if (isJamoChar(ch)) {
      hangul = true;
      const chars = [];
      let j = i;
      while (j < s.length && isJamoChar(s[j])) {
        const c = s.codePointAt(j);
        const compat = c >= 0x1100 && c <= 0x11FF ? conjoiningToCompat(c) : c >= 0xFFA0 ? halfwidthToCompat(s[j]) : s[j];
        if (compat) chars.push(compat);
        j++;
      }
      const syls = composeJamo(chars);
      for (const u of syls) if (u.kind === 'syl') u.src = composeHangul(u.L, u.V, u.T) || '';
      units.push(...syls);
      i = j;
      continue;
    }
    if (LATIN_CHAR.test(ch)) {
      let j = i;
      while (j < s.length && LATIN_CHAR.test(s[j])) j++;
      const word = s.slice(i, j);
      if (/[A-Za-z]/.test(word)) {
        const r = parseRR(word);
        sawLatin = true;
        if (!r.ok) rrOk = false;
        if (r.distinct) rrDistinct = true;
        units.push(...r.units);
      }
      i = j;
      continue;
    }
    unknown = true;
    i += ch.length;
  }
  return { units, unknown, hangul, rrOk: sawLatin && rrOk, rrDistinct };
}

// ---------------------------------------------------------------------------------------------------------
// Pronunciation rules

function onsetInitial(L) {
  if (L === 'ㅇ') return [];
  if (L === 'ㄹ') return ['dx'];
  if (LENIS[L]) return [LENIS[L][0]];
  return [FIXED_ONSET[L]];
}

function onsetVoiced(L) {
  if (L === 'ㅇ') return [];
  if (L === 'ㄹ') return ['dx'];
  if (LENIS[L]) return [LENIS[L][1]];
  return [FIXED_ONSET[L]];
}

function codaSym(T) {
  return COMPLEX_CODA[T] || CODA_SIMPLE[T] || null;
}

function codaFinal(T) {
  const c = codaSym(T);
  return c ? [c] : [];
}

function moved(T, V) {
  if (V === 'ㅣ' && T === 'ㄷ') return 'jy'; // 굳이 -> 구지
  if (V === 'ㅣ' && T === 'ㅌ') return 'cy_h'; // 같이 -> 가치
  return MOVED[T];
}

/**
 * Pronunciation at the boundary between syllable a and the following syllable b.
 * @returns {{ coda: string[], onset: string[] }} coda of a, onset of b
 */
function boundary(a, b) {
  const T = a.T, L = b.L, V = b.V;
  if (!T) return { coda: [], onset: onsetVoiced(L) };
  const parts = COMPLEX[T];
  const t1 = parts ? parts[0] : T;
  const t2 = parts ? parts[1] : null;
  // liaison onto a vowel-initial syllable
  if (L === 'ㅇ') {
    if (T === 'ㅇ') return { coda: ['ng'], onset: [] };
    if (T === 'ㅎ') return { coda: [], onset: [] };
    if (t2 === 'ㅎ') return { coda: [], onset: [moved(t1, V)] }; // 많아 -> 마나, 싫어 -> 시러
    if (t2) {
      const c = CODA_SIMPLE[t1];
      return { coda: [c], onset: [OBSTRUENT_CODA.has(c) ? LENIS[t2]?.[0] ?? MOVED[t2] : moved(t2, V)] };
    }
    return { coda: [], onset: [moved(T, V)] };
  }
  // obstruent + ㅎ -> aspirated onset
  if (L === 'ㅎ') {
    if (T === 'ㅎ') return { coda: [], onset: ['h'] };
    if (t2 === 'ㅎ') return { coda: [CODA_SIMPLE[t1]], onset: ['h'] };
    const last = t2 || t1;
    const asp = ASPIRATE[last];
    if (asp) {
      const o = (last === 'ㄷ' || last === 'ㅌ') && V === 'ㅣ' ? 'cy_h' : asp; // 굳히다 -> 구치다
      return { coda: t2 ? [CODA_SIMPLE[t1]] : [], onset: [o] };
    }
    return { coda: [codaSym(T)], onset: ['h'] };
  }
  // ㅎ-final + lenis -> aspirated; + ㄴ -> n n (or l l for ㅀ)
  if (T === 'ㅎ' || t2 === 'ㅎ') {
    const keep = t2 ? [CODA_SIMPLE[t1]] : [];
    if (L === 'ㄱ') return { coda: keep, onset: ['k_h'] };
    if (L === 'ㄷ') return { coda: keep, onset: ['t_h'] };
    if (L === 'ㅈ') return { coda: keep, onset: ['cy_h'] };
    if (L === 'ㅅ') return { coda: keep, onset: ['s'] };
    if (L === 'ㄴ') return t1 === 'ㄹ' && t2 ? { coda: ['l'], onset: ['l'] } : { coda: ['n'], onset: ['n'] };
  }
  let c = T === 'ㄺ' && L === 'ㄱ' ? 'l' : codaSym(T);
  const tense = OBSTRUENT_CODA.has(c) || T === 'ㄺ';
  let onset;
  if (L === 'ㄴ' || L === 'ㅁ') {
    if (c === 'l' && L === 'ㄴ') onset = ['l']; // 설날 -> 설랄
    else { c = nasalize(c); onset = [L === 'ㄴ' ? 'n' : 'm']; } // 국물 -> 궁물
  } else if (L === 'ㄹ') {
    if (c === 'l') onset = ['l'];
    else if (c === 'n') { c = 'l'; onset = ['l']; } // 신라 -> 실라
    else { c = nasalize(c); onset = ['n']; } // 심리 -> 심니, 백로 -> 뱅노
  } else if (LENIS[L]) {
    onset = [tense ? LENIS[L][0] : LENIS[L][1]];
  } else {
    onset = onsetInitial(L);
  }
  return { coda: [c], onset };
}

/** Vowel phonemes of syllable u; may adjust the onset in place (ㅅ -> sy, y-glide absorption). */
function nucleus(u, onset) {
  let v = VOWEL_PH[u.V].slice();
  if (u.V === 'ㅢ' && u.L !== 'ㅇ') v = ['i'];
  const k = onset.length - 1;
  if (k >= 0) {
    if (onset[k] === 's' && (v[0] === 'i' || v[0] === 'y')) onset[k] = 'sy';
    if (PALATAL.has(onset[k]) && v[0] === 'y' && v.length > 1) v.shift();
  }
  return v;
}

/**
 * Neighbour context. prev: 'edge' (phrase start), 'open' (sounding but unknown) or a syllable;
 * next: 'edge' or a syllable.
 */
function neighbor(lyric, side) {
  if (lyric == null) return { mode: 'edge' };
  const raw = String(lyric).trim();
  if (REST_LYRICS.has(raw.toLowerCase())) return { mode: 'edge' };
  if (/^[-+]/.test(raw) || raw.startsWith('.') || /^\[.*\]$/.test(raw)) return { mode: side === 'prev' ? 'open' : 'edge' };
  const tag = /^([a-z]{2,3})(?:-[a-z]{2,4})?:(?=\S)/i.exec(raw);
  if (tag && tag[1].toLowerCase() !== 'ko') return { mode: side === 'prev' ? 'open' : 'edge' };
  const { units } = tokenize(prepare(raw));
  const u = side === 'prev' ? units[units.length - 1] : units[0];
  if (!u || u.kind !== 'syl') return { mode: side === 'prev' ? 'open' : 'edge' };
  return { mode: 'syl', syl: u };
}

/**
 * Phonemes per unit with the boundary rules applied.
 * @param {Unit[]} units @returns {string[][]}
 */
function pronounce(units, prevCtx, nextCtx) {
  const groups = [];
  const n = units.length;
  for (let i = 0; i < n; i++) {
    const u = units[i];
    if (u.kind === 'cons') { if (u.ph.length) groups.push(u.ph.slice()); continue; }
    const pu = i > 0 ? units[i - 1] : null;
    const nu = i < n - 1 ? units[i + 1] : null;
    let onset;
    if (pu) onset = pu.kind === 'syl' ? boundary(pu, u).onset : onsetInitial(u.L);
    else if (prevCtx.mode === 'syl') onset = boundary(prevCtx.syl, u).onset;
    else if (prevCtx.mode === 'open') onset = onsetVoiced(u.L);
    else onset = onsetInitial(u.L);
    let coda;
    if (nu) coda = nu.kind === 'syl' ? boundary(u, nu).coda : codaFinal(u.T);
    else if (nextCtx.mode === 'syl') coda = boundary(u, nextCtx.syl).coda;
    else coda = codaFinal(u.T);
    onset = onset.slice();
    const v = nucleus(u, onset);
    groups.push([...onset, ...v, ...coda]);
  }
  return groups;
}

// ---------------------------------------------------------------------------------------------------------
// Public API

/**
 * Convert one note lyric to unified phonemes.
 * @param {string} lyric
 * @param {{prev?: string|null, next?: string|null, tone?: number, extensions?: any}} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], unknown?: boolean }}
 */
export function phonemize(lyric, ctx = {}) {
  const special = specialLyric(lyric);
  if (special) return special;
  const s = prepare(lyric);
  const { units } = tokenize(s);
  if (!units.length) return { phonemes: ['a'], unknown: true };
  const groups = pronounce(units, neighbor(ctx?.prev, 'prev'), neighbor(ctx?.next, 'next'));
  if (!groups.length) return { phonemes: ['a'], unknown: true };
  const out = { phonemes: groups.flat() };
  if (groups.length > 1) out.syllables = groups;
  return out;
}

const SPECIAL_TOKENS = new Set(['-', '+', '+~', '+*', 'R', 'r', 'br', 'breath', 'sil', 'pau', '息', 'SP', 'AP']);
const isSpecialToken = (t) => SPECIAL_TOKENS.has(t) || /^\+\d+$/.test(t) || /^\.[A-Za-z]/.test(t) || /^\[.*\]$/.test(t);

/**
 * Split pasted Korean text into per-note lyrics: one Hangul syllable per note (jamo sequences are composed,
 * romanized words are split into syllables). "quoted text" and [phoneme hints] stay whole.
 * @param {string} text @returns {string[]}
 */
export function splitLyrics(text) {
  const out = [];
  if (text == null) return out;
  const s = norm(text);
  const re = /"([^"]*)"|“([^”]*)”|(\[[^\]]*\])|(\S+?)(?=\s|"|“|\[|$)|(\S+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1] != null || m[2] != null) {
      const q = (m[1] ?? m[2]).trim();
      if (q) out.push(q);
    } else if (m[3] != null) {
      const prevEnd = m.index > 0 ? s[m.index - 1] : ' ';
      if (out.length && !/\s/.test(prevEnd)) out[out.length - 1] += m[3]; else out.push(m[3]);
    } else {
      const t = m[4] ?? m[5];
      if (isSpecialToken(t)) out.push(t);
      else splitWord(t, out);
    }
  }
  return out;
}

function splitWord(w, out) {
  let i = 0;
  while (i < w.length) {
    const cp = w.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    if (isSyllableCode(cp)) { out.push(ch); i++; continue; }
    if (isJamoChar(ch)) {
      let j = i;
      while (j < w.length && isJamoChar(w[j])) j++;
      const { units } = tokenize(w.slice(i, j));
      for (const u of units) if (u.src) out.push(u.src);
      i = j;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      let j = i;
      while (j < w.length && LATIN_CHAR.test(w[j])) j++;
      const word = w.slice(i, j);
      const r = parseRR(word);
      if (r.ok && r.units.length > 1) for (const u of r.units) out.push(u.src);
      else out.push(word.replace(/^[-']+|[-']+$/g, ''));
      i = j;
      continue;
    }
    if (/[\p{P}\p{S}]/u.test(ch)) { i += ch.length; continue; }
    if (/[぀-ヿ]|\p{Script=Han}/u.test(ch)) { out.push(ch); i += ch.length; continue; }
    let j = i + ch.length;
    while (j < w.length) {
      const c2 = String.fromCodePoint(w.codePointAt(j));
      if (isSyllableCode(c2.codePointAt(0)) || isJamoChar(c2) || /[A-Za-z\p{P}\p{S}\s぀-ヿ]|\p{Script=Han}/u.test(c2)) break;
      j += c2.length;
    }
    out.push(w.slice(i, j));
    i = j;
  }
}

/**
 * Likelihood (0..1) that a lyric is Korean: Hangul = 1, romanization with typical Korean spellings
 * (eo, eu, ae, ng, kk…) = 0.6, other valid romanization = 0.25, anything else 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  const s = stripLangTag(norm(lyric).trim());
  if (!s) return 0;
  if (HANGUL_RE.test(s)) return 1;
  if (/[぀-ヿ]|\p{Script=Han}/u.test(s)) return 0;
  if (!/^[A-Za-z'\-\s]+$/.test(s)) return 0;
  const tk = tokenize(stripToneSuffix(s));
  if (!tk.rrOk || !tk.units.some((u) => u.kind === 'syl')) return 0;
  return tk.rrDistinct ? 0.6 : 0.25;
}
