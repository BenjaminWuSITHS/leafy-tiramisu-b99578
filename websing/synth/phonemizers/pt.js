// (1.1.10) websing: copied from Cantora src/synth/phonemizers/pt.js
// Brazilian Portuguese phonemizer (G2P): orthography -> unified phoneme symbols (src/synth/phonemes.js).
//
// Pipeline per word: exception dictionary (respellings) -> grapheme units (digraphs ch lh nh rr ss sc sç xc qu gu
// tch …) -> orthographic syllables (falling diphthongs vs hiatus) -> stress (accent marks, then the spelling
// rules: -a -e -o (-s) -am -em -ens are paroxytone, everything else oxytone) -> phonemes with context rules.
//
// Vowels: a á à â -> a, é -> eh, ê -> e, ó -> ao, ô -> o, i u -> i u. Unaccented stressed e/o are close (e o)
// unless a pattern or the exception list says open (terra, certo, festa, ela, quero; porta, forte, bola, hora,
// rosa, nova, sol, voz, metaphonic plurals like novos / olhos). Unstressed final -e(s) -> i, -o(s) -> u, and an
// unstressed e/o right before another vowel -> i/u (teatro, voar). Unstressed monosyllables in -e/-o are clitics
// (de -> jh i, que -> k i, o -> u). Post-tonic -ia/-io/-ea/-ua (história, rádio, área) become a rising glide.
// Falling diphthongs: ai -> ay, au -> aw, ei -> ey, ou -> ow, ói -> oy, others vowel + y/w (eu, éu, oi, ui, iu).
// Nasals: ã -> a ng, ão -> aw ng, ãe -> ay ng, õe -> o y ng, final -am -> aw ng, -em/-ém/-ens -> ey ng (s),
// -im -om -um -> i/o/u ng; a nasal vowel before a stop takes the homorganic nasal (campo m, canto n, banco ng),
// otherwise ng.
// Consonants: t/d before an [i] sound -> ch/jh (tia, dia, noite, cidade, rádio); ch/x -> sh, j/ge/gi -> zh, lh -> l y,
// nh -> ny, ç/ss/sc(e,i)/xc(e,i) -> s, s between vowels -> z, s/z before a voiced consonant -> z (mesmo, desde),
// final z -> s; r: word-initial, rr and after n/l/s -> h, single intervocalic or in a cluster -> dx (tap), coda -> h;
// coda l -> w (Brasil, alto); qu/gu -> k w / g w before a/o, k / g before e/i (with the usual exceptions:
// cinquenta, frequente, aguentar, linguiça …; ü always w); x: initial / default sh, ex+vowel -> z (exemplo),
// before a consonant -> s (texto), final -> k s (tórax), known words k s (táxi, fixo) or s (próximo);
// silent h; doubled loanword consonants collapse.
// Across words (inside one lyric, and with ctx.next): final s/z -> z before a vowel or a voiced consonant
// (os olhos, mais amor), final r -> dx before a vowel (amor eterno).
// Digits are spelled out (21 -> vinte e um). No epenthetic vowels are inserted (ritmo stays two syllables).
// A syllable on its own note that spells a frequent word with the neighbouring notes (ctx.prev / ctx.next:
// "vo" "cê", "pa" "ra") is read inside that word (v o, dx a) instead of as a word of its own.

import { isPhoneme } from '../phonemes.js';

export const meta = { id: 'pt', name: 'Portuguese', native: 'Português' };

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------------------------------------------------------------------------------------------------------
// Letters

/** vowel letter -> [base, accent]; accent: '' | acute | circ | tilde | grave | diaer | hiatus */
const VOW = {
  a: ['a', ''], 'á': ['a', 'acute'], 'à': ['a', 'grave'], 'â': ['a', 'circ'], 'ã': ['a', 'tilde'], 'ä': ['a', ''],
  e: ['e', ''], 'é': ['e', 'acute'], 'ê': ['e', 'circ'], 'è': ['e', 'acute'], 'ë': ['e', 'hiatus'],
  i: ['i', ''], 'í': ['i', 'acute'], 'ì': ['i', 'acute'], 'î': ['i', 'circ'], 'ï': ['i', 'hiatus'],
  o: ['o', ''], 'ó': ['o', 'acute'], 'ô': ['o', 'circ'], 'õ': ['o', 'tilde'], 'ò': ['o', 'acute'], 'ö': ['o', ''],
  u: ['u', ''], 'ú': ['u', 'acute'], 'ù': ['u', 'acute'], 'û': ['u', 'circ'], 'ü': ['u', 'diaer'],
  y: ['i', ''], 'ý': ['i', 'acute'], 'ÿ': ['i', ''],
};
const isVowelChar = (c) => !!c && hasOwn(VOW, c);
const FRONT = new Set(['e', 'é', 'ê', 'è', 'ë', 'i', 'í', 'ì', 'î', 'ï', 'y', 'ý']);

/** qu / gu before e, i where the u is pronounced (no diaeresis since the 2009 reform) */
const QU_W_RE = /(frequen|tranquil|cinquen|sequen|eloquen|delinquen|quinquen|equestr|equino|ubiqu|obliqu)/;
const GU_W_RE = /(aguent|linguic|pinguim|sagui|bilingu|trilingu|lingueta|unguent|arguir|arguic|enxague|ambiguidade|contiguidade|exiguidade)/;
/** x pronounced k s / s between vowels (accent-stripped spelling) */
const X_KS_RE = /(taxi|toxic|toxin|fix|sexo|sexu|sexy|reflex|complex|box|anex|axil|oxig|oxid|nex[oa]|flex|flux|maxil|convex|paradox|ortodox|axiom|latex|torax|onix|fenix)/;
const X_S_RE = /(proxim|maxim|auxil|trouxe|sintax)/;
/** ex + vowel at the start of a word (also inexato, reexame, coexistir, hexágono) -> z */
const X_Z_RE = /^(?:in|re|des|co)?ex[aeiou]/;

const COLLAPSE = new Set(['b', 'd', 'f', 'g', 'k', 'l', 'm', 'n', 'p', 't', 'v', 'z', 'J', 'SH', 'S']);
const OBSTRUENT = new Set(['b', 'k', 'd', 'f', 'g', 'p', 't', 'v']);
const LIQUID = new Set(['l', 'r']);
/** a coda consonant after i/u that makes the i/u a separate syllable (a-in-da, ru-im, ca-ir, Ra-ul, ju-iz) */
const HIATUS_CODA = new Set(['m', 'n', 'r', 'l', 'z']);

const VOICED_PH = new Set(['b', 'd', 'g', 'v', 'z', 'zh', 'jh', 'm', 'n', 'ny', 'ng', 'l', 'dx', 'w', 'y', 'rr',
  'a', 'e', 'eh', 'i', 'o', 'ao', 'u', 'ay', 'aw', 'ey', 'ow', 'oy']);
const DIPH = { 'a|y': 'ay', 'a|w': 'aw', 'e|y': 'ey', 'o|w': 'ow', 'ao|y': 'oy' };

function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
}

// ---------------------------------------------------------------------------------------------------------
// Exception dictionary: respellings (accents mark open é/ó or close ê/ô, or a different stress) or syllables

const RESPELL = {
  // open e where the patterns below do not catch it
  sete: 'séte', dez: 'déz', essa: 'éssa', quer: 'quér', qualquer: 'qualquér', mulher: 'mulhér', velho: 'vélho',
  velha: 'vélha', belo: 'bélo', pele: 'péle', meta: 'méta', reta: 'réta', teto: 'této', selva: 'sélva',
  chefe: 'chéfe', pede: 'péde', pedem: 'pédem', bebe: 'bébe', bebem: 'bébem', mexe: 'méxe', mexem: 'méxem',
  promete: 'prométe', prometem: 'prométem', repete: 'repéte', treme: 'tréme', tremem: 'trémem', teme: 'téme',
  peça: 'péça', começa: 'coméça', começam: 'coméçam', reza: 'réza', nega: 'néga', pega: 'péga',
  entrega: 'entréga', colega: 'coléga', cega: 'céga', boneca: 'bonéca', careca: 'caréca', biblioteca: 'bibliotéca',
  ideia: 'idéia', geleia: 'geléia', plateia: 'platéia', assembleia: 'assembléia', estreia: 'estréia',
  europeia: 'européia', coreia: 'coréia', colmeia: 'colméia', odisseia: 'odisséia', epopeia: 'epopéia',
  poeta: 'poéta', martelo: 'martélo', amarelo: 'amarélo', castelo: 'castélo', chinelo: 'chinélo', elo: 'élo',
  sexo: 'séxo',
  // open o
  nosso: 'nósso', vosso: 'vósso', posso: 'pósso', olha: 'ólha', olham: 'ólham', olhos: 'ólhos', molha: 'mólha',
  homem: 'hómem', homens: 'hómens', jovem: 'jóvem', jovens: 'jóvens', logo: 'lógo', copo: 'cópo', come: 'cóme',
  comem: 'cómem', some: 'sóme', somem: 'sómem', consome: 'consóme', mole: 'móle', colo: 'cólo', solo: 'sólo',
  melhor: 'melhór', pior: 'piór', maior: 'maiór', menor: 'menór', suor: 'suór',
  // close where a pattern would say open
  sobre: 'sôbre', gorda: 'gôrda', catorze: 'catôrze', quatorze: 'quatôrze', cebola: 'cebôla', esposa: 'espôsa',
  raposa: 'rapôsa', boca: 'bôca', gota: 'gôta', toda: 'tôda', foram: 'fôram', torre: 'tôrre', força: 'fôrça',
  forca: 'fôrca', foste: 'fôste', estrela: 'estrêla', pela: 'pêla', verde: 'vêrde', cerca: 'cêrca', cerco: 'cêrco',
  cera: 'cêra', pera: 'pêra', este: 'êste', negra: 'nêgra', cachorra: 'cachôrra', arroz: 'arrôz', gol: 'gôl',
  tempero: 'tempêro', esmero: 'esmêro', bezerro: 'bezêrro', enterro: 'entêrro', esterco: 'estêrco',
  // function words
  porque: 'porquê',
};

/** whole-word phoneme syllables for spellings the rules cannot express */
const SYLLABLES = {
  muito: [['m', 'u', 'y', 'n'], ['t', 'u']],
  muita: [['m', 'u', 'y', 'n'], ['t', 'a']],
  mui: [['m', 'u', 'y', 'ng']],
};

function lookup(w) {
  if (hasOwn(SYLLABLES, w)) return SYLLABLES[w].map((s) => s.slice());
  if (hasOwn(RESPELL, w)) return RESPELL[w];
  if (w.length > 2 && w.endsWith('s')) {
    const sg = w.slice(0, -1);
    if (hasOwn(SYLLABLES, sg)) {
      const syl = SYLLABLES[sg].map((s) => s.slice());
      syl[syl.length - 1].push('s');
      return syl;
    }
    if (hasOwn(RESPELL, sg)) return RESPELL[sg] + 's';
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Open-mid vowels: patterns on the spelling from the stressed vowel to the end of the word

/** [pattern, needs a following glide] */
const E_OPEN = [
  [/^el$/], // papel, anel, mel, hotel, fiel
  [/^err/], // terra, guerra, ferro
  [/^er[bcdfgjklmnpqstvxzç]/], // certo, perto, inverno, eterno, perna, verso, perde
  [/^el(?:a|as)$/], // ela, dela, janela, bela, panela
  [/^er(?:a|as|am|o|os)$/], // era, espera, primavera, quero, zero, sincero
  [/^est/], // festa, esta, gesto, resto, peste, celeste
  [/^e[bpdgf]r(?:e|es|em|a|as|am)$/], // pedra, febre, quebra, regra
  [/^ev(?:e|es|em|a|as|am)$/], // neve, leve, breve, deve, escreve, leva
  [/^e(?:c|sc)(?:e|es|em)$/], // parece, conhece, acontece, esquece, cresce, desce
];
const O_OPEN = [
  [/^ol$/], // sol, farol, anzol, futebol
  [/^oz$/], // voz, foz, feroz, veloz
  [/^or[bcdfgjklmnpqrstvxzç]+(?:a|as|am|e|es|em|ens)$/], // porta, forte, morte, corda, dorme, ordem, Jorge
  [/^olt(?:a|as|am|e|es|em)$/], // volta, solta, revolta
  [/^ol(?:a|as|am)$/], // bola, escola, cola, viola
  [/^os(?:a|as|am)$/], // rosa, gostosa, famosa, maravilhosa
  [/^osos$/], // gostosos, famosos (metaphony)
  [/^or(?:a|as|am)$/], // hora, agora, embora, fora, chora, senhora (not agentive -dora / -tora / -sora)
  [/^ot(?:e|es|a|as|am)$/], // pacote, filhote, nota, rota, derrota, idiota
  [/^oc(?:a|as|am)$/], // toca, troca, pipoca, coloca
  [/^ov(?:a|as|am|e|es|em)$/], // nova, prova, chove, nove, move
  [/^od(?:e|es|em|a|as)$/], // pode, podem, sacode, roda, moda
  [/^og(?:a|as|am)$/], // joga, droga, yoga
  [/^oj(?:a|as)$/], // loja
  [/^o[bpdgftc]r(?:a|as|am|e|es|em)$/], // obra, cobra, pobre, nobre, sogra
  [/^ostr?(?:a|as|am|e|es|em)$/], // costa, gosta, resposta, mostra, poste
  [/^oss(?:a|as|am)$/], // nossa, bossa, grossa, possa
  [/^oi(?:a|as)$/, true], // boia, joia, paranoia, apoia
];
/** singulars whose plural opens the stressed o (novo/novos, olho/olhos …) */
const METAPHONY = new Set(['novo', 'ovo', 'povo', 'jogo', 'fogo', 'corpo', 'morto', 'porto', 'torto', 'posto', 'poço',
  'forno', 'osso', 'imposto', 'porco', 'esforço', 'socorro', 'tijolo', 'miolo', 'caroço', 'rogo', 'reforço', 'olho',
  'destroço', 'despojo', 'tremoço']);
const AGENTIVE_RE = /(?:ad|ed|id|t|s)or(?:a|as)$/;

function isOpenMid(vb, tail, w, glide) {
  const sg = w.endsWith('s') ? w.slice(0, -1) : w;
  if (vb === 'o' && !glide && /^o[^aeiou]+os$/.test(tail) && METAPHONY.has(sg)) return true;
  const rules = vb === 'e' ? E_OPEN : O_OPEN;
  for (const [re, needGlide] of rules) {
    if (!!needGlide !== glide || !re.test(tail)) continue;
    if (vb === 'o' && /^or(?:a|as|am)$/.test(tail) && AGENTIVE_RE.test(sg) && sg.length > 5) continue;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Grapheme units and syllables

/**
 * @typedef {{ t: 'V', b: string, acc: string, pos: number }} VUnit
 * @typedef {{ t: 'C', k: string, pos: number, w?: boolean }} CUnit
 * @typedef {{ onset: CUnit[], nuc: VUnit[], coda: CUnit[], rise: string|null }} Syl
 */

/** Lower-case word -> grapheme units. Unknown characters are skipped. */
function parse(w) {
  const plain = stripAccents(w);
  /** @type {(VUnit|CUnit)[]} */
  const units = [];
  const C = (k, pos, extra) => units.push({ t: 'C', k, pos, ...extra });
  const n = w.length;
  let i = 0;
  while (i < n) {
    const c = w[i], c1 = w[i + 1] || '', c2 = w[i + 2] || '';
    if ((c === 'y' || c === 'w') && isVowelChar(c1) && c1 !== 'y') { C(c, i); i++; continue; }
    if (c === 'w') { units.push({ t: 'V', b: 'u', acc: '', pos: i }); i++; continue; }
    if (isVowelChar(c)) { const [b, acc] = VOW[c]; units.push({ t: 'V', b, acc, pos: i }); i++; continue; }
    const prevC = units.length > 0 && units[units.length - 1].t === 'C';
    switch (c) {
      case 'c':
        if (c1 === 'h') { C('SH', i); i += 2; } else if (FRONT.has(c1)) { C('S', i); i++; } else { C('k', i); i++; }
        break;
      case 'ç': C('S', i); i++; break;
      case 'l': if (c1 === 'h') { C('LH', i); i += 2; } else { C('l', i); i++; } break;
      case 'n': if (c1 === 'h') { C('NH', i); i += 2; } else { C('n', i); i++; } break;
      case 'ñ': C('NH', i); i++; break;
      case 'r': if (c1 === 'r') { C('RR', i); i += 2; } else { C('r', i); i++; } break;
      case 's':
        if (c1 === 's') { C('S', i); i += 2; } else if (c1 === 'h') { C('SH', i); i += 2; } else if ((c1 === 'c' && FRONT.has(c2)) || c1 === 'ç') { C('S', i); i += 2; } else { C('s', i); i++; }
        break;
      case 'x':
        if (c1 === 'c' && FRONT.has(c2)) { C('S', i); i += 2; } else { C('x', i); i++; }
        break;
      case 'q':
      case 'g':
        if ((c1 === 'u' || c1 === 'ü') && isVowelChar(c2) && c2 !== 'y') {
          const glide = c1 === 'ü' || !FRONT.has(c2) || (c === 'q' ? QU_W_RE : GU_W_RE).test(plain);
          C(c === 'q' ? 'QU' : 'GU', i, { w: glide });
          i += 2;
        } else if (c === 'g' && FRONT.has(c1)) { C('J', i); i++; } else { C(c === 'q' ? 'k' : 'g', i); i++; }
        break;
      case 't':
        if (c1 === 'c' && c2 === 'h') { C('CH', i); i += 3; } else if (c1 === 'h') { C('t', i); i += 2; } else { C('t', i); i++; }
        break;
      case 'p': if (c1 === 'h') { C('f', i); i += 2; } else { C('p', i); i++; } break;
      case 'h': if (!prevC) C('H', i); i++; break; // silent; after a consonant (rh, kh, gh) dropped
      case 'j': C('J', i); i++; break;
      case 'k': case 'b': case 'd': case 'f': case 'm': case 'v': case 'z':
        C(c, i); i++; break;
      default: i++;
    }
  }
  const out = [];
  for (const u of units) {
    const p = out[out.length - 1];
    if (u.t === 'C' && p && p.t === 'C' && p.k === u.k && COLLAPSE.has(u.k)) continue; // Anna, pizza, rock
    out.push(u);
  }
  return out;
}

/** May the vowel at index b be the glide of a falling diphthong with the vowel at index a? */
function canGlide(units, a, b) {
  const v1 = units[a], v2 = units[b];
  if (v2.acc && v2.acc !== 'grave') return false; // accented i/u (país, saúde) and diaeresis: own syllable
  if (v1.acc === 'tilde') return v2.b === 'o' || v2.b === 'e' || v2.b === 'i' || v2.b === 'u'; // ão ãe õe ãi
  if (v2.b !== 'i' && v2.b !== 'u') return false;
  if (v1.b === v2.b) return false;
  const nx = units[b + 1], nx2 = units[b + 2];
  if (nx && nx.t === 'C') {
    if (nx.k === 'NH') return false; // ra-i-nha
    if (HIATUS_CODA.has(nx.k) && (!nx2 || nx2.t === 'C')) return false; // a-in-da, ru-im, ca-ir, ju-iz
  }
  return true;
}

/** Units -> syllables (null when there is no vowel). */
function syllabify(units) {
  /** @type {number[][]} */
  const nuclei = [];
  for (let i = 0; i < units.length; i++) {
    if (units[i].t !== 'V') continue;
    const last = nuclei[nuclei.length - 1];
    if (last && last.length === 1 && last[0] === i - 1 && canGlide(units, i - 1, i)) { last.push(i); continue; }
    nuclei.push([i]);
  }
  if (!nuclei.length) return null;
  /** @type {Syl[]} */
  const syls = nuclei.map((idx) => ({ onset: [], nuc: idx.map((i) => /** @type {VUnit} */ (units[i])), coda: [], rise: null }));
  syls[0].onset = /** @type {CUnit[]} */ (units.slice(0, nuclei[0][0]));
  for (let k = 0; k < nuclei.length - 1; k++) {
    const from = nuclei[k][nuclei[k].length - 1] + 1, to = nuclei[k + 1][0];
    const cl = /** @type {CUnit[]} */ (units.slice(from, to));
    let split = 0;
    if (cl.length >= 2) {
      const x = cl[cl.length - 2], y = cl[cl.length - 1];
      split = OBSTRUENT.has(x.k) && LIQUID.has(y.k) ? cl.length - 2 : cl.length - 1;
    }
    syls[k].coda = cl.slice(0, split);
    syls[k + 1].onset = cl.slice(split);
  }
  const lastN = nuclei[nuclei.length - 1];
  syls[syls.length - 1].coda = /** @type {CUnit[]} */ (units.slice(lastN[lastN.length - 1] + 1));
  return syls;
}

/** Index of the stressed syllable, or -1 for an unstressed clitic monosyllable (de, que, o, os, me …). */
function findStress(syls, w) {
  const n = syls.length;
  for (let k = n - 1; k >= 0; k--) if (syls[k].nuc.some((v) => v.acc === 'acute' || v.acc === 'circ')) return k;
  for (let k = n - 1; k >= 0; k--) if (syls[k].nuc.some((v) => v.acc === 'tilde')) return k;
  if (n === 1) {
    const s = syls[0], v = s.nuc[0];
    const codaOk = s.coda.length === 0 || (s.coda.length === 1 && s.coda[0].k === 's');
    if (s.nuc.length === 1 && (v.b === 'e' || v.b === 'o') && !v.acc && codaOk) return -1;
    return 0;
  }
  return /(?:[aeo]s?|[ae]m|ens)$/.test(stripAccents(w)) ? n - 2 : n - 1;
}

/** história -> his-tó-ria, rádio -> rá-dio, área -> á-rea, mágoa -> má-goa (post-tonic rising glide). */
function mergePostTonic(syls, stress) {
  const n = syls.length;
  if (stress < 0 || stress > n - 3) return;
  const p = syls[n - 2], l = syls[n - 1];
  const pv = p.nuc[0], lv = l.nuc[0];
  if (l.onset.length || l.nuc.length !== 1 || lv.acc || !'aeo'.includes(lv.b)) return;
  if (p.coda.length || p.nuc.length !== 1 || pv.acc || !'ieuo'.includes(pv.b) || p.rise) return;
  l.onset = p.onset;
  l.rise = pv.b === 'i' || pv.b === 'e' ? 'y' : 'w';
  syls.splice(n - 2, 1);
}

// ---------------------------------------------------------------------------------------------------------
// Realisation

function onsetX(plain, k, j) {
  if (k === 0 && j === 0) return 'sh';
  if (X_KS_RE.test(plain)) return 'ks';
  if (X_S_RE.test(plain)) return 's';
  if (X_Z_RE.test(plain.replace(/^h/, ''))) return 'z';
  return 'sh';
}

const SIMPLE = { k: 'k', g: 'g', t: 't', d: 'd', p: 'p', b: 'b', f: 'f', v: 'v', m: 'm', n: 'n', l: 'l', w: 'w', y: 'y',
  J: 'zh', SH: 'sh', CH: 'ch', NH: 'ny', QU: 'k', GU: 'g', S: 's', z: 'z', s: 's', r: 'dx', RR: 'h', x: 'sh' };

/**
 * Syllables -> phoneme groups.
 * @param {Syl[]} syls @param {number} stress @param {string} w spelling @param {string|null} nextClass
 * @returns {string[][]}
 */
function realize(syls, stress, w, nextClass) {
  const n = syls.length;
  const plain = stripAccents(w);
  const R = syls.map(() => ({ on: [], rise: null, nu: [], co: [], nasal: false, extra: [] }));

  // vowels
  for (let k = 0; k < n; k++) {
    const s = syls[k];
    const v = s.nuc[0], g = s.nuc[1] || null;
    const stressed = k === stress, last = k === n - 1;
    const c0 = s.coda[0];
    const nasalCoda = !!c0 && (c0.k === 'm' || c0.k === 'n');
    const nasal = nasalCoda || v.acc === 'tilde';
    const codaS = s.coda.length === 0 || (s.coda.length === 1 && s.coda[0].k === 's');
    const nextVowelInit = !last && !s.coda.length && !syls[k + 1].rise && syls[k + 1].onset.every((u) => u.k === 'H');
    let q;
    if (v.b === 'e' || v.b === 'o') {
      const open = v.b === 'e' ? 'eh' : 'ao', close = v.b, reduced = v.b === 'e' ? 'i' : 'u';
      if (v.acc === 'acute') q = nasal ? close : open;
      else if (v.acc === 'circ' || nasal) q = close;
      else if (!stressed && !g && ((last && codaS) || nextVowelInit)) q = reduced;
      else if (stressed && isOpenMid(v.b, w.slice(v.pos), w, !!g)) q = open;
      else q = close;
    } else {
      q = v.b;
    }
    let nu;
    if (g) {
      const gl = g.b === 'i' || g.b === 'e' ? 'y' : 'w';
      nu = DIPH[q + '|' + gl] ? [DIPH[q + '|' + gl]] : [q, gl];
    } else if (nasalCoda && last && v.b === 'a' && c0.k === 'm') nu = ['aw']; // falam
    else if (nasalCoda && last && v.b === 'e') nu = ['ey']; // bem, também, homem, jovens
    else nu = [q];
    R[k].nu = nu;
    R[k].nasal = nasal;
    R[k].rise = s.rise;
  }

  // onsets
  for (let k = 0; k < n; k++) {
    const s = syls[k], r = R[k];
    const after = r.rise || r.nu[0];
    const prevHasCoda = k > 0 && syls[k - 1].coda.some((u) => u.k !== 'H');
    const on = [];
    s.onset.forEach((u, j) => {
      const pal = j === s.onset.length - 1 && (after === 'i' || after === 'y');
      switch (u.k) {
        case 'r': on.push(j > 0 ? 'dx' : k === 0 || prevHasCoda ? 'h' : 'dx'); break;
        case 's': on.push(k > 0 && j === 0 && !prevHasCoda ? 'z' : 's'); break;
        case 'x': {
          const x = onsetX(plain, k, j);
          if (x === 'ks') {
            if (k > 0) R[k - 1].extra.push('k'); else on.push('k');
            on.push('s');
          } else on.push(x);
          break;
        }
        case 't': on.push(pal ? 'ch' : 't'); break;
        case 'd': on.push(pal ? 'jh' : 'd'); break;
        case 'LH': on.push('l', 'y'); break;
        case 'QU': on.push('k'); if (u.w) on.push('w'); break;
        case 'GU': on.push('g'); if (u.w) on.push('w'); break;
        case 'H': break;
        default: if (SIMPLE[u.k]) on.push(SIMPLE[u.k]);
      }
    });
    r.on = on;
  }

  // nasal consonants and codas
  for (let k = 0; k < n; k++) {
    const s = syls[k], r = R[k];
    const last = k === n - 1;
    const nextFirst = last ? null : (R[k + 1].on[0] || R[k + 1].rise || R[k + 1].nu[0]);
    const co = [];
    let cu = s.coda;
    if (r.nasal) {
      let orig = null;
      if (cu.length && (cu[0].k === 'm' || cu[0].k === 'n')) { orig = cu[0].k; cu = cu.slice(1); }
      let N = 'ng';
      if (!last && !cu.length && nextFirst) {
        if (nextFirst === 'p' || nextFirst === 'b') N = 'm';
        else if (nextFirst === 't' || nextFirst === 'd' || nextFirst === 'ch' || nextFirst === 'jh') N = 'n';
        else if (orig && (nextFirst === 'm' || nextFirst === 'n' || nextFirst === 'ny')) N = orig;
      }
      co.push(N);
    }
    cu.forEach((u, j) => {
      const lastC = j === cu.length - 1;
      switch (u.k) {
        case 'l': co.push('w'); break;
        case 'LH': co.push('l'); break;
        case 'r': case 'RR': co.push(last && lastC && nextClass === 'vowel' ? 'dx' : 'h'); break;
        case 's': case 'z': case 'S': {
          let voiced = false;
          if (lastC) voiced = last ? nextClass === 'vowel' || nextClass === 'voiced' : VOICED_PH.has(nextFirst);
          co.push(voiced ? 'z' : 's');
          break;
        }
        case 'x': if (last && lastC) co.push('k', 's'); else co.push('s'); break;
        case 'H': break;
        default: if (SIMPLE[u.k]) co.push(SIMPLE[u.k]);
      }
    });
    co.push(...r.extra);
    r.co = co;
  }

  return R.map((r) => [...r.on, ...(r.rise ? [r.rise] : []), ...r.nu, ...r.co]);
}

/** A word without vowels (hm, psst, shh): sing its consonants. */
function consonantsOnly(units) {
  const out = [];
  for (const u of units) {
    if (u.k === 'H') continue;
    if (u.k === 'r' || u.k === 'RR') out.push('h');
    else if (u.k === 'x') out.push('sh');
    else if (u.k === 'LH') out.push('l');
    else if (SIMPLE[u.k]) out.push(SIMPLE[u.k]);
  }
  return out.length ? [out] : [];
}

/**
 * One lower-case word -> phoneme syllables.
 * @param {string} word @param {string|null} nextClass 'vowel' | 'voiced' | 'voiceless' | null (next word's start)
 * @returns {string[][]}
 */
function g2pWord(word, nextClass) {
  let w = word;
  const hit = lookup(w);
  if (Array.isArray(hit)) {
    const lastSyl = hit[hit.length - 1];
    if (lastSyl[lastSyl.length - 1] === 's' && (nextClass === 'vowel' || nextClass === 'voiced')) lastSyl[lastSyl.length - 1] = 'z';
    return hit;
  }
  if (typeof hit === 'string') w = hit;
  w = w.replace(/^(tr[aâ]n)s(?=[aeiouáéíóúâêôãõ])/, '$1z'); // trânsito, transação: s between vowels sounds z
  const units = parse(w);
  if (!units.length) return [];
  const syls = syllabify(units);
  if (!syls) return consonantsOnly(units);
  const stress = findStress(syls, w);
  mergePostTonic(syls, stress);
  return realize(syls, stress, w, nextClass);
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const N_UNITS = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze',
  'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const N_TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const N_HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos',
  'oitocentos', 'novecentos'];

function below1000(n) {
  if (n < 20) return N_UNITS[n];
  if (n < 100) return N_TENS[Math.floor(n / 10)] + (n % 10 ? ' e ' + N_UNITS[n % 10] : '');
  if (n === 100) return 'cem';
  return N_HUNDREDS[Math.floor(n / 100)] + (n % 100 ? ' e ' + below1000(n % 100) : '');
}

/**
 * Spell a run of digits in Brazilian Portuguese (0 … 999 999; longer runs or leading zeros digit by digit).
 * @param {string|number} digits @returns {string}
 */
export function spellNumber(digits) {
  const s = String(digits ?? '').replace(/\D/g, '');
  if (!s) return '';
  if (s.length > 6 || (s.length > 1 && s[0] === '0')) return [...s].map((d) => N_UNITS[+d]).join(' ');
  const n = parseInt(s, 10);
  if (n < 1000) return below1000(n);
  const th = Math.floor(n / 1000), r = n % 1000;
  const head = th === 1 ? 'mil' : below1000(th) + ' mil';
  if (!r) return head;
  return head + (r < 100 || r % 100 === 0 ? ' e ' : ' ') + below1000(r);
}

// ---------------------------------------------------------------------------------------------------------
// Text preparation

const APOS_RE = /[’‘`´ʼ]/g;
const HYPHEN_RE = /[‐‑]/g;

/** Number of orthographic syllables of a word (used to tell "can-ção" from "beija-flor"). */
function syllableCount(word) {
  const units = parse(String(word).toLowerCase().replace(/'/g, ''));
  const syls = syllabify(units);
  return syls ? syls.length : 0;
}

/** A hyphenated token: syllables of one word (can-ção) are joined, compounds (beija-flor, amá-lo) split. */
function hyphenParts(tok) {
  const parts = tok.split('-').filter(Boolean);
  if (parts.length < 2) return { parts, joined: false };
  const syllabic = parts.every((p) => /\p{L}/u.test(p) && syllableCount(p) <= 1);
  return { parts, joined: syllabic };
}

/**
 * Lyric text -> lower-case words (letters only, apostrophes removed, digits spelled when `spell`).
 * @param {string} text @param {boolean} [spell=true] @returns {string[]}
 */
function prepareWords(text, spell = true) {
  let s = String(text ?? '').normalize('NFC');
  s = s.replace(/^\s*pt(?:-[a-z]{2})?:/i, '');
  s = s.replace(/([a-zà-ÿ])_?[A-G](?:#|b)?\d$/, '$1'); // UTAU tone suffix (amorC4)
  s = s.replace(APOS_RE, "'").replace(HYPHEN_RE, '-').toLowerCase();
  if (spell) s = s.replace(/\d+/g, (d) => ' ' + spellNumber(d) + ' ');
  const words = [];
  for (const tok of s.split(/[^\p{L}\p{M}\p{N}'-]+/u)) {
    const t = tok.replace(/^['-]+|['-]+$/g, '');
    if (!t) continue;
    const { parts, joined } = hyphenParts(t);
    const list = joined ? [parts.join('')] : parts;
    for (const p of list) {
      const x = p.replace(/'/g, '');
      if (/\p{L}/u.test(x)) words.push(x);
    }
  }
  return words;
}

/** How a word starts, for liaison: 'vowel' | 'voiced' | 'voiceless' | null. */
function startClass(word) {
  const w = String(word || '').replace(/^h+/, '');
  const c = w[0];
  if (!c) return null;
  if (c === 'y' || c === 'w') return isVowelChar(w[1]) ? 'voiced' : 'vowel';
  if (isVowelChar(c)) return 'vowel';
  if ('bdgvzjmnlñ'.includes(c)) return 'voiced';
  return 'voiceless';
}

const REST_LYRICS = new Set(['r', 'sil', 'pau', 'sp', 'rest']);
const BREATH_LYRICS = new Set(['br', 'breath', 'ap', '息']);
const EXTENSION_RE = /^(?:-+|\+[~*]?|\+\d+|[~～ー−–]+)$/;

/** Rest / breath / melisma lyrics (normally handled by index.js; handled here too for direct callers). */
function specialLyric(lyric) {
  const raw = String(lyric ?? '').normalize('NFC').trim();
  if (EXTENSION_RE.test(raw)) return { phonemes: [], extension: true };
  const low = raw.toLowerCase();
  if (BREATH_LYRICS.has(low)) return { phonemes: ['br'] };
  if (REST_LYRICS.has(low)) return { phonemes: ['sil'] };
  return null;
}

/** The start class of the neighbouring note's lyric (null for rests, melisma, raw phonemes). */
function neighbourClass(lyric) {
  if (lyric == null) return null;
  const raw = String(lyric).normalize('NFC').trim();
  if (!raw || specialLyric(raw)) return null;
  if (/^\.[^\s.]/.test(raw) || /\[[^\]]*\]\s*$/.test(raw)) return null;
  const words = prepareWords(raw.replace(/^[a-z]{2,3}(?:-[a-z]{2,4})?:/i, ''));
  return words.length ? startClass(words[0]) : null;
}

// ---------------------------------------------------------------------------------------------------------
// Syllable-per-note lyrics ("vo" "cê", "pa" "ra")

/** The neighbouring note's lyric as one plain lower-case word, or null (special, raw, prefixed, fragment …). */
function neighbourWord(lyric) {
  if (typeof lyric !== 'string') return null;
  const raw = lyric.normalize('NFC').trim();
  if (!raw || specialLyric(raw)) return null;
  const s = raw.replace(/^pt(?:-[a-z]{2})?:/i, '');
  if (/^[A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?:/.test(s) || /^\.[^\s.]/.test(s) || /[[\]\d_]/.test(s)) return null;
  if (/^[-‐‑+~]|[-‐‑]$/.test(s)) return null;
  const words = prepareWords(s);
  return words.length === 1 ? words[0] : null;
}

const inLexicon = (w) => PT_WORDS.has(w) || PT_SHARED.has(w);

/** Phoneme syllables of a word (accents and stress of the whole word), filtered to valid symbols. */
function wordGroups(w, nextClass) {
  return g2pWord(w, nextClass).map((syl) => syl.filter((p) => isPhoneme(p))).filter((g) => g.length);
}

/**
 * A syllable sung on its own note is read inside the word it spells with its neighbours when that word is a
 * frequent Portuguese word and the syllable is not a word itself: "vo" before "cê" is the v o of você (not the
 * clitic v u), "ra" after "pa" the tap of para (dx a, not the initial h a). Everything else keeps the
 * standalone reading (clitics o / de / que, words of their own).
 * @param {string} cur the lyric's only word @param {{ prev?: unknown, next?: unknown }} ctx
 * @param {string|null} nextCtx start class of the next note (liaison when the joined word ends on this note)
 * @returns {string[][]|null}
 */
function joinedSyllables(cur, ctx, nextCtx) {
  if (inLexicon(cur)) return null;
  const prev = neighbourWord(ctx.prev);
  const next = neighbourWord(ctx.next);
  if (!prev && !next) return null;
  const candidates = [];
  if (prev && next) candidates.push([prev, next]);
  if (prev) candidates.push([prev, '']);
  if (next) candidates.push(['', next]);
  for (const [p, n] of candidates) {
    const word = (p + cur + n).normalize('NFC');
    if (!inLexicon(word)) continue;
    const groups = wordGroups(word, n ? null : nextCtx);
    const k = p ? wordGroups(p, null).length : 0;
    const m = wordGroups(cur, null).length;
    const t = n ? wordGroups(n, null).length : 0;
    if (!m || k + m + t !== groups.length) return null; // the syllables do not line up with the notes
    return groups.slice(k, k + m);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Public API

/**
 * Convert one note's lyric (normally one word, possibly a few) to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    if (typeof lyric !== 'string' && !(typeof lyric === 'number' && Number.isFinite(lyric))) return { phonemes: [] };
    const special = specialLyric(lyric);
    if (special) return special;
    const words = prepareWords(lyric);
    if (!words.length) return { phonemes: [] };
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const nextCtx = neighbourClass(c.next);
    if (words.length === 1 && !/^\s*[-‐‑]|[-‐‑]\s*$/.test(String(lyric))) {
      const joined = joinedSyllables(words[0], c, nextCtx);
      if (joined) {
        const out = { phonemes: joined.flat() };
        if (joined.length > 1) out.syllables = joined;
        return out;
      }
    }
    const groups = [];
    for (let i = 0; i < words.length; i++) {
      const nc = i < words.length - 1 ? startClass(words[i + 1]) : nextCtx;
      for (const syl of g2pWord(words[i], nc)) {
        const clean = syl.filter((p) => isPhoneme(p));
        if (clean.length) groups.push(clean);
      }
    }
    const phonemes = groups.flat();
    if (!phonemes.length) return { phonemes: [] };
    const out = { phonemes };
    if (groups.length > 1) out.syllables = groups;
    return out;
  } catch {
    return { phonemes: [] };
  }
}

/**
 * Split pasted lyrics into one lyric per note: whole words; a word hyphenated into syllables ("can-ção") becomes
 * the word plus '-' extension notes; compounds and enclitics ("beija-flor", "amá-lo") become separate words.
 * Rests, breaths, extension marks, raw phonemes (".a b", "[a b]") are kept; punctuation is dropped.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  try {
    if (typeof text !== 'string' && typeof text !== 'number') return [];
    const ext = opts && opts.extension === '+' ? '+' : '-';
    const src = String(text).normalize('NFC').replace(APOS_RE, "'").replace(HYPHEN_RE, '-').replace(/[–—]/g, ' ');
    const out = [];
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    while ((m = re.exec(src))) {
      const tok = m[0];
      if (tok.includes('[')) { out.push(tok); continue; }
      if (/^-+$/.test(tok)) { out.push('-'); continue; }
      if (/^\+[~*]?$/.test(tok)) { out.push(tok); continue; }
      if (/^(?:R|r|sil|pau|br|breath)$/.test(tok)) { out.push(tok); continue; }
      if (/^\.[A-Za-z]/.test(tok)) { out.push(tok); continue; }
      for (const piece of tok.split(/[^\p{L}\p{N}'-]+/u)) {
        const t = piece.replace(/^['-]+|['-]+$/g, '');
        if (!t) continue;
        const { parts, joined } = hyphenParts(t);
        if (parts.length < 2) { out.push(t); continue; }
        if (joined) {
          out.push(parts.join(''));
          for (let i = 1; i < parts.length; i++) out.push(ext);
        } else {
          out.push(...parts);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------
// Language score

/** frequent words that are (almost) only Portuguese */
const PT_WORDS = new Set(`
não você vocês nós eu meu minha minhas meus teu tua tuas teus sua suas seus ele eles elas dele dela deles delas
nosso nossa nossos nossas também então agora aqui ali onde quando muito muita muitos muitas pra pro isso isto aquilo
tudo sim saudade saudades obrigado obrigada beijo beijos beijar olhar olhos olho noite noites sonho sonhos sonhar
menina menino gente cidade verdade felicidade amanhã ontem hoje lindo lindos lindas assim depois vem vai vou sou
estou têm fazer faz dizer diz posso pode mesmo sozinho sozinha carinho ninguém alguém já até bem bom boa mais com
sem em um uma uns umas nem quem ainda sempre lua rua dançar coisa coisas outro outra esse este aquele aquela
adeus deus foi está estão são chuva peito jeito sorriso abraço segredo fogo água céu chão mão mãos mãe pai coração
paixão canção é ao às pelo pela num numa né cê tô tá vamos estamos quero sei amo ficar falar viver morrer
esperar chorar sentir saber querer olhei falei pensei longe perto melhor pior demais cadê oi tchau
olá lá só pé fé pó nó dá vê lê três mês português aí daí cá irmã manhã alô café chá maré bebê avô avó vovó
pôr pôs pôde vêm porém além música sábado país
`.split(/\s+/).filter(Boolean));
/**
 * Portuguese words that are also words of Spanish / Italian / English: 0.8, so that they stay Portuguese when
 * Portuguese is the fallback language (near ties go to the fallback) but do not beat a confident other language.
 */
const PT_SHARED = new Set(`
de do da dos das no na nos nas o a os as e que se me te lhe por para como mas mar sol amor vida mundo nada casa flor
flores cantar dia dias luz paz voz dor cor fim mal ser ter era tempo terra toda todo todos todas linda rosa tu alma
algo antes boca bonita bonito cada calor cara cerca contigo desde destino entre estar feliz frio gente grande
pequeno pena primavera solo sola sobre triste vamos vez amar ama amas sabe sabes porque nunca alegria tanto
`.split(/\s+/).filter(Boolean));
/** frequent words of the neighbouring languages that Portuguese does not have */
const FOREIGN_WORDS = new Set(`
the and you is are of to in it my your love yeah baby el la los las y yo mi muy pero es un una del al con
quiero tiempo siempre cuando donde ahora noche luna cielo fuego puedo puede tengo tiene eres estoy soy voy hoy
ella nosotros conmigo sin hasta gracias hola corazón canción bien aquí también mujer hombre il le les et je est
une des ce qui pas avec pour dans der die und ich nicht ist ein eine che non per sono io amore cuore
`.split(/\s+/).filter(Boolean));

/** spellings Portuguese does not use (English / German / Spanish / Italian clusters, doubled letters …) */
const FOREIGN_SPELLING_RE = /th|sh|ck|ph|gh|tz|sch|ee|oo|aa|uu|ll|tt|pp|ff|dd|bb|gg|mm|nn|zz|wh|kn|[kwy]/;

function wordScore(w) {
  if (PT_WORDS.has(w)) return 0.9;
  if (FOREIGN_WORDS.has(w)) return 0.05;
  if (PT_SHARED.has(w)) return 0.8;
  if (/[ñßœæøåčšžłđ]/.test(w)) return 0;
  if (/[ãõ]/.test(w)) return 0.95;
  if (/ç[ãõoa]|ções$|ção$/.test(w)) return 0.95;
  if (/[áéíóúâêô][^aeiouáéíóúâêô]+[iu][aeo]s?$/.test(w)) return 0.9; // família, história, água, ciência
  let s = 0.35;
  const foreign = FOREIGN_SPELLING_RE.test(w);
  const badEnd = /[^aeiouáéíóúâêôàlrszmxiu]$/.test(w); // Portuguese words end in a vowel, l r s z m (x)
  if (!foreign && !badEnd && /[aeiouáéíóúâêôà]/.test(w)) s += 0.15; // well-formed Portuguese spelling
  if (/(?:ando|endo|indo|ado|ada|ados|adas|ido|ida|idos|idas|ar|er|ir)$/.test(w)) s += 0.1;
  if (/ç/.test(w)) s += 0.3;
  if (/[êô]/.test(w)) s += 0.3;
  if (/â/.test(w)) s += 0.25;
  if (/[áéíóú]/.test(w)) s += 0.1;
  if (/[èìòùäëïöû]/.test(w)) s -= 0.3;
  if (/(?:lh|nh)[aeiouáéíóúâêô]/.test(w)) s += 0.3;
  if (/(?:inh[oa]s?|eir[oa]s?|agem|agens|mente|dade|dades|zinh[oa]s?|ou|eis|ais)$/.test(w)) s += 0.2;
  if (/[aeiou](?:m|ns)$/.test(w)) s += 0.15;
  if (/ou|ei|oi/.test(w)) s += 0.05;
  if (foreign) s -= 0.3;
  if (badEnd) s -= 0.25;
  if (/(?:^|[^qg])ue/.test(w)) s -= 0.1; // Spanish ue (puede, fuego)
  if (!/[aeiouáéíóúâêôãõàyü]/.test(w)) s -= 0.25;
  return Math.max(0.02, Math.min(0.85, s));
}

/**
 * Likelihood (0..1) that a lyric is Portuguese: ã/õ, -ção and Portuguese accent patterns ~0.95, frequent
 * Portuguese words 0.9, ç / ê / ô / lh / nh / -inho / -eiro / final -m raise the letter-pattern guess, other
 * scripts and spellings foreign to Portuguese (ñ, th, k, w, ll, final t/d/k …) ~0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    if (typeof lyric !== 'string' && typeof lyric !== 'number') return 0;
    const raw = String(lyric).normalize('NFC').trim();
    if (!raw) return 0;
    if (/[Ͱ-ԯ֐-ۿ฀-๿ᄀ-ᇿ぀-ヿ㄰-㆏㐀-鿿가-힯豈-﫿ｦ-ﾟ]/.test(raw)) return 0;
    if (/[¿¡]/.test(raw)) return 0;
    const words = prepareWords(raw, false);
    if (!words.length) return /\d/.test(raw) ? 0.3 : 0;
    let total = 0, strong = 0;
    for (const w of words) {
      const v = wordScore(w);
      total += v;
      if (v >= 0.9) strong++;
    }
    let sc = total / words.length;
    if (words.length > 1 && strong) sc = Math.max(sc, 0.6 + 0.3 * (strong / words.length));
    return Math.max(0, Math.min(1, sc));
  } catch {
    return 0;
  }
}
