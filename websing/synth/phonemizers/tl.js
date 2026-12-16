// (1.1.10) websing: copied from Cantora src/synth/phonemizers/tl.js
// Filipino / Tagalog phonemizer (rule-based G2P for singing): Filipino spelling -> unified phoneme symbols
// (src/synth/phonemes.js). Filipino spelling is phonemic: letters are read one by one.
//
// Letters
//   vowels  a e i o u (pure vowels)
//   consonants b d g h k l m n p s t w y as written, ng ng (ngayon = ng a y o n, sinigang), r dx (tap);
//           loan letters c k (s before e / i), ch ch, f f, j jh, ñ ny, q k, v v, x k s, z z; ts ch (tsinelas)
//   mga = m a ng a, the particle ng = n a ng
// Glottal stops (q)
//   * between two written vowels (maaari = m a q a q a dx i, saan = s a q a n, tao = t a q o)
//   * after a hyphen before a vowel (pag-ibig = p a g q i b i g, mag-aral)
//   * at the end of a word written with a grave or circumflex accent (batà = b a t a q, punô = p u n o q) or
//     with a final hyphen (bata-)
//   * between a vowel-final and a vowel-initial word inside one lyric (ako ay); a lyric that starts with a
//     vowel starts softly (no q)
// Acute accents only mark stress and are ignored. Contractions: ako'y = a k o y, ikaw'y = i k a w i,
// dalawampu't = ... u t. Digits are spelled out in Tagalog (0 .. 999 999).

import { specialLyric, stripPrefix, result, syllabify, obstruentLiquid, splitWords, isRomaji } from './latin-common.js';
import { isVowel } from '../phonemes.js';

export const meta = { id: 'tl', name: 'Filipino (Tagalog)', native: 'Filipino' };

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['sero', 'isa', 'dalawa', 'tatlo', 'apat', 'lima', 'anim', 'pito', 'walo', 'siyam'];
const TEENS = ['sampu', 'labing-isa', 'labindalawa', 'labintatlo', 'labing-apat', 'labinlima', 'labing-anim',
  'labimpito', 'labingwalo', 'labinsiyam'];
const TENS = ['', '', 'dalawampu', 'tatlumpu', 'apatnapu', 'limampu', 'animnapu', 'pitumpu', 'walumpu', 'siyamnapu'];

/** Tagalog linker: isa -> isang, siyam -> siyam na, apat -> apat na. */
function linked(word) {
  if (/[aeiou]$/.test(word)) return `${word}ng`;
  if (/n$/.test(word)) return `${word}g`;
  return `${word} na`;
}

function below100(n) {
  if (n < 10) return UNITS[n];
  if (n < 20) return TEENS[n - 10];
  const t = Math.floor(n / 10), u = n % 10;
  return u ? `${TENS[t]}'t ${UNITS[u]}` : TENS[t];
}

function below1000(n) {
  if (n < 100) return below100(n);
  const h = Math.floor(n / 100), r = n % 100;
  let head;
  if (h === 1) head = 'sandaan';
  else {
    const l = linked(UNITS[h]);
    head = / na$/.test(l) ? `${l} raan` : `${l} daan`;
  }
  return r ? `${head} at ${below100(r)}` : head;
}

/**
 * Spell a run of digits in Tagalog (0 … 999 999; longer runs or leading zeros digit by digit).
 * @param {string|number} digits @returns {string}
 */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/\D/g, '');
  if (!s) return '';
  if (s.length > 6 || (s.length > 1 && s[0] === '0')) return [...s].map((d) => UNITS[+d]).join(' ');
  const n = parseInt(s, 10);
  if (n < 1000) return below1000(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  const head = th === 1 ? 'sanlibo' : `${linked(below1000(th))} libo`;
  return r ? `${head} at ${below1000(r)}` : head;
}

// ---------------------------------------------------------------------------------------------------------
// G2P

const SIMPLE = { b: 'b', d: 'd', f: 'f', g: 'g', h: 'h', j: 'jh', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', q: 'k',
  r: 'dx', s: 's', t: 't', v: 'v', w: 'w', y: 'y', z: 'z', 'ñ': 'ny' };
const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const FRONT = new Set(['e', 'i']);
const GRAVE = 0x300, CIRCUMFLEX = 0x302, TILDE = 0x303; // grave / circumflex: final glottal stop; tilde: ñ
const isMark = (ch) => /\p{M}/u.test(ch);

/**
 * Prepare one word: strip accents (remembering a final glottal accent or hyphen), lower case.
 * @returns {{ w: string, finalQ: boolean }}
 */
function clean(word) {
  const nfd = word.normalize('NFD');
  const lastVowel = /[aeiou]\p{M}*-?$/iu.exec(nfd);
  const finalQ = /-$/.test(word)
    || (!!lastVowel && [...lastVowel[0]].some((ch) => ch.codePointAt(0) === GRAVE || ch.codePointAt(0) === CIRCUMFLEX));
  let w = '';
  for (const ch of nfd) {
    if (!isMark(ch)) w += ch;
    else if (ch.codePointAt(0) === TILDE && /[nN]$/.test(w)) w += ch; // keep the tilde of ñ
  }
  return { w: w.normalize('NFC').toLowerCase().replace(/-+$/, ''), finalQ };
}

/**
 * One word -> phonemes.
 * @param {string} word lower case, may contain inner hyphens @returns {string[]}
 */
function g2pWord(word) {
  const { w, finalQ } = clean(word);
  if (w === 'mga') return ['m', 'a', 'ng', 'a'];
  if (w === 'ng') return ['n', 'a', 'ng'];
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i], c1 = w[i + 1] || '';
    if (VOWELS.has(c)) {
      const prev = out[out.length - 1];
      if (prev && isVowel(prev)) out.push('q'); // maaari, saan, tao
      out.push(c);
      continue;
    }
    if (c === '-') {
      if (VOWELS.has(c1) && out.length) out.push('q'); // pag-ibig
      continue;
    }
    if (c === 'n' && c1 === 'g') { out.push('ng'); i++; continue; }
    if (c === 'c') {
      if (c1 === 'h') { out.push('ch'); i++; continue; }
      out.push(FRONT.has(c1) ? 's' : 'k');
      continue;
    }
    if (c === 't' && c1 === 's') { out.push('ch'); i++; continue; }
    if (c === 'x') { out.push('k', 's'); continue; }
    if (c === 'l' && c1 === 'l') { out.push('l', 'y'); i++; continue; } // Spanish ll: kalye / caballero
    if (Object.prototype.hasOwnProperty.call(SIMPLE, c)) {
      const p = SIMPLE[c];
      if (out[out.length - 1] !== p || isVowel(p)) out.push(p);
    }
  }
  if (finalQ && out.length && isVowel(out[out.length - 1])) out.push('q');
  return out;
}

function prepare(text) {
  let s = stripPrefix(String(text ?? '').normalize('NFC'), ['tl', 'fil', 'tgl']);
  s = s.replace(/[’‘ʼ`´]/g, "'").replace(/[‐‑‒]/g, '-');
  s = s.replace(/w'y\b/gi, 'wi').replace(/'y\b/gi, 'y').replace(/'t\b/gi, 't'); // ikaw'y, ako'y, dalawampu't
  s = s.replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1').replace(/\d+/g, (d) => ` ${spellNumber(d)} `);
  const out = [];
  for (const tok of s.split(/[^\p{L}\p{M}'-]+/u)) {
    const t = tok.replace(/^['-]+/, '').replace(/'/g, '');
    if (/\p{L}/u.test(t)) out.push(t);
  }
  return out;
}

/** Filipino onsets inside a word: one consonant, or obstruent + l / r / w / y (loanwords: pro-blema, kwen-to). */
const cluster = (a, b) => obstruentLiquid(a, b) && a !== 'q';

/**
 * Convert one note's lyric (normally one Filipino word, possibly several) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && !(typeof lyric === 'number' && Number.isFinite(lyric))) return { phonemes: [] };
    const special = specialLyric(lyric);
    if (special) return special;
    const ph = [];
    for (const w of prepare(String(lyric))) {
      const p = g2pWord(w);
      if (!p.length) continue;
      // ako ay: a glottal stop between a vowel-final and a vowel-initial word
      if (ph.length && isVowel(ph[ph.length - 1]) && isVowel(p[0])) ph.push('q');
      ph.push(...p);
    }
    return result(syllabify(ph, cluster));
  } catch {
    return { phonemes: [] };
  }
}

function syllableCount(word) {
  return prepare(word).reduce((n, w) => n + g2pWord(w).filter(isVowel).length, 0);
}

/**
 * Split pasted Filipino text into one lyric per note: whole words; a word hyphenated into syllables ("ma-hal")
 * becomes the word plus '-' extension notes; reduplications (araw-araw) are separate notes; words whose hyphen
 * marks a glottal stop (pag-ibig, mag-aral) stay one note.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  return splitWords(text, opts, syllableCount, {
    keepHyphen: (parts) => parts.slice(1).some((p) => /^[aeiouáéíóúàèìòùâêîôû]/i.test(p)) && parts.some((p) => syllableCount(p) > 1),
  });
}

// ---------------------------------------------------------------------------------------------------------
// score

/** Filipino words that other languages do not have */
const TL_STRONG = new Set(`
mga ikaw mahal mahalin minamahal hindi salamat ibig pag-ibig pagibig kailanman ngayon bakit lahat kahit dahil
naman lamang talaga sinta natin namin akin iyo iyong aking kaniya kanya walang mayroon meron gusto maganda
ganito ganyan ganoon paano kailan habang buhay araw bituin langit ulan hangin dagat pangarap paalam magandang umaga
gabi-gabi pusong sayo sa'yo kitang tayong ating kanila nila nyo ninyo puso'y mundo'y ikaw'y ako'y
`.split(/\s+/).filter(Boolean));
/** very frequent Filipino words that are also pinyin / jyutping / romanized Korean syllables: they only win as
 * the fallback language or together with another Filipino word */
const TL_MEDIUM = new Set(['ang', 'ng', 'mong']);
/** Filipino words that are also romaji / Spanish / Italian syllables (only count together with a strong word) */
const TL_WEAK = new Set(`
sa na ka ko mo ako kita at ay po oo din rin ba nga pa si ni kay ito puso gabi sana ano sino tayo kayo sila siya wala
ama ina mata isa lang
`.split(/\s+/).filter(Boolean));
const FOREIGN_RE = /[cfjqvxz]|th|sh|ph|ck|ee|oo|ou|ea|ll|tt|ss|ff|rr|[àâäçèêëîïôöùûüãõœæßñ]/;

function wordScore(w) {
  if (TL_STRONG.has(w)) return isRomaji(w) ? 0.6 : 0.9; // naman, hindi, sayo are also romaji
  if (TL_MEDIUM.has(w)) return 0.6;
  if (TL_WEAK.has(w)) return 0.35;
  if (FOREIGN_RE.test(w)) return 0.02;
  if (/^ng[aeiou]/.test(w) || /^mag|^nag|^pag|^ka.+an$/.test(w)) return 0.4;
  return 0.15;
}

/**
 * Likelihood (0..1) that a lyric is Filipino: frequent Filipino-only words (mga, ikaw, mahal …) 0.9, ang / ng 0.6;
 * words shared with other languages (sa, ko, kita, ako …) 0.35 alone but they lift a line with a Filipino-only
 * word (mahal kita); other Latin words <= 0.4; other scripts 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return 0;
    const raw = String(lyric).normalize('NFC').trim();
    if (!raw || /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]/u.test(raw)) return 0;
    const ws = stripPrefix(raw, ['tl', 'fil', 'tgl']).toLowerCase().replace(/[’‘ʼ`´]/g, "'")
      .split(/[^\p{L}\p{M}'-]+/u).map((w) => w.replace(/^['-]+|['-]+$/g, '')).filter((w) => /\p{L}/u.test(w))
      .map((w) => w.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC'));
    if (!ws.length) return 0;
    let total = 0, strong = 0, weak = 0, foreign = 0;
    for (const w of ws) {
      const v = wordScore(w);
      total += v;
      if (v >= 0.6) strong++;
      else if (v >= 0.35 && TL_WEAK.has(w)) weak++;
      if (v <= 0.02) foreign++;
    }
    let sc = total / ws.length;
    if (ws.length > 1 && strong && !foreign) sc = Math.max(sc, 0.6 + 0.3 * ((strong + weak / 2) / ws.length));
    return Math.max(0, Math.min(1, sc));
  } catch {
    return 0;
  }
}
