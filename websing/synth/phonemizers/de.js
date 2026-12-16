// (1.1.10) websing: copied from Cantora src/synth/phonemizers/de.js
// German phonemizer (G2P): German orthography -> unified phoneme symbols (src/synth/phonemes.js).
//
// Rule-based and tuned for singing: no stress marks, but vowel quality, consonant voicing and syllable
// boundaries are modelled carefully.
//
//   * vowels   long / short: a aa / a (singing diction: dark long a in "Vater", bright short a in "Mann"),
//              e e / eh, i i / ih, o o / ao, u u / uh; ä eh, ö oe, ü ue, y ue; ei ai ey ay -> ay, au aw,
//              eu äu -> oy, ie i, aa ee oo long. Length: doubled vowel, lengthening h, ß and open syllables are
//              long; double consonants, ck tz x ng nk sch pf dt and clusters are short; inflected forms keep
//              the stem length (lebt, sagt, Obst) and short exception lists cover the rest (Mond, Erde, Buch,
//              nach; das, mit, von …).
//   * schwa    every e outside the stressed (first) syllable of a stem -> ax (Liebe, leben, Himmel), the
//              prefixes be- ge- -> b ax / g ax; foreign -ent -enz and e before a double consonant stay eh.
//   * r        consonantal before a vowel: tap dx by default (ctx.rStyle 'tap' | 'trill' rr | 'approximant' r
//              | 'fricative' x). In the coda r is vocalised: -er -ern -ers -> ax (Vater = f aa | t ax), after an
//              open vowel an ax off-glide (warm = v a ax m, Herz = h eh ax ts, war = v aa ax). After a close or
//              mid vowel the engine would sing the ax as the main vowel, so there it stays a light tap
//              (mir = m i dx, der = d e dx). ctx.vocalizeR = false keeps every r consonantal.
//   * ch       hy after front vowels, consonants and in -chen (ich, Milch, Mädchen); x after a o u au (Bach,
//              Buch, auch); word-initial ch -> k before a o u l r (Chor, Christ), sh in French loans (Chef);
//              chs -> k s (sechs); -ig -> ih hy (König, ewig, Ewigkeit), but ih g before a vowel (Könige).
//   * others   sch sh, tsch ch, dsch jh, sp / st at a stem start sh p / sh t (Spiel, verstehen; Fenster keeps
//              s t), s before a vowel z (Sonne, Rose, unser) but s after voiceless consonants, z / tz ts, v f
//              (v in loans and between vowels: Vase, Klavier), w v, j y, qu k v, ß / ss s, pf p f, ph f, th t,
//              ng ng, nk ng k, x k s, c ts / k, -tion ts y o n; final devoicing b d g -> p t k at the end of a
//              morpheme and before obstruents (Tag, Hund, lebt, Handarbeit; Handlung keeps d).
//   * morphology  inseparable (be ge er ver zer ent emp miss un ur) and separable prefixes (ab an auf aus bei
//              ein mit nach vor zu …) and common compound heads (…stern …licht …zeit …lied) are split off
//              so that stems get their own stress, sp / st and syllable boundaries (Morgen|stern, ver|stehen).
//
// Syllables: one per vowel nucleus; a single consonant goes to the next syllable (Son|ne, la|chen), clusters
// keep a valid German onset (Fens|ter, Ap|fel, Ad|ler), ng stays in the coda (sin|gen), morpheme boundaries
// win (ver|ein). Multi-word lyrics are phonemized word by word. Digits are spelled out (21 = ein und zwanzig).

import { isPhoneme } from '../phonemes.js';

export const meta = { id: 'de', name: 'German', native: 'Deutsch' };

// ---------------------------------------------------------------------------------------------------------
// Text helpers

const APOS_RE = /[‘’‛ʼ´`′]/g;
const DQUOTE_RE = /[“”„‟«»‹›]/g;
const HYPHEN_RE = /[‐‑‒–−]/g;
const DASH_RE = /[—―…]/g;
const WORD_SPLIT_RE = /[^0-9a-zA-ZÀ-ÖØ-öø-ɏẞ']+/;
const OTHER_SCRIPT_RE = /[Ͱ-ϿЀ-ԯ֐-ۿ฀-๿ᄀ-ᇿ぀-ヿ㄰-㆏㐀-鿿가-힯豈-﫿]/;

function norm(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ')
    .replace(APOS_RE, "'")
    .replace(HYPHEN_RE, '-');
}

const stripLangTag = (s) => s.replace(/^de:(?=\S)/i, '');

// letters of other alphabets folded to the closest German spelling
const FOLD = {
  'á': 'a', 'ã': 'a', 'å': 'o', 'æ': 'ä', 'œ': 'ö', 'ø': 'ö', 'í': 'i', 'ì': 'i', 'ó': 'o', 'ò': 'o', 'õ': 'o',
  'ú': 'u', 'ù': 'u', 'ç': 's', 'ñ': 'nj', 'ý': 'y', 'ÿ': 'y', 'š': 'sch', 'ž': 'sch', 'č': 'tsch', 'ć': 'tsch',
  'ł': 'l', 'ś': 's', 'ń': 'n', 'ź': 's', 'ż': 'sch', 'ő': 'ö', 'ű': 'ü', 'ğ': 'g', 'ş': 'sch', 'ı': 'i', 'đ': 'd',
  'ě': 'e', 'ř': 'r', 'ů': 'u', 'ť': 't', 'ď': 'd', 'ň': 'n', 'ą': 'a', 'ę': 'e', 'ā': 'a', 'ē': 'e', 'ī': 'i',
  'ō': 'o', 'ū': 'u', 'ð': 'd', 'þ': 't',
};
const KEEP_CHARS = 'abcdefghijklmnopqrstuvwxyzßäöüéèêëàâôîïû';

function prepWord(w) {
  let out = '';
  for (const ch of w.toLowerCase()) {
    if (KEEP_CHARS.includes(ch)) out += ch;
    else if (FOLD[ch]) out += FOLD[ch];
  }
  return out;
}

/** ASCII transliterations (fuer, schoen, Maedchen) -> umlauts, avoiding aktuell, Duett, Poet, Michael … */
function asciiUmlauts(w) {
  if (/[äöüß]/.test(w)) return w;
  return w
    .replace(/(^|[bcdfghjklmnprstvwxz])ue(?!ll|tt|l$|s?$)/g, '$1ü')
    .replace(/(^|[bcdfghjklmnrstvwxz])oe(?!l$|s?$)/g, '$1ö')
    .replace(/(^|[bcdfghjklmnprstvwxz])ae(?!l$|ro)/g, '$1ä');
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf',
  'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', 'zehn', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

/**
 * Spell a non-negative integer in German, as space-separated words ("ein und zwanzig", "zwei hundert drei").
 * Numbers of a million and more are read digit by digit.
 * @param {number} n @returns {string}
 */
export function numberToWords(n) {
  const v = Math.floor(Math.abs(Number(n)));
  if (!Number.isFinite(v)) return '';
  if (v < 20) return ONES[v];
  if (v < 100) {
    const o = v % 10;
    const t = Math.floor(v / 10);
    return o ? `${o === 1 ? 'ein' : ONES[o]} und ${TENS[t]}` : TENS[t];
  }
  if (v < 1000) {
    const h = Math.floor(v / 100);
    const r = v % 100;
    return `${h === 1 ? 'ein' : ONES[h]} hundert${r ? ' ' + numberToWords(r) : ''}`;
  }
  if (v < 1e6) {
    const th = Math.floor(v / 1000);
    const r = v % 1000;
    return `${th === 1 ? 'ein' : numberToWords(th)} tausend${r ? ' ' + numberToWords(r) : ''}`;
  }
  return String(v).split('').map((d) => ONES[+d]).join(' ');
}

function numberWords(digits) {
  if (digits.length > 7) return digits.split('').map((d) => ONES[+d]);
  return numberToWords(parseInt(digits, 10)).split(' ').filter(Boolean);
}

// ---------------------------------------------------------------------------------------------------------
// Tables

const VOWEL_CHARS = 'aeiouyäöüéèêëàâôîïû';
const isV = (c) => !!c && VOWEL_CHARS.includes(c);
const VOWEL_RE = /[aeiouyäöüéèêëàâôîïû]/;

const LONG = { a: 'aa', e: 'e', i: 'i', o: 'o', u: 'u' };
const SHORT = { a: 'a', e: 'eh', i: 'ih', o: 'ao', u: 'uh' };
const FIXED_VOWEL = { 'ä': 'eh', 'ö': 'oe', 'ü': 'ue', 'é': 'e', 'è': 'eh', 'ê': 'eh', 'à': 'a', 'â': 'a', 'ô': 'o', 'û': 'u' };
const DIGRAPH = {
  ie: 'i', ei: 'ay', ai: 'ay', ey: 'ay', ay: 'ay', eu: 'oy', 'äu': 'oy', oy: 'oy', au: 'aw',
  aa: 'aa', ee: 'e', oo: 'o', ou: 'u',
};
/** graphemes after which ch is the velar x */
const BACK = new Set(['a', 'aa', 'o', 'oo', 'u', 'au', 'ou', 'à', 'â', 'ô', 'û']);
/** vowels open enough for a vocalised-r off-glide (the engine sings the most open vowel of a cluster) */
const OPEN = new Set(['a', 'aa', 'eh', 'ao', 'ae', 'ah']);
const VOICELESS = new Set(['p', 't', 'k', 'f', 's', 'sh', 'x', 'hy', 'ts', 'ch', 'h']);
const DEVOICE = { b: 'p', d: 't', g: 'k' };
const SIMPLE = { b: 'b', d: 'd', f: 'f', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', t: 't' };
const DOUBLE = { b: 'b', d: 'd', f: 'f', g: 'g', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', r: 'R', t: 't', z: 'ts', c: 'k' };
const R_STYLES = { tap: 'dx', trill: 'rr', approximant: 'r', english: 'r', fricative: 'x', uvular: 'x' };

// stressed vowel + one final consonant that is short anyway (function words, loans)
const SHORT_MONO = new Set(('ab am an bin bis das des es hat hin im in man mit ob um von vom was zum ins plus bus job '
  + 'top pop hit fit chip jet chat chef').split(' '));
// stressed vowel long despite a following cluster (stem-initial match)
const LONG_CLUSTER_RE = /^(erde|erd|pferd|herd|wert|werd|schwert|erst|bart|art|zart|arzt|mond|trost|oster|kloster|husten|hust|papst|nebst|vogt|burt|barsch|quarz|krebs|obst|jagd|magd)/;
// stressed vowel long before ch
const LONG_CH_RE = /^(nach(?!t)|hoch|buch|tuch|such(?!t)|kuch|sprach(?!t)|brach(?!t)|stach|fluch|schmach|gemach)/;
// old spelling: short vowel before ß
const SHORT_ESZETT_RE = /^(daß|muß|mußt|wußt|laß|läß|iß|giß|wiß|miß|schluß|kuß|küß|fluß|flüß|haß|häß|riß|biß|naß|faß|paß|schloß|schuß|nuß|roß|prozeß)/;
// unstressed suffixes with a long vowel before a single final consonant
const LONG_SUFFIX_RE = /(?:sam|bar|los|sal|[^aeiouäöü]tum)$/;
const V_FOREIGN_RE = /^(vase|video|villa|vulkan|violin|viola|virus|viren|visum|vision|visit|vital|vitamin|vokal|vanill|veranda|vegan|vegetar|venus|ventil|version|vagabund|valentin|vatikan|venedig|vibr|viktor|virtu|visier|vulgär|volt|volumen|votum|vampir|varia|vene|verb$|verona|veteran|veto|viper|vize|vinyl)/;
const J_FOREIGN_RE = /^(job|jeans|jazz|jets?$|jack|joint|jogg|jungle|jury|jumbo|juice|jeep|jersey|jingle|jive|joke)/;
// diminutives where s and ch belong to different morphemes (Häus-chen)
const S_CHEN = new Set(['häuschen', 'mäuschen', 'röschen', 'höschen', 'bläschen', 'gläschen', 'näschen', 'häschen',
  'väschen', 'läuschen', 'gänschen', 'würstchen']);
const IE_GLIDE_RE = /^(famil|lil|lin|ital|fer|ser|stud|petersil|geran|zinn|begon|mater|prär|kastan|akaz|span|as|austral|brasil|ind|belg|kolumb|arab|asturi|kalifor)ie(n?)$/;

// prefixes: inseparable ones have a fixed pronunciation, separable ones are pronounced like stems
const C = (p) => ({ t: 'C', g: p, ph: [p] });
const V = (q) => ({ t: 'V', g: q, q, ph: [q] });
const RR = () => ({ t: 'C', g: 'r', ph: ['R'], r: true });
const FIXED_PREFIX = {
  be: [C('b'), V('ax')],
  ge: [C('g'), V('ax')],
  er: [V('eh'), RR()],
  ver: [C('f'), V('eh'), RR()],
  zer: [C('ts'), V('eh'), RR()],
  ent: [V('eh'), C('n'), C('t')],
  emp: [V('eh'), C('m'), C('p')],
  miss: [C('m'), V('ih'), C('s')],
  un: [V('uh'), C('n')],
  ur: [V('u'), RR()],
};
const VOWEL_START_OK = new Set(['er', 'ver', 'zer', 'ent', 'un', 'ur']);
const PREFIXES = [...Object.keys(FIXED_PREFIX), 'zusammen', 'zurück', 'entgegen', 'wieder', 'weiter', 'unter', 'über',
  'nieder', 'hinter', 'durch', 'vorbei', 'voraus', 'voran', 'vorüber', 'herbei', 'empor', 'fort', 'nach', 'auf',
  'aus', 'bei', 'dar', 'ein', 'her', 'hin', 'los', 'mit', 'vor', 'weg', 'ab', 'an', 'um', 'zu']
  .sort((a, b) => b.length - a.length);
const PREFIX_SET = new Set(PREFIXES);
const NO_SPLIT_RE = /^(unser|ander|unter[mn]?$|hering|herold|herzog|herbert|herz|herr|herbst|herde?n?$|herbe?$|hinder|berlin|erich|erika|erwin|union|univers|uniform|anis|ananas|genie|gelee|general|genre|geograf|geolog|abenteu)/;
// endings stripped before checking that the rest of a word after a prefix still contains a stem vowel
const ENDINGS = ['ungen', 'lichen', 'liche', 'schaft', 'heit', 'keit', 'nisse', 'ung', 'nis', 'lich', 'igen', 'ige',
  'ern', 'ers', 'ert', 'est', 'end', 'ens', 'ten', 'tet', 'ig', 'en', 'er', 'es', 'em', 'el', 'et', 'st', 'e', 'n',
  't', 's'];
// common last elements of compounds (consonant-initial, so the split is unambiguous)
const HEADS = ['schmerz', 'strahl', 'straße', 'sonne', 'stunde', 'himmel', 'garten', 'morgen', 'sommer', 'winter',
  'wunder', 'wasser', 'feuer', 'leben', 'regen', 'segen', 'wesen', 'vater', 'mutter', 'blume', 'vogel', 'kerze',
  'frühling', 'fenster', 'zimmer', 'schein', 'stern', 'licht', 'nacht', 'traum', 'baum', 'haus', 'hand', 'frau',
  'freund', 'glück', 'herz', 'welt', 'zeit', 'tag', 'land', 'lied', 'kind', 'mann', 'wind', 'wald', 'berg', 'see',
  'meer', 'weg', 'feld', 'bild', 'wort', 'stadt', 'stein', 'spiel', 'platz', 'bett', 'buch', 'brief', 'klang',
  'gesang', 'kuss', 'schlaf', 'werk', 'geist', 'gott', 'mut', 'sinn', 'flug', 'fahrt', 'zug', 'lust', 'luft',
  'kraft', 'blut', 'mond', 'schiff', 'tisch', 'kopf', 'fuß', 'mund', 'rose', 'blick', 'zehn', 'tür', 'dorf',
  'reich', 'schuh', 'kleid', 'brot', 'wein', 'bier'].sort((a, b) => b.length - a.length);
const HEAD_ENDINGS = ['', 'e', 'en', 'n', 's', 'es', 'er', 'ern', 'ens'];

// whole words the rules get wrong; syllables separated by |, R = consonantal r
const DICT = {
  abenteuer: 'aa | b ax n | t oy | ax',
  lebendig: 'l e | b eh n | d ih hy',
  berlin: 'b eh ax | l i n',
  hotel: 'h o | t eh l',
  musik: 'm u | z i k',
  hochzeit: 'h ao x | ts ay t',
  gebet: 'g ax | b e t',
  zuerst: 'ts u | e R s t',
  einander: 'ay | n a n | d ax',
  energie: 'e | n eh ax | g i',
  herein: 'h eh | R ay n',
  heraus: 'h eh | R aw s',
  herum: 'h eh | R uh m',
  herauf: 'h eh | R aw f',
  heran: 'h eh | R a n',
  darum: 'd a | R uh m',
  darauf: 'd a | R aw f',
  daran: 'd a | R a n',
  darin: 'd a | R ih n',
  warum: 'v a | R uh m',
  worauf: 'v o | R aw f',
  woran: 'v o | R a n',
  woher: 'v o | h e R',
  wohin: 'v o | h ih n',
  daher: 'd a | h e R',
  dahin: 'd a | h ih n',
  vorher: 'f o R | h e R',
  nachher: 'n aa x | h e R',
  hierher: 'h i R | h e R',
  bisher: 'b ih s | h e R',
  umher: 'uh m | h e R',
  mama: 'm a | m a',
  papa: 'p a | p a',
  okay: 'o | k ey',
  ok: 'o | k ey',
  chance: 'sh aa ng | s ax',
  genie: 'zh e | n i',
  michael: 'm ih | hy a | eh l',
  israel: 'ih s | R a | eh l',
  poet: 'p o | e t',
  hinein: 'h ih | n ay n',
  hinaus: 'h ih | n aw s',
  hinauf: 'h ih | n aw f',
  november: 'n o | v eh m | b ax',
  dezember: 'd e | ts eh m | b ax',
  september: 'z eh p | t eh m | b ax',
  silvester: 'z ih l | v eh s | t ax',
  konzert: 'k ao n | ts eh ax t',
  orchester: 'ao ax | k eh s | t ax',
  problem: 'p R o | b l e m',
  system: 'z ue s | t e m',
  universität: 'u | n i | v eh ax | z i | t eh t',
};

// ---------------------------------------------------------------------------------------------------------
// Morphological split

const DERIVATIONAL = new Set(['ungen', 'lichen', 'liche', 'schaft', 'heit', 'keit', 'nisse', 'ung', 'nis', 'lich']);
function stemHasVowel(rest) {
  for (const e of ENDINGS) {
    if (rest.length > e.length && rest.endsWith(e)) {
      const stem = rest.slice(0, -e.length);
      // ge-b-ung (Vergebung) has no stem vowel, but Sprung / Schwung are stems themselves
      if (DERIVATIONAL.has(e) && stem.length > 2) return true;
      return VOWEL_RE.test(stem);
    }
  }
  return VOWEL_RE.test(rest);
}

function matchPrefix(r) {
  if (NO_SPLIT_RE.test(r)) return null;
  for (const p of PREFIXES) {
    if (!r.startsWith(p)) continue;
    const rest = r.slice(p.length);
    if (rest.length < 3) continue;
    const vowelStart = isV(rest[0]) || rest[0] === '·';
    if (p === 'be' || p === 'ge') {
      if (vowelStart && !/^([aoäöü]|urteil|unruh|eil|ehr|ein)/.test(rest)) continue;
    } else if (p === 'emp') {
      if (rest[0] !== 'f') continue;
    } else if (VOWEL_START_OK.has(p)) {
      if (vowelStart && rest.length < 4) continue;
    } else if (vowelStart) continue;
    if (!stemHasVowel(rest)) continue;
    return p;
  }
  return null;
}

function matchHead(r) {
  for (const h of HEADS) {
    for (const e of HEAD_ENDINGS) {
      const full = h + e;
      if (r.length - full.length < 2 || !r.endsWith(full)) continue;
      const head = r.slice(0, r.length - full.length);
      // the first element needs a vowel and must not be a bare prefix (gestern, erleben, Beispiel)
      if (!VOWEL_RE.test(head) || PREFIX_SET.has(head)) continue;
      return full;
    }
  }
  return null;
}

/** word -> [{ text, fixed }] morphemes: prefixes, the stem (head of the compound), compound elements */
function splitWord(w) {
  let rest = w;
  const tail = [];
  for (let guard = 0; guard < 3 && rest.length > 3; guard++) {
    const h = matchHead(rest);
    if (!h) break;
    tail.unshift({ text: h, fixed: false });
    rest = rest.slice(0, rest.length - h.length);
  }
  const parts = [];
  for (let guard = 0; guard < 3; guard++) {
    const p = matchPrefix(rest);
    if (!p) break;
    parts.push({ text: p, fixed: !!FIXED_PREFIX[p] });
    rest = rest.slice(p.length);
  }
  if (rest) parts.push({ text: rest, fixed: false });
  parts.push(...tail);
  return parts;
}

function presub(w) {
  if (S_CHEN.has(w)) w = w.replace(/schen$/, 's·chen');
  // ĵ = i-glide (y) that keeps the syllable before it open: Familie, Ferien = f e | R y ax n
  w = w.replace(IE_GLIDE_RE, '$1ĵe$2');
  w = w.replace(/tion(en|s)?$/, 'zĵoon$1');                // Nation = n a | ts y o n
  w = w.replace(/sion(en|s)?$/, 'sĵoon$1');
  w = w.replace(/^(.{2,})eum$/, '$1é·um');                 // Museum
  w = w.replace(/^(.{2,})äum$/, '$1ä·um');                 // Jubiläum
  return w;
}

// ---------------------------------------------------------------------------------------------------------
// Grapheme scanner (one morpheme)

function scanVowel(s, i, u) {
  const c = s[i];
  const two = s.slice(i, i + 2);
  let g;
  let q = null;
  let len = 1;
  let long = false;
  if (s.startsWith('eau', i)) { g = 'eau'; q = 'o'; len = 3; } else if (DIGRAPH[two]) { g = two; q = DIGRAPH[two]; len = 2; } else if (FIXED_VOWEL[c]) { g = c; q = FIXED_VOWEL[c]; } else g = c === 'ë' ? 'e' : c === 'î' || c === 'ï' ? 'i' : c;
  let j = i + len;
  if (s[j] === 'h') {
    // lengthening h: silent before a consonant, at the end and before an unstressed e (gehen, Ruhe);
    // pronounced before a full vowel (Ahorn, Uhu, Freiheit)
    const n1 = s[j + 1];
    const n2 = s[j + 2];
    if (!n1 || n1 === '·' || !isV(n1) || (n1 === 'e' && n2 !== 'i' && n2 !== 'u' && n2 !== 'y')) { long = true; j++; }
  }
  u.push({ t: 'V', g, q, long });
  return j;
}

function chSound(s, i, pv) {
  if (i === 0 || !pv) {
    if (/^(chef|chance|champ|chanson|charm|chauffeur|chaise|chalet|chaussee|chic)/.test(s)) return 'sh';
    if (/^ch[aoulr]/.test(s)) return 'k';
    return 'hy';
  }
  if (pv.t === 'V') return BACK.has(pv.g) ? 'x' : 'hy';
  return 'hy';
}

function sSound(s, i, pv) {
  if (!isV(s[i + 1])) return 's';
  if (i === 0) return 'z';
  if (pv && pv.t === 'C') {
    const last = pv.ph[pv.ph.length - 1];
    if (VOICELESS.has(last) || DEVOICE[last]) return 's';
  }
  return 'z';
}

function vSound(s, i, info) {
  if (i === 0) return info.wordInitial && V_FOREIGN_RE.test(s) ? 'v' : 'f';
  if (!isV(s[i + 1])) return 'f';
  if (/^(von|vor|voll|viel|vater|väter|vogel|vögel|volk|vieh)/.test(s.slice(i))) return 'f';
  return 'v';
}

function scanConsonant(s, i, u, info) {
  const c = s[i];
  const next = s[i + 1];
  const pv = u[u.length - 1];
  const at = (str) => s.startsWith(str, i);
  const add = (len, g, ph, f) => { u.push({ t: 'C', g, ph, ...f }); return i + len; };
  if (at('tsch')) return add(4, 'tsch', ['ch'], { short: true });
  if (at('dsch')) return add(4, 'dsch', ['jh'], { short: true });
  if (at('sch')) return add(3, 'sch', ['sh'], { short: true });
  if (at('chs') && !(at('chst') && /(nä|hö)$/.test(s.slice(0, i)))) return add(3, 'chs', ['k', 's'], { short: true });
  if (at('ch')) return add(2, 'ch', [chSound(s, i, pv)], { ch: true });
  if (at('ck')) return add(2, 'ck', ['k'], { short: true });
  if (at('ph')) return add(2, 'ph', ['f']);
  if (at('th')) return i > 0 && /^th(eit|aus|of)/.test(s.slice(i)) ? add(1, 't', ['t']) : add(2, 'th', ['t']);
  if (i === 0 && at('rh')) return add(2, 'rh', ['R'], { r: true });
  if (at('dt')) return add(2, 'dt', ['t'], { short: true });
  if (at('tz')) return add(2, 'tz', ['ts'], { short: true });
  if (at('ts')) return add(2, 'ts', ['ts']);
  if (at('pf')) return add(2, 'pf', ['p', 'f'], { short: true });
  if (at('qu')) return add(2, 'qu', ['k', 'v']);
  if (at('ng')) return add(2, 'ng', ['ng'], { short: true });
  if (at('nk')) return add(2, 'nk', ['ng', 'k'], { short: true });
  if (at('ss')) return add(2, 'ss', ['s'], { short: true });
  if (c === 'ß') return add(1, 'ß', ['s'], { eszett: true });
  if (c === 's' && i === 0 && (next === 'p' || next === 't')) return add(1, 's', ['sh']);
  if (next === c && DOUBLE[c]) return add(2, c + c, [DOUBLE[c]], { short: true, double: true, r: c === 'r' });
  switch (c) {
    case 'x': return add(1, 'x', ['k', 's'], { short: true });
    case 'z': return add(1, 'z', ['ts']);
    case 'c': return add(1, 'c', [/[eiäöy]/.test(next || '') ? 'ts' : 'k']);
    case 'v': return add(1, 'v', [vSound(s, i, info)]);
    case 'w': return add(1, 'w', ['v']);
    case 'j': return add(1, 'j', [i === 0 && info.wordInitial && J_FOREIGN_RE.test(s) ? 'jh' : 'y']);
    case 'y': return add(1, 'y', ['y']);
    case 's': return add(1, 's', [sSound(s, i, pv)]);
    case 'h': return add(1, 'h', ['h']);
    case 'q': return add(1, 'q', ['k']);
    case 'r': return add(1, 'r', ['R'], { r: true });
    case 'g':
      // -ig: ih hy (König, ewig, Ewigkeit), ih g before a vowel (Könige), ih k before -lich (königlich)
      if (pv && pv.t === 'V' && pv.g === 'i' && !isV(next) && next !== 'l' && next !== 'r' && next !== 'n' && next !== '·') {
        return add(1, 'g', ['hy'], { ig: true });
      }
      return add(1, 'g', ['g'], { devoice: /^(lich|ling|lein|nis)/.test(s.slice(i + 1)) });
    case 'b':
    case 'd':
      return add(1, c, [c], { devoice: /^(lich|ling|lein|nis)/.test(s.slice(i + 1)) });
    default:
      return SIMPLE[c] ? add(1, c, [SIMPLE[c]]) : i + 1;
  }
}

function scanPart(s, info) {
  const u = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '·') { i++; continue; }
    if (c === 'ĵ') { u.push({ t: 'C', g: 'j', ph: ['y'], glide: true }); i++; continue; }
    if (c === 'y' && isV(s[i + 1]) && (i === 0 || !isV(s[i - 1]))) { u.push(C('y')); i++; continue; }
    i = isV(c) ? scanVowel(s, i, u) : scanConsonant(s, i, u, info);
  }
  return u;
}

// ---------------------------------------------------------------------------------------------------------
// Vowel quality

function isShortMono(text, info) {
  if (SHORT_MONO.has(text)) return true;
  // "weg" (away) is short, the noun "Weg" (path) and compound heads (Heimweg) are long
  return text === 'weg' && !info.cap && info.partIndex === 0;
}

function inflectedLong(cons, last) {
  const c0 = cons[0];
  if (!DEVOICE[c0.g] || c0.double) return false;
  const rest = cons.slice(1);
  // lebt, sagst, gibt, Obst, Jagd
  if (rest.length <= 2 && rest.every((x) => x.g === 't' || x.g === 's' || x.g === 'd')) return true;
  // Adler, Zebra, regnen
  return rest.length === 1 && !last && (rest[0].g === 'l' || rest[0].g === 'n' || !!rest[0].r);
}

function vowelQuality(v, c) {
  const b = v.g;
  if (b === 'y') return c.last && !c.cons.length && c.index > 0 ? 'i' : 'ue';
  if (!LONG[b]) return 'ax';
  if (v.long) return LONG[b];
  if (c.cons.some((x) => x.glide)) {
    // the vowel before consonant + i-glide carries the stress and stays long (Familie, Ferien, Italien)
    const real = c.cons.filter((x) => !x.glide);
    if (real.length <= 1 && !(real[0] && real[0].short)) return LONG[b];
    c = { ...c, cons: real };
  }
  const c0 = c.cons[0];
  if (b === 'e' && !c.stressed) {
    if (c0 && c0.double) return 'eh';                                          // Kapelle, Adresse
    if (c.last && /^(nt|nz)$/.test(c.cons.map((x) => x.g).join(''))) return 'eh'; // Moment, Tendenz
    return 'ax';
  }
  let long;
  if (!c0) long = !(b === 'i' && !c.stressed && !c.last);
  else if (c0.eszett) long = !SHORT_ESZETT_RE.test(c.text);
  else if (c0.short) long = false;
  else if (c0.ch) long = c.stressed && LONG_CH_RE.test(c.text);
  else if (c.cons.length === 1) {
    if (!c.last) long = c.stressed || b !== 'i';                                 // open syllable
    else if (c.stressed) long = !isShortMono(c.text, c.info);                    // Tag, gut, schon vs. das, mit
    else long = !!c0.r || LONG_SUFFIX_RE.test(c.text);                           // Natur, einsam vs. Monat, König
  } else {
    long = c.stressed && (LONG_CLUSTER_RE.test(c.text) || inflectedLong(c.cons, c.last));
  }
  return long ? LONG[b] : SHORT[b];
}

function stemUnits(text, info) {
  const u = scanPart(text, info);
  const vi = [];
  u.forEach((x, k) => { if (x.t === 'V') vi.push(k); });
  vi.forEach((idx, k) => {
    const v = u[idx];
    const nextIdx = k + 1 < vi.length ? vi[k + 1] : u.length;
    const q = v.q || vowelQuality(v, {
      stressed: k === 0, cons: u.slice(idx + 1, nextIdx), last: k === vi.length - 1, index: k, text, info,
    });
    v.ph = [q];
  });
  return u;
}

// ---------------------------------------------------------------------------------------------------------
// Word passes: r, final devoicing, degemination, syllables

function resolveR(items, vocalize) {
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (it.t !== 'C' || !it.r) continue;
    const nx = items[k + 1];
    if (nx && nx.part === it.part && (nx.t === 'V' || nx.glide)) continue;   // onset r
    const pv = items[k - 1];
    if (!vocalize || !pv || pv.t !== 'V' || pv.part !== it.part) continue;
    const last = pv.ph[pv.ph.length - 1];
    if (last === 'ax') it.drop = true;                         // -er = ax
    else if (OPEN.has(last)) { pv.ph = [...pv.ph, 'ax']; it.drop = true; }
  }
}

function devoice(items) {
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (it.t !== 'C' || it.ph.length !== 1 || !DEVOICE[it.ph[0]]) continue;
    let nx = items[k + 1];
    let j = k + 1;
    while (nx && nx.drop) nx = items[++j];
    let dv = !!it.devoice;
    if (!nx || nx.part !== it.part) dv = true;
    else if (nx.t === 'C' && !['l', 'R', 'n', 'y'].includes(nx.ph[0])) dv = true;
    if (dv) it.ph = [DEVOICE[it.ph[0]]];
  }
}

function degeminate(items) {
  for (let k = 0; k + 1 < items.length; k++) {
    const a = items[k];
    const b = items[k + 1];
    if (a.t === 'C' && b.t === 'C' && !a.drop && a.part !== b.part && a.ph.length === 1 && a.ph[0] === b.ph[0]) a.drop = true;
  }
}

const ONSETS = new Set(['ts v', 'k v', 'k n', 'g n', 'sh p R', 'sh t R', 'sh p l', 'p f R', 'p f l']);
for (const a of ['p', 'b', 't', 'd', 'k', 'g', 'f', 'v']) {
  for (const b of ['l', 'R']) if (!((a === 't' || a === 'd') && b === 'l')) ONSETS.add(a + ' ' + b);
}
for (const b of ['p', 't', 'm', 'n', 'l', 'v', 'R']) ONSETS.add('sh ' + b);
for (const a of ['l', 'n', 'R', 'd', 't', 'z', 's', 'ts', 'm', 'b', 'p', 'k', 'g', 'f', 'v', 'sh']) ONSETS.add(a + ' y');
const NO_ONSET = new Set(['ng', 'q', 'cl']);

function validOnset(seq) {
  if (seq.length === 1) return !NO_ONSET.has(seq[0]);
  return ONSETS.has(seq.join(' '));
}

/** flat items [{ v, ph, part }] -> syllables (phoneme arrays) */
function syllabify(items) {
  const nuc = [];
  items.forEach((it, k) => { if (it.v) nuc.push(k); });
  const phs = (list) => list.flatMap((it) => (it.v ? it.ph : [it.ph]));
  if (!nuc.length) return items.length ? [phs(items)] : [];
  const out = [];
  let start = 0;
  for (let j = 0; j < nuc.length; j++) {
    let end = items.length;
    if (j < nuc.length - 1) {
      const a = nuc[j];
      const b = nuc[j + 1];
      end = -1;
      for (let k = a + 1; k <= b; k++) if (items[k].part !== items[k - 1].part) end = k;   // morpheme boundary
      if (end < 0) {
        const cons = items.slice(a + 1, b).map((it) => it.ph);
        let m = Math.min(3, cons.length);
        while (m > 0 && !validOnset(cons.slice(cons.length - m))) m--;
        end = b - m;
      }
    }
    out.push(phs(items.slice(start, end)));
    start = end;
  }
  return out.filter((s) => s.length);
}

function wordSyllables(word, cap, opts) {
  let w = asciiUmlauts(prepWord(word));
  if (!w) return [];
  const d = DICT[w];
  if (d) return d.split('|').map((s) => s.trim().split(/\s+/));
  w = presub(w);
  const parts = splitWord(w);
  const items = [];
  parts.forEach((p, pi) => {
    const units = p.fixed
      ? FIXED_PREFIX[p.text].map((x) => ({ ...x, ph: x.ph.slice() }))
      : stemUnits(p.text, { cap, wordInitial: pi === 0, partIndex: pi });
    for (const x of units) items.push({ ...x, part: pi });
  });
  resolveR(items, opts.vocalize);
  devoice(items);
  degeminate(items);
  const flat = [];
  for (const it of items) {
    if (it.drop) continue;
    if (it.t === 'V') flat.push({ v: true, ph: it.ph, part: it.part });
    else for (const p of it.ph) flat.push({ v: false, ph: p, part: it.part });
  }
  return syllabify(flat);
}

function toWords(s) {
  const out = [];
  for (let tok of s.split(WORD_SPLIT_RE)) {
    tok = tok.replace(/'/g, '');
    if (!tok) continue;
    for (const piece of tok.match(/\d+|\D+/g) || []) {
      if (/^\d+$/.test(piece)) for (const w of numberWords(piece)) out.push({ text: w, cap: false });
      else out.push({ text: piece, cap: /^[A-ZÄÖÜ]/.test(piece) });
    }
  }
  return out;
}

function options(ctx) {
  const style = ctx && typeof ctx.rStyle === 'string' ? ctx.rStyle.toLowerCase() : 'tap';
  return { r: R_STYLES[style] || 'dx', vocalize: !(ctx && ctx.vocalizeR === false) };
}

function specialLyric(lyric) {
  const raw = String(lyric ?? '').trim();
  if (/^(?:-+|\+[~*]?|\+\d+|~+)$/.test(raw)) return { phonemes: [], extension: true };
  if (/^(br|breath|AP)$/i.test(raw)) return { phonemes: ['br'] };
  if (/^(R|r|sil|pau|SP)$/.test(raw)) return { phonemes: ['sil'] };
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Public API

/**
 * Convert one note's German lyric (a word, a short phrase, digits) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, rStyle?: 'tap'|'trill'|'approximant'|'fricative', vocalizeR?: boolean }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][] }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    const special = specialLyric(lyric);
    if (special) return special;
    const opts = options(ctx);
    const s = stripLangTag(norm(lyric)).trim();
    if (!s) return { phonemes: [] };
    const syl = [];
    for (const w of toWords(s)) {
      for (const sy of wordSyllables(w.text, w.cap, opts)) {
        const mapped = sy.map((p) => (p === 'R' ? opts.r : p)).filter(isPhoneme);
        if (mapped.length) syl.push(mapped);
      }
    }
    const phonemes = syl.flat();
    if (!phonemes.length) return { phonemes: [] };
    const out = { phonemes };
    if (syl.length > 1) out.syllables = syl;
    return out;
  } catch {
    return { phonemes: [] };
  }
}

const EDGE_PUNCT_RE = /^[.,!?¡¿;:"()[\]{}<>/\\|*_~^]+|[.,!?¡¿;:"()[\]{}<>/\\|*_~^]+$/g;

/**
 * Split pasted German lyrics into one lyric per note: whole words; a hyphenated word ("Lie-be") becomes the
 * word plus one extension note per extra syllable (['Liebe', '-']), repeated syllables ("la-la") stay
 * separate notes. Special tokens (-, +, R, br, [phonemes], .raw) are kept.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  const out = [];
  try {
    const ext = opts && opts.extension === '+' ? '+' : '-';
    const src = norm(text).replace(DQUOTE_RE, '"').replace(DASH_RE, ' ');
    const re = /\S*\[[^\]]*\]\S*|[^\s/]+/g;
    let m;
    while ((m = re.exec(src))) {
      let tok = m[0];
      if (tok.includes('[')) { out.push(tok); continue; }
      if (/^(-+|\+[~*]?|\+\d+)$/.test(tok)) { out.push(tok.startsWith('-') ? '-' : tok); continue; }
      if (/^(R|r|sil|pau|br|breath|SP|AP)$/.test(tok)) { out.push(tok); continue; }
      if (/^\.[A-Za-z]/.test(tok) || /^[a-z]{2,3}:\S/i.test(tok)) { out.push(tok); continue; }
      tok = tok.replace(EDGE_PUNCT_RE, '');
      if (/^'.*'$/.test(tok) && tok.length > 2) tok = tok.slice(1, -1);   // 'quoted'
      tok = tok.replace(/^-+|-+$/g, '');
      if (!tok || !/[0-9A-Za-zÀ-ɏẞ]/.test(tok)) continue;
      const parts = tok.split('-').filter(Boolean);
      if (parts.length > 1) {
        const low = parts.map((p) => p.toLowerCase());
        if (low.every((p) => p === low[0])) out.push(...parts);
        else {
          out.push(parts.join(''));
          for (let k = 1; k < parts.length; k++) out.push(ext);
        }
      } else out.push(tok);
    }
  } catch {
    /* never throw: return what was split so far */
  }
  return out;
}

// common words unique to German (or nearly so)
const DE_STRONG = new Set(('ich nicht und auch noch doch schon nur sehr mehr wenn dann denn weil dass daß oder aber '
  + 'jetzt heute immer wieder niemals vielleicht wirklich warum wieso dort ganz alles nichts etwas jemand niemand mich '
  + 'dich sich mir dir wir ihr uns euch ist bist sind seid waren habe haben hast hatte kann kannst können willst '
  + 'wollen muss musst müssen soll sollst darf möchte wird werden wirst geht gehen komm komme kommt kommen sehen sieht '
  + 'weiß wissen sagen sagt machen macht lass lassen bleib bleiben einmal zusammen allein kein keine keinen einen '
  + 'einem einer eines eine ein der dem zum zur vom beim ins auf aus nach von vor zwischen unter über durch gegen ohne '
  + 'ja nein liebe lieben liebt herz herzen zeit leben welt nacht tage himmel sonne mond sterne stern traum träume '
  + 'augen hände schön ewig endlich gestern morgen abend freund freunde frau mann kinder licht dunkel feuer wasser '
  + 'regen schnee winter sommer frühling herbst lied lieder singen tanzen weinen lachen glück schmerz sehnsucht '
  + 'heimat ruhe stille seele gott engel wie wer wohin woher mein meine dein deine seine ihre unser euer sie mit '
  + 'gut gute neu alt klein groß bitte danke hallo tschüss wolke wolken regenbogen erinnerung erinnern schmetterling '
  + 'verloren verlieren vergessen leuchten scheinen strahlen träumen hoffen glauben spüren fühlen brennen warten '
  + 'halten suchen finden fliegen klingen sterben küssen laufen rennen gehören tausend hundert sturm welle wellen '
  + 'insel berge baum blume blumen erde flamme funken schatten stunde sekunde jahr jahre tod hoffnung glaube '
  + 'wahrheit lüge wunsch seele kopf lippen mund stimme worte freundin feind mädchen junge menschen leute stadt '
  + 'straße haus zuhause weg ziel reise zug meer wald vogel vögel ewigkeit freiheit dunkelheit zärtlich heimweh '
  + 'sterne stunden tränen träne lächeln lachen schweigen stille leise laut kalt warm wärme').split(' '));
// German words that are also words in English / Romance languages (scored lower so the fallback decides)
const DE_SHARED = new Set(('die was war will hand wind kind so in am an um des den hat bin mag sein wo da du es man '
  + 'also fast arm hell still bald rat gift tag rot alle nie bei hier rose plan elf er zu fallen strand minute angst '
  + 'finger hunger winter best kind').split(' '));
const EN_ONLY_RE = /th|wh|ph|gh|sh|c(?![hk])|y|oo|ea|ou|ow|aw|ew|[^l]ing$|ed$|ly$|tion/;

function wordScore(w) {
  if (w.includes('ß')) return 1;
  if (/[äöü]/.test(w)) return /g[üu][ei]/.test(w) && !/[äö]/.test(w) ? 0.35 : 0.95;   // Spanish güe / güi
  if (/[À-ßà-ÿĀ-ɏ]/.test(w)) return 0.05;               // other diacritics
  if (DE_STRONG.has(w)) return 0.95;
  if (DE_SHARED.has(w)) return 0.82;
  let sc = 0.3;
  if (/tsch/.test(w)) sc += 0.45;
  else if (/sch/.test(w)) sc += /sch[ie]/.test(w) && /[aio]$/.test(w) ? 0.1 : 0.4;   // Italian schiena
  if (/cht/.test(w)) sc += 0.35;
  if (/pf/.test(w)) sc += 0.3;
  if (/tz/.test(w)) sc += 0.3;
  if (/(ung|ungen|heit|keit|schaft|lich|chen|lein|isch|nis)$/.test(w)) sc += 0.3;
  if (/(ig|igt|igen)$/.test(w)) sc += 0.1;
  if (/[^aeiou]en$/.test(w)) sc += 0.2;
  if (/ei|eu|au|ie/.test(w)) sc += 0.1;
  if (/^(schm|schn|schl|schw|schr|kn|pf|zw)/.test(w)) sc += 0.1;
  if (/ling$/.test(w)) sc += 0.1;
  if (/ch/.test(w) && /[bcdfghjklmnpqrstvwxz]{4,}/.test(w)) sc += 0.1;     // Sternschnuppe, Nachtschicht
  if (w.length >= 7 && !EN_ONLY_RE.test(w)) sc += 0.1;
  if (w.length >= 6 && matchHead(w)) sc += 0.25;                             // Augenblick, Mondlicht
  if (/^(ge|be|ver|zer|ent)[bcdfghjklmnpqrstvwxz]/.test(w)) sc += 0.1;
  if (/^z[aeiouy]|^zw/.test(w)) sc += 0.15;
  if (/[aeiou]h[lmnr]/.test(w)) sc += 0.15;
  if (/w/.test(w)) sc += 0.05;
  if (/k/.test(w)) sc += 0.05;
  if (/th|wh|ph|gh/.test(w)) sc -= 0.25;
  if (/sh/.test(w) && !/sch/.test(w)) sc -= 0.3;
  if (/c(?![hk])/.test(w)) sc -= 0.25;
  if (/y/.test(w)) sc -= 0.15;
  if (/[aio]$/.test(w) && w.length > 2) sc -= 0.15;
  if (/(tion|zione|mente|ment|ous|eau|oux)$/.test(w)) sc -= 0.25;
  if (/[^l]ing$/.test(w)) sc -= 0.1;
  if (!/[aeiouy]/.test(w)) sc -= 0.2;
  return Math.max(0.02, Math.min(0.88, sc));
}

/**
 * Likelihood (0..1) that a lyric is German: umlauts / ß, common German words, German letter patterns.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    const s = stripLangTag(norm(lyric)).trim();
    if (!s) return 0;
    if (OTHER_SCRIPT_RE.test(s)) return 0;
    const words = s.toLowerCase().split(/[^a-zÀ-ÖØ-öø-ɏẞß']+/)
      .map((w) => w.replace(/'/g, ''))
      .filter((w) => /[a-zÀ-ɏ]/.test(w));
    if (!words.length) return /\d/.test(s) ? 0.2 : 0;
    let total = 0;
    for (const w of words) total += wordScore(w);
    return Math.max(0, Math.min(1, total / words.length));
  } catch {
    return 0;
  }
}
