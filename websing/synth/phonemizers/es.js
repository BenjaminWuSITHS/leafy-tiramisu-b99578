// (1.1.10) websing: copied from Cantora src/synth/phonemizers/es.js
// Spanish phonemizer (G2P): Spanish spelling -> unified phoneme symbols (src/synth/phonemes.js).
// Latin-American pronunciation by default (seseo, yeísmo), tuned for singing.
//
// Letters
//   * vowels a e i o u are pure (a, e, i, o, u); accents á é í ó ú mark a strong vowel (hiatus: dí-a, pa-ís);
//     poetic diaeresis on a vowel that is not after g/q (sü-a-ve, ru-ï-do) also forces a hiatus
//   * c/z before e/i -> s, z -> s (seseo); c elsewhere, k, qu(e/i) -> k; cc -> k s; ch -> ch
//   * g before e/i, j -> x; gu(e/i) -> g (silent u); gü(e/i) -> g w; g elsewhere -> g
//   * h is silent (ch, word-initial / final sh are digraphs); hie- -> y e, hue- -> w e fall out of the vowel rules
//   * ll and y before a vowel -> y; y elsewhere is the vowel i (hoy, rey, muy, the word "y")
//   * ñ -> ny; b / v -> b; w -> w (loanwords)
//   * r -> dx (tap); rr, word-initial r and r after l / n / s -> rr (trill)
//   * x -> k s (taxi), word-initial x -> s (xilófono), México / Texas / Oaxaca / Xavier … -> x
//   * tl stays together as an onset (Mexican usage: a-tlas); initial ps- / pt- / gn- / mn- drop the first letter
// Allophones
//   * d -> dh (soft [ð]) except at the start of the lyric or after n / l (nada = n a dh a, donde = d o n d e)
//   * n -> m before b / p (un beso, invierno), n -> ng before k / g / x (banco, tengo, ángel)
//   * s + s across a syllable or word boundary is one s (escena = e s e n a, los sueños)
// Vowel sequences
//   * weak i/u + vowel -> glide y / w (tierra = t y e rr a, bueno = b w e n o, ciudad = s y u dh a dh)
//   * vowel + weak i/u -> falling diphthong (aire = a i | dx e, auto = a u | t o), triphthongs (buey, Uruguay)
//   * two strong vowels or an accented i/u -> separate syllables (po-e-ta, le-er, dí-a)
// Several words in one lyric are joined the way they are sung: a final consonant moves onto a following
// vowel (los amigos = lo-sa-mi-gos), vowels across words merge (sinalefa: mi amor = mya-mor, que es = kes) and
// a final y/i before a vowel becomes its glide (hoy es = o-yes). '_' / '‿' join words in one note (mi_amor).
// Syllabification follows the Spanish rules (V-CV, VC-CV, inseparable onsets pr br tr dr cr gr fr pl bl cl gl
// fl tl). Digits are spelled out (0 .. 999 999). A leading hyphen ("-ro") marks a word-internal fragment.
// A syllable on its own note that spells a frequent word with the neighbouring notes (ctx.prev / ctx.next:
// "co" "ra" "zón", "pa" "ra", "na" "da") is read inside that word (dx a, dh a) instead of word-initially.

export const meta = { id: 'es', name: 'Spanish', native: 'Español' };

// ---------------------------------------------------------------------------------------------------------
// Special lyrics (normally handled by index.js; handled here too for direct callers)

const REST_LYRICS = new Set(['r', 'sil', 'pau', 'sp', 'rest']);
const BREATH_LYRICS = new Set(['br', 'breath', 'ap', '息']);

function specialLyric(raw) {
  const s = raw.trim();
  const low = s.toLowerCase();
  if (/^(?:-+|\+[~*]?|\+\d+|~+)$/.test(s)) return { phonemes: [], extension: true };
  if (BREATH_LYRICS.has(low)) return { phonemes: ['br'] };
  if (REST_LYRICS.has(low)) return { phonemes: ['sil'] };
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once',
  'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
  'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete',
  'veintiocho', 'veintinueve'];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos',
  'setecientos', 'ochocientos', 'novecientos'];

function below100(n) {
  if (n < 30) return UNITS[n];
  const t = Math.floor(n / 10), u = n % 10;
  return u ? `${TENS[t]} y ${UNITS[u]}` : TENS[t];
}

function below1000(n) {
  if (n === 100) return 'cien';
  if (n < 100) return below100(n);
  const h = Math.floor(n / 100), r = n % 100;
  return r ? `${HUNDREDS[h]} ${below100(r)}` : HUNDREDS[h];
}

/**
 * Spell a non-negative integer below one million in Spanish ("dos mil veinticuatro"); '' when out of range.
 * @param {number} n @returns {string}
 */
export function numberToWords(n) {
  if (!Number.isInteger(n) || n < 0 || n >= 1e6) return '';
  if (n < 1000) return below1000(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  let head = 'mil';
  if (th > 1) {
    head = below1000(th);
    // apocope before "mil": veintiún mil, treinta y un mil, ciento un mil
    head = /veintiuno$/.test(head) ? head.replace(/veintiuno$/, 'veintiún') : head.replace(/(^|\s)uno$/, '$1un');
    head += ' mil';
  }
  return r ? `${head} ${below1000(r)}` : head;
}

function digitsToWords(d) {
  if (d.length > 6 || (d.length > 1 && d[0] === '0')) return [...d].map((c) => UNITS[+c]).join(' ');
  return numberToWords(Number(d));
}

// ---------------------------------------------------------------------------------------------------------
// Text normalisation

const SPANISH_LETTER = /^[a-zñáéíóúüï]$/;
const FOLD = {
  'à': 'á', 'è': 'é', 'ì': 'í', 'ò': 'ó', 'ù': 'ú', 'â': 'a', 'ä': 'a', 'ã': 'a', 'å': 'a', 'ā': 'a', 'ê': 'e',
  'ë': 'e', 'ē': 'e', 'î': 'i', 'ī': 'i', 'ô': 'o', 'ö': 'o', 'õ': 'o', 'ø': 'o', 'ō': 'o', 'û': 'u', 'ū': 'u',
  'ç': 'z', 'ß': 'ss', 'œ': 'oe', 'æ': 'ae', 'ÿ': 'y', 'ý': 'y', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 't',
};

/** One lowercase character -> Spanish letters, or '' for anything that is not a Latin letter. */
function foldChar(ch) {
  if (SPANISH_LETTER.test(ch)) return ch;
  if (Object.prototype.hasOwnProperty.call(FOLD, ch)) return FOLD[ch];
  const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return /^[a-z]+$/.test(base) ? base : '';
}

const APOS_RE = /['’‘ʼ`´]/g;

/**
 * Lyric text -> lowercase words made only of Spanish letters (digits spelled, punctuation dropped,
 * hyphens inside a word joined).
 * @param {string} s @returns {string[]}
 */
function textToWords(s) {
  const t = s.toLowerCase()
    .replace(APOS_RE, '') // elision: pa' -> pa, pa'lante -> palante
    .replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1') // 1.000 / 1,000
    .replace(/\d+/g, (m) => ` ${digitsToWords(m)} `)
    .replace(/(\p{L})[-‐‑](?=\p{L})/gu, '$1'); // can-ción -> canción
  const words = [];
  for (const raw of t.normalize('NFC').split(/[^\p{L}\p{M}]+/u)) {
    if (!raw) continue;
    let w = '';
    for (const ch of raw) w += foldChar(ch);
    if (w) words.push(w);
  }
  return words;
}

/** Whole-word respellings for common exceptions (applied before the letter rules). */
const RESPELL = [
  [/^(m[eé])x(ic)/, '$1j$2'], // México, mexicano
  [/^(te)x(a)/, '$1j$2'], // Texas, texano
  [/^oaxa/, 'uaja'], // Oaxaca, oaxaqueño
  [/^xavi/, 'javi'], // Xavier
  [/^xim([eé])n/, 'jim$1n'], // Ximena, Ximénez
  [/^xal([aá])p/, 'jal$1p'], // Xalapa
  [/^pizz/, 'pits'], // pizza, pizzería
  [/^h([aá])mster/, 'j$1mster'],
  [/^jazz$/, 'yas'],
  [/^ok(?:ay|ey|ei)?$/, 'oquéi'],
];

function respell(w) {
  for (const [re, rep] of RESPELL) if (re.test(w)) return w.replace(re, rep);
  return w;
}

// ---------------------------------------------------------------------------------------------------------
// Letters -> units

/** letter -> [vowel, strong] */
const VOWEL_LETTER = {
  a: ['a', true], e: ['e', true], o: ['o', true], i: ['i', false], u: ['u', false],
  'á': ['a', true], 'é': ['e', true], 'ó': ['o', true], 'í': ['i', true], 'ú': ['u', true], 'ï': ['i', true],
};
const isVowelLetter = (ch) => !!ch && (Object.prototype.hasOwnProperty.call(VOWEL_LETTER, ch) || ch === 'ü');
const FRONT = new Set(['e', 'i', 'é', 'í', 'ï']);
const SIMPLE = { b: 'b', v: 'b', k: 'k', f: 'f', p: 'p', t: 't', d: 'd', m: 'm', n: 'n', ñ: 'ny', z: 's', j: 'x' };

/**
 * @typedef {{ V: true, v: string, strong: boolean } | { V: false, ph: string }} Unit
 * @param {string} w one word (Spanish letters only)
 * @param {{ initial: boolean, prevTail: string }} opts initial = the word really starts here (not a fragment)
 * @returns {Unit[]}
 */
function wordUnits(w, opts) {
  /** @type {Unit[]} */
  const units = [];
  const C = (ph) => units.push({ V: false, ph });
  const n = w.length;
  const start = opts.initial;
  let i = 0;
  while (i < n) {
    const c = w[i], nx = w[i + 1] || '', nx2 = w[i + 2] || '';
    if (Object.prototype.hasOwnProperty.call(VOWEL_LETTER, c)) {
      const [v, strong] = VOWEL_LETTER[c];
      units.push({ V: true, v, strong });
      i++;
      continue;
    }
    switch (c) {
      case 'ü': {
        const p = w[i - 1];
        units.push({ V: true, v: 'u', strong: !(p === 'g' || p === 'q') }); // güe: glide; süave: hiatus
        i++;
        continue;
      }
      case 'y':
        if (isVowelLetter(nx)) C('y'); else units.push({ V: true, v: 'i', strong: false });
        i++;
        continue;
      case 'w':
        if (nx === 'h' && isVowelLetter(nx2)) { C('w'); i += 2; continue; }
        if (isVowelLetter(nx) || nx === 'y') C('w'); else units.push({ V: true, v: 'u', strong: false });
        i++;
        continue;
      case 'h':
        i++; // silent
        continue;
      case 'c':
        if (nx === 'h') { C('ch'); i += 2; continue; }
        if (nx === 'k') { C('k'); i += 2; continue; }
        C(FRONT.has(nx) ? 's' : 'k');
        i++;
        continue;
      case 'q':
        C('k');
        i += nx === 'u' && FRONT.has(nx2) ? 2 : 1; // que / qui: silent u
        continue;
      case 'g':
        if (i === 0 && start && nx === 'n') { i++; continue; } // gnomo
        if (nx === 'u' && FRONT.has(nx2)) { C('g'); i += 2; continue; } // guerra, guitarra
        C(FRONT.has(nx) ? 'x' : 'g'); // gente / gato
        i++;
        continue;
      case 'l':
        if (nx === 'l') { C('y'); i += 2; continue; }
        C('l');
        i++;
        continue;
      case 'r': {
        if (nx === 'r') { C('rr'); i += 2; continue; }
        const prev = units[units.length - 1];
        const prevPh = prev ? (prev.V ? '' : prev.ph) : i === 0 && !start ? tailPhoneme(opts.prevTail) : '';
        C((i === 0 && start) || prevPh === 'l' || prevPh === 'n' || prevPh === 's' ? 'rr' : 'dx');
        i++;
        continue;
      }
      case 'x':
        if (i === 0 && start) C('s');
        else { C('k'); C('s'); }
        i++;
        continue;
      case 's':
        if (nx === 'h' && ((i === 0 && start) || i + 2 >= n)) { C('sh'); i += 2; continue; } // show, flash
        C('s');
        i++;
        continue;
      case 'p':
        if (i === 0 && start && (nx === 's' || nx === 't')) { i++; continue; } // psicología, pterodáctilo
        C('p');
        i++;
        continue;
      case 'm':
        if (i === 0 && start && nx === 'n') { i++; continue; } // mnemotecnia
        C('m');
        i++;
        continue;
      default:
        if (Object.prototype.hasOwnProperty.call(SIMPLE, c)) C(SIMPLE[c]);
        i++;
    }
  }
  // doubled consonants of loanwords / spelling (ss from "sc", kk from "ck") are one sound; nn stays (innato)
  const out = [];
  for (const u of units) {
    const last = out[out.length - 1];
    if (!u.V && last && !last.V && last.ph === u.ph && u.ph !== 'n') continue;
    out.push(u);
  }
  return out;
}

/** The sound class of the last letter of the previous note (for fragments such as "-ra" after "hon-"). */
function tailPhoneme(tail) {
  if (tail === 'n' || tail === 'l' || tail === 's') return tail;
  return '';
}

// ---------------------------------------------------------------------------------------------------------
// Syllabification

/** Can vowel unit u join the current vowel group (diphthong / triphthong)? */
function canJoin(group, u) {
  if (group.length >= 3) return false;
  if (u.strong && group.some((x) => x.strong)) return false; // hiatus: po-e-ta, dí-a, pa-ís
  const last = group[group.length - 1];
  if (!u.strong && !last.strong && u.v === last.v) return false; // chi-i-ta
  return true;
}

const ONSET_FIRST = new Set(['p', 'b', 't', 'd', 'k', 'g', 'f']);

/** Inseparable onset clusters: pr br tr dr cr gr fr, pl bl cl gl fl and tl (not dl). */
function isOnsetCluster(a, b) {
  if (!ONSET_FIRST.has(a.ph)) return false;
  if (b.ph === 'dx') return true;
  if (b.ph === 'l') return a.ph !== 'd';
  return false;
}

/** Consonants between two vowels -> [coda of the first syllable, onset of the second]. */
function splitCluster(cs) {
  const k = cs.length;
  if (k >= 2 && isOnsetCluster(cs[k - 2], cs[k - 1])) return [cs.slice(0, k - 2), cs.slice(k - 2)];
  return [cs.slice(0, k - 1), cs.slice(k - 1)];
}

/**
 * @typedef {{ onset: Unit[], nucleus: Unit[], coda: Unit[] }} Syl
 * @param {Unit[]} units @returns {Syl[]}
 */
function syllabifyUnits(units) {
  const groups = [];
  for (const u of units) {
    const last = groups[groups.length - 1];
    if (u.V) {
      if (last && last.V && canJoin(last.units, u)) last.units.push(u);
      else groups.push({ V: true, units: [u] });
    } else if (last && !last.V) {
      last.units.push(u);
    } else {
      groups.push({ V: false, units: [u] });
    }
  }
  /** @type {Syl[]} */
  const syls = [];
  let onset = [];
  for (let g = 0; g < groups.length; g++) {
    const gr = groups[g];
    if (gr.V) {
      syls.push({ onset, nucleus: gr.units.slice(), coda: [] });
      onset = [];
    } else if (!syls.length) {
      onset = gr.units.slice(); // word-initial consonants
    } else if (g === groups.length - 1) {
      syls[syls.length - 1].coda.push(...gr.units); // word-final consonants
    } else {
      const [coda, next] = splitCluster(gr.units);
      syls[syls.length - 1].coda.push(...coda);
      onset = next;
    }
  }
  if (!syls.length && onset.length) syls.push({ onset, nucleus: [], coda: [] }); // "mmm", "shh"
  return syls;
}

/** Join the syllables of consecutive words the way they are sung (resyllabification, sinalefa). */
function joinWords(words) {
  /** @type {Syl[]} */
  const out = [];
  for (const word of words) {
    const syls = word.slice();
    if (!syls.length) continue;
    const A = out[out.length - 1];
    const B = syls[0];
    if (A && A.nucleus.length) {
      // los sueños: s + s -> s
      if (A.coda.length && B.onset.length && A.coda[A.coda.length - 1].ph === 's' && B.onset[0].ph === 's') A.coda.pop();
      if (B.nucleus.length && !B.onset.length) {
        if (A.coda.length) {
          B.onset = [A.coda.pop()]; // los amigos -> lo-sa-mi-gos
        } else {
          const lastA = A.nucleus[A.nucleus.length - 1];
          if (A.nucleus.length > 1 && !lastA.strong && B.nucleus[0].strong) {
            A.nucleus.pop(); // hoy es -> o-yes, muy alto -> mu-yal-to
            B.nucleus = [lastA, ...B.nucleus];
          } else if (A.nucleus.length + B.nucleus.length <= 3) {
            A.nucleus = [...A.nucleus, ...B.nucleus]; // sinalefa: mi amor -> mya-mor
            A.coda = B.coda.slice();
            syls.shift();
          }
        }
      }
    }
    out.push(...syls);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Units -> phonemes

const OPENNESS = { a: 3, e: 2, o: 2, i: 1, u: 1 };
const VOWEL_SYMS = new Set(['a', 'e', 'i', 'o', 'u']);

/** Vowel group -> phonemes: the (most open) strong vowel is the nucleus, weak vowels before it are glides. */
function nucleusPhonemes(nuc) {
  let main = -1;
  for (let k = 0; k < nuc.length; k++) {
    if (nuc[k].strong && (main < 0 || OPENNESS[nuc[k].v] > OPENNESS[nuc[main].v])) main = k;
  }
  if (main < 0) main = nuc.length - 1; // ui / iu: the second one carries the syllable
  const out = [];
  for (let k = 0; k < nuc.length; k++) {
    const u = nuc[k];
    const p = k < main && !u.strong ? (u.v === 'i' ? 'y' : 'w') : u.v;
    if (VOWEL_SYMS.has(p) && out[out.length - 1] === p) continue; // que es -> k e s
    out.push(p);
  }
  return out;
}

/**
 * Syllables -> phoneme arrays with the allophone rules (n assimilation, soft d).
 * @param {Syl[]} syls @param {string|null} before phoneme assumed before the lyric (fragments), or null
 * @returns {string[][]}
 */
function realize(syls, before) {
  const flat = [];
  syls.forEach((sy, si) => {
    for (const u of sy.onset) flat.push({ p: u.ph, s: si });
    for (const p of nucleusPhonemes(sy.nucleus)) flat.push({ p, s: si });
    for (const u of sy.coda) flat.push({ p: u.ph, s: si });
  });
  for (let k = 0; k < flat.length; k++) {
    const cur = flat[k];
    const next = flat[k + 1];
    const prev = k > 0 ? flat[k - 1].p : before;
    if (cur.p === 'n' && next) {
      if (next.p === 'b' || next.p === 'p') cur.p = 'm';
      else if (next.p === 'k' || next.p === 'g' || next.p === 'x') cur.p = 'ng';
    } else if (cur.p === 'd' && prev && prev !== 'n' && prev !== 'l') {
      cur.p = 'dh';
    }
  }
  const groups = syls.map(() => []);
  for (const f of flat) groups[f.s].push(f.p);
  return groups.filter((g) => g.length);
}

// ---------------------------------------------------------------------------------------------------------
// Public API

/**
 * Convert one note's lyric (normally one Spanish word, possibly several) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return { phonemes: [] };
    return phonemizeText(String(lyric), ctx && typeof ctx === 'object' ? ctx : {});
  } catch {
    return { phonemes: [] };
  }
}

function phonemizeText(lyric, ctx) {
  let s = lyric.normalize('NFC').trim();
  if (!s) return { phonemes: [] };
  const special = specialLyric(s);
  if (special) return special;
  s = s.replace(/^es:\s*/i, '');
  // "-ro": a fragment from inside a word (no word-initial rules); the previous note gives the left context
  const lead = /^[-‐‑]+(?=[^\s-])/.test(s);
  let prevTail = '';
  if (lead) {
    const p = typeof ctx.prev === 'string' ? textToWords(ctx.prev) : [];
    const last = p[p.length - 1] || '';
    prevTail = last.slice(-1);
  }
  const words = textToWords(s);
  if (!words.length) return { phonemes: [] };
  if (!lead && words.length === 1) {
    const joined = joinedSyllables(words[0], ctx);
    if (joined) {
      const out = { phonemes: joined.flat() };
      if (joined.length > 1) out.syllables = joined;
      return out;
    }
  }
  const wordSyls = words.map((w, i) => {
    const initial = !(lead && i === 0);
    return syllabifyUnits(wordUnits(initial ? respell(w) : w, { initial, prevTail }));
  });
  const syls = joinWords(wordSyls);
  const before = lead ? (prevTail === 'n' || prevTail === 'l' ? prevTail : 'a') : null;
  const groups = realize(syls, before);
  const phonemes = groups.flat();
  if (!phonemes.length) return { phonemes: [] };
  const out = { phonemes };
  if (groups.length > 1) out.syllables = groups;
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Syllable-per-note lyrics ("pa" "ra" "ti", "co" "ra" "zón")

/**
 * The neighbouring note's lyric as one plain word, or null (empty, rest, breath, melisma, raw phonemes, another
 * language's prefix, a digit, a hyphen-marked fragment or several words).
 * @param {unknown} lyric @returns {string|null}
 */
function neighbourWord(lyric) {
  if (typeof lyric !== 'string') return null;
  let s = lyric.normalize('NFC').trim();
  if (!s || specialLyric(s)) return null;
  s = s.replace(/^es:\s*/i, '');
  if (/^[A-Za-z]{2,3}:/.test(s) || /^\.[^\s.]/.test(s) || /[[\]\d_‿]/.test(s)) return null;
  if (/^[-‐‑+~]|[-‐‑]$/.test(s)) return null;
  const w = textToWords(s);
  return w.length === 1 ? w[0] : null;
}

/** One whole word (word-initial rules) -> phoneme syllables. */
function wordGroups(w) {
  return realize(syllabifyUnits(wordUnits(respell(w), { initial: true, prevTail: '' })), null);
}

/**
 * A syllable sung on its own note is read as part of the word it spells with its neighbours, when that word is
 * a frequent Spanish word and the syllable is not a word itself: "ra" between "co" and "zón" is the tap of
 * corazón (dx a), "ra" after "pa" the tap of para, "da" after "na" the soft d of nada (dh a). Everything else
 * keeps the standalone (word-initial) reading: "ro" before "sa" (rosa) stays rr o, "y", "a", "mi" stay words.
 * @param {string} cur the lyric's only word @param {{ prev?: unknown, next?: unknown }} ctx
 * @returns {string[][]|null} the syllables of `cur` inside the joined word, or null
 */
function joinedSyllables(cur, ctx) {
  if (COMMON.has(stripAccents(cur))) return null;
  const prev = neighbourWord(ctx.prev);
  const next = neighbourWord(ctx.next);
  if (!prev && !next) return null;
  const candidates = [];
  if (prev && next) candidates.push([prev, next]);
  if (prev) candidates.push([prev, '']);
  if (next) candidates.push(['', next]);
  for (const [p, n] of candidates) {
    const word = p + cur + n;
    if (!COMMON.has(stripAccents(word))) continue;
    const groups = wordGroups(word);
    const k = p ? wordGroups(p).length : 0;
    const m = wordGroups(cur).length;
    const t = n ? wordGroups(n).length : 0;
    if (!m || k + m + t !== groups.length) return null; // the syllables do not line up with the notes
    return groups.slice(k, k + m);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// splitLyrics

const EDGE_PUNCT_RE = /^[¿¡.,;:!?"«»‹›()[\]{}“”„…*/\\|<>~^_]+|[¿¡.,;:!?"«»‹›()[\]{}“”„…*/\\|<>~^_]+$/g;
const INNER_PUNCT_RE = /[¿¡.,;:!?"«»‹›(){}“”„…*/\\|<>]+/;

/**
 * Split pasted Spanish text into one lyric per note: whole words, with a word hyphenated into syllables
 * ("can-ción", "co-ra-zón") becoming the word followed by extension notes (['canción', '-']), as in
 * Synthesizer V. Repeated hyphenated syllables ("la-la-la") are separate notes. Special lyrics (-, +, R, br),
 * raw phoneme groups ([k a]), ".raw" input and "xx:" language prefixes are kept as they are; '_' / '‿'
 * join words into one note (mi_amor).
 * @param {string} text
 * @param {{ extension?: '-'|'+' }} [opts]
 * @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  const out = [];
  try {
    if (text == null) return out;
    const ext = opts && opts.extension === '+' ? '+' : '-';
    const src = String(text)
      .normalize('NFC')
      .replace(/[’‘ʼ`´]/g, "'")
      .replace(/[‐‑‒]/g, '-')
      .replace(/[—–―]/g, ' ');
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    while ((m = re.exec(src))) {
      const tok = m[0];
      if (tok.includes('[')) { out.push(tok); continue; }
      if (/^-+$/.test(tok)) { out.push('-'); continue; }
      if (/^(?:\+[~*]?|\+\d+)$/.test(tok)) { out.push(tok); continue; }
      if (/^(?:R|r|sil|pau|br|breath|SP|AP)$/.test(tok)) { out.push(tok); continue; }
      if (/^\.[A-Za-z]/.test(tok)) { out.push(tok); continue; }
      if (/^[A-Za-z]{2,3}:\S/.test(tok)) { out.push(tok); continue; }
      for (const piece of tok.split(INNER_PUNCT_RE)) pushWord(piece, out, ext);
    }
  } catch {
    /* never throw on odd input */
  }
  return out;
}

function pushWord(piece, out, ext) {
  let w = piece.replace(EDGE_PUNCT_RE, '').replace(/^'+/, '');
  w = w.replace(/^-+|-+$/g, '').replace(/^[_‿]+|[_‿]+$/g, '');
  if (!w || !/[\p{L}\p{N}]/u.test(w)) return;
  const parts = w.split('-').filter(Boolean);
  if (parts.length > 1) {
    const low = parts.map((p) => p.toLowerCase());
    if (low.every((p) => p === low[0])) { out.push(...parts); return; } // la-la-la, oh-oh
    out.push(parts.join(''));
    for (let i = 1; i < parts.length; i++) out.push(ext);
    return;
  }
  out.push(w);
}

// ---------------------------------------------------------------------------------------------------------
// score

/** Frequent Spanish words (accents removed). */
const COMMON = new Set(`
que de la el en y a los las se del por un una unos unas con no es mi mis me tu tus te yo lo le les su sus al
mas pero como sin ya si muy cuando donde quiero quieres quiere amor amores corazon corazones vida noche noches dia
dias cielo luna sol mar siempre nunca nada todo toda todos todas bien aqui ahora hoy manana contigo conmigo eres
soy estoy esta estas estan ser estar tengo tienes tiene hay para porque hasta desde entre sobre tambien tan este
esto eso esa ese ella ellos ellas nosotros ustedes usted mundo tiempo camino besos beso boca ojos alma dios sueno
suenos fuego agua tierra viento luz cancion cantar bailar mujer hombre nina nino gente casa mio mia tuyo tuya solo
sola voy vas va vamos van hacer decir sabes puedo puedes nuestro nuestra otra otro mucho mucha poco cada quien cual
hola adios gracias bonita bonito linda lindo bella bello dulce triste feliz loco loca olvidar recuerdo recuerdos
esperar llorar querer sentir morir vivir amar amo amas ama besar dame dime mira mirar calle ciudad verdad nadie algo
alguien siento pienso vez veces mejor peor nuevo nueva grande pequeno hermosa hermoso estrella estrellas flor flores
rosa primavera verano invierno lluvia frio calor sangre piel manos mano cuerpo cara labios voz palabra palabras
silencio dolor pena alegria felicidad libertad esperanza destino adentro arriba abajo cerca lejos despues antes
luego jamas aunque pues asi entonces mientras hacia contra era fue fui sera seria habia ha han hemos tenia quisiera
puede pueden debo hace dice dijo viene ven vete oye toma deja llega lleva quiza quizas ojala senor senora chica
chico chicos chicas amigo amiga amigos fiesta baila canta corre noche madre padre hijo hija hermano hermana
`.trim().split(/\s+/));

const ROMAJI_RE = /^(?:(?:[kgsztdnhbpmr]|sh|ch|ts|ky|gy|ny|hy|my|ry|j|f|w|y)?[aiueo]n?)+$/;
const FOREIGN_RE = /[àâãäåçèêëìîòôõöøùûýÿœæßłđðþāēīōū]/;

function stripAccents(w) {
  return w.replace(/[áà]/g, 'a').replace(/[éè]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óò]/g, 'o')
    .replace(/[úùü]/g, 'u').replace(/ñ/g, 'n');
}

function wordScore(w0) {
  const w = w0.replace(/'/g, '');
  if (!w) return null;
  if (/^\d+$/.test(w)) return 0.3;
  if (/[^\p{Script=Latin}\d]/u.test(w)) return 0;
  if (/ñ/.test(w)) return 1;
  if (FOREIGN_RE.test(w)) return 0.05;
  if (/ü/.test(w) && !/[gq]ü[eiéí]|ü[aeiouáéíóú]/.test(w)) return 0.1; // über, Müller (not güe, süave)
  const base = stripAccents(w).replace(/\d/g, '');
  if (!base) return 0.3;
  if (COMMON.has(base)) return /[áíú]/.test(w) ? 0.9 : 0.85;
  if (/[áíú]|[gq]ü/.test(w)) return 0.85;
  if (/[éó]/.test(w)) return 0.75;
  return heuristic(base);
}

/** Letter-pattern guess for unaccented words (at most 0.65; at most 0.4 for words that are also romaji). */
function heuristic(w) {
  let sc = 0.35;
  if (/(?:cion|sion|dad|tad|mente|ando|iendo|ados?|adas?|idos?|idas?|itos?|itas?|illos?|illas?|eza|osos?|osas?|eros?|eras?|eria|aba|aban|ia|ian|amos|emos|imos|aron|ieron|arse|erse|irse)$/.test(w)) sc += 0.2;
  else if (/(?:[aeiou]|[aeiou][snrldzy])$/.test(w)) sc += 0.05;
  if (/ll[aeiou]|rr|qu[ei]|gu[ei]|j[aeiou]|z[aou]|ue|ie/.test(w)) sc += 0.1;
  if (/[cqvxl]|[aeiou][dlrsz]$/.test(w)) sc += 0.1; // letters / codas that romaji does not use
  if (/^sh|sh$|ck|ph|ght|tch|sch|th|oo|ea|ou|aa|uu|kh|zz|tt|pp|ss|ff|mm|bb|dd|gg|lh|gli|w|k|y[^aeiou]|[^aeiou]y/.test(w)) sc -= 0.25;
  if (/[bcfghkmpqtvw]$/.test(w)) sc -= 0.25; // Spanish words end in a vowel or d l n r s z (j, x, y)
  if (/^s[^aeiouy]/.test(w)) sc -= 0.3; // Spanish never starts a word with s + consonant
  if (/z[ei]/.test(w)) sc -= 0.1;
  if (/[^aeiouy]{5,}/.test(w)) sc -= 0.15;
  if (ROMAJI_RE.test(w)) sc = Math.min(sc, 0.4); // nada, gato, sakura: leave these to the fallback / romaji
  return Math.max(0.02, Math.min(0.65, sc));
}

/**
 * Likelihood (0..1) that a lyric is Spanish: ñ / ¿ / ¡ = 1, frequent Spanish words 0.85-0.9, Spanish accents
 * (á í ú, gü) 0.85, é / ó 0.75, other Latin words by letter patterns (<= 0.65), other scripts and letters
 * foreign to Spanish (ç ã è ö …) ~0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return 0;
    const s = String(lyric).normalize('NFC').trim().replace(/^es:\s*/i, '').toLowerCase();
    if (!s) return 0;
    if (/[Ͱ-ϿЀ-ԯ֐-ۿ฀-๿ᄀ-ᇿ぀-ヿ㄰-㆏㐀-鿿가-힯豈-﫿ｦ-ﾟ]/.test(s)) return 0;
    if (/[¿¡]/.test(s)) return 1;
    const ws = s.replace(APOS_RE, "'").split(/[^\p{L}\p{M}\p{N}']+/u).filter((x) => /[\p{L}\p{N}]/u.test(x));
    let total = 0, count = 0;
    for (const w of ws) {
      const v = wordScore(w.normalize('NFC'));
      if (v == null) continue;
      total += v;
      count++;
    }
    if (!count) return 0;
    return Math.max(0, Math.min(1, total / count));
  } catch {
    return 0;
  }
}
