// (1.1.10) websing: copied from Cantora src/synth/phonemizers/it.js
// Italian phonemizer (G2P): Italian spelling -> unified phoneme symbols (src/synth/phonemes.js).
//
// Rule-based, tuned for singing (standard / "lyric diction" pronunciation):
//   * vowels a e i o u; è -> eh, ò -> ao (open), é ó closed; unstressed e / o are always closed. Without a
//     written accent the stressed vowel (penultimate syllable by default, the last one for truncated words
//     like "amor") is opened by: a small lexicon (bello, cosa, notte, …), "uo" (cuore, buono), "ie" (piede,
//     pensiero) and suffixes (-ente/-ento, -enza, -endo, -ello in longer words, -oria / -ozio)
//   * c / g: ce ci -> ch, ge gi -> jh, the i of cia cio ciu gia gio giu (and scia, glia) is silent; ch gh hard
//   * gli -> l y (palatal lateral), gn -> ny, sc + e/i -> sh; these, and ts/dz, are long between vowels
//     (figlio = f i l | l y o, sogno = s o ny | ny o, pesce = p e sh | sh e)
//   * z: dz at the start of a word (zero, zona) except zio, zitto, zucchero …; ts after a consonant
//     (canzone, forza) except pranzo, romanzo …; intervocalic z / zz is a geminate t ts (grazie, pizza) or
//     d dz (mezzo, azzurro, -izzare verbs)
//   * s: z between vowels (rosa, chiesa) and before voiced consonants (sbaglio, smettere); voiceless in casa,
//     cosa, così, mese … and in -oso / -osa adjectives (famoso)
//   * r -> dx (tap), rr -> rr (trill), qu -> k w, gu + vowel -> g w, cq -> k k, h is silent
//   * double consonants are geminated by repeating the consonant (notte = n ao t | t e); a geminated
//     affricate is stop + affricate (faccia = f a t | ch a, oggi = ao d | jh i)
//   * n -> ng before k / g (anche, lingua) and m before p / b / m, also into the next note (ctx.next)
//   * i / u before a vowel are glides (piano = p y a | n o, uomo = w ao | m o); mio, tuo, via, due, zio …
//     keep the hiatus; ai ei oi au eu ui are falling diphthongs in one syllable (mai, poi, lui)
//   * elision: l'amore, dell'anima, c'è, gl'occhi, anch'io, un'altra; truncation: po', amor, cuor
//   * several words on one note ("ti amo", "ti_amo", "ti‿amo") are joined with synalepha: the vowels that
//     meet share one syllable
//   * digits are spelled out (3 -> tre, 21 -> ventuno)
// Syllables follow Italian rules: one consonant goes to the next syllable, geminates split, s + consonant
// and obstruent + l / r start the next syllable (pa-sta, ma-dre), other clusters split after the first
// consonant (can-to, al-to).

export const meta = { id: 'it', name: 'Italian', native: 'Italiano' };

// ---------------------------------------------------------------------------------------------------------
// Character helpers

const V5 = new Set(['a', 'e', 'i', 'o', 'u']);
const APOS_RE = /[’‘ʼ`´′]/g;
const VOWEL_LETTERS_RE = /[aeiouàáâèéêìíîòóôùúûäëïöü]/g;
const LETTER_MAP = {
  'ñ': 'gn', 'ç': 's', 'ß': 'ss', 'æ': 'e', 'œ': 'e', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 't', 'ı': 'i',
};

/** Remove accents (and the internal voicing markers ſ ʦ ʣ). */
function strip(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ſ/g, 's').replace(/[ʦʣ]/g, 'z');
}

/** Per-letter accent marks of a string (same length as strip(s)). */
function marksOf(s) {
  const out = [];
  for (const ch of String(s).normalize('NFD')) {
    if (ch >= '̀' && ch <= 'ͯ') { if (out.length) out[out.length - 1] = ch; continue; }
    out.push('');
  }
  return out;
}

const vowelCount = (s) => (String(s).match(VOWEL_LETTERS_RE) || []).length;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------------------------------------------------------------------------------------------------------
// Lexicon: respellings that carry stress / vowel quality (è ò open, é ó closed, ì ù stressed in hiatus)
// and voicing (ſ = voiceless s, ʦ = ts, ʣ = dz). The key is the respelling without accents and markers.

const LEX_WORDS = `
bèllo bèlla bèlli bèlle bèn bène cièlo cièli tèmpo tèmpi sèmpre gènte gènti tèrra tèrre guèrra guèrre
fèsta fèste tèsta tèste sètte dièci mèʣʣo mèʣʣa mèʣʣi mèʣʣe vècchio vècchia vècchi vècchie spècchio
lèi sèi ièri piède pièdi èra èro èri èrano ècco èssere cèrto cèrta cèrti cèrte tènero tènera tèneri
zèro trèno invèrno etèrno etèrna infèrno mèla lètto pètto pènso pènsi pènsa sènso vèrso vèrsi pèrso pèrsa
prèsto prèʦʦo pèʦʦo fèbbre mèdico sècolo sècoli cèlebre mèrito èlena finèstra finèstre maèstro maèstra
tempèsta lèttera lèttere mèglio spèro rèsta gèlo pèrla pèrle fèrro pèlle tèrzo cèntro rè èh bèh èrba
lèggere pèrdere brève sèdia prèmio bèstia època pianèta poèta poèma problèma sistèma tèma desidèrio
misèria matèria mistèro sincèro intèro settèmbre novèmbre dicèmbre venèʦia giusèppe
còſa còſe qualcòſa ròsa ròse spòsa spòse spòso spòsi dònna dònne nònna nònno nòtte nòtti òtto òggi pòi
pòco pòca pòchi pòche pòrta pòrte mòrte fòrte fòrti còrpo còrpi pòsto pòsti nòstro nòstra nòstri nòstre
vòstro vòstra vòstri vòstre nòve òro còro còre còr mòda nòta nòte pròprio pròpria vòlta vòlte fòglia
fòglie vòglia vòglio òcchio òcchi còllo tròno tòno pòvero pòvera pòveri pòpolo òpera nòbile òttimo
hò nò sò dò stò òh tròppo tròppa mòdo pòrto mòrto òrto pòsso piòggia giòia còmodo scòglio pròva nòvo
fòco tròvo tròva ròba scòpo fòlla gònna buonanòtte stanòtte meʣʣanòtte
marìa magìa magìe bugìa bugìe poesìa poesìe fantasìa fantasìe follìa follìe allegrìa malinconìa armonìa
armonìe melodìa melodìe nostalgìa gelosìa gelosìe compagnìa compagnìe pazzìa scìa osterìa pizzerìa
gallerìa lotterìa strategìa regìa lucìa farmacìa farmacìe simpatìa polizìa malattìa malattìe sinfonìa
agonìa energìa energìe addìo oblìo mormorìo fruscìo leggìo pendìo desìo brìo paùra baùle
caſa caſe caſetta coſì meſe meſi naſo naſi peſo peſi riſo chiuſo chiuſa chiuſi chiuſe giraſole
`;

/** @type {Map<string, string>} plain word -> respelling */
const LEX = new Map();
for (const r of LEX_WORDS.split(/\s+/)) if (r) LEX.set(strip(r), r);

/** Truncated words written with a final apostrophe. */
const TRUNC = new Map([['po', 'pò'], ['be', 'bè'], ['mo', 'mò'], ['to', 'tò']]);

/** Stressed "ie" that stays closed. */
const IE_CLOSED = new Set(['pieno', 'piena', 'pieni', 'piene']);
/** -ento / -enti words with a closed e. */
const ENT_CLOSED = new Set(['venti', 'trenta']);

/** Greek-derived endings with a stressed i: biologia, filosofia, economia, democrazia … */
const GREEK_IA_RE = /(?:logi|grafi|sofi|foni|nomi|pati|fobi|ofili|metri|scopi|terapi|crazi|archi)[ae]$/;

function lexLookup(w) {
  const key = strip(w);
  const r = LEX.get(key);
  if (!r) return null;
  if (key === w) return r;
  // the user typed accents: use the respelling only when it carries the same ones
  const wm = marksOf(w);
  const rm = marksOf(r);
  const base = [...key];
  for (let i = 0; i < wm.length; i++) {
    if (!wm[i]) continue;
    if (wm[i] === rm[i]) continue;
    if ((base[i] === 'i' || base[i] === 'u') && rm[i]) continue; // ì / í: only stress
    return null;
  }
  return r;
}

/** Mark z voicing exceptions with ʦ / ʣ. */
function markZ(s) {
  if (/[ʦʣ]/.test(s)) return s;
  let w = s;
  // word-initial z is dz except in these
  if (/^z(?:[iì][aeiouàèéìòù]|itt|ucc|amp|app|upp|occ|ecc|uf|olf|opp|ing)/.test(w)) w = 'ʦ' + w.slice(1);
  // voiced zz
  w = w.replace(/(mezz|azzurr|brezz|olezz)/g, (m) => m.replace('zz', 'ʣʣ'));
  w = w.replace(/^(gazz|rozz)/, (m) => m.replace('zz', 'ʣʣ'));
  w = w.replace(/^razz([oi])$/, 'raʣʣ$1');
  // -izzare verbs (realizzare, organizza) but not pizza, pizzeria, indirizzo
  const k = w.lastIndexOf('izz');
  if (k > 0 && vowelCount(w.slice(0, k)) >= 2 && !/indirizz/.test(w) && V5.has(strip(w[k + 3] || ''))) {
    w = w.slice(0, k) + 'iʣʣ' + w.slice(k + 3);
  }
  // voiced z after a consonant
  w = w.replace(/(pran|roman|bron|zan|ron)z/g, '$1ʣ').replace(/benzin/g, 'benʣin').replace(/donzell/g, 'donʣell');
  w = w.replace(/^orz([oi])$/, 'orʣ$1');
  // voiced single z between vowels (ozono, azalea, azoto, bizantino)
  w = w.replace(/ozon/g, 'oʣon').replace(/azal/g, 'aʣal').replace(/azot/g, 'aʣot').replace(/bizant/g, 'biʣant');
  return w;
}

/** Voiceless s in -oso / -osa adjectives (famoso, amorosa) */
function markS(s) {
  if (/ſ/.test(s)) return s;
  if (/os[aeio]$/.test(s) && vowelCount(s) >= 3) return s.replace(/s([aeio])$/, 'ſ$1');
  return s;
}

/** Respell a content word (no apostrophes): lexicon, stressed-i endings, hiatus monosyllables, voicing. */
function respell(w) {
  const lex = lexLookup(w);
  if (lex) return { text: markZ(lex), lex: true };
  let s = w;
  const hasAccent = /[̀-ͯ]/.test(s.normalize('NFD'));
  if (!hasAccent) {
    const g = GREEK_IA_RE.exec(s);
    if (g) s = s.slice(0, s.length - 2) + 'ì' + s.slice(-1);
    // mio, tuo, via, due, zio, Dio, io: one weak + one strong vowel and nothing else -> hiatus, weak stressed
    const m = /^([^aeiouàèéìíòóùú]*)([iu])([aeo])$/.exec(s);
    if (m) {
      const pre = m[1];
      const silent = m[2] === 'i' ? /(?:c|g|h)$/.test(pre) : /(?:q|g)$/.test(pre);
      if (!silent) s = pre + (m[2] === 'i' ? 'ì' : 'ù') + m[3];
    }
  }
  return { text: markS(markZ(s)), lex: false };
}

/** Join an elided word to what follows ("l" + "amore", "c" + "è", "gl" + "occhi"). */
function joinPrefix(p, rest) {
  const r = p ? rest.replace(/^h/, '') : rest;
  const first = strip(r[0] || '');
  let q = p;
  if (/gl$/.test(q) && first && first !== 'i') q += 'i';
  else if (/[cg]$/.test(q) && /[aou]/.test(first)) q += 'i';
  return q + r;
}

/**
 * Normalise a word and resolve apostrophes.
 * @returns {{ text: string, lex: boolean }}
 */
function prepareWord(word) {
  let w = '';
  for (const ch of word) w += LETTER_MAP[ch] ?? ch;
  w = w.replace(/[^\p{Script=Latin}'ſʦʣ]/gu, '').replace(/^'+/, '');
  if (!w) return { text: '', lex: false };
  if (/'$/.test(w)) {
    w = w.replace(/'+$/, '');
    const t = TRUNC.get(strip(w));
    if (t && !/'/.test(w)) w = t;
    else if (/[aeiou]$/.test(w) && !/[̀-ͯ]/.test(w.normalize('NFD'))) {
      // informal accent: e' = è, perche' = perché, piu' = più, puo' = può, citta' = città
      const v = w[w.length - 1];
      const acc = v === 'e' ? (/(?:ch|tr|^n|^s)e$/.test(w) ? 'é' : 'è') : { a: 'à', i: 'ì', o: 'ò', u: 'ù' }[v];
      w = w.slice(0, -1) + acc;
    }
  }
  const parts = w.split(/'+/).filter(Boolean);
  if (!parts.length) return { text: '', lex: false };
  const content = respell(parts[parts.length - 1]);
  let text = content.text;
  for (let i = parts.length - 2; i >= 0; i--) text = joinPrefix(parts[i], text);
  return { text, lex: content.lex };
}

// ---------------------------------------------------------------------------------------------------------
// Letters -> tokens

/** @typedef {{ k: 'C'|'G'|'V', p?: string, v?: string, acc?: string|null, dia?: boolean, gem?: boolean, fromV?: boolean, src?: object, ph?: string }} Tok */

function toChars(str) {
  const out = [];
  for (const ch of str.normalize('NFD')) {
    if ((ch >= 'a' && ch <= 'z') || ch === 'ſ' || ch === 'ʦ' || ch === 'ʣ') { out.push({ c: ch, acc: null, dia: false }); continue; }
    const last = out[out.length - 1];
    if (!last || !V5.has(last.c)) continue;
    if (ch === '̀') last.acc = 'grave';
    else if (ch === '́') last.acc = 'acute';
    else if (ch === '̂') last.acc = 'circ';
    else if (ch === '̈') last.dia = true;
  }
  // y: a consonant before a vowel at the start or between vowels (yogurt, maya), otherwise the vowel i
  for (let i = 0; i < out.length; i++) {
    if (out[i].c !== 'y') continue;
    const nv = i + 1 < out.length && V5.has(out[i + 1].c);
    const pv = i === 0 || V5.has(out[i - 1].c);
    out[i].c = nv && pv ? 'j' : 'i';
  }
  return out;
}

const VOICED_NEXT = new Set(['b', 'd', 'g', 'l', 'm', 'n', 'r', 'v', 'ʣ']);
const SIMPLE = { b: 'b', d: 'd', f: 'f', l: 'l', m: 'm', p: 'p', t: 't', v: 'v', k: 'k' };

/** @param {{c:string, acc:string|null, dia:boolean}[]} A @param {boolean} glHard @returns {Tok[]} */
function parse(A, glHard) {
  /** @type {Tok[]} */
  const T = [];
  const at = (j) => (j >= 0 && j < A.length ? A[j].c : '');
  const isV = (c) => V5.has(c);
  const front = (j) => at(j) === 'e' || at(j) === 'i';
  const prevV = () => T.length > 0 && T[T.length - 1].k === 'V';
  const C = (p, gem = false) => { T.push(gem ? { k: 'C', p, gem: true } : { k: 'C', p }); };
  const G = (p, extra = {}) => { T.push({ k: 'G', p, ...extra }); };
  // the i of cia / gio / scia / glia is only a spelling device
  const skipI = (j) => (at(j) === 'i' && !A[j].acc && !A[j].dia && isV(at(j + 1)) ? j + 1 : j);
  const isZ = (c) => c === 'z' || c === 'ʦ' || c === 'ʣ';
  let j = 0;
  while (j < A.length) {
    const c = at(j);
    const n1 = at(j + 1);
    if (isV(c)) { T.push({ k: 'V', v: c, acc: A[j].acc, dia: A[j].dia }); j++; continue; }
    switch (c) {
      case 'h': j++; break;
      case 'c':
        if (n1 === 'c') {
          if (at(j + 2) === 'h') { C('k', true); C('k'); j += 3; } else if (front(j + 2)) { C('t', true); C('ch'); j = skipI(j + 2); } else { C('k', true); C('k'); j += 2; }
        } else if (n1 === 'h') { C('k'); j += 2; } else if (n1 === 'q') { C('k', true); j++; } else if (front(j + 1)) { C('ch'); j = skipI(j + 1); } else { C('k'); j++; }
        break;
      case 'g':
        if (n1 === 'g') {
          if (at(j + 2) === 'h') { C('g', true); C('g'); j += 3; } else if (front(j + 2)) { C('d', true); C('jh'); j = skipI(j + 2); } else { C('g', true); C('g'); j += 2; }
        } else if (n1 === 'h') { C('g'); j += 2; } else if (n1 === 'n') {
          if (prevV()) C('ny', true);
          C('ny');
          j += 2;
        } else if (n1 === 'l' && at(j + 2) === 'i' && !glHard) {
          if (prevV()) C('l', true);
          C('l');
          G('y', { lj: true });
          j = skipI(j + 2);
        } else if (front(j + 1)) { C('jh'); j = skipI(j + 1); } else if (n1 === 'u' && isV(at(j + 2)) && !A[j + 1].acc && !A[j + 1].dia) { C('g'); G('w'); j += 2; } else { C('g'); j++; }
        break;
      case 's':
      case 'ſ': {
        if (n1 === 'c' && at(j + 2) === 'h') { C('s'); C('k'); j += 3; break; }
        if (n1 === 'c' && front(j + 2)) {
          if (prevV()) C('sh', true);
          C('sh');
          j = skipI(j + 2);
          break;
        }
        if (n1 === 's' || n1 === 'ſ') { C('s', true); C('s'); j += 2; break; }
        let p = 's';
        if (c === 's') {
          if (VOICED_NEXT.has(n1)) p = 'z';
          else if (prevV() && isV(n1)) p = 'z';
        }
        C(p);
        j++;
        break;
      }
      case 'z':
      case 'ʦ':
      case 'ʣ': {
        const dbl = isZ(n1);
        let force = c === 'ʦ' ? 'ts' : c === 'ʣ' ? 'dz' : null;
        if (!force && dbl) force = n1 === 'ʦ' ? 'ts' : n1 === 'ʣ' ? 'dz' : null;
        if (dbl || (prevV() && isV(n1))) {
          const af = force || 'ts';
          C(af === 'dz' ? 'd' : 't', true);
          C(af);
          j += dbl ? 2 : 1;
        } else {
          C(force || (T.length === 0 ? 'dz' : 'ts'));
          j++;
        }
        break;
      }
      case 'r':
        if (n1 === 'r') { C('rr'); j += 2; } else { C('dx'); j++; }
        break;
      case 'q':
        if (n1 === 'q') { C('k', true); j++; break; }
        C('k');
        if (n1 === 'u' && isV(at(j + 2))) { G('w'); j += 2; } else j++;
        break;
      case 'n':
        if (n1 === 'n') { C('n', true); C('n'); j += 2; } else { C('n'); j++; }
        break;
      case 'x': C('k'); C('s'); j++; break;
      case 'j': G('y'); j++; break;
      case 'w':
        if (isV(n1)) G('w');
        else T.push({ k: 'V', v: 'u', acc: null, dia: false });
        j++;
        break;
      default: {
        const p = SIMPLE[c];
        if (!p) { j++; break; }
        if (n1 === c) { C(p, true); C(p); j += 2; } else { C(p); j++; }
      }
    }
  }
  // nasal place assimilation: anche, lingua -> ng; un po' (inside words: n + p/b/m) -> m
  for (let i = 0; i + 1 < T.length; i++) {
    const t = T[i];
    const nx = T[i + 1];
    if (t.k !== 'C' || t.p !== 'n' || t.gem || nx.k !== 'C') continue;
    if (nx.p === 'k' || nx.p === 'g') T[i] = { k: 'C', p: 'ng' };
    else if (nx.p === 'p' || nx.p === 'b' || nx.p === 'm') T[i] = { k: 'C', p: 'm' };
  }
  return T;
}

const OBSTR = new Set(['p', 'b', 't', 'd', 'k', 'g', 'f', 'v']);
const LIQ = new Set(['l', 'dx']);

/** i / u before another vowel -> glide (y / w), unless stressed, in hiatus or after a C + liquid onset. */
function resolveGlides(T) {
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.k !== 'V' || (t.v !== 'i' && t.v !== 'u') || t.acc || t.dia) continue;
    const nx = T[i + 1];
    if (!nx || nx.k !== 'V') continue;
    if (nx.v === t.v) continue; // zii: two syllables
    if (t.v === 'u' && nx.v === 'i' && !nx.acc) continue; // lui, cui, buio: u is the nucleus
    if (t.v === 'u' && nx.v === 'e' && i + 2 === T.length) continue; // ventidue, continue (sangue, acque: gu / qu)
    const p1 = T[i - 1];
    const p2 = T[i - 2];
    if (t.v === 'i' && p1 && p2 && p1.k === 'C' && LIQ.has(p1.p) && p2.k === 'C' && OBSTR.has(p2.p) && !p2.gem) {
      // trionfo, cliente, Gabriele: hiatus before a non-final vowel (but patria, proprio: glide)
      if (T.slice(i + 2).some((x) => x.k === 'V')) continue;
    }
    T[i] = { k: 'G', p: t.v === 'i' ? 'y' : 'w', fromV: true, src: t };
  }
  return T;
}

function validOnset(seq) {
  if (!seq.length) return true;
  if (seq.some((t) => t.gem)) return false; // a geminate's first half closes the previous syllable
  let core = seq;
  if (core[core.length - 1].k === 'G') core = core.slice(0, -1);
  if (core.some((t) => t.k === 'G')) return false;
  let ps = core.map((t) => t.p);
  if (!ps.length) return true;
  if (ps.length >= 2 && (ps[0] === 's' || ps[0] === 'z')) ps = ps.slice(1);
  if (ps.length === 1) return true;
  if (ps.length === 2) return OBSTR.has(ps[0]) && LIQ.has(ps[1]);
  return false;
}

const isOffglide = (a, b) => (b.v === 'i' || b.v === 'u') && !b.acc && !b.dia && b.v !== a.v;

/** @param {Tok[]} T @returns {Tok[][]} */
function syllabify(T) {
  const groups = [];
  for (let i = 0; i < T.length; i++) {
    if (T[i].k !== 'V') continue;
    let e = i;
    const nx = T[i + 1];
    if (nx && nx.k === 'V' && isOffglide(T[i], nx)) e = i + 1;
    groups.push([i, e]);
    i = e;
  }
  if (!groups.length) return T.length ? [T.slice()] : [];
  const syl = [];
  let start = 0;
  for (let g = 0; g < groups.length; g++) {
    const ge = groups[g][1];
    let end;
    if (g === groups.length - 1) end = T.length;
    else {
      const ns = groups[g + 1][0];
      const cl = T.slice(ge + 1, ns);
      let k = 0;
      while (k < cl.length && !validOnset(cl.slice(k))) k++;
      end = ge + 1 + k;
    }
    syl.push(T.slice(start, end));
    start = end;
  }
  return syl;
}

/** Is the stressed e / o open? (only used when no accent / lexicon entry decides) */
function guessOpen(t, prev, plain, n, stress) {
  if (t.v === 'o') {
    if (prev && prev.k === 'G' && prev.p === 'w' && prev.fromV) return true; // cuore, buono, uomo
    return stress === n - 2 && /o(?:ri|zi)[aeo]$/.test(plain); // gloria, storia, negozio
  }
  if (prev && prev.k === 'G' && prev.p === 'y' && prev.fromV) return !IE_CLOSED.has(plain); // piede, pensiero
  if (stress !== n - 2) return false;
  if (/(?:^|[^m])ent[aeio]$/.test(plain)) return !ENT_CLOSED.has(plain); // niente, vento (not -mente, -mento)
  if (/enzi?[aeio]$/.test(plain)) return true; // pazienza, silenzio
  if (/end[aeio]$/.test(plain)) return !/^(?:v|sc)end[aeio]$/.test(plain); // vivendo, leggenda
  if (n >= 3 && /ell[aeio]$/.test(plain)) return !/capell[aeio]$/.test(plain); // fratello, sorella
  return false;
}

/** Choose the stressed syllable and the quality of every e / o. */
function assignVowels(syl, plain, lex) {
  const n = syl.length;
  let stress = -1;
  syl.forEach((s, i) => { if (s.some((t) => t.k === 'V' && t.acc)) stress = i; });
  if (stress < 0) {
    const last = syl[n - 1];
    const lastTok = last[last.length - 1];
    stress = n === 1 ? 0 : lastTok.k === 'C' ? n - 1 : n - 2; // amor, cantar: truncated words keep the stress
  }
  for (let i = 0; i < n; i++) {
    let seen = false;
    for (let j = 0; j < syl[i].length; j++) {
      const t = syl[i][j];
      if (t.k !== 'V') continue;
      const main = !seen;
      seen = true;
      if (t.v !== 'e' && t.v !== 'o') { t.ph = t.v; continue; }
      let open = false;
      if (t.acc === 'grave') open = true;
      else if (t.acc) open = false;
      else if (i === stress && main && !lex) open = guessOpen(t, syl[i][j - 1], plain, n, stress);
      t.ph = t.v === 'e' ? (open ? 'eh' : 'e') : open ? 'ao' : 'o';
    }
  }
}

/** One word -> syllables of unified phonemes. */
function wordSyllables(word) {
  const prep = prepareWord(word);
  if (!prep.text) return [];
  const plain = strip(prep.text);
  const glHard = /(?:^|[^a-z])gli[cf]|^gli[cf]|angli|negligen|gangli/.test(plain);
  const T = resolveGlides(parse(toChars(prep.text), glHard));
  if (!T.length) return [];
  const syl = syllabify(T);
  if (!syl.length) return [];
  assignVowels(syl, plain, prep.lex);
  return syl.map((s) => s.map((t) => (t.k === 'V' ? t.ph || t.v : t.p))).filter((s) => s.length);
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici',
  'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const TENS = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];

function below100(n) {
  if (n < 20) return UNITS[n];
  const t = TENS[Math.floor(n / 10)];
  const u = n % 10;
  if (!u) return t;
  return (u === 1 || u === 8 ? t.slice(0, -1) : t) + (u === 3 ? 'tré' : UNITS[u]);
}

function below1000(n) {
  if (n < 100) return below100(n);
  const h = Math.floor(n / 100);
  const r = n % 100;
  const hs = h === 1 ? 'cento' : UNITS[h] + 'cento';
  if (!r) return hs;
  const rest = below100(r);
  return (rest[0] === 'o' ? hs.slice(0, -1) : hs) + rest; // centotto, centottanta
}

/** Digits -> Italian words (one word up to 9999, digit by digit beyond). @returns {string[]} */
export function numberToWords(digits) {
  const s = String(digits).replace(/\D/g, '');
  if (!s) return [];
  const n = Number(s);
  if (s.length <= 4 && Number.isFinite(n)) {
    if (n < 1000) return [below1000(n)];
    const th = Math.floor(n / 1000);
    const r = n % 1000;
    const ts = th === 1 ? 'mille' : below100(th) + 'mila';
    return [r ? ts + below1000(r) : ts];
  }
  return [...s].map((d) => UNITS[Number(d)]);
}

// ---------------------------------------------------------------------------------------------------------
// phonemize

const VOWEL_SYMS = new Set(['a', 'e', 'eh', 'i', 'o', 'ao', 'u']);
const WORD_SPLIT_RE = /[\s_‿⁀+~,.;:!?¡¿…"«»“”„()[\]{}<>*/\\|=#@&%$^]+/;

function specialLyric(lyric) {
  const s = String(lyric ?? '').trim();
  if (/^(?:-+|\+[~*]?|\+\d+|~+|ー)$/.test(s)) return { phonemes: [], extension: true };
  if (/^(?:br|breath|AP)$/.test(s)) return { phonemes: ['br'] };
  if (/^(?:R|sil|pau|SP)$/.test(s)) return { phonemes: ['sil'] };
  return null;
}

function toWords(lyric) {
  const s = (typeof lyric === 'string' ? lyric : lyric == null ? '' : String(lyric))
    .normalize('NFC')
    .toLowerCase()
    .replace(APOS_RE, "'")
    .replace(/[-‐‑­]/g, '');
  const out = [];
  for (const tok of s.split(WORD_SPLIT_RE)) {
    if (!tok) continue;
    if (/^\d+$/.test(tok)) { out.push(...numberToWords(tok)); continue; }
    const w = tok.replace(/\d+/g, '');
    if (w) out.push(w);
  }
  return out;
}

/** Class of the first sound of a following word, for n assimilation: 'velar' | 'labial' | null */
function onsetClass(next) {
  if (typeof next !== 'string') return null;
  const w = next.normalize('NFC').toLowerCase().replace(APOS_RE, "'").trim().replace(/^[^\p{L}]+/u, '');
  if (!w) return null;
  if (/^(?:c(?![eièéìí'])|k|q|g(?![eièéìíny']|li))/.test(w)) return 'velar';
  if (/^[pbm]/.test(w)) return 'labial';
  return null;
}

function assimilateFinalN(syl, cls) {
  if (!cls || !syl.length) return;
  const last = syl[syl.length - 1];
  const k = last.length - 1;
  if (last[k] !== 'n' || (k > 0 && last[k - 1] === 'n')) return;
  last[k] = cls === 'velar' ? 'ng' : 'm';
}

/**
 * Convert one note lyric to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: boolean }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    const special = specialLyric(lyric);
    if (special) return special;
    const words = toWords(lyric);
    /** @type {string[][]} */
    let syl = [];
    for (const w of words) {
      const s = wordSyllables(w);
      if (!s.length) continue;
      if (syl.length) {
        const first = s[0][0];
        assimilateFinalN(syl, first === 'k' || first === 'g' ? 'velar' : first === 'p' || first === 'b' || first === 'm' ? 'labial' : null);
        const last = syl[syl.length - 1];
        const lv = last[last.length - 1];
        if (VOWEL_SYMS.has(lv) && VOWEL_SYMS.has(first)) {
          // synalepha: "ti amo" -> t i a | m o; identical vowels merge ("la anima")
          const head = lv === first ? s[0].slice(1) : s[0];
          syl[syl.length - 1] = last.concat(head);
          syl = syl.concat(s.slice(1));
          continue;
        }
      }
      syl = syl.concat(s);
    }
    if (!syl.length) return { phonemes: [] };
    if (ctx && typeof ctx === 'object') assimilateFinalN(syl, onsetClass(ctx.next));
    const phonemes = syl.flat();
    if (!phonemes.length) return { phonemes: [] };
    const out = { phonemes };
    if (syl.length > 1) out.syllables = syl.map((x) => x.slice());
    return out;
  } catch {
    return { phonemes: [] };
  }
}

// ---------------------------------------------------------------------------------------------------------
// splitLyrics

const KEEP_RE = /^(?:-+|\+[~*]?|\+\d+|~+|R|r|sil|pau|br|breath|SP|AP)$/;
const PUNCT_SPLIT_RE = /[,;:!?¡¿…"«»“”„()[\]{}<>*/\\|]+|\.+/;

/**
 * Split pasted Italian text into one lyric per note: whole words ("l'amore" stays one word, "l' amore" is
 * joined), punctuation dropped, hyphenated syllables become extension notes ("can-zo-ne" ->
 * ['canzone', '-', '-']), "ti_amo" / "ti‿amo" stays one note (synalepha).
 * @param {string} text
 * @param {{ extension?: '-'|'+' }} [opts]
 * @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  try {
    const ext = opts && typeof opts === 'object' && (opts.extension === '+' || opts.extension === '-') ? opts.extension : '-';
    const src = String(text ?? '')
      .normalize('NFC')
      .replace(APOS_RE, "'")
      .replace(/[‐‑]/g, '-')
      .replace(/[‒-―]/g, ' ');
    const toks = [];
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    while ((m = re.exec(src))) {
      const tok = m[0];
      if (tok.includes('[') || KEEP_RE.test(tok) || /^\.[A-Za-z]/.test(tok) || /^[A-Za-z]{2,3}:\S/.test(tok)) {
        toks.push({ t: /^-+$/.test(tok) ? '-' : tok, keep: true });
        continue;
      }
      for (const piece of tok.split(PUNCT_SPLIT_RE)) if (piece) toks.push({ t: piece, keep: false });
    }
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      let { t } = toks[i];
      if (toks[i].keep) { out.push(t); continue; }
      // 'quoted' word
      if (t.length > 2 && t.startsWith("'") && t.endsWith("'")) t = t.slice(1, -1);
      // elided word separated by a space: "l' amore", "dell' anima"
      while (/[^aeiouàèéìíòóùú'\s-]'$/i.test(t) && i + 1 < toks.length && !toks[i + 1].keep) {
        t += toks[i + 1].t.replace(/^'+/, '');
        i++;
      }
      t = t.replace(/^-+|-+$/g, '');
      if (!t || /^['-]+$/.test(t)) continue;
      const parts = t.split(/-+/).filter(Boolean);
      out.push(parts.join(''));
      for (let k = 1; k < parts.length; k++) out.push(ext);
    }
    return out;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------
// score

/** Common words that are (almost) only Italian. */
const COMMON = new Set(`
gli lo della dello delle degli nella nello nelle negli nel alla allo alle agli sulla sullo sul dalla dallo dal
che chi sono siamo siete è ho hai abbiamo avete hanno ero sarà sarò essere avere fare
questo questa questi queste quello quella quelli quelle quel cosa così perché perche anche ancora più piu già gia
niente nulla tutto tutta tutti tutte ogni ognuno nessuno qualcosa qualcuno molto molta molti troppo troppa
io noi voi mio mia miei mie tuo tua tuoi tue suo sua suoi sue nostro nostra vostro vostra
ciao grazie prego scusa amore amori cuore cuori stelle stella notte notti giorno giorni mattina
vita mondo occhi mani parole parola canzone canzoni sogno sogni sognare cantare ballare amare voglio vorrei
voglia puoi può vuoi vado andiamo vieni dimmi dammi baciami bacio baci
dolce felice triste insieme adesso domani ieri oggi stasera stanotte senza sopra sotto dentro fuori
oltre ecco forse piccolo piccola nuovo nuova vecchio buono buona buonanotte buongiorno
famiglia figlio figlia ragazza ragazzo ragazzi uomo donna bambino bambina fratello sorella amico amica amici
città paese strada fuoco acqua pioggia neve fiore fiori luce ombra anima cuor
uno due tre quattro cinque sette otto nove dieci venti cento mille
`.split(/\s+/).filter(Boolean));

/** Words shared with Spanish / Portuguese / French / English: plausible, but not decisive. */
const SHARED = new Set(`
amor solo casa luna canto amo piano mi ti tu te si se me la le lo no un una con e o a i in ma da di ne ci vi
come dove sole mare sempre tempo forte grande bella bello belle belli corpo posso sera mai lui lei loro il
del dei al non per ha era sei vai viene verso fino poco quando vento terra aria cielo
`.split(/\s+/).filter(Boolean));

const ELISION_PREFIX = new Set(['l', 'dell', 'nell', 'all', 'sull', 'dall', 'coll', 'un', 'c', 'd', 'm', 't', 's', 'v', 'n',
  'gl', 'quell', 'quest', 'bell', 'sant', 'ch', 'anch', 'com', 'dov', 'tutt', 'senz', 'cos', 'quand', 'nessun', 'buon']);

function wordScore(w0) {
  const w = w0.replace(/^'+|'+$/g, '');
  if (!w) return 0;
  if (/'/.test(w)) {
    const parts = w.split(/'+/).filter(Boolean);
    const content = parts[parts.length - 1] || '';
    const pre = parts.slice(0, -1).map(strip);
    const sc = wordScore(content);
    return clamp(sc + (pre.length && pre.every((p) => ELISION_PREFIX.has(p)) ? 0.1 : -0.1), 0, 1);
  }
  if (/[ñãõçâêîôûäëöüÿœæßåø]/.test(w)) return 0.03;
  if (/á/.test(w)) return 0.05;
  if (COMMON.has(w)) return 0.9;
  const p = strip(w);
  if (COMMON.has(p) && !/[íóú]/.test(w)) return 0.85;
  if (SHARED.has(w) || SHARED.has(p)) return 0.6;
  let sc = 0.3;
  if (/[íóú]/.test(w)) sc -= 0.15;
  if (/[àèìòù]$/.test(w)) sc += 0.45;
  else if (/[àèìòù]/.test(w)) sc += 0.2;
  else if (/é$/.test(w)) sc += 0.1;
  if (/[aeiou]$/.test(p)) sc += /i$/.test(p) ? 0.25 : 0.2; // plural -i is rare outside Italian
  else if (!/[lnr]$/.test(p)) sc -= 0.25;
  if (/gli|gn[aeiou]|zz|cch|ggi|cci|zion[ei]|sc[ei]|gh[ei]|ch[ei]|([bcdfglmnprstvz])\1/.test(p)) sc += 0.2;
  if (/(?:are|ere|ire|ato|ata|ati|ate|ito|ita|uto|uta|ino|ina|ini|ine|etto|etta|ello|ella|one|oni|mente|ezza|issim[oaie]|zione|oso|osa)$/.test(p)) sc += 0.1;
  if (/[kwxyj]/.test(p)) sc -= 0.3;
  if (/^h|[^cg]h/.test(p)) sc -= 0.3; // Italian h only follows c / g (ho, hai, ha, hanno are listed)
  if (/(?:^|[^qg])ue/.test(p)) sc -= 0.15; // Spanish ue (bueno, fuego); Italian has uo
  if (/th|sh|ph|ck|ee|oo|ou|aw|ow|ew|ey|ay|ch[aou]|^ll|cion$|nh|lh|tz|eau|^que$|ción/.test(p)) sc -= 0.3;
  return clamp(sc, 0.02, /[àèìòù]/.test(w) ? 0.95 : 0.8);
}

/**
 * Likelihood (0..1) that a lyric is Italian: common Italian words ~0.9, Italian accents (città, perché,
 * virtù) and spelling patterns (gli, gn, zz, cch, -zione, double consonants, vowel endings) raise the score;
 * foreign letters (k w x y j, ñ, ç, ä …) and foreign digraphs (th, sh, ou, ch + a/o/u) lower it.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    const s = String(lyric ?? '').normalize('NFC').replace(APOS_RE, "'").trim().replace(/^it:/i, '');
    if (!s) return 0;
    for (const ch of s) if (/\p{L}/u.test(ch) && !/\p{Script=Latin}/u.test(ch)) return 0;
    const words = s.toLowerCase().split(/[^\p{L}']+/u).map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => /\p{L}/u.test(w));
    if (!words.length) return /\d/.test(s) ? 0.1 : 0;
    let total = 0;
    for (const w of words) total += wordScore(w);
    return clamp(total / words.length, 0, 1);
  } catch {
    return 0;
  }
}
