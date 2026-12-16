// (1.1.10) websing: copied from Cantora src/synth/phonemizers/latin-common.js
// Helpers shared by the rule-based phonemizers of pl.js, tr.js, vi.js, tl.js and th.js (special lyrics, the
// lyric splitter, syllabification of phoneme strings, result shaping). Not a language module itself: index.js
// only loads the modules listed in its KNOWN table.

import { isPhoneme, isVowel } from '../phonemes.js';

const REST_LYRICS = new Set(['r', 'sil', 'pau', 'sp', 'rest']);
const BREATH_LYRICS = new Set(['br', 'breath', 'ap', '息']);
const EXTENSION_RE = /^(?:-+|\+[~*]?|\+\d+|[~～ー−–]+)$/;

/**
 * Rest / breath / melisma lyrics (normally handled by index.js; handled here too for direct callers).
 * @param {unknown} lyric @returns {{ phonemes: string[], extension?: true } | null}
 */
export function specialLyric(lyric) {
  const raw = String(lyric ?? '').normalize('NFC').trim();
  if (!raw) return { phonemes: ['sil'] };
  if (EXTENSION_RE.test(raw)) return { phonemes: [], extension: true };
  const low = raw.toLowerCase();
  if (BREATH_LYRICS.has(low)) return { phonemes: ['br'] };
  if (REST_LYRICS.has(low)) return { phonemes: ['sil'] };
  return null;
}

/** Remove a leading language prefix ("pl:", "vie:") of one of `ids`. */
export function stripPrefix(s, ids) {
  const m = /^\s*([A-Za-z]{2,3}):\s*/.exec(s);
  return m && ids.includes(m[1].toLowerCase()) ? s.slice(m[0].length) : s;
}

/**
 * Phoneme groups -> module result ({ phonemes, syllables? }), dropping anything that is not a unified symbol.
 * @param {string[][]} groups @param {object} [extra] more fields for the result
 */
export function result(groups, extra) {
  const syl = groups.map((g) => g.filter((p) => isPhoneme(p))).filter((g) => g.length);
  const phonemes = syl.flat();
  if (!phonemes.length) return { phonemes: [] };
  const out = { phonemes };
  if (syl.length > 1) out.syllables = syl;
  if (extra) Object.assign(out, extra);
  return out;
}

const OBSTRUENT = new Set(['p', 'b', 't', 'd', 'k', 'g', 'f', 'v', 'x', 'h', 'ch', 'jh', 'ts', 'dz', 'cy', 'jy', 's', 'z', 'sh', 'zh', 'sy', 'zy']);
const LIQUID = new Set(['l', 'r', 'dx', 'rr', 'w', 'y']);

/** Onset clusters most of these languages allow inside a word: obstruent + liquid / glide (pr, kl, tw, by …). */
export function obstruentLiquid(a, b) {
  return OBSTRUENT.has(a) && a !== 'h' && LIQUID.has(b);
}

/**
 * Split a phoneme string into syllables around its vowels: one consonant between vowels starts the next
 * syllable; of a cluster the last consonant does, plus the one before it when `cluster(a, b)` allows the pair
 * as an onset. Leading consonants join the first syllable, trailing ones the last.
 * @param {string[]} ph @param {(a: string, b: string) => boolean} [cluster]
 * @returns {string[][]}
 */
export function syllabify(ph, cluster = () => false) {
  const nuclei = [];
  ph.forEach((p, i) => { if (isVowel(p)) nuclei.push(i); });
  if (nuclei.length < 2) return ph.length ? [ph.slice()] : [];
  const out = [];
  let start = 0;
  for (let k = 1; k < nuclei.length; k++) {
    const a = nuclei[k - 1], b = nuclei[k];
    const n = b - a - 1; // consonants between the two vowels
    let cut;
    if (n <= 0) cut = b;
    else if (n >= 2 && cluster(ph[b - 2], ph[b - 1])) cut = b - 2;
    else cut = b - 1;
    out.push(ph.slice(start, cut));
    start = cut;
  }
  out.push(ph.slice(start));
  return out.filter((g) => g.length);
}

/** Is a word spelled like Japanese romaji (sa-ka-na, ki-mi)? Word lists cap such words below a confident score
 * so that romaji keeps going to a Japanese fallback voicebank. */
export function isRomaji(w) {
  return /^(?:(?:[kgsztdnhbpmr]|sh|ch|ts|ky|gy|ny|hy|my|ry|j|f|w|y)?[aiueo]n?)+$/.test(w);
}

const EDGE_PUNCT_RE = /^[¿¡.,;:!?"«»‹›()[\]{}“”„…*/\\|<>~^_]+|[¿¡.,;:!?"«»‹›()[\]{}“”„…*/\\|<>~^_]+$/g;
const INNER_PUNCT_RE = /[¿¡.,;:!?"«»‹›(){}“”„…*/\\|<>]+/;

/**
 * Split pasted text into one lyric per note, Synthesizer V style: whole words; a word hyphenated into syllables
 * ("ko-cham") becomes the word plus extension notes (['kocham', '-']); repeated syllables ("la-la-la") and
 * compounds (parts of more than one syllable) become separate notes. Rests, breaths, extension marks, raw
 * phonemes ("[a b]", ".a b") and "xx:" prefixed tokens are kept; punctuation is dropped.
 * @param {string} text
 * @param {{ extension?: '-'|'+' }} opts
 * @param {(word: string) => number} syllableCount
 * @param {{ keepHyphen?: (parts: string[]) => boolean, perSyllable?: boolean }} [how] keepHyphen: keep this
 *   hyphenated word as one note with its hyphen (Filipino pag-ibig); perSyllable: every hyphen part is a note
 * @returns {string[]}
 */
export function splitWords(text, opts, syllableCount, how = {}) {
  const out = [];
  try {
    if (typeof text !== 'string' && typeof text !== 'number') return out;
    const ext = opts && opts.extension === '+' ? '+' : '-';
    const src = String(text).normalize('NFC').replace(/[’‘ʼ`´]/g, "'").replace(/[‐‑‒]/g, '-').replace(/[—–―]/g, ' ');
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
      for (const piece of tok.split(INNER_PUNCT_RE)) pushWord(piece, out, ext, syllableCount, how);
    }
  } catch {
    /* never throw on odd input */
  }
  return out;
}

function pushWord(piece, out, ext, syllableCount, how) {
  let w = piece.replace(EDGE_PUNCT_RE, '').replace(/^'+/, '');
  w = w.replace(/^-+|-+$/g, '');
  if (!w || !/[\p{L}\p{N}]/u.test(w)) return;
  const parts = w.split('-').filter(Boolean);
  if (parts.length < 2) { out.push(w); return; }
  const low = parts.map((p) => p.toLowerCase());
  if (how.perSyllable || low.every((p) => p === low[0])) { out.push(...parts); return; } // la-la-la, araw-araw
  if (how.keepHyphen && how.keepHyphen(parts)) { out.push(parts.join('-')); return; }
  if (parts.every((p) => syllableCount(p) <= 1)) {
    out.push(parts.join(''));
    for (let i = 1; i < parts.length; i++) out.push(ext);
    return;
  }
  out.push(...parts);
}

/**
 * Lyric text -> lower-case words of letters (apostrophes removed, hyphens inside words kept as '-' when
 * `keepHyphen`, otherwise joined), digits spelled with `spell`.
 * @param {string} text @param {{ lower?: (s: string) => string, spell?: (digits: string) => string, keepHyphen?: boolean }} [o]
 * @returns {string[]}
 */
export function words(text, o = {}) {
  let s = String(text ?? '').normalize('NFC');
  s = s.replace(/[’‘ʼ`´]/g, "'").replace(/[‐‑‒]/g, '-');
  s = o.lower ? o.lower(s) : s.toLowerCase();
  if (o.spell) s = s.replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1').replace(/\d+/g, (d) => ` ${o.spell(d)} `);
  const out = [];
  for (const tok of s.split(/[^\p{L}\p{M}'-]+/u)) {
    let t = tok.replace(/^['-]+/, '').replace(/'+$/, '');
    const trailingHyphen = /-$/.test(t);
    t = t.replace(/-+$/, '').replace(/'/g, '');
    if (!o.keepHyphen) t = t.replace(/-/g, '');
    if (!/\p{L}/u.test(t)) continue;
    out.push(o.keepHyphen && trailingHyphen ? t + '-' : t);
  }
  return out;
}
