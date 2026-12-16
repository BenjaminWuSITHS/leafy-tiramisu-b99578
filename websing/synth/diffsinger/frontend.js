// (1.1.10) websing: copied from Cantora src/synth/diffsinger/frontend.js
// DiffSinger engine frontend (main thread): lyrics -> bank phonemes (g2p.js) -> phoneme timeline.
//
// Timings come from the bank's duration model (dsdur/linguistic.onnx + dur.onnx, run here with ort.js) and
// are fitted to the notes exactly like OpenUtau's DiffSingerBasePhonemizer:
//   * phonemes are grouped at note onsets: a group starts at a vowel (or at the glide of a
//     consonant-glide-vowel syllable) placed exactly at its note's start; consonants before the first vowel of
//     a word belong to the previous group, i.e. they sit BEFORE the note start;
//   * word_div / word_dur (frames of hop_size / sample_rate) describe those groups; the head group is SP from
//     the phrase start, gaps of >= 50 ms between notes become SP groups;
//   * predicted durations of each note group are stretched to fill the time to the next note onset; the
//     consonants of SP groups (phrase head, after a rest) keep their predicted length.
// Without a duration model (or when it fails) rule-based consonant lengths are used. User phonemeDurations
// (scale) and phonemeOffsets (ms) are applied last. Duration results are cached by input hash. The duration
// sessions of at most MAX_DUR_BANKS banks stay loaded (least recently used released, also after FRONTEND_IDLE_MS
// without a run, or on frontend.release(bankId)); a released bank reloads them on its next phrase.
//
// Segment (docs/ARCHITECTURE.md + DiffSinger contract):
//   { sym: bank phoneme ('ja/a', 'SP', 'AP'), kind: 'vowel'|'consonant'|'silence'|'breath', startMs, endMs,
//     noteIndex (-1 for SP padding), data: { lang, phonemeId, wordIndex, isOnset, position: 'pre'|'onset'|'post',
//     type, source } }   — a continuous timeline from 0 to durationMs.

import { BankG2p, lyricKind } from './g2p.js';
import {
  loadPhonemeTable, loadLanguages, loadEmbed, dsUrl, speakerMix, mixEmbeds, mapOwnEmbeds, normalizeLang, frameMsOf,
  cfgBool, cfgValue, clearTableCache, fileName, isTransientError,
} from './dsfs.js';
import { loadOrt, getSession, runSession, inputInfo, makeTensor, releaseSessions } from './ort.js';
import { SUGGESTED_EXPRESSIONS } from './expressions.js';
import { loadDictionary } from './dictload.js';
import { createRemoteOrtDeps, remoteOrtUsable } from './ort-remote.js';

export const VERSION = 'ds-frontend-2';

/** Part curves the DiffSinger engine honours (backend.js; pitd / vibe through the pitch). */
export const SUPPORTED_CURVES = Object.freeze(['pitd', 'vibe', 'dyn', 'tenc', 'bre', 'voic', 'gen', 'shft', 'vol']);
/** Note expressions the DiffSinger engine honours (vel = consonant velocity, vol = note volume, clr = voice colour). */
export const SUPPORTED_EXPRESSIONS = Object.freeze(['vel', 'vol', 'clr']);
/** Custom curve expressions the backend reads from req.curves: OpenUtau's velc / ene / pexp and clNN voice colours. */
const CUSTOM_CURVE_RE = /^(?:velc|ene|pexp|cl\d{1,3})$/i;

/**
 * OpenUtau's DiffSinger renderer expressions ("Add all expressions suggested by renderers"): velocity, energy and
 * pitch expressiveness curves (expressions.js). Voice-colour curves (cl01, cl02 …) depend on the bank:
 * bank.suggestedExpressions (install.js resolveDsBank) lists them for banks with several voice colours.
 */
export { SUGGESTED_EXPRESSIONS };

/**
 * App settings handed to the backend as req.settings (render manager; their values are part of the phrase key):
 * DiffSinger render steps / depth, level calibration, OpenUtau's "Local Variance Update for Pitch Edits".
 */
export const SETTINGS_KEYS = Object.freeze(['dsStepsAcoustic', 'dsStepsVariance', 'dsStepsPitch', 'dsDepth', 'dsNormalize', 'dsLocalVarianceUpdate']);

/** OpenUtau "Phrase merge time" choices (ms) besides 'auto'. */
export const PHRASE_MERGE_OPTIONS_MS = Object.freeze([2500, 5000, 7500, 10000]);
/** Rest length (ms) below which 'auto' merges nearby notes into one DiffSinger phrase (more context for the models). */
export const AUTO_PHRASE_MERGE_MS = 1000;

/**
 * DiffSinger-only preferences (OpenUtau Preferences > DiffSinger / Rendering and the DiffSinger piano-roll toolbar),
 * for the shell's Preferences rows and toolbar toggles. `render: true` = sent as req.settings (SETTINGS_KEYS);
 * the others are read on the main thread (planner phrase split, phoneme labels, live pitch display), so changing
 * them does not re-key every phrase.
 */
export const PREFERENCES = Object.freeze([
  { id: 'dsStepsAcoustic', label: 'Render steps (acoustic)', type: 'number', options: [2, 5, 10, 20, 50, 100, 200, 500, 1000], default: null, render: true },
  { id: 'dsStepsVariance', label: 'Render steps (variance)', type: 'number', options: [2, 5, 10, 20, 50, 100, 200, 500, 1000], default: null, render: true },
  { id: 'dsStepsPitch', label: 'Render steps (pitch)', type: 'number', options: [2, 5, 10, 20, 50, 100, 200, 500, 1000], default: null, render: true },
  { id: 'dsDepth', label: 'Render depth', type: 'number', min: 0, max: 1, step: 0.05, default: 1, render: true },
  { id: 'dsNormalize', label: 'Even out voicebank loudness', type: 'boolean', default: true, render: true },
  { id: 'dsLocalVarianceUpdate', label: 'Local variance update for pitch edits', type: 'boolean', default: true, render: true,
    help: 'On: drawn pitch deviations / vibrato also shape the AI breathiness, energy and tension. Off: those follow the AI pitch only, so pitch edits re-render faster.' },
  { id: 'dsPhraseMergeMs', label: 'Phrase merge time', type: 'enum', options: ['auto', ...PHRASE_MERGE_OPTIONS_MS], default: 'auto', render: false,
    help: 'Notes separated by shorter rests are rendered as one phrase (Auto: rests under 1 s).' },
  { id: 'dsAutoMerge', label: 'Auto-merge nearby phrases', type: 'boolean', default: true, render: false, toolbar: true },
  { id: 'dsLivePitch', label: 'Live pitch', type: 'enum', options: ['off', 'normal', 'fast'], default: 'off', render: false, toolbar: true },
  { id: 'dsHideLangPrefix', label: 'Hide language prefix from phoneme editor', type: 'boolean', default: false, render: false },
]);
/** Every DiffSinger preference id (PREFERENCES). */
export const PREFERENCE_KEYS = Object.freeze(PREFERENCES.map((p) => p.id));

const prefsOf = (settings) => (settings && typeof settings === 'object' ? settings : {});

/**
 * Rest length (ms) at which DiffSinger phrases split (planner restMs): OpenUtau's phrase merge time —
 * settings.dsPhraseMergeMs 'auto' (default) = AUTO_PHRASE_MERGE_MS, else 2500 / 5000 / 7500 / 10000 (ms; values up
 * to 60 are read as seconds, others snap to the nearest choice). null with settings.dsAutoMerge false (the
 * "Auto-merge nearby phrases" toggle off): the planner's own split (PHRASE_REST_MS).
 */
export function phraseRestMs(settings = null) {
  const s = prefsOf(settings);
  if (s.dsAutoMerge === false || s.dsAutoMerge === 'false') return null;
  const v = s.dsPhraseMergeMs;
  if (v == null || v === '' || String(v).toLowerCase() === 'auto') return AUTO_PHRASE_MERGE_MS;
  let n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return AUTO_PHRASE_MERGE_MS;
  if (n <= 60) n *= 1000;
  return PHRASE_MERGE_OPTIONS_MS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
}

/**
 * Display label of a bank phoneme: without its language prefix ('ja/a' -> 'a') when the "Hide language prefix"
 * preference (settings.dsHideLangPrefix, or `true`) is on; the symbol itself otherwise. SP / AP stay as they are.
 */
export function labelFor(sym, settings = null) {
  const s = String(sym ?? '');
  const hide = settings === true || prefsOf(settings).dsHideLangPrefix === true || prefsOf(settings).dsHideLangPrefix === 'true';
  if (!hide) return s;
  const i = s.indexOf('/');
  return i > 0 && i < s.length - 1 ? s.slice(i + 1) : s;
}

/**
 * Voice overrides for a live-pitch preview render (OpenUtau Live Pitch Normal / Fast): AI pitch, curves collected;
 * 'fast' uses draft pitch steps. null for 'off'.
 */
export function livePitchVoice(mode = 'normal', settings = null) {
  const m = String(mode || 'off').toLowerCase();
  if (m !== 'normal' && m !== 'fast') return null;
  const steps = Number(prefsOf(settings).dsStepsPitch);
  return { dsPitch: 'ai', dsPitchSteps: m === 'fast' ? 4 : Number.isFinite(steps) && steps >= 1 ? steps : 8 };
}

/**
 * Capability declaration (core engines.js engineCapabilities, params-model supportsParam): a lane descriptor
 * { kind: 'curve'|'note', id, abbr, mode? } -> whether it changes the sound of a DiffSinger voice. Vocal-mode lanes
 * ('mode:<speaker id>') mix the bank's voice colours; custom curves velc / ene / pexp / clNN are read too.
 */
export function supports(key, desc) {
  if (!desc || desc.type === 'rap') return true; // rap intonation: the shared pitch model (editor pitch)
  if (desc.kind === 'curve') {
    if (desc.mode != null) return true;
    if (SUPPORTED_CURVES.includes(desc.id)) return true;
    return CUSTOM_CURVE_RE.test(String(desc.abbr || desc.id || ''));
  }
  if (desc.kind === 'note') return SUPPORTED_EXPRESSIONS.includes(desc.id);
  return true;
}
supports.curves = SUPPORTED_CURVES;
supports.exp = SUPPORTED_EXPRESSIONS;
supports.modeCurves = true; // speaker / voice-colour weights per frame (backend speakerCurves)
supports.suggestedExpressions = SUGGESTED_EXPRESSIONS;
// OpenUtau's DiffSinger-only piano-roll toolbar: Live Pitch (Normal / Fast) and Auto-merge nearby phrases
supports.livePitch = true;
supports.livePitchModes = Object.freeze(['normal', 'fast']);
supports.phraseMerge = true;
supports.phraseRestMs = phraseRestMs;
/** Gaps between notes at least this long become SP (silence) words. */
export const GAP_SP_MS = 50;
/** Main-thread ORT threads (the duration model is tiny; one thread avoids spinning the UI thread). */
const MAIN_THREADS = 1;
/** Wait (ms) before a plan retries a duration-model load that failed for a passing reason (see ensureDur); it
 * doubles with every further failure, up to DUR_RETRY_MAX_MS. */
export const DUR_RETRY_MS = 5000;
export const DUR_RETRY_MAX_MS = 120000;
/** Failures worth a retry: network / HTTP 5xx (dsfs transient errors) and ORT's start-up (time limit on a busy machine). */
export function retryableDurError(err) {
  if (isTransientError(err)) return true;
  return /did not finish within|could not start/i.test(String(err?.message || err || ''));
}
const DUR_CACHE_MAX = 400;
const EPS = 1e-6;

const LANG_NAMES = {
  zh: 'Chinese', ja: 'Japanese', en: 'English', ko: 'Korean', yue: 'Cantonese', es: 'Spanish', it: 'Italian',
  fr: 'French', de: 'German', pt: 'Portuguese', ru: 'Russian', pl: 'Polish', th: 'Thai', id: 'Indonesian', tl: 'Tagalog',
  vi: 'Vietnamese', tr: 'Turkish',
};
const PHONEMIZERS = [
  { id: 'auto', name: 'DIFFS (voicebank dictionary)' },
  ...Object.entries(LANG_NAMES).map(([id, name]) => ({ id: `diffs-${id}`, name: `DIFFS ${id.toUpperCase()} (${name})`, language: id })),
];

/* ================================================================== pure planning helpers */

const baseSym = (s) => (String(s).includes('/') ? String(s).slice(String(s).indexOf('/') + 1) : String(s));

const CONSONANT_MS = { stop: 45, plosive: 45, affricate: 75, fricative: 85, aspirate: 65, nasal: 55, liquid: 45, semivowel: 45, tap: 25, trill: 50, approximant: 45 };

/** Default length (ms) of a consonant of a dictionary type, for rule-based timing. */
export function consonantMs(type) {
  return CONSONANT_MS[type] || 60;
}

/**
 * OpenUtau's phoneme distribution: which phonemes start a note group (vowels, or the glide of
 * consonant-glide-vowel; the first phoneme when there is no vowel).
 * @param {{vowel: boolean, glide: boolean}[]} phs
 * @returns {boolean[]}
 */
export function groupStarts(phs) {
  const n = phs.length;
  const start = new Array(n).fill(false);
  if (!n) return start;
  if (!phs.some((p) => p.vowel)) start[0] = true;
  for (let i = 0; i < n; i++) {
    if (!phs[i].vowel) continue;
    if (i >= 2 && phs[i - 1].glide && !phs[i - 1].vowel && !phs[i - 2].vowel) start[i - 1] = true;
    else start[i] = true;
  }
  return start;
}

/**
 * Words and groups of a phrase.
 * @param {object[]} notes PlanNotes (ms relative to the phrase start, sorted)
 * @param {(note: object, i: number) => {kind: string, phonemes: object[], lang?: string, source?: string}} convert
 * @param {{ gapMs?: number, special?: (name: string) => object }} [opts]
 * @returns {{ phs: object[], groups: object[], words: object[], endMs: number }}
 *   phs[k] = { ...ph, noteIndex, wordIndex, group, pre }
 *   groups[g] = { kind: 'sp'|'note', startMs, endMs, ph0, ph1, tone, noteIndex }
 */
export function buildPhrase(notes, convert, opts = {}) {
  const gapMs = Number.isFinite(opts.gapMs) ? opts.gapMs : GAP_SP_MS;
  const special = opts.special || ((name) => ({ sym: name, lang: '', type: 'vowel', vowel: true, glide: false, special: name }));
  const list = (notes || []).filter((n) => n && Number.isFinite(n.startMs) && Number.isFinite(n.endMs) && n.endMs > n.startMs);
  const words = [];
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    const ext = n.extend === true || lyricKind(n.lyric) === 'extend';
    const last = words[words.length - 1];
    if (ext && last && last.kind !== 'rest' && n.startMs - last.endMs < gapMs) {
      last.notes.push(n);
      last.endMs = Math.max(last.endMs, n.endMs);
      continue;
    }
    let conv = null;
    if (ext) {
      // melisma after a gap (or at the phrase start): sing the previous vowel again
      const prevVowel = last ? [...last.phonemes].reverse().find((p) => p.vowel && !p.special) : null;
      conv = prevVowel
        ? { kind: 'phonemes', phonemes: [{ ...prevVowel }], lang: prevVowel.lang, source: 'extend' }
        : convert({ ...n, lyric: 'a', phonemes: null, extend: false }, i);
    } else {
      conv = convert(n, i);
    }
    if (conv?.kind === 'extend') {
      if (last && last.kind !== 'rest' && n.startMs - last.endMs < gapMs) {
        last.notes.push(n);
        last.endMs = Math.max(last.endMs, n.endMs);
        continue;
      }
      const prevVowel = last ? [...last.phonemes].reverse().find((p) => p.vowel && !p.special) : null;
      conv = { kind: 'phonemes', phonemes: prevVowel ? [{ ...prevVowel }] : [special('SP')], source: 'extend' };
    }
    const kind = conv?.kind === 'rest' ? 'rest' : conv?.kind === 'breath' ? 'breath' : 'phonemes';
    let phonemes = Array.isArray(conv?.phonemes) && conv.phonemes.length ? conv.phonemes : [special(kind === 'breath' ? 'AP' : 'SP')];
    if (kind === 'rest') phonemes = [special('SP')];
    words.push({
      kind, notes: [n], startMs: n.startMs, endMs: n.endMs, phonemes, lang: conv?.lang || '', source: conv?.source || '', unknown: conv?.unknown || null,
    });
  }

  const phs = [];
  const groups = [];
  const firstTone = list[0]?.tone ?? 60;
  const push = (ph, g, noteIndex, wordIndex, pre) => {
    phs.push({ ...ph, noteIndex, wordIndex, group: g, pre });
    groups[g].ph1 = phs.length;
  };
  groups.push({ kind: 'sp', startMs: 0, endMs: 0, ph0: 0, ph1: 0, tone: firstTone, noteIndex: -1 });
  push(special('SP'), 0, -1, -1, false);
  let prevEnd = 0;
  for (let w = 0; w < words.length; w++) {
    const word = words[w];
    const lastGroup = groups[groups.length - 1];
    if (word.kind === 'rest') {
      if (lastGroup.kind !== 'sp') {
        groups.push({ kind: 'sp', startMs: Math.min(prevEnd, word.startMs), endMs: 0, ph0: phs.length, ph1: phs.length, tone: word.notes[0].tone, noteIndex: -1 });
        push(special('SP'), groups.length - 1, -1, w, false);
      }
      prevEnd = Math.max(prevEnd, word.endMs);
      continue;
    }
    if (w > 0 && lastGroup.kind !== 'sp' && word.startMs - prevEnd >= gapMs) {
      groups.push({ kind: 'sp', startMs: prevEnd, endMs: 0, ph0: phs.length, ph1: phs.length, tone: word.notes[0].tone, noteIndex: -1 });
      push(special('SP'), groups.length - 1, -1, w, false);
    }
    const starts = groupStarts(word.phonemes);
    let noteK = 0;
    let curNote = word.notes[0];
    for (let k = 0; k < word.phonemes.length; k++) {
      if (starts[k] && noteK < word.notes.length) {
        curNote = word.notes[noteK];
        const prevStart = groups[groups.length - 1].startMs;
        groups.push({
          kind: 'note',
          startMs: Math.max(curNote.startMs, prevStart + EPS),
          endMs: 0,
          ph0: phs.length,
          ph1: phs.length,
          tone: curNote.tone,
          noteIndex: curNote.index,
        });
        noteK++;
      }
      const pre = noteK === 0;
      push(word.phonemes[k], groups.length - 1, pre ? word.notes[0].index : curNote.index, w, pre);
    }
    prevEnd = Math.max(prevEnd, word.endMs);
  }
  const endMs = Math.max(prevEnd, groups[groups.length - 1].startMs);
  for (let g = 0; g < groups.length; g++) groups[g].endMs = g + 1 < groups.length ? groups[g + 1].startMs : endMs;
  return { phs, groups, words, endMs };
}

/**
 * DiffSinger duration-model inputs for a built phrase.
 * @returns {{ wordDiv: number[], wordDur: number[], phMidi: number[] }}
 */
export function durationInputs(phrase, frameMs) {
  const f = (ms) => Math.floor(ms / frameMs + 1e-9);
  const wordDiv = phrase.groups.map((g) => g.ph1 - g.ph0);
  const wordDur = phrase.groups.map((g) => Math.max(1, f(g.endMs) - f(g.startMs)));
  const phMidi = phrase.phs.map((p) => Math.round(phrase.groups[p.group].tone));
  return { wordDiv, wordDur, phMidi };
}

/**
 * Rule-based predicted durations (frames) when there is no duration model: consonants get typical lengths
 * (scaled by note velocity), vowels share the rest of their group.
 */
export function ruleDurations(phrase, frameMs, notesByIndex = new Map()) {
  const pred = new Array(phrase.phs.length).fill(0);
  for (const g of phrase.groups) {
    const len = Math.max(0, g.endMs - g.startMs);
    const idx = [];
    for (let k = g.ph0; k < g.ph1; k++) idx.push(k);
    if (!idx.length) continue;
    const cons = idx.filter((k) => !phrase.phs[k].vowel);
    const vows = idx.filter((k) => phrase.phs[k].vowel);
    let consMs = 0;
    for (const k of cons) {
      const p = phrase.phs[k];
      const vel = Number(notesByIndex.get(p.noteIndex)?.vel);
      const velScale = Number.isFinite(vel) ? Math.pow(2, 1 - vel / 100) : 1;
      pred[k] = consonantMs(p.type) * Math.max(0.25, Math.min(4, velScale));
      consMs += pred[k];
    }
    if (!vows.length) {
      for (const k of idx) pred[k] = len / idx.length;
    } else {
      if (g.kind === 'note' && consMs > 0.6 * len) {
        const s = (0.6 * len) / consMs;
        for (const k of cons) pred[k] *= s;
        consMs *= s;
      }
      const rest = Math.max(frameMs, len - consMs);
      for (const k of vows) pred[k] = rest / vows.length;
    }
    for (const k of idx) pred[k] /= frameMs;
  }
  return pred;
}

/**
 * Fit predicted durations (frames) to the note timing. Returns boundaries b[0..M]: b[k] = start of phoneme k
 * in ms, b[M] = phrase end (last note end). Mutates group start/end when SP groups need room for their
 * consonants (they may take up to half of the previous group).
 */
export function alignDurations(phrase, pred, frameMs) {
  const { phs, groups } = phrase;
  const M = phs.length;
  const b = new Float64Array(M + 1);
  const minSpFor = (len) => Math.min(frameMs, len / 2);
  const consMsOf = (g) => {
    let c = 0;
    for (let k = g.ph0 + 1; k < g.ph1; k++) c += Math.max(0, pred[k] || 0) * frameMs;
    return c;
  };
  // 1. SP groups after the head: make room for their consonants (keep their predicted length)
  for (let gi = 1; gi < groups.length; gi++) {
    const g = groups[gi];
    if (g.kind !== 'sp' || g.ph1 - g.ph0 < 2) continue;
    const len = g.endMs - g.startMs;
    const need = consMsOf(g) + minSpFor(len);
    if (need <= len) continue;
    const prev = groups[gi - 1];
    const steal = Math.min(need - len, Math.max(0, (g.startMs - prev.startMs) / 2));
    if (steal > 0) {
      g.startMs -= steal;
      prev.endMs = g.startMs;
    }
  }
  // 2. place phonemes group by group
  for (const g of groups) {
    const n = g.ph1 - g.ph0;
    if (n <= 0) continue;
    const start = g.startMs;
    const end = Math.max(start, g.endMs);
    const len = end - start;
    if (g.kind === 'sp') {
      const minSp = minSpFor(len);
      let cons = consMsOf(g);
      const scale = cons > len - minSp && cons > 0 ? Math.max(0, len - minSp) / cons : 1;
      b[g.ph0] = start;
      let t = end - cons * scale;
      for (let k = g.ph0 + 1; k < g.ph1; k++) {
        b[k] = t;
        t += Math.max(0, pred[k] || 0) * frameMs * scale;
      }
    } else {
      let sum = 0;
      for (let k = g.ph0; k < g.ph1; k++) sum += Math.max(0, pred[k] || 0);
      let t = start;
      for (let k = g.ph0; k < g.ph1; k++) {
        b[k] = t;
        t += sum > EPS ? (Math.max(0, pred[k] || 0) / sum) * len : len / n;
      }
    }
  }
  b[M] = groups.length ? Math.max(groups[groups.length - 1].endMs, b[M - 1] || 0) : 0;
  enforceMinLengths(phrase, b, frameMs);
  return b;
}

/** Make every phoneme at least min(frameMs, groupLen / n) long by taking time from the longest ones of its group. */
function enforceMinLengths(phrase, b, frameMs) {
  for (const g of phrase.groups) {
    const n = g.ph1 - g.ph0;
    if (n < 2) continue;
    const s = b[g.ph0];
    const e = g.ph1 < phrase.phs.length ? b[g.ph1] : b[phrase.phs.length];
    const total = e - s;
    if (!(total > 0)) continue;
    const minLen = Math.min(frameMs, total / n);
    const lens = [];
    for (let k = g.ph0; k < g.ph1; k++) lens.push(Math.max(0, (k + 1 <= g.ph1 - 1 ? b[k + 1] : e) - b[k]));
    let deficit = 0;
    for (let i = 0; i < n; i++) if (lens[i] < minLen) {
      deficit += minLen - lens[i];
      lens[i] = minLen;
    }
    for (let guard = 0; deficit > 1e-9 && guard < n * 2; guard++) {
      let best = -1;
      for (let i = 0; i < n; i++) if (lens[i] > minLen + 1e-9 && (best < 0 || lens[i] > lens[best])) best = i;
      if (best < 0) break;
      const take = Math.min(deficit, lens[best] - minLen);
      lens[best] -= take;
      deficit -= take;
    }
    let t = s;
    for (let i = 0; i < n; i++) {
      b[g.ph0 + i] = t;
      t += lens[i];
    }
  }
}

/**
 * Apply per-note user edits: phonemeDurations (scale, SynthV) and phonemeOffsets (ms added to a phoneme's
 * start, OpenUtau phoneme drag). Indices count the note's phonemes in timeline order.
 */
export function applyUserEdits(phrase, b, notesByIndex, frameMs) {
  const { phs } = phrase;
  const M = phs.length;
  const minLen = Math.min(frameMs, 5);
  const byNote = new Map();
  for (let k = 0; k < M; k++) {
    const ni = phs[k].noteIndex;
    if (ni < 0) continue;
    if (!byNote.has(ni)) byNote.set(ni, []);
    byNote.get(ni).push(k);
  }
  const clampStart = (k, v) => {
    const lo = k > 0 ? b[k - 1] + minLen : 0;
    const hi = b[k + 1] - minLen;
    return hi < lo ? b[k] : Math.max(lo, Math.min(hi, v));
  };
  for (const [ni, ks] of byNote) {
    const note = notesByIndex.get(ni);
    if (!note) continue;
    const durs = Array.isArray(note.phonemeDurations) ? note.phonemeDurations : null;
    const offs = Array.isArray(note.phonemeOffsets) ? note.phonemeOffsets : null;
    if (!durs && !offs) continue;
    if (durs && durs.some((s) => Number.isFinite(Number(s)) && Number(s) > 0 && Number(s) !== 1)) {
      const scale = (j) => {
        const s = Number(durs[j]);
        return Number.isFinite(s) && s > 0 ? Math.max(0.1, Math.min(10, s)) : 1;
      };
      let anchor = ks.findIndex((k) => !phs[k].pre);
      if (anchor < 0) anchor = ks.length;
      // leading phonemes: lengths scaled, moving starts earlier/later from the anchor backwards
      if (anchor > 0) {
        const lens = ks.slice(0, anchor).map((k, j) => (b[k + 1] - b[k]) * scale(j));
        let end = anchor < ks.length ? b[ks[anchor]] : b[ks[anchor - 1] + 1];
        const floor = ks[0] > 0 ? b[ks[0] - 1] + minLen : 0;
        const totalWanted = lens.reduce((a, x) => a + x, 0);
        const avail = end - floor;
        const s = totalWanted > avail && totalWanted > 0 ? avail / totalWanted : 1;
        for (let j = anchor - 1; j >= 0; j--) {
          const st = end - lens[j] * s;
          b[ks[j]] = st;
          end = st;
        }
      }
      // phonemes after the anchor (codas): lengths scaled with the note's end fixed; the anchor takes the
      // rest. Scaling the anchor itself moves the codas' start.
      const posts = ks.slice(anchor + 1);
      if (anchor < ks.length && posts.length) {
        const end = b[posts[posts.length - 1] + 1];
        const anchorStart = b[ks[anchor]];
        const lens = posts.map((k, j) => (b[k + 1] - b[k]) * scale(anchor + 1 + j));
        const raw = lens.reduce((a, x) => a + x, 0);
        let total = raw;
        if (scale(anchor) !== 1) total = end - anchorStart - (b[ks[anchor] + 1] - anchorStart) * scale(anchor);
        total = Math.max(posts.length * minLen, Math.min(end - anchorStart - minLen, total));
        const s = raw > 0 ? total / raw : 1;
        let t = end;
        for (let j = lens.length - 1; j >= 0; j--) {
          t -= raw > 0 ? lens[j] * s : total / lens.length;
          b[posts[j]] = t;
        }
      }
    }
    if (offs) {
      ks.forEach((k, j) => {
        const off = Number(offs[j]);
        if (Number.isFinite(off) && off !== 0) b[k] = clampStart(k, b[k] + off);
      });
    }
  }
  // keep the timeline monotonic
  for (let k = 1; k <= M; k++) if (b[k] < b[k - 1]) b[k] = b[k - 1];
  return b;
}

/** Segments from boundaries (plus SP up to durationMs). */
export function toSegments(phrase, b, opts = {}) {
  const { phs } = phrase;
  const M = phs.length;
  const table = opts.table instanceof Map ? opts.table : null;
  const durationMs = Number.isFinite(opts.durationMs) ? opts.durationMs : b[M];
  const segs = [];
  for (let k = 0; k < M; k++) {
    const p = phs[k];
    const startMs = b[k];
    const endMs = k + 1 < M ? b[k + 1] : b[M];
    if (!(endMs - startMs > 1e-6)) continue;
    const isSp = p.special === 'SP' || p.sym === 'SP';
    const isAp = p.special === 'AP' || p.sym === 'AP';
    const g = phrase.groups[p.group];
    const isOnset = g.kind === 'note' && k === g.ph0 && p.noteIndex === g.noteIndex;
    segs.push({
      sym: p.sym,
      kind: isSp ? 'silence' : isAp ? 'breath' : p.vowel ? 'vowel' : 'consonant',
      startMs,
      endMs,
      noteIndex: isSp ? -1 : p.noteIndex,
      data: {
        lang: p.lang || '',
        phonemeId: table ? (table.get(p.sym) ?? null) : null,
        wordIndex: p.wordIndex,
        isOnset,
        position: isOnset ? 'onset' : p.pre ? 'pre' : 'post',
        type: p.type || '',
        source: p.source || '',
      },
    });
  }
  const last = b[M];
  if (durationMs > last + 1e-6) {
    segs.push({
      sym: opts.spSym || 'SP', kind: 'silence', startMs: last, endMs: durationMs, noteIndex: -1,
      data: { lang: '', phonemeId: table ? (table.get(opts.spSym || 'SP') ?? null) : null, wordIndex: -1, isOnset: false, position: 'post', type: 'vowel', source: 'pad' },
    });
  }
  return segs;
}

/* ================================================================== bank runtime */

/** Load an optional helper module (kana / hanzi tables from the phonemizers); null when unavailable. */
const helperCache = new Map();
function loadHelper(rel) {
  let p = helperCache.get(rel);
  if (!p) {
    p = import(new URL(rel, import.meta.url).href).catch(() => null);
    helperCache.set(rel, p);
  }
  return p;
}

const warned = new Set();
function warnOnce(key, ...args) {
  if (warned.has(key)) return;
  warned.add(key);
  try {
    console.warn(...args);
  } catch {
    /* no console */
  }
}

function bankKey(bank) {
  return `${bank.id}|${bank.hash ?? bank.version ?? ''}|${bank.ds?.baseUrl ?? ''}`;
}

function errText(err) {
  return String(err?.message || err || 'unknown error');
}

/** Small LRU map. */
class Lru {
  constructor(max) {
    this.max = max;
    this.map = new Map();
  }

  get(k) {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }

  set(k, v) {
    this.map.delete(k);
    this.map.set(k, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }

  clear() {
    this.map.clear();
  }
}

/** Banks whose duration-model sessions stay loaded on the main thread (least recently used beyond are released). */
export const MAX_DUR_BANKS = 3;
/** A bank's duration-model sessions are released after this long without a duration run. */
export const FRONTEND_IDLE_MS = 10 * 60 * 1000;

/**
 * Create a DiffSinger frontend. Options (for tests / embedding):
 *   runDuration(ctx) -> number[] | Promise<number[]>   replaces the ONNX duration model; ctx = { rt, phrase,
 *       tokens, wordDiv, wordDur, phMidi, langIds, frameMs, voice }; return predicted frames per phoneme.
 *   useDurationModel: false    always use rule-based timings
 *   maxDurBanks, idleMs        residency of the duration-model sessions (MAX_DUR_BANKS, FRONTEND_IDLE_MS)
 *   deps                       { loadOrt, getSession, releaseSessions, runSession, inputInfo, makeTensor } overrides
 *                              of ort.js (tests)
 *   now() -> ms                clock for the duration-model load retries (tests; default Date.now)
 *   loadDictionary(url, { lang, file }) -> DsDictionary | Promise   replaces dictload.loadDictionary (dictionaries
 *                              are parsed in a worker in the browser, on this thread elsewhere)
 */
export function createFrontend(options = {}) {
  const runtimes = new Map();
  const durCache = new Lru(DUR_CACHE_MAX);
  const dictCache = new Map();
  const status = new Map();
  const localDeps = { loadOrt, getSession, releaseSessions, runSession, inputInfo, makeTensor };
  // on a page the duration models load and run in a helper worker (ort-remote.js): creating one is seconds of WASM
  // work that would freeze the UI; ort.js on this thread in Node, with options.deps or options.remoteOrt false
  let ortDeps = options.deps ? { ...localDeps, ...options.deps }
    : options.remoteOrt !== false && remoteOrtUsable() ? createRemoteOrtDeps() : { ...localDeps };
  /** The helper worker never started: from now on the duration models run on this thread. */
  const useLocalOrt = (why) => {
    if (!ortDeps.remote) return false;
    warnOnce('ort-local', `[cantora] DiffSinger: the AI helper worker could not start (${why}); duration models run on the page.`);
    ortDeps = { ...localDeps };
    return true;
  };
  const helperGone = (err) => err?.code === 'ORT_WORKER_GONE' || err?.code === 'ORT_SESSION_GONE';
  const maxDurBanks = Number.isInteger(options.maxDurBanks) && options.maxDurBanks > 0 ? options.maxDurBanks : MAX_DUR_BANKS;
  const idleMs = Number(options.idleMs) > 0 ? Number(options.idleMs) : FRONTEND_IDLE_MS;
  /** runtimes with loaded duration sessions, least recently used first */
  const durLru = new Map();
  let idleTimer = null;
  /** bumped by invalidate(): runtimes of an older generation are never made resident again */
  let generation = 0;
  const clock = () => Date.now();
  const retryClock = typeof options.now === 'function' ? options.now : clock;

  function statusOf(bank) {
    let s = status.get(bank.id);
    if (!s) {
      s = { bankId: bank.id, name: bank.name, loaded: false, durModel: bank.ds?.dur ? 'idle' : 'none', error: null, lastError: null, plans: 0, durRuns: 0, durCacheHits: 0, lastPlanMs: 0, lastDurMs: 0, ruleTimings: 0 };
      status.set(bank.id, s);
    }
    return s;
  }

  async function loadDict(rt, rel, lang) {
    const url = dsUrl(rt.ds, rel);
    let p = dictCache.get(url);
    if (!p) {
      // parsed in the dictionary worker (dictload.js; on this thread without workers or with options.loadDictionary)
      p = typeof options.loadDictionary === 'function'
        ? Promise.resolve(options.loadDictionary(url, { lang, file: rel }))
        : loadDictionary(url, { lang, file: rel });
      p.catch(() => dictCache.delete(url));
      dictCache.set(url, p);
    }
    return p;
  }

  async function createRuntime(bank) {
    const ds = bank?.ds;
    if (!ds || !ds.baseUrl || !ds.acoustic) throw new Error(`"${bank?.name || bank?.id}" is not a complete DiffSinger voicebank (missing dsconfig.yaml data).`);
    const st = statusOf(bank);
    const frameMs = frameMsOf(ds);
    const acTablePath = ds.acoustic.phonemes || 'phonemes.txt';
    let table;
    try {
      table = await loadPhonemeTable(dsUrl(ds, acTablePath, ds.acoustic.dir || ''));
    } catch (err) {
      throw new Error(`"${bank.name}": the phoneme list (${acTablePath}) could not be loaded: ${errText(err)}`);
    }
    let durTable = table;
    let durLangs = null;
    const dur = ds.dur || null;
    if (dur) {
      try {
        if (dur.phonemes) durTable = await loadPhonemeTable(dsUrl(ds, dur.phonemes, dur.dir));
        if (dur.languages) durLangs = await loadLanguages(dsUrl(ds, dur.languages, dur.dir));
      } catch (err) {
        warnOnce(`durtab:${bank.id}`, `[cantora] DiffSinger "${bank.name}": duration model tables failed, using rule-based timing.`, err);
        st.durModel = 'failed';
        st.error = errText(err);
      }
    }
    const langKeys = {};
    for (const [app, key] of Object.entries(ds.langKeys || {})) langKeys[normalizeLang(app)] = key;
    const g2p = new BankG2p({
      table,
      languages: bank.languages || [],
      defaultLanguage: bank.defaultLanguage,
      langKeys,
    });
    st.loaded = true;
    if (dur && !durLangs && cfgBool(dur.config, 'use_lang_id', 'useLangId')) {
      warnOnce(`durlang:${bank.id}`, `[cantora] DiffSinger "${bank.name}": dsdur/dsconfig.yaml sets use_lang_id but has no languages file; language ids are 0.`);
    }
    return {
      gen: generation, key: bankKey(bank), bank, ds, frameMs, table, durTable, durLangs, g2p, langsLoaded: new Map(), durState: null,
      /** the resolved duration state while its sessions are loaded */
      durLoaded: null,
      durUsed: 0,
      /** duration runs in flight (their sessions must not be released) */
      busy: 0,
      idleWaiters: [],
      releaseWanted: false,
    };
  }

  /* ---------------- duration-session residency (LRU + idle release) */

  function durUrls(rt) {
    const d = rt.ds.dur;
    return d ? [d.linguistic, d.onnx].filter(Boolean).map((rel) => dsUrl(rt.ds, rel, d.dir)) : [];
  }

  /** Release a runtime's duration sessions now (false when a run still uses them). Dictionaries stay. */
  function releaseDurNow(rt) {
    if (rt.busy > 0) return false;
    durLru.delete(rt.key);
    rt.releaseWanted = false;
    if (!rt.durLoaded) return true;
    rt.durLoaded = null;
    rt.durState = null;
    const st = statusOf(rt.bank);
    if (st.durModel === 'ready') st.durModel = 'idle';
    // synchronous with clearing durState: a plan started from now on loads fresh sessions
    for (const url of durUrls(rt)) {
      try {
        Promise.resolve(ortDeps.releaseSessions(url)).catch(() => {});
      } catch {
        /* ignore */
      }
    }
    return true;
  }

  function scheduleIdleCheck() {
    if (idleTimer || !durLru.size) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      enforceDurLimits();
      scheduleIdleCheck();
    }, Math.min(idleMs, 60000));
    idleTimer?.unref?.();
  }

  /** Release the least recently used banks beyond maxDurBanks and every bank idle for longer than idleMs. */
  function enforceDurLimits(keep = null) {
    const t = clock();
    const list = [...durLru.values()];
    let over = list.length - maxDurBanks;
    for (const rt of list) {
      if (rt === keep) continue;
      const idle = t - rt.durUsed >= idleMs;
      if (!(over > 0) && !idle) continue;
      if (!releaseDurNow(rt)) rt.releaseWanted = true; // released once its runs finish
      if (over > 0) over--;
    }
  }

  /** Mark a runtime's duration sessions as used now (LRU order). */
  function touchDur(rt) {
    if (!rt.durLoaded || rt.gen !== generation) return;
    rt.durUsed = clock();
    durLru.delete(rt.key);
    durLru.set(rt.key, rt);
    enforceDurLimits(rt);
    scheduleIdleCheck();
  }

  function beginRun(rt) {
    rt.busy++;
  }

  function endRun(rt) {
    rt.busy = Math.max(0, rt.busy - 1);
    if (rt.busy) return;
    const waiters = rt.idleWaiters.splice(0);
    for (const w of waiters) w();
    if (rt.releaseWanted) {
      rt.releaseWanted = false;
      enforceDurLimits();
    }
  }

  /** Resolves once no duration run uses the runtime's sessions. */
  function whenIdle(rt) {
    return rt.busy ? new Promise((resolve) => rt.idleWaiters.push(resolve)) : Promise.resolve();
  }

  /**
   * Free the main-thread duration-model sessions of a bank (all banks without bankId), after their in-flight runs;
   * the dictionaries stay loaded and the next phrase loads the sessions again. Resolves to the number of banks
   * released.
   */
  async function release(bankId = null) {
    const id = bankId && typeof bankId === 'object' ? bankId.id : bankId;
    let n = 0;
    for (const p of [...runtimes.values()]) {
      let rt;
      try {
        rt = await p;
      } catch {
        continue;
      }
      if (id && rt.bank.id !== id) continue;
      // a load in flight: wait for it, so its sessions are released too
      if (rt.durState && !rt.durLoaded) {
        try {
          await rt.durState;
        } catch {
          /* failed load: nothing to release */
        }
      }
      for (let guard = 0; rt.durLoaded && guard < 1000; guard++) {
        await whenIdle(rt);
        if (releaseDurNow(rt)) {
          n++;
          break;
        }
      }
      if (!rt.durLoaded) durLru.delete(rt.key);
    }
    if (!durLru.size && idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    return n;
  }

  function runtime(bank) {
    const key = bankKey(bank);
    let p = runtimes.get(key);
    if (!p) {
      p = createRuntime(bank);
      p.catch((err) => {
        if (runtimes.get(key) === p) runtimes.delete(key);
        const st = statusOf(bank);
        st.error = errText(err);
      });
      runtimes.set(key, p);
    }
    return p;
  }

  /** Load the dictionary chain (and kana / hanzi helpers) for languages. */
  async function ensureLanguages(rt, langs) {
    const dicts = rt.ds.dictionaries || {};
    const jobs = [];
    const want = new Set(langs);
    want.add('*');
    for (const lang of want) {
      if (rt.langsLoaded.has(lang)) {
        jobs.push(rt.langsLoaded.get(lang));
        continue;
      }
      const job = (async () => {
        if (lang === '*') {
          const rel = dicts.default || dicts['*'] || dicts[''];
          if (rel) {
            try {
              rt.g2p.setDictionaries('*', [await loadDict(rt, rel, rt.bank.defaultLanguage || '')]);
            } catch (err) {
              warnOnce(`dict:${rt.bank.id}:*`, `[cantora] DiffSinger "${rt.bank.name}": ${rel} could not be loaded.`, err);
            }
          }
          return;
        }
        const keyName = Object.keys(dicts).find((k) => normalizeLang(k) === lang && k !== 'default');
        if (keyName) {
          try {
            rt.g2p.setDictionaries(lang, [await loadDict(rt, dicts[keyName], lang)]);
          } catch (err) {
            warnOnce(`dict:${rt.bank.id}:${lang}`, `[cantora] DiffSinger "${rt.bank.name}": ${dicts[keyName]} could not be loaded.`, err);
          }
        }
        if (lang === 'ja') {
          const ja = await loadHelper('../phonemizers/ja.js');
          if (ja) rt.g2p.setHelpers({ ja });
        } else if (lang === 'zh') {
          const zh = await loadHelper('../phonemizers/zh-dict.js');
          if (zh) rt.g2p.setHelpers({ zh });
        } else if (lang === 'yue') {
          // Cantonese: hanzi -> toneless Jyutping (the graphemes of dsdict-zh-yue.yaml), never Mandarin pinyin
          const yue = await loadHelper('../phonemizers/yue.js');
          if (yue) rt.g2p.setHelpers({ yue });
        }
      })();
      rt.langsLoaded.set(lang, job);
      jobs.push(job);
    }
    await Promise.all(jobs);
  }

  /**
   * The duration model's own speaker list (dsdur/dsconfig.yaml "speakers", relative to dsdur/) as [{ key, emb }],
   * for banks whose speakers name no duration embedding (as the backend does for its models).
   */
  async function ownDurEmbeds(rt) {
    const d = rt.ds.dur;
    const list = cfgValue(d?.config, 'speakers');
    const raws = Array.isArray(list) ? list : typeof list === 'string' && list ? [list] : [];
    const out = await Promise.all(raws.map(async (raw) => {
      const r = String(raw ?? '').trim();
      if (!r) return null;
      try {
        const emb = await loadEmbed(dsUrl(rt.ds, /\.emb$/i.test(r) ? r : `${r}.emb`, d.dir));
        return emb ? { key: r.slice(r.lastIndexOf('/') + 1).replace(/\.emb$/i, '').toLowerCase(), emb } : null;
      } catch {
        return null;
      }
    }));
    return out.filter(Boolean);
  }

  /** True when a passing duration-model load failure may be retried now (see ensureDur). */
  function durRetryDue(rt) {
    return !!rt.durRetryAt && retryClock() >= rt.durRetryAt;
  }

  /**
   * Load the duration model sessions (once per runtime). A load that failed for a passing reason (the AI engine
   * did not start in time on a busy machine, a network error) is retried by a plan after DUR_RETRY_MS; any other
   * failure keeps rule-based timing for the bank until it is reloaded.
   */
  function ensureDur(rt) {
    if (!rt.ds.dur) return Promise.resolve(null);
    if (rt.durState && !durRetryDue(rt)) return rt.durState;
    rt.durRetryAt = 0;
    const st = statusOf(rt.bank);
    st.durModel = 'loading';
    const load = async () => {
      const d = rt.ds.dur;
      if (!d.linguistic || !d.onnx) throw new Error('the duration model files are not listed in dsdur/dsconfig.yaml');
      const ort = await ortDeps.loadOrt({ numThreads: MAIN_THREADS });
      const [ling, dur] = await Promise.all([
        ortDeps.getSession(dsUrl(rt.ds, d.linguistic, d.dir), { numThreads: MAIN_THREADS }),
        ortDeps.getSession(dsUrl(rt.ds, d.onnx, d.dir), { numThreads: MAIN_THREADS }),
      ]);
      let embeds = [];
      if ((dur.inputNames || []).includes('spk_embed')) {
        const speakers = rt.ds.speakers || [];
        embeds = await Promise.all(speakers.map((s) => (s?.embeds?.dur ? loadEmbed(dsUrl(rt.ds, s.embeds.dur)).catch(() => null) : null)));
        if (!embeds.some(Boolean)) embeds = mapOwnEmbeds(speakers, await ownDurEmbeds(rt));
      }
      return { ort, ling, dur, embeds, lingInfo: ortDeps.inputInfo(ling), durInfo: ortDeps.inputInfo(dur), deps: ortDeps };
    };
    const state = (async () => {
      let S;
      try {
        S = await load();
      } catch (err) {
        // the helper worker could not start at all: load the models on this thread instead
        if (!(helperGone(err) && ortDeps.remote && ortDeps.unusable?.() && useLocalOrt(err?.message || err))) throw err;
        S = await load();
      }
      if (rt.durState === state) {
        if (rt.durFailures) st.error = null;
        rt.durFailures = 0;
        st.durModel = 'ready';
        rt.durLoaded = S;
        touchDur(rt);
      }
      return S;
    })();
    rt.durState = state;
    state.catch((err) => {
      if (rt.durState !== state) return;
      st.durModel = 'failed';
      st.error = errText(err);
      if (retryableDurError(err)) {
        rt.durFailures = (rt.durFailures || 0) + 1;
        rt.durRetryAt = retryClock() + Math.min(DUR_RETRY_MAX_MS, DUR_RETRY_MS * 2 ** (rt.durFailures - 1));
      }
      warnOnce(`dur:${rt.bank.id}`, `[cantora] DiffSinger "${rt.bank.name}": the duration model could not be loaded, using rule-based timing.`, err);
    });
    return state;
  }

  function langIdsFor(rt, phs) {
    const map = rt.durLangs;
    return phs.map((p) => {
      if (!map) return 0;
      const s = String(p.sym);
      const i = s.indexOf('/');
      if (i <= 0) return 0;
      const key = s.slice(0, i);
      return map.get(key) ?? map.get(normalizeLang(key)) ?? 0;
    });
  }

  function tokensFor(rt, phs) {
    const T = rt.durTable;
    const sp = T.get('SP') ?? 0;
    return phs.map((p) => T.get(p.sym) ?? T.get(baseSym(p.sym)) ?? sp);
  }

  async function runDurModel(rt, phrase, inp, voice, notesByIndex) {
    const S = await ensureDur(rt);
    const { ort, ling, dur } = S;
    const D = S.deps || ortDeps; // the engine (helper worker or this thread) that made these sessions
    const N = inp.tokens.length;
    const W = inp.wordDiv.length;
    const typeOf = (info, name, def) => info.get(name)?.type || def;
    const provide = (info, name, file) => {
      switch (name) {
        case 'tokens': return D.makeTensor(ort, typeOf(info, name, 'int64'), inp.tokens, [1, N]);
        case 'word_div': return D.makeTensor(ort, typeOf(info, name, 'int64'), inp.wordDiv, [1, W]);
        case 'word_dur': return D.makeTensor(ort, typeOf(info, name, 'int64'), inp.wordDur, [1, W]);
        case 'languages': return D.makeTensor(ort, typeOf(info, name, 'int64'), inp.langIds, [1, N]);
        case 'ph_midi': return D.makeTensor(ort, typeOf(info, name, 'int64'), inp.phMidi, [1, N]);
        default: throw new Error(`${file} needs the input "${name}", which Cantora does not provide.`);
      }
    };
    const lingFeeds = {};
    for (const name of ling.inputNames) lingFeeds[name] = provide(S.lingInfo, name, fileName(rt.ds.dur.linguistic));
    const lingOut = await D.runSession(ling, lingFeeds);
    const encoderOut = lingOut.encoder_out || lingOut[ling.outputNames[0]];
    let xMasks = lingOut.x_masks || (ling.outputNames[1] ? lingOut[ling.outputNames[1]] : null);
    const durFeeds = {};
    for (const name of dur.inputNames) {
      if (name === 'encoder_out') durFeeds[name] = encoderOut;
      else if (name === 'x_masks' || name === 'x_mask') {
        if (!xMasks) xMasks = D.makeTensor(ort, 'bool', new Array(N).fill(true), [1, N]);
        durFeeds[name] = xMasks;
      } else if (name === 'spk_embed') durFeeds[name] = speakerTensor(rt, S, phrase, voice, notesByIndex, N);
      else durFeeds[name] = provide(S.durInfo, name, fileName(rt.ds.dur.onnx));
    }
    const out = await D.runSession(dur, durFeeds);
    const t = out.ph_dur_pred || out[dur.outputNames[0]];
    const data = t?.data;
    if (!data || data.length < N) throw new Error('the duration model returned no durations');
    const pred = new Array(N);
    for (let i = 0; i < N; i++) {
      const v = Number(data[i]);
      pred[i] = Number.isFinite(v) && v > 0 ? v : 0;
    }
    return pred;
  }

  function speakerTensor(rt, S, phrase, voice, notesByIndex, N) {
    const D = S.deps || ortDeps;
    const embeds = S.embeds || [];
    const meta = S.durInfo.get('spk_embed');
    let H = embeds.find(Boolean)?.length || 0;
    if (!H && Array.isArray(meta?.shape) && Number.isFinite(meta.shape[2])) H = meta.shape[2];
    if (!H) H = Number(cfgValue(rt.ds.dur?.config, 'hidden_size', 'hiddenSize')) || 256;
    const data = new Float32Array(N * H);
    if (!embeds.some(Boolean)) {
      warnOnce(`spk:${rt.bank.id}`, `[cantora] DiffSinger "${rt.bank.name}": the duration model wants a speaker embedding but none was found; using zeros.`);
      return D.makeTensor(S.ort, 'float32', data, [1, N, H]);
    }
    const mixes = new Map();
    for (let k = 0; k < N; k++) {
      const clr = notesByIndex.get(phrase.phs[k].noteIndex)?.clr || '';
      let e = mixes.get(clr);
      if (!e) {
        e = mixEmbeds(speakerMix(rt.bank, voice, clr), embeds) || embeds.find(Boolean);
        mixes.set(clr, e);
      }
      if (e) data.set(e.subarray(0, H), k * H);
    }
    return D.makeTensor(S.ort, 'float32', data, [1, N, H]);
  }

  /**
   * Plan one phrase. input = { notes, bank, voice, language, phonemize, durationMs, frameMs, f0 }.
   * @returns {Promise<object[]>} segments
   */
  async function plan(input) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const bank = input?.bank;
    if (!bank) throw new Error('No voicebank was given to the DiffSinger engine.');
    const rt = await runtime(bank);
    const st = statusOf(bank);
    const voice = input.voice || {};
    const notes = Array.isArray(input.notes) ? input.notes : [];
    const notesByIndex = new Map(notes.map((n) => [n.index, n]));
    let language = normalizeLang(input.language) || bank.defaultLanguage || '';
    const ph = typeof voice.phonemizer === 'string' ? /^diffs-([a-z-]+)$/.exec(voice.phonemizer) : null;
    if (ph && (bank.languages || []).includes(normalizeLang(ph[1]))) language = normalizeLang(ph[1]);

    // languages used in this phrase (note overrides, 'xx:' lyric prefixes)
    const langs = new Set([rt.g2p.bankLanguage(language)]);
    for (const n of notes) {
      if (n.lang) langs.add(rt.g2p.bankLanguage(n.lang));
      const m = /^([A-Za-z]{2,3}(?:-[A-Za-z]{2,3})?):/.exec(String(n.lyric ?? '').trim());
      if (m) langs.add(rt.g2p.bankLanguage(m[1]));
    }
    // all native languages: a lyric missing from one dictionary may be a word of another native language
    for (const l of bank.languages || []) langs.add(normalizeLang(l));
    // the duration model loads (helper worker) while the dictionaries are parsed (dictionary workers)
    if (options.useDurationModel !== false && typeof options.runDuration !== 'function' && rt.ds.dur
      && (st.durModel !== 'failed' || durRetryDue(rt))) {
      ensureDur(rt).catch(() => {}); // a failure is reported (and timing falls back) when the durations are needed
    }
    await ensureLanguages(rt, [...langs].filter(Boolean));

    const phonemize = typeof input.phonemize === 'function' ? input.phonemize : null;
    const convert = (n, i) => rt.g2p.convert(n, {
      language,
      phonemize,
      prev: i > 0 ? notes[i - 1]?.lyric ?? null : null,
      next: i + 1 < notes.length ? notes[i + 1]?.lyric ?? null : null,
    });
    const special = (name) => ({ sym: rt.g2p.resolve(name, '') || name, lang: '', type: 'vowel', vowel: true, glide: false, special: name });
    const phrase = buildPhrase(notes, convert, { special });
    for (const p of phrase.phs) p.source = phrase.words[p.wordIndex]?.source || (p.special ? 'pad' : '');

    const frameMs = rt.frameMs;
    let pred = null;
    const useModel = options.useDurationModel !== false && (typeof options.runDuration === 'function' || (rt.ds.dur && (statusOf(bank).durModel !== 'failed' || durRetryDue(rt))));
    if (useModel && phrase.phs.length) {
      const d = durationInputs(phrase, frameMs);
      const inp = { ...d, tokens: tokensFor(rt, phrase.phs), langIds: langIdsFor(rt, phrase.phs) };
      const mixKey = JSON.stringify([speakerMix(bank, voice, ''), [...new Set(notes.map((n) => n.clr || ''))]]);
      const key = `${bankKey(bank)}\u0001${inp.tokens.join(',')}\u0001${inp.wordDiv.join(',')}\u0001${inp.wordDur.join(',')}\u0001${inp.phMidi.join(',')}\u0001${inp.langIds.join(',')}\u0001${mixKey}\u0001${notes.map((n) => n.clr || '').join(',')}`;
      const hit = durCache.get(key);
      if (hit) {
        pred = hit.slice();
        st.durCacheHits++;
      } else {
        const td = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // the sessions this run uses must not be released before it finishes (residency LRU)
        beginRun(rt);
        try {
          if (typeof options.runDuration === 'function') pred = await options.runDuration({ rt, phrase, ...inp, frameMs, voice });
          else {
            pred = await runDurModel(rt, phrase, inp, voice, notesByIndex);
            touchDur(rt);
          }
          if (!Array.isArray(pred) && !(pred && typeof pred.length === 'number')) throw new Error('no durations');
          pred = Array.from(pred, (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0));
          if (pred.length !== phrase.phs.length) throw new Error(`the duration model returned ${pred.length} durations for ${phrase.phs.length} phonemes`);
          durCache.set(key, pred.slice());
          st.durRuns++;
          st.lastDurMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - td;
        } catch (err) {
          pred = null;
          st.lastError = errText(err);
          if (helperGone(err) && rt.durLoaded) {
            // the helper worker stopped (crash, out of memory) or released the models: load them again next time
            rt.durLoaded = null;
            rt.durState = null;
            durLru.delete(rt.key);
            if (st.durModel === 'ready') st.durModel = 'idle';
            if (ortDeps.remote && ortDeps.unusable?.()) useLocalOrt(errText(err));
          }
          warnOnce(`durrun:${bank.id}:${st.lastError}`, `[cantora] DiffSinger "${bank.name}": duration prediction failed (${st.lastError}); using rule-based timing.`);
        } finally {
          endRun(rt);
        }
      }
    }
    if (!pred) {
      pred = ruleDurations(phrase, frameMs, notesByIndex);
      st.ruleTimings++;
    }
    const b = alignDurations(phrase, pred, frameMs);
    applyUserEdits(phrase, b, notesByIndex, frameMs);
    const durationMs = Number.isFinite(input.durationMs) && input.durationMs > 0 ? input.durationMs : b[phrase.phs.length] + 300;
    const segments = toSegments(phrase, b, { table: rt.table, durationMs, spSym: 'SP' });
    st.plans++;
    st.lastPlanMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return segments;
  }

  async function prepare(bank, opts = {}) {
    if (!bank || bank.kind !== 'diffsinger' || !bank.ds) return null;
    const rt = await runtime(bank);
    await ensureLanguages(rt, [...new Set([bank.defaultLanguage, ...(opts.languages || [])].map(normalizeLang).filter(Boolean))]);
    if (opts.durModel !== false && rt.ds.dur && options.useDurationModel !== false && typeof options.runDuration !== 'function') {
      try {
        await ensureDur(rt);
        touchDur(rt);
      } catch {
        /* reported in status */
      }
    }
    return statusOf(bank);
  }

  function invalidate() {
    generation++;
    runtimes.clear();
    durLru.clear();
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    durCache.clear();
    dictCache.clear();
    clearTableCache();
    for (const s of status.values()) {
      if (s.durModel === 'failed' || s.durModel === 'ready' || s.durModel === 'loading') s.durModel = 'idle';
      s.error = null;
      s.loaded = false;
    }
    if (typeof options.runDuration !== 'function') Promise.resolve(ortDeps.releaseSessions()).catch(() => {});
  }

  return {
    kind: 'diffsinger',
    version: VERSION,
    phonemizers: PHONEMIZERS,
    /** Which curves / expressions have an effect, plus suggestedExpressions (see supports above). */
    supports,
    suggestedExpressions: SUGGESTED_EXPRESSIONS,
    /** App settings the backend reads (req.settings): render steps per model, render depth, level calibration. */
    settingsKeys: SETTINGS_KEYS,
    /** DiffSinger-only preferences (Preferences rows, toolbar toggles; see PREFERENCES). */
    preferences: PREFERENCES,
    preferenceKeys: PREFERENCE_KEYS,
    /** Rest length (ms) that splits DiffSinger phrases for the app settings (phrase merge time), or null. */
    phraseRestMs,
    /** Phoneme label for display (Hide language prefix). */
    labelFor,
    /** Voice overrides for a Live Pitch preview render ('normal' | 'fast'), or null. */
    livePitchVoice,
    plan,
    prepare,
    invalidate,
    release,
    /** Banks whose duration sessions are loaded here, least recently used first (diagnostics / tests). */
    residentBanks: () => [...durLru.values()].map((rt) => rt.bank.id),
    /** Per-bank frontend status (loaded, duration model state, timings, last error). */
    status(bankId) {
      if (bankId) return status.get(bankId) ? { ...status.get(bankId) } : null;
      return [...status.values()].map((s) => ({ ...s }));
    },
    /** Phonemes the frontend would use for a lyric (debugging / UI): Promise<{ kind, phonemes, source }>. */
    async phonemesFor(bank, lyric, language, phonemize) {
      const rt = await runtime(bank);
      const lang = rt.g2p.bankLanguage(language || bank.defaultLanguage);
      await ensureLanguages(rt, [lang]);
      return rt.g2p.convert({ lyric }, { language: lang, phonemize });
    },
  };
}

/** The frontend registered for kind 'diffsinger' (src/synth/engines.js). */
export const frontend = createFrontend();
