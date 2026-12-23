/* studio-dock.js — (1.1.15) where the vocal editor's panels sit (the Studio layout): window.MAPStudioDock.

   The user's "make it so you can adjust where each panel is, like in studio 2 …, where you can move the
   sidebar, main tab, etc to different sides". The side bar goes to the left or the right; the Arrangement and the
   playback controls over or under the piano roll; the Parameters and Phoneme Timing under or over the notes. (The tool
   cards have three places of their own: studio-tlq-params.js.)

   Three ways: drag a panel by its header (its empty ground: a line and a soft area show where it lands, Esc: not
   moved), right-click that header, or View → Panel Layout. The places are kept (KEY) and hold for every project.

   Who does what: vocaleditui.js lays the heads and the bottom panels out and glides them (MAPVocalUI.setSpot); the side
   bar is a plain element of the page: a class turns it round (studio-tlq-look.css, html.sd-right), it glides over by
   a transform, and the page's rollBox asks sideK how far it is (index.html layoutNow). */
(function () {
'use strict';
const W = window, D = document, root = D.documentElement, $ = id => D.getElementById(id);
const UI = W.MAPVocalUI;
if (!UI || !UI.setSpot) return;
const KEY = 'map.desktop.studio.editor.layout', MS = 220, EASE = 'cubic-bezier(.2,.7,.2,1)';
/* each panel: its name, its two places (the first is the usual one), the class the page has while it is at the second */
const PANELS = {
  side: { name: 'Sidebar', at: ['Left', 'Right'], cls: 'sd-right', cmd: 'dockSide' },
  arrangement: { name: 'Arrangement', at: ['Top', 'Bottom'], cls: 'sd-arr-low', cmd: 'dockArrangement' },
  transport: { name: 'Playback Controls', at: ['Top', 'Bottom'], cls: 'sd-tr-low', cmd: 'dockTransport' },
  params: { name: 'Parameters', at: ['Bottom', 'Top'], cls: 'sd-par-up', cmd: 'dockParams' },
  phon: { name: 'Phoneme Timing', at: ['Bottom', 'Top'], cls: 'sd-phon-up', cmd: 'dockPhon' },
};
const now = () => performance.now(), calm = () => root.classList.contains('st-calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const spot = {}, side = { from: 0, t0: 0 };
for (const id in PANELS) spot[id] = 0;
try { const j = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const id in PANELS) if (j && j[id] === 1) spot[id] = 1; } catch (e) {}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(spot)); } catch (e) {} };
const layout = ms => { if (typeof W.markLayout === 'function') W.markLayout(ms); };

/* the side bar: 0 at the left … 1 at the right, as far as it is */
const curve = u => { const C = W.MAPMotion && W.MAPMotion.curves; return C ? C.files(u) : 1 - Math.pow(1 - u, 3); }; // (the bar's own easing: the roll beside it keeps its step)
function sideK() {
  if (!root.classList.contains('tlq')) return 0;
  const u = side.t0 ? Math.min(1, (now() - side.t0) / MS) : 1;
  if (u >= 1) { side.t0 = 0; return spot.side; }
  return side.from + (spot.side - side.from) * curve(u);
}
function sideTo(still, k) { // (k: where it is now, asked before the goal changed)
  const el = $('stInspector'), was = el && el.offsetWidth ? el.getBoundingClientRect() : null;
  side.from = k; side.t0 = 0;
  // ((1.1.15) only its place moves: the rail and the page trade columns at once (their widths were eased too, and every
  // button in them was squeezed and spread again on the way)
  if (el) el.style.transition = 'width 220ms ' + EASE;
  root.classList.toggle('sd-right', !!spot.side);
  if (was && !still && !calm()) {
    side.t0 = now(); if (side.from === spot.side) side.from = 1 - spot.side;
    for (const a of el.getAnimations()) if (a.id === 'sd') a.cancel();
    const dx = was.left - el.getBoundingClientRect().left;
    el.animate([{ transform: 'translateX(' + dx + 'px)', zIndex: 7 }, { transform: 'none', zIndex: 7 }], { duration: MS, easing: EASE, id: 'sd' });
  }
  if (el) { void el.offsetWidth; el.style.transition = ''; }
  layout(MS + 180);
}
/* one panel to one of its places */
function put(id, to, still) {
  to = to ? 1 : 0;
  if (!PANELS[id] || (spot[id] === to && !still)) return false;
  const from = id === 'side' ? sideK() : 0;
  spot[id] = to;
  if (id === 'side') sideTo(still, from);
  else { root.classList.toggle(PANELS[id].cls, !!to); UI.setSpot(id, to, still); }
  if (!still) keep();
  return true;
}
const usual = () => Object.keys(PANELS).every(id => !spot[id]);
function reset() { for (const id in PANELS) put(id, 0); keep(); return true; }
for (const id in PANELS) put(id, spot[id], true);

/* ---- a panel's own ground: what drags it and what its menu opens on ---- */
const CTL = 'button,input,select,textarea,a,[role=button],[role=slider],[role=tab],[role=separator],[contenteditable=true],canvas,.vt-box,.tq-grip,.va-split';
function groundOf(t) {
  if (!t || !t.closest || !root.classList.contains('tlq') || !root.classList.contains('st-edit') || t.closest(CTL)) return null;
  if (t.closest('#stInspector header,#tlqRail')) return { id: 'side', el: $('stInspector') };
  if (t.closest('#vaRoot .va-head')) return { id: 'arrangement', el: $('vaRoot') };
  if (t.closest('#vtTr')) return { id: 'transport', el: $('vtTr') };
  if (t.closest('.vp-grab')) return { id: 'phon', el: UI.panelEl('phon') };
  if (t.closest('.tq-lane .tq-tabs')) return { id: 'params', el: UI.panelEl('params') };
  return null;
}
const box = el => { if (!el || !el.offsetHeight) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? r : null; };
/* where a panel would be at one of its places → the page's px */
function landing(g, to) {
  const r = box(g.el) || { left: 0, top: 0, width: 0, height: 0 }, layer = box($('veLayer')), app = $('app').getBoundingClientRect();
  if (g.id === 'side') return { x: to ? app.right - r.width : app.left, y: r.top, w: r.width, h: r.height, edge: to ? 'right' : 'left' };
  let y, x = r.left, w = r.width, h = r.height;
  if (g.id === 'arrangement' || g.id === 'transport') {
    const tr = g.id === 'arrangement' ? box($('vtTr')) : null, menu = box($('vtBar')), hint = box($('veHint'));
    if (!to) y = (menu ? menu.bottom : app.top) + (tr && !spot.transport ? tr.height : 0);
    else y = (hint ? hint.top : app.bottom) - (tr && spot.transport ? tr.height : 0) - h;
    return { x, y, w, h, edge: to ? 'bottom' : 'top' };
  }
  const ph = g.id === 'params' && UI.panelOpen && UI.panelOpen('phon') ? box(UI.panelEl('phon')) : null, L = layer || app;
  if (to) y = L.top + (ph && spot.phon ? ph.height : 0); else y = L.bottom - (ph && !spot.phon ? ph.height : 0) - h;
  return { x, y, w, h, edge: to ? 'top' : 'bottom' };
}
/* which of its places the pointer is nearer to */
function nearer(g, e) {
  if (g.id === 'side') { const a = $('app').getBoundingClientRect(); return e.clientX > (a.left + a.right) / 2 ? 1 : 0; }
  const a = landing(g, 0), b = landing(g, 1);
  return Math.abs(e.clientY - (a.y + a.h / 2)) <= Math.abs(e.clientY - (b.y + b.h / 2)) ? 0 : 1;
}
let zone = null, chip = null, drag = null, veil = null; // (veil: over the whole page while a panel is dragged — the hand's cursor, and nothing under it lights up)
function show(L, name, e) {
  if (!zone) { zone = D.createElement('div'); zone.id = 'sdZone'; zone.appendChild(D.createElement('i')); chip = D.createElement('div'); chip.id = 'sdChip'; D.body.append(zone, chip); }
  const first = !zone.classList.contains('on');
  zone.dataset.edge = L.edge;
  if (first) zone.style.transition = 'none';
  zone.style.left = Math.round(L.x) + 'px'; zone.style.top = Math.round(L.y) + 'px'; zone.style.width = Math.round(L.w) + 'px'; zone.style.height = Math.round(L.h) + 'px';
  if (first) { void zone.offsetWidth; zone.style.transition = ''; }
  chip.textContent = name;
  chip.style.transform = 'translate(' + Math.round(Math.min(e.clientX + 14, innerWidth - 170)) + 'px,' + Math.round(Math.min(e.clientY + 14, innerHeight - 40)) + 'px)';
  zone.classList.add('on'); chip.classList.add('on');
}
function done(land) {
  const d = drag; if (!d) return;
  drag = null;
  if (veil) veil.remove(); if (d.g.el) d.g.el.classList.remove('sd-lift');
  if (zone) { zone.classList.remove('on'); chip.classList.remove('on'); }
  for (const t of ['pointermove', 'pointerup', 'pointercancel']) W.removeEventListener(t, onMove, true);
  W.removeEventListener('keydown', onKey, true); W.removeEventListener('blur', onBlur);
  if (land && d.on) put(d.g.id, d.to);
}
const stop = e => { e.preventDefault(); e.stopPropagation(); };
function onMove(e) {
  const d = drag; if (!d || e.pointerId !== d.pid) return;
  if (e.type !== 'pointermove') { if (d.on) stop(e); done(e.type === 'pointerup'); return; }
  if (!d.on) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.on = true; if (!veil) { veil = D.createElement('div'); veil.id = 'sdVeil'; } D.body.append(veil); if (d.g.el) d.g.el.classList.add('sd-lift');
  }
  stop(e);
  d.to = nearer(d.g, e);
  show(landing(d.g, d.to), PANELS[d.g.id].name, e);
}
function onKey(e) { if (e.key === 'Escape' && drag && drag.on) { stop(e); done(false); } }
const onBlur = () => done(false);
D.addEventListener('pointerdown', e => {
  if (drag) done(false);
  if (e.button || !e.isPrimary) return;
  const g = groundOf(e.target); if (!g) return;
  drag = { g, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, to: spot[g.id] };
  for (const t of ['pointermove', 'pointerup', 'pointercancel']) W.addEventListener(t, onMove, true);
  W.addEventListener('keydown', onKey, true); W.addEventListener('blur', onBlur);
}, true);
D.addEventListener('contextmenu', e => {
  const g = groundOf(e.target); if (!g) return;
  stop(e);
  const p = PANELS[g.id];
  UI.menu([
    { label: 'Move ' + p.name + ' to the ' + p.at[1 - spot[g.id]], on: true, fn: () => put(g.id, 1 - spot[g.id]) },
    null,
    { label: 'Reset Panel Layout', on: !usual(), why: 'Every panel is at its usual place', fn: reset },
  ], e, null);
}, true);

/* ---- View → Panel Layout (vocaltop.js) ---- */
const words = Object.keys(PANELS).map(id => { const p = PANELS[id]; return { id, cmd: p.cmd, label: p.name + ' at the ' + p.at[1] }; });
for (const w of words) {
  UI.registerCommand(w.cmd, () => put(w.id, 1 - spot[w.id]), () => root.classList.contains('tlq'));
  const top = W.MAPVocalTop; if (top && top.check) top.check(w.cmd, () => !!spot[w.id]);
}
UI.registerCommand('dockReset', reset, () => root.classList.contains('tlq') && !usual());

W.MAPStudioDock = { get sideK() { return sideK(); }, words, put, reset, at: id => spot[id], landing: (id, to) => landing({ id, el: id === 'side' ? $('stInspector') : id === 'arrangement' ? $('vaRoot') : id === 'transport' ? $('vtTr') : UI.panelEl(id) }, to) };
})();
