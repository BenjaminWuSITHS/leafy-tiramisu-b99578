// (1.1.10) websing: copied from Cantora src/synth/diffsinger/g2p.js
// DiffSinger dictionary G2P (the OpenUtau "DIFFS" phonemizers) for one voicebank:
//   * dsdict(-<lang>).yaml lookup (symbols with types vowel/stop/fricative/…; entries grapheme -> phonemes;
//     replacements base-G2P symbol -> bank symbol), with per-language lookup variants
//     (ja: kana <-> romaji and mora splitting, zh: hanzi -> pinyin, tone marks/digits, en: case/punctuation)
//   * special lyrics: R/r/sil/SP -> SP, br/breath/AP -> AP, '-'/'+'… -> extend the previous vowel
//   * raw phoneme input ('.k a', '[k a]', note.phonemes), language prefixes ('ja:か') and the
//     lang-prefixed symbols of multi-language banks ('ja/a')
//   * fallback for words missing from the dictionary: the unified phonemizers (src/synth/phonemizers)
//     mapped to the closest bank phonemes (ARPAbet for English banks, romaji for Japanese, pinyin
//     initials/finals for Chinese).
// Pure logic (no DOM, no fetch): dictionaries are parsed from text by the caller (frontend.js).

import { PHONEMES } from '../phonemes.js';
import { parseYaml, parseInlineYaml, stripComment, normalizeLang, flowScanner } from './dsfs.js';

/* ------------------------------------------------------------------ dsdict parsing */

const KV_RE = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^:"'][^:]*?)\s*:(?:[ \t]+(.*))?$/;

function unq(k) {
  const t = k.trim();
  if (t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0]) return parseInlineYaml(t);
  return t;
}

// "{grapheme: "x", phonemes: [a, b]}" (the layout of large generated dictionaries) without the flow parser
const FLOW_ENTRY_RE = /^\{\s*grapheme\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^"',{}[\]\s][^,{}[\]]*?))\s*,\s*phonemes\s*:\s*\[([^\]"'#]*)\]\s*\}$/;

function flowEntry(rest) {
  const m = FLOW_ENTRY_RE.exec(rest);
  if (!m) return null;
  let g;
  if (m[1] !== undefined) {
    if (m[1].includes('\\')) return null;
    g = m[1];
  } else if (m[2] !== undefined) g = m[2].replace(/''/g, "'");
  else g = m[3].trim();
  const phonemes = [];
  for (const p of m[4].split(',')) {
    const s = p.trim();
    if (s) phonemes.push(s);
  }
  return { grapheme: g, phonemes };
}

/**
 * A flow value ('[a, b,' ...) that continues on the next lines: the value with its continuation lines appended until
 * its brackets balance (a line at minIndent or less that starts the next item or key ends it, closed or not), and
 * the index of the last line used. Single-line values come back unchanged.
 */
function flowContinued(v, lines, li, minIndent) {
  if (v[0] !== '[' && v[0] !== '{') return { text: v, li };
  const scan = flowScanner();
  if (scan.feed(v) <= 0) return { text: v, li };
  let text = v;
  while (scan.depth > 0 && li + 1 < lines.length) {
    const raw = lines[li + 1];
    const t = raw.trim();
    if (t) {
      let ind = 0;
      while (ind < raw.length && (raw[ind] === ' ' || raw[ind] === '\t')) ind++;
      if (ind <= minIndent && t[0] !== ']' && t[0] !== '}' && (t === '-' || t.startsWith('- ') || KV_RE.test(stripComment(t).trim()))) break;
    }
    li++;
    const more = ` ${stripComment(t).trim()}`;
    text += more;
    scan.feed(more);
  }
  return { text, li };
}

/** Fast line parser for the usual dsdict layout; returns null when the file needs the full YAML parser. */
function parseDsDictFast(text) {
  const lines = String(text).replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const out = { symbols: [], entries: [], replacements: [] };
  let section = null;
  let known = false;
  let itemIndent = -1;
  let item = null;
  let listKey = null;
  let li = -1;
  /** an inline value with the continuation lines of a multi-line flow collection (advances li past them) */
  const inline = (v, minIndent) => {
    const r = flowContinued(v, lines, li, minIndent);
    li = r.li;
    return r.text;
  };
  while (++li < lines.length) {
    const line = lines[li];
    let ind = 0;
    while (ind < line.length && line.charCodeAt(ind) === 32) ind++;
    if (ind >= line.length) continue;
    const c = line[ind];
    if (c === '#') continue;
    if (c === '\t') return null;
    let s = line.slice(ind);
    if (s.indexOf('#') >= 0) s = stripComment(s);
    s = s.trimEnd();
    if (!s) continue;
    if (ind === 0 && c !== '-') {
      // document markers and directives ('%YAML 1.2', '%TAG …': some generated dictionaries start with one)
      if (s === '---' || c === '%') continue;
      const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(s);
      if (!m) return null;
      item = null;
      listKey = null;
      itemIndent = -1;
      const k = m[1];
      section = k === 'symbols' ? out.symbols : k === 'entries' ? out.entries : k === 'replacements' ? out.replacements : null;
      known = !!section;
      if (m[2]) {
        if (section) {
          const v = parseInlineYaml(inline(m[2], 0));
          if (Array.isArray(v)) section.push(...v);
          else if (v != null) return null;
        }
        section = null;
      }
      continue;
    }
    if (!section) {
      if (!known && ind === 0) return null;
      continue; // body of an ignored top-level key
    }
    if (c === '-' && (s.length === 1 || s[1] === ' ')) {
      if (itemIndent < 0) itemIndent = ind;
      if (ind === itemIndent) {
        const rest = s.slice(1).trim();
        listKey = null;
        if (!rest) {
          item = {};
          section.push(item);
          continue;
        }
        if (rest[0] === '{') {
          const fe = section === out.entries ? flowEntry(rest) : null;
          if (fe) {
            item = fe;
            section.push(item);
            continue;
          }
          const v = parseInlineYaml(inline(rest, ind));
          if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
          item = v;
          section.push(item);
          continue;
        }
        const kv = KV_RE.exec(rest);
        if (!kv) return null;
        item = {};
        section.push(item);
        const key = unq(kv[1]);
        if (kv[2] === undefined || kv[2] === '') {
          item[key] = [];
          listKey = key;
        } else item[key] = parseInlineYaml(inline(kv[2], ind));
        continue;
      }
      if (ind > itemIndent && item && listKey) {
        const v = parseInlineYaml(inline(s.slice(1).trim(), ind));
        if (!Array.isArray(item[listKey])) item[listKey] = [];
        if (v != null) item[listKey].push(v);
        continue;
      }
      return null;
    }
    if (!item || ind <= itemIndent) return null;
    const kv = KV_RE.exec(s);
    if (!kv) return null;
    const key = unq(kv[1]);
    if (kv[2] === undefined || kv[2] === '') {
      item[key] = [];
      listKey = key;
    } else {
      item[key] = parseInlineYaml(inline(kv[2], itemIndent));
      listKey = null;
    }
  }
  return out;
}

/**
 * Parse a dsdict*.yaml text -> { symbols: [{symbol, type}], entries: [{grapheme, phonemes}], replacements: [{from, to}] }
 * (all scalars kept as strings).
 */
export function parseDsDict(text) {
  let fast = null;
  try {
    fast = parseDsDictFast(text);
  } catch {
    fast = null;
  }
  if (fast) return fast;
  const data = parseYaml(text, { raw: true }) || {};
  return {
    symbols: Array.isArray(data.symbols) ? data.symbols : [],
    entries: Array.isArray(data.entries) ? data.entries : [],
    replacements: Array.isArray(data.replacements) ? data.replacements : [],
  };
}

/** Separators of the compact dictionary form (control characters no grapheme or phoneme contains). */
const ENTRY_SEP = '\u0001';
const PH_SEP = '\u0002';

/** A parsed dsdict: grapheme lookup, symbol types and base-G2P replacements. */
export class DsDictionary {
  /**
   * @param {{symbols?: any[], entries?: any[], replacements?: any[]}|string} data parsed data or YAML text
   * @param {{ lang?: string, file?: string }} [meta]
   */
  constructor(data = {}, meta = {}) {
    if (typeof data === 'string') data = parseDsDict(data);
    this.lang = meta.lang || '';
    this.file = meta.file || '';
    /** @type {Map<string, string>} symbol -> type ('vowel', 'stop', 'semivowel', …) */
    this.symbols = new Map();
    for (const s of data.symbols || []) {
      if (!s || typeof s !== 'object') continue;
      const sym = s.symbol ?? s.phoneme;
      if (sym == null || sym === '') continue;
      this.symbols.set(String(sym), String(s.type ?? '').trim().toLowerCase());
    }
    /** @type {Map<string, string[]>} */
    this.entries = new Map();
    for (const e of data.entries || []) {
      if (!e || typeof e !== 'object' || e.grapheme == null) continue;
      const g = String(e.grapheme);
      if (this.entries.has(g)) continue;
      let ph = e.phonemes;
      if (typeof ph === 'string') ph = ph.trim().split(/\s+/);
      if (!Array.isArray(ph)) continue;
      this.entries.set(g, ph.filter((x) => x != null && x !== '').map(String));
    }
    /** @type {Map<string, string[]>} */
    this.replacements = new Map();
    for (const r of data.replacements || []) {
      if (!r || typeof r !== 'object' || r.from == null || r.to == null) continue;
      const to = Array.isArray(r.to) ? r.to.map(String) : String(r.to).trim().split(/\s+/);
      this.replacements.set(String(r.from), to.filter(Boolean));
    }
    this._lower = null;
  }

  get size() {
    return this.entries.size;
  }

  /** Phonemes for a grapheme (exact), or null. */
  query(g) {
    const v = this.entries.get(g);
    if (v === undefined) return null;
    if (typeof v !== 'string') return v || null;
    // a dictionary rebuilt from its compact form (fromCompact) keeps each entry's phonemes joined until first use
    const arr = v ? v.split(PH_SEP) : [];
    this.entries.set(g, arr);
    return arr;
  }

  /**
   * Case-insensitive index: lower-cased grapheme -> the first grapheme with that lower case, where the two differ
   * (lower-case graphemes, the usual case, need no entry). Built on first use, or sent with the compact form.
   */
  lowerIndex() {
    if (!this._lower) {
      const seen = new Set();
      this._lower = new Map();
      for (const k of this.entries.keys()) {
        const l = k.toLowerCase();
        if (seen.has(l)) continue;
        seen.add(l);
        if (l !== k) this._lower.set(l, k);
      }
    }
    return this._lower;
  }

  /** Exact, then case-insensitive lookup (the first grapheme of that lower case wins). */
  queryCI(g) {
    const hit = this.query(g);
    if (hit) return hit;
    const l = String(g).toLowerCase();
    const idx = this.lowerIndex();
    return this.query(idx.has(l) ? idx.get(l) : l);
  }

  /**
   * Compact, structured-clone friendly form (dictionary worker -> main thread): two long strings instead of one
   * object per entry, so posting a dictionary of 270k entries costs a copy of two strings, and fromCompact rebuilds
   * it on the receiving thread without parsing YAML.
   */
  toCompact() {
    const keys = [];
    const vals = [];
    const extra = [];
    for (const [g, v] of this.entries) {
      const ph = typeof v === 'string' ? (v ? v.split(PH_SEP) : []) : v;
      if (g.includes(ENTRY_SEP) || ph.some((p) => p.includes(ENTRY_SEP) || p.includes(PH_SEP))) extra.push([g, ph]);
      else {
        keys.push(g);
        vals.push(ph.join(PH_SEP));
      }
    }
    return {
      v: 1,
      lang: this.lang,
      file: this.file,
      symbols: [...this.symbols],
      replacements: [...this.replacements],
      count: keys.length,
      keys: keys.join(ENTRY_SEP),
      vals: vals.join(ENTRY_SEP),
      extra,
      lower: [...this.lowerIndex()],
    };
  }

  /**
   * Rebuild a dictionary from toCompact() output. Large dictionaries are rebuilt in slices of `chunk` entries
   * with `pause()` (default: a macrotask) in between, so the main thread stays responsive.
   * @param {object} c
   * @param {{ lang?: string, file?: string }} [meta]
   * @param {{ chunk?: number, pause?: () => Promise<any> }} [opts]
   * @returns {Promise<DsDictionary>}
   */
  static async fromCompact(c, meta = {}, opts = {}) {
    if (!c || c.v !== 1) throw new Error('Not a compact DiffSinger dictionary.');
    const d = new DsDictionary({}, { lang: meta.lang ?? c.lang ?? '', file: meta.file ?? c.file ?? '' });
    for (const [s, t] of c.symbols || []) d.symbols.set(s, t);
    for (const [f, t] of c.replacements || []) d.replacements.set(f, t);
    const n = Math.max(0, c.count | 0);
    const chunk = Number(opts.chunk) > 0 ? Number(opts.chunk) : 25000;
    const pause = typeof opts.pause === 'function' ? opts.pause : () => new Promise((r) => setTimeout(r, 0));
    const K = String(c.keys ?? '');
    const V = String(c.vals ?? '');
    let kp = 0;
    let vp = 0;
    for (let i = 0; i < n; i++) {
      let ke = K.indexOf(ENTRY_SEP, kp);
      if (ke < 0) ke = K.length;
      let ve = V.indexOf(ENTRY_SEP, vp);
      if (ve < 0) ve = V.length;
      const g = K.slice(kp, ke);
      if (!d.entries.has(g)) d.entries.set(g, V.slice(vp, ve));
      kp = ke + 1;
      vp = ve + 1;
      if ((i + 1) % chunk === 0 && i + 1 < n) await pause();
    }
    for (const [g, ph] of c.extra || []) if (!d.entries.has(g)) d.entries.set(g, ph);
    d._lower = new Map(c.lower || []);
    return d;
  }

  /** Type of a symbol ('' when typeless), or undefined when not defined. */
  type(sym) {
    return this.symbols.get(sym);
  }
}

/* ------------------------------------------------------------------ special lyrics */

const REST = new Set(['', 'R', 'r', 'sil', 'pau', 'SP', 'sp', 'rest']);
const BREATH = new Set(['br', 'breath', 'BR', 'Br', 'Breath', 'AP', 'ap', '息']);
const EXTEND = new Set(['-', '+', '+~', '+*', '~', '～', 'ー', '−', '–', '_']);

const clean = (lyric) => (typeof lyric === 'string' ? lyric : lyric == null ? '' : String(lyric)).normalize('NFC').trim();

/**
 * Classify a lyric: 'rest' | 'breath' | 'extend' | 'raw' | 'text'.
 * @param {string} lyric
 */
export function lyricKind(lyric) {
  const s = clean(lyric);
  if (REST.has(s)) return 'rest';
  if (EXTEND.has(s) || (s.length > 1 && s[0] === '+')) return 'extend';
  if (BREATH.has(s)) return 'breath';
  if (s.length > 1 && s[0] === '.' && /\S/.test(s.slice(1))) return 'raw';
  if (/\[[^\]]*\S[^\]]*\]\s*$/.test(s)) return 'raw';
  if (/^raw:/i.test(s)) return 'raw';
  return 'text';
}

/** Tokens of a raw-phoneme lyric ('.k a', '[k a]', 'word[k a]', 'raw:k a'), or null. */
export function rawTokens(lyric) {
  const s = clean(lyric);
  let m = /^raw:(.*)$/is.exec(s);
  if (m && m[1].trim()) return m[1].trim().split(/[\s,]+/).filter(Boolean);
  if (s.length > 1 && s[0] === '.' && /\S/.test(s.slice(1))) return s.slice(1).trim().split(/[\s,]+/).filter(Boolean);
  m = /^(.*?)\[([^\]]*)\]\s*$/s.exec(s);
  if (m && m[2].trim()) return m[2].trim().split(/[\s,]+/).filter(Boolean);
  return null;
}

/* ------------------------------------------------------------------ unified -> bank symbol tables */

// "unified:cand|cand" — a candidate is one bank symbol or several joined by '+'; an empty candidate drops it.
const EN_TABLE = `a:aa|ah aa:aa ae:ae ah:ah ao:ao o:ow|ao e:eh|ey eh:eh i:iy|ih ih:ih u:uw|uh uh:uh ux:uw|uh
ax:ax|ah er:er ue:iy|uw oe:er|uh ix:ih|iy ex:ah|er ay:ay|aa+iy aw:aw|aa+uw ey:ey|eh+iy ow:ow|ao+uw oy:oy|ao+iy
p:p b:b t:t d:d k:k g:g p_h:p t_h:t k_h:k q:q|cl| ch:ch jh:jh ts:ts|t+s ts_h:ts|t+s dz:dz|d+z cy:ch cy_h:ch
jy:jh tr:ch|t+r tr_h:ch f:f v:v th:th dh:dh s:s z:z sh:sh zh:zh|jh sy:sh zy:zh|jh sr:sh zr:r|zh hy:hh|h
x:hh|h|k F:f h:hh|h m:m n:n ng:ng ny:n+y N:n|ng l:l r:r w:w y:y dx:dx|d|t rr:r cl:cl|q| sil:SP br:AP`;
const JA_TABLE = `a:a aa:a ae:a|e ah:a ao:o o:o e:e eh:e i:i ih:i u:u uh:u ux:u ax:a er:a ue:u|i oe:e ix:u|i
ex:o|e ay:a+i aw:a+u ey:e+i ow:o+u oy:o+i p:p b:b t:t d:d k:k g:g p_h:p t_h:t k_h:k q:cl| ch:ch jh:j|z
ts:ts ts_h:ts dz:z|j cy:ch cy_h:ch jy:j tr:ch tr_h:ch f:f|h v:v|b th:s dh:z|d s:s z:z sh:sh zh:j sy:sh
zy:j sr:sh zr:r|j hy:hy|h x:h F:f|h h:h m:m n:n ng:N|n|g ny:ny|n N:N|n l:r r:r w:w y:y dx:r rr:r cl:cl|
sil:SP br:AP`;
// (pinyin-style banks: unaspirated unified p / t / k = pinyin b / d / g, aspirated p_h / t_h / k_h = p / t / k)
const ZH_TABLE = `a:a aa:a ae:a|ai ah:a|e ao:o|ao o:o|ou e:e|ei eh:e|ai i:i ih:i u:u uh:u ux:u ax:e er:er|e
ue:v|u oe:e ix:ir|i0|i ex:e ay:ai aw:ao ey:ei ow:ou oy:o+i p:b|p b:b t:d|t d:d k:g|k g:g p_h:p t_h:t k_h:k
q: ch:ch|q jh:zh|j ts:z ts_h:c dz:z cy:j cy_h:q jy:j tr:zh tr_h:ch f:f v:w|f th:s dh:z|d s:s z:z sh:sh|x
zh:r|sh sy:x zy:x|r sr:sh zr:r hy:x|h x:h F:f h:h m:m n:n ng:ng|n ny:n N:n l:l r:r|l w:w|u y:y|i dx:l|d
rr:l|r cl: sil:SP br:AP`;

function parseTable(str) {
  const m = new Map();
  for (const tok of str.trim().split(/\s+/)) {
    const i = tok.indexOf(':');
    if (i <= 0) continue;
    m.set(tok.slice(0, i), tok.slice(i + 1).split('|').map((c) => (c === '' ? [] : c.split('+'))));
  }
  return m;
}
const TABLES = { en: parseTable(EN_TABLE), ja: parseTable(JA_TABLE), zh: parseTable(ZH_TABLE) };

/* ------------------------------------------------------------------ OpenUtau G2P symbol schemes */

// The symbol sets of OpenUtau's DiffSinger G2Ps for languages whose banks follow them. A bank's dsdict-<lang>.yaml
// either lists `replacements` from these symbols to its own (Apollo-family dsdict-de.yaml: GermanG2p 'cc' -> de/ch,
// 'iy' -> de/ih; dsdict-fr.yaml: Millefeuille 'ou' -> fr/ou) or uses them directly with its language prefix
// (Nishiren: Marzipan de/xh, Millefeuille fr/ou). Unified symbols (src/synth/phonemes.js, the de.js / fr.js
// phonemizer output) map to scheme symbols first; a symbol the bank cannot sing falls back to the generic tables.
//   de  GermanG2p   (OpenUtau G2p/GermanG2p.cs phoneme list: aa ae ah ao aw ax ay cc ee eh ex iy ih ooh ohh uw uh ue yy …)
//   de  Marzipan    (GermanMarzipanG2p: a e eh i ih o oh u uh oe oeh ue ueh ex er au ei eu ch xh tsh dsh j r …)
//   fr  Millefeuille (FrenchMillefeuilleG2p: ah eh ae ee oe ih oh oo ou uh en in on (un) uy y w … r j ng q),
//       following the utau engine's UNIFIED_TO_GY (é eh, è ae, schwa / open eu ee, closed eu oe, u ou, y uh,
//       nasal vowel + ng -> en / in / on / un, ɥ uy)
const DE_G2P = `a:ah aa:aa ah:ah ae:eh e:ee eh:eh ey:ay|ee i:iy ih:ih iy:iy ix:ih o:ooh ow:ooh ao:ao u:uw uw:uw ux:uw
uh:uh ue:ue|yy oe:ohh|oe ax:ax er:ex ex:ex ay:ay aw:aw oy:oy p:p b:b t:t d:d k:k g:g p_h:p t_h:t k_h:k q:q| ch:ch
jh:jh ts:ts dz:d+z cy:ch jy:jh f:f v:v th:th dh:dh s:s z:z sh:sh zh:zh hy:cc x:x F:f h:hh hh:hh m:m n:n ng:ng
ny:n+y N:n l:l r:rr dx:rr rr:rr R:rr w:w|v y:y`;
const DE_MARZIPAN = `a:a aa:a ah:a ae:e e:eh eh:e ey:ei|eh i:ih ih:i iy:ih ix:i o:oh ow:oh ao:o u:uh uw:uh ux:uh uh:u
ue:ueh|ue oe:oeh|oe ax:ex er:er ex:er ay:ei aw:au oy:eu p:p b:b t:t d:d k:k g:g p_h:p t_h:t k_h:k q:q| ch:tsh
jh:dsh ts:ts dz:d+z cy:tsh jy:dsh f:f v:v th:t dh:d s:s z:z sh:sh zh:sh hy:ch x:xh F:f h:h hh:h m:m n:n ng:ng
ny:n+j N:n l:l r:r dx:r rr:r R:r w:v y:j`;
const FR_MILLEFEUILLE = `a:ah aa:ah ae:ah ah:ah e:eh ey:eh eh:ae i:ih ih:ih iy:ih ix:ih o:oh ow:oh ao:oo u:ou uw:ou uh:ou
ux:ou ue:uh oe:ee ax:ee er:oe p:p b:b t:t d:d k:k g:g p_h:p t_h:t k_h:k f:f v:v s:s z:z sh:sh zh:j sy:sh zy:j
m:m n:n ny:n+y N:n ng:ng l:l w:w y:y h:h hh:h hy:h dx:r rr:r r:r x:r R:r th:t dh:d F:f ch:t+sh jh:d+j ts:t+s
dz:d+z cy:t+sh jy:d+j q:q|`;

const isUnifiedVowel = (u) => {
  const t = PHONEMES[u]?.type;
  return t === 'vowel' || t === 'diphthong';
};

/** French nasal vowels: unified vowel + 'ng' (src/synth/phonemizers/fr.js) -> Millefeuille candidates. */
const FR_NASAL = {
  a: [['en']], aa: [['en']], ah: [['en']], ae: [['en']],
  e: [['in']], eh: [['in']], i: [['in']], ih: [['in']], ax: [['in']], ue: [['in']],
  oe: [['un'], ['in']],
  o: [['on']], ao: [['on']], ow: [['on']],
};

/** French context rules (as the utau engine's frenchSymbols): nasal vowels, ɥ, closed / open eu. */
function frenchItems(list, table) {
  const items = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const n1 = list[i + 1];
    if (FR_NASAL[p] && n1 === 'ng') {
      items.push({ u: [p, 'ng'], cands: FR_NASAL[p] });
      i++;
      continue;
    }
    if (p === 'ue' && n1 && isUnifiedVowel(n1)) {
      items.push({ u: [p], cands: [['uy'], ['w']] }); // ɥ (nuit, huit)
      continue;
    }
    if (p === 'oe') {
      const n2 = list[i + 2];
      const closed = n1 && !isUnifiedVowel(n1) && n1 !== 'ng' && (!n2 || !isUnifiedVowel(n2));
      items.push({ u: [p], cands: closed ? [['oe'], ['ee']] : [['ee'], ['oe']] }); // peur [œ] / deux [ø]
      continue;
    }
    items.push({ u: [p], cands: table.get(p) || null });
  }
  return items;
}

//   ru  RussianG2p  (OpenUtau G2p/RussianG2p.cs: a aa ay ee i ii ja je jo ju oo u uj uu y yy and the hard / soft
//       consonant pairs b bb, d dd, … n nn, r rr, s ss, sch, …): BRAPA's dsdict-ru.yaml maps a -> ru/A, aa -> ru/a,
//       i -> ru/E, ii -> ru/i, y (ы) -> ru/Y, j -> ru/j, rr -> ru/rj, nn -> ru/nj, sch -> ru/shj …
//       The unified ru.js output marks softness as C + y + V (мясо = m y a s a), soft н / х as ny / hy, and
//       implicitly before e / i (and never before eh / ix: цена = ts eh n a, мы = m ix); russianItems turns these
//       into the soft symbols.
//   pt  PortugueseG2p (X-SAMPA: a e E i o O u, nasal a~ e~ i~ o~ u~ w~ j~, dZ tS J L S Z R X r j w): BRAPA
//       a~ -> pt/an, J -> pt/nh, L -> pt/lh, dZ -> pt/dj …; Canary a~ -> ahn, J -> ny, L -> ly. The unified pt.js
//       output marks nasality as vowel + ng (canção = k a ng s aw ng, mãe = m ay ng, bem = b ey ng).
//   it  ItalianG2p (a e EE i o OO u, tSS dZZ LL JJ SS ts dz r rr j w …): BRAPA tSS -> it/ch, dZZ -> it/j, LL ->
//       it/gl, JJ -> it/gn; Canary LL -> gl, l -> lg. it.js writes gli as (l) l y (figlio = f i l l y o).
//   es  SpanishG2p (a e i o u, B D G allophones, gn [ɲ], ll / Y [ʝ], ch x r rr y w …): BRAPA gn -> es/nJ,
//       ll / Y -> es/jh; Canary gn -> ny.
const RU_G2P = `a:a ah:a ax:a aa:aa o:oo ao:oo u:u uw:u i:i ih:i iy:ii e:ee eh:ee ix:y
p:p b:b t:t d:d k:k g:g f:f v:v s:s z:z m:m n:n l:l sh:sh zh:zh ts:c ch:ch sy:sch zy:zh x:h hy:hh ny:nn
rr:r r:r dx:r y:j w:v`;
const PT_G2P = `a:a ah:a ax:a ae:a|E e:e eh:E i:i ih:i iy:i o:o ao:O oh:O u:u uh:u uw:u jh:dZ ch:tS ny:J sh:S zh:Z
h:X x:X rr:R dx:r r:r y:j w:w p:p b:b t:t d:d k:k g:g f:f v:v s:s z:z m:m n:n l:l ng:ng|n`;
const IT_G2P = `a:a ah:a ax:a e:e eh:EE i:i ih:i iy:i o:o ao:OO oh:OO u:u uh:u uw:u jh:dZZ ch:tSS sh:SS ny:JJ|gn ts:ts
dz:dz dx:r r:r rr:rr|r y:j w:w ng:ng|n p:p b:b t:t d:d k:k g:g f:f v:v s:s z:z m:m n:n l:l`;
const ES_G2P = `a:a ah:a ax:a e:e eh:e i:i ih:i o:o ao:o u:u uh:u ny:gn|ny y:y jh:Y ch:ch x:x h:x rr:rr dx:r r:r
dh:D|d th:th|s w:w ng:ng|N|n p:p b:b t:t d:d k:k g:g f:f v:b s:s z:z m:m n:n l:l`;

/** Russian consonants with a soft (palatalised) RussianG2p counterpart. */
const RU_SOFT = {
  p: 'pp', b: 'bb', t: 'tt', d: 'dd', k: 'kk', g: 'gg', f: 'ff', v: 'vv', s: 'ss', z: 'zz', m: 'mm', n: 'nn', l: 'll',
  rr: 'rr', r: 'rr', dx: 'rr', x: 'hh',
};

/**
 * Russian context rules (RussianG2p symbols): C + y + vowel -> soft C + vowel (the y only marks softness), C before
 * e / i -> soft C, ny / hy -> nn / hh, any other y -> j; zh sh ts (always hard) and ch sy (always soft) as they are.
 * A bank without the soft symbol gets the hard consonant (+ j for a written glide).
 */
function russianItems(list, table) {
  const items = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const n1 = list[i + 1];
    const n2 = list[i + 2];
    const hard = table.get(p) || [[p]];
    if (RU_SOFT[p]) {
      if (n1 === 'y' && n2 && isUnifiedVowel(n2)) {
        items.push({ u: [p, 'y'], cands: [[RU_SOFT[p]], ...hard.map((c) => [...c, 'j'])] });
        i++;
        continue;
      }
      if (n1 === 'e' || n1 === 'i') {
        items.push({ u: [p], cands: [[RU_SOFT[p]], ...hard] });
        continue;
      }
    }
    if (p === 'ny') items.push({ u: [p], cands: [['nn'], ['n']] });
    else if (p === 'hy') items.push({ u: [p], cands: [['hh'], ['h']] });
    else if (p === 'y') items.push({ u: [p], cands: [['j']] });
    else items.push({ u: [p], cands: table.get(p) || null });
  }
  return items;
}

/** Portuguese nasal vowels: unified vowel + 'ng' (not before a vowel) -> PortugueseG2p nasal vowel. */
const PT_NASAL = { a: 'a~', ah: 'a~', ae: 'a~', ax: 'a~', e: 'e~', eh: 'e~', i: 'i~', ih: 'i~', o: 'o~', ao: 'o~', oh: 'o~', u: 'u~', uh: 'u~' };
/** Nasal diphthongs (unified diphthong + ng): ão, ãe, -em, õe. */
const PT_NASAL_DIPH = { aw: ['a~', 'w~'], ay: ['a~', 'j~'], ey: ['e~', 'j~'], oy: ['o~', 'j~'], ow: ['o~', 'w~'] };
/** Oral falling diphthongs. */
const PT_DIPH = { ay: ['a', 'j'], aw: ['a', 'w'], ey: ['e', 'j'], ow: ['o', 'w'], oy: ['O', 'j'] };

/**
 * Portuguese context rules (PortugueseG2p symbols): V ng -> V~ (a~ e~ i~ o~ u~), nasal diphthongs (aw ng -> a~ w~,
 * ay / ey / oy ng -> V~ j~, V y ng / V w ng too), oral diphthongs (ay -> a j …), l y V -> L, n y V / ny -> J.
 * Each nasal item falls back to the oral vowel + ng when the bank cannot sing the nasal symbol.
 */
function portugueseItems(list, table) {
  const items = [];
  const isV = (u) => !!u && isUnifiedVowel(u);
  const oral = (u) => table.get(u) || [[u]];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const n1 = list[i + 1];
    const n2 = list[i + 2];
    const n3 = list[i + 3];
    if (PT_NASAL_DIPH[p] && n1 === 'ng' && !isV(n2)) {
      const [v, g] = PT_NASAL_DIPH[p];
      items.push({ u: [p, 'ng'], cands: [[v, g], [v, g === 'w~' ? 'w' : 'j'], [...(PT_DIPH[p] || oral(p)[0]), 'ng']] });
      i++;
      continue;
    }
    if (PT_NASAL[p] && (n1 === 'y' || n1 === 'w') && n2 === 'ng' && !isV(n3)) {
      // õe = o y ng, ão spelled out (a w ng)
      const g = n1 === 'y' ? 'j~' : 'w~';
      items.push({ u: [p, n1, 'ng'], cands: [[PT_NASAL[p], g], [PT_NASAL[p], n1 === 'y' ? 'j' : 'w'], [...oral(p)[0], n1 === 'y' ? 'j' : 'w', 'ng']] });
      i += 2;
      continue;
    }
    if (PT_NASAL[p] && n1 === 'ng' && !isV(n2)) {
      items.push({ u: [p, 'ng'], cands: [[PT_NASAL[p]], [...oral(p)[0], 'ng']] });
      i++;
      continue;
    }
    if (PT_DIPH[p]) {
      items.push({ u: [p], cands: [PT_DIPH[p]] });
      continue;
    }
    if (p === 'l' && n1 === 'y' && isV(n2)) {
      items.push({ u: ['l', 'y'], cands: [['L'], ['lh'], ['l', 'j']] });
      i++;
      continue;
    }
    if ((p === 'n' && n1 === 'y' && isV(n2)) || p === 'ny') {
      items.push({ u: p === 'ny' ? ['ny'] : ['n', 'y'], cands: [['J'], ['nh'], ['n', 'j']] });
      if (p !== 'ny') i++;
      continue;
    }
    items.push({ u: [p], cands: table.get(p) || null });
  }
  return items;
}

/** Italian context rules (ItalianG2p symbols): the palatal lateral (l) l y -> one LL (figlio = f i LL o). */
function italianItems(list, table) {
  const items = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p === 'l' && list[i + 1] === 'l' && list[i + 2] === 'y') {
      items.push({ u: ['l', 'l', 'y'], cands: [['LL'], ['gl'], ['l', 'j']] });
      i += 2;
      continue;
    }
    if (p === 'l' && list[i + 1] === 'y') {
      items.push({ u: ['l', 'y'], cands: [['LL'], ['gl'], ['l', 'j']] });
      i++;
      continue;
    }
    items.push({ u: [p], cands: table.get(p) || null });
  }
  return items;
}

/**
 * Schemes per language: { id, table, keys (replacement keys only this scheme uses), items? (context rules),
 * extra? (symbols the context rules emit beyond the table) }.
 * The first scheme whose keys appear in the bank's own replacements (at least two) wins; else the one the bank's
 * symbols cover best (at least 60 % of the scheme's symbols).
 */
const G2P_SCHEMES = {
  de: [
    { id: 'de-g2p', table: parseTable(DE_G2P), keys: ['cc', 'iy', 'ooh', 'ohh', 'uw', 'yy'] },
    { id: 'de-marzipan', table: parseTable(DE_MARZIPAN), keys: ['xh', 'tsh', 'dsh', 'oeh', 'ueh'] },
  ],
  fr: [
    {
      id: 'fr-millefeuille', table: parseTable(FR_MILLEFEUILLE), keys: ['ou', 'oo', 'ee', 'uy', 'on'], items: frenchItems,
      extra: Object.values(FR_NASAL).flat(2),
    },
  ],
  ru: [
    {
      id: 'ru-g2p', table: parseTable(RU_G2P), keys: ['aa', 'ee', 'ii', 'yy', 'nn', 'll', 'sch', 'ja', 'ju'], items: russianItems,
      extra: Object.values(RU_SOFT),
    },
  ],
  pt: [
    {
      id: 'pt-g2p', table: parseTable(PT_G2P), keys: ['a~', 'e~', 'i~', 'o~', 'u~', 'dZ', 'tS', 'J', 'L', 'w~'], items: portugueseItems,
      extra: [...Object.values(PT_NASAL), 'w~', 'j~', 'L', 'J'],
    },
  ],
  it: [
    { id: 'it-g2p', table: parseTable(IT_G2P), keys: ['tSS', 'dZZ', 'LL', 'JJ', 'SS', 'EE', 'OO'], items: italianItems, extra: ['LL'] },
  ],
  es: [
    { id: 'es-g2p', table: parseTable(ES_G2P), keys: ['gn', 'll', 'B', 'D', 'G', 'Y'] },
  ],
};
for (const list of Object.values(G2P_SCHEMES)) {
  for (const s of list) {
    const syms = new Set();
    for (const cands of s.table.values()) for (const c of cands) for (const x of c) syms.add(x);
    for (const x of s.extra || []) syms.add(x);
    s.symbols = [...syms];
  }
}

/** OpenUtau G2P scheme ids for a language (diagnostics / tests). */
export function g2pSchemes(lang) {
  return (G2P_SCHEMES[lang] || []).map((s) => s.id);
}

/** Candidate bank-symbol sequences for a unified symbol in a language (best first). */
export function unifiedCandidates(u, lang) {
  const fam = lang === 'yue' ? 'zh' : lang;
  const own = TABLES[fam];
  const out = [];
  if (own) {
    for (const c of own.get(u) || []) out.push(c);
    out.push([u]);
  } else {
    out.push([u]);
    for (const c of TABLES.ja.get(u) || []) out.push(c);
    for (const c of TABLES.en.get(u) || []) out.push(c);
  }
  return out;
}

// ARPAbet (CMUdict, with or without stress digits) -> unified, for dictionary phonemes the bank lacks
const ARPA_TO_UNIFIED = { iy: 'i', uw: 'u', hh: 'h', ax: 'ax', axr: 'er', ix: 'ih', ux: 'u', nx: 'n', hv: 'h', wh: 'w' };

const VOWELISH = new Set(`a i u e o aa ae ah ao aw ax ay eh er ey ih iy ow oy uh uw ux ue oe ix ex ai ei ou an en ang
eng ong ia ian iang iao ie in ing iong iu ua uai uan uang ui un uo v van ve vn ir i0 e0 o0 A E I O U ee oo uu ii
ar or ur ere`.split(/\s+/));

/** Best-guess type of a symbol without a dictionary type ('vowel' or a consonant class). */
export function guessType(sym) {
  const s = String(sym ?? '');
  const base = s.includes('/') ? s.slice(s.indexOf('/') + 1) : s;
  if (base === 'SP' || base === 'AP') return 'vowel';
  if (VOWELISH.has(base)) return 'vowel';
  const u = PHONEMES[base];
  if (u) {
    if (u.type === 'vowel' || u.type === 'diphthong') return 'vowel';
    if (u.type === 'plosive' || u.type === 'special') return 'stop';
    if (u.type === 'approximant') return base === 'l' || base === 'r' ? 'liquid' : 'semivowel';
    if (u.type === 'tap' || u.type === 'trill') return 'liquid';
    return u.type;
  }
  if (/^[aeiouAEIOU@]/.test(base) && base.length <= 4 && !/^(ng|n|m)$/.test(base)) return 'vowel';
  return 'consonant';
}

const KNOWN_LANGS = new Set('en ja zh yue ko es it fr de pt ru pl th id tl vi tr la'.split(' '));
const NON_LATIN = new Set(['zh', 'yue', 'ja', 'ko', 'th', 'ru']);
const SMALL_KANA = new Set('ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ'.split(''));
const KANA_RE = /[\u3040-\u30ff]/;
const HAN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const PUNCT_RE = /[.,!?;:"“”«»()[\]、。，．！？「」『』（）・…]/g;

function moraSplit(kana) {
  const out = [];
  for (const ch of kana) {
    if ((SMALL_KANA.has(ch) || ch === 'ー') && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

/* ------------------------------------------------------------------ BankG2p */

/**
 * G2P for one DiffSinger voicebank.
 * Result of convert(): { kind: 'phonemes'|'rest'|'breath'|'extend', lang, source, phonemes: Ph[], unknown? }
 * Ph = { sym, lang, type, vowel, glide } where sym is a key of the phoneme table.
 */
export class BankG2p {
  /**
   * @param {object} o
   * @param {Map<string, number>} [o.table] phoneme table used to validate symbols (empty: accept all)
   * @param {string[]} [o.languages] app language ids the bank sings natively
   * @param {string} [o.defaultLanguage]
   * @param {Record<string,string>} [o.langKeys] app language -> phoneme prefix ('yue' -> 'zh-yue')
   * @param {{ toHiragana?: Function, toRomaji?: Function }} [o.ja] kana helpers (src/synth/phonemizers/ja.js)
   * @param {{ pinyinOf?: Function, phraseReading?: Function }} [o.zh] hanzi helpers (zh-dict.js)
   */
  constructor(o = {}) {
    this.table = o.table instanceof Map ? o.table : new Map();
    this.prefixes = new Set();
    for (const k of this.table.keys()) {
      const i = k.indexOf('/');
      if (i > 0) this.prefixes.add(k.slice(0, i));
    }
    this.multiLang = o.multiLang ?? this.prefixes.size > 0;
    // phoneme-table prefixes win over the descriptor's hints (dictionary file names)
    this.langKeys = { ...(o.langKeys || {}) };
    for (const p of this.prefixes) this.langKeys[normalizeLang(p)] = p;
    this.languages = [...new Set((o.languages || []).map(normalizeLang).filter(Boolean))];
    this.defaultLanguage = normalizeLang(o.defaultLanguage) || this.languages[0] || '';
    /** @type {Map<string, DsDictionary[]>} app language ('*' = default chain) -> dictionaries */
    this.dicts = new Map();
    this.types = new Map([['SP', 'vowel'], ['AP', 'vowel']]);
    this.ja = o.ja || null;
    this.zh = o.zh || null;
    /** Cantonese helpers (src/synth/phonemizers/yue.js: toJyutping, jyutpingOf) */
    this.yue = o.yue || null;
    this.memo = new Map();
    this._lowerTable = null;
    this._schemes = new Map();
  }

  /** Phoneme-table prefix for an app language. */
  keyOf(lang) {
    return this.langKeys[lang] || lang || '';
  }

  /** The language a lyric in `lang` is sung with (native, else the bank default). */
  bankLanguage(lang) {
    const l = normalizeLang(lang);
    if (l && (this.dicts.has(l) || (this.multiLang ? this.prefixes.has(this.keyOf(l)) : this.languages.includes(l)))) return l;
    return this.defaultLanguage || l || '';
  }

  /** Set the dictionary chain for a language ('*' for the bank-wide default chain). */
  setDictionaries(lang, list) {
    const arr = (list || []).filter(Boolean);
    this.dicts.set(lang, arr);
    for (const d of arr) this._addTypes(d, lang === '*' ? d.lang : lang);
    this.memo.clear();
    this._schemes.clear();
  }

  setHelpers({ ja, zh, yue } = {}) {
    if (ja) this.ja = ja;
    if (zh) this.zh = zh;
    if (yue) this.yue = yue;
    this.memo.clear();
  }

  _addTypes(dict, lang) {
    const key = lang ? this.keyOf(lang) : '';
    for (const [s, t] of dict.symbols) {
      if (!this.types.has(s)) this.types.set(s, t);
      if (this.multiLang && key && !s.includes('/')) {
        const p = `${key}/${s}`;
        if (!this.types.has(p)) this.types.set(p, t);
      }
    }
  }

  _chain(lang) {
    const own = this.dicts.get(lang) || [];
    const def = this.dicts.get('*') || [];
    return own.length ? (def.length ? [...own, ...def.filter((d) => !own.includes(d))] : own) : def;
  }

  /** Bank symbol for a phoneme in a language (as is, or lang-prefixed), or null when the bank lacks it. */
  resolve(sym, lang) {
    if (sym == null) return null;
    const s = String(sym);
    if (!s) return null;
    const T = this.table;
    if (!T.size) return s;
    if (T.has(s)) return s;
    const key = lang ? this.keyOf(lang) : '';
    if (key && !s.includes('/')) {
      const p = `${key}/${s}`;
      if (T.has(p)) return p;
    }
    const i = s.indexOf('/');
    if (i > 0) {
      const base = s.slice(i + 1);
      if (T.has(base)) return base;
      if (key) {
        const p = `${key}/${base}`;
        if (T.has(p)) return p;
      }
    }
    return null;
  }

  /** resolve() plus case-insensitive and stress-digit tolerant matching (raw input). */
  resolveLoose(sym, lang) {
    const r = this.resolve(sym, lang);
    if (r) return r;
    const s = String(sym ?? '');
    const lower = s.toLowerCase();
    const noStress = /^[A-Za-z]+[0-2]$/.test(s) ? lower.slice(0, -1) : null;
    for (const c of [lower, noStress]) {
      if (!c) continue;
      const x = this.resolve(c, lang);
      if (x) return x;
    }
    if (!this.table.size) return null;
    if (!this._lowerTable) {
      this._lowerTable = new Map();
      for (const k of this.table.keys()) {
        const l = k.toLowerCase();
        if (!this._lowerTable.has(l)) this._lowerTable.set(l, k);
      }
    }
    const key = lang ? this.keyOf(lang) : '';
    return (key && this._lowerTable.get(`${key}/${lower}`)) || this._lowerTable.get(lower) || null;
  }

  /** Dictionary type of a symbol, or a guess. */
  typeOf(sym) {
    const s = String(sym ?? '');
    let t = this.types.get(s);
    if (t === undefined && s.includes('/')) t = this.types.get(s.slice(s.indexOf('/') + 1));
    if (t === undefined || t === '') t = guessType(s);
    return t;
  }

  isVowel(sym) {
    return this.typeOf(sym) === 'vowel';
  }

  isGlide(sym) {
    const t = this.typeOf(sym);
    return t === 'semivowel' || t === 'liquid';
  }

  /** Language of a bank symbol ('' for SP/AP and unprefixed symbols of single-language banks). */
  symLang(sym, fallback = '') {
    const s = String(sym ?? '');
    if (s === 'SP' || s === 'AP') return '';
    const i = s.indexOf('/');
    if (i > 0) return normalizeLang(s.slice(0, i));
    return fallback;
  }

  _ph(sym, lang) {
    const type = this.typeOf(sym);
    return { sym, lang: this.symLang(sym, lang), type, vowel: type === 'vowel', glide: type === 'semivowel' || type === 'liquid' };
  }

  _special(name) {
    const sym = this.resolve(name, '') || name;
    return { sym, lang: '', type: 'vowel', vowel: true, glide: false, special: name };
  }

  /** The bank's neutral vowel for a language (used when nothing else can be sung). */
  defaultVowel(lang) {
    for (const v of ['a', 'aa', 'ah', 'ax', 'e', 'i', 'o', 'u']) {
      const r = this.resolve(v, lang);
      if (r) return this._ph(r, lang);
    }
    for (const [k] of this.table) if (k !== 'SP' && k !== 'AP' && this.isVowel(k)) return this._ph(k, lang);
    return this._special('SP');
  }

  _replacement(sym, lang) {
    for (const d of this._chain(lang)) {
      const r = d.replacements.get(sym);
      if (r && r.length) return r;
    }
    return null;
  }

  /**
   * Map unified phonemizer symbols (src/synth/phonemes.js) to bank symbols for a language.
   * @param {string[]} unified
   * @param {string} lang
   * @returns {object[]} Ph list
   */
  mapUnified(unified, lang) {
    const out = [];
    const list = Array.isArray(unified) ? unified : [];
    const scheme = this._scheme(lang);
    if (scheme) {
      const items = scheme.items ? scheme.items(list, scheme.table) : list.map((u) => ({ u: [u], cands: scheme.table.get(u) || null }));
      for (const it of items) {
        if (it.u.length === 1 && (it.u[0] === 'sil' || it.u[0] === 'br')) {
          out.push(this._special(it.u[0] === 'sil' ? 'SP' : 'AP'));
          continue;
        }
        let done = false;
        for (const cand of it.cands || []) {
          if (!cand.length) {
            done = true; // the scheme drops it (e.g. a glottal stop the bank lacks)
            break;
          }
          const syms = [];
          for (const part of cand) {
            const r = this._g2pSym(part, lang);
            if (!r) {
              syms.length = 0;
              break;
            }
            syms.push(...r);
          }
          if (syms.length) {
            for (const s of syms) out.push(this._ph(s, lang));
            done = true;
            break;
          }
        }
        if (!done) for (const u of it.u) this._mapGeneric(u, lang, out);
      }
      return out;
    }
    for (const u of list) this._mapGeneric(u, lang, out);
    return lang === 'ja' ? this._mergePalatal(out, lang) : out;
  }

  /** One unified symbol through the generic tables (TABLES / unifiedCandidates); pushes onto out. */
  _mapGeneric(u, lang, out) {
    if (u === 'sil') {
      out.push(this._special('SP'));
      return;
    }
    if (u === 'br') {
      out.push(this._special('AP'));
      return;
    }
    // the bank's replacements are keyed in its base-G2P notation: they apply to English (ARPAbet = the unified
    // set), and to the raw unified symbol of a language without its own table or G2P scheme; never to the
    // romaji / ARPAbet candidates of the fallback tables (RussianG2p 'y' is ы, not the glide; 'a' is unstressed …)
    const repOk = lang === 'en' || (!TABLES[lang] && !G2P_SCHEMES[lang]);
    for (const cand of unifiedCandidates(u, lang)) {
      if (!cand.length) return;
      const syms = [];
      let failed = false;
      for (const part of cand) {
        if (repOk && (lang === 'en' || part === u)) {
          const rep = this._replacement(part, lang);
          if (rep && rep.every((r) => this.resolve(r, lang))) {
            syms.push(...rep.map((r) => this.resolve(r, lang)));
            continue;
          }
        }
        const ok = this.resolve(part, lang);
        if (!ok) {
          failed = true;
          break;
        }
        syms.push(ok);
      }
      if (!failed && syms.length) {
        for (const s of syms) out.push(this._ph(s, lang));
        return;
      }
    }
    if (isUnifiedVowel(u)) out.push(this.defaultVowel(lang));
  }

  /** Replacements of the language's own dictionaries only (a bank-wide dsdict.yaml may target another language). */
  _ownReplacement(sym, lang) {
    let own = this.dicts.get(lang) || [];
    if (!own.length) own = (this.dicts.get('*') || []).filter((d) => normalizeLang(d.lang) === lang);
    for (const d of own) {
      const r = d.replacements.get(sym);
      if (r && r.length) return r;
    }
    return null;
  }

  /** Bank symbols for one OpenUtau G2P symbol: the language's replacement, else the symbol itself (prefixed). */
  _g2pSym(sym, lang) {
    const rep = this._ownReplacement(sym, lang);
    if (rep) {
      const r = rep.map((x) => (x === 'SP' || x === 'AP' ? x : this.resolve(x, lang)));
      if (r.every(Boolean)) return r;
    }
    const r = this.resolve(sym, lang);
    return r ? [r] : null;
  }

  /** The OpenUtau G2P scheme a bank follows for a language (see G2P_SCHEMES), or null. Cached. */
  _scheme(lang) {
    if (this._schemes.has(lang)) return this._schemes.get(lang);
    const list = G2P_SCHEMES[lang] || null;
    let pick = null;
    if (list && this.table.size) {
      const keys = new Set();
      let own = this.dicts.get(lang) || [];
      if (!own.length) own = (this.dicts.get('*') || []).filter((d) => normalizeLang(d.lang) === lang);
      for (const d of own) for (const k of d.replacements.keys()) keys.add(k);
      pick = list.find((s) => s.keys.filter((k) => keys.has(k)).length >= 2) || null;
      if (!pick) {
        let best = 0;
        for (const s of list) {
          let hit = 0;
          for (const x of s.symbols) if (this._g2pSym(x, lang)) hit++;
          const score = s.symbols.length ? hit / s.symbols.length : 0;
          if (score > best) {
            best = score;
            pick = s;
          }
        }
        if (best < 0.6) pick = null;
      }
    }
    this._schemes.set(lang, pick);
    return pick;
  }

  /**
   * Id of the OpenUtau G2P scheme used for a language ('de-g2p', 'de-marzipan', 'fr-millefeuille', 'ru-g2p',
   * 'pt-g2p', 'it-g2p', 'es-g2p') or null.
   */
  schemeOf(lang) {
    return this._scheme(normalizeLang(lang))?.id || null;
  }

  /** Japanese: C + y -> palatalised consonant when the bank has it (k y a -> ky a). */
  _mergePalatal(list, lang) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const cur = list[i];
      const nxt = list[i + 1];
      const base = (s) => (s.includes('/') ? s.slice(s.indexOf('/') + 1) : s);
      if (nxt && !cur.vowel && base(nxt.sym) === 'y' && list[i + 2]?.vowel) {
        const b = base(cur.sym);
        if (b === 'ch' || b === 'sh' || b === 'j' || b === 'ts') {
          out.push(cur);
          i++;
          continue;
        }
        const merged = this.resolve(`${b}y`, lang);
        if (merged) {
          out.push(this._ph(merged, lang));
          i++;
          continue;
        }
      }
      out.push(cur);
    }
    return out;
  }

  /** Map one dictionary/raw token the bank lacks (unified symbol, ARPAbet with stress, …). */
  _mapToken(tok, lang) {
    const s = String(tok);
    if (PHONEMES[s]) return this.mapUnified([s], lang);
    const low = s.toLowerCase().replace(/[0-2]$/, '');
    const u = ARPA_TO_UNIFIED[low] || (PHONEMES[low] ? low : null);
    if (u) return this.mapUnified([u], lang);
    return null;
  }

  _fromTokens(tokens, lang, source) {
    const phonemes = [];
    const unknown = [];
    for (const t of tokens) {
      const tok = String(t);
      if (tok === 'SP' || tok === 'sil' || tok === 'pau' || tok === 'sp') {
        phonemes.push(this._special('SP'));
        continue;
      }
      if (tok === 'AP' || tok === 'br' || tok === 'ap') {
        phonemes.push(this._special('AP'));
        continue;
      }
      const r = this.resolveLoose(tok, lang);
      if (r) {
        phonemes.push(this._ph(r, lang));
        continue;
      }
      const m = this._mapToken(tok, lang);
      if (m && m.length) phonemes.push(...m);
      else unknown.push(tok);
    }
    if (!phonemes.length) phonemes.push(this.defaultVowel(lang));
    const res = { kind: 'phonemes', lang, source, phonemes };
    if (unknown.length) res.unknown = unknown;
    return res;
  }

  /** Resolve a dictionary phoneme list; null when nothing resolves. */
  _resolveList(list, lang) {
    const out = [];
    let missing = 0;
    for (const p of list) {
      if (p === 'SP' || p === 'AP') {
        out.push(this._special(p));
        continue;
      }
      const r = this.resolve(p, lang);
      if (r) {
        out.push(this._ph(r, lang));
        continue;
      }
      const m = this._mapToken(p, lang);
      if (m && m.length) out.push(...m);
      else missing++;
    }
    if (!out.length || missing === list.length) return null;
    return out;
  }

  _lookupVariants(g, lang, ctx) {
    const v = [g];
    const low = g.toLowerCase();
    if (low !== g) v.push(low);
    const np = g.replace(PUNCT_RE, '');
    if (np && np !== g) v.push(np, np.toLowerCase());
    if (lang === 'ja' && this.ja) {
      try {
        if (KANA_RE.test(g)) {
          const hira = this.ja.toHiragana?.(g);
          if (hira && hira !== g) v.push(hira);
          const rom = this.ja.toRomaji?.(g);
          if (rom && rom !== g) v.push(rom);
        } else if (/^[a-z]+$/i.test(g)) {
          const hira = this.ja.toHiragana?.(low);
          if (hira && hira !== low && KANA_RE.test(hira)) v.push(hira);
        }
      } catch {
        /* helpers optional */
      }
    }
    if (lang === 'yue') {
      // toneless Jyutping (the graphemes of dsdict-zh-yue.yaml): typed Jyutping without its tone digit (1-6, and
      // the entering tones 7-9), hanzi through the Cantonese reading table; never Mandarin pinyin
      const noTone = g.toLowerCase().replace(/[1-9]$/, '');
      if (noTone && !v.includes(noTone)) v.push(noTone);
      if (HAN_RE.test(g) && [...g].length === 1) {
        const jp = this._jyutping(g, ctx);
        if (jp && jp.length === 1 && !v.includes(jp[0])) v.push(jp[0]);
      }
    } else if (lang === 'zh') {
      const plain = g.normalize('NFD').replace(/[\u0300-\u0307\u0309-\u036f]/g, '').normalize('NFC').toLowerCase();
      const noTone = plain.replace(/[1-5]$/, '');
      for (const x of [noTone, noTone.replace(/ü/g, 'v').replace(/u:/g, 'v'), noTone.replace(/v/g, 'ü')]) if (x && !v.includes(x)) v.push(x);
      if (this.zh && HAN_RE.test(g) && [...g].length === 1) {
        const py = this._pinyin(g, ctx);
        if (py) for (const x of [py, py.replace(/v/g, 'ü')]) if (!v.includes(x)) v.push(x);
      }
    }
    return v;
  }

  /**
   * Toneless Jyutping syllables of a hanzi lyric (src/synth/phonemizers/yue.js toJyutping, which resolves
   * polyphonic characters from the lyric and the neighbouring notes), one per character, or null.
   */
  _jyutping(text, ctx) {
    const yue = this.yue;
    if (!yue || typeof yue.toJyutping !== 'function') return null;
    try {
      const prev = ctx?.prev ? [...clean(ctx.prev)].filter((c) => HAN_RE.test(c)).join('') : '';
      const next = ctx?.next ? [...clean(ctx.next)].filter((c) => HAN_RE.test(c)).join('') : '';
      const s = yue.toJyutping(text, { tones: false, prev: prev || null, next: next || null });
      if (!s) return null;
      const syl = String(s).trim().split(/\s+/).filter(Boolean).map((x) => x.toLowerCase().replace(/[1-9]$/, ''));
      const chars = [...text].filter((c) => HAN_RE.test(c));
      return syl.length === chars.length ? syl : null;
    } catch {
      return null;
    }
  }

  _pinyin(ch, ctx) {
    const zh = this.zh;
    if (!zh) return null;
    try {
      const prev = ctx?.prev ? [...clean(ctx.prev)].filter((c) => HAN_RE.test(c)) : [];
      const next = ctx?.next ? [...clean(ctx.next)].filter((c) => HAN_RE.test(c)) : [];
      const chars = [...prev, ch, ...next];
      const r = typeof zh.phraseReading === 'function' ? zh.phraseReading(chars, prev.length) : undefined;
      return r || zh.pinyinOf?.(ch) || zh.pinyinOf?.(zh.toSimplified?.(ch)) || null;
    } catch {
      return null;
    }
  }

  _query(g, lang, ctx) {
    const chain = this._chain(lang);
    if (!chain.length) return null;
    const own = this.dicts.get(lang) || [];
    const key = this.keyOf(lang);
    const foreign = (hit) => this.multiLang && key && this.prefixes.has(key)
      && hit.some((p) => {
        const i = p.indexOf('/');
        return i > 0 && p.slice(0, i) !== key && this.prefixes.has(p.slice(0, i));
      });
    for (const variant of this._lookupVariants(g, lang, ctx)) {
      for (const d of chain) {
        const hit = d.query(variant) || (lang === 'en' || !lang ? d.queryCI(variant) : null);
        // the shared dsdict.yaml of a multi-language bank may answer with another language's phonemes
        if (hit && (own.includes(d) || !foreign(hit))) return hit;
      }
    }
    return null;
  }

  /**
   * Latin-script languages without a phonemizer module (es, it, pt, …): spell the word over the bank's own
   * symbols for that language, longest match first ("amor" -> a m o r). Null when it does not fit.
   */
  _spellOut(lyric, lang) {
    const s = clean(lyric).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’-]/g, '');
    if (!/^[a-z]+$/.test(s)) return null;
    const key = this.keyOf(lang);
    const ownSym = (r) => r && r !== 'SP' && r !== 'AP' && (!this.multiLang || r.startsWith(`${key}/`));
    const out = [];
    let covered = 0;
    for (let i = 0; i < s.length;) {
      let hit = null;
      for (let L = Math.min(4, s.length - i); L >= 1; L--) {
        const r = this.resolve(s.slice(i, i + L), lang);
        if (ownSym(r)) {
          hit = [r, L];
          break;
        }
      }
      if (!hit) {
        if (/[aeiou]/.test(s[i])) return null;
        i++;
        continue;
      }
      out.push(this._ph(hit[0], lang));
      covered += hit[1];
      i += hit[1];
    }
    if (!out.some((p) => p.vowel) || covered < s.length * 0.6) return null;
    return out;
  }

  /** Dictionary result for a lyric (whole, else split into kana morae / hanzi / words), or null. */
  _dict(lyric, lang, ctx) {
    const whole = this._query(lyric, lang, ctx);
    if (whole) return this._resolveList(whole, lang);
    if (lang === 'ja' && /^[っッ]$/.test(lyric)) {
      const cl = this.resolve('cl', lang);
      return cl ? [this._ph(cl, lang)] : null;
    }
    let units = null;
    if (lang === 'yue' && HAN_RE.test(lyric) && [...lyric].length > 1) {
      // several hanzi: their Jyutping (read in context) looked up syllable by syllable
      const syl = this._jyutping(lyric, ctx);
      if (syl) {
        const out = [];
        for (const s of syl) {
          let hit = null;
          for (const d of this._chain(lang)) {
            hit = d.query(s);
            if (hit) break;
          }
          const r = hit ? this._resolveList(hit, lang) : null;
          if (!r) return null;
          out.push(...r);
        }
        return out.length ? out : null;
      }
    }
    if (lang === 'ja') {
      let kana = lyric;
      if (!KANA_RE.test(kana) && this.ja?.toHiragana && /^[a-z]+$/i.test(kana)) {
        try {
          kana = this.ja.toHiragana(kana.toLowerCase());
        } catch {
          kana = lyric;
        }
      }
      if (KANA_RE.test(kana) && [...kana].length > 1) units = moraSplit(kana);
    } else if ((lang === 'zh' || lang === 'yue') && HAN_RE.test(lyric) && [...lyric].length > 1) {
      units = [...lyric].filter((c) => !/\s/.test(c));
    } else if (/[\s-]/.test(lyric.trim())) {
      units = lyric.split(/[\s-]+/).filter(Boolean);
    }
    if (!units || units.length < 2) return null;
    const out = [];
    for (const u of units) {
      if (u === 'っ' || u === 'ッ') {
        const q = this._query(u, lang, ctx);
        const r = q ? this._resolveList(q, lang) : this.resolve('cl', lang) ? [this._ph(this.resolve('cl', lang), lang)] : [];
        if (r) out.push(...r);
        continue;
      }
      const hit = this._query(u, lang, ctx);
      const r = hit ? this._resolveList(hit, lang) : null;
      if (!r) return null;
      out.push(...r);
    }
    return out.length ? out : null;
  }

  /**
   * Multi-language banks: a lyric missing from the track language's dictionary may be a word of another
   * language the bank sings natively (an English word on a Chinese track, kana on an English track …).
   */
  _otherNative(lyric, lang, ctx) {
    const others = this.languages.filter((l) => l !== lang && (this.dicts.get(l) || []).length);
    if (!others.length) return null;
    let order;
    if (KANA_RE.test(lyric)) order = others.filter((l) => l === 'ja');
    else if (/[가-힯]/.test(lyric)) order = others.filter((l) => l === 'ko');
    // hanzi on a Mandarin / Cantonese track are never read in the other Chinese language (or as Japanese kanji)
    else if (HAN_RE.test(lyric)) order = lang === 'zh' || lang === 'yue' ? [] : others.filter((l) => l === 'zh' || l === 'yue' || l === 'ja');
    else if (/[A-Za-z]/.test(lyric) && NON_LATIN.has(lang)) order = others.filter((l) => l === 'en'); // English word on a zh/ja/ko track
    else order = [];
    for (const l of order) {
      const d = this._dict(lyric, l, ctx);
      if (d) return { kind: 'phonemes', lang: l, source: 'dict', phonemes: d };
    }
    return null;
  }

  _fallback(lyric, srcLang, lang, note, ctx) {
    let r = null;
    if (typeof ctx.phonemize === 'function') {
      try {
        r = ctx.phonemize(lyric, srcLang || 'auto', { prev: ctx.prev ?? null, next: ctx.next ?? null, tone: note?.tone, fallback: lang });
      } catch {
        r = null;
      }
    }
    if (r && typeof r === 'object') {
      if (r.rest) return { kind: 'rest', lang, source: 'fallback', phonemes: [this._special('SP')] };
      if (r.breath) return { kind: 'breath', lang, source: 'fallback', phonemes: [this._special('AP')] };
      if (r.extension) return { kind: 'extend', lang, source: 'fallback', phonemes: [] };
    }
    const usable = r && typeof r === 'object' && !r.fallback && Array.isArray(r.phonemes) && r.phonemes.length;
    // a Latin-script language the phonemizers do not cover (they answered in another language): spell it out
    if (srcLang === lang && lang !== 'en' && !NON_LATIN.has(lang) && (!usable || (r.lang && normalizeLang(r.lang) !== lang))) {
      const sp = this._spellOut(lyric, lang);
      if (sp) return { kind: 'phonemes', lang, source: 'spell', phonemes: sp };
    }
    if (!usable) return null;
    const list = this.mapUnified(r.phonemes, lang);
    if (!list.length) return null;
    return { kind: 'phonemes', lang, source: 'fallback', phonemes: list };
  }

  /**
   * Phonemes for one note / word.
   * @param {{ lyric: string, phonemes?: string[]|string|null, lang?: string|null, tone?: number }} note
   * @param {{ language?: string, phonemize?: Function, prev?: string|null, next?: string|null }} [ctx]
   */
  convert(note, ctx = {}) {
    let lyric = clean(note?.lyric);
    let lang = normalizeLang(note?.lang || ctx.language || this.defaultLanguage);
    if (lang === 'auto') lang = this.defaultLanguage;
    const pre = /^([A-Za-z]{2,3}(?:-[A-Za-z]{2,3})?):(.+)$/s.exec(lyric);
    if (pre && pre[1].toLowerCase() !== 'raw' && (KNOWN_LANGS.has(normalizeLang(pre[1])) || this.langKeys[normalizeLang(pre[1])])) {
      lang = normalizeLang(pre[1]);
      lyric = pre[2].trim();
    }
    const bankLang = this.bankLanguage(lang);
    let tokens = null;
    if (Array.isArray(note?.phonemes) && note.phonemes.length) tokens = note.phonemes.map(String);
    else if (typeof note?.phonemes === 'string' && note.phonemes.trim()) tokens = note.phonemes.trim().split(/\s+/);
    const kind = lyricKind(lyric);
    if (!tokens && kind === 'raw') tokens = rawTokens(lyric);
    if (tokens && tokens.length) return this._fromTokens(tokens, bankLang, 'raw');
    if (kind === 'rest') return { kind: 'rest', lang: bankLang, source: 'special', phonemes: [this._special('SP')] };
    if (kind === 'breath') return { kind: 'breath', lang: bankLang, source: 'special', phonemes: [this._special('AP')] };
    if (kind === 'extend') return { kind: 'extend', lang: bankLang, source: 'special', phonemes: [] };

    const mk = `${lang}\u0001${bankLang}\u0001${lyric}\u0001${ctx.prev ?? ''}\u0001${ctx.next ?? ''}\u0001${typeof ctx.phonemize === 'function' ? 1 : 0}`;
    const hit = this.memo.get(mk);
    if (hit) return { ...hit, phonemes: hit.phonemes.map((p) => ({ ...p })) };

    const native = !lang || lang === bankLang;
    let res = null;
    if (native) {
      const d = this._dict(lyric, bankLang, ctx);
      if (d) res = { kind: 'phonemes', lang: bankLang, source: 'dict', phonemes: d };
    }
    if (!res && native) res = this._otherNative(lyric, bankLang, ctx);
    if (!res) res = this._fallback(lyric, lang || bankLang, bankLang, note, ctx);
    if (!res && !native) {
      const d = this._dict(lyric, bankLang, ctx);
      if (d) res = { kind: 'phonemes', lang: bankLang, source: 'dict', phonemes: d };
    }
    if (!res && /^\S+$/.test(lyric) && !HAN_RE.test(lyric) && !KANA_RE.test(lyric)) {
      // the lyric may itself be a phoneme ("a", "N")
      const r = this.resolve(lyric, bankLang);
      if (r) res = { kind: 'phonemes', lang: bankLang, source: 'symbol', phonemes: [this._ph(r, bankLang)] };
    }
    if (!res) res = { kind: 'phonemes', lang: bankLang, source: 'default', phonemes: [this.defaultVowel(bankLang)], unknown: [lyric] };
    if (this.memo.size > 5000) this.memo.clear();
    this.memo.set(mk, res);
    return { ...res, phonemes: res.phonemes.map((p) => ({ ...p })) };
  }
}
