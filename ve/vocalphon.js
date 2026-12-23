/* Multi Audio Player — the vocal editor's Phoneme Timing lane (1.1.1, helper "phon"; v129-notes/briefs/studio-round.md),
   as Synthesizer V Studio 2's: a row along the bottom of the roll with each note's phonemes as blocks along the time,
   their symbols written in them, where the singer sings them (the consonants before the note, the vowel from the note's
   start). Drag the edge between two phonemes: the one gets longer, the other shorter (the first one's left edge: how far
   before its note the word starts). Under the row, a vowel's strength (Studio 2: "dragging the horizontal line up and
   down"). Double-click a phoneme: it is back as the singer would have it. Hovering says the phoneme and its length.
   Every change is one undo step: { t:'set', id, f:{ attrs } } on the note.

   WHAT IS WRITTEN — each singer's own project, as that singer keeps it (the adapters' phon* functions in vefmt-sv.js and
   vefmt-v7.js read and write it; here they are the note's attrs, numbers as every attr is):
   - Synthesizer V Studio 2 (and a score, saved by "Save edited score…" as a Studio 2 project): the note's
     attributes.phonemes, one entry a phoneme { leftOffset (seconds added to the place where the singer itself would
     start that phoneme), strength (−1 … 1, 0 = the singer's own) } — Dreamtonics' scripting manual (Note.getAttributes,
     since 2.1.1: "offset added to the phoneme's left boundary"), LibreSVIP's model of the .svp format, and users' notes
     on Dreamtonics' forum (empty until the user edits; strength is for vowels). attrs: phO<i> (leftOffset), phS<i>.
     The singer's own placing is worked out by its AI: what the lane draws before anything is changed is a model of it
     (below: consonants short, before the note; the vowel takes the rest), so a phoneme is drawn where it is
     roughly, and a change moves it by exactly what is written.
   - Synthesizer V Studio 1: no timing panel there; its notes keep attributes.dur (each phoneme's length × 0.2 … 1.8) and
     attributes.strength (× 0.2 … 1.8). attrs: phD<i>, phW<i>. Its vowel stays where the note starts (Studio 1's own
     way): a consonant's outer edge is dragged.
   - VOCALOID7: its notes' phonemePositions [{ pos }] — where each phoneme starts, in ticks from the note's start
     (−2147483648 = VOCALOID's own place), and one more: where the last one ends (as the real projects on this PC have
     them: 51 notes, Japanese). attrs: phP<i> (ticks; i = the number of phonemes: the end).
   - VoiSona keeps its timing in a curve of its own ("Timing") whose meaning is not known here: the lane shows its
     notes' phonemes and says the timing is changed in VoiSona's own window.
   A note's phonemes: the typed ones (note.phon); else the singer's own where its project has them (VOCALOID7's
   phoneme, VoiSona's Phoneme); else worked out from the lyric with small tables (Japanese kana and romaji, Mandarin
   pinyin, Korean hangul, Spanish) — the singer may split a word another way: typing the phonemes makes sure; else the
   note is one block with a hint saying why (English and Chinese characters need the singer's own dictionary).
   Commands (MAPVocalUI.registerCommand): phonemeLane (the lane shown or not), resetPhonemes (Modify → Reset Phonemes:
   the selected notes' typed phonemes go), resetTiming (Modify → Reset Timing and Phonemes: those and the timing).
   The top half is plain arithmetic and works under Node (tests/vocalphon.test.js); the bottom half is the page side. */
(function () {
'use strict';

const isNum = v => typeof v === 'number' && isFinite(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const P = {};

/* ================================================================== phonemes */
/* A phoneme list as typed (spaces or commas between). */
P.split = s => String(s == null ? '' : s).trim().split(/[\s,]+/).filter(Boolean);
/* What kind of sound a symbol is, whatever the phoneme set (Synthesizer V's romaji / ARPABET / X-SAMPA, VOCALOID's
   X-SAMPA, ours): 'v' a vowel · 'n' a nasal, liquid or glide · 'p' a plosive · 'a' an affricate · 'f' a fricative ·
   's' a stop of the sound (っ cl, a breath, a pause). */
const ARPA_V = new Set(['aa', 'ae', 'ah', 'ao', 'aw', 'ax', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw', 'ax', 'ix', 'ux']);
const SIL = new Set(['cl', 'sil', 'pau', 'br', 'sp', 'ap', 'q', '?', 'Sil', 'Asp', 'H', '_', 'axh']);
const PLOS = new Set(['p', 'b', 't', 'd', 'k', 'g', 'c', 'kk', 'tt', 'pp', 'ky', 'gy', 'py', 'by', 'ty', 'dy', "k'", "g'", "t'", "d'", "p'", "b'", 'kh', 'ph', 'k_h', 't_h', 'p_h', 'dx', '4', "4'"]);
const AFFR = new Set(['ch', 'jh', 'ts', 'dz', 'j', 'jj', 'tS', 'dZ', 'ts\\', 'dz\\', 'ts`', 'dz`', 'tS_h', 'ts_h', "ts'", "tS'", "dZ'"]);
const FRIC = new Set(['s', 'z', 'sh', 'zh', 'f', 'v', 'th', 'dh', 'h', 'hh', 'x', 'S', 'Z', 's`', 'z`', 'C', 'x\\', 'hy', 'ss', "s'", "z'", 'h\\', 'B', 'D', 'T', 'G', 'X', 'F', 'p\\', "p\\'", 's\\', 'z\\', 'ç', 'ɕ', 'ʑ', 'ʂ', 'ʐ', 'θ', 'ð', 'ʃ', 'ʒ']);
const SON = new Set(['m', 'n', 'N', 'ng', 'l', 'r', 'rr', 'w', 'y', 'J', 'L', 'ny', 'my', 'ry', "m'", "n'", "N'", "J'", 'N\\', 'n\\', 'j\\','l`', 'r`', 'n`', 'nj', 'ɲ', 'ŋ', 'ɾ', 'ʎ', 'r\\', 'r\\`', 'l0', 'w0']);
P.cls = sym => {
  const s0 = String(sym == null ? '' : sym).trim();
  if (!s0) return 's';
  if (SIL.has(s0) || SIL.has(s0.toLowerCase())) return 's';
  const s = s0.length > 1 ? s0.replace(/([A-Za-z@`:~\\'])[0-5]+$/, '$1') : s0; // (a tone number at the end: pinyin, X-SAMPA's Mandarin)
  if (ARPA_V.has(s.toLowerCase().replace(/[0-2]$/, ''))) return 'v';
  if (SON.has(s)) return 'n'; // (a single y / w is a glide here: romaji's, Korean's)
  if (PLOS.has(s)) return 'p';
  if (AFFR.has(s)) return 'a';
  if (FRIC.has(s)) return 'f';
  // a vowel: vowel letters only (a leading glide allowed: Korean "wa", "yeo"; pinyin's "v" = ü inside a final), or
  // X-SAMPA's vowel signs (VOCALOID's Japanese "M" for う, "@", "{", "6" …)
  if (/^[wy]?[aeiouəɐɑɒæɔɛɜɪʊʌøœɯɤü]+[:~]?$/i.test(s) || /^[aeiouv]+(?:ng|n|r)?$/.test(s)) return 'v';
  if (/^[aeiouyAEIOUVYMQ@{}&1236789]+[:~`_\\"=-]*$/.test(s)) return 'v';
  if (/^[mnlr]/.test(s) && s.length <= 3) return 'n';
  return 'f';
};
P.CLS_LEN = { p: 0.055, a: 0.085, f: 0.09, n: 0.06, s: 0.05, v: 0.12 }; // s: a consonant's length before anything is changed (the model)
P.MIN = 0.012; // s: the shortest a phoneme may be made

/* ---- the lyric → phonemes, by small tables (no dictionary) ---- */
/* Japanese: kana → romaji syllables → Synthesizer V's Japanese phonemes ("k a", "ky a", "sh i", "N", "cl") */
const KANA = (() => {
  const rows = 'a i u e o|ka ki ku ke ko|sa shi su se so|ta chi tsu te to|na ni nu ne no|ha hi fu he ho|ma mi mu me mo|ya - yu - yo|ra ri ru re ro|wa - - - o|ga gi gu ge go|za ji zu ze zo|da ji zu de do|ba bi bu be bo|pa pi pu pe po';
  const hira = 'あいうえお|かきくけこ|さしすせそ|たちつてと|なにぬねの|はひふへほ|まみむめも|や-ゆ-よ|らりるれろ|わ---を|がぎぐげご|ざじずぜぞ|だぢづでど|ばびぶべぼ|ぱぴぷぺぽ';
  const m = new Map(), R = rows.split('|').map(r => r.split(' ')), H = hira.split('|');
  H.forEach((h, i) => [...h].forEach((c, j) => { if (c !== '-' && R[i][j] !== '-') m.set(c, R[i][j]); }));
  for (const [c, r] of [['ん', 'n'], ['ゔ', 'vu'], ['ぁ', 'a'], ['ぃ', 'i'], ['ぅ', 'u'], ['ぇ', 'e'], ['ぉ', 'o'], ['ゃ', 'ya'], ['ゅ', 'yu'], ['ょ', 'yo'], ['ゎ', 'wa'], ['っ', 'cl'], ['ゐ', 'i'], ['ゑ', 'e']]) m.set(c, r);
  return m;
})();
const SMALL = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o' }, SMALLV = { 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o' };
const hira = c => { const k = c.charCodeAt(0); return k >= 0x30a1 && k <= 0x30f6 ? String.fromCharCode(k - 0x60) : c; };
P.kana = text => {
  const ch = [...String(text == null ? '' : text).trim()].map(hira), out = [];
  let lastV = '';
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i], nx = ch[i + 1];
    if (c === 'ー' || c === '〜' || c === '~') { if (lastV) { out.push(lastV); } continue; } // (a long sound: the vowel again)
    if (c === 'ん') { out.push('N'); lastV = ''; continue; }
    if (c === 'っ') { out.push('cl'); continue; }
    let r = KANA.get(c);
    if (!r) return null;
    if (nx && SMALL[nx]) { // きゃ → ky a, しゃ → sh a, ちゃ → ch a, じゃ → j a
      const head = r.replace(/[aiueo]$/, ''), v = SMALL[nx];
      out.push(...(head === 'sh' || head === 'ch' || head === 'j' ? [head, v] : head ? [head + 'y', v] : ['y', v]));
      lastV = v; i++; continue;
    }
    if (nx && SMALLV[nx]) { // ふぁ → f a, てぃ → t i, うぃ → w i, ヴぁ → v a
      const head = r === 'u' ? 'w' : r === 'i' ? 'y' : r === 'tsu' ? 'ts' : r.replace(/[aiueo]$/, ''), v = SMALLV[nx];
      out.push(...(head ? [head, v] : [v])); lastV = v; i++; continue;
    }
    if (/^[aiueo]$/.test(r)) { out.push(r); lastV = r; continue; }
    const m = /^(.*?)([aiueo])$/.exec(r);
    if (!m) return null;
    out.push(m[1], m[2]); lastV = m[2];
  }
  return out.length ? out : null;
};
/* romaji typed as the lyric ("ka", "shi", "kyo", "n", "kara"): the same phonemes as its kana */
P.romaji = word => {
  let w = String(word == null ? '' : word).trim().toLowerCase();
  if (!w || !/^[a-z']+$/.test(w)) return null;
  const out = [];
  while (w) {
    let m = /^(ky|gy|ny|hy|by|py|my|ry|dy|ty|sh|ch|ts|[kgsztdnhbpmyrwfvj])?([aiueo])/.exec(w);
    if (m) { if (m[1]) out.push(m[1] === 'tsu' ? 'ts' : m[1]); out.push(m[2]); w = w.slice(m[0].length); continue; }
    if (/^n(?![aiueoy])/.test(w) || w === 'n') { out.push('N'); w = w.slice(1); continue; }
    m = /^([kgsztdhbpmrfcj])\1/.exec(w); // (a doubled consonant: っ)
    if (m) { out.push('cl'); w = w.slice(1); continue; }
    if (w[0] === "'") { w = w.slice(1); continue; }
    return null;
  }
  return out.length ? out : null;
};
/* Korean: a hangul block → its sounds (start, vowel, end; a vowel's glide stays with it: "ya", "wa") */
const HL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HV = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const HT = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
P.hangul = text => {
  const out = [];
  for (const c of String(text == null ? '' : text).trim()) {
    const k = c.charCodeAt(0) - 0xac00;
    if (k < 0 || k > 11171) return null;
    const l = HL[Math.floor(k / 588)], v = HV[Math.floor((k % 588) / 28)], t = HT[k % 28];
    if (l) out.push(l);
    out.push(v);
    if (t) out.push(t);
  }
  return out.length ? out : null;
};
/* Mandarin pinyin ("zhang", "ni3", "lü"): the start, then the rest as its vowel and its nasal end */
P.pinyin = word => {
  const w = String(word == null ? '' : word).trim().toLowerCase().replace(/ü|u:/g, 'v').replace(/[1-5]$/, '');
  if (!w) return null;
  if (w === 'er') return ['er'];
  const m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?([aeiouv]+)(ng|n|r)?$/.exec(w);
  if (!m) return null;
  const out = [];
  let ini = m[1] || '', fin = m[2];
  if (ini === 'y') { ini = ''; fin = /^i/.test(fin) ? fin : /^u/.test(fin) ? 'v' + fin.slice(1) : 'i' + fin; }
  else if (ini === 'w') { ini = ''; fin = /^u/.test(fin) ? fin : 'u' + fin; }
  if (ini) out.push(ini);
  out.push(fin.replace(/v/g, 'ü'));
  if (m[3]) out.push(m[3]);
  return out;
};
/* the ends a Mandarin syllable can have, as typed: "over" and "love" have none of them, so they are no pinyin */
const FINALS = new Set('a o e i u v ai ei ao ou an en ang eng ong ia ie iao iu iou ian in iang ing iong io ua uo uai ui uei uan un uen uang ueng ue ve van vn'.split(' '));
P.isPinyin = word => {
  const w = String(word == null ? '' : word).trim().toLowerCase().replace(/ü|u:/g, 'v').replace(/[1-5]$/, '');
  const m = /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?([aeiouv]+(?:ng|n)?)(r?)$/.exec(w);
  return !!m && FINALS.has(m[1]);
};
/* Spanish: letters → sounds (Latin American: c / z before e, i as s) */
P.spanish = word => {
  let w = String(word == null ? '' : word).trim().toLowerCase().normalize('NFD').replace(/[\u0301\u0300]/g, '').normalize('NFC');
  if (!w || !/^[a-zñü]+$/.test(w)) return null;
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i], n = w[i + 1] || '';
    const front = /[ei]/.test(n);
    if (c === 'c' && n === 'h') { out.push('ch'); i++; continue; }
    if (c === 'l' && n === 'l') { out.push('y'); i++; continue; }
    if (c === 'r' && n === 'r') { out.push('rr'); i++; continue; }
    if (c === 'q' && n === 'u') { out.push('k'); i++; continue; }
    if (c === 'g' && n === 'u' && /[ei]/.test(w[i + 2] || '')) { out.push('g'); i++; continue; }
    if (c === 'g' && n === 'ü') { out.push('g', 'w'); i++; continue; }
    if (c === 'h') continue;
    if (c === 'c') { out.push(front ? 's' : 'k'); continue; }
    if (c === 'g') { out.push(front ? 'x' : 'g'); continue; }
    if (c === 'j') { out.push('x'); continue; }
    if (c === 'z') { out.push('s'); continue; }
    if (c === 'v') { out.push('b'); continue; }
    if (c === 'ñ') { out.push('ny'); continue; }
    if (c === 'x') { out.push('k', 's'); continue; }
    if (c === 'y') { out.push(i === w.length - 1 ? 'i' : 'y'); continue; }
    if (c === 'ü') { out.push('u'); continue; }
    out.push(c);
  }
  return out.length ? out : null;
};
/* the language a note is sung in: its own, else its part's (Synthesizer V's words; VOCALOID's numbers) */
const LANG_WORDS = ['japanese', 'english', 'mandarin', 'cantonese', 'korean', 'spanish', 'french', 'german', 'italian', 'portuguese'];
P.langOf = part => {
  const x = part && part.extra ? part.extra.lang : null;
  if (typeof x === 'string' && x.trim()) { const w = x.trim().toLowerCase(); return LANG_WORDS.find(L => w.startsWith(L)) || w; }
  if (isNum(x)) return ['japanese', 'english', 'korean', 'spanish', 'mandarin'][x] || ''; // (VOCALOID's langID)
  return P.guess(part && part.notes);
};
/* ((1.1.15) nothing says it, as in a score: when clearly more of its different words can be neither romaji nor pinyin than
   can, it is sung in 'words' that aren't split here, also the few that could be ("are" was a r e, "over" oüe r); else '':
   each word as it can be read. (Clearly: a verse in romaji with some English behind it stays split.) What is sung in every
   language says nothing (a breath, "ah", "la"), an English word that could be romaji or pinyin as well says little ("you",
   "time") or nothing ("me", "no"); with a tone's number it is pinyin ("long2"). (Asked in every frame: the words are looked
   through once a second at most.) */
const GUESSED = new WeakMap();
const SOUNDS = /^(?:br|cl|ap|sp|sil|pau|[aeou]+h+|h*m+|[bdhlmnpry]a)$/;
const EITHER = new Set('an are be been before bite bone can dive do done even everyone fate fine fire five for game gate gave gimme give given go gone gonna gotta hang hate have he heaven here hero hi hide home hope in into joke late long made make man me men mine minute moon more move name nine no nose note on one open or our rain ride rise rope rose run safe sake same save see seen she shine side sing so some someone son song soon sun sure take ten time to tone too tune upon use vote wake wanna wave we were wide win wine wise woman won you your zone'.split(' '));
P.guess = notes => {
  if (!Array.isArray(notes) || !notes.length) return '';
  const had = GUESSED.get(notes), now = Date.now();
  if (had && had.n === notes.length && now - had.at < 1000) return had.lang;
  const words = new Set();
  for (const n of notes) { const t = n && !n.phon && n.lyric ? String(n.lyric).trim() : '', w = t[0] === '.' ? '' : t.toLowerCase().replace(/^[^a-z]+|(?![1-5]$)[^a-z]+$/g, ''); if (w.length > 1) words.add(w); } // (".k a" is phonemes)
  let not = 0, can = 0;
  for (const w of words) if (!SOUNDS.test(w)) { if (EITHER.has(w)) not += w.length > 2 ? 0.5 : 0; else if (P.romaji(w) || P.isPinyin(w)) can++; else not++; }
  const lang = not > can * 1.5 ? 'words' : '';
  GUESSED.set(notes, { n: notes.length, at: now, lang });
  return lang;
};
const HAS_KANA = /[\u3041-\u3096\u30a1-\u30fa\u30fc]/, HAS_HANG = /[\uac00-\ud7a3]/, HAS_HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
/* A lyric → { syms, why }: syms null with why when it can't be worked out here */
P.fromLyric = (lyric, lang) => {
  const w = String(lyric == null ? '' : lyric).trim();
  if (!w) return { syms: null, why: 'This note has no lyric' };
  if (HAS_KANA.test(w)) { const s = P.kana(w); return s ? { syms: s, why: '' } : { syms: null, why: 'Kanji need the singer\'s own dictionary: type the phonemes to time them' }; }
  if (HAS_HANG.test(w)) { const s = P.hangul(w); return s ? { syms: s, why: '' } : { syms: null, why: 'This word could not be split here: type its phonemes to time them' }; }
  if (HAS_HAN.test(w)) return { syms: null, why: 'Chinese characters need the singer\'s own dictionary: type the pinyin or the phonemes to time them' };
  const L = lang || '';
  const tries = L === 'japanese' ? [P.romaji] : L === 'mandarin' || L === 'cantonese' ? [P.pinyin] : L === 'spanish' ? [P.spanish] : L === 'korean' ? [] : L === '' ? [P.romaji, s => (P.isPinyin(s) ? P.pinyin(s) : null)] : L === 'words' ? [s => (/^[bdfghklmnprstvwyz]a$/i.test(s) ? [...s.toLowerCase()] : null)] : []; // (la, na, da: the same in every language)
  for (const f of tries) { const s = f(w); if (s) return { syms: s, why: '' }; }
  if (L === 'english' || L === 'words' || (!L && /^[a-z']+$/i.test(w))) return { syms: null, why: (L === 'english' ? 'English words need' : 'This word needs') + ' the singer\'s own dictionary: right-click the note and pick Edit Phonemes to type its phonemes' };
  return { syms: null, why: 'The phonemes of this word could not be worked out here: type them to time them' };
};
/* A note's phonemes → { syms, from: 'typed' | 'singer' | 'lyric' | 'hold' | 'none', why }. o: { lang, own: the singer's
   own phonemes for it (a string) when its project has them, prev: the note before's result }. A "-" note holds the
   vowel before it; "+" goes on with the word (the singer splits it); "br" is a breath; ".k a" is phonemes. */
P.phonemesOf = (n, o) => {
  o = o || {};
  const lyric = String(n && n.lyric != null ? n.lyric : '').trim();
  const typed = P.split(n && n.phon);
  if (typed.length && lyric !== '-' && lyric !== '+') return { syms: typed, from: 'typed', why: '' };
  if (lyric === '-' || lyric === 'ー') {
    const pv = o.prev && o.prev.syms ? o.prev.syms.filter(s => P.cls(s) === 'v').pop() : '';
    return { syms: [pv || '-'], from: 'hold', why: 'This note holds the sound of the note before it' };
  }
  if (lyric === '+') return { syms: ['+'], from: 'hold', why: 'This note goes on with the word before it: the singer splits the word itself' };
  if (lyric === 'br') return { syms: ['br'], from: 'lyric', why: '' };
  if (lyric.length > 1 && lyric[0] === '.') { const s = P.split(lyric.slice(1)); if (s.length) return { syms: s, from: 'typed', why: '' }; }
  const own = P.split(o.own);
  if (own.length) return { syms: own, from: 'singer', why: '' };
  const r = P.fromLyric(lyric.replace(/^['\u2019]/, ''), o.lang);
  if (r.syms) return { syms: r.syms, from: 'lyric', why: '' };
  return { syms: [lyric || '?'], from: 'none', why: r.why };
};

/* ================================================================== the singers' ways (see the top) */
/* 'offset' (Studio 2, a score) · 'scale' (Studio 1) · 'pos' (VOCALOID7) · '' (VoiSona: shown, not changed here) */
P.modeOf = part => {
  const k = part && part.kind;
  if (k === 'synthv') return part.extra && part.extra.v2 === false ? 'scale' : 'offset';
  if (k === 'synthv1') return part.extra && part.extra.v2 === true ? 'offset' : 'scale';
  if (k === 'vocaloid') return 'pos';
  if (k === 'score' || !k) return 'offset';
  return '';
};
P.KEYS = { offset: { len: 'phO', str: 'phS' }, scale: { len: 'phD', str: 'phW' }, pos: { len: 'phP', str: null } };
P.STR = { offset: { min: -1, max: 1, def: 0, vowels: true }, scale: { min: 0.2, max: 1.8, def: 1, vowels: false } };
P.isMine = k => /^ph[OSDWPA]\d+$/.test(String(k));
/* the note's attrs without its phoneme timing (Reset Timing and Phonemes) */
P.strip = attrs => { const o = {}; for (const k of Object.keys(attrs || {})) if (!P.isMine(k)) o[k] = attrs[k]; return o; };
P.hasTiming = attrs => Object.keys(attrs || {}).some(P.isMine);
/* the keys this way of keeping them has for lengths and strengths (not phA: a pronunciation chosen in Synthesizer V) */
const timing = (attrs, K) => Object.keys(attrs || {}).filter(k => P.isMine(k) && (k.startsWith(K.len) || (K.str && k.startsWith(K.str))));
const POS_NONE = -2147483648;

/* ================================================================== the layout
   notes: the part's notes (sorted by start); [i0, i1]: the ones wanted; o: { secOf(tick), tickOf(sec), mode, lang,
   own(note) → the singer's phonemes string | '' }. → rows (one a note, i0 … i1, in order): { n, j (its place), on, end
   (seconds), syms, cl (their kinds), from, why, a, b (the first and the last vowel: the nucleus), def (N + 1
   boundaries: where each phoneme starts and, last, where the note's sound ends — the singer's own, as the model has it),
   at (the same with the user's timing), adjPrev / adjNext (a note right before / after it: the boundary between them
   is shared), edit (its inner boundaries may be moved: the phonemes are known), str: [value | null] (a phoneme's
   strength where the singer has one) }. All seconds. */
P.layout = (notes, i0, i1, o) => {
  const ns = Array.isArray(notes) ? notes : [];
  if (!ns.length) return [];
  i0 = Math.max(0, i0 | 0); i1 = Math.min(ns.length - 1, i1 == null ? ns.length - 1 : i1 | 0);
  if (i1 < i0) return [];
  const a0 = Math.max(0, i0 - 2), a1 = Math.min(ns.length - 1, i1 + 1), rows = [];
  let prevRes = null;
  for (let j = a0; j <= a1; j++) {
    const n = ns[j], ph = P.phonemesOf(n, { lang: o.lang, own: o.own ? o.own(n) : '', prev: prevRes });
    prevRes = ph;
    rows.push(baseRow(n, j > 0 ? ns[j - 1] : null, ph, o, j));
  }
  // the shared boundaries: a note's sound ends where the next one's first phoneme starts (its consonant is sung over
  // the end of the note before), when the two notes touch
  for (let r = 0; r + 1 < rows.length; r++) {
    const A = rows[r], B = rows[r + 1], N = A.syms.length;
    if (!(B.on - A.end < 0.03)) continue;
    A.adjNext = true; B.adjPrev = true;
    const e = Math.max(A.def[N - 1] + P.MIN, Math.min(A.end, B.def[0]));
    A.def[N] = e; B.def[0] = Math.max(B.def[0], e);
    if (B.def[0] > e) A.def[N] = B.def[0]; // (the next one starts later than this one's end: this one's last sound goes on to it)
  }
  for (const R of rows) R.at = userAt(R, o);
  for (let r = 0; r + 1 < rows.length; r++) { // (the user's timing of the next note's first phoneme moves this one's end too)
    const A = rows[r], B = rows[r + 1], N = A.syms.length;
    if (!A.adjNext) continue;
    const own = o.mode === 'pos' && isNum(A.n.attrs && A.n.attrs['phP' + N]);
    if (!own) A.at[N] = B.at[0]; else B.at[0] = Math.max(B.at[0], A.at[N]);
  }
  for (const R of rows) tidyAt(R);
  for (let r = 0; r + 1 < rows.length; r++) if (rows[r].adjNext) { const A = rows[r], B = rows[r + 1], N = A.syms.length; if (B.at[0] < A.at[N]) B.at[0] = A.at[N]; }
  return rows.filter(R => R.j >= i0 && R.j <= i1);
};
function baseRow(n, prevN, ph, o, j) {
  const on = o.secOf(n.on), end = o.secOf(n.on + n.dur), len = Math.max(P.MIN, end - on), syms = ph.syms, N = syms.length;
  const cl = syms.map(s => (ph.from === 'none' || ph.from === 'hold' ? 'v' : P.cls(s)));
  let a = cl.indexOf('v'), b = cl.lastIndexOf('v');
  if (a < 0) { const s = cl.lastIndexOf('n'); a = b = s >= 0 ? s : N - 1; }
  // the room before the note for its first consonants: half of the note before when the two touch, else the rest between
  let room;
  if (!prevN) room = Math.min(0.35, Math.max(0, on));
  else {
    const pe = o.secOf(prevN.on + prevN.dur), po = o.secOf(prevN.on);
    room = on - pe < 0.03 ? Math.max(0, 0.45 * (on - po)) : Math.max(0, on - pe);
  }
  room = Math.min(room, 0.35);
  const L = cl.map(c => P.CLS_LEN[c] || 0.06);
  let Ton = 0; for (let i = 0; i < a; i++) Ton += L[i];
  const before = Math.min(Ton, room), inside = Math.min(Ton - before, 0.4 * len), kOn = Ton > 0 ? (before + inside) / Ton : 1;
  let Tcd = 0; for (let i = b + 1; i < N; i++) Tcd += L[i];
  const kCd = Tcd > 0 ? Math.min(1, 0.35 * Math.max(0, len - inside) / Tcd) : 1;
  const def = new Array(N + 1), base = new Array(N);
  let t = on - before; def[0] = t;
  for (let i = 0; i < a; i++) { base[i] = L[i] * kOn; t += base[i]; def[i + 1] = t; }
  const vs = t, ve = Math.max(vs + P.MIN * (b - a + 1), end - Tcd * kCd);
  let W = 0; for (let i = a; i <= b; i++) W += cl[i] === 'v' ? 3 : 1;
  for (let i = a; i <= b; i++) { base[i] = (ve - vs) * (cl[i] === 'v' ? 3 : 1) / W; t += base[i]; def[i + 1] = t; }
  for (let i = b + 1; i < N; i++) { base[i] = L[i] * kCd; t += base[i]; def[i + 1] = t; }
  def[N] = Math.max(t, end);
  const known = ph.from !== 'none' && ph.from !== 'hold';
  return { n, j, on, end, syms, cl, from: ph.from, why: ph.why, a, b, def, base, adjPrev: false, adjNext: false, edit: known, hold: ph.from === 'hold', at: null, str: null };
}
/* the boundaries with what the user changed (see the singers' ways at the top) */
function userAt(R, o) {
  const N = R.syms.length, A = R.n.attrs || {}, at = R.def.slice(), m = o.mode;
  if (R.hold) return at;
  if (m === 'offset') {
    for (let i = 0; i < N; i++) { const v = A['phO' + i]; if (isNum(v) && (R.edit || i === 0)) at[i] = R.def[i] + v; }
  } else if (m === 'pos') {
    for (let i = 0; i <= N; i++) { const v = A['phP' + i]; if (isNum(v) && v !== POS_NONE && (R.edit || i === 0 || i === N)) at[i] = o.secOf(R.n.on + v); }
  } else if (m === 'scale' && R.edit) {
    const d = i => { const v = A['phD' + i]; return isNum(v) ? clamp(v, 0.2, 1.8) : 1; };
    // the vowel stays where the singer puts it; the consonants before it are laid back from it, those after it from the end
    let t = R.def[R.a];
    for (let i = R.a - 1; i >= 0; i--) { t -= R.base[i] * d(i); at[i] = t; }
    t = R.def[N];
    for (let i = N - 1; i > R.b; i--) { t -= R.base[i] * d(i); at[i] = t; }
    const vs = at[R.a], ve = at[R.b + 1];
    let W = 0; for (let i = R.a; i <= R.b; i++) W += (R.cl[i] === 'v' ? 3 : 1) * d(i);
    let u = vs; for (let i = R.a; i < R.b; i++) { u += (ve - vs) * (R.cl[i] === 'v' ? 3 : 1) * d(i) / (W || 1); at[i + 1] = u; }
  }
  const S = P.STR[m];
  if (S && R.edit) R.str = R.syms.map((s, i) => { if (S.vowels && R.cl[i] !== 'v') return null; const v = A[P.KEYS[m].str + i]; return isNum(v) ? clamp(v, S.min, S.max) : S.def; });
  return at;
}
function tidyAt(R) { // (no phoneme shorter than MIN, none past the next: the end holds, the start gives way)
  const at = R.at, N = R.syms.length;
  for (let i = 1; i <= N; i++) if (at[i] < at[i - 1] + P.MIN) at[i] = at[i - 1] + P.MIN;
  for (let i = N - 1; i >= 0; i--) if (at[i] > at[i + 1] - P.MIN) at[i] = at[i + 1] - P.MIN;
}
/* How long a phoneme is against the singer's own length (1: as it was) */
P.ratio = (R, i) => { const d = R.def[i + 1] - R.def[i], a = R.at[i + 1] - R.at[i]; return d > 1e-6 ? a / d : 1; };
/* Has the user changed this phoneme (its own value, either edge)? */
P.changed = (R, i, mode) => {
  const A = R.n.attrs || {}, K = P.KEYS[mode];
  if (!K) return false;
  if (R.from === 'none') return timing(A, K).length > 0; // (a word shown whole: whatever its phonemes were given, when they were shown)
  if (mode === 'scale') return isNum(A['phD' + i]) && Math.abs(A['phD' + i] - 1) > 1e-6;
  const own = k => isNum(A[K.len + k]) && (mode !== 'pos' || A[K.len + k] !== POS_NONE) && (mode !== 'offset' || Math.abs(A[K.len + k]) > 1e-6);
  return own(i) || (i + 1 < R.syms.length && own(i + 1)) || (mode === 'pos' && i + 1 === R.syms.length && own(i + 1));
};

/* ================================================================== dragging an edge
   An edge: { r (the row's place in rows), k (the boundary: k < N the left edge of phoneme k, N the end) }. The edge
   between two touching notes is the second one's k = 0 (except VOCALOID's own end, which it keeps). → { lo, hi } (the
   seconds it may go between) or { why } when this singer can't move it. */
P.edgeRange = (rows, r, k, mode, o) => {
  const R = rows[r], N = R.syms.length, prev = r > 0 ? rows[r - 1] : null, next = r + 1 < rows.length ? rows[r + 1] : null;
  if (!P.KEYS[mode]) return { why: 'VoiSona keeps its phoneme timing its own way: change it in VoiSona\'s window' };
  if (R.hold) return { why: R.why };
  if (k > 0 && k < N && !R.edit) return { why: R.why || 'The phonemes of this note are not known here' };
  const leftLimit = () => {
    if (R.adjPrev && prev && prev.j === R.j - 1) return prev.at[prev.syms.length - 1] + P.MIN;
    const pe = R.j > 0 && o && o.notes ? o.secOf(o.notes[R.j - 1].on + o.notes[R.j - 1].dur) : 0;
    return Math.max(0, pe, R.on - 1.8);
  };
  if (mode === 'offset') {
    if (k >= N) return { why: 'The end of a note\'s last phoneme follows the note: make the note longer or shorter' };
    return { lo: k === 0 ? leftLimit() : R.at[k - 1] + P.MIN, hi: R.at[k + 1] - P.MIN };
  }
  if (mode === 'pos') {
    if (k === 0) return { lo: leftLimit(), hi: R.at[1] - P.MIN };
    if (k < N) return { lo: R.at[k - 1] + P.MIN, hi: R.at[k + 1] - P.MIN };
    const hiEnd = next && next.j === R.j + 1 ? next.at[0] : R.end + 0.3; // (never into the next note's first phoneme)
    return { lo: R.at[N - 1] + P.MIN, hi: Math.max(R.at[N - 1] + P.MIN, hiEnd) };
  }
  if (mode === 'scale') {
    if (!R.edit) return { why: R.why || 'The phonemes of this note are not known here' };
    if (k < R.a) { const right = R.at[k + 1]; return { lo: right - R.base[k] * 1.8, hi: right - R.base[k] * 0.2 }; }
    if (k > R.b && k < N) { const right = R.at[k + 1]; return { lo: right - R.base[k] * 1.8, hi: right - R.base[k] * 0.2 }; }
    return { why: 'Synthesizer V Studio 1 keeps the vowel where its note starts: drag a consonant\'s outer edge' };
  }
  return { why: '' };
};
/* The attr an edge put at x (seconds) stands for → { key, value } (value null: the singer's own again). */
P.edgeValue = (R, k, x, mode, o) => {
  const N = R.syms.length;
  if (mode === 'offset') { const v = Math.round((x - R.def[k]) * 1e5) / 1e5; return { key: 'phO' + k, value: Math.abs(v) < 0.0005 ? null : v }; }
  if (mode === 'pos') { const t = Math.round(o.tickOf(Math.max(0, x)) - R.n.on), d = Math.round(o.tickOf(Math.max(0, R.def[k])) - R.n.on); return { key: 'phP' + k, value: k <= N && t === d ? null : t }; }
  if (mode === 'scale') { const len = R.at[k + 1] - x, v = Math.round(clamp(len / (R.base[k] || 1), 0.2, 1.8) * 100) / 100; return { key: 'phD' + k, value: Math.abs(v - 1) < 0.005 ? null : v }; }
  return null;
};
/* The note's attrs with these changes ({ key: value | null }) */
P.withAttrs = (attrs, ch) => {
  const o = Object.assign({}, attrs || {});
  for (const k of Object.keys(ch || {})) { if (ch[k] == null) delete o[k]; else o[k] = ch[k]; }
  return o;
};
/* A phoneme back as the singer has it: its own values (both its edges within its note, and its strength) */
P.resetOne = (R, i, mode) => {
  const K = P.KEYS[mode], ch = {};
  if (!K) return ch;
  if (R.from === 'none') { for (const k of timing(R.n.attrs, K)) ch[k] = null; return ch; } // (all of the word's: P.changed)
  if (mode === 'scale') ch['phD' + i] = null;
  else { ch[K.len + i] = null; if (i + 1 < R.syms.length || mode === 'pos') ch[K.len + (i + 1)] = null; }
  if (K.str) ch[K.str + i] = null;
  return ch;
};

/* ================================================================== the page side */
let UI = null;
const S = {
  rows: [], k: 1, hover: null, drag: null, last: null, tabEl: null, under: null, // (rows: the notes in sight as last drawn — what the pointer finds)
};
const HEADLESS = typeof document === 'undefined';
/* ((1.1.15) the Studio look: the lane as the parameters' one is (studio-tlq-params.js) — its name at the left, blocks in the
   track's color with round corners, the app's font, a close button; no tab row of its own */
const ST = () => { try { return !HEADLESS && document.documentElement.classList.contains('studio'); } catch (e) { return false; } };
const PadY = 9, StGap = 4, StStr = 36;
const RowH = 24, StrH = 42, StrH2 = 34, TabH = 24; // CSS px: the phonemes' row, the strength under it (alone / under the parameters), the tabs
const partNow = () => (UI && (UI.part || (UI.session && UI.session.part))) || null;
const VE = () => (typeof window !== 'undefined' && window.MAPVocalEdit) || null;
const secOf = (p, t) => { const v = VE(); return v && v.secOf ? v.secOf(p, t) : UI && UI.pure ? UI.pure.secOf(p, t) : t / ((p && p.tpq) || 480) / 2; };
const tickOf = (p, s) => { const v = VE(); return v && v.tickOf ? v.tickOf(p, s) : UI && UI.pure ? UI.pure.tickOf(p, s) : s * 2 * ((p && p.tpq) || 480); };
/* the singer's own phonemes for a note, where its project has them and the note's word is still the one read */
function ownOf(n) {
  const s = n && n.src;
  if (!s || typeof s !== 'object') return '';
  if (typeof s.phoneme === 'string' && typeof s.lyric === 'string' && s.lyric === n.lyric) return s.phoneme; // (VOCALOID7)
  if (Array.isArray(s.props) && typeof s.l === 'string' && (s.l === n.lyric || s.l.indexOf(n.lyric + '[') === 0)) { // (VoiSona)
    const get = name => { const p = s.props.find(x => x && x[0] === name); return p && p[1] && typeof p[1].v === 'string' ? p[1].v : ''; };
    return get('Phoneme') || get('DefaultPhoneme');
  }
  return '';
}
const laneOpen = () => { if (HEADLESS) return false; const el = document.getElementById('vc-lane'); return !!el && el.style.display !== 'none' && el.style.display !== ''; };
function look() {
  let L = null; try { L = UI && typeof UI.look === 'function' ? UI.look() : null; } catch (e) {}
  L = L || {};
  // ((1.1.1, round 4) the editor's palette: the app's theme colors, its blue where a part has no color of its own (it
  // was Studio 2's green); without the editor (the tests): the app's dark theme)
  return { part: L.partLine || L.part || '#7fb0e0', ink: L.ink || '#ecece6', muted: L.muted || '#9a9a93', block: L.surface || '#343432', blockHi: L.mute || '#4c4c49', sep: L.panel || '#1a1a18', lane: L.panel || '#1a1a18',
    str: L.rowIn || '#2d2d2b', strLine: L.muted || '#9a9a93', bar: L.bar || '#383836', beat: L.beat || '#30302d', tabBg: L.panel || '#1a1a18', edge: L.line || '#3a3a36', play: L.play || '#7fb0e0', tip: L.panel || '#1a1a18', see: !!L.veil };
}
const redraw = () => { try { UI && UI.redraw && UI.redraw(); } catch (e) {} };
function hint(place, hints) { // (the editor's setHint skips what it shows already)
  try { if (UI && typeof UI.setHint === 'function') UI.setHint(place, hints || []); } catch (e) {}
}
const ms = s => Math.round(s * 1000) + ' ms';
const ctxOf = p => ({ secOf: t => secOf(p, t), tickOf: s => tickOf(p, s), mode: P.modeOf(p), lang: P.langOf(p), own: ownOf, notes: p.notes });
/* the rows in sight (seconds a … b) */
function rowsIn(p, a, b) {
  const ns = p && Array.isArray(p.notes) ? p.notes : [];
  if (!ns.length) return [];
  const o = ctxOf(p), ta = tickOf(p, Math.max(0, a - 2)), tb = tickOf(p, b + 2);
  let lo = 0, hi = ns.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ns[m].on + ns[m].dur < ta) lo = m + 1; else hi = m; }
  let i1 = lo; while (i1 < ns.length && ns[i1].on <= tb) i1++;
  if (i1 <= lo) return [];
  return P.layout(ns, lo, Math.min(ns.length - 1, i1), o);
}
/* the lane's places (canvas px): the phonemes' row, the strength under it, our own tabs at the bottom */
function geoOf(box, G) {
  const k = G.r || 1, lane = laneOpen(), m = P.modeOf(partNow()), str = !!P.STR[m];
  const x0 = isNum(G.x0) && G.x0 > box.x && G.x0 < box.x + box.w ? G.x0 : box.x + 46 * k;
  if (ST()) { const y = box.y + PadY * k, h = RowH * k; return { k, x0, xr: box.x + box.w - closerW() * k, rowY: y, rowH: h, sY: y + h + StGap * k, sH: str ? StStr * k : 0, tabY: box.y + box.h, tabs: 0, str, mode: m, st: true }; }
  const rowY = box.y + 3 * k, rowH = RowH * k, sY = rowY + rowH + 2 * k, sH = str ? (lane ? StrH2 : StrH) * k - 4 * k : 0;
  const tabs = lane ? 0 : TabH * k;
  return { k, x0, xr: box.x + box.w, rowY, rowH, sY, sH, tabY: box.y + box.h - tabs, tabs, str, mode: m };
}
const xOfSec = (G, s) => G.playX + (s - G.now) * G.pps;
const secAtX = (G, x) => G.now + (x - G.playX) / G.pps;
/* what is under the pointer: { kind: 'edge' | 'phon' | 'str' | 'tab', r, k | i, … } */
function hitOf(q, A, G) {
  if (A.tabs && q.y >= A.tabY) return { kind: 'tab', x: q.x };
  if (q.x < A.x0) return null;
  const rows = S.rows, tol = 5 * A.k;
  if (q.y >= A.rowY - 2 * A.k && q.y < A.rowY + A.rowH + 2 * A.k) {
    let best = null, bd = tol;
    rows.forEach((R, r) => {
      const N = R.syms.length;
      for (let k = 0; k <= N; k++) {
        const d = Math.abs(xOfSec(G, R.at[k]) - q.x);
        if (d > bd) continue;
        // (the end of a note that the next one touches is that one's first edge — except VOCALOID's own end, once set)
        const ownEnd = A.mode === 'pos' && isNum(R.n.attrs && R.n.attrs['phP' + N]) && R.n.attrs['phP' + N] !== POS_NONE;
        best = k === N && R.adjNext && rows[r + 1] && !ownEnd ? { kind: 'edge', r: r + 1, k: 0 } : { kind: 'edge', r, k };
        bd = d;
      }
    });
    if (best) return best;
  }
  const s = secAtX(G, q.x);
  for (let r = 0; r < rows.length; r++) {
    const R = rows[r], N = R.syms.length;
    if (s < R.at[0] || s >= R.at[N]) continue;
    for (let i = 0; i < N; i++) if (s >= R.at[i] && s < R.at[i + 1]) {
      if (A.str && q.y >= A.sY && q.y < A.sY + A.sH && R.str && R.str[i] != null) return { kind: 'str', r, i };
      if (q.y >= A.rowY && q.y < A.sY + A.sH + 2 * A.k) return { kind: 'phon', r, i };
    }
  }
  return null;
}
function hoverHints(h) {
  const p = partNow(), m = P.modeOf(p);
  const base = ['Drag the edge between phonemes: Change their lengths', 'Double Click a phoneme: Reset it', m === 'scale' ? 'Drag the line under a phoneme: Its strength' : 'Drag the line under a vowel: Its strength'];
  if (!m) return ['VoiSona keeps its phoneme timing its own way: change it in VoiSona\'s window'];
  if (!h || !S.rows[h.r]) return m === 'pos' ? base.slice(0, 2) : base;
  const R = S.rows[h.r];
  if (h.kind === 'phon' || h.kind === 'str') {
    const i = h.i, len = R.at[i + 1] - R.at[i], rt = P.ratio(R, i), ch = P.changed(R, i, m);
    const whole = R.from === 'none', words = ['\u201c' + R.syms[i] + '\u201d ' + ms(len) + ((ch && !whole) || Math.abs(rt - 1) > 0.02 ? ' (\u00d7' + rt.toFixed(2) + ' of ' + ms(R.def[i + 1] - R.def[i]) + ')' : ch ? ' (its phonemes were changed)' : ' (the singer\'s own)')];
    if (R.str && R.str[i] != null) words.push('Strength ' + (m === 'offset' ? (R.str[i] > 0 ? '+' : '') + R.str[i].toFixed(2) : '\u00d7' + R.str[i].toFixed(2)));
    if (ch && whole) words.push('Double Click: Reset it');
    if (R.why) words.push(R.why); else words.push('Double Click: Reset this phoneme');
    return words;
  }
  if (h.kind === 'edge') { const g = P.edgeRange(S.rows, h.r, h.k, m, ctxOf(p)); return g.why ? [g.why] : ['Drag: Move this edge (Alt: finer)', 'Double Click a phoneme: Reset it']; }
  return base;
}
/* (1.1.1) the cursor over the lane (the editor sets its crosshair after our move: ours goes on after it) */
function cursorTo(e, c) { const L = e && e.target; if (!L || !L.style) return; const set = () => { if (L.style.cursor !== c) L.style.cursor = c; }; if (typeof queueMicrotask === 'function') queueMicrotask(set); else setTimeout(set, 0); }
function apply(id, ch, label) {
  const s = UI && UI.session, p = partNow(); if (!s || !p) return;
  const n = p.notes.find(x => x.id === id); if (!n) return;
  const attrs = P.withAttrs(n.attrs, ch);
  try { s.apply({ t: 'set', id, f: { attrs } }, label); } catch (e) {}
  redraw();
}
function isDouble(q, where) {
  const now = Date.now(), L = S.last, k = S.k || 1;
  const yes = !!L && L.where === where && now - L.at < 420 && Math.abs(L.x - q.x) < 5 * k && Math.abs(L.y - q.y) < 5 * k;
  S.last = yes ? null : { at: now, x: q.x, y: q.y, where };
  return yes;
}
/* Studio: the lane's close button, in a column of its own at the right end ((1.1.15) it lay on the notes' phonemes). With the
   parameters open theirs is the one: the column comes and goes with them, 220 ms */
const CLOSE_W = 44;
const isOver = () => { try { return !!UI.panelOpen('params'); } catch (e) { return false; } };
function closerW() {
  const M = window.MAPMotion, to = S.x && !isOver() ? CLOSE_W : 0;
  if (!M || !M.tween) return to;
  const t = S.xw || (S.xw = M.tween({ value: to, manual: true }));
  if (t.goal !== to) { if (M.live() && S.xOn) { t.to(to, 220, 'files'); if (typeof window.markLayout === 'function') window.markLayout(340); } else t.set(to); }
  return t.at();
}
function closer() {
  if (!ST() || S.x) return;
  let host = null; try { host = UI.panelEl('phon'); } catch (e) {}
  if (!host) return;
  const b = S.x = document.createElement('button'); b.type = 'button'; b.className = 'tq-phon-x st-fade'; b.title = 'Close the phonemes'; b.setAttribute('aria-label', b.title);
  b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 6l8 8M14 6l-8 8"/></svg>';
  for (const t of ['pointerdown', 'mousedown', 'dblclick']) b.addEventListener(t, e => e.stopPropagation());
  b.addEventListener('click', e => { e.stopPropagation(); if (e && e.detail) b.blur(); try { UI.showPanel('phon', false); } catch (er) {} });
  host.appendChild(b);
  const g = document.createElement('div'); g.className = 'vp-grab'; g.title = 'Drag to move the phonemes over or under the notes'; host.appendChild(g); // ((1.1.15) studio-dock.js: the lane's own ground is its notes' phonemes
}
const panel = {
  id: 'phon', label: 'Phoneme Timing', place: 'Phoneme Timing',
  title: 'Phoneme Timing: each note\'s phonemes along the time. Drag their edges',
  icon: '<path d="M4.600 8.600C5.500 7.900 6.500 7.500 7.700 7.500c2.600 0 4.300 1.400 4.300 4.300M12 11.900H7.900c-2.300 0-3.700.900-3.700 2.500 0 1.500 1.200 2.500 3 2.500 2.800 0 4.800-1.800 4.800-5zM12 11.900h7.800c0-2.700-1.500-4.400-3.800-4.400-2.400 0-4 1.700-4 4.400 0 3 1.700 5 4.400 5 1.300 0 2.400-.4 3.100-1.200"/>', // (\u00e6, drawn in the bar's own line)
  height() { const lane = laneOpen(), m = P.modeOf(partNow()), str = !!P.STR[m]; if (ST()) return 2 * PadY + RowH + (str ? StGap + StStr : m ? 0 : 20); return 3 + RowH + 2 + (str ? (lane ? StrH2 : StrH) : m ? 6 : 22) + (lane ? 0 : TabH); }, // (VoiSona: a line saying why it is only shown)
  hints: () => hoverHints(S.hover),
  show(on) { if (on) closer(); if (!on) { S.xOn = false; S.drag = S.hover = null; S.rows = []; hint('', []); } syncTab(); },
  down(e, at, box) {
    const G = UI && UI.G, p = partNow(); if (!G || !p) return;
    const A = geoOf(box, G), q = { x: at.x, y: at.y }, h = hitOf(q, A, G), m = A.mode;
    S.k = A.k;
    if (!h) return;
    if (h.kind === 'tab') { tabClick(q, A, box); return; }
    if (e.button === 2) return;
    const dbl = isDouble(q, h.kind + ':' + (h.r != null ? S.rows[h.r] && S.rows[h.r].n.id : '') + ':' + (h.i != null ? h.i : h.k));
    if (h.kind === 'edge') {
      const R = S.rows[h.r], g = P.edgeRange(S.rows, h.r, h.k, m, ctxOf(p));
      if (g.why) { if (UI.say) UI.say(g.why, 2600); return; }
      S.drag = { kind: 'edge', id: R.n.id, r: h.r, k: h.k, lo: g.lo, hi: g.hi, x0: q.x, s0: R.at[h.k], s: R.at[h.k], moved: false };
      return;
    }
    if (h.kind === 'phon' && dbl) { const R = S.rows[h.r]; if (R.edit || h.i === 0) apply(R.n.id, P.resetOne(R, h.i, m), R.from === 'none' ? 'Reset the word\'s phonemes' : 'Reset the phoneme'); return; }
    if (h.kind === 'str') {
      const R = S.rows[h.r], K = P.KEYS[m], St = P.STR[m];
      if (dbl) { apply(R.n.id, { [K.str + h.i]: null }, 'Reset the strength'); return; }
      S.drag = { kind: 'str', id: R.n.id, r: h.r, i: h.i, v: R.str[h.i], moved: false, y0: q.y, v0: R.str[h.i], St, A };
    }
  },
  move(e, at, box) {
    const G = UI && UI.G, p = partNow(); if (!G || !p) return;
    const A = geoOf(box, G), q = { x: at.x, y: at.y }, d = S.drag;
    if (d && d.kind === 'edge') {
      if (!d.moved && Math.abs(q.x - d.x0) > 2 * A.k) d.moved = true;
      if (d.moved) { const fine = e && e.altKey ? 0.25 : 1; d.s = clamp(d.s0 + (q.x - d.x0) / G.pps * fine, d.lo, d.hi); }
      cursorTo(e, 'ew-resize'); redraw(); return;
    }
    if (d && d.kind === 'str') {
      if (!d.moved && Math.abs(q.y - d.y0) > 2 * A.k) d.moved = true;
      const span = d.St.max - d.St.min, fine = e && e.altKey ? 0.25 : 1;
      d.v = Math.round(clamp(d.v0 - (q.y - d.y0) / (A.sH || 1) * span * fine, d.St.min, d.St.max) * 100) / 100;
      cursorTo(e, 'ns-resize'); redraw(); return;
    }
    const h = hitOf(q, A, G);
    const was = S.hover; S.hover = h && h.kind !== 'tab' ? h : null;
    if (!!was !== !!S.hover || (was && S.hover && (was.r !== S.hover.r || was.i !== S.hover.i || was.k !== S.hover.k || was.kind !== S.hover.kind))) redraw();
    hint('Phoneme Timing', hoverHints(S.hover));
    let c = 'default';
    if (h && h.kind === 'edge') { const g = P.edgeRange(S.rows, h.r, h.k, A.mode, ctxOf(p)); c = g.why ? 'not-allowed' : 'ew-resize'; }
    else if (h && h.kind === 'str') c = 'ns-resize';
    else if (h && h.kind === 'tab') c = 'pointer';
    cursorTo(e, c);
  },
  up(e) {
    const d = S.drag, p = partNow(); S.drag = null;
    if (!d || !p) return redraw();
    const m = P.modeOf(p), R = S.rows.find(x => x.n.id === d.id);
    if (!R || !d.moved) return redraw();
    if (d.kind === 'edge') { const v = P.edgeValue(R, d.k, d.s, m, ctxOf(p)); if (v) apply(d.id, { [v.key]: v.value }, 'Phoneme timing'); return; }
    if (d.kind === 'str') { const K = P.KEYS[m], St = P.STR[m]; apply(d.id, { [K.str + d.i]: Math.abs(d.v - St.def) < 0.005 ? null : d.v }, 'Phoneme strength'); }
  },
  leave() { if (!S.drag) { S.hover = null; hint('', []); redraw(); } },
  cancel() { if (S.drag) { S.drag = null; redraw(); } },
  paint(ctx, box, G) {
    try { paintLane(ctx, box, G); } catch (e) {}
    if (S.hover) hint('Phoneme Timing', hoverHints(S.hover)); // ((1.1.15) the status bar says what the lane shows: also while a strength is dragged, after the edit and after its undo (it kept the value from before)
  },
};
/* our own tabs (the parameter panel closed): "Pitch Deviation/Loudness" opens it, "æ Phoneme Timing" × closes ours */
function tabGeo(A, box) {
  const k = A.k, y = A.tabY, x1 = box.x + 10 * k, w1 = 178 * k, x2 = x1 + w1 + 12 * k, w2 = 128 * k;
  return { y, h: A.tabs, a: { x: x1, w: w1 }, b: { x: x2, w: w2 }, close: { x: x2 + w2 - 18 * k, w: 18 * k } };
}
function tabClick(q, A, box) {
  const T = tabGeo(A, box);
  if (q.x >= T.close.x && q.x < T.close.x + T.close.w) { try { UI.showPanel('phon', false); } catch (e) {} return; }
  if (q.x >= T.a.x && q.x < T.a.x + T.a.w) { try { UI.showPanel('params', true); } catch (e) {} }
}
function paintLane(ctx, box, G) {
  const p = partNow(), C = look(), A = geoOf(box, G), k = A.k, lw = Math.max(1, Math.round(k));
  S.k = k;
  syncTab();
  ctx.save();
  if (!C.see) { ctx.fillStyle = C.lane; ctx.fillRect(box.x, box.y + lw, box.w, box.h - lw); } // ((1.1.1, round 4) in the editor the lane is see-through: the editor laid its thin veil over the roll's ground and the singer's portrait already — no ground of our own over it)
  let FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  if (A.st) { closer(); if (S.x && S.x.hidden !== isOver()) S.x.hidden = isOver(); S.xOn = true; return paintStudio(ctx, box, G, p, C, A); }
  // the left column, under the keyboard: Studio 2's "æ"
  ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '600 ' + (15 * k) + 'px Georgia, "Times New Roman", serif';
  if (A.x0 - box.x > 20 * k) ctx.fillText('\u00e6', box.x + (A.x0 - box.x) / 2, A.rowY + A.rowH / 2);
  if (A.tabs) paintTabs(ctx, box, A, C, FONT);
  ctx.beginPath(); ctx.rect(A.x0, box.y, A.xr - A.x0, (A.tabs ? A.tabY : box.y + box.h) - box.y); ctx.clip();
  // the bars and beats, as the roll's
  try { const own = UI && typeof UI.lines === 'function' && UI.G ? UI.lines(UI.G) : null; if (own) for (const ln of own) if (ln.k < 2) { ctx.fillStyle = ln.k === 0 ? C.bar : C.beat; ctx.fillRect(ln.x, box.y + lw, lw, (A.tabs ? A.tabY : box.y + box.h) - box.y - lw); } } catch (e) {}
  if (!p) { ctx.restore(); return; }
  const m = A.mode, a = secAtX(G, A.x0) , b = secAtX(G, A.xr);
  S.rows = rowsIn(p, a, b);
  const d = S.drag, dRow = d ? S.rows.find(R => R.n.id === d.id) : null;
  if (d && dRow) { // (while dragging: the lane as it will be)
    const ch = d.kind === 'edge' ? (() => { const v = P.edgeValue(dRow, d.k, d.s, m, ctxOf(p)); return v ? { [v.key]: v.value } : {}; })() : { [P.KEYS[m].str + d.i]: Math.abs(d.v - P.STR[m].def) < 0.005 ? null : d.v };
    const ns = p.notes.map(n => (n.id === d.id ? Object.assign({}, n, { attrs: P.withAttrs(n.attrs, ch) }) : n));
    const rows2 = P.layout(ns, S.rows[0].j, S.rows[S.rows.length - 1].j, Object.assign(ctxOf(p), { notes: ns }));
    if (rows2.length === S.rows.length) S.rows = rows2;
  }
  const fs = Math.round(11 * k * 10) / 10;
  ctx.font = '400 ' + fs + 'px ' + FONT; ctx.textBaseline = 'middle';
  const hov = S.hover, wOf = t => { const mm = ctx.measureText(t); return mm && mm.width > 0 ? mm.width : String(t).length * 6.5 * k; };
  S.rows.forEach((R, r) => {
    const N = R.syms.length, x0 = xOfSec(G, R.at[0]), x1 = xOfSec(G, R.at[N]);
    if (x1 < A.x0 || x0 > A.xr) return;
    // the note's phonemes: one light block, a thin line between two phonemes
    ctx.globalAlpha = R.hold ? 0.5 : 1;
    ctx.fillStyle = C.block; ctx.fillRect(x0, A.rowY, Math.max(lw, x1 - x0), A.rowH);
    if (A.str && R.str) { ctx.fillStyle = C.str; ctx.fillRect(x0, A.sY, Math.max(lw, x1 - x0), A.sH); }
    for (let i = 0; i < N; i++) {
      const xa = xOfSec(G, R.at[i]), xb = xOfSec(G, R.at[i + 1]), w = xb - xa, on = hov && hov.r === r && hov.i === i;
      if (on) { ctx.fillStyle = C.blockHi; ctx.fillRect(xa, A.rowY, w, A.rowH); }
      if (i > 0) { ctx.fillStyle = C.sep; ctx.fillRect(Math.round(xa), A.rowY, lw, A.rowH + (A.sH ? A.sH + 2 * k : 0)); }
      const ch = P.changed(R, i, m), rt = P.ratio(R, i);
      if (ch) { ctx.fillStyle = C.part; ctx.fillRect(xa, A.rowY, w, Math.max(lw, 2 * k)); } // (changed: a line in the track's color along its top)
      // the symbol (the hovered one in the track's color, as Studio 2 shows it)
      if (w > 7 * k) {
        const t = R.from === 'none' ? String(R.syms[i]) : R.syms[i];
        ctx.fillStyle = on ? C.part : R.from === 'none' ? C.muted : C.ink;
        ctx.font = (R.from === 'none' ? 'italic 400 ' : '400 ') + fs + 'px ' + FONT;
        let tx = t; if (wOf(tx) > w - 4 * k) { while (tx.length > 1 && wOf(tx + '\u2026') > w - 4 * k) tx = tx.slice(0, -1); tx = tx.length < t.length ? tx + '\u2026' : tx; }
        ctx.textAlign = w > wOf(tx) + 8 * k ? 'center' : 'left';
        ctx.fillText(tx, ctx.textAlign === 'center' ? (xa + xb) / 2 : xa + 2 * k, A.rowY + A.rowH / 2 + 0.5 * k);
        // its length against the singer's own, when changed and there is room
        if (((ch && R.from !== 'none') || Math.abs(rt - 1) > 0.02) && w > wOf(tx) + 44 * k) { ctx.font = '400 ' + (fs * 0.85) + 'px ' + FONT; ctx.fillStyle = C.part; ctx.textAlign = 'right'; ctx.fillText('\u00d7' + rt.toFixed(2), xb - 3 * k, A.rowY + A.rowH / 2 + 0.5 * k); ctx.font = '400 ' + fs + 'px ' + FONT; }
      }
      // the strength: a line across the phoneme (up: stronger), the part under it filled when it is changed
      if (A.str && R.str && R.str[i] != null) {
        const St = P.STR[m], v = R.str[i], y = A.sY + 3 * k + (St.max - v) / (St.max - St.min) * (A.sH - 6 * k), changed = Math.abs(v - St.def) > 0.004;
        ctx.globalAlpha = changed ? 0.45 : 0.14; ctx.fillStyle = changed ? C.part : C.strLine; ctx.fillRect(xa + lw, y, w - lw, A.sY + A.sH - y);
        ctx.globalAlpha = R.hold ? 0.5 : 1; ctx.fillStyle = changed ? C.part : C.strLine; ctx.fillRect(xa + lw, Math.round(y), w - lw, Math.max(lw, 1.5 * k));
      }
    }
    ctx.globalAlpha = 1;
    // a block for a note whose phonemes are not known: a dotted edge says so
    if (R.from === 'none') { ctx.strokeStyle = C.muted; ctx.lineWidth = lw; ctx.setLineDash([2 * k, 2 * k]); ctx.strokeRect(x0 + 0.5, A.rowY + 0.5, Math.max(lw, x1 - x0) - 1, A.rowH - 1); ctx.setLineDash([]); }
  });
  // the edge being dragged / under the pointer: a light line across the row
  const E = d && d.kind === 'edge' ? S.rows.find(R => R.n.id === d.id) : hov && hov.kind === 'edge' ? S.rows[hov.r] : null, Ek = d && d.kind === 'edge' ? d.k : hov ? hov.k : 0;
  if (E && E.at[Ek] != null) { const x = xOfSec(G, E.at[Ek]); ctx.fillStyle = C.part; ctx.fillRect(Math.round(x) - lw, A.rowY - 2 * k, 2 * lw, A.rowH + 4 * k + (A.sH ? A.sH + 2 * k : 0)); }
  // what is under the pointer, written at the right of the row
  const hv = d && dRow ? { kind: d.kind === 'edge' ? 'phon' : 'str', r: S.rows.indexOf(S.rows.find(R => R.n.id === d.id)), i: d.kind === 'edge' ? Math.max(0, Math.min((dRow.syms.length - 1), d.k)) : d.i } : hov;
  if (hv && (hv.kind === 'phon' || hv.kind === 'str') && S.rows[hv.r]) {
    const R = S.rows[hv.r], i = hv.i, len = R.at[i + 1] - R.at[i], txt = '\u201c' + R.syms[i] + '\u201d  ' + ms(len) + (R.str && R.str[i] != null ? '   strength ' + (m === 'offset' ? (R.str[i] > 0 ? '+' : '') + R.str[i].toFixed(2) : '\u00d7' + R.str[i].toFixed(2)) : '');
    ctx.font = '500 ' + fs + 'px ' + FONT; const tw = wOf(txt) + 14 * k, xb = Math.min(A.xr - tw - 6 * k, Math.max(A.x0 + 4 * k, xOfSec(G, R.at[i + 1]) + 6 * k)), yb = A.str ? A.sY + 2 * k : A.rowY + A.rowH + 1 * k;
    ctx.globalAlpha = 0.92; ctx.fillStyle = C.tip; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(xb, yb, tw, 18 * k, 4 * k); else ctx.rect(xb, yb, tw, 18 * k); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.fillText(txt, xb + 7 * k, yb + 9 * k + 0.5 * k);
  }
  // VoiSona: shown, not changed here
  if (!m) { ctx.font = '400 ' + fs + 'px ' + FONT; ctx.fillStyle = C.muted; ctx.textAlign = 'left'; ctx.fillText('Phoneme timing here is for Synthesizer V and VOCALOID voices: VoiSona keeps its own (change it in VoiSona\'s window)', A.x0 + 10 * k, A.sY + 10 * k); }
  // the playhead, as on the roll
  if (isNum(G.playX)) { ctx.globalAlpha = 0.85; ctx.fillStyle = C.play; ctx.fillRect(Math.round(G.playX), box.y + lw, lw, (A.tabs ? A.tabY : box.y + box.h) - box.y - lw); ctx.globalAlpha = 1; }
  ctx.restore();
}
/* the Studio look (ST) */
function paintStudio(ctx, box, G, p, C, A) {
  const k = A.k, lw = Math.max(1, Math.round(k)), type = getComputedStyle(document.documentElement).getPropertyValue('--st-type').trim() || 'system-ui, sans-serif';
  const pure = UI.pure || {}, mix = typeof pure.mix === 'function' ? pure.mix : (a => a), font = (w, s) => { ctx.font = w + ' ' + Math.round(s * k * 10) / 10 + 'px ' + type; };
  const round = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
  const base = mix(C.lane, C.part, 0.32), baseHi = mix(C.lane, C.part, 0.5), plain = mix(C.lane, C.ink, 0.1), plainHi = mix(C.lane, C.ink, 0.18), track = mix(C.lane, C.ink, 0.045);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillStyle = C.muted; font(500, 11);
  if (A.x0 - box.x > 60 * k) { ctx.fillText('Phonemes', A.x0 - 9 * k, A.rowY + A.rowH / 2 + 0.5 * k); if (A.sH) ctx.fillText('Strength', A.x0 - 9 * k, A.sY + A.sH / 2 + 0.5 * k); }
  if (A.xr < box.x + box.w - 1) { ctx.fillStyle = C.bar; ctx.fillRect(Math.round(A.xr), box.y + lw, lw, box.h - lw); }
  ctx.beginPath(); ctx.rect(A.x0, box.y, A.xr - A.x0, box.h); ctx.clip();
  try { for (const ln of UI.lines(UI.G)) if (ln.k < 2) { ctx.fillStyle = ln.k === 0 ? C.bar : C.beat; ctx.fillRect(ln.x, box.y + lw, lw, box.h - lw); } } catch (e) {}
  if (!p) { ctx.restore(); return; }
  const m = A.mode;
  S.rows = rowsIn(p, secAtX(G, A.x0), secAtX(G, A.xr));
  const d = S.drag, dRow = d ? S.rows.find(R => R.n.id === d.id) : null;
  if (d && dRow) { // (while dragging: the lane as it will be)
    const ch = d.kind === 'edge' ? (() => { const v = P.edgeValue(dRow, d.k, d.s, m, ctxOf(p)); return v ? { [v.key]: v.value } : {}; })() : { [P.KEYS[m].str + d.i]: Math.abs(d.v - P.STR[m].def) < 0.005 ? null : d.v };
    const ns = p.notes.map(n => (n.id === d.id ? Object.assign({}, n, { attrs: P.withAttrs(n.attrs, ch) }) : n));
    const rows2 = P.layout(ns, S.rows[0].j, S.rows[S.rows.length - 1].j, Object.assign(ctxOf(p), { notes: ns }));
    if (rows2.length === S.rows.length) S.rows = rows2;
  }
  const hov = S.hover, gap = Math.max(1, 1.5 * k), r0 = 5 * k, wOf = t => ctx.measureText(t).width;
  S.rows.forEach((R, r) => {
    const N = R.syms.length, x0 = xOfSec(G, R.at[0]), x1 = xOfSec(G, R.at[N]);
    if (x1 < A.x0 || x0 > A.xr) return;
    const known = R.from !== 'none', dim = R.hold ? 0.5 : 1;
    for (let i = 0; i < N; i++) {
      const xa = xOfSec(G, R.at[i]), xb = xOfSec(G, R.at[i + 1]) - gap, w = xb - xa, on = hov && hov.r === r && hov.i === i; if (w <= 0) continue;
      const lone = Math.min(r0, w / 2), ch = P.changed(R, i, m), rt = P.ratio(R, i);
      ctx.globalAlpha = dim; ctx.fillStyle = known ? (on ? baseHi : base) : on ? plainHi : plain;
      round(xa, A.rowY, w, A.rowH, [i ? Math.min(lone, 2 * k) : lone, i < N - 1 ? Math.min(lone, 2 * k) : lone, i < N - 1 ? Math.min(lone, 2 * k) : lone, i ? Math.min(lone, 2 * k) : lone]); ctx.fill();
      if (ch) { ctx.fillStyle = C.part; ctx.fillRect(xa, A.rowY + A.rowH - 2 * k, w, 2 * k); } // (changed by hand: a line in the track's color under it)
      if (w > 7 * k) {
        font(known ? 540 : 480, 11.5); ctx.fillStyle = known ? C.ink : C.muted;
        const t = String(R.syms[i]); let tx = t; if (wOf(tx) > w - 4 * k) { while (tx.length > 1 && wOf(tx + '\u2026') > w - 4 * k) tx = tx.slice(0, -1); tx = tx.length < t.length ? tx + '\u2026' : tx; }
        const tw = wOf(tx), mid = w > tw + 8 * k; ctx.textAlign = mid ? 'center' : 'left';
        ctx.fillText(tx, mid ? (xa + xb) / 2 : xa + 2 * k, A.rowY + A.rowH / 2 + 0.5 * k);
        if (((ch && known) || Math.abs(rt - 1) > 0.02) && w > tw + 48 * k) { font(500, 10); ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.fillText('\u00d7' + rt.toFixed(2), xb - 5 * k, A.rowY + A.rowH / 2 + 0.5 * k); }
      }
      if (A.str && R.str && R.str[i] != null) { // the strength: filled up to it, stronger up
        const St = P.STR[m], v = R.str[i], y = A.sY + 2 * k + (St.max - v) / (St.max - St.min) * (A.sH - 4 * k), changed = Math.abs(v - St.def) > 0.004;
        ctx.save(); round(xa, A.sY, w, A.sH, lone); ctx.clip();
        ctx.fillStyle = track; ctx.fillRect(xa, A.sY, w, A.sH);
        ctx.fillStyle = changed || on ? baseHi : base; ctx.globalAlpha = dim * (changed || on ? 0.9 : 0.6); ctx.fillRect(xa, y, w, A.sY + A.sH - y);
        ctx.globalAlpha = dim; ctx.fillStyle = C.part; ctx.fillRect(xa, Math.round(y - k), w, 2 * k);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  });
  const E = d && d.kind === 'edge' ? S.rows.find(R => R.n.id === d.id) : hov && hov.kind === 'edge' ? S.rows[hov.r] : null, Ek = d && d.kind === 'edge' ? d.k : hov ? hov.k : 0;
  if (E && E.at[Ek] != null) { const x = xOfSec(G, E.at[Ek]) - gap / 2; ctx.fillStyle = C.ink; round(x - 1.25 * k, A.rowY - 2 * k, 2.5 * k, A.rowH + 4 * k, 1.25 * k); ctx.fill(); }
  const hv = d && dRow ? { kind: d.kind === 'edge' ? 'phon' : 'str', r: S.rows.findIndex(R => R.n.id === d.id), i: d.kind === 'edge' ? Math.max(0, Math.min(dRow.syms.length - 1, d.k)) : d.i } : hov;
  if (hv && (hv.kind === 'phon' || hv.kind === 'str') && S.rows[hv.r]) {
    const R = S.rows[hv.r], i = hv.i, s = R.str && R.str[i] != null ? R.str[i] : null, txt = R.syms[i] + '   ' + ms(R.at[i + 1] - R.at[i]) + (s != null ? '   strength ' + (m === 'offset' ? (s > 0 ? '+' : '') + s.toFixed(2) : '\u00d7' + s.toFixed(2)) : '');
    font(540, 11); const tw = wOf(txt) + 16 * k, h = 21 * k, xb = Math.min(A.xr - tw - 6 * k, Math.max(A.x0 + 4 * k, xOfSec(G, R.at[i + 1]) + 8 * k)), yb = A.str ? A.sY + (A.sH - h) / 2 : A.rowY + (A.rowH - h) / 2;
    ctx.globalAlpha = 0.95; ctx.fillStyle = C.block; round(xb, yb, tw, h, 6 * k); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.fillText(txt, xb + 8 * k, yb + h / 2 + 0.5 * k);
  }
  if (!m) { font(480, 11.5); ctx.fillStyle = C.muted; ctx.textAlign = 'left'; ctx.fillText('Phoneme timing here is for Synthesizer V and VOCALOID voices: VoiSona keeps its own (change it in VoiSona\'s window)', A.x0 + 10 * k, A.sY + 8 * k); }
  if (isNum(G.playX)) { ctx.fillStyle = C.play; ctx.fillRect(Math.round(G.playX), box.y + lw, lw, box.h - lw); }
  ctx.restore();
}
function paintTabs(ctx, box, A, C, FONT) {
  const k = A.k, T = tabGeo(A, box), fs = Math.round(12 * k * 10) / 10;
  ctx.globalAlpha = C.see ? 0.55 : 1; ctx.fillStyle = C.tabBg; ctx.fillRect(box.x, T.y, box.w, T.h); ctx.globalAlpha = 1;
  ctx.fillStyle = C.edge; ctx.fillRect(box.x, T.y, box.w, Math.max(1, Math.round(k))); ctx.fillRect(box.x, T.y + T.h - Math.max(1, Math.round(k)), box.w, Math.max(1, Math.round(k)));
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const cy = T.y + T.h / 2;
  // "∿ Pitch Deviation/Loudness" (not shown: gray) — a small wave drawn, then the words
  ctx.strokeStyle = C.muted; ctx.lineWidth = 1.3 * k; ctx.beginPath(); ctx.moveTo(T.a.x + 1 * k, cy + 2 * k); ctx.bezierCurveTo(T.a.x + 5 * k, cy - 7 * k, T.a.x + 8 * k, cy - 6 * k, T.a.x + 10 * k, cy); ctx.bezierCurveTo(T.a.x + 12 * k, cy + 5 * k, T.a.x + 14 * k, cy + 3 * k, T.a.x + 16 * k, cy - 3 * k); ctx.stroke();
  ctx.font = '400 ' + fs + 'px ' + FONT; ctx.fillStyle = C.muted; ctx.fillText('Pitch deviation/Loudness', T.a.x + 22 * k, cy + 0.5 * k);
  ctx.font = '600 ' + (14 * k) + 'px Georgia, "Times New Roman", serif'; ctx.fillStyle = C.ink; ctx.fillText('\u00e6', T.b.x, cy + 0.5 * k);
  ctx.font = '600 ' + fs + 'px ' + FONT; ctx.fillText('Phoneme Timing', T.b.x + 16 * k, cy + 0.5 * k);
  ctx.font = '400 ' + (13 * k) + 'px ' + FONT; ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.fillText('\u00d7', T.close.x + T.close.w / 2, cy);
}
/* (1.1.1) Our tab among the parameter panel's own tabs (vocalcurves.js lays them out anew when they change: ours goes
   back in), as Studio 2's "æ Phoneme Timing" beside "Pitch Deviation/Loudness": a click shows or hides the lane. */
function syncTab() {
  if (HEADLESS) return;
  const lane = document.getElementById('vc-lane'), box = lane && lane.querySelector('.vc-tabs');
  if (!box) return;
  let t = S.tabEl;
  if (!t) {
    t = S.tabEl = document.createElement('span'); t.className = 'vc-tab vp-tab'; t.setAttribute('role', 'tab');
    const ae = document.createElement('span'); ae.textContent = '\u00e6'; ae.setAttribute('aria-hidden', 'true'); ae.style.cssText = 'font:600 14px Georgia,"Times New Roman",serif;color:inherit';
    const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'vc-tn'; nb.textContent = 'Phoneme Timing'; nb.title = 'Phoneme Timing: show or hide the phonemes\' lane';
    nb.addEventListener('click', e => { if (e && e.detail) nb.blur(); toggle(); });
    const xb = document.createElement('button'); xb.type = 'button'; xb.className = 'vc-tx'; xb.textContent = '\u00d7'; xb.title = 'Close the Phoneme Timing lane'; xb.setAttribute('aria-label', 'Close the Phoneme Timing lane');
    xb.addEventListener('click', e => { if (e && e.detail) xb.blur(); try { UI.showPanel('phon', false); } catch (e) {} });
    t.append(ae, nb, xb);
  }
  const open = isOpen();
  if (t.getAttribute('aria-selected') !== String(open)) t.setAttribute('aria-selected', String(open));
  const xb = t.querySelector('.vc-tx'); if (xb && xb.hidden !== !open) xb.hidden = !open;
  if (t.parentNode !== box) { const plus = box.querySelector('.vc-plus'); box.insertBefore(t, plus || null); }
}
let api = null; // (registerPanel's: open / close / toggle / isOpen)
const isOpen = () => !!(api && api.isOpen && api.isOpen());
function toggle() { if (api) api.toggle(); else if (UI && UI.showPanel) UI.showPanel('phon'); redraw(); }

/* ---- the commands (the menu bar's Modify → Reset Phonemes / Reset Timing and Phonemes; View → the lane) ---- */
function chosen() { const p = partNow(), ids = UI && UI.selection ? UI.selection : []; if (!p) return []; const S2 = new Set(ids); return p.notes.filter(n => S2.has(n.id)); }
function resetPhonemes() {
  const ns = chosen().filter(n => n.phon);
  if (!ns.length) return false;
  try { UI.session.apply(ns.map(n => ({ t: 'set', id: n.id, f: { phon: '' } })), 'Reset phonemes'); } catch (e) { return false; }
  redraw(); return true;
}
function resetTiming() {
  const ns = chosen().filter(n => n.phon || P.hasTiming(n.attrs));
  if (!ns.length) return false;
  try { UI.session.apply(ns.map(n => ({ t: 'set', id: n.id, f: { phon: '', attrs: P.strip(n.attrs) } })), 'Reset timing and phonemes'); } catch (e) { return false; }
  redraw(); return true;
}

function attach(ui) {
  if (!ui || UI === ui) return !!ui;
  UI = ui;
  try { api = ui.registerPanel(panel); } catch (e) { UI = null; return false; }
  try {
    ui.registerCommand('phonemeLane', () => { toggle(); return true; });
    ui.registerCommand('resetPhonemes', resetPhonemes, () => chosen().some(n => n.phon));
    ui.registerCommand('resetTiming', resetTiming, () => chosen().some(n => n.phon || P.hasTiming(n.attrs)));
  } catch (e) {}
  // our tab among the parameter panel's, every frame (that panel lays out its tabs again when they change)
  try { if (ui.registerUnder) S.under = ui.registerUnder({ id: 'phonTab', order: 99, paint() { syncTab(); } }); } catch (e) {}
  try { ui.on('part', () => { S.drag = S.hover = null; S.rows = []; }); ui.on('mode', m => { if (!m) { S.drag = S.hover = null; S.rows = []; } }); } catch (e) {}
  return true;
}

const out = { attach, panel, pure: P };
Object.assign(out, P);
if (typeof module === 'object' && module && module.exports) module.exports = out;
if (typeof window !== 'undefined') {
  window.MAPVocalPhon = out;
  if (!attach(window.MAPVocalUI)) window.addEventListener('DOMContentLoaded', () => attach(window.MAPVocalUI));
}
})();
