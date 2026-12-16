// (1.1.10) websing: copied from Cantora src/synth/phonemizers/tr.js
// Turkish phonemizer (rule-based G2P for singing): Turkish spelling -> unified phoneme symbols
// (src/synth/phonemes.js). Turkish spelling is phonemic, so this is mostly a letter table.
//
// Letters
//   vowels  a a, e e, ı ux, i i, o o, ö oe, u u, ü ue; â î û (circumflex) are a i u and soften a k / g / l
//           before them (kâr = k y a dx, lâle = l y a l e)
//   consonants b d f g h k l m n p s t v y z as written, c jh, ç ch, ş sh, j zh, r dx; loan letters q k, w v,
//           x k s
//   ğ       (yumuşak g) is not a consonant of its own: after a front vowel (e i ö ü) it is a y glide (değil =
//           d e y i l, öğretmen = oe y dx e t m e n); after a back vowel it only lengthens / links the vowels and
//           is not sung (dağ = d a, ağaç = a a ch, soğuk = s o u k)
//   n before k / g -> ng (renk = dx e ng k)
// Upper-case I is ı and İ is i (Turkish casing); apostrophes before suffixes are ignored (İstanbul'da).
// Several words in one lyric are sung as written in a row. Digits are spelled out (0 .. 999 999).

import { specialLyric, stripPrefix, result, syllabify, splitWords, words as toWords, isRomaji } from './latin-common.js';
import { isVowel } from '../phonemes.js';

export const meta = { id: 'tr', name: 'Turkish', native: 'Türkçe' };

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];

function below1000(n) {
  const parts = [];
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10;
  if (h) parts.push(h === 1 ? 'yüz' : `${UNITS[h]} yüz`);
  if (t) parts.push(TENS[t]);
  if (u || !parts.length) parts.push(UNITS[u]);
  return parts.join(' ');
}

/**
 * Spell a run of digits in Turkish (0 … 999 999; longer runs or leading zeros digit by digit).
 * @param {string|number} digits @returns {string}
 */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/\D/g, '');
  if (!s) return '';
  if (s.length > 6 || (s.length > 1 && s[0] === '0')) return [...s].map((d) => UNITS[+d]).join(' ');
  const n = parseInt(s, 10);
  if (n < 1000) return below1000(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  const head = th === 1 ? 'bin' : `${below1000(th)} bin`;
  return r ? `${head} ${below1000(r)}` : head;
}

// ---------------------------------------------------------------------------------------------------------
// G2P

const VOWEL = { a: 'a', e: 'e', 'ı': 'ux', i: 'i', o: 'o', 'ö': 'oe', u: 'u', 'ü': 'ue', 'â': 'a', 'î': 'i', 'û': 'u' };
const FRONT = new Set(['e', 'i', 'ö', 'ü', 'î']);
const CONS = { b: 'b', c: 'jh', 'ç': 'ch', d: 'd', f: 'f', g: 'g', h: 'h', j: 'zh', k: 'k', l: 'l', m: 'm', n: 'n',
  p: 'p', r: 'dx', s: 's', 'ş': 'sh', t: 't', v: 'v', y: 'y', z: 'z', q: 'k', w: 'v' };
const FOLD = { 'à': 'a', 'á': 'a', 'ä': 'a', 'ã': 'a', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i',
  'ï': 'i', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ù': 'u', 'ú': 'u', 'ñ': 'n', 'ß': 'ss', 'ș': 'ş', 'ţ': 't', 'ț': 't', 'ǧ': 'ğ' };

const DOTTED_I_RE = new RegExp('i' + String.fromCharCode(0x307), 'g'); // i + combining dot above
/** Turkish lower case (I -> ı, İ -> i). */
export function lowerTr(s) {
  return String(s).replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase().replace(DOTTED_I_RE, 'i');
}

/**
 * One lower-case Turkish word -> phonemes.
 * @param {string} word @returns {string[]}
 */
function g2pWord(word) {
  const s = [...word].map((ch) => (Object.prototype.hasOwnProperty.call(FOLD, ch) ? FOLD[ch] : ch)).join('');
  const out = [];
  let lastVowel = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i], nx = s[i + 1] || '';
    if (Object.prototype.hasOwnProperty.call(VOWEL, c)) {
      if (c === 'â' || c === 'û') {
        const prev = out[out.length - 1];
        if (prev === 'k' || prev === 'g' || prev === 'l') out.push('y');
      }
      out.push(VOWEL[c]);
      lastVowel = c;
      continue;
    }
    if (c === 'ğ') {
      // after a front vowel a y glide; after a back vowel silent (the vowel is long / linked)
      if (lastVowel && FRONT.has(lastVowel) && out.length && isVowel(out[out.length - 1])) out.push('y');
      continue;
    }
    if (c === 'x') { out.push('k', 's'); continue; }
    if (Object.prototype.hasOwnProperty.call(CONS, c)) {
      let p = CONS[c];
      if (c === 'n' && (nx === 'k' || nx === 'g')) p = 'ng';
      out.push(p);
    }
  }
  return out;
}

const prepare = (s) => toWords(stripPrefix(s, ['tr', 'tur']), { lower: lowerTr, spell: spellNumber });

/** Turkish onsets have one consonant (loanword clusters word-initially only). */
const noCluster = () => false;

/**
 * Convert one note's lyric (normally one Turkish word, possibly several) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && !(typeof lyric === 'number' && Number.isFinite(lyric))) return { phonemes: [] };
    const special = specialLyric(lyric);
    if (special) return special;
    const groups = [];
    for (const w of prepare(String(lyric))) groups.push(...syllabify(g2pWord(w), noCluster));
    return result(groups);
  } catch {
    return { phonemes: [] };
  }
}

/** Number of syllables (vowels) of a word. */
function syllableCount(word) {
  return prepare(word).reduce((n, w) => n + g2pWord(w).filter(isVowel).length, 0);
}

/**
 * Split pasted Turkish text into one lyric per note: whole words; a word hyphenated into syllables ("se-vi-yo-rum")
 * becomes the word plus '-' extension notes. Rests, breaths, extension marks and raw phonemes are kept.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  return splitWords(text, opts, syllableCount);
}

// ---------------------------------------------------------------------------------------------------------
// score

/** frequent Turkish words without ı ğ ş (that are not also words of the other supported languages) */
const TR_WORDS = new Set(`
beni sevgi sevgili sevgilim seviyorum seviyor sevda sevdim gidiyorum gidiyor gibi kadar icin için yok nasil
simdi gece gecenin gün günler dünya güzel gönül gönlüm yürek gözler gözlerin gözlerim gözüm söz sözler bütün büyük
üzgün öyle ölüm ölürüm gül gülüm cânım hasret özledim özlem kalbim kalbin yine yeniden bende onu bunu neden niye
hiç degil hep herkes fakat çünkü bugün dün sevmek sevmeyi bilmem biliyorum istiyorum yalniz hayat mutlu mutluluk
`.split(/\s+/).filter(Boolean));
/** frequent Turkish words that are also words elsewhere (seni: Italian): below the other languages' own words */
const TR_SHARED = new Set(['seni']);
const TR_LETTER_RE = /[ığş]/;
const FOREIGN_RE = /[qwx]|th|ph|ch|sh|sch|ck|ee|oo|ou|ea|ei|ie|au|eu|tz|ß|[äàâáèéêëìíïòóôõùúûñãœæ]/;
const FRONT_V = /[eiöü]/, BACK_V = /[aıou]/;

function wordScore(w) {
  if (TR_LETTER_RE.test(w)) return /[ı]/.test(w) || /ğ/.test(w) ? 1 : 0.95;
  // listed words with ö / ü / ç must beat the German / French / Portuguese scores those letters get
  if (TR_WORDS.has(w)) return /[öüç]/.test(w) ? 0.97 : isRomaji(w) ? 0.6 : 0.9; // onu, gibi, beni are also romaji
  if (TR_SHARED.has(w)) return 0.6;
  if (FOREIGN_RE.test(w)) return 0.02;
  const harmony = !(FRONT_V.test(w) && BACK_V.test(w));
  if (/[öüç]/.test(w) && harmony && !/[^aeıioöuü]{3}/.test(w)) return 0.55; // güzel, gönül: Turkish shape
  return harmony ? 0.15 : 0.08;
}

/**
 * Likelihood (0..1) that a lyric is Turkish: ı ğ = 1, ş 0.95, frequent Turkish words 0.9 (0.97 with ö ü ç),
 * other ö / ü / ç words with vowel harmony 0.55, other Latin words <= 0.15, other scripts 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return 0;
    const raw = String(lyric).normalize('NFC').trim();
    if (!raw || /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]/u.test(raw)) return 0;
    const ws = toWords(stripPrefix(raw, ['tr', 'tur']), { lower: lowerTr });
    if (!ws.length) return 0;
    let total = 0, strong = 0;
    for (const w of ws) {
      const v = wordScore(w);
      total += v;
      if (v >= 0.9) strong++;
    }
    let sc = total / ws.length;
    if (ws.length > 1 && strong) sc = Math.max(sc, 0.6 + 0.3 * (strong / ws.length));
    return Math.max(0, Math.min(1, sc));
  } catch {
    return 0;
  }
}
