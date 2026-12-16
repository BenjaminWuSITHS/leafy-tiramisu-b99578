// (1.1.10) websing: copied from Cantora src/ui/params/params-model.js
// Parameter-panel descriptors and formatting (pure data, no DOM; unit-tested in tests/params.test.mjs).
//
// The panel edits two kinds of lanes:
//  * 'curve' — part-level automation curves, stored in part.curves[id] = { xs, ys, mode? }: the built-in CURVES
//    (Synthesizer V parameters / OpenUtau curve expressions), curve-type custom expressions of the project
//    (project.expressions, curve id = abbr) and the vocal-mode lanes of the voice ('mode:<modeId>', 0..150 %).
//  * 'note'  — OpenUtau per-note expressions, stored in note.exp[id] (per phoneme in note.phonemeExps): the
//    built-in NOTE_EXPRESSIONS, the voice colour (CLR_PARAM, note.exp.clr = a colour name) and the project's
//    numerical / options custom expressions; drawn as bars. Synthesizer V's Rap Intonation (RAP_PARAM, type
//    'rap', note.rap { tone, intonation }) is a note lane too, drawn as one arrow per rapped note.
// A lane is addressed by its `key`: the curve id ('dyn', 'mode:soft', a custom abbr) or 'exp:<id>' ('exp:vel');
// app.view.state.param holds it. PARAMS / PARAM_MAP are the built-in lanes; buildParams() adds the dynamic ones.
import { CURVES, NOTE_EXPRESSIONS, CURVE_MAP, MODE_CURVE_PREFIX, VOCAL_MODE_MAX, modeCurveId } from '../../core/model.js';
import { ENGINE_CAPABILITIES } from '../../synth/engines.js';

const SHORT = {
  pitd: 'Pitch Dev.', vibe: 'Vibrato Env.', dyn: 'Loudness', tenc: 'Tension', bre: 'Breathiness',
  voic: 'Voicing', gen: 'Gender', shft: 'Tone Shift', mouth: 'Mouth', vol: 'Volume',
};
// OpenUtau's own expression abbreviations for the matching curve (null = Synthesizer V only).
const OPENUTAU_NAME = {
  pitd: 'PITD', dyn: 'DYN', tenc: 'TENC', bre: 'BREC', voic: 'VOIC', gen: 'GENC', shft: 'SHFC', vol: 'VOL',
};
const DECIMALS = { dyn: 1 };
// Lane colours (docs/design/ui-redesign.md §4.3). Built-in curves take their colour from core CURVES (model.js);
// note expressions, custom expressions and vocal modes are coloured here. Light theme: draw.js darkens pale
// colours (same hue) so strokes keep >= 3:1 on white lanes and outlines points (laneInk / laneOutline).
export const EXP_COLORS = Object.freeze({ vel: '#fbbf24', vol: '#818cf8', atk: '#34d399', dec: '#fb7185', mod: '#c4b5fd' });
const EXP_NAMES = { vol: 'Note Volume' };
// Colours of custom expression lanes and vocal-mode lanes (cycled).
export const CUSTOM_COLORS = Object.freeze(['#5eead4', '#fdba74', '#d8b4fe', '#93c5fd', '#fef08a', '#fda4af', '#86efac', '#fca5a5']);
export const MODE_COLORS = Object.freeze(['#c4b5fd', '#f9a8d4', '#99f6e4', '#bae6fd', '#d9f99d', '#fecdd3', '#c7d2fe', '#fde68a']);
/** Fallback lane colour (the brand violet, = --c-note). */
const LANE_FALLBACK = '#8b5cf6';

export const CURVE_PARAMS = CURVES.map((c) => Object.freeze({
  key: c.id,
  id: c.id,
  kind: 'curve',
  name: c.name,
  short: SHORT[c.id] || c.name,
  abbr: c.abbr,
  openutau: OPENUTAU_NAME[c.id] || null,
  min: c.min,
  max: c.max,
  def: c.def,
  unit: c.unit || '',
  color: c.color || LANE_FALLBACK,
  help: c.help || '',
  decimals: DECIMALS[c.id] ?? 0,
}));

export const NOTE_PARAMS = NOTE_EXPRESSIONS.map((e) => Object.freeze({
  key: `exp:${e.id}`,
  id: e.id,
  kind: 'note',
  type: 'numerical',
  name: EXP_NAMES[e.id] || e.name,
  short: EXP_NAMES[e.id] || e.name,
  abbr: e.abbr,
  openutau: e.abbr,
  min: e.min,
  max: e.max,
  def: e.def,
  unit: e.unit || '',
  color: EXP_COLORS[e.id] || LANE_FALLBACK,
  help: e.help || '',
  decimals: 0,
}));

/**
 * OpenUtau's built-in voice colour expression (CLR, an Options expression): which of the voicebank's colours
 * (UTAU subbank colours, else the bank's vocal modes) sings a note. The note-level value is stored as the
 * colour NAME (note.exp.clr, '' = the main voice), per-phoneme values (note.phonemeExps) as an index into the
 * options, like OpenUtau's phoneme_expressions. The options here are only the main voice: buildParams() gives the
 * lane the colours of the active voicebank (voiceColorOptions).
 */
export const CLR_PARAM = Object.freeze({
  key: 'exp:clr',
  id: 'clr',
  kind: 'note',
  type: 'options',
  stringValued: true,
  name: 'Voice Color',
  short: 'Voice Color',
  abbr: 'CLR',
  openutau: 'CLR',
  options: Object.freeze(['']),
  emptyLabel: 'Main',
  min: 0,
  max: 0,
  def: 0,
  unit: '',
  color: '#e879f9',
  help: 'Voice colour of each note (OpenUtau CLR): which of the voicebank\'s colours sings it, such as a soft or a power subbank of an UTAU voicebank. "Main" is the normal voice.',
  decimals: 0,
});

/** Tone change of the arrow head at the end of a rap note per unit of intonation (the pitch model's tilt: 4 st). */
export const RAP_HEAD_SEMITONES = 4;

/**
 * Synthesizer V's Rap Intonation lane: one arrow per rapped note (note.rap { tone, intonation }). The arrow sits
 * at the note's Tone (−5 … +1 semitones, the lane's value axis) and its head rises or falls with the Intonation
 * (−0.5 … 0.5, RAP_HEAD_SEMITONES per unit at the end of the note). Offered only for parts with rap notes
 * (buildParams ctx.rap); it has no tools, context menu or clipboard (as in Synthesizer V).
 */
export const RAP_PARAM = Object.freeze({
  key: 'rap',
  id: 'rap',
  kind: 'note',
  type: 'rap',
  name: 'Rap Intonation',
  short: 'Rap Intonation',
  abbr: 'RAP',
  openutau: null,
  min: -5,
  max: 1,
  def: 0,
  intonationMin: -0.5,
  intonationMax: 0.5,
  unit: 'st',
  color: '#a3e635',
  help: 'Synthesizer V Rap Intonation: one arrow per rapped note. Drag an arrow up or down to set its Tone (the pitch the rap is spoken around, −5 … +1 semitones); drag its head to make it fall or rise (Intonation, −0.5 … 0.5). Double-click an arrow to make it automatic again.',
  decimals: 2,
});

export const PARAMS = Object.freeze([...CURVE_PARAMS, ...NOTE_PARAMS, CLR_PARAM]);
export const PARAM_MAP = Object.freeze(Object.fromEntries(PARAMS.map((p) => [p.key, p])));
export const paramByKey = (key) => PARAM_MAP[key] || null;

/** True for a vocal-mode lane key ('mode:soft'). */
export const isModeKey = (key) => typeof key === 'string' && key.startsWith(MODE_CURVE_PREFIX) && key.length > MODE_CURVE_PREFIX.length;

/**
 * Lane keys that only exist for some projects / voices (vocal modes, custom expressions). Expression slots and
 * the edited lane keep such keys while the lane is unavailable (another voice selected), so they come back.
 */
export const isDynamicKey = (key) => {
  if (typeof key !== 'string' || !key) return false;
  if (PARAM_MAP[key]) return false;
  return isModeKey(key) || key.startsWith('exp:') || /^[a-z][\w+-]*$/i.test(key);
};

// ------------------------------------------------------------------------------------------- dynamic lanes
const num = (v, d) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : d;
};

/** Options of an options-type expression descriptor (strings; at least one). */
function optionList(d) {
  const raw = Array.isArray(d.options) ? d.options : typeof d.options === 'string' ? d.options.split(',') : [];
  const out = raw.map((o) => String(o ?? '').trim());
  return out.length ? out : [''];
}

/** min / max / def of a custom descriptor, made consistent (max > min, def inside). */
function customRange(d, fallback) {
  let min = num(d.min, fallback.min);
  let max = num(d.max, fallback.max);
  if (!(max > min)) {
    min = fallback.min;
    max = fallback.max;
  }
  const def = Math.min(max, Math.max(min, num(d.def ?? d.default_value ?? d.defaultValue, fallback.def ?? min)));
  return { min, max, def };
}

const nameOf = (d) => (typeof d.name === 'string' && d.name.trim() ? d.name.trim() : d.abbr);
const titleCase = (s) => String(s).replace(/(^|\s)\S/g, (m) => m.toUpperCase());

/** Lane descriptor of a curve-type custom expression (curve id = abbr). */
function customCurveParam(d, i) {
  const { min, max, def } = customRange(d, { min: 0, max: 100, def: 0 });
  const name = titleCase(nameOf(d));
  return Object.freeze({
    key: d.abbr, id: d.abbr, kind: 'curve', custom: true, name, short: name, abbr: d.abbr.toUpperCase(), openutau: d.abbr.toUpperCase(),
    min, max, def, unit: typeof d.unit === 'string' ? d.unit : '', color: typeof d.color === 'string' && d.color ? d.color : CUSTOM_COLORS[i % CUSTOM_COLORS.length],
    help: d.help || `Custom curve expression "${d.abbr}" of this project (Project ▸ Expressions). Only voices whose engine reads it are affected.`,
    decimals: 0,
  });
}

/** Lane descriptor of a numerical / options custom expression (note.exp[abbr]). */
function customNoteParam(d, i) {
  const type = String(d.type || 'numerical').toLowerCase() === 'options' ? 'options' : 'numerical';
  const flag = typeof d.flag === 'string' ? d.flag.trim() : '';
  const isFlag = !!(d.isFlag ?? d.is_flag ?? flag);
  // "Gender (flag g)": tells a flag expression apart from the built-in curve of the same name
  const name = titleCase(nameOf(d)) + (isFlag && flag ? ` (flag ${flag})` : '');
  let range;
  let options = null;
  if (type === 'options') {
    options = Object.freeze(optionList(d));
    const def = Math.round(Math.min(options.length - 1, Math.max(0, num(d.def ?? d.default_value, 0))));
    range = { min: 0, max: options.length - 1, def };
  } else range = customRange(d, { min: 0, max: 100, def: 0 });
  const what = isFlag ? `UTAU resampler flag "${flag}"` : 'custom expression';
  return Object.freeze({
    key: `exp:${d.abbr}`, id: d.abbr, kind: 'note', type, custom: true, name, short: name, abbr: d.abbr.toUpperCase(), openutau: d.abbr.toUpperCase(),
    ...range, options, flag: isFlag ? flag : '', isFlag, skipIfDefault: !!(d.skipIfDefault ?? d.skip_output_if_default),
    unit: typeof d.unit === 'string' ? d.unit : '', color: typeof d.color === 'string' && d.color ? d.color : CUSTOM_COLORS[(i + 3) % CUSTOM_COLORS.length],
    help: d.help || `${name} (${what}, Project ▸ Expressions): one value per note${options ? `, one of ${options.map((o) => o || '(none)').join(' / ')}` : ''}.`,
    decimals: 0,
  });
}

/**
 * Static weight of a vocal mode for a voice (what applies where the lane has no points): the track's
 * Voice-panel weight (voice.modes[id]), else the mode's own default, else 0.
 */
export function modeBaseWeight(mode, voice) {
  const w = Number(voice?.modes?.[mode?.id]);
  if (Number.isFinite(w)) return Math.max(0, Math.min(VOCAL_MODE_MAX, w));
  const d = Number(mode?.default);
  return Number.isFinite(d) ? Math.max(0, Math.min(VOCAL_MODE_MAX, d)) : 0;
}

/** Lane descriptor of a vocal mode (Synthesizer V vocalMode_<Name>); def = the static weight of the voice. */
function modeParam(mode, i, voice) {
  const name = String(mode.name || mode.id);
  const def = Math.round(modeBaseWeight(mode, voice));
  return Object.freeze({
    key: modeCurveId(mode.id), id: modeCurveId(mode.id), kind: 'curve', mode: String(mode.id), followsVoice: true,
    name: `Vocal Mode: ${name}`, short: name, abbr: name.slice(0, 5).toUpperCase(), openutau: null,
    min: 0, max: VOCAL_MODE_MAX, def, unit: '%', color: MODE_COLORS[i % MODE_COLORS.length],
    help: `How strongly the "${name}" vocal mode is used over time (0–150 %, Synthesizer V vocal-mode parameter). Where nothing is drawn, the weight from the Voice panel (${def} %) applies.`,
    decimals: 0,
  });
}

/** Voice modes of a bank that can be automated ({ id, name, default? }). */
function bankModes(bank) {
  return Array.isArray(bank?.modes) ? bank.modes.filter((m) => m && m.id != null && m.id !== '') : [];
}

/**
 * Voice colours a note can pick on a voicebank (the options of the voice colour lane): '' (the main voice) first,
 * then the bank's colours in order without duplicates (bank.utau.colors / bank.colors: UTAU subbank colours),
 * else the names of its vocal modes. Index i > 0 is the i-th colour, as
 * the UTAU resolver reads a numeric per-phoneme colour.
 */
export function voiceColorOptions(bank) {
  const out = [''];
  const add = (c) => {
    const s = c == null ? '' : String(c);
    if (s && !out.includes(s)) out.push(s);
  };
  const list = Array.isArray(bank?.utau?.colors) && bank.utau.colors.length ? bank.utau.colors : bank?.colors;
  if (Array.isArray(list) && list.some((c) => c != null && String(c) !== '')) list.forEach(add);
  else {
    for (const m of bankModes(bank)) {
      const name = String(m.name || m.id).trim();
      if (name && !out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
    }
  }
  return out;
}

/** The voice colour lane for a voicebank (CLR_PARAM with the bank's colours as options). */
function voiceColorParam(bank) {
  const options = voiceColorOptions(bank);
  if (options.length === 1) return CLR_PARAM;
  const names = options.slice(1).join(', ');
  return Object.freeze({
    ...CLR_PARAM,
    options: Object.freeze(options),
    max: options.length - 1,
    help: `${CLR_PARAM.help} This voice has: Main, ${names}.`,
  });
}

/**
 * Whether a note is rapped (Synthesizer V musicalType): its own pitch mode, else the voice's ('rap' pitch mode).
 * @param {object} note
 * @param {object} [voice] effective VoiceSettings of the part (pitchMode)
 */
export function isRapNote(note, voice = null) {
  const mt = note?.musicalType;
  if (mt === 'rap') return true;
  if (mt === 'sing') return false;
  return voice?.pitchMode === 'rap';
}

/** Whether a part has rapped notes (the Rap Intonation lane is offered for it). */
export function partHasRap(part, voice = null) {
  const notes = part?.notes;
  if (!Array.isArray(notes)) return false;
  for (const n of notes) if (isRapNote(n, voice)) return true;
  return false;
}

/**
 * All lanes for a project and the active voice, in menu order: built-in curves, custom curve expressions,
 * vocal-mode lanes of the bank, built-in note expressions (with the bank's voice colours), custom numerical /
 * options expressions and, for a part with rapped notes, Rap Intonation. Custom expressions whose abbreviation
 * names a built-in lane of the same kind are skipped (as in core/model.js).
 * @param {object} project   (project.expressions)
 * @param {{ bank?: object, voice?: object, rap?: boolean }} [ctx] voicebank (bank.modes, colours), effective
 *   VoiceSettings (modes) and whether the part has rapped notes (partHasRap)
 */
export function buildParams(project, { bank = null, voice = null, rap = false } = {}) {
  const exprs = Array.isArray(project?.expressions) ? project.expressions : [];
  const curves = [...CURVE_PARAMS];
  const notes = [...NOTE_PARAMS, voiceColorParam(bank)];
  const seen = new Set(PARAMS.map((p) => p.key));
  let ci = 0;
  let ni = 0;
  for (const d of exprs) {
    if (!d || typeof d !== 'object' || typeof d.abbr !== 'string' || !d.abbr || d.abbr.includes(':')) continue;
    if (String(d.type || '').toLowerCase() === 'curve') {
      if (CURVE_MAP[d.abbr] || seen.has(d.abbr)) continue;
      const p = customCurveParam(d, ci++);
      seen.add(p.key);
      curves.push(p);
    } else {
      const key = `exp:${d.abbr}`;
      if (seen.has(key)) continue;
      const p = customNoteParam(d, ni++);
      seen.add(key);
      notes.push(p);
    }
  }
  const modes = [];
  bankModes(bank).forEach((m, i) => {
    const p = modeParam(m, i, voice);
    if (seen.has(p.key)) return;
    seen.add(p.key);
    modes.push(p);
  });
  const extra = rap && !seen.has(RAP_PARAM.key) ? [RAP_PARAM] : [];
  return Object.freeze([...curves, ...modes, ...notes, ...extra]);
}

/** Cheap signature of what buildParams() depends on (rebuild the lanes only when it changes). */
export function paramsSignature(project, { bank = null, voice = null, rap = false } = {}) {
  let s = '';
  try {
    s = JSON.stringify(Array.isArray(project?.expressions) ? project.expressions : []);
  } catch {
    s = String(project?.expressions?.length || 0);
  }
  const modes = bankModes(bank);
  if (modes.length) {
    s += `|${bank.id}|${modes.map((m) => `${m.id}:${m.name || ''}:${m.default ?? ''}`).join(',')}`;
    s += `|${modes.map((m) => voice?.modes?.[m.id] ?? '').join(',')}`;
  }
  const colors = voiceColorOptions(bank);
  if (colors.length > 1) s += `|clr:${colors.join('\u0001')}`;
  if (rap) s += '|rap';
  return s;
}

export const paramMapOf = (list) => Object.freeze(Object.fromEntries((list || PARAMS).map((p) => [p.key, p])));

/**
 * Resolve a lane key, accepting aliases other modules may use: a bare note-expression id ('vel'),
 * OpenUtau / Synthesizer V abbreviations in any case ('DYN', 'brec', 'GENC'), display names ('Tension') and, for
 * dynamic lanes, a vocal-mode name ('mode:Soft'). Curves win over note expressions on ties ('vol').
 * `list` = the lanes to search (default: the built-in PARAMS). Returns null when unknown.
 */
export function resolveParamKey(key, list = PARAMS) {
  if (key == null) return null;
  const k = String(key);
  const src = list || PARAMS;
  if (src.some((p) => p.key === k)) return k;
  if (src.some((p) => p.key === `exp:${k}`)) return `exp:${k}`;
  const l = k.toLowerCase();
  if (isModeKey(l)) {
    const m = l.slice(MODE_CURVE_PREFIX.length);
    const hit = src.find((p) => p.mode != null && (String(p.mode).toLowerCase() === m || p.short.toLowerCase() === m));
    if (hit) return hit.key;
  }
  const hit = src.find((p) => p.key === l || p.key.toLowerCase() === l)
    || src.find((p) => p.abbr?.toLowerCase() === l || p.openutau?.toLowerCase() === l)
    || src.find((p) => p.name.toLowerCase() === l);
  return hit ? hit.key : null;
}

/**
 * OpenUtau expression selector slots (Alt+1 … Alt+0). OpenUtau's defaults are
 * dyn, pitd, clr, eng, vel, vol, atk, dec, gen, bre; slot 3 is the voice colour lane (exp:clr) as in OpenUtau,
 * slot 4 (OpenUtau's resampler engine selector, which has no lane here) holds Tension instead. Every other slot
 * keeps OpenUtau's position.
 */
export const DEFAULT_SLOTS = Object.freeze(['dyn', 'pitd', 'exp:clr', 'tenc', 'exp:vel', 'exp:vol', 'exp:atk', 'exp:dec', 'gen', 'bre']);

/**
 * Ten slots from lane keys that may be missing (null / ''): a missing slot gets its own default lane
 * (DEFAULT_SLOTS), or, when another slot already shows that lane, the first default lane that no slot shows, so
 * no lane appears twice. This is the stand-in rule of the .ustx importer (src/formats/ustx.js slotsWithStandIns)
 * for OpenUtau selectors without a lane, so both pick the same lanes. Pure.
 */
export function fillSlots(lanes, defaults = DEFAULT_SLOTS) {
  const list = defaults.map((_, i) => (lanes?.[i] != null && String(lanes[i]) ? String(lanes[i]) : null));
  const used = new Set(list.filter(Boolean));
  return list.map((lane, i) => {
    if (lane) return lane;
    let s = defaults[i];
    if (used.has(s)) s = defaults.find((d) => !used.has(d)) || s;
    used.add(s);
    return s;
  });
}

/**
 * The ten expression slots from a saved list (project.expSelectors / setting 'paramSlots'): each entry is
 * resolved with resolveParamKey(entry, list); missing or unknown entries are filled by fillSlots (the slot's
 * default lane unless another slot shows it, then the first default lane no slot shows). With keepDynamic, an
 * unresolvable dynamic key (vocal mode, custom expression) is kept as it is so the slot comes back when that
 * lane exists again (slotKey() of the panel shows a stand-in meanwhile).
 */
export function normalizeSlots(arr, list = PARAMS, { keepDynamic = false } = {}) {
  const src = Array.isArray(arr) ? arr : [];
  return fillSlots(DEFAULT_SLOTS.map((_, i) => {
    const v = src[i];
    const r = resolveParamKey(v, list);
    if (r) return r;
    if (keepDynamic && isDynamicKey(String(v ?? ''))) return String(v);
    return null;
  }));
}

/** Help text of the param.slotN action. */
export function slotHelp(n, desc) {
  return `Edit ${desc?.name || 'a parameter'} in the parameter panel (OpenUtau expression slot ${n}). Right-click the lane or its value axis to put another parameter in this slot.`;
}

// ------------------------------------------------------------------------------------------- lane tabs
/**
 * Lane tabs of the panel header (the user's pinned parameters, setting 'paramTabs'; the More menu lists every
 * lane). Independent of the expression slots (Alt+1 … Alt+0), which mirror OpenUtau's selectors and stay as they
 * are; a tab's tooltip names its slot key when the lane is in a slot.
 */
export const DEFAULT_TABS = Object.freeze(['dyn', 'tenc', 'bre', 'voic', 'gen', 'pitd']);
export const MAX_TABS = 12;

/**
 * Pinned tab keys from a saved list: aliases resolved (resolveParamKey against `list`), duplicates and unknown
 * keys dropped, at most MAX_TABS. Unresolvable dynamic keys (a vocal mode of another voice, a custom expression of
 * another project) are kept so the tab comes back with that voice / project. Not an array: the defaults.
 */
export function normalizeTabs(arr, list = PARAMS) {
  if (!Array.isArray(arr)) return DEFAULT_TABS.slice();
  const out = [];
  for (const v of arr) {
    if (out.length >= MAX_TABS) break;
    const r = resolveParamKey(v, list) || (isDynamicKey(String(v ?? '')) ? String(v) : null);
    if (r && !out.includes(r)) out.push(r);
  }
  return out;
}

/** Tabs with `key` pinned at the end (unchanged when already pinned or full). Pure. */
export function pinTabKey(tabs, key) {
  const list = Array.isArray(tabs) ? tabs.slice() : DEFAULT_TABS.slice();
  if (!key || list.includes(key) || list.length >= MAX_TABS) return list;
  list.push(key);
  return list;
}

/** Tabs without `key`. Pure. */
export function unpinTabKey(tabs, key) {
  return (Array.isArray(tabs) ? tabs : DEFAULT_TABS).filter((k) => k !== key);
}

/** Tabs with `key` moved by dir (-1 left, +1 right), clamped at the ends. Pure. */
export function moveTabKey(tabs, key, dir) {
  const list = Array.isArray(tabs) ? tabs.slice() : DEFAULT_TABS.slice();
  const i = list.indexOf(key);
  const j = i + Math.sign(Number(dir) || 0);
  if (i < 0 || j < 0 || j >= list.length || j === i) return list;
  list.splice(i, 1);
  list.splice(j, 0, key);
  return list;
}

const TAB_LABELS = { pitd: 'Pitch deviation', vibe: 'Vibrato env.', shft: 'Tone shift', mouth: 'Mouth', vol: 'Volume', voic: 'Voicing' };

/** Short label of a lane on a header tab ('Pitch deviation', a vocal mode's own name, …). */
export function tabLabel(desc) {
  if (!desc) return '';
  if (desc.kind === 'curve' && !desc.custom && desc.mode == null && TAB_LABELS[desc.id]) return TAB_LABELS[desc.id];
  return desc.short || desc.name;
}

/**
 * Lanes grouped for the header's More menu: Voice parameters (built-in curves), Vocal modes (of the active
 * voice), Note expressions (OpenUtau note expressions, the voice colour, Rap Intonation) and Custom (the project's
 * own expressions). Empty groups are kept (callers skip them). Pure.
 */
export function laneGroups(list = PARAMS) {
  const src = list || PARAMS;
  return [
    { id: 'voice', label: 'Voice parameters', items: src.filter((p) => p.kind === 'curve' && !p.custom && p.mode == null) },
    { id: 'modes', label: 'Vocal modes', items: src.filter((p) => p.mode != null) },
    { id: 'notes', label: 'Note expressions', items: src.filter((p) => p.kind === 'note' && !p.custom) },
    { id: 'custom', label: 'Custom', items: src.filter((p) => p.custom) },
  ];
}

/**
 * Lanes an engine ignores, used only when neither the voicebank nor its engine frontend declares `supports`
 * (see supportsParam): core's ENGINE_CAPABILITIES (src/synth/engines.js). Kinds not listed (e.g. diffsinger) are
 * assumed to support everything.
 */
export const ENGINE_SUPPORT_FALLBACK = ENGINE_CAPABILITIES;

const asArray = (list) => (list instanceof Set ? [...list] : Array.isArray(list) ? list : null);

/**
 * Whether a lane has an effect under a capability declaration. `decl` may be:
 *  - null / undefined: nothing declared -> true;
 *  - a function (key, desc) -> boolean (only an explicit false means "unsupported");
 *  - an array / Set of lane keys or aliases ('dyn', 'exp:vel', 'VEL', …);
 *  - an object { curves?: string[], exp?|notes?|expressions?: string[], modeCurves?: boolean,
 *    flagExpressions?: boolean } (a missing list means "all of that kind"). Vocal-mode lanes need
 *    modeCurves: true (or their key in curves) once curves are declared; custom flag expressions are honoured
 *    with flagExpressions: true.
 */
export function supportsParam(decl, desc) {
  if (decl == null || !desc) return true;
  if (typeof decl === 'function') {
    try {
      return decl(desc.key, desc) !== false;
    } catch {
      return true;
    }
  }
  // Rap Intonation shapes the shared pitch model (render/pitch.js), not an engine parameter: only a declaration
  // function can rule it out.
  if (desc.type === 'rap') return true;
  const arr = asArray(decl);
  if (arr) {
    return arr.some((k) => String(k) === desc.key || resolveParamKey(k) === desc.key || (desc.kind === 'note' && String(k) === `exp:${desc.id}`));
  }
  if (typeof decl !== 'object') return true;
  if (desc.kind === 'curve' && desc.mode != null) {
    if (decl.modeCurves === true) return true;
    const list = asArray(decl.curves);
    if (decl.modeCurves === false) return false;
    return list ? list.some((k) => String(k) === desc.key) : true;
  }
  if (desc.kind === 'note' && desc.isFlag && decl.flagExpressions === true) return true;
  const list = desc.kind === 'curve' ? decl.curves : (decl.exp ?? decl.notes ?? decl.expressions);
  if (list == null) return true;
  const items = asArray(list) || [];
  return items.some((k) => {
    const s = String(k);
    return s === desc.id || s === desc.key || (!desc.custom && s.toLowerCase() === String(desc.abbr || '').toLowerCase());
  });
}

/**
 * Whether an engine reads a note-expression lane per phoneme (note.phonemeExps; OpenUtau draws such lanes as
 * one bar per phoneme): the declaration's phonemeExps list, plus custom flag expressions when it declares
 * flagExpressions. False for curve lanes and for engines that declare nothing.
 */
export function perPhonemeSupported(decl, desc) {
  if (!desc || desc.kind !== 'note' || !decl || (typeof decl !== 'object' && typeof decl !== 'function')) return false;
  if (desc.isFlag && decl.flagExpressions === true) return true;
  const list = asArray(decl.phonemeExps);
  if (!list) return false;
  return list.some((k) => String(k) === desc.id);
}

/** Action id that switches the panel to a lane ('exp:vel' -> 'param.show.exp-vel'). */
export const showActionId = (key) => `param.show.${String(key).replace(':', '-')}`;

/**
 * Panel tools. svKey = Synthesizer V Studio 1 default key (bound in the synthv1 preset, params context). Only the
 * Line tool has one: SV1's Alt+1 (Multi-edit) / Alt+2 (Freehand) are the shared piano-roll tools (shell tool.select
 * / tool.pen), which the panel tool follows (paramFollowTool), so they are not bound to the panel tools here.
 * `label` names the tool in actions and menus (stable); `short` is the beginner label on the header's tool
 * segments (Points | Draw | Line); `aka` the names other programs use (tooltips). `primary` tools have their own
 * segment, the others are in the segment control's dropdown.
 */
export const TOOLS = Object.freeze([
  { id: 'points', label: 'Control Points', short: 'Points', icon: 'points', primary: true, aka: 'Synthesizer V: Control Points',
    help: 'Edit control points like Synthesizer V: click a point to select it, drag to move (Shift = only up/down, Ctrl = only left/right), double-click to add a point, drag on empty space to box-select, Delete removes.' },
  { id: 'pen', label: 'Freehand', short: 'Draw', icon: 'pen', primary: true, aka: 'Synthesizer V: Freehand, OpenUtau: Pen',
    help: 'Drag to draw the curve. Hold Shift for a flat line at the value where you pressed Shift, Ctrl+Shift for a straight line. Right-drag resets.' },
  { id: 'line', label: 'Line', short: 'Line', icon: 'line', primary: true, svKey: 'Alt+3', aka: 'Synthesizer V / OpenUtau: Line',
    help: 'Drag to draw a straight line between two points (its shape follows the curve\'s interpolation). Hold Shift for a flat line. Right-drag resets.' },
  { id: 'eraser', label: 'Reset Brush', short: 'Erase', icon: 'eraser', aka: 'OpenUtau: Eraser',
    help: 'Drag over the curve to reset it to the default value (or to remove its points, see "Parameter Erasing Removes Points").' },
  { id: 'smooth', label: 'Smooth Brush', short: 'Smooth', icon: 'smooth', advanced: true,
    help: 'Brush over the curve to smooth out bumps and sharp corners.' },
  { id: 'select', label: 'Range Select', short: 'Range', icon: 'range', aka: 'OpenUtau: Selection',
    help: 'Drag to select a time range, then copy, cut, paste, smooth or reset it. Right-drag clears the selection.' },
  // OpenUtau curve transform tools: act on the selected range (or selected points / notes, or the whole curve).
  { id: 'vstretch', label: 'Vertical Stretch', short: 'Stretch ↕', icon: 'vstretch', advanced: true, transform: true,
    help: 'Drag up to exaggerate, down to flatten the selected range (or the whole curve) around the default value. Hold Shift while pressing to scale around the average instead. Right-drag resets.' },
  { id: 'hstretch', label: 'Horizontal Stretch', short: 'Stretch ↔', icon: 'hstretch', advanced: true, transform: true,
    help: 'Drag left or right to squeeze or stretch the selected range (or the whole curve) in time from its start. Hold Shift while pressing to stretch from its centre. Right-drag resets.' },
  { id: 'vshift', label: 'Vertical Shift', short: 'Shift ↕', icon: 'vshift', advanced: true, transform: true,
    help: 'Drag up or down to raise or lower the selected range (or the whole curve). Right-drag resets.' },
  { id: 'hshift', label: 'Horizontal Shift', short: 'Shift ↔', icon: 'hshift', advanced: true, transform: true,
    help: 'Drag left or right to move the selected range (or the whole curve) in time. Snaps to the grid (hold Alt for free movement). Right-drag resets.' },
]);
export const TOOL_IDS = Object.freeze(TOOLS.map((t) => t.id));
export const TOOL_MAP = Object.freeze(Object.fromEntries(TOOLS.map((t) => [t.id, t])));
/** Tools with their own segment in the header (the rest are in its dropdown). */
export const PRIMARY_TOOL_IDS = Object.freeze(TOOLS.filter((t) => t.primary).map((t) => t.id));
/** Tools that work on note-expression lanes (the others fall back to Freehand there). */
export const NOTE_TOOL_IDS = Object.freeze(['pen', 'line', 'eraser']);

/**
 * Interpolation modes of a curve (Synthesizer V per-parameter "Linear / Cosine / Spline"; SVP curve.mode, core
 * CURVE_MODES). Sigmoid is only offered for curves that already use it (imported files).
 */
export const CURVE_MODE_LABELS = Object.freeze({ linear: 'Linear', cosine: 'Cosine', cubic: 'Spline', sigmoid: 'Sigmoid' });
export const CURVE_MODE_HELP = Object.freeze({
  linear: 'Straight lines between the control points (OpenUtau).',
  cosine: 'Smooth S-shaped ease between the control points (Synthesizer V Cosine).',
  cubic: 'A smooth spline through the control points that never overshoots them (Synthesizer V Spline).',
  sigmoid: 'A steep S-curve between the control points (from imported Synthesizer V files).',
});

/** Vertical zoom presets cycled by the zoom button (Synthesizer V's x2 / x4 buttons). */
export const ZOOM_LEVELS = Object.freeze([1, 2, 4, 8]);
export const MAX_ZOOM = 16;

/** Most parameter lanes stacked in the panel (Synthesizer V 2: up to 3 parameter panels). */
export const MAX_LANES = 3;

/**
 * Visible value range [lo, hi] for a lane at a vertical zoom factor; the default value stays put. `offset` pans the
 * zoomed range by that many value units (clamped so the view stays inside [min, max]; no effect at zoom 1).
 * Options lanes get half a band of room above and below so every option has a band of equal height.
 */
export function viewRange(desc, zoom = 1, offset = 0) {
  if (desc?.type === 'options') return [desc.min - 0.5, desc.max + 0.5];
  // Rap Intonation: room above and below the Tone range for the arrow heads (± half the head span)
  if (desc?.type === 'rap') return [desc.min - RAP_HEAD_SEMITONES / 2, desc.max + RAP_HEAD_SEMITONES / 2];
  const z = Math.max(1, Number(zoom) || 1);
  const lo = desc.def - (desc.def - desc.min) / z;
  const hi = desc.def + (desc.max - desc.def) / z;
  const o = Number(offset) || 0;
  if (!o) return [lo, hi];
  const c = Math.min(desc.max - hi, Math.max(desc.min - lo, o));
  return c ? [lo + c, hi + c] : [lo, hi];
}

/** Clamp a value-pan offset to what viewRange() can show at a zoom factor. */
export function clampViewOffset(desc, zoom, offset) {
  const [lo, hi] = viewRange(desc, zoom);
  const o = Number(offset) || 0;
  if (desc?.type === 'options' || desc?.type === 'rap') return 0;
  return Math.min(desc.max - hi, Math.max(desc.min - lo, o));
}

/** A "nice" grid step (1, 2, 2.5, 5 × 10^n) at least as large as raw. */
export function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

const MINUS = '−';

/** Option name of an options-lane value ('(none)' for an empty option; the voice colour lane says 'Main'). */
export function optionLabel(desc, v) {
  const opts = desc?.options || [];
  const i = Math.round(Number(v));
  if (!(i >= 0 && i < opts.length)) return '—';
  return opts[i] === '' ? desc.emptyLabel || '(none)' : opts[i];
}

/** "+3.5 dB", "−120 cents" / "−120¢" (short), "75%"; the option name for options lanes. */
export function formatValue(desc, v, { short = false, unit = true } = {}) {
  if (!desc || !Number.isFinite(v)) return '—';
  if (desc.type === 'options') return optionLabel(desc, v);
  const d = desc.decimals || 0;
  let s = Math.abs(v).toFixed(d);
  const zero = Number(s) === 0;
  if (zero) s = (0).toFixed(d);
  const sign = zero ? '' : v < 0 ? MINUS : desc.min < 0 ? '+' : '';
  let u = '';
  if (unit && desc.unit) {
    if (desc.unit === 'cents') u = short ? '¢' : ' cents';
    else if (desc.unit === '%') u = '%';
    else u = ` ${desc.unit}`;
  }
  return sign + s + u;
}

/** One-line beginner description: name, OpenUtau / Synthesizer V equivalent, help, range. */
export function paramTooltip(desc) {
  if (!desc) return '';
  let ou;
  if (desc.type === 'rap') ou = 'Synthesizer V rap parameter';
  else if (desc.kind === 'note') ou = desc.custom ? `project expression ${desc.openutau}${desc.isFlag && desc.flag ? `, UTAU flag ${desc.flag}` : ''}` : `OpenUtau note expression ${desc.openutau}`;
  else if (desc.mode != null) ou = 'Synthesizer V vocal mode';
  else if (desc.custom) ou = `project curve expression ${desc.openutau}`;
  else ou = desc.openutau ? `OpenUtau: ${desc.openutau}` : 'Synthesizer V parameter';
  let range;
  if (desc.type === 'options') range = `Options ${desc.options.map((o, i) => optionLabel(desc, i)).join(', ')}, default ${optionLabel(desc, desc.def)}.`;
  else if (desc.type === 'rap') range = `Tone ${formatValue(desc, desc.min)} to ${formatValue(desc, desc.max)}, intonation ${MINUS}0.5 (falling) to +0.5 (rising); automatic when not set.`;
  else range = `Range ${formatValue(desc, desc.min)} to ${formatValue(desc, desc.max)}, default ${formatValue(desc, desc.def)}.`;
  return `${desc.name} (${ou}). ${desc.help} ${range}`;
}

/** Map a value between lanes: identical lanes keep the value, others keep the relative height. */
export function mapValue(v, from, to) {
  if (!from || !to || from.key === to.key) return v;
  if (from.unit === to.unit && from.min === to.min && from.max === to.max) return v;
  const span = from.max - from.min || 1;
  const t = (v - from.min) / span;
  const out = to.min + t * (to.max - to.min);
  return out < to.min ? to.min : out > to.max ? to.max : out;
}

/** Vertical-deviation tolerance used by "Simplify" for a lane (natural units). */
export function simplifyTolerance(desc) {
  if (!desc) return 1;
  if (desc.unit === 'cents') return 2;
  return Math.max(10 ** -(desc.decimals || 0) / 2, (desc.max - desc.min) * 0.003);
}

/** Next / previous lane key in list order (default: the built-in PARAMS; wraps). */
export function cycleParam(key, dir = 1, list = PARAMS) {
  const src = list && list.length ? list : PARAMS;
  const i = src.findIndex((p) => p.key === key);
  const n = src.length;
  return src[(((i < 0 ? 0 : i) + dir) % n + n) % n].key;
}
