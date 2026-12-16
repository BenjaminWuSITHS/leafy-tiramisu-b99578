/* Multi Audio Player — the vocal editor's Arrangement (1.1.1, arrange; a computer only, as the editor):
   window.MAPVocalArrange. Synthesizer V Studio 2's Arrangement panel, across the piano roll under the menu bar and the
   transport, left of the side column (MAPVocalUI.registerHead, order 30 — v129-notes/briefs/studio-round.md). Studio
   2's dark look whatever the app's theme, as the rest of the editor; nothing of Studio 2's own art (simple icons of
   our own).
   - The header row: the fold chevron (folded: this row alone), "ARRANGEMENT", Show Tempo/Signature Lanes (Studio 2's
     tempo-gauge icon beside +: its manual says the Tempo / Time Signature lanes "can be hidden"; the same switch as View
     → Show Tempo/Signature Lanes), + (Create a New Track: the voice picker, then a new vocal track, as the strip's New
     vocal track… did — a new part of the score where there are no singer plugins: a browser); at the right the ruler
     with the bar numbers. A click on the ruler moves the playhead there (on the beat; Alt: anywhere — a drag goes on
     moving it), and while the mouse is over the ruler a dim playhead shows where a click would put it.
   - The Signature and Tempo lanes: a mark is a small tag ("4/4", "120.00") where it begins. Double-click a lane: a new
     mark there (a tempo on the beat, a signature at that bar's start), its value typed first; double-click a mark: its
     value typed anew ("3/4", "128.5"); drag a mark: it moves (a tempo on the beat — Alt: anywhere —, a signature from
     bar to bar); right-click: Edit… / Delete; a click selects one and Delete removes it. The first of each is the song's
     start: it can be changed, never moved or deleted. Each change is ONE step of the editor's undo (MAPVocalEdit's
     'time' operation: Ctrl+Z takes it back), and it changes the song itself: the notes keep their beats and move in
     time (as in Studio 2), the piano roll's bars follow, a singer's project gets the new tempo and signatures (the
     formats' setTime, through vocalpipe.js — the plugin sings by them and the project saves them), the plugin's chain is
     told the tempo, and every OTHER vocal track that went by the same tempo follows (MAPVocalPipe.setTime). A score with
     no singer: all of its parts move together and its grid follows (what Save edited score… and a project keep). What
     can't follow: plain audio tracks (a recording is not stretched), and the loaded score while a singer's part is
     edited (it has its own tempo, kept as it is).
   - A row per track: the color stripe, the name (double-click: rename — a part of a score; ((1.1.1, arrange — round 2)
     a track, any track: its own name, the page's trackName — kept in the project, shown everywhere, never its voice's),
     the voice (or "(No default voice)", in italics), the volume and pan knobs (the app's own track volume and pan: drag
     up / down, the wheel, the arrow keys; double-click: back to 0 dB / the middle — (round 2) the volume as Studio 2's
     knob: −24 dB … +24 dB, 0 dB straight up), M and S (the app's own mute and solo). The vocal parts first
     (MAPVocalUI.parts()), then the app's other tracks (audio, instruments: their sound as a gray block; nothing of theirs
     is edited here). At the right each part's NOTE GROUPS as blocks along the bars ((round 2) see NOTE GROUPS below: a
     singer's part's own groups — the track's own notes a block a phrase —, a score's part or VoiSona's notes as one),
     with their notes drawn small inside. A click on a row or a block makes
     that part the edited one (MAPVocalUI.switchTo; the edited one is lit); a double-click on a block: the piano roll
     shows it (the song goes to the block's start). ((1.1.5, solid) A right-click on a row — its name, or beside its
     groups —: Delete Track, see rowMenu.) The wheel scrolls the rows (Shift: the song), Ctrl+wheel zooms the
     bars around the mouse; a scrollbar along the bottom (drag it, or click beside its thumb) and one at the right when
     the rows don't fit. The playhead is drawn across; while the song plays and the playhead runs out of sight, the view
     pages on with it.
   - A splitter along the bottom resizes the Arrangement (its height is kept, this computer: localStorage); while it is
     shown the part strip under the toolbar is not (MAPVocalUI.setStrip(false): its rows are the tracks).
   - Commands (MAPVocalUI.registerCommand; the menu bar runs them): setTempo ({ bpm, tick? }: the mark in effect at the
     playhead takes that tempo, or a mark at that tick), setMeter ({ num, den, bar? }: the same for the signature),
     tempoLanes (toggle), arrangement (show / hide), newTrack, goToTrack ({ index }: the row), trackMute, trackSolo (the
     edited part's track); (round 2) trackResetMixer (0 dB, the middle), arrangeGrid ({ div }: what groups snap to).
   MAPVocalArrange = { attach(MAPVocalUI), state() → { shown, folded, lanes, height }, tracks() → [{ index, name, current,
     vocal }] (Project → Go to Track's list), marks() → { tempo, meter } (the edited part's), seek(sec), pure }.
   The page's part (index.html "(1.1.1, arrange)"): window.MAPVocalHost.tracks / span / trackVol (the gain) / trackPan /
   trackMute / trackSolo / partName / trackName / trackTitle (those two: 1.1.1, round 2). The playhead goes by the roll's view where it is there (MAPVocalUI.view: seek, scrollTo, now),
   else by the page's MAPVocalHost.to(sec), else its pan.
   One file for the page and for Node (module.exports: tests/vocalarrange.test.js runs its plain parts and, on a
   made-up page, the panel with the real core). */
(function () {
'use strict';

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
P.HEAD = 26; P.LANE = 24; P.ROW = 48; P.HSB = 12; P.SPLIT = 5; P.LW = 236; P.VSB = 8; // (CSS px: the header row, a lane, a track's row, the scrollbars, the splitter, the track list's width)
P.BPM = [20, 400];
P.DENS = [1, 2, 4, 8, 16, 32];
const fin = x => typeof x === 'number' && isFinite(x);
const VE = () => (typeof window !== 'undefined' && window.MAPVocalEdit) || null;
const tpqOf = part => (part && part.tpq > 0 ? part.tpq : 480);
/* a part's tempo marks / signatures, as lists (sorted, the first at the start; none: 120 in 4/4) */
P.tempoList = part => {
  const by = new Map();
  for (const t of part && Array.isArray(part.tempo) ? part.tempo : []) if (t && fin(t.tick) && t.bpm > 0 && fin(t.bpm)) by.set(Math.max(0, Math.round(t.tick)), +t.bpm);
  const out = [...by].sort((a, b) => a[0] - b[0]).map(([tick, bpm]) => ({ tick, bpm }));
  if (!out.length) out.push({ tick: 0, bpm: 120 });
  if (out[0].tick > 0) out.unshift({ tick: 0, bpm: out[0].bpm });
  return out;
};
P.meterList = part => {
  const by = new Map();
  for (const m of part && Array.isArray(part.meter) ? part.meter : []) if (m && fin(m.bar) && m.bar >= 0 && m.num > 0 && m.den > 0) by.set(Math.round(m.bar), { bar: Math.round(m.bar), num: Math.round(m.num), den: Math.round(m.den) });
  const out = [...by.keys()].sort((a, b) => a - b).map(b => by.get(b));
  if (!out.length || out[0].bar > 0) out.unshift({ bar: 0, num: out.length ? out[0].num : 4, den: out.length ? out[0].den : 4 });
  return out;
};
/* ticks ⇄ seconds by a part's tempo (the core's own sums where it is there: their caches go by the lists) */
P.secOf = (part, tick) => {
  const v = VE();
  if (v && v.secOf) return v.secOf(part, tick);
  const T = P.tempoList(part), q = tpqOf(part);
  let s = 0;
  for (let i = 0; i < T.length; i++) { const end = i + 1 < T.length ? T[i + 1].tick : Infinity; if (tick <= end) return s + (tick - T[i].tick) * 60 / T[i].bpm / q; s += (end - T[i].tick) * 60 / T[i].bpm / q; }
  return s;
};
P.tickOf = (part, sec) => {
  const v = VE();
  if (v && v.tickOf) return v.tickOf(part, sec);
  const T = P.tempoList(part), q = tpqOf(part);
  let s = 0;
  for (let i = 0; i < T.length; i++) { const end = i + 1 < T.length ? T[i + 1].tick : Infinity, len = (end - T[i].tick) * 60 / T[i].bpm / q; if (sec <= s + len) return T[i].tick + (sec - s) * T[i].bpm * q / 60; s += len; }
  return 0;
};
/* the bar a tick is in: { bar (from 0), start, len, num, den } */
P.barAt = (part, tick) => {
  const M = P.meterList(part), q = tpqOf(part);
  let start = 0, bar = 0, len = q * 4 * M[0].num / M[0].den, m = M[0];
  for (let i = 1; i < M.length; i++) {
    const at = start + (M[i].bar - bar) * len;
    if (at > tick) break;
    start = at; bar = M[i].bar; m = M[i]; len = q * 4 * m.num / m.den;
  }
  const k = Math.max(0, Math.floor((Math.max(0, tick) - start) / len + 1e-9));
  return { bar: bar + k, start: start + k * len, len, num: m.num, den: m.den };
};
/* where a bar begins (ticks) */
P.barTick = (part, bar) => {
  const M = P.meterList(part), q = tpqOf(part);
  let start = 0, b0 = 0, len = q * 4 * M[0].num / M[0].den;
  for (let i = 1; i < M.length && M[i].bar <= bar; i++) { start += (M[i].bar - b0) * len; b0 = M[i].bar; len = q * 4 * M[i].num / M[i].den; }
  return start + (Math.max(0, bar) - b0) * len;
};
/* a tick on the beat (by the signature there: a quarter in 4/4, an eighth in 6/8), the nearest one */
P.snapBeat = (part, tick) => {
  const B = P.barAt(part, Math.max(0, tick)), beat = tpqOf(part) * 4 / B.den, k = Math.round((tick - B.start) / beat);
  return Math.max(0, Math.round(Math.min(B.start + B.len, B.start + k * beat)));
};
/* the mark in effect at a tick / a bar → its index */
P.markAt = (list, at, field) => { let i = 0; for (let k = 0; k < list.length; k++) if (list[k][field || 'tick'] <= at) i = k; return i; };
/* new lists (null: nothing to do — the first mark is never moved or deleted) */
P.withTempo = (list, tick, bpm) => list.filter(t => t.tick !== tick).concat([{ tick: Math.max(0, Math.round(tick)), bpm }]).sort((a, b) => a.tick - b.tick);
P.withoutTempo = (list, tick) => (tick > 0 && list.some(t => t.tick === tick) ? list.filter(t => t.tick !== tick) : null);
P.movedTempo = (list, from, to) => { const m = list.find(t => t.tick === from); if (!m || from <= 0 || !(to > 0) || to === from) return null; return P.withTempo(list.filter(t => t.tick !== from), to, m.bpm); };
P.withMeter = (list, bar, num, den) => list.filter(m => m.bar !== bar).concat([{ bar: Math.max(0, Math.round(bar)), num, den }]).sort((a, b) => a.bar - b.bar);
P.withoutMeter = (list, bar) => (bar > 0 && list.some(m => m.bar === bar) ? list.filter(m => m.bar !== bar) : null);
P.movedMeter = (list, from, to) => { const m = list.find(x => x.bar === from); if (!m || from <= 0 || !(to > 0) || to === from) return null; return P.withMeter(list.filter(x => x.bar !== from), to, m.num, m.den); };
/* what is typed: a tempo ("128", "128.5", "128,5") / a signature ("3/4", "6 8") → a value, or null. ((1.1.5, solid round
   3)) R: the range it must be in ([lo, hi]: P.tempoRange's), else the editor's own */
P.parseBpm = (s, R) => { const v = parseFloat(String(s == null ? '' : s).trim().replace(',', '.')), r = Array.isArray(R) ? R : P.BPM; return fin(v) && v >= r[0] && v <= r[1] ? Math.round(v * 100) / 100 : null; };
/* ((1.1.5, solid round 3) THE TEMPO A SINGER KEEPS. The editor takes 20 … 400, but a singer may keep less: VOCALOID7
   20 … 300 (its own sequence schema: a tempo 2000 … 30000 — vefmt-v7.js TEMPO) — a part of it set to 350 in the
   Arrangement was sung at 300 while the editor showed 350. The range of a part is the editor's AND that of each singer
   the change goes to (the part's own, and every other track that goes by the same time: it follows — follow(), below).
   kinds: the singers' kinds, formats: MAPVocalFormats → { lo, hi, who: the singer whose range is the narrower ('' the
   editor's own), words } */
P.tempoRange = (kinds, formats) => {
  let lo = P.BPM[0], hi = P.BPM[1], who = '';
  for (const k of new Set(kinds || [])) {
    const f = formats && formats[k], T = f && Array.isArray(f.TEMPO) ? f.TEMPO : null;
    if (!T || !(T[0] > 0) || !(T[1] > T[0])) continue;
    if (T[0] > lo || T[1] < hi) who = String(f.label || k);
    lo = Math.max(lo, T[0]); hi = Math.min(hi, T[1]);
  }
  return { lo, hi, who, words: (who ? who + ' keeps a tempo from ' : 'A tempo from ') + lo + ' to ' + hi };
};
P.parseMeter = s => { const m = /^\s*(\d{1,2})\s*[\/\s:]\s*(\d{1,2})\s*$/.exec(String(s == null ? '' : s)); if (!m) return null; const num = +m[1], den = +m[2]; return num >= 1 && num <= 32 && P.DENS.includes(den) ? { num, den } : null; };
P.fmtBpm = b => (Math.round(b * 100) / 100).toFixed(2);
/* a part's tempo and signatures as one string, by the quarter note (any tpq): two parts that go by the same time */
P.timeKey = part => {
  const q = tpqOf(part);
  return JSON.stringify([P.tempoList(part).map(t => [Math.round(t.tick / q * 1e4) / 1e4, Math.round(t.bpm * 100) / 100]), P.meterList(part).map(m => [m.bar, m.num, m.den])]);
};
P.songOf = part => ({ tpq: tpqOf(part), tempo: P.tempoList(part), meter: P.meterList(part) });
/* notes in seconds ([{ s, e, p }], by start) → the blocks drawn: a block a phrase (notes less than `gap` s apart) →
   [{ from, to, lo, hi, notes }] */
P.blocks = (notes, gap) => {
  const ns = (Array.isArray(notes) ? notes : []).filter(n => n && fin(n.s) && fin(n.e) && n.e > n.s).slice().sort((a, b) => a.s - b.s), out = [], g = gap > 0 ? gap : 4;
  let B = null;
  for (const n of ns) {
    if (!B || n.s - B.to > g) { B = { from: n.s, to: n.e, lo: n.p, hi: n.p, notes: [] }; out.push(B); }
    B.to = Math.max(B.to, n.e); B.lo = Math.min(B.lo, n.p); B.hi = Math.max(B.hi, n.p); B.notes.push(n);
  }
  return out;
};
/* the bar numbers along the ruler: one every `every` bars, so that they stay `px` apart at least */
P.labelEvery = (barPx, px) => { let k = 1; while (barPx * k < (px || 40) && k < 4096) k *= 2; return k; };
/* the view: start (seconds at the left edge), spp (seconds a CSS px) — kept inside the song (end: its seconds) */
P.clampView = (v, w, end) => {
  const spp = Math.max(0.0015, Math.min(2, v.spp)), left = -8 * spp, room = Math.max(0, (end || 0) - w * spp * 0.5);
  return { start: Math.max(left, Math.min(room, v.start)), spp };
};
P.zoomAt = (v, x, k) => { const spp = Math.max(0.0015, Math.min(2, v.spp * k)), at = v.start + x * v.spp; return { start: at - x * spp, spp }; };
/* the knobs: a value → its hand's angle (−135° … 135°) and the words in its title */
P.angle = (v, lo, hi) => -135 + 270 * (Math.max(lo, Math.min(hi, v)) - lo) / ((hi - lo) || 1);
/* ((1.1.1, arrange) the volume knob as Studio 2's: −24 dB … +24 dB, 0 dB — the track as it is — straight up in the middle.
   The track keeps the gain (_vol: 1 = 0 dB); a gain under −24 dB (an older project's, 0: silent) shows at the bottom.) */
P.VOL = 24;
P.dbOf = g => (g > 0 && isFinite(g) ? Math.max(-P.VOL, Math.min(P.VOL, 20 * Math.log10(g))) : -P.VOL);
P.gainOf = db => { db = Math.max(-P.VOL, Math.min(P.VOL, +db || 0)); return db ? Math.round(Math.pow(10, db / 20) * 1e6) / 1e6 : 1; };
P.dbText = db => { if (!fin(db)) return '−∞ dB'; const r = Math.round(db * 10) / 10; return r ? (r > 0 ? '+' : '−') + Math.abs(r).toFixed(1) + ' dB' : '0 dB'; }; // ((1.1.1, round 3) silent: −∞, as the track's card says
P.volWords = db => 'Volume: ' + P.dbText(db);
P.panWords = p => 'Pan: ' + (!p ? 'Center' : Math.round(Math.abs(p) * 100) + '% ' + (p < 0 ? 'left' : 'right'));
const baseName = s => String(s == null ? '' : s).replace(/\.[^.\\/]+$/, '');
/* ((1.1.1, arrange) a track's name as the app shows it: its own (_title, given by a double-click on its name) or its file's) */
const titleOf = a => { const t = a && typeof a._title === 'string' ? a._title.trim() : ''; return t || baseName(a && a._name); };
P.titleOf = titleOf;

/* ===================================================================== the page ==================================== */
const PREF = 'map-vocal-arrange';
const S = {
  shown: true, fold: false, lanes: true, h: 236, // (kept: localStorage)
  start: 0, spp: 0, y: 0, hover: null, drag: null, sel: null, typing: null, menu: null, gsel: null, grid: 'adaptive', switching: null, // ((1.1.1, arrange) the selected note group { key (its row), id }, the groups' grid (kept), a part being opened
  rows: [], rowsAt: 0, rowsSig: '', dyn: '', drawSig: '', hits: [], rowBoxes: [], L: null, lastNow: null, blk: new Map(), ids: new WeakMap(), nid: 0,
  lastTime: null, follow: new Map(), told: 0,
};
const A = { U: null, el: {}, built: false };
const HOST = () => (typeof window !== 'undefined' && window.MAPVocalHost) || {};
const PIPE = () => (typeof window !== 'undefined' && window.MAPVocalPipe) || null;
const PICK = () => (typeof window !== 'undefined' && window.MAPVoicePicker) || null;
const say = (t, ms) => { try { if (A.U && A.U.say) A.U.say(t, ms || 2600); } catch (e) {} };
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const pageScore = () => { try { return typeof svp !== 'undefined' && svp ? svp : null; } catch (e) { return null; } }; // eslint-disable-line no-undef
const baseScore = () => { const s = pageScore(); return s && s.veOwn ? s.veBefore || null : s; }; // (the loaded score — not the editor's own of the vocal tracks)
function loadPrefs() {
  try {
    const j = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(PREF)) || 'null');
    if (j && typeof j === 'object') { if (typeof j.shown === 'boolean') S.shown = j.shown; if (typeof j.fold === 'boolean') S.fold = j.fold; if (typeof j.lanes === 'boolean') S.lanes = j.lanes; if (fin(j.h)) S.h = Math.max(P.HEAD + 40, Math.min(900, j.h)); if (P.GRIDS.includes(j.grid)) S.grid = j.grid; }
  } catch (e) {}
}
function savePrefs() { try { if (typeof localStorage !== 'undefined') localStorage.setItem(PREF, JSON.stringify({ shown: S.shown, fold: S.fold, lanes: S.lanes, h: Math.round(S.h), grid: S.grid })); } catch (e) {} }

/* ---- the edited part, its time ---- */
const part = () => (A.U && A.U.active && A.U.part ? A.U.part : null);
const secOf = tick => P.secOf(part(), tick);
const tickOf = sec => P.tickOf(part(), sec);
const nowSec = () => { const V = A.U && A.U.view, G = A.U && A.U.G; return V && fin(V.now) ? V.now : G && fin(G.now) ? G.now : 0; }; // (the roll's view's playhead where it is there, else the roll's own)
const timeOk = () => { const U = A.U, s = U && U.session, v = VE(); return !!(s && !s.standIn && typeof s.apply === 'function' && v && v.timeOps && part()); };
function applyTime(tempo, meter, label) {
  if (!timeOk()) { say('The tempo can’t be changed here', 2600); return false; }
  if (A.U.holding) { say(A.U.holdWhy || 'Changing the voice…', 1600); return false; } // (the track's voice is being changed: the part holds still)
  const op = { t: 'time' };
  if (tempo) op.tempo = tempo;
  if (meter) op.meter = meter;
  let ids = null;
  try { ids = A.U.session.apply(op, label); } catch (e) { ids = null; }
  dirty();
  return ids !== null;
}
/* (1.1.1, arrange) The edited part's time changed — an edit here, its undo or redo: every other vocal track that went by the
   time it had takes the new one (MAPVocalPipe.setTime) — Studio 2 has one tempo for all its tracks. A change that came
   from the plugin's own window comes as a new part object (the pipe's replace): not followed from here. */
function timeWatch() {
  const p = A.U && A.U.part ? A.U.part : null; // (also while the editor is on its way in: the time it opened with is the one to compare with)
  if (!p) { S.lastTime = null; return; }
  const was = S.lastTime;
  if (was && was.p === p && was.tempo === p.tempo && was.meter === p.meter) return; // (the very lists: nothing changed)
  const key = P.timeKey(p);
  S.lastTime = { p, tempo: p.tempo, meter: p.meter, key };
  if (!was || was.p !== p || was.key === key) return;
  follow(was.key, key, P.songOf(p));
}
function follow(from, to, song) {
  const U = A.U, pipe = PIPE();
  if (!U || !pipe || typeof pipe.setTime !== 'function' || U.targetId == null) return;
  // ((1.1.5, hunt6) the edited singer's own time is the user's now: what it was being given a moment ago (S.follow, 5 s) is
  // no more — kept, a change made on another track within those 5 s left it behind (judged by the time it had been given)
  S.follow.delete(String(U.targetId));
  const seen = new Set([String(U.targetId)]);
  for (const c of U.parts ? U.parts() : []) {
    if (!c.target || seen.has(String(c.target.id))) continue;
    seen.add(String(c.target.id));
    // (where a write of ours is on its way, or just went in and the track's project isn't read anew yet, it goes by
    // the time it is getting — so an Undo right after reaches it too)
    const id = String(c.target.id), fk = c.full ? P.timeKey(c.full) : '', go = S.follow.get(id), going = go && (now() < go.until && fk !== go.key) ? go.key : null, had = going || fk;
    if (go && !going) S.follow.delete(id);
    if (had !== from) continue;
    const mine = { key: to, until: Infinity };
    S.follow.set(id, mine);
    Promise.resolve().then(() => pipe.setTime(id, song)).catch(() => false).then(r => {
      if (S.follow.get(id) === mine) { if (r === false) S.follow.delete(id); else mine.until = now() + 5000; }
      if (r === false) say('The tempo couldn’t be changed in ' + (c.label || 'another track'), 3600);
      dirty();
    });
  }
}

/* ---- the rows: the vocal parts, then the app's other tracks ---- */
function rowsNow() {
  const U = A.U, out = [], used = new Set(), H = HOST();
  let list = [];
  try { list = U.parts ? U.parts() || [] : []; } catch (e) { list = []; }
  let k = 0;
  for (const c of list) {
    const tr = c.track || null;
    if (tr) used.add(tr);
    let v = null;
    try { v = c.target && U.voice && U.voice.of ? U.voice.of(c) : null; } catch (e) { v = null; }
    let col = '';
    try { col = U.colorOf ? String(U.colorOf(c) || '') : ''; } catch (e) { col = ''; } // ((1.1.5, solid round 2) the part's own color, as the strip and the roll have it
    if (!col && tr && typeof tr._color === 'string' && tr._color) col = tr._color;
    if (!col) try { col = U.look ? U.look(c.target ? k : c.t).part : ''; } catch (e) { col = ''; }
    if (c.target) k++;
    out.push({ key: String(c.v), c, track: tr, name: String(c.label || 'Track'), voice: v && v.name ? String(v.name) : '', color: col || C.acc, vocal: true, score: !c.target });
  }
  let all = [];
  try { all = typeof H.tracks === 'function' ? H.tracks() || [] : []; } catch (e) { all = []; }
  for (const a of all) {
    if (!a || used.has(a)) continue;
    if (!S.ids.has(a)) S.ids.set(a, ++S.nid);
    out.push({ key: 'a:' + S.ids.get(a), c: null, track: a, name: titleOf(a) || 'Track', voice: a._ptrack || a._plugs ? 'Plugin track' : 'Audio', color: typeof a._color === 'string' && a._color ? a._color : C.dim, vocal: false });
  }
  return out;
}
const rowOn = r => !!(r && r.c && A.U && String(r.c.v) === String(A.U.choice));
/* a row's notes in seconds → its blocks (made again only when what they come from changed) */
function blocksOf(r) {
  const U = A.U;
  if (!r.vocal) {
    const H = HOST();
    let sp = null;
    try { sp = typeof H.span === 'function' ? H.span(r.track) : null; } catch (e) { sp = null; }
    return sp && fin(sp.from) && fin(sp.to) && sp.to > sp.from ? [{ from: sp.from, to: sp.to, lo: 0, hi: 0, notes: [], audio: true }] : [];
  }
  const live = rowOn(r) && part(), c = r.c;
  let src = null, ver = 0, mk = null;
  // ((1.1.1, arrange — round 2) a block a NOTE GROUP (vocaledit.js NOTE GROUPS): a singer's part's own groups, a score's
  // part as one)
  if (live) { const p = part(); src = p; ver = (U.session && U.session.version ? U.session.version() : 0) + ':' + (p.tempo ? 1 : 0); mk = () => groupBlocks(p, r); }
  else if (c.target) { const f = c.full; src = f || null; mk = () => (f ? groupBlocks(f, r) : []); }
  else { const sc = baseScore(); src = sc; mk = () => scoreBlock(sc && Array.isArray(sc.notes) ? sc.notes.filter(n => n.t === c.t).map(n => ({ s: n.s, e: n.e, p: n.p })) : [], r); }
  const hit = S.blk.get(r.key), tm = live ? part().tempo : null, gs = live ? part().groups : null;
  if (hit && hit.src === src && hit.ver === ver && hit.tm === tm && hit.gs === gs) return hit.out;
  let out = [];
  try { out = mk(); } catch (e) { out = []; }
  S.blk.set(r.key, { src, ver, tm, gs, out });
  return out;
}
/* ((1.1.1, arrange) a part's note groups as blocks: { from, to (seconds), lo, hi (keys), notes: [{ s, e, p }] (shown), g
   (the group), t0, t1 (ticks), hidden (notes outside its stretch), part }. An empty track's own group, or a part with no
   notes, shows none. Without the core's groups (a browser without vocaledit.js): a block a phrase, as before. */
function groupBlocks(p, r) {
  const V = VE();
  if (!V || typeof V.groupSpans !== 'function') return P.blocks((p.notes || []).map(n => ({ s: P.secOf(p, n.on), e: P.secOf(p, n.on + n.dur), p: n.key })), 4);
  const out = [];
  for (const s of V.groupSpans(p)) {
    if (s.from == null || s.to == null || !(s.to > s.from) || (!s.notes.length && (s.g.main || s.g.synth))) continue;
    const ns = s.notes.map(n => ({ s: P.secOf(p, n.on), e: P.secOf(p, n.on + n.dur), p: n.key }));
    if (s.g.main) { // (the track's own notes: a block a phrase, as before — each of them the same group: dragged, all of them go)
      for (const B of P.blocks(ns, 4)) out.push(Object.assign(B, { g: s.g, t0: P.tickOf(p, B.from), t1: P.tickOf(p, B.to), hidden: 0, part: p }));
      continue;
    }
    let lo = 127, hi = 0;
    for (const n of ns) { if (n.p < lo) lo = n.p; if (n.p > hi) hi = n.p; }
    out.push({ from: P.secOf(p, s.from), to: P.secOf(p, s.to), lo: ns.length ? lo : 60, hi: ns.length ? hi : 60, notes: ns, g: s.g, t0: s.from, t1: s.to, hidden: s.hidden, part: p });
  }
  return out;
}
/* a score's part not being edited: one block over its notes (the part as one group) */
function scoreBlock(ns, r) {
  if (!ns.length) return [];
  let from = Infinity, to = -Infinity, lo = 127, hi = 0;
  for (const n of ns) { if (n.s < from) from = n.s; if (n.e > to) to = n.e; if (n.p < lo) lo = n.p; if (n.p > hi) hi = n.p; }
  return to > from ? [{ from, to, lo, hi, notes: ns.slice().sort((a, b) => a.s - b.s), g: { id: 'all', whole: true, synth: true, noName: true, noDel: true, name: r.name }, t0: null, t1: null, hidden: 0, part: null }] : [];
}
/* what a block's group can do here: move (all), resize (its edges), rename, mute, delete */
P.can = g => ({ move: !!g, size: !!(g && ((g.edges && g.lo != null && g.hi != null) || (g.canEdge && !g.main && !g.whole && !g.synth) || g.snug)), // ((1.1.1) a Studio 2 group with an open end too: resized, it gets edges (vocaledit.js groupOp); (1.1.5) VoiSona's song (snug): cut at its edges
   name: !!(g && !g.main && !g.noName), mute: !!(g && !g.main && !g.synth && (g.muteKey || g.mute)), del: !!(g && !g.noDel && !g.main) });
/* a block's words: its group's name (the track's own: the track's name; a score's part: the part's; (1.1.5) a group
   nothing keeps a name for — VoiSona's song in its plugin —: the track's, never the voice's) */
P.groupName = (g, rowName) => (!g ? String(rowName || '') : g.main || g.synth || (g.noName && !g.name) ? String(rowName || '') : String(g.name || '') || 'Untitled Note Group'); // ((1.1.1) the user's name for a new note group

/* ---- seek, the commands ---- */
function seek(sec) {
  const U = A.U, V = U && U.view;
  sec = Math.max(0, sec);
  if (V && typeof V.seek === 'function') { try { V.seek(sec, { scroll: true }); return; } catch (e) {} } // (the roll's view: the playhead, and the roll scrolls to it when it is out of sight)
  const h = HOST();
  if (typeof h.to === 'function') { try { h.to(sec); return; } catch (e) {} } // (the page's own: the song to that place)
  if (typeof h.pan === 'function') try { h.pan(sec - nowSec()); } catch (e) {}
}
function choose(r, show) {
  const U = A.U;
  if (!r || !U) return;
  if (!r.vocal) { say(r.name + ' is ' + (r.voice === 'Audio' ? 'an audio track' : 'a plugin track') + ': nothing of it is edited in the piano roll', 3200); return; }
  if (show) { const B = blocksOf(r)[0]; if (B) { const V = U.view; if (V && typeof V.scrollTo === 'function') { try { V.scrollTo(B.from, { smooth: true }); } catch (e) { seek(B.from); } } else seek(B.from); } } // (the roll's view scrolls there; without one the song goes there)
  if (!rowOn(r) && U.switchTo) { const w = S.switching = Promise.resolve(U.switchTo(r.c)); w.then(() => { if (S.switching === w) S.switching = null; dirty(); }, () => { if (S.switching === w) S.switching = null; dirty(); }); } // ((1.1.1, arrange) kept: a group dragged meanwhile is changed once it is open
}
function canNewVocal() { const U = A.U, p = PIPE(), k = PICK(); return !!(U && U.newVocal && p && p.newTrack && k && k.open && typeof window !== 'undefined' && window.MAPPlugins); } // (a singer track needs the app's plugins: none in a browser)
function newTrack() {
  const U = A.U;
  if (!U) return false;
  // ((1.1.1) an empty track with no voice yet, 'Untitled Track' (the user's "open an empty editor; no voice selected"): its voice is picked in the Voice panel; the editor's newPart gives the voice picker itself where no part can be added
  if (U.newPart) { Promise.resolve(U.newPart()).then(() => dirty(), () => {}); return true; }
  if (canNewVocal()) { Promise.resolve(U.newVocal()).then(() => dirty(), () => {}); return true; }
  return false;
}
function edRow() { return S.rows.find(rowOn) || null; }
/* ((1.1.5, solid round 3) the tempo the edited part can take now: its singer's and those of the tracks that follow its
   time (see P.tempoRange) */
function tempoNow() {
  const U = A.U, p = part(), kinds = [];
  if (!p) return P.tempoRange([], null);
  if (U.targetId != null) {
    kinds.push(p.kind);
    const from = P.timeKey(p);
    for (const c of U.parts ? U.parts() : []) if (c.target && String(c.target.id) !== String(U.targetId) && c.full && P.timeKey(c.full) === from) kinds.push(c.target.kind || c.kind); // (those follow() takes along)
  }
  return P.tempoRange(kinds, (typeof window !== 'undefined' && window.MAPVocalFormats) || null);
}
function cmdTempo(ctx) {
  const p = part(), c = ctx || {}, R = tempoNow(), bpm = P.parseBpm(c.bpm, [R.lo, R.hi]);
  if (!p) return false;
  if (bpm == null) { say(R.words, 2600); return false; }
  const T = P.tempoList(p), tick = c.tick != null && fin(+c.tick) ? Math.max(0, Math.round(+c.tick)) : T[P.markAt(T, tickOf(nowSec()))].tick;
  const was = T.find(t => t.tick === tick);
  if (was && Math.abs(was.bpm - bpm) < 0.005) return true;
  return applyTime(P.withTempo(T, tick, bpm), null, 'Tempo');
}
function cmdMeter(ctx) {
  const p = part(), c = ctx || {}, m = P.parseMeter((c.num | 0) + '/' + (c.den | 0));
  if (!p) return false;
  if (!m) { say('A time signature such as 4/4, 3/4 or 6/8', 2600); return false; }
  const M = P.meterList(p), bar = c.bar != null && fin(+c.bar) ? Math.max(0, Math.round(+c.bar)) : M[P.markAt(M, P.barAt(p, tickOf(nowSec())).bar, 'bar')].bar;
  const was = M.find(x => x.bar === bar);
  if (was && was.num === m.num && was.den === m.den) return true;
  return applyTime(null, P.withMeter(M, bar, m.num, m.den), 'Time Signature');
}
function setShown(on) { S.shown = !!on; if (A.U && A.U.setStrip) A.U.setStrip(!S.shown); savePrefs(); dirty(); }
function setLanes(on) { S.lanes = !!on; savePrefs(); dirty(); }
function trackOfEdited() { const r = edRow(); return r && r.track ? r : null; }
function mute(r, solo) {
  const H = HOST(), f = solo ? H.trackSolo : H.trackMute;
  if (!r || !r.track || typeof f !== 'function') return false;
  try { f(r.track); } catch (e) { return false; }
  dirty();
  return true;
}
function commands(U) {
  const reg = (id, fn, can) => { try { U.registerCommand(id, fn, can); } catch (e) {} };
  reg('setTempo', c => cmdTempo(c), () => timeOk());
  reg('setMeter', c => cmdMeter(c), () => timeOk());
  reg('tempoLanes', () => { if (S.lanes && S.shown && !S.fold) setLanes(false); else { S.fold = false; setLanes(true); if (!S.shown) setShown(true); } return true; }); // (lanes out of sight — the Arrangement hidden or folded — come into sight)
  reg('arrangement', () => { setShown(!S.shown); return true; });
  reg('arrangeGrid', c => { const d = c && P.GRIDS.includes(String(c.div)) ? String(c.div) : null; if (!d) return false; S.grid = d; savePrefs(); say('Groups snap to: ' + (d === 'adaptive' ? 'Adaptive' : d === 'bar' ? 'Bar' : d.replace('t', ' Triplet')), 1800); return true; }); // ((1.1.1, arrange) View → Arrangement → Grid and Snapping
  menuChecks();
  reg('newTrack', () => newTrack(), () => canNewVocal() || !!(A.U && A.U.newPart));
  reg('goToTrack', c => { const i = c && fin(+c.index) ? Math.round(+c.index) : -1, r = rowsFresh()[i]; if (!r || !r.vocal) return false; choose(r, true); return true; }, () => rowsFresh().some(r => r.vocal));
  reg('trackMute', () => mute(trackOfEdited(), false), () => !!trackOfEdited());
  reg('trackResetMixer', () => { const r = trackOfEdited(), H = HOST(); if (!r || typeof H.trackVol !== 'function') return false; try { H.trackVol(r.track, 1); if (typeof H.trackPan === 'function') H.trackPan(r.track, 0); } catch (e) { return false; } S.dyn = ''; dirty(); say(r.name + ': 0 dB, center', 1600); return true; }, () => !!trackOfEdited()); // ((1.1.1, arrange) Project → Current Track: Reset Mixer — its volume back to 0 dB, its pan to the middle
  reg('trackSolo', () => mute(trackOfEdited(), true), () => !!trackOfEdited());
}
/* the menu bar's check marks (vocaltop.js: View → Show Tempo/Signature Lanes, the Arrangement shown) — asked again until
   the menu bar is on the page (its script may come after this one) */
function menuChecks() {
  if (S.checked) return;
  const T = typeof window !== 'undefined' ? window.MAPVocalTop : null;
  if (!T || typeof T.check !== 'function') return;
  S.checked = true;
  try { T.check('tempoLanes', () => S.lanes && S.shown && !S.fold); T.check('arrangement', () => S.shown); } catch (e) {}
}
function rowsFresh() { if (now() - S.rowsAt > 150 || !S.rows.length) { S.rows = rowsNow(); S.rowsAt = now(); } return S.rows; }

/* ---- the panel on the page ---- */
const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
const ICON = {
  fold: '<path d="M6 9l6 6 6-6"/>',
  lanes: '<path d="M5 16.5a7 7 0 1 1 14 0"/><path d="M12 16.5l-2.2-5"/><path d="M4 19.5h16"/>', // (a tempo gauge on a line: tempo and signatures)
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>',
  vol: '<path d="M4 18h2M8 16v2M12 13v5M16 10v8M20 7v11"/>',
  pan: '<path d="M7 7l-3 5 3 5M17 7l3 5-3 5M12 9v6"/>',
};
function mk(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }
function button(cls, title, icon, fn) {
  const b = mk('button', cls);
  b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
  b.innerHTML = icon ? svg(icon) : '';
  b.addEventListener('click', e => { e.stopPropagation(); fn(e); b.blur(); }); // (blur: Space afterwards plays, it doesn't press this again)
  b.addEventListener('pointerdown', e => e.stopPropagation());
  return b;
}
const CSS = [
  '#vaRoot{position:fixed;left:0;top:0;z-index:3;display:none;box-sizing:border-box;overflow:hidden;background:var(--bg);color:var(--fg);font:12px/1.25 system-ui,sans-serif;-webkit-user-select:none;user-select:none}',
  '#vaRoot *{box-sizing:border-box}',
  '#vaRoot .va-left{position:absolute;left:0;top:0;bottom:0;width:' + P.LW + 'px;background:var(--bg);border-right:1px solid var(--line);z-index:1}',
  '#vaRoot .va-head{position:absolute;left:0;top:0;width:' + P.LW + 'px;height:' + P.HEAD + 'px;display:flex;align-items:center;gap:3px;padding:0 6px 0 3px;background:var(--bg);border-bottom:1px solid var(--line)}',
  '#vaRoot .va-cap{font-weight:700;font-size:11px;letter-spacing:.05em;white-space:nowrap;margin-left:2px}',
  '#vaRoot .va-grow{flex:1 1 auto}',
  '#vaRoot .va-ib{width:22px;height:22px;padding:0;display:grid;place-items:center;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--muted);cursor:pointer;transition:background .12s,color .12s}',
  '#vaRoot .va-ib:hover{background:color-mix(in srgb,var(--fg) 10%,transparent);color:var(--fg)}',
  '#vaRoot :focus-visible{outline:2px solid var(--accent);outline-offset:1px}',
  '#vaRoot .va-ib[aria-pressed=true]{color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,transparent)}',
  '#vaRoot .va-ib[aria-pressed=false]{color:var(--muted)}',
  '#vaRoot .va-ib svg,#vaRoot .va-add svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}',
  '#vaRoot .va-fold svg{transition:transform .12s}',
  '#vaRoot.folded .va-fold svg{transform:rotate(-90deg)}',
  '#vaRoot .va-add{width:24px;height:20px;padding:0;display:grid;place-items:center;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--fg);cursor:pointer}',
  '#vaRoot .va-add:hover{border-color:var(--accent)}',
  '#vaRoot .va-lab{position:absolute;left:0;width:' + P.LW + 'px;height:' + P.LANE + 'px;padding:0 10px;display:flex;align-items:center;color:var(--muted);background:var(--bg);border-bottom:1px solid var(--line)}',
  '#vaRoot .va-rows{position:absolute;left:0;width:' + P.LW + 'px;bottom:0;overflow:hidden}',
  '#vaRoot .va-list{position:absolute;left:0;top:0;right:0}',
  '#vaRoot .va-row{position:relative;height:' + P.ROW + 'px;display:flex;align-items:center;gap:7px;padding:0 6px 0 14px;background:var(--bg);border-bottom:1px solid var(--line)}',
  '#vaRoot .va-row:hover{background:color-mix(in srgb,var(--fg) 5%,var(--bg))}',
  '#vaRoot .va-row.on{background:var(--surface)}',
  '#vaRoot .va-row.audio .va-name{color:color-mix(in srgb,var(--fg) 75%,var(--muted))}',
  '#vaRoot .va-stripe{position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--c,var(--accent))}',
  '#vaRoot .va-nm{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:5px}',
  '#vaRoot .va-name{font-weight:600;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '#vaRoot .va-voice{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden}',
  '#vaRoot .va-voice span{overflow:hidden;text-overflow:ellipsis}',
  '#vaRoot .va-voice.none span{font-style:italic}',
  '#vaRoot .va-voice svg{width:11px;height:11px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}',
  '#vaRoot .va-knob{flex:none;width:24px;display:flex;flex-direction:column;align-items:center;gap:3px;cursor:ns-resize;touch-action:none;outline:none}',
  '#vaRoot .va-knob:focus-visible{outline:none}',
  '#vaRoot .va-knob:focus-visible .va-kn{box-shadow:inset 0 0 0 1px var(--line),0 0 0 2px var(--accent)}',
  '#vaRoot .va-kn{position:relative;width:20px;height:20px;border-radius:50%;background:color-mix(in srgb,var(--fg) 12%,var(--surface));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fg) 24%,var(--surface))}',
  '#vaRoot .va-kh{position:absolute;left:9px;top:2px;width:2px;height:7px;border-radius:1px;background:var(--accent);transform-origin:1px 8px;transform:rotate(var(--a,0deg))}',
  '#vaRoot .va-ki{display:block;width:14px;height:7px;color:var(--muted)}',
  '#vaRoot .va-ki svg{display:block;width:14px;height:7px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}',
  '#vaRoot .va-ms{flex:none;display:flex;flex-direction:column;gap:3px}',
  '#vaRoot .va-ms button{width:18px;height:16px;padding:0;display:grid;place-items:center;border:1px solid color-mix(in srgb,var(--fg) 16%,transparent);border-radius:4px;background:color-mix(in srgb,var(--fg) 8%,transparent);color:var(--fg);font:700 9px/1 system-ui,sans-serif;cursor:pointer}',
  '#vaRoot .va-ms button:hover{background:color-mix(in srgb,var(--fg) 16%,transparent)}',
  '#vaRoot .va-ms button.m[aria-pressed=true]{background:#e53935;border-color:#e53935;color:#fff}',
  '#vaRoot .va-ms button.s[aria-pressed=true]{background:#f6c343;border-color:#f6c343;color:#1a1a18}',
  '#vaRoot .va-right{position:absolute;top:0;right:0;bottom:0;left:' + P.LW + 'px;overflow:hidden}',
  '#vaRoot canvas.va-cv{position:absolute;left:0;top:0;display:block}',
  '#vaRoot .va-ph,#vaRoot .va-hv{position:absolute;left:0;top:0;width:1px;pointer-events:none;display:none;background:var(--va-play,#fff)}', // ((1.1.1, r5 look) the playhead white again (the light theme: its darkest ink) — colors() sets --va-play from the editor's look
  '#vaRoot .va-hv{background:color-mix(in srgb,var(--va-play,#fff) 34%,transparent)}',
  '#vaRoot .va-ph::before,#vaRoot .va-hv::before{content:"";position:absolute;left:-5px;top:' + (P.HEAD - 16) + 'px;width:11px;height:13px;background:inherit;clip-path:polygon(0 0,100% 0,100% 62%,50% 100%,0 62%)}',
  '#vaRoot .va-ph::before{background:var(--va-play,#fff)}',
  '#vaRoot .va-hs{position:absolute;left:0;height:' + P.HSB + 'px;background:var(--bg)}',
  '#vaRoot .va-hst{position:absolute;top:3px;height:6px;min-width:20px;border-radius:999px;background:color-mix(in srgb,var(--fg) 22%,transparent);cursor:pointer}',
  '#vaRoot .va-hst:hover,#vaRoot .va-hst.drag{background:color-mix(in srgb,var(--fg) 50%,transparent)}',
  '#vaRoot .va-vs{position:absolute;right:0;width:' + P.VSB + 'px;display:none}',
  '#vaRoot .va-vst{position:absolute;left:2px;width:4px;min-height:16px;border-radius:999px;background:color-mix(in srgb,var(--fg) 22%,transparent);cursor:pointer}',
  '#vaRoot .va-vst:hover,#vaRoot .va-vst.drag{background:color-mix(in srgb,var(--fg) 50%,transparent)}',
  '#vaRoot .va-split{position:absolute;left:0;right:0;bottom:0;height:' + P.SPLIT + 'px;cursor:ns-resize;background:var(--line);z-index:2;touch-action:none}',
  '#vaRoot .va-split:hover,#vaRoot .va-split.drag{background:var(--accent)}',
  '#vaRoot.folded .va-split{display:none}',
  '#vaRoot .va-inp{position:absolute;display:none;height:20px;width:74px;padding:0 5px;font:12px system-ui,sans-serif;color:var(--fg);background:var(--surface);border:1px solid var(--accent);border-radius:4px;outline:none;z-index:3;-webkit-user-select:text;user-select:text}',
  '#vaMenu{position:fixed;left:0;top:0;z-index:13}',
].join('\n');
function build() {
  if (A.built || typeof document === 'undefined' || !document.createElement) return;
  A.built = true;
  const el = A.el;
  if (document.head && document.head.appendChild) { const st = mk('style'); st.textContent = CSS; document.head.appendChild(st); }
  const root = el.root = mk('div'); root.id = 'vaRoot'; root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Arrangement');
  const left = el.left = mk('div', 'va-left'), head = mk('div', 'va-head');
  el.fold = button('va-ib va-fold', 'Fold the Arrangement', ICON.fold, () => {
    if (S.L && S.L.fold && !S.fold) { say('No room for more of the Arrangement here: make the window taller', 3000); return; } // (folded by the room, not by you)
    S.fold = !S.fold; savePrefs(); dirty();
  });
  el.lanesB = button('va-ib', 'Show Tempo/Signature Lanes', ICON.lanes, () => { setLanes(!S.lanes); if (S.fold) { S.fold = false; savePrefs(); } });
  el.add = button('va-add', 'Create a New Track: an empty track with no voice yet — draw its notes, then pick its voice in the Voice panel', ICON.plus, () => newTrack()); // ((1.1.5, wf-ui) its words were from before 1.1.1, when it opened the voice list
  head.append(el.fold, mk('span', 'va-cap', 'ARRANGEMENT'), mk('span', 'va-grow'), el.lanesB, el.add);
  el.sigL = mk('div', 'va-lab', 'Signature'); el.tmpL = mk('div', 'va-lab', 'Tempo');
  el.sigL.title = 'Double-click: a new time signature · double-click a mark: change it · drag: move it · right-click: delete';
  el.tmpL.title = 'Double-click: a new tempo · double-click a mark: change it · drag: move it · right-click: delete';
  const rows = el.rows = mk('div', 'va-rows'), list = el.list = mk('div', 'va-list');
  rows.appendChild(list);
  left.append(head, el.sigL, el.tmpL, rows);
  const right = el.right = mk('div', 'va-right');
  const cv = el.cv = mk('canvas', 'va-cv'), ph = el.ph = mk('div', 'va-ph'), hv = el.hv = mk('div', 'va-hv');
  const hs = el.hs = mk('div', 'va-hs'), hst = el.hst = mk('div', 'va-hst'), vs = el.vs = mk('div', 'va-vs'), vst = el.vst = mk('div', 'va-vst');
  hs.appendChild(hst); vs.appendChild(vst);
  right.append(cv, hv, ph, hs, vs);
  const split = el.split = mk('div', 'va-split'); split.title = 'Drag: the Arrangement taller or lower'; split.setAttribute('role', 'separator'); split.setAttribute('aria-orientation', 'horizontal');
  const inp = el.inp = mk('input', 'va-inp'); inp.type = 'text'; inp.spellcheck = false; inp.autocomplete = 'off';
  root.append(left, right, split, inp);
  const menu = el.menu = mk('div', 've-menu'); menu.id = 'vaMenu'; menu.hidden = true; menu.setAttribute('role', 'menu');
  wire();
}

/* ---- every frame the editor is drawn (vocaleditui.js place): the layout, the rows, the picture, the playhead ---- */
let dirtyFlag = true;
function dirty() { dirtyFlag = true; S.rowsAt = 0; }
function height(room) {
  if (!S.shown) return 0;
  if (S.fold) return P.HEAD;
  const max = Math.max(P.HEAD, Math.floor(room - 240)); // (the piano roll keeps 240 px: its toolbar, ruler, status bar and some rows)
  if (max < P.HEAD + 60) return P.HEAD;
  return Math.max(Math.min(max, P.HEAD + P.LANE * 2 + P.ROW + P.HSB + P.SPLIT), Math.min(max, Math.round(S.h)));
}
function layout(r) {
  const fold = S.fold || r.h <= P.HEAD + 2, cw = Math.max(0, Math.round(r.w - P.LW)), split = fold ? 0 : P.SPLIT, hsb = fold ? 0 : P.HSB;
  const lanes = !fold && S.lanes ? P.LANE * 2 : 0, ch = Math.max(P.HEAD, Math.round(r.h - split - hsb)), rowsTop = P.HEAD + lanes, rowsH = Math.max(0, ch - rowsTop);
  return { x: r.x, y: r.y, w: Math.round(r.w), h: Math.round(r.h), fold, cw, ch, lanes, rowsTop, rowsH, split, hsb };
}
function songEnd() {
  let end = 0;
  for (const r of S.rows) for (const B of blocksOf(r)) if (B.to > end) end = B.to;
  const p = part();
  if (p) { const M = P.meterList(p); end = Math.max(end, P.secOf(p, P.barTick(p, (M[M.length - 1].bar || 0) + 1))); for (const t of P.tempoList(p)) end = Math.max(end, P.secOf(p, t.tick)); }
  return Math.max(end, nowSec(), 20);
}
function place(r) {
  const U = A.U, el = A.el;
  if (!U || !el.root || !r) return;
  const L = S.L = layout(r);
  if (!S.checked) menuChecks();
  el.root.classList.toggle('folded', L.fold);
  const lp = S.lanes ? 'true' : 'false', fx = L.fold ? 'false' : 'true';
  if (el.lanesB._p !== lp) { el.lanesB._p = lp; el.lanesB.setAttribute('aria-pressed', lp); }
  if (el.fold._p !== fx) { el.fold._p = fx; el.fold.setAttribute('aria-expanded', fx); el.fold.title = L.fold ? 'Unfold the Arrangement' : 'Fold the Arrangement'; el.fold.setAttribute('aria-label', el.fold.title); }
  // the rows: what they are again every 150 ms at most (and at once after an event); their looks every frame they change
  if (dirtyFlag || now() - S.rowsAt > 300) { dirtyFlag = false; S.rows = rowsNow(); S.rowsAt = now(); }
  listUI();
  const p = part();
  if (p && (!(S.spp > 0) || (S.autoW && Math.abs(L.cw - S.autoW) > 40))) { // (the first look: bar 1 at the left edge, 16 bars across — again when the room changes, until the zoom is the user's)
    const bar16 = P.secOf(p, P.barTick(p, 16)), was = S.spp > 0;
    S.spp = Math.max(0.0015, Math.min(2, bar16 / Math.max(200, L.cw - 16)));
    if (!was) S.start = -8 * S.spp;
    S.autoW = L.cw;
  }
  if (!(S.spp > 0)) S.spp = 0.025;
  // the playhead: drawn where it is; the song playing past the view's right edge: the view pages on
  const t = nowSec(), G = U.G, playing = !!(G && G.playing);
  const end = songEnd(), v0 = P.clampView({ start: S.start, spp: S.spp }, L.cw, Math.max(end, t + L.cw * S.spp * 0.5));
  S.start = v0.start; S.spp = v0.spp;
  let x = (t - S.start) / S.spp;
  if (!S.drag && L.cw > 40) {
    // (pages on as the playing song reaches the right edge — not while you look elsewhere: a view scrolled away stays
    // until the playhead walks into its edge; a jump of the song out of sight brings it back)
    const jumped = S.lastNow != null && Math.abs(t - S.lastNow) > Math.max(0.5, L.cw * S.spp * 0.25), edge = L.cw - 24, moved = S.lastStart != null && Math.abs(S.start - S.lastStart) > 1e-9;
    if ((playing && !moved && !jumped && x > edge && S.lastX != null && S.lastX >= 0 && S.lastX <= edge) || (jumped && (x < 0 || x > L.cw))) { S.start = t - (playing ? 24 : L.cw * 0.25) * S.spp; x = (t - S.start) / S.spp; }
  }
  S.lastNow = t; S.lastX = x; S.lastStart = S.start;
  const ph = el.ph;
  if (x >= -1 && x <= L.cw + 1) { ph.style.display = 'block'; const tx = 'translateX(' + Math.round(x) + 'px)'; if (ph._t !== tx) { ph._t = tx; ph.style.transform = tx; } if (ph._h !== L.ch) { ph._h = L.ch; ph.style.height = L.ch + 'px'; } }
  else ph.style.display = 'none';
  const hv = el.hv;
  if (S.hover != null && (!S.drag || S.drag.k === 'seek')) { const hx = (S.hover - S.start) / S.spp; if (hx >= 0 && hx <= L.cw) { hv.style.display = 'block'; hv.style.transform = 'translateX(' + Math.round(hx) + 'px)'; hv.style.height = L.ch + 'px'; } else hv.style.display = 'none'; }
  else hv.style.display = 'none';
  // the left column's parts in their places
  el.sigL.style.display = L.lanes ? 'flex' : 'none'; el.tmpL.style.display = L.lanes ? 'flex' : 'none';
  el.sigL.style.top = P.HEAD + 'px'; el.tmpL.style.top = P.HEAD + P.LANE + 'px';
  el.rows.style.top = L.rowsTop + 'px'; el.rows.style.display = L.fold ? 'none' : 'block';
  const maxY = Math.max(0, S.rows.length * P.ROW - L.rowsH);
  if (U.choice !== S.choiceWas) { // (another part is edited — a new track, the menu, a faint note clicked in the roll: its row in sight)
    S.choiceWas = U.choice;
    const i = S.rows.findIndex(rowOn);
    if (i >= 0 && L.rowsH > 0) { if (i * P.ROW < S.y) S.y = i * P.ROW; else if ((i + 1) * P.ROW > S.y + L.rowsH) S.y = (i + 1) * P.ROW - L.rowsH; }
  }
  S.y = Math.max(0, Math.min(maxY, S.y));
  const ty = 'translateY(' + -Math.round(S.y) + 'px)';
  if (el.list._t !== ty) { el.list._t = ty; el.list.style.transform = ty; }
  // the scrollbars
  const hs = el.hs;
  hs.style.display = L.hsb ? 'block' : 'none';
  if (L.hsb) {
    const span = Math.max(end + L.cw * S.spp * 0.25, S.start + L.cw * S.spp) + 8 * S.spp, vw = L.cw * S.spp, from = -8 * S.spp, full = span - from;
    const tw = Math.max(20, Math.min(L.cw, L.cw * vw / full)), tx = (L.cw - tw) * Math.max(0, Math.min(1, (S.start - from) / Math.max(1e-9, full - vw)));
    hs.style.top = L.ch + 'px'; hs.style.width = L.cw + 'px';
    el.hst.style.width = Math.round(tw) + 'px'; el.hst.style.left = Math.round(tx) + 'px';
    S.hsGeo = { tw, from, full, vw };
  }
  const vs = el.vs;
  if (!L.fold && maxY > 0 && L.rowsH > 20) {
    vs.style.display = 'block'; vs.style.top = L.rowsTop + 'px'; vs.style.height = L.rowsH + 'px';
    const th = Math.max(16, L.rowsH * L.rowsH / (S.rows.length * P.ROW)), ty2 = (L.rowsH - th) * S.y / maxY;
    el.vst.style.height = Math.round(th) + 'px'; el.vst.style.top = Math.round(ty2) + 'px';
    S.vsGeo = { th, maxY };
  } else vs.style.display = 'none';
  draw(L);
  if (S.typing) typingPlace();
  timeWatch();
}

/* ---- the track list (DOM): made again when what it shows changed, its looks set when they change ---- */
function listUI() {
  const el = A.el, sig = JSON.stringify(S.rows.map(r => [r.key, r.name, r.voice, r.color, r.vocal, !!r.track]));
  if (sig !== S.rowsSig) {
    S.rowsSig = sig; S.dyn = '';
    el.list.textContent = '';
    S.rows.forEach((r, i) => el.list.appendChild(rowEl(r, i)));
  }
  const dyn = JSON.stringify([A.U && A.U.choice, S.rows.map(r => (r.track ? [!!r.track._muted, !!r.track._solo, Math.round(volOf(r.track) * 10), Math.round((r.track._pan || 0) * 100)] : 0))]);
  if (dyn === S.dyn) return;
  S.dyn = dyn;
  Array.from(el.list.children || []).forEach((row, i) => {
    const r = S.rows[i];
    if (!r || !row._r) return;
    row._r = r;
    row.classList.toggle('on', rowOn(r));
    row.setAttribute('aria-selected', rowOn(r) ? 'true' : 'false');
    const t = r.track;
    if (!t) return;
    if (row._m) row._m.setAttribute('aria-pressed', t._muted ? 'true' : 'false');
    if (row._s) row._s.setAttribute('aria-pressed', t._solo ? 'true' : 'false');
    if (row._vol) knobLook(row._vol, volOf(t), -P.VOL, P.VOL, () => P.volWords(volReal(t)), '0 dB', 1);
    if (row._pan) knobLook(row._pan, t._pan || 0, -1, 1, P.panWords, 'the middle', 100);
  });
}
const volOf = t => P.dbOf(t && t._vol != null ? +t._vol : 1); // ((1.1.1, arrange) a track's volume in dB, as its knob shows it
/* ((1.1.1, round 3) … and in words: what it really is — an older project's silent track (gain 0) or one under −24 dB is not
   called −24 dB (its card says −∞ / −40 dB) */
const volReal = t => { const g = t && t._vol != null ? +t._vol : 1; return g > 0 && fin(g) ? 20 * Math.log10(g) : -Infinity; };
function knobLook(k, v, lo, hi, words, back, scale) {
  const a = P.angle(v, lo, hi) + 'deg';
  if (k._a !== a) { k._a = a; k._hand.style.setProperty('--a', a); }
  const w = words(v), tip = w + '. Drag up or down, scroll, or the arrow keys; double-click: ' + back;
  if (k.title !== tip) { k.title = tip; k.setAttribute('aria-valuetext', w); k.setAttribute('aria-valuenow', String(Math.round(v * scale * 10) / 10)); }
}
function rowEl(r, i) {
  const row = mk('div', 'va-row' + (r.vocal ? '' : ' audio'));
  row._r = r; row.dataset.i = String(i);
  row.setAttribute('role', 'option');
  row.style.setProperty('--c', r.color);
  const stripe = mk('i', 'va-stripe'), nm = mk('div', 'va-nm'), name = mk('div', 'va-name', r.name), voice = mk('div', 'va-voice' + (r.voice ? '' : ' none'));
  name.title = r.name + (r.track || (r.vocal && r.score) ? ' — double-click: rename' : '');
  voice.innerHTML = svg(r.vocal ? ICON.mic : ICON.vol);
  voice.appendChild(mk('span', '', r.voice || '(No default voice)'));
  nm.append(name, voice);
  row.append(stripe, nm);
  row.title = r.vocal ? (rowOn(r) ? 'Being edited: ' : 'Edit ') + r.name : r.name;
  row.addEventListener('click', e => { if (e.target && e.target.closest && (e.target.closest('.va-knob,.va-ms') || (!row._r.vocal && e.target.closest('.va-name')))) return; choose(row._r, false); }); // ((1.1.1, arrange) an audio track's name: double-click renames it — no word about the piano roll on the way
  name.addEventListener('dblclick', e => { e.stopPropagation(); rename(row._r, name); });
  row.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); rowMenu(row._r, e); }); // ((1.1.5, solid) Delete Track
  if (r.track) {
    const t = r.track, H = HOST();
    if (typeof H.trackVol === 'function') { const k = row._vol = knob('Volume', ICON.vol, () => volOf(t), v => H.trackVol(t, P.gainOf(v)), -P.VOL, P.VOL, 0, 0.1, 1); row.appendChild(k); } // ((1.1.1, arrange) dB, 0 in the middle; the track takes the gain)
    if (typeof H.trackPan === 'function') { const k = row._pan = knob('Pan', ICON.pan, () => t._pan || 0, v => H.trackPan(t, v), -1, 1, 0, 0.02, 100); row.appendChild(k); }
    if (typeof H.trackMute === 'function' && typeof H.trackSolo === 'function') {
      const ms = mk('div', 'va-ms');
      row._m = button('m', 'Mute ' + r.name, '', () => { mute(row._r, false); listUI(); });
      row._s = button('s', 'Solo ' + r.name, '', () => { mute(row._r, true); listUI(); });
      row._m.textContent = 'M'; row._s.textContent = 'S';
      ms.append(row._m, row._s);
      row.appendChild(ms);
    }
  }
  return row;
}
/* a knob of the app's own track volume or pan: drag up / down (150 px from end to end), the wheel, the arrow keys;
   double-click: back to def */
function knob(label, icon, get, set, lo, hi, def, step, scale) {
  const k = mk('div', 'va-knob'), kn = mk('div', 'va-kn'), hand = k._hand = mk('i', 'va-kh'), ki = mk('span', 'va-ki');
  k.tabIndex = 0; k.setAttribute('role', 'slider'); k.setAttribute('aria-label', label); k.setAttribute('aria-valuemin', String(lo * (scale || 1))); k.setAttribute('aria-valuemax', String(hi * (scale || 1)));
  ki.innerHTML = svg(icon);
  kn.appendChild(hand); k.append(kn, ki);
  // ((1.1.1, round 3) a value that is the knob's own already changes nothing: the wheel, Arrow Down or Home on an older
  // project's silent track (or one under −24 dB, shown at the bottom) made it LOUDER — set to −24 dB)
  const put = v => { const nv = Math.max(lo, Math.min(hi, Math.round(Math.round(v / step) * step * 1e6) / 1e6)); if (Math.abs(nv - get()) < 1e-9) return; set(nv); S.dyn = ''; listUI(); };
  k.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    try { k.setPointerCapture(e.pointerId); } catch (er) {}
    const y0 = e.clientY, v0 = get();
    const mv = ev => { const v = v0 + (y0 - ev.clientY) * (hi - lo) / 150; put(v0 !== def && Math.abs(v - def) < (hi - lo) / 120 ? def : v); }; // ((1.1.1, arrange) a moment's rest at 0 dB / the middle on the way past)
    const up = () => { k.removeEventListener('pointermove', mv); k.removeEventListener('pointerup', up); k.removeEventListener('pointercancel', up); try { k.blur(); } catch (er) {} };
    k.addEventListener('pointermove', mv); k.addEventListener('pointerup', up); k.addEventListener('pointercancel', up);
  });
  k.addEventListener('dblclick', e => { e.stopPropagation(); put(def); });
  k.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); put(get() + (e.deltaY < 0 ? 1 : -1) * (hi - lo) / 40); }, { passive: false });
  k.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); put(get() + d * (hi - lo) / 40); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); put(e.key === 'Home' ? lo : hi); }
  });
  k.addEventListener('click', e => e.stopPropagation());
  return k;
}
/* ((1.1.5, solid) a row's right-click menu: Delete Track — the user's "what you see in the editor is what is there". A
   vocal row: the editor's (MAPVocalUI.askDelete — a score's part goes at once and Undo brings it back; a singer's track,
   or the last track, is asked first: that can't be undone). Another track of the app's (audio, an instrument): it goes as
   the track list's × takes it (the page's trackRemove), asked first. */
function rowMenu(r, e) {
  const U = A.U, H = HOST();
  if (!r || !U) return;
  if (r.vocal) {
    let k = { why: 'This track can’t be deleted here' };
    try { if (typeof U.canDelete === 'function') k = U.canDelete(r.c) || k; } catch (er) {}
    menuOpen(e, [{ label: 'Delete Track', off: !!k.why || typeof U.askDelete !== 'function', why: k.why, fn: () => { Promise.resolve(U.askDelete(r.c)).then(() => dirty(), () => dirty()); } }]);
    return;
  }
  const can = !!r.track && typeof H.trackRemove === 'function' && typeof U.sure === 'function';
  menuOpen(e, [{ label: 'Delete Track', off: !can, why: can ? '' : 'Remove it in the track list', fn: () => U.sure('Delete “' + r.name + '”?', 'The track goes from the song. This can’t be undone.', 'Delete', () => { try { H.trackRemove(r.track); } catch (er) {} dirty(); }) }]);
}
/* a row's name typed anew: a part of a score (the page's partName), or ((1.1.1, arrange) a track — a singer's or any other:
   its own name (the page's trackName), kept in the project and never replaced by its voice's; empty: its file's again) */
function rename(r, nameEl, where) {
  const H = HOST();
  if (!r) return;
  const box = nameEl && nameEl.getBoundingClientRect ? nameEl.getBoundingClientRect() : null, rb = A.el.root.getBoundingClientRect ? A.el.root.getBoundingClientRect() : null;
  const at = where ? { x: where.x, y: where.y, w: 150, fixed: true } : { x: box && rb ? box.left - rb.left - 4 : 20, y: box && rb ? box.top - rb.top - 3 : 4, w: 150, fixed: true }; // (where: over a block's name — (1.1.1, arrange))
  if (r.vocal && r.score) {
    if (typeof H.partName !== 'function') { say('This part can’t be renamed here', 3000); return; }
    typingOpen(Object.assign({ kind: 'name', r, value: r.name }, at), v => {
      const nm = String(v || '').trim();
      if (!nm || nm === r.name) return;
      let ok = false;
      try { ok = !!H.partName(r.c.t, nm); } catch (e) { ok = false; }
      if (!ok) say('Couldn’t rename that part', 2600);
      dirty();
    });
    return;
  }
  // ((1.1.5, names) a track of a singer that holds several is called by its own name (vocaleditui.js vocalParts): renamed
  // there, in the singer — the app's track (what its one-track singers and audio show) stays as it is
  const pp = PIPE(), T = r.vocal && !r.score && r.c && r.c.target ? r.c.target : null;
  if (T && Array.isArray(T.parts) && T.parts.length > 1 && r.c.part && pp && typeof pp.renameTrack === 'function') {
    typingOpen(Object.assign({ kind: 'track', r, value: r.name }, at), v => {
      const nm = String(v == null ? '' : v).trim();
      if (!nm || nm === r.name) return;
      Promise.resolve().then(() => pp.renameTrack(T.id, r.c.part.key, nm)).then(() => dirty(), e => { say(e && typeof e.words === 'string' ? e.words : 'Couldn’t rename that track', 2600); dirty(); });
    });
    return;
  }
  const t = r.track;
  if (!t || typeof H.trackName !== 'function') { say('This track can’t be renamed here', 3000); return; }
  const was = typeof H.trackTitle === 'function' ? String(H.trackTitle(t) || '') : titleOf(t);
  typingOpen(Object.assign({ kind: 'track', r, value: was }, at), v => {
    const nm = String(v == null ? '' : v).trim();
    if (nm === was) return;
    let ok = false;
    try { ok = !!H.trackName(t, nm); } catch (e) { ok = false; }
    if (!ok) say('Couldn’t rename that track', 2600);
    dirty();
  });
}

/* ---- the picture: the ruler, the lanes and their marks, the rows' blocks ---- */
/* ((1.1.1, round 4) The canvas's colors are the editor's palette — the app's theme colors (vocaleditui.js P.SV2: dark
   and light) and its blue for what is selected; these are the dark theme's, until the editor is there. */
const C = { bg: '#1d1d1b', ruler: '#1a1a18', lane: '#1a1a18', line: '#3a3a36', bar: '#383836', beat: '#2a2a27', ink: '#c2c2bd', dim: '#9a9a93', tag: '#343432', tagOn: '#3a4753', tagInk: '#ecece6', row: '#1d1d1b', rowOn: '#242422',
  fg: '#ecece6', acc: '#7fb0e0', mute: '#4c4c49', key: '', play: '#ffffff', light: false };
function colors() {
  let S2 = null;
  try { S2 = A.U && A.U.pure && A.U.pure.SV2; } catch (e) { S2 = null; }
  if (!S2 || !S2.acc) return C.key;
  const key = [S2.rowW, S2.ink, S2.acc, S2.line, S2.play].join('|');
  if (key === C.key) return key;
  const m = A.U.pure.mix;
  Object.assign(C, { bg: S2.rowB, ruler: S2.ruler, lane: S2.ruler, line: S2.line, bar: S2.bar, beat: S2.grid, ink: S2.rulerInk, dim: S2.muted, tag: S2.surface, tagOn: m(S2.rowW, S2.acc, 0.3), tagInk: S2.ink, row: S2.rowB, rowOn: S2.rowW,
    fg: S2.ink, acc: S2.acc, mute: S2.mute, key, play: S2.play || '#ffffff', light: !!S2.isLight });
  try { if (A.el.root && A.el.root.style && A.el.root.style.setProperty) A.el.root.style.setProperty('--va-play', C.play); } catch (e) {} // ((1.1.1, r5 look) the playhead's color: the look's
  return key;
}
function rendNow() { // ((1.1.1, r4 render) the open part's rendering progress, or null; (r5 look) the editor's own word of it where it has one — MAPVocalUI.rendering: the same object, not while the voice is being changed)
  let r = null;
  if (A.U && 'rendering' in A.U) { try { r = A.U.rendering; } catch (e) { r = null; } }
  else { const p = PIPE(); let st = null; try { st = p && typeof p.status === 'function' ? p.status() : null; } catch (e) { st = null; } r = st && st.render; }
  return r && Array.isArray(r.waitSec) && r.waitSec.length ? r : null;
}
/* ((1.1.1) what is still to render as it really stands — the line and the paler stretch move on with the render, as in
   Studio 2 (the pipe's todoSec); an older word without it: the notes still waiting */
const rendSpans = rend => (Array.isArray(rend.todoSec) && rend.todoSec.length ? rend.todoSec : rend.waitSec);
function draw(L) {
  const el = A.el, cv = el.cv, p = part();
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const sel = (S.sel ? S.sel.kind + S.sel.at : '') + (S.gsel ? '|g' + S.gsel.key + S.gsel.id : ''), dr = S.drag && (S.drag.k === 'tempo' || S.drag.k === 'meter') ? S.drag.k + S.drag.at + ':' + S.drag.to : S.drag && /^g/.test(S.drag.k) && S.drag.to ? S.drag.k + S.drag.i + ':' + S.drag.j + ':' + S.drag.to.from + ':' + S.drag.to.to : '';
  const sig = [colors(), L.cw, L.ch, dpr, S.start, S.spp, S.y, L.lanes, L.rowsTop, S.rowsSig, A.U && A.U.choice, p ? p.tempo : null, p ? p.meter : null, A.U && A.U.session && A.U.session.version ? A.U.session.version() : 0, sel, dr, S.rows.map(r => blocksOf(r)).map(b => b.length).join(','), blockVer(), waveVer()].map(x => (x && typeof x === 'object' ? idOf(x) : String(x))).join('|');
  // ((1.1.1, r4 render; r5 look) the edited track's singer still renders a change — the pipe's status.render, the host's
  // real word: vocalpipe.js. As Studio 2 shows it: a thin light line along the lower part of the ruler over what is not
  // rendered yet, a tick down at its left end (the render's front); the track's blocks PALER there, a thin light line
  // at the front. (Round 4's dark shade with the blue foot is gone.))
  const rend = rendNow(), sig2 = sig + (rend ? '|r' + rend.v + ':' + rendSpans(rend).join(';') : '');
  if (sig2 === S.drawSig) return;
  S.drawSig = sig2;
  const W = Math.max(1, Math.round(L.cw * dpr)), H = Math.max(1, Math.round(L.ch * dpr));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = L.cw + 'px'; cv.style.height = L.ch + 'px'; }
  const ctx = cv.getContext ? cv.getContext('2d') : null;
  S.hits = []; S.rowBoxes = [];
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, L.cw, L.ch);
  ctx.fillStyle = C.ruler; ctx.fillRect(0, 0, L.cw, P.HEAD);
  ctx.fillStyle = C.line; ctx.fillRect(0, P.HEAD - 1, L.cw, 1);
  if (L.lanes) { ctx.fillStyle = C.lane; ctx.fillRect(0, P.HEAD, L.cw, L.lanes); ctx.fillStyle = C.line; ctx.fillRect(0, P.HEAD + P.LANE - 1, L.cw, 1); ctx.fillRect(0, P.HEAD + 2 * P.LANE - 1, L.cw, 1); }
  if (!p) return;
  const xOf = s => (s - S.start) / S.spp;
  // the rows' grounds (under the lines)
  ctx.save();
  ctx.beginPath(); ctx.rect(0, L.rowsTop, L.cw, L.rowsH); ctx.clip();
  S.rows.forEach((r, i) => {
    const y = L.rowsTop + i * P.ROW - S.y;
    if (y > L.ch || y + P.ROW < L.rowsTop) return;
    if (rowOn(r)) { ctx.fillStyle = C.rowOn; ctx.fillRect(0, y, L.cw, P.ROW); }
    ctx.fillStyle = C.line; ctx.fillRect(0, y + P.ROW - 1, L.cw, 1);
  });
  ctx.restore();
  // bars and beats
  const a = Math.max(0, S.start), b = S.start + L.cw * S.spp;
  let B = P.barAt(p, Math.max(0, tickOf(a)));
  const barPx = (P.secOf(p, B.start + B.len) - P.secOf(p, B.start)) / S.spp, every = P.labelEvery(barPx, 34);
  ctx.font = '400 11px system-ui, -apple-system, "Segoe UI", sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  for (let guard = 0; guard < 4000; guard++) {
    const s0 = P.secOf(p, B.start);
    if (s0 > b) break;
    const x = Math.round(xOf(s0)), bp = (P.secOf(p, B.start + B.len) - s0) / S.spp;
    if (x >= -1) {
      ctx.fillStyle = C.bar; ctx.fillRect(x, P.HEAD - 9, 1, L.ch - P.HEAD + 9);
      if (B.bar % every === 0) { ctx.fillStyle = C.ink; ctx.fillText(String(B.bar + 1), x + 7, P.HEAD / 2 + 0.5); ctx.fillStyle = C.line; ctx.fillRect(x, 3, 1, P.HEAD - 3); }
    }
    const beat = tpqOf(p) * 4 / B.den, n = Math.round(B.len / beat);
    if (bp / n >= 10) { ctx.fillStyle = C.beat; for (let k = 1; k < n; k++) { const bx = Math.round(xOf(P.secOf(p, B.start + k * beat))); if (bx >= 0 && bx <= L.cw) ctx.fillRect(bx, P.HEAD, 1, L.ch - P.HEAD); } }
    B = P.barAt(p, B.start + B.len + 1e-6);
  }
  if (rend) { // ((1.1.1, r5 look) the ruler's line over what is still to render: "┌────", shrinking from the left
    ctx.fillStyle = C.dim; ctx.globalAlpha = 0.9;
    for (const w of rendSpans(rend)) {
      const f0 = Math.round(xOf(w[0])), wx0 = Math.max(0, f0), wx1 = Math.min(L.cw, Math.round(xOf(w[1])));
      if (!(wx1 > wx0)) continue;
      ctx.fillRect(wx0, P.HEAD - 5, wx1 - wx0, 1); // (under the bar numbers)
      if (f0 >= 0) ctx.fillRect(f0, P.HEAD - 5, 1, 5 + L.lanes);
    }
    ctx.globalAlpha = 1;
  }
  // the blocks
  ctx.save();
  ctx.beginPath(); ctx.rect(0, L.rowsTop, L.cw, L.rowsH); ctx.clip();
  // ((1.1.5, speed) the blocks' names' font, once: it was set inside each block's own save / restore — read anew for every
  // block of every row at every redraw (a font is parsed when it is set), most of a redraw while a note was dragged
  ctx.font = '600 10px system-ui, -apple-system, "Segoe UI", sans-serif';
  S.rows.forEach((r, i) => {
    const y = L.rowsTop + i * P.ROW - S.y;
    S.rowBoxes.push({ i, y0: y, y1: y + P.ROW });
    if (y > L.ch || y + P.ROW < L.rowsTop) return;
    const on = rowOn(r), list = blocksOf(r), top = y + 4, h = P.ROW - 9, D = S.drag && S.drag.i === i && /^g/.test(S.drag.k) ? S.drag : null;
    list.forEach((Bk, j) => {
      const x0 = xOf(Bk.from), x1 = xOf(Bk.to);
      if (x1 < -4 || x0 > L.cw + 4) return;
      const grp = !!Bk.g, bx = grp ? Math.round(x0) : Math.round(x0) - 2, bw = grp ? Math.max(4, Math.round(x1 - x0)) : Math.max(6, Math.round(x1 - x0) + 4);
      const sel = grp && S.gsel && S.gsel.key === r.key && S.gsel.id === Bk.g.id, muted = grp && !!Bk.g.mute, moving = D && D.moved && (D.j === j || (grp && D.Bk.g && D.Bk.g.id === Bk.g.id));
      S.hits.push({ kind: 'block', i, j, x0: bx, x1: bx + bw, y0: top, y1: top + h, Bk });
      ctx.globalAlpha = (Bk.audio ? 0.32 : on ? 0.5 : 0.34) * (muted ? 0.4 : 1) * (moving ? 0.45 : 1);
      ctx.fillStyle = muted ? C.mute : r.color; ctx.beginPath(); roundRect(ctx, bx, top, bw, h, 3); ctx.fill();
      ctx.globalAlpha = (on ? 1 : 0.75) * (moving ? 0.5 : 1); ctx.strokeStyle = sel ? C.fg : muted ? C.dim : r.color; ctx.lineWidth = sel ? 2 : on ? 1.5 : 1; ctx.beginPath(); roundRect(ctx, bx + 0.5, top + 0.5, bw - 1, h - 1, 3); ctx.stroke();
      ctx.globalAlpha = 1;
      if (Bk.audio && r.track) drawWave(ctx, r.track, Bk, bx, bw, top, h, L, on, muted); // ((1.1.2) an audio track's waveform
      if (Bk.notes.length) { // (its notes, small: their place and pitch)
        const span = Math.max(6, Bk.hi - Bk.lo), y0 = top + 13, nh = h - 16;
        ctx.fillStyle = C.fg; ctx.globalAlpha = muted ? 0.45 : on ? 1 : 0.75;
        let lastX = -1e9;
        for (const n of Bk.notes) {
          const nx0 = xOf(n.s), nx1 = xOf(n.e);
          if (nx1 < 0 || nx0 > L.cw) continue;
          if (nx1 - lastX < 0.3 && Bk.notes.length > 2000) continue;
          lastX = nx1;
          const ny = y0 + (Bk.hi - n.p + (span - (Bk.hi - Bk.lo)) / 2) / span * (nh - 2);
          ctx.fillRect(nx0, Math.round(ny), Math.max(1, nx1 - nx0 - 0.5), 2);
        }
        ctx.globalAlpha = 1;
      }
      if (on && rend && !Bk.audio) { // ((1.1.1, r4 render; r5 look) paler where the singer has not rendered it yet, a thin light line at the front
        ctx.save(); ctx.beginPath(); roundRect(ctx, bx, top, bw, h, 3); ctx.clip();
        for (const w of rendSpans(rend)) {
          const f0 = xOf(w[0]), wx0 = Math.max(bx, f0), wx1 = Math.min(bx + bw, xOf(w[1]));
          if (!(wx1 > wx0)) continue;
          ctx.globalAlpha = C.light ? 0.5 : 0.2; ctx.fillStyle = '#ffffff'; ctx.fillRect(wx0, top, wx1 - wx0, h);
          if (f0 >= bx) { ctx.globalAlpha = 0.85; ctx.fillStyle = C.light ? C.dim : C.fg; ctx.fillRect(Math.round(f0), top, 1, h); }
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
      if (!grp || Bk.g.main ? j === 0 || bw > 80 : bw > 14) { // (its name in the corner; (1.1.1, arrange) a group's own, a linked one's mark after it)
        ctx.save(); ctx.beginPath(); ctx.rect(bx, top, bw, h); ctx.clip();
        ctx.fillStyle = muted ? C.dim : C.fg; ctx.textBaseline = 'top'; // ((1.1.5, speed) its font set once for all the blocks, above
        const label = grp ? P.groupName(Bk.g, r.name) : r.name, lx = Math.max(bx, 0) + 5;
        ctx.fillText(label, lx, top + 2);
        if (grp && Bk.g.shared > 1) { const lw = ctx.measureText(label).width; linkMark(ctx, lx + lw + 5, top + 3); }
        ctx.restore();
      }
      if (moving && D.to) { // (where it goes: its outline there — every block of the same group, the track's own notes' phrases)
        const sh = D.j === j ? 0 : D.to.from - D.Bk.from, gx0 = Math.round(xOf(D.j === j ? D.to.from : Bk.from + sh)), gx1 = Math.round(xOf(D.j === j ? D.to.to : Bk.to + sh));
        ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = C.fg; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.95;
        ctx.fillStyle = r.color; ctx.globalAlpha = 0.3; ctx.beginPath(); roundRect(ctx, gx0, top, Math.max(4, gx1 - gx0), h, 3); ctx.fill();
        ctx.globalAlpha = 0.95; ctx.beginPath(); roundRect(ctx, gx0 + 0.5, top + 0.5, Math.max(3, gx1 - gx0 - 1), h - 1, 3); ctx.stroke();
        ctx.restore();
      }
    });
  });
  ctx.restore();
  // the marks in the lanes
  if (L.lanes) {
    ctx.font = '400 11px system-ui, -apple-system, "Segoe UI", sans-serif'; ctx.textBaseline = 'middle';
    const tag = (x, y, text, pent, on, ghost) => {
      const tw = Math.ceil(ctx.measureText(text).width) + 12, th = P.LANE - 6, ty = y + 3, tx = Math.round(x) + 1;
      ctx.globalAlpha = ghost ? 0.55 : 1;
      ctx.fillStyle = on ? C.tagOn : C.tag;
      ctx.beginPath();
      if (pent) { ctx.moveTo(tx, ty); ctx.lineTo(tx + tw, ty); ctx.lineTo(tx + tw + 6, ty + th / 2); ctx.lineTo(tx + tw, ty + th); ctx.lineTo(tx, ty + th); ctx.closePath(); }
      else roundRect(ctx, tx, ty, tw, th, 2);
      ctx.fill();
      if (on) { ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.fillStyle = C.tagInk; ctx.textAlign = 'left'; ctx.fillText(text, tx + 6, ty + th / 2 + 0.5);
      ctx.globalAlpha = 1;
      return { x0: tx, x1: tx + tw + (pent ? 6 : 0), y0: ty, y1: ty + th };
    };
    const M = P.meterList(p), T = P.tempoList(p), D = S.drag;
    for (const m of M) {
      const x = xOf(P.secOf(p, P.barTick(p, m.bar)));
      if (x > L.cw || x < -80) continue;
      const moving = D && D.k === 'meter' && D.at === m.bar && D.to != null;
      const box = tag(x, P.HEAD, m.num + '/' + m.den, true, S.sel && S.sel.kind === 'meter' && S.sel.at === m.bar, moving);
      S.hits.push(Object.assign({ kind: 'meter', at: m.bar, first: m.bar === 0 }, box));
    }
    for (const t of T) {
      const x = xOf(P.secOf(p, t.tick));
      if (x > L.cw || x < -80) continue;
      const moving = D && D.k === 'tempo' && D.at === t.tick && D.to != null;
      const box = tag(x, P.HEAD + P.LANE, P.fmtBpm(t.bpm), false, S.sel && S.sel.kind === 'tempo' && S.sel.at === t.tick, moving);
      S.hits.push(Object.assign({ kind: 'tempo', at: t.tick, first: t.tick === 0 }, box));
    }
    if (D && D.to != null && (D.k === 'tempo' || D.k === 'meter')) { // (where the dragged mark goes)
      const x = D.k === 'tempo' ? xOf(P.secOf(p, D.to)) : xOf(P.secOf(p, P.barTick(p, D.to)));
      const m = D.k === 'meter' ? M.find(z => z.bar === D.at) : null, t0 = D.k === 'tempo' ? T.find(z => z.tick === D.at) : null;
      if (m || t0) tag(x, D.k === 'meter' ? P.HEAD : P.HEAD + P.LANE, m ? m.num + '/' + m.den : P.fmtBpm(t0.bpm), !!m, true, false);
      ctx.globalAlpha = 0.6; ctx.fillStyle = C.acc; ctx.fillRect(Math.round(x), P.HEAD, 1, L.ch - P.HEAD); ctx.globalAlpha = 1;
    }
  }
}
function roundRect(ctx, x, y, w, h, r) { if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
/* ((1.1.1, arrange) a linked group's mark (Studio 2 shows one: the group is placed more than once) — two links of a chain */
function linkMark(ctx, x, y) {
  ctx.save(); ctx.strokeStyle = C.fg; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.9;
  ctx.beginPath(); roundRect(ctx, x + 0.5, y + 1.5, 7, 5, 2.5); ctx.stroke();
  ctx.beginPath(); roundRect(ctx, x + 4.5, y + 3.5, 7, 5, 2.5); ctx.stroke();
  ctx.restore();
}
const IDS = new WeakMap();
let idN = 0;
const idOf = o => { if (!IDS.has(o)) IDS.set(o, ++idN); return '#' + IDS.get(o); };
/* ((1.1.2) An audio track's WAVEFORM in its block — the user's "in an audio track in the editor, it shows the waveform of
   the audio instead of it being blank": the page's peaks of its file (index.html trackWave: the loudest of each 1/100 s,
   0 … 255; asked for the first time here, they come a moment later — waveVer() then says to draw again), stretched over
   the block as the track plays (its speed, its place): one bar a pixel, the loudest peak under it, up and down from the
   middle. Drawn only when the Arrangement is (its drawSig): nothing per frame. */
function waveVer() { const H = HOST(); try { return typeof H.waveVer === 'function' ? H.waveVer() : 0; } catch (e) { return 0; } }
function drawWave(ctx, track, Bk, bx, bw, top, h, L, on, muted) {
  const H = HOST();
  let W = null;
  try { W = typeof H.wave === 'function' ? H.wave(track) : null; } catch (e) { W = null; }
  const pk = W && W.peaks, n = pk ? pk.length : 0, span = Bk.to - Bk.from;
  if (!n || !(span > 0)) return;
  const xa = Math.max(Math.ceil(bx + 1), 0), xb = Math.min(Math.floor(bx + bw - 1), L.cw), mid = top + h / 2, amp = Math.max(1, h / 2 - 3), k = n / span;
  ctx.save(); ctx.beginPath(); roundRect(ctx, bx, top, bw, h, 3); ctx.clip();
  ctx.fillStyle = C.fg; ctx.globalAlpha = muted ? 0.3 : on ? 0.7 : 0.55;
  for (let x = xa; x < xb; x++) {
    const t0 = S.start + x * S.spp - Bk.from, i0 = Math.max(0, Math.floor(t0 * k)), i1 = Math.min(n, Math.max(i0 + 1, Math.ceil((t0 + S.spp) * k)));
    let m = 0;
    for (let i = i0; i < i1; i++) if (pk[i] > m) m = pk[i];
    if (!m) continue;
    const hh = Math.max(0.5, m / 255 * amp);
    ctx.fillRect(x, mid - hh, 1, hh * 2);
  }
  ctx.restore();
}
function blockVer() { let s = ''; for (const r of S.rows) { const h = S.blk.get(r.key); s += h && h.out ? idOf(h.out) : '-'; } return s; }

/* ---- the mouse over the timeline ---- */
function at(e) {
  const rb = A.el.right.getBoundingClientRect(), x = e.clientX - rb.left, y = e.clientY - rb.top, L = S.L || {};
  const zone = y < P.HEAD ? 'ruler' : L.lanes && y < P.HEAD + P.LANE ? 'meter' : L.lanes && y < P.HEAD + 2 * P.LANE ? 'tempo' : y < (L.ch || 0) ? 'rows' : 'none';
  return { x, y, zone, sec: S.start + x * S.spp };
}
const hitAt = (a, kind) => { for (let k = S.hits.length - 1; k >= 0; k--) { const h = S.hits[k], m = h.kind === 'block' ? 5 : 2; if ((!kind || h.kind === kind) && a.x >= h.x0 - m && a.x <= h.x1 + m && a.y >= h.y0 - 1 && a.y <= h.y1 + 1) return h; } return null; }; // ((1.1.1, arrange) the one drawn last — on top — first
const rowAt = a => { const L = S.L; if (!L || a.zone !== 'rows') return null; const i = Math.floor((a.y - L.rowsTop + S.y) / P.ROW); return i >= 0 && i < S.rows.length ? i : null; };
/* where a click on the ruler puts the playhead: on the beat while the beats are 8 px apart, else on the bar; Alt: there */
function snapSec(sec, e) {
  const p = part();
  if (!p || (e && e.altKey)) return Math.max(0, sec);
  const t = Math.max(0, tickOf(Math.max(0, sec))), B = P.barAt(p, t), beat = tpqOf(p) * 4 / B.den, bpx = (P.secOf(p, B.start + beat) - P.secOf(p, B.start)) / S.spp;
  if (bpx >= 8) return P.secOf(p, P.snapBeat(p, t));
  return P.secOf(p, t - B.start > B.len / 2 ? B.start + B.len : B.start);
}
function tempoTickAt(sec, e) { const p = part(), t = Math.max(0, Math.round(tickOf(Math.max(0, sec)))); return e && e.altKey ? t : P.snapBeat(p, t); }
function barAtSec(sec) { const p = part(), t = Math.max(0, tickOf(Math.max(0, sec))), B = P.barAt(p, t); return t - B.start > B.len / 2 ? B.bar + 1 : B.bar; }
function wire() {
  const el = A.el, cv = el.cv, root = el.root;
  cv.addEventListener('pointermove', e => {
    const a = at(e), D = S.drag;
    if (D) { dragMove(D, a, e); return; }
    if (a.zone === 'ruler') { S.hover = snapSec(a.sec, e); cv.style.cursor = 'pointer'; }
    else {
      S.hover = null;
      const h = hitAt(a), gb = h && h.kind === 'block' && h.Bk && h.Bk.g && S.rows[h.i] && S.rows[h.i].vocal ? h : null;
      cv.style.cursor = h && (h.kind === 'tempo' || h.kind === 'meter') ? (h.first ? 'pointer' : 'ew-resize') : gb ? (edgeOf(gb, a) ? 'ew-resize' : 'grab') : h && h.kind === 'block' ? 'pointer' : a.zone === 'rows' && rowAt(a) != null ? 'pointer' : 'default';
      const tip = gb ? groupTip(gb.Bk.g, S.rows[gb.i]) + (gb.Bk.hidden ? ' · ' + gb.Bk.hidden + ' note' + (gb.Bk.hidden > 1 ? 's' : '') + ' outside it: hidden, not sung (make it longer to bring ' + (gb.Bk.hidden > 1 ? 'them' : 'it') + ' back)' : '') : '';
      if (cv.title !== tip) cv.title = tip;
    }
  });
  cv.addEventListener('pointerleave', () => { if (!S.drag || S.drag.k !== 'seek') S.hover = null; });
  cv.addEventListener('pointerdown', e => {
    e.stopPropagation();
    menuClose(); if (S.typing) typingClose(true);
    if (e.button !== 0) return;
    const a = at(e);
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    if (a.zone === 'ruler') { const s = snapSec(a.sec, e); S.hover = s; S.drag = { k: 'seek', last: 0 }; seek(s); return; }
    if (a.zone === 'meter' || a.zone === 'tempo') {
      const h = hitAt(a, a.zone);
      S.sel = h ? { kind: h.kind, at: h.at } : null;
      if (h && !h.first) S.drag = { k: h.kind, at: h.at, x0: a.x, to: null };
      dirty();
      return;
    }
    S.sel = null;
    if (a.zone === 'rows') {
      const i = rowAt(a), r = i != null ? S.rows[i] : null, h = hitAt(a, 'block');
      // ((1.1.1, arrange — round 2) a note group: selected; dragged — moved, or by an edge resized (it is done on the release)
      if (r && r.vocal && h && h.i === i && h.Bk && h.Bk.g) {
        S.gsel = { key: r.key, id: h.Bk.g.id };
        const ed = edgeOf(h, a);
        S.drag = { k: ed ? 'g' + ed : 'gmove', i, j: h.j, r, Bk: h.Bk, x0: a.x, sec0: a.sec, moved: false, to: null };
        if (!rowOn(r)) choose(r, false);
        dirty();
        return;
      }
      if (S.gsel) { S.gsel = null; dirty(); }
      if (r) choose(r, false);
    }
  });
  cv.addEventListener('pointerup', e => { const D = S.drag; S.drag = null; if (D) dragEnd(D, at(e), e); });
  cv.addEventListener('pointercancel', () => { S.drag = null; dirty(); });
  cv.addEventListener('dblclick', e => {
    e.stopPropagation();
    const a = at(e), p = part();
    if (!p) return;
    if (a.zone === 'meter' || a.zone === 'tempo') {
      const h = hitAt(a, a.zone);
      if (h) { editMark(h.kind, h.at); return; }
      if (a.zone === 'tempo') { const tick = tempoTickAt(a.sec, e), T = P.tempoList(p); typingOpen({ kind: 'tempo', at: tick, add: true, value: P.fmtBpm(T[P.markAt(T, tick)].bpm), x: Math.round((P.secOf(p, tick) - S.start) / S.spp) + P.LW, y: P.HEAD + P.LANE + 2 }, v => markSet('tempo', tick, v)); }
      else { const bar = Math.max(0, barAtSec(a.sec)), M = P.meterList(p), m = M[P.markAt(M, bar, 'bar')]; typingOpen({ kind: 'meter', at: bar, add: true, value: m.num + '/' + m.den, x: Math.round((P.secOf(p, P.barTick(p, bar)) - S.start) / S.spp) + P.LW, y: P.HEAD + 2 }, v => markSet('meter', bar, v)); }
      return;
    }
    if (a.zone === 'rows') {
      const i = rowAt(a), h = hitAt(a, 'block'), r = i != null ? S.rows[i] : null;
      // ((1.1.1, arrange) a double-click on a group's name: rename it, as in Studio 2; elsewhere on it: the piano roll shows it
      if (r && r.vocal && h && h.i === i && h.Bk && h.Bk.g && a.y - h.y0 <= 15) { groupRename(r, h.Bk, h); return; }
      if (i != null) choose(S.rows[i], !!h);
    }
  });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    const a = at(e), p = part();
    if (a.zone === 'rows') { // ((1.1.1, arrange) a note group's menu: Rename…, Mute / Unmute Group, Delete Group, Show in the Piano Roll
      const i = rowAt(a), h = hitAt(a, 'block'), r = i != null ? S.rows[i] : null;
      if (r && !(r.vocal && h && h.i === i && h.Bk && h.Bk.g)) { rowMenu(r, e); return; } // ((1.1.5, solid) beside the groups: the track's own menu (Delete Track)
      if (!r || !r.vocal || !h || h.i !== i || !h.Bk || !h.Bk.g) return;
      const g = h.Bk.g, can = P.can(g);
      S.gsel = { key: r.key, id: g.id }; dirty();
      if (!rowOn(r)) choose(r, false);
      menuOpen(e, [
        { label: 'Rename…', off: !(can.name || r.score || r.track), fn: () => groupRename(r, h.Bk, h) },
        { label: g.mute ? 'Unmute Group' : 'Mute Group', off: !can.mute, fn: () => groupApply(r, { t: 'group', id: g.id, mute: !g.mute }, g.mute ? 'Unmute Group' : 'Mute Group') },
        { label: 'Delete Group', off: !can.del, fn: () => groupDelete(r, g) },
        { label: 'Show in the Piano Roll', fn: () => choose(r, true) },
      ]);
      return;
    }
    if (!p || (a.zone !== 'meter' && a.zone !== 'tempo')) return;
    const h = hitAt(a, a.zone), kind = a.zone;
    if (h) { S.sel = { kind, at: h.at }; dirty(); menuOpen(e, [{ label: 'Edit…', fn: () => editMark(kind, h.at) }, { label: 'Delete', off: h.first, fn: () => markDel(kind, h.at) }]); }
    else {
      const tick = tempoTickAt(a.sec, e), bar = Math.max(0, barAtSec(a.sec));
      menuOpen(e, [{ label: kind === 'tempo' ? 'Add a Tempo Mark Here…' : 'Add a Time Signature Here…', fn: () => {
        if (kind === 'tempo') { const T = P.tempoList(p); typingOpen({ kind, at: tick, add: true, value: P.fmtBpm(T[P.markAt(T, tick)].bpm), x: Math.round((P.secOf(p, tick) - S.start) / S.spp) + P.LW, y: P.HEAD + P.LANE + 2 }, v => markSet('tempo', tick, v)); }
        else { const M = P.meterList(p), m = M[P.markAt(M, bar, 'bar')]; typingOpen({ kind, at: bar, add: true, value: m.num + '/' + m.den, x: Math.round((P.secOf(p, P.barTick(p, bar)) - S.start) / S.spp) + P.LW, y: P.HEAD + 2 }, v => markSet('meter', bar, v)); }
      } }]);
    }
  });
  // the wheel: the rows (Shift or sideways: the song), Ctrl: the zoom around the mouse — never the page's own scroll of the song
  const wheel = e => {
    e.preventDefault(); e.stopPropagation();
    const L = S.L;
    if (!L) return;
    const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1, rb = el.right.getBoundingClientRect(), x = Math.max(0, Math.min(L.cw, e.clientX - rb.left));
    if (e.ctrlKey || e.metaKey) { const v = P.zoomAt({ start: S.start, spp: S.spp }, x, Math.exp((e.deltaY || e.deltaX) * k * 0.0022)); S.start = v.start; S.spp = v.spp; S.autoW = 0; dirty(); return; }
    const maxY = Math.max(0, S.rows.length * P.ROW - L.rowsH);
    const side = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || (!maxY && !(e.target && e.target.closest && e.target.closest('.va-left')));
    if (side) { S.start += (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX || e.deltaY) * k * S.spp; dirty(); return; }
    S.y = Math.max(0, Math.min(maxY, S.y + e.deltaY * k * 0.6));
    dirty();
  };
  root.addEventListener('wheel', wheel, { passive: false });
  root.addEventListener('pointerdown', e => e.stopPropagation()); // (not the roll's: nothing under the Arrangement is pressed)
  root.addEventListener('contextmenu', e => e.preventDefault());
  // the scrollbars
  el.hst.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    try { el.hst.setPointerCapture(e.pointerId); } catch (er) {}
    el.hst.classList.add('drag');
    const x0 = e.clientX, s0 = S.start, g = S.hsGeo || { tw: 20, full: 1, vw: 1 }, L = S.L;
    const mv = ev => { const room = Math.max(1, L.cw - g.tw); S.start = s0 + (ev.clientX - x0) / room * Math.max(0, g.full - g.vw); dirty(); };
    const up = () => { el.hst.classList.remove('drag'); el.hst.removeEventListener('pointermove', mv); el.hst.removeEventListener('pointerup', up); el.hst.removeEventListener('pointercancel', up); };
    el.hst.addEventListener('pointermove', mv); el.hst.addEventListener('pointerup', up); el.hst.addEventListener('pointercancel', up);
  });
  el.hs.addEventListener('pointerdown', e => { if (e.target !== el.hs) return; e.stopPropagation(); const L = S.L, rb = el.hs.getBoundingClientRect(), x = e.clientX - rb.left, tx = parseFloat(el.hst.style.left) || 0; S.start += (x < tx ? -1 : 1) * L.cw * S.spp * 0.9; dirty(); });
  el.vst.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    try { el.vst.setPointerCapture(e.pointerId); } catch (er) {}
    el.vst.classList.add('drag');
    const y0 = e.clientY, s0 = S.y, g = S.vsGeo || { th: 16, maxY: 0 }, L = S.L;
    const mv = ev => { S.y = Math.max(0, Math.min(g.maxY, s0 + (ev.clientY - y0) / Math.max(1, L.rowsH - g.th) * g.maxY)); dirty(); };
    const up = () => { el.vst.classList.remove('drag'); el.vst.removeEventListener('pointermove', mv); el.vst.removeEventListener('pointerup', up); el.vst.removeEventListener('pointercancel', up); };
    el.vst.addEventListener('pointermove', mv); el.vst.addEventListener('pointerup', up); el.vst.addEventListener('pointercancel', up);
  });
  // the splitter: the Arrangement taller or lower (kept)
  el.split.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    try { el.split.setPointerCapture(e.pointerId); } catch (er) {}
    el.split.classList.add('drag');
    const y0 = e.clientY, h0 = S.L ? S.L.h : S.h;
    const mv = ev => { S.h = Math.max(P.HEAD + P.LANE * 2 + P.ROW + P.HSB + P.SPLIT, Math.min(1200, h0 + ev.clientY - y0)); dirty(); };
    const up = () => { el.split.classList.remove('drag'); savePrefs(); el.split.removeEventListener('pointermove', mv); el.split.removeEventListener('pointerup', up); el.split.removeEventListener('pointercancel', up); };
    el.split.addEventListener('pointermove', mv); el.split.addEventListener('pointerup', up); el.split.addEventListener('pointercancel', up);
  });
  // the value typed over a mark or a name
  el.inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.isComposing === true || e.keyCode === 229) return; // ((1.1.5, solid) an input method's own Enter / Escape (Japanese, Chinese, Korean typing): the box stays open — it took the half-made name
    if (e.key === 'Enter') { e.preventDefault(); typingClose(true); }
    else if (e.key === 'Escape') { e.preventDefault(); typingClose(false); }
  });
  el.inp.addEventListener('blur', () => { if (S.typing) typingClose(true); });
  el.inp.addEventListener('pointerdown', e => e.stopPropagation());
  // a selected mark: Delete removes it, Escape lets it go (before the editor's own keys: its Delete is the notes')
  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (S.menu && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); menuClose(); return; } // ((1.1.1, arrange) Esc closes the right-click menu
    if ((!S.sel && !S.gsel) || S.typing || !A.U || !A.U.active) return;
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault(); e.stopPropagation();
      if (S.sel) { const s = S.sel; S.sel = null; markDel(s.kind, s.at); return; }
      const r = S.rows.find(x => x.key === S.gsel.key), B = r ? blocksOf(r).find(b => b.g && b.g.id === S.gsel.id) : null; // ((1.1.1, arrange) a selected note group: Delete deletes it
      if (r && B) groupDelete(r, B.g);
    }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); S.sel = null; S.gsel = null; dirty(); }
  }, true);
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('pointerdown', e => {
    if (A.el.menu && !A.el.menu.hidden && !(A.el.menu.contains && A.el.menu.contains(e.target))) menuClose();
    if ((S.sel || S.gsel) && !(root.contains && root.contains(e.target)) && !(A.el.menu && A.el.menu.contains && A.el.menu.contains(e.target))) { S.sel = null; S.gsel = null; dirty(); }
  }, true);
}
function dragMove(D, a, e) {
  if (/^g/.test(D.k)) { groupDrag(D, a, e); return; } // ((1.1.1, arrange) a note group moved or resized
  const p = part();
  if (!p) return;
  if (D.k === 'seek') { const s = snapSec(a.sec, e); S.hover = s; if (now() - D.last > 40) { D.last = now(); seek(s); } return; }
  if (Math.abs(a.x - D.x0) < 3 && D.to == null) return;
  const to = D.k === 'tempo' ? tempoTickAt(a.sec, e) : Math.max(1, barAtSec(a.sec));
  if (to !== D.to) { D.to = to; S.drawSig = ''; }
}
function dragEnd(D, a, e) {
  if (/^g/.test(D.k)) { groupDrop(D, e); return; } // ((1.1.1, arrange; 1.1.5: e — where a question about it shows)
  if (D.k === 'seek') { seek(snapSec(a.sec, e)); return; }
  const p = part();
  if (!p || D.to == null) { dirty(); return; }
  if (D.k === 'tempo') { const L = P.movedTempo(P.tempoList(p), D.at, Math.max(1, D.to)); if (L) { applyTime(L, null, 'Move Tempo'); S.sel = { kind: 'tempo', at: Math.max(1, D.to) }; } }
  else { const L = P.movedMeter(P.meterList(p), D.at, D.to); if (L) { applyTime(null, L, 'Move Time Signature'); S.sel = { kind: 'meter', at: D.to }; } }
  dirty();
}
function editMark(kind, atv) {
  const p = part();
  if (!p) return;
  if (kind === 'tempo') { const t = P.tempoList(p).find(x => x.tick === atv); if (!t) return; typingOpen({ kind, at: atv, value: P.fmtBpm(t.bpm), x: Math.round((P.secOf(p, atv) - S.start) / S.spp) + P.LW, y: P.HEAD + P.LANE + 2 }, v => markSet('tempo', atv, v)); }
  else { const m = P.meterList(p).find(x => x.bar === atv); if (!m) return; typingOpen({ kind, at: atv, value: m.num + '/' + m.den, x: Math.round((P.secOf(p, P.barTick(p, atv)) - S.start) / S.spp) + P.LW, y: P.HEAD + 2 }, v => markSet('meter', atv, v)); }
}
function markSet(kind, atv, text) {
  const p = part();
  if (!p) return false;
  if (kind === 'tempo') {
    const R = tempoNow(), bpm = P.parseBpm(text, [R.lo, R.hi]); // ((1.1.5, solid round 3) the singer's range — said by name where it is the narrower
    if (bpm == null) { say(R.who ? R.words : 'Type a tempo from ' + R.lo + ' to ' + R.hi, 2600); return false; }
    const T = P.tempoList(p), was = T.find(t => t.tick === atv);
    if (was && Math.abs(was.bpm - bpm) < 0.005) return true;
    S.sel = { kind, at: atv };
    return applyTime(P.withTempo(T, atv, bpm), null, was ? 'Tempo' : 'Add Tempo');
  }
  const m = P.parseMeter(text);
  if (!m) { say('Type a time signature such as 4/4, 3/4 or 6/8', 2600); return false; }
  const M = P.meterList(p), was = M.find(x => x.bar === atv);
  if (was && was.num === m.num && was.den === m.den) return true;
  S.sel = { kind, at: atv };
  return applyTime(null, P.withMeter(M, atv, m.num, m.den), was ? 'Time Signature' : 'Add Time Signature');
}
function markDel(kind, atv) {
  const p = part();
  if (!p) return false;
  if (!(atv > 0)) { say(kind === 'tempo' ? 'The first tempo is the song’s: change it, it can’t go' : 'The first time signature is the song’s: change it, it can’t go', 3000); return false; }
  const L = kind === 'tempo' ? P.withoutTempo(P.tempoList(p), atv) : P.withoutMeter(P.meterList(p), atv);
  if (!L) return false;
  if (S.sel && S.sel.kind === kind && S.sel.at === atv) S.sel = null;
  return kind === 'tempo' ? applyTime(L, null, 'Delete Tempo') : applyTime(null, L, 'Delete Time Signature');
}
/* ---- (1.1.1, arrange — round 2) NOTE GROUPS, as Studio 2's Arrangement has them (its manual, Note Groups): a block is
   a group (vocaledit.js NOTE GROUPS). Drag it: it moves, its notes and curves with it (snapped to the Arrangement's grid —
   View → Arrangement → Grid and Snapping; Alt, or Studio 2's Ctrl+Alt: off the grid); drag an edge: its length (its
   stretch: a note left outside is hidden — kept, not sung — and comes back when the group is made longer again);
   double-click its name: rename it (a linked group — placed more than once — shares its name); right-click: Rename…,
   Mute / Unmute Group, Delete Group, Show in the Piano Roll; a click selects it (Delete deletes it, Esc lets it go).
   Each is ONE step of the editor's Undo, and what the singer's project gets is what Studio 2 writes (vefmt-sv.js:
   the reference's blickOffset / blickAbsoluteBegin / End, the library group's name, its mute; vefmt-v7.js: the part's
   pos / duration / name / mute). A part of another track: chosen at the press, changed once it is open. What can't be
   done shows grayed with why: the track's own group (Studio 2 itself keeps no notes there) has no edges, no name and
   isn't deleted; VOCALOID's part grows to its notes and stays; VoiSona's notes and a score's part are one group of the
   part, moved with all of it — ((1.1.5) VoiSona's song, named after the track, is cut at its edges: snugDrop). ---- */
function edgeOf(h, a) {
  const g = h && h.Bk && h.Bk.g;
  if (!g || !P.can(g).size) return '';
  const z = h.x1 - h.x0 < 24 ? Math.max(3, Math.floor((h.x1 - h.x0) / 4)) : 8; // ((1.1.1) the user's "so difficult to resize": 8 px inside the edge, 5 outside (was 6 and 2)
  if (a.x <= h.x0 + z && a.x >= h.x0 - 5) return 'lo';
  if (a.x >= h.x1 - z && a.x <= h.x1 + 5) return 'hi';
  return '';
}
function groupTip(g, r) {
  const can = P.can(g);
  return P.groupName(g, r && r.name) + (g.mute ? ' (muted)' : '') + (g.shared > 1 ? ' · linked: placed ' + g.shared + ' times' : '') + ' — drag: move it' + (can.size ? (g.snug ? ', its edges: cut it (the notes outside are deleted)' : ', its edges: its length') : '') + // ((1.1.5) VoiSona's song: no length of its own
    ' (Alt: off the grid)' + (can.name || (r && (r.score || r.track)) ? ' · double-click its name: rename' : '') + ' · right-click: more';
}
/* the place a group's start or edge snaps to: Adaptive (on the beat while the beats are 8 px apart, else on the bar), a
   bar, or a note value; Alt: anywhere */
P.GRIDS = ['adaptive', 'bar', '1/4', '1/8', '1/16', '1/32', '1/8t', '1/16t'];
function gridTick(p, tick, e) {
  tick = Math.max(0, tick);
  if (!p || (e && e.altKey)) return Math.round(tick);
  const div = S.grid || 'adaptive', V = VE();
  if (div === 'adaptive') {
    const B = P.barAt(p, tick), beat = tpqOf(p) * 4 / B.den, bpx = (P.secOf(p, B.start + beat) - P.secOf(p, B.start)) / S.spp;
    if (bpx >= 8) return P.snapBeat(p, tick);
    return Math.round(tick - B.start > B.len / 2 ? B.start + B.len : B.start);
  }
  if (V && typeof V.snap === 'function') return V.snap(p, tick, div);
  return P.snapBeat(p, tick);
}
function groupDrag(D, a, e) {
  if (!D.moved && Math.abs(a.x - D.x0) < 3) return;
  D.moved = true;
  const Bk = D.Bk, p = Bk.part || part();
  if (!p) return;
  const t0 = Bk.t0 != null ? Bk.t0 : P.tickOf(p, Bk.from), t1 = Bk.t1 != null ? Bk.t1 : P.tickOf(p, Bk.to), least = Math.max(1, Math.round(tpqOf(p) / 4));
  let from = t0, to = t1;
  if (D.k === 'gmove') { const s = gridTick(p, P.tickOf(p, Math.max(0, Bk.from + a.sec - D.sec0)), e), d = Math.max(-t0, s - t0); from = t0 + d; to = t1 + d; }
  else if (D.k === 'glo') from = Math.max(0, Math.min(gridTick(p, P.tickOf(p, Math.max(0, a.sec)), e), t1 - least));
  else to = Math.max(gridTick(p, P.tickOf(p, Math.max(0, a.sec)), e), t0 + least);
  if (D.k !== 'gmove' && Bk.g && Bk.g.snug) { // ((1.1.5) VoiSona's song: never longer than its notes (nothing would keep it)
    D.grew = D.k === 'glo' ? from < t0 : to > t1;
    from = Math.max(from, t0); to = Math.min(to, t1);
  }
  const was = D.to;
  D.to = { from: P.secOf(p, from), to: P.secOf(p, to) };
  if (!was || was.from !== D.to.from || was.to !== D.to.to) S.drawSig = '';
}
function groupDrop(D, e) {
  dirty();
  if (!D.moved || !D.to) return;
  const g = D.Bk.g, k = D.k, to = D.to, V = VE();
  if (k !== 'gmove' && g && g.snug) { snugDrop(D, e); return; } // (1.1.5)
  groupApply(D.r, live => { // (in the open part's own ticks)
    const sp = V && V.groupSpans ? V.groupSpans(live).find(s => s.g.id === g.id) : null;
    if (!sp || sp.from == null) return null;
    if (k === 'gmove') { const d = Math.round(P.tickOf(live, to.from)) - Math.round(P.tickOf(live, D.Bk.from)); return d ? { t: 'group', id: g.id, d } : false; } // (by as much as the block dragged moved)
    if (k === 'glo') return { t: 'group', id: g.id, lo: Math.round(P.tickOf(live, to.from)) };
    return { t: 'group', id: g.id, hi: Math.round(P.tickOf(live, to.to)) };
  }, k === 'gmove' ? 'Move Group' : 'Resize Group');
}
/* ((1.1.5, solid) VoiSona's song resized (a snug group — vefmt-vs.js groupOf): it has no length of its own and keeps no
   hidden note, so an edge dragged in CUTS the song there — the notes that start outside are deleted, asked first (a
   small menu where the mouse let go: the count, or Cancel); dragged out (or not past a note's start) nothing changes,
   and that is said. One step of Undo ('Resize Group'). */
function snugDrop(D, e) {
  const g = D.Bk.g, k = D.k, to = D.to, V = VE(), p = D.Bk.part || part();
  const make = live => (k === 'glo' ? { t: 'group', id: g.id, lo: Math.round(P.tickOf(live, to.from)) } : { t: 'group', id: g.id, hi: Math.round(P.tickOf(live, to.to)) });
  let n = 0;
  try {
    const sp = p && V && V.groupSpans ? V.groupSpans(p).find(s => s.g.id === g.id) : null, op = p ? make(p) : null;
    if (sp && op) n = sp.notes.filter(x => (op.lo != null && x.on < op.lo) || (op.hi != null && x.on >= op.hi)).length;
  } catch (er) { n = 0; }
  if (!n) { say('VoiSona keeps no length of its own: the block is as long as its notes', 3200); return; }
  const go = () => groupApply(D.r, live => make(live), 'Resize Group');
  if (!e) { go(); return; }
  menuOpen(e, [{ label: 'Delete ' + n + (n === 1 ? ' note' : ' notes') + ' outside', fn: go }, { label: 'Cancel', fn: () => {} }]);
}
/* an op (or a maker of one from the open part) on row r's part: once that part is the one being edited */
function groupApply(r, mk, label) {
  const go = () => {
    if (!rowOn(r)) { say('Couldn’t open ' + r.name + ' to change its group', 3000); return; }
    const U = A.U, s = U.session, p = part(), v = VE();
    if (!s || s.standIn || typeof s.apply !== 'function' || !p || !v || !v.groupOps) { say('The groups can’t be changed here', 2600); return; }
    if (U.holding) { say(U.holdWhy || 'Changing the voice…', 1600); return; }
    let op = null;
    try { op = typeof mk === 'function' ? mk(p) : mk; } catch (e) { op = null; }
    if (op === false) return; // (nothing to do)
    if (!op) { say('That group isn’t there any more', 2600); return; }
    let ids = null;
    try { ids = s.apply(op, label); } catch (e) { ids = null; }
    if (ids === null) say('Couldn’t change that group', 2600);
    dirty();
  };
  if (rowOn(r) && !S.switching) { go(); return; }
  Promise.resolve(S.switching || (A.U && A.U.switchTo ? A.U.switchTo(r.c) : null)).then(go, go);
}
function groupRename(r, Bk, h) {
  const g = Bk.g, L = S.L || { rowsTop: 0 }, x = P.LW + Math.max(0, h ? h.x0 : 0) + 1, y = Math.max(0, (h ? h.y0 : L.rowsTop) - 2);
  if (!P.can(g).name) { rename(r, null, { x, y }); return; } // (the track's own notes, a score's part, VoiSona: its name is the track's — or the part's)
  typingOpen({ kind: 'group', value: String(g.name || ''), x, y, w: 160, fixed: true }, v => {
    const nm = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    if (nm === String(g.name || '').trim()) return;
    groupApply(r, { t: 'group', id: g.id, name: nm }, 'Rename Group');
  });
}
function groupDelete(r, g) {
  const can = P.can(g);
  if (!can.del) {
    say(g.main ? 'These are the track’s own notes, no group: select them in the piano roll to delete them' : g.r === 'v7' ? 'VOCALOID7’s part stays: delete its notes in the piano roll' : g.r === 'vs' ? 'VoiSona’s song is the track’s: select its notes in the piano roll to delete them, or drag an edge in to cut it' : g.synth ? 'The part is one group: select its notes in the piano roll to delete them' : 'Studio 1 keeps this group by its place: it can’t be deleted here', 3600); // ((1.1.5) VoiSona's: it was "Studio 1 keeps this group…"
    return;
  }
  if (S.gsel && S.gsel.id === g.id) S.gsel = null;
  groupApply(r, { t: 'group', id: g.id, del: true }, 'Delete Group');
}

/* the small box a value is typed in: over the mark (a lane), or over the name (a row) */
function typingOpen(o, done) {
  const inp = A.el.inp;
  if (S.typing) typingClose(false);
  S.typing = { o, done };
  inp.value = String(o.value == null ? '' : o.value);
  inp.style.width = (o.w || (o.kind === 'tempo' ? 74 : 56)) + 'px';
  inp.setAttribute('aria-label', o.kind === 'tempo' ? 'Tempo (beats a minute)' : o.kind === 'meter' ? 'Time signature (such as 3/4)' : o.kind === 'track' ? 'The track’s name' : o.kind === 'group' ? 'The note group’s name' : 'The part’s name');
  inp.style.display = 'block';
  typingPlace();
  try { inp.focus(); inp.select(); } catch (e) {}
}
function typingPlace() {
  const T = S.typing, inp = A.el.inp, L = S.L;
  if (!T || !L) return;
  let x = T.o.x;
  if (!T.o.fixed && T.o.kind === 'tempo') { const p = part(); if (p) x = Math.round((P.secOf(p, T.o.at) - S.start) / S.spp) + P.LW; }
  else if (!T.o.fixed && T.o.kind === 'meter') { const p = part(); if (p) x = Math.round((P.secOf(p, P.barTick(p, T.o.at)) - S.start) / S.spp) + P.LW; }
  const w = parseFloat(inp.style.width) || 70;
  x = Math.max(T.o.fixed ? 0 : P.LW, Math.min(L.w - w - 2, x));
  inp.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(T.o.y) + 'px)';
}
function typingClose(keep) {
  const T = S.typing, inp = A.el.inp;
  if (!T) return;
  S.typing = null;
  const v = inp.value;
  inp.style.display = 'none';
  try { inp.blur(); } catch (e) {}
  if (keep) try { T.done(v); } catch (e) {}
  dirty();
}
/* the right-click menu (the editor's own menu look: .ve-menu / .ve-mi) */
function menuOpen(e, items) {
  const m = A.el.menu, host = A.el.root && A.el.root.parentNode;
  if (!m || !host) return;
  if (m.parentNode !== host) host.appendChild(m);
  m.textContent = '';
  for (const it of items) {
    const row = mk('div', 've-mi' + (it.off ? ' off' : ''));
    row.setAttribute('role', 'menuitem');
    if (it.off) { row.setAttribute('aria-disabled', 'true'); if (it.why) row.title = it.why; } // ((1.1.5, solid) why it can't, in one plain line
    row.appendChild(mk('span', '', it.label));
    row.addEventListener('click', ev => { ev.stopPropagation(); if (it.off) return; menuClose(); it.fn(); });
    m.appendChild(row);
  }
  m.hidden = false;
  const rb = A.el.root.getBoundingClientRect(), L = S.L || { x: 0, y: 0 };
  // ((1.1.5, wf-ui) inside the editor's room (#app), as the piano roll's menus are: near its right or bottom edge it went
  // past the window's — Delete Track out of reach
  const vw = host.clientWidth > 0 ? host.clientWidth : 1e5, vh = host.clientHeight > 0 ? host.clientHeight : 1e5, mw = m.offsetWidth > 0 ? m.offsetWidth : 230, mh = m.offsetHeight > 0 ? m.offsetHeight : items.length * 26 + 10;
  const x = Math.max(4, Math.min(L.x + e.clientX - rb.left, vw - mw - 4)), y = Math.max(4, Math.min(L.y + e.clientY - rb.top, vh - mh - 4));
  m.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  S.menu = true;
}
function menuClose() { const m = A.el.menu; S.menu = null; if (m && !m.hidden) { m.hidden = true; m.textContent = ''; } }

/* ---- joining the editor ---- */
function attach(U) {
  if (!U || A.U || typeof U.registerHead !== 'function') return false;
  A.U = U;
  loadPrefs();
  build();
  if (A.el.root) {
    U.registerHead({ id: 'arrangement', order: 30, wide: false, el: A.el.root, display: 'block', shown: () => S.shown, height: room => height(room), place: r => { try { place(r); } catch (e) {} },
      spot: r => { const L = S.L; return L && !L.fold && L.rowsH >= 56 ? { x: r.x + P.LW + L.cw / 2, y: r.y + L.ch - 10 } : null; } }); // ((1.1.1, r5 look) where the editor's "Rendering" pill floats, as in Studio 2: the bottom center of the timeline (not in a folded or very low Arrangement: the roll's then)
    if (U.setStrip) U.setStrip(!S.shown);
  }
  commands(U);
  if (U.on) {
    U.on('part', () => { S.lastTime = null; S.sel = null; timeWatch(); dirty(); });
    U.on('change', () => { timeWatch(); dirty(); });
    U.on('voice', () => dirty());
    // ((1.1.5, wf-ui) notes chosen in the piano roll (by the keys: Tab, Ctrl+A, a lyric box's Tab — no click outside here to
    // let go): a selected mark or note group lets go, so Delete is the notes' again — it deleted the group, and its notes
    U.on('selection', a => { if (Array.isArray(a) && a.length && (S.sel || S.gsel)) { S.sel = null; S.gsel = null; dirty(); } });
    U.on('mode', on => { menuChecks(); if (!on) { if (S.typing) typingClose(false); menuClose(); S.sel = null; S.gsel = null; S.drag = null; S.hover = null; S.lastTime = null; } dirty(); });
  }
  return true;
}

const API = {
  attach, pure: P,
  state: () => ({ shown: S.shown, folded: S.fold, lanes: S.lanes, height: Math.round(S.h) }),
  tracks: () => rowsFresh().map((r, index) => ({ index, name: r.name, current: rowOn(r), vocal: r.vocal })),
  marks: () => { const p = part(); return p ? { tempo: P.tempoList(p), meter: P.meterList(p) } : null; },
  tempoRange: () => tempoNow(), // ((1.1.5, solid round 3) { lo, hi, who, words }: what the edited part's tempo can be (vocaltop.js's tempo box too)
  seek, setTempo: c => cmdTempo(c), setMeter: c => cmdMeter(c), markSet, markDel,
  _S: S, _place: place, _height: height, _rename: rename, // ((1.1.5, names) _rename: the tests'
};
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') { window.MAPVocalArrange = API; if (window.MAPVocalUI) attach(window.MAPVocalUI); }
})();
