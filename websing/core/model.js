// (1.1.10) websing: copied from Cantora src/core/model.js
// Project data model: constants, descriptors, factories and normalization.
import { id } from './util.js';
import { curveValueAt, isCurveMode } from './curves.js';

export const TICKS_PER_BEAT = 480;
export const FRAME_MS = 5;
export const SAMPLE_RATE = 44100;
/**
 * VoiceSettings.bankId of a new track: '' = automatic, "the default voicebank". There are no built-in voices, so the
 * pure model cannot name one: the app resolves it per language from the installed voicebanks
 * (app.voices.defaultBank(lang) / resolve(''), src/synth/voices/registry.js) and fills it in once voicebanks are
 * available (src/synth/voices/defaults.js); app.createDefaultProject() and cmd.addTrack() fill it right away.
 */
export const DEFAULT_BANK_ID = '';

/**
 * Track (and master) volume range in dB, shared by the mixer faders, the arrangement track headers and the
 * file importers. -24..+12 dB is OpenUtau's fader range (and Synthesizer V's lower bound). Stored values outside
 * it are kept by normalizeProject; UIs and importers clamp to it.
 */
export const TRACK_VOLUME_MIN = -24;
export const TRACK_VOLUME_MAX = 12;

/**
 * Default track colours, in the order new tracks get them (docs/design/ui-redesign.md §4.3): violet first, warm
 * colours last so they are rarely confused with the amber selection.
 */
export const TRACK_COLORS = [
  '#8b5cf6', '#ec4899', '#2dd4bf', '#38bdf8', '#84cc16', '#fb7185',
  '#818cf8', '#34d399', '#d946ef', '#fb923c', '#f59e0b', '#facc15',
];

/**
 * Parameter curves (part-level automation). Natural units, see docs/ARCHITECTURE.md.
 * help: one-sentence beginner explanation shown in tooltips / help panel.
 */
export const CURVES = [
  { id: 'pitd', name: 'Pitch Deviation', abbr: 'PITD', min: -1200, max: 1200, def: 0, unit: 'cents', color: '#ffa06e',
    help: 'Bends the pitch up or down from the notes, in cents (100 cents = 1 semitone).' },
  { id: 'vibe', name: 'Vibrato Envelope', abbr: 'VIBE', min: 0, max: 200, def: 100, unit: '%', color: '#facc15',
    help: 'Scales how strong the vibrato is. 0% removes vibrato, 200% doubles it.' },
  { id: 'dyn', name: 'Loudness', abbr: 'DYN', min: -48, max: 12, def: 0, unit: 'dB', color: '#a685ff',
    help: 'Makes the voice louder or softer over time.' },
  { id: 'tenc', name: 'Tension', abbr: 'TENC', min: -100, max: 100, def: 0, unit: '', color: '#fb7185',
    help: 'Higher tension sounds pressed and bright; lower sounds relaxed and soft.' },
  { id: 'bre', name: 'Breathiness', abbr: 'BRE', min: -100, max: 100, def: 0, unit: '', color: '#38bdf8',
    help: 'Adds or removes air in the voice.' },
  { id: 'voic', name: 'Voicing', abbr: 'VOIC', min: 0, max: 100, def: 100, unit: '%', color: '#34d399',
    help: 'At 0% the voice whispers; at 100% it sings normally.' },
  { id: 'gen', name: 'Gender', abbr: 'GEN', min: -100, max: 100, def: 0, unit: '', color: '#ec4899',
    help: 'Shifts the timbre: positive is deeper / more masculine, negative is lighter / more feminine.' },
  { id: 'shft', name: 'Tone Shift', abbr: 'SHFT', min: -1200, max: 1200, def: 0, unit: 'cents', color: '#f59e0b',
    help: 'Changes the color of the voice as if singing higher or lower, without changing the pitch.' },
  { id: 'mouth', name: 'Mouth Opening', abbr: 'MOUTH', min: -100, max: 100, def: 0, unit: '', color: '#2dd4bf',
    help: 'Opens or closes the mouth: changes vowel brightness and openness.' },
  { id: 'vol', name: 'Volume', abbr: 'VOL', min: 0, max: 200, def: 100, unit: '%', color: '#818cf8',
    help: 'Simple volume multiplier (OpenUtau VOL).' },
];
export const CURVE_MAP = Object.fromEntries(CURVES.map((c) => [c.id, c]));

/**
 * Vocal-mode automation lanes (Synthesizer V `vocalMode_<Name>`): curve id 'mode:<modeId>' (bank.modes[].id).
 * Values are absolute mode weights 0..150 %; where the lane has no points the track's Voice-panel weight
 * (VoiceSettings.modes) applies instead, so the descriptor default (0) is only a drawing baseline.
 */
export const MODE_CURVE_PREFIX = 'mode:';
export const VOCAL_MODE_MAX = 150;
export const modeCurveId = (modeId) => `${MODE_CURVE_PREFIX}${modeId}`;
/** The mode id of a vocal-mode curve id ('mode:soft' -> 'soft'), else null. */
export const modeIdOfCurve = (cid) => (typeof cid === 'string' && cid.startsWith(MODE_CURVE_PREFIX) && cid.length > MODE_CURVE_PREFIX.length ? cid.slice(MODE_CURVE_PREFIX.length) : null);
export const isModeCurve = (cid) => modeIdOfCurve(cid) != null;

const modeDescCache = new Map();
/**
 * Descriptor of a curve id: a built-in CURVES entry, or a synthesized one for a vocal-mode lane ('mode:<id>';
 * pass the bank to get the mode's display name). undefined for unknown ids.
 */
export function curveDescriptor(cid, bank = null) {
  const d = CURVE_MAP[cid];
  if (d) return d;
  const modeId = modeIdOfCurve(cid);
  if (modeId == null) return undefined;
  const m = Array.isArray(bank?.modes) ? bank.modes.find((x) => x && (x.id === modeId || x.name === modeId)) : null;
  const name = m?.name || modeId;
  const key = `${cid}\u0000${name}`;
  let desc = modeDescCache.get(key);
  if (!desc) {
    desc = Object.freeze({
      id: cid, name: `Vocal Mode: ${name}`, abbr: String(name).slice(0, 5).toUpperCase(), min: 0, max: VOCAL_MODE_MAX, def: 0,
      unit: '%', color: '#c4b5fd', dynamic: true, mode: modeId, followsVoice: true,
      help: `Changes how strongly the "${name}" vocal mode is used over time (0-150 %). Where no points are drawn, the weight from the Voice panel applies.`,
    });
    modeDescCache.set(key, desc);
  }
  return desc;
}

/** OpenUtau-style per-note expressions. */
export const NOTE_EXPRESSIONS = [
  { id: 'vel', name: 'Velocity', abbr: 'VEL', min: 0, max: 200, def: 100, unit: '%',
    help: 'Consonant speed: higher values make consonants shorter and snappier.' },
  { id: 'vol', name: 'Volume', abbr: 'VOL', min: 0, max: 200, def: 100, unit: '%',
    help: 'Volume of this note.' },
  { id: 'atk', name: 'Attack', abbr: 'ATK', min: 0, max: 200, def: 100, unit: '%',
    help: 'How strongly the note starts.' },
  { id: 'dec', name: 'Decay', abbr: 'DEC', min: 0, max: 100, def: 0, unit: '%',
    help: 'How much the note fades out toward its end.' },
  { id: 'mod', name: 'Modulation', abbr: 'MOD', min: 0, max: 100, def: 0, unit: '%',
    help: 'How much the original sample pitch movement is kept (UTAU voicebanks).' },
];
const NOTE_EXP_IDS = new Set(NOTE_EXPRESSIONS.map((e) => e.id));

/**
 * Note expressions of a project: the built-in NOTE_EXPRESSIONS followed by the project's custom numerical /
 * options expressions (project.expressions, OpenUtau Project ▸ Expressions). Custom entries get id = abbr and
 * custom: true; an abbr that names a built-in expression is skipped. Curve-type custom expressions are part
 * curves instead (see projectCurves). With a track, descriptors the track overrides (track.expressions[id].def)
 * get that default and `trackDefault: true`.
 */
export function noteExpressions(project, track = null) {
  const out = NOTE_EXPRESSIONS.slice();
  for (const d of Array.isArray(project?.expressions) ? project.expressions : []) {
    if (!d || typeof d.abbr !== 'string' || !d.abbr || NOTE_EXP_IDS.has(d.abbr) || d.type === 'curve') continue;
    out.push({ unit: '', help: '', ...d, id: d.abbr, abbr: d.abbr.toUpperCase(), custom: true });
  }
  return withTrackDefaults(out, track);
}

/**
 * Curve descriptors of a project: CURVES followed by curve-type custom expressions (project.expressions with
 * type 'curve', curve id = abbr) and, when a bank is given, a vocal-mode lane per bank mode ('mode:<id>').
 * With a track, its expression overrides replace the defaults (see noteExpressions).
 */
export function projectCurves(project, bank = null, track = null) {
  const out = CURVES.slice();
  for (const d of Array.isArray(project?.expressions) ? project.expressions : []) {
    if (!d || d.type !== 'curve' || typeof d.abbr !== 'string' || !d.abbr || CURVE_MAP[d.abbr]) continue;
    out.push({ unit: '', color: '#5eead4', help: '', ...d, id: d.abbr, abbr: d.abbr.toUpperCase(), custom: true });
  }
  for (const m of Array.isArray(bank?.modes) ? bank.modes : []) if (m?.id != null) out.push(curveDescriptor(modeCurveId(m.id), bank));
  return withTrackDefaults(out, track);
}

/** Descriptors with a track's expression default overrides applied (copies only for the overridden ones). */
function withTrackDefaults(list, track) {
  const ov = track?.expressions;
  if (!ov || typeof ov !== 'object') return list;
  return list.map((d) => {
    const def = ov[d.id]?.def;
    return Number.isFinite(def) && def !== d.def ? { ...d, def, trackDefault: true } : d;
  });
}

// OpenUtau "Standard" vibrato preset (length 75 %, period 175 ms, depth 25 cents, in 10 %, out 10 %).
// Optional Vibrato field volLink: OpenUtau vibrato "volume link" -100..100 % (the loudness follows the vibrato;
// rendered by render/planner.js). Absent = 0.
export const DEFAULT_VIBRATO = { length: 75, period: 175, depth: 25, in: 10, out: 10, shift: 0, drift: 0 };
export const VIBRATO_OFF = { length: 0, period: 175, depth: 25, in: 10, out: 10, shift: 0, drift: 0 };

/**
 * Voice settings of a track (Synthesizer V Voice panel + OpenUtau singer / phonemizer). A voice part may
 * override any of them with part.voice (Synthesizer V group voice; see effectiveVoice()).
 *   transposeSemitones -12..12, transposeCents -50..50: SV Tuning (Key Shift / Pitch Shift), added to the
 *     rendered pitch of every note.
 *   consonantStrength 0..200 %, consonantDuration 50..200 %: SV Consonant Adjustment (100 = voicebank default).
 *   dictionary: id of the user pronunciation dictionary used for this track ('' = none; settings.userDictionaries).
 *
 * Optional fields (absent = the voicebank's own behaviour; normalizeProject validates them, see VOICE_UNISON_RANGES):
 *   unison?: { voices?, detune?, spreadMs?, voicePart?, seating? }
 *            SV2 Unison: voices 1..8 singers, detune 0..100 cents, spreadMs 0..200 ms timing spread, each field
 *            over the bank's own; voicePart 'soprano' | 'alto' | 'tenor' | 'bass' | … (SVP
 *            choirPartName), seating 0..1 (choirSeatingSeparation). Engines declare `unison` (engines.js).
 *   modeParams?: { [modeId]: { pitch?, timbre?, pronunciation? } }
 *            SV2 per-vocal-mode details, each 0..150 %; a missing value follows the mode's weight (modes[modeId]).
 *            `modes` stays a numeric map. Engines declare `modeParams`.
 */
export function defaultVoiceSettings(bankId = DEFAULT_BANK_ID) {
  return {
    bankId,
    language: 'auto',
    phonemizer: 'auto',
    pitchMode: 'expressive',
    modes: {},
    toneShift: 0,
    gender: 0,
    breathiness: 0,
    tension: 0,
    voicing: 100,
    loudness: 0,
    expression: 100,
    seed: 0,
    flags: '',
    transposeSemitones: 0,
    transposeCents: 0,
    consonantStrength: 100,
    consonantDuration: 100,
    dictionary: '',
  };
}

/** Limits of the numeric VoiceSettings fields (normalizeProject clamps to them). */
export const VOICE_RANGES = Object.freeze({
  transposeSemitones: [-12, 12],
  transposeCents: [-50, 50],
  consonantStrength: [0, 200],
  consonantDuration: [50, 200],
});

/** Limits of the numeric VoiceSettings.unison fields (Synthesizer V Unison; voices is rounded). */
export const VOICE_UNISON_RANGES = Object.freeze({
  voices: [1, 8],
  detune: [0, 100],
  spreadMs: [0, 200],
  seating: [0, 1],
});

/** Validated VoiceSettings.unison (see defaultVoiceSettings), or null when nothing valid is left. */
export function normalizeUnison(u) {
  if (!isObj(u)) return null;
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(VOICE_UNISON_RANGES)) {
    if (!fin(u[k])) continue;
    out[k] = clampN(toNum(u[k]), lo, hi);
  }
  if ('voices' in out) out.voices = Math.round(out.voices);
  if (typeof u.voicePart === 'string' && u.voicePart.trim()) out.voicePart = u.voicePart.trim();
  return Object.keys(out).length ? out : null;
}

/** Aspects of a vocal mode's details (VoiceSettings.modeParams[modeId]). */
export const MODE_PARAM_ASPECTS = Object.freeze(['pitch', 'timbre', 'pronunciation']);

/** Validated VoiceSettings.modeParams ({ [modeId]: { pitch?, timbre?, pronunciation? } }, 0..150 %), or null. */
export function normalizeModeParams(mp) {
  if (!isObj(mp)) return null;
  const out = {};
  for (const [modeId, e] of Object.entries(mp)) {
    if (!modeId || !isObj(e)) continue;
    const r = {};
    for (const a of MODE_PARAM_ASPECTS) if (fin(e[a])) r[a] = clampN(toNum(e[a]), 0, VOCAL_MODE_MAX);
    if (Object.keys(r).length) out[modeId] = r;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Voice settings that apply to a part: the track's voice with the part's own override (part.voice, Synthesizer V
 * group voice) on top. `modes` is replaced, not merged, when the part sets it.
 */
export function effectiveVoice(track, part = null) {
  const base = track?.voice || defaultVoiceSettings();
  const o = part?.voice;
  if (!o || typeof o !== 'object') return base;
  return { ...base, ...o };
}

/**
 * Note factory.
 * Per-phoneme data (OpenUtau UPhonemeOverride / phoneme_expressions), all indexed by phoneme position:
 *   phonemeOverrides: null | [{ index, alias?, preutterDelta?, overlapDelta?, attackDelta?, releaseDelta? }]
 *                     alias replaces the oto alias; deltas are in ms (attack / release: envelope times)
 *   phonemeExps:      null | [{ index, abbr, value }]  per-phoneme value of a note expression or a custom
 *                     expression (project.expressions)
 * mute: true = the note is greyed out and not rendered (Synthesizer V 2.1.1 "Mute notes", Ctrl+M).
 *
 * Optional fields (absent = automatic / inherit; normalizeProject validates them and drops invalid values):
 *   musicalType: 'sing' | 'rap'          Synthesizer V per-note pitch mode (absent = the track's pitch mode)
 *   manualPitch: true                    Synthesizer V 1 per-note "Manual" pitch toggle (SVP instantMode false):
 *                                        no automatic pitch for this note, only its own pitch curve and
 *                                        deviations (absent = follows the track's pitch mode)
 *   expPad: { x, y }                     SV2 Expression Pad, each -1..1 (0,0 = Default). Corners: top-left
 *                                        (-1, 1) Vibrant, top-right (1, 1) Refined, bottom-right (1, -1) Raw,
 *                                        bottom-left (-1, -1) Rigid
 *   vibratoMod: number                   SV "Vibrato Modulation" 0..2 (1 = default) for Sing mode
 *   jitter: number                       SV manual-mode jitter 0..2 (1 = default)
 *   rap: { tone?, intonation?, accent? } SV rap: tone -5..1 semitones, intonation -0.5..0.5, accent (number or id)
 *   offsetMs: number                     SV "Note Offset" -100..100 ms (moves the sung onset, not the note)
 *   phonemeStrengths: number[]           SV per-phoneme strength ratio 0.2..1.8 (1 = 100 %)
 *   phonemeAlts: number[]                SV per-phoneme alternative pronunciation index (0 = default, 1, 2)
 *   phonemizer: string                   OpenUtau per-note phonemizer override (absent = the track's)
 *   evenSyllables: true                  SV "Evenly split note into syllables" (SVP evenSyllableDuration): a lyric
 *                                        with several syllables gives each one the same share of the note
 *                                        (absent = natural timing; engines declare `evenSyllables`)
 *   takes: { active, list: [{ id, pitch, timing, timbre, liked? }] }
 *                                        SV AI Retakes: per-note take seeds; take id 0 = the default take. The
 *                                        renderer combines the active take's seeds with voice.seed (activeTake()).
 */
export function createNote(opts = {}) {
  return {
    id: id('n'),
    position: 0,
    duration: TICKS_PER_BEAT,
    tone: 60,
    lyric: 'la',
    phonemes: null,
    phonemeDurations: null,
    phonemeOffsets: null,
    phonemeOverrides: null,
    phonemeExps: null,
    lang: null,
    pitch: null,
    trans: null,
    vibrato: null,
    exp: { vel: 100, vol: 100, atk: 100, dec: 0, mod: 0, clr: '' },
    detune: 0,
    mute: false,
    ...opts,
    ...(opts.exp ? { exp: { vel: 100, vol: 100, atk: 100, dec: 0, mod: 0, clr: '', ...opts.exp } } : {}),
  };
}

/**
 * Voice part (a Synthesizer V "group"). mute: true = greyed out and not rendered.
 *   voice: null | Partial<VoiceSettings>  group voice override (SV2: a group's Voice panel overrides the track's)
 *   linkId: null | string                 linked parts (SV2 linked groups): every voice part with the same linkId
 *                                         shares ONE notes array, curves object and pitchControls array (same
 *                                         objects at runtime, re-shared by normalizeProject on load); position,
 *                                         duration, name, mute and voice stay per part. See app.cmd link commands.
 *   pitchControls: SV2 smart pitch controls (absolute pitch, see core/curves.js pitchControlAt):
 *                  [{ id, type: 'point', tick, pitch } | { id, type: 'curve', tick, pitch, points: [[dt, dv], …] }]
 *   scale?: { key, scale }                optional group key / scale (Synthesizer V 2.2 group musical scale): key
 *                                         0..11 (C = 0), scale a scale id like the project's ('major', 'minor' …).
 *                                         Absent = the project's key / scale (partScale()); kept per part, also
 *                                         for linked parts. normalizeProject drops an invalid one.
 */
export function createVoicePart(opts = {}) {
  return {
    id: id('p'),
    type: 'voice',
    name: 'Part',
    position: 0,
    duration: TICKS_PER_BEAT * 4 * 4,
    mute: false,
    voice: null,
    linkId: null,
    notes: [],
    curves: {},
    pitchControls: [],
    ...opts,
  };
}

/** Audio part. fadeInMs / fadeOutMs: OpenUtau wave-part fade handles (gain ramps at the part edges, ms). */
export function createAudioPart(opts = {}) {
  return {
    id: id('p'),
    type: 'audio',
    name: 'Audio',
    position: 0,
    duration: TICKS_PER_BEAT * 4,
    assetId: '',
    fileName: '',
    fileDurationMs: 0,
    skipMs: 0,
    gain: 0,
    fadeInMs: 0,
    fadeOutMs: 0,
    ...opts,
  };
}

/**
 * Track factory. Optional fields kept by normalizeProject:
 *   fx?: object          per-track effects (OpenUtau Track Polish / SV2 effects); shape and defaults are owned
 *                        by src/audio/fx.js (app.audio.setTrackFx / getTrackFx). Absent or null = no effects.
 *   renderEnabled?: bool bounce this track in File ▸ Export stems (remembered by the export dialog, SV
 *                        renderEnabled). Absent = follow the track's mute / solo state.
 *   expressions?: { [abbr]: { def?, ...rest } }
 *                        per-track expression overrides (OpenUtau track_expressions): `def` replaces the default
 *                        value of the built-in or project expression `abbr` on this track (notes / curves without
 *                        their own value use it); other descriptor keys are kept for file round trips. Absent or
 *                        empty = the project defaults. See expressionDefault() / cmd.setTrackExpression().
 */
export function createTrack(opts = {}, index = 0) {
  const { voice, ...rest } = opts;
  return {
    id: id('t'),
    name: `Track ${index + 1}`,
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    mute: false,
    solo: false,
    volume: 0,
    pan: 0,
    voice: { ...defaultVoiceSettings(), ...(voice || {}) },
    parts: [],
    ...rest,
  };
}

export function createProject(opts = {}) {
  const track = createTrack({}, 0);
  track.parts.push(createVoicePart({ name: 'Part 1' }));
  return {
    format: 'cantora',
    version: 1,
    name: 'Untitled',
    resolution: TICKS_PER_BEAT,
    tempos: [{ tick: 0, bpm: 120 }],
    timeSignatures: [{ bar: 0, beatPerBar: 4, beatUnit: 4 }],
    key: 0,
    scale: 'major',
    masterVolume: 0,
    tracks: [track],
    // Custom expression descriptors (OpenUtau project expressions beyond the built-in ones):
    // [{ abbr, name, type: 'numerical'|'options'|'curve', min, max, def, flag, options?, skipIfDefault? }]
    // (see noteExpressions() / projectCurves()).
    expressions: [],
    // Parameter-panel expression slots saved with the project (OpenUtau exp_selectors, Alt+1 … Alt+0): null =
    // the user's own slots (setting 'paramSlots'), else up to 10 lane keys ('dyn', 'exp:vel', …).
    expSelectors: null,
    meta: { author: '', comment: '', createdWith: 'Cantora Studio' },
    ...opts,
  };
}

// ------------------------------------------------------------------------------------ normalization
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Number from a number or numeric string; NaN otherwise. */
const toNum = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const fin = (v) => Number.isFinite(toNum(v));
const finOr = (v, def) => (fin(v) ? toNum(v) : def);
const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const BEAT_UNITS = new Set([1, 2, 4, 8, 16, 32, 64]);

function normTempos(list) {
  const out = [];
  for (const t of Array.isArray(list) ? list : []) {
    if (!isObj(t)) continue;
    const tick = toNum(t.tick ?? 0);
    const bpm = toNum(t.bpm);
    if (!Number.isFinite(tick) || tick < 0 || !Number.isFinite(bpm) || bpm <= 0) continue;
    out.push({ ...t, tick: Math.round(tick), bpm: clampN(bpm, 10, 1000) });
  }
  out.sort((a, b) => a.tick - b.tick);
  // Duplicate ticks: the later entry wins.
  const dedup = [];
  for (const t of out) {
    if (dedup.length && dedup[dedup.length - 1].tick === t.tick) dedup[dedup.length - 1] = t;
    else dedup.push(t);
  }
  if (!dedup.length) dedup.push({ tick: 0, bpm: 120 });
  dedup[0].tick = 0; // the first tempo applies from the start
  return dedup;
}

function normTimeSignatures(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!isObj(s)) continue;
    const { numerator, denominator, ...rest } = s;
    const bar = toNum(s.bar ?? 0);
    const beatPerBar = toNum(s.beatPerBar ?? numerator);
    const beatUnit = toNum(s.beatUnit ?? denominator);
    if (!Number.isInteger(bar) || bar < 0) continue;
    if (!Number.isInteger(beatPerBar) || beatPerBar < 1 || beatPerBar > 64) continue;
    if (!BEAT_UNITS.has(beatUnit)) continue;
    out.push({ ...rest, bar, beatPerBar, beatUnit });
  }
  out.sort((a, b) => a.bar - b.bar);
  const dedup = [];
  for (const s of out) {
    if (dedup.length && dedup[dedup.length - 1].bar === s.bar) dedup[dedup.length - 1] = s;
    else dedup.push(s);
  }
  if (!dedup.length) dedup.push({ bar: 0, beatPerBar: 4, beatUnit: 4 });
  dedup[0].bar = 0; // the first signature applies from the start
  return dedup;
}

/** { [cid]: { xs, ys, mode? } } with equal-length finite arrays, sorted by x; mode kept when valid. */
function normCurves(curves) {
  const out = {};
  if (!isObj(curves)) return out;
  for (const [cid, c] of Object.entries(curves)) {
    if (!isObj(c) || !Array.isArray(c.xs) || !Array.isArray(c.ys)) continue;
    const n = Math.min(c.xs.length, c.ys.length);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const x = toNum(c.xs[i]);
      const y = toNum(c.ys[i]);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
    }
    let sorted = true;
    for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[i - 1][0]) { sorted = false; break; }
    if (!sorted) pts.sort((a, b) => a[0] - b[0]); // stable: equal x keeps the original order
    out[cid] = { xs: pts.map((q) => q[0]), ys: pts.map((q) => q[1]) };
    const mode = typeof c.mode === 'string' ? c.mode.toLowerCase() : '';
    if (mode && mode !== 'linear' && isCurveMode(mode)) out[cid].mode = mode;
  }
  return out;
}

/** Validated smart pitch controls (see createVoicePart), sorted by tick. */
export function normalizePitchControls(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    if (!isObj(c)) continue;
    const tick = toNum(c.tick ?? c.pos);
    const pitch = toNum(c.pitch);
    if (!Number.isFinite(tick) || !Number.isFinite(pitch)) continue;
    const r = { ...c, id: c.id != null && c.id !== '' ? String(c.id) : id('pc'), tick, pitch: clampN(pitch, 0, 127) };
    delete r.pos;
    if (c.type === 'curve') {
      const raw = Array.isArray(c.points) ? c.points : [];
      const pts = [];
      // [[dt, dv], …] or SVP's flat [dt0, dv0, dt1, dv1, …]
      if (raw.length && !Array.isArray(raw[0])) for (let i = 0; i + 1 < raw.length; i += 2) pts.push([toNum(raw[i]), toNum(raw[i + 1])]);
      else for (const p of raw) if (Array.isArray(p)) pts.push([toNum(p[0]), toNum(p[1])]);
      const ok = pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      ok.sort((a, b) => a[0] - b[0]);
      if (!ok.length) continue;
      r.type = 'curve';
      r.points = ok;
    } else {
      r.type = 'point';
      delete r.points;
    }
    out.push(r);
  }
  out.sort((a, b) => a.tick - b.tick);
  return out;
}

/** Validated per-note retake list (see createNote), or null. */
export function normalizeTakes(t) {
  if (!isObj(t) || !Array.isArray(t.list)) return null;
  const list = [];
  const seen = new Set();
  for (const k of t.list) {
    if (!isObj(k)) continue;
    const kid = toNum(k.id);
    if (!Number.isInteger(kid) || kid < 0 || seen.has(kid)) continue;
    seen.add(kid);
    const r = { id: kid, pitch: Math.round(finOr(k.pitch, 0)), timing: Math.round(finOr(k.timing, 0)), timbre: Math.round(finOr(k.timbre, 0)) };
    if (k.liked) r.liked = true;
    list.push(r);
  }
  if (!list.length) return null;
  const active = toNum(t.active);
  return { active: seen.has(active) ? active : list[0].id, list };
}

/**
 * The active retake of a note ({ id, pitch, timing, timbre }), or null when the note has no takes. Seeds are
 * offsets combined with voice.seed; the default take (id 0) normally has all seeds 0.
 */
export function activeTake(note) {
  const t = note?.takes;
  if (!t || !Array.isArray(t.list)) return null;
  return t.list.find((x) => x && x.id === t.active) || null;
}

const finiteArray = (a) => (Array.isArray(a) ? a.map((v) => toNum(v)).map((v) => (Number.isFinite(v) ? v : 0)) : null);

/** Validated per-phoneme overrides (null when empty / invalid). */
export function normalizePhonemeOverrides(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const o of list) {
    if (!isObj(o)) continue;
    const index = toNum(o.index);
    if (!Number.isInteger(index) || index < 0) continue;
    const r = { index };
    if (typeof o.alias === 'string' && o.alias !== '') r.alias = o.alias;
    for (const k of ['preutterDelta', 'overlapDelta', 'attackDelta', 'releaseDelta']) {
      if (fin(o[k]) && toNum(o[k]) !== 0) r[k] = toNum(o[k]);
    }
    if (Object.keys(r).length > 1) out.push(r);
  }
  out.sort((a, b) => a.index - b.index);
  const dedup = [];
  for (const r of out) {
    if (dedup.length && dedup[dedup.length - 1].index === r.index) Object.assign(dedup[dedup.length - 1], r);
    else dedup.push(r);
  }
  return dedup.length ? dedup : null;
}

/** Validated per-phoneme expression values (null when empty / invalid). */
export function normalizePhonemeExps(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const seen = new Map();
  for (const o of list) {
    if (!isObj(o)) continue;
    const index = toNum(o.index);
    if (!Number.isInteger(index) || index < 0 || typeof o.abbr !== 'string' || !o.abbr || !fin(o.value)) continue;
    const r = { index, abbr: o.abbr, value: toNum(o.value) };
    const key = `${index}\u0000${o.abbr}`;
    if (seen.has(key)) out[seen.get(key)] = r; // later wins
    else {
      seen.set(key, out.length);
      out.push(r);
    }
  }
  out.sort((a, b) => a.index - b.index || (a.abbr < b.abbr ? -1 : a.abbr > b.abbr ? 1 : 0));
  return out.length ? out : null;
}

const EXP_DEFAULTS = { vel: 100, vol: 100, atk: 100, dec: 0, mod: 0 };

/** A normalized note, or null when it has no usable position / duration / tone. */
function normNote(n) {
  if (!isObj(n)) return null;
  const position = toNum(n.position);
  const duration = toNum(n.duration);
  const tone = toNum(n.tone);
  if (!Number.isFinite(position) || !Number.isFinite(duration) || !Number.isFinite(tone)) return null;
  const src = { ...n };
  if (!isObj(src.exp)) delete src.exp;
  if ('lyric' in src) src.lyric = typeof src.lyric === 'string' ? src.lyric : String(src.lyric ?? '');
  const nn = createNote(src);
  if (n.id != null && n.id !== '') nn.id = String(n.id);
  nn.position = Math.round(position);
  nn.duration = Math.max(1, Math.round(duration));
  nn.tone = clampN(Math.round(tone), 0, 127);
  for (const [k, def] of Object.entries(EXP_DEFAULTS)) {
    nn.exp[k] = fin(nn.exp[k]) ? toNum(nn.exp[k]) : def;
  }
  if (typeof nn.exp.clr !== 'string') nn.exp.clr = nn.exp.clr == null ? '' : String(nn.exp.clr);
  if (nn.phonemes != null && typeof nn.phonemes !== 'string') nn.phonemes = Array.isArray(nn.phonemes) ? nn.phonemes.join(' ') : null;
  nn.phonemeDurations = finiteArray(nn.phonemeDurations);
  nn.phonemeOffsets = finiteArray(nn.phonemeOffsets);
  nn.phonemeOverrides = normalizePhonemeOverrides(nn.phonemeOverrides);
  nn.phonemeExps = normalizePhonemeExps(nn.phonemeExps);
  if (nn.lang != null && typeof nn.lang !== 'string') nn.lang = null;
  if (nn.pitch != null) {
    if (!isObj(nn.pitch) || !Array.isArray(nn.pitch.points)) nn.pitch = null;
    else {
      const points = nn.pitch.points.filter((q) => isObj(q) && fin(q.x) && fin(q.y)).map((q) => ({ ...q, x: toNum(q.x), y: toNum(q.y) }));
      nn.pitch = { ...nn.pitch, points, snapFirst: nn.pitch.snapFirst !== false };
    }
  }
  if (nn.trans != null && !isObj(nn.trans)) nn.trans = null;
  if (nn.vibrato != null) {
    if (!isObj(nn.vibrato)) nn.vibrato = null;
    else {
      const v = { ...nn.vibrato };
      for (const k of Object.keys(DEFAULT_VIBRATO)) if (k in v && !fin(v[k])) v[k] = VIBRATO_OFF[k];
      if ('volLink' in v) {
        if (fin(v.volLink)) v.volLink = clampN(toNum(v.volLink), -100, 100);
        else delete v.volLink;
      }
      nn.vibrato = v;
    }
  }
  nn.detune = finOr(nn.detune, 0);
  nn.mute = !!nn.mute;
  normNoteOptional(nn);
  return nn;
}

const dropUnless = (o, k, ok) => {
  if (k in o && !ok) delete o[k];
};

/** Validate the optional Synthesizer V / OpenUtau note fields (see createNote); invalid ones are removed. */
function normNoteOptional(nn) {
  dropUnless(nn, 'musicalType', nn.musicalType === 'sing' || nn.musicalType === 'rap');
  // Only `true` is stored (absent = the track's pitch mode).
  dropUnless(nn, 'manualPitch', nn.manualPitch === true);
  if ('expPad' in nn) {
    const p = nn.expPad;
    if (isObj(p) && (fin(p.x) || fin(p.y))) nn.expPad = { x: clampN(finOr(p.x, 0), -1, 1), y: clampN(finOr(p.y, 0), -1, 1) };
    else delete nn.expPad;
  }
  for (const [k, lo, hi] of [['vibratoMod', 0, 2], ['jitter', 0, 2], ['offsetMs', -100, 100]]) {
    if (!(k in nn)) continue;
    if (fin(nn[k])) nn[k] = clampN(toNum(nn[k]), lo, hi);
    else delete nn[k];
  }
  if ('rap' in nn) {
    const r = nn.rap;
    const out = {};
    if (isObj(r)) {
      if (fin(r.tone)) out.tone = clampN(toNum(r.tone), -5, 1);
      if (fin(r.intonation)) out.intonation = clampN(toNum(r.intonation), -0.5, 0.5);
      if (fin(r.accent)) out.accent = toNum(r.accent);
      else if (typeof r.accent === 'string' && r.accent) out.accent = r.accent;
    }
    if (Object.keys(out).length) nn.rap = out;
    else delete nn.rap;
  }
  if ('phonemeStrengths' in nn) {
    if (Array.isArray(nn.phonemeStrengths)) nn.phonemeStrengths = nn.phonemeStrengths.map((v) => (fin(v) ? clampN(toNum(v), 0.2, 1.8) : 1));
    else delete nn.phonemeStrengths;
  }
  if ('phonemeAlts' in nn) {
    if (Array.isArray(nn.phonemeAlts)) nn.phonemeAlts = nn.phonemeAlts.map((v) => (fin(v) ? Math.max(0, Math.round(toNum(v))) : 0));
    else delete nn.phonemeAlts;
  }
  dropUnless(nn, 'phonemizer', typeof nn.phonemizer === 'string' && nn.phonemizer !== '' && nn.phonemizer !== 'auto');
  // Only `true` is stored (false / absent = natural syllable timing).
  dropUnless(nn, 'evenSyllables', nn.evenSyllables === true);
  if ('takes' in nn) {
    const t = normalizeTakes(nn.takes);
    if (t) nn.takes = t;
    else delete nn.takes;
  }
}

function normVoicePart(part) {
  const np = createVoicePart({ ...part, type: 'voice' });
  if (part.id != null && part.id !== '') np.id = String(part.id);
  np.curves = normCurves(part.curves);
  np.notes = (Array.isArray(part.notes) ? part.notes : []).map(normNote).filter(Boolean);
  np.notes.sort((a, b) => a.position - b.position);
  np.mute = !!np.mute;
  np.voice = isObj(np.voice) ? normVoiceFields({ ...np.voice }) : null;
  if (np.voice && !Object.keys(np.voice).length) np.voice = null;
  np.linkId = np.linkId != null && np.linkId !== '' ? String(np.linkId) : null;
  np.pitchControls = normalizePitchControls(np.pitchControls);
  if ('scale' in np) {
    const sc = normalizePartScale(np.scale);
    if (sc) np.scale = sc;
    else delete np.scale;
  }
  return np;
}

const wrapKey = (k) => ((Math.round(toNum(k)) % 12) + 12) % 12;

/** A valid part key / scale ({ key: 0..11, scale: non-empty string }) or null. */
export function normalizePartScale(v) {
  if (!isObj(v) || !fin(v.key) || typeof v.scale !== 'string' || !v.scale.trim()) return null;
  return { key: wrapKey(v.key), scale: v.scale.trim() };
}

/** The key / scale that applies to a part: its own (part.scale) or the project's. */
export function partScale(project, part) {
  const own = normalizePartScale(part?.scale);
  if (own) return own;
  return {
    key: fin(project?.key) ? wrapKey(project.key) : 0,
    scale: typeof project?.scale === 'string' && project.scale ? project.scale : 'major',
  };
}

function normAudioPart(part) {
  const np = createAudioPart(part);
  if (part.id != null && part.id !== '') np.id = String(part.id);
  np.fileDurationMs = Math.max(0, finOr(np.fileDurationMs, 0));
  np.skipMs = finOr(np.skipMs, 0);
  np.gain = finOr(np.gain, 0);
  np.fadeInMs = Math.max(0, finOr(np.fadeInMs, 0));
  np.fadeOutMs = Math.max(0, finOr(np.fadeOutMs, 0));
  if (typeof np.assetId !== 'string') np.assetId = np.assetId == null ? '' : String(np.assetId);
  return np;
}

/** Clamp the numeric VoiceSettings fields that have a fixed range (VOICE_RANGES); others are left alone. */
function normVoiceFields(v) {
  for (const [k, [lo, hi]] of Object.entries(VOICE_RANGES)) {
    if (!(k in v)) continue;
    if (fin(v[k])) v[k] = clampN(toNum(v[k]), lo, hi);
    else delete v[k];
  }
  if ('transposeSemitones' in v) v.transposeSemitones = Math.round(v.transposeSemitones);
  if ('dictionary' in v && typeof v.dictionary !== 'string') v.dictionary = v.dictionary == null ? '' : String(v.dictionary);
  if ('unison' in v) {
    const u = normalizeUnison(v.unison);
    if (u) v.unison = u;
    else delete v.unison;
  }
  if ('modeParams' in v) {
    const mp = normalizeModeParams(v.modeParams);
    if (mp) v.modeParams = mp;
    else delete v.modeParams;
  }
  return v;
}

function normPart(part) {
  if (!isObj(part)) return null;
  const hasPos = part.position !== undefined && part.position !== null;
  if (hasPos && !fin(part.position)) return null;
  const hasDur = part.duration !== undefined && part.duration !== null;
  const durOk = hasDur && fin(part.duration) && toNum(part.duration) > 0;
  if (hasDur && !durOk && part.type === 'audio') return null;
  const src = { ...part, position: hasPos ? Math.max(0, Math.round(toNum(part.position))) : 0 };
  if (durOk) src.duration = Math.max(1, Math.round(toNum(part.duration)));
  else delete src.duration;
  if (part.type === 'audio') return normAudioPart(src);
  const np = normVoicePart(src);
  if (!durOk) np.duration = fittedPartDuration(np);
  return np;
}

function normTrack(t, i) {
  const voice = { ...defaultVoiceSettings(), ...normVoiceFields({ ...(isObj(t.voice) ? t.voice : {}) }) };
  const nt = createTrack({ ...t, voice }, i);
  if (t.id != null && t.id !== '') nt.id = String(t.id);
  nt.mute = !!nt.mute;
  nt.solo = !!nt.solo;
  nt.volume = finOr(nt.volume, 0);
  nt.pan = clampN(finOr(nt.pan, 0), -1, 1);
  if (typeof nt.name !== 'string') nt.name = nt.name == null ? `Track ${i + 1}` : String(nt.name);
  if ('fx' in nt && !isObj(nt.fx)) delete nt.fx;
  if ('renderEnabled' in nt && typeof nt.renderEnabled !== 'boolean') delete nt.renderEnabled;
  if ('expressions' in nt) {
    const ex = normalizeTrackExpressions(nt.expressions);
    if (ex) nt.expressions = ex;
    else delete nt.expressions;
  }
  nt.parts = (Array.isArray(t.parts) ? t.parts : []).map(normPart).filter(Boolean);
  return nt;
}

/**
 * Validated per-track expression overrides (Track.expressions): a map { [abbr]: { def?, … } }, or OpenUtau's list
 * form [{ abbr, def | default_value, … }]. Numeric min / max / def are kept when finite (default_value is read as
 * def); an entry with no fields left is dropped. null when nothing is left.
 */
export function normalizeTrackExpressions(ex) {
  const entries = Array.isArray(ex)
    ? ex.filter((d) => isObj(d) && typeof d.abbr === 'string' && d.abbr).map((d) => [d.abbr, d])
    : isObj(ex) ? Object.entries(ex) : [];
  const out = {};
  for (const [abbr, d] of entries) {
    if (!abbr || !isObj(d)) continue;
    const { abbr: _a, default_value: dv, ...rest } = d;
    const r = { ...rest };
    if (!('def' in r) && dv !== undefined) r.def = dv;
    for (const k of ['min', 'max', 'def']) {
      if (!(k in r)) continue;
      if (fin(r[k])) r[k] = toNum(r[k]);
      else delete r[k];
    }
    if (Object.keys(r).length) out[abbr] = r;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Default value of an expression / curve abbr on a track: the track's override (track.expressions[abbr].def), else
 * the project's custom expression default (project.expressions), else the built-in note expression or curve
 * default, else `fallback`.
 */
export function expressionDefault(project, abbr, track = null, fallback = 0) {
  const own = track?.expressions?.[abbr]?.def;
  if (Number.isFinite(own)) return own;
  const custom = Array.isArray(project?.expressions) ? project.expressions.find((d) => d && d.abbr === abbr) : null;
  if (custom && Number.isFinite(custom.def)) return custom.def;
  const builtin = NOTE_EXPRESSIONS.find((e) => e.id === abbr) || CURVE_MAP[abbr];
  if (builtin && Number.isFinite(builtin.def)) return builtin.def;
  return fallback;
}

/** Comparable content of a voice part for linking: notes (without ids), curves and pitch controls. */
function linkContentKey(part) {
  return JSON.stringify([
    part.notes.map(({ id: _id, ...rest }) => rest),
    part.curves,
    part.pitchControls.map(({ id: _id, ...rest }) => rest),
  ]);
}

/**
 * Re-share the content of linked voice parts (same linkId) after loading: members with identical content get
 * the first member's notes / curves / pitchControls objects. Members whose content differs (an edited copy)
 * are split off into their own link group (or unlinked when alone), so no data is lost. A lone linkId is cleared.
 */
function relinkParts(tracks) {
  const groups = new Map();
  for (const t of tracks) for (const p of t.parts) {
    if (p.type !== 'voice' || p.linkId == null) continue;
    if (!groups.has(p.linkId)) groups.set(p.linkId, []);
    groups.get(p.linkId).push(p);
  }
  for (const [lid, parts] of groups) {
    const byKey = new Map();
    for (const p of parts) {
      const k = linkContentKey(p);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(p);
    }
    let first = true;
    for (const set of byKey.values()) {
      const linkId = set.length < 2 ? null : first ? lid : id('lk');
      first = first && set.length < 2;
      const src = set[0];
      for (const p of set) {
        p.linkId = linkId;
        if (p === src || !linkId) continue;
        p.notes = src.notes;
        p.curves = src.curves;
        p.pitchControls = src.pitchControls;
      }
    }
  }
  // Note ids must be unique outside shared (linked) notes arrays: re-id duplicates (copies, edited files).
  const seenArrays = new Set();
  const seenIds = new Set();
  for (const t of tracks) for (const p of t.parts) {
    if (p.type !== 'voice' || seenArrays.has(p.notes)) continue;
    seenArrays.add(p.notes);
    for (const n of p.notes) {
      if (seenIds.has(n.id)) n.id = id('n');
      seenIds.add(n.id);
    }
  }
}

function normExpressions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const d of list) {
    if (!isObj(d) || typeof d.abbr !== 'string' || !d.abbr || seen.has(d.abbr)) continue;
    seen.add(d.abbr);
    const r = { ...d, name: typeof d.name === 'string' && d.name ? d.name : d.abbr };
    for (const k of ['min', 'max', 'def']) if (k in r) r[k] = finOr(r[k], 0);
    out.push(r);
  }
  return out;
}

/**
 * Fill missing fields, drop invalid entries and fix ordering so imported or older projects are safe to use
 * (bad tempos / time signatures, notes without a position, null expressions, malformed curves …).
 * Mutates and returns the project object (a new object when `p` is not an object).
 */
export function normalizeProject(p) {
  if (!isObj(p)) p = {};
  const base = createProject();
  for (const k of ['format', 'version', 'name', 'resolution', 'key', 'scale', 'masterVolume']) {
    if (p[k] === undefined || p[k] === null) p[k] = base[k];
  }
  if (typeof p.name !== 'string') p.name = String(p.name);
  if (!fin(p.resolution) || toNum(p.resolution) <= 0) p.resolution = base.resolution;
  else p.resolution = toNum(p.resolution);
  p.key = fin(p.key) ? ((Math.round(toNum(p.key)) % 12) + 12) % 12 : 0;
  p.masterVolume = finOr(p.masterVolume, 0);
  if (typeof p.scale !== 'string') p.scale = base.scale;
  p.meta = { ...base.meta, ...(isObj(p.meta) ? p.meta : {}) };
  p.tempos = normTempos(p.tempos);
  p.timeSignatures = normTimeSignatures(p.timeSignatures);
  p.expressions = normExpressions(p.expressions);
  p.expSelectors = Array.isArray(p.expSelectors)
    ? p.expSelectors.slice(0, 10).map((s) => (s == null ? '' : String(s)))
    : null;
  p.tracks = (Array.isArray(p.tracks) ? p.tracks : []).filter(isObj).map(normTrack);
  relinkParts(p.tracks);
  return p;
}

export const noteEnd = (n) => n.position + n.duration;
export const partEnd = (p) => p.position + p.duration;

/**
 * Sample a part curve at a part-relative tick (the curve's interpolation mode, linear by default; the default
 * value outside the points). Custom expression / vocal-mode lanes default to 0 unless `def` is given.
 */
export function sampleCurve(part, cid, tick, def = curveDescriptor(cid)?.def ?? 0) {
  const c = part.curves?.[cid];
  if (!c || !c.xs.length) return def;
  if (c.mode && c.mode !== 'linear') return curveValueAt(c, tick, def);
  const { xs, ys } = c;
  if (tick < xs[0] || tick > xs[xs.length - 1]) return def;
  let lo = 0;
  let hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= tick) lo = mid;
    else hi = mid;
  }
  if (xs[hi] === xs[lo]) return ys[hi];
  const t = (tick - xs[lo]) / (xs[hi] - xs[lo]);
  return ys[lo] + (ys[hi] - ys[lo]) * t;
}

/** Ensure part.duration covers all notes (rounded up to a bar of 4/4). Returns the needed duration. */
export function fittedPartDuration(part, minimum = 0) {
  let end = minimum;
  for (const n of part.notes || []) end = Math.max(end, noteEnd(n));
  const bar = TICKS_PER_BEAT * 4;
  return Math.max(part.duration || 0, Math.ceil(end / bar) * bar);
}

export function isRestLyric(lyric) {
  const l = String(lyric ?? '').trim();
  return l === '' || l === 'R' || l === 'r' || l === 'sil' || l === 'pau';
}
// Extension (melisma) lyrics: the note continues the previous syllable. Same rule as the phonemizers
// (src/synth/phonemizers/index.js re-exports this one): '-', '+', '+~', '+*', '~', '～', 'ー', '−', '–', any
// lyric of two or more characters starting with '+' (OpenUtau '+2' = align with the 2nd phoneme, '+x' …) and
// runs of extension marks ('--', '~~', 'ーー').
const EXTENSION_LYRICS = new Set(['-', '+', '+~', '+*', '~', '～', 'ー', '−', '–']);
const MULTI_EXTENSION_RE = /^[-~−–～ー]{2,}$/;
const ALIGN_EXTENSION_RE = /^\+(\d+)$/;
const lyricText = (lyric) => (typeof lyric === 'string' ? lyric : lyric == null ? '' : String(lyric)).normalize('NFC').trim();

/** True for an extension (melisma) lyric: the note sings on the previous note's syllable. */
export function isExtensionLyric(lyric) {
  const l = lyricText(lyric);
  return EXTENSION_LYRICS.has(l) || (l.length > 1 && l[0] === '+') || MULTI_EXTENSION_RE.test(l);
}

/**
 * OpenUtau '+N' extension: the note starts at the N-th phoneme (1-based) of the syllable it extends. Returns N,
 * or null for every other lyric (engines without phoneme alignment treat '+N' as a plain extension).
 */
export function extensionAlignIndex(lyric) {
  const m = ALIGN_EXTENSION_RE.exec(lyricText(lyric));
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : null;
}
