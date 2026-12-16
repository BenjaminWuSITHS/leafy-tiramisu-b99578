// (1.1.10) websing: copied from Cantora src/synth/phonemizers/th.js
// Thai phonemizer (rule-based G2P for singing): Thai script -> unified phoneme symbols (src/synth/phonemes.js).
//
// Thai is written without spaces between words, so the text is first cut into orthographic syllables:
//   [leading vowel เ แ โ ใ ไ] initial [cluster ร ล ว] [vowel signs ั ิ ี ึ ื ุ ู ็ / ะ า ำ / อ ว ย as vowels]
//   [tone mark ่ ้ ๊ ๋] [final consonant] [silent letters marked with ์]
// A consonant is a final when the letter after it does not give it a vowel; with no written vowel the inherent
// vowel is o in a closed syllable (คน = k_h o n) and a in an open one (สบาย = s a | b a y; ขนม = k_h a | n o m).
//
// Sounds
//   initials  ก k, ข ฃ ค ฅ ฆ k_h, ง ng, จ cy, ฉ ช ฌ cy_h, ซ ศ ษ ส s, ญ ย y, ฎ ด d, ฏ ต t, ฐ ฑ ฒ ถ ท ธ t_h,
//             ณ น n, บ b, ป p, ผ พ ภ p_h, ฝ ฟ f, ม m, ร dx, ล ฬ l, ว w, ห ฮ h, อ (no consonant)
//   clusters  กร กล กว ขร ขล ขว คร คล คว ตร ปร ปล พร พล ผล (+ loan บร บล ดร ฟร ฟล); ทร ศร สร ซร = s, จร = cy;
//             a leading ห (หน หม หล หว …) and อ in อย are silent
//   finals    k (ก ข ค ฆ), t (จ ช ซ ด ต ถ ท ธ ศ ษ ส ฎ ฏ ฐ ฑ ฒ …), p (บ ป พ ฟ ภ), n (น ณ ญ ร ล ฬ), ng, m, y, w
//   vowels    ะ ั า a, ิ ี i, ึ ื ux, ุ ู u, เ e, แ eh, โ o (and the inherent o), เาะ อ ao, เอ เิ ex, เีย i ax,
//             เือ ux ax, ัว / ว u ax, ำ a m, ใ ไ a y, เา a w, เย ex y, ฤ dx ux (กฤ = k dx i)
// Tones are computed from the consonant class, the tone mark and live / dead syllables and reported per
// syllable in result.tones (they do not change the phonemes): 1 mid, 2 low, 3 falling, 4 high, 5 rising.
// ๆ repeats the syllable before it; Thai and Arabic digits are spelled out (0 .. 999 999).

import { specialLyric, stripPrefix, result } from './latin-common.js';

export const meta = { id: 'th', name: 'Thai', native: 'ไทย' };

// ---------------------------------------------------------------------------------------------------------
// Letters

/** consonant -> [initial phonemes, final phoneme ('' = cannot end a syllable), class M / H / L] */
const CONS = {
  'ก': ['k', 'k', 'M'], 'ข': ['k_h', 'k', 'H'], 'ฃ': ['k_h', 'k', 'H'], 'ค': ['k_h', 'k', 'L'], 'ฅ': ['k_h', 'k', 'L'],
  'ฆ': ['k_h', 'k', 'L'], 'ง': ['ng', 'ng', 'L'], 'จ': ['cy', 't', 'M'], 'ฉ': ['cy_h', 't', 'H'], 'ช': ['cy_h', 't', 'L'],
  'ซ': ['s', 't', 'L'], 'ฌ': ['cy_h', 't', 'L'], 'ญ': ['y', 'n', 'L'], 'ฎ': ['d', 't', 'M'], 'ฏ': ['t', 't', 'M'],
  'ฐ': ['t_h', 't', 'H'], 'ฑ': ['t_h', 't', 'L'], 'ฒ': ['t_h', 't', 'L'], 'ณ': ['n', 'n', 'L'], 'ด': ['d', 't', 'M'],
  'ต': ['t', 't', 'M'], 'ถ': ['t_h', 't', 'H'], 'ท': ['t_h', 't', 'L'], 'ธ': ['t_h', 't', 'L'], 'น': ['n', 'n', 'L'],
  'บ': ['b', 'p', 'M'], 'ป': ['p', 'p', 'M'], 'ผ': ['p_h', 'p', 'H'], 'ฝ': ['f', 'p', 'H'], 'พ': ['p_h', 'p', 'L'],
  'ฟ': ['f', 'p', 'L'], 'ภ': ['p_h', 'p', 'L'], 'ม': ['m', 'm', 'L'], 'ย': ['y', 'y', 'L'], 'ร': ['dx', 'n', 'L'],
  'ล': ['l', 'n', 'L'], 'ว': ['w', 'w', 'L'], 'ศ': ['s', 't', 'H'], 'ษ': ['s', 't', 'H'], 'ส': ['s', 't', 'H'],
  'ห': ['h', '', 'H'], 'ฬ': ['l', 'n', 'L'], 'อ': ['', '', 'M'], 'ฮ': ['h', '', 'L'],
};
const isC = (ch) => !!ch && Object.prototype.hasOwnProperty.call(CONS, ch);
const LEADING = 'เแโใไ';
const TONE_MARKS = { '่': 'ek', '้': 'tho', '๊': 'tri', '๋': 'chat' };
const isTone = (ch) => !!ch && Object.prototype.hasOwnProperty.call(TONE_MARKS, ch);
const KARAN = '์';
const MAI_HAN = 'ั', TAIKHU = '็', SARA_A = 'ะ', SARA_AA = 'า', SARA_AM = 'ำ', LAKKHANGYAO = 'ๅ';
const UPPER = { 'ิ': ['i', true], 'ี': ['i', false], 'ึ': ['ux', true], 'ื': ['ux', false], 'ุ': ['u', true], 'ู': ['u', false] };
const isUpper = (ch) => !!ch && Object.prototype.hasOwnProperty.call(UPPER, ch);
const LOW_SONORANT = new Set(['ง', 'ญ', 'น', 'ม', 'ย', 'ร', 'ล', 'ว']);
const TRUE_CLUSTER = new Set(['กร', 'กล', 'กว', 'ขร', 'ขล', 'ขว', 'คร', 'คล', 'คว', 'ตร', 'ปร', 'ปล', 'พร', 'พล', 'ผล',
  'บร', 'บล', 'ดร', 'ฟร', 'ฟล']);
const FALSE_CLUSTER = { 'ทร': 's', 'ศร': 's', 'สร': 's', 'ซร': 's', 'จร': 'cy' };
const REPEAT = 'ๆ';
const THAI_RE = /[ก-ฺเ-๎๐-๙]/;

/** A mark that gives the consonant before it a vowel (or a tone mark that sits on it). */
const isAttached = (ch) => isUpper(ch) || isTone(ch) || ch === MAI_HAN || ch === TAIKHU || ch === SARA_A
  || ch === SARA_AA || ch === SARA_AM || ch === LAKKHANGYAO;

// ---------------------------------------------------------------------------------------------------------
// Numbers

const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

/**
 * Spell a run of digits in Thai (0 … 999 999; longer runs or leading zeros digit by digit).
 * @param {string|number} digits @returns {string} Thai text
 */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0E50)).replace(/\D/g, '');
  if (!s) return '';
  if (s.length > 6 || (s.length > 1 && s[0] === '0')) return [...s].map((d) => DIGITS[+d]).join('');
  const n = parseInt(s, 10);
  if (n === 0) return DIGITS[0];
  const ds = String(n).split('').map(Number).reverse();
  let out = '';
  for (let p = ds.length - 1; p >= 0; p--) {
    const d = ds[p];
    if (!d) continue;
    if (p === 1) out += (d === 1 ? '' : d === 2 ? 'ยี่' : DIGITS[d]) + PLACES[1];
    else if (p === 0) out += d === 1 && n > 10 ? 'เอ็ด' : DIGITS[d];
    else out += DIGITS[d] + PLACES[p];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Syllable parser

/**
 * @typedef {{ start: number, end: number, phonemes: string[], tone: number }} ThaiSyllable
 * While parsing a syllable also carries cls (M / H / L), mark (tone mark name), live, short and inherent (an open
 * syllable with the unwritten a); the tone is computed once the whole text is cut.
 */

/**
 * Does the consonant at j carry a vowel of its own (so it starts a syllable and is not a final)?
 * @param {string} s @param {number} j
 */
function opens(s, j) {
  if (!isC(s[j])) return false;
  const nx = s[j + 1];
  if (isAttached(nx)) return true;
  if (nx === 'อ' && !isAttached(s[j + 2]) && s[j] !== 'อ') return true; // พอ, ลอด: อ is the vowel ɔɔ
  if (nx === 'ร' && s[j + 2] === 'ร') return true; // กรรม
  // สวน: ว between two consonants is the vowel uə
  if (nx === 'ว' && !isAttached(s[j + 2]) && isC(s[j + 2]) && s[j + 3] !== KARAN && !opens(s, j + 2)) return true;
  const pair = s[j] + (nx || '');
  const lead = TRUE_CLUSTER.has(pair) || Object.prototype.hasOwnProperty.call(FALSE_CLUSTER, pair)
    || (s[j] === 'ห' && LOW_SONORANT.has(nx)) || pair === 'อย';
  if (lead && (isAttached(s[j + 2]) || s[j + 2] === 'อ')) return true; // ปลา, หมา, อย่า
  return false;
}

/**
 * Read an initial (with a leading ห / อ or a cluster) at i.
 * @returns {{ ph: string[], cls: string, next: number }}
 */
function readInitial(s, i) {
  const c1 = s[i], c2 = s[i + 1];
  const [ph1, , cls1] = CONS[c1];
  if (isC(c2)) {
    const pair = c1 + c2;
    const afterLeading = LEADING.includes(s[i - 1] || '');
    const vowelAfter = isAttached(s[i + 2]) || s[i + 2] === 'อ' || s[i + 2] === 'ว' || (isC(s[i + 2]) && !opens(s, i + 2))
      || !s[i + 2] || afterLeading;
    if (c1 === 'ห' && LOW_SONORANT.has(c2) && vowelAfter) return { ph: [CONS[c2][0]], cls: 'H', next: i + 2 };
    if (pair === 'อย' && vowelAfter) return { ph: ['y'], cls: 'M', next: i + 2 };
    if (Object.prototype.hasOwnProperty.call(FALSE_CLUSTER, pair) && (isAttached(s[i + 2]) || s[i + 2] === 'อ' || afterLeading)) {
      return { ph: [FALSE_CLUSTER[pair]], cls: cls1, next: i + 2 };
    }
    if (TRUE_CLUSTER.has(pair) && (isAttached(s[i + 2]) || s[i + 2] === 'อ' || afterLeading
      || (isC(s[i + 2]) && !opens(s, i + 2) && !isC(s[i + 3])))) {
      return { ph: [ph1, CONS[c2][0]], cls: cls1, next: i + 2 };
    }
  }
  return { ph: ph1 ? [ph1] : [], cls: cls1, next: i + 1, sonorant: LOW_SONORANT.has(c1) };
}

/** A consonant pair silenced together by ์ on its ร (จันทร์, ศาสตร์). */
const silentPair = (s, p) => isC(s[p]) && s[p + 1] === 'ร' && s[p + 2] === KARAN;

/** Skip silent letters at p: C์ and Cร์. @returns {number} */
function skipSilent(s, p) {
  for (;;) {
    if (isC(s[p]) && s[p + 1] === KARAN) { p += 2; continue; }
    if (silentPair(s, p)) { p += 3; continue; }
    if (isUpper(s[p]) && s[p + 1] === KARAN) { p += 2; continue; } // ธุ์ / ติ์ endings
    return p;
  }
}

/** Tone number (1 mid, 2 low, 3 falling, 4 high, 5 rising). */
function toneOf(cls, mark, live, short) {
  if (mark === 'ek') return cls === 'L' ? 3 : 2;
  if (mark === 'tho') return cls === 'L' ? 4 : 3;
  if (mark === 'tri') return 4;
  if (mark === 'chat') return 5;
  if (cls === 'M') return live ? 1 : 2;
  if (cls === 'H') return live ? 5 : 2;
  return live ? 1 : short ? 4 : 3;
}

/**
 * Cut Thai text into syllables.
 * @param {string} s Thai text (no spaces needed)
 * @returns {ThaiSyllable[]}
 */
export function syllables(s) {
  /** @type {ThaiSyllable[]} */
  const out = [];
  let i = 0;
  const n = s.length;
  let guard = 0;
  while (i < n && guard++ < 4 * n + 8) {
    const ch = s[i];
    if (ch === REPEAT) {
      const last = out[out.length - 1];
      if (last) out.push({ ...last, start: i, end: i + 1, phonemes: last.phonemes.slice(), repeat: true });
      i++;
      continue;
    }
    if (ch === 'ฤ' || ch === 'ฦ') {
      // ฤ after a consonant is ri (กฤษณ์, อังกฤษ = a ng | k dx i t), on its own rue
      const prev = out[out.length - 1];
      let e = i + 1;
      if (s[e] === LAKKHANGYAO) e++;
      if (prev && prev.inherent && prev.end === i && isC(s[i - 1])) {
        prev.phonemes = [...prev.phonemes.slice(0, -1), ch === 'ฤ' ? 'dx' : 'l', 'i'];
        const f = readFinal(s, e);
        if (f.fin) { prev.phonemes.push(f.fin); prev.live = ['m', 'n', 'ng', 'y', 'w'].includes(f.fin); e = f.next; }
        prev.end = e;
        prev.inherent = false;
      } else {
        out.push({ start: i, end: e, phonemes: [ch === 'ฤ' ? 'dx' : 'l', 'ux'], cls: 'L', mark: '', live: true, short: false });
      }
      i = e;
      continue;
    }
    if (LEADING.includes(ch) && isC(s[i + 1])) { i = leadingSyllable(s, i, out); continue; }
    if (isC(ch)) { i = consonantSyllable(s, i, out); continue; }
    i++; // stray mark, punctuation
  }
  // tones; a high / mid consonant with the unwritten a lends its class to a following low sonorant
  // (ขนม = k_h a 2 | n o m 5, สวัสดี = s a | w a t 2 | d i, ตลาด = t a | l a t 2)
  for (let k = 0; k < out.length; k++) {
    const x = out[k];
    if (x.repeat) continue;
    let cls = x.cls;
    const prev = out[k - 1];
    if (cls === 'L' && x.sonorant && prev && prev.inherent && prev.cls !== 'L' && prev.end === x.start) cls = prev.cls;
    x.tone = toneOf(cls, x.mark, x.live, x.short);
  }
  for (const x of out) {
    if (x.repeat) { const src = out[out.indexOf(x) - 1]; x.tone = src ? src.tone : 1; }
  }
  return out.map(({ start, end, phonemes, tone }) => ({ start, end, phonemes, tone }));
}

/**
 * Final consonant at p (if any) for a vowel that can be closed.
 * @returns {{ fin: string, next: number }}
 */
function readFinal(s, p) {
  p = skipSilent(s, p);
  const c = s[p];
  if (!isC(c) || opens(s, p) || !CONS[c][1]) return { fin: '', next: p };
  if (c === 'ร' && s[p + 1] === 'ร') return { fin: '', next: p };
  return { fin: CONS[c][1], next: skipSilent(s, p + 1) };
}

/**
 * Record a syllable. init.sonorant: the initial is one low sonorant letter (it can take the class of an
 * unwritten-a syllable before it).
 */
function push(out, start, end, init, vowel, fin, mark, short, inherent = false) {
  const tail = vowel[vowel.length - 1];
  const live = fin ? ['m', 'n', 'ng', 'y', 'w'].includes(fin) : !short || tail === 'y' || tail === 'w' || tail === 'm';
  const ph = [...init.ph, ...vowel];
  if (fin) ph.push(fin);
  out.push({ start, end, phonemes: ph, cls: init.cls, mark, live, short, inherent, sonorant: !!init.sonorant });
}

function markIn(s, a, b) {
  for (let k = a; k < b; k++) if (isTone(s[k])) return TONE_MARKS[s[k]];
  return '';
}

/** Syllable starting with a leading vowel เ แ โ ใ ไ at i. @returns {number} next index */
function leadingSyllable(s, i, out) {
  const lv = s[i];
  const init = readInitial(s, i + 1);
  let p = init.next;
  if (isTone(s[p])) p++;
  let vowel;
  let short = false;
  let closable = true;
  if (lv === 'ใ' || lv === 'ไ') {
    vowel = ['a', 'y'];
    closable = false;
    short = true;
    if (s[p] === 'ย' && !opens(s, p)) p++; // ไทย
  } else if (lv === 'เ') {
    if (s[p] === SARA_AA) {
      p++;
      if (s[p] === SARA_A) { p++; vowel = ['ao']; short = true; } else vowel = ['a', 'w'];
      closable = false;
    } else if (s[p] === 'ี') {
      p++;
      if (isTone(s[p])) p++;
      if (s[p] === 'ย') p++;
      vowel = ['i', 'ax'];
      if (s[p] === SARA_A) { p++; short = true; closable = false; }
    } else if (s[p] === 'ื') {
      p++;
      if (isTone(s[p])) p++;
      if (s[p] === 'อ') p++;
      vowel = ['ux', 'ax'];
      if (s[p] === SARA_A) { p++; short = true; closable = false; }
    } else if (s[p] === 'อ') {
      p++;
      vowel = ['ex'];
      if (s[p] === SARA_A) { p++; short = true; }
      closable = false;
    } else if (s[p] === 'ิ') {
      p++;
      vowel = ['ex'];
    } else if (s[p] === TAIKHU) {
      p++;
      vowel = ['e'];
      short = true;
    } else if (s[p] === SARA_A) {
      p++;
      vowel = ['e'];
      short = true;
      closable = false;
    } else if (s[p] === 'ย' && !opens(s, p)) {
      p++;
      vowel = ['ex', 'y'];
      closable = false;
    } else {
      vowel = ['e'];
    }
  } else if (lv === 'แ') {
    vowel = ['eh'];
    if (s[p] === TAIKHU) { p++; short = true; } else if (s[p] === SARA_A) { p++; short = true; closable = false; }
  } else { // โ
    vowel = ['o'];
    if (s[p] === SARA_A) { p++; short = true; closable = false; }
  }
  if (isTone(s[p])) p++;
  let fin = '';
  if (closable) {
    const f = readFinal(s, p);
    fin = f.fin;
    p = f.next;
  } else {
    p = skipSilent(s, p);
  }
  // a short vowel with a final is still short (dead with k t p); a long vowel stays long
  push(out, i, p, init, vowel, fin, markIn(s, i, p), short);
  return p;
}

/** Syllable starting with a consonant at i. @returns {number} next index */
function consonantSyllable(s, i, out) {
  // a consonant silenced with ์ on its own (or a cluster before ์) belongs to nothing
  const silent = skipSilent(s, i);
  if (silent > i) return silent;
  const init = readInitial(s, i);
  let p = init.next;
  if (isTone(s[p])) p++;
  let vowel = null;
  let short = false;
  let closable = true;
  const c = s[p];
  if (s[i] === 'ก' && s[i + 1] === TAIKHU) { // ก็
    p = i + 2;
    if (isTone(s[p])) p++;
    push(out, i, p, { ph: ['k'], cls: 'M' }, ['ao'], '', 'tho', true);
    return p;
  }
  if (c === MAI_HAN) {
    p++;
    if (isTone(s[p])) p++;
    if (s[p] === 'ว') {
      p++;
      vowel = ['u', 'ax'];
      if (s[p] === SARA_A) { p++; short = true; closable = false; }
    } else {
      vowel = ['a'];
      short = true;
    }
  } else if (isUpper(c)) {
    const [v, sh] = UPPER[c];
    p++;
    if (isTone(s[p])) p++;
    vowel = [v];
    short = sh;
    if (c === 'ื' && s[p] === 'อ') { p++; closable = false; } // คือ, มือ
  } else if (c === SARA_AA) {
    p++;
    vowel = ['a'];
  } else if (c === SARA_A) {
    p++;
    vowel = ['a'];
    short = true;
    closable = false;
  } else if (c === SARA_AM) {
    p++;
    vowel = ['a', 'm'];
    short = true;
    closable = false;
  } else if (c === TAIKHU) {
    p++;
    vowel = ['ao'];
    short = true;
  } else if (c === 'อ' && !opens(s, p)) {
    p++;
    if (isTone(s[p])) p++;
    vowel = ['ao'];
  } else if (c === 'ว' && !isAttached(s[p + 1]) && (isC(s[p + 1]) || !s[p + 1]) && init.ph.length) {
    p++;
    vowel = ['u', 'ax']; // สวน, ควร, ด้วย
  } else if (c === 'ร' && s[p + 1] === 'ร') {
    p += 2;
    vowel = ['a'];
    short = true;
    const f = readFinal(s, p);
    const fin = f.fin || 'n';
    push(out, i, f.next, init, vowel, fin, markIn(s, i, f.next), short);
    return f.next;
  }
  if (isTone(s[p])) p++;
  if (vowel) {
    if (s[p] === LAKKHANGYAO) p++;
    let fin = '';
    if (closable) {
      const f = readFinal(s, p);
      fin = f.fin;
      p = f.next;
    } else {
      p = skipSilent(s, p);
    }
    push(out, i, p, init, vowel, fin, markIn(s, i, p), short);
    return p;
  }
  // no written vowel: count the bare consonants that follow
  const run = [];
  let q = p;
  while (isC(s[q]) && !opens(s, q) && s[q + 1] !== KARAN && !silentPair(s, q)) {
    run.push(q);
    q++;
  }
  const mark = markIn(s, i, p);
  if (run.length === 1 || (run.length >= 3)) {
    const fq = run[0];
    const fin = CONS[s[fq]][1];
    if (fin) {
      const end = run.length === 1 ? skipSilent(s, fq + 1) : fq + 1;
      push(out, i, end, init, ['o'], fin, mark, true);
      return end;
    }
  }
  // open syllable with the inherent a (สบาย, ขนม, ตลาด) or a lone consonant
  push(out, i, p, init, ['a'], '', mark, true, true);
  return p;
}

// ---------------------------------------------------------------------------------------------------------
// Public API

function prepare(text) {
  let s = stripPrefix(String(text ?? '').normalize('NFC'), ['th', 'tha']);
  s = s.replace(/[0-9๐-๙]+/g, (d) => spellNumber(d));
  return s;
}

/**
 * Convert one note's lyric (a Thai syllable, word or phrase; spaces optional) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], tones?: number[], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && !(typeof lyric === 'number' && Number.isFinite(lyric))) return { phonemes: [] };
    const special = specialLyric(lyric);
    if (special) return special;
    const s = prepare(String(lyric));
    if (!THAI_RE.test(s)) return { phonemes: [] };
    const syl = [];
    for (const part of s.split(/[^ก-๎๐-๙]+/)) if (part) syl.push(...syllables(part));
    const groups = syl.map((x) => x.phonemes).filter((g) => g.length);
    const res = result(groups);
    if (res.phonemes.length) res.tones = syl.filter((x) => x.phonemes.length).map((x) => x.tone);
    return res;
  } catch {
    return { phonemes: [] };
  }
}

/**
 * Split pasted Thai text into one lyric per note: one syllable per note (words written without spaces are cut
 * into syllables; ๆ becomes a note of its own that repeats the syllable before it). Rests, breaths, extension
 * marks, raw phonemes and Latin words are kept as they are.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  const out = [];
  try {
    if (typeof text !== 'string' && typeof text !== 'number') return out;
    const ext = opts && opts.extension === '+' ? '+' : '-';
    const src = String(text).normalize('NFC');
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    while ((m = re.exec(src))) {
      const tok = m[0];
      if (tok.includes('[') || /^(?:R|r|sil|pau|br|breath|SP|AP|\+[~*]?|\+\d+)$/.test(tok) || /^\.[A-Za-z]/.test(tok) || /^[A-Za-z]{2,3}:\S/.test(tok)) {
        out.push(tok);
        continue;
      }
      if (/^-+$/.test(tok)) { out.push(ext); continue; }
      // runs of Thai (cut into syllables) and of anything else (kept whole, punctuation dropped)
      for (const run of tok.match(/[ก-๎๐-๙]+|[^฀-๿]+/g) || []) {
        if (THAI_RE.test(run)) {
          const syl = syllables(run);
          if (!syl.length) { out.push(run); continue; }
          // letters between syllables (silent letters, stray marks) stay with the syllable before them
          const pieces = [];
          let k = 0;
          syl.forEach((x, j) => {
            const gap = run.slice(k, x.start);
            if (j === 0) pieces.push(gap + run.slice(x.start, x.end));
            else { pieces[pieces.length - 1] += gap; pieces.push(run.slice(x.start, x.end)); }
            k = x.end;
          });
          pieces[pieces.length - 1] += run.slice(k);
          out.push(...pieces);
        } else {
          const w = run.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
          if (w) out.push(w);
        }
      }
    }
  } catch {
    /* never throw on odd input */
  }
  return out;
}

/**
 * Likelihood (0..1) that a lyric is Thai: 1 for Thai script, 0 otherwise (index.js routes Thai script here).
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    return THAI_RE.test(String(lyric ?? '')) ? 1 : 0;
  } catch {
    return 0;
  }
}
