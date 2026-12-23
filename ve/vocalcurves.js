/* Multi Audio Player — the vocal editor's curves (1.0.29, editor; helper "ecurve" — made like Synthesizer V Studio 2 by
   helper "svpar", v129-notes/briefs/sv2-editor.md). All through window.MAPVocalUI (vocaleditui.js) and the session it
   holds (vocaledit.js); what is written is the part's pitch curve and params, as ever — each singer's own project gets
   them through its format adapter (Studio 2's own "pitch control" objects in a project stay untouched):
   - Pitch Control Points mode (Alt+3, tool 'pitchPoints'): the pitch curve's points on the roll. Double-click: a new
     point; click / Ctrl+click / Shift+drag or a drag over empty space: choose (white); drag a chosen point: move them
     (Shift: up and down only, Ctrl: along the time only, Ctrl+Shift: slowly); Ctrl+drag on empty space: draw a new
     curve; Delete: remove.
   - Pitch Control Curves mode (Alt+4, tool 'pitchCurves'): draw the pitch by hand over the roll — what is kept is the
     deviation in cents from the note under the pointer (or the nearest one), smoothed and thinned; drawing over a curve
     changes it; the right mouse button held erases (back to the note). One undo step a stroke: { t:'pitch', from, to, pts }.
   - the parameter panel (panel 'params'), as Studio 2's: a row "A ↔ B" — A is the parameter edited (white), B one shown
     behind it (grey), the button exchanges them; Pitch Deviation (the part's pitch curve, ±300 ' in sight) is one of
     them beside part.paramDefs; three tools — Control Point (as the mode above), Freehand (points are left along the
     stroke), Line (a point at each end); the right button erases; Linear / Cosine / Spline for the parameter edited
     (part.paramModes — see modeOf); Zoom (the number is dragged or wheeled; the scale's column is dragged to move what
     is in sight); the scale at the left; tabs at the bottom, up to three ("+", "×").
   - keys (see key(), below): Delete, Ctrl+Shift+A (Select All Parameters), Ctrl+Alt+A (Select Parameters for Notes),
     Ctrl+A / Ctrl+C / X / V for the panel's points, Alt+S (Simplify Parameters), Ctrl+B (Notes Panel), Alt+3, Alt+4.
   - the Notes Panel (Ctrl+B, panel 'props'; or Alt+double-click a note): (1.0.29, side panels) in the editor's side
     column, with Studio 2's sections — Pitch Mode, Vibrato ("Singer's default" = vib null), Expression ((1.1.5,
     exppad) Studio 2's Expression pad where the singer has one: padCtl), AI Retakes,
     Language, Phonemes, Note (Mute, Detune), then the singer's other per-note values; what a singer can't do is
     grayed with one plain line; several notes at once show "Mixed" where they differ. { t:'set', id, f }.
   The status bar's words go through MAPVocalUI.setHint, the colors come from MAPVocalUI.look() — where those are there.
   The top half is plain arithmetic and works under Node (tests/vocalcurves.test.js); the bottom half is the page side.

   How a curve is meant here (the contract's words, made exact):
   - part.pitch: [[tick, cents]] sorted. Points with a number make lines; a point whose cents is null breaks the line.
     Between two numbers the deviation goes straight from one to the other; anywhere else it is "none" (on the note).
   - part.params[id]: [[tick, value]] sorted; straight between points, held flat before the first and after the last; no
     points = the default everywhere. */
(function () {
'use strict';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const isNum = v => typeof v === 'number' && isFinite(v);

/* ------------------------------------------------------------------ strokes */

/* A stroke of the mouse on a grid of ticks: every move fills the grid places between the last point and the new one
   (straight between them), so the result has one value for each place, in order, with no holes — and dragging back
   over what was just drawn draws over it. step: ticks between two places. */
function Stroke(step) {
  const s = Math.max(1, Math.round(step)), m = new Map();
  let last = null, lo = Infinity, hi = -Infinity;
  return {
    step: s,
    add(tick, v) {
      const i = Math.max(0, Math.round(tick / s));
      if (last) {
        const a = last.i, n = Math.abs(i - a), d = i < a ? -1 : 1;
        for (let k = 1; k <= n; k++) m.set(a + d * k, last.v + (v - last.v) * k / n);
        if (!n) m.set(i, v);
      } else m.set(i, v);
      last = { i, v }; if (i < lo) lo = i; if (i > hi) hi = i;
    },
    get size() { return m.size; },
    from() { return lo * s; }, to() { return hi * s; },
    series() { const out = []; for (let i = lo; i <= hi; i++) if (m.has(i)) out.push([i * s, m.get(i)]); return out; },
  };
}

/* A moving average, run twice (a soft triangle), over the values of a series; the two ends stay where they were, so a
   stroke still starts and ends where the mouse did. radius: places to each side (0 = as drawn). */
function smooth(vals, radius) {
  const r = Math.max(0, Math.round(radius)), n = vals.length;
  if (!r || n < 3) return vals.slice();
  const pass = src => {
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const w = Math.min(r, i, n - 1 - i); // (narrower near the ends: the ends themselves are not moved)
      let sum = 0; for (let k = i - w; k <= i + w; k++) sum += src[k];
      out[i] = sum / (2 * w + 1);
    }
    return out;
  };
  return pass(pass(vals));
}

/* Fewer points for the same line (Ramer–Douglas–Peucker, the distance measured straight up and down, so it does not
   depend on how ticks compare to values): a point goes when the line between its kept neighbors passes within tol of it.
   The first and last points always stay. pts: [[tick, value]] sorted. */
function thin(pts, tol) {
  const n = pts.length; if (n < 3) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const todo = [[0, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(); if (b - a < 2) continue;
    const x0 = pts[a][0], y0 = pts[a][1], dx = pts[b][0] - x0, dy = pts[b][1] - y0;
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(pts[i][1] - (y0 + (dx ? dy * (pts[i][0] - x0) / dx : 0)));
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/* ------------------------------------------------------------------ pitch */

/* The note a moment belongs to: the one sounding then, else the nearest (a rest is split between its two neighbors at
   its middle). notes sorted by on. null when the part has no notes. */
function ownerAt(notes, tick) {
  if (!notes || !notes.length) return null;
  let lo = 0, hi = notes.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (notes[mid].on <= tick) lo = mid; else hi = mid - 1; }
  const a = notes[lo];
  if (a.on > tick) return a; // (before the first note)
  if (tick < a.on + a.dur) return a;
  const b = notes[lo + 1]; if (!b) return a;
  return tick - (a.on + a.dur) < b.on - tick ? a : b;
}

/* A drawn pitch (a stroke's series of [tick, pitch as a key number with a fraction]) → the points to keep: [[tick,
   cents from its note]]. Smoothed as PITCH first (a stroke across two notes is one smooth line; its cents jump where
   the note changes), then each note's stretch thinned by itself, with a point on both sides of every change of note —
   otherwise the cents would slide from one note's to the next's over a grid step and the line would spike there.
   o: { radius (smoothing, grid places; 2), tol (cents; 3) }. */
function pitchPoints(notes, series, o) {
  o = o || {};
  if (!series.length || !notes || !notes.length) return [];
  const vals = smooth(series.map(p => p[1]), o.radius == null ? 2 : o.radius);
  const tol = o.tol == null ? 3 : o.tol, out = [];
  const cents = (n, p) => Math.round((p - n.key) * 1000) / 10;
  let run = [], own = null;
  const flush = () => { if (run.length) { for (const p of thin(run, tol)) out.push(p); } run = []; };
  for (let i = 0; i < series.length; i++) {
    const t = series[i][0], n = ownerAt(notes, t);
    if (own && n !== own && i) {
      // the first tick that is the new note's, between the last place and this one
      // ((1.1.15) on whole ticks: a place between two ticks (Extract Notes from Audio's seconds) made this halving go round
      // for ever, the middle rounded down to before a: the user's "it freezes")
      let a = Math.floor(series[i - 1][0]), b = Math.ceil(t);
      while (b - a > 1) { const mid = Math.floor((a + b) / 2); if (ownerAt(notes, mid) === own) a = mid; else b = mid; }
      const pa = series[i - 1][0], f = k => vals[i - 1] + (vals[i] - vals[i - 1]) * (k - pa) / (t - pa);
      if (b - 1 > pa) run.push([b - 1, cents(own, f(b - 1))]);
      flush();
      if (b < t) run.push([b, cents(n, f(b))]);
    }
    own = n;
    run.push([t, cents(n, vals[i])]);
  }
  flush();
  return out;
}

/* The deviation at a moment: a number, or null where nothing is drawn (the note line). */
function evalCurve(curve, tick) {
  if (!curve || !curve.length) return null;
  let lo = 0, hi = curve.length - 1;
  if (tick < curve[0][0] || tick > curve[hi][0]) return null;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (curve[mid][0] <= tick) lo = mid; else hi = mid - 1; }
  const a = curve[lo], b = curve[lo + 1];
  if (a[1] == null) return null;
  if (a[0] === tick || !b) return a[0] === tick ? a[1] : null;
  if (b[1] == null) return null;
  return a[1] + (b[1] - a[1]) * (tick - a[0]) / (b[0] - a[0]);
}

/* What a range edit does to a curve (the core's { t:'pitch' } and { t:'param' }): everything from `from` to `to` goes,
   pts come in its place. Used here for the picture while the mouse is still down. */
function replaceRange(curve, from, to, pts) {
  const out = [];
  for (const p of curve || []) if (p[0] < from) out.push(p);
  for (const p of pts || []) out.push(p);
  for (const p of curve || []) if (p[0] > to) out.push(p);
  return out;
}

/* The pts of a { t:'pitch', from, to } that put `inner` (points strictly inside from…to; none = erase) there and leave
   the line outside exactly as it was: where the old line ran through an end, a point holds its old value there; where
   an old line merely ended before (or began after) the range, a break keeps it from joining the new one. */
function pitchEdit(curve, from, to, inner) {
  curve = curve || []; inner = (inner || []).filter(p => p[0] > from && p[0] < to);
  let prev = null, next = null;
  for (const p of curve) { if (p[0] < from) prev = p; else if (p[0] > to && !next) next = p; }
  const vl = evalCurve(curve, from), vr = evalCurve(curve, to);
  const real = p => !!p && p[1] != null;
  const L = vl != null ? [[from, vl]] : real(prev) ? [[from, null]] : [];
  const R = vr != null ? [[to, vr]] : real(next) ? [[to, null]] : [];
  if (!inner.length && vl != null && vr != null) inner = [[from + 1, null]];
  return L.concat(inner, R);
}

/* ------------------------------------------------------------------ parameters */

function evalParam(curve, tick, def) {
  if (!curve || !curve.length) return def;
  const n = curve.length;
  if (tick <= curve[0][0]) return curve[0][1];
  if (tick >= curve[n - 1][0]) return curve[n - 1][1];
  let lo = 0, hi = n - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (curve[mid][0] <= tick) lo = mid; else hi = mid - 1; }
  const a = curve[lo], b = curve[lo + 1];
  return a[1] + (b[1] - a[1]) * (tick - a[0]) / (b[0] - a[0]);
}

/* The op of a parameter edit: `inner` (strictly inside from…to; none = back to the default there) between two points
   that hold the old values at the ends, so nothing outside the range moves. When all that is left afterwards is the
   default, the whole curve goes instead (the parameter counts as untouched again). → { from, to, pts }. */
function paramEdit(curve, def, from, to, inner) {
  curve = curve || [];
  inner = (inner || []).filter(p => p[0] > from && p[0] < to);
  if (!inner.length && to - from > 2) inner = [[from + 1, def], [to - 1, def]];
  const pts = [[from, evalParam(curve, from, def)]].concat(inner, [[to, evalParam(curve, to, def)]]);
  const all = replaceRange(curve, from, to, pts);
  if (all.every(p => Math.abs(p[1] - def) < 1e-9)) return { from: 0, to: Number.MAX_SAFE_INTEGER, pts: [] };
  return { from, to, pts };
}

/* A value on a parameter's own steps, inside its range. */
function snapValue(d, v) {
  v = clamp(v, d.min, d.max);
  if (d.step > 0) v = d.min + Math.round((v - d.min) / d.step) * d.step;
  return clamp(Math.round(v * 1e6) / 1e6, d.min, d.max);
}
/* Value ↔ y in a lane's curve area (top = max, bottom = min; R: the values in sight { lo, hi } when the lane is zoomed). */
function valueToY(d, v, top, h, R) { const lo = R ? R.lo : d.min, hi = R ? R.hi : d.max; return top + (hi - clamp(v, d.min, d.max)) / ((hi - lo) || 1) * h; }
function yToValue(d, y, top, h, R) { const lo = R ? R.lo : d.min, hi = R ? R.hi : d.max; return snapValue(d, hi - (y - top) / (h || 1) * (hi - lo)); }
/* A value as text: as many decimals as its step has. */
function fmt(d, v) {
  if (!isNum(v)) return '';
  const st = d && d.step > 0 ? d.step : 0.01, dec = st >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(st) - 1e-9));
  return String(+v.toFixed(dec)) + (d && d.unit ? ' ' + d.unit : '');
}

/* ------------------------------------------------------------------ rows ↔ y */

/* Pitch ↔ y from the roll's geometry. yOf(key) may be the top of a key's row or its middle (the contract does not
   say), and a pitch is drawn through the MIDDLE of its note's row; keyAt tells which: a quarter row below yOf(60) is
   still key 60 either way, a quarter row above it is key 61 only when yOf is the top. geo.pitchAt / geo.yOfPitch win
   when the UI has them. → { y(pitch), p(y), rowH }. */
function rowMap(geo) {
  if (typeof geo.yOfPitch === 'function' && typeof geo.pitchAt === 'function')
    return { y: p => geo.yOfPitch(p), p: y => geo.pitchAt(y), rowH: Math.abs(geo.yOfPitch(60) - geo.yOfPitch(61)) };
  const y60 = geo.yOf(60), rowH = y60 - geo.yOf(61); // (higher keys are further up: rowH > 0)
  let mid = y60;
  if (typeof geo.keyAt === 'function' && rowH) {
    const below = geo.keyAt(y60 + rowH / 4), above = geo.keyAt(y60 - rowH / 4);
    if (Number.isInteger(below) && Number.isInteger(above) && below === 60 && above === 61) mid = y60 + rowH / 2;
  }
  return { y: p => mid - (p - 60) * rowH, p: y => 60 + (mid - y) / (rowH || 1), rowH };
}
function centsToY(map, key, cents) { return map.y(key + cents / 100); }
function yToCents(map, key, y) { return (map.p(y) - key) * 100; }

/* ------------------------------------------------------------------ several notes at once */

/* What a field shows for several notes: { mixed, value } — one value when they agree (numbers: nearly), else mixed
   with the first note's value. */
function mixed(values) {
  if (!values.length) return { mixed: false, value: undefined };
  const a = values[0];
  const same = b => a === b || (isNum(a) && isNum(b) && Math.abs(a - b) < 1e-9);
  return { mixed: !values.every(same), value: a };
}
const VIB_NEW = { depth: 0.5, rate: 5.5, start: 0.25, fadeIn: 0.2, fadeOut: 0.2 }; // what a note gets when "Singer's default" is turned off
const VIB_FIELDS = [
  { id: 'depth', label: 'Depth', min: 0, max: 2, step: 0.05, unit: 'st', def: VIB_NEW.depth },
  { id: 'rate', label: 'Rate', min: 1, max: 12, step: 0.1, unit: 'Hz', def: VIB_NEW.rate },
  { id: 'start', label: 'Start', min: 0, max: 2, step: 0.01, unit: 's', def: VIB_NEW.start },
  { id: 'fadeIn', label: 'Fade in', min: 0, max: 1, step: 0.01, unit: 's', def: VIB_NEW.fadeIn },
  { id: 'fadeOut', label: 'Fade out', min: 0, max: 1, step: 0.01, unit: 's', def: VIB_NEW.fadeOut },
];
/* ((1.1.5, solid) the vibrato values a singer keeps: its adapter's vibFields (ids of VIB_FIELDS) where it says — VOCALOID7
   keeps a depth, a rate and a start ("Vibrato Start"), no fades: the Fade in / Fade out sliders were shown for it and
   came back as nothing — else all of them */
const vibFieldsOf = f => (f && Array.isArray(f.vibFields) ? VIB_FIELDS.filter(x => f.vibFields.includes(x.id)) : VIB_FIELDS);
/* a row of the Vibrato section that the singer's lack of vibrato modulation grays: only the modulation's own */
const vibRowOff = (d, modOff, commonOf, common) => !!modOff && (commonOf ? commonOf(d, common) : d && d.common) === 'vibratoMod';
const fmtOf = kind => { try { const F = typeof window !== 'undefined' && window.MAPVocalFormats; return F && kind ? F[kind] || null : null; } catch (e) { return null; } };
/* The vibrato of several notes: { def: true (all the singer's own) | false (all their own) | 'mixed', and each field
   { mixed, value } over the notes that have a vibrato of their own }. */
function vibState(notes) {
  const own = notes.filter(n => n.vib), out = { def: !own.length ? true : own.length === notes.length ? false : 'mixed' };
  for (const f of VIB_FIELDS) out[f.id] = own.length ? mixed(own.map(n => isNum(n.vib[f.id]) ? n.vib[f.id] : f.def)) : { mixed: false, value: f.def };
  return out;
}
/* A per-note value of several notes: { mixed, value, set (how many have it set) }; a note without it counts as the default. */
function attrState(notes, d) {
  const vals = notes.map(n => n.attrs && isNum(n.attrs[d.id]) ? n.attrs[d.id] : d.def);
  return Object.assign(mixed(vals), { set: notes.filter(n => n.attrs && isNum(n.attrs[d.id])).length });
}
/* The { t:'set' } ops of one change to all the notes. what: ['vib', field, value] | ['vibDefault', bool] | ['phon', text]
   | ['attr', id, value | null (back to the singer's default)]. */
function setOps(notes, what) {
  return notes.map(n => {
    let f;
    if (what[0] === 'vib') f = { vib: Object.assign({}, VIB_NEW, n.vib, { [what[1]]: what[2] }) };
    else if (what[0] === 'vibDefault') f = { vib: what[1] ? null : Object.assign({}, VIB_NEW, n.vib) };
    else if (what[0] === 'phon') f = { phon: String(what[1] || '').trim() };
    else { const a = Object.assign({}, n.attrs); if (what[2] == null) delete a[what[1]]; else a[what[1]] = what[2]; f = { attrs: a }; }
    return { t: 'set', id: n.id, f };
  });
}
/* ((1.1.5, exppad) STUDIO 2'S EXPRESSION PAD — the Notes panel's EXPRESSION for a Synthesizer V Studio 2 part (the user:
   "where is the expression panel … for studio 2 voices in the editor, you can drag the dot"). One place for the selected
   notes, two values: x −1 (left) … 1 (right), y −1 (bottom) … 1 (top), kept as two note settings — the adapter's defs
   with pad: 'x' / 'y' (vefmt-sv.js: expValueX / expValueY). The center (0, 0) is the voice's own way, Studio 2's
   default: no setting at all, and a note with none sits there. The corners, as Studio 2 names them (its manual): */
const PAD_WORDS = ['Vibrant', 'Refined', 'Rigid', 'Raw']; // top-left, top-right, bottom-left, bottom-right
const PAD_STEP = 0.05, PAD_BIG = 0.25;                     // an arrow key moves the dot this far; Shift + arrow this far
const padNum = v => { const r = Math.round(clamp(isNum(v) ? v : 0, -1, 1) * 100) / 100; return r === 0 ? 0 : r; }; // (the defs' 0.01 steps, inside −1 … 1, never −0)
/* The two defs of a part's pad (by `pad`, else Studio 2's ids) → { x, y } | null (no pad for this singer). */
function padDefs(defs) {
  const L = (Array.isArray(defs) ? defs : []).filter(d => d && d.id != null);
  const x = L.find(d => d.pad === 'x') || L.find(d => d.id === 'expValueX'), y = L.find(d => d.pad === 'y') || L.find(d => d.id === 'expValueY');
  return x && y ? { x, y } : null;
}
/* A note's place on the pad, as it is (a value it doesn't have: 0, the center). */
const padAt = (n, D) => { const a = n && n.attrs ? n.attrs : {}; return { x: isNum(a[D.x.id]) ? a[D.x.id] : 0, y: isNum(a[D.y.id]) ? a[D.y.id] : 0 }; };
const padSame = (p, q) => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;
/* The pad over several notes: { x, y: the first one's, mixed: they differ, set: how many are off the center }. */
function padState(notes, D) {
  const L = Array.isArray(notes) ? notes : [];
  if (!L.length || !D) return { x: 0, y: 0, mixed: false, set: 0 };
  const P = L.map(n => padAt(n, D)), a = P[0];
  return { x: a.x, y: a.y, mixed: P.some(p => !padSame(p, a)), set: P.filter(p => p.x || p.y).length };
}
/* The { t:'set' } ops that put notes at (x, y): at the center both settings come off; anywhere else both are set (a note
   never says half a place). Only the notes not there already — none: no undo step, nothing written. */
function padOps(notes, D, x, y) {
  const to = { x: padNum(x), y: padNum(y) }, out = [];
  if (!D) return out;
  for (const n of Array.isArray(notes) ? notes : []) {
    if (!n || padSame(padAt(n, D), to)) continue;
    const a = Object.assign({}, n.attrs);
    if (!to.x && !to.y) { delete a[D.x.id]; delete a[D.y.id]; } else { a[D.x.id] = to.x; a[D.y.id] = to.y; }
    out.push({ t: 'set', id: n.id, f: { attrs: a } });
  }
  return out;
}
/* The pad's values at a point of the screen (r: the pad's box) — outside the square: its edge. */
const padFrom = (cx, cy, r) => ({ x: padNum((cx - r.left) / (r.width || 1) * 2 - 1), y: padNum(1 - (cy - r.top) / (r.height || 1) * 2) });
/* An arrow key's new place (null: not an arrow). */
function padKey(x, y, key, big) {
  const s = big ? PAD_BIG : PAD_STEP;
  if (key === 'ArrowLeft') return { x: padNum(x - s), y: padNum(y) };
  if (key === 'ArrowRight') return { x: padNum(x + s), y: padNum(y) };
  if (key === 'ArrowUp') return { x: padNum(x), y: padNum(y + s) };
  if (key === 'ArrowDown') return { x: padNum(x), y: padNum(y - s) };
  return null;
}

/* ------------------------------------------------------------------ control points (1.0.29, sv2) */

/* The pitch deviation as one more parameter of the lane, the way Synthesizer V Studio 2's panel has it: ±300 cents in
   sight at Zoom 100 % (view), ±1200 at most. Its curve is part.pitch (breaks and all), its op { t:'pitch' }. */
const PITCH_ID = '@pitch';
const PITCH_DEF = { id: PITCH_ID, label: 'Pitch deviation', min: -1200, max: 1200, def: 0, unit: "'", step: 1, view: 300 };
/* The values a lane shows: all of the parameter at Zoom 1 (a parameter with `view`: that much each side of its default),
   1 / zoom of that around the default (+ pan, in the parameter's unit), never outside min … max. → { lo, hi }. */
function viewRange(d, zoom, pan) {
  const full = d.max - d.min, z = Math.max(0.01, zoom || 1), span = Math.min(full, (d.view > 0 ? 2 * d.view : full) / z);
  if (!(span < full)) return { lo: d.min, hi: d.max };
  const lo = clamp(d.def + (pan || 0) - span / 2, d.min, d.max - span);
  return { lo, hi: lo + span };
}
/* The first place in a curve whose tick is not before `tick`. */
function lower(curve, tick) { let lo = 0, hi = curve.length; while (lo < hi) { const m = (lo + hi) >> 1; if (curve[m][0] < tick) lo = m + 1; else hi = m; } return lo; }
/* The value between two points by a parameter's interpolation: 'linear', 'cosine' (eased at both points), 'cubic'
   (Studio 2's Spline: a smooth line through the points — Catmull-Rom on the neighbors p0 and p3, ends doubled). u: 0 … 1. */
function interp(mode, v0, v1, v2, v3, u) {
  if (mode === 'cosine') return v1 + (v2 - v1) * (1 - Math.cos(Math.PI * u)) / 2;
  if (mode === 'cubic') { const u2 = u * u, u3 = u2 * u; return 0.5 * (2 * v1 + (v2 - v0) * u + (2 * v0 - 5 * v1 + 4 * v2 - v3) * u2 + (3 * v1 - v0 - 3 * v2 + v3) * u3); }
  return v1 + (v2 - v1) * u;
}
/* Move the points at `ticks` by dT ticks; fv(point, its new tick) → its new value. A point they land on goes; the
   others between stay where they are. → { from, to, pts, ticks: where they are now } | null (none of them is there). */
function movePoints(curve, ticks, dT, fv) {
  const S = new Set(ticks), sel = (curve || []).filter(p => S.has(p[0]) && p[1] != null);
  if (!sel.length) return null;
  dT = Math.round(Math.max(dT || 0, -sel[0][0]));
  const moved = sel.map(p => [p[0] + dT, fv ? fv(p, p[0] + dT) : p[1]]), mt = new Set(moved.map(p => p[0]));
  const from = Math.min(sel[0][0], moved[0][0]), to = Math.max(sel[sel.length - 1][0], moved[moved.length - 1][0]);
  const keep = curve.filter(p => p[0] >= from && p[0] <= to && !(S.has(p[0]) && p[1] != null) && !mt.has(p[0]));
  return { from, to, pts: keep.concat(moved).sort((a, b) => a[0] - b[0]), ticks: moved.map(p => p[0]) };
}
/* A pitch curve without the breaks that break nothing: at its two ends, or next to another break. */
function tidyBreaks(curve) {
  const out = [];
  for (const p of curve) { if (p[1] == null && (!out.length || out[out.length - 1][1] == null)) continue; out.push(p); }
  while (out.length && out[out.length - 1][1] == null) out.pop();
  return out;
}
/* Take the points at `ticks` out. breaks: the curve is a pitch curve (what is left is tidied: the whole curve is sent).
   → { from, to, pts } | null. */
function deletePoints(curve, ticks, breaks) {
  const S = new Set(ticks), sel = (curve || []).filter(p => S.has(p[0]) && p[1] != null);
  if (!sel.length) return null;
  if (breaks) return { from: curve[0][0], to: curve[curve.length - 1][0], pts: tidyBreaks(curve.filter(p => !(S.has(p[0]) && p[1] != null))) };
  const from = sel[0][0], to = sel[sel.length - 1][0];
  return { from, to, pts: curve.filter(p => p[0] >= from && p[0] <= to && !S.has(p[0])) };
}
/* One new point. A parameter's: just the point (the curve holds its ends). The pitch's, where nothing is drawn yet: the
   point with a point at 0 on each side (w ticks away, never past a neighbor), so it bends the line there and nowhere
   else; where a line runs already: a point on it. → { from, to, pts }. */
function addPoint(curve, tick, v, breaks, w) {
  curve = curve || []; tick = Math.max(0, Math.round(tick));
  if (!breaks || evalCurve(curve, tick) != null) return { from: tick, to: tick, pts: [[tick, v]] };
  const i = lower(curve, tick), prev = curve[i - 1], next = curve[i] && curve[i][0] === tick ? curve[i + 1] : curve[i];
  const L = Math.max(tick - w, prev ? prev[0] + 2 : 0, 0), R = Math.min(tick + w, next ? next[0] - 2 : Infinity);
  const inner = [[tick, v]];
  if (L < tick) inner.unshift([L, 0]);
  if (R > tick) inner.push([R, 0]);
  const from = Math.max(0, inner[0][0] - 1), to = inner[inner.length - 1][0] + 1;
  return { from, to, pts: pitchEdit(curve, from, to, inner) };
}
/* The points (their ticks) inside a box of ticks and values; fv(point) → the value to compare (default: its own). */
function pointsIn(curve, t0, t1, v0, v1, fv) {
  const a = Math.min(t0, t1), b = Math.max(t0, t1), lo = Math.min(v0, v1), hi = Math.max(v0, v1), out = [];
  for (let i = lower(curve || [], a); i < curve.length && curve[i][0] <= b; i++) {
    const p = curve[i]; if (p[1] == null) continue;
    const v = fv ? fv(p) : p[1];
    if (v >= lo && v <= hi) out.push(p[0]);
  }
  return out;
}
/* The points under notes (from each note's start to its end). */
function pointsForNotes(curve, notes) {
  const out = [];
  for (const n of notes || []) for (let i = lower(curve || [], n.on); i < curve.length && curve[i][0] <= n.on + n.dur; i++) if (curve[i][1] != null && out[out.length - 1] !== curve[i][0]) out.push(curve[i][0]);
  return out;
}
/* Simplify: of the chosen points, those the line between their kept neighbors passes within tol of go (each unbroken
   run of chosen points by itself; its two ends stay). → { from, to, pts, ticks: the chosen ones left } | null (nothing to do). */
function simplifyPoints(curve, ticks, tol) {
  const S = new Set(ticks), drop = new Set(), left = [];
  let run = [];
  const flush = () => { if (run.length > 2) { const k = new Set(thin(run, tol).map(p => p[0])); for (const p of run) if (!k.has(p[0])) drop.add(p[0]); } run = []; };
  for (const p of curve || []) { if (S.has(p[0]) && p[1] != null) run.push(p); else flush(); }
  flush();
  if (!drop.size) return null;
  const all = [...drop].sort((a, b) => a - b), from = all[0], to = all[all.length - 1];
  for (const p of curve) if (S.has(p[0]) && p[1] != null && !drop.has(p[0])) left.push(p[0]);
  return { from, to, pts: curve.filter(p => p[0] >= from && p[0] <= to && !drop.has(p[0])), ticks: left };
}

/* ================================================================== the page side */

let UI = null;
const S = {
  k: 1, canvas: null, rect: null, tf: null,           // the roll canvas as last painted: units to a CSS px, its place
  pitch: null,                                        // the pitch stroke being drawn { erase, st }
  pp: null,                                           // Pitch Control Points: what is dragged { kind: 'move' | 'marq' | 'pen', … }
  sel: new Map(),                                     // the chosen control points: curve id → Set of ticks
  clip: null, focus: 'roll', last: null,              // copied points; where the last press was ('lane' | 'pitch' | 'roll'); the last press (double-clicks)
  lane: { tabs: null, tab: 0, tool: 'points', zoom: {}, pan: {}, drag: null, hover: null, anchor: null, sig: '' },
  props: { ids: null, sig: '', own: null },           // own: the note Alt+double-clicked when the UI names no selection
  seen: {}, shown: {}, timer: 0,
};

const session = () => UI && (UI.session || null);
const partNow = () => { const s = session(); return (s && s.part) || (UI && UI.part) || null; };
/* The colors: the editor's own look (vocaleditui.js look(): (1.1.1, round 4) the app's theme colors, its blue for a
   part with no color of its own) where it is there, else ours in the same spirit (the app's dark theme). ink: what is
   drawn over the notes — without look() the roll may be a light one: its own ink then. see: the lane is see-through
   (the editor lays a thin veil over the roll's ground and the singer's portrait: no ground of ours over it). */
function look() {
  let L = null; try { L = UI && typeof UI.look === 'function' ? UI.look() : null; } catch (e) {}
  const RP = !L && UI && UI.G && UI.G.P ? UI.G.P : null; L = L || {};
  return { bg: L.bg || '#242422', bar: L.bar || '#5e5e5e', beat: L.beat || '#404040', grid: L.grid || '#353535', lyric: L.lyric || '#f2f2f2',
    ink: L.pitch || (RP && RP.fg) || '#c8c8c8', onSel: L.studio ? L.lyricSel : '', under: L.bg || (RP && RP.bg1) || '#242422', part: L.partLine || L.part || L.note || '#7fb0e0', // (partLine: a pale color dark enough for a line in the light theme)
    sel: L.ink || '#ffffff', hi: L.ink || '#f2f2f2', play: L.play || '#7fb0e0', muted: L.muted || '#9a9a93', lane: L.panel || '#1a1a18', barL: L.wave || '#4c4c49', beatL: L.bar || '#383836', gridL: L.beat || '#30302d', see: !!L.veil };
}
/* What the canvas is drawn in: user units to one CSS pixel (the same whether the UI paints in CSS or device pixels). */
function measure(G) {
  try {
    // ((1.1.15, smooth) the canvas's place: read again when its size changed, else four times a second — asked for every frame,
    // it made the page lay itself out while a panel glided)
    const c = G.canvas, now = performance.now(), old = S.canvas === c && S.rect && S.rectOf === c.width + 'x' + c.height && now - S.rectAt < 250;
    if (!old) { S.rectAt = now; S.rectOf = c.width + 'x' + c.height; }
    const r = old ? S.rect : c.getBoundingClientRect(), t = G.getTransform ? G.getTransform() : { a: 1, d: 1, e: 0, f: 0 };
    S.canvas = c; S.rect = r; S.tf = t;
    S.k = ((c.width / (r.width || c.width || 1)) / (t.a || 1)) || 1;
  } catch (e) { S.k = S.k || 1; }
  return S.k;
}
/* A point in the canvas's units from a pointer event (at.x / at.y when the UI gives them). */
function pos(e, at) {
  if (at && isNum(at.x) && isNum(at.y)) return { x: at.x, y: at.y };
  if (S.rect && e && isNum(e.clientX)) return fromClient(e.clientX, e.clientY);
  return { x: (e && e.offsetX || 0) * S.k, y: (e && e.offsetY || 0) * S.k };
}
function fromClient(cx, cy) {
  const r = S.rect, c = S.canvas, t = S.tf || { a: 1, d: 1, e: 0, f: 0 };
  const px = (cx - r.left) * (c.width / (r.width || 1)), py = (cy - r.top) * (c.height / (r.height || 1));
  return { x: (px - t.e) / (t.a || 1), y: (py - t.f) / (t.d || 1) };
}
/* A box of the canvas → CSS pixels on the screen. */
function toClient(box) {
  const r = S.rect, c = S.canvas, t = S.tf || { a: 1, d: 1, e: 0, f: 0 }, sx = (r.width || 1) / c.width, sy = (r.height || 1) / c.height;
  return { left: r.left + (box.x * t.a + t.e) * sx, top: r.top + (box.y * t.d + t.f) * sy, width: box.w * t.a * sx, height: box.h * t.d * sy };
}
const boxOf = b => ({ x: b.x || 0, y: b.y || 0, w: b.w != null ? b.w : b.width || 0, h: b.h != null ? b.h : b.height || 0 });
const redraw = () => { try { UI && UI.redraw && UI.redraw(); } catch (e) {} };
function apply(ops, label) {
  const s = session(); if (!s) return;
  // ((1.1.5, wf-ui) the part holds still (its voice being changed, another part on its way in: MAPVocalUI.holding): the
  // change waits — it went to the part being let go, and never reached its singer. The Notes panel shows the notes again
  // as they are (its control had moved to a value the notes don't hold)
  if (UI && UI.holding) { try { if (UI.say) UI.say(UI.holdWhy || 'Changing the voice…', 1600); } catch (e) {} S.props.sig = ''; if (S.props.open) { try { propsFill(); } catch (e) {} } redraw(); return; }
  try { s.apply(ops, label); } catch (e) {}
  redraw();
}
const rightOf = e => !!e && (e.button === 2 || e.buttons === 2);
const ctrlOf = e => !!e && (e.ctrlKey || e.metaKey);
/* The status bar (vocaleditui.js setHint, where it is there): the place under the mouse and what the mouse does there.
   ((1.1.15) always handed on, setHint skips what it shows already: what was said last was kept here too, but others write
   the bar as well — at the second move over the lane its words were held back and only "Parameters" was left) */
function hint(place, hints) {
  try { if (UI && typeof UI.setHint === 'function') UI.setHint(place, hints || []); } catch (e) {}
}
/* Two presses at one place within a moment: a double-click (the UI's own dblclick is not relied on). */
function isDouble(q, where) {
  const now = Date.now(), L = S.last, k = S.k;
  const yes = !!L && L.where === where && now - L.at < 420 && Math.abs(L.x - q.x) < 5 * k && Math.abs(L.y - q.y) < 5 * k;
  S.last = yes ? null : { at: now, x: q.x, y: q.y, where };
  return yes;
}

/* ---------------- the curves and their chosen points */

/* ((1.1.5, solid) the lanes of a part: the drawn pitch first — under the singer's own word for it where its adapter
   gives one (part.extra.pitchName: VOCALOID7 calls its pencil's pitch "Edited Pitch"; "Pitch Deviation" is Synthesizer
   V's) — then the singer's parameters */
const laneDefs = p => (p ? [p.extra && typeof p.extra.pitchName === 'string' && p.extra.pitchName ? Object.assign({}, PITCH_DEF, { label: p.extra.pitchName }) : PITCH_DEF].concat((p.paramDefs || []).filter(d => d && d.id != null && d.id !== PITCH_ID)) : []);
const allDefs = () => laneDefs(partNow());
const defOf = id => allDefs().find(d => d.id === id) || null;
const curveOf = (p, id) => (id === PITCH_ID ? p.pitch : p.params && p.params[id]) || [];
const opOf = (id, o) => (id === PITCH_ID ? { t: 'pitch', from: o.from, to: o.to, pts: o.pts } : { t: 'param', id, from: o.from, to: o.to, pts: o.pts });
/* The edit of a stretch of a curve (see pitchEdit / paramEdit): nothing outside from … to moves. */
const curveEdit = (id, d, cur, from, to, inner) => (id === PITCH_ID ? { from, to, pts: pitchEdit(cur, from, to, inner) } : paramEdit(cur, d.def, from, to, inner));
/* How a parameter goes from point to point (Studio 2's Linear / Cosine / Spline). Kept on the part as paramModes
   { id: 'linear' | 'cosine' | 'cubic' } — the lane draws by it; a format adapter that reads and writes it makes the
   singer follow (today's adapters keep the mode the project has). The pitch deviation is straight between its points. */
const modeOf = (p, id) => (id !== PITCH_ID && p && p.paramModes && p.paramModes[id]) || singerMode(p);
/* ((1.1.5, wf-ui) … and where the part says none (no adapter reads its project's modes yet): the way its singer goes
   between the points — Synthesizer V (Studio 2 and 1) keeps its parameters as splines ('cubic': what this editor's
   curves are written as too), the others straight. The lane drew Studio's straight between sparse points, where it sings
   a curve. The Linear / Cosine / Spline buttons only changed that drawing — the singer kept its own: they are grayed,
   with the reason, unless the part's format says it writes the modes (modesWritten). */
const singerMode = p => (p && /^synthv1?$/.test(String(p.kind || '')) ? 'cubic' : 'linear');
const modesWritten = p => { const f = p ? fmtOf(p.kind) : null; return !!(f && f.paramModes === true); };
const modesWhy = p => (p && /^synthv1?$/.test(String(p.kind || '')) ? 'Synthesizer V keeps its own way between the points (a spline): it can\'t be changed from here' : p && p.kind && p.kind !== 'score' ? 'The singer goes between the points its own way: it can\'t be changed from here' : 'A score keeps no way between the points: it is drawn straight');
function selOf(id) { // (only the points that are still there)
  const s = S.sel.get(id), p = partNow(); if (!s || !s.size || !p) return new Set();
  const cur = curveOf(p, id), out = new Set();
  for (const t of s) { const i = lower(cur, t); if (cur[i] && cur[i][0] === t && cur[i][1] != null) out.add(t); }
  if (out.size !== s.size) { if (out.size) S.sel.set(id, out); else S.sel.delete(id); }
  return out;
}
const selCount = () => { let n = 0; for (const id of [...S.sel.keys()]) n += selOf(id).size; return n; };
function setSel(id, ticks, add) {
  if (!add) S.sel.clear();
  const s = add ? new Set(S.sel.get(id) || []) : new Set();
  for (const t of ticks) s.add(t);
  if (s.size) S.sel.set(id, s); else S.sel.delete(id);
  redraw();
}
function clearSel() { if (S.sel.size) { S.sel.clear(); redraw(); } }
/* Delete: the chosen points of every curve go, in one undo step. */
function deleteSel() {
  const p = partNow(), ops = []; if (!p) return false;
  for (const id of [...S.sel.keys()]) { const o = deletePoints(curveOf(p, id), selOf(id), id === PITCH_ID); if (o) ops.push(opOf(id, o)); }
  S.sel.clear();
  if (ops.length) apply(ops, 'Delete control points');
  return ops.length > 0;
}
/* Alt+S: fewer points for the same line, among the chosen ones. */
function simplifySel() {
  const p = partNow(), ops = [], keep = new Map(); if (!p) return false;
  for (const id of [...S.sel.keys()]) {
    const d = defOf(id); if (!d) continue;
    const o = simplifyPoints(curveOf(p, id), selOf(id), id === PITCH_ID ? 5 : (d.max - d.min) * 0.01);
    if (o) { ops.push(opOf(id, o)); keep.set(id, new Set(o.ticks)); } else keep.set(id, selOf(id));
  }
  if (!ops.length) return false;
  apply(ops, 'Simplify parameters');
  S.sel = keep; redraw();
  return true;
}
/* Copy: the chosen points of one curve (the lane's own first), their ticks counted from the first one's. */
function copySel() {
  const p = partNow(), T = laneTab(); if (!p) return false;
  const ids = [...S.sel.keys()].filter(id => selOf(id).size), id = T && ids.includes(T.a) ? T.a : ids[0];
  if (id == null) return false;
  const s = selOf(id), pts = curveOf(p, id).filter(q => s.has(q[0])), d = defOf(id);
  S.clip = { id, tpq: p.tpq, min: d ? d.min : 0, max: d ? d.max : 1, pts: pts.map(q => [q[0] - pts[0][0], q[1]]) };
  try { UI.say && UI.say(pts.length === 1 ? '1 control point copied' : pts.length + ' control points copied'); } catch (e) {}
  return true;
}
/* Paste at the playhead, into `id`: the same values where it is the parameter they came from, else the same height in
   the new one's range. What was there in that stretch goes. */
function pasteClip(id) {
  const p = partNow(), c = S.clip, d = defOf(id); if (!p || !c || !d || !UI.geo || !c.pts.length) return false;
  let t0 = 0; try { t0 = Math.max(0, Math.round(UI.geo.tickAt(UI.G && isNum(UI.G.playX) ? UI.G.playX : 0))); } catch (e) {}
  const kt = p.tpq / (c.tpq || p.tpq), same = c.id === id;
  const pts = c.pts.map(q => [t0 + 1 + Math.round(q[0] * kt), snapValue(d, same ? q[1] : d.min + (q[1] - c.min) / ((c.max - c.min) || 1) * (d.max - d.min))]);
  const from = t0, to = pts[pts.length - 1][0] + 1;
  apply(opOf(id, curveEdit(id, d, curveOf(p, id), from, to, pts)), 'Paste control points');
  setSel(id, pts.map(q => q[0]));
  return true;
}

/* ---------------- Pitch Control Curves (Alt+4): the pitch drawn by hand; the right button held erases */

const SVG = d => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const PC_HINTS = ['Drag: Freehand edit the pitch', 'Hold the right mouse button to erase'];
const PP_HINTS = ['Double Click: Create a control point', 'Ctrl + Drag: Draw a new curve', 'Drag: Area-select points and curves'];
const PP_HINTS_ST = ['Right Drag: Delete the points under the mouse', 'Drag: Select points, then Delete', 'Double Click: Create a control point', 'Ctrl + Drag: Draw a new curve']; // ((1.1.15) Studio
const pitchTool = {
  id: 'pitchCurves', label: 'Pitch Control Curves', keyAlt: '4', group: 'mode', cursor: 'crosshair',
  title: 'Pitch Control Curves Mode (Alt+4)', hint: { place: 'Piano Roll', hints: PC_HINTS },
  icon: SVG('<path d="M2.5 17c2.5-7 4.5-7 6.5-1s3.5 2 5-2"/><path d="M14.5 14.5l6-6 2 2-6 6-2.6.6z"/>'),
  down(e, at) {
    const p = partNow(); if (!p || !p.notes || !p.notes.length || !UI.geo) return;
    S.focus = 'pitch';
    S.pitch = { erase: rightOf(e), st: Stroke(Math.max(1, Math.round(p.tpq / 48))) };
    if (S.pitch.erase) { S.rightAt = Date.now(); if (e.preventDefault) e.preventDefault(); }
    pitchTool.move(e, at);
  },
  move(e, at) {
    const d = S.pitch, p = partNow(); if (!d || !p || !UI.geo) return;
    const q = pos(e, at), t = Math.max(0, isNum(at && at.tick) ? at.tick : UI.geo.tickAt(q.x));
    d.st.add(t, rowMap(UI.geo).p(q.y));
    redraw();
  },
  up() {
    const d = S.pitch, p = partNow(); S.pitch = null;
    if (!d || !p || !d.st.size) return redraw();
    let from = d.st.from(), to = d.st.to();
    if (d.erase) {
      S.rightAt = Date.now();
      if (to - from < 2) { from = Math.max(0, from - d.st.step); to = to + d.st.step; }
      apply({ t: 'pitch', from, to, pts: pitchEdit(p.pitch, from, to, []) }, 'Erase pitch');
    } else {
      if (d.st.size < 2) return redraw(); // (a click draws nothing)
      const inner = pitchPoints(p.notes, d.st.series(), { tol: studioOn() ? 6 : 3 }); // ((1.1.15) Studio: fewer points, so they are easy to take one by one
      from = Math.max(0, from - 1); to = to + 1;
      apply({ t: 'pitch', from, to, pts: pitchEdit(p.pitch, from, to, inner) }, 'Draw pitch');
    }
  },
  // ((1.1.1) the stroke given up — Escape, another tool, a cancelled pointer (vocaleditui.js dropDrag): it was left on the
  // roll, and the right-click menus stayed away while it was there)
  cancel() { if (S.pitch) { S.pitch = null; redraw(); } },
  paint(G) {
    const d = S.pitch; if (!d || !UI.geo || !d.st.size) { measure(G); return; }
    const k = measure(G), C = look(), geo = UI.geo, map = rowMap(geo);
    G.save();
    if (d.erase) {
      const x0 = geo.xOf(d.st.from()), x1 = geo.xOf(d.st.to());
      G.globalAlpha = 0.16; G.fillStyle = C.ink; G.fillRect(x0, 0, Math.max(2 * k, x1 - x0), G.canvas.height);
      G.globalAlpha = 0.7; G.fillRect(x0, 0, k, G.canvas.height); G.fillRect(x1, 0, k, G.canvas.height);
    } else {
      const ser = d.st.series(), vals = smooth(ser.map(p => p[1]), 2);
      G.lineJoin = G.lineCap = 'round';
      G.beginPath();
      ser.forEach((p, i) => { const x = geo.xOf(p[0]), y = map.y(vals[i]); if (i) G.lineTo(x, y); else G.moveTo(x, y); });
      G.globalAlpha = 0.6; G.lineWidth = 4.5 * k; G.strokeStyle = C.under; G.stroke(); // (an edge in the roll's background color: the stroke reads on any note color)
      G.globalAlpha = 1; G.lineWidth = 2 * k; G.strokeStyle = C.sel; G.stroke();
    }
    G.restore();
  },
};

/* ---------------- Pitch Control Points (Alt+3): the pitch curve's points on the roll */

/* Where a pitch point is drawn: its cents over the note it belongs to (the nearest in time), as a pitch. */
const pitchOfPoint = (notes, q) => { const n = ownerAt(notes, q[0]); return n ? n.key + q[1] / 100 : null; };
function ppHit(p, q, geo, map, k) {
  const cur = p.pitch || [], a = geo.tickAt(q.x - 8 * k), b = geo.tickAt(q.x + 8 * k);
  let best = null, bd = 8 * k;
  for (let i = lower(cur, Math.floor(a)); i < cur.length && cur[i][0] <= b; i++) {
    if (cur[i][1] == null) continue;
    const d = Math.hypot(geo.xOf(cur[i][0]) - q.x, map.y(pitchOfPoint(p.notes, cur[i])) - q.y);
    if (d <= bd) { bd = d; best = cur[i][0]; }
  }
  return best;
}
/* The move of the chosen pitch points by a drag: in time, and in pitch — a point that comes under another note keeps
   its place on the roll (its cents are counted from the new note). */
function ppMoveOp(p, g, e, q, geo, map) {
  let dT = geo.tickAt(q.x) - geo.tickAt(g.x0), dP = map.p(q.y) - map.p(g.y0);
  if (e && e.shiftKey && ctrlOf(e)) { dT *= 0.25; dP *= 0.25; } else if (e && e.shiftKey) dT = 0; else if (ctrlOf(e)) dP = 0;
  return movePoints(p.pitch, g.ticks, dT, (pt, nt) => {
    const a = ownerAt(p.notes, pt[0]), b = ownerAt(p.notes, nt);
    return clamp(Math.round((a.key + pt[1] / 100 + dP - b.key) * 100), PITCH_DEF.min, PITCH_DEF.max);
  });
}
/* ((tlq-params) the Studio layout's two more ways with the points, as the reference editor's anchors have them (Classic and the
   website keep theirs): the right button on a point takes it away; Alt + drag makes the chosen points' bends bigger or
   smaller around their middle (up: bigger). scaleBy: the pointer's way up in CSS px → times (120 px: e times; 0.05 … 8). */
const studioOn = () => { try { return typeof document !== 'undefined' && document.documentElement.classList.contains('studio'); } catch (e) { return false; } };
const scaleBy = dy => clamp(Math.exp(dy / 120), 0.05, 8);
function scalePoints(curve, ticks, f, lo, hi) {
  const S = new Set(ticks), sel = (curve || []).filter(p => S.has(p[0]) && p[1] != null);
  if (!sel.length) return null;
  const mean = sel.reduce((s, p) => s + p[1], 0) / sel.length;
  return movePoints(curve, ticks, 0, pt => clamp(Math.round(mean + (pt[1] - mean) * f), lo, hi));
}
/* ((1.1.15) the points of cur[i0 … i1) as dots, smaller where they stand close (zoomed out): all of them always, each kind
   drawn in one go (over 500 of them in view had none at all, so an extracted line looked as if it had no points) */
function paintDots(G, p, cur, i0, i1, sel, k, C, geo, map, free) { // (free: small dots standing close are a line too, and leave the words free)
  let n = 0; for (let i = i0; i < i1; i++) if (cur[i][1] != null) n++;
  if (!n) return;
  const room = (geo.xOf(cur[i1 - 1][0]) - geo.xOf(cur[i0][0])) / n / k, r0 = clamp(room / 3.2, 1.2, 3.2), big = r0 > 2.1;
  for (const on of [false, true]) {
    const r = (on ? Math.max(r0 + 1, 2.6) : r0) * k, way = free && !on && !big && typeof Path2D === 'function' ? new Path2D() : null, to = way || G; let any = false;
    if (!way) G.beginPath();
    for (let i = i0; i < i1; i++) {
      const q = cur[i]; if (q[1] == null || sel.has(q[0]) !== on) continue;
      const x = geo.xOf(q[0]), y = map.y(pitchOfPoint(p.notes, q));
      to.moveTo(x + r, y); to.arc(x, y, r, 0, 6.2832); any = true;
    }
    if (!any) continue;
    if (on) { G.fillStyle = C.sel; G.fill(); }
    else if (big) { G.fillStyle = C.under; G.fill(); G.lineWidth = 1.5 * k; G.strokeStyle = C.ink; G.stroke(); }
    else { G.fillStyle = C.ink; if (way) free(() => G.fill(way)); else G.fill(); }
  }
}
/* The right button dragged: the points within reach of the way from the last place to q go (g.gone: their ticks). */
function sweep(p, g, q) {
  const geo = UI.geo, map = rowMap(geo), k = S.k, r = 9 * k, cur = p.pitch || [], dx = q.x - g.x, dy = q.y - g.y, L2 = dx * dx + dy * dy;
  const b = geo.tickAt(Math.max(q.x, g.x) + r);
  for (let i = lower(cur, Math.floor(geo.tickAt(Math.min(q.x, g.x) - r))); i < cur.length && cur[i][0] <= b; i++) {
    if (cur[i][1] == null || g.gone.has(cur[i][0])) continue;
    const x = geo.xOf(cur[i][0]), y = map.y(pitchOfPoint(p.notes, cur[i])), f = L2 ? clamp(((x - g.x) * dx + (y - g.y) * dy) / L2, 0, 1) : 0;
    if (Math.hypot(g.x + dx * f - x, g.y + dy * f - y) <= r) g.gone.add(cur[i][0]);
  }
  g.x = q.x; g.y = q.y;
}
/* ((1.1.15) the chosen notes in sight as the roll draws them: [x, y, w, h] */
function chosenBoxes(p, a, b, geo, map) {
  let ids = []; try { ids = UI.selection || []; } catch (e) {}
  if (!ids.length) return [];
  const S = new Set(ids), out = [];
  for (const n of p.notes) { if (n.on >= b) break; if (n.on + n.dur <= a || !S.has(n.id)) continue; const x = geo.xOf(n.on), y = map.y(n.key + 0.5); out.push([x, y, geo.xOf(n.on + n.dur) - x, map.y(n.key - 0.5) - y]); }
  return out;
}
const pointsTool = {
  id: 'pitchPoints', label: 'Pitch Control Points', keyAlt: '3', group: 'mode', cursor: 'default',
  title: 'Pitch Control Points Mode (Alt+3)', hint: { place: 'Piano Roll', get hints() { return studioOn() ? PP_HINTS_ST : PP_HINTS; } },
  icon: SVG('<path d="M2.5 16c3-8 6-8 9.5-2s6 2 9.5-5"/><circle cx="7" cy="10.6" r="1.7" fill="currentColor"/><circle cx="15.2" cy="16.2" r="1.7" fill="currentColor"/>'),
  down(e, at) {
    const p = partNow(); if (!p || !p.notes || !p.notes.length || !UI.geo) return;
    if (rightOf(e)) { // ((tlq-params) Studio: the right button on a point takes it away ((1.1.15) held and dragged: every point it goes over
      if (!studioOn()) return;
      const q = pos(e, at); S.focus = 'pitch'; S.rightAt = Date.now(); if (e.preventDefault) e.preventDefault();
      S.pp = { kind: 'sweep', gone: new Set(), x: q.x, y: q.y };
      sweep(p, S.pp, q); redraw();
      return;
    }
    S.focus = 'pitch';
    const q = pos(e, at), geo = UI.geo, map = rowMap(geo), k = S.k, hit = ppHit(p, q, geo, map, k), sel = selOf(PITCH_ID);
    const dbl = isDouble(q, 'pitch');
    if (hit != null) {
      const was = sel.has(hit);
      if (!was) setSel(PITCH_ID, [hit], ctrlOf(e) || e.shiftKey);
      S.pp = { kind: 'move', hit, was, ctrl: ctrlOf(e), shift: !!e.shiftKey, x0: q.x, y0: q.y, ticks: [...selOf(PITCH_ID)], moved: false, op: null, scale: !!e.altKey && studioOn() }; // ((tlq-params) scale: Alt + drag
    } else if (dbl) {
      const t = Math.max(0, Math.round(geo.tickAt(q.x))), n = ownerAt(p.notes, t);
      const o = addPoint(p.pitch, t, clamp(Math.round((map.p(q.y) - n.key) * 100), PITCH_DEF.min, PITCH_DEF.max), true, Math.max(2, Math.round(p.tpq / 4)));
      apply({ t: 'pitch', from: o.from, to: o.to, pts: o.pts }, 'Create a control point');
      setSel(PITCH_ID, [t]);
    } else if (ctrlOf(e)) { S.pp = { kind: 'pen' }; pitchTool.down(e, at); }
    else { const a = { t: geo.tickAt(q.x), p: map.p(q.y) }; S.pp = { kind: 'marq', a, b: a, add: !!e.shiftKey, moved: false, x0: q.x, y0: q.y }; }
    redraw();
  },
  move(e, at) {
    const g = S.pp, p = partNow(); if (!g || !p || !UI.geo) return;
    if (g.kind === 'pen') return pitchTool.move(e, at);
    const q = pos(e, at), geo = UI.geo, map = rowMap(geo), k = S.k;
    if (g.kind === 'sweep') { sweep(p, g, q); return redraw(); }
    if (!g.moved && Math.hypot(q.x - g.x0, q.y - g.y0) > 3 * k) g.moved = true;
    if (g.kind === 'marq') g.b = { t: geo.tickAt(q.x), p: map.p(q.y) };
    else if (g.moved) g.op = g.scale ? scalePoints(p.pitch, g.ticks, scaleBy((g.y0 - q.y) / k), PITCH_DEF.min, PITCH_DEF.max) : ppMoveOp(p, g, e, q, geo, map); // ((tlq-params) Alt: bigger or smaller
    redraw();
  },
  up(e, at) {
    const g = S.pp, p = partNow(); S.pp = null;
    if (!g || !p) return redraw();
    if (g.kind === 'pen') return pitchTool.up(e, at);
    if (g.kind === 'sweep') {
      S.rightAt = Date.now();
      const o = g.gone.size ? deletePoints(p.pitch, g.gone, true) : null, s = selOf(PITCH_ID);
      if (o) { for (const t of g.gone) s.delete(t); apply(opOf(PITCH_ID, o), g.gone.size === 1 ? 'Delete a control point' : 'Delete control points'); setSel(PITCH_ID, s); }
      return redraw();
    }
    if (g.kind === 'marq') {
      if (!g.moved) { if (!g.add) clearSel(); }
      else setSel(PITCH_ID, pointsIn(p.pitch || [], g.a.t, g.b.t, g.a.p, g.b.p, pt => pitchOfPoint(p.notes, pt)), g.add);
    } else if (g.moved && g.op) {
      apply({ t: 'pitch', from: g.op.from, to: g.op.to, pts: g.op.pts }, g.scale ? 'Scale control points' : 'Move control points');
      setSel(PITCH_ID, g.op.ticks);
    } else if (g.was && g.ctrl) { const s = selOf(PITCH_ID); s.delete(g.hit); setSel(PITCH_ID, s); }
    else if (g.was && !g.shift) setSel(PITCH_ID, [g.hit]);
    redraw();
  },
  cancel() { const g = S.pp; S.pp = null; if (g && g.kind === 'pen') S.pitch = null; if (g) redraw(); }, // ((1.1.1) as pitchTool.cancel)
  paint(G) {
    const k = measure(G), p = partNow(), geo = UI.geo; if (!p || !geo || !p.notes || !p.notes.length) return;
    const g = S.pp;
    if (g && g.kind === 'pen') return pitchTool.paint(G);
    const C = look(), map = rowMap(geo), w = G.canvas.width;
    let cur = p.pitch || [], sel = selOf(PITCH_ID);
    if (g && g.kind === 'sweep' && g.gone.size) cur = cur.filter(q => !g.gone.has(q[0]));
    if (g && g.kind === 'move' && g.op) { cur = replaceRange(cur, g.op.from, g.op.to, g.op.pts); sel = new Set(g.op.ticks); }
    const a = Math.floor(geo.tickAt(-20 * k)), b = geo.tickAt(w + 20 * k);
    let i0 = Math.max(0, lower(cur, a) - 1), i1 = i0; while (i1 < cur.length && cur[i1][0] <= b) i1++; i1 = Math.min(cur.length, i1 + 1);
    G.save(); G.lineJoin = G.lineCap = 'round';
    // the line the points make (each note's stretch by itself: the cents are counted from the note)
    const line = typeof Path2D === 'function' ? new Path2D() : null, way = line || G;
    if (!line) G.beginPath();
    let pen = false, own = null, was = null;
    for (let i = i0; i < i1; i++) {
      const q = cur[i]; if (q[1] == null) { pen = false; continue; }
      const n = ownerAt(p.notes, q[0]), x = geo.xOf(q[0]), y = map.y(n.key + q[1] / 100);
      if (pen && own !== n) { // ((1.1.15) the line ends where the next note's stretch begins, and goes on there in its count: it ran on to the next point, a stray line once some were deleted)
        for (let j = p.notes.indexOf(own) + 1, e = p.notes.indexOf(n); j > 0 && j <= e; j++) {
          let lo = was[0], hi = q[0]; const m = p.notes[j]; if (ownerAt(p.notes, hi) === own) break;
          while (hi - lo > 1) { const c = (lo + hi) / 2 | 0; if (p.notes.indexOf(ownerAt(p.notes, c)) >= j) hi = c; else lo = c; }
          const v = was[1] + (q[1] - was[1]) * (hi - was[0]) / Math.max(1, q[0] - was[0]), xe = geo.xOf(hi);
          way.lineTo(xe, map.y(p.notes[j - 1].key + v / 100)); way.moveTo(xe, map.y(m.key + v / 100));
        }
      }
      if (pen) way.lineTo(x, y); else way.moveTo(x, y);
      pen = true; own = n; was = q;
    }
    // ((1.1.15) over the chosen notes in the ink that reads on them: white points on a pale blue note could not be seen)
    const boxes = line && C.onSel ? chosenBoxes(p, a, b, geo, map) : [];
    // ((1.1.15) Studio: the roll draws this line itself, thinner and round the words (index.html rollSv2Curves): ours lay
    // over it, twice as thick and through every word. Ours is there while points are moved, and where the roll shows none
    const V = C.onSel ? UI.view : null, R = UI.G, rolls = !!(V && V.pitch) && !(g && (g.op || (g.kind === 'sweep' && g.gone.size))) && !(R && UI.rendRuns && UI.rendRuns(R.tL, R.tR)), words = C.onSel && Array.isArray(UI.wordBoxes) ? UI.wordBoxes : [];
    const free = fn => { if (!words.length) return fn(); G.save(); G.beginPath(); G.rect(0, 0, w, G.canvas.height); for (const q of words) G.rect(q[0], q[1], q[2], q[3]); G.clip('evenodd'); fn(); G.restore(); };
    if (!boxes.length) { G.globalAlpha = 0.55; G.lineWidth = 1.25 * k; G.strokeStyle = C.ink; if (!rolls) free(() => (line ? G.stroke(line) : G.stroke())); G.globalAlpha = 1; paintDots(G, p, cur, i0, i1, sel, k, C, geo, map, free); }
    else for (const inside of [false, true]) {
      G.save(); G.beginPath(); if (!inside) G.rect(0, 0, w, G.canvas.height); for (const q of boxes) G.rect(q[0], q[1], q[2], q[3]); G.clip(inside ? 'nonzero' : 'evenodd');
      const D = inside ? Object.assign({}, C, { ink: C.onSel, sel: C.onSel }) : C;
      G.globalAlpha = 0.55; G.lineWidth = 1.25 * k; G.strokeStyle = D.ink; if (!rolls) free(() => G.stroke(line)); G.globalAlpha = 1; paintDots(G, p, cur, i0, i1, sel, k, D, geo, map, free);
      G.restore();
    }
    if (g && g.kind === 'marq' && g.moved) {
      const x0 = geo.xOf(g.a.t), x1 = geo.xOf(g.b.t), y0 = map.y(g.a.p), y1 = map.y(g.b.p);
      G.globalAlpha = 0.12; G.fillStyle = C.ink; G.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      G.globalAlpha = 0.8; G.lineWidth = k; G.strokeStyle = C.ink; G.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    }
    G.restore();
  },
};

/* ---------------- DOM that sits over a panel's box */

function styles() {
  if (document.getElementById('vc-style')) return;
  const st = document.createElement('style'); st.id = 'vc-style';
  st.textContent = `
.vc-over{--vc-bg:var(--bg);--vc-head:color-mix(in srgb,var(--bg) 62%,transparent);--vc-fg:var(--fg);--vc-muted:var(--muted);--vc-edge:var(--line);--vc-line:var(--line);--vc-ctl:var(--surface);--vc-part:var(--accent);
  position:fixed;z-index:12;box-sizing:border-box;color:var(--vc-fg);font:12px/1.3 system-ui,sans-serif;display:none;-webkit-user-select:none;user-select:none}
.vc-over *{box-sizing:border-box;font:inherit}
.vc-over :focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.vc-over button{border:0;background:transparent;color:var(--vc-muted);cursor:pointer;padding:0}
.vc-over button:hover{color:var(--vc-fg)}
.vc-over option{background:var(--surface);color:var(--fg)}
.vc-lane{flex-direction:column;justify-content:space-between;pointer-events:none}
.vc-lane>*{pointer-events:auto}
.vc-head{display:flex;align-items:center;gap:4px;height:26px;padding:0 8px 0 14px;background:var(--vc-head);border-top:1px solid var(--vc-edge);overflow:hidden;white-space:nowrap}
.vc-head svg{width:16px;height:16px;flex:none}
.vc-head>svg{margin-right:14px;color:var(--vc-fg)}
.vc-head select{appearance:none;-webkit-appearance:none;border:0;background:transparent;height:22px;padding:0 3px;border-radius:4px;cursor:pointer;max-width:170px;text-overflow:ellipsis}
.vc-head select:hover{background:color-mix(in srgb,var(--fg) 10%,transparent)}
.vc-a{color:var(--vc-fg);font-weight:600}
.vc-b{color:var(--vc-muted)}
.vc-swap{width:22px;height:22px;border-radius:4px}
.vc-sep{width:1px;height:14px;background:var(--vc-line);margin:0 8px;flex:none}
.vc-grp{display:inline-flex;gap:6px}
.vc-grp button{width:24px;height:22px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center}
.vc-grp button[aria-pressed=true]{color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,transparent)}
.vc-grp button:disabled{opacity:.35;cursor:default}
.vc-zl{color:var(--vc-fg);margin-left:14px}
.vc-zoom{min-width:44px;height:22px;padding:0 6px!important;border-radius:4px;color:var(--vc-fg)!important;cursor:ns-resize!important;font-variant-numeric:tabular-nums;text-align:left;touch-action:none}
.vc-zoom:hover{background:color-mix(in srgb,var(--fg) 10%,transparent)}
.vc-read{margin-left:auto;color:var(--vc-muted);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis}
.vc-tabs{display:flex;align-items:stretch;gap:10px;height:24px;padding:0 6px;background:var(--vc-head);border-top:1px solid var(--vc-edge);border-bottom:1px solid var(--vc-edge);overflow:hidden;white-space:nowrap}
.vc-tab{display:inline-flex;align-items:center;gap:6px;padding:0 4px 0 4px;color:var(--vc-muted)}
.vc-tab[aria-selected=true]{color:var(--vc-fg)}
.vc-tab .vc-tn{padding:0 2px;height:20px;max-width:240px;overflow:hidden;text-overflow:ellipsis;color:inherit}
.vc-tab[aria-selected=true] .vc-tn{font-weight:600}
.vc-tab .vc-tx{width:16px;height:16px;border-radius:3px;line-height:14px}
.vc-tab svg{width:16px;height:16px;flex:none}
.vc-plus{width:24px;font-size:16px}
.vc-notes{display:flex;flex-direction:column}
.vc-notes .vc-ntop{margin:0 11px 10px}
.vc-ntop[hidden]{display:none}
.vc-padrow{display:flex;flex-direction:column}
.vc-pad{position:relative;box-sizing:border-box;width:100%;max-width:240px;aspect-ratio:1/1;margin:2px auto 0;border-radius:4px;border:1px solid var(--line);background:color-mix(in srgb,#000 30%,var(--bg));cursor:crosshair;touch-action:none;overflow:hidden;outline:none}
.vc-pad:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.vc-pad::before,.vc-pad::after{content:"";position:absolute;background:color-mix(in srgb,var(--fg) 22%,transparent);pointer-events:none}
.vc-pad::before{left:0;right:0;top:calc(50% - .5px);height:1px}
.vc-pad::after{top:0;bottom:0;left:calc(50% - .5px);width:1px}
.vc-pad-sq{position:absolute;inset:-1px;pointer-events:none}.vc-pad-in{position:absolute;inset:0}
.vc-pad-w{position:absolute;font-size:10.5px;line-height:1;color:color-mix(in srgb,var(--fg) 62%,transparent);pointer-events:none;white-space:nowrap}
.vc-pad-w.tl{left:7px;top:7px}.vc-pad-w.tr{right:7px;top:7px}.vc-pad-w.bl{left:7px;bottom:7px}.vc-pad-w.br{right:7px;bottom:7px}
.vc-pad-dot{position:absolute;left:50%;top:50%;box-sizing:border-box;width:13px;height:13px;margin:-6.5px 0 0 -6.5px;border-radius:50%;border:2px solid var(--fg);box-shadow:0 0 0 1px color-mix(in srgb,var(--bg) 70%,transparent);pointer-events:none}
.vc-pad.mixed:not(.on) .vc-pad-dot{opacity:.45}
.vc-pad-v{position:absolute;left:0;right:0;bottom:7px;text-align:center;font-size:10.5px;line-height:1;color:var(--fg);font-variant-numeric:tabular-nums;pointer-events:none;visibility:hidden}
.vc-pad:hover .vc-pad-v,.vc-pad.on .vc-pad-v,.vc-pad:focus-visible .vc-pad-v,.vc-pad.mixed .vc-pad-v{visibility:visible}
.vc-pad.dis{cursor:default;opacity:.5}
.vc-pad.dis .vc-pad-v{visibility:hidden}`;
  document.head.appendChild(st);
}
const overOwn = e => { const t = e && e.target, tag = t && t.tagName, k = String((e && e.key) || ''); return tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !['checkbox', 'radio', 'button'].includes(t.type)) || (/^(Arrow|Home$|End$|Page)/.test(k) && !!t && !!t.classList && t.classList.contains('vc-zoom')); }; // ((1.1.5, wf-ui) over()
function over(id, cls) {
  styles();
  const el = document.createElement('div'); el.className = 'vc-over ' + (cls || ''); el.id = 'vc-' + id;
  // (keys typed in here are not the player's or the editor's shortcuts; Escape gives the keyboard back) ((1.1.5, wf-ui) only
  // what is typed in a box or a list, and the arrows of the Zoom: a tab or a tool reached with Tab took Ctrl+Z, Delete …
  // from the editor, which never heard them (as a side panel's slider did: vocaleditui.js sideBuild)
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && document.activeElement) { document.activeElement.blur(); e.stopPropagation(); return; } if (overOwn(e)) e.stopPropagation(); });
  for (const t of ['pointerdown', 'mousedown', 'wheel', 'dblclick', 'contextmenu']) el.addEventListener(t, e => e.stopPropagation());
  el.addEventListener('pointerdown', () => { if (id === 'lane') S.focus = 'lane'; });
  document.body.appendChild(el);
  return el;
}
/* Put an element over a box of the canvas (called from a panel's paint, so it follows the box), and keep watch: a
   panel that is no longer painted takes its element away. */
function place(id, el, box, flex) {
  const r = toClient(box), C = look();
  const st = el.style;
  st.left = Math.round(r.left) + 'px'; st.top = Math.round(r.top) + 'px'; st.width = Math.round(r.width) + 'px'; st.height = Math.round(r.height) + 'px';
  if (el._part !== C.part) { el._part = C.part; st.setProperty('--vc-part', C.part); }
  if (!S.shown[id]) { st.display = flex || 'block'; S.shown[id] = el; }
  S.seen[id] = Date.now();
  if (!S.timer) S.timer = setInterval(watch, 400);
}
function hide(id) { const el = S.shown[id]; if (el) { el.style.display = 'none'; delete S.shown[id]; } }
function watch() {
  const ids = Object.keys(S.shown);
  if (!ids.length) { clearInterval(S.timer); S.timer = 0; return; }
  if (typeof document !== 'undefined' && document.hidden) return;
  const now = Date.now();
  for (const id of ids) if (now - S.seen[id] > 1000) hide(id);
  redraw(); // (a roll that only paints when something changes: ask, so an open panel is seen again before the next look)
}

/* ---------------- the parameter panel (Studio 2's: "A ↔ B", the tools, the interpolation, Zoom; the scale at the
   left; the curve; the tabs) */

const HEAD = 26, TABS = 24, MAXTABS = 3; // CSS px: the strip with the names and the tools; the tabs; how many tabs
const LANE_HINTS = {
  points: ['Double Click: Create a control point', 'Drag: Move the selected points', 'Shift + Drag: Area-select points', 'Ctrl + Click: Select or unselect', 'Ctrl + Drag: Draw a new curve'],
  pen: ['Drag: Draw a new curve', 'Hold the right mouse button to erase'],
  line: ['Drag: Draw a straight line', 'Hold the right mouse button to erase'],
};
/* The tab shown: { a: the parameter edited, b: the one shown behind (null: none) } — kept valid for the part. */
function laneTab() {
  const defs = allDefs(), L = S.lane; if (!defs.length) return null;
  const has = id => defs.some(d => d.id === id);
  if (!L.tabs || !L.tabs.length) {
    const loud = defs.find(d => d.id !== PITCH_ID && /loud|dyn|vol/i.test(d.id + ' ' + (d.label || ''))) || defs[1] || null;
    L.tabs = [{ a: PITCH_ID, b: loud ? loud.id : null }]; L.tab = 0;
  }
  L.tab = clamp(L.tab, 0, L.tabs.length - 1);
  const T = L.tabs[L.tab];
  if (!has(T.a)) T.a = defs[0].id;
  if (T.b != null && (!has(T.b) || T.b === T.a)) T.b = null;
  return T;
}
const ZMIN = d => (d.view > 0 ? Math.max(0.1, 2 * d.view / (d.max - d.min)) : 1), ZMAX = 8;
const zoomOf = d => clamp(S.lane.zoom[d.id] || 1, ZMIN(d), ZMAX);
const laneRange = d => viewRange(d, zoomOf(d), S.lane.pan[d.id] || 0);
function setZoom(d, z) { S.lane.zoom[d.id] = clamp(z, ZMIN(d), ZMAX); const R = laneRange(d); S.lane.pan[d.id] = (R.lo + R.hi) / 2 - d.def; laneSync(); redraw(); }
/* The lane's places: the scale's column at the left (under the roll's keyboard), the curve's area. */
function laneGeo(box, k) {
  const G = UI && UI.G, x0 = G && isNum(G.x0) && G.x0 > box.x && G.x0 < box.x + box.w ? G.x0 : box.x + 46 * k;
  const top = box.y + (HEAD + 6) * k, h = Math.max(4 * k, box.h - (HEAD + TABS + 12) * k);
  return { x0, xr: box.x + box.w, top, h };
}
const rawValue = (y, A, R) => R.hi - (y - A.top) / (A.h || 1) * (R.hi - R.lo);
function laneHit(cur, d, q, A, R, k) {
  const geo = UI.geo, a = geo.tickAt(q.x - 8 * k), b = geo.tickAt(q.x + 8 * k);
  let best = null, bd = 8 * k;
  for (let i = lower(cur, Math.floor(a)); i < cur.length && cur[i][0] <= b; i++) {
    if (cur[i][1] == null) continue;
    const dd = Math.hypot(geo.xOf(cur[i][0]) - q.x, valueToY(d, cur[i][1], A.top, A.h, R) - q.y);
    if (dd <= bd) { bd = dd; best = cur[i][0]; }
  }
  return best;
}
/* The edit a drag stands for: { from, to, pts }, or null when it is nothing yet. Freehand: points are left along the
   stroke; Line: a point at each end, the ones between go; the right button: back to the default there. */
function laneOp(p, d, g) {
  const cur = curveOf(p, d.id);
  let from, to, inner = [];
  if (g.kind === 'line') {
    if (g.t1 === g.t0) return null;
    const a = g.t0 < g.t1 ? [g.t0, g.v0] : [g.t1, g.v1], b = g.t0 < g.t1 ? [g.t1, g.v1] : [g.t0, g.v0];
    if (d.id !== PITCH_ID) return { from: a[0], to: b[0], pts: [a, b] }; // (Studio 2's Line: a point at each end and nothing else — a parameter holds its ends, so what lies beyond follows them)
    from = Math.max(0, a[0] - 1); to = b[0] + 1; inner = [a, b];
    if (a[0] <= from) inner = [[from + 1, a[1]], b];
  } else {
    if (!g.st.size) return null;
    from = g.st.from(); to = g.st.to();
    if (g.kind === 'erase') { if (to - from < 4) { from = Math.max(0, from - g.st.step); to += g.st.step; } }
    else {
      if (g.st.size < 2) return null; // (a click draws nothing)
      const ser = g.st.series(), vals = smooth(ser.map(q => q[1]), 1);
      inner = thin(ser.map((q, i) => [q[0], snapValue(d, vals[i])]), (d.view > 0 ? 2 * d.view : d.max - d.min) * 0.005);
      from = Math.max(0, from - 1); to += 1;
      inner = inner.filter(q => q[0] > from);
    }
  }
  return curveEdit(d.id, d, cur, from, to, inner);
}
function laneMoveOp(p, d, g, e, q, A, R) {
  let dT = UI.geo.tickAt(q.x) - UI.geo.tickAt(g.x0), dV = -(q.y - g.y0) / (A.h || 1) * (R.hi - R.lo);
  if (e && e.shiftKey && ctrlOf(e)) { dT *= 0.25; dV *= 0.25; } else if (e && e.shiftKey) dT = 0; else if (ctrlOf(e)) dV = 0;
  return movePoints(curveOf(p, d.id), g.ticks, dT, pt => snapValue(d, pt[1] + dV));
}
const I = {
  curve: SVG('<path d="M3 15c3-8 6-8 9-2s5 2 9-4"/>'),
  points: SVG('<path d="M3 17c3-9 6-11 9-11s6 4 9 11"/><circle cx="12" cy="6" r="2" fill="currentColor"/>'),
  pen: SVG('<path d="M5 19l1-4L16 5l3 3L9 18z"/><path d="M14 7l3 3"/>'),
  line: SVG('<path d="M6 17L18 7"/><circle cx="5" cy="18" r="2" fill="currentColor"/><circle cx="19" cy="6" r="2" fill="currentColor"/>'),
  linear: SVG('<path d="M4 18l8-12 8 12"/>'),
  cosine: SVG('<path d="M6 19c6 0 6-14 12-14"/>'),
  cubic: SVG('<path d="M4 18c2-8 4-12 8-12s6 4 8 12"/>'),
};
let laneEl = null;
function laneDom() {
  if (laneEl) return laneEl;
  const el = laneEl = over('lane', 'vc-lane');
  const b = (attr, v, icon, title) => '<button type="button" ' + attr + '="' + v + '" title="' + title + '" aria-label="' + title + '">' + icon + '</button>';
  el.innerHTML = '<div class="vc-head">' + I.curve +
    '<select class="vc-a" aria-label="The parameter edited" title="The parameter edited here"></select>' +
    '<button type="button" class="vc-swap" title="Exchange the two parameters" aria-label="Exchange the two parameters">↔</button>' +
    '<select class="vc-b" aria-label="The parameter shown behind" title="The parameter shown behind it"></select>' +
    '<span class="vc-sep"></span><span class="vc-grp" role="group" aria-label="Tool">' +
    b('data-tool', 'points', I.points, 'Control Point tool: double-click adds a point, drag moves the selected ones') +
    b('data-tool', 'pen', I.pen, 'Freehand tool: drag to draw; the right mouse button erases') +
    b('data-tool', 'line', I.line, 'Line tool: drag a straight line') + '</span>' +
    '<span class="vc-sep"></span><span class="vc-grp" role="group" aria-label="Interpolation">' +
    b('data-mode', 'linear', I.linear, 'Linear: straight from point to point') +
    b('data-mode', 'cosine', I.cosine, 'Cosine: eased at each point') +
    b('data-mode', 'cubic', I.cubic, 'Spline: a smooth line through the points') + '</span>' +
    '<span class="vc-zl">Zoom</span><button type="button" class="vc-zoom" title="Vertical zoom: drag up or down, or turn the wheel. Double-click: 100%"></button>' +
    '<span class="vc-read" aria-live="off"></span></div><div class="vc-tabs" role="tablist" aria-label="Parameter panels"></div>';
  const A = el.querySelector('.vc-a'), B = el.querySelector('.vc-b');
  A.addEventListener('change', () => { const T = laneTab(); if (T) { if (T.b === A.value) T.b = T.a; T.a = A.value; } A.blur(); laneSync(); redraw(); });
  B.addEventListener('change', () => { const T = laneTab(); if (T) T.b = B.value === '' ? null : B.value; B.blur(); laneSync(); redraw(); });
  el.querySelector('.vc-swap').addEventListener('click', e => { const T = laneTab(); if (T && T.b != null) { const a = T.a; T.a = T.b; T.b = a; } if (e && e.detail) e.currentTarget.blur(); laneSync(); redraw(); });
  el.querySelectorAll('[data-tool]').forEach(x => x.addEventListener('click', e => { S.lane.tool = x.dataset.tool; if (e && e.detail) x.blur(); laneSync(); redraw(); }));
  el.querySelectorAll('[data-mode]').forEach(x => x.addEventListener('click', e => {
    const p = partNow(), T = laneTab(); if (e && e.detail) x.blur();
    if (p && T && T.a !== PITCH_ID) p.paramModes = Object.assign({}, p.paramModes, { [T.a]: x.dataset.mode });
    laneSync(); redraw();
  }));
  // Zoom: the number is dragged (up: closer) or wheeled
  const Z = el.querySelector('.vc-zoom');
  let zd = null;
  const zdef = () => { const T = laneTab(); return T && defOf(T.a); };
  Z.addEventListener('pointerdown', e => { const d = zdef(); if (!d) return; zd = { y: e.clientY, z: zoomOf(d) }; try { Z.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
  Z.addEventListener('pointermove', e => { const d = zdef(); if (zd && d) setZoom(d, zd.z * Math.exp((zd.y - e.clientY) * 0.01)); });
  const zend = e => { zd = null; try { Z.releasePointerCapture(e.pointerId); } catch (er) {} };
  Z.addEventListener('pointerup', zend); Z.addEventListener('pointercancel', zend);
  Z.addEventListener('wheel', e => { const d = zdef(); if (!d) return; e.preventDefault(); setZoom(d, zoomOf(d) * Math.exp(-(e.deltaY || 0) * (e.deltaMode === 1 ? 32 : 1) * 0.0015)); }, { passive: false });
  Z.addEventListener('dblclick', () => { const d = zdef(); if (d) { S.lane.zoom[d.id] = 1; S.lane.pan[d.id] = 0; laneSync(); redraw(); } });
  Z.addEventListener('keydown', e => { const d = zdef(); if (d && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); setZoom(d, zoomOf(d) * (e.key === 'ArrowUp' ? 1.1 : 1 / 1.1)); } });
  return el;
}
function laneSync() {
  if (typeof document === 'undefined') return;
  const el = laneDom(), defs = allDefs(), T = laneTab(), L = S.lane, p = partNow();
  const A = el.querySelector('.vc-a'), B = el.querySelector('.vc-b');
  const sig = defs.map(x => x.id + '\u0001' + x.label).join('\u0002');
  if (A._sig !== sig) {
    A._sig = sig; A.textContent = ''; B.textContent = '';
    const none = document.createElement('option'); none.value = ''; none.textContent = 'None'; B.appendChild(none);
    for (const x of defs) for (const sel of [A, B]) { const o = document.createElement('option'); o.value = x.id; o.textContent = x.label || x.id; sel.appendChild(o); }
  }
  if (T) { if (A.value !== T.a) A.value = T.a; const bv = T.b == null ? '' : T.b; if (B.value !== bv) B.value = bv; }
  el.querySelector('.vc-swap').disabled = !T || T.b == null;
  el.querySelectorAll('[data-tool]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.tool === L.tool)));
  const mode = T && p ? modeOf(p, T.a) : 'linear';
  const mw = !!p && modesWritten(p); // ((1.1.5, wf-ui) see singerMode
  el.querySelectorAll('[data-mode]').forEach(x => { x.setAttribute('aria-pressed', String(x.dataset.mode === mode)); x.disabled = !T || T.a === PITCH_ID || !mw; const t = mw || !p ? x.dataset.title || x.title : modesWhy(p); if (!x.dataset.title) x.dataset.title = x.title; if (x.title !== t) x.title = t; });
  const d = T && defOf(T.a), zt = d ? Math.round(zoomOf(d) * 100) + '%' : '';
  const Z = el.querySelector('.vc-zoom'); if (Z.textContent !== zt) Z.textContent = zt;
  // the tabs: "A/B" each, × on each when there are several, + up to three
  const name = id => { const x = defOf(id); return x ? x.label || x.id : ''; };
  const tsig = (L.tabs || []).map(t => t.a + '/' + t.b).join('|') + '#' + L.tab + '#' + sig;
  if (L.sig !== tsig) {
    L.sig = tsig;
    const box = el.querySelector('.vc-tabs'); box.textContent = '';
    (L.tabs || []).forEach((t, i) => {
      const w = document.createElement('span'); w.className = 'vc-tab'; w.setAttribute('role', 'tab'); w.setAttribute('aria-selected', String(i === L.tab));
      w.innerHTML = I.curve;
      const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'vc-tn'; nb.textContent = name(t.a) + (t.b != null ? '/' + name(t.b) : '');
      nb.addEventListener('click', e => { L.tab = i; if (e && e.detail) nb.blur(); laneSync(); redraw(); });
      w.appendChild(nb);
      if (L.tabs.length > 1) {
        const xb = document.createElement('button'); xb.type = 'button'; xb.className = 'vc-tx'; xb.textContent = '×'; xb.title = 'Close this panel'; xb.setAttribute('aria-label', 'Close this panel');
        xb.addEventListener('click', () => { L.tabs.splice(i, 1); if (L.tab >= i && L.tab > 0) L.tab--; laneSync(); redraw(); });
        w.appendChild(xb);
      }
      box.appendChild(w);
    });
    if ((L.tabs || []).length < MAXTABS && defs.length > 1) {
      const pb = document.createElement('button'); pb.type = 'button'; pb.className = 'vc-plus'; pb.textContent = '+'; pb.title = 'Add a parameter panel'; pb.setAttribute('aria-label', 'Add a parameter panel');
      pb.addEventListener('click', () => {
        const used = new Set(L.tabs.map(t => t.a)), nx = defs.find(x => !used.has(x.id)) || defs[0];
        L.tabs.push({ a: nx.id, b: null }); L.tab = L.tabs.length - 1; laneSync(); redraw();
      });
      box.appendChild(pb);
    }
  }
}
const signed = (d, v) => (v > 0 && d.min < 0 ? '+' : '') + fmt(d, v);
/* A curve's path over the lane: by its interpolation between points, its ends held (a parameter) or only where it is
   drawn (the pitch: breaks). → whether there is anything to stroke. */
function lanePath(G, cur, d, mode, A, R, k, hold) {
  const geo = UI.geo, yv = v => valueToY(d, v, A.top, A.h, R), a = Math.floor(geo.tickAt(A.x0 - 40 * k)), b = geo.tickAt(A.xr + 40 * k);
  const i0 = Math.max(0, lower(cur, a) - 2); let i1 = i0; while (i1 < cur.length && cur[i1][0] <= b) i1++; i1 = Math.min(cur.length, i1 + 2);
  const real = i => !!cur[i] && cur[i][1] != null;
  G.beginPath();
  if (!cur.length) return false;
  let pen = false, any = false;
  if (hold && i0 === 0 && real(0)) { G.moveTo(A.x0 - 2 * k, yv(cur[0][1])); pen = true; any = true; }
  for (let i = i0; i < i1; i++) {
    if (!real(i)) { pen = false; continue; }
    const x = geo.xOf(cur[i][0]), y = yv(cur[i][1]);
    if (!pen) G.moveTo(x, y);
    else if (mode === 'linear' || !real(i - 1)) { G.lineTo(x, y); any = true; }
    else {
      const x1 = geo.xOf(cur[i - 1][0]), n = clamp(Math.ceil((x - x1) / (4 * k)), 1, 96);
      const v0 = real(i - 2) ? cur[i - 2][1] : cur[i - 1][1], v3 = real(i + 1) ? cur[i + 1][1] : cur[i][1];
      for (let s = 1; s <= n; s++) G.lineTo(x1 + (x - x1) * s / n, yv(clamp(interp(mode, v0, cur[i - 1][1], cur[i][1], v3, s / n), d.min, d.max)));
      any = true;
    }
    pen = true;
  }
  if (hold && pen && i1 === cur.length && real(cur.length - 1)) { G.lineTo(A.xr + 2 * k, yv(cur[cur.length - 1][1])); any = true; }
  return any;
}
/* ((tlq-params) THE LANE'S SKIN: another file (studio-tlq-params.js: the Studio layout's lane, made like the reference editor's) may
   take the parameter panel over — api.skin = { on() → is it the one now, height() CSS px, show(on), down / move / up(e, at,
   box, IN), leave(IN), cancel(IN), paint(G, box, IN), key(e, IN) → true when the key was its own }. IN: this file's own
   parts it works with (below). With no skin, or one that is not on, everything is as before. */
const skinNow = () => { const K = api && api.skin; try { return K && typeof K.on === 'function' && K.on() ? K : null; } catch (e) { return null; } };
const lanePanel = {
  id: 'params', label: 'Parameters', get least() { const K = skinNow(); return K && K.least ? K.least : 0; }, get wish() { const K = skinNow(); return K && K.wish ? K.wish() : 0; }, yield() { const K = skinNow(); if (K && K.yield) K.yield(); }, // ((1.1.15) wish: its whole height, once it was set by hand (vocaleditui.js laneAsk)
  height: () => { const K = skinNow(); try { return K && K.height ? K.height() : 172; } catch (e) { return 172; } },
  title: 'Parameters: the pitch deviation and the singer\'s parameter curves, under the notes',
  icon: SVG('<path d="M3 20h18"/><path d="M3 15c3-8 6-8 9-2s5 2 9-4"/>'),
  show(on) { const K = skinNow(); if (K && K.show) { try { K.show(on, IN); } catch (e) {} } if (!on) { hide('lane'); S.lane.drag = S.lane.hover = null; hint('', []); } },
  down(e, at, box) {
    { const K = skinNow(); if (K) return K.down(e, at, boxOf(box), IN); } // (tlq-params)
    const p = partNow(), T = laneTab(), d = T && defOf(T.a); if (!p || !d || !UI.geo) return;
    box = boxOf(box); const q = pos(e, at), k = S.k, A = laneGeo(box, k), L = S.lane, R = laneRange(d);
    if (q.y < A.top - 6 * k || q.y > A.top + A.h + 6 * k) return;
    S.focus = 'lane';
    const right = rightOf(e), t = Math.max(0, Math.round(UI.geo.tickAt(q.x))), v = yToValue(d, q.y, A.top, A.h, R);
    if (q.x < A.x0) { if (!right) L.drag = { kind: 'pan', id: d.id, y0: q.y, pan0: (R.lo + R.hi) / 2 - d.def }; return; }
    const stroke = kind => { L.drag = { kind, id: d.id, t0: t, v0: v, t1: t, v1: v, st: Stroke(Math.max(1, Math.round(p.tpq / 32))) }; L.drag.st.add(t, v); };
    if (right) { S.rightAt = Date.now(); if (e.preventDefault) e.preventDefault(); stroke('erase'); }
    else if (L.tool === 'pen') stroke(e.shiftKey ? 'line' : 'draw');
    else if (L.tool === 'line') stroke('line');
    else {
      const cur = curveOf(p, d.id), hit = laneHit(cur, d, q, A, R, k), dbl = isDouble(q, 'lane');
      if (hit != null) {
        const was = selOf(d.id).has(hit);
        if (!was) setSel(d.id, [hit], ctrlOf(e) || e.shiftKey);
        L.drag = { kind: 'move', id: d.id, hit, was, ctrl: ctrlOf(e), shift: !!e.shiftKey, x0: q.x, y0: q.y, ticks: [...selOf(d.id)], moved: false, op: null };
      } else if (dbl) {
        const o = addPoint(cur, t, v, d.id === PITCH_ID, Math.max(2, Math.round(p.tpq / 4)));
        apply(opOf(d.id, o), 'Create a control point');
        setSel(d.id, [t]); L.anchor = t;
      } else if (ctrlOf(e)) stroke('draw');
      else { const a = { t: UI.geo.tickAt(q.x), v: rawValue(q.y, A, R) }; L.drag = { kind: 'marq', id: d.id, a, b: a, add: !!e.shiftKey, moved: false, x0: q.x, y0: q.y }; }
    }
    lanePanel.move(e, at, box);
  },
  move(e, at, box) {
    { const K = skinNow(); if (K) return K.move(e, at, boxOf(box), IN); } // (tlq-params)
    const p = partNow(), T = laneTab(), d = T && defOf(T.a); if (!p || !d || !UI.geo) return;
    box = boxOf(box); const q = pos(e, at), k = S.k, A = laneGeo(box, k), L = S.lane, g = L.drag, R = laneRange(d);
    const t = Math.max(0, Math.round(UI.geo.tickAt(q.x))), v = yToValue(d, q.y, A.top, A.h, R);
    L.hover = q.x >= A.x0 && q.y >= A.top - 6 * k && q.y <= A.top + A.h + 6 * k ? { x: q.x, y: clamp(q.y, A.top, A.top + A.h), t, v } : null;
    hint('Parameters', LANE_HINTS[L.tool] || []);
    if (g && g.id === d.id) {
      if (g.kind === 'pan') { const span = R.hi - R.lo; L.pan[d.id] = clamp(g.pan0 + (q.y - g.y0) / (A.h || 1) * span, d.min + span / 2 - d.def, d.max - span / 2 - d.def); }
      else if (g.kind === 'move') { if (!g.moved && Math.hypot(q.x - g.x0, q.y - g.y0) > 3 * k) g.moved = true; if (g.moved) g.op = laneMoveOp(p, d, g, e, q, A, R); }
      else if (g.kind === 'marq') { if (!g.moved && Math.hypot(q.x - g.x0, q.y - g.y0) > 3 * k) g.moved = true; g.b = { t: UI.geo.tickAt(q.x), v: rawValue(q.y, A, R) }; }
      else { g.t1 = t; g.v1 = v; if (g.kind !== 'line') g.st.add(t, v); }
    }
    redraw();
  },
  up(e, at, box) {
    { const K = skinNow(); if (K) return K.up(e, at, box ? boxOf(box) : null, IN); } // (tlq-params)
    const L = S.lane, g = L.drag, p = partNow(); L.drag = null;
    const d = g && defOf(g.id);
    if (!g || !p || !d) return redraw();
    if (g.kind === 'pan') return redraw();
    if (g.kind === 'marq') {
      if (!g.moved) { if (!g.add) clearSel(); }
      else setSel(d.id, pointsIn(curveOf(p, d.id), g.a.t, g.b.t, g.a.v, g.b.v), g.add);
      return redraw();
    }
    if (g.kind === 'move') {
      if (g.moved && g.op) { apply(opOf(d.id, g.op), 'Move control points'); setSel(d.id, g.op.ticks); L.anchor = null; }
      else if (g.shift && L.anchor != null && L.anchor !== g.hit) { // (Shift+click: everything from the last point clicked to this one)
        const a = Math.min(L.anchor, g.hit), b = Math.max(L.anchor, g.hit);
        setSel(d.id, curveOf(p, d.id).filter(q => q[1] != null && q[0] >= a && q[0] <= b).map(q => q[0]), true);
      } else if (g.was && g.ctrl) { const s = selOf(d.id); s.delete(g.hit); setSel(d.id, s); }
      else if (g.was && !g.shift) setSel(d.id, [g.hit]);
      if (!g.shift && !(g.moved && g.op)) L.anchor = g.hit;
      return redraw();
    }
    if (g.kind === 'erase') S.rightAt = Date.now();
    const op = laneOp(p, d, g); if (!op) return redraw();
    apply(opOf(d.id, op), (g.kind === 'erase' ? 'Erase ' : 'Draw ') + String(d.label || d.id).toLowerCase());
  },
  leave() { { const K = skinNow(); if (K && K.leave) return K.leave(IN); } if (!S.lane.drag) { S.lane.hover = null; hint('', []); redraw(); } },
  cancel() { { const K = skinNow(); if (K && K.cancel) return K.cancel(IN); } if (S.lane.drag) { S.lane.drag = null; redraw(); } }, // ((1.1.1) the drag given up: it went on with the mouse hovering, and kept the right-click menus away)
  paint(G, box) {
    { const K = skinNow(); if (K) { hide('lane'); return K.paint(G, boxOf(box), IN); } } // (tlq-params)
    const k = measure(G), C = look(), p = partNow(), geo = UI.geo; box = boxOf(box);
    if (typeof document !== 'undefined') { place('lane', laneDom(), box, 'flex'); laneSync(); }
    const T = laneTab(), d = T && defOf(T.a), A = laneGeo(box, k), L = S.lane, read = laneEl ? laneEl.querySelector('.vc-read') : {};
    G.save();
    G.beginPath(); G.rect(box.x, box.y, box.w, box.h); G.clip();
    if (!C.see) { G.fillStyle = C.lane; G.fillRect(box.x, box.y, box.w, box.h); } // ((1.1.1, round 4) "make the parameters panel transparent": in the editor its ground is the editor's thin veil over the roll's ground and the singer's portrait
    G.font = 11 * k + 'px system-ui, sans-serif'; G.textBaseline = 'middle';
    if (!p || !d || !geo) {
      G.fillStyle = C.muted; G.fillText('No part is open.', box.x + 12 * k, A.top + A.h / 2);
      read.textContent = ''; G.restore(); return;
    }
    const R = laneRange(d), yv = v => valueToY(d, v, A.top, A.h, R), yd = yv(d.def);
    // the scale at the left: the top and the bottom values in sight
    G.fillStyle = C.muted; G.textAlign = 'left';
    G.fillText(signed(d, snapValue(d, R.hi)), box.x + 8 * k, A.top + 4 * k); G.fillText(signed(d, snapValue(d, R.lo)), box.x + 8 * k, A.top + A.h - 4 * k);
    G.beginPath(); G.rect(A.x0, box.y, A.xr - A.x0, box.h); G.clip();
    // the bars and the beats, as the roll's
    try {
      const pure = UI.pure, ta = geo.tickAt(A.x0), tb = geo.tickAt(A.xr), own = typeof UI.lines === 'function' && UI.G ? UI.lines(UI.G) : null;
      if (own && own.length) { // (the roll's own lines this frame: the lane lines up with it)
        const lw = Math.max(1, Math.round(k));
        for (const ln of own) { G.fillStyle = ln.k === 0 ? C.barL : ln.k === 1 ? C.beatL : C.gridL; G.fillRect(ln.x, A.top - 6 * k, lw, A.h + 12 * k); }
      } else if (pure && pure.gridLines) {
        const beatPx = geo.xOf(ta + p.tpq) - geo.xOf(ta), lw = Math.max(1, Math.round(k));
        for (const ln of pure.gridLines(p, ta, tb, beatPx >= 9 * k ? 1 / 4 : 'bar', 400)) { G.fillStyle = ln.bar ? C.barL : C.beatL; G.fillRect(Math.round(geo.xOf(ln.tick)), A.top - 6 * k, lw, A.h + 12 * k); }
      }
    } catch (e) {}
    G.save(); G.beginPath(); G.rect(A.x0, A.top - 6 * k, A.xr - A.x0, A.h + 12 * k); G.clip();
    G.lineJoin = G.lineCap = 'round';
    // the parameter behind: grey, faint
    const db = T.b != null ? defOf(T.b) : null;
    if (db) {
      const Rb = laneRange(db), cb = curveOf(p, db.id), pitchB = db.id === PITCH_ID;
      G.lineWidth = 1.25 * k; G.strokeStyle = C.muted; G.globalAlpha = 0.5;
      if (lanePath(G, cb, db, modeOf(p, db.id), A, Rb, k, !pitchB)) G.stroke();
      if (!cb.length || pitchB) { const y = valueToY(db, db.def, A.top, A.h, Rb); G.setLineDash([2 * k, 2 * k]); G.beginPath(); G.moveTo(A.x0, y); G.lineTo(A.xr, y); G.stroke(); G.setLineDash([]); }
      G.globalAlpha = 1;
    }
    // the parameter edited (while dragging: as it will be), in the part's color; dotted where nothing is drawn (the default)
    let cur = curveOf(p, d.id), sel = selOf(d.id);
    const g = L.drag && L.drag.id === d.id ? L.drag : null, pitchA = d.id === PITCH_ID;
    const op = g && (g.kind === 'move' ? g.op : g.kind === 'draw' || g.kind === 'line' || g.kind === 'erase' ? laneOp(p, d, g) : null);
    if (op) { cur = replaceRange(cur, op.from, op.to, op.pts); if (g.kind === 'move') sel = new Set(op.ticks); }
    G.lineWidth = 1.5 * k; G.strokeStyle = C.part;
    if (pitchA || !cur.length) { G.beginPath(); G.moveTo(A.x0, yd); G.lineTo(A.xr, yd); G.setLineDash([1.5 * k, 1.5 * k]); G.stroke(); G.setLineDash([]); }
    if (lanePath(G, cur, d, modeOf(p, d.id), A, R, k, !pitchA)) G.stroke();
    if (g && g.kind === 'erase' && g.st.size) {
      const x0 = geo.xOf(g.st.from()), x1 = geo.xOf(g.st.to());
      G.globalAlpha = 0.14; G.fillStyle = C.hi; G.fillRect(x0, A.top - 6 * k, Math.max(2 * k, x1 - x0), A.h + 12 * k); G.globalAlpha = 1;
    }
    // the control points (Control Point tool; the chosen ones always): white when chosen
    {
      const a = Math.floor(geo.tickAt(A.x0 - 8 * k)), b = geo.tickAt(A.xr + 8 * k), i0 = lower(cur, a);
      let i1 = i0; while (i1 < cur.length && cur[i1][0] <= b) i1++;
      const dots = L.tool === 'points' && i1 - i0 <= 600;
      for (let i = i0; i < i1; i++) {
        const q = cur[i]; if (q[1] == null) continue;
        const on = sel.has(q[0]); if (!on && !dots) continue;
        const x = geo.xOf(q[0]), y = yv(q[1]), r = (on ? 3.5 : 2.5) * k;
        G.fillStyle = on ? C.sel : C.lane; G.strokeStyle = on ? C.sel : C.part; G.lineWidth = 1.25 * k;
        G.beginPath(); G.rect(x - r, y - r, 2 * r, 2 * r); G.fill(); G.stroke();
      }
    }
    if (g && g.kind === 'marq' && g.moved) {
      const x0 = geo.xOf(g.a.t), x1 = geo.xOf(g.b.t), y0 = A.top + (R.hi - g.a.v) / (R.hi - R.lo) * A.h, y1 = A.top + (R.hi - g.b.v) / (R.hi - R.lo) * A.h;
      G.globalAlpha = 0.12; G.fillStyle = C.hi; G.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      G.globalAlpha = 0.8; G.lineWidth = k; G.strokeStyle = C.hi; G.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      G.globalAlpha = 1;
    }
    G.restore();
    // the playhead, as on the roll
    const PX = UI.G && isNum(UI.G.playX) ? UI.G.playX : null;
    if (PX != null) { G.globalAlpha = 0.85; G.fillStyle = C.play; G.fillRect(Math.round(PX), A.top - 6 * k, Math.max(1, Math.round(k)), A.h + 12 * k); G.globalAlpha = 1; }
    // the pointer: the curve's value there, and the pointer's own, in the strip
    const h = L.hover;
    if (h) {
      const pv = pitchA ? evalCurve(cur, h.t) : null, cv = pitchA ? (pv == null ? 0 : pv) : evalParam(cur, h.t, d.def);
      read.textContent = (d.label || d.id) + ' ' + signed(d, snapValue(d, cv)) + ', pointer ' + signed(d, h.v);
    } else { const n = sel.size; read.textContent = n ? (n === 1 ? '1 control point selected' : n + ' control points selected') : ''; }
    G.restore();
  },
};
/* ---------------- the Notes Panel (Ctrl+B): the selected notes' properties */

/* The selected notes' ids: what the UI names (the contract leaves the name open), else the note Alt+double-clicked. */
function uiSelection() {
  let s = null;
  try {
    s = typeof UI.selection === 'function' ? UI.selection() : UI.selection != null ? UI.selection : typeof UI.selected === 'function' ? UI.selected() : UI.selected;
  } catch (e) {}
  return s && typeof s !== 'string' && typeof s[Symbol.iterator] === 'function' ? Array.from(s, x => x && typeof x === 'object' ? x.id : x) : [];
}
function selectedIds() {
  const a = uiSelection(), P = S.props;
  if (P.own != null && a.join(',') !== P.ownSig) P.own = null; // (the selection moved on since that double-click)
  return P.own != null ? [P.own] : a;
}
function selectedNotes() {
  const p = partNow(); if (!p || !p.notes) return [];
  const ids = new Set(selectedIds().map(String));
  return ids.size ? p.notes.filter(n => ids.has(String(n.id))) : [];
}
/* (1.0.29, side panels — v129-notes/briefs/sv2-panels.md) The Notes Panel sits in the editor's side column (its icon in
   the bar at the right, Ctrl+B), made of the column's kit (MAPVocalUI.side.kit), with Studio 2's sections — the same
   for every singer: PITCH MODE (Singing / Rap) · VIBRATO · EXPRESSION · AI RETAKES · LANGUAGE · PHONEMES · NOTE (Mute,
   Detune) · then the singer's own per-note values by their `section` (the adapters'; else by their ids:
   MAPVocalUI.pure.sectionOf). What a singer can't do (MAPVocalUI.side.caps) stays in its place, grayed, with one plain
   line. Several notes are changed together; where they differ a row says "Mixed". */
const KIT = () => (UI && UI.side && UI.side.kit) || null;
const NOTE_ICON = '<path d="M7.500 12.200V5l8-1.700v7.200"/><circle cx="5.300" cy="12.200" r="2.200"/><circle cx="13.300" cy="10.500" r="2.200"/><path d="M3 19.500h8.300M15.700 19.500H21"/><circle cx="13.500" cy="19.500" r="2.200"/>'; // ((1.1.15) a note over a slider: not the Notes tab's note
const NOTE_SECTIONS = ['Pitch Mode', 'Vibrato', 'Expression', 'Retakes', 'Language', 'Phonemes', 'Note'];
const isSwitch = d => d.kind === 'bool' || (d.kind == null && d.min === 0 && d.max === 1 && d.step === 1);
const attrKind = d => (d.kind === 'choice' && Array.isArray(d.choices) ? 'choice' : isSwitch(d) ? 'bool' : 'number');
/* A per-note value that isn't a number (a switch, a choice) over several notes: { mixed, value, set }. */
function attrStateAny(notes, d) {
  const has = n => !!n.attrs && n.attrs[d.id] != null;
  // ((1.1.15) a note that says nothing has the setting's own default: Even syllable duration is on there, and showed off
  const vals = notes.map(n => { const v = has(n) ? n.attrs[d.id] : d.def; return attrKind(d) === 'bool' ? !!v : v; });
  return Object.assign(mixed(vals), { set: notes.filter(has).length });
}
/* What a switch writes: its default is no setting at all (null), the other way is. */
const boolValue = (d, on) => (!!on === !!d.def ? null : d.kind === 'bool' && d.max == null ? !!on : on ? 1 : 0);
/* The Notes Panel's sections for a part's per-note defs: → { groups: [{ name, defs }], mute, detune, mode: the defs the
   fixed rows stand for (taken out of their groups) }. bySection / commonOf: MAPVocalUI.pure's. */
function noteLayout(defs, bySection, commonOf, common) {
  const L = (defs || []).filter(d => d && d.id != null), is = (d, re, c) => re.test(String(d.id)) || (commonOf ? commonOf(d, common) === c : d.common === c);
  const mute = L.find(d => is(d, /^muted?$/i, 'muted')) || null, detune = L.find(d => is(d, /^detune$/i, 'detune')) || null, mode = L.find(d => is(d, /^(rap|pitchMode|musicalType)$/i, 'pitchMode')) || null;
  const rest = L.filter(d => d !== mute && d !== detune && d !== mode);
  const groups = bySection ? bySection(rest, 'note', NOTE_SECTIONS, common) : NOTE_SECTIONS.map(name => ({ name, defs: name === 'Note' ? rest : [] }));
  return { groups, mute, detune, mode };
}
/* ((1.1.5, exppad) The expression pad on the page: a square with a thin crosshair through the middle and a round knob, the
   four words at its corners, the numbers under it ((1.1.15) both were inside, under the dot). The dot is dragged anywhere in the square (it follows at
   once; what the notes get is sent ONCE, at the release: one undo step, one write to the singer — as the Notes panel's
   sliders are sent at theirs); a press on the dot takes it from where it is, elsewhere it jumps there. A click alone
   is sent a moment later: the first click of a double-click (back to the center) sends nothing. Arrow keys (focused by
   Tab): a step, Shift + arrow a bigger one — sent when the key is let go; Home: the center. Escape during a drag: back.
   Several notes that differ: the dot at the first one's, dimmer; a drag sets them all.
   D: padDefs' { x, y } · h: { at() → what the press saw (the session, the notes' ids), change(x, y, at) }.
   → { el, pad, set({ x, y, mixed, off, title }) } */
const PAD_DBL = 320; // ms: a click's wait for a second one
function padCtl(D, h) {
  styles(); // (Properties shows it too, before this file's own panel was ever open)
  const U = (UI && UI.pure) || {}, mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const txt = (d, v) => (U.numText ? U.numText(d, v) : String(v));
  const el = mk('div', 'vs-row vc-padrow'), pad = mk('div', 'vc-pad'), square = mk('div', 'vc-pad-sq'), inner = mk('div', 'vc-pad-in'), dot = mk('i', 'vc-pad-dot'), read = mk('span', 'vc-pad-v'); // (inner: −1 … 1, so far inside of the square that the dot is whole everywhere)
  pad.tabIndex = 0; pad.setAttribute('role', 'slider'); pad.setAttribute('aria-label', 'Expression pad'); pad.setAttribute('aria-valuemin', '-1'); pad.setAttribute('aria-valuemax', '1');
  PAD_WORDS.forEach((w, i) => pad.appendChild(mk('span', 'vc-pad-w ' + ['tl', 'tr', 'bl', 'br'][i], w)));
  inner.appendChild(dot); square.appendChild(inner); pad.append(square, read);
  el.appendChild(pad);
  const C = { x: 0, y: 0, mixed: false, off: true };
  let drag = null, keyed = false, wait = 0, waitAt = null;
  const moves = () => typeof window !== 'undefined' && !!window.MAPMotion && window.MAPMotion.live();
  // ((1.1.15) sent somewhere by a click on another note, an undo, a double-click: it glides there (dragged, it is where the pointer is)
  const glide = (x, y) => {
    const w = (x !== C.x || y !== C.y) && dot.animate && moves() ? inner.clientWidth / 2 : 0;
    if (w) dot.animate([{ translate: (C.x - x) * w + 'px ' + (y - C.y) * w + 'px' }, { translate: '0px 0px' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)', composite: 'add' });
  };
  const show = (x, y, live) => {
    if (!live) glide(x, y);
    C.x = x; C.y = y;
    dot.style.left = Math.round((x + 1) * 5000) / 100 + '%'; dot.style.top = Math.round((1 - y) * 5000) / 100 + '%';
    const t = 'X ' + txt(D.x, x) + '   Y ' + txt(D.y, y);
    const says = C.mixed && !live ? 'Mixed' : t, was = read.textContent;
    read.textContent = says;
    pad.classList.toggle('unset', says !== 'Mixed' && !padNum(x) && !padNum(y)); // ((1.1.15) the center: nothing set, the voice's own (padOps). Its numbers are gray, as every other's
    if (was && says !== was && (says === 'Mixed' || was === 'Mixed') && read.animate && moves()) read.animate([{ opacity: 0 }, { opacity: 1 }], 220);
    pad.setAttribute('aria-valuenow', String(x)); pad.setAttribute('aria-valuetext', C.mixed && !live ? 'Mixed' : t);
  };
  const send = (x, y, at) => { try { h.change(padNum(x), padNum(y), at || null); } catch (e) {} };
  const unwait = () => { if (wait) clearTimeout(wait); wait = 0; const a = waitAt; waitAt = null; return a; };
  const end = (e, keep) => {
    const d = drag;
    if (!d || (e && d.id != null && e.pointerId != null && e.pointerId !== d.id)) return;
    drag = null; pad.classList.remove('on');
    try { pad.releasePointerCapture(d.id); } catch (er) {}
    if (pad.blur) pad.blur(); // (the keys go back to the editor: its arrows move notes, Space plays)
    if (!keep) { C.mixed = d.mixed; show(d.x0, d.y0); return; }
    if (d.moved) { unwait(); send(C.x, C.y, d.at); return; }
    unwait();
    waitAt = { x: C.x, y: C.y, at: d.at };
    wait = setTimeout(() => { const a = unwait(); if (a) send(a.x, a.y, a.at); }, PAD_DBL);
  };
  pad.addEventListener('pointerdown', e => {
    if (C.off || drag || (e.button != null && e.button !== 0)) return;
    const r = [inner, pad].map(q => (q.getBoundingClientRect ? q.getBoundingClientRect() : null)).find(q => q && q.width > 0 && q.height > 0);
    if (!r) return;
    const px = r.left + (C.x + 1) / 2 * r.width, py = r.top + (1 - C.y) / 2 * r.height, onDot = Math.hypot(e.clientX - px, e.clientY - py) <= 8;
    drag = { id: e.pointerId, r, gx: onDot ? px - e.clientX : 0, gy: onDot ? py - e.clientY : 0, cx: e.clientX, cy: e.clientY, moved: false, x0: C.x, y0: C.y, mixed: C.mixed, at: h.at ? h.at() : null };
    if (waitAt) drag.at = waitAt.at; // (the second press of a double-click: the notes of the first)
    try { pad.setPointerCapture(e.pointerId); } catch (er) {}
    pad.classList.add('on');
    const v = padFrom(e.clientX + drag.gx, e.clientY + drag.gy, r); show(v.x, v.y, true);
  });
  pad.addEventListener('pointermove', e => {
    const d = drag;
    if (!d || (d.id != null && e.pointerId != null && e.pointerId !== d.id)) return;
    if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 3) return; // (a hand's tremble in a click is no drag)
    d.moved = true;
    const v = padFrom(e.clientX + d.gx, e.clientY + d.gy, d.r); show(v.x, v.y, true);
  });
  pad.addEventListener('pointerup', e => end(e, true));
  pad.addEventListener('pointercancel', e => end(e, false));
  pad.addEventListener('dblclick', e => {
    if (C.off) return;
    if (e && e.preventDefault) e.preventDefault();
    const a = unwait();
    show(0, 0); send(0, 0, a ? a.at : h.at ? h.at() : null);
  });
  pad.addEventListener('keydown', e => {
    if (C.off) return;
    if (e.key === 'Escape' && drag) { end(null, false); e.preventDefault(); e.stopPropagation(); return; }
    if (drag || e.ctrlKey || e.metaKey || e.altKey) return; // (Ctrl+Z and the like: the editor's)
    const home = e.key === 'Home', v = home ? { x: 0, y: 0 } : padKey(C.x, C.y, e.key, !!e.shiftKey);
    if (!v) return;
    e.preventDefault(); e.stopPropagation(); // (the arrows are the pad's here: not the notes')
    { const a = unwait(); if (a) send(a.x, a.y, a.at); } // (a click still waiting goes first: its own step)
    show(v.x, v.y, true);
    if (home) { keyed = false; send(0, 0, null); } else keyed = true;
  });
  const keyEnd = () => { if (!keyed) return; keyed = false; send(C.x, C.y, null); };
  pad.addEventListener('keyup', e => { if (/^Arrow/.test(e.key || '')) keyEnd(); });
  pad.addEventListener('blur', keyEnd);
  return { el, pad, dot, read, inputs: [pad], get busy() { return !!(drag || wait || keyed); }, set(st) {
    st = st || {};
    C.off = !!st.off;
    if (C.off && drag) end(null, false);
    pad.classList.toggle('dis', C.off); el.classList.toggle('vs-dis', C.off);
    pad.tabIndex = C.off ? -1 : 0; pad.setAttribute('aria-disabled', C.off ? 'true' : 'false');
    if (!drag && !wait && !keyed) { C.mixed = !!st.mixed; pad.classList.toggle('mixed', C.mixed); show(isNum(st.x) ? st.x : 0, isNum(st.y) ? st.y : 0); } // (the one being dragged, or sent in a moment, is left alone)
    if (st.title != null && pad.title !== st.title) pad.title = st.title;
  } };
}
/* The pad's place sent to the notes: those chosen when the press began (at), in the part being edited then — none if
   another part is open now (its notes may have the same ids). One undo step: "Expression". */
function padSend(D, x, y, at) {
  const s = session(), p = partNow();
  if (!s || !p || !Array.isArray(p.notes) || (at && at.s && at.s !== s)) return false;
  const ids = new Set(((at && at.ids) || selectedIds()).map(String)), ops = padOps(p.notes.filter(n => ids.has(String(n.id))), D, x, y);
  if (!ops.length) return false;
  apply(ops, 'Expression');
  return true;
}
let propsEl = null;
function propsHost() {
  if (propsEl) return propsEl;
  const h = UI && typeof UI.panelEl === 'function' ? UI.panelEl('props') : null;
  if (!h || !KIT() || typeof document === 'undefined') return null;
  styles();
  propsEl = document.createElement('div'); propsEl.className = 'vc-notes';
  h.appendChild(propsEl);
  return propsEl;
}
function propsBuild(el, p, F) {
  const K = KIT(), U = UI.pure || {}, caps = F.caps || {}, common = F.common || {}, why = c => (UI.side.why ? UI.side.why(c) : '');
  const F0 = fmtOf(F.kind), plain = !!(F0 && F0.ghosts === false); // ((1.1.5, solid) no made-up grayed controls for what the singer has not (voicepanel.js says why)
  el.textContent = '';
  const R = el._ = { rows: [], vib: [], vibOff: caps.vibrato === false, phOff: caps.phonemes === false, modOff: caps.vibratoMod === false };
  R.title = K.title(el, 'Note settings', NOTE_ICON);
  R.none = K.line('Select one or more notes to see and change them here.', el); R.none.className += ' vc-ntop st-fold';
  const Lay = noteLayout(p && p.noteAttrDefs, U.bySection, U.commonOf, common), of = name => (Lay.groups.find(g => g.name === name) || { defs: [] }).defs;
  const label = (d, sec) => (U.defLabel ? U.defLabel(d, common, sec) : d.label || d.id);
  const sendAttr = (d, v, what) => { const ns = selectedNotes(); if (ns.length) apply(setOps(ns, ['attr', d.id, v]), what || d.label || d.id); };
  const row = (host, d, sec, lab) => {
    const kind = attrKind(d), name = lab || label(d, sec);
    const ctl = kind === 'bool' ? K.check({ id: d.id, label: name }, { change: on => sendAttr(d, boolValue(d, on), name) })
      : kind === 'choice' ? K.choice({ id: d.id, label: name, choices: d.choices }, { scope: 'vn', change: v => sendAttr(d, v, name) })
      : K.slider(Object.assign({}, d, { label: name }), { scope: 'vn', change: v => sendAttr(d, snapValue(d, v), name) });
    host.appendChild(ctl.el);
    const r = { d, kind, ctl, off: false, when: d.when === 'rap' || d.when === 'singing' ? d.when : '' }; // (when: only for rap notes / only for sung ones)
    R.rows.push(r);
    return r;
  };
  const backs = R.backs = [];
  const back = (host, ds, vib) => { if (ds.length) backs.push(K.button('Back to the singer\'s defaults', 'The selected notes sing these values as the singer decides again', () => {
    const ns = selectedNotes(); if (!ns.length) return;
    apply(ns.map(n => { const a = Object.assign({}, n.attrs); for (const d of ds) delete a[d.id]; return { t: 'set', id: n.id, f: Object.assign({ attrs: a }, vib && n.vib ? { vib: null } : null) }; }), 'Back to the singer\'s defaults');
  }, host)); if (ds.length) Object.assign(backs[backs.length - 1], { _ds: ds, _vib: !!vib }); }; // ((1.1.5, wf-ui) _ds: what it takes off (propsFill grays it where none of it is set); ((1.1.15) _vib: the note's own vibrato too
  // PITCH MODE: Singing / Rap
  const sPM = K.section(el, 'notes.Pitch Mode', 'Pitch mode'), dPM = caps.rap === false ? null : Lay.mode;
  const pmChoices = dPM && attrKind(dPM) === 'choice' ? dPM.choices : [{ value: 0, label: 'Singing' }, { value: 1, label: 'Rap' }];
  R.pm = K.seg({ id: 'pitchMode', label: 'Pitch mode', choices: pmChoices }, { change: v => { if (dPM) sendAttr(dPM, attrKind(dPM) !== 'choice' && !v ? null : dPM.kind === 'bool' ? !!v : v, 'Pitch mode'); } });
  R.pmDef = dPM; R.pm0 = pmChoices[0].value;
  if (dPM || !plain) sPM.body.appendChild(R.pm.el);
  if (!dPM) sPM.off(why('rap') || 'Nothing to set here for these notes');
  for (const d of of('Pitch Mode')) row(sPM.body, d, 'Pitch Mode').off = !dPM;
  // VIBRATO: the singer's own, or this note's
  const sV = K.section(el, 'notes.Vibrato', 'Vibrato');
  R.dc = K.check({ id: 'vibDefault', label: 'Singer\'s default' }, { change: on => { const ns = selectedNotes(); if (ns.length) apply(setOps(ns, ['vibDefault', on]), 'Vibrato'); } });
  sV.body.appendChild(R.dc.el);
  for (const f of vibFieldsOf(fmtOf(F.kind))) { const ctl = K.slider(f, { scope: 'vnv', change: v => { const ns = selectedNotes(); if (ns.length) apply(setOps(ns, ['vib', f.id, snapValue(f, v)]), 'Vibrato'); } }); sV.body.appendChild(ctl.el); R.vib.push({ d: f, ctl }); }
  // ((1.1.5, solid) only the vibrato MODULATION is off where the singer has none: VOCALOID7's AI vibrato depths (this
  // section by their ids) were grayed with it, never to be changed)
  for (const d of of('Vibrato')) row(sV.body, d, 'Vibrato', (U.commonOf ? U.commonOf(d, common) : d.common) === 'vibratoMod' ? 'Vibrato modulation' : '').off = vibRowOff(d, R.modOff, U.commonOf, common);
  back(sV.body, of('Vibrato'), !R.vibOff);
  if (R.vibOff && (R.modOff || !of('Vibrato').length)) sV.off(why('vibrato')); else if (R.vibOff) K.line(why('vibrato'), sV.body);
  // EXPRESSION, AI RETAKES, LANGUAGE
  const sE = K.section(el, 'notes.Expression', 'Expression'), exD = R.padD = padDefs(of('Expression')); // ((1.1.5, exppad) Studio 2's pad for its pair, not two sliders
  if (exD) { R.pad = padCtl(exD, { at: () => ({ s: session(), ids: selectedIds() }), change: (x, y, at) => padSend(exD, x, y, at) }); sE.body.appendChild(R.pad.el); }
  for (const d of of('Expression')) if (!exD || (d !== exD.x && d !== exD.y)) row(sE.body, d, 'Expression');
  if (!of('Expression').length || caps.expression === false) { for (const r of R.rows) if (of('Expression').includes(r.d)) r.off = true; R.padOff = true; sE.off(why('expression') || 'Nothing to set here for these notes'); }
  const sT = K.section(el, 'notes.Retakes', 'AI retakes');
  for (const d of of('Retakes')) row(sT.body, d, 'Retakes');
  // ((1.1.1, singer) the takes themselves — new, chosen, liked, cropped — are made here now: sidepanels.js AI RETAKES)
  const TKS = typeof window !== 'undefined' && window.MAPSidePanels && window.MAPSidePanels.takes;
  try { R.takes = TKS && caps.takes ? TKS.build(sT.body) : null; } catch (e) { R.takes = null; }
  if (!of('Retakes').length && !R.takes) sT.off(why('takes') || 'This singer has no AI retakes');
  const sL = K.section(el, 'notes.Language', 'Language');
  for (const d of of('Language')) row(sL.body, d, 'Language', 'Note language');
  if (!of('Language').length || caps.noteLanguage === false) { for (const r of R.rows) if (of('Language').includes(r.d)) r.off = true; sL.off(why('noteLanguage') || (caps.language ? 'The language is the whole part\'s: see the Voice panel' : why('language'))); }
  // PHONEMES
  const sP = K.section(el, 'notes.Phonemes', 'Phonemes');
  R.ph = K.text({ id: 'phon', label: '', title: 'Phonemes' }, { scope: 'vn', change: v => { const ns = selectedNotes(); if (ns.length) apply(setOps(ns, ['phon', v]), 'Phonemes'); } });
  sP.body.appendChild(R.ph.el);
  if (R.phOff) sP.off(why('phonemes') || 'Phonemes can\'t be typed for this singer'); else K.line('Typed as the singer writes them. Empty: automatic.', sP.body);
  // NOTE: Mute, Detune, and the singer's other plain values of a note
  const sN = K.section(el, 'notes.Note', 'Note'), dM = caps.mute === false ? null : Lay.mute, dD = caps.detune === false ? null : Lay.detune;
  R.mute = K.check({ id: 'mute', label: 'Mute' }, { change: on => { if (dM) sendAttr(dM, on ? (dM.kind === 'bool' && dM.max == null ? true : 1) : null, on ? 'Mute' : 'Unmute'); } });
  R.muteDef = dM;
  sN.body.appendChild(R.mute.el);
  if (dD) row(sN.body, dD, 'Note', 'Detune');
  else if (!plain) { const g = K.slider({ id: '~detune', label: 'Detune', min: -50, max: 50, def: 0, unit: 'cents' }, { scope: 'vn' }); g.set({ v: 0, off: true }); sN.body.appendChild(g.el); }
  for (const d of of('Note')) row(sN.body, d, 'Note');
  back(sN.body, (dD ? [dD] : []).concat(of('Note')));
  const lacks = [dM ? '' : 'mute', dD ? '' : 'detune'].filter(Boolean);
  if (lacks.length) K.line([...new Set(lacks.map(why).filter(Boolean))].join(', '), sN.body);
  R.muteWhy = dM ? '' : why('mute');
  // the singer's own sections (Pitch Transition, More …)
  for (const g of Lay.groups) {
    if (NOTE_SECTIONS.includes(g.name) || !g.defs.length) continue;
    const s = K.section(el, 'notes.' + g.name, g.name);
    for (const d of g.defs) row(s.body, d, g.name);
    back(s.body, g.defs);
  }
}
function propsFill() {
  const el = propsHost(); if (!el) return;
  const p = partNow(), F = UI.side.facts ? UI.side.facts() : { caps: {}, common: {}, kind: '' };
  const sig = p ? [p.key || '', p.kind || '', F.kind, JSON.stringify(F.caps), (p.noteAttrDefs || []).map(d => [d.id, d.section || '', d.common || '', d.kind || ''].join(':')).join(',')].join('\u0001') : '';
  if (!el._ || el._sig !== sig) { propsBuild(el, p, F); el._sig = sig; }
  const R = el._, ns = selectedNotes(), n0 = !ns.length;
  R.title.note(n0 ? '' : ns.length === 1 ? '1 note' : ns.length + ' notes');
  R.none.hidden = !n0;
  const vs = vibState(ns);
  R.dc.set({ v: vs.def === true, mixed: vs.def === 'mixed', off: n0 || R.vibOff, title: 'On: the singer decides the vibrato of the selected notes. Off: the values here' });
  for (const r of R.vib) { const st = vs[r.d.id]; r.ctl.set({ v: st.value, mixed: st.mixed, off: n0 || R.vibOff || vs.def === true }); }
  // (a value only rap notes have, or only sung ones: off while the selection is all of the other kind)
  let modeNow = '';
  if (R.pmDef && !n0) { const k = ns.map(n => (n.attrs && n.attrs[R.pmDef.id] ? 'rap' : 'singing')); modeNow = k.every(x => x === k[0]) ? k[0] : ''; } else if (!R.pmDef) modeNow = 'singing';
  for (const r of R.rows) {
    const whenOff = !!r.when && !!modeNow && r.when !== modeNow;
    const st = r.kind === 'number' ? attrState(ns, r.d) : attrStateAny(ns, r.d);
    r.ctl.set({ v: n0 ? (r.kind === 'bool' ? !!r.d.def : r.d.def) : r.kind === 'bool' ? !!st.value : st.value, mixed: st.mixed, unset: !n0 && !st.set, off: n0 || r.off || whenOff,
      title: n0 ? '' : whenOff ? (r.when === 'rap' ? 'Only for rap notes' : 'Only for sung notes') : st.mixed ? 'The selected notes differ. A value set here goes to all of them' : !st.set ? 'The singer\'s default' : '' });
  }
  if (R.pmDef) { const st = attrStateAny(ns, Object.assign({}, R.pmDef, { def: R.pmDef.def != null ? R.pmDef.def : R.pm0 })); R.pm.set({ v: n0 ? R.pm0 : attrKind(R.pmDef) === 'bool' ? (st.value ? 1 : 0) : st.value, mixed: st.mixed, off: n0 }); }
  else R.pm.set({ v: R.pm0, off: true });
  if (R.pad) { // ((1.1.5, exppad)
    const ps = padState(ns, R.padD), U = UI.pure || {}, num = (d, v) => (U.numText ? U.numText(d, v) : String(v));
    R.pad.set({ x: ps.x, y: ps.y, mixed: ps.mixed, off: n0 || !!R.padOff,
      title: n0 ? '' : R.padOff ? (typeof F.why === 'function' ? F.why('expression') : '') : (ps.mixed ? 'The selected notes differ: the dot is the first one\'s. A drag sets them all.\n' : 'X ' + num(R.padD.x, ps.x) + '   Y ' + num(R.padD.y, ps.y) + (ps.set ? '' : ' (the voice\'s own)') + '\n')
        + 'Drag the dot: how the notes are sung. Double-click: the center (the voice\'s own). Arrow keys: a step' });
  }
  const pm = mixed(ns.map(n => n.phon || ''));
  R.ph.set({ v: n0 ? '' : pm.value, mixed: pm.mixed, placeholder: n0 ? '' : 'Automatic', off: n0 || R.phOff });
  if (R.muteDef) { const st = attrStateAny(ns, Object.assign({}, R.muteDef, { kind: 'bool' })); R.mute.set({ v: !n0 && !!st.value, mixed: st.mixed, off: n0, title: 'Mute Note (Ctrl+M): a muted note is not sung' }); }
  else R.mute.set({ v: false, off: true, title: R.muteWhy });
  // ((1.1.5, wf-ui) grayed where the selected notes hold none of its values already — it was on, and did nothing
  for (const b of R.backs) { const some = !n0 && ns.some(n => (b._vib && n.vib) || (n.attrs && (b._ds || []).some(d => n.attrs[d.id] != null))); b.disabled = !some; const t = some || n0 ? 'The selected notes sing these values as the singer decides again' : 'The selected notes sing the singer\'s own values here already'; if (b.title !== t) b.title = t; }
  if (R.takes) { try { R.takes.fill(ns); } catch (e) {} } // (1.1.1, singer)
}
function propsSig() {
  const p = partNow(), s = session();
  return (p ? p.key : '') + '|' + selectedIds().join(',') + '|' + (S.props.rev || 0) + '|' + (s ? 1 : 0);
}
const propsPanel = {
  id: 'props', label: 'Note settings', side: true, order: 20, icon: NOTE_ICON,
  title: 'Note settings (Ctrl+B): the selected notes. Pitch mode, vibrato, language, phonemes, mute, detune and the singer\'s own values. Alt+double-click a note opens it too',
  show(on) { S.props.open = !!on; if (on) { S.props.sig = propsSig(); propsFill(); } },
  paint() {
    if (!S.props.open) return;
    const sig = propsSig();
    if (sig !== S.props.sig || !propsEl) { S.props.sig = sig; propsFill(); }
  },
  down() {}, move() {}, up() {},
};
/* Open the Properties panel from code, whichever way the UI has for it. */
function openProps() {
  for (const f of ['showPanel', 'openPanel', 'panel']) if (typeof UI[f] === 'function') { try { UI[f]('props', true); } catch (e) {} break; }
  S.props.sig = ''; redraw();
  setTimeout(() => { const el = propsEl && propsEl.querySelector && propsEl.querySelector('input[type=text]:not([disabled])'); if (el && S.props.open) el.focus(); }, 60);
}
/* Alt+double-click a note → its properties. (The UI may do this itself; then this finds nothing new to do.) */
function onDbl(e) {
  if (!e.altKey || !UI || !session() || !UI.geo || !S.rect) return;
  if (e.target && e.target.closest && e.target.closest('.vc-over, input, select, textarea, button')) return;
  const p = partNow(); if (!p || !p.notes) return;
  let q, t, key;
  try { q = fromClient(e.clientX, e.clientY); t = UI.geo.tickAt(q.x); key = Math.round(rowMap(UI.geo).p(q.y)); } catch (err) { return; }
  const n = p.notes.find(x => t >= x.on && t < x.on + x.dur && x.key === key); if (!n) return;
  const ids = uiSelection().map(String);
  // (a note of the selection: the whole selection's properties; another note: that note's)
  S.props.own = ids.includes(String(n.id)) ? null : n.id; S.props.ownSig = ids.join(',');
  try { if (typeof UI.select === 'function' && S.props.own != null) { UI.select([n.id]); S.props.own = null; } } catch (err) {}
  openProps();
}

/* ---------------- the keys (Studio 2's defaults). The window hears them first (capture), so they are ours before the
   editor's own key() and the player's: only what is listed here is taken, and only in Edit mode, never while typing. */

function typing(e) {
  const t = e.target, tag = t && t.tagName;
  return !!t && (tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable || (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes(t.type)));
}
/* ((1.1.1) a dialog of the page is up — the voice picker, Settings …: the keys are its own. This listener hears them
   first (the window, capture), so a Delete or a Backspace on the picker's list took away the chosen control points
   behind it, and Ctrl+B / Alt+3 changed the editor under it.) */
const dialogUp = () => { try { return typeof document !== 'undefined' && typeof document.querySelector === 'function' && !!document.querySelector('dialog[open]'); } catch (e) { return false; } };
const laneOpen = () => !!S.shown.lane;
function openLane() { try { if (!laneOpen() && UI.showPanel) UI.showPanel('params', true); } catch (e) {} }
/* → true: the key was ours. */
function key(e) {
  if (!UI || UI.active === false || !session() || !partNow() || typing(e) || dialogUp() || UI.holding) return false; // ((1.1.1) holding: the voice is being changed — the editor keeps the keys)
  const p = partNow(), k = e.key || '', K = k.length === 1 ? k.toLowerCase() : k, code = e.code || '', mod = ctrlOf(e), alt = !!e.altKey, sh = !!e.shiftKey;
  const is = c => K === c || code === 'Key' + c.toUpperCase();
  if (mod && sh && !alt && is('a')) { // Select All Parameters: the points of every curve
    S.sel.clear();
    for (const d of allDefs()) { const t = curveOf(p, d.id).filter(q => q[1] != null).map(q => q[0]); if (t.length) S.sel.set(d.id, new Set(t)); }
    openLane(); redraw(); return true;
  }
  if (mod && alt && !sh && is('a')) { // Select Parameters for Notes: the points under the chosen notes
    const ids = new Set(selectedIds().map(String)), ns = (p.notes || []).filter(n => ids.has(String(n.id)));
    S.sel.clear();
    for (const d of allDefs()) { const t = pointsForNotes(curveOf(p, d.id), ns); if (t.length) S.sel.set(d.id, new Set(t)); }
    openLane(); redraw(); return true;
  }
  if (mod && !alt && !sh && is('b')) { try { UI.showPanel && UI.showPanel('props'); } catch (er) {} return true; } // Notes Panel
  if (alt && !mod && !sh && (code === 'Digit3' || code === 'Digit4' || (!code && (k === '3' || k === '4')))) { try { UI.tool && UI.tool(code === 'Digit4' || k === '4' ? 'pitchCurves' : 'pitchPoints'); } catch (er) {} return true; }
  if (alt && !mod && !sh && is('s')) { if (!selCount()) return false; simplifySel(); return true; }
  if (mod && !alt && !sh && is('a')) { // all the points of the panel's parameter — while the panel is where the mouse last worked
    if (S.focus === 'pitch' && UI.tool && UI.tool() === 'pitchPoints') { const t = curveOf(p, PITCH_ID).filter(q => q[1] != null).map(q => q[0]); if (t.length) { setSel(PITCH_ID, t); return true; } } // ((1.1.15) the points mode: all the pitch's points
    const T = laneTab(); if (S.focus !== 'lane' || !laneOpen() || !T) return false;
    setSel(T.a, curveOf(p, T.a).filter(q => q[1] != null).map(q => q[0])); return true;
  }
  if (mod && !alt && !sh && (is('c') || is('x'))) { if (!selCount()) return false; if (copySel() && is('x')) deleteSel(); return true; }
  if (mod && !alt && !sh && is('v')) {
    if (!S.clip || S.focus === 'roll') return false;
    const T = laneTab(), id = S.focus === 'pitch' ? PITCH_ID : laneOpen() && T ? T.a : null;
    if (id == null) return false;
    pasteClip(id); return true;
  }
  if (!mod && !alt && (k === 'Delete' || k === 'Backspace')) { if (!selCount()) return false; deleteSel(); return true; }
  if (k === 'Escape' && (S.pitch || S.pp || S.lane.drag)) { S.pitch = null; S.pp = null; S.lane.drag = null; redraw(); return false; } // ((1.1.1) a drag of ours going on: given up first (the editor's Escape ends its side of it))
  if (k === 'Escape' && S.sel.size) clearSel(); // (not taken: the notes' selection goes with it)
  return false;
}
function onKey(e) { let mine = false; try { const K = skinNow(); mine = !!(K && K.key && UI && UI.active !== false && session() && partNow() && !typing(e) && !dialogUp() && !UI.holding && K.key(e, IN)) || key(e); } catch (er) {} if (mine) { e.preventDefault(); e.stopImmediatePropagation(); } }

/* ---------------- joining the UI */

function attach(ui) {
  if (!ui || UI === ui) return !!ui;
  UI = ui;
  try { ui.registerTool(pointsTool); ui.registerTool(pitchTool); ui.registerPanel(lanePanel); ui.registerPanel(propsPanel); } catch (e) { UI = null; return false; }
  let ses = null;
  const onChange = () => { S.props.rev = (S.props.rev || 0) + 1; if (S.props.open) { S.props.sig = propsSig(); propsFill(); } };
  const hook = () => {
    const s = session(); if (s === ses) return;
    try { ses && ses.off && ses.off('change', onChange); } catch (e) {}
    ses = s; S.pitch = null; S.pp = null; S.lane.drag = null; S.sel.clear(); S.lane.sig = ''; S.props.own = null; S.props.sig = '';
    try { s && s.on && s.on('change', onChange); } catch (e) {}
  };
  const on = (what, fn) => { try { ui.on && ui.on(what, fn); } catch (e) {} };
  on('part', () => { hook(); if (S.props.open) propsFill(); redraw(); });
  on('mode', m => { hook(); if (m === false || m === 'off' || m === 'view' || (m && m.on === false)) { hide('lane'); S.pitch = null; S.pp = null; S.lane.drag = null; S.sel.clear(); } });
  // (notes chosen: the control points let go — Delete is the notes' again)
  on('selection', a => { S.props.own = null; if (a && a.length && S.sel.size && !S.pp && !S.lane.drag) S.sel.clear(); if (S.props.open) { S.props.sig = propsSig(); propsFill(); } });
  on('tool', id => { const T = id === 'pitchPoints' ? pointsTool : id === 'pitchCurves' ? pitchTool : null; if (T) { hint(T.hint.place, T.hint.hints); S.focus = 'pitch'; } if (id !== 'pitchPoints' && S.sel.has(PITCH_ID) && !laneOpen()) S.sel.delete(PITCH_ID); });
  hook();
  S.hook = hook;
  if (typeof document !== 'undefined' && !S.dom) {
    S.dom = true;
    document.addEventListener('dblclick', onDbl, true);
    window.addEventListener('keydown', onKey, true);
    // (the right button erases in Pitch Control Curves mode and over the parameter panel: no menu for that press)
    document.addEventListener('contextmenu', e => { if (S.pitch || S.lane.drag || Date.now() - (S.rightAt || 0) < 600) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('pointerdown', e => { if (!(e.target && e.target.closest && e.target.closest('.vc-over'))) S.focus = 'roll'; hook(); }, true);
  }
  return true;
}

/* ((tlq-params) what a skin works with */
const IN = { S, get UI() { return UI; }, look, measure, pos, boxOf, toClient, fromClient, partNow, session, allDefs, defOf, curveOf, opOf, curveEdit, modeOf, lanePath, laneOp, apply, redraw, hint, over, place, hide, rightOf, ctrlOf, PITCH_ID, Stroke, smooth, thin, snapValue, valueToY, yToValue, evalParam, evalCurve, replaceRange, fmt, fmtOf };
const api = { attach, key, noteLayout, skin: null, _in: IN, Stroke, smooth, thin, ownerAt, pitchPoints, evalCurve, replaceRange, pitchEdit, evalParam, paramEdit, snapValue,
  valueToY, yToValue, fmt, rowMap, centsToY, yToCents, mixed, vibState, attrState, attrStateAny, boolValue, setOps, VIB_FIELDS, VIB_NEW,
  pad: { WORDS: PAD_WORDS, STEP: PAD_STEP, BIG: PAD_BIG, DBL: PAD_DBL, defs: padDefs, state: padState, ops: padOps, from: padFrom, key: padKey, control: padCtl, send: padSend }, // (1.1.5, exppad)
  PITCH_ID, PITCH_DEF, laneDefs, vibFieldsOf, vibRowOff, viewRange, lower, interp, movePoints, tidyBreaks, deletePoints, addPoint, pointsIn, scalePoints, scaleBy, pointsForNotes, simplifyPoints,
  selection: () => { const o = {}; for (const id of [...S.sel.keys()]) { const s = selOf(id); if (s.size) o[id] = [...s].sort((a, b) => a - b); } return o; },
  lane: S.lane,
  tools: { pitchPoints: pointsTool, pitchCurves: pitchTool }, panels: { params: lanePanel, props: propsPanel } };
if (typeof module === 'object' && module && module.exports) module.exports = api;
if (typeof window !== 'undefined') {
  window.MAPVocalCurves = api;
  // (vocaleditui.js is loaded before this file; should it come later, join when the page is ready)
  if (!attach(window.MAPVocalUI)) window.addEventListener('DOMContentLoaded', () => attach(window.MAPVocalUI));
}
})();
