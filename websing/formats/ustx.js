// (1.1.10) websing: copied from Cantora src/formats/ustx.js
// OpenUtau project (.ustx, YAML) import / export.
import { parseYaml, stringifyYaml, flow, quoted } from './yaml.js';
import { decodeText } from './text.js';
import {
  createTrack, createVoicePart, createAudioPart, createNote, normalizeProject, normalizePhonemeExps, normalizePhonemeOverrides, CURVE_MAP,
} from '../core/model.js';
import { TempoMap } from '../core/timing.js';
import { curveSampler, curveModeOf, CURVE_STEP } from '../core/curves.js';
import * as paramsModel from '../ui/params/params-model.js';
import { resolveVibrato, pitchDefaultsForBank } from '../synth/render/pitch.js';
import { mapPhonemizerName, resolvePhonemizer } from '../synth/utau/phonemizers.js';
import {
  emptyProject, finishPart, basename, num, roundTo, clamp, cleanCurve, simplifyCurve, nearestColorName, resolveBankId,
  languageFromText, trackColor, plainCopy, warn, isExtensionLyric, isRestLyric, bankFor, trackVolume, isUtauBank,
  transposeBaker, warnVoicePartLosses,
} from './util.js';

export const FORMAT_ID = 'ustx';
export const EXTENSIONS = ['ustx'];
export const EXPORT_VERSION = '0.6';

/**
 * OpenUtau track colour names -> hex: the accent colours of OpenUtau's track palette (ThemeManager,
 * docs/research/openutau.md §6.6).
 */
export const OU_COLORS = {
  Pink: '#f06292', Red: '#ef5350', Orange: '#ff8a65', Yellow: '#fbc02d', 'Light Green': '#cddc39',
  Green: '#66bb6a', 'Light Blue': '#4fc3f7', Blue: '#4ea6ea', Purple: '#ba68c8',
  Pink2: '#e91e63', Red2: '#d32f2f', Orange2: '#ff5722', Yellow2: '#ff8f00', 'Light Green2': '#afb42b',
  Green2: '#2e7d32', 'Light Blue2': '#1976d2', Blue2: '#3949ab', Purple2: '#7b1fa2',
};
/**
 * The approximated palette older versions imported track colours with: a .cantora file made from a .ustx
 * before the palette was fixed still exports its original track_color name while the colour is unchanged.
 */
const LEGACY_OU_COLORS = {
  Pink: '#f06292', Red: '#ef5350', Orange: '#ff9800', Yellow: '#fbc02d', 'Light Green': '#8bc34a',
  Green: '#43a047', 'Light Blue': '#4fc3f7', Blue: '#4ea1ff', Purple: '#9575cd',
  Pink2: '#f8a5c2', Red2: '#f28b82', Orange2: '#ffbf69', Yellow2: '#fde68a', 'Light Green2': '#c5e1a5',
  Green2: '#81c784', 'Light Blue2': '#a5d8f3', Blue2: '#90caf9', Purple2: '#c5b3e6',
};
const sameHex = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase();

// ---- phonemizers (OpenUtau phonemizer class names <-> Cantora phonemizer ids, synth/utau/phonemizers.js)

/** OpenUtau's Default Phonemizer (lyric = alias). */
export const OU_DEFAULT_PHONEMIZER = 'OpenUtau.Core.DefaultPhonemizer';
const OU_BUILTIN = 'OpenUtau.Plugin.Builtin.';
/**
 * Cantora phonemizer id -> OpenUtau built-in phonemizer class (file names checked against OpenUtau's
 * OpenUtau.Plugin.Builtin sources). Japanese ids use "JA VCV & CVVC" (JapanesePresampPhonemizer), OpenUtau's main
 * Japanese phonemizer: it tries VCV, falls back to CVVC and CV and converts romaji like Cantora's JA phonemizers.
 * Ids without an OpenUtau equivalent here (tl-cvvc) export as the Default Phonemizer.
 */
export const OU_PHONEMIZER_CLASS = Object.freeze({
  'ja-cv': `${OU_BUILTIN}JapanesePresampPhonemizer`,
  'ja-vcv': `${OU_BUILTIN}JapanesePresampPhonemizer`,
  'ja-cvvc': `${OU_BUILTIN}JapanesePresampPhonemizer`,
  'en-arpasing': `${OU_BUILTIN}ArpasingPhonemizer`,
  'en-vccv': `${OU_BUILTIN}EnglishVCCVPhonemizer`,
  'en-xsampa': `${OU_BUILTIN}EnXSampaPhonemizer`,
  'fr-cvvc': `${OU_BUILTIN}FrenchCVVCPhonemizer`,
  'fr-vccv': `${OU_BUILTIN}FrenchVCCVPhonemizer`,
  'de-vccv': `${OU_BUILTIN}GermanVCCVPhonemizer`,
  'es-syllable': `${OU_BUILTIN}SpanishSyllableBasedPhonemizer`,
  'it-syllable': `${OU_BUILTIN}ItalianSyllableBasedPhonemizer`,
  'ko-cvvc': `${OU_BUILTIN}KoreanCVVCStandardPronunciationPhonemizer`,
  'zh-cvvc': `${OU_BUILTIN}ChineseCVVCPhonemizer`,
  'pl-cvc': `${OU_BUILTIN}PolishCVCPhonemizer`,
  'tr-cvvc': `${OU_BUILTIN}TurkishCVVCPhonemizer`,
  'vi-cvvc': `${OU_BUILTIN}VietnameseCVVCPhonemizer`,
  'th-cvvc': `${OU_BUILTIN}ThaiVCCVPhonemizer`,
  generic: OU_DEFAULT_PHONEMIZER,
});

/**
 * True when an OpenUtau phonemizer class does what Cantora phonemizer `id` does: it maps to that id, or it is
 * JapanesePresampPhonemizer ("JA VCV & CVVC", which picks VCV / CVVC / CV from the bank) and id is a JA one.
 */
export function ouPhonemizerFits(cls, id) {
  const m = mapPhonemizerName(cls);
  if (!m || !id) return false;
  if (m === String(id)) return true;
  return /presamp/i.test(String(cls)) && /^ja-/.test(m) && /^ja-/.test(String(id));
}

const findVoice = (bankId, options) => (Array.isArray(options?.voices) ? options.voices.find((v) => v && v.id === bankId) || null : null);

/**
 * Whether the singer / phonemizer kept from an imported .ustx (voice.ustxSinger / ustxPhonemizer) still belong to
 * the track's voicebank: the bank they were imported with (voice.ustxBankId) is still the track's. Older projects
 * without that tag: the bank the singer name resolves to. A singer that was not installed (the track fell back to
 * the default voice) stays valid while that fallback is kept, so its name is still exported.
 */
export function ustxPassthroughValid(voice, options = {}) {
  if (!voice || typeof voice !== 'object') return false;
  const cur = String(voice.bankId ?? '');
  if (voice.ustxBankId != null && voice.ustxBankId !== '') return String(voice.ustxBankId) === cur;
  return resolveBankId(voice.ustxSinger ? String(voice.ustxSinger) : '', options) === cur;
}

/**
 * voice.phonemizer for an imported OpenUtau track phonemizer class on a UTAU bank: the matching Cantora id when
 * it differs from what the bank uses by default, else null ('auto'). The Default Phonemizer stays 'auto', so a CV
 * bank keeps its normal default.
 */
function phonemizerFromUstx(cls, bankId, options, language) {
  if (!cls) return null;
  const bank = findVoice(bankId, options);
  if (!isUtauBank(bankId, bank)) return null;
  const id = mapPhonemizerName(cls);
  if (!id || id === 'generic') return null;
  let def = null;
  try {
    def = resolvePhonemizer({ phonemizer: 'auto', language }, bank, null, language);
  } catch {
    def = null;
  }
  return def && ouPhonemizerFits(cls, def) ? null : id;
}

/**
 * OpenUtau phonemizer class for a track. UTAU banks: the phonemizer Cantora sings with (voice.phonemizer, else the
 * bank's default), written as the imported class while it still fits, else the bank's own character.yaml class
 * when it fits, else OpenUtau's built-in class for it, else the Default Phonemizer. Other voices: the imported
 * class while the track keeps its imported voice, else the Default Phonemizer.
 */
export function trackPhonemizerClass(track, options = {}) {
  const voice = track?.voice || {};
  const bankId = String(voice.bankId || '');
  const bank = findVoice(bankId, options);
  const pass = voice.ustxPhonemizer && ustxPassthroughValid(voice, options) ? String(voice.ustxPhonemizer) : '';
  if (!isUtauBank(bankId, bank)) return pass || OU_DEFAULT_PHONEMIZER;
  const own = typeof voice.phonemizer === 'string' && voice.phonemizer && voice.phonemizer !== 'auto' ? mapPhonemizerName(voice.phonemizer) : null;
  let id = null;
  if (bank) {
    try {
      id = resolvePhonemizer(voice, bank, null, voice.language);
    } catch {
      id = own;
    }
  } else id = own;
  if (!id) return pass || OU_DEFAULT_PHONEMIZER; // the bank is not loaded and the track follows it: as in the file
  if (pass && ouPhonemizerFits(pass, id)) return pass;
  const own2 = bank?.utau?.openUtauPhonemizer ? String(bank.utau.openUtauPhonemizer) : '';
  if (own2 && ouPhonemizerFits(own2, id)) return own2;
  return OU_PHONEMIZER_CLASS[id] || OU_DEFAULT_PHONEMIZER;
}

/**
 * OpenUtau per-note phonemizer class of a note (Note Properties "Phonemizer"), or null when the note follows the
 * track: the imported class (note.ustx.phonemizer) while it matches note.phonemizer, else OpenUtau's class for
 * note.phonemizer. An imported class Cantora cannot map (a plugin) is kept as it is.
 */
export function notePhonemizerClass(note) {
  const raw = typeof note?.phonemizer === 'string' ? note.phonemizer.trim() : '';
  const own = raw && raw !== 'auto' && raw !== 'inherit' && raw !== 'default' ? raw : '';
  const kept = note?.ustx?.phonemizer ? String(note.ustx.phonemizer) : '';
  const keptId = kept ? mapPhonemizerName(kept) : null;
  if (!own) return kept && !keptId ? kept : null;
  const id = mapPhonemizerName(own);
  if (!id) return kept && !keptId ? kept : null;
  if (kept && ouPhonemizerFits(kept, id)) return kept;
  return OU_PHONEMIZER_CLASS[id] || null;
}

// OpenUtau curve abbr -> [Cantora curve id, scale]
const OU_CURVES = {
  dyn: ['dyn', 0.1], pitd: ['pitd', 1], genc: ['gen', 1], brec: ['bre', 1], tenc: ['tenc', 1], voic: ['voic', 1],
  shfc: ['shft', 1], opec: ['mouth', 1], vibe: ['vibe', 1], volc: ['vol', 1],
};
const CANTORA_TO_OU = { dyn: 'dyn', pitd: 'pitd', gen: 'genc', bre: 'brec', tenc: 'tenc', voic: 'voic', shft: 'shfc', mouth: 'opec', vibe: 'vibe', vol: 'volc' };

const D = (name, abbr, type, min, max, def, flag = '') => ({ name, abbr, type, min, max, default_value: def, is_flag: !!flag, flag });
/** OpenUtau default expression descriptors (Ustx.AddDefaultExpressions). */
const DEFAULT_EXPRESSIONS = [
  D('dynamics (curve)', 'dyn', 'Curve', -240, 120, 0),
  D('pitch deviation (curve)', 'pitd', 'Curve', -1200, 1200, 0),
  { ...D('voice color', 'clr', 'Options', 0, -1, 0), options: [] },
  { ...D('resampler engine', 'eng', 'Options', 0, 1, 0), options: ['', 'worldline'] },
  D('velocity', 'vel', 'Numerical', 0, 200, 100),
  D('volume', 'vol', 'Numerical', 0, 200, 100),
  D('attack', 'atk', 'Numerical', 0, 200, 100),
  D('decay', 'dec', 'Numerical', 0, 100, 0),
  D('gender', 'gen', 'Numerical', -100, 100, 0, 'g'),
  D('gender (curve)', 'genc', 'Curve', -100, 100, 0),
  D('breath', 'bre', 'Numerical', 0, 100, 0, 'B'),
  D('breathiness (curve)', 'brec', 'Curve', -100, 100, 0),
  D('lowpass', 'lpf', 'Numerical', 0, 100, 0, 'H'),
  D('normalize', 'norm', 'Numerical', 0, 100, 86, 'P'),
  D('modulation', 'mod', 'Numerical', 0, 100, 0),
  D('alternate', 'alt', 'Numerical', 0, 16, 0),
  D('tone shift', 'shft', 'Numerical', -36, 36, 0),
  D('tone shift (curve)', 'shfc', 'Curve', -1200, 1200, 0),
  D('tension (curve)', 'tenc', 'Curve', -100, 100, 0),
  D('voicing (curve)', 'voic', 'Curve', 0, 100, 100),
];
const CUSTOM_EXPRESSIONS = {
  opec: D('mouth opening (curve)', 'opec', 'Curve', -100, 100, 0),
  vibe: D('vibrato envelope (curve)', 'vibe', 'Curve', 0, 200, 100),
  volc: D('volume (curve)', 'volc', 'Curve', 0, 200, 100),
};
/** OpenUtau's flag expressions by resampler flag letter (UST Flags: g -> gen, B -> bre, H -> lpf, P -> norm). */
export const OU_FLAG_ABBRS = Object.freeze(Object.fromEntries(DEFAULT_EXPRESSIONS.filter((d) => d.is_flag && d.flag).map((d) => [d.flag, d.abbr])));
/** project.expressions entry (Cantora shape) of one of OpenUtau's default expressions, or null. */
export function ouDefaultExpression(abbr) {
  const d = DEFAULT_EXPRESSIONS.find((x) => x.abbr === abbr);
  return d ? expressionFromUstx(d.abbr, d) : null;
}
const NOTE_EXP_DEFAULTS = { vel: 100, vol: 100, atk: 100, dec: 0, mod: 0 };
const DEFAULT_POINTS = () => [{ x: -40, y: 0, shape: 'io' }, { x: 40, y: 0, shape: 'io' }];
/** OpenUtau pitch point shapes: ease in/out, linear, ease in, ease out, smooth. */
const SHAPES = new Set(['io', 'l', 'i', 'o', 'sp']);
const OU_DEFAULT_ABBRS = new Set(DEFAULT_EXPRESSIONS.map((d) => d.abbr));

/** OpenUtau UPhonemeOverride keys -> Note.phonemeOverrides keys ('offset' is mapped to phonemeOffsets). */
const OV_KEYS = [
  ['phoneme', 'alias'],
  ['preutter_delta', 'preutterDelta'],
  ['overlap_delta', 'overlapDelta'],
  ['attack_time_delta', 'attackDelta'],
  ['release_time_delta', 'releaseDelta'],
];
const OV_DELTAS = OV_KEYS.slice(1);

/** OpenUtau expression selector defaults (UProject.expSelectors, 10 slots since ustx 0.7). */
export const OU_EXP_SELECTORS = Object.freeze(['dyn', 'pitd', 'clr', 'eng', 'vel', 'vol', 'atk', 'dec', 'gen', 'bre']);
/**
 * Cantora's parameter-panel default slots, read from the panel's own model (src/ui/params/params-model.js
 * DEFAULT_SLOTS, pure data) so a slot that still shows its default maps back to OpenUtau's default selector.
 */
export const CANTORA_DEFAULT_SLOTS = Object.freeze(
  Array.isArray(paramsModel.DEFAULT_SLOTS) && paramsModel.DEFAULT_SLOTS.length === OU_EXP_SELECTORS.length
    ? paramsModel.DEFAULT_SLOTS.map(String)
    : ['dyn', 'pitd', 'tenc', 'voic', 'exp:vel', 'exp:vol', 'exp:atk', 'exp:dec', 'gen', 'bre'],
);
/** The panel's voice colour lane (OpenUtau clr), or null when the panel has none. */
const CLR_LANE = typeof paramsModel.CLR_PARAM?.key === 'string' ? paramsModel.CLR_PARAM.key : CANTORA_DEFAULT_SLOTS.includes('exp:clr') ? 'exp:clr' : null;
// Numerical OpenUtau flags without a lane of their own: the matching curve lane stands in (params slots 9 / 10).
const OU_LANE_STANDINS = { gen: 'gen', bre: 'bre', shft: 'shft' };

/** Parameter-panel lane key for an OpenUtau expression abbreviation (null when Cantora has no lane for it). */
export function laneForOuAbbr(abbr) {
  const a = String(abbr ?? '');
  if (OU_CURVES[a]) return OU_CURVES[a][0];
  if (a in NOTE_EXP_DEFAULTS) return `exp:${a}`;
  if (a === 'clr' && CLR_LANE) return CLR_LANE;
  return OU_LANE_STANDINS[a] || null;
}

/**
 * Ten parameter-panel slots from lane keys that may be missing (null: an OpenUtau selector without a Cantora lane,
 * e.g. clr / eng). A missing slot gets Cantora's default lane for that slot, or, when another slot already shows
 * that lane, the first default lane no slot shows. Returns { slots, standIns: { [slot index]: lane } } (only the
 * slots that did not get their own default lane).
 */
export function slotsWithStandIns(lanes) {
  const list = CANTORA_DEFAULT_SLOTS.map((_, i) => (lanes?.[i] != null && String(lanes[i]) ? String(lanes[i]) : null));
  const used = new Set(list.filter(Boolean));
  const standIns = {};
  const slots = list.map((lane, i) => {
    if (lane) return lane;
    let s = CANTORA_DEFAULT_SLOTS[i];
    if (used.has(s)) {
      s = CANTORA_DEFAULT_SLOTS.find((d) => !used.has(d)) || s;
      standIns[i] = s;
    }
    used.add(s);
    return s;
  });
  return { slots, standIns };
}

/**
 * Older projects kept the parameter-panel slots in meta.paramSlots (written from the user's own setting on save,
 * and by the .ustx importer with null for clr / eng): move them to project.expSelectors (unless the project has
 * its own already) and drop meta.paramSlots. Mutates and returns the project.
 */
export function migrateLegacyParamSlots(project) {
  const meta = project?.meta;
  if (!meta || typeof meta !== 'object' || !('paramSlots' in meta)) return project;
  const legacy = meta.paramSlots;
  if (!Array.isArray(project.expSelectors) && Array.isArray(legacy) && legacy.length) {
    const { slots, standIns } = slotsWithStandIns(legacy.slice(0, CANTORA_DEFAULT_SLOTS.length));
    project.expSelectors = slots;
    if (meta.ustx && typeof meta.ustx === 'object' && Array.isArray(meta.ustx.expSelectors) && !meta.ustx.standIns && Object.keys(standIns).length) {
      meta.ustx.standIns = standIns;
    }
  }
  delete meta.paramSlots;
  return project;
}

/** OpenUtau expression abbreviation for a parameter-panel lane key (null when OpenUtau has none). */
export function ouAbbrForLane(lane) {
  const k = String(lane ?? '');
  if (CLR_LANE && k === CLR_LANE) return 'clr';
  if (k.startsWith('exp:')) {
    const id = k.slice(4);
    return id in NOTE_EXP_DEFAULTS ? id : null;
  }
  return CANTORA_TO_OU[k] || null;
}

const camel = (k) => String(k).replace(/_([a-z0-9])/g, (m, c) => c.toUpperCase());

/** OpenUtau mix_fx (Track Polish, snake_case keys) -> track.fx (camelCase keys, played by src/audio/fx.js). */
export function fxFromUstx(mixFx) {
  if (!mixFx || typeof mixFx !== 'object' || Array.isArray(mixFx)) return null;
  const out = {};
  for (const [k, v] of Object.entries(mixFx)) {
    if (v === null || v === undefined || typeof v === 'object') continue;
    out[camel(k)] = v;
  }
  return Object.keys(out).length ? out : null;
}

/** The OpenUtau Track Polish keys of mix_fx (docs/research/file-formats.md, Track table). */
export const OU_MIX_FX_KEYS = Object.freeze([
  'enabled', 'eq_enabled', 'comp_enabled', 'reverb_enabled', 'eq_preset', 'comp_preset', 'reverb_preset', 'eq_low_db',
  'eq_mid_freq', 'eq_mid_db', 'eq_high_db', 'comp_threshold_db', 'comp_ratio', 'comp_makeup_db', 'reverb_size',
  'reverb_damp', 'reverb_wet', 'reverb_pre_delay_ms',
]);

/**
 * track.fx -> OpenUtau mix_fx (snake_case keys). The Synthesizer V 2 additions Cantora plays (comp_attack_ms,
 * eq_peak2_* / eq_peak3_*, room_*) are written into mix_fx too: OpenUtau's loader ignores keys it does not know
 * (YamlDotNet IgnoreUnmatchedProperties, file-formats.md §1.1), and fxFromUstx reads them back, so a .ustx round
 * trip through Cantora keeps them. OpenUtau itself drops them when it saves the file again.
 */
export function fxToUstx(fx) {
  if (!fx || typeof fx !== 'object' || Array.isArray(fx)) return null;
  const entries = [];
  for (const [k, v] of Object.entries(fx)) {
    if (v === null || v === undefined || typeof v === 'object' || typeof v === 'function') continue;
    entries.push([snake(k), typeof v === 'number' ? roundTo(v, 6) : v]);
  }
  // OpenUtau's own keys first, in its order; the Cantora / SV2 additions after them
  const rank = (k) => {
    const i = OU_MIX_FX_KEYS.indexOf(k);
    return i < 0 ? OU_MIX_FX_KEYS.length : i;
  };
  entries.sort((a, b) => rank(a[0]) - rank(b[0]));
  const out = Object.fromEntries(entries);
  return entries.length ? out : null;
}

/** One OpenUtau phoneme override -> { model: Note.phonemeOverrides entry | null, extra: unknown keys | null }. */
function overrideFromUstx(o, index) {
  const model = { index };
  if (o.phoneme != null && String(o.phoneme) !== '') model.alias = String(o.phoneme);
  for (const [k, ck] of OV_DELTAS) if (o[k] != null && num(o[k], 0) !== 0) model[ck] = roundTo(num(o[k], 0), 4);
  const extra = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === 'index' || k === 'offset' || v == null || OV_KEYS.some(([ok]) => ok === k)) continue;
    extra[k] = plainCopy(v);
  }
  return { model: Object.keys(model).length > 1 ? model : null, extra: Object.keys(extra).length ? { index, ...extra } : null };
}

/** OpenUtau UExpressionDescriptor -> project.expressions entry. */
function expressionFromUstx(abbr, d) {
  const t = String(d?.type ?? 'Numerical').toLowerCase();
  const type = t === 'curve' || t === 'options' ? t : 'numerical';
  const r = { abbr, name: String(d?.name ?? abbr), type, min: num(d?.min, 0), max: num(d?.max, 100), def: num(d?.default_value, 0) };
  r.flag = d?.flag != null ? String(d.flag) : '';
  if (d?.is_flag) r.isFlag = true;
  if (Array.isArray(d?.options)) r.options = d.options.map((x) => String(x ?? ''));
  if (d?.skip_output_if_default) r.skipIfDefault = true;
  return r;
}

/** project.expressions entry -> OpenUtau UExpressionDescriptor. */
function expressionToUstx(e) {
  const type = e.type === 'curve' ? 'Curve' : e.type === 'options' ? 'Options' : 'Numerical';
  const flag = e.flag != null ? String(e.flag) : '';
  const d = {
    name: String(e.name || e.abbr), abbr: String(e.abbr), type, min: num(e.min, 0), max: num(e.max, 100),
    default_value: num(e.def, 0), is_flag: e.isFlag != null ? !!e.isFlag : !!flag, flag,
  };
  if (type === 'Options') d.options = Array.isArray(e.options) ? e.options.map((x) => String(x ?? '')) : [];
  if (e.skipIfDefault) d.skip_output_if_default = true;
  return d;
}

// ---- per-track expression defaults (OpenUtau track_expressions <-> Track.expressions)

/** Keys of a track descriptor's custom default (file-formats.md §1.3.1: spelling unverified, both are read). */
const CUSTOM_DEFAULT_KEYS = ['_custom_default_value', 'custom_default_value'];
/** OpenUtau's key order of an expression descriptor. */
const DESCRIPTOR_ORDER = ['name', 'abbr', 'type', 'min', 'max', 'default_value', '_custom_default_value', 'custom_default_value', 'is_flag', 'flag', 'options', 'skip_output_if_default'];

function customDefaultOf(d) {
  for (const k of CUSTOM_DEFAULT_KEYS) {
    const v = num(d?.[k], NaN);
    if (d?.[k] != null && Number.isFinite(v)) return v;
  }
  return NaN;
}

/**
 * [Track.expressions key, scale (cantora = openutau * scale)] of an OpenUtau expression abbreviation, or null when
 * Cantora keeps no track default for it: voice colour / resampler engine, and numerical flags that share their
 * name with a Cantora curve (gen / bre / shft; they stay in the file's track_expressions as they are).
 * type: the descriptor's OpenUtau type (Numerical / Options / Curve).
 */
export function trackExpressionKey(abbr, type) {
  const a = String(abbr ?? '');
  const t = String(type ?? '').toLowerCase();
  if (!a || a === 'clr' || a === 'eng') return null;
  if (OU_CURVES[a]) return !t || t === 'curve' ? [OU_CURVES[a][0], OU_CURVES[a][1]] : null;
  if (a in NOTE_EXP_DEFAULTS) return [a, 1];
  if (CURVE_MAP[a]) return null;
  return [a, 1];
}

/** OpenUtau track_expressions (descriptors with a custom default) -> Track.expressions ({ [key]: { def } }), or null. */
export function trackExpressionsFromUstx(list) {
  const out = {};
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || typeof d !== 'object' || d.abbr == null) continue;
    const v = customDefaultOf(d);
    const k = Number.isFinite(v) ? trackExpressionKey(d.abbr, d.type) : null;
    if (k) out[k[0]] = { def: roundTo(v * k[1], 6) };
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The track_expressions list kept for the round trip (track.ustx.track_expressions): a copy without the custom
 * defaults Track.expressions holds (so a default cleared in Cantora does not come back).
 */
export function keptTrackExpressions(list) {
  return (Array.isArray(list) ? list : []).filter((d) => d && typeof d === 'object').map((d) => {
    const r = plainCopy(d);
    if (trackExpressionKey(d.abbr, d.type)) for (const k of CUSTOM_DEFAULT_KEYS) delete r[k];
    return r;
  });
}

/**
 * Track.expressions -> OpenUtau track_expressions. keep: the imported list (kept descriptor by descriptor, its
 * custom defaults rewritten from the track: a cleared override loses its custom default); an override without
 * a descriptor there gets a copy of the project's (descriptorFor(abbr) -> OpenUtau descriptor | null).
 */
function trackExpressionsToUstx(track, keep, descriptorFor) {
  const list = (Array.isArray(keep) ? keep : []).filter((d) => d && typeof d === 'object').map((d) => ({ ...d }));
  const ov = track?.expressions && typeof track.expressions === 'object' && !Array.isArray(track.expressions) ? track.expressions : {};
  const defOf = (key) => num(ov[key]?.def, NaN);
  const spelling = list.some((d) => 'custom_default_value' in d && !('_custom_default_value' in d)) ? 'custom_default_value' : '_custom_default_value';
  const done = new Set();
  for (const d of list) {
    const k = trackExpressionKey(d.abbr, d.type);
    if (!k) continue; // not modeled: as in the file
    for (const key of CUSTOM_DEFAULT_KEYS) delete d[key];
    const def = defOf(k[0]);
    if (Number.isFinite(def) && !done.has(k[0])) {
      d[spelling] = roundTo(def / k[1], 6);
      done.add(k[0]);
    }
  }
  for (const key of Object.keys(ov)) {
    const def = defOf(key);
    if (done.has(key) || !Number.isFinite(def)) continue;
    // the OpenUtau expression this key stands for: a note expression, an OpenUtau curve, or a project expression
    const candidates = [key in NOTE_EXP_DEFAULTS ? key : null, CANTORA_TO_OU[key] || null, key].filter(Boolean);
    for (const abbr of candidates) {
      const desc = descriptorFor(abbr);
      const k = desc ? trackExpressionKey(abbr, desc.type) : null;
      if (!k || k[0] !== key) continue;
      list.push({ ...desc, [spelling]: roundTo(def / k[1], 6) });
      done.add(key);
      break;
    }
  }
  return list.map((d) => {
    const r = {};
    for (const k of DESCRIPTOR_ORDER) if (d[k] !== undefined) r[k] = d[k];
    for (const [k, v] of Object.entries(d)) if (!(k in r)) r[k] = v;
    return r;
  });
}

/**
 * OpenUtau wave-part fade handles (fadein / fadeout, ticks from the part's start / end) -> AudioPart fadeInMs /
 * fadeOutMs (ms) under a tempo map. Zero / missing handles give 0.
 */
export function fadesToMs(tm, position, duration, fadein, fadeout) {
  const end = position + Math.max(0, num(duration, 0));
  const fi = Math.min(Math.max(0, num(fadein, 0)), end - position);
  const fo = Math.min(Math.max(0, num(fadeout, 0)), end - position);
  return {
    fadeInMs: fi > 0 ? roundTo(tm.tickToMs(position + fi) - tm.tickToMs(position), 3) : 0,
    fadeOutMs: fo > 0 ? roundTo(tm.tickToMs(end) - tm.tickToMs(end - fo), 3) : 0,
  };
}

/** AudioPart fadeInMs / fadeOutMs -> OpenUtau fadein / fadeout ticks (at least 1 tick for a set fade, else 0). */
export function fadesToTicks(tm, position, duration, fadeInMs, fadeOutMs) {
  const end = position + Math.max(0, Math.round(num(duration, 0)));
  const out = { fadein: 0, fadeout: 0 };
  if (num(fadeInMs, 0) > 0) out.fadein = Math.max(1, Math.round(tm.msToTick(tm.tickToMs(position) + num(fadeInMs, 0)) - position));
  if (num(fadeOutMs, 0) > 0) out.fadeout = Math.max(1, Math.round(end - tm.msToTick(tm.tickToMs(end) - num(fadeOutMs, 0))));
  return out;
}

/**
 * Older .cantora files kept OpenUtau data opaque (note.ustx.exps / note.ustx.overrides, track.ustx.mix_fx,
 * audio part.ustx.fadein / fadeout in ticks, custom defaults in track.ustx.track_expressions): move it to
 * Note.phonemeExps / Note.phonemeOverrides, Track.fx, AudioPart.fadeInMs / fadeOutMs and Track.expressions.
 * Mutates and returns the project.
 */
export function migrateUstxExtras(project) {
  let tm = null;
  for (const t of project?.tracks || []) {
    if (!t || typeof t !== 'object') continue;
    if (t.ustx && typeof t.ustx === 'object' && 'mix_fx' in t.ustx) {
      if (!t.fx) {
        const fx = fxFromUstx(t.ustx.mix_fx);
        if (fx) t.fx = fx;
      }
      delete t.ustx.mix_fx;
    }
    // custom defaults in the kept track_expressions (files imported before Track.expressions existed)
    if (t.ustx && typeof t.ustx === 'object' && Array.isArray(t.ustx.track_expressions)) {
      const ex = trackExpressionsFromUstx(t.ustx.track_expressions);
      if (ex) {
        const own = t.expressions && typeof t.expressions === 'object' && !Array.isArray(t.expressions) ? t.expressions : {};
        t.expressions = { ...ex, ...own };
        t.ustx.track_expressions = keptTrackExpressions(t.ustx.track_expressions);
      }
    }
    for (const part of t.parts || []) {
      const pu = part?.type === 'audio' ? part.ustx : null;
      if (pu && typeof pu === 'object' && ('fadein' in pu || 'fadeout' in pu)) {
        tm = tm || new TempoMap(project);
        const position = Math.max(0, num(part.position, 0));
        const f = fadesToMs(tm, position, part.duration, pu.fadein, pu.fadeout);
        if (!(num(part.fadeInMs, 0) > 0) && f.fadeInMs) part.fadeInMs = f.fadeInMs;
        if (!(num(part.fadeOutMs, 0) > 0) && f.fadeOutMs) part.fadeOutMs = f.fadeOutMs;
        delete pu.fadein;
        delete pu.fadeout;
        if (!Object.keys(pu).length) delete part.ustx;
        continue;
      }
      for (const n of part?.notes || []) {
        const u = n?.ustx;
        if (!u || typeof u !== 'object') continue;
        if (Array.isArray(u.exps)) {
          if (!n.phonemeExps) {
            const list = u.exps.filter((e) => e && e.abbr != null).map((e) => ({ index: Math.max(0, Math.round(num(e.index, 0))), abbr: String(e.abbr), value: num(e.value, 0) }));
            n.phonemeExps = normalizePhonemeExps(list);
          }
          delete u.exps;
        }
        if (Array.isArray(u.overrides)) {
          const models = [];
          const extras = [];
          for (const o of u.overrides) {
            if (!o || typeof o !== 'object') continue;
            const r = overrideFromUstx(o, Math.max(0, Math.round(num(o.index, 0))));
            if (r.model) models.push(r.model);
            if (r.extra) extras.push(r.extra);
          }
          if (!n.phonemeOverrides) n.phonemeOverrides = normalizePhonemeOverrides(models);
          if (extras.length) u.overrides = extras;
          else delete u.overrides;
        }
        if (!Object.keys(u).length) delete n.ustx;
      }
    }
  }
  return project;
}

function parseVersion(s) {
  const m = /(\d+)(?:\.(\d+))?/.exec(String(s ?? ''));
  return m ? [Number(m[1]), Number(m[2] || 0)] : [0, 0];
}
const verLt = (v, major, minor) => v[0] < major || (v[0] === major && v[1] < minor);

const snake = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
function snakeKeys(v) {
  if (Array.isArray(v)) return v.map(snakeKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [snake(k), snakeKeys(x)]));
  return v;
}

/** Split "ka [k a]" into lyric + phonetic hint. Pure "[k a]" stays a raw-phoneme lyric. */
function splitHint(lyric) {
  const m = /^(.*?)\s*\[(.*)\]\s*$/.exec(lyric);
  if (!m || !m[1].trim()) return { lyric, phonemes: null };
  return { lyric: m[1].trim(), phonemes: m[2].trim() || null };
}

/**
 * Parse a .ustx file into a Project.
 * options: { voices?: VoiceBank[], defaultBankId?, languages?: string[], warnings?: string[] }
 */
export function parse(input, options = {}) {
  const text = decodeText(input);
  let y;
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) y = snakeKeys(JSON.parse(trimmed)); // very old JSON ustx
  else y = parseYaml(text);
  if (!y || typeof y !== 'object' || Array.isArray(y)) throw new Error('This is not an OpenUtau project (.ustx).');
  const rawVer = /^ustx_version:\s*['"]?([0-9.]+)/m.exec(text)?.[1] ?? y.ustx_version;
  const ver = parseVersion(rawVer);
  const p = emptyProject(String(y.name ?? 'New Project'));
  p.meta.comment = String(y.comment ?? '');
  p.meta.createdWith = 'OpenUtau';
  p.key = ((Math.round(num(y.key, 0)) % 12) + 12) % 12;

  const tempos = Array.isArray(y.tempos) && y.tempos.length ? y.tempos : [{ position: 0, bpm: y.bpm ?? 120 }];
  p.tempos = tempos
    .map((t) => ({ tick: Math.max(0, Math.round(num(t?.position, 0))), bpm: num(t?.bpm, 120) }))
    .filter((t) => t.bpm > 0)
    .sort((a, b) => a.tick - b.tick);
  if (!p.tempos.length) p.tempos = [{ tick: 0, bpm: 120 }];
  p.tempos[0].tick = 0;
  const sigs = Array.isArray(y.time_signatures) && y.time_signatures.length
    ? y.time_signatures
    : [{ bar_position: 0, beat_per_bar: y.beat_per_bar ?? 4, beat_unit: y.beat_unit ?? 4 }];
  p.timeSignatures = sigs
    .map((s) => ({ bar: Math.max(0, Math.round(num(s?.bar_position, 0))), beatPerBar: Math.max(1, Math.round(num(s?.beat_per_bar, 4))), beatUnit: Math.max(1, Math.round(num(s?.beat_unit, 4))) }))
    .sort((a, b) => a.bar - b.bar);
  p.timeSignatures[0].bar = 0;
  const tm = new TempoMap(p);

  const descriptors = y.expressions && typeof y.expressions === 'object' && !Array.isArray(y.expressions) ? y.expressions : {};
  /** Abbreviations of expressions the notes or curves use beyond the ones Cantora has fields for. */
  const usedAbbrs = new Set();
  const curveMap = (abbr) => {
    if (OU_CURVES[abbr]) return OU_CURVES[abbr];
    const d = descriptors[abbr];
    if (CURVE_MAP[abbr] && (!d || d.type === 'Curve')) {
      if (abbr === 'shft' && d && Math.abs(num(d.max, 1200)) <= 36) return ['shft', 100];
      return [abbr, 1];
    }
    return null;
  };

  const tracks = (Array.isArray(y.tracks) ? y.tracks : []).map((t, i) => makeTrack(t || {}, i, options));
  const ensureTrack = (no) => {
    const idx = Math.max(0, Math.round(num(no, 0)));
    while (tracks.length <= idx) tracks.push(makeTrack({}, tracks.length, options));
    return tracks[idx];
  };

  for (const vp of Array.isArray(y.voice_parts) ? y.voice_parts : []) {
    if (!vp) continue;
    const track = ensureTrack(vp.track_no);
    const colorNames = track.ustx?.voice_color_names || [];
    const part = createVoicePart({ name: String(vp.name ?? 'New Part'), position: Math.max(0, Math.round(num(vp.position, 0))), duration: Math.max(0, Math.round(num(vp.duration, 0))) });
    if (vp.comment) part.comment = String(vp.comment);
    for (const n of Array.isArray(vp.notes) ? vp.notes : []) {
      if (!n) continue;
      let lyric = String(n.lyric ?? 'a');
      if (verLt(ver, 0, 5) && lyric.startsWith('...')) lyric = `+${lyric.slice(3)}`;
      const hint = splitHint(lyric);
      const note = createNote({
        position: Math.round(num(n.position, 0)),
        duration: Math.max(10, Math.round(num(n.duration, 480))),
        tone: clamp(Math.round(num(n.tone, 60)), 0, 127),
        lyric: hint.lyric,
        phonemes: hint.phonemes,
        detune: num(n.tuning, 0),
      });
      const absTick = part.position + note.position;
      // pitch points
      const pts = Array.isArray(n.pitch?.data) ? n.pitch.data.filter((q) => q && typeof q === 'object') : [];
      if (pts.length) {
        note.pitch = {
          snapFirst: n.pitch.snap_first !== false,
          points: pts.map((q) => ({ x: roundTo(num(q?.x, 0), 4), y: roundTo(num(q?.y, 0) * 10, 4), shape: SHAPES.has(q?.shape) ? q.shape : 'io' })).sort((a, b) => a.x - b.x),
        };
      }
      // vibrato (length 0 = off)
      if (n.vibrato && typeof n.vibrato === 'object') {
        const v = n.vibrato;
        note.vibrato = {
          length: clamp(num(v.length, 0), 0, 100),
          period: clamp(num(v.period, 175), 5, 2000),
          depth: clamp(num(v.depth, 25), 0, 1200),
          in: clamp(num(v.in, 10), 0, 100),
          out: clamp(num(v.out, 10), 0, 100),
          shift: num(v.shift, 0),
          drift: num(v.drift, 0),
        };
        if (num(v.vol_link, 0)) note.vibrato.volLink = num(v.vol_link, 0);
      }
      // phoneme expressions: index 0 of the built-in ones -> note.exp, everything else -> note.phonemeExps
      const pexps = [];
      for (const e of Array.isArray(n.phoneme_expressions) ? n.phoneme_expressions : []) {
        if (!e || e.abbr == null) continue;
        let abbr = String(e.abbr);
        if (verLt(ver, 0, 4) && abbr === 'acc') abbr = 'atk';
        const idx = e.index == null ? 0 : Math.max(0, Math.round(num(e.index, 0)));
        const val = num(e.value, 0);
        if (idx === 0 && abbr in NOTE_EXP_DEFAULTS) note.exp[abbr] = val;
        else if (idx === 0 && abbr === 'clr') note.exp.clr = colorNames[Math.round(val)] ?? String(Math.round(val));
        else {
          pexps.push({ index: idx, abbr, value: val });
          usedAbbrs.add(abbr);
        }
      }
      if (pexps.length) note.phonemeExps = pexps;
      // phoneme overrides: offset (ticks) -> phonemeOffsets (ms); alias and timing deltas -> phonemeOverrides
      const overrides = [];
      const extraOv = [];
      for (const o of Array.isArray(n.phoneme_overrides) ? n.phoneme_overrides : []) {
        if (!o || typeof o !== 'object') continue;
        const idx = Math.max(0, Math.round(num(o.index, 0)));
        if (o.offset != null && num(o.offset, 0) !== 0) {
          const ms = tm.tickToMs(absTick + num(o.offset, 0)) - tm.tickToMs(absTick);
          const arr = note.phonemeOffsets || [];
          while (arr.length <= idx) arr.push(0);
          arr[idx] = roundTo(ms, 3);
          note.phonemeOffsets = arr;
        }
        const r = overrideFromUstx(o, idx);
        if (r.model) overrides.push(r.model);
        if (r.extra) extraOv.push(r.extra); // keys newer than this converter: kept for the round trip
      }
      if (overrides.length) note.phonemeOverrides = overrides;
      if (n.phonemizer) {
        // per-note phonemizer (Note Properties): the Cantora id the UTAU frontend reads (a per-note Default
        // Phonemizer is 'generic': raw aliases); the class is kept for the round trip
        const id = mapPhonemizerName(String(n.phonemizer));
        if (id) note.phonemizer = id;
      }
      if (extraOv.length || n.phonemizer) {
        note.ustx = {};
        if (extraOv.length) note.ustx.overrides = extraOv;
        if (n.phonemizer) note.ustx.phonemizer = String(n.phonemizer);
      }
      part.notes.push(note);
    }
    for (const c of Array.isArray(vp.curves) ? vp.curves : []) {
      if (!c || !Array.isArray(c.xs) || !Array.isArray(c.ys)) continue;
      const m = curveMap(String(c.abbr));
      if (!m) {
        const abbr = String(c.abbr);
        const d = descriptors[abbr];
        if (d && typeof d === 'object' && String(d.type ?? '').toLowerCase() === 'curve' && !CURVE_MAP[abbr]) {
          // a project / renderer expression curve (OpenUtau Project ▸ Expressions): kept under its abbreviation
          const lo = Math.min(num(d.min, -Infinity), num(d.max, Infinity));
          const hi = Math.max(num(d.min, -Infinity), num(d.max, Infinity));
          const cc = cleanCurve(c.xs.map((x) => num(x, NaN)), c.ys.map((v) => clamp(roundTo(num(v, 0), 4), lo, hi)));
          if (cc.xs.length) {
            part.curves[abbr] = cc;
            usedAbbrs.add(abbr);
          }
          continue;
        }
        warn(options, `Curve "${c.abbr}" is not supported and was skipped.`);
        continue;
      }
      const [cid, scale] = m;
      const desc = CURVE_MAP[cid];
      const ys = c.ys.map((v) => {
        const x = num(v, 0);
        if (cid === 'dyn' && x <= -240) return desc.min;
        return clamp(roundTo(x * scale, 4), desc.min, desc.max);
      });
      const cc = cleanCurve(c.xs.map((x) => num(x, NaN)), ys);
      if (cc.xs.length) part.curves[cid] = cc;
    }
    finishPart(part);
    track.parts.push(part);
  }

  for (const wp of Array.isArray(y.wave_parts) ? y.wave_parts : []) {
    if (!wp) continue;
    const track = ensureTrack(wp.track_no);
    const position = Math.max(0, Math.round(num(wp.position, 0)));
    const fileDurationMs = Math.max(0, num(wp.file_duration_ms, 0));
    const skip = Math.max(0, num(wp.skip, 0));
    const trim = Math.max(0, num(wp.trim, 0));
    const fileTicks = tm.msToTick(tm.tickToMs(position) + fileDurationMs) - position;
    const rel = String(wp.relative_path ?? '');
    const part = createAudioPart({
      name: String(wp.name ?? basename(rel) ?? 'Audio'),
      position,
      duration: Math.max(1, Math.round(fileTicks - skip - trim) || 1),
      fileName: basename(rel),
      relativePath: rel,
      fileDurationMs,
      skipMs: roundTo(tm.tickToMs(position + skip) - tm.tickToMs(position), 3),
    });
    // fade handles (ticks in the file) -> AudioPart.fadeInMs / fadeOutMs (played by the player and the mixdown)
    const fades = fadesToMs(tm, position, part.duration, wp.fadein, wp.fadeout);
    if (fades.fadeInMs) part.fadeInMs = fades.fadeInMs;
    if (fades.fadeOutMs) part.fadeOutMs = fades.fadeOutMs;
    track.parts.push(part);
  }

  for (const t of tracks) t.parts.sort((a, b) => a.position - b.position);
  p.tracks = tracks;

  // Project expressions (OpenUtau Project ▸ Expressions): every descriptor Cantora has no built-in field for,
  // except OpenUtau's defaults that nothing uses (export writes those anyway).
  for (const [abbr, d] of Object.entries(descriptors)) {
    if (!d || typeof d !== 'object' || !abbr) continue;
    if (abbr in NOTE_EXP_DEFAULTS || abbr === 'clr' || curveMap(abbr)) continue;
    if (OU_DEFAULT_ABBRS.has(abbr) && !usedAbbrs.has(abbr)) continue;
    p.expressions.push(expressionFromUstx(abbr, d));
  }

  // Expression selector slots (Alt+1 … Alt+0) are saved in the project, as in OpenUtau.
  if (Array.isArray(y.exp_selectors)) {
    const raw = OU_EXP_SELECTORS.map((def, i) => (y.exp_selectors[i] != null && String(y.exp_selectors[i]) ? String(y.exp_selectors[i]) : def));
    const slot = (v, def) => {
      const i = num(v, NaN);
      return Number.isInteger(i) && i >= 0 && i < raw.length ? i : def;
    };
    // project.expSelectors (the parameter panel prefers it over the user's own slots); OpenUtau-only selectors
    // (clr / eng …) get a stand-in lane that no other slot shows, remembered so export writes the file's back
    const { slots, standIns } = slotsWithStandIns(raw.map((a) => laneForOuAbbr(a)));
    p.expSelectors = slots;
    p.meta.ustx = { expSelectors: raw, expPrimary: slot(y.exp_primary, 0), expSecondary: slot(y.exp_secondary, 1), ...(Object.keys(standIns).length ? { standIns } : {}) };
  }
  return normalizeProject(p);
}

function makeTrack(t, index, options) {
  const singer = t.singer != null ? String(t.singer) : '';
  const phonemizer = t.phonemizer != null ? String(t.phonemizer) : '';
  const colorName = t.track_color != null ? String(t.track_color) : '';
  const bankId = resolveBankId(singer, options);
  const language = languageFromText(phonemizer, options.languages);
  // the track's phonemizer class -> voice.phonemizer (what Cantora sings with); the class itself is kept for the
  // round trip, tagged with the bank it belongs to (ustxPassthroughValid)
  const ph = phonemizerFromUstx(phonemizer, bankId, options, language);
  const track = createTrack({
    name: String(t.track_name ?? `Track${index + 1}`),
    color: OU_COLORS[colorName] || trackColor(index),
    mute: !!t.mute,
    solo: !!t.solo,
    volume: trackVolume(num(t.volume, 0)),
    pan: clamp(num(t.pan, 0) / 100, -1, 1),
    voice: {
      bankId,
      language,
      ...(ph ? { phonemizer: ph } : {}),
      ...(singer ? { ustxSinger: singer } : {}),
      ...(phonemizer ? { ustxPhonemizer: phonemizer } : {}),
      ...(singer || phonemizer ? { ustxBankId: bankId } : {}),
    },
  }, index);
  const fx = fxFromUstx(t.mix_fx); // Track Polish -> track.fx (played by src/audio/fx.js)
  if (fx) track.fx = fx;
  // per-track expression defaults (Expressions dialog "Track" overrides); the descriptors themselves are kept below
  const ex = trackExpressionsFromUstx(t.track_expressions);
  if (ex) track.expressions = ex;
  const keep = {};
  for (const k of ['renderer_settings', 'track_color', 'voice_color_names', 'track_expressions', 'expression_graph']) {
    if (t[k] != null) keep[k] = k === 'track_expressions' && Array.isArray(t[k]) ? keptTrackExpressions(t[k]) : plainCopy(t[k]);
  }
  if (Object.keys(keep).length) track.ustx = keep;
  return track;
}

// ---------------------------------------------------------------- export

function ouLyric(n) {
  let lyric = String(n.lyric ?? '');
  if (lyric === '-' || lyric === '+~') lyric = '+~';
  else if (/^\.[^.\s]/.test(lyric)) lyric = `[${lyric.slice(1).trim()}]`; // SynthV ".k a" -> OpenUtau "[k a]"
  else if (!isExtensionLyric(lyric) && n.phonemes && !/^\[.*\]$/.test(lyric) && !lyric.startsWith('.')) lyric = `${lyric} [${n.phonemes}]`;
  return lyric || 'a';
}

/**
 * phoneme_expressions of a note. customExps: the project's numerical / options expressions (project.expressions
 * without curves and Cantora's built-in note expressions); a note-level value of one of them (note.exp[abbr], set
 * in the parameter panel or from UST flags) is written at index 0 unless the note has its own index-0 value.
 * trackDefaults: the track's expression default overrides ({ [abbr]: { def } }).
 */
function noteExpressions(n, colorNames, customExps = [], trackDefaults = null) {
  const out = [];
  const exp = n.exp || {};
  for (const abbr of ['vel', 'vol', 'atk', 'dec', 'mod']) {
    const v = num(exp[abbr], NOTE_EXP_DEFAULTS[abbr]);
    if (v !== NOTE_EXP_DEFAULTS[abbr]) out.push({ index: 0, abbr, value: roundTo(v, 3) });
  }
  if (exp.clr) {
    const idx = colorNames.indexOf(exp.clr);
    const v = idx >= 0 ? idx : /^\d+$/.test(String(exp.clr)) ? Number(exp.clr) : -1;
    if (v > 0) out.push({ index: 0, abbr: 'clr', value: v });
  }
  // per-phoneme values (Note.phonemeExps; older .cantora files: note.ustx.exps)
  const list = Array.isArray(n.phonemeExps) ? n.phonemeExps : Array.isArray(n.ustx?.exps) ? n.ustx.exps : [];
  const seen = new Set(out.map((e) => `${e.index}\u0000${e.abbr}`));
  for (const e of list) {
    if (!e || e.abbr == null || !Number.isFinite(num(e.value, NaN))) continue;
    const index = Math.max(0, Math.round(num(e.index, 0)));
    const abbr = String(e.abbr);
    if (index === 0 && (abbr in NOTE_EXP_DEFAULTS || abbr === 'clr')) continue; // note.exp holds these
    const key = `${index}\u0000${abbr}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ index, abbr, value: roundTo(num(e.value, 0), 4) });
  }
  // note-level values of custom / flag expressions (note.exp[abbr]): OpenUtau keeps them at phoneme index 0
  for (const d of customExps) {
    const abbr = d.abbr;
    if (!(abbr in exp) || seen.has(`0\u0000${abbr}`)) continue;
    const v = num(exp[abbr], NaN);
    if (!Number.isFinite(v)) continue;
    const td = num(trackDefaults?.[abbr]?.def, NaN);
    const def = Number.isFinite(td) ? td : num(d.def, 0);
    if (v === def) continue;
    seen.add(`0\u0000${abbr}`);
    out.push({ index: 0, abbr, value: roundTo(v, 4) });
  }
  out.sort((a, b) => a.index - b.index || (a.abbr < b.abbr ? -1 : a.abbr > b.abbr ? 1 : 0));
  return out.map((e) => flow(e));
}

/** OpenUtau's key order of a phoneme override. */
const OV_ORDER = ['index', 'phoneme', 'offset', ...OV_DELTAS.map(([k]) => k)];

function phonemeOverrides(n, absTick, tm) {
  const map = new Map();
  const entry = (idx) => {
    if (!map.has(idx)) map.set(idx, { index: idx });
    return map.get(idx);
  };
  // keys this converter does not model (kept from the imported file; complete entries in older .cantora files)
  for (const o of n.ustx?.overrides || []) {
    if (!o || typeof o !== 'object') continue;
    const e = entry(Math.max(0, Math.round(num(o.index, 0))));
    for (const [k, v] of Object.entries(o)) if (k !== 'index' && v != null) e[k] = v;
  }
  // Note.phonemeOverrides: alias override and timing deltas (ms)
  for (const o of Array.isArray(n.phonemeOverrides) ? n.phonemeOverrides : []) {
    if (!o || typeof o !== 'object' || !Number.isFinite(num(o.index, NaN))) continue;
    const e = entry(Math.max(0, Math.round(num(o.index, 0))));
    if (typeof o.alias === 'string' && o.alias) e.phoneme = o.alias;
    for (const [k, ck] of OV_DELTAS) if (num(o[ck], 0)) e[k] = roundTo(num(o[ck], 0), 4);
  }
  (n.phonemeOffsets || []).forEach((ms, idx) => {
    if (!num(ms, 0)) return;
    const startMs = tm.tickToMs(absTick);
    const ticks = Math.round(tm.msToTick(startMs + num(ms, 0)) - absTick);
    if (!ticks) return;
    entry(idx).offset = ticks;
  });
  return [...map.values()]
    .filter((o) => Object.keys(o).length > 1)
    .sort((a, b) => a.index - b.index)
    .map((o) => {
      const r = {};
      for (const k of OV_ORDER) if (o[k] !== undefined) r[k] = o[k];
      for (const [k, v] of Object.entries(o)) if (!(k in r)) r[k] = v;
      return flow(r);
    });
}

/**
 * exp_selectors for the file: the project's parameter-panel slots (project.expSelectors; when null the user's
 * own slots, options.paramSlots; older projects: meta.paramSlots) as OpenUtau abbreviations. A slot that still
 * shows what the imported file had (its lane, or the stand-in lane of an OpenUtau-only selector such as clr /
 * eng) keeps the file's abbreviation, so those survive a round trip. Abbreviations of custom curves used here are
 * added to `need` so their descriptors are written.
 */
function expSelectors(project, options, need) {
  const meta = project.meta?.ustx || {};
  const raw = Array.isArray(meta.expSelectors) ? meta.expSelectors : null;
  const standIns = meta.standIns && typeof meta.standIns === 'object' ? meta.standIns : {};
  const slots = Array.isArray(project.expSelectors) ? project.expSelectors
    : Array.isArray(options.paramSlots) ? options.paramSlots
      : Array.isArray(project.meta?.paramSlots) ? project.meta.paramSlots : null;
  return OU_EXP_SELECTORS.map((def, i) => {
    const fileAbbr = raw?.[i] != null && String(raw[i]) ? String(raw[i]) : null;
    const lane = slots?.[i] != null && String(slots[i]) ? String(slots[i]) : null;
    const standIn = standIns[i] != null && String(standIns[i]) ? String(standIns[i]) : CANTORA_DEFAULT_SLOTS[i];
    let abbr;
    if (!lane) abbr = fileAbbr || def;
    else if (fileAbbr && (laneForOuAbbr(fileAbbr) === lane || (!laneForOuAbbr(fileAbbr) && lane === standIn))) abbr = fileAbbr;
    else if (!fileAbbr && lane === CANTORA_DEFAULT_SLOTS[i]) abbr = def;
    else abbr = ouAbbrForLane(lane) || fileAbbr || def;
    if (CUSTOM_EXPRESSIONS[abbr]) need.add(abbr);
    return abbr;
  });
}

/**
 * A part curve as linear points: linear curves as they are; other interpolation modes (Synthesizer V cosine /
 * cubic / sigmoid) sampled every CURVE_STEP ticks and simplified (within half an OpenUtau unit step).
 * desc: the curve's descriptor ({ min, max, def }) or null.
 */
export function linearCurve(c, desc = null) {
  const xs = (c?.xs || []).map((x) => num(x, NaN));
  const ys = (c?.ys || []).map((y) => num(y, NaN));
  if (curveModeOf(c) === 'linear' || xs.length < 2) return { xs, ys };
  const at = curveSampler({ xs, ys, mode: c.mode }, num(desc?.def, 0));
  const x0 = xs[0];
  const x1 = xs[xs.length - 1];
  const sx = [];
  const sy = [];
  for (let x = x0; x < x1; x += CURVE_STEP) {
    sx.push(x);
    sy.push(at(x));
  }
  sx.push(x1);
  sy.push(at(x1));
  // dyn is stored in 0.1 dB steps, other curves in whole units
  const tol = desc && desc.id === 'dyn' ? 0.05 : 0.5;
  const out = simplifyCurve(sx, sy, tol);
  return { xs: out.xs, ys: out.ys.map((y) => roundTo(y, 4)) };
}

function ouVibrato(v) {
  const on = v && num(v.length, 0) > 0;
  return flow({
    length: on ? roundTo(clamp(num(v.length, 0), 0, 100), 3) : 0,
    period: roundTo(clamp(num(v?.period, 175), 5, 500), 3),
    depth: roundTo(clamp(num(v?.depth, 25), 5, 200), 3),
    in: roundTo(clamp(num(v?.in, 10), 0, 100), 3),
    out: roundTo(clamp(num(v?.out, 10), 0, 100), 3),
    shift: roundTo(clamp(num(v?.shift, 0), 0, 100), 3),
    drift: roundTo(clamp(num(v?.drift, 0), -100, 100), 3),
    vol_link: roundTo(clamp(num(v?.volLink, 0), -100, 100), 3),
  });
}

/**
 * The vibrato to write for a note in formats without Cantora's "automatic vibrato" (vibrato === null):
 * the note's own vibrato when set, otherwise the voice's automatic vibrato resolved for this note
 * (the same one the renderer sings), or null when the note gets none. durMs = note length in ms.
 */
export function exportVibrato(note, durMs, voice, bankParams) {
  if (note?.vibrato && typeof note.vibrato === 'object') return note.vibrato;
  const rv = resolveVibrato({ vibrato: null }, durMs, voice || {}, bankParams);
  if (!rv) return null;
  return { length: rv.length, period: rv.period, depth: rv.depth, in: rv.in, out: rv.out, shift: 0, drift: 0 };
}

/** Pitch defaults (vibrato / portamento) of the bank a track sings with. */
export function trackPitchDefaults(track, options) {
  return pitchDefaultsForBank(bankFor(track, options), track?.voice || {});
}

/** OpenUtau singer of a track: the imported singer while the track keeps its bank, else the current UTAU bank's. */
function singerFor(track, options) {
  const voice = track.voice || {};
  if (voice.ustxSinger && ustxPassthroughValid(voice, options)) return String(voice.ustxSinger);
  const bankId = String(voice.bankId || '');
  const bank = findVoice(bankId, options);
  if (isUtauBank(bankId, bank)) return bank?.utau?.folder || bank?.name || bankId.replace(/^[a-z]+:/, '');
  return null;
}

/**
 * Serialize a Project to .ustx text.
 * options: { voices?: VoiceBank[], warnings?: string[] }
 */
export function serialize(project, options = {}) {
  const tm = new TempoMap(project);
  const usedCustom = new Set();
  const projectExps = (Array.isArray(project.expressions) ? project.expressions : []).filter((e) => e && typeof e.abbr === 'string' && e.abbr);
  /** Project curve expressions (stored in part.curves under their abbreviation). */
  const projectCurveExps = new Set(projectExps.filter((e) => e.type === 'curve' && !CURVE_MAP[e.abbr]).map((e) => e.abbr));
  /** The project's OpenUtau descriptor of an abbreviation (for a track override without one in the file). */
  const descriptorFor = (abbr) => {
    const own = projectExps.find((e) => e.abbr === abbr && !(abbr in NOTE_EXP_DEFAULTS) && abbr !== 'clr' && !OU_CURVES[abbr] && !CUSTOM_EXPRESSIONS[abbr]);
    if (own) return expressionToUstx(own);
    const d = DEFAULT_EXPRESSIONS.find((x) => x.abbr === abbr);
    if (d) return { ...d };
    if (CUSTOM_EXPRESSIONS[abbr]) {
      usedCustom.add(abbr); // its project descriptor is written too
      return { ...CUSTOM_EXPRESSIONS[abbr] };
    }
    return null;
  };
  /** Numerical / options project expressions whose note-level values (note.exp[abbr]) are written per note. */
  const customNoteExps = projectExps.filter((e) => e.type !== 'curve' && !(e.abbr in NOTE_EXP_DEFAULTS) && e.abbr !== 'clr');
  let transNotes = 0;
  let audioGain = 0;
  const baker = transposeBaker(); // Key Shift / Pitch Shift: OpenUtau has no track transpose
  warnVoicePartLosses(project, options, 'OpenUtau');
  const tracks = [];
  const voiceParts = [];
  const waveParts = [];
  (project.tracks || []).forEach((t, ti) => {
    const keep = t.ustx || {};
    const colorNames = Array.isArray(keep.voice_color_names) ? keep.voice_color_names : [''];
    const trackDefaults = t.expressions && typeof t.expressions === 'object' && !Array.isArray(t.expressions) ? t.expressions : null;
    const ot = {};
    const singer = singerFor(t, options);
    if (singer) ot.singer = singer;
    ot.phonemizer = trackPhonemizerClass(t, options);
    if (keep.renderer_settings) ot.renderer_settings = keep.renderer_settings;
    ot.track_name = t.name || `Track${ti + 1}`;
    // keep the original color name while the color is unchanged since import (also colours imported with the
    // older approximated palette)
    const keptColor = keep.track_color && (sameHex(OU_COLORS[keep.track_color], t.color) || sameHex(LEGACY_OU_COLORS[keep.track_color], t.color));
    ot.track_color = keptColor ? keep.track_color : nearestColorName(t.color, OU_COLORS, 'Blue');
    ot.mute = !!t.mute;
    ot.solo = !!t.solo;
    ot.volume = roundTo(num(t.volume, 0), 3);
    ot.pan = Math.round(clamp(num(t.pan, 0), -1, 1) * 100);
    ot.track_expressions = trackExpressionsToUstx(t, keep.track_expressions, descriptorFor);
    const mixFx = fxToUstx(t.fx) || (keep.mix_fx && typeof keep.mix_fx === 'object' ? keep.mix_fx : null);
    if (mixFx) ot.mix_fx = mixFx;
    ot.voice_color_names = colorNames;
    tracks.push(ot);
    const bankParams = trackPitchDefaults(t, options);

    for (const part of t.parts || []) {
      if (part.type === 'audio') {
        const position = Math.max(0, Math.round(num(part.position, 0)));
        const fileTicks = tm.msToTick(tm.tickToMs(position) + num(part.fileDurationMs, 0)) - position;
        const skip = Math.max(0, Math.round(tm.msToTick(tm.tickToMs(position) + num(part.skipMs, 0)) - position));
        const trim = Math.max(0, Math.round(fileTicks - skip - num(part.duration, 0)));
        const wp = {
          name: part.name || part.fileName || 'Audio',
          comment: '',
          track_no: ti,
          position,
          relative_path: part.relativePath || part.fileName || '',
          file_duration_ms: roundTo(num(part.fileDurationMs, 0), 3),
          skip,
          trim,
        };
        const fades = fadesToTicks(tm, position, Math.round(num(part.duration, 0)), part.fadeInMs, part.fadeOutMs);
        if (fades.fadein) wp.fadein = fades.fadein;
        if (fades.fadeout) wp.fadeout = fades.fadeout;
        if (num(part.gain, 0)) audioGain++; // UWavePart has no gain
        if (!part.fileName && !part.relativePath) warn(options, `Audio part "${part.name}" has no file name; OpenUtau will not find its audio.`);
        waveParts.push(wp);
        continue;
      }
      if (part.type !== 'voice') continue;
      if (part.mute) continue; // OpenUtau cannot mute a part: it is left out (exportProject warns)
      // OpenUtau has no rest notes and no note mute
      const notes = (part.notes || []).filter((n) => !isRestLyric(n.lyric) && !n.mute).sort((a, b) => a.position - b.position);
      let end = 0;
      const outNotes = notes.map((n) => {
        const position = Math.round(num(n.position, 0));
        const duration = Math.max(10, Math.round(num(n.duration, 480)));
        end = Math.max(end, position + duration);
        const points = n.pitch?.points?.length ? n.pitch.points : DEFAULT_POINTS();
        if (n.trans) transNotes++;
        const abs = Math.round(num(part.position, 0)) + position;
        const vib = exportVibrato(n, tm.durationMs(abs, abs + duration), t.voice, bankParams);
        const shifted = baker.add(t, part, num(n.tone, 60));
        const on = {
          position,
          duration,
          tone: shifted.tone,
          lyric: ouLyric(n),
          pitch: {
            data: points.map((q) => flow({ x: roundTo(num(q.x, 0), 3), y: roundTo(num(q.y, 0) / 10, 3), shape: SHAPES.has(q.shape) ? q.shape : 'io' })),
            snap_first: n.pitch ? n.pitch.snapFirst !== false : true,
          },
          vibrato: ouVibrato(vib),
        };
        const tuning = Math.round(num(n.detune, 0) + shifted.cents);
        if (tuning) on.tuning = tuning;
        const notePh = notePhonemizerClass(n);
        if (notePh) on.phonemizer = notePh;
        on.phoneme_expressions = noteExpressions(n, colorNames, customNoteExps, trackDefaults);
        on.phoneme_overrides = phonemeOverrides(n, part.position + position, tm);
        return on;
      });
      const curves = [];
      for (const [cid, c] of Object.entries(part.curves || {})) {
        const abbr = CANTORA_TO_OU[cid] || (projectCurveExps.has(cid) ? cid : null);
        if (!abbr || !c?.xs?.length) continue;
        if (CUSTOM_EXPRESSIONS[abbr]) usedCustom.add(abbr);
        // OpenUtau interpolates linearly: a cosine / cubic / sigmoid curve is written as its sampled shape
        const lin = linearCurve(c, CURVE_MAP[cid] || projectExps.find((e) => e.abbr === cid) || null);
        const ys = lin.ys.map((v) => {
          const x = num(v, 0);
          if (cid === 'dyn') return x <= -48 ? -240 : clamp(Math.round(x * 10), -240, 120);
          return Math.round(x);
        });
        const cc = cleanCurve(lin.xs.map((x) => Math.round(num(x, 0))), ys);
        curves.push({ xs: cc.xs, ys: cc.ys, abbr });
      }
      const dur = Math.max(Math.round(num(part.duration, 0)), end);
      voiceParts.push({
        name: part.name || 'New Part',
        comment: part.comment || '',
        track_no: ti,
        position: Math.max(0, Math.round(num(part.position, 0))),
        duration: dur,
        notes: outNotes,
        curves,
      });
    }
  });
  voiceParts.sort((a, b) => a.track_no - b.track_no || a.position - b.position);
  if (transNotes) {
    warn(options, `${transNotes} note${transNotes === 1 ? ' has' : 's have'} Synthesizer V style transitions (offset, duration and depth of the pitch slides) that OpenUtau cannot store; OpenUtau uses its default portamento there.`);
  }
  if (audioGain) warn(options, `${audioGain} audio part${audioGain === 1 ? ' has a gain' : 's have a gain'} that OpenUtau cannot store; ${audioGain === 1 ? 'it plays' : 'they play'} at the track volume there.`);
  baker.report(options, 'OpenUtau');

  const selectors = expSelectors(project, options, usedCustom);
  const ustxMeta = project.meta?.ustx || {};
  const slotIndex = (v, def) => (Number.isInteger(v) && v >= 0 && v < selectors.length ? v : def);
  const expressions = {};
  for (const d of DEFAULT_EXPRESSIONS) expressions[d.abbr] = { ...d };
  for (const abbr of usedCustom) expressions[abbr] = { ...CUSTOM_EXPRESSIONS[abbr] };
  // project expressions (custom ones, and project versions of OpenUtau's defaults)
  for (const e of projectExps) {
    if (e.abbr in NOTE_EXP_DEFAULTS || e.abbr === 'clr' || OU_CURVES[e.abbr] || CUSTOM_EXPRESSIONS[e.abbr]) continue;
    expressions[e.abbr] = expressionToUstx(e);
  }
  const tempos = project.tempos?.length ? project.tempos : [{ tick: 0, bpm: 120 }];
  const sigs = project.timeSignatures?.length ? project.timeSignatures : [{ bar: 0, beatPerBar: 4, beatUnit: 4 }];
  const doc = {
    name: project.name || 'New Project',
    comment: project.meta?.comment || '',
    output_dir: 'Vocal',
    cache_dir: 'UCache',
    ustx_version: quoted(EXPORT_VERSION),
    bpm: roundTo(num(tempos[0].bpm, 120), 4),
    beat_per_bar: sigs[0].beatPerBar,
    beat_unit: sigs[0].beatUnit,
    expressions,
    exp_selectors: selectors,
    exp_primary: slotIndex(ustxMeta.expPrimary, 0),
    exp_secondary: slotIndex(ustxMeta.expSecondary, 1),
    key: ((Math.round(num(project.key, 0)) % 12) + 12) % 12,
    time_signatures: sigs.map((s) => ({ bar_position: Math.round(s.bar), beat_per_bar: Math.round(s.beatPerBar), beat_unit: Math.round(s.beatUnit) })),
    tempos: tempos.map((t) => ({ position: Math.round(t.tick), bpm: roundTo(num(t.bpm, 120), 4) })),
    tracks,
    voice_parts: voiceParts,
    wave_parts: waveParts,
  };
  return stringifyYaml(doc, { omitNull: true });
}
