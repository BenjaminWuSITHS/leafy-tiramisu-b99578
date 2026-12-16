// (1.1.10) websing: copied from Cantora src/synth/phonemizers/ja.js
// Japanese phonemizer (G2P): hiragana, katakana and romaji -> unified phoneme symbols (src/synth/phonemes.js).
//
// Accepted input
//   * hiragana / katakana (full or half width, combining or spacing dakuten), one or more morae per note
//   * small-kana combinations (きゃ, しゃ, ちぇ, ふぁ, てぃ, とぅ, うぃ, ヴァ, つぁ, くぁ, …)
//   * っ/ッ -> 'cl' (geminate closure), ん/ン -> 'N' (moraic nasal), ー/〜 -> previous vowel, を -> o,
//     ゝゞヽヾ iteration marks; は/へ are NOT treated as particles (a singer reads them as written)
//   * romaji: Hepburn (shi chi tsu fu ji), Kunrei (si ti→see note, tu→see note, hu zi tya sya),
//     IME spellings (xtu ltsu dhi thi who) and the usual UTAU conventions:
//       ti = てぃ, tu = とぅ, di = でぃ, du = どぅ (as in UTAU romaji voicebanks and Synthesizer V),
//       wo = を (o), nn / n' / n before a consonant = ん, doubled consonant = っ, ā / a- = long vowel
//   * UTAU VCV-style lyrics: "a か", "- か", "n か", "a ka" -> the CV part only
//   * UTAU tone suffixes ("かC4", "か_D#4") are ignored
//
// Mapping: a i ux e o (Japanese u is unrounded 'ux'), k g s z t d n h m y w p b v, r -> 'dx' (tap),
// し sy, じ/ぢ jy, ち cy, つ ts, ひ hy, ふ F, に ny, ざ行 -> 'dz' at the start of a phrase or after ん, else 'z'.

export const meta = { id: 'ja', name: 'Japanese', native: '日本語' };

// ---------------------------------------------------------------------------------------------------------
// Tables

/** Plain (non-small) hiragana -> phonemes. Order matters for the reverse map: the first spelling wins. */
const BASE_TABLE = `
あ a|い i|う ux|え e|お o
か k a|き k i|く k ux|け k e|こ k o
が g a|ぎ g i|ぐ g ux|げ g e|ご g o
さ s a|し sy i|す s ux|せ s e|そ s o
ざ z a|じ jy i|ず z ux|ぜ z e|ぞ z o
た t a|ち cy i|つ ts ux|て t e|と t o
だ d a|ぢ jy i|づ z ux|で d e|ど d o
な n a|に ny i|ぬ n ux|ね n e|の n o
は h a|ひ hy i|ふ F ux|へ h e|ほ h o
ば b a|び b i|ぶ b ux|べ b e|ぼ b o
ぱ p a|ぴ p i|ぷ p ux|ぺ p e|ぽ p o
ま m a|み m i|む m ux|め m e|も m o
や y a|ゆ y ux|よ y o
ら dx a|り dx i|る dx ux|れ dx e|ろ dx o
わ w a|ゐ i|ゑ e|を o
ゔ v ux|ゕ k a|ゖ k e`;

/** @type {Map<string, string[]>} */
const BASE = new Map();
for (const item of BASE_TABLE.split(/[|\n]/)) {
  const t = item.trim();
  if (!t) continue;
  const [kana, ...ph] = t.split(/\s+/);
  BASE.set(kana, ph);
}

/** Small kana: vowel they contribute and how they combine. */
const SMALL = new Map([
  ['ぁ', { v: 'a', kind: 'v' }], ['ぃ', { v: 'i', kind: 'v' }], ['ぅ', { v: 'ux', kind: 'v' }],
  ['ぇ', { v: 'e', kind: 'v' }], ['ぉ', { v: 'o', kind: 'v' }],
  ['ゃ', { v: 'a', kind: 'y' }], ['ゅ', { v: 'ux', kind: 'y' }], ['ょ', { v: 'o', kind: 'y' }],
  ['ゎ', { v: 'a', kind: 'w' }],
]);

/** Combinations whose usual reading differs from the generic rule. */
const COMBO_OVERRIDE = new Map([
  ['ふゅ', ['hy', 'ux']],
]);

/** Katakana-only letters without a hiragana counterpart. */
const KATA_ONLY = new Map([
  ['ヷ', ['v', 'a']], ['ヸ', ['v', 'i']], ['ヹ', ['v', 'e']], ['ヺ', ['v', 'o']],
]);

const PALATAL = new Set(['sy', 'jy', 'cy', 'ny', 'hy', 'y', 'zy']);
const VOWELS = new Set(['a', 'i', 'ux', 'e', 'o']);
const LONG_MARKS = new Set(['ー', '〜', '~', '-', '～', '―', '‐']);

/** Lyrics that mean "rest" / "breath" when they appear as a neighbour (ctx.prev). */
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

/**
 * Combine a base mora with a following small kana (generic rule, see COMBO_OVERRIDE for exceptions).
 * @param {string[]} basePh @param {{v:string, kind:string}} small @returns {string[]}
 */
function combine(basePh, small) {
  const v = basePh[basePh.length - 1];
  const cons = basePh.slice(0, -1);
  const last = cons[cons.length - 1];
  const sv = small.v;
  if (small.kind === 'y') {
    if (!cons.length) return ['y', sv];
    return PALATAL.has(last) ? [...cons, sv] : [...cons, 'y', sv];
  }
  if (small.kind === 'w') return [...cons, 'w', 'a'];
  if (v === sv) return [...basePh, sv]; // かぁ: elongated vowel
  if (v === 'i') {
    if (!cons.length) return ['y', sv]; // いぇ
    return PALATAL.has(last) ? [...cons, sv] : [...cons, 'y', sv]; // ちぇ / きぇ
  }
  if (v === 'ux') {
    if (!cons.length) return ['w', sv]; // うぃ うぇ うぉ
    if (last === 'k' || last === 'g') return [...cons, 'w', sv]; // くぁ ぐぁ
    return [...cons, sv]; // ふぁ つぁ ゔぁ すぃ ずぃ
  }
  if (!cons.length) return [...basePh, sv];
  return [...cons, sv]; // てぃ でぃ とぅ どぅ
}

// --- romaji ------------------------------------------------------------------------------------------------

const R_VOWELS = { a: 'a', i: 'i', u: 'ux', e: 'e', o: 'o' };
const R_ONSETS = {
  '': [], k: ['k'], g: ['g'], s: ['s'], z: ['z'], t: ['t'], d: ['d'], n: ['n'], h: ['h'], b: ['b'], p: ['p'],
  m: ['m'], y: ['y'], r: ['dx'], l: ['dx'], w: ['w'], f: ['F'], v: ['v'], j: ['jy'], sh: ['sy'], ch: ['cy'],
  ts: ['ts'], dz: ['dz'], c: ['k'],
  ky: ['k', 'y'], gy: ['g', 'y'], sy: ['sy'], shy: ['sy'], zy: ['jy'], jy: ['jy'], ty: ['cy'], cy: ['cy'],
  chy: ['cy'], dy: ['d', 'y'], ny: ['ny'], hy: ['hy'], by: ['b', 'y'], py: ['p', 'y'], my: ['m', 'y'],
  ry: ['dx', 'y'], ly: ['dx', 'y'], vy: ['v', 'y'], fy: ['hy'],
  kw: ['k', 'w'], gw: ['g', 'w'], q: ['k', 'w'], th: ['t', 'y'], dh: ['d', 'y'], wh: ['w'], tw: ['t', 'w'],
  dw: ['d', 'w'],
};
const R_OVERRIDE = {
  si: ['sy', 'i'], zi: ['jy', 'i'], ni: ['ny', 'i'], hi: ['hy', 'i'], hu: ['F', 'ux'], wo: ['o'],
  ci: ['sy', 'i'], ce: ['s', 'e'], dzi: ['jy', 'i'], twa: null, twi: null, twe: null, two: null,
  dwa: null, dwi: null, dwe: null, dwo: null, // only twu / dwu are real IME spellings
};

/** @type {Map<string, string[]>} romaji syllable -> phonemes */
const ROMAJI = new Map();
for (const [on, oph] of Object.entries(R_ONSETS)) {
  for (const [vk, vp] of Object.entries(R_VOWELS)) {
    const key = on + vk;
    let ph = [...oph, vp];
    const g = ph[ph.length - 2];
    if (g === 'y' && vp === 'i') ph.splice(ph.length - 2, 1); // kyi -> k i, thi -> t i, yi -> i
    else if (g === 'w' && vp === 'ux') ph.splice(ph.length - 2, 1); // wu -> ux, twu -> t ux
    if (Object.prototype.hasOwnProperty.call(R_OVERRIDE, key)) {
      if (R_OVERRIDE[key] === null) continue;
      ph = R_OVERRIDE[key].slice();
    }
    ROMAJI.set(key, ph);
  }
}
const ROMAJI_CL = new Set(['xtu', 'xtsu', 'ltu', 'ltsu']);
const ROMAJI_MAXLEN = 4;
const MACRON = { 'ā': 'a', 'ī': 'i', 'ū': 'u', 'ē': 'e', 'ō': 'o', 'â': 'a', 'î': 'i', 'û': 'u', 'ê': 'e', 'ô': 'o' };
const LONE = {
  sh: ['sy'], ch: ['cy'], ts: ['ts'], dz: ['dz'], k: ['k'], g: ['g'], s: ['s'], z: ['z'], t: ['t'], d: ['d'],
  h: ['h'], f: ['F'], b: ['b'], p: ['p'], m: ['m'], r: ['dx'], l: ['dx'], j: ['jy'], v: ['v'], c: ['k'], q: ['k'],
};
const isRVowel = (c) => c === 'a' || c === 'i' || c === 'u' || c === 'e' || c === 'o';
const isRCons = (c) => !!c && /[bcdfghjklmpqrstvwxyz]/.test(c);

// ---------------------------------------------------------------------------------------------------------
// Normalisation and character classes

/** NFKC (half-width -> full-width kana, full-width ASCII -> ASCII) with spacing dakuten turned combining. */
function norm(s) {
  return String(s ?? '').replace(/゛/g, '゙').replace(/゜/g, '゚').normalize('NFKC');
}

const isHiraCode = (c) => (c >= 0x3041 && c <= 0x3096) || c === 0x309D || c === 0x309E;
const isKataCode = (c) => (c >= 0x30A1 && c <= 0x30FA) || c === 0x30FD || c === 0x30FE;
const isKanaChar = (ch) => {
  const c = ch.codePointAt(0);
  return isHiraCode(c) || isKataCode(c) || c === 0x30FC;
};
const KANA_RE = /[ぁ-ゖゝゞァ-ヺー-ヾㇰ-ㇿ]/;
const HANGUL_RE = /[가-힣ㄱ-ㆎᄀ-ᇿ]/;
const HAN_RE = /\p{Script=Han}/u;
const LATIN_RUN_CHAR = /[A-Za-z'\-āīūēōâîûêôĀĪŪĒŌÂÎÛÊÔ]/;

/** Katakana -> hiragana for one character (other characters unchanged). */
function hira(ch) {
  const c = ch.codePointAt(0);
  if (c >= 0x30A1 && c <= 0x30F6) return String.fromCodePoint(c - 0x60);
  if (c === 0x30FD || c === 0x30FE) return String.fromCodePoint(c - 0x60); // ヽヾ -> ゝゞ
  return ch;
}

/** Voiced (dakuten) version of a hiragana character, or the character itself. */
function voiced(ch) {
  const v = (ch + '゙').normalize('NFC');
  return v.length === 1 ? v : ch;
}

/** Strip a leading language tag such as "ja:" (handled by index.js, but tolerated here). */
function stripLangTag(s) {
  return s.replace(/^[a-z]{2,3}(?:-[a-z]{2,4})?:(?=\S)/i, '');
}

/** UTAU tone suffix ("かC4", "か_D#4"), removed only when something remains. */
function stripToneSuffix(s) {
  const r = s.replace(/_?[A-G](?:#|b|♯|♭)?[1-7]$/, '');
  return r.trim() ? r : s;
}

const VCV_HEADS = new Set(['a', 'i', 'u', 'e', 'o', 'n', 'N', '-', 'R', 'r', '*', '_', 'あ', 'い', 'う', 'え', 'お',
  'ん', 'ア', 'イ', 'ウ', 'エ', 'オ', 'ン', 'ー']);

/** "a か" / "- か" / "n ka" (UTAU VCV aliases) -> "か" / "ka". */
function stripVCV(s) {
  const m = /^(\S+)\s+(\S[\s\S]*)$/.exec(s);
  if (m && VCV_HEADS.has(m[1])) return m[2].trim();
  return s;
}

function prepare(lyric) {
  let s = norm(lyric).trim();
  s = stripLangTag(s);
  s = stripVCV(s);
  s = stripToneSuffix(s);
  return s.trim();
}

// ---------------------------------------------------------------------------------------------------------
// Tokenizer

/**
 * @typedef {{ kind: 'mora', ph: string[], src: string }
 *         | { kind: 'cl', src: string } | { kind: 'N', src: string } | { kind: 'long', src: string }
 *         | { kind: 'lone', ph: string[], src: string }} Unit
 */

/**
 * Read one kana unit at s[i] (s already normalized). Returns null for non-kana.
 * @param {string} s @param {number} i @param {{base: string|null}} state
 * @returns {{ unit: Unit|null, len: number } | null}
 */
function readKana(s, i, state) {
  const ch = s[i];
  if (!isKanaChar(ch)) return null;
  if (ch === 'ー') return { unit: { kind: 'long', src: ch }, len: 1 };
  if (KATA_ONLY.has(ch)) {
    state.base = null;
    return { unit: { kind: 'mora', ph: KATA_ONLY.get(ch).slice(), src: ch }, len: 1 };
  }
  let h = hira(ch);
  let len = 1;
  if (h === 'ゝ' || h === 'ゞ') {
    if (!state.base) return { unit: null, len: 1 };
    h = h === 'ゞ' ? voiced(state.base) : state.base;
  }
  if (h === 'っ') return { unit: { kind: 'cl', src: ch }, len: 1 };
  if (h === 'ん') { state.base = 'ん'; return { unit: { kind: 'N', src: ch }, len: 1 }; }
  const small = SMALL.get(h);
  let ph = BASE.get(h);
  if (!ph && small) {
    // small kana with no base in front of it: read as the full-size kana
    ph = small.kind === 'y' ? ['y', small.v] : small.kind === 'w' ? ['w', 'a'] : [small.v];
    state.base = null;
    return { unit: { kind: 'mora', ph, src: ch }, len: 1 };
  }
  if (!ph) return { unit: null, len: 1 };
  state.base = h;
  ph = ph.slice();
  const nx = s[i + 1];
  if (nx) {
    const nh = hira(nx);
    const sm = SMALL.get(nh);
    if (sm) {
      ph = COMBO_OVERRIDE.get(h + nh)?.slice() ?? combine(ph, sm);
      len = 2;
    }
  }
  return { unit: { kind: 'mora', ph, src: s.slice(i, i + len) }, len };
}

/**
 * Parse a run of Latin letters as romaji.
 * @param {string} run @returns {{ units: Unit[], ok: boolean }} ok = strictly valid romaji
 */
function parseRomaji(run) {
  // macron / circumflex vowels are long vowels: ō -> o-
  run = run.replace(/[āīūēōâîûêôĀĪŪĒŌÂÎÛÊÔ]/g, (c) => {
    const v = MACRON[c.toLowerCase()];
    return (c === c.toLowerCase() ? v : v.toUpperCase()) + '-';
  });
  const s = run.toLowerCase();
  /** @type {Unit[]} */
  const units = [];
  let ok = true;
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "'") { i++; continue; }
    if (LONG_MARKS.has(c)) { units.push({ kind: 'long', src: run[i] }); i++; continue; }
    let matchedCl = false;
    for (const k of ROMAJI_CL) {
      if (s.startsWith(k, i)) { units.push({ kind: 'cl', src: run.slice(i, i + k.length) }); i += k.length; matchedCl = true; break; }
    }
    if (matchedCl) continue;
    if (c === 'n') {
      const n1 = s[i + 1];
      if (n1 === "'") { units.push({ kind: 'N', src: run.slice(i, i + 2) }); i += 2; continue; }
      if (n1 === 'n') {
        const n2 = s[i + 2];
        if (n2 && (isRVowel(n2) || n2 === 'y')) { units.push({ kind: 'N', src: run[i] }); i += 1; continue; }
        units.push({ kind: 'N', src: run.slice(i, i + 2) });
        i += 2;
        continue;
      }
      if (!n1 || !(isRVowel(n1) || n1 === 'y')) { units.push({ kind: 'N', src: run[i] }); i++; continue; }
    }
    if (c === 'm' && (s[i + 1] === 'b' || s[i + 1] === 'p' || s[i + 1] === 'm')) {
      units.push({ kind: 'N', src: run[i] });
      i++;
      continue;
    }
    if (isRCons(c) && c !== 'y' && c !== 'w') {
      if (s[i + 1] === c || (c === 't' && s[i + 1] === 'c' && s[i + 2] === 'h')) {
        units.push({ kind: 'cl', src: run[i] });
        i++;
        continue;
      }
    }
    let matched = false;
    for (let len = Math.min(ROMAJI_MAXLEN, s.length - i); len >= 1; len--) {
      const ph = ROMAJI.get(s.substr(i, len));
      if (ph) {
        units.push({ kind: 'mora', ph: ph.slice(), src: run.slice(i, i + len) });
        i += len;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    ok = false;
    const two = s.substr(i, 2);
    if (LONE[two]) { units.push({ kind: 'lone', ph: LONE[two].slice(), src: run.slice(i, i + 2) }); i += 2; continue; }
    if (LONE[c]) { units.push({ kind: 'lone', ph: LONE[c].slice(), src: run[i] }); i++; continue; }
    i++; // w / y / x / other letters that cannot stand alone
  }
  return { units, ok };
}

/**
 * Tokenize a prepared lyric into units.
 * @param {string} s @returns {{ units: Unit[], unknown: boolean, kana: boolean, romajiOk: boolean }}
 */
function tokenize(s) {
  /** @type {Unit[]} */
  const units = [];
  const state = { base: null };
  let unknown = false;
  let kana = false;
  let romajiOk = true;
  let sawLatin = false;
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch) || ch === '゙' || ch === '゚') { i++; continue; } // stray dakuten: ignore
    const k = readKana(s, i, state);
    if (k) {
      kana = true;
      if (k.unit) units.push(k.unit);
      i += k.len;
      continue;
    }
    if (ch === '〜' || ch === '~' || ch === '～') { units.push({ kind: 'long', src: ch }); i++; continue; }
    if (LATIN_RUN_CHAR.test(ch)) {
      let j = i;
      while (j < s.length && LATIN_RUN_CHAR.test(s[j])) j++;
      const r = parseRomaji(s.slice(i, j));
      sawLatin = true;
      if (!r.ok) romajiOk = false;
      units.push(...r.units);
      state.base = null;
      i = j;
      continue;
    }
    unknown = true; // kanji, punctuation, other scripts: not readable without a dictionary
    i += ch.length;
  }
  return { units, unknown, kana, romajiOk: sawLatin && romajiOk };
}

// ---------------------------------------------------------------------------------------------------------
// Phonemization

function lastVowelOf(ph) {
  for (let i = ph.length - 1; i >= 0; i--) {
    if (VOWELS.has(ph[i]) || ph[i] === 'N') return ph[i];
  }
  return null;
}

/** Context of the previous note: 'start' (phrase start), 'open' (unknown but sounding) or phonemes. */
function prevContext(prev) {
  if (prev == null) return { mode: 'start' };
  const raw = String(prev).trim();
  if (REST_LYRICS.has(raw.toLowerCase())) return { mode: 'start' };
  if (/^[-+]/.test(raw) || raw.startsWith('.') || /^\[.*\]$/.test(raw)) return { mode: 'open' };
  const r = core(raw, null);
  if (!r.groups.length) return { mode: 'open' };
  return { mode: 'ph', ph: r.groups.flat() };
}

/**
 * Core conversion. ctxPrev = result of prevContext() or null (no context resolution).
 * @returns {{ groups: string[][], extension: boolean, unknown: boolean }}
 */
function core(lyric, ctxPrev) {
  const s = prepare(lyric);
  if (!s) return { groups: [], extension: false, unknown: true };
  const tk = tokenize(s);
  /** @type {string[][]} */
  const groups = [];
  let pending = [];
  let extension = false;
  for (const u of tk.units) {
    if (u.kind === 'mora') {
      groups.push([...pending, ...u.ph]);
      pending = [];
    } else if (u.kind === 'cl' || u.kind === 'lone') {
      const add = u.kind === 'cl' ? ['cl'] : u.ph;
      if (groups.length) groups[groups.length - 1].push(...add);
      else pending.push(...add);
    } else if (u.kind === 'N') {
      groups.push([...pending, 'N']);
      pending = [];
    } else if (u.kind === 'long') {
      let v = null;
      for (let g = groups.length - 1; g >= 0 && !v; g--) v = lastVowelOf(groups[g]);
      if (!v && ctxPrev?.mode === 'ph') v = lastVowelOf(ctxPrev.ph);
      if (v) { groups.push([...pending, v]); pending = []; } else if (!groups.length) extension = true;
    }
  }
  if (pending.length) {
    if (groups.length) groups[groups.length - 1].push(...pending);
    else groups.push(pending);
  }
  // ざ行: affricate [dz] at the start of a phrase and after ん, fricative [z] between vowels.
  for (let g = 0; g < groups.length; g++) {
    if (groups[g][0] !== 'z') continue;
    let before;
    if (g > 0) before = groups[g - 1][groups[g - 1].length - 1];
    else if (!ctxPrev || ctxPrev.mode === 'start') before = null;
    else if (ctxPrev.mode === 'ph') before = ctxPrev.ph[ctxPrev.ph.length - 1];
    else before = 'a';
    if (before == null || before === 'N') groups[g][0] = 'dz';
  }
  return { groups, extension: extension && !groups.length, unknown: tk.unknown };
}

/**
 * Convert one note lyric to unified phonemes.
 * @param {string} lyric
 * @param {{prev?: string|null, next?: string|null, tone?: number, extensions?: any}} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: boolean, unknown?: boolean }}
 */
export function phonemize(lyric, ctx = {}) {
  const special = specialLyric(lyric);
  if (special) return special;
  const pc = prevContext(ctx?.prev);
  const r = core(lyric, pc);
  if (!r.groups.length) {
    if (r.extension) return { phonemes: [], extension: true };
    // Nothing readable (kanji or symbols): sing a neutral vowel and flag it so the UI can warn.
    return { phonemes: ['a'], unknown: true };
  }
  const phonemes = r.groups.flat();
  /** @type {{ phonemes: string[], syllables?: string[][] }} */
  const out = { phonemes };
  if (r.groups.length > 1) out.syllables = r.groups.map((g) => g.slice());
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Lyric splitting

const SPECIAL_TOKENS = new Set(['-', '+', '+~', '+*', 'R', 'r', 'br', 'breath', 'sil', 'pau', '息', 'SP', 'AP']);
const isSpecialToken = (t) => SPECIAL_TOKENS.has(t) || /^\+\d+$/.test(t) || /^\.[A-Za-z]/.test(t) || /^\[.*\]$/.test(t);

/**
 * Split whitespace-separated text into tokens, keeping "quoted text" and [phoneme hints] whole.
 * @param {string} text @returns {{ text: string, keep: boolean }[]}
 */
function splitTokens(text) {
  const out = [];
  const re = /"([^"]*)"|“([^”]*)”|(\[[^\]]*\])|(\S+?)(?=\s|"|“|\[|$)|(\S+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] != null || m[2] != null) {
      const q = (m[1] ?? m[2]).trim();
      if (q) out.push({ text: q, keep: true });
    } else if (m[3] != null) {
      // a phonetic hint glued to the previous lyric ("か[k a]") or standing alone
      const prevEnd = m.index > 0 ? text[m.index - 1] : ' ';
      if (out.length && !/\s/.test(prevEnd)) { out[out.length - 1].text += m[3]; out[out.length - 1].keep = true; } else out.push({ text: m[3], keep: true });
    } else {
      const t = m[4] ?? m[5];
      out.push({ text: t, keep: isSpecialToken(t) });
    }
  }
  return out;
}

/**
 * Split pasted Japanese text into per-note lyrics: one mora per note. Small kana stay with the previous
 * kana (きゃ), っ attaches to the previous mora as its coda (さっ|か), ん is its own mora, ー becomes the
 * extension lyric "-". Romaji words are split into morae when they are valid romaji; kanji and other
 * scripts get one character / word per note.
 * @param {string} text @returns {string[]}
 */
export function splitLyrics(text) {
  const out = [];
  if (text == null) return out;
  const s = norm(text);
  for (const tok of splitTokens(s)) {
    if (tok.keep) { out.push(tok.text); continue; }
    splitWord(tok.text, out);
  }
  return out;
}

function splitWord(w, out) {
  let pendingCl = '';
  let lastKana = false; // last pushed piece is a kana mora that small kana / っ may attach to
  let base = null;
  let i = 0;
  const push = (p, kana) => { out.push(p); lastKana = kana; };
  while (i < w.length) {
    const cp = w.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    if (isKanaChar(ch)) {
      const h = hira(ch);
      if (h === 'ー') { push('-', false); i++; continue; }
      if (h === 'っ') {
        if (lastKana) out[out.length - 1] += ch;
        else pendingCl += ch;
        i++;
        continue;
      }
      if (SMALL.has(h) && lastKana && out.length) { out[out.length - 1] += ch; i++; continue; }
      let piece = ch;
      if (h === 'ゝ' || h === 'ゞ') {
        if (!base) { i++; continue; }
        piece = h === 'ゞ' ? voiced(base) : base;
        if (isKataCode(cp)) piece = toKatakana(piece);
      } else if (BASE.has(h) || KATA_ONLY.has(ch)) base = h;
      push(pendingCl + piece, h !== 'ん');
      pendingCl = '';
      i++;
      continue;
    }
    if (ch === '゙' || ch === '゚') { if (out.length) out[out.length - 1] += ch; i++; continue; }
    if (ch === '〜' || ch === '～') { push('-', false); i++; continue; }
    if (LATIN_RUN_CHAR.test(ch) && ch !== '-' && ch !== "'") {
      let j = i;
      while (j < w.length && LATIN_RUN_CHAR.test(w[j])) j++;
      const run = w.slice(i, j);
      const r = parseRomaji(run);
      if (r.ok && r.units.some((u) => u.kind === 'mora')) {
        let carry = '';
        for (const u of r.units) {
          if (u.kind === 'cl') carry += u.src;
          else if (u.kind === 'long') push('-', false);
          else if (u.kind === 'mora') { push(carry + u.src, false); carry = ''; } else if (u.kind === 'N') push((carry + u.src).replace(/'/g, ''), false);
        }
        if (carry) out.push(carry);
      } else {
        push(run, false);
      }
      i = j;
      base = null;
      continue;
    }
    if (/[\p{P}\p{S}]/u.test(ch)) { i += ch.length; lastKana = false; continue; } // punctuation separates
    if (HAN_RE.test(ch) || HANGUL_RE.test(ch)) {
      // one ideograph / Hangul syllable per note
      push(pendingCl + ch, false);
      pendingCl = '';
      i += ch.length;
      base = null;
      continue;
    }
    // other scripts / digits: keep runs together
    let j = i + ch.length;
    while (j < w.length) {
      const c2 = String.fromCodePoint(w.codePointAt(j));
      if (isKanaChar(c2) || LATIN_RUN_CHAR.test(c2) || HAN_RE.test(c2) || HANGUL_RE.test(c2) || /[\p{P}\p{S}\s]/u.test(c2)) break;
      j += c2.length;
    }
    push(w.slice(i, j), false);
    i = j;
  }
  if (pendingCl) out.push(pendingCl);
}

// ---------------------------------------------------------------------------------------------------------
// Language detection

/**
 * Likelihood (0..1) that a lyric is Japanese: kana = 1, valid romaji = 0.5 (0.3 when it uses "l"),
 * kanji = 0.3 (could be Chinese), anything else 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  let s = stripLangTag(norm(lyric).trim());
  if (!s) return 0;
  if (KANA_RE.test(s)) return 1;
  if (HANGUL_RE.test(s)) return 0;
  if (HAN_RE.test(s)) return 0.3;
  s = stripToneSuffix(stripVCV(s));
  if (!/^[A-Za-z'\-āīūēōâîûêôĀĪŪĒŌÂÎÛÊÔ\s]+$/.test(s)) return 0;
  const tk = tokenize(s);
  if (!tk.romajiOk || !tk.units.some((u) => u.kind === 'mora' || u.kind === 'N')) return 0;
  return /l/i.test(s) ? 0.3 : 0.5;
}

// ---------------------------------------------------------------------------------------------------------
// Conversion helpers (romaji <-> kana), usable by batch edits and the UTAU frontend

const EXPLICIT_COMBOS = (
  'きゃ きゅ きょ きぇ ぎゃ ぎゅ ぎょ ぎぇ しゃ しゅ しょ しぇ じゃ じゅ じょ じぇ ちゃ ちゅ ちょ ちぇ ' +
  'にゃ にゅ にょ にぇ ひゃ ひゅ ひょ ひぇ びゃ びゅ びょ びぇ ぴゃ ぴゅ ぴょ ぴぇ みゃ みゅ みょ みぇ ' +
  'りゃ りゅ りょ りぇ ふぁ ふぃ ふぇ ふぉ ふゅ てぃ でぃ てゅ でゅ とぅ どぅ うぃ うぇ うぉ いぇ ' +
  'ゔぁ ゔぃ ゔぇ ゔぉ ゔゅ つぁ つぃ つぇ つぉ すぃ ずぃ くぁ くぃ くぇ くぉ ぐぁ ぐぃ ぐぇ ぐぉ'
).split(' ');

/** @type {Map<string, string>} 'k a' -> 'か' */
const REVERSE = new Map();
for (const [kana, ph] of BASE) if (!REVERSE.has(ph.join(' '))) REVERSE.set(ph.join(' '), kana);
for (const c of EXPLICIT_COMBOS) {
  const r = readKana(c, 0, { base: null });
  const key = r.unit.ph.join(' ');
  if (!REVERSE.has(key)) REVERSE.set(key, c);
}

const PH_ALIAS = {
  dz: 'z', zy: 'jy', sh: 'sy', ch: 'cy', jh: 'jy', u: 'ux', uh: 'ux', f: 'F', r: 'dx', l: 'dx', rr: 'dx',
  aa: 'a', ah: 'a', ae: 'a', ax: 'a', ih: 'i', eh: 'e', ao: 'o', k_h: 'k', t_h: 't', p_h: 'p', cy_h: 'cy',
  ts_h: 'ts', ng: 'N',
};

function lookupMora(ph) {
  const key = ph.join(' ');
  if (REVERSE.has(key)) return REVERSE.get(key);
  // [n y a] -> [ny a], [h i] -> [hy i] …
  const merged = [];
  for (let i = 0; i < ph.length; i++) {
    const p = ph[i];
    const nx = ph[i + 1];
    if (nx === 'y' && (p === 'n' || p === 'h' || p === 's' || p === 'z')) { merged.push({ n: 'ny', h: 'hy', s: 'sy', z: 'jy' }[p]); i++; } else merged.push(p);
  }
  if (merged.length === 2 && merged[1] === 'i' && (merged[0] === 'n' || merged[0] === 'h')) merged[0] += 'y';
  return REVERSE.get(merged.join(' ')) ?? null;
}

/**
 * Hiragana spelling for a phoneme sequence (e.g. ['k','a','N'] -> 'かん'), or null when some part has no
 * kana spelling. Accepts unified symbols (and a few common aliases like 'sh', 'ch', 'u', 'r').
 * @param {string[]} phonemes @returns {string|null}
 */
export function kanaForPhonemes(phonemes) {
  const ph = (phonemes || []).map((p) => PH_ALIAS[p] ?? p).filter((p) => p !== 'sil' && p !== 'br');
  let out = '';
  let onset = [];
  for (const p of ph) {
    if (p === 'N') { if (onset.length) return null; out += 'ん'; continue; }
    if (p === 'cl') { if (onset.length) return null; out += 'っ'; continue; }
    onset.push(p);
    if (VOWELS.has(p)) {
      const k = lookupMora(onset);
      if (!k) return null;
      out += k;
      onset = [];
    }
  }
  if (onset.length) return null;
  return out || null;
}

const CONS_ROMAJI = {
  k: 'k', g: 'g', s: 's', z: 'z', dz: 'z', t: 't', d: 'd', n: 'n', ny: 'ny', h: 'h', hy: 'hy', F: 'f', b: 'b',
  p: 'p', m: 'm', y: 'y', dx: 'r', w: 'w', v: 'v', sy: 'sh', jy: 'j', cy: 'ch', ts: 'ts',
};
const VOWEL_ROMAJI = { a: 'a', i: 'i', ux: 'u', e: 'e', o: 'o' };

function moraRomaji(ph) {
  if (ph.length === 2 && ph[0] === 'w' && ph[1] === 'o') return 'who';
  let out = '';
  for (let i = 0; i < ph.length; i++) {
    const p = ph[i];
    if (p === 't' && ph[i + 1] === 'y') { out += 'th'; i++; continue; }
    if (p === 'd' && ph[i + 1] === 'y') { out += 'dh'; i++; continue; }
    out += VOWEL_ROMAJI[p] ?? CONS_ROMAJI[p] ?? '';
  }
  return out.replace(/^(n|h)yi$/, '$1i');
}

/**
 * Kana -> romaji (UTAU-style: し shi, ち chi, つ tsu, ふ fu, てぃ ti, とぅ tu, ん n, っ doubles the next
 * consonant, ー "-"). Characters that are not kana are kept.
 * @param {string} text @returns {string}
 */
export function toRomaji(text) {
  const s = norm(text);
  const parts = []; // {r, cl?, N?} or raw strings
  const state = { base: null };
  let i = 0;
  while (i < s.length) {
    const k = readKana(s, i, state);
    if (!k) { parts.push({ raw: s[i] }); i++; continue; }
    const u = k.unit;
    if (u) {
      if (u.kind === 'mora') parts.push({ r: moraRomaji(u.ph) });
      else if (u.kind === 'cl') parts.push({ cl: true });
      else if (u.kind === 'N') parts.push({ N: true });
      else if (u.kind === 'long') parts.push({ raw: '-' });
    }
    i += k.len;
  }
  let out = '';
  for (let j = 0; j < parts.length; j++) {
    const p = parts[j];
    const nx = parts[j + 1];
    if (p.raw != null) out += p.raw;
    else if (p.r != null) out += p.r;
    else if (p.N) out += nx?.r && /^[aiueoy]/.test(nx.r) ? "n'" : 'n';
    else if (p.cl) {
      if (nx?.r && /^[bcdfghjkmpqrstvwz]/.test(nx.r)) out += nx.r.startsWith('ch') ? 't' : nx.r[0];
      else out += 'xtsu';
    }
  }
  return out;
}

/**
 * Romaji -> hiragana (kana and other characters are kept). Unconvertible letters are left as typed.
 * @param {string} text @returns {string}
 */
export function toHiragana(text) {
  const s = norm(text);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (LATIN_RUN_CHAR.test(ch) && ch !== '-' && ch !== "'") {
      let j = i;
      while (j < s.length && LATIN_RUN_CHAR.test(s[j])) j++;
      const r = parseRomaji(s.slice(i, j));
      for (const u of r.units) {
        if (u.kind === 'mora') out += lookupMora(u.ph.map((p) => PH_ALIAS[p] ?? p)) ?? u.src;
        else if (u.kind === 'cl') out += 'っ';
        else if (u.kind === 'N') out += 'ん';
        else if (u.kind === 'long') out += 'ー';
        else out += u.src;
      }
      i = j;
      continue;
    }
    out += hira(ch);
    i++;
  }
  return out;
}

/**
 * Hiragana (or romaji) -> katakana.
 * @param {string} text @returns {string}
 */
export function toKatakana(text) {
  const s = /[A-Za-z]/.test(text) ? toHiragana(text) : norm(text);
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    out += (c >= 0x3041 && c <= 0x3096) || c === 0x309D || c === 0x309E ? String.fromCodePoint(c + 0x60) : ch;
  }
  return out;
}
