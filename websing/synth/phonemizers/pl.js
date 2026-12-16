// (1.1.10) websing: copied from Cantora src/synth/phonemizers/pl.js
// Polish phonemizer (rule-based G2P for singing): Polish spelling -> unified phoneme symbols (src/synth/phonemes.js).
//
// Letters
//   vowels  a a, e eh, i i, o ao, u / ó u, y ix; ą / ę are nasal: before a stop or affricate the vowel takes the
//           homorganic nasal (ząb = z ao m p, ręka = rr eh ng k a, piszę ... kąt = k ao n t, będzie = b eh n jy eh),
//           before l / ł they lose the nasal (wziął = v zy ao w, zaczęli), at the end of a word ą = ao w and
//           ę = eh (idę = i d eh), elsewhere ao w / eh w (wąs = v ao w s, węże)
//   consonants b d f g k l m n p t as written, c ts, ch / h x, cz ch, dz dz, dż jh, dź jy, sz sh, rz / ż zh,
//           ś sy, ź zy, ć cy, ń ny, ł w, w v, j y, r rr (dx between two vowels), q k, v v, x k s;
//           n before k / g -> ng (bank)
//   i       after s z c n dz it only softens them before a vowel (siano = sy a n ao, nie = ny eh, dzień = jy eh ny)
//           and is the vowel i otherwise (si = sy i, nic = ny i ts); after any other consonant i + vowel is a
//           y glide (pies = p y eh s, miasto = m y a s t ao)
// Voicing
//   * final devoicing (chleb = x l eh p, krew = k rr eh f, też = t eh sh) unless the next word (in the lyric or
//     ctx.next) starts with a voiced obstruent
//   * regressive assimilation inside obstruent clusters (wódka = v u t k a, prośba = p rr ao zy b a); w and rz
//     do not voice the consonant before them and are devoiced after a voiceless one (kwiat = k f y a t,
//     przy = p sh ix, twój = t f u y)
//   * the one-letter prepositions w / z join the next word (w domu = v d ao m u, z tobą = s t ao b ao w)
// Several words in one lyric are sung as written in a row. Digits are spelled out (0 .. 999 999).

import { isVowel } from '../phonemes.js';
import { specialLyric, stripPrefix, result, syllabify, obstruentLiquid, splitWords, words as toWords, isRomaji } from './latin-common.js';

export const meta = { id: 'pl', name: 'Polish', native: 'Polski' };

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['zero', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem', 'osiem', 'dziewięć', 'dziesięć',
  'jedenaście', 'dwanaście', 'trzynaście', 'czternaście', 'piętnaście', 'szesnaście', 'siedemnaście', 'osiemnaście',
  'dziewiętnaście'];
const TENS = ['', '', 'dwadzieścia', 'trzydzieści', 'czterdzieści', 'pięćdziesiąt', 'sześćdziesiąt', 'siedemdziesiąt',
  'osiemdziesiąt', 'dziewięćdziesiąt'];
const HUNDREDS = ['', 'sto', 'dwieście', 'trzysta', 'czterysta', 'pięćset', 'sześćset', 'siedemset', 'osiemset',
  'dziewięćset'];

function below1000(n) {
  const parts = [];
  if (n >= 100) parts.push(HUNDREDS[Math.floor(n / 100)]);
  const r = n % 100;
  if (r >= 20) {
    parts.push(TENS[Math.floor(r / 10)]);
    if (r % 10) parts.push(UNITS[r % 10]);
  } else if (r || !parts.length) {
    parts.push(UNITS[r]);
  }
  return parts.join(' ');
}

/**
 * Spell a run of digits in Polish (0 … 999 999; longer runs or leading zeros digit by digit).
 * @param {string|number} digits @returns {string}
 */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/\D/g, '');
  if (!s) return '';
  if (s.length > 6 || (s.length > 1 && s[0] === '0')) return [...s].map((d) => UNITS[+d]).join(' ');
  const n = parseInt(s, 10);
  if (n < 1000) return below1000(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  let head;
  if (th === 1) head = 'tysiąc';
  else {
    const u = th % 10, t = th % 100;
    const form = u >= 2 && u <= 4 && !(t >= 12 && t <= 14) ? 'tysiące' : 'tysięcy';
    head = `${below1000(th)} ${form}`;
  }
  return r ? `${head} ${below1000(r)}` : head;
}

// ---------------------------------------------------------------------------------------------------------
// Letters -> segments

/** @typedef {{ p: string, tr?: boolean, nasal?: 'a'|'e' }} Seg  tr: w / rz (transparent for voicing) */

const VOWEL = { a: 'a', e: 'eh', i: 'i', o: 'ao', u: 'u', 'ó': 'u', y: 'ix' };
const VOWEL_LETTER = new Set(['a', 'e', 'i', 'o', 'u', 'ó', 'y', 'ą', 'ę']);
const SOFT = { s: 'sy', z: 'zy', c: 'cy', n: 'ny', dz: 'jy' };
const SIMPLE = { b: 'b', d: 'd', f: 'f', g: 'g', k: 'k', l: 'l', m: 'm', p: 'p', t: 't', j: 'y', h: 'x', q: 'k', v: 'v' };
const FOLD = { 'à': 'a', 'á': 'a', 'â': 'a', 'ä': 'a', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i',
  'î': 'i', 'ï': 'i', 'ò': 'o', 'ô': 'o', 'ö': 'o', 'õ': 'o', 'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ý': 'y',
  'ç': 'c', 'ñ': 'ń', 'ß': 'ss', 'č': 'cz', 'š': 'sz', 'ž': 'ż', 'ř': 'rz', 'ě': 'e', 'ů': 'u', 'đ': 'd' };

/**
 * One lower-case word -> segments (vowels, consonants; ą / ę as nasal placeholders resolved later).
 * @param {string} w @returns {Seg[]}
 */
function letters(w) {
  /** @type {Seg[]} */
  const out = [];
  const s = [...w].map((ch) => (Object.prototype.hasOwnProperty.call(FOLD, ch) ? FOLD[ch] : ch)).join('');
  const n = s.length;
  let i = 0;
  /** soft consonant: before i + vowel the i is silent; before anything else the i is the vowel */
  const soft = (ph, len) => {
    out.push({ p: ph });
    i += len; // the consonant letters
    if (s[i] === 'i' && VOWEL_LETTER.has(s[i + 1]) && s[i + 1] !== 'i') i++; // sia -> sy a
  };
  while (i < n) {
    const c = s[i], c1 = s[i + 1] || '', c2 = s[i + 2] || '';
    if (c === 'ą' || c === 'ę') { out.push({ p: c === 'ą' ? 'ao' : 'eh', nasal: c === 'ą' ? 'a' : 'e' }); i++; continue; }
    if (Object.prototype.hasOwnProperty.call(VOWEL, c)) {
      // i between a consonant and a vowel is a glide (pies, miasto); after a vowel it is a vowel with a y onset (moi)
      if (c === 'i' && VOWEL_LETTER.has(c1) && c1 !== 'i' && out.length && !isVowel(out[out.length - 1].p)) {
        out.push({ p: 'y' });
        i++;
        continue;
      }
      if (c === 'i' && out.length && isVowel(out[out.length - 1].p)) out.push({ p: 'y' });
      out.push({ p: VOWEL[c] });
      i++;
      continue;
    }
    switch (c) {
      case 'd':
        if (c1 === 'ż') { out.push({ p: 'jh' }); i += 2; continue; }
        if (c1 === 'ź') { out.push({ p: 'jy' }); i += 2; continue; }
        if (c1 === 'z') {
          if (c2 === 'i') { soft('jy', 2); continue; }
          out.push({ p: 'dz' }); i += 2; continue;
        }
        out.push({ p: 'd' }); i++; continue;
      case 'c':
        if (c1 === 'z') { out.push({ p: 'ch' }); i += 2; continue; }
        if (c1 === 'h') { out.push({ p: 'x' }); i += 2; continue; }
        if (c1 === 'i') { soft('cy', 1); continue; }
        out.push({ p: 'ts' }); i++; continue;
      case 'ć': out.push({ p: 'cy' }); i++; continue;
      case 's':
        if (c1 === 'z') { out.push({ p: 'sh' }); i += 2; continue; }
        if (c1 === 'i') { soft('sy', 1); continue; }
        out.push({ p: 's' }); i++; continue;
      case 'ś': out.push({ p: 'sy' }); i++; continue;
      case 'z':
        if (c1 === 'i') { soft('zy', 1); continue; }
        out.push({ p: 'z' }); i++; continue;
      case 'ź': out.push({ p: 'zy' }); i++; continue;
      case 'ż': out.push({ p: 'zh' }); i++; continue;
      case 'r':
        if (c1 === 'z') { out.push({ p: 'zh', tr: true }); i += 2; continue; }
        out.push({ p: 'rr' }); i++; continue;
      case 'n':
        if (c1 === 'i') { soft('ny', 1); continue; }
        out.push({ p: 'n' }); i++; continue;
      case 'ń': out.push({ p: 'ny' }); i++; continue;
      case 'ł': out.push({ p: 'w' }); i++; continue;
      case 'w': out.push({ p: 'v', tr: true }); i++; continue;
      case 'x': out.push({ p: 'k' }, { p: 's' }); i++; continue;
      default:
        if (Object.prototype.hasOwnProperty.call(SIMPLE, c)) {
          // b p m f w k g l ch h + i + vowel: glide (handled by the vowel branch); i alone stays a vowel
          out.push({ p: SIMPLE[c] });
        }
        i++;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Context rules

const STOP_NASAL = { p: 'm', b: 'm', t: 'n', d: 'n', ts: 'n', dz: 'n', ch: 'n', jh: 'n', cy: 'ny', jy: 'ny', k: 'ng', g: 'ng' };
const VOICED = { p: 'b', t: 'd', k: 'g', f: 'v', s: 'z', sh: 'zh', sy: 'zy', ts: 'dz', ch: 'jh', cy: 'jy' };
const VOICELESS = Object.fromEntries(Object.entries(VOICED).map(([a, b]) => [b, a]));
const isObstruent = (p) => p === 'x' || Object.prototype.hasOwnProperty.call(VOICED, p) || Object.prototype.hasOwnProperty.call(VOICELESS, p);
const isVoicedObstruent = (p) => Object.prototype.hasOwnProperty.call(VOICELESS, p);

/** ą / ę -> vowel (+ nasal consonant / w glide) depending on what follows. */
function resolveNasals(segs) {
  const out = [];
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k];
    if (!s.nasal) { out.push(s); continue; }
    const next = segs[k + 1];
    out.push({ p: s.p });
    if (!next) { if (s.nasal === 'a') out.push({ p: 'w' }); continue; } // są = s ao w; idę = i d eh
    if (STOP_NASAL[next.p]) { out.push({ p: STOP_NASAL[next.p] }); continue; }
    if (next.p === 'l' || next.p === 'w') continue; // wziął, zaczęli
    out.push({ p: 'w' }); // wąs, węże, mają
  }
  return out;
}

/**
 * Voicing assimilation of a word's obstruent clusters and final devoicing.
 * @param {Seg[]} segs @param {boolean} voiceEnd the next word starts with a voiced obstruent
 */
function assimilate(segs, voiceEnd) {
  let k = segs.length - 1;
  while (k >= 0) {
    if (!isObstruent(segs[k].p)) { k--; continue; }
    let start = k;
    while (start > 0 && isObstruent(segs[start - 1].p)) start--;
    const run = segs.slice(start, k + 1);
    const final = k === segs.length - 1;
    let voiced;
    if (final) voiced = voiceEnd;
    else {
      let j = run.length - 1;
      while (j > 0 && run[j].tr) j--; // w / rz take the voicing of what is before them
      voiced = isVoicedObstruent(run[j].p);
    }
    for (const s of run) {
      if (voiced && VOICED[s.p]) s.p = VOICED[s.p];
      else if (!voiced && VOICELESS[s.p]) s.p = VOICELESS[s.p];
    }
    k = start - 1;
  }
}

/** Does a word start with a voiced obstruent that voices the end of the word before it? */
function startsVoiced(segs) {
  const s = segs[0];
  return !!s && isVoicedObstruent(s.p) && !s.tr;
}

/** r between two vowels is a tap; n before a velar is ng. */
function finish(ph) {
  for (let k = 0; k < ph.length; k++) {
    if (ph[k] === 'rr' && k > 0 && k < ph.length - 1 && isVowel(ph[k - 1]) && isVowel(ph[k + 1])) ph[k] = 'dx';
    else if (ph[k] === 'n' && (ph[k + 1] === 'k' || ph[k + 1] === 'g')) ph[k] = 'ng';
  }
  return ph;
}

const prepare = (s) => toWords(stripPrefix(s, ['pl', 'pol']), { spell: spellNumber });

/** Words -> segment arrays per sung word (one-letter prepositions joined to the next word). */
function wordSegments(list) {
  const segs = [];
  let pending = [];
  for (const w of list) {
    const sg = resolveNasals(letters(w));
    if (!sg.length) continue;
    if ((w === 'w' || w === 'z') && sg.length === 1) { pending.push(...sg); continue; }
    segs.push([...pending, ...sg]);
    pending = [];
  }
  if (pending.length) segs.push(pending);
  return segs;
}

/**
 * Convert one note's lyric (normally one Polish word, possibly several) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && !(typeof lyric === 'number' && Number.isFinite(lyric))) return { phonemes: [] };
    const special = specialLyric(lyric);
    if (special) return special;
    const segs = wordSegments(prepare(String(lyric)));
    if (!segs.length) return { phonemes: [] };
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    let nextSegs = null;
    if (typeof c.next === 'string' && !specialLyric(c.next) && !/^\s*[.[]/.test(c.next)) nextSegs = wordSegments(prepare(c.next))[0] || null;
    const groups = [];
    segs.forEach((sg, i) => {
      const nx = i < segs.length - 1 ? segs[i + 1] : nextSegs;
      assimilate(sg, !!nx && startsVoiced(nx));
      const ph = finish(sg.map((x) => x.p));
      groups.push(...syllabify(ph, obstruentLiquid));
    });
    return result(groups);
  } catch {
    return { phonemes: [] };
  }
}

/** Number of syllables (vowels) of a word. */
function syllableCount(word) {
  const segs = wordSegments(prepare(word));
  return segs.flat().filter((s) => isVowel(s.p)).length;
}

/**
 * Split pasted Polish text into one lyric per note: whole words; a word hyphenated into syllables ("ko-cham")
 * becomes the word plus '-' extension notes. Rests, breaths, extension marks and raw phonemes are kept.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  return splitWords(text, opts, syllableCount);
}

// ---------------------------------------------------------------------------------------------------------
// score

/** frequent Polish words written without ą ę ł ś ź ż ń ć (words shared with other languages are left out) */
const PL_WORDS = new Set(`
kocham kochasz kocha kochamy kochanie kochany kochana ciebie siebie tobie sobie mnie jestem jestes jestesmy
serce dobrze bardzo zawsze nigdy teraz tylko jeszcze czas niebo deszcz wiatr oczy usta chcesz wiem przez przy gdzie
kiedy dlaczego czy wszystko wszyscy razem jego jej czego czemu moja moje twoja twoje nasze wasze chodzi idzie patrz
gwiazdy gwiazda dziewczyna piosenka muzyka smutek rano dzisiaj jutro wczoraj zostan wiecej mieszkam szukam czekam
pamietam znowu wtedy potem jakby trzeba bedzie
`.split(/\s+/).filter(Boolean));
/** frequent Polish words that are also words elsewhere (jest: English): only enough to win as the fallback */
const PL_SHARED = new Set(['jest']);
const PL_LETTER_RE = /[ąęłśźżń]/;
const PL_PATTERN_RE = /szcz|[pbtdkgwc]rz|^rz|cz|sz|dzi|dż|dź|^w[szcptkf]|chc|ść|ź/;
const FOREIGN_RE = /[qvx]|th|ph|ck|ee|oo|ou|ea|ae|sch|tz|ß|[àâäçèêëîïôöùûüñãõ]/;

function wordScore(w) {
  if (PL_LETTER_RE.test(w)) return 1;
  if (/ć/.test(w)) return 0.95;
  if (PL_WORDS.has(w)) return isRomaji(w) ? 0.6 : 0.9; // kocha, rano are also romaji
  if (PL_SHARED.has(w)) return 0.3;
  if (FOREIGN_RE.test(w)) return 0.02;
  if (PL_PATTERN_RE.test(w)) return 0.7;
  return 0.15;
}

/**
 * Likelihood (0..1) that a lyric is Polish: ą ę ł ś ź ż ń (and ć) = 1, frequent Polish words 0.9, Polish
 * spellings (szcz, prz, cz, sz, dzi …) 0.7, other Latin words 0.15, other scripts 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return 0;
    const raw = String(lyric).normalize('NFC').trim();
    if (!raw || /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]/u.test(raw)) return 0;
    const ws = toWords(stripPrefix(raw, ['pl', 'pol']));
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
