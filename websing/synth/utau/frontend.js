// (1.1.10) websing: copied from Cantora src/synth/utau/frontend.js
// UTAU engine frontend (main thread): alias selection + UTAU/OpenUtau timing -> Segment[] for the backend.
//
//   frontend.prepare(bank)  loads (and caches) the bank's OtoSet via ./bankfs.js loadOto
//   frontend.plan(input)    synchronous; uses the cached OtoSet
//
// Timing follows OpenUtau UPhoneme.ValidateOverlap / ValidateEnvelope (docs/research/utau-voicebanks.md §2):
// a phoneme's sample starts at position - preutter', cross-fades with the previous sample over overlap',
// and plays until the next phoneme's (position - preutter' + overlap'). preutter/overlap are scaled by the
// velocity factor 2^(1 - vel/100) and auto-fitted when the previous phoneme is too short.
//
// Per-phoneme user data (core model, indexed by the phoneme's position within its note = seg.phonemeIndex):
//   note.phonemeOverrides [{ index, alias?, preutterDelta?, overlapDelta?, attackDelta?, releaseDelta? }]
//     alias replaces the phonemizer's alias (OpenUtau phoneme override); the deltas (ms) are added after the
//     auto-fit (preutter, overlap) and to the envelope's attack (p1) / release (p3) widths.
//   note.phonemeExps [{ index, abbr, value }]  per-phoneme vel / vol / atk / dec / mod / clr, and values of flag
//     expressions (input.expressions descriptors with a UTAU flag) that go out as seg.data.flags.
//   OpenUtau alias expressions, per phoneme (phonemeExps) or per note (note.exp[abbr]): shft (tone shift, -36..36
//     semitones added to the tone of subbank / prefix.map lookups), alt (alternate number: 'a か' -> 'a か2' when
//     recorded), dir (direct: 1 = the sample plays unprocessed, at its own pitch and speed) and mod+ (approximated
//     as mod). The voice's Key Shift (transposeSemitones / transposeCents) shifts subbank lookups like the f0.
//   note.phonemeStrengths [0.2..1.8]  Synthesizer V phoneme strength -> seg.data.strength (consonant gain).
// Per note: note.phonemizer (OpenUtau per-note phonemizer). Voice: consonantDuration (SV Consonant Adjustment,
// 50..200 %) stretches consonants like velocity; consonantStrength is applied by the backend.
// Muted notes (note.mute) are sung as rests. frontend.supports declares all of this (parameter panel, piano roll).

import {
  PHONEMIZERS,
  buildGroups,
  cachedResolver,
  phonemizeGroups,
  resolvePhonemizer,
  velStretch,
  noteExp,
  setLanguageHelpers,
  languageHelper,
} from './phonemizers.js';
import { FLAG_INFO } from './resampler.js';

/** bank id -> { key, oto } */
const otoCache = new Map();
/** Freshness key mirroring bankfs' oto cache key (version, revisions, encoding, oto file list). */
function otoKey(bank) {
  const u = bank?.utau || {};
  return [
    bank?.version || '', u.rev ?? '', u.storeId || '', u.reloadRev || '', u.encoding || '', u.encodingExplicit ? 1 : 0, u.overridesRev || 0,
    u.useFilenameAsAlias ? 1 : 0, u.subbanksEdited ? JSON.stringify(u.subbanks || []) : '', (u.otoFiles || []).join('\u0001'),
    Array.isArray(u.missingWavs) ? u.missingWavs.length : 0,
    // voicebanks merged into this one (same signature as bankfs mergeSignature)
    Array.isArray(u.merged) ? u.merged.map((r) => `${r.id}:${r.version || ''}:${r.utau?.rev ?? ''}:${(r.utau?.otoFiles || []).length}`).join(',') : '',
  ].join('|');
}
const pending = new Map();
/** bank id -> last load error message */
const loadErrors = new Map();
/** bank id -> invalidate() count (loads started before an invalidation do not cache their result) */
const invalidations = new Map();

let bankfsPromise = null;
/** The loaded bankfs module (so invalidate() can drop its caches synchronously). */
let bankfsModule = null;
function loadBankFs() {
  if (!bankfsPromise) {
    bankfsPromise = import('./bankfs.js').then((m) => {
      bankfsModule = m;
      return m;
    }, (err) => {
      bankfsPromise = null; // retry next time (the module may be installed later)
      console.warn('[cantora] utau: bankfs.js unavailable', err);
      return null;
    });
  }
  return bankfsPromise;
}

/** zh-cvvc needs hanzi -> pinyin (src/synth/phonemizers/zh.js, loaded on first use). */
let pinyinPromise = null;
function loadPinyin() {
  if (languageHelper('toPinyin')) return Promise.resolve(true);
  if (!pinyinPromise) {
    pinyinPromise = import('../phonemizers/zh.js').then((m) => {
      if (typeof m.toPinyin === 'function') setLanguageHelpers({ toPinyin: m.toPinyin });
      return true;
    }, (err) => {
      pinyinPromise = null;
      console.warn('[cantora] utau: the Chinese pinyin table could not be loaded', err);
      return false;
    });
  }
  return pinyinPromise;
}
/** yue-cvvc needs hanzi -> Jyutping (src/synth/phonemizers/yue.js, loaded on first use). */
let jyutpingPromise = null;
function loadJyutping() {
  if (languageHelper('toJyutping')) return Promise.resolve(true);
  if (!jyutpingPromise) {
    jyutpingPromise = import('../phonemizers/yue.js').then((m) => {
      if (typeof m.toJyutping === 'function') setLanguageHelpers({ toJyutping: m.toJyutping });
      return true;
    }, (err) => {
      jyutpingPromise = null;
      console.warn('[cantora] utau: the Cantonese Jyutping table could not be loaded', err);
      return false;
    });
  }
  return jyutpingPromise;
}
const PINYIN_IDS = new Set(['zh-cvvc', 'zh-cvv']);
const JYUTPING_IDS = new Set(['yue-cvvc']);

/** Phonemizer ids planning this input uses (the track's and per-note ones). */
function usedPhonemizers(input, otoSet) {
  const voice = input?.voice || {};
  const lang = input?.language && input.language !== 'auto' ? input.language : input?.bank?.defaultLanguage || null;
  const out = new Set([resolvePhonemizer(voice, input?.bank, otoSet, lang)]);
  for (const n of input?.notes || []) {
    const p = notePhonemizerId(n);
    if (p) out.add(resolvePhonemizer({ ...voice, phonemizer: p }, input?.bank, otoSet, lang));
  }
  return out;
}
/** The lazily loaded G2P helpers a plan of this input still needs (pinyin, Jyutping), as promises. */
function pendingHelpers(input, otoSet) {
  const used = usedPhonemizers(input, otoSet);
  const out = [];
  if (!languageHelper('toPinyin') && [...used].some((id) => PINYIN_IDS.has(id))) out.push(loadPinyin());
  if (!languageHelper('toJyutping') && [...used].some((id) => JYUTPING_IDS.has(id))) out.push(loadJyutping());
  return out;
}

/** OtoSet -> resolver (shared with resolvePhonemizer; rebuilt automatically when loadOto returns a new OtoSet) */
const resolverFor = (oto) => cachedResolver(oto);

/** Install an OtoSet for a bank directly (tests, Singers dialog previews). bank: bank object or id. */
export function setOtoSet(bank, otoSet) {
  const id = typeof bank === 'string' ? bank : bank?.id;
  if (!id) return;
  if (otoSet) otoCache.set(id, { key: typeof bank === 'string' ? null : otoKey(bank), oto: otoSet });
  else otoCache.delete(id);
}
export const getOtoSet = (bankId) => otoCache.get(bankId)?.oto || null;

/** Cached OtoSet when it is still fresh for this bank object (key null = always fresh). */
function freshOto(bank) {
  const hit = bank?.id ? otoCache.get(bank.id) : null;
  if (!hit) return null;
  return hit.key == null || hit.key === otoKey(bank) ? hit.oto : null;
}

// ---------------------------------------------------------------------------------------------------------
// Timing

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Durations, effective preutter/overlap, tails and envelopes for placed phonemes (mutates and returns them).
 * @param {object[]} phs placed phonemes sorted by positionMs (phonemizeGroups output)
 * @param {object[]} groups note groups (buildGroups output)
 */
export function computeTiming(phs, groups) {
  const n = phs.length;
  // 1. durations
  for (let i = 0; i < n; i++) {
    const ph = phs[i];
    const nx = phs[i + 1];
    const g = groups[ph.groupIndex];
    // a tail's own end (from the phonemizer) survives repeated timing passes
    if (ph.role === 'tail' && ph.tailEnd == null && typeof ph.endMs === 'number') ph.tailEnd = ph.endMs;
    let end;
    if (ph.role === 'tail' && typeof ph.tailEnd === 'number') end = ph.tailEnd;
    else if (nx && (nx.groupIndex === ph.groupIndex || groups[nx.groupIndex]?.prev === g)) end = nx.positionMs;
    else {
      end = g ? g.endMs : ph.positionMs + 100;
      // never sound under a later phoneme (a dragged phoneme of the next note, an onset placed before this note end)
      if (nx) end = Math.min(end, Math.max(ph.positionMs + 1, nx.positionMs));
    }
    if (nx && end > nx.positionMs && nx.groupIndex !== ph.groupIndex && ph.role === 'tail') end = Math.max(ph.positionMs + 1, Math.min(end, nx.positionMs));
    ph.durationMs = Math.max(1, end - ph.positionMs);
    // velocity stretch x the phoneme-duration stretch of a note-initial anchored alias (applyPhonemeDurations)
    // x the voice's Consonant Duration (Synthesizer V Consonant Adjustment, 50..200 %)
    ph.stretch = velStretch(ph.vel) * (ph.durStretch > 0 ? ph.durStretch : 1) * (ph.consonantScale > 0 ? ph.consonantScale : 1);
    ph.tailIntrude = 0;
    ph.tailOverlap = 0;
    ph.overlapped = false;
  }
  // 2. effective preutter / overlap (OpenUtau ValidateOverlap)
  for (let i = 0; i < n; i++) {
    const ph = phs[i];
    const prev = i > 0 ? phs[i - 1] : null;
    const e = ph.entry;
    let autoPre = (e ? num(e.preutter, 0) : 0) * ph.stretch;
    let autoOvl = (e ? num(e.overlap, 0) : 0) * ph.stretch;
    let adjacent = false;
    if (prev) {
      const gap = ph.positionMs - (prev.positionMs + prev.durationMs);
      const prevDur = prev.durationMs;
      let maxPre = autoPre;
      if (gap <= 0.5) {
        adjacent = true;
        if (autoOvl > 0 && autoPre - autoOvl > 0.5 * prevDur) maxPre = ((0.5 * prevDur) / (autoPre - autoOvl)) * autoPre;
        // never start before the previous sample started (+5 ms)
        maxPre = Math.min(maxPre, prevDur, prevDur + (prev.preutter || 0) - 5);
      } else if (gap < autoPre) {
        maxPre = gap;
      }
      if (autoPre > maxPre) {
        const m = Math.max(0, maxPre);
        const ratio = autoPre > 0 ? m / autoPre : 0;
        autoPre = m;
        autoOvl *= ratio;
      }
      if (autoOvl < 0) autoOvl = Math.max(autoOvl, Math.min(0, 35 - prevDur + autoPre));
    }
    // user handles (phoneme override deltas) apply after the auto-fit, as in OpenUtau
    ph.preutter = Math.max(0, autoPre + num(ph.preutterDelta, 0));
    ph.overlap = autoOvl + num(ph.overlapDelta, 0);
    if (prev && adjacent) {
      if (prev.durationMs - ph.preutter < 5) ph.overlap = Math.max(ph.overlap, 5 - (prev.durationMs - ph.preutter));
      ph.overlapped = ph.overlap > 0;
      prev.tailIntrude = Math.max(ph.preutter, ph.preutter - ph.overlap);
      prev.tailOverlap = Math.max(ph.overlap, 0);
    }
  }
  // 3. envelopes (OpenUtau ValidateEnvelope); x in ms relative to the phoneme position
  for (let i = 0; i < n; i++) {
    const ph = phs[i];
    const nx = phs[i + 1];
    const g = groups[ph.groupIndex];
    const note = g?.notes?.[0];
    // per-phoneme expression values (phonemeExps) win over the note's
    const vol = clamp(num(ph.expVol, noteExp(note, 'vol', 100)), 0, 200);
    const atk = clamp(num(ph.expAtk, noteExp(note, 'atk', 100)), 0, 200);
    const dec = clamp(num(ph.expDec, noteExp(note, 'dec', 0)), 0, 100);
    const fadeIn = ph.overlapped ? ph.overlap : 5;
    const fadeOut = nx && nx.overlapped ? ph.tailOverlap : 35;
    const p4x = Math.max(1, ph.durationMs - ph.tailIntrude + ph.tailOverlap);
    const p0x = -ph.preutter;
    const p1x = Math.min(p4x, Math.max(p0x + 5, p0x + fadeIn + num(ph.attackDelta, 0)));
    const p2x = Math.min(p4x, Math.max(0, p1x));
    const p3x = clamp(p4x - fadeOut - num(ph.releaseDelta, 0), p2x, p4x);
    ph.fadeIn = p1x - p0x;
    ph.fadeOut = p4x - p3x;
    ph.vol = vol;
    ph.envelope = [
      { x: p0x, y: 0 },
      { x: p1x, y: (atk * vol) / 100 },
      { x: p2x, y: vol },
      { x: p3x, y: vol * (1 - dec / 100) },
      { x: p4x, y: 0 },
    ];
    ph.startMs = ph.positionMs - ph.preutter;
    ph.endMs = ph.positionMs + p4x;
  }
  return phs;
}

// ---------------------------------------------------------------------------------------------------------
// Phoneme indices, offsets (OpenUtau phoneme drag) and duration scales (Synthesizer V phoneme drag)

const MIN_GAP_MS = 5;
const sortPlaced = (phs) => phs.sort((a, b) => a.positionMs - b.positionMs || a.groupIndex - b.groupIndex);
function keepIncreasing(phs) {
  for (let i = 1; i < phs.length; i++) if (phs[i].positionMs < phs[i - 1].positionMs + 1) phs[i].positionMs = phs[i - 1].positionMs + 1;
}

/**
 * Number each note's phonemes in time order (the note a phoneme reports, i.e. segment.noteIndex) — the same
 * index the piano roll's phoneme strip uses for note.phonemeOffsets[k] / note.phonemeDurations[k].
 * @returns {Map<number, object[]>} noteIndex -> phonemes sorted by index
 */
export function indexPhonemes(phs) {
  const byNote = new Map();
  for (const ph of phs) {
    let list = byNote.get(ph.noteIndex);
    if (!list) byNote.set(ph.noteIndex, (list = []));
    list.push(ph);
  }
  for (const list of byNote.values()) {
    list.sort((a, b) => a.positionMs - b.positionMs);
    list.forEach((ph, k) => { ph.phonemeIndex = k; });
  }
  return byNote;
}

const finiteAt = (arr, k) => (Array.isArray(arr) && typeof arr[k] === 'number' && Number.isFinite(arr[k]) ? arr[k] : null);

/**
 * note.phonemeOffsets[k] (ms) moves phoneme k of that note (OpenUtau phoneme drag). Returns true if any moved.
 * A phoneme stays between its neighbours (the previous one as already moved, the next one where it was planned),
 * so a drag past a neighbour stops at it instead of re-ordering the phonemes.
 */
export function applyPhonemeOffsets(phs, notes) {
  let moved = false;
  const planned = phs.map((ph) => ph.positionMs);
  for (let i = 0; i < phs.length; i++) {
    const ph = phs[i];
    const o = finiteAt(notes[ph.noteIndex]?.phonemeOffsets, ph.phonemeIndex);
    if (!o) continue;
    const lo = i > 0 ? phs[i - 1].positionMs + MIN_GAP_MS : -Infinity;
    const hi = i + 1 < phs.length ? planned[i + 1] - MIN_GAP_MS : Infinity;
    const pos = ph.positionMs + o;
    ph.positionMs = hi < lo ? pos : clamp(pos, lo, hi);
    if (ph.role === 'tail' && typeof ph.endMs === 'number') ph.endMs = Math.max(ph.endMs, ph.positionMs + 15);
    moved = true;
  }
  if (moved) keepIncreasing(phs);
  return moved;
}

const hasDurations = (notes) => notes.some((n) => Array.isArray(n?.phonemeDurations) && n.phonemeDurations.some((v) => typeof v === 'number' && v > 0 && v !== 1));

/**
 * note.phonemeDurations[k] scales the visible span of phoneme k (from a first, unscaled timing pass), so a
 * duration drag in the phoneme strip follows the pointer:
 *   - the first phoneme of a note grows towards the left (its end stays): an anchored alias (the CV on the note
 *     start) stretches its preutterance / consonant like velocity does ('stretch'), a free one (an onset
 *     consonant) starts earlier ('start');
 *   - a later phoneme grows towards the right: the note's following phonemes move by (scale - 1) * span
 *     ('followers'; the last one gives the time back, so the next note is untouched), the next note's free onset
 *     moves ('next'), or — when the next phoneme sits on its note — it starts earlier instead ('start');
 *   - a phrase-end tail rings longer ('tail').
 * Every boundary stays inside its neighbours. The UTAU auto-fit (a preutterance shrinks when the phoneme before
 * it is short) feeds back into the boundaries, so planPhrase re-runs this with refine: true after each timing
 * pass: the moved boundary (start or end) is corrected towards its target. Returns how many phonemes moved.
 */
export function applyPhonemeDurations(phs, notes, byNote, { refine = false } = {}) {
  const idx = new Map(phs.map((p, i) => [p, i]));
  const scaleOf = (ph) => {
    const v = finiteAt(notes[ph.noteIndex]?.phonemeDurations, ph.phonemeIndex);
    return v && v > 0 ? clamp(v, 0.05, 20) : 1;
  };
  let adjusted = 0;
  for (const list of byNote.values()) {
    for (let k = 0; k < list.length; k++) {
      const ph = list[k];
      const s = scaleOf(ph);
      if (s === 1) continue;
      const span = Math.max(1, ph._span || 0);
      const grow = (s - 1) * span;
      const i = idx.get(ph);
      const prev = i > 0 ? phs[i - 1] : null;
      const followers = list.slice(k + 1);
      if (!refine) {
        let mode;
        if (ph.role === 'tail') mode = 'tail';
        else if (k === 0) mode = ph.anchor && ph.entry && ph.preutter > 1 ? 'stretch' : 'start';
        else if (followers.length && !followers.some((f) => f.anchor)) mode = 'followers';
        else if (!followers.length) {
          const nx = phs[i + 1];
          mode = nx && !nx.anchor && nx.noteIndex !== ph.noteIndex ? 'next' : ph.anchor ? 'none' : 'start';
        } else mode = 'start';
        ph._mode = mode;
      }
      const mode = ph._mode;
      if (!mode || mode === 'none') continue;
      const leftEdge = mode === 'start' || mode === 'stretch';
      // initial pass: the planned growth; refinement: the remaining error of the boundary that moves
      const d = !refine ? grow : leftEdge ? ph.startMs - (ph._start - grow) : ph._end + grow - ph.endMs;
      if (refine && !(Math.abs(d) > 0.5)) continue;
      adjusted++;
      if (mode === 'tail') {
        if (typeof ph.tailEnd === 'number') ph.tailEnd = Math.max(ph.positionMs + 15, ph.tailEnd + d);
      } else if (mode === 'stretch') {
        const pre = Math.max(1, ph.preutter);
        ph.durStretch = clamp((ph.durStretch || 1) * Math.max(0.05, (pre + d) / pre), 0.25, 4);
        // the auto-fit caps a preutterance at half the phoneme before it: make room by moving a free previous
        // phoneme (a VC / onset consonant, not the previous note's vowel) along with the growing consonant
        if (d > 0 && prev && !prev.anchor && prev.role !== 'tail') {
          const before = i > 1 ? phs[i - 2] : null;
          const lo = before ? before.positionMs + MIN_GAP_MS : -Infinity;
          prev.positionMs = Math.max(Math.min(lo, prev.positionMs), prev.positionMs - d);
        }
      } else if (mode === 'start') {
        const lo = prev ? prev.positionMs + MIN_GAP_MS : -Infinity;
        const nxt = phs[i + 1];
        const hi = nxt ? nxt.positionMs - MIN_GAP_MS : Infinity;
        ph.positionMs = clamp(ph.positionMs - d, Math.min(lo, hi), hi);
      } else if (mode === 'followers') {
        // the first phoneme after this note's phonemes bounds the shift
        const lastF = followers[followers.length - 1];
        const after = phs[idx.get(lastF) + 1];
        const hiPos = after ? after.positionMs - MIN_GAP_MS * followers.length : Infinity;
        const loPos = ph.positionMs + MIN_GAP_MS;
        let shift = d;
        if (followers[0].positionMs + shift < loPos) shift = loPos - followers[0].positionMs;
        if (lastF.role !== 'tail' && lastF.positionMs + shift > hiPos) shift = hiPos - lastF.positionMs;
        for (const f of followers) {
          f.positionMs += shift;
          if (f.role === 'tail' && typeof f.tailEnd === 'number') f.tailEnd += shift;
        }
      } else if (mode === 'next') {
        const nx = phs[i + 1];
        if (nx) {
          const after = phs[i + 2];
          const hi = after ? after.positionMs - MIN_GAP_MS : Infinity;
          nx.positionMs = clamp(nx.positionMs + d, ph.positionMs + MIN_GAP_MS, hi);
        }
      }
    }
  }
  sortPlaced(phs);
  keepIncreasing(phs);
  return adjusted;
}

// ---------------------------------------------------------------------------------------------------------
// Phoneme overrides (OpenUtau phoneme area) and per-phoneme expressions

const OVERRIDE_DELTAS = ['preutterDelta', 'overlapDelta', 'attackDelta', 'releaseDelta'];
/** Built-in expressions the engine reads per phoneme: abbr -> [phoneme field, min, max]. */
const PHONEME_EXPS = { vol: ['expVol', 0, 200], atk: ['expAtk', 0, 200], dec: ['expDec', 0, 100], mod: ['expMod', 0, 100] };

/** note.phonemeOverrides entry for phoneme `index` (null when none). */
export function phonemeOverrideAt(note, index) {
  const list = note?.phonemeOverrides;
  if (!Array.isArray(list)) return null;
  for (const o of list) if (o && o.index === index) return o;
  return null;
}

/** note.phonemeExps value of `abbr` for phoneme `index` (null when not set). */
export function phonemeExpAt(note, index, abbr) {
  const list = note?.phonemeExps;
  if (!Array.isArray(list)) return null;
  for (const e of list) {
    if (!e || e.index !== index || e.abbr !== abbr) continue;
    const v = Number(e.value);
    if (Number.isFinite(v)) return v;
  }
  return null;
}

/** Value of expression `abbr` for phoneme `index` of a note: its phonemeExps entry, else the note's (note.exp). */
export function expressionAt(note, index, abbr) {
  const v = phonemeExpAt(note, index, abbr);
  if (v != null) return v;
  const raw = note?.exp?.[abbr];
  const x = Number(raw);
  return raw != null && raw !== '' && Number.isFinite(x) ? x : null;
}

/** OpenUtau 'shft' (tone shift) of phoneme `index` of a note in semitones (-36..36), or null when not set. */
export function toneShiftAt(note, index) {
  const v = expressionAt(note, index, 'shft');
  return v == null ? null : clamp(Math.round(v), -36, 36);
}

/** Semitones the voice's Key Shift (Synthesizer V Tuning: transposeSemitones / transposeCents) adds to lookups. */
export function keyShiftSemitones(voice) {
  const st = clamp(Math.round(num(Number(voice?.transposeSemitones), 0)), -12, 12);
  const ct = clamp(num(Number(voice?.transposeCents), 0), -50, 50);
  return Math.round((st * 100 + ct) / 100);
}

/** An alias without the subbank / prefix.map affixes the resolver added ('- か_S' -> '- か'). */
function bareAlias(resolver, alias) {
  const a = String(alias ?? '');
  const affixes = [...(resolver?.subbanks || [])];
  if (resolver?.prefixMap instanceof Map) for (const pm of resolver.prefixMap.values()) if (pm) affixes.push(pm);
  for (const sb of affixes) {
    const p = sb.prefix || '';
    const s = sb.suffix || '';
    if ((p || s) && a.length > p.length + s.length && a.startsWith(p) && a.endsWith(s)) return a.slice(p.length, a.length - s.length);
  }
  return a;
}

/**
 * Apply note.phonemeOverrides and note.phonemeExps to placed phonemes (after indexPhonemes, before the timing
 * passes): alias overrides are looked up through the bank's subbanks / prefix.map for the phoneme's tone and
 * colour (an alias the bank does not have becomes a missing alias), timing deltas are stored for computeTiming,
 * and per-phoneme vel / vol / atk / dec / mod / clr values replace the note's. Returns how many phonemes changed.
 * @param {object[]} phs placed phonemes
 * @param {object[]} notes PlanNotes (ph.noteIndex -> note)
 * @param {object} resolver createResolver() result
 * @param {object} [o] { toneShift } semitones added to the tone for subbank lookups
 */
export function applyPhonemeOverrides(phs, notes, resolver, { toneShift = 0 } = {}) {
  let changed = 0;
  for (const ph of phs) {
    const owner = notes[ph.noteIndex];
    if (!owner || !Number.isInteger(ph.phonemeIndex)) continue;
    const k = ph.phonemeIndex;
    const ov = phonemeOverrideAt(owner, k);
    const exps = Array.isArray(owner.phonemeExps) && owner.phonemeExps.length;
    // Synthesizer V phoneme strength (0.2..1.8): how strongly the consonant of this phoneme is sounded
    const strength = Array.isArray(owner.phonemeStrengths) ? Number(owner.phonemeStrengths[k]) : NaN;
    const hasStrength = Number.isFinite(strength) && strength > 0 && strength !== 1;
    if (!ov && !exps && !hasStrength) continue;
    let touched = false;
    if (hasStrength) {
      ph.strength = clamp(strength, 0.2, 1.8);
      touched = true;
    }
    if (exps) {
      const vel = phonemeExpAt(owner, k, 'vel');
      if (vel != null) {
        ph.vel = clamp(vel, 0, 200);
        touched = true;
      }
      for (const [abbr, [field, lo, hi]] of Object.entries(PHONEME_EXPS)) {
        const v = phonemeExpAt(owner, k, abbr);
        if (v == null) continue;
        ph[field] = clamp(v, lo, hi);
        touched = true;
      }
    }
    // the tone of subbank lookups: + the phoneme's (or its note's) OpenUtau tone shift
    const sh = toneShiftAt(owner, k);
    const tone = num(ph.tone, 60) + toneShift + (sh != null ? sh : num(ph.shft, 0));
    if (ov && typeof ov.alias === 'string' && ov.alias !== '') {
      const res = resolver?.lookup?.(ov.alias, tone, ph.clr) || resolver?.lookupLoose?.(ov.alias) || null;
      ph.override = ov.alias;
      ph.requested = ov.alias;
      if (res) {
        ph.alias = res.alias;
        ph.entry = res.entry;
        ph.how = 'override';
        ph.missing = false;
      } else {
        ph.alias = null;
        ph.entry = null;
        ph.how = 'missing';
        ph.missing = true;
      }
      touched = true;
    } else if (exps) {
      // a per-phoneme voice colour (index into the bank's colours, 0 = main) re-resolves the same alias
      const clr = phonemeExpAt(owner, k, 'clr');
      if (clr != null && ph.entry && ph.alias) {
        const c = Math.max(0, Math.round(clr));
        const cands = [...new Set([bareAlias(resolver, ph.alias), ph.requested].filter(Boolean))];
        const res = resolver?.find?.(cands, tone, c, { variants: () => [] });
        if (res && res.entry) {
          ph.alias = res.alias;
          ph.entry = res.entry;
          ph.how = res.how;
          ph.clr = (c > 0 && resolver.colors?.[c - 1]) || '';
          touched = true;
        }
      }
    }
    if (ov) {
      for (const f of OVERRIDE_DELTAS) {
        const v = Number(ov[f]);
        if (Number.isFinite(v) && v !== 0) {
          ph[f] = clamp(v, -2000, 2000);
          touched = true;
        }
      }
    }
    if (touched) changed++;
  }
  return changed;
}

const NO_VARIANTS = { variants: () => [] };

/**
 * OpenUtau alias expressions on placed phonemes (after applyPhonemeOverrides): per phoneme (note.phonemeExps) or
 * per note (note.exp[abbr]).
 *   shft  a phoneme whose tone shift differs from the one its group was phonemized with (g.shft, the lead note's)
 *         is looked up again at the shifted tone (another subbank / prefix.map entry);
 *   alt   N >= 1: the alias with the alternate number ('a か' -> 'a か2', inside the subbank affixes) when the bank
 *         records it, else the plain alias (OpenUtau);
 *   dir   1: direct mode, the sample plays unprocessed (seg.data.direct);
 *   mod+  OpenUtau's extra modulation, approximated as mod (the larger of the two).
 * Phonemes with an alias override keep their alias. Returns how many phonemes changed.
 */
export function applyAliasExpressions(phs, notes, resolver, { toneShift = 0 } = {}) {
  let changed = 0;
  for (const ph of phs) {
    const owner = notes[ph.noteIndex];
    if (!owner || !Number.isInteger(ph.phonemeIndex)) continue;
    const k = ph.phonemeIndex;
    let touched = false;
    const dir = expressionAt(owner, k, 'dir');
    if (dir != null && dir >= 0.5) {
      ph.direct = true;
      touched = true;
    }
    const modPlus = expressionAt(owner, k, 'mod+');
    if (modPlus != null) {
      ph.expModPlus = clamp(modPlus, 0, 100);
      touched = true;
    }
    if (ph.entry && ph.alias && !ph.override && resolver) {
      const sh = toneShiftAt(owner, k);
      const shift = sh != null ? sh : num(ph.shft, 0);
      const tone = num(ph.tone, 60) + toneShift + shift;
      if (shift !== num(ph.shft, 0)) {
        const res = resolver.find?.([bareAlias(resolver, ph.alias)], tone, ph.clr, NO_VARIANTS);
        if (res?.entry) {
          ph.alias = res.alias;
          ph.entry = res.entry;
          if (ph.how !== 'substitute') ph.how = res.how;
        }
        ph.shft = shift;
        touched = true;
      }
      const alt = expressionAt(owner, k, 'alt');
      const n = alt != null ? Math.round(alt) : 0;
      if (n >= 1) {
        const res = resolver.find?.([`${bareAlias(resolver, ph.alias)}${n}`], tone, ph.clr, NO_VARIANTS);
        if (res?.entry) {
          ph.alias = res.alias;
          ph.entry = res.entry;
          ph.alt = n;
          touched = true;
        }
      }
    }
    if (touched) changed++;
  }
  return changed;
}

/** A note's own phonemizer (PlanNote.phonemizer), or null when it follows the track ('auto', 'inherit', ''). */
export function notePhonemizerId(note) {
  const p = typeof note?.phonemizer === 'string' ? note.phonemizer.trim() : '';
  return p && p !== 'auto' && p !== 'inherit' && p !== 'default' ? p : null;
}

/**
 * Expression descriptors that map to UTAU resampler flags (OpenUtau is_flag expressions, core
 * project.expressions): [{ abbr, flag, type: 'numerical'|'options', def, options }].
 */
export function flagDescriptors(list) {
  const out = [];
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || typeof d.abbr !== 'string' || !d.abbr) continue;
    const type = String(d.type || 'numerical').toLowerCase();
    const flag = typeof d.flag === 'string' ? d.flag.trim() : '';
    const isFlag = d.isFlag ?? d.is_flag ?? !!flag;
    if (!isFlag) continue;
    if (type === 'options') {
      const options = Array.isArray(d.options) ? d.options.map((x) => String(x ?? '')) : [];
      if (options.length) out.push({ abbr: d.abbr, type, flag, def: num(Number(d.def ?? d.default_value ?? d.defaultValue), 0), options });
    } else if (type === 'numerical' && flag) {
      out.push({ abbr: d.abbr, type, flag, def: num(Number(d.def ?? d.default_value ?? d.defaultValue), 0) });
    }
  }
  return out;
}

/**
 * Resampler flag string of one phoneme from flag expressions (OpenUtau GetResamplerFlags: numerical -> flag +
 * integer value, options -> the chosen option's text). Only values set on the phoneme (phonemeExps) or its note
 * (note.exp[abbr]) are emitted, so unset ones leave the track's own flags (VoiceSettings.flags) in charge.
 */
export function phonemeFlags(ph, notes, lead, descs) {
  if (!descs || !descs.length) return '';
  const owner = notes[ph.noteIndex] || lead;
  let s = '';
  for (const d of descs) {
    let v = phonemeExpAt(owner, ph.phonemeIndex, d.abbr);
    if (v == null) {
      const x = Number(lead?.exp?.[d.abbr] ?? owner?.exp?.[d.abbr]);
      if (Number.isFinite(x)) v = x;
    }
    if (v == null) continue;
    if (d.type === 'options') {
      const opt = d.options[Math.round(v)];
      if (opt) s += opt;
    } else s += `${d.flag}${Math.trunc(v)}`;
  }
  return s;
}

// ---------------------------------------------------------------------------------------------------------
// Planning

/**
 * Pure planner: input (PlanNotes etc.) + OtoSet -> Segment[].
 * @param {object} input { notes, bank, voice, language, phonemize, expressions? } — expressions: project
 *   expression descriptors (core project.expressions); those with a UTAU flag become per-segment data.flags
 * @param {object} otoSet OtoSet from bankfs.loadOto (or a synthetic one)
 * @param {object} [opts] { phonemizer, autoTail }
 */
export function planPhrase(input, otoSet, opts = {}) {
  const notes = Array.isArray(input?.notes) ? input.notes : [];
  if (!notes.length) return [];
  const voice = input.voice || {};
  const resolver = resolverFor(otoSet || {});
  const language = input.language && input.language !== 'auto' ? input.language : input.bank?.defaultLanguage || null;
  const phonemizer = opts.phonemizer || resolvePhonemizer(voice, input.bank, otoSet, language);
  const groups = buildGroups(notes);
  // subbank / prefix.map tone: Tone Shift (voice.toneShift, cents: the timbre offset) + Key Shift (the voice's
  // transposeSemitones / transposeCents, which also raise the f0: a +12 track sings the octave-up recordings)
  const toneShift = Math.round(num(voice.toneShift, 0) / 100) + keyShiftSemitones(voice);
  // OpenUtau 'shft' of each group's lead note (its first phoneme's value, else the note's)
  for (const g of groups) {
    const sh = g.notes?.length ? toneShiftAt(g.notes[0], 0) : null;
    if (sh) g.shft = sh;
  }
  // an explicit track language (voice panel "Sing in") is the lyrics' G2P language for every phonemizer
  const trackLanguage = typeof voice.language === 'string' && voice.language && voice.language !== 'auto' ? voice.language : null;
  const ctx = { resolver, phonemize: input.phonemize, language, trackLanguage, toneShift, autoTail: opts.autoTail ?? voice.autoTail ?? true };
  // per-note phonemizer (OpenUtau Note Properties "Phonemizer"; PlanNote.phonemizer, set on a group's lead note)
  const groupPhonemizer = opts.phonemizer
    ? null
    : groups.map((g) => {
      const p = notePhonemizerId(g.notes[0]);
      return p ? resolvePhonemizer({ ...voice, phonemizer: p }, input.bank, otoSet, language) : phonemizer;
    });
  const used = groupPhonemizer ? [...new Set(groupPhonemizer)] : [phonemizer];
  let phs;
  if (used.length <= 1) phs = phonemizeGroups(groups, { ...ctx, phonemizer: used[0] || phonemizer });
  else {
    // each phonemizer sees the whole phrase (its neighbours give the context) and keeps its own notes' phonemes
    phs = [];
    for (const id of used) {
      for (const ph of phonemizeGroups(groups, { ...ctx, phonemizer: id })) {
        if (groupPhonemizer[ph.groupIndex] !== id) continue;
        ph.phonemizer = id;
        phs.push(ph);
      }
    }
    sortPlaced(phs);
    keepIncreasing(phs);
  }
  const byNote = indexPhonemes(phs);
  for (const ph of phs) ph.shft = groups[ph.groupIndex]?.shft || 0;
  applyPhonemeOverrides(phs, notes, resolver, { toneShift });
  applyAliasExpressions(phs, notes, resolver, { toneShift });
  // Synthesizer V Consonant Adjustment ▸ Duration (VoiceSettings.consonantDuration %): consonants (the fixed
  // region, preutterance and overlap) are stretched like a lower velocity
  const consonantScale = clamp(num(Number(voice.consonantDuration), 100), 50, 200) / 100;
  if (consonantScale !== 1) for (const ph of phs) ph.consonantScale = consonantScale;
  const flagDescs = flagDescriptors(input.expressions ?? input.project?.expressions);
  applyPhonemeOffsets(phs, notes);
  computeTiming(phs, groups);
  if (hasDurations(notes)) {
    for (const ph of phs) {
      // unscaled visible span (what the strip shows) and its edges: the targets of the duration edits
      ph._span = ph.endMs - ph.startMs;
      ph._start = ph.startMs;
      ph._end = ph.endMs;
    }
    applyPhonemeDurations(phs, notes, byNote);
    computeTiming(phs, groups);
    for (let it = 0; it < 4; it++) {
      if (!applyPhonemeDurations(phs, notes, byNote, { refine: true })) break;
      computeTiming(phs, groups);
    }
  }

  const segments = [];
  for (const ph of phs) {
    const g = groups[ph.groupIndex];
    const lead = g?.notes?.[0] || {};
    const note = notes[ph.noteIndex] || lead;
    if (!ph.entry) {
      const isBreath = ph.role === 'breath';
      const warning = isBreath ? 'breath-synth' : 'missing-alias';
      segments.push({
        sym: isBreath ? 'br' : ph.requested || g?.text || '?',
        kind: isBreath ? 'breath' : 'silence',
        startMs: ph.positionMs,
        endMs: ph.positionMs + Math.max(1, ph.durationMs),
        noteIndex: ph.noteIndex,
        phonemeIndex: ph.phonemeIndex,
        alias: null,
        warning,
        requested: ph.requested ?? null,
        data: {
          warning,
          requested: ph.requested ?? null,
          ...(ph.override ? { override: ph.override } : {}),
          lyric: g?.lyric ?? '',
          noteId: note.id ?? lead.id ?? null,
          role: ph.role,
          phonemeIndex: ph.phonemeIndex,
          positionMs: ph.positionMs,
          durationMs: ph.durationMs,
          tone: ph.tone,
          vol: ph.vol,
          phonemizer: ph.phonemizer || phonemizer,
        },
      });
      continue;
    }
    const e = ph.entry;
    const v = ph.stretch;
    const srcEndMs = e.cutoff < 0 ? e.offset - e.cutoff : null; // positive cutoff needs the file length (backend)
    const warning = ph.how === 'substitute' || ph.how === 'loose' || ph.how === 'nearest-tone' ? 'alias-fallback' : null;
    const flags = phonemeFlags(ph, notes, lead, flagDescs);
    const seg = {
      sym: ph.alias,
      kind: 'alias',
      startMs: ph.startMs,
      endMs: ph.endMs,
      noteIndex: ph.noteIndex,
      phonemeIndex: ph.phonemeIndex,
      alias: ph.alias,
      data: {
        entry: { alias: e.alias, file: e.file, offset: e.offset, consonant: e.consonant, cutoff: e.cutoff, preutter: e.preutter, overlap: e.overlap },
        preutter: ph.preutter,
        overlap: ph.overlap,
        consonantMs: e.consonant * v,
        positionMs: ph.positionMs,
        durationMs: ph.durationMs,
        fadeIn: ph.fadeIn,
        fadeOut: ph.fadeOut,
        fadeShape: 'linear',
        // envelope x in ms relative to the segment start (startMs), y in % (vol included)
        envelope: ph.envelope.map((p) => ({ x: p.x + ph.preutter, y: p.y })),
        stretch: {
          velocity: v, // fixed-region time factor 2^(1 - vel/100) (x phoneme duration scale)
          skipMs: e.preutter * v - ph.preutter, // audio skipped at the head (auto-fit shortened preutter)
          srcStartMs: e.offset,
          srcConsonantEndMs: e.offset + e.consonant,
          srcEndMs, // null -> fileLength - cutoff
          outConsonantMs: e.consonant * v,
        },
        role: ph.role,
        // how the alias was chosen (syllable phonemizers: 'vc' | 'cc' | 'cv') and whether it has no consonant
        // ('a い', '- aa', VV): the backend applies Consonant Strength only to real consonants
        ...(ph.link ? { link: ph.link } : {}),
        ...(ph.vowelOnly ? { vowelOnly: true } : {}),
        phonemeIndex: ph.phonemeIndex,
        tone: ph.tone,
        vel: ph.vel,
        vol: ph.vol,
        mod: Math.max(clamp(num(ph.expMod, noteExp(lead, 'mod', 0)), 0, 100), num(ph.expModPlus, 0)),
        // OpenUtau 'dir' (direct): the backend plays the sample unprocessed (own pitch and speed, envelope kept)
        ...(ph.direct ? { direct: true } : {}),
        ...(ph.alt ? { alt: ph.alt } : {}),
        clr: ph.clr || '',
        noteId: note.id ?? lead.id ?? null,
        requested: ph.requested ?? null,
        fallback: ph.how && !['exact', 'subbank', 'prefixmap', 'color', 'override'].includes(ph.how) ? ph.how : null,
        ...(ph.override ? { override: ph.override } : {}),
        // Synthesizer V phoneme strength: gain of the consonant region (backend, with voice.consonantStrength)
        ...(ph.strength ? { strength: ph.strength } : {}),
        // per-phoneme resampler flags from flag expressions (merged over VoiceSettings.flags by the backend)
        ...(flags ? { flags } : {}),
        warning,
        phonemizer: ph.phonemizer || phonemizer,
        t0: ph.startMs, // unclamped segment start/end (the pipeline clamps startMs/endMs to the phrase)
        t1: ph.endMs,
      },
    };
    if (warning) {
      seg.warning = warning;
      seg.requested = ph.requested ?? null;
    }
    segments.push(seg);
  }
  return segments;
}

function silencePlan(notes, warning) {
  return (notes || []).map((n, i) => ({
    sym: String(n?.lyric ?? ''),
    kind: 'silence',
    startMs: num(n?.startMs, 0),
    endMs: num(n?.endMs, num(n?.startMs, 0) + 1),
    noteIndex: i,
    phonemeIndex: 0,
    alias: null,
    warning,
    data: { warning, phonemeIndex: 0 },
  }));
}

/** Part curves the UTAU engine honours (pitd / vibe through f0; no mouth opening). */
export const SUPPORTED_CURVES = Object.freeze(['pitd', 'vibe', 'dyn', 'tenc', 'bre', 'voic', 'gen', 'shft', 'vol']);
/** Note expressions the UTAU engine honours (clr = voice colour / subbank). */
export const SUPPORTED_EXPRESSIONS = Object.freeze(['vel', 'vol', 'atk', 'dec', 'mod', 'clr', 'alt', 'shft', 'dir', 'mod+']);

/**
 * Capability declaration read by the parameter panel (src/ui/params/params-model.js supportsParam): a lane
 * descriptor { kind: 'curve'|'note', id, abbr, flag? } -> whether it changes the sound of a UTAU voice. Custom
 * expressions that carry a resampler flag are honoured too. curves / exp list the built-in ids.
 */
export function supports(key, desc) {
  if (!desc) return true;
  if (desc.kind === 'curve') return SUPPORTED_CURVES.includes(desc.id);
  if (desc.kind === 'note') return SUPPORTED_EXPRESSIONS.includes(desc.id) || !!(desc.flag || desc.isFlag || desc.is_flag);
  return true;
}
supports.curves = SUPPORTED_CURVES;
supports.exp = SUPPORTED_EXPRESSIONS;
// feature keys read by the piano roll / sidebar (engines.js ENGINE_CAPABILITIES shape)
supports.phonemeOverrides = Object.freeze(['alias', 'preutterDelta', 'overlapDelta', 'attackDelta', 'releaseDelta']);
supports.phonemeExps = Object.freeze(['vel', 'vol', 'atk', 'dec', 'mod', 'clr', 'alt', 'shft', 'dir', 'mod+']);
supports.phonemeStrengths = true;
supports.flagExpressions = true; // project expressions with a resampler flag -> seg.data.flags
supports.notePhonemizer = true; // PlanNote.phonemizer
supports.voice = Object.freeze(['phonemizer', 'toneShift', 'gender', 'breathiness', 'tension', 'voicing', 'loudness', 'seed', 'flags', 'consonantStrength', 'consonantDuration']);
supports.takes = Object.freeze(['pitch', 'timing']); // applied by the renderer (f0 and sung onsets)
supports.mute = true;
supports.modeCurves = false; // UTAU banks have no vocal modes

export const frontend = {
  kind: 'utau',
  /** Bump when planning output changes (part of the render pipeline's phrase hash). */
  version: 'utau-7',
  /** Selectable alias phonemizers ('auto' = from the bank is added by the UI). */
  phonemizers: PHONEMIZERS.map(({ id, name, language }) => ({ id, name, language })),
  /** Which curves / expressions have an effect (see supports above). */
  supports,
  /** Classic resampler flags and whether the built-in resampler implements them ({ flag, name, help, supported, … }). */
  flags: FLAG_INFO,

  /** Preload the OtoSet (bankfs.loadOto is itself cached) so plan() can run synchronously. */
  async prepare(bank) {
    if (!bank || !bank.id) return null;
    const fresh = freshOto(bank);
    if (fresh) return fresh;
    const key = otoKey(bank);
    const pk = `${bank.id}\u0000${key}`;
    if (pending.has(pk)) return pending.get(pk);
    const gen = invalidations.get(bank.id) || 0;
    // a load that was running when invalidate() was called must not cache what it read
    const current = () => (invalidations.get(bank.id) || 0) === gen;
    const p = (async () => {
      try {
        const fs = await loadBankFs();
        if (!fs || typeof fs.loadOto !== 'function') {
          loadErrors.set(bank.id, 'UTAU voicebank support (bankfs.js) could not be loaded.');
          return getOtoSet(bank.id);
        }
        const oto = await fs.loadOto(bank);
        if (oto && current()) {
          otoCache.set(bank.id, { key, oto });
          loadErrors.delete(bank.id);
        }
        const auto = oto ? resolvePhonemizer({ phonemizer: 'auto' }, bank, oto, bank.defaultLanguage) : null;
        if (oto && (bank.defaultLanguage === 'zh' || PINYIN_IDS.has(auto))) await loadPinyin();
        if (oto && (bank.defaultLanguage === 'yue' || JYUTPING_IDS.has(auto))) await loadJyutping();
        return oto || null;
      } catch (err) {
        console.warn(`[cantora] utau: failed to load oto for ${bank.id}`, err);
        if (current()) loadErrors.set(bank.id, String(err?.message || err));
        return getOtoSet(bank.id);
      } finally {
        if (pending.get(pk) === p) pending.delete(pk);
      }
    })();
    pending.set(pk, p);
    return p;
  },

  /**
   * Plan a phrase. Synchronous when the bank's OtoSet is cached and fresh (after prepare()); otherwise
   * returns a Promise that loads it first (the render pipeline awaits plan()).
   */
  plan(input) {
    const bank = input?.bank;
    const plain = (oto) => {
      if (!oto) return silencePlan(input?.notes, 'bank-not-loaded');
      try {
        return planPhrase(input, oto);
      } catch (err) {
        console.error('[cantora] utau: plan failed', err);
        return silencePlan(input?.notes, 'plan-error');
      }
    };
    // Chinese / Cantonese CVVC read hanzi through the pinyin / Jyutping tables: wait for them once instead of
    // planning without them
    const run = (oto) => {
      const wait = oto ? pendingHelpers(input, oto) : [];
      return wait.length ? Promise.all(wait).then(() => plain(oto)) : plain(oto);
    };
    if (input?.otoSet) return run(input.otoSet);
    const oto = freshOto(bank);
    if (oto || !bank) return run(oto);
    return this.prepare(bank).then((loaded) => {
      // surface load failures to the render pipeline (it reports them and retries) instead of caching silence
      if (!loaded) throw new Error(`Could not read the voicebank "${bank.name || bank.id}": ${loadErrors.get(bank.id) || 'oto.ini not found'}`);
      return run(loaded);
    });
  },

  /**
   * Forget the cached OtoSet of a bank, e.g. after its oto.ini or oto overrides changed: also bankfs's parsed oto
   * cache, pending loads and the last load error, so the next prepare() re-reads the files. Without an id (the
   * render manager's "render everything again") every bank's otos and decoded samples are dropped.
   */
  invalidate(bankId) {
    if (bankId) {
      otoCache.delete(bankId);
      invalidations.set(bankId, (invalidations.get(bankId) || 0) + 1);
    } else {
      otoCache.clear();
      for (const id of new Set([...invalidations.keys(), ...[...pending.keys()].map((k) => k.split('\u0000')[0])])) {
        invalidations.set(id, (invalidations.get(id) || 0) + 1);
      }
    }
    const prefix = bankId ? `${bankId}\u0000` : null;
    for (const k of [...pending.keys()]) if (!prefix || k.startsWith(prefix)) pending.delete(k);
    if (bankId) loadErrors.delete(bankId);
    else loadErrors.clear();
    try {
      if (bankId) bankfsModule?.dropOtoCache?.({ id: bankId });
      else bankfsModule?.clearCache?.(undefined, { keepAssets: true });
    } catch {
      /* ignore */
    }
  },

  /** Phonemizer id that 'auto' resolves to for a bank (UI hint). */
  resolvePhonemizer(voice, bank) {
    return resolvePhonemizer(voice, bank, bank ? getOtoSet(bank.id) : null, voice?.language);
  },

  /** Display name of the phonemizer that 'auto' (or voice.phonemizer) resolves to, e.g. 'Japanese CVVC'. */
  phonemizerName(voice, bank) {
    const id = this.resolvePhonemizer(voice, bank);
    return PHONEMIZERS.find((p) => p.id === id)?.name || id;
  },
};

export default frontend;
