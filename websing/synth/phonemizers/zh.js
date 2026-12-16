// (1.1.10) websing: copied from Cantora src/synth/phonemizers/zh.js
// Mandarin Chinese phonemizer (G2P): hanzi, Hanyu Pinyin, zhuyin (bopomofo) and Arabic numbers -> unified
// phoneme symbols (src/synth/phonemes.js).
//
// Accepted input (one or more syllables per note)
//   * hanzi, simplified or traditional: one syllable per character, read with the dictionary in zh-dict.js.
//     Polyphonic characters are resolved with the neighbouring characters of the same lyric AND of the
//     previous / next note (ctx.prev / ctx.next): 长 + 大 -> zhang, 银 + 行 -> hang, 慢慢 + 地 -> de.
//     Characters missing from the dictionary are guessed with the pinyin collation of Intl.Collator.
//     A trailing 儿 after a small set of words (哪儿 这儿 一点儿 玩儿 …) is r-colouring (erhua) of the same
//     syllable; elsewhere (女儿, 花儿, 儿子) it is its own syllable "er".
//   * pinyin with tone numbers (ni3 hao3, lv4, de5 / de0), tone marks (nǐ hǎo, lǜ) or no tones; ü written
//     as ü, v or u: ; syllables separated by spaces, apostrophes or hyphens, or run together (nihao,
//     Zhongguo, xi'an). Run-together pinyin is segmented by the orthographic rules (fewest syllables, a
//     syllable starting with a/o/e needs an apostrophe inside a word: "dangan" = dan gan, "xian" = xian).
//     Erhua spelling: nar, wanr, yidianr. Interjections: m, n, ng, hm, hng, ê.
//   * zhuyin: ㄋㄧˇ ㄏㄠˇ, ㄓ, ㄩㄝˋ …
//   * Arabic numbers are read in Chinese: 2 -> er, 15 -> shi wu, 2000 -> liang qian, 3.5 -> san dian wu
//   * punctuation is ignored; an unreadable lyric returns { phonemes: [] } (index.js then falls back)
//
// Mapping
//   initials: b p, p p_h, m m, f f, d t, t t_h, n n, l l, g k, k k_h, h x, j cy, q cy_h, x sy, zh tr,
//             ch tr_h, sh sr, r zr, z ts, c ts_h, s s; y / w are glides (y, w) or nothing (yi, wu, yu)
//   finals:   a a, o o (bo po mo fo -> w o), e ex, ê eh, ai ay, ei ey, ao aw, ou ow, an a n, en ax n,
//             ang aa ng, eng ax ng, ong u ng, er er, -i (after z c s zh ch sh r) ix, i i, ia y a, ie y eh,
//             iao y aw, iu y ow, ian y eh n, in i n, iang y aa ng, ing i ng, iong y u ng, u u, ua w a,
//             uo w o, uai w ay, ui w ey, uan w a n, un w ax n, uang w aa ng, ueng w ax ng, ü ue, üe ue eh,
//             üan ue eh n, ün ue n (u after j q x y is ü)
//   erhua:    the coda n / ng and the i offglide drop, then r-colouring: nar n a r, wanr w a r,
//             menr m er, shir sr er, jinr cy i er, huir x w er
// Tones are accepted and reported (result.tones) but do not change the phonemes.
//
// Extra result fields: pinyin (toneless syllables, 'v' = ü), tones (only when the input gave any),
// unknown (some characters could not be read), guessed (a reading came from the collation fallback).

import { pinyinOf, phraseReading, toSimplified, coreEntries } from './zh-dict.js';

export const meta = { id: 'zh', name: 'Chinese (Mandarin)', native: '中文' };

// ---------------------------------------------------------------------------------------------------------
// Pinyin tables

const INITIAL_PH = {
  b: 'p', p: 'p_h', m: 'm', f: 'f', d: 't', t: 't_h', n: 'n', l: 'l', g: 'k', k: 'k_h', h: 'x',
  j: 'cy', q: 'cy_h', x: 'sy', zh: 'tr', ch: 'tr_h', sh: 'sr', r: 'zr', z: 'ts', c: 'ts_h', s: 's',
};

/** Finals in their underlying spelling (after y / w / j q x rewriting). 'E' = ê, 'v' = ü. */
const FINAL_PH = {
  a: ['a'], o: ['o'], e: ['ex'], E: ['eh'], ai: ['ay'], ei: ['ey'], ao: ['aw'], ou: ['ow'],
  an: ['a', 'n'], en: ['ax', 'n'], ang: ['aa', 'ng'], eng: ['ax', 'ng'], ong: ['u', 'ng'], er: ['er'],
  i: ['i'], ia: ['y', 'a'], io: ['y', 'o'], ie: ['y', 'eh'], iao: ['y', 'aw'], iou: ['y', 'ow'], iu: ['y', 'ow'],
  ian: ['y', 'eh', 'n'], in: ['i', 'n'], iang: ['y', 'aa', 'ng'], ing: ['i', 'ng'], iong: ['y', 'u', 'ng'],
  u: ['u'], ua: ['w', 'a'], uo: ['w', 'o'], uai: ['w', 'ay'], uei: ['w', 'ey'], ui: ['w', 'ey'],
  uan: ['w', 'a', 'n'], uen: ['w', 'ax', 'n'], un: ['w', 'ax', 'n'], uang: ['w', 'aa', 'ng'], ueng: ['w', 'ax', 'ng'],
  v: ['ue'], ve: ['ue', 'eh'], van: ['ue', 'eh', 'n'], vn: ['ue', 'n'],
};

/** Syllabic nasals / interjections, accepted only as a whole word (never inside run-together pinyin). */
const INTERJECTION = { m: ['m'], n: ['n'], ng: ['ng'], hm: ['h', 'm'], hng: ['h', 'ng'] };

/** Every standard Hanyu Pinyin syllable (toneless, v = ü, E = ê). */
const VALID = new Set(`
a ai an ang ao
ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu
ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan
chuang chui chun chuo ci cong cou cu cuan cui cun cuo
da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo
e E ei en eng er
fa fan fang fei fen feng fiao fo fou fu
ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo
ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo
ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun
ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo
la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lun luo lv lve
ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu
na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nun nuo nv nve
o ou
pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu
qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun
ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo
sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan
shuang shui shun shuo si song sou su suan sui sun suo
ta tai tan tang tao te tei teng ti tian tiao tie ting tong tou tu tuan tui tun tuo
wa wai wan wang wei wen weng wo wu
xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun
ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun
za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua
zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo
`.split(/\s+/).filter(Boolean));

/** Common non-standard spellings -> standard syllable. */
const ALIAS = { lue: 'lve', nue: 'nve' };
for (const c of ['j', 'q', 'x', 'y']) {
  for (const f of ['', 'e', 'an', 'n']) ALIAS[c + 'v' + f] = c + 'u' + f; // jv -> ju, xve -> xue, yvan -> yuan
}

/** Standard spelling of a toneless syllable, or null when it is not pinyin. */
function canonical(s) {
  if (VALID.has(s)) return s;
  return ALIAS[s] || null;
}

const MAX_SYLLABLE = 6; // zhuang / chuang / shuang

/** Is this toneless syllable (or interjection) standard pinyin? */
export function isPinyinSyllable(s) {
  const t = String(s ?? '').toLowerCase().replace(/ü|u:/g, 'v');
  return !!canonical(t) || Object.prototype.hasOwnProperty.call(INTERJECTION, t);
}

/**
 * Phonemes of one toneless syllable in standard spelling ('v' = ü, 'E' = ê), or null.
 * @param {string} py @returns {string[]|null}
 */
function syllablePhonemes(py) {
  if (Object.prototype.hasOwnProperty.call(INTERJECTION, py)) return INTERJECTION[py].slice();
  let init = '';
  if (/^[zcs]h/.test(py)) init = py.slice(0, 2);
  else if (/^[bpmfdtnlgkhjqxrzcsyw]/.test(py)) init = py[0];
  let fin = py.slice(init.length);
  if (!fin) return null;
  if (init === 'y') {
    init = '';
    if (fin[0] === 'u' || fin[0] === 'v') fin = 'v' + fin.slice(1); // yu yue yuan yun
    else if (fin[0] !== 'i') fin = 'i' + fin; // ya ye yao you yan yang yong yo (yi yin ying unchanged)
  } else if (init === 'w') {
    init = '';
    if (fin !== 'u') fin = 'u' + fin; // wa wo wai wei wan wen wang weng (wu -> u)
  } else if (init === 'j' || init === 'q' || init === 'x') {
    if (fin[0] === 'u') fin = 'v' + fin.slice(1); // ju jue juan jun = ü
  } else if ((init === 'l' || init === 'n') && fin === 'ue') {
    fin = 've';
  }
  if (fin === 'i' && /^(?:z|c|s|zh|ch|sh|r)$/.test(init)) return [INITIAL_PH[init], 'ix'];
  if (fin === 'o' && /^[bpmf]$/.test(init)) fin = 'uo';
  const f = FINAL_PH[fin];
  if (!f) return null;
  return init ? [INITIAL_PH[init], ...f] : f.slice();
}

/**
 * Phonemes of one pinyin syllable as typed (tone digits / marks and ü spellings allowed), or null.
 * @param {string} syllable @returns {string[]|null}
 */
export function pinyinToPhonemes(syllable) {
  try {
    const r = parseLatinRun(norm(syllable).trim());
    if (!r.ok || r.syls.length !== 1) return null;
    return r.syls[0].ph.slice();
  } catch {
    return null;
  }
}

/**
 * Erhua: r-colour the end of a syllable.
 * @param {string[]} ph @returns {string[]}
 */
function rhotacize(ph) {
  const out = ph.slice();
  let dropped = false;
  const last = out[out.length - 1];
  if ((last === 'n' || last === 'ng') && out.length > 1) { out.pop(); dropped = true; }
  const i = out.length - 1;
  const v = out[i];
  if (v === 'er' || v === 'r' || v === 'm' || v === 'n' || v === 'ng') return out;
  if (v === 'ay') { out[i] = 'a'; out.push('r'); } else if (v === 'ey' || v === 'ax' || v === 'ix') out[i] = 'er';
  else if (v === 'i' || v === 'ue') out.push('er');
  else if (v === 'eh' && dropped) { out[i] = 'a'; out.push('r'); } else out.push('r');
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Pinyin parsing (letters with tone marks / digits -> syllables)

const TONE_MARK = { 0x304: 1, 0x301: 2, 0x30c: 3, 0x306: 3, 0x300: 4 };

/**
 * Lower-case a Latin run, read ü / u: / ê, and collect tone marks per letter.
 * @param {string} text @returns {{ letters: string, marks: number[], marked: number, strong: boolean }|null}
 */
function prepLatin(text) {
  let letters = '';
  const marks = [];
  let marked = 0;
  let strong = false;
  for (const ch of text.normalize('NFD')) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x300 && cp <= 0x36f) {
      if (!letters) return null;
      const lastCh = letters[letters.length - 1];
      if (cp === 0x308) {
        if (lastCh !== 'u' && lastCh !== 'v') return null; // ä ö ë are not pinyin
        letters = letters.slice(0, -1) + 'v';
        strong = true;
        continue;
      }
      if (cp === 0x302) {
        if (lastCh !== 'e') return null;
        letters = letters.slice(0, -1) + 'E';
        continue;
      }
      const t = TONE_MARK[cp];
      if (!t || !/[aeiouvEmn]/.test(lastCh)) return null; // cedilla, tilde … : not pinyin (ń ň ḿ: interjections)
      if (marks[marks.length - 1]) return null; // two marks on one vowel
      marks[marks.length - 1] = t;
      marked++;
      if (t === 1 || t === 3) strong = true;
      continue;
    }
    if (ch === ':') {
      if (letters[letters.length - 1] !== 'u') return null;
      letters = letters.slice(0, -1) + 'v';
      strong = true;
      continue;
    }
    if (ch === 'ŋ' || ch === 'Ŋ') { letters += 'ng'; marks.push(0, 0); continue; }
    const low = ch.toLowerCase();
    if (low.length !== 1 || low < 'a' || low > 'z') return null;
    letters += low;
    marks.push(0);
  }
  if (/v/.test(letters)) strong = true;
  return { letters, marks, marked, strong };
}

/**
 * Split run-together toneless letters into pinyin syllables (dynamic programming, see header).
 * @param {string} letters @param {number[]} marks
 * @returns {{ py: string, er: boolean, tone: number }[]|null}
 */
function segmentLetters(letters, marks) {
  const n = letters.length;
  if (!n) return null;
  if (Object.prototype.hasOwnProperty.call(INTERJECTION, letters)) {
    return [{ py: letters, er: false, tone: marks.find((m) => m) || 0 }];
  }
  const best = new Array(n + 1).fill(Infinity);
  const pick = new Array(n + 1);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    for (let len = Math.min(MAX_SYLLABLE, n - i); len >= 1; len--) {
      const c = canonical(letters.slice(i, i + len));
      if (!c) continue;
      for (let e = 0; e < 2; e++) {
        const er = e === 1;
        const end = i + len + e;
        if (end > n || best[end] === Infinity) continue;
        if (er && (letters[i + len] !== 'r' || c === 'er')) continue;
        let m = 0;
        for (let k = i; k < end; k++) if (marks[k]) m++;
        if (m > 1) continue;
        const cost = 1 + (i > 0 && /^[aoeE]/.test(c) ? 0.6 : 0) + (er ? 1.8 : 0) + best[end];
        if (cost < best[i]) { best[i] = cost; pick[i] = { c, er, end }; }
      }
    }
  }
  if (best[0] === Infinity) return null;
  const out = [];
  for (let i = 0; i < n;) {
    const p = pick[i];
    let tone = 0;
    for (let k = i; k < p.end; k++) if (marks[k]) tone = marks[k];
    out.push({ py: p.c, er: p.er, tone });
    i = p.end;
  }
  return out;
}

/**
 * Parse one Latin run (letters, tone marks, ':' and digits, no separators) as pinyin.
 * @param {string} run
 * @returns {{ syls: { py: string, ph: string[], tone: number }[], ok: boolean, marked: number, strong: boolean, digits: boolean }}
 */
function parseLatinRun(run) {
  const syls = [];
  let ok = true;
  let marked = 0;
  let strong = false;
  let digits = false;
  let afterLetters = false;
  const re = /([^0-9]+)|([0-9]+)/g;
  let m;
  while ((m = re.exec(run))) {
    if (m[1] != null) {
      afterLetters = true;
      const pr = prepLatin(m[1]);
      const seg = pr && segmentLetters(pr.letters, pr.marks);
      if (!seg) { ok = false; continue; }
      marked += pr.marked;
      strong = strong || pr.strong;
      for (const s of seg) {
        let ph = syllablePhonemes(s.py);
        if (!ph) { ok = false; continue; }
        if (s.er) ph = rhotacize(ph);
        syls.push({ py: s.py + (s.er ? 'r' : ''), ph, tone: s.tone });
      }
    } else {
      const d = m[2];
      if (afterLetters && d.length === 1 && d <= '5') {
        // tone number (0 = neutral, as in some romanisation tables)
        if (syls.length && ok) { syls[syls.length - 1].tone = d === '0' ? 5 : +d; digits = true; }
      } else {
        for (const py of numberSyllables(d)) syls.push({ py, ph: syllablePhonemes(py), tone: 0 });
      }
      afterLetters = false;
    }
  }
  return { syls, ok, marked, strong, digits };
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const DIGIT_PY = ['ling', 'yi', 'er', 'san', 'si', 'wu', 'liu', 'qi', 'ba', 'jiu'];

/** "2024" -> ['liang','qian','ling','er','shi','si'], "3.5" -> ['san','dian','wu']; long numbers digit by digit. */
function numberSyllables(str) {
  const [intPart, frac] = String(str).split('.');
  const out = intSyllables(intPart || '');
  if (frac) {
    if (!out.length) out.push('ling');
    out.push('dian');
    for (const c of frac) out.push(DIGIT_PY[+c]);
  }
  return out;
}

function intSyllables(d) {
  if (!d) return [];
  if (d.length > 8 || (d.length > 1 && d[0] === '0')) return Array.from(d, (c) => DIGIT_PY[+c]);
  const n = Number(d);
  if (n === 0) return ['ling'];
  if (n < 10000) return under10k(n, true, false);
  const hi = Math.floor(n / 10000);
  const lo = n % 10000;
  const out = under10k(hi, true, true);
  out.push('wan');
  if (lo) {
    if (lo < 1000) out.push('ling');
    out.push(...under10k(lo, false, false));
  }
  return out;
}

function under10k(n, top, beforeWan) {
  const out = [];
  const ds = [Math.floor(n / 1000), Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
  const units = ['qian', 'bai', 'shi', ''];
  let zero = false;
  for (let k = 0; k < 4; k++) {
    const dg = ds[k];
    if (!dg) { if (out.length) zero = true; continue; }
    if (zero) { out.push('ling'); zero = false; }
    if (k === 2 && dg === 1 && !out.length && top) { out.push('shi'); continue; } // 十, 十五 (not 一十)
    const liang = dg === 2 && !out.length && (k <= 1 || (k === 3 && beforeWan && n === 2));
    out.push(liang ? 'liang' : DIGIT_PY[dg]);
    if (units[k]) out.push(units[k]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Zhuyin (bopomofo)

const ZY_INIT = {
  'ㄅ': 'b', 'ㄆ': 'p', 'ㄇ': 'm', 'ㄈ': 'f', 'ㄉ': 'd', 'ㄊ': 't', 'ㄋ': 'n', 'ㄌ': 'l', 'ㄍ': 'g', 'ㄎ': 'k',
  'ㄏ': 'h', 'ㄐ': 'j', 'ㄑ': 'q', 'ㄒ': 'x', 'ㄓ': 'zh', 'ㄔ': 'ch', 'ㄕ': 'sh', 'ㄖ': 'r', 'ㄗ': 'z', 'ㄘ': 'c',
  'ㄙ': 's',
};
const ZY_MED = { 'ㄧ': 'i', 'ㄨ': 'u', 'ㄩ': 'v' };
const ZY_FIN = {
  'ㄚ': 'a', 'ㄛ': 'o', 'ㄜ': 'e', 'ㄝ': 'E', 'ㄞ': 'ai', 'ㄟ': 'ei', 'ㄠ': 'ao', 'ㄡ': 'ou', 'ㄢ': 'an', 'ㄣ': 'en',
  'ㄤ': 'ang', 'ㄥ': 'eng', 'ㄦ': 'er',
};
const ZY_TONE = { 'ˉ': 1, 'ˊ': 2, 'ˇ': 3, 'ˋ': 4, '˙': 5 };
const ZY_I = { '': 'i', a: 'ia', o: 'io', E: 'ie', ai: 'iai', ao: 'iao', ou: 'iu', an: 'ian', en: 'in', ang: 'iang', eng: 'ing' };
const ZY_U = { '': 'u', a: 'ua', o: 'uo', ai: 'uai', ei: 'ui', an: 'uan', en: 'un', ang: 'uang', eng: 'ong' };
const ZY_V = { '': 'v', E: 've', an: 'van', en: 'vn', eng: 'iong' };
const isZhuyinChar = (ch) => {
  const c = ch.codePointAt(0);
  return (c >= 0x3105 && c <= 0x312f) || (c >= 0x31a0 && c <= 0x31bf) || Object.prototype.hasOwnProperty.call(ZY_TONE, ch);
};

/** Pinyin spelling of a zhuyin syllable { I, M, F }, or null. */
function zySpell({ I, M, F }) {
  let py = null;
  if (!M && !F) py = /^(?:zh|ch|sh|r|z|c|s)$/.test(I) ? I + 'i' : null; // ㄓ = zhi
  else if (!I) {
    if (!M) py = F;
    else if (M === 'i') py = { '': 'yi', a: 'ya', o: 'yo', E: 'ye', ao: 'yao', ou: 'you', an: 'yan', en: 'yin', ang: 'yang', eng: 'ying' }[F];
    else if (M === 'u') py = { '': 'wu', a: 'wa', o: 'wo', ai: 'wai', ei: 'wei', an: 'wan', en: 'wen', ang: 'wang', eng: 'weng' }[F];
    else py = { '': 'yu', E: 'yue', an: 'yuan', en: 'yun', eng: 'yong' }[F];
  } else if (!M) py = I + F;
  else if (M === 'i') py = ZY_I[F] != null ? I + ZY_I[F] : null;
  else if (M === 'u') py = ZY_U[F] != null ? I + ZY_U[F] : null;
  else {
    const f = ZY_V[F];
    py = f == null ? null : I + (/^[jqx]$/.test(I) && f[0] === 'v' ? 'u' + f.slice(1) : f);
  }
  return py ? canonical(py) : null;
}

/**
 * Split a zhuyin run into syllables. The neutral-tone dot ˙ is read as a prefix (standard) unless it ends the run.
 * @param {string} run @returns {{ src: string, py: string|null, tone: number }[]}
 */
function parseZhuyin(run) {
  const chars = Array.from(run);
  const out = [];
  let cur = null;
  let pending = 0;
  let pendingSrc = '';
  const start = () => { cur = { I: '', M: '', F: '', src: pendingSrc, tone: pending }; pending = 0; pendingSrc = ''; };
  const flush = () => { if (cur) out.push({ src: cur.src, py: zySpell(cur), tone: cur.tone }); cur = null; };
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (Object.prototype.hasOwnProperty.call(ZY_TONE, ch)) {
      if (ch === '˙' && i < chars.length - 1) { flush(); pending = 5; pendingSrc = ch; continue; }
      if (cur) { cur.tone = ZY_TONE[ch]; cur.src += ch; flush(); }
      continue;
    }
    if (ZY_INIT[ch]) { flush(); start(); cur.I = ZY_INIT[ch]; cur.src += ch; continue; }
    if (ZY_MED[ch]) {
      if (!cur || cur.M || cur.F) { flush(); start(); }
      cur.M = ZY_MED[ch];
      cur.src += ch;
      continue;
    }
    if (ZY_FIN[ch]) {
      if (!cur || cur.F) { flush(); start(); }
      cur.F = ZY_FIN[ch];
      cur.src += ch;
    }
  }
  flush();
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Hanzi readings

const HAN_RE = /\p{Script=Han}/u;
const isHan = (ch) => HAN_RE.test(ch);
const ITERATION = new Set(['々', '〻']);
const SPECIAL_READING = { '〇': 'ling' };
/** Context characters on each side handed to phraseReading (the longest dictionary phrase has 4). */
const PHRASE_WINDOW = 5;

/** Characters that take a following 儿 as erhua (r-colouring of the same syllable) in one note. */
const ERHUA_BEFORE = new Set(Array.from('这那哪点会玩事味边块份劲空活样字词画个头伴门片圈盖根号今明昨些'));

/** Lazily built pinyin-collation fallback for characters missing from the dictionary. */
let guessData;
function buildGuess() {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.Collator !== 'function') return null;
    const col = new Intl.Collator('zh-u-co-pinyin');
    // the runtime must really sort by pinyin (a 阿 < ba 爸 < zuo 做), not by code point
    if (!(col.compare('阿', '爸') < 0 && col.compare('爸', '做') < 0 && col.compare('中', '安') > 0)) return null;
    const core = coreEntries();
    if (!Array.isArray(core) || core.length < 100) return null;
    const order = new Map();
    for (const [, py] of core) if (!order.has(py)) order.set(py, order.size);
    const sorted = core.slice().sort((a, b) => col.compare(a[0], b[0]));
    const o = (e) => order.get(e[1]);
    // drop characters the collator files under another reading than the dictionary default
    const list = sorted.filter((e, i) => (i === 0 || o(sorted[i - 1]) <= o(e)) && (i === sorted.length - 1 || o(e) <= o(sorted[i + 1])));
    return { col, list };
  } catch {
    return null;
  }
}

/** Best-effort reading of a hanzi that is not in the dictionary (about 94 % right on rare characters). */
function guessReading(ch) {
  if (guessData === undefined) guessData = buildGuess();
  if (!guessData) return null;
  const { col, list } = guessData;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (col.compare(list[m][0], ch) <= 0) lo = m + 1;
    else hi = m;
  }
  return (list[lo - 1] || list[0])[1];
}

/**
 * Reading of seq[i] with phrase context. seq holds single characters ('\u0000' = break).
 * @returns {{ py: string, guessed?: boolean }|null}
 */
function readingAt(seq, i) {
  const ch = seq[i];
  const lo = Math.max(0, i - PHRASE_WINDOW);
  const py = phraseReading(seq.slice(lo, i + PHRASE_WINDOW + 1), i - lo) || pinyinOf(ch) || pinyinOf(toSimplified(ch))
    || SPECIAL_READING[ch];
  if (py) return { py };
  const g = guessReading(ch);
  return g ? { py: g, guessed: true } : null;
}

// ---------------------------------------------------------------------------------------------------------
// Tokenizer

const LATIN_RE = /[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF]/;
const COMBINING_RE = /[\u0300-\u036f]/;
const DIGIT_RE = /[0-9]/;
const APOS_RE = /['’‘`ʼ′]/;
const KANA_RE = /[\u3041-\u3096\u309D-\u309F\u30A1-\u30FA\u30FD-\u30FF\u31F0-\u31FF\uFF66-\uFF9D]/;
const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
const CYRILLIC_RE = /[\u0400-\u052F]/;
const LANG_TAG_RE = /^(?:zh|cmn|zho|chs|cht|zh-cn|zh-tw):(?=\S)/i;

/**
 * NFC plus width folding: full-width ASCII, the ideographic space, compatibility ideographs and Kangxi radicals
 * get their NFKC form. (A blanket NFKC would turn the zhuyin neutral-tone dot ˙ into a space + combining dot.)
 */
function norm(s) {
  return String(s ?? '')
    .replace(/[！-～　豈-﫿⼀-⿟⺀-⻿]/g, (c) => c.normalize('NFKC'))
    .normalize('NFC');
}

/**
 * @typedef {{ type: 'han', ch: string } | { type: 'latin', text: string } | { type: 'num', text: string }
 *         | { type: 'zhuyin', text: string } | { type: 'sep' }} Unit
 */

/** @param {string} s @returns {Unit[]} */
function tokenize(s) {
  const chars = Array.from(s);
  /** @type {Unit[]} */
  const units = [];
  const sep = () => { if (units.length && units[units.length - 1].type !== 'sep') units.push({ type: 'sep' }); };
  let lastHan = null;
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (isHan(ch)) {
      if (ITERATION.has(ch)) {
        if (lastHan) units.push({ type: 'han', ch: lastHan });
      } else {
        units.push({ type: 'han', ch });
        lastHan = ch;
      }
      i++;
      continue;
    }
    lastHan = null;
    if (LATIN_RE.test(ch)) {
      let j = i + 1;
      while (j < chars.length) {
        const c = chars[j];
        if (LATIN_RE.test(c) || COMBINING_RE.test(c) || DIGIT_RE.test(c) || (c === ':' && /[uU]/.test(chars[j - 1]))) j++;
        else break;
      }
      units.push({ type: 'latin', text: chars.slice(i, j).join('') });
      i = j;
      continue;
    }
    if (DIGIT_RE.test(ch)) {
      let j = i + 1;
      let dot = false;
      while (j < chars.length) {
        if (DIGIT_RE.test(chars[j])) j++;
        else if (chars[j] === '.' && !dot && DIGIT_RE.test(chars[j + 1] || '')) { dot = true; j++; } else break;
      }
      units.push({ type: 'num', text: chars.slice(i, j).join('') });
      i = j;
      continue;
    }
    if (isZhuyinChar(ch)) {
      let j = i + 1;
      while (j < chars.length && isZhuyinChar(chars[j])) j++;
      units.push({ type: 'zhuyin', text: chars.slice(i, j).join('') });
      i = j;
      continue;
    }
    sep(); // spaces, apostrophes, hyphens, punctuation, symbols, other scripts
    i++;
  }
  return units;
}

/** Leading (fromEnd = false) or trailing hanzi of a neighbouring note's lyric, at most 4. */
function neighbourHan(lyric, fromEnd) {
  if (lyric == null || typeof lyric === 'object') return [];
  const s = norm(lyric).trim().replace(LANG_TAG_RE, '').replace(/\[[^\]]*\]\s*$/, '');
  const chars = Array.from(s).filter((c) => !ITERATION.has(c));
  const out = [];
  if (fromEnd) {
    for (let i = chars.length - 1; i >= 0 && out.length < 4 && isHan(chars[i]); i--) out.unshift(chars[i]);
  } else {
    for (let i = 0; i < chars.length && out.length < 4 && isHan(chars[i]); i++) out.push(chars[i]);
  }
  return out;
}

function prepare(lyric) {
  let s = norm(lyric).trim();
  s = s.replace(LANG_TAG_RE, '');
  s = s.replace(/\[[^\]]*\]\s*$/, ''); // phonetic hint "字[ts ix]" (index.js reads it before calling here)
  return s.trim();
}

// ---------------------------------------------------------------------------------------------------------
// Phonemization

/**
 * @param {string} s prepared lyric
 * @param {{ prev?: any, next?: any }} ctx
 * @returns {{ syls: { py: string, ph: string[], tone: number }[], unknown: boolean, guessed: boolean,
 *             latinOk: number, latinBad: number, marked: number, strong: boolean, digits: boolean, han: number }}
 */
function analyze(s, ctx) {
  const units = tokenize(s);
  const res = { syls: [], unknown: false, guessed: false, latinOk: 0, latinBad: 0, marked: 0, strong: false, digits: false, han: 0 };
  if (!units.length) return res;

  // hanzi context: this lyric's characters plus the touching characters of the neighbouring notes
  const seq = [];
  const firstHan = units[0].type === 'han';
  const lastHan = units[units.length - 1].type === 'han';
  if (firstHan) seq.push(...neighbourHan(ctx.prev, true));
  const pos = new Map();
  units.forEach((u, k) => {
    if (u.type === 'han') { pos.set(k, seq.length); seq.push(u.ch); } else if (seq.length && seq[seq.length - 1] !== '\u0000') seq.push('\u0000');
  });
  if (lastHan) seq.push(...neighbourHan(ctx.next, false));

  for (let k = 0; k < units.length; k++) {
    const u = units[k];
    if (u.type === 'han') {
      res.han++;
      const r = readingAt(seq, pos.get(k));
      let ph = r && syllablePhonemes(r.py);
      if (!ph) { res.unknown = true; continue; }
      if (r.guessed) res.guessed = true;
      let py = r.py;
      const nx = units[k + 1];
      if (nx && nx.type === 'han' && toSimplified(nx.ch) === '儿' && ERHUA_BEFORE.has(toSimplified(u.ch)) && py !== 'er') {
        ph = rhotacize(ph);
        py += 'r';
        k++;
      }
      res.syls.push({ py, ph, tone: 0 });
    } else if (u.type === 'latin') {
      const r = parseLatinRun(u.text);
      if (!r.ok || !r.syls.length) { res.latinBad++; res.unknown = true; continue; }
      res.latinOk++;
      res.marked += r.marked;
      res.strong = res.strong || r.strong;
      res.digits = res.digits || r.digits;
      res.syls.push(...r.syls);
    } else if (u.type === 'num') {
      for (const py of numberSyllables(u.text)) res.syls.push({ py, ph: syllablePhonemes(py), tone: 0 });
    } else if (u.type === 'zhuyin') {
      for (const z of parseZhuyin(u.text)) {
        const ph = z.py && syllablePhonemes(z.py);
        if (!ph) { res.unknown = true; continue; }
        res.syls.push({ py: z.py, ph, tone: z.tone });
      }
    }
  }
  res.syls = res.syls.filter((x) => Array.isArray(x.ph) && x.ph.length);
  return res;
}

/** Rest / breath / melisma lyrics (normally handled by index.js; handled here too for direct callers). */
function specialLyric(raw) {
  if (/^(?:-+|\+[~*]?|\+\d+|[~～〜ー]+)$/.test(raw)) return { phonemes: [], extension: true };
  const low = raw.toLowerCase();
  if (raw === 'AP' || low === 'br' || low === 'breath') return { phonemes: ['br'] };
  if (raw === 'SP' || raw === 'R' || raw === 'r' || low === 'sil' || low === 'pau' || low === 'rest') return { phonemes: ['sil'] };
  return null;
}

/**
 * Convert one note lyric to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], pinyin?: string[], tones?: number[],
 *             unknown?: true, guessed?: true, extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const raw = norm(lyric).trim();
    if (!raw) return { phonemes: [] };
    const special = specialLyric(raw);
    if (special) return special;
    const r = analyze(prepare(raw), c);
    if (!r.syls.length) return r.unknown ? { phonemes: [], unknown: true } : { phonemes: [] };
    const out = { phonemes: r.syls.flatMap((x) => x.ph), pinyin: r.syls.map((x) => x.py) };
    if (r.syls.length > 1) out.syllables = r.syls.map((x) => x.ph.slice());
    if (r.syls.some((x) => x.tone)) out.tones = r.syls.map((x) => x.tone || 0);
    if (r.unknown) out.unknown = true;
    if (r.guessed) out.guessed = true;
    return out;
  } catch {
    return { phonemes: [] };
  }
}

/**
 * Toneless pinyin ('v' = ü) of a text (hanzi with phrase context, pinyin, zhuyin, numbers), syllables joined
 * with spaces; null when nothing could be read. Used by the "Hanzi to pinyin" batch edit.
 * @param {string} text @param {{ prev?: string, next?: string }} [ctx] @returns {string|null}
 */
export function toPinyin(text, ctx = {}) {
  try {
    const r = analyze(prepare(text), ctx && typeof ctx === 'object' ? ctx : {});
    return r.syls.length ? r.syls.map((x) => x.py).join(' ') : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Lyric splitting

const KEEP_TOKEN_RE = /^(?:\+\S*|R|r|sil|pau|SP|AP|br|breath)$/;
const KNOWN_PREFIX_RE = /^(?:en|ja|zh|yue|ko|es|it|fr|de|pt|ru|pl|tr|vi|tl|th|vie|fil|tgl|pol|tur|tha|raw):\S/i;
const EXT_MARK_RE = /^[-~～〜ー−–]$/;

/** Is this Latin word (no separators) valid pinyin? */
function isPinyinWord(w) {
  const r = parseLatinRun(w);
  return r.ok && r.syls.length > 0;
}

function pushLatinWord(word, out) {
  const parts = word.split(APOS_RE).filter(Boolean);
  const pieces = parts.length > 1 && parts.every((p) => p.split('-').filter(Boolean).every(isPinyinWord)) ? parts : [parts.join("'")];
  for (const piece of pieces) {
    const hy = piece.split('-').filter(Boolean);
    if (!hy.length) continue;
    out.push(hy.join(''));
    for (let k = 1; k < hy.length; k++) out.push('-'); // "ni-hao" -> "nihao", "-" (Synthesizer V style)
  }
}

function splitToken(tok, out) {
  const chars = Array.from(tok);
  let had = false;
  let lastHan = null;
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (isHan(ch)) {
      const c = ITERATION.has(ch) ? lastHan : ch;
      if (c) { out.push(c); had = true; lastHan = c; }
      i++;
      continue;
    }
    lastHan = null;
    if (LATIN_RE.test(ch)) {
      let j = i + 1;
      while (j < chars.length) {
        const c = chars[j];
        if (LATIN_RE.test(c) || COMBINING_RE.test(c) || DIGIT_RE.test(c) || (c === ':' && /[uU]/.test(chars[j - 1]))) { j++; continue; }
        if ((APOS_RE.test(c) || c === '-') && j + 1 < chars.length && LATIN_RE.test(chars[j + 1])) { j++; continue; }
        break;
      }
      pushLatinWord(chars.slice(i, j).join(''), out);
      had = true;
      i = j;
      continue;
    }
    if (DIGIT_RE.test(ch)) {
      let j = i + 1;
      while (j < chars.length && (DIGIT_RE.test(chars[j]) || (chars[j] === '.' && DIGIT_RE.test(chars[j + 1] || '')))) j++;
      out.push(chars.slice(i, j).join(''));
      had = true;
      i = j;
      continue;
    }
    if (isZhuyinChar(ch)) {
      let j = i + 1;
      while (j < chars.length && isZhuyinChar(chars[j])) j++;
      for (const z of parseZhuyin(chars.slice(i, j).join(''))) if (z.src) out.push(z.src);
      had = true;
      i = j;
      continue;
    }
    if (EXT_MARK_RE.test(ch)) {
      if (had) out.push('-'); // "爱~" / "爱-": the mark is a melisma note
      i++;
      continue;
    }
    if (/[\p{P}\p{S}\p{Z}\p{C}]/u.test(ch)) { i++; continue; }
    // other scripts (kana, Hangul, Cyrillic …): keep the run together
    let j = i + 1;
    while (j < chars.length) {
      const c = chars[j];
      if (isHan(c) || LATIN_RE.test(c) || DIGIT_RE.test(c) || isZhuyinChar(c) || EXT_MARK_RE.test(c) || /[\p{P}\p{S}\p{Z}\p{C}]/u.test(c)) break;
      j++;
    }
    out.push(chars.slice(i, j).join(''));
    had = true;
    i = j;
  }
}

/**
 * Split pasted Chinese text into per-note lyrics: one hanzi per note, pinyin syllables separated by spaces
 * or apostrophes (xi'an -> xi, an; run-together pinyin such as "nihao" stays one note), hyphenated words
 * become the word plus "-" extension notes (ni-hao -> nihao, -), zhuyin one syllable per note, punctuation
 * dropped, "-" / "~" after a character becomes a melisma note. [phoneme hints], ".raw" lyrics, R / br / AP / SP
 * and language-prefixed tokens (en:love) are kept whole.
 * @param {string} text @returns {string[]}
 */
export function splitLyrics(text) {
  const out = [];
  try {
    if (text == null) return out;
    const s = norm(text);
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    while ((m = re.exec(s))) {
      const tok = m[0];
      if (tok.includes('[')) { out.push(tok); continue; }
      if (/^[-~～〜ー−–]+$/.test(tok)) { out.push('-'); continue; }
      if (KEEP_TOKEN_RE.test(tok) || /^\.[A-Za-z]/.test(tok) || KNOWN_PREFIX_RE.test(tok)) { out.push(tok); continue; }
      splitToken(tok, out);
    }
  } catch {
    /* never throw: return what was split so far */
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Language detection

/** Frequent pinyin words (that are not common English words). */
const COMMON = new Set(`
wo ni ta de shi bu le zai mei hao ai xiang yao hen dou ye jiu shuo kan lai qu zhe zhei nei na nali shei
shenme nimen tamen aini woaini xiexie zaijian pengyou xihuan shijie zhongguo nihao meiyou keyi yiqi
yongyuan xingfu kuaile xin qing tian meng feng yue xue hua yun ge chang wen zou xiao lei rang wei yi
zhi zhidao weishenme yinwei suoyi danshi ruguo haishi xianzai yijing jintian mingtian zuotian aiqing
`.split(/\s+/).filter(Boolean));

/** Valid pinyin that is far more likely an English word when it stands alone. */
const ENGLISH_LIKE = new Set(`
a an o me he she you die lie pie tie man men women long song sun fun run gun bun hang sang bang fan can ran
ban pan tan dan hen pen bin pin zen den ping pong gong bus ma pa
`.split(/\s+/).filter(Boolean));

/**
 * Likelihood (0..1) that a lyric is Mandarin: hanzi 0.9 (0 with kana or Hangul), zhuyin 0.95, valid pinyin
 * 0.6 (higher with tone numbers / marks, ü, zh / x / q initials, several syllables or common words; lower for
 * pinyin that is also a common English word), anything else 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    const s = norm(lyric).trim().replace(LANG_TAG_RE, '');
    if (!s) return 0;
    if (KANA_RE.test(s) || HANGUL_RE.test(s)) return 0;
    if (HAN_RE.test(s)) return 0.9;
    if (Array.from(s).some((c) => isZhuyinChar(c) && !ZY_TONE[c])) return 0.95;
    if (CYRILLIC_RE.test(s)) return 0;
    if (!LATIN_RE.test(s)) return 0;
    const words = s.split(/\s+/).map((w) => w.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '')).filter((w) => LATIN_RE.test(w));
    if (!words.length) return 0;
    let valid = 0;
    let syllables = 0;
    let multi = false;
    let distinctive = false;
    let common = false;
    let englishLike = 0;
    let marked = 0;
    let strong = false;
    let digits = false;
    for (const w of words) {
      const parts = w.split(/['’‘`ʼ′-]+/).filter(Boolean);
      let ok = parts.length > 0;
      let n = 0;
      for (const p of parts) {
        if (/[^\p{L}\p{M}0-9:]/u.test(p)) { ok = false; break; }
        const r = parseLatinRun(p);
        if (!r.ok || !r.syls.length) { ok = false; break; }
        n += r.syls.length;
        marked += r.marked;
        strong = strong || r.strong;
        digits = digits || r.digits;
        if (r.syls.some((x) => /^(?:zh|x|q)/.test(x.py) || /v/.test(x.py))) distinctive = true;
      }
      if (!ok) continue;
      valid++;
      syllables += n;
      if (n > 1) multi = true;
      const bare = w.toLowerCase().replace(/[0-5]/g, '');
      if (COMMON.has(bare)) common = true;
      if (ENGLISH_LIKE.has(bare) && !/[0-5]/.test(w)) englishLike++;
    }
    if (!valid) return 0;
    if (valid < words.length) {
      // partly pinyin: only words that do not look English count ("love me" is English)
      const frac = (valid - englishLike) / words.length;
      return frac >= 0.5 ? Math.round(30 * frac) / 100 : 0;
    }
    let v = 0.6;
    if (multi) v = Math.max(v, syllables >= 3 ? 0.72 : 0.66);
    if (distinctive) v = Math.max(v, 0.72);
    if (common) v = Math.max(v, 0.75);
    if (marked && !strong && syllables === 1) v = Math.max(v, 0.6);
    else if (marked) v = Math.max(v, strong ? 0.9 : 0.78);
    if (strong) v = Math.max(v, 0.85);
    if (digits) v = Math.max(v, 0.9);
    if (englishLike === words.length && !marked && !digits) v = Math.min(v, 0.35);
    return v;
  } catch {
    return 0;
  }
}
