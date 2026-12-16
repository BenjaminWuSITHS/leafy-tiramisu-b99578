// (1.1.10) websing: copied from Cantora src/synth/phonemizers/ru.js
// Russian phonemizer (rule-based G2P for singing): Cyrillic and basic romanized Russian -> unified phoneme
// symbols (src/synth/phonemes.js).
//
// Letters
//   vowels  а a, о o (see akanye below), у u, ы ix, э eh, и i (ix after ж ш ц), е ё ю я -> y + e / o / u / a at
//           a word start, after a vowel and after ь ъ; after a consonant they only soften it: (soft C) e, and
//           (soft C) y + o / u / a (the y-glide is left out after ny, hy, sy, ch, y); after the always-hard
//           ж ш ц: eh / o / u / a; after ч щ: e / o / u / a with no glide
//   consonants б b, в v, г g, д d, ж zh, з z, к k, л l, м m, н n (soft н = ny), п p, р rr (dx between two
//           vowels), с s, т t, ф f, х x (soft х = hy), ц ts, ч ch, щ sy, й y
//   ь       softens the consonant before it; before е ё и ю я о it adds a y-glide (семья = s e m y a), at the
//           end of a word or before a consonant it adds nothing (except soft н -> ny: день = d e ny)
//   ъ       separation: the following е ё ю я get their y-glide (подъезд = p o d y e s t)
// Phonology
//   * final devoicing (сад = s a t, любовь = l y u b o f) and regressive voicing assimilation inside a word
//     (ложка = l o sh k a, вокзал = v o g z a l, сделать = z d e l a t, вход = f x o t); в does not voice
//     the consonant before it (твой = t v o y). Across words / notes the final consonant takes the voicing
//     of a following obstruent (ctx.next); vowel-less prepositions (в к с) and из без под над об перед are
//     not devoiced before a vowel or sonorant (в окне = v ...)
//   * consonant clusters: сч зч жч -> щ (счастье), тс дс тц дц -> ц (детство, двадцать), -тся/-ться -> ts a,
//     тч дч -> ч, сш зш -> ш, сж зж -> ж, гк гч -> x (легко), silent letters in стн здн стл лнц рдц вств
//     (честный, поздно, солнце, сердце, здравствуй, чувство); doubled consonants are sung once
//   * exceptions: -ого/-его endings -> v (его, нового; not много, дорого …), сегодня, что / чтобы -> sh t,
//     конечно / скучно … -> sh n, бог -> b o x; common words written with е instead of ё are restored (еще,
//     ее, идет, черный …)
//   * prepositions в к с are merged with the next word; и after в к с из … is ы (в игре = v ix …)
// Akanye (unstressed о -> a). Stress is not marked in normal text, so the reduction is applied only where the
// stress is known or very likely; everywhere else о stays o (an unreduced o sounds old-fashioned / careful,
// a wrongly reduced stressed o sounds wrong):
//   1. a stress mark on the lyric: combining acute (доро́га), '+' before the vowel (дор+ога) or one capital
//      vowel inside a lower-case word (дорОга); ё is always stressed — then every other о -> a
//   2. a built-in stress list of about 300 frequent words (хорошо, молоко, голова, это, только, снова …)
//   3. otherwise, for words of 2+ syllables, only these three rules: the о of the prefixes по- про- до- со-
//      от- об- под- во- in words of 3+ syllables (except stems like добр-, прошл-, облак- …); the о of
//      -ость/-ости (радость = rr a d a s t); the last о of an -ого/-его ending in words of 3+ syllables.
//   Monosyllables always keep o. Unstressed е / я are not reduced (ikanye is not applied).
// Romanized Russian: zh kh ch sh shch ts, ya yu yo ye (also ja ju jo je), y = ы after a consonant and й
// after a vowel, ' = ь, e at a word start / after a vowel = э, x = кс, w = в, h = х; then the Cyrillic rules.
// Digits are spelled out (0 .. 999 999; longer numbers digit by digit). Ukrainian / Belarusian / Serbian
// letters are mapped to their nearest Russian letter so mixed text never fails.
// Syllables: one vowel per syllable; between vowels a single consonant starts the next syllable, a cluster
// starting with a sonorant (l rr dx m n ny y) is split after it, any other cluster starts the next syllable
// (сер-дце = s e rr | ts e, пе-сня = p e | s ny a). Words with more than one syllable return `syllables`.
// splitLyrics: one whole word per note; hyphenated syllables ("до-ро-га") become the word plus one '-' (or
// '+') extension note per extra syllable; particle compounds (что-то, кто-нибудь) keep their hyphen.

import { isPhoneme, isVowel } from '../phonemes.js';

export const meta = { id: 'ru', name: 'Russian', native: 'Русский' };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------------------------------------------------------------------------------------------------------
// Data tables

const VOWELS = 'аеёиоуыэюя';
const isV = (c) => !!c && c.length === 1 && VOWELS.includes(c);

/**
 * Stress list: the stressed vowel is written in upper case. Only words that contain an unstressed о need to
 * be here (a word not listed keeps every о as o unless a rule in reductions() applies).
 */
const STRESS_TEXT = `
онА онО онИ однА однО однИ одИн одногО однОй одинОк одинОкий одинОкая одинОкие одинОко одинОчество
одинОчества одИннадцать когдА тогдА никогдА иногдА потОм потомУ почемУ поЭтому котОрый котОрая котОрое
котОрые котОрых котОрой котОрую моЯ моИ моЮ моЕй моегО моемУ твоЯ твоИ твоЮ твоЕй твоегО твоемУ своЯ своИ
своЮ своЕй своегО егО когО чегО ничегО никогО тогО всегО сегО томУ комУ чемУ ничемУ тобОй собОй тобОю собОю
Это Этого Этот Этом Этой Этому тОлько скОлько стОлько хорошО плохО мнОго немнОго слОво словА словАми слОвом
снОва прОсто мОжно нУжно дОлго бОльно стрАшно вИдно пОздно рАно мАло бЫло нЕбо лЕто мЕсто дЕло тЕло Утро
вЕчно нЕжно вЕсело слОвно сОлнышко нОвое нОвого дОброе дОброго прОшлое прОшлого прОшлом опЯть окнО Окна
окнОм огОнь огнИ огнЯ дорОга дорОги дорОгу дорОгою дорогОй дорогАя дорогИе дОрого гОрод городА гОроде
гОрода гОлос голосА гОлосом головА гОлову головОй зОлото золотОй золотАя золотЫе хОлод хОлодно холОдный
холОдная холОдное холодА молодОй молодАя молодЫе мОлодость молокО корОва ворОта сторонА бородА свобОда
свобОду свобОдный свобОдна свобОдой погОда прирОда рабОта рабОту рабОтать нарОд морОз морОзы корАбль
корОль королЕва РоссИя МосквА роднОй роднАя роднЫе красотА Облако облакА Около отвЕт отвЕть отвЕтить отЕц
отцА откУда отсЮда обещАй обещАю обнимИ обнимАть остАнься остАвь остАться остАлось остАлась остАлся
отпустИ открОй отдАй подождИ позовИ посмотрИ помогИ поцелУй поймИ повЕрь постОй потерЯть потерЯл поговорИ
поговорИм понимАю понимАешь понЯть понЯл понялА пожАлуйста покА порА потОк покОй говорИть говорЮ говорИт
говорИ говорИли хочУ хотЕл хотЕла хотИм хотЯт хотЕть любОй любОвью войнА волнА водА водОй водЫ высокО
глубокО высОкий конЕц конЕчно скУчно начАло голубОй голубАя голубЫе ночнОй домОй вОлосы чУвство чУвства
спасИбо восемнАдцать восемьсОт девянОсто сОрок вОсемьдесят мЯсо Озеро Осенью Окон Отдых Отпуск Образ
Облака Отчего пОле пОля пОлю сосЕд сосЕди сОвесть сОтни дОма дОмик дОброе дОбрая дОбрый доскА
`;

/** word -> 1-based index of the stressed vowel */
const STRESS = new Map();
for (const w of STRESS_TEXT.split(/\s+/)) {
  if (!w) continue;
  let k = 0;
  let at = 0;
  for (const ch of w) {
    const lo = ch.toLowerCase();
    if (!isV(lo)) continue;
    k++;
    if (ch !== lo) at = k;
  }
  if (at) STRESS.set(w.toLowerCase(), at);
}

/** Frequent words usually printed with е instead of ё. */
const YO_FIX = new Map(Object.entries({
  еще: 'ещё', ее: 'её', нее: 'неё', мое: 'моё', твое: 'твоё', свое: 'своё', идет: 'идёт', поет: 'поёт',
  живет: 'живёт', ждет: 'ждёт', зовет: 'зовёт', придет: 'придёт', уйдет: 'уйдёт', пойдет: 'пойдёт',
  пойдем: 'пойдём', найдем: 'найдём', идем: 'идём', ждем: 'ждём', живем: 'живём', зовем: 'зовём',
  поем: 'поём', уснем: 'уснём', черный: 'чёрный', черная: 'чёрная', черное: 'чёрное', черные: 'чёрные',
  звезды: 'звёзды', слезы: 'слёзы', береза: 'берёза', легкий: 'лёгкий', темный: 'тёмный', теплый: 'тёплый',
  огонек: 'огонёк', вперед: 'вперёд', далекий: 'далёкий', зеленый: 'зелёный', лед: 'лёд', мед: 'мёд',
  полет: 'полёт', самолет: 'самолёт', елка: 'ёлка', ежик: 'ёжик', нем: 'нём', своем: 'своём', моем: 'моём',
  твоем: 'твоём', вдвоем: 'вдвоём', втроем: 'втроём', ребенок: 'ребёнок', пришел: 'пришёл', ушел: 'ушёл',
  нашел: 'нашёл', пошел: 'пошёл', прошел: 'прошёл', шел: 'шёл',
}));

/** Unstressed prefixes (rule 3 of the akanye heuristic), longest first. */
const PREFIXES = ['под', 'про', 'по', 'до', 'со', 'от', 'об', 'во'];
/** Stems that start like a prefix but are stressed on it (до́брый, про́шлое, о́блако …). */
const PREFIX_EXCEPT = [
  'добр', 'прошл', 'солн', 'полн', 'поздн', 'помн', 'долг', 'должн', 'образ', 'облак', 'общ', 'почт', 'повод',
  'поезд', 'сорок', 'совест', 'собств', 'подвиг', 'подлин', 'повест', 'помощ', 'похорон', 'проч', 'отдых',
  'отпуск', 'воздух', 'вовремя', 'обув', 'отрок', 'поиск', 'пояс', 'повар', 'порох', 'почв', 'полюс', 'почер',
  'пропуск', 'пробов', 'просьб', 'вольн', 'воин', 'доблест', 'дочер', 'домик', 'сокол', 'сотн', 'сотен', 'пропаст',
  'проволок', 'проповед', 'отчеств', 'добыт', 'довод', 'полд', 'полк', 'польз', 'полов', 'опыт',
];
/** -ого / -его words that keep г and are not genitive endings. */
const KEEP_G = new Set(['много', 'немного', 'строго', 'нестрого', 'дорого', 'недорого', 'убого', 'полого',
  'отлого', 'ого']);
/** Whole-word respellings (pronunciation differs from the spelling). Vowels must stay the same. */
const RESPELL = new Map(Object.entries({
  конечно: 'конешно', скучно: 'скушно', скучный: 'скушный', скучная: 'скушная', нарочно: 'нарошно',
  яичница: 'яишница', скворечник: 'скворешник', прачечная: 'прачешная', булочная: 'булошная', бог: 'бох',
  пустячный: 'пустяшный',
}));
/** Words that do not take final devoicing before a vowel / sonorant (they lean on the next word). */
const PROCLITIC = new Set(['в', 'к', 'с', 'б', 'ж', 'из', 'без', 'под', 'над', 'об', 'перед', 'от', 'со', 'во',
  'ко', 'изо', 'безо', 'подо', 'надо', 'обо', 'передо']);
/** Particle compounds whose hyphen separates real words, not sung syllables. */
const HYPHEN_TAIL = new Set(['то', 'либо', 'нибудь', 'ка', 'таки', 'де', 'to', 'libo', 'nibud', "nibud'", 'ka', 'taki']);
const HYPHEN_HEAD = new Set(['кое', 'koe', 'koye']);
const HYPHEN_WORDS = new Set(['из-за', 'из-под', 'iz-za', 'iz-pod']);

// ---------------------------------------------------------------------------------------------------------
// Numbers

const ONES = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать',
  'семнадцать', 'восемнадцать', 'девятнадцать'];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят',
  'девяносто'];
const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот',
  'девятьсот'];

function below1000(n, fem = false) {
  const out = [];
  const h = Math.floor(n / 100), r = n % 100;
  if (h) out.push(HUNDREDS[h]);
  if (r >= 10 && r < 20) out.push(TEENS[r - 10]);
  else {
    const t = Math.floor(r / 10), o = r % 10;
    if (t) out.push(TENS[t]);
    if (o) out.push(fem && o === 1 ? 'одна' : fem && o === 2 ? 'две' : ONES[o]);
  }
  return out;
}

/** Spell a digit string as Russian words (0 .. 999 999; longer strings digit by digit). */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/\D/g, '');
  if (!s) return [];
  if (s.length > 6) return [...s].map((d) => ONES[+d]);
  const n = parseInt(s, 10);
  if (n === 0) return ['ноль'];
  const out = [];
  const th = Math.floor(n / 1000), rest = n % 1000;
  if (th) {
    const last2 = th % 100, last = th % 10;
    if (th !== 1) out.push(...below1000(th, true));
    out.push(last2 >= 11 && last2 <= 14 ? 'тысяч' : last === 1 ? 'тысяча' : last >= 2 && last <= 4 ? 'тысячи' : 'тысяч');
  }
  if (rest) out.push(...below1000(rest));
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Text normalization and word parsing

const chr = (...codes) => String.fromCharCode(...codes);
const APOS_RE = new RegExp('[' + chr(0x2018, 0x2019, 0x201b, 0x02bc, 0x02b9, 0x2032, 0xff07, 0x60, 0xb4) + ']', 'g');
const HYPHEN_RE = new RegExp('[' + chr(0x2010, 0x2011, 0x2012, 0x2212, 0xff0d) + ']', 'g');
const DASH_RE = new RegExp('[' + chr(0x2013, 0x2014, 0x2015, 0x2026) + ']', 'g');
const ACUTE = chr(0x301), GRAVE = chr(0x300), BREVE = chr(0x306), DIAER = chr(0x308);
const CYR_RE = /[Ѐ-ӿ]/;
const LAT_RE = /[A-Za-zÀ-ɏ]/;
const MARK_RE = /[̀-ͯ]/;

function normalize(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/　/g, ' ')
    .replace(APOS_RE, "'")
    .replace(HYPHEN_RE, '-')
    .trim();
}

const stripLangTag = (s) => s.replace(/^[a-z]{2,3}(?:-[a-z]{2,4})?:(?=\S)/i, '');
function stripToneSuffix(s) {
  const r = s.replace(/_?[A-G](?:#|b|♯|♭)?[1-7]$/, '');
  return /[\p{L}\d]/u.test(r) ? r : s;
}

/** Other Cyrillic letters -> nearest Russian spelling. */
const CYR_EXTRA = {
  і: 'и', ї: 'йи', є: 'е', ґ: 'г', ў: 'в', ј: 'й', љ: 'ль', њ: 'нь', ћ: 'ч', ђ: 'дь', џ: 'дж', ѕ: 'дз', ќ: 'к',
  ѓ: 'г', ѣ: 'е', ѵ: 'и', ѳ: 'ф', ѐ: 'е', ѝ: 'и', ӣ: 'и', ӯ: 'у', ә: 'а', ө: 'о', ү: 'у', һ: 'х', ң: 'н',
  қ: 'к', ғ: 'г', ұ: 'у', ҳ: 'х', ҷ: 'ч', ӏ: '',
};
/** Latin letters that look like Cyrillic ones (fixes mixed-script typing such as "мaмa"). */
const HOMOGLYPH = { a: 'а', e: 'е', o: 'о', p: 'р', c: 'с', x: 'х', y: 'у', k: 'к', m: 'м', t: 'т', h: 'н', b: 'в', i: 'и' };
const LATIN_EXTRA = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/**
 * One written word -> { w: lower-case Russian Cyrillic, stress: 1-based stressed vowel index or 0 }.
 * Handles stress marks (acute / grave, '+' before a vowel, a single capital vowel), й/ё written with
 * combining marks, other Cyrillic alphabets, homoglyphs and romanization.
 */
function parseWord(part) {
  /** @type {{c: string, s: boolean}[]} */
  let letters = [];
  let pending = false;
  for (const ch of String(part).normalize('NFD')) {
    const last = letters[letters.length - 1];
    if (ch === '+') { pending = true; continue; }
    if (ch === ACUTE || ch === GRAVE) { if (last) last.s = true; continue; }
    if (ch === BREVE) { if (last && (last.c === 'и' || last.c === 'И')) last.c = last.c === 'и' ? 'й' : 'Й'; continue; }
    if (ch === DIAER) {
      if (last) {
        const m = { е: 'ё', Е: 'Ё', e: 'ë', E: 'Ë', і: 'ї', І: 'Ї' }[last.c];
        if (m) last.c = m;
      }
      continue;
    }
    if (MARK_RE.test(ch) || /\p{M}/u.test(ch)) continue;
    if (ch === "'") { letters.push({ c: "'", s: false }); continue; }
    if (CYR_RE.test(ch) || LAT_RE.test(ch) || own(LATIN_EXTRA, ch.toLowerCase())) {
      const vowelish = isV(ch.toLowerCase()) || /[aeiouyë]/i.test(ch);
      letters.push({ c: ch, s: pending && vowelish });
      if (vowelish) pending = false;
    }
  }
  if (!letters.some((l) => l.c !== "'")) return null;
  // one capital vowel inside an otherwise lower-case word marks the stress: дорОга
  if (!letters.some((l) => l.s)) {
    const inner = letters.slice(1).filter((l) => l.c !== "'");
    const caps = inner.filter((l) => l.c !== l.c.toLowerCase());
    const lower = inner.filter((l) => l.c !== l.c.toUpperCase());
    if (caps.length === 1 && lower.length >= 1 && (isV(caps[0].c.toLowerCase()) || /[AEIOUYË]/.test(caps[0].c))) caps[0].s = true;
  }
  letters = letters.map((l) => ({ c: l.c.toLowerCase(), s: l.s }));
  const cyrillic = letters.some((l) => CYR_RE.test(l.c));
  /** @type {{c: string, s: boolean}[]} */
  let cyr = [];
  if (cyrillic) {
    for (const l of letters) {
      let c = l.c;
      if (c === "'") c = 'ъ';
      else if (!CYR_RE.test(c)) c = HOMOGLYPH[c] ?? '';
      else if (own(CYR_EXTRA, c)) c = CYR_EXTRA[c];
      else if (!/[а-яё]/.test(c)) c = '';
      for (const x of c) cyr.push({ c: x, s: l.s && isV(x) });
    }
  } else {
    cyr = romanToCyrillic(letters);
  }
  let w = '';
  let stress = 0, k = 0;
  for (const l of cyr) {
    if (!l.c) continue;
    w += l.c;
    if (isV(l.c)) { k++; if (l.s && !stress) stress = k; }
  }
  if (!/[а-яё]/.test(w)) return null;
  return { w, stress };
}

// ---------------------------------------------------------------------------------------------------------
// Romanized Russian -> Cyrillic

const ROMAN_MULTI = [
  ['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ch', 'ч'], ['sh', 'ш'], ['ts', 'ц'], ['tz', 'ц'],
  ['gh', 'г'], ['ph', 'ф'], ['th', 'т'], ['ck', 'к'],
];
const ROMAN_IOT = { a: 'я', u: 'ю', o: 'ё', e: 'е' };
const ROMAN_SINGLE = {
  a: 'а', b: 'б', v: 'в', w: 'в', g: 'г', d: 'д', z: 'з', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р',
  s: 'с', t: 'т', u: 'у', f: 'ф', h: 'х', q: 'к', ë: 'ё',
};
const isCyrVowelOrSign = (c) => isV(c) || c === 'ь' || c === 'ъ';

/** @param {{c: string, s: boolean}[]} L lower-case Latin letters @returns {{c: string, s: boolean}[]} */
function romanToCyrillic(L0) {
  const L = [];
  for (const l of L0) {
    const ex = LATIN_EXTRA[l.c];
    if (ex) for (const x of ex) L.push({ c: x, s: false });
    else L.push(l);
  }
  const out = [];
  const n = L.length;
  const str = L.map((l) => l.c).join('');
  const prevC = () => (out.length ? out[out.length - 1].c : '');
  let i = 0;
  while (i < n) {
    const c = L[i].c;
    let done = false;
    for (const [k, v] of ROMAN_MULTI) {
      if (str.startsWith(k, i)) {
        out.push({ c: v, s: false });
        i += k.length;
        done = true;
        break;
      }
    }
    if (done) continue;
    if ((c === 'y' || c === 'j') && i + 1 < n && own(ROMAN_IOT, L[i + 1].c)) {
      out.push({ c: ROMAN_IOT[L[i + 1].c], s: L[i + 1].s || L[i].s });
      i += 2;
      continue;
    }
    if (c === "'") {
      const dbl = i + 1 < n && L[i + 1].c === "'";
      if (out.length && !isCyrVowelOrSign(prevC())) out.push({ c: dbl ? 'ъ' : 'ь', s: false });
      i += dbl ? 2 : 1;
      continue;
    }
    if (c === 'y') {
      const p = prevC();
      out.push({ c: p && !isCyrVowelOrSign(p) ? 'ы' : 'й', s: L[i].s });
      i++;
      continue;
    }
    if (c === 'j') { out.push({ c: 'й', s: false }); i++; continue; }
    if (c === 'i') {
      out.push({ c: prevC() === 'ы' && i === n - 1 ? 'й' : 'и', s: L[i].s });
      i++;
      continue;
    }
    if (c === 'e') {
      const p = prevC();
      out.push({ c: !p || isV(p) ? 'э' : 'е', s: L[i].s });
      i++;
      continue;
    }
    if (c === 'c') { out.push({ c: /[eiy]/.test(L[i + 1]?.c || '') ? 'ц' : 'к', s: false }); i++; continue; }
    if (c === 'x') { out.push({ c: 'к', s: false }, { c: 'с', s: false }); i++; continue; }
    const m = ROMAN_SINGLE[c];
    if (m) out.push({ c: m, s: L[i].s && isV(m) });
    i++;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Akanye, respelling and letter -> phoneme conversion

const vowelCount = (w) => [...w].filter(isV).length;
const vowelOrdinalAt = (w, idx) => [...w.slice(0, idx + 1)].filter(isV).length;

/**
 * 1-based indices of the vowels о that are sung as a.
 * @param {string} w word (after ё restoration) @param {number} stress known stressed vowel or 0
 */
function reductions(w, stress) {
  const red = new Set();
  const n = vowelCount(w);
  if (n < 2) return red;
  let st = stress || 0;
  if (!st && w.includes('ё')) st = vowelOrdinalAt(w, w.indexOf('ё'));
  if (!st && STRESS.has(w)) st = STRESS.get(w);
  if (st) {
    let k = 0;
    for (const c of w) if (isV(c) && ++k !== st && c === 'о') red.add(k);
    return red;
  }
  // heuristics for unknown words (see the header)
  if (n >= 3 && !PREFIX_EXCEPT.some((s) => w.startsWith(s))) {
    const pre = PREFIXES.find((p) => w.startsWith(p) && w.length > p.length + 1);
    if (pre) red.add(1);
  }
  const m = /ост(?:ь|и|ью|ей|ям|ями|ях)$/.exec(w);
  if (m) {
    const k = vowelOrdinalAt(w, m.index);
    if (k > 1) red.add(k);
  }
  if (n >= 3 && /[ое]го$/.test(w) && !KEEP_G.has(w)) red.add(n);
  return red;
}

/** Spelling -> pronunciation rewrites on consonants (never adds, removes or reorders vowels). */
function respell(w) {
  if (RESPELL.has(w)) return RESPELL.get(w);
  let s = w;
  s = s.replace(/^сегодн/, 'севодн');
  if (/[ое]го$/.test(s) && s.length >= 3 && !KEEP_G.has(w)) s = s.slice(0, -2) + 'во';
  s = s.replace(/^(ни|не|кое)?что(бы?)?$/, '$1што$2');
  s = s.replace(/г(?=[кч])/g, 'х');
  s = s.replace(/[сзж]ч/g, 'щ');
  s = s.replace(/ть?ся$/, 'ца');
  s = s.replace(/[тд]ь?с(?![еёюяиь])/g, 'ц');
  s = s.replace(/[тд]ц/g, 'ц');
  s = s.replace(/[тд]ч/g, 'ч');
  s = s.replace(/[сз]ш/g, 'ш').replace(/[сз]ж/g, 'ж');
  s = s.replace(/стн/g, 'сн').replace(/здн/g, 'зн').replace(/стл/g, 'сл').replace(/лнц/g, 'нц')
    .replace(/рдц/g, 'рц').replace(/вств/g, 'ств');
  return s;
}

const CONS = {
  б: 'b', в: 'v', г: 'g', д: 'd', ж: 'zh', з: 'z', к: 'k', л: 'l', м: 'm', н: 'n', п: 'p', р: 'rr', с: 's', т: 't',
  ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sy', й: 'y',
};
const HARD_ONLY = new Set(['ж', 'ш', 'ц']);
const SOFTENERS = new Set(['е', 'ё', 'и', 'ю', 'я', 'ь']);
const IOT = { е: 'e', ё: 'o', ю: 'u', я: 'a' };
const PALATAL = new Set(['ny', 'hy', 'sy', 'ch', 'y']);

/** @param {string} w respelled word @param {Set<number>} red reduced о indices @returns {string[]} */
function lettersToPhones(w, red) {
  const out = [];
  const last = () => out[out.length - 1];
  let k = 0;
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    const prev = i > 0 ? w[i - 1] : '';
    if (isV(c)) {
      k++;
      const afterCons = own(CONS, prev);
      const afterSign = prev === 'ь' || prev === 'ъ';
      const hard = afterCons && HARD_ONLY.has(prev);
      const glide = () => { if (!PALATAL.has(last())) out.push('y'); };
      if (c === 'а') out.push('a');
      else if (c === 'у') out.push('u');
      else if (c === 'ы') out.push('ix');
      else if (c === 'э') out.push('eh');
      else if (c === 'о') { if (afterSign) glide(); out.push(red.has(k) ? 'a' : 'o'); }
      else if (c === 'и') { if (hard) out.push('ix'); else { if (afterSign) glide(); out.push('i'); } }
      else {
        const base = IOT[c];
        if (hard) out.push(c === 'е' ? 'eh' : base);
        else if (afterCons) { if (c !== 'е') glide(); out.push(base); }
        else { glide(); out.push(base); }
      }
    } else if (own(CONS, c)) {
      let p = CONS[c];
      const next = w[i + 1] || '';
      if (SOFTENERS.has(next) && !HARD_ONLY.has(c)) {
        if (p === 'n') p = 'ny';
        else if (p === 'x' && next !== 'ь') p = 'hy';
      }
      out.push(p);
    }
    // ь ъ: handled through their neighbours
  }
  return out;
}

const DEVOICE = { b: 'p', v: 'f', g: 'k', d: 't', z: 's', zh: 'sh', dz: 'ts', jh: 'ch', zy: 'sy' };
const VOICE = { p: 'b', f: 'v', k: 'g', t: 'd', s: 'z', sh: 'zh', ts: 'dz', ch: 'jh', sy: 'zy' };
const OBSTRUENT = new Set([...Object.keys(DEVOICE), ...Object.keys(VOICE), 'x', 'hy']);
/** obstruents that pass their voicing to the consonant before them (в does not) */
const isTrigger = (p) => OBSTRUENT.has(p) && p !== 'v';
const voiceLike = (p, n) => (own(DEVOICE, n) ? VOICE[p] || p : DEVOICE[p] || p);

/**
 * Regressive voicing assimilation and final devoicing.
 * @param {string[]} ph
 * @param {{ next?: string|null, final?: boolean, proclitic?: boolean }} o next = first phoneme of the next word
 */
function assimilate(ph, o) {
  const out = ph.slice();
  for (let i = out.length - 1; i >= 0; i--) {
    const p = out[i];
    if (!OBSTRUENT.has(p)) continue;
    if (i === out.length - 1) {
      if (!o.final) continue; // the word continues on the next note
      if (o.next && isTrigger(o.next)) out[i] = voiceLike(p, o.next);
      else if (!o.proclitic) out[i] = DEVOICE[p] || p;
    } else if (isTrigger(out[i + 1])) {
      out[i] = voiceLike(p, out[i + 1]);
    }
  }
  return out;
}

/** Doubled consonants are sung once; р between vowels is a tap. */
function finish(ph) {
  const out = [];
  for (const p of ph) {
    if (out.length && out[out.length - 1] === p && !isVowel(p)) continue;
    out.push(p);
  }
  for (let i = 1; i < out.length - 1; i++) if (out[i] === 'rr' && isVowel(out[i - 1]) && isVowel(out[i + 1])) out[i] = 'dx';
  return out;
}

const SONORANT = new Set(['l', 'rr', 'dx', 'm', 'n', 'ny', 'y']);

/** @param {string[]} ph @returns {string[][]} */
function syllabify(ph) {
  const vi = [];
  ph.forEach((p, i) => { if (isVowel(p)) vi.push(i); });
  if (vi.length <= 1) return ph.length ? [ph.slice()] : [];
  const groups = [];
  let start = 0;
  for (let k = 0; k < vi.length - 1; k++) {
    const a = vi[k], b = vi[k + 1];
    const cl = b - a - 1;
    const cut = cl >= 2 && SONORANT.has(ph[a + 1]) ? a + 2 : a + 1;
    groups.push(ph.slice(start, cut));
    start = cut;
  }
  groups.push(ph.slice(start));
  return groups;
}

/**
 * One parsed word -> phonemes.
 * @param {{w: string, stress: number}} word
 * @param {{ next?: string|null, final?: boolean, proclitic?: boolean }} o
 */
function convertWord(word, o) {
  let w = word.w;
  if (!word.stress && YO_FIX.has(w)) w = YO_FIX.get(w);
  const red = reductions(w, word.stress);
  const ph = lettersToPhones(respell(w), red);
  return finish(assimilate(ph, o)).filter(isPhoneme);
}

// ---------------------------------------------------------------------------------------------------------
// Lyric -> words

const WORD_RE = /[\p{L}\p{M}'+-]+|\d+/gu;

/** Is a hyphenated token a compound of real words (что-то, кое-где, из-за) rather than sung syllables? */
function isParticleCompound(parts) {
  const lo = parts.map((p) => p.toLowerCase().replace(/[̀-ͯ]/g, ''));
  if (HYPHEN_WORDS.has(lo.join('-'))) return true;
  if (lo.length < 2) return false;
  if (HYPHEN_HEAD.has(lo[0])) return true;
  if (HYPHEN_TAIL.has(lo[lo.length - 1])) return true;
  return lo[0] === 'по' && /(?:ски|ому|ему|цки)$/.test(lo[1]);
}

/** @returns {{ w: string, stress: number }[]} */
function lyricWords(s) {
  const words = [];
  for (const m of s.match(WORD_RE) || []) {
    if (/^\d+$/.test(m)) {
      for (const t of spellNumber(m)) words.push({ w: t, stress: 0 });
      continue;
    }
    let parts = m.split(/-+/).filter((p) => /\p{L}/u.test(p));
    if (parts.length > 1 && !isParticleCompound(parts)) parts = [parts.join('')];
    for (const p of parts) {
      const w = parseWord(p);
      if (w) words.push(w);
    }
  }
  return words;
}

const hasVowel = (w) => [...w].some(isV);

/** First phoneme of a neighbouring lyric (null at a rest, a melisma note or anything unreadable). */
function firstPhoneOf(lyric) {
  if (typeof lyric !== 'string') return null;
  const s = normalize(lyric);
  if (!s || isSpecial(s)) return null;
  const words = lyricWords(stripToneSuffix(stripLangTag(s)));
  if (!words.length) return null;
  const ph = convertWord(words[0], { final: false });
  return ph[0] || null;
}

const EXT_RE = /^(?:-+|\+[~*]?|\+\d+|~+|～|ー)$/;
const REST_SET = new Set(['r', 'sil', 'pau', 'sp', 'rest']);
const BREATH_SET = new Set(['br', 'breath', 'ap', '息']);
function isSpecial(s) {
  const lo = s.toLowerCase();
  return EXT_RE.test(s) || REST_SET.has(lo) || BREATH_SET.has(lo);
}

// ---------------------------------------------------------------------------------------------------------
// Public API

/**
 * Convert one note lyric (a word, a few words, romanized Russian or digits) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx) {
  try {
    return phonemizeImpl(lyric, ctx && typeof ctx === 'object' ? ctx : {});
  } catch {
    return { phonemes: [] };
  }
}

function phonemizeImpl(lyric, ctx) {
  if (lyric == null || typeof lyric === 'object') return { phonemes: [] };
  let s = normalize(lyric).replace(DASH_RE, ' ');
  if (!s) return { phonemes: [] };
  if (EXT_RE.test(s)) return { phonemes: [], extension: true };
  const lo = s.toLowerCase();
  if (BREATH_SET.has(lo)) return { phonemes: ['br'] };
  if (REST_SET.has(lo)) return { phonemes: ['sil'] };
  s = stripToneSuffix(stripLangTag(s)).trim();
  // "до-" (Synthesizer V style syllable note): the word continues on the next note, so no final devoicing
  const continues = /[\p{L}\p{M}]-+$/u.test(s);
  const words = lyricWords(s);
  if (!words.length) return { phonemes: [] };
  // и after a hard preposition is ы: в игре, из истории
  for (let i = 1; i < words.length; i++) {
    if (PROCLITIC.has(words[i - 1].w) && words[i].w[0] === 'и') words[i] = { ...words[i], w: 'ы' + words[i].w.slice(1) };
  }
  const nextFirst = continues ? null : firstPhoneOf(ctx.next);
  const converted = [];
  for (let i = words.length - 1; i >= 0; i--) {
    const isLast = i === words.length - 1;
    const next = isLast ? nextFirst : converted[0]?.ph[0] ?? null;
    const ph = convertWord(words[i], {
      next,
      final: !(isLast && continues),
      // a preposition leans on the next word (in this lyric or the next note); "под" alone is devoiced
      proclitic: PROCLITIC.has(words[i].w) && (!isLast || next !== null || !hasVowel(words[i].w)),
    });
    converted.unshift({ ph, vowel: hasVowel(words[i].w) });
  }
  // syllables per word; vowel-less words (в, к, с) lean on the next word (or the previous one at the end)
  const groups = [];
  let carry = [];
  for (const c of converted) {
    if (!c.ph.length) continue;
    if (!c.vowel) { carry.push(...c.ph); continue; }
    const syl = syllabify(c.ph);
    if (carry.length) { syl[0] = [...carry, ...syl[0]]; carry = []; }
    groups.push(...syl);
  }
  if (carry.length) {
    if (groups.length) groups[groups.length - 1].push(...carry);
    else groups.push(carry);
  }
  const phonemes = groups.flat();
  if (!phonemes.length) return { phonemes: [] };
  const out = { phonemes };
  if (groups.length > 1) out.syllables = groups;
  return out;
}

const SPLIT_PUNCT_RE = /^[.,!?;:"«»„“”‚()[\]{}<>/\\|*_~^…¡¿]+|[.,!?;:"«»„“”‚()[\]{}<>/\\|*_~^…¡¿]+$/g;
const SPECIAL_TOKEN_RE = /^(?:-+|\+[~*]?|\+\d+|R|r|sil|pau|SP|AP|br|breath|[~～ー])$/;
const LONE_CONS_RE = /^[вксжбВКСЖБvksVKS]$/;

/**
 * Split pasted Russian text into one lyric per note: whole words; "до-ро-га" -> ['дорога', '-', '-']
 * (pass { extension: '+' } for '+' notes); vowel-less prepositions join the next word ("в лесу").
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts) {
  try {
    const ext = opts && opts.extension === '+' ? '+' : '-';
    const src = normalize(text).replace(DASH_RE, ' ');
    const out = [];
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    let pendingPrep = null;
    const push = (t) => {
      if (pendingPrep) { out.push(pendingPrep + ' ' + t); pendingPrep = null; } else out.push(t);
    };
    while ((m = re.exec(src))) {
      let tok = m[0];
      if (tok.includes('[') || SPECIAL_TOKEN_RE.test(tok) || /^\.[A-Za-z]/.test(tok) || /^[a-z]{2,3}:\S/i.test(tok)) {
        if (pendingPrep) { out.push(pendingPrep); pendingPrep = null; }
        out.push(/^-+$/.test(tok) ? '-' : tok);
        continue;
      }
      tok = tok.replace(SPLIT_PUNCT_RE, '');
      tok = tok.replace(/^'+/, '');
      // a trailing apostrophe is a romanized soft sign (zhizn'); otherwise it is a quote
      if (/'$/.test(tok) && !/[b-df-hj-np-tv-z]'$/i.test(tok)) tok = tok.replace(/'+$/, '');
      tok = tok.replace(/^-+|-+$/g, '').replace(SPLIT_PUNCT_RE, '');
      if (!tok || !/[\p{L}\d]/u.test(tok)) continue;
      if (LONE_CONS_RE.test(tok)) {
        if (pendingPrep) out.push(pendingPrep);
        pendingPrep = tok;
        continue;
      }
      const parts = tok.split(/-+/).filter(Boolean);
      if (parts.length > 1) {
        push(isParticleCompound(parts) ? parts.join('-') : parts.join(''));
        for (let i = 1; i < parts.length; i++) out.push(ext);
      } else {
        push(tok);
      }
    }
    if (pendingPrep) {
      if (out.length && !SPECIAL_TOKEN_RE.test(out[out.length - 1])) out[out.length - 1] += ' ' + pendingPrep;
      else out.push(pendingPrep);
    }
    return out;
  } catch {
    return [];
  }
}

/** Frequent romanized Russian words (none of them an English word). */
const ROMAN_COMMON = new Set(`ya ty ona ono oni vy menya tebya sebya lyublyu lyubov lyubit privet spasibo poka
pozhaluysta pozhalujsta kak chto gde kogda pochemu khorosho horosho ochen zdes vsegda nikogda segodnya zavtra
vchera serdtse serdce dusha noch den zhizn mir svet zvezda nebo solntse veter dozhd sneg gorod doroga moy moya
moi tvoy tvoya toboy mne tebe davay nado mozhno nelzya budu byl byla bylo eto tak vot uzhe yeshche eshche opyat
snova vmeste odin odna dva tri chetyre pyat shest sem vosem devyat desyat net da ne nu vsyo vse vsem sichas
seychas teper potom tolko prosto ochen' zhizn' lyubov' noch' den' pust budet radost' schast'e schastye
krasivaya krasivyy milyy milaya rodnoy rodnaya devushka paren drug podruga mama papa babushka dedushka`.split(/\s+/).filter(Boolean));

function romanWordScore(w0) {
  const w = w0.replace(/^'+/, '');
  const bare = w.replace(/'+$/, '');
  if (!bare) return 0;
  if (ROMAN_COMMON.has(w) || ROMAN_COMMON.has(bare)) return 0.75;
  let sc = 0.15;
  if (/shch|zh|kh|[bdfgklmnprstvz]'|[bdfgklmnprstvz]y[aeuo]|^y[aeuo]|ts[aeoy]|[bdfgklmnprstvz]yy$|iy$|yy$|ost'?$|sk(?:iy|aya|oye|ikh)$|ovat|ivat|ayu$|yut$|ish'?$|'ye$/.test(w)) sc = 0.6;
  else if (/[bdfgklmnprstvz]y$|[bdfgklmnprstvz]y[bdfgklmnprstvz]|ov$|ev$/.test(w)) sc = 0.4;
  if (/th|wh|ph|ck|qu|ee|oo|ea|ou|aw|ow$|ing$|tion|igh|[wqx]|c(?!h)/.test(w)) sc = Math.min(sc, 0.05);
  if (/[^aeiouy']{5,}/.test(w) && !/shch|vstv/.test(w)) sc = Math.min(sc, 0.05);
  return sc;
}

/**
 * Likelihood (0..1) that a lyric is Russian: Cyrillic = 0.95 (1 with ы э ъ ё; less with letters of other
 * Cyrillic alphabets), romanized Russian 0.4 .. 0.75 by spelling patterns and a common-word list.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (lyric == null || typeof lyric === 'object') return 0;
    const s = stripLangTag(normalize(lyric));
    if (!s) return 0;
    if (/[぀-ヿ㐀-鿿가-힯ᄀ-ᇿ]/.test(s)) return 0;
    const cyr = (s.match(/[Ѐ-ӿ]/g) || []).length;
    if (cyr) {
      const lat = (s.match(/[A-Za-z]/g) || []).length;
      let v = /[ыэъёЫЭЪЁ]/.test(s) ? 1 : /[іїєґўІЇЄҐЎ]/.test(s) ? 0.4 : /[јљњћђџѕќѓЈЉЊЋЂЏЅЌЃ]/.test(s) ? 0.3 : 0.95;
      if (lat > cyr) v *= 0.5;
      return v;
    }
    const nfd = s.normalize('NFD');
    if (/[^\x00-\x7f́̈]/.test(nfd)) return 0.05;
    const words = nfd.replace(/[́̈]/g, '').toLowerCase().split(/[^a-z']+/).filter((x) => /[a-z]/.test(x));
    if (!words.length) return /\d/.test(s) ? 0.1 : 0;
    let total = 0;
    for (const w of words) total += romanWordScore(w);
    return Math.max(0, Math.min(1, total / words.length));
  } catch {
    return 0;
  }
}
