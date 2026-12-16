// (1.1.10) websing: copied from Cantora src/synth/phonemizers/fr.js
// French phonemizer (G2P) for singing: French orthography -> unified phoneme symbols (src/synth/phonemes.js).
//
// Rule-based, no dictionary file: ordered letter rules with left/right context plus a small exception list
// (function words, irregular words, loans). Stress is not modelled (French has none at word level).
//
// Vowels   a/à a, â aa, é e, è ê ë ai ei eh, i î y i, o ao (open) / o (closed: final, before [z], ô au eau),
//          ou u, u û ue, eu œu oe, e muet ax.
// Nasals   approximated as vowel + ng: an am en em -> aa ng, in im yn ym ain ein aim -> eh ng, on om -> o ng,
//          un um -> oe ng, oin -> w eh ng, ien -> y eh ng, éen / yen -> … eh ng. A nasal vowel is never split
//          across syllables. Not nasal before a vowel or a doubled n/m (bonne, ennemi, immense).
// Glides   oi -> w a, ou + vowel -> w (oui, jouer), i / y + vowel -> y (pied, lion), ui -> ue i (nuit, one
//          syllable), ill -> y (fille, travail, soleil; ville / mille / tranquille keep l).
// Consonants  ch sh (k in chr / chœur / psych / orchestre …), gn ny, qu k, ph f, th t, ç s, c / g soft before
//          e i y, gu / ge spellings, s between vowels z, x -> k s / g z (ex + vowel) / z (deuxième), -tion s y,
//          h always silent, final consonants silent except c r f l (with the usual lists: -er infinitives,
//          blanc, gentil, clef …) and the common pronounced ones (sept, net, sud, fils, bus, index …).
//          French uvular r has no exact symbol: by default it is sung as the tapped r 'dx' of classical sung
//          French ('rr' for written rr). ctx.rhotic = 'uvular' ('x'), 'trill' ('rr'), 'approx' ('r') or 'tap'
//          overrides this.
// Schwa    internal e muet is sung (petit, samedi, doucement). A final e muet (-e, -es, -ent of verbs) is sung
//          after a consonant cluster that is hard to end a note on (quatre, triste, table, rythme: the
//          next-to-last consonant is an obstruent) and dropped after a single consonant (belle, chante), after
//          liquid / nasal + consonant (porte, parle, forme) or after a vowel (vie). It is always dropped before
//          a vowel-initial word (elision), and it is sung whenever melisma notes are available for it
//          (ctx.extensions: "bel-le" -> ['belle', '-']). ctx.schwa = 'always' | 'never' overrides 'auto'.
// Liaison  a latent final consonant (s x z -> z, t d -> t, n -> n, r p) is sung at the start of the following
//          vowel-initial word: inside one lyric ("les amis" -> l e z a m i) and across notes (the note
//          "amis" with ctx.prev "les" starts with z). Applied after determiners, pronouns, prepositions,
//          adverbs and plurals, never after "et", never before h aspiré (les héros) / oui / onze.
//          ctx.liaison = false disables it.
// Elision  l'amour, j'ai, qu'il, jusqu'à, aujourd'hui are handled (the elided article joins the word).
// Digits   are spelled out (21 -> vingt et un, 1er -> premier, 2e -> deuxième).
// Hyphens  inside a lyric separate words (peut-être, dis-moi). Synthesizer V syllable fragments ("chan-" +
//          "-son") are rebuilt from ctx.prev / ctx.next and only this note's part is returned.
//
// splitLyrics(text): one note per whitespace-separated word; a word written with hyphens between syllables
// ("chan-son") becomes the whole word plus one melisma note per extra syllable (['chanson', '-']), while real
// compounds ("dis-moi", "peut-être", "arc-en-ciel") give one note per word. Elided articles stay attached
// ("l' amour" -> "l'amour"). score(lyric): 0..1 likelihood that a lyric is French.

import { isVowel } from '../phonemes.js';

export const meta = { id: 'fr', name: 'French', native: 'Français' };

// ---------------------------------------------------------------------------------------------------------
// Text normalisation

const chr = (...codes) => String.fromCharCode(...codes);
const cls = (...codes) => '[' + chr(...codes) + ']';
const APOS_RE = new RegExp(cls(0x2018, 0x2019, 0x201b, 0x02bc, 0x00b4, 0x60, 0x2032, 0xff07), 'g');
const HYPHEN_RE = new RegExp(cls(0x2010, 0x2011, 0x2012, 0x2013, 0x2212, 0xff0d), 'g');
const DASH_RE = new RegExp(cls(0x2014, 0x2015, 0x2026), 'g'); // em dash, bar, ellipsis
const QUOTE_RE = new RegExp(cls(0x22, 0x201c, 0x201d, 0x201e, 0xab, 0xbb, 0x2039, 0x203a, 0xff02), 'g');
const NBSP_RE = new RegExp(cls(0xa0, 0x202f, 0x2009, 0x3000), 'g'); // French typography puts thin spaces before ! ? ; :

function normText(s) {
  return String(s ?? '').normalize('NFC')
    .replace(APOS_RE, "'").replace(HYPHEN_RE, '-').replace(DASH_RE, ' ').replace(QUOTE_RE, ' ').replace(NBSP_RE, ' ');
}

const VOWEL_LETTERS = 'aàâäeéèêëiîïoôöuùûüyÿœæ';
const isVL = (c) => !!c && VOWEL_LETTERS.includes(c);
const hasVowel = (s) => /[aàâäeéèêëiîïoôöuùûüyÿœæ]/.test(s);
const FR_LETTERS_RE = /^[a-zàâäçéèêëîïôöùûüÿœæ]+$/;

/** Letters that do not occur in French, folded to the closest French spelling. */
const FOLD = {
  'á': 'a', 'ã': 'an', 'å': 'o', 'ā': 'a', 'ă': 'a', 'ą': 'an', 'í': 'i', 'ì': 'i', 'ī': 'i', 'ó': 'o', 'ò': 'o',
  'õ': 'on', 'ø': 'eu', 'ō': 'o', 'ö': 'eu', 'ú': 'ou', 'ū': 'ou', 'ů': 'ou', 'ñ': 'gn', 'ß': 'ss', 'ł': 'l',
  'ś': 's', 'š': 'ch', 'ž': 'j', 'č': 'tch', 'ć': 'tch', 'ř': 'rj', 'ź': 'z', 'ż': 'j', 'ő': 'eu', 'ű': 'u',
  'ý': 'i', 'ğ': 'g', 'ş': 'ch', 'ţ': 'ts', 'ı': 'i', 'đ': 'd', 'ð': 'd', 'þ': 't', 'ŕ': 'r', 'ĺ': 'l', 'ľ': 'l',
  'ń': 'gn', 'ę': 'in', 'ä': 'è', 'ẽ': 'in', 'ũ': 'un', 'ǎ': 'a', 'ě': 'é', 'ť': 't', 'ď': 'd', 'ň': 'gn',
};
const FOLD_RE = new RegExp('[' + Object.keys(FOLD).join('') + ']', 'g');

/** Lower-case a word, fold foreign letters, restore the œ ligature people type as "oe". */
function prepWord(s) {
  let w = String(s).toLowerCase().replace(FOLD_RE, (c) => FOLD[c]);
  w = w.replace(/[^a-zàâäçéèêëîïôöùûüÿœæ0-9'-]/g, ''); // stray marks, symbols, other scripts
  w = w.replace(/oeu/g, 'œu').replace(/oei/g, 'œi').replace(/^oe(?=[bcdfgpst])/, 'œ');
  return w;
}

// ---------------------------------------------------------------------------------------------------------
// Word lists

const words = (s) => new Set(s.trim().split(/\s+/));

/** Words whose final s is pronounced. */
const PRON_S = words(`
  os hélas jadis tennis iris oasis maïs vis lis lys bis gratis ibis pubis cassis tournevis métis myosotis volubilis
  bus autobus minibus omnibus abribus cactus virus bonus campus terminus sinus cosinus lotus humus chorus
  consensus focus rébus angélus eucalyptus papyrus prospectus détritus fœtus lapsus rictus cursus hiatus motus
  blocus vénus anus atlas vasistas pancréas aloès faciès palmarès herpès kermès agnès inès rhinocéros pathos
  cosmos albatros tétanos biceps triceps forceps laps schnaps chips mars ours sens mœurs express stress dress
  boss miss tennis ananas iris jésus-christ`);
const PRON_Z = words('gaz jazz quiz fez oz buzz fizz suez');
const PRON_X = words('phénix félix mix remix fax');
const PRON_T = words(`
  but net brut chut zut dot mat fat rut kit flirt short yaourt scout watt transat fiat out jet set basket
  internet cricket granit déficit transit mazout spot accessit coït huit`);
const PRON_D = words('sud david madrid bled raid aïd caïd stand lad plaid bagdad alfred fjord celluloïd');
const PRON_P = words('cap cep hop stop top slip clip rap handicap jeep gap flop pop hip ketchup julep trip strip drop');
const SILENT_CT = words('respect aspect suspect circonspect irrespect');
const SILENT_C = words('tabac estomac porc croc accroc caoutchouc clerc escroc broc marc');
const SILENT_F = words('clef nerf cerf');
const SILENT_F_PL = words('œuf bœuf');
const SILENT_L = words('gentil outil fusil sourcil persil nombril chenil coutil cul fournil');
/** -er words that keep their r (the -er rule makes it silent otherwise). */
const PRON_ER = words(`
  amer cancer enfer éther hiver laser super revolver cuiller lucifer jupiter esther niger alger kaiser
  poster hamster gangster leader reporter starter bunker joker scooter cutter master freezer rocker sweater
  aster pater magister cher mer fer ver`);
/** -ent words that are nasal [ɑ̃] rather than a silent verb ending (beside the -ment / -ident / -scent rules). */
const NASAL_ENT = words(`
  talent violent excellent insolent indolent équivalent opulent succulent turbulent corpulent somnolent purulent
  ambivalent parent apparent transparent torrent différent indifférent référent adhérent cohérent incohérent
  inhérent récurrent concurrent présent absent omniprésent consent ressent pressent repent content mécontent
  latent patent compétent incompétent impotent omnipotent intermittent pénitent couvent souvent auvent avent
  paravent serpent arpent ardent strident impudent prudent imprudent trident accent innocent décent indécent
  récent argent urgent agent sergent régent intelligent diligent négligent indulgent contingent fréquent
  éloquent conséquent subséquent délinquent affluent influent confluent onguent serment tourment permanent
  imminent éminent proéminent continent pertinent incontinent abstinent laurent vincent comment`);
/** -ent words that are verb forms (silent ending) although a nasal rule would match. */
const VERB_ENT = words(`
  aiment sèment riment expriment impriment suppriment compriment oppriment répriment animent raniment estiment
  déciment liment priment intiment arriment subliment abîment fument allument parfument résument consument
  assument enfument chôment décident guident coïncident réclament clament acclament proclament déclament rament
  entament affament diffament`);
/** -ient words with [jɑ̃] (client) rather than [jɛ̃] (vient) or a silent verb ending (crient). */
const NASAL_IENT = words(`
  client patient impatient orient quotient inconvénient récipient ingrédient expédient efficient coefficient
  déficient conscient inconscient omniscient émollient`);
/** -en words with [ɛn]. */
const EN_LOAN = words('amen abdomen pollen spécimen gluten dolmen lichen hymen cyclamen golden');
/** final -ai pronounced [ɛ] (the default for a word-final -ai is [e]: j'ai, chanterai). */
const AI_EH = words('vrai balai délai essai minerai mai geai');

/** h aspiré: no liaison, no elision before these (accent-stripped prefixes). */
const H_ASPIRE_RE = /^h(ach|aie|aill|ain|air|ais|ait|alet|all|alt|amac|ameau|amst|amb|anch|and|ang|ant|arc|ard|are|ari|arn|arp|asard|ate|ati|auss|aut|avr|eris|ern|eros|ero$|etre|eurt|ibou|ierar|iss|och|ock|oll|omard|ong|ont|oq|ord|ors|ott|oul|ouss|ubl|ue|url|utt|uit$|uitie)/;
/** Vowel-initial words that still block liaison / elision. */
const NO_LIAISON_INTO = words('oui onze onzième ouistiti yaourt yoga yacht yack uhlan ouate');
/** Singular words ending in a silent s / x that do not make liaison. */
const NO_LIAISON_AFTER = words(`
  fois voix temps corps bras pays prix croix choix paix nez bois mois poids repos dos souris paris avis puits
  jus riz palais marais tapis matelas repas cas alors toujours vers travers envers univers ailleurs`);
const T_LIAISON = words(`
  est sont ont font vont sait fait peut veut doit vaut soit tout petit grand quand comment vingt cent dont
  était avait serait aurait faisait allait devait pouvait voulait savait étaient avaient seraient auraient
  huit dit fut`);
const T_LIAISON_NOT = words('pont mont front affront lait trait portrait attrait souhait bienfait forfait extrait retrait');
const N_LIAISON = words('un aucun mon ton son on en rien bien bon plein ancien certain divin moyen commun');
const R_LIAISON = words('premier dernier léger entier');
const Z_AFTER_CONSONANT = words('ils elles leurs plusieurs quels quelles tels telles belles nulles');

// Spelling roots for exceptions inside words.
const ILL_L_RE = /^(v|m|l|tranqu|dist|osc|pup|bac|inst|codic)ill/;
const CH_K_ROOTS = ['orchestr', 'orchid', 'psych', 'archéo', 'archange', 'archaï', 'chor', 'chao', 'choléra', 'chiro', 'eucharist', 'lichen'];
const GN_G_ROOTS = ['diagn', 'stagn', 'agnost', 'cognit', 'gnou', 'gnom', 'magnum', 'inexpugn'];
const GU_U_ROOTS = ['aiguill', 'aiguis', 'linguist'];
const QU_KW_ROOTS = ['aqua', 'équa', 'quatuor', 'adéquat', 'square', 'quartz', 'quadr', 'squa'];
const S_ROOTS = ['vraisembl', 'parasol', 'tournesol', 'entresol', 'contresens', 'asymétr', 'asocial', 'antisocial',
  'aseptique', 'antiseptique', 'présuppos', 'monosyll', 'havresac', 'soubresaut', 'resaler'];

/** Is position i inside one of the roots (anywhere in the word)? */
function inRoot(w, i, roots) {
  for (const r of roots) {
    let idx = w.indexOf(r);
    while (idx >= 0) {
      if (i >= idx && i < idx + r.length) return true;
      idx = w.indexOf(r, idx + 1);
    }
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Exception dictionary: word=phonemes|latent liaison consonant. R = r (mapped by ctx.rhotic), (ax) = optional
// final schwa.

const DICT_SRC = `
le=l ax
de=d ax
je=zh ax
me=m ax
te=t ax
se=s ax
ce=s ax
ne=n ax
que=k ax
les=l e|z
des=d e|z
mes=m e|z
tes=t e|z
ses=s e|z
ces=s e|z
es=eh|z
est=eh|t
et=e
un=oe ng|n
aucun=o k oe ng|n
en=aa ng|n
on=o ng|n
mon=m o ng|n
ton=t o ng|n
son=s o ng|n
bien=b y eh ng|n
rien=R y eh ng|n
bon=b o ng|n
ont=o ng|t
sont=s o ng|t
eu=ue
eus=ue|z
eut=ue|t
eûmes=ue m
eûtes=ue t
eurent=ue R
eusse=ue s
monsieur=m ax s y oe
messieurs=m e s y oe|z
femme=f a m (ax)
femmes=f a m (ax)|z
fils=f i s
pouls=p u
soûl=s u
saoul=s u
août=u t
oignon=ao ny o ng
oignons=ao ny o ng|z
automne=o t ao n (ax)
damner=d a n e|R
condamner=k o ng d a n e|R
second=s ax g o ng|t
seconde=s ax g o ng d (ax)
secondes=s ax g o ng d (ax)|z
sept=s eh t
cinq=s eh ng k
vingt=v eh ng|t
vingts=v eh ng|z
hier=y eh R
fier=f y eh R
fiers=f y eh R|z
tiers=t y eh R
écho=e k o
échos=e k o|z
yacht=y ao t
wagon=v a g o ng
clown=k l u n
football=f u t b ao l
week-end=w i k eh n d
weekend=w i k eh n d
ok=o k eh
okay=o k eh
cool=k u l
jazz=d z a z
pizza=p i d z a
examen=eh g z a m eh ng
solennel=s ao l a n eh l
solennelle=s ao l a n eh l (ax)
moelle=m w a l (ax)
moelleux=m w a l oe|z
poêle=p w a l (ax)
paon=p aa ng
faon=f aa ng
taon=t aa ng
adam=a d aa ng
iceberg=i s b eh R g
gageure=g a zh ue R (ax)
inertie=i n eh R s i
étions=e t y o ng|z
christ=k R i s t
jésus=zh e z ue
parfum=p a R f oe ng
parfums=p a R f oe ng|z
ennemi=eh n m i
ennemis=eh n m i|z
soixante=s w a s aa ng t (ax)
bruxelles=b R ue s eh l (ax)
jean=zh aa ng
jeanne=zh a n (ax)
cœur=k oe R
chœur=k oe R
œufs=oe|z
bœufs=b oe|z
mœurs=m oe R s
ours=u R s
mars=m a R s
sens=s aa ng s
gens=zh aa ng|z
fait=f eh|t
faits=f eh|z
plus=p l ue|z
tous=t u|z
six=s i|z
dix=d i|z
huit=ue i|t
`;

/** Words whose final consonant is pronounced only at a phrase end (six, dix, huit, tous). */
const CTX_FINAL = { six: 's', dix: 's', huit: 't', tous: 's' };

/** Internal number-word variants produced by the number speller. */
const NUM_SPECIAL = {
  '#vingtt': 'v eh ng t', '#vingt0': 'v eh ng', '#dixz': 'd i z', '#cent0': 's aa ng',
};

/** @type {Map<string, { ph: string[], opt: boolean[], latent: string|null }>} */
const DICT = new Map();
function parseEntry(spec) {
  const [phs, latent] = spec.split('|');
  const ph = [];
  const opt = [];
  for (const t of phs.trim().split(/\s+/)) {
    if (!t) continue;
    if (t === '(ax)') { ph.push('ax'); opt.push(true); } else { ph.push(t); opt.push(false); }
  }
  return { ph, opt, latent: latent ? latent.trim() : null };
}
for (const line of DICT_SRC.split('\n')) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const eq = t.indexOf('=');
  if (eq < 1) continue;
  DICT.set(t.slice(0, eq).trim(), parseEntry(t.slice(eq + 1)));
}

/** Elided prefixes (the part before the apostrophe) -> phonemes. */
const ELIDED = {
  l: ['l'], d: ['d'], j: ['zh'], m: ['m'], t: ['t'], s: ['s'], n: ['n'], c: ['s'], 'ç': ['s'], qu: ['k'],
  p: ['p'], jusqu: ['zh', 'ue', 's', 'k'], lorsqu: ['l', 'ao', 'R', 's', 'k'], puisqu: ['p', 'ue', 'i', 's', 'k'],
  quoiqu: ['k', 'w', 'a', 'k'], presqu: ['p', 'R', 'eh', 's', 'k'], quelqu: ['k', 'eh', 'l', 'k'],
  entr: ['aa', 'ng', 't', 'R'], grand: ['g', 'R', 'aa', 'ng'],
};

// ---------------------------------------------------------------------------------------------------------
// Final letters: which are silent, the latent liaison consonant, the e muet

/** Is a final x pronounced (index, lynx, box) rather than silent (deux, prix, voix)? */
function xPronounced(w) {
  return /(^|[^aeiouéèêy])[aeoy]x$/.test(w) || /nx$/.test(w) || PRON_X.has(w);
}

/**
 * Decide the fate of a word ending in -ent: 'nasal' (moment, souvent), 'aa' (client: [jɑ̃]) or 'verb'
 * (chantent, crient: silent ending).
 */
function classifyEnt(w) {
  if (NASAL_IENT.has(w)) return 'aa';
  if (NASAL_ENT.has(w)) return 'nasal';
  if (VERB_ENT.has(w)) return 'verb';
  const stem = w.slice(0, -3);
  if (!hasVowel(stem)) return 'nasal'; // vent, dent, lent, cent, sent, ment
  if (/[ao]i$/.test(stem)) return 'verb'; // -aient, -oient
  if (stem.endsWith('i')) return /[tv]i$/.test(stem) ? 'nasal' : 'verb'; // (il) tient / vient vs (ils) crient
  if (stem.endsWith('m')) { // -ment
    if (/[rl]m$/.test(stem)) return 'verb'; // dorment, calment (serment, tourment are listed)
    if (/omm$/.test(stem)) return 'verb'; // nomment (comment is listed)
    return 'nasal';
  }
  if (stem.endsWith('u')) return 'verb'; // jouent, continuent, marquent
  if (/(ss|ll|nn|tt|rr|pp|ff|cc)$/.test(stem)) return 'verb';
  if (/(id|sc)$/.test(stem)) return 'nasal'; // accident, adolescent
  return 'verb';
}

/**
 * @param {string} w prepared word
 * @returns {{ end: number, latent: string|null, muteE: number, ing: boolean, ientAa: boolean }}
 *   end = letters w[0..end) are pronounced; muteE = index of the final e muet (or -1)
 */
function finalInfo(w) {
  const len = w.length;
  let end = len;
  let latent = null;
  let muteE = -1;
  let plural = false;
  let ing = false;
  let ientAa = false;
  const last = w[len - 1];
  if (len > 1) {
    if (last === 's' && w[len - 2] !== 's' && !PRON_S.has(w)) { end--; latent = 'z'; plural = true; } else if (last === 'x' && !xPronounced(w)) { end--; latent = 'z'; plural = true; } else if (last === 'z' && w[len - 2] !== 'z' && !PRON_Z.has(w)) { end--; latent = 'z'; }
  }
  const stem = w.slice(0, end);
  const c = stem[end - 1];
  if (end > 1) {
    switch (c) {
      case 't':
        if (/ct$/.test(stem)) {
          if (/nct$/.test(stem) || SILENT_CT.has(stem)) end -= 2;
        } else if (/[sf]t$/.test(stem)) {
          // ouest, test, loft: pronounced
        } else if (/pt$/.test(stem)) {
          if (/mpt$/.test(stem)) end -= 2;
        } else if (!PRON_T.has(stem)) {
          end--;
          latent = latent || 't';
          if (stem[end - 1] === 'g') end--; // doigt, vingt
        }
        break;
      case 'd':
        if (!PRON_D.has(stem)) { end--; latent = latent || 't'; }
        break;
      case 'p':
        if (!PRON_P.has(stem)) { end--; latent = latent || 'p'; }
        break;
      case 'g':
        if (/ng$/.test(stem)) {
          if (/[^eo]ing$/.test(stem) && stem.length >= 4) ing = true; else end--;
        } else if (/rg$/.test(stem)) end--;
        break;
      case 'c':
        if ((/nc$/.test(stem) && stem !== 'donc') || SILENT_C.has(stem)) end--;
        break;
      case 'f':
        if (SILENT_F.has(stem) || (plural && SILENT_F_PL.has(stem))) end--;
        break;
      case 'l':
        if (SILENT_L.has(stem)) end--;
        break;
      case 'r':
        if (/er$/.test(stem) && !PRON_ER.has(stem) && !/vers$/.test(stem) && hasVowel(stem.slice(0, -2))) {
          end--;
          latent = latent || 'r';
        }
        break;
      case 'b':
        if (stem === 'plomb' || stem === 'aplomb') end--;
        break;
      default:
        break;
    }
  }
  if (!plural && len > 3 && w.endsWith('ent') && end === len - 1) {
    const k = classifyEnt(w);
    if (k === 'verb') { end = len - 2; muteE = len - 3; latent = 't'; } else if (k === 'aa') ientAa = true;
  }
  if (muteE < 0 && end > 1 && w[end - 1] === 'e' && (end === len || (plural && last === 's' && end === len - 1))
    && hasVowel(w.slice(0, end - 1))) {
    muteE = end - 1;
  }
  return { end, latent, muteE, ing, ientAa };
}

// ---------------------------------------------------------------------------------------------------------
// Letter-to-sound core

const OBSTRUENT_LETTERS = 'pbtdkgfvc';
const isObstruentUnit = (u) => (u.length === 1 ? OBSTRUENT_LETTERS.includes(u) : u === 'ph' || u === 'th' || u === 'ch');

/** Split a run of consonant letters into sound units (ch ph th gn sh ck count once, x twice). */
function consonantUnits(run) {
  const out = [];
  for (let k = 0; k < run.length;) {
    const two = run.slice(k, k + 2);
    if (two === 'ch' || two === 'ph' || two === 'th' || two === 'gn' || two === 'sh' || two === 'ck') { out.push(two); k += 2; continue; }
    if (run[k] === 'x') { out.push('k', 's'); k++; continue; }
    out.push(run[k]);
    k++;
  }
  return out;
}

/** Should "ti" + vowel at position i be read [sj] (nation, patience, démocratie)? */
function tiIsS(w, i, N, muteE) {
  const p = w[i - 1];
  if (p === 's' || p === 'x') return false;
  const r = w.slice(i);
  if (r.startsWith('tion')) return true;
  if (/^ti(al|el|eux|euse|ence|aire|um)/.test(r)) return true;
  if (r.startsWith('tient')) return NASAL_IENT.has(w) || /^tient[a-z]/.test(r);
  if (r.startsWith('tien')) return !!p && 'iïprao'.includes(p);
  if (w.slice(i, N) === 'tie' && muteE === i + 2) return !!p && 'auéi'.includes(p);
  return false;
}

/**
 * Convert the pronounced part of a word to phoneme tokens.
 * @param {string} w prepared word
 * @param {ReturnType<typeof finalInfo>} fin
 * @param {Set<number>|null} breaks letter indices where a syllable fragment starts (no glide across them)
 * @returns {{ p: string, s: number, e: number, opt?: true }[]}
 */
function g2pCore(w, fin, breaks) {
  const N = fin.end;
  const out = [];
  const L = (k) => (k >= 0 && k < N ? w[k] : '');
  const A = (k) => (k >= 0 && k < w.length ? w[k] : '');
  const at = (k, s) => k + s.length <= N && w.startsWith(s, k);
  const V = (k) => isVL(L(k));
  const brk = (k) => !!breaks && breaks.has(k);
  const push = (p, s, e) => { out.push({ p, s, e: e ?? s + 1 }); };
  const nasalOK = (k) => {
    if (k >= N) return true;
    const c = w[k];
    return !isVL(c) && c !== 'n' && c !== 'm' && c !== 'h';
  };
  const softAt = (k) => { const c = L(k); return !!c && 'eéèêëiîïy'.includes(c); };
  const obstLiqBefore = (k) => {
    const a = L(k - 2);
    const b = L(k - 1);
    return !!a && !!b && OBSTRUENT_LETTERS.includes(a) && (b === 'l' || b === 'r');
  };
  /** an e after a vowel letter that is not sounded (gaieté, remerciement, oublierai) */
  const eSilentAfterVowel = (k) => {
    if (w.startsWith('ment', k + 1)) return true;
    let j = k + 1;
    while (j < N && !isVL(w[j])) j++;
    return j - (k + 1) === 1 && j < N;
  };
  const weakE = (k) => {
    if (k === fin.muteE) return true;
    if (w[k] !== 'e' || k >= N) return false;
    const p = A(k - 1);
    if (!isVL(p) || (p === 'u' && 'qg'.includes(A(k - 2) || '#'))) return false;
    return eSilentAfterVowel(k);
  };
  /** a vowel letter at k turns the preceding i / ou / y into a glide */
  const glideOK = (k) => V(k) && !weakE(k) && !brk(k);
  const glideI = (k) => { // i or y at k before a vowel
    if (obstLiqBefore(k)) push('i', k);
    push('y', k);
  };
  const oQual = (k) => {
    if (k >= N) return 'o';
    const c = w[k];
    if (isVL(c)) return 'o';
    if (c === 's' && isVL(L(k + 1))) return 'o';
    if (c === 'z') return 'o';
    if (w.startsWith('tion', k)) return 'o';
    return 'ao';
  };

  let i = 0;
  while (i < N) {
    const c = w[i];
    switch (c) {
      // ------------------------------------------------------------------------------- vowels
      case 'a': {
        if (at(i, 'aill')) { push('a', i); push('y', i + 1, i + 4); i += 4; break; }
        if (at(i, 'ail') && i + 3 >= N) { push('a', i); push('y', i + 1, i + 3); i += 3; break; }
        if ((at(i, 'ain') || at(i, 'aim')) && nasalOK(i + 3)) { push('eh', i, i + 3); push('ng', i, i + 3); i += 3; break; }
        if (at(i, 'ai') || at(i, 'aî')) {
          if (A(i - 1) === 'f' && at(i, 'ais') && isVL(L(i + 3))) { push('ax', i, i + 2); i += 2; break; } // faisons, bienfaisant
          const final = i + 2 >= N && N === w.length;
          push(final && w[i + 1] === 'i' && !AI_EH.has(w) ? 'e' : 'eh', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'au')) { push('o', i, i + 2); i += 2; break; }
        if (at(i, 'ay')) {
          if (w.startsWith('ays', i)) { push('eh', i); push('i', i + 1); i += 2; break; } // pays, paysage
          push('eh', i);
          if (glideOK(i + 2)) push('y', i + 1);
          i += 2;
          break;
        }
        const n1 = L(i + 1);
        if ((n1 === 'n' || n1 === 'm') && nasalOK(i + 2)) { push('aa', i, i + 2); push('ng', i, i + 2); i += 2; break; }
        push('a', i);
        i++;
        break;
      }
      case 'à': case 'ä': push('a', i); i++; break;
      case 'â': push('aa', i); i++; break;
      case 'e': {
        if (i === fin.muteE) { out.push({ p: 'ax', s: i, e: i + 1, opt: true }); i++; break; }
        if (at(i, 'eau')) { push('o', i, i + 3); i += 3; break; }
        if (at(i, 'eu') || at(i, 'eû')) {
          if (at(i, 'euill')) { push('oe', i, i + 2); push('y', i + 2, i + 5); i += 5; break; }
          if (at(i, 'euil') && i + 4 >= N) { push('oe', i, i + 2); push('y', i + 2, i + 4); i += 4; break; }
          if ((at(i, 'eun') || at(i, 'eum')) && nasalOK(i + 3)) { push('oe', i, i + 3); push('ng', i, i + 3); i += 3; break; }
          push('oe', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'ei') || at(i, 'eî')) {
          if (at(i, 'eill')) { push('eh', i, i + 2); push('y', i + 2, i + 4); i += 4; break; }
          if (at(i, 'eil') && i + 3 >= N) { push('eh', i, i + 2); push('y', i + 2, i + 3); i += 3; break; }
          if ((at(i, 'ein') || at(i, 'eim')) && nasalOK(i + 3)) { push('eh', i, i + 3); push('ng', i, i + 3); i += 3; break; }
          push('eh', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'ey')) {
          push('eh', i);
          if (glideOK(i + 2)) push('y', i + 1);
          i += 2;
          break;
        }
        const n1 = L(i + 1);
        if (n1 === 'n' || n1 === 'm') {
          // word-initial en- / em- prefixes stay nasal before n, m, h or a vowel (emmener, ennui, enivrer)
          if (i === 0 && (at(0, 'emm') || /^enn(ui|uy|ob|eig)/.test(w) || /^en(iv|orgu|amour|h)/.test(w))) {
            push('aa', 0, 2); push('ng', 0, 2);
            if (isVL(w[2])) push('n', 1); // enivrer: [ɑ̃.ni.vʁe]
            i = 2;
            break;
          }
          if (w.startsWith('emment', i) && i + 6 >= N) { push('a', i); i++; break; } // évidemment
          if (nasalOK(i + 2)) {
            if (n1 === 'n' && i + 2 >= N && EN_LOAN.has(w)) { push('eh', i); push('n', i + 1); i += 2; break; }
            const prev = A(i - 1);
            let v = 'aa';
            if (prev === 'é' || prev === 'y' || prev === 'ï') v = 'eh';
            else if (prev === 'i') v = (at(i, 'enc') || fin.ientAa || (L(i + 2) === 't' && V(i + 3))) ? 'aa' : 'eh';
            push(v, i, i + 2);
            push('ng', i, i + 2);
            i += 2;
            break;
          }
        }
        // phonetically final e (only silent letters follow)
        if (i + 1 >= N) {
          if (N < w.length) {
            const t = w[N];
            push(t === 'r' || t === 'z' || t === 'd' || t === 'f' || t === 's' ? 'e' : 'eh', i);
          } else {
            push('ax', i); // le, de, que
          }
          i++;
          break;
        }
        // e after a vowel letter, not sounded: gaieté, dévouement, remerciement
        const pv = A(i - 1);
        if (i > 0 && isVL(pv) && !(pv === 'u' && 'qg'.includes(A(i - 2) || '#')) && eSilentAfterVowel(i)) { i++; break; }
        let j = i + 1;
        while (j < N && !isVL(w[j])) j++;
        const run = w.slice(i + 1, j);
        const units = consonantUnits(run);
        let v;
        if (run[0] === 'x') v = 'eh';
        else if (!units.length) v = 'e';
        else if (j >= N) v = 'eh'; // sel, mer, avec, ouest
        else if (units.length === 1) v = i === 0 ? 'e' : 'ax'; // petit, venir, cheval
        else if (run.length >= 2 && run[0] === run[1]) v = (i === 1 && /^(dess[ou]|ress)/.test(w)) ? 'ax' : 'eh'; // belle, terre / dessus
        else if (units.length === 2 && isObstruentUnit(units[0]) && (units[1] === 'l' || units[1] === 'r')) v = i === 0 ? 'e' : 'ax'; // secret
        else v = 'eh'; // merci, reste
        push(v, i);
        i++;
        break;
      }
      case 'é': push('e', i); i++; break;
      case 'è': case 'ê': push('eh', i); i++; break;
      case 'ë':
        if (A(i - 1) === 'u') { i++; break; } // aiguë, ambiguë
        push('eh', i);
        i++;
        break;
      case 'i': case 'î': {
        if (c === 'i' && at(i, 'ill')) {
          if (i === 0 || ILL_L_RE.test(w.slice(0, i + 3)) || (w.endsWith('ville') && i === w.length - 4)) {
            push('i', i); push('l', i + 1, i + 3);
          } else {
            push('i', i); push('y', i + 1, i + 3);
          }
          i += 3;
          break;
        }
        if (c === 'i' && fin.ing && i === w.length - 3) { push('i', i); push('ng', i + 1, i + 3); i += 3; break; }
        const n1 = L(i + 1);
        if ((n1 === 'n' || n1 === 'm') && nasalOK(i + 2)) { push('eh', i, i + 2); push('ng', i, i + 2); i += 2; break; }
        if (glideOK(i + 1)) { glideI(i); i++; break; }
        push('i', i);
        i++;
        break;
      }
      case 'ï':
        if (glideOK(i + 1)) push('y', i); else push('i', i);
        i++;
        break;
      case 'o': {
        if ((at(i, 'oin') || at(i, 'oim')) && nasalOK(i + 3)) { push('w', i); push('eh', i + 1, i + 3); push('ng', i + 1, i + 3); i += 3; break; }
        if (at(i, 'oi') || at(i, 'oî')) { push('w', i); push('a', i + 1); i += 2; break; }
        if (at(i, 'oy')) {
          push('w', i); push('a', i);
          if (glideOK(i + 2)) push('y', i + 1);
          i += 2;
          break;
        }
        if (at(i, 'ou') || at(i, 'où') || at(i, 'oû')) {
          if (at(i, 'ouill')) { push('u', i, i + 2); push('y', i + 2, i + 5); i += 5; break; }
          if (at(i, 'ouil') && i + 4 >= N) { push('u', i, i + 2); push('y', i + 2, i + 4); i += 4; break; }
          if (at(i, 'ouin') && nasalOK(i + 4)) { push('w', i, i + 2); push('eh', i + 2, i + 4); push('ng', i + 2, i + 4); i += 4; break; }
          if (glideOK(i + 2) && !obstLiqBefore(i)) push('w', i, i + 2); else push('u', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'oê')) { push('w', i); push('a', i + 1); i += 2; break; } // poêle
        if (at(i, 'oo')) { push(i + 2 >= N ? 'o' : 'ao', i, i + 2); i += 2; break; }
        const n1 = L(i + 1);
        if ((n1 === 'n' || n1 === 'm') && nasalOK(i + 2)) { push('o', i, i + 2); push('ng', i, i + 2); i += 2; break; }
        push(oQual(i + 1), i);
        i++;
        break;
      }
      case 'ô': case 'ö': push('o', i); i++; break;
      case 'u': {
        if (at(i, 'ueil') && (A(i - 1) === 'c' || A(i - 1) === 'g')) {
          const len = at(i, 'ueill') ? 5 : 4;
          push('oe', i, i + 2); push('y', i + 2, i + len); i += len; break; // accueil, cueillir, orgueil
        }
        if (at(i, 'uill')) { push('ue', i); push('i', i + 1); push('y', i + 2, i + 4); i += 4; break; } // juillet
        if ((at(i, 'ui') || at(i, 'uî')) && !brk(i + 1)) { push('ue', i); push('i', i + 1); i += 2; break; }
        if (at(i, 'uy') && glideOK(i + 2)) { push('ue', i); push('i', i + 1); push('y', i + 1); i += 2; break; }
        const n1 = L(i + 1);
        if ((n1 === 'n' || n1 === 'm') && nasalOK(i + 2)) {
          if (n1 === 'm' && i + 2 >= N) { push('ao', i); push('m', i + 1); i += 2; break; } // album, maximum
          push('oe', i, i + 2); push('ng', i, i + 2); i += 2; break;
        }
        push('ue', i);
        i++;
        break;
      }
      case 'ù': case 'û': case 'ü': push('ue', i); i++; break;
      case 'y': case 'ÿ': {
        if (i === 0 && V(1)) { push('y', i); i++; break; } // yeux, yoga
        const n1 = L(i + 1);
        if ((n1 === 'n' || n1 === 'm') && nasalOK(i + 2)) { push('eh', i, i + 2); push('ng', i, i + 2); i += 2; break; }
        if (glideOK(i + 1) && !isVL(A(i - 1))) { glideI(i); i++; break; }
        push('i', i);
        i++;
        break;
      }
      case 'œ': {
        if (at(i, 'œill')) { push('oe', i); push('y', i + 1, i + 4); i += 4; break; }
        if (at(i, 'œil') && i + 3 >= N) { push('oe', i); push('y', i + 1, i + 3); i += 3; break; }
        if (at(i, 'œu')) { push('oe', i, i + 2); i += 2; break; }
        push('e', i); // œsophage, Œdipe
        i++;
        break;
      }
      case 'æ': push('e', i); i++; break;
      // ------------------------------------------------------------------------------- consonants
      case 'b':
        if (at(i, 'bb')) { push('b', i, i + 2); i += 2; break; }
        push((L(i + 1) === 's' || L(i + 1) === 't') && i > 0 ? 'p' : 'b', i); // absent, obtenir
        i++;
        break;
      case 'c':
        if (at(i, 'cch')) { push('k', i, i + 3); i += 3; break; }
        if (at(i, 'cc')) {
          if (softAt(i + 2)) { push('k', i); push('s', i + 1); } else push('k', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'ch')) {
          const n2 = L(i + 2);
          const k = n2 === 'r' || n2 === 'l' || n2 === 'n' || n2 === 'œ' || inRoot(w, i, CH_K_ROOTS);
          push(k ? 'k' : 'sh', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'ck')) { push('k', i, i + 2); i += 2; break; }
        if (at(i, 'cq')) { i++; break; } // acquérir
        push(softAt(i + 1) ? 's' : 'k', i);
        i++;
        break;
      case 'ç': push('s', i); i++; break;
      case 'd':
        if (at(i, 'dd')) { push('d', i, i + 2); i += 2; break; }
        push('d', i);
        i++;
        break;
      case 'f':
        if (at(i, 'ff')) { push('f', i, i + 2); i += 2; break; }
        push('f', i);
        i++;
        break;
      case 'g':
        if (at(i, 'gn')) {
          if (inRoot(w, i, GN_G_ROOTS)) { push('g', i); i++; break; }
          push('ny', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'gg')) {
          if (softAt(i + 2)) { push('g', i); push('zh', i + 1); } else push('g', i, i + 2);
          i += 2;
          break;
        }
        if (at(i, 'gh')) { push('g', i, i + 2); i += 2; break; }
        if (at(i, 'gu')) {
          if (at(i, 'gueil') || inRoot(w, i, GU_U_ROOTS)) { push('g', i); i++; break; }
          const v2 = L(i + 2);
          if (isVL(v2) && v2 !== 'ï' && v2 !== 'ë') { push('g', i, i + 2); i += 2; break; } // guerre, langue, conjuguons
          push('g', i);
          i++;
          break;
        }
        if (softAt(i + 1)) {
          if (L(i + 1) === 'e' && 'aâoô'.includes(L(i + 2) || '#')) { push('zh', i, i + 2); i += 2; break; } // mangeons, geai, pigeon
          push('zh', i);
          i++;
          break;
        }
        push('g', i);
        i++;
        break;
      case 'h': i++; break; // always silent
      case 'j': push('zh', i); i++; break;
      case 'k': push('k', i); i++; break;
      case 'l':
        if (at(i, 'll')) { push('l', i, i + 2); i += 2; break; }
        push('l', i);
        i++;
        break;
      case 'm':
        if (at(i, 'mm')) { push('m', i, i + 2); i += 2; break; }
        push('m', i);
        i++;
        break;
      case 'n':
        if (at(i, 'nn')) { push('n', i, i + 2); i += 2; break; }
        push('n', i);
        i++;
        break;
      case 'p': {
        if (at(i, 'ph')) { push('f', i, i + 2); i += 2; break; }
        if (at(i, 'pp')) { push('p', i, i + 2); i += 2; break; }
        const silentP = (A(i - 1) === 'm' && L(i + 1) === 't' && !w.startsWith('sympt'))
          || (i === 2 && w.startsWith('bapt')) || (i === 4 && w.startsWith('sculpt'))
          || (i === 2 && w.startsWith('sept') && !/^sept(embr|entr|ua|ennal|ique)/.test(w));
        if (!silentP) push('p', i);
        i++;
        break;
      }
      case 'q':
        if (at(i, 'qu')) {
          if (inRoot(w, i, QU_KW_ROOTS)) { push('k', i); push('w', i + 1); } else push('k', i, i + 2);
          i += 2;
          break;
        }
        push('k', i);
        i++;
        break;
      case 'r':
        if (at(i, 'rr')) { push('RR', i, i + 2); i += 2; break; }
        push('R', i);
        i++;
        break;
      case 's':
        if (at(i, 'sch')) { push('sh', i, i + 3); i += 3; break; }
        if (at(i, 'sh')) { push('sh', i, i + 2); i += 2; break; }
        if (at(i, 'sc') && softAt(i + 2)) { push('s', i, i + 2); i += 2; break; }
        if (at(i, 'ss')) { push('s', i, i + 2); i += 2; break; }
        if ((isVL(A(i - 1)) && V(i + 1) && !inRoot(w, i, S_ROOTS)) || (i === 4 && w.startsWith('trans') && V(5))) push('z', i);
        else push('s', i);
        i++;
        break;
      case 't':
        if (at(i, 'th')) { push('t', i, i + 2); i += 2; break; }
        if (at(i, 'tt')) { push('t', i, i + 2); i += 2; break; }
        if (L(i + 1) === 'i' && V(i + 2) && tiIsS(w, i, N, fin.muteE)) { push('s', i); i++; break; }
        push('t', i);
        i++;
        break;
      case 'v': push('v', i); i++; break;
      case 'w': push('w', i); i++; break;
      case 'x': {
        if (L(i + 1) === 'c' && softAt(i + 2)) { push('k', i); push('s', i, i + 2); i += 2; break; } // excellent
        if (w.startsWith('xième', i) || w.startsWith('xieme', i)) { push('z', i); i++; break; } // deuxième
        if (/^(in|h|co)?[eé]$/.test(w.slice(0, i)) && (V(i + 1) || L(i + 1) === 'h')) { push('g', i); push('z', i); i++; break; } // exemple
        push('k', i); push('s', i);
        i++;
        break;
      }
      case 'z':
        if (at(i, 'zz')) { push('z', i, i + 2); i += 2; break; }
        push('z', i);
        i++;
        break;
      default:
        i++; // unknown letter
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze',
  'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function below100(n) {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7 || t === 9) return t === 7 && u === 1 ? 'soixante-et-onze' : TENS[t] + '-' + UNITS[10 + u];
  if (t === 8) return u === 0 ? 'quatre-vingts' : 'quatre-vingt-' + UNITS[u];
  if (u === 0) return TENS[t];
  if (u === 1) return TENS[t] + '-et-un';
  return TENS[t] + '-' + UNITS[u];
}

function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return below100(r);
  const head = h === 1 ? 'cent' : UNITS[h] + '-cent';
  if (!r) return h === 1 ? head : head + 's';
  return head + '-' + below100(r);
}

/**
 * Spell a non-negative integer in French words ("21" -> "vingt-et-un"). Numbers of 10 digits or more are read
 * digit by digit.
 * @param {number|string} value @returns {string}
 */
export function numberToWords(value) {
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length > 9) return [...digits].map((d) => UNITS[+d]).join(' ');
  const n = parseInt(digits, 10);
  if (n === 0) return 'zéro';
  const parts = [];
  const millions = Math.floor(n / 1e6);
  const thousands = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  if (millions) parts.push(millions === 1 ? 'un-million' : below1000(millions) + '-millions');
  if (thousands) parts.push(thousands === 1 ? 'mille' : below1000(thousands).replace(/(cent|vingt)s$/, '$1') + '-mille');
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/** Ordinal from cardinal words ("vingt-et-un" -> "vingt-et-unième"). */
function ordinalWords(n, feminine) {
  if (n === 1) return feminine ? 'première' : 'premier';
  let s = numberToWords(n);
  s = s.replace(/s$/, '');
  if (/cinq$/.test(s)) return s + 'uième';
  if (/neuf$/.test(s)) return s.slice(0, -1) + 'vième';
  if (/e$/.test(s)) return s.slice(0, -1) + 'ième';
  return s + 'ième';
}

const NUMBER_WORDS = new Set(['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze',
  'treize', 'quatorze', 'quinze', 'seize', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'cent', 'et']);

/**
 * Context-dependent spellings of number words in a word list (vingt-deux [vɛ̃t.dø], quatre-vingt-un [vɛ̃.œ̃],
 * dix-huit [di.zɥit], cent un [sɑ̃.œ̃]).
 * @param {{ text: string, breakAfter: boolean }[]} list
 */
function fixNumberWords(list) {
  for (let k = 0; k < list.length; k++) {
    const w = list[k].text;
    const nx = !list[k].breakAfter && list[k + 1] ? list[k + 1].text : '';
    const pv = k > 0 && !list[k - 1].breakAfter ? list[k - 1].text : '';
    const nxNum = NUMBER_WORDS.has(nx) && nx !== 'et';
    if (w === 'vingt') {
      if (pv === 'quatre') list[k].text = '#vingt0';
      else if (nxNum) list[k].text = '#vingtt';
    } else if (w === 'dix' && (nx === 'huit' || nx === 'neuf')) list[k].text = '#dixz';
    else if (w === 'cent' && nxNum) list[k].text = '#cent0';
  }
}

// ---------------------------------------------------------------------------------------------------------
// Word analysis

const INFO_CACHE = new Map();

/**
 * @typedef {{ p: string, s: number, e: number, opt?: true, liaison?: true }} Tok
 * @typedef {{ text: string, tokens: Tok[], latent: string|null, liaison: string|null, vowelStart: boolean,
 *            ctxFinal: string|null, dict: boolean }} WordInfo
 */

/** @returns {WordInfo} */
function wordInfo(text) {
  const hit = INFO_CACHE.get(text);
  if (hit) return hit;
  /** @type {WordInfo} */
  let info;
  if (NUM_SPECIAL[text]) {
    info = { text, tokens: NUM_SPECIAL[text].split(' ').map((p) => ({ p, s: -1, e: -1 })), latent: null, dict: true };
  } else if (DICT.has(text)) {
    const d = DICT.get(text);
    info = { text, tokens: d.ph.map((p, k) => (d.opt[k] ? { p, s: -1, e: -1, opt: true } : { p, s: -1, e: -1 })), latent: d.latent, dict: true };
  } else if (text && FR_LETTERS_RE.test(text)) {
    const fin = finalInfo(text);
    info = { text, tokens: g2pCore(text, fin, null), latent: fin.latent, dict: false };
  } else {
    info = { text, tokens: [], latent: null, dict: false };
  }
  info.ctxFinal = Object.prototype.hasOwnProperty.call(CTX_FINAL, text) ? CTX_FINAL[text] : null;
  info.vowelStart = startsWithVowelSound(text);
  info.liaison = liaisonFor(text, info);
  if (INFO_CACHE.size > 20000) INFO_CACHE.clear();
  INFO_CACHE.set(text, info);
  return info;
}

const MARK_RE = new RegExp('[' + chr(0x300) + '-' + chr(0x36f) + ']', 'g');
const stripAccents = (s) => s.normalize('NFD').replace(MARK_RE, '');

function startsWithVowelSound(text) {
  if (!text || text[0] === '#') return false;
  if (NO_LIAISON_INTO.has(text)) return false;
  let t = text;
  if (t[0] === 'h') {
    if (H_ASPIRE_RE.test(stripAccents(t))) return false;
    t = t.slice(1);
  }
  const c = t[0];
  if (!isVL(c)) return false;
  if (c === 'y' && t !== 'y' && !t.startsWith('yeu') && isVL(t[1])) return false; // yoga, yaourt (yeux is vowel-initial)
  return true;
}

/** The consonant this word lends to a following vowel-initial word, or null. */
function liaisonFor(text, info) {
  const lat = info.latent;
  if (!lat || text === 'et') return null;
  if (NO_LIAISON_AFTER.has(text)) return null;
  const toks = info.tokens.filter((t) => !t.opt);
  const lastP = toks.length ? toks[toks.length - 1].p : '';
  const endsInConsonant = !!lastP && !isVowel(lastP) && lastP !== 'ng';
  if (lat === 'z') {
    if (!endsInConsonant) return 'z';
    if (Z_AFTER_CONSONANT.has(text) || (lastP === 'l' && text.endsWith('s'))) return 'z';
    return null;
  }
  if (endsInConsonant) return null;
  if (lat === 't') return (T_LIAISON.has(text) || (/(ait|aient|ont)$/.test(text) && !T_LIAISON_NOT.has(text))) ? 't' : null;
  if (lat === 'n') return N_LIAISON.has(text) ? 'n' : null;
  if (lat === 'r') return R_LIAISON.has(text) ? 'R' : null;
  if (lat === 'p') return text === 'trop' || text === 'beaucoup' ? 'p' : null;
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Lyric parsing

const BREAK_PUNCT_RE = /[.,;:!?¡¿…()[\]{}]/;

/**
 * Split a lyric into words. Each word: { text, prefix (elided l' j' qu' … phonemes) }.
 * @returns {{ words: { text: string, prefix: string[], breakAfter: boolean }[], trailingBreak: boolean }}
 */
function parseLyric(s) {
  const out = [];
  let trailingBreak = false;
  const re = /[\p{L}\p{M}'0-9-]+|[^\s\p{L}\p{M}'0-9-]+/gu;
  let m;
  let pendingPrefix = [];
  const addWord = (text) => {
    out.push({ text, prefix: pendingPrefix, breakAfter: false });
    pendingPrefix = [];
  };
  while ((m = re.exec(s))) {
    const tok = m[0];
    if (!/[\p{L}0-9]/u.test(tok)) {
      if (tok.includes('&')) addWord('et');
      if (BREAK_PUNCT_RE.test(tok)) {
        if (out.length) out[out.length - 1].breakAfter = true;
        trailingBreak = true;
      }
      continue;
    }
    trailingBreak = false;
    const whole = prepWord(tok.replace(/^[-']+|[-']+$/g, ''));
    if (DICT.has(whole) && whole.includes('-')) { addWord(whole); continue; }
    for (const piece of tok.split('-')) {
      if (!piece) continue;
      // digits: numbers and ordinals
      const segs = piece.match(/\d+(?:ères?|ers?|res?|ièmes?|iemes?|èmes?|emes?|e|nde?s?)?(?![a-zà-ÿ])|[^\d]+|\d+/gi) || [];
      for (const seg of segs) {
        if (/^\d/.test(seg)) {
          const num = seg.match(/^\d+/)[0];
          const suf = seg.slice(num.length).toLowerCase();
          const n = parseInt(num, 10);
          let spelled;
          if (!suf || num.length > 9) spelled = numberToWords(num);
          else if (/^nde?s?$/.test(suf) && n === 2) spelled = suf.startsWith('nde') ? 'seconde' : 'second';
          else spelled = ordinalWords(n, /^(ère|re)/.test(suf));
          for (const w of spelled.split(/[\s-]+/)) if (w) addWord(w);
          continue;
        }
        addElided(seg);
      }
    }
  }
  if (pendingPrefix.length) out.push({ text: '', prefix: pendingPrefix, breakAfter: false });
  fixNumberWords(out);
  return { words: out, trailingBreak };

  function addElided(seg) {
    const w = prepWord(seg);
    if (!w.includes("'")) { if (w) addWord(w); return; }
    const joined = w.replace(/'/g, '');
    if (DICT.has(joined)) { addWord(joined); return; }
    const parts = w.split("'");
    let k = 0;
    while (k < parts.length - 1) {
      const pre = parts[k];
      if (!pre) { k++; continue; }
      const ph = elidedPrefix(pre);
      if (!ph) {
        // aujourd'hui, prud'homme: one word
        const rest = parts.slice(k).join('');
        if (rest) addWord(rest);
        return;
      }
      pendingPrefix = pendingPrefix.concat(ph);
      k++;
    }
    const lastPart = parts[parts.length - 1];
    if (lastPart) addWord(lastPart);
  }
}

/** Phonemes for an elided prefix (the letters before an apostrophe), or null when it is not one. */
function elidedPrefix(pre) {
  if (Object.prototype.hasOwnProperty.call(ELIDED, pre)) return ELIDED[pre].slice();
  if (/qu$/.test(pre) && pre.length > 2 && FR_LETTERS_RE.test(pre)) {
    const head = wordInfo(pre.slice(0, -2) + 'que').tokens.filter((t) => !t.opt).map((t) => t.p);
    // "quoique"-style heads end in k ax: drop the schwa
    while (head.length && head[head.length - 1] === 'ax') head.pop();
    return head;
  }
  return null;
}

/** Last word of a neighbouring lyric (for liaison into this note) or null at a phrase break. */
function neighbourWord(lyric, which) {
  if (typeof lyric !== 'string') return null;
  const s = normText(lyric).trim();
  if (!s || /^(R|r|sil|pau|SP|AP|br|breath|-+|\+.*|~+)$/.test(s) || s.startsWith('[') || s.startsWith('.')) return null;
  if (which === 'prev' && (/-$/.test(s) || BREAK_PUNCT_RE.test(s[s.length - 1]))) return null;
  if (which === 'next' && BREAK_PUNCT_RE.test(s[0])) return null;
  let p;
  try { p = parseLyric(s); } catch { return null; }
  const list = p.words.filter((x) => x.text || x.prefix.length);
  if (!list.length) return null;
  if (which === 'prev') {
    if (p.trailingBreak) return null;
    const last = list[list.length - 1];
    return last.text ? wordInfo(last.text) : null;
  }
  const first = list[0];
  if (first.prefix.length) return { vowelStart: false, text: '' };
  return wordInfo(first.text);
}

// ---------------------------------------------------------------------------------------------------------
// Syllables

const GLIDES = new Set(['y', 'w', 'ue']);
const LIQUIDS = new Set(['l', 'R', 'RR']);
const OBSTRUENTS = new Set(['p', 'b', 't', 'd', 'k', 'g', 'f', 'v']);

/** Is ph[k] a syllable nucleus? (ue before i is the glide [ɥ] of nuit / lui) */
const isNucleus = (ph, k) => isVowel(ph[k]) && !(ph[k] === 'ue' && ph[k + 1] === 'i');

function onsetLength(cl) {
  const m = cl.length;
  if (!m) return 0;
  if (m >= 2 && GLIDES.has(cl[m - 1])) {
    if (m >= 3 && LIQUIDS.has(cl[m - 2]) && OBSTRUENTS.has(cl[m - 3])) return 3; // trois, pluie
    return 2; // pied, nuit, roi
  }
  if (m >= 2 && LIQUIDS.has(cl[m - 1]) && OBSTRUENTS.has(cl[m - 2])) return 2; // table, prendre
  return 1;
}

/** French syllabification: open syllables, obstruent + liquid (+ glide) onsets, nasal vowels never split. */
function syllabify(ph) {
  const nuc = [];
  for (let k = 0; k < ph.length; k++) if (isNucleus(ph, k)) nuc.push(k);
  if (nuc.length <= 1) return [ph.slice()];
  const out = [];
  let start = 0;
  for (let j = 0; j + 1 < nuc.length; j++) {
    let a = nuc[j] + 1;
    const b = nuc[j + 1];
    while (a < b && ph[a] === 'ng') a++;
    const cut = b - onsetLength(ph.slice(a, b));
    out.push(ph.slice(start, cut));
    start = cut;
  }
  out.push(ph.slice(start));
  return out.filter((x) => x.length);
}

// ---------------------------------------------------------------------------------------------------------
// Phonemize

const REST_LYRICS = new Set(['', 'r', 'sil', 'pau', 'sp', 'ap', 'br', 'breath', 'rest']);
const BREATH_LYRICS = new Set(['br', 'breath', 'ap']);

function specialLyric(raw) {
  const low = raw.toLowerCase();
  if (/^(?:-+|\+[~*]?|\+\d+|~+)$/.test(raw)) return { phonemes: [], extension: true };
  if (BREATH_LYRICS.has(low)) return { phonemes: ['br'] };
  if (REST_LYRICS.has(low)) return { phonemes: ['sil'] };
  return null;
}

function rhoticMap(ctx) {
  const v = String(ctx?.rhotic ?? ctx?.frRhotic ?? '').toLowerCase();
  if (v === 'uvular' || v === 'x' || v === 'ʁ') return { R: 'x', RR: 'x' };
  if (v === 'approx' || v === 'approximant' || v === 'r' || v === 'english') return { R: 'r', RR: 'r' };
  if (v === 'trill' || v === 'rr' || v === 'rolled') return { R: 'rr', RR: 'rr' };
  if (v === 'dx' || v === 'tap-only') return { R: 'dx', RR: 'dx' };
  return { R: 'dx', RR: 'rr' };
}

function schwaMode(ctx) {
  const v = ctx?.schwa;
  if (v === true || v === 'always' || v === 'on') return 'always';
  if (v === false || v === 'never' || v === 'off') return 'never';
  return 'auto';
}

const SONORANT_CONSONANTS = new Set(['l', 'R', 'RR', 'm', 'n', 'ny', 'y', 'w']);

/**
 * Consonant context of an optional final schwa at token k: 0 = right after a vowel (vie), 1 = consonants that
 * end a sung syllable easily (belle, porte, parle), 2 = a cluster that wants the schwa (quatre, triste, table,
 * rythme: the next-to-last consonant is an obstruent).
 */
function schwaContext(toks, k) {
  const cons = [];
  for (let j = k - 1; j >= 0; j--) {
    const p = toks[j].p;
    if (p === 'ng' || isVowel(p)) break;
    cons.unshift(p);
  }
  if (!cons.length) return 0;
  return cons.length >= 2 && !SONORANT_CONSONANTS.has(cons[cons.length - 2]) ? 2 : 1;
}

function finish(flat, ctx) {
  const map = rhoticMap(ctx);
  let syl = syllabify(flat);
  const conv = (p) => (p === 'R' ? map.R : p === 'RR' ? map.RR : p);
  const phonemes = flat.map(conv);
  syl = syl.map((s) => s.map(conv));
  const out = { phonemes };
  if (syl.length > 1) out.syllables = syl;
  return out;
}

/**
 * Convert one note lyric to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number,
 *           rhotic?: 'tap'|'uvular'|'trill'|'approx', schwa?: 'auto'|'always'|'never', liaison?: boolean }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    return phonemizeImpl(lyric, ctx && typeof ctx === 'object' ? ctx : {});
  } catch {
    return { phonemes: [] };
  }
}

function phonemizeImpl(lyric, ctx) {
  const s = normText(lyric).trim();
  if (!s) return { phonemes: [] };
  const special = specialLyric(s);
  if (special) return special;
  if (!/[\p{L}0-9]/u.test(s)) return { phonemes: [] };

  // Synthesizer V syllable fragments: "chan-" + "-son"
  const lead = s.length > 1 && s.startsWith('-');
  const trail = s.length > 1 && s.endsWith('-');
  const prevS = typeof ctx.prev === 'string' ? normText(ctx.prev).trim() : '';
  const nextS = typeof ctx.next === 'string' ? normText(ctx.next).trim() : '';
  const okN = (x) => /\p{L}/u.test(x) && !/\s/.test(x) && !x.startsWith('.') && !x.startsWith('[');
  const leftLinked = okN(prevS) && (lead || /\p{L}-$/u.test(prevS));
  const rightLinked = okN(nextS) && (trail || /^-\p{L}/u.test(nextS));
  const core = s.replace(/^-+|-+$/g, '');
  if ((leftLinked || rightLinked) && core && !/[\s-]/.test(core)) {
    const f = fragment(core, leftLinked ? prevS : '', rightLinked ? nextS : '', ctx);
    if (f) return f;
  }
  const text = lead || trail ? core : s;

  const parsed = parseLyric(text);
  const items = parsed.words.filter((x) => x.text || x.prefix.length);
  if (!items.length) return { phonemes: [] };
  const infos = items.map((x) => wordInfo(x.text));
  const doLiaison = ctx.liaison !== false;
  const prevW = doLiaison ? neighbourWord(ctx.prev, 'prev') : null;
  const nextW = parsed.trailingBreak ? null : neighbourWord(ctx.next, 'next');
  const mode = schwaMode(ctx);

  /** @type {{ p: string, opt?: boolean, on?: boolean, elided?: boolean }[][]} */
  const seq = [];
  for (let k = 0; k < items.length; k++) {
    const item = items[k];
    const info = infos[k];
    const before = k > 0 ? (items[k - 1].breakAfter ? null : infos[k - 1]) : prevW;
    const after = k + 1 < items.length ? (item.breakAfter ? null : infos[k + 1]) : nextW;
    let toks = info.tokens.map((t) => ({ p: t.p, opt: !!t.opt }));
    // liaison consonant from the previous word starts this one
    if (doLiaison && before && !item.prefix.length && info.vowelStart) {
      let lc = before.liaison;
      if (before.text === 'neuf' && /^(ans|heures?)$/.test(info.text)) lc = 'v'; // neuf ans [nœ.vɑ̃]
      else if (before.text === 'temps' && info.text === 'en') lc = 'z'; // de temps en temps
      if (lc) toks.unshift({ p: lc });
    }
    if (item.prefix.length) toks = item.prefix.map((p) => ({ p })).concat(toks);
    // six, dix, huit, tous: final consonant only before a pause
    if (info.ctxFinal && !after) toks.push({ p: info.ctxFinal });
    // neuf ans -> neu|v ans: the v is sung on the next word
    if (info.text === 'neuf' && after && /^(ans|heures?)$/.test(after.text || '') && toks.length && toks[toks.length - 1].p === 'f') toks.pop();
    // optional final schwa
    for (let j = 0; j < toks.length; j++) {
      const t = toks[j];
      if (!t.opt) continue;
      const isLast = j === toks.length - 1;
      const nc = schwaContext(toks, j);
      t.elided = isLast && !!after && after.vowelStart;
      if (t.elided || nc === 0 || mode === 'never') t.on = false;
      else if (mode === 'always') t.on = true;
      else t.on = nc === 2;
    }
    seq.push(toks);
  }
  // melisma notes available: sing the e muet on its own note
  const notes = 1 + Math.max(0, Number(ctx.extensions) | 0);
  const flatAll = seq.flat();
  const countNuclei = () => {
    const ph = flatAll.filter((t) => !t.opt || t.on).map((t) => t.p);
    let n = 0;
    for (let k = 0; k < ph.length; k++) if (isNucleus(ph, k)) n++;
    return n;
  };
  let have = countNuclei();
  if (notes > have) {
    const cands = flatAll.filter((t) => t.opt && !t.on);
    // the last schwas first, elided ones (before a vowel) only as a last resort
    const ordered = [...cands.filter((t) => !t.elided).reverse(), ...cands.filter((t) => t.elided).reverse()];
    for (const t of ordered) {
      if (have >= notes) break;
      t.on = true;
      have++;
    }
  }
  const flat = flatAll.filter((t) => !t.opt || t.on).map((t) => t.p);
  if (!flat.length) return { phonemes: [] };
  return finish(flat, ctx);
}

/** One syllable fragment of a word split over several notes ("chan-" / "-son"). */
function fragment(core, prevS, nextS, ctx) {
  const pieces = (x) => x.split(/-+/).filter(Boolean).map(prepWord);
  const left = prevS ? pieces(prevS) : [];
  const right = nextS ? pieces(nextS) : [];
  const me = prepWord(core);
  const parts = [...left, me, ...right];
  if (!parts.every((p) => FR_LETTERS_RE.test(p))) return null;
  const word = parts.join('');
  const startIdx = left.join('').length;
  const endIdx = startIdx + me.length;
  const notes = 1 + Math.max(0, Number(ctx.extensions) | 0);
  const mode = schwaMode(ctx);
  let mine;
  if (DICT.has(word) || NUM_SPECIAL[word]) {
    const info = wordInfo(word);
    const all = info.tokens.map((t) => t.p);
    const syl = syllabify(all);
    const idx = left.length;
    if (syl.length < parts.length) return null;
    mine = idx === parts.length - 1 ? syl.slice(idx).flat() : syl[idx].slice();
  } else {
    const breaks = new Set();
    let acc = 0;
    for (const p of parts) { acc += p.length; breaks.add(acc); }
    breaks.delete(word.length);
    const fin = finalInfo(word);
    const toks = g2pCore(word, fin, breaks);
    const sel = toks.filter((t) => (t.s >= startIdx && t.s < endIdx)
      || (t.s < startIdx && t.e > startIdx && !isVowel(t.p) && t.p !== 'ng'));
    if (!sel.length) return null;
    const hasOther = sel.some((t, k) => !t.opt && isNucleus(sel.map((x) => x.p), k));
    for (let k = 0; k < sel.length; k++) {
      const t = sel[k];
      if (!t.opt) continue;
      const nc = schwaContext(sel, k);
      if (!hasOther) t.on = true;
      else if (mode === 'never') t.on = false;
      else if (mode === 'always') t.on = nc > 0;
      else t.on = nc === 2;
    }
    let have = 0;
    const flatP = sel.filter((t) => !t.opt || t.on).map((t) => t.p);
    for (let k = 0; k < flatP.length; k++) if (isNucleus(flatP, k)) have++;
    if (notes > have) for (const t of sel) if (t.opt && !t.on && have < notes) { t.on = true; have++; }
    mine = sel.filter((t) => !t.opt || t.on).map((t) => t.p);
  }
  if (!mine.length) return null;
  return finish(mine, ctx);
}

/**
 * Pronunciation of one French word (no context), for tools and debugging.
 * @param {string} word @returns {string[]}
 */
export function g2p(word) {
  return phonemize(String(word ?? ''), {}).phonemes;
}

// ---------------------------------------------------------------------------------------------------------
// Lyric splitting

const SPECIAL_TOKEN_RE = /^(-+|\+[~*]?|\+\d+|R|r|sil|pau|br|breath|SP|AP|~+)$/;
const SPLIT_PUNCT_RE = /^[.,!?;:()[\]{}<>/\\|*_~^…¡¿]+|[.,!?;:()[\]{}<>/\\|*_~^…¡¿]+$/g;
/** Words after a hyphen that make a compound of separate words (dis-moi, est-ce, arc-en-ciel). */
const CLITICS = words('moi toi soi nous vous lui leur leurs y en il elle ils elles on je tu ce ci là t même mêmes à');
const CLITIC_ARTICLES = words('le la les');
/** Common members of hyphenated compounds (peut-être, grand-mère, après-midi, quatre-vingt). */
const COMPOUND_WORDS = words(`
  après midi grand grande grands grandes mère mères père pères petit petite petits petites fils fille filles au aux
  dessus dessous delà deçà bas haut là ci peut être rendez arc ciel chef sous sur entre tout toute tous quelque
  chose vis face tête bonne nuit jour bon demi demie mi belle beau beaux porte garde arrière avant contre hors non
  plus moins soi disant un une deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize
  vingt vingts trente quarante cinquante soixante cent cents mille et c'est qu'est est dire jusque ici celle celui
  ceux celles cet va vas dis fais allez allons aimez aime viens venez laisse donne regarde écoute peux veux`);

/**
 * Split pasted French lyrics into one lyric per note.
 * @param {string} text
 * @param {{ extension?: '-'|'+' }} [opts]
 * @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  const ext = opts && (opts.extension === '+' || opts.extension === '-') ? opts.extension : '-';
  const out = [];
  try {
    const src = normText(text);
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    let carry = '';
    const emit = (t) => {
      if (carry) { t = carry + t; carry = ''; }
      out.push(t);
    };
    while ((m = re.exec(src))) {
      let tok = m[0];
      if (tok.includes('[')) { emit(tok); continue; }
      if (SPECIAL_TOKEN_RE.test(tok)) { out.push(tok.startsWith('-') ? '-' : tok); continue; }
      if (/^\.[A-Za-z]/.test(tok)) { out.push(tok); continue; }
      tok = tok.replace(SPLIT_PUNCT_RE, '').replace(/^'+/, '');
      tok = tok.replace(/^-+|-+$/g, '');
      if (!tok || !/[\p{L}0-9]/u.test(tok)) continue;
      // "l' amour": an elided article written apart joins the next word
      if (/'$/.test(tok)) {
        const pre = prepWord(tok.slice(0, -1));
        if (Object.prototype.hasOwnProperty.call(ELIDED, pre) || /qu$/.test(pre)) { carry += tok; continue; }
        tok = tok.replace(/'+$/, '');
        if (!tok) continue;
      }
      const parts = tok.split('-').filter(Boolean);
      if (parts.length < 2 || DICT.has(prepWord(tok))) { emit(tok); continue; }
      const low = parts.map((p) => prepWord(p));
      // dis-moi, va-t-il, donne-le-moi (only pronouns after the first word), peut-être / arc-en-ciel (all
      // parts are compound members) and la-la-la are separate words; anything else is a syllable split.
      const cliticTail = low.slice(1).every((p, k) => CLITICS.has(p) || (CLITIC_ARTICLES.has(p) && /[szxeét]$/.test(low[k])));
      const separate = low.every((p) => p === low[0])
        || (cliticTail && (low[0].length > 1 || low[0] === 'a' || low[0] === 'y'))
        || low.every((p) => COMPOUND_WORDS.has(p) || CLITICS.has(p) || /^\d+$/.test(p));
      if (separate) {
        // va-t-il: the euphonic t belongs to the pronoun
        let tcarry = '';
        for (const p of parts) {
          if (p.toLowerCase() === 't') { tcarry = p + '-'; continue; }
          emit(tcarry + p);
          tcarry = '';
        }
        if (tcarry) emit(tcarry.slice(0, -1));
      } else {
        emit(parts.join(''));
        for (let k = 1; k < parts.length; k++) out.push(ext);
      }
    }
    if (carry) out.push(carry.replace(/'+$/, '') || carry);
  } catch {
    return out;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Language detection

/** kana, CJK, Hangul, Cyrillic, Greek, Hebrew / Arabic, Thai */
const OTHER_SCRIPT_RE = new RegExp('[' + [[0x3040, 0x30ff], [0x3400, 0x9fff], [0xac00, 0xd7af], [0x400, 0x4ff], [0x370, 0x3ff], [0x590, 0x6ff], [0xe00, 0xe7f]].map(([a, b]) => chr(a) + '-' + chr(b)).join('') + ']');
const NON_FR_RE = /[ñãõáíóúòìåäößøąęłśźżčřšžůőűăşţğıǎě]/;
/** letters (almost) only French uses: œ ë ï î û, è inside a word, où, ç before on / ai / oi / u (garçon, français) */
const FR_ONLY_RE = /[œæëïîû]|è(?=.)|où|ç(on|ai|oi|u)|^ça$/;
const FR_STRONG_RE = /[èêç]/;
const FR_MEDIUM_RE = /[éàâôù]/;
const ELISION_RE = /^(l|d|j|qu|n|m|t|s|c|jusqu|lorsqu|puisqu|quelqu)'[a-zàâéèêëîïôûùüÿœh]/;
const COMMON_STRONG = words(`
  les des du une et est je elle nous vous ils elles mon ton ses ces cette qui quoi dans avec sans sous moi toi
  eux aux pas rien tout tous toute toutes jamais toujours aussi comme quand pourquoi comment ici amour coeur cœur
  nuit jour jours vie monde reve rêve soleil ciel terre feu eau yeux enfant enfants homme femme ami amie amis
  petit petite chanson chanter chante danser aime aimer aimes aiment bonjour bonsoir merci oui etre être
  faire veux peux sais suis sommes sont ont avait etait était seul seule doux douce heureux heureuse pleure
  pleurer rire sourire lumiere lumière chemin maison ville pluie neige printemps ete été fleur fleurs oiseau
  oiseaux etoile étoile etoiles étoiles lune matin soir demain hier parfois peut-etre peut-être ailleurs quelque
  personne parce puis alors depuis avant apres après vers chez deux trois quatre cinq huit neuf dix beaucoup
  souvent tendresse bouche visage regarder regarde viens vais vas dis dit fait peut veut fois leur leurs notre votre celui
  celle ceux aujourd'hui voilà voici chaque autre autres tellement vraiment doucement jusqu quelqu`);
const COMMON_MEDIUM = words(`
  le de un il ne ce que sur au mal bien mais ou lui belle beau grand grande encore pour plus vent pays rose
  silence regard souvenir ensemble route chose adieu danse non mais entre cent mille premier pendant va sept
  moment sentiment passion nation question simple image nature place table rage`);
const COMMON_WEAK = words('la on son si me te se a en y ma ta sa mes tes tu');
const OTHER_LANG = words(`
  the you and i my is it of to in what with this that your be are oh yeah baby don't can't i'm we they he she
  love heart night light girl boy want need know just like all now go come say one way time feel
  el los las yo mi amor corazon corazón por con para pero como muy quiero eres soy esta está sono io ti mio
  che per della questo ich und der die das nicht ist ein eine mein dein bist wir ja nein`);

function wordScore(w0) {
  const w = w0.replace(/^'+|'+$/g, '');
  if (!w) return null;
  if (NON_FR_RE.test(w)) return 0.03;
  if (ELISION_RE.test(w)) return 0.98;
  if (FR_ONLY_RE.test(w)) return 0.98;
  const plain = stripAccents(w);
  if (COMMON_STRONG.has(w) || COMMON_STRONG.has(plain)) return 0.97;
  if (OTHER_LANG.has(w)) return 0.05;
  if (/(ê|ês|ô)$/.test(w) || w === 'é') return 0.3; // você, três, avô, é: Portuguese spellings
  if (FR_STRONG_RE.test(w)) return 0.9;
  if (COMMON_MEDIUM.has(w)) return 0.8;
  if (FR_MEDIUM_RE.test(w)) return 0.85;
  if (COMMON_WEAK.has(w)) return 0.8;
  let sc = 0.3;
  const fr = [/eau/, /(eux|aux|oux)$/, /oi/, /ou/, /ai/, /ei/, /eu/, /qu[eiao]/, /gn/, /ill/, /(ent|ez|ais|ait|aient|ons|er)$/,
    /(elle|ette|eur|eurs|oire|ance|ence|ique|isme|esse|ée|aine?|eille?|ment|tion)$/, /^(re|dé|pré|en)/, /[^aeiou]e$/];
  const other = [/th/, /wh/, /ck/, /sh/, /w/, /k/, /ing$/, /ght/, /ee/, /oo/, /ea/, /y[^aeiouœ]/, /[^aeiou]y$/, /[aeiu]o$/, /[^aeiou]o$/,
    /^(ka|ki|ku|ko|sa|shi|su|ta|chi|tsu|na|ni|nu|ha|hi|mu)$/, /[^aeiouyrlnmsxtzc]$/];
  let plus = 0;
  for (const r of fr) if (r.test(plain)) plus++;
  for (const r of other) if (r.test(plain)) sc -= 0.15;
  sc += Math.min(3, plus) * 0.13;
  return Math.max(0.05, Math.min(0.8, sc));
}

/**
 * Likelihood (0..1) that a lyric is French: French diacritics (è ê ç œ …) and elisions (l', qu') score high,
 * common French words high, letter patterns (eau, -eux, -ent, oi, gn, ill) moderately, foreign diacritics and
 * other scripts zero.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    const s = normText(lyric).trim().toLowerCase();
    if (!s) return 0;
    if (OTHER_SCRIPT_RE.test(s)) return 0;
    const ws = s.split(/[^\p{L}']+/u).filter((x) => /\p{L}/u.test(x));
    if (!ws.length) return /\d/.test(s) ? 0.2 : 0;
    let total = 0;
    let n = 0;
    for (const w of ws) {
      const v = wordScore(w);
      if (v == null) continue;
      total += v;
      n++;
    }
    if (!n) return 0;
    return Math.max(0, Math.min(1, total / n));
  } catch {
    return 0;
  }
}
