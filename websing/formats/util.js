// (1.1.10) websing: copied from Cantora src/formats/util.js
// Shared helpers for the format converters (pure, no DOM).
import { createProject, fittedPartDuration, isRestLyric, isExtensionLyric, DEFAULT_BANK_ID, TRACK_COLORS } from '../core/model.js';
import * as model from '../core/model.js';
import { id as newId } from '../core/util.js';

export { isRestLyric, isExtensionLyric };

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Track volume range (dB) every UI can show: core's TRACK_VOLUME_MIN / MAX when it defines them, else OpenUtau's
 * fader range -24..+12 (the arrangement header and the mixer use the same fallback). Importers clamp to it.
 */
export const TRACK_VOLUME_MIN = Number.isFinite(model.TRACK_VOLUME_MIN) ? model.TRACK_VOLUME_MIN : -24;
export const TRACK_VOLUME_MAX = Number.isFinite(model.TRACK_VOLUME_MAX) ? model.TRACK_VOLUME_MAX : 12;
/** An imported track volume (dB) clamped to the shared track-volume range. */
export function trackVolume(db) {
  const v = Number(db);
  return clamp(Number.isFinite(v) ? v : 0, TRACK_VOLUME_MIN, TRACK_VOLUME_MAX);
}
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Number or fallback (accepts numeric strings). */
export function num(v, fallback = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}
/** Round to a number of decimals (removes float noise like 0.30000000000000004). */
export function roundTo(v, digits = 6) {
  const f = 10 ** digits;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function basename(path) {
  const s = String(path || '').replace(/\\/g, '/');
  return s.slice(s.lastIndexOf('/') + 1);
}
export function stripExt(name) {
  const b = basename(name);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(0, i) : b;
}
export function extOf(name) {
  const b = basename(name).toLowerCase();
  const i = b.lastIndexOf('.');
  return i >= 0 ? b.slice(i + 1) : '';
}
/** Make a string safe as a file name. */
export function safeFileName(name, fallback = 'Untitled') {
  const s = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120);
  return s || fallback;
}

export function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A fresh project without the default track (importers fill tracks themselves). */
export function emptyProject(name = 'Untitled') {
  const p = createProject({ name });
  p.tracks = [];
  return p;
}

export function trackColor(index) {
  return TRACK_COLORS[((index % TRACK_COLORS.length) + TRACK_COLORS.length) % TRACK_COLORS.length];
}

/** Sort a voice part's notes and make its duration cover them. */
export function finishPart(part, minimum = 0) {
  part.notes.sort((a, b) => a.position - b.position || a.tone - b.tone);
  part.duration = Math.max(1, fittedPartDuration({ ...part, duration: Math.max(part.duration || 0, minimum) }));
  return part;
}

/** Assign new ids to every track / part / note (used before merging imported tracks into a project). */
export function reIdTracks(tracks) {
  for (const t of tracks) {
    t.id = newId('t');
    for (const p of t.parts || []) {
      p.id = newId('p');
      for (const n of p.notes || []) n.id = newId('n');
    }
  }
  return tracks;
}

// ---- colors ----

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}
/** Nearest key of a { name: hex } palette to a hex color. */
export function nearestColorName(hex, palette, fallback) {
  const rgb = hexToRgb(hex);
  if (!rgb) return fallback;
  let best = fallback;
  let bestD = Infinity;
  for (const [name, h] of Object.entries(palette)) {
    const c = hexToRgb(h);
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

// ---- voicebank / language heuristics ----

const normName = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[\s_\-.()[\]{}'"`~!@#$%^&*+=,;:|\\/<>?]+/g, '');

/**
 * Find the voicebank that best matches a singer / database / folder name.
 * voices: VoiceBank[] (app.voices.list()). Returns a bank id or null.
 */
export function matchBank(query, voices) {
  if (!query || !Array.isArray(voices) || !voices.length) return null;
  const raw = String(query).trim();
  const q = normName(raw);
  if (!q) return null;
  const folder = normName(basename(raw.replace(/[\\/]+$/, '')));
  let best = null;
  let bestScore = 0;
  for (const v of voices) {
    if (!v || !v.id) continue;
    const vid = String(v.id);
    const tail = vid.includes(':') ? vid.slice(vid.indexOf(':') + 1) : vid;
    const names = [v.name, v.utau?.name, v.utau?.folder, v.folder, tail, ...(Array.isArray(v.aliases) ? v.aliases : [])].filter(Boolean).map(normName);
    let score = 0;
    if (vid === raw) score = 100;
    else if (names.includes(q)) score = 90;
    else if (folder && names.includes(folder)) score = 85;
    else {
      for (const n of names) {
        if (n.length >= 3 && q.length >= 3 && (n.includes(q) || q.includes(n))) score = Math.max(score, 40 + Math.min(n.length, q.length));
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = vid;
    }
  }
  return bestScore >= 43 ? best : null;
}

/**
 * Resolve the bank id for an imported track: match by name, else options.defaultBankId, else DEFAULT_BANK_ID ('' =
 * automatic: the app gives the track the default voicebank of its language, src/synth/voices/defaults.js).
 */
export function resolveBankId(query, options = {}) {
  return matchBank(query, options.voices) || options.defaultBankId || DEFAULT_BANK_ID;
}

const LANG_PATTERNS = [
  [/cantonese|\byue\b/i, 'yue'],
  [/japan|\bjpn?\b|\bja\b|romaji|kana|jpvcv|jpcv/i, 'ja'],
  [/english|arpa|\beng?\b|\ben\b/i, 'en'],
  [/mandarin|chinese|\bzho?\b|\bcmn\b|pinyin/i, 'zh'],
  [/korean|\bkor?\b|hangul/i, 'ko'],
  [/spanish|espa|\bspa\b|\bes\b/i, 'es'],
  [/italian|\bita?\b/i, 'it'],
  [/french|\bfra?\b|\bfr\b/i, 'fr'],
  [/german|\bdeu?\b|\bger\b/i, 'de'],
  [/portug|\bpt\b|\bpor\b/i, 'pt'],
  [/russian|\bru\b|\brus\b/i, 'ru'],
  [/vietnam|\bvi\b|\bvie\b/i, 'vi'],
  [/polish|\bpl\b/i, 'pl'],
  [/turkish|türk|\btr\b|\btur\b/i, 'tr'],
  [/filipino|tagalog|\bfil\b|\btl\b|\btgl\b/i, 'tl'],
  [/thai\b|\bth\b/i, 'th'],
];

/**
 * Guess a Cantora language id from free text (phonemizer class name, SV database language, …).
 * allowed: optional list of language ids the app supports; others map to 'auto'.
 */
export function languageFromText(text, allowed) {
  const s = String(text || '').replace(/([a-z])([A-Z])/g, '$1 $2');
  if (!s.trim()) return 'auto';
  for (const [re, lang] of LANG_PATTERNS) {
    if (re.test(s)) {
      if (Array.isArray(allowed) && allowed.length && !allowed.includes(lang)) return 'auto';
      return lang;
    }
  }
  return 'auto';
}

// ---- curves ----

/** Sort by x, merge duplicate xs (last wins), drop non-finite values. */
export function cleanCurve(xs, ys) {
  const pts = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const x = Number(xs[i]);
    const y = Number(ys[i]);
    if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y, i]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const ox = [];
  const oy = [];
  for (const [x, y] of pts) {
    if (ox.length && ox[ox.length - 1] === x) oy[oy.length - 1] = y;
    else {
      ox.push(x);
      oy.push(y);
    }
  }
  return { xs: ox, ys: oy };
}

/**
 * Ramer–Douglas–Peucker simplification of a polyline (keeps endpoints). tol in y units.
 * Collinear and near-collinear samples are removed so dense resampled curves stay compact.
 */
export function simplifyCurve(xs, ys, tol) {
  const n = xs.length;
  if (n <= 2 || !(tol > 0)) return { xs: xs.slice(), ys: ys.slice() };
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const x0 = xs[a];
    const y0 = ys[a];
    const dx = xs[b] - x0;
    const dy = ys[b] - y0;
    let worst = -1;
    let worstD = tol;
    for (let i = a + 1; i < b; i++) {
      const t = dx === 0 ? 0 : (xs[i] - x0) / dx;
      const d = Math.abs(ys[i] - (y0 + dy * t));
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const ox = [];
  const oy = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) {
      ox.push(xs[i]);
      oy.push(ys[i]);
    }
  }
  return { xs: ox, ys: oy };
}

/**
 * Convert step-held events [{x, v}] (value holds until the next event) into linear curve points:
 * a hold point is inserted `hold` ticks before each change (OpenUtau does the same for VSQX).
 */
export function stepsToLinear(events, hold = 5) {
  const xs = [];
  const ys = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (i > 0) {
      const prev = events[i - 1];
      if (prev.v !== e.v && e.x - hold > prev.x) {
        xs.push(e.x - hold);
        ys.push(prev.v);
      }
    }
    xs.push(e.x);
    ys.push(e.v);
  }
  return cleanCurve(xs, ys);
}

// ---- notes ----

/**
 * All voice-part notes of a track at absolute ticks, sorted, made monophonic (an earlier note is cut
 * where the next one starts). Rest-lyric notes are dropped unless keepRests.
 * stats: optional object; its `dropped` (notes that start together with a kept one, or that nothing is left of
 * after the cut) and `shortened` (notes cut at the next start) counts are increased, so exports can warn.
 * Returns [{ start, end, note, part }].
 */
export function trackNotesAbsolute(track, { keepRests = false, keepMuted = false, minLength = 1, stats = null } = {}) {
  const list = [];
  for (const part of track?.parts || []) {
    if (part.type !== 'voice') continue;
    if (part.mute && !keepMuted) continue; // muted parts / notes are not sung (Synthesizer V 2 mute)
    for (const n of part.notes || []) {
      if (!keepRests && isRestLyric(n.lyric)) continue; // R / r / sil / empty lyric = rest
      if (n.mute && !keepMuted) continue;
      const start = Math.round(part.position + n.position);
      const end = Math.round(part.position + n.position + n.duration);
      if (end - start < minLength) continue;
      list.push({ start, end, note: n, part });
    }
  }
  list.sort((a, b) => a.start - b.start || b.note.tone - a.note.tone);
  const out = [];
  const cut = new Set();
  let dropped = 0;
  for (const e of list) {
    const prev = out[out.length - 1];
    if (prev && e.start === prev.start) {
      dropped++; // chord: keep the first (highest) note
      continue;
    }
    if (prev && prev.end > e.start) {
      prev.end = e.start;
      cut.add(prev);
    }
    out.push(e);
  }
  const kept = out.filter((e) => e.end - e.start >= minLength);
  if (stats && typeof stats === 'object') {
    let shortened = 0;
    for (const e of cut) {
      if (e.end - e.start >= minLength) shortened++;
      else dropped++; // nothing usable left after the cut
    }
    stats.dropped = (Number(stats.dropped) || 0) + dropped;
    stats.shortened = (Number(stats.shortened) || 0) + shortened;
  }
  return kept;
}

/**
 * Warning for an export that keeps one melody per track (trackNotesAbsolute stats), or null when no note was
 * left out or shortened. who: e.g. 'UTAU', 'the MIDI export'.
 */
export function overlapWarning(stats, who = 'this format') {
  const d = Math.max(0, Math.round(Number(stats?.dropped) || 0));
  const s = Math.max(0, Math.round(Number(stats?.shortened) || 0));
  if (!d && !s) return null;
  const was = (n) => (n === 1 ? 'was' : 'were');
  const notes = (n) => `${n} overlapping note${n === 1 ? '' : 's'}`;
  let text;
  if (d && s) text = `${notes(d)} ${was(d)} left out and ${s} ${was(s)} shortened`;
  else if (d) text = `${notes(d)} ${was(d)} left out`;
  else text = `${notes(s)} ${was(s)} shortened`;
  return `${text}, because ${who} stores one melody per track.`;
}

const TRANSPOSE_KEYS = new Set(['transposeSemitones', 'transposeCents']);
const RANGES = model.VOICE_RANGES || { transposeSemitones: [-12, 12], transposeCents: [-50, 50] };

/**
 * Key Shift (whole semitones) and Pitch Shift (cents) a part sings with: the track voice with the part's group
 * voice on top (core effectiveVoice), clamped like the renderer (render/pitch.js voiceTuningCents).
 */
export function voiceTranspose(track, part = null) {
  const v = typeof model.effectiveVoice === 'function' ? model.effectiveVoice(track, part) : { ...(track?.voice || {}), ...(part?.voice || {}) };
  const [sLo, sHi] = RANGES.transposeSemitones || [-12, 12];
  const [cLo, cHi] = RANGES.transposeCents || [-50, 50];
  const st = Number(v?.transposeSemitones);
  const ct = Number(v?.transposeCents);
  return {
    semitones: Number.isFinite(st) ? Math.round(clamp(st, sLo, sHi)) : 0,
    cents: Number.isFinite(ct) ? roundTo(clamp(ct, cLo, cHi), 3) : 0,
  };
}

/**
 * Bakes the Key Shift / Pitch Shift into exported notes for formats without a track transpose. Call add() for
 * each written note (returns { tone, cents } with the tone clamped to 0..127), then report(options, who) once.
 */
export function transposeBaker() {
  const shifts = new Map(); // track -> { semitones:Set, cents:Set }
  let clamped = 0;
  return {
    add(track, part, tone) {
      const { semitones, cents } = voiceTranspose(track, part);
      if (semitones || cents) {
        if (!shifts.has(track)) shifts.set(track, { semitones: new Set(), cents: new Set() });
        const s = shifts.get(track);
        if (semitones) s.semitones.add(semitones);
        if (cents) s.cents.add(cents);
      }
      const raw = Math.round(Number(tone) || 0) + semitones;
      const t = clamp(raw, 0, 127);
      if (t !== raw) clamped++;
      return { tone: t, cents };
    },
    report(options, who = 'this format', { cents: centsOk = true } = {}) {
      const sign = (v) => (v > 0 ? `+${v}` : String(v));
      for (const [track, s] of shifts) {
        const name = track?.name ? ` of track "${track.name}"` : '';
        if (s.semitones.size) warn(options, `Key Shift${name} (${[...s.semitones].map(sign).join(' / ')}) was applied to the notes, because ${who} has no track transpose.`);
        if (s.cents.size) {
          const list = [...s.cents].map(sign).join(' / ');
          warn(options, centsOk
            ? `Pitch Shift${name} (${list} cents) was added to the note tuning, because ${who} has no track transpose.`
            : `Pitch Shift${name} (${list} cents) was not exported: ${who} cannot store it.`);
        }
      }
      if (clamped) warn(options, `${clamped} note${clamped === 1 ? '' : 's'} went outside the MIDI note range after the Key Shift and ${clamped === 1 ? 'was' : 'were'} kept at the nearest note.`);
    },
  };
}

/** True when a part has its own voice settings (Synthesizer V group voice) beyond a Key Shift / Pitch Shift. */
export function hasGroupVoice(part) {
  const v = part?.voice;
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).some((k) => !TRANSPOSE_KEYS.has(k) && v[k] !== undefined);
}

/**
 * Warnings for voice-part data a format cannot store: Synthesizer V smart pitch controls and group voices.
 * tracks: the exported tracks (default: all). who: the program name (e.g. 'OpenUtau').
 */
export function warnVoicePartLosses(project, options, who, tracks = null) {
  let controls = 0;
  let voices = 0;
  for (const t of tracks || project?.tracks || []) {
    for (const p of t?.parts || []) {
      if (p?.type !== 'voice' || p.mute) continue;
      if (Array.isArray(p.pitchControls) && p.pitchControls.length) controls++;
      if (hasGroupVoice(p)) voices++;
    }
  }
  if (controls) warn(options, `${controls} part${controls === 1 ? ' has' : 's have'} Synthesizer V smart pitch controls that ${who} cannot store.`);
  if (voices) warn(options, `${voices} part${voices === 1 ? ' uses its' : 's use their'} own voice settings (group voice); ${who} uses the track voice.`);
}

/** True for a UTAU voicebank (preinstalled 'utau:' ids, and user-installed banks of kind 'utau'). */
export function isUtauBank(bankId, bank = null) {
  return String(bankId ?? '').startsWith('utau:') || bank?.kind === 'utau' || !!(bank && bank.utau && typeof bank.utau === 'object');
}

/**
 * Muted voice parts and muted notes (in unmuted parts) of a project, or of one track: { parts, notes }.
 * Formats without a mute flag leave them out of the file, so exports warn about them.
 */
export function mutedCounts(project, track = null) {
  let parts = 0;
  let notes = 0;
  for (const t of track ? [track] : project?.tracks || []) {
    for (const p of t?.parts || []) {
      if (p.type !== 'voice') continue;
      if (p.mute) {
        if (p.notes?.length) parts++;
        continue;
      }
      for (const n of p.notes || []) if (n.mute && !isRestLyric(n.lyric)) notes++;
    }
  }
  return { parts, notes };
}

/** Warning for an export to a format that cannot store muted notes / parts (null when nothing is muted). */
export function mutedWarning(counts, who = 'this format') {
  const bits = [];
  if (counts.notes) bits.push(`${counts.notes} muted note${counts.notes === 1 ? '' : 's'}`);
  if (counts.parts) bits.push(`${counts.parts} muted part${counts.parts === 1 ? '' : 's'}`);
  if (!bits.length) return null;
  const n = counts.notes + counts.parts;
  const text = `${bits.join(' and ')} ${n === 1 ? 'was' : 'were'} left out because ${who} cannot store muted notes or parts.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Tracks that contain at least one voice part. */
export function voiceTracks(project) {
  return (project.tracks || []).filter((t) => (t.parts || []).some((p) => p.type === 'voice'));
}

/** Pick the track to export as a single-track format: by id, by index, the first with notes. */
export function pickTrack(project, which) {
  const tracks = project.tracks || [];
  if (typeof which === 'string') {
    const t = tracks.find((x) => x.id === which);
    if (t) return t;
  }
  if (typeof which === 'number' && tracks[which]) return tracks[which];
  return tracks.find((t) => (t.parts || []).some((p) => p.type === 'voice' && p.notes?.length)) || voiceTracks(project)[0] || tracks[0] || null;
}

/** The VoiceBank a track sings with (options.voices), falling back to options.defaultBankId; null when unknown. */
export function bankFor(track, options = {}) {
  const voices = Array.isArray(options.voices) ? options.voices : [];
  if (!voices.length) return null;
  const id = track?.voice?.bankId;
  return voices.find((v) => v && v.id === id) || (options.defaultBankId ? voices.find((v) => v && v.id === options.defaultBankId) : null) || null;
}

/**
 * True when a note's pitch points are absent or the OpenUtau default portamento (two ease in-out points at
 * x = -40 / +40 ms that end on the note pitch). The first y does not matter when it snaps to the previous note.
 */
export function hasDefaultPitchPoints(note) {
  const pts = note?.pitch?.points;
  if (!Array.isArray(pts) || !pts.length) return true;
  if (pts.length !== 2) return false;
  const [a, b] = [...pts].sort((p, q) => num(p?.x, 0) - num(q?.x, 0));
  const shapeOk = (p) => !p?.shape || p.shape === 'io' || p.shape === 'sp'; // 'sp' (Smooth) is the io curve
  const firstY = note.pitch.snapFirst !== false ? 0 : num(a?.y, 0);
  return num(a?.x, 0) === -40 && num(b?.x, 0) === 40 && firstY === 0 && num(b?.y, 0) === 0 && shapeOk(a) && shapeOk(b);
}

export function warn(options, message) {
  if (options && Array.isArray(options.warnings) && !options.warnings.includes(message)) options.warnings.push(message);
}

// ---- base64 (embedded binary data in JSON project files) ----

/** Base64 text of bytes (Uint8Array / ArrayBuffer / view). */
export function bytesToBase64(data) {
  const b = data instanceof Uint8Array ? data : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data || 0);
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < b.length; i += CHUNK) out += btoa(String.fromCharCode.apply(null, b.subarray(i, i + CHUNK)));
  return out;
}

/** Bytes of base64 text (whitespace ignored). Throws on invalid input. */
export function base64ToBytes(text) {
  const s = String(text || '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('invalid base64 data');
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    const buf = Buffer.from(s, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Flat JSON-ish deep copy for plain data. */
export function plainCopy(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}
