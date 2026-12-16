// (1.1.10) websing: copied from Cantora src/synth/phonemes.js
// Unified phoneme inventory shared by all phonemizers and the engine frontends (UTAU alias mapping, DiffSinger
// phoneme dictionaries). Every phonemizer outputs ONLY these symbols.
//
// type: 'vowel' | 'diphthong' | 'plosive' | 'affricate' | 'fricative' | 'nasal' | 'approximant' | 'tap' | 'trill' | 'special'
// place: 'bilabial'|'labiodental'|'dental'|'alveolar'|'postalveolar'|'retroflex'|'alveolopalatal'|'palatal'|'velar'|'uvular'|'glottal'|'labiovelar'
// For vowels: height (0 close .. 1 open), back (0 front .. 1 back), round (bool) — rough guides (acoustic class for timing / fallbacks).

const P = (type, o = {}) => ({ type, voiced: true, ...o });

export const PHONEMES = {
  // ---- monophthong vowels
  a:   P('vowel', { ipa: 'a', height: 1.0, back: 0.5, round: false, desc: 'open "a" (Japanese/Spanish a)' }),
  aa:  P('vowel', { ipa: 'ɑ', height: 1.0, back: 1.0, round: false, desc: '"ah" as in father' }),
  ae:  P('vowel', { ipa: 'æ', height: 0.85, back: 0.1, round: false, desc: '"a" as in cat' }),
  ah:  P('vowel', { ipa: 'ʌ', height: 0.7, back: 0.7, round: false, desc: '"u" as in cup' }),
  ao:  P('vowel', { ipa: 'ɔ', height: 0.75, back: 1.0, round: true, desc: '"aw" as in thought' }),
  o:   P('vowel', { ipa: 'o', height: 0.4, back: 1.0, round: true, desc: 'close-mid "o" (Japanese/Spanish o)' }),
  e:   P('vowel', { ipa: 'e', height: 0.4, back: 0.0, round: false, desc: 'close-mid "e" (Japanese/Spanish e)' }),
  eh:  P('vowel', { ipa: 'ɛ', height: 0.6, back: 0.0, round: false, desc: '"e" as in bed' }),
  i:   P('vowel', { ipa: 'i', height: 0.0, back: 0.0, round: false, desc: '"ee" as in see' }),
  ih:  P('vowel', { ipa: 'ɪ', height: 0.15, back: 0.15, round: false, desc: '"i" as in sit' }),
  u:   P('vowel', { ipa: 'u', height: 0.0, back: 1.0, round: true, desc: '"oo" as in boot' }),
  uh:  P('vowel', { ipa: 'ʊ', height: 0.15, back: 0.85, round: true, desc: '"oo" as in book' }),
  ux:  P('vowel', { ipa: 'ɯ', height: 0.05, back: 0.9, round: false, desc: 'unrounded u (Japanese u, Korean eu)' }),
  ax:  P('vowel', { ipa: 'ə', height: 0.5, back: 0.5, round: false, desc: 'schwa, "a" in about' }),
  er:  P('vowel', { ipa: 'ɝ', height: 0.5, back: 0.5, round: false, rhotic: true, desc: '"er" as in bird' }),
  ue:  P('vowel', { ipa: 'y', height: 0.0, back: 0.0, round: true, desc: 'rounded front ü (Mandarin ü, French u)' }),
  oe:  P('vowel', { ipa: 'ø', height: 0.4, back: 0.0, round: true, desc: 'rounded front ö (French eu)' }),
  ix:  P('vowel', { ipa: 'ɨ', height: 0.05, back: 0.5, round: false, desc: 'apical vowel (Mandarin si / shi)' }),
  ex:  P('vowel', { ipa: 'ɤ', height: 0.4, back: 1.0, round: false, desc: 'Mandarin e (as in "he")' }),
  // ---- diphthongs (engine glides from first to second target)
  ay:  P('diphthong', { ipa: 'aɪ', parts: ['a', 'ih'], desc: '"i" as in night' }),
  aw:  P('diphthong', { ipa: 'aʊ', parts: ['a', 'uh'], desc: '"ow" as in now' }),
  ey:  P('diphthong', { ipa: 'eɪ', parts: ['e', 'ih'], desc: '"ay" as in day' }),
  ow:  P('diphthong', { ipa: 'oʊ', parts: ['o', 'uh'], desc: '"o" as in go' }),
  oy:  P('diphthong', { ipa: 'ɔɪ', parts: ['ao', 'ih'], desc: '"oy" as in boy' }),
  // ---- plosives
  p:   P('plosive', { ipa: 'p', voiced: false, place: 'bilabial' }),
  b:   P('plosive', { ipa: 'b', place: 'bilabial' }),
  t:   P('plosive', { ipa: 't', voiced: false, place: 'alveolar' }),
  d:   P('plosive', { ipa: 'd', place: 'alveolar' }),
  k:   P('plosive', { ipa: 'k', voiced: false, place: 'velar' }),
  g:   P('plosive', { ipa: 'g', place: 'velar' }),
  p_h: P('plosive', { ipa: 'pʰ', voiced: false, place: 'bilabial', aspirated: true }),
  t_h: P('plosive', { ipa: 'tʰ', voiced: false, place: 'alveolar', aspirated: true }),
  k_h: P('plosive', { ipa: 'kʰ', voiced: false, place: 'velar', aspirated: true }),
  q:   P('plosive', { ipa: 'ʔ', voiced: false, place: 'glottal', desc: 'glottal stop' }),
  // ---- affricates
  ch:  P('affricate', { ipa: 'tʃ', voiced: false, place: 'postalveolar' }),
  jh:  P('affricate', { ipa: 'dʒ', place: 'postalveolar' }),
  ts:  P('affricate', { ipa: 'ts', voiced: false, place: 'alveolar' }),
  ts_h:P('affricate', { ipa: 'tsʰ', voiced: false, place: 'alveolar', aspirated: true }),
  dz:  P('affricate', { ipa: 'dz', place: 'alveolar' }),
  cy:  P('affricate', { ipa: 'tɕ', voiced: false, place: 'alveolopalatal' }),
  cy_h:P('affricate', { ipa: 'tɕʰ', voiced: false, place: 'alveolopalatal', aspirated: true }),
  jy:  P('affricate', { ipa: 'dʑ', place: 'alveolopalatal' }),
  tr:  P('affricate', { ipa: 'ʈʂ', voiced: false, place: 'retroflex' }),
  tr_h:P('affricate', { ipa: 'ʈʂʰ', voiced: false, place: 'retroflex', aspirated: true }),
  // ---- fricatives
  f:   P('fricative', { ipa: 'f', voiced: false, place: 'labiodental' }),
  v:   P('fricative', { ipa: 'v', place: 'labiodental' }),
  th:  P('fricative', { ipa: 'θ', voiced: false, place: 'dental' }),
  dh:  P('fricative', { ipa: 'ð', place: 'dental' }),
  s:   P('fricative', { ipa: 's', voiced: false, place: 'alveolar' }),
  z:   P('fricative', { ipa: 'z', place: 'alveolar' }),
  sh:  P('fricative', { ipa: 'ʃ', voiced: false, place: 'postalveolar' }),
  zh:  P('fricative', { ipa: 'ʒ', place: 'postalveolar' }),
  sy:  P('fricative', { ipa: 'ɕ', voiced: false, place: 'alveolopalatal' }),
  zy:  P('fricative', { ipa: 'ʑ', place: 'alveolopalatal' }),
  sr:  P('fricative', { ipa: 'ʂ', voiced: false, place: 'retroflex' }),
  zr:  P('fricative', { ipa: 'ʐ', place: 'retroflex', desc: 'Mandarin r' }),
  hy:  P('fricative', { ipa: 'ç', voiced: false, place: 'palatal' }),
  x:   P('fricative', { ipa: 'x', voiced: false, place: 'velar' }),
  F:   P('fricative', { ipa: 'ɸ', voiced: false, place: 'bilabial', desc: 'Japanese f (fu)' }),
  h:   P('fricative', { ipa: 'h', voiced: false, place: 'glottal' }),
  // ---- nasals
  m:   P('nasal', { ipa: 'm', place: 'bilabial' }),
  n:   P('nasal', { ipa: 'n', place: 'alveolar' }),
  ng:  P('nasal', { ipa: 'ŋ', place: 'velar' }),
  ny:  P('nasal', { ipa: 'ɲ', place: 'palatal' }),
  N:   P('nasal', { ipa: 'ɴ', place: 'uvular', syllabic: true, desc: 'Japanese moraic n (ん)' }),
  // ---- approximants / liquids
  l:   P('approximant', { ipa: 'l', place: 'alveolar', lateral: true }),
  r:   P('approximant', { ipa: 'ɹ', place: 'alveolar', rhotic: true, desc: 'English r' }),
  w:   P('approximant', { ipa: 'w', place: 'labiovelar' }),
  y:   P('approximant', { ipa: 'j', place: 'palatal', desc: '"y" as in yes' }),
  dx:  P('tap', { ipa: 'ɾ', place: 'alveolar', desc: 'tap (Japanese r, Spanish r)' }),
  rr:  P('trill', { ipa: 'r', place: 'alveolar', desc: 'trilled r (Spanish rr, Italian r)' }),
  // ---- special
  sil: P('special', { ipa: '', voiced: false, desc: 'silence' }),
  br:  P('special', { ipa: '', voiced: false, desc: 'breath (inhale)' }),
  cl:  P('special', { ipa: '', voiced: false, desc: 'closure / geminate stop (Japanese っ)' }),
};

export const PHONEME_SYMBOLS = Object.keys(PHONEMES);

export const isPhoneme = (s) => Object.prototype.hasOwnProperty.call(PHONEMES, s);
export const phonemeType = (s) => PHONEMES[s]?.type || 'special';
export const isVowel = (s) => {
  const t = PHONEMES[s]?.type;
  return t === 'vowel' || t === 'diphthong';
};
export const isConsonant = (s) => {
  const t = PHONEMES[s]?.type;
  return !!t && t !== 'vowel' && t !== 'diphthong' && t !== 'special';
};
/** Sonorants can carry pitch on their own (nasals, approximants, N). */
export const isSonorant = (s) => {
  const t = PHONEMES[s]?.type;
  return t === 'vowel' || t === 'diphthong' || t === 'nasal' || t === 'approximant';
};

// ------------------------------------------------------------------------------------ user dictionaries
// Synthesizer V style user pronunciation dictionaries, stored in settings.userDictionaries and chosen per track
// with voice.dictionary (the dictionary id):
//   { id, name, language: 'en'|'ja'|…|'' (any), entries: [{ word, phonemes: 'hh ah l ow' }] }
// Words match case-insensitively (trimmed, Unicode NFC). Phonemes are space-separated unified symbols (above).

const dictKey = (w) => String(w ?? '').trim().normalize('NFC').toLowerCase();

/** A validated dictionary (null when unusable): entries without a word or phonemes are dropped, later wins. */
export function normalizeUserDictionary(d) {
  if (!d || typeof d !== 'object' || d.id == null || d.id === '') return null;
  const seen = new Map();
  for (const e of Array.isArray(d.entries) ? d.entries : []) {
    if (!e || typeof e !== 'object') continue;
    const word = String(e.word ?? '').trim();
    const ph = (Array.isArray(e.phonemes) ? e.phonemes.join(' ') : String(e.phonemes ?? '')).trim().split(/\s+/).filter(Boolean).join(' ');
    if (!word || !ph) continue;
    seen.set(dictKey(word), { word, phonemes: ph });
  }
  return { id: String(d.id), name: String(d.name || d.id), language: typeof d.language === 'string' ? d.language : '', entries: [...seen.values()] };
}

/**
 * Phonemes for a word from the user dictionary `dictId` (one of `dicts`, e.g. settings.userDictionaries), or
 * null when there is no entry. A dictionary with a language only applies to lyrics in that language. The last
 * matching entry wins.
 * @returns {string[]|null}
 */
export function lookupUserDictionary(dicts, dictId, word, lang = '') {
  if (!Array.isArray(dicts) || dictId == null || dictId === '') return null;
  const d = dicts.find((x) => x && String(x.id) === String(dictId));
  if (!d || (d.language && lang && d.language !== lang) || !Array.isArray(d.entries)) return null;
  const key = dictKey(word);
  if (!key) return null;
  for (let i = d.entries.length - 1; i >= 0; i--) {
    const e = d.entries[i];
    if (!e || dictKey(e.word) !== key) continue;
    const ph = (Array.isArray(e.phonemes) ? e.phonemes.join(' ') : String(e.phonemes ?? '')).trim().split(/\s+/).filter(Boolean);
    if (ph.length) return ph;
  }
  return null;
}

/** Split a phoneme list into { onset, nucleus, coda } around the first vowel-like run. */
export function syllabify(phonemes) {
  let first = phonemes.findIndex(isVowel);
  if (first < 0) first = phonemes.findIndex((p) => PHONEMES[p]?.syllabic || phonemeType(p) === 'nasal');
  if (first < 0) return { onset: phonemes.slice(), nucleus: [], coda: [] };
  let last = first;
  while (last + 1 < phonemes.length && isVowel(phonemes[last + 1])) last++;
  return { onset: phonemes.slice(0, first), nucleus: phonemes.slice(first, last + 1), coda: phonemes.slice(last + 1) };
}
