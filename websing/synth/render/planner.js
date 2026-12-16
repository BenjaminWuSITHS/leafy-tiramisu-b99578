// (1.1.10) websing: copied from Cantora src/synth/render/planner.js
// Phrase planning (pure functions, no DOM): segment voice parts into phrases, build PlanNotes, sample curves
// per frame, compute pitch / f0, hash everything that affects the audio, and call engine frontends.
import { FRAME_MS, SAMPLE_RATE, CURVE_MAP, isRestLyric, isExtensionLyric } from '../../core/model.js';
import * as coreCurves from '../../core/curves.js';
import * as phonemeLib from '../phonemes.js';
import {
  computePitch, centsToF0, pitchDefaultsForBank, normalizeVibrato, vibratoVolumeFactor, voiceTuningCents, noteSeed,
  noteTakeSeeds,
} from './pitch.js';
import { Hasher, stableStringify, hash32 } from './hash.js';

// newer core helpers, looked up on the namespace so planning keeps working without them
const pitchControlSampler = typeof coreCurves.pitchControlSampler === 'function' ? coreCurves.pitchControlSampler : null;
const lookupUserDictionary = typeof phonemeLib.lookupUserDictionary === 'function' ? phonemeLib.lookupUserDictionary : null;

export const RENDER_VERSION = 1;
export const PHRASE_REST_MS = 300;   // rests at least this long split phrases
export const LEAD_IN_MS = 400;       // audio rendered before the first note (consonants, breath)
export const MAX_LEAD_IN_MS = 4000;  // upper limit of a longer lead-in asked for by planPart's leadInFor
export const TAIL_MS = 300;          // audio rendered after the last note (release)
export const MAX_PHRASE_MS = 30000;  // very long phrases are split at their largest gap
/** Curves sent to engine backends (per frame, natural units, voice offsets added). */
export const ENGINE_CURVES = ['dyn', 'tenc', 'bre', 'voic', 'gen', 'shft', 'mouth', 'vol'];
/**
 * Pitch curves also sent as req.curves when the engine sings its own pitch (planPart pitchCurves: DiffSinger's
 * pitch model adds the drawn deviation onto its prediction and scales note vibrato by the envelope); other engines
 * get them only inside f0.
 */
export const PITCH_CURVES = ['pitd', 'vibe'];
/** Optional note fields handed to the pitch model (computePitch / noteVoice / noteSeed). */
const PITCH_NOTE_FIELDS = ['musicalType', 'expPad', 'vibratoMod', 'jitter', 'rap', 'takes', 'seed'];

const round3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Absolute timing of a part's notes: [{ note, index, startMs, endMs }] sorted by start. Zero-length notes and
 * muted notes (note.mute, Synthesizer V "Mute notes") are skipped: a muted note is not sung and the notes around
 * it behave as if it were not there.
 */
export function partNoteTimes(part, tempo) {
  const out = [];
  const notes = part?.notes || [];
  const pos = Number(part?.position) || 0;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (!n || !(n.duration > 0) || n.mute === true) continue;
    const startMs = tempo.tickToMs(pos + n.position);
    const endMs = tempo.tickToMs(pos + n.position + n.duration);
    if (!(endMs > startMs)) continue;
    out.push({ note: n, index: i, startMs, endMs });
  }
  out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return out;
}

export const ONSET_TAKE_MS = 12; // largest onset shift of a Timing retake

/**
 * Sung onsets (Synthesizer V): note.offsetMs (Note Offset, -100..100 ms) and the active take's timing seed (a
 * deterministic shift of up to ±ONSET_TAKE_MS) move where a note starts to sound; the note itself stays where
 * it is. A previous note that touched (or overlapped) the shifted onset ends there, so legato lines stay joined
 * and notes never overlap. Mutates the items of partNoteTimes (still sorted by their original start).
 */
export function applySungOnsets(items, voice = {}) {
  const seed = Number(voice?.seed) || 0;
  let prev = null;
  for (const it of items) {
    const n = it.note;
    let off = Number(n?.offsetMs);
    off = Number.isFinite(off) ? Math.max(-100, Math.min(100, off)) : 0;
    const ts = noteSeed(n, 'timing');
    if (ts != null) {
      const r = hash32(`${seed}|timing|${n.id ?? it.index}|${ts}`) / 4294967296;
      off += (r * 2 - 1) * ONSET_TAKE_MS;
    }
    if (off) {
      const lo = prev ? prev.startMs + 10 : -Infinity;
      const hi = it.endMs - 10;
      const s = Math.max(lo, Math.min(hi, it.startMs + off));
      if (hi > lo && s !== it.startMs) {
        if (prev && prev.endMs >= it.startMs - 1) prev.endMs = Math.max(prev.startMs + 10, s); // legato stays joined
        else if (prev && prev.endMs > s) prev.endMs = s;
        it.startMs = s;
      }
    }
    prev = it;
  }
  return items;
}

/**
 * Split timed notes into phrases. A phrase ends at a rest lyric (R, r, sil, pau, '') or at a silence
 * of at least restMs between consecutive notes. Phrases longer than maxMs are split at their largest gap.
 * @param {{startMs:number,endMs:number,note?:{lyric:string},lyric?:string}[]} items sorted by startMs
 * @returns {Array<Array>} arrays of items
 */
export function segmentPhrases(items, opts = {}) {
  const restMs = Number.isFinite(opts.restMs) ? opts.restMs : PHRASE_REST_MS;
  const maxMs = Number.isFinite(opts.maxMs) ? opts.maxMs : MAX_PHRASE_MS;
  const phrases = [];
  let cur = [];
  let curEnd = -Infinity;
  for (const it of items) {
    const lyric = it.note ? it.note.lyric : it.lyric;
    if (isRestLyric(lyric)) {
      if (cur.length) phrases.push(cur);
      cur = [];
      curEnd = -Infinity;
      continue;
    }
    if (cur.length && it.startMs - curEnd >= restMs) {
      phrases.push(cur);
      cur = [];
      curEnd = -Infinity;
    }
    cur.push(it);
    if (it.endMs > curEnd) curEnd = it.endMs;
  }
  if (cur.length) phrases.push(cur);
  const out = [];
  for (const p of phrases) splitLong(p, maxMs, out);
  return out;
}

function splitLong(p, maxMs, out) {
  const span = p.length ? Math.max(...p.map((x) => x.endMs)) - p[0].startMs : 0;
  if (p.length < 2 || span <= maxMs) {
    out.push(p);
    return;
  }
  // split at the largest gap (ties: the one closest to the middle)
  let best = 1;
  let bestGap = -Infinity;
  let end = p[0].endMs;
  const mid = p[0].startMs + span / 2;
  for (let i = 1; i < p.length; i++) {
    const gap = p[i].startMs - end;
    const score = gap - Math.abs(p[i].startMs - mid) * 1e-6;
    if (score > bestGap) {
      bestGap = score;
      best = i;
    }
    if (p[i].endMs > end) end = p[i].endMs;
  }
  splitLong(p.slice(0, best), maxMs, out);
  splitLong(p.slice(best), maxMs, out);
}

/** Phonemes given explicitly: note.phonemes ("k a" or array) or raw-phoneme lyric (".k a" SynthV, "[k a]" OpenUtau). */
export function explicitPhonemes(note) {
  const ph = note?.phonemes;
  if (Array.isArray(ph)) {
    const list = ph.map(String).filter(Boolean);
    return list.length ? list : null;
  }
  if (typeof ph === 'string' && ph.trim()) return ph.trim().split(/\s+/);
  const lyric = String(note?.lyric ?? '').trim();
  let m = /^\.(.+)$/.exec(lyric);
  if (m && m[1].trim()) return m[1].trim().split(/\s+/);
  m = /^\[(.+)\]$/.exec(lyric);
  if (m && m[1].trim()) return m[1].trim().split(/\s+/);
  return null;
}

const copyEntries = (list) => list.filter((o) => o && typeof o === 'object').map((o) => ({ ...o }));

/** Built-in note expressions copied onto PlanNotes as top-level fields, with their defaults. */
const PLAN_NOTE_EXPS = Object.freeze({ vel: 100, vol: 100, atk: 100, dec: 0, mod: 0 });

/**
 * Per-track expression default overrides (OpenUtau track_expressions; core Track.expressions). Accepts
 * { [abbr]: { def } | number } or [{ abbr, def }] and returns { [abbr]: number }, or null when there are none.
 */
export function trackExpressionDefaults(track) {
  const src = track?.expressions;
  if (!src || typeof src !== 'object') return null;
  const out = {};
  const put = (abbr, v) => {
    if (typeof abbr !== 'string' || !abbr) return;
    const d = v && typeof v === 'object' ? (v.def ?? v.default ?? v.defaultValue ?? v.default_value) : v;
    if (d === null || d === undefined || d === '' || typeof d === 'boolean') return;
    const x = Number(d);
    if (Number.isFinite(x)) out[abbr] = x;
  };
  if (Array.isArray(src)) for (const e of src) put(e?.abbr, e);
  else for (const k of Object.keys(src).sort()) put(k, src[k]);
  return Object.keys(out).length ? out : null;
}

/** Override for one expression id from trackExpressionDefaults() (exact abbr, then lower case), else undefined. */
export function trackDefaultFor(defaults, id) {
  if (!defaults || !id) return undefined;
  if (Object.prototype.hasOwnProperty.call(defaults, id)) return defaults[id];
  const lc = String(id).toLowerCase();
  for (const k of Object.keys(defaults)) if (k.toLowerCase() === lc) return defaults[k];
  return undefined;
}

/**
 * PlanNote[] for a phrase (ms relative to phraseStartMs). opts: { expDefaults? (trackExpressionDefaults: a note
 * whose built-in expression is at the global default sings the track's default instead), customDefaults?
 * ({ [abbr]: value } track defaults of custom note expressions, applied where the note sets no value) }.
 * Optional fields, present only when the note has them (so phrase keys of notes without them do not change):
 *   phonemeOverrides [{ index, alias?, preutterDelta?, overlapDelta?, attackDelta?, releaseDelta? }] (OpenUtau
 *                    per-phoneme alias / timing overrides, ms; see core/model.js createNote)
 *   phonemeExps      [{ index, abbr, value }] per-phoneme expression values
 *   phonemeStrengths [ratio] per-phoneme strength (Synthesizer V phoneme Strength, 1 = normal)
 *   phonemeAlts      [index] per-phoneme alternative pronunciation (Synthesizer V; 0 = default)
 *   phonemizer       per-note phonemizer id (OpenUtau Note Properties "Phonemizer"), when not 'auto' / inherited
 *   seed             { pitch, timing, timbre } take seeds of the active retake (note.takes, or note.seed), present
 *                    only when one is not the default take 0; combine with voice.seed
 *   musicalType      'sing' | 'rap' (Synthesizer V per-note pitch mode), expPad { x, y } (SV2 Expression Pad),
 *   rap              { tone?, intonation?, accent? } (SV rap settings)
 *   evenSyllables    true: the syllables of the note share its time equally (SV "Evenly split note into
 *                    syllables", core note.evenSyllables)
 *   exp              { [abbr]: number } the note's values of custom expressions (project.expressions, e.g. UTAU
 *                    flag expressions; note.exp[abbr]) plus opts.customDefaults where it sets none (built-in
 *                    expressions are the top-level vel / vol / atk / dec / mod / clr fields)
 * The pitch model (pitch.js) already applies musicalType, expPad, vibratoMod, jitter, rap and the pitch take to
 * f0; engines may read them for timbre. note.offsetMs and the timing take move startMs (applySungOnsets).
 */
export function makePlanNotes(items, phraseStartMs, opts = {}) {
  const xd = opts?.expDefaults || null;
  const cd = opts?.customDefaults && typeof opts.customDefaults === 'object' ? opts.customDefaults : null;
  const builtin = (exp, k) => {
    const v = exp[k];
    const o = xd ? trackDefaultFor(xd, k) : undefined;
    if (Number.isFinite(v)) return o !== undefined && v === PLAN_NOTE_EXPS[k] ? o : v;
    return o !== undefined ? o : PLAN_NOTE_EXPS[k];
  };
  return items.map((it, index) => {
    const n = it.note;
    const exp = n.exp || {};
    const pn = {
      id: n.id,
      index,
      lyric: String(n.lyric ?? ''),
      tone: Number(n.tone) || 0,
      startMs: round3(it.startMs - phraseStartMs),
      endMs: round3(it.endMs - phraseStartMs),
      phonemes: explicitPhonemes(n),
      phonemeDurations: Array.isArray(n.phonemeDurations) ? n.phonemeDurations.slice() : null,
      phonemeOffsets: Array.isArray(n.phonemeOffsets) ? n.phonemeOffsets.slice() : null,
      vel: builtin(exp, 'vel'),
      vol: builtin(exp, 'vol'),
      atk: builtin(exp, 'atk'),
      dec: builtin(exp, 'dec'),
      mod: builtin(exp, 'mod'),
      lang: n.lang || null,
      clr: exp.clr || '',
      extend: isExtensionLyric(n.lyric),
    };
    let custom = null;
    for (const k of Object.keys(exp).sort()) {
      if (k === 'clr' || Object.prototype.hasOwnProperty.call(PLAN_NOTE_EXPS, k)) continue;
      const v = exp[k];
      if (v === null || v === undefined || v === '' || typeof v === 'boolean') continue;
      const x = Number(v);
      if (Number.isFinite(x)) (custom || (custom = {}))[k] = x;
    }
    if (cd) {
      for (const k of Object.keys(cd).sort()) {
        const x = Number(cd[k]);
        if (Number.isFinite(x) && !(custom && k in custom)) (custom || (custom = {}))[k] = x;
      }
    }
    if (custom) pn.exp = custom;
    if (n.evenSyllables === true) pn.evenSyllables = true;
    if (Array.isArray(n.phonemeOverrides) && n.phonemeOverrides.length) pn.phonemeOverrides = copyEntries(n.phonemeOverrides);
    if (Array.isArray(n.phonemeExps) && n.phonemeExps.length) pn.phonemeExps = copyEntries(n.phonemeExps);
    if (Array.isArray(n.phonemeStrengths) && n.phonemeStrengths.some((v) => v != null && Number.isFinite(Number(v)) && Number(v) !== 1)) {
      pn.phonemeStrengths = n.phonemeStrengths.map((v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : 1));
    }
    if (Array.isArray(n.phonemeAlts) && n.phonemeAlts.some((v) => Number(v) > 0)) pn.phonemeAlts = n.phonemeAlts.map((v) => Math.max(0, Math.round(Number(v) || 0)));
    const phz = typeof n.phonemizer === 'string' ? n.phonemizer.trim() : '';
    if (phz && phz !== 'auto' && phz !== 'inherit' && phz !== 'default') pn.phonemizer = phz;
    // only a take other than the default (0) changes anything, so only then is the seed part of the phrase key
    const takeSeeds = noteTakeSeeds(n);
    if (takeSeeds) pn.seed = takeSeeds;
    if (n.musicalType === 'sing' || n.musicalType === 'rap') pn.musicalType = n.musicalType;
    if (n.expPad && typeof n.expPad === 'object' && (Number(n.expPad.x) || Number(n.expPad.y))) {
      pn.expPad = { x: Number(n.expPad.x) || 0, y: Number(n.expPad.y) || 0 };
    }
    if (n.rap && typeof n.rap === 'object' && Object.keys(n.rap).length) pn.rap = { ...n.rap };
    return pn;
  });
}

/** Part-relative tick of every frame: frame i is at absolute ms startMs + i*frameMs. */
export function frameTicks(startMs, nFrames, frameMs, tempo, partPosition = 0) {
  const ticks = new Float64Array(nFrames);
  for (let i = 0; i < nFrames; i++) ticks[i] = tempo.msToTick(startMs + i * frameMs) - partPosition;
  return ticks;
}

/** Curve interpolation modes (Synthesizer V per-parameter "Interpolation"; SVP curve.mode). Default 'linear'. */
export const CURVE_MODES = ['linear', 'cosine', 'cubic', 'sigmoid'];
const CURVE_MODE_SET = new Set(CURVE_MODES);

/** Interpolation mode of a curve object ({ xs, ys, mode? }): one of CURVE_MODES. */
export function curveMode(c) {
  const m = typeof c?.mode === 'string' ? c.mode.toLowerCase() : '';
  return CURVE_MODE_SET.has(m) ? m : 'linear';
}

/**
 * Tangents for 'cubic' (SV "modified Catmull-Rom"): central slopes, flat at both ends, limited with
 * Fritsch–Carlson so the curve never overshoots its points (same rule as the .svp importer's resampling).
 */
function cubicTangents(xs, ys) {
  const n = xs.length;
  const m = new Float64Array(n);
  const d = new Float64Array(Math.max(0, n - 1));
  const y = (i) => Number(ys[i]) || 0;
  for (let i = 0; i < n - 1; i++) d[i] = (y(i + 1) - y(i)) / Math.max(1e-9, xs[i + 1] - xs[i]);
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (y(i + 1) - y(i - 1)) / Math.max(1e-9, xs[i + 1] - xs[i - 1]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return m;
}

const SIG_K = 10;
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const SIG_LO = sigmoid(-SIG_K / 2);
const SIG_HI = sigmoid(SIG_K / 2);

/**
 * Sample a part curve at monotonically increasing ticks (interpolated by the curve's mode, linear by default;
 * the default value outside the points). def overrides the descriptor default (curves without a descriptor
 * default to 0).
 */
export function sampleCurveFrames(part, cid, ticks, out, def) {
  const desc = CURVE_MAP[cid];
  if (!Number.isFinite(def)) def = desc ? desc.def : 0;
  const c = part?.curves?.[cid];
  const n = ticks.length;
  out = out || new Float32Array(n);
  if (!c || !Array.isArray(c.xs) || !c.xs.length || !Array.isArray(c.ys)) {
    out.fill(def);
    return out;
  }
  const { xs, ys } = c;
  const last = xs.length - 1;
  const mode = curveMode(c);
  // computed over the whole curve each time (curves are edited in place, so a cache could go stale)
  const tang = mode === 'cubic' && last > 0 ? cubicTangents(xs, ys) : null;
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = ticks[i];
    if (t < xs[0] || t > xs[last]) {
      out[i] = def;
      continue;
    }
    while (j < last && xs[j + 1] <= t) j++;
    while (j > 0 && xs[j] > t) j--;
    if (j >= last) {
      out[i] = Number(ys[last]) || 0;
      continue;
    }
    const x0 = xs[j];
    const x1 = xs[j + 1];
    const y0 = Number(ys[j]) || 0;
    const y1 = Number(ys[j + 1]) || 0;
    if (x1 === x0) {
      out[i] = y1;
      continue;
    }
    if (mode === 'linear' || y0 === y1) {
      out[i] = y0 + ((y1 - y0) * (t - x0)) / (x1 - x0); // same operations as before modes existed (stable keys)
      continue;
    }
    const u = (t - x0) / (x1 - x0);
    if (mode === 'cosine') out[i] = y0 + ((y1 - y0) * (1 - Math.cos(Math.PI * u))) / 2;
    else if (mode === 'sigmoid') out[i] = y0 + (y1 - y0) * ((sigmoid(SIG_K * (u - 0.5)) - SIG_LO) / (SIG_HI - SIG_LO));
    else {
      const h = x1 - x0;
      const u2 = u * u;
      const u3 = u2 * u;
      out[i] = (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * tang[j] + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * tang[j + 1];
    }
  }
  return out;
}

/**
 * OpenUtau vibrato volume link: multiply the 'vol' engine curve by the vibrato's volume factor over every note
 * that has an explicit vibrato with volLink != 0. group items: [{ note, startMs, endMs }] absolute ms;
 * frame i is at absolute ms startMs + i*frameMs. Mutates curves.vol (clamped to 0..200 %).
 */
export function applyVibratoVolumeLink(curves, group, startMs, frameMs) {
  const vol = curves?.vol;
  if (!vol || !vol.length) return;
  for (const it of group) {
    const v = it.note?.vibrato;
    if (!v || typeof v !== 'object' || !(Number(v.length) > 0) || !(Number(v.volLink) || 0)) continue;
    const vib = normalizeVibrato(v);
    if (!vib.volLink) continue;
    const dur = it.endMs - it.startMs;
    if (!(dur > 0)) continue;
    const vibStart = it.startMs + (dur * (100 - vib.length)) / 100;
    let i0 = Math.ceil((vibStart - startMs) / frameMs - 1e-9);
    let i1 = Math.ceil((it.endMs - startMs) / frameMs - 1e-9);
    if (i0 < 0) i0 = 0;
    if (i1 > vol.length) i1 = vol.length;
    for (let i = i0; i < i1; i++) {
      const f = vibratoVolumeFactor(vib, startMs + i * frameMs - it.startMs, dur);
      if (f === 1) continue;
      let x = vol[i] * f;
      if (x < 0) x = 0;
      else if (x > 200) x = 200;
      vol[i] = x;
    }
  }
}

/** Lyrics in a script that identifies their language unambiguously (kana, hangul, han, cyrillic, thai). */
const NON_LATIN_SCRIPT_RE = /[\u3040-\u30ff\u31f0-\u31ff\uff66-\uff9f\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u0400-\u04ff\u0e00-\u0e7f]/;

/**
 * 'auto' language mode: give notes whose lyric is in another unambiguous script than the part language their own
 * language (e.g. kana in an English part), so they are not sung through the part language's rules.
 * Mutates PlanNote.lang (only where it is null). detectLanguage(lyric, fallback) comes from the phonemizer index.
 */
export function assignNoteLanguages(notes, { voice, bank, language, detectLanguage } = {}) {
  if (typeof detectLanguage !== 'function' || !Array.isArray(notes)) return;
  if ((voice?.language || 'auto') !== 'auto') return;
  const langs = Array.isArray(bank?.languages) ? bank.languages : [];
  for (const n of notes) {
    if (!n || n.lang || n.phonemes || n.extend) continue;
    const lyric = String(n.lyric ?? '').trim();
    if (!lyric || isRestLyric(lyric) || isExtensionLyric(lyric) || !NON_LATIN_SCRIPT_RE.test(lyric)) continue;
    let d = null;
    try {
      d = detectLanguage(lyric, language) || null;
    } catch {
      d = null;
    }
    if (!d || d === language || d === 'raw') continue;
    if (langs.length && !langs.includes(d)) continue;
    n.lang = d;
  }
}

/** True when a part curve has no points (always default). */
function curveEmpty(part, cid) {
  const c = part?.curves?.[cid];
  return !c || !Array.isArray(c.xs) || !c.xs.length;
}

/** Prefix of vocal-mode automation curves: part.curves['mode:<modeId>'] = the mode's weight in % (0..150) over time. */
export const MODE_CURVE_PREFIX = 'mode:';

/**
 * Vocal-mode automation of a phrase (Synthesizer V vocalMode_<Name> parameters): { [modeId]: Float32Array }, the
 * weight % per frame of every 'mode:<id>' curve of the part that has points (<id> is a bank mode id or name).
 * Outside its points a curve holds the track's static weight (voice.modes[id]), else the bank mode's default,
 * else 0; values are clamped to 0..150. null when the part automates no vocal mode. Sent to engine backends as
 * req.curves['mode:<id>'] (backends that do not blend modes per frame ignore those keys).
 */
export function buildModeCurves(part, ticks, voice = {}, bank = null) {
  const curves = part?.curves;
  if (!curves || typeof curves !== 'object') return null;
  let out = null;
  for (const cid of Object.keys(curves).sort()) {
    if (!cid.startsWith(MODE_CURVE_PREFIX) || curveEmpty(part, cid)) continue;
    const id = cid.slice(MODE_CURVE_PREFIX.length);
    if (!id) continue;
    const bm = Array.isArray(bank?.modes) ? bank.modes.find((m) => m && (m.id === id || m.name === id)) || null : null;
    const key = bm?.id != null ? String(bm.id) : id;
    const w = Number(voice?.modes?.[key]);
    const def = Number.isFinite(w) ? w : Number.isFinite(Number(bm?.default)) ? Number(bm.default) : 0;
    const arr = sampleCurveFrames(part, cid, ticks, null, def);
    for (let i = 0; i < arr.length; i++) arr[i] = arr[i] < 0 ? 0 : arr[i] > 150 ? 150 : arr[i];
    (out || (out = {}))[key] = arr;
  }
  return out;
}

/**
 * Custom curve expressions of a phrase (project.expressions with type 'curve' whose abbr is not a built-in
 * curve, e.g. DiffSinger velc / ene / pexp or voice-colour curves): { [abbr]: Float32Array } for those the part
 * has points for, sampled with the descriptor default (or the track's override) outside the points, clamped to
 * the descriptor's min..max. list: [{ abbr, def, min?, max? }]. null when none apply. Sent to engine backends in
 * req.curves next to the ENGINE_CURVES (backends ignore keys they do not know).
 */
export function buildCustomCurves(part, ticks, list) {
  if (!Array.isArray(list) || !list.length || !part?.curves) return null;
  let out = null;
  for (const d of list) {
    const abbr = d?.abbr;
    if (typeof abbr !== 'string' || !abbr || CURVE_MAP[abbr] || abbr.startsWith(MODE_CURVE_PREFIX) || curveEmpty(part, abbr)) continue;
    const def = Number.isFinite(Number(d.def)) ? Number(d.def) : 0;
    const arr = sampleCurveFrames(part, abbr, ticks, null, def);
    const lo = Number(d.min);
    const hi = Number(d.max);
    if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) {
      for (let i = 0; i < arr.length; i++) arr[i] = arr[i] < lo ? lo : arr[i] > hi ? hi : arr[i];
    }
    (out || (out = {}))[abbr] = arr;
  }
  return out;
}

/**
 * Engine curves for a phrase: per frame, natural units, with the track VoiceSettings offsets added
 * (gender, tension, breathiness, voicing %, loudness dB, toneShift cents). expDefaults (trackExpressionDefaults)
 * replaces a curve's default value outside its points.
 */
export function buildEngineCurves(part, ticks, voice = {}, expDefaults = null) {
  const v = voice || {};
  const offsets = {
    dyn: Number(v.loudness) || 0,
    tenc: Number(v.tension) || 0,
    bre: Number(v.breathiness) || 0,
    gen: Number(v.gender) || 0,
    shft: Number(v.toneShift) || 0,
  };
  const voicing = Number.isFinite(Number(v.voicing)) ? Number(v.voicing) / 100 : 1;
  const limits = { dyn: [-96, 24], tenc: [-100, 100], bre: [-100, 100], gen: [-100, 100], shft: [-2400, 2400], voic: [0, 100], mouth: [-100, 100], vol: [0, 200] };
  const curves = {};
  for (const cid of ENGINE_CURVES) {
    const arr = sampleCurveFrames(part, cid, ticks, null, trackDefaultFor(expDefaults, cid));
    const off = offsets[cid] || 0;
    const mul = cid === 'voic' ? voicing : 1;
    const [lo, hi] = limits[cid];
    if (off || mul !== 1) {
      for (let i = 0; i < arr.length; i++) {
        let x = arr[i] * mul + off;
        if (x < lo) x = lo;
        else if (x > hi) x = hi;
        arr[i] = x;
      }
    }
    curves[cid] = arr;
  }
  return curves;
}

/**
 * Synthesizer V 2 smart pitch controls of a part (part.pitchControls, core/curves.js pitchControlSampler) per
 * frame: { cents: Float32Array (absolute MIDI cents, NaN where the notes' own pitch applies), exact: Uint8Array
 * (1 inside a freehand control curve) } at part-relative ticks, or null when the part has none.
 */
export function samplePitchControls(part, ticks) {
  const list = Array.isArray(part?.pitchControls) ? part.pitchControls : null;
  if (!list || !list.length || !pitchControlSampler) return null;
  const at = pitchControlSampler(list);
  const spans = [];
  for (const c of list) {
    if (!c || c.type !== 'curve' || !Array.isArray(c.points) || !c.points.length || !Number.isFinite(c.tick)) continue;
    let a = Infinity;
    let b = -Infinity;
    for (const p of c.points) {
      const x = c.tick + Number(p?.[0]);
      if (!Number.isFinite(x)) continue;
      if (x < a) a = x;
      if (x > b) b = x;
    }
    if (b >= a) spans.push([a, b]);
  }
  const n = ticks.length;
  const cents = new Float32Array(n).fill(NaN);
  const exact = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const t = ticks[i];
    const p = at(t);
    if (p == null || !Number.isFinite(p)) continue;
    cents[i] = p * 100;
    any = true;
    for (const [a, b] of spans) {
      if (t >= a && t <= b) {
        exact[i] = 1;
        break;
      }
    }
  }
  return any ? { cents, exact } : null;
}

/**
 * Synthesizer V user pronunciation dictionary (settings.userDictionaries, chosen per track by voice.dictionary):
 * PlanNotes whose lyric has an entry sing its phonemes as if they had been typed as explicit phonemes. Notes with
 * explicit phonemes, rests and extension notes are left alone. Mutates the notes; returns the number replaced.
 */
export function applyUserDictionary(notes, dictionaries, dictId, language) {
  if (!lookupUserDictionary || !Array.isArray(dictionaries) || !dictionaries.length || dictId == null || dictId === '') return 0;
  let k = 0;
  for (const n of notes) {
    if (!n || n.phonemes || n.extend) continue;
    const lyric = String(n.lyric ?? '').trim();
    if (!lyric || isRestLyric(lyric)) continue;
    let ph = null;
    try {
      ph = lookupUserDictionary(dictionaries, dictId, lyric, n.lang || language || '');
    } catch {
      ph = null;
    }
    if (Array.isArray(ph) && ph.length) {
      n.phonemes = ph.map(String);
      n.dictionary = true;
      k++;
    }
  }
  return k;
}

// ------------------------------------------------------------------ banks, languages

let sigCache = new WeakMap();
let cloneCache = new WeakMap();

/** Forget cached bank signatures / clones (call when voicebanks change). */
export function invalidateBankCaches() {
  sigCache = new WeakMap();
  cloneCache = new WeakMap();
}

/** Forget the cached signature and worker copy of one bank object (after it was changed in place). */
export function invalidateBankCache(bank) {
  if (!bank || typeof bank !== 'object') return;
  sigCache.delete(bank);
  cloneCache.delete(bank);
}

/**
 * Stable signature of everything in a bank that can affect synthesis (cached per bank object; opts.fresh
 * recomputes it, and drops the cached worker copy when it changed).
 */
export function bankSignature(bank, opts = {}) {
  if (!bank) return 'none';
  let s = opts.fresh ? null : sigCache.get(bank);
  if (s) return s;
  const old = sigCache.get(bank);
  const h = new Hasher();
  h.str(bank.id).str(bank.kind).str(bank.version ?? '').str(bank.hash ?? bank.updatedAt ?? '');
  h.str(stableStringify(bank.params ?? null));
  h.str(stableStringify(bank.modes ?? null));
  h.str(stableStringify(bank.utau ?? null));
  h.str(stableStringify(bank.pitchDefaults ?? null));
  s = h.digest();
  if (old && old !== s) cloneCache.delete(bank);
  sigCache.set(bank, s);
  return s;
}

function toCloneable(v, depth) {
  if (v === null || typeof v !== 'object') return typeof v === 'function' || typeof v === 'symbol' ? undefined : v;
  if (depth > 16) return undefined;
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof Date || v instanceof RegExp) return v;
  if (typeof Blob !== 'undefined' && v instanceof Blob) return v;
  if (v instanceof Map) {
    const m = new Map();
    for (const [k, x] of v) {
      const c = toCloneable(x, depth + 1);
      if (c !== undefined) m.set(k, c);
    }
    return m;
  }
  if (v instanceof Set) return new Set([...v].map((x) => toCloneable(x, depth + 1)).filter((x) => x !== undefined));
  if (Array.isArray(v)) return v.map((x) => {
    const c = toCloneable(x, depth + 1);
    return c === undefined ? null : c;
  });
  // plain objects and class instances alike: copy own enumerable data fields
  const o = {};
  for (const k of Object.keys(v)) {
    if (depth === 0 && k === 'avatar') continue; // UI only
    const c = toCloneable(v[k], depth + 1);
    if (c !== undefined) o[k] = c;
  }
  return o;
}

/** Structured-clone-safe copy of a bank for the render worker (functions and the avatar dropped). Cached. */
export function sanitizeBank(bank) {
  if (!bank) return null;
  let c = cloneCache.get(bank);
  if (!c) {
    c = toCloneable(bank, 0);
    cloneCache.set(bank, c);
  }
  return c;
}

/**
 * When Latin-script lyrics may replace a voice's own language for a whole part (resolveLanguage): only lyrics of at
 * least minLetters letters count as evidence (detectors are noisy on short syllables: 'la', 're', 'oh', 'can' read
 * as English, 'lat', 'nam' as Cantonese), at least minLyrics distinct ones, the winner holding `share` of them and
 * the voice language at most max(1, priorShare of them).
 */
export const LANGUAGE_SWITCH = Object.freeze({ minLetters: 4, minLyrics: 6, share: 0.75, priorShare: 0.1 });

/** Most common id of a count map (ties: `prefer`, else the first counted), or null. */
function topLanguage(counts, prefer) {
  let best = null;
  let bestN = 0;
  for (const [id, c] of counts) {
    if (c > bestN || (c === bestN && id === prefer)) {
      best = id;
      bestN = c;
    }
  }
  return best;
}

/**
 * Language of a part: VoiceSettings.language unless 'auto'; then the voice's own language (bank.defaultLanguage,
 * else its first tuned language) unless the lyrics clearly are in another language the bank supports:
 *   - lyrics in a script that names its language (kana, hangul, han, cyrillic, thai) that outnumber the Latin ones
 *     decide by majority (ties: the voice language), e.g. kana on an English voice -> 'ja';
 *   - Latin-script lyrics replace the voice language only on clear evidence (LANGUAGE_SWITCH: e.g. a whole English
 *     lyric on an Italian voice), never on a few short syllables ('vo la re', 'sto lat'), as neither OpenUtau
 *     (phonemizer per track) nor Synthesizer V (group language = voice language) switches a group that way.
 * A bank that declares no language of its own keeps the plain majority of the detected languages (ties: its first
 * language). Without detectLanguage (settings.autoLanguageDetect off) the voice language. detectLanguage(lyric,
 * fallback) comes from the phonemizer index.
 */
export function resolveLanguage(voice, bank, notes, detectLanguage) {
  const lang = voice?.language;
  if (lang && lang !== 'auto') return lang;
  const langs = Array.isArray(bank?.languages) ? bank.languages : [];
  const tuned = Array.isArray(bank?.tunedLanguages) ? bank.tunedLanguages.find((l) => typeof l === 'string' && l) : null;
  const prior = (typeof bank?.defaultLanguage === 'string' && bank.defaultLanguage) || tuned || null;
  const fallback = prior || langs[0] || 'en';
  const supported = (id) => !!id && (!langs.length || langs.includes(id));
  if (typeof detectLanguage !== 'function' || !Array.isArray(notes)) return fallback;
  const all = new Map();      // every detection (no declared voice language: plain majority)
  const scripted = new Map(); // lyrics in a script that names its language
  const latin = new Map();    // Latin-script lyrics long enough to be evidence
  let scriptedN = 0;
  let latinN = 0;
  let evidenceN = 0;
  const seen = new Set();
  let total = 0;
  for (const n of notes) {
    const l = String(n?.lyric ?? '').trim();
    if (!l || isRestLyric(l) || isExtensionLyric(l) || l.startsWith('.') || /^\[.*\]$/.test(l) || seen.has(l)) continue;
    seen.add(l);
    let d = null;
    try {
      d = detectLanguage(l, fallback) || null;
    } catch {
      d = null;
    }
    if (!d || d === 'raw') continue;
    all.set(d, (all.get(d) || 0) + 1);
    if (NON_LATIN_SCRIPT_RE.test(l)) {
      scripted.set(d, (scripted.get(d) || 0) + 1);
      scriptedN++;
    } else {
      latinN++;
      if ((l.match(/\p{L}/gu) || []).length >= LANGUAGE_SWITCH.minLetters) {
        latin.set(d, (latin.get(d) || 0) + 1);
        evidenceN++;
      }
    }
    if (++total >= 96) break;
  }
  if (!prior) {
    const detected = topLanguage(all, fallback);
    return detected && supported(detected) ? detected : fallback;
  }
  // mostly lyrics in a script that names its language: their majority (ties: the voice language)
  if (scriptedN > latinN) {
    const w = topLanguage(scripted, prior);
    return w && supported(w) ? w : prior;
  }
  // Latin script: the voice language unless the long lyrics clearly say otherwise
  if (evidenceN >= LANGUAGE_SWITCH.minLyrics) {
    let w = null;
    let wn = 0;
    for (const [id, c] of latin) {
      if (id !== prior && c > wn) {
        w = id;
        wn = c;
      }
    }
    const p = latin.get(prior) || 0;
    if (w && wn >= LANGUAGE_SWITCH.share * evidenceN && p <= Math.max(1, Math.floor(LANGUAGE_SWITCH.priorShare * evidenceN)) && supported(w)) return w;
  }
  return prior;
}

// ------------------------------------------------------------------ phrase inputs

/**
 * Plan all phrases of a voice part (synchronous, no frontend). Options: { part, tempo, bank, voice, bankParams,
 * language, bankSig, frontendVersion, detectLanguage?, userDictionaries? (settings.userDictionaries, used with
 * voice.dictionary), expressionsSig? (signature of the project expressions given to planSegments), frameMs?,
 * sampleRate?, restMs?, maxPhraseMs?, leadInMs?, tailMs?, noteLanguages? (false: no per-note language
 * detection, settings.autoLanguageDetect), expDefaults? / customDefaults? (track expression defaults, see
 * makePlanNotes / trackExpressionDefaults), curveExpressions? ([{ abbr, def, min, max }] custom curve
 * expressions, see buildCustomCurves), settingsSig? (signature of the engine settings sent as req.settings),
 * pitchCurves? (true: the engine sings its own pitch, e.g. DiffSinger's pitch model; the part's pitd / vibe curves
 * are then also sent as curves.pitd / curves.vibe, see PITCH_CURVES), leadInFor? ((group, index) -> ms: a longer
 * lead-in for one phrase, e.g. a long UTAU preutterance the first plan cut off; group = the phrase's timed notes
 * [{ note, index, startMs, endMs }]; used when above leadInMs, capped at MAX_LEAD_IN_MS) }.
 * Muted parts and notes are skipped; voice is the part's effective voice (core effectiveVoice: track voice +
 * part.voice).
 * Returns PhraseInput[]:
 * { key, index, startMs, endMs, durationMs, nFrames, frameMs, sampleRate, notes: PlanNote[],
 *   noteRefs: [{id,startMs,endMs}] (absolute), cents (MIDI cents per frame), f0 (Hz per frame), curves,
 *   language, firstNoteMs, lastNoteMs }
 * startMs/endMs are absolute song ms (frame-grid aligned); notes/curves/f0 are relative to startMs.
 */
export function planPart(o) {
  return [...planPartIter(o)];
}

/** Generator form of planPart (lets callers yield to the event loop between phrases). */
export function* planPartIter(o) {
  const { part, tempo } = o;
  // a muted part (Synthesizer V "Mute group") is not sung at all
  if (!part || part.type === 'audio' || !tempo || part.mute === true) return;
  const items = applySungOnsets(partNoteTimes(part, tempo), o.voice || {});
  const groups = segmentPhrases(items, { restMs: o.restMs, maxMs: o.maxPhraseMs });
  const voiceSig = stableStringify(o.voice || {});
  const bankParams = o.bankParams || pitchDefaultsForBank(o.bank, o.voice);
  for (let gi = 0; gi < groups.length; gi++) yield buildPhraseInput(o, groups[gi], gi, voiceSig, bankParams);
}

/** Lead-in of a phrase: opts.leadInMs (default LEAD_IN_MS), or more when opts.leadInFor(group, index) asks for it. */
function phraseLeadIn(o, group, index) {
  const base = Number.isFinite(o.leadInMs) ? o.leadInMs : LEAD_IN_MS;
  if (typeof o.leadInFor !== 'function') return base;
  let want = 0;
  try {
    want = Number(o.leadInFor(group, index)) || 0;
  } catch {
    want = 0;
  }
  return want > base ? Math.max(base, Math.min(MAX_LEAD_IN_MS, want)) : base;
}

function buildPhraseInput(o, group, index, voiceSig, bankParams) {
  const frameMs = o.frameMs || FRAME_MS;
  const sampleRate = o.sampleRate || SAMPLE_RATE;
  const leadIn = phraseLeadIn(o, group, index);
  const tail = Number.isFinite(o.tailMs) ? o.tailMs : TAIL_MS;
  const restMs = Number.isFinite(o.restMs) ? o.restMs : PHRASE_REST_MS;
  const part = o.part;
  const first = group[0];
  let lastEnd = -Infinity;
  for (const it of group) if (it.endMs > lastEnd) lastEnd = it.endMs;
  const startMs = Math.floor((first.startMs - leadIn) / frameMs) * frameMs;
  const nFrames = Math.max(1, Math.ceil((lastEnd + tail - startMs) / frameMs - 1e-9));
  const durationMs = nFrames * frameMs;

  const language = o.language || 'en';
  const notes = makePlanNotes(group, startMs, { expDefaults: o.expDefaults, customDefaults: o.customDefaults });
  // per-note language detection (Synthesizer V "Automatic Language Detection"; off: the part language for all)
  if (o.noteLanguages !== false) assignNoteLanguages(notes, { voice: o.voice, bank: o.bank, language, detectLanguage: o.detectLanguage });
  applyUserDictionary(notes, o.userDictionaries, o.voice?.dictionary, language);
  const pitchNotes = group.map((it) => {
    const n = it.note;
    const pn = {
      id: n.id,
      startMs: it.startMs - startMs,
      endMs: it.endMs - startMs,
      tone: n.tone,
      detune: n.detune,
      pitch: n.pitch,
      trans: n.trans,
      vibrato: n.vibrato,
    };
    // optional Synthesizer V fields the pitch model reads (only copied when present)
    for (const k of PITCH_NOTE_FIELDS) if (n[k] !== undefined && n[k] !== null) pn[k] = n[k];
    return pn;
  });
  const ticks = frameTicks(startMs, nFrames, frameMs, o.tempo, Number(part.position) || 0);
  const pitd = curveEmpty(part, 'pitd') ? null : sampleCurveFrames(part, 'pitd', ticks);
  const vibe = curveEmpty(part, 'vibe') ? null : sampleCurveFrames(part, 'vibe', ticks);
  const control = samplePitchControls(part, ticks);
  const drift = new Float32Array(nFrames);
  const cents = computePitch({
    notes: pitchNotes,
    startMs: 0,
    endMs: durationMs,
    frameMs,
    curves: { pitd, vibe },
    voice: o.voice || {},
    bankParams,
    bridgeMs: restMs,
    extendBeforeMs: leadIn + frameMs,
    extendAfterMs: tail + frameMs,
    control,
    driftOut: drift,
  });
  let hasDrift = false;
  for (let i = 0; i < nFrames; i++) {
    if (drift[i] !== 0) {
      hasDrift = true;
      break;
    }
  }
  // voice tuning (Key Shift / Pitch Shift) moves only the sung pitch; `cents` (the drawn pitch line) stays on the notes
  const f0 = centsToF0(cents, undefined, voiceTuningCents(o.voice));
  const curves = buildEngineCurves(part, ticks, o.voice || {}, o.expDefaults || null);
  applyVibratoVolumeLink(curves, group, startMs, frameMs);
  // vocal-mode automation travels with the engine curves as curves['mode:<id>'] (DiffSinger speaker / voice-colour mixes)
  const modeCurves = buildModeCurves(part, ticks, o.voice || {}, o.bank);
  if (modeCurves) for (const id of Object.keys(modeCurves)) curves[MODE_CURVE_PREFIX + id] = modeCurves[id];
  // custom curve expressions (DiffSinger velc / ene / … ) travel as curves[abbr]
  const customCurves = buildCustomCurves(part, ticks, o.curveExpressions);
  const customIds = customCurves ? Object.keys(customCurves).sort() : null;
  if (customIds) for (const id of customIds) if (!(id in curves)) curves[id] = customCurves[id];
  // an engine that sings its own pitch (DiffSinger pitch model) gets the drawn deviation / vibrato envelope too;
  // other engines only through f0
  const sentPitch = o.pitchCurves === true ? { pitd, vibe } : null;
  if (sentPitch) for (const id of PITCH_CURVES) if (sentPitch[id]) curves[id] = sentPitch[id];

  const h = new Hasher();
  h.str('cantora-phrase').num(RENDER_VERSION)
    .str(o.bank?.id ?? '').str(o.bank?.kind ?? '').str(o.bankSig ?? '').str(o.frontendVersion ?? '')
    .str(language).str(voiceSig)
    .num(sampleRate).num(frameMs).num(durationMs)
    .str(JSON.stringify(notes, (k, v) => (k === 'id' ? undefined : v))) // ids do not affect audio
    .f32(f0);
  for (const cid of ENGINE_CURVES) h.str(cid).f32(curves[cid]);
  if (modeCurves) for (const id of Object.keys(modeCurves)) h.str(MODE_CURVE_PREFIX + id).f32(modeCurves[id]);
  if (customIds) for (const id of customIds) if (curves[id] === customCurves[id]) h.str(`x:${id}`).f32(customCurves[id]);
  // only hashed when sent (so audio rendered before they were sent is not reused; other keys stay the same)
  if (sentPitch) for (const id of PITCH_CURVES) if (sentPitch[id]) h.str(`p:${id}`).f32(sentPitch[id]);
  // project expression descriptors reach the frontend (UTAU flag expressions): only hashed when there are any
  if (o.expressionsSig) h.str('expressions').str(String(o.expressionsSig));
  // engine settings from the app preferences (frontend.settingsKeys, e.g. DiffSinger steps): only when set
  if (o.settingsSig) h.str('settings').str(String(o.settingsSig));

  return {
    key: h.digest(),
    index,
    startMs,
    endMs: startMs + durationMs,
    durationMs,
    nFrames,
    frameMs,
    sampleRate,
    notes,
    noteRefs: group.map((it) => ({ id: it.note.id, startMs: it.startMs, endMs: it.endMs })),
    cents,
    drift: hasDrift ? drift : null, // humanize drift inside `cents` (getPitchCurve { humanize: false } removes it)
    f0,
    curves,
    language,
    firstNoteMs: first.startMs,
    lastNoteMs: lastEnd,
  };
}

/**
 * A one-note PhraseInput for previews ({ bank, voice, tone, lyric, durationMs, language }).
 * Uses a 1 tick = 1 ms time base, so no project tempo is needed.
 */
export function buildPreviewInput(o) {
  const msTempo = { tickToMs: (t) => t, msToTick: (m) => m };
  const note = {
    id: 'preview',
    position: 0,
    duration: Math.max(40, Number(o.durationMs) || 600),
    tone: Number.isFinite(o.tone) ? o.tone : 60,
    lyric: o.lyric ?? 'la',
    phonemes: o.phonemes ?? null,
    phonemeDurations: null,
    phonemeOffsets: null,
    lang: null,
    pitch: null,
    trans: null,
    vibrato: null,
    exp: { vel: 100, vol: 100, atk: 100, dec: 0, mod: 0, clr: '' },
    detune: 0,
  };
  const part = { id: 'preview', type: 'voice', position: 0, duration: note.duration, notes: [note], curves: {} };
  const [input] = planPart({
    part,
    tempo: msTempo,
    bank: o.bank,
    voice: o.voice,
    bankParams: o.bankParams,
    language: o.language,
    bankSig: o.bankSig,
    frontendVersion: o.frontendVersion,
    detectLanguage: o.detectLanguage,
    userDictionaries: o.userDictionaries,
    expressionsSig: o.expressionsSig,
    settingsSig: o.settingsSig,
    noteLanguages: o.noteLanguages,
    leadInMs: Number.isFinite(o.leadInMs) ? o.leadInMs : 250,
    tailMs: Number.isFinite(o.tailMs) ? o.tailMs : 220,
  });
  return input || null;
}

// ------------------------------------------------------------------ frontend + request

function validateSegments(raw, durationMs, noteCount) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.segments) ? raw.segments : null;
  if (!list) throw new Error('The voice engine returned no phoneme timeline.');
  const out = [];
  for (const s of list) {
    if (!s) continue;
    let a = Number(s.startMs);
    let b = Number(s.endMs);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (a < 0) a = 0;
    if (b > durationMs) b = durationMs;
    if (!(b > a)) continue;
    const seg = { ...s, sym: String(s.sym ?? ''), startMs: a, endMs: b };
    const ni = Number(s.noteIndex);
    seg.noteIndex = Number.isInteger(ni) && ni >= 0 && ni < noteCount ? ni : -1;
    seg.kind = s.kind || 'vowel';
    out.push(seg);
  }
  out.sort((x, y) => x.startMs - y.startMs || x.endMs - y.endMs);
  return out;
}

/**
 * Run the engine frontend on a phrase: frontend.plan({ notes, bank, voice, language, phonemize, durationMs,
 * frameMs, f0, expressions?, settings? }) -> Segment[] (validated, clamped to the phrase, sorted; ms relative to
 * the phrase start). Pass the same expressions / settings whose signatures went into the phrase key (planPart
 * expressionsSig / settingsSig).
 */
export async function planSegments(input, { frontend, bank, voice, phonemize, expressions = null, settings = null }) {
  if (!frontend || typeof frontend.plan !== 'function') {
    throw new Error(`The synthesis engine for "${bank?.kind || 'unknown'}" voices is not available.`);
  }
  const notes = input.notes.map((n) => ({ ...n, phonemes: n.phonemes ? n.phonemes.slice() : null }));
  const req = {
    notes,
    bank,
    voice,
    language: input.language,
    phonemize,
    durationMs: input.durationMs,
    frameMs: input.frameMs,
    f0: input.f0,
  };
  // project expression descriptors (core project.expressions; UTAU flag expressions become seg.data.flags)
  if (Array.isArray(expressions) && expressions.length) req.expressions = expressions;
  if (settings && typeof settings === 'object' && Object.keys(settings).length) req.settings = settings;
  const raw = await frontend.plan(req);
  return validateSegments(raw, input.durationMs, input.notes.length);
}

/**
 * Backend render request (contract: docs/ARCHITECTURE.md "Engine backend"); the bank is attached by the pool.
 * req.curves holds the ENGINE_CURVES plus 'mode:<modeId>' (weight % per frame) for every vocal mode the part
 * automates (see buildModeCurves), the custom curve expressions the part draws (buildCustomCurves) and, for an
 * engine that sings its own pitch (planPart pitchCurves), 'pitd' (cents) / 'vibe' (% vibrato depth) where the part
 * draws them (PITCH_CURVES; already inside f0 for every engine).
 * Optional, only when given: req.expressions (the project expression descriptors with the track's default
 * overrides), req.settings (engine settings from the app preferences, frontend.settingsKeys) and req.fresh
 * (true: re-rendered on request, app.render.invalidatePhrase — backends should bypass their own per-phrase
 * caches).
 */
export function phraseRequest(input, { kind, voice, segments, expressions = null, settings = null, fresh = false }) {
  const req = {
    kind,
    bank: null,
    voice,
    sampleRate: input.sampleRate,
    durationMs: input.durationMs,
    frameMs: input.frameMs,
    segments,
    notes: input.notes,
    f0: input.f0,
    curves: input.curves,
    seed: Number(voice?.seed) || 0,
    language: input.language,
    key: input.key,
  };
  if (Array.isArray(expressions) && expressions.length) req.expressions = expressions;
  if (settings && typeof settings === 'object' && Object.keys(settings).length) req.settings = settings;
  if (fresh) req.fresh = true;
  return req;
}

/** Group plan segments per note: [{ noteId, phonemes }] (silence excluded; aliases preferred for alias segments). */
export function phonemesByNote(notes, segments) {
  const map = new Map();
  for (const n of notes) map.set(n.index, []);
  for (const s of segments || []) {
    if (s.kind === 'silence' || s.noteIndex < 0) continue;
    const list = map.get(s.noteIndex);
    if (!list) continue;
    list.push(s.kind === 'alias' && s.alias ? String(s.alias) : s.sym);
  }
  return notes.map((n) => ({ noteId: n.id, phonemes: map.get(n.index) || [] }));
}
