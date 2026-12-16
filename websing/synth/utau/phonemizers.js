// (1.1.10) websing: copied from Cantora src/synth/utau/phonemizers.js (adapted: oto lines with all five values 0 are
// sung, as OpenUtau sings them — 'ra.wav=ら,0,0,0,0,0' is the whole file of a CV bank such as Kurooto Rokumi; Cantora
// skips them as unconfigured recording-list placeholders)
// UTAU alias selection (OpenUtau-equivalent phonemizers) — pure logic, no DOM, no I/O.
//
//   PHONEMIZERS                         -> [{ id, name, language }]
//   resolvePhonemizer(voice, bank, oto, language) -> phonemizer id ('auto' resolved from the bank's default,
//                                          checked against the alias inventory and an explicit voice.language)
//   detectStyle(otoSet)                 -> 'cv'|'vcv'|'cvvc'|'arpasing'|'unknown'
//   createResolver(otoSet)              -> alias lookup with prefix.map / subbank colours / fallbacks
//   cachedResolver(otoSet)              -> createResolver() result cached per OtoSet
//   buildGroups(notes)                  -> note groups (lead note + melisma notes, rests, breaths)
//   phonemizeGroups(groups, ctx)        -> placed phonemes [{ alias, entry, positionMs, role, … }]
//   kana helpers: toHiragana, toKatakana, romajiToKana, kanaToRomaji, kanaVowel, kanaConsonant
//
// Candidate orders follow OpenUtau's JapaneseVCVPhonemizer / JapaneseCVVCPhonemizer / ArpasingPhonemizer
// (docs/research/utau-voicebanks.md §3) so existing VCV/CVVC/ARPAsing banks behave the same.
// EN ARPAsing / EN X-SAMPA first read the bank's own pronunciation dictionary (arpasing.yaml, en-xsampa*.yaml:
// otoSet.dictionaries from bankfs.loadOto), like OpenUtau. PL / TR / VIE / FIL / TH / RU / PT-BR spell each phoneme
// the way the bank records it (its own letters or an ASCII romanization; spelledSpec). EN to JA sings English lyrics
// with a Japanese bank's kana (englishToKana); the JA phonemizers do so on their own for Latin lyrics romaji cannot
// spell. Syllabic phonemizers never write two consonants together when they would spell a third ('s' + 'h' =
// 'sh': gluedRun), and unconfigured oto placeholders (all values 0) are never chosen.

import { isUnconfiguredOto } from './oto.js';

export const PHONEMIZERS = [
  { id: 'ja-cv', name: 'JA CV (単独音)', language: 'ja' },
  { id: 'ja-vcv', name: 'JA VCV (連続音)', language: 'ja' },
  { id: 'ja-cvvc', name: 'JA CVVC', language: 'ja' },
  { id: 'en-arpasing', name: 'EN ARPAsing', language: 'en' },
  { id: 'en-vccv', name: 'EN VCCV (Cz)', language: 'en' },
  { id: 'en-xsampa', name: 'EN X-SAMPA (CVVC)', language: 'en' },
  { id: 'fr-vccv', name: 'FR VCCV (m2RUg / Fraloids)', language: 'fr' },
  { id: 'fr-cvvc', name: 'FR CVVC (Gyroflex / Petit Mot)', language: 'fr' },
  { id: 'de-vccv', name: 'DE VCCV (X-SAMPA)', language: 'de' },
  { id: 'es-syllable', name: 'ES CVVC / VCV (syllable-based)', language: 'es' },
  { id: 'it-syllable', name: 'IT CVVC (syllable-based)', language: 'it' },
  { id: 'ko-cvvc', name: 'KO CVVC (Hangul)', language: 'ko' },
  { id: 'zh-cvvc', name: 'ZH CVVC / CV (pinyin / hanzi)', language: 'zh' },
  { id: 'pl-cvc', name: 'PL CVC (syllable-based)', language: 'pl' },
  { id: 'tr-cvvc', name: 'TR CVVC (syllable-based)', language: 'tr' },
  { id: 'vi-cvvc', name: 'VIE CVVC / VCV', language: 'vi' },
  { id: 'tl-cvvc', name: 'FIL VCV / CVVC', language: 'tl' },
  { id: 'th-cvvc', name: 'TH CVVC (syllable-based)', language: 'th' },
  // OpenUtau EN to JA: English (Latin) lyrics sung with a Japanese bank's kana aliases
  { id: 'en-ja', name: 'EN to JA (English on a Japanese bank)', language: 'en' },
  { id: 'ru-cvc', name: 'RU CVC (syllable-based)', language: 'ru' },
  { id: 'pt-cvc', name: 'PT-BR CVC (syllable-based)', language: 'pt' },
  { id: 'yue-cvvc', name: 'ZH-YUE CVVC (Jyutping / hanzi)', language: 'yue' },
  // the names OpenUtau users look for, on the implementations above
  { id: 'ko-cvc', name: 'KO CVC (as KO CVVC)', language: 'ko' },
  { id: 'zh-cvv', name: 'ZH CVV (as ZH CVVC)', language: 'zh' },
  { id: 'es-vccv', name: 'ES VCCV (as ES syllable-based)', language: 'es' },
  { id: 'de-diphone', name: 'DE DIPHONE (as DE VCCV)', language: 'de' },
  { id: 'th-vccv', name: 'TH VCCV (as TH CVVC)', language: 'th' },
  { id: 'generic', name: 'Default (lyric = alias)', language: null },
];
const PHONEMIZER_IDS = new Set(PHONEMIZERS.map((p) => p.id));

/** Notes closer than this (ms) count as connected (no rest between them). */
export const ADJACENT_MS = 10;

// =========================================================================================================
// Kana / romaji

const KANA_TABLE = [
  // [hiragana, primary romaji, ...alternative romaji]
  ['あ', 'a'], ['い', 'i'], ['う', 'u'], ['え', 'e'], ['お', 'o'],
  ['か', 'ka'], ['き', 'ki'], ['く', 'ku'], ['け', 'ke'], ['こ', 'ko'],
  ['が', 'ga'], ['ぎ', 'gi'], ['ぐ', 'gu'], ['げ', 'ge'], ['ご', 'go'],
  ['さ', 'sa'], ['し', 'shi', 'si'], ['す', 'su'], ['せ', 'se'], ['そ', 'so'],
  ['ざ', 'za'], ['じ', 'ji', 'zi'], ['ず', 'zu'], ['ぜ', 'ze'], ['ぞ', 'zo'],
  ['た', 'ta'], ['ち', 'chi', 'ti'], ['つ', 'tsu', 'tu'], ['て', 'te'], ['と', 'to'],
  ['だ', 'da'], ['ぢ', 'dzi', 'ji', 'di'], ['づ', 'dzu', 'zu', 'du'], ['で', 'de'], ['ど', 'do'],
  ['な', 'na'], ['に', 'ni'], ['ぬ', 'nu'], ['ね', 'ne'], ['の', 'no'],
  ['は', 'ha'], ['ひ', 'hi'], ['ふ', 'fu', 'hu'], ['へ', 'he'], ['ほ', 'ho'],
  ['ば', 'ba'], ['び', 'bi'], ['ぶ', 'bu'], ['べ', 'be'], ['ぼ', 'bo'],
  ['ぱ', 'pa'], ['ぴ', 'pi'], ['ぷ', 'pu'], ['ぺ', 'pe'], ['ぽ', 'po'],
  ['ま', 'ma'], ['み', 'mi'], ['む', 'mu'], ['め', 'me'], ['も', 'mo'],
  ['や', 'ya'], ['ゆ', 'yu'], ['よ', 'yo'], ['いぇ', 'ye'],
  // 'la'..'lo' are common romaji spellings of the ら row (and the default lyric of new notes)
  ['ら', 'ra', 'la'], ['り', 'ri', 'li'], ['る', 'ru', 'lu'], ['れ', 're', 'le'], ['ろ', 'ro', 'lo'],
  ['わ', 'wa'], ['うぃ', 'wi'], ['うぇ', 'we'], ['を', 'wo', 'o'], ['うぉ', 'wo'], ['ゐ', 'wi', 'i'], ['ゑ', 'we', 'e'],
  ['ん', 'n', 'N', 'nn'],
  ['きゃ', 'kya'], ['きゅ', 'kyu'], ['きぇ', 'kye'], ['きょ', 'kyo'],
  ['ぎゃ', 'gya'], ['ぎゅ', 'gyu'], ['ぎぇ', 'gye'], ['ぎょ', 'gyo'],
  ['しゃ', 'sha', 'sya'], ['しゅ', 'shu', 'syu'], ['しぇ', 'she', 'sye'], ['しょ', 'sho', 'syo'],
  ['じゃ', 'ja', 'zya', 'jya'], ['じゅ', 'ju', 'zyu', 'jyu'], ['じぇ', 'je', 'zye', 'jye'], ['じょ', 'jo', 'zyo', 'jyo'],
  ['ちゃ', 'cha', 'tya', 'cya'], ['ちゅ', 'chu', 'tyu', 'cyu'], ['ちぇ', 'che', 'tye', 'cye'], ['ちょ', 'cho', 'tyo', 'cyo'],
  ['にゃ', 'nya'], ['にゅ', 'nyu'], ['にぇ', 'nye'], ['にょ', 'nyo'],
  ['ひゃ', 'hya'], ['ひゅ', 'hyu'], ['ひぇ', 'hye'], ['ひょ', 'hyo'],
  ['びゃ', 'bya'], ['びゅ', 'byu'], ['びぇ', 'bye'], ['びょ', 'byo'],
  ['ぴゃ', 'pya'], ['ぴゅ', 'pyu'], ['ぴぇ', 'pye'], ['ぴょ', 'pyo'],
  ['みゃ', 'mya'], ['みゅ', 'myu'], ['みぇ', 'mye'], ['みょ', 'myo'],
  ['りゃ', 'rya', 'lya'], ['りゅ', 'ryu', 'lyu'], ['りぇ', 'rye', 'lye'], ['りょ', 'ryo', 'lyo'],
  ['ふぁ', 'fa'], ['ふぃ', 'fi'], ['ふぇ', 'fe'], ['ふぉ', 'fo'], ['ふゅ', 'fyu'],
  ['てぃ', 'ti'], ['てゅ', 'tyu'], ['でぃ', 'di'], ['でゅ', 'dyu'], ['とぅ', 'tu'], ['どぅ', 'du'],
  ['つぁ', 'tsa'], ['つぃ', 'tsi'], ['つぇ', 'tse'], ['つぉ', 'tso'],
  ['ゔ', 'vu'], ['ゔぁ', 'va'], ['ゔぃ', 'vi'], ['ゔぇ', 've'], ['ゔぉ', 'vo'],
  ['ずぃ', 'zwi'], ['すぃ', 'swi'],
  ['ぁ', 'a'], ['ぃ', 'i'], ['ぅ', 'u'], ['ぇ', 'e'], ['ぉ', 'o'], ['ゃ', 'ya'], ['ゅ', 'yu'], ['ょ', 'yo'],
  ['っ', 'cl'],
];

const KANA_TO_ROMAJI = new Map();
const ROMAJI_TO_KANA = new Map();
for (const [kana, ...ro] of KANA_TABLE) {
  if (!KANA_TO_ROMAJI.has(kana)) KANA_TO_ROMAJI.set(kana, ro);
  // small kana must not claim the romaji of full-size kana
  if (/^[ぁぃぅぇぉゃゅょ]$/.test(kana)) continue;
  if (!ROMAJI_TO_KANA.has(ro[0])) ROMAJI_TO_KANA.set(ro[0], kana);
}
for (const [kana, , ...alts] of KANA_TABLE) {
  if (/^[ぁぃぅぇぉゃゅょっ]$/.test(kana)) continue;
  for (const a of alts) if (!ROMAJI_TO_KANA.has(a)) ROMAJI_TO_KANA.set(a, kana);
}
const MAX_ROMAJI = 4;

const isKanaChar = (c) => {
  const cp = c.codePointAt(0);
  return (cp >= 0x3041 && cp <= 0x309f) || (cp >= 0x30a1 && cp <= 0x30ff);
};
export const hasKana = (s) => typeof s === 'string' && [...s].some(isKanaChar);

/** Katakana -> hiragana (other characters untouched). */
export function toHiragana(s) {
  let out = '';
  for (const ch of String(s ?? '')) {
    const cp = ch.codePointAt(0);
    out += cp >= 0x30a1 && cp <= 0x30f6 ? String.fromCodePoint(cp - 0x60) : ch;
  }
  return out;
}

/** Hiragana -> katakana. */
export function toKatakana(s) {
  let out = '';
  for (const ch of String(s ?? '')) {
    const cp = ch.codePointAt(0);
    out += cp >= 0x3041 && cp <= 0x3096 ? String.fromCodePoint(cp + 0x60) : ch;
  }
  return out;
}

/** Whole-string romaji -> hiragana ('kya' -> 'きゃ', 'kka' -> 'っか'); null if not convertible. */
export function romajiToKana(s) {
  const str = String(s ?? '').trim().toLowerCase();
  if (!str || !/^[a-z]+$/.test(str)) return null;
  let out = '';
  for (let i = 0; i < str.length; ) {
    // geminate consonant: "kka" -> っか
    if (i + 1 < str.length && str[i] === str[i + 1] && !'aiueon'.includes(str[i])) {
      out += 'っ';
      i++;
      continue;
    }
    let hit = null;
    for (let len = Math.min(MAX_ROMAJI, str.length - i); len > 0; len--) {
      const k = ROMAJI_TO_KANA.get(str.slice(i, i + len));
      if (k) {
        // a lone 'n' followed by a vowel/y belongs to the next mora (na, nya)
        if (len === 1 && str[i] === 'n' && i + 1 < str.length && 'aiueoy'.includes(str[i + 1])) continue;
        hit = [k, len];
        break;
      }
    }
    if (!hit) return null;
    out += hit[0];
    i += hit[1];
  }
  return out;
}

/** Hiragana/katakana -> romaji alternatives (primary first); [] when not convertible. */
export function kanaToRomaji(s) {
  const h = toHiragana(String(s ?? '').trim());
  if (!h) return [];
  if (KANA_TO_ROMAJI.has(h)) return KANA_TO_ROMAJI.get(h).slice();
  // multi-mora: concatenate primaries
  let out = '';
  const chars = [...h];
  for (let i = 0; i < chars.length; ) {
    const two = chars[i] + (chars[i + 1] || '');
    if (chars[i + 1] && KANA_TO_ROMAJI.has(two)) {
      out += KANA_TO_ROMAJI.get(two)[0];
      i += 2;
    } else if (KANA_TO_ROMAJI.has(chars[i])) {
      out += KANA_TO_ROMAJI.get(chars[i])[0];
      i++;
    } else return [];
  }
  return [out];
}

const VOWEL_OF = new Map();
for (const [v, chars] of [
  ['a', 'あかがさざただなはばぱまやらわぁゃ'],
  ['i', 'いきぎしじちぢにひびぴみりゐぃ'],
  ['u', 'うくぐすずつづぬふぶぷむゆるゔぅゅ'],
  ['e', 'えけげせぜてでねへべぺめれゑぇ'],
  ['o', 'おこごそぞとどのほぼぽもよろをぉょ'],
  ['n', 'ん'],
]) for (const c of chars) VOWEL_OF.set(c, v);

const stripDecorations = (s) => String(s ?? '').trim().replace(/[0-9↑↓_'’\s]+$/u, '');

/** Vowel ('a','i','u','e','o','n') a kana or romaji lyric ends with; null if none. */
export function kanaVowel(lyric) {
  const s = toHiragana(stripDecorations(lyric));
  if (!s) return null;
  const chars = [...s];
  const last = chars[chars.length - 1];
  if (VOWEL_OF.has(last)) return VOWEL_OF.get(last);
  if (/^[a-z]+$/i.test(s)) {
    const m = /([aiueo])$/i.exec(s);
    if (m) return m[1].toLowerCase();
    if (/n$/i.test(s)) return 'n';
  }
  return null;
}

const CONSONANT_GROUPS = {
  k: 'か く け こ', ky: 'き きゃ きゅ きぇ きょ', g: 'が ぐ げ ご', gy: 'ぎ ぎゃ ぎゅ ぎぇ ぎょ',
  s: 'さ す せ そ すぃ', sh: 'し しゃ しゅ しぇ しょ', z: 'ざ ず ぜ ぞ づ ずぃ', j: 'じ ぢ じゃ じゅ じぇ じょ',
  t: 'た て と とぅ', ch: 'ち ちゃ ちゅ ちぇ ちょ', ts: 'つ つぁ つぃ つぇ つぉ', ty: 'てぃ てゅ',
  d: 'だ で ど どぅ', dy: 'でぃ でゅ', n: 'な ぬ ね の', ny: 'に にゃ にゅ にぇ にょ',
  h: 'は へ ほ', hy: 'ひ ひゃ ひゅ ひぇ ひょ', f: 'ふ ふぁ ふぃ ふぇ ふぉ ふゅ',
  b: 'ば ぶ べ ぼ', by: 'び びゃ びゅ びぇ びょ', p: 'ぱ ぷ ぺ ぽ', py: 'ぴ ぴゃ ぴゅ ぴぇ ぴょ',
  m: 'ま む め も', my: 'み みゃ みゅ みぇ みょ', y: 'や ゆ よ いぇ', r: 'ら る れ ろ', ry: 'り りゃ りゅ りぇ りょ',
  w: 'わ を うぃ うぇ うぉ', v: 'ゔ ゔぁ ゔぃ ゔぇ ゔぉ',
};
const CONSONANT_OF = new Map();
for (const [c, list] of Object.entries(CONSONANT_GROUPS)) for (const k of list.split(' ')) CONSONANT_OF.set(k, c);

/** OpenUtau CVVC consonant substitutions (tried in order when the exact VC alias is missing). */
export const CONSONANT_FALLBACK = {
  ty: ['t'], ch: ['t'], ts: ['t'], j: ['d', 'z'], dy: ['d'], gy: ['g'], ky: ['k'], py: ['p'], ny: ['n'],
  ry: ['r'], my: ['m'], hy: ['h'], f: ['h'], by: ['b'], v: ['b'], dz: ['z'], l: ['r'], ly: ['l'], sh: ['s'],
};

/** Onset consonant of a kana/romaji lyric for VC aliases ('か' -> 'k', 'しゃ' -> 'sh'); null for vowels. */
export function kanaConsonant(lyric) {
  let s = toHiragana(stripDecorations(lyric));
  if (!s) return null;
  if (!hasKana(s)) s = romajiToKana(s) || '';
  if (s.startsWith('っ')) s = s.slice(1);
  const chars = [...s];
  if (chars.length >= 2 && CONSONANT_OF.has(chars[0] + chars[1])) return CONSONANT_OF.get(chars[0] + chars[1]);
  if (chars.length && CONSONANT_OF.has(chars[0])) return CONSONANT_OF.get(chars[0]);
  return null;
}

/** Spelling variants of an alias for matching kana banks with romaji lyrics and vice versa. Only the last
 *  space-separated token (the mora) is converted: 'a か' -> ['a カ', 'a ka'], '- ka' -> ['- か', '- カ']. */
export function aliasVariants(alias) {
  const s = String(alias ?? '');
  const sp = s.lastIndexOf(' ');
  const head = sp >= 0 ? s.slice(0, sp + 1) : '';
  const tok = sp >= 0 ? s.slice(sp + 1) : s;
  const out = [];
  const add = (t) => {
    const v = head + t;
    if (t && v !== s && !out.includes(v)) out.push(v);
  };
  if (hasKana(tok)) {
    const h = toHiragana(tok);
    add(h);
    add(toKatakana(h));
    for (const r of kanaToRomaji(h)) add(r);
  } else if (/^[a-z]+$/i.test(tok)) {
    const k = romajiToKana(tok);
    if (k) {
      add(k);
      add(toKatakana(k));
    }
    // a single upper-case letter is a symbol, not a spelling: 'R' is the UTAU end/rest symbol ('a R'),
    // and lower-casing it would turn the release into a VC diphone ('iy R' -> 'iy r')
    if (tok !== tok.toLowerCase() && !/^[A-Z]$/.test(tok)) add(tok.toLowerCase());
  }
  return out;
}

/** "Nearest available" substitutes for rare kana (ぢ→じ, ふぁ→は, small kana→full size, yōon→base). */
const KANA_SUBSTITUTES = {
  'ぢ': ['じ'], 'づ': ['ず'], 'ゐ': ['い'], 'ゑ': ['え'], 'を': ['お'], 'ゔ': ['ぶ'],
  'ぁ': ['あ'], 'ぃ': ['い'], 'ぅ': ['う'], 'ぇ': ['え'], 'ぉ': ['お'],
  'てぃ': ['ち', 'て'], 'でぃ': ['じ', 'で'], 'とぅ': ['つ', 'と'], 'どぅ': ['ず', 'ど'], 'てゅ': ['ちゅ'], 'でゅ': ['じゅ'],
  'ふぁ': ['は'], 'ふぃ': ['ひ'], 'ふぇ': ['へ'], 'ふぉ': ['ほ'], 'ふゅ': ['ひゅ'],
  'つぁ': ['ちゃ', 'さ'], 'つぃ': ['ち'], 'つぇ': ['ちぇ', 'せ'], 'つぉ': ['ちょ', 'そ'],
  'うぃ': ['い'], 'うぇ': ['え'], 'うぉ': ['お'], 'いぇ': ['え'], 'すぃ': ['し'], 'ずぃ': ['じ'],
  'しぇ': ['せ'], 'じぇ': ['ぜ'], 'ちぇ': ['て'], 'きぇ': ['け'], 'ぎぇ': ['げ'], 'にぇ': ['ね'], 'ひぇ': ['へ'],
  'びぇ': ['べ'], 'ぴぇ': ['ぺ'], 'みぇ': ['め'], 'りぇ': ['れ'],
  'ゔぁ': ['ば'], 'ゔぃ': ['び'], 'ゔぇ': ['べ'], 'ゔぉ': ['ぼ'],
};
const VOWEL_KANA = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', n: 'ん' };

/** Split kana text into morae (small kana attach to the previous character). */
export function splitMorae(text) {
  const out = [];
  for (const ch of toHiragana(String(text ?? ''))) {
    if (/[ゃゅょぁぃぅぇぉ]/.test(ch) && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

function kanaSubstitutes(mora) {
  const h = toHiragana(mora);
  const morae = splitMorae(h);
  if (morae.length > 1 && hasKana(h)) {
    // a whole word on one note: sing its first mora (then that mora's substitutes)
    return [morae[0], ...kanaSubstitutes(morae[0])];
  }
  const out = [...(KANA_SUBSTITUTES[h] || [])];
  const chars = [...h];
  // yōon -> base column (きゃ -> か is wrong; use the full-size vowel kana of the same consonant row)
  if (chars.length === 2 && /[ゃゅょ]/.test(chars[1])) {
    const row = { ゃ: 'あ', ゅ: 'う', ょ: 'お' }[chars[1]];
    const base = chars[0];
    for (const [k, list] of Object.entries({ あ: 'かがさざただなはばぱまら', う: 'くぐすずつづぬふぶぷむる', お: 'こごそぞとどのほぼぽもろ' })) {
      if (k !== row) continue;
      const idx = 'きぎしじちぢにひびぴみり'.indexOf(base);
      if (idx >= 0) out.push(list[idx]);
    }
  }
  const v = kanaVowel(h);
  if (v && VOWEL_KANA[v] && VOWEL_KANA[v] !== h) out.push(VOWEL_KANA[v]);
  return out;
}

// =========================================================================================================
// ARPAbet

export const ARPA_VOWELS = new Set(['aa', 'ae', 'ah', 'ao', 'aw', 'ax', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw']);
export const ARPA_CONSONANTS = new Set(['b', 'ch', 'd', 'dh', 'dx', 'f', 'g', 'hh', 'jh', 'k', 'l', 'm', 'n', 'ng', 'p', 'q', 'r', 's', 'sh', 't', 'th', 'v', 'w', 'y', 'z', 'zh']);
const isArpa = (s) => ARPA_VOWELS.has(s) || ARPA_CONSONANTS.has(s);

/** OpenUtau ARPAsing/LatinDiphone vowel fallbacks (+ a few consonant ones). */
export const ARPA_FALLBACK = {
  aa: ['ah', 'ae'], ae: ['ah', 'aa'], ah: ['aa', 'ae', 'ax'], ao: ['ow', 'aa'], ow: ['ao'], eh: ['ae'],
  ih: ['iy'], iy: ['ih'], uh: ['uw'], uw: ['uh'], aw: ['ao'], ax: ['ah'], er: ['r', 'ah'], ey: ['eh'],
  ay: ['aa'], oy: ['ao'], dx: ['d', 't'], zh: ['sh', 'jh'], q: [],
};

/** Unified (src/synth/phonemes.js) symbol -> ARPAbet symbol(s); null = drop. ARPAbet input passes through. */
const UNIFIED_TO_ARPA = {
  a: 'aa', aa: 'aa', ae: 'ae', ah: 'ah', ao: 'ao', o: 'ow', e: 'eh', eh: 'eh', i: 'iy', ih: 'ih', u: 'uw',
  uh: 'uh', ux: 'uw', ax: 'ax', er: 'er', ue: 'uw', oe: 'er', ix: 'ih', ex: 'ah',
  ay: 'ay', aw: 'aw', ey: 'ey', ow: 'ow', oy: 'oy',
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', p_h: 'p', t_h: 't', k_h: 'k', q: null,
  ch: 'ch', jh: 'jh', ts: ['t', 's'], ts_h: ['t', 's'], dz: ['d', 'z'], cy: 'ch', cy_h: 'ch', jy: 'jh', tr: 'ch', tr_h: 'ch',
  f: 'f', v: 'v', th: 'th', dh: 'dh', s: 's', z: 'z', sh: 'sh', zh: 'zh', sy: 'sh', zy: 'zh', sr: 'sh', zr: 'r',
  hy: 'hh', x: 'hh', F: 'f', h: 'hh', hh: 'hh', iy: 'iy', uw: 'uw',
  m: 'm', n: 'n', ng: 'ng', ny: ['n', 'y'], N: 'n', l: 'l', r: 'r', w: 'w', y: 'y', dx: 'dx', rr: 'r',
  sil: null, br: null, cl: null, pau: null, sp: null,
};

export function unifiedToArpa(phonemes) {
  const out = [];
  for (const p0 of phonemes || []) {
    if (p0 == null) continue;
    const p = String(p0).trim();
    if (!p) continue;
    const m = Object.prototype.hasOwnProperty.call(UNIFIED_TO_ARPA, p) ? UNIFIED_TO_ARPA[p] : isArpa(p.toLowerCase()) ? p.toLowerCase() : p.toLowerCase().replace(/[0-9]+$/, '');
    if (m == null) continue;
    if (Array.isArray(m)) out.push(...m);
    else if (m) out.push(m);
  }
  return out;
}

// =========================================================================================================
// Style detection / phonemizer choice

const JA_VOWELS = new Set(['a', 'i', 'u', 'e', 'o', 'n', 'N', 'あ', 'い', 'う', 'え', 'お', 'ん']);
const JA_CONS = new Set(Object.keys(CONSONANT_GROUPS).concat(['dz', 'l', 'ly', 'ng']));

/** Guess the recording style from the alias inventory. */
export function detectStyle(otoSet) {
  const aliases = otoSet?.aliases || (otoSet?.byAlias ? [...otoSet.byAlias.keys()] : []);
  let vcv = 0, cvvc = 0, arpa = 0, cv = 0;
  for (const raw of aliases) {
    const alias = String(raw).trim();
    const m = /^(\S+) (\S+)$/.exec(alias);
    if (m) {
      const [, a, b] = m;
      const bh = toHiragana(b);
      if ((JA_VOWELS.has(a) || a === '*') && (hasKana(b) ? !!kanaConsonant(bh) : !!romajiToKana(b) && !!kanaConsonant(b) && !JA_CONS.has(b))) vcv++;
      else if (JA_VOWELS.has(a) && JA_CONS.has(b)) cvvc++;
      const al = a.toLowerCase(), bl = b.toLowerCase();
      if ((isArpa(al) || al === '-') && (isArpa(bl) || bl === '-') && (ARPA_VOWELS.has(al) || ARPA_VOWELS.has(bl) || al === 'hh' || bl === 'hh')) arpa++;
    } else if (hasKana(alias)) cv++;
  }
  if (arpa >= 20 && arpa > vcv && arpa > cvvc) return 'arpasing';
  if (vcv >= 15 && vcv >= cvvc) return 'vcv';
  if (cvvc >= 10) return 'cvvc';
  if (cv > 0 || vcv > 0) return 'cv';
  return 'unknown';
}

const LANGUAGE_PHONEMIZER = {
  es: 'es-syllable', it: 'it-syllable', ko: 'ko-cvvc', zh: 'zh-cvvc', de: 'de-vccv', pl: 'pl-cvc', tr: 'tr-cvvc', vi: 'vi-cvvc', tl: 'tl-cvvc', th: 'th-cvvc',
  ru: 'ru-cvc', pt: 'pt-cvc', yue: 'yue-cvvc',
};

/** Language of a phonemizer id (null for 'generic' / unknown ids). */
export const phonemizerLanguage = (id) => PHONEMIZERS.find((p) => p.id === id)?.language ?? null;

/** Phonemizer id from the bank's recorded style + language (no character.yaml / user choice involved). */
function styleDefault(bank, otoSet, language) {
  let style = otoSet?.style || bank?.utau?.style;
  if (!style || style === 'unknown') style = detectStyle(otoSet);
  const bankLang = otoSet?.language || bank?.defaultLanguage || null;
  // languages with one UTAU phonemizer here (their banks' style analysis looks like Japanese romaji)
  if (LANGUAGE_PHONEMIZER[bankLang]) return LANGUAGE_PHONEMIZER[bankLang];
  switch (style) {
    case 'cv': return 'ja-cv';
    case 'vcv': return 'ja-vcv';
    case 'cvvc': return bankLang === 'fr' ? 'fr-cvvc' : 'ja-cvvc';
    case 'vccv': return bankLang === 'fr' ? 'fr-vccv' : bankLang === 'de' ? 'de-vccv' : 'en-vccv';
    case 'arpasing': return 'en-arpasing';
    case 'xsampa': return 'en-xsampa';
    default:
      return language === 'en' && detectStyle(otoSet) === 'arpasing' ? 'en-arpasing' : 'generic';
  }
}

/**
 * Phonemizer id for a voice: explicit voice.phonemizer > the user's bank default (Singers ⚙) > character.yaml
 * default_phonemizer / detected default. The bank default is then checked against what the bank recorded:
 *   - a Japanese default whose main voice colour has no basic kana alias ('- あ', 'あ', 'a あ'; e.g. a French
 *     bank whose character.yaml names JapanesePresampPhonemizer for a Japanese add-on colour) gives way to a
 *     phonemizer of another bank language that fits the aliases;
 *   - an explicit track language (voice.language, the voice panel's "Sing in") that differs from the default's
 *     language picks that language's phonemizer when it fits the alias inventory (else the default stays:
 *     cross-lingual singing through the bank's own phonemizer).
 * "Fits" = a short probe phrase of the language plans with (almost) no missing alias (cached per OtoSet).
 */
export function resolvePhonemizer(voice, bank, otoSet, language) {
  const p = voice?.phonemizer;
  if (p && p !== 'auto') {
    if (PHONEMIZER_IDS.has(p)) return p;
    const m = mapPhonemizerName(p);
    if (m) return m;
  }
  const u = bank?.utau || {};
  // user choice (Singers ⚙ "Set default phonemizer") is never second-guessed
  const user = mapPhonemizerName(u.userPhonemizer);
  if (user) return user;
  const ou = mapPhonemizerName(u.openUtauPhonemizer);
  const det = mapPhonemizerName(u.defaultPhonemizer);
  let id = ou || det || styleDefault(bank, otoSet, language);
  // the bank description found character.yaml's class to contradict the aliases (oto.js describeBank keeps the
  // class but detects the default from the main colour): the detected default wins
  if (ou && det && ou !== det && bank?.defaultLanguage && phonemizerLanguage(ou) !== bank.defaultLanguage && phonemizerLanguage(det) === bank.defaultLanguage) id = det;
  const resolver = otoSet && (otoSet.byAlias || otoSet.entries) ? cachedResolver(otoSet) : null;
  if (!resolver) return id;
  if (/^ja-/.test(id) && !hasBasicJapanese(resolver)) {
    for (const l of Array.isArray(bank?.languages) ? bank.languages : []) {
      if (l === 'ja' || !LANGUAGE_CANDIDATES[l]) continue;
      const alt = fittingPhonemizer(resolver, l, otoSet, bank);
      if (alt) {
        id = alt;
        break;
      }
    }
  }
  const want = typeof voice?.language === 'string' ? voice.language : null;
  if (want && want !== 'auto' && LANGUAGE_CANDIDATES[want] && phonemizerLanguage(id) !== want) {
    const alt = fittingPhonemizer(resolver, want, otoSet, bank, id);
    if (alt) return alt;
  }
  return id;
}

/** Phonemizers per language, in the order tried (re-ordered by the bank's recorded style). */
const LANGUAGE_CANDIDATES = {
  // (EN to JA last: English lyrics on a Japanese bank, when no English alias phonemizer fits it)
  ja: ['ja-vcv', 'ja-cvvc', 'ja-cv'], en: ['en-arpasing', 'en-vccv', 'en-xsampa', 'en-ja'], fr: ['fr-cvvc', 'fr-vccv'],
  de: ['de-vccv'], es: ['es-syllable'], it: ['it-syllable'], ko: ['ko-cvvc'], zh: ['zh-cvvc'],
  pl: ['pl-cvc'], tr: ['tr-cvvc'], vi: ['vi-cvvc'], tl: ['tl-cvvc'], th: ['th-cvvc'], ru: ['ru-cvc'], pt: ['pt-cvc'], yue: ['yue-cvvc'],
};
const STYLE_OF_ID = { 'ja-vcv': 'vcv', 'ja-cvvc': 'cvvc', 'ja-cv': 'cv', 'en-arpasing': 'arpasing', 'en-vccv': 'vccv', 'en-xsampa': 'xsampa', 'fr-cvvc': 'cvvc', 'fr-vccv': 'vccv' };

/** Probe phrases per language: [lyric, unified phonemes] (kana / hangul / pinyin lyrics need no G2P). */
const PROBES = {
  ja: [['さ'], ['く'], ['ら'], ['か'], ['な'], ['あ']],
  ko: [['사'], ['랑'], ['해'], ['나'], ['가'], ['요']],
  zh: [['wo'], ['ai'], ['ni'], ['ma'], ['shi'], ['de']],
  en: [['la', ['l', 'aa']], ['see', ['s', 'iy']], ['my', ['m', 'ay']], ['go', ['g', 'ow']], ['day', ['d', 'ey']], ['to', ['t', 'uw']]],
  fr: [['la', ['l', 'a']], ['si', ['s', 'i']], ['beau', ['b', 'o']], ['tout', ['t', 'u']], ['mais', ['m', 'eh']], ['nez', ['n', 'e']]],
  es: [['la', ['l', 'a']], ['me', ['m', 'e']], ['si', ['s', 'i']], ['no', ['n', 'o']], ['tu', ['t', 'u']], ['pa', ['p', 'a']]],
  it: [['la', ['l', 'a']], ['me', ['m', 'e']], ['si', ['s', 'i']], ['no', ['n', 'o']], ['tu', ['t', 'u']], ['pa', ['p', 'a']]],
  de: [['la', ['l', 'a']], ['mi', ['m', 'i']], ['so', ['z', 'o']], ['du', ['d', 'u']], ['be', ['b', 'e']], ['ta', ['t', 'a']]],
  pl: [['la', ['l', 'a']], ['me', ['m', 'eh']], ['si', ['s', 'i']], ['no', ['n', 'ao']], ['tu', ['t', 'u']], ['pa', ['p', 'a']]],
  tr: [['la', ['l', 'a']], ['me', ['m', 'e']], ['si', ['s', 'i']], ['no', ['n', 'o']], ['tu', ['t', 'u']], ['pa', ['p', 'a']]],
  vi: [['la', ['l', 'a']], ['mi', ['m', 'i']], ['no', ['n', 'ao']], ['tu', ['t', 'u']], ['ba', ['b', 'a']], ['đi', ['d', 'i']]],
  tl: [['la', ['l', 'a']], ['mi', ['m', 'i']], ['no', ['n', 'o']], ['tu', ['t', 'u']], ['pa', ['p', 'a']], ['ka', ['k', 'a']]],
  th: [['la', ['l', 'a']], ['mi', ['m', 'i']], ['no', ['n', 'o']], ['tu', ['t', 'u']], ['pa', ['p', 'a']], ['ka', ['k', 'a']]],
  ru: [['ла', ['l', 'a']], ['ми', ['m', 'i']], ['но', ['n', 'o']], ['ту', ['t', 'u']], ['па', ['p', 'a']], ['ка', ['k', 'a']]],
  pt: [['la', ['l', 'a']], ['mi', ['m', 'i']], ['no', ['n', 'o']], ['tu', ['t', 'u']], ['pa', ['p', 'a']], ['ka', ['k', 'a']]],
  yue: [['nei'], ['hou'], ['ngo'], ['oi'], ['sik'], ['gong']],
};
const probeCache = new WeakMap();

/** Share (0..1) of a language's probe syllables that phonemizer `id` cannot sing on this bank (cached). */
export function probeMissing(resolver, id, lang) {
  const probe = PROBES[lang];
  if (!resolver || !probe || !IMPL[id]) return 1;
  let m = probeCache.get(resolver);
  if (!m) probeCache.set(resolver, (m = new Map()));
  const key = `${id}|${lang}`;
  if (m.has(key)) return m.get(key);
  const table = new Map(probe.map(([l, ph]) => [l, ph || null]));
  const notes = probe.map(([lyric], i) => ({ lyric, tone: 60, startMs: 300 + i * 400, endMs: 700 + i * 400 }));
  const groups = buildGroups(notes);
  let ratio = 1;
  try {
    const phs = IMPL[id]({ groups, resolver, autoTail: false, language: lang, phonemize: (text) => ({ phonemes: table.get(text) || [] }) });
    const missing = new Set(phs.filter((ph) => ph.missing && ph.role !== 'tail' && ph.role !== 'breath').map((ph) => ph.groupIndex));
    ratio = missing.size / groups.length;
  } catch {
    ratio = 1;
  }
  m.set(key, ratio);
  return ratio;
}

/** The first phonemizer of `lang` that fits the bank (probe misses at most a third and no more than `baseline`). */
function fittingPhonemizer(resolver, lang, otoSet, bank, baseline = null) {
  const style = otoSet?.style && otoSet.style !== 'unknown' ? otoSet.style : bank?.utau?.style || null;
  const cands = [...(LANGUAGE_CANDIDATES[lang] || [])].sort((a, b) => (STYLE_OF_ID[b] === style) - (STYLE_OF_ID[a] === style));
  const base = baseline ? probeMissing(resolver, baseline, lang) : 1;
  for (const c of cands) {
    const miss = probeMissing(resolver, c, lang);
    if (miss <= 0.34 && miss <= base) return c;
  }
  return null;
}

/** Whether the main voice colour has a basic Japanese alias (kana, or a romaji JA bank's '- a' / 'ka'). */
function hasBasicJapanese(resolver) {
  const cands = ['- あ', 'あ', 'a あ', '- か', 'か', '- ア', 'ア', '- a', 'a', '- ka', 'ka'];
  return !!(resolver.find(cands, 60, '', NO_VARIANTS) || resolver.findNearest(cands, 60, '', NO_VARIANTS));
}

/** Ids used elsewhere (oto.js defaultPhonemizerFor, OpenUtau class names) -> ours. */
const PHONEMIZER_ALIASES = {
  'en-arpa': 'en-arpasing', arpasing: 'en-arpasing', default: 'generic', 'ja-presamp': 'ja-vcv', 'en-cz': 'en-vccv',
  'fr-m2rug': 'fr-vccv', 'fr-gyroflex': 'fr-cvvc', 'fr-petitmot': 'fr-cvvc', xsampa: 'en-xsampa', 'en-x-sampa': 'en-xsampa',
  'en-to-ja': 'en-ja', 'pt-br-cvc': 'pt-cvc', 'zh-yue-cvvc': 'yue-cvvc', 'yue-cvc': 'yue-cvvc',
};

/** Phonemizer (id or OpenUtau class name) -> one of PHONEMIZERS' ids, or null when there is no equivalent. */
export function mapPhonemizerName(name) {
  const n = String(name || '');
  if (!n) return null;
  if (PHONEMIZER_IDS.has(n)) return n;
  if (PHONEMIZER_ALIASES[n]) return PHONEMIZER_ALIASES[n];
  const cls = n.split('.').pop();
  // OpenUtau ENtoJAPhonemizer ("EN to JA"): English lyrics on a Japanese bank
  if (/^en[-_ ]?to[-_ ]?ja|englishtojapanese/i.test(cls)) return 'en-ja';
  if (/french|fran[cç]ais|(^|[^a-z])fr[-_ ]/i.test(cls)) return /cvvc|gyro|petit/i.test(cls) ? 'fr-cvvc' : 'fr-vccv';
  if (/spanish|espa[ñn]ol/i.test(cls)) return 'es-syllable';
  if (/italian/i.test(cls)) return 'it-syllable';
  if (/korean/i.test(cls)) return 'ko-cvvc';
  if (/cantonese|zh[-_ ]?yue/i.test(cls)) return 'yue-cvvc';
  if (/chinese|mandarin/i.test(cls)) return 'zh-cvvc';
  // OpenUtau EnXSampaPhonemizer (X-SAMPA English CVVC) and the German VCCV / diphone phonemizers
  if (/xsampa|x-sampa/i.test(cls)) return 'en-xsampa';
  if (/german|deutsch/i.test(cls)) return 'de-vccv';
  // OpenUtau PL CVC, TR CVVC, VIE CVVC / VCV, FIL VCV / CVVC and Thai phonemizers
  if (/polish|polski/i.test(cls)) return 'pl-cvc';
  if (/turkish|t[üu]rk[çc]e/i.test(cls)) return 'tr-cvvc';
  if (/vietnam/i.test(cls)) return 'vi-cvvc';
  if (/tagalog|filipino/i.test(cls)) return 'tl-cvvc';
  if (/thai/i.test(cls)) return 'th-cvvc';
  // OpenUtau RU CVC / VCCV, PT-BR CVC
  if (/russian/i.test(cls)) return 'ru-cvc';
  if (/portuguese|pt[-_ ]?br/i.test(cls)) return 'pt-cvc';
  // languages without a UTAU alias phonemizer here: decide from the bank style instead of mis-mapping
  if (/indonesian/i.test(cls)) return null;
  if (/^(pl|tr|vi|vie|tl|fil|th)[-_ ]?(cvc|cvvc|vcv|vccv)$/i.test(cls)) return { pl: 'pl-cvc', tr: 'tr-cvvc', vi: 'vi-cvvc', vie: 'vi-cvvc', tl: 'tl-cvvc', fil: 'tl-cvvc', th: 'th-cvvc' }[cls.split(/[-_ ]|(?=cv|vc)/i)[0].toLowerCase()] || null;
  if (/^(de|pt|ru|yue|vi|pl|th|id|tr|tl)[-_]/i.test(cls)) return null;
  if (/^(zh|ko|es|it)[-_]/i.test(cls)) return null;
  if (/vccv|(^|[^a-z])cz([^a-z]|$)/i.test(cls)) return 'en-vccv';
  if (/arpa/i.test(cls)) return 'en-arpasing';
  if (/cvvc/i.test(cls)) return 'ja-cvvc';
  if (/vcv|presamp/i.test(cls)) return 'ja-vcv';
  if (/japanese|(^|[^a-z])cv([^a-z]|$)|ja-?cv/i.test(cls)) return 'ja-cv';
  if (/default|generic/i.test(cls)) return 'generic';
  return null;
}

// =========================================================================================================
// Resolver (prefix.map, subbank colours, fallbacks)

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function nameToTone(name) {
  const m = /^\s*([A-Ga-g])([#b♯♭]?)(-?\d+)\s*$/.exec(String(name ?? ''));
  if (!m) return NaN;
  let st = NOTE_NAMES.indexOf(m[1].toUpperCase());
  if (m[2] === '#' || m[2] === '♯') st++;
  if (m[2] === 'b' || m[2] === '♭') st--;
  return 12 * (Number(m[3]) + 1) + st;
}

function normalizeRanges(sb) {
  const out = [];
  const src = sb.toneRanges ?? sb.tone_ranges ?? sb.tones ?? [];
  for (const r of Array.isArray(src) ? src : [src]) {
    if (Array.isArray(r) && r.length >= 1) out.push([Number(r[0]), Number(r[r.length - 1])]);
    else if (typeof r === 'number') out.push([r, r]);
    else if (typeof r === 'string') {
      for (const part of r.split(',')) {
        const p = part.split('-');
        if (p.length === 1) {
          const t = nameToTone(p[0]);
          if (t > 0) out.push([t, t]);
        } else if (p.length === 2) {
          const a = nameToTone(p[0]);
          const b = nameToTone(p[1]);
          if (a > 0 && b > 0) out.push([Math.min(a, b), Math.max(a, b)]);
        }
      }
    }
  }
  return out.filter((r) => Number.isFinite(r[0]) && Number.isFinite(r[1]));
}

const rangeDistance = (ranges, tone) => {
  let best = Infinity;
  for (const [lo, hi] of ranges) {
    const d = tone < lo ? lo - tone : tone > hi ? tone - hi : 0;
    if (d < best) best = d;
  }
  return best;
};

/**
 * Alias resolver over an OtoSet. lookup(alias, tone, color) applies (in order) colour subbank, main
 * subbanks / prefix.map for the tone, then the bare alias.
 */
export function createResolver(otoSet) {
  const oto = otoSet || {};
  let byAlias = oto.byAlias;
  if (!(byAlias instanceof Map)) {
    byAlias = new Map();
    for (const e of oto.entries || []) {
      if (!e || e.alias == null) continue;
      if (!byAlias.has(e.alias)) byAlias.set(e.alias, []);
      byAlias.get(e.alias).push(e);
    }
  }
  const subbanks = (oto.subbanks || [])
    .map((sb) => ({ color: sb.color || '', prefix: sb.prefix || '', suffix: sb.suffix || '', ranges: normalizeRanges(sb) }))
    .filter((sb) => sb.prefix || sb.suffix || sb.ranges.length)
    .sort((a, b) => b.prefix.length + b.suffix.length - (a.prefix.length + a.suffix.length));
  const prefixMap = oto.prefixMap instanceof Map ? oto.prefixMap : new Map(Object.entries(oto.prefixMap || {}).map(([k, v]) => [Number(k), v]));
  // entries whose WAV file is missing from the bank (bankfs marks them from utau.missingWavs) never resolve, so
  // the phonemizer falls back to another alias or reports a missing alias instead of rendering silence; nor do
  // unconfigured recording-list placeholders (all values 0: buildOtoSet marks them, oto.js isUnconfiguredOto)
  // (1.1.10) websing: OpenUtau sings every oto line, so nothing is a placeholder here (Cantora: the line below)
  // const placeholder = (e) => (e.unconfigured !== undefined ? !!e.unconfigured : isUnconfiguredOto(e));
  const placeholder = () => false;
  const usable = (list) => {
    if (!list || !list.length) return null;
    for (const e of list) if (e && !e.missing && !placeholder(e)) return e;
    return null;
  };
  const lower = new Map();
  for (const [a, list] of byAlias) {
    if (!usable(list)) continue;
    const k = String(a).normalize('NFC').toLowerCase();
    if (!lower.has(k)) lower.set(k, a);
  }
  const colors = [...new Set(subbanks.map((s) => s.color).filter(Boolean))];

  const get = (alias) => usable(byAlias.get(alias));
  const hit = (alias, how) => {
    const e = get(alias);
    return e ? { alias, entry: e, how } : null;
  };
  const inRange = (sb, tone) => !sb.ranges.length || rangeDistance(sb.ranges, tone) === 0;
  const colorName = (color) => (typeof color === 'number' ? colors[color - 1] || '' : String(color || ''));

  function lookupColor(alias, tone, color) {
    const c = colorName(color);
    if (!c) return null;
    for (const sb of subbanks) if (sb.color === c && inRange(sb, tone)) {
      const r = hit(sb.prefix + alias + sb.suffix, 'color');
      if (r) return r;
    }
    return null;
  }

  function lookup(alias, tone, color) {
    if (alias == null || alias === '') return null;
    const r0 = lookupColor(alias, tone, color);
    if (r0) return r0;
    for (const sb of subbanks) if (!sb.color && inRange(sb, tone)) {
      const r = hit(sb.prefix + alias + sb.suffix, 'subbank');
      if (r) return r;
    }
    const pm = prefixMap.get(tone);
    if (pm && (pm.prefix || pm.suffix)) {
      const r = hit((pm.prefix || '') + alias + (pm.suffix || ''), 'prefixmap');
      if (r) return r;
    }
    return hit(alias, 'exact');
  }

  /** Same affixes from the nearest tone range / prefix.map entry when the tone itself has none. */
  function lookupNearestTone(alias, tone, color) {
    const c = colorName(color);
    const cands = subbanks
      .filter((sb) => sb.color === c || !sb.color)
      .map((sb) => ({ sb, d: rangeDistance(sb.ranges, tone) + (sb.color === c ? 0 : 0.5) }))
      .sort((a, b) => a.d - b.d);
    for (const { sb } of cands) {
      const r = hit(sb.prefix + alias + sb.suffix, 'nearest-tone');
      if (r) return r;
    }
    if (prefixMap.size) {
      const tones = [...prefixMap.keys()].sort((a, b) => Math.abs(a - tone) - Math.abs(b - tone));
      for (const t of tones) {
        const pm = prefixMap.get(t);
        const r = hit((pm.prefix || '') + alias + (pm.suffix || ''), 'nearest-tone');
        if (r) return r;
      }
    }
    return null;
  }

  function lookupLoose(alias) {
    const k = String(alias).normalize('NFC').toLowerCase();
    const a = lower.get(k);
    return a != null ? hit(a, 'loose') : null;
  }

  /**
   * First hit over an ordered candidate list. Colour-specific hits win over plain ones (OpenUtau
   * CheckOtoUntilHit); each candidate is tried exactly, then with kana/romaji spelling variants.
   */
  function find(candidates, tone, color, { variants = aliasVariants } = {}) {
    const cands = candidates.filter((c) => c != null && c !== '');
    if (colorName(color)) {
      for (const c of cands) for (const v of [c, ...variants(c)]) {
        const r = lookupColor(v, tone, color);
        if (r) return { ...r, candidate: c };
      }
    }
    for (const c of cands) {
      const r = lookup(c, tone, color);
      if (r) return { ...r, candidate: c };
      for (const v of variants(c)) {
        const rv = lookup(v, tone, color);
        if (rv) return { ...rv, candidate: c, how: rv.how === 'exact' ? 'variant' : rv.how };
      }
    }
    return null;
  }

  /** Last-resort matching: nearest tone affixes, case/normalization-insensitive match. */
  function findNearest(candidates, tone, color, { variants = aliasVariants } = {}) {
    for (const c of candidates) {
      if (c == null || c === '') continue;
      for (const v of [c, ...variants(c)]) {
        const r = lookupNearestTone(v, tone, color) || lookupLoose(v);
        if (r) return { ...r, candidate: c };
      }
    }
    return null;
  }

  /** Whether a subbank (of the colour, or the main colour) or a prefix.map entry adds affixes at this tone. */
  function coversTone(tone, color) {
    const c = colorName(color);
    for (const sb of subbanks) if ((sb.prefix || sb.suffix) && (!sb.color || sb.color === c) && inRange(sb, tone)) return true;
    const pm = prefixMap.get(tone);
    return !!(pm && (pm.prefix || pm.suffix));
  }

  return { otoSet: oto, byAlias, subbanks, prefixMap, colors, get, has: (a) => !!get(a), lookup, lookupNearestTone, lookupLoose, find, findNearest, coversTone };
}

const resolverCache = new WeakMap();
/** createResolver(otoSet), cached per OtoSet object (a new OtoSet from bankfs gets a new resolver). */
export function cachedResolver(otoSet) {
  if (!otoSet || typeof otoSet !== 'object') return createResolver(otoSet);
  let r = resolverCache.get(otoSet);
  if (!r) resolverCache.set(otoSet, (r = createResolver(otoSet)));
  return r;
}

// =========================================================================================================
// Note groups

const REST_LYRICS = new Set(['', 'r', 'sil', 'pau', 'sp', 'rest']);
const BREATH_LYRICS = new Set(['br', 'breath', 'ap', 'brth']);
export const isRestLyric = (l) => REST_LYRICS.has(String(l ?? '').trim().toLowerCase());
export const isBreathLyric = (l) => BREATH_LYRICS.has(String(l ?? '').trim().toLowerCase());
const EXTENSION_LYRICS = new Set(['-', '+', '+~', '+*', '~', '～', 'ー', '−', '–', '_']);
export const isMelismaLyric = (l) => {
  const s = String(l ?? '').trim();
  return EXTENSION_LYRICS.has(s) || (s.length > 1 && s[0] === '+');
};

/** Split a lyric into { text, raw } where raw is a phonetic hint ("[a か]", "word[w er d]", ".k a"). */
export function parseLyric(lyric) {
  const s = String(lyric ?? '').trim();
  const m = /^(.*?)\[([^\]]*)\]\s*$/.exec(s);
  if (m) return { text: m[1].trim() || m[2].trim(), raw: m[2].trim() || null };
  if (s.length > 1 && s.startsWith('.')) return { text: s.slice(1).trim(), raw: s.slice(1).trim() };
  if (s.startsWith('?') && s.length > 1) return { text: s.slice(1), raw: s.slice(1) };
  return { text: s, raw: null };
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export function noteExp(note, key, def) {
  if (!note) return def;
  if (typeof note[key] === 'number' && Number.isFinite(note[key])) return note[key];
  if (note.exp && typeof note.exp[key] === 'number' && Number.isFinite(note.exp[key])) return note.exp[key];
  return def;
}

/**
 * Group phrase notes: a singing group = a lead note plus following melisma notes ('+', '-'); rests and
 * breaths are their own groups. Adjacent singing groups are linked with prev/next.
 * Overlapping notes (the planner sorts but does not clip them) end where the next later-starting note begins,
 * so every phonemizer sees monotonic groups; the note objects themselves are not changed.
 */
export function buildGroups(notes) {
  const groups = [];
  const list = notes || [];
  let last = null; // last singing group
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (!n) continue;
    const startMs = num(n.startMs, 0);
    let nextStart = Infinity;
    for (let j = i + 1; j < list.length; j++) {
      const s = list[j] ? num(list[j].startMs, 0) : null;
      if (s != null && s > startMs) {
        nextStart = s;
        break;
      }
    }
    const endMs = Math.max(startMs + 1, Math.min(num(n.endMs, startMs + 1), nextStart));
    // a muted note (Synthesizer V "Mute notes") is sung as a rest
    const muted = n.mute === true || n.muted === true;
    const lyric = muted ? '' : n.lyric == null ? '' : String(n.lyric);
    if (isMelismaLyric(lyric) && last && startMs - last.endMs <= ADJACENT_MS && groups[groups.length - 1] === last) {
      last.endMs = Math.max(last.endMs, endMs);
      last.notes.push(n);
      last.noteIndices.push(i);
      continue;
    }
    let kind = 'sing';
    let text = lyric;
    let raw = null;
    if (isRestLyric(lyric)) kind = 'rest';
    else if (isBreathLyric(lyric)) kind = 'breath';
    else if (isMelismaLyric(lyric)) {
      // melisma without a connected previous note: re-sing the previous lyric (or rest if none)
      if (last) {
        text = last.text;
        raw = last.raw;
      } else kind = 'rest';
    } else ({ text, raw } = parseLyric(lyric));
    const g = {
      index: groups.length, kind, lyric, text, raw, notes: [n], noteIndices: [i], noteIndex: i,
      startMs, endMs, tone: num(n.tone, 60), clr: n.clr ?? n.exp?.clr ?? '', lang: n.lang || null,
      vel: noteExp(n, 'vel', 100), prev: null, next: null,
    };
    if (kind === 'sing' && last && groups[groups.length - 1] === last && startMs - last.endMs <= ADJACENT_MS) {
      g.prev = last;
      last.next = g;
    }
    groups.push(g);
    if (kind === 'sing') last = g;
    else last = null;
  }
  return groups;
}

// =========================================================================================================
// Phonemizers

export const velStretch = (vel) => Math.pow(2, 1 - num(vel, 100) / 100);

/**
 * Tone of a group for alias lookups (subbanks / prefix.map): the note's tone + the voice's tone shift (ctx.toneShift:
 * Tone Shift and Key Shift, semitones) + the note's OpenUtau 'shft' expression (g.shft, set by the frontend).
 */
export const lookupTone = (ctx, g) => num(g?.tone, 60) + (ctx?.toneShift || 0) + (g?.shft || 0);

/** Natural length (ms) of a tail/release alias after its preutterance point. */
function naturalTailMs(entry) {
  if (!entry) return 0;
  if (entry.cutoff < 0) return Math.max(0, -entry.cutoff - entry.preutter);
  return 250;
}

/** Japanese mora used for candidate building: kana (romaji lyrics converted), katakana -> hiragana. */
function jaMora(text) {
  const t = String(text ?? '').trim();
  if (!t) return t;
  if (hasKana(t)) return toHiragana(t);
  const k = romajiToKana(t);
  return k || t;
}

function jaVowelOfGroup(g) {
  if (!g) return null;
  return kanaVowel(g.raw || g.text);
}

/**
 * The vowel a group ends on as sung: a multi-mora lyric on one note sung through its first mora ('あい' as 'あ',
 * 'hello' as 'へ') ends on that mora's vowel, so the next VCV / VC and the tail start from it ('a の', not 'i の').
 * `sung`: the phonemizer call's own map (groupIndex -> vowel); the shared groups are never changed.
 */
function sungVowel(sung, g) {
  if (!g) return null;
  return sung && sung.has(g.index) ? sung.get(g.index) : jaVowelOfGroup(g);
}

/** Record the vowel of a lead alias that reduced a multi-mora lyric to its first mora (kanaSubstitutes). */
function noteSungVowel(sung, g, k, res) {
  if (!res || res.how !== 'substitute' || !hasKana(k)) return;
  const morae = splitMorae(k);
  if (morae.length < 2) return;
  const via = String(res.via ?? '').trim();
  const tok = via ? via.split(/\s+/).pop() : '';
  const v = (tok && kanaVowel(tok)) || kanaVowel(morae[0]);
  if (v) sung.set(g.index, v);
}

/** Kana sung like another one (を = お, ぢ = じ, づ = ず, ゐ = い, ゑ = え): banks often record only the second. */
const KANA_EQUIV = { 'を': 'お', 'ぢ': 'じ', 'づ': 'ず', 'ゐ': 'い', 'ゑ': 'え' };

/**
 * A lead alias that hit a bare, unaffixed alias ('を', how 'exact') while the bank has a subbank / prefix.map entry
 * for this tone: the equivalent kana's alias in that subbank ('u おG4') is the better recording. Returns the
 * equivalent's hit (as a substitute, reported as an alias fallback) or `res` unchanged.
 */
function preferAffixedEquivalent(ctx, g, res, k, candsFor) {
  const eq = KANA_EQUIV[k];
  if (!eq || !res || res.how !== 'exact') return res;
  const tone = lookupTone(ctx, g);
  if (!ctx.resolver.coversTone?.(tone, g.clr)) return res;
  const alt = ctx.resolver.find(uniq(candsFor(eq)), tone, g.clr);
  if (alt && (alt.how === 'subbank' || alt.how === 'prefixmap' || alt.how === 'color')) return { ...alt, how: 'substitute', candidate: res.candidate, via: alt.candidate };
  return res;
}

function makePh(g, res, role, positionMs, extra = {}) {
  return {
    alias: res ? res.alias : null,
    entry: res ? res.entry : null,
    requested: res ? res.candidate : extra.requested,
    how: res ? res.how : 'missing',
    groupIndex: g.index,
    noteIndex: g.noteIndex,
    positionMs,
    role,
    tone: g.tone,
    clr: g.clr,
    vel: g.vel,
    missing: !res,
    ...extra,
  };
}

function resolveWithFallback(ctx, g, candidates, { substitute = null, variants = undefined } = {}) {
  const tone = lookupTone(ctx, g);
  // variants: the spelling variants tried per candidate (default: the resolver's kana / romaji ones)
  const vo = variants ? { variants } : undefined;
  const r = ctx.resolver.find(candidates, tone, g.clr, vo);
  if (r) return r;
  const near = ctx.resolver.findNearest(candidates, tone, g.clr, vo);
  if (near) return { ...near, how: near.how || 'nearest' };
  if (substitute) {
    const subs = substitute();
    if (subs.length) {
      const s = ctx.resolver.find(subs, tone, g.clr) || ctx.resolver.findNearest(subs, tone, g.clr);
      // `via`: the substitute candidate that resolved (callers adjust a borrowed alias' timing from it)
      if (s) return { ...s, how: 'substitute', candidate: candidates[0], via: s.candidate };
    }
  }
  return null;
}

function breathPh(ctx, g) {
  const res = resolveWithFallback(ctx, g, [g.raw, 'br', 'breath', '息', '吸', '- 息', '-br', 'hh']);
  return makePh(g, res, 'breath', g.startMs, { requested: 'br', kind: 'breath' });
}

/** Spelling variants are never right for symbols (tails, VCs, diphones, VCCV links). */
const NO_VARIANTS = { variants: () => [] };

/**
 * Exact symbol alias lookup (no spelling variants, case-sensitive), then the same alias in the nearest pitch's
 * subbank: multi-pitch banks often record a transition at some pitches only ('Ich_A3' but no 'Ich' at C4).
 */
function findSymbol(resolver, cands, tone, clr) {
  const r = resolver.find(cands, tone, clr, NO_VARIANTS);
  if (r || !(resolver.subbanks?.length || resolver.prefixMap?.size)) return r;
  for (const c of cands) {
    if (c == null || c === '') continue;
    const n = resolver.lookupNearestTone(c, tone, clr);
    if (n) return { ...n, candidate: c };
  }
  return null;
}

/**
 * Phrase-end release from an explicit candidate list ('a R', 'a -', 'ow -', 'a-' ...). Exact (affixed) aliases
 * only: tail symbols are not kana/romaji morae, so 'iy R' must never fall back to the VC 'iy r'.
 */
function tailWith(ctx, g, cands, { force = false } = {}) {
  // force: a word-final consonant release ('k -') is part of the lyric, not an optional phrase-end tail
  if ((ctx.autoTail === false && !force) || !cands.length) return null;
  const next = ctx.groups[g.index + 1];
  const gap = next ? next.startMs - g.endMs : Infinity;
  // a following rest *note* gives the tail its own duration; a bare gap needs room
  const restNote = next && next.kind === 'rest' ? next : null;
  if (!restNote && gap < (force ? 25 : 80)) return null;
  const tone = lookupTone(ctx, g);
  const res = findSymbol(ctx.resolver, cands.filter(Boolean), tone, g.clr);
  if (!res) return null;
  // phrase end: the render pipeline keeps ~300 ms after the last note
  const avail = restNote ? restNote.endMs - g.endMs : gap === Infinity ? 260 : gap * 0.7;
  const len = Math.max(force ? 15 : 30, Math.min(naturalTailMs(res.entry) || 200, avail, 600));
  return makePh(g, res, 'tail', g.endMs, { endMs: g.endMs + len, noteIndex: restNote ? restNote.noteIndex : g.noteIndex });
}

function tailFor(ctx, g, vowel, extraCands = []) {
  if (!vowel) return null;
  return tailWith(ctx, g, [`${vowel} R`, `${vowel} -`, `${vowel}R`, ...extraCands]);
}

/** A romaji lyric spelled differently from its kana's primary romaji ('la' for ら): try it literally first. */
function romajiLiteral(text, kana) {
  const t = String(text ?? '').trim();
  if (!t || !/^[a-z]+$/i.test(t) || !hasKana(kana)) return null;
  const prim = kanaToRomaji(kana)[0];
  return prim && prim !== t.toLowerCase() ? t : null;
}

const uniq = (list) => [...new Set(list.filter((c) => c != null && c !== ''))];

/** A sokuon lyric ('っ', 'ッ', 'cl'): a closure (silence) when the bank records no alias for it. */
const isSokuon = (g) => {
  const t = String(g?.text ?? '').trim();
  return !g?.raw && !manualAlias(g) && (toHiragana(t) === 'っ' || t.toLowerCase() === 'cl');
};

function phonemizeJaCV(ctx) {
  const out = [];
  for (const g of ctx.groups) {
    if (g.kind === 'breath') { out.push(breathPh(ctx, g)); continue; }
    if (g.kind !== 'sing') continue;
    const k = jaMora(g.text);
    const lit = romajiLiteral(g.text, k);
    const cands = [];
    if (g.raw) cands.push(g.raw);
    const manual = manualAlias(g);
    if (manual) cands.push(manual);
    if (lit) {
      if (!g.prev) cands.push(`- ${lit}`);
      cands.push(lit);
    }
    if (!g.prev) cands.push(`- ${k}`);
    cands.push(k);
    if (g.text !== k) cands.push(g.text);
    let res = resolveWithFallback(ctx, g, uniq(cands), { substitute: () => kanaSubstitutes(k) });
    res = preferAffixedEquivalent(ctx, g, res, k, (eq) => (g.prev ? [eq] : [`- ${eq}`, eq]));
    if (!res && isSokuon(g)) continue; // っ: a short closure before the next mora
    out.push(makePh(g, res, 'cv', g.startMs, { requested: g.raw || k, anchor: true, ...(kanaConsonant(k) ? {} : { vowelOnly: true }) }));
  }
  return out;
}

function manualAlias(g) {
  const p = g.notes[0]?.phonemes;
  if (Array.isArray(p) && p.length) return p.join(' ');
  if (typeof p === 'string' && p.trim()) return p.trim();
  return null;
}

function vcvCandidates(g, k, prevVowel) {
  const cands = [];
  if (g.raw) cands.push(g.raw);
  if (!g.prev) cands.push(`- ${k}`, k, `* ${k}`);
  else if (prevVowel) cands.push(`${prevVowel} ${k}`, `* ${k}`, k, `- ${k}`);
  else cands.push(`- ${k}`, k, `* ${k}`);
  return cands;
}

/**
 * Phrase-start fallbacks of a VCV-only bank (no '- か' / 'か'): the mora after 'n' or a vowel ('n か', 'a か' …,
 * the mora's own vowel first). The borrowed lead-in is skipped (preutterance shortened by the overlap, softer
 * attack) and the alias is reported as an alias-fallback, not as missing.
 */
function vcvStartFallbacks(k) {
  const own = kanaVowel(k);
  return uniq(['n', ...[own, 'a', 'i', 'u', 'e', 'o'].filter((v) => v && v !== 'n')].map((v) => `${v} ${k}`));
}
const BORROWED_START = /^(n|[aiueo]) /;

function phonemizeJaVCV(ctx) {
  const out = [];
  const sung = new Map(); // group index -> vowel it ends on (multi-mora lyrics sung through their first mora)
  for (const g of ctx.groups) {
    if (g.kind === 'breath') { out.push(breathPh(ctx, g)); continue; }
    if (g.kind !== 'sing') continue;
    const k = jaMora(g.text);
    const lit = romajiLiteral(g.text, k);
    const pv = g.prev ? sungVowel(sung, g.prev) : null;
    const cands = uniq([...(lit ? vcvCandidates(g, lit, pv) : []), ...vcvCandidates({ ...g, raw: lit ? null : g.raw }, k, pv)]);
    // を / ぢ / づ / ゐ / ゑ: the VCV of the kana sung alike ('u お') right after the exact one ('u を'), before the
    // bare CV ('を'), which would sing an unaffixed sample in a multi-pitch bank
    const eq = KANA_EQUIV[k];
    const eqAlias = eq && pv ? `${pv} ${eq}` : null;
    if (eqAlias) {
      const at = cands.indexOf(`${pv} ${k}`);
      cands.splice(at >= 0 ? at + 1 : cands.length, 0, eqAlias);
    }
    const manual = manualAlias(g);
    if (manual) cands.splice(g.raw ? 1 : 0, 0, manual);
    const start = !(g.prev && pv);
    let res = resolveWithFallback(ctx, g, cands, {
      substitute: () => [
        ...(start ? vcvStartFallbacks(k) : []),
        ...kanaSubstitutes(k).flatMap((s) => [...vcvCandidates({ ...g, raw: null }, s, pv), ...(start ? vcvStartFallbacks(s) : [])]),
      ],
    });
    if (res && eqAlias && res.candidate === eqAlias) res = { ...res, how: 'substitute', via: eqAlias, candidate: cands[0] };
    res = preferAffixedEquivalent(ctx, g, res, k, (x) => vcvCandidates({ ...g, raw: null }, x, pv));
    noteSungVowel(sung, g, k, res);
    if (!res && isSokuon(g)) continue; // っ: a closure (the next mora starts fresh: '- か')
    const extra = { requested: cands[0], anchor: true, ...(kanaConsonant(k) ? {} : { vowelOnly: true }) };
    if (start && res?.how === 'substitute' && BORROWED_START.test(String(res.via || '')) && res.entry) {
      // skip the borrowed vowel lead-in ('a' of 'a か') and fade the start in
      extra.preutterDelta = -Math.max(0, Number(res.entry.overlap) || 0) * velStretch(g.vel);
      extra.attackDelta = 15;
    }
    out.push(makePh(g, res, g.prev && pv ? 'vcv' : 'cv', g.startMs, extra));
    if (!g.next) {
      const t = tailFor(ctx, g, sungVowel(sung, g));
      if (t) out.push(t);
    }
  }
  return out;
}

const PLAIN_VOWEL_LYRICS = new Set(['あ', 'い', 'う', 'え', 'お', 'ん', 'R', '-']);

function phonemizeJaCVVC(ctx) {
  const mains = new Map(); // group index -> placed CV
  const closures = new Set(); // groups of an unrecorded っ (sung as a closure)
  const sung = new Map(); // group index -> vowel it ends on (multi-mora lyrics sung through their first mora)
  const out = [];
  for (const g of ctx.groups) {
    if (g.kind === 'breath') { out.push(breathPh(ctx, g)); continue; }
    if (g.kind !== 'sing') continue;
    const k = jaMora(g.text);
    const lit = romajiLiteral(g.text, k);
    const pv = g.prev ? sungVowel(sung, g.prev) : null;
    const cands = [];
    if (g.raw) cands.push(g.raw);
    const manual = manualAlias(g);
    if (manual) cands.push(manual);
    for (const m of lit ? [lit, k] : [k]) {
      if (!g.prev) cands.push(`- ${m}`, m);
      else if (PLAIN_VOWEL_LYRICS.has(k) && pv) cands.push(`${pv} ${m}`, `* ${m}`, m);
      else cands.push(`* ${m}`, m);
    }
    let res = resolveWithFallback(ctx, g, uniq(cands), { substitute: () => kanaSubstitutes(k) });
    res = preferAffixedEquivalent(ctx, g, res, k, (eq) => (!g.prev ? [`- ${eq}`, eq] : [`* ${eq}`, eq]));
    noteSungVowel(sung, g, k, res);
    if (!res && isSokuon(g)) {
      closures.add(g.index);
      continue;
    }
    const ph = makePh(g, res, 'cv', g.startMs, { requested: g.raw || k, anchor: true, ...(kanaConsonant(k) ? {} : { vowelOnly: true }) });
    mains.set(g.index, ph);
    out.push(ph);
  }
  // VC transitions at the end of each note that is followed by a connected note
  const vcs = [];
  for (const g of ctx.groups) {
    if (g.kind !== 'sing' || closures.has(g.index)) continue;
    let nx = g.next;
    if (nx && closures.has(nx.index)) {
      // っ: the VC into the consonant after it ends where the closure starts; a phrase-final っ just stops
      nx = nx.next;
      if (!nx || closures.has(nx.index)) continue;
    } else if (!nx) {
      const t = tailFor(ctx, g, sungVowel(sung, g));
      if (t) vcs.push(t);
      continue;
    }
    if (nx.raw) continue;
    const nk = jaMora(nx.text);
    if (PLAIN_VOWEL_LYRICS.has(nk)) continue;
    const c = kanaConsonant(nk);
    // a romaji lyric's own onset first ('la' -> 'a l'), then the kana consonant ('a r'), then substitutions
    const ntxt = stripDecorations(nx.text);
    const litC = /^[a-z]+$/i.test(ntxt) ? (/^[^aiueo]+/i.exec(ntxt)?.[0] || '').toLowerCase() || null : null;
    const v = sungVowel(sung, g);
    if ((!c && !litC) || !v) continue;
    const cands = uniq([
      litC && `${v} ${litC}`, c && `${v} ${c}`,
      ...[litC, c].filter(Boolean).flatMap((x) => (CONSONANT_FALLBACK[x] || []).map((s) => `${v} ${s}`)),
    ]);
    const tone = lookupTone(ctx, g);
    const res = ctx.resolver.find(cands, tone, g.clr, { variants: () => [] });
    if (!res) continue;
    const nextCV = mains.get(nx.index);
    let base = 120;
    if (nextCV?.entry) base = nextCV.entry.overlap < 0 ? nextCV.entry.preutter - nextCV.entry.overlap : nextCV.entry.preutter;
    const groupDur = g.endMs - g.startMs;
    const vcLen = Math.max(10, Math.min(groupDur / 2, base * velStretch(nx.vel)));
    vcs.push(makePh(g, res, 'vc', g.endMs - vcLen));
  }
  return out.concat(vcs);
}

/**
 * G2P language of a group: the note's own language (PlanNote.lang, set per note or for lyrics in another script),
 * else an explicit track language (voice.language, ctx.trackLanguage), else the phonemizer's language.
 */
function g2pLanguage(ctx, g, lang) {
  if (g.lang && g.lang !== 'auto') return g.lang;
  const t = ctx.trackLanguage;
  if (t && t !== 'auto' && t !== lang) return t;
  return lang;
}

/** One ctx.phonemize call -> { list } (unified phonemes) or { fallback: true } when the lyric was unreadable. */
function runG2P(ctx, g, L) {
  if (typeof ctx.phonemize !== 'function') return null;
  try {
    const r = ctx.phonemize(g.text, L, { prev: g.prev?.text ?? null, next: g.next?.text ?? null, tone: g.tone });
    if (!r || typeof r.then === 'function') return null;
    // phonemize() sings an unreadable lyric (emoji, a script the language cannot read) as a neutral 'a'
    // ({ fallback: true }); an UTAU bank must not: the lyric goes through the literal alias lookup instead
    if (!Array.isArray(r) && (r.fallback || r.rest)) return { fallback: true, list: [] };
    const list = (Array.isArray(r) ? r : r.phonemes || []).map((s) => String(s ?? '').trim()).filter((s) => s && !SKIP_UNIFIED.has(s));
    return { list };
  } catch {
    return null;
  }
}

/** Unified phonemes of a lyric through the G2P (note / track language first, then the phonemizer's); [] if none. */
function g2pPhonemes(ctx, g, lang) {
  const L = g2pLanguage(ctx, g, lang);
  let r = runG2P(ctx, g, L);
  if ((!r || r.fallback || !r.list.length) && L !== lang) r = runG2P(ctx, g, lang);
  return r && !r.fallback ? r.list : [];
}

/**
 * The bank's pronunciation dictionary for the running phonemizer (bankfs OtoSet.dictionaries: the singer-folder
 * arpasing.yaml / en-xsampa.yaml OpenUtau's ARPAsing and EN X-SAMPA phonemizers read before their G2P), or null.
 */
function bankDictionary(ctx) {
  const d = ctx.resolver?.otoSet?.dictionaries;
  return (d && ctx.phonemizer && d[ctx.phonemizer]) || null;
}
const PUNCT_EDGES = /^[\s"'“”‘’¿¡([{]+|[\s"'“”‘’.,!?;:)\]}…]+$/g;
/**
 * Phonemes of a lyric in a bank dictionary ({ entries: Map(lower-cased grapheme -> phonemes), replacements }): the
 * lyric as typed, without surrounding punctuation, or word by word when every word is listed; else null.
 */
export function dictionaryPhonemes(dict, text) {
  const entries = dict?.entries;
  if (!(entries instanceof Map) || !entries.size) return null;
  const key = (s) => s.normalize('NFC').toLowerCase();
  const t = String(text ?? '').trim();
  if (!t) return null;
  let hit = entries.get(key(t));
  if (!hit) {
    const bare = t.replace(PUNCT_EDGES, '');
    if (bare && bare !== t) hit = entries.get(key(bare));
  }
  if (!hit) {
    const words = t.split(/\s+/).map((w) => w.replace(PUNCT_EDGES, '')).filter(Boolean);
    if (words.length > 1) {
      const parts = words.map((w) => entries.get(key(w)));
      if (parts.every(Boolean)) hit = parts.flat();
    }
  }
  if (!hit || !hit.length) return null;
  const rep = dict.replacements;
  return rep instanceof Map && rep.size ? hit.flatMap((p) => rep.get(p) || [p]) : hit.slice();
}
/** A dictionary ARPAbet token in our spelling ('AH0' -> 'ah'); bank-specific symbols stay as written. */
const arpaToken = (p) => {
  const l = String(p).toLowerCase().replace(/[0-2]$/, '');
  return ARPA_VOWELS.has(l) || ARPA_CONSONANTS.has(l) ? l : String(p);
};

/**
 * ARPAbet symbols for a group: raw hint, note.phonemes, the bank's own dictionary (arpasing.yaml / en-xsampa.yaml),
 * the English (or note / track language) G2P, or an ARPAbet lyric.
 */
function arpaSymbols(ctx, g) {
  if (g.raw) return unifiedToArpa(g.raw.split(/\s+/));
  const p = g.notes[0]?.phonemes;
  if (Array.isArray(p) && p.length) return unifiedToArpa(p);
  if (typeof p === 'string' && p.trim()) return unifiedToArpa(p.trim().split(/\s+/));
  const dict = bankDictionary(ctx);
  if (dict) {
    const d = dictionaryPhonemes(dict, g.text);
    // ARPAsing dictionaries are ARPAbet; the EN X-SAMPA one mixes ARPAbet and X-SAMPA (xsampaSymbols maps both)
    if (d) return ctx.phonemizer === 'en-xsampa' ? d : d.map(arpaToken);
  }
  const toks = g.text.trim().split(/\s+/);
  if (toks.length > 1 && toks.every((t) => isArpa(t.toLowerCase()))) return toks.map((t) => t.toLowerCase());
  const arpa = unifiedToArpa(g2pPhonemes(ctx, g, 'en'));
  // a word the bank dictionary does not list: its replacements still respell the G2P's ARPAbet the way the bank
  // records it (Joule's en-xsampa.yaml: er -> '@r', dx -> '4'; the bank has no '3' vowel)
  const rep = dict?.replacements;
  return rep instanceof Map && rep.size ? arpa.flatMap((p) => rep.get(p) || [p]) : arpa;
}

function diphoneCandidates(prev, cur) {
  const ps = [prev, ...(prev === '-' ? [] : ARPA_FALLBACK[prev] || [])];
  const cs = [cur, ...(ARPA_FALLBACK[cur] || [])];
  const out = [];
  for (const c of cs) for (const p of ps) out.push(`${p} ${c}`);
  if (prev !== '-') for (const c of cs) out.push(`- ${c}`);
  for (const c of cs) out.push(c);
  return out;
}

function phonemizeArpasing(ctx) {
  const out = [];
  const noVariants = { variants: () => [] };
  // vowels: ARPAbet's, plus the ones the bank's arpasing.yaml declares (symbols of type vowel)
  const dictVowels = bankDictionary(ctx)?.vowels;
  const isV = (s) => ARPA_VOWELS.has(s) || !!dictVowels?.has(s);
  let prevGroupSyms = null; // symbols of the previous connected group
  let lastPos = -Infinity;
  let lastEnd = -Infinity; // end of the previous singing group
  for (const g of ctx.groups) {
    if (g.kind === 'breath') {
      out.push(breathPh(ctx, g));
      prevGroupSyms = null;
      continue;
    }
    if (g.kind !== 'sing') {
      prevGroupSyms = null;
      continue;
    }
    const tone = lookupTone(ctx, g);
    let syms = arpaSymbols(ctx, g);
    if (!syms.length) {
      // not phonemizable: exact lyric alias (generic behaviour)
      const res = resolveWithFallback(ctx, g, [g.text]);
      out.push(makePh(g, res, 'cv', g.startMs, { requested: g.text, anchor: true }));
      prevGroupSyms = null;
      continue;
    }
    const startPrev = g.prev && prevGroupSyms && prevGroupSyms.length ? prevGroupSyms[prevGroupSyms.length - 1] : '-';
    // resolve diphone aliases
    const items = syms.map((s, i) => {
      const prev = i === 0 ? startPrev : syms[i - 1];
      const cands = diphoneCandidates(prev, s);
      const res = ctx.resolver.find(cands, tone, g.clr, noVariants) || ctx.resolver.findNearest(cands, tone, g.clr, noVariants);
      // a vowel entered from a vowel or the phrase start ('aa iy', '- aa') has no consonant to strengthen
      return { sym: s, vowel: isV(s), res, requested: cands[0], vowelOnly: isV(s) && (prev === '-' || isV(prev)) };
    });
    // vowel anchors: distribute vowels over the notes of the group
    const vIdx = items.map((it, i) => (it.vowel ? i : -1)).filter((i) => i >= 0);
    const noteStarts = g.notes.map((n) => num(n.startMs, g.startMs));
    const stretch = velStretch(g.vel);
    const pos = new Array(items.length).fill(null);
    if (!vIdx.length) {
      items.forEach((_, i) => { pos[i] = g.startMs + ((g.endMs - g.startMs) * i) / Math.max(1, items.length); });
    } else {
      const m = vIdx.length;
      const k = noteStarts.length;
      vIdx.forEach((vi, j) => {
        if (m <= k) pos[vi] = noteStarts[j];
        else if (j < k - 1) pos[vi] = noteStarts[j];
        else {
          const lastStart = noteStarts[k - 1];
          const rem = m - (k - 1);
          pos[vi] = lastStart + ((g.endMs - lastStart) * (j - (k - 1))) / rem;
        }
      });
      // onsets: consonants before each vowel, placed backwards from the vowel using the next alias' preutter
      for (let j = 0; j < m; j++) {
        const vi = vIdx[j];
        const from = j === 0 ? 0 : vIdx[j - 1] + 1;
        if (from >= vi) continue;
        const lens = [];
        for (let i = from; i < vi; i++) {
          const nxt = items[i + 1].res?.entry;
          const base = nxt ? (nxt.overlap < 0 ? nxt.preutter - nxt.overlap : nxt.preutter) : 60;
          lens.push(Math.max(20, Math.min(300, base)) * stretch);
        }
        let total = lens.reduce((a, b) => a + b, 0);
        const anchorPrev = j === 0 ? (g.prev ? Math.max(lastPos, g.prev.startMs) : Math.max(lastPos, lastEnd, pos[vi] - 400)) : pos[vIdx[j - 1]];
        const avail = j === 0 && !g.prev ? pos[vi] - anchorPrev : 0.5 * (pos[vi] - anchorPrev);
        const scale = total > avail && total > 0 ? Math.max(0, avail) / total : 1;
        let t = pos[vi];
        for (let i = vi - 1; i >= from; i--) {
          t -= lens[i - from] * scale;
          pos[i] = t;
        }
      }
      // coda: consonants after the last vowel, at the end of the group
      const lv = vIdx[m - 1];
      const nCoda = items.length - 1 - lv;
      if (nCoda > 0) {
        const room = (g.endMs - pos[lv]) * 0.4;
        const each = Math.min(80 * stretch, room / nCoda);
        for (let c = 1; c <= nCoda; c++) pos[lv + c] = g.endMs - (nCoda - c + 1) * each;
      }
    }
    const anchors = new Set(noteStarts);
    items.forEach((it, i) => {
      out.push(makePh(g, it.res, it.vowel ? 'vowel' : 'consonant', pos[i], { requested: it.requested, symbol: it.sym, anchor: it.vowel && anchors.has(pos[i]), ...(it.vowelOnly ? { vowelOnly: true } : {}) }));
    });
    lastPos = Math.max(lastPos, ...pos.filter((p) => p != null));
    lastEnd = g.endMs;
    prevGroupSyms = syms;
    if (!g.next) {
      const lastSym = syms[syms.length - 1];
      const t = tailFor(ctx, g, lastSym, (ARPA_FALLBACK[lastSym] || []).map((s) => `${s} -`));
      if (t) out.push(t);
    }
  }
  return out;
}

function phonemizeGeneric(ctx) {
  const out = [];
  for (const g of ctx.groups) {
    if (g.kind === 'breath') { out.push(breathPh(ctx, g)); continue; }
    if (g.kind !== 'sing') continue;
    const cands = [];
    if (g.raw) cands.push(g.raw);
    const manual = manualAlias(g);
    if (manual) cands.push(manual);
    cands.push(g.text);
    // VCCV-style heads ('-ka', no space) and UTAU heads ('- ka')
    if (!g.prev) cands.push(`- ${g.text}`, `-${g.text}`);
    const res = resolveWithFallback(ctx, g, uniq(cands), { substitute: () => (hasKana(g.text) || romajiToKana(g.text) ? kanaSubstitutes(jaMora(g.text)) : []) });
    out.push(makePh(g, res, 'cv', g.startMs, { requested: g.raw || g.text, anchor: true }));
  }
  return out;
}

// =========================================================================================================
// Syllable-based phonemizers: EN VCCV (Cz), FR VCCV (m2RUg / Fraloids), FR CVVC (Gyroflex / Petit Mot)
//
// OpenUtau's SyllableBasedPhonemizer family (EnglishVCCVPhonemizer, FrenchVCCVPhonemizer, FrenchCVVCPhonemizer):
// the lyric is phonemized (ctx.phonemize -> unified symbols), mapped to the bank's symbol set and split into
// syllables around the vowels. Every syllable becomes [VC link] [consonant cluster links] CV (or VV / start CV),
// the CV sitting on the vowel's note start; a phrase end becomes [VC] [CC] + ending alias ('V -', 'VC -', 'C -').
// Both spellings of every alias shape are tried (spaced m2RUg 'a t' / '- ba', unspaced Cz & Gyroflex 'at' /
// '-ba'), so one engine serves the three conventions; only the symbol tables differ.

const CZ_VOWELS = new Set(['a', '@', 'u', '0', '8', 'I', 'e', '3', 'A', 'i', 'E', 'O', 'Q', '6', 'o', '1ng', '9', '&', 'x', '1', 'Y', 'L', 'W', '8n', 'Ang', '9l']);
const CZ_CONSONANTS = new Set(['b', 'ch', 'd', 'dh', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'ng', 'p', 'r', 's', 'sh', 't', 'th', 'v', 'w', 'y', 'z', 'zh', 'dd', 'hh', 'sp', 'st']);
/** ARPAbet -> Cz VCCV (OpenUtau EnglishVCCVPhonemizer); unlisted ARPAbet consonants keep their name. */
const ARPA_TO_CZ = {
  aa: 'a', ae: '@', ah: 'u', ao: '9', aw: '8', ay: 'I', eh: 'e', er: '3', ey: 'A', hh: 'h', ih: 'i', iy: 'E', jh: 'j',
  ow: 'O', oy: 'Q', uh: '6', uw: 'o', dx: 'dd', ax: 'x', q: null,
};
/** Vowel + coda merges of the Cz set (used only when the bank records them). */
const CZ_MERGES = [[['ih', 'ng'], '1ng'], [['iy', 'ng'], '1ng'], [['ae', 'ng'], 'Ang'], [['aw', 'n'], '8n'], [['ao', 'l'], '9l'], [['aa', 'l'], '9l']];

const M2_VOWELS = new Set(['A', 'E', 'e', '2', '9', 'i', 'o', 'O', 'u', 'y', 'a', 'U', '0', "A'", "E'", "e'", "2'", "9'", "i'", "o'", "O'", "u'", "y'", "a'", "U'", "0'"]);
const M2_CONSONANTS = new Set(['b', 'd', 'f', 'g', 'Z', 'k', 'l', 'm', 'n', 'p', 'R', 's', 'S', 't', 'v', 'w', 'j', 'z', 'J', 'H', 'h', '4', 'r']);
/** Unified (src/synth/phonemes.js, French phonemizer output) -> m2RUg (OpenUtau FrenchVCCVPhonemizer). */
const UNIFIED_TO_M2 = {
  a: 'A', aa: 'A', ae: 'A', ah: 'A', e: 'e', ey: 'e', eh: 'E', i: 'i', ih: 'i', iy: 'i', o: 'o', ow: 'o', ao: 'O',
  u: 'u', uw: 'u', uh: 'u', ux: 'u', ue: 'y', oe: '2', ax: '2', er: '9',
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', p_h: 'p', t_h: 't', k_h: 'k', f: 'f', v: 'v', s: 's', z: 'z', sh: 'S',
  zh: 'Z', sy: 'S', zy: 'Z', m: 'm', n: 'n', ny: 'J', N: 'n', ng: 'n', l: 'l', w: 'w', y: 'j', h: 'h', hh: 'h', hy: 'h',
  dx: 'R', rr: 'R', r: 'R', x: 'R', R: 'R', th: 't', dh: 'd', F: 'f',
  ch: ['t', 'S'], jh: ['d', 'Z'], ts: ['t', 's'], dz: ['d', 'z'], cy: ['t', 'S'], jy: ['d', 'Z'], q: null,
};
const M2_NASAL = { a: 'a', aa: 'a', ah: 'a', ae: 'a', e: 'U', eh: 'U', i: 'U', ih: 'U', oe: 'U', ue: 'U', ax: 'U', o: '0', ao: '0', ow: '0' };

const GY_VOWELS = new Set(['ah', 'ae', 'eh', 'ee', 'oe', 'ih', 'oh', 'oo', 'ou', 'uh', 'en', 'in', 'on', 'oi', 'ui']);
const GY_CONSONANTS = new Set(['b', 'd', 'f', 'g', 'j', 'k', 'l', 'm', 'n', 'p', 'r', 's', 'sh', 't', 'v', 'w', 'y', 'z', 'h']);
/** Unified -> Gyroflex / Petit Mot (OpenUtau FrenchCVVCPhonemizer: aa->ah, ai->ae, ei->eh, eu->ee, uu->uh …). */
const UNIFIED_TO_GY = {
  a: 'ah', aa: 'ah', ae: 'ah', ah: 'ah', e: 'eh', ey: 'eh', eh: 'ae', i: 'ih', ih: 'ih', iy: 'ih', o: 'oh', ow: 'oh', ao: 'oo',
  u: 'ou', uw: 'ou', uh: 'ou', ux: 'ou', ue: 'uh', oe: 'ee', ax: 'ee', er: 'oe',
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', p_h: 'p', t_h: 't', k_h: 'k', f: 'f', v: 'v', s: 's', z: 'z', sh: 'sh',
  zh: 'j', sy: 'sh', zy: 'j', m: 'm', n: 'n', ny: ['n', 'y'], N: 'n', ng: 'n', l: 'l', w: 'w', y: 'y', h: 'h', hh: 'h',
  hy: 'h', dx: 'r', rr: 'r', r: 'r', x: 'r', R: 'r', th: 't', dh: 'd', F: 'f',
  ch: ['t', 'sh'], jh: ['d', 'j'], ts: ['t', 's'], dz: ['d', 'z'], cy: ['t', 'sh'], jy: ['d', 'j'], q: null,
};
const GY_NASAL = { a: 'en', aa: 'en', ah: 'en', ae: 'en', e: 'in', eh: 'in', i: 'in', ih: 'in', oe: 'in', ue: 'in', ax: 'in', o: 'on', ao: 'on', ow: 'on' };

/** Spanish CVVC (Hoshino Mariposa / SpanishSyllableBasedPhonemizer symbols). */
const ES_VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const ES_CONSONANTS = new Set(['b', 'ch', 'd', 'f', 'g', 'h', 'h\\', 'j', 'k', 'l', 'm', 'n', 'nh', 'p', 'r', 'rr', 's', 'z', 't', 'w', 'y', 'v', 'zz', 'ts', 'dz', 'sh', 'zh', 'Z', 'ng', 'x', 'ks']);
/** Unified (src/synth/phonemizers/es.js output) -> Spanish CVVC symbols. Jota x -> j, ñ ny -> nh, tap dx -> r. */
const UNIFIED_TO_ES = {
  a: 'a', aa: 'a', ah: 'a', ae: 'a', ax: 'a', e: 'e', eh: 'e', ey: 'e', i: 'i', ih: 'i', iy: 'i', o: 'o', ao: 'o', ow: 'o',
  u: 'u', uw: 'u', uh: 'u', ux: 'u',
  p: 'p', b: 'b', bh: 'b', v: 'b', t: 't', d: 'd', dh: 'd', k: 'k', g: 'g', gh: 'g', f: 'f', s: 's', z: 's', th: 'z',
  x: 'j', h: 'h', hh: 'h', ch: 'ch', y: 'y', jh: 'y', ny: 'nh', m: 'm', n: 'n', ng: 'n', N: 'n', l: 'l', dx: 'r', r: 'r',
  rr: 'rr', R: 'rr', w: 'w', sh: 'sh', zh: 'zh', ts: 'ts', dz: 'dz', q: null,
};
/** Italian CVVC (MakkuPizza list / ItalianSyllableBasedPhonemizer): 3 = è, 0 = ò, j = gli, N / M nasal codas. */
const IT_VOWELS = new Set(['a', 'e', '3', 'i', 'o', '0', 'u']);
const IT_CONSONANTS = new Set(['b', 'd', 'dz', 'dZ', 'f', 'g', 'gn', 'j', 'k', 'l', 'm', 'n', 'p', 'r', 'rr', 's', 'S', 't', 'ts', 'tS', 'v', 'w', 'y', 'z', 'M', 'N']);
/** Unified (src/synth/phonemizers/it.js output) -> Italian CVVC symbols. */
const UNIFIED_TO_IT = {
  a: 'a', aa: 'a', ah: 'a', ae: 'a', ax: 'a', e: 'e', ey: 'e', eh: '3', i: 'i', ih: 'i', iy: 'i', o: 'o', ow: 'o', ao: '0',
  u: 'u', uw: 'u', uh: 'u', ux: 'u',
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', f: 'f', v: 'v', s: 's', z: 'z', m: 'm', n: 'n', l: 'l', dx: 'r', r: 'r',
  rr: 'rr', R: 'rr', ny: 'gn', ch: 'tS', jh: 'dZ', sh: 'S', zh: 'S', ts: 'ts', dz: 'dz', w: 'w', y: 'y', ng: 'N', N: 'N',
  th: 't', dh: 'd', x: 'k', h: null, hh: null, q: null,
};

/** Unified phonemes -> a bank's symbols (typed bank symbols are kept as they are). */
function mapSymbols(list, { raw = false, table, vowels, consonants }) {
  const out = [];
  for (const p of list) {
    if (raw && (vowels.has(p) || consonants.has(p))) {
      out.push(p);
      continue;
    }
    const m = Object.prototype.hasOwnProperty.call(table, p) ? table[p] : Object.prototype.hasOwnProperty.call(table, p.toLowerCase()) ? table[p.toLowerCase()] : (vowels.has(p) || consonants.has(p) ? p : null);
    if (m == null) continue;
    if (Array.isArray(m)) out.push(...m);
    else out.push(m);
  }
  return out;
}

/** Italian specifics: gli (l l y / l y before a vowel after a vowel) -> j, n before f / v -> M (when recorded). */
function italianSymbols(syms, resolver) {
  const out = [];
  const isV = (s) => IT_VOWELS.has(s);
  for (let i = 0; i < syms.length; i++) {
    const s = syms[i];
    if (s === 'l' && syms[i + 1] === 'l' && syms[i + 2] === 'y' && isV(syms[i + 3] || '')) {
      out.push('j', 'j');
      i += 2;
      continue;
    }
    // a lyric typed as its syllable ('glio', 'gli'): the G2P reads l y i (+ vowel); the i of gli+vowel is silent
    if (i === 0 && s === 'l' && syms[1] === 'y' && syms[2] === 'i') {
      out.push('j');
      i += isV(syms[3] || '') ? 2 : 1;
      continue;
    }
    if (s === 'n' && (syms[i + 1] === 'f' || syms[i + 1] === 'v') && bankHas(resolver, 'M')) {
      out.push('M');
      continue;
    }
    out.push(s);
  }
  return out;
}

const SKIP_UNIFIED = new Set(['sil', 'br', 'cl', 'pau', 'sp', '']);
const isUnifiedVowel = (p) => Object.prototype.hasOwnProperty.call(M2_NASAL, p) || ['u', 'uw', 'uh', 'ux', 'er', 'ay', 'aw', 'ey', 'oy', 'iy', 'ow'].includes(p);

/**
 * The bank's "core" aliases (cached per resolver): every usable alias without its subbank / prefix.map affixes
 * ('- か_A3' -> '- か'), plus each of their space-separated tokens ('ah k' -> 'ah', 'k'). Membership tests on
 * this set replace substring tests, which matched symbols inside unrelated aliases ('oi' inside 'foi').
 */
const coreCache = new WeakMap();
function coreAliases(resolver) {
  let s = coreCache.get(resolver);
  if (s) return s;
  s = new Set();
  const affixes = [...(resolver.subbanks || [])];
  if (resolver.prefixMap instanceof Map) for (const pm of resolver.prefixMap.values()) if (pm) affixes.push(pm);
  const list = affixes.filter((x) => x.prefix || x.suffix).sort((a, b) => (b.prefix || '').length + (b.suffix || '').length - (a.prefix || '').length - (a.suffix || '').length);
  for (const a of resolver.byAlias.keys()) {
    if (!resolver.has(a)) continue;
    let c = String(a);
    for (const x of list) {
      const p = x.prefix || '';
      const q = x.suffix || '';
      if (c.length > p.length + q.length && c.startsWith(p) && c.endsWith(q)) {
        c = c.slice(p.length, c.length - q.length);
        break;
      }
    }
    c = c.trim();
    if (!c) continue;
    s.add(c);
    for (const t of c.split(/\s+/)) if (t) s.add(t);
  }
  coreCache.set(resolver, s);
  return s;
}

/** Whether the bank records `sym` as a (core) alias or as a token of one — gates optional symbol merges. */
function bankHas(resolver, sym) {
  return coreAliases(resolver).has(sym);
}

/**
 * Whether a merged vowel symbol ('oi', 'ui', '1ng', 'Ang' …) is recorded for the onset consonants `C` before it:
 * a CV of the merged vowel with the onset (or its last consonants): 'toi' / '-toi' / '- toi'; without an onset
 * the merged symbol itself ('oi', '-oi', '- oi'). Decided per syllable: 'foi' recorded does not make 'toi' exist.
 */
function mergeRecorded(resolver, C, m) {
  const core = coreAliases(resolver);
  const has = (x) => core.has(x) || core.has(`-${x}`) || core.has(`- ${x}`);
  if (!C.length) return has(m);
  for (let i = 0; i < C.length; i++) if (has(`${C.slice(i).join('')}${m}`)) return true;
  return false;
}

/** Whether vowel `v` occurs in the bank: as a token ('V D', 'V -') or as the end of an unspaced alias ('hV'). */
const vowelCache = new WeakMap();
function vowelKnown(resolver, v) {
  let m = vowelCache.get(resolver);
  if (!m) vowelCache.set(resolver, (m = new Map()));
  if (!m.has(v)) {
    const core = coreAliases(resolver);
    let hit = core.has(v);
    if (!hit) for (const a of core) if (a.length > v.length && a.endsWith(v) && !/\s/.test(a.slice(-v.length - 1, -v.length))) { hit = true; break; }
    m.set(v, hit);
  }
  return m.get(v);
}

/** Consonants right before index i of a symbol list (back to the previous vowel). */
function onsetBefore(list, i, vowels) {
  let k = i;
  while (k > 0 && !vowels.has(list[k - 1])) k--;
  return list.slice(k, i);
}

/**
 * Unified phonemes of a group: raw hint / note.phonemes (tokens) or the G2P (note language, explicit track
 * language, then `lang`). An unreadable lyric gives no phonemes, so the phonemizer looks the lyric up literally
 * (and reports a missing alias) instead of singing the G2P's neutral fallback vowel.
 */
function groupPhonemes(ctx, g, lang) {
  if (g.raw) return { list: g.raw.split(/\s+/).filter(Boolean), raw: true };
  const p = g.notes[0]?.phonemes;
  if (Array.isArray(p) && p.length) return { list: p.map(String), raw: true };
  if (typeof p === 'string' && p.trim()) return { list: p.trim().split(/\s+/), raw: true };
  return { list: g2pPhonemes(ctx, g, lang), raw: false };
}

/** Unified French phonemes -> bank symbols (m2RUg or Gyroflex table), nasal vowels merged, eu open/closed. */
function frenchSymbols(list, { raw = false, table, nasal, vowels, consonants, resolver, gyro }) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (raw && (vowels.has(p) || consonants.has(p))) { // typed bank symbols ("[b 0 Z u R]")
      out.push(p);
      continue;
    }
    if (nasal[p] && list[i + 1] === 'ng') { // French nasal vowel: vowel + ng (src/synth/phonemizers/fr.js)
      out.push(nasal[p]);
      i++;
      continue;
    }
    if (p === 'ue' && list[i + 1] && isUnifiedVowel(list[i + 1])) { // ɥ (nuit, huit)
      // Gyroflex 'ui' only where the bank records it with this onset ('nui', '-nui'); else w + ih
      if (gyro && (list[i + 1] === 'i' || list[i + 1] === 'ih') && mergeRecorded(resolver, onsetBefore(out, out.length, vowels), 'ui')) {
        out.push('ui');
        i++;
      } else out.push(gyro ? 'w' : 'H');
      continue;
    }
    if (p === 'oe') { // eu: closed syllable [œ], open [ø]
      const n1 = list[i + 1];
      const n2 = list[i + 2];
      const closed = n1 && !isUnifiedVowel(n1) && n1 !== 'ng' && (!n2 || !isUnifiedVowel(n2));
      out.push(gyro ? (closed ? 'oe' : 'ee') : closed ? '9' : '2');
      continue;
    }
    const m = Object.prototype.hasOwnProperty.call(table, p) ? table[p] : table[p.toLowerCase()];
    if (m == null) continue;
    if (Array.isArray(m)) out.push(...m);
    else out.push(m);
  }
  if (gyro) { // Gyroflex 'oi' = [wa] ("boi", "moi"), per syllable: only when that CV is recorded ('toi'), else 'twah'
    for (let i = 0; i + 1 < out.length; i++) {
      if (out[i] === 'w' && out[i + 1] === 'ah' && mergeRecorded(resolver, onsetBefore(out, i, vowels), 'oi')) out.splice(i, 2, 'oi');
    }
  }
  return out;
}

/**
 * Vowel + coda merges of a symbol set ('1ng', 'Ang', 'Ir' …), each only where the bank records the merged CV and
 * the consonant really is a coda (not the onset of a following vowel: 'hello' = h@ + loU, never h@l + oU).
 */
function mergeVowels(syms, merges, resolver, vowels) {
  const out = [];
  for (let i = 0; i < syms.length; i++) {
    const merge = merges.find(([[a, b]]) => syms[i] === a && syms[i + 1] === b);
    if (merge && !(i + 2 < syms.length && vowels.has(syms[i + 2])) && mergeRecorded(resolver, onsetBefore(out, out.length, vowels), merge[1])) {
      out.push(merge[1]);
      i++;
      continue;
    }
    out.push(syms[i]);
  }
  return out;
}

/** EN X-SAMPA (OpenUtau EnXSampaPhonemizer, Delta-style CVVC: '- h@', '@ l', 'loU', 'oU -', '{ D', 'Z{'). */
const XS_VOWELS = new Set([
  'a', 'e', 'i', 'o', 'u', 'A', 'E', 'I', 'O', 'U', '{', 'V', '3', '@', 'aI', 'eI', 'OI', 'aU', 'oU', 'Q', '6', 'e@', 'i@', 'U@',
  'Ar', 'Er', 'Ir', 'Or', 'Ur', 'aIr', 'aUr', '@r', '3r', '@n', '@l', '@m', 'e@n', 'eN', 'IN', '{N',
  // the rest of OpenUtau EnXSampaPhonemizer's vowel list (extended English: typed phonemes, bank dictionaries)
  'Ol', 'Ql', 'aUn', 'Qr', 'ir', 'ur', 'A@', 'Q@', 'E@', 'I@', 'O@', 'aI@', 'aU@', 'u@', '@N', '1', 'e@m', 'y', 'I\\', 'M',
  'U\\', 'Y', '@\\', '@`', '3`', 'A`', 'Q`', 'E`', 'I`', 'O`', 'U`', 'i`', 'u`', 'aI`', 'aU`', '}', '2', '3\\', '7', '8', '9',
  '&', '{~', 'I~', 'aU~', 'VI', 'VU', '@U', 'ai', 'ei', 'Oi', 'au', 'ou', 'Ou', '@u', 'i:', 'u:', 'O:', 'e@0', 'E~', 'e~',
  'ar', 'or', '{l', 'Al', 'al', 'El', 'Il', 'il', 'ol', 'ul', 'Ul', 'mm', 'nn', 'll', 'NN',
]);
const XS_CONSONANTS = new Set(['b', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'N', 'p', 'r', 's', 'S', 't', 'T', 'D', 'v', 'w', 'z', 'Z', 'tS', 'dZ', '4', '?', 'H', 't}', 'r\\', 'W', 't_}']);
/** ARPAbet -> X-SAMPA (unlisted ARPAbet consonants keep their name). */
const ARPA_TO_XSAMPA = {
  aa: 'A', ae: '{', ah: 'V', ao: 'O', aw: 'aU', ax: '@', ay: 'aI', eh: 'E', er: '3', ey: 'eI', ih: 'I', iy: 'i', ow: 'oU', oy: 'OI',
  uh: 'U', uw: 'u', ch: 'tS', jh: 'dZ', dh: 'D', th: 'T', sh: 'S', zh: 'Z', ng: 'N', hh: 'h', y: 'j', dx: '4', q: null,
};
/**
 * Closest X-SAMPA vowel when a bank did not record one ('V' banks without '@', 'oU' banks with 'O' only …); the
 * plain vowels last, for banks that record only a e i o u (a Japanese / romaji bank singing English).
 */
const XS_FALLBACK = {
  V: ['@', 'A', 'a'], '@': ['V', 'E', 'e', 'a'], oU: ['O', 'o'], '3': ['@r', '@', 'a'], aI: ['a', 'A'], aU: ['a', 'A'], eI: ['e', 'E'], OI: ['O', 'o'],
  i: ['I'], I: ['i'], u: ['U'], U: ['u'], '{': ['E', 'e', 'a'], A: ['a', 'O'], O: ['A', 'o'], E: ['e', '{'], '4': ['d', 't'],
  // r-coloured vowels a bank dictionary writes in lower case while the bank records them as 'Ir' / 'Ur' (Hoshino
  // Hanami Dancing Fae: 'year' = y ir, 'sure' = S ur)
  ir: ['Ir', 'i@', 'I@'], ur: ['Ur', 'u@', 'U@'], ar: ['Ar'], or: ['Or'],
};
/** ARPAbet vowel + coda pairs some X-SAMPA banks record as one vowel (r-coloured, syllabic, nasal). */
const XS_MERGES = [
  [['ih', 'r'], 'Ir'], [['iy', 'r'], 'Ir'], [['eh', 'r'], 'Er'], [['ae', 'r'], 'Er'], [['aa', 'r'], 'Ar'], [['ao', 'r'], 'Or'], [['ow', 'r'], 'Or'],
  [['uh', 'r'], 'Ur'], [['uw', 'r'], 'Ur'], [['ay', 'r'], 'aIr'], [['aw', 'r'], 'aUr'], [['ih', 'ng'], 'IN'], [['iy', 'ng'], 'IN'],
  [['eh', 'ng'], 'eN'], [['ae', 'ng'], '{N'], [['ax', 'n'], '@n'], [['ax', 'l'], '@l'], [['ax', 'm'], '@m'],
];
const ARPA_MERGE_TO = Object.fromEntries(XS_MERGES.map(([, m]) => [m, m]));
/** A merged X-SAMPA vowel split back into vowel + coda ('IN' -> 'I' 'N', '@l' -> '@' 'l'). */
const XS_SPLIT = {};
for (const [[v, c], m] of XS_MERGES) if (!XS_SPLIT[m]) XS_SPLIT[m] = [ARPA_TO_XSAMPA[v] || v, ARPA_TO_XSAMPA[c] || c];

function xsampaSymbols(ctx, g) {
  const raw = g.raw ? g.raw.split(/\s+/).filter(Boolean) : null;
  if (raw && raw.every((t) => XS_VOWELS.has(t) || XS_CONSONANTS.has(t))) return raw;
  const arpa = arpaSymbols(ctx, g);
  const r = ctx.resolver;
  // merges are decided on X-SAMPA onsets ('D', 'S' …): map the consonants first (ng stays ARPAbet for the merge
  // table), keep the ARPAbet vowels for the merge test, then map what is left
  const pre = arpa
    .map((s) => (ARPA_VOWELS.has(s) || s === 'ng' ? s : Object.prototype.hasOwnProperty.call(ARPA_TO_XSAMPA, s) ? ARPA_TO_XSAMPA[s] : s))
    .filter((s) => s != null);
  const merged = mergeVowels(pre, XS_MERGES, r, new Set([...ARPA_VOWELS, ...XS_VOWELS])).map((s) => (s === 'ng' ? 'N' : s));
  const out = [];
  // index of a vowel sung as another one -> the vowel it stands for (phonemizeSyllabic reports an alias fallback)
  const fallbackOf = new Map();
  const closest = (v) => {
    const fb = (XS_FALLBACK[v] || []).find((x) => vowelKnown(r, x));
    if (!fb) return v;
    fallbackOf.set(out.length, v);
    return fb;
  };
  for (const s of merged) {
    if (ARPA_MERGE_TO[s]) {
      // a merged vowel straight from a dictionary ('singing' = s IN IN) the bank does not record: vowel + coda
      if (r && !vowelKnown(r, s) && !bankHas(r, s) && XS_SPLIT[s]) out.push(...XS_SPLIT[s]);
      else out.push(s);
      continue;
    }
    if (!ARPA_VOWELS.has(s)) {
      // an X-SAMPA vowel from a dictionary or typed phonemes: the closest recorded one when the bank lacks it
      if (r && XS_VOWELS.has(s) && XS_FALLBACK[s] && !vowelKnown(r, s)) out.push(closest(s));
      else out.push(s);
      continue;
    }
    let v = ARPA_TO_XSAMPA[s];
    if (r && !vowelKnown(r, v)) v = closest(v);
    out.push(v);
  }
  if (fallbackOf.size) out.fallbackOf = fallbackOf;
  return out;
}

/** DE VCCV (Yura Gyrolith / OpenUtau GermanVCCVPhonemizer: '- be', 'bI', 'ach', 'adZ -', 'a6 C', '2 9'). */
const DE_VOWELS = new Set(['a', 'e', 'E', 'i', 'I', 'o', 'O', 'u', 'U', 'y', 'Y', '2', '9', '@', '6', 'aI', 'aU', 'OY', 'a6', 'e6', 'E6', 'i6', 'I6', 'o6', 'O6', 'u6', 'U6', 'y6', 'Y6', '26', '96', '@6']);
const DE_CONSONANTS = new Set(['b', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'N', 'ng', 'p', 'pf', 's', 'S', 't', 'ts', 'tS', 'dZ', 'v', 'w', 'x', 'C', 'ch', 'z', 'Z', 'zh', 'R', 'R;', 'r', '?', '.', "'"]);
/** Unified (src/synth/phonemizers/de.js output) -> German X-SAMPA; ch / ng / zh / R; spellings are matched to the bank. */
const UNIFIED_TO_DE = {
  a: 'a', aa: 'a', ah: 'a', ae: 'E', e: 'e', ey: 'e', eh: 'E', i: 'i', iy: 'i', ih: 'I', o: 'o', ow: 'o', ao: 'O', u: 'u', uw: 'u',
  uh: 'U', ux: 'y', ue: 'y', oe: '2', er: '6', ay: 'aI', aw: 'aU', oy: 'OY',
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'g', f: 'f', v: 'v', w: 'v', s: 's', z: 'z', sh: 'S', zh: 'Z', h: 'h', hh: 'h',
  hy: 'C', x: 'x', ch: 'tS', jh: 'dZ', ts: 'ts', m: 'm', n: 'n', ng: 'N', l: 'l', y: 'j', r: 'R', dx: 'R', rr: 'R', R: 'R',
  q: '?', th: 't', dh: 'd', F: 'f', pf: 'pf',
};
/** Bank spellings tried in order for a German symbol. */
const DE_SPELLINGS = { C: ['ch', 'C'], N: ['N', 'ng'], Z: ['Z', 'zh'], R: ['R;', 'R', 'r'], '?': ['?', '.'], x: ['x', 'ch'] };
const spellingCache = new WeakMap();
/** The spelling of German symbol m this bank uses (any alias containing it), cached per resolver. */
function deSpelling(r, m) {
  const list = DE_SPELLINGS[m];
  if (!list || !r) return m;
  let c = spellingCache.get(r);
  if (!c) spellingCache.set(r, (c = new Map()));
  if (!c.has(m)) {
    const core = [...coreAliases(r)];
    c.set(m, list.find((x) => core.some((a) => a.includes(x))) || m);
  }
  return c.get(m);
}

function germanSymbols(ctx, g) {
  const { list, raw } = groupPhonemes(ctx, g, 'de');
  const r = ctx.resolver;
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (raw && (DE_VOWELS.has(p) || DE_CONSONANTS.has(p))) {
      out.push(p);
      continue;
    }
    if (p === 'p' && list[i + 1] === 'f' && (bankHas(r, 'pf') || vowelKnown(r, 'pf'))) { // pf (Apfel)
      out.push('pf');
      i++;
      continue;
    }
    // the vocalised r off-glide after a vowel (de.js 'ax' after a vowel) is '6', a schwa elsewhere '@'
    let m = p === 'ax' ? (i > 0 && isUnifiedVowel(list[i - 1]) ? '6' : '@') : Object.prototype.hasOwnProperty.call(UNIFIED_TO_DE, p) ? UNIFIED_TO_DE[p] : null;
    if (m == null) continue;
    m = deSpelling(r, m);
    // diphthongs are sung as two vowels ('a' + 'aI' / 'a I') unless the bank records the diphthong CVs
    if (m === 'aI' || m === 'aU' || m === 'OY') {
      const C = onsetBefore(out, out.length, DE_VOWELS);
      if (!mergeRecorded(r, C, m)) {
        out.push(m === 'OY' ? 'O' : 'a', m === 'aI' ? 'I' : m === 'aU' ? 'U' : 'Y');
        continue;
      }
    }
    out.push(m);
  }
  return out;
}

const SYLLABIC = {
  'en-vccv': {
    lang: 'en',
    vowels: CZ_VOWELS,
    consonants: CZ_CONSONANTS,
    // 's' + 't' / 's' + 'p' may be written together ('sta'); 's' + 'h' = 'sh', 'n' + 'g' = 'ng' … never
    clusters: new Set(['sp', 'st']),
    // Cz banks record h before some vowels as 'hh' ('hhE', '-hhE', no 'hE')
    spellings: { h: ['hh'] },
    endV: (v) => [`${v}-`, `${v} -`],
    // Cz VCC links ('1ng k': vowel + first consonant into the second) before 'V C'
    vcc: true,
    symbols(ctx, g) {
      const raw = g.raw ? g.raw.split(/\s+/).filter(Boolean) : null;
      if (raw && raw.every((t) => CZ_VOWELS.has(t) || CZ_CONSONANTS.has(t))) return raw;
      const arpa = arpaSymbols(ctx, g);
      const r = ctx.resolver;
      // consonants in Cz spelling (the onsets of the merge tests); ARPAbet vowels stay for the merge table
      const pre = arpa.map((s) => (ARPA_VOWELS.has(s) ? s : Object.prototype.hasOwnProperty.call(ARPA_TO_CZ, s) ? ARPA_TO_CZ[s] : s)).filter(Boolean);
      // '1ng' / 'Ang' / '8n' / '9l' only where the bank records the CV with that onset ('s1ng'); otherwise the
      // vowel and the coda stay apart: 'sing' = '-s1' + '1ng-' (Cz banks record the '1' of -ing words: 's1', 'k1')
      const merged = mergeVowels(pre, CZ_MERGES, r, new Set([...ARPA_VOWELS, ...CZ_VOWELS]));
      const out = [];
      for (let i = 0; i < merged.length; i++) {
        const s = merged[i];
        if (!ARPA_VOWELS.has(s)) {
          out.push(s);
          continue;
        }
        if ((s === 'ih' || s === 'iy') && merged[i + 1] === 'ng' && r && vowelKnown(r, '1')) out.push('1');
        else {
          const m = ARPA_TO_CZ[s];
          if (m) out.push(m);
        }
      }
      return out;
    },
  },
  // EN X-SAMPA CVVC (OpenUtau EnXSampaPhonemizer): spaced VC / VV ('@ l', '{ D'), unspaced CV ('loU', 'Z{'),
  // '- CV' starts, 'V -' / 'C -' / 'V C-' endings, 'C C' clusters
  'en-xsampa': {
    lang: 'en',
    vowels: XS_VOWELS,
    consonants: XS_CONSONANTS,
    endV: (v) => [`${v} -`, `${v}-`, `${v} R`],
    symbols: (ctx, g) => xsampaSymbols(ctx, g),
  },
  // DE VCCV (Yura Gyrolith / OpenUtau GermanVCCVPhonemizer): '- be', unspaced CV / VC ('bI', 'ach'), 'adZ -'
  'de-vccv': {
    lang: 'de',
    vowels: DE_VOWELS,
    consonants: DE_CONSONANTS,
    // 't' + 's' / 'p' + 'f' sound like 'ts' / 'pf'; 't' + 'S' is not 'tS' ('ist schön' = 's t' + 'S2')
    clusters: new Set(['ts', 'pf']),
    endV: (v) => [`${v} -`, `${v}-`, `${v}  -`, `${v} R`],
    symbols: (ctx, g) => germanSymbols(ctx, g),
  },
  'fr-vccv': {
    lang: 'fr',
    vowels: M2_VOWELS,
    consonants: M2_CONSONANTS,
    // 'R' is a consonant in m2RUg ('u R' is a VC link), so the release is only 'V -'
    endV: (v) => [`${v} -`, `${v}-`],
    symbols(ctx, g) {
      const { list, raw } = groupPhonemes(ctx, g, 'fr');
      return frenchSymbols(list, { raw, table: UNIFIED_TO_M2, nasal: M2_NASAL, vowels: M2_VOWELS, consonants: M2_CONSONANTS, resolver: ctx.resolver, gyro: false });
    },
  },
  'fr-cvvc': {
    lang: 'fr',
    vowels: GY_VOWELS,
    consonants: GY_CONSONANTS,
    endV: (v) => [`${v}-`, `${v} -`, `${v} R`, `${v}R`, `${v}_hh`],
    // the merged vowels end in a plain one: 'soir' = 'soi' + 'ahr-', 'toi sans' links 'ah s'
    linkVowel: (v) => ({ oi: 'ah', ui: 'ih' })[v] || v,
    symbols(ctx, g) {
      const { list, raw } = groupPhonemes(ctx, g, 'fr');
      return frenchSymbols(list, { raw, table: UNIFIED_TO_GY, nasal: GY_NASAL, vowels: GY_VOWELS, consonants: GY_CONSONANTS, resolver: ctx.resolver, gyro: true });
    },
  },
  // Spanish CVVC / VCV (OpenUtau SpanishSyllableBasedPhonemizer; Hoshino Hanami -Mariposa- style: '- la',
  // 'la', 'a l', 'a la' (VCV, preferred), 'n t', 'a n-', 'a -')
  'es-syllable': {
    lang: 'es',
    vowels: ES_VOWELS,
    consonants: ES_CONSONANTS,
    // 'k' + 's' = 'ks', 't' + 's' = 'ts', 'd' + 'z' = 'dz'; 'n' + 'g' is not 'ng' ('ñan gue' = 'a n' + 'ge')
    clusters: new Set(['ks', 'ts', 'dz']),
    vcv: true,
    endV: (v) => [`${v} -`, `${v}-`, `${v} R`],
    symbols(ctx, g) {
      const { list, raw } = groupPhonemes(ctx, g, 'es');
      return mapSymbols(list, { raw, table: UNIFIED_TO_ES, vowels: ES_VOWELS, consonants: ES_CONSONANTS });
    },
  },
  // Italian CVVC (OpenUtau ItalianSyllableBasedPhonemizer; MakkuPizza list: '-ka', 'ka', 'a k', 'ak-', 'a R',
  // '3' / '0' open e / o, 'tS' 'dZ' 'S' 'gn' 'j' (gli), 'N' / 'M' nasal codas, '_la' cluster tails)
  'it-syllable': {
    lang: 'it',
    vowels: IT_VOWELS,
    consonants: IT_CONSONANTS,
    clusters: new Set(['ts', 'dz']),
    endV: (v) => [`${v} R`, `${v}R`, `${v} -`, `${v}-`],
    symbols(ctx, g) {
      const { list, raw } = groupPhonemes(ctx, g, 'it');
      return italianSymbols(mapSymbols(list, { raw, table: UNIFIED_TO_IT, vowels: IT_VOWELS, consonants: IT_CONSONANTS }), ctx.resolver);
    },
  },
};

// ---------------------------------------------------------------------------------------------------------
// Polish CVC, Turkish CVVC, Vietnamese CVVC / VCV, Filipino VCV / CVVC, Thai CVVC (OpenUtau's PL CVC, TR CVVC,
// VIE CVVC / VCV, FIL VCV / CVVC and Thai phonemizers). The G2P modules (src/synth/phonemizers/pl.js, tr.js,
// vi.js, tl.js, th.js) give unified phonemes; banks of these languages spell their aliases in the language's own
// letters ('sza', 'a sz', 'çi', 'ươ') or in ASCII / X-SAMPA-like romanizations ('sha', 'ch', 'uw', 'kh'). Every
// phoneme has a list of spellings, and the bank decides: the first one it records is used (cached per bank),
// so one table serves both conventions. Diphthongs and glide codas become one vowel ('ia', 'ươ', 'ai') only where
// the bank records them. The aliases themselves are the shared syllabic shapes: '- CV' / 'CV' / 'V C' / 'V CV'
// (VCV banks, preferred when recorded) / 'C C' clusters / 'V -' and 'VC -' endings.

/**
 * The bank's alias shapes for spelling tests (cached per resolver): `links` = the tokens of spaced links and
 * endings ('a sz' -> 'a', 'sz'; 'sz -' -> 'sz'), `syllables` = unspaced aliases and phrase-start syllables
 * without their head ('sza', '-sza' / '- sza' -> 'sza'). A CV such as 'si' is a syllable, not a consonant 'si'.
 */
const shapeCache = new WeakMap();
function aliasShapes(r) {
  if (!r) return { links: new Set(), syllables: new Set() };
  let s = shapeCache.get(r);
  if (s) return s;
  s = { links: new Set(), syllables: new Set() };
  for (const a of coreAliases(r)) {
    const toks = a.split(/\s+/).filter(Boolean);
    if (toks.length === 1) s.syllables.add(toks[0].replace(/^[-_]/, ''));
    else if (toks.length === 2 && toks[0] === '-') s.syllables.add(toks[1]);
    else for (const t of toks) if (t !== '-' && t !== 'R') s.links.add(t);
  }
  shapeCache.set(r, s);
  return s;
}

/** Whether the bank records consonant spelling `c`: as a link token ('a sz', 'sz -') or before a vowel ('sza', '- sza'). */
const consCache = new WeakMap();
function consonantKnown(r, c, vowelSpellings) {
  let m = consCache.get(r);
  if (!m) consCache.set(r, (m = new Map()));
  const key = `${c}\u0000${vowelSpellings.key || vowelSpellings.join('\u0001')}`;
  if (!m.has(key)) {
    const { links, syllables } = aliasShapes(r);
    let hit = links.has(c);
    if (!hit) {
      for (const a of syllables) {
        if (a.length > c.length && a.startsWith(c) && vowelSpellings.some((v) => a.startsWith(v, c.length))) {
          hit = true;
          break;
        }
      }
    }
    m.set(key, hit);
  }
  return m.get(key);
}

/** Whether the bank records syllable `cv` ('sia', '- sia', '-sia'). */
const syllableKnown = (r, cv) => !!r && aliasShapes(r).syllables.has(cv);

/** Whether a bank spells its aliases with the letters `re` matches (Turkish 'ş ğ ı', Vietnamese 'ơ ư đ' …). */
const orthoCache = new WeakMap();
function bankUses(r, re) {
  if (!r) return false;
  let m = orthoCache.get(r);
  if (!m) orthoCache.set(r, (m = new Map()));
  if (!m.has(re.source)) m.set(re.source, [...coreAliases(r)].some((a) => re.test(a)));
  return m.get(re.source);
}

/**
 * The spelling of a unified phoneme in this bank: the first of `cands` it records, else the first candidate (or
 * nothing when the list allows it with a trailing null: Filipino glottal stops are optional).
 */
const pickCache = new WeakMap();
function pickSpelling(r, cands, vowel, vowelSpellings) {
  if (!r) return cands[0];
  let m = pickCache.get(r);
  if (!m) pickCache.set(r, (m = new Map()));
  // (consonant tests depend on the language's vowel spellings: one cache entry per vowel list)
  const key = `${vowel ? 'v' : `c${vowelSpellings.key || vowelSpellings.join('\u0002')}`}\u0000${cands.join('\u0001')}`;
  if (!m.has(key)) {
    const hit = cands.find((x) => x != null && (vowel ? vowelKnown(r, x) : consonantKnown(r, x, vowelSpellings)));
    m.set(key, hit !== undefined ? hit : cands.includes(null) ? null : cands[0]);
  }
  return m.get(key);
}

/**
 * A syllabic spec for a language with spelling candidates:
 *   V: unified vowel -> spellings; C: unified consonant -> spellings (null = may be dropped);
 *   ortho: { re, V?, C? } spellings that replace V / C when the bank uses the language's own letters;
 *   merges: [[unified sequence], spellings] diphthongs sung as one vowel when recorded;
 *   glides: { y: [suffixes], w: [suffixes] } vowel + glide coda as one vowel ('a' + 'y' -> 'ai' / 'ay') when recorded;
 *   onset: unified consonant -> spellings used before a vowel when the bank records that syllable (Polish writes
 *     soft consonants 'si' / 'ci' / 'ni' before a vowel, 'ś' / 'ć' / 'ń' elsewhere: 'sia', 'si' = ś + i, 'aś');
 *   codas: [[unified sequence], spellings] word-final consonant spellings after a vowel when the bank records the
 *     link (Vietnamese 'anh' = a + y ng -> 'a nh', 'ếch' = ê + y k -> 'ê ch').
 */
function spelledSpec(lang, { V, C, ortho = null, merges = [], glides = null, onset = null, codas = [], vcv = true, endV = null, split = null }) {
  const all = (tables, pick) => tables.flatMap((t) => Object.values(t || {}).flat()).filter((x) => x != null).map(pick);
  const vowelSet = new Set([...all([V, ortho?.V], (x) => x), ...merges.flatMap(([, s]) => s)]);
  if (glides) for (const v of [...vowelSet]) for (const sfx of Object.values(glides).flat()) vowelSet.add(`${v}${sfx}`);
  const consSet = new Set(all([C, ortho?.C], (x) => x));
  const vowelSpellings = [...vowelSet].sort((a, b) => b.length - a.length);
  vowelSpellings.key = lang; // the spelling caches' key of this vowel list
  const isUV = (p) => Object.prototype.hasOwnProperty.call(V, p);
  return {
    lang,
    vowels: vowelSet,
    consonants: consSet,
    vcv,
    endV: endV || ((v) => [`${v} -`, `${v}-`, `${v} R`, `${v}R`]),
    symbols(ctx, g) {
      const { list: list0, raw } = groupPhonemes(ctx, g, lang);
      if (raw && list0.every((t) => vowelSet.has(t) || consSet.has(t))) return list0;
      const r = ctx.resolver;
      const own = !!(ortho && bankUses(r, ortho.re));
      const vT = own && ortho.V ? { ...V, ...ortho.V } : V;
      const cT = own && ortho.C ? { ...C, ...ortho.C } : C;
      // a diphthong the bank records under none of its spellings: its vowel and glide (the glide may still join
      // the vowel below: 'a' + 'w' -> 'au' where that CV is recorded)
      const list = split && r
        ? list0.flatMap((p) => (split[p] && !(vT[p] || []).some((x) => vowelKnown(r, x)) ? split[p] : [p]))
        : list0;
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        // diphthongs ('i e' -> 'iê' / 'ie') where the bank records them with this onset
        let merged = false;
        for (const [seq, spell] of merges) {
          if (seq.every((x, k) => list[i + k] === x)) {
            const C0 = onsetBefore(out, out.length, vowelSet);
            const m = spell.find((s) => mergeRecorded(r, C0, s));
            if (m) {
              out.push(m);
              i += seq.length - 1;
              merged = true;
              break;
            }
          }
        }
        if (merged) continue;
        // orthographic codas ('a' + y ng -> 'a nh') where the bank records the link
        if (codas.length && out.length && vowelSet.has(out[out.length - 1])) {
          let coda = null;
          for (const [seq, spell] of codas) {
            if (!seq.every((x, k) => list[i + k] === x) || isUV(list[i + seq.length] || '')) continue;
            const v = out[out.length - 1];
            const { links, syllables } = aliasShapes(r);
            const sp = spell.find((x) => links.has(x) || syllables.has(`${v}${x}`));
            if (sp) {
              coda = [sp, seq.length];
              break;
            }
          }
          if (coda) {
            out.push(coda[0]);
            i += coda[1] - 1;
            continue;
          }
        }
        if (isUV(p)) {
          out.push(pickSpelling(r, vT[p], true, vowelSpellings));
          continue;
        }
        const cands = Object.prototype.hasOwnProperty.call(cT, p) ? cT[p] : null;
        if (!cands) continue;
        if (onset?.[p] && isUV(list[i + 1] || '')) {
          const vs = pickSpelling(r, vT[list[i + 1]], true, vowelSpellings);
          let hit = null;
          for (const o of onset[p]) {
            // 'si' + 'i' is written 'si'
            const c = vs && o.length > 1 && vs[0] === o[o.length - 1] ? o.slice(0, -1) : o;
            if (syllableKnown(r, `${c}${vs}`)) {
              hit = c;
              break;
            }
          }
          if (hit) {
            out.push(hit);
            continue;
          }
        }
        // a glide coda ('tai' = t a y, 'sau' = s a w) joins the vowel when the bank records that vowel ('ai', 'au')
        if (glides && (p === 'y' || p === 'w') && i > 0 && out.length && vowelSet.has(out[out.length - 1]) && !isUV(list[i + 1] || '')) {
          const v = out[out.length - 1];
          const C0 = onsetBefore(out, out.length - 1, vowelSet);
          // the lyric's own last letter first ('sau' -> 'au', 'cao' -> 'ao': both are a + w)
          const last = String(g.text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().slice(-1);
          const sfx = [...(glides[p] || [])].sort((x, z) => (z === last) - (x === last));
          const m = sfx.map((x) => `${v}${x}`).find((x) => mergeRecorded(r, C0, x));
          if (m) {
            out[out.length - 1] = m;
            continue;
          }
        }
        const s = pickSpelling(r, cands, false, vowelSpellings);
        if (s != null) out.push(s);
      }
      return out;
    },
  };
}

// Polish (PL CVC): a e i o u y + ą ę as vowel + nasal; sz cz ż/rz ś ź ć dź dż ń ł in Polish letters or ASCII
SYLLABIC['pl-cvc'] = spelledSpec('pl', {
  V: { a: ['a'], eh: ['e'], e: ['e'], i: ['i'], ao: ['o'], o: ['o'], u: ['u'], ix: ['y', 'I', '1', 'i'] },
  C: {
    p: ['p'], b: ['b'], t: ['t'], d: ['d'], k: ['k'], g: ['g'], f: ['f'], v: ['v', 'w'], s: ['s'], z: ['z'], x: ['h', 'x', 'ch'],
    sh: ['sz', 'sh', 'S'], zh: ['ż', 'rz', 'zh', 'Z'], sy: ['ś', 'si', 'sj', "s'", 'sh'], zy: ['ź', 'zi', 'zj', "z'", 'zh'],
    ts: ['c', 'ts'], dz: ['dz'], ch: ['cz', 'ch', 'tS'], jh: ['dż', 'dzh', 'dZ', 'j'], cy: ['ć', 'ci', 'cj', "c'", 'ch'],
    jy: ['dź', 'dzi', 'dj', "dz'", 'j'], m: ['m'], n: ['n'], ny: ['ń', 'ni', 'nj', 'ny', 'J'], ng: ['ng', 'N', 'n'],
    l: ['l'], w: ['ł', 'w', 'u'], y: ['j', 'y'], rr: ['r', 'rr'], dx: ['r'], r: ['r'], q: [null],
  },
  onset: { sy: ['si'], zy: ['zi'], cy: ['ci'], jy: ['dzi'], ny: ['ni'] },
});
// Turkish (TR CVVC): a e ı i o ö u ü; ç ş c j ğ in Turkish letters or ASCII
SYLLABIC['tr-cvvc'] = spelledSpec('tr', {
  V: { a: ['a'], e: ['e'], eh: ['e'], ux: ['ı', 'I', '1', 'ix', 'i'], i: ['i'], o: ['o'], oe: ['ö', 'oe', '9', '2', 'o'], u: ['u'], ue: ['ü', 'ue', 'y', 'Y', 'u'] },
  C: {
    p: ['p'], b: ['b'], t: ['t'], d: ['d'], k: ['k'], g: ['g'], f: ['f'], v: ['v'], s: ['s'], z: ['z'], h: ['h'], m: ['m'], n: ['n'],
    ng: ['ng', 'N', 'n'], l: ['l'], dx: ['r'], r: ['r'], rr: ['r'], y: ['y', 'j'], sh: ['sh', 'S', 's'], ch: ['ch', 'tS', 'c'],
    jh: ['j', 'dZ', 'dj', 'c'], zh: ['zh', 'Z', 'j'], w: ['v', 'w'], q: [null],
  },
  ortho: { re: /[şğıç]/, C: { sh: ['ş', 'sh'], ch: ['ç', 'ch'], jh: ['c', 'j'], zh: ['j', 'zh'], y: ['y'] } },
});
// Vietnamese (VIE CVVC / VCV): one syllable per note; â ê ô ơ ư đ in Vietnamese letters or Telex-like ASCII
SYLLABIC['vi-cvvc'] = spelledSpec('vi', {
  V: { a: ['a'], ax: ['aa', 'A', '@', 'a'], eh: ['e', 'E'], e: ['ee', 'e'], i: ['i', 'y'], ao: ['o', 'O'], o: ['oo', 'o'], ex: ['ow', '7', '@', 'o'], u: ['u'], ux: ['uw', 'M', 'u'] },
  C: {
    b: ['b'], k: ['k', 'c'], ch: ['ch', 'c'], z: ['z', 'd', 'j', 'gi'], d: ['dd', 'd'], g: ['g'], h: ['h'], x: ['kh', 'x'], l: ['l'], m: ['m'],
    n: ['n'], ng: ['ng', 'N'], ny: ['nh', 'ny'], p: ['p'], f: ['ph', 'f'], zr: ['r', 'z'], sr: ['s', 'sh'], t: ['t'], t_h: ['th', 't'],
    tr: ['tr', 'ch'], v: ['v'], s: ['x', 's'], w: ['w', 'u', 'o'], y: ['y', 'i', 'j'],
  },
  ortho: {
    re: /[ăâêôơưđ]/,
    V: { ax: ['â', 'ă', 'a'], e: ['ê', 'e'], o: ['ô', 'o'], ex: ['ơ', 'o'], ux: ['ư', 'u'] },
    C: { d: ['đ', 'd'], z: ['d', 'gi'], s: ['x'], sr: ['s'], zr: ['r'], k: ['c', 'k'] },
  },
  merges: [
    [['i', 'e'], ['iê', 'ie', 'yê', 'ia']], [['i', 'ax'], ['ia', 'ya']], [['u', 'o'], ['uô', 'uo', 'ua']], [['u', 'ax'], ['ua']],
    [['ux', 'ex'], ['ươ', 'uwow', 'uoa', 'ua']], [['ux', 'ax'], ['ưa', 'uwa', 'ua']],
  ],
  glides: { y: ['i', 'y'], w: ['o', 'u'] },
  codas: [[['y', 'ng'], ['nh']], [['y', 'k'], ['ch']]],
});
// Filipino (FIL VCV / CVVC): a e i o u; the glottal stop is sung only when the bank records one ('?', "'")
SYLLABIC['tl-cvvc'] = spelledSpec('tl', {
  V: { a: ['a'], e: ['e'], eh: ['e'], i: ['i'], o: ['o'], ao: ['o'], u: ['u'] },
  C: {
    p: ['p'], b: ['b'], t: ['t'], d: ['d'], k: ['k'], g: ['g'], f: ['f', 'p'], v: ['v', 'b'], s: ['s'], z: ['z', 's'], h: ['h'], m: ['m'],
    n: ['n'], ng: ['ng', 'N'], ny: ['ny', 'ñ', 'n'], l: ['l'], dx: ['r'], r: ['r'], rr: ['r'], w: ['w'], y: ['y'], ch: ['ch', 'ts'],
    jh: ['j', 'dy', 'dj'], sh: ['sh', 's'], q: ['?', "'", null],
  },
  glides: { y: ['y', 'i'], w: ['w', 'o'] },
});
// Thai (TH CVVC / VCCV): aspirated kh / th / ph / ch, ue (ึ ื), ae (แ), or (อ), oe (เอ), ia / uea / ua diphthongs
SYLLABIC['th-cvvc'] = spelledSpec('th', {
  V: { a: ['a'], i: ['i'], ux: ['ue', 'v', 'ʉ', 'eu', 'u'], u: ['u'], e: ['e'], eh: ['ae', 'E', 'e'], o: ['o'], ao: ['or', 'aw', 'O', 'o'], ex: ['oe', 'er', '@', 'e'], ax: ['a'] },
  C: {
    k: ['k', 'g'], k_h: ['kh', 'k'], ng: ['ng', 'N'], cy: ['j', 'c', 'ch'], cy_h: ['ch', 'c'], s: ['s'], y: ['y', 'j'], d: ['d'], t: ['t'],
    t_h: ['th', 't'], n: ['n'], b: ['b'], p: ['p'], p_h: ['ph', 'p'], f: ['f'], m: ['m'], dx: ['r', 'l'], r: ['r'], l: ['l'], w: ['w'], h: ['h'],
  },
  merges: [[['i', 'ax'], ['ia']], [['ux', 'ax'], ['uea', 'uee', 'ua']], [['u', 'ax'], ['ua']]],
  glides: { y: ['i', 'y'], w: ['o', 'w', 'u'] },
});

// Russian (OpenUtau RU CVC): Cyrillic aliases ('- ма', 'ма', 'а м', 'лю') or a Latin romanization ('ma', 'lyu');
// the iotated vowels я ю ё е after a consonant join it where the bank records that syllable ('лю' = l + y u)
SYLLABIC['ru-cvc'] = spelledSpec('ru', {
  V: { a: ['a'], o: ['o'], u: ['u'], ix: ['y', 'ih', 'i'], eh: ['e', 'eh'], e: ['e'], i: ['i'] },
  C: {
    b: ['b'], v: ['v'], g: ['g'], d: ['d'], zh: ['zh', 'Z', 'j'], z: ['z'], k: ['k'], l: ['l'], m: ['m'], n: ['n'], ny: ['ny', 'nj', 'n'],
    p: ['p'], rr: ['r', 'rr'], dx: ['r'], s: ['s'], t: ['t'], f: ['f'], x: ['h', 'kh', 'x'], hy: ['hj', 'h', 'x'], ts: ['ts', 'c'],
    ch: ['ch', 'tsh', 'tS'], sy: ['sch', 'shch', 'sh', 'S'], sh: ['sh', 'S'], y: ['j'], q: [null],
  },
  ortho: {
    re: /[а-яё]/i,
    V: { a: ['а'], o: ['о'], u: ['у'], ix: ['ы'], eh: ['э', 'е'], e: ['е', 'э'], i: ['и'] },
    C: {
      b: ['б'], v: ['в'], g: ['г'], d: ['д'], zh: ['ж'], z: ['з'], k: ['к'], l: ['л'], m: ['м'], n: ['н'], ny: ['нь', 'н'], p: ['п'],
      rr: ['р'], dx: ['р'], s: ['с'], t: ['т'], f: ['ф'], x: ['х'], hy: ['хь', 'х'], ts: ['ц'], ch: ['ч'], sy: ['щ'], sh: ['ш'], y: ['й'],
    },
  },
  merges: [[['y', 'a'], ['я', 'ya', 'ja']], [['y', 'u'], ['ю', 'yu', 'ju']], [['y', 'o'], ['ё', 'yo', 'jo']], [['y', 'e'], ['е', 'ye', 'je']]],
});
// Brazilian Portuguese (OpenUtau PT-BR CVC): a e é i o ó u, nasal vowels (ã õ … or 'an' / 'a~'), lh nh, tch dj,
// the r sounds (tap 'r', guttural 'rr' / 'h'); falling diphthongs as one vowel where recorded, else vowel + glide
SYLLABIC['pt-cvc'] = spelledSpec('pt', {
  V: {
    a: ['a'], ax: ['a', 'ah'], e: ['e', 'ê'], eh: ['E', 'eh', 'é', 'e'], i: ['i'], o: ['o', 'ô'], ao: ['O', 'oh', 'ó', 'o'], u: ['u'],
    ay: ['ai', 'ay'], aw: ['au', 'aw'], ey: ['ei', 'ey'], ow: ['ou', 'ow'], oy: ['oi', 'oy'],
  },
  C: {
    p: ['p'], b: ['b'], t: ['t'], d: ['d'], k: ['k', 'c'], g: ['g'], f: ['f'], v: ['v'], s: ['s'], z: ['z'], sh: ['sh', 'x', 'S', 'ch'],
    zh: ['j', 'zh', 'Z'], ch: ['tch', 'ch', 'tS'], jh: ['dj', 'dZ', 'j'], m: ['m'], n: ['n'], ny: ['nh', 'ny', 'J'], l: ['l'],
    dx: ['r', 'dx', '4'], h: ['rr', 'h', 'R', 'x', 'r'], hh: ['rr', 'h', 'R', 'r'], x: ['rr', 'h', 'R', 'r'], rr: ['rr', 'R', 'h', 'r'],
    r: ['r'], w: ['w', 'u'], y: ['y', 'i', 'j'], ng: ['ng', 'm', 'n'], q: [null],
  },
  merges: [
    [['a', 'ng'], ['ã', 'an', 'a~', 'am']], [['e', 'ng'], ['ẽ', 'en', 'e~', 'em']], [['i', 'ng'], ['ĩ', 'in', 'i~', 'im']],
    [['o', 'ng'], ['õ', 'on', 'o~', 'om']], [['u', 'ng'], ['ũ', 'un', 'u~', 'um']], [['aw', 'ng'], ['ão', 'aum', 'an']],
    [['ey', 'ng'], ['ẽi', 'em', 'en']], [['ay', 'ng'], ['ãe', 'ãi', 'an']],
  ],
  split: { ay: ['a', 'y'], aw: ['a', 'w'], ey: ['e', 'y'], ow: ['o', 'w'], oy: ['o', 'y'] },
  glides: { y: ['i', 'y'], w: ['u', 'w'] },
});

/** Vowel anchor times of a group: one vowel per note start, extra vowels spread over the last note. */
function vowelAnchors(g, m) {
  const noteStarts = g.notes.map((n) => num(n.startMs, g.startMs));
  const k = noteStarts.length;
  const pos = [];
  for (let j = 0; j < m; j++) {
    if (m <= k || j < k - 1) pos.push(noteStarts[j]);
    else {
      const lastStart = noteStarts[k - 1];
      const rem = m - (k - 1);
      pos.push(lastStart + ((g.endMs - lastStart) * (j - (k - 1))) / rem);
    }
  }
  return { pos, noteStarts };
}

/**
 * Whether consonant symbols written together spell another consonant of the set: 's' + 'h' = 'sh', 'd' + 'h' =
 * 'dh', 'n' + 'g' = 'ng', 't' + 'S' = 'tS' (any run of two or more neighbours). Such a run is only looked up
 * spaced ('s h'), never unspaced ('sh8' would sing 'sh' + '8' for "this house"). `clusters` lists the joins that
 * sound like their parts and stay allowed (Cz 'st' / 'sp', German 'ts' / 'pf', Spanish / Italian 'ts' / 'dz').
 */
export function gluedRun(parts, consonants, clusters = null) {
  if (!consonants || !parts || parts.length < 2) return false;
  for (let a = 0; a + 1 < parts.length; a++) {
    let s = parts[a];
    for (let b = a + 1; b < parts.length; b++) {
      s += parts[b];
      if (consonants.has(s) && !(clusters && clusters.has(s))) return true;
    }
  }
  return false;
}

/** Every spelling of a consonant run through the spec's alternative spellings (Cz 'h' -> 'h', 'hh'), primary first. */
function spellingVariants(parts, spellings) {
  if (!spellings) return [parts];
  let out = [[]];
  for (const p of parts) {
    const alts = [p, ...(spellings[p] || [])];
    out = out.flatMap((pre) => alts.map((a) => [...pre, a]));
    if (out.length > 16) break;
  }
  return out.length > 16 ? [parts] : out;
}

/**
 * Aliases from a vowel (or the phrase start when pv is null) through consonants `cons` into vowel `v`.
 * Returns items in time order; the last one carries the vowel (anchor). Missing optional links are skipped;
 * a missing vowel alias yields a missing (silent, reported) anchor. `items.uncovered` lists the alias each
 * consonant no link and no CV sings would have needed ('a ng' …; reported by the caller as an alias fallback).
 * consonants / clusters: the spec's consonant symbols and allowed joins (gluedRun); spellings: alternative
 * spellings of a consonant ({ h: ['hh'] }: Cz banks record 'hhE' / '-hhE' instead of 'hE').
 */
function syllableItems(find, pv, cons, v, { vcv = false, vcc = false, pvAlt = null, consonants = null, clusters = null, spellings = null } = {}) {
  const items = [];
  const n = cons.length;
  const covered = new Array(n).fill(false);
  const cover = (a, b) => {
    for (let i = Math.max(0, a); i <= b && i < n; i++) covered[i] = true;
  };
  const link = (cands, kind) => {
    const r = find(cands);
    if (r) items.push({ res: r, kind, requested: cands[0] });
    return !!r;
  };
  const glued = (parts) => gluedRun(parts, consonants, clusters);
  const done = (list) => {
    list.uncovered = [];
    return list;
  };
  // the previous vowel's link spellings: its own, then its plain link vowel ('oi' -> 'ah') when it has one
  const pvs = pv == null ? [] : pvAlt && pvAlt !== pv ? [pv, pvAlt] : [pv];
  if (!n) {
    const cands = pv == null ? [`- ${v}`, `-${v}`, v] : [...pvs.flatMap((x) => [`${x} ${v}`, `${x}${v}`]), `_${v}`, v];
    items.push({ res: find(cands), kind: 'cv', anchor: true, requested: cands[0], vowelOnly: true });
    return done(items);
  }
  const C = cons;
  // 0. a recorded VCV ('a la', 'o bla') replaces VC + CV when the bank has it (Spanish CVVC+VCV banks)
  if (vcv && pv != null && !glued(C)) {
    const all = C.join('');
    const r = find(pvs.map((x) => `${x} ${all}${v}`));
    if (r) return done([{ res: r, kind: 'cv', anchor: true, requested: `${pv} ${all}${v}` }]);
  }
  // 1. a recorded start CCV ('- pRa', '-kra', '-bah')
  if (pv == null && !glued(C)) {
    const all = C.join('');
    const r = find([`- ${all}${v}`, `-${all}${v}`]);
    if (r) return done([{ res: r, kind: 'cv', anchor: true, requested: `- ${all}${v}` }]);
  }
  // 2. the longest consonant suffix that has a CV ('pRa' -> 'pRa' / '_Ra' / 'Ra'); a suffix whose consonants
  // would glue into another one ('s' + 'h') is skipped, so 'this house' sings 'i s' + 'h8', not 'sh8'
  let split = -1;
  let cv = null;
  for (let i = 0; i < n; i++) {
    const part = C.slice(i);
    if (glued(part)) continue;
    const cands = [];
    for (const P of spellingVariants(part, spellings)) {
      if (P !== part && glued(P)) continue;
      const S = P.join('');
      const c = i === 0 ? [`${S}${v}`, `_${S}${v}`] : [`_${S}${v}`, `${S}${v}`];
      if (i === 0 && pv == null) c.unshift(`- ${S}${v}`, `-${S}${v}`);
      cands.push(...c);
    }
    const r = find(cands);
    if (r) {
      split = i;
      cv = r;
      break;
    }
  }
  if (split < 0) {
    split = n;
    cv = find(pv == null ? [`- ${v}`, `-${v}`, `_${v}`, v] : [`_${v}`, v]);
  }
  if (cv) cover(split, n - 1);
  // 3. links into the first consonant: VC ('a p', 'ap') mid-phrase, or a start consonant ('- p', '-p', '- pR_')
  let j = 0; // C[0..j] are covered
  const startCv = pv == null && split === 0 && /^-/.test(String(cv?.candidate || ''));
  const first = spellingVariants([C[0]], spellings).map((p) => p[0]);
  if (!startCv) {
    if (pv != null) {
      // Cz VCC ('1ng k'): the vowel, its first coda consonant and the move into the next one in one alias
      let linked = false;
      if (vcc && n >= 2 && split >= 1) {
        linked = link(pvs.map((x) => `${x}${C[0]} ${C[1]}`), 'vc');
        if (linked) {
          j = 1;
          cover(0, 1);
        }
      }
      if (!linked && link(pvs.flatMap((x) => first.flatMap((c0) => [`${x} ${c0}`, `${x}${c0}`])), 'vc')) cover(0, 0);
    } else {
      let found = false;
      for (let m = Math.min(split, n - 1); m >= 1 && !found; m--) {
        if (glued(C.slice(0, m + 1))) continue;
        const cl = C.slice(0, m + 1).join('');
        // m2RUg 'pR_', Italian '-str' / '-bl'
        if (link([`- ${cl}_`, `-${cl}_`, `-${cl}`], 'cc')) {
          j = m;
          found = true;
          cover(0, m);
        }
      }
      if (!found && link(first.flatMap((c0) => [`- ${c0}`, `-${c0}`]), 'cc')) cover(0, 0);
    }
  } else cover(0, n - 1);
  // 4. consonant-to-consonant links up to the CV's consonant (cluster 'pR_' or pair 'p R' / 'pR')
  while (j < Math.min(split, n - 1)) {
    let advanced = false;
    for (let m = Math.min(split, n - 1); m >= j + 2 && !advanced; m--) {
      if (glued(C.slice(j, m + 1))) continue;
      if (link([`${C.slice(j, m + 1).join('')}_`], 'cc')) {
        cover(j, m);
        j = m;
        advanced = true;
      }
    }
    if (advanced) continue;
    // m2RUg prefers the cluster onset ('pR_' + '_Ra'); Cz / Gyroflex record pairs ('k r', 'kr'); a pair that
    // would glue into another consonant ('s' + 'h') only as the spaced 's h'
    const a = C[j];
    const b = C[j + 1];
    const pair = glued([a, b]) ? [`${a} ${b}`] : [`${a}${b}_`, `${a} ${b}`, `${a}${b}`];
    if (link(pair, 'cc')) cover(j, j + 1);
    j++;
  }
  items.push({ res: cv, kind: 'cv', anchor: true, requested: split < n ? `${C.slice(split).join('')}${v}` : v });
  // consonants nothing sings: the alias that would have carried each one
  items.uncovered = [];
  if (cv) {
    for (let i = 0; i < n; i++) {
      if (covered[i]) continue;
      items.uncovered.push(i === 0 ? (pv != null ? `${pv} ${C[0]}` : `- ${C[0]}`) : `${C[i - 1]} ${C[i]}`);
    }
  }
  return items;
}

/** Phrase-end aliases after vowel v with coda consonants: [VC] [CC…] + ending ('VC -' / 'C -' / 'V -'). */
function endingItems(find, spec, v, coda) {
  if (!coda.length) return { items: [], tail: spec.endV(v) };
  const items = [];
  const n = coda.length;
  if (n === 1) {
    const c = coda[0];
    const r = find([`${v}${c} -`, `${v}${c}-`, `${v} ${c} -`, `${v} ${c}-`]);
    if (r) return { items: [], tail: null, combined: { res: r, requested: `${v}${c} -` } };
    const vc = find([`${v} ${c}`, `${v}${c}`]);
    if (vc) items.push({ res: vc, kind: 'vc', requested: `${v} ${c}` });
    return { items, tail: [`${c} -`, `${c}-`] };
  }
  const vc = find([`${v} ${coda[0]}`, `${v}${coda[0]}`]);
  if (vc) items.push({ res: vc, kind: 'vc', requested: `${v} ${coda[0]}` });
  for (let i = 0; i + 1 < n; i++) {
    const a = coda[i];
    const b = coda[i + 1];
    // two coda consonants that glue into another one ('n' + 'g' = 'ng') are only looked up spaced
    const glue = gluedRun([a, b], spec.consonants, spec.clusters);
    if (i + 2 === n) {
      // the last pair may have a recorded release ('Rs -', 'ks-', X-SAMPA 'l z-')
      const end = find(glue ? [`${a} ${b}-`, `${a} ${b} -`] : [`${a}${b} -`, `${a}${b}-`, `${a} ${b}-`, `${a} ${b} -`]);
      if (end) return { items, tail: null, combined: { res: end, requested: `${a}${b} -` } };
    }
    const r = find(glue ? [`${a} ${b}`] : [`${a} ${b}`, `${a}${b}`, `${a}${b}_`]);
    if (r) items.push({ res: r, kind: 'cc', requested: `${a} ${b}` });
  }
  const last = coda[n - 1];
  return { items, tail: [`${last} -`, `${last}-`] };
}

function phonemizeSyllabic(ctx, spec) {
  const out = [];
  const isV = (s) => spec.vowels.has(s);
  let carry = null; // { vowel, coda, anchorMs, group } from the previous connected group
  let lastPos = -Infinity;
  let lastEnd = -Infinity;
  for (const g of ctx.groups) {
    if (g.kind === 'breath') {
      out.push(breathPh(ctx, g));
      carry = null;
      continue;
    }
    if (g.kind !== 'sing') {
      carry = null;
      continue;
    }
    const tone = lookupTone(ctx, g);
    const find = (cands) => findSymbol(ctx.resolver, uniq(cands), tone, g.clr);
    const syms = spec.symbols(ctx, g);
    const vIdx = syms.map((s, i) => (isV(s) ? i : -1)).filter((i) => i >= 0);
    if (!syms.length || !vIdx.length) {
      // not phonemizable (or consonant-only, e.g. 'ss', 'mm'): the lyric is the alias
      const lit = syms.join('');
      const heads = (x) => (g.prev ? [x] : [`- ${x}`, `-${x}`, x]);
      const cands = uniq([g.raw, manualAlias(g), ...heads(g.text), ...(lit ? heads(lit) : [])]);
      const res = resolveWithFallback(ctx, g, cands);
      out.push(makePh(g, res, 'cv', g.startMs, { requested: cands[0], anchor: true }));
      carry = null;
      lastPos = Math.max(lastPos, g.startMs);
      lastEnd = g.endMs;
      continue;
    }
    const m = vIdx.length;
    const { pos: vPos, noteStarts } = vowelAnchors(g, m);
    const stretch = velStretch(g.vel);
    const connected = !!(g.prev && carry && carry.group === g.prev);
    const placed = []; // { res, kind, pos, requested, anchor }
    for (let j = 0; j < m; j++) {
      const vi = vIdx[j];
      const v = syms[vi];
      const from = j === 0 ? 0 : vIdx[j - 1] + 1;
      let cons = syms.slice(from, vi);
      let pv = j > 0 ? syms[vIdx[j - 1]] : null;
      let anchorPrev;
      if (j === 0) {
        if (connected) {
          cons = [...carry.coda, ...cons];
          pv = carry.vowel;
          anchorPrev = Math.max(carry.anchorMs, lastPos);
        } else anchorPrev = Math.max(lastPos, lastEnd, vPos[0] - 400);
      } else anchorPrev = vPos[j - 1];
      const items = syllableItems(find, pv, cons, v, {
        vcv: !!spec.vcv, vcc: !!spec.vcc, pvAlt: pv != null && spec.linkVowel ? spec.linkVowel(pv) : null,
        consonants: spec.consonants, clusters: spec.clusters || null, spellings: spec.spellings || null,
      });
      const anchorItem = items[items.length - 1];
      if (anchorItem?.res) {
        // a vowel the bank does not record, sung as the closest one it has ('V' -> 'a'), or onset / coda consonants
        // no alias sings ('a ng' missing): the syllable is sung, but reported as an alias fallback
        const orig = syms.fallbackOf?.get(vi);
        if (orig) {
          anchorItem.res = { ...anchorItem.res, how: 'substitute' };
          const req = String(anchorItem.requested || '');
          anchorItem.requested = req.endsWith(v) ? `${req.slice(0, req.length - v.length)}${orig}` : `${req}${orig}`;
        } else if (items.uncovered?.length) {
          anchorItem.res = { ...anchorItem.res, how: 'substitute' };
          anchorItem.requested = items.uncovered[0];
        }
      }
      // place the links backwards from the vowel, each as long as the next alias' preutterance
      const lens = [];
      for (let i = 0; i + 1 < items.length; i++) {
        const nxt = items[i + 1].res?.entry;
        const base = nxt ? (nxt.overlap < 0 ? nxt.preutter - nxt.overlap : nxt.preutter) : 60;
        lens.push(Math.max(20, Math.min(300, base)) * stretch);
      }
      const total = lens.reduce((a, b) => a + b, 0);
      const avail = j === 0 && !connected ? vPos[j] - anchorPrev : 0.5 * (vPos[j] - anchorPrev);
      const scale = total > avail && total > 0 ? Math.max(0, avail) / total : 1;
      let t = vPos[j];
      const at = new Array(items.length);
      at[items.length - 1] = t;
      for (let i = items.length - 2; i >= 0; i--) {
        t -= lens[i] * scale;
        at[i] = t;
      }
      items.forEach((it, i) => placed.push({ ...it, pos: at[i], anchor: !!it.anchor && noteStarts.includes(at[i]) }));
    }
    // coda after the last vowel
    const lv = vIdx[m - 1];
    const coda = syms.slice(lv + 1);
    const lastV = syms[lv];
    let tail = null;
    if (g.next && g.next.kind === 'sing' && g.next.startMs - g.endMs <= ADJACENT_MS) {
      carry = { vowel: lastV, coda, anchorMs: vPos[m - 1], group: g };
    } else {
      carry = null;
      let end = endingItems(find, spec, lastV, coda);
      // a merged vowel ('oi' = w + ah) ends in its plain vowel: 'soir' -> 'soi' + 'ahr-', 'toi' -> 'toi' + 'ah-'
      const linkV = spec.linkVowel ? spec.linkVowel(lastV) : lastV;
      if (linkV !== lastV) {
        if (!coda.length) end = { ...end, tail: uniq([...(end.tail || []), ...spec.endV(linkV)]) };
        else if (!end.combined && !end.items.length) end = endingItems(find, spec, linkV, coda);
      }
      if (coda.length && !end.combined && !end.items.length && !(end.tail && find(end.tail))) {
        // no alias sings this word-final consonant ('VC -', 'V C' and 'C -' all missing): report it (painted red)
        // instead of silently dropping it
        placed.push({ res: null, kind: 'vc', pos: Math.max(vPos[m - 1] + 1, g.endMs - 30), requested: `${linkV}${coda[0]} -` });
      }
      const codaItems = end.items.slice();
      if (end.combined) codaItems.push({ ...end.combined, kind: 'vc', combined: true });
      if (codaItems.length) {
        const room = (g.endMs - vPos[m - 1]) * 0.4;
        const each = Math.min(80 * stretch, room / codaItems.length);
        codaItems.forEach((it, c) => placed.push({ ...it, pos: g.endMs - (codaItems.length - c) * each }));
      }
      if (end.combined) {
        // 'VC -' carries its own release: let it ring past the note end like a tail
        const last = placed[placed.length - 1];
        const next = ctx.groups[g.index + 1];
        const gap = next ? next.startMs - g.endMs : Infinity;
        const room = next && next.kind === 'rest' ? next.endMs - g.endMs : gap === Infinity ? 260 : gap * 0.7;
        last.role = 'tail';
        last.endMs = g.endMs + Math.max(0, Math.min(naturalTailMs(last.res?.entry) || 150, room, 400));
      } else if (end.tail) {
        tail = tailWith(ctx, g, end.tail, { force: coda.length > 0 });
      }
    }
    for (const p of placed) {
      const role = p.role || (p.kind === 'cv' ? 'vowel' : 'consonant');
      const extra = { requested: p.requested, anchor: !!p.anchor, link: p.kind, ...(p.vowelOnly ? { vowelOnly: true } : {}) };
      if (role === 'tail') {
        extra.endMs = p.endMs;
        if (!(extra.endMs > p.pos)) extra.endMs = p.pos + 30;
      }
      out.push(makePh(g, p.res, role, p.pos, extra));
    }
    if (tail) out.push(tail);
    lastPos = Math.max(lastPos, ...placed.map((p) => p.pos));
    lastEnd = g.endMs;
  }
  return out;
}

// =========================================================================================================
// Presamp-style CVVC over syllables: Korean (Hangul) and Chinese (pinyin / hanzi)
//
// A lyric becomes syllables { cv, coda } in the bank's spelling. The bank's presamp.ini (otoSet.presamp) gives
// every syllable's vowel (the VC source) and consonant (the VC target) and the phrase ending ('%v% R');
// built-in rules cover banks without one. Aliases: phrase start '- cv', then 'cv' — or 'pv cv' when the bank
// records it (VCV, vowel + vowel, Korean final + vowel 'NG a') — with a VC 'pv c' before a consonant-initial
// syllable; a Korean final F is sung as 'v F' late in its syllable and is the vowel of the next VC ('NG g').

let languageHelpers = {};
/** Helpers from other modules (toPinyin of src/synth/phonemizers/zh.js), installed by the UTAU frontend. */
export function setLanguageHelpers(h) {
  languageHelpers = { ...languageHelpers, ...(h || {}) };
}
export const languageHelper = (name) => (typeof languageHelpers[name] === 'function' ? languageHelpers[name] : null);

function presampTables(ctx) {
  const P = ctx.resolver?.otoSet?.presamp || null;
  const vowels = P?.vowels instanceof Map ? P.vowels : new Map();
  const consonants = P?.consonants instanceof Map ? P.consonants : new Map();
  const vowelKeys = [...vowels.keys()].sort((a, b) => b.length - a.length);
  const replace = P?.replace instanceof Map ? P.replace : new Map();
  const consonantNames = P?.consonantNames instanceof Set ? P.consonantNames : new Set(consonants.values());
  return {
    has: !!P,
    consonantNames,
    vowelOf(s) {
      if (vowels.has(s)) return vowels.get(s);
      for (const k of vowelKeys) if (k && s.endsWith(k)) return vowels.get(k);
      return null;
    },
    /** The vowel the table lists for exactly this syllable (no suffix guess), else null. */
    vowelExact: (s) => (vowels.has(s) ? vowels.get(s) : null),
    consonantOf: (s) => (consonants.has(s) ? consonants.get(s) : null),
    endTypes: P?.endTypes?.length ? P.endTypes : null,
    fix: (s) => (replace.has(s) && !/%/.test(replace.get(s)) ? replace.get(s) : s),
  };
}

/**
 * opts: syllables(ctx, groups) -> Map(groupIndex -> syllables); endTypes (phrase endings without a presamp table);
 * spaced: VC / final aliases only in their spaced form ('a n'; Chinese banks, whose unspaced 'an' is a syllable);
 * variants: alias spelling variants the resolver tries per CV candidate (default: kana / romaji variants).
 * Syllable fields: { cv, coda, alts (spellings), late (long / alternate recordings such as Chinese 'ba+', tried
 * after every plain spelling), vowel, vowelAlts / cons / consAlts (other vowel / consonant names a bank without a
 * presamp table may use for its VC and ending aliases), codaAlts, altVowels }.
 */
function phonemizeSyllableCVVC(ctx, { syllables, endTypes: defaultEnds, spaced = false, variants = undefined }) {
  const T = presampTables(ctx);
  const out = [];
  const sing = ctx.groups.filter((g) => g.kind === 'sing');
  const sylMap = syllables(ctx, sing);
  const info = (s) => {
    const cv = T.fix(s.cv);
    // the presamp tables win (the syllable as written, then its other spellings: a table listing 'lue' for 'lve'); a
    // syllable they do not list keeps the converter's guess when the bank knows it
    const spellings = uniq([cv, ...(s.alts || []).map((a) => T.fix(a))]);
    const listed = spellings.map((x) => T.consonantOf(x)).find((x) => x != null) ?? null;
    const listedV = spellings.map((x) => T.vowelExact(x)).find((x) => x != null) ?? T.vowelOf(cv);
    const c = listed ?? (s.cons && (!T.has || T.consonantNames.has(s.cons)) ? s.cons : null);
    return {
      ...s, cv, v: listedV ?? s.vowel ?? null, c,
      vAlts: listedV == null ? s.vowelAlts || [] : [],
      cAlts: listed == null && !T.has ? s.consAlts || [] : [],
    };
  };
  // the names a syllable's end is looked up by: its final ('NG'), else its vowel (and the vowel's other names)
  const endNames = (x) => (x.coda ? uniq([x.coda, ...(x.codaAlts || [])]) : uniq([x.v, ...(x.vAlts || [])]));
  const ends = T.endTypes || defaultEnds;
  const resolveOpts = variants ? { variants } : {};
  let prev = null; // last syllable of the previous group: { syl, g, startPos, codaPos }
  for (const g of ctx.groups) {
    if (g.kind === 'breath') {
      out.push(breathPh(ctx, g));
      prev = null;
      continue;
    }
    if (g.kind !== 'sing') {
      prev = null;
      continue;
    }
    if (!(g.prev && prev && prev.g === g.prev)) prev = null;
    const tone = lookupTone(ctx, g);
    const find = (cands) => findSymbol(ctx.resolver, uniq(cands), tone, g.clr);
    const list = (sylMap.get(g.index) || []).map(info);
    if (!list.length) {
      // not convertible: the lyric is the alias (as typed)
      const cands = uniq([g.raw, manualAlias(g), ...(g.prev ? [g.text] : [`- ${g.text}`, `-${g.text}`, g.text])]);
      out.push(makePh(g, resolveWithFallback(ctx, g, cands), 'cv', g.startMs, { requested: cands[0], anchor: true }));
      prev = null;
      continue;
    }
    const { pos } = vowelAnchors(g, list.length);
    let codaPos = null; // of the previous syllable in this group
    for (let j = 0; j < list.length; j++) {
      const s = list[j];
      const p = j > 0 ? list[j - 1] : prev?.syl || null;
      // what the previous syllable ends in: its final ('NG', or a lowercase spelling 'ng') or its vowel
      const pvs = p ? endNames(p) : [];
      const pv = pvs[0] || null;
      const cands = [];
      if (j === 0) {
        if (g.raw) cands.push(g.raw);
        const manual = manualAlias(g);
        if (manual) cands.push(manual);
        // a CV bank with native-script aliases ('가', '我') sings the lyric as written
        if (list.length === 1 && /[^\x00-\x7f]/.test(g.text)) cands.push(...(p ? [g.text] : [`- ${g.text}`, g.text]));
      }
      const plain = uniq([s.cv, ...(s.alts || []).map((a) => T.fix(a))]);
      const spellings = uniq([...plain, ...(s.late || []).map((a) => T.fix(a))]);
      for (const cv of spellings) {
        if (!p) cands.push(`- ${cv}`, `-${cv}`, cv);
        else cands.push(...pvs.map((x) => `${x} ${cv}`), cv);
      }
      // after a vowel, a bank that records the syllable only as a phrase start ('- ba') still sings it
      if (p) for (const cv of spellings) cands.push(`- ${cv}`);
      // a rare syllable the bank did not record ('zhei', 'lia'): the closest one it did, reported as an alias fallback
      const subs = (s.subs || []).map((x) => ({ ...x, cv: T.fix(x.cv) }));
      const substitute = subs.length
        ? () => uniq(subs.flatMap(({ cv }) => (p ? [...pvs.map((x) => `${x} ${cv}`), cv, `${cv}+`, `- ${cv}`] : [`- ${cv}`, `-${cv}`, cv, `- ${cv}+`, `${cv}+`])))
        : null;
      const res = resolveWithFallback(ctx, g, uniq(cands), { ...resolveOpts, substitute });
      // (a substitute reports the candidate it stands for; `via` is the alias that sang)
      const usedAlias = String((res?.how === 'substitute' ? res.via : res?.candidate) || '');
      const fromPrev = !!(res && pvs.some((x) => usedAlias.startsWith(`${x} `)));
      if (res?.how === 'substitute') {
        // the substitute's vowel is the one the next transition and the ending start from
        const via = usedAlias.replace(/^(- |-|\S+ )/, '').replace(/\+$/, '');
        const sub = subs.find((x) => x.cv === via);
        if (sub) {
          s.v = T.vowelExact(sub.cv) ?? sub.vowel ?? s.v;
          s.vAlts = sub.vowelAlts || [];
        }
      }
      // sung through another spelling ('hae' -> 'he'): its vowel is the one the next transition starts from
      if (res && !T.has && s.altVowels) {
        const used = String(res.candidate || '').replace(/^(- |-|\S+ )/, '');
        if (used !== s.cv && s.altVowels[used]) s.v = s.altVowels[used];
      }
      out.push(makePh(g, res, 'cv', pos[j], { requested: s.cv, anchor: true }));
      // VC into this syllable, inside the previous one (CVVC)
      if (p && pv && s.c && !fromPrev) {
        const cs = uniq([s.c, ...(s.cAlts || [])]);
        const vc = find(pvs.flatMap((x) => cs.flatMap((c) => (spaced ? [`${x} ${c}`] : [`${x} ${c}`, `${x}${c}`]))));
        if (vc) {
          const e = res?.entry;
          const base = e ? (e.overlap < 0 ? e.preutter - e.overlap : e.preutter) : 120;
          const floor = j > 0 ? codaPos ?? pos[j - 1] : prev.codaPos ?? prev.startPos;
          const len = Math.max(10, Math.min((pos[j] - floor) / 2, base * velStretch(g.vel)));
          out.push(makePh(j > 0 ? g : prev.g, vc, 'vc', pos[j] - len));
        }
      }
      // a final consonant ('a NG'), late in the syllable
      codaPos = null;
      if (s.coda && s.v) {
        const end = j + 1 < list.length ? pos[j + 1] : g.endMs;
        const span = end - pos[j];
        const alts = s.codaAlts || [];
        // 'a NG' (Yojeong), 'ang' / 'ang_' / 'a ng' (CVC banks such as Mimosa KOREAN)
        const r = find(spaced
          ? [`${s.v} ${s.coda}`, ...alts.map((a) => `${s.v} ${a}`)]
          : [`${s.v} ${s.coda}`, `${s.v}${s.coda}`, ...alts.flatMap((a) => [`${s.v}${a}`, `${s.v}${a}_`, `${s.v} ${a}`])]);
        if (r && span > 40) {
          codaPos = pos[j] + Math.max(span * 0.55, span - 160);
          out.push(makePh(g, r, 'consonant', codaPos));
        } else s.coda = null; // not recorded: the next transition starts from the vowel
      }
      if (j === list.length - 1) prev = { syl: s, g, startPos: pos[j], codaPos };
    }
    const next = g.next;
    if (!(next && next.kind === 'sing' && next.startMs - g.endMs <= ADJACENT_MS)) {
      const lvs = endNames(list[list.length - 1]);
      if (lvs.length) {
        const t = tailWith(ctx, g, lvs.flatMap((lv) => ends.map((x) => x.replace(/%v%/g, lv))));
        if (t) out.push(t);
      }
      prev = null;
    }
  }
  return out;
}

// ---- Korean: Hangul -> bank romanization (Hoshino Yojeong / KoreanCVVC style), with the main sound changes

const KO_L = ['g', 'gg', 'n', 'd', 'dd', 'r', 'm', 'b', 'bb', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const KO_V = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'weo', 'we', 'wi', 'yu', 'eu', 'eui', 'i'];
/** Final (jongseong index 1..27) -> the final sung (7 representatives). */
const KO_T = [null, 'K', 'K', 'K', 'N', 'N', 'N', 'T', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'M', 'P', 'P', 'T', 'T', 'NG', 'T', 'T', 'K', 'T', 'P', 'T'];
/** Liaison before an ㅇ syllable: final -> [final kept (compound finals) | null, initial index that moves]. */
const KO_LIAISON = {
  1: [null, 0], 2: [null, 1], 3: ['K', 10], 4: [null, 2], 5: ['N', 12], 6: [null, 2], 7: [null, 3], 8: [null, 5], 9: ['L', 0],
  10: ['L', 6], 11: ['L', 7], 12: ['L', 10], 13: ['L', 16], 14: ['L', 17], 15: [null, 5], 16: [null, 6], 17: [null, 7],
  18: ['P', 10], 19: [null, 9], 20: [null, 10], 22: [null, 12], 23: [null, 14], 24: [null, 15], 25: [null, 16], 26: [null, 17],
};
const KO_TENSE = { 0: 1, 3: 4, 7: 8, 9: 10, 12: 13 };
const KO_ASPIRATE = { 0: 15, 3: 16, 12: 14, 7: 17 };

/** Hangul syllable -> { L, V, T } jamo indices, or null. */
export function decomposeHangulSyllable(ch) {
  const code = String(ch).codePointAt(0) - 0xac00;
  if (!(code >= 0 && code < 11172)) return null;
  return { L: Math.floor(code / 588), V: Math.floor((code % 588) / 28), T: code % 28 };
}

/**
 * Korean lyrics of a phrase -> syllables per group ({ cv, coda, alts }): liaison (먹어 -> 머거), ㅎ dropping and
 * aspiration, nasalisation (합니다 -> 함니다), ㄹ assimilation, tensification after K / T / P finals,
 * palatalisation (같이 -> 가치). Romanized lyrics ('sa', 'rang') pass through as typed.
 */
export function koreanSyllables(ctx, groups) {
  const items = [];
  const byGroup = new Map();
  let prevGroup = null;
  for (const g of groups) {
    const list = [];
    const text = String(g.raw || g.text || '').trim();
    const chars = [...text].filter((c) => !/\s/.test(c));
    const hangul = chars.map(decomposeHangulSyllable);
    if (chars.length && hangul.every(Boolean)) {
      const linked = !!(g.prev && prevGroup === g.prev);
      if (!linked && items.length) items.push(null); // phrase boundary: no sound changes across it
      for (const h of hangul) {
        const it = { ...h, g, coda: undefined, lat: false };
        items.push(it);
        list.push(it);
      }
    } else if (text) {
      items.push(null);
      list.push({ g, cv: text, coda: null, literal: true });
    }
    byGroup.set(g.index, list);
    prevGroup = g;
  }
  for (let i = 0; i + 1 < items.length; i++) {
    const cur = items[i];
    const nxt = items[i + 1];
    if (!cur || !nxt || cur.literal || nxt.literal || !cur.T) continue;
    const t = cur.T;
    const f = KO_T[t];
    if (nxt.L === 11) {
      if (t === 27) cur.coda = null; // ㅎ drops before a vowel (좋아)
      else if (t !== 21 && KO_LIAISON[t]) {
        const [stay, mv] = KO_LIAISON[t];
        cur.coda = stay;
        nxt.L = nxt.V === 20 && (mv === 3 || mv === 16) ? (mv === 3 ? 12 : 14) : mv; // 굳이, 같이
        if (t === 6 || t === 15) nxt.L = t === 6 ? 2 : 5; // ㄶ, ㅀ: the ㄴ / ㄹ moves, ㅎ drops
      }
    } else if (nxt.L === 18 && (f === 'K' || f === 'T' || f === 'P')) {
      nxt.L = { K: 15, T: 16, P: 17 }[f]; // 축하 -> 추카
      cur.coda = t === 9 || t === 11 ? 'L' : null;
    } else if ((t === 27 || t === 6 || t === 15) && KO_ASPIRATE[nxt.L] != null) {
      nxt.L = KO_ASPIRATE[nxt.L]; // 좋다 -> 조타
      cur.coda = t === 27 ? null : t === 6 ? 'N' : 'L';
    } else if ((nxt.L === 2 || nxt.L === 6) && (f === 'K' || f === 'T' || f === 'P')) {
      cur.coda = { K: 'NG', T: 'N', P: 'M' }[f]; // 국물, 합니다
    } else if (nxt.L === 5) {
      if (f === 'N' || f === 'L') {
        cur.coda = 'L'; // 신라 -> 실라
        nxt.lat = true;
      } else {
        nxt.L = 2; // 정류 -> 정뉴, 국립 -> 궁닙
        if (f === 'K' || f === 'T' || f === 'P') cur.coda = { K: 'NG', T: 'N', P: 'M' }[f];
      }
    } else if (nxt.L === 2 && f === 'L') {
      nxt.lat = true; // 설날 -> 설랄
    } else if ((f === 'K' || f === 'T' || f === 'P') && KO_TENSE[nxt.L] != null) {
      nxt.L = KO_TENSE[nxt.L]; // 학교 -> 학꾜
    }
  }
  const out = new Map();
  for (const [gi, list] of byGroup) {
    out.set(gi, list.map((it) => {
      if (it.literal) return { cv: it.cv, coda: null };
      const ini = it.lat ? 'l' : KO_L[it.L];
      const med = KO_V[it.V];
      const cv = `${ini}${med}`;
      const coda = it.coda !== undefined ? it.coda : KO_T[it.T] || null;
      // banks without ae / oe / wae spell them e / we (presamp REPLACE does the same)
      const alts = uniq([cv.replace(/ae$/, 'e'), cv.replace(/(^|[^w])oe$/, '$1we').replace(/^oe$/, 'we'), cv.replace(/wae$/, 'we'), cv.replace(/eui$/, 'i')]).filter((a) => a !== cv);
      const vowelOf = (s) => s.slice(ini.length).replace(/^[yw](?=.)/, '') || s;
      return {
        cv, coda, codaAlts: coda ? [coda.toLowerCase()] : [], alts, altVowels: Object.fromEntries(alts.map((a) => [a, vowelOf(a)])),
        vowel: vowelOf(cv), cons: ini || (med[0] === 'y' || med[0] === 'w' ? med[0] : null),
      };
    }));
  }
  return out;
}

// ---- Chinese (Mandarin): hanzi / pinyin -> toneless pinyin syllables in the bank's spelling. One phonemizer for the
// usual Chinese UTAU lists: CV ('- ba', 'ba', 'ba+'), CV + VC (separate VC / VV sets: 'a b', 'a ai', 'a R'; Voicemith
// banks such as OSCAR and Xia Yu Yao) and CVVC (presamp.ini vowel / consonant classes: 'an n', 'ang -', 'en0 xy').
// The presamp tables name every syllable's vowel and consonant; without them the built-in classes come first, then
// the other names banks use for the same vowel ('ian' -> en0, yan, ian, an), so VC and ending aliases are found.

const PINYIN_RE = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?([aeiouvü][a-zü]*|ng|n|m|r)$/;
/** Built-in vowel class of a pinyin syllable (the usual Chinese CVVC presamp names) when a bank has no presamp. */
function zhVowelClass(py) {
  const m = PINYIN_RE.exec(py);
  if (!m) return null;
  const ini = m[1] || '';
  let fin = m[2].replace(/ü/g, 'v');
  if (/^[jqxy]$/.test(ini)) fin = fin.replace(/^u/, 'v');
  if (fin === 'i' && /^(z|c|s)$/.test(ini)) return 'i0';
  if (fin === 'i' && /^(zh|ch|sh|r)$/.test(ini)) return 'ir';
  const MAP = {
    a: 'a', ia: 'a', ua: 'a', ai: 'ai', uai: 'ai', an: 'an', uan: 'an', ang: 'ang', iang: 'ang', uang: 'ang', ao: 'ao', iao: 'ao',
    e: 'e', ei: 'ei', ui: 'ei', uei: 'ei', ie: 'e0', ve: 'e0', ue: 'e0', en: 'en', un: 'en', uen: 'en', ian: 'en0', van: 'en0',
    eng: 'eng', ueng: 'eng', er: 'er', o: 'o', uo: 'o', ong: 'ong', iong: 'ong', ou: 'ou', iu: 'ou', iou: 'ou', i: 'i', in: 'in',
    ing: 'ing', u: 'u', v: 'v', vn: 'vn', vo: 'o',
  };
  if (ini === 'y') return { a: 'a', an: 'en0', ang: 'ang', ao: 'ao', e: 'e0', i: 'i', in: 'in', ing: 'ing', o: 'o', ong: 'ong', ou: 'ou', v: 'v', ve: 'e0', van: 'en0', vn: 'vn' }[fin] ?? MAP[fin] ?? null;
  if (ini === 'w') return { a: 'a', ai: 'ai', an: 'an', ang: 'ang', ei: 'ei', en: 'en', eng: 'eng', o: 'o', u: 'u' }[fin] ?? MAP[fin] ?? null;
  return MAP[fin] ?? null;
}

/** Whether a toneless syllable is pinyin this phonemizer knows (a vowel class exists for it). */
const isZhSyllable = (py) => zhVowelClass(py) != null;

/** Underlying initial + final of a pinyin syllable: y / w spellings undone, ü after j q x y, iu / ui / un expanded. */
function zhParts(py) {
  const m = PINYIN_RE.exec(py);
  if (!m) return null;
  let ini = m[1] || '';
  let fin = m[2].replace(/ü/g, 'v');
  if (ini === 'y') {
    ini = '';
    fin = /^[uv]/.test(fin) ? `v${fin.slice(1)}` : fin[0] === 'i' ? fin : `i${fin}`;
  } else if (ini === 'w') {
    ini = '';
    fin = fin === 'u' ? 'u' : `u${fin}`;
  } else if (/^[jqx]$/.test(ini)) fin = fin.replace(/^u/, 'v');
  else if (/^[nl]$/.test(ini) && fin === 'ue') fin = 've';
  if (fin === 'iu') fin = 'iou';
  else if (fin === 'ui') fin = 'uei';
  else if (fin === 'un') fin = 'uen';
  if (fin === 'i' && /^(z|c|s)$/.test(ini)) fin = '-i';
  else if (fin === 'i' && /^(zh|ch|sh|r)$/.test(ini)) fin = '-ir';
  return { ini, fin };
}

/**
 * Names banks give a final's vowel in VC and ending aliases, after the built-in class: plain finals ('ian'), the
 * main vowel ('an'), the Voicemith presamp names (OSCAR / Xia Yu Yao: 'wo', 'yi', 'yan', 'yuen', 'h-i', '-i').
 */
const ZH_VOWEL_NAMES = {
  a: ['a'], ia: ['ia', 'a'], ua: ['ua', 'a'],
  o: ['o', 'wo', 'uo'], uo: ['wo', 'uo', 'o'], io: ['o'],
  e: ['e'], ie: ['ye', 'ie', 'e0', 'e'], ve: ['yue', 've', 'ue', 'e0', 'e'],
  ai: ['ai'], uai: ['uai', 'ai'], ei: ['ei'], uei: ['ei', 'ui', 'uei'],
  ao: ['ao'], iao: ['iao', 'ao'], ou: ['ou'], iou: ['ou', 'iu', 'iou'],
  an: ['an'], ian: ['yan', 'ian', 'en0', 'an'], uan: ['uan', 'an'], van: ['yuan', 'van', 'uan', 'en0', 'an'],
  en: ['en'], in: ['in', 'yen', 'en'], uen: ['en', 'un', 'uen'], vn: ['vn', 'yuen', 'un', 'en'],
  ang: ['ang'], iang: ['iang', 'ang'], uang: ['uang', 'ang'],
  eng: ['eng'], ing: ['ing', 'yeng', 'eng'], ueng: ['eng', 'ong', 'yong'],
  ong: ['ong', 'yong'], iong: ['ong', 'yong', 'iong'],
  er: ['er'], i: ['i', 'yi'], '-i': ['i0', '-i', 'ii', 'i'], '-ir': ['ir', 'h-i', 'iii', 'i'], u: ['u', 'wu'], v: ['v', 'yu', 'ü'],
};
/** Vowel names of a syllable: the built-in class first, then the other spellings (see ZH_VOWEL_NAMES). */
function zhVowelNames(py) {
  const parts = zhParts(py);
  return uniq([zhVowelClass(py), ...((parts && ZH_VOWEL_NAMES[parts.fin]) || [])]);
}

/**
 * Consonant names of a syllable's VC ('a x' / 'a xy'): its initial, then the palatal / labial classes presamp
 * tables use (ny, ly, jy, xw, hw, shw …) and the zero-initial ones (y, w, yu / v, yi, wu).
 */
function zhConsonantNames(py) {
  const m = PINYIN_RE.exec(py);
  const ini = m?.[1] || '';
  const parts = zhParts(py);
  if (!ini || !parts) return [];
  const fin = parts.fin;
  const out = [ini];
  if (/^[jqx]$/.test(ini)) out.push(fin[0] === 'v' ? `${ini}w` : `${ini}y`);
  else if (/^[bpmdtnl]$/.test(ini) && /^[iv]/.test(fin)) out.push(`${ini}y`);
  else if (/^(h|s|sh|k|g)$/.test(ini) && /^u/.test(fin)) out.push(`${ini}w`);
  else if (ini === 'y') out.push(...(fin[0] === 'v' ? ['v', 'yu'] : fin === 'i' || fin === 'in' || fin === 'ing' ? ['yi'] : []));
  else if (ini === 'w') out.push(...(fin === 'u' ? ['wu'] : []));
  return uniq(out);
}

/** Spelling variants of a pinyin syllable found in banks (lve / lue, lv / lyu / lü, ju / jv, yu / yv). */
function zhVariants(py) {
  const out = [];
  if (/^[nl]ve$/.test(py)) out.push(py.replace('ve', 'ue'));
  if (/^[nl]ue$/.test(py)) out.push(py.replace('ue', 've'));
  if (/^[nl]v$/.test(py)) out.push(`${py[0]}yu`, `${py[0]}ü`);
  if (/^[nl]yu$/.test(py)) out.push(`${py[0]}v`);
  if (/^[jqxy]u/.test(py)) out.push(py.replace(/^([jqxy])u/, '$1v'));
  if (/^[jqxy]v/.test(py)) out.push(py.replace(/^([jqxy])v/, '$1u'));
  return out;
}

/**
 * Recordings tried after every plain spelling: the long / alternate takes Chinese banks mark with a plus sign
 * (ba+, and some banks record only these) and zero-initial syllables written without y / w (yi as i, wu as u).
 */
function zhLateSpellings(py) {
  const bare = { yi: 'i', wu: 'u', yu: 'v', yin: 'in', ying: 'ing' }[py];
  return uniq([`${py}+`, ...zhVariants(py).map((v) => `${v}+`), bare]);
}

/** Closest recorded syllables for rare ones many Chinese lists leave out (这 zhei, 谁 shei, 俩 lia, 哟 yo …). */
const ZH_RARE = {
  zhei: ['zhe', 'zhi'], shei: ['shui', 'she'], tei: ['te'], kei: ['ke'], dei: ['de'], zei: ['ze'], nei: ['na'], den: ['deng', 'dun'],
  nen: ['neng', 'nun'], nun: ['lun', 'neng'], cen: ['ceng'], sen: ['seng'], lia: ['la', 'li'], dia: ['da', 'di'], chua: ['cha', 'chuo'],
  zhua: ['zha'], shua: ['sha'], rua: ['ruo', 'ru'], yo: ['you', 'o'], lo: ['luo', 'o'], o: ['wo'], fiao: ['fei', 'fu'], nou: ['lou', 'nao'],
  pou: ['po'], miu: ['niu', 'mi'], fo: ['fu', 'wo'], diu: ['di', 'du'], me: ['mo', 'men'], ei: ['ai', 'e'], er: ['e'], yai: ['ya'],
};
/** Substitutes of a syllable the bank may not record: the table above, then the other nasal coda ('den' -> 'deng'). */
function zhSubstitutes(py) {
  const out = [...(ZH_RARE[py] || [])];
  if (/ng$/.test(py)) out.push(py.slice(0, -1));
  else if (/n$/.test(py)) out.push(`${py}g`);
  return uniq(out).filter((x) => x !== py && isZhSyllable(x)).map((cv) => {
    const names = zhVowelNames(cv);
    return { cv, vowel: names[0] ?? null, vowelAlts: names.slice(1) };
  });
}

/** A lyric without tone marks: 'nǐ hǎo' -> 'ni hao', 'lǘ' -> 'lv'. */
const zhStripTones = (s) => String(s).normalize('NFD').replace(/u\u0308/g, 'v').replace(/U\u0308/g, 'V').replace(/[\u0300-\u036f]/g, '').normalize('NFC');

/**
 * Toneless pinyin syllables of a lyric: pinyin as typed (tone digits, tone marks, ü / v / u:, run-together 'nihao'
 * through the pinyin table), hanzi and zhuyin through zh.js toPinyin (neighbouring notes as context); erhua
 * syllables ('nar', 'dianr') sing their syllable and then 'er'. null when the lyric is none of these.
 */
function zhLyricSyllables(text, g, toPinyin) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  let pys = null;
  const latin = zhStripTones(t).toLowerCase().replace(/ü/g, 'v').replace(/u:/g, 'v');
  if (/^[a-zv]+[0-5]?(\s+[a-zv]+[0-5]?)*$/.test(latin)) {
    pys = [];
    for (const tok of latin.split(/\s+/)) {
      const bare = tok.replace(/[0-5]$/, '');
      let parts = null;
      if (!isZhSyllable(bare) && toPinyin) {
        // run-together pinyin ('nihao', 'xianggang'); anything else stays as typed (a bank's own alias: 'ann')
        try {
          const seg = toPinyin(bare);
          const list = seg ? String(seg).trim().split(/\s+/) : [];
          if (list.length > 1 && list.every(isZhSyllable)) parts = list;
        } catch {
          parts = null;
        }
      }
      pys.push(...(parts || [bare]));
    }
  } else if (toPinyin && /[\u3400-\u9fff\uf900-\ufaff\u3100-\u312f]/.test(t)) {
    try {
      const r = toPinyin(t, { prev: g.prev?.text ?? '', next: g.next?.text ?? '' });
      if (r) pys = String(r).trim().split(/\s+/).filter(Boolean);
    } catch {
      pys = null;
    }
  }
  if (!pys || !pys.length) return null;
  const out = [];
  for (const py of pys) {
    // erhua ('nar' = na + r-colouring): the syllable, then 'er' (banks record no r-coloured syllables)
    if (py.length > 2 && py.endsWith('r') && py !== 'er' && !isZhSyllable(py) && isZhSyllable(py.slice(0, -1))) out.push(py.slice(0, -1), 'er');
    else out.push(py);
  }
  return out;
}

/** Chinese lyrics -> pinyin syllables per group (hanzi through zh.js toPinyin when installed). */
export function chineseSyllables(ctx, groups) {
  const out = new Map();
  const toPinyin = languageHelper('toPinyin');
  for (const g of groups) {
    const pys = zhLyricSyllables(g.raw || g.text, g, toPinyin);
    if (!pys) {
      out.set(g.index, []);
      continue;
    }
    out.set(g.index, pys.map((py) => {
      const m = PINYIN_RE.exec(py);
      const ini = m?.[1] || '';
      const names = zhVowelNames(py);
      return {
        cv: py, coda: null, alts: zhVariants(py), late: isZhSyllable(py) ? zhLateSpellings(py) : [`${py}+`],
        vowel: names[0] ?? null, vowelAlts: names.slice(1), cons: ini || null, consAlts: zhConsonantNames(py).slice(1),
        subs: zhSubstitutes(py),
      };
    }));
  }
  return out;
}

/** Spelling variants for Chinese CV lookups: case only (never kana / romaji readings of a pinyin syllable). */
const zhAliasVariants = (alias) => {
  const s = String(alias ?? '');
  const l = s.toLowerCase();
  return l !== s && !/(^|\s)R$/.test(s) ? [l] : [];
};

// ---- Cantonese: hanzi / Jyutping -> toneless Jyutping syllables (OpenUtau ZH-YUE CVVC: 'nei', 'hou', VC 'ei h')

const JYUTPING_RE = /^(gw|kw|ng|[bpmfdtnlgkhwzcsj])?([aeiou][a-z]*)$/;
/** Cantonese lyrics -> Jyutping syllables per group (hanzi through yue.js toJyutping when installed). */
export function cantoneseSyllables(ctx, groups) {
  const out = new Map();
  const toJyutping = languageHelper('toJyutping');
  for (const g of groups) {
    const text = String(g.raw || g.text || '').trim();
    let jps = null;
    const latin = text.toLowerCase();
    if (/^[a-z]+[1-9]?(\s+[a-z]+[1-9]?)*$/.test(latin)) jps = latin.split(/\s+/).map((p) => p.replace(/[1-9]$/, ''));
    else if (toJyutping && /[\u3400-\u9fff\uf900-\ufaff]/.test(text)) {
      try {
        const r = toJyutping(text, { prev: g.prev?.text ?? '', next: g.next?.text ?? '', tones: false });
        if (r) jps = String(r).trim().split(/\s+/).filter(Boolean).map((p) => p.replace(/[1-9]$/, ''));
      } catch {
        jps = null;
      }
    }
    if (!jps || !jps.length) {
      out.set(g.index, []);
      continue;
    }
    out.set(g.index, jps.map((jp) => {
      // syllabic nasals (唔 m, 五 ng, hm, hng) are their own vowel
      if (/^h?(m|ng)$/.test(jp)) return { cv: jp, coda: null, alts: [], vowel: jp.replace(/^h/, ''), cons: jp.startsWith('h') ? 'h' : null };
      const m = JYUTPING_RE.exec(jp);
      return { cv: jp, coda: null, alts: [], vowel: m ? m[2] : null, cons: m?.[1] || null };
    }));
  }
  return out;
}

// ---- EN to JA (OpenUtau ENtoJAPhonemizer): English / Latin lyrics sung with a Japanese bank's kana aliases.
// The lyric goes through the G2P (ARPAbet); every consonant + vowel becomes a kana mora ('l ah' -> 'ら'), a
// consonant + y + vowel a yōon ('k y uw' -> 'きゅ'), a nasal coda ん, another coda an epenthetic mora (katakana
// English: 'love' = ら ぶ, 'cat' = きゃ と, 'push' = ぷ しゅ), r after a vowel lengthens it. The morae are sung within
// the note (the main vowels longer than epenthetic ones) through the bank's own JA VCV / CVVC / CV phonemizer.

const EN_JA_VOWEL = {
  aa: ['a'], ae: ['a'], ah: ['a'], ao: ['o'], aw: ['a', 'u'], ax: ['a'], ay: ['a', 'i'], eh: ['e'], er: ['a'], ey: ['e', 'i'],
  ih: ['i'], iy: ['i'], ow: ['o'], oy: ['o', 'i'], uh: ['u'], uw: ['u'],
};
const EN_JA_ROWS = {
  b: 'ば び ぶ べ ぼ', ch: 'ちゃ ち ちゅ ちぇ ちょ', d: 'だ でぃ どぅ で ど', dh: 'ざ じ ず ぜ ぞ', dx: 'ら り る れ ろ',
  f: 'ふぁ ふぃ ふ ふぇ ふぉ', g: 'が ぎ ぐ げ ご', hh: 'は ひ ふ へ ほ', jh: 'じゃ じ じゅ じぇ じょ', k: 'か き く け こ',
  l: 'ら り る れ ろ', m: 'ま み む め も', n: 'な に ぬ ね の', ng: 'が ぎ ぐ げ ご', p: 'ぱ ぴ ぷ ぺ ぽ', r: 'ら り る れ ろ',
  s: 'さ し す せ そ', sh: 'しゃ し しゅ しぇ しょ', t: 'た てぃ とぅ て と', th: 'さ し す せ そ', v: 'ば び ぶ べ ぼ',
  w: 'わ うぃ う うぇ うぉ', y: 'や い ゆ いぇ よ', z: 'ざ じ ず ぜ ぞ', zh: 'じゃ じ じゅ じぇ じょ',
};
const EN_JA_COLUMN = { a: 0, i: 1, u: 2, e: 3, o: 4 };
/** The vowel of the epenthetic mora after a consonant with no vowel ('t' -> と, 'ch' -> ち, default -> u). */
const EN_JA_EPENTHETIC = { t: 'o', d: 'o', ch: 'i', jh: 'i' };
const enJaKana = (c, v) => EN_JA_ROWS[c]?.split(' ')[EN_JA_COLUMN[v]] || null;

/** ARPAbet -> kana morae [{ kana, weight }] (weight: share of the note: main vowels 1, epenthetic / glide morae less). */
export function englishToKana(arpa) {
  const out = [];
  const isV = (s) => ARPA_VOWELS.has(s);
  const pushVowel = (first, v2) => {
    out.push(first);
    if (v2) out.push({ kana: VOWEL_KANA[v2], weight: 0.5 });
  };
  for (let i = 0; i < arpa.length; i++) {
    const s = arpa[i];
    if (isV(s)) {
      const [v1, v2] = EN_JA_VOWEL[s] || ['a'];
      pushVowel({ kana: VOWEL_KANA[v1], weight: 1 }, v2);
      continue;
    }
    const n1 = arpa[i + 1];
    const n2 = arpa[i + 2];
    // consonant + y + a / u / o: a yōon ('k y uw' -> きゅ)
    if (EN_JA_ROWS[s] && s !== 'y' && s !== 'w' && n1 === 'y' && n2 && isV(n2)) {
      const [v1, v2] = EN_JA_VOWEL[n2] || ['a'];
      const small = { a: 'ゃ', u: 'ゅ', o: 'ょ' }[v1];
      const ir = enJaKana(s, 'i');
      const kana = small && ir ? (ir.length === 1 && 'きぎしじちにひびぴみり'.includes(ir) ? ir + small : ir.endsWith('ぃ') ? ir.slice(0, -1) + small : null) : null;
      if (kana) {
        pushVowel({ kana, weight: 1 }, v2);
        i += 2;
        continue;
      }
    }
    if (EN_JA_ROWS[s] && n1 && isV(n1)) {
      const [v1, v2] = EN_JA_VOWEL[n1] || ['a'];
      if (s === 'ng' && out.length) out.push({ kana: 'ん', weight: 0.5 }); // 'singing' = し ん ぎ ん
      pushVowel({ kana: enJaKana(s, v1), weight: 1 }, v2);
      i++;
      continue;
    }
    // a consonant with no vowel after it
    if (s === 'n' || s === 'm' || s === 'ng') {
      if (!(out.length && out[out.length - 1].kana === 'ん')) out.push({ kana: 'ん', weight: 0.5 });
      continue;
    }
    if (s === 'hh' || s === 'q' || s === 'y' || s === 'w') continue;
    if (s === 'r' && i > 0 && isV(arpa[i - 1])) continue; // r-coloured vowel: sung long
    const k = enJaKana(s, EN_JA_EPENTHETIC[s] || 'u');
    if (k) out.push({ kana: k, weight: 0.45 });
  }
  return out;
}

/** Whether a lyric is Latin-script text (a word of English or another Latin-script language). */
const LATIN_LYRIC = /^[a-z][a-z'’-]*(?:\s+[a-z][a-z'’-]*)*$/i;

/**
 * Kana morae of an English group, or null to keep the group as it is (kana lyrics, phonetic hints, manual
 * phonemes, rests, lyrics the G2P cannot read). auto: only Latin lyrics romaji cannot spell and the bank has no
 * alias for (the automatic EN to JA of the JA phonemizers); otherwise every Latin lyric (the 'en-ja' phonemizer).
 */
function englishMorae(ctx, g, { auto = false } = {}) {
  if (g.kind !== 'sing' || g.raw || manualAlias(g)) return null;
  const text = stripDecorations(g.text);
  if (!text || hasKana(text) || !LATIN_LYRIC.test(text)) return null;
  if (auto) {
    // (a lyric with a space is an alias typed as such: 'a ka', '- ka', 'a R')
    if (/\s/.test(text) || romajiToKana(text) || isSokuon(g)) return null;
    const tone = lookupTone(ctx, g);
    const direct = [text, `- ${text}`, `-${text}`, `* ${text}`];
    if (ctx.resolver.find(direct, tone, g.clr) || ctx.resolver.findNearest(direct, tone, g.clr)) return null;
  }
  const arpa = unifiedToArpa(g2pPhonemes(ctx, g, 'en'));
  if (!arpa.length) return null;
  const morae = englishToKana(arpa).filter((m) => m.kana);
  return morae.length ? morae : null;
}

/** Start times of a group's morae: one per note start, the rest share the last note by weight. */
function moraAnchors(g, morae) {
  const noteStarts = g.notes.map((n) => num(n.startMs, g.startMs));
  const k = Math.max(1, noteStarts.length);
  const m = morae.length;
  const pos = [];
  if (m <= k) {
    for (let j = 0; j < m; j++) pos.push(noteStarts[j] ?? g.startMs);
    return pos;
  }
  for (let j = 0; j < k - 1; j++) pos.push(noteStarts[j]);
  const lastStart = noteStarts[k - 1] ?? g.startMs;
  const rest = morae.slice(k - 1);
  const total = rest.reduce((a, x) => a + x.weight, 0) || 1;
  const span = Math.max(1, g.endMs - lastStart);
  let acc = 0;
  for (const x of rest) {
    pos.push(lastStart + (span * acc) / total);
    acc += x.weight;
  }
  return pos;
}

/**
 * Run a JA phonemizer with English groups split into kana morae: every mora is a group of its own (linked to its
 * neighbours), and the placed phonemes are mapped back to the source group (and the note each mora starts in).
 */
function withEnglishMorae(ctx, impl, { auto = false } = {}) {
  const src = ctx.groups;
  const vg = [];
  let any = false;
  for (const g of src) {
    const morae = englishMorae(ctx, g, { auto });
    if (!morae) {
      vg.push({ ...g, index: vg.length, origIndex: g.index, prev: null, next: null });
      continue;
    }
    any = true;
    const pos = moraAnchors(g, morae);
    const starts = g.notes.map((n) => num(n.startMs, g.startMs));
    morae.forEach((mo, j) => {
      const startMs = pos[j];
      const endMs = j + 1 < morae.length ? pos[j + 1] : g.endMs;
      let ni = 0;
      for (let q = 0; q < starts.length; q++) if (starts[q] <= startMs + 0.5) ni = q;
      const noteIndex = g.noteIndices?.[ni] ?? g.noteIndex;
      vg.push({
        ...g, index: vg.length, origIndex: g.index, text: mo.kana, lyric: mo.kana, raw: null, startMs, endMs, noteIndex,
        noteIndices: [noteIndex], notes: [{ startMs, endMs, phonemes: null }], prev: null, next: null, mora: true,
      });
    });
  }
  if (!any) return impl(ctx);
  for (let i = 1; i < vg.length; i++) {
    const a = vg[i - 1];
    const b = vg[i];
    if (a.kind !== 'sing' || b.kind !== 'sing') continue;
    if (a.origIndex === b.origIndex || src[b.origIndex]?.prev === src[a.origIndex]) {
      a.next = b;
      b.prev = a;
    }
  }
  const list = impl({ ...ctx, groups: vg });
  for (const ph of list) {
    const v = vg[ph.groupIndex];
    if (v) ph.groupIndex = v.origIndex;
  }
  return list;
}

/** The JA phonemizer of a bank's recorded style (EN to JA sings through it). */
const jaStyleCache = new WeakMap();
function jaImplFor(resolver) {
  let st = jaStyleCache.get(resolver);
  if (!st) {
    st = resolver?.otoSet?.style;
    if (!st || st === 'unknown' || !['vcv', 'cvvc', 'cv'].includes(st)) st = detectStyle(resolver?.otoSet);
    jaStyleCache.set(resolver, st);
  }
  return st === 'vcv' ? phonemizeJaVCV : st === 'cvvc' ? phonemizeJaCVVC : phonemizeJaCV;
}

/** A syllabic spec whose vowel set also holds the vowels a bank dictionary declares (symbols of type vowel). */
const dictSpecs = new WeakMap();
function withDictionaryVowels(spec, dict) {
  if (!dict?.vowels?.size) return spec;
  let m = dictSpecs.get(dict);
  if (!m) dictSpecs.set(dict, (m = new Map()));
  if (!m.has(spec)) m.set(spec, { ...spec, vowels: new Set([...spec.vowels, ...dict.vowels]) });
  return m.get(spec);
}

const IMPL = {
  // Latin lyrics that romaji cannot spell (and the bank has no alias for) are sung as English through kana morae
  'ja-cv': (ctx) => withEnglishMorae(ctx, phonemizeJaCV, { auto: true }),
  'ja-vcv': (ctx) => withEnglishMorae(ctx, phonemizeJaVCV, { auto: true }),
  'ja-cvvc': (ctx) => withEnglishMorae(ctx, phonemizeJaCVVC, { auto: true }),
  'en-ja': (ctx) => withEnglishMorae(ctx, jaImplFor(ctx.resolver)),
  'en-arpasing': phonemizeArpasing,
  'en-vccv': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['en-vccv']),
  'en-xsampa': (ctx) => phonemizeSyllabic(ctx, withDictionaryVowels(SYLLABIC['en-xsampa'], bankDictionary(ctx))),
  'fr-vccv': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['fr-vccv']),
  'fr-cvvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['fr-cvvc']),
  'de-vccv': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['de-vccv']),
  'es-syllable': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['es-syllable']),
  'it-syllable': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['it-syllable']),
  'pl-cvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['pl-cvc']),
  'tr-cvvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['tr-cvvc']),
  'vi-cvvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['vi-cvvc']),
  'tl-cvvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['tl-cvvc']),
  'th-cvvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['th-cvvc']),
  'ko-cvvc': (ctx) => phonemizeSyllableCVVC(ctx, { syllables: koreanSyllables, endTypes: ['%v% R', '%v% -'] }),
  'zh-cvvc': (ctx) => phonemizeSyllableCVVC(ctx, { syllables: chineseSyllables, endTypes: ['%v% R', '%v% -'], spaced: true, variants: zhAliasVariants }),
  'ru-cvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['ru-cvc']),
  'pt-cvc': (ctx) => phonemizeSyllabic(ctx, SYLLABIC['pt-cvc']),
  'yue-cvvc': (ctx) => phonemizeSyllableCVVC(ctx, { syllables: cantoneseSyllables, endTypes: ['%v% R', '%v% -'] }),
  generic: phonemizeGeneric,
};
// OpenUtau menu names on the same implementations (KO CVC, ZH CVV, ES VCCV, DE DIPHONE, TH VCCV)
IMPL['ko-cvc'] = IMPL['ko-cvvc'];
IMPL['zh-cvv'] = IMPL['zh-cvvc'];
IMPL['es-vccv'] = IMPL['es-syllable'];
IMPL['de-diphone'] = IMPL['de-vccv'];
IMPL['th-vccv'] = IMPL['th-cvvc'];

/**
 * Run a phonemizer over note groups.
 * @param {object[]} groups from buildGroups()
 * @param {object} ctx { phonemizer, resolver, phonemize?, toneShift? (semitones), autoTail? (default true) }
 * @returns placed phonemes sorted by positionMs (missing aliases have entry null and missing true)
 */
export function phonemizeGroups(groups, ctx) {
  const fn = IMPL[ctx.phonemizer] || phonemizeGeneric;
  const list = fn({ ...ctx, groups });
  list.sort((a, b) => a.positionMs - b.positionMs || a.groupIndex - b.groupIndex);
  // keep positions strictly increasing (onsets squeezed against codas, etc.)
  for (let i = 1; i < list.length; i++) {
    if (list[i].positionMs < list[i - 1].positionMs + 1) list[i].positionMs = list[i - 1].positionMs + 1;
  }
  return list;
}
