// (1.1.10) websing: copied from Cantora src/synth/diffsinger/frames.js
// DiffSinger frame math (pure, no DOM, no ORT): converts the editor's phrase timeline (ms segments, 5 ms
// control frames) into the model's frame grid (hop / sample_rate, 11.61 ms for 512 / 44100) the way
// OpenUtau's DiffSinger renderer does:
//
//   * phoneme durations: round(end / frameMs) - round(start / frameMs) (no cumulative rounding error)
//   * PAD_FRAMES (8) of "SP" at the head and the tail of every phrase; leading / trailing silences merge
//     into those pads, adjacent silences merge into one SP token
//   * note sequence for the pitch model (note_midi / note_rest / note_dur) with rest notes at head, tail and
//     in gaps; rest notes take the nearest real note's MIDI (DiffSinger inference convention)
//   * word_div / word_dur (words start at vowel onsets, SP and AP are words of their own)
//   * curve / f0 resampling between 5 ms editor frames and model frames (pads extend the edge values)
//   * speaker (vocal mode) weights per frame and embedding mixing
//
// Every function here is deterministic and unit-tested (tests/diffsinger-backend.test.mjs).

export const PAD_FRAMES = 8;
export const SP = 'SP';
export const AP = 'AP';
export const EDITOR_FRAME_MS = 5;

// ------------------------------------------------------------------ config helpers

/** dsconfig / vocoder.yaml lookup that accepts snake_case and camelCase keys. */
export function cfg(c, key, def) {
  if (!c || typeof c !== 'object') return def;
  if (c[key] !== undefined && c[key] !== null) return c[key];
  const camel = key.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
  if (c[camel] !== undefined && c[camel] !== null) return c[camel];
  const snake = key.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
  if (c[snake] !== undefined && c[snake] !== null) return c[snake];
  return def;
}

/** YAML-ish boolean (true / 'true' / 'yes' / 1). */
export function toBool(v, def = false) {
  if (v === undefined || v === null || v === '') return def;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toLowerCase();
  if (/^(true|yes|on|1)$/.test(s)) return true;
  if (/^(false|no|off|0)$/.test(s)) return false;
  return def;
}

export function toNum(v, def) {
  if (v === undefined || v === null || v === '' || typeof v === 'boolean') return def;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : def;
}

/** Model frame length in ms from a bank descriptor's ds block (hop / sr * 1000). */
export function modelFrameMs(ds) {
  const f = toNum(ds?.frameMs, NaN);
  if (f > 0) return f;
  const sr = toNum(ds?.sampleRate, NaN) || toNum(cfg(ds?.config, 'sample_rate'), 44100);
  const hop = toNum(ds?.hopSize, NaN) || toNum(cfg(ds?.config, 'hop_size'), 512);
  return (hop / sr) * 1000;
}

// ------------------------------------------------------------------ pitch units

export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const hzToMidi = (hz) => 69 + 12 * Math.log2(hz / 440);

/** Language prefix of a phoneme ("ja/a" -> "ja"), '' when none. */
export function phonemeLang(sym) {
  const s = String(sym ?? '');
  const i = s.indexOf('/');
  return i > 0 ? s.slice(0, i) : '';
}

const REST_LYRIC = /^(r|sil|pau|sp|ap|br|breath)?$/i;
/** True when a PlanNote is a rest / breath note (no pitch target). */
export function isRestNote(n) {
  const lyric = String(n?.lyric ?? '').trim();
  return REST_LYRIC.test(lyric);
}

// ------------------------------------------------------------------ phoneme sequence

function silencePhone(startMs, endMs) {
  return { sym: SP, kind: 'silence', startMs, endMs, noteIndex: -1, lang: '', wordIndex: -1, isOnset: false };
}

function normKind(s) {
  const k = String(s?.kind || '');
  const sym = String(s?.sym ?? '');
  if (k === 'silence' || sym === SP || sym === 'pau' || sym === 'sil' || sym === '') return 'silence';
  if (k === 'breath' || sym === AP) return 'breath';
  if (k === 'consonant') return 'consonant';
  return 'vowel';
}

/**
 * Give every non-pad phone at least `min` frames by taking frames from the longest neighbouring phone
 * (the total stays constant). Mutates `frames`.
 */
export function ensureMinFrames(frames, min = 1, lockedHeadTail = false) {
  const n = frames.length;
  for (let i = 0; i < n; i++) {
    if (frames[i] >= min) continue;
    if (lockedHeadTail && (i === 0 || i === n - 1)) continue;
    let need = min - frames[i];
    // take from the longer neighbour first, then search outwards
    for (let r = 1; r < n && need > 0; r++) {
      const cands = [i - r, i + r].filter((j) => j >= 0 && j < n).sort((a, b) => frames[b] - frames[a]);
      for (const j of cands) {
        const spare = frames[j] - min;
        if (spare <= 0) continue;
        const take = Math.min(spare, need);
        frames[j] -= take;
        frames[i] += take;
        need -= take;
        if (need <= 0) break;
      }
    }
  }
  return frames;
}

/**
 * Convert plan segments (ms relative to the phrase start) into model phones.
 * @param {Array} segments  [{ sym, kind, startMs, endMs, noteIndex, data: { lang, wordIndex, isOnset } }]
 * @param {{ durationMs: number, frameMs: number, padFrames?: number }} o
 * @returns {{ phones: Array<{sym, kind, lang, noteIndex, wordIndex, isOnset, start, frames, pad?: string}>,
 *   headFrames: number, tailFrames: number, phraseFrames: number, totalFrames: number, frameMs: number }}
 *   start = first model frame of the phone (pads included); phrase ms 0 is model frame `headFrames`.
 */
export function buildPhonemeSequence(segments, o) {
  const frameMs = o.frameMs;
  const durationMs = Math.max(frameMs, Number(o.durationMs) || 0);
  const pad = Number.isInteger(o.padFrames) ? o.padFrames : PAD_FRAMES;
  const phraseFrames = Math.max(1, Math.round(durationMs / frameMs));

  // 1. clean, sorted, continuous ms timeline
  const segs = (Array.isArray(segments) ? segments : [])
    .filter((s) => s && Number.isFinite(Number(s.startMs)) && Number.isFinite(Number(s.endMs)))
    .map((s) => ({ s, a: Math.max(0, Number(s.startMs)), b: Math.min(durationMs, Number(s.endMs)) }))
    .filter((x) => x.b > x.a)
    .sort((x, y) => x.a - y.a || x.b - y.b);
  const list = [];
  let cursor = 0;
  for (const { s, a: a0, b } of segs) {
    const a = Math.max(a0, cursor);
    if (!(b > a)) continue;
    if (a - cursor > 1e-6) list.push(silencePhone(cursor, a));
    const kind = normKind(s);
    const data = s.data || {};
    let sym = String(s.sym ?? '');
    if (kind === 'silence') sym = SP;
    else if (kind === 'breath' && !sym) sym = AP;
    const lang = data.lang ? String(data.lang) : phonemeLang(sym);
    list.push({
      sym,
      kind,
      startMs: a,
      endMs: b,
      noteIndex: Number.isInteger(s.noteIndex) ? s.noteIndex : -1,
      lang: kind === 'silence' ? '' : lang,
      wordIndex: Number.isInteger(data.wordIndex) ? data.wordIndex : -1,
      isOnset: data.isOnset === true ? true : data.isOnset === false ? false : null,
      phonemeId: data.phonemeId,
    });
    cursor = b;
  }
  if (durationMs - cursor > 1e-6) list.push(silencePhone(cursor, durationMs));
  if (!list.length) list.push(silencePhone(0, durationMs));

  // 2. frames per phone (OpenUtau: round(end) - round(start)); the last phone ends at phraseFrames
  const frames = list.map((p, i) => {
    const a = Math.round(p.startMs / frameMs);
    const b = i === list.length - 1 ? phraseFrames : Math.round(p.endMs / frameMs);
    return Math.max(0, b - a);
  });
  // fix rounding drift so the phones exactly fill the phrase
  let sum = frames.reduce((x, y) => x + y, 0);
  if (sum !== phraseFrames) {
    let k = frames.length - 1;
    frames[k] = Math.max(0, frames[k] + (phraseFrames - sum));
    sum = frames.reduce((x, y) => x + y, 0);
    while (sum > phraseFrames && k >= 0) {
      const cut = Math.min(frames[k], sum - phraseFrames);
      frames[k] -= cut;
      sum -= cut;
      k--;
    }
  }
  ensureMinFrames(frames, 1);

  // 3. merge silences: leading silences -> head pad, trailing -> tail pad, adjacent SPs -> one token
  const merged = [];
  for (let i = 0; i < list.length; i++) {
    const p = { ...list[i], frames: frames[i] };
    const last = merged[merged.length - 1];
    if (p.kind === 'silence' && last && last.kind === 'silence') {
      last.frames += p.frames;
      last.endMs = p.endMs;
      continue;
    }
    if (p.frames <= 0 && p.kind === 'silence') continue;
    merged.push(p);
  }
  const phones = [];
  const head = { sym: SP, kind: 'silence', lang: '', noteIndex: -1, wordIndex: -1, isOnset: false, frames: pad, pad: 'head' };
  phones.push(head);
  let startIdx = 0;
  while (startIdx < merged.length && merged[startIdx].kind === 'silence') head.frames += merged[startIdx++].frames;
  let endIdx = merged.length;
  const tail = { sym: SP, kind: 'silence', lang: '', noteIndex: -1, wordIndex: -1, isOnset: false, frames: pad, pad: 'tail' };
  while (endIdx > startIdx && merged[endIdx - 1].kind === 'silence') tail.frames += merged[--endIdx].frames;
  for (let i = startIdx; i < endIdx; i++) phones.push(merged[i]);
  phones.push(tail);
  let start = 0;
  for (const p of phones) {
    p.start = start;
    start += p.frames;
    delete p.startMs;
    delete p.endMs;
  }
  return { phones, headFrames: pad, tailFrames: pad, phraseFrames, totalFrames: start, frameMs };
}

/** Phone durations (frames) as an array of numbers. */
export const phoneFrames = (seq) => seq.phones.map((p) => p.frames);

/**
 * Split phones into DiffSinger words: a word starts at the head pad, at every SP / AP, and at every group onset
 * (segment data.isOnset from the frontend: a vowel, or the glide of consonant-glide-vowel; without onset flags,
 * the first vowel of each note). Leading consonants belong to the previous word, exactly like DiffSinger's
 * ph_num and the frontend's duration-model words.
 * @returns {{ wordDiv: number[], wordDur: number[] }}
 */
export function wordDivDur(phones) {
  const anyOnset = phones.some((p) => p.isOnset === true);
  const starts = [];
  let lastVowelNote = -2;
  for (let i = 0; i < phones.length; i++) {
    const p = phones[i];
    let isStart = i === 0 || p.kind === 'silence' || p.kind === 'breath';
    if (!isStart) {
      // the frontend marks group starts (a vowel, or the glide of consonant-glide-vowel) with isOnset
      if (anyOnset) isStart = p.isOnset === true;
      else isStart = p.kind === 'vowel' && p.noteIndex !== lastVowelNote;
    }
    if (p.kind === 'vowel') lastVowelNote = p.noteIndex;
    if (isStart) starts.push(i);
  }
  const wordDiv = [];
  const wordDur = [];
  for (let w = 0; w < starts.length; w++) {
    const a = starts[w];
    const b = w + 1 < starts.length ? starts[w + 1] : phones.length;
    let d = 0;
    for (let i = a; i < b; i++) d += phones[i].frames;
    wordDiv.push(b - a);
    wordDur.push(d);
  }
  return { wordDiv, wordDur };
}

/**
 * Token ids for a phoneme table. Lookup order: sym, `${lang}/${sym}`, sym without its language prefix,
 * lower-case; SP / AP for silence / breath. Unknown phonemes become SP and are reported in `unknown`.
 * @param {Array} phones
 * @param {Map<string, number>|Object} table
 * @returns {{ ids: number[], unknown: string[] }}
 */
export function tokenize(phones, table) {
  const get = (k) => {
    if (!k && k !== 0) return undefined;
    if (table instanceof Map) return table.get(k);
    return table && Object.prototype.hasOwnProperty.call(table, k) ? table[k] : undefined;
  };
  const spId = get(SP) ?? get('pau') ?? get('sil') ?? 0;
  const apId = get(AP) ?? get('br') ?? spId;
  const unknown = [];
  const ids = phones.map((p) => {
    if (p.kind === 'silence') return spId;
    const sym = String(p.sym ?? '');
    // special tokens ("<PAD>", "<unk>": id 0 is masked as padding by the encoders) are never a phone
    if (/^<[^>]*>$/.test(sym)) {
      unknown.push(sym);
      return Number(spId) || 0;
    }
    let id = get(sym);
    if (id === undefined && p.lang && !sym.includes('/')) id = get(`${p.lang}/${sym}`);
    if (id === undefined && sym.includes('/')) id = get(sym.slice(sym.indexOf('/') + 1));
    if (id === undefined) id = get(sym.toLowerCase());
    if (id === undefined && p.kind === 'breath') id = apId;
    if (id === undefined) {
      unknown.push(sym);
      id = spId;
    }
    return Number(id) || 0;
  });
  return { ids, unknown };
}

/** Language ids per phone (0 for pads, SP / AP and unknown languages). */
export function languageIds(phones, langMap) {
  const entries = langMap instanceof Map ? [...langMap] : Object.entries(langMap || {});
  const exact = new Map(entries);
  const cache = new Map();
  const find = (lang) => {
    if (!lang) return undefined;
    if (exact.has(lang)) return exact.get(lang);
    if (cache.has(lang)) return cache.get(lang);
    // tolerant match: case, region suffixes ('zh-yue' <-> 'yue', 'pt-BR' <-> 'pt')
    const l = lang.toLowerCase();
    let hit;
    for (const [k, v] of entries) {
      const kl = String(k).toLowerCase();
      if (kl === l || kl.endsWith(`-${l}`) || l.endsWith(`-${kl}`) || kl.split('-')[0] === l || l.split('-')[0] === kl) {
        hit = v;
        break;
      }
    }
    cache.set(lang, hit);
    return hit;
  };
  return phones.map((p) => {
    if (p.kind === 'silence' || p.pad) return 0;
    // the bank's own prefix ("ja/a") wins over the frontend's (normalised) language id
    const id = find(phonemeLang(p.sym)) ?? find(p.lang);
    return Number.isFinite(Number(id)) ? Number(id) : 0;
  });
}

// ------------------------------------------------------------------ notes

/**
 * Note sequence for the pitch model, in model frames, summing exactly to seq.totalFrames.
 * A rest note covers the head (pad + lead-in), the tail, and every gap of at least `minGapFrames` between
 * notes (smaller gaps are absorbed by the previous note). Rest notes take the nearest real note's MIDI.
 * o.offsetOf(note) -> semitones added to a note's tone (voice Key Shift / Pitch Shift, note detune); rest notes
 * take the offset note they copy; o.defaultOffset is added to the MIDI 60 of a phrase without real notes.
 * @returns {{ midi: number[], rest: boolean[], dur: number[], glide: number[] }}
 */
export function buildNoteSequence(notes, seq, o = {}) {
  const frameMs = seq.frameMs;
  const T = seq.totalFrames;
  const head = seq.headFrames;
  const minGap = Number.isInteger(o.minGapFrames) ? o.minGapFrames : 2;
  const offsetOf = typeof o.offsetOf === 'function' ? o.offsetOf : null;
  const offset = (n) => {
    if (!offsetOf) return 0;
    const v = Number(offsetOf(n));
    return Number.isFinite(v) ? v : 0;
  };
  const items = (Array.isArray(notes) ? notes : [])
    .filter((n) => n && Number.isFinite(Number(n.startMs)) && Number.isFinite(Number(n.endMs)) && Number(n.endMs) > Number(n.startMs))
    .slice()
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const midi = [];
  const rest = [];
  const dur = [];
  const toF = (ms) => Math.min(T, Math.max(0, head + Math.round(ms / frameMs)));
  let cursor = 0;
  for (const n of items) {
    const s = Math.max(cursor, toF(n.startMs));
    const e = Math.max(s, toF(n.endMs));
    if (s >= T) break;
    const gap = s - cursor;
    if (midi.length === 0 || gap >= minGap) {
      midi.push(NaN);
      rest.push(true);
      dur.push(gap);
    } else if (gap > 0) {
      dur[dur.length - 1] += gap;
    }
    const r = isRestNote(n);
    const tone = Number(n.tone);
    midi.push(r || !Number.isFinite(tone) ? NaN : tone + offset(n));
    rest.push(r || !Number.isFinite(tone));
    dur.push(e - s);
    cursor = e;
  }
  if (midi.length === 0) {
    midi.push(NaN);
    rest.push(true);
    dur.push(0);
  }
  midi.push(NaN);
  rest.push(true);
  dur.push(Math.max(0, T - cursor));
  // exact sum
  let sum = dur.reduce((x, y) => x + y, 0);
  if (sum !== T) dur[dur.length - 1] = Math.max(0, dur[dur.length - 1] + T - sum);
  sum = dur.reduce((x, y) => x + y, 0);
  for (let k = dur.length - 1; sum > T && k >= 0; k--) {
    const cut = Math.min(dur[k], sum - T);
    dur[k] -= cut;
    sum -= cut;
  }
  // rest midi = nearest real note (60 when the phrase has none)
  const real = [];
  for (let i = 0; i < midi.length; i++) if (Number.isFinite(midi[i])) real.push(i);
  for (let i = 0; i < midi.length; i++) {
    if (Number.isFinite(midi[i])) continue;
    if (!real.length) {
      midi[i] = 60 + (Number.isFinite(Number(o.defaultOffset)) ? Number(o.defaultOffset) : 0);
      continue;
    }
    let best = real[0];
    for (const j of real) if (Math.abs(j - i) < Math.abs(best - i)) best = j;
    midi[i] = midi[best];
  }
  return { midi, rest, dur, glide: midi.map(() => 0) };
}

/** Per-frame step pitch (MIDI) of a note sequence (useful as a fallback / pitch-model initial value). */
export function noteStepPitch(noteSeq, T) {
  const out = new Float32Array(T);
  let f = 0;
  for (let i = 0; i < noteSeq.dur.length; i++) {
    for (let k = 0; k < noteSeq.dur[i] && f < T; k++) out[f++] = noteSeq.midi[i];
  }
  while (f < T) out[f++] = noteSeq.midi[noteSeq.midi.length - 1] ?? 60;
  return out;
}

// ------------------------------------------------------------------ curve resampling

/**
 * Resample a per-editor-frame array (frame i at i * editorFrameMs from the phrase start) onto model frames
 * (frame j at (j - headFrames) * frameMs). Linear interpolation; values beyond the ends extend the edge values
 * (the pads). Returns `def` everywhere when `arr` is empty / missing.
 */
export function editorToModel(arr, o) {
  const T = o.totalFrames;
  const out = new Float32Array(T);
  const def = Number.isFinite(o.def) ? o.def : 0;
  if (!arr || !arr.length) {
    out.fill(def);
    return out;
  }
  const ef = o.editorFrameMs > 0 ? o.editorFrameMs : EDITOR_FRAME_MS;
  const n = arr.length;
  for (let j = 0; j < T; j++) {
    const x = ((j - o.headFrames) * o.frameMs) / ef;
    let v;
    if (x <= 0) v = arr[0];
    else if (x >= n - 1) v = arr[n - 1];
    else {
      const k = Math.floor(x);
      const t = x - k;
      v = arr[k] + (arr[k + 1] - arr[k]) * t;
    }
    out[j] = Number.isFinite(v) ? v : def;
  }
  return out;
}

/** Inverse of editorToModel: model frames back onto nEditor editor frames (linear interpolation). */
export function modelToEditor(arr, o) {
  const n = Math.max(0, o.nEditorFrames | 0);
  const out = new Float32Array(n);
  if (!arr || !arr.length) return out;
  const ef = o.editorFrameMs > 0 ? o.editorFrameMs : EDITOR_FRAME_MS;
  const T = arr.length;
  for (let i = 0; i < n; i++) {
    const x = (i * ef) / o.frameMs + o.headFrames;
    if (x <= 0) out[i] = arr[0];
    else if (x >= T - 1) out[i] = arr[T - 1];
    else {
      const k = Math.floor(x);
      out[i] = arr[k] + (arr[k + 1] - arr[k]) * (x - k);
    }
  }
  return out;
}

/**
 * Fill unvoiced (<= 0 / NaN) f0 frames: interpolate between voiced neighbours in the log domain, extend the
 * edges, and use `fallbackHz` when nothing is voiced. Returns a new array.
 */
export function fillUnvoiced(f0, fallbackHz = 261.63) {
  const n = f0 ? f0.length : 0;
  const out = new Float32Array(n);
  let prev = -1;
  for (let i = 0; i < n; i++) {
    const v = f0[i];
    if (v > 0 && Number.isFinite(v)) {
      if (prev < 0) for (let k = 0; k < i; k++) out[k] = v;
      else if (i - prev > 1) {
        const a = Math.log(out[prev]);
        const b = Math.log(v);
        for (let k = prev + 1; k < i; k++) out[k] = Math.exp(a + ((b - a) * (k - prev)) / (i - prev));
      }
      out[i] = v;
      prev = i;
    }
  }
  if (prev < 0) out.fill(fallbackHz > 0 ? fallbackHz : 261.63);
  else for (let k = prev + 1; k < n; k++) out[k] = out[prev];
  return out;
}

/** Moving-average smoothing (radius r frames) of a Float32Array, returning a new array. */
export function smooth(arr, r) {
  const n = arr.length;
  if (!(r > 0) || n < 3) return Float32Array.from(arr);
  const out = new Float32Array(n);
  let acc = 0;
  let cnt = 0;
  let lo = 0;
  let hi = -1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - r);
    const b = Math.min(n - 1, i + r);
    while (hi < b) {
      hi++;
      acc += arr[hi];
      cnt++;
    }
    while (lo < a) {
      acc -= arr[lo];
      lo++;
      cnt--;
    }
    out[i] = acc / cnt;
  }
  return out;
}

// ------------------------------------------------------------------ vibrato (explicit, OpenUtau semantics)

/** OpenUtau UVibrato.Evaluate: cents at posMs within a note of durMs. */
export function vibratoCents(vib, posMs, durMs) {
  if (!vib || !(durMs > 0)) return 0;
  const len = Number(vib.length) / 100;
  const period = Number(vib.period);
  const depth = Number(vib.depth) || 0;
  if (!(len > 0) || !(period > 0) || !depth) return 0;
  const nPos = posMs / durMs;
  const nStart = 1 - Math.min(1, len);
  if (nPos < nStart || nPos > 1) return 0;
  const t = (nPos - nStart) / (period / durMs) + (Number(vib.shift) || 0) / 100;
  let y = Math.sin(2 * Math.PI * t) * depth + (depth / 100) * (Number(vib.drift) || 0);
  const nIn = (Math.min(1, len) * (Number(vib.in) || 0)) / 100;
  const nOut = (Math.min(1, len) * (Number(vib.out) || 0)) / 100;
  if (nIn > 0 && nPos < nStart + nIn) y *= (nPos - nStart) / nIn;
  if (nOut > 0 && nPos > 1 - nOut) y *= (1 - nPos) / nOut;
  return y;
}

/**
 * Cents to add on model frames for notes that carry an explicit vibrato ({ length > 0, period, depth, ... }),
 * scaled by the optional vibe curve (% per editor frame). Returns null when no note has one.
 */
export function explicitVibrato(notes, seq, vibeCurve = null, editorFrameMs = EDITOR_FRAME_MS) {
  const list = (Array.isArray(notes) ? notes : []).filter((n) => n && n.vibrato && Number(n.vibrato.length) > 0 && Number(n.vibrato.depth) > 0);
  if (!list.length) return null;
  const T = seq.totalFrames;
  const out = new Float32Array(T);
  for (const n of list) {
    const s = Number(n.startMs);
    const e = Number(n.endMs);
    if (!(e > s)) continue;
    const d = e - s;
    const j0 = Math.max(0, seq.headFrames + Math.floor(s / seq.frameMs));
    const j1 = Math.min(T - 1, seq.headFrames + Math.ceil(e / seq.frameMs));
    for (let j = j0; j <= j1; j++) {
      const ms = (j - seq.headFrames) * seq.frameMs;
      if (ms < s || ms > e) continue;
      let c = vibratoCents(n.vibrato, ms - s, d);
      if (vibeCurve && vibeCurve.length) {
        const k = Math.min(vibeCurve.length - 1, Math.max(0, Math.round(ms / editorFrameMs)));
        const v = Number(vibeCurve[k]);
        if (Number.isFinite(v)) c *= v / 100;
      }
      out[j] += c;
    }
  }
  return out;
}

// ------------------------------------------------------------------ speakers / vocal modes

const norm = (s) => String(s ?? '').trim().toLowerCase();

function speakerIndex(speakers, key) {
  const k = norm(key);
  if (!k) return -1;
  for (let i = 0; i < speakers.length; i++) {
    const s = speakers[i] || {};
    if (norm(s.id) === k || norm(s.name) === k || (s.color && norm(s.color) === k) || norm(s.suffix) === k) return i;
  }
  if (/^\d+$/.test(k)) {
    const i = Number(k);
    if (i >= 0 && i < speakers.length) return i;
  }
  return -1;
}

/**
 * Global speaker weights (normalized, sum 1) from voice.modes ({ [speakerId]: 0..100 }), with the same rules
 * as dsfs.speakerMix (used by the frontend's duration model): a speaker without a weight in voice.modes takes
 * its bank mode default (bank.modes[].default), else 100 for the first speaker and 0 for the others. Mode keys
 * that are not speaker ids are matched against speaker names / colours too.
 * @param {Array} speakers  ds.speakers
 * @param {object} voice    VoiceSettings
 * @param {Array} [bankModes]  bank.modes ([{ id, default }])
 */
export function globalSpeakerWeights(speakers, voice, bankModes = null) {
  const n = Array.isArray(speakers) ? speakers.length : 0;
  const w = new Float32Array(n);
  if (!n) return w;
  const modes = voice && typeof voice.modes === 'object' && voice.modes ? voice.modes : {};
  const given = new Array(n).fill(undefined);
  for (const [key, val] of Object.entries(modes)) {
    const v = Number(val);
    if (!Number.isFinite(v)) continue;
    let i = speakers.findIndex((s) => s && s.id === key);
    if (i < 0) i = speakerIndex(speakers, key);
    if (i >= 0) given[i] = (given[i] || 0) + v;
  }
  const defs = new Map((Array.isArray(bankModes) ? bankModes : []).filter(Boolean).map((m) => [m.id, Number(m.default) || 0]));
  let total = 0;
  for (let i = 0; i < n; i++) {
    const id = speakers[i]?.id;
    const v = given[i] !== undefined ? given[i] : defs.has(id) ? defs.get(id) : i === 0 ? 100 : 0;
    w[i] = v > 0 ? v : 0;
    total += w[i];
  }
  if (!(total > 0)) {
    w.fill(0);
    w[0] = 1;
    return w;
  }
  for (let i = 0; i < n; i++) w[i] /= total;
  return w;
}

/**
 * Per-frame speaker weights: [speaker][frame] (Float32Array each, null for unused speakers). Notes whose clr
 * (voice colour) names a speaker use that speaker over their phones; transitions are smoothed over
 * `smoothFrames` frames. Returns { weights, used: number[] }.
 * `curves` (optional, model frames, one entry per speaker, null = none):
 *   mode   vocal-mode automation ('mode:<speaker id>' lanes, 0..150): replaces that speaker's global weight
 *          (voice.modes) frame by frame; the other speakers keep theirs; normalised. Notes with a clr win.
 *   color  OpenUtau voice-colour curves ('cl01', 'cl02' … = speaker 1, 2 …, 0..100): where any of them is
 *          above 0, the weights are those curves (normalised), overriding everything else.
 */
export function speakerWeights(speakers, voice, seq, notes, smoothFrames = 3, bankModes = null, curves = null) {
  const n = Array.isArray(speakers) ? speakers.length : 0;
  const T = seq.totalFrames;
  const base = globalSpeakerWeights(speakers, voice, bankModes);
  const modeC = Array.isArray(curves?.mode) && curves.mode.some(Boolean) ? curves.mode : null;
  const colorC = Array.isArray(curves?.color) && curves.color.some(Boolean) ? curves.color : null;
  const noteSpk = new Map();
  for (const note of Array.isArray(notes) ? notes : []) {
    const clr = note?.clr;
    if (!clr) continue;
    const i = speakerIndex(speakers, clr);
    if (i >= 0) noteSpk.set(note.index, i);
  }
  // global mix of a frame (mode automation applied)
  const raw = new Float32Array(n);
  let globalRaw = null;
  if (modeC) {
    const modes = voice && typeof voice.modes === 'object' && voice.modes ? voice.modes : {};
    const defs = new Map((Array.isArray(bankModes) ? bankModes : []).filter(Boolean).map((m) => [m.id, Number(m.default) || 0]));
    globalRaw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const id = speakers[i]?.id;
      const g = Number(modes[id]);
      globalRaw[i] = Number.isFinite(g) ? Math.max(0, g) : defs.has(id) ? Math.max(0, defs.get(id)) : i === 0 ? 100 : 0;
    }
  }
  const mixAt = (f, out) => {
    if (!modeC) {
      out.set(base);
      return;
    }
    let s = 0;
    for (let i = 0; i < n; i++) {
      const c = modeC[i];
      const v = c && c.length ? Number(c[Math.min(f, c.length - 1)]) : globalRaw[i];
      raw[i] = Number.isFinite(v) && v > 0 ? v : 0;
      s += raw[i];
    }
    if (s > 0) for (let i = 0; i < n; i++) out[i] = raw[i] / s;
    else out.set(base);
  };
  const weights = new Array(n).fill(null);
  if (!noteSpk.size && !modeC) {
    for (let i = 0; i < n; i++) if (base[i] > 0) weights[i] = new Float32Array(T).fill(base[i]);
  } else {
    for (let i = 0; i < n; i++) weights[i] = new Float32Array(T);
    const mix = new Float32Array(n);
    const owner = new Int32Array(T).fill(-1);
    for (const p of seq.phones) {
      const spk = noteSpk.has(p.noteIndex) ? noteSpk.get(p.noteIndex) : -1;
      for (let f = p.start; f < p.start + p.frames && f < T; f++) owner[f] = spk;
    }
    // per frame owner: the note's speaker over its phones, otherwise the global (automated) mix
    for (let f = 0; f < T; f++) {
      const spk = owner[f];
      if (spk >= 0) weights[spk][f] = 1;
      else {
        mixAt(f, mix);
        for (let i = 0; i < n; i++) weights[i][f] = mix[i];
      }
    }
    for (let i = 0; i < n; i++) {
      let any = false;
      for (let f = 0; f < T; f++) if (weights[i][f] > 0) { any = true; break; }
      weights[i] = any ? (noteSpk.size ? smooth(weights[i], smoothFrames) : weights[i]) : null;
    }
  }
  if (colorC) {
    for (let f = 0; f < T; f++) {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const c = colorC[i];
        const v = c && c.length ? Number(c[Math.min(f, c.length - 1)]) : 0;
        raw[i] = Number.isFinite(v) && v > 0 ? v : 0;
        s += raw[i];
      }
      if (!(s > 0)) continue;
      for (let i = 0; i < n; i++) {
        if (!weights[i]) {
          if (!(raw[i] > 0)) continue;
          weights[i] = new Float32Array(T);
        }
        weights[i][f] = raw[i] / s;
      }
    }
  }
  const used = [];
  for (let i = 0; i < n; i++) if (weights[i]) used.push(i);
  return { weights, used };
}

/**
 * Mix speaker embeddings per frame: out[f*H + h] = sum_k w_k[f] * e_k[h].
 * @param {Array<Float32Array|null>} embeds  per speaker (null = missing)
 * @param {{ weights: Array<Float32Array|null> }} sw
 * @param {number} T  frames
 * @param {number} H  hidden size
 * @param {number[]} [index]  optional frame index map (e.g. one frame per phoneme); defaults to identity
 */
export function mixSpeakerEmbeds(embeds, sw, T, H, index = null) {
  const out = new Float32Array(T * H);
  for (let k = 0; k < sw.weights.length; k++) {
    const w = sw.weights[k];
    const e = embeds[k];
    if (!w || !e) continue;
    const len = Math.min(H, e.length);
    for (let f = 0; f < T; f++) {
      const wf = w[index ? index[f] : f];
      if (!(wf > 0)) continue;
      const o = f * H;
      for (let h = 0; h < len; h++) out[o + h] += wf * e[h];
    }
  }
  return out;
}

/** Expand per-phone values to frames. */
export function phonesToFrames(seq, valueOf) {
  const out = new Float32Array(seq.totalFrames);
  for (const p of seq.phones) {
    const v = valueOf(p);
    for (let f = p.start; f < p.start + p.frames && f < out.length; f++) out[f] = v;
  }
  return out;
}

// ------------------------------------------------------------------ chunking (very long phrases)

/**
 * The part of a phone sequence covering model frames [start, end): phones clipped to the range, frames
 * re-based to the chunk start. Arrays for the chunk are the full arrays' [start, end) slices.
 */
export function sliceSequence(seq, start, end) {
  const phones = [];
  for (const p of seq.phones) {
    const a = Math.max(start, p.start);
    const b = Math.min(end, p.start + p.frames);
    if (b <= a) continue;
    phones.push({ ...p, start: a - start, frames: b - a });
  }
  return { phones, headFrames: seq.headFrames - start, tailFrames: 0, phraseFrames: end - start, totalFrames: end - start, frameMs: seq.frameMs };
}

/**
 * Cut-point preference per frame for chunking the acoustic model: the middle of silences / breaths scores
 * highest, vowel onsets next, anything else 0.
 */
export function cutScores(seq) {
  const s = new Float32Array(seq.totalFrames);
  for (const p of seq.phones) {
    if (p.kind === 'silence' || p.kind === 'breath') {
      const half = p.frames / 2;
      for (let f = 0; f < p.frames; f++) s[p.start + f] = 2 + (half - Math.abs(f + 0.5 - half)) / Math.max(1, half);
    } else if (p.kind === 'vowel' && p.start < s.length) {
      s[p.start] = Math.max(s[p.start], 1);
    }
  }
  return s;
}
