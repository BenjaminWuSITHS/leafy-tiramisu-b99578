/* Multi Audio Player: the Studio layout's parameter lane and its tool cards ((tlq-params), 1.1.15). The Studio layout only
   (the page's `studio` class); Classic keeps vocalcurves.js's own lane. Made to work like the lane of
   the reference editor, in this app's own code, icons and words:
   - ONE lane over the bottom of the piano roll: a dark veil, no grid, the top and bottom values of the parameter being
     edited at the left; every shown parameter as a thin line in its own color, the edited one a little thicker and on
     top. Drag: draw by hand. Shift + drag: a straight line. Right button: back to the singer's own value. Smooth tool
     (B): a brush that evens out what it passes over ([ and ]: its size, or Alt + wheel). Ctrl + drag: a stretch of time,
     then Delete / Ctrl+C / Ctrl+X / Ctrl+V. One undo step a stroke (the session's own history).
   - a grip along its top (drag: taller or lower; double-click: the usual height), and under it the parameter buttons,
     one a parameter the singer has (the part's paramDefs, the pitch deviation first): click = edit it, click again =
     only show it, right-click = show or hide. What the singer has no curve for is listed grayed with the reason.
   - the tool cards (cards()): a strip of cards over the toolbar, over the arrangement or under the roll (drag its
     header), cards dragged into another order, folded with the button in its middle.
   It is a SKIN of vocalcurves.js's panel 'params' (MAPVocalCurves.skin): the curves, the edits and the undo steps are
   that file's and the session's. The top part is plain arithmetic and runs under Node (tests/tlq-params-ui.test.js). */
(function () {
'use strict';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const isNum = v => typeof v === 'number' && isFinite(v);

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
/* A parameter's color: the track's own for the loudness (what every singer has), any other by its id, always the same
   one of thirteen. */
P.COLORS = ['#7F6ACC', '#737CE5', '#73B5E5', '#73E5DB', '#73E5A2', '#7DE573', '#B5E573', '#E5DB73', '#E5A273', '#E5737D', '#E573B5', '#DB73E5', '#A273E5'];
/* (the light theme's: the same hues, dark enough to be read on its near white lane, each about 4.3 to 1; the others were 1.3 to 3) */
P.LIGHT = ['#7C60D3', '#6167D8', '#077AB6', '#04817A', '#07854D', '#1E8516', '#587F04', '#7F7503', '#B25D05', '#CA4356', '#BD478F', '#A950B1', '#8B5BCC'];
P.hash = id => { let h = 17; for (const ch of String(id).toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h) % P.COLORS.length; };
P.colorOf = (d, track, light) => (d && (d.common === 'loudness' || d.id === '@pitch') && track ? track : (light ? P.LIGHT : P.COLORS)[P.hash(d && d.id)]);
/* A button's next state. left: the edited one becomes only shown, any other becomes the edited one. right: hidden <->
   shown; the edited one stays. */
P.next = (state, right) => (right ? (state === 'edit' ? 'edit' : state === 'vis' ? 'off' : 'vis') : state === 'edit' ? 'vis' : 'edit');
/* The states of a part's parameters, made sound: ids → 'edit' | 'vis' | 'off', exactly one 'edit' (kept: what was chosen
   before for this kind of singer; first: the id to edit when none is). */
P.states = (ids, kept, first) => {
  const out = {}; let edit = null;
  for (const id of ids) { const s = kept && kept[id]; out[id] = s === 'edit' || s === 'vis' ? s : 'off'; if (out[id] === 'edit') { if (edit == null) edit = id; else out[id] = 'vis'; } }
  if (edit == null && ids.length) { edit = ids.includes(first) ? first : ids[0]; out[edit] = 'edit'; }
  return out;
};
/* A click on a button: the new states (one 'edit' always: when the edited one is only shown or the last goes, the
   loudness (first) takes over, as the reference editor's Volume does). */
P.press = (states, id, right, first) => {
  const out = Object.assign({}, states), was = out[id] || 'off', to = P.next(was, right);
  if (to === 'edit') for (const k of Object.keys(out)) if (out[k] === 'edit') out[k] = 'vis';
  out[id] = to;
  if (!Object.keys(out).some(k => out[k] === 'edit')) { const ids = Object.keys(out), f = ids.includes(first) && first !== id ? first : ids.find(k => k !== id) || id; out[f] = 'edit'; }
  return out;
};
/* What a button says: the label without the singer's own short name behind it ("Loudness (VOL)" → "Loudness"), a vocal
   mode by its name alone. */
P.short = d => String((d && (d.label || d.id)) || '').replace(/^Vocal mode:\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
/* the second row: a singer's many of one kind (Synthesizer V's vocal modes, DiffSinger's voice colors, what a part has
   drawn although its voice has no such lane) */
P.second = d => !!d && (/^vm:/.test(String(d.id)) || /^cl\d/i.test(String(d.id)) || d.more === true);
/* ((1.1.15) The names over the two rows: what the first has no room for goes on in the second, before its own names, as far
   as there is room. a, b: how wide the names of each are; room: how wide a row can be; less: what the button for the list
   of all names takes, there while they don't all fit → { go: how many of the first row's go over, all: whether all fit } */
P.flow = (a, b, gap, room, less) => {
  const wide = L => L.reduce((s, w) => s + w + gap, L.length ? -gap : 0) + 4; // (4: the edited name is a little bolder)
  const over = w => { let k = 0; if (b.length) while (k < a.length - 1 && wide(a.slice(0, a.length - k)) > w && wide([...a.slice(a.length - k - 1), ...b]) <= w) k++; return k; };
  const k = over(room), all = wide(a.slice(0, a.length - k)) <= room && wide([...a.slice(a.length - k), ...b]) <= room;
  return all ? { go: k, all } : { go: over(room - less), all };
};
/* ((1.1.15) A row shows whole names only; the rest is in the list at its end. widths: the names'; from: the first one shown now;
   must: the one that has to be in sight (-1: none) → [the first shown, the one after the last] */
P.names = (widths, gap, room, from, must) => {
  const n = widths.length, end = a => { let w = -gap, i = a; while (i < n && w + gap + widths[i] <= room) w += gap + widths[i++]; return i; };
  let last = Math.max(0, n - 1); while (last > 0 && end(last - 1) === n) last--;
  let a = clamp(from | 0, 0, last);
  if (must >= 0 && must < a) a = must;
  while (must > a && end(a) <= must) a++;
  return [a, end(a)];
};
/* The smoothing brush on a row of values (one a grid place): each place within `radius` places of `center` goes toward
   the mean of itself and its neighbors (a quarter of the brush each side, two at least), more near the center → a new
   row (null: no value there). */
P.blur = (vals, center, radius, strength) => {
  const out = vals.slice(), n = vals.length, w = Math.max(2, Math.round(radius / 4));
  for (let i = Math.max(0, Math.ceil(center - radius)); i <= Math.min(n - 1, Math.floor(center + radius)); i++) {
    if (!isNum(vals[i])) continue;
    let s = 0, c = 0;
    for (let j = i - w; j <= i + w; j++) if (j >= 0 && j < n && isNum(vals[j])) { s += vals[j]; c++; }
    const u = (i - center) / (radius || 1), f = Math.max(0, 1 - u * u);
    out[i] = vals[i] + (s / c - vals[i]) * clamp(strength, 0, 1) * f;
  }
  return out;
};
/* A stretch of a curve as it is copied: its points inside a … b with the values at both ends → [[tick − a, value]]. */
P.cut = (curve, a, b, valueAt) => {
  const out = [[0, valueAt(a)]];
  for (const q of curve) if (q[0] > a && q[0] < b) out.push([q[0] - a, q[1]]);
  out.push([b - a, valueAt(b)]);
  return out;
};
/* The lane's height kept inside what the roll can give. */
P.laneH = (h, room) => Math.round(clamp(isNum(h) ? h : 200, 64, Math.max(64, isNum(room) ? room : 600)));
/* The lane pulled to h by hand; r: how it was then: from (as tall as it was drawn), kept (the height it wants), own (that one was
   set by hand), most (what there is room for now) → { h: the height it wants from now on, own }. A low window cuts the lane, and
   the kept height stays for a taller one: only a lane pulled lower than it is drawn gets a lower one. */
P.laneBy = (h, r) => (h === r.from || (h > r.from && r.from >= r.most - 1) ? { h: r.kept, own: r.own } // (back where it was taken, or no room at all: as if nothing had been done)
  : { h: h >= r.most || (r.own && r.kept > r.from && h > r.from) ? Math.max(P.laneH(h, r.most), r.kept) : P.laneH(h, r.most), own: true });
/* A curve moved up or down as a whole (the Properties panel's level sliders: a curve with no points is one level). */
P.level = (curve, def) => { const r = (curve || []).filter(q => isNum(q[1])); if (!r.length) return def; let s = 0; for (const q of r) s += q[1]; return s / r.length; };
P.shift = (curve, d, to) => {
  const r = (curve || []).filter(q => isNum(q[1]));
  if (!r.length) return [[0, clamp(to, d.min, d.max)]];
  const by = to - P.level(curve, d.def);
  return curve.map(q => (isNum(q[1]) ? [q[0], clamp(q[1] + by, d.min, d.max)] : q.slice()));
};
/* ((1.1.15) the Volume card. Chosen notes that touch are one stretch → [{ a, b, joints: the ticks where they meet }]. */
P.spans = ns => {
  const out = [];
  for (const n of ns.slice().sort((x, y) => x.on - y.on)) { const s = out[out.length - 1], b = n.on + n.dur; if (s && n.on <= s.b) { if (n.on === s.b) s.joints.push(n.on); s.b = Math.max(s.b, b); } else out.push({ a: n.on, b, joints: [] }); }
  return out;
};
/* A curve's points inside a stretch, each `by` higher, with one a tick inside each end (at the ends themselves stand the
   values of what is around it). What was left of an older edit where two of the notes meet goes. */
P.lift = (curve, s, by, valueAt) => {
  const out = curve.filter(q => q[0] > s.a && q[0] < s.b).map(q => [q[0], q[1] + by]), has = t => out.some(q => q[0] === t);
  for (const t of [s.a + 1, s.b - 1]) if (t > s.a && t < s.b && !has(t)) out.push([t, valueAt(t) + by]);
  return out.filter(q => !(s.joints.includes(q[0]) && has(q[0] - 1) && has(q[0] + 1))).sort((x, y) => x[0] - y[0]);
};
/* How high a curve is from a to b: its mean over the time. */
P.mean = (curve, a, b, valueAt) => {
  if (!(b > a)) return valueAt(a);
  let lo = 0, hi = curve.length; while (lo < hi) { const m = (lo + hi) >> 1; if (curve[m][0] <= a) lo = m + 1; else hi = m; }
  let t = a, v = valueAt(a), sum = 0;
  for (let i = lo; i < curve.length && curve[i][0] < b; i++) { sum += (curve[i][0] - t) * (v + curve[i][1]) / 2; t = curve[i][0]; v = curve[i][1]; }
  return (sum + (b - t) * (v + valueAt(b)) / 2) / (b - a);
};
/* The cards in their kept order: every known card once, new ones at their usual place. */
P.order = (kept, all) => { const out = (Array.isArray(kept) ? kept : []).filter((id, i, a) => all.includes(id) && a.indexOf(id) === i); all.forEach((id, i) => { if (!out.includes(id)) out.splice(Math.min(i, out.length), 0, id); }); return out; };
/* Where the dragged strip goes: the nearest of its places (its top y at each; null: not there), but it stays at `now` until
   another is clearly nearer, so it never trembles between two. */
P.dockAt = (y, tops, now) => { const d = k => (isNum(tops[k]) ? Math.abs(tops[k] - y) : Infinity); let best = now && isNum(tops[now]) ? now : null; for (const k of Object.keys(tops)) if (isNum(tops[k]) && (!best || d(k) + 12 < d(best))) best = k; return best; };
/* A card dragged along its row (ws: the cards' widths in order, gap: the room between them, from: the dragged one's place,
   dx: how far it is) → { to: its place now, off: each other card's way aside, home: its own way into that place }. A card
   makes room once the dragged one's edge is past its middle. */
P.slide = (ws, gap, from, dx) => {
  const L = []; let x = 0; for (const w of ws) { L.push(x); x += w + gap; }
  const a = L[from] + dx, b = a + ws[from], me = ws[from] + gap; let to = from;
  for (let i = from + 1; i < ws.length && b > L[i] + ws[i] / 2; i++) to = i;
  if (to === from) for (let i = from - 1; i >= 0 && a < L[i] + ws[i] / 2; i--) to = i;
  let home = 0; for (let i = Math.min(to, from + 1); i <= Math.max(to, from - 1); i++) if (i !== from) home += (to > from ? 1 : -1) * (ws[i] + gap);
  return { to, off: ws.map((_, i) => (i > from && i <= to ? -me : i < from && i >= to ? me : 0)), home: to === from ? 0 : home };
};
/* The vibrato presets of the Vibrato card: what a note's vibrato is set to (the editor's own fields, vocalcurves.js
   VIB_FIELDS: depth in semitones, rate in Hz, start in seconds after the note's start, the fades in seconds). */
P.VIBRATOS = [
  { id: 'standard', label: 'Standard', depth: 0.25, rate: 5.7, start: 0.25, fadeIn: 0.2, fadeOut: 0.2 },
  { id: 'normal', label: 'Normal', depth: 0.35, rate: 5.6, start: 0.3, fadeIn: 0.25, fadeOut: 0.25 },
  { id: 'strong', label: 'Strong', depth: 0.55, rate: 4.8, start: 0.3, fadeIn: 0.3, fadeOut: 0.3 },
  { id: 'weak', label: 'Weak', depth: 0.2, rate: 6.1, start: 0.3, fadeIn: 0.3, fadeOut: 0.3 },
  { id: 'slow', label: 'Slow, wide', depth: 0.45, rate: 3.8, start: 0.2, fadeIn: 0.35, fadeOut: 0.25 },
  { id: 'fast', label: 'Fast, tight', depth: 0.18, rate: 7.7, start: 0.28, fadeIn: 0.18, fadeOut: 0.18 },
];
P.CARDS = ['notes', 'pitch', 'vibrato', 'volume', 'simplify'];

if (typeof module === 'object' && module && module.exports) module.exports = { pure: P };
if (typeof window === 'undefined' || typeof document === 'undefined') return;

/* ===================================================================== the page ================================== */
const W = window, root = document.documentElement;
const C = W.MAPVocalCurves, UI = W.MAPVocalUI;
if (typeof STUDIO_HERE === 'undefined' || !STUDIO_HERE || !C || !UI || !C._in) { W.MAPTlqParams = { pure: P }; return; }
const IN = C._in;
const studio = () => root.classList.contains('studio');
const light = () => root.classList.contains('st-light');
const calm = () => root.classList.contains('st-calm');
/* the longer explanations (the page's catalog MAP_TEXTS holds only what index.html itself shows: tests/texts.test.js) */
const TEXTS = {
  'tlq.button': 'Click: edit this parameter. Its dot, or Right Click: show or hide it.',
  'tlq.draw': 'Draw: drag to draw the curve. Shift + Drag: a straight line. Right Drag: back to the singer\'s own value.',
  'tlq.smooth': 'Smooth (B): drag over a curve to even it out. [ and ] change the brush size.',
  'tlq.cards': 'Tool cards: tools for the chosen notes. Drag the strip\'s top edge to move it, drag a card to reorder.',
  'tlq.source': 'Which pitch line the piano roll shows: the one you drew, or the one the singer really sang.',
  'tlq.lock': 'Copies the pitch the singer sang into the drawn line under the chosen notes, so it stays when notes around it change.',
};
const say = id => TEXTS[id] || '';
const mk = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const svg = (d, vb) => '<svg viewBox="' + (vb || '0 0 20 20') + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const ICON = {
  eye: '<svg viewBox="0 0 16 12" aria-hidden="true"><path d="M1 6C2.9 2.7 5.2 1.1 8 1.1S13.1 2.7 15 6c-1.9 3.3-4.2 4.9-7 4.9S2.9 9.300 1 6Z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="6" r="2.1" fill="currentColor"/></svg>',
  pen: svg('<path d="M4 16l.8-3.300L13.200 4.300l2.500 2.500-8.400 8.400z"/><path d="M11.600 5.900l2.500 2.500"/>'),
  blur: svg('<circle cx="10" cy="10" r="6.500"/><path d="M5.500 11.500c1.500-3 3-3 4.500 0s3 3 4.500 0" stroke-width="1.300"/>'),
  cards: svg('<rect x="2.500" y="5" width="6" height="10" rx="1.800"/><rect x="11.500" y="5" width="6" height="10" rx="1.800"/>'),
  x: svg('<path d="M6 6l8 8M14 6l-8 8"/>'),
  down: svg('<path d="M6 8.200l4 4 4-4"/>'),
  reset: svg('<path d="M4 10a6 6 0 1 0 2-4.500M4 3.500V6.500h3"/>'),
};

/* ---- what is kept on this computer (the Studio layout's keys: map.desktop.studio…); own: the lane's height was set by hand ---- */
const KEY = 'map.desktop.studio.tlq.params';
const K = { h: 200, own: false, states: {}, tool: 'draw', radius: 25, dock: 'top', open: true, order: P.CARDS.slice(), cards: true, src: 'drawn' };
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') for (const k of Object.keys(K)) if (typeof j[k] === typeof K[k] && (j[k] === null) === (K[k] === null)) K[k] = j[k]; } catch (e) {}
K.order = P.order(K.order, P.CARDS);
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(K)); } catch (e) {} };

/* ---- the full editor: every adapter gives its whole lists (Studio only; set as the page loads, before a singer is read) ---- */
function fullSync() {
  const F = W.MAPVocalFormats || {}, on = studio();
  for (const k of Object.keys(F)) { const f = F[k]; try { if (!f) continue; if (typeof f.full === 'function') f.full(on); else if ('full' in f) f.full = on; } catch (e) {} }
}

/* ===================================================================== the lane ================================= */
const GRIP = 12, ROW = 44, ROW2 = 32;
const L = { el: null, drag: null, hover: null, range: null, clip: null, sig: '', two: false, kind: '', gone: null, names: null, at: null, grip: false, stop: 0 };
const kindKey = p => String((p && p.kind) || 'score');
const firstOf = defs => { const d = defs.find(x => x.common === 'loudness') || defs.find(x => x.id !== IN.PITCH_ID) || defs[0]; return d ? d.id : null; };
function statesNow() {
  const p = IN.partNow(), defs = IN.allDefs(), kk = kindKey(p);
  const st = P.states(defs.map(d => d.id), K.states[kk], firstOf(defs));
  K.states[kk] = st;
  return st;
}
const editDef = () => { const st = statesNow(), id = Object.keys(st).find(k => st[k] === 'edit'); return id != null ? IN.defOf(id) : null; };
const rangeOf = d => (d.view > 0 ? { lo: d.def - d.view, hi: d.def + d.view } : { lo: d.min, hi: d.max });
/* ((1.1.15) the lane's height and its second row of names glide to a new size, 220 ms (a double-click on the grip, the arrow
   keys, a singer with more curves); the pointer on the grip takes it along at once */
const T = {};
function glided(k, goal, still) {
  const M = W.MAPMotion, t = T[k] || (M && M.tween ? (T[k] = M.tween({ value: goal, manual: true })) : null);
  if (!t) return goal;
  if (t.goal !== goal) { if (still || !M.live() || !UI.panelOpen('params')) t.set(goal); else { t.to(goal, 220, 'files'); if (typeof W.markLayout === 'function') W.markLayout(340); } }
  return Math.round(t.at());
}
const tabH = () => ROW + glided('two', L.two ? ROW2 : 0);
/* ((1.1.15) how the lane stands as it is taken by hand (P.laneBy): only looked at, a click on the grip changes nothing */
function byHand() {
  const s = UI.laneSpan ? UI.laneSpan('params') : null, top = innerHeight * 0.7, r = { from: K.h, kept: K.h, own: K.own, most: top };
  if (!s) return r;
  r.most = Math.min(top, s.most - tabH());
  if (T.h && T.h.active) r.from = Math.min(K.h, r.most); // (on its way, a key pressed again: from where it goes)
  else if (skin.height() - s.now > 1) r.from = s.now - tabH();
  return r;
}
/* the lane wants the height h now; set by hand, the Arrangement gives way to it (skin.wish). More than there is room for: it
   glides to where the room ends (L.stop), not towards a height it never gets */
function setH(h, r, own) {
  if (h === K.h && own === K.own) return;
  if (T.h && !T.h.active) T.h.set(r.from);
  K.h = h; K.own = own; L.stop = h > r.most ? P.laneH(h, r.most) : 0; IN.redraw();
}
const pull = (h, r) => { const to = P.laneBy(h, r); setH(to.h, r, to.own); };
function laneTall() {
  const h = P.laneH(K.h, innerHeight * 0.7);
  if (L.stop) { const v = L.stop < h ? glided('h', L.stop, L.grip) : h; if (L.stop < h && T.h && T.h.active) return v; L.stop = 0; if (T.h) T.h.set(h); }
  return glided('h', h, L.grip);
}
function laneGeo(box, k) {
  const G = UI.G, x0 = G && isNum(G.x0) && G.x0 > box.x && G.x0 < box.x + box.w ? G.x0 : box.x + 46 * k;
  const top = box.y + (GRIP + 12) * k, bot = box.y + box.h - (tabH() + 12) * k;
  return { x0, xr: box.x + box.w, top, h: Math.max(4 * k, bot - top), y0: box.y + GRIP * k, y1: box.y + box.h - tabH() * k };
}
const minus = s => s.replace('-', '\u2212'); // (a real minus, as wide as the plus; only in what is shown)
const signed = (d, v) => (v > 0 && d.min < 0 ? '+' : '') + minus(IN.fmt(d, v));
const bare = (d, v) => signed(Object.assign({}, d, { unit: '' }), v); // (without its unit)
/* what a singer has no curve for: the shared names (vocaledit.js COMMON) none of its parameters stands for */
function lacking(p, defs) {
  const out = [], V = W.MAPVocalEdit, kind = p && p.kind;
  if (!V || !V.COMMON || !kind || kind === 'score') return out;
  const f = IN.fmtOf(kind), why = (f && f.capsWhy) || {}, name = (UI.side && UI.side.engine) || 'This singer';
  for (const c of V.COMMON.params) { if (defs.some(d => d.common === c.id)) continue; out.push({ id: c.id, label: c.label, why: why[c.id] || name + ' has no ' + c.label.toLowerCase() + ' curve' }); }
  return out;
}

function laneDom() {
  if (L.el && L.el.isConnected) return L.el;
  const host = UI.panelEl('params'); if (!host) return null;
  const el = L.el = mk('div', 'tq-lane');
  el.innerHTML = '<div class="tq-grip" role="separator" aria-orientation="horizontal" aria-label="Lane height" tabindex="0"><i></i><i></i></div>' +
    '<div class="tq-tabs"><span class="tq-lgrab" title="Drag to move the parameters over or under the notes"><i></i><i></i><i></i></span><div class="tq-tools vs-seg" role="group" aria-label="Lane tool">' +
    '<button type="button" data-tool="draw" aria-label="Draw">' + ICON.pen + '</button><button type="button" data-tool="blur" aria-label="Smooth">' + ICON.blur + '</button></div>' +
    '<div class="tq-rows"><div class="tq-row" role="toolbar" aria-label="Parameters"></div><div class="tq-row tq-row2 st-fold" role="toolbar" aria-label="More parameters" hidden></div></div>' +
    '<button type="button" class="tq-names st-fold-x" aria-label="All parameters" aria-haspopup="menu" aria-expanded="false" title="All parameters" hidden>' + ICON.down + '</button>' +
    '<div class="tq-end"><button type="button" class="tq-pb tq-phon st-fold-x">Phonemes</button><button type="button" class="tq-cardsbtn st-fold-x" aria-label="Tool cards">' + ICON.cards + '</button><button type="button" class="tq-x" aria-label="Close the parameters" title="Close the parameters">' + ICON.x + '</button></div></div>';
  for (const t of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu']) el.addEventListener(t, e => e.stopPropagation());
  // the grip: taller or lower
  const grip = el.querySelector('.tq-grip');
  let gd = null;
  grip.addEventListener('pointerdown', e => { if (e.button) return; gd = { y: e.clientY, r: byHand() }; L.grip = true; grip.classList.add('on'); try { grip.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
  grip.addEventListener('pointermove', e => { if (!gd || (!gd.on && e.clientY === gd.y)) return; gd.on = true; const h = gd.r.from + (host.classList.contains('ve-over') ? e.clientY - gd.y : gd.y - e.clientY); pull(h, gd.r); if (h > gd.r.most + 24 && !gd.told) { gd.told = true; UI.say('There is no room here for a taller lane', 2600); } });
  const gend = e => { if (!gd) return; const on = gd.on; gd = null; L.grip = false; grip.classList.remove('on'); grip.blur(); try { grip.releasePointerCapture(e.pointerId); } catch (er) {} if (on) keep(); };
  grip.addEventListener('pointerup', gend); grip.addEventListener('pointercancel', gend);
  grip.addEventListener('dblclick', () => { const r = byHand(); if (host.classList.contains('ve-over')) pull(200, r); else setH(200, r, true); keep(); }); // (over the notes the Arrangement gives it nothing)
  grip.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); const r = byHand(); pull(r.from + (e.key === 'ArrowUp' ? 12 : -12), r); keep(); } });
  el.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', e => { K.tool = b.dataset.tool; keep(); if (e && e.detail) b.blur(); laneSync(true); IN.redraw(); }));
  el.querySelector('.tq-cardsbtn').addEventListener('click', e => { if (e && e.detail) e.currentTarget.blur(); cardsShow(!K.cards); });
  el.querySelector('.tq-x').addEventListener('click', e => { if (e && e.detail) e.currentTarget.blur(); UI.showPanel('params', false); });
  el.querySelector('.tq-phon').addEventListener('click', e => { if (e && e.detail) e.currentTarget.blur(); UI.showPanel('phon'); laneSync(true); });
  // the wheel moves a row on by one name; the name chosen stays in sight, and what a narrow lane has no room for is in the list of names
  el.querySelector('.tq-rows').addEventListener('wheel', e => e.stopPropagation());
  const names = el.querySelector('.tq-names');
  for (const r of el.querySelectorAll('.tq-row')) {
    let sum = 0;
    r.addEventListener('wheel', e => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (e.ctrlKey || !d || names.hidden) return;
      e.preventDefault();
      sum = sum * d < 0 ? d : sum + d; if (Math.abs(sum) < 40) return;
      rowShow(r, (r._from || 0) + Math.sign(sum), -1); r._hand = r._from > 0; sum = 0;
    }, { passive: false });
  }
  names.addEventListener('click', e => { if (e && e.detail) names.blur(); namesMenu(names); });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!L.fit) L.fit = requestAnimationFrame(() => { L.fit = 0; namesFit(); }); }).observe(el.querySelector('.tq-rows'));
  host.appendChild(el);
  L.sig = ''; L.names = L.at = null;
  return el;
}
/* one parameter pressed: edited, shown or hidden (P.press). The lane's old picture fades over the new one */
function press(id, right) {
  const p = IN.partNow(), defs = IN.allDefs(), kk = kindKey(p);
  if (UI.fade) UI.fade('params');
  K.states[kk] = P.press(statesNow(), id, right, firstOf(defs)); keep(); laneSync(true); IN.redraw();
}
function button(d) {
  const b = mk('button', 'tq-pb'); b.type = 'button'; b.dataset.id = d.id;
  b.append(mk('i'), mk('span', '', P.short(d))); // ((1.1.15) a dot in the parameter's color: full, it is shown
  b.title = (d.label || d.id) + ': ' + signed(d, d.min) + ' to ' + signed(d, d.max) + (d.unverified ? ' (range not measured)' : '') + '\n' + say('tlq.button');
  b.addEventListener('click', e => { if (e.detail) b.blur(); press(d.id, !!(e.target.closest && e.target.closest('i')) && b.dataset.state !== 'edit'); });
  b.addEventListener('contextmenu', e => { e.preventDefault(); if (e.button === 2) b.blur(); press(d.id, true); });
  return b;
}
function mark(b, s, color) {
  b.style.setProperty('--c', color);
  if (b.dataset.state !== s) { b.dataset.state = s; b.setAttribute('aria-pressed', s === 'edit' ? 'true' : s === 'vis' ? 'mixed' : 'false'); }
  return b;
}
function lackButton(m) {
  const b = mk('button', 'tq-pb tq-none'); b.type = 'button'; b.disabled = true; b.append(mk('i'), mk('span', '', m.label));
  const w = mk('span', 'tq-why'); w.dataset.id = 'none:' + m.id; w.title = m.why; w.appendChild(b);
  return w;
}
function laneSync(force) {
  const el = laneDom(); if (!el) return;
  const p = IN.partNow(), defs = p ? IN.allDefs() : [], st = p ? statesNow() : {}, C0 = IN.look();
  const phon = !!UI.panelOpen('phon'), sig = [kindKey(p), C0.part, light(), K.tool, K.cards, phon, defs.map(d => d.id + ':' + st[d.id] + ':' + d.label + ':' + d.min + ':' + d.max).join('|')].join('\u0001');
  if (!force && sig === L.sig) return;
  L.sig = sig;
  el.style.setProperty('--tq-track', C0.part);
  slim();
  el.querySelectorAll('[data-tool]').forEach(b => { const on = b.dataset.tool === K.tool; b.setAttribute('aria-pressed', String(on)); b.title = b.dataset.tool === 'draw' ? say('tlq.draw') : say('tlq.smooth'); });
  const cb = el.querySelector('.tq-cardsbtn'); cb.setAttribute('aria-pressed', String(!!K.cards)); cb.title = say('tlq.cards');
  const pb = el.querySelector('.tq-phon'); pb.setAttribute('aria-pressed', String(phon)); pb.title = phon ? 'Hide the phonemes under the parameters' : 'Show the phonemes under the parameters';
  // ((1.1.15) the names stay as they are and only change their state (they were all made again at each press: no 220 ms);
  // another singer's: the ones both have move over, the others come and go
  const r1 = el.querySelector('.tq-row'), r2 = el.querySelector('.tq-row2'), none = lacking(p, defs);
  const names = JSON.stringify([defs.map(d => [d.id, d.label, d.min, d.max, d.unit, !!P.second(d)]), none.map(m => [m.id, m.why])]);
  if (names !== L.names) {
    const M = L.names != null && W.MAPMotion && W.MAPMotion.list, all = [...defs.map(d => [P.second(d) ? r2 : r1, () => mark(button(d), st[d.id], P.colorOf(d, C0.part, light()))]), ...none.map(m => [r1, () => lackButton(m)])];
    L.names = names; L.two = defs.some(d => P.second(d));
    bothRows(r1, r2, M, () => {
      r1.textContent = r2.textContent = '';
      for (const [to, make] of all) { const b = make(); b._first = to === r1; to.appendChild(b); }
      if (L.two) r2.hidden = false; // (measured now)
      flow();
    });
    r2.hidden = !L.two;
    namesFit();
  }
  let at = null;
  for (const b of el.querySelectorAll('.tq-row .tq-pb[data-id]')) {
    if (b.closest('[inert]')) continue; // (on its way out)
    const d = defs.find(x => x.id === b.dataset.id), s = d && st[d.id]; if (!d) continue;
    mark(b, s, P.colorOf(d, C0.part, light()));
    if (s === 'edit') at = d.id;
  }
  if (at !== L.at) { L.at = at; inSight(); }
}
/* ((1.1.15) the names from the one `from` on, as many as there is room for as a whole (P.names): the row glides there, and what
   does not fit is not seen (a name was cut in its middle, at either end) */
function rowShow(r, from, must) {
  const kids = [...r.children].filter(x => !x._stGhost), room = L.room - (L.el.querySelector('.tq-names').hidden ? 0 : MORE);
  if (r.hidden || !kids.length || !(L.room > 0)) return;
  const [a, b] = P.names(kids.map(x => x.offsetWidth), 2, room, from, must), x = a ? kids[a].offsetLeft - kids[0].offsetLeft : 0;
  r._from = a;
  kids.forEach((k, i) => { const off = i < a || i >= b; if (k._off !== off) { k._off = off; k.classList.toggle('tq-off', off); } });
  if (r._x === x) return;
  const M = W.MAPMotion, t = r._tw || (M && M.tween ? (r._tw = M.tween({ value: 0, onChange: v => { r.scrollLeft = v; } })) : null);
  r._x = x;
  if (t && M.live() && !calm()) { t.set(r.scrollLeft); t.to(x, 220, 'files'); } else { if (t) t.set(x); r.scrollLeft = x; }
}
/* the name of the parameter being edited in sight in its row (anew: the room is another one: from the first name on, if the wheel did
   not move the row) */
function inSight(anew) {
  if (!L.el) return;
  const b = L.el.querySelector('.tq-names'), at = b.offsetParent && L.el.querySelector('.tq-row .tq-pb[data-state=edit]');
  for (const r of L.el.querySelectorAll('.tq-row')) rowShow(r, anew && !r._hand ? 0 : r._from, [...r.children].filter(x => !x._stGhost).findIndex(x => x.dataset.state === 'edit'));
  const t = at && at._off ? 'All parameters (' + at.textContent + ' is chosen)' : 'All parameters'; // (no room for any name: the list's button says it)
  if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); }
}
/* ((1.1.15) a lane beside docked plugins: first Phonemes goes, then the tool cards' button (both have their line in View), so
   that there is room for the names */
function slim() {
  const el = L.el, w = el ? el.offsetWidth : 0; if (!(w > 0)) return;
  const a = w < 430, b = w < 330, p = el.querySelector('.tq-phon'), c = el.querySelector('.tq-cardsbtn');
  if (p.hidden !== a) p.hidden = a;
  if (c.hidden !== b) c.hidden = b;
  el.classList.toggle('tq-slim', b); el.classList.toggle('tq-slim2', w < 170);
}
/* both rows changed as one (go: gliding) */
function bothRows(r1, r2, go, change) {
  const list = W.MAPMotion && W.MAPMotion.list, o = { key: x => x.dataset.id };
  if (go && list) list(r1, () => list(r2, change, o), o); else change();
}
const MORE = 36; // (the button for the list of all names, and its gap)
/* which name stands in which row (P.flow) → whether all fit; null: nothing to measure */
function flow(go) {
  const [r1, r2] = L.el.querySelectorAll('.tq-row'), end = L.el.querySelector('.tq-end');
  const room = L.room = end.offsetLeft - r1.parentElement.offsetLeft - 8; if (!(room > 0)) return null; // (8: the gap; not the row's own width: that glides with the button)
  const now = r => (r.hidden ? [] : [...r.children].filter(x => !x._stGhost)), top = now(r1), low = now(r2), wide = x => x.offsetWidth;
  const first = [...top, ...low.filter(x => x._first)], own = low.filter(x => !x._first), f = P.flow(first.map(wide), own.map(wide), 2, room, MORE);
  const keep = first.length - f.go;
  if (top.length !== keep) {
    const at = document.activeElement;
    bothRows(r1, r2, go, () => {
      for (const x of first.slice(top.length, keep)) r1.appendChild(x);
      if (top.length > keep) r2.prepend(...first.slice(keep, top.length));
    });
    if (at && at !== document.activeElement && first.includes(at)) at.focus({ preventScroll: true });
  }
  return f.all;
}
/* the button for the list of all names: there while they don't all fit */
function namesFit() {
  const b = L.el && L.el.querySelector('.tq-names'); if (!b) return;
  slim();
  const off = flow(true); if (off == null) return;
  if (b.hidden !== off) b.hidden = off;
  inSight(true);
}
function namesMenu(from) {
  const defs = IN.allDefs(), st = statesNow(), r = from.getBoundingClientRect(), one = d => ({ label: d.label || P.short(d), on: true, check: st[d.id] === 'edit', fn: () => { if (st[d.id] !== 'edit') press(d.id, false); } });
  const a = defs.filter(d => !P.second(d)), b = defs.filter(d => P.second(d)), c = lacking(IN.partNow(), defs).map(m => ({ label: m.label, on: false, why: m.why }));
  UI.menu([...a.map(one), ...(b.length ? [null, ...b.map(one)] : []), ...(c.length ? [null, ...c] : [])], { clientX: r.right, clientY: r.bottom + 5 }, null, from);
}

/* ---- the strokes ---- */
function strokeOp(p, d, g) {
  if (g.kind === 'blur') {
    if (g.lo > g.hi) return null;
    const cur = IN.curveOf(p, d.id), from = Math.max(0, g.lo * g.step), to = g.hi * g.step, pitch = d.id === IN.PITCH_ID, pts = [];
    for (let i = g.lo; i <= g.hi; i++) { const v = g.vals.get(i); if (isNum(v)) pts.push([i * g.step, IN.snapValue(d, v)]); else if (pitch && i * g.step > from && i * g.step < to) pts.push([i * g.step, null]); }
    const inner = pitch ? pts : IN.thin(pts, (d.view > 0 ? 2 * d.view : d.max - d.min) * 0.003);
    return IN.curveEdit(d.id, d, cur, from, to, inner.filter(q => q[0] > from && q[0] < to || !pitch));
  }
  return IN.laneOp(p, d, g);
}
function blurStamp(p, d, g, tick, rT) {
  const cur = IN.curveOf(p, d.id), pitch = d.id === IN.PITCH_ID, at = t => (pitch ? IN.evalCurve(cur, t) : IN.evalParam(cur, t, d.def));
  const pad = Math.max(2, Math.round(rT / g.step / 4)), a = Math.max(0, Math.floor((tick - rT) / g.step) - pad), b = Math.ceil((tick + rT) / g.step) + pad, row = [];
  for (let i = a; i <= b; i++) { if (!g.vals.has(i)) { const v = at(i * g.step); g.vals.set(i, isNum(v) ? v : null); } row.push(g.vals.get(i)); }
  const out = P.blur(row, tick / g.step - a, rT / g.step, 0.35);
  for (let i = a; i <= b; i++) g.vals.set(i, out[i - a]);
  g.lo = Math.min(g.lo, Math.max(0, a + pad)); g.hi = Math.max(g.hi, b - pad);
}
const tickAt = x => Math.max(0, Math.round(UI.geo.tickAt(x)));
const snapT = (t, e) => { try { return Math.max(0, UI.snapTick(t, e && e.altKey ? true : e)); } catch (er) { return t; } };

const skin = {
  on: () => studio() && UI.active !== false,
  height: () => laneTall() + tabH(), least: 128,
  wish: () => (K.own ? skin.height() : 0), yield() { if (K.own) { K.own = false; keep(); } },
  show(on) { if (!on) { L.drag = L.hover = null; if (L.el) L.el.hidden = true; } else if (L.el) L.el.hidden = false; },
  down(e, at, box) {
    const p = IN.partNow(), d = editDef(); if (!p || !d || !UI.geo) return;
    const q = IN.pos(e, at), k = IN.S.k, A = laneGeo(box, k), R = rangeOf(d);
    if (q.y < A.y0 || q.y > A.y1) return;
    IN.S.focus = 'lane';
    if (q.x < A.x0) return;
    const right = IN.rightOf(e), t = tickAt(q.x), v = IN.yToValue(d, q.y, A.top, A.h, R);
    const stroke = kind => { L.drag = { kind, id: d.id, t0: t, v0: v, t1: t, v1: v, st: IN.Stroke(Math.max(1, Math.round(p.tpq / 32))) }; L.drag.st.add(t, v); };
    if (right) { IN.S.rightAt = Date.now(); if (e.preventDefault) e.preventDefault(); L.range = null; stroke('erase'); }
    else if (IN.ctrlOf(e)) { const s = snapT(t, e); L.range = null; L.drag = { kind: 'range', id: d.id, a: s, b: s }; }
    else if (K.tool === 'blur') { L.range = null; L.drag = { kind: 'blur', id: d.id, step: Math.max(1, Math.round(p.tpq / 32)), vals: new Map(), lo: Infinity, hi: -Infinity, x: q.x }; blurStamp(p, d, L.drag, t, Math.abs(UI.geo.tickAt(q.x + K.radius * k) - UI.geo.tickAt(q.x))); }
    else { L.range = null; stroke(e.shiftKey ? 'line' : 'draw'); }
    skin.move(e, at, box);
  },
  move(e, at, box) {
    const p = IN.partNow(), d = editDef(); if (!p || !d || !UI.geo) return;
    const q = IN.pos(e, at), k = IN.S.k, A = laneGeo(box, k), R = rangeOf(d), g = L.drag;
    const t = tickAt(q.x), v = IN.yToValue(d, q.y, A.top, A.h, R); // (the value follows the pointer past the lane's edges too: yToValue keeps it in the parameter's span)
    L.hover = q.x >= A.x0 && (g || (q.y >= A.y0 && q.y <= A.y1)) ? { x: q.x, y: clamp(q.y, A.top, A.top + A.h), t, v } : null;
    IN.hint('Parameters', K.tool === 'blur' ? ['Drag: Smooth the curve', '[ and ]: Brush size', 'Ctrl + Drag: Select a stretch'] : ['Drag: Draw', 'Shift + Drag: Straight line', 'Right Drag: Back to the default', 'Ctrl + Drag: Select a stretch']);
    if (g && g.id === d.id) {
      if (g.kind === 'range') g.b = snapT(t, e);
      else if (g.kind === 'blur') {
        const rT = Math.abs(UI.geo.tickAt(q.x + K.radius * k) - UI.geo.tickAt(q.x)), gap = 0.18 * K.radius * k;
        let n = 0; // (a stamp every little way along the drag, six a move at most)
        while (Math.abs(q.x - g.x) >= gap && n < 6) { g.x += Math.sign(q.x - g.x) * gap; blurStamp(p, d, g, tickAt(g.x), rT); n++; }
      } else { g.t1 = t; g.v1 = v; if (g.kind !== 'line') g.st.add(t, v); }
    }
    IN.redraw();
  },
  up() {
    const g = L.drag, p = IN.partNow(); L.drag = null;
    const d = g && IN.defOf(g.id);
    if (!g || !p || !d) return IN.redraw();
    if (g.kind === 'range') { const a = Math.min(g.a, g.b), b = Math.max(g.a, g.b); L.range = b > a ? { a, b } : null; return IN.redraw(); }
    if (g.kind === 'erase') IN.S.rightAt = Date.now();
    const op = strokeOp(p, d, g); if (!op) return IN.redraw();
    const name = String(P.short(d)).toLowerCase();
    IN.apply(IN.opOf(d.id, op), (g.kind === 'erase' ? 'Reset ' : g.kind === 'blur' ? 'Smooth ' : 'Draw ') + name);
  },
  leave() { if (!L.drag) { L.hover = null; IN.hint('', []); IN.redraw(); } },
  cancel() { if (L.drag) { L.drag = null; IN.redraw(); } },
  key(e) {
    if (IN.S.focus !== 'lane' || !UI.panelOpen('params')) return false;
    const p = IN.partNow(), d = editDef(), ctrl = e.ctrlKey || e.metaKey, k = String(e.key || '');
    if (!p || !d) return false;
    if (!ctrl && !e.altKey && (k === 'b' || k === 'B')) { K.tool = K.tool === 'blur' ? 'draw' : 'blur'; keep(); laneSync(true); IN.redraw(); return true; }
    if (!ctrl && (k === '[' || k === ']')) { K.radius = clamp(K.radius + (k === ']' ? 3 : -3), 8, 120); keep(); IN.redraw(); return true; }
    if (k === 'Escape' && L.range) { L.range = null; IN.redraw(); return true; }
    if (!L.range && !(ctrl && (k === 'v' || k === 'V'))) return false;
    const st = statesNow(), shown = IN.allDefs().filter(x => st[x.id] !== 'off');
    const valueAt = (x, t) => { const cur = IN.curveOf(p, x.id); return x.id === IN.PITCH_ID ? IN.evalCurve(cur, t) : IN.evalParam(cur, t, x.def); };
    const copy = () => { const R = L.range, o = { len: R.b - R.a, curves: {} }; for (const x of shown) o.curves[x.id] = P.cut(IN.curveOf(p, x.id), R.a, R.b, t => valueAt(x, t)); L.clip = o; };
    const clear = (label) => { const R = L.range; IN.apply(IN.opOf(d.id, IN.curveEdit(d.id, d, IN.curveOf(p, d.id), R.a, R.b, [])), label); };
    if (!ctrl && (k === 'Delete' || k === 'Backspace')) { clear('Reset ' + P.short(d).toLowerCase()); return true; }
    if (ctrl && (k === 'c' || k === 'C')) { copy(); UI.say('Copied ' + shown.length + (shown.length === 1 ? ' parameter' : ' parameters'), 1400); return true; }
    if (ctrl && (k === 'x' || k === 'X')) { copy(); const R = L.range, ops = shown.map(x => IN.opOf(x.id, IN.curveEdit(x.id, x, IN.curveOf(p, x.id), R.a, R.b, []))); IN.apply(ops, 'Cut parameters'); return true; }
    if (ctrl && (k === 'v' || k === 'V')) {
      if (!L.clip) return false;
      const G = UI.G, t0 = L.range ? L.range.a : G && isNum(G.playX) ? snapT(tickAt(G.playX), null) : 0, ops = [];
      for (const id of Object.keys(L.clip.curves)) { const x = IN.defOf(id); if (!x) continue; const pts = L.clip.curves[id].map(q => [t0 + q[0], isNum(q[1]) ? clamp(q[1], x.min, x.max) : null]).filter(q => x.id === IN.PITCH_ID || isNum(q[1])); ops.push(IN.opOf(id, IN.curveEdit(id, x, IN.curveOf(p, id), t0, t0 + L.clip.len, pts.filter(q => q[0] > t0 || x.id !== IN.PITCH_ID)))); }
      if (ops.length) { IN.apply(ops, 'Paste parameters'); L.range = { a: t0, b: t0 + L.clip.len }; }
      return true;
    }
    return false;
  },
  paint(G, box) {
    const k = IN.measure(G), C0 = IN.look(), p = IN.partNow(), geo = UI.geo, lt = light();
    const el = laneDom(); if (el) { if (el.hidden) el.hidden = false; laneSync(); }
    const A = laneGeo(box, k), ink = C0.muted || (lt ? '#606060' : '#B6B6B6');
    G.save();
    G.beginPath(); G.rect(box.x, box.y, box.w, box.h); G.clip();
    // ((1.1.15) the editor's own ground (a black veil lay over it), the roll's bars and beats, three quiet rows
    const type = getComputedStyle(root).getPropertyValue('--st-type').trim() || 'system-ui, sans-serif', lw = Math.max(1, Math.round(k));
    G.font = '500 ' + 11 * k + 'px ' + type; G.textBaseline = 'middle'; G.textAlign = 'left';
    try { const own = UI.lines && UI.G ? UI.lines(UI.G) : null; if (own) for (const ln of own) if (ln.k < 2 && ln.x >= A.x0) { G.fillStyle = ln.k === 0 ? C0.bar : C0.beat; G.fillRect(ln.x, A.y0, lw, A.y1 - A.y0); } } catch (e) {}
    G.fillStyle = C0.beat; if (A.h >= 16 * k) for (const f of [0, 0.5, 1]) G.fillRect(A.x0, Math.round(A.top + A.h * f), A.xr - A.x0, lw);
    G.fillStyle = C0.bar; G.fillRect(Math.round(A.x0) - lw, A.y0, lw, A.y1 - A.y0);
    const d = p && geo ? editDef() : null;
    if (!d) { G.fillStyle = ink; G.fillText('No part is open.', box.x + 12 * k, A.top + A.h / 2); G.restore(); return; }
    const st = statesNow(), R = rangeOf(d), defs = IN.allDefs();
    G.fillStyle = ink;
    G.textAlign = 'right';
    // (no room for a number with its unit: the number alone. Its sign was cut off: -48 dB read 48 dB, +1200 cents had half a plus)
    const slim = A.x0 - box.x < 60 * k || [R.hi, R.lo].some(v => G.measureText(signed(d, IN.snapValue(d, v))).width > A.x0 - box.x - 13 * k);
    for (const [v, y] of A.h < 16 * k ? [[d.def, A.top + A.h / 2]] : [[R.hi, A.top], [R.lo, A.top + A.h], ...(R.lo < d.def && d.def < R.hi ? [[d.def, IN.valueToY(d, d.def, A.top, A.h, R)]] : [])]) { if (A.h >= 16 * k && v === d.def && d.def !== R.hi && d.def !== R.lo && (y - A.top < 15 * k || A.top + A.h - y < 15 * k)) continue; G.fillText((slim ? bare : signed)(d, IN.snapValue(d, v)), A.x0 - (slim ? 5 : 9) * k, y); }
    G.textAlign = 'left';
    G.beginPath(); G.rect(A.x0, A.y0, A.xr - A.x0, A.y1 - A.y0); G.clip();
    G.lineJoin = G.lineCap = 'round';
    const line = (x, cur, w, alpha) => {
      const Rx = rangeOf(x), pitch = x.id === IN.PITCH_ID, col = P.colorOf(x, C0.part, lt);
      G.strokeStyle = col; G.lineWidth = w * k; G.globalAlpha = alpha;
      if (!cur.length || pitch) { const y = IN.valueToY(x, x.def, A.top, A.h, Rx); G.globalAlpha = alpha * (pitch && cur.length ? 0.3 : 1); G.beginPath(); G.moveTo(A.x0, y); G.lineTo(A.xr, y); G.stroke(); G.globalAlpha = alpha; }
      if (IN.lanePath(G, cur, x, IN.modeOf(p, x.id), A, Rx, k, !pitch)) G.stroke();
      G.globalAlpha = 1;
    };
    for (const x of defs) if (st[x.id] === 'vis') line(x, IN.curveOf(p, x.id), 1.25, 0.6);
    // the edited one (while dragging: as it will be), on top
    let cur = IN.curveOf(p, d.id);
    const g = L.drag && L.drag.id === d.id ? L.drag : null, op = g && g.kind !== 'range' ? strokeOp(p, d, g) : null;
    if (op) cur = IN.replaceRange(cur, op.from, op.to, op.pts);
    // (the edited curve: its way from the default filled with its color, thinly)
    if (d.id !== IN.PITCH_ID && cur.length && IN.lanePath(G, cur, d, IN.modeOf(p, d.id), A, R, k, true)) {
      const y0 = IN.valueToY(d, d.def, A.top, A.h, R);
      G.lineTo(A.xr + 2 * k, y0); G.lineTo(A.x0 - 2 * k, y0); G.closePath(); G.fillStyle = P.colorOf(d, C0.part, lt); G.globalAlpha = 0.16; G.fill(); G.globalAlpha = 1;
    }
    line(d, cur, 2, 1);
    if (g && g.kind === 'erase' && g.st.size) { const x0 = geo.xOf(g.st.from()), x1 = geo.xOf(g.st.to()); G.globalAlpha = 0.14; G.fillStyle = lt ? '#000' : '#fff'; G.fillRect(x0, A.y0, Math.max(2 * k, x1 - x0), A.y1 - A.y0); G.globalAlpha = 1; }
    const Rg = g && g.kind === 'range' ? { a: Math.min(g.a, g.b), b: Math.max(g.a, g.b) } : L.range;
    if (Rg && Rg.b > Rg.a) { const x0 = geo.xOf(Rg.a), x1 = geo.xOf(Rg.b); G.globalAlpha = 0.16; G.fillStyle = C0.part; G.fillRect(x0, A.y0, x1 - x0, A.y1 - A.y0); G.globalAlpha = 0.9; G.fillRect(x0, A.y0, k, A.y1 - A.y0); G.fillRect(x1 - k, A.y0, k, A.y1 - A.y0); G.globalAlpha = 1; }
    const PX = UI.G && isNum(UI.G.playX) ? UI.G.playX : null;
    if (PX != null) { G.fillStyle = lt ? '#202020' : '#ffffff'; G.globalAlpha = 0.9; G.fillRect(Math.round(PX), A.y0, Math.max(1, Math.round(k)), A.y1 - A.y0); G.globalAlpha = 1; }
    const h = L.hover;
    if (h) {
      if (K.tool === 'blur' && !(g && g.kind !== 'blur')) { G.strokeStyle = ink; G.globalAlpha = 0.85; G.lineWidth = 1.2 * k; G.beginPath(); G.arc(h.x, h.y, K.radius * k, 0, Math.PI * 2); G.stroke(); G.globalAlpha = 1; }
      const pitch = d.id === IN.PITCH_ID, pv = pitch ? IN.evalCurve(cur, h.t) : IN.evalParam(cur, h.t, d.def), cv = isNum(pv) ? pv : d.def;
      const text = P.short(d) + '  ' + signed(d, IN.snapValue(d, cv));
      // (what is under the pointer: a small card by it, as the phonemes' lane has)
      G.font = '540 ' + 11 * k + 'px ' + type; const tw = G.measureText(text).width + 16 * k, tx = h.x + 14 * k + tw > A.xr - 6 * k ? h.x - 14 * k - tw : h.x + 14 * k, ty = clamp(h.y - 26 * k, A.y0 + 2 * k, A.y1 - 24 * k);
      G.fillStyle = C0.surface || (lt ? '#ffffff' : '#2b2b29'); G.globalAlpha = 0.95; G.beginPath(); if (G.roundRect) G.roundRect(tx, ty, tw, 21 * k, 6 * k); else G.rect(tx, ty, tw, 21 * k); G.fill(); G.globalAlpha = 1;
      G.textAlign = 'left'; G.fillStyle = C0.ink; G.fillText(text, tx + 8 * k, ty + 11 * k);
    }
    G.restore();
  },
};
C.skin = skin;
// Alt + wheel over the lane: the brush's size
W.addEventListener('wheel', e => { if (!e.altKey || !skin.on() || !L.hover || K.tool !== 'blur' || !UI.panelOpen('params')) return; e.preventDefault(); e.stopImmediatePropagation(); K.radius = clamp(K.radius + (e.deltaY < 0 ? 3 : -3), 8, 120); keep(); IN.redraw(); }, { capture: true, passive: false });

/* ===================================================================== the tool cards =========================== */
/* A strip of cards with the tools that work on what is chosen: over the toolbar ('top'), over the arrangement ('arr')
   or under the roll ('bottom'). Its header is dragged to another of the three places, a card's strip at its left to
   another place among the cards — both live, what is around them makes room; the button in the header's middle folds the cards away. */
const HEAD = 24, BODY = 116, GAP = 8; // (GAP: between two cards, as studio-tlq-params.css has it)
const D = { el: null, body: null, built: false, tw: null, goal: null, open: false, can: true, force: false, head: null };
const run = (cmd, ctx) => { try { if (UI.can(cmd)) return UI.run(cmd, ctx); } catch (e) {} return null; };
const notesNow = () => { const p = IN.partNow(), ids = new Set(UI.selection || []); return p ? (p.notes || []).filter(n => ids.has(n.id)) : []; };
const capsNow = () => { try { return UI.side.caps() || {}; } catch (e) { return {}; } };
const whyOf = cap => { try { return UI.side.why(cap) || ''; } catch (e) { return ''; } };
function cardDefs() {
  const btn = (label, title, fn, cls) => { const b = mk('button', 'tq-b' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.title = title; b.addEventListener('click', e => { if (e && e.detail) b.blur(); fn(); cardsFill(); }); return b; };
  const field = (label, ctl) => { const f = mk('label', 'tq-f'); f.appendChild(mk('span', '', label)); f.appendChild(ctl); return f; };
  const pair = (a, b) => { const w = mk('div', 'tq-pair'); w.append(a, b); return w; };
  /* a slider and its number. on(value, let go) → what the number says; reset: a double-click; w.put(value, words): where it
     stands while nobody holds it, it glides there */
  const slider = (min, max, step, on, reset) => {
    const w = mk('div', 'tq-sl'), r = mk('input'), o = mk('output'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = 0; r.autocomplete = 'off';
    if (min < 0) r.dataset.mid = ''; // (the app's slider: lit from 0 in its middle)
    const show = () => { if (typeof paintRange === 'function') paintRange(r); };
    const t = W.MAPMotion && W.MAPMotion.tween ? W.MAPMotion.tween({ value: 0, onChange: x => { r.value = x; show(); }, onEnd: () => { r.step = step; show(); } }) : null;
    let held = false, mouse = false, at = null;
    w.put = (v, words) => {
      if (held) return;
      if (o.textContent !== words) { o.textContent = words; r.setAttribute('aria-valuetext', words); }
      v = clamp(Math.round(v / step) * step, min, max); if (at === v) return;
      const first = at == null; at = v;
      if (t && !first && W.MAPMotion.live()) { const x = +r.value; r.step = 'any'; t.set(x); r.value = x; t.to(v, 220, 'files'); } else { if (t) t.set(v); r.step = step; r.value = v; show(); }
    };
    const tell = done => { at = +r.value; const words = on(at, done); if (words) { o.textContent = words; r.setAttribute('aria-valuetext', words); } };
    const end = () => { if (!held) return; held = false; tell(true); if (mouse) r.blur(); };
    r.addEventListener('pointerdown', () => { mouse = true; if (t && t.active) { t.stop(); r.step = step; } });
    r.addEventListener('keydown', () => { mouse = false; });
    r.addEventListener('input', () => { held = true; show(); tell(false); }); r.addEventListener('change', end);
    for (const ev of ['pointerup', 'pointercancel']) r.addEventListener(ev, () => setTimeout(end, 0)); // (let go where it began: no "change")
    r.addEventListener('dblclick', () => reset());
    w.append(r, o); show(); w.range = r;
    return w;
  };
  const select = (opts, on) => { const s = mk('select'); s.autocomplete = 'off'; for (const [v, t] of opts) { const o = mk('option', '', t); o.value = v; s.appendChild(o); } s.addEventListener('change', () => { on(s.value); s.blur(); }); return s; };
  const loud = () => IN.allDefs().find(d => d.common === 'loudness') || null;
  return {
    notes: { title: 'Note splitting', build(body, C) {
      C.split = btn('Split', 'Split the chosen notes in half', () => run('split'));
      C.merge = btn('Merge', 'Merge the chosen notes into one', () => run('merge'));
      C.up = btn('+12', 'Up an octave', () => run('octaveUp')); C.down = btn('\u221212', 'Down an octave', () => run('octaveDown'));
      body.append(pair(C.split, C.merge), pair(C.up, C.down));
    }, fill(C) { for (const [b, c] of [[C.split, 'split'], [C.merge, 'merge'], [C.up, 'octaveUp'], [C.down, 'octaveDown']]) b.disabled = !UI.can(c) || !notesNow().length; } },
    pitch: { title: 'Pitch', build(body, C) {
      C.src = select([['drawn', 'Drawn line'], ['singer', 'Singer\'s own']], v => { setSource(v); });
      C.lock = btn('Keep the sung line', say('tlq.lock'), () => lockPitch());
      C.reset = btn('Reset pitch', 'Take the drawn pitch off the chosen notes', () => run('resetPitch'));
      body.append(field('Pitch shown', C.src), pair(C.lock, C.reset));
    }, fill(C) {
      const caps = capsNow(), has = !!(UI.renderedPitch && UI.renderedPitch.length);
      C.src.value = UI.targetId ? K.src : 'drawn'; C.src.disabled = !UI.targetId; C.src.title = UI.targetId ? say('tlq.source') : 'A score has no singer: only the drawn line';
      C.lock.disabled = !has || !caps.pitchPoints; C.lock.title = !caps.pitchPoints ? whyOf('pitchPoints') : has ? say('tlq.lock') : 'Nothing was sung yet: play the part once';
      C.reset.disabled = !caps.pitchPoints || !notesNow().length || !UI.can('resetPitch');
    } },
    vibrato: { title: 'Vibrato', build(body, C) {
      C.pre = select(P.VIBRATOS.map(v => [v.id, v.label]), () => {}); W.MAPStudioNotes.presetList(C.pre); // ((1.1.15) the Pitch page's list shows the same choice
      C.apply = btn('Apply', '', () => vibrato(P.VIBRATOS.find(v => v.id === C.pre.value)));
      C.remove = btn('Remove', 'Back to the singer\'s own vibrato', () => vibrato(null));
      body.append(field('Preset', C.pre), pair(C.apply, C.remove));
    }, fill(C) { const ok = !!capsNow().vibrato, ns = notesNow(); C.pre.disabled = !ok; C.apply.disabled = !ok || !ns.length; C.remove.disabled = !ok || !ns.some(n => n.vib); C.apply.title = ok ? 'Give the chosen notes this vibrato. Applies to sung notes of 220 ms or longer' : whyOf('vibrato'); } },
    volume: { title: 'Volume', build(body, C) {
      // ((1.1.15) it stands where the chosen notes' own loudness is, and a drag goes on from there (it went back to 0 dB each time)
      C.gain = slider(-12, 12, 0.5, (v, done) => {
        const F = C.from || (C.from = levelNow()), d = loud(); if (!F || !d) { C.from = null; return ''; }
        const by = v - clamp(F.at, -12, 12); gainLive(by, done);
        if (done) { C.from = null; cardsFill(); return ''; }
        return F.mixed ? signed(Object.assign({}, d, { min: -1 }), by * F.unit) : levelNow().words;
      }, () => { C.from = null; gain(null); });
      C.flat = btn('Default', 'Take the drawn loudness off the chosen notes', () => gain(null));
      C.gain.range.setAttribute('aria-label', 'Volume of the chosen notes');
      body.append(field('Chosen notes', C.gain), C.flat);
    }, fill(C) { const d = loud(), any = notesNow().length > 0; C.gain.range.disabled = C.flat.disabled = !d || !any; C.gain.classList.toggle('off', !d || !any); C.gain.title = d ? (d.label || d.id) : 'This singer has no loudness curve'; const v = d && any ? levelNow() : null; C.gain.put(v ? v.at : 0, v ? v.words : d ? signed(d, d.unit === 'dB' ? 0 : d.def) : '0 dB'); } },
    simplify: { title: 'Simplify', build(body, C) {
      C.p = btn('Pitch', 'Fewer points in the drawn pitch, the same line', () => simplify(true));
      C.a = btn('Parameter', 'Fewer points in the edited parameter, the same line', () => simplify(false));
      body.append(pair(C.p, C.a));
    }, fill(C) { C.p.disabled = !capsNow().pitchPoints; } },
  };
}
/* the chosen notes' stretch (all of the part when none is chosen) */
function spanNow() { const p = IN.partNow(), ns = notesNow(); if (!p) return null; const use = ns.length ? ns : p.notes || []; if (!use.length) return null; return { a: Math.min(...use.map(n => n.on)), b: Math.max(...use.map(n => n.on + n.dur)) }; }
function vibrato(v) {
  const ns = notesNow(); if (!ns.length || !capsNow().vibrato) return;
  // ((1.1.15) the Pitch page's own way: rests and short notes are left alone, the start and the fades fit the note, and only
  // what the singer keeps is written
  const p = IN.partNow(), f = IN.fmtOf(p.kind), ops = v ? W.MAPStudioNotes.vibrato(ns, v, t => W.MAPVocalEdit.secOf(p, t), f && Array.isArray(f.vibFields) ? f.vibFields : null) : ns.map(n => ({ t: 'set', id: n.id, f: { vib: null } }));
  if (!ops.length) return UI.say('Select sung notes at least 220 ms long', 1900);
  IN.apply(ops, v ? 'Vibrato: ' + v.label : 'Remove vibrato');
}
/* the slider of the Volume card as it is dragged: the curve goes along, and the whole drag is one step to undo */
let gainS = null;
function gainLive(v, done) {
  const s = UI.session; if (!s || !s.begin) { if (done && v) gain(v); return; }
  if (gainS && gainS !== s) { try { gainS.end(); } catch (e) {} gainS = null; }
  if (!gainS) { if (!v) return; gainS = s; s.begin('Change loudness'); }
  s.rewind();
  if (v) gain(v);
  if (done) { gainS = null; s.end(); }
  IN.redraw();
}
const perDb = d => (d.unit === 'dB' ? 1 : (d.max - d.min) / 24); // (a dB on the card: a 24th of the singer's own span, where it has no dB)
/* the chosen notes' loudness: at: its place on the card, words: as the lane writes it, mixed: not all the same, unit: one step
   of the card in the singer's own numbers */
function levelNow() {
  const p = IN.partNow(), d = IN.allDefs().find(x => x.common === 'loudness'), ns = notesNow(); if (!p || !d || !ns.length) return null;
  const cur = IN.curveOf(p, d.id), at = t => IN.evalParam(cur, t, d.def), unit = perDb(d);
  let lo = d.def, hi = d.def, v = d.def;
  if (cur.length) { let s = 0; lo = Infinity; hi = -Infinity; for (const n of ns) { const x = P.mean(cur, n.on + 1, n.on + n.dur - 1, at); s += x; if (x < lo) lo = x; if (x > hi) hi = x; } v = s / ns.length; }
  const mixed = hi - lo > unit * 0.05;
  return { at: (v - (d.unit === 'dB' ? 0 : d.def)) / unit, words: mixed ? 'Mixed' : signed(d, IN.snapValue(d, v)), mixed, unit };
}
function gain(by) {
  const p = IN.partNow(), d = IN.allDefs().find(x => x.common === 'loudness'), ns = notesNow(); if (!p || !d || !ns.length) return;
  const ops = [];
  let now = IN.curveOf(p, d.id);
  for (const s of P.spans(ns)) {
    const cur = now, inner = by == null ? [] : P.lift(cur, s, by * perDb(d), t => IN.evalParam(cur, t, d.def)).map(q => [q[0], IN.snapValue(d, q[1])]);
    const op = IN.curveEdit(d.id, d, cur, s.a, s.b, inner);
    // (a note beside it that was changed before: from its value to this one's, no spike to the old value on the tick between)
    if (op.pts.length > 3) { if (cur.some(q => q[0] === s.a - 1)) op.pts.shift(); if (cur.some(q => q[0] === s.b + 1)) op.pts.pop(); }
    now = IN.replaceRange(cur, op.from, op.to, op.pts); ops.push(IN.opOf(d.id, op));
  }
  IN.apply(ops, by == null ? 'Reset loudness' : 'Change loudness');
}
function simplify(pitch) {
  const p = IN.partNow(), d = pitch ? IN.defOf(IN.PITCH_ID) : editDef(), S = spanNow(); if (!p || !d || !S) return;
  const cur = IN.curveOf(p, d.id), ticks = cur.filter(q => q[0] >= S.a && q[0] <= S.b && q[1] != null).map(q => q[0]);
  if (ticks.length < 3) return UI.say('Nothing to simplify here', 1400);
  const o = C.simplifyPoints(cur, ticks, (d.view > 0 ? 2 * d.view : d.max - d.min) * 0.01);
  if (o && o.pts) IN.apply(IN.opOf(d.id, o), 'Simplify ' + P.short(d).toLowerCase()); else UI.say('Nothing to simplify here', 1400);
}
/* The singer's own pitch (the line measured from its sound) drawn as the roll's line, or the drawn one: the editor's
   own switch (Show rendered pitch), under the name the reference editor's users know. */
function setSource(v) {
  K.src = v === 'singer' ? 'singer' : 'drawn'; keep();
  try { if (UI.side && UI.side.setView) UI.side.setView('rendered', K.src === 'singer'); } catch (e) {}
  IN.redraw();
}
/* "Keep the sung line": the measured line becomes the part's drawn pitch under the chosen notes (all the notes when
   none is chosen): what the singer sang stays when the notes around change. */
function lockPitch() {
  const p = IN.partNow(), S = spanNow(), segs = UI.renderedPitch; if (!p || !S || !segs || !segs.length || !UI.geo) return;
  const series = [], step = Math.max(1, Math.round(p.tpq / 24));
  const T = W.MAPVocalEdit, toTick = sec => { try { return T && T.tickOf ? T.tickOf(p, sec) : null; } catch (e) { return null; } };
  for (const s of segs) { // (vocaleditui.js's measured pieces: a = the second of the first frame, hop = seconds a frame, f0 = keys with their cents)
    if (!s || s.stale || !isNum(s.a) || !isNum(s.hop) || !s.f0) continue;
    for (let i = 0; i < s.f0.length; i++) { const key = s.f0[i], tk = toTick(s.a + i * s.hop); if (!isNum(key) || !isNum(tk) || tk < S.a || tk > S.b) continue; series.push([Math.round(tk / step) * step, key]); }
  }
  if (series.length < 2) return UI.say('Nothing was sung there yet', 1600);
  series.sort((a, b) => a[0] - b[0]);
  const inner = C.pitchPoints(p.notes, series.filter((q, i, a) => !i || q[0] !== a[i - 1][0]));
  IN.apply({ t: 'pitch', from: Math.max(0, S.a - 1), to: S.b + 1, pts: C.pitchEdit(p.pitch, Math.max(0, S.a - 1), S.b + 1, inner) }, 'Keep the sung pitch');
}

function cardsDom() {
  if (D.el) return D.el;
  const el = D.el = mk('div', 'tq-dock'); el.id = 'tqDock';
  el.innerHTML = '<div class="tq-dhead"><button type="button" class="tq-fold" aria-label="Tool cards">' + ICON.cards + '</button></div><div class="tq-dclip"><div class="tq-dbody"><div class="tq-cards"></div><div class="tq-thin" aria-hidden="true"><i></i></div></div></div>';
  const head = el.querySelector('.tq-dhead'), fold = el.querySelector('.tq-fold'), body = el.querySelector('.tq-dbody'), row = el.querySelector('.tq-cards'), thin = el.querySelector('.tq-thin');
  D.body = body; D.row = row; D.thin = thin; D.ctl = {};
  for (const t of ['mousedown', 'dblclick', 'contextmenu', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('keydown', e => { const t = e.target, tag = t && t.tagName; if (tag === 'SELECT' || (tag === 'INPUT' && t.type !== 'range')) e.stopPropagation(); }); // ((1.1.15) a slider keeps only its own keys (vocaleditui.js key): Ctrl+Z did nothing there
  fold.addEventListener('click', e => { K.open = D.force = !D.open; keep(); if (e && e.detail) fold.blur(); dockH(D.all); IN.redraw(); }); // (the glide starts with the press, not with the next frame)
  // the header dragged: the strip follows the pointer, and what is around it makes room for it at the nearest of its places
  let hd = null;
  const esc = e => { if (e.key === 'Escape' && hd && hd.on) { e.preventDefault(); e.stopImmediatePropagation(); hend(null); } };
  const go = to => { if (to && to !== K.dock) { K.dock = to; toPlace(); } };
  head.addEventListener('pointerdown', e => { if (e.button || e.target.closest('.tq-fold') || !D.head) return; hd = { id: e.pointerId, y: e.clientY, on: false, was: K.dock }; try { head.setPointerCapture(e.pointerId); } catch (er) {} });
  head.addEventListener('pointermove', e => {
    if (!hd || e.pointerId !== hd.id || !D.head) return;
    if (!hd.on) { if (Math.abs(e.clientY - hd.y) < 5) return; hd.y0 = D.head.y(); if (hd.y0 == null) return; hd.on = true; el.classList.add('tq-moving'); addEventListener('keydown', esc, true); }
    const y = hd.y0 + e.clientY - hd.y, tops = {};
    D.head.hold(y);
    for (const k of Object.keys(PLACES)) tops[k] = D.head.at(PLACES[k]);
    go(P.dockAt(y, tops, K.dock));
  });
  const hend = e => {
    if (!hd) return; const g = hd; hd = null;
    try { head.releasePointerCapture(g.id); } catch (er) {}
    el.classList.remove('tq-moving'); removeEventListener('keydown', esc, true);
    if (!g.on) return;
    if (!e || e.type !== 'pointerup') go(g.was);
    if (D.head) D.head.hold(null);
    keep();
  };
  head.addEventListener('pointerup', hend); head.addEventListener('pointercancel', hend);
  D.rail = UI.rail ? UI.rail(row) : null; // (the wheel glides it sideways; an end where more follows fades)
  row.addEventListener('scroll', thinSync);
  // (the thin bar's measures are taken when the row or a card changes its size, right after the layout: asked for at every
  // fill, they made the page lay itself out once more each time)
  if (typeof ResizeObserver === 'function') D.ro = new ResizeObserver(thinSync);
  // the thin bar: a press anywhere puts the thumb's middle there, and the drag goes on
  let td = false;
  const tgo = e => { const r = thin.getBoundingClientRect(), f = clamp((e.clientX - r.left) / (r.width || 1), 0, 1); row.scrollLeft = f * row.scrollWidth - row.clientWidth / 2; };
  thin.addEventListener('pointerdown', e => { td = true; try { thin.setPointerCapture(e.pointerId); } catch (er) {} tgo(e); });
  thin.addEventListener('pointermove', e => { if (td) tgo(e); });
  thin.addEventListener('pointerup', () => { td = false; }); thin.addEventListener('pointercancel', () => { td = false; });
  return el;
}
function thinSync() {
  const row = D.row, thin = D.thin; if (!row || !thin) return;
  const over = row.scrollWidth > row.clientWidth + 1; thin.classList.toggle('on', over);
  if (D.rail) D.rail.ends();
  if (!over) return;
  const w = thin.clientWidth, tw = Math.max(36, w * row.clientWidth / row.scrollWidth), x = (w - tw) * row.scrollLeft / Math.max(1, row.scrollWidth - row.clientWidth);
  const i = thin.firstChild; i.style.width = Math.round(tw) + 'px'; i.style.transform = 'translateX(' + Math.round(x) + 'px)';
}
function cardsBuild() {
  const el = cardsDom(), defs = cardDefs(), row = D.row;
  row.textContent = ''; D.ctl = {};
  for (const id of K.order) {
    const def = defs[id]; if (!def) continue;
    const card = mk('section', 'tq-card'); card.dataset.card = id;
    const grip = mk('div', 'tq-cgrip'); grip.title = 'Drag to move this card'; grip.innerHTML = '<i></i><i></i><i></i>';
    const main = mk('div', 'tq-cmain'), body = mk('div', 'tq-cbody');
    main.append(mk('h3', '', def.title), body);
    card.append(grip, main);
    D.ctl[id] = { def };
    def.build(body, D.ctl[id]);
    cardDrag(card, grip);
    row.appendChild(card);
  }
  D.built = true;
  if (D.ro) { D.ro.disconnect(); for (const n of [row, ...row.children]) D.ro.observe(n); }
  cardsFill();
  return el;
}
function cardsFill() { if (!D.built) return; for (const id of Object.keys(D.ctl)) { try { D.ctl[id].def.fill(D.ctl[id]); } catch (e) {} } if (!D.ro) thinSync(); }
/* a card dragged by its strip: it floats under the pointer and the others make room as it passes them (220 ms), as the
   Arrangement's rows do; let go, it glides into its place. Near the row's end the row goes along. Escape: back. */
function cardDrag(card, grip) {
  let g = null;
  const row = D.row, x = v => (v ? 'translateX(' + Math.round(v) + 'px)' : '');
  const lay = () => {
    const w = g.ws.reduce((a, b) => a + b + GAP, -GAP), left = g.ws.slice(0, g.from).reduce((a, b) => a + b + GAP, 0);
    const dx = clamp(g.cx - g.x + row.scrollLeft - g.s0, -left - 12, w - left - g.ws[g.from] + 12), q = P.slide(g.ws, GAP, g.from, dx);
    card.style.transform = x(dx); g.home = q.home;
    if (q.to !== g.to) { g.to = q.to; g.all.forEach((c, i) => { if (c !== card) c.style.transform = x(q.off[i]); }); }
  };
  const edge = () => { // (held near the row's end: the row scrolls)
    g.raf = 0; const v = g.cx < g.rr.left + 36 ? -9 : g.cx > g.rr.right - 36 ? 9 : 0, was = row.scrollLeft;
    if (!v) return;
    row.scrollLeft = was + v; if (row.scrollLeft === was) return;
    lay(); g.raf = requestAnimationFrame(edge);
  };
  grip.addEventListener('pointerdown', e => { if (e.button || row.classList.contains('tq-sliding')) return; g = { id: e.pointerId, x: e.clientX, cx: e.clientX, on: false }; try { grip.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
  grip.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    g.cx = e.clientX;
    if (!g.on) {
      if (Math.abs(e.clientX - g.x) < 5) return;
      const all = [...row.children];
      Object.assign(g, { on: true, all, from: all.indexOf(card), ws: all.map(c => c.offsetWidth), s0: row.scrollLeft, rr: row.getBoundingClientRect(), raf: 0 }); g.to = g.from;
      row.classList.add('tq-sliding'); card.classList.add('tq-lift');
      addEventListener('keydown', esc, true);
    }
    lay(); if (!g.raf) g.raf = requestAnimationFrame(edge);
  });
  const end = e => {
    if (!g) return; const d = g; g = null;
    try { grip.releasePointerCapture(d.id); } catch (er) {}
    if (!d.on) return;
    cancelAnimationFrame(d.raf); removeEventListener('keydown', esc, true);
    const back = !e || e.type !== 'pointerup';
    if (back) for (const c of d.all) if (c !== card) c.style.transform = '';
    card.classList.add('tq-drop'); card.style.transform = x(back ? 0 : d.home) || 'translateX(0px)';
    // (in its place: the cards' order is the new one from here on, in the same frame as their ways end)
    setTimeout(() => {
      row.classList.remove('tq-sliding'); card.classList.remove('tq-lift', 'tq-drop');
      for (const c of d.all) c.style.transform = '';
      if (back || d.to === d.from) return;
      const os = d.all.filter(c => c !== card), at = row.scrollLeft;
      row.insertBefore(card, os[d.to] || null); row.scrollLeft = at;
      K.order = [...row.children].map(c => c.dataset.card); keep();
    }, calm() ? 0 : 230);
  };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(null); } };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  grip.addEventListener('dblclick', () => { K.order = P.order([], P.CARDS); keep(); cardsBuild(); });
}
/* ((1.1.15) The strip's height is one value that glides (220 ms, the app's curve), whatever changes it: the cards folded, the
   whole strip shown or put away (it went in one frame), a low window. all: the editor's whole room, CSS px. Too low for
   all that is open, the cards fold first (UI.spare); a press on their button still opens them, and the Arrangement gives
   way instead (D.force), as long as there is room at all (D.can: else the button is dimmed and says why). */
const FULL = HEAD + BODY;
function dockGoal(all) {
  if (!K.cards || !studio()) return 0;
  const next = UI.lanesNext ? UI.lanesNext(all) : { back: 0 }; // (a lane that is about to come back or to go: counted as if it had)
  const soft = UI.spare ? UI.spare(all) - next.back : Infinity, hard = UI.spare ? UI.spare(all, true) - next.back : Infinity;
  if (soft >= FULL) D.force = false;
  D.can = hard >= FULL;
  const open = K.open && (soft >= FULL || (D.force && D.can));
  if (D.el && (D.open !== open || D.said !== D.can)) {
    D.open = open; D.said = D.can;
    const b = D.el.querySelector('.tq-fold'), no = !open && !D.can;
    // ((1.1.15) folded away they are out of the keys' way too: Tab went through all of them unseen, and Enter pressed one
    if (!open && D.body.contains(document.activeElement)) { if (no) document.activeElement.blur(); else b.focus(); }
    D.body.inert = !open;
    D.el.classList.toggle('tq-shut', !open); b.disabled = no; b.setAttribute('aria-expanded', String(open)); b.title = no ? 'The window is too low for the tool cards' : open ? 'Fold the tool cards' : 'Open the tool cards';
  }
  return open ? FULL : hard >= HEAD || next.goes ? HEAD : 0;
}
function dockH(all) {
  const M = W.MAPMotion, t = D.tw || (M && M.tween ? (D.tw = M.tween({ value: 0, manual: true })) : null);
  if (isNum(all)) {
    const g = dockGoal(D.all = all);
    if (g !== D.goal) {
      const first = D.goal == null; D.goal = g;
      if (t) { if (first || !M.live()) t.set(g); else { t.to(g, 220, 'files'); if (typeof W.markLayout === 'function') W.markLayout(340); } }
    }
  }
  const h = Math.round(t ? t.at() : D.goal || 0);
  if (D.body && D.y !== (D.y = Math.min(0, h - FULL))) D.body.style.transform = 'translateY(' + D.y + 'px)';
  return h;
}
/* (its glide, as the editor's lanes have one: everything beside it goes along, vocaleditui.js laneGoes) */
const dockGoes = () => { const t = D.tw; return t && t.active && t.goal !== t._from ? { id: t._run, q: clamp((t.value - t._from) / (t.goal - t._from), 0, 1) } : null; };
/* where the strip sits, a head of the editor each time: over the toolbar, over the Arrangement (it goes where that goes) or
   under the notes. Made once: the cards were made again whenever a class of the page's changed */
const PLACES = { arr: { order: 25, with: 'arrangement' }, top: { order: 90 }, bottom: { order: 90, to: 1 } };
function cardsSync() {
  if (!UI.registerHead) return;
  if (!studio()) { if (D.head) { try { D.head.remove(); } catch (e) {} D.head = null; } D.goal = null; return; }
  if (!K.cards && !D.head) { D.goal = 0; if (D.tw) D.tw.set(0); return; } // (put away: made when it is asked for)
  const el = D.built ? D.el : cardsBuild();
  if (D.head && el.parentNode) { toPlace(); return; }
  el.style.cssText = ''; el._d = el._t = el._s = el._fly = undefined; // (the editor keeps what it last set on a head's element: a head given again starts over)
  D.head = UI.registerHead(Object.assign({ id: 'tlqCards', wide: false, fixed: true, el, display: 'block', shown: () => studio(), height: (room, all) => dockH(all), rest: dockGoal, goes: dockGoes, least: () => (K.cards ? HEAD : 0) }, PLACES[K.dock] || PLACES.top));
  D.at = K.dock;
}
/* the strip shown or put away: a press opens its cards too */
function cardsShow(on) { K.cards = !!on; if (on) K.open = D.force = true; keep(); cardsSync(); if (L.el) laneSync(true); dockH(D.all); IN.redraw(); }
function toPlace() { if (!D.head || D.at === K.dock) return; D.at = K.dock; D.head.move(PLACES[K.dock] || PLACES.top); IN.redraw(); } // (it glides to the place kept, whoever changed it)

/* ===================================================================== joined to the editor ===================== */
function modeSync() {
  const on = studio();
  if (L.el) L.el.hidden = !on;
  if (UI.active) { if (!on || !D.head) D.goal = null; cardsSync(); try { if (UI.side && UI.side.view) K.src = UI.side.view.rendered ? 'singer' : 'drawn'; } catch (e) {} }
}
const link = mk('link'); link.rel = 'stylesheet'; link.href = studioFile('studio-tlq-params.css'); document.head.appendChild(link);
fullSync();
setTimeout(fullSync, 0); // (studio.js, the next script, turns the layout on)
let rootWas = null; // (only when the layout itself goes on or off: a class of the page's changes at every drag and every fold)
new MutationObserver(() => { const now = studio() + '|' + light(); if (now === rootWas) return; rootWas = now; fullSync(); if (UI.active) modeSync(); IN.redraw(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
UI.on('mode', on => { fullSync(); if (on !== false) setTimeout(modeSync, 0); });
UI.on('part', () => { L.sig = ''; L.range = null; L.drag = null; cardsFill(); });
UI.on('selection', () => cardsFill());
UI.on('change', () => cardsFill());
UI.on('panel', () => cardsFill());

/* the View menu's switches (vocaltop.js) */
try {
  UI.registerCommand('toolCards', () => { cardsShow(!K.cards); return true; });
  UI.registerCommand('paramsLane', () => { UI.showPanel('params'); return true; });
  const marks = () => { const T = W.MAPVocalTop; if (!T || !T.check) return; T.check('toolCards', () => K.cards); T.check('paramsLane', () => UI.panelOpen('params')); T.check('phonemeLane', () => UI.panelOpen('phon')); };
  marks(); if (!W.MAPVocalTop) addEventListener('DOMContentLoaded', marks);
} catch (e) {}

W.MAPTlqParams = { pure: P, skin, prefs: K, lane: L, dock: D, cardsSync, setSource, lockPitch, fullSync,
  cardsShow,
  _test: { laneSync, statesNow, editDef, dockH, cardsFill, gain, vibrato, simplify } };
})();
