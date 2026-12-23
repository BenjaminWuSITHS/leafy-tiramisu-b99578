/* Multi Audio Player — the vocal editor's menu bar and transport (1.1.1, studio round, helper "top"): window.MAPVocalTop.
   Synthesizer V Studio 2 has, over its Arrangement and piano roll, a menu bar (File, Edit, View, Modify, Auto-Process,
   Project, Transport, Scripts, Help) and under it the transport (Play, Stop, Record, Seek to the Beginning / End, Loop,
   the time signature, the tempo, the metronome, the time, Reset Playhead When Pausing). The user asked for both
   (v129-notes/briefs/studio-round.md; how they look: sv2-ref/menu-*.jpg, transport.jpg). They are two heads of the
   editor (vocaleditui.js registerHead: the menu bar order 10, the transport order 20, both across the whole editor) and
   are only there in Edit mode.
   - Every menu has Studio 2's items, section headings, separators, submenus, check marks and shortcut texts. An item
     does the real thing where this app can: the editor's own commands (MAPVocalUI.run / can), the commands other files
     register (the Arrangement's setTempo, setMeter, tempoLanes, newTrack, goToTrack, trackMute, trackSolo; the
     singer's AI retakes; the phonemes' resets — run when registered, MAPVocalUI.has), the page's own (open files, Save
     the project, Import tracks…, Save the mix…, the saved projects as Open Recent) and what this file does itself:
     the Scripts menu's note scripts as plain editor changes (one undo step each: Merge / Split / Scale Selected Notes,
     Randomize Parameters, Remove Short Silences, Silence Skipping Play, Play with Smooth Page Turning), Reset Detuned
     Notes, Smart Quantization…, Loop Over Selected Notes, Seek to Measure…. What can't be done here is grayed with one
     short line saying why (its title).
   - The transport: Play / Pause (the page's MAPVocalHost.toggle), Stop (stops and goes back to where it started
     playing — to the song's start when Settings → Playback → When playback stops says so), Record (notes from a MIDI
     keyboard, Web MIDI), Seek to the Beginning / End, Loop (the page's Loop a section), the time signature and the tempo
     at the playhead (click to type; the tempo also by dragging up or down — setMeter / setTempo), the metronome (a click
     made here with WebAudio on every beat while playing, the bar's first one higher), the time (click: bars and beats)
     and Reset Playhead When Pausing (Settings → Playback → When playback stops: "Back where it started"
     or "Stay where it stopped").
   - Studio 2's keys that the editor has no use for already: Ctrl+N / O / Shift+S / Shift+I, Alt+M, Numpad * (Record),
     Alt+T / Shift+Alt+T (AI retakes). Space, Ctrl+S, Alt+L, Ctrl+Space, Ctrl+End and the arrows stay the editor's and
     the page's (Ctrl+Space and Ctrl+End are run here: registerCommand 'stop' / 'seekEnd').
   For other files: MAPVocalTop.check(id, fn) — a menu item's check mark (fn() → bool) for a command of yours that is a
   switch (e.g. 'tempoLanes', 'syncParams'); MAPVocalTop.open(name) / close(); .pure (the plain parts, for the tests).
   One file for the page and for Node (module.exports: the tests run its plain parts). */
(function () {
'use strict';

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
const tpqOf = part => (part && part.tpq > 0 ? part.tpq : 480);
/* The tempo map (part: { tpq, tempo: [{ tick, bpm }] }), kept with the list it was made of. */
const TMC = typeof WeakMap === 'function' ? new WeakMap() : null;
function tmap(part) {
  const src = part && Array.isArray(part.tempo) ? part.tempo : null, tpq = tpqOf(part);
  const was = src && TMC ? TMC.get(src) : null;
  if (was && was.tpq === tpq && was.n === src.length) return was;
  const T = (src || []).filter(t => t && t.bpm > 0 && isFinite(t.bpm) && t.tick >= 0).map(t => ({ tick: +t.tick, bpm: +t.bpm })).sort((a, b) => a.tick - b.tick);
  if (!T.length || T[0].tick > 0) T.unshift({ tick: 0, bpm: T.length ? T[0].bpm : 120 });
  let s = 0;
  T.forEach((t, i) => { if (i) s += (t.tick - T[i - 1].tick) * 60 / T[i - 1].bpm / tpq; t.sec = s; });
  const m = { T, tpq, n: src ? src.length : 0 };
  if (src && TMC) TMC.set(src, m);
  return m;
}
P.secOf = (part, tick) => { const { T, tpq } = tmap(part); let i = T.length - 1; while (i > 0 && T[i].tick > tick) i--; return T[i].sec + (tick - T[i].tick) * 60 / T[i].bpm / tpq; };
P.tickOf = (part, sec) => { const { T, tpq } = tmap(part); let i = T.length - 1; while (i > 0 && T[i].sec > sec) i--; return T[i].tick + (sec - T[i].sec) * T[i].bpm * tpq / 60; };
P.tempoAt = (part, tick) => { const { T } = tmap(part); let i = T.length - 1; while (i > 0 && T[i].tick > tick) i--; return T[i].bpm; };
/* The time signatures as stretches: [{ bar, tick, num, den, len }] (bar from 0; len: a bar's ticks). */
P.meterSegs = part => {
  const tpq = tpqOf(part), M = (Array.isArray(part && part.meter) ? part.meter : []).filter(m => m && m.bar >= 0 && m.num > 0 && m.den > 0).map(m => ({ bar: Math.round(m.bar), num: +m.num, den: +m.den })).sort((a, b) => a.bar - b.bar);
  if (!M.length || M[0].bar > 0) M.unshift({ bar: 0, num: 4, den: 4 });
  const out = [];
  for (const m of M) {
    if (out.length && out[out.length - 1].bar === m.bar) out.pop(); // (two at one bar: the later one)
    const p = out[out.length - 1], tick = p ? p.tick + (m.bar - p.bar) * p.len : 0;
    out.push({ bar: m.bar, tick, num: m.num, den: m.den, len: tpq * 4 * m.num / m.den });
  }
  return out;
};
/* The bar a tick is in → { bar (from 0), start, len, num, den }. */
P.barAt = (part, tick) => {
  const S = P.meterSegs(part);
  let s = S[0];
  for (const x of S) { if (x.tick <= tick) s = x; else break; }
  const k = Math.max(0, Math.floor((tick - s.tick) / s.len + 1e-9));
  return { bar: s.bar + k, start: s.tick + k * s.len, len: s.len, num: s.num, den: s.den };
};
/* Where bar n (from 0) starts, in ticks. */
P.barStart = (part, n) => {
  const S = P.meterSegs(part);
  let s = S[0];
  for (const x of S) { if (x.bar <= n) s = x; else break; }
  return s.tick + Math.max(0, n - s.bar) * s.len;
};
/* The beats from s0 to s1 (seconds, s1 not in) → [{ tick, sec, accent: the bar's first beat }]. */
P.beats = (part, s0, s1, most) => {
  const out = [], cap = most || 256;
  if (!(s1 > s0)) return out;
  const tpq = tpqOf(part), a = P.tickOf(part, Math.max(0, s0)), b = P.tickOf(part, Math.max(0, s1));
  let B = P.barAt(part, a);
  for (let guard = 0; guard < cap * 4 && out.length < cap && B.start < b; guard++) {
    const step = tpq * 4 / B.den;
    for (let k = 0; k < B.num; k++) {
      const t = B.start + k * step;
      if (t >= b) break;
      if (t >= a - 1e-6) out.push({ tick: Math.round(t), sec: P.secOf(part, t), accent: k === 0 });
    }
    B = P.barAt(part, B.start + B.len + 1e-6);
  }
  return out;
};
const pad = (n, w) => String(Math.max(0, Math.floor(n))).padStart(w, '0');
/* The time display: minutes:seconds:hundredths, as Studio 2's 00:00:00. */
P.timeText = sec => { const c = Math.max(0, Math.floor((+sec || 0) * 100 + 1e-6)); return pad(c / 6000, 2) + ':' + pad((c / 100) % 60, 2) + ':' + pad(c % 100, 2); };
/* The same in bars: bar:beat:tick (from 1, 1, 0) — 001:01:000. */
P.barsText = (part, sec) => {
  const t = Math.max(0, P.tickOf(part, Math.max(0, +sec || 0))), B = P.barAt(part, t), step = tpqOf(part) * 4 / B.den, k = Math.floor((t - B.start) / step + 1e-9);
  return pad(B.bar + 1, 3) + ':' + pad(k + 1, 2) + ':' + pad(Math.min(479, Math.floor((t - B.start - k * step) * 480 / tpqOf(part) + 1e-6)), 3); // ((1.1.5) the ticks counted down, never up to the next beat's: just before a beat it read "001:01:480")
};
P.bpmText = bpm => (isFinite(bpm) && bpm > 0 ? (+bpm).toFixed(2) : '120.00');
/* A typed tempo → bpm or null. ((1.1.1, round 3) the range the editor's core keeps (vocaledit.js BPM, 20 … 400 — the
   Arrangement's too): this box took 10 … 1000, so a typed 500 or a drag up past 400 showed a tempo that the Arrangement
   then turned down with other words.) */
P.BPM = [20, 400];
/* ((1.1.5, solid round 3)) … and the edited part's SINGER's: the Arrangement says what it can take now (MAPVocalArrange
   .tempoRange: VOCALOID7 keeps 20 … 300) — this box was let up to 400, and the singer then sang 300 */
const arrRange = () => { try { const A = typeof window !== 'undefined' ? window.MAPVocalArrange : null, r = A && typeof A.tempoRange === 'function' ? A.tempoRange() : null; return r && r.lo > 0 && r.hi > r.lo ? r : null; } catch (e) { return null; } };
P.bpmRange = () => { const a = arrRange(); if (a) return [a.lo, a.hi]; try { const v = typeof window !== 'undefined' && window.MAPVocalEdit ? window.MAPVocalEdit.BPM : null; return Array.isArray(v) && v[0] > 0 && v[1] > v[0] ? v : P.BPM; } catch (e) { return P.BPM; } };
P.parseBpm = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')), R = P.bpmRange(); return isFinite(n) && n >= R[0] && n <= R[1] ? Math.round(n * 100) / 100 : null; };
P.bpmWords = () => { const a = arrRange(); return a && a.words ? a.words : 'A tempo from ' + P.bpmRange()[0] + ' to ' + P.bpmRange()[1]; };
/* A typed time signature ("3/4", "6 / 8") → { num, den } or null. */
P.parseMeter = v => {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(String(v == null ? '' : v));
  if (!m) return null;
  const num = +m[1], den = +m[2];
  return num >= 1 && num <= 32 && [1, 2, 4, 8, 16, 32].includes(den) ? { num, den } : null;
};
/* A key as Studio 2's menus write it: lower-case words, ' + ' between ("ctrl + shift + S", "cursor up", "spacebar").
   A Mac: cmd and option. Several: "ctrl + Y, ctrl + shift + Z". */
P.keyLabel = (s, mac) => String(s || '').split(/\s*,\s*/).filter(Boolean).map(one => {
  if (/^numpad/i.test(one) || /^shortcut/i.test(one)) return one.charAt(0).toLowerCase() + one.slice(1);
  return one.split('+').map(k => {
    const w = k.trim(), l = w.toLowerCase();
    if (l === 'ctrl' || l === 'cmd') return mac ? 'cmd' : 'ctrl';
    if (l === 'alt' || l === 'option') return mac ? 'option' : 'alt';
    if (l === 'shift') return 'shift';
    if (/^(up|down|left|right)$/.test(l)) return 'cursor ' + l;
    if (l === 'space') return 'spacebar';
    if (/^(escape|delete|end|home|tab|enter|backspace)$/.test(l)) return l;
    return w.length === 1 ? w.toUpperCase() : w;
  }).join(' + ');
}).join(', ');

/* ---- the Scripts menu's note scripts (Dreamtonics' own Utilities scripts, done as editor changes) ---- */
const chosenOf = (notes, ids) => { const S = ids instanceof Set ? ids : new Set(ids || []); return notes.filter(n => S.has(n.id)).slice().sort((a, b) => a.on - b.on); };
/* Merge Selected Notes: notes that follow each other with no gap become the first one, as long as the last; the words
   are joined (a '-' or '+' adds nothing, a '.phonemes' lyric its phonemes). → { ops } | { err } */
P.mergeOps = (notes, ids, join) => { // ((1.1.5, solid) join: the singer's way with a word over notes (MAPVocalEdit.typing().join)
  const ch = chosenOf(notes, ids);
  if (ch.length < 2) return { err: 'Select two notes or more' };
  for (let i = 1; i < ch.length; i++) if (ch[i].on !== ch[i - 1].on + ch[i - 1].dur) return { err: "Can't merge the selected notes: each has to start where the one before ends" };
  let lyric = ch[0].lyric == null ? '' : String(ch[0].lyric);
  for (const n of ch.slice(1)) {
    const l = n.lyric == null ? '' : String(n.lyric);
    if (!l || l === '-' || l === '+') continue;
    // ((1.1.5, solid) the pieces of one word, VOCALOID7's "hel-" "lo" and VoiSona's "hel" "-lo", are that word again:
    // "hello" — they were joined as two words, "hel- lo", the first piece running on into the second as a word)
    if (join === 'tail' && lyric.length > 1 && /[^-]-$/.test(lyric) && l[0] !== '.') lyric = lyric.slice(0, -1) + l;
    else if (join === 'head' && l.length > 1 && l[0] === '-' && lyric) lyric += l.slice(1);
    else lyric += ' ' + (l[0] === '.' ? l.slice(1) : l);
  }
  const last = ch[ch.length - 1];
  return { ops: [{ t: 'del', ids: ch.slice(1).map(n => n.id) }, { t: 'set', id: ch[0].id, f: { dur: last.on + last.dur - ch[0].on, lyric: lyric.trim() } }], keep: [ch[0].id] };
};
/* Split Selected Notes: each in two — at the playhead where it is inside the note, else in the middle; the second
   half sings on ('-'). Notes too short to split stay. → ops */
P.splitOps = (notes, ids, playTick, tpq) => {
  const min = Math.max(1, Math.round((tpq || 480) / 16)), ops = [];
  for (const n of chosenOf(notes, ids)) {
    if (n.dur < min * 2) continue;
    let at = n.on + Math.round(n.dur / 2);
    if (playTick > n.on && playTick < n.on + n.dur) at = Math.round(playTick);
    if (at - n.on < min || n.on + n.dur - at < min) at = n.on + Math.round(n.dur / 2);
    ops.push({ t: 'split', id: n.id, at });
  }
  return ops;
};
/* Notes put at new places all at once: the chosen ones first go far out of the way (one move), then each to its place
   in time order — so none of them cuts or takes out another on the way. One undo step (one apply). */
P.placeOps = (notes, list) => {
  if (!list.length) return [];
  const end = notes.reduce((m, n) => Math.max(m, n.on + n.dur), 0), far = end + 1e6;
  return [{ t: 'move', ids: list.map(x => x.id), dOn: far, dKey: 0 }].concat(list.slice().sort((a, b) => a.on - b.on).map(x => ({ t: 'set', id: x.id, f: { on: x.on, dur: x.dur } })));
};
/* Scale Selected Notes: starts and ends × up / down, from the first chosen note's start (relative) or from the song's
   start; a note that started where the one before ended still does. → [{ id, on, dur }] */
P.scaleList = (notes, ids, ratio, relative) => {
  const ch = chosenOf(notes, ids), out = [];
  if (!ch.length || !(ratio > 0)) return out;
  const a = relative === false ? 0 : ch[0].on;
  let prevEnd = null, prevNew = null;
  for (const n of ch) {
    const end = n.on + n.dur;
    if (end <= n.on) continue;
    const on = prevEnd != null && n.on === prevEnd ? prevNew : Math.round(a + (n.on - a) * ratio), e = Math.round(a + (end - a) * ratio);
    out.push({ id: n.id, on: Math.max(0, on), dur: Math.max(1, e - on) });
    prevEnd = end; prevNew = Math.max(0, on) + Math.max(1, e - on);
  }
  return out;
};
/* Remove Short Silences: a gap shorter than the threshold (ticks) between two notes is closed — the note before reaches
   the next one. ids: only between the chosen ones (null: every note of the part). → ops */
P.silenceOps = (notes, ids, thr) => {
  const L = ids ? chosenOf(notes, ids) : notes.slice().sort((a, b) => a.on - b.on), ops = [];
  for (let i = 0; i + 1 < L.length; i++) {
    const n = L[i], gap = L[i + 1].on - (n.on + n.dur);
    if (gap !== 0 && gap < thr && L[i + 1].on > n.on) ops.push({ t: 'set', id: n.id, f: { dur: L[i + 1].on - n.on } });
  }
  return ops;
};
/* Reset Detuned Notes: the chosen notes' detune goes. → ops */
P.detuneOps = (notes, ids) => chosenOf(notes, ids).filter(n => n.attrs && +n.attrs.detune).map(n => { const a = Object.assign({}, n.attrs); delete a.detune; return { t: 'set', id: n.id, f: { attrs: a } }; });
/* The stretches the chosen notes cover (notes that touch or overlap: one stretch) → [[from, to]] ticks. */
P.spans = (notes, ids) => {
  const out = [];
  for (const n of chosenOf(notes, ids)) { const L = out[out.length - 1]; if (L && n.on <= L[1]) L[1] = Math.max(L[1], n.on + n.dur); else out.push([n.on, n.on + n.dur]); }
  return out;
};
/* Randomize Parameters' types (the script's list) and the parameter of the part each one is (by the shared names). */
P.RAND_TYPES = [['pitch', 'Pitch deviation'], ['vibratoDepth', 'Vibrato envelope'], ['loudness', 'Loudness'], ['tension', 'Tension'], ['breathiness', 'Breathiness'], ['voicing', 'Voicing'], ['gender', 'Gender']];
P.PITCH_DEF = { id: 'pitch', min: -1200, max: 1200, def: 0, unit: 'cents' };
P.paramOf = (part, type, common) => {
  if (type === 'pitch') return P.PITCH_DEF;
  const D = Array.isArray(part && part.paramDefs) ? part.paramDefs : [], id = common && common[type];
  return D.find(d => d && d.common === type) || (id ? D.find(d => d && d.id === id) : null) || D.find(d => d && d.id === type) || (type === 'vibratoDepth' ? D.find(d => d && d.id === 'vibratoEnv') : null) || null;
};
/* ((1.1.5, solid) The Randomize Parameters dialog's Parameter Type list for a part → [[type, label, can, why]]. Studio 2's
   types under their shared names; but a singer whose adapter says ghosts: false (VOCALOID7: "some of the settings … are
   not actually existent in VOCALOID7", the user) lists its OWN lanes, as it names them — the drawn pitch under its word
   (part.extra.pitchName), every one of its parameters — and none of Studio 2's that it hasn't. */
P.randOpts = (part, common, plain) => {
  if (!plain) return P.RAND_TYPES.map(([id, label]) => [id, label, !!P.paramOf(part, id, common), 'This singer has no ' + label.toLowerCase()]);
  const pn = part && part.extra && typeof part.extra.pitchName === 'string' && part.extra.pitchName ? part.extra.pitchName : P.RAND_TYPES[0][1];
  return [['pitch', pn, true, '']].concat((Array.isArray(part && part.paramDefs) ? part.paramDefs : []).filter(d => d && typeof d.id === 'string' && d.id !== 'pitch' && Number.isFinite(d.min) && Number.isFinite(d.max)).map(d => [d.id, String(d.label || d.id), true, '']));
};
/* A value of a curve at a tick: between its points on a straight line; a pitch curve's break (null) or no curve: null. */
P.curveAt = (curve, tick, def) => {
  if (!Array.isArray(curve) || !curve.length) return def;
  const n = curve.length;
  if (tick <= curve[0][0]) return curve[0][1] == null ? def : curve[0][1];
  if (tick >= curve[n - 1][0]) return curve[n - 1][1] == null ? def : curve[n - 1][1];
  let lo = 0, hi = n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (curve[m][0] <= tick) lo = m; else hi = m - 1; }
  const a = curve[lo], b = curve[lo + 1];
  if (a[1] == null || b[1] == null) return def;
  return a[1] + (b[1] - a[1]) * (tick - a[0]) / (b[0] - a[0]);
};
/* Randomize Parameters: over every stretch of the chosen notes, a point every quarter / perQ, its value the default
   (replace) or the curve's own (added to) plus slow random wandering (Gaussian numbers through a one-pole smoother:
   speed 0.01 … 1), times strength and the type's size (pitch: 100 cents, loudness in dB: 12, others: half their
   range); a point one step before and after each stretch keeps what was there, so nothing around it moves. rnd: a
   source of numbers in [0, 1). → ops ({ t: 'pitch' } / { t: 'param', id }) */
P.randomOps = (part, ids, o, rnd) => {
  const R = typeof rnd === 'function' ? rnd : Math.random, tpq = tpqOf(part), def = o && o.def;
  if (!def) return [];
  const pitch = def === P.PITCH_DEF || def.id === 'pitch', curve = pitch ? part.pitch : (part.params || {})[def.id];
  const d0 = typeof def.def === 'number' ? def.def : 0, lo = typeof def.min === 'number' ? def.min : -Infinity, hi = typeof def.max === 'number' ? def.max : Infinity;
  const size = pitch ? 100 : /db/i.test(String(def.unit || '')) || def.common === 'loudness' ? 12 : isFinite(hi - lo) ? (hi - lo) / 2 : 1;
  const perQ = Math.max(1, Math.min(64, Math.round(o.perQ || 16))), step = Math.max(1, Math.round(tpq / perQ));
  const a = Math.max(0.001, Math.min(1, (o.speed > 0 ? o.speed : 0.2) * 16 / perQ)), gain = Math.sqrt((2 - a) / a), strength = Math.max(0, Math.min(1, o.strength != null ? +o.strength : 0.25));
  const gauss = () => { let u = 0; while (u <= 1e-12) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
  const at = t => P.curveAt(curve, t, d0), clamp = v => Math.max(lo, Math.min(hi, v)), r3 = v => Math.round(v * 1000) / 1000;
  const ops = [];
  for (const [from, to] of P.spans(part.notes || [], ids)) {
    const pts = [], before = Math.max(0, from - step), after = to + step;
    if (before < from) pts.push([before, r3(clamp(at(before)))]);
    let y = gauss(); // (the smoother's output is kept at about 1 either way — its input scaled by gain —, and starts anywhere in that, not always at 0)
    for (let t = from; t <= to; t += step) {
      y += a * (gauss() * gain - y);
      const base = o.replace ? d0 : at(t);
      pts.push([t, r3(clamp(base + y * strength * size))]);
    }
    pts.push([after, r3(clamp(at(after)))]);
    ops.push(pitch ? { t: 'pitch', from: pts[0][0], to: after, pts } : { t: 'param', id: def.id, from: pts[0][0], to: after, pts });
  }
  return ops;
};
/* Smart Quantization: the chosen notes' starts and ends onto the grid — beat by beat the straight grid (div: 1/8, 1/16,
   1/32 of a whole note) or, where the notes there fit it clearly better, its triplet one; notes that followed each other
   still do; none shorter than the finer step. strength 0 … 1: how far they go. → [{ id, on, dur }] (changed ones) */
P.quantList = (part, ids, o) => {
  const tpq = tpqOf(part), div = o && o.div > 0 ? o.div : 1 / 16, st = tpq * 4 * div, tr = st * 2 / 3, k = o && o.strength != null ? Math.max(0, Math.min(1, +o.strength)) : 1;
  const ch = chosenOf(part.notes || [], ids);
  if (!ch.length) return [];
  const useT = !!(o && o.triplets) && div <= 1 / 8;
  const snapTo = (t, step) => { const B = P.barAt(part, t); return B.start + Math.round((t - B.start) / step) * step; };
  const errOf = (pts, step) => pts.reduce((s, t) => { const d = t - snapTo(t, step); return s + d * d; }, 0);
  const pick = new Map(); // (a beat's start → the step there)
  const beatOf = t => { const B = P.barAt(part, t), q = tpq * 4 / B.den; return B.start + Math.floor((t - B.start) / q + 1e-9) * q; };
  if (useT) {
    const by = new Map();
    for (const n of ch) for (const t of [n.on, n.on + n.dur]) { const b = beatOf(t); if (!by.has(b)) by.set(b, []); by.get(b).push(t); }
    for (const [b, pts] of by) { const eS = errOf(pts, st), eT = errOf(pts, tr); pick.set(b, eT < eS * 0.5 ? tr : st); }
  }
  const stepAt = t => pick.get(beatOf(t)) || st, minD = Math.max(Math.round(tpq / 16), Math.round(useT ? Math.min(st, tr) : st));
  const q = t => { const s = Math.round(snapTo(t, stepAt(t))); return Math.round(t + (s - t) * k); };
  const L = ch.map(n => ({ n, on: Math.max(0, q(n.on)), end: q(n.on + n.dur) }));
  for (let i = 0; i < L.length; i++) {
    const x = L[i], nx = L[i + 1];
    if (i > 0) x.on = Math.max(x.on, L[i - 1].on + minD); // (two that land on one place: the later one a step on)
    if (nx && Math.abs(nx.n.on - (x.n.on + x.n.dur)) < st / 2) x.end = Math.max(x.on + minD, q(nx.n.on)); // (they followed each other: they still do)
    x.end = Math.max(x.end, x.on + minD);
  }
  for (let i = 0; i + 1 < L.length; i++) if (L[i].end > L[i + 1].on) L[i].end = Math.max(L[i].on + 1, L[i + 1].on); // (never over the next one)
  return L.filter(x => x.on !== x.n.on || x.end - x.on !== x.n.dur).map(x => ({ id: x.n.id, on: x.on, dur: x.end - x.on }));
};
/* A note played on a MIDI keyboard, as the part's: from second a to b (the song's), on the grid (snap: tick → tick). */
P.midiNote = (part, a, b, key, snap, lyric) => {
  const sn = typeof snap === 'function' ? snap : t => Math.round(t), min = Math.max(1, Math.round(tpqOf(part) / 16));
  const on = Math.max(0, Math.round(sn(P.tickOf(part, Math.max(0, a))))), end = Math.round(sn(P.tickOf(part, Math.max(a, b))));
  const step = Math.max(min, Math.round(sn(on + tpqOf(part) / 4) - on) || min); // (a key let go before the next grid line: one grid step)
  return { on, dur: Math.max(end - on, end > on ? min : step), key: Math.max(0, Math.min(127, Math.round(key))), lyric: lyric || 'la', phon: '', vib: null, attrs: {} };
};
/* A MIDI message → { on: true | false, key, vel } | null. */
P.midiMsg = data => {
  if (!data || data.length < 3) return null;
  const s = data[0] & 0xf0;
  if (s === 0x90 && data[2] > 0) return { on: true, key: data[1], vel: data[2] };
  if (s === 0x80 || (s === 0x90 && data[2] === 0)) return { on: false, key: data[1], vel: 0 };
  return null;
};

/* ---- the menus: Studio 2's items, as a model (what the page draws) ----
   S: the state now — can(cmd) / has(cmd) (the editor's), sel (notes chosen), notes, playing, rec, loop, metro, tool,
   tools (Set of ids), grid, snapOn, others, side (the side panel open), panels (Set of ids), parts / choice, canSave,
   files ({ mix, vid, proj }: { on, why }), recent ([{ id, name, what }] | null), muted, solo, detuned (chosen notes
   with a detune), running (a script that plays), smooth (the roll can turn pages), checks ({ id: bool }), mac.
   An item: { label, key, act, on, check, why, sub } · a heading: { h } · null: a line. act: 'cmd:<id>' — an editor's
   command; others are this file's (doAct). */
const WHY = {
  recovery: 'This app keeps your work as projects: File → Open Recent, or Save (Ctrl+S)',
  scriptsFolder: 'Synthesizer V Studio 2\'s own scripts don\'t run here: the Scripts menu has the ones built in', // ((1.1.5, solid) the singers named the same everywhere: was 'Synthesizer V’s'
  dictionary: 'No dictionaries here: type a note\'s phonemes on it (right-click it: Edit Phonemes)',
  groups: 'Not here: in the Arrangement, drag a group to move it, its edge to resize it; double-click its name to rename it; right-click: mute, delete', // ((1.1.1, arrange — round 2) the Arrangement's note groups
  arrange: 'Comes with the Arrangement',
  takes: 'AI retakes: only with a Synthesizer V Studio 2 voice',
  ornament: 'Only in Synthesizer V Studio 2 itself',
  audio: 'Only in Synthesizer V Studio 2 itself',
  phon: 'Comes with the Phoneme Timing lane',
  trace: 'Only in Synthesizer V Studio 2 itself',
  mixer: 'The track\'s volume and pan are in its row in the track list',
  sync: 'Parameters stay where they are when notes move, here',
  smooth: 'The roll keeps the playhead in sight by itself here',
  sel: 'Select the notes first',
  sel2: 'Select two notes or more',
  noTrack: 'A part of a score has no track of its own',
  empty: 'This part has no notes yet', two: 'This part has fewer than two notes', // ((1.1.5, wf-ui) Select All, Remove Short Silences…: grayed with no reason
  lyrics: 'No note after the selected one to shift the lyrics onto', // ((1.1.5, wf-ui) Shift Lyrics with the last note alone chosen: it was grayed with no reason
  points: 'Select control points first', // ((1.1.5, wf-ui) Simplify Parameters
  noPhon: 'No phonemes were typed on the selected notes', noTiming: 'The selected notes have no phonemes or timing of their own', // ((1.1.15) Reset Phonemes, Reset Timing and Phonemes
  anchor: 'Not here: add pitch points with a double-click in Pitch Control Points mode', // ((1.1.5, wf-ui) Create Anchor Points: it was grayed with no reason
};
P.WHY = WHY;
P.GRIDS = [['adaptive', 'Adaptive'], ['bar', 'Bar'], ['1/4', '1/4'], ['1/8', '1/8'], ['1/16', '1/16'], ['1/32', '1/32'], ['1/8t', '1/8 Triplet'], ['1/16t', '1/16 Triplet']];
P.menus = S => {
  const c = id => !!S.can(id), h = id => !!S.has(id), sel = S.sel | 0, why = (on, w) => (on ? '' : w);
  const cmd = (label, id, key, o) => Object.assign({ label, key: key || '', act: 'cmd:' + id, on: c(id) }, o || {});
  const reg = (label, id, key, w, o) => Object.assign({ label, key: key || '', act: 'cmd:' + id, on: h(id) && c(id), why: h(id) ? '' : w }, o || {}); // (another file's command: grayed until it is there)
  const act = (label, a, on, key, o) => Object.assign({ label, key: key || '', act: a, on: !!on }, o || {});
  const off = (label, w, o) => Object.assign({ label, key: '', act: '', on: false, why: w }, o || {});
  const SK = (own, studio) => (S.studioKeys ? studio : own); // ((1.1.15) the Studio layout's own keys (studio-tlq-tools.js): Ctrl+D is an octave down there, not Duplicate
  const F = S.files || {}, fx = (label, a, x) => act(label, a, x && x.on, '', { why: x && !x.on ? x.why || '' : '' });
  const recent = Array.isArray(S.recent) ? (S.recent.length ? S.recent.map(p => act(p.name, 'recent:' + p.id, true, '', { title: p.what || '' })) : [off('No saved projects yet', '')]) : [off('Looking for your projects…', '')];
  const takeWhy = S.takesWhy || WHY.takes;
  const file = [
    act('New', 'new', true, 'Ctrl+N'), act('Open…', 'open', S.canOpen !== false, 'Ctrl+O'), act('Open Recent…', '', S.canProjects !== false, '', { sub: recent }),
    act('Save', 'save', S.canProjects !== false, 'Ctrl+S'), act('Save As…', 'saveAs', S.canProjects !== false, 'Ctrl+Shift+S'),
    null,
    act('Import…', 'import', S.canImport !== false, 'Ctrl+Shift+I'),
    act('Export', '', true, '', { sub: [act('Save Edited Score…', 'exportScore', S.canSave, '', { why: S.canSave ? '' : 'A singer\'s part is kept in its project: File → Save' }), fx('Save the Mix…', 'exportMix', F.mix), fx('Save the Video…', 'exportVideo', F.vid), fx('Export Project…', 'exportProject', F.proj)].concat(Array.isArray(S.exportAs) && S.exportAs.length ? [null, { h: 'As Another Program\'s File' }].concat(S.exportAs.map(x => act(x.label, 'exportAs:' + x.id, x.on !== false, '', { title: x.title || '', why: x.on === false ? x.why || '' : '' }))) : []) }), // ((tlq-formats) the score as other programs' files: studio-tlq-formats.js
    null,
    off('Open Recovery Folder', WHY.recovery),
  ];
  const edit = [
    { h: 'History' }, cmd('Undo', 'undo', 'Ctrl+Z'), cmd('Redo', 'redo', 'Ctrl+Y, Ctrl+Shift+Z'),
    null, { h: 'Selection' },
    cmd('Select All', 'selectAll', 'Ctrl+A', { on: c('selectAll') && S.notes > 0, why: S.notes > 0 ? '' : WHY.empty }), cmd('Select All Parameters', 'selectAllParams', 'Ctrl+Shift+A'), cmd('Select Parameters for Notes', 'selectParamsForNotes', 'Ctrl+Alt+A'),
    reg('Sync Parameters with Note Movement', 'syncParams', '', WHY.sync, { check: S.checks && S.checks.syncParams }),
    cmd('Unselect', 'unselect', 'Escape', { on: c('unselect') && sel > 0 }), cmd('Delete Selection', 'delete', 'Delete'), cmd('Duplicate Selected Notes', 'duplicate', SK('Ctrl+D', 'Ctrl+Shift+D')),
    null, { h: 'Clipboard' },
    cmd('Copy', 'copy', 'Ctrl+C'), cmd('Cut', 'cut', 'Ctrl+X'), cmd('Paste', 'paste', 'Ctrl+V'),
  ];
  const grid = P.GRIDS.map(([v, label]) => act(label, 'grid:' + v, true, '', { check: S.grid === v }));
  const panel = (label, id, key) => act(label, 'panel:' + id, S.panels && S.panels.has(id), key || '', { check: S.side === id });
  const view = [
    { h: 'Arrangement' },
    act('Grid and Snapping', '', h('arrangeGrid'), '', { find: 'Arrangement / Grid and Snapping', why: h('arrangeGrid') ? '' : WHY.arrange, sub: P.GRIDS.map(([v, label]) => act(label, 'agrid:' + v, true)) }),
    reg('Show Tempo/Signature Lanes', 'tempoLanes', '', WHY.arrange, { check: S.checks && S.checks.tempoLanes }),
    null, { h: 'Piano Roll' },
    act('Grid', '', true, '', { find: 'Piano Roll / Grid', sub: grid }), act('Snapping (Piano Roll)', 'snap', true, '', { check: !!S.snapOn }),
    null,
    act('Edit Notes', 'tool:select', true, SK('Alt+1', 'Z'), { check: S.tool === 'select' }), act('Create Notes', 'tool:draw', true, SK('Alt+2', 'X'), { check: S.tool === 'draw' }),
    act('Edit Pitch Control Points', 'tool:pitchPoints', S.tools && S.tools.has('pitchPoints'), SK('Alt+3', '2'), { check: S.tool === 'pitchPoints' }),
    act('Edit Pitch Curves', 'tool:pitchCurves', S.tools && S.tools.has('pitchCurves'), SK('Alt+4', '1'), { check: S.tool === 'pitchCurves' || S.tool === 'tlqPitch' }),
    act('Show Melody from Other Tracks', 'others', true, '', { check: !!S.others }),
    act('Show Rendered Pitch', 'rendered', true, '', { check: S.rendered !== false, title: 'The pitch the singer really sings, measured from its sound: a thin line over the notes' }), // ((1.1.5, pitch) Studio 2's "Show Rendered Pitch Curve": on by default, kept
    ...(h('dockReset') || h('arrangement') ? [null, { h: 'Layout' }, ...(S.studio && h('dockReset') ? [act('Panel Layout', '', true, '', { sub: [...((W().MAPStudioDock || {}).words || []).map(w => cmd(w.label, w.cmd, '', { check: !!(S.checks && S.checks[w.cmd]) })), null, cmd('Reset Panel Layout', 'dockReset', '', { why: c('dockReset') ? '' : 'Every panel is at its usual place' })] })] : []),
      ...[['Arrangement', 'arrangement'], ...(S.studio ? [['Tool Cards', 'toolCards']] : []), ['Parameters', 'paramsLane'], ['Phoneme Timing', 'phonemeLane']].filter(x => h(x[1])).map(x => cmd(x[0], x[1], '', { check: !!(S.checks && S.checks[x[1]]) }))] : []), // ((1.1.15) studio-dock.js: where the panels sit
    null, { h: 'Side Panels' },
    panel('Voice Panel', 'voice'), panel('Note Settings Panel', 'props', 'Ctrl+B'), off('Dictionary Panel', WHY.dictionary), panel('Effects Panel', 'effects'), panel('Render Panel', 'render'),
    off('Scripts Panel', WHY.scriptsFolder), panel('Settings Panel', 'settings'),
  ];
  const resetPhon = h('resetPhonemes') ? reg('Reset Phonemes', 'resetPhonemes', '', WHY.phon) : cmd('Reset Phonemes', 'resetPhon', '', { title: 'The phonemes typed on the selected notes go' });
  const modify = [
    { h: 'Notes' },
    ...(h('replaceLyrics') ? [cmd('Replace Lyrics…', 'replaceLyrics'), cmd('Replace Phonemes…', 'replacePhonemes'), cmd('Select Notes With…', 'selectNotesWith'), cmd('Connect Notes', 'connectNotes', '', { why: sel > 1 ? '' : WHY.sel2 }), null] : []), // ((tlq-tools) the Studio editor's own (studio-tlq-tools.js)
    cmd('Insert Lyrics…', 'insertLyrics', 'Ctrl+L'), cmd('Shift Lyrics to the Right', 'lyricsRight', 'Ctrl+Shift+Right'), cmd('Shift Lyrics to the Left', 'lyricsLeft', 'Ctrl+Shift+Left'),
    null,
    resetPhon, cmd('Reset Pitch', 'resetPitch'), reg('Reset Timing and Phonemes', 'resetTiming', '', WHY.phon), cmd('Mute Note', 'mute', 'Ctrl+M', S.muteWhy ? { why: S.muteWhy } : null), // ((1.1.5, wf-ui) a singer with no muted notes (VoiSona, Studio 1): grayed with its reason — it was grayed with none once notes were selected
    act('Reset Detuned Notes', 'resetDetune', S.detuned > 0, '', { why: S.detuned > 0 ? '' : sel ? 'None of the selected notes is detuned' : WHY.sel }),
    null, { h: 'Parameters' },
    cmd('Simplify Parameters', 'simplifyParams', 'Alt+S'), cmd('Create Anchor Points', 'anchorPoints', 'Alt+A'), reg('Trace Pitch into Control Points', 'tracePitch', '', WHY.trace),
    null, { h: 'Score Making' },
    cmd('Snap to Grid', 'snapToGrid', 'Ctrl+G'), act('Smart Quantization…', 'smartQuant', sel > 0, '', { why: why(sel > 0, WHY.sel) }), act('Remove Short Silences…', 'silences', S.notes > 1, '', { why: S.notes > 1 ? '' : WHY.two }),
    null,
    cmd('Transpose…', 'transpose', 'Ctrl+T'), cmd('Shift Up by one semitone', 'up', 'Up', { on: c('up') && sel > 0 }), cmd('Shift Down by one semitone', 'down', 'Down', { on: c('down') && sel > 0 }),
    cmd('Shift Up by an Octave', 'octaveUp', SK('Ctrl+Up', 'Ctrl+U'), { on: c('octaveUp') && sel > 0 }), cmd('Shift Down by an Octave', 'octaveDown', SK('Ctrl+Down', 'Ctrl+D'), { on: c('octaveDown') && sel > 0 }),
    null,
    off('Merge Groups', WHY.groups), off('Unlink Group', WHY.groups),
  ];
  const auto = [
    { h: 'Melody' }, reg('Ornament Selected Notes…', 'ornament', '', WHY.ornament),
    null, { h: 'AI Retakes' },
    reg('Generate a New Take', 'retakeNew', 'Alt+T', takeWhy), reg('Select the Next Take', 'retakeNext', '', takeWhy), reg('Select the Previous Take', 'retakePrev', '', takeWhy),
    reg('Crop to Active Takes', 'retakeCrop', 'Shift+Alt+T', takeWhy), reg('Crop to Active/Liked Takes', 'retakeCropLiked', '', takeWhy),
    null, { h: 'Audio Analysis' },
    reg('Extract Notes from Audio', 'extractNotes', '', WHY.audio), reg('Detect Tempo', 'detectTempo', '', WHY.audio, h('detectTempo') && !c('detectTempo') ? { why: 'Add an audio file first' } : null),
  ];
  const parts = Array.isArray(S.parts) ? S.parts : [];
  const project = [
    { h: 'Tracks' },
    // ((1.1.1, round 3) with the Arrangement's command: on only where it can be done (a score's part has no track — the
    // item was on and did nothing, without a word)
    act('Current Track: Mute', 'trackMute', h('trackMute') ? c('trackMute') : S.muted != null, '', { check: !!S.muted, why: (h('trackMute') ? c('trackMute') : S.muted != null) ? '' : WHY.noTrack }),
    act('Current Track: Solo', 'trackSolo', h('trackSolo') ? c('trackSolo') : S.solo != null, '', { check: !!S.solo, why: (h('trackSolo') ? c('trackSolo') : S.solo != null) ? '' : WHY.noTrack }),
    reg('Current Track: Reset Volume and Pan', 'trackResetMixer', '', WHY.mixer, h('trackResetMixer') && !c('trackResetMixer') ? { why: WHY.noTrack } : null),
    null,
    act('Create a New Track', 'newTrack', true), act('Create a New Instrumental Track', 'newAudio', S.canOpen !== false, '', { title: 'Add an audio file: it becomes a track' }),
    act('Delete Track', 'deleteTrack', !!(S.del && S.del.on), '', { why: S.del && S.del.on ? '' : (S.del && S.del.why) || 'No track is being edited', title: 'Delete the track being edited (what can\'t be undone is asked first)' }), // ((1.1.5, solid round 2) MAPVocalUI.askDelete on the open part
    act('Go to Track', '', parts.length > 0, '', { sub: parts.map((p, i) => act(p.label, 'track:' + i, true, '', { check: p.v === S.choice })) }),
    null, { h: 'Groups' },
    off('Insert New Group at Playhead', WHY.groups),
    act('Set Voice', '', S.panels && S.panels.has('voice'), '', { sub: [act('Voice Panel…', 'panel1:voice', true, '', { title: 'Pick the voice of this part' })] }),
    act('Go to Group', '', false, '', { why: WHY.groups, sub: [] }),
  ];
  const transport = [
    { h: 'Playback' },
    act('Play', 'play', !S.playing, 'Space', { why: S.playing ? 'It is playing already' : '' }), act('Record', 'record', true, 'Numpad *, shortcut: "*"', { check: !!S.rec }),
    act('Pause', 'pause', !!S.playing, 'Space', { why: S.playing ? '' : 'Nothing is playing' }), act('Stop', 'stop', !!S.playing, 'Ctrl+Space', { why: S.playing ? '' : 'Nothing is playing' }),
    act('Loop Mode', 'loop', true, 'Alt+L', { check: !!S.loop }), act('Loop Over Selected Notes', 'loopSel', sel > 0, '', { why: why(sel > 0, WHY.sel) }),
    act('Metronome', 'metronome', true, 'Alt+M', { check: !!S.metro }),
    ...(S.studio ? [act('Reset Playhead When Pausing', 'back', true, '', { check: !!S.back })] : []), // ((1.1.15) a narrow bar has no button for it (transportFit)
    null, { h: 'Position' },
    act('Seek to the Beginning', 'seekStart', true, SK('', 'Home')), act('Seek to the End', 'seekEnd', true, SK('Ctrl+End', 'End')), act('Seek to Measure…', 'seekMeasure', true),
    cmd('Move Playhead Forward', 'forward', 'Right'), cmd('Move Playhead Backward', 'backward', 'Left'),
  ];
  // ((1.1.1, round 2) the user: "For the scripts panel, make it only show the working scripts, not anything grayed out":
  // only the scripts that run here, every one always there to choose — one chosen without what it needs (notes
  // selected, two notes…) says so, as Studio 2's own scripts do. Not shown: Synthesizer V's scripts folder (Rescan,
  // Open Scripts Folder), its AI / Utilities lists and Split Selected Groups (no note groups here); Play with Smooth
  // Page Turning only where the roll can turn its pages.)
  const scripts = [
    act('Merge Selected Notes', 'sMerge', true, '', { title: sel > 1 ? '' : WHY.sel2 }),
    ...(S.smooth ? [act('Play with Smooth Page Turning', 'sSmooth', true)] : []),
    act('Randomize Parameters', 'sRandom', true, '', { title: sel > 0 ? '' : WHY.sel }),
    act('Remove Short Silences', 'silences', true),
    act('Scale Selected Notes', 'sScale', true, '', { title: sel > 0 ? '' : WHY.sel }),
    act('Silence Skipping Play', 'sSkip', true),
    ...(h('splitGroups') ? [{ label: 'Split Selected Groups', key: '', act: 'cmd:splitGroups', on: true }] : []), // (only once another file does note groups' splitting)
    act('Split Selected Notes', 'sSplit', true, '', { title: sel > 0 ? '' : WHY.sel }),
    null,
    act('Abort All Running Scripts', 'abort', true, '', { title: S.running ? 'Stops Silence Skipping Play or Play with Smooth Page Turning' : 'No script is running now' }),
  ];
  const help = [...(h('shortcutList') ? [cmd('Shortcut List', 'shortcutList')] : []) /* ((tlq-tools) */, act('Show Help (Online)', 'helpOnline', true), null, act('About', 'about', true)];
  // ((1.1.5, wf-ui) the part holds still (its voice being changed, another part on its way in): what it grays says so —
  // grayed with no reason (Delete Selection with notes chosen), or on and then refused (Select All, Unselect, Shift Up …)
  if (S.hold) for (const L of [edit, modify, auto]) for (const x of L) if (x && x.act && x.act.startsWith('cmd:') && x.act !== 'cmd:anchorPoints' && !x.on && !x.why) x.why = String(S.hold);
  for (const L of [edit, modify]) for (const x of L) if (x && x.act && x.act.startsWith('cmd:') && !x.on && !x.why && /^(copy|cut|delete|duplicate|insertLyrics|lyrics|reset|mute|snapToGrid|transpose|unselect|up$|down$|octave|selectParamsForNotes)/.test(x.act.slice(4))) x.why = x.act === 'cmd:paste' ? '' : !sel ? WHY.sel : /^cmd:lyrics(Right|Left)$/.test(x.act) ? WHY.lyrics : x.act === 'cmd:resetPhonemes' ? WHY.noPhon : x.act === 'cmd:resetTiming' ? WHY.noTiming : ''; // (the note commands that need a selection say so)
  // ((1.1.15) the last ones that were gray without a word: the takes of a part that has no singer, the word tools of an empty part
  for (const x of auto) if (x && /^cmd:retake/.test(x.act || '') && !x.on && !x.why) x.why = S.takes === false ? takeWhy : WHY.sel;
  for (const x of modify) if (x && /^cmd:(replaceLyrics|replacePhonemes|selectNotesWith)$/.test(x.act || '') && !x.on && !x.why) x.why = WHY.empty;
  for (const x of edit) if (x && (x.act === 'cmd:undo' || x.act === 'cmd:redo') && !x.on && !x.why) x.why = x.act === 'cmd:undo' ? 'Nothing to undo' : 'Nothing to redo';
  const paste = edit.find(x => x && x.act === 'cmd:paste'); if (paste && !paste.on && !paste.why) paste.why = 'Copy some notes first';
  for (const x of modify) if (x && !x.on && !x.why && (x.act === 'cmd:anchorPoints' || x.act === 'cmd:simplifyParams')) x.why = x.act === 'cmd:anchorPoints' ? WHY.anchor : WHY.points; // ((1.1.5, wf-ui)
  return [['File', file], ['Edit', edit], ['View', view], ['Modify', modify], ['Auto-Process', auto], ['Project', project], ['Transport', transport], ['Scripts', scripts], ['Help', help]].map(([name, items]) => ({ name, items }));
};
/* Up / down through a menu: the next item that can be chosen (headings, lines and grayed ones are passed over). */
P.nextItem = (items, i, dir) => {
  const n = items.length, from = i < 0 || i >= n ? (dir > 0 ? -1 : n) : i; // (nothing lit yet: from the top going down, from the bottom going up)
  for (let k = 1; k <= n; k++) { const j = ((from + dir * k) % n + n) % n, x = items[j]; if (x && !x.h && x.on) return j; }
  return -1;
};

/* ===================================================================== the page ==================================== */
const HAS_DOC = typeof document !== 'undefined' && typeof window !== 'undefined';
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || ''));
const W = () => (typeof window !== 'undefined' ? window : {});
const UIo = () => W().MAPVocalUI || null;
const HOST = () => W().MAPVocalHost || {};
const $ = id => (HAS_DOC && document.getElementById ? document.getElementById(id) : null);
const T = {
  ui: null, el: {}, open: -1, hi: -1, sub: null, model: null, sig: '', barRect: null, trRect: null, checks: new Map(),
  clk: { sec: 0, at: 0 }, still: 0, playing: false, metro: false, mt: null, rec: null, recent: null, recentAt: 0,
  smooth: null, skip: null, clockMode: 'time', drag: null, lastShown: {},
};
const say = (t, ms) => { const U = UIo(); if (U && U.say) U.say(t, ms); };
/* (1.1.5, solid) An element's text set by changing its one text node's letters (no node put in or taken out: see paintTr);
   anything else in it — empty, an element — as textContent does. */
const setText = (node, v) => { const tn = node.firstChild; if (tn && tn.nodeType === 3 && !tn.nextSibling) { if (tn.data !== v) tn.data = v; } else node.textContent = v; };
const playing = () => { try { const h = HOST(); return !!(h.playing && h.playing()); } catch (e) { return false; } };
const partNow = () => { const U = UIo(); return U && U.active ? U.part || null : null; };
const notesNow = () => { const p = partNow(); return p && Array.isArray(p.notes) ? p.notes : []; };
const selNow = () => { const U = UIo(); try { return U ? U.selection || [] : []; } catch (e) { return []; } };
const has = id => { const U = UIo(); try { return !!(U && typeof U.has === 'function' && U.has(id)); } catch (e) { return false; } };
const can = id => { const U = UIo(); try { return !!(U && U.can && U.can(id)); } catch (e) { return false; } };
const run = (id, ctx) => { const U = UIo(); try { return U && U.run ? U.run(id, ctx || {}) : null; } catch (e) { return null; } };
const apply = (ops, label) => { const U = UIo(), s = U && U.session; if (!s || !ops || !ops.length) return []; if (U.holding) { say(U.holdWhy || 'Changing the voice…', 1600); return []; } // ((1.1.5, wf-ui) the part holds still: MAPVocalUI.holding
  try { return s.apply(ops, label) || []; } catch (e) { say("Couldn't make that change", 2400); return []; } };
const pageRate = () => { try { return typeof rate === 'number' && rate > 0 ? rate : 1; } catch (e) { return 1; } }; // (the page's play speed: the song's seconds go by that much faster)
const scoreOff = () => { try { return typeof scoreOffset === 'number' && isFinite(scoreOffset) ? scoreOffset : 0; } catch (e) { return 0; } };
/* Where the playhead is now (the score's seconds): the roll's, carried on between its frames while playing. */
function nowSec(at) {
  const t = at == null ? (typeof performance !== 'undefined' ? performance.now() : Date.now()) : at;
  const held = (() => { try { const h = HOST(); return !!(h.held && h.held()); } catch (e) { return false; } })(); // ((1.1.1, r5 play) the song held for a singer that still renders: it counts as playing, and stands still)
  return T.playing && !held ? Math.max(0, T.clk.sec + Math.max(-100, t - T.clk.at) / 1000 * pageRate()) : T.clk.sec; // (a key pressed a moment before the roll's last frame: a little before it)
}
/* The playhead goes to a place (the score's seconds): the roll's own seek where it has one (MAPVocalUI.view.seek — it
   scrolls the roll to the playhead when that is out of sight), else the page's MAPVocalHost.to, else the page's seek
   (the whole song: the score's seconds + Sync's score shift), else the editor's way (pan by the difference). */
function seekSec(sec) {
  sec = Math.max(0, +sec || 0);
  const U = UIo(), V = U && U.view, w = W(), h0 = HOST();
  if (V && typeof V.seek === 'function') { try { V.seek(sec, { scroll: true }); T.clk.sec = sec; return true; } catch (e) {} }
  if (typeof h0.to === 'function') { try { h0.to(sec); T.clk.sec = sec; return true; } catch (e) {} }
  if (typeof w.seekTo === 'function' && typeof w.total === 'function') {
    const L = +w.total();
    if (L > 0) { try { w.seekTo(Math.max(0, Math.min(1, (sec + scoreOff()) / L))); T.clk.sec = sec; return true; } catch (e) {} }
  }
  const h = HOST(), G = U && U.G;
  if (h.pan && G) { try { h.pan(sec - G.now); T.clk.sec = sec; return true; } catch (e) {} }
  return false;
}
/* Seek to the End: the page's MAPVocalHost.end() where it is there (it gives the end, or goes there itself), else the
   song's end (the page's total, less Sync's score shift), else the part's last note's end. */
function seekEnd() {
  const h = HOST();
  if (typeof h.end === 'function') { let v; try { v = h.end(); } catch (e) { v = null; } if (typeof v === 'number' && isFinite(v)) { seekSec(v); endTell(); } return; }
  seekSec(songEnd());
}
/* ((1.1.15) Notes later than the song's end (its audio is shorter): the playhead can't get to them, and the Studio's editor says so. */
function endTell() {
  const p = partNow(), t = W().MAPStudioTlqTools, ns = notesNow();
  if (p && ns.length && t && t.endTell) t.endTell(P.secOf(p, ns.reduce((m, n) => Math.max(m, n.on + n.dur), 0)));
}
const songEnd = () => { const w = W(); try { const L = typeof w.total === 'function' ? +w.total() : 0; if (L > 0) return Math.max(0, L - scoreOff()); } catch (e) {} const p = partNow(); return p ? P.secOf(p, notesNow().reduce((m, n) => Math.max(m, n.on + n.dur), 0)) : 0; };
const loopOn = () => { const c = $('loopOn'); return !!(c && c.checked); };
const stopSel = () => $('stopTo');

/* ---- the metronome: a short click on every beat while playing (the bar's first one higher), scheduled a moment ahead
   on the page's own sound (its output device; its volume) or one of its own ---- */
let ownCtx = null;
function audio() {
  try { if (typeof actx !== 'undefined' && actx && actx.state !== 'closed') return actx; } catch (e) {} // (the page's: the sound goes where the song's does)
  if (!ownCtx) { const A = W().AudioContext || W().webkitAudioContext; if (!A) return null; try { ownCtx = new A(); } catch (e) { return null; } }
  return ownCtx;
}
function clickAt(ctx, when, accent) {
  let vol = 1;
  try { if (typeof masterMuted !== 'undefined' && masterMuted) vol = 0; else if (typeof masterVol === 'number') vol = masterVol; } catch (e) {}
  if (!(vol > 0)) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), peak = (accent ? 0.42 : 0.26) * vol;
  o.type = 'sine'; o.frequency.setValueAtTime(accent ? 1760 : 1320, when);
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(peak, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
  o.connect(g); g.connect(ctx.destination);
  o.start(when); o.stop(when + 0.06);
}
function metroTick() {
  const U = UIo(), part = partNow();
  if (!T.metro || !U || !U.active || !part || !playing()) { metroStop(); return; }
  const ctx = audio();
  if (!ctx) return;
  if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} return; }
  const now = nowSec(), m = T.mt || (T.mt = { last: -1, prev: -1 }), r = pageRate();
  if (m.prev >= 0 && now < m.prev - 0.05) m.last = -1; // (a jump back — a loop, a seek: the beats from there)
  m.prev = now;
  const lat = (+ctx.outputLatency || 0) + (+ctx.baseLatency || 0);
  for (const b of P.beats(part, now - 0.01, now + 0.16 * r, 16)) {
    if (b.tick <= m.last) continue;
    const d = (b.sec - now) / r - lat;
    m.last = b.tick;
    if (d < -0.012) continue; // (too late for this one)
    try { clickAt(ctx, ctx.currentTime + Math.max(0, d), b.accent); } catch (e) {}
  }
}
function metroRun() { if (T.mtTimer || !T.metro) return; T.mtTimer = setInterval(metroTick, 25); }
function metroStop() { if (T.mtTimer) { clearInterval(T.mtTimer); T.mtTimer = 0; } T.mt = null; }
function metronome(on) {
  T.metro = on == null ? !T.metro : !!on;
  if (T.metro) { const c = audio(); if (c && c.state === 'suspended') { try { c.resume(); } catch (e) {} } if (playing()) metroRun(); } else metroStop();
  say(T.metro ? 'Metronome on' : 'Metronome off', 1400);
  paintTr(true);
}

/* ---- Record: notes played on a MIDI keyboard go into the edited part while the song plays (Studio 2 records MIDI
   notes): each at the times it was held, on the grid; the whole take is one undo step ---- */
async function record() {
  if (T.rec) { recEnd(); return; }
  if (T.recBusy) return; // (asked for the MIDI inputs a moment ago: one take at a time)
  T.recBusy = true;
  try { await recStart(); } finally { T.recBusy = false; }
}
async function recStart() {
  const U = UIo(), part = partNow();
  if (!U || !part || !U.session) { say('Open a part in the editor first', 2400); return; }
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (!nav || typeof nav.requestMIDIAccess !== 'function') { say('No MIDI here: this browser can\'t read a MIDI keyboard', 3200); return; }
  let acc = T.midi;
  if (!acc) { try { acc = T.midi = await nav.requestMIDIAccess(); } catch (e) { say('Reading MIDI keyboards isn\'t allowed here', 3200); return; } }
  const ins = acc && acc.inputs ? [...acc.inputs.values()] : [];
  if (!ins.length) { say('No MIDI keyboard found: connect one, then press Record again', 3600); return; }
  const S = U.session, R = T.rec = { S, part, held: new Map(), n: 0, started: false, ins, group: typeof S.begin === 'function' && typeof S.end === 'function', lyric: (U.side && U.side.prefs && U.side.prefs.defaultLyric) || 'la' };
  const onMsg = ev => recMsg(ev);
  R.onMsg = onMsg;
  for (const i of ins) { try { i.addEventListener('midimessage', onMsg); } catch (e) {} }
  if (R.group) { try { S.begin('Record'); } catch (e) { R.group = false; } }
  if (!playing()) { try { HOST().toggle(); } catch (e) {} }
  R.started = true; R.at = Date.now();
  say('Recording from ' + (ins.length === 1 ? (ins[0].name || 'the MIDI keyboard') : ins.length + ' MIDI inputs') + ': play along', 2600);
  paintTr(true);
}
function recMsg(ev) {
  const R = T.rec, m = R && P.midiMsg(ev && ev.data);
  if (!m) return;
  const at = ev.timeStamp > 0 && typeof performance !== 'undefined' && ev.timeStamp <= performance.now() + 50 ? ev.timeStamp : undefined, sec = nowSec(at);
  if (m.on) { if (!R.held.has(m.key)) R.held.set(m.key, sec); return; }
  const a = R.held.get(m.key);
  if (a == null) return;
  R.held.delete(m.key);
  recPut(a, sec, m.key);
}
function recPut(a, b, key) {
  const R = T.rec, U = UIo();
  if (!R || !U || U.session !== R.S) return;
  const n = P.midiNote(R.part, a, b, key, t => (U.snapTick ? U.snapTick(t) : Math.round(t)), R.lyric);
  try { R.S.apply({ t: 'add', notes: [n] }, 'Record'); R.n++; } catch (e) {}
}
function recEnd() {
  const R = T.rec;
  if (!R) return;
  const now = nowSec();
  for (const [key, a] of R.held) recPut(a, Math.max(a, now), key);
  R.held.clear();
  for (const i of R.ins) { try { i.removeEventListener('midimessage', R.onMsg); } catch (e) {} }
  if (R.group) { try { R.S.end(); } catch (e) {} }
  T.rec = null;
  say(R.n ? 'Recorded ' + (R.n === 1 ? '1 note' : R.n + ' notes') : 'Nothing recorded', 2000);
  paintTr(true);
}

/* ---- the scripts that play: Silence Skipping Play and Play with Smooth Page Turning ---- */
function skipPlay() {
  if (T.skip) return;
  if (!notesNow().length) { say('No notes in this part', 2000); return; }
  if (!playing()) { try { HOST().toggle(); } catch (e) {} }
  const tick = () => {
    const part = partNow();
    if (!part || !T.skip) { skipStop(); return; }
    if (!playing()) { if (Date.now() - T.skip.at > 800) skipStop(); return; }
    const t = P.tickOf(part, nowSec()), q = tpqOf(part), ns = part.notes;
    let nx = null;
    for (const n of ns) { if (n.on + n.dur > t) { nx = n; break; } }
    if (!nx) { try { if (playing()) HOST().toggle(); } catch (e) {} skipStop(); return; } // (past the last note: it stops)
    if (nx.on > t && nx.on - t > q) seekSec(P.secOf(part, nx.on - q)); // (a quarter note before the next one)
  };
  T.skip = { at: Date.now(), timer: setInterval(tick, 200) };
}
function skipStop() { if (T.skip) { clearInterval(T.skip.timer); T.skip = null; } }
const canSmooth = () => { const U = UIo(), V = U && U.view; return !!(V && typeof V.scrollTo === 'function' && typeof V.start === 'number' && typeof V.secs === 'number'); };
function smoothPlay() {
  if (T.smooth || !canSmooth()) return;
  const U = UIo(), V = U.view, was = 'follow' in V ? V.follow : undefined;
  try { if (was !== undefined) V.follow = false; } catch (e) {}
  if (!playing()) { try { HOST().toggle(); } catch (e) {} }
  const S = T.smooth = { was, target: null, at: Date.now() };
  S.timer = setInterval(() => {
    const U2 = UIo(), V2 = U2 && U2.view, part = partNow();
    if (!V2 || !part || !T.smooth) { smoothStop(); return; }
    if (!playing()) { if (Date.now() - S.at > 800) smoothStop(); return; }
    const now = nowSec(), right = V2.start + V2.secs, edge = 60 / P.tempoAt(part, P.tickOf(part, now)) / 4;
    if (S.target == null && now > right - edge) S.target = right;
    if (S.target != null) { const d = S.target - V2.start; if (Math.abs(d) < 0.002) S.target = null; else try { V2.scrollTo(V2.start + d * 0.1); } catch (e) {} }
  }, 20);
}
function smoothStop() {
  const S = T.smooth;
  if (!S) return;
  clearInterval(S.timer); T.smooth = null;
  const U = UIo(), V = U && U.view;
  try { if (V && S.was !== undefined) V.follow = S.was; } catch (e) {}
}
function abortScripts() { const n = (T.skip ? 1 : 0) + (T.smooth ? 1 : 0); skipStop(); smoothStop(); say(n ? 'Stopped' : 'No script is running', 1400); }

/* ---- the transport's buttons and the menus' items ---- */
function stop() { // (Studio 2's Stop: playing stops and the playhead goes back where it started — the song's start when Settings says so)
  const sel = stopSel(), toStart = sel && sel.value === 'start';
  if (playing()) { const back = T.still; try { HOST().toggle(); } catch (e) {} seekSec(toStart ? 0 : back); }
  else seekSec(0);
}
function resetToggle() { // (Reset Playhead When Pausing ⇄ Settings → Playback → When playback stops)
  const s = stopSel();
  if (!s) { say('Settings → Playback → When playback stops isn\'t here', 2400); return; }
  s.value = s.value === 'stay' ? 'played' : 'stay';
  try { s.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
  say(s.value === 'stay' ? 'Pausing leaves the playhead where it stopped' : 'Pausing takes the playhead back to where it started playing', 2600);
  paintTr(true);
}
function loopSelection() {
  const part = partNow(), ch = chosenOf(notesNow(), selNow()), w = W();
  if (!part || !ch.length) { say('Select the notes first', 2000); return; }
  const a = P.secOf(part, ch[0].on) + scoreOff(), b = P.secOf(part, ch.reduce((m, n) => Math.max(m, n.on + n.dur), 0)) + scoreOff();
  if (typeof w.loopSet === 'function') { try { w.loopSet(Math.max(0, a), b, true); if (typeof w.savePrefs === 'function') w.savePrefs(); if (typeof w.loopSay === 'function') w.loopSay(); } catch (e) {} }
  else { const h = HOST(); if (h.loop && !loopOn()) h.loop(); }
  paintTr(true);
}
function seekMeasure() {
  const part = partNow();
  if (!part) return;
  const B = P.barAt(part, P.tickOf(part, nowSec()));
  const end = songEnd(), last = Math.max(B.bar, P.barAt(part, Math.max(0, P.tickOf(part, end) - 1)).bar) + 1; // ((1.1.15) the song's last measure: there is none after it to go to
  /* (the song is as long as its audio, else its video, and the notes may go on after it: then that is what the line says, not how many measures there are) */
  const media = typeof scoreOnly !== 'function' || scoreOnly() ? '' : typeof tracks !== 'undefined' && tracks.length ? 'audio' : 'video';
  const more = media && P.secOf(part, notesNow().reduce((m, n) => Math.max(m, n.on + n.dur), 0)) > end + 0.05;
  const wants = last > 1 ? (more ? 'A whole number from 1 to ' + last + ', where the ' + media + ' ends' : '') : media ? 'The ' + media + ' ends in measure 1' : 'The song has only one measure';
  ask({ title: 'Seek to measure', fields: [{ id: 'm', kind: 'number', label: 'Measure', value: B.bar + 1, min: 1, max: last, step: 1, wants }], ok: 'Go' }).then(v => { if (v) seekSec(P.secOf(part, P.barStart(part, v.m - 1)));
  });
}
async function confirmLose(what, go) { // (what is open now goes: asked first, as the app asks — with Save first)
  const w = W();
  let empty = false;
  try { empty = typeof w.nothingLoaded === 'function' ? !!w.nothingLoaded() : false; } catch (e) {}
  if (empty) { go(); return; }
  const v = await ask({ title: what.title, text: what.text, ok: what.ok, extra: typeof w.saveProject === 'function' ? 'Save first' : '' });
  if (!v) return;
  if (v._btn === 'extra') { // (Save first: only once it is really saved — a save that failed (no room…) closes nothing)
    const t0 = Date.now();
    try { await w.saveProject(); } catch (e) {}
    let ok = false;
    try { const cur = typeof currentProject !== 'undefined' ? currentProject : null, L = typeof listProjects === 'function' ? await listProjects() : []; ok = !!cur && (L || []).some(p => p && p.id === cur.id && (+p.updated || 0) >= t0); } catch (e) { ok = false; }
    if (!ok) { say('It wasn\'t saved, so nothing was closed', 3200); return; }
  }
  go();
}
function fileNew() {
  confirmLose({ title: 'New', text: 'Start a new project with one empty part? The tracks, the video and the score that are open now are closed (your saved projects stay).', ok: 'New' }, async () => {
    const w = W(), U = UIo(), M = w.MAPMotion;
    if (typeof w.clearMixer !== 'function') { say('Remove all files in Settings, then add a part', 2600); return; } // (without the page's own: a new part would only join the score that is open)
    const up = M && M.curtain ? await M.curtain({ hold: true }) : null; // ((1.1.15) the new editor comes in over the old one: the player stood there in between for a moment
    try { if (U && U.active) U.leave(); } catch (e) {}
    try { w.clearMixer(); } catch (e) {}
    setTimeout(async () => { try { const U2 = UIo(); if (U2 && U2.openOn) await U2.openOn(); } catch (e) {} if (up) up(); }, 60); // (a new score with one empty part, open in the editor — Studio 2's untitled project)
  });
}
function fileOpen(audioOnly) {
  if (audioOnly) {
    if (!HAS_DOC) return;
    const i = document.createElement('input');
    i.type = 'file'; i.multiple = true; i.accept = 'audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac,.opus'; i.hidden = true;
    i.onchange = () => { const fs = [...(i.files || [])]; i.remove(); if (fs.length && typeof W().handleFiles === 'function') W().handleFiles(fs); };
    document.body.appendChild(i); i.click();
    if (typeof addEventListener === 'function') addEventListener('focus', () => setTimeout(() => { if (i.parentNode) i.remove(); }, 1500), { once: true }); // (the dialog cancelled: no input left behind)
    return;
  }
  const p = $('picker');
  if (p) p.click(); else say('Open files with the + button', 2000);
}
function fileSave() { const w = W(); if (typeof w.saveProject === 'function') w.saveProject(); else say('Projects can\'t be saved here', 2000); }
async function fileSaveAs() {
  const w = W(), nameEl = $('projName');
  let cur = '';
  try { cur = (typeof currentProject !== 'undefined' && currentProject && currentProject.name) || (nameEl && nameEl.value) || ''; } catch (e) { cur = nameEl ? nameEl.value : ''; }
  const v = await ask({ title: 'Save as', text: 'Saved as a project with this name (a project that already has it is updated).', fields: [{ id: 'name', kind: 'text', label: 'Project name', value: cur ? cur + ' (copy)' : '', need: true }], ok: 'Save' });
  if (!v || !String(v.name || '').trim()) return;
  if (nameEl) nameEl.value = String(v.name).trim().slice(0, 80);
  if (typeof w.saveProject === 'function') w.saveProject();
}
function openRecent(id) {
  const w = W(), p = (T.recent || []).find(x => String(x.id) === String(id));
  if (!p || typeof w.loadProject !== 'function') return;
  confirmLose({ title: 'Open “' + p.name + '”', text: 'What is open now is closed. Save it first to keep your changes.', ok: 'Open' }, () => { try { w.loadProject(p.id); } catch (e) {} });
}
function recentLoad() { // (the saved projects, newest first: Open Recent…)
  if (Date.now() - T.recentAt < 1500) return;
  T.recentAt = Date.now();
  let L = null;
  try { L = typeof listProjects === 'function' ? listProjects : null; } catch (e) { L = null; }
  if (!L) { T.recent = []; return; }
  Promise.resolve().then(() => L()).then(ps => {
    let what = null;
    try { what = typeof describeProject === 'function' ? describeProject : null; } catch (e) { what = null; }
    T.recent = (Array.isArray(ps) ? ps : []).slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 12).map(p => ({ id: p.id, name: String(p.name || 'Project'), what: what ? (() => { try { return what(p); } catch (e) { return ''; } })() : '' }));
    if (T.open === 0) menuOpen(0, true);
  }, () => { T.recent = []; });
}
const clickEl = id => { const b = $(id); if (b && !b.disabled) { b.click(); return true; } return false; };
const fileState = id => { const b = $(id); return b ? { on: !b.disabled, why: b.disabled ? String(b.title || '') : '' } : { on: false, why: 'Not here' }; };
function trackToggle(which) { // (Project → Current Track: Mute / Solo — the Arrangement's command, else the part strip's own button)
  if (has(which)) { run(which); return; }
  if (!HAS_DOC || !document.querySelector) return;
  const b = document.querySelector('#veParts .ve-chip[aria-pressed="true"] .ve-ms' + (which === 'trackSolo' ? '.ve-solo' : ':not(.ve-solo)'));
  if (b) b.click(); else say('A part of a score has no track of its own', 2200);
}
const curChoice = () => { const U = UIo(); try { const L = U && U.parts ? U.parts() : []; return L.find(c => c.v === U.choice) || null; } catch (e) { return null; } };
function newTrack() {
  const U = UIo(), w = W();
  if (has('newTrack')) { run('newTrack'); return; }
  if (!U) return;
  const pipe = w.MAPVocalPipe;
  if (U.newPart) { U.newPart(); return; } // ((1.1.1) an empty track with no voice yet, 'Untitled Track': its voice is picked in the Voice panel
  if (pipe && pipe.newTrack && w.MAPVoicePicker && U.newVocal) U.newVocal();
}
function goTrack(i) {
  const U = UIo();
  if (!U) return;
  if (has('goToTrack')) { run('goToTrack', { index: i }); return; }
  const L = U.parts ? U.parts() : [];
  if (L[i] && U.switchTo) U.switchTo(L[i]);
}
function scriptMerge() {
  let join = '';
  try { const v = W().MAPVocalEdit, p = partNow(); join = v && typeof v.typing === 'function' && p ? v.typing(p).join : ''; } catch (e) { join = ''; } // ((1.1.5, solid) the singer's own way with a word's pieces
  const r = P.mergeOps(notesNow(), selNow(), join);
  if (r.err) { say(r.err, 3000); return; }
  apply(r.ops, 'Merge selected notes');
  const U = UIo(); if (U && U.select) U.select(r.keep);
}
function scriptSplit() {
  if (!selNow().length) { say(WHY.sel, 2000); return; } // ((1.1.1, round 2) never grayed in the Scripts menu: it says what it needs)
  const part = partNow(), ops = part ? P.splitOps(notesNow(), selNow(), P.tickOf(part, nowSec()), tpqOf(part)) : [];
  if (!ops.length) { say('Too short to split', 1800); return; }
  const was = selNow().map(String), ids = apply(ops, 'Split selected notes'), U = UIo();
  if (U && U.select && ids.length) U.select([...new Set(was.concat(ids.map(String)))]); // ((1.1.5, hunt3) the halves AND what was chosen (a note too short to split stays chosen) — as the right-click Split Note leaves them: one rule for both
}
async function scriptScale() {
  if (!selNow().length) { say(WHY.sel, 2000); return; } // ((1.1.1, round 2) never grayed: it says what it needs)
  const v = await ask({ title: 'Scale selected notes', fields: [
    { id: 'up', kind: 'range', label: 'Upscaling factor', value: 1, min: 1, max: 8, step: 1 },
    { id: 'down', kind: 'range', label: 'Downscaling factor', value: 1, min: 1, max: 8, step: 1 },
    { id: 'rel', kind: 'check', label: 'Relative to the selection start', value: true }] });
  if (!v) return;
  const ratio = (+v.up || 1) / (+v.down || 1);
  if (ratio === 1) return;
  const list = P.scaleList(notesNow(), selNow(), ratio, !!v.rel);
  if (list.length) apply(P.placeOps(notesNow(), list), 'Scale selected notes');
}
async function scriptSilences() {
  const part = partNow();
  if (!part) return;
  if (notesNow().length < 2) { say('No short silences: this part has fewer than two notes', 2200); return; } // ((1.1.1, round 2) never grayed: it says why)
  const sel = selNow().length;
  const v = await ask({ title: 'Remove short silences', fields: [
    { id: 'thr', kind: 'range', label: 'Threshold in quarters', value: 2, min: 1, max: 32, step: 1, fmt: x => x + '/32' },
    { id: 'scope', kind: 'select', label: 'Scope', value: sel ? 'sel' : 'part', options: [['sel', 'Selected notes', sel > 1], ['part', 'Current track', true], ['all', 'Entire project', false, 'The editor changes one part at a time: open each part']] }] });
  if (!v) return;
  const ops = P.silenceOps(notesNow(), v.scope === 'sel' ? selNow() : null, (+v.thr || 2) * tpqOf(part) / 32);
  if (ops.length) apply(ops, 'Remove short silences'); else say('No short silences there', 1800);
}
async function scriptRandom() {
  const part = partNow(), U = UIo();
  if (!part) return;
  if (!selNow().length) { say(WHY.sel, 2000); return; } // ((1.1.1, round 2) never grayed: it says what it needs (the points go over the selected notes)
  let common = null;
  try { common = U.side && U.side.common ? U.side.common() : null; } catch (e) {}
  let plain = false;
  try { const F = typeof window !== 'undefined' && window.MAPVocalFormats, f = F && part.kind ? F[part.kind] : null; plain = !!(f && f.ghosts === false); } catch (e) {}
  const opts = P.randOpts(part, common, plain); // ((1.1.5, solid)
  const first = opts.find(o => o[2]);
  if (!first) { say('This part has no parameters to change', 2400); return; }
  const v = await ask({ title: 'Randomize parameters', fields: [
    { id: 'type', kind: 'select', label: 'Parameter type', value: first[0], options: opts },
    { id: 'strength', kind: 'range', label: 'Strength', value: 0.25, min: 0, max: 1, step: 0.05 },
    { id: 'speed', kind: 'range', label: 'Speed', value: 0.2, min: 0.01, max: 1, step: 0.01 },
    { id: 'perQ', kind: 'range', label: 'Points per quarter', value: 16, min: 1, max: 64, step: 1 },
    { id: 'replace', kind: 'check', label: 'Replace existing control points', value: false }] });
  if (!v) return;
  const def = P.paramOf(part, v.type, common), ops = P.randomOps(part, selNow(), { def, strength: +v.strength, speed: +v.speed, perQ: +v.perQ, replace: !!v.replace });
  if (ops.length) apply(ops, 'Randomize parameters');
}
async function smartQuant() {
  const part = partNow();
  if (!part) return;
  const v = await ask({ title: 'Smart quantization', text: 'The selected notes\' starts and ends go onto the grid; beat by beat, where the notes fit triplets clearly better, onto the triplet grid. Notes that followed each other still do.', fields: [
    { id: 'div', kind: 'select', label: 'Finest note', value: '16', options: [['8', '1/8', true], ['16', '1/16', true], ['32', '1/32', true]] },
    { id: 'tri', kind: 'check', label: 'Triplets where they fit', value: true },
    { id: 'k', kind: 'range', label: 'Strength', value: 100, min: 10, max: 100, step: 5, fmt: x => x + '%' }] });
  if (!v) return;
  const list = P.quantList(part, selNow(), { div: 1 / (+v.div || 16), triplets: !!v.tri, strength: (+v.k || 100) / 100 });
  if (list.length) apply(P.placeOps(notesNow(), list), 'Smart quantization'); else say('Already on the grid', 1600);
}
function resetDetune() { const ops = P.detuneOps(notesNow(), selNow()); if (ops.length) apply(ops, 'Reset detuned notes'); }
function about() {
  let v = '';
  try { v = typeof UPD !== 'undefined' && UPD && UPD.s && UPD.s.version ? String(UPD.s.version) : ''; } catch (e) { v = ''; }
  const w = W(), news = typeof w.newsOpen === 'function' && $('newsBox') && !$('newsBox').hidden;
  ask({ title: 'About', text: 'Multi Audio Player' + (v ? ' ' + v : '') + '\nThe vocal editor works the way Synthesizer V Studio 2\'s does. Synthesizer V is Dreamtonics\' product; this app is not made by them.', ok: 'Close', cancel: false, extra: news ? 'What\'s new…' : '' })
    .then(r => { if (r && r._btn === 'extra') try { w.newsOpen(); } catch (e) {} });
}
function doAct(a) {
  const U = UIo();
  if (!a) return;
  if (a.startsWith('cmd:')) { run(a.slice(4)); return; }
  const [k, arg] = a.split(/:(.*)/s);
  switch (k) {
    case 'new': fileNew(); break;
    case 'open': fileOpen(false); break;
    case 'newAudio': fileOpen(true); break;
    case 'save': fileSave(); break;
    case 'saveAs': fileSaveAs(); break;
    case 'recent': openRecent(arg); break;
    case 'import': if (!clickEl('impPick')) say('Import tracks… is in Settings → Score', 2200); break;
    case 'exportScore': if (U && U.side && U.side.saveScore) U.side.saveScore(); break;
    case 'exportAs': { const f = W().MAPStudioFormats; if (f && typeof f.exportAs === 'function') f.exportAs(arg); break; } // ((tlq-formats))
    case 'exportMix': { const f = W().saveMix; if (typeof f === 'function') f(); break; }
    case 'exportVideo': clickEl('vidSave'); break;
    case 'exportProject': clickEl('projExportNow'); break;
    case 'grid': if (U) U.grid = arg; break;
    case 'agrid': run('arrangeGrid', { div: arg }); break;
    case 'snap': if (U) U.snapOn = !U.snapOn; break;
    case 'tool': if (U && U.tool) U.tool(arg); break;
    case 'others': if (U && U.side && U.side.setView) U.side.setView('others', !U.side.view.others); break;
    case 'rendered': if (U && U.side && U.side.setView) U.side.setView('rendered', U.side.view.rendered === false); break; // (1.1.5, pitch)
    case 'panel': { const tab = HAS_DOC && document.querySelector ? document.querySelector('html.tlq #tlqRail [data-panel="' + arg + '"]') : null; if (tab) tab.click(); else if (U && U.showPanel) U.showPanel(arg); break; } // ((1.1.15) as a click on its icon: the side bar opens with it
    case 'panel1': if (U && U.showPanel) U.showPanel(arg, true); break;
    case 'resetDetune': resetDetune(); break;
    case 'smartQuant': smartQuant(); break;
    case 'silences': scriptSilences(); break;
    case 'trackMute': case 'trackSolo': trackToggle(k); break;
    case 'newTrack': newTrack(); break;
    case 'track': goTrack(+arg); break;
    case 'deleteTrack': { const c = curChoice(); if (c && U && U.askDelete) U.askDelete(c); else say('No track is being edited', 2000); break; } // ((1.1.5, solid round 2)
    case 'play': if (!playing()) try { HOST().toggle(); } catch (e) {} break;
    case 'pause': if (playing()) try { HOST().toggle(); } catch (e) {} break;
    case 'stop': stop(); break;
    case 'record': record(); break;
    case 'back': resetToggle(); break;
    case 'loop': { const h = HOST(); if (h.loop) h.loop(); paintTr(true); break; }
    case 'loopSel': loopSelection(); break;
    case 'metronome': metronome(); break;
    case 'seekStart': seekSec(0); break;
    case 'seekEnd': seekEnd(); break;
    case 'seekMeasure': seekMeasure(); break;
    case 'abort': abortScripts(); break;
    case 'sMerge': scriptMerge(); break;
    case 'sSplit': scriptSplit(); break;
    case 'sScale': scriptScale(); break;
    case 'sRandom': scriptRandom(); break;
    case 'sSkip': skipPlay(); break;
    case 'sSmooth': smoothPlay(); break;
    case 'helpOnline': try { W().open('https://sv2.docs.dreamtonics.com/en/', '_blank', 'noopener'); } catch (e) {} break;
    case 'about': about(); break;
    default: break;
  }
  paintTr(true);
}

/* ---- the state the menus are made of, now ---- */
function state() {
  const U = UIo(), part = partNow(), sel = selNow(), S = new Set(sel), ns = notesNow();
  let side = null, view = {}, parts = [], choice = null, canSave = false, takesWhy = '';
  const panels = new Set(), tools = new Set(['select', 'draw']);
  try { side = U.side ? U.side.openId : null; { const L = W().MAPTlqLook, d = L && L.on && $('stInspector'); if (d && !side) side = d.classList.contains('se-closed') ? null : L.leftOpen || null; } // ((1.1.15) the one side bar's rail
    view = U.side ? U.side.view : {}; canSave = !!(U.side && U.side.canSave); } catch (e) {}
  for (const id of ['voice', 'props', 'effects', 'render', 'products', 'settings']) if (HAS_DOC && document.querySelector ? !!document.querySelector(':is(#veSideBar,#tlqRail) [data-panel="' + id + '"]') : true) panels.add(id); // (the side panels the editor has: their icons)
  if (W().MAPVocalCurves) { tools.add('pitchPoints'); tools.add('pitchCurves'); } // (vocalcurves.js's two modes)
  try { parts = (U.parts ? U.parts() : []).map(c => { let name = ''; try { const v = U.voice && U.voice.of ? U.voice.of(c) : null; name = v && v.name ? String(v.name) : ''; } catch (e) {} return { v: c.v, label: name && c.label && name !== c.label ? c.label + ' (' + name + ')' : c.label || name || 'Part' }; }); choice = U.choice; } catch (e) {}
  let takes = null; // (false: this part's singer has no takes, or it has no singer)
  try { takesWhy = U.side && U.side.why ? U.side.why('takes') : ''; takes = !!(U.side.caps() || {}).takes; } catch (e) {}
  let muteWhy = ''; // ((1.1.5, wf-ui) Modify → Mute Note: what the singer lacks
  let hold = ''; // ((1.1.5, wf-ui) the part holds still: why (MAPVocalUI.holdWhy)
  try { hold = U && U.holding ? String(U.holdWhy || 'Changing the voice…') : ''; } catch (e) { hold = ''; }
  try { muteWhy = part && U.side && U.side.why ? U.side.why('mute') || '' : ''; } catch (e) { muteWhy = ''; }
  const cur = curChoice(), tr = cur && cur.track ? cur.track : null, checks = {};
  let pm = null; // ((1.1.15) a vocal track with no voice yet: its own M and S (index.html partMix)
  try { pm = !tr && cur && cur.kind === 'score' && W().MAPVocalHost && typeof W().MAPVocalHost.partMix === 'function' ? W().MAPVocalHost.partMix(cur.t) : null; } catch (e) { pm = null; }
  let del = { on: false, why: 'No track is being edited' }; // ((1.1.5, solid round 2) Project → Delete Track: as the strip's right-click menu says it
  try { if (cur && U && U.canDelete) { const d = U.canDelete(cur); del = { on: !(d && d.why), why: (d && d.why) || '' }; } } catch (e) {}
  for (const [id, fn] of T.checks) { try { checks[id] = !!fn(); } catch (e) {} }
  const detuned = ns.filter(n => S.has(n.id) && n.attrs && +n.attrs.detune).length;
  let canProjects = false;
  try { canProjects = typeof listProjects === 'function' && typeof W().saveProject === 'function'; } catch (e) {}
  return {
    can, has, sel: sel.length, notes: ns.length, playing: playing(), rec: !!T.rec, loop: loopOn(), metro: T.metro, back: !!stopSel() && stopSel().value !== 'stay',
    tool: U && U.tool ? U.tool() : 'select', tools, grid: U ? U.grid : '1/16', snapOn: U ? U.snapOn : true, others: !!view.others, rendered: view.rendered !== false,
    side, panels, parts, choice, canSave, files: { mix: fileState('mixSave'), vid: fileState('vidSave'), proj: fileState('projExportNow') },
    recent: T.recent, muted: tr ? !!tr._muted : pm ? pm.mute : null, solo: tr ? !!tr._solo : pm ? pm.solo : null, detuned, running: !!(T.skip || T.smooth), smooth: canSmooth(),
    checks, studio: !!studioEditor()?.enabled /* ((1.1.15) the panels' places and the tool cards are the Studio layout's */, mac: MAC, takesWhy: takesWhy || '', takes, studioKeys: !!(W().MAPStudioTlqTools && W().MAPStudioTlqTools.enabled), muteWhy, canOpen: !!$('picker'), canImport: !!$('impPick'), exportAs: W().MAPStudioFormats && typeof W().MAPStudioFormats.menu === 'function' ? W().MAPStudioFormats.menu() : null, /* ((tlq-formats)) */ canProjects, part: !!part, del, hold,
  };
}

/* ===================================================================== drawing ===================================== */
const CSS = [
  // ((1.1.1, round 4) the app's own look — its theme colors (dark and light), its blue for what is lit, its menus'
  // and dialogs' surfaces, borders and corners; the layout and every button as they were (Studio 2's). The --vt-*
  // names are from when these were Studio 2's own grays)
  '#vtBar,#vtTr,.vt-menu,#vtDlg{--vt-bg:var(--bg);--vt-menu:var(--surface);--vt-hi:color-mix(in srgb,var(--fg) 10%,transparent);--vt-fg:var(--fg);--vt-dim:color-mix(in srgb,var(--muted) 60%,transparent);--vt-key:var(--muted);--vt-box:var(--surface);--vt-ink:color-mix(in srgb,var(--fg) 82%,var(--muted));--vt-icon:var(--muted);--vt-acc:var(--accent)}',
  '#vtBar{align-items:stretch;padding:0 4px;background:var(--vt-bg);font:400 13px/1 system-ui,sans-serif;color:var(--vt-ink);-webkit-user-select:none;user-select:none;white-space:nowrap;overflow:hidden}',
  '#vtBar>button{height:calc(100% - 6px);align-self:center;padding:0 10px;margin:0;border:0;border-radius:6px;background:none;color:inherit;font:inherit;cursor:default;flex:none}',
  '#vtBar>button:hover{background:var(--vt-hi);color:var(--vt-fg)}',
  '#vtBar>button[aria-expanded="true"]{background:color-mix(in srgb,var(--accent) 18%,transparent);color:var(--vt-acc)}',
  '#vtBar>button:focus-visible{outline:2px solid var(--vt-acc);outline-offset:-2px}',
  '.vt-menu{position:fixed;left:0;top:0;z-index:13;min-width:190px;padding:5px 0;box-sizing:border-box;background:var(--vt-menu);border:1px solid var(--line);border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.35);color:var(--vt-fg);font:400 13px/1 system-ui,sans-serif;-webkit-user-select:none;user-select:none;overflow-y:auto;overflow-x:hidden}',
  '.vt-menu[hidden]{display:none}',
  '.vt-h{display:flex;align-items:center;height:30px;padding:0 12px;color:var(--vt-fg);font-weight:600;white-space:nowrap}',
  '.vt-i{position:relative;display:flex;align-items:center;gap:30px;height:25px;padding:0 14px 0 30px;white-space:nowrap;cursor:default}',
  '.vt-i>span{flex:1 1 auto}',
  '.vt-i kbd{font:inherit;font-size:11px;color:var(--vt-key);flex:none}',
  '.vt-i>i{font-style:normal;color:var(--vt-key);flex:none;margin-right:-4px}',
  '.vt-i>b{position:absolute;left:11px;top:0;bottom:0;display:flex;align-items:center;font-weight:400;color:var(--vt-acc)}',
  '.vt-i.vt-hi{background:var(--vt-hi)}',
  '.vt-i.off{color:var(--vt-dim)}',
  '.vt-i.off kbd,.vt-i.off>i,.vt-i.off>b{color:var(--vt-dim)}',
  '.vt-sep{height:1px;margin:5px 0;background:var(--line)}',
  '#vtTr{align-items:center;justify-content:safe center;padding:0 8px;background:var(--vt-bg);border-bottom:1px solid var(--line);box-sizing:border-box;font:400 13px/1 system-ui,sans-serif;-webkit-user-select:none;user-select:none;white-space:nowrap;overflow:hidden}',
  '#vtTr .vt-b{display:inline-flex;align-items:center;justify-content:center;width:31px;height:30px;margin:0 1px;padding:0;border:0;border-radius:6px;background:none;color:var(--vt-icon);cursor:pointer;flex:none;transition:background .12s,color .12s}',
  '#vtTr .vt-b svg{width:19px;height:19px;fill:currentColor;stroke:none}',
  '#vtTr .vt-b svg.s{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}',
  '#vtTr .vt-b:hover{color:var(--vt-fg);background:var(--vt-hi)}',
  '#vtTr .vt-b:focus-visible,#vtTr .vt-f:focus-visible{outline:2px solid var(--vt-acc);outline-offset:-2px}',
  '#vtTr .vt-b[aria-pressed="true"]{color:var(--vt-acc);background:color-mix(in srgb,var(--accent) 18%,transparent)}',
  '#vtTr .vt-play[aria-pressed="true"]{color:var(--vt-acc)}',
  '#vtTr .vt-rec[aria-pressed="true"]{color:#e53935;background:color-mix(in srgb,#e53935 16%,transparent)}',
  '#vtTr .vt-box{display:inline-flex;align-items:stretch;height:28px;margin-left:16px;border-radius:6px;background:var(--vt-box);box-shadow:inset 0 0 0 1px var(--line);overflow:hidden;flex:none}',
  '#vtTr .vt-box>*{display:inline-flex;align-items:center;justify-content:center;height:28px;margin:0;padding:0 9px;border:0;border-left:1px solid var(--line);border-radius:0;background:none;box-sizing:border-box;font:500 18px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:var(--vt-ink);white-space:nowrap}',
  '#vtTr .vt-box>*:first-child{border-left:0}',
  '#vtTr .vt-box>.vt-b{width:38px;padding:0}',
  '#vtTr .vt-box>.vt-b:hover{color:var(--vt-fg);background:var(--vt-hi)}',
  '#vtTr .vt-box>.vt-b[aria-pressed="true"]{color:var(--vt-acc);background:color-mix(in srgb,var(--accent) 20%,transparent)}',
  '#vtTr .vt-f{cursor:pointer;outline:none}',
  '#vtTr .vt-f:hover{color:var(--vt-fg);background:var(--vt-hi)}',
  '#vtTr .vt-f.vt-bpm{cursor:ns-resize}',
  '#vtTr .vt-f.off{cursor:default}',
  '#vtTr .vt-f.off:hover{color:var(--vt-ink);background:none}',
  '#vtTr .vt-f:focus-visible{box-shadow:inset 0 0 0 2px var(--vt-acc)}',
  '#vtTr .vt-box input{width:70px;height:24px;margin:0;padding:0 4px;border:1px solid var(--vt-acc);border-radius:4px;background:var(--bg);color:var(--vt-fg);font:500 16px/1 system-ui,sans-serif;text-align:center;box-sizing:border-box;-webkit-user-select:text;user-select:text}',
  '#vtTr .vt-time{min-width:100px}',
  // (a narrow editor — the app's panel open beside it: the bar and the transport close up instead of going out of sight)
  '#vtBar.vt-tight>button{padding:0 6px;font-size:12px}',
  '#vtTr.vt-tight .vt-b{width:26px;margin:0}',
  '#vtTr.vt-tight .vt-box{margin-left:8px}',
  '#vtTr.vt-tight .vt-box>*{padding:0 6px;font-size:15px}',
  '#vtTr.vt-tight .vt-box>.vt-b{width:30px}',
  '#vtTr.vt-tight .vt-time{min-width:84px}',
  'html:not(.studio) #vtDlg{width:min(360px,86vw);padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--vt-fg);box-shadow:0 16px 48px rgba(0,0,0,.4);font:400 13px/1.35 system-ui,sans-serif}',
  'html:not(.studio) #vtDlg::backdrop{background:rgba(0,0,0,.5)}',
  'html:not(.studio) #vtDlg h3{margin:0 0 8px;font-size:14px;font-weight:600;color:var(--vt-fg)}',
  'html:not(.studio) #vtDlg p{margin:0 0 10px;color:var(--muted);white-space:pre-line}',
  'html:not(.studio) #vtDlg .vt-row{display:flex;align-items:center;gap:10px;margin:0 0 10px}',
  'html:not(.studio) #vtDlg .vt-row>label{flex:0 0 46%;color:var(--vt-ink)}',
  'html:not(.studio) #vtDlg .vt-row>input[type=text],html:not(.studio) #vtDlg .vt-row>input[type=number],html:not(.studio) #vtDlg .vt-row>select{flex:1 1 auto;min-width:0;height:26px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--vt-fg);font:inherit;box-sizing:border-box}',
  'html:not(.studio) #vtDlg .vt-row>input[type=text]:focus-visible,html:not(.studio) #vtDlg .vt-row>input[type=number]:focus-visible,html:not(.studio) #vtDlg .vt-row>select:focus-visible{outline:2px solid var(--vt-acc);outline-offset:1px}',
  'html:not(.studio) #vtDlg .vt-row>input[type=range]{flex:1 1 auto;min-width:0}',
  'html:not(.studio) #vtDlg .vt-row>output{flex:0 0 auto;min-width:64px;text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}',
  'html:not(.studio) #vtDlg .vt-row>input[type=checkbox]{width:16px;height:16px;margin:0;-webkit-appearance:auto;appearance:auto;accent-color:var(--vt-acc)}',
  'html:not(.studio) #vtDlg .vt-row>input[type=checkbox]::before{display:none}',
  'html:not(.studio) #vtDlg .vt-btns{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}',
  'html:not(.studio) #vtDlg .vt-btns button{height:28px;padding:0 14px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--vt-fg);font:inherit;cursor:pointer}',
  'html:not(.studio) #vtDlg .vt-btns button:hover{border-color:var(--vt-acc)}',
  'html:not(.studio) #vtDlg button:disabled{opacity:.45;cursor:default}',
  'html:not(.studio) #vtDlg .vt-btns button.vt-ok{border-color:var(--vt-acc);background:var(--vt-acc);color:var(--bg)}',
  'html:not(.studio) #vtDlg .vt-btns button.vt-ok:hover{filter:brightness(1.08)}',
  'html:not(.studio) #vtDlg .vt-btns .vt-grow{flex:1 1 auto}',
].join('\n');
const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.6v14.8L19.4 12z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.6" y="5.6" width="12.8" height="12.8" rx="1.4"/></svg>',
  rec: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.8"/></svg>',
  rew: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.6 6.2v11.6L3.4 12zM20.8 6.2v11.6L12.6 12z"/></svg>',
  ffw: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 6.2v11.6l8.2-5.8zM12.4 6.2v11.6l8.2-5.8z"/></svg>',
  loop: '<svg class="s" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.6 9.5A7 7 0 1 0 19 13.5"/><path d="M19.2 4.8v4.9h-4.9"/></svg>',
  metro: '<svg class="s" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 3.6h5.6l3.6 16.8H5.6z"/><path d="M7.4 16.4h9.2"/><path d="M12 15l5.4-8.6"/></svg>',
  back: '<svg class="s" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.2v1.6M5 8.6v1.6M5 13v1.6M5 17.4v1.6"/><path d="M19 4.5v15"/><path d="M15.6 12H8.6M11.4 9l-3 3 3 3"/></svg>',
};
const mk = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const stopEv = el => { for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'click', 'contextmenu']) el.addEventListener(ev, e => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }); el.addEventListener('wheel', e => { if (!e.ctrlKey) e.stopPropagation(); }, { passive: true }); };
const MENUS = ['File', 'Edit', 'View', 'Modify', 'Auto-Process', 'Project', 'Transport', 'Scripts', 'Help'];
/* ((1.1.15) The menus' names in the room there is (the Studio layout; w: the bar's width): level 1 has less air, 2 smaller
   letters, 3 keeps the last names in "…". What they need is worked out from the names' own widths, measured once. */
const MENU_PAD = [[7, 9, 1], [7, 5, 0], [4, 4, 0]]; // (studio-editor.css: the bar's own edge, a name's, between two)
const moreMenus = () => { // (the "…" itself: made when the Studio layout first shows the bar)
  const b = T.el.menus = mk('button', 'vt-menus'); b.type = 'button'; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  b.title = 'More menus'; b.setAttribute('aria-label', 'More menus'); b.setAttribute('role', 'menuitem'); b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
  b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); if (T.open >= T.gone) menuClose(); else menuOpen(MENUS.length); });
  b.addEventListener('pointerenter', () => { if (T.open >= 0 && T.open < T.gone) menuOpen(MENUS.length); });
  b.addEventListener('keydown', e => titleKey(e, MENUS.length));
  T.el.bar.appendChild(b);
  return b;
};
/* A menu's title in the bar (behind "…": that button), and the keys on it while no menu is open. */
const titleOf = i => (i >= T.gone ? T.el.menus : T.el.items[i]);
function titleKey(e, i) {
  const k = e.key, n = Math.min(T.gone, MENUS.length), all = n + (T.gone < MENUS.length ? 1 : 0), at = Math.min(i, n);
  if (k === 'Enter' || k === ' ' || k === 'ArrowDown') menuOpen(i, false, true);
  else if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  else if (k === 'ArrowRight' || k === 'ArrowLeft') titleOf((at + (k === 'ArrowRight' ? 1 : all - 1)) % all)?.focus({ preventScroll: true });
  else if (k === 'Home' || k === 'End') titleOf(k === 'Home' ? 0 : all - 1)?.focus({ preventScroll: true });
  else return;
  e.preventDefault(); e.stopPropagation();
}
function menuFit(w) {
  const bar = T.el.bar, on = !!studioEditor()?.enabled;
  if (T.menuW === (on ? w : -1)) return;
  T.menuW = on ? w : -1;
  let lv = 0, n = MENUS.length, x = 0;
  if (on) {
    if (!T.nameW) { const c = document.createElement('canvas').getContext?.('2d'); if (!c) return; c.font = '510 12px ' + (getComputedStyle(bar).fontFamily || 'sans-serif'); T.nameW = MENUS.map(t => c.measureText(t).width); }
    const wide = (k, m) => { const [a, b, g] = MENU_PAD[k]; let v = 2 * a; for (let i = 0; i < m; i++) v += T.nameW[i] * (k === 2 ? 11 / 12 : 1) + 2 * b + g; return v; };
    while (lv < 2 && wide(lv, n) > w) lv++;
    if (wide(lv, n) > w) { while (n > 1 && wide(lv, n) + 28 > w) n--; x = wide(lv, n) - 4; lv = 3; }
  }
  if (lv === T.menuLv && n === T.gone) return;
  const same = T.menuLv === 3 && lv === 3;
  T.menuLv = lv;
  bar.classList.toggle('vt-m1', lv > 0); bar.classList.toggle('vt-m2', lv > 1);
  if (T.open >= Math.min(n, T.gone)) menuClose(); // (its name moves)
  T.gone = n;
  T.el.items.forEach((b, i) => b.classList.toggle('vt-gone', i >= n));
  const m = T.el.menus || (on ? moreMenus() : null);
  if (!m) return;
  m.hidden = !on; m.classList.toggle('on', lv === 3);
  if (lv === 3) { if (!same) m.style.transition = 'none'; m.style.setProperty('--x', Math.round(x) + 'px'); if (!same) { void m.offsetWidth; m.style.transition = ''; } }
}
/* The controls under them, in the same way: under each of these widths a pair more is left to the Transport menu */
const TR_W = [620, 440, 385, 332, 280, 234, 172]; // (the last two, an editor between two docked plugins: the time signature, then the tempo; both stand over the notes too)
function transportFit(w) {
  const tr = T.el.tr, lv = studioEditor()?.enabled ? TR_W.filter(x => w < x).length : w < TR_W[0] ? 1 : 0;
  if (T.trLv === lv) return;
  T.trLv = lv;
  ['vt-tight', 'vt-t2', 'vt-t3', 'vt-t4', 'vt-t5', 'vt-t6', 'vt-t7'].forEach((c, i) => tr.classList.toggle(c, i < lv));
}
function build() {
  if (!HAS_DOC || T.el.bar) return;
  const st = mk('style'); st.id = 'vt-style'; st.textContent = CSS; document.head.appendChild(st);
  const bar = T.el.bar = mk('div'); bar.id = 'vtBar'; bar.setAttribute('role', 'menubar'); bar.setAttribute('aria-label', 'The editor\'s menus');
  T.el.items = []; T.gone = 9; T.menuLv = 0;
  MENUS.forEach((name, i) => {
    const b = mk('button', '', name);
    b.type = 'button'; b.setAttribute('role', 'menuitem'); b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); if (T.open === i) menuClose(); else menuOpen(i); }); // (a press opens it, as a menu bar does; again: closed)
    b.addEventListener('pointerenter', () => { if (T.open >= 0 && T.open !== i) menuOpen(i); }); // (one open: moving over the bar switches)
    b.addEventListener('keydown', e => titleKey(e, i));
    T.el.items.push(b); bar.appendChild(b);
  });
  stopEv(bar);
  bar.addEventListener('scroll', () => { if (T.open >= 0) { menuPlace(); subClose(); } });
  const pop = T.el.pop = mk('div', 'vt-menu'); pop.setAttribute('role', 'menu'); pop.hidden = true;
  const sub = T.el.subPop = mk('div', 'vt-menu'); sub.setAttribute('role', 'menu'); sub.hidden = true;
  pop.addEventListener('scroll', () => { if (T.sub && studioEditor()?.enabled && T.sub.scroll !== pop.scrollTop) subClose(); });
  for (const m of [pop, sub]) { stopEv(m); m.addEventListener('pointerdown', e => e.preventDefault()); }
  // the transport
  const tr = T.el.tr = mk('div'); tr.id = 'vtTr'; tr.setAttribute('role', 'toolbar'); tr.setAttribute('aria-label', 'Transport');
  const B = (cls, icon, label, fn) => { const b = mk('button', 'vt-b ' + cls); b.type = 'button'; b.innerHTML = ICONS[icon]; b.title = label; b.setAttribute('aria-label', label); b.addEventListener('click', e => { e.stopPropagation(); fn(e); if (e.detail) b.blur(); }); /* ((1.1.15) pressed by a key (detail 0): the focus stays on it */ return b; };
  T.el.play = B('vt-play', 'play', 'Play (Space)', () => { try { HOST().toggle(); } catch (e) {} paintTr(true); });
  T.el.stop = B('vt-stop', 'stop', 'Stop (Ctrl+Space)', () => stop());
  T.el.rec = B('vt-rec', 'rec', 'Record notes from a MIDI keyboard (Numpad *)', () => record());
  T.el.rew = B('vt-rew', 'rew', 'Seek to the Beginning', () => seekSec(0));
  T.el.ffw = B('vt-ffw', 'ffw', 'Seek to the End (Ctrl+End)', () => seekEnd());
  T.el.loop = B('vt-loop', 'loop', 'Loop Mode (Alt+L): the section set in Settings → Loop a section', () => doAct('loop'));
  tr.append(T.el.play, T.el.stop, T.el.rec, T.el.rew, T.el.ffw, T.el.loop);
  const box1 = mk('div', 'vt-box vt-box1'), box2 = mk('div', 'vt-box');
  // (the boxes with a value are not <button>s: the tempo and the time signature are typed in place, and a text field
  // inside a button doesn't take typing. A span that acts as a button: Enter / Space press it)
  // ((1.1.1) never focused by the mouse: a box clicked and then Space pressed would be pressed again, not play / pause)
  const field = (cls, text, label) => { const f = mk('span', 'vt-f ' + cls, text); f.tabIndex = 0; f.setAttribute('role', 'button'); f.setAttribute('aria-label', label); f.addEventListener('pointerdown', e => { if (!f._typing) e.preventDefault(); }); f.addEventListener('keydown', e => { if (f._typing) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); f.dispatchEvent(new MouseEvent('click', { bubbles: true })); } }); return f; };
  T.el.meter = field('vt-meter', '4/4', 'Time signature');
  T.el.bpm = field('vt-bpm', '120.00', 'Tempo');
  T.el.metro = B('vt-metro', 'metro', 'Metronome (Alt+M)', () => metronome());
  box1.append(T.el.meter, T.el.bpm, T.el.metro);
  T.el.time = field('vt-time', '00:00:00', 'Time');
  T.el.time.addEventListener('click', e => { e.stopPropagation(); T.clockMode = T.clockMode === 'time' ? 'bars' : 'time'; try { localStorage.setItem('map-vocal-clock', T.clockMode); } catch (er) {} const M = W().MAPMotion, go = () => paintTr(true); if (M && M.words && studioEditor()?.enabled) M.words(T.el.time, go); else go(); });
  T.el.back = B('vt-back', 'back', '', () => resetToggle());
  box2.append(T.el.time, T.el.back);
  tr.append(box1, box2);
  stopEv(tr);
  fieldMeter(T.el.meter); fieldBpm(T.el.bpm);
  try { if (localStorage.getItem('map-vocal-clock') === 'bars') T.clockMode = 'bars'; } catch (e) {}
  const d = T.el.dlg = mk('dialog'); d.id = 'vtDlg'; d.setAttribute('aria-labelledby', 'vtDlgT'); // (put on the page when first asked: this file runs in the page's <head>, before there is a body)
}
/* the time signature box: a click types a new one (setMeter, at the playhead's place) */
function fieldMeter(el) {
  el.addEventListener('click', e => {
    e.stopPropagation();
    if (el._typing || !partNow()) return; // ((1.1.1, round 3) no editing (a click that came after the editing ended): nothing to type into
    if (!has('setMeter')) { say('Changing the time signature ' + WHY.arrange.toLowerCase(), 2400); return; }
    typeIn(el, el.textContent, v => { const m = P.parseMeter(v); if (!m) { say('A time signature like 3/4 or 6/8', 2400); return; } run('setMeter', m); }, e.detail === 0);
  });
}
/* the tempo box: a click types a new one; a drag up / down changes it (Shift: by hundredths) — setTempo once, at the end */
function fieldBpm(el) {
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.stopPropagation(); e.preventDefault();
    if (!has('setTempo')) { T.drag = null; return; }
    const part = partNow(), base = part ? P.tempoAt(part, P.tickOf(part, nowSec())) : 120;
    T.drag = { y: e.clientY, base, v: base, moved: false, id: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch (er) {}
  });
  el.addEventListener('pointermove', e => {
    const d = T.drag;
    if (!d || d.id !== e.pointerId) return;
    const dy = d.y - e.clientY;
    if (!d.moved && Math.abs(dy) < 3) return;
    d.moved = true;
    const v = e.shiftKey ? d.base + dy * 0.01 : Math.round(d.base + dy / 2);
    const R = P.bpmRange();
    d.v = Math.max(R[0], Math.min(R[1], Math.round(v * 100) / 100)); // ((1.1.1, round 3) never shown past what the tempo can be
    el.textContent = P.bpmText(d.v);
  });
  const end = e => {
    const d = T.drag;
    if (!d || d.id !== e.pointerId) return;
    T.drag = null;
    try { el.releasePointerCapture(e.pointerId); } catch (er) {}
    if (e.type === 'pointercancel') { paintTr(true); return; }
    if (d.moved) { el._dragged = true; if (d.v !== d.base) run('setTempo', { bpm: d.v }); paintTr(true); } // (a drag: one change, at the end — the click after it types nothing)
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('click', e => {
    e.stopPropagation();
    if (el._dragged) { el._dragged = false; return; }
    if (el._typing || !partNow()) return; // ((1.1.1, round 3) no editing (the release of a drag the end of the editing let go): nothing to type into
    if (!has('setTempo')) { say('Changing the tempo ' + WHY.arrange.toLowerCase(), 2400); return; }
    typeIn(el, el.textContent, v => { const b = P.parseBpm(v); if (b == null) { say(P.bpmWords(), 2400); return; } run('setTempo', { bpm: b }); }, e.detail === 0);
  });
}
/* A box's value typed in place: Enter or leaving it — done; Esc — as it was. */
function typeIn(el, value, done, keys) { // (keys: opened by a key: the focus goes back to the box after)
  if (el._typing) return;
  const inp = mk('input'), was = el.textContent;
  inp.type = 'text'; inp.value = value; inp.setAttribute('aria-label', el.getAttribute ? el.getAttribute('aria-label') || '' : '');
  const st = studioEditor()?.enabled && el.getBoundingClientRect().width; // ((1.1.15) typed right where the value stands: the box keeps its width, or the whole row moved aside and back
  if (st) el.style.width = st + 'px';
  el._typing = true; el.textContent = ''; el.appendChild(inp);
  let over = false;
  const fin = ok => { if (over) return; over = true; const v = inp.value; el._typing = false; el.textContent = was; if (st) el.style.width = ''; if (ok && v !== value) done(v); paintTr(true); };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing === true || e.keyCode === 229) return; /* ((1.1.5, hunt3) an input method's own Enter / Escape (full-width digits typed with one): the box stays open, as the other boxes do */ if (e.key === 'Enter') { e.preventDefault(); fin(true); if (keys) el.focus({ preventScroll: true }); } else if (e.key === 'Escape') { e.preventDefault(); fin(false); if (keys) el.focus({ preventScroll: true }); } });
  inp.addEventListener('blur', () => fin(true));
  inp.addEventListener('pointerdown', e => e.stopPropagation());
  inp.focus(); if (inp.select) inp.select();
}

/* ---- the menus on the page ---- */
const studioEditor = () => typeof window !== 'undefined' && window.MAPStudioEditor;
function dismissMenu(menu) {
  if (!menu || studioEditor()?.menuMotion?.(menu, false)) return;
  menu.hidden = true; menu.textContent = '';
}
function menuOpen(i, again, keys) {
  if (!T.el.pop) return;
  const from = again ? -1 : T.open, closing = !again && T.open < 0 && !T.el.pop.hidden; // (closing: the one before is still fading)
  if (T.open !== i) recentLoad();
  const subK = again && T.open === i && T.sub ? T.sub.k : null, subHi = subK != null ? T.sub.hi : -1; // (built again while open — the saved projects came, something changed: an open submenu stays open)
  T.open = i;
  T.model = P.menus(state());
  const M = T.menu = T.model[i] || { items: MENUS.map((label, k) => ({ label, on: true, menu: k })).slice(T.gone) }; // ((1.1.15) behind "…": the names left out, each opens its menu in this one's place
  T.el.items.forEach((b, k) => b.setAttribute('aria-expanded', k === i ? 'true' : 'false'));
  if (T.el.menus) T.el.menus.setAttribute('aria-expanded', String(i >= T.gone));
  if (T.el.bar.contains(document.activeElement)) titleOf(i)?.focus({ preventScroll: true }); // ((1.1.15) the keyboard's mark goes along: it stayed on the first title
  subClose();
  if (!again) T.hi = keys ? P.nextItem(M.items, -1, 1) : -1;
  const pop = T.el.pop, put = () => { fillMenu(pop, M.items, false); hiPaint(); pop.hidden = false; menuPlace(); };
  // ((1.1.15) from one menu to the next the box glides over and its rows cross-fade: it went and came again between every two
  if (from >= 0 && from !== i && studioEditor()?.menuGlide) studioEditor().menuGlide(pop, put);
  else { if (closing && T.was !== i && studioEditor()?.enabled) W().MAPMotion?.echo(pop); put(); if (!again) studioEditor()?.menuMotion?.(pop, true); }
  T.sig = sigOf(M.items);
  if (subK != null && M.items[subK] && M.items[subK].sub && M.items[subK].on) { subOpen(subK, [...pop.children].find(r => r._k === subK)); if (T.sub) { T.sub.hi = Math.min(subHi, M.items[subK].sub.length - 1); hiPaint(); } }
}
/* The open menu under its name in the bar (again when the bar moved: the app's panel sliding away, the window resized). */
function menuPlace() {
  const pop = T.el.pop, R = T.barRect || { x: 0, y: 0, h: 26 }, btn = titleOf(T.open), app = pop && pop.parentNode;
  if (!pop || !btn) return;
  const vw = app && app.clientWidth > 0 ? app.clientWidth : 1e5, vh = app && app.clientHeight > 0 ? app.clientHeight : 1e5;
  const x = Math.max(0, Math.min(R.x + (btn === T.el.menus ? parseFloat(btn.style.getPropertyValue('--x')) || 0 : (btn.offsetLeft || 0) - (T.el.bar.scrollLeft || 0)), vw - (pop.offsetWidth || 240) - 2)), y = R.y + R.h;
  pop.style.maxHeight = Math.max(120, vh - y - 6) + 'px';
  T.menuPos = { x: Math.round(x), y: Math.round(y) };
  pop.style.transform = 'translate(' + T.menuPos.x + 'px,' + T.menuPos.y + 'px)';
  T.placed = R.x + ',' + R.y + ',' + R.w;
}
const sigOf = items => JSON.stringify(items.map(x => (x ? [x.label || x.h, x.on, x.check, x.sub ? x.sub.length : -1] : 0)));
function menuClose() {
  if (T.open < 0) return;
  T.was = T.open; T.open = -1; T.hi = -1; subClose();
  dismissMenu(T.el.pop);
  for (const b of [...(T.el.items || []), T.el.menus]) if (b) b.setAttribute('aria-expanded', 'false');
}
function subClose() { if (T.sub) { T.sub = null; dismissMenu(T.el.subPop); } }
function fillMenu(box, items, isSub) {
  box.textContent = '';
  items.forEach((x, k) => {
    if (!x) { box.appendChild(mk('div', 'vt-sep')); return; }
    if (x.h) { const h = mk('div', 'vt-h', x.h); h.setAttribute('role', 'presentation'); box.appendChild(h); return; }
    const row = mk('div', 'vt-i' + (x.on ? '' : ' off'));
    row.setAttribute('role', x.check != null ? 'menuitemcheckbox' : 'menuitem');
    if (x.check != null) row.setAttribute('aria-checked', x.check ? 'true' : 'false');
    if (!x.on) row.setAttribute('aria-disabled', 'true');
    const tip = !x.on && x.why ? x.why : x.title || '';
    if (tip) row.title = tip; else if (isSub && String(x.label).length > 30) row.title = x.label; // (a long name is cut in the Studio layout)
    if (x.check) row.appendChild(mk('b', '', '✓'));
    row.appendChild(mk('span', '', x.label));
    if (x.sub || x.menu != null) { row.appendChild(mk('i', '', '›')); row.setAttribute('aria-haspopup', 'true'); }
    else if (x.key) row.appendChild(mk('kbd', '', studioEditor()?.enabled && UIo().keyText ? UIo().keyText(x.key.replace(/, shortcut.*/, '')).replace(/\+/g, ' + ').replace(/\b(Right|Left|Up|Down)$/, k => ({ Right: '→', Left: '←', Up: '↑', Down: '↓' })[k]) : P.keyLabel(x.key, MAC))); // ((1.1.15) named as the right-click menus name them
    row.addEventListener('pointerenter', () => { if (isSub) { T.sub.hi = k; hiPaint(); return; } T.hi = k; hiPaint(); if (x.sub && x.on) subOpen(k, row); else subClose(); });
    row.addEventListener('click', e => { e.stopPropagation(); choose(x, row, k, isSub); });
    row._k = k;
    box.appendChild(row);
  });
}
function choose(x, row, k, isSub, keys) {
  if (!x || !x.on) return;
  if (x.menu != null) { menuOpen(x.menu, false, keys); return; }
  if (x.sub) { if (!isSub) subOpen(k, row, true); return; }
  menuClose();
  doAct(x.act);
}
function subOpen(k, row, keys) {
  const M = T.menu, x = M && M.items[k];
  if (!x || !x.sub || !x.on) return;
  if (T.sub && T.sub.k === k) { if (keys) { T.sub.hi = P.nextItem(x.sub, -1, 1); hiPaint(); } return; }
  const sp = T.el.subPop, glide = T.sub && !sp.hidden && studioEditor()?.menuGlide;
  T.sub = { k, items: x.sub, hi: keys ? P.nextItem(x.sub, -1, 1) : -1 };
  const put = () => subPut(x, row);
  if (glide) glide(sp, put); else { put(); studioEditor()?.menuMotion?.(sp, true); }
  hiPaint();
  if (T.el.pop) T.el.pop.setAttribute('aria-activedescendant', '');
}
function subPut(x, row) {
  const sp = T.el.subPop, pop = T.el.pop, app = sp.parentNode;
  fillMenu(sp, x.sub, true);
  sp.hidden = false;
  const vw = app && app.clientWidth > 0 ? app.clientWidth : 1e5, vh = app && app.clientHeight > 0 ? app.clientHeight : 1e5;
  sp.style.maxHeight = Math.max(120, studioEditor()?.enabled ? Math.round(vh * .6) : vh - 8) + 'px'; // ((1.1.15) forty tracks: the list scrolls beside its menu, it was as high as the window
  const w = sp.offsetWidth || 200, h = sp.offsetHeight || 100;
  let left, right, top;
  if (studioEditor()?.enabled && T.menuPos && row) {
    // A pointer or arrow key can reach a submenu during the parent's tween.
    // The row's layout offset is independent of that temporary scale.
    left = T.menuPos.x; right = left + pop.offsetWidth;
    T.sub.scroll = pop.scrollTop;
    top = T.menuPos.y + row.offsetTop - T.sub.scroll;
  } else {
    const ar = app && app.getBoundingClientRect ? app.getBoundingClientRect() : { left: 0, top: 0 };
    const rr = row && row.getBoundingClientRect ? row.getBoundingClientRect() : { left: 0, right: 200, top: 0 };
    left = rr.left - ar.left; right = rr.right - ar.left; top = rr.top - ar.top;
  }
  const x0 = right - 2 + w > vw ? Math.max(0, left - w + 2) : right - 2;
  const y0 = Math.max(0, Math.min(top - 5, vh - h - 4));
  sp.style.transform = 'translate(' + Math.round(x0) + 'px,' + Math.round(y0) + 'px)';
  if (studioEditor()?.enabled) { const on = sp.querySelector('[aria-checked=true]'); sp.scrollTop = on ? on.offsetTop - (sp.clientHeight - on.offsetHeight) / 2 : 0; } // (the ticked one in sight)
}
function hiPaint() {
  const rows = (box, hi) => { for (const r of box.children) if (r._k != null) r.classList.toggle('vt-hi', r._k === hi); };
  if (T.el.pop) rows(T.el.pop, T.sub ? T.sub.k : T.hi);
  if (T.el.subPop && T.sub) rows(T.el.subPop, T.sub.hi);
}
/* the keys while a menu is open: up / down, Home / End, right (a submenu, or the next menu), left, Enter, Esc */
function menuKey(e) {
  const k = e.key, M = T.menu;
  if (!M) { menuClose(); return; }
  if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta') return;
  e.preventDefault(); e.stopImmediatePropagation(); // (no key reaches the notes behind an open menu: not the editor's, not vocalcurves.js's)
  const S = T.sub;
  if (k === 'Escape') { if (S) { subClose(); hiPaint(); } else menuClose(); return; }
  if (k === 'Tab') { menuClose(); return; }
  if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End') {
    const dir = k === 'ArrowDown' || k === 'Home' ? 1 : -1, end = k === 'Home' || k === 'End'; // (Home, End: the first, the last)
    if (S) S.hi = P.nextItem(S.items, end ? -1 : S.hi, dir); else T.hi = P.nextItem(M.items, end ? -1 : T.hi, dir);
    hiPaint();
    if (studioEditor()?.enabled) {
      const box = S ? T.el.subPop : T.el.pop, item = box.querySelector('.vt-hi');
      if (item && box.scrollHeight > box.clientHeight) {
        const top = item.offsetTop, bottom = top + item.offsetHeight;
        if (top < box.scrollTop + 5) box.scrollTop = top - 5;
        else if (bottom > box.scrollTop + box.clientHeight - 5) box.scrollTop = bottom - box.clientHeight + 5;
      }
    }
    return;
  }
  if (k === 'ArrowRight') {
    const x = !S && T.hi >= 0 ? M.items[T.hi] : null;
    if (x && x.sub && x.on) { const row = [...T.el.pop.children].find(r => r._k === T.hi); subOpen(T.hi, row, true); return; }
    menuOpen(x && x.menu != null ? x.menu : T.open < MENUS.length ? (T.open + 1) % MENUS.length : T.gone, false, true); return;
  }
  if (k === 'ArrowLeft') { if (S) { subClose(); hiPaint(); return; } menuOpen(T.open < MENUS.length ? (T.open + MENUS.length - 1) % MENUS.length : T.gone - 1, false, true); return; }
  if (k === 'Enter' || k === ' ') {
    if (S) { const x = S.items[S.hi]; if (x) choose(x, null, S.hi, true); return; }
    const x = M.items[T.hi];
    if (x) { const row = [...T.el.pop.children].find(r => r._k === T.hi); choose(x, row, T.hi, false, true); }
  }
}

/* ---- a small dialog of the editor's look: ask({ title, text, fields: [{ id, kind: 'number' | 'range' | 'check' |
   'select' | 'text', label, value, min, max, step, options: [[value, label, on, why]], fmt, need }], ok, cancel, extra })
   (need: a text that has to be there; the main button is grayed without it; fmt: a slider's value in words, else as many
   decimals as its step has)
   → Promise<{ id: value …, _btn: 'ok' | 'extra' } | null> (null: cancelled) ---- */
function ask(o) {
  const d = T.el.dlg;
  if (!d || typeof d.showModal !== 'function') return Promise.resolve(null);
  if (!d.parentNode && document.body) document.body.appendChild(d);
  if (d.open) { const was = T.askNo; if (was) was(); } // ((1.1.15) one question at a time: the one that is up is answered with its Cancel (it never answered)
  const U = UIo(); if (U && U.floatsShut) try { U.floatsShut(); } catch (e) {}
  d.textContent = '';
  const h = mk('h3', '', o.title || ''); h.id = 'vtDlgT'; d.appendChild(h);
  if (o.text) d.appendChild(mk('p', '', o.text));
  const get = {}, needs = [], outs = [];
  for (const f of o.fields || []) {
    const row = mk('div', 'vt-row'), id = 'vtF' + f.id, lab = mk('label', '', f.label);
    lab.htmlFor = id; row.appendChild(lab);
    let inp;
    if (f.kind === 'select') {
      inp = mk('select');
      for (const [v, label, on, why] of f.options || []) { const op = mk('option', '', label); op.value = v; if (on === false) { op.disabled = true; if (why) op.title = why; } inp.appendChild(op); }
      inp.value = f.value; get[f.id] = () => inp.value;
    } else if (f.kind === 'check') { inp = mk('input'); inp.type = 'checkbox'; inp.checked = !!f.value; get[f.id] = () => inp.checked; }
    else {
      inp = mk('input'); inp.type = f.kind === 'range' ? 'range' : f.kind === 'number' ? 'number' : 'text';
      if (f.min != null) inp.min = f.min; if (f.max != null) inp.max = f.max; if (f.step != null) inp.step = f.step;
      inp.value = f.value; get[f.id] = () => (f.kind === 'text' ? inp.value : +inp.value);
    }
    inp.id = id; row.appendChild(inp);
    if (f.need) { needs.push([inp, v => !!v.trim()]); inp.maxLength = 80; }
    if (f.kind === 'range') { const out = mk('output'), dec = (String(f.step || 1).split('.')[1] || '').length, show = () => { out.textContent = f.fmt ? f.fmt(+inp.value) : (+inp.value).toFixed(dec); }; show(); inp.addEventListener('input', show); row.appendChild(out); outs.push([out, [f.min, f.max].map(v => (f.fmt ? f.fmt(+v) : (+v).toFixed(dec)))]); }
    d.appendChild(row);
    if (f.kind === 'number') { // ((1.1.15) what it takes, under it: with anything else OK is gray and the words are red (it was changed without a word once the window had closed)
      const want = mk('p', 'sw-want', f.wants || 'A whole number from ' + f.min + ' to ' + f.max), fits = v => /^\s*\d+\s*$/.test(v) && +v >= f.min && +v <= f.max;
      want.id = id + 'W'; inp.setAttribute('aria-describedby', want.id); d.appendChild(want); needs.push([inp, fits]);
      inp.addEventListener('input', () => { const bad = !fits(inp.value) && (!!inp.value || !!(inp.validity && inp.validity.badInput)); want.classList.toggle('bad', bad); inp.setAttribute('aria-invalid', String(bad)); });
    }
  }
  const btns = mk('div', 'vt-btns');
  return new Promise(res => {
    let done = false;
    const fin = btn => { if (done) return; done = true; T.askNo = null; let v = null; if (btn) { v = { _btn: btn }; for (const k of Object.keys(get)) v[k] = get[k](); } try { d.close(); } catch (e) {} res(v); };
    const add = (label, cls, fn) => { const b = mk('button', cls, label); b.type = 'button'; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); btns.appendChild(b); return b; };
    if (o.extra) { add(o.extra, '', () => fin('extra')); btns.appendChild(mk('span', 'vt-grow')); }
    if (o.cancel !== false) add('Cancel', '', () => fin(null));
    const ok = add(o.ok || 'OK', 'vt-ok', () => { if (!ok.disabled) fin('ok'); });
    const full = () => { ok.disabled = needs.some(([i, fits]) => !fits(String(i.value))); };
    for (const [i] of needs) i.addEventListener('input', full);
    full();
    d.appendChild(btns);
    d.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !(e.isComposing === true || e.keyCode === 229) && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); if (!ok.disabled) fin('ok'); } }; // ((1.1.5) not an input method's Enter (a project name typed in Japanese…): that one takes its word
    d.oncancel = e => { e.preventDefault(); fin(null); };
    d.onclose = () => { if (!d.open) fin(null); }; // (not the word of the question before it)
    T.askNo = () => fin(null);
    try { d.showModal(); } catch (e) { res(null); return; }
    // ((1.1.15) a value keeps the room of its longest word: the slider beside it stays as wide while it is dragged
    for (const [out, ends] of outs) { const now = out.textContent; let w = 0; for (const t of ends) { out.textContent = t; w = Math.max(w, out.offsetWidth || 0); } out.textContent = now; if (w) out.style.minWidth = w + 'px'; }
    const first = d.querySelector ? d.querySelector('input,select') : null;
    try { (first || ok).focus(); if (first && first.select && (first.type === 'text' || first.type === 'number')) first.select(); } catch (e) {}
  });
}

/* ((1.1.1, round 2) the editing ended (Done, or what was edited went — the last track removed, the score gone): a question
   of the menus' still open (Scale Selected Notes…, Seek to Measure…) goes as Cancel would, a box being typed in the
   transport is let go */
function askEnd() {
  const d = T.el.dlg;
  if (d && d.open) { try { d.close(); } catch (e) {} }
  if (!HAS_DOC) return;
  try { const a = document.activeElement; if (a && a.blur && ((T.el.tr && T.el.tr.contains && T.el.tr.contains(a)) || (T.el.bar && T.el.bar.contains && T.el.bar.contains(a)))) a.blur(); } catch (e) {}
}
/* ---- every frame the editor is drawn (its heads' place) ---- */
function frame() {
  const U = UIo(), G = U && U.G, t = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const pl = playing();
  if (G && isFinite(G.now) && (G.now !== T.clk.seen || pl !== T.playing)) { T.clk.sec = G.now; T.clk.seen = G.now; T.clk.at = t; } // (the roll's playhead: carried on from its last change while playing)
  T.playing = pl;
  if (!pl && G && isFinite(G.now)) T.still = G.now; // (Stop goes back to where it stood when Play was pressed)
  if (T.rec && T.rec.started && !pl && Date.now() - T.rec.at > 700) recEnd(); // (the song stopped: the take is done)
  if (T.metro && pl) metroRun();
  if (T.open >= 0 && (++T.tickN % 15 === 0)) { const M = P.menus(state())[T.open]; if (M && sigOf(M.items) !== T.sig) menuOpen(T.open, true); } // (what can be done changed while a menu is open: it shows that)
  paintTr(false);
}
function paintTr(force) {
  const el = T.el;
  if (!el.tr) return;
  // ((1.1.5, solid) the clock's text changes every frame while the song plays: its letters are changed in place (the text
  // node's own data), never a new text node — a node put in or taken out anywhere under the page's body has every
  // `body:has(…)` rule of index.html looked at again and the page's main boxes styled afresh, 1.2–1.6 ms of every frame
  // in the editor, measured)
  const part = partNow(), now = T.clk.sec, L = T.lastShown, set = (node, k, v) => { if (L[k] !== v || force) { L[k] = v; setText(node, v); } };
  const pr = (node, on) => { const v = on ? 'true' : 'false'; if (node.getAttribute('aria-pressed') !== v) node.setAttribute('aria-pressed', v); };
  const pl = playing();
  pr(el.play, pl);
  const ptl = pl ? 'Pause (Space)' : 'Play (Space)';
  if (el.play.title !== ptl) { el.play.title = ptl; el.play.setAttribute('aria-label', ptl); }
  pr(el.rec, !!T.rec); pr(el.loop, loopOn()); pr(el.metro, T.metro);
  const s = stopSel(), back = !!s && s.value !== 'stay';
  pr(el.back, back);
  const bt = 'Reset Playhead When Pausing: ' + (back ? 'on: a pause goes back to where it started playing' : 'off: a pause stays where it stopped') + ' (Settings → Playback → When playback stops)';
  if (el.back.title !== bt) { el.back.title = bt; el.back.setAttribute('aria-label', bt); }
  if (part) {
    const tick = P.tickOf(part, Math.max(0, now)), B = P.barAt(part, tick);
    if (!el.meter._typing) set(el.meter, 'm', B.num + '/' + B.den);
    if (!el.bpm._typing && !T.drag) set(el.bpm, 'b', P.bpmText(P.tempoAt(part, tick)));
    if (!el.time._typing) set(el.time, 't', T.clockMode === 'bars' ? P.barsText(part, now) : P.timeText(now));
  }
  const mOn = has('setMeter'), bOn = has('setTempo');
  el.meter.classList.toggle('off', !mOn); el.bpm.classList.toggle('off', !bOn);
  const mt = mOn ? 'Time signature at the playhead: click to change it' : 'Time signature at the playhead (changing it ' + WHY.arrange.toLowerCase() + ')';
  const btt = bOn ? 'Tempo at the playhead: click to type one, or drag up or down (Shift: finer)' : 'Tempo at the playhead (changing it ' + WHY.arrange.toLowerCase() + ')';
  if (el.meter.title !== mt) el.meter.title = mt;
  if (el.bpm.title !== btt) el.bpm.title = btt;
  const tt = T.clockMode === 'bars' ? 'Bars : beats : ticks. Click for the time' : 'Time (minutes : seconds : hundredths). Click for bars and beats';
  if (el.time.title !== tt) el.time.title = tt;
}

/* ---- the keys: Studio 2's that the editor leaves free (the page's keydown comes after this) ---- */
const typing = t => { const tag = t && t.tagName; return tag === 'TEXTAREA' || tag === 'SELECT' || !!(t && t.isContentEditable) || (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes(t.type)); };
const dialogUp = () => { try { return HAS_DOC && !!document.querySelector('dialog[open]'); } catch (e) { return false; } };
function keyOf(e) {
  const U = UIo();
  if (U && U.pure && U.pure.keyOf) return U.pure.keyOf(e);
  let k = String(e.key || ''); if (e.altKey && /^(Key|Digit)(.)$/.test(e.code || '')) k = e.code.slice(-1); if (k.length === 1) k = k.toUpperCase();
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + (e.altKey ? 'Alt+' : '') + k;
}
const KEYS = { 'Alt+M': 'metronome', 'Ctrl+N': 'new', 'Ctrl+O': 'open', 'Ctrl+Shift+S': 'saveAs', 'Ctrl+Shift+I': 'import', 'Alt+T': 'cmd:retakeNew', 'Shift+Alt+T': 'cmd:retakeCrop' };
P.KEYS = KEYS;
function onKey(e) {
  const U = UIo();
  if (!U || !U.active) { if (T.open >= 0) menuClose(); return; }
  if (T.open >= 0) { menuKey(e); return; }
  if (e.defaultPrevented || dialogUp() || typing(e.target)) return;
  let a = KEYS[keyOf(e)] || null;
  if (!a && (e.code === 'NumpadMultiply' || (e.key === '*' && !e.ctrlKey && !e.metaKey && !e.altKey))) a = 'record';
  if (!a) return;
  if (a.startsWith('cmd:') && !(has(a.slice(4)) && can(a.slice(4)))) return; // (the singer's AI retakes: only where they are)
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.repeat) return;
  doAct(a);
}

/* ---- joining the editor ---- */
function attach(ui) {
  if (!ui || typeof ui.registerHead !== 'function' || T.ui) return false;
  T.ui = ui; T.tickN = 0;
  if (HAS_DOC) {
    build();
    ui.registerHead({ id: 'menubar', order: 10, wide: true, height: () => studioEditor()?.enabled ? 32 : 26, el: T.el.bar, display: 'flex', place: r => { T.barRect = r; const tight = r.w < 600 && !studioEditor()?.enabled; if (T.el.bar._tight !== tight) { T.el.bar._tight = tight; T.el.bar.classList.toggle('vt-tight', tight); } menuFit(r.w); if (T.el.pop && T.el.pop.parentNode !== T.el.bar.parentNode && T.el.bar.parentNode) T.el.bar.parentNode.append(T.el.pop, T.el.subPop); if (T.open >= 0 && T.placed !== r.x + ',' + r.y + ',' + r.w) { menuPlace(); subClose(); } frame(); } });
    ui.registerHead({ id: 'transport', order: 20, wide: true, height: room => (room > 0 && room < 230 ? 0 : 44), el: T.el.tr, display: 'flex', place: r => { T.trRect = r; transportFit(r.w); } });
    // (on the window, before the page's and vocalcurves.js's own key listeners: this file is loaded before vocalcurves.js
    // — an open menu keeps every key; Studio 2's keys that nobody else has are taken here)
    if (typeof window.addEventListener === 'function') window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', e => { if (T.open < 0) return; const t = e.target, inside = n => !!n && !!n.contains && n.contains(t); if (!inside(T.el.bar) && !inside(T.el.pop) && !inside(T.el.subPop)) menuClose(); }, true);
    if (typeof addEventListener === 'function') addEventListener('blur', () => menuClose());
  }
  // Studio 2's commands the editor's keys and menus run by name (Ctrl+Space, Ctrl+End), and this file's own
  ui.registerCommand('stop', () => { stop(); return true; }, () => playing());
  ui.registerCommand('seekEnd', () => { seekEnd(); return true; });
  ui.registerCommand('seekStart', () => { seekSec(0); return true; });
  ui.registerCommand('metronome', () => { metronome(); return true; });
  ui.registerCommand('record', () => { record(); return true; });
  ui.registerCommand('loopSelection', () => { loopSelection(); return true; }, () => selNow().length > 0);
  if (ui.on) ui.on('mode', on => { if (!on) { menuClose(); skipStop(); smoothStop(); if (T.rec) recEnd(); metroStop(); askEnd(); T.drag = null; T.lastShown = {}; } }); // ((1.1.1, round 3) a tempo drag going on is let go — its release, should it come, changes nothing — and the boxes are written anew next time (the box showed the dragged tempo on)
  return true;
}

const API = {
  pure: P, attach,
  check: (id, fn) => { if (id && typeof fn === 'function') T.checks.set(String(id), fn); else if (id) T.checks.delete(String(id)); },
  open: name => { const i = ['File', 'Edit', 'View', 'Modify', 'Auto-Process', 'Project', 'Transport', 'Scripts', 'Help'].indexOf(name); if (i >= 0) menuOpen(i); },
  close: () => menuClose(),
  /* ((1.1.15) everything in the menus, for the search window (Ctrl + K, studio-tlq-tools.js): [{ menu, label, key, on, why, go }],
     what stands in a list of its own with that list's name before it */
  commands: () => {
    const out = [], put = (menu, x, under) => {
      if (!x || !x.label) return;
      const label = under + (x.find || x.label).replace(/…$/, ''); // (find: its name where the menu's heading isn't there to say which grid)
      if (x.sub) { for (const y of x.sub) put(menu, y, label + ' / '); return; }
      if (x.act) out.push({ menu, label, key: x.key || '', on: !!x.on, why: x.why || '', go: () => doAct(x.act) });
    };
    for (const m of P.menus(state())) for (const x of m.items) put(m.name, x, '');
    return out;
  },
  get metronome() { return T.metro; }, set metronome(v) { metronome(!!v); },
  get recording() { return !!T.rec; },
  _t: T, _state: () => state(), _act: a => doAct(a), _frame: () => frame(), _setText: setText, // ((1.1.5, solid) _setText: for the tests
};
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') { window.MAPVocalTop = API; if (window.MAPVocalUI && HAS_DOC) attach(window.MAPVocalUI); }
})();
