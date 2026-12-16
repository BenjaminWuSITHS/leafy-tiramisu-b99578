// (1.1.10) websing: copied from Cantora src/synth/render/pitch.js
// Pitch model (pure, no DOM): turns notes + pitch curves into a per-frame pitch line in MIDI cents.
//
//   final(t) = step(t)                         note tone*100 + detune (OpenUtau phrase fill rule)
//            + transitions(t)                  OpenUtau pitch points, or Synthesizer V style automatic
//                                              transitions (sigmoid + overshoot / preparation / scoop / fall)
//              (smart pitch controls, when given, replace step + transitions where they apply)
//            + vibrato(t) * vibe(t) / 100      OpenUtau vibrato semantics, or the voice's automatic vibrato
//            + pitd(t)                         Pitch Deviation curve (cents)
//            + humanize(t)                     slow deterministic drift from voice.seed (scaled by note.jitter)
//
// Per note, the Synthesizer V fields musicalType / expPad (noteVoice), vibratoMod, rap and the pitch retake
// (noteSeed) adjust the mode, expression and random variation. Frames outside every note group (plus optional
// extension) are NaN (= silence / no pitch). Every time value is in ms in one consistent time base.
import * as model from '../../core/model.js';
import { hash32 } from './hash.js';

const { FRAME_MS, DEFAULT_VIBRATO } = model;
// optional core helpers (namespace import: this module keeps working with an older core/model.js)
const VOICE_RANGES = model.VOICE_RANGES || { transposeSemitones: [-12, 12], transposeCents: [-50, 50] };
const activeTakeOf = typeof model.activeTake === 'function' ? model.activeTake : (note) => {
  const t = note?.takes;
  return t && Array.isArray(t.list) ? t.list.find((x) => x && x.id === t.active) || null : null;
};

// ------------------------------------------------------------------ presets / descriptors (UI helpers)

/** OpenUtau portamento presets: length and start in ms. */
export const PORTAMENTO_PRESETS = [
  { id: 'standard', name: 'Standard', length: 80, start: -40 },
  { id: 'fast', name: 'Fast', length: 50, start: -25 },
  { id: 'slow', name: 'Slow', length: 120, start: -60 },
  { id: 'snap', name: 'Snap', length: 2, start: -1 },
];

/** OpenUtau vibrato presets (length %, period ms, depth cents, in %, out %, shift %, drift %, volume link %). */
export const VIBRATO_PRESETS = [
  { id: 'standard', name: 'Standard', length: 75, period: 175, depth: 25, in: 10, out: 10, shift: 0, drift: 0, volLink: 0 },
  { id: 'utau-default', name: 'UTAU Default', length: 65, period: 180, depth: 35, in: 20, out: 20, shift: 0, drift: 0, volLink: 0 },
  { id: 'utau-strong', name: 'UTAU Strong', length: 65, period: 210, depth: 55, in: 25, out: 25, shift: 0, drift: 0, volLink: 0 },
  { id: 'utau-weak', name: 'UTAU Weak', length: 65, period: 165, depth: 20, in: 25, out: 25, shift: 0, drift: 0, volLink: 0 },
];

/** Vibrato field ranges [min, max] (OpenUtau clamps). */
export const VIBRATO_RANGES = {
  length: [0, 100], period: [5, 500], depth: [0, 200], in: [0, 100], out: [0, 100], shift: [0, 100], drift: [-100, 100],
  volLink: [-100, 100],
};

/** Synthesizer V style transition ranges (ms / semitones). */
export const TRANSITION_RANGES = {
  offset: [-500, 500], durLeft: [0, 500], durRight: [0, 500], depthLeft: [-6, 6], depthRight: [-6, 6],
};

/** Pitch modes (VoiceSettings.pitchMode) with beginner explanations. */
export const PITCH_MODES = [
  { id: 'expressive', name: 'Expressive', help: 'Natural singing: smooth slides between notes with a little overshoot, a soft scoop into phrases and automatic vibrato on long notes.' },
  { id: 'stable', name: 'Stable', help: 'Clean and steady: shorter slides, almost no overshoot and a lighter vibrato.' },
  { id: 'manual', name: 'Manual', help: 'Classic OpenUtau behaviour: plain portamento points you can edit by hand, no automatic ornaments, and vibrato only on the notes where you turn it on.' },
  { id: 'rap', name: 'Rap', help: 'Speech-like delivery: quick transitions, falling intonation on each note and no vibrato.' },
];

/**
 * Default pitch behaviour of every voicebank (UTAU, DiffSinger, imported) that does not ship its own
 * `pitchDefaults`: automatic vibrato { rate Hz, depth cents, delay ms, fadeIn ms, minNoteMs, drift } and transition
 * { ms, overshoot cents, preparation cents }.
 */
export const GENERIC_PITCH_DEFAULTS = Object.freeze({
  vibrato: Object.freeze({ rate: 1000 / 180, depth: 30, delay: 260, fadeIn: 200, minNoteMs: 480, drift: 0.08 }),
  portamento: Object.freeze({ ms: 80, overshoot: 10, preparation: 5 }),
});
/** Same as GENERIC_PITCH_DEFAULTS (the name older modules import). */
export const UTAU_PITCH_DEFAULTS = GENERIC_PITCH_DEFAULTS;

const MODE = {
  expressive: { points: false, port: 1.0, prep: 1.0, over: 1.0, scoop: 35, fall: 30, vib: 1.0, human: 1.0, jitterMs: 8, rap: false },
  stable: { points: false, port: 0.75, prep: 0.35, over: 0.35, scoop: 12, fall: 10, vib: 0.55, human: 0.35, jitterMs: 3, rap: false },
  // Manual = OpenUtau: no automatic vibrato (new notes have vibrato length 0); only an explicit note.vibrato sounds.
  manual: { points: true, port: 1.0, prep: 0, over: 0, scoop: 0, fall: 0, vib: 0, human: 0, jitterMs: 0, rap: false },
  rap: { points: false, port: 0.55, prep: 0, over: 0.2, scoop: 0, fall: 0, vib: 0, human: 0.8, jitterMs: 10, rap: true },
};

export const HUMANIZE_CENTS = 3.5; // drift amplitude (RMS-ish) at 100 % expression in expressive mode
/** A gap longer than this before / after a note makes a fresh attack (scoop) / a phrase end (fall). */
export const NEW_ATTACK_GAP_MS = 60;
/** Default bridge: notes separated by less than this keep one continuous pitch line (computePitch bridgeMs). */
export const PITCH_BRIDGE_MS = 300;
const MIN_SIGMA_MS = 1000 / 256; // Synthesizer V minimum transition width
const TWO_PI = Math.PI * 2;

const clampNum = (v, lo, hi, def) => (Number.isFinite(v) ? (v < lo ? lo : v > hi ? hi : v) : def);

export function modeParams(pitchMode) {
  return MODE[pitchMode] || MODE.expressive;
}

/** Voice expression factor (VoiceSettings.expression %, 100 = normal), clamped to 0..2. */
export function expressionOf(voice) {
  const e = Number(voice?.expression);
  return Number.isFinite(e) ? Math.max(0, Math.min(2, e / 100)) : 1;
}

/**
 * Pitch-behaviour defaults for a voicebank: { vibrato: {rate, depth, delay, fadeIn, minNoteMs, drift}, portamento: {ms, overshoot, preparation} }.
 * GENERIC_PITCH_DEFAULTS, with the bank's own `pitchDefaults` (or utau.pitchDefaults / ds.pitchDefaults) on top.
 * `voice` is accepted for engines whose defaults depend on the voice settings (none at the moment).
 */
export function pitchDefaultsForBank(bank, voice) {
  const own = (bank && (bank.pitchDefaults || bank.utau?.pitchDefaults || bank.ds?.pitchDefaults)) || {};
  return {
    vibrato: { ...GENERIC_PITCH_DEFAULTS.vibrato, ...(own.vibrato || {}) },
    portamento: { ...GENERIC_PITCH_DEFAULTS.portamento, ...(own.portamento || {}) },
  };
}

// ------------------------------------------------------------------ shapes, points

/** OpenUtau MusicMath.InterpolateShape: io (and sp) = ease in-out, l = linear, i = ease in, o = ease out. */
export function interpolateShape(x0, y0, x1, y1, x, shape) {
  if (!(x1 > x0)) return x >= x1 ? y1 : y0;
  let t = (x - x0) / (x1 - x0);
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  switch (shape) {
    case 'l':
      return y0 + (y1 - y0) * t;
    case 'i':
      return y0 + (y1 - y0) * (1 - Math.cos((Math.PI / 2) * t));
    case 'o':
      return y0 + (y1 - y0) * Math.sin((Math.PI / 2) * t);
    default:
      return y0 + (y1 - y0) * ((1 - Math.cos(Math.PI * t)) / 2);
  }
}

/** Base pitch of a note in MIDI cents (tone*100 + detune). */
export function baseCents(note) {
  return (Number(note?.tone) || 0) * 100 + (Number(note?.detune) || 0);
}

/**
 * [startMs, endMs] of a note. Uses note.startMs/endMs when present, otherwise converts
 * note.position/duration ticks with opts.tempo (+ opts.partPosition ticks); without a tempo map 120 BPM is assumed.
 */
export function noteTimes(note, opts = {}) {
  if (Number.isFinite(note?.startMs) && Number.isFinite(note?.endMs)) return [note.startMs, note.endMs];
  const pos = (opts.partPosition || 0) + (Number(note?.position) || 0);
  const end = pos + (Number(note?.duration) || 0);
  const tempo = opts.tempo;
  if (tempo && typeof tempo.tickToMs === 'function') return [tempo.tickToMs(pos), tempo.tickToMs(end)];
  const k = 60000 / (120 * 480);
  return [pos * k, end * k];
}

/** True when prevNote ends close enough to note's start that the first pitch point (x = firstX ms) snaps to it. */
export function isAdjacent(prevNote, note, firstX = -40, opts = {}) {
  if (!prevNote || !note) return false;
  const [, pe] = noteTimes(prevNote, opts);
  const [s] = noteTimes(note, opts);
  const reach = Math.max(1, -Math.min(0, Number.isFinite(firstX) ? firstX : 0));
  return s - pe <= reach + 1e-6;
}

/**
 * OpenUtau default portamento points for a note: [(start, snap), (start+length, 0)], shape io.
 * y values are cents relative to the note's base pitch; the first y is already snapped to the previous
 * note when it is adjacent. opts: { preset: {start, length} | presetId, shape, tempo, partPosition }.
 */
export function defaultPitchPoints(note, prevNote, opts = {}) {
  let preset = opts.preset;
  if (typeof preset === 'string') preset = PORTAMENTO_PRESETS.find((p) => p.id === preset);
  if (!preset) preset = PORTAMENTO_PRESETS[0];
  const shape = opts.shape || 'io';
  const x0 = Number(preset.start);
  const x1 = x0 + Math.max(0, Number(preset.length));
  const y0 = prevNote && isAdjacent(prevNote, note, x0, opts) ? baseCents(prevNote) - baseCents(note) : 0;
  return [
    { x: x0, y: y0, shape },
    { x: x1, y: 0, shape },
  ];
}

const TRANS_KEYS = ['offset', 'durLeft', 'durRight', 'depthLeft', 'depthRight'];

/** True when a note carries its own Synthesizer V style transition values (note.trans with any finite field). */
export function hasUserTransition(note) {
  const t = note?.trans;
  if (!t || typeof t !== 'object') return false;
  for (const k of TRANS_KEYS) {
    const v = t[k];
    if (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v))) return true;
  }
  return false;
}

/**
 * Effective pitch points of a note (copies), with snapFirst applied:
 * note.pitch set -> its points; otherwise default points when opts.mode === 'manual' and the note has no
 * transition of its own (note.trans; Manual pitch mode then sings those values instead), or always when
 * opts.defaults; else null.
 */
export function resolvePitchPoints(note, prevNote, opts = {}) {
  const src = note?.pitch ? note.pitch.points || note.pitch.data : null;
  if (Array.isArray(src)) {
    const pts = [];
    for (const p of src) {
      if (!p || !Number.isFinite(Number(p.x))) continue;
      pts.push({ x: Number(p.x), y: Number(p.y) || 0, shape: p.shape || 'io' });
    }
    pts.sort((a, b) => a.x - b.x);
    if (pts.length && note.pitch.snapFirst !== false) {
      pts[0].y = prevNote && isAdjacent(prevNote, note, pts[0].x, opts) ? baseCents(prevNote) - baseCents(note) : 0;
    }
    return pts;
  }
  if (opts.defaults || (opts.mode === 'manual' && !hasUserTransition(note))) return defaultPitchPoints(note, prevNote, opts);
  return null;
}

// ------------------------------------------------------------------ vibrato

/** Clamp a vibrato object to OpenUtau ranges (in + out <= 100). */
export function normalizeVibrato(v) {
  const r = VIBRATO_RANGES;
  const out = {
    length: clampNum(Number(v?.length), r.length[0], r.length[1], 0),
    period: clampNum(Number(v?.period), r.period[0], r.period[1], DEFAULT_VIBRATO.period),
    depth: clampNum(Number(v?.depth), r.depth[0], r.depth[1], DEFAULT_VIBRATO.depth),
    in: clampNum(Number(v?.in), 0, 100, 0),
    out: clampNum(Number(v?.out), 0, 100, 0),
    shift: clampNum(Number(v?.shift), r.shift[0], r.shift[1], 0),
    drift: clampNum(Number(v?.drift), r.drift[0], r.drift[1], 0),
    volLink: clampNum(Number(v?.volLink), r.volLink[0], r.volLink[1], 0),
  };
  if (out.in + out.out > 100) out.out = 100 - out.in;
  return out;
}

/**
 * Vibrato offset in cents at posMs (relative to the note start) for a note of durMs (OpenUtau UVibrato.Evaluate).
 * The vibrato occupies the last `length` % of the note; in/out are % of the vibrato length.
 */
export function vibratoAt(vib, posMs, durMs) {
  if (!vib || !(durMs > 0)) return 0;
  const len = vib.length / 100;
  if (!(len > 0) || !(vib.period > 0)) return 0;
  const nPos = posMs / durMs;
  const nStart = 1 - len;
  if (nPos < nStart || nPos > 1) return 0;
  const nPeriod = vib.period / durMs;
  const t = (nPos - nStart) / nPeriod + (vib.shift || 0) / 100;
  let y = Math.sin(TWO_PI * t) * vib.depth + (vib.depth / 100) * (vib.drift || 0);
  const nIn = (len * (vib.in || 0)) / 100;
  const nOut = (len * (vib.out || 0)) / 100;
  if (nIn > 0 && nPos < nStart + nIn) y *= (nPos - nStart) / nIn;
  if (nOut > 0 && nPos > 1 - nOut) y *= (1 - nPos) / nOut;
  return y;
}

/** Envelope factor 0..1 of a vibrato at posMs (same rules as vibratoAt, without the oscillation). */
export function vibratoEnvelope(vib, posMs, durMs) {
  if (!vib || !(durMs > 0)) return 0;
  const len = vib.length / 100;
  if (!(len > 0)) return 0;
  const nPos = posMs / durMs;
  const nStart = 1 - len;
  if (nPos < nStart || nPos > 1) return 0;
  let e = 1;
  const nIn = (len * (vib.in || 0)) / 100;
  const nOut = (len * (vib.out || 0)) / 100;
  if (nIn > 0 && nPos < nStart + nIn) e *= (nPos - nStart) / nIn;
  if (nOut > 0 && nPos > 1 - nOut) e *= (1 - nPos) / nOut;
  return e;
}

/**
 * OpenUtau vibrato volume link (UVibrato.EvaluateVolume): a loudness multiplier at posMs (relative to the note start)
 * for a note of durMs. factor = 1 - (-sin(2πt)/2 + 0.3) * |volLink|/100 * envelope, where t is the vibrato phase
 * (+50 % when volLink is negative, so the volume dips on the pitch peaks instead of the troughs). 1 outside the vibrato.
 */
export function vibratoVolumeFactor(vib, posMs, durMs) {
  if (!vib || !(durMs > 0)) return 1;
  const link = Number(vib.volLink) || 0;
  if (!link) return 1;
  const len = vib.length / 100;
  if (!(len > 0) || !(vib.period > 0)) return 1;
  const nPos = posMs / durMs;
  const nStart = 1 - len;
  if (nPos < nStart || nPos > 1) return 1;
  const env = vibratoEnvelope(vib, posMs, durMs);
  if (!(env > 0)) return 1;
  const nPeriod = vib.period / durMs;
  const t = (nPos - nStart) / nPeriod + (vib.shift || 0) / 100 + (link < 0 ? 0.5 : 0);
  const amount = Math.min(100, Math.abs(link)) / 100;
  return 1 - (-Math.sin(TWO_PI * t) / 2 + 0.3) * amount * env;
}

/** Vibrato geometry in ms relative to the note start: { startMs, fadeInEndMs, fadeOutStartMs, endMs } or null. */
export function vibratoSpan(vib, durMs) {
  if (!vib || !(vib.length > 0) || !(durMs > 0)) return null;
  const lenMs = (durMs * vib.length) / 100;
  const startMs = durMs - lenMs;
  return {
    startMs,
    fadeInEndMs: startMs + (lenMs * (vib.in || 0)) / 100,
    fadeOutStartMs: durMs - (lenMs * (vib.out || 0)) / 100,
    endMs: durMs,
  };
}

/**
 * Effective vibrato of a note: note.vibrato when set (null when its length is 0), otherwise the automatic
 * default of the voice (only for notes >= bankParams.vibrato.minNoteMs; depth scaled by expression, pitch mode
 * and note.vibratoMod; none in rap mode). Auto vibratos are marked { auto: true, jitter } for humanized
 * rendering. Pass noteVoice(voice, note) to honour a per-note pitch mode / Expression Pad.
 */
export function resolveVibrato(note, durMs, voice, bankParams) {
  const v = note?.vibrato;
  if (v && typeof v === 'object') {
    if (!(Number(v.length) > 0)) return null;
    const nv = normalizeVibrato(v);
    return nv.depth > 0 || nv.drift ? nv : null;
  }
  const mode = modeParams(voice?.pitchMode);
  if (!mode.vib || !(durMs > 0)) return null;
  const bv = { ...GENERIC_PITCH_DEFAULTS.vibrato, ...(bankParams?.vibrato || {}) };
  if (durMs < (Number(bv.minNoteMs) || 0)) return null;
  // Synthesizer V "Vibrato Modulation" (note.vibratoMod 0..2, 1 = default) scales the automatic vibrato
  const vm = Number(note?.vibratoMod);
  const depth = (Number(bv.depth) || 0) * mode.vib * expressionOf(voice) * (Number.isFinite(vm) ? Math.max(0, Math.min(2, vm)) : 1);
  if (!(depth > 0.05)) return null;
  const delay = Math.max(0, Number(bv.delay) || 0);
  const vibLen = durMs - delay;
  if (vibLen < 60) return null;
  const rate = Math.max(0.5, Number(bv.rate) || 5.5);
  const inPct = Math.min(100, ((Math.max(0, Number(bv.fadeIn) || 0)) / vibLen) * 100);
  const outMs = Math.min(vibLen * 0.3, 120);
  const outPct = Math.min(100 - inPct, (outMs / vibLen) * 100);
  return {
    length: (vibLen / durMs) * 100,
    period: Math.min(500, Math.max(5, 1000 / rate)),
    depth: Math.min(200, depth),
    in: inPct,
    out: Math.max(0, outPct),
    shift: 0,
    drift: 0,
    auto: true,
    jitter: Math.max(0, Math.min(1, Number(bv.drift) || 0)),
  };
}

// ------------------------------------------------------------------ deterministic randomness

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise generator: sum of 3 sinusoids with seeded frequency/phase (RMS ~ 1). */
function makeSmoothNoise(seed, fLo = 0.25) {
  const r = seededRandom(seed);
  const amps = [1, 0.6, 0.35];
  const norm = Math.sqrt((1 + 0.36 + 0.1225) / 2);
  const comps = amps.map((a, i) => ({
    a: a / norm,
    w: (TWO_PI * fLo * (1 + i * 1.9) * (0.8 + 0.5 * r())) / 1000, // rad per ms
    p: TWO_PI * r(),
  }));
  return (tMs) => comps[0].a * Math.sin(comps[0].w * tMs + comps[0].p)
    + comps[1].a * Math.sin(comps[1].w * tMs + comps[1].p)
    + comps[2].a * Math.sin(comps[2].w * tMs + comps[2].p);
}

function noteRandom(seed, noteKey, salt) {
  return seededRandom(hash32(`${seed}|${noteKey}|${salt}`))();
}

/**
 * Per-note take seed of one aspect ('pitch' | 'timing' | 'timbre'; Synthesizer V AI Retakes): the active take of
 * note.takes ({ active, list: [{ id, pitch, timing, timbre }] }, core activeTake()), else note.seed (a number for
 * every aspect, or { pitch?, timing?, timbre? }). null when the note follows the track's VoiceSettings.seed
 * (no take, or seed 0 = the default take). The seed is combined with voice.seed.
 */
export function noteSeed(note, aspect = 'pitch') {
  let v = NaN;
  const take = note?.takes ? activeTakeOf(note) : null;
  if (take) v = Number(take[aspect]);
  else {
    const s = note?.seed;
    if (typeof s === 'number') v = s;
    else if (s && typeof s === 'object' && s[aspect] !== null && s[aspect] !== '') v = Number(s[aspect]);
  }
  return Number.isFinite(v) && v !== 0 ? v : null;
}

/** The take seeds of a note as { pitch, timing, timbre } (0 = default), or null when every aspect is the default. */
export function noteTakeSeeds(note) {
  const out = { pitch: noteSeed(note, 'pitch') || 0, timing: noteSeed(note, 'timing') || 0, timbre: noteSeed(note, 'timbre') || 0 };
  return out.pitch || out.timing || out.timbre ? out : null;
}

/**
 * Per-note voice for the pitch model: the note's own pitch mode (note.musicalType 'rap' / 'sing', Synthesizer V)
 * and Expression Pad (note.expPad { x, y }): its vertical axis scales the pitch expression (top, Vibrant / Refined:
 * up to 135 %, livelier ornaments and vibrato; bottom, Rigid / Raw: down to 65 %, steadier); the horizontal axis
 * is timbre and left to the engines. Returns `voice` itself when the note changes nothing.
 */
export function noteVoice(voice, note) {
  const v = voice || {};
  const mt = note?.musicalType;
  const pad = note?.expPad;
  let pitchMode = v.pitchMode;
  if (mt === 'rap') pitchMode = 'rap';
  else if (mt === 'sing' && v.pitchMode === 'rap') pitchMode = 'expressive';
  const py = Number(pad?.y);
  const padF = pad && Number.isFinite(py) ? 1 + 0.35 * Math.max(-1, Math.min(1, py)) : 1;
  if (pitchMode === v.pitchMode && padF === 1) return v;
  const e = Number(v.expression);
  return { ...v, pitchMode, expression: (Number.isFinite(e) ? e : 100) * padF };
}

/** Key of a note's random stream: its id, plus its own pitch take seed when it has one. */
function takeKey(note, noteKey) {
  const s = noteSeed(note, 'pitch');
  return s == null ? String(noteKey ?? '') : `${noteKey ?? ''}~${s}`;
}

// ------------------------------------------------------------------ main computation

/**
 * Resolved Synthesizer V style transition values of a note (ms / semitones). User values (note.trans)
 * are used as-is; defaults come from the bank portamento, pitch mode, expression and a seeded take variation.
 */
export function resolveTransition(note, voice, bankParams, noteKey = '') {
  const mode = modeParams(voice?.pitchMode);
  const expr = expressionOf(voice);
  const port = { ...GENERIC_PITCH_DEFAULTS.portamento, ...(bankParams?.portamento || {}) };
  const user = note?.trans && typeof note.trans === 'object' ? note.trans : null;
  const has = (k) => !!user && Number.isFinite(Number(user[k])) && user[k] !== null && user[k] !== '';
  const seed = Number(voice?.seed) || 0;
  const key = takeKey(note, noteKey);
  const r1 = mode.jitterMs ? noteRandom(seed, key, 'off') * 2 - 1 : 0;
  const r2 = mode.jitterMs ? noteRandom(seed, key, 'dep') * 2 - 1 : 0;
  const R = TRANSITION_RANGES;
  return {
    offset: has('offset') ? clampNum(Number(user.offset), R.offset[0], R.offset[1], 0) : r1 * mode.jitterMs * Math.min(1, expr),
    durLeft: has('durLeft') ? clampNum(Number(user.durLeft), R.durLeft[0], R.durLeft[1], 0) : Math.max(0, Number(port.ms) || 0) * mode.port,
    durRight: has('durRight') ? clampNum(Number(user.durRight), R.durRight[0], R.durRight[1], 0) : Math.max(0, Number(port.ms) || 0) * 0.85 * mode.port,
    depthLeft: has('depthLeft') ? clampNum(Number(user.depthLeft), R.depthLeft[0], R.depthLeft[1], 0) : ((Number(port.overshoot) || 0) / 100) * mode.over * expr * (1 + 0.25 * r2),
    depthRight: has('depthRight') ? clampNum(Number(user.depthRight), R.depthRight[0], R.depthRight[1], 0) : ((Number(port.preparation) || 0) / 100) * mode.prep * expr,
    userLeft: has('depthLeft'),
    userRight: has('depthRight'),
  };
}

/** Default (not user) overshoot / preparation depths are scaled by the interval: clamp(|Δ cents| / 200, 0.5, 1.5). */
export function intervalDepthScale(deltaCents) {
  return Math.min(1.5, Math.max(0.5, Math.abs(Number(deltaCents) || 0) / 200));
}

/** { base (MIDI cents), gapMs } of a neighbour given as a note with times or as { base, gapMs }; null when none. */
function neighbourInfo(other, note, before, bridgeMs, opts) {
  if (!other) return null;
  const base = Number.isFinite(Number(other.base)) && other.tone === undefined ? Number(other.base) : baseCents(other);
  let gap = Number(other.gapMs);
  if (!Number.isFinite(gap)) {
    const [s, e] = noteTimes(note, opts);
    const [os, oe] = noteTimes(other, opts);
    gap = before ? s - oe : os - e;
  }
  if (!(gap < bridgeMs)) return null; // another pitch group: no glide at all
  return { base, gapMs: gap };
}

/**
 * The transition values the renderer actually sings for a note (ms / semitones), so a UI can show or store the
 * automatic values. prevNote / nextNote: the neighbouring notes of the same phrase (or null), either notes with
 * startMs/endMs (or position/duration + opts.tempo) and tone/detune, or { base: MIDI cents, gapMs }.
 * Returns { offset, durLeft, durRight, depthLeft, depthRight, left, right, overshoot, scoop, preparation, fall,
 * user: { [field]: true }, points }:
 *   depthLeft  left === 'overshoot': the overshoot after the glide from prevNote (gap <= NEW_ATTACK_GAP_MS);
 *              left === 'scoop': the scoop into a fresh attack. In gaps between NEW_ATTACK_GAP_MS and the bridge
 *              both sound: depthLeft is the scoop, `overshoot` the glide's overshoot.
 *   depthRight right === 'preparation' (before the glide to nextNote) or 'fall' (phrase end); `preparation` and
 *              `fall` likewise.
 *   points     true when the note sings pitch points instead (note.pitch, or Manual mode without note.trans).
 * Default depths of a glide between equal pitches are reported as if there were an interval (the renderer adds
 * no glide then, so storing them changes nothing until a pitch changes).
 */
export function effectiveTransition(note, prevNote, nextNote, voice = {}, bankParams = null, noteKey = null, opts = {}) {
  const v = noteVoice(voice || {}, note);
  const mode = modeParams(v.pitchMode);
  const expr = expressionOf(v);
  const bridge = Number.isFinite(opts.bridgeMs) ? opts.bridgeMs : PITCH_BRIDGE_MS;
  const key = noteKey != null ? String(noteKey) : note?.id != null ? String(note.id) : '';
  const tr = resolveTransition(note, v, bankParams, key);
  const base = baseCents(note);
  const prev = neighbourInfo(prevNote, note, true, bridge, opts);
  const next = neighbourInfo(nextNote, note, false, bridge, opts);
  const overshoot = prev ? (tr.userLeft ? tr.depthLeft : tr.depthLeft * intervalDepthScale(base - prev.base)) : 0;
  const preparation = next ? (tr.userRight ? tr.depthRight : tr.depthRight * intervalDepthScale(next.base - base)) : 0;
  const freshAttack = !prev || prev.gapMs > NEW_ATTACK_GAP_MS;
  const phraseEnd = !next || next.gapMs > NEW_ATTACK_GAP_MS;
  const scoop = freshAttack ? (tr.userLeft ? tr.depthLeft : (mode.scoop * expr) / 100) : 0;
  const fall = phraseEnd ? (tr.userRight ? tr.depthRight : (mode.fall * expr) / 100) : 0;
  const user = {};
  const t = note?.trans && typeof note.trans === 'object' ? note.trans : null;
  if (t) for (const k of TRANS_KEYS) if (t[k] !== null && t[k] !== '' && t[k] !== undefined && Number.isFinite(Number(t[k]))) user[k] = true;
  const pts = note?.pitch ? note.pitch.points || note.pitch.data : null;
  return {
    offset: tr.offset,
    durLeft: tr.durLeft,
    durRight: tr.durRight,
    depthLeft: freshAttack ? scoop : overshoot,
    depthRight: phraseEnd ? fall : preparation,
    left: freshAttack ? 'scoop' : 'overshoot',
    right: phraseEnd ? 'fall' : 'preparation',
    overshoot,
    scoop,
    preparation,
    fall,
    user,
    points: (Array.isArray(pts) && pts.length > 0) || (mode.points && !hasUserTransition(note)),
  };
}


function frameRange(ctx, a, b) {
  // frames whose time t satisfies a <= t < b
  let i0 = Math.ceil((a - ctx.t0) / ctx.fm - 1e-9);
  let i1 = Math.ceil((b - ctx.t0) / ctx.fm - 1e-9);
  if (i0 < ctx.g0) i0 = ctx.g0;
  if (i1 > ctx.g1) i1 = ctx.g1;
  return [i0, i1];
}

function addPoints(ctx, it, prev, pts) {
  const { out, t0, fm } = ctx;
  const base = it.base;
  const abs = pts.map((p) => ({ x: it.s + p.x, y: base + p.y, shape: p.shape }));
  if (abs.length === 0) return;
  if (abs.length === 1) abs.push({ x: it.e, y: abs[0].y, shape: abs[0].shape });
  if (abs[0].x > it.s) abs.unshift({ x: it.s, y: abs[0].y, shape: 'io' });
  if (abs[abs.length - 1].x < it.e) abs.push({ x: it.e, y: abs[abs.length - 1].y, shape: 'io' });
  const prevBase = prev ? prev.base : base;
  const prevEnd = prev ? prev.e : -Infinity;
  for (let j = 0; j + 1 < abs.length; j++) {
    const a = abs[j];
    const b = abs[j + 1];
    if (!(b.x > a.x)) continue;
    const [i0, i1] = frameRange(ctx, a.x, b.x);
    for (let i = i0; i < i1; i++) {
      const t = t0 + i * fm;
      const v = interpolateShape(a.x, a.y, b.x, b.y, t, a.shape);
      out[i] += v - (t < prevEnd ? prevBase : base);
    }
  }
}

function addSigmoid(ctx, prev, it, trPrev, tr, defaultsScale) {
  const { out, t0, fm } = ctx;
  const delta = it.base - prev.base;
  if (delta === 0) return;
  const mid = (prev.e + it.s) / 2 + tr.offset;
  const ts = prev.e;
  const hl = Math.max(tr.durLeft * 0.3, MIN_SIGMA_MS);
  const hr = Math.max(trPrev.durRight * 0.3, MIN_SIGMA_MS);
  const k = 3 / (hl + hr);
  const reach = 9.3 / k;
  const [i0, i1] = frameRange(ctx, Math.min(mid, ts) - reach, Math.max(mid, ts) + reach + fm);
  for (let i = i0; i < i1; i++) {
    const t = t0 + i * fm;
    const sig = 1 / (1 + Math.exp(-k * (t - mid)));
    out[i] += delta * (sig - (t >= ts ? 1 : 0));
  }
  const sign = delta > 0 ? 1 : -1;
  // Overshoot after the transition (depthLeft of the incoming note), preparation before it (depthRight of prev).
  // The lobes sit just outside the sigmoid's 10-90 % span so they read as a real over/undershoot.
  const over = tr.depthLeft * 100 * (tr.userLeft ? 1 : defaultsScale);
  if (over) addGaussian(ctx, mid + 2.5 * hl, hl * 1.2, sign * over);
  const prep = trPrev.depthRight * 100 * (trPrev.userRight ? 1 : defaultsScale);
  if (prep) addGaussian(ctx, mid - 2.5 * hr, hr * 1.2, -sign * prep);
}

function addGaussian(ctx, c, sigma, amp) {
  const { out, t0, fm } = ctx;
  const [i0, i1] = frameRange(ctx, c - 4 * sigma, c + 4 * sigma + fm);
  const inv = 1 / (2 * sigma * sigma);
  for (let i = i0; i < i1; i++) {
    const d = t0 + i * fm - c;
    out[i] += amp * Math.exp(-d * d * inv);
  }
}

const HOLD_RAMP_MS = 30;

/** Raised-cosine ramp 0..1 over [a, a + len). */
const ramp = (t, a, len) => (t <= a ? 0 : t >= a + len ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (t - a)) / len));

/**
 * One-sided gaussian: holds `amp` before (holdSide < 0) or after (holdSide > 0) the centre and decays on the
 * other side. The hold stops at `limit` (mid-gap to the neighbouring note) with a short smooth ramp, so it never
 * leaks onto other notes of the group.
 */
function addHalfGaussian(ctx, c, sigma, amp, holdSide, limit = holdSide < 0 ? -Infinity : Infinity, rampMs = HOLD_RAMP_MS) {
  const { out, t0, fm } = ctx;
  const inv = 1 / (2 * sigma * sigma);
  if (holdSide < 0) {
    const from = Math.min(limit, c);
    const [r0, r1] = frameRange(ctx, Number.isFinite(from) ? from - rampMs : -Infinity, from);
    if (Number.isFinite(from)) for (let i = r0; i < r1; i++) out[i] += amp * ramp(t0 + i * fm, from - rampMs, rampMs);
    const [h0, h1] = frameRange(ctx, from, c);
    for (let i = h0; i < h1; i++) out[i] += amp;
    const [i0, i1] = frameRange(ctx, c, c + 4 * sigma + fm);
    for (let i = i0; i < i1; i++) {
      const d = t0 + i * fm - c;
      out[i] += amp * Math.exp(-d * d * inv);
    }
  } else {
    const to = Math.max(limit, c);
    const [i0, i1] = frameRange(ctx, c - 4 * sigma, c);
    for (let i = i0; i < i1; i++) {
      const d = t0 + i * fm - c;
      out[i] += amp * Math.exp(-d * d * inv);
    }
    const [h0, h1] = frameRange(ctx, c, to);
    for (let i = h0; i < h1; i++) out[i] += amp;
    if (Number.isFinite(to)) {
      const [r0, r1] = frameRange(ctx, to, to + rampMs);
      for (let i = r0; i < r1; i++) out[i] += amp * (1 - ramp(t0 + i * fm, to, rampMs));
    }
  }
}

/** Synthesizer V rap ranges: Tone (semitones), Intonation, Accent (see rapAttributes). */
export const RAP_RANGES = Object.freeze({ tone: [-5, 1], intonation: [-0.5, 0.5], accent: [-1, 2] });
const RAP_RISE_CENTS = 35;         // automatic rise at the note start (x expression, raised by the accent)
const RAP_FALL_CENTS = 110;        // automatic fall across a note (x expression)
const RAP_FINAL_FALL_CENTS = 260;  // ... across the last note before a pause (the extra part is the phrase-end fall)
const RAP_INTONATION_CENTS = 400;  // intonation 1.0 = this much rise from the start to the end of a note

/** Shape of a rap note's contour (cents): automatic rise / fall and the tone / intonation actually sung. */
function rapShape(note, expr, final) {
  const rap = note?.rap && typeof note.rap === 'object' ? note.rap : null;
  const [aLo, aHi] = RAP_RANGES.accent;
  const acc = Number(rap?.accent);
  const accent = Number.isFinite(acc) ? Math.max(aLo, Math.min(aHi, acc)) : 0;
  const hi = RAP_RISE_CENTS * expr * (1 + 0.5 * accent);
  const lo0 = RAP_FALL_CENTS * expr;
  const autoTone = hi / 100;
  const autoIntonation = -(hi + lo0) / RAP_INTONATION_CENTS;
  const ton = rap && rap.tone !== null && rap.tone !== '' ? Number(rap.tone) : NaN;
  const into = rap && rap.intonation !== null && rap.intonation !== '' ? Number(rap.intonation) : NaN;
  const hasTone = Number.isFinite(ton);
  const hasInto = Number.isFinite(into);
  const tone = hasTone ? Math.max(RAP_RANGES.tone[0], Math.min(RAP_RANGES.tone[1], ton)) : autoTone;
  const intonation = hasInto ? Math.max(RAP_RANGES.intonation[0], Math.min(RAP_RANGES.intonation[1], into)) : autoIntonation;
  return {
    hi, lo: (final ? RAP_FINAL_FALL_CENTS : RAP_FALL_CENTS) * expr, pw: final ? 1.4 : 1.0,
    accent, tone, intonation, autoTone, autoIntonation, hasTone, hasInto,
  };
}

/**
 * The rap Tone and Intonation a note is sung with (Synthesizer V rTone / rIntonation, as the SV script API's
 * getComputedAttributesForGroup reports rapTone / rapIntonation), for a note in Rap mode (note.musicalType 'rap',
 * or the voice's pitchMode 'rap'). Returns { tone (semitones above the note at its start), intonation (rise from
 * the start to the end of the note, 1 = 400 cents; negative = falling), accent, auto: { tone, intonation } (true
 * where the automatic value applies), final }. An explicit note.rap.tone / intonation (clamped to RAP_RANGES)
 * replaces the automatic value; the automatic values follow the expression (voice Expression and the note's
 * Expression Pad) and the accent, and can lie outside the editable range at extreme expression. final: the note
 * is the last before a pause (gap > NEW_ATTACK_GAP_MS, or none), which adds a phrase-end fall that is not part of
 * the intonation. The values apply only to notes without pitch points (note.pitch).
 */
export function rapAttributes(note, voice = {}, final = false) {
  const v = noteVoice(voice || {}, note);
  const r = rapShape(note, expressionOf(v), !!final);
  return {
    tone: r.tone,
    intonation: r.intonation,
    accent: r.accent,
    auto: { tone: !r.hasTone, intonation: !r.hasInto },
    final: !!final,
  };
}

/** True when a note raps (its own musicalType, else the voice's pitch mode). */
export function isRapNote(note, voice = {}) {
  return !!modeParams(noteVoice(voice || {}, note).pitchMode).rap;
}

/**
 * Speech-like contour of a rap note (see rapAttributes): starts `tone` semitones above the note and moves by
 * `intonation` x 400 cents to its end; the last note before a pause also falls away at its end. note.rap.accent
 * (number, 0 = normal, -1..2) strengthens the automatic initial rise. Explicit note.rap.tone / intonation replace
 * the automatic values (Synthesizer V semantics).
 */
function addRapContour(ctx, it, final, expr, limit = Infinity, rampMs = HOLD_RAMP_MS) {
  const { out, t0, fm } = ctx;
  const len = it.e - it.s;
  if (!(len > 0)) return;
  const r = rapShape(it.note, expr, final);
  const { hi, lo, pw } = r;
  // offsets from the automatic contour (exactly 0 for automatic values, so their pitch line is unchanged)
  const dTone = r.hasTone ? r.tone * 100 - hi : 0;
  const dTilt = r.hasInto ? (r.intonation - r.autoIntonation) * RAP_INTONATION_CENTS : 0;
  const fade = Math.min(25, len / 3);
  const to = final ? Math.max(limit, it.e) : it.e;
  const [i0, i1] = frameRange(ctx, it.s, Number.isFinite(to) ? to + rampMs : Infinity);
  for (let i = i0; i < i1; i++) {
    const t = t0 + i * fm;
    let rel = (t - it.s) / len;
    if (rel > 1) rel = 1;
    const c = hi - (hi + lo) * Math.pow(rel, pw) + dTone + dTilt * rel;
    let w = Math.min(1, (t - it.s) / fade);
    if (!final) w = Math.min(w, (it.e - t) / fade);
    else if (t >= to) w *= 1 - ramp(t, to, rampMs);
    if (w > 0) out[i] += c * w;
  }
}

/**
 * Compute the pitch line.
 * @param {object} o
 * @param {Array} o.notes  notes with startMs/endMs (or position/duration + o.tempo/o.partPosition), tone, pitch, trans,
 *   vibrato, detune and the optional Synthesizer V fields musicalType, expPad, vibratoMod, jitter, rap, takes / seed
 *   (see noteVoice, noteSeed). In Manual pitch mode a note without pitch points sings its note.trans values when it
 *   has them, else the default portamento points.
 * @param {number} o.startMs  time of frame 0
 * @param {number} o.endMs    end time (exclusive)
 * @param {number} [o.frameMs=5]
 * @param {{pitd?: Float32Array|number[], vibe?: Float32Array|number[]}} [o.curves]  per-frame samples aligned with frame 0
 * @param {{cents: Float32Array, exact?: Uint8Array}} [o.control]  Synthesizer V smart pitch controls per frame
 *   (absolute MIDI cents, NaN = none): they replace the note line and transitions; frames flagged in `exact`
 *   (inside a freehand control curve) are sung exactly as drawn, without vibrato or drift (Pitch Deviation still adds)
 * @param {object} [o.voice]  VoiceSettings (pitchMode, expression, seed)
 * @param {object} [o.bankParams]  { vibrato, portamento } (see pitchDefaultsForBank)
 * @param {number} [o.bridgeMs=300]  gaps shorter than this keep a continuous pitch line between notes
 * @param {number} [o.extendBeforeMs=0]  pitch defined this long before each group's first note
 * @param {number} [o.extendAfterMs=0]   pitch defined this long after each group's last note
 * @param {boolean} [o.humanize=true]
 * @param {Float32Array} [o.driftOut]  receives the humanize drift added to each frame (0 elsewhere)
 * @returns {Float32Array} MIDI cents per frame (NaN = no pitch)
 */
export function computePitch(o) {
  const frameMs = o.frameMs > 0 ? o.frameMs : FRAME_MS;
  const startMs = Number(o.startMs) || 0;
  const endMs = Number.isFinite(o.endMs) ? o.endMs : startMs;
  const n = Math.max(0, Math.ceil((endMs - startMs) / frameMs - 1e-9));
  const out = new Float32Array(n).fill(NaN);
  if (!n || !Array.isArray(o.notes) || !o.notes.length) return out;
  const voice = o.voice || {};
  const bankParams = o.bankParams || GENERIC_PITCH_DEFAULTS;
  const mode = modeParams(voice.pitchMode);
  const expr = expressionOf(voice);
  const seed = Number(voice.seed) || 0;
  const bridge = Number.isFinite(o.bridgeMs) ? o.bridgeMs : PITCH_BRIDGE_MS;
  const extB = Math.max(0, Number(o.extendBeforeMs) || 0);
  const extA = Math.max(0, Number(o.extendAfterMs) || 0);
  const pitd = o.curves?.pitd || null;
  const vibe = o.curves?.vibe || null;
  const ctl = o.control && o.control.cents && o.control.cents.length ? o.control.cents : null;
  const exact = ctl && o.control.exact && o.control.exact.length ? o.control.exact : null;

  // Prepare and sort notes (do not mutate the input).
  const items = [];
  let anyJitter = false;
  for (let i = 0; i < o.notes.length; i++) {
    const note = o.notes[i];
    if (!note) continue;
    const [s, e] = noteTimes(note, o);
    if (!(e > s)) continue;
    const v = noteVoice(voice, note);
    const m = v === voice ? mode : modeParams(v.pitchMode);
    const jt = Number(note.jitter);
    // Synthesizer V note jitter (0..2, 1 = default) scales the drift; Manual mode has none unless a note asks for it
    const human = Number.isFinite(jt) ? Math.max(0, Math.min(2, jt)) * (m.human || 1) : m.human;
    if (human !== mode.human) anyJitter = true;
    items.push({
      note, s, e, base: baseCents(note), key: note.id != null ? String(note.id) : `#${i}`,
      v, mode: m, expr: v === voice ? expr : expressionOf(v), human,
      w: { startMs: s, endMs: e, tone: note.tone, detune: note.detune, pitch: note.pitch, trans: note.trans },
    });
  }
  items.sort((a, b) => a.s - b.s || a.e - b.e);
  if (!items.length) return out;

  const ctx = { out, t0: startMs, fm: frameMs, g0: 0, g1: n };
  const humanize = o.humanize !== false;
  const humanF = humanize && anyJitter ? new Float32Array(n).fill(mode.human) : null;

  // Group notes separated by gaps < bridge.
  let gStart = 0;
  while (gStart < items.length) {
    let gEnd = gStart;
    let maxEnd = items[gStart].e;
    while (gEnd + 1 < items.length && items[gEnd + 1].s - maxEnd < bridge) {
      gEnd++;
      if (items[gEnd].e > maxEnd) maxEnd = items[gEnd].e;
    }
    // Group frame range.
    let g0 = Math.ceil((items[gStart].s - extB - startMs) / frameMs - 1e-9);
    let g1 = Math.ceil((maxEnd + extA - startMs) / frameMs - 1e-9);
    if (g0 < 0) g0 = 0;
    if (g1 > n) g1 = n;
    if (g1 > g0) {
      ctx.g0 = g0;
      ctx.g1 = g1;
      // 1. step fill: each frame gets the first note (in order) whose end is after it.
      let k = gStart;
      for (let i = g0; i < g1; i++) {
        const t = startMs + i * frameMs;
        while (k < gEnd && t >= items[k].e) k++;
        out[i] = items[k].base;
        if (humanF) humanF[i] = items[k].human;
      }
      // 2. transitions
      const trs = new Array(gEnd - gStart + 1);
      const trOf = (idx) => trs[idx - gStart] || (trs[idx - gStart] = resolveTransition(items[idx].note, items[idx].v, bankParams, items[idx].key));
      for (let j = gStart; j <= gEnd; j++) {
        const it = items[j];
        const prev = j > gStart ? items[j - 1] : null;
        const next = j < gEnd ? items[j + 1] : null;
        const pts = resolvePitchPoints(it.w, prev ? prev.w : null, { mode: it.mode.points ? 'manual' : '' });
        if (pts) {
          addPoints(ctx, it, prev, pts);
          continue;
        }
        const tr = trOf(j);
        if (prev) {
          const interval = Math.abs(it.base - prev.base);
          const scale = Math.min(1.5, Math.max(0.5, interval / 200));
          addSigmoid(ctx, prev, it, trOf(j - 1), tr, scale);
        }
        // Holds of scoops / falls end inside the gap to the neighbour, ramping over its middle half.
        const gapBefore = prev ? it.s - prev.e : Infinity;
        if (gapBefore > NEW_ATTACK_GAP_MS) {
          const amp = tr.userLeft ? tr.depthLeft * 100 : it.mode.scoop * it.expr;
          const from = prev ? it.s - gapBefore * 0.25 : -Infinity;
          const rampIn = prev ? Math.max(HOLD_RAMP_MS, gapBefore * 0.5) : HOLD_RAMP_MS;
          if (amp) addHalfGaussian(ctx, it.s + tr.offset + 8, Math.max(tr.durLeft * 0.3, MIN_SIGMA_MS) * 1.3, -amp, -1, from, rampIn);
        }
        const gapAfter = next ? next.s - it.e : Infinity;
        const final = gapAfter > NEW_ATTACK_GAP_MS;
        const until = next ? it.e + gapAfter * 0.25 : Infinity;
        const rampOut = next ? Math.max(HOLD_RAMP_MS, gapAfter * 0.5) : HOLD_RAMP_MS;
        if (final) {
          const amp = tr.userRight ? tr.depthRight * 100 : it.mode.fall * it.expr;
          if (amp) addHalfGaussian(ctx, it.e, Math.max(tr.durRight * 0.3, MIN_SIGMA_MS) * 1.5, -amp, 1, until, rampOut);
        }
        if (it.mode.rap) addRapContour(ctx, it, final, it.expr, until, rampOut);
      }
      // 2b. smart pitch controls replace the note line and its transitions where they apply
      if (ctl) {
        const lim = Math.min(g1, ctl.length);
        for (let i = g0; i < lim; i++) {
          const c = ctl[i];
          if (c === c && Number.isFinite(c)) out[i] = c;
        }
      }
      // 3. vibrato (scaled by the vibe curve)
      for (let j = gStart; j <= gEnd; j++) {
        const it = items[j];
        const dur = it.e - it.s;
        const vib = resolveVibrato(it.note, dur, it.v, bankParams);
        if (!vib) continue;
        const span = vibratoSpan(vib, dur);
        if (!span) continue;
        const [i0, i1] = frameRange(ctx, it.s + span.startMs, it.e);
        const jitter = vib.auto && it.mode.human ? vib.jitter : 0;
        const rk = jitter ? takeKey(it.note, it.key) : '';
        const nA = jitter ? makeSmoothNoise(hash32(`${seed}|vibA|${rk}`), 0.35) : null;
        const nB = jitter ? makeSmoothNoise(hash32(`${seed}|vibB|${rk}`), 0.45) : null;
        for (let i = i0; i < i1; i++) {
          if (exact && exact[i]) continue;
          const pos = startMs + i * frameMs - it.s;
          let y;
          if (jitter) {
            // humanized auto vibrato: slow rate (phase) and depth variation
            const env = vibratoEnvelope(vib, pos, dur);
            if (!env) continue;
            const ph = (pos - span.startMs) / vib.period + vib.shift / 100 + jitter * 0.6 * nA(pos);
            y = Math.sin(TWO_PI * ph) * vib.depth * (1 + jitter * 1.5 * nB(pos)) * env;
          } else {
            y = vibratoAt(vib, pos, dur);
          }
          const sc = vibe ? (Number.isFinite(vibe[i]) ? vibe[i] : 100) / 100 : 1;
          out[i] += y * sc;
        }
      }
    }
    gStart = gEnd + 1;
  }

  // 4. pitch deviation + 5. humanize drift (per-note jitter scales it)
  const drift = humanize && expr > 0 && (mode.human > 0 || humanF) ? makeSmoothNoise(hash32(`${seed}|drift`), 0.25) : null;
  const driftOut = o.driftOut instanceof Float32Array && o.driftOut.length >= n ? o.driftOut : null;
  for (let i = 0; i < n; i++) {
    const v = out[i];
    if (v !== v) continue; // NaN
    let add = 0;
    if (pitd) {
      const d = pitd[i];
      if (Number.isFinite(d)) add += d;
    }
    if (drift && !(exact && exact[i])) {
      const h = humanF ? humanF[i] : mode.human;
      if (h > 0) {
        const dv = HUMANIZE_CENTS * h * expr * drift(startMs + i * frameMs); // same operation order as before
        add += dv;
        if (driftOut) driftOut[i] = dv;
      }
    }
    if (add) out[i] = v + add;
  }
  return out;
}

/** MIDI cents -> Hz. */
export function centsToHz(cents) {
  return 440 * Math.pow(2, (cents / 100 - 69) / 12);
}

/**
 * Per-frame MIDI cents -> per-frame f0 in Hz (NaN -> 0 = unvoiced/silence). offsetCents is added to every voiced
 * frame (voice tuning: Key Shift / Pitch Shift).
 */
export function centsToF0(cents, out = new Float32Array(cents.length), offsetCents = 0) {
  const off = Number.isFinite(offsetCents) ? offsetCents : 0;
  for (let i = 0; i < cents.length; i++) {
    const c = cents[i];
    out[i] = c === c && Number.isFinite(c) ? 440 * Math.pow(2, ((c + off) / 100 - 69) / 12) : 0;
  }
  return out;
}

/**
 * Voice tuning offset in cents (Synthesizer V Voice ▸ Tuning): VoiceSettings.transposeSemitones (Key Shift)
 * * 100 + transposeCents (Pitch Shift), clamped to core VOICE_RANGES. The singer sings this much higher; notes
 * and the displayed pitch line stay where they are.
 */
export function voiceTuningCents(voice) {
  const [sLo, sHi] = VOICE_RANGES.transposeSemitones || [-12, 12];
  const [cLo, cHi] = VOICE_RANGES.transposeCents || [-50, 50];
  const st = Number(voice?.transposeSemitones);
  const ct = Number(voice?.transposeCents);
  const s = Number.isFinite(st) ? Math.max(sLo, Math.min(sHi, st)) : 0;
  const c = Number.isFinite(ct) ? Math.max(cLo, Math.min(cHi, ct)) : 0;
  return s * 100 + c;
}
