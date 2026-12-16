// (1.1.10) websing: copied from Cantora src/synth/phonemizers/vi.js
// Vietnamese phonemizer (rule-based G2P for singing): Vietnamese (quốc ngữ) spelling -> unified phoneme symbols
// (src/synth/phonemes.js). Every written word is one syllable; one syllable per note.
//
// Syllable = onset + (medial w) + nucleus + (coda), parsed from the spelling:
//   onsets   b b, c / k / q k, ch ch, d / gi z, đ d, g / gh g, h h, kh x, l l, m m, n n, ng / ngh ng, nh ny,
//            p p, ph f, r zr, s sr, t t, th t_h, tr tr, v v, x s (the standard singing pronunciation that keeps
//            d / gi / r, s / x and ch / tr apart); qu = k + w; vowel-initial syllables have no onset
//   medial   o before a ă e (hoa = h w a, xoè), u before â ê y ơ (khuya = x w i ax, huế = h w e, thuở)
//   nuclei   a / ă a, â ax, e eh, ê e, i / y i, o ao, ô o, ơ ex, u u, ư ux; diphthongs iê / yê i e, ia / ya i ax,
//            uô u o, ua u ax, ươ ux ex, ưa ux ax
//   codas    c / ch k, m m, n n, ng / nh ng, p p, t t (unreleased in speech, sung as the plain stops); a and ê take
//            a y glide before nh / ch (anh = a y ng, ếch = e y k) so anh ≠ ang; final i / y -> y, o / u -> w
//            (tai, tay, cao, sau, yêu = i e w)
// Tones are read from the marks and reported per syllable in result.tones (they do not change the phonemes):
//   1 ngang (no mark), 2 huyền (à), 3 sắc (á), 4 hỏi (ả), 5 ngã (ã), 6 nặng (ạ); a trailing digit 1-6 also sets the
//   tone of an unmarked syllable (anh1). Words that are not Vietnamese syllables are read letter by letter.

import { specialLyric, stripPrefix, result, splitWords } from './latin-common.js';

export const meta = { id: 'vi', name: 'Vietnamese', native: 'Tiếng Việt' };

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function below100(n, inside) {
  if (n < 10) return inside ? `linh ${UNITS[n]}` : UNITS[n];
  const t = Math.floor(n / 10), u = n % 10;
  const head = t === 1 ? 'mười' : `${UNITS[t]} mươi`;
  if (!u) return head;
  let tail = UNITS[u];
  if (u === 1 && t > 1) tail = 'mốt';
  else if (u === 5) tail = 'lăm';
  return `${head} ${tail}`;
}

function below1000(n, inside) {
  if (n < 100) return inside && n ? `không trăm ${below100(n, true)}` : below100(n, false);
  const h = Math.floor(n / 100), r = n % 100;
  return r ? `${UNITS[h]} trăm ${below100(r, true)}` : `${UNITS[h]} trăm`;
}

/**
 * Spell a run of digits in Vietnamese (0 … 999 999; longer runs or leading zeros digit by digit).
 * @param {string|number} digits @returns {string}
 */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/\D/g, '');
  if (!s) return '';
  if (s.length > 6 || (s.length > 1 && s[0] === '0')) return [...s].map((d) => UNITS[+d]).join(' ');
  const n = parseInt(s, 10);
  if (n < 1000) return below1000(n, false);
  const th = Math.floor(n / 1000), r = n % 1000;
  const head = `${below1000(th, false)} nghìn`;
  return r ? `${head} ${below1000(r, true)}` : head;
}

// ---------------------------------------------------------------------------------------------------------
// Tones

const cp = (n) => String.fromCharCode(n);
/** combining tone marks (NFD): grave huyền, acute sắc, hook hỏi, tilde ngã, dot below nặng */
const TONE_MARK = { [cp(0x300)]: 2, [cp(0x301)]: 3, [cp(0x309)]: 4, [cp(0x303)]: 5, [cp(0x323)]: 6 };

/** Split a word into its toneless spelling (NFC, lower case) and tone (1-6). */
export function splitTone(word) {
  let tone = 0;
  let base = '';
  for (const ch of String(word).normalize('NFD')) {
    if (Object.prototype.hasOwnProperty.call(TONE_MARK, ch)) { tone = TONE_MARK[ch]; continue; }
    base += ch;
  }
  base = base.normalize('NFC').toLowerCase();
  const m = /^(.*\D)([1-6])$/.exec(base);
  if (m) { base = m[1]; if (!tone) tone = +m[2]; }
  return { base, tone: tone || 1 };
}

// ---------------------------------------------------------------------------------------------------------
// Syllable parsing

const ONSETS = ['ngh', 'ng', 'nh', 'ch', 'gh', 'gi', 'kh', 'ph', 'th', 'tr', 'qu', 'b', 'c', 'd', 'đ', 'g', 'h', 'k',
  'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'x'];
const ONSET_PH = { ngh: ['ng'], ng: ['ng'], nh: ['ny'], ch: ['ch'], gh: ['g'], gi: ['z'], kh: ['x'], ph: ['f'], th: ['t_h'],
  tr: ['tr'], qu: ['k'], b: ['b'], c: ['k'], d: ['z'], 'đ': ['d'], g: ['g'], h: ['h'], k: ['k'], l: ['l'], m: ['m'],
  n: ['n'], p: ['p'], r: ['zr'], s: ['sr'], t: ['t'], v: ['v'], x: ['s'] };
const VOWEL_LETTERS = 'aăâeêioôơuưy';
const isVowelLetter = (c) => !!c && VOWEL_LETTERS.includes(c);
const NUCLEUS = {
  a: ['a'], 'ă': ['a'], 'â': ['ax'], e: ['eh'], 'ê': ['e'], i: ['i'], y: ['i'], o: ['ao'], 'ô': ['o'], 'ơ': ['ex'],
  u: ['u'], 'ư': ['ux'],
  'iê': ['i', 'e'], 'yê': ['i', 'e'], ia: ['i', 'ax'], ya: ['i', 'ax'], 'uô': ['u', 'o'], ua: ['u', 'ax'],
  'ươ': ['ux', 'ex'], 'ưa': ['ux', 'ax'], oo: ['ao'], 'ôô': ['o'],
  // common typing variants of ươ
  'ưo': ['ux', 'ex'], 'uơ': ['ux', 'ex'], uo: ['u', 'o'],
};
const CODA_PH = { c: 'k', ch: 'k', m: 'm', n: 'n', ng: 'ng', nh: 'ng', p: 'p', t: 't' };

/**
 * Parse one toneless lower-case syllable.
 * @param {string} s
 * @returns {{ onset: string, medial: boolean, nucleus: string, glide: string, coda: string, phonemes: string[] } | null}
 */
export function parseSyllable(s) {
  if (!s || !/^[a-zđăâêôơư]+$/.test(s)) return null;
  let onset = '';
  for (const o of ONSETS) if (s.startsWith(o)) { onset = o; break; }
  let rest = s.slice(onset.length);
  if (onset === 'gi') {
    if (!rest || !isVowelLetter(rest[0])) rest = 'i' + rest; // gì, gìn: the i is the vowel
    else if (rest[0] === 'ê') rest = 'i' + rest; // giêng, giết: gi + iê
  }
  if (!rest || !isVowelLetter(rest[0])) return null;
  let coda = '';
  const cm = /(ch|nh|ng|c|m|n|p|t)$/.exec(rest);
  if (cm) { coda = cm[1]; rest = rest.slice(0, -coda.length); }
  if (!rest || ![...rest].every(isVowelLetter)) return null;
  let medial = onset === 'qu';
  if (!medial && rest.length > 1) {
    if (rest[0] === 'o' && 'aăe'.includes(rest[1])) { medial = true; rest = rest.slice(1); }
    else if (rest[0] === 'u' && 'âêyơ'.includes(rest[1])) { medial = true; rest = rest.slice(1); }
  }
  // final i / y and o / u of an open syllable are off-glides (tai, tay, cao, sau, yêu, người), except in the
  // nuclei that end in those letters (oo, uo)
  let glide = '';
  if (!coda && rest.length > 1 && !Object.prototype.hasOwnProperty.call(NUCLEUS, rest)) {
    const last = rest[rest.length - 1];
    if (last === 'i' || last === 'y') { glide = 'y'; rest = rest.slice(0, -1); }
    else if (last === 'o' || last === 'u') { glide = 'w'; rest = rest.slice(0, -1); }
  }
  const nuc = Object.prototype.hasOwnProperty.call(NUCLEUS, rest) ? NUCLEUS[rest] : null;
  if (!nuc) return null;
  if (coda === 'ch' || coda === 'nh') {
    if (!['a', 'ê', 'i', 'y'].includes(rest)) return null; // ch / nh only end a / ê / i syllables
  }
  const ph = [...(ONSET_PH[onset] || [])];
  if (medial) ph.push('w');
  ph.push(...nuc);
  if (glide) ph.push(glide);
  if (coda) {
    if ((coda === 'nh' || coda === 'ch') && (rest === 'a' || rest === 'ê')) ph.push('y');
    ph.push(CODA_PH[coda]);
  }
  return { onset, medial, nucleus: rest, glide, coda, phonemes: ph };
}

/** Not a Vietnamese syllable (a loanword, an English word): letter by letter. */
function letters(s) {
  const out = [];
  const LETTER = { a: 'a', 'ă': 'a', 'â': 'ax', b: 'b', c: 'k', d: 'z', 'đ': 'd', e: 'eh', 'ê': 'e', f: 'f', g: 'g',
    h: 'h', i: 'i', j: 'z', k: 'k', l: 'l', m: 'm', n: 'n', o: 'ao', 'ô': 'o', 'ơ': 'ex', p: 'p', q: 'k', r: 'zr',
    s: 'sr', t: 't', u: 'u', 'ư': 'ux', v: 'v', w: 'w', x: 's', y: 'i', z: 'z' };
  for (const ch of s) if (LETTER[ch]) out.push(LETTER[ch]);
  return out;
}

const FOLD = { 'ä': 'a', 'å': 'a', 'ë': 'e', 'ï': 'i', 'ö': 'o', 'ü': 'u', 'ç': 'c', 'ñ': 'n', 'ð': 'đ', 'ı': 'i' };

function prepare(text) {
  const s = stripPrefix(String(text ?? '').normalize('NFC'), ['vi', 'vie'])
    .replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1')
    .replace(/(^|[^\p{L}\d])(\d+)/gu, (m, a, d) => `${a} ${spellNumber(d)} `); // not tone digits (anh1)
  return s.split(/[^\p{L}\p{M}\d]+/u).filter((w) => /\p{L}/u.test(w));
}

/**
 * Convert one note's lyric (normally one Vietnamese syllable, possibly several) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], tones?: number[], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && !(typeof lyric === 'number' && Number.isFinite(lyric))) return { phonemes: [] };
    const special = specialLyric(lyric);
    if (special) return special;
    const ws = prepare(String(lyric));
    if (!ws.length) return { phonemes: [] };
    const groups = [];
    const tones = [];
    let parsed = 0;
    for (const w of ws) {
      const { base, tone } = splitTone(w);
      const b = [...base].map((ch) => FOLD[ch] || ch).join('');
      const syl = parseSyllable(b);
      if (syl) { parsed++; groups.push(syl.phonemes); tones.push(tone); continue; }
      const l = letters(b);
      if (l.length) { groups.push(l); tones.push(tone); }
    }
    if (!parsed) return { phonemes: [] }; // not Vietnamese at all: let the caller try other rules
    const res = result(groups);
    if (res.phonemes.length) res.tones = tones;
    return res;
  } catch {
    return { phonemes: [] };
  }
}

/**
 * Split pasted Vietnamese text into one lyric per note: one syllable (written word) per note; hyphenated words
 * (Hà-Nội) are split too. Rests, breaths, extension marks and raw phonemes are kept.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  return splitWords(text, opts, () => 1, { perSyllable: true });
}

// ---------------------------------------------------------------------------------------------------------
// score

/** frequent Vietnamese words written only with marks other languages also use (unmarked words stay generic) */
const VI_WORDS = new Set(`
yêu tình không và có tôi mình còn lòng mãi bên trên nhiên tiên tiền hôn ôm chào cô ông bà nhà vì thì gì mà
hết cùng rơi biết nhìn nhé thương buồn người đêm ngày môi sông biển trời nào đâu về
`.split(/\s+/).filter(Boolean));
// (decomposed) letters / mark combinations no other supported language writes: đ, the horn of ơ ư, the hỏi /
// nặng marks, a tone mark stacked on â ê ô ă, a tilde on e i u y, ỳ
const VI_LETTER_RE = new RegExp(`[đĐ${cp(0x31b)}${cp(0x309)}${cp(0x323)}]|[${cp(0x302)}${cp(0x306)}]`
  + `[${cp(0x300)}${cp(0x301)}${cp(0x303)}]|[eiuyEIUY]${cp(0x303)}|[yY]${cp(0x300)}`);

function wordScore(w) {
  const nfd = w.normalize('NFD');
  if (VI_LETTER_RE.test(nfd)) return 1;
  if (nfd.includes(cp(0x306))) return 0.95; // ă (also Romanian, which is not supported)
  const low = w.toLowerCase();
  if (VI_WORDS.has(low)) return 0.98; // above the French / Italian / Portuguese scores of ô à ã words
  const { base } = splitTone(low);
  const syl = parseSyllable(base);
  if (!syl) return 0;
  const marked = /\p{M}/u.test(nfd);
  if (!marked) return 0.15;
  // a marked syllable built the Vietnamese way (nh / ng / kh / tr onsets, nh / ng / ch codas, diphthongs)
  const typical = /^(?:ng|ngh|nh|kh|tr|gi|đ)$/.test(syl.onset) || /^(?:nh|ng|ch)$/.test(syl.coda)
    || syl.nucleus.length > 1 || syl.medial || !!syl.glide;
  return typical ? 0.9 : 0.3;
}

/**
 * Likelihood (0..1) that a lyric is Vietnamese: ơ ư đ ă, hỏi / nặng marks and stacked marks (ầ ố ữ …) = 1,
 * frequent words 0.98, marked syllables of Vietnamese shape 0.9, other valid unmarked syllables 0.15,
 * anything that is not a Vietnamese syllable 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return 0;
    const raw = String(lyric).normalize('NFC').trim();
    if (!raw || /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]/u.test(raw)) return 0;
    const ws = stripPrefix(raw, ['vi', 'vie']).split(/[^\p{L}\p{M}\d]+/u).filter((w) => /\p{L}/u.test(w));
    if (!ws.length) return 0;
    let total = 0, strong = 0, invalid = 0;
    for (const w of ws) {
      const v = wordScore(w);
      total += v;
      if (v >= 0.9) strong++;
      if (v === 0) invalid++;
    }
    let sc = total / ws.length;
    // a line of valid syllables with at least one clearly Vietnamese word (anh yêu em)
    if (ws.length > 1 && strong && !invalid) sc = Math.max(sc, 0.7 + 0.28 * (strong / ws.length));
    return Math.max(0, Math.min(1, sc));
  } catch {
    return 0;
  }
}
