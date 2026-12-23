/* Multi Audio Player — the vocal editor's screen (1.0.29, editor): window.MAPVocalUI, the Edit mode on the piano roll
   (v129-notes/briefs/editor-contract.md, "The UI"). A computer's page only (the desktop app and a browser): the phone
   page doesn't carry it.
   - An Edit button at the roll's top left (a pencil, "Edit the vocals"). Edit mode shows a slim toolbar over the roll:
     the part picker (the score's parts, and the singer plugins' — MAPVocalPipe.targets()), the tools Select (V), Draw
     (D), Erase (E) and those other files register (registerTool: vocalcurves.js's Pitch), the panels' switches
     (registerPanel: its Parameters lane), Snap, Undo / Redo, Lyrics…, zoom, the status, Save edited score… (a score
     with no singer) and Done.
   - In edit mode the roll's camera stops following: the rows scroll with Shift+wheel or by dragging the piano keys,
     Ctrl+wheel zooms time, Alt+wheel the rows; the wheel alone moves through the song as ever.
   - Notes: select (click, Shift/Ctrl+click, a marquee), move (drag; snapped, Alt = free), resize (the edges), draw,
     erase, Delete, Ctrl+C / X / V (paste at the playhead), Ctrl+A, Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z, the arrow keys
     (Up / Down a semitone, with Shift an octave; Left / Right a snap step), a lyric typed on the note (double-click or
     Enter; Tab / Shift+Tab: the next / the previous note; Enter: done; Esc: as it was). Space stays play / pause; the
     player's other shortcuts are off while the editor has the keys.
   What is edited is a Session (vocaledit.js: MAPVocalEdit.session / scoreSession; a singer plugin's: MAPVocalPipe.open).
   Where vocaledit.js isn't there, a small stand-in of the same shape edits the page's own score (standIn, below), so
   the editor works on a score file in a plain browser. After every change the roll shows session.score() at once: the
   page puts it in place of the part (index.html edScore).
   For other files (vocalcurves.js) — all measures are the roll canvas's own px (CSS px × G.r), as paintRoll's G:
     MAPVocalUI.session, .part            the Session being edited and its live VPart (null outside edit mode)
     registerTool({ id, label, key, icon, title, cursor, down(e, at), move(e, at), up(e, at), paint(ctx, G) }) — cursor: a CSS
         cursor, or (1.1.1, round 2) a function giving one when asked (Note Creation mode's pencil, for the screen's scale)
     registerPanel({ id, label, key, icon, title, height, paint(ctx, box, G), down(e, at, box), move(e, at, box) (also
         while nothing is pressed: hovering), up(e, at, box), leave(), show(on) }) → { open(), close(), toggle(),
         isOpen() }; a toolbar switch each, with its key; height: CSS px (a number, or a function giving one); box: { x,
         y, w, h } px, along the bottom of the roll; showPanel(id, on); panelEl(id): a <div> kept over that box.
         ctx: the roll's canvas context (what vocalcurves.js calls G); icon: the inside of a 24 × 24 <svg>, or a whole one
     geo: xOf(tick) · tickAt(x) · yOfPitch / pitchAt (= yOf / keyAt) · yOf(key): the MIDDLE of that key's row (a fraction of a key is a fraction of a row:
         yOf(60.5) is 50 cents above C4's line) · keyAt(y): the key at y, with its fraction (Math.round → the row) ·
         centsAt(y): keyAt(y) × 100 — valid during paint and pointer events
     at (pointer events): { x, y, tick, key (the row), keyF, sec, zone: 'roll' | 'keys' | 'panel', note: the note there
         or null, edge: 'on' | 'end' | '' }
     G (MAPVocalUI.G too): paintRoll's (x0, aw, y0, y1, pps, playX, now, rowH, nh, r, sc, P: the theme's colors …) + G.ctx
     redraw() · on / off('mode' (true / false) | 'part' | 'selection' | 'tool' | 'dblclick' | 'change', fn) · selection: [ids] · select(ids)
     · tool(id?) · snapTick(tick, e?) → the tick on the Snap grid (e: a pointer event, Alt = no snap) · snapStep(tick)
     · toolbar: its element · say(text)
   (1.0.29, studio — v129-notes/briefs/studio-contract.md) Every vocal track in one editor:
   - a part strip under the toolbar: every singer plugin's part (its voice's picture and name, the singer's badge, the
     track's name, the track's M and S) and the parts of a score with no singer; a click switches. New part: one more,
     empty, part of the score; New vocal track… where the app can make one (MAPVocalPipe.newTrack + MAPVoicePicker).
   - while a singer's part is edited, the roll shows the editor's OWN score: every vocal track's part in one score
     (the page's edOwn; the score it stands in for comes back when the editing ends, and a project keeps that one).
     The parts that are not being edited are drawn faintly, in their own colors (faint(t), asked by the page's
     rollOver); a click on a faint note with the Select tool — a double-click with any tool — switches to its part.
   - a part with NO notes is edited like any other: the rows C3 to C6, the Draw tool picked. With no score loaded and
     only singers that have no notes yet, the page shows an empty roll (the editor's own score, empty) with the Edit
     button on it.
   - the pipe's words sit at the right of the strip (never pushed out of sight by the tools), beside a note for a
     shared Synthesizer V pattern ("This pattern is used N times"); the rows follow the notes being edited when a
     panel opens over the bottom of the roll.
     openOn(targetId, partKey) → Promise<bool>: Edit mode on that singer's part (waits a few seconds for a track that
         was only just made); openOn() alone: a new empty part of the score — a new score where there is none
     ((1.1.1, voice) openOn(null, 'score:<t>') / openScore(t): Edit mode on that part of the loaded score (Open in
         Editor); newVocal({ anchor, part }): the picker as a popup beside the side column (pickSide(anchor)); part:
         a voice for the part being edited — a score's part (scorePart: true) becomes that voice's vocal track with its
         notes, and the editor goes on with them, sung — no empty track)
     editTarget: the same (pluginui.js's name for it) · newVocal(): the picker, then a new vocal track, opened here ·
     newPart() · switchTo(choice) · parts() → [{ v, label, kind, target, part, track, t }] · choice: the edited one's v · targetId
     during(promise) → the promise's value: a change of the track's voice is on its way (MAPVocalPipe.setVoice: the
         track's plugin may be swapped) — the editing waits, then goes on with the same track's part
     voice.of(choice) → { engine, name, raw … } | null · voice.picture(voice) → a data URL once it is there, else
         null (on('voice') says when one came) · voice.engine(kind) → the singer's name
     faint(t) → how strongly the page draws part t (1: the edited one)
   (1.0.29, sv2 input — v129-notes/briefs/sv2-editor.md) The input is Synthesizer V Studio 2's; where the lines above say
   otherwise, these win:
   - the tools are its modes: 'select' = Note Editing (Alt+1), 'draw' = Note Creation (Alt+2); no eraser (Delete);
     registerTool takes keyAlt ('1' … '4': Alt+that digit), group ('mode': the four modes), shortcut ('Ctrl+B'),
     hints ([text] or at => [text]: the status bar's, after the wheel's, while this tool is on); registerPanel takes
     shortcut, place and hints too. The single letters V / D / E are gone (a def's own 'key' letter still works).
   - keys: MAPVocalUI.shortcuts (command → 'Ctrl+D'; a tool's id is its mode's command), keyText(s) (a Mac's names),
     registerCommand(id, fn(ctx), can?) for the commands another file does (selectAllParams, selectParamsForNotes,
     simplifyParams, anchorPoints, notesPanel …: their keys and menu items then work), run(id, ctx), can(id).
   - the mouse: Ctrl+click toggles, Shift+click the range; drags — Ctrl: time only, Shift: pitch only, Ctrl+Shift:
     detune by 25 cents (a singer with a detune; else pitch only), Ctrl+Alt+Shift: by the cent, Ctrl+Alt: no snap,
     Alt: a copy; a double-click on an empty place in Note Editing mode makes a note; a click on a small gap closes
     it (the look's gaps() / gapAt); a press on the ruler moves the playhead (zone 'ruler'); the right button:
     a menu (the two note modes); the middle button: drags the view both ways; the wheel: rows / Shift: time / Ctrl:
     zoom. snapTick(tick, e): e with Ctrl+Alt held (or true) = no snap (the magnet: the look's snapOn).
   - the status bar (24 px along the editor's bottom, statusH; its room is the look's, in frame()): setHint(place,
     [text]) — the editor sets it for the roll, the notes and the keyboard; a panel's move may set its own.
   - the page's part: window.MAPVocalHost { pan(seconds), toggle(), playing(), loop() } (index.html, "sv2 input").
   (1.1.1, roll — v129-notes/briefs/studio-round.md) The VIEW is the editor's own, as in Studio 2: what part of the song
   is on screen no longer follows the playhead's place. The wheel / Shift+wheel / the scrollbar along the roll's bottom /
   the middle button move the view; Ctrl+wheel zooms about the mouse; a press on the ruler puts the playhead there at
   once (on the grid: Settings → Snap the playhead), a drag along it moves it on (held at an edge, the view scrolls on);
   a dim line and marker show where a click on the ruler would put it; while the song plays the view turns its pages
   after the playhead (Settings → Follow the playhead); stood still, a playhead that jumps out of sight is brought into
   it. Edit mode opens at bar 1, zoomed to bars 1 to 3 the first time (then the zoom is kept); another part keeps the
   view and the rows. For other files:
     view (MAPVocalUI.view): start (score seconds at the roll's left edge), secs (seconds across), end (how far it may
         go), now (the playhead), follow (bool, kept), seek(sec, { scroll: true }) — the playhead there (the view goes to
         it when it is out of sight, unless scroll: false), scrollTo(sec, { smooth }) — the view's left edge there; the
         view switches (pitch, others, scale) are on it too · on('view', fn(view)): it moved or zoomed
     Scale Mode: a scale for each part (the toolbar's Scale, the Voice panel's SCALE: side.setScale), kept;
         scaleAt(key) → 2 the tonic · 1 in the scale · 0 not · -1 Scale Mode off (the page lights the rows and keys)
   (1.1.1, plugsync) What the user changes in a singer's own window comes in by itself (vocalpipe.js): outside(session,
   fn) takes it into the edited part keeping the user's place (the view, the rows, the panels, the selection where the
   notes are unchanged); busy() says the user's hand is at work in the editor (the pipe waits for it); on('outside') after
   such a change; another singer's changed part is drawn again (the pipe's on('track') { why: 'outside' }).
   (1.1.1, round 2) Note Creation mode's cursor is a pencil (P.pencilCursor: its tip is the hotspot, sharp for the
   screen's scale). The editor's prefs have the portrait's too (Settings → Portrait: portrait, portraitAlpha — side.pref(k)
   reads one). When what is edited goes while Edit mode is on (its track removed, its part deleted, the score removed or
   another song loaded), another part is edited, else the editing ends cleanly (closeOut); while the roll isn't drawn the
   editor is out of sight — its heads hidden, its keys the page's (E.away).
   One file for the page and for Node (module.exports: the tests run its plain parts). */
(function () {
'use strict';

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
/* The tempo map. part: { tpq, tempo: [{ tick, bpm }] } → seconds of a tick, and back. */
function tempoOf(part) {
  let m = part._tm;
  if (m && m.src === part.tempo && m.tpq === part.tpq) return m;
  const T = (Array.isArray(part.tempo) ? part.tempo : []).filter(t => t && t.bpm > 0 && t.tick >= 0).slice().sort((a, b) => a.tick - b.tick);
  if (!T.length || T[0].tick > 0) T.unshift({ tick: 0, bpm: T.length ? T[0].bpm : 120 });
  const tk = [], s = [], spt = [];
  let acc = 0;
  T.forEach((t, i) => { if (i) acc += (t.tick - tk[i - 1]) * spt[i - 1]; tk.push(t.tick); s.push(acc); spt.push(60 / t.bpm / part.tpq); });
  m = { src: part.tempo, tpq: part.tpq, tk, s, spt };
  try { Object.defineProperty(part, '_tm', { value: m, writable: true, enumerable: false, configurable: true }); } catch (e) {}
  return m;
}
P.secOf = (part, tick) => { const m = tempoOf(part); let i = m.tk.length - 1; while (i > 0 && m.tk[i] > tick) i--; return m.s[i] + (tick - m.tk[i]) * m.spt[i]; };
P.tickOf = (part, sec) => { const m = tempoOf(part); let i = m.s.length - 1; while (i > 0 && m.s[i] > sec) i--; return m.tk[i] + (sec - m.s[i]) / m.spt[i]; };
/* The bar a tick is in: { start, len, bar } (ticks; the bar's number from 0), by the part's time signatures. */
P.barAt = (part, tick) => {
  const M = (Array.isArray(part.meter) ? part.meter : []).filter(m => m && m.bar >= 0 && m.num > 0 && m.den > 0).slice().sort((a, b) => a.bar - b.bar);
  let start = 0, bar = 0, len = part.tpq * 4;
  for (const m of M) {
    const at = start + (m.bar - bar) * len;
    if (at > tick && m.bar > 0) break;
    start = at; bar = m.bar; len = part.tpq * 4 * m.num / m.den;
  }
  const k = Math.max(0, Math.floor((tick - start) / len + 1e-9));
  return { start: start + k * len, len, bar: bar + k };
};
/* Snap: div 'bar' | 1/4 | 1/8 | 1/16 | 1/32 | '1/8t' | '1/16t' | 0 (off). stepOf: the grid's step in ticks (0: off;
   a bar: that bar's length). snap: the nearest grid line, counted from the bar's start. */
P.stepOf = (part, div, tick) => {
  if (!div) return 0;
  if (div === 'bar') return P.barAt(part, tick || 0).len;
  if (div === '1/8t') return part.tpq / 3;
  if (div === '1/16t') return part.tpq / 6;
  return typeof div === 'number' && div > 0 ? part.tpq * 4 * div : 0;
};
P.snap = (part, tick, div) => {
  tick = Math.max(0, tick);
  const step = P.stepOf(part, div, tick);
  if (!step) return Math.round(tick);
  const b = P.barAt(part, tick);
  return Math.max(0, Math.round(b.start + Math.min(b.len, Math.round((tick - b.start) / step) * step)));
};
/* The grid lines from tick a to b: [{ tick, bar: a bar's line }], at most `most` (more: only the bars). */
P.gridLines = (part, a, b, div, most) => {
  const out = [], cap = most || 600;
  let B = P.barAt(part, Math.max(0, a)), fine = div && div !== 'bar';
  if (fine && (b - a) / P.stepOf(part, div, a) > cap) fine = false;
  for (let guard = 0; B.start < b && guard < cap; guard++) {
    if (B.start >= a) out.push({ tick: B.start, bar: true });
    if (fine) { const step = P.stepOf(part, div, B.start); for (let k = 1; k * step < B.len - 1e-6; k++) { const t = B.start + k * step; if (t >= a && t < b) out.push({ tick: t, bar: false }); } }
    B = P.barAt(part, B.start + B.len + 1e-6);
  }
  return out;
};
/* The note at a place (tick, keyF: a key with its fraction): the one on top where notes lie over each other (the
   last by start). edge: how many ticks from an end still count as that end ('on' | 'end'; never more than a third of
   the note); half: how far from the key's line counts (0.5: the whole row). → { note, edge } | null. */
P.hit = (notes, tick, keyF, edge, half) => {
  const h = half == null ? 0.5 : half;
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    if (tick < n.on || tick > n.on + n.dur || Math.abs(keyF - n.key) > h) continue;
    const e = Math.min(edge || 0, n.dur / 3);
    return { note: n, edge: tick >= n.on + n.dur - e ? 'end' : tick <= n.on + e ? 'on' : '' };
  }
  return null;
};
/* The notes a marquee touches: from tick t0 to t1, keys k0 to k1 (fractions; either order). → [ids]. */
P.marquee = (notes, t0, t1, k0, k1) => {
  const a = Math.min(t0, t1), b = Math.max(t0, t1), lo = Math.min(k0, k1), hi = Math.max(k0, k1), out = [];
  for (const n of notes) if (n.on < b && n.on + n.dur > a && n.key + 0.5 > lo && n.key - 0.5 < hi) out.push(n.id);
  return out;
};
/* A click on a note: alone, it becomes the selection; with Shift or Ctrl it joins or leaves it. → a new Set. */
P.pick = (sel, id, multi) => {
  if (!multi) return new Set([id]);
  const s = new Set(sel);
  if (s.has(id)) s.delete(id); else s.add(id);
  return s;
};
/* A move kept inside the part: no note before tick 0, none outside keys 0..127. → { dOn, dKey }. */
P.moveClamp = (notes, ids, dOn, dKey) => {
  const S = ids instanceof Set ? ids : new Set(ids);
  let on = Infinity, lo = Infinity, hi = -Infinity;
  for (const n of notes) if (S.has(n.id)) { if (n.on < on) on = n.on; if (n.key < lo) lo = n.key; if (n.key > hi) hi = n.key; }
  if (on === Infinity) return { dOn: 0, dKey: 0 };
  return { dOn: Math.round(Math.max(-on, dOn)), dKey: Math.round(Math.max(-lo, Math.min(127 - hi, dKey))) };
};
/* A resize kept sane: no note shorter than min, none starting before 0. edge 'on' | 'end'; → d. */
P.lenClamp = (notes, ids, edge, d, min) => {
  const S = ids instanceof Set ? ids : new Set(ids);
  for (const n of notes) if (S.has(n.id)) {
    if (edge === 'end') d = Math.max(d, min - n.dur);
    else d = Math.max(-n.on, Math.min(d, n.dur - min));
  }
  return Math.round(d);
};
/* Copy: the chosen notes, their starts counted from the first one's. Paste: those at a tick, in a part's own ticks. */
P.clipOf = (part, ids) => {
  const S = ids instanceof Set ? ids : new Set(ids), ns = part.notes.filter(n => S.has(n.id));
  if (!ns.length) return null;
  const t0 = Math.min(...ns.map(n => n.on));
  return { tpq: part.tpq, kind: part.kind || 'score', madeBy: typeof part.madeBy === 'string' ? part.madeBy : '', // ((1.1.5, solid) whose notes they are: pasted into another singer's part they are made that singer's (pasteFor)
    defs: (Array.isArray(part.noteAttrDefs) ? part.noteAttrDefs : []).filter(d => d && d.id != null).map(d => String(d.id)), // ((1.1.5, hunt3) the note settings its part shows — pasteSame
    notes: ns.map(n => ({ on: n.on - t0, dur: n.dur, key: n.key, lyric: n.lyric, phon: n.phon || '', vib: n.vib ? { ...n.vib } : null, attrs: { ...(n.attrs || {}) } })) };
};
/* ((1.1.5, hunt3) Notes pasted into a part of the SAME program, sung by another kind of voice (VOCALOID7: an AI voice's
   part and a VOCALOID5-or-older voice's show other note settings — Fine Tune, Leading Drift … against Velocity, Mouth,
   Accent …): a setting the part copied from showed and this part does not show stays behind — written along, it was a
   value no lane or panel here shows or can set back. What neither part shows (a note's phoneme timing …) goes along, as
   before; and so does all of it between two parts that show the same. (notes: clipAt's; clip: where they are from; defs:
   the setting ids this part shows) → the notes */
P.pasteSame = (notes, clip, defs) => {
  const from = new Set(clip && Array.isArray(clip.defs) ? clip.defs : []), here = new Set((defs || []).map(String));
  const off = [...from].filter(id => !here.has(id));
  if (!off.length) return notes;
  return notes.map(n => { const a = { ...(n.attrs || {}) }; for (const id of off) delete a[id]; return Object.assign({}, n, { attrs: a }); });
};
P.clipAt = (clip, tick, tpq) => {
  const k = tpq / clip.tpq;
  return clip.notes.map(n => ({ on: Math.round(tick + n.on * k), dur: Math.max(1, Math.round(n.dur * k)), key: n.key, lyric: n.lyric, phon: n.phon, vib: n.vib ? { ...n.vib } : null, attrs: { ...n.attrs } }));
};
/* ((1.1.5, solid) The program a kind of part belongs to (Synthesizer V Studio 1 and 2 are one: their notes are alike). */
P.famOf = k => (/^synthv/.test(String(k || '')) ? 'synthv' : String(k || 'score'));
/* ((1.1.5, solid) Notes copied in one program's part, pasted into another's (notes: clipAt's; clip: where they are from;
   to: the part's kind; core: MAPVocalEdit; mute: the singer has muted notes) → the notes as that singer takes them — as
   a part given to another singer is made (the adapters' fromParts): the words its way (translate: "hel-" "lo" from
   VOCALOID7 are "hello" "+" in Synthesizer V; "hello" in one Synthesizer V note is two VOCALOID7 notes; "+" a hold
   where there is none), typed phonemes only where they were turned into its signs (another program's are another
   alphabet), and of the note's settings only a mute (and VoiSona's breath after a note, for a breath note it has not)
   — the rest are another program's: written as they were, Synthesizer V's project got VOCALOID7's "velocity", VOCALOID7
   sang "hello" as "oo", VoiSona was handed Synthesizer V's phonemes. */
P.pasteFor = (notes, clip, to, core, mute) => {
  let ns = notes.map((n, i) => Object.assign({ id: 'clip:' + i }, n));
  try { if (core && typeof core.translate === 'function') { const r = core.translate({ kind: clip.kind || 'score', madeBy: clip.madeBy || undefined, tpq: clip.tpq || 480, notes: ns }, to); if (r && r.part && Array.isArray(r.part.notes)) ns = r.part.notes; } } catch (e) {}
  return ns.map(n => {
    const A = n.attrs || {}, a = {};
    if (mute && A.muted >= 0.5) a.muted = 1;
    if (to === 'voisona' && A.Breath >= 0.5) a.Breath = 1;
    return { on: n.on, dur: n.dur, key: n.key, lyric: n.lyric == null ? '' : String(n.lyric), phon: n.phonFor ? String(n.phon || '') : '', vib: n.vib ? { ...n.vib } : null, attrs: a };
  });
};
/* A phrase spread over n notes (the stand-in for MAPVocalEdit.lyricsSplit): words by their spaces and hyphens; kana,
   kanji and hangul one by one (a small kana and ー stay with the one before); notes left over sing on ('-'). */
P.lyricsSplit = (text, n) => {
  const out = [], cjk = /[぀-ヿ㐀-鿿가-힯]/, small = /[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮー]/;
  for (const w of String(text == null ? '' : text).split(/[\s　]+/)) {
    if (!w) continue;
    if (!cjk.test(w)) { for (const s of w.split(/(?<=.)-(?=.)/)) if (s) out.push(s); continue; }
    let run = '';
    for (const ch of w) {
      if (cjk.test(ch)) { if (run) { out.push(run); run = ''; } if (small.test(ch) && out.length) out[out.length - 1] += ch; else out.push(ch); }
      else run += ch;
    }
    if (run) out.push(run);
  }
  const res = out.slice(0, n);
  while (res.length < n) res.push('-');
  return res;
};
/* The page's score (svp: notes { s, e, p, l, t } in seconds, names, grid { tempo: [{ q, bpm }], meter }) ⇄ a VPart of
   kind 'score' (480 ticks a quarter note). Stand-ins for what vocaledit.js makes. */
P.partOfScore = (sc, t) => {
  const tpq = 480, g = sc.grid || {};
  const tempo = (Array.isArray(g.tempo) ? g.tempo : []).filter(x => x && x.bpm > 0).map(x => ({ tick: Math.max(0, Math.round(x.q * tpq)), bpm: x.bpm })).sort((a, b) => a.tick - b.tick);
  if (!tempo.length || tempo[0].tick > 0) tempo.unshift({ tick: 0, bpm: tempo.length ? tempo[0].bpm : 120 });
  const meter = (Array.isArray(g.meter) ? g.meter : []).filter(m => m && m.num > 0 && m.den > 0).map(m => ({ bar: m.bar, num: m.num, den: m.den }));
  if (!meter.length || meter[0].bar > 0) meter.unshift({ bar: 0, num: 4, den: 4 });
  const part = { key: 'score:' + t, name: String((sc.names && sc.names[t]) || 'Part ' + (t + 1)), kind: 'score', tpq, tempo, meter, notes: [], pitch: [], params: {}, paramDefs: [], noteAttrDefs: [], extra: null };
  let i = 0;
  for (const n of sc.notes) {
    if (n.t !== t) continue;
    const on = Math.max(0, Math.round(P.tickOf(part, n.s))), end = Math.round(P.tickOf(part, n.e));
    part.notes.push({ id: 's:' + i++, on, dur: Math.max(1, end - on), key: Math.max(0, Math.min(127, Math.round(n.p))), lyric: n.l == null ? '' : String(n.l), phon: '', vib: null, attrs: {}, src: null });
  }
  part.notes.sort((a, b) => a.on - b.on);
  return part;
};
P.scoreOfPart = part => ({ names: [part.name], notes: part.notes.map(n => ({ s: P.secOf(part, n.on), e: P.secOf(part, n.on + n.dur), p: n.key, l: n.lyric, t: 0 })) });
/* A small Session of the contract's shape (vocaledit.js's is the real one): the ops, one undo step a call, the rules
   (no note shorter than a 64th, keys 0..127, times ≥ 0, a note put over another trims it — one it covers goes). */
P.standIn = (part, o) => {
  const subs = { change: [] }, undo = [], redo = [], min = () => Math.max(1, Math.round(part.tpq / 16));
  const snapShot = () => ({ notes: part.notes.map(n => ({ ...n, vib: n.vib ? { ...n.vib } : null, attrs: { ...(n.attrs || {}) } })), pitch: part.pitch.map(p => p.slice()), params: JSON.parse(JSON.stringify(part.params || {})) });
  const put = s => { part.notes = s.notes; part.pitch = s.pitch; part.params = s.params; };
  const emit0 = ev => { for (const f of subs.change.slice()) try { f(ev); } catch (e) {} };
  const emit = ev => { emit0(ev); if (o && o.onCommit) try { o.onCommit(part, ev.what); } catch (e) {} };
  const byId = id => part.notes.find(n => n.id === id);
  const fix = n => { n.key = Math.max(0, Math.min(127, Math.round(n.key))); n.on = Math.max(0, Math.round(n.on)); n.dur = Math.max(min(), Math.round(n.dur)); return n; };
  const curve = (list, from, to, pts) => list.filter(p => p[0] < from || p[0] > to).concat((pts || []).map(p => p.slice())).sort((a, b) => a[0] - b[0]);
  function settle(touched) { // (the touched notes win: what they lie over is trimmed, or goes)
    const T = new Set(touched);
    for (const a of part.notes) {
      if (!T.has(a.id)) continue;
      const ae = a.on + a.dur;
      for (const b of part.notes) {
        if (T.has(b.id) || b._gone) continue;
        const be = b.on + b.dur;
        if (b.on < a.on && be > a.on) b.dur = a.on - b.on;
        else if (b.on >= a.on && b.on < ae) { if (be <= ae) b._gone = true; else { b.dur = be - ae; b.on = ae; } }
        if (b.dur < min()) b._gone = true;
      }
    }
    part.notes = part.notes.filter(n => !n._gone).sort((a, b) => a.on - b.on);
  }
  let grp = null; // (a drag going on: { before, label } — begin … end, one undo step)
  const S = {
    part, dirty: false,
    begin(label) { if (grp) S.end(); grp = { before: snapShot(), label: label || '', did: false }; },
    rewind() { if (grp && grp.did) { put({ notes: grp.before.notes.map(n => ({ ...n })), pitch: grp.before.pitch.map(p => p.slice()), params: JSON.parse(JSON.stringify(grp.before.params)) }); grp.did = false; emit0({ what: 'all' }); } },
    end() { const g = grp; grp = null; if (!g || !g.did) return false; undo.push({ before: g.before, label: g.label }); redo.length = 0; S.dirty = true; if (o && o.onCommit) try { o.onCommit(part, g.label || 'edit'); } catch (e) {} return true; },
    cancel() { if (grp) { S.rewind(); grp = null; } },
    apply(ops, label) {
      const list = Array.isArray(ops) ? ops : [ops], before = grp ? null : snapShot(), ids = [];
      let what = 'notes', param;
      for (const op of list) {
        if (!op) continue;
        const sel = (op.ids || (op.id != null ? [op.id] : [])).map(byId).filter(Boolean);
        if (op.t === 'add') for (const n of op.notes || []) { const m = fix({ lyric: '', phon: '', vib: null, attrs: {}, src: null, ...n, id: 'n:' + Math.random().toString(36).slice(2, 10) }); part.notes.push(m); ids.push(m.id); }
        else if (op.t === 'del') { const G = new Set(op.ids); part.notes = part.notes.filter(n => !G.has(n.id)); }
        else if (op.t === 'set') for (const n of sel) { Object.assign(n, op.f || {}); fix(n); ids.push(n.id); }
        else if (op.t === 'move') for (const n of sel) { n.on += op.dOn || 0; n.key += op.dKey || 0; fix(n); ids.push(n.id); }
        else if (op.t === 'len') for (const n of sel) { if (op.edge === 'on') { const d = Math.max(-n.on, Math.min(op.d, n.dur - min())); n.on += d; n.dur -= d; } else n.dur += op.d; fix(n); ids.push(n.id); }
        else if (op.t === 'lyrics') { const L = (S.lyricsSplit || P.lyricsSplit)(op.text, sel.length); sel.sort((a, b) => a.on - b.on).forEach((n, i) => { n.lyric = L[i]; ids.push(n.id); }); }
        else if (op.t === 'split') for (const n of sel) { if (op.at > n.on + min() && op.at < n.on + n.dur - min()) { const m = { ...n, attrs: { ...n.attrs }, vib: n.vib ? { ...n.vib } : null, src: null, id: 'n:' + Math.random().toString(36).slice(2, 10), on: Math.round(op.at), dur: n.on + n.dur - Math.round(op.at), lyric: '-' }; n.dur = m.on - n.on; part.notes.push(m); ids.push(n.id, m.id); } }
        else if (op.t === 'glue') { sel.sort((a, b) => a.on - b.on); if (sel.length > 1) { const a = sel[0], end = Math.max(...sel.map(n => n.on + n.dur)), G = new Set(sel.slice(1).map(n => n.id)); a.dur = end - a.on; part.notes = part.notes.filter(n => !G.has(n.id)); ids.push(a.id); } }
        else if (op.t === 'pitch') { part.pitch = curve(part.pitch, op.from, op.to, op.pts); what = 'pitch'; }
        else if (op.t === 'param') { part.params = { ...part.params, [op.id]: curve(part.params[op.id] || [], op.from, op.to, op.pts) }; what = 'param'; param = op.id; }
      }
      if (what === 'notes') settle(ids); else part.notes.sort((a, b) => a.on - b.on);
      if (grp) { grp.did = true; emit0({ what, ids, param }); return ids; }
      undo.push({ before, label: label || '' }); if (undo.length > 200) undo.shift();
      redo.length = 0; S.dirty = true;
      emit({ what, ids, param });
      return ids;
    },
    undoLabel: () => (undo.length ? undo[undo.length - 1].label : null), redoLabel: () => (redo.length ? redo[redo.length - 1].label : null),
    undo() { if (grp) S.end(); const u = undo.pop(); if (!u) return false; redo.push({ before: snapShot(), label: u.label }); put(u.before); S.dirty = true; emit({ what: 'all' }); return true; },
    redo() { if (grp) S.end(); const u = redo.pop(); if (!u) return false; undo.push({ before: snapShot(), label: u.label }); put(u.before); S.dirty = true; emit({ what: 'all' }); return true; },
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0,
    clear() { undo.length = 0; redo.length = 0; },
    on(ev, fn) { if (subs[ev]) subs[ev].push(fn); }, off(ev, fn) { if (subs[ev]) subs[ev] = subs[ev].filter(f => f !== fn); },
    replace(p) { for (const k of Object.keys(part)) delete part[k]; Object.assign(part, p); undo.length = 0; redo.length = 0; S.dirty = false; emit({ what: 'all' }); },
    score: () => P.scoreOfPart(part),
    standIn: true,
  };
  return S;
};
/* A score as a MIDI file (Save edited score… where vocaledit.js has no saver of its own): the tempo map and the time
   signatures, a track a part, each note with its word (a lyric event), 480 ticks a quarter note. → Uint8Array. */
P.midiOf = sc => {
  const names = sc.names || [], ref = P.partOfScore({ ...sc, notes: [] }, 0), enc = new TextEncoder();
  const vl = v => { v = Math.max(0, Math.round(v)); const b = [v & 127]; while ((v >>= 7) > 0) b.unshift((v & 127) | 128); return b; };
  const meta = (type, bytes) => [0xff, type, ...vl(bytes.length), ...bytes];
  const track = evs => {
    evs.sort((a, b) => a.t - b.t || a.o - b.o);
    const d = [];
    let at = 0;
    for (const e of evs) { d.push(...vl(e.t - at), ...e.b); at = e.t; }
    d.push(0, 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, (d.length >>> 24) & 255, (d.length >>> 16) & 255, (d.length >>> 8) & 255, d.length & 255, ...d];
  };
  const head = [];
  for (const t of ref.tempo) { const us = Math.round(6e7 / t.bpm); head.push({ t: t.tick, o: 0, b: meta(0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255]) }); }
  { let start = 0, bar = 0, len = 1920; for (const m of ref.meter) { start += (m.bar - bar) * len; bar = m.bar; len = 1920 * m.num / m.den; head.push({ t: start, o: 1, b: meta(0x58, [m.num, Math.round(Math.log2(m.den)), 24, 8]) }); } }
  const chunks = [track(head)];
  names.forEach((nm, t) => {
    const evs = [{ t: 0, o: 0, b: meta(0x03, [...enc.encode(String(nm || 'Part ' + (t + 1)))]) }];
    for (const n of sc.notes) {
      if (n.t !== t) continue;
      const on = Math.max(0, Math.round(P.tickOf(ref, n.s))), off = Math.max(on + 1, Math.round(P.tickOf(ref, n.e))), key = Math.max(0, Math.min(127, Math.round(n.p)));
      if (n.l) evs.push({ t: on, o: 2, b: meta(0x05, [...enc.encode(String(n.l))]) });
      evs.push({ t: on, o: 3, b: [0x90, key, 100] }, { t: off, o: 1, b: [0x80, key, 0] });
    }
    chunks.push(track(evs));
  });
  const out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (chunks.length >> 8) & 255, chunks.length & 255, 0x01, 0xe0];
  for (const c of chunks) for (let i = 0; i < c.length; i++) out.push(c[i]);
  return Uint8Array.from(out);
};
/* (studio) A faint note of another part at a place (sec: score seconds, keyF: a key with its fraction): notes — the
   page's ({ s, e, p, t }, by their start), own — the part being edited (never hit), half — how far from the key's line
   counts, maxLen — the longest note (how far back to look; none given: all). → that note's part, or -1. The one on
   top (the last by start) wins. */
P.ghostHit = (notes, sec, keyF, own, half, maxLen) => {
  const h = half == null ? 0.5 : half;
  let lo = 0, hi = notes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m].s <= sec) lo = m + 1; else hi = m; } // (the first note that starts after sec)
  const from = maxLen >= 0 ? sec - maxLen - 1e-6 : -Infinity;
  for (let i = lo - 1; i >= 0; i--) {
    const n = notes[i];
    if (n.s < from) break;
    if (n.t === own || sec > n.e || Math.abs(keyF - n.p) > h) continue;
    return n.t;
  }
  return -1;
};
/* (studio) The rows kept on the notes being edited when fewer rows fit (a panel opened): top — the highest row shown,
   rows — how many fit now, lo … hi — the keys that should stay in sight → the new top (the high ones win). */
P.keepRows = (top, rows, lo, hi) => {
  if (!(lo <= hi)) return top;
  let t = top;
  if (lo < t - rows + 1.5) t = lo + rows - 1.5;
  if (hi > t - 0.5) t = hi + 0.5;
  return t;
};
/* ((1.1.15) … and back as the rows return, the very way they went. way: [[rows, top]], each fewer than the one before;
   wayDown puts the place left just now on it, wayBack goes from `was` rows to `rows` and takes off what is behind → the new top. */
P.wayDown = (way, was, top) => { const n = way.length; if (n > 1 && way[n - 1][1] === top && way[n - 2][1] === top) way.pop(); way.push([was, top]); };
P.wayBack = (way, top, was, rows) => {
  while (way.length && rows > way[way.length - 1][0] - 0.01) [was, top] = way.pop();
  const to = way[way.length - 1];
  return to ? top + (to[1] - top) * Math.max(0, rows - was) / (to[0] - was) : top;
};
/* (studio) A part's notes as the page's ({ s, e, p, l, t }), and its tempo and bars as the page's grid. */
P.pageNotes = (part, t) => part.notes.map(n => ({ s: P.secOf(part, n.on), e: P.secOf(part, n.on + n.dur), p: n.key, l: n.lyric == null ? '' : n.lyric, t }));
P.gridOf = part => ({ tempo: (Array.isArray(part.tempo) ? part.tempo : []).filter(x => x && x.bpm > 0).map(x => ({ q: x.tick / part.tpq, bpm: x.bpm })), meter: (Array.isArray(part.meter) ? part.meter : []).map(m => ({ bar: m.bar, num: m.num, den: m.den })) });
/* (studio) How many times the pattern of the chosen notes is used (Synthesizer V: a group placed more than once —
   vefmt-sv.js note.src.shared): the most among them, 1 when none is shared. */
P.sharedOf = (notes, ids) => {
  const S = ids instanceof Set ? ids : new Set(ids);
  let most = 1;
  for (const n of notes) if (S.has(n.id) && n.src && typeof n.src === 'object' && n.src.shared > most) most = n.src.shared;
  return most;
};
/* ((1.1.5, wf-ui) An undo step's words in the toolbar's "Undo …": the kind of change in lower case, as before — but a
   singer's own short names kept (VOCALOID7's "Dynamics (DYN)": "Undo dynamics (dyn)") and what follows a colon as
   it was typed (a preset's name, a vocal mode's: "Undo preset: My Belt", not "my belt"). */
P.undoWords = l => { const s = String(l == null ? '' : l), i = s.indexOf(':'), head = i < 0 ? s : s.slice(0, i); return head.replace(/[A-Za-z][A-Za-z0-9'’]*/g, w => (/^[A-Z][A-Z0-9]+$/.test(w) ? w : w.toLowerCase())) + (i < 0 ? '' : s.slice(i)); };
P.ENGINES = { synthv: 'Synthesizer V Studio 2', synthv1: 'Synthesizer V Studio 1', vocaloid: 'VOCALOID7', voisona: 'VoiSona', openutau: 'OpenUtau', score: 'Score' }; // ((1.1.5, solid) the singers named the same everywhere the user reads them (the lead's): they were "Synthesizer V", "Synthesizer V 1", "VOCALOID" here
P.DIVS = [['bar', 'Bar', 'bar'], ['1/4', '1/4', 1 / 4], ['1/8', '1/8', 1 / 8], ['1/16', '1/16', 1 / 16], ['1/32', '1/32', 1 / 32], ['1/8t', '1/8 triplet', '1/8t'], ['1/16t', '1/16 triplet', '1/16t'], ['off', 'Off', 0]];

/* ===================================================================== (1.0.29, sv2 input) the plain parts ==========
   Synthesizer V Studio 2's keys, drags and status-bar hints (v129-notes/briefs/sv2-editor.md and its addendum).
   SHORTCUTS: command → its keys, as menus and tooltips show them (a tool's id is its mode's command). */
P.SHORTCUTS = {
  undo: 'Ctrl+Z', redo: 'Ctrl+Y', copy: 'Ctrl+C', cut: 'Ctrl+X', paste: 'Ctrl+V', delete: 'Delete', selectAll: 'Ctrl+A',
  selectAllParams: 'Ctrl+Shift+A', selectParamsForNotes: 'Ctrl+Alt+A', unselect: 'Escape', duplicate: 'Ctrl+D',
  select: 'Alt+1', draw: 'Alt+2', pitchPoints: 'Alt+3', pitchCurves: 'Alt+4', notesPanel: 'Ctrl+B',
  insertLyrics: 'Ctrl+L', simplifyParams: 'Alt+S', anchorPoints: 'Alt+A', snapToGrid: 'Ctrl+G', transpose: 'Ctrl+T',
  up: 'Up', down: 'Down', octaveUp: 'Ctrl+Up', octaveDown: 'Ctrl+Down', lyricsRight: 'Ctrl+Shift+Right', lyricsLeft: 'Ctrl+Shift+Left', mute: 'Ctrl+M',
  nextNote: 'Tab', prevNote: 'Ctrl+Tab',
  play: 'Space', stop: 'Ctrl+Space', seekEnd: 'Ctrl+End', forward: 'Right', backward: 'Left', loop: 'Alt+L',
};
Object.assign(P.SHORTCUTS, { retakeNew: 'Alt+T', retakeCrop: 'Shift+Alt+T' }); // ((1.1.1, singer) Auto-Process → AI Retakes: Generate a New Take, Crop to Active Takes — sidepanels.js registers them)
const KEY_ALSO = { 'Ctrl+Shift+Z': 'redo', Backspace: 'delete', 'Shift+Tab': 'prevNote' }; // (ours besides: the keys the editor had, and a browser keeps Ctrl+Tab for itself)
/* A key press as the table writes it: 'Ctrl+Shift+Right' (Cmd counts as Ctrl; with Alt held the key is read from its
   place on the keyboard — a Mac types a sign with Option). */
P.keyOf = e => {
  let k = e.key == null ? '' : String(e.key);
  const code = e.code ? String(e.code) : '';
  if (e.altKey && /^(Digit|Key)(.)$/.test(code)) k = code.slice(-1);
  else if (/^Numpad\d$/.test(code) && e.altKey) k = code.slice(-1);
  if (k === ' ' || k === 'Spacebar') k = 'Space';
  else if (/^Arrow/.test(k)) k = k.slice(5);
  else if (k.length === 1) k = k.toUpperCase();
  if (k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta') return '';
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + (e.altKey ? 'Alt+' : '') + k;
};
function keyNorm(s) { const p = String(s || '').split('+'), k = p.pop(); return (p.includes('Ctrl') || p.includes('Cmd') ? 'Ctrl+' : '') + (p.includes('Shift') ? 'Shift+' : '') + (p.includes('Alt') ? 'Alt+' : '') + (k.length === 1 ? k.toUpperCase() : k); }
const KEY_CMD = (() => { const m = new Map(); for (const c of Object.keys(P.SHORTCUTS)) m.set(keyNorm(P.SHORTCUTS[c]), c); for (const k of Object.keys(KEY_ALSO)) m.set(k, KEY_ALSO[k]); return m; })();
P.cmdOf = e => { const k = P.keyOf(e); return k ? KEY_CMD.get(k) || null : null; };
/* What the keys held during a drag of a note mean: axis 'x' — in time only, 'y' — in pitch only, '' — both; snap —
   on the grid; dup — a copy is moved; fine — 25: the note's detune in 25-cent steps, 1: by the cent (where the part
   has a detune value; else these move by rows). */
P.dragMode = e => {
  const c = !!(e && (e.ctrlKey || e.metaKey)), s = !!(e && e.shiftKey), a = !!(e && e.altKey);
  if (c && s && a) return { axis: 'y', snap: false, dup: false, fine: 1 };
  if (c && s) return { axis: 'y', snap: true, dup: false, fine: 25 };
  if (c && a) return { axis: '', snap: false, dup: false, fine: 0 };
  if (c) return { axis: 'x', snap: true, dup: false, fine: 0 };
  if (s) return { axis: 'y', snap: true, dup: false, fine: 0 };
  return { axis: '', snap: true, dup: a, fine: 0 };
};
/* A note's key and detune after a move of so many cents: the detune stays within ±50, the rest is rows. */
P.detuned = (key, detune, cents) => {
  const all = Math.max(0, Math.min(12700, key * 100 + (+detune || 0) + cents)), k = Math.max(0, Math.min(127, Math.round(all / 100)));
  return { key: k, detune: Math.round(all - k * 100) };
};
/* The notes from one to another, by their start (Shift+click) → [ids]. */
P.rangeOf = (notes, a, b) => {
  const i = notes.findIndex(n => n.id === a), j = notes.findIndex(n => n.id === b);
  if (j < 0) return [];
  if (i < 0) return [b];
  return notes.slice(Math.min(i, j), Math.max(i, j) + 1).map(n => n.id);
};
/* The note after (dir 1) or before (-1) the chosen ones — none chosen: the first at or after a tick. → id | null */
P.nextOf = (notes, sel, dir, tick) => {
  const S = sel instanceof Set ? sel : new Set(sel);
  if (!notes.length) return null;
  let i = -1;
  if (dir > 0) { for (let k = notes.length - 1; k >= 0; k--) if (S.has(notes[k].id)) { i = k; break; } }
  else i = notes.findIndex(n => S.has(n.id));
  if (i < 0) { const k = notes.findIndex(n => n.on + n.dur > (tick || 0)); return notes[k < 0 ? notes.length - 1 : k].id; }
  const n = notes[i + (dir > 0 ? 1 : -1)];
  return n ? n.id : notes[i].id;
};
/* Duplicate Selected Notes: the copies right after the chosen ones (their span's end; never before step's grid). */
/* ((1.1.5, hunt4) … where they touch no other note: a note starting right after the chosen ones was TAKEN OUT by the copy
   put on it (notes never overlap — the core's rule), one under the copies cut short. Studio 2's manual says nothing of
   it, so no note the user did not touch goes: the copies go to the first place after the chosen ones where they fit
   (after the notes in the way; the result's `later` says so) */
P.dupOf = (part, ids) => {
  const c = P.clipOf(part, ids);
  if (!c) return null;
  const S = ids instanceof Set ? ids : new Set(ids);
  let end = 0;
  for (const n of part.notes) if (S.has(n.id)) end = Math.max(end, n.on + n.dur);
  const k = part.tpq / c.tpq, span = c.notes.reduce((m, n) => Math.max(m, Math.round(n.on * k) + Math.max(1, Math.round(n.dur * k))), 0);
  let at = end;
  for (let moved = true; moved;) { moved = false; for (const n of part.notes) if (!S.has(n.id) && n.on < at + span && n.on + n.dur > at) { at = n.on + n.dur; moved = true; } }
  const out = P.clipAt(c, at, part.tpq);
  if (at > end) out.later = true;
  return out;
};
/* Snap to Grid: each chosen note's start and end on the grid (snap: tick → tick; never shorter than min) → ops. */
P.quantOps = (notes, ids, snap, min) => {
  const S = ids instanceof Set ? ids : new Set(ids), ops = [];
  for (const n of notes) {
    if (!S.has(n.id)) continue;
    const on = Math.max(0, snap(n.on)), end = Math.max(on + min, snap(n.on + n.dur));
    if (on !== n.on || end - on !== n.dur) ops.push({ t: 'set', id: n.id, f: { on, dur: end - on } });
  }
  return ops;
};
/* Shift Lyrics to the Right (dir 1) / Left (-1): each note takes its neighbor's word; the one left without sings on. */
P.shiftLyrics = (lyrics, dir) => {
  const L = lyrics.map(l => (l == null ? '' : String(l)));
  if (L.length < 2) return L;
  return dir > 0 ? ['-'].concat(L.slice(0, -1)) : L.slice(1).concat(['-']);
};
/* The notes a lyric shift goes over: the chosen ones — one alone: from it to the part's end. → [notes] by start */
P.lyricSpan = (notes, ids) => {
  const S = ids instanceof Set ? ids : new Set(ids), ch = notes.filter(n => S.has(n.id));
  if (ch.length !== 1) return ch;
  return notes.slice(notes.indexOf(ch[0]));
};
/* Insert Lyrics with its options: chars — every character a note ("Separate into characters"), repeat — the words
   again from the first until the notes are full ("Pattern fill"). → [lyric…] for n notes; null: neither asked (the
   core's own way with a phrase). */
P.lyricsFill = (text, n, o) => {
  if (!o || (!o.chars && !o.repeat)) return null;
  let W = String(text == null ? '' : text).split(/[\s　]+/).filter(Boolean);
  if (o.chars) W = W.flatMap(w => Array.from(w));
  const out = [];
  for (let i = 0; i < n; i++) out.push(W.length ? (o.repeat ? W[i % W.length] : i < W.length ? W[i] : '-') : '-');
  return out;
};
/* ((1.1.15) … and "Skip held notes": the notes that hold the one before ("-") stay as they are, and a "-" (or a long
   mark "ー") typed among the words puts none on another note. */
P.lyricsHeld = n => String((n && n.lyric) || '').trim() === '-';
P.lyricsNoHolds = text => String(text == null ? '' : text).replace(/ー/g, '').split(/[\s　]+/).filter(w => w && w !== '-').join(' ');
/* (1.1.5) While a note's words are typed: what the status bar says, for the singer whose note it is ("when typing notes,
   it will adjust based on what plugin it is using": the user). R: MAPVocalEdit.typing(part) | null (an older core: the
   keys alone). o: { field ('lyric' | 'phon'), words (MAPVocalEdit.typed(text, R).words), after (how many notes follow
   this one), why (a line about a mark this singer lacks, '' none) }. First what the singer does with what is in the box
   now — 'flow' (VOCALOID7, VoiSona): a space sends the next word to the next note, and how far the words typed reach;
   'keep' (Synthesizer V): several words stay in the note —, then the keys, as Studio 2's own status bar words them,
   then the singer's own marks. → { place, hints } */
P.lyricHints = (R, o) => {
  o = o || {};
  const phon = o.field === 'phon', hints = [], W = Array.isArray(o.words) && o.words.length ? o.words : [''], n = W.length;
  if (o.why) hints.push(String(o.why));
  if (!phon && R) {
    if (R.words === 'flow') {
      if (n > 1) { // ((1.1.5) what goes on which note, as it will be written: "hel- · lo · world")
        const go = Math.min(n - 1, Math.max(0, o.after | 0)), left = n - 1 - go;
        hints.push((n > 6 ? W.slice(0, 6).join(', ') + ' …' : W.join(', ')) + ': this note' + (go ? ' and the next ' + (go === 1 ? 'one' : go) : '') + (left ? ', ' + left + ' more ' + (left === 1 ? 'has' : 'have') + ' no note' : ''));
      } else hints.push(R.split === 'en' ? 'Space: The next word goes to the next note; a word of several syllables goes over as many' : 'Space: The next word goes to the next note');
    } else {
      const k = String(W[0] || '').trim().split(/[\s\u3000]+/).filter(Boolean).length;
      hints.push(k > 1 ? k + ' words in this note: sung in it together' : 'Space: More words in this note');
    }
  }
  hints.push('Enter: Enter ' + (phon ? 'phonemes' : 'lyrics'), 'Esc: Abandon the changes', 'Tab: Apply and go to the next note', 'Shift + Tab: Apply and go to the previous note');
  if (phon && R) hints.push(R.phonemes === 'comma' ? 'A comma between phonemes' : 'A space between phonemes');
  if (!phon && R) for (const m of R.marks || []) hints.push(m[0] + ' : ' + m[1]);
  return { place: (phon ? 'Phoneme Editor' : 'Lyrics Editor') + (R && R.label ? ', ' + R.label : ''), hints };
};
/* (1.1.5) A line that flows over notes ('flow' singers): its first word on the note typed in, the next ones on the notes
   that follow it, in time. at: [[id, the lyric it has] …] from that note on; words: what was typed, a word a note.
   → { ops: the 'set's that change something, last: the id of the last note that got a word, left: words with no note } */
P.flowOps = (at, words) => {
  const ops = [], n = Math.min(at.length, words.length);
  for (let i = 0; i < n; i++) if (String(at[i][1] == null ? '' : at[i][1]) !== words[i]) ops.push({ t: 'set', id: at[i][0], f: { lyric: words[i] } });
  return { ops, last: n ? at[n - 1][0] : null, left: Math.max(0, words.length - at.length) };
};
/* The status bar: the place under the mouse and its mouse hints, as Studio 2 words them. tool: the mode's id; where:
   'roll' | 'note' | 'edge' | 'gap' | 'keys'; more: a tool's own hints (other files' modes). */
P.WHEEL_HINTS = ['Shift + Mouse Wheel: Horizontal Scroll', 'Ctrl + Mouse Wheel: Horizontal Zoom', 'Mouse Wheel: Vertical Scroll', 'Drag (middle button): 2D Scroll'];
P.WHEEL_SHORT = ['Wheel: Rows', 'Shift + Wheel: Time', 'Ctrl + Wheel: Zoom', 'Middle Drag: Move the view'];
/* ((1.1.15) In the Studio editor what the tool does comes first, the scrolling, which is the same everywhere, after it: what does not fit in the
   line is cut from its end. o: { chosen: the note under the mouse is in the selection, tlq: the Studio editor's own keys
   for a drag (studio-tlq-tools.js EXT) } */
P.hintsOf = (tool, where, more, o) => {
  const S = !!(o && o.tlq), W = S ? P.WHEEL_SHORT : P.WHEEL_HINTS, chosen = !o || o.chosen !== false, pick = 'Ctrl + Click: ' + (chosen ? 'Unselect the note' : 'Select this note too');
  if (where === 'ghost') return { place: 'Another Part', hints: ['Click: Edit that part', 'Drag: Select notes'].concat(W) };
  if (where === 'note' && S) return { place: 'Note', hints: ['Drag: Move the note', 'Double Click: Edit lyrics', pick, 'Alt + Drag: Move without the grid', 'Shift + Drag: Move in pitch only', 'Ctrl + Drag: Move in time only'] };
  if (where === 'edge' && S) return { place: 'Note', hints: ['Drag: Resize the note', 'Alt + Drag: Resize without the grid'] };
  if (where === 'note') return { place: 'Note', hints: [pick, 'Double Click: Edit lyrics', 'Ctrl + Shift + Drag: Move vertically', 'Ctrl + Drag: Move horizontally', 'Ctrl + Alt + Drag: Move without snapping', 'Alt + Drag: Duplicate and move'] };
  if (where === 'edge') return { place: 'Note', hints: ['Drag: Resize the note', 'Ctrl + Alt + Drag: Resize without snapping'] };
  if (where === 'gap') return { place: 'Gap', hints: ['Click: Fill the gap'] };
  if (where === 'keys') return { place: 'Keyboard', hints: ['Drag: Scroll the rows'] };
  const own = tool === 'select' ? ['Click: Clear the selection', 'Shift + Drag: Area-select more notes', 'Double Click: Create a note'] : tool === 'draw' ? ['Drag: Create a note'] : Array.isArray(more) ? more : [];
  return { place: 'Piano Roll', hints: S ? own.concat(W) : W.concat(own) };
};
/* Keys as this computer names them (a Mac: Cmd for Ctrl, Option for Alt). */
P.keyText = (s, mac) => (mac ? String(s).replace(/\bCtrl(?=\s*\+\s*(?:Space|Tab)\b)/g, 'Control').replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option') : String(s)); // ((1.1.16) Ctrl+Space, Stop, and Ctrl+Tab: the Control key on a Mac too, whose Cmd+Space and Cmd+Tab are macOS's own (its search, the next program))
/* ---- (1.0.29, sv2 look) Edit mode drawn as Synthesizer V Studio 2 draws its piano roll (the layout and the shapes are
   its; no art of theirs). ((1.1.1, round 4) The COLORS are the app's own: the user — "instead of green, it uses blue,
   like the progress bar" and "change the design of the editor to more match the overall design of the rest of the
   app". So the palette is worked out from the page's six theme colors (index.html's --bg --fg --muted --line --accent
   --surface: its dark theme and its light one), in the steps Studio 2's own grays had from each other, and the accent
   is the app's blue (#7fb0e0 dark, #2f5d8a light: the loading screen's bar, the progress bars, the switches).) ---- */
P.APP = { dark: { bg: '#1a1a18', fg: '#ecece6', muted: '#9a9a93', line: '#3a3a36', accent: '#7fb0e0', surface: '#242422' },
  light: { bg: '#f5f5f2', fg: '#1c1c1a', muted: '#6b6b66', line: '#d6d6d0', accent: '#2f5d8a', surface: '#ffffff' } };
/* The editor's palette from the page's theme colors v ({ bg, fg, muted, line, accent, surface }; a missing one: the
   dark theme's). Kept under the names the look has had since 1.0.29 (green: the accent — blue now; the name stays, the
   other files read it). */
/* ((1.1.1, r5 look) The playhead is WHITE again — the user: "make the playhead color back to white" (round 4 had made it
   the accent's blue with everything else). In the light theme a white line on the white roll would be lost: there it
   is the theme's darkest ink. `play` is read by the roll (index.html rollSv2Over), the ruler's dim preview, the
   Parameters and Phoneme Timing lanes and the Arrangement.) */
P.themeOf = v => {
  const A = P.APP.dark, c = k => (v && P.rgb(v[k]) ? P.hex(P.rgb(v[k])) : A[k]);
  const bg = c('bg'), fg = c('fg'), muted = c('muted'), line = c('line'), acc = c('accent'), sf = c('surface'), D = P.lum(bg) < 0.5, m = P.mix;
  const keyW = D ? m(fg, bg, 0.22) : sf, keyB = D ? m(sf, '#000000', 0.06) : m(fg, sf, 0.1);
  return { isLight: !D, bg: sf, rowW: sf, rowB: D ? m(sf, '#000000', 0.2) : m(sf, fg, 0.05), rowLine: D ? m(sf, '#000000', 0.34) : m(sf, fg, 0.11),
    bar: m(sf, fg, D ? 0.1 : 0.26), beat: m(sf, fg, D ? 0.058 : 0.15), grid: m(sf, fg, D ? 0.028 : 0.075), ruler: bg, rulerInk: m(fg, bg, 0.2),
    keyW, keyB, keyBed: m(keyW, keyB, D ? 0.43 : 0.3), keyInk: D ? m(bg, fg, 0.16) : muted, lyric: '#f4f4f0', lyricSel: '#141413', pitch: m(fg, sf, D ? 0.15 : 0.25), wave: m(sf, fg, 0.2),
    play: D ? '#ffffff' : fg, ink: fg, muted, panel: bg, surface: m(sf, fg, 0.08), line, status: bg, mute: m(sf, fg, 0.2), muteInk: muted, green: acc, acc, accInk: P.lum(acc) > 0.5 ? '#141413' : '#ffffff',
    rowIn: D ? m(sf, fg, 0.045) : sf, keyOff: m(keyW, keyB, D ? 0.27 : 0.16), keyBIn: m(keyB, keyW, D ? 0.36 : 0.3), // ((1.1.1, roll) Scale Mode: a row of the scale (lighter than a plain one), a key off the scale, a black key on it
    keyGap: m(keyW, keyB, D ? 0.76 : 0.42), // ((1.1.1, roll) what shows between the rounded keys and round their ends (darker than keyBed: the rounding reads)
    thumb: m(sf, fg, 0.3), thumbHi: m(sf, fg, 0.5), veil: D ? 0.5 : 0.6, // (round 4: the roll's scrollbar; how strongly a see-through bottom panel's ground covers what is behind it)
    rend: D ? '#a6a6a6' : '#6b6b6b' }; // ((1.1.5, pitch) the rendered pitch line: ((1.1.5, hunt7) a plain gray, lighter on the dark roll, darker on the light one — the user's "make the pitch lines gray" (it was amber with a halo)
};
/* The page's theme changed (or was read for the first time): the same P.SV2 object, new colors — every look is made
   again. → true when anything changed. */
P.setTheme = v => {
  const T = P.themeOf(v);
  let ch = false;
  for (const k of Object.keys(T)) if (P.SV2[k] !== T[k]) { P.SV2[k] = T[k]; ch = true; }
  if (ch) LOOKS.clear();
  return ch;
};
P.rgb = c => { // (a CSS color as [r, g, b]: #rgb, #rrggbb, rgb(…), hsl(…) — what the page's part colors are; else null)
  c = String(c == null ? '' : c).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) return [...m[1]].map(h => parseInt(h + h, 16));
  m = /^#([0-9a-f]{6})/i.exec(c);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c);
  if (m) return [+m[1], +m[2], +m[3]].map(v => Math.max(0, Math.min(255, Math.round(v))));
  m = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(c);
  if (m) { const h = ((+m[1] % 360) + 360) % 360 / 30, S = +m[2] / 100, L = +m[3] / 100, a = S * Math.min(L, 1 - L), f = n => { const k = (n + h) % 12; return Math.round(255 * (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
  return null;
};
P.hex = q => '#' + q.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
P.mix = (a, b, k) => { const x = P.rgb(a) || [128, 128, 128], y = P.rgb(b) || [128, 128, 128]; return P.hex(x.map((v, i) => v + (y[i] - v) * k)); };
P.lum = c => { const q = P.rgb(c) || [128, 128, 128]; return (0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]) / 255; };
P.SV2 = P.themeOf(P.APP.dark); // (until the page's own colors are read: themeSync)
/* The look for a part of color col (the track's): the roll's colors, and the part's notes — note: a note (the track's
   color a little toward the dark, flat) · noteSel: a selected one (the color itself, brighter) · noteLine: its light
   outline · lyric / lyricSel: the ink that reads on each · part: the frame and the label · partInk: the label's ink. */
const LOOKS = new Map();
P.look = col => {
  const key = String(col || '');
  let L = LOOKS.get(key);
  if (L) return L;
  const q = P.rgb(col), S = P.SV2, part = q ? P.hex(q) : S.green;
  // (Studio 2's steps from a track's color — frame, note a little toward the dark, selected brighter —, the same from
  // any color: the user's own for a part, else the app's blue ((1.1.1, round 4) it was Studio 2's green). On the light
  // theme's white roll: the note a little toward the white, the selected one deeper)
  const note = S.isLight ? P.mix(part, '#ffffff', 0.26) : P.mix(part, '#1e1e1e', 0.32), noteSel = S.isLight ? P.mix(part, '#000000', 0.2) : P.hex(P.rgb(part).map(v => v * 1.14 + 4));
  L = { ...S, part, note, noteSel, noteLine: P.mix(noteSel, S.isLight ? '#000000' : '#ffffff', 0.35), lyric: P.lum(note) > 0.62 ? S.lyricSel : S.lyric, lyricSel: P.lum(noteSel) > 0.5 ? S.lyricSel : S.lyric,
    partInk: P.lum(part) > 0.5 ? '#161616' : '#ffffff', other: P.mix(part, S.rowW, 0.45),
    rowTonic: P.mix(part, S.rowIn, 0.88) }; // ((1.1.1, roll) Scale Mode: the tonic's rows, a little of the track's color
  if (LOOKS.size > 64) LOOKS.clear();
  LOOKS.set(key, L);
  return L;
};
/* Scale Mode: the keys of a scale (tonic 0..11 = C..B; a mode's name) — its rows and keys are the light ones. */
P.TONICS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
P.SCALES = { Major: [0, 2, 4, 5, 7, 9, 11], Minor: [0, 2, 3, 5, 7, 8, 10], 'Harmonic Minor': [0, 2, 3, 5, 7, 8, 11], 'Melodic Minor': [0, 2, 3, 5, 7, 9, 11], Dorian: [0, 2, 3, 5, 7, 9, 10], Phrygian: [0, 1, 3, 5, 7, 8, 10], Lydian: [0, 2, 4, 6, 7, 9, 11], Mixolydian: [0, 2, 4, 5, 7, 9, 10], Locrian: [0, 1, 3, 5, 6, 8, 10],
  'Major Pentatonic': [0, 2, 4, 7, 9], 'Minor Pentatonic': [0, 3, 5, 7, 10], Blues: [0, 3, 5, 6, 7, 10] }; // ((1.1.1, roll) and the three a singer's melody is often in)
P.inScale = (key, tonic, mode) => (P.SCALES[mode] || P.SCALES.Major).includes((((Math.round(key) - (tonic || 0)) % 12) + 12) % 12);
/* ((1.1.1, roll) Scale Mode as Studio 2 (2.2) has it: a scale for each part (its note group) — the tonic and the mode
   set in the toolbar (or the Voice panel's SCALE) —, and the switch that shows it: the rows and keys of the scale
   lit, the rest darker, the tonic's rows marked. It only shows: a note off the scale stays where it is put (Studio 2
   snaps nothing to it). → 2: the tonic · 1: in the scale · 0: not. */
P.scaleStep = (key, tonic, mode) => { const k = (((Math.round(key) - (tonic || 0)) % 12) + 12) % 12; return k === 0 ? 2 : (P.SCALES[mode] || P.SCALES.Major).includes(k) ? 1 : 0; };
/* A scale as it is kept: tonic 0..11, a mode of P.SCALES (anything else: C Major's parts of it). */
P.scaleFix = o => ({ tonic: o && isFinite(+o.tonic) ? (((Math.round(+o.tonic)) % 12) + 12) % 12 : 0, mode: o && P.SCALES[o.mode] ? o.mode : 'Major' });

/* ---- (1.1.1, roll) The editor's VIEW: what part of the song is on screen, apart from the playhead (Studio 2's piano
   roll: the wheel and the scrollbar move the view; the playhead stays where it was put; while the song plays the view
   turns its pages after the playhead). Seconds are the score's (G.now's). ---- */
P.SECS_MIN = 0.5; P.SECS_MAX = 240;
P.clampSecs = s => Math.max(P.SECS_MIN, Math.min(P.SECS_MAX, isFinite(+s) && +s > 0 ? +s : 8));
/* The view's left edge kept inside the song: never before its start (bar 1), never so far that the view's right edge
   passes end (the scroll's own end: the song's or the notes', with room after them). */
P.clampStart = (start, secs, end) => Math.max(0, Math.min(isFinite(+start) ? +start : 0, Math.max(0, (end || 0) - secs)));
/* The end of the first n bars (ticks), by the part's time signatures — the editor opens with bars 1 to 3 across. */
P.barsEnd = (part, n) => { let t = 0; for (let i = 0; i < Math.max(1, n | 0); i++) { const B = P.barAt(part, t + 1e-6); t = B.start + B.len; } return t; };
/* Following the playhead while the song plays (Studio 2's page turning): the playhead past the right edge (beyond
   `edge` of the width) or before the left one → the new left edge, a little before it; else null (the view stays). */
P.pageTurn = (now, start, secs, edge) => (now < start || now > start + secs * (edge || 0.97) ? Math.max(0, now - secs * 0.03) : null);
/* A zoom by k (k > 1: out) about a place in the view (frac: 0 the left edge … 1 the right) → { start, secs }: that
   place stays under the mouse. */
P.zoomAt = (start, secs, k, frac) => {
  const s1 = P.clampSecs(secs * k), f = Math.max(0, Math.min(1, isFinite(+frac) ? +frac : 0.5)), at = start + f * secs;
  return { start: Math.max(0, at - f * s1), secs: s1 };
};
/* The horizontal scrollbar's thumb along a track w long (px): { x, w } — at least min px; total: the scroll's end. */
P.thumb = (start, secs, total, w, min) => {
  const T = Math.max(total || 0, start + secs, secs, 1e-9), tw = Math.max(Math.min(w, min || 24), w * Math.min(1, secs / T));
  const room = Math.max(0, w - tw), most = Math.max(1e-9, T - secs);
  return { x: T - secs > 1e-9 ? room * Math.max(0, Math.min(1, start / most)) : 0, w: tw };
};
/* …and back: the thumb's left at x (px along the track) → the view's left edge. */
P.thumbStart = (x, secs, total, w, tw) => { const T = Math.max(total || 0, secs), room = Math.max(1e-9, w - tw); return Math.max(0, Math.min(1, x / room)) * Math.max(0, T - secs); };
/* Grid → Adaptive: the grid follows the zoom — the finest of a bar's halvings (down to a 64th) whose lines are still
   wide px apart. qpx: a quarter note's width on screen. → a div for stepOf / snap (a fraction of a whole note). */
P.adaptive = (qpx, wide) => { let d = 1 / 4; const w = wide || 14; while (d > 1 / 64 && qpx * 4 * (d / 2) >= w) d /= 2; while (d < 1 && qpx * 4 * d < w) d *= 2; return d >= 1 ? 'bar' : d; };
/* The gaps between notes that follow each other closely (a rest shorter than most: Studio 2 marks them, and a click
   there stretches the note before over the gap): → [{ before, after: the notes' ids, from, to: ticks, key: the row of
   the note before }]. most: the longest gap marked (ticks). */
P.gapsOf = (notes, most) => {
  const out = [];
  for (let i = 0; i + 1 < notes.length; i++) { const a = notes[i], b = notes[i + 1], from = a.on + a.dur, d = b.on - from; if (d > 0 && d <= most) out.push({ before: a.id, after: b.id, from, to: b.on, key: a.key }); }
  return out;
};
/* A muted note (Ctrl+M), however the one who mutes writes it down. */
P.isMuted = n => !!n && !!(n.muted || n.mute || (n.attrs && (n.attrs.muted || n.attrs.mute)));
/* The bar, beat and grid lines from tick a to b: [{ tick, k: 0 a bar · 1 a beat · 2 a grid line, bar: the bar's number
   from 0 (bars) }], at most `most` (more: only the bars; beats: by the time signature's own unit). */
P.rulerLines = (part, a, b, div, most) => {
  const out = [], cap = most || 800;
  let B = P.barAt(part, Math.max(0, a)), fine = div && div !== 'bar';
  if (fine && (b - a) / P.stepOf(part, div, a) > cap) fine = false;
  for (let guard = 0; B.start < b && guard < cap; guard++) {
    if (B.start >= a) out.push({ tick: B.start, k: 0, bar: B.bar });
    if (fine) {
      const step = P.stepOf(part, div, B.start), m = (Array.isArray(part.meter) ? part.meter : []).filter(x => x && x.bar <= B.bar && x.den > 0).sort((x, y) => x.bar - y.bar).pop(), beat = part.tpq * 4 / (m ? m.den : 4);
      for (let k = 1; k * step < B.len - 1e-6; k++) { const t = B.start + k * step; if (t >= a && t < b) { const f = (k * step) / beat; out.push({ tick: t, k: Math.abs(f - Math.round(f)) < 1e-6 ? 1 : 2 }); } }
      if (step > beat + 1e-6) for (let k = 1; k * beat < B.len - 1e-6; k++) { const t = B.start + k * beat, f = (k * beat) / step; if (t >= a && t < b && Math.abs(f - Math.round(f)) > 1e-6) out.push({ tick: t, k: 1 }); }
    }
    B = P.barAt(part, B.start + B.len + 1e-6);
  }
  return out;
};

/* ---- (1.0.29, side panels) ONE editor for every singer: what a singer can do, and where its settings go ----
   The same panels are shown for every singer; what one can't do is grayed with one plain line. The facts come from
   the core (vocaledit.js, helper svall: MAPVocalEdit.caps(part) / capsWhy(part, key) / common(part); every def has a
   `section`, the shared ones a `common`) — sideFacts asks it. What follows here is for a page without the core, and
   for where a def goes in the Notes panel (the adapters put every per-note value in 'Note'). */
P.CAPS = ['mute', 'detune', 'phonemes', 'rap', 'vibrato', 'vibratoMod', 'language', 'noteLanguage', 'vocalModes', 'styles', 'unison', 'tuning', 'consonants', 'presets', 'pitchPoints', 'takes', 'expression'];
P.CAP_WORDS = { mute: 'muted notes', detune: 'detune for a note', phonemes: 'typed phonemes', rap: 'rap notes', vibrato: 'vibrato of a note\'s own', vibratoMod: 'vibrato modulation', language: 'choice of language', noteLanguage: 'language for single notes', vocalModes: 'vocal modes', styles: 'styles',
  unison: 'unison', tuning: 'pitch shift or key shift', consonants: 'consonant settings', presets: 'voice presets', pitchPoints: 'pitch control points', takes: 'AI retakes', expression: 'expression groups' };
const idsOf = defs => (Array.isArray(defs) ? defs : []).filter(d => d && d.id != null).map(d => String(d.id));
const secHas = (defs, name) => (Array.isArray(defs) ? defs : []).some(d => d && String(d.section || '').toLowerCase() === name);
/* given: the adapter's caps (an object of true / false; only what it says counts) · part: its noteAttrDefs / paramDefs ·
   voiceDefs: the voice's settings where they are known. → every cap, true or false. */
P.capsOf = (kind, part, given, voiceDefs) => {
  const A = idsOf(part && part.noteAttrDefs), PD = idsOf(part && part.paramDefs), V = idsOf(voiceDefs), sv = kind === 'synthv' || kind === 'synthv1', singer = !!kind && kind !== 'score';
  const out = {
    mute: A.includes('muted') || A.includes('mute'), detune: A.includes('detune'), phonemes: true, vibrato: true, pitchPoints: true,
    rap: A.some(id => /^(rap|pitchMode|musicalType)$/i.test(id)), language: V.includes('language'), noteLanguage: A.includes('language'), vibratoMod: A.some(id => /VbrMod/i.test(id)),
    styles: V.includes('style') || secHas(voiceDefs, 'style'),
    vocalModes: sv || V.some(id => /^vm:/.test(id)) || PD.some(id => /^vm:/.test(id)) || secHas(voiceDefs, 'vocal mode'),
    unison: V.some(id => /^choir|^unison/i.test(id)) || secHas(voiceDefs, 'unison'), tuning: V.some(id => /pitchShift|keyShift/i.test(id)) || secHas(voiceDefs, 'tuning'),
    consonants: secHas(voiceDefs, 'consonants'), presets: false, takes: false, expression: secHas(part && part.noteAttrDefs, 'expression'),
  };
  if (!singer) { out.vocalModes = false; out.language = false; out.styles = false; }
  if (given && typeof given === 'object') for (const c of P.CAPS) if (typeof given[c] === 'boolean') out[c] = given[c];
  return out;
};
/* The one plain line for what a singer can't do: "VOCALOID has no vocal modes". why: the adapter's own words, if any. */
P.capWhy = (kind, cap, why, name) => {
  if (why && typeof why === 'object' && typeof why[cap] === 'string' && why[cap]) return why[cap];
  const who = !kind || kind === 'score' ? 'A score with no singer' : name || P.ENGINES[kind] || String(kind);
  return who + ' has no ' + (P.CAP_WORDS[cap] || cap);
};
/* The shared names (the contract's COMMON ids, in the order the panels list them) and their words. */
P.COMMON = ['loudness', 'tension', 'breathiness', 'gender', 'tone', 'brightness', 'clearness', 'voicing', 'growl', 'pitchDeviation', 'vibratoDepth', 'vibratoRate'];
P.COMMON_LABEL = { loudness: 'Loudness', tension: 'Tension', breathiness: 'Breathiness', gender: 'Gender', tone: 'Tone shift', brightness: 'Brightness', clearness: 'Clearness', voicing: 'Voicing', growl: 'Growl',
  pitchDeviation: 'Pitch deviation', vibratoDepth: 'Vibrato depth', vibratoRate: 'Vibrato rate', mute: 'Mute', detune: 'Detune', language: 'Language', phonemes: 'Phonemes', pitchMode: 'Pitch mode', vibrato: 'Vibrato' };
/* A def's shared name: its own `common`, else the format's COMMON map read backwards ({ commonId: thisEngineId }). */
P.commonOf = (d, map) => {
  if (!d) return '';
  if (typeof d.common === 'string' && d.common) return d.common;
  if (map && typeof map === 'object') for (const c of Object.keys(map)) if (map[c] === d.id) return c;
  return '';
};
/* The section a def belongs to. where: 'voice' (the Voice panel) | 'note' (the Notes panel). */
P.sectionOf = (d, where) => {
  const id = String(d && d.id != null ? d.id : '');
  if (where === 'note') { // (the Notes panel's own places, by what a value is; an adapter's plain 'Note' says nothing more)
    const own = d && typeof d.section === 'string' && d.section.trim() && d.section.trim() !== 'Note' ? d.section.trim() : '', c = d && d.common;
    if (/^(muted?|detune)$/i.test(id) || c === 'consonant') return 'Note';
    if (/^(rap|pitchMode|musicalType)$/i.test(id) || c === 'pitchMode' || (d && d.when === 'rap')) return 'Pitch Mode';
    if (/^language$/i.test(id)) return 'Language';
    if (/vbr|vibrato/i.test(id) || c === 'vibratoMod') return 'Vibrato';
    if (/^expValue|^expression/i.test(id)) return 'Expression';
    if (own) return own;
    if (/^[td]F0|jitter/i.test(id)) return 'Pitch Transition';
    return d && d.section ? 'Note' : 'More';
  }
  if (d && typeof d.section === 'string' && d.section.trim()) return d.section.trim();
  if (/^(language|relaxed)$/i.test(id)) return 'Language';
  if (/^vm:|^modesDefault$/.test(id)) return 'Vocal Mode';
  if (/^choir|^unison/i.test(id)) return 'Unison';
  if (/consonant/i.test(id)) return 'Consonants';
  if (/pitchShift|keyShift/i.test(id)) return 'Tuning';
  if (/^(style|voiceType)$|^(skill|color|robot|breath|ai)\.|^Emotion:/.test(id)) return 'Style';
  return 'Parameters';
};
/* The defs of one list in the panels' order: the shared ones first (P.COMMON's order), then the singer's own as they come. */
P.sortDefs = (defs, map) => {
  const L = (Array.isArray(defs) ? defs : []).filter(d => d && d.id != null).map((d, i) => { const c = P.commonOf(d, map), k = P.COMMON.indexOf(c); return { d, i, k: k < 0 ? (c ? P.COMMON.length : 1e3) : k }; });
  return L.sort((a, b) => a.k - b.k || a.i - b.i).map(x => x.d);
};
/* What a def is called in the panels: the shared word where it has one; inside a section its own name's prefix
   ("Vocal mode: Soft" → "Soft") goes. */
P.defLabel = (d, map, section) => {
  const c = P.commonOf(d, map);
  if (c && P.COMMON_LABEL[c]) return P.COMMON_LABEL[c];
  let s = String((d && (d.label || d.id)) || '');
  if (section) { const m = /^([^:]{2,24}):\s*(.+)$/.exec(s); if (m && m[1].toLowerCase().replace(/s$/, '').split(' ')[0] === String(section).toLowerCase().split(' ')[0]) s = m[2]; }
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
};
/* ((1.1.15) A section's name as its card shows it: only the first letter large, as everywhere in the side bar ("Vocal
   Mode" → "Vocal mode", "AI Retakes" → "AI retakes"). The names themselves are keys and stay. */
P.heading = s => String(s == null ? '' : s).replace(/ [A-Z](?=[a-z])/g, c => c.toLowerCase());
/* defs → [{ name, defs }] by section, in the order of `order` (those always there, empty or not), then the others. */
P.bySection = (defs, where, order, map) => {
  const out = (order || []).map(name => ({ name, defs: [] }));
  for (const d of P.sortDefs(defs, map)) {
    const s = P.sectionOf(d, where);
    let g = out.find(x => x.name.toLowerCase() === s.toLowerCase());
    if (!g) out.push(g = { name: s, defs: [] });
    g.defs.push(d);
  }
  return out;
};
/* A number as a slider says it: by the def's step, with its unit. */
P.numText = (d, v) => {
  if (v == null || !isFinite(+v)) return '-';
  const st = d && d.step > 0 ? d.step : d && typeof d.min === 'number' && typeof d.max === 'number' && d.max - d.min <= 4 ? 0.01 : 1, dec = st >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(st) - 1e-9));
  const u = d && d.unit ? String(d.unit) : '';
  return (+v).toFixed(dec).replace(/^-0(\.0+)?$/, '0$1') + (u ? (/^[%×'°]/.test(u) ? '' : ' ') + u : '');
};
/* a number as a def takes it: inside min … max, on its step (counted from min), no rounding dust */
P.clampDef = (d, v) => {
  v = +v;
  if (!isFinite(v)) return typeof d.def === 'number' ? d.def : typeof d.min === 'number' ? d.min : 0;
  const lo = typeof d.min === 'number' ? d.min : -Infinity, hi = typeof d.max === 'number' ? d.max : Infinity, st = d.step > 0 ? d.step : 0;
  v = Math.min(hi, Math.max(lo, v));
  if (st) { const base = isFinite(lo) ? lo : 0; v = Math.min(hi, base + Math.round((v - base) / st) * st); }
  return Math.round(v * 1e6) / 1e6;
};
P.stepOfDef = d => (d.step > 0 ? d.step : typeof d.min === 'number' && typeof d.max === 'number' && d.max > d.min ? (d.max - d.min) / 100 : 1);
P.sideWidth = (w, room) => Math.round(Math.max(200, Math.min(480, Math.min(isFinite(+w) ? +w : 264, Math.max(200, (room || 1e4) - 300)))));
/* ((1.1.1, round 2) the user: "in note creation mode, the cursor is a pencil, not a + icon") Note Creation mode's cursor:
   a pencil of our own (white, a dark outline: it reads over the dark roll and over notes), its tip at the bottom left —
   the hotspot (PEN_HOT: CSS px of its 24 × 24 box) is that tip, so a note starts where the tip is. dpr: the screen's
   scale — the picture is made that many times bigger and said to be so (image-set's "Nx"): sharp at 125 / 150 / 200 %,
   still 24 CSS px. → { svg (the picture at that scale), css (the cursor's value: the sharp one, a plain one, then the
   + it was, for a browser that takes neither) } */
P.PEN_HOT = [2, 22];
P.pencilSvg = px => {
  const s = Math.max(16, Math.round(+px || 24));
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s + '" viewBox="0 0 24 24">'
    + '<path d="M2 22L3.49 15.71L13.74 5.45A3.4 3.4 0 0 1 18.55 10.26L8.29 20.51Z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/>'
    + '<path d="M3.49 15.71L8.29 20.51M11.26 7.93L16.07 12.74" fill="none" stroke="#111" stroke-width="1.1"/>'
    + '<path d="M2 22L2.59 19.48L4.52 21.41Z" fill="#111" stroke="#111" stroke-width="0.8" stroke-linejoin="round"/>'
    + '</svg>';
};
P.pencilCursor = dpr => {
  const k = Math.max(1, Math.min(4, Math.round((isFinite(+dpr) && +dpr > 0 ? +dpr : 1) * 100) / 100)), px = Math.round(24 * k), hot = P.PEN_HOT.join(' ');
  const url = s => 'url("data:image/svg+xml,' + encodeURIComponent(s) + '")';
  const one = url(P.pencilSvg(24)) + ' ' + hot;
  return { k, px, svg: P.pencilSvg(px), plain: one + ', crosshair', css: (k > 1 ? '-webkit-image-set(' + url(P.pencilSvg(px)) + ' ' + Math.round(px / 24 * 1000) / 1000 + 'x) ' + hot + ', ' : '') + one + ', crosshair' };
};

/* ---- (1.1.5, pitch) RENDERED PITCH, the plain parts (the page's part: "rendered pitch" further down). What a part's
   singer sings, measured from its sound, is kept by song time as pieces: segs = [{ a (the song second of its first
   frame), hop (s a frame), f0: Float32Array (a MIDI note with its cents as decimals; NaN: no pitch there), stale (true:
   something that changes the sound there was edited since it was measured — drawn dimmed until it is measured again) }],
   in order, never overlapping. ---- */
P.rpEnd = s => s.a + s.f0.length * s.hop;
/* the frames of seg s from song second x to y (on its own frames) as a piece of its own (stale: as said, else as s) —
   null when nothing of s lies there */
P.rpPiece = (s, x, y, stale) => {
  const n = s.f0.length, i0 = Math.max(0, Math.min(n, Math.round((x - s.a) / s.hop))), i1 = Math.max(i0, Math.min(n, Math.round((Math.min(y, P.rpEnd(s)) - s.a) / s.hop)));
  return i1 > i0 ? { a: s.a + i0 * s.hop, hop: s.hop, f0: s.f0.slice(i0, i1), stale: stale === undefined ? !!s.stale : !!stale, sig: s.sig } : null; // ((1.1.5, hunt8) sig: the part as it was when that was measured (rpGot)
};
/* a new measure put in: what it covers of the pieces before goes (they keep what lies outside it) → the new list */
P.rpPut = (segs, seg) => {
  const a = seg.a, b = P.rpEnd(seg), out = [];
  for (const s of segs) {
    const e = P.rpEnd(s);
    if (e <= a + 1e-9 || s.a >= b - 1e-9) { out.push(s); continue; }
    if (s.a < a) { const l = P.rpPiece(s, s.a, a); if (l) out.push(l); }
    if (e > b) { const r = P.rpPiece(s, b, e); if (r) out.push(r); }
  }
  out.push(seg);
  return out.sort((p, q) => p.a - q.a);
};
/* [a, b) made stale (b may be Infinity: to the end) → the new list (a piece across a or b is split there) */
P.rpStale = (segs, a, b) => {
  const out = [];
  for (const s of segs) {
    const e = P.rpEnd(s);
    if (s.stale || e <= a || s.a >= b) { out.push(s); continue; }
    if (s.a < a) out.push(P.rpPiece(s, s.a, a));
    out.push(P.rpPiece(s, Math.max(a, s.a), Math.min(b, e), true));
    if (e > b) out.push(P.rpPiece(s, b, e));
  }
  return out.filter(Boolean);
};
/* what of [a, b) is not measured as it sounds now — never measured, or stale → [[x, y] …] in order (pieces nearer
   than `join` s to each other are one) */
P.rpGaps = (segs, a, b, join) => {
  const out = [], j = join > 0 ? join : 0;
  const put = (x, y) => { if (!(y > x)) return; const l = out[out.length - 1]; if (l && x - l[1] <= j) l[1] = Math.max(l[1], y); else out.push([x, y]); };
  let at = a;
  for (const s of segs) {
    if (s.stale) continue;
    const e = P.rpEnd(s);
    if (e <= at) continue;
    if (s.a >= b) break;
    if (s.a > at + 1e-6) put(at, Math.min(s.a, b));
    at = Math.max(at, e);
    if (at >= b) break;
  }
  if (at < b) put(at, b);
  return out;
};
/* spans [[a, b] …] (song s, in order) joined where they are nearer than gap */
P.rpJoin = (l, gap) => { const out = []; for (const s of l.slice().sort((p, q) => p[0] - q[0])) { const z = out[out.length - 1]; if (z && s[0] - z[1] <= (gap || 0)) z[1] = Math.max(z[1], s[1]); else out.push([s[0], s[1]]); } return out; };
/* What a part's sound depends on, kept to be held against the part after an edit: its notes (by id: where they are and
   what they say), its lanes' points (copied: the core changes a lane in place), its tempo. */
P.rpNoteSig = n => n.on + '|' + n.dur + '|' + n.key + '|' + (n.lyric == null ? '' : n.lyric) + '|' + (n.phon == null ? '' : n.phon) + '|' + (n.vib ? JSON.stringify(n.vib) : '') + '|' + (n.attrs && typeof n.attrs === 'object' && Object.keys(n.attrs).length ? JSON.stringify(n.attrs) : '');
/* ((1.1.5, hunt8) the notes of a part its singer does not sing → a Set of their ids: muted ones (Ctrl+M) and those of a
   MUTED NOTE GROUP (the Arrangement's mute: a Studio 2 group, VOCALOID7's part — core: MAPVocalEdit, its groupSpans says
   which notes are a group's). A group muted changed none of its notes, so its rendered pitch stayed drawn as sung over
   notes the singer had stopped singing; and a silent stretch where the part "had notes" was asked again and again. */
/* ((1.1.5, wf-rp) … and (over: [[from, to] …] ticks — where the part is not sung at all: VOCALOID7's later part of the same
   track over it, vefmt-v7.js unsungOf) the notes that START there: the real VOCALOID7 sings only the later part where two
   overlap (round 9 #7: the earlier part's notes there were drawn — and their line asked for — as sung) */
/* ((1.1.5, wf-int) … its TRACK muted or turned off (off: as its singer holds it NOW — the open part's session keeps the extra
   it was read with, and nothing brings that up to date; else the part's own extra.trackOff, else extra.muted). The part's
   own mute is its group's (below): the session's group as the Arrangement has it. extra.muted said both — read once: a
   part opened muted and unmuted in the Arrangement (Unmute Group: VOCALOID7 sings it) stayed "silent" for good, never
   measured nor drawn; a track muted or unmuted in VOCALOID7's own window after the part was opened was never seen. */
P.rpSilent = (part, core, over, off) => {
  const out = new Set(), ns = part && Array.isArray(part.notes) ? part.notes : [], ex = part && part.extra && typeof part.extra === 'object' ? part.extra : null;
  const whole = typeof off === 'boolean' ? off : ex && typeof ex.trackOff === 'boolean' ? ex.trackOff : !!(ex && ex.muted === true);
  if (whole) { for (const n of ns) if (n) out.add(String(n.id)); return out; } // ((1.1.5, wf-rp) a part its singer holds as muted — a VOCALOID7 track muted or turned off in its own window (vefmt-v7.js extra.muted): none of it sung. vocalpipe.js pitch leaves it out of the others' measures, so muting it there changed what they were measured as, and the part itself was asked for its silence
  for (const n of ns) if (n && P.isMuted(n)) out.add(String(n.id));
  if (Array.isArray(part && part.groups) && part.groups.some(g => g && g.mute) && core && typeof core.groupSpans === 'function') {
    try { for (const s of core.groupSpans(part)) if (s && s.g && s.g.mute) for (const n of s.notes || []) if (n) out.add(String(n.id)); } catch (e) {}
  }
  if (Array.isArray(over) && over.length) for (const n of ns) if (n && P.rpUnder(over, n.on) >= 0) out.add(String(n.id));
  return out;
};
/* ((1.1.5, wf-rp) the place in over ([[from, to] …], in order) whose stretch holds tick t — -1: none */
P.rpUnder = (over, t) => { for (let i = 0; i < over.length; i++) if (t >= over[i][0] && t < over[i][1]) return i; return -1; };
/* ((1.1.5, wf-rp) where a note of the part that starts before such a stretch stops being sung: the start of the first one
   it runs into (ticks), else its own end */
P.rpSungTo = (over, n) => { let e = n.on + n.dur; if (Array.isArray(over)) for (const w of over) if (w[0] > n.on && w[0] < e) e = w[0]; return e; };
/* ((1.1.5, wf-rp) LANES THAT DO NOT CHANGE THE PITCH a singer sings (round 9 #8: an edit of one — a breathiness lane — made
   the line there stale, and VOCALOID7 / VoiSona, answering at once with the same sound, were asked RP_TRIES times, about
   1.2 s, before it was drawn again): left out of what a part's sound is held to here, so such an edit leaves the line as
   it is. Only the ones that change the tone of the voice and nothing of its pitch or timing; left in (they may): every
   pitch lane and vibrato, VOCALOID7's Portamento Timing, Expression, Attack, Growl (rough: a tracker's octave errors),
   Cross Synthesis and Dynamics, VoiSona's and Synthesizer V's Loudness (a voice drawn quiet goes under the tracker's
   silence), Synthesizer V's Voicing (none: no pitch to hear), Tension and its vocal modes. Unverified by measuring:
   taken from what each lane is. */
P.RP_QUIET = {
  vocaloid: ['breathiness', 'air', 's5Air', 'character', 's5Character', 'brightness', 'clearness', 'exciter'], // (BRE, AIR, CHA, BRI, CLR, EXT)
  voisona: ['Husky', 'Alpha'], // (Breathiness (HUS), Gender (ALP))
  synthv: ['breathiness', 'gender', 'toneShift', 'mouthOpening'],
  synthv1: ['breathiness', 'gender', 'toneShift', 'mouthOpening'],
};
P.rpQuiet = (part, id) => { const L = part && P.RP_QUIET[part.kind]; return !!L && L.includes(id); };
/* ((1.1.5, wf-rp) … and the VOICE SETTINGS of that kind (the Voice panel's, for a whole track — the format's voiceParams):
   one of them set took out every line of the singer (its 'params'), each asked again. VOCALOID7's style and its effects:
   none (not known to leave the pitch alone). Unverified by measuring, as P.RP_QUIET. ids: the settings set → true when
   every one of them is such a setting */
P.RP_QUIET_VOICE = {
  voisona: ['GlobalHusky', 'GlobalAlpha'],
  synthv: ['breathiness', 'gender', 'toneShift'],
  synthv1: ['breathiness', 'gender', 'toneShift'],
};
P.rpQuietVoice = (kind, ids) => { const L = P.RP_QUIET_VOICE[kind]; return !!L && Array.isArray(ids) && ids.length > 0 && ids.every(i => L.includes(i)); };
/* ((1.1.5, wf-rp) a light P.rpSnap: only where its notes sound (what P.rpSounding reads: on, dur, off, to) and its time —
   for a part that has no line of its own (rpSeen: looked at each time its singer holds another state) */
P.rpSpans = (part, core, over) => {
  const notes = new Map(), off = P.rpSilent(part, core === undefined ? VE() : core, over);
  for (const n of (part && part.notes) || []) if (n) { const id = String(n.id), x = { on: +n.on || 0, dur: +n.dur || 0 }; if (off.has(id)) x.off = true; else if (over && over.length) { const to = P.rpSungTo(over, n); if (to < n.on + n.dur) x.to = to; } notes.set(id, x); }
  return { tpq: part && part.tpq > 0 ? part.tpq : 480, tempo: (part && Array.isArray(part.tempo) ? part.tempo : []).filter(t => t && t.bpm > 0).map(t => ({ tick: +t.tick || 0, bpm: +t.bpm })).sort((x, y) => x.tick - y.tick), notes, lanes: {} };
};
P.rpSnap = (part, core, over, toff) => { // ((1.1.5, wf-int) toff: its track muted or off as its singer holds it now (P.rpSilent's off)
  const notes = new Map(), lanes = {}, lane = a => { const f = new Float64Array(a.length * 2); a.forEach((p, i) => { f[2 * i] = p && isFinite(+p[0]) ? +p[0] : NaN; f[2 * i + 1] = p && p[1] != null && isFinite(+p[1]) ? +p[1] : NaN; }); return f; };
  const off = P.rpSilent(part, core === undefined ? VE() : core, over, toff); // ((1.1.5, hunt8) a note silent now (its group muted) is a changed note ((1.1.5, wf-rp) — and one under a later part (over))
  for (const n of (part && part.notes) || []) if (n) { const id = String(n.id), to = over && over.length ? P.rpSungTo(over, n) : Infinity, x = { on: +n.on || 0, dur: +n.dur || 0, sig: P.rpNoteSig(n) + (off.has(id) ? '|silent' : to < n.on + n.dur ? '|to' + to : '') }; if (off.has(id)) x.off = true; else if (to < n.on + n.dur) x.to = to; notes.set(id, x); } // ((1.1.5, wf-rp) off: not sung; to: sung only up to a later part (P.rpSounding)
  if (part && Array.isArray(part.pitch)) lanes.pitch = lane(part.pitch);
  for (const k of Object.keys((part && part.params) || {})) if (Array.isArray(part.params[k]) && !P.rpQuiet(part, k)) lanes['p:' + k] = lane(part.params[k]); // ((1.1.5, wf-rp) not a lane that changes no pitch (P.RP_QUIET)
  return { tpq: part && part.tpq > 0 ? part.tpq : 480, tempo: (part && Array.isArray(part.tempo) ? part.tempo : []).filter(t => t && t.bpm > 0).map(t => ({ tick: +t.tick || 0, bpm: +t.bpm })).sort((x, y) => x.tick - y.tick), notes, lanes };
};
/* Where the sound of a part may have changed from snapshot A to snapshot B (song s): [[a, b] …] (b may be Infinity), in
   order. A note's place before and after; a lane's points that differ, from the point before them to the point after
   (none: from the start / to the end — a lane's value holds there); a tempo from where the two differ on, to the end.
   Then each is widened by pad and to every phrase (notes nearer than gap s to each other, before or after the edit) it
   touches: a singer's own pitch for a note follows the notes around it. */
/* ((1.1.5, hunt7) where the TIME of a part goes otherwise from snapshot A to B (its tempo): the song second from which
   its notes are at other seconds (Infinity: nowhere) */
P.rpTimeFrom = (A, B) => {
  let from = A.tpq !== B.tpq ? 0 : Infinity;
  if (from > 0) {
    const n = Math.max(A.tempo.length, B.tempo.length);
    for (let i = 0; i < n; i++) { const x = A.tempo[i], y = B.tempo[i]; if (!x || !y || x.tick !== y.tick || x.bpm !== y.bpm) { from = Math.min(x ? x.tick : Infinity, y ? y.tick : Infinity); break; } }
  }
  return from < Infinity ? Math.max(0, Math.min(P.secOf(A, from), P.secOf(B, from))) : Infinity;
};
/* ((1.1.5, hunt7) the pieces before song second t only (one across t cut there) */
P.rpCut = (segs, t) => segs.map(s => (P.rpEnd(s) <= t ? s : s.a < t ? P.rpPiece(s, s.a, t) : null)).filter(Boolean);
P.rpChanged = (A, B, o) => {
  o = o || {};
  // ((1.1.5, hunt8) o.content: the notes known by what they are, not by their ids — two READS of a singer's part (rpTimes):
  // a format's note id is its place (its track's, in Studio 2's), and a track before it deleted gave every note another
  if (o.content) { const by = S => { const m = new Map(), n = new Map(); for (const x of S.notes.values()) { const k = n.get(x.sig) || 0; n.set(x.sig, k + 1); m.set(x.sig + '#' + k, x); } return Object.assign({}, S, { notes: m }); }; A = by(A); B = by(B); }
  const pad = o.pad != null ? +o.pad : 0.3, gap = o.gap != null ? +o.gap : 0.5;
  const sA = t => P.secOf(A, t), sB = t => P.secOf(B, t), raw = [];
  const tf = P.rpTimeFrom(A, B);
  if (tf < Infinity) raw.push([tf, Infinity]);
  for (const [id, x] of A.notes) { const y = B.notes.get(id); if (!y || y.sig !== x.sig) raw.push([sA(x.on), sA(x.on + x.dur)]); }
  for (const [id, y] of B.notes) { const x = A.notes.get(id); if (!x || x.sig !== y.sig) raw.push([sB(y.on), sB(y.on + y.dur)]); }
  const same = (p, i, q, j) => (p[i] === q[j] || (p[i] !== p[i] && q[j] !== q[j])) && (p[i + 1] === q[j + 1] || (p[i + 1] !== p[i + 1] && q[j + 1] !== q[j + 1]));
  for (const k of new Set([...Object.keys(A.lanes), ...Object.keys(B.lanes)])) {
    const p = A.lanes[k] || new Float64Array(0), q = B.lanes[k] || new Float64Array(0), np = p.length / 2, nq = q.length / 2;
    let s = 0;
    while (s < np && s < nq && same(p, 2 * s, q, 2 * s)) s++;
    if (s === np && s === nq) continue;
    let e = 0;
    while (e < np - s && e < nq - s && same(p, 2 * (np - 1 - e), q, 2 * (nq - 1 - e))) e++;
    // (the first point that differs, in either; the one before it held the value up to there — from it; the same after)
    const t0 = s > 0 ? Math.min(p[2 * (s - 1)], q[2 * (s - 1)]) : 0;
    const t1 = e > 0 ? Math.max(p[2 * (np - e)], q[2 * (nq - e)]) : Infinity;
    raw.push([Math.min(sA(t0), sB(t0)), t1 === Infinity ? Infinity : Math.max(sA(t1), sB(t1))]);
  }
  if (!raw.length) return [];
  // the phrases, before and after
  const phr = [];
  for (const [S, sec] of [[A, sA], [B, sB]]) for (const x of S.notes.values()) if (x.dur > 0) phr.push([sec(x.on), sec(x.on + x.dur)]);
  const P2 = P.rpJoin(phr, gap), out = [];
  for (const w of P.rpJoin(raw.map(r => [r[0] - pad, r[1] + pad]), 0)) {
    let a = w[0], b = w[1];
    for (const f of P2) if (f[1] >= a && f[0] <= b) { a = Math.min(a, f[0] - pad); b = Math.max(b, f[1] + pad); }
    out.push([Math.max(0, a), b]);
  }
  return P.rpJoin(out, 0);
};
/* ((1.1.5, wf-rp) where a part SOUNDS at other times from snapshot A to B — notes come, gone, moved, made longer or shorter,
   gone silent or sung again (by what they are, not their ids) — not their words, keys or lanes: what the OTHER parts on its
   output were measured as changes only there (round 9 #6 — under its notes they are left out anyway, vocalpipe.js pitch)
   → [[from, to] …] song s, widened by pad, joined */
P.rpSounding = (A, B, pad) => {
  const p = pad != null ? +pad : 0.3, raw = [];
  const sp = S => { const m = new Map(); for (const x of S.notes.values()) { if (x.off || !(x.dur > 0)) continue; const k = x.on + ':' + (x.to != null ? x.to : x.on + x.dur); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const a = sp(A), b = sp(B);
  const diff = (X, Y, S) => { for (const [k, n] of X) if ((Y.get(k) || 0) < n) { const t = k.split(':').map(Number); raw.push([Math.max(0, P.secOf(S, t[0]) - p), P.secOf(S, t[1]) + p]); } };
  diff(a, b, A); diff(b, a, B);
  return P.rpJoin(raw, 0);
};
/* how much of where the part has notes in [a, b) (spans: its notes in song s, merged) has a pitch in seg — 0 … 1; 1
   where it has none there */
P.rpCover = (seg, spans, a, b) => {
  let want = 0, got = 0;
  for (const s of spans) {
    const x = Math.max(a, s[0], seg.a), y = Math.min(b, s[1], P.rpEnd(seg));
    if (!(y > x)) continue;
    const i0 = Math.max(0, Math.round((x - seg.a) / seg.hop)), i1 = Math.min(seg.f0.length, Math.round((y - seg.a) / seg.hop));
    for (let i = i0; i < i1; i++) { want++; if (seg.f0[i] === seg.f0[i]) got++; }
  }
  return want ? got / want : 1;
};
/* ((1.1.5, hunt7) Does a measure follow the notes it was asked for (ns: [from, to, key, drawn] song s)? Not where it has
   a voice well away from every note (over 0.25 s from any, more than 0.1 s of it), nor where a note's middle (its
   first and last 50 ms left out; one with a pitch drawn on it left out) is sung more than 2.5 semitones off its key
   (the median of its voiced frames, 5 at least): that is another note's sound — the one there before an edit. */
/* ((1.1.5, hunt8) … made for what real singers do (round 7 #7: the stand-in's notes were exact): the sound RINGING ON after
   a note — an effect on the track (a reverb: the host measures the chain's own pair, its effects too) or a long release
   — is no stray voice: going on from the note's own sound with no break (0.1 s), within RP_TAIL s after it and within
   RP_TAIL_K semitones of its key; a
   note's middle is its middle half or so — its first quarter (a scoop, the slide from the note before: an octave's leap
   takes a real singer 100 ms and more) and its last tenth (the slide on) left out, 50 ms at least; the median of how far
   it is sung from its key (a vibrato of ±2 semitones is 1.4 there) more than 2.5 semitones: another note's sound. */
const RP_TAIL = 2, RP_TAIL_K = 1.5;
P.rpFollows = (seg, ns, a, b) => {
  const f = seg.f0, n = f.length, hop = seg.hop, near = 0.25;
  if (!n) return true;
  const L = ns.slice().sort((x, y) => x[0] - y[0]);
  let stray = 0, j = 0, lastOk = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = f[i]; if (v !== v) continue;
    const t = seg.a + i * hop;
    if (t < a || t >= b) continue;
    while (j < L.length && L[j][1] + near < t) j++;
    let ok = false;
    for (let k = Math.max(0, j - 2); k < L.length && L[k][0] - near <= t; k++) if (t >= L[k][0] - near && t <= L[k][1] + near) { ok = true; break; }
    if (!ok && j > 0 && t - lastOk <= 0.1) { const p = L[j - 1]; if (t - p[1] <= RP_TAIL && Math.abs(v - p[2]) <= RP_TAIL_K) ok = true; } // ((1.1.5, hunt8) ringing on after the note before — without a break: a voice there after a silence is another note's (one moved away)
    if (ok) lastOk = t; else stray++;
  }
  if (stray * hop > 0.1) return false;
  for (const [x, y, key, drawn] of L) {
    if (drawn || y - x < 0.2) continue;
    const len = y - x, i0 = Math.max(0, Math.ceil((Math.max(x + Math.max(0.05, 0.25 * len), a) - seg.a) / hop)), i1 = Math.min(n, Math.floor((Math.min(y - Math.max(0.05, 0.1 * len), b) - seg.a) / hop)); // ((1.1.5, hunt8) its middle: see above
    const d = [];
    for (let i = i0; i < i1; i++) if (f[i] === f[i]) d.push(Math.abs(f[i] - key));
    if (d.length < 5) continue;
    d.sort((p, q) => p - q);
    if (d[d.length >> 1] > 2.5) return false;
  }
  return true;
};
/* ((1.1.5, hunt8) THE GUARD — the user (dev, a screenshot: Studio 2, a high note with vibrato): "sometimes, the pitch lines
   go down a lot at the end of notes, and not in the plugin and the behavior of pitch lines gets worse the higher it
   goes". A pitch tracker's own errors (an octave or more under a high voice, a note's breath or release taken for a
   pitch) are no pitch a singer sings: a measured frame more than RP_OCT semitones from every note sounding within
   RP_NEAR s of it (ns: rpKeys' [from, to, key, drawn] — one with a pitch drawn on it, or rapped, holds no key: a frame
   near it stays) is left out (a gap) — and so is a frame with no note that near; then any voiced piece shorter than
   RP_ISLAND s (a short wrong island). → a new seg (its own f0); the drawing breaks the line where two frames side by
   side are more than RP_JUMP semitones apart (rpLine: never a vertical drop). */
const RP_OCT = 12, RP_NEAR = 0.15, RP_ISLAND = 0.03, RP_JUMP = 3;
P.rpGuard = (seg, ns, open) => { // ((1.1.15) open: more of it is to come, or was there before: a voiced piece at either end is no short island
  const f = Float32Array.from(seg.f0), n = f.length, hop = seg.hop, L = (Array.isArray(ns) ? ns : []).slice().sort((x, y) => x[0] - y[0]);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const v = f[i]; if (v !== v) continue;
    const t = seg.a + i * hop;
    while (j < L.length && L[j][1] + RP_NEAR < t) j++;
    let keep = false;
    for (let k = Math.max(0, j - 2); k < L.length && L[k][0] - RP_NEAR <= t; k++) { const x = L[k]; if (t < x[0] - RP_NEAR || t > x[1] + RP_NEAR) continue; if (x[3] || Math.abs(v - x[2]) <= RP_OCT) { keep = true; break; } }
    if (!keep) f[i] = NaN;
  }
  for (let i = 0, s = -1; i <= n; i++) {
    const on = i < n && f[i] === f[i];
    if (on && s < 0) s = i;
    else if (!on && s >= 0) { if ((i - s) * hop < RP_ISLAND - 1e-9 && !(open && (s === 0 || i === n))) for (let k = s; k < i; k++) f[k] = NaN; s = -1; }
  }
  return Object.assign({}, seg, { f0: f });
};
/* ((1.1.5, hunt8) Is the answer seg, where the line was stale (old: the stale pieces asked over — what was sung there
   before the edit), the SAME sound as before? (a singer that says nothing of when it has rendered — VOCALOID7, VoiSona —
   answering before it made the new sound.) Same: 20 frames at least voiced in both, 98% of them within 1 cent. */
/* ((1.1.5, hunt8) the part as a snapshot says it is (its notes, lanes, tempo), as one number — what a measure was taken
   under (seg.sig): an answer the same as a line measured under ANOTHER state of the part is the old sound; the same as
   one measured under THIS state (an Undo, a mute taken back) is simply the sound again */
P.rpHash = snap => {
  if (!snap) return 0;
  let h = 2166136261;
  const mix = str => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } };
  mix([...snap.notes.values()].map(x => x.sig).sort().join('\u0001'));
  for (const k of Object.keys(snap.lanes || {}).sort()) { mix(k); const L = snap.lanes[k]; for (let i = 0; i < L.length; i++) mix(String(L[i])); }
  mix(JSON.stringify(snap.tempo || []));
  return h >>> 0;
};
P.rpSame = (seg, old) => {
  let n = 0, same = 0;
  for (const o of old) {
    const a = Math.max(seg.a, o.a), b = Math.min(P.rpEnd(seg), P.rpEnd(o));
    for (let t = a; t < b - 1e-9; t += seg.hop) {
      const i = Math.round((t - seg.a) / seg.hop), j = Math.round((t - o.a) / o.hop);
      if (i < 0 || i >= seg.f0.length || j < 0 || j >= o.f0.length) continue;
      const x = seg.f0[i], y = o.f0[j];
      if (x !== x || y !== y) continue;
      n++; if (Math.abs(x - y) <= 0.01) same++;
    }
  }
  return n >= 20 && same >= 0.98 * n;
};
/* ((1.1.15) THE LINE AS THE SONG PLAYS. The host says the pitch of what a singer sings a few frames at a time, as it sings
   (vocalpipe.js on('pitch')): they go into ONE piece that grows - C.live = { seg, raw, buf, n, g (its first frame on the
   song's grid), hop, run, quiet } - and only where nothing is measured as it sounds now (a stretch measured before is left
   as it is: its line stands still). A run of the host's (m.run: from one start, jump or loop to the next) is a piece at
   least; so is what lies between two stretches measured before. f0: NaN no pitch, -1 no sound at all, -2 not to be taken
   (o.skip did that). No sound for RP_HOLE s and more well inside a note is no measure of that note: a singer that had not
   made it yet - a hole, measured another time; shorter, it is a gap (the stop of a consonant).
   o: { notes: spans with notes (song s, merged, in order), keys (a, b) -> the notes near there for the guard, sig }
   -> 0 nothing changed, 1 the piece grew or was put right in place, 2 the list of pieces is another */
const RP_HOLE = 0.2, RP_UNDER = 0.1;
/* how far ahead of the playhead the host tells it (l: this word's end, from the playhead): the stream's own start and the time
   until it is heard - a Speaker delay, AirPlay, Bluetooth: seconds. In one run it grows by a little a word (the last word of the
   run before a jump far back is no measure of it). rpEndAt: the end of a line told to song second e, with the playhead at now */
P.rpLead = (was, l, same) => (same ? Math.min(Math.max(0, was || 0) + 0.15, l) : Math.min(6, l));
P.rpEndAt = (e, now, lead) => (now < e && now > e - Math.max(0.4, Math.min(6, lead || 0) + 0.3) ? now : e);
P.rpFlow = (C, m, o) => {
  const hop = m.hop, g = Math.round(m.from / hop), n = m.f0.length, f = m.f0, before = C.segs;
  let L = C.live || null, low = Infinity, out = 0;
  if (L && (L.run !== m.run || g + n <= L.g || Math.abs(L.hop - hop) > 1e-9 || L.seg.stale || !C.segs.includes(L.seg))) L = null; // (a jump; an edit cut the piece: what is left of it stays)
  const gaps = P.rpGaps(C.segs, g * hop - hop / 2, (g + n) * hop, 0), free = t => { for (const x of gaps) if (t >= x[0] - hop / 2 && t < x[1] - hop / 2) return true; return false; };
  const under = t => { for (const x of o.notes || []) { if (x[0] > t) return false; if (t >= x[0] + RP_UNDER && t < x[1] - RP_UNDER) return true; } return false; };
  const put = () => { // (what came since the last time: guarded, and in the piece)
    if (!L || low === Infinity) return;
    let d = Math.max(0, Math.min(low, L.n) - 6), k = 0;
    while (d > 0 && k++ < 6 && L.raw[d - 1] > 0) d--; // (a voiced piece seen from its start, or at least so far that it is no island)
    const r = new Float32Array(L.n - d);
    for (let i = 0; i < r.length; i++) { const v = L.raw[d + i]; r[i] = v > 0 ? v : NaN; }
    const q = P.rpGuard({ a: (L.g + d) * hop, hop, f0: r }, o.keys ? o.keys((L.g + d) * hop, (L.g + L.n) * hop) : [], true);
    L.buf.set(q.f0, d); L.seg.f0 = L.buf.subarray(0, L.n); low = Infinity; out = Math.max(out, 1);
  };
  const cut = k => { L.n -= k; L.seg.f0 = L.buf.subarray(0, L.n); if (L.n <= 0) C.segs = C.segs.filter(s => s !== L.seg); }; // (its last k frames were no measure)
  for (let i = 0; i < n; i++) {
    const q = g + i, v = f[i];
    if (L && q < L.g + L.n) { if (q >= L.g && v !== -2) { L.raw[q - L.g] = v; low = Math.min(low, q - L.g); } continue; } // (told again: the line's last word on it)
    if (v === -2 || !free(q * hop) || (L && q > L.g + L.n)) { put(); L = null; if (v === -2 || !free(q * hop)) continue; }
    const hush = v === -1 && under(q * hop);
    if (!L) {
      if (hush) continue; // (nothing begins with a note not heard)
      const cap = 1024;
      L = { seg: { a: q * hop, hop, f0: new Float32Array(1).fill(NaN), stale: false, sig: o.sig }, raw: new Float32Array(cap), buf: new Float32Array(cap), n: 0, g: q, hop, run: m.run, quiet: 0 };
      C.segs = P.rpPut(C.segs, L.seg);
    } else if (L.n === L.raw.length) for (const k of ['raw', 'buf']) { const x = new Float32Array(2 * L.n); x.set(L[k]); L[k] = x; }
    L.raw[L.n] = v; L.buf[L.n] = NaN; low = Math.min(low, L.n); L.n++;
    L.quiet = hush ? L.quiet + 1 : 0;
    if (L.quiet * hop >= RP_HOLE - 1e-9) { put(); cut(L.quiet); L = null; out = 2; }
  }
  put();
  // (pieces of before the edit under it: gone as it grows over them, as with any measure)
  if (L && C.segs.some(s => s !== L.seg && s.a < P.rpEnd(L.seg) - 1e-9 && P.rpEnd(s) > L.seg.a + 1e-9)) C.segs = P.rpPut(C.segs.filter(s => s !== L.seg), L.seg);
  C.live = L;
  if (C.segs !== before) out = 2;
  return out;
};
/* ((1.1.15) spans (merged, in order) without those of `less` -> a new list */
P.rpLess = (spans, less) => { let l = spans.map(s => [s[0], s[1]]); for (const w of less) { const o = []; for (const s of l) { if (w[1] <= s[0] || w[0] >= s[1]) { o.push(s); continue; } if (w[0] > s[0] + 1e-6) o.push([s[0], w[0]]); if (w[1] < s[1] - 1e-6) o.push([w[1], s[1]]); } l = o; } return l; };
/* What to measure next: where the part has notes (spans, merged; widened by o.pad) in the view [va, vb] — else in the
   wider view [wa, wb] — that is not measured as it sounds now (rpGaps; pieces shorter than o.min left out, nearer than
   o.join joined), the first of them, at most o.most s long → [from, to] or null */
P.rpAsk = (segs, spans, view, wide, o) => {
  o = o || {};
  const pad = o.pad != null ? o.pad : 0.3, min = o.min != null ? o.min : 0.06, join = o.join != null ? o.join : 1.5, most = o.most > 0 ? o.most : 30;
  const want = P.rpJoin(spans.map(s => [Math.max(0, s[0] - pad), s[1] + pad]), 0);
  for (const [a, b] of [view, wide]) {
    if (!(b > a)) continue;
    const L = [];
    for (const w of want) { const x = Math.max(a, w[0]), y = Math.min(b, w[1]); if (y > x) for (const g of P.rpGaps(segs, x, y, 0)) if (g[1] - g[0] >= min) L.push(g); }
    const J = P.rpJoin(L, join);
    if (J.length) return [J[0][0], Math.min(J[0][1], J[0][0] + most)];
  }
  return null;
};

/* ===================================================================== the page ==================================== */
const E = {
  lanesOff: [], // ((1.1.15) the lanes a low window closed: lanesFit
  // (1.0.29, side panels) open: the side panel shown (its id) · w: the column's width (CSS px) · shut: the sections folded · prefs: the editor's own preferences (the Settings panel)
  side: { open: null, w: 264, shut: {}, geo: null, prefs: { snapPlayhead: true, defaultLyric: 'la', gaps: true, follow: true, portrait: true, portraitAlpha: 32, rendPitch: true } }, // ((1.1.1, roll) follow: the view follows the playhead while the song plays; ((1.1.1, round 2) portrait: the singer's portrait shown in the roll, portraitAlpha: how strongly (%) — Settings → Portrait; ((1.1.5, pitch) rendPitch: Show Rendered Pitch — the pitch the singer sings, measured ("rendered pitch" below), on by default and kept
  // ((1.1.1, roll) the VIEW (MAPVocalUI.view): vs — the score second at the roll's left edge (null: bar 1 when the
  // next frame comes), vsGoal — where a wheel's or a reveal's smooth scroll is going, awWas — the roll's width last
  // frame (a wider roll keeps the zoom: more of the song shows), lastNow — the playhead last frame (a jump of it is
  // brought into sight), vfree — the view was moved by hand while the song plays (no page turning until the playhead
  // is in sight again), peek — the mouse over the ruler (the playhead's dim preview), qpx — the zoom kept for next
  // time (CSS px a quarter note; 0: none yet — bars 1 to 3 across), vEm — the view last told (on('view'))
  vs: null, vsGoal: null, awWas: null, lastNow: null, vfree: false, peek: null, qpx: 0, vEm: '', wasPlaying: false,
  // ((1.1.1, roll) Scale Mode for each part (Studio 2: a scale for each note group): scales — the part's (by its strip
  // choice) → { tonic, mode }; scaleLast — the one set last (a part with none of its own takes it)
  scales: new Map(), scaleLast: { tonic: 0, mode: 'Major' },
  on: false, H: null, session: null, part: null, t: null, kind: '', pipe: false, score: null,
  st: null, baseDue: false, showV: null, made: null, holdWords: '', // ((1.1.5, solid round 2) the roll shows every track: see showAll; holdWords: the status while the editing holds still for something else than a voice (Delete Track)
  tool: 'select', snap: '1/16', sel: new Set(), drag: null, hover: null, clip: null,
  rowPx: 18, top: null, secs: null, full: null, G: null, seen: 0, lyric: null, status: '', opening: 0,
  tools: new Map(), panels: [], subs: {}, el: {}, heads: [], stripOff: false, // ((1.1.1, studio look) heads: registerHead's sections over the toolbar; stripOff: setStrip(false))
  anchor: null, cmds: new Map(), hint: null, menu: null, flash: null, lastEmpty: null, playFrom: 0, // (1.0.29, sv2 input)
  choice: null, targetId: null, track: null, hold: 0, entering: false, switching: false, rowsWas: null, pics: new Map(), others: null,
  // ((1.1.5, solid) switching: want — the part asked for while another was opening (the LAST one asked wins: opened
  // right after); wait — a singer's part is being opened while the one edited stays drawn, still (nothing is edited)
  want: null, wait: 0,
  // ((1.1.5, solid) Delete Track: tstep — the score's part deleted just now (undone by the next Undo), tredo — … undone
  // (Redo deletes it again); either goes with the next edit: the editor's undo is the edited part's otherwise
  tstep: null, tredo: null, fresh: null,
  // (1.0.29, sv2 look) the magnet (Snap Mode), the view switches, Scale Mode's key, the ruler and the band over the rows
  snapOn: true, view: { pitch: true, others: true, scale: false }, scale: { tonic: 0, mode: 'Major' }, head: null,
};
const TB_H = 38, ST_H = 34; // (the toolbar, the part strip under it)
// ((tlq-look) the Studio layout's TuneLab Q look (studio-tlq-look.js) while it is on: its own toolbar and ruler heights,
// and a side bar at the left where panels registered with side: 'left' go — else null: everything as ever)
const TLQ = () => (typeof window !== 'undefined' && window.MAPTlqLook && window.MAPTlqLook.on ? window.MAPTlqLook : null);
const tbH = () => { const t = TLQ(); return t ? t.barH : TB_H; };
const leftOf = p => !!p.side && !!(TLQ() && TLQ().left); // ((1.1.15, tlq one bar) the user's "the current editor still has 2 sidebars": with the look on, EVERY side panel is in the one side bar at the left, as TuneLab Q has it
/* ((1.1.1, studio look) Over the toolbar, the sections other files register (registerHead: the menu bar and the
   transport of vocaltop.js, the Arrangement of vocalarrange.js), as in Studio 2: from the top, the "wide" ones across the
   whole editor (the side column starts under them), then the others across the roll's width only (left of the side
   column), then the toolbar and the part strip. CSS px; a head's height may change at any time (it is asked each frame). */
const headH = (h, room, all, rest) => { if (!h || (h.def.shown && !h.def.shown())) return 0; let v = 0; try { v = typeof h.def.height === 'function' ? +h.def.height(room, all == null ? room : all, E.tick, rest == null ? room : rest) : +h.def.height; } catch (e) { v = 0; } return isFinite(v) && v > 0 ? Math.round(v) : 0; };
/* ((1.1.1, round 3) each head is asked with the room LEFT by the heads above it (in their order), not the editor's whole
   height: the Arrangement keeps the roll its 240 px under the menu bar and the transport too — asked with the whole
   height, in a short editor the roll got 70 px less than that (a strip of rows under the toolbar) → [[head, its height]] */
/* ((1.1.15) def.fixed: a head whose height goes by the editor's whole room (height's second argument), never by what a
   stretchy one above it leaves: the tool cards folded, then went, as the Arrangement was dragged taller. Their room is
   taken off what the others are asked with */
const headsOf = room => {
  const fx = new Map(), out = []; let left = room, later = 0, over = 0; // (over: what those have still to glide to their end, def.rest)
  for (const h of E.heads) if (h.def.fixed) { const v = headH(h, room, room); fx.set(h, v); later += v; if (h.def.rest) over += h.def.rest(room) - v; }
  for (const h of E.heads) { let v; if (fx.has(h)) { v = fx.get(h); later -= v; } else v = headH(h, left - later, room, left - later - over); out.push([h, v]); left -= v; }
  return out;
};
const wideH = room => headsOf(room).reduce((a, x) => a + (x[0].def.wide ? x[1] : 0), 0);
const headsH = room => headsOf(room).reduce((a, x) => a + x[1], 0);
/* ((1.1.15) the user's "make it so you can adjust where each panel is, like in studio 2 and tunelabq, where you can move the
   sidebar, main tab, etc to different sides": a head (the Arrangement, the playback controls) sits over the notes or, its
   spot 1, under them, over the status bar; a panel of the bottom (the parameters, the phonemes) under the notes or, its
   spot 1, over them, between the toolbar and the ruler. The order turns with them: what is nearest to the notes stays so.
   In between (0 … 1, 220 ms) it glides from one to the other, over the notes, and gives its room up on one side as it
   takes it on the other. studio-dock.js moves them and keeps where they are; def.with: a head that goes where another goes */
const SPOTS = new Map(); // id → { to, from, t0 }
function spotK(id, t) {
  const s = TLQ() ? SPOTS.get(id) : null;
  if (!s) return 0;
  const u = s.t0 ? Math.min(1, Math.max(0, (t - s.t0) / GLIDE_MS)) : 1;
  if (u >= 1) { s.t0 = 0; return s.to; }
  return s.from + (s.to - s.from) * (1 - Math.pow(1 - u, 3));
}
function setSpot(id, to, still) {
  const t = nowMs();
  for (const h of E.heads) if (h.def.with === id) setSpot(h.def.id, to, still); // (it goes along)
  SPOTS.set(id, { to: to ? 1 : 0, from: spotK(id, t), t0: still || !E.on || !glides() ? 0 : t });
  E.need = true;
  if (typeof window !== 'undefined' && typeof window.markLayout === 'function') window.markLayout(GLIDE_MS + 120);
}
/* (its element while it glides: over everything it passes) */
const flying = (el, k) => { const on = k > 0 && k < 1; if (el && el._fly !== on) { el._fly = on; el.classList.toggle('ve-fly', on); el.style.zIndex = on ? '6' : el.classList.contains('ve-panel') ? '' : '3'; } };
/* the room the panels under (and over) the notes ask for at the least, CSS px, as far as they are out (rest: once the glides
   are over): the Arrangement gives way to it (vocalarrange.js fitOf) — in a low window it left the parameters 40 px and the
   phonemes none */
const leastOfPanel = p => (p.def.least > 0 ? p.def.least : typeof p.def.height === 'function' ? p.def.height() : +p.def.height || 120);
const panelNeed = rest => { const t = nowMs(); let n = 0; for (const p of E.panels) if (!p.side && (p.open || p.out)) { const k = rest ? (p.open ? 1 : 0) : panelK(p, t); if (k > 0) n += k * leastOfPanel(p); } return n; }; // (rest: once the glides are over)
/* ((1.1.15) one glide for all: a lane that comes or goes takes the Arrangement and the other lane along, each from how tall it
   was to how tall it ends (they moved one after the other, and the lane was squeezed on its way); so do the tool cards and
   the Arrangement itself as they fold (def.goes). laneGoes: the newest such glide, { id, q: how far, 0 … 1 }, null: none.
   A lane whose height was set by hand (def.wish, CSS px) is asked for as a whole, the other lanes and all that stands under
   the Arrangement with it (laneAsk): the Arrangement gives way down to its least, as it does to the phonemes. Made taller by hand
   itself, it takes the room back (laneYield). laneSpan: how tall a lane is drawn, and how tall it can get */
const laneGoes = t => {
  let p = null; for (const x of E.panels) if (!x.side && x.t0 && (!p || x.t0 > p.t0)) p = x;
  const u = p ? Math.max(0, (t - p.t0) / GLIDE_MS) : 1; let g = u < 1 ? { id: p.t0, q: 1 - Math.pow(1 - u, 3) } : null;
  for (const h of E.heads) if (h.def.goes) { const x = h.def.goes(t); if (x && (!g || x.id > g.id)) g = x; }
  return g;
};
const laneAsk = () => {
  const up = E.panels.filter(p => !p.side && p.open).concat(lanesNext(E.all).list), tq = TLQ(); if (!up.some(p => p.def.wish > 0)) return 0;
  return up.reduce((n, p) => n + (p.def.wish > 0 ? p.def.wish : leastOfPanel(p)), 0) + tbH() + (E.el.strip && STRIP.to ? ST_H : 0) + (tq ? tq.rulerH + tq.bandH : RUL_H + BAND_H) + SB_H + 120;
};
const laneYield = () => { for (const p of E.panels) if (p.def.wish > 0 && p.def.yield) p.def.yield(); };
const laneSpan = id => {
  const p = E.panels.find(x => x.def.id === id), G = E.G; if (!p || !p.box || !G || !E.full) return null;
  let more = (G.y1 - G.y0) / G.r - 120; // (the notes' room, and the Arrangement's where it stands on the notes' other side: on this one the lane would go off with its edge; q 0: a head over the notes, a lane under them)
  for (const [h, v] of headsOf((E.full.y1 - E.full.y0) / G.r)) if (!h.def.fixed && h.def.least && (h.q >= 0.5) === (p.q >= 0.5)) more += Math.max(0, v - h.def.least(false));
  return { now: p.full / G.r, most: (p.full / G.r) + Math.max(0, more) };
};
/* (how tall all heads are once every glide is over: def.rest the cards', def.end the Arrangement's) */
const headsEnd = room => {
  const at = new Map(); let left = room, later = 0;
  for (const h of E.heads) if (h.def.fixed) { const v = h.def.rest && (!h.def.shown || h.def.shown()) ? h.def.rest(room) : headH(h, room, room); at.set(h, v); later += v; }
  for (const h of E.heads) { let v; if (at.has(h)) { v = at.get(h); later -= v; } else v = h.def.end ? h.def.end(left - later) : headH(h, left - later, room); left -= v; }
  return room - left;
};
/* ((1.1.15) What gives way in a low window is decided here, in this order: the tool cards fold (their own head asks: spare),
   the Arrangement keeps to its header (vocalarrange.js tallOf, by panelNeed), the notes give up to 80 px, and then a lane
   goes (lanesFit). all: the editor's height, CSS px → what is over once everything else has its least; hard: with the
   Arrangement at its header and the notes at 80 px, which is what a press of the user's may ask for. The heads with
   def.fixed (the cards) are not in it. */
const spare = (all, hard) => {
  const tq = TLQ(); let n = all - tbH() - (E.el.strip && STRIP.to ? ST_H : 0) - (tq ? tq.rulerH + tq.bandH : RUL_H + BAND_H) - SB_H - (hard ? 80 : 120) - panelNeed(true);
  for (const h of E.heads) if (!h.def.fixed) n -= h.def.least ? h.def.least(!!hard) : headH(h, all, all);
  return n;
};
/* the lanes the window closed that are about to come again (lanesFit) and the room they take, CSS px; goes: one that is open is about to
   go. The tool cards (studio-tlq-params.js dockGoal) and the Arrangement (panelAsk, laneAsk) count with it: they took the
   room for the moment before the lane came back, and gave it up again. */
const fixedLeast = () => E.heads.reduce((n, h) => n + (h.def.fixed && h.def.least ? h.def.least(true) : 0), 0);
const lanesNext = all => {
  const list = [], over = TLQ() && all > 0 ? spare(all, true) - fixedLeast() : 0; let back = 0;
  if (over < 0) return { list, back, goes: E.panels.some(p => !p.side && p.open) };
  for (let i = E.lanesOff.length - 1; i >= 0; i--) { const h = leastOfPanel(E.lanesOff[i].p); if (over - back < h + 8) break; back += h; list.push(E.lanesOff[i].p); }
  return { list, back, goes: false };
};
const panelAsk = rest => panelNeed(rest) + (rest ? lanesNext(E.all).back : 0);
/* ((1.1.15) a lane the window closed comes back once there is room for it again, as the Arrangement and the cards do
   (E.lanesOff: such lanes, the last one first out; a lane opened or closed by hand meanwhile: forgotten) */
const lanesLook = ms => setTimeout(() => { if (typeof window.markLayout === 'function') window.markLayout(60); }, ms); // (a roll at rest is not drawn: looked at once more then)
function lanesFit(all) {
  const up = E.panels.filter(p => !p.side && p.open), back = E.lanesOff[E.lanesOff.length - 1];
  if (!TLQ() || (!up.length && !back)) { E.lackT = 0; return; }
  const over = spare(all, true) - fixedLeast();
  if (over >= 0) {
    E.lackT = 0;
    if (!back || over < leastOfPanel(back.p) + 8) { E.roomT = 0; return; }
    if (!E.roomT) { E.roomT = nowMs(); lanesLook(320); }
    if (nowMs() - E.roomT < 300) return; // (a window made larger: once it stands still)
    E.roomT = 0;
    setTimeout(() => { // (at: it is the first to go again, as it was)
      if (!E.on || back.p.open || !E.lanesOff.includes(back)) return;
      const q = E.lanesOff.filter(x => x !== back), note = document.getElementById('toast');
      back.p.api.open(); E.lanesOff = q; back.p.at = back.at;
      if (note && note.textContent === laneGone(back.p)) note.classList.remove('show'); // (it is not true any more)
    }, 0);
    return;
  }
  E.roomT = 0;
  if (!up.length) return;
  const t = nowMs(), p = up.reduce((a, b) => ((b.at || 0) < (a.at || 0) ? b : a)); // (the one opened first)
  if (!E.lackT) { E.lackT = t; lanesLook(520); }
  if (up.length > 1 && t - Math.max(...up.map(x => x.at || 0)) < 80 ? 0 : t - E.lackT < 500) return; // (a window made small: once it stands still)
  E.lackT = 0;
  setTimeout(() => { if (p.open) { const q = E.lanesOff.concat({ p, at: p.at || 0 }); p.api.close(); E.lanesOff = q; say(laneGone(p), 3000); } }, 0);
}
const laneGone = p => (p.def.label || 'This lane') + ' closed: the window is too low for it';
/* ((1.1.15) the strip of parts comes and goes with the Arrangement (setStrip): out from under the toolbar and back, 220 ms */
const STRIP = { from: 1, to: 1, t0: 0 };
const stripK = () => { const u = STRIP.t0 ? Math.min(1, Math.max(0, ((E.tick || 0) - STRIP.t0) / GLIDE_MS)) : 1; if (u >= 1) { STRIP.t0 = 0; return STRIP.to; } const C = typeof window !== 'undefined' && window.MAPMotion && window.MAPMotion.curves; return STRIP.from + (STRIP.to - STRIP.from) * (C && C.files ? C.files(u) : 1 - Math.pow(1 - u, 3)); }; // (the Arrangement's own curve: they go as one)
const stripH = () => (!E.el.strip ? 0 : Math.round(ST_H * stripK()));
const topH = room => headsH(room) + tbH() + stripH(); // (was TOP_H: the toolbar and the strip)
const TOP_H = TB_H + ST_H; // (the least room: what the editor had before the heads)
const RUL_H = 20, BAND_H = 20, SB_H = 24; // ((1.0.29, sv2 look) the ruler, the band the part's label sits in, the status bar's room along the bottom (the bar itself: helper svin's))
const HOST = () => (typeof window !== 'undefined' && window.MAPVocalHost) || {}; // ((1.0.29, sv2 input) the page's part: pan(seconds), toggle(), playing(), loop() — index.html)
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(String(navigator.platform || navigator.userAgent || ''));
const FM = () => (typeof window !== 'undefined' && window.MAPVocalFormats) || {};
const CAT = () => (typeof window !== 'undefined' && window.MAPVoiceCatalog) || null;
const sleep = ms => new Promise(res => setTimeout(res, ms));
const VE = () => (typeof window !== 'undefined' && window.MAPVocalEdit) || null;
/* ((1.1.1) the user's "make the banner icons fit by expanding the icon size for those with the banner icons": a voice whose
   icon is wide (a VOCALOID voice's installer banner, 600 × 324) gets a box as wide as its picture, the same height —
   the whole banner shows, never cropped to a square. el: the box (or the picture itself) to widen; ratio 1.3 and up,
   at most 2.2 times the height. */
function wideFit(im, el) {
  const go = () => { const w = im.naturalWidth, h = im.naturalHeight; if (!(w > 0 && h > 0) || w / h < 1.3) return; el.style.width = 'auto'; el.style.aspectRatio = String(Math.min(2.2, w / h)); el.classList.add('wide'); };
  if (im.complete) go(); else im.addEventListener('load', go, { once: true });
}
/* ((1.1.1) the frames the roll draws: one a NOTE GROUP of the part (the core's groupSpans — a group that shows nothing:
   none), with the name the Arrangement gives it → [{ a, b (ticks), open (no stretch of its own: to its last note's bar
   end), name }]; kept while the part is the same (its session's version, its groups). A part without groups (a browser
   without the core): one over all its notes, the part's name. */
function frameSpans(part, ns) {
  const ver = E.session && typeof E.session.version === 'function' ? E.session.version() : -1, c = E.gframe;
  // ((1.1.5, solid) a part nothing names (VoiSona's song in its plugin — vefmt-vs.js groupOf): the track's name, as the
  // Arrangement and the part strip show it — never its voice's)
  const row = E.score && Array.isArray(E.score.names) && E.t != null && typeof E.score.names[E.t] === 'string' ? E.score.names[E.t] : '', nm = String(part.name || row || '');
  if (c && c.part === part && c.ver === ver && c.groups === part.groups && c.n === ns.length && c.name === nm) return c.out;
  const out = [], V = VE(), own = nm || 'Part';
  try {
    if (V && typeof V.groupSpans === 'function' && Array.isArray(part.groups) && part.groups.length) {
      for (const s of V.groupSpans(part)) {
        if (s.from == null || s.to == null || !(s.to > s.from) || (!s.notes.length && (s.g.main || s.g.synth))) continue;
        const g = s.g, open = g.lo == null || g.hi == null || !isFinite(g.lo) || !isFinite(g.hi);
        out.push({ a: s.from, b: s.to, open, name: g.main || g.synth || g.whole || (g.noName && !g.name) ? own : String(g.name || '') || 'Untitled Note Group' });
      }
    }
  } catch (e) { out.length = 0; }
  if (!out.length && ns.length) { let a = Infinity, b = 0; for (const n of ns) { if (n.on < a) a = n.on; if (n.on + n.dur > b) b = n.on + n.dur; } out.push({ a, b, open: true, name: own }); }
  E.gframe = { part, ver, groups: part.groups, n: ns.length, name: nm, out };
  return out;
}
const PIPE = () => (typeof window !== 'undefined' && window.MAPVocalPipe) || null;
const emit = (ev, a) => { for (const f of (E.subs[ev] || []).slice()) try { f(a); } catch (e) {} };
const secOf = tick => { const v = VE(); return v && v.secOf ? v.secOf(E.part, tick) : P.secOf(E.part, tick); };
const tickOf = sec => { const v = VE(); return v && v.tickOf ? v.tickOf(E.part, sec) : P.tickOf(E.part, sec); };
/* (1.0.29, sv2 look) The grid drawn (Grid: a fixed step, or Adaptive — by the zoom) and the grid snapped to (none with
   the magnet off: the lines stay). */
const gridDiv = () => {
  if (E.snap === 'adaptive' || E.snap === 'off') {
    const G = E.G;
    if (E.snap === 'off' || !G || !E.part || !(G.pps > 0)) return 1 / 16;
    const t = tickOf(Math.max(0, viewMid(G))); // ((1.1.1, roll) the tempo in the middle of the view (was: at the playhead, which may be out of sight now))
    return P.adaptive((secOf(t + E.part.tpq) - secOf(t)) * G.pps / (G.r || 1));
  }
  if (/^\d+\/\d+t?$/.test(String(E.snap)) && !P.DIVS.some(d => d[0] === E.snap)) return E.snap; // ((tlq-tools) any share of a whole note ('1/64', '1/12'): the Studio editor's Snap list
  return (P.DIVS.find(d => d[0] === E.snap) || P.DIVS[3])[2] || 1 / 16;
};
const divNow = () => (E.snapOn && E.snap !== 'off' ? gridDiv() : 0);
const colNow = () => (E.H && E.H.color ? E.H.color(E.t == null ? 0 : E.t) : '');
const freeOf = e => !!e && (e === true || (E.ext && E.ext.free ? !!E.ext.free(e) : ((e.ctrlKey || e.metaKey) && e.altKey))); // ((tlq-tools) E.ext.free: the Studio editor's own key for it)
const snapT = (tick, e) => { if (freeOf(e)) return Math.max(0, Math.round(tick)); const v = VE(), d = divNow(); return v && v.snap ? v.snap(E.part, tick, d) : P.snap(E.part, tick, d); };
const stepAt = tick => P.stepOf(E.part, divNow(), tick) || E.part.tpq / 4;
const minDur = () => Math.max(1, Math.round(E.part.tpq / 16));
const geo = {
  xOf: tick => { const G = E.G; return G.playX + (secOf(tick) - G.now) * G.pps; },
  tickAt: x => { const G = E.G; return Math.max(0, tickOf(Math.max(0, G.now + (x - G.playX) / G.pps))); },
  yOf: key => { const G = E.G; return G.y0 + (G.hi - key + 0.5) * G.rowH; },
  keyAt: y => { const G = E.G; return G.hi + 0.5 - (y - G.y0) / G.rowH; },
  centsAt: y => geo.keyAt(y) * 100,
  yOfPitch: p => geo.yOf(p), pitchAt: y => geo.keyAt(y), // (a pitch with its fraction ⇄ y: the same line, named for vocalcurves.js)
};
const notes = () => (E.part && Array.isArray(E.part.notes) ? E.part.notes : []);
const noteOf = id => (E.session && E.session.note ? E.session.note(id) : notes().find(n => n.id === id)) || null;
const apply = (ops, label) => { try { return E.session.apply(ops, label) || []; } catch (e) { say("Couldn't make that change"); return []; } };
const say = (t, ms) => { if (E.H && E.H.say) E.H.say(t, ms); };

/* ---- what the page asks (the hooks in index.html, each marked "(1.0.29, editor)") ---- */
/* paintRoll, before rollGeo: the roll's own part of the panel gives room to the toolbar and the open panels. */
function frame(G) {
  E.full = { y0: G.y0, y1: G.y1, bx: G.bx, bw: G.bw };
  if (!E.on) return;
  if (E.lv && E.need && liveNow() && E.H.getScore() === E.score) flush(); // ((1.1.15, smooth) before the notes are drawn: what is dragged is where the pointer is in this very frame, not the next)
  sideFrame(G); // (1.0.29, side panels) the icon bar and the open side panel take the roll's right end
  const r = G.r, room = G.y1 - G.y0, t = E.tick = nowMs(); E.all = room / r; // (tick: the frame's one time, so that a gliding head is as tall in place() as it was here)
  // ((1.1.15) each head's spot (q: 0 over the notes … 1 under them) and so the room over and under them
  let LOW = 0, TOP = tbH() + stripH(), WIDE = 0;
  for (const [h, hh] of headsOf(room / r)) { h.q = spotK(h.def.id, t); LOW += hh * h.q; TOP += hh * (1 - h.q); if (h.def.wide) WIDE += hh * (1 - h.q); }
  E.topNow = TOP; E.lowNow = LOW; E.wideNow = WIDE; // ((1.1.1, studio look) the heads' room this frame)
  G.y0 += TOP * r;
  // (1.0.29, sv2 look) under the part strip: the ruler (bar numbers), then the band the part's label sits in; along the
  // bottom 24 px are left free for the status bar. In a roll too low for it all, the ruler and the band give way.
  const tq = TLQ(), rulH = tq ? tq.rulerH : RUL_H, bandH = tq ? tq.bandH : BAND_H, HEADS = TOP + LOW; // ((tlq-look) the two-row ruler)
  const hk = room >= (HEADS + rulH + bandH + SB_H + 120) * r ? 1 : 0, sb = room >= (HEADS + SB_H + 80) * r ? SB_H * r : 0;
  E.head = { y: G.y0, ruler: rulH * r * hk, band: bandH * r * hk, status: sb };
  G.y1 -= sb + LOW * r;
  // ((1.1.15) the panels glide in and out (panelK: how much of one is out, 0 … 1): each slides up from the bottom, whole and
  // clipped there (p.vis: the part of p.full in sight), as tall from its first frame as it will stand (p.end); a closing one
  // stays as tall as it was. Too little room for all: one with def.least gives way first, down to that — the parameters'
  // lane, so the phonemes' one under it is in sight too (it had no room and wasn't there)
  lanesFit(room / r);
  const free = room - HEADS * r - E.head.ruler - E.head.band - sb, go = laneGoes(t), up = [];
  for (const p of E.panels) {
    if (p.side) continue; // ((1.0.29, side panels) those sit in the column at the right: sideFrame)
    p.k = panelK(p, t); p.q = spotK(p.def.id, t);
    if (!(p.k > 0)) { p.box = null; p.vis = p.full = 0; continue; }
    up.push(p);
  }
  const stay = up.filter(p => p.open), end = go ? free + (HEADS - headsEnd(room / r) - tbH() - (E.el.strip && STRIP.to ? ST_H : 0)) * r : free;
  let left = Math.max(0, end - 120 * r, TLQ() ? Math.min(end - 80 * r, panelNeed(true) * r) : 0), over = -left; // (the notes keep 120 px at least, 80 where the lanes had less than their least)
  for (const p of stay) { p.end = Math.max(0, (typeof p.def.height === 'function' ? p.def.height() : +p.def.height || 120)) * r; over += p.end; }
  for (const p of stay) { if (over <= 0 || !(p.def.least > 0)) continue; const cut = Math.min(over, Math.max(0, p.end - p.def.least * r)); p.end -= cut; over -= cut; }
  for (const p of stay) { p.end = Math.min(p.end, left); left -= p.end; }
  if (go && E.laneGo !== go.id) { E.laneGo = go.id; for (const p of up) p.from1 = p.full || 0; } // (a glide begins: how tall each was)
  for (const p of stay) p.full = go && p.from1 > 0 ? p.from1 + (p.end - p.from1) * go.q : p.end;
  left = go ? Math.max(0, free - 40 * r) : Infinity;
  for (const p of up) { p.h = p.vis = Math.min(left, p.full * p.k); left -= p.vis; }
  let y = G.y1, yt = G.y0;
  G.yb = E.low = y; // ((1.1.1, round 4) the bottom of the roll's whole area — the rows AND the room the bottom panels take (they are see-through: the singer's portrait stands on this line, behind them)
  // ((1.1.1) a side column lying over the roll's right end (a narrow roll): the panels along the bottom end where it
  // begins — a panel's own elements (vocalcurves.js's lane header, over the page) were drawn over the column)
  const sg = E.side.geo, bw = Math.max(0, G.bw - (sg && sg.over ? sg.w * r : 0));
  // ((1.1.15) … or down from the toolbar, over the notes (p.q)
  for (let i = E.panels.length - 1; i >= 0; i--) { const p = E.panels[i]; if (p.side || !(p.k > 0)) continue; p.box = { x: G.bx, y: (y - p.vis) * (1 - p.q) + yt * p.q, w: bw, h: p.full }; y -= p.vis * (1 - p.q); yt += p.vis * p.q; }
  G.y1 = y;
  E.head.top = E.head.y; E.head.all = E.full.y0; E.head.y = yt; // (top … y: the panels over the notes; all: the editor's own top)
  G.y0 = yt + E.head.ruler + E.head.band;
  sideBox(G); // (1.0.29, side panels)
}
/* rollGeo, once the rows are worked out: in edit mode the rows and the zoom are the editor's (the camera stops
   following). view: the page's (spp: seconds a CSS px, what the wheel goes by). */
function geoHook(G, view, win) {
  if (!E.on) return;
  // ((1.1.1, roll) the view first: the time across is the editor's own (E.vs … E.vs + E.secs), not the playhead's
  // place — the page draws everything by G.playX / G.now / G.pps, so the playhead is put where it is in this view
  // (off the roll when it is out of sight: the page's drawing is clipped to the roll)
  const r = G.r || 1;
  if (E.secs == null) E.secs = firstSecs(G.aw / r, win);
  else if (E.awWas > 0 && Math.abs(G.aw - E.awWas) > 0.5) E.secs = P.clampSecs(E.secs * G.aw / E.awWas); // (the roll wider or narrower — a side panel, the window: the zoom stays, more or less of the song shows)
  E.awWas = G.aw;
  G.pps = G.aw / E.secs;
  if (view) view.spp = r / G.pps;
  viewStep(G);
  G.playX = G.x0 + (G.now - E.vs) * G.pps;
  G.tL = E.vs; G.tR = E.vs + G.aw / G.pps;
  const h = G.y1 - G.y0, rows = Math.max(4, h / (E.rowPx * G.r)), mid = viewMid(G);
  // ((1.1.15) E.home: the way the rows went since a panel moved them (below); scrolled, zoomed or another part since: forgotten
  if (E.home && (E.top == null || Math.abs(E.top - E.home.at) > 1e-6 || E.home.px !== E.rowPx || E.home.of !== E.choice)) E.home = null;
  if (E.top == null) E.top = startTop(mid, rows);
  else if (E.rowsWas != null && rows < E.rowsWas - 0.01) {
    const k = focusKeys(mid);
    if (k) {
      const room = typeof window !== 'undefined' && window.MAPStudioEditor?.enabled && k.hi-k.lo+4 <= rows ? 1 : 0, was = E.top;
      E.top = P.keepRows(E.top, rows, k.lo-room, k.hi+room);
      if (E.top !== was || E.home) P.wayDown((E.home || (E.home = { way: [], px: E.rowPx, of: E.choice })).way, E.rowsWas, was);
    }
  } // ((studio) a panel opened over the bottom rows: the notes being edited stay in sight)
  else if (E.home && rows > E.rowsWas + 0.01) E.top = P.wayBack(E.home.way, E.top, E.rowsWas, rows); // (its room is there again: back, in step with the panel's way out)
  E.rowsWas = rows;
  E.top = Math.max(Math.min(rows - 1, 127), Math.min(127 + 2, E.top));
  if (E.home) { if (!E.home.way.length) E.home = null; else E.home.at = E.top; }
  G.hi = E.top; G.lo = E.top - rows + 1;
  viewTell();
}
/* ---- (1.1.1, roll) the VIEW: the editor's own place in the song (Studio 2's), apart from the playhead ---- */
const viewMid = G => (E.vs != null && E.secs ? E.vs + E.secs / 2 : G ? G.now : 0);
const playingNow = G => { const h = HOST(); if (h.playing) { try { return !!h.playing(); } catch (e) {} } return !!(G && G.playing); }; // (the page's word first: with the precise engine its <audio> stand still while the song plays — the frame's G.playing reads them)
/* The first zoom: the one kept from last time (px a quarter note at the song's start), else bars 1 to 3 across, at the
   song's own tempo and time signature (the user's "zoom out the editor at first launch so you can see the first 3 bars"). */
function firstSecs(wCss, win) {
  const part = E.part;
  if (!part || !(wCss > 0)) return P.clampSecs(win || 8);
  if (E.qpx > 0) { const q = secOf(part.tpq) - secOf(0); if (q > 0) return P.clampSecs(wCss / E.qpx * q); }
  const s = secOf(P.barsEnd(part, 3)) - secOf(0);
  return P.clampSecs(s > 0 ? s : win || 8);
}
/* How far the view may go: the song's end (the page's), the last note of any part, the playhead — the last of them may
   come to the view's left edge (a whole view of room after it, for notes still to be drawn). */
const ENDS = new WeakMap();
function viewEnd(G) {
  const sc = E.H && E.H.getScore ? E.H.getScore() : null, secs = E.secs || 8;
  let end = 0;
  if (sc && Array.isArray(sc.notes)) { let c = ENDS.get(sc); if (c == null) { c = 0; for (const n of sc.notes) if (n && n.e > c) c = n.e; ENDS.set(sc, c); } end = c; }
  const h = HOST();
  try { if (h.end) end = Math.max(end, +h.end() || 0); } catch (e) {}
  return Math.max(end, G && isFinite(G.now) ? G.now : 0) + secs;
}
/* ((tlq-motion) The Studio layout's motion (studio-tlq-motion.js, MAPMotion.roll: there while the Studio is on and
   motion is not reduced) and the view as it moves it: the left edge, where it is going, the seconds across, the top
   row and their limits; kept(secs): a zoom's end is kept for next time. Without it the view moves as it always did. */
const MO = () => { const m = typeof window !== 'undefined' ? window.MAPMotion : null; return m && m.roll && m.live() ? m.roll : null; };
const VM = {
  get vs() { return E.vs; }, set vs(v) { E.vs = v; }, get goal() { return E.vsGoal; }, set goal(v) { E.vsGoal = v; },
  get secs() { return E.secs; }, set secs(v) { E.secs = v; if (E.G && E.G.aw > 0) E.G.pps = E.G.aw / v; },
  get top() { return E.top; }, set top(v) { E.top = v; },
  clampSecs: s => P.clampSecs(s), clampStart: (s, secs) => P.clampStart(s, secs, viewEnd(E.G)),
  topLimits: () => (E.rowsWas > 0 ? [Math.min(E.rowsWas - 1, 127), 127 + 2] : null),
  kept(secs) {
    const G = E.G, q = E.part ? secOf(E.part.tpq) - secOf(0) : 0;
    if (G && q > 0 && secs > 0) { E.qpx = Math.max(1, Math.min(4000, (G.aw / (G.r || 1)) / secs * q)); clearTimeout(E.qSave); E.qSave = setTimeout(sideSave, 400); }
    zoomBtns(secs);
  }
};
/* Every frame (geoHook): bar 1 at the start; a smooth scroll on its way; the ruler dragged against an edge scrolls on;
   while the song plays, the pages turn after the playhead (Settings → Follow the playhead); stood still, a playhead
   that jumped out of sight (a key, the transport, the Arrangement) is brought into it. */
function viewStep(G) {
  const now = isFinite(G.now) ? G.now : 0, secs = E.secs, dt = Math.max(0.001, Math.min(0.1, G.dt || 1 / 60)), play = playingNow(G);
  if (E.vs == null) { E.vs = E.vsGoal = 0; E.lastNow = now; E.wasPlaying = play; E.vfree = false; } // (bar 1: the user's "make the editor start at bar 1")
  if (E.vsGoal == null) E.vsGoal = E.vs;
  const end = viewEnd(G), d = E.drag, seeking = !!d && d.k === 'seek', moved = E.lastNow != null && Math.abs(now - E.lastNow) > 1e-6;
  const mine = E.seekAt && performance.now() - E.seekAt < 300; // (the editor moved the playhead itself just now: it chose the view's answer — seekAbs)
  if (play !== E.wasPlaying) { E.vfree = false; E.wasPlaying = play; } // (a start or a stop: the view follows again)
  if (seeking && d.auto) { E.vs = E.vsGoal = P.clampStart(E.vs + d.auto * dt, secs, end); seekX(d.x, d.e, G); } // (the ruler held against an edge: the view goes on that way, the playhead with it)
  else if (!seeking && !(d && (d.k === 'pan' || d.k === 'hbar'))) {
    const inView = now >= E.vsGoal && now <= E.vsGoal + secs;
    if (play && E.side.prefs.follow !== false && !E.vfree) { const m = MO(), t = m ? m.page(VM, now, secs) : P.pageTurn(now, E.vs, secs); if (t != null) { E.vsGoal = P.clampStart(t, secs, end); if (!m) E.vs = E.vsGoal; } } // (the pages turn: at once, as in Studio 2; ((tlq-motion) in the Studio layout the page glides over: MAPMotion.roll)
    else if (play && E.vfree && inView && Math.abs(E.vsGoal - E.vs) * G.pps < 1) E.vfree = false; // (scrolled away by hand: the playhead came back into sight — following again; not while a glide passes over it)
    else if (!play && moved && !mine && !inView) E.vsGoal = P.clampStart(now - secs * 0.25, secs, end); // (stood still: it jumped out of sight — the view goes to it, smoothly)
  }
  E.vsGoal = P.clampStart(E.vsGoal, secs, end);
  const mo = MO(); // ((tlq-motion) the Studio layout: scroll, zoom and rows glide with its own shapes (studio-tlq-motion.js), else as ever
  if (mo) mo.stepRows(VM);
  if (mo && mo.step(VM)) { /* moved there */ }
  else if (E.vsGoal !== E.vs) { // (a smooth scroll: most of the way in a few frames, never slower than the hand)
    const k = 1 - Math.exp(-dt / 0.07), dv = E.vsGoal - E.vs;
    E.vs = Math.abs(dv * G.pps) < 0.75 ? E.vsGoal : E.vs + dv * k;
  }
  E.lastNow = now;
}
/* The view told to who listens (on('view')): when its left edge or its width changed. */
function viewTell() {
  const sig = (E.vs || 0).toFixed(4) + '|' + (E.secs || 0).toFixed(4);
  if (sig === E.vEm) return;
  E.vEm = sig;
  emit('view', VIEW);
  rpArm(250); // ((1.1.5, pitch) time not measured may be in sight now
}
/* The view goes to sec (its left edge there). smooth: a short glide (a wheel's, the scrollbar's own are at once). */
function scrollTo(sec, o) {
  if (!isFinite(+sec)) return false;
  const secs = E.secs || 8, s = P.clampStart(+sec, secs, Math.max(viewEnd(E.G), +sec + secs));
  E.vsGoal = s;
  if (!(o && o.smooth) || E.vs == null) E.vs = s;
  if (E.G && playingNow(E.G)) E.vfree = !(E.G.now >= s && E.G.now <= s + secs);
  return true;
}
/* A scroll by hand (the wheel, the scrollbar, the middle button): while the song plays, the view stops turning its
   pages until the playhead is in sight again. */
function scrolled() { if (E.G && playingNow(E.G)) { const now = E.G.now, a = E.vsGoal != null ? E.vsGoal : E.vs; E.vfree = !(now >= a && now <= a + (E.secs || 8)); } }
/* The playhead to a place (score seconds): the page's own way of a scroll over the roll (MAPVocalHost.to: the picture
   at once, the sound when it stands still), else the way it had (pan by the difference, or a seek). o.scroll: the
   view goes to it when it is out of sight (true unless said). */
function seekAbs(sec, o) {
  if (!isFinite(+sec)) return false;
  sec = Math.max(0, +sec);
  const h = HOST(), G = E.G;
  try {
    if (h.to) h.to(sec);
    else if (h.pan && G) h.pan(sec - G.now);
    else if (E.H && E.H.seek) E.H.seek(sec);
    else return false;
  } catch (e) { return false; }
  if (E.on && !(o && o.scroll === false) && E.secs) {
    const a = E.vsGoal != null ? E.vsGoal : E.vs || 0, secs = E.secs;
    if (sec < a || sec > a + secs * 0.97) scrollTo(sec - secs * 0.25, { smooth: true });
  }
  E.vfree = false; // (a move of the playhead: the view follows it again)
  E.seekAt = performance.now(); // (the move is the editor's own: the view's answer to it is the one above — viewStep doesn't look for a jump meanwhile)
  return true;
}
/* A press or a drag along the ruler at x (canvas px): the playhead there — on the grid where Settings → Snap the
   playhead says so (Ctrl+Alt held: not) —, never beyond the roll's ends (held there, the view scrolls on: viewStep). */
function seekX(x, e, G) {
  G = G || E.G;
  if (!G || !E.part || !(G.pps > 0)) return;
  const sec = E.vs + (Math.max(G.x0, Math.min(G.x0 + G.aw, x)) - G.x0) / G.pps;
  E.peek = null;
  seekAbs(secOf(playTick(tickOf(Math.max(0, sec)), e)), { scroll: false });
}
/* The tick the playhead takes for a place: the nearest line of the grid drawn (Settings → Snap the playhead to the grid). */
function playTick(tick, e) {
  if (E.side.prefs.snapPlayhead === false || freeOf(e)) return Math.max(0, tick);
  const v = VE(), d = gridDiv();
  return v && v.snap ? v.snap(E.part, tick, d) : P.snap(E.part, tick, d);
}
/* A zoom of the time (k > 1: out) about x (canvas px; none: the playhead where it is in sight, else the view's middle):
   the place under the mouse stays under it. The zoom is kept for next time. */
function zoom(k, x, o) {
  const G = E.G;
  if (E.secs == null) return;
  if (!G || E.vs == null || !(G.aw > 0)) { E.secs = P.clampSecs(E.secs * k); zoomBtns(); return; }
  const ax = x != null ? x : G.playX >= G.x0 && G.playX <= G.x0 + G.aw ? G.playX : G.x0 + G.aw / 2;
  if (!o || !o.now) { const m = MO(); if (m && m.zoom(VM, k, (ax - G.x0) / G.aw)) return; } // ((tlq-motion) the Studio layout: the zoom glides, about the same place; now: at once (a pinch's small steps)
  const z = P.zoomAt(E.vs, E.secs, k, (ax - G.x0) / G.aw);
  if (z.secs === E.secs) return;
  E.secs = z.secs; E.vs = E.vsGoal = z.start; G.pps = G.aw / E.secs;
  const q = E.part ? secOf(E.part.tpq) - secOf(0) : 0;
  if (q > 0) { E.qpx = Math.max(1, Math.min(4000, (G.aw / (G.r || 1)) / E.secs * q)); clearTimeout(E.qSave); E.qSave = setTimeout(sideSave, 400); }
  zoomBtns();
}
/* ((1.1.5, wf-ui) the toolbar's Zoom out / Zoom in grayed at the end of the zoom: a click there did nothing, and said nothing */
function zoomBtns(to) { const el = E.el, s = to > 0 ? to : E.secs; // ((tlq-motion) to: where a gliding zoom is going
  if (el.zout) el.zout.disabled = s != null && s >= P.SECS_MAX - 1e-9; if (el.zin) el.zin.disabled = s != null && s <= P.SECS_MIN + 1e-9; }
/* MAPVocalUI.view (the Arrangement and the transport use it; on('view', fn) says when it moved). The view switches
   (pitch, others, scale: what the page's drawing reads) are on it too, as before. */
const VIEW = {
  get start() { return E.vs == null ? 0 : E.vs; }, set start(v) { scrollTo(v); },
  get secs() { return E.secs || 0; },
  set secs(v) { if (!(+v > 0)) return; if (E.G && E.vs != null && E.secs) zoom(+v / E.secs, E.G.x0); else E.secs = P.clampSecs(v); }, // (a new width, from the left edge)
  get end() { return viewEnd(E.G); },
  get now() { return E.G ? E.G.now : 0; },
  get follow() { return E.side.prefs.follow !== false; }, set follow(v) { E.side.prefs.follow = !!v; E.vfree = false; sideSave(); emit('view', VIEW); },
  seek: (sec, o) => seekAbs(sec, o),
  scrollTo: (sec, o) => scrollTo(sec, o),
  get pitch() { return E.view.pitch; }, set pitch(v) { E.view.pitch = !!v; sideSave(); ui(); }, // ((1.1.5, wf-ui) kept (rollKept)
  get others() { return E.view.others; }, set others(v) { E.view.others = !!v; sideSave(); ui(); },
  get scale() { return E.view.scale; }, set scale(v) { E.view.scale = !!v; sideSave(); ui(); },
  get rendered() { return E.side.prefs.rendPitch !== false; }, set rendered(v) { rpShow(!!v); }, // ((1.1.5, pitch) Show Rendered Pitch (kept)
};
function startTop(now, rows) { // (the rows around the notes near the middle of the view ((1.1.1, roll) was: the playhead); the part's middle where there are none)
  const ns = notes();
  if (!ns.length) return 66 + rows / 2 - 0.5; // ((studio) a part with no notes yet: C3 to C6, middle C a little below the middle)
  const t = E.part ? tickOf(Math.max(0, now)) : 0;
  let best = ns[0], d = Infinity;
  for (const n of ns) { const x = Math.abs(n.on - t); if (x < d) { d = x; best = n; } }
  const near = ns.filter(n => Math.abs(n.on - best.on) < E.part.tpq * 16);
  const lo = Math.min(...near.map(n => n.key)), hi = Math.max(...near.map(n => n.key));
  return (lo + hi) / 2 + rows / 2 - 0.5;
}
function focusKeys(now) { // (the keys of the notes being edited: the chosen ones — none: those in the view ((1.1.1, roll) now: its middle))
  const ns = notes();
  if (!ns.length || !E.part) return null;
  let lo = Infinity, hi = -Infinity;
  if (E.sel.size) { for (const n of ns) if (E.sel.has(n.id)) { if (n.key < lo) lo = n.key; if (n.key > hi) hi = n.key; } }
  else { const w = E.secs || 8, a = tickOf(Math.max(0, now - w * 0.5)), b = tickOf(Math.max(0, now + w * 0.5)); for (const n of ns) { if (n.on > b) break; if (n.on + n.dur < a) continue; if (n.key < lo) lo = n.key; if (n.key > hi) hi = n.key; } }
  return lo <= hi ? { lo, hi } : null;
}
/* ((1.1.5, hunt6) A score's part open with no singer in the project — the roll is the loaded score itself — and that
   score replaced by the same song made again: Import tracks (its parts' sessions go on in it: vocaledit.js regroup), the
   same file read again (Clean up UTAU lyrics, dropped in again). The editing ended at the next frame (paint took it for
   another file). Now it goes on: on its session where the new score carried it (at its number there), or — a part with
   nothing to undo — on the part made again from the new score; one with history that was not carried: ends, as before
   (the score its steps were made on is gone). → true: it goes on */
function goOnScore(cur) {
  const S = E.session, v = VE();
  if (E.pipe || !S || !cur || cur.veOwn || cur.lrcOnly || !E.song || !sameSong(E.song, cur) || !Array.isArray(cur.names) || !v || typeof v.scoreSession !== 'function') return false;
  try { if (typeof v.scoreParts === 'function') v.scoreParts(cur); } catch (e) {} // (its group numbers the sessions it carried: S.t)
  const t = Number.isInteger(S.t) && S.t >= 0 ? S.t : E.st;
  if (!(t >= 0 && t < cur.names.length)) return false;
  let S2 = null;
  try { S2 = v.scoreSession({ part: t, score: cur }); } catch (e) { S2 = null; }
  if (S2 && S2 === S) { E.st = E.t = t; E.choice = 's:' + t; E.song = cur; return true; }
  if (!S2 || !S2.part || (S.canUndo && S.canUndo()) || (S.canRedo && S.canRedo())) return false;
  const c = choices().find(x => !x.target && x.t === t);
  if (!c) return false;
  openChoice(c); // (a score's part opens at once: nothing in it waits)
  return E.on && E.session === S2;
}
/* paintRoll, after the notes (never for a video's frame): the button, the toolbar and the pointer layer are put in
   place, and the editor's own drawing goes over the roll. */
function paint(ctx, G) {
  if (!E.H) return;
  E.G = G; E.seen = performance.now();
  G.ctx = ctx;
  place(G);
  if (!E.on || !E.part || !E.session) return;
  if (E.hold) return; // ((studio) the track's voice is being changed: nothing of the editor's is drawn until its part is open again)
  if (E.need || E.baseDue || E.lv) flush();
  const cur = E.H.getScore();
  if (cur !== E.score) { // (the score was replaced from outside: another file — the editing ends; a singer's notes followed again after a write — ours go back on)
    // ((1.1.5, solid round 2) a score's part shown in the editor's own score of every track: the loaded score that stood
    // behind it come forward (H.back by another hand), or the editor's own made again — shown again; another file: as before)
    const mineNow = !E.pipe && showsAll() && !!cur && (cur.veOwn || (cur === (E.H.base ? E.H.base() : null) && !!E.song && sameSong(E.song, cur)));
    if (!mineNow && !goOnScore(cur) && (!E.pipe || !pipeOurs() || (!cur && !E.H.own))) { leave(); return; }
    E.score = cur; E.need = true; flush();
    return;
  }
  // The page has drawn the grid, notes, lyrics and pitch. Add the part label,
  // phonemes, drag previews and selection area in the same coordinates.
  const r = G.r, part = E.part, L = look(), hd = E.head || { y: G.y0, ruler: 0, band: 0 }, lw = Math.max(1, Math.round(r));
  const FONT = L.font || 'system-ui, -apple-system, "Segoe UI", sans-serif', wOf = t => { const m = ctx.measureText(t); return m && m.width > 0 ? m.width : String(t).length * 6.5 * r; };
  ctx.save();
  ctx.beginPath(); ctx.rect(G.x0, hd.y + hd.ruler, G.aw, G.y1 - hd.y - hd.ruler); ctx.clip();
  ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.setLineDash([]);
  const D = E.drag && E.drag.d, mv = D && D.k === 'move' && D.moved && !D.live && !!D.op, ln = D && D.k === 'len' && D.d && !D.live && !!D.op;
  const box = (n, dOn, dKey, dLen, edge) => {
    let on = n.on + (dOn || 0), dur = n.dur;
    if (dLen) { if (edge === 'on') { on += dLen; dur -= dLen; } else dur += dLen; }
    const x = geo.xOf(on), span = geo.xOf(on + dur) - x, key = n.key + (dKey || 0);
    if (L.studio) {
      const y = Math.round(G.y0 + (G.hi - key) * G.rowH);
      return { x, y, w: Math.max(1, span), h: Math.round(G.y0 + (G.hi - key + 1) * G.rowH) - y };
    }
    const w = Math.max(2 * r, span), y = geo.yOf(key) - G.nh / 2;
    return { x, y, w, h: G.nh, rd: Math.min(3 * r, G.nh / 2, w / 2) };
  };
  const ns = notes(), xR = G.x0 + G.aw;
  // the part's NOTE GROUPS (Studio 2's): each a thin line in the track's color around it — a group with a stretch of
  // its own: that stretch; else from its first note to the end of its last note's bar — and its name on a small tab at
  // the top left. ((1.1.1) a group's own name, as the Arrangement has it — renamed there, renamed here (the user's "the
  // note group name don't change on the piano roll"); the track's own notes and a score's part: the part's name)
  for (const sp of frameSpans(part, ns)) {
    let end = sp.b;
    if (sp.open) { const B = P.barAt(part, Math.max(0, end - 1)); end = Math.max(end, B.start + B.len); }
    const xa = Math.round(geo.xOf(sp.a)), xb = Math.round(geo.xOf(end)), yT = Math.round(G.y0);
    if (xb > G.x0 && xa < xR) {
      if (!L.studio) {
        ctx.fillStyle = L.part;
        ctx.fillRect(xa, yT, xb - xa, lw); ctx.fillRect(xa, G.y1 - lw, xb - xa, lw);
        ctx.fillRect(xa, yT, lw, G.y1 - yT); ctx.fillRect(xb - lw, yT, lw, G.y1 - yT);
      }
      if (hd.band > 8 * r) {
        const name = sp.name, fs = Math.round(11.5 * r * 10) / 10, th = hd.band - 3 * r;
        ctx.font = '500 ' + fs + 'px ' + FONT;
        let tx = name, tw = wOf(tx);
        const most = Math.min(240 * r, Math.max(30 * r, xb - Math.max(xa, G.x0) - 12 * r));
        if (tw > most) { const ch = Array.from(name); let k = ch.length; while (k > 1 && wOf(ch.slice(0, k).join('') + '…') > most) k--; tx = ch.slice(0, k).join('') + '…'; tw = wOf(tx); }
        if (L.studio) {
          const left = Math.max(xa, G.x0);
          window.MAPStudioEditor.groupBand(ctx, L, left, Math.min(xb, xR) - left, yT - hd.band, hd.band, tx, tw, r);
          continue;
        }
        const w = tw + 12 * r, x = Math.max(xa, Math.min(xb - w, G.x0));
        ctx.beginPath(); ctx.roundRect(x, yT - th, w, th + lw, [3 * r, 3 * r, 0, 0]); ctx.fill();
        ctx.fillStyle = L.partInk; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(tx, x + 6 * r, yT - th / 2 + 0.5 * r);
      }
    }
  }
  ctx.save(); // (the rest stays inside the rows)
  ctx.beginPath(); ctx.rect(G.x0, G.y0, G.aw, G.y1 - G.y0); ctx.clip();
  // the gaps between notes that nearly touch: a small mark in the gap, on the row of the note before
  // (only those near the view: a long song has a thousand, and this is every frame. One that comes into sight was there all along)
  const gs = mv || ln ? [] : gaps(), gA = geo.tickAt(G.x0 - 40 * r), gB = geo.tickAt(xR + 40 * r), gWas = E.gapsWas;
  E.gapsWas = gs;
  for (const { it: g, a } of presence('gap', gs.filter(g => g.to >= gA && g.from <= gB), x => x.from + '/' + x.key, gs === gWas)) {
    const x0 = geo.xOf(g.from), x1 = geo.xOf(g.to);
    if (x1 < G.x0 || x0 > xR || x1 - x0 < 2 * r) continue;
    const y = geo.yOf(g.key), h = Math.max(4 * r, G.nh * 0.5), w = Math.max(lw, Math.min(x1 - x0 - 2 * lw, 3 * r));
    ctx.globalAlpha = 0.75 * a; ctx.fillStyle = L.noteLine;
    ctx.beginPath(); ctx.roundRect((x0 + x1) / 2 - w / 2, y - h / 2, w, h, w / 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // the phonemes typed by the user: small gray text above their notes
  if (G.rowH >= 12 * r) {
    const fs = Math.round(Math.max(9 * r, Math.min(11 * r, G.rowH * 0.6)) * 10) / 10;
    ctx.font = '400 ' + fs + 'px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = L.muted;
    for (const n of ns) {
      if (!n.phon) continue;
      const Bx = box(n), gx = GL.by.get(n.id);
      if (gx) { Bx.x = G.playX + (gx.s - G.now) * G.pps; Bx.y = Math.round(G.y0 + (G.hi - gx.p) * G.rowH); ctx.globalAlpha = gx.a; } else ctx.globalAlpha = 1;
      if (Bx.x > xR || Bx.x + Math.max(Bx.w, 120 * r) < G.x0) continue;
      ctx.fillText(String(n.phon), Bx.x + 2 * r, Bx.y - 3 * r);
    }
    ctx.globalAlpha = 1;
  }
  if (D && (mv || ln || D.k === 'draw' || D.k === 'erase')) {
    // Drawing and dragging use the same borderless fill as a selected Studio
    // note. Classic keeps its translucent previews and dashed erase edge.
    const preview = (B, alpha, dim = false) => {
      ctx.globalAlpha = L.studio && !dim ? 1 : alpha;
      ctx.fillStyle = dim ? L.bg : L.noteSel;
      if (L.studio) {
        L.fillNote(ctx, B.x, B.y, B.w, B.h, r);
        return;
      }
      const erase = D.k === 'erase', pad = erase ? r : 0;
      ctx.beginPath(); ctx.roundRect(B.x - pad, B.y - pad, B.w + 2 * pad, B.h + 2 * pad, B.rd); ctx.fill();
      if (erase) {
        ctx.globalAlpha = 0.9; ctx.strokeStyle = L.ink; ctx.lineWidth = r; ctx.setLineDash([4 * r, 3 * r]); ctx.stroke(); ctx.setLineDash([]);
      } else if (!dim) {
        ctx.globalAlpha = 1; ctx.lineWidth = lw; ctx.strokeStyle = L.noteLine; ctx.stroke();
      }
    };
    if (D.k === 'draw') preview(box(D), 0.9);
    else if (D.k === 'erase') {
      for (const n of ns) if (D.ids.has(n.id)) preview(box(n), 0.6, true);
    } else {
      for (const n of ns) if (D.ids.has(n.id)) preview(box(n), 0.45, true);
      for (const n of ns) {
        if (!D.ids.has(n.id)) continue;
        preview(mv ? box(n, D.dOn, D.dKey) : box(n, 0, 0, D.d, D.edge), 0.85);
      }
    }
  }
  for (const { it: D1, a } of presence('marq', D && D.k === 'marq' ? [D] : [], () => 1)) { // (the area being selected: a faint light box with a thin light edge)
    const x0 = geo.xOf(D1.a.tick), x1 = geo.xOf(D1.b.tick), y0 = geo.yOf(D1.a.keyF), y1 = geo.yOf(D1.b.keyF);
    ctx.globalAlpha = 0.14 * a; ctx.fillStyle = L.acc; ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.globalAlpha = 0.85 * a; ctx.strokeStyle = L.acc; ctx.lineWidth = lw; ctx.strokeRect(Math.round(Math.min(x0, x1)) + 0.5, Math.round(Math.min(y0, y1)) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0));
  }
  ctx.globalAlpha = 1;
  const T = E.tools.get(E.tool);
  if (T && T.paint) { ctx.save(); try { T.paint(ctx, G); } catch (e) {} ctx.restore(); }
  ctx.restore();
  ctx.restore();
  paintRend(ctx, G, L, hd); // ((1.1.1, r5 look) the ruler's line over what the singer has still to render
  paintView(ctx, G, L, hd); // ((1.1.1, roll) the scrollbar along the roll's bottom, the playhead's dim preview
  for (const p of E.panels) {
    if (!(p.open || p.out) || !p.box || (p.side ? p.box.h : p.vis) < 2) continue;
    ctx.save();
    ctx.beginPath(); ctx.rect(p.box.x, p.box.y, p.box.w, p.side ? p.box.h : p.vis); ctx.clip();
    // ((1.0.29, sv2 look) a panel's own ground, a thin line over it — (1.1.1, round 4) a bottom panel's is a see-through
    // veil: the roll's ground and the singer's portrait show through it, its curves and words read over it)
    ctx.globalAlpha = p.side ? 1 : L.veil; ctx.fillStyle = L.panel; ctx.fillRect(p.box.x, p.box.y, p.box.w, p.box.h); ctx.globalAlpha = 1;
    ctx.fillStyle = L.line; ctx.fillRect(p.box.x, p.box.y, p.box.w, lw);
    try { if (p.def.paint) p.def.paint(ctx, p.box, G); } catch (e) {}
    ctx.restore();
  }
  sidePaint(ctx, G); // (1.0.29, side panels) the ground under the column and the icon bar
  paintInput(ctx, G); // (1.0.29, sv2 input) a pressed key of the keyboard
  if (E.lyric) placeLyric();
}
/* ---- (1.0.29, sv2 look) what the page's Edit-mode drawing (index.html rollSv2Under / rollSv2Over) asks ---- */
/* ((1.1.1, round 4) The editor wears the app's own colors: the page's six theme colors are read (now and again: tick,
   and when the computer goes light or dark) and the palette follows them — the roll is drawn again, the other files'
   drawing reads the new look() by itself. */
function themeSync() {
  try {
    if (typeof document === 'undefined' || typeof getComputedStyle !== 'function' || !document.documentElement) return false;
    const cs = getComputedStyle(document.documentElement), v = {};
    for (const k of ['bg', 'fg', 'muted', 'line', 'accent', 'surface']) v[k] = String(cs.getPropertyValue('--' + k) || '').trim();
    const key = JSON.stringify(v);
    if (key === E.themeKey) return false;
    E.themeKey = key;
    if (!P.setTheme(v)) return false;
    return true;
  } catch (e) { return false; }
}
/* The colors: the editor's palette (the app's theme colors) and the edited part's notes in its track's color (P.look). t: another part's. */
function look(t) {
  const L = P.look(t == null || !E.H || !E.H.color ? colNow() : E.H.color(t));
  const studio = typeof window !== 'undefined' && window.MAPStudioEditor;
  return studio?.enabled && E.on ? studio.paintStyle(L, t == null ? E.t : t) : L;
}
/* The gaps marked between notes (ticks; ids of the notes before and after): none longer than a 16th note. */
function gaps() { // ((1.0.29, side panels) Settings: Show Silence Indicators)
  if (!E.part || E.side.prefs.gaps === false) return [];
  // ((1.1.5, speed) made once a change of the part (its session's version: every change, a dragged note's too), not at
  // every frame and every pointer move over all its notes; a session that has no version: as before, each time)
  const ns = notes(), ver = E.session && typeof E.session.version === 'function' ? E.session.version() : -1, most = E.part.tpq / 4, c = E.gaps;
  if (ver >= 0 && c && c.part === E.part && c.ns === ns && c.ver === ver && c.n === ns.length && c.most === most) return c.out;
  const out = P.gapsOf(ns, most);
  E.gaps = ver >= 0 ? { part: E.part, ns, ver, n: ns.length, most, out } : null;
  return out;
}
function gapAt(tick, keyF) { for (const g of gaps()) if (tick > g.from && tick < g.to && Math.abs(keyF - g.key) <= 0.5) return g; return null; }
/* The upright lines across the notes' area this frame: [{ x, k: 0 a bar · 1 a beat · 2 a grid line, n: a bar's number
   from 1 }] — the bars and beats by the part's time signatures, the grid by Grid (lines closer than 6 px are left out).
   (0.5: a line drawn on the area's first pixel is in it: while the song played, bar 1 and its number flickered.) */
function lines(G) {
  if (!E.on || !E.part || !G) return [];
  const was = E.G; E.G = G;
  try {
    const a = geo.tickAt(G.x0 - 0.5), b = geo.tickAt(G.x0 + G.aw), r = G.r || 1, qpx = (geo.xOf(a + E.part.tpq) - geo.xOf(a)) / r;
    let div = gridDiv();
    if (div !== 'bar') { const step = P.stepOf(E.part, div, a); if (qpx * step / E.part.tpq < 6) div = P.adaptive(qpx, 6); }
    return P.rulerLines(E.part, a, b, div, 900).map(l => ({ x: Math.round(geo.xOf(l.tick)), k: l.k, n: l.k === 0 ? l.bar + 1 : 0 }));
  } catch (e) { return []; } finally { E.G = was || G; }
}
/* ---- ((1.1.15) WHAT CHANGES ON THE ROLL GLIDES THERE ----
   In the Studio layout with motion on (MAPMotion.live; else everything below answers as it is now, at once), 220 ms, the
   Files list's curve. The roll is looked at every frame anyway (drawRoll), so nothing here has a timer of its own.
   - eased(name, v, held): a number on its way to v; held: it is at the pointer now, so it is v at once.
   - presence(name, list, keyOf, there): (there: what is new in the list only came into sight) what shows on the roll now → [{ it, a }]: each with how much of it is there; one that is
     no longer in the list goes on in the answer until it has faded.
   - glide(): the notes of the part edited that are on their way (null: none): moved by the arrow keys, an undo, a drag let
     go with Esc — from where they were; new ones fade in, deleted ones out; chosen and muted change color; a changed word
     fades over. What the pointer drags is at the pointer. A split or a merge leaves the picture where it was: the notes
     in the same place don't move. ride: those that change their row only: the pitch line over them goes along. */
const MV = () => { const m = typeof window !== 'undefined' ? window.MAPMotion : null; return m && m.live && m.live() && m.curves && m.ms ? m : null; };
const wayOf = (t0, now, m) => { if (!m) return 1; const x = (now - t0) / m.ms.fade; return x >= 1 ? 1 : x > 0 ? m.curves.files(x) : 0; };
const EASED = new Map(), PRES = new Map();
function eased(name, v, held) {
  const now = nowMs(), m = MV();
  let x = EASED.get(name);
  if (!m || !x || held || now - x.seen > 500) { EASED.set(name, { from: v, to: v, t0: -1e9, seen: now }); return v; } // (not looked at for a while: nothing of it was in sight)
  const cur = x.from + (x.to - x.from) * wayOf(x.t0, now, m);
  x.seen = now;
  if (x.to === v) return cur;
  x.from = cur; x.to = v; x.t0 = now;
  return cur;
}
function presence(name, list, keyOf, there) {
  const now = nowMs(), m = MV();
  if (!m) { PRES.delete(name); return list.map(it => ({ it, a: 1 })); }
  let S = PRES.get(name);
  const first = !S || now - S.seen > 500;
  if (first) PRES.set(name, (S = { m: new Map(), seen: now }));
  S.seen = now;
  if (!list.length && !S.m.size) return [];
  const here = new Set(), out = [], cur = x => x.from + (x.to - x.from) * wayOf(x.t0, now, m), turn = (x, to) => { if (x.to !== to) { x.from = cur(x); x.to = to; x.t0 = now; } };
  for (const it of list) {
    const k = keyOf(it), x = S.m.get(k);
    here.add(k);
    if (!x) S.m.set(k, { it, from: first || there ? 1 : 0, to: 1, t0: now }); else { x.it = it; turn(x, 1); }
  }
  for (const [k, x] of S.m) {
    if (!here.has(k)) turn(x, 0);
    const a = cur(x);
    if (x.to === 0 && a <= 0.002) S.m.delete(k); else out.push({ it: x.it, a });
  }
  return out;
}
const GL = { ses: null, ver: -1, was: null, st: new Map(), sel: null, seln: 0, by: new Map(), gone: [], hand: false, page: null, pageT: -1, at: null }, GL_MOST = 2500;
const glLab = (ms, key) => { // (the page's note there as it was drawn in the last frame, or null)
  const N = GL.page, s = ms / 1000;
  if (!N) return null;
  let lo = 0, hi = N.length;
  while (lo < hi) { const c = (lo + hi) >> 1; if (N[c].s < s - 0.0015) lo = c + 1; else hi = c; }
  for (let i = lo; i < N.length && N[i].s <= s + 0.0015; i++) if (N[i].t === GL.pageT && Math.round(N[i].p) === key) return N[i];
  return null;
};
const glState = n => { const over = GL.over; return (E.sel.has(n.id) ? 1 : 0) | (P.isMuted(n) || (over && P.rpUnder(over, n.on) >= 0) ? 2 : 0); };
/* one of them as it is now: s, e, p (song seconds, the row), a (how much of it is there), sk (how far its color has come from
   state s0), wk (how far its word has come from the page note w0's) */
function glNow(x, now, m) {
  const k = wayOf(x.t0, now, m), F = x.f, T = x.to;
  x.s = F.s + (T.s - F.s) * k; x.e = F.e + (T.e - F.e) * k; x.p = F.p + (T.p - F.p) * k; x.a = F.a + (T.a - F.a) * k;
  x.sk = wayOf(x.st0, now, m); x.wk = wayOf(x.wt0, now, m);
  return k >= 1 && x.sk >= 1 && x.wk >= 1;
}
function glide() {
  const m = MV(), S = E.session, now = nowMs(), G = E.G;
  if (!m || !G || !E.on || !E.part || !S || typeof S.version !== 'function' || !look().studio) { GL.ses = null; GL.was = null; GL.by.clear(); GL.gone.length = 0; GL.page = null; return null; }
  const ns = notes(), v = S.version(), d = E.drag, live = !!(d && ((d.d && d.d.live) || d.k === 'tool')), sc = E.H.getScore(), hand = GL.hand;
  const place = n => ({ s: secOf(n.on), e: secOf(n.on + n.dur), p: n.key, a: 1 });
  const entry = (n, f) => { let x = GL.by.get(n.id); const to = place(n); if (!x) GL.by.set(n.id, (x = { id: n.id, f: f || to, to, o: f ? f.p : to.p, t0: f ? now : -1e9, st0: -1e9, wt0: -1e9, s0: 0, st: glState(n), w0: null })); else { x.o = x.to.p; x.to = to; if (f) { x.f = f; x.t0 = now; } } return x; }; // (o: the row it was on, where the line it had stands)
  const states = (olds) => { // (what is chosen, what is muted: by the notes that are, against what it was)
    const st = new Map();
    for (const n of ns) { const k = glState(n); if (k) st.set(n.id, k); }
    const was = GL.st, a = (E.vs || 0) - 1, b = (E.vs || 0) + (E.secs || 14) + 1;
    let left = GL_MOST;
    if (olds) for (const n of ns) {
      const o = was.has(n.id) ? was.get(n.id) : olds.has(n.id) ? olds.get(n.id) : 0, k = st.get(n.id) || 0;
      if (o === k || left <= 0 || secOf(n.on) > b || secOf(n.on + n.dur) < a) continue;
      left--;
      const x = entry(n);
      x.s0 = x.st0 > 0 && x.sk < 0.5 && x.st === o ? x.s0 : o; x.st = k; x.st0 = now;
    }
    GL.st = st; GL.sel = E.sel; GL.seln = E.sel.size;
  };
  GL.hand = false;
  if (GL.ses !== S || !GL.was) { GL.ses = S; GL.by.clear(); GL.gone.length = 0; GL.was = ns.slice(); GL.ver = v; GL.over = rpOverOpen(true); states(null); }
  else if (v !== GL.ver) {
    GL.ver = v; GL.over = rpOverOpen(true);
    const olds = new Map();
    if (live) for (const x of GL.by.values()) x.t0 = -1e9; // (dragged: at the pointer)
    else {
      const old = new Map(), add = [], mov = [], del = [], rows = l => { const by = new Map(); for (const n of l) { let r = by.get(n.key); if (!r) by.set(n.key, (r = [])); r.push(n); } return by; };
      for (const n of GL.was) old.set(n.id, n);
      for (const n of ns) { const o = old.get(n.id); if (!o) add.push(n); else { old.delete(n.id); if (o !== n && (o.on !== n.on || o.dur !== n.dur || o.key !== n.key || o.lyric !== n.lyric)) mov.push([o, n]); } }
      for (const o of old.values()) del.push(o);
      const pair = new Map(), k3 = n => n.on + '/' + n.dur + '/' + n.key;
      for (const o of del) pair.set(k3(o), o);
      let wasRows = null, nowRows = null;
      // (is this stretch of the row full of notes? then what goes or comes there changes nothing of the picture)
      const full = (by, n, a, b) => { let to = a; for (const q of by.get(n.key) || []) { if (q.on > to + 1) { if (q.on >= b) break; continue; } to = Math.max(to, q.on + q.dur); } return to >= b - 1; };
      const under = n => { for (const q of (wasRows || (wasRows = rows(GL.was))).get(n.key) || []) if (q.on <= n.on && q.on + q.dur > n.on) return q; return null; };
      if (add.length + mov.length + del.length <= GL_MOST) {
        for (const n of add) {
          const o = pair.get(k3(n)), sel = hand && E.sel.has(n.id);
          if (o) { pair.delete(k3(n)); olds.set(n.id, GL.st.get(o.id) || 0); if (o.lyric !== n.lyric) mov.push([o, n]); continue; } // (the same note, made anew)
          if (sel || hand) { olds.set(n.id, glState(n)); continue; } // (drawn or put there by hand: it stood there already)
          if (full(wasRows || (wasRows = rows(GL.was)), n, n.on, n.on + n.dur)) { const q = under(n); if (q) { olds.set(n.id, GL.st.get(q.id) || 0); const x = entry(n); x.w0 = { lab: '' }; x.wt0 = now; } continue; } // (a piece of a note that was there: only its word is new)
          olds.set(n.id, glState(n));
          entry(n, Object.assign(place(n), { a: 0 }));
        }
        for (const o of del) {
          if (pair.get(k3(o)) !== o || full(nowRows || (nowRows = rows(ns)), o, o.on, o.on + o.dur)) { GL.by.delete(o.id); continue; }
          const x = GL.by.get(o.id), f = x ? { s: x.s, e: x.e, p: x.p, a: x.a } : place(o);
          GL.by.delete(o.id);
          if (hand && GL.dim && GL.dim.has(o.id)) f.a = 0.4; // (it was dimmed under the eraser already)
          GL.gone.push({ id: o.id, f, to: Object.assign({}, f, { a: 0 }), t0: now, st0: -1e9, wt0: -1e9, s0: 0, st: GL.st.get(o.id) || 0, w0: null, page: glLab(secOf(o.on) * 1000, Math.round(o.key)) });
        }
        for (const [o, n] of mov) {
          let geo2 = (o.on !== n.on || o.dur !== n.dur || o.key !== n.key) && !(hand && E.sel.has(n.id));
          if (geo2 && o.key === n.key) {
            const a = Math.min(o.on, n.on), b = Math.max(o.on + o.dur, n.on + n.dur);
            if (full(nowRows || (nowRows = rows(ns)), n, a, b) && full(wasRows || (wasRows = rows(GL.was)), n, a, b)) geo2 = false; // (split, merged: the same stretch is still full)
          }
          const x0 = GL.by.get(n.id), f = geo2 ? (x0 ? { s: x0.s, e: x0.e, p: x0.p, a: x0.a } : place(o)) : null, x = entry(n, f);
          if (!geo2) { x.t0 = -1e9; x.to = place(n); }
          if (o.lyric !== n.lyric) { x.w0 = glLab(secOf(o.on) * 1000, Math.round(o.key)) || { lab: '' }; x.wt0 = now; }
        }
      }
    }
    GL.was = ns.slice();
    states(olds);
  } else if (GL.sel !== E.sel || GL.seln !== E.sel.size) states(new Map());
  GL.dim = d && d.d && d.d.k === 'erase' ? new Set(d.d.ids) : live ? GL.dim : null;
  if (sc) { GL.page = sc.notes; GL.pageT = E.t == null ? 0 : E.t; }
  if (!GL.by.size && !GL.gone.length) return null;
  let a = Infinity, b = -Infinity;
  const at = new Map(), ride = [];
  for (const [id, x] of GL.by) {
    if (glNow(x, now, m)) { GL.by.delete(id); continue; }
    if (Math.abs(x.p - x.to.p) > 1e-4 && Math.abs(x.s - x.to.s) < 1e-4) ride.push({ a: x.to.s, b: x.to.e, d: x.p - x.to.p, o: x.p - x.o });
    a = Math.min(a, x.to.s); b = Math.max(b, x.to.s);
    const ms = Math.round(x.to.s * 1000);
    for (let i = -1; i <= 1; i++) { let q = at.get(ms + i); if (!q) at.set(ms + i, (q = new Map())); q.set(Math.round(x.to.p), x); }
  }
  GL.gone = GL.gone.filter(x => !glNow(x, now, m));
  if (!GL.by.size && !GL.gone.length) return null;
  const t = E.t == null ? 0 : E.t;
  ride.sort((p, q) => p.a - q.a);
  return { a, b, gone: GL.gone, ride, of: n => { if (n.t !== t) return null; const q = at.get(Math.round(n.s * 1000)); return (q && q.get(Math.round(n.p))) || null; } };
}
/* The pitch line changed (an edit, the singer's sound measured): the line it was → { c, r (the part's own line, the measured
   stretches), k: how far the new one has come }; null: only the line as it is. While something is dragged, at once. */
const LF = { ses: null, c: null, sig: null, r: null, old: null, t0: 0 };
function lineFade(c, r) {
  const m = MV(), now = nowMs(), own = rpEntry(E.choice, false), sig = own && rpOn() ? rpRoot(own.segs) : null, d = E.drag; // ((1.1.15) rpRoot: a line that only grew as the singer sings is the same line: no fade of all of it, 20 times a second
  if (!m || LF.ses !== E.session || (d && d.k !== 'pan' && d.k !== 'seek' && d.k !== 'hbar') || now - LF.seen > 500) LF.old = null;
  else if (LF.c !== c || LF.sig !== sig) { LF.old = { c: LF.c, r: LF.r }; LF.t0 = now; }
  LF.ses = E.session; LF.c = c; LF.sig = sig; LF.r = r; LF.seen = now;
  if (!LF.old) return null;
  const k = wayOf(LF.t0, now, m);
  if (k >= 1) { LF.old = null; return null; }
  return { c: LF.old.c, r: LF.old.r, k };
}
/* A page note's state while it is drawn → 0 as it is · 1 selected · 2 muted · 3 both; null: nothing selected or muted
   (ask once a frame). The page's notes carry no ids: found by their part, their start (to a millisecond) and their key. */
function noteState() {
  if (!E.on || !E.part) return null;
  // ((1.1.5, speed) found by the ms of its start (a number), then by its key as text — the same match as the text
  // "ms/key" it was, without making that text for every note drawn, every frame: only a note starting at a marked ms
  // has its key written out)
  const by = new Map(), t = E.t == null ? 0 : E.t, over = rpOverOpen(true); // ((1.1.5, wf-rp) round 9 #7: a note under a later part of its VOCALOID7 track is not sung — drawn as a muted one
  for (const n of notes()) {
    const st = (E.sel.has(n.id) ? 1 : 0) | (P.isMuted(n) || (over && P.rpUnder(over, n.on) >= 0) ? 2 : 0);
    if (!st) continue;
    const k = Math.round(secOf(n.on) * 1000), key = String(n.key);
    for (let d = -1; d <= 1; d++) { let m = by.get(k + d); if (!m) by.set(k + d, (m = new Map())); m.set(key, st); }
  }
  if (!by.size) return null;
  return n => { if (n.t !== t) return 0; const m = by.get(Math.round(n.s * 1000)); return (m && m.get(String(Math.round(n.p)))) || 0; };
}
/* (1.0.29, sv2 input) The wheel over the pointer layer, as in Synthesizer V Studio 2: the wheel alone scrolls the rows
   (three a notch), Ctrl+wheel (and a pinch) zooms time. Shift+wheel and a sideways wheel scroll through the song —
   ((1.1.1, roll) the editor's view, here; they were the page's, which moved the song itself). No zoom of the rows by the wheel. */
function wheel(e) {
  if (!E.on || !E.G) return;
  if (E.menu) menuClose();
  const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); zoom(Math.exp((e.deltaY || e.deltaX) * k * 0.0022), wheelX(e), { now: e.deltaMode === 0 && Math.abs(e.deltaY || e.deltaX) < 40 }); return; } // ((1.1.1, roll) about the mouse; ((tlq-motion) now: a pinch's or a trackpad's small steps stay under the fingers)
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { // ((1.1.1, roll) Shift+wheel and a sideways wheel: the VIEW goes along the song (the playhead stays) — was the page's: the song itself moved
    e.stopPropagation(); if (e.cancelable && e.preventDefault) e.preventDefault();
    const G = E.G, d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, px = d * (e.deltaMode === 1 ? 100 / 3 : e.deltaMode === 2 ? G.aw / (G.r || 1) : 1);
    if (!px || !(G.pps > 0) || E.vs == null) return;
    const from = E.vsGoal != null ? E.vsGoal : E.vs;
    E.vsGoal = P.clampStart(from + px * (G.r || 1) / G.pps, E.secs, viewEnd(G));
    if (Math.abs(d) < 40 && e.deltaMode === 0) E.vs = E.vsGoal; // (a trackpad's small steps: at once, under the fingers; a mouse's notches glide)
    scrolled();
    return;
  }
  e.stopPropagation();
  const m = e.deltaMode === 0 && Math.abs(e.deltaY) < 40 ? null : MO(); // ((tlq-motion) the Studio layout: a notch of the rows glides (a trackpad's small steps: at once)
  if (!(m && m.rowsBy(VM, -e.deltaY * k / 100 * 3))) E.top -= e.deltaY * k / 100 * 3;
}
const wheelX = e => { try { const x = E.H.lpoint(e).x * (E.G.r || 1); return isFinite(x) ? x : null; } catch (er) { return null; } };
const dialogUp = () => { try { return typeof document !== 'undefined' && typeof document.querySelector === 'function' && !!document.querySelector('dialog[open]'); } catch (e) { return false; } };
const colorUp = () => { try { const c = document.getElementById('tlqColors'); return !!c && !c.hidden; } catch (e) { return false; } };
/* ((1.1.5) A key of an input method at work (Japanese, Chinese, Korean typing): its Enter takes the word it made, its
   Escape drops it — not the box's own Enter / Escape / Tab (the box closed, and the word was lost or half made) */
const imeOn = e => !!e && (e.isComposing === true || e.keyCode === 229);
/* The keys (the page's keydown asks first): true — the editor took it, or keeps it from the player's shortcuts. Space
   is the player's (play / pause), Ctrl+S too (Save the project), and typing anywhere is left alone.
   (1.0.29, sv2 input) Studio 2's shortcuts (P.SHORTCUTS): a key is a command, run() does it. A tool's keyAlt ('1' …)
   is Alt+that digit; a tool's or a panel's `shortcut` ('Ctrl+B') and a command another file registered
   (registerCommand) are found the same way; a panel's single letter still opens it. */
/* ((1.1.15) The walk with the keys. The editor's parts from the top down as they stand now (the cards, the Arrangement and
   the lanes can be moved), the side bar last; el: the part, of: what Tab can reach in it. */
const REACH = 'button,input,select,textarea,summary,a[href],[tabindex]';
const reachIn = el => [...el.querySelectorAll(REACH)].filter(x => x.tabIndex >= 0 && !x.disabled && !x.closest('[inert]') && x.getClientRects().length > 0 && (x.checkVisibility ? x.checkVisibility({ visibilityProperty: true }) : getComputedStyle(x).visibility !== 'hidden'));
function walkAreas() {
  if (typeof document === 'undefined' || !document.querySelector) return [];
  const top = el => (el.id === 'stInspector' ? 1e6 : el.getBoundingClientRect().top);
  return ['#vtBar', '#vtTr', '#vaRoot', '#tqDock', '#veBar', '#veStrip', '#veLayer', '#stInspector'].map(q => document.querySelector(q)).filter(Boolean)
    .map(el => ({ el, of: reachIn(el), y: 0 })).filter(a => a.of.length).map(a => { a.y = top(a.el); return a; }).sort((a, b) => a.y - b.y);
}
/* F6 / Shift+F6: into the next part (Tab on the roll is the next note, so the walk through the buttons needs a way in) */
function focusArea(dir) {
  const areas = walkAreas(), n = areas.length;
  if (!n) return false;
  const i = areas.findIndex(a => a.el.contains(document.activeElement));
  areas[i < 0 ? (dir > 0 ? 0 : n - 1) : (i + dir + n) % n].of[0].focus();
  return true;
}
/* Tab / Shift+Tab at the end of a part: on to the next one as they are seen, and round (the page's own order is another one,
   and at its end nothing had the focus: the next Tab chose another note). Within a part the browser's own step.
   What is outside of them (a docked plugin's window, a notice) comes after the side bar. */
function walkTab(e) {
  if ((e.key !== 'Tab' && e.key !== 'F6') || e.ctrlKey || e.metaKey || e.altKey || !E.on || !E.ext || E.menu || dialogUp() || colorUp()) return;
  if (e.key === 'F6') { if (focusArea(e.shiftKey ? -1 : 1)) { e.preventDefault(); e.stopPropagation(); } return; } // (here, not in key(): from a list or a box too)
  if (!TLQ()) return;
  const cur = document.activeElement, dir = e.shiftKey ? -1 : 1;
  if (!cur || cur === document.body || cur === E.el.layer || cur.closest('.st-win,.ve-menu,.vt-menu,[popover],.ve-lyric')) return;
  const areas = walkAreas(), a = areas.find(x => x.el.contains(cur));
  if (a) { const i = a.of.indexOf(cur); if (i < 0 || a.of[i + dir]) return; }
  const L = areas.flatMap(x => x.of).concat(reachIn(document.body).filter(x => !areas.some(q => q.el.contains(x)) && !x.closest('.st-win,.ve-menu,.vt-menu,[popover]'))), i = L.indexOf(cur), n = L.length;
  if (i < 0 || n < 2) return;
  const to = L[(i + dir + n) % n];
  e.preventDefault(); e.stopPropagation();
  to.focus();
  if (to.tagName === 'INPUT' && /^(text|number|search|)$/.test(to.type) && to.select) to.select();
}
function key(e) {
  if (!E.on || !E.part || E.away) return false; // ((1.1.1, round 2) the roll isn't drawn (hidden by the layout, a video…): the editor is out of sight, its keys go to the page
  const t = e.target, tag = t && t.tagName, k = e.key;
  if (dialogUp()) return false; // ((1.1.1) a dialog of the page is up (the voice picker…): its keys, never the notes' Delete behind it)
  if (tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable) || (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes(t.type))) return false;
  if (tag === 'INPUT' && t.type === 'range' && /^(Arrow|Home$|End$|Page)/.test(String(k))) return false; // ((1.1.5, wf-ui) a slider reached with Tab keeps only its own keys (the page's rule): Ctrl+Z, Delete … did nothing there
  if (tag === 'SUMMARY' && (k === ' ' || k === 'Enter') && !t._byPointer) return true; // ((1.1.15) a heading reached with the keys folds (Space played the song, Enter opened the note's word)
  const ks = P.keyOf(e), cmd = ks ? KEY_CMD.get(ks) || null : null;
  if (cmd === 'play' || ks === 'Ctrl+S') return false;
  if (E.hold || E.wait) { e.preventDefault(); return true; } // ((1.1.1) the track's voice is being changed: the part holds still — a Delete or an arrow went to the session being swapped out; (1.1.5, solid) the same while another part is on its way in)
  if ((cmd === 'nextNote' || cmd === 'prevNote') && t && t !== E.el.layer && t !== document.body && t.closest && t.closest('a,button,input,select,summary,[tabindex],[role=button],[role=slider],[role=tab]')) return false; // (Tab on a control, whatever it is made of: the focus moves on; on the page itself and on the roll it is the next note)
  if ((k === 'Enter') && tag === 'BUTTON') return true; // (the button's own)
  if (/^F\d+$/.test(k) && k !== 'F2') return false;
  if (E.menu) { if (menuKey(e)) e.preventDefault(); return true; }
  if (colorUp()) { if (k === 'Tab') return false; e.preventDefault(); return true; } // ((1.1.15) a track's color being picked: the same (Delete took the chosen note behind the card; its own Escape closes it)
  if (E.ext && E.ext.key) { let r = false; try { r = E.ext.key(e, ks, cmd); } catch (er) {} if (r) { e.preventDefault(); return true; } } // ((tlq-tools) the Studio editor's own key map (studio-tlq-tools.js) is asked first)
  let done = true;
  const T = [...E.tools.values()].find(x => (x.keyAlt != null && ks === 'Alt+' + String(x.keyAlt).toUpperCase()) || (x.shortcut && keyNorm(x.shortcut) === ks));
  const Pn = E.panels.find(x => x.def.shortcut && keyNorm(x.def.shortcut) === ks);
  if (T) { if (!e.repeat) setTool(T.id); }
  else if (Pn) { if (!e.repeat) Pn.api.toggle(); }
  else if (cmd) { if (e.repeat && !/^(undo|redo|up|down|octaveUp|octaveDown|forward|backward|nextNote|prevNote|lyricsRight|lyricsLeft)$/.test(cmd)) done = true; else done = run(cmd, { e }) !== null; }
  else if (ks === 'Enter' || ks === 'F2') { if (dragOpen()) say('Let go of the notes first', 1400); else { const n = notes().find(x => E.sel.has(x.id)); if (n) lyricOpen(n.id); } } // ((1.1.5, wf-ui) not in the middle of a note drag (as run's DRAG_OK): the word typed went into the drag's step and was gone at the next move
  else if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && k.length === 1) {
    const K = k.toLowerCase(), T1 = [...E.tools.values()].find(x => x.key && x.key.toLowerCase() === K), P1 = E.panels.find(x => x.def.key && x.def.key.toLowerCase() === K);
    if (T1) setTool(T1.id); else if (P1) P1.api.toggle(); else done = false;
  } else done = false;
  if (done) e.preventDefault();
  return true; // (in edit mode the player's other shortcuts are off)
}

/* ---- the editing itself ---- */
const selTell = () => { const a = [...E.sel]; emit('sel', a); emit('selection', a); };
/* ((1.1.5) only notes that are there: a Shift / Ctrl marquee kept the selection it started with, and a note taken away
   meanwhile (Ctrl+Z during the drag) came back into the selection — "2 notes" chosen, one of them gone) */
const onlyThere = ids => { const have = new Set(notes().map(n => n.id)); return [...ids].filter(id => have.has(id)); };
function select(ids) { E.sel = new Set(onlyThere(ids)); selTell(); ui(); }
function del(label) { if (E.sel.size) { apply({ t: 'del', ids: [...E.sel] }, label || 'Delete'); select([]); } } // ((1.1.5, wf-ui) label: a Cut is "Undo cut" (it was "Undo delete")
function copy() { const c = P.clipOf(E.part, E.sel); if (c) { E.clip = c; say(c.notes.length === 1 ? '1 note copied' : c.notes.length + ' notes copied'); } return !!c; }
function paste(tick) { // ((tlq-tools) tick: there (a right-click menu's Paste), else at the playhead
  if (!E.clip || !E.G) return;
  const at = tick != null && isFinite(tick) ? Math.max(0, Math.round(tick)) : snapT(tickOf(Math.max(0, E.G.now)));
  let add = P.clipAt(E.clip, at, E.part.tpq);
  if (E.clip.kind && P.famOf(E.clip.kind) !== P.famOf(E.part.kind)) add = P.pasteFor(add, Object.assign({}, E.clip, { tpq: E.part.tpq }), E.part.kind || 'score', VE(), capOf('mute', 'muted')); // ((1.1.5, solid) another program's notes: made this singer's
  else add = P.pasteSame(add, E.clip, (Array.isArray(E.part.noteAttrDefs) ? E.part.noteAttrDefs : []).map(d => d && d.id)); // ((1.1.5, hunt3) … the same program's, another kind of voice: what this part doesn't show stays behind
  const ids = apply({ t: 'add', notes: add }, 'Paste');
  select(ids);
  showNote(ids);
}
/* ((1.1.15) The first of these notes, brought into sight where it is out of it (what was pasted landed unseen: nothing seemed to happen). */
function showNote(ids) { const S = new Set((Array.isArray(ids) ? ids : []).map(String)), n = S.size ? notes().find(x => S.has(String(x.id))) : null; if (n) reveal(n); }
function nudge(dx, dKey) {
  if (!E.sel.size) return;
  const first = notes().find(n => E.sel.has(n.id));
  if (!first) return;
  const c = P.moveClamp(notes(), E.sel, dx * stepAt(first.on), dKey);
  if (!c.dOn && !c.dKey) return;
  apply({ t: 'move', ids: [...E.sel], dOn: c.dOn, dKey: c.dKey }, 'Move');
  const n = noteOf(first.id);
  if (n && E.G) { const rows = E.G.hi - E.G.lo + 1, m = MO(), a = m && m.goal(VM), top = a && m.active(VM) ? a.top : E.top, to = n.key > top - 1 ? n.key + 2 : n.key < top - rows + 2 ? n.key + rows - 3 : null; if (to != null && !(m && m.rowsTo(VM, to))) E.top = to; } // (the rows follow a note moved out of sight)
}
/* ((1.1.5) Undo / Redo in the middle of a note drag (the keys, the toolbar): the drag is given up first, as Escape does —
   the session's undo ended the drag's open step and took it back, and every mouse move after that added the whole move
   so far once more (nothing left to rewind): the notes ran off, a step each. Undo then stops there (what it takes back
   is the drag); Redo goes on to its step. */
const dragOpen = () => { const d = E.drag; return !!(d && d.k === 'tool' && d.d && d.d.live); };
/* ((1.1.5, wf-ui) The part holds still — its voice is being changed (E.hold) or another part is on its way in (E.wait):
   only the keys and a press on the roll were kept from it. The toolbar's Undo / Redo, the menu bar's and the right-click
   menu's commands, a double-click's lyric box, Insert Lyrics' OK, the Notes panel… still changed the part shown — a part
   its singer was letting go of: the change never reached the singer, and the part opened again later had it, or not. Now
   they wait too, and say why. stillWhy: '' — nothing holds the part. */
const stillNow = () => E.hold > 0 || E.wait > 0;
const stillWhy = () => (E.hold > 0 ? E.holdWords || 'Changing the voice…' : E.wait > 0 ? E.waitWords || 'Opening that part…' : '');
/* what may still be done meanwhile: nothing of the part changes (the playhead, the panels, the tools, the tracks' M / S) */
const STILL_OK = /^(copy|stop|seekEnd|forward|backward|loop|notesPanel|tempoLanes|arrangement|arrangeGrid|trackMute|trackSolo|trackResetMixer|goToTrack)$/;
const stillBlocks = cmd => stillNow() && !STILL_OK.test(String(cmd)) && !E.tools.has(cmd);
const DRAG_OK = /^(undo|redo|unselect|copy|stop|seekEnd|forward|backward|loop|notesPanel)$/; // ((1.1.5, wf-ui) what a key may do while notes are dragged (run)
function doUndo() { if (stillNow()) { say(stillWhy(), 1600); return; } if (dragOpen()) { cancelDrag(); return; } if (E.tstep) { trackUndo(); return; } if (fvStep()) { fvUndo(fvStep()); return; } if (madeHere()) { madeUndo(); return; } if (!E.session || (E.session.canUndo && !E.session.canUndo())) return; E.session.undo(); } // ((1.1.5, solid) a track deleted just now: that first
function doRedo() { if (stillNow()) { say(stillWhy(), 1600); return; } if (dragOpen()) cancelDrag(); if (redoTrack()) { trackRedo(); return; } if (!E.session || (E.session.canRedo && !E.session.canRedo())) return; E.session.redo(); }
/* ((1.1.15) whether the next Redo is the track's: a deleted one (E.tredo: one for all tracks), or the voice taken off the part
   that is open (fvNext: each part has its own, as its Undo is). What was undone AFTER the voice was taken off (deep: how many
   steps) comes back before the voice does. (One Undo past the voice made its Redo go: the voice, its singer's project and
   every edit since were lost, and holding Ctrl+Z was enough) */
const redoTrack = () => { if (E.tredo) return true; const q = fvNext(); return !!q && !(q.deep > 0 && E.session.canRedo && E.session.canRedo()); };
function cancelDrag() { const d = E.drag; E.drag = null; dropDrag(d); ui(); }
/* ((1.1.1) A drag given up — Escape, a cancelled pointer, another tool picked by its keys, the end of the editing: a
   note drag goes back to how it was and its undo step is closed (left open, the edits after it were neither sent to the
   singer nor undone on their own until the next drag), and a tool or panel of another file lets go of what it draws
   (its cancel(): vocalcurves.js's pitch stroke stayed on the roll, and kept the page's right-click menus away). */
const PLAIN_TOOL = /^(select|draw|studioSplit)$/; // ((1.1.15) the tools that lay nothing of their own over the roll (the others: points, dials, the volume line and its scale)
function dropDrag(d) {
  if (!d) return;
  if (d.k === 'tool') { baseCancel(d.T.d); d.T.d = null; try { if (d.T.cancel) d.T.cancel(); } catch (e) {} }
  else if (d.k === 'panel') { try { if (d.p.def.cancel) d.p.def.cancel(); } catch (e) {} }
}
function setTool(id) { const as = E.ext && E.ext.toolAs; if (as && as[id] && E.tools.has(as[id])) id = as[id]; /* ((1.1.15) the Studio layout's own tool for the same job */ if (!E.tools.has(id)) return; if (id !== E.tool && !(PLAIN_TOOL.test(id) && PLAIN_TOOL.test(E.tool))) rollFade(); const d = E.drag; E.drag = null; dropDrag(d); E.tool = id; emit('tool', id); ui(); cursor(null); hintAt(null); }

/* ---- (1.0.29, sv2 input) Studio 2's commands: the keys (key()) and the right-click menus run them by name ---- */
const hasAttr = id => !!(E.part && Array.isArray(E.part.noteAttrDefs) && E.part.noteAttrDefs.some(d => d && d.id === id));
/* (1.0.29, all singers) Can this part's singer do it — and if not, the one plain line that says so? The core's caps
   (MAPVocalEdit.caps / capsWhy: every singer's adapter says what it can do); before the core has them: by the part's
   own note settings. */
const capOf = (key, attr) => { const v = VE(); try { if (v && typeof v.caps === 'function' && E.part) return !!v.caps(E.part)[key]; } catch (e) {} return hasAttr(attr || key); };
const whyNot = (key, plain) => { const v = VE(); try { const w = v && typeof v.capsWhy === 'function' && E.part ? v.capsWhy(E.part, key) : ''; if (w) return w; } catch (e) {} return plain; };
const chosen = () => notes().filter(n => E.sel.has(n.id));
/* ((1.1.5, wf-ui) what the part's singer can do, as the side panels have it (the core's caps; without the core: the
   adapters' as before — never no for want of a note setting's def, as capOf says) */
const capNow = k => { try { return sideFacts().caps[k] !== false; } catch (e) { return true; } };
/* The song goes by so many seconds (the page's smooth scroll, where it is there), or to a place. ((1.1.1, roll) Now by
   its place: seekAbs — and the view follows the playhead where it goes out of sight.) */
function panBy(s) { if (E.G) seekAbs(Math.max(0, E.G.now + s)); }
function playhead(dir) { // (Move Playhead Forward / Backward: a grid step, onto the grid)
  const G = E.G;
  if (!G || !E.part) return;
  const now = tickOf(Math.max(0, G.now)), step = stepAt(now), on = Math.round(now / step) * step;
  let to = dir > 0 ? on + step : on - step;
  if (Math.abs(on - now) > step * 0.02) to = dir > 0 ? Math.ceil(now / step) * step : Math.floor(now / step) * step; // (off the grid: the next line that way)
  seekAbs(secOf(Math.max(0, to))); // ((1.1.1, roll) by its place: the view goes with it past an edge
}
function duplicate() {
  const add = P.dupOf(E.part, E.sel);
  if (add) select(apply({ t: 'add', notes: add }, 'Duplicate'));
  if (add && add.later) say('Copies put after the next notes: no room right after the chosen ones', 2600); // ((1.1.5, hunt4) dupOf
}
function quantize() {
  if (!E.sel.size) return;
  const d = gridDiv(), v = VE(), sn = t => (v && v.snap ? v.snap(E.part, t, d) : P.snap(E.part, t, d)); // (the grid's own lines, whatever the magnet says)
  const ops = P.quantOps(notes(), E.sel, sn, Math.max(minDur(), Math.round(P.stepOf(E.part, d, 0)) || minDur()));
  if (ops.length) apply(ops, 'Snap to grid'); else say('Already on the grid', 1600);
}
function shiftLyrics(dir) {
  const span = P.lyricSpan(notes(), E.sel);
  if (span.length < 2) { if (E.sel.size) say('No note after the selected one to shift the lyrics onto', 2000); return; } // ((1.1.5, wf-ui) the last note alone chosen (Ctrl+Shift+Right): it did nothing, without a word
  const L = P.shiftLyrics(span.map(n => n.lyric), dir), ops = [];
  span.forEach((n, i) => { if ((n.lyric || '') !== L[i]) ops.push({ t: 'set', id: n.id, f: { lyric: L[i] } }); });
  if (ops.length) apply(ops, dir > 0 ? 'Shift lyrics to the right' : 'Shift lyrics to the left');
}
function muteNotes() {
  const ch = chosen();
  if (!ch.length) return;
  if (!capOf('mute', 'muted')) { say(whyNot('mute', 'This singer has no muted notes'), 2400); return; } // (1.0.29, all singers)
  const on = ch.some(n => !(n.attrs && n.attrs.muted)), ops = ch.map(n => { const a = { ...(n.attrs || {}) }; if (on) a.muted = 1; else delete a.muted; return { t: 'set', id: n.id, f: { attrs: a } }; });
  apply(ops, on ? 'Mute' : 'Unmute');
}
function splitAt(at) { // (Split Note: at the right-clicked place, on the grid where that is inside the note; a note not under it: in half)
  const ch = chosen(), ops = [], min = minDur();
  for (const n of ch) {
    let t = null;
    if (at && at.note && at.note.id === n.id) { const raw = Math.round(at.tick), sn = snapT(raw); t = sn > n.on + min && sn < n.on + n.dur - min ? sn : raw; }
    if (t == null || !(t > n.on + min && t < n.on + n.dur - min)) t = Math.round(n.on + n.dur / 2);
    if (t > n.on + min && t < n.on + n.dur - min) ops.push({ t: 'split', id: n.id, at: t });
  }
  // ((1.1.5, hunt3) both halves chosen, and every note chosen before (one too short to split too) — as Scripts → Split
  // Selected Notes leaves them (it chose the halves only, this the first halves only: one rule for both now)
  if (ops.length) { const ids = apply(ops, 'Split'); if (Array.isArray(ids) && ids.length) select([...new Set([...E.sel, ...ids.map(String)])]); }
  else if (ch.length) say('Too short to split', 1800);
}
function merge() { if (E.sel.size > 1) select(apply({ t: 'glue', ids: [...E.sel] }, 'Merge')); }
function resetNotes(what) {
  const ch = chosen();
  if (!ch.length) return;
  if (what === 'vib' && !capNow('vibrato')) { say(whyNot('vibrato', 'This singer has no vibrato on a note'), 2400); return; } // ((1.1.5, wf-ui)
  if (what === 'pitch') { const ops = ch.map(n => ({ t: 'pitch', from: n.on, to: n.on + n.dur, pts: [] })); apply(ops, 'Reset the pitch'); return; }
  const f = what === 'phon' ? { phon: '' } : what === 'vib' ? { vib: null } : { attrs: {} };
  apply(ch.map(n => ({ t: 'set', id: n.id, f })), 'Reset');
}
function stepNote(dir) { // (Tab / Ctrl+Tab: the next / the previous note)
  const id = P.nextOf(notes(), E.sel, dir, E.G ? tickOf(Math.max(0, E.G.now)) : 0);
  if (id == null) return;
  E.anchor = id; select([id]);
  const n = noteOf(id); if (n) reveal(n);
}
function stop() { // (Stop: the song stops and goes back to where it started playing)
  const h = HOST();
  if (!h.toggle || !h.playing) return;
  if (h.playing()) { const back = E.playFrom, G = E.G; try { h.toggle(); } catch (e) {} if (G && isFinite(back)) setTimeout(() => { if (E.on && E.G) seekAbs(back); }, 0); }
}
function transposeAsk() {
  if (!E.sel.size) { say('Select the notes first', 2200); return; }
  const far = k => P.moveClamp(notes(), E.sel, 0, k).dKey, lo = far(-127), hi = far(127), signed = k => (k > 0 ? '+' : '') + k; // ((1.1.15) how far the selected notes can go: said under the box, and OK is gray beyond it
  askOpen('Transpose', 'Semitones: above 0 goes up, below 0 goes down.', '0', 'A whole number from ' + signed(lo) + ' to ' + signed(hi), v => /^\s*[+-]?\d+\s*$/.test(v) && +v >= lo && +v <= hi, v => {
    const d = Math.round(+v);
    if (!isFinite(d) || !d) return;
    // ((1.1.5, wf-ui) its OK did nothing, without a word, where nothing could move: the notes let go meanwhile, already
    // at the top or the bottom key, the part holding still
    if (stillNow()) { say(stillWhy(), 1600); return; }
    if (!E.sel.size) { say('Select the notes first', 2200); return; }
    const c = P.moveClamp(notes(), E.sel, 0, d);
    if (c.dKey) apply({ t: 'move', ids: [...E.sel], dOn: 0, dKey: c.dKey }, 'Transpose'); else say(d > 0 ? 'The notes can\'t go any higher' : 'The notes can\'t go any lower', 2200);
  });
}
/* A command by its name (P.SHORTCUTS' names, and the menus' own). ctx: { e, at }. → true: done; false: nothing to do it
   on; null: not a command of the editor's (the key stays with nobody). */
function run(cmd, ctx) {
  const c = ctx || {};
  if (stillBlocks(cmd)) { say(stillWhy(), 1600); return false; } // ((1.1.5, wf-ui) the part holds still: stillNow
  // ((1.1.5, wf-ui) a key in the middle of a note drag (moved, resized, copies dragged): the drag is ONE step, made again at
  // every mouse move from how the notes were at the press — a Delete, a paste, an arrow done meanwhile vanished at the next
  // move (the deleted notes came back, the pasted ones went), the selection lost. Only what leaves the notes alone goes on
  if (dragOpen() && !DRAG_OK.test(String(cmd)) && !E.tools.has(cmd)) { say('Let go of the notes first', 1400); return true; }
  if (E.cmds.has(cmd)) { let r; try { r = E.cmds.get(cmd).fn(c); } catch (e) { r = false; } return r !== false; } // (another file's: vocalcurves.js — Select All Parameters, Simplify …)
  if (CURVE_KEYS[cmd]) { const k = curvesKey(); if (!k) return null; let r = false; try { r = k(Object.assign({ preventDefault() {}, stopPropagation() {}, target: null }, CURVE_KEYS[cmd])); } catch (e) {} if (!r && cmd === 'simplifyParams') say('Select control points first', 2000); return !!r; } // ((1.1.5, wf-ui) said, not nothing // (vocalcurves.js does these by their keys: the menu asks the same way)
  switch (cmd) {
    case 'undo': doUndo(); break;
    case 'redo': doRedo(); break;
    case 'copy': copy(); break;
    case 'cut': if (copy()) del('Cut'); break;
    case 'paste': paste(c.tick); break;
    case 'delete': del(); break;
    case 'selectAll': select(notes().map(n => n.id)); break;
    case 'unselect': if (E.drag) cancelDrag(); else if (E.sel.size) select([]); break;
    case 'duplicate': duplicate(); break;
    case 'insertLyrics': lyricsPop(); break;
    case 'snapToGrid': quantize(); break;
    case 'transpose': transposeAsk(); break;
    case 'up': nudge(0, 1); break;
    case 'down': nudge(0, -1); break;
    case 'octaveUp': nudge(0, 12); break;
    case 'octaveDown': nudge(0, -12); break;
    case 'lyricsRight': shiftLyrics(1); break;
    case 'lyricsLeft': shiftLyrics(-1); break;
    case 'mute': muteNotes(); break;
    case 'nextNote': stepNote(1); break;
    case 'prevNote': stepNote(-1); break;
    case 'stop': stop(); break;
    case 'seekEnd': { const h = HOST(); let t = 1e7; try { if (h.end) t = +h.end() || t; } catch (e) {} seekAbs(t); break; } // ((1.1.1, roll) the song's end where the page says it, the view with it
    case 'forward': playhead(1); break;
    case 'backward': playhead(-1); break;
    case 'loop': { const h = HOST(); if (h.loop) try { h.loop(); } catch (e) {} break; }
    case 'split': splitAt(c.at); break;
    case 'merge': merge(); break;
    case 'resetPitch': resetNotes('pitch'); break;
    case 'resetPhon': resetNotes('phon'); break;
    case 'resetVib': resetNotes('vib'); break;
    case 'resetAttrs': resetNotes('attrs'); break;
    case 'editPhonemes': { const n = (c.at && c.at.note) || chosen()[0]; if (n) lyricOpen(n.id, 'phon'); break; }
    case 'notesPanel': { const p = E.panels.find(x => x.def.id === 'props'); if (p) p.api.toggle(); else return null; break; }
    case 'anchorPoints': say(ANCHOR_WHY, 3000); return false; // ((1.1.5, wf-ui) Alt+A did nothing without a word
    default:
      if (E.tools.has(cmd)) { setTool(cmd); break; }
      return null;
  }
  return true;
}
/* Can a command be done right now (the menus gray what can't)? */
function can(cmd) {
  const n = E.sel.size, c = E.cmds.get(cmd);
  if (stillBlocks(cmd)) return false; // ((1.1.5, wf-ui) the part holds still: the menus gray it meanwhile
  if (c) { try { return c.can ? !!c.can() : true; } catch (e) { return false; } }
  switch (cmd) {
    case 'paste': return !!E.clip;
    case 'undo': return !!E.tstep || !!fvStep() || (!!E.session && (!E.session.canUndo || E.session.canUndo()));
    case 'redo': return !!E.tredo || !!fvNext() || (!!E.session && (!E.session.canRedo || E.session.canRedo()));
    case 'merge': return n > 1;
    case 'lyricsRight': case 'lyricsLeft': return P.lyricSpan(notes(), E.sel).length > 1;
    case 'mute': return n > 0 && capOf('mute', 'muted'); // (1.0.29, all singers)
    case 'selectParamsForNotes': return n > 0 && !!curvesKey();
    case 'selectAllParams': return !!curvesKey();
    case 'simplifyParams': return !!curvesKey() && pointsChosen(); // ((1.1.5, wf-ui) it simplifies the control points chosen: none, it did nothing without a word
    case 'anchorPoints': return false;
    case 'copy': case 'cut': case 'delete': case 'duplicate': case 'split': case 'insertLyrics': case 'snapToGrid': case 'transpose': case 'editPhonemes':
    case 'resetPitch': case 'resetPhon': case 'resetAttrs': return n > 0;
    case 'resetVib': return n > 0 && capNow('vibrato'); // ((1.1.5, wf-ui) VoiSona keeps no vibrato on a note: there was nothing to reset
    default: return true;
  }
}
const ANCHOR_WHY = 'Not here: add pitch points with a double-click in Pitch Control Points mode'; // ((1.1.5, wf-ui) Modify → Create Anchor Points (Alt+A)
const pointsChosen = () => { try { const c = typeof window !== 'undefined' ? window.MAPVocalCurves : null, s = c && typeof c.selection === 'function' ? c.selection() : null; return !s || Object.keys(s).length > 0; } catch (e) { return true; } }; // (no word from vocalcurves.js: as before)
const curvesKey = () => { const c = typeof window !== 'undefined' ? window.MAPVocalCurves : null; return c && typeof c.key === 'function' ? c.key : null; };
const CURVE_KEYS = { selectParamsForNotes: { key: 'a', code: 'KeyA', ctrlKey: true, altKey: true, shiftKey: false }, selectAllParams: { key: 'A', code: 'KeyA', ctrlKey: true, shiftKey: true, altKey: false }, simplifyParams: { key: 's', code: 'KeyS', altKey: true, ctrlKey: false, shiftKey: false } };
function registerCommand(id, fn, canFn) { if (!id || typeof fn !== 'function') return false; E.cmds.set(String(id), { fn, can: typeof canFn === 'function' ? canFn : null }); return true; }

/* A pointer event's place on the roll. */
const panelAt = y => E.panels.find(p => p.open && p.box && !p.side && y >= p.box.y && y < p.box.y + p.vis) || null; // (the panel under the notes, or ((1.1.15) over them, that is there)
function atOf(e) {
  const G = E.G, p = E.H.lpoint(e), x = p.x * G.r, y = p.y * G.r;
  const at = { x, y, tick: geo.tickAt(x), keyF: geo.keyAt(y), key: 0, sec: G.now + (x - G.playX) / G.pps, zone: x >= G.bx + G.bw ? 'side' : y >= G.y1 || panelAt(y) ? 'panel' : y < G.y0 ? 'ruler' : x < G.x0 ? 'keys' : 'roll', note: null, edge: '' }; // ((1.0.29, sv2 input) 'ruler': the ruler and the part's band over the rows)
  at.key = Math.max(0, Math.min(127, Math.round(at.keyF)));
  if (at.zone === 'roll') { const b = hbarGeo(G); if (b && y >= b.y && x >= b.x && x <= b.x + b.w) { at.zone = 'hbar'; at.thumb = x >= b.x + b.t.x && x <= b.x + b.t.x + b.t.w; } } // ((1.1.1, roll) the scrollbar's thumb along the roll's bottom
  if (at.zone === 'roll' && E.part) {
    const edge = Math.abs(geo.tickAt(x + 6 * G.r) - geo.tickAt(x)), h = P.hit(notes(), tickRaw(x), at.keyF, edge, Math.max(0.5 * G.nh / G.rowH, 0.3));
    if (h) { at.note = h.note; at.edge = h.edge; }
  }
  return at;
}
const tickRaw = x => { const G = E.G; return tickOf(G.now + (x - G.playX) / G.pps); };
/* The tools of the editor's own. Each is given the pointer's place (at) and keeps what it drags in d.
   (1.0.29, sv2 input) As in Synthesizer V Studio 2. A press on a note: alone it becomes the selection; with Ctrl or
   Shift held it joins it. A click (no drag): Ctrl+click takes a chosen note out again, Shift+click chooses every note
   from the last one clicked to this. A drag moves the chosen notes — Ctrl: in time only; Shift: in pitch only;
   Ctrl+Shift: the notes' detune in 25-cent steps and Ctrl+Alt+Shift by the cent (where the singer has a detune; else
   in pitch only); Ctrl+Alt: without snapping; Alt (held at the press): copies are moved, the notes stay. A drag of an
   end resizes (every chosen note with it); Ctrl+Alt: without snapping. The keys are read all along the drag. */
const dragModeNow = e => { const m = P.dragMode(e); try { return (E.ext && E.ext.dragMode && E.ext.dragMode(e, m)) || m; } catch (er) { return m; } }; // ((tlq-tools) the Studio editor's own keys for a note drag)
const copyOfNote = n => ({ on: n.on, dur: n.dur, key: n.key, lyric: n.lyric, phon: n.phon || '', vib: n.vib ? { ...n.vib } : null, attrs: { ...(n.attrs || {}) } });
const baseDown = (e, at, d0) => {
  const n = at.note, ctrl = !!(e.ctrlKey || e.metaKey), multi = e.shiftKey || ctrl;
  const was = E.sel.has(n.id);
  if (!was) select(multi ? [...E.sel, n.id] : [n.id]);
  const anchor = E.anchor;
  if (!e.shiftKey) E.anchor = n.id;
  const ids = at.edge && E.ext && E.ext.resizeAlone ? new Set([n.id]) : new Set(E.sel), full = notes().filter(x => ids.has(x.id)), orig = full.map(x => ({ id: x.id, on: x.on, dur: x.dur, key: x.key, det: (x.attrs && +x.attrs.detune) || 0, attrs: { ...(x.attrs || {}) } }));
  return Object.assign(d0, at.edge ? { k: 'len', edge: at.edge, d: 0 } : { k: 'move', dOn: 0, dKey: 0, cents: 0, moved: false },
    { id: n.id, ids, orig, n0: orig.find(x => x.id === n.id), was, ctrl, shift: !!e.shiftKey, anchor, tick0: tickRaw(at.x), key0: at.key, keyF0: at.keyF, live: false,
      dup: !at.edge && dragModeNow(e).dup ? full.map(copyOfNote) : null, dupIds: null });
};
const baseMove = (e, at, d) => {
  const n = d.n0, S = E.session;
  if (!n) return;
  const raw = tickRaw(at.x) - d.tick0;
  let op = null, label = d.k === 'move' ? 'Move' : 'Resize';
  if (d.k === 'move') {
    const m = dragModeNow(e), fine = m.fine && !d.dup && capOf('detune') ? m.fine : 0; // (1.0.29, all singers)
    const dOn = m.axis === 'y' ? 0 : (m.snap ? snapT(n.on + raw) : Math.max(0, Math.round(n.on + raw))) - n.on;
    const cents = fine ? Math.round((at.keyF - d.keyF0) * 100 / fine) * fine : 0, dKey = m.axis === 'x' || fine ? 0 : at.key - d.key0;
    const c = P.moveClamp(d.orig, d.ids, dOn, dKey);
    if (c.dOn === d.dOn && c.dKey === d.dKey && cents === d.cents) return;
    d.dOn = c.dOn; d.dKey = c.dKey; d.cents = cents; d.moved = true;
    if (d.dup) { label = 'Duplicate'; if (c.dOn || c.dKey) op = { t: 'add', notes: d.dup.map(x => ({ ...x, vib: x.vib ? { ...x.vib } : null, attrs: { ...x.attrs }, on: x.on + c.dOn, key: x.key + c.dKey })) }; }
    else if (cents) { label = 'Detune'; op = d.orig.map(o => { const v = P.detuned(o.key, o.det, cents), a = { ...o.attrs }; if (v.detune) a.detune = v.detune; else delete a.detune; return { t: 'set', id: o.id, f: { key: v.key, attrs: a } }; }); }
    else if (c.dOn || c.dKey) op = { t: 'move', ids: [...d.ids], dOn: c.dOn, dKey: c.dKey };
  } else {
    const end = d.edge === 'end' ? n.on + n.dur : n.on, v = P.lenClamp(d.orig, d.ids, d.edge, snapT(end + raw, e) - end, minDur());
    if (v === d.d) return;
    d.d = v;
    if (v) op = { t: 'len', ids: [...d.ids], edge: d.edge, d: v };
  }
  d.label = label;
  // (one undo step for the whole drag: back to how it was at the press, then the whole move so far — a neighbor cut on the way gets its length back)
  if (!S.begin) { d.op = op; return; }
  if (!d.live) { S.begin(label); d.live = true; }
  S.rewind();
  const got = op ? apply(op, label) : [];
  if (d.dup) { d.dupIds = op ? got : null; E.sel = new Set(op ? got : d.ids); } // (the copies are the chosen ones while they are dragged)
};
const baseUp = (e, at, d) => {
  if (d.live) { d.live = false; try { E.session.end(); } catch (er) {} rpEdit(false); flush(); if (d.dup) selTell(); ui(); } // ((1.1.5, hunt7) rpEdit: the core says nothing at a drag's end (its moves were 'live'): the rendered pitch where the notes were and are stayed fresh — the line of notes no longer there
  else if (d.op) { const got = apply(d.op, d.label || (d.k === 'move' ? 'Move' : 'Resize')); if (d.dup && got.length) select(got); } // (a session without begin / end: the change at the release)
  else if (d.k === 'move' && !d.moved) { // (a click)
    const ctrl = !!(e.ctrlKey || e.metaKey) || d.ctrl;
    if (ctrl) { if (d.was) select([...E.sel].filter(id => id !== d.id)); }
    else if (e.shiftKey || d.shift) { const S2 = new Set([...E.sel, ...P.rangeOf(notes(), d.anchor, d.id)]); select(notes().filter(x => S2.has(x.id)).map(x => x.id)); }
    else if (d.was) select([d.id]);
  }
};
const baseCancel = d => { if (d && d.live) { d.live = false; try { E.session.cancel(); } catch (er) {} if (d.dup) E.sel = new Set(d.ids); flush(); } };
/* A note drawn by a drag over an empty place (Note Creation mode; Note Editing mode: a double-click, dragged on): it
   starts at the grid line before the pointer and is a grid step long at least; Ctrl+Alt: without snapping. */
const drawDown = (e, at, d) => {
  const step = stepAt(at.tick), free = freeOf(e);
  let on = snapT(at.tick, e);
  if (on > at.tick && !free) on = Math.max(0, on - step); // (the grid line before the pointer: the note starts under it)
  return Object.assign(d, { k: 'draw', on: Math.round(on), key: at.key, dur: Math.max(minDur(), Math.round(step)), step, x0: at.x, far: 0 }); // ((tlq-tools) x0, far: how far the drag went (E.ext.drawKeep)
};
const drawMove = (e, at, d) => { d.far = Math.max(d.far || 0, Math.abs(at.x - d.x0)); d.dur = Math.max(freeOf(e) ? minDur() : Math.round(d.step), snapT(at.tick, e) - d.on); };
const drawUp = d => { if (E.ext && E.ext.drawKeep) { let keep = true; try { keep = E.ext.drawKeep(d) !== false; } catch (er) {} if (!keep) return; } /* ((tlq-tools) a plain click may draw nothing there) */ const ids = apply({ t: 'add', notes: [{ on: d.on, dur: d.dur, key: d.key, lyric: E.side.prefs.defaultLyric || 'la', phon: '', vib: null, attrs: {} }] }, 'Draw a note'); select(ids); E.drew = { ids: Array.isArray(ids) ? ids : [], at: Date.now() }; };
const gapHit = at => (E.part && at.zone === 'roll' && !at.note ? gapAt(tickRaw(at.x), at.keyF) : null); // (the marked gap under the pointer — svlook's gaps(): a click closes it)
/* The typed phonemes of a note, shown above it: the note whose phonemes are at this place (a row above the note), or null. */
const phonAt = at => (at.zone !== 'roll' || at.note ? null : notes().find(n => n.phon && at.tick >= n.on && at.tick <= n.on + n.dur && at.keyF > n.key + 0.5 && at.keyF <= n.key + 1.4) || null);
const ICON = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  select: '<path d="M6 3l12 9-5.5 1.2L15.5 20l-2.6 1.2-3-6.6L6 18V3z"/>',
  draw: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  erase: '<path d="M8 20h11"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H7l-2.5-2.5a.7.7 0 0 1 0-1z"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12"/>',
  redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12"/>',
  more: '<circle class="f" cx="5.5" cy="12" r="1.7"/><circle class="f" cx="12" cy="12" r="1.7"/><circle class="f" cx="18.5" cy="12" r="1.7"/>',
  minus: '<path d="M6 12h12"/>', plus: '<path d="M6 12h12M12 6v12"/>',
  // (1.0.29, sv2 look) our own line icons, drawn in the spirit of Studio 2's toolbar: the four modes (notes + an arrow,
  // notes + a pen, a curve with points, a curve + a pen), the view switches, the magnet, the scale's keys
  mSelect: '<path class="f" d="M2.5 6.2h6.5v3.2H2.5zM6.5 11h6v3.2h-6z"/><path d="M14.2 10.4l6.3 4.9-2.9.5 1.6 3.4-1.5.7-1.6-3.4-1.9 2.1z"/>',
  mDraw: '<path class="f" d="M2.5 6.2h6.5v3.2H2.5zM6.5 11h6v3.2h-6z"/><path d="M12.6 20.2l.9-3.3 6.2-6.2 2.4 2.4-6.2 6.2z"/><path d="M18.2 12.2l2.4 2.4"/>',
  mPoints: '<path d="M3 17.5c3.2 0 4.2-10.5 9-10.5s5.8 10.5 9 10.5"/><circle class="f" cx="12" cy="7" r="2"/><circle class="f" cx="5.6" cy="15.6" r="1.6"/><circle class="f" cx="18.4" cy="15.6" r="1.6"/>',
  mCurves: '<path d="M2.5 17.5c2.6 0 3.4-10 7.4-10 2.3 0 3 2.6 4.1 4.6"/><path d="M12.6 20.2l.9-3.3 6.2-6.2 2.4 2.4-6.2 6.2z"/><path d="M18.2 12.2l2.4 2.4"/>',
  vPitch: '<path d="M3 14.5c2.4 0 2.6-6.5 5-6.5s2.8 8.5 5.2 8.5S15.6 10 17.4 10s1.800 2.800 3.600 2.800"/>',
  vOthers: '<path d="M3 7.5h7M8.5 12h8M14 16.5h7"/>',
  vScale: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9.2 13v6M14.8 13v6"/><path class="f" d="M7.8 5.5h2.800V13H7.8zM13.4 5.5h2.800V13h-2.800z"/>',
  magnet: '<path d="M6 4.5v7.5a6 6 0 0 0 12 0V4.5h-4V12a2 2 0 0 1-4 0V4.5z"/><path d="M6 8h4M14 8h4"/>',
};
const MODES = ['select', 'draw', 'pitchPoints', 'pitchCurves']; // (Studio 2's four modes, in its order)
const MODE_LOOK = { select: ['Note Editing Mode', ICON.mSelect], draw: ['Note Creation Mode', ICON.mDraw], pitchPoints: ['Pitch Control Points Mode', ICON.mPoints], pitchCurves: ['Pitch Control Curves Mode', ICON.mCurves] };
/* (1.0.29, sv2 input) Studio 2's two modes for notes; no eraser (Delete removes the selection). keyAlt: Alt+that digit;
   group 'mode': the four modes' segmented group in the toolbar (the other two are vocalcurves.js's). */
function ownTools() {
  registerTool({ id: 'select', label: 'Note Editing Mode', title: 'Note Editing Mode (' + P.keyText('Alt+1', MAC) + ')', keyAlt: '1', group: 'mode', icon: ICON.select, cursor: 'default',
    down(e, at) {
      const d = this.d = {};
      if (e.button === 2) { this.d = null; return; }
      if (at.note) { baseDown(e, at, d); return; }
      const add = e.shiftKey || e.ctrlKey || e.metaKey, L = E.lastEmpty, now = Date.now(), r = E.G.r;
      if (!add && L && now - L.at < 450 && Math.abs(at.x - L.x) < 6 * r && Math.abs(at.y - L.y) < 6 * r && !phonAt(at)) { E.lastEmpty = null; drawDown(e, at, d); return; } // (a double-click on an empty place: a note, as long as it is dragged on)
      E.lastEmpty = add ? null : { at: now, x: at.x, y: at.y };
      Object.assign(d, { k: 'marq', a: at, b: at, add: add ? new Set(E.sel) : null, gap: add ? null : gapHit(at), moved: false });
      if (!add && E.sel.size) select([]);
    },
    move(e, at) {
      const d = this.d;
      if (!d) return;
      if (d.k === 'marq') {
        if (!d.moved && Math.abs(at.x - d.a.x) < 3 * E.G.r && Math.abs(at.y - d.a.y) < 3 * E.G.r) return;
        d.moved = true; d.b = at;
        const s = new Set(onlyThere(d.add || [])); for (const id of P.marquee(notes(), d.a.tick, at.tick, d.a.keyF, at.keyF)) s.add(id); E.sel = s; ui();
      }
      else if (d.k === 'draw') drawMove(e, at, d);
      else baseMove(e, at, d);
    },
    up(e, at) {
      const d = this.d; this.d = null;
      if (!d) return;
      if (d.k === 'marq') {
        if (d.moved) { E.lastEmpty = null; selTell(); }
        else if (d.gap && noteOf(d.gap.before)) { E.lastEmpty = null; apply({ t: 'len', ids: [d.gap.before], edge: 'end', d: d.gap.to - d.gap.from }, 'Fill the gap'); } // (a click on a gap's mark: the note before it reaches the next one)
      }
      else if (d.k === 'draw') drawUp(d);
      else baseUp(e, at, d);
    },
  });
  registerTool({ id: 'draw', label: 'Note Creation Mode', title: 'Note Creation Mode (' + P.keyText('Alt+2', MAC) + ')', keyAlt: '2', group: 'mode', icon: ICON.draw, cursor: () => pencil(), // ((1.1.1, round 2) a pencil, its tip where the note starts (was the + of 'crosshair')
    down(e, at) {
      const d = this.d = {};
      if (e.button === 2) { this.d = null; return; }
      if (at.note) { baseDown(e, at, d); return; }
      drawDown(e, at, d);
    },
    move(e, at) { const d = this.d; if (!d) return; if (d.k === 'draw') drawMove(e, at, d); else baseMove(e, at, d); },
    up(e, at) {
      const d = this.d; this.d = null;
      if (!d) return;
      if (d.k === 'draw') drawUp(d);
      else baseUp(e, at, d);
    },
  });
}
function registerTool(def) {
  if (!def || !def.id) return null;
  E.tools.set(def.id, def);
  if (E.el.bar) buildBar();
  return def;
}
/* ((1.1.1, studio look) A section over the toolbar (see topH): def = { id, order (smaller: higher; the menu bar 10, the
   transport 20, the Arrangement 30), wide (across the whole editor, over the side column), height(room) → CSS px (0:
   hidden; room: the editor's whole height), shown() → bool, el (an element of yours: this file puts it in the
   editor's layer root, shows / hides / places / sizes it each frame), display ('block'), place({ x, y, w, h }) (CSS
   px, the page's), ((1.1.1, r5 look) spot({ x, y, w, h }) → { x, y } | null: where the "Rendering" pill goes in this
   head — its center, its bottom; asked only while the singer renders) }. Again with the same id: replaced. → { remove() } */
function registerHead(def) {
  if (!def || !def.id) return null;
  const old = E.heads.findIndex(h => h.def.id === def.id), h = { def };
  if (old >= 0) { const was = E.heads[old].def.el; if (was && was !== def.el && was.parentNode) was.parentNode.removeChild(was); E.heads[old] = h; } else E.heads.push(h);
  const spotOf = o => (o.with ? (SPOTS.get(o.with) || { to: 0 }).to : o.to ? 1 : 0), sort = () => E.heads.sort((a, b) => (+a.def.order || 0) - (+b.def.order || 0));
  if (def.with || def.to != null) SPOTS.set(def.id, { to: spotOf(def), from: spotOf(def), t0: 0 });
  sort();
  headEl(def); // (the roll is drawn again every frame: the next one places it)
  return {
    /* ((1.1.15) the user's "when you are dragging the quick settings, it updates while you are dragging, like with the tracks":
       move(o): another place among the heads, o = { order, with, to } — every head it changes glides from where it is —;
       at(o): its top there, CSS px (null: nothing is placed yet); y(): its top now; hold(y): it stays at y, under the pointer
       (null: let go, it glides into its place) */
    move(o) {
      const t = nowMs();
      if (E.on && glides()) for (const x of E.heads) if (x.y != null) x.fl = { y: x.y, t0: t, near: true };
      def.order = o.order; def.with = o.with || ''; sort();
      setSpot(def.id, spotOf(o));
    },
    at(o) {
      const g = E.hdGeo; if (!g) return null;
      const to = x => (SPOTS.get(x.def.id) || { to: 0 }).to, L = headsOf(g.room).map(([x, hh]) => ({ me: x === h, hh, o: x === h ? o.order : +x.def.order || 0, q: x === h ? spotOf(o) : to(x) })).sort((a, b) => a.o - b.o);
      let hy = g.top, ly = g.low;
      for (const x of L) { if (x.me) return x.q ? ly - x.hh : hy; if (x.q) ly -= x.hh; else hy += x.hh; }
      return null;
    },
    y: () => (h.y == null ? null : h.y),
    hold(y) {
      if (y == null && h.hold != null) h.fl = E.on && glides() ? { y: h.hold, t0: nowMs() } : null;
      h.hold = y == null ? null : y;
      if (typeof window !== 'undefined' && typeof window.markLayout === 'function') window.markLayout(GLIDE_MS + 120);
    },
    remove: () => { const i = E.heads.indexOf(h); if (i >= 0) { E.heads.splice(i, 1); if (def.el && def.el.parentNode) def.el.parentNode.removeChild(def.el); } },
  };
}
/* a head's element in the editor's place on the page (#app), z-index of the toolbar's; again after build() */
function headEl(def) {
  const app = E.H && E.H.app;
  if (!def.el || !app || def.el.parentNode === app) return;
  const st = def.el.style;
  st.position = 'fixed'; st.left = '0'; st.top = '0'; st.zIndex = st.zIndex || '3'; st.display = 'none'; st.boxSizing = 'border-box';
  app.appendChild(def.el);
}
/* ((1.1.1) What other files draw in Edit mode UNDER the notes (over the rows and the grid): registerUnder({ id, order,
   paint(ctx, G) }) — the roll's canvas, clipped to the notes' area and ((1.1.1, round 4) the bottom panels' room under it (G.x0, G.y0, G.aw, G.yb - G.y0); again with the same
   id: replaced. → { remove() }. The page calls under(ctx, G) after it drew the rows. */
const UNDER = [];
/* (1.1.1, r4 render; r5 look) Rendering progress. The pipe's status says how far the edited part's singer has rendered
   the change (status.render: frac, wait — the notes not rendered yet, in ticks —, est: the front is worked out while
   the song plays, held: the playhead waits for the singer; vocalpipe.js "rendering progress"). (r5 look) The user:
   "make it look like how studio 2 looks like when rendering, not a thin blue bar (but keep the bar at the bottom right
   corner)". So, as Synthesizer V Studio 2 shows it (v129-notes/briefs/r5-ref): a floating "Rendering" pill with a
   turning ring at the bottom center of the Arrangement (the roll's, when the Arrangement is away); a thin light line
   along the lower part of the ruler over what is still to render, a short tick down at its left end; the pitch line
   faint over the notes not rendered yet (index.html rollSv2Over asks rendWait); the Arrangement's block paler there
   (vocalarrange.js). Round 4's striped veil and blue lines are gone. Kept: "Rendering 43%" and its bar at the status
   bar's right end. Nothing is drawn, placed or turned while nothing renders. */
const rendOf = () => E.rendFake || (E.on && E.pipe && !E.hold ? E.render : null) || null;
/* The stretches still to render that are in sight → [[x0, x1]…] (canvas px, in order, joined where they meet), or null. */
function rendWait(G, todo) { // ((1.1.1) todo: what is still to render as it really stands (the pipe's todo: it moves on with the render, as Studio 2's line does) — the ruler; else the notes still waiting
  const R = rendOf();
  if (!R || !G || !Array.isArray(R.wait) || !R.wait.length || !(G.aw > 0)) return null;
  const src = todo && Array.isArray(R.todo) && R.todo.length ? R.todo : R.wait;
  const out = [], L = G.x0, Rt = G.x0 + G.aw;
  for (const w of src.slice().sort((p, q) => p[0] - q[0])) {
    const a0 = geo.xOf(w[0]), x0 = Math.max(L, a0), x1 = Math.min(Rt, geo.xOf(w[1])), last = out[out.length - 1];
    if (!(x1 > x0)) continue;
    if (last && x0 <= last[1] + 0.5) { if (x1 > last[1]) last[1] = x1; } else { const o = [x0, x1]; o.front = a0 >= L - 0.5; out.push(o); } // (front: the stretch begins in sight — its tick is drawn)
  }
  return out.length ? out : null;
}
/* The ruler's line over what is still to render (Studio 2's "┌────": it shrinks from the left as the singer gets on). */
function paintRend(ctx, G, L, hd) {
  if (!hd || !(hd.ruler > 0)) return;
  const W0 = rendWait(G, true), S = presence('rendRuler', W0 ? [W0] : [], () => 1)[0];
  if (!S) return;
  const W = S.it;
  const r = G.r || 1, lw = Math.max(1, Math.round(r)), y = Math.round(hd.y + hd.ruler - 4 * r), yb = Math.round(hd.y + hd.ruler), pm = Math.round(G.playX), px0 = pm - Math.round(5 * r), px1 = pm + lw + Math.round(5 * r);
  ctx.save();
  ctx.globalAlpha = 0.9 * S.a; ctx.fillStyle = L.muted;
  for (const w of W) {
    const x0 = Math.round(w[0]), x1 = Math.round(w[1]);
    if (px0 > x0 && px1 < x1) { ctx.fillRect(x0, y, px0 - x0, lw); ctx.fillRect(px1, y, x1 - px1, lw); } // (not across the playhead's marker: that stays on top)
    else if (px0 <= x0 && px1 > x0) { if (x1 > px1) ctx.fillRect(px1, y, x1 - px1, lw); }
    else if (px0 < x1 && px1 >= x1) { if (px0 > x0) ctx.fillRect(x0, y, px0 - x0, lw); }
    else ctx.fillRect(x0, y, Math.max(lw, x1 - x0), lw);
    if (w.front && (x0 < px0 || x0 >= px1)) ctx.fillRect(x0, y, lw, yb - y);
  }
  ctx.restore();
}
function rendBuild(app) { // (over the status bar's right end: inputPlace puts it there; the pill: place())
  const el = E.el.rend = mk('span'); el.id = 'veRend';
  const t = E.el.rendT = mk('span', '', ''), bar = mk('i'), fill = E.el.rendF = mk('u');
  bar.appendChild(fill); el.append(t, bar);
  el.setAttribute('role', 'progressbar'); el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100');
  app.appendChild(el);
  const pill = E.el.pill = mk('div'); pill.id = 'vePill'; pill.setAttribute('role', 'status');
  const ring = E.el.ring = mk('i');
  pill.append(ring, mk('span', '', 'Rendering'));
  app.appendChild(pill);
}
function rendShow() {
  const el = E.el.rend, R = rendOf();
  if (!el) return;
  const mix = !!(R && R.mixing); // ((1.2) the app's own VOCALOID engine mixes its effects in: said in place of the percent
  const guess = !!(R && R.est && !R.held && !mix); // ((1.1.15) worked out while the song plays: "about" (held: the singer is asked, it is real)
  const pct = R ? Math.max(0, Math.min(100, Math.floor((+R.frac || 0) * 100))) : -1, mixW = R && R.mixFx === false ? 'Mixing…' : 'Mixing effects…', key = pct + (guess ? 'g' : '') + (R && R.held ? 'h' : '') + (mix ? mixW : '');
  if (el._pct === key) return;
  el._pct = key;
  el.classList.toggle('on', pct >= 0);
  if (pct < 0) { hintRoom(false); pillPlace(false); return; } // (done: the pill goes with it at once, also where no frame is drawn just now)
  E.el.rendT.textContent = mix ? mixW : (guess ? 'Rendering about ' : 'Rendering ') + pct + '%';
  { const lb = E.el.pill && E.el.pill.children && E.el.pill.children[1]; if (lb) { const w = mix ? 'Mixing' : 'Rendering'; if (lb.textContent !== w) lb.textContent = w; } }
  E.el.rendF.style.width = pct + '%';
  el.setAttribute('aria-valuenow', String(pct));
  hintRoom(true);
  el.title = 'How much of the song the singer has rendered. The line along the ruler runs over what is still to come.' + (guess ? ' This singer says how far it is only while the song is paused. Until then it is worked out from how fast it renders.' : '') + (R.held ? ' The song waits here for the singer and plays on by itself.' : '');
}
/* ((1.1.15) the hints that reach under the rendering sign (at the line's right end) fade while it is there (Studio: .out) */
function hintRoom(on) {
  const h = E.el.hintBar, rd = E.el.rend;
  if (!h) return;
  h._rend = on;
  const end = on ? h.clientWidth - (rd && rd.offsetWidth || 212) - 8 : Infinity;
  for (const c of h.children || []) if (c.classList) c.classList.toggle('out', on && c.offsetLeft + c.offsetWidth > end);
}
/* The pill, every frame the editor is placed: there while the singer renders (and while the playhead is held for it),
   at the spot a head offers (the Arrangement: registerHead's spot(rect) → { x: the center, y: the bottom } CSS px), else
   at the bottom center of the notes. Its ring turns by the frame's own clock: no timer, no animation left running. */
function pillPlace(on, G, spots) {
  const el = E.el.pill;
  if (!el) return;
  const R = on && G ? rendOf() : null;
  if (!R) { if (el._d) { el._d = false; if (MV() && window.MAPMotion.echo) window.MAPMotion.echo(el); el.style.display = 'none'; } return; } // ((1.1.15) its picture fades
  const r = G.r || 1;
  let at = null;
  for (const s of spots || []) if (s && isFinite(s.x) && isFinite(s.y)) at = s;
  if (!at) at = { x: (G.x0 + G.aw / 2) / r, y: G.y1 / r - 18 };
  if (!el._d) { el._d = true; el.style.display = 'flex'; }
  const t = 'translate(' + Math.round(at.x) + 'px,' + Math.round(at.y) + 'px) translate(-50%,-100%)';
  if (el._t !== t) { el._t = t; el.style.transform = t; }
  const a = Math.round(performance.now() * 0.3) % 360, rt = 'rotate(' + a + 'deg)'; // (a turn in 1.2 s)
  if (E.el.ring._t !== rt) { E.el.ring._t = rt; E.el.ring.style.transform = rt; }
}
/* ===================== (1.1.5, pitch) RENDERED PITCH =====================
   The user: "make it so that the EXACT pitch curves are visible on the editor as well, works with all singers"
   (v129-notes/briefs/pitch-contract.md). The line the roll draws for a part (index.html rollSv2Over: the drawn pitch, or
   where nothing is drawn one made from the notes) is not what the singer sings — Studio 2's and VOCALOID7's AI pitch is
   never in their projects. What it sings is measured from its own sound (vocalpipe.js pitch → pluginaudio.js
   chain.pitch: the host renders the part's own pair offline and measures it) and drawn as a line of its own over the
   notes — Studio 2 calls it the rendered pitch: thin, gray (P.SV2.rend; (1.1.5, hunt7) the user's: it was amber with a
   halo), a gap wherever there is no pitch. It is only shown: never edited, it changes nothing.
   - Asked only for the OPEN part of a singer (a score's part makes no sound: nothing), while the song is paused, once
     the singer holds and has rendered the change — the pipe's "Up to date" (its state ready or idle, no render progress
     left) and the editing calm for RP_CALM ms (RP_CALM_LIVE for a singer with no render check: VOCALOID7, VoiSona make
     their sound as the song plays, nothing says when they are done) —, one measure at a time: where the part has notes
     in the view (else in a third of a view either side) and nothing is measured as it sounds now, at most RP_MOST s at
     once. Looked at when the part opens, after an edit settles, when the view moves, at the pause (a look every
     RP_POLL ms while editing a singer's part — a few comparisons, no request unless something is wanted).
   - Kept for each part (RP.parts, by its strip choice) by song time (the P.rp* pieces). An edit makes the stretch it
     changed stale (P.rpChanged: its notes where they were and are, its lanes' points and the points around them, a tempo
     from there on; widened by RP_PAD and to the phrase it is in); a voice, its settings, a swap, a change in the singer's
     own window other than the notes (the pipe's 'track', or a write that no edit of the part explains) make the whole
     part stale. Stale stretches are drawn dimmed until they are measured again; while the song plays nothing is
     measured (the host refuses it) and the line keeps what it has. ((1.1.5, hunt7) Not drawn at all now — "they
     sometimes stay in the old position after you edit the note" (the user) —; a measure is asked only once the singer
     holds every change of the part (vocalpipe.js caughtUp), and one that does not follow the notes asked for
     (P.rpFollows: the sound of the notes before the edit) is kept stale and asked again, as for silence.)
   - A measure that came back (nearly) silent where the part has notes — a singer that had not made that sound yet
     (VoiSona offline right after a state gives silence) — is kept stale and asked again a little later, RP_TRIES times.
   - The other singers' parts drawn faint in the roll show their lines faint too, as they were measured while they were
     open — nothing is measured for them.
   - Show Rendered Pitch (the View menu, Settings → View; MAPVocalUI.view.rendered): on by default, kept.
   ((1.1.5, hunt8) FAST — the user: "make the pitch line appear faster (recommended sub 50 ms) without compromising
   quality". No wait of the page's own any more: no calm after an edit (RP_CALM, RP_CALM_LIVE 0), no poll between the
   singer saying "Up to date" and the ask — its status turning ready asks at once (rpStatus), a moment the pipe is not
   caught up yet is looked at again in RP_SOON ms —; the stretch just edited is asked FIRST (RP.hot: a short ask, at most
   RP_HOT s), the rest of the view after it, each answer put in and the next asked at once; one measure in flight. What
   is left is the singer's own time: Studio 2 says when it has rendered (its render check); VOCALOID7 and VoiSona say
   nothing, so their answer is held against the sound before — a stretch edited that comes back the SAME as the line
   that was there before the edit (or not following the notes, or silent) is the old sound: kept stale (not drawn) and
   asked again after RP_RETRY ms (40, 80, 160, 320, 640), then taken as it is. */
const RP = { hot: [], othersAt: 0, soon: 0, gone: new Map(), parts: new Map(), snap: null, ns: null, ask: null, t: 0, tAt: 0, calmAt: 0, st: null, editAt: 0, openAt: 0, fail: null, manual: false, pend: [], pendAt: 0, ks: null };
const RP_CALM = 0, RP_CALM_LIVE = 0, RP_PAD = 0.3, RP_GAP = 0.5, RP_MOST = 30, RP_POLL = 600, RP_OWN = 3000, RP_SOON = 16, RP_HOT = 8, RP_RETRY = [40, 80, 160, 320, 640], RP_TRIES = RP_RETRY.length; // ((1.1.5, hunt8) FAST: were RP_CALM 400, RP_CALM_LIVE 1200, RP_TRIES 3 (800 ms × 2ⁿ) // (RP_OWN: a write this long after the part's last edit is not of an edit of it)
const rpOn = () => E.side.prefs.rendPitch !== false;
/* ((1.1.15) the open part's singer can be measured at any time, the song playing or not: one of the app's own engines */
const rpAny = () => { const p = PIPE(); try { return !!(p && typeof p.pitchAny === 'function' && p.pitchAny()); } catch (e) { return false; } };
/* ((1.1.15) ... and every other singer is listened to as it plays, while its part is open here */
function rpHear() { const p = PIPE(); if (p && typeof p.pitchListen === 'function') { try { p.pitchListen(rpOn() && rpCan()); } catch (e) {} } }
/* What a singer without a word on its render may still sing for a while after a change: the sound before it. VOCALOID7 and
   VoiSona sing a change 0.3 to 3 s after they took it; Studio 1's render is not waited for while the song plays */
const RP_STILL = 3000, RP_AHEAD = 8;
/* ((1.1.15) RP.pend: the stretches edited since the singer last held the part as it is - not to be taken from what it sings
   until it does. rpLiveOf: the list of pieces a live piece made of another one: the same line, only longer (lineFade) */
const rpLiveOf = new WeakMap(), rpRoot = l => (l && rpLiveOf.get(l)) || l;
function rpHeard(ev) {
  if (!E.on || !E.pipe || !ev || !ev.f0 || !rpOn() || E.choice == null || !rpCan()) return;
  if (RP.pend.length && ev.now && Math.min(ev.age, Date.now() - RP.pendAt) >= (rpLive() || E.kind === 'synthv1' ? RP_STILL : RP.pendAt ? 500 : 0)) { RP.pend = []; RP.pendAt = 0; } // (pendAt: when a change made in the singer's own window was seen here - the singer had it before we knew)
  const f = ev.f0, a = ev.from, b = a + f.length * ev.hop;
  for (const s of RP.pend) for (let i = Math.max(0, Math.ceil((s[0] - a) / ev.hop)), i1 = Math.min(f.length, Math.ceil((s[1] - a) / ev.hop)); i < i1; i++) f[i] = -2;
  const ns = rpNotes(), C = rpEntry(E.choice, true), was = C.segs, L0 = C.live;
  if (!ns.length) return;
  if (E.G) { RP.lead = P.rpLead(RP.lead, b - E.G.now, RP.run === ev.run); RP.run = ev.run; }
  const how = P.rpFlow(C, ev, { notes: ns, keys: rpKeysAt, sig: RP.snap ? (RP.snap.h != null ? RP.snap.h : (RP.snap.h = P.rpHash(RP.snap))) : undefined });
  if (!how) return;
  C.ver = (C.ver || 0) + 1;
  if (C.segs !== was) rpLiveOf.set(C.segs, rpRoot(was));
  if (C.live && C.live !== L0 && RP.snap) { C.snap = RP.snap; const c = choices().find(x => x.v === E.choice); if (c) { C.full = c.full; C.vs = rpVoiceSig(c); C.name = c.part.name; } } // (what it was measured under, as rpGot keeps it)
}
/* the open part's notes for the guard near [a, b] (kept while the part is the same: 20 times a second) */
function rpKeysAt(a, b) {
  const l = rpNotes(), c = RP.ks;
  if (!c || c.of !== l) { const k = rpKeys().sort((x, y) => x[0] - y[0]); let m = 0; for (const x of k) m = Math.max(m, x[1] - x[0]); RP.ks = { of: l, k, m }; }
  const { k, m } = RP.ks, out = [];
  let lo = 0, hi = k.length;
  while (lo < hi) { const z = (lo + hi) >> 1; if (k[z][0] < a - m - 0.3) lo = z + 1; else hi = z; }
  for (; lo < k.length && k[lo][0] < b + 0.3; lo++) if (k[lo][1] > a - 0.3) out.push(k[lo]);
  return out;
}
const rpEntry = (c, make) => { let x = c != null ? RP.parts.get(c) : null; if (!x && make && c != null) RP.parts.set(c, (x = { segs: [], low: 0, lowUntil: 0 })); return x || null; };
// ((1.2) … and the app's own VOCALOID engine, which knows which seconds it has rendered — not VOCALOID7's plugin: the
// pipe says which of the two the open singer is (rendChecked); without that word, by the kind as before)
const rpLive = () => {
  try { const p = PIPE(); if (p && typeof p.rendChecked === 'function' && E.pipe && E.targetId != null) { const c = p.rendChecked(E.targetId); if (c === true || c === false) return !c; } } catch (e) {}
  return !/^(synthv|synthv1|test)$/.test(String(E.kind || (E.part && E.part.kind) || '')); // (the singers whose render the host can check: vocalpipe.js rendKind)
};
function rpShow(on) { E.side.prefs.rendPitch = !!on; sideSave(); rpHear(); if (on) rpArm(50); else if (RP.t) { clearTimeout(RP.t); RP.t = 0; } ui(); }
/* a look RP after ms (the sooner of it and one already set) */
function rpArm(ms) {
  if (!E.on || !rpOn() || RP.manual) return; // (manual: the tests look themselves)
  const at = Date.now() + Math.max(0, ms | 0);
  if (RP.t && RP.tAt <= at) return;
  if (RP.t) clearTimeout(RP.t);
  RP.tAt = at;
  RP.t = setTimeout(rpTick, Math.max(0, ms | 0));
  if (RP.t && typeof RP.t.unref === 'function') RP.t.unref();
}
/* the open part can be measured at all: a singer's, its pipe session ours, a host that measures (pipe.canPitch) */
function rpCan() {
  if (!E.on || !E.pipe || !E.session || !E.part || E.choice == null || !rpOn() || E.hold || E.wait || E.switching) return false;
  const p = PIPE();
  if (!p || typeof p.pitch !== 'function') return false;
  try { if ('session' in p && p.session !== E.session) return false; return typeof p.canPitch !== 'function' || !!p.canPitch(); } catch (e) { return false; }
}
/* the singer holds the change and has rendered it ("Up to date"), and the editing has been calm a moment */
function rpReady(now) {
  const s = RP.st;
  if (!s || s.id !== String(E.targetId) || !(s.state === 'ready' || s.state === 'idle' || (s.state === 'rendering' && rpAny())) || ((s.render || rendOf()) && !rpAny())) return false; // ((1.1.15) an engine: its phrases that are made can be measured while the others are being made (rpTick leaves those out)
  // ((1.1.5, hunt7) … and the singer HOLDS every change of the part (the pipe: nothing of it on its way — its last write in
  // and read back). A part opened again with its write still going said "idle" at once (vocalpipe.js revive), and the old
  // sound was measured and kept as the line of the notes as they are now
  { const p = PIPE(); try { if (p && typeof p.caughtUp === 'function' && !p.caughtUp()) return false; } catch (e) { return false; } }
  return now - RP.calmAt >= (rpLive() ? RP_CALM_LIVE : RP_CALM);
}
/* ((1.1.5, hunt7) the open part's notes as [song s from, to, key, drawn (a pitch drawn on it)] — what a measure is held
   against (rpFollows) */
P.rpDrawnIn = (pt, a, b) => { let i = 0, j = pt.length; while (i < j) { const m = (i + j) >> 1; if (pt[m][0] < a) i = m + 1; else j = m; } return i < pt.length && pt[i][0] <= b; }; // ((1.1.15) is one of the points, in their order, within [a, b]? (a song's line is tens of thousands of them, and this is asked for every note while it plays)
function rpKeys() {
  const out = [], pt = E.part && Array.isArray(E.part.pitch) ? E.part.pitch.filter(q => q && q[1] != null) : [], over = rpOverOpen(), off = P.rpSilent(E.part, VE(), over, rpOffOpen()); // ((1.1.5, hunt8) off: not sung (muted, its group muted) — no sound to follow ((1.1.5, wf-rp) — nor under a later part: over
  for (const n of notes()) { if (!n || !(n.dur > 0) || off.has(String(n.id))) continue; out.push([secOf(n.on), secOf(over ? P.rpSungTo(over, n) : n.on + n.dur), n.key, P.rpDrawnIn(pt, n.on - 1, n.on + n.dur + 1) || !!(n.attrs && n.attrs.pitchMode >= 1)]); } // (drawn — or rapped (Synthesizer V's rap: no key to hold): not held to its key
  return out;
}
/* the open part's notes in song seconds, merged (kept while the part is the same) */
function rpNotes() {
  const ver = E.session && typeof E.session.version === 'function' ? E.session.version() : -1, ns = notes(), c = RP.ns, over = rpOverOpen(), toff = rpOffOpen();
  if (c && c.part === E.part && c.ver === ver && c.n === ns.length && c.tempo === E.part.tempo && c.over === over && c.toff === toff) return c.l;
  const l = [], off = P.rpSilent(E.part, VE(), over, toff); // ((1.1.5, hunt8) a note its singer does not sing (muted, its group muted) is no place to measure: its silence was asked again RP_TRIES times ((1.1.5, wf-rp) — nor one under a later part (over)
  for (const n of ns) {
    if (!n || !(n.dur > 0) || off.has(String(n.id))) continue;
    const a = secOf(n.on), b = secOf(over ? P.rpSungTo(over, n) : n.on + n.dur), z = l[l.length - 1];
    if (z && a <= z[1] + 1e-9) z[1] = Math.max(z[1], b); else l.push([a, b]);
  }
  RP.ns = { part: E.part, ver, n: ns.length, tempo: E.part.tempo, l, over, toff };
  return l;
}
/* ((1.1.5, wf-rp) round 9 #7 — WHERE A SINGER'S PARTS ARE NOT SUNG: VOCALOID7 sings only the later of two parts that
   overlap on a track (vefmt-v7.js unsungOf). mine: one singer's parts (choices), the open one as it is edited (E.part)
   → Map partKey → [[from, to] …] (ticks) — empty for a singer that has no such rule */
function rpOverMap(mine, reads) { // (reads: the singer's own reads only — its parts while they may be moving (rpRemap))
  const f = mine && mine.length && mine[0].target ? FM()[mine[0].target.kind] : null;
  if (!f || typeof f.unsungOf !== 'function') return new Map();
  try { return f.unsungOf(mine.map(c => (!reads && c.v === E.choice && E.pipe && E.part ? E.part : c.full)).filter(Boolean)); } catch (e) { return new Map(); }
}
/* … the open part's (the same list while nothing of it or of its singer's parts changed: rpNotes keeps its notes by it;
   the editor draws the notes there as muted — noteState) → [[from, to] …] or null */
const RPO = { part: null, ver: -2, fulls: null, over: null, at: 0, off: undefined };
function rpOverOpen(soon) { // (soon: a list made up to 100 ms ago will do — noteState, every frame)
  if (!E.on || !E.pipe || !E.part || E.choice == null || E.targetId == null) return null;
  const f = FM()[E.part.kind];
  if (!f || typeof f.unsungOf !== 'function') return null;
  const ver = E.session && typeof E.session.version === 'function' ? E.session.version() : -1, now = Date.now();
  if (soon && RPO.part === E.part && now - RPO.at < 100) return RPO.over; // (its own edits too: a drag's every move is one)
  const mine = choices().filter(c => c.target && String(c.target.id) === String(E.targetId)), fulls = mine.map(c => c.full);
  RPO.at = now;
  if (RPO.part === E.part && RPO.ver === ver && RPO.fulls && RPO.fulls.length === fulls.length && RPO.fulls.every((x, i) => x === fulls[i])) return RPO.over;
  const over = rpOverMap(mine).get(E.part.key) || null;
  RPO.over = over && RPO.over && JSON.stringify(over) === JSON.stringify(RPO.over) ? RPO.over : over;
  // ((1.1.5, wf-int) … and whether its TRACK is muted or turned off as its singer holds it now (its read: the choice's full) —
  // the session's part keeps the extra it was read with (P.rpSilent)
  { const me = mine.find(c => c.v === E.choice), ex = me && me.full && me.full.extra; RPO.off = ex && typeof ex.trackOff === 'boolean' ? ex.trackOff : undefined; }
  RPO.part = E.part; RPO.ver = ver; RPO.fulls = fulls;
  return RPO.over;
}
/* ((1.1.5, wf-int) the open part's track muted or off as its singer holds it now (P.rpSilent's off) — undefined: not known
   here (its own extra says) */
function rpOffOpen() { rpOverOpen(true); return RPO.part === E.part ? RPO.off : undefined; }
/* ((1.1.5, wf-rp) round 9 #6 — PARTS THAT SOUND ON ONE OUTPUT: the output a part's track goes to (vocalpipe.js busAt — a
   VOCALOID7 track's busNo, 0 "Main"; a Synthesizer V track's under Track Combined, else 0: every track on output 1). What
   is measured on an output is all of them together: vocalpipe.js pitch leaves out where another part on it has notes. So
   part v of singer id changed over spans (song s) — its notes moved, came, went, went silent — changes what the OTHERS on
   its output were measured as there: their line was the sound with or without it. Each loses its line there (measured
   again when it is open), the open part too when the change was another's (rpTimes). It stayed: a part's line went on
   over notes another part sings now, and a gap where it had been left out stayed a gap. */
const rpBus = c => (c && c.full && c.full.extra && c.full.extra.bus > 0 ? c.full.extra.bus : 0);
function rpPair(id, v, spans, mine) {
  if (!spans || !spans.length || id == null) return;
  const pre = 'p:' + id + '\n';
  if (![...RP.parts.keys()].some(k => k !== v && k.startsWith(pre))) return;
  mine = mine || choices().filter(c => c.target && String(c.target.id) === String(id));
  const me = mine.find(c => c.v === v);
  if (!me) return;
  const b = rpBus(me);
  for (const c of mine) if (c.v !== v && rpBus(c) === b && RP.parts.has(c.v)) for (const s of spans) rpStaleIn(c.v, s[0], s[1]);
}
function rpTick() {
  RP.t = 0;
  rpHear(); // (1.1.15)
  if (!E.on || !rpOn()) return;
  rpArm(RP_POLL); // (looked at again in a moment: a pause, a render that ends, the view)
  const t0 = Date.now();
  if (RP.manual || t0 - RP.othersAt >= RP_POLL - 50) { RP.othersAt = t0; const ids = new Set(); for (const k of RP.parts.keys()) if (k !== E.choice && k.slice(0, 2) === 'p:') ids.add(k.slice(2, k.indexOf('\n'))); for (const id of ids) { try { rpRemap(id); rpTimes(id); } catch (e) {} } // ((1.1.5, hunt7) a singer given another tempo with no word of it (the Arrangement's follow: setTime) ((1.1.5, hunt8) rpRemap: its tracks deleted or added in its own window while no part of it is open (a score's part edited: the pipe reads no singer then) — a deleted track's line went on as the line of the track now at its place
    // ((1.1.5, wf-rp) the open part's singer too, its other parts held against what they were (rpSeen: one on the open part's
    // output changed in its own window — the open line there was the sound with it as it was); only while its list of parts
    // is the one last looked at (rpRemap goes by the pipe's word for it: its keys may have moved)
    const oid = E.targetId != null ? String(E.targetId) : null, kn = l => String(l).split('\u0002').map(r => r.split('\u0001').slice(0, 2).join('\u0001')).join('\u0002'); // (kn: its keys and names — not how many notes each has: the open part's change with its edits)
    if (oid != null && !ids.has(oid) && RP.parts.has(E.choice) && rpLists.has(oid) && kn(rpLists.get(oid)) === kn(rpListOf(oid))) { try { rpTimes(oid); } catch (e) {} }
    try { rpReover(); } catch (e) {} } // ((1.1.5, wf-rp) the open part's notes under a later part: as they were?
  if (!rpCan()) return;
  const now = Date.now(), mine = RP.ask && RP.ask.choice === E.choice;
  if (mine || (playingNow(E.G) && !rpAny()) || handBusy() || E.drag) return; // ((1.1.15) while the song plays: an engine's part (from its files); every other singer is heard as it plays (rpHeard)
  if (!rpReady(now)) { // ((1.1.5, hunt8) "Up to date" said but the pipe not caught up yet (its read-back a moment away): looked at again at once, for a second at most
    const s = RP.st;
    if (s && s.id === String(E.targetId) && (s.state === 'ready' || s.state === 'idle') && !s.render && RP.soon < 60) { RP.soon++; rpArm(RP_SOON); }
    return;
  }
  RP.soon = 0;
  const C = rpEntry(E.choice, true);
  if (C.lowUntil > now) { rpArm(C.lowUntil - now); return; }
  const G = E.G;
  if (!G || E.vs == null || !(E.secs > 0)) return;
  let ns = rpNotes();
  if (!ns.length) return;
  { const R = rpAny() ? rendOf() : null; if (R && Array.isArray(R.waitSec) && R.waitSec.length) { ns = P.rpLess(ns, R.waitSec); if (!ns.length) return; } } // ((1.1.15) the notes it has made: the line comes phrase by phrase
  const va = E.vs, vb = E.vs + E.secs, ext = E.secs / 3;
  // ((1.1.5, hunt8) the stretch just edited first — a short ask, quick to answer —, the rest of the view after it
  let want = null;
  if (RP.hot.length) {
    const wa = Math.max(0, va - ext), wb = vb + ext; // (in sight, or near: an edit out of sight waits for the view, as before)
    for (const h of P.rpJoin(RP.hot.map(x => [Math.max(wa, x[0]), Math.min(x[1], x[0] + RP_MOST, wb)]).filter(x => x[1] > x[0]), 0)) { want = P.rpAsk(C.segs, ns, h, h, { pad: RP_PAD, min: 0.06, join: 0.5, most: RP_HOT }); if (want) break; }
    if (!want) RP.hot = [];
  }
  if (!want) want = P.rpAsk(C.segs, ns, [va, vb], [Math.max(0, va - ext), vb + (playingNow(G) ? Math.max(RP_AHEAD, E.secs + ext) : ext)], { pad: RP_PAD, min: 0.06, join: 1.5, most: RP_MOST }); // ((1.1.15) playing (an engine's part): the next page as well, so that its line is there as the roll turns to it
  if (!want) return;
  const F = RP.fail;
  if (F && F.choice === E.choice && now < F.until && want[0] < F.b && want[1] > F.a) return; // (it could not be measured there just now: a while later)
  rpGo(want);
}
function rpGo(span) {
  const p = PIPE(), ask = RP.ask = { choice: E.choice, a: span[0], b: span[1], stale: [], snap: RP.snap, notes: rpKeys() };
  ask.sig = RP.snap && RP.snap.h != null ? RP.snap.h : P.rpHash(RP.snap); if (RP.snap) RP.snap.h = ask.sig; // ((1.1.5, hunt8) the part as asked for: put on the answer (seg.sig)
  { const c = choices().find(x => x.v === E.choice); if (c) { ask.full = c.full; ask.vs = rpVoiceSig(c); } } // ((1.1.5, wf-rp) what its singer held AS ASKED (rpGot keeps it: C.full, C.vs) — kept as it was when answered, a setting changed meanwhile was taken as measured (rpSettings)
  if (rpLive()) { const C = rpEntry(E.choice, false); ask.old = C ? C.segs.filter(s => s.stale && s.sig !== ask.sig && P.rpEnd(s) > span[0] && s.a < span[1]) : []; } // ((1.1.5, hunt8) what was sung there under another state of the part (before the edit): an answer that is still that is the old sound (rpGot)
  if (E.targetId != null && !rpLists.has(String(E.targetId))) { try { rpLists.set(String(E.targetId), rpListOf(E.targetId)); } catch (e) {} } // ((1.1.5, hunt8) the singer's tracks as this measure is asked under (rpRemap) // ((1.1.5, hunt7) notes: the part's notes as asked for (rpFollows) // ((1.1.5, hunt7) snap: the part as it was asked for — what it is found by when the singer's parts move (rpRemap)
  let pr;
  try { pr = Promise.resolve(p.pitch(span[0], span[1])); } catch (e) { pr = Promise.resolve(null); }
  pr.then(res => rpGot(ask, res), () => rpGot(ask, null));
}
function rpGot(ask, res) {
  if (RP.ask === ask) RP.ask = null;
  const f0 = res && res.f0 ? (res.f0 instanceof Float32Array ? res.f0 : Float32Array.from(res.f0, v => (v == null ? NaN : +v))) : null;
  if (!f0 || !f0.length || !(res.hop > 0) || !isFinite(res.from)) {
    if (res && res.refused) { if (ask.choice === E.choice) rpArm(300); return; } // ((1.1.15) not now, for a reason that passes: asked again soon (it was left alone for 2 s and more: a pause right after Play showed no line for that long)
    if (ask.stopped || ask.choice !== E.choice) return; // (stopped here, or another part opened: nothing against that stretch)
    // (not measured — refused (the song started), an older host, no answer: not asked there again for a while)
    const n = RP.fail && RP.fail.choice === ask.choice ? Math.min(4, RP.fail.n + 1) : 0;
    RP.fail = { choice: ask.choice, a: ask.a, b: ask.b, n, until: Date.now() + 2000 * Math.pow(2, n) };
    return;
  }
  if (RP.fail && RP.fail.choice === ask.choice) RP.fail = null;
  const C = rpEntry(ask.choice, true);
  let seg = { a: +res.from, hop: +res.hop, f0, stale: !!ask.stopped, sig: ask.sig };
  if (ask.cut < Infinity) { seg = P.rpCut([seg], ask.cut)[0] || null; if (!seg) { rpArm(30); return; } } // ((1.1.5, hunt7) its time changed from there on while it was measured (rpRetimed): that is of other seconds // ((1.1.5, hunt7) stopped (the editing left, the part let go) and back all the same: of the sound before whatever came since — dimmed
  // ((nearly) silent where the part has notes: not made yet — kept stale, asked again a little later)
  // ((1.1.5, hunt7) … or not the notes as they are (a voice where the part has none now, a note sung far off its key): the
  // singer had not made the new sound yet — a measure taken before it rendered the edit. Kept stale (not drawn), asked
  // again a little later, as for silence (rpFollows)
  if (ask.choice === E.choice && E.part) {
    const silent = !res.shared && P.rpCover(seg, rpNotes(), ask.a, ask.b) < 0.3, off = !P.rpFollows(seg, ask.notes || [], ask.a, ask.b), same = !!ask.old && ask.old.length > 0 && P.rpSame(seg, ask.old); // ((1.1.5, hunt8) same: a singer with no render check (VOCALOID7, VoiSona) still singing what it sang before the edit
    if ((silent || off || same) && C.low < RP_TRIES) { C.low++; seg.stale = true; C.lowUntil = Date.now() + RP_RETRY[Math.min(C.low, RP_RETRY.length) - 1]; if (same) seg.sig = ask.old[0].sig; else if (off) seg.sig = undefined; } else { C.low = 0; C.lowUntil = 0; } // ((1.1.5, hunt8) the old sound keeps the old state's sig: the next answer is held against it again
  }
  seg = P.rpGuard(seg, ask.notes || []); // ((1.1.5, hunt8) the tracker's own errors left out (after the checks above: they look at the sound as measured)
  C.segs = P.rpPut(C.segs, seg);
  for (const s of ask.stale) C.segs = P.rpStale(C.segs, s[0], s[1]); // (edited while it was measured: that stretch is of the sound before)
  if (ask.choice === E.choice && RP.snap) { C.snap = RP.snap; const c = choices().find(x => x.v === ask.choice); if (c) { C.full = ask.vs !== undefined ? ask.full : c.full; C.vs = ask.vs !== undefined ? ask.vs : rpVoiceSig(c); C.name = c.part.name; /* ((1.1.5, wf-rp) name: what its track was called when its line was made (rpRemap) */ if (!rpLists.has(String(c.target.id))) rpLists.set(String(c.target.id), rpListOf(c.target.id)); } } // (what the part was: held against it when it opens again) ((1.1.5, hunt8) and what its singer held then, its voice and settings: rpTimes holds them against what it holds later
  else if (!C.snap && ask.snap) C.snap = ask.snap; // ((1.1.5, hunt7) … another part open by now: as it was asked for
  rpArm(C.lowUntil ? C.lowUntil - Date.now() : 0); // ((1.1.5, hunt8) the next stretch asked at once (was 30 ms)
}
/* ((1.1.5, hunt7) the open part's TIME changed from song second t on (its tempo — here, in its singer's own window, given
   by the Arrangement): its notes are at other seconds there, and what was measured there is not drawn any more — it
   stayed where it was in the song, dimmed, off the notes it was sung on (a line beside the notes, not on them), until
   measured again. Cut, the measure on its way too; all: the singer's other parts as well (they share its time —
   Synthesizer V's tracks, VOCALOID7's) */
function rpRetimed(t, all) {
  if (!(t < Infinity)) return;
  const pre = all && E.targetId != null ? 'p:' + E.targetId + '\n' : null;
  for (const [c, C] of RP.parts) if (c === E.choice || (pre && c.startsWith(pre))) C.segs = P.rpCut(C.segs, t);
  RP.pend = P.rpJoin([...RP.pend, [t, Infinity]], 0); // (1.1.15)
  // ((1.1.5, wf-fuzz) … and the singer's OTHER parts as the open one (rpChanged, rpEdit): back to the start of the phrase the
  // change runs into, RP_PAD before it — they were cut at t only, and their notes just before it stayed drawn as sung
  // though the phrase they are sung in changed (fuzz9 seed 392). RP.snap: the open part as it is now (its new time)
  if (pre && RP.snap) for (const [c, C] of RP.parts) if (c !== E.choice && c.startsWith(pre)) rpTimeStale(C, RP.snap);
  if (RP.ask && (RP.ask.choice === E.choice || (pre && RP.ask.choice.startsWith(pre)))) RP.ask.cut = Math.min(RP.ask.cut == null ? Infinity : RP.ask.cut, t);
}
/* … and a singer's parts NOT open whose time changed (the Arrangement gave it another tempo, its own window): what was
   measured of each is cut from where its time is other than when it was last seen (C.snap) — their faint lines beside the
   open part stayed off their notes */
function rpTimes(id) {
  const pre = 'p:' + id + '\n';
  if (![...RP.parts.keys()].some(k => k.startsWith(pre))) return; // ((1.1.5, wf-rp) the open part's too: another part on its output changed (rpPair)
  const mine = choices().filter(c => c.target && String(c.target.id) === String(id));
  let over = null; // ((1.1.5, wf-rp) its notes under a later part (rpOverMap): made once, when wanted
  const overOf = c => (over || (over = rpOverMap(mine))).get(c.part.key);
  for (const c of mine) { // ((1.1.5, wf-rp) a part put on another output (its bus — a VOCALOID7 track's busNo, Studio 2 going to Track Combined): see rpRebus
    const bw = RP_BUS.get(c.v), bn = rpBus(c);
    RP_BUS.set(c.v, bn);
    if (bw !== undefined && bw !== bn) rpRebus(c, bw, mine, overOf);
  }
  for (const c of mine) {
    if (c.v === E.choice || !c.full) continue;
    const C = RP.parts.get(c.v);
    if (!C || !C.snap || !C.segs.length) { rpSeen(id, c, overOf, mine); continue; } // ((1.1.5, wf-rp) a part not measured: what it sounds like still makes the others' lines on its output
    RP_SEEN.delete(c.v);
    const now = P.rpSnap({ tpq: c.full.tpq, tempo: c.full.tempo, notes: [] }), t = P.rpTimeFrom(C.snap, now);
    if (t < Infinity) { C.segs = P.rpCut(C.segs, t); rpTimeStale(C, now); C.snap = Object.assign({}, C.snap, { tpq: now.tpq, tempo: now.tempo }); } // ((1.1.5, wf-fuzz) rpTimeStale: the phrase it runs into too
    // ((1.1.5, hunt8) … and ANYTHING of it changed since it was last seen — in its singer's own window while another part
    // (a score's, another singer's) is edited: its notes, lanes, groups (what P.rpChanged holds), its voice and settings.
    // Only the time was looked at: its faint line beside the open part stayed drawn as sung over notes moved, a lane
    // drawn, a voice setting changed there (fuzz8). Looked at when what its singer holds is another read (c.full: the
    // same object while its bytes are the same)
    if (c.full !== C.full) {
      const snap = P.rpSnap(c.full, undefined, overOf(c)), vs = rpVoiceSig(c), was = C.snap;
      if (C.vs !== undefined && vs !== C.vs) C.segs = P.rpStale(C.segs, 0, Infinity);
      else for (const w of P.rpChanged(C.snap, snap, { pad: RP_PAD, gap: RP_GAP, content: true })) C.segs = P.rpStale(C.segs, w[0], w[1]);
      C.full = c.full; C.snap = snap; C.vs = vs; C.name = c.part.name;
      rpPair(id, c.v, P.rpSounding(was, snap, RP_PAD), mine); // ((1.1.5, wf-rp) round 9 #6: and the others' on its output there
    }
  }
}
/* ((1.1.5, wf-rp) a part of singer id that has no line of its own, held against what it was when last looked at (RP_SEEN):
   where it sounds otherwise now, the lines of the parts on its output go (rpPair). Only a part on an output where a
   line was measured is looked at (the others change nothing drawn) */
const RP_SEEN = new Map(); // (a choice → { full: its read when last looked at, snap: P.rpSpans of it })
const RP_BUS = new Map(); // ((1.1.5, wf-rp) a choice → the output it was on when last looked at (rpTimes)
/* ((1.1.5, wf-rp) part c put on another output (from bus `was` to the one it is on now): its own line was measured on the
   other one — with or without the parts there left out — and the lines of the parts on either output were measured with
   or without it: its line goes, and theirs where it sounds (rpPair's rule) */
function rpRebus(c, was, mine, overOf) {
  if (RP.parts.has(c.v)) rpStaleIn(c.v, 0, Infinity);
  const now = rpBus(c), sp = c.v === E.choice && E.pipe && RP.snap ? RP.snap : c.full ? P.rpSpans(c.full, undefined, overOf(c)) : null;
  if (!sp) return;
  const spans = P.rpSounding({ tpq: sp.tpq, tempo: sp.tempo, notes: new Map() }, sp, RP_PAD);
  for (const x of mine) if (x.v !== c.v && RP.parts.has(x.v) && (rpBus(x) === was || rpBus(x) === now)) for (const s of spans) rpStaleIn(x.v, s[0], s[1]);
}
function rpSeen(id, c, overOf, mine) {
  const S = RP_SEEN.get(c.v);
  if (S && S.full === c.full) return;
  const b = rpBus(c);
  if (!mine.some(x => x.v !== c.v && rpBus(x) === b && RP.parts.has(x.v))) { RP_SEEN.delete(c.v); return; }
  const snap = P.rpSpans(c.full, undefined, overOf(c));
  if (S) rpPair(id, c.v, P.rpSounding(S.snap, snap, RP_PAD), mine);
  RP_SEEN.set(c.v, { full: c.full, snap });
  while (RP_SEEN.size > 64) RP_SEEN.delete(RP_SEEN.keys().next().value);
}
/* ((1.1.5, wf-fuzz) a part not open whose time is now that of snapshot S (its tempo): what an edit of its time makes stale
   of the open part (P.rpChanged: from where the time is other on, back to the start of the phrase that runs into, RP_PAD
   before it) is stale of its line too — its notes as last seen (C.snap), at their seconds then and now */
function rpTimeStale(C, S) {
  if (!C || !C.snap || !S) return;
  const B = Object.assign({}, C.snap, { tpq: S.tpq, tempo: S.tempo });
  for (const w of P.rpChanged(C.snap, B, { pad: RP_PAD, gap: RP_GAP })) C.segs = P.rpStale(C.segs, w[0], w[1]);
}
/* ((1.1.5, hunt8) a part's voice and its settings as its singer holds them (its format's voiceOf / voiceParams), as text */
function rpVoiceSig(c) {
  const f = c && c.target ? FM()[c.target.kind] : null, st = c && c.target && c.target.it ? c.target.it.state : null;
  if (!f || !st) return '';
  try {
    const vp = typeof f.voiceParams === 'function' ? Object.assign({}, f.voiceParams(st, c.part.key)) : null; // ((1.1.5, wf-rp) not the settings that change no pitch (P.RP_QUIET_VOICE)
    for (const k of P.RP_QUIET_VOICE[c.target.kind] || []) if (vp) delete vp[k];
    return JSON.stringify([typeof f.voiceOf === 'function' ? (f.voiceOf(st, c.part.key) || {}).name || null : null, vp]);
  } catch (e) { return ''; }
}
/* [a, b) of part c changed */
function rpStaleIn(c, a, b) {
  const C = rpEntry(c, false);
  if (C) { C.segs = P.rpStale(C.segs, a, b); C.low = 0; C.lowUntil = 0; }
  if (c === E.choice) { RP.pend = P.rpJoin([...RP.pend, [a, b]], 0); if (RP.pend.length > 32) RP.pend = [[RP.pend[0][0], RP.pend[RP.pend.length - 1][1]]]; } // (1.1.15)
  if (RP.ask && RP.ask.choice === c) RP.ask.stale.push([a, b]);
}
/* every part of target id (all of it: its voice, its settings …) — or one choice */
function rpStaleAll(id, choice) {
  const pre = id != null ? 'p:' + id + '\n' : null;
  for (const c of [...RP.parts.keys()]) if (c === choice || (pre && c.startsWith(pre))) rpStaleIn(c, 0, Infinity);
  if (RP.ask && (RP.ask.choice === choice || (pre && RP.ask.choice.startsWith(pre)))) RP.ask.stale.push([0, Infinity]);
  if (E.choice != null && (E.choice === choice || (pre && E.choice.startsWith(pre)))) RP.pend = [[0, Infinity]]; // (1.1.15)
}
/* the part opened: what it holds now is what an edit is held against — and what changed of it since it was last
   measured while it was not open (in its singer's own window, the Arrangement's tempo …) is stale. A measure on its
   way for another part is stopped (the host's time is this part's now). */
function rpOpen() {
  if (RP.ask && RP.ask.choice !== E.choice) { RP.ask.stopped = true; const p = PIPE(); try { if (p && typeof p.pitchStop === 'function') Promise.resolve(p.pitchStop()).catch(() => {}); } catch (e) {} }
  const over = E.pipe && E.part ? rpOverOpen() : null, toff = E.pipe && E.part ? rpOffOpen() : undefined;
  RP.snap = E.pipe && E.part ? Object.assign(P.rpSnap(E.part, undefined, over, toff), { over, toff }) : null; // ((1.1.5, wf-rp) its notes under a later part: silent (over: kept — rpReover)
  const C = RP.snap ? rpEntry(E.choice, false) : null;
  if (C && C.snap) rpRetimed(P.rpTimeFrom(C.snap, RP.snap), false);
  if (C && C.snap) for (const s of P.rpChanged(C.snap, RP.snap, { pad: RP_PAD, gap: RP_GAP, content: true })) rpStaleIn(E.choice, s[0], s[1]); // ((1.1.5, hunt8) content: what it was last seen as may be a read of its singer's (rpTimes), whose note ids are other than the session's
  if (C) C.snap = RP.snap;
  RP.openAt = Date.now(); RP.calmAt = Date.now(); RP.editAt = 0; RP.ns = null; RP.hot = []; RP.soon = 0; RP.pend = [[0, Infinity]]; RP.pendAt = 0; RP.ks = null; /* ((1.1.15) pend: until the pipe says that its singer holds it */ // ((1.1.5, hunt8) hot: the stretches just edited — another part's
  rpArm(RP_CALM);
}
/* the editing ended: what was measured is kept, stale — nothing tells what its singers do meanwhile (a voice changed in
   a singer's own window); shown dimmed when the editing comes back, until measured again */
function rpLeave() {
  if (RP.t) { clearTimeout(RP.t); RP.t = 0; }
  if (RP.ask) { RP.ask.stopped = true; const p = PIPE(); try { if (p && typeof p.pitchStop === 'function') Promise.resolve(p.pitchStop()).catch(() => {}); } catch (e) {} }
  for (const c of [...RP.parts.keys()]) rpStaleIn(c, 0, Infinity);
  RP.snap = null; RP.st = null;
  { const p = PIPE(); try { if (p && typeof p.pitchListen === 'function') p.pitchListen(false); } catch (e) {} } // (1.1.15)
}
/* an edit of the open part (the core's change; live: a drag going on — held against it when it ends) */
function rpEdit(live, content) { // ((1.1.5, hunt8) content: the notes known by what they are (a part taken in from the singer's own window: its notes' ids are the read's, not the session's — by id all of it was stale)
  if (!E.pipe || !E.part) return;
  RP.editAt = RP.calmAt = Date.now();
  if (live) return;
  const over = rpOverOpen(), toff = rpOffOpen(), after = Object.assign(P.rpSnap(E.part, undefined, over, toff), { over, toff }), before = RP.snap; // ((1.1.5, wf-rp) over: its notes under a later part — silent
  RP.snap = after;
  if (before) rpRetimed(P.rpTimeFrom(before, after), true);
  if (before) for (const s of P.rpChanged(before, after, { pad: RP_PAD, gap: RP_GAP, content: !!content })) { rpStaleIn(E.choice, s[0], s[1]); RP.hot.push([s[0], s[1]]); } // ((1.1.5, hunt8) hot: asked first
  if (before) rpPair(E.targetId, E.choice, P.rpSounding(before, after, RP_PAD)); // ((1.1.5, wf-rp) round 9 #6: the parts on its output — their line there was the sound with it as it was
  if (RP.hot.length > 8) RP.hot = RP.hot.slice(-8);
  const C = rpEntry(E.choice, false);
  if (C) C.snap = after;
  rpArm(RP_CALM);
}
/* ((1.1.5, wf-rp) round 9 #7 — the open part's notes sung, or not, for a reason outside it: a later part of its VOCALOID7
   track moved, came or went (its own window, Delete Track …: rpOverOpen another). What changed of it is stale, as for an
   edit of it — and of the parts on its output (rpPair). Its notes there stayed drawn as they were: a note sung again had
   no line, nor was it asked for */
function rpReover() {
  if (!E.on || !E.pipe || !E.part || !RP.snap) return;
  const over = rpOverOpen(), toff = rpOffOpen();
  if ((RP.snap.over || null) === over && RP.snap.toff === toff) return; // ((1.1.5, wf-int) toff: its track muted or unmuted in its singer's own window
  const before = RP.snap, after = Object.assign(P.rpSnap(E.part, undefined, over, toff), { over, toff });
  RP.snap = after;
  for (const s of P.rpChanged(before, after, { pad: RP_PAD, gap: RP_GAP })) { rpStaleIn(E.choice, s[0], s[1]); RP.hot.push([s[0], s[1]]); }
  if (RP.hot.length > 8) RP.hot = RP.hot.slice(-8);
  rpPair(E.targetId, E.choice, P.rpSounding(before, after, RP_PAD));
  const C = rpEntry(E.choice, false);
  if (C) C.snap = after;
  rpArm(RP_CALM);
}
/* the pipe's status: when the change is in and rendered (rpReady); a write that no edit of the part explains (its voice,
   its settings, a tempo from elsewhere): the whole part */
function rpStatus(s) {
  const st = s && s.state ? String(s.state) : '', id = s && s.target && s.target.id != null ? String(s.target.id) : null, was = RP.st;
  RP.st = { state: st, id, render: !!(s && s.render) };
  if (!was || was.state !== st || was.id !== id || was.render !== RP.st.render) { RP.calmAt = Date.now(); RP.soon = 0; } // ((1.1.5, hunt8) soon: looked at again at once from each new word
  if (!E.on || !E.pipe || id == null || id !== String(E.targetId)) return;
  // (a write with no edit of the part just before it — its voice or settings from a panel, a tempo from elsewhere, the
  // project handed again —: what it changed is not known here, so all of it; a drag's writes each follow a move of it)
  if (st === 'writing' && Date.now() - RP.editAt > RP_OWN && Date.now() - RP.openAt > 1500) rpStaleAll(null, E.choice);
  rpArm(RP_CALM);
}
/* ((1.1.5, hunt7) a singer's parts at other places now (a track before them deleted or put back — the editor's Delete
   Track and its Undo —, added or deleted in its own window): each part's measured line goes with ITS track, found by
   what it holds (its notes as last seen here: C.snap) among the singer's parts now; one found nowhere, or not alone
   (two parts that hold the same), goes. Its line stayed at the old KEY: the track now there showed (dimmed, and faint
   beside the open part) the line of the track deleted before it. Looked at only when the singer's list of parts (keys,
   names, how many notes) is another than when last looked. */
const rpLists = new Map(); // a singer's id → its parts' list as last looked at
const rpListOf = (id, mine) => (mine || choices().filter(c => c.target && String(c.target.id) === String(id))).map(c => c.part.key + '\u0001' + String(c.part.name || '') + '\u0001' + (c.full && Array.isArray(c.full.notes) ? c.full.notes.length : -1)).join('\u0002');
function rpRemap(id) {
  const pre = 'p:' + id + '\n', mine = choices().filter(c => c.target && String(c.target.id) === String(id));
  const list = rpListOf(id, mine), prev = rpLists.get(id);
  if (prev === list) return;
  rpLists.set(id, list);
  for (const k of [...RP_SEEN.keys()]) if (k.startsWith(pre)) RP_SEEN.delete(k); // ((1.1.5, wf-rp) what its parts were (rpSeen): by keys that may hold other tracks now
  for (const k of [...RP_BUS.keys()]) if (k.startsWith(pre)) RP_BUS.delete(k); // (… and their outputs (rpTimes))
  if (prev === undefined) return; // ((1.1.5, hunt8) never looked at before (rpGot keeps the list a measure was taken under): nothing to follow — it is looked at every tick now
  const ents = [...RP.parts].filter(([k]) => k.startsWith(pre));
  if (!ents.length && !(RP.ask && RP.ask.choice.startsWith(pre))) return;
  const sigOf = snap => (snap && snap.notes && snap.notes.size ? [...snap.notes.values()].map(x => x.sig).sort().join('\u0001') : null), by = new Map(); // ((1.1.5, hunt8) a part with no notes is no one in particular: never found by that (two empty tracks — one deleted, the other moved to its place — took each other's lines)
  const ov = rpOverMap(mine, true); // ((1.1.5, wf-rp) its notes under a later part are silent ones (as rpEdit / rpTimes took them)
  for (const c of mine) { if (!c.full) continue; const x = sigOf(P.rpSnap(c.full, undefined, ov.get(c.part.key))); if (x != null) by.set(x, by.has(x) ? null : c.v); }
  // ((1.1.5, hunt8) … else by its NAME, where that names one track then and now: a track whose notes changed as well (in its
  // own window: rpTimes takes out what changed) lost its whole line here
  const oldName = new Map(), byName = new Map(), nameCount = new Map();
  for (const row of String(prev).split('\u0002')) { const r = row.split('\u0001'); if (r.length > 1) { oldName.set(r[0], r[1]); nameCount.set(r[1], (nameCount.get(r[1]) || 0) + 1); } }
  for (const c of mine) { const nm = String(c.part.name || ''); byName.set(nm, byName.has(nm) ? null : c.v); }
  const moved = new Map();
  for (const [k, C] of ents) {
    RP.parts.delete(k);
    const x = sigOf(C.snap);
    let to = x != null && by.has(x) ? by.get(x) : null;
    if (!to) { const nm = C.name != null ? String(C.name) : oldName.get(k.slice(pre.length)); if (nm && (nameCount.get(nm) || 0) <= 1 && byName.get(nm)) to = byName.get(nm); } // ((1.1.5, wf-rp) by the name its track had when its line was made (C.name): the list last looked at may be old for the open part's singer (its own changes are the session's — rpRemap is not run for it at each look), and a track renamed since went by its OLD name — the line of the open part went to a new vocal track given that name (fuzz9 seed 468)
    if (to && ![...moved.values()].includes(to)) moved.set(k, to);
  }
  for (const [k, to] of moved) { const C = ents.find(e => e[0] === k)[1], c = mine.find(x => x.v === to); RP.parts.set(to, C); if (c) C.name = c.part.name; }
  // ((1.1.5, hunt8) a track that went keeps its line aside (RP.gone, by what it held): its Undo puts the same track back, and
  // the line comes back with it — every line of the singer was measured again after a Delete Track and its Undo (round 7
  // #8). Where a track went or came, the sound of the others may be another there (tracks that share an output: what one
  // measures there was theirs together): only THERE are the others' lines taken out — no longer all of them
  const spans = [], spanOf = (snap, v) => { if (!snap || !snap.notes) return; for (const x of snap.notes.values()) if (x.dur > 0) spans.push([P.secOf(snap, x.on) - RP_PAD, P.secOf(snap, x.on + x.dur) + RP_PAD, v]); };
  const goneKey = (nm, x) => String(id) + '\u0003' + String(nm == null ? '' : nm) + '\u0003' + x; // (by its name too: two tracks that hold the same are not taken for each other)
  for (const [k, C] of ents) if (!moved.has(k)) { const x = sigOf(C.snap); if (x != null) { RP.gone.set(goneKey(C.name != null ? C.name : oldName.get(k.slice(pre.length)), x), C); while (RP.gone.size > 16) RP.gone.delete(RP.gone.keys().next().value); } spanOf(C.snap, null); }
  const taken = new Set(moved.values()), was = new Map(); // ((1.1.5, wf-rp) was: the tracks of the list last looked at (name, how many notes) — one that has no line and was there then did not come: its notes take out no line (it was taken for one that came — the others' lines measured again under every track with no line of its own)
  for (const row of String(prev).split('\u0002')) { const r = row.split('\u0001'); if (r.length > 2) { const q = r[1] + '\u0001' + r[2]; was.set(q, (was.get(q) || 0) + 1); } }
  for (const c of mine) {
    if (taken.has(c.v) || RP.parts.has(c.v) || !c.full) continue;
    const snap = P.rpSnap(c.full, undefined, ov.get(c.part.key)), x = sigOf(snap), gk = goneKey(c.part.name, x), C = by.get(x) === c.v ? RP.gone.get(gk) : null; // (only one track now holds that: by)
    if (C) { RP.gone.delete(gk); RP.parts.set(c.v, C); C.full = c.full; C.name = c.part.name; }
    else { const q = String(c.part.name || '') + '\u0001' + (Array.isArray(c.full.notes) ? c.full.notes.length : -1); if (was.get(q) > 0) { was.set(q, was.get(q) - 1); continue; } } // ((1.1.5, wf-rp) there before (was)
    spanOf(snap, c.v); // (its own line: not taken out by its own coming back)
  }
  if (spans.length) for (const [k, C] of RP.parts) if (k.startsWith(pre) && C) for (const w of spans) if (w[2] !== k) rpStaleIn(k, Math.max(0, w[0]), w[1]); // ((1.1.5, wf-rp) rpStaleIn: the measure on its way too — it was of the sound before the track came or went, and put in as fresh over what was taken out here (fuzz9 seed 480: a track added in Studio 2's own window, on the open part's output)
  // (the measure on its way: with its part, found the same way — else stopped: its answer is no part's now. It was let
  // run with its part gone, and the next look asked for another: two measures at once)
  if (RP.ask && RP.ask.choice.startsWith(pre) && !RP.ask.stopped) {
    const x = sigOf(RP.ask.snap), to = x != null && by.has(x) ? by.get(x) : null;
    if (to) RP.ask.choice = to;
    else { RP.ask.stopped = true; const p = PIPE(); try { if (p && typeof p.pitchStop === 'function') Promise.resolve(p.pitchStop()).catch(() => {}); } catch (e) {} }
  }
}
/* the pipe's word of its tracks (vocalpipe.js tellTrack) */
function rpTrack(ev) {
  const id = ev && ev.id != null ? String(ev.id) : null;
  if (!id) return;
  if (ev.why === 'outside' || ev.why === 'swap' || ev.why === 'new') { try { rpRemap(id); rpTimes(id); if (id === String(E.targetId)) rpReover(); } catch (e) {} } // ((1.1.5, hunt7) see rpRemap, rpTimes ((1.1.5, wf-rp) rpReover: a later part of the open one's VOCALOID7 track changed there
  const key = (x, k) => 'p:' + x + '\n' + k;
  if (ev.why === 'rekey' && ev.was != null) { const C = RP.parts.get(key(id, ev.was)); if (C) { RP.parts.delete(key(id, ev.was)); RP.parts.set(key(id, ev.partKey), C); } if (RP.ask && RP.ask.choice === key(id, ev.was)) RP.ask.choice = key(id, ev.partKey); } // (the same track at another place in its singer)
  else if (ev.why === 'gone') RP.parts.delete(key(id, ev.partKey));
  else if (ev.why === 'swap') { if (ev.was != null && String(ev.was) !== id) { for (const c of [...RP.parts.keys()]) if (c.startsWith('p:' + ev.was + '\n')) RP.parts.delete(c); rpStaleAll(id); } else if (ev.voice) rpStaleAll(id); } // (another singer sings it now) ((1.1.5, hunt8) the SAME singer, no voice: a track of it deleted or put back (vocalpipe.js dropPart / undropPart) — rpRemap took out what that changes
  else if (ev.why === 'params' && P.rpQuietVoice(rpKindOf(id), ev.ids)) {} // ((1.1.5, wf-rp) round 9 #8: only settings that change no pitch (P.RP_QUIET_VOICE) — every line as it was
  else if (ev.why === 'outside' && ev.settings) rpSettings(id);
  else if (ev.why === 'voice' || ev.why === 'params') rpStaleAll(id); // ((1.1.5, wf-rp) not for ANY change of another singer in its own window: rpTimes above took out what changed of each of its parts — a lane that changes no pitch drawn there (round 9 #8) took out every line of that singer, and each was asked again
  rpArm(RP_CALM);
}
/* ((1.1.5, wf-rp) the kind of singer target id is (FM's key: 'vocaloid', 'synthv' …), or null */
function rpKindOf(id) { const c = choices().find(x => x.target && String(x.target.id) === String(id)); return c ? c.target.kind : null; }
/* ((1.1.5, wf-rp) a voice or its settings changed in singer id's own window (its notes as they were — the pipe's
   'outside' with settings): rpTimes held its parts that are not open against their voice and settings when last seen
   (rpVoiceSig); the open part here — all of its line out where its voice or settings are others than when it was
   measured (or that is not known), not for a setting that changes no pitch (P.RP_QUIET_VOICE). Every line of the singer
   went (round 9 #8: a breathiness setting) */
function rpSettings(id) {
  const c = String(E.targetId) === String(id) ? choices().find(x => x.v === E.choice) : null;
  if (!c) return;
  const C = RP.parts.get(c.v), vs = rpVoiceSig(c);
  if (!C || C.vs === undefined || C.vs !== vs) rpStaleAll(null, c.v);
  if (C) C.vs = vs;
}
/* Drawn by the page (index.html rollSv2Over: over the notes and the drawn pitch, under the playhead, clipped to the notes'
   area) every frame: no list is made, the cached frames are read in place — one point a CSS px or so, every gap kept. */
function rpPaint(ctx, G, o) {
  if (!E.on || !E.pipe || !rpOn() || !ctx || !G || !(G.pps > 0) || !(G.rowH > 0)) return;
  const own = o && o.own === false ? null : rpEntry(E.choice, false), others = E.view.others && Array.isArray(E.showV) ? E.showV : null; // ((1.1.5, one line) o.own false: the open part's measured line is in the roll's one pitch line (rpRuns)
  if (!(own && own.segs.length) && !(others && RP.parts.size > 1)) return;
  const r = G.r || 1, lw = Math.max(1, Math.round(1.25 * r * 4) / 4), tL = G.tL != null ? G.tL : E.vs || 0, tR = G.tR != null ? G.tR : tL + (E.secs || 8);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (others) for (const v of others) { if (v === E.choice || typeof v !== 'string' || v.slice(0, 2) !== 'p:') continue; const C = RP.parts.get(v); if (C && C.segs.length) rpLine(ctx, G, C.segs, tL, tR, 0.3, lw, false); }
  if (own && own.segs.length) rpLine(ctx, G, own.segs, tL, tR, 1, lw, true);
  ctx.restore();
}
function rpLine(ctx, G, segs, tL, tR, k, lw, halo) {
  const S = P.SV2, pps = G.pps, xs = G.playX - G.now * pps, ys = G.y0 + (G.hi + 0.5) * G.rowH, rh = G.rowH, px = 0.8 * (G.r || 1);
  for (const s of segs) {
    if (s.stale) continue; // ((1.1.5, hunt7) a stretch edited since it was measured is NOT drawn until it is measured again — the user's "they sometimes stay in the old position after you edit the note": it was drawn dimmed where the singer sang it before
    const f = s.f0, n = f.length, hop = s.hop;
    if (s.a + n * hop < tL || s.a > tR) continue;
    const i1 = Math.min(n, Math.ceil((tR - s.a) / hop) + 2);
    let pen = false, any = false, lx = 0, pv = NaN;
    ctx.beginPath();
    for (let i = Math.max(0, Math.floor((tL - s.a) / hop) - 1); i < i1; i++) {
      const v = f[i];
      if (v !== v) { pen = false; continue; }
      const x = xs + (s.a + i * hop) * pps, y = ys - v * rh;
      if (!pen || Math.abs(v - pv) > RP_JUMP) { ctx.moveTo(x, y); pen = true; lx = x; any = true; pv = v; continue; } // ((1.1.5, hunt8) a jump of more than RP_JUMP semitones from the frame before: a break, never a vertical line
      const nx = i + 1 < i1 ? f[i + 1] : NaN;
      if (x - lx >= px || nx !== nx || Math.abs(nx - v) > RP_JUMP) { ctx.lineTo(x, y); lx = x; } // (a point about a pixel on, and the last one before a gap or a jump)
      pv = v;
    }
    if (!any) continue;
    ctx.globalAlpha = k; ctx.strokeStyle = S.rend; ctx.lineWidth = lw; ctx.stroke(); // ((1.1.5, hunt7) no halo (the user's gray line)
  }
  ctx.globalAlpha = 1;
}
/* ((1.1.5, one line) The user: "i only want one line to show for the pitch that combines the two for the most accurate
   reading". With the pitch curve shown (View → the pitch switch) the roll draws ONE line for the open part (index.html
   rollSv2Over): what its singer sings, measured, wherever that is measured as it sounds now — and the part's own line
   (what its project or file holds, or what is made from its notes) everywhere else: between the measured stretches (a
   consonant, a breath, a quiet moment), where nothing is measured yet, a stretch edited and not measured again, a
   score's part. At each end of a measured stretch the two are joined over RP_JOIN s (from the part's line to the sound),
   so it is one line with no step. Show Rendered Pitch off: the part's own line alone, as before; the pitch curve off:
   the measured line alone, as before. The other parts' faint measured lines stay as they were.
   rpRuns(tL, tR) → the measured stretches about the view (RP_RUNS_PAD s either side) — [{ t: [song seconds], v: [MIDI
   notes] }] in time order, each a run of frames that all have a pitch, a frame apart, no jump of more than RP_JUMP
   semitones in it, joined ACROSS the pieces it was measured in (two measures side by side are one run: no join in the
   middle of a note) — or null (Show Rendered Pitch off, no part of a singer open, nothing measured). Made again only
   when the pieces, the view (by the second) or a drag's stretch change. */
const RP_JOIN = 0.04, RP_RUNS_PAD = 2;
let rpRunsC = null;
/* … and while a drag is live (a note moved, a curve drawn by hand: its moves are no edits yet for the measure — rpEdit
   at its end) the stretch it has changed so far (P.rpChanged against the part as last measured, RP.snap — the over and
   off kept from it, nothing worked out again for them) is left out of the runs: the line there is the one being
   drawn, not the sound from before. At most every RP_DRAG_MS; null when no drag is live. */
const RP_DRAG_MS = 50;
function rpDragOut() {
  const d = E.drag && E.drag.d;
  if (!d || !d.live || !RP.snap || !E.part) { RP.dragOut = null; RP.dragPart = null; return null; }
  if (E.part === RP.dragPart) return RP.dragOut || null;
  const now = Date.now();
  if (RP.dragOut && now - (RP.dragAt || 0) < RP_DRAG_MS) return RP.dragOut;
  RP.dragAt = now; RP.dragPart = E.part;
  let out = [];
  try { const b = RP.snap, a = Object.assign(P.rpSnap(E.part, undefined, b.over, b.toff), { over: b.over, toff: b.toff }); out = P.rpChanged(b, a, { pad: RP_PAD, gap: RP_GAP }); } catch (e) { out = []; }
  return (RP.dragOut = out);
}
function rpRuns(tL, tR) {
  if (!E.on || !E.pipe || !rpOn() || !(tR > tL)) return null;
  const own = rpEntry(E.choice, false);
  if (!own || !own.segs.length) return null;
  const out = rpDragOut(), a = Math.floor(tL) - RP_RUNS_PAD, b = Math.ceil(tR) + RP_RUNS_PAD, C = rpRunsC;
  if (C && C.segs === own.segs && C.ver === own.ver && C.live === own.live && C.a === a && C.b === b && C.out === out) return C.runs.length ? C.runs : null; // ((1.1.15) ver: the live piece grew in place
  const runs = [], inOut = t => { if (out) for (const x of out) if (t >= x[0] && t <= x[1]) return true; return false; };
  let cur = null;
  const close = () => { if (cur) runs.push(cur); cur = null; };
  for (const s of own.segs.slice().sort((x, y) => x.a - y.a)) {
    if (s.stale || !s.f0 || !(s.hop > 0)) { close(); continue; }
    const f = s.f0, n = f.length, hop = s.hop;
    if (s.a + n * hop < a || s.a > b) { close(); continue; }
    const i1 = Math.min(n, Math.ceil((b - s.a) / hop) + 1);
    for (let i = Math.max(0, Math.floor((a - s.a) / hop)); i < i1; i++) {
      const v = f[i], t = s.a + i * hop;
      if (v !== v || inOut(t)) { close(); continue; }
      if (cur) {
        const lt = cur.t[cur.t.length - 1];
        if (t <= lt + 1e-9) continue; // (two pieces overlapping by a frame: the first one's)
        if (t - lt > hop * 1.5 || Math.abs(v - cur.v[cur.v.length - 1]) > RP_JUMP) close();
      }
      if (!cur) cur = { t: [], v: [] };
      cur.t.push(t); cur.v.push(v);
      cur.live = own.live && s === own.live.seg ? s.a + n * hop : 0; // ((1.1.15) it is of the piece that grows (up to there): what it has of what is not heard yet is not drawn yet (rpEdge)
    }
  }
  close();
  rpRunsC = { segs: own.segs, ver: own.ver, live: own.live, a, b, out, runs };
  return runs.length ? runs : null;
}
/* ((1.1.15) where the measured line of run R ends in a frame with the playhead at song second now: the host is a moment ahead
   of what is heard and tells it in steps of 50 ms - the line goes on with the playhead, smoothly, not in those steps. R.live:
   how far the piece that grows is told; every run of it ends at the playhead, also one that a consonant or a note's end has
   ended already (with a Speaker delay or Bluetooth the line jumped ahead syllable by syllable). One not heard yet: no length */
const rpEdge = (R, now) => { const e = R.t[R.t.length - 1]; return R.live && playingNow(E.G) && P.rpEndAt(R.live, now, RP.lead) === now ? Math.max(R.t[0], Math.min(e, now)) : e; };
/* ===================== (1.1.5, pitch) end ===================== */
function registerUnder(def) {
  if (!def || !def.id || typeof def.paint !== 'function') return null;
  const i = UNDER.findIndex(u => u.id === def.id);
  if (i >= 0) UNDER[i] = def; else UNDER.push(def);
  UNDER.sort((a, b) => (+a.order || 0) - (+b.order || 0));
  return { remove: () => { const k = UNDER.indexOf(def); if (k >= 0) UNDER.splice(k, 1); } };
}
function under(ctx, G) {
  if (!E.on || !G || !(G.aw > 0)) return;
  // ((1.1.1, round 4) "make the parameters panel transparent and make the portrait image not crop when you open the
  // parameters panel, it will sit behind it": the room the bottom panels take is the roll's own ground (not a panel's
  // dark one), what is drawn under the notes may go on down through it (clipped to the rows and that room: G.yb), and
  // the panels lay only a thin veil over it (paint, below))
  const yb = G.yb > G.y1 ? G.yb : G.y1;
  if (yb > G.y1) { const L = look(); ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = L.rowW; ctx.fillRect(G.bx, G.y1, Math.max(0, G.x0 + G.aw - G.bx), yb - G.y1); ctx.restore(); }
  const hd = E.head; if (hd && hd.top != null && hd.y > hd.top) { ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = look().rowW; ctx.fillRect(G.bx, hd.top, Math.max(0, G.x0 + G.aw - G.bx), hd.y - hd.top); ctx.restore(); } // ((1.1.15) the panels over the notes: the same ground
  for (const u of UNDER) { ctx.save(); try { ctx.beginPath(); ctx.rect(G.x0, G.y0, G.aw, yb - G.y0); ctx.clip(); u.paint(ctx, G); } catch (e) {} ctx.restore(); }
}
/* ((1.1.1, studio look) the part strip shown or not (the Arrangement lists the tracks itself) */
function setStrip(on) {
  const to = on ? 1 : 0;
  E.stripOff = !on;
  if (STRIP.to === to) return;
  if (E.on && glides()) { E.tick = nowMs(); STRIP.from = stripK(); STRIP.t0 = E.tick; if (typeof window.markLayout === 'function') window.markLayout(GLIDE_MS + 120); } else { STRIP.from = to; STRIP.t0 = 0; }
  STRIP.to = to;
}
function registerPanel(def) {
  if (!def || !def.id) return null;
  const old = E.panels.findIndex(p => p.def.id === def.id), p = { def, open: false, box: null, h: 0, el: null, api: null, side: def.side === 'left' ? 'left' : !!def.side }; // ((tlq-look) side: 'left' | 'right' | true — the left side bar where the look has one, else the column at the right as ever)
  const set = on => {
    on = !!on; if (p.open === on) return;
    if (p.side && on) for (const q of E.panels) if (q !== p && q.side && q.open && leftOf(q) === leftOf(p)) q.api.close(); // ((1.0.29, side panels) one side panel at a time, as in Studio 2 ((tlq-look) one a side)
    const glide = !p.side && E.on && glides(); // ((1.1.15) in Studio it glides: closing, it is there until it is out of sight (frame)
    if (glide) { const k = panelK(p, nowMs()); p.from = k; p.t0 = nowMs(); } else p.t0 = 0;
    p.out = glide && !on;
    if (!p.side) E.lanesOff = []; // (by hand: lanesFit)
    if (on) p.at = nowMs();
    p.open = on; if (!on && !glide) p.box = null;
    if (p.side && !leftOf(p)) { E.side.open = on ? def.id : E.side.open === def.id ? null : E.side.open; sideSave(); }
    if (E.on && !p.out) tell(p, on); ui(); emit('panel', def.id);
    if (glide && typeof window.markLayout === 'function') window.markLayout(GLIDE_MS + 80);
  };
  p.api = { open: () => set(true), close: () => set(false), toggle: () => set(!p.open), isOpen: () => p.open };
  if (old >= 0) { p.open = E.panels[old].open; p.el = E.panels[old].el; E.panels[old] = p; } else { E.panels.push(p); if (p.side && E.side.open === def.id) p.open = true; } // ((1.0.29, side panels) the side panel that was open last time is open again)
  if (E.el.bar) buildBar();
  if (p.side && E.el.sideBar) sideIcons();
  return p.api;
}
/* ((1.1.15) how much of a bottom panel is in sight now (0 … 1), eased as every tween of the app (220 ms); a closed one's end:
   its own show(false) */
const GLIDE_MS = 220, nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const glides = () => { try { const c = document.documentElement.classList; return typeof window !== 'undefined' && c.contains('studio') && !c.contains('st-calm') && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
function panelK(p, t) {
  if (!p.t0) return p.open ? 1 : 0;
  const u = Math.min(1, Math.max(0, (t - p.t0) / GLIDE_MS)), k = p.from + ((p.open ? 1 : 0) - p.from) * (1 - Math.pow(1 - u, 3));
  if (u < 1) return k;
  p.t0 = 0;
  if (p.out) { p.out = false; if (!p.open) { p.box = null; tell(p, false); if (p.el) p.el.hidden = true; } }
  return p.open ? 1 : 0;
}
const tell = (p, on) => { try { if (p.def.show) p.def.show(on); } catch (e) {} };
function showPanel(id, on) { const p = E.panels.find(x => x.def.id === id); if (!p) return false; if (on === undefined ? !p.open : on) p.api.open(); else p.api.close(); return p.open; }
function panelEl(id) {
  const p = E.panels.find(x => x.def.id === id);
  if (!p || !E.el.layer) return null;
  if (p.side) return sideEl(p); // (1.0.29, side panels) its place in the column
  if (!p.el) { p.el = document.createElement('div'); p.el.className = 've-panel'; p.el.dataset.panel = id; p.el.style.visibility = 'hidden'; E.el.layer.appendChild(p.el); if (p.box && E.rect && E.G && p.open) panelPlace(p, E.G.r); } // ((1.1.15) in its place at once: made as the panel is painted for the first time, it stood a frame long at the roll's top left
  return p.el;
}

/* ===== (1.0.29, side panels — v129-notes/briefs/sv2-panels.md) Synthesizer V Studio 2's side panels =====
   A narrow bar of icons at the editor's right edge; a click on one opens its panel in a column between the roll and
   the bar, a click on it again (or on another) closes / changes it; the open one's icon is lit. The column's left edge
   is dragged to make it wider or narrower. The roll is narrower by both (sideFrame, asked by frame()); the toolbar,
   the part strip and the status bar keep the whole width.
   For other files:
     registerPanel({ id, label, side: true, icon, order, key / shortcut, title, show(on), paint? }) — a side panel:
         no switch in the toolbar, an icon in the bar (by `order`); panelEl(id) → its <div> in the column (the panel
         fills it with what the kit makes); one side panel is open at a time; which one, the width and the folded
         sections are kept for the next time (this computer: localStorage).
     MAPVocalUI.side: kit (section / slider / choice / check / text / seg / line / button / title: Studio 2's look —
         sections with small-caps headings and a chevron, thin sliders that show their number on hover and take a typed
         one on a double-click), caps(voiceDefs?) → every capability true / false (P.capsOf: the adapter's format.caps
         where it is there, else today's fields), why(cap) → "VOCALOID has no vocal modes", common() → the format's
         COMMON map, kind, engine, prefs / setPref (the Settings panel's), view / setView, rows / setRows, scale /
         setScale, saveScore / canSave, track, refresh(). */
const SIDE_BAR = 40, SIDE_KEY = 'map-vocal-side';
function sideLoad() {
  try {
    const j = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(SIDE_KEY)) || 'null');
    if (!j || typeof j !== 'object') return;
    if (typeof j.open === 'string' || j.open === null) E.side.open = j.open;
    if (j.w > 0) E.side.w = P.sideWidth(j.w);
    if (j.shut && typeof j.shut === 'object') E.side.shut = j.shut;
    if (j.prefs && typeof j.prefs === 'object') for (const k of Object.keys(E.side.prefs)) if (typeof j.prefs[k] === typeof E.side.prefs[k]) E.side.prefs[k] = j.prefs[k];
    if (j.rows >= 10 && j.rows <= 40) E.rowPx = Math.round(j.rows);
    for (const p of E.panels) if (p.side) p.open = p.def.id === E.side.open;
    rollLoad(j.roll);
  } catch (e) {}
}
function sideSave() { try { if (typeof localStorage !== 'undefined') localStorage.setItem(SIDE_KEY, JSON.stringify({ open: E.side.open, w: E.side.w, shut: E.side.shut, prefs: E.side.prefs, rows: E.rowPx, roll: rollKept() })); } catch (e) {} }
/* ((1.1.1, roll) What the view and Scale Mode keep for next time (with the side panels' own, this computer): the zoom
   (CSS px a quarter note), the scale set last, Scale Mode's switch, each part's own scale (by its place in the strip:
   the last 60). */
function rollKept() {
  const parts = {};
  for (const [k, v] of [...E.scales].slice(-60)) parts[k] = [v.tonic, v.mode];
  return { qpx: E.qpx > 0 ? Math.round(E.qpx * 100) / 100 : 0, scale: P.scaleFix(E.scaleLast), scaleOn: !!E.view.scale, parts, snapOn: !!E.snapOn, pitch: !!E.view.pitch, others: !!E.view.others }; // ((1.1.5, wf-ui) snapOn, pitch, others: the Settings panel says its settings are kept on this computer — these three were not (back on at every start)
}
function rollLoad(o) {
  if (!o || typeof o !== 'object') return;
  if (o.qpx > 0 && o.qpx <= 4000) E.qpx = +o.qpx;
  if (o.scale) { E.scaleLast = P.scaleFix(o.scale); E.scale = { ...E.scaleLast }; }
  if (typeof o.scaleOn === 'boolean') E.view.scale = o.scaleOn;
  if (typeof o.snapOn === 'boolean') E.snapOn = o.snapOn; // ((1.1.5, wf-ui) see rollKept
  if (typeof o.pitch === 'boolean') E.view.pitch = o.pitch;
  if (typeof o.others === 'boolean') E.view.others = o.others;
  if (o.parts && typeof o.parts === 'object') for (const k of Object.keys(o.parts).slice(-60)) { const v = o.parts[k]; if (Array.isArray(v)) E.scales.set(k, P.scaleFix({ tonic: v[0], mode: v[1] })); }
}
/* A part's scale: its own where one was set for it, else the one set last. A part is known by the score's file and
   its place in the strip (a project keeps no scale of ours). */
// ((1.1.15) a score's part by its slot, not its number: the tracks after one that got a voice (or went) took each other's scale)
function scaleKey(v) { let sc = null; try { sc = E.H ? (E.H.base ? E.H.base() : E.H.getScore()) : null; } catch (e) { sc = null; } const m = sc && /^s:(\d+)$/.exec(String(v)); return (sc && sc.fileName ? String(sc.fileName) + '\n' : '') + (m ? 's:' + fvSlot(sc, +m[1]) : String(v)); }
function scaleOf(v) { const s = v != null && E.scales.get(scaleKey(v)); return { ...(s || E.scaleLast) }; }
/* Scale Mode set (the toolbar, the Voice panel's SCALE, the View menu): o = { tonic, mode, on } — any of them. The scale
   is the part's own (Studio 2: each note group's) and the one a part with none takes; both are kept. */
function setScale(o) {
  if (!o) return;
  const s = P.scaleFix({ tonic: o.tonic != null ? o.tonic : E.scale.tonic, mode: o.mode && P.SCALES[o.mode] ? o.mode : E.scale.mode });
  if (o.tonic != null || o.mode) {
    E.scale = s; E.scaleLast = { ...s };
    if (E.choice != null) { const k = scaleKey(E.choice); E.scales.delete(k); E.scales.set(k, { ...s }); } // (the newest last: the oldest go first past 60)
  }
  if (o.on != null) E.view.scale = !!o.on;
  sideSave(); ui();
}
/* frame(): the bar and the open panel's column take the right end of the roll's box (none of either in a roll too narrow).
   ((1.1.1) In a roll too narrow to keep 300 px beside the column, the column lies OVER the roll's right end instead of
   not showing at all: its icon was lit and nothing opened.) */
function sideFrame(G) {
  const r = G.r, W = G.bw / r, studio = typeof window !== 'undefined' && window.MAPStudioEditor;
  const rail = !!studio?.enabled && !!studio.sideWidth;
  const bar = E.panels.some(p => p.side) ? (rail ? studio.sideWidth(W) : W >= 460 ? SIDE_BAR : 0) : 0;
  const open = bar ? E.panels.find(p => p.side && p.open && !leftOf(p)) || null : null; // ((tlq-look) a panel at the left takes none of the roll's right end)
  const over = !!open && W - bar < 500;
  const w = open ? Math.min(P.sideWidth(E.side.w, W - bar), Math.max(0, W - bar - 40)) : 0;
  E.side.geo = { bar, w, over, rail, x: 0, y: 0, h: 0 };
  // The full-height Studio sidebar also sits beside the menus and status bar.
  if (rail) E.full.bw -= bar * r;
  G.bw -= (bar + (over ? 0 : w)) * r;
}
function sideBox(G) { // (the column: under the wide heads ((1.1.1) the menu bar, the transport), down to the status bar; canvas px)
  const g = E.side.geo;
  if (!g) return;
  const r = G.r, y = E.full.y0 + (E.wideNow || 0) * r, h = Math.max(0, E.full.y1 - (E.head ? E.head.status : 0) - y);
  g.x = G.bx + G.bw - (g.over ? g.w * r : 0); g.y = y; g.h = h; // (over the roll: the column ends where the roll does, the bar after it)
  for (const p of E.panels) if (p.side) p.box = p.open && g.w && !leftOf(p) ? { x: g.x, y, w: g.w * r, h } : null;
}
function sidePaint(ctx, G) {
  const g = E.side.geo;
  if (!E.on || !g || !g.bar) return;
  ctx.save();
  ctx.fillStyle = P.SV2.panel; ctx.fillRect(g.x + g.w * G.r, g.y, g.bar * G.r, g.h);
  ctx.restore();
}
const SIDE_CSS = [
  '#veSideBar,#veSide{--vs-bg:var(--bg);--vs-gap:var(--line);--vs-ctl:var(--surface);--vs-ctl2:color-mix(in srgb,var(--fg) 8%,var(--surface));--vs-fg:var(--fg);--vs-lab:color-mix(in srgb,var(--fg) 78%,var(--muted));--vs-mut:var(--muted);--vs-track:color-mix(in srgb,var(--fg) 22%,var(--bg));--vs-acc:var(--accent);position:fixed;left:0;top:0;z-index:3;display:none;box-sizing:border-box;-webkit-user-select:none;user-select:none}',
  '#veSideBar{flex-direction:column;align-items:center;gap:4px;padding:8px 0;background:var(--bg);border-left:1px solid var(--line);overflow:hidden}',
  '#veSideBar button{width:30px;height:30px;padding:0;border:0;border-radius:6px;background:none;color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none;transition:background .12s,color .12s}',
  '#veSideBar button svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}',
  '#veSideBar button:hover{color:var(--fg);background:color-mix(in srgb,var(--fg) 10%,transparent)}',
  '#veSideBar button:focus-visible,#veSide :focus-visible{outline:2px solid var(--vs-acc);outline-offset:1px}',
  '#veSideBar button[aria-pressed="true"]{color:var(--vs-acc);background:color-mix(in srgb,var(--accent) 18%,transparent)}',
  '#veSide{background:var(--vs-bg);border-left:1px solid var(--line);color:var(--vs-fg);font:400 12px/1.3 system-ui,sans-serif;overflow:hidden}',
  '#veSide *{box-sizing:border-box}',
  '.vs-grip{position:absolute;left:0;top:0;bottom:0;width:5px;cursor:col-resize;z-index:1;touch-action:none}',
  '.vs-grip:hover,.vs-grip.on{background:color-mix(in srgb,var(--accent) 45%,transparent)}',
  '.vs-body{position:absolute;left:0;top:0;right:0;bottom:0;overflow-y:auto;overflow-x:hidden}',
  '.vs-panel{min-height:100%;padding-bottom:10px}',
  '.vs-panel[hidden]{display:none}',
  '.vs-title{display:flex;align-items:center;gap:8px;height:32px;padding:0 12px;font-weight:700;font-size:11.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--vs-fg);white-space:nowrap;overflow:hidden}',
  '.vs-title i{display:inline-flex;color:var(--vs-mut)}',
  '.vs-title svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}',
  '.vs-title small{margin-left:auto;font-weight:400;font-size:11px;letter-spacing:0;text-transform:none;color:var(--vs-mut)}',
  '.vs-sec{border-top:1px solid var(--vs-gap);margin-top:5px}',
  '.vs-h{display:flex;align-items:center;gap:9px;width:100%;height:30px;padding:0 12px;border:0;border-radius:0;background:none;color:var(--vs-lab);font:700 11px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;text-align:left}',
  '.vs-h:hover{color:var(--fg)}',
  '.vs-chev{width:6px;height:6px;border:solid var(--vs-mut);border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg);flex:none;transition:transform .12s}',
  '.vs-sec.shut .vs-chev{transform:rotate(-45deg)}',
  '.vs-in{display:flex;flex-direction:column;gap:9px;padding:2px 12px 12px}',
  '.vs-sec.shut .vs-in{display:none}',
  '.vs-why{margin:0;color:var(--vs-mut);font-size:11.5px}',
  '.vs-why[hidden],.vs-line[hidden],.vs-row[hidden],.vs-tilde[hidden],.vs-v[hidden],.vs-btn[hidden],.vs-sec[hidden],.vs-sub[hidden]{display:none}',
  '.vs-off .vs-in>:not(.vs-why){opacity:.42}',
  '.vs-sub{margin:4px 0 -2px;font-weight:600;color:var(--vs-fg)}',
  '.vs-line{margin:0;color:var(--vs-mut);font-size:11.5px;white-space:normal}',
  '.vs-line b{color:var(--vs-fg);font-weight:600}',
  '.vs-warn{margin:0;padding:5px 8px;border-radius:6px;color:var(--fg);background:color-mix(in srgb,#d9a514 22%,var(--surface));border:1px solid color-mix(in srgb,#d9a514 45%,var(--line));font-size:11.5px}',
  '.vs-row{display:flex;flex-direction:column;gap:3px;min-width:0}',
  '.vs-lab{display:flex;align-items:baseline;gap:5px;color:var(--vs-lab);min-height:16px;white-space:nowrap}',
  '.vs-n{overflow:hidden;text-overflow:ellipsis}',
  '.vs-tilde{color:var(--vs-acc);font-weight:700;flex:none}',
  '.vs-v{margin-left:auto;color:var(--vs-mut);font-variant-numeric:tabular-nums;font-size:11px;flex:none;visibility:hidden}',
  '.vs-row:hover .vs-v,.vs-row:focus-within .vs-v,.vs-mixed .vs-v{visibility:visible}',
  '.vs-unset .vs-v{font-style:italic}',
  '.vs-pend .vs-n::after{content:"";display:inline-block;width:6px;height:6px;margin-left:6px;border-radius:50%;background:var(--vs-acc);animation:vs-blink 1s ease-in-out infinite}',
  '.vs-row input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:14px;margin:0;background:none;cursor:pointer}',
  '.vs-row input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:999px;background:var(--vs-track)}',
  '.vs-row input[type=range]::-moz-range-track{height:4px;border-radius:999px;background:var(--vs-track)}',
  '.vs-row input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:12px;height:12px;margin-top:-4px;border-radius:50%;background:var(--accent);border:2px solid var(--bg);box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 60%,transparent)}',
  '.vs-row input[type=range]::-moz-range-thumb{width:8px;height:8px;border-radius:50%;background:var(--accent);border:2px solid var(--bg)}',
  '.vs-row input[type=range]:hover::-webkit-slider-thumb{box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 55%,transparent)}',
  '.vs-row input[type=range]:disabled{cursor:default}',
  '.vs-row input[type=range]:disabled::-webkit-slider-thumb{visibility:hidden}',
  '.vs-mixed input[type=range]::-webkit-slider-thumb{border-style:dashed}',
  '.vs-dis .vs-lab{color:color-mix(in srgb,var(--muted) 70%,transparent)}',
  '.vs-num{width:70px;height:20px;margin-left:auto;padding:0 4px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--vs-fg);font:inherit;-webkit-user-select:text;user-select:text}',
  '.vs-row select,.vs-row input[type=text]{width:100%;height:24px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--vs-ctl);color:var(--vs-fg);font:inherit;min-width:0}',
  '.vs-row input[type=text]{-webkit-user-select:text;user-select:text}',
  '.vs-row select:hover:not(:disabled),.vs-btn:hover:not(:disabled),.vs-row input[type=text]:focus,.vs-num:focus{border-color:var(--accent)}',
  '.vs-row select:disabled,.vs-row input[type=text]:disabled,.vs-btn:disabled,.vs-seg button:disabled{opacity:.5;cursor:default}',
  '.vs-row select option{background:var(--surface);color:var(--fg)}',
  '.vs-check{display:flex;align-items:center;gap:8px;color:var(--vs-lab);min-height:18px;cursor:pointer}',
  // (the page makes every checkbox a wide switch: here a small one, Studio 2's size, in the editor's own colors)
  '#veSide .vs-check input[type=checkbox]{width:26px;height:14px;margin:0;border-radius:7px;background:var(--vs-track);flex:none}',
  '#veSide .vs-check input[type=checkbox]::before{top:2px;left:2px;width:10px;height:10px;box-shadow:none;background:#fff}',
  '#veSide .vs-check input[type=checkbox]:checked{background:var(--vs-acc)}',
  '#veSide .vs-check input[type=checkbox]:checked::before{transform:translateX(12px);background:#fff}',
  '#veSide .vs-check input[type=checkbox]:indeterminate{background:color-mix(in srgb,var(--accent) 55%,var(--vs-track))}',
  '#veSide .vs-check input[type=checkbox]:indeterminate::before{transform:translateX(6px)}',
  '#veSide .vs-check input[type=checkbox]:disabled{opacity:.5;cursor:default}',
  '#veSide .vs-check input[type=checkbox]:focus-visible{outline:2px solid var(--vs-acc);outline-offset:1px}',
  '.vs-dis.vs-check{cursor:default;color:color-mix(in srgb,var(--muted) 70%,transparent)}',
  '.vs-btn{height:24px;padding:0 10px;border:1px solid var(--line);border-radius:6px;background:var(--vs-ctl);color:var(--vs-fg);font:inherit;cursor:pointer;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}',
  '.vs-btns{display:flex;flex-wrap:wrap;gap:6px}',
  '.vs-seg{display:flex;height:24px;border:1px solid var(--line);border-radius:6px;background:var(--vs-ctl);overflow:hidden}',
  '.vs-seg button{flex:1 1 0;min-width:0;border:0;border-radius:0;background:none;color:var(--vs-lab);font:inherit;cursor:pointer;padding:0 6px}',
  '.vs-seg button[aria-pressed="true"]{background:color-mix(in srgb,var(--accent) 22%,transparent);color:var(--accent);font-weight:600}',
  '@keyframes vs-blink{50%{opacity:.25}}',
  '@media (prefers-reduced-motion:reduce){.vs-pend .vs-n::after{animation:none}.vs-chev{transition:none}}',
].join('\n');
function sideBuild(app) {
  sideLoad();
  const st = mk('style'); st.id = 'vs-style'; st.textContent = SIDE_CSS; document.head.appendChild(st);
  const bar = E.el.sideBar = mk('div'); bar.id = 'veSideBar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Side panels'); bar.setAttribute('aria-orientation', 'vertical');
  const col = E.el.side = mk('div'); col.id = 'veSide';
  const body = E.el.sideBody = mk('div', 'vs-body'), grip = mk('div', 'vs-grip');
  grip.title = 'Drag: make the panel wider or narrower';
  col.append(body, grip);
  // ((1.1.5, wf-ui) a slider keeps only its own keys (the page's rule, key()): the column stopped every key of one — a slider
  // reached with Tab took Ctrl+Z, Delete … from the editor, which never heard them
  const typing = (t, k) => { const tag = t && t.tagName; if (tag === 'INPUT' && t.type === 'range') return /^(Arrow|Home$|End$|Page)/.test(String(k || '')); return tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !['checkbox', 'radio', 'button'].includes(t.type)); };
  for (const el of [bar, col]) {
    for (const ev of ['pointerdown', 'dblclick', 'mousedown']) el.addEventListener(ev, e => e.stopPropagation());
    el.addEventListener('wheel', e => { if (!e.ctrlKey) e.stopPropagation(); }, { passive: true });
    // (typing, and a slider's arrows, are the control's — not the editor's or the player's keys; Escape gives the keys back)
    el.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target && e.target.blur) { e.target.blur(); e.stopPropagation(); } else if (typing(e.target, e.key)) e.stopPropagation(); });
  }
  let g = null;
  grip.addEventListener('pointerdown', e => { if (e.button) return; g = { x: e.clientX, w: (E.side.geo && E.side.geo.w) || E.side.w }; grip.classList.add('on'); try { grip.setPointerCapture(e.pointerId); } catch (er) {} e.preventDefault(); });
  grip.addEventListener('pointermove', e => { if (g) E.side.w = P.sideWidth(g.w + (g.x - e.clientX)); });
  const end = () => { if (!g) return; g = null; grip.classList.remove('on'); sideSave(); };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  grip.addEventListener('dblclick', () => { E.side.w = 264; sideSave(); });
  app.append(col, bar);
  sideIcons();
}
function sideIcons() {
  const bar = E.el.sideBar;
  if (!bar) return;
  bar.textContent = '';
  E.el.sideBtns = new Map();
  const all = E.panels.filter(p => p.side).sort((a, b) => (+a.def.order || 0) - (+b.def.order || 0)), L = all.filter(p => !leftOf(p));
  if (TLQ() && TLQ().leftTabs) try { TLQ().leftTabs(all.filter(leftOf)); } catch (e) {} // ((tlq-look) the left side bar's own tabs)
  for (const p of L) {
    const d = p.def, b = mk('button'), t = d.title || (d.label || d.id) + (d.shortcut ? ' (' + P.keyText(d.shortcut, MAC) + ')' : d.key ? ' (' + String(d.key).toUpperCase() + ')' : '');
    b.type = 'button'; b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-pressed', p.open ? 'true' : 'false'); b.dataset.panel = d.id;
    b.innerHTML = d.icon ? (/^\s*<svg/i.test(d.icon) ? d.icon : svg(d.icon)) : '';
    if (!d.icon) b.appendChild(mk('span', '', String(d.label || d.id).slice(0, 2)));
    b.addEventListener('click', e => { e.stopPropagation(); p.api.toggle(); if (b.blur && (e.detail || typeof window === 'undefined' || !window.MAPStudioEditor?.enabled)) b.blur(); });
    E.el.sideBtns.set(d.id, b);
    bar.appendChild(b);
  }
  if (typeof window !== 'undefined') window.MAPStudioEditor?.prepareSidebar?.();
}
function sideEl(p) {
  if (!E.el.sideBody) return null;
  if (leftOf(p)) { const el = TLQ().leftEl(p); if (el) { if (p.el && p.el !== el) { while (p.el.firstChild) el.appendChild(p.el.firstChild); if (!p.atLeft) p.el.remove(); } p.el = el; p.atLeft = true; return el; } } // ((tlq-look) its place in the left side bar)
  if (!p.el || p.atLeft) { const was = p.atLeft ? p.el : null; p.atLeft = false; p.el = mk('div', 'vs-panel'); // ((tlq) its own flag, not parentNode: a panel element is made again only when it comes back from the left side bar
  p.el.dataset.panel = p.def.id; p.el.setAttribute('role', 'group'); p.el.setAttribute('aria-label', p.def.label || p.def.id); p.el.hidden = !p.open || !E.on; E.el.sideBody.appendChild(p.el); if (was) while (was.firstChild) p.el.appendChild(was.firstChild); } // ((tlq-look) was: its place at the left, the look off again)
  return p.el;
}
/* Every frame: the bar and the column over their place (CSS px, #app's). */
function sidePlace(on, G, r) {
  const bar = E.el.sideBar, col = E.el.side, g = E.side.geo;
  if (!bar) return;
  const showB = !!on && !!g && g.bar > 0, showC = showB && g.w > 0;
  const disp = (n, v) => { if (n._d !== v) { n._d = v; n.style.display = v; } };
  const put = (n, x, y, w, h) => { const v = [x, y, w, h].map(Math.round).join('|'); if (n._p === v) return; n._p = v; n.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; n.style.width = Math.round(w) + 'px'; n.style.height = Math.round(h) + 'px'; };
  disp(bar, showB ? 'flex' : 'none'); disp(col, showC ? 'block' : 'none');
  if (!showB) return;
  const x = g.x / r, y = g.y / r, h = g.h / r;
  if (showC) put(col, x, y, g.w, h);
  if (g.rail) put(bar, x + g.w, E.full.y0 / r, g.bar, (E.full.y1 - E.full.y0) / r);
  else put(bar, x + g.w, y, g.bar, h);
}
/* ((1.1.15) A slider's knob sent somewhere by the app itself (a preset, Reset, Undo, a number typed, a double-click): it
   glides there in the Studio's 220 ms with its blue part (index.html paintRange), as everything there does. */
function rangeTo(rng, v) {
  const M = typeof window !== 'undefined' ? window.MAPMotion : null, paint = typeof window !== 'undefined' && typeof window.paintRange === 'function' ? window.paintRange : () => {};
  const from = +rng.value;
  if (rng._go) { rng._go.stop(); rng.value = String(from); } // (sent on from where it is)
  const step = rng.step;
  rng._end = () => { rng._go = null; rng.step = step; rng.value = String(v); paint(rng); };
  if (from === +v || !M || !M.live() || !M.tween || !rng.getClientRects || !rng.getClientRects().length) { rng._end(); return; }
  rng.step = 'any'; // (between two of its steps on the way)
  rng._go = M.tween({ value: from, onChange: x => { rng.value = String(x); paint(rng); }, onEnd: rng._end });
  rng._go.to(+v, 220);
}
/* ((1.1.15) A card folded with the bar scrolled near its end: the page gets shorter than where it is scrolled to, and the
   browser pushed everything down in the first frames. The page keeps its length until the bar has glided to its new end.
   Called just before the card folds; h: how much it will lose. */
function foldEnd(el, h) {
  const M = typeof window !== 'undefined' ? window.MAPMotion : null, box = el.closest && el.closest('.tq-pane') ? el.closest('.se-scroll') : null, page = box && el.closest('.tq-panes');
  if (!page || !h || !M || !M.live() || !M.tween) return;
  const top = box.scrollTop, more = box.scrollHeight - page.offsetHeight, end = Math.max(0, box.scrollHeight - h - box.clientHeight);
  if (top <= end + 0.5) return;
  if (page._go) page._go.stop();
  const at = v => { page.style.minHeight = Math.ceil(v + box.clientHeight - more) + 'px'; box.scrollTop = v; };
  at(top);
  page._go = M.tween({ value: top, onChange: (v, t) => { if (t.active) at(v); }, onEnd: t => { page._go = null; box.scrollTop = t.goal; page.style.minHeight = ''; } });
  page._go.to(end, 220);
}
/* ---- the kit: what the side panels are made of ---- */
const K = {
  title(host, label, icon, note) {
    const el = mk('div', 'vs-title'), i = mk('i'), small = mk('small', '', note || '');
    i.innerHTML = icon ? (/^\s*<svg/i.test(icon) ? icon : svg(icon)) : '';
    el.append(i, mk('span', '', label), small);
    if (host) host.appendChild(el);
    return { el, note: t => { if (small.textContent !== t) small.textContent = t; } };
  },
  /* A section that folds: its heading (small caps, a chevron), then what folds (body): one plain line for what can't be
     done (off(text): the section's controls are grayed — the caller turns them off) and the controls. ((1.1.15) the line
     stood beside the body and went in one frame while the rest glided) */
  section(host, id, title) {
    const el = mk('section', 'vs-sec'), head = mk('button', 'vs-h'), why = mk('p', 'vs-why'), body = mk('div', 'vs-in');
    why.classList.add('st-fold');
    head.type = 'button'; why.hidden = true; el.dataset.sec = id;
    const sync = () => { const shut = !!E.side.shut[id]; el.classList.toggle('shut', shut); head.setAttribute('aria-expanded', shut ? 'false' : 'true'); };
    head.addEventListener('click', e => { if (E.side.shut[id]) delete E.side.shut[id]; else { E.side.shut[id] = 1; foldEnd(el, body.offsetHeight); } sync(); sideSave(); if (e && e.detail && head.blur) head.blur(); });
    head.append(mk('i', 'vs-chev'), mk('span', '', P.heading(title)));
    body.appendChild(why);
    el.append(head, body);
    sync();
    if (host) host.appendChild(el);
    return { el, head, body, why, id, off(text) { text = text ? String(text).replace(/([^.!?…])$/, '$1.') : ''; el.classList.toggle('vs-off', !!text); if (text && why.textContent !== text) why.textContent = text; why.hidden = !text; } }; // (going, it keeps its words until it has folded away
  },
  line(text, host) { const p = mk('p', 'vs-line', text); if (host) host.appendChild(p); return p; },
  sub(text, host) { const p = mk('div', 'vs-sub', text); if (host) host.appendChild(p); return p; },
  button(label, title, fn, host) {
    const b = mk('button', 'vs-btn', label);
    b.type = 'button'; if (title) b.title = title;
    b.addEventListener('click', e => { if (e && e.stopPropagation) e.stopPropagation(); if (e && e.detail && b.blur) b.blur(); fn(e); });
    if (host) host.appendChild(b);
    return b;
  },
  /* A number: its name (a "~" where the Parameter panel has points for it), the number at the right, a thin slider.
     h: { input(v), change(v), scope }. set({ v, unset, mixed, off, pend, curve, title }).
     Classic: the number shows while the mouse is over the row, a double-click types it. ((1.1.15) in the Studio's side bar
     (.tq-pane) it always stands in a small box, as in Properties: a click there types it, a double-click on the slider is
     the default again.) */
  slider(d, h) {
    h = h || {};
    const el = mk('div', 'vs-row'), lab = mk('label', 'vs-lab'), name = mk('span', 'vs-n', d.label || d.id), tilde = mk('span', 'vs-tilde', '~'), val = mk('span', 'vs-v'), rng = mk('input');
    const idn = 'vs-' + (h.scope || 'x') + '-' + String(d.id).replace(/[^\w-]/g, '_');
    rng.type = 'range'; rng.id = idn; lab.htmlFor = idn; rng.autocomplete = 'off';
    if (typeof d.min === 'number') rng.min = d.min;
    if (typeof d.max === 'number') rng.max = d.max;
    rng.step = P.stepOfDef(d);
    rng.setAttribute('aria-label', (d.label || d.id) + (d.unit ? ' (' + d.unit + ')' : ''));
    el.classList.add('vs-sl'); tilde.hidden = true; tilde.title = 'The Parameter panel has points for this'; name.title = d.label || d.id;
    let box = null, drag = false, was = null;
    const studio = () => !!(el.closest && el.closest('.tq-pane'));
    const take = v => { v = P.clampDef(d, v); rangeTo(rng, v); show(v); fresh(); if (h.change) h.change(v); };
    const show = v => { val.textContent = P.numText(d, v); }, fresh = () => { el.classList.remove('vs-unset'); el.classList.remove('vs-mixed'); };
    rng.addEventListener('pointerdown', () => { drag = true; if (rng._go) rng._go.stop(); });
    rng.addEventListener('input', () => { const v = P.clampDef(d, rng.value); show(v); fresh(); if (h.input) h.input(v); });
    rng.addEventListener('change', () => { drag = false; const v = P.clampDef(d, rng.value); rng.value = String(v); show(v); fresh(); if (h.change) h.change(v); });
    rng.addEventListener('pointerup', () => { drag = false; if (rng.blur) rng.blur(); }); // (the keys go back to the editor: Space plays)
    rng.addEventListener('pointercancel', () => { drag = false; });
    const edit = () => {
      if (box || rng.disabled) return;
      const b = box = mk('input', 'vs-num');
      b.type = 'number'; b.step = rng.step; if (typeof d.min === 'number') b.min = d.min; if (typeof d.max === 'number') b.max = d.max;
      const from = b.value = String(P.clampDef(d, rng._go ? was : rng.value)); b.setAttribute('aria-label', (d.label || d.id) + ': type the number');
      if (val.offsetWidth) b.style.width = Math.max(56, val.offsetWidth) + 'px'; // (as wide as the number it stands in for: the name keeps its place)
      val.hidden = true; lab.appendChild(b);
      const done = keep => { if (box !== b) return; box = null; const t = b.value; b.remove(); val.hidden = false; if (keep && t !== '' && isFinite(+t) && (t !== from || keep !== 'left')) take(t); }; // (left as it was: nothing is changed)
      b.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
      b.addEventListener('blur', () => done('left'));
      b.addEventListener('click', e => { if (e && e.preventDefault) e.preventDefault(); }); // (inside the <label>: the click isn't the slider's)
      if (b.focus) b.focus(); if (b.select) b.select();
    };
    el.addEventListener('dblclick', e => {
      if (e && e.preventDefault) e.preventDefault();
      if (!studio()) edit();
      else if (e.target === rng && !rng.disabled) { drag = false; take(typeof d.def === 'number' ? d.def : typeof d.min === 'number' ? d.min : 0); }
    });
    val.addEventListener('click', e => { if (!studio()) return; if (e.preventDefault) e.preventDefault(); edit(); });
    lab.append(name, tilde, val);
    el.append(lab, rng);
    return { el, d, rng, val, name, inputs: [rng], edit, set(st) {
      st = st || {};
      if (st.off || !(box || drag)) { // (the one being typed in or dragged is left alone)
        const v = st.v == null ? (typeof d.def === 'number' ? d.def : typeof d.min === 'number' ? d.min : 0) : st.v, t = st.mixed ? 'Mixed' : P.numText(d, st.v);
        if (was !== null && was !== v) rangeTo(rng, v); else if (!rng._go) rng.value = String(v);
        was = v;
        if (val.textContent !== t) val.textContent = t;
      }
      el.classList.toggle('vs-unset', !!st.unset); el.classList.toggle('vs-mixed', !!st.mixed); el.classList.toggle('vs-pend', !!st.pend); el.classList.toggle('vs-dis', !!st.off);
      rng.disabled = !!st.off; tilde.hidden = !st.curve;
      if (st.title != null && el.title !== st.title) el.title = st.title;
    } };
  },
  choice(d, h) {
    h = h || {};
    const el = mk('div', 'vs-row'), lab = mk('label', 'vs-lab'), sel = mk('select'), idn = 'vs-' + (h.scope || 'x') + '-' + String(d.id).replace(/[^\w-]/g, '_');
    sel.id = idn; lab.htmlFor = idn; sel.autocomplete = 'off';
    if (d.label === '') sel.setAttribute('aria-label', d.title || d.id);
    lab.appendChild(mk('span', 'vs-n', d.label || d.id));
    const cs = Array.isArray(d.choices) ? d.choices : [];
    let mix = null;
    for (const c of cs) { const o = mk('option', '', c.label == null ? String(c.value) : String(c.label)); o.value = String(c.value); sel.appendChild(o); }
    sel.addEventListener('change', () => { const c = cs.find(x => String(x.value) === sel.value); el.classList.remove('vs-unset'); if (h.change) h.change(c ? c.value : sel.value); if (sel.blur) sel.blur(); });
    if (d.label === '') el.append(sel); else el.append(lab, sel);
    return { el, d, sel, inputs: [sel], set(st) {
      st = st || {};
      // ((1.1.15) notes that differ: "Mixed" is what is chosen, so that every choice is a change, the first note's too)
      if (st.mixed && !mix) { mix = mk('option', '', 'Mixed'); mix.value = '~mixed'; mix.hidden = mix.disabled = true; sel.insertBefore(mix, sel.firstChild); }
      else if (!st.mixed && mix) { mix.remove(); mix = null; }
      if (typeof document === 'undefined' || document.activeElement !== sel || st.off) sel.value = st.mixed ? '~mixed' : String(st.v == null ? '' : st.v);
      el.classList.toggle('vs-mixed', !!st.mixed); el.classList.toggle('vs-unset', !!st.unset); el.classList.toggle('vs-pend', !!st.pend); el.classList.toggle('vs-dis', !!st.off);
      sel.disabled = !!st.off;
      if (st.title != null && el.title !== st.title) el.title = st.title;
    } };
  },
  check(d, h) {
    h = h || {};
    const el = mk('label', 'vs-check'), box = mk('input'), name = mk('span', 'vs-n', d.label || d.id);
    box.type = 'checkbox'; box.autocomplete = 'off';
    box.addEventListener('change', () => { if (h.change) h.change(!!box.checked); });
    box.addEventListener('click', e => { if (e && e.detail && box.blur) box.blur(); });
    el.append(box, name);
    return { el, d, box, inputs: [box], set(st) {
      st = st || {};
      box.checked = !!st.v; box.indeterminate = !!st.mixed; box.disabled = !!st.off;
      el.classList.toggle('vs-pend', !!st.pend); el.classList.toggle('vs-dis', !!st.off); el.classList.toggle('vs-unset', !!st.unset);
      if (st.title != null && el.title !== st.title) el.title = st.title;
    } };
  },
  text(d, h) {
    h = h || {};
    const el = mk('div', 'vs-row'), lab = mk('label', 'vs-lab'), tx = mk('input'), idn = 'vs-' + (h.scope || 'x') + '-' + String(d.id).replace(/[^\w-]/g, '_');
    tx.type = 'text'; tx.id = idn; lab.htmlFor = idn; tx.autocomplete = 'off'; tx.spellcheck = false;
    if (d.label === '') tx.setAttribute('aria-label', d.title || d.id);
    lab.appendChild(mk('span', 'vs-n', d.label || d.id));
    tx.addEventListener('change', () => { if (h.change) h.change(tx.value); });
    let shown = ''; // ((1.1.5, wf-ui) Escape: what was typed goes, the box shows what the notes hold again — it stayed, and went in at the next click elsewhere
    tx.addEventListener('keydown', e => { if (imeOn(e)) return; if (e.key === 'Enter' && tx.blur) tx.blur(); else if (e.key === 'Escape') { if (e.preventDefault) e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); tx.value = shown; if (tx.blur) tx.blur(); } }); // ((1.1.5) not an input method's Enter: that one takes the word it made
    if (d.label === '') el.append(tx); else el.append(lab, tx);
    return { el, d, tx, inputs: [tx], set(st) {
      st = st || {};
      if (typeof document === 'undefined' || document.activeElement !== tx || st.off) { tx.value = st.mixed || st.v == null ? '' : String(st.v); tx.placeholder = st.mixed ? 'Mixed' : st.placeholder || ''; shown = tx.value; }
      tx.disabled = !!st.off; el.classList.toggle('vs-pend', !!st.pend); el.classList.toggle('vs-dis', !!st.off); el.classList.toggle('vs-unset', !!st.unset);
      if (st.title != null && el.title !== st.title) el.title = st.title;
    } };
  },
  /* A few choices side by side (Pitch Mode: Singing | Rap). */
  seg(d, h) {
    h = h || {};
    const el = mk('div', 'vs-row'), seg = mk('div', 'vs-seg'), bs = [];
    seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', d.label || d.id);
    for (const c of Array.isArray(d.choices) ? d.choices : []) {
      const b = mk('button', '', c.label == null ? String(c.value) : String(c.label));
      b.type = 'button'; b._v = c.value;
      b.addEventListener('click', e => { if (e && e.stopPropagation) e.stopPropagation(); if (e && e.detail && b.blur) b.blur(); if (h.change) h.change(c.value); });
      bs.push(b); seg.appendChild(b);
    }
    el.appendChild(seg);
    return { el, d, inputs: bs, set(st) {
      st = st || {};
      for (const b of bs) { b.setAttribute('aria-pressed', !st.mixed && String(b._v) === String(st.v) ? 'true' : 'false'); b.disabled = !!st.off; }
      el.classList.toggle('vs-dis', !!st.off);
      if (st.title != null && el.title !== st.title) el.title = st.title;
    } };
  },
  /* The control a def asks for: a number → a slider, a choice → a list, a yes / no → a box to tick, a text → a box. */
  control(d, h) { const k = d && (d.kind === 'choice' || d.kind === 'bool' || d.kind === 'text') ? d.kind : 'number'; return k === 'choice' ? K.choice(d, h) : k === 'bool' ? K.check(d, h) : k === 'text' ? K.text(d, h) : K.slider(d, h); },
};
/* What the singer of the part being edited can do (see P.capsOf), and the words for what it can't. */
function sideFacts(voiceDefs) {
  const part = E.part, kind = E.kind || (part && part.kind) || '', v = VE();
  // the core's word (helper svall's "one editor for every singer": MAPVocalEdit.caps / capsWhy / common — always asked
  // with the PART: Synthesizer V's answer depends on the project's version and the voice's engine)
  try {
    if (v && typeof v.caps === 'function' && typeof v.capsWhy === 'function' && part) {
      const caps = v.caps(part), cm = typeof v.common === 'function' ? v.common(part) : null, common = {};
      if (cm && cm.params) for (const c of Object.keys(cm.params)) if (cm.params[c] && cm.params[c].id != null) common[c] = cm.params[c].id;
      return { kind, caps, common, core: true, why: key => { try { return v.capsWhy(part, key) || ''; } catch (e) { return ''; } } };
    }
  } catch (e) {}
  // no core (the editor's stand-in on a score in a plain page; the tests): by what the adapters had before
  let given = null, why = null, common = null;
  try { const f = FM()[kind]; if (f) { if (f.caps && typeof f.caps === 'object') given = f.caps; if (f.capsWhy && typeof f.capsWhy === 'object') why = f.capsWhy; if (f.COMMON && typeof f.COMMON === 'object') common = f.COMMON; } } catch (e) {}
  const caps = P.capsOf(kind, part, given, voiceDefs);
  return { kind, caps, common: common || {}, core: false, why: key => (caps[key] ? '' : P.capWhy(kind, key, why, engineName(kind))) };
}
const SIDE = {
  kit: K,
  facts: vd => sideFacts(vd),
  caps: vd => sideFacts(vd).caps,
  why: cap => sideFacts().why(cap),
  common: () => sideFacts().common,
  get kind() { return E.kind || (E.part && E.part.kind) || ''; }, get engine() { return engineName(E.kind || (E.part && E.part.kind) || ''); },
  get openId() { const p = E.panels.find(x => x.side && x.open && !leftOf(x)); return p ? p.def.id : null; }, get width() { return E.side.w; },
  get prefs() { return Object.assign({}, E.side.prefs); },
  pref: k => E.side.prefs[k], // ((1.1.1, round 2) one preference, without a copy of them all (vocalportrait.js asks every frame)
  setPref(k, v) { if (!(k in E.side.prefs) || typeof v !== typeof E.side.prefs[k]) return false; E.side.prefs[k] = v; sideSave(); return true; },
  get view() { return Object.assign({ snap: E.snapOn, rendered: E.side.prefs.rendPitch !== false }, E.view); }, // ((1.1.5, pitch) rendered: Show Rendered Pitch (a pref: kept)
  setView(k, v) { if (k === 'snap') E.snapOn = !!v; else if (k === 'rendered') { rpShow(!!v); return true; } else if (k in E.view) E.view[k] = !!v; else return false; sideSave(); ui(); return true; }, // ((1.1.1, roll) Scale Mode's switch is kept; ((1.1.5, wf-ui) the magnet and the other view switches too (rollKept)
  get rows() { return E.rowPx; }, setRows(px) { E.rowPx = Math.max(10, Math.min(40, Math.round(+px) || 18)); sideSave(); },
  get scale() { return { tonic: E.scale.tonic, mode: E.scale.mode, on: !!E.view.scale }; },
  setScale: o => setScale(o), // ((1.1.1, roll) the part's own, kept
  get scales() { return Object.keys(P.SCALES); }, tonics: P.TONICS,
  get canSave() { return !!(E.on && !E.pipe && E.session); }, saveScore: () => { if (E.on && !E.pipe) saveScore(); },
  get track() { return E.on ? E.track || null : null; },
  refresh: () => ui(),
};

/* ---- the pointer layer ----
   (1.0.29, sv2 input) the right button on the roll opens a menu in the two modes for notes (other files' modes keep
   it: the pitch pen erases with it); the middle button drags the view both ways; a click on a key of the keyboard
   lights it (a drag there still scrolls the rows); the status bar says what the mouse does where it is. */
/* ((1.1.5, wf-ui) A press on the roll takes the focus from the control that still has it — a side panel's box or list
   (Phonemes, Language…), the toolbar's Grid / Scale lists, the Parameter panel's lists, a head's box —, as a press
   anywhere else does. The roll's press keeps the browser from moving the focus (preventDefault: no text selection), so
   the control kept it: phonemes typed went in only at some later click, onto the notes chosen by then, and Delete,
   Ctrl+Z, the arrows went on into the control (an arrow changed the Grid, a singer's language) instead of to the notes.
   The Insert Lyrics and Transpose boxes have their own OK and keep it. */
function focusOff() {
  if (typeof document === 'undefined') return;
  const a = document.activeElement;
  if (!a || a === document.body || typeof a.blur !== 'function') return;
  if ([E.el.pop, E.el.ask].some(el => el && typeof el.contains === 'function' && el.contains(a))) return;
  try { a.blur(); } catch (e) {}
}
function down(e) {
  if (!E.on || !E.G || !E.part || e.target !== E.el.layer || E.hold || E.wait) return; // ((1.1.1) E.hold: the voice is being changed — nothing is edited meanwhile; (1.1.5, solid) E.wait: another part is on its way in)
  if (E.menu) menuClose();
  if (E.lyric) lyricClose(true);
  focusOff(); // ((1.1.5, wf-ui) before the press chooses notes: what a box of a panel was typed for goes in first, onto the notes it was typed for
  const at = atOf(e);
  if (at.zone === 'side') return; // ((1.0.29, side panels) the column and the icon bar are their own elements: nothing of the roll's there)
  let d = null;
  if (e.button === 1) d = { k: 'pan', x: at.x, y: at.y, top: E.top, vs: E.vs }; // (Drag (middle button): 2D Scroll — (1.1.1, roll) the view, not the song)
  else if (at.zone === 'hbar' && e.button === 0) { const b = hbarGeo(E.G); if (!b) return; d = { k: 'hbar', x: at.x, tx: b.t.x, tw: b.t.w, w: b.w, total: b.total };
    if (!at.thumb && b.t.w < b.w - 1) { d.tx = Math.max(0, Math.min(b.w - b.t.w, at.x - b.x - b.t.w / 2)); scrollTo(P.thumbStart(d.tx, E.secs, b.total, b.w, b.t.w), { smooth: true }); scrolled(); } } // ((1.1.15) beside the thumb: its middle glides under the pointer, and it is held from there // ((1.1.1, roll) the scrollbar's thumb
  else if (e.button === 2 && at.zone !== 'panel' && (E.tool === 'select' || E.tool === 'draw' || at.zone === 'keys' || at.zone === 'ruler')) return; // (the menu: on the contextmenu event — ctxMenu)
  // ((studio) a faint note: its part is the one edited now — ((1.1.15) at the release, where the pointer stayed: a drag from there
  // is a selection frame as anywhere else (among many parts one could hardly be begun)
  const ghost = !d && at.zone === 'roll' && !at.note && e.button === 0 && E.tool === 'select' && !(e.shiftKey || e.ctrlKey || e.metaKey) && !gapHit(at) ? ghostAt(at) : null;
  if (d) {}
  else if (at.zone === 'ruler') { if (e.button === 0 && at.x >= E.G.x0) { d = { k: 'seek', x: at.x, e: mods(e), auto: 0 }; seekX(at.x, e); } else return; } // (a click or a drag along the ruler: the playhead goes there at once, on the grid — (1.1.1, roll) the view stays put under the mouse)
  else if (at.zone === 'keys') d = { k: 'rows', y: at.y, top: E.top, key: E.G.hotKey && E.G.hotKey.over ? E.G.hotKey.key : at.key, moved: false };
  else if (at.zone === 'panel') { const p = panelAt(at.y); if (p) { d = { k: 'panel', p }; try { if (p.def.down) p.def.down(e, at, p.box); } catch (er) {} } }
  else { const T = E.tools.get(E.tool); if (T) { d = { k: 'tool', T }; if (ghost) { d.ghost = ghost; d.gx = at.x; d.gy = at.y; } try { if (T.down) T.down(e, at); } catch (er) {} Object.defineProperty(d, 'd', { get: () => T.d || null }); } }
  if (!d) return;
  E.drag = d;
  try { E.el.layer.setPointerCapture(e.pointerId); } catch (er) {}
  e.preventDefault();
}
function move(e) {
  if (!E.on || !E.G || !E.part) return;
  const d = E.drag;
  if (!d) {
    if (e.target !== E.el.layer) { E.ptr = null; hoverPanel(null, e); return; }
    E.ptr = { clientX: e.clientX, clientY: e.clientY };
    const at0 = atOf(e);
    E.peek = at0.zone === 'ruler' && at0.x >= E.G.x0 && at0.x <= E.G.x0 + E.G.aw ? { x: at0.x, e: mods(e) } : null; // ((1.1.1, roll) where a click on the ruler would put the playhead: drawn dimly (paintView)
    E.hbarHover = at0.zone === 'hbar';
    hoverAt(e, at0);
    return;
  }
  const at = atOf(e);
  if (d.ghost && Math.max(Math.abs(at.x - d.gx), Math.abs(at.y - d.gy)) >= 3 * E.G.r) d.ghost = null; // (a frame, no click)
  try {
    if (d.k === 'rows') { if (Math.abs(at.y - d.y) > 3 * E.G.r) d.moved = true; if (d.moved) E.top = d.top + (at.y - d.y) / E.G.rowH; }
    else if (d.k === 'seek') { d.x = at.x; d.e = mods(e); d.auto = edgeSpeed(at.x); seekX(at.x, e); } // ((1.1.1, roll) held against an edge (or past it): the view scrolls on that way — viewStep)
    else if (d.k === 'pan') { E.top = d.top + (at.y - d.y) / E.G.rowH; if (d.vs != null) { E.vs = E.vsGoal = P.clampStart(d.vs + (d.x - at.x) / E.G.pps, E.secs, viewEnd(E.G)); scrolled(); } } // (the notes follow the hand: both ways — (1.1.1, roll) the view moves, the playhead stays)
    else if (d.k === 'hbar') { if (!d.moved && Math.abs(at.x - d.x) < 2 * E.G.r) return; d.moved = true; E.vs = E.vsGoal = P.thumbStart(d.tx + (at.x - d.x), E.secs, d.total, d.w, d.tw); scrolled(); } // ((1.1.1, roll) the scrollbar's thumb dragged
    else if (d.k === 'panel') { if (d.p.def.move) d.p.def.move(e, at, d.p.box); }
    else if (d.T.move) d.T.move(e, at);
  } catch (er) {}
}
/* ((1.1.1, roll) A ruler drag near an edge (within 24 px of it, or past it): how fast the view scrolls that way —
   seconds a second, faster the further in; 0: not at an edge. */
function edgeSpeed(x) {
  const G = E.G;
  if (!G || !E.secs) return 0;
  const z = 24 * (G.r || 1), a = G.x0 + z - x, b = x - (G.x0 + G.aw - z), depth = a > 0 ? -a / z : b > 0 ? b / z : 0;
  return depth ? Math.sign(depth) * Math.min(2.5, 0.35 + 1.1 * Math.abs(depth)) * E.secs : 0;
}
const mods = e => ({ ctrlKey: !!(e && e.ctrlKey), metaKey: !!(e && e.metaKey), altKey: !!(e && e.altKey), shiftKey: !!(e && e.shiftKey) });
/* The mouse is over the layer, nothing pressed: the status bar, the panel or tool under it, the cursor. ((1.1.15) also as a
   button is let go: a lane's words were gone after every click or stroke in it until the mouse moved) */
function hoverAt(e, at) {
  const p = at.zone === 'panel' ? panelAt(at.y) : null, T = E.tools.get(E.tool);
  hoverPanel(p, e); // (first: the one that is left puts the tool's words in the bar)
  hintAt(at, p); // (a panel's own move may say more: setHint)
  if (p) try { if (p.def.move) p.def.move(e, at, p.box); } catch (er) {}
  if (T && T.hover) try { T.hover(e, at); } catch (er) {} // ((tlq-tools) a tool's own hover (nothing pressed)
  cursor(at);
}
function hoverPanel(p, e) { const was = E.hoverP || null; if (was === p) return; E.hoverP = p; if (was) try { if (was.def.leave) was.def.leave(e); } catch (er) {} }
function up(e) {
  const d = E.drag;
  if (!d) return;
  E.drag = null;
  GL.hand = e.type !== 'pointercancel'; // (glide: what the hand let go lies where it let it go)
  try { E.el.layer.releasePointerCapture(e.pointerId); } catch (er) {}
  if (!E.on || !E.G || !E.part) return;
  const at = atOf(e);
  if (d.ghost && e.type !== 'pointercancel') { const g = d.ghost; E.ptr = { clientX: e.clientX, clientY: e.clientY }; dropDrag(d); E.lastEmpty = null; switchTo(g); return; }
  try {
    if (d.k === 'panel') { if (e.type === 'pointercancel' && d.p.def.cancel) dropDrag(d); else if (d.p.def.up) d.p.def.up(e, at, d.p.box); }
    else if (d.k === 'rows') { if (!d.moved && e.type !== 'pointercancel') { E.flash = { key: d.key, at: performance.now() }; emit('key', d.key); } } // (a click on a key: it lights for a moment — no sound)
    else if (d.k === 'tool') { if (e.type === 'pointercancel') dropDrag(d); else if (d.T.up) d.T.up(e, at); }
  } catch (er) {}
  if (e.type === 'pointercancel') { hoverPanel(null, e); hintAt(null); } else hoverAt(e, at);
}
function dbl(e) {
  if (!E.on || !E.G || !E.part || e.target !== E.el.layer || stillNow()) return; // ((1.1.5, wf-ui) also while another part is on its way in (E.wait): a lyric box on the part being let go
  const at = atOf(e);
  emit('dblclick', { e, at, id: at.note ? at.note.id : null });
  const ph = phonAt(at);
  if (ph && (E.tool === 'select' || E.tool === 'draw')) { lyricOpen(ph.id, 'phon'); return; } // ((1.0.29, sv2 input) the phonemes above a note: typed there)
  if (!at.note && at.zone === 'roll') { const g = ghostAt(at); if (g) { switchTo(g); return; } } // ((studio) a faint note, with any tool)
  // (lead) with the Draw tool the first click of the double-click has just drawn a note over the faint one: that note goes again
  if (at.note && at.zone === 'roll' && E.tool === 'draw' && E.drew && Date.now() - E.drew.at < 800 && E.drew.ids.includes(at.note.id)) { const g = ghostAt(at); if (g) { E.drew = null; doUndo(); switchTo(g); return; } }
  if (at.note && E.tool === 'select' && E.drew && Date.now() - E.drew.at < 800 && E.drew.ids.includes(at.note.id)) return; // ((1.0.29, sv2 input) this double-click made the note (Note Editing mode): no lyric box on it)
  if (at.note && !e.altKey && (E.tool === 'select' || E.tool === 'draw')) lyricOpen(at.note.id); // (Alt+double-click is the note's properties: vocalcurves.js)
}
/* ((1.1.1, round 2) Note Creation mode's pencil, for the screen's scale now (made again when the window goes to a
   screen of another scale); the sharp form only where the browser takes it (CSS.supports), else the plain one) */
let PEN = null;
function pencil() {
  const dpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  if (PEN && PEN.dpr === dpr) return PEN.c;
  const p = P.pencilCursor(dpr);
  let c = p.css;
  try { if (typeof CSS !== 'undefined' && CSS.supports && !CSS.supports('cursor', c)) c = CSS.supports('cursor', p.plain) ? p.plain : 'crosshair'; } catch (e) { c = p.plain; }
  PEN = { dpr, c };
  return c;
}
function cursor(at) {
  const L = E.el.layer;
  if (!L) return;
  const T = E.tools.get(E.tool);
  let c = (T && (typeof T.cursor === 'function' ? T.cursor(at) : T.cursor)) || 'default'; // ((1.1.1, round 2) a tool's cursor may be made when asked: the pencil, for the screen's scale)
  if (at && (at.zone === 'keys' || at.zone === 'ruler' || at.zone === 'hbar')) c = at.zone === 'keys' ? 'pointer' : 'default'; // ((1.1.1, roll) the scrollbar's thumb too
  else if (at && at.zone === 'panel') c = 'crosshair';
  else if (at && at.note && (E.tool === 'select' || E.tool === 'draw')) c = at.edge ? 'ew-resize' : 'move';
  else if (at && at.zone === 'roll' && E.tool === 'select' && (gapHit(at) || ghostAt(at))) c = 'pointer';
  if (L.style.cursor !== c) L.style.cursor = c;
}
/* ---- (1.0.29, sv2 input) the status bar: the place under the mouse (bold) and what the mouse does there ---- */
function setHint(place, hints) {
  const h = { place: place == null ? '' : String(place), hints: Array.isArray(hints) ? hints.filter(x => x != null && x !== '').map(String) : [] };
  E.hint = h;
  const el = E.el.hintBar;
  if (!el) return;
  const sig = h.place + '\n' + h.hints.join('\n');
  if (el._sig === sig) return;
  el._sig = sig;
  el.textContent = '';
  if (h.place) el.appendChild(mk('b', '', h.place));
  for (const t of h.hints) el.appendChild(mk('span', '', P.keyText(t, MAC)));
  if (el._rend) hintRoom(true);
}
/* ((1.1.15) … and beside the roll: the bar went on saying what the mouse does in the piano roll over the Arrangement, the
   cards, the toolbar and the side bar, where none of it is true. [the place, its name, what the mouse does there; what it
   does there in the Studio layout only; in Classic only: its names for the wheel] */
const PLACES = [
  ['#vaRoot', 'Arrangement', ['Click: Edit the track', 'Double Click: Rename it', 'Right Click: Its menu'], ['Wheel: Rows', 'Shift + Wheel: Time', 'Ctrl + Wheel: Zoom'],
    ['Mouse Wheel: Scroll the tracks', 'Shift + Mouse Wheel: Horizontal Scroll', 'Ctrl + Mouse Wheel: Horizontal Zoom']],
  ['#vtTr', 'Playback', ['Drag the tempo: Change it', 'Click the time: Time or bars'], ['Drag an empty place: Over or under the notes']],
  ['#veBar', 'Toolbar', [], ['Drag an empty place: Height of the Arrangement']],
  ['#tqDock', 'Tool Cards', [], ['Drag the dots: Move a card', 'Wheel: Scroll the cards', 'Drag the top edge: Move the strip']],
  ['#stInspector', 'Sidebar', [], ['Click the open tab: Fold the panel', 'Drag the heading: Left or right side']],
  ['#veStrip', 'Tracks', ['Click: Edit the track', 'Right Click: Its menu']],
];
/* ((1.1.15) MAPVocalUI.view.fitRows(), for Fit: the rows glide until the part's highest and lowest note stand around the middle.
   More of them than there is room for: as near to that as leaves the first note in sight. */
VIEW.fitRows = () => {
  const ns = notes(), G = E.G;
  if (!ns.length || !G || E.top == null) return;
  let lo = Infinity, hi = -Infinity;
  for (const n of ns) { if (n.key < lo) lo = n.key; if (n.key > hi) hi = n.key; }
  const rows = (G.y1 - G.y0) / G.rowH, off = Math.max(0, rows / 2 - 1.5), mid = Math.max(ns[0].key - off, Math.min(ns[0].key + off, (lo + hi) / 2)), top = mid + rows / 2 - 0.5, m = MO();
  if (!(m && m.rowsTo(VM, top))) E.top = top;
};
function hintOver(t) { // (t: what the pointer is on, null: nothing of the editor's → true: a place beside the roll)
  if (!t || !t.closest || t === E.el.layer) { E.over = null; return false; }
  const p = E.panels.find(x => x.el && !x.side && x.el.contains && x.el.contains(t));
  E.over = p ? { p } : PLACES.find(x => t.closest(x[0])) || ['', '', []];
  return true;
}
function hintAt(at, panel) { // (what the editor's own places say; a panel: its label and its own hints, until its move says more)
  if (E.lyric) { lyricHint(); return; } // ((1.1.5) a note's words are being typed: the box's own words stay)
  if (!at && E.over && E.over.p) { at = { zone: 'panel' }; panel = E.over.p; }
  else if (!at && E.over) { const [, name, own, studio, classic] = E.over; setHint(name, own.concat((E.ext ? studio : classic) || [])); return; }
  if (at && at.zone === 'panel' && panel) { const hs = panel.def.hints; setHint(panel.def.place || panel.def.label || panel.def.id, typeof hs === 'function' ? hs(at) : hs || []); return; }
  if (!at || at.zone === 'side' || at.zone === 'panel') { const T = E.tools.get(E.tool), h = P.hintsOf(E.tool, 'roll', T && toolHints(T, null), { tlq: !!(E.ext && E.ext.dragMode) }); setHint(h.place, h.hints); return; } // ((1.1.15) nothing under the mouse has words of its own: the tool's (the bar was left empty)
  const notesMode = E.tool === 'select' || E.tool === 'draw', T = E.tools.get(E.tool);
  if (at.zone === 'ruler') { setHint('Ruler', ['Click: Move the playhead here', 'Drag: Move it along (at an edge the view scrolls on)'].concat(E.ext && E.ext.dragMode ? P.WHEEL_SHORT : P.WHEEL_HINTS)); return; } // ((1.1.1, roll) the dim line shows where it goes
  if (at.zone === 'hbar') { setHint('Scrollbar', ['Drag: Scroll through the song', 'Click beside it: Go there', E.ext && E.ext.dragMode ? 'Shift + Wheel: Time' : 'Shift + Mouse Wheel: Horizontal Scroll']); return; } // (1.1.1, roll)
  const where = at.zone === 'keys' ? 'keys' : notesMode && at.note ? (at.edge ? 'edge' : 'note') : E.tool !== 'select' ? 'roll' : gapHit(at) ? 'gap' : ghostAt(at) ? 'ghost' : 'roll';
  const h = P.hintsOf(E.tool, where, T && toolHints(T, at), { chosen: !at.note || E.sel.has(at.note.id), tlq: !!(E.ext && E.ext.dragMode) });
  setHint(where === 'roll' && T && T.hint && T.hint.place ? T.hint.place : h.place, h.hints);
}
function hintHere() { // (the words for where the pointer is, without its moving)
  if (!E.on || !E.G || !E.part || E.drag || E.lyric || !E.ptr) return;
  const at = atOf(E.ptr);
  if (at.zone === 'panel') return; // (its own move says more)
  hintAt(at); cursor(at);
}
const toolHints = (T, at) => { try { const h = T.hint && typeof T.hint === 'object' ? T.hint.hints : T.hints; return typeof h === 'function' ? h(at) : h; } catch (e) { return null; } };
/* ---- (1.0.29, sv2 input) the right-click menus: a note's and the empty roll's, with Studio 2's items; the keys at
   the right, gray; what can't be done now grayed ---- */
function ctxMenu(e) { // (the right button's menu, in the two modes for notes; another file's capture listener may have stopped the event: the right button is its own there)
  e.preventDefault();
  // ((1.1.16) a Mac says it at the press, Windows at the release: a tool that began nothing with that press doesn't keep its menu shut)
  const idle = E.drag && E.drag.k === 'tool' && e.button === 2 && !E.drag.T.g && !E.drag.d;
  if (!E.on || !E.G || !E.part || e.target !== E.el.layer || (E.drag && !idle) || stillNow()) return; // ((1.1.5, wf-ui) also E.wait: stillNow
  if (E.lyric) lyricClose(true);
  const at = atOf(e);
  if (E.ext && E.ext.ctx) { let r = false; try { r = E.ext.ctx(e, at); } catch (er) {} if (r) return; } // ((tlq-tools) the Studio editor's own right-click menus (the ruler, its tools)
  if (at.zone === 'roll' && (E.tool === 'select' || E.tool === 'draw')) menuAt(e, at);
}
function menuAt(e, at) {
  if (at.note && !E.sel.has(at.note.id)) { E.anchor = at.note.id; select([at.note.id]); }
  const key = c => P.keyText(P.SHORTCUTS[c] || '', MAC).replace(/\+/g, ' + ').replace('Right', '→').replace('Left', '←');
  // ((1.1.5, wf-ui) what is grayed says why, as the menu bar's items do (MENU_WHY): Merge Notes, Shift Lyrics, Paste had none
  const it = (label, cmd, o) => { const x = Object.assign({ label, cmd, key: key(cmd), on: can(cmd) }, o); if (!x.on && !x.why && MENU_WHY[cmd]) x.why = MENU_WHY[cmd]; return x; };
  let items;
  if (at.note) items = [
    it('Split Note', 'split'), it('Merge Notes', 'merge'), it('Mute Note', 'mute', { label: chosen().length && chosen().every(n => n.attrs && n.attrs.muted) ? 'Unmute Note' : 'Mute Note', why: capOf('mute', 'muted') ? '' : whyNot('mute', '') }), // ((1.0.29, all singers) grayed with its reason)
    it('Insert Lyrics…', 'insertLyrics'), it('Shift Lyrics to the Right', 'lyricsRight'), it('Shift Lyrics to the Left', 'lyricsLeft'), it('Edit Phonemes', 'editPhonemes'),
    { label: 'Reset', on: E.sel.size > 0, sub: [it('Pitch Curve', 'resetPitch'), it('Phonemes', 'resetPhon'), it('Vibrato', 'resetVib', { why: capNow('vibrato') ? '' : whyNot('vibrato', '') }), it('Note Properties', 'resetAttrs')] },
    null,
    it('Copy', 'copy'), it('Cut', 'cut'), it('Delete Selection', 'delete'), it('Select Parameters for Notes', 'selectParamsForNotes'),
  ];
  else {
    const L = choices().filter(c => c.v !== E.choice);
    items = [it('Paste', 'paste'), { label: 'Go to Part', on: L.length > 0, sub: L.map(c => ({ label: c.label, on: true, fn: () => switchTo(c) })) }];
  }
  if (E.ext && E.ext.menu) { try { const r = E.ext.menu(at, items, it); if (Array.isArray(r)) items = r; } catch (er) {} } // ((tlq-tools) the Studio editor's own items
  menuOpen(items, e, at);
}
const MENU_WHY = { merge: 'Select two notes or more', lyricsRight: 'No note after the selected one to shift the lyrics onto', lyricsLeft: 'No note after the selected one to shift the lyrics onto', paste: 'Copy some notes first' }; // ((1.1.5, wf-ui) menuAt
function menuOpen(items, e, at, from) { // ((1.1.15) from: the button it belongs to, lit while it is open; x.check: a row that is on or off, with its tick
  if (from && E.pressShut === from) { E.pressShut = null; return; } // (pressed again: it just closed)
  if (from && E.menu && E.menu.from === from) { menuClose(); return; } // (with a key)
  menuClose();
  const m = E.el.menu, R = E.rect;
  if (!m || !R) return;
  const fill = (box, list) => {
    box.classList.toggle('ve-ticks', list.some(x => x && 'check' in x));
    for (const x of list) {
      if (!x) { box.appendChild(mk('div', 've-msep')); continue; }
      const row = mk('div', 've-mi' + (x.on ? '' : ' off'));
      row.setAttribute('role', 'menuitem'); if (!x.on) row.setAttribute('aria-disabled', 'true');
      if (!x.on && x.why) row.title = x.why; // ((1.0.29, all singers) why a singer can't: one plain line)
      if ('check' in x) { row.setAttribute('role', 'menuitemcheckbox'); row.setAttribute('aria-checked', String(!!x.check)); if (x.check) row.innerHTML = '<svg class="ve-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>'; }
      row.appendChild(mk('span', '', x.label));
      row._x = x;
      if (x.sub) {
        row.setAttribute('aria-haspopup', 'true');
        row.appendChild(mk('i', '', '›'));
        const sub = mk('div', 've-menu ve-sub'); sub.setAttribute('role', 'menu');
        fill(sub, x.sub);
        row.appendChild(sub);
        row.addEventListener('pointerenter', () => subOpen(row));
        row.addEventListener('pointerleave', () => row.classList.remove('open'));
        row.addEventListener('click', ev => { ev.stopPropagation(); subOpen(row); });
      } else {
        if (x.key) row.appendChild(mk('kbd', '', x.key));
        row.addEventListener('click', ev => { ev.stopPropagation(); menuPick(row, ev); });
      }
      box.appendChild(row);
    }
  };
  m.textContent = '';
  m.classList.remove('ve-keys');
  fill(m, items);
  m.hidden = false;
  const p = E.H.lpoint(e), W = m.offsetWidth || 290, Hh = m.offsetHeight || items.length * 26 + 16; // ((1.1.15) its own size: placed by a guess it stood away from the pointer, and was lifted where it had room
  // ((1.1.1) the room is #app's — the place counts from it (lpoint): the window less the app's top bar (TB.h) and the
  // dev ring's band; with the window's size a menu near the bottom went under the window's edge by the bar's height)
  const { w: vw, h: vh } = menuRoom();
  const x = from ? p.x - W : p.x + W <= vw - 4 ? p.x : m.offsetWidth ? p.x - W : vw - W - 4, X = Math.round(Math.max(4, Math.min(x, vw - W - 4))); // (a button's: its right edge under the button's; at the window's right edge: to the left of the pointer)
  const up = from && p.y + Hh > vh - 4 ? p.y - from.offsetHeight - 10 - Hh : 0, Y = Math.round(up > 4 ? up : Math.max(4, Math.min(p.y, vh - Hh - 4))); // (a button's: over it, never on it, where there is no room under it)
  m.style.transform = 'translate(' + X + 'px,' + Y + 'px)';
  E.menu = { at, from, x: X, y: Y, hi: null };
  if (from) from.setAttribute('aria-expanded', 'true');
}
const menuRoom = () => { const A = E.H.app; return { w: A && A.clientWidth > 0 ? A.clientWidth : typeof innerWidth === 'number' ? innerWidth : 1e5, h: A && A.clientHeight > 0 ? A.clientHeight : typeof innerHeight === 'number' ? innerHeight : 1e5 }; };
function menuPick(row, ev) {
  const x = row._x, at = E.menu && E.menu.at;
  if (!x || !x.on) return;
  menuClose();
  if (x.fn) x.fn(); else run(x.cmd, { e: ev, at });
}
/* A row's submenu, beside it: at its right, or where there is no room (or its own menu went that way) at its left. */
function subOpen(row) {
  if (!row._x || !row._x.on) return;
  const sub = [...row.children].find(c => /ve-sub/.test(c.className));
  row.classList.add('open');
  if (sub) subFit(sub, row);
}
/* ((1.1.5, wf-ui) a submenu inside the window: Go to Part with many parts, opened near the window's bottom, ran off its
   edge — the parts there could not be reached. Lifted as far as needed (never over the top), and as tall as the window
   at most (it scrolls), as the menu bar's submenus are. ((1.1.15) It scrolls only when it is taller than that: a list that
   scrolls cuts off what stands beside it — the submenu of Reset, inside the one of More, was never seen.) */
function subFit(sub, row) {
  try {
    const M = E.menu, m = E.el.menu, room = menuRoom(), own = M && row && sub.offsetWidth > 0; // (own: by the layout, as the menu may still be growing in)
    const vh = own ? room.h : typeof innerHeight === 'number' ? innerHeight : 0;
    if (!sub || !(vh > 0)) return;
    sub.style.top = ''; sub.style.maxHeight = Math.max(120, vh - 8) + 'px'; sub.style.overflowY = '';
    if (own) {
      let x = M.x, y = M.y;
      for (let n = row; n && n !== m; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      const w = sub.offsetWidth, from = row.closest('.ve-sub'), right = x + row.offsetWidth + w <= room.w - 4, left = x - w >= 4;
      sub.classList.toggle('left', from && from.classList.contains('left') ? left || !right : !right && left);
      const top = y - 6, over = top + sub.offsetHeight - (vh - 4);
      if (over > 0) sub.style.top = Math.round(-6 - Math.max(0, Math.min(over, top - 4))) + 'px';
      if (sub.scrollHeight > vh - 6) sub.style.overflowY = 'auto';
      return;
    }
    const r = sub.getBoundingClientRect();
    if (r && r.bottom > vh - 4) sub.style.top = Math.round(-6 - Math.max(0, Math.min(r.bottom - (vh - 4), r.top - 4))) + 'px';
  } catch (e) {}
}
/* ((1.1.15) The menu by the keys, as the menu bar's: Up and Down (Home, End) go over what can be chosen, Right opens a
   submenu, Left closes it, Enter or Space chooses, Escape closes. */
function menuKey(e) {
  const M = E.menu, m = E.el.menu, k = e.key;
  if (k === 'Escape') { menuClose(); return true; }
  if (!/^(Arrow(Up|Down|Left|Right)|Home|End|Enter| )$/.test(k)) return false;
  const box = M.hi ? M.hi.parentNode : m, rows = [...box.children].filter(r => r._x && r._x.on), i = rows.indexOf(M.hi);
  const go = r => {
    for (const x of m.querySelectorAll('.ve-hi')) x.classList.remove('ve-hi');
    for (const x of [...m.querySelectorAll('.open')]) if (!r || !x.contains(r) || x === r) x.classList.remove('open');
    m.classList.add('ve-keys'); // (the row under the pointer, which didn't move, isn't marked as well)
    M.hi = r || null;
    if (r) { r.classList.add('ve-hi'); if (r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); }
  };
  const into = r => { subOpen(r); const sub = [...r.children].find(c => /ve-sub/.test(c.className)), a = sub && [...sub.children].find(q => q._x && q._x.on); if (a) go(a); };
  if (k === 'ArrowDown') go(rows[(i + 1) % rows.length]);
  else if (k === 'ArrowUp') go(rows[i < 0 ? rows.length - 1 : (i - 1 + rows.length) % rows.length]);
  else if (k === 'Home') go(rows[0]);
  else if (k === 'End') go(rows[rows.length - 1]);
  else if (k === 'ArrowLeft') { if (box !== m) go(box.parentNode); }
  else if (M.hi) { if (M.hi._x.sub) into(M.hi); else if (k !== 'ArrowRight') menuPick(M.hi, e); }
  return true;
}
function menuClose() { if (!E.menu) return; if (E.menu.from) E.menu.from.setAttribute('aria-expanded', 'false'); E.menu = null; if (E.el.menu) { if (window.MAPMotion) MAPMotion.echo(E.el.menu); E.el.menu.hidden = true; E.el.menu.textContent = ''; } } // ((1.1.15) its picture fades out
/* ---- the editor's own small windows (Insert Lyrics: E.el.pop; a question: E.el.ask) ----
   ((1.1.15) They were loose boxes over the notes: a press anywhere else left them on the screen without the keys (Delete then
   took the notes that Transpose was asking about), two could lie on one another, and one opened in a big window was outside
   after it got smaller. Now each is a <dialog> of the page, as every other window: the editor behind it is dimmed and holds
   still, Tab stays inside, Escape is its Cancel, and the keys go back to where they were. `hidden` says whether it is up. */
function winMake(id) {
  const d = mk('dialog'); d.id = id; d.hidden = true;
  d.addEventListener('cancel', e => { e.preventDefault(); if (!d.hidden) d._no(); });
  d.addEventListener('close', () => { if (!d.open && !d.hidden) d._no(); }); // (closed by something else: no answer is a no)
  d.addEventListener('keydown', e => e.stopPropagation());
  return d;
}
function winShow(d, no) { d._no = no; d.hidden = false; if (typeof d.showModal === 'function' && !d.open) d.showModal(); }
function winShut(d) { if (!d || d.hidden) return; d.hidden = true; if (d.open) d.close(); }
/* One at a time: whatever else floats over the editor goes before a window comes (the menus, a track's color card, the voice
   list; a question still up is answered with its no). The editor's other files ask for it too (UI.floatsShut). */
function floatsShut() {
  menuClose();
  const w = typeof window !== 'undefined' ? window : {}, VPK = w.MAPVoicePicker;
  for (const f of [() => w.MAPVocalTop.close(), () => w.MAPVocalArrange.menuClose(), () => w.MAPTlqLook.closeColor(), () => { if (VPK.side) VPK.close(); }]) try { f(); } catch (e) {}
  for (const d of [E.el.ask, E.el.pop]) if (d && !d.hidden) d._no();
}
/* A small question with one number (Transpose…). wants: what the box takes, in words under it; fits(what is typed): is it
   that? Else OK is gray, and the words turn red with the typing. */
function askOpen(title, words, value, wants, fits, done) {
  if (!E.el.ask) return;
  const inp = mk('input'), want = mk('p', 'sw-want', wants);
  inp.type = 'number'; inp.step = '1'; inp.value = value; inp.setAttribute('aria-label', words);
  want.id = 'veAskW'; inp.setAttribute('aria-describedby', want.id);
  const ok = askShow(title, words, [inp, want], ['OK', () => done(inp.value)], ['Cancel', () => {}]);
  inp.addEventListener('input', () => { const fit = fits(inp.value), bad = !fit && (!!inp.value || !!(inp.validity && inp.validity.badInput)); ok.disabled = !fit; want.classList.toggle('bad', bad); inp.setAttribute('aria-invalid', String(bad)); });
  E.askNum = true; // ((1.1.5, wf-ui) a question about the notes chosen: it goes when another part is opened (openChoice)
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !imeOn(ev)) { ev.preventDefault(); if (!ok.disabled) ok.onclick(); } });
  inp.focus(); inp.select();
}
/* ((1.1.5, solid) … and a question with no number: what can't be undone, asked first (Delete Track on a singer's track).
   done() only on the button `go`; Escape, Cancel: nothing. ((1.1.5, solid round 3)) other: { label, fn } — a question with
   two answers (a singer's own: VOCALOID7's "Change Style" / "Keep Current Style"): its button in Cancel's place, fn() on it
   and on Escape (VOCALOID7's box closed is its "no"). */
function sureOpen(title, words, go, done, other) {
  if (!E.el.ask) return;
  const alt = other && typeof other.fn === 'function' ? other : null;
  // ((1.1.15) what is gone for good: red, as a button that asks once more
  askShow(title, words, null, [go, done, /^Delete\b/.test(go) ? 've-ok sw-bad' : 've-ok'], [alt ? String(alt.label || 'No') : 'Cancel', () => { if (alt) alt.fn(); }]);
  E.askNum = false; // (its answer is about what it names: it stays when another part is opened)
  E.el.ask._safe.focus(); // (the safe one first: Enter does not delete by itself)
}
/* yes, no: [the button's word, what it does, (yes) its class: there before the window comes, or its color would run to it]. → the main button */
function askShow(title, words, box, yes, no) {
  const a = E.el.ask, row = mk('div', 've-row'), ok = mk('button', yes[2] || 've-ok', yes[0]), un = a._safe = mk('button', '', no[0]);
  floatsShut();
  a.textContent = '';
  const h = mk('h3', '', title); h.id = 'veAskT'; a.setAttribute('aria-labelledby', 'veAskT');
  ok.type = un.type = 'button';
  ok.onclick = () => { winShut(a); yes[1](); };
  un.onclick = () => { winShut(a); no[1](); };
  row.append(un, ok);
  a.append(h, mk('p', '', words)); if (box) a.append(...box);
  a.append(row);
  winShow(a, un.onclick);
  return ok;
}
/* What the input draws on the roll: the key of the keyboard that was clicked, for a moment (the gaps' marks are the
   look's). */
function paintInput(ctx, G) {
  const r = G.r, P0 = G.P || {};
  if (!HOST().playing || !HOST().playing()) E.playFrom = G.now; // (Stop goes back to where the song last stood still)
  const F = E.flash, own = typeof window !== 'undefined' && window.MAPStudioEditor && window.MAPStudioEditor.enabled; // ((1.1.15) in the Studio the key itself is lit (studio-editor.js keyAt: pressedKey), no veil over the keyboard
  if (own) { if (F && performance.now() - F.at > 220) E.flash = null; }
  else if (F) {
    const age = performance.now() - F.at;
    if (age > 350) E.flash = null;
    else { ctx.save(); ctx.globalAlpha = 0.55 * (1 - age / 350); ctx.fillStyle = P0.play || P0.fg || '#fff'; const y = geo.yOf(F.key) - G.rowH / 2; if (y >= G.y0 - 1 && y + G.rowH <= G.y1 + 1) ctx.fillRect(G.bx, y, Math.max(0, G.x0 - G.bx), G.rowH); ctx.restore(); }
  }
}
/* ((1.1.1, roll) The horizontal scrollbar, as Studio 2 has it: a thin thumb along the bottom of the rows (canvas px).
   → { x, y, w, h: the track; t: { x (from the track's left), w }: the thumb; total: the scroll's end } | null. */
function hbarGeo(G) {
  if (!E.on || !G || E.vs == null || !E.secs || !(G.aw > 0)) return null;
  const r = G.r || 1, h = 10 * r, pad = 6 * r, w = G.aw - 2 * pad;
  if (w < 60 * r || G.y1 - G.y0 < 60 * r) return null;
  const total = viewEnd(G);
  return { x: G.x0 + pad, y: G.y1 - h, w, h, total, t: P.thumb(E.vs, E.secs, total, w, 28 * r) };
}
/* The scrollbar, and the playhead's dim preview where a click on the ruler would put it (a faint line through the
   rows, a faint marker in the ruler — the playhead's own shape, index.html rollSv2Over). */
function paintView(ctx, G, L, hd) {
  if (E.was) stillCut(G, hd);
  const r = G.r || 1, b = hbarGeo(G);
  if (b) {
    const hov = !!E.hbarHover || (!!E.drag && E.drag.k === 'hbar'), hk = eased('hbar', hov ? 1 : 0), th = (4 + 2 * hk) * r;
    ctx.save();
    ctx.beginPath(); ctx.rect(G.x0, G.y0, G.aw, G.y1 - G.y0); ctx.clip();
    ctx.globalAlpha = 0.7 + 0.25 * hk; ctx.fillStyle = hk > 0 ? P.mix(L.thumb, L.thumbHi, hk) : L.thumb;
    ctx.beginPath(); ctx.roundRect(b.x + b.t.x, b.y + b.h - th - 2 * r, b.t.w, th, th / 2); ctx.fill();
    ctx.restore();
  }
  if (!E.part || !(G.pps > 0)) return;
  for (const { it: pk, a } of presence('peek', E.peek && !E.drag ? [E.peek] : [], () => 1)) peekPaint(ctx, G, L, hd, pk, a);
}
function peekPaint(ctx, G, L, hd, pk, a) {
  const r = G.r || 1;
  const sec = secOf(playTick(tickOf(Math.max(0, E.vs + (pk.x - G.x0) / G.pps)), pk.e)), x = Math.round(G.x0 + (sec - E.vs) * G.pps), lw = Math.max(1, Math.round(r));
  if (x < G.x0 || x > G.x0 + G.aw || Math.abs(x - Math.round(G.playX)) < 2 * r) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(G.x0, hd.y, G.aw, G.y1 - hd.y); ctx.clip();
  ctx.fillStyle = L.play;
  const mt = hd.y + Math.max(0, hd.ruler - 14 * r), mw = 9 * r, mh = Math.min(14 * r, hd.ruler);
  ctx.globalAlpha = 0.28 * a; ctx.fillRect(x, mt + mh * 0.5, lw, G.y1 - mt - mh * 0.5);
  if (hd.ruler > 8 * r) {
    const cx = x + lw / 2, rr = 2.5 * r;
    ctx.globalAlpha = 0.45 * a;
    ctx.beginPath();
    ctx.moveTo(cx - mw / 2, mt + rr); ctx.arcTo(cx - mw / 2, mt, cx - mw / 2 + rr, mt, rr); ctx.arcTo(cx + mw / 2, mt, cx + mw / 2, mt + rr, rr);
    ctx.lineTo(cx + mw / 2, mt + mh * 0.58); ctx.lineTo(cx, mt + mh); ctx.lineTo(cx - mw / 2, mt + mh * 0.58); ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
/* (studio) The faint note of another part under the pointer → what to switch to (a choice of the strip's), or null. */
function ghostAt(at) { return at._ghost !== undefined ? at._ghost : (at._ghost = ghostLook(at)); } // (asked by the pointer's shape and by the hints: looked for once)
function ghostLook(at) {
  const sc = E.H.getScore(), G = E.G;
  if (!E.view.others) return null; // ((1.0.29, sv2 look) the other parts' melody hidden: nothing of theirs to click)
  if (!sc || E.t == null || !G || !Array.isArray(sc.notes) || !Array.isArray(sc.names) || sc.names.length < 2) return null;
  const t = P.ghostHit(sc.notes, at.sec, at.keyF, E.t, Math.max(0.5 * G.nh / G.rowH, 0.3), sc.maxLen >= 0 ? sc.maxLen : undefined);
  if (t < 0) return null;
  if (E.showV) { const v = E.showV[t]; return v != null ? choices().find(c => c.v === v) || null : null; } // ((1.1.5, solid round 2) every track shows: what is at that place
  if (E.pipe) { const x = vocalParts()[t]; return x ? choices().find(c => c.v === x.v) || null : null; }
  return choices().find(c => !c.target && c.t === t) || null;
}

/* ---- a lyric typed on the note ----
   (1.0.29, sv2 input) the keys as in Studio 2's lyric box: Tab — the next note, Ctrl+Tab (and Shift+Tab) — the
   previous one, Enter — done, Escape — as it was. field 'phon': the note's phonemes instead, typed above it.
   (1.1.5) The box goes by the singer whose note it is (MAPVocalEdit.typing(part): each adapter says how its own
   program's box takes words — vocaledit.js): Synthesizer V keeps several words in the one note; in VOCALOID7 and
   VoiSona a space ends the note's word and the next words go on to the notes that follow (one Undo step for the
   line; Tab then goes on after the last note that got a word). The status bar says which, as the words are typed,
   the singer's own marks, and when a mark typed is one this singer lacks. No singer takes a line break: a pasted
   one is a space. */
const LYR_CAP = { syllable: 'syllable', breath: 'breath', phonemes: 'dotPhonemes', glottal: 'glottal' }; // (MAPVocalEdit.wordKind → the cap that says whether the singer has it)
const typingNow = () => { const v = VE(); try { return v && typeof v.typing === 'function' && E.part ? v.typing(E.part) : null; } catch (e) { return null; } };
const lyricTyped = (text, R, room) => { const v = VE(); try { if (v && typeof v.typed === 'function') return v.typed(text, R, room); } catch (e) {} return { words: [String(text == null ? '' : text)], flow: false }; };
/* how many notes there are from this one on (itself and the later ones): what a typed line can go over */
const lyricRoom = id => { const me = noteOf(id); return me ? 1 + notes().filter(x => x.id !== id && x.on > me.on).length : 1; };
function lyricHint() {
  const L = E.lyric;
  if (!L) return;
  const phon = L.f === 'phon', R = typingNow(), T = lyricTyped(L.inp.value, phon ? null : R, lyricRoom(L.id)), v = VE();
  let why = '';
  if (!phon && v && typeof v.wordKind === 'function') for (const w of T.words) { const k = LYR_CAP[v.wordKind(w)]; if (k) { why = whyNot(k, ''); if (why) break; } }
  const me = noteOf(L.id), h = P.lyricHints(R, { field: L.f, words: T.words, after: me ? notes().filter(x => x.id !== L.id && x.on > me.on).length : 0, why });
  setHint(h.place, h.hints);
}
function lyricOpen(id, field, quiet) {
  const n = noteOf(id), f = field === 'phon' ? 'phon' : 'lyric';
  if (!n || !E.el.layer) return;
  if (E.lyric) lyricClose(true);
  const inp = document.createElement('input');
  inp.type = 'text'; inp.className = 've-lyric' + (f === 'phon' ? ' ve-phon' : ''); inp.value = n[f] || ''; inp.autocomplete = 'off'; inp.spellcheck = false;
  inp.setAttribute('aria-label', f === 'phon' ? 'Phonemes of this note' : 'Lyric of this note');
  E.lyric = { id, inp, was: n[f] || '', f };
  select([id]);
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (imeOn(e)) return; // ((1.1.5) an input method's key: the box stays open (imeOn)
    if (e.key === 'Enter') { e.preventDefault(); lyricClose(true); }
    else if (e.key === 'Escape') { e.preventDefault(); lyricClose(false); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const back = e.shiftKey || e.ctrlKey || e.metaKey, last = lyricClose(true, true); // ((1.1.5) last: where a line that flowed over the next notes ended)
      const ns = notes(), i = ns.findIndex(x => x.id === (back ? id : last || id)), nx = i < 0 ? null : ns[i + (back ? -1 : 1)];
      if (nx) { const m = noteOf(nx.id); if (m) { reveal(m, i < 0 ? null : ns[i]); lyricOpen(m.id, f, true); } } // ((tlq-motion) from the note left: the Studio layout keeps the next one where that one was
    }
  });
  inp.addEventListener('input', () => { if (E.lyric && E.lyric.inp === inp) lyricHint(); });
  inp.addEventListener('paste', e => { // ((1.1.5) a pasted line break or tab is a space — a one-line box would run the words together)
    let t = null;
    try { t = e.clipboardData && e.clipboardData.getData ? e.clipboardData.getData('text') : null; } catch (x) { t = null; }
    if (t == null || !/[\r\n\t]/.test(t)) return;
    e.preventDefault();
    const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart, b = inp.selectionEnd == null ? a : inp.selectionEnd, ins = t.replace(/[\r\n\t]+/g, ' ').trim();
    inp.value = inp.value.slice(0, a) + ins + inp.value.slice(b);
    try { inp.setSelectionRange(a + ins.length, a + ins.length); } catch (x) {}
    if (E.lyric && E.lyric.inp === inp) lyricHint();
  });
  inp.addEventListener('blur', () => { if (E.lyric && E.lyric.inp === inp) lyricClose(true); });
  inp.addEventListener('pointerdown', e => e.stopPropagation());
  E.el.layer.appendChild(inp);
  placeLyric();
  if (!quiet && MV() && inp.animate) { const M = window.MAPMotion; inp.animate([{ opacity: 0, scale: .96 }, { opacity: 1, scale: 1 }], { duration: M.ms.fade, easing: M.css.out }); }
  inp.focus(); inp.select();
  lyricHint();
}
/* → the id of the last note that got a word of what was typed (the note itself, unless the line flowed on) */
function lyricClose(keep, quiet) {
  const L = E.lyric;
  if (!L) return null;
  E.lyric = null;
  const v = L.inp.value;
  if (!quiet && MV() && window.MAPMotion.echo) window.MAPMotion.echo(L.inp); // ((1.1.15) its picture fades (Tab: the box goes on to the next note)
  L.inp.remove();
  hintAt(null); // (the status bar: the roll's own words again)
  if (!keep || !noteOf(L.id)) return L.id;
  if (L.f === 'phon') { if (v !== L.was) apply({ t: 'set', id: L.id, f: { phon: v } }, 'Phonemes'); return L.id; }
  if (v === L.was) return L.id; // ((1.1.5, hunt3) nothing typed: nothing changes — a VOCALOID7 / VoiSona box left as it was spread its words again over the next notes, an undo step made by only leaving it (another part opened, Esc, Tab)
  const T = lyricTyped(v, typingNow(), lyricRoom(L.id));
  if (!T.flow) { if (T.words[0] !== L.was) apply({ t: 'set', id: L.id, f: { lyric: T.words[0] } }, 'Lyric'); return L.id; }
  // (a 'flow' singer, several words: a word a note from this one on — VOCALOID7's and VoiSona's own boxes do so)
  const me = noteOf(L.id), ns = notes().filter(x => x.id === L.id || x.on > me.on).sort((x, y) => (x.id === L.id ? -1 : y.id === L.id ? 1 : x.on - y.on)); // (this note, then the ones after it, in time)
  const F = P.flowOps(ns.map(n => [n.id, n.lyric || '']), T.words);
  if (F.ops.length) apply(F.ops, 'Lyrics');
  if (F.left) say(F.left + ' more had no note to go to', 3200);
  return F.last || L.id;
}
function placeLyric() {
  const L = E.lyric, n = L && noteOf(L.id), G = E.G, R = E.rect;
  if (!L || !n || !G || !R) { if (L && !n) lyricClose(false); return; }
  // ((1.0.29, sv2 look) a small box over the note's left part, as wide as its words — not the whole note)
  let len = 0;
  for (const ch of String(L.inp.value || '')) len += ch.codePointAt(0) > 0x2e7f ? 2 : 1;
  const r = G.r, x = geo.xOf(n.on) / r - R.x, w = Math.max(52, Math.min(280, len * 7.6 + 22)), h = Math.max(20, Math.round(G.nh / r) + 2), y = geo.yOf(n.key + (L.f === 'phon' ? 1 : 0)) / r - R.y - h / 2;
  const st = L.inp.style, tx = 'translate(' + Math.round(Math.max(0, Math.min(R.w - w, x))) + 'px,' + Math.round(y) + 'px)';
  if (st.transform !== tx) st.transform = tx;
  if (L.w !== w) { L.w = w; st.width = Math.round(w) + 'px'; }
  if (L.h !== h) { L.h = h; st.height = Math.round(h) + 'px'; }
}
/* A note out of sight (the next one, by Tab): the view goes to it ((1.1.1, roll) the view, not the song: the playhead
   stays where it was put, as in Studio 2), and the rows too. */
function reveal(n, from) {
  const G = E.G;
  if (!G) return;
  const s = secOf(n.on), e = secOf(n.on + n.dur), a = E.vsGoal != null ? E.vsGoal : E.vs, secs = E.secs || 8;
  // ((tlq-motion) the Studio layout, Tab from a note in sight: the view glides by the way between the two notes, so the
  // next one comes to rest where the last one was (both ways); a note that would still be out of sight: as below
  const mo = from && a != null ? MO() : null;
  if (mo) {
    const a1 = P.clampStart(a + s - secOf(from.on), secs, viewEnd(G)), rows1 = G.hi - G.lo + 1, top1 = E.top + n.key - from.key, lim = VM.topLimits();
    if (s >= a1 + 0.02 * secs && s <= a1 + 0.9 * secs && n.key <= top1 - 1 && n.key >= top1 - rows1 + 2 && (!lim || (top1 >= lim[0] && top1 <= lim[1]))) { scrollTo(a1, { smooth: true }); mo.rowsBy(VM, n.key - from.key); return; }
  }
  if (a != null && (s < a + 0.02 * secs || Math.min(e, s + secs * 0.5) > a + secs * 0.97)) scrollTo(s - secs * 0.2, { smooth: true });
  const rows = G.hi - G.lo + 1;
  if (n.key > E.top - 1 || n.key < E.top - rows + 2) { const m = MO(); if (!(m && m.rowsTo(VM, n.key + rows / 2))) E.top = n.key + rows / 2; } // ((tlq-motion) the Studio layout: the rows glide there
}

/* ---- the session: opening one, showing its score, leaving ---- */
/* ---- (studio) every vocal track's parts: the singer plugins on tracks (MAPVocalPipe.targets()), each part read from
   its plugin's state by its format (once a state) ---- */
const VR = new WeakMap();
function readParts(T) {
  const it = T.it, st = it && it.state, d = st && st.data;
  if (!d) return [];
  const hit = VR.get(it);
  // ((1.1.5, speed) the same text read again by the host (a new string): kept as the one held — or every later look read
  // both through (a big project's 16 MB, several times a frame) until the singer's state changed again
  if (hit && hit.d === d) { hit.d = d; return hit.parts; }
  let parts = [];
  // ((1.1.5, solid round 4) the pipe's own read of that state where it has one (readOf: one read a state, shared — read
  // only; these are never edited: a part opened is the pipe's own read) — a big Studio 2 project was read here again)
  const pipe = PIPE();
  try { const f = FM()[T.kind], r = pipe && typeof pipe.readOf === 'function' ? { parts: pipe.readOf(T.kind, { data: d, ara: st.ara || null }) } : f && f.read ? f.read({ data: d, ara: st.ara || null }) : null; if (r && Array.isArray(r.parts)) parts = r.parts; } catch (e) { parts = []; }
  // (1.0.29, v7quiet) a state that reads as nothing (VOCALOID7 for a moment after it was added or took a project):
  // the parts last read stay — the pipe lists them so too (vocalpipe.js GOOD), and the roll keeps their notes
  if (!parts.length && hit && hit.parts.length) parts = hit.parts;
  VR.set(it, { d, parts, voices: new Map() });
  return parts;
}
function vocalParts() {
  const out = [], pipe = PIPE();
  if (!pipe || !pipe.targets) return out;
  let Ts = [];
  try { Ts = pipe.targets() || []; } catch (e) { Ts = []; }
  for (const T of Ts) {
    if (FVL.has(String(T.id))) continue; // (firstvoice: it goes)
    const full = T.it && typeof T.it === 'object' ? readParts(T) : [], many = (T.parts || []).length > 1;
    // ((1.1.5, solid) several tracks in one singer: … the singer's own names are told apart where it makes them:
    // vefmt-v7.js / vefmt-sv.js number a name its project has already)
    // ((1.1.5, names) the user: "make it so the names of the tracks don't change, they are just the name of the track, not
    // becoming filename: track name". A track of a singer that holds several is called by ITS OWN name — "Melody", not
    // "Harmony: Melody" (the app's track, named after the file, before it): the Arrangement, the editor's list of tracks
    // and the roll's parts all showed the joined one. A singer with one track: the app's track name, as before; a track
    // with no name of its own: "Track <n>".
    (T.parts || []).forEach((p, i) => { const own = String(T.label || 'Singer'), nm = String(p.name || '').trim(); out.push({ v: 'p:' + T.id + '\n' + p.key, target: T, part: p, kind: T.kind, track: (T.chain && T.chain.track) || null, full: full.find(x => x.key === p.key) || null,
      label: many ? nm || 'Track ' + (i + 1) : own, sub: T.plugin && T.plugin !== T.label ? String(T.plugin) : '' }); });
  }
  return out;
}
const PN = new WeakMap(); // (a part's notes as the page's, made once for each place in the score)
function pageNotesOf(full, t) { let c = PN.get(full); if (!c || c.t !== t) PN.set(full, (c = { t, notes: P.pageNotes(full, t) })); return c.notes; }
/* The editor's own score, with nothing edited: wanted when no score is loaded and every singer has a part but no note
   yet (a new vocal track) → the parts' names, or null. */
function blankNeed() {
  const H = E.H;
  if (!H || !H.own || !H.base || H.base() || (H.idle && !H.idle())) return null;
  const V = vocalParts();
  if (!V.length || V.some(x => !x.full || x.full.notes.length)) return null;
  return V;
}
function blank() {
  const V = blankNeed();
  if (!V) return false;
  const cur = E.H.getScore(), names = V.map(x => x.label);
  if (cur && cur.veOwn && !cur.notes.length && cur.names.join('\n') === names.join('\n')) return true;
  let ok = false;
  try { ok = !!E.H.own({ notes: [], names, grid: P.gridOf(V[0].full), map: V.map((x, k) => ({ col: colorOf(x, k), v: x.v })) }, 0); } catch (e) { ok = false; }
  return ok;
}
/* The page's score once nothing is edited: the one the editor's own stood in for — or the empty roll; a new score
   left with no notes goes. */
function settle() {
  const H = E.H, cur = H.getScore();
  try {
    if (cur && cur.veOwn) { if (!blank() && H.back) H.back(); const now = H.getScore(); if (now && now.veNew && !now.notes.length && H.drop) H.drop(); } // ((1.1.5, solid round 2) a new score left with no notes goes also when it stood behind the editor's own
    else if (cur && cur.veNew && !cur.notes.length && H.drop) H.drop();
    else if (!cur) blank();
  } catch (e) {}
}
/* ((1.1.5, solid round 2) A part's COLOR — the same in the part strip, the Arrangement and the roll, whichever part is open,
   and the part's own: a singer's part is its track's color (the app's track list; a singer that holds several tracks in
   one project — VOCALOID7, Synthesizer V — its first one's, each further one the track's turned round the color wheel,
   a step a track, so they are told apart); a score's part the page's (its own color, the theme's or the tab colors, by
   the part's slot: index.html rlColOf — it stays the part's as parts come and go). k: the part's place among the
   singers' parts, for a track without a color of its own (none: looked up). */
const TURNS = new Map();
P.turnCol = (col, j) => {
  if (!(j > 0)) return String(col || '');
  const key = col + '|' + j;
  let out = TURNS.get(key);
  if (out) return out;
  const q = P.rgb(col);
  if (!q) return String(col || '');
  const [r, g, b] = q.map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), L = Math.min(0.8, Math.max(0.3, (mx + mn) / 2)), d = mx - mn;
  let h = 0, s = d > 0 ? d / (1 - Math.abs(mx + mn - 1)) : 0;
  if (d > 0) h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
  if (s < 0.3) s = 0.55; // (a gray track: its further tracks still get colors to tell them apart)
  h = (h + j * 137.508) % 360; // (the golden angle: any number of steps, never two alike nearby)
  const a = s * Math.min(L, 1 - L), f = n => { const k = (n + h / 30) % 12; return 255 * (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  out = P.hex([f(0), f(8), f(4)]);
  if (TURNS.size > 256) TURNS.clear();
  TURNS.set(key, out);
  return out;
};
function colorOf(c, k) {
  if (!c || !E.H) return '';
  if (!c.target) { try { return String((E.H.partColor ? E.H.partColor(c.t) : E.H.color ? E.H.color(c.t) : '') || ''); } catch (e) { return ''; } }
  const tr = c.track || (c.target.chain && c.target.chain.track) || null;
  let col = tr && typeof tr._color === 'string' && tr._color ? tr._color : '';
  if (!col && E.H.color) { // (no color on its track: the singers' parts' places, as the strip had them)
    if (k == null) { k = vocalParts().findIndex(x => x.v === c.v); if (k < 0) k = 0; }
    try { col = String(E.H.color(k) || ''); } catch (e) { col = ''; }
  }
  const st = c.part ? partSteps(c.target, tr).get(String(c.part.key)) : null; // ((1.1.5, solid round 3) the part's own step, or color — not its place
  if (st && st.c) return st.c;
  return P.turnCol(col, st ? st.j : -1);
}
/* ((1.1.5, solid round 3) A SEVERAL-PART SINGER'S PART KEEPS ITS COLOR (round 2's "not done"). It went by the part's place
   among its singer's (j): delete the first one and every other one turned to the next color; and a part given a voice
   that went INTO a running singer (VOCALOID7 runs once) took its new place's color, not its own. Now each part of a
   singer that holds — or held — several keeps, by its name (the singer's own track name: one a project), its step round
   the wheel (j: its place when it was first seen) or a color of its own (c: it came in with one), on the app track's mark
   (_ptrack.cols: a project keeps it — else here, while the page is open). A part first seen takes its place's step, or
   the first one no other part has; a part renamed (one name gone, one come, as many as before) keeps its own. A singer of
   one part that never had more: its track's color, nothing kept. → Map(part key → { j } | { c }) */
/* ((1.1.15) … set by the user (the Arrangement's color strip): col '#rrggbb', or null: the theme's again. A singer of
   several parts: this part's own, kept by its name; else the app's track's. */
function setColorOf(c, col) {
  const H = HOST(), tr = c && c.target ? c.track || (c.target.chain && c.target.chain.track) || null : null;
  if (!tr) return false;
  const ps = Array.isArray(c.target.parts) ? c.target.parts.filter(p => p && p.key != null) : [], nm = c.part ? partNm(c.part) : '';
  const own = ps.length > 1 && nm && ps.filter(p => partNm(p) === nm).length === 1, M = own || (tr._ptrack && tr._ptrack.cols) ? colsOf(tr) : null;
  if (own) { if (col) M[nm] = { c: col.toLowerCase() }; else delete M[nm]; }
  else { if (M && nm) delete M[nm]; if (typeof H.trackColor !== 'function' || !H.trackColor(tr, col)) return false; }
  E.need = true; ui();
  return true;
}
const PCOLS = new WeakMap(), PSEEN = new WeakMap(); // track → its kept steps where it has no mark · track → the names seen last
const HEX6 = /^#[0-9a-f]{6}$/i;
const partNm = p => String(p && p.name != null ? p.name : '').trim();
function colsOf(tr) {
  if (!tr || typeof tr !== 'object') return null;
  const pt = tr._ptrack && typeof tr._ptrack === 'object' ? tr._ptrack : null;
  if (pt) { if (!pt.cols || typeof pt.cols !== 'object' || Array.isArray(pt.cols)) pt.cols = {}; return pt.cols; }
  let m = PCOLS.get(tr);
  if (!m) PCOLS.set(tr, (m = {}));
  return m;
}
const keptOf = x => (x && typeof x.c === 'string' && HEX6.test(x.c) ? { c: x.c } : x && Number.isInteger(x.j) && x.j >= 0 ? { j: x.j } : null);
function partSteps(T, tr) {
  const ps = (Array.isArray(T && T.parts) ? T.parts : []).filter(p => p && p.key != null), out = new Map();
  const has = tr && tr._ptrack && typeof tr._ptrack === 'object' ? tr._ptrack.cols : tr ? PCOLS.get(tr) : null;
  if (!tr || (ps.length < 2 && !(has && typeof has === 'object' && Object.keys(has).length))) { ps.forEach((p, i) => out.set(String(p.key), { j: i })); return out; }
  const M = colsOf(tr), names = ps.map(partNm), dup = new Set(names.filter((n, i) => n && names.indexOf(n) !== i));
  const own = n => !!n && !dup.has(n);
  { // (a rename: the one name gone and the one come since the last look, the count the same — it is the same part)
    const was = PSEEN.get(tr), now = new Set(names.filter(own));
    if (was && was.size === now.size) {
      const gone = [...was].filter(n => !now.has(n)), come = [...now].filter(n => !was.has(n));
      if (gone.length === 1 && come.length === 1 && M[gone[0]] && !M[come[0]]) { M[come[0]] = M[gone[0]]; delete M[gone[0]]; }
    }
    PSEEN.set(tr, now);
  }
  const used = new Set(), fresh = [];
  ps.forEach((p, i) => {
    const x = own(names[i]) ? keptOf(M[names[i]]) : null;
    if (x && x.c) out.set(String(p.key), x);
    else if (x && !used.has(x.j)) { used.add(x.j); out.set(String(p.key), x); }
    else fresh.push(i);
  });
  for (const i of fresh) {
    let j = i;
    if (used.has(j)) { j = 0; while (used.has(j)) j++; }
    used.add(j);
    out.set(String(ps[i].key), { j });
    if (own(names[i])) M[names[i]] = { j };
  }
  const keys = Object.keys(M);
  if (keys.length > 64) for (const n of keys) if (!names.includes(n)) delete M[n]; // (names long gone: not kept for ever)
  return out;
}
/* ((1.1.5, hunt4) A singer track's notes shown as the page's score OUTSIDE Edit mode (pluginui.js: the score's mark,
   mapFrom): each part the color it has in Edit mode (colorOf) — the track's, a several-part singer's further parts turned
   round the wheel by their kept step, or their own (partSteps) — found by its name among the singer's parts, else by its
   place. They took the tab colors spread over the parts, so a track went from its own color to another as the editor
   opened or closed. tr: the app's track; names: the score's part names → [color …] ('' where nothing is known) */
P.singerCols = (tr, names) => {
  const L = Array.isArray(names) ? names : [], base = tr && typeof tr._color === 'string' ? tr._color : '';
  let T = null;
  try { const VP = typeof window !== 'undefined' ? window.MAPVocalPipe : null; T = tr && VP && typeof VP.targets === 'function' ? VP.targets().find(x => x && x.chain && x.chain.track === tr) || null : null; } catch (e) { T = null; }
  const ps = T && Array.isArray(T.parts) ? T.parts.filter(p => p && p.key != null) : [];
  if (!ps.length) return L.map((_, t) => (t ? P.turnCol(base, t) : base)); // (no singer known here (the phone): the track's, and turned as Edit mode turns them)
  const st = partSteps(T, tr), taken = new Set();
  return L.map((nm, t) => {
    const n = String(nm == null ? '' : nm).trim();
    let p = n ? ps.find(q => !taken.has(q) && partNm(q) === n) : null;
    if (!p && ps[t] && !taken.has(ps[t])) p = ps[t];
    if (p) taken.add(p);
    const s = p ? st.get(String(p.key)) : null;
    return s && s.c ? s.c : P.turnCol(base, s ? s.j : t);
  });
};
/* … a part's own color kept with it (it came into a singer that holds several with one: a score's part given a voice,
   one part of a singer given another program's voice) */
function keepCol(c, col) {
  const tr = c && (c.track || (c.target && c.target.chain && c.target.chain.track)) || null, nm = partNm(c && c.part), M = nm && HEX6.test(String(col || '')) ? colsOf(tr) : null;
  if (!M) return false;
  M[nm] = { c: String(col) };
  E.need = true; // (the roll's own score made again: its color)
  return true;
}
/* ((1.1.5, solid round 2) THE ROLL IN EDIT MODE SHOWS EVERY TRACK THERE IS — the user's "when importing, make the tracks
   that show are weird … just make it so that the tracks are there concretely, no hidden ones, what you see in the editor
   is what is there". It showed one kind at a time: while a singer's part was open, only the singers' parts (the editor's
   own score); while a score's part was open, only the score's (the loaded score) — the other kind vanished from the roll
   though the strip listed it (give one imported part a voice: the other imported parts were gone from the roll).
   Now, wherever there is a singer, the roll shows the editor's OWN score of every track, in the strip's order (choices():
   the singers' parts, then the loaded score's): the open part in front, edited; the others drawn as other parts are
   (faint(t)). What each part is goes with it (map: { t: the loaded score's part } | { col: a singer's part's color }):
   its color is the part's, not its place's (index.html rlColOf). A score's part's change goes first into the loaded score
   behind it (H.install: the page puts it there while the editor's own stands in) — not while a note is being dragged:
   the drag is shown from the part's session, the loaded score takes it when the drag ends (E.baseDue) — one making of
   the whole score a frame, as before. With no singer at all the roll is the loaded score itself, as ever.
   E.t: the edited part's place in the score shown; E.st: a score's part's number in the loaded score; E.showV: what each
   place of the score shown is (a strip choice's v); E.made: what the score shown was made of (tick: made again when
   that changes — a singer's notes changed in its own window, a track came or went, a color changed). */
const liveNow = () => !!(E.drag && E.drag.d && E.drag.d.live);
const showsAll = () => !!(E.H && E.H.own) && (E.pipe || vocalParts().length > 0);
function madeOf(L, base) { return { base, fulls: L.map(c => c.full || null), key: L.map((c, k) => c.v + '\u0001' + c.label + '\u0001' + colorOf(c, c.target ? k : null)).join('\u0002') }; }
function madeSame(a, b) { return !!a && !!b && a.base === b.base && a.key === b.key && a.fulls.length === b.fulls.length && a.fulls.every((f, k) => f === b.fulls[k]); }
function show() { // (the roll shows the edited part at once)
  const S = E.session;
  if (showsAll()) return showAll();
  // (no singer: the loaded score itself — vocaledit.js gives the whole score: a score session's own; ((1.1.5, solid round 2)
  // the editor's own score that stood in for it while there was a singer goes first)
  const cur = E.H.getScore();
  if (cur && cur.veOwn && E.H.back) E.H.back();
  E.showV = null; E.made = null;
  if (E.pipe) { // (a page without the editor's own score: the singer's part put into the page's score as part t)
    const sc = !S.score ? P.scoreOfPart(E.part) : S.standIn ? S.score() : S.score({ into: E.H.getScore(), t: E.t });
    const ok = E.H.install(sc, E.t);
    if (ok) E.score = E.H.getScore();
    return ok;
  }
  E.t = E.st;
  if (!E.baseDue) { E.score = E.H.getScore(); return true; } // (nothing edited since it was last put in: shown as it is)
  const sc = !S.score ? P.scoreOfPart(E.part) : S.score();
  const ok = E.H.install(sc, E.st);
  if (ok) { E.baseDue = false; E.score = E.H.getScore(); }
  return ok;
}
function showAll() {
  const S = E.session, live = liveNow();
  if (!E.pipe && E.baseDue && !live) { // (a score's part: its change into the loaded score first — never into another song's, loaded meanwhile: closeOut)
    const b0 = E.H.base ? E.H.base() : null;
    if (!b0 || (E.song && !sameSong(E.song, b0))) return false;
    const sc = !S.score ? P.scoreOfPart(E.part) : S.score();
    if (!E.H.install(sc, E.st)) return false;
    E.baseDue = false;
  }
  let idle = true;
  try { idle = !E.H.idle || !!E.H.idle(); } catch (e) { idle = true; }
  if (!idle) { E.need = true; return !E.pipe; } // (files loading: the page takes no score now — made at a next frame, not built for nothing each one)
  const L = choices(), base = E.H.base ? E.H.base() : null, names = [], vs = [], map = [], notes = [], pitch = [], mix = [], singers = [];
  let t = -1, off = -1, k = 0;
  for (const c of L) {
    if (c.v === E.choice) t = names.length;
    if (!c.target && off < 0) off = names.length - c.t; // (where the loaded score's parts begin: they are all there, in order)
    names.push(c.label); vs.push(c.v);
    map.push(c.target ? { col: colorOf(c, k), v: c.v } : { t: c.t, v: c.v });
    pitch.push(null); mix.push(null); singers.push(null);
    if (c.target) k++;
  }
  if (t < 0) { t = names.length; names.push(E.part.name || 'Vocal'); vs.push(E.choice); map.push(E.pipe ? { col: '', v: E.choice } : { t: E.st, v: E.choice }); pitch.push(null); mix.push(null); singers.push(null); } // (not listed (yet): at the end)
  // (the part being edited from its session — its notes, words and pitch line as they are now: a singer's part always, a
  // score's while it is dragged; else every part as its track or the loaded score holds it. Every note is a copy: the
  // page finishes them in place. Each part's line is given — the page makes none from the notes: that was most of the
  // time a change took, and every line it made was thrown away)
  const mine = E.pipe || live, cp = n => ({ ...n }); // ((1.1.5, speed) a spread: the same copy, several times quicker than Object.assign for 10 000 notes a change
  // the other singers' parts, as their singers hold them
  L.forEach((c, i) => { if (i !== t && c.target && c.full) for (const n of pageNotesOf(c.full, i)) notes.push(cp(n)); });
  // the loaded score's parts (the edited one too, once it is in), numbered as they are here
  if (base && off >= 0 && Array.isArray(base.notes)) {
    const skip = !E.pipe && live ? off + E.st : -1;
    for (const n of baseNotesAt(base, off)) if (n.t !== skip) notes.push(cp(n));
    base.names.forEach((_, j) => {
      const at = off + j;
      if (at >= names.length) return;
      if (Array.isArray(base.pitch) && base.pitch[j] && at !== skip) pitch[at] = base.pitch[j];
      if (Array.isArray(base.mix) && base.mix[j]) mix[at] = base.mix[j];
      if (Array.isArray(base.singers) && base.singers[j]) singers[at] = base.singers[j];
    });
  }
  const grid = !E.pipe && base && base.grid ? base.grid : null; // (a score's part: the score's tempo and bars; a singer's: its own — vocaledit.js gridOf)
  if (mine) { // (the session's part: its notes as the page's, its own line)
    const v = VE();
    if (v && typeof v.pageNotes === 'function') v.pageNotes(E.part, t, notes); else for (const n of P.pageNotes(E.part, t)) notes.push(n);
    let line = null;
    // ((1.1.5, speed) the part's line is made over the whole song (a point every 10 ms): kept for the session's version —
    // the roll's score is made again for other reasons too (another singer's part, a color), and the line was made anew
    // each time; a session with no version: as before. ((1.1.5, speed — checker) … and for the part's TEMPO: the line is
    // in seconds, and a tempo taken in from the singer (vocaledit.js retime: its own window, the Arrangement's follow)
    // gives the part a new tempo list with NO new version — the notes moved to the new seconds, the line stayed at the
    // old ones (rpNotes keys by it too))
    const ver = typeof S.version === 'function' ? S.version() : -1, lc = E.lineC, tempo = E.part.tempo;
    if (ver >= 0 && lc && lc.S === S && lc.part === E.part && lc.ver === ver && lc.tempo === tempo) line = lc.line;
    else {
      try { line = typeof S.line === 'function' ? S.line() : v && typeof v.lineOf === 'function' && !S.standIn ? v.lineOf(E.part) : null; } catch (e) { line = null; }
      E.lineC = ver >= 0 ? { S, part: E.part, ver, tempo, line } : null;
    }
    pitch[t] = line || null;
  }
  const sc = { notes, names, singers, grid: grid || P.gridOf(E.part), pitch, map, mix };
  E.t = t; E.showV = vs;
  if (!E.H.own(sc, t)) { E.need = true; return !E.pipe; } // (not now — files loading: shown at a next frame; a score's change is in the loaded score already)
  E.made = madeOf(L, E.H.base ? E.H.base() : null);
  E.score = E.H.getScore();
  return true;
}
/* ((1.1.15, smooth) A NOTE BEING DRAGGED: the user's "everything other than scrolling the piano roll is less laggy (has to
   be max fps)". Every frame of the drag made the whole score again — every note of every part copied and sorted, the lyric
   lines, the edited part's line over the whole song —, 12 to 21 ms where a 144 Hz screen gives 7. Now the score on the
   screen stays; its notes of this part (only those that changed are made anew) and the line where the view is are put in
   (H.live), and the drag's end makes the score as ever (flush: E.lv). → false: not possible here, the whole score then. */
function liveShow() {
  const S = E.session, H = E.H, sc = H.getScore(), v = VE(), part = E.part, t = E.t;
  if (!H.live || !H.labs || !v || !v.lineIn || typeof v.pageNotes !== 'function' || !sc || sc !== E.score || !S || S.standIn || !Array.isArray(sc.notes) || !(t >= 0)) return false;
  let V = E.lv;
  if (!V || V.sc !== sc || V.S !== S || V.part !== part || V.t !== t || V.tempo !== part.tempo)
    V = E.lv = { sc, S, part, t, tempo: part.tempo, rest: sc.notes.filter(n => n.t !== t), line: Array.isArray(sc.pitch) ? sc.pitch[t] || null : null, page: new Map(), byId: new Map(), a: 0, b: 0 };
  const own = [], fresh = [];
  for (const n of part.notes) {
    let m = V.page.get(n);
    if (!m) {
      const one = v.pageNotes({ kind: part.kind, tempo: part.tempo, tpq: part.tpq, notes: [n] }, t, [])[0], was = V.byId.get(n.id);
      m = one; V.page.set(n, m);
      if (was && was.l === m.l) { m.lab = was.lab; m.labS = was.labS; } else fresh.push(m);
      if (!was) V.byId.set(n.id, m);
    }
    own.push(m);
  }
  if (fresh.length) H.labs(own); // (the words' shares: only where there is a note or a word not seen in this drag yet)
  if (V.page.size > part.notes.length * 3 + 2000) { V.page.clear(); part.notes.forEach((n, i) => V.page.set(n, own[i])); }
  // (both in time order: put together in one pass)
  const R = V.rest, notes = new Array(R.length + own.length);
  for (let i = 0, j = 0, k = 0; k < notes.length; k++) notes[k] = j >= own.length || (i < R.length && R[i].s <= own[j].s) ? R[i++] : own[j++];
  V.a = Math.max(0, E.vs || 0) - 1; V.b = V.a + 2 + (E.secs || 14);
  return H.live(sc, notes, t, V.line ? v.lineIn(part, V.line, V.a, V.b) : V.line);
}
const liveAway = () => { const V = E.lv; return !!V && E.vs != null && (E.vs < V.a || E.vs + (E.secs || 0) > V.b); }; // (the view went on during the drag: the line there too)
const BN = new WeakMap(); // (a loaded score's notes as the editor's own score numbers them — made once for each score and place, the same while a note is dragged)
function baseNotesAt(base, off) { let c = BN.get(base); if (!c || c.off !== off || c.n !== base.notes) BN.set(base, (c = { off, n: base.notes, notes: base.notes.map(n => ({ ...n, t: n.t + off })) })); return c.notes; }
function changed(ev) {
  if (!E.on) return;
  if (E.tstep || E.tredo) { E.tstep = null; E.tredo = null; } // ((1.1.5, solid) an edit after a Delete Track: that is the last thing done now
  { const q = fvNext(); if (q) { if (ev && (ev.undo || ev.redo)) q.deep = Math.max(0, q.deep + (ev.undo ? 1 : -1)); else FVR.delete(E.session); } } // ((1.1.15) … and after a voice was taken off; the part's own Undo and Redo are no edit
  E.part = API.part = E.session.part;
  E.need = true;
  if (!E.pipe && !(ev && ev.renew)) E.baseDue = true; // ((1.1.5, solid round 2) a score's part: the change is still to go into the loaded score (show) — ((1.1.5, hunt6) not the part made again from its score timed again (vocaledit.js retimed): nothing of it was changed here
  const live = E.drag && E.drag.d && E.drag.d.live;
  rpEdit(!!live); // ((1.1.5, pitch) the stretch it changed: its rendered pitch stale there
  if (live) { emit('change', ev); return; } // (in the middle of a drag: the roll shows it with the next frame)
  if (!E.outsideNow) { // ((1.1.1, plugsync) a part from the singer's own window: outside() keeps the selection by the notes, not their ids)
    const have = new Set(notes().map(n => String(n.id))), before = E.sel.size;
    for (const id of [...E.sel]) if (!have.has(String(id))) E.sel.delete(id);
    if (E.sel.size !== before) selTell();
  }
  // (the page could not take the change into its score: taken back. (1.1.5, solid) Not for a score's last notes deleted
  // any more — those stay deleted (the page keeps a score with no notes while it is edited); the user's "when you delete
  // all the tracks, it reappears")
  if (!flush() && !E.pipe && !E.undoing && E.session.canUndo && E.session.canUndo()) { E.undoing = true; try { E.session.undo(); } finally { E.undoing = false; } say('That change couldn\'t be shown, so it was taken back', 2600); return; }
  emit('change', ev);
  ui();
}
/* ---- (1.1.1, plugsync) the singer's own window changed the edited part: it comes in without losing the user's place.
   vocalpipe.js calls outside(session, fn); fn puts the plugin's part into the session (session.replace: a new part, the
   undo history clean — its steps were of the notes as they were). Kept: the view and the rows (nothing here moves
   E.top / E.secs: the roll does not jump), the open panels, the tool; the selection where the notes are unchanged —
   the same start, length and key (matched by the notes, not by their ids: a format's note id is the note's place in
   the plugin's project, so a note put in before a chosen one moves its id). A note drag or a panel's drag going on is
   given up first (it was of the part as it was), a lyric box closed without its text. busy(): the user's hand is at
   work in the editor (such a drag, a lyric being typed) — the pipe takes the plugin's change once that is done. ---- */
const handBusy = () => { const d = E.drag; return !!(E.on && ((d && (d.k === 'tool' || d.k === 'panel')) || E.lyric)); };
function outside(ses, fn) {
  if (!E.on || !ses || ses !== E.session || !E.part) { fn(); return; }
  const d = E.drag;
  if (d && (d.k === 'tool' || d.k === 'panel')) { E.drag = null; dropDrag(d); } // (a scrub of the playhead, a pan, the keys dragged: they go on)
  if (E.lyric) lyricClose(false);
  const keep = notes().filter(n => E.sel.has(n.id)).map(n => ({ id: String(n.id), k: n.on + ':' + n.dur + ':' + n.key })); // (after the drag went back: the notes where they are)
  E.outsideNow = true;
  try { fn(); } finally { E.outsideNow = false; }
  if (!E.on || ses !== E.session) return;
  RP.pendAt = Date.now(); // (1.1.15)
  rpEdit(false, true); // ((1.1.5, hunt7) what changed of the part from outside (its tempo or notes in its singer's own window — taken in without the core's word): its rendered pitch stale there — it stayed, fresh, at the old seconds
  const by = new Map();
  for (const n of notes()) { const k = n.on + ':' + n.dur + ':' + n.key; if (!by.has(k)) by.set(k, []); by.get(k).push(n); }
  const next = new Set();
  for (const x of keep) {
    const L = by.get(x.k);
    if (!L || !L.length) continue;
    let i = L.findIndex(n => String(n.id) === x.id);
    if (i < 0) i = 0;
    next.add(L[i].id); L.splice(i, 1);
  }
  const same = next.size === E.sel.size && [...next].every(id => E.sel.has(id));
  E.sel = next;
  if (!same) selTell();
  emit('outside', { part: E.part });
  ui();
}
function flush() {
  if (E.lv) { if (!liveNow()) { E.lv = null; E.need = true; } else if (liveAway()) E.need = true; } // ((1.1.15, smooth) the drag is over: the score as it is now, whole
  if (E.need && E.session && liveNow()) { let ok = false; try { ok = liveShow(); } catch (e) { ok = false; } if (ok) { E.need = false; return true; } E.lv = null; }
  if (!E.session || (!E.need && !(E.baseDue && !E.pipe && !liveNow()))) return true; E.need = false; let ok = false; try { ok = show(); } catch (e) { ok = false; } return ok;
} // ((1.1.5, solid round 2) also a score's change still to go into the loaded score: a drag that ended
const pipeOurs = () => { const p = PIPE(); if (!p || !E.pipe) return false; try { if ('session' in p && p.session !== E.session) return false; return !p.targets || (p.targets() || []).some(T => T.id === E.targetId); } catch (e) { return true; } };
function choices() { // (what the part strip offers: the singer plugins' parts first, then the parts of a score with no singer — also those with no notes yet)
  const out = vocalParts(), sc = E.H.base ? E.H.base() : E.H.getScore();
  // (the score is a singer track's notes: that singer's part is in the list already. ((1.1.5, solid) … as long as that
  // track is there at all: a mark naming a track that is no more (a project saved before 1.1.5 kept such a score) hid
  // the score's parts while any other singer was there — "no hidden ones")
  const mk = sc && sc.srcFile && sc.srcFile.mapFrom && typeof sc.srcFile.mapFrom === 'object' ? sc.srcFile.mapFrom : null;
  let trs = null;
  try { const h = HOST(); trs = typeof h.tracks === 'function' ? h.tracks() : null; } catch (e) { trs = null; }
  const theirs = !!mk && out.length > 0 && (!Array.isArray(trs) || !mk.track || trs.some(a => a && a._name === mk.track));
  if (sc && !sc.lrcOnly && !sc.veOwn && !theirs && Array.isArray(sc.names)) sc.names.forEach((nm, t) => out.push({ v: 's:' + t, label: String(nm || 'Part ' + (t + 1)), kind: 'score', t, first: FVF.size ? FVF.get(fvSlot(sc, t)) || null : null }));
  return out;
}
/* ((1.1.15) What changes on the roll all at once (a switch of the toolbar, the scale, another part in front): in the Studio
   layout the picture it had lies over the new one and fades (MAPMotion.still). */
function rollFade(id) {
  if (E.sameRoll) return; // (the part goes on as it is: nothing to fade) // (id: only the room of that panel along the roll's edge)
  try {
    const M = window.MAPMotion, c = E.on && M && M.still ? document.getElementById('roll') : null, p = id && E.panels.find(x => x.def.id === id), b = p && p.box;
    if (!c || (id && !b)) return;
    const a = M.still(c), r = c.width / (c.clientWidth || 1);
    if (a && !b) stillPlay(a.effect.target);
    if (a && b) a.effect.target.style.clipPath = 'inset(' + [b.y, c.width - b.x - b.w, c.height - b.y - b.h, b.x].map(v => Math.max(0, v / r) + 'px').join(' ') + ')';
  } catch (e) {}
}
/* The playhead (index.html rollSv2Over draws it) goes on at full strength while the old picture fades over it. The picture's
   own one is cut out of it, and every frame (paintView) it lets the real one through where that is now: there were two
   while the song played, the old one standing where it was. */
function playHole(G, hd) { // (canvas px: x, y, width, height of the line, then of the marker in the ruler)
  const r = G.r || 1, lw = Math.max(1, Math.round(r)), px = Math.round(G.playX), y = Math.round(hd.y + Math.max(0, hd.ruler - 14 * r)), w = Math.ceil(5 * r), out = [];
  if (px < G.x0 || px > G.x0 + G.aw) return out;
  if (hd.ruler > 8 * r) { const m = Math.ceil(Math.min(14 * r, hd.ruler)); out.push([px - w, y, 2 * w + lw, m], [px, y + m, lw, G.y1 - y - m]); } else out.push([px, y, lw, G.y1 - y]);
  return out;
}
function stillPlay(cv) {
  const G = E.G, hd = E.head;
  if (!G || !hd || !(G.pps > 0)) return;
  const x = cv.getContext('2d');
  for (const b of playHole(G, hd)) x.clearRect(...b);
  E.was = { cv, k: (cv.clientWidth || cv.width) / cv.width }; stillCut(G, hd);
}
function stillCut(G, hd) {
  const { cv, k } = E.was;
  if (!cv.isConnected) { E.was = null; return; }
  const box = (x, y, w, h) => 'M' + x * k + ' ' + y * k + 'h' + w * k + 'v' + h * k + 'h' + -w * k + 'z';
  cv.style.clipPath = 'path(evenodd,"' + box(0, 0, cv.width, cv.height) + playHole(G, hd).map(b => box(...b)).join('') + '")';
}
async function openChoice(c, ready) { // (ready: the pipe's session of that part, open already — after a track's singer was swapped)
  const my = ++E.opening;
  if (!c) return false;
  if (E.askNum) winShut(E.el.ask); // ((1.1.5, wf-ui) … and Transpose, as Insert Lyrics below: asked of the part shown until now
  winShut(E.el.pop); // ((1.1.5, solid) Insert Lyrics was asked of the part shown until now: it stayed open over the next one, and its OK did nothing there (no notes chosen) — the phrase lost without a word
  let ses = null, t = null, pipe = false, why = '', sc = null;
  // ((1.1.5, solid) the user's "make switching between them all seamless": a singer's part is opened while another part
  // is edited — the one edited stays drawn (its frame, its label, its selection) and still (nothing of it is edited:
  // E.wait) until the new one is ready, then they change places at once. It used to go first: for as long as the
  // singer took to hand over its project the editor drew nothing of its own. (The pipe's open closes its last part
  // itself, its waiting change written in first.)
  const keep = !!c.target && !ready && E.on && !!E.session && !!E.part;
  if (keep) { if (E.lyric) lyricClose(true); if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); } E.wait++; ui(); } // ((1.1.5, wf-ui) ui: the toolbar grays meanwhile (stillNow)
  else closeSession(!!ready);
  try {
    if (c.target) {
      try { ses = ready || await PIPE().open(c.target.id, c.part.key); } finally { if (keep) E.wait = Math.max(0, E.wait - 1); }
      pipe = true;
      sc = E.H.getScore();
      if (!E.H.own) { // (a page without the editor's own score: the part of the page's score that shows this singer's part)
        if (!sc) throw new Error('no score');
        const i = sc.names.indexOf(c.part.name), j = (c.target.parts || []).findIndex(p => p.key === c.part.key);
        t = i >= 0 ? i : (c.target.parts || []).length === sc.names.length && j >= 0 ? j : 0;
      }
    } else {
      // ((1.1.5, solid round 2) the loaded score's part — opened on that score even while the editor's own score of every
      // track stands in for it (showAll): the roll goes on showing every track, this one in front. With no singer the
      // loaded score is the roll's again (it was so for every score's part: the singers' parts vanished from the roll)
      if (!showsAll() && E.H.getScore() && E.H.getScore().veOwn && E.H.back) E.H.back();
      sc = E.H.base ? E.H.base() : E.H.getScore();
      if (!sc) throw new Error('no score');
      t = c.t;
      const v = VE();
      let got = null;
      if (v && v.scoreSession) try { got = v.scoreSession({ part: t, score: sc }); } catch (e) { got = null; }
      ses = got && got.part ? got : P.standIn(P.partOfScore(sc, t));
    }
  } catch (e) { ses = null; why = e && typeof e.words === 'string' ? e.words : ''; }
  if (my !== E.opening || (keep && !E.on)) {
    // ((1.1.5, solid) another part was opened meanwhile — quick clicks: a singer's part that came AFTER it (a score's
    // part opens at once) was the pipe's open part with no one editing it, its singer still read every second; or the
    // editing ended meanwhile (Done))
    if (pipe && ses && !ready) { const p = PIPE(); try { if (p && p.session === ses && E.session !== ses && p.close) Promise.resolve(p.close()).catch(() => {}); } catch (e) {} }
    return false;
  }
  // ((1.1.5) the editing ended while the part was on its way (Done, the score gone…): it is not taken up — the editor,
  // off, held a session and the pipe kept the singer's part open for nobody)
  if (!E.on && !E.entering) { if (pipe && ses && !ready) { const p = PIPE(); try { if (p && p.close && (!('session' in p) || p.session === ses)) Promise.resolve(p.close()).catch(() => {}); } catch (e) {} } return false; }
  rollFade();
  if (keep) closeSession(true); // ((1.1.5, solid) the part shown until now lets go (the pipe closed it in its open)
  if (!ses || !ses.part) { say(why || "Couldn't open that part for editing", 4000); return false; }
  E.session = ses; E.part = ses.part; E.t = t; E.st = pipe ? null : t; E.baseDue = false; E.kind = ses.part.kind || (pipe ? '' : 'score'); E.pipe = pipe; E.choice = c.v; E.targetId = c.target ? c.target.id : null; E.track = c.track || null; E.need = false; E.partGone = null; // ((1.1.5) partGone: see the pipe's 'gone'; (solid round 2) st: a score's part's number in the loaded score — E.t is its place in the score shown
  E.song = pipe ? null : (E.H.base ? E.H.base() : E.H.getScore()) || sc; E.gone = null; // ((1.1.1, round 2) the song a score's part is of: another one loaded (or none) is seen — closeOut
  E.sel = new Set(); E.drag = null; E.score = sc;
  if (!E.on) { E.top = null; E.rowsWas = null; } // ((1.1.1, roll) another part while editing: the rows stay where they were (the user's "stay at the same scroll level"), the view too
  E.scale = scaleOf(c.v); // ((1.1.1, roll) Scale Mode: the part's own scale (Studio 2: each note group's)
  API.session = ses; API.part = ses.part;
  if (E.H.own && (pipe || showsAll())) { // ((studio) the editor's own score, with this part as the one edited — ((1.1.5, solid round 2) a score's part too, wherever there is a singer: every track shows)
    E.need = true;
    if (!flush()) { closeSession(); say("Couldn't show that part for editing", 4000); return false; }
  }
  E.onChange = ev => changed(ev);
  if (ses.on) ses.on('change', E.onChange);
  if (!ses.part.notes.length && E.tools.has('draw') && E.tool !== 'draw') { E.tool = 'draw'; emit('tool', 'draw'); hintAt(null); } // ((studio) nothing to select yet: the Draw tool)
  E.lost = null;
  try { E.order = choices().map(x => x.v); } catch (e) {} // ((1.1.1, round 2) the strip's order: where another part is looked for should this one go (closeOut)
  emit('part', ses.part);
  rpOpen(); // ((1.1.5, pitch) what it holds now: what its edits are held against; its rendered pitch asked for
  selTell();
  ui();
  return true;
}
/* (studio) Another part, while editing: the strip, a faint note. Where it can't be opened the one before is edited
   again — or the editing ends. */
async function switchTo(c) {
  if (!c || !E.on) return false;
  if (E.hold) { say(stillWhy(), 1600); return false; } // ((1.1.5, wf-ui) a chip, a row, a faint note clicked while the voice is being changed: said, not nothing
  // ((1.1.5, solid) another part asked for while one is still opening (quick clicks on the strip, the Arrangement, Go to
  // Track): it was dropped without a word — the part the user clicked LAST was not the one edited. Now the last one asked
  // wins: it is opened as soon as the one on its way is in.)
  if (E.switching) { E.want = c; return true; }
  if (c.v === E.choice && E.session) return true;
  E.switching = true;
  const was = E.choice;
  let ok = false;
  try {
    for (let k = 0; k < 600 && E.on && loadingNow() && (c.target || showsAll()); k++) await sleep(100); // ((1.1.15) the page takes no other score while files load: the part opens when they are in
    if (!E.on) return false;
    ok = await openChoice(c);
    if (!ok) {
      const back = choices().find(x => x.v === was);
      if (!back || !(await openChoice(back))) leave();
    }
  } finally { E.switching = false; }
  hintHere(); setTimeout(hintHere, 260); // ((1.1.15) the pointer stands still, what is under it is another part's now (and once more as the rows have come to rest)
  const w = E.want;
  E.want = null;
  if (w && E.on && w.v !== E.choice) { const now = choices().find(x => x.v === w.v); if (now) return switchTo(now); }
  return ok;
}
function closeSession(keepPipe) { // (keepPipe: the pipe's open part is another one already — not ours to close)
  // ((1.1.5, wf-fuzz) a drag still going on is given up first, as openChoice does for a singer's part (dropDrag: the notes
  // back, its step closed) — a score's part opens at once and came here with it open: the drag's step stayed open in the
  // part's session, and the next edit there went into it (Ctrl+Z took back both; fuzz9 seeds 1016, 1071)
  if (E.drag && E.session) { const d = E.drag; E.drag = null; dropDrag(d); }
  if (E.lyric) lyricClose(true);
  if (!E.pipe && E.baseDue && E.session && !liveNow()) try { flush(); } catch (e) {} // ((1.1.5, solid round 2) a score's change still on its way: into the loaded score first
  E.baseDue = false;
  const s = E.session;
  if (s && s.off && E.onChange) try { s.off('change', E.onChange); } catch (e) {}
  if (E.pipe && !keepPipe && PIPE() && PIPE().close) try { Promise.resolve(PIPE().close()).catch(() => {}); } catch (e) {}
  E.session = null; E.part = null; E.pipe = false; E.others = null; API.session = null; API.part = null;
}
/* Edit mode. c0: the part to start on (openOn) — none: the singer whose notes the score shows, else the first singer's
   part, else the score's main part. */
async function enter(c0) {
  if (E.on || !E.H || E.entering) return false;
  const list = choices();
  if (!list.length) { say('Nothing to edit yet: add a score or a vocal track', 2600); return false; }
  E.entering = true;
  let up = null;
  try {
    const sc = E.H.base ? E.H.base() : E.H.getScore(), mk = sc && sc.srcFile && sc.srcFile.mapFrom ? sc.srcFile.mapFrom : null;
    const main = sc ? list.find(c => c.t != null && c.t === sc.main) || null : null;
    const first = (c0 && list.find(c => c.v === c0.v)) || (mk && mk.track && list.find(c => c.track && c.track._name === mk.track)) || list.find(c => c.target) || main || list[0];
    if (!(await openChoice(first))) {
      const alt = main || list.find(c => c.t != null) || null;
      if (!alt || alt === first || !(await openChoice(alt))) { settle(); return false; }
    }
    // ((1.1.15) the user's "UI without tweens": the player turned into the editor within one frame. Its last picture stays
    // over the editor now and fades: MAPMotion.curtain (null: nothing may move, or not the Studio layout)
    const M = typeof window !== 'undefined' ? window.MAPMotion : null;
    up = M && M.curtain ? await M.curtain() : null;
    if (!E.session || !E.H) { if (up) up(); settle(); return false; } // (the part went meanwhile)
  } finally { E.entering = false; }
  if (E.H.showRoll) try { E.H.showRoll(); } catch (e) {}
  E.on = true; E.secs = null; E.status = ''; E.statusErr = false; E.away = false; E.gone = null; // ((1.1.1, round 2) away: the editor isn't on screen (place(null)) — its keys aren't taken
  E.vs = E.vsGoal = null; E.awWas = null; E.vfree = false; E.peek = null; E.vEm = ''; // ((1.1.1, roll) the view starts at bar 1, at the kept zoom (or bars 1 to 3 across): geoHook
  document.body.classList.add('ve-on');
  for (const p of E.panels) if (p.open) tell(p, true);
  buildBar();
  emit('mode', true);
  ui();
  hintAt(null); // ((1.1.15) the hints of the tool it opens with, before the mouse moves
  if (up) up();
  return true;
}
function leave() {
  if (!E.on) return;
  const d = E.drag;
  E.drag = null;
  if (d) { // ((1.1.1) a drag going on: given up — the roll shows the notes as they were — and its undo step closed; never onto a score that came from outside meanwhile)
    if (!E.H || E.H.getScore() !== E.score) { E.on = false; E.need = false; }
    dropDrag(d);
  }
  E.on = false; E.lanesOff = []; E.hold = 0; E.want = null; E.tstep = null; E.tredo = null; // ((1.1.5, solid) a part asked for meanwhile is not opened after all; a track deleted is not undone from outside the editor
  rpLeave(); // ((1.1.5, pitch) the rendered pitch kept, stale
  for (const p of E.panels) if (p.open) tell(p, false);
  // ((1.1.1, round 2) everything of the editor's goes with it — the voice list at the side, the right button's menu, a
  // question it asked, the ruler's preview — whatever ended the editing (Done, the last track removed, the score gone…)
  menuClose();
  winShut(E.el.ask); winShut(E.el.pop);
  try { const VPK = typeof window !== 'undefined' ? window.MAPVoicePicker : null; if (VPK && VPK.side && typeof VPK.close === 'function') VPK.close(); } catch (e) {}
  try { const LK = typeof window !== 'undefined' ? window.MAPTlqLook : null; if (LK && typeof LK.closeColor === 'function') LK.closeColor(); } catch (e) {} // (a track's color card)
  E.peek = null; E.hover = null; E.flash = null; E.lastEmpty = null; E.drew = null; E.gone = null; E.song = null;
  closeSession();
  settle(); // ((studio) the page's score again)
  if (typeof document !== 'undefined' && document.body) document.body.classList.remove('ve-on');
  emit('mode', false);
  ui();
  place(E.G && typeof performance !== 'undefined' && performance.now() - E.seen < 300 ? E.G : null); // ((1.1.1, round 2) the roll drawn just now: the Edit button there at once; not drawn any more (the score gone): nothing of the editor's shows
}
/* ---- (studio) a part opened from outside, a new part, a new vocal track, a voice being changed ---- */
/* Edit mode on a singer's part (New vocal track… calls this with the track it made: its plugin may still be loading —
   looked for up to 8 s). No targetId: a new, empty part of the score with no singer (a new score where there is none). */
async function openOn(targetId, partKey) {
  if (!E.H) return false;
  if (targetId == null) return partKey != null && /^score:\d+$/.test(String(partKey)) ? openScore(+String(partKey).slice(6)) : newPart(); // ((1.1.1, voice) openOn(null, 'score:<t>'): that part of the loaded score — Open in… → Open in Editor)
  let c = null;
  for (let k = 0; k < 40 && !c; k++) {
    const L = choices().filter(x => x.target && String(x.target.id) === String(targetId));
    c = (partKey != null && L.find(x => x.part.key === String(partKey))) || (partKey == null || k >= 10 ? L[0] : null) || null;
    if (!c) { if (k === 0) say('Opening the editor…', 9000); await sleep(200); } // (1.0.29, v7quiet: said while it is looked for)
  }
  if (!c) { say("Couldn't open that vocal track for editing", 4000); return false; }
  if (E.on) return c.v === E.choice && E.session && !E.switching ? true : switchTo(c); // ((1.1.5, solid) !E.switching: the part edited, asked for again while another is on its way, is the one wanted last)
  // (1.0.29, v7quiet) Edit mode may be on its way in or out for a moment (E.entering): waited for, up to 3 s, instead
  // of giving up without a word
  for (let k = 0; k < 15 && E.entering; k++) await sleep(200);
  if (E.on) return c.v === E.choice && E.session && !E.switching ? true : switchTo(c);
  return !!(await enter(c));
}
/* ((1.1.1) every "add a vocal track" button (the strip's, the Arrangement's +, Track → New Track, the app's Add track →
   New vocal track…) is this now — the user's "open an empty editor; no voice selected": an empty part, 'Untitled Track',
   in the editor; the Voice panel's Select a voice… makes it a singer's track (singPart). Where a singer's notes are the
   page's score (no part can be added beside them): the voice picker, as before. */
const UNTITLED_TRACK = 'Untitled Track';
async function newPart(o) { // (o.anchor: the button pressed — where the voice picker goes, when it is the picker)
  const H = E.H;
  // ((1.1.5, wf-ui) not while the part holds still (the strip's Vocal track, the Arrangement's +): a new part closed the
  // singer's part in the pipe in the middle of its change of voice
  if (E.on && stillNow()) { say(stillWhy(), 1600); return false; }
  if (E.on && loadingNow()) { say(LOAD_WHY, 2600); return false; }
  let sc = H.base ? H.base() : H.getScore(), t = -1;
  const nm = (o && o.name ? String(o.name) : '') || UNTITLED_TRACK; // ((1.1.15) audionotes.js: the new part named after its audio
  if (sc && (sc.lrcOnly || (sc.srcFile && sc.srcFile.mapFrom))) {
    const p = PIPE();
    if (p && p.newTrack && typeof window !== 'undefined' && window.MAPVoicePicker && window.MAPVoicePicker.open) return newVocal({ anchor: o && o.anchor });
    say('This score is a singer\'s: add a vocal track for another part', 4000); return false;
  }
  if (!sc) { if (!H.newScore || !H.newScore(nm)) { say("Couldn't make a new score", 3000); return false; } t = 0; }
  else if (H.addPart) { if (E.on && E.session && !E.pipe) flush(); if (H.getScore() && H.getScore().veOwn && H.back) { closeSession(); H.back(); } t = H.addPart(nm); }
  if (!(t >= 0)) { say("Couldn't add a part", 3000); return false; }
  if (E.tredo && E.tredo.made) E.tredo = null; // (that Redo is of the score without this part)
  const c = { v: 's:' + t, label: '', kind: 'score', t };
  if (!E.on) return !!(await enter(c));
  if (await openChoice(choices().find(x => x.v === c.v) || c)) return true;
  leave();
  return false;
}
/* ((1.1.15) Duplicate Track (the Arrangement's right-click menu, as Synthesizer V Studio 2 has it) of a vocal track or a
   score's part: dupWhy(c) → '' or why not; dupPart(c, name) → the new one's choice (it is the one being edited then), or
   null. A singer's: the pipe's copyPart (the same voice, its settings, notes, pitch); a score's part: a new part of the
   score with the same notes, words, pitch and parameters. */
function dupWhy(c) {
  if (!c || !E.H) return 'This track can\'t be duplicated here';
  if (E.on && stillNow()) return stillWhy();
  if (loadingNow()) return LOAD_WHY;
  if (c.target) { const p = PIPE(); return p && typeof p.copyPart === 'function' ? '' : 'This track can\'t be duplicated here'; }
  const sc = E.H.base ? E.H.base() : E.H.getScore();
  if (!sc || sc.lrcOnly || (sc.srcFile && sc.srcFile.mapFrom)) return 'These notes are a singer\'s: duplicate its track';
  return typeof E.H.addPart === 'function' ? '' : 'This track can\'t be duplicated here';
}
async function dupPart(c, name) {
  const why = dupWhy(c), nm = String(name || '') || UNTITLED_TRACK;
  if (why) { say(why, 3000); return null; }
  if (E.lyric) lyricClose(true);
  if (c.target) {
    let r = null;
    E.hold++; ui();
    say('Duplicating the track…', 30000);
    try { if (E.session && E.pipe) flush(); r = await PIPE().copyPart(c.target.id, c.part ? c.part.key : null, { name: nm }); }
    catch (e) { say(e && typeof e.words === 'string' ? e.words : 'Couldn\'t duplicate that track', 5000); return null; }
    finally { E.hold = Math.max(0, E.hold - 1); ui(); }
    const ok = await openOn(r.id, r.partKey == null ? undefined : r.partKey);
    say('Duplicated: ' + nm, 2600);
    return ok ? choices().find(x => x.v === E.choice) || null : null;
  }
  if (!E.on || E.choice !== c.v) { if (!(await openChoice(c))) { say('Couldn\'t open that part', 3000); return null; } }
  const f = scoreFrom(true);
  if (!f || !(await newPart({ name: nm }))) { say('Couldn\'t duplicate that track', 3000); return null; }
  for (let k = 0; k < 60 && !(E.on && E.session && E.part && !E.switching && !E.entering); k++) await sleep(100);
  if (!(E.on && E.session && E.part)) return null;
  const P0 = f.part, ops = [], line = (o, l) => { if (Array.isArray(l) && l.length) ops.push(Object.assign(o, { from: 0, to: l[l.length - 1][0] + 1, pts: l })); };
  if (P0.notes.length) ops.push({ t: 'add', notes: P0.notes });
  line({ t: 'pitch' }, P0.pitch);
  for (const id of Object.keys(P0.params || {})) if ((E.part.paramDefs || []).some(d => d && d.id === id)) line({ t: 'param', id }, P0.params[id]);
  E.fresh = { v: E.choice, was: c.v };
  if (ops.length) apply(ops, 'Duplicate Track'); else E.tstep = { made: 'Duplicate Track', label: nm };
  if (P0.mix && (P0.mix.vol || P0.mix.pan) && E.st != null) { try { HOST().partMixSet(E.st, { vol: +P0.mix.vol || 0, pan: +P0.mix.pan || 0 }); } catch (e) {} } // ((1.1.15) as loud and where it stands; not its M or S, as a singer's (vocalpipe.js copyPart)
  select([]);
  say('Duplicated: ' + nm, 2600);
  return choices().find(x => x.v === E.choice) || null;
}
/* ((1.1.15) audionotes.js, Extract Notes from Audio (Studio 2 Pro's Auto-Process → Audio Analysis): a NEW part named after
   the audio, with list's notes ([{ s, e (the song's seconds), p (key) }]) and the pitch line of runs ([[[seconds, key with
   a fraction]]]: each a stretch of the singing; a break between them) — ONE step ('Extract notes from audio'). The notes
   are as sung (on the song's tempo, not on the grid); each gets the Default lyrics. → how many notes went in (0: none). */
async function newPartFrom(name, list, runs) {
  if (!Array.isArray(list) || !list.length) return 0;
  const was = E.on ? E.choice : null;
  if (!(await newPart({ name: String(name || UNTITLED_TRACK) }))) return 0;
  for (let k = 0; k < 60 && !(E.on && E.session && E.part && !E.switching && !E.entering); k++) await sleep(100);
  if (!(E.on && E.session && E.part)) return 0;
  const word = String((E.side && E.side.prefs && E.side.prefs.defaultLyric) || 'la'), add = [];
  for (const n of list) { const on = Math.max(0, Math.round(tickOf(n.s))), off = Math.round(tickOf(n.e)); if (isFinite(on) && isFinite(off) && off > on) add.push({ on, dur: off - on, key: Math.round(n.p), lyric: typeof n.lyric === 'string' && n.lyric.trim() ? n.lyric.trim() : word }); } // ((1.1.15, audioai) a note's own word: typed or heard lyrics, '+' a word's next syllable, '-' held
  if (!add.length) return 0;
  add.sort((a, b) => a.on - b.on);
  for (let i = 0; i + 1 < add.length; i++) if (add[i].on + add[i].dur > add[i + 1].on) add[i].dur = Math.max(1, add[i + 1].on - add[i].on); // (never over the next one)
  const ops = [{ t: 'add', notes: add }], C = typeof window !== 'undefined' ? window.MAPVocalCurves : null;
  if (C && typeof C.pitchPoints === 'function' && typeof C.pitchEdit === 'function' && Array.isArray(runs) && runs.length) {
    const inner = [];
    for (const r of runs) {
      const ser = []; // (whole ticks, each once: a pitch point sits on a tick)
      for (const p of r) { const t = Math.round(tickOf(p[0])); if (isFinite(t) && isFinite(p[1]) && (!ser.length || t > ser[ser.length - 1][0])) ser.push([t, p[1]]); }
      if (ser.length < 2) continue;
      const pts = C.pitchPoints(add, ser, { radius: 1, tol: 15 }).filter(p => p && isFinite(p[0])); // (about four control points a note, within 9 cents of the singing: few enough to take away by hand)
      if (!pts.length) continue;
      const last = inner[inner.length - 1];
      if (last && pts[0][0] - last[0] >= 2) inner.push([Math.round((last[0] + pts[0][0]) / 2), null]); // (a break: no line over the silence between)
      for (const p of pts) if (!inner.length || p[0] > inner[inner.length - 1][0]) inner.push(p);
    }
    if (inner.length > 1) { const from = Math.max(0, inner[0][0] - 1), to = inner[inner.length - 1][0] + 1; ops.push({ t: 'pitch', from, to, pts: C.pitchEdit(E.part.pitch || [], from, to, inner) }); }
  }
  E.fresh = { v: E.choice, was };
  apply(ops, 'Extract notes from audio');
  select([]);
  // ((1.1.15) the pitch as control points, there to take away or move: the mode for them, and how
  if (ops.length > 1 && E.tools.has('pitchPoints')) { setTool('pitchPoints'); say('The pitch is in control points. Right Drag over them, or select them and press Delete, to remove them.', 9000); }
  ui();
  const n0 = E.part && E.part.notes[0]; if (n0) { try { reveal(n0); } catch (e) {} } // (a song may begin bars after the view's start: its first note in sight)
  return add.length;
}
/* (1.1.1, voice) Edit mode on part t of the loaded score (no singer: an imported file's) — Open in… → Open in Editor.
   The editing on already: that part. */
async function openScore(t) {
  if (!E.H) return false;
  const c = choices().find(x => !x.target && x.t === t);
  if (!c) { say("Couldn't open that part of the score for editing", 4000); return false; }
  if (E.on) return c.v === E.choice && E.session && !E.switching ? true : switchTo(c); // ((1.1.5, solid) as openOn)
  for (let k = 0; k < 15 && E.entering; k++) await sleep(200);
  if (E.on) return c.v === E.choice && E.session && !E.switching ? true : switchTo(c);
  return !!(await enter(c));
}
/* ---- (1.1.5, voicematch) a file's own voices and settings (v129-notes/briefs/voicematch.md, area 3) ----
   The user's "when you add a file and edit it, it gets the voices and the settings of each of the corresponding file type
   and it applies it to the editor, so you don't have to set each voice and settings manually".
   - The Edit button (editClick): a loaded score that is a singer program's own file (an .svp, a VOCALOID file, a .tssln)
     whose program is here goes into it WHOLE first — pluginui.js editFile: Open in…'s own way, every track, voice and
     setting of the file —, which opens the editor on its part itself and then asks about each voice the file names that
     isn't installed. Anything else, or where it could not: Edit mode as before (the score's part, no singer).
   - A voice picked for a score's part (newVocal({ part })): the picker lists the voices closest to the file's own singer
     of that part first (voicepicker.js open({ closest }): voicematch.js rank), and the part's voice settings as its file
     has them (fileFrom: a singer's own file, made into that singer's state in memory) go with the part to the pipe
     (MAPVocalPipe.newTrack's o.from), which sets the new voice's settings closest to them. */
/* the loaded score is a singer program's own file, untouched since it was loaded (no notes edited, no parts added or
   taken out, not the editor's own, not a singer's notes already): Edit may put it into its singer whole */
function fileOwn() {
  const H = E.H, sc = H ? (H.base ? H.base() : H.getScore()) : null;
  if (!sc || sc.lrcOnly || sc.edited || sc.veOwn || sc.veNew || (sc.srcFile && sc.srcFile.mapFrom) || (Array.isArray(sc.imp) && sc.imp.length) || Array.isArray(sc.srcFiles)) return false;
  return !!P.madeBy(String((sc.srcFile && sc.srcFile.name) || sc.fileName || ''));
}
/* the Edit button → Edit mode (true) or not. Pressed again while a file is on its way into its singer: said, nothing more */
async function editClick() {
  if (E.on || E.entering) return enter();
  if (E.filing) { say('Still opening the file in its singer…', 2600); return false; }
  const PU = typeof window !== 'undefined' ? window.MAPPluginUI : null;
  if (PU && typeof PU.editFile === 'function' && fileOwn()) {
    E.filing = true;
    let r = null;
    try { r = await PU.editFile(); } catch (e) { r = null; } finally { E.filing = false; }
    if (r && r.ok) return true; // (the editor is on the singer's part: editFile opened it)
    if (E.on) return true; // (it opened meanwhile, some other way)
    // (null: not for this file — no singer of it here; { ok: false }: it could not, and said why — the score's part as before)
  }
  return enter();
}
/* which file part t of the loaded score came from, and its number there → { file (the File), i } | null. The score's own
   parts are its file's (several .ust files: none — no singer's own); the parts Import tracks… added are their files', in
   the order scoreJoin put them (as index.html's partFile counts them). A score some part was taken out of keeps each
   part's first place as its color slot (index.html edDropPart: slot): its number in the file. */
function partSrc(sc, t) {
  if (!sc || !Array.isArray(sc.names) || !(t >= 0 && t < sc.names.length)) return null;
  const own = sc.ownN != null ? sc.ownN : sc.names.length;
  if (t < own) {
    const f = sc.srcFile && !Array.isArray(sc.srcFiles) && !sc.srcFile.mapFrom ? sc.srcFile : null, i = Array.isArray(sc.slot) && Number.isInteger(sc.slot[t]) ? sc.slot[t] : t;
    return f ? { file: f, i } : null;
  }
  let k = own;
  for (const m of Array.isArray(sc.imp) ? sc.imp : []) { const ps = m && Array.isArray(m.parts) ? m.parts : []; if (t < k + ps.length) return m.file ? { file: m.file, i: ps[t - k] } : null; k += ps.length; }
  return null;
}
/* the voice settings of part t as its file has them, where the file is a singer program's own (scorestate.js fileState:
   that singer's state of it, made in memory — no plugin; the singer's own adapter reads it) → { kind, voice, defs, vals }
   for MAPVocalPipe.newTrack's o.from — or null: another kind of file, none to read, no adapter (the new voice keeps its
   own settings, as before). voice: the adapter's, filled in from the catalog where it knows that voice (its modes,
   styles, languages). */
async function fileFrom(sc, t) {
  try {
    const W = typeof window !== 'undefined' ? window : {}, src = partSrc(sc, t), MS = W.MAPScoreState, F = W.MAPVocalFormats;
    if (!src || !src.file || typeof src.file.arrayBuffer !== 'function' || !P.madeBy(src.file.name) || !MS || typeof MS.fileState !== 'function' || !F) return null;
    const fs = MS.fileState({ name: String(src.file.name || ''), bytes: new Uint8Array(await src.file.arrayBuffer()) }, src.i), f = fs ? F[fs.kind] : null;
    if (!f || typeof f.voiceParamDefs !== 'function' || typeof f.voiceParams !== 'function') return null;
    let voice = null;
    try { voice = typeof f.voiceOf === 'function' ? f.voiceOf(fs.state, fs.partKey) : null; } catch (e) { voice = null; }
    if (voice && typeof voice === 'object') {
      const C = W.MAPVoiceCatalog, VPK = W.MAPVoicePicker, same = VPK && VPK.pure && typeof VPK.pure.same === 'function' ? VPK.pure.same : null;
      let full = null;
      try { full = C && typeof C.list === 'function' && same && voice.name ? ((await C.list()) || []).find(x => x && same(x, voice)) || null : null; } catch (e) { full = null; }
      voice = Object.assign({}, full || {}, voice, { engine: voice.engine || fs.kind });
    } else voice = null;
    const defs = f.voiceParamDefs(fs.state, fs.partKey, voice ? Object.assign({}, voice, { voice }) : undefined), vals = f.voiceParams(fs.state, fs.partKey);
    return Array.isArray(defs) && defs.length ? { kind: fs.kind, voice, defs, vals: vals && typeof vals === 'object' ? vals : {} } : null;
  } catch (e) { return null; }
}
/* the voice picker's words for a score's part whose file names its singer → { closest: that singer (the page's record:
   { key, label, eng, id, lang }), note } | {} (a MIDI, MusicXML … part names no voice: the list as ever) */
function closeOf(sc, t) {
  const rec = sc && Array.isArray(sc.singers) ? sc.singers[t] : null;
  if (!rec || typeof rec !== 'object' || !(rec.key || rec.id) || !String(rec.label || '').trim()) return {};
  return { closest: rec, note: 'Sung by ' + String(rec.label).trim() + ' in the file: the closest voices are first.' };
}
/* (1.1.1, voice) The voice picker in the editor is a popup at the side, beside the side column (voicepicker.js's side
   popup, as Synthesizer V Studio 2 drops its voice list from the Voice panel) — anchor: the button that opened it. */
function pickSide(anchor) { return E.on ? { anchor: anchor || null, column: E.el.side || null, bar: E.el.sideBar || null, area: E.el.layer || null } : null; }
/* ((1.1.15) the mixer values of a score's part (index.html partMix: { vol (dB), pan, mute, solo }), null: none here */
const partMixOf = t => { const H = HOST(); try { return typeof H.partMix === 'function' && typeof H.partMixSet === 'function' ? H.partMix(t) || null : null; } catch (e) { return null; } };
/* (1.1.1, voice) The part being edited is a score's (an imported file's: nothing sings it) → what a voice picked for it
   needs: { part: a copy of the part as it is now (its notes, words, timing, pitch, parameters), t, score, name (the
   track's: the score's name when the part is all of it, else the part's), whole: no other part of the score has notes }
   | null. now: the edits waiting are put in first. */
function scoreFrom(now) {
  if (!E.on || E.pipe || !E.session || !E.part || E.st == null || !E.H) return null; // ((1.1.5, solid round 2) st: its number in the loaded score — E.t is its place in the roll's score of every track
  const sc = E.H.base ? E.H.base() : E.H.getScore();
  if (!sc || sc.lrcOnly || sc.veOwn || !Array.isArray(sc.names) || !(E.st >= 0 && E.st < sc.names.length)) return null;
  if (sc.srcFile && sc.srcFile.mapFrom) return null; // (a singer's notes already)
  if (!now) return { t: E.st, score: sc };
  flush(); // (what is waiting goes in first: ((1.1.5, solid round 2) a score's change too)
  let part = null;
  try { part = JSON.parse(JSON.stringify(E.session.part, (k, v) => (k === 'src' ? undefined : v))); } catch (e) { part = null; } // (src: the page's own note — not the singer's)
  if (!part || !Array.isArray(part.notes)) return null;
  const sc2 = E.H.base ? E.H.base() : E.H.getScore(), t = E.st, whole = !(sc2.notes || []).some(n => n && n.t !== t);
  // ((1.1.15) its volume, pan, M and S as they are now (its row's controls): the part has those of the moment it was opened
  { const mx = partMixOf(t) || (Array.isArray(sc2.mix) ? sc2.mix[t] : null); if (mx && (mx.vol || mx.pan || mx.mute || mx.solo)) part.mix = Object.assign({}, mx); else delete part.mix; }
  const file = String(sc2.fileName || '').replace(/\.[a-z0-9]{1,6}$/i, '').trim();
  // ((1.1.5, hunt5) … the file's name only where the file WAS this one part: the last part left of several (the others given
  // voices or deleted) was named after the file ("a" for a.vsqx) while the parts before it kept their own names. Parts
  // taken out: the page's colour slots say so (index.html edDropPart: more slots than parts)
  const cut = Array.isArray(sc2.slot) && Number.isInteger(sc2.slotN) && sc2.slotN > sc2.names.length;
  return { part, t, score: sc2, whole, name: (whole && file && !sc2.veNew && !cut ? file : part.name) || 'Vocal' };
}
/* (1.1.1, voice) A voice picked for a score's part: THAT part becomes the voice's vocal track — its notes, words,
   timing, pitch and what has a counterpart (MAPVocalPipe.newTrack with the part: the format's fromParts) —, and the
   editor goes on with the same notes, sung. The score doesn't keep them twice: a score that was only this part is the
   singer's notes from then on (pluginui.js, as Open in… does it: the file stays with the track, removing the track
   gives it back); of a score of several parts this one is taken out (the page's dropPart). */
/* ((1.1.5) "imported tracks can work with all the singers": a part that came from a UTAU file keeps its voicebank's own
   names when Clean up UTAU lyrics is off ("a か", "かA4", "R") — only the sung word goes to a singer (the page's
   cleaner: MAPVocalHost.sungWord; which file a part came from: partFile). The rest — words over notes, several words
   in a note, rests, breaths — is the adapters' (MAPVocalEdit.translate, in every fromParts). */
function sungPart(f, v) {
  try {
    const H = E.H, file = H && typeof H.partFile === 'function' ? String(H.partFile(f.t) || '') : '';
    const by = P.madeBy(file);
    if (by) f.part.madeBy = by; // (a singer program's own file: its notes are that program's way already — translate leaves them for its own singer)
    // ((1.1.10) … but for a voice of the built-in OpenUtau engine a UTAU file's words stay as written, the voicebank's own
    // names and all ("a か", "かA4"): they are what OpenUtau sings — a .ust's too, UTAU's own way)
    if (v && v.engine === 'openutau' && /\.ustx?$/i.test(file)) { f.part.madeBy = 'openutau'; return; }
    if (!/\.ustx?$/i.test(file) || typeof H.sungWord !== 'function') return;
    for (const n of f.part.notes) { const w = H.sungWord(n.lyric); n.lyric = w == null ? 'R' : String(w); }
  } catch (e) {}
}
/* the singer program a score file is the own project file of ('' none: a MIDI, MusicXML, UTAU… file, anybody's) */
// ((1.1.10) a .ustx is OpenUtau's own project: the built-in OpenUtau engine takes it whole ('openutau'). Not a .ust — UTAU's, anybody's as before.)
P.madeBy = file => { const x = (/\.([a-z0-9]+)$/i.exec(String(file || '')) || [])[1]; const e = x ? x.toLowerCase() : ''; return e === 'svp' || e === 's5p' ? 'synthv' : e === 'vpr' || e === 'vprx' || e === 'vsqx' || e === 'vsq' ? 'vocaloid' : e === 'tssln' || e === 'tssprj' || e === 'tsmsln' || e === 'ccs' ? 'voisona' : e === 'ustx' ? 'openutau' : ''; };
/* what the translation did, in a few words for the status line ('' nothing worth saying) */
P.translatedWords = r => {
  if (!r) return '';
  const out = [], n = (k, one, many) => { if (r[k] > 0) out.push(r[k] + ' ' + (r[k] === 1 ? one : many)); };
  n('parted', 'word parted over its notes', 'words parted over their notes'); n('joined', 'word put together', 'words put together');
  n('cut', 'more note for a note of several words', 'more notes for notes of several words'); n('rests', 'rest left out', 'rests left out');
  n('stops', 'stop (“cl”) left out', 'stops (“cl”) left out'); n('typed', 'note\'s typed phonemes carried over', 'notes\' typed phonemes carried over'); // (1.1.5)
  n('stacked', 'stacked note left out', 'stacked notes left out'); n('breaths', 'breath note made a breath mark', 'breath notes made breath marks');
  n('phonemes', 'note of typed phonemes left as written', 'notes of typed phonemes left as written');
  return out.join(', ');
};
/* ===================== (1.1.15) a track gets its first voice, in its place =====================
   The user: "make setting a voice for the first time be quicker and not create a new track and delete the one without a
   voice, it looks like there is three tracks for a bit before returning to 2, i want it to just look like 2 tracks."
   It WAS that: the singer's plugin made a track of its own, loaded, and only then the score let go of the part. Now the
   row says the voice from the click on, and the singer's track is there with the notes in its project before its plugin is
   (o.here, called by vocalpipe.js the moment the singer is on its list). In THAT turn, with nothing in it that waits,
   everything changes hands at once: the part leaves the score (dropPart), its row, chip, place, color, volume, pan, M, S
   and what is chosen go over to the singer's part (MAPVocalArrange.rekey), and the editor goes on in it. Nothing is drawn
   in between, so there is never a row more or less. The plugin loads behind it.
     singPart  the click: → true, it sings · fvTake  that one turn · fvBack  the plugin could not be loaded: all of it back,
     in one turn too, with what was edited meanwhile · fvUndo / fvRedo  the step under the part's own undo steps.
   Slots, not numbers: a part's number in the score changes when another one goes. And a step is known by the part's own
   edit session, never by the part's key in its singer: VOCALOID numbers its tracks, and the number moves up when one before
   it goes (another part's notes went with the Undo then).
   While files are loading the page neither gives a part of the score away nor takes one back (loadingNow): both wait. */
const FVF = new Map(); // a part of the score (its slot) → the voice picked for it, until its singer is on the list
let fvSeq = 0;
const FVS = new Map(); // number → the step a part's first voice was (T: fvTake)
const FVR = new WeakMap(); // the edit session of a score's part whose voice was taken off by Undo → { T, deep }: its Redo
const fvNext = () => (E.on && !E.pipe && E.session && FVR.get(E.session)) || null;
const FVL = new Set(); // singers that go: in no list from that turn on (their ids are never used again)
const ARR = () => { const A = (typeof window !== 'undefined' && window.MAPVocalArrange) || null; return A && A.rekey && A.order ? A : { rekey() {}, order: () => [], redraw() {}, pure: A && A.pure }; }; // (no Arrangement: no rows to hand over)
const fvSlot = (sc, t) => { const A = ARR(); return A && A.pure && A.pure.slotOf ? A.pure.slotOf(sc, t) : t; };
const fvStep = () => { const S = E.on && E.pipe ? E.session : null, q = S ? [...FVS.values()].find(x => x.ses === S && x.track === E.track && String(x.id) === String(E.targetId)) || null : null; if (q) q.key1 = E.choice; return q && !(S.canUndo && S.canUndo()) ? q : null; }; // (by the part's own session: its key in the singer is another one once a part before it goes)
const fvKey = (c, sc) => (c.target ? String(c.v) : 's:' + fvSlot(sc, c.t));
const fvOrder = L => { const A = ARR(), O = A && A.order ? A.order() : null, sc = fvBase(); if (!O || !O.length) return L; const at = c => { const i = O.indexOf(fvKey(c, sc)); return i < 0 ? 1e6 : i; }; return L.map((c, i) => [at(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]); };
/* the place a part really got back in the score: a part made meanwhile may have its number (New Track, once none was left in the
   score). The step went on with the old number: its Redo gave the voice to that other track, whose notes left the song */
const fvHome = (T, t) => { const b = fvBase(); if (b && t >= 0) { T.slot = fvSlot(b, t); T.key0 = 's:' + T.slot; } };
/* the strip's chip of that row goes on as the chip of its new key */
const fvChip = (from, to) => { const box = E.el.parts; for (const x of box ? [...box.children] : []) if (x.dataset.v === from) x.dataset.v = to; };
const fvBase = () => (E.H.base ? E.H.base() : E.H.getScore());
/* the chosen notes, over a change that makes them anew: by their place in the part where it has as many, else by when they begin */
const fvSel = () => { const N = notes(), i = []; N.forEach((n, k) => { if (E.sel.has(n.id)) i.push(k); }); return { n: N.length, i, at: i.map(k => Math.round(secOf(N[k].on) * 1000)) }; };
function fvSelBack(k) {
  if (!k || !k.i.length) return;
  const N = notes(), next = new Set();
  if (N.length === k.n) k.i.forEach(i => next.add(N[i].id)); else { const at = new Set(k.at); for (const n of N) if (at.has(Math.round(secOf(n.on) * 1000))) next.add(n.id); }
  E.sel = next; selTell(); ui();
}
async function singPart(f, v, again) {
  const p = PIPE(), who = String(v.name || 'The voice'), A = ARR(), H = E.H;
  if (!p || !p.newTrack) return false;
  if (!H.dropPart) return false;
  if (FVF.has(fvSlot(fvBase(), f.t))) { say('Still busy with the last change: pick ' + who + ' again in a moment', 4000); return false; } // (picked twice before the first had its turn: a file is loading)
  if (E.lyric) lyricClose(true);
  const base0 = fvBase(), slot = fvSlot(base0, f.t), W = { slot, key0: 's:' + slot, name: String(base0.names[f.t] || 'Part ' + (f.t + 1)), who };
  { const c = { v: 's:' + f.t, t: f.t }, ed = typeof window !== 'undefined' && window.MAPStudioEditor; W.col = colorOf(c); if (ed && ed.enabled && ed.scoreAccent) W.col = ed.scoreAccent(W.col, f.t, base0); } // (the color it is SEEN in)
  const mark = Object.assign({ engine: v.engine }, v); // (this pick's own: a Redo of the same part may be on its way when an earlier one ends)
  FVF.set(slot, mark); if (A.redraw) A.redraw(); ui(); // (its row says who sings it from this frame on)
  W.ver = E.session && E.session.version ? E.session.version() : -1; W.ses = E.session;
  let still = false; // (the notes go as they are at this moment. Where the hand-over takes a while — a file is loading; the singer has to be asked first what it holds, seconds where it is still loading itself — the part holds still until it is in: a note moved meanwhile was lost, a track deleted came back twice)
  const hold = () => { if (still) return; still = true; if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); } if (E.lyric) lyricClose(true); E.hold++; ui(); };
  if (loadingNow()) hold();
  for (let k = 0; k < 600 && loadingNow(); k++) await sleep(100); // (a file is loading: the page gives no part of the score away until it is there)
  if (loadingNow()) { E.hold = Math.max(0, E.hold - 1); FVF.delete(slot); say(LOAD_WHY, 4000); ui(); return false; }
  if (f.part.notes.length > 300) await sleep(20); // (a long part: its row and the voice's name are drawn before the work begins)
  sungPart(f, v);
  let told = '';
  try { const ve = VE(); if (ve && typeof ve.translate === 'function' && v.engine) told = P.translatedWords(ve.translate(f.part, v.engine).report); } catch (e) { told = ''; }
  const o = Object.assign({ parts: [f.part], name: W.name, score: { t: f.t, whole: f.whole, score: f.score }, color: W.col }, f.part && f.part.mix ? { mix: f.part.mix } : null);
  { let from = null; try { from = await fileFrom(f.score, f.t); } catch (e) { from = null; } if (from) o.from = [from]; }
  if (again && again.project) o.project = again.project;
  let took = null, id = null, err = null, at = null, fell = false;
  o.here = q => { at = q; W.held = (o.out && +o.out.held) || 0; try { if (again && again.keep && p.unparkPart) { p.unparkPart(q.track, again.keep, q.partKey); again.keep = 0; } took = fvTake(f, v, q, W); if (took && again && again.rec) fvAgain(q.track, again.rec); } catch (e) { console.error(e); } };
  o.back = () => { if (took) { const T = took; took = null; fell = !!T.gone || !!T.waits; fvBack(T); } }; // (fell: it came back with another part whose singer it was to share — what went wrong is said once, in that one's words)
  o.slow = () => { if (!took) hold(); };
  try { id = await p.newTrack(v, o); } catch (e) { err = e || new Error('failed'); } finally { if (still) E.hold = Math.max(0, E.hold - 1); }
  // ((1.1.5) "when i change an imported track to have a voice, why does it duplicate it": a file that began to load in just that
  // moment - the page said no, the part is still in the score beside its singer: it goes as soon as the page lets it)
  if (!err && id != null) {
    if (!at) at = { id, partKey: o.out && o.out.partKey != null ? o.out.partKey : null, into: !!(o.out && o.out.into) };
    for (let k = 0, n = 0; k < 6000 && !took; k++) { if (!loadingNow()) { took = fvTake(f, v, at, W); if (took || ++n > 3) break; } await sleep(100); }
  }
  if (FVF.get(slot) === mark) FVF.delete(slot);
  if (err || id == null) { if (!fell && !(err && err.gone)) say(err && typeof err.words === 'string' ? err.words : "Couldn't make the vocal track", 5000); ui(); return false; } // (gone: its track was removed while it loaded, by whoever removed it)
  const left = o.out && +o.out.left ? +o.out.left : 0;
  if (Math.abs(left) >= 0.01 || told) say(who + ' sings these notes now' + (Math.abs(left) >= 0.01 ? ': it sings ' + Math.abs(left).toFixed(2) + ' s ' + (left > 0 ? 'earlier' : 'later') + ' than Sync → Score had them.' : '') + (told ? ' Written its way: ' + told + '.' : ''), 8000);
  return true;
}
/* Redo: the track as it was when it went - where it stands in the song, its speed, the effects after its singer */
function fvAgain(a, rec) {
  const h = HOST(), P2 = typeof window !== 'undefined' ? window.MAPPlugins : null, c = P2 && P2.chainOf ? P2.chainOf(a) : null, L = rec.keep && Array.isArray(rec.keep.plugins) ? rec.keep.plugins.slice(1) : [];
  if (h.trackPlace && rec.keep) h.trackPlace(a, rec.keep);
  if (c) for (const x of L) c.add(x.uid, { state: x.state }).then(it => { if (x.bypass && it && c.bypass) c.bypass(it, true); }).catch(() => {});
}
/* the turn in which the track becomes the singer's: called by the pipe once the singer is on its list; nothing in here waits */
function fvTake(f, v, q, W) {
  const H = E.H, A = ARR(), c = choices().find(x => x.target && String(x.target.id) === String(q.id) && (q.partKey == null || (x.part && String(x.part.key) === String(q.partKey))));
  const base = fvBase(), t = base && Array.isArray(base.names) && !(base.srcFile && base.srcFile.mapFrom) ? base.names.findIndex((_, k) => fvSlot(base, k) === W.slot) : -1; // (mapFrom: the score IS the singer's notes already)
  if (!c || t < 0 || !sameSong(base, f.score)) return null; // (another score is there meanwhile: its part of that number is not this one)
  const was = E.on ? E.choice : null, scoreEd = E.on && !E.pipe && !!E.session, mine = scoreEd && E.st === t, keep = mine ? fvSel() : null, scale = mine ? { ...E.scale } : E.scales.get(scaleKey('s:' + t)) || null;
  const late = mine && W.ses === E.session && E.session.version && E.session.version() !== W.ver ? JSON.parse(JSON.stringify(E.session.part, (k, x) => (k === 'src' ? undefined : x))) : null; // (edited since the click: a slow singer)
  if (scoreEd) flush(); // (its last change is in the score that is kept for the Undo)
  const before = fvBase(), n = before.names.length, keys = A.order(), whole = n < 2;
  // (another part of the score is being edited: its number may be another one now)
  const other = scoreEd && !mine ? fvSlot(before, E.st) : null;
  if (other != null) closeSession();
  if (!H.dropPart(t, whole)) return null; // (files are loading)
  const alone = !(Array.isArray(c.target.parts) && c.target.parts.length > 1);
  if (q.into || !alone) keepCol(c, W.col);
  else if (HOST().trackName && c.label !== W.name) HOST().trackName(c.track, W.name); // (a file of that name is there already: the track is still called what it was called)
  FVF.delete(W.slot);
  A.rekey(W.key0, c.v, keys, mine ? c.v : null);
  fvChip(W.key0, c.v);
  if (scale) E.scales.set(scaleKey(c.v), scale);
  const T = { seq: ++fvSeq, before, t, slot: W.slot, key0: W.key0, key1: c.v, id: q.id, partKey: q.partKey, into: !!q.into, track: c.track, name: W.name, col: W.col, who: W.who, voice: v, whole, was, held: W.held || 0, gen: H.gen ? H.gen() : 0 };
  FVS.set(T.seq, T);
  E.tstep = null; E.tredo = null; if (W.ses && typeof W.ses === 'object') FVR.delete(W.ses);
  if (mine) { E.sameRoll = true; openChoice(c).then(ok => { E.sameRoll = false; if (ok) { if (late) fvInto(late, W.held); fvSelBack(keep); T.ses = E.session; T.ver = E.session && E.session.version ? E.session.version() : -1; } }, () => { E.sameRoll = false; }); }
  else if (other != null) { const b = fvBase(), x = choices().find(y => !y.target && fvSlot(b, y.t) === other); if (x) openChoice(x); }
  else E.need = true;
  say(W.who + (f.part.notes.length ? ' sings these notes now' : ' sings this track now'), 2600);
  return T;
}
/* it could not be loaded: the track is what it was, in one turn, with what was edited meanwhile */
function fvBack(T0) {
  if (T0.gone || T0.waits) return;
  if (!T0.into) FVL.add(String(T0.id));
  const H = E.H, A = ARR(), at = slot => { const b = fvBase(), i = b && Array.isArray(b.names) ? b.names.findIndex((_, k) => fvSlot(b, k) === slot) : -1; return i < 0 ? null : choices().find(x => x.v === 's:' + i) || null; };
  // (a singer that never came: every part that had gone into it comes back, the last one first)
  const list = T0.into ? [T0] : [...FVS.values()].filter(x => x.id === T0.id).concat(FVS.has(T0.seq) ? [] : [T0]).sort((a, b) => b.seq - a.seq);
  const isOn = x => E.on && !!E.session && (x.ses === E.session || x.key1 === E.choice);
  if (H.gen && T0.gen !== H.gen()) { for (const x of list) { x.gone = true; FVS.delete(x.seq); } return; } // (another project is open: the part was the last one's)
  if (loadingNow()) { // (the page takes no part back while files load: as soon as they are in. The part being edited stays drawn, and still)
    const open = list.some(isOn);
    for (const x of list) x.waits = true;
    if (open) { E.wait++; E.waitWords = LOAD_WHY; }
    const look = setInterval(() => {
      if (loadingNow()) return;
      clearInterval(look);
      if (open) { E.wait = Math.max(0, E.wait - 1); E.waitWords = ''; }
      for (const x of list) x.waits = false;
      fvBack(T0);
    }, 100);
    return;
  }
  const on = list.find(isOn) || null, was = E.on && !on ? E.choice : null, keep = on ? fvSel() : null;
  // (edited since: also in a part that is not the open one now. Its own session has it)
  const asOf = s => JSON.parse(JSON.stringify(s.part, (k, x) => (k === 'src' ? undefined : x))), late = new Map();
  for (const T of list) { const s = T === on ? E.session : T.ses; if (s && s.part && T.ver != null && s.version && s.version() !== T.ver) late.set(T, asOf(s)); }
  const other = !on && E.on && !E.pipe && E.session ? fvSlot(fvBase(), E.st) : null; // (another part of the score is being edited: its number is another one again)
  if (other != null) flush();
  if (on || other != null) closeSession();
  E.tredo = null; // (a track to be deleted again by Redo: known by its number, which is another track's now)
  for (const T of list) {
    T.gone = true; FVS.delete(T.seq);
    const keys = A.order(); T.t1 = H.takePart(T.before, T.t); fvHome(T, T.t1);
    A.rekey(T.key1, T.key0, keys, null);
    fvChip(T.key1, T.key0);
  }
  for (const [T, P0] of late) if (T !== on) fvPut(at(T.slot), P0, -T.held);
  // (by its slot: a part that came back after it may stand before it)
  const c = on ? at(on.slot) : other != null ? at(other) : null;
  if (on) A.rekey(on.key0, on.key0, null, c ? c.v : null);
  if (!on && other == null) { E.need = true; if (was && !E.session) { const x = choices().find(y => y.v === was); if (x) openChoice(x); } return; }
  if (!c) { leave(); return; }
  E.sameRoll = true;
  openChoice(c).then(() => { E.sameRoll = false; if (on) { if (late.has(on)) fvInto(late.get(on), -on.held); fvSelBack(keep); } }, () => { E.sameRoll = false; });
}
/* the notes of a part of the score that is not open, put in place of its own (one step of its own history) */
function fvPut(c, P0, by) {
  const v = VE(), b = fvBase();
  if (!c || !v || !v.scoreSession || !b || !E.H.install) return;
  try { const S = v.scoreSession({ part: c.t, score: b }); if (S && S.part && S.score) { const ops = fvOps(S.part, P0, by); if (ops.length) { S.apply(ops, 'Edit'); E.H.install(S.score(), c.t); E.need = true; } } } catch (e) { console.error(e); }
}
/* what a part holds - notes, words, line, drawn lanes - put in place of the open part's own, as one step. Each has ticks of its
   own size (Synthesizer V's are 1470000 to one of the score's); by: seconds later than it has them (what Sync → Score put before
   it in its singer: whole bars at the first tempo) */
function fvInto(P0, by) { const ops = fvOps(E.part, P0, by); if (ops.length) apply(ops, 'Edit'); }
function fvOps(p, P0, by) {
  const tpq = q => (q.tpq > 0 ? q.tpq : 480), k = tpq(p) / tpq(P0), T = Array.isArray(P0.tempo) && P0.tempo[0] && P0.tempo[0].bpm > 0 ? P0.tempo[0].bpm : 120, D = Math.round((by || 0) * T / 60 * tpq(p));
  const x = q => Math.max(0, Math.round(q * k) + D), ops = [];
  const line = (o, l) => { if (Array.isArray(l) && l.length) { const pts = l.map(q => [x(q[0]), q[1]]); ops.push(Object.assign(o, { from: 0, to: pts[pts.length - 1][0] + 1, pts })); } };
  if (p.notes.length) ops.push({ t: 'del', ids: p.notes.map(n => n.id) });
  if (P0.notes.length) ops.push({ t: 'add', notes: P0.notes.map(n => { const on = x(n.on); return { ...n, on, dur: Math.max(1, x(n.on + n.dur) - on) }; }) });
  line({ t: 'pitch' }, P0.pitch);
  for (const d of Array.isArray(p.paramDefs) ? p.paramDefs : []) if (d && (Array.isArray(P0.paramDefs) ? P0.paramDefs : []).some(e => e && e.id === d.id && e.min === d.min && e.max === d.max)) line({ t: 'param', id: d.id }, P0.params && P0.params[d.id]);
  return ops;
}
/* Undo at the bottom of the part's own history: the track has no voice again, its singer goes aside with its project. One turn
   again: the part is back in the score in the turn its singer lets go of it */
async function fvUndo(T) {
  const p = PIPE(), H = E.H, A = ARR(), c = choices().find(x => x.v === T.key1);
  if (!c || E.fvBusy) return false;
  { const b = fvBase(); if (b && b.lrcOnly) { say('Take the lyrics file off first: this track is a part of the score again then', 4000); return false; } } // (lyrics alone have no parts to put it back beside)
  if (loadingNow()) { say(LOAD_WHY, 2600); return false; } // (the page takes no part back now: the step stays)
  const coming = !!(c.target.it && c.target.it._coming); // (its plugin is not there yet: nothing in it to wait for)
  E.fvBusy = true; E.wait++; E.waitWords = 'Taking the voice off…'; // (wait: the part stays drawn, and the slow tick does not take it for lost while the pipe has it aside)
  let held = true, t1 = -1;
  const slow = setTimeout(() => say(E.waitWords, 6000), 500); // (its singer takes its time to answer: said, not nothing)
  const free = () => { clearTimeout(slow); if (held) { held = false; E.wait = Math.max(0, E.wait - 1); E.waitWords = ''; } };
  const keep = fvSel(), nameNow = String(c.label || ''), colNow = colorOf(c);
  // (the turn: the part in the score again, its row, chip, color, volume, pan, M and S)
  const give = () => {
    FVS.delete(T.seq); E.tredo = null; // (this is what was undone last. The Redo of a track deleted before knew it by its number, which is another track's now)
    t1 = H.takePart(T.before, T.t); fvHome(T, t1);
    const h = HOST();
    try { if (T.mix && h.partMixSet) h.partMixSet(t1, T.mix); if (nameNow && nameNow !== T.name && h.partName) h.partName(t1, nameNow); if (HEX6.test(colNow) && colNow !== T.col && h.partColorSet) h.partColorSet(t1, colNow); } catch (e) {} // (its name and color of now too)
    A.rekey(T.key1, T.key0, T.order, 's:' + t1); fvChip(T.key1, T.key0);
  };
  const open = async () => { if (!E.on || !same()) return; const b = choices().find(x => x.v === 's:' + t1); E.sameRoll = true; try { if (b) await openChoice(b); } finally { E.sameRoll = false; } fvSelBack(keep); }; // (a part of the score opens in the turn it is asked in)
  const loaded = async () => { for (let k = 0; k < 6000 && loadingNow(); k++) await sleep(100); };
  const g0 = H.gen ? H.gen() : 0, same = () => !H.gen || H.gen() === g0; // (another project opened while its singer had not answered yet: the part was the last song's, and went into this one)
  try {
    if (!coming) try { if (p.settle) await p.settle(); } catch (e) {}
    if (!E.on || E.choice !== T.key1) return false;
    T.order = A.order();
    // (a singer that holds other parts too keeps its track: only this part's goes out of its project. It can hold others by
    // now although this part was its first — VOCALOID runs once —: what counts is what it holds NOW)
    const id = String(T.id), key = String(c.part.key);
    if (c.target.parts.length > 1) {
      try { const st = (window.MAPPluginUI.strips(c.track) || []).find(x => x && String(x.key) === key); T.mix = st ? { vol: +st.vol || 0, pan: +st.pan || 0, mute: !!st.mute, solo: !!st.solo } : null; } catch (e) { T.mix = null; }
      let r = null, others = [], done = null;
      const all = () => { give(); rowsGo({ rows: others.map(([was, now]) => ({ was: id, wasKey: was, id, key: now })) }); done = open(); }; // (the parts after it moved up)
      E.hold++;
      try { r = await p.dropPart(T.id, c.part.key, { turn: L => { others = L; if (same() && !loadingNow()) all(); } }); } catch (e) { r = null; } finally { E.hold = Math.max(0, E.hold - 1); }
      if (!r && !done) { say("Couldn't take the voice off", 3000); return false; }
      if (!done) { await loaded(); if (!same()) return false; all(); }
      T.keep = (r && r.keep) || 0;
      await done;
    } else {
      try { T.keep = p.parkPart ? await p.parkPart(T.id, c.part.key) : 0; } catch (e) { T.keep = 0; }
      const st = c.target.it && c.target.it.state;
      T.project = st ? { data: st.data, ara: st.ara || null } : null;
      await loaded();
      if (!same()) return false;
      closeSession(); T.mix = fvMix(c.track); T.rec = HOST().trackPark(c.track) || null;
      FVL.add(id);
      give();
      await open();
    }
    free();
    if (!same()) return false; // (nor is its Redo one of the song that is open now)
    if (E.on && !E.pipe && E.session && E.choice === 's:' + t1) FVR.set(E.session, { T, deep: 0 });
    say('“' + T.name + '” has no voice again', 2600);
    ui();
    return true;
  } finally { free(); E.fvBusy = false; }
}
/* A singer's rows go on as others (the pipe's 'row': a part has another program's singer; a track before it went, so its number is
   another one): row, chip, scale, what is chosen, and the step of its first voice, all in the turn it happens in */
function rowsGo(ev) {
  const A = ARR(), v = (id, key) => 'p:' + id + '\n' + key;
  if (ev.gone) { const g = v(ev.gone.id, ev.gone.key), x = 'x:' + ++fvSeq; A.rekey(g, x, A.order(), null); fvChip(g, x); if (E.tredo && E.tredo.v === g) E.tredo = null; }
  { const q = E.tredo && (ev.rows || []).find(r => v(r.was, r.wasKey) === E.tredo.v); if (q) E.tredo.v = v(q.id, q.key); } // (a track to be deleted again by Redo)
  for (const r of ev.rows || []) {
    const a = v(r.was, r.wasKey), b = v(r.id, r.key), mine = E.on && E.choice === a, s = E.scales.get(scaleKey(a));
    A.rekey(a, b, A.order(), mine ? b : null); fvChip(a, b);
    if (s) E.scales.set(scaleKey(b), s);
    if (mine) E.choice = b;
    for (const q of FVS.values()) if (q.key1 === a) q.key1 = b;
    if (r.was !== r.id && E.movCol && ev.moved) keepMoved({ id: r.id, partKey: r.key, moved: true }, E.movCol);
  }
  E.need = true;
}
const fvMix = tr => (tr && tr._gain !== undefined || tr && tr._vol != null ? { vol: tr._vol > 0 ? Math.max(-60, 20 * Math.log10(tr._vol)) : -60, pan: +tr._pan || 0, mute: !!tr._muted, solo: !!tr._solo } : null); // (the row's volume, pan, M and S of now: the part has them again)
/* Redo: the same way again, with the project and the history it had */
async function fvRedo(T) {
  const base = fvBase(), t = base ? base.names.findIndex((_, k) => fvSlot(base, k) === T.slot) : -1;
  if (t < 0) return false;
  const c = choices().find(x => x.v === 's:' + t); if (c && c.v !== E.choice) await openChoice(c);
  const f = scoreFrom(true); if (!f) return false;
  return singPart(f, T.voice, T);
}
/* (the strip's New vocal track…, the Voice panel's Select a voice…: the picker, then the pipe makes the track — and may
   open it here itself). (1.1.1, voice) o: { anchor: the button pressed (the side popup goes beside the side column, the
   button marked open meanwhile), part: true — a voice for the part being edited: a score's part is sung by it
   (singPart), no empty track is made } */
async function newVocal(o) {
  o = o && typeof o === 'object' && !o.target ? o : {}; // (a click event handed on by mistake is no option)
  const p = PIPE(), pick = typeof window !== 'undefined' ? window.MAPVoicePicker : null;
  if (!p || !p.newTrack || !pick || !pick.open) return false;
  if (E.on && stillNow()) { say(stillWhy(), 1600); return false; } // ((1.1.5, wf-ui) as newPart: not while the part holds still
  const mine = o.part ? scoreFrom(false) : null, a = o.anchor && o.anchor.setAttribute ? o.anchor : null;
  if (a) a.setAttribute('aria-expanded', 'true');
  let v = null;
  const early = vs => { const x = p.preload && vs.find(q => q.engine === 'vocaloid'); if (x) p.preload(x).catch(() => {}); }; // ((1.1.15) the app's own engine starts while the voice is being chosen
  try { v = await pick.open(Object.assign({ title: mine ? 'Select a voice' : 'New vocal track', side: pickSide(a), voicesIn: early }, mine ? closeOf(mine.score, mine.t) : null)); } catch (e) { v = null; } // ((1.1.5, voicematch) a score's part: the voices closest to its file's singer first
  if (a) a.setAttribute('aria-expanded', 'false');
  if (!v) return false;
  if (mine) { const f = scoreFrom(true); if (f) return singPart(f, v); say('That part changed meanwhile: pick its voice again', 3500); return false; }
  let id = null;
  const o2 = {}; // ((1.1.5) o2.out.partKey: the part it became — one more of a singer that runs once and was running already)
  const wasOn = E.on ? E.choice : null; let opened = null, made = null;
  o2.here = r => { made = r; opened = openOn(r.id, r.partKey); ui(); };
  o2.back = () => { if (!made) return; if (!made.into) FVL.add(String(made.id)); const c = wasOn && choices().find(x => x.v === wasOn); if (c) openChoice(c); else if (E.on) leave(); };
  try { id = await p.newTrack(v, o2); } catch (e) { say(e && typeof e.words === 'string' ? e.words : "Couldn't make the vocal track", 4000); return false; }
  if (opened) { const ok = await opened; if (ok) say('Draw its notes in the piano roll', 2600); return ok; }
  if (id == null) return false;
  say('Opening the editor…', 9000); // (1.0.29, v7quiet: the pipe may wait a few seconds for the new singer's project — vocalpipe.js WAIT.open)
  const ok = await openOn(id && typeof id === 'object' ? id.targetId || id.id : id, o2.out && o2.out.partKey != null ? o2.out.partKey : undefined);
  if (ok) say('Draw its notes in the piano roll', 2600);
  return ok;
}
/* A change of the track's voice is on its way (voicepanel.js: MAPVocalPipe.setVoice — with a voice of another singer
   the track's plugin is swapped, and the pipe's session with it): the editing holds still until it is done, then goes
   on with the same track's part — the session if it is still the pipe's, else that track's part opened anew. */
async function during(promise) {
  if (E.lyric) lyricClose(true); // ((1.1.5, wf-ui) a word being typed goes in first, as before another part opens: typed on into the hold it went to the part being let go
  E.hold++;
  ui(); // ((1.1.5, wf-ui) the toolbar's Undo / Redo gray at once (stillNow)
  let r, err = null;
  const c0 = E.on && E.H ? choices().find(x => x.v === E.choice) || null : null, col0 = c0 && c0.target ? colorOf(c0) : ''; // ((1.1.5, solid round 3) the part's color before: it keeps it
  E.movCol = col0; // ((1.1.15) … from the turn its row is the new singer's: rowsGo
  try { r = await promise; } catch (e) { err = e || new Error('failed'); } finally { E.movCol = ''; }
  E.hold = Math.max(0, E.hold - 1);
  if (E.on && !E.hold) await resync(r);
  if (err) throw err;
  if (col0 && r && typeof r === 'object' && (r.moved || r.swapped)) keepMoved(r, col0);
  return r;
}
/* ((1.1.5, solid round 3) a part given another program's voice keeps its color: out of a singer that holds several
   (moved) onto a track of its own — that track takes it —, or into a running one (VOCALOID7) — its own there */
function keepMoved(r, col) {
  const c = choices().find(x => x.target && String(x.target.id) === String(r.id) && x.part && String(x.part.key) === String(r.partKey)) || null;
  if (!c || colorOf(c) === col) return;
  const alone = !(Array.isArray(c.target.parts) && c.target.parts.length > 1);
  if (alone && r.moved && c.track && typeof E.H.trackColor === 'function') { try { E.H.trackColor(c.track, col); } catch (e) {} E.need = true; }
  else keepCol(c, col);
}
async function resync(r) {
  if (!E.on) return false;
  const p = PIPE();
  if (E.pipe && E.session && p && pipeOurs()) {
    // ((1.1.5, hunt3) the same session (the pipe keeps a part's session — its undo — when it opens it again): the part may
    // be at another place in its singer now (a track before it deleted: dropPart) — the strip's pick follows it
    if (E.targetId != null && E.session.part && E.session.part.key != null) E.choice = 'p:' + E.targetId + '\n' + E.session.part.key;
    E.part = API.part = E.session.part; E.need = true; flush(); emit('part', E.part); ui(); return true;
  }
  const tr = E.track, want = r && typeof r === 'object' ? r.targetId || r.id : typeof r === 'string' ? r : p && p.target ? p.target.id : null;
  const key = r && typeof r === 'object' && r.partKey != null ? String(r.partKey) : null;
  let gen = E.opening;
  for (let k = 0; k < 40 && E.on; k++) {
    if (E.opening !== gen) return false; // ((1.1.1, round 2) another part was opened meanwhile (closeOut: the track went): that one is edited now
    const L = choices(), mine = x => x.target && ((want != null && String(x.target.id) === String(want)) || (want == null && tr && x.track === tr));
    const c = (key != null && L.find(x => mine(x) && x.part.key === key)) || L.find(mine) || (tr && L.find(x => x.track === tr)) || null;
    if (c) { // (the session the pipe opened on the new singer is taken as it is; none: the part is opened)
      const ses = r && typeof r === 'object' && r.session && r.session.part && p && p.session === r.session && r.session.part.key === c.part.key ? r.session : null;
      if (await openChoice(c, ses)) return true;
      if (E.opening !== gen + 1) return false; // (ours was not the last one opened: that one is edited)
      gen = E.opening;
      break;
    }
    await sleep(200);
  }
  if (E.on && E.opening === gen) leave();
  return false;
}
/* ---- (1.1.5, solid) Delete Track — the user's "what you see in the editor is what is there": a track deleted is gone
   for real; nothing brings it back but Undo. c: a choice (the strip's chip, the Arrangement's row).
   - a score's part (an imported file's, a new "Untitled Track"…): taken out of the loaded score (the page's dropPart —
     its last part too: then there is no score), ONE step of the editor's undo while it is the last thing done (Ctrl+Z,
     the toolbar's Undo, Edit → Undo): the very score it came out of is put back (the page's put: its other parts'
     edits, the editor's undo of each, with it) and the part edited then is edited again. Deleted while edited: the part
     next to it in the list is edited.
   - a singer's track (its singer holds this part alone): the track goes with its singer, as the track list's × does
     it. That can't be undone (a plugin closed is not opened again as it was): asked first (sure). ((1.1.5, hunt8) Where
     the page can make the track again (index.html trackPark / trackUnpark: its file, settings, place, its plugins from
     their settings): not asked — Undo brings it back (parkUndo), its singer anew with the part as it was deleted.)
   - a part of a singer that holds several in ONE project (VOCALOID7's tracks, Synthesizer V's): ((1.1.5, solid round 2)
     its TRACK goes out of the singer's project — MAPVocalPipe.dropPart —, its strip with it (round 1: "delete this one
     in its own window"). Asked first: it can't be undone (the singer's project has no way back for it). The part edited
     on that singer goes on at its new place; the one deleted while edited: the one beside it (the pipe opens them).
     The singer's last part: as a track of its own (the track goes with its singer).
   - the last track there is: the editing ends with it — asked first too.
   delWhy(c) → '' (it can be), or the words why not · delSure(c) → asked first? · delTrack(c, sure) → done? */
/* ((1.1.15) the editor stays on the screen while files load. Notes are edited as ever; what needs the page to take another
   score or another list of tracks (it says no meanwhile) waits, or says so */
const LOAD_WHY = 'You can change the tracks once everything has loaded';
const loadingNow = () => { try { return !!(E.H && E.H.idle && !E.H.idle()); } catch (e) { return false; } };
function delWhy(c) {
  if (!E.H || !c) return 'Nothing to delete';
  if (loadingNow()) return LOAD_WHY;
  if (c.target) {
    const n = Array.isArray(c.target.parts) ? c.target.parts.length : 0;
    if (n > 1) return manyDrop(c) ? '' : (c.target.plugin || 'This singer') + ' keeps its tracks in one project: delete this one in its own window';
    if (!c.track || typeof HOST().trackRemove !== 'function') return 'This track can\'t be deleted here: remove it in the track list';
    return '';
  }
  const sc = E.H.base ? E.H.base() : E.H.getScore();
  if (!sc || sc.lrcOnly || !Array.isArray(sc.names) || !(c.t >= 0 && c.t < sc.names.length) || !E.H.dropPart) return 'This part can\'t be deleted here';
  return '';
}
const delSure = c => !!c && ((!!c.target && !(manyDrop(c) && manyUndo(c)) && !(!manyDrop(c) && canPark())) || (!c.target && !E.H.put) || choices().filter(x => x.v !== c.v).length === 0); // ((1.1.5, hunt7) one track of several that the pipe can put back: not asked — Undo brings it back ((1.1.5, hunt8) … and a singer's only part where the page can make its track again (canPark))
const canPark = () => { const H = HOST(); return typeof H.trackPark === 'function' && typeof H.trackUnpark === 'function'; }; // ((1.1.5, hunt8) index.html trackPark / trackUnpark
const manyUndo = c => { const p = PIPE(); try { return !!(p && typeof p.undropPart === 'function' && typeof p.canUndrop === 'function' && p.canUndrop(c.target.id)); } catch (e) { return false; } }; // ((1.1.5, hunt7)
const manyDrop = c => !!(c && c.target && c.part && Array.isArray(c.target.parts) && c.target.parts.length > 1 && PIPE() && typeof PIPE().dropPart === 'function'); // ((1.1.5, solid round 2) a part of a singer that holds several: the pipe takes its track out
async function delTrack(c, sure, to) { // (to: the choice edited then, where it is there)
  const why = delWhy(c);
  if (why) { say(why, 4000); return false; }
  if (delSure(c) && !sure) return false;
  if (E.hold || E.wait || E.switching || E.entering) { say('Still busy with the last change: delete it again in a moment', 3000); return false; }
  const label = String(c.label || 'the track'), was = E.choice, order = choices().map(x => x.v), mine = E.on && c.v === was;
  if (E.lyric) lyricClose(true);
  if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); }
  flush(); // (the edited part's last change is in the score first)
  const near = L => { const i = order.indexOf(c.v); for (let d = 1; i >= 0 && d < order.length; d++) { const x = L.find(y => y.v === order[i + d]) || L.find(y => y.v === order[i - d]); if (x) return x; } return L[0] || null; };
  const reopen = async () => { const back = choices().find(x => x.v === was); if (!back || !(await openChoice(back))) leave(); };
  if (manyDrop(c)) { const r = await dropOne(c, label, near, was); if (r !== 'last') return r; } // ((1.1.5, solid round 2) one track of several out of the singer's project ('last': it was its only one by now — the track goes, below)
  if (c.target) {
    if (mine) closeSession(); // (its change on its way goes in first; nothing edits it any more)
    // ((1.1.5, hunt8) round 7 #1: a singer's ONLY part (its track goes with its singer) can be undone where the page can make
    // the track again (index.html trackPark: its file, settings, place and its plugins as they are — its singer's project
    // with the last change in: the pipe waited for first); the last track there is still asked first (the editing ends)
    const park = canPark() && choices().some(x => x.v !== c.v), H = HOST();
    // ((1.1.5, park) … and the part's own session (its undo) goes aside with it (the pipe's parkPart): the Undo gives it back
    // to the track made again. The editing holds still meanwhile (its change goes in, the singer is read once more)
    let kept = 0;
    if (park) {
      const p = PIPE();
      E.hold++; E.holdWords = 'Deleting “' + label + '”…'; ui();
      try {
        try { if (p && typeof p.settle === 'function') await p.settle(); } catch (e) {}
        try { if (p && typeof p.parkPart === 'function') kept = (await p.parkPart(String(c.target.id), c.part ? c.part.key : null)) || 0; } catch (e) { kept = 0; }
      } finally { E.hold = Math.max(0, E.hold - 1); E.holdWords = ''; }
    }
    let ok = false, rec = null;
    try { if (park) { rec = H.trackPark(c.track) || null; ok = !!rec; } else ok = H.trackRemove(c.track) !== false; } catch (e) { ok = false; }
    if (!ok) { say('Couldn\'t delete “' + label + '”', 3000); if (mine) await reopen(); return false; }
    E.tstep = rec ? { park: rec, keep: kept, kind: c.target.kind, label, v: c.v, was } : null; E.tredo = null;
    if (mine && E.on) { E.gone = null; const next = near(choices()); if (!next || !(await openChoice(next))) leave(); }
    say('Deleted “' + label + '”' + (E.tstep ? '. Undo brings it back' : ''), E.tstep ? 3000 : 2600);
    ui();
    return true;
  }
  const before = E.H.base ? E.H.base() : E.H.getScore(), t = c.t, scoreEd = E.on && !E.pipe && !!E.session, edT = scoreEd ? E.st : null;
  if (scoreEd) closeSession(); // (its session is of the score as it was: the next one is of the score without the part)
  let ok = false;
  try { ok = !!E.H.dropPart(t, true); } catch (e) { ok = false; }
  if (!ok) { say('Couldn\'t delete “' + label + '”', 3000); if (scoreEd) await reopen(); return false; }
  E.gone = null; E.need = true; // ((1.1.5, solid round 2) the roll of every track: made again without it at once (a singer's part edited: not at the next tick)
  let next = null;
  if (mine) next = (to && choices().find(x => x.v === to)) || near(choices());
  else if (scoreEd && edT != null) next = choices().find(x => !x.target && x.t === (edT > t ? edT - 1 : edT)) || near(choices());
  if (E.on && (mine || scoreEd) && (!next || !(await openChoice(next)))) { leave(); say('Deleted “' + label + '”', 2600); return true; }
  E.tstep = E.on && E.H.put ? { before, label, v: c.v, was } : null; E.tredo = null;
  say('Deleted “' + label + '”' + (E.tstep ? '. Undo brings it back' : ''), 3000);
  ui();
  return true;
}
/* ((1.1.5, solid round 2) one part of a singer that holds several: its track out of the singer's project (the pipe's
   dropPart — its strip goes with it, the other parts' keys move up). The editing holds still meanwhile (E.hold: the
   pipe lets go of the part open on that singer and opens it again at its new place, or the one beside the part deleted);
   then it goes on there. → true / false, or 'last': the singer held only this part by now — its track goes, as one alone. */
async function dropOne(c, label, near, was) {
  const p = PIPE(), id = String(c.target.id), onIt = E.on && E.pipe && String(E.targetId) === id;
  if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); }
  if (E.lyric) lyricClose(true); // ((1.1.5, wf-ui) as during()
  E.hold++; E.holdWords = 'Deleting “' + label + '”…'; ui();
  let r = null, err = null;
  try { r = await p.dropPart(id, c.part.key); } catch (e) { err = e || new Error('failed'); }
  finally { E.hold = Math.max(0, E.hold - 1); E.holdWords = ''; }
  const back = async s => { // (the part edited on that singer: the session the pipe opened for it — else the one beside)
    if (!onIt || !E.on) return;
    if (s && s.part && (!('session' in p) || p.session === s)) { if (await resync({ id, partKey: s.part.key, session: s })) return; }
    const next = near(choices());
    if (!next || !(await openChoice(next))) leave();
  };
  if (err || !r) { say(err && typeof err.words === 'string' ? err.words : 'Couldn\'t delete “' + label + '”', 3500); await back('session' in p ? p.session : null); ui(); return false; }
  if (r.last) return 'last';
  E.tstep = null; E.tredo = null;
  if (onIt) await back(r.session || null); else E.need = true; // (another part edited: the roll is made again without it)
  // ((1.1.5, hunt7) the pipe kept what went (r.undo): Undo brings it back, as for a score's part — the last thing done
  if (E.on && r.undo && typeof p.undropPart === 'function') E.tstep = { sing: { id, undo: r.undo }, label, v: c.v, was };
  say('Deleted “' + label + '”' + (E.tstep ? '. Undo brings it back' : ''), E.tstep ? 3000 : 2600);
  ui();
  return true;
}
/* ((1.1.5, hunt7) … and its Undo: the pipe puts the track back at its place (undropPart — its session, its undo, its
   strip's values with it); the part edited then is edited again (one moved by it: at its place now) */
async function singUndo(s) {
  const p = PIPE(), id = String(s.sing.id), onIt = E.pipe && String(E.targetId) === id;
  E.tstep = null;
  if (E.lyric) lyricClose(true);
  if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); }
  if (!p || typeof p.undropPart !== 'function') { say('Couldn\'t bring “' + s.label + '” back', 3000); ui(); return false; }
  flush();
  E.hold++; E.holdWords = 'Bringing “' + s.label + '” back…'; ui();
  let r = null, err = null;
  try { r = await p.undropPart(id, s.sing.undo); } catch (e) { err = e || new Error('failed'); }
  finally { E.hold = Math.max(0, E.hold - 1); E.holdWords = ''; }
  if (!E.on) return !err && !!r;
  if (onIt) { const ss = 'session' in p ? p.session : null; if (ss && ss.part && p.target && String(p.target.id) === id) await resync({ id, partKey: ss.part.key, session: ss }); } // (the part open on that singer, opened again by the pipe at its place)
  E.need = true;
  if (err || !r) { say(err && typeof err.words === 'string' ? err.words : 'Couldn\'t bring “' + s.label + '” back', 3500); ui(); return false; }
  const back = choices().find(x => x.v === s.was) || choices().find(x => x.target && String(x.target.id) === String(r.id) && x.part.key === r.partKey) || null;
  const stale = onIt && !(E.session && 'session' in p && p.session === E.session); // (the part open on that singer was let go and not opened again by the pipe)
  if (back && (back.v !== E.choice || !E.session || stale)) { if (!(await openChoice(back))) leave(); }
  E.tredo = { v: (choices().find(x => x.target && String(x.target.id) === String(r.id) && x.part.key === r.partKey) || { v: s.v }).v, label: s.label };
  say('“' + s.label + '” is back', 2600);
  ui();
  return true;
}
/* ((1.1.5, hunt8) … a singer's ONLY part: the page makes its track again at its place (index.html trackUnpark — its plugins
   put back from their settings: its singer starts anew with its project as it was deleted; ((1.1.5, park) the part's own
   session — its undo history — kept aside by the pipe (parkPart) goes with the track made again: unparkPart, taken back
   when the part is opened there); the part is edited again once its singer reads (at most 10 s), else the one edited then */
async function parkUndo(s) {
  E.tstep = null;
  if (E.lyric) lyricClose(true);
  if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); }
  flush();
  const H = HOST();
  // ((1.1.5, park) a singer that runs only once on a computer (VOCALOID7) on another track since (a new vocal track for it):
  // a second one would not start ("another VOCALOID … is already running") — said, nothing made
  const f = s.kind ? FM()[s.kind] : null;
  if (f && f.once === true) {
    let other = false;
    try { const p = PIPE(); other = !!(p && typeof p.targets === 'function' && (p.targets() || []).some(t => t && t.kind === s.kind)); } catch (e) { other = false; }
    if (other) { say('Couldn\'t bring “' + s.label + '” back: ' + String(f.label || s.kind) + ' runs only once, and another track has it now', 4000); ui(); return false; }
  }
  E.hold++; E.holdWords = 'Bringing “' + s.label + '” back…'; ui();
  let a = null, c = null;
  try {
    try { a = typeof H.trackUnpark === 'function' ? await H.trackUnpark(s.park) : null; } catch (e) { a = null; }
    if (a && s.keep) { const p = PIPE(); try { if (p && typeof p.unparkPart === 'function') p.unparkPart(a, s.keep); } catch (e) {} } // ((1.1.5, park)
    for (let k = 0; a && k < 100 && !c; k++) { c = choices().find(x => x.target && x.track === a) || null; if (!c) await sleep(100); }
  } finally { E.hold = Math.max(0, E.hold - 1); E.holdWords = ''; }
  if (!E.on) return !!a;
  E.need = true;
  if (!a) { say('Couldn\'t bring “' + s.label + '” back', 3500); ui(); return false; }
  if (!c) { say('“' + s.label + '” is back: its singer is still starting', 3500); ui(); return true; }
  const back = s.was === s.v ? c : choices().find(x => x.v === s.was) || c;
  if (back.v !== E.choice || !E.session) { if (!(await openChoice(back))) leave(); }
  E.tredo = { v: c.v, label: s.label };
  say('“' + s.label + '” is back', 2600);
  ui();
  return true;
}
/* ((1.1.15) A TRACK MADE WITH ITS NOTES (Duplicate Track, Extract Notes from Audio) is one step: its Undo takes the track, not
   only the notes (an empty track stayed, and no more undos took it), and Redo brings it back with them. The step is known by
   its name: it is the first one of such a part's session. E.fresh: that part's choice, and the one edited before it. */
const MADE = new Set(['Duplicate Track', 'Extract notes from audio']);
const madeHere = () => { const s = E.session; return !!(E.on && !E.pipe && s && typeof s.undoLabel === 'function' && MADE.has(s.undoLabel()) && E.H.put && E.H.dropPart && choices().some(x => x.v !== E.choice)); };
async function madeUndo(words) {
  if (!E.on || E.hold || E.wait || E.switching || E.entering) return false;
  if (loadingNow()) { say(LOAD_WHY, 2600); return false; }
  const v = E.choice, c = choices().find(x => x.v === v), was = E.fresh && E.fresh.v === v ? E.fresh.was : null, what = words || E.session.undoLabel();
  if (!c || !(await delTrack(c, true, was))) return false;
  const s = E.tstep;
  E.tstep = null;
  E.tredo = s && s.before ? { made: s.before, v, was, words: what, label: c.label } : null;
  say('“' + c.label + '” is gone' + (E.tredo ? '. Redo brings it back' : ''), 3000);
  ui();
  return true;
}
async function madeRedo(r) {
  if (E.lyric) lyricClose(true);
  if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); }
  if (!E.pipe && E.session) closeSession(); // (its session is of the score without the part)
  // (a track renamed since keeps its new name; its volume, pan, M and S: the page's put sees to that. A track more or less: not the same score)
  const cur = E.H.base ? E.H.base() : null, sc = r.made, t = +String(r.v).slice(2);
  let ok = !!cur && Array.isArray(cur.names) && cur.names.length === sc.names.length - 1;
  if (ok) sc.names = sc.names.map((x, i) => (i === t ? x : cur.names[i > t ? i - 1 : i]));
  try { ok = ok && !!E.H.put(sc); } catch (e) { ok = false; }
  E.need = true;
  const back = (ok && choices().find(x => x.v === r.v)) || choices().find(x => x.v === r.was) || choices()[0] || null;
  if (back && !(await openChoice(back))) leave();
  if (!ok) { say('Couldn\'t bring “' + r.label + '” back', 3000); ui(); return false; }
  E.fresh = { v: r.v, was: r.was };
  if (!madeHere()) E.tstep = { made: r.words, label: r.label }; // (it had no notes: no step of its own)
  say('“' + r.label + '” is back', 2600);
  ui();
  return true;
}
async function trackUndo() {
  const s = E.tstep;
  if (!s || !E.on || E.hold || E.wait || E.switching) return false;
  if (loadingNow()) { say(LOAD_WHY, 2600); return false; } // (the step stays)
  if (s.made) { E.tstep = null; return madeUndo(s.made); } // ((1.1.15) a track duplicated with no notes in it
  if (s.sing) return singUndo(s); // ((1.1.5, hunt7) a singer's track
  if (s.park) return parkUndo(s); // ((1.1.5, hunt8) a singer's only part: its whole track
  if (!E.H.put) return false;
  E.tstep = null;
  if (E.lyric) lyricClose(true);
  if (E.drag) { const d = E.drag; E.drag = null; dropDrag(d); }
  if (!E.pipe && E.session) closeSession(); // (a score's part: its session is of the score without the part)
  // ((1.1.15) that one track, into the score as it is now (index.html edTakePart: the very score of before where nothing else
  // changed): a track whose voice failed meanwhile, or a new one, was not in the score of before and went with it)
  const num = v => { const m = /^s:(\d+)$/.exec(String(v)); return m ? +m[1] : -1; }, slots = [s.v, s.was].map(v => (num(v) >= 0 ? fvSlot(s.before, num(v)) : null));
  let ok = false;
  try { ok = E.H.takePart && num(s.v) >= 0 ? E.H.takePart(s.before, num(s.v)) >= 0 : !!E.H.put(s.before); } catch (e) { ok = false; }
  if (ok) { const b = fvBase(), at = (v, slot) => { const i = slot != null && b && Array.isArray(b.names) ? b.names.findIndex((_, k) => fvSlot(b, k) === slot) : -1; return i < 0 ? v : 's:' + i; }; [s.v, s.was] = [at(s.v, slots[0]), at(s.was, slots[1])]; } // (their numbers now)
  E.need = true; // ((1.1.5, solid round 2) the roll of every track: with it again at once
  const back = choices().find(x => x.v === s.was) || choices().find(x => x.v === s.v) || choices()[0] || null;
  if (back && (back.v !== E.choice || !E.session)) { if (!(await openChoice(back))) leave(); }
  if (!ok) { say('Couldn\'t bring “' + s.label + '” back', 3000); ui(); return false; }
  E.tredo = { v: s.v, label: s.label };
  say('“' + s.label + '” is back', 2600);
  ui();
  return true;
}
async function trackRedo() {
  const r = E.tredo, q = r ? null : fvNext();
  if (loadingNow()) { say(LOAD_WHY, 2600); return false; }
  if (q) { // (its plugin can't be loaded now: the part is what it was, and the Redo is still there)
    const S = E.session, v = S.version ? S.version() : 0;
    FVR.delete(S);
    const ok = await fvRedo(q.T);
    if (!ok && (S.version ? S.version() : 0) === v) { FVR.set(S, q); ui(); }
    return ok;
  }
  E.tredo = null;
  if (r && r.made) return madeRedo(r);
  const c = r && choices().find(x => x.v === r.v);
  if (!c) { ui(); return false; }
  return delTrack(c, true);
}
/* Delete Track as the user asks for it (the strip's chip, the Arrangement's row: their right-click menus): what can't be
   undone is asked first. → a promise: done? */
function askDel(c) {
  const why = delWhy(c);
  if (why) { say(why, 4000); return Promise.resolve(false); }
  if (!delSure(c)) return delTrack(c, false);
  const last = !choices().some(x => x.v !== c.v);
  return new Promise(res => {
    const words = manyDrop(c) ? 'It goes out of ' + String(c.target.plugin || 'the singer') + '\'s project, with its notes. ' : c.target ? 'The track goes with its singer and its notes. ' : ''; // ((1.1.5, solid round 2) one track of several
    sureOpen('Delete “' + String(c.label || 'the track') + '”?', words + (last ? 'It is the last track: the editing ends. ' : '') + 'This can\'t be undone.', 'Delete', () => { delTrack(c, true).then(res, () => res(false)); }, { label: 'Cancel', fn: () => res(false) }); // ((1.1.5, wf-ui) Cancel / Escape: false — the answer never came, and the Arrangement waited on it for ever
  });
}
function trackMenu(c, e) { const why = delWhy(c); menuOpen([{ label: 'Delete Track', on: !why, why, fn: () => { askDel(c); } }], e, null); }
/* A part's voice, as far as it is known without waiting: the pipe's word (MAPVocalPipe.voiceOf), else the format's
   (voiceOf(state, partKey)) — once a state. → { engine, name, raw … } | null.
   ((1.1.5, speed) ASKED ONCE A CHANGE OF ITS VOICE, NOT ONCE AN EDIT. The answer was kept with the state it was read
   from, so every edit — a new state — asked again for EVERY chip of the strip at the next ui() (several times an edit:
   every word of the pipe calls ui()), and each ask read the singer's whole project anew: on a big Studio 2 project of
   12 tracks in one plugin that was 12 reads of 16 MB — over a second — for every note moved, and drags stood still.
   Now each part's answer is kept (VC: by the part's choice, with its singer's item, the state and the voice count
   E.vgen it was asked at). A voice changes with a word of the pipe (on('track'): a voice picked, a swap, the singer's
   own window — E.vgen goes up: asked again at once, as before); a state that is only NEWER (an edit written, the
   plugin's own re-save) keeps the answer shown and is asked again in a quiet moment (voiceSoon: not while a drag goes
   on) — so what the chips show is always what the state says, a moment later at most, never stale for good.
   What is held against the state is the state OBJECT the answer was read from (tok.st), never its text on
   the way: two texts of a big project are told apart only by reading them through (16 MB each — a few ms a chip at
   every ui()). The text is compared only in the quiet moment, once a state read (voiceCheck: the host's read of an
   unchanged project is a new object with the same text).) */
const VC = new Map(); // choice v → { it, key, gen, tok, v, wait } — read by voiceOf / voiceCheck only; the voice objects are the pipe's (never changed here)
const VT = new WeakMap(); // a singer's item → tok { st, d, a }: the state its parts' voices were last asked from (shared by them)
let vcT = 0, vcFirst = 0;
const VC_CALM = 400, VC_MOST = 2000; // (ms with no new state before the strip's voices are asked again — at most VC_MOST after the first newer state seen, however often new ones come)
function voiceOf(c) {
  if (c && !c.target && c.first) return c.first;
  if (!c || !c.target) return null;
  const T = c.target, it = T.it && typeof T.it === 'object' ? T.it : null, key = c.part.key, st = it && it.state, e = VC.get(c.v);
  if (e && e.it === it && e.key === key && e.gen === E.vgen) {
    if (e.tok.st === st) return e.v;
    if (!e.wait) { voiceSoon(); return e.v; } // (another state: shown as it was, asked again in a moment)
  }
  return voiceAsk(c);
}
function voiceAsk(c) {
  const T = c.target, it = T.it && typeof T.it === 'object' ? T.it : null, key = c.part.key, st = it && it.state;
  let tok = it ? VT.get(it) : null;
  if (!tok || tok.st !== st) { tok = { st, d: st ? st.data : undefined, a: st ? st.ara || null : null }; if (it) VT.set(it, tok); }
  const e = { it, key, gen: E.vgen, tok, v: null, wait: null };
  VC.set(c.v, e);
  let v = null;
  const p = PIPE();
  try { if (p && p.voiceOf) { const x = p.voiceOf(T.id, key); if (x && typeof x.then === 'function') { e.wait = x; x.then(y => { if (VC.get(c.v) !== e) return; e.wait = null; if (y) { e.v = y; emit('voice'); ui(); } }, () => { if (VC.get(c.v) === e) e.wait = null; }); return null; } v = x || null; } } catch (er) { v = null; }
  if (!v) try { const f = FM()[T.kind]; if (f && f.voiceOf && st && st.data) v = f.voiceOf({ data: st.data, ara: st.ara || null }, key) || null; } catch (er) { v = null; }
  if (v && !v.engine) v = Object.assign({ engine: T.kind }, v);
  e.v = v;
  return v;
}
function voiceSoon() {
  const now = Date.now();
  if (vcT) clearTimeout(vcT); else vcFirst = now;
  vcT = setTimeout(voiceCheck, Math.max(0, Math.min(VC_CALM, vcFirst + VC_MOST - now)));
  if (vcT && typeof vcT.unref === 'function') vcT.unref();
}
/* the strip's voices whose state is another than when they were asked: the same text (the host read it again) → as
   they were; another text → asked again. Not while a note or a panel is dragged (then later); a voice that came out
   another one shows at once (the strip, the Arrangement, the panels) */
const voiceKey = v => (v ? [v.engine || '', v.id != null ? String(v.id) : '', v.name || '', v.picture ? 1 : 0].join('\u0001') : '');
function voiceCheck() {
  vcT = 0;
  if (!E.on || !E.H) { VC.clear(); return; }
  if (E.drag) { voiceSoon(); return; }
  let L = [];
  try { L = vocalParts(); } catch (er) { L = []; }
  const live = new Set(), moved = [], same = new Map(); // (same: a tok → its text is the state's now — read through once a check)
  for (const c of L) {
    live.add(c.v);
    const e = VC.get(c.v), it = c.target && c.target.it, st = it && it.state;
    if (!e || e.wait || e.gen !== E.vgen || e.it !== it || e.key !== c.part.key || e.tok.st === st) continue;
    const d = st ? st.data : undefined, a = st ? st.ara || null : null;
    if (!same.has(e.tok)) same.set(e.tok, e.tok.d === d && e.tok.a === a);
    if (same.get(e.tok)) { e.tok.st = st; e.tok.d = d; continue; } // (the same text: every part of that state is fresh again)
    const was = voiceKey(e.v), v = voiceAsk(c);
    if (voiceKey(v) !== was) moved.push(c.v);
  }
  for (const k of [...VC.keys()]) if (!live.has(k)) VC.delete(k); // (parts gone: their singers' items let go)
  if (moved.length) { emit('voice', { why: 'state', choices: moved }); ui(); }
}
/* A voice's picture (MAPVoiceCatalog.picture): null until it is there — 'voice' is told when it came. */
function voicePic(v) {
  const C = CAT();
  if (!v || !C || !C.picture) return null;
  const k = (v.engine || '') + '\n' + (v.id != null ? v.id : v.name || '');
  if (E.pics.has(k)) { const had = E.pics.get(k); if (had || !E.picMiss || !(E.picMiss.get(k) < Date.now())) return had; } // ((1.1.15) a miss: asked again after a while)
  E.pics.set(k, null);
  (async () => {
    try {
      // ((1.1.15) the user's "the icons for singers dont show now": a singer's own voice (a VOCALOID7 track's: its compID
      // as id) comes with an id but no catalog KEY, and picture() asks by key — it was looked up in the list only when it
      // had no id, so VOCALOID7 singers never had a picture. Now any voice without a key is found in the list: by engine
      // and id, then engine and name, then name)
      let full = v;
      if (!v.key && C.list) {
        const L = (await C.list()) || [], id = v.id != null ? String(v.id) : null;
        full = (id && L.find(x => x && x.engine === v.engine && String(x.id) === id)) || L.find(x => x && x.engine === v.engine && x.name === v.name) || (id && L.find(x => x && String(x.id) === id)) || L.find(x => x && x.name === v.name) || v;
      }
      const miss = () => { (E.picMiss || (E.picMiss = new Map())).set(k, Date.now() + 15000); };
      if (full.picture === false) { miss(); return; }
      const url = await C.picture(full);
      if (url && typeof url === 'string') { E.pics.set(k, url); emit('voice'); ui(); } else miss();
    } catch (e) { (E.picMiss || (E.picMiss = new Map())).set(k, Date.now() + 15000); }
  })();
  return null;
}
const engineName = kind => P.ENGINES[kind] || (FM()[kind] && FM()[kind].label) || String(kind || '');
function saveScore() {
  // ((1.1.5, wf-ui) the LOADED score (E.H.base): while the roll shows every track the page's score is the editor's own of
  // them all ("Vocal tracks") — the file was named after it, and a MIDI of it had the singers' parts in. Its last change in first
  if (E.on && !E.pipe && E.session) flush();
  const sc = (E.H.base ? E.H.base() : null) || E.H.getScore(), v = VE();
  if (!sc) return;
  const base = String(sc.fileName || 'score').replace(/\.[a-z0-9]+$/i, '');
  if (v && v.exportSVP && v.scoreParts && E.session && !E.session.standIn) { // (vocaledit.js: every part as it is now, as a Synthesizer V project)
    try {
      const text = v.exportSVP(v.scoreParts(sc), { name: base, mix: Array.isArray(sc.mix) ? sc.mix : null }); // ((1.1.5) mix: the parts' mixer values go into the file too
      if (text) { E.H.saveBlob(new Blob([text], { type: 'application/json' }), base + ' (edited).svp'); E.session.dirty = false; say('Saved as a Synthesizer V project', 3000); ui(); return; }
    } catch (e) {}
  }
  try {
    const name = base + ' (edited).mid';
    E.H.saveBlob(new Blob([P.midiOf(sc)], { type: 'audio/midi' }), name);
    if (E.session) E.session.dirty = false;
    say('Saved as a MIDI file, with its lyrics', 3000);
    ui();
  } catch (e) { say("Couldn't save the score"); }
}

/* ---- the button, the toolbar and the layer on the page ---- */
const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
function mk(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }
const keyTitle = d => d.title || ((d.label || d.id) + (d.keyAlt ? ' (Alt+' + d.keyAlt + ')' : d.key ? ' (' + String(d.key).toUpperCase() + ')' : ''));
const shortOf = (T, name) => { const S = API.shortcuts, k = (S && (S[T.id] || S[name])) || (T.keyAlt ? 'Alt+' + T.keyAlt : T.key ? String(T.key).toUpperCase() : ''); return name + (k ? ' (' + k + ')' : ''); }; // ((1.0.29, sv2 look) "Note Editing Mode (Alt+1)": helper svin's table of shortcuts where it is there)
function btn(cls, label, icon, title, fn) {
  const b = mk('button', 've-b ' + (cls || ''));
  b.type = 'button'; b.title = title || label; b.setAttribute('aria-label', title || label);
  b.innerHTML = icon ? (/^\s*<svg/i.test(icon) ? icon : svg(icon)) : '';
  if (!icon || cls.includes('ve-text')) b.appendChild(mk('span', '', label));
  b.addEventListener('click', e => { e.stopPropagation(); fn(e); if (e && e.detail) b.blur(); });
  return b;
}
function build() {
  const app = E.H.app, st = mk('style');
  st.textContent = [
    '#veEdit{position:fixed;left:0;top:0;z-index:2;display:none;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:14px;font-size:.78rem;background:color-mix(in srgb,var(--surface) 82%,transparent);border:1px solid var(--line);color:var(--fg);cursor:pointer;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);opacity:.78;transition:opacity .15s,border-color .15s}',
    '#veEdit span{max-width:40px;overflow:hidden;white-space:nowrap;transition:max-width .22s cubic-bezier(.2,.7,.2,1),margin .22s cubic-bezier(.2,.7,.2,1),opacity .22s cubic-bezier(.2,.7,.2,1)}',
    '#veEdit.ve-small{padding:0 5px}#veEdit.ve-small span{max-width:0;margin-left:-6px;opacity:0}',
    '#veEdit:hover,#veEdit:focus-visible{opacity:1;border-color:var(--accent)}',
    '#veEdit svg,.ve-b svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}',
    '#veLayer{position:fixed;left:0;top:0;z-index:1;display:none;touch-action:none;-webkit-user-select:none;user-select:none;overflow:hidden}',
    // ((1.1.1, round 4) Edit mode in the app's own look — "change the design of the editor to more match the overall
    // design of the rest of the app, but keep the layout and buttons the same": the toolbar, the part strip, the lyric
    // box and the Lyrics… box take the page's theme colors (--sv-* are named after what they were: Studio 2's dark
    // grays), its 6 px corners, its borders, its blue for what is lit — in its dark theme and its light one)
    '#veBar,#veStrip,#vePop,.ve-lyric{--sv-bg:var(--bg);--sv-bar:var(--bg);--sv-box:var(--surface);--sv-box2:color-mix(in srgb,var(--fg) 9%,var(--surface));--sv-seg:var(--surface);--sv-on:color-mix(in srgb,var(--accent) 22%,var(--surface));--sv-line:var(--line);--sv-fg:var(--fg);--sv-mut:var(--muted);--sv-acc:var(--accent)}',
    '#veBar{position:fixed;left:0;top:0;z-index:3;display:none;align-items:center;gap:6px;height:' + TB_H + 'px;padding:0 10px;box-sizing:border-box;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;white-space:nowrap;font:500 12.5px/1 system-ui,sans-serif;color:var(--sv-fg);background:var(--sv-bar);border-bottom:1px solid var(--sv-line);-webkit-user-select:none;user-select:none}',
    '#veBar::-webkit-scrollbar{display:none}',
    '#veBar .ve-cap{font-weight:700;font-size:11.5px;letter-spacing:.06em;color:var(--sv-fg);margin-right:6px;flex:none}',
    '#veBar .ve-b{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:30px;height:24px;padding:0 6px;border-radius:6px;border:1px solid transparent;background:none;color:var(--sv-fg);font:inherit;cursor:pointer;flex:none;box-sizing:border-box;transition:background .12s,border-color .12s,color .12s}',
    '#veBar .ve-b svg{width:18px;height:18px;stroke-width:1.5}',
    '#veBar .ve-b svg .f{fill:currentColor;stroke:none}',
    '#veBar .ve-b:hover{background:var(--sv-box2)}',
    '#veBar .ve-b:focus-visible,#veBar select:focus-visible{outline:2px solid var(--sv-acc);outline-offset:1px}',
    '#veBar .ve-b[aria-pressed="true"]{background:var(--sv-on);color:var(--sv-acc)}',
    '#veBar .ve-b:disabled{opacity:.35;cursor:default;background:none}',
    '#veBar .ve-seg{display:inline-flex;align-items:center;height:24px;border-radius:6px;background:var(--sv-seg);box-shadow:inset 0 0 0 1px var(--sv-line);overflow:hidden;flex:none;margin-right:8px}',
    '#veBar .ve-seg .ve-b{height:24px;min-width:32px;border-radius:0;border:0;color:var(--sv-mut)}',
    '#veBar .ve-seg .ve-b:hover{background:var(--sv-box2);color:var(--sv-fg)}',
    '#veBar .ve-seg .ve-b[aria-pressed="true"]{background:var(--sv-on);color:var(--sv-acc)}',
    '#veBar .ve-tog{background:var(--sv-box);border-color:var(--sv-line);color:var(--sv-mut)}',
    '#veBar .ve-tog:hover{border-color:var(--sv-acc)}',
    '#veBar .ve-tog[aria-pressed="true"]{background:var(--sv-on);border-color:color-mix(in srgb,var(--accent) 55%,var(--line));color:var(--sv-acc)}',
    '#veBar .ve-text{padding:0 9px}',
    '#veBar .ve-done{background:var(--sv-box);border-color:var(--sv-line);font-weight:600}',
    '#veBar .ve-done:hover{background:var(--sv-box);border-color:var(--sv-acc)}',
    '#veBar .ve-sep{width:1px;height:16px;margin:0 4px;background:var(--sv-line);flex:none}',
    '#veBar .ve-gap{width:8px;flex:none}',
    '#veBar .ve-grow{flex:1 1 auto;min-width:8px}',
    '#veBar .ve-line,#veBar .ve-more{display:none}', // ((1.1.15) the Studio layout's lines between the groups, and its More button (studio-tlq-look.css)
    '#veBar select{-webkit-appearance:none;appearance:none;height:24px;max-width:170px;margin:0;padding:0 24px 0 9px;border-radius:6px;border:1px solid var(--sv-line);font:inherit;color:var(--sv-fg);cursor:pointer;flex:none;background:var(--sv-box) url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 10 6\'%3E%3Cpath d=\'M1 1l4 4 4-4\' fill=\'none\' stroke=\'%238f8f8a\' stroke-width=\'1.4\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E") no-repeat right 8px center/9px 6px}',
    '#veBar select:hover{border-color:var(--sv-acc)}',
    '#veBar select option{background:var(--surface);color:var(--fg)}',
    '#veBar select.ve-join{border-radius:6px 0 0 6px;margin-right:-5px}#veBar select.ve-join+select{border-radius:0 6px 6px 0}',
    '#veBar label,#veBar .ve-lab{display:inline-flex;align-items:center;gap:8px;color:var(--sv-fg);flex:none}',
    '#veStrip{position:fixed;left:0;top:0;z-index:3;display:none;align-items:center;gap:8px;height:' + ST_H + 'px;padding:0 10px;box-sizing:border-box;font:500 12px/1 system-ui,sans-serif;color:var(--sv-fg);background:var(--sv-bg);border-bottom:1px solid var(--sv-line);-webkit-user-select:none;user-select:none;white-space:nowrap}',
    '#veParts{position:relative;display:flex;align-items:center;gap:6px;flex:0 1 auto;min-width:0;height:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}',
    '#veParts::-webkit-scrollbar{display:none}',
    '.ve-chip{display:inline-flex;align-items:center;gap:6px;height:24px;max-width:340px;padding:0 6px 0 4px;border-radius:6px;border:1px solid var(--sv-line);background:var(--sv-box);color:var(--sv-fg);cursor:pointer;flex:none;box-sizing:border-box;transition:background .12s,border-color .12s}',
    '.ve-chip:hover{border-color:var(--sv-acc)}',
    '.ve-chip:focus-visible,.ve-ms:focus-visible,.ve-add:focus-visible{outline:2px solid var(--sv-acc);outline-offset:1px}',
    '.ve-chip[aria-pressed="true"]{border-color:var(--sv-acc);background:var(--sv-on);color:var(--sv-fg)}',
    '.ve-chip b{font-weight:600;line-height:1.5;overflow:hidden;text-overflow:ellipsis}',
    '.ve-chip .ve-tr{color:var(--sv-mut);line-height:1.5;overflow:hidden;text-overflow:ellipsis}',
    '.ve-chip .ve-eng{font-size:10.5px;line-height:1;padding:3px 6px;border-radius:4px;background:color-mix(in srgb,var(--fg) 12%,transparent);flex:none}',
    '.ve-dot{width:4px;height:14px;border-radius:2px;margin-left:2px;flex:none}',
    '.ve-pic{width:18px;height:18px;border-radius:4px;object-fit:cover;flex:none;background:color-mix(in srgb,var(--fg) 10%,transparent)}',
    '.ve-ms{width:18px;height:18px;padding:0;border-radius:4px;border:1px solid var(--sv-line);background:var(--sv-box);color:var(--sv-mut);font:inherit;font-size:10px;font-weight:700;line-height:1;cursor:pointer;flex:none}',
    '.ve-ms[aria-pressed="true"]{background:#e53935;border-color:#e53935;color:#fff}',
    '.ve-ms.ve-solo[aria-pressed="true"]{background:#f6c343;border-color:#f6c343;color:#1a1a18}',
    // ((1.1.1, voice) "put the new vocal track button in a box so it looks like a button": a real one — (round 4) the
    // app's own button: its surface, its border (the accent's under the mouse), pressed down while held, lit while its
    // voice list is open, the accent's ring for the keyboard)
    '.ve-add{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 10px 0 7px;border-radius:6px;border:1px solid var(--sv-line);background:var(--sv-box);color:var(--sv-fg);transition:background .12s,border-color .12s;font:inherit;font-weight:600;line-height:1;cursor:pointer;flex:none;box-sizing:border-box;white-space:nowrap}',
    '.ve-add[hidden]{display:none}','.ve-add svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;flex:none}',
    '.ve-add:hover{border-color:var(--sv-acc)}',
    '.ve-add:active{background:var(--sv-box2);transform:translateY(1px)}',
    '.ve-add[aria-expanded="true"]{background:var(--sv-on);border-color:var(--sv-acc);color:var(--sv-acc)}',
    '.ve-add:disabled{opacity:.45;cursor:default;transform:none;background:var(--sv-box);border-color:var(--sv-line)}',
    '#veNote{flex:0 1 auto;min-width:0;padding:4px 8px;border-radius:6px;overflow:hidden;text-overflow:ellipsis;color:var(--fg);background:color-mix(in srgb,#d9a514 22%,var(--surface))}',
    '#veStatus{flex:none;margin-left:auto;max-width:46%;overflow:hidden;text-overflow:ellipsis;color:var(--sv-mut)}',
    '#veStatus.err{color:color-mix(in srgb,#e5484d 80%,var(--fg))}',
    // ((1.1.15) #vePop, #veAsk: dialogs; in the Studio layout they look as all the others do (studio-windows.css, studio-tlq-tools.css)
    'html:not(.studio) :is(#vePop,#veAsk){box-sizing:border-box}html:not(.studio) :is(#vePop,#veAsk)::backdrop{background:rgba(0,0,0,.5)}html:not(.studio) :is(#vePop,#veAsk) h3{margin:0;font-size:inherit}html:not(.studio) #vePop{width:min(360px,80vw)}',
    'html:not(.studio) #vePop{padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--line);color:var(--sv-fg);box-shadow:0 10px 30px rgba(0,0,0,.28);font:400 13px/1.35 system-ui,sans-serif}',
    'html:not(.studio) #vePop textarea{display:block;width:100%;height:84px;margin:8px 0;box-sizing:border-box;resize:vertical;font:inherit;color:var(--sv-fg);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 8px}',
    'html:not(.studio) #vePop .ve-row{display:flex;justify-content:flex-end;gap:8px}',
    'html:not(.studio) #vePop .ve-row button{height:26px;padding:0 12px;border-radius:6px;border:1px solid var(--line);background:var(--sv-box);color:var(--sv-fg);font:inherit;cursor:pointer}',
    'html:not(.studio) #vePop .ve-row button:hover{border-color:var(--sv-acc)}',
    'html:not(.studio) #vePop .ve-row button:last-child{background:var(--sv-acc);border-color:var(--sv-acc);color:var(--bg)}',
    'html:not(.studio) #vePop p{margin:0;color:var(--sv-mut)}',
    '.ve-lyric{position:absolute;left:0;top:0;box-sizing:border-box;margin:0;padding:0 5px;border-radius:4px;border:1px solid var(--accent);background:var(--surface);color:var(--fg);font:400 13px/1 system-ui,sans-serif;outline:none;box-shadow:0 1px 4px rgba(0,0,0,.3)}',
    '.ve-lyric::selection{background:color-mix(in srgb,var(--accent) 40%,transparent)}',
    '.ve-panel{position:absolute;left:0;top:0;pointer-events:none}.ve-panel>*{pointer-events:auto}',
  ].join('\n');
  document.head.appendChild(st);
  const edit = E.el.edit = mk('button'); edit.id = 'veEdit'; edit.type = 'button'; edit.title = 'Edit the vocals'; edit.setAttribute('aria-label', 'Edit the vocals');
  edit.innerHTML = svg(ICON.edit) + '<span>Edit</span>';
  edit.addEventListener('click', e => { e.stopPropagation(); if (e && e.detail) edit.blur(); editClick(); }); // ((1.1.5, voicematch) a singer's own file goes into its singer first: editClick
  const layer = E.el.layer = mk('div'); layer.id = 'veLayer';
  layer.addEventListener('pointerdown', down);
  layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', up);
  layer.addEventListener('pointercancel', up);
  layer.addEventListener('pointerleave', e => { E.peek = null; E.hbarHover = false; if (!E.drag) hoverPanel(null, e); }); // ((1.1.1, roll) and the playhead's preview goes
  layer.addEventListener('dblclick', dbl);
  layer.addEventListener('contextmenu', ctxMenu); // ((1.0.29, sv2 input) the right-click menus)
  layer.addEventListener('wheel', wheel, { passive: false });
  const bar = E.el.bar = mk('div'); bar.id = 'veBar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Edit the vocals');
  bar.addEventListener('wheel', e => { if (!e.ctrlKey) e.stopPropagation(); }, { passive: true });
  const pop = E.el.pop = winMake('vePop'); pop.setAttribute('aria-labelledby', 'vePopT');
  const ta = E.el.ta = mk('textarea'); ta.setAttribute('aria-label', 'The words for the selected notes'); ta.spellcheck = false;
  const hint = E.el.hint = mk('p');
  const row = mk('div', 've-row'), ok = E.el.lyrOk = mk('button', 've-ok', 'Put on the notes'), no = mk('button', '', 'Cancel');
  ok.type = no.type = 'button';
  // (1.0.29, sv2 input) Insert Lyrics' two options, as Studio 2 has them ((1.1.15) and a third: "Input Lyrics" was a window of its own for the same job)
  const optRow = mk('div', 've-opts'), opt = (id, label) => { const l = mk('label'), c = mk('input'); c.type = 'checkbox'; l.append(c, mk('span', '', label)); optRow.appendChild(l); E.el[id] = c; return c; };
  const oFill = opt('lyrFill', 'Pattern fill'), oChars = opt('lyrChars', 'Separate into characters'), oSkip = opt('lyrSkip', 'Skip held notes');
  oSkip.title = 'Notes with “-” hold the note before them: they stay as they are, and the words go on the others'; oSkip.addEventListener('change', lyricsHint);
  oFill.title = 'The words again from the first, until every selected note has one'; oChars.title = 'Every character on a note of its own';
  ok.onclick = () => {
    if (stillNow()) { say(stillWhy(), 1600); return; } // ((1.1.5, wf-ui) the part holds still: the box stays open, its words kept
    const all = E.sel.size, ns = lyricsGo(), ids = ns.map(n => n.id), words = oSkip.checked ? P.lyricsNoHolds(ta.value) : ta.value; winShut(pop);
    if (!E.session) return;
    if (!all) { say('Select the notes first', 2200); return; } // ((1.1.5, solid) the notes let go meanwhile (a click on an empty place): said, not nothing
    if (!ids.length) return;
    const L = P.lyricsFill(words, ns.length, { repeat: !!oFill.checked, chars: !!oChars.checked });
    if (L) { const ops = []; ns.forEach((n, i) => { if ((n.lyric || '') !== L[i]) ops.push({ t: 'set', id: n.id, f: { lyric: L[i] } }); }); if (ops.length) apply(ops, 'Lyrics'); }
    else {
      const R = typingNow(), how = R && R.join !== 'plus' ? { join: R.join, split: R.split } : null, v = VE();
      apply(Object.assign({ t: 'lyrics', ids, text: words }, how), 'Lyrics'); // ((1.1.5) a word over notes the singer's way: "hel-" "lo")
      // ((1.1.5, solid) a singer that sings one word a note: the words with no note left are left off, and said — as its
      // lyric box does (lyricClose); they had all gone onto the last note ("lo world")
      let left = 0;
      if (how) try { left = v && typeof v.lyricsFit === 'function' ? v.lyricsFit(words, ids.length, how).left : 0; } catch (e) { left = 0; }
      if (left) say(left + ' more had no note to go to', 3200);
    }
  };
  no.onclick = () => winShut(pop);
  ta.addEventListener('keydown', e => { if (!imeOn(e) && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!ok.disabled) ok.click(); } });
  const head = mk('h3', '', 'Insert lyrics'); head.id = 'vePopT';
  row.append(no, ok); pop.append(head, hint, ta, optRow, row);
  // (studio) the part strip, under the toolbar: the parts, then the note for a shared pattern and the status words
  const strip = E.el.strip = mk('div'); strip.id = 'veStrip'; strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'The vocal parts');
  const partsEl = E.el.parts = mk('div'); partsEl.id = 'veParts';
  partsEl.addEventListener('wheel', e => { if (!e.ctrlKey) e.stopPropagation(); }, { passive: true });
  // ((1.1.1, voice) a real button, a "+" drawn in it
  const add = E.el.add = mk('button', 've-add'); add.type = 'button'; add.title = 'New vocal track: an empty track with no voice yet. Draw its notes, then pick its voice in the Voice panel'; add.setAttribute('aria-label', add.title); add.hidden = true;
  add.innerHTML = svg('<path d="M12 5v14M5 12h14"/>'); add.appendChild(mk('span', '', 'Vocal track')); add.addEventListener('click', e => { e.stopPropagation(); if (e.detail) add.blur(); newPart({ anchor: add }); });
  const note = E.el.note = mk('span'); note.id = 'veNote'; note.hidden = true;
  const status = E.el.status = mk('span'); status.id = 'veStatus'; status.setAttribute('role', 'status');
  strip.append(partsEl, add, note, status);
  app.append(layer, edit, bar, pop, strip);
  for (const h of E.heads) headEl(h.def); // ((1.1.1, studio look) heads registered before the page started the editor
  sideBuild(app); // (1.0.29, side panels) the icon bar and the column
  inputBuild(app, layer); // (1.0.29, sv2 input) the status bar, the menus, the middle button
  buildBar();
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', walkTab, true);
  setInterval(tick, 400);
}
/* (1.0.29, sv2 input) What the input adds to the page: the status bar along the editor's bottom (#veHint), the
   right-click menu (#veMenu), the small question (#veAsk), their looks (a style of their own), and the middle
   button kept from the browser's own scrolling. */
function inputBuild(app, layer) {
  const st = mk('style');
  st.textContent = [
    '#veHint{position:fixed;left:0;top:0;z-index:3;display:none;align-items:center;gap:22px;height:' + SB_H + 'px;padding:0 10px;box-sizing:border-box;overflow:hidden;white-space:nowrap;font-size:.72rem;color:var(--muted);background:color-mix(in srgb,var(--surface) 94%,transparent);border-top:1px solid var(--line);-webkit-user-select:none;user-select:none;pointer-events:none}',
    '#veHint b{color:var(--fg);font-weight:700;flex:none}',
    '#veHint span{flex:none}',
    // (1.1.1, r4 render) rendering progress at the status bar's right end
    '#veRend{position:fixed;left:0;top:0;z-index:4;display:none;align-items:center;gap:8px;height:' + SB_H + 'px;padding:0 10px 0 14px;box-sizing:border-box;white-space:nowrap;font-size:.72rem;color:var(--fg);pointer-events:none;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--surface) 94%,transparent) 12px)}',
    '#veRend.on.at{display:flex}',
    '#veRend i{display:block;width:96px;height:4px;border-radius:2px;overflow:hidden;background:color-mix(in srgb,var(--fg) 16%,transparent)}',
    '#veRend u{display:block;height:100%;width:0;border-radius:2px;background:var(--accent);transition:width .18s linear;text-decoration:none}',
    // ((1.1.1, r5 look) Studio 2's floating "Rendering" pill: a gray box a step lighter than the ground, a thin ring with a lighter arc turning)
    '#vePill{position:fixed;left:0;top:0;z-index:4;display:none;align-items:center;gap:9px;height:26px;padding:0 14px 0 11px;box-sizing:border-box;border-radius:4px;white-space:nowrap;font:500 12px/1 system-ui,sans-serif;color:color-mix(in srgb,var(--fg) 80%,var(--muted));background:color-mix(in srgb,var(--fg) 13%,var(--surface));border:1px solid color-mix(in srgb,var(--fg) 24%,var(--surface));box-shadow:0 2px 8px rgba(0,0,0,.28);pointer-events:none;-webkit-user-select:none;user-select:none}',
    '#vePill i{display:block;width:14px;height:14px;box-sizing:border-box;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--fg) 30%,transparent);border-top-color:color-mix(in srgb,var(--fg) 82%,transparent);flex:none}',
    '#veMenu{position:fixed;left:0;top:0;z-index:13}',
    '.ve-menu{min-width:230px;padding:5px 0;border-radius:6px;background:var(--surface);border:1px solid var(--line);color:var(--fg);box-shadow:0 8px 24px rgba(0,0,0,.35);font-size:.76rem;-webkit-user-select:none;user-select:none}',
    '.ve-mi{position:relative;display:flex;align-items:center;gap:24px;height:26px;padding:0 12px;box-sizing:border-box;white-space:nowrap;cursor:default}',
    '.ve-mi>span{flex:1 1 auto}','.ve-ticks>.ve-mi{padding-left:32px}',
    '.ve-tick{position:absolute;left:11px;top:50%;width:14px;height:14px;margin-top:-7px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}',
    '.ve-mi kbd{font:inherit;font-size:.68rem;color:var(--muted);flex:none}',
    '.ve-mi>i{font-style:normal;color:var(--muted);flex:none}',
    '.ve-mi:hover,.ve-mi.ve-hi{background:color-mix(in srgb,var(--fg) 10%,transparent)}',
    '.ve-mi.off{color:var(--muted);opacity:.55}',
    '.ve-mi.off:hover{background:none}',
    '.ve-msep{height:1px;margin:5px 0;background:var(--line)}',
    '#veMenu.ve-keys .ve-mi:not(.ve-hi):not(.open):hover{background:none}',
    '.ve-sub{display:none;position:absolute;left:100%;top:-6px}', // (a long one scrolls: subFit)
    '.ve-sub.left{left:auto;right:100%}',
    '.ve-mi.open>.ve-sub{display:block}',
    'html:not(.studio) #veAsk{width:min(280px,80vw)}',
    'html:not(.studio) #veAsk{padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--line);color:var(--fg);box-shadow:0 10px 30px rgba(0,0,0,.28);font-size:.82rem}',
    'html:not(.studio) #veAsk p{margin:4px 0 8px;color:var(--muted)}',
    'html:not(.studio) #veAsk input{display:block;width:100%;height:28px;margin:0 0 10px;box-sizing:border-box;font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:0 8px}',
    'html:not(.studio) #veAsk .ve-row{display:flex;justify-content:flex-end;gap:8px}',
    '#vePop .ve-opts{display:flex;flex-wrap:wrap;gap:4px 16px}','html:not(.studio) #vePop .ve-opts{margin:0 0 10px}',
    '#vePop .ve-opts label{display:inline-flex;align-items:center;gap:6px}',
  ].join('\n');
  document.head.appendChild(st);
  const hint = E.el.hintBar = mk('div'); hint.id = 'veHint'; hint.setAttribute('role', 'status'); hint.setAttribute('aria-label', 'What the mouse does here');
  const menu = E.el.menu = mk('div', 've-menu'); menu.id = 'veMenu'; menu.hidden = true; menu.setAttribute('role', 'menu');
  menu.addEventListener('contextmenu', e => e.preventDefault());
  menu.addEventListener('pointerdown', e => e.stopPropagation());
  menu.addEventListener('pointermove', () => { if (E.menu && E.menu.hi) { E.menu.hi.classList.remove('ve-hi'); E.menu.hi = null; } menu.classList.remove('ve-keys'); }); // (the pointer marks the row again)
  const ask = E.el.ask = winMake('veAsk');
  app.append(hint, menu, ask);
  layer.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // (the middle button: no scrolling of the browser's own)
  layer.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
  layer.addEventListener('pointerleave', () => { E.ptr = null; if (!E.drag) hintAt(null); });
  // (once for each element the pointer comes to, not for each move)
  if (document.addEventListener) document.addEventListener('pointerover', e => { if (!E.on || E.drag || e.target === E.overEl) return; const was = E.over; E.overEl = e.target; hintOver(e.target); if (E.over === was) return; const M = window.MAPMotion, b = E.el.hintBar, said = b && b._sig; hintAt(null); if (b && b._sig !== said && M && M.live && M.live() && b.animate) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: M.ms.fade, easing: M.css.out }); }, { passive: true });
  if (document.addEventListener) {
    document.addEventListener('pointerdown', e => { E.pressShut = null; if (E.menu && !(E.el.menu.contains && E.el.menu.contains(e.target))) { const b = E.menu.from; if (b && b.contains(e.target)) E.pressShut = b; menuClose(); } }, true);
    if (typeof addEventListener === 'function') addEventListener('blur', () => menuClose());
    // ((1.1.15) the window has another size: what the menu belongs to is somewhere else now, and the menu itself may be out of it. (The player's own layout passes say "resize" too: those leave it open)
    const winIs = () => innerWidth + 'x' + innerHeight; let winWas = typeof innerWidth === 'number' ? winIs() : '';
    if (winWas && typeof addEventListener === 'function') addEventListener('resize', () => { const w = winIs(); if (w !== winWas) { winWas = w; menuClose(); } });
  }
  hintAt(null);
  rendBuild(app); // (1.1.1, r4 render)
}
/* Every frame: the status bar under the editor (CSS px), away with it. */
function inputPlace(on, G) {
  const h = E.el.hintBar;
  if (!h) return;
  if (on && E.head && !E.head.status) on = false; // (a roll too low: the look left no room for it)
  const v = on ? 'flex' : 'none';
  if (h._d !== v) { h._d = v; h.style.display = v; if (E.el.rend) E.el.rend.classList.toggle('at', !!on); }
  if (!E.on) { menuClose(); winShut(E.el.ask); } // (not while the roll merely isn't being drawn: a window in the background)
  if (!on) return;
  const r = G.r, x = Math.round(E.full.bx / r), w = Math.round(E.full.bw / r), y = Math.round(E.full.y1 / r - SB_H), t = 'translate(' + x + 'px,' + y + 'px)';
  if (h._t !== t) { h._t = t; h.style.transform = t; }
  if (h._w !== w) { h._w = w; h.style.width = w + 'px'; if (h._rend) hintRoom(true); }
  const rd = E.el.rend; // ((1.1.1, r4 render) the rendering progress: over the bar's right end)
  if (rd) { const rt = 'translate(' + (x + w) + 'px,' + y + 'px) translateX(-100%)'; if (rd._t !== rt) { rd._t = rt; rd.style.transform = rt; } }
}
/* The slow tick. Outside edit mode: nothing of the editor's stays up once the roll isn't drawn any more; (studio) with
   no score and only singers that have no notes yet, the empty roll. In edit mode: a singer whose track went, or whose
   session the pipe closed — the editing ends; another vocal track's notes changed — the roll shows them; the strip's M
   and S follow the tracks. */
function tick() {
  themeSync(); // ((1.1.1, round 4) the app's theme colors, should they have changed)
  if (E.el.edit && performance.now() - E.seen > 600) place(null);
  if (E.hold || E.entering || E.switching || E.wait) return;
  if (E.on) {
    if (E.pipe && !pipeOurs() && !goneWhy()) { const lost = { id: E.targetId, track: E.track, at: Date.now() }; leave(); E.lost = lost; return; } // (lost: should the pipe say its singer was swapped — a voice changed from the track's own panel —, the editing goes on there)
    if (closeOut()) return; // ((1.1.1, round 2) what was being edited is gone: another part, or the editing ends cleanly
    // ((1.1.1, round 2) a singer's part shows in the editor's own score: the page's score went from under it (the score
    // removed, Remove all files with the singers kept…) — it is made again, so the roll is drawn and the editor seen
    if (E.pipe && E.H.own && !E.drag && E.H.getScore() !== E.score) { E.need = true; flush(); }
    // ((1.1.5, solid round 2) the roll shows every track: made again when what it was made of changed — a singer's notes
    // (its own window), a track or a score's part come or gone, a part renamed, a color changed, the loaded score behind
    // it changed by another hand (Import tracks, a part taken out); the first singer came, or the last one went)
    if (!E.drag && E.session) {
      const all = showsAll();
      if (all !== !!E.made) E.need = true;
      else if (all) { let L = null; try { L = choices(); } catch (e) { L = null; } if (L && !madeSame(E.made, madeOf(L, E.H.base ? E.H.base() : null))) E.need = true; }
    }
    if (!E.gone) { try { E.order = choices().map(c => c.v); } catch (e) {} if (!E.pipe) { const sc = E.H.base ? E.H.base() : E.H.getScore(); if (sc && sameSong(E.song, sc)) E.song = sc; } } // (the strip's order now: where another part is looked for — closeOut)
    ui();
    return;
  }
  try { const cur = E.H.getScore(); if (!cur) blank(); else if (cur.veOwn && !blank() && E.H.back) E.H.back(); } catch (e) {}
}
/* ((1.1.1, round 2) The user: "the editor does not close out good when there are no more tracks". What is being edited
   can go while Edit mode is on: its singer's track removed (the Arrangement, the tracks list, the Plugins panel, Remove
   all files), its part deleted in the singer's own window, the score removed or another song loaded, a project closed
   or a new one made (the page and File → New end the editing themselves first). Then, as Studio 2 shows another track
   when the one shown is deleted: the part beside it in the strip is edited, where one is left — else the editing ends
   cleanly (leave(): every head, panel, popup and menu of the editor goes, the roll is the page's again, and the Edit
   button comes back as soon as there is something to edit). A song of its own (another file loaded) always ends it. It
   acts when it is seen again a moment later (a singer whose project reads as nothing for a moment, a plugin swapped by
   a voice change, are not taken for gone); a track gone is remembered (E.lost): should the pipe say it was swapped for
   another singer, the editing goes on there. */
const sameSong = (a, b) => a === b || (!!a && !!b && (a.srcFile || b.srcFile ? a.srcFile === b.srcFile : a.srcFiles || b.srcFiles ? a.srcFiles === b.srcFiles : String(a.fileName || '') === String(b.fileName || '')));
function goneWhy() { // → 'track' | 'part' | 'score' | 'song' | '' (still there)
  if (!E.on || !E.session || !E.H) return '';
  if (E.pipe) {
    const p = PIPE();
    let Ts = null;
    try { Ts = p && typeof p.targets === 'function' ? p.targets() || [] : null; } catch (e) { Ts = null; }
    if (!Ts) return ''; // (no word from the pipe: nothing is known gone)
    const T = Ts.find(x => x && String(x.id) === String(E.targetId));
    if (!T) return 'track';
    const k = String(E.choice || ''), key = k.slice(k.indexOf('\n') + 1);
    if (E.partGone && E.partGone === E.choice) return 'part'; // ((1.1.5) its track went, another one is at its key: the pipe said so)
    return Array.isArray(T.parts) && !T.parts.some(x => x && String(x.key) === key) ? 'part' : '';
  }
  let sc = null;
  try { sc = E.H.base ? E.H.base() : E.H.getScore(); } catch (e) { sc = null; }
  if (!sc) return 'score';
  if (E.song && !sameSong(E.song, sc)) return 'song';
  return E.st != null && !(E.st < (Array.isArray(sc.names) ? sc.names.length : 0)) ? 'part' : ''; // ((1.1.5, solid round 2) its number in the loaded score)
}
function closeOut() { // → true: it acted (another part is being opened, or the editing ended)
  const why = goneWhy(), now = Date.now();
  if (!why) { E.gone = null; return false; }
  if (!E.gone || E.gone.why !== why) { E.gone = { why, at: now }; return false; } // (seen once: once more first)
  if (now - E.gone.at < (why === 'part' ? 700 : 300)) return false;
  E.gone = null;
  const lost = E.pipe && why === 'track' ? { id: E.targetId, track: E.track, at: now } : null, was = E.choice, order = E.order || [];
  let list = [];
  try { list = why === 'song' ? [] : choices().filter(c => c.v !== was); } catch (e) { list = []; }
  const i = order.indexOf(was), near = L => { for (let d = 1; i >= 0 && d < order.length; d++) { const c = L.find(x => x.v === order[i + d]) || L.find(x => x.v === order[i - d]); if (c) return c; } return L[0] || null; }; // (the one after it in the strip, else the one before)
  const mine = why === 'part' && E.pipe ? list.filter(c => c.target && String(c.target.id) === String(E.targetId)) : [];
  const next = (mine.length ? near(mine) : null) || near(list); // (a part deleted: another part of the same singer first)
  if (!next) { leave(); E.lost = lost; return true; }
  E.lost = lost;
  switchTo(next).then(ok => {
    if (lost && (!E.lost || E.lost.at < lost.at)) E.lost = lost; // (after the part is open: opening one forgets what was lost)
    if (ok) say((why === 'track' ? 'That vocal track is gone' : why === 'score' ? 'The score is gone' : 'That part is gone') + ': editing “' + next.label + '”', 3000);
  }, () => {});
  return true;
}
function buildBar() {
  const bar = E.el.bar;
  if (!bar) return;
  bar.textContent = '';
  E.el.tools = new Map(); E.el.pans = new Map();
  // (1.0.29, sv2 look) laid out as Studio 2's piano roll toolbar: the four modes in one segmented group, the view
  // switches, Grid, the magnet, Scale — then what is ours (undo, Lyrics…, zoom, Save, Done)
  bar.appendChild(mk('span', 've-cap', 'PIANO ROLL'));
  const all = [...E.tools.values()].filter(T => T.bar !== false) /* ((tlq-tools) bar: false — a tool with no button */, isMode = T => T.group === 'mode' || MODES.includes(T.id), rank = T => { const i = MODES.indexOf(T.id); return i >= 0 ? i : 10 + (+T.keyAlt || 9); };
  const seg = mk('div', 've-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Editing mode');
  for (const T of all.filter(isMode).sort((a, b) => rank(a) - rank(b))) { const M = MODE_LOOK[T.id], b = btn('', M ? M[0] : T.label || T.id, M ? M[1] : T.icon || '', M ? shortOf(T, M[0]) : keyTitle(T), () => setTool(T.id)); b.setAttribute('data-ve-tool', T.id); E.el.tools.set(T.id, b); seg.appendChild(b); }
  bar.appendChild(seg);
  for (const T of all.filter(T => !isMode(T))) { const b = btn(T.icon ? 've-tog' : 've-tog ve-text', T.label || T.id, T.icon || '', keyTitle(T), () => setTool(T.id)); b.setAttribute('data-ve-tool', T.id); E.el.tools.set(T.id, b); bar.appendChild(b); }
  const tog = (key, label, icon, get, set) => { const b = btn('ve-tog', label, icon, label, () => { rollFade(); set(!get()); sideSave(); ui(); }); b._get = get; b.setAttribute('data-ve-view', key); /* ((1.1.15) the bar's order and the More menu go by this, not by the words */ (E.el.togs || (E.el.togs = [])).push(b); return b; }; // ((1.1.5, wf-ui) sideSave: the switches are kept (rollKept)
  E.el.togs = [];
  bar.append(tog('pitch', 'Show the pitch curve', ICON.vPitch, () => E.view.pitch, v => { E.view.pitch = v; }), tog('others', 'Show the melody from other tracks', ICON.vOthers, () => E.view.others, v => { E.view.others = v; }));
  for (const p of E.panels) { if (p.side) continue; const b = btn(p.def.icon ? 've-tog' : 've-tog ve-text', p.def.label || p.def.id, p.def.icon || '', keyTitle(p.def), () => p.api.toggle()); b.setAttribute('data-ve-panel', p.def.id); E.el.pans.set(p.def.id, b); bar.appendChild(b); }
  bar.appendChild(mk('span', 've-gap'));
  const sl = mk('label', '', 'Grid'), snap = E.el.snap = mk('select'); snap.setAttribute('aria-label', 'Grid'); snap.title = 'Grid';
  for (const [v, label] of [['adaptive', 'Adaptive']].concat(P.DIVS.filter(d => d[0] !== 'off'))) { const o = mk('option', '', label); o.value = v; snap.appendChild(o); }
  snap.onchange = () => { E.snap = snap.value; snap.blur(); };
  sl.appendChild(snap);
  bar.append(sl, tog('snap', 'Snap to the grid', ICON.magnet, () => E.snapOn, v => { E.snapOn = v; }), mk('span', 've-gap'));
  // Scale Mode: the rows and the keys of the chosen scale are the light ones (the look only: nothing is snapped to it)
  const sc = mk('span', 've-lab', 'Scale'), ton = E.el.tonic = mk('select', 've-join'), mode = E.el.mode = mk('select');
  ton.setAttribute('aria-label', 'Scale: the key'); ton.title = 'Scale: the key'; mode.setAttribute('aria-label', 'Scale: the mode'); mode.title = 'Scale: the mode';
  P.TONICS.forEach((nm, i) => { const o = mk('option', '', nm); o.value = String(i); ton.appendChild(o); });
  for (const nm of Object.keys(P.SCALES)) { const o = mk('option', '', nm); o.value = nm; mode.appendChild(o); }
  ton.onchange = () => { rollFade(); setScale({ tonic: +ton.value || 0, on: true }); ton.blur(); }; // ((1.1.1, roll) this part's scale, kept; Scale Mode on
  mode.onchange = () => { rollFade(); setScale({ mode: mode.value, on: true }); mode.blur(); };
  sc.append(ton, mode);
  bar.append(tog('scale', 'Light up the rows and keys of this part\'s scale', ICON.vScale, () => E.view.scale, v => { setScale({ on: v }); }), sc, mk('span', 've-sep'));
  bar.append(E.el.undo = btn('ve-undo', 'Undo', ICON.undo, 'Undo (Ctrl+Z)', doUndo), E.el.redo = btn('ve-redo', 'Redo', ICON.redo, 'Redo (Ctrl+Y)', doRedo), mk('span', 've-sep'));
  bar.append(E.el.lyr = btn('ve-text ve-lyrics', 'Lyrics…', '', 'A phrase over the selected notes', lyricsPop), mk('span', 've-sep'));
  bar.append(E.el.zout = btn('', 'Zoom out', ICON.minus, 'Zoom out (Ctrl+wheel)', () => zoom(1.25)), E.el.zin = btn('', 'Zoom in', ICON.plus, 'Zoom in (Ctrl+wheel)', () => zoom(0.8))); // ((1.1.5, wf-ui) kept: grayed at the end of the zoom (zoomBtns)
  bar.append(mk('span', 've-grow'));
  // ((1.1.15) the Studio layout's: a line between two groups, and what a narrow bar has no room for (barFit)
  for (const n of ['tools', 'pitch', 'vol', 'view', 'scale', 'zoom']) { const l = mk('i', 've-line'); l.setAttribute('data-ve-line', n); bar.appendChild(l); }
  const more = E.el.more = btn('ve-more', 'More', ICON.more, 'More', moreMenu); more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false'); bar.appendChild(more);
  E.barTq = !!TLQ();
  if (E.barTq && bar.querySelector) barOrder(bar, seg, sl, sc);
  bar.append(E.el.save = btn('ve-text ve-save', 'Save edited score…', '', 'Save the edited score as a file', saveScore), E.el.done = btn('ve-text ve-done', 'Done', '', 'Leave edit mode', leave));
  ui();
}
/* ((1.1.15) the Studio layout's bar: its parts stand in the document as they are seen, so Tab goes along them (it was only
   drawn in this order, by the styles). All tools are one group: notes, pitch, volume, with the lines between */
function barOrder(bar, seg, grid, scale) {
  const line = n => bar.querySelector('[data-ve-line=' + n + ']'), view = n => bar.querySelector('[data-ve-view=' + n + ']'), T = new Map(E.el.tools), take = (...ids) => ids.map(id => { const b = T.get(id); T.delete(id); return b; }).filter(Boolean);
  const note = take('select', 'draw', 'studioSplit', 'tlqVibrato', 'tlqBlur'), pitch = take('tlqPitch', 'pitchPoints', 'pitchCurves'), vol = take('tlqVol', 'tlqVolPoints');
  seg.append(...note, ...T.values(), line('pitch'), ...pitch, line('vol'), ...vol);
  bar.prepend(grid, view('snap'), line('tools'), seg, line('view'), view('pitch'), view('others'), ...E.el.pans.values(), line('scale'), view('scale'), scale, line('zoom'), E.el.zout, E.el.zin, E.el.more);
}
/* ((1.1.15) the Studio layout's toolbar never runs over its room (its last buttons were cut, 1120 to 1271 px): under
   each of these widths it leaves out one more group (classes b1 … b10, studio-tlq-look.css); what is gone is in More, which
   is lit while the tool in hand is one of those (barHides: from which width on a tool has no button). */
const BAR_W = [1190, 1010, 890, 824, 696, 512, 420, 340, 236, 162];
const barHides = id => (id === 'select' || id === 'draw' ? 99 : /^tlqVol/.test(id) ? 7 : /^(tlqPitch|pitch)/.test(id) ? 9 : 8);
function moreLit() {
  const b = E.el.more, T = E.tools.get(E.tool), on = !!b && !!T && (E.barLv || 0) >= barHides(E.tool), t = on ? 'More (' + (T.label || T.id) + ' is chosen)' : 'More';
  if (!b || b.title === t) return;
  b.title = t; b.setAttribute('aria-label', t); b.classList.toggle('ve-in', on);
}
function barFit(w) { // (the bar has its new width already: what glides here is only what the classes change)
  const bar = E.el.bar, n = TLQ() ? BAR_W.filter(x => w < x).length : 0, was = E.barLv;
  if (n === was) return;
  E.barLv = n;
  const go = was != null && E.barSeen && glides() && bar.animate, kids = go ? [...bar.querySelectorAll('.ve-b,.ve-line,.ve-lab,label')] : [];
  // (the lists beside a word glide by themselves: they stood still in their label, and moved in one frame when its word went)
  const lists = kids.flatMap((k, i) => k.matches('.ve-lab,label') ? [...k.querySelectorAll('select')].map(el => ({ el, i, j: 0 })) : []);
  lists.forEach(l => { l.j = kids.push(l.el) - 1; });
  const words = lists.filter((l, n) => !n || lists[n - 1].i !== l.i).map(l => { // (each word: how it is written and where it stands)
    const k = kids[l.i], t = [...k.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim()), r = t && document.createRange();
    if (!r) return null;
    r.selectNodeContents(t);
    const box = () => { const q = r.getBoundingClientRect(); return q.width > 1 ? q : null; }, c = getComputedStyle(k);
    return { k, box, text: t.nodeValue.trim(), was: box(), font: c.font, color: c.color };
  }).filter(Boolean);
  const bw = go && bar.getBoundingClientRect();
  const at = () => { const b = bar.getBoundingClientRect(); return kids.map(k => { const r = k.getBoundingClientRect(); return r.width ? { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height } : null; }); };
  const a = go ? at() : null;
  // (the next width is reached while the last change still glides: on from where each part is and how much of it is seen)
  const on = go ? (E.barAn || []).filter(x => x.an.playState === 'running') : [];
  for (const x of on) x.o = +getComputedStyle(x.k).opacity;
  for (const x of on) x.an.cancel();
  const rest = on.length ? at() : a;
  for (const x of on) { const i = kids.indexOf(x.k), p = a[i], s = rest[i]; if (p && x.o < 0.99) { p.o = x.o; if (s) p.x -= (s.w - p.w) / 2; } } // (one that comes is drawn smaller, from its middle)
  // (narrower, the old groups may want a little more than there is now: closed up into it, or the last ones start outside the window)
  const old = go ? rest.filter(Boolean) : [], fit = old.length ? Math.min(1, (bw.width - Math.min(...old.map(p => p.x))) / Math.max(...old.map(p => p.x + p.w))) : 1;
  if (fit < 1) a.forEach((p, i) => { if (p && rest[i]) p.x -= rest[i].x * (1 - fit); });
  BAR_W.forEach((x, i) => bar.classList.toggle('b' + (i + 1), i < n));
  moreLit();
  if (!go) return;
  if (E.menu && E.menu.from === E.el.more) menuClose();
  const b = at(), run = E.barAn = [], o = { duration: GLIDE_MS, easing: 'cubic-bezier(.2,.7,.2,1)' };
  for (const w of words) {
    const on = !!w.box();
    if (on === !!w.was) continue;
    if (on) { w.k.animate([{ color: 'transparent' }, { color: w.color }], o); continue; }
    const g = document.createElement('span'); // (the word fades where it was)
    g.textContent = w.text; g.setAttribute('aria-hidden', 'true');
    Object.assign(g.style, { position: 'absolute', left: (w.was.left - bw.left) * fit + 'px', top: w.was.top - bw.top + 'px', font: w.font, color: w.color, whiteSpace: 'nowrap', pointerEvents: 'none' });
    bar.append(g);
    g.animate([{ opacity: 1 }, { opacity: 0 }], { ...o, fill: 'forwards' }).onfinish = () => g.remove();
  }
  kids.forEach((k, i) => {
    let p = a[i];
    const q = b[i], l = lists.find(x => x.j === i);
    if (l) { if (!p || !q || !a[l.i] || !b[l.i]) return; p = { ...p, x: p.x - a[l.i].x + b[l.i].x }; } // (what its label does is done to it already)
    const play = (...f) => run.push({ k, an: k.animate(f, o) }), seen = v => ({ opacity: v, scale: .8 + .2 * v }), v = p?.o ?? 1;
    if (p && q) { if (v < 1 || Math.abs(p.x - q.x) >= 1) play({ translate: p.x - q.x + 'px 0', ...(v < 1 ? seen(v) : null) }, { translate: '0 0', ...(v < 1 ? seen(1) : null) }); }
    else if (q) play(seen(0), seen(1));
    else if (p) { const s = { display: 'inline-flex', position: 'absolute', left: p.x / bw.width * 100 + '%', /* (the bar still gets narrower or wider: it goes with the others) */ top: p.y + 'px', width: p.w + 'px', height: p.h + 'px', margin: '0', pointerEvents: 'none' }; play({ ...s, ...seen(v) }, { ...s, ...seen(0) }); }
  });
}
/* the More button's menu: what the bar leaves out now */
function moreMenu() {
  const b = E.el.more, bar = E.el.bar, L = [], gone = x => !!x && !x.getClientRects().length, q = k => bar.querySelector('[data-ve-view=' + k + ']');
  const row = (x, label, tick) => { if (gone(x)) L.push(Object.assign({ label, on: !x.disabled, fn: () => x.click() }, tick ? { check: x.getAttribute('aria-pressed') === 'true' } : null)); };
  const pick = (sel, label) => { if (gone(sel)) L.push({ label, on: true, sub: [...sel.options].map(o => ({ label: o.textContent, on: true, check: o.value === sel.value, fn: () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } })) }); };
  const line = () => { if (L.length && L[L.length - 1]) L.push(null); };
  for (const [id, x] of E.el.tools) row(x, (E.tools.get(id) || {}).label || id, true);
  line(); pick(E.el.snap, 'Grid'); line();
  row(q('pitch'), 'Pitch Curve', true); row(q('others'), 'Melody from Other Tracks', true); line();
  for (const p of E.panels) if (!p.side && (p.def.id === 'params' || p.def.id === 'phon')) row(E.el.pans.get(p.def.id), p.def.label || p.def.id, true);
  line();
  if (gone(E.el.mode)) { row(q('scale'), 'Scale Mode', true); pick(E.el.tonic, 'Key'); pick(E.el.mode, 'Mode'); } line();
  row(E.el.zin, 'Zoom In'); row(E.el.zout, 'Zoom Out');
  while (L.length && !L[L.length - 1]) L.pop();
  const r = b.getBoundingClientRect();
  menuOpen(L, { clientX: r.right, clientY: r.bottom + 5 }, null, b);
}
/* the notes the words go on: the selected ones, without the held ones when those are skipped */
const lyricsGo = () => notes().filter(n => E.sel.has(n.id) && !(E.el.lyrSkip.checked && P.lyricsHeld(n)));
function lyricsHint() {
  const n = lyricsGo().length, skip = E.sel.size > n;
  E.el.hint.textContent = !n && skip ? 'Every selected note is held: there is none to put a word on.' : n === 1 ? 'The word for the ' + (skip ? 'one selected note that isn\'t held.' : 'selected note.') : 'A phrase for the ' + n + ' selected notes' + (skip ? ' that aren\'t held' : '') + ': a word or a syllable each, in order. Notes left over hold the one before.';
  E.el.lyrOk.disabled = !n;
}
function lyricsPop() {
  const n = E.sel.size, pop = E.el.pop;
  if (!n) { say('Select the notes first', 2200); return; }
  floatsShut();
  lyricsHint();
  E.el.ta.value = notes().filter(x => E.sel.has(x.id)).map(x => x.lyric).filter(l => l).join(' '); // ((1.1.5) the holds ("-") too: left out, the words put back unchanged moved onto them — "la" "-" "li" became "la" "li" "-")
  winShow(pop, () => winShut(pop));
  E.el.ta.focus(); E.el.ta.select();
}
/* What the toolbar shows now. */
function ui() {
  const el = E.el;
  if (!el.bar || !E.H) return;
  const holding = stillNow();
  if (holding !== E.lastHolding) { E.lastHolding = holding; emit('holding', holding); }
  const td = (E.tstep ? 1 : 0) + (E.tredo ? 2 : 0) + (fvStep() ? 4 : 0) + (fvNext() ? 8 : 0); // ((1.1.15) a track deleted or brought back can be undone now: no change of the part says so (the rail's Undo stayed gray)
  if (td !== E.lastTd) { E.lastTd = td; emit('undo'); }
  if (E.on) stripUI();
  for (const [id, b] of el.tools || []) b.setAttribute('aria-pressed', id === E.tool ? 'true' : 'false');
  moreLit();
  for (const p of E.panels) { const b = (el.pans && el.pans.get(p.def.id)) || (el.sideBtns && el.sideBtns.get(p.def.id)); if (b) b.setAttribute('aria-pressed', p.open ? 'true' : 'false'); if (p.el) p.el.hidden = !(p.open || p.out || (leftOf(p) && TLQ().leftOpen === p.def.id)) || !E.on; } // ((1.1.15) closed with the left side bar, its picture stays in it until the bar is gone: studio-tlq-look.js
  if (el.snap) el.snap.value = E.snap === 'off' ? '1/16' : E.snap;
  for (const b of el.togs || []) b.setAttribute('aria-pressed', b._get() ? 'true' : 'false'); // (1.0.29, sv2 look)
  if (el.tonic) el.tonic.value = String(E.scale.tonic);
  if (el.mode) el.mode.value = E.scale.mode;
  const s = E.session;
  if (el.undo) { el.undo.disabled = stillNow() || (!E.tstep && !fvStep() && (!s || (s.canUndo ? !s.canUndo() : false))); const l = E.tstep ? E.tstep.made || 'Delete Track' : fvStep() ? 'Voice' : s && s.undoLabel ? s.undoLabel() : ''; el.undo.title = 'Undo' + (l ? ' ' + P.undoWords(l) : '') + ' (Ctrl+Z)'; } // ((1.1.5, solid) a track deleted just now: its undo first
  if (el.redo) { el.redo.disabled = stillNow() || (!E.tredo && !fvNext() && (!s || (s.canRedo ? !s.canRedo() : false))); const l = E.tredo ? E.tredo.words || 'Delete Track' : redoTrack() ? 'Voice' : s && s.redoLabel ? s.redoLabel() : ''; el.redo.title = 'Redo' + (l ? ' ' + P.undoWords(l) : '') + ' (Ctrl+Y)'; }
  if (el.lyr) el.lyr.disabled = !E.sel.size || stillNow(); // ((1.1.5, wf-ui) the toolbar grays what can't be done while the part holds still
  zoomBtns();
  if (el.save) el.save.hidden = !(E.on && !E.pipe);
  rendShow(); // (1.1.1, r4 render)
  if (el.status) {
    const st = E.hold ? E.holdWords || 'Changing the voice…' : E.pipe ? E.status || 'Ready' : s && s.dirty ? 'Edited, not saved as a file yet' : '';
    if (el.status.textContent !== st) { el.status.textContent = st; el.status.title = st; }
    el.status.classList.toggle('err', !!E.pipe && !E.hold && E.statusErr === true);
  }
  if (el.note) { // ((studio) a Synthesizer V pattern placed more than once: an edit of one place changes them all)
    const n = E.on && E.part && E.sel.size ? P.sharedOf(notes(), E.sel) : 1, tx = n > 1 ? 'This pattern is used ' + n + ' times: a change here changes them all' : '';
    if (el.note.textContent !== tx) { el.note.textContent = tx; el.note.title = tx; }
    el.note.hidden = !tx;
  }
}
/* (studio) The part strip: a chip a part — its color, the voice's picture and name where they are known, the singer's
   badge, the track's (or the part's) name, the track's M and S —, the one being edited marked; then New part and New
   vocal track…. Made again only when something it shows changed. */
function stripUI() {
  const el = E.el, box = el.parts;
  if (!box) return;
  const list = fvOrder(choices()), p = PIPE(), sc = E.H.base ? E.H.base() : null;
  const canPart = !!E.H.addPart && !!sc && !sc.lrcOnly && !(sc.srcFile && sc.srcFile.mapFrom), canVocal = !!(p && p.newTrack && typeof window !== 'undefined' && window.MAPVoicePicker);
  let k = 0;
  const rows = list.map(c => {
    const v = c.target ? voiceOf(c) : null, pic = v ? voicePic(v) : null, tr = c.track || null, pm = tr || c.target ? null : partMixOf(c.t); // ((1.1.15) pm: a part with no voice has its own M and S
    let col = colorOf(c, c.target ? k : null); // ((1.1.5, solid round 2) the part's own color: the roll's for it, whichever part is open
    if (!c.target && typeof window !== 'undefined' && window.MAPStudioEditor && window.MAPStudioEditor.enabled) col = window.MAPStudioEditor.scoreAccent(col, c.t, sc || undefined); // ((1.1.15) … as the Arrangement's rows have it in the Studio layout
    if (c.target) k++;
    return { c, k: fvKey(c, sc), name: v && v.name ? String(v.name) : '', pic, eng: engineName(c.kind), col, mute: tr ? !!tr._muted : pm ? pm.mute : null, solo: tr ? !!tr._solo : pm ? pm.solo : null };
  });
  // ((1.1.5, solid) the part edited is not in it: another part chosen only marks its chip — the strip was made anew at
  // every switch (each chip, its picture, its buttons), and the chip just pressed with the keyboard lost the focus)
  const sigOf = r => JSON.stringify([r.c.label, r.name, r.pic ? r.pic.length : 0, r.eng, r.mute != null, !!r.c.target]);
  const canAdd = canPart || (!sc && E.H.newScore) || canVocal, sig = JSON.stringify([!!canAdd, rows.map(r => [r.c.v, r.k, sigOf(r), r.col, r.mute, r.solo])]);
  if (box._sig === sig) { stripMark(box); return; }
  box._sig = sig;
  if (!box._rail) box._rail = rail(box);
  // ((1.1.15) the chips stay: a changed one is only filled again, so a new color or a pressed M changes in its 220 ms, a
  // track that comes or goes glides in or out and the others move over (they were all made again)
  const had = new Map([...box.children].filter(x => x._what != null && !x._stGhost).map(x => [x.dataset.v, x]));
  const M = typeof window !== 'undefined' && glides() ? window.MAPMotion : null, first = !had.size;
  const fill = () => {
    const now = rows.map(r => { const old = had.get(r.k); had.delete(r.k); return chipSet(old || chipNew(r.k), r, sigOf(r), old ? M : null); });
    for (const x of had.values()) x.remove();
    let k = 0; while (k < now.length && box.children[k] === now[k]) k++;
    for (const x of now.slice(k)) { x.remove(); box.appendChild(x); } // (from the first one out of its place on)
  };
  if (M && !first) { const at = M.places([E.el.add]); M.list(box, fill, { key: x => x.dataset.v }); M.settle(at, GLIDE_MS); } else fill();
  // ((1.1.1) one button: a new empty track with no voice yet (newPart) — its voice is picked in the Voice panel
  // ((1.1.15) beside the scrolled part, not in it: with many parts it was out of sight at their end
  if (E.el.add) E.el.add.hidden = !canAdd;
  stripMark(box);
  if (box._rail) box._rail.ends();
}
function chipNew(v) {
  const chip = mk('div', 've-chip'), go = e => { e.stopPropagation(); switchTo(chip._c); };
  chip.setAttribute('role', 'button'); chip.tabIndex = 0; chip.dataset.v = v;
  chip.addEventListener('click', go);
  // ((1.1.5, wf-ui) Space / Enter on a chip go by the page's rule for its controls (index.html: focusin's _byPointer): a
  // chip reached with Tab is pressed by them; one that has the focus only because it was CLICKED gives them up — Space
  // plays. A clicked chip keeps the focus (tabIndex), and the first Space after picking a part pressed that chip again:
  // the song did not play
  chip.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; if (chip._byPointer) { if (chip.blur) chip.blur(); return; } e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); go(e); });
  chip.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); trackMenu(chip._c, e); }); // ((1.1.5, solid) Delete Track
  return chip;
}
function chipSet(chip, r, sig, M) {
  const c = chip._c = r.c, what = (r.name ? r.name + ', ' : '') + c.label + (c.target ? ', ' + r.eng : '');
  chip._what = what;
  if (chip._sig !== sig) {
    chip._sig = sig;
    const make = () => {
      chip.textContent = '';
      chip.appendChild(mk('i', 've-dot'));
      if (r.pic) { const im = mk('img', 've-pic'); im.alt = ''; im.src = r.pic; im.draggable = false; chip.appendChild(im); wideFit(im, im); } // ((1.1.1) a banner icon: as wide as it is
      chip.appendChild(mk('b', '', r.name || c.label));
      if (c.target) chip.appendChild(mk('span', 've-eng', r.eng));
      if (r.name) chip.appendChild(mk('span', 've-tr', c.label));
      if (r.mute != null && E.H.mute && E.H.solo) for (const [cls, ch, label] of [['', 'M', 'Mute'], [' ve-solo', 'S', 'Solo']]) {
        const b = mk('button', 've-ms' + cls, ch);
        b.type = 'button'; b.title = label + ' the track “' + c.label + '”'; b.setAttribute('aria-label', b.title);
        b.addEventListener('click', e => { e.stopPropagation(); const k = chip._c, on = b.getAttribute('aria-pressed') !== 'true'; try { if (k.track) (cls ? E.H.solo : E.H.mute)(k.track); else HOST().partMixSet(k.t, cls ? { solo: on } : { mute: on }); } catch (er) {} if (e.detail) b.blur(); ui(); });
        b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }); // (its own press, not the chip's) ((1.1.5, wf-ui) only those: reached with Tab it took every key — Ctrl+Z, Delete never reached the editor
        chip.appendChild(b);
      }
    };
    if (M) M.resize(chip, make, { w: true, h: false }); else make();
  }
  for (const x of chip.children) {
    if (x.className === 've-dot') x.style.background = r.col || '';
    else if (/^ve-ms/.test(x.className)) x.setAttribute('aria-pressed', (/ve-solo/.test(x.className) ? r.solo : r.mute) ? 'true' : 'false');
  }
  return chip;
}
/* ((1.1.15) a row that scrolls sideways (the parts, the tool cards, the parameters' names): the wheel glides it, and an end
   where more follows fades out (--fl, --fr: how wide, 0 where it ends). → { ends(), show(child) } */
function rail(el) {
  const M = typeof window !== 'undefined' ? window.MAPMotion : null;
  if (!M) return null;
  const set = (k, v) => { v = Math.max(0, Math.min(24, Math.round(v))) + 'px'; if (el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty(k, v); } };
  // (how wide what is in it is, without what is only fading out: counted in, a deleted track's chip let the row scroll past
  // its end, and all chips sprang back as it was taken off. And by the places at rest: what glides in from the right counts
  // in scrollWidth, and the end stayed faded with nothing behind it)
  const left = x => +x.offsetLeft - (x.offsetParent === el ? 0 : +el.offsetLeft || 0);
  const full = () => {
    const stay = [...el.children].filter(x => !x._stGhost && x.offsetWidth > 0);
    if (!stay.length) return el.scrollWidth;
    return Math.max(el.clientWidth, ...stay.map(x => left(x) + x.offsetWidth + (parseFloat(getComputedStyle(el).paddingRight) || 0)));
  };
  const ends = () => { const s = +el.scrollLeft || 0; set('--fl', s); set('--fr', full() - el.clientWidth - s); };
  M.wheelScroll(el, { horizontal: true });
  // (what that leaves alone goes at once: a trackpad turned up or down, and any wheel with motion off)
  el.addEventListener('wheel', e => { if (e.defaultPrevented || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; const s = el.scrollLeft; el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 30 : 1); if (el.scrollLeft !== s) e.preventDefault(); }, { passive: false });
  el.addEventListener('scroll', ends, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(ends).observe(el);
  const t = M.tween({ value: 0, onChange: v => { el.scrollLeft = v; } });
  const show = x => {
    const w = +el.clientWidth, a = left(x), b = a + (+x.offsetWidth || 0), s = +el.scrollLeft || 0, pad = 26;
    if (!(w > 0) || !isFinite(a) || !isFinite(b)) return;
    const to = Math.max(0, Math.min(full() - w, a - pad < s ? a - pad : b + pad > s + w ? Math.min(a - pad, b + pad - w) : s));
    if (!isFinite(to) || Math.abs(to - s) < 1) return;
    if (glides()) { t.set(s); t.to(to, GLIDE_MS); } else el.scrollLeft = to;
  };
  return { ends, show };
}
/* ((1.1.5, solid) the strip's chips: the one edited marked (pressed, "Editing: …"), the others "Edit …" — in place */
function stripMark(box) {
  for (const chip of box.children || []) {
    if (chip.className !== 've-chip' || !chip.dataset) continue;
    const on = !!chip._c && chip._c.v === E.choice, p = on ? 'true' : 'false';
    const t = (on ? 'Editing: ' : 'Edit ') + (chip._what || ''), same = chip.getAttribute('aria-pressed') === p;
    if (same && chip.title === t) continue;
    chip.title = t; chip.setAttribute('aria-label', t);
    if (same) continue;
    chip.setAttribute('aria-pressed', p);
    if (on) stripShow(box, chip);
  }
}
/* ((1.1.5, wf-ui) the chip of the part edited now is scrolled into the strip's sight: a part opened another way (Go to
   Track, a faint note, the part beside a deleted one) left the strip of many parts where it was — its chip out of sight,
   nothing in view said which was edited */
function stripShow(box, chip) {
  const w = +box.clientWidth, a = +chip.offsetLeft - (+box.offsetLeft || 0), b = a + (+chip.offsetWidth || 0), s = +box.scrollLeft || 0;
  if (!(w > 0) || !isFinite(a) || !isFinite(b)) return;
  if (box._rail && glides()) { box._rail.show(chip); return; }
  if (a < s) box.scrollLeft = Math.max(0, a - 6);
  else if (b > s + w) box.scrollLeft = b - w + 6;
}
const trTo = (node, x, y) => { const v = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; if (node._t !== v) { node._t = v; node.style.transform = v; } };
const sizeTo = (node, w, h) => { const v = Math.round(w) + '|' + Math.round(h); if (node._s !== v) { node._s = v; node.style.width = Math.round(w) + 'px'; node.style.height = Math.round(h) + 'px'; } };
function panelPlace(p, r) { // (a bottom panel's own elements over its box)
  trTo(p.el, p.box.x / r - E.rect.x, p.box.y / r - E.rect.y); sizeTo(p.el, p.box.w / r, p.box.h / r);
  if (p.el.style.visibility) p.el.style.visibility = ''; // (unseen until it has its place)
  const c = p.vis < p.full - 0.5 ? 'inset(0 0 ' + Math.round((p.full - p.vis) / r) + 'px 0)' : ''; // (gliding: cut at the editor's bottom, as its picture is)
  if (p.el._c !== c) { p.el._c = c; p.el.style.clipPath = c; }
  const up = p.q >= 0.5; if (p.el._up !== up) { p.el._up = up; p.el.classList.toggle('ve-over', up); } // ((1.1.15) over the notes: its height's grip is at its foot
  flying(p.el, p.q || 0);
}
/* Every frame the roll is drawn: where the button, the toolbar and the layer go (CSS px, #app's). G null: away. */
function place(G) {
  const el = E.el;
  if (!el.edit) return;
  // ((1.1.15) while editing only the ROOM counts (E.H.room): can() also says no while a file loads, and the menu bar, the
  // playback controls, the Arrangement and an open question were gone for as long as that took
  const can = !!G && !!E.full && (E.on && E.H.room ? !!E.H.room() : !E.H.can || E.H.can()), r = G ? G.r : 1;
  const showEdit = can && !E.on && (!E.H.editButton || E.H.editButton() !== false), showBar = can && E.on; // ((1.1.2) the page's setting: the Edit button can be hidden)
  const set = (node, on, flex) => { const v = on ? flex : 'none'; if (node._d !== v) { node._d = v; node.style.display = v; } };
  const tr = trTo, size = sizeTo;
  E.away = !G; // ((1.1.1, round 2) the roll isn't drawn: the editor is out of sight (key())
  set(el.edit, showEdit, 'inline-flex'); set(el.bar, showBar, 'flex'); set(el.layer, showBar, 'block');
  sidePlace(showBar, G, r); // (1.0.29, side panels)
  if (el.strip) set(el.strip, showBar && stripH() > 0, 'flex');
  inputPlace(showBar, G); // (1.0.29, sv2 input) the status bar
  if (!can) { pillPlace(false); for (const h of E.heads) if (h.def.el) set(h.def.el, false, h.def.display || 'block'); if (E.on && G && !(E.hold || E.entering || E.switching || (E.H.room && E.H.room()))) leave(); return; } // ((1.1.1) only where there is no ROOM for it (E.H.room): a moment of no roll hides it, the editing stays — a voice picked for a blank track makes the singer's notes the score (a load), and the editor closed there // (no room for the editor any more — full screen, the small player, a phone's layout: the editing ends; ((1.1.1, round 2) the heads — menu bar, transport, Arrangement — go too: they stayed on screen while the roll wasn't drawn)
  const x = (E.full.bx != null ? E.full.bx : G.bx) / r, w = (E.full.bw != null ? E.full.bw : G.bw) / r, top = E.full.y0 / r, bottom = E.full.y1 / r; // ((1.0.29, side panels) the toolbar, the strip and the layer keep the whole width: the roll itself is narrower by the side column)
  if (!E.on) { // (hidden with the lyrics bar too: it fades on its way with it) ((1.1.15) never on the playhead: in a narrow roll only its pencil, before the line; no room for that either: at the roll's end)
    const L = G.x0 / r, room = (G.playX - G.x0) / r - 8, small = room < 76; // (8: half of the playhead's handle, and air)
    if (el.edit._small !== small) { el.edit._small = small; el.edit.classList.toggle('ve-small', small); }
    const far = room < 32 && room > -8; // (the other side of the playhead: it fades over, it jumped across the roll)
    if (el.edit._far !== far) { const was = el.edit._far; el.edit._far = far; if (was != null && window.MAPMotion?.echo?.(el.edit)) el.edit.animate([{ opacity: 0 }, {}], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' }); }
    tr(el.edit, far ? L + G.aw / r - 38 : L + (small ? Math.min(10, (room - 28) / 2) : 10), top + 10);
  }
  const HS = headsOf(bottom - top); // ((1.1.1, round 3) each with the room the ones above it left
  for (const [h, hh] of HS) if (h.def.el) set(h.def.el, showBar && hh > 0, h.def.display || 'block');
  if (showBar) {
    // ((1.1.1, studio look) the heads from the top: the wide ones across the whole editor, the others across the roll
    // (left of the side column); then the toolbar and the strip, across the roll too when a head is there)
    const TOP = E.topNow != null ? E.topNow : topH(bottom - top), rw = G.bw / r;
    // Keep the last toolbar controls reachable by scrolling when the Studio
    // panel overlays a narrow roll instead of moving its right edge.
    const side = E.side.geo, covered = side?.rail && side.over ? side.w : 0;
    const narrow = E.heads.length ? rw - covered : w;
    const sbar = E.head ? E.head.status / r : 0;
    E.hdGeo = { top, low: bottom - sbar, room: bottom - top };
    let hy = top, ly = bottom - sbar; // ((1.1.15) ly: the next one's bottom, where it sits under the notes
    const busy = !!rendOf(), spots = []; // ((1.1.1, r5 look) a head may offer the "Rendering" pill its spot — asked only while the singer renders
    for (const [h, hh] of HS) {
      if (!hh) continue;
      const hw = h.def.wide ? w : rw, q = h.q || 0, y0 = Math.round(hy * (1 - q) + (ly - hh) * q);
      let y = y0;
      if (h.hold != null) y = Math.round(Math.max(top, Math.min(bottom - sbar - hh, h.hold)));
      else if (h.fl) { // (its place changed at once: it glides there from where it was. near: it only does if it was elsewhere)
        const u = (nowMs() - h.fl.t0) / GLIDE_MS;
        if (u >= 1 || (h.fl.near && Math.abs(h.fl.y - y0) < 1)) h.fl = null; else { h.fl.near = false; y = Math.round(y0 + (h.fl.y - y0) * Math.pow(1 - Math.max(0, u), 3)); }
      }
      h.y = y;
      const at = { x, y, w: hw, h: hh, low: q >= 0.5 };
      if (h.def.place) try { h.def.place(at); } catch (e) {} // ((1.1.15, smooth) first: what it draws sets fonts, and with its element's place just changed each of those made the page work its styles out
      if (h.def.el) { tr(h.def.el, x, y); size(h.def.el, hw, hh); flying(h.def.el, h.hold != null || (h.fl && !h.def.wide && h.def.fixed) ? 0.5 : q); }
      if (busy && typeof h.def.spot === 'function') try { spots.push(h.def.spot(at)); } catch (e) {}
      hy += hh * (1 - q); ly -= hh * q;
    }
    E.barY = hy;
    tr(el.bar, x, hy); size(el.bar, narrow, tbH()); barFit(narrow); E.barSeen = true;
    if (el.strip) { // (coming or going: cut where the toolbar ends)
      const sh = stripH(), c = sh > 0 && sh < ST_H ? 'inset(' + (ST_H - sh) + 'px 0 0 0)' : '';
      set(el.strip, sh > 0, 'flex');
      if (sh > 0) { tr(el.strip, x, hy + tbH() - (ST_H - sh)); size(el.strip, narrow, ST_H); }
      if (el.strip._c !== c) { el.strip._c = c; el.strip.style.clipPath = c; }
    }
    E.rect = { x, y: top + TOP, w, h: Math.max(0, bottom - top - TOP - (E.lowNow || 0) - sbar) }; // ((1.0.29, sv2 look) not over the status bar's 24 px)
    tr(el.layer, E.rect.x, E.rect.y); size(el.layer, E.rect.w, E.rect.h);
    for (const p of E.panels) if (p.el && (p.open || p.out) && p.box && !p.side) {
      panelPlace(p, r);
    }
    pillPlace(true, G, spots);
  } else { E.barSeen = false; pillPlace(false); }
}

/* The page starts the editor (index.html, at its end): H = { app: #app, lpoint(e), getScore(), install(score, t),
   say, seek(score seconds), saveBlob(blob, name), color(t): a part's color, can(): the Edit button may show }. */
function init(H) {
  if (E.H || !H || typeof document === 'undefined') return;
  E.H = H;
  build();
  themeSync(); // ((1.1.1, round 4) the editor's colors are the app's
  try { const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)'); if (mq && mq.addEventListener) mq.addEventListener('change', () => themeSync()); } catch (e) {}
  const pipe = PIPE();
  const st = s => { E.status = s && s.words ? String(s.words) : s && s.state === 'rendering' ? 'Rendering…' : s && s.state === 'writing' ? 'Writing…' : s && s.state === 'waiting' ? 'Waiting…' : s && s.state === 'ready' ? 'Up to date' : s && s.state === 'error' ? "Couldn't update the singer" : ''; E.statusErr = !!s && s.state === 'error'; E.render = (s && s.render) || null; rpStatus(s); ui(); }; // ((1.1.1, r4 render) render: how far the singer has rendered the change; (1.1.5, pitch) rpStatus: when it is in and rendered
  if (pipe && pipe.on) try { pipe.on('pitch', rpHeard); } catch (e) {} // (1.1.15)
  if (pipe && pipe.on) try { pipe.on('status', st); if (pipe.status) st(pipe.status()); } catch (e) {}
  // (studio) the pipe's word of its tracks: a voice or its settings changed (the strip and the Voice panel show it), a
  // track's singer was swapped by a voice change made elsewhere (the track's own panel) — the editing goes on with the
  // part the pipe opened on the new singer
  if (pipe && pipe.on) try {
    pipe.on('track', ev => {
      if (!ev) return;
      // ((1.1.1, plugsync) another singer's part changed in its own window: the editor's own score is made again with it
      // (its notes drawn faint); the edited part's own change is in its session already)
      if (ev.why === 'outside' && E.on && (!E.pipe || String(ev.id) !== String(E.targetId))) E.need = true; // ((1.1.5, solid round 2) also while a score's part is edited: the roll shows every track
      // ((1.1.5) the part being edited is at another place in its singer now (a track before it deleted, added or moved —
      // its own window, or the editor's): the editor's name for it follows, so it is still the one picked in the strip
      if (ev.why === 'row') { rowsGo(ev); ui(); return; } // ((1.1.15) told in the very turn: what follows says what it is about
      if (ev.why === 'rekey' && E.on && E.pipe && String(ev.id) === String(E.targetId) && E.choice === 'p:' + ev.id + '\n' + ev.was) { E.choice = 'p:' + ev.id + '\n' + ev.partKey; E.need = true; }
      // ((1.1.5) … and its track gone from the singer (another track at its place now): the part is gone — closeOut edits the one beside it
      if (ev.why === 'gone' && E.on && E.pipe && String(ev.id) === String(E.targetId) && E.choice === 'p:' + ev.id + '\n' + ev.partKey) E.partGone = E.choice;
      E.vgen = (E.vgen || 0) + 1;
      rpTrack(ev); // ((1.1.5, pitch) a voice, its settings, a swap: the rendered pitch of its parts stale
      emit('voice', ev);
      if (ev.why === 'swap' && !E.hold) {
        if (E.on && E.pipe && String(ev.was) === String(E.targetId)) resync({ id: ev.id, partKey: ev.partKey, session: ev.session || null });
        else if (E.lost && String(ev.was) === String(E.lost.id) && Date.now() - E.lost.at < 60000) { E.lost = null; openOn(ev.id, ev.partKey); } // ((1.1.1, round 2) also when another part was opened meanwhile (closeOut): back to the swapped track
      }
      ui();
    });
  } catch (e) {}
}

const API = {
  get pressedKey() { const d = E.drag; return d && d.k === 'rows' ? (d.moved ? null : d.key) : E.flash && performance.now() - E.flash.at < 220 ? E.flash.key : null; }, // ((1.1.15) the piano key held down, or just clicked
  sideRefresh: () => { if (!E.el.sideBar) return; if (E.barTq !== !!TLQ()) buildBar(); sideIcons(); for (const p of E.panels) if (p.side && p.el) sideEl(p); }, // ((tlq-look) the look went on or off: the side panels' icons made again, each panel in the column that is there now
  session: null, part: null, geo, registerTool, registerPanel, panelEl, showPanel, registerHead, setSpot, panelNeed: panelAsk, laneGoes, laneAsk, laneYield, laneSpan, spare, lanesNext, setStrip, registerUnder, under, rail, fade: rollFade, // ((1.1.1, studio look) registerHead / setStrip; (1.1.1) registerUnder
  redraw() {}, // (the roll is drawn again every frame)
  retint: themeSync, // ((1.1.15) the theme changed just now: the palette at once, not at the next look (400 ms))
  on(ev, fn) { (E.subs[ev] || (E.subs[ev] = [])).push(fn); }, off(ev, fn) { if (E.subs[ev]) E.subs[ev] = E.subs[ev].filter(f => f !== fn); },
  get selection() { return [...E.sel]; }, select: ids => select(ids || []),
  tool: id => { if (id) setTool(id); return E.tool; },
  snapTick: (tick, e) => snapT(tick, e), snapStep: tick => stepAt(tick || 0),
  // The desktop inspector can explicitly quantize even with the magnet off.
  gridTick(tick) { const v = VE(), d = gridDiv(); return v && v.snap ? v.snap(E.part, tick, d) : P.snap(E.part, tick, d); },
  revealNote(id) { const n = noteOf(id); if (n) reveal(n); },
  panelOpen(id) { return E.panels.some(p => p.def.id === id && p.open); },
  unregisterTool(id) {
    if (MODES.includes(id) || !E.tools.has(id)) return;
    if (E.tool === id) setTool('select');
    E.tools.delete(id);
    if (E.el.bar) buildBar();
  },
  say: (t, ms) => say(t, ms),
  get active() { return E.on; }, get toolbar() { return E.el.bar || null; }, get G() { return E.G; },
  enter: () => enter(), leave, init, frame, geoHook, paint, key,
  // (studio)
  openOn, editTarget: openOn, switchTo, during, newVocal, newPart, newPartFrom, parts: () => (E.H ? choices() : []),
  openScore, pickSide, // ((1.1.1, voice) Edit mode on a score's part (Open in Editor); where the voice picker's side popup goes
  editClick, _vm: { fileOwn, partSrc, fileFrom, closeOf }, // ((1.1.5, voicematch) the Edit button's way (a singer's own file into its singer first); the tests' parts
  // ((1.1.5, solid) Delete Track: deleteTrack(c, sure) → done?; askDelete(c): asked first where it can't be undone;
  // canDelete(c) → { why ('' it can), sure (asked first) }; trackMenu(c, e): the right-click menu of a part's chip
  duplicateTrack: (c, name) => dupPart(c, name), duplicateWhy: c => dupWhy(c), // ((1.1.15)
  deleteTrack: (c, sure) => delTrack(c, !!sure), askDelete: c => askDel(c), canDelete: c => ({ why: delWhy(c), sure: delSure(c) }), trackMenu: (c, e) => trackMenu(c, e),
  setColor: (c, col) => setColorOf(c, col), colorOf: c => colorOf(c), // ((1.1.5, solid round 2) a part's color (a strip choice): the strip's, the Arrangement's and the roll's
  get showing() { return E.showV ? E.showV.slice() : null; }, // ((1.1.5, solid round 2) what each part of the roll's score is now (a choice's v), while every track shows; null: the loaded score itself
  sure: (title, words, go, done, other) => sureOpen(String(title || ''), String(words || ''), String(go || 'OK'), typeof done === 'function' ? done : () => {}, other), // (what can't be undone, asked first; ((1.1.5, solid round 3)) other { label, fn }: a second answer in Cancel's place
  get scorePart() { return !!scoreFrom(false); }, // ((1.1.1, voice) the part being edited is a score's: a voice picked for it sings it (newVocal({ part: true }))
  get choice() { return E.choice; }, get targetId() { return E.on && E.pipe ? E.targetId : null; }, get holding() { return stillNow(); }, get holdWhy() { return stillWhy(); }, // ((1.1.5, wf-ui) holding: also while another part is on its way in (E.wait) — what other files' controls ask before they change the part; holdWhy: the words for it
  get dragging() { const d = E.drag; return !!(d && (d.moved || (d.d && d.d.moved))); }, // ((1.1.15) the hand is moving something on the roll: a selection box, notes, a scroll bar
  busy: () => handBusy(), outside: (ses, fn) => outside(ses, fn), // ((1.1.1, plugsync) for vocalpipe.js: the singer's own window changed the edited part)
  faint: t => (E.on && E.t != null && t !== E.t ? (E.view.others ? 0.3 : 0) : 1),
  // (1.0.29, sv2 look)
  look, lines, noteState, gaps, gapAt, get head() { return E.head; }, statusH: SB_H,
  paintRendered: (ctx, G, o) => rpPaint(ctx, G, o), // ((1.1.5, pitch) the rendered pitch line: index.html rollSv2Over, over the notes ((1.1.5, one line) o.own false: not the open part's)
  eased, presence, glide, lineFade, // ((1.1.15) what changes on the roll glides ("WHAT CHANGES ON THE ROLL")
  rendEdge: (R, now) => rpEdge(R, now), rendRuns: (tL, tR) => rpRuns(tL, tR), rendJoin: RP_JOIN, // ((1.1.5, one line) the open part's measured stretches for the roll's ONE pitch line (rpRuns), and how long its joins are
  get renderedPitch() { const C = E.on && E.pipe ? rpEntry(E.choice, false) : null; return C ? C.segs.slice() : null; }, // ((1.1.5, pitch) the open part's measured pieces (P.rp*), or null
  _rp: { RP, tick: () => rpTick(), arm: ms => rpArm(ms) }, // ((1.1.5, pitch) the tests'
  rendWait, get rendering() { return rendOf(); }, // ((1.1.1, r5 look) what the singer has still to render, in sight (canvas px) — the page draws the pitch line faint there; the status' render object while it renders
  _rendTest(R) { E.rendFake = R || null; ui(); }, // (a made-up status.render to look at the rendering look without a singer: the browser check, the tests)
  get view() { return VIEW; }, get scale() { return E.view.scale ? E.scale : null; }, inScale: key => !E.view.scale || P.inScale(key, E.scale.tonic, E.scale.mode), // ((1.1.1, roll) view: the VIEW (start, secs, seek, scrollTo, follow) with the view switches on it as before
  scaleAt: key => (E.view.scale ? P.scaleStep(key, E.scale.tonic, E.scale.mode) : -1), // ((1.1.1, roll) Scale Mode: 2 the tonic · 1 in the scale · 0 not; -1: Scale Mode off
  setScale: o => setScale(o),
  get snapOn() { return E.snapOn; }, set snapOn(v) { E.snapOn = !!v; sideSave(); ui(); }, // ((1.1.5, wf-ui) kept (rollKept)
  get grid() { return E.snap; }, set grid(v) { E.snap = String(v); ui(); },
  voice: { of: c => voiceOf(c), picture: v => voicePic(v), engine: k => engineName(k), now: () => (E.on && E.pipe ? voiceOf(choices().find(c => c.v === E.choice)) : null) },
  owns: el => !!el && el === E.el.layer, // (the wheel over the pointer layer is the roll's: rollWheel)
  side: SIDE, // (1.0.29, side panels) the kit the side panels are made of, what the singer can do, the editor's preferences
  // (1.0.29, sv2 input) the status bar, the shortcuts' table, commands by name, the magnet, the gaps between notes
  setHint: (place, hints) => { if (E.lyric) return; if (place || (hints && hints.length)) setHint(place, hints); else hintAt(null); }, // ((1.1.15) nothing to say any more: the tool's own words again (the bar stayed empty after a lane was left); a word being typed keeps its box's own
  shortcuts: P.SHORTCUTS, keyText: s => P.keyText(s, MAC), registerCommand, run: (cmd, ctx) => (E.on && E.part ? run(cmd, ctx) : null), can: cmd => !!(E.on && E.part) && can(cmd),
  // ((tlq-tools) for studio-tlq-tools.js: ext — its hooks { key, free, dragMode, resizeAlone, drawKeep, ctx, menu }; menu(items, e, at): a
  // menu of the editor's at the pointer; unregisterCommand; editLyric(id, field): the box on a note; hasClip; apply(ops, label)
  get ext() { return E.ext || null; }, set ext(x) { E.ext = x && typeof x === 'object' ? x : null; if (E.on && !E.drag) hintAt(null); }, // ((1.1.15) (the hints: its own keys)
  menu: (items, e, at, from) => menuOpen(items, e, at, from), menuClose: () => menuClose(), floatsShut: () => floatsShut(), // ((1.1.15) before a window opens over the editor
  unregisterCommand: id => E.cmds.delete(String(id)), editLyric: (id, field) => { if (E.on && E.part && !stillNow()) lyricOpen(id, field); }, get hasClip() { return !!E.clip; },
  apply: (ops, label) => { if (!E.on || !E.session) return []; if (stillNow()) { say(stillWhy(), 1600); return []; } return apply(ops, label); },
  has: cmd => E.cmds.has(String(cmd)), // ((1.1.1, vocaltop.js) another file registered this command: the menu bar runs it, else grays it — can() says yes to a name nobody has)

  pure: P,
};
ownTools();
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') window.MAPVocalUI = API;
})();
