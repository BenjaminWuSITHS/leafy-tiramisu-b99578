// (1.1.10) websing: adapted from Cantora tools/index-diffsinger.mjs — the same bank description, made from the files
// of a voicebank PACK in memory instead of a folder on disk (no node:fs): describeDsPack({ files, read }) -> the
// descriptor Cantora's DiffSinger frontend / backend read (kind 'diffsinger', ds.*), with ds.baseUrl and the vocoder's
// baseUrl RELATIVE to the pack's top (resolveDsPackBank in ../../dsbank.js makes them pack URLs).
// Vocoders: the bank's own dsvocoder/ wins; otherwise dsconfig 'vocoder' is matched by name (matchVocoder, unchanged)
// against the OpenUtau packages in the pack: __deps__/<package>/…/vocoder.yaml (OpenUtau's Dependencies layout, e.g.
// __deps__/pc_nsf_hifigan_44.1k_hop512_128bin_2025.02/vocoder.yaml).
import { parseYaml, normalizeRel, joinRel, normalizeLang, cfgValue, cfgBool, encodePath } from './dsfs.js';

export const DEPS_DIR = '__deps__';

/**
 * Where a pack keeps its OpenUtau packages: '__deps__/' at its top (the contract), or '<bank folder>/__deps__/' when the
 * packer put them inside the bank's folder; '__deps__/' when it has none.
 */
export function depsPrefixOf(files) {
  let inner = null;
  for (const f of files) {
    const s = String(f).split('/');
    if (s[0] === DEPS_DIR && s.length > 1) return `${DEPS_DIR}/`;
    if (!inner && s.length > 2 && s[1] === DEPS_DIR) inner = `${s[0]}/${DEPS_DIR}/`;
  }
  return inner || `${DEPS_DIR}/`;
}

const SUBMODELS = [
  { key: 'dur', dir: 'dsdur', modelKey: 'dur', modelDefault: 'dur.onnx' },
  { key: 'pitch', dir: 'dspitch', modelKey: 'pitch', modelDefault: 'pitch.onnx' },
  { key: 'variance', dir: 'dsvariance', modelKey: 'variance', modelDefault: 'variance.onnx' },
];
const MODEL_DIRS = new Set(['dsdur', 'dspitch', 'dsvariance', 'dsvocoder']);
const TEXT_LIMIT = 8000;

const LANG_NAMES = {
  zh: 'Chinese', ja: 'Japanese', en: 'English', ko: 'Korean', yue: 'Cantonese', es: 'Spanish', it: 'Italian', fr: 'French',
  de: 'German', pt: 'Portuguese', ru: 'Russian', pl: 'Polish', th: 'Thai', id: 'Indonesian', tl: 'Tagalog', vi: 'Vietnamese', la: 'Latin',
};
const PHONEMIZER_LANGS = [
  [/cantonese|yue/i, 'yue'], [/japanese|(^|[^a-z])ja(?=[^a-z]|phonemizer|$)/i, 'ja'], [/chinese|mandarin|(^|[^a-z])zh(?=[^a-z]|phonemizer|$)/i, 'zh'],
  [/english|arpa|(^|[^a-z])en(?=[^a-z]|phonemizer|$)/i, 'en'], [/korean|(^|[^a-z])ko(?=[^a-z]|phonemizer|$)/i, 'ko'],
  [/spanish/i, 'es'], [/italian/i, 'it'], [/french/i, 'fr'], [/german/i, 'de'], [/portug|brapa/i, 'pt'], [/russian/i, 'ru'],
  [/polish/i, 'pl'], [/thai/i, 'th'], [/indonesian/i, 'id'], [/vietnam/i, 'vi'],
];


function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const dirOf = (rel) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '');
const baseOf = (rel) => rel.slice(rel.lastIndexOf('/') + 1);

/** Decode text (UTF-8; Shift-JIS / GBK when UTF-8 shows many replacement characters). */
function decode(buf) {
  let text = new TextDecoder('utf-8').decode(buf);
  const bad = (text.match(/�/g) || []).length;
  if (bad > 2 && bad > text.length / 200) {
    for (const enc of ['shift_jis', 'gbk']) {
      try {
        const t = new TextDecoder(enc).decode(buf);
        if ((t.match(/�/g) || []).length < bad) {
          text = t;
          break;
        }
      } catch {
        /* encoding unsupported */
      }
    }
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}


/** Text / YAML / JSON readers over a pack's files: read(rel) -> Promise<Uint8Array> (rel from the bank root). */
function makeReaders(read) {
  async function readText(rel, limit = 0) {
    const buf = await read(rel);
    if (!buf) throw new Error(`${rel} is missing`);
    const text = decode(limit && buf.length > limit * 4 ? buf.subarray(0, limit * 4) : buf);
    return limit && text.length > limit ? `${text.slice(0, limit)}\n…` : text;
  }
  async function readYaml(rel, raw = false) {
    try {
      const v = parseYaml(await readText(rel), { raw });
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  }
  async function readJson(rel) {
    try {
      return JSON.parse(await readText(rel));
    } catch {
      return null;
    }
  }
  return { readText, readYaml, readJson };
}

/** path.posix.relative for '/'-separated relative paths. */
function relPath(from, to) {
  const a = normalizeRel(from).split('/').filter(Boolean);
  const b = normalizeRel(to).split('/').filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}

/** Case-insensitive existence lookup in a file set: returns the real relative path or null. */
function makeLookup(files) {
  const set = new Set(files);
  const lower = new Map();
  for (const f of files) if (!lower.has(f.toLowerCase())) lower.set(f.toLowerCase(), f);
  return (rel) => {
    const n = normalizeRel(rel);
    if (!n || n.startsWith('..')) return null;
    return set.has(n) ? n : lower.get(n.toLowerCase()) || null;
  };
}

/** Bank roots in a file list: folders with dsconfig.yaml that are not model sub-folders or inside another root. */
function findRoots(files) {
  const dirs = files
    .filter((f) => /^(.*\/)?dsconfig\.ya?ml$/i.test(f))
    .map(dirOf)
    .filter((d) => !MODEL_DIRS.has(baseOf(d).toLowerCase()))
    .sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
  const roots = [];
  for (const d of dirs) if (!roots.some((r) => r === '' || d === r || d.startsWith(`${r}/`))) roots.push(d);
  return roots;
}

function underRoot(files, root) {
  if (!root) return files;
  const p = `${root}/`;
  return files.filter((f) => f.startsWith(p)).map((f) => f.slice(p.length));
}


/* ------------------------------------------------------------------ vocoders */

/**
 * The vocoders among a pack's OpenUtau packages: every __deps__/<package>/…/vocoder.yaml (3 levels deep at most),
 * as Cantora's _vocoders/ scan. files: every path in the pack; read(path) reads one (paths from the pack's top).
 */
export async function scanPackVocoders(files, read, prefix = depsPrefixOf(files)) {
  const { readYaml } = makeReaders(read);
  const list = [];
  const tops = [...new Set(files.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length).split('/')[0]).filter(Boolean))].sort();
  for (const name of tops) {
    const base = `${prefix}${name}/`;
    const own = files.filter((f) => f.startsWith(base)).map((f) => f.slice(base.length)).filter((f) => f.split('/').length <= 4);
    const has = makeLookup(own);
    const ymls = own.filter((f) => /(^|\/)vocoder\.ya?ml$/i.test(f)).sort((a, b) => a.split('/').length - b.split('/').length);
    for (const y of ymls) {
      const sub = dirOf(y);
      const cfg = (await readYaml(base + y)) || {};
      let model = has(joinRel(sub, String(cfg.model || 'model.onnx')));
      if (!model) model = own.find((f) => dirOf(f) === sub && /\.onnx$/i.test(f)) || null;
      if (!model) continue;
      list.push({
        folder: `${prefix}${name}${sub ? `/${sub}` : ''}`,
        dirName: name,
        name: String(cfg.name || name),
        onnx: sub ? model.slice(sub.length + 1) : model,
        config: cfg,
      });
    }
  }
  return list;
}

const vnorm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Pick the installed vocoder for a dsconfig 'vocoder' name. Returns { vocoder, fallback } or null. */
export function matchVocoder(wanted, vocoders) {
  if (!vocoders.length) return null;
  const w = String(wanted ?? '').trim();
  const wn = vnorm(w);
  const byName = (v) => v.name.toLowerCase() === w.toLowerCase() || v.dirName.toLowerCase() === w.toLowerCase() || baseOf(v.folder).toLowerCase() === w.toLowerCase();
  if (w) {
    let hit = vocoders.find(byName) || vocoders.find((v) => vnorm(v.name) === wn || vnorm(v.dirName) === wn);
    if (hit) return { vocoder: hit, fallback: false };
    const family = wn.startsWith('pcnsfhifigan') ? 'pcnsfhifigan' : wn.startsWith('nsfhifigan') ? 'nsfhifigan' : wn.startsWith('hifipln') ? 'hifipln' : null;
    if (family) {
      const wantLogE = wn.includes('loge');
      const fam = vocoders
        .filter((v) => vnorm(v.name).startsWith(family) || vnorm(v.dirName).startsWith(family))
        .sort((a, b) => (vnorm(a.name).includes('loge') === wantLogE ? 0 : 1) - (vnorm(b.name).includes('loge') === wantLogE ? 0 : 1) || (a.name < b.name ? 1 : -1));
      if (fam.length) return { vocoder: fam[0], fallback: false };
    }
    hit = vocoders.find((v) => wn.length >= 4 && (vnorm(v.name).includes(wn) || wn.includes(vnorm(v.name))));
    if (hit) return { vocoder: hit, fallback: false };
  }
  const pref = (re) => vocoders.find((v) => re.test(vnorm(v.name)) && !vnorm(v.name).includes('loge'));
  const fb = pref(/^pcnsfhifigan/) || pref(/^nsfhifigan/) || vocoders[0];
  return { vocoder: fb, fallback: true };
}

/* ------------------------------------------------------------------ bank description */

function colorFor(str) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const hue = h % 360;
  const s = 0.62;
  const l = 0.58;
  const f = (n) => {
    const k = (n + hue / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function parseCharacterTxt(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_]+)\s*[=:]\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1].toLowerCase()] = m[2];
  }
  return out;
}

const KNOWN_LANGS = new Set(Object.keys(LANG_NAMES));

/** App language of a dictionary suffix: 'ja' -> ja, 'zh-yue' -> yue, 'de-marzipan' -> de, 'fil' -> tl; else null. */
export function dictLanguage(suffix) {
  const s = String(suffix ?? '');
  const n = normalizeLang(s);
  if (KNOWN_LANGS.has(n)) return n;
  const base = normalizeLang(s.split(/[-_.]/)[0]);
  return KNOWN_LANGS.has(base) ? base : null;
}

function langFromPhonemizer(name) {
  const s = String(name ?? '');
  if (!s) return '';
  const tail = s.split('.').pop();
  for (const [re, id] of PHONEMIZER_LANGS) if (re.test(tail)) return id;
  return '';
}

/**
 * Preference order for the default language of a multilingual bank whose character.yaml names no language
 * (BRAPA banks use the generic DiffSingerPhonemizer and list languages.json alphabetically: de first).
 */
export const DEFAULT_LANGUAGE_ORDER = Object.freeze(['en', 'ja', 'zh', 'ko', 'es', 'pt', 'fr', 'de', 'it', 'ru', 'yue']);

/**
 * Default language of a bank: an explicit hint (character.yaml / dsconfig.yaml default_language or language)
 * the bank sings, else the language its default phonemizer names, else the first of DEFAULT_LANGUAGE_ORDER the
 * bank sings, else its first language (model order).
 * @param {string[]} langs app language ids in model order
 * @param {string} phonLang language of character.yaml default_phonemizer ('' when generic)
 * @param {string[]} [hints]
 */
export function pickDefaultLanguage(langs, phonLang = '', hints = []) {
  const list = Array.isArray(langs) ? langs : [];
  for (const h of hints || []) {
    const l = normalizeLang(h);
    if (l && list.includes(l)) return l;
  }
  if (phonLang && list.includes(phonLang)) return phonLang;
  for (const l of DEFAULT_LANGUAGE_ORDER) if (list.includes(l)) return l;
  return list[0];
}

/** Guess a single-language bank's language from its dictionary symbols. */
function guessLanguage(dictText) {
  const syms = [];
  const re = /^\s*-?\s*\{?\s*symbol\s*:\s*["']?([^"',}\s#]+)/gm;
  let m;
  const text = dictText.slice(0, 300000);
  while ((m = re.exec(text)) && syms.length < 400) syms.push(m[1].replace(/^[a-z]{2,3}\//, ''));
  const set = new Set(syms);
  const score = (list) => list.reduce((a, s) => a + (set.has(s) ? 1 : 0), 0);
  const scores = {
    ja: score(['cl', 'N', 'ky', 'gy', 'ny', 'hy', 'by', 'py', 'my', 'ry', 'ts', 'j', 'vf']),
    zh: score(['ir', 'i0', 'van', 'vn', 've', 'ian', 'iang', 'iao', 'iong', 'ong', 'uang', 'ang', 'eng', 'ou', 'zh', 'x', 'q', 'c']),
    en: score(['aa', 'ae', 'ah', 'ao', 'dh', 'hh', 'iy', 'uw', 'ih', 'eh', 'er', 'ey', 'ow', 'oy', 'th', 'jh']),
    ko: score(['eo', 'eu', 'ui', 'ae', 'kk', 'tt', 'pp', 'ss', 'jj', 'ch', 'K', 'T', 'P']),
  };
  let best = '';
  let bestScore = 2;
  for (const [k, v] of Object.entries(scores)) if (v > bestScore) {
    best = k;
    bestScore = v;
  }
  if (!best) {
    if (/[぀-ヿ]/.test(text)) return 'ja';
    if (/[가-힯]/.test(text)) return 'ko';
    if (/[一-鿿]/.test(text)) return 'zh';
  }
  return best;
}

const README_RE = /^(readme|read[ _]?me|説明書?|说明|使用说明|はじめに|お読みください)[^/]*\.(txt|md)$/i;
const TERMS_RE = /^(terms?([ _-]?of[ _-]?(use|service))?|tou|tos|licen[cs]e|利用規約|规约|使用规约|使用条款|規約|character_usage_tos)[^/]*\.(txt|md)$/i;

function pickDoc(files, re) {
  const list = files.filter((f) => f.split('/').length <= 2 && re.test(baseOf(f)));
  if (!list.length) return null;
  const rank = (f) => (f.includes('/') ? 10 : 0) + (/(^|[._-])(en|english|eng)([._-]|$)/i.test(baseOf(f)) ? -3 : 0) + (/\.md$/i.test(f) ? 1 : 0);
  return list.sort((a, b) => rank(a) - rank(b) || a.length - b.length)[0];
}

function cleanColorName(c) {
  const s = String(c ?? '').trim();
  return s.replace(/^\s*\d+\s*[:：._\-\s]\s*/, '').trim() || s || null;
}

function prettyName(s) {
  return String(s).replace(/[_-]+/g, ' ').trim().replace(/\b\w/g, (m) => m.toUpperCase());
}

const spkKey = (p) => baseOf(String(p)).replace(/\.emb$/i, '').toLowerCase();

function embPath(has, dir, raw) {
  const r = String(raw ?? '').trim();
  if (!r) return null;
  const rel = joinRel(dir, r);
  return has(/\.emb$/i.test(rel) ? rel : `${rel}.emb`) || has(rel) || null;
}

async function describeBank({ folder, top, files, read, vocoders, id }) {
  const { readText, readYaml, readJson } = makeReaders(read);
  const has = makeLookup(files);
  const abs = (rel) => rel;
  const warnings = [];

  const cfgFile = has('dsconfig.yaml') || has('dsconfig.yml');
  const config = cfgFile ? await readYaml(abs(cfgFile)) : null;
  if (!config) throw new Error('dsconfig.yaml could not be read');
  const acousticRel = String(cfgValue(config, 'acoustic') ?? '');
  const acoustic = acousticRel ? has(acousticRel) : null;
  if (!acoustic) throw new Error(acousticRel ? `the acoustic model "${acousticRel}" is missing (download still in progress?)` : 'dsconfig.yaml names no acoustic model');
  const phonemesRel = String(cfgValue(config, 'phonemes') ?? 'phonemes.txt');
  const phonemes = has(phonemesRel);
  if (!phonemes) throw new Error(`the phoneme list "${phonemesRel}" is missing`);
  const languagesRel = cfgValue(config, 'languages');
  const languagesFile = languagesRel ? has(String(languagesRel)) : null;

  // ---- sub-models (dsdur / dspitch / dsvariance)
  const sub = {};
  const subConfigs = {};
  for (const m of SUBMODELS) {
    const sdir = files.find((f) => f.toLowerCase() === `${m.dir}/dsconfig.yaml` || f.toLowerCase() === `${m.dir}/dsconfig.yml`);
    if (!sdir) {
      sub[m.key] = null;
      continue;
    }
    const realDir = dirOf(sdir);
    const scfg = await readYaml(abs(sdir));
    if (!scfg) {
      warnings.push(`${realDir}/dsconfig.yaml could not be read`);
      sub[m.key] = null;
      continue;
    }
    subConfigs[m.key] = { dir: realDir, config: scfg };
    const lingRel = String(cfgValue(scfg, 'linguistic') ?? 'linguistic.onnx');
    const modelRel = String(cfgValue(scfg, m.modelKey) ?? m.modelDefault);
    const ling = has(joinRel(realDir, lingRel));
    const model = has(joinRel(realDir, modelRel));
    if (!ling || !model) {
      warnings.push(`${realDir}: ${!model ? modelRel : lingRel} is missing, so the ${m.key} model is not used`);
      sub[m.key] = null;
      continue;
    }
    let phRel = cfgValue(scfg, 'phonemes');
    phRel = phRel && has(joinRel(realDir, String(phRel))) ? String(phRel) : null;
    if (!phRel) phRel = relPath(realDir, phonemes) || phonemes;
    let lgRel = cfgValue(scfg, 'languages');
    lgRel = lgRel && has(joinRel(realDir, String(lgRel))) ? String(lgRel) : null;
    if (!lgRel && languagesFile && (cfgBool(scfg, 'use_lang_id', 'useLangId'))) lgRel = relPath(realDir, languagesFile);
    sub[m.key] = { dir: `${realDir}/`, linguistic: lingRel, onnx: modelRel, phonemes: phRel, languages: lgRel || null, config: scfg };
  }

  // ---- character info
  const chYamlFile = has('character.yaml') || has('character.yml');
  const chYaml = chYamlFile ? (await readYaml(abs(chYamlFile), true)) || {} : {};
  const chTxtFile = has('character.txt');
  const chTxt = chTxtFile ? parseCharacterTxt(await readText(abs(chTxtFile), 20000).catch(() => '')) : {};
  const str = (v) => (v == null ? '' : String(v).trim());
  const name = str(chYaml.name) || str(chTxt.name) || top.replace(/[_-]+/g, ' ');
  const author = str(chYaml.author) || str(chTxt.author);
  const voiceProvider = str(chYaml.voice) || str(chTxt.voice);
  const web = str(chYaml.web) || str(chTxt.web);
  let version = str(chYaml.version) || str(chTxt.version);
  if (!version) {
    const m = /v(?:er(?:sion)?)?[ ._-]?(\d+(?:\.\d+)+)/i.exec(folder);
    if (m) version = m[1];
  }
  const imageRel = str(chYaml.image) || str(chTxt.image);
  let image = imageRel ? has(imageRel) : null;
  if (!image) image = files.find((f) => !f.includes('/') && /\.(png|jpe?g|gif|webp|bmp)$/i.test(f) && !/^(sample|demo)/i.test(f)) || null;
  const portraitRel = str(chYaml.portrait);
  const portrait = portraitRel ? has(portraitRel) : null;
  const defaultPhonemizer = str(chYaml.default_phonemizer);

  // ---- dictionaries: dsdict-<lang>.yaml (exact) or dsdict-<lang>-<phonemizer>.yaml (plugin variants such as
  // de-marzipan, ru-lunai) keyed by app language; dsdict.yaml is 'default'; other files keep their own key
  const dictionaries = {};
  const exactDict = new Set();
  for (const d of [sub.dur ? sub.dur.dir.replace(/\/$/, '') : 'dsdur', '']) {
    for (const f of files.filter((x) => dirOf(x) === d).sort()) {
      const m = /^dsdict(?:-([A-Za-z0-9_-]+))?\.ya?ml$/i.exec(baseOf(f));
      if (!m) continue;
      if (!m[1]) {
        if (!dictionaries.default) dictionaries.default = f;
        continue;
      }
      const raw = m[1];
      const exact = KNOWN_LANGS.has(normalizeLang(raw)) ? normalizeLang(raw) : null;
      const app = exact || dictLanguage(raw);
      const key = app || raw;
      if (exact && !exactDict.has(key)) {
        dictionaries[key] = f;
        exactDict.add(key);
      } else if (!dictionaries[key]) dictionaries[key] = f;
    }
  }

  // ---- languages (app ids); model language ids that are not languages (e.g. 'bb', 'sax') stay in modelLanguages
  const langKeys = {};
  const langs = [];
  const modelLanguages = [];
  const addLang = (raw) => {
    const app = normalizeLang(raw);
    if (!app || app === 'default' || !KNOWN_LANGS.has(app)) return;
    if (!langs.includes(app)) langs.push(app);
  };
  const langJsonFile = languagesFile || (sub.dur?.languages ? has(joinRel(sub.dur.dir, sub.dur.languages)) : null);
  if (langJsonFile) {
    const lj = await readJson(abs(langJsonFile));
    if (lj && typeof lj === 'object') {
      const keys = Array.isArray(lj) ? lj.map(String) : Object.keys(lj).sort((a, b) => Number(lj[a]) - Number(lj[b]));
      for (const k of keys) {
        modelLanguages.push(k);
        addLang(k);
        if (normalizeLang(k) !== k && KNOWN_LANGS.has(normalizeLang(k))) langKeys[normalizeLang(k)] = k;
      }
    }
  }
  for (const k of Object.keys(dictionaries)) if (k !== 'default') addLang(k);
  const phonLang = langFromPhonemizer(defaultPhonemizer);
  if (phonLang) addLang(phonLang);
  if (!langs.length && dictionaries.default) {
    const g = guessLanguage(await readText(abs(dictionaries.default)).catch(() => ''));
    if (g) addLang(g);
  }
  if (!langs.length) {
    const s = folder.toLowerCase();
    for (const [re, idl] of [[/(^|[^a-z])(jp|ja|japanese)([^a-z]|$)/, 'ja'], [/(^|[^a-z])(cn|zh|chinese)([^a-z]|$)/, 'zh'], [/(^|[^a-z])(en|english)([^a-z]|$)/, 'en']]) if (re.test(s)) addLang(idl);
  }
  if (!langs.length) {
    addLang('ja');
    warnings.push('the singing language could not be detected; assuming Japanese');
  }
  const defaultLanguage = pickDefaultLanguage(langs, phonLang, [
    str(chYaml.default_language), str(chYaml.defaultLanguage), str(chYaml.language),
    str(cfgValue(config, 'default_language')), str(cfgValue(config, 'defaultLanguage')),
  ]);

  // ---- vocoder
  let vocoder = null;
  const wantedVocoder = str(cfgValue(config, 'vocoder'));
  const vyml = has('dsvocoder/vocoder.yaml') || has('dsvocoder/vocoder.yml');
  if (vyml) {
    const vcfg = (await readYaml(abs(vyml))) || {};
    let model = has(joinRel('dsvocoder', String(vcfg.model || 'model.onnx')));
    if (!model) model = files.find((f) => dirOf(f) === 'dsvocoder' && /\.onnx$/i.test(f)) || null;
    if (model) {
      vocoder = { baseUrl: `${encodePath(folder)}/dsvocoder/`, onnx: model.slice('dsvocoder/'.length), config: vcfg, name: String(vcfg.name || 'dsvocoder'), bundled: true };
    } else warnings.push('dsvocoder/ has no model file');
  }
  if (!vocoder) {
    const m = matchVocoder(wantedVocoder, vocoders);
    if (m) {
      const v = m.vocoder;
      vocoder = { baseUrl: `${encodePath(v.folder)}/`, onnx: v.onnx, config: v.config, name: v.name, bundled: false, folder: v.folder };
      if (m.fallback) {
        vocoder.requested = wantedVocoder || null;
        warnings.push(wantedVocoder ? `vocoder "${wantedVocoder}" is not installed; using "${v.name}" instead` : `dsconfig.yaml names no vocoder; using "${v.name}"`);
      }
    } else {
      warnings.push(wantedVocoder ? `vocoder "${wantedVocoder}" is not in the pack (__deps__/${wantedVocoder}/)` : 'no vocoder in the pack'); // (1.1.10) pack words
    }
  }

  // ---- speakers (dsconfig speakers + character.yaml subbanks = voice colours)
  const listOf = (v) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? [v] : []);
  const acSpk = listOf(cfgValue(config, 'speakers')).map((raw) => ({ raw, key: spkKey(raw), path: embPath(has, '', raw) }));
  const subSpk = {};
  for (const m of SUBMODELS) {
    const sc = subConfigs[m.key];
    if (!sc || !sub[m.key]) continue;
    subSpk[m.key] = listOf(cfgValue(sc.config, 'speakers')).map((raw) => ({ raw, key: spkKey(raw), path: embPath(has, sc.dir, raw) }));
  }
  const baseList = acSpk.length ? acSpk : subSpk.dur?.length ? subSpk.dur : [];
  const subbanks = Array.isArray(chYaml.subbanks) ? chYaml.subbanks.filter((s) => s && typeof s === 'object') : [];
  const commonPrefix = (() => {
    if (baseList.length < 2) return '';
    let p = baseList[0].key;
    for (const s of baseList) while (p && !s.key.startsWith(p)) p = p.slice(0, -1);
    return p.replace(/[^_\-.]*$/, '');
  })();
  const speakers = [];
  const usedIds = new Set();
  baseList.forEach((s, i) => {
    const sb = subbanks.find((b) => {
      const suf = str(b.suffix);
      return suf && (suf === s.raw || spkKey(suf) === s.key);
    });
    let idv = s.key || `spk${i}`;
    while (usedIds.has(idv)) idv += '_';
    usedIds.add(idv);
    const embeds = {};
    if (acSpk.length && s.path) embeds.acoustic = s.path;
    for (const [k, list] of Object.entries(subSpk)) {
      if (!list.length) continue;
      const tail = s.key.slice(commonPrefix.length);
      // a sub-model with ONE speaker shares it with every voice colour (NeoDIVA banks: dsdur "embeds/Aurelian"
      // for four acoustic colours, one "Wave5.1_AutoPitch.Amalgam" pitch speaker); zeros would detune the model
      const hit = list.find((x) => x.key === s.key) || (list.length === baseList.length ? list[i] : null)
        || (tail.length >= 2 ? list.find((x) => s.key.endsWith(x.key) || x.key.endsWith(tail)) : null)
        || (list.length === 1 ? list[0] : null);
      if (hit?.path) embeds[k] = hit.path;
    }
    if (!s.path && acSpk.length) warnings.push(`speaker embedding "${s.raw}" is missing`);
    speakers.push({
      id: idv,
      name: (sb && cleanColorName(sb.color)) || prettyName(baseOf(s.raw).replace(/\.emb$/i, '').slice(commonPrefix.length) || baseOf(s.raw)),
      color: sb ? str(sb.color) : undefined,
      embeds,
    });
  });

  // ---- docs
  const readmeFile = pickDoc(files, README_RE);
  const termsFile = pickDoc(files, TERMS_RE);
  const readme = readmeFile ? await readText(abs(readmeFile), TEXT_LIMIT).catch(() => '') : '';
  const terms = termsFile ? await readText(abs(termsFile), TEXT_LIMIT).catch(() => '') : '';

  // ---- summary
  const sampleRate = Number(cfgValue(config, 'sample_rate', 'sampleRate')) || 44100;
  const hopSize = Number(cfgValue(config, 'hop_size', 'hopSize')) || 512;
  const langNames = langs.map((l) => LANG_NAMES[l] || l.toUpperCase());
  const features = [sub.dur && 'timing', sub.pitch && 'automatic pitch', sub.variance && 'expression (breathiness/voicing/tension)'].filter(Boolean);
  const tags = ['AI', 'DiffSinger'];
  if (langs.length > 1) tags.push('Multilingual');
  tags.push(...langNames);
  if (sub.pitch) tags.push('Auto pitch');
  if (speakers.length > 1) tags.push('Voice colors');
  const description = [
    `${name} is a DiffSinger AI voicebank (${langNames.join(', ')}).`,
    features.length ? `Includes ${features.join(', ')} models.` : '',
    voiceProvider ? `Voice: ${voiceProvider}.` : '',
    vocoder ? '' : 'No vocoder is installed for it yet.',
  ].filter(Boolean).join(' ');
  const modes = speakers.length > 1 ? speakers.map((s, i) => ({ id: s.id, name: s.name, description: `Voice color "${s.color || s.name}"`, default: i === 0 ? 100 : 0 })) : [];

  return {
    id,
    kind: 'diffsinger',
    name,
    author,
    version,
    description,
    avatar: image ? `${encodePath(folder)}/${encodePath(image)}` : null,
    portrait: portrait ? `${encodePath(folder)}/${encodePath(portrait)}` : null,
    languages: langs,
    defaultLanguage,
    tags,
    color: colorFor(name),
    modes,
    readme: readme || undefined,
    terms: terms || undefined,
    web: web || undefined,
    voice: voiceProvider || undefined,
    ds: {
      folder,
      baseUrl: `${encodePath(folder)}/`,
      config,
      acoustic: { dir: '', onnx: acoustic, phonemes, languages: languagesFile, config },
      dur: sub.dur,
      pitch: sub.pitch,
      variance: sub.variance,
      vocoder,
      speakers,
      dictionaries,
      langKeys,
      modelLanguages,
      defaultPhonemizer: defaultPhonemizer || null,
      imageFile: image,
      portraitFile: portrait,
      readmeFile,
      termsFile,
      sampleRate,
      hopSize,
      frameMs: (1000 * hopSize) / sampleRate,
      warnings,
    },
  };
}


/**
 * Describe the DiffSinger bank of a pack. files: every path in the pack ('/'-separated, from the pack's top);
 * read(path) -> Promise<Uint8Array>. The bank root is the outermost folder with dsconfig.yaml outside __deps__.
 * Returns the descriptor (ds.baseUrl / ds.vocoder.baseUrl relative to the pack's top) — throws when the pack holds
 * no usable DiffSinger bank.
 */
export async function describeDsPack({ files, read, id = 'ds:pack' }) {
  const prefix = depsPrefixOf(files);
  const bankFiles = files.filter((f) => !f.startsWith(prefix));
  const roots = findRoots(bankFiles);
  if (!roots.length) throw new Error('The voicebank pack has no dsconfig.yaml (not a DiffSinger voicebank).');
  const root = roots[0];
  const vocoders = await scanPackVocoders(files, read, prefix);
  const desc = await describeBank({
    folder: root, top: root ? root.split('/').pop() : 'voicebank', files: underRoot(bankFiles, root),
    read: (rel) => read(root ? `${root}/${rel}` : rel), vocoders, id,
  });
  return desc;
}
