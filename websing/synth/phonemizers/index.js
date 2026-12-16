// (1.1.10) websing: copied from Cantora src/synth/phonemizers/index.js
// Phonemizer front door: special lyrics, raw phoneme input, language prefixes, auto language detection and
// dispatch to the per-language modules in this folder.
//
//   import { ready, phonemize, detectLanguage, splitLyrics, LANGUAGES, hasLanguage } from './phonemizers/index.js';
//   await ready;                                   // all language modules loaded (failures only disable that language)
//   phonemize('hello', 'en')                       // { phonemes: ['h','ax','l','ow'], syllables: [['h','ax'],['l','ow']], lang: 'en' }
//   phonemize('か', 'auto')                        // detected: { phonemes: ['k','a'], lang: 'ja' }
//
// Shared handling before a language module is called:
//   ''  'R'  'r'  'sil'  'pau'  'SP'          -> { phonemes: ['sil'], rest: true }
//   '-'  '+'  '+~'  '+*'  '~'  'ー' …          -> { phonemes: [], extension: true }     (melisma / slur)
//   'br'  'breath'  '息'  'AP'                 -> { phonemes: ['br'], breath: true }
//   "'"                                        -> { phonemes: ['q'] }                      (SynthV glottal stop note)
//   '.hh ax l ow'  '[hh ah l ow]'  'read[r eh d]' -> raw phonemes (raw.js: unified / ARPAbet / X-SAMPA / IPA)
//   'en:hello'  'ja:か'  'raw:k a'             -> explicit language for this lyric ('vie:', 'fil:', 'tgl:',
//                                                 'pol:', 'tur:', 'tha:' name vi / tl / tl / pl / tr / th)
// English is bundled statically (always available, also before `ready`); every other language module is
// imported dynamically in its own try/catch.
//
// A lyric the requested language cannot read gets one more chance before it falls back to a neutral vowel:
//   * Latin text is retried with the English rules;
//   * a lyric in another unambiguous script (kana -> ja, hangul -> ko, cyrillic -> ru, Thai -> th, hanzi ->
//     zh / yue, or the requested language itself when that is ja / zh / yue) is sung in that script's
//     language: phonemize('か', 'es') = { phonemes: ['k','a'], lang: 'ja', requestedLang: 'es' }.
// Whatever stays unreadable comes back as { phonemes: ['a'], lang, fallback: true } (plus unknown: true when the
// language module flagged it), so every consumer can warn about it through the one `fallback` flag.
//
// ctx = { prev, next, tone, extensions, fallback, userDict, autoLanguage }  — `fallback` (optional) is the
// language used when 'auto' detection is ambiguous (e.g. the voicebank's default language); it defaults to 'en'.
// autoLanguage: false (alias autoLanguageDetect: false; Synthesizer V "Automatic Language Detection" off) reads
// every lyric only with the requested language: no English retry, no rerouting to the script's language, and
// 'auto' (or a language that is not loaded) means `fallback`. Language prefixes ('ja:か') still apply. An
// unreadable lyric then comes back as the neutral vowel with fallback: true.
//   phonemize('か', 'en', { autoLanguage: false })   // { phonemes: ['a'], lang: 'en', fallback: true }
//   bindUserDict(dict, { autoLanguage: false })      // the same switch as a bound default for engine frontends
//
// User pronunciation dictionary (Synthesizer V "Dictionary" panel): ctx.userDict, or a phonemize function bound
// with bindUserDict(dict). A dictionary word wins over the language module (but not over raw phoneme input,
// rests, breaths or extension notes):
//   const sing = bindUserDict([{ word: 'cantora', phonemes: 'k ae n | t ao | r ax', lang: 'en' }]);
//   sing('Cantora', 'en')        // { phonemes: ['k','ae','n','t','ao','r','ax'], syllables: [...], userDict: true }
//   userDictSignature(dict)      // stable hash for render cache keys ('' when the dictionary is empty)
// Accepted dictionary shapes (compileUserDict):
//   [{ word, phonemes, lang?, enabled? }]          entries (also { w, p } / { lyric, phones }; lang '*' = any)
//   { word: phonemes }  /  Map                     every language
//   { en: { word: phonemes }, ja: {...}, '*': {...} }        per language
//   { language: 'english', items: [{ w, p }] }     a Synthesizer V dictionary file
//   (word, lang) => phonemes | null                computed
// phonemes: a string in any notation raw.js reads (unified, ARPAbet, X-SAMPA, IPA), '|' between syllables, or
// an array (of symbols, or of syllables). Words match after NFC, trimming, outer punctuation removal and
// lower-casing; the language's own table wins over '*'. A multi-word lyric is looked up whole first, then word
// by word (the other words go through the language module).
// A compiled dictionary is cached per object: pass a new object (or compile again) after editing one in place.

import * as en from './en.js';
import * as raw from './raw.js';
import { isPhoneme, isVowel } from '../phonemes.js';

/**
 * Identity of the phonemizer output, read by the render manager for its cache keys. Bump it when the output of
 * existing lyrics changes (2: Cantonese module, user dictionaries, Cantonese-only characters detected as 'yue';
 * 3: lyrics in another script than the requested language are rerouted to that script's language, unreadable
 * lyrics always carry `fallback`, Spanish / Portuguese syllable-per-note lyrics are read as the word they spell,
 * Polish / Turkish / Vietnamese / Filipino / Thai modules; 4: Latin detection keeps the voice's language for
 * syllables it can plausibly read, so 'can' / 'la' / 'mi' under an Italian voice stay Italian instead of English).
 */
export const VERSION = 4;

/** Every language this package knows about, in display order. `optional` ones may not ship. */
const KNOWN = [
  { id: 'en', name: 'English', native: 'English' },
  { id: 'ja', name: 'Japanese', native: '日本語' },
  { id: 'zh', name: 'Chinese (Mandarin)', native: '中文' },
  { id: 'yue', name: 'Cantonese', native: '粵語' },
  { id: 'ko', name: 'Korean', native: '한국어' },
  { id: 'es', name: 'Spanish', native: 'Español' },
  { id: 'it', name: 'Italian', native: 'Italiano' },
  { id: 'fr', name: 'French', native: 'Français' },
  { id: 'de', name: 'German', native: 'Deutsch' },
  { id: 'pt', name: 'Portuguese', native: 'Português' },
  { id: 'ru', name: 'Russian', native: 'Русский' },
  { id: 'pl', name: 'Polish', native: 'Polski' },
  { id: 'tr', name: 'Turkish', native: 'Türkçe' },
  { id: 'vi', name: 'Vietnamese', native: 'Tiếng Việt' },
  { id: 'tl', name: 'Filipino (Tagalog)', native: 'Filipino' },
  { id: 'th', name: 'Thai', native: 'ไทย' },
];
const KNOWN_IDS = new Set(KNOWN.map((l) => l.id));

/** id -> language module ({ meta, phonemize, splitLyrics?, score? }) */
const modules = new Map([['en', en]]);

/**
 * Supported languages [{ id, name, native }]. Before `ready` resolves it lists the expected (non-optional)
 * languages; once loading finishes it is updated in place to exactly the languages that loaded.
 */
export const LANGUAGES = KNOWN.filter((l) => !l.optional).map(({ id, name, native }) => ({ id, name, native }));

const DETECT_CACHE = new Map();
const warned = new Set();
function warnOnce(key, ...args) {
  if (warned.has(key)) return;
  warned.add(key);
  try { console.warn(...args); } catch { /* console unavailable */ }
}

function rebuildLanguages() {
  const list = [];
  for (const l of KNOWN) {
    const m = modules.get(l.id);
    if (!m) continue;
    const meta = m.meta || {};
    list.push({ id: l.id, name: meta.name || l.name, native: meta.native || l.native });
  }
  for (const [id, m] of modules) {
    if (KNOWN_IDS.has(id)) continue;
    const meta = m.meta || {};
    list.push({ id, name: meta.name || id, native: meta.native || meta.name || id });
  }
  LANGUAGES.splice(0, LANGUAGES.length, ...list);
}

async function loadAll() {
  const ids = KNOWN.map((l) => l.id).filter((id) => id !== 'en');
  const optional = new Set(KNOWN.filter((l) => l.optional).map((l) => l.id));
  const results = await Promise.all(ids.map(async (id) => {
    try {
      const m = await import(new URL(`./${id}.js`, import.meta.url).href);
      if (typeof m.phonemize !== 'function') throw new Error('module does not export phonemize()');
      return [id, m];
    } catch (err) {
      if (!optional.has(id)) warnOnce('load:' + id, `[cantora] phonemizer "${id}" unavailable:`, err?.message || err);
      return [id, null];
    }
  }));
  for (const [id, m] of results) if (m && !modules.has(id)) modules.set(id, m);
  rebuildLanguages();
  DETECT_CACHE.clear();
}

/** Resolves (never rejects) when every language module has been loaded or has failed to load. */
export const ready = loadAll().catch((err) => {
  warnOnce('load', '[cantora] phonemizer loading failed:', err?.message || err);
  rebuildLanguages();
});

/** Is a language module loaded and usable? */
export function hasLanguage(id) {
  return typeof id === 'string' && modules.has(id);
}

/**
 * Register (or replace) a language module at runtime, e.g. from a user script or plugin.
 * @param {{ meta: { id: string, name?: string, native?: string }, phonemize: Function, splitLyrics?: Function, score?: Function }} mod
 */
export function registerLanguage(mod) {
  const id = mod?.meta?.id;
  if (!id || typeof mod.phonemize !== 'function') throw new Error('registerLanguage: module needs meta.id and phonemize()');
  modules.set(id, mod);
  rebuildLanguages();
  DETECT_CACHE.clear();
}

// ---------------------------------------------------------------- special lyrics

const REST = new Set(['', 'R', 'r', 'sil', 'pau', 'SP']);
const EXTENSION = new Set(['-', '+', '+~', '+*', '~', '～', 'ー', '−', '–']);
const BREATH = new Set(['br', 'BR', 'breath', '息', 'AP']);

const clean = (lyric) => (typeof lyric === 'string' ? lyric : lyric == null ? '' : String(lyric)).normalize('NFC').trim();

export const isRestLyric = (lyric) => REST.has(clean(lyric));
export const isExtensionLyric = (lyric) => {
  const s = clean(lyric);
  return EXTENSION.has(s) || (s.length > 1 && s[0] === '+') || MULTI_EXTENSION_RE.test(s);
};
export const isBreathLyric = (lyric) => BREATH.has(clean(lyric));
export const isRawLyric = (lyric) => {
  const s = clean(lyric);
  return RAW_DOT_RE.test(s) || /\[[^\]]*\S[^\]]*\]\s*$/.test(s);
};

// "--", "~~", "ーー": several extension marks are still one melisma note
const MULTI_EXTENSION_RE = new RegExp('^[-~' + String.fromCharCode(0x2212, 0x2013, 0xff5e, 0x30fc) + ']{2,}$');
// '.hh ax l ow' (SynthV): a dot followed by a phoneme, not an ellipsis
const RAW_DOT_RE = /^\.[^\s.]/;
const LANG_PREFIX_RE = /^([A-Za-z]{2,3}):(.+)$/s;

/** Three-letter lyric prefixes (ISO 639-2/3, OpenUtau phonemizer names) of languages whose id is different. */
const PREFIX_ALIASES = { vie: 'vi', fil: 'tl', tgl: 'tl', pol: 'pl', tur: 'tr', tha: 'th' };

function explicitLanguage(s) {
  const m = LANG_PREFIX_RE.exec(s);
  if (!m) return null;
  let id = m[1].toLowerCase();
  if (Object.prototype.hasOwnProperty.call(PREFIX_ALIASES, id) && !modules.has(id)) id = PREFIX_ALIASES[id];
  if (id === 'raw' || KNOWN_IDS.has(id) || modules.has(id)) return { id, text: m[2].trim() };
  return null;
}

function rawResult(text, lang) {
  const r = raw.parseRaw(text);
  const res = { phonemes: r.phonemes, lang, raw: true };
  if (r.unknown.length) res.unknown = r.unknown;
  return res;
}

// ---------------------------------------------------------------- script classification

/** @returns {'kana'|'han'|'hangul'|'cyrillic'|'thai'|'latin'|'digit'|'space'|'other'} */
function charClass(cp) {
  if (cp <= 0x7f) {
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) return 'latin';
    if (cp >= 0x30 && cp <= 0x39) return 'digit';
    if (cp === 0x20 || cp === 0x09 || cp === 0x0a || cp === 0x0d) return 'space';
    return 'other';
  }
  if ((cp >= 0xc0 && cp <= 0x24f && cp !== 0xd7 && cp !== 0xf7) || (cp >= 0x1e00 && cp <= 0x1eff)) return 'latin';
  if ((cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff) || (cp >= 0xff66 && cp <= 0xff9f)) return 'kana';
  if ((cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x3130 && cp <= 0x318f)) return 'hangul';
  if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0x20000 && cp <= 0x2ebef) || cp === 0x3005 || cp === 0x3007) return 'han';
  if (cp >= 0x400 && cp <= 0x52f) return 'cyrillic';
  // Thai letters, vowel signs, tone marks and digits (not the currency sign ฿ or the punctuation ฯ ๏ ๚ ๛)
  if ((cp >= 0xe01 && cp <= 0xe3a) || (cp >= 0xe40 && cp <= 0xe4e) || (cp >= 0xe50 && cp <= 0xe59)) return 'thai';
  if (cp === 0x3000) return 'space';
  return 'other';
}

function scriptCounts(s) {
  const c = { kana: 0, han: 0, hangul: 0, cyrillic: 0, thai: 0, latin: 0 };
  for (const ch of s) {
    const k = charClass(ch.codePointAt(0));
    if (k in c) c[k]++;
  }
  return c;
}

// ---------------------------------------------------------------- language detection


function pick(id, fb) {
  return modules.has(id) ? id : fb;
}

function safeScore(mod, s) {
  try {
    const v = typeof mod.score === 'function' ? Number(mod.score(s)) : 0;
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  } catch {
    return 0;
  }
}

/**
 * Guess the language of a lyric. Script decides for kana (ja), hangul (ko), cyrillic (ru), Thai (th) and hanzi
 * (zh, or the fallback when it is ja / yue). Latin text is scored by every loaded language; the fallback
 * wins near-ties so ambiguous syllables ("la", "na") stay in the voicebank's language, and a non-English
 * fallback keeps every syllable it can plausibly read unless another language is clearly better (a confident
 * reading plus diacritics, several words or a word of 4+ letters: 'hello' under 'pl' is still English).
 * @param {string} lyric
 * @param {string} [fallback='en']
 * @returns {string} a loaded language id
 */
export function detectLanguage(lyric, fallback = 'en') {
  const fb = modules.has(fallback) ? fallback : 'en';
  const s = clean(lyric);
  if (!s) return fb;
  const ex = explicitLanguage(s);
  if (ex && ex.id !== 'raw') return pick(ex.id, fb);
  const key = fb + '\u0000' + s;
  const hit = DETECT_CACHE.get(key);
  if (hit) return hit;
  const res = detectUncached(s, fb);
  if (DETECT_CACHE.size > 5000) DETECT_CACHE.clear();
  DETECT_CACHE.set(key, res);
  return res;
}

function detectUncached(s, fb) {
  const c = scriptCounts(s);
  if (c.kana) return pick('ja', fb);
  if (c.hangul) return pick('ko', fb);
  if (c.han) {
    // written Cantonese (佢 嘅 咗 喺 冇 …: characters Mandarin and Japanese do not use) is Cantonese
    if (fb !== 'yue' && modules.has('yue') && safeScore(modules.get('yue'), s) >= 0.95) return 'yue';
    if ((fb === 'ja' || fb === 'yue' || fb === 'zh') && modules.has(fb)) return fb;
    for (const id of ['zh', 'yue', 'ja']) if (modules.has(id)) return id;
    return fb;
  }
  if (c.cyrillic) return pick('ru', fb);
  if (c.thai) return pick('th', fb);
  if (!c.latin) return fb;
  let best = null;
  let bestScore = -1;
  const scores = new Map();
  for (const [id, mod] of modules) {
    const v = safeScore(mod, s);
    scores.set(id, v);
    if (v > bestScore) { best = id; bestScore = v; }
  }
  const fbScore = scores.get(fb) ?? 0;
  if (fbScore > 0 && fbScore >= bestScore - 0.15) return fb;
  // A non-English voice keeps its own language for any syllable it can plausibly read ('can', 'la', 'mi' under
  // an Italian voice; 'ko', 'sen' under a Polish one): OpenUtau never auto-detects and Synthesizer V leaves
  // ordinary syllables in the voice language. It switches only on clear evidence: a confident (>= 0.9) reading
  // well above the voice language's, plus diacritics, several words or a word of 4+ letters ('hello', 'baby').
  // The implicit default 'en' keeps the plain score comparison.
  if (fb !== 'en') {
    const letters = (s.match(/\p{L}/gu) || []).length;
    if (fbScore >= 0.1 || (letters <= 3 && fallbackReads(s, fb))) {
      const clear = bestScore >= 0.9 && bestScore - fbScore >= 0.4
        && (letters >= 4 || /[^\x00-\x7f]/.test(s) || /\s/.test(s));
      if (!clear) return fb;
    }
  }
  if (best && bestScore >= 0.2) return best;
  return fb;
}

/** Can the fallback language module read the lyric on its own (no fallback vowel, nothing unknown)? */
function fallbackReads(s, fb) {
  const mod = modules.get(fb);
  if (!mod) return false;
  const r = sanitizeResult(callModule(mod, fb, s, {}), fb);
  return !unreadable(r) && r.unknown == null;
}

/**
 * The language a non-Latin script names without guessing (kana -> ja, hangul -> ko, Thai -> th, cyrillic -> ru;
 * hanzi -> detectLanguage, which keeps L when L is ja / zh / yue), or null when that is L itself, the text has
 * Latin letters (those get the English retry) or the language is not loaded.
 * @param {string} text @param {string} L the language that could not read the text @returns {string|null}
 */
function scriptLanguage(text, L) {
  const c = scriptCounts(text);
  if (c.latin) return null;
  let id = null;
  if (c.kana) id = 'ja';
  else if (c.hangul) id = 'ko';
  else if (c.han) id = detectLanguage(text, L);
  else if (c.cyrillic) id = 'ru';
  else if (c.thai) id = 'th';
  return id && id !== L && modules.has(id) ? id : null;
}

/**
 * Did a language module fail to read the lyric? Empty output, or the neutral vowel that ja.js / ko.js return
 * for text they cannot read ({ phonemes: ['a'], unknown: true }; an unknown *list* is a partial raw reading).
 */
function unreadable(res) {
  if (!res || !res.phonemes.length) return true;
  return res.unknown === true && !res.syllables && res.phonemes.length === 1 && res.phonemes[0] === 'a';
}

// ---------------------------------------------------------------- phonemize

function sanitizeList(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const p of list) {
    if (typeof p !== 'string' || !p) continue;
    if (isPhoneme(p)) { out.push(p); continue; }
    const m = raw.toUnified(p);
    if (m) out.push(...m);
  }
  return out;
}

function sanitizeResult(res, lang) {
  const phonemes = sanitizeList(res?.phonemes);
  const out = { phonemes, lang };
  if (Array.isArray(res?.syllables) && res.syllables.length) {
    const syl = res.syllables.map(sanitizeList).filter((x) => x.length);
    const flat = syl.flat();
    if (flat.length === phonemes.length && flat.every((p, i) => p === phonemes[i])) out.syllables = syl;
  }
  if (res && typeof res === 'object') {
    for (const k of Object.keys(res)) if (!(k in out) && k !== 'phonemes' && k !== 'syllables') out[k] = res[k];
  }
  return out;
}

function callModule(mod, id, s, ctx) {
  try {
    return mod.phonemize(s, ctx);
  } catch (err) {
    warnOnce('run:' + id, `[cantora] phonemizer "${id}" failed on "${s}":`, err?.message || err);
    return null;
  }
}

// ---------------------------------------------------------------- user pronunciation dictionary

const DICT_TAG = Symbol.for('cantora.userDict');
const DICT_CACHE = new WeakMap();
const EMPTY_DICT_SIG = '';

/** Language names used by dictionary files (Synthesizer V) -> language ids. */
const LANG_ALIASES = {
  english: 'en', japanese: 'ja', jp: 'ja', mandarin: 'zh', chinese: 'zh', cn: 'zh', 'zh-cn': 'zh', 'zh-tw': 'zh',
  cantonese: 'yue', 'zh-yue': 'yue', 'zh-hk': 'yue', korean: 'ko', kr: 'ko', spanish: 'es', italian: 'it',
  french: 'fr', german: 'de', portuguese: 'pt', 'pt-br': 'pt', russian: 'ru', polish: 'pl', pol: 'pl', 'pl-pl': 'pl',
  turkish: 'tr', tur: 'tr', 'tr-tr': 'tr', vietnamese: 'vi', vie: 'vi', 'vi-vn': 'vi', filipino: 'tl', fil: 'tl',
  tagalog: 'tl', tgl: 'tl', 'fil-ph': 'tl', 'tl-ph': 'tl', thai: 'th', tha: 'th', 'th-th': 'th',
  any: '*', all: '*', '': '*',
};

function dictLang(lang) {
  const l = typeof lang === 'string' ? lang.trim().toLowerCase() : '';
  if (Object.prototype.hasOwnProperty.call(LANG_ALIASES, l)) return LANG_ALIASES[l];
  return l || '*';
}

const OUTER_PUNCT_RE = /^[\s"'“”‘’«»「」『』（）()[\]{}.,!?;:，。！？；：、…·]+|[\s"'“”‘’«»「」『』（）()[\]{}.,!?;:，。！？；：、…·]+$/g;

/** Dictionary key of a word or lyric (NFC, outer punctuation removed, single spaces, lower case). */
function dictKey(word) {
  return clean(word).replace(OUTER_PUNCT_RE, '').replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Split a phoneme list into syllables around its vowels (V.CV, VC.CV, VC.CCV); undefined for one syllable.
 * @param {string[]} ph @returns {string[][]|undefined}
 */
function autoSyllables(ph) {
  const nuclei = [];
  ph.forEach((p, i) => { if (isVowel(p)) nuclei.push(i); });
  if (nuclei.length < 2) return undefined;
  const out = [];
  let start = 0;
  for (let k = 1; k < nuclei.length; k++) {
    const between = nuclei[k] - nuclei[k - 1] - 1;
    const cut = between <= 1 ? nuclei[k - 1] + 1 : nuclei[k - 1] + 2;
    out.push(ph.slice(start, cut));
    start = cut;
  }
  out.push(ph.slice(start));
  return out.filter((x) => x.length);
}

/** Parse a dictionary pronunciation -> { phonemes, syllables?, unknown? } or null when nothing is usable. */
function parsePronunciation(p) {
  let text;
  if (Array.isArray(p)) {
    text = p.every(Array.isArray) ? p.map((x) => x.join(' ')).join(' | ') : p.filter((x) => typeof x === 'string').join(' ');
  } else if (typeof p === 'string') {
    text = p;
  } else {
    return null;
  }
  const syl = [];
  const unknown = [];
  for (const part of text.split('|')) {
    if (!part.trim()) continue;
    const r = raw.parseRaw(part);
    if (r.unknown?.length) unknown.push(...r.unknown);
    if (r.phonemes.length) syl.push(r.phonemes);
  }
  if (!syl.length) return null;
  const phonemes = syl.flat();
  const out = { phonemes };
  const syllables = syl.length > 1 ? syl : autoSyllables(phonemes);
  if (syllables && syllables.length > 1) out.syllables = syllables;
  if (unknown.length) out.unknown = unknown;
  return out;
}

function hashText(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function makeDict(tables, fn) {
  let size = 0;
  const rows = [];
  if (tables) {
    for (const [lang, t] of tables) {
      for (const [k, e] of t) { size++; rows.push(`${lang}\u0001${k}\u0001${e.phonemes.join(' ')}\u0001${(e.syllables || []).map((s) => s.length).join(',')}`); }
    }
  }
  rows.sort();
  const signature = fn ? `fn:${typeof fn.signature === 'string' ? fn.signature : hashText(String(fn))}` : size ? `${size}:${hashText(rows.join('\u0002'))}` : EMPTY_DICT_SIG;
  const computed = new Map();
  /**
   * Entry for a word in the first matching language (then '*'), or null.
   * @param {string} word @param {string|string[]} [langs]
   */
  const lookup = (word, langs) => {
    const key = dictKey(word);
    if (!key) return null;
    const list = (Array.isArray(langs) ? langs : [langs]).map(dictLang).filter((l) => l !== '*');
    if (tables) {
      for (const l of [...list, '*']) {
        const e = tables.get(l)?.get(key);
        if (e) return e;
      }
    }
    if (fn) {
      const ck = `${list.join(',')}\u0001${key}`;
      if (computed.has(ck)) return computed.get(ck);
      let e = null;
      try {
        e = parsePronunciation(fn(clean(word), list[0] || '*'));
      } catch {
        e = null;
      }
      if (computed.size > 2000) computed.clear();
      computed.set(ck, e);
      return e;
    }
    return null;
  };
  return Object.freeze({ [DICT_TAG]: true, size, signature, lookup });
}

/**
 * Compile a user pronunciation dictionary (see the header for the accepted shapes). Compiled dictionaries and
 * null pass through; the result for an object is cached per object.
 * @returns {{ size: number, signature: string, lookup: (word: string, langs?: string|string[]) =>
 *            ({ phonemes: string[], syllables?: string[][], unknown?: string[] } | null) } | null}
 */
export function compileUserDict(input) {
  if (!input) return null;
  if (typeof input === 'object' && input[DICT_TAG]) return input;
  if (typeof input === 'function') {
    const hit = DICT_CACHE.get(input);
    if (hit) return hit;
    const d = makeDict(null, input);
    DICT_CACHE.set(input, d);
    return d;
  }
  if (typeof input !== 'object') return null;
  const cached = DICT_CACHE.get(input);
  if (cached) return cached;
  const tables = new Map();
  const add = (lang, word, pron) => {
    if (typeof word !== 'string' && typeof word !== 'number') return;
    const key = dictKey(String(word));
    if (!key) return;
    const e = parsePronunciation(pron);
    if (!e) return;
    const l = dictLang(lang);
    if (!tables.has(l)) tables.set(l, new Map());
    tables.get(l).set(key, e);
  };
  const addEntries = (list, lang) => {
    for (const e of list) {
      if (!e || typeof e !== 'object' || e.enabled === false || e.disabled === true) continue;
      add(e.lang ?? e.language ?? lang, e.word ?? e.w ?? e.lyric ?? e.grapheme, e.phonemes ?? e.p ?? e.phones ?? e.pronunciation);
    }
  };
  try {
    if (Array.isArray(input)) {
      addEntries(input, '*');
    } else if (input instanceof Map) {
      for (const [k, v] of input) add('*', k, v);
    } else if (Array.isArray(input.items) || Array.isArray(input.entries)) {
      addEntries(input.items || input.entries, input.language ?? input.lang ?? '*');
    } else {
      for (const [k, v] of Object.entries(input)) {
        const perLang = v && typeof v === 'object' && (k === '*' || /^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(k) || Object.prototype.hasOwnProperty.call(LANG_ALIASES, k.toLowerCase()));
        if (perLang && Array.isArray(v) && v.length && v.every((x) => x && typeof x === 'object' && !Array.isArray(x))) addEntries(v, k);
        else if (perLang && !Array.isArray(v)) for (const [w, p] of v instanceof Map ? v : Object.entries(v)) add(k, w, p);
        else add('*', k, v);
      }
    }
  } catch (err) {
    warnOnce('dict', '[cantora] user dictionary could not be read:', err?.message || err);
  }
  const d = makeDict(tables, null);
  DICT_CACHE.set(input, d);
  return d;
}

/** Stable signature of a dictionary for cache keys: '' when it is empty or missing. */
export function userDictSignature(dict) {
  return compileUserDict(dict)?.signature || EMPTY_DICT_SIG;
}

/**
 * phonemize() bound to a user dictionary (what an engine frontend calls as input.phonemize). Returns phonemize
 * itself when the dictionary is empty and no defaults are given. The bound function carries .userDict (null
 * without a dictionary), .signature (the dictionary signature, '' without one) and .options (the defaults).
 * @param {object|Function|null} dict see compileUserDict
 * @param {object} [defaults] ctx fields used when a call does not set them, e.g. { autoLanguage: false }
 *   (Synthesizer V "Automatic Language Detection" off) or { fallback: 'ja' }
 */
export function bindUserDict(dict, defaults) {
  const d = compileUserDict(dict);
  const hasDict = !!d && !!(d.size || d.signature);
  let opts = null;
  if (defaults && typeof defaults === 'object' && !Array.isArray(defaults)) {
    for (const k of Object.keys(defaults)) {
      if (k === 'userDict' || defaults[k] === undefined) continue;
      (opts || (opts = {}))[k] = defaults[k];
    }
  }
  if (!hasDict && !opts) return phonemize;
  if (opts) Object.freeze(opts);
  const bound = (lyric, lang = 'auto', ctx = {}) => {
    const c = { ...(ctx && typeof ctx === 'object' ? ctx : {}) };
    if (opts) for (const k of Object.keys(opts)) if (c[k] === undefined) c[k] = opts[k];
    if (hasDict) c.userDict = d;
    return phonemize(lyric, lang, c);
  };
  bound.userDict = hasDict ? d : null;
  bound.signature = hasDict ? d.signature : EMPTY_DICT_SIG;
  bound.options = opts;
  return bound;
}

/** Is automatic language handling on for this ctx? (off with autoLanguage: false or autoLanguageDetect: false) */
function autoLanguageOn(ctx) {
  return ctx.autoLanguage !== false && ctx.autoLanguageDetect !== false;
}

/** Look a lyric up in the dictionary: whole, then word by word. */
function fromUserDict(dict, s, langs, L, ctx) {
  const whole = dict.lookup(s, langs);
  if (whole) return dictHit([whole.syllables || [whole.phonemes]], L, whole.unknown);
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const hits = words.map((w) => dict.lookup(w, langs));
  if (!hits.some(Boolean)) return null;
  const parts = [];
  const unknown = [];
  for (let i = 0; i < words.length; i++) {
    const h = hits[i];
    if (h) {
      parts.push(h.syllables || [h.phonemes]);
      if (h.unknown) unknown.push(...h.unknown);
      continue;
    }
    const r = phonemize(words[i], L, { ...ctx, userDict: null, prev: words[i - 1] ?? ctx.prev ?? null, next: words[i + 1] ?? ctx.next ?? null });
    if (r.phonemes.length && !r.rest && !r.fallback) parts.push(r.syllables || [r.phonemes]);
  }
  return dictHit(parts, L, unknown);
}

function dictHit(parts, lang, unknown) {
  const syl = parts.flat().filter((x) => x.length).map((x) => x.slice());
  const phonemes = syl.flat();
  if (!phonemes.length) return null;
  const out = { phonemes, lang, userDict: true };
  if (syl.length > 1) out.syllables = syl;
  if (unknown && unknown.length) out.unknown = unknown.slice();
  return out;
}

/**
 * Convert one note's lyric to unified phonemes.
 * @param {string} lyric
 * @param {string} [lang='auto'] language id, or 'auto' to detect from the lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number, fallback?: string,
 *           userDict?: object|Function|null, autoLanguage?: boolean, autoLanguageDetect?: boolean }} [ctx]
 *   userDict: see the header (bindUserDict, compileUserDict); autoLanguage / autoLanguageDetect false: read the
 *   lyric only with the requested language (no English retry, no script rerouting, 'auto' = fallback)
 * @returns {{ phonemes: string[], syllables?: string[][], lang: string, extension?: true, rest?: true,
 *             breath?: true, raw?: true, unknown?: string[]|true, fallback?: true, userDict?: true,
 *             requestedLang?: string, tones?: number[] }}
 *   requestedLang: the language that was asked for, set when the lyric is in another script and was sung in that
 *   script's language `lang` instead (phonemize('か', 'es') -> lang 'ja', requestedLang 'es'); fallback: nothing
 *   could read the lyric, it is sung on a neutral 'a'.
 */
export function phonemize(lyric, lang = 'auto', ctx = {}) {
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  let s = clean(lyric);
  let L = typeof lang === 'string' && lang ? lang : 'auto';
  const fb = typeof ctx.fallback === 'string' && modules.has(ctx.fallback) ? ctx.fallback
    : typeof ctx.defaultLang === 'string' && modules.has(ctx.defaultLang) ? ctx.defaultLang
      : L !== 'auto' && modules.has(L) ? L : 'en';
  const outLang = () => (L !== 'auto' && L !== 'raw' ? L : fb);

  const ex = explicitLanguage(s);
  if (ex) { L = ex.id; s = ex.text; }

  if (REST.has(s)) return { phonemes: ['sil'], lang: outLang(), rest: true };
  if (isExtensionLyric(s)) return { phonemes: [], lang: outLang(), extension: true };
  // '息' is the UTAU breath alias in Japanese, but an ordinary syllable (xi) in Chinese (休息, 消息).
  const zhLike = (id) => id === 'zh' || id === 'yue';
  const breathKanji = s === '息' && (zhLike(L) || (L === 'auto' && zhLike(fb)));
  if (BREATH.has(s) && !breathKanji) return { phonemes: ['br'], lang: outLang(), breath: true };
  if (s === "'") return { phonemes: ['q'], lang: outLang() };
  if (L === 'raw') return rawResult(s, fb);

  // raw phoneme input: ".hh ax l ow" (Synthesizer V) or "[hh ah l ow]" / "word[hh ah l ow]" (OpenUtau)
  if (RAW_DOT_RE.test(s)) {
    const r = rawResult(s.slice(1), outLang());
    if (r.phonemes.length) return r;
  }
  const hint = /^(.*?)\[([^\]]*)\]\s*$/s.exec(s);
  if (hint && hint[2].trim()) {
    const r = rawResult(hint[2], outLang());
    if (r.phonemes.length) return r;
  }

  const requested = L;
  const auto = autoLanguageOn(ctx);
  if (L === 'auto' || !modules.has(L)) {
    if (L !== 'auto' && !modules.has(L)) {
      warnOnce('missing:' + L, `[cantora] phonemizer "${L}" is not available; ${auto ? 'detecting the language instead' : `using "${fb}" instead`}`);
    }
    // automatic language detection off: 'auto' means the fallback (voicebank) language
    L = auto ? detectLanguage(s, fb) : fb;
  }

  if (ctx.userDict) {
    const dict = compileUserDict(ctx.userDict);
    if (dict) {
      const langs = [L];
      if (requested !== L) langs.push(requested === 'auto' ? fb : requested);
      const hit = fromUserDict(dict, s, langs, L, ctx);
      if (hit) return hit;
    }
  }

  let text = s;
  let glottal = false;
  if (L !== 'en' && text.length > 1 && text[0] === "'") { text = text.slice(1); glottal = true; }

  const mctx = {
    ...ctx,
    prev: ctx.prev ?? null,
    next: ctx.next ?? null,
    tone: ctx.tone,
    extensions: Math.max(0, Number(ctx.extensions) | 0),
  };
  const mod = modules.get(L) || en;
  let res = sanitizeResult(callModule(mod, L, text, mctx), L);
  const flagged = res.unknown === true;

  if (auto && unreadable(res) && L !== 'en' && /[A-Za-z]/.test(text)) {
    // a language module could not read Latin text: try English rules before giving up
    const alt = sanitizeResult(callModule(en, 'en', text, mctx), 'en');
    if (!unreadable(alt)) res = alt;
  }
  if (auto && unreadable(res)) {
    // text in another unambiguous script (か under 'es', 안 under 'ja', привет under 'en'): sing it in that
    // script's language instead of a neutral vowel
    const alt = scriptLanguage(text, L);
    if (alt) {
      const r2 = sanitizeResult(callModule(modules.get(alt), alt, text, mctx), alt);
      if (!unreadable(r2)) res = { ...r2, requestedLang: L };
    }
  }
  if (unreadable(res)) {
    // unpronounceable lyric (emoji, punctuation, unsupported script): sing a neutral vowel so the note still sounds
    const out = { phonemes: ['a'], lang: L, fallback: true };
    if (flagged) out.unknown = true;
    return out;
  }
  if (glottal && isVowel(res.phonemes[0])) {
    res.phonemes = ['q', ...res.phonemes];
    if (res.syllables) res.syllables = [['q', ...res.syllables[0]], ...res.syllables.slice(1)];
  }
  return res;
}

/**
 * Spread a word's syllables over the note that carries it plus its melisma notes (Synthesizer V behaviour):
 * one syllable per note; extra notes hold the last vowel (empty arrays); when there are more syllables than
 * notes the last note takes the rest ("beautiful" over 2 notes -> "beau" + "tiful").
 * @param {string[][]} syllables
 * @param {number} noteCount
 * @returns {string[][]} exactly noteCount phoneme arrays
 */
export function distributeSyllables(syllables, noteCount) {
  const n = Math.max(1, noteCount | 0);
  const syl = Array.isArray(syllables) ? syllables.filter((x) => Array.isArray(x) && x.length) : [];
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i < n - 1) out.push(syl[i] ? syl[i].slice() : []);
    else out.push(syl.slice(i).flat());
  }
  return out;
}

// ---------------------------------------------------------------- splitLyrics

const SPECIAL_TOKEN_RE = /^(-+|\+[~*]?|R|r|sil|pau|br|breath|[~～ー])$/;

function genericSplit(text) {
  const out = [];
  for (const tok of String(text).split(/\s+/)) {
    if (!tok) continue;
    let latin = '';
    for (const ch of tok) {
      const k = charClass(ch.codePointAt(0));
      if (k === 'kana' || k === 'han' || k === 'hangul') {
        if (latin) { out.push(latin); latin = ''; }
        if (k === 'kana' && /[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]/.test(ch) && out.length) out[out.length - 1] += ch;
        else out.push(ch);
      } else if (k === 'other' && /[、。，．！？「」『』（）・…]/.test(ch)) {
        if (latin) { out.push(latin); latin = ''; }
      } else {
        latin += ch;
      }
    }
    if (latin) out.push(latin);
  }
  return out;
}

function safeSplit(mod, text, opts) {
  if (mod && typeof mod.splitLyrics === 'function') {
    try {
      const r = mod.splitLyrics(text, opts);
      if (Array.isArray(r)) return r.filter((x) => typeof x === 'string' && x.length);
    } catch (err) {
      warnOnce('split:' + (mod.meta?.id || '?'), '[cantora] splitLyrics failed:', err?.message || err);
    }
  }
  return genericSplit(text);
}

/**
 * safeSplit for one explicit language, but tokens with a language prefix ('pl:dzień', 'vie:yêu', 'ja:さくら',
 * 'raw:k a') stay one note each, as in 'auto' mode, whatever the module's own splitter makes of them. The text
 * between such tokens goes to the module unchanged (whitespace and line breaks included).
 */
function splitKeepingPrefixed(mod, text, opts) {
  const re = /\S+/g;
  const out = [];
  let from = 0;
  let any = false;
  let m;
  while ((m = re.exec(text))) {
    const tok = m[0];
    if (/[[\]]/.test(tok) || !explicitLanguage(tok)) continue;
    // inside an open phoneme group ("[k a ja:x]") the token belongs to the group
    if (text.lastIndexOf('[', m.index) > text.lastIndexOf(']', m.index)) continue;
    any = true;
    const chunk = text.slice(from, m.index);
    if (chunk.trim()) out.push(...safeSplit(mod, chunk, opts));
    out.push(tok);
    from = m.index + tok.length;
  }
  if (!any) return safeSplit(mod, text, opts);
  const rest = text.slice(from);
  if (rest.trim()) out.push(...safeSplit(mod, rest, opts));
  return out;
}

/** Split the text into runs of one script (Latin words, CJK, Hangul, Cyrillic, Thai) keeping special tokens. */
function scriptRuns(text) {
  const runs = [];
  const push = (kind, str) => {
    const lastRun = runs[runs.length - 1];
    if (lastRun && lastRun.kind === kind && kind !== 'keep') lastRun.text += ' ' + str;
    else runs.push({ kind, text: str });
  };
  const re = /\S*\[[^\]]*\]\S*|\S+/g;
  let m;
  while ((m = re.exec(text))) {
    const tok = m[0];
    if (tok.includes('[') || SPECIAL_TOKEN_RE.test(tok) || (tok[0] === '.' && /^\.[A-Za-z]/.test(tok))) { push('keep', tok); continue; }
    const ex = explicitLanguage(tok);
    if (ex) { push('keep', tok); continue; }
    // split a token at script boundaries ("Hello世界")
    let cur = '';
    let curKind = null;
    for (const ch of tok) {
      let k = charClass(ch.codePointAt(0));
      if (k === 'kana' || k === 'han') k = 'cjk';
      else if (k === 'digit' || k === 'other') k = curKind || 'latin';
      if (curKind && k !== curKind) { push(curKind, cur); cur = ''; }
      curKind = k;
      cur += ch;
    }
    if (cur) push(curKind, cur);
  }
  return runs;
}

/**
 * Split pasted lyrics into one lyric per note.
 * @param {string} text
 * @param {string} [lang='auto'] language id or 'auto' (mixed-language text is split per script run)
 * @param {{ fallback?: string, extension?: '-'|'+' }} [opts]
 * @returns {string[]}
 */
export function splitLyrics(text, lang = 'auto', opts = {}) {
  const s = String(text ?? '').normalize('NFC');
  if (!s.trim()) return [];
  opts = opts && typeof opts === 'object' ? opts : {};
  // extension notes as '+' (OpenUtau) instead of '-' (Synthesizer V), for every language module
  const ext = typeof opts.extension === 'string' && opts.extension !== '-' && isExtensionLyric(opts.extension) ? opts.extension.trim() : null;
  const withExt = (list) => (ext ? list.map((x) => (x === '-' ? ext : x)) : list);
  if (lang && lang !== 'auto' && modules.has(lang)) return withExt(splitKeepingPrefixed(modules.get(lang), s, opts));
  const fb = typeof opts.fallback === 'string' && modules.has(opts.fallback) ? opts.fallback : 'en';
  const out = [];
  for (const run of scriptRuns(s)) {
    if (run.kind === 'keep') { out.push(run.text); continue; }
    let id = fb;
    if (run.kind === 'cjk') id = detectLanguage(run.text.replace(/\s+/g, ''), fb);
    else if (run.kind === 'hangul') id = pick('ko', fb);
    else if (run.kind === 'cyrillic') id = pick('ru', fb);
    else if (run.kind === 'thai') id = pick('th', fb);
    else id = detectLanguage(run.text, fb);
    out.push(...safeSplit(modules.get(id), run.text, opts));
  }
  return withExt(out);
}
