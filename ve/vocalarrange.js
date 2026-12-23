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
   MAPVocalArrange = { attach(MAPVocalUI), state() → { shown, folded, lanes, lanesOn (seen now), height }, tracks() → [{ index, name, current,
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
/* ((1.1.15) a zoom by k, no farther than `most` seconds a pixel (the whole song in sight, with some room) */
P.zoomMost = (spp, k, most) => (k > 1 && most > 0 ? Math.max(1, Math.min(k, most / spp)) : k);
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
/* ((1.1.15) what a part of a score is known by, whatever its number is just now: its color slot (index.html rlSlot), which
   stays with it while parts before it go or come back. By its number, the rows in your own order were shuffled when one
   of them was deleted: every part after it had another number */
P.slotOf = (sc, t) => { const s = sc && sc.slot; if (!Array.isArray(s)) return t; return t < s.length ? s[t] : (Number.isInteger(sc.slotN) && sc.slotN >= s.length ? sc.slotN : s.length) + t - s.length; };
/* ((1.1.15) black or white, whichever reads on a color as it is seen ([r, g, b]): white down to 4 : 1, for the calmer look */
P.inkOn = q => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return q && 1.05 / (0.2126 * f(q[0]) + 0.7152 * f(q[1]) + 0.0722 * f(q[2]) + 0.05) < 4 ? '#000000' : '#ffffff'; };
/* ((1.1.15) the next row of an open menu for a key. stops: its rows and colors ({ n: the number in the grid of colors, -1: a
   plain row }), at: the one marked (-1: none); a grid is seven wide */
P.menuStep = (stops, at, key) => {
  const n = stops.length, s = stops[at], wrap = i => (i + n) % n;
  if (!n) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  if (at < 0) return key === 'ArrowUp' ? n - 1 : key === 'ArrowDown' ? 0 : -1;
  if (key === 'ArrowLeft' || key === 'ArrowRight') { if (s.n < 0) return at; const to = at + (key === 'ArrowRight' ? 1 : -1); return stops[to] && stops[to].n >= 0 ? to : at; }
  const d = key === 'ArrowDown' ? 1 : -1;
  if (s.n >= 0) { // (in the colors: a line of them on; past the last line: the next row)
    const q = s.n + 7 * d < 0 ? -1 : stops.findIndex(x => x.n === s.n + 7 * d);
    if (q >= 0) return q;
    let i = at;
    while (stops[i] && stops[i].n >= 0) i += d;
    return wrap(i);
  }
  const to = wrap(at + d);
  if (d < 0 && stops[to].n >= 0) { let i = to; while (stops[i] && stops[i].n % 7) i--; return i; } // (from below: the last line's first)
  return to;
};
const baseName = s => String(s == null ? '' : s).replace(/\.[^.\\/]+$/, '');
/* ((1.1.1, arrange) a track's name as the app shows it: its own (_title, given by a double-click on its name) or its file's) */
const titleOf = a => { const t = a && typeof a._title === 'string' ? a._title.trim() : ''; return t || baseName(a && a._name); };
P.titleOf = titleOf;

/* ===================================================================== the page ==================================== */
const PREF = 'map-vocal-arrange';
const S = {
  shown: true, fold: false, lanes: true, h: 236, // (kept: localStorage)
  start: 0, spp: 0, y: 0, hover: null, drag: null, sel: null, typing: null, menu: null, gsel: null, grid: 'adaptive', switching: null, // ((1.1.1, arrange) the selected note group { key (its row), id }, the groups' grid (kept), a part being opened
  rows: [], rowsAt: 0, rowsSig: '', dyn: '', drawSig: '', hits: [], rowBoxes: [], L: null, lastNow: null, blk: new Map(), ids: new WeakMap(), nid: 0, order: null, orderIn: undefined, orderTk: null, natural: null, slide: null,
  lastTime: null, follow: new Map(), told: 0,
  tick: 0, frame: 0, openAt: 0, fading: false, gone: [], hoverMark: null, drop: null, ret: null, // ((1.1.15) this frame's time; something in the picture is on its way; rows that go; the mark under the mouse; a block let go, until its change is in; one that goes back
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
/* ((tlq-look) The Studio layout's look (studio-tlq-look.js): the track window in its sizes — a 24 px ruler
   over two 18 px lanes (60 px with the header beside them), 80 px rows (+1 between), the heads' column 285 px after a
   22 px margin — and its heads (tlqRow) and parts (draw). Off: every size as ever (Classic, the website). */
const PLUS_H = 56; // ((1.1.15) the "+" under the last row (studio-tlq-look.css .va-plus with its margin): the list scrolls to it too
const SIZES = { HEAD: P.HEAD, LANE: P.LANE, ROW: P.ROW, LW: P.LW }, TQ = { on: false };
/* ((1.1.15) the user's "fix this": with the lanes hidden or the panel folded, the header was as low as its buttons (24 px)
   and they stuck to its edges. The look's header and the ruler beside it: 24 px over the two lanes (60 in all), 40 without
   them. The smallest open panel: the header and its lanes, one row, the scroll bar, the splitter */
const headOf = lanes => (TQ.on ? (lanes ? 24 : 40) : SIZES.HEAD);
const leastOf = lanes => headOf(lanes) + (lanes ? 2 * P.LANE : 0) + P.ROW + P.HSB + P.SPLIT;
/* ((1.1.15) what a button does to the panel glides (220 ms, the Files dropdown's shape, from where it is): shown or hidden,
   folded or open, its lanes in or out. A dragged edge and a window made smaller are followed at once. key: what it is now,
   v: its height this frame, k: how much of the lanes is out (0 … 1), t0: the glide's start (0: none); lane, la, lq: the
   parameters' or phonemes' lane it goes along with, and how tall it was and how far that was as it began */
const GL = { key: '', from: 0, v: 0, k0: 0, k: 0, t0: 0, ms: 220, lane: 0, la: 0, lq: 0 };
const glideOn = () => { const M = typeof window !== 'undefined' && window.MAPMotion; return !!(TQ.on && M && M.live()); };
const glideAt = t => { const u = GL.t0 ? Math.min(1, Math.max(0, (t - GL.t0) / GL.ms)) : 1, M = typeof window !== 'undefined' && window.MAPMotion; return u >= 1 ? 1 : M && M.curves ? M.curves.files(u) : u; };
const curve = u => { const M = typeof window !== 'undefined' && window.MAPMotion; return M && M.curves ? M.curves.files(u) : 1 - Math.pow(1 - u, 3); };
const clamp01 = x => Math.max(0, Math.min(1, x));
/* ((1.1.15) WHAT FADES IN THE PICTURE: nothing on the timeline changes in one frame. toward(id, goal): a number on its way
   to its goal (220 ms, the shared shape), shade(id, color): a color; both are asked while drawing and start by themselves
   when the goal is another one. The first time, in another theme, and without motion: there at once. */
const FADE = new Map(), SHADE = new Map();
function onWay(q, goal) { // → how far it is from q.from to its goal (1: there)
  q.at = S.tick;
  if (q.to !== goal) { q.from = q.v; q.to = goal; q.t0 = glideOn() && !S.snap ? S.tick : 0; }
  if (!q.t0) return 1;
  const u = (S.tick - q.t0) / GL.ms;
  if (u >= 1) { q.t0 = 0; return 1; }
  S.fading = true;
  return curve(Math.max(0, u));
}
function toward(id, goal, inSight) { // (inSight: it belongs to a place on the timeline; out of sight a while, it is there at once when it comes back)
  let q = FADE.get(id);
  if (!q || (inSight && q.n < S.frame - 1)) FADE.set(id, q = { v: goal, from: goal, to: goal, t0: 0 });
  q.n = S.frame;
  const k = onWay(q, goal);
  return (q.v = k >= 1 ? goal : q.from + (goal - q.from) * k);
}
function shade(id, col) {
  let q = SHADE.get(id);
  if (!q) SHADE.set(id, q = { v: col, from: col, to: col, t0: 0 });
  const k = onWay(q, col);
  return (q.v = k >= 1 ? col : A.U.pure.mix(q.from, col, k));
}
/* ((1.1.15) THE VIEW'S GLIDES (the wheel, a zoom, a page, a row brought into sight): MAPMotion.track moves GV.v, a view of its
   own, and each frame takes it from there and keeps it inside the song. It moved S itself: at the song's start a zoom out
   asks for a place left of it, that was put right, and the motion took it for somebody else's and stopped after one frame. */
const GV = { v: { start: 0, spp: 0, y: 0 }, put: null, on: false, hold: false };
const trackMo = () => { const M = typeof window !== 'undefined' && window.MAPMotion; return M && M.track && M.live() ? M.track : null; };
const gvSame = p => !!p && p.start === S.start && p.spp === S.spp && p.y === S.y;
const gvKeep = () => { GV.put = GV.on ? { start: S.start, spp: S.spp, y: S.y } : null; if (!GV.on) GV.hold = false; };
function glideView(fn) { // fn(the motion, its view, its goal)
  const mo = trackMo(), v = GV.v;
  if (!mo) return false;
  const go = GV.on && gvSame(GV.put) && mo.active(v);
  if (!go) { v.start = S.start; v.spp = S.spp; v.y = S.y; }
  const g = go ? mo.goal(v) : null;
  fn(mo, v, g && g.spp > 0 ? g : { start: v.start, spp: v.spp, y: v.y });
  GV.on = true; gvKeep(); live(80);
  return true;
}
const viewMoved = () => { dirty(); live(80); };
function viewStep() {
  if (!GV.on) return;
  const v = GV.v, mo = trackMo();
  if (!gvSame(GV.put)) { v.start = S.start; v.spp = S.spp; v.y = S.y; GV.on = false; return; } // (a drag, a scroll bar: theirs)
  S.start = v.start; S.spp = v.spp; S.y = v.y;
  if (!mo || !mo.active(v)) GV.on = false;
}
const panEnd = () => Math.max(songEnd(), nowSec() + (S.L ? S.L.cw : 0) * S.spp * 0.5);
function panBy(d) { // (seconds; on from where it is going)
  const cw = S.L ? S.L.cw : 0, end = panEnd(), keep = (start, spp) => P.clampView({ start, spp }, cw, end).start;
  if (!glideView((mo, v, g) => mo.panTo(v, keep(keep(g.start, g.spp) + d, g.spp), viewMoved))) { S.start += d; dirty(); }
}
function rowsBy(d, maxY) { if (!glideView((mo, v) => mo.rowsBy(v, d, maxY, viewMoved))) { S.y = Math.max(0, Math.min(maxY, S.y + d)); dirty(); } }
function rowsTo(y, maxY) { if (!glideView((mo, v, g) => mo.rowsBy(v, y - g.y, Math.max(maxY, y), viewMoved))) S.y = y; }
/* where the list has to be for all of row i to be in sight (with the plus under the last one), as near as it can be */
function inSight(i, maxY) {
  const H = S.L.rowsH, y = i * P.ROW < S.y ? i * P.ROW : (i + 1) * P.ROW > S.y + H ? (i + 1) * P.ROW - H : S.y;
  return Math.max(0, Math.min(maxY, TQ.on && i === S.rows.length - 1 && H >= P.ROW + PLUS_H ? maxY : y));
}
/* what lies over the rows and belongs to one of them goes when they move: a menu, the color card, the box a name is typed in */
function shut() {
  if (S.menu) menuClose();
  try { const K = window.MAPTlqLook; if (K && K.closeColor) K.closeColor(); } catch (e) {}
  if (S.typing) typingClose(true);
}
const tlqW = w => (w >= 900 ? 316 : w >= 720 ? 286 : w >= 304 ? 244 : Math.max(132, Math.floor(w))); // (under 304, between two docked plugins, the heads are all there is: of the timeline only a cut strip was left)
function tlq(on) {
  on = !!on;
  if (TQ.on === on) return;
  FADE.clear(); SHADE.clear();
  TQ.on = on;
  Object.assign(P, on ? { HEAD: 24, LANE: 18, ROW: 88, LW: 316 } : SIZES);
  GL.key = ''; GL.t0 = 0;
  if (on && S.h === 236) S.h = P.HEAD + 2 * P.LANE + 2 * P.ROW + P.HSB + P.SPLIT; // ((1.1.15) the height it starts with: two whole rows (236: its height before the rows were taller)
  S.rowsSig = ''; S.drawSig = '';
  if (A.el.root && A.el.root.style && A.el.root.style.setProperty) A.el.root.style.setProperty('--va-lw', P.LW + 'px');
  if (!on && A.el.plus && A.el.plus.remove) A.el.plus.remove();
  headOrder();
  dirty();
}
/* ((1.1.15) the fold arrow stands at the right end of the head in the Studio layout, in the document too: Tab goes as they are seen */
function headOrder() { const h = A.el.head; if (h && h.append && h.prepend) { if (TQ.on) h.append(A.el.fold); else h.prepend(A.el.fold); } }
/* ((1.1.15) How wide the heads' column is, by the room (w): each step is one glide of 220 ms (the styles'). The timeline's
   picture is made anew once: at the start where it gets wider, at the end where it gets narrower, so nothing is bare on the
   way. A wider column only once the room has kept it for a moment: the side bar still gliding made the pictures flash. */
const COL = { want: 0, at: 0, t0: 0 };
function colFit(w) {
  const el = A.el.root, lw = tlqW(w), t = now(), first = el._lw == null || t - S.openAt < 700;
  if (el._lw !== lw && lw > el._lw && !first) { if (COL.want !== lw) { COL.want = lw; COL.at = t; live(300); } if (t - COL.at < 240) return; }
  COL.want = 0;
  if (el._lw !== lw) {
    COL.t0 = first || lw < P.LW || !glideOn() ? 0 : t; if (COL.t0) live(320);
    if (!first && typeof shut === 'function') shut();
    el._lw = lw; el.style.setProperty('--va-lw', lw + 'px'); el.classList.toggle('va-slim', lw < 300); el.classList.toggle('va-thin', lw < 232); el.classList.toggle('va-thin2', lw < 206);
  }
  if (P.LW !== lw && !(COL.t0 && t - COL.t0 < 240)) { COL.t0 = 0; P.LW = lw; }
}
/* ((1.1.15) the window has room for one row and no more: the edge says so, it neither lights up nor moves */
const SPLIT_TIP = 'Drag: the Arrangement taller or lower', STUCK = 'There is no room here for a taller Arrangement';
function stuckNow(L) {
  const k = !L.fold && S.free > 0 && S.free <= leastOf(true);
  if (S.stuck === k) return;
  S.stuck = k; A.el.root.classList.toggle('va-stuck', k); A.el.split.title = k ? STUCK : SPLIT_TIP;
}
function setHeight(h, save) {
  // ((1.1.15) never past what the window has room for: the height grew unseen, and showed one day in a taller window. One
  // kept from a taller window stays while the edge is at its end
  if (fin(h)) {
    const most = Math.min(1200, (S.shown && S.free) || 1200);
    if (S.most > 0 && h > S.most && A.U && A.U.laneYield) A.U.laneYield();
    if (S.stuck && S.L && h > S.L.h + 12 && !(now() - S.stuckAt < 4000)) { S.stuckAt = now(); say(STUCK, 2600); }
    S.h = h >= most ? Math.max(most, Math.min(1200, S.h)) : Math.max(leastOf(true), h); dirty();
  }
  if (save) savePrefs();
}
const secOf = tick => P.secOf(part(), tick);
const tickOf = sec => P.tickOf(part(), sec);
const nowSec = () => { const V = A.U && A.U.view, G = A.U && A.U.G; return V && fin(V.now) ? V.now : G && fin(G.now) ? G.now : 0; }; // (the roll's view's playhead where it is there, else the roll's own)
const timeOk = () => { const U = A.U, s = U && U.session, v = VE(); return !!(s && !s.standIn && typeof s.apply === 'function' && v && v.timeOps && part()); };
function applyTime(tempo, meter, label) {
  if (!timeOk()) { say('The tempo can\'t be changed here', 2600); return false; }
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
function timeWatch(told) { // (told: by the editor, before anything is drawn anew)
  const p = A.U && A.U.part ? A.U.part : null; // (also while the editor is on its way in: the time it opened with is the one to compare with)
  if (!p) { S.lastTime = null; return; }
  const was = S.lastTime;
  if (was && was.p === p && was.tempo === p.tempo && was.meter === p.meter) return; // (the very lists: nothing changed)
  const key = P.timeKey(p);
  S.lastTime = { p, tempo: p.tempo, meter: p.meter, key };
  if (!was || was.p !== p || was.key === key) return;
  if (told) { timeFade(); try { if (A.U.fade) A.U.fade(); } catch (e) {} }
  follow(was.key, key, P.songOf(p));
}
/* ((1.1.15) another tempo or time signature (typed, deleted, dragged, undone, found in an audio file, or the next track's
   own): every bar, block and note after it lies somewhere else, here and in the piano roll. The pictures they had fade over
   the new ones; what glides or fades in the new picture by itself is there at once under it. */
function timeFade() {
  const M = TQ.on && typeof window !== 'undefined' && window.MAPMotion;
  if (!M || !M.still || !S.shown) return;
  if (M.still(A.el.cv)) S.snapOnce = true;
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
      if (r === false) say('The tempo couldn\'t be changed in ' + (c.label || 'another track'), 3600);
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
    try { v = (c.target || c.first) && U.voice && U.voice.of ? U.voice.of(c) : null; } catch (e) { v = null; }
    let col = '';
    try { col = U.colorOf ? String(U.colorOf(c) || '') : ''; } catch (e) { col = ''; } // ((1.1.5, solid round 2) the part's own color, as the strip and the roll have it
    if (!col && tr && typeof tr._color === 'string' && tr._color) col = tr._color;
    if (!col) try { col = U.look ? U.look(c.target ? k : c.t).part : ''; } catch (e) { col = ''; }
    if (!c.target && typeof window !== 'undefined' && window.MAPStudioEditor?.enabled) {
      col = window.MAPStudioEditor.scoreAccent(col, c.t, baseScore());
    }
    if (c.target) k++;
    out.push({ key: c.target ? String(c.v) : 's:' + P.slotOf(baseScore(), c.t), c, track: tr, name: String(c.label || 'Track'), voice: v && v.name ? String(v.name) : '', color: col || C.acc, vocal: true, score: !c.target });
  }
  let all = [];
  try { all = typeof H.tracks === 'function' ? H.tracks() || [] : []; } catch (e) { all = []; }
  for (const a of all) {
    if (!a || used.has(a) || a._going) continue; // (_going: its only part has its new singer already, on another track)
    if (!S.ids.has(a)) S.ids.set(a, ++S.nid);
    out.push({ key: 'a:' + S.ids.get(a), c: null, track: a, name: titleOf(a) || 'Track', voice: a._failed || (a._ptrack || a._plugs ? 'Plugin track' : 'Audio'), bad: !!a._failed, color: typeof a._color === 'string' && a._color ? a._color : C.dim, vocal: false });
  }
  return ordered(out, H);
}
/* ((1.1.15) THE ROWS IN YOUR OWN ORDER (the user's "you can't rearrange the tracks"): a row dragged by its color strip
   (rowDrag). The order is the Arrangement's own — the app's track list stays as it is — kept as the rows' keys (S.order)
   while the page is open, and in the project as each row's place in the song (orderOut: 't2' the third track, 't2.1' its
   singer's second part, 's0' the score's first part). A row the order doesn't know stands after the one before it. */
P.ordered = (keys, order) => {
  const rank = new Map((order || []).map((k, i) => [k, i])), known = keys.filter(k => rank.has(k)).sort((a, b) => rank.get(a) - rank.get(b)), out = known.slice();
  keys.forEach((k, i) => { if (rank.has(k)) return; let at = 0; for (let j = i - 1; j >= 0; j--) { const q = out.indexOf(keys[j]); if (q >= 0) { at = q + 1; break; } } out.splice(at, 0, k); });
  return out;
};
P.moved = (keys, from, to) => { const o = keys.slice(), [k] = o.splice(from, 1); o.splice(Math.max(0, Math.min(o.length, to)), 0, k); return o; };
function tokensOf(rows, H) {
  let all = [];
  try { all = typeof H.tracks === 'function' ? H.tracks() || [] : []; } catch (e) { all = []; }
  const seen = new Map();
  return rows.map(r => {
    if (!r.track) return r.score ? 's' + r.c.t : '';
    const i = all.indexOf(r.track), j = seen.get(r.track) || 0;
    seen.set(r.track, j + 1);
    return i < 0 ? '' : 't' + i + (j ? '.' + j : '');
  });
}
function ordered(rows, H) {
  let kept = null;
  try { kept = typeof H.rowOrder === 'function' ? H.rowOrder() : null; } catch (e) { kept = null; }
  if (kept !== S.orderIn) { S.orderIn = kept; S.order = null; S.orderTk = Array.isArray(kept) && kept.length ? kept : null; } // (a project opened: its order)
  S.natural = rows;
  if (S.orderTk) {
    const tk = tokensOf(rows, H), by = new Map(tk.map((t, i) => [t, rows[i].key])), keys = S.orderTk.filter(t => by.has(t)).map(t => by.get(t));
    if (keys.length === S.orderTk.length) { S.order = keys; S.orderTk = null; } // (every row it names is here: from now on by the rows themselves)
    else { const o = P.ordered(rows.map(r => r.key), keys); return o.map(k => rows.find(r => r.key === k)); }
  }
  if (!S.order) return rows;
  const by = new Map(rows.map(r => [r.key, r]));
  return P.ordered(rows.map(r => r.key), S.order).map(k => by.get(k));
}
/* what the project keeps: null while the rows stand in the song's own order */
function orderOut() {
  if (S.orderTk) return S.orderTk;
  if (!S.order || !A.U) return null;
  const rows = rowsNow(), nat = S.natural || rows, tk = new Map(tokensOf(nat, HOST()).map((t, i) => [nat[i].key, t]));
  if (rows.every((r, i) => r === nat[i])) return null;
  const out = rows.map(r => tk.get(r.key)).filter(Boolean);
  return out.length > 1 ? out : null;
}
const rowsTall = () => S.rows.length * P.ROW + (TQ.on ? PLUS_H : 0); // (all the rows, and the "+" under them)
function moveRow(from, to) {
  if (from === to || !S.rows[from] || !S.rows[to]) return false;
  S.order = P.moved(S.rows.map(r => r.key), from, to); S.orderTk = null;
  dirty();
  return true;
}
/* A track that goes on under another key (a part of the score that got its first voice; its Undo): everything here that goes by
   a row's key goes on with it, so its row stays the row it is — no row goes, none comes, nothing slides, and the list stays
   where it was scrolled. order(): the rows as they stand (asked before the change). */
function order() { return (S.rows.length && A.el.root ? S.rows : rowsNow()).map(r => r.key); }
function rekey(from, to, keys, choice) {
  const re = k => (k === from ? to : k), L = (Array.isArray(keys) && keys.includes(from) ? keys : S.order && S.order.includes(from) ? S.order : S.rows.map(r => r.key)).map(re);
  S.order = L.filter((k, i) => L.indexOf(k) === i); S.orderTk = null;
  for (const r of S.rows) r.key = re(r.key);
  for (const x of A.el.list ? rowEls() : []) x._r.key = re(x._r.key);
  if (S.keysWas) S.keysWas = S.keysWas.map(re);
  for (const M of [S.blk, S.drawn, S.slide && S.slide.off]) if (M && M.has(from)) { M.set(to, M.get(from)); M.delete(from); }
  for (const o of [S.gsel, S.mixGo, S.typing && S.typing.o]) if (o && o.key === from) o.key = to;
  if (choice != null) S.choiceWas = choice; // (the edited part is the same one: the list is not scrolled to it)
  dirty();
}
const rowOn = r => !!(r && r.c && A.U && String(r.c.v) === String(A.U.choice));
const rowEls = () => Array.from(A.el.list.children || []).filter(x => x._r);
const rowElOf = key => rowEls().find(x => x._r.key === key) || null;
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
  if (r.bad) { say(r.name + ': ' + r.voice.charAt(0).toLowerCase() + r.voice.slice(1), 3200); return; }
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
function setShown(on) {
  if (on && !S.shown && !GL.key) { GL.key = 'h'; GL.v = GL.k = 0; } // ((1.1.15) hidden since the editor opened: it glides out from nothing
  S.shown = !!on; if (A.U && A.U.setStrip) A.U.setStrip(!S.shown); savePrefs(); dirty(); }
function setLanes(on) { S.lanes = !!on; savePrefs(); dirty(); }
/* ((1.1.15) the lanes as they are seen: folded away or hidden with the Arrangement they are not on, whatever is kept for
   later. The button beside the plus and View → Show Tempo/Signature Lanes do the same: what is out of sight comes */
const noRoom = () => !!(S.shown && !S.fold && S.L && S.L.fold && !GL.t0), NO_ROOM = 'No room for more of the Arrangement here: make the window taller'; // (folded by the room, not by you)
const lanesOn = () => S.lanes && S.shown && !S.fold && !noRoom();
function lanesGo() {
  if (noRoom()) { say(NO_ROOM, 3000); return; }
  if (lanesOn()) { setLanes(false); return; }
  S.fold = false; setLanes(true);
  if (!S.shown) setShown(true);
}
/* ((1.1.15) the user's "why do vocal tracks not have all the options like mute, solo, volume, etc": a row's volume, pan, M
   and S — its track's (the page's trackVol, trackPan, trackMute, trackSolo), or, for a vocal track with no voice yet,
   which is a part of the score and no track of the app's, the score's own values for it (index.html partMix, partMixSet).
   mixNow: { db (−∞: silent), pan, mute, solo }, null for a row with none; mixPut: { db, pan, mute, solo }, those given */
function mixNow(r) {
  const t = r && r.track, H = HOST();
  if (r && r.bad) return null; // (its file couldn't be read: nothing to mix)
  if (t) return { db: volReal(t), pan: +t._pan || 0, mute: !!t._muted, solo: !!t._solo };
  if (!r || !r.vocal || !r.score || !r.c || typeof H.partMix !== 'function' || typeof H.partMixSet !== 'function') return null;
  let m = null;
  try { m = H.partMix(r.c.t); } catch (e) { m = null; }
  return m ? { db: m.vol <= -60 ? -Infinity : +m.vol || 0, pan: +m.pan || 0, mute: !!m.mute, solo: !!m.solo } : null;
}
function mixPut(r, p) {
  const t = r && r.track, H = HOST(), was = mixNow(r);
  if (!was) return false;
  if ('db' in p || 'pan' in p) S.mixGo = S.mixSlow ? { key: r.key, t0: now(), db: dbShown(was.db), pan: was.pan } : null;
  try {
    if (!t) { const q = Object.assign({}, p); if ('db' in q) { q.vol = q.db; delete q.db; } return H.partMixSet(r.c.t, q) !== false; }
    if ('db' in p) { if (typeof H.trackVol !== 'function') return false; H.trackVol(t, P.gainOf(p.db)); }
    if ('pan' in p) { if (typeof H.trackPan === 'function') H.trackPan(t, p.pan); }
    for (const [k, f] of [['mute', H.trackMute], ['solo', H.trackSolo]]) if (k in p && !!p[k] !== was[k]) { if (typeof f !== 'function') return false; f(t); }
  } catch (e) { return false; }
  return true;
}
/* ((1.1.15) a value set by a click or typed (Reset, a double-click, a number, Home and End) is there at once; the slider's knob and
   the pan hand glide to it (S.mixGo: which row, from where, since when). One that follows the mouse does not */
function mixSlow(fn) { S.mixSlow = glideOn(); let r; try { r = fn(); } finally { S.mixSlow = false; } if (S.mixGo) live(GL.ms + 80); return r; }
function mixSeen(r) {
  const m = mixNow(r), g = S.mixGo;
  if (!m || !g || g.key !== r.key) return m;
  const u = (now() - g.t0) / GL.ms;
  if (u >= 1) { S.mixGo = null; return m; }
  const k = curve(clamp01(u)), db = dbShown(m.db);
  return Object.assign(m, { real: m.db, db: g.db + (db - g.db) * k, pan: g.pan + (m.pan - g.pan) * k });
}
const dbShown = db => Math.max(-P.VOL, Math.min(P.VOL, db)); // (as far as the knob and the slider go)
const mixCan = (r, what) => !!mixNow(r) && (!r.track || typeof HOST()[what] === 'function'); // (what: the page's word for a track)
function trackOfEdited() { const r = edRow(); return r && mixNow(r) ? r : null; }
function mute(r, solo) {
  const m = mixNow(r);
  if (!m || !mixPut(r, solo ? { solo: !m.solo } : { mute: !m.mute })) return false;
  if (solo && !m.solo && !r.track) say(r.name + ' has no voice yet: nothing sings while it is soloed', 3200);
  dirty();
  return true;
}
function commands(U) {
  const reg = (id, fn, can) => { try { U.registerCommand(id, fn, can); } catch (e) {} };
  reg('setTempo', c => cmdTempo(c), () => timeOk());
  reg('setMeter', c => cmdMeter(c), () => timeOk());
  reg('tempoLanes', () => { lanesGo(); return true; });
  reg('arrangement', () => { setShown(!S.shown); return true; });
  reg('arrangeGrid', c => { const d = c && P.GRIDS.includes(String(c.div)) ? String(c.div) : null; if (!d) return false; S.grid = d; savePrefs(); say('Groups snap to: ' + (d === 'adaptive' ? 'Adaptive' : d === 'bar' ? 'Bar' : d.replace('t', ' Triplet')), 1800); return true; }); // ((1.1.1, arrange) View → Arrangement → Grid and Snapping
  menuChecks();
  reg('newTrack', () => newTrack(), () => canNewVocal() || !!(A.U && A.U.newPart));
  reg('goToTrack', c => { const i = c && fin(+c.index) ? Math.round(+c.index) : -1, r = rowsFresh()[i]; if (!r || !r.vocal) return false; choose(r, true); return true; }, () => rowsFresh().some(r => r.vocal));
  reg('trackMute', () => mute(trackOfEdited(), false), () => !!trackOfEdited());
  reg('detectTempo', () => { const r = rowsFresh().find(x => isAudio(x)); if (!r) return false; const el = Array.from(A.el.list.children).find(x => x._r && x._r.key === r.key), b = (el || A.el.root).getBoundingClientRect(); tempoFind(r, { clientX: b.left + 60, clientY: b.top + 40 }); return true; }, () => !!window.MAPTempoDetect && rowsFresh().some(x => isAudio(x))); // ((1.1.15) Auto-Process: the first audio track's
  reg('trackResetMixer', () => { const r = trackOfEdited(); if (!mixReset(r)) return false; say(r.name + ': 0 dB, center', 1600); return true; }, () => !!trackOfEdited()); // ((1.1.1, arrange) Project → Current Track: Reset Volume and Pan — its volume back to 0 dB, its pan to the middle
  reg('trackSolo', () => mute(trackOfEdited(), true), () => !!trackOfEdited());
}
/* the menu bar's check marks (vocaltop.js: View → Show Tempo/Signature Lanes, the Arrangement shown) — asked again until
   the menu bar is on the page (its script may come after this one) */
function menuChecks() {
  if (S.checked) return;
  const T = typeof window !== 'undefined' ? window.MAPVocalTop : null;
  if (!T || typeof T.check !== 'function') return;
  S.checked = true;
  try { T.check('tempoLanes', lanesOn); T.check('arrangement', () => S.shown); } catch (e) {}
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
  wave: '<path d="M4 10.5v3M8 7v10M12 3.5v17M16 7.5v9M20 10.5v3"/>', // ((1.1.15) an audio track's picture: its sound
  pan: '<path d="M7 7l-3 5 3 5M17 7l3 5-3 5M12 9v6"/>',
};
function mk(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }
function button(cls, title, icon, fn) {
  const b = mk('button', cls);
  b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
  b.innerHTML = icon ? svg(icon) : '';
  b.addEventListener('click', e => { e.stopPropagation(); fn(e); if (e && e.detail) b.blur(); }); // (blur: Space afterwards plays, it doesn't press this again)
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
  'html:not(.studio) #vaRoot .va-knob:focus-visible{outline:none}',
  'html:not(.studio) #vaRoot .va-knob:focus-visible .va-kn{box-shadow:inset 0 0 0 1px var(--line),0 0 0 2px var(--accent)}',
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
  '#vaRoot.va-stuck .va-split{cursor:default}#vaRoot.va-stuck .va-split:hover{background:var(--line)}',
  '#vaRoot.va-low{border-top:' + P.SPLIT + 'px solid transparent;overflow:clip;overflow-clip-margin:' + P.SPLIT + 'px}#vaRoot.va-low.folded{border-top:0}',
  '#vaRoot.va-low .va-split{top:-' + P.SPLIT + 'px;bottom:auto}',
  '#vaRoot.folded .va-split{display:none}',
  '#vaRoot .va-inp[hidden]{display:none}',
  '#vaRoot .va-inp{position:absolute;left:0;top:0;height:20px;width:74px;padding:0 5px;font:12px system-ui,sans-serif;color:var(--fg);background:var(--surface);border:1px solid var(--accent);border-radius:4px;outline:none;z-index:3;-webkit-user-select:text;user-select:text}',
  '#vaMenu{position:fixed;left:0;top:0;z-index:13}',
  '#vaMenu .va-msep{height:1px;margin:5px 8px;background:color-mix(in srgb,var(--fg) 14%,transparent)}',
  '#vaMenu .va-mhead{padding:5px 12px 4px;font-size:10px;font-weight:640;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}',
  '#vaMenu.va-ticks .ve-mi{padding-left:30px}#vaMenu.va-ticks :is(.va-mhead,.va-msw){padding-left:30px}',
  '#vaMenu .va-mtick{position:absolute;left:10px;top:50%;width:14px;height:14px;margin-top:-7px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}',
  '#vaMenu .va-msw{display:grid;grid-template-columns:repeat(7,20px);gap:6px;padding:2px 12px 6px}',
  '#vaMenu .va-msw button{width:20px;height:20px;padding:0;border:0;border-radius:6px;background:var(--c,transparent);cursor:pointer}',
  '#vaMenu .va-msw button:hover{box-shadow:0 0 0 2px color-mix(in srgb,var(--c,var(--fg)) 45%,transparent)}',
  '#vaMenu .va-msw button[aria-pressed=true]{box-shadow:0 0 0 2px var(--surface),0 0 0 3.5px var(--fg)}',
  '#vaMenu .ve-mi.vt-hi{background:color-mix(in srgb,var(--fg) 10%,transparent)}', // ((1.1.15) the row the keys are at
  '#vaMenu.va-keys .ve-mi:not(.vt-hi):hover{background:none}',
  '#vaMenu .va-msw button.vt-hi{box-shadow:0 0 0 2px color-mix(in srgb,var(--c,var(--fg)) 45%,transparent)}',
  '#vaMenu .va-msw .va-mmore{background:conic-gradient(#e5737d,#e5db73,#7de573,#73b5e5,#a273e5,#e5737d)}',
  '#vaRoot .va-plus{display:none}', // ((tlq-look) shown by the look's own sheet
].join('\n');
function build() {
  if (A.built || typeof document === 'undefined' || !document.createElement) return;
  A.built = true;
  const el = A.el;
  if (document.head && document.head.appendChild) { const st = mk('style'); st.textContent = CSS; document.head.appendChild(st); }
  const root = el.root = mk('div'); root.id = 'vaRoot'; root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Arrangement');
  const left = el.left = mk('div', 'va-left'), head = el.head = mk('div', 'va-head');
  el.fold = button('va-ib va-fold', 'Fold the Arrangement', ICON.fold, () => {
    if (noRoom()) { say(NO_ROOM, 3000); return; }
    S.fold = !S.fold; savePrefs(); dirty();
  });
  el.lanesB = button('va-ib va-lanes', 'Show Tempo/Signature Lanes', ICON.lanes, lanesGo);
  el.add = button('va-add', 'Create a New Track: an empty track with no voice yet. Draw its notes, then pick its voice in the Voice panel', ICON.plus, () => newTrack()); // ((1.1.5, wf-ui) its words were from before 1.1.1, when it opened the voice list
  head.append(el.fold, mk('span', 'va-cap', 'ARRANGEMENT'), mk('span', 'va-grow'), el.lanesB, el.add); headOrder();
  el.sigL = mk('div', 'va-lab', 'Signature'); el.tmpL = mk('div', 'va-lab', 'Tempo');
  el.sigL.title = 'Double-click: a new time signature. Double-click a mark: change it. Drag: move it. Right-click: delete';
  el.tmpL.title = 'Double-click: a new tempo. Double-click a mark: change it. Drag: move it. Right-click: delete';
  const rows = el.rows = mk('div', 'va-rows'), list = el.list = mk('div', 'va-list');
  rows.appendChild(list);
  left.append(head, el.sigL, el.tmpL, rows);
  const right = el.right = mk('div', 'va-right');
  const cv = el.cv = mk('canvas', 'va-cv'), ph = el.ph = mk('div', 'va-ph'), hv = el.hv = mk('div', 'va-hv');
  const hs = el.hs = mk('div', 'va-hs'), hst = el.hst = mk('div', 'va-hst'), vs = el.vs = mk('div', 'va-vs'), vst = el.vst = mk('div', 'va-vst');
  hs.appendChild(hst); vs.appendChild(vst);
  right.append(cv, hv, ph, hs, vs);
  const split = el.split = mk('div', 'va-split'); split.title = SPLIT_TIP; split.setAttribute('role', 'separator'); split.setAttribute('aria-orientation', 'horizontal');
  const inp = el.inp = mk('input', 'va-inp st-fade'); inp.type = 'text'; inp.hidden = true; inp.spellcheck = false; inp.autocomplete = 'off';
  root.append(left, right, split, inp);
  const menu = el.menu = mk('div', 've-menu'); menu.id = 'vaMenu';
  menu.addEventListener('pointermove', e => { if (!menu.classList.contains('va-keys') || (!e.movementX && !e.movementY)) return; menu.classList.remove('va-keys'); menuMark(menu, null); }); // ((1.1.15) the mouse again: its row is the one lit
  menu.hidden = true; menu.setAttribute('role', 'menu');
  wire();
}

/* ---- every frame the editor is drawn (vocaleditui.js place): the layout, the rows, the picture, the playhead ---- */
let dirtyFlag = true;
function dirty() { dirtyFlag = true; S.rowsAt = 0; }
function height(room, t, rest) { // (rest: the room once the tool cards have glided to their end)
  // ((1.1.15) the parameters or the phonemes come or go, or the tool cards fold: from how tall it was to how tall it ends, along with them
  const g = TQ.on && A.U && A.U.laneGoes ? A.U.laneGoes(t) : null, goal = S.shown ? tallOf(g && rest > 0 ? rest : room, rest) : 0;
  if (!TQ.on) return goal;
  // hidden, folded, open, open with its lanes: another one of them than before starts a glide
  const open = goal > headOf(false), key = !S.shown ? 'h' : !open ? 'f' : S.lanes ? 'l' : 'o', to = key === 'l' ? 1 : 0;
  if (!(t > 0)) t = now();
  if (key !== GL.key) {
    const go = GL.key !== '' && glideOn();
    GL.from = GL.v; GL.k0 = GL.k; GL.t0 = go ? t : 0; GL.key = key;
    if (go && typeof window !== 'undefined' && typeof window.markLayout === 'function') window.markLayout(GL.ms + 120);
  }
  const q = glideAt(t);
  if (q >= 1) GL.t0 = 0;
  GL.k = GL.k0 + (to - GL.k0) * q; if (q >= 1) GL.k = to;
  const go = g && !GL.t0;
  if (go && GL.lane !== g.id) { GL.lane = g.id; GL.la = GL.v; GL.lq = Math.min(g.q, 0.999); }
  GL.v = go ? GL.la + (goal - GL.la) * (g.q - GL.lq) / (1 - GL.lq) : q >= 1 ? goal : Math.min(Math.max(goal, room), GL.from + (goal - GL.from) * q);
  return Math.round(GL.v);
}
function tallOf(room, rest) { const f = fitOf(room, rest); S.most = f.most; S.free = f.free; return f.h; }
/* h: how tall it is once it stands still · most: the most there is room for, 0: only its header · free: the most it can be
   made by hand (a parameters' lane set taller by hand gives its room back) */
function fitOf(room, rest) {
  if (S.fold) return { h: headOf(false), most: 0, free: 0 };
  const studio = typeof window !== 'undefined' && window.MAPStudioEditor?.enabled;
  // Leave a usable note grid below the controls on short windows. Keep
  // the user's requested split so it can return when the window grows.
  const minOpen = leastOf(S.lanes), low = headOf(false);
  // ((1.1.15) the parameters and the phonemes open: their room comes off this one first; not enough left for its smallest
  // open size: only its header (vocaleditui.js spare: the order things give way in)
  const lanes = studio && A.U && A.U.panelNeed, need = lanes ? A.U.panelNeed(true) : 0;
  if (lanes && (rest > 0 ? rest : room) - 240 - need < minOpen) return { h: low, most: 0, free: 0 };
  const keep = studio ? Math.max(240, Math.min(300, room - minOpen - need)) : 240;
  let max = Math.max(low, Math.floor(room - keep - need));
  if (lanes) max = Math.max(max, minOpen);
  if (max < (studio ? minOpen : P.HEAD + 60)) return { h: low, most: 0, free: 0 };
  const free = max, ask = lanes && A.U.laneAsk ? A.U.laneAsk() : 0;
  if (ask) max = Math.min(max, Math.max(minOpen, Math.floor(room - ask)));
  return { h: Math.max(Math.min(max, leastOf(true)), Math.min(max, Math.round(S.h))), most: max, free };
}
function layout(r) {
  const gl = TQ.on && GL.t0 > 0; // (gliding: its rows stay in sight until it is shut)
  if (TQ.on) P.HEAD = Math.round(headOf(false) + (headOf(true) - headOf(false)) * GL.k);
  const fold = (S.fold && !gl) || r.h <= headOf(false) + 2, cw = Math.max(0, Math.round(r.w - P.LW)), split = fold ? 0 : P.SPLIT, hsb = fold ? 0 : P.HSB;
  const lanes = TQ.on ? Math.round(2 * P.LANE * GL.k) : !fold && S.lanes ? P.LANE * 2 : 0, ch = Math.max(P.HEAD, Math.round(r.h - split - hsb)), rowsTop = P.HEAD + lanes, rowsH = Math.max(0, ch - rowsTop);
  return { x: r.x, y: r.y, w: Math.round(r.w), h: Math.round(r.h), fold, cw, ch, lanes, rowsTop, rowsH, split, hsb };
}
function songTo() { // (the end of what is in it)
  let end = 0;
  for (const r of S.rows) for (const B of blocksOf(r)) if (B.to > end) end = B.to;
  const p = part();
  if (p) { const M = P.meterList(p); end = Math.max(end, P.secOf(p, P.barTick(p, (M[M.length - 1].bar || 0) + 1))); for (const t of P.tempoList(p)) end = Math.max(end, P.secOf(p, t.tick)); }
  return end;
}
const songEnd = () => Math.max(songTo(), nowSec(), 20);
function place(r) {
  const U = A.U, el = A.el;
  if (!U || !el.root || !r) return;
  S.tick = now(); viewStep();
  if (S.slide && S.slide.raf) { cancelAnimationFrame(S.slide.raf); slideStep(); } // ((1.1.15) the heads and the picture take the same step: the picture was a frame behind)
  if (TQ.on) colFit(r.w); // ((tlq-look) the heads' column by the room
  const L = S.L = layout(r);
  if (el.root._low !== !!r.low) { el.root._low = !!r.low; el.root.classList.toggle('va-low', !!r.low); } // ((1.1.15) under the notes: what makes it taller is its top edge
  if (!S.checked) menuChecks();
  el.root.classList.toggle('folded', L.fold); stuckNow(L);
  if (el.root._lanes !== !!L.lanes) { el.root._lanes = !!L.lanes; el.root.classList.toggle('lanes', !!L.lanes); } // ((tlq-look) the header is as tall as the ruler and its lanes
  const lp = lanesOn() ? 'true' : 'false', fx = L.fold ? 'false' : 'true';
  if (el.lanesB._p !== lp) { el.lanesB._p = lp; el.lanesB.setAttribute('aria-pressed', lp); }
  if (el.fold._p !== fx) { el.fold._p = fx; el.fold.setAttribute('aria-expanded', fx); el.fold.title = L.fold ? 'Unfold the Arrangement' : 'Fold the Arrangement'; el.fold.setAttribute('aria-label', el.fold.title); }
  // Refresh immediately for score, palette and layout changes. The periodic
  // check still catches changes to tracks made outside the editor.
  const studio = typeof window !== 'undefined' && window.MAPStudioEditor;
  const changed = studio?.enabled && studio.syncPalette?.();
  if (!(S.slide && S.slide.drag) && (dirtyFlag || changed || !!studio?.enabled !== S.studio || now() - S.rowsAt > 300)) { // ((1.1.15) not while a row is dragged)
    dirtyFlag = false; S.studio = !!studio?.enabled; S.rows = rowsNow(); S.rowsAt = now();
  }
  listUI();
  const p = part();
  if (p && (!(S.spp > 0) || (S.autoW && L.cw === S.cwWas && Math.abs(L.cw - S.autoW) > 40))) { // (the first look: bar 1 at the left edge, 16 bars across — again when the window changes, until the zoom is the user's)
    const bar16 = P.secOf(p, P.barTick(p, 16)), was = S.spp > 0, win = typeof window !== 'undefined' ? window.innerWidth || 0 : 0, early = S.tick - S.openAt < 1500; // (early: the editor is still coming up, its side bar with it)
    // ((1.1.15) the side bar folded or opened: the zoom stays, more or fewer bars are in sight (it changed in one frame once
    // the bar stood still); another width of the window: it glides there, about the song's start
    if (!was || !TQ.on || early || S.autoWin !== win) {
      const to = Math.max(0.0015, Math.min(2, bar16 / Math.max(200, L.cw - 16)));
      if (!was || early || !glideView((mo, v) => mo.zoom(v, to / S.spp, 8, viewMoved))) S.spp = to;
      if (!was || early) S.start = -8 * S.spp;
    }
    S.autoW = L.cw; S.autoWin = win;
  }
  S.cwWas = L.cw; // ((1.1.15) once the room stands still: gliding, it changed the zoom in jumps)
  if (!(S.spp > 0)) S.spp = 0.025;
  // the playhead: drawn where it is; the song playing past the view's right edge: the view pages on
  const t = nowSec(), G = U.G, playing = !!(G && G.playing);
  const to = songTo(), end = Math.max(to, t, 20), v0 = P.clampView({ start: S.start, spp: S.spp }, L.cw, Math.max(end, t + L.cw * S.spp * 0.5));
  S.start = v0.start; S.spp = v0.spp;
  let x = (t - S.start) / S.spp;
  if (!S.drag && L.cw > 40) {
    // (pages on as the playing song reaches the right edge — not while you look elsewhere: a view scrolled away stays
    // until the playhead walks into its edge; a jump of the song out of sight brings it back)
    const jumped = S.lastNow != null && Math.abs(t - S.lastNow) > Math.max(0.5, L.cw * S.spp * 0.25), edge = L.cw - 24, moved = S.lastStart != null && Math.abs(S.start - S.lastStart) > 1e-9;
    if ((playing && !moved && !jumped && x > edge && S.lastX != null && S.lastX >= 0 && S.lastX <= edge) || (jumped && (x < 0 || x > L.cw))) {
      const to = t - (playing ? 24 : L.cw * 0.25) * S.spp; // ((tlq-motion) the Studio layout: the page glides over (a little ahead of where the playhead will be by then)
      if (!glideView((mo, v) => mo.panTo(v, to + (playing ? 0.4 : 0), viewMoved, playing))) { S.start = to; x = (t - S.start) / S.spp; }
    }
  }
  S.lastNow = t; S.lastX = x; S.lastStart = S.start;
  const ph = el.ph, dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1, px = v => Math.round(v * dpr) / dpr; // ((1.1.15) on whole pixels of the screen, as the lines of the picture
  if (TQ.on && el.root._dpr !== dpr) { el.root._dpr = dpr; ph.style.width = el.hv.style.width = Math.max(1, Math.round(dpr)) / dpr + 'px'; }
  if (x >= -1 && x <= L.cw + 1) { ph.style.display = 'block'; const tx = 'translateX(' + px(x) + 'px)'; if (ph._t !== tx) { ph._t = tx; ph.style.transform = tx; } if (ph._h !== L.ch) { ph._h = L.ch; ph.style.height = L.ch + 'px'; } }
  else ph.style.display = 'none';
  const hv = el.hv, hx = S.hover != null && (!S.drag || S.drag.k === 'seek') ? (S.hover - S.start) / S.spp : -1, over = hx >= 0 && hx <= L.cw;
  if (over) { hv.style.transform = 'translateX(' + px(hx) + 'px)'; hv.style.height = L.ch + 'px'; }
  seen(hv, over);
  // the left column's parts in their places
  const hh = TQ.on ? P.HEAD + L.lanes : 0; if (el.head && el.head._h !== hh) { el.head._h = hh; el.head.style.height = hh ? hh + 'px' : ''; }
  el.sigL.style.display = L.lanes ? 'flex' : 'none'; el.tmpL.style.display = L.lanes ? 'flex' : 'none';
  el.sigL.style.top = P.HEAD + 'px'; el.tmpL.style.top = P.HEAD + P.LANE + 'px';
  el.rows.style.top = L.rowsTop + 'px'; el.rows.style.height = L.rowsH + 'px'; el.rows.style.display = L.fold ? 'none' : 'block';
  const maxY = Math.max(0, rowsTall() - L.rowsH);
  if (S.y > maxY && S.tallWas > rowsTall() && !GV.hold) { // ((1.1.15) a track less, and the list ends higher up: with the rows' own glide, or for itself
    if (S.slide && !S.slide.drag) { GV.on = false; slideShift(maxY - S.y); S.y = maxY; } else { rowsTo(maxY, maxY); GV.hold = GV.on; }
  }
  if (U.choice !== S.choiceWas) { // (another part is edited — a new track, the menu, a faint note clicked in the roll: its row in sight)
    const first = S.choiceWas === undefined;
    S.choiceWas = U.choice;
    const i = S.rows.findIndex(rowOn);
    if (i >= 0 && L.rowsH > 0) {
      const y = inSight(i, maxY);
      if (y !== S.y) { if (first || (S.slide && S.slide.drag)) S.y = y; else { rowsTo(y, maxY); GV.hold = GV.on; } } // ((1.1.15) the list goes there as it does for the wheel
    }
  }
  // ((1.1.15) the panel gets lower (its edge, the window, the lanes): the row being edited stays in sight if it was
  if (TQ.on) {
    const open = GL.key === 'o' || GL.key === 'l', was = S.rowsHWas || 0;
    if (open && L.rowsH < was && !(S.slide && S.slide.drag)) {
      const y0 = S.rows.findIndex(rowOn) * P.ROW, y1 = y0 + P.ROW;
      if (y0 >= S.y - 1 && y1 <= S.y + was + 1 && y1 > S.y + L.rowsH) S.y = Math.min(y0, y1 - L.rowsH);
    }
    S.rowsHWas = open ? L.rowsH : 0;
  }
  S.tallWas = rowsTall();
  S.y = Math.max(0, Math.min(GV.on && GV.hold ? Math.max(maxY, S.y) : maxY, S.y));
  gvKeep();
  const ty = 'translateY(' + -px(S.y) + 'px)';
  if (el.list._t !== ty) { el.list._t = ty; el.list.style.transform = ty; }
  // the scrollbars
  const hs = el.hs;
  hs.style.display = L.hsb ? 'block' : 'none';
  if (L.hsb) {
    const span = Math.max(Math.max(toward('end', to), t, 20) + L.cw * S.spp * 0.25, S.start + L.cw * S.spp) + 8 * S.spp, vw = L.cw * S.spp, from = -8 * S.spp, full = span - from;
    const tw = Math.max(20, Math.min(L.cw, L.cw * vw / full)), tx = (L.cw - tw) * Math.max(0, Math.min(1, (S.start - from) / Math.max(1e-9, full - vw)));
    hs.style.top = L.ch + 'px'; hs.style.width = L.cw + 'px';
    el.hst.style.width = Math.round(tw) + 'px'; el.hst.style.left = Math.round(tx) + 'px';
    S.hsGeo = { tw, from, full, vw };
  }
  const vs = el.vs, scr = !L.fold && maxY > 0 && L.rowsH > 20;
  if (scr) {
    const tall = TQ.on ? toward('tall', rowsTall()) : rowsTall(), th = Math.max(16, Math.min(L.rowsH, L.rowsH * L.rowsH / tall)), ty2 = (L.rowsH - th) * Math.min(1, S.y / Math.max(1, tall - L.rowsH));
    vs.style.top = L.rowsTop + 'px'; vs.style.height = L.rowsH + 'px';
    el.vst.style.height = Math.round(th) + 'px'; el.vst.style.top = Math.round(ty2) + 'px';
    S.vsGeo = { th, maxY };
  }
  seen(vs, scr);
  draw(L);
  if (S.fading || S.gone.length || S.ret) live(80);
  if (S.typing) typingPlace();
  timeWatch();
}

const seen = (el, on) => { const d = TQ.on ? '' : on ? 'block' : 'none'; if (el._on !== on) { el._on = on; el.classList.toggle('on', on); } if (el._d !== d) { el._d = d; el.style.display = d; } }; // ((1.1.15) in the look it fades (its sheet: .on)

/* ---- the track list (DOM): made again when what it shows changed, its looks set when they change ---- */
function listUI() {
  colors(); // (light or dark: --cl)
  const el = A.el, sig = JSON.stringify([TQ.on, C.light, S.rows.map(r => [r.key, r.name, r.voice, r.color, r.vocal, !!r.track, TQ.on ? picOf(r) : 0])]);
  if (sig !== S.rowsSig) {
    S.rowsSig = sig; S.dyn = '';
    const was = TQ.on && S.keysWas ? S.keysWas : null, same = !!was && S.rows.some(r => was.includes(r.key)); // ((1.1.15) a track more or less: the new one fades in, the others go over to their places
    if (!same) {
      el.list.textContent = ''; S.gone = [];
      S.rows.forEach((r, i) => el.list.appendChild(newRow(r, i)));
    } else {
      // ((1.1.15) a row stays the element it was: only then can its color glide, and the pointer, a menu or a box keep it.
      // One whose words changed is made anew in its place; one that goes fades where it was, under those that take its place
      const have = new Map(rowEls().map(x => [x._r.key, x])), keys = new Set(S.rows.map(r => r.key));
      for (const [k, row] of have) if (!keys.has(k)) { have.delete(k); rowGone(row, was.indexOf(k)); }
      S.rows.forEach((r, i) => {
        let row = have.get(r.key);
        if (!row || row._sig !== rowSig(r)) {
          const old = row; row = newRow(r, i);
          if (old) { old.replaceWith(row); if (old._pic !== row._pic) comeIn(row.querySelector('.va-pic')); }
          else { row.classList.add('va-new'); row.addEventListener('animationend', () => row.classList.remove('va-new'), { once: true }); FADE.set('in:' + r.key, { v: 0, from: 0, to: 0, t0: 0 }); }
        } else { row._r = r; row.dataset.i = String(i); rowColor(row, r); }
        if (el.list.children[i] !== row) el.list.insertBefore(row, el.list.children[i] || null);
      });
      slideFrom(was);
    }
    picRoom();
    if (FADE.size > 400 || SHADE.size > 800) for (const M of [FADE, SHADE]) for (const [k, q] of M) if (S.tick - q.at > 5000) M.delete(k);
    S.keysWas = S.rows.map(r => r.key);
    if (TQ.on) { // ((tlq-look) under the last head: a plus that makes a new track
      el.plus = el.plus || button('va-plus', 'Create a New Track', '<path d="M12 4v16M4 12h16"/>', () => newTrack());
      if (el.list.children[S.rows.length] !== el.plus) el.list.insertBefore(el.plus, el.list.children[S.rows.length] || null);
    }
  }
  const mix = S.rows.map(mixSeen), dyn = JSON.stringify([A.U && A.U.choice, mix.map(m => (m ? [m.mute, m.solo, Math.round(m.db * 10), Math.round(m.pan * 100)] : 0))]);
  if (dyn === S.dyn) return;
  S.dyn = dyn;
  Array.from(el.list.children || []).forEach((row, i) => {
    const r = S.rows[i];
    if (!r || !row._r) return;
    row._r = r;
    row.classList.toggle('on', rowOn(r));
    row.setAttribute('aria-selected', rowOn(r) ? 'true' : 'false');
    row.title = rowTitle(r);
    const m = mix[i];
    if (!m) return;
    if (row._m) row._m.setAttribute('aria-pressed', m.mute ? 'true' : 'false');
    if (row._s) row._s.setAttribute('aria-pressed', m.solo ? 'true' : 'false');
    if (row._vol) knobLook(row._vol, dbShown(m.db), -P.VOL, P.VOL, () => P.volWords(m.db), '0 dB', 1);
    if (row._pan) { knobLook(row._pan, m.pan, -1, 1, P.panWords, 'the middle', 100); row.classList.toggle('va-panned', !!m.pan); }
    if (row._gain) { const v = String(Math.round(dbShown(m.db) * 10) / 10); if (row._gain.value !== v) row._gain.value = v; if (typeof paintRange === 'function') paintRange(row._gain); const w = P.dbText('real' in m ? m.real : m.db).replace(/\s*dB$/, ''); if (row._db !== document.activeElement && row._db.value !== w) row._db.value = w; }
  });
}
/* ((1.1.1, round 3) … and in words: what it really is — an older project's silent track (gain 0) or one under −24 dB is not
   called −24 dB (its card says −∞ / −40 dB) */
const volReal = t => { const g = t && t._vol != null ? +t._vol : 1; return g > 0 && fin(g) ? 20 * Math.log10(g) : -Infinity; };
function knobLook(k, v, lo, hi, words, back, scale) {
  const a = P.angle(v, lo, hi) + 'deg';
  if (k._a !== a) { k._a = a; k._hand.style.setProperty('--a', a); }
  const w = words(v), tip = w + '. Drag up or down, scroll, or the arrow keys; double-click: ' + back;
  if (k.title !== tip) { k.title = tip; k.setAttribute('aria-valuetext', w); k.setAttribute('aria-valuenow', String(Math.round(v * scale * 10) / 10)); }
}
const rowTitle = r => (r.vocal ? (rowOn(r) ? 'Being edited: ' : 'Edit ') + r.name : r.name);
const rowSig = r => JSON.stringify([r.name, r.voice, r.vocal, r.score, !!r.track, !!mixNow(r), picOf(r)]); // (all that a row is made of; its color can change on it)
function newRow(r, i) { const row = TQ.on ? tlqRow(rowEl(r, i), r) : rowEl(r, i); if (TQ.on) { row._sig = rowSig(r); row._pic = picOf(r); } return row; }
/* ((1.1.15) --cl: the sign in the picture's box; a pale color is darkened for it in the light theme (studio-editor.js lineOn) */
function rowColor(row, r) { row.style.setProperty('--c', r.color); row.style.setProperty('--ci', inkOf(r.color)); row.style.setProperty('--cl', lineOf(r.color)); }
/* ((1.1.15) the small notes on a block in the light theme, solid: those of a track that stands back are paler too, but only as
   far as they show (3 : 1); a muted group's are gray. Kept, it is asked for every block of every picture */
const SMALL = new Map();
function small(col, back, muted) {
  const id = col + C.row + (back ? 1 : 0) + (muted ? 1 : 0);
  let v = SMALL.get(id);
  if (v) return v;
  const mix = A.U.pure.mix, E = typeof window !== 'undefined' && window.MAPStudioEditor;
  v = muted ? mix(C.row, col, back ? 0.2 : 0.32) : back && E && E.paleOn ? E.paleOn(lineOf(col), C.row, 0.62, mix(C.row, col, 0.2)) : lineOf(col);
  if (SMALL.size > 300) SMALL.clear();
  SMALL.set(id, v);
  return v;
}
function lineOf(col) { const E = typeof window !== 'undefined' && window.MAPStudioEditor; return E && E.lineOn ? E.lineOn(col, C.light) : col; }
const comeIn = x => { if (x && x.animate && glideOn()) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' }); };
/* ((1.1.15) a row that is deleted: its head fades at the place it had, under the others, and so do its blocks (draw) */
function rowGone(row, i) {
  const r = row._r, D = S.drawn && S.drawn.get(r.key), at = i * P.ROW + offOf(r.key);
  row._r = null; row.remove();
  if (S.typing && S.typing.o.r && S.typing.o.r.key === r.key) typingClose(false); // (its name was being typed)
  shut();
  if (!glideOn() || i < 0) return;
  if (D) S.gone.push({ r, at, list: D.list, on: D.on, t0: S.tick });
  row.classList.remove('va-new', 'va-lift'); row.classList.add('va-gone'); row.inert = true; row.setAttribute('aria-hidden', 'true');
  row.style.transform = ''; row.style.top = at + 'px';
  A.el.list.appendChild(row);
  const an = row.animate([{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' });
  an.onfinish = an.oncancel = () => row.remove();
}
/* ((1.1.15) the room for the pictures is one width for all rows (62 px; up to 84 where a singer has a wide one), so that the
   names and the sliders stand under each other */
function picRoom() {
  let w = 62;
  for (const row of rowEls()) if (row._pw > w) w = row._pw;
  if (A.el.root._pw !== w) { A.el.root._pw = w; if (TQ.on) A.el.root.style.setProperty('--va-pw', w + 'px'); }
}
function rowEl(r, i) {
  const row = mk('div', 'va-row' + (r.vocal ? '' : ' audio') + (r.bad ? ' bad' : ''));
  row._r = r; row.dataset.i = String(i);
  row.setAttribute('role', 'option');
  row.style.setProperty('--c', r.color);
  const stripe = mk('i', 'va-stripe'), nm = mk('div', 'va-nm'), name = mk('div', 'va-name', r.name), voice = mk('div', 'va-voice' + (r.voice ? '' : ' none'));
  name.title = r.name + (r.track || (r.vocal && r.score) ? '. Double-click: rename' : '');
  voice.innerHTML = svg(r.vocal ? ICON.mic : ICON.vol);
  voice.appendChild(mk('span', '', r.voice || '(No default voice)'));
  nm.append(name, voice);
  row.append(stripe, nm);
  row.title = rowTitle(r);
  row.addEventListener('click', e => { if (e.target && e.target.closest && (e.target.closest('.va-knob,.va-ms,.va-gain,.va-tools,.va-pic,.va-grip') || (!row._r.vocal && e.target.closest('.va-name')))) return; choose(row._r, false); }); // ((1.1.1, arrange) an audio track's name: double-click renames it — no word about the piano roll on the way
  name.addEventListener('dblclick', e => { e.stopPropagation(); rename(row._r, name); });
  row.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); rowMenu(row._r, e); }); // ((1.1.5, solid) Delete Track
  if (mixNow(r)) { // ((1.1.15) a track, or a vocal track with no voice yet
    const now1 = k => { const m = mixNow(row._r); return m ? m[k] : 0; };
    if (mixCan(r, 'trackVol')) { const k = row._vol = knob('Volume', ICON.vol, () => dbShown(now1('db')), v => mixPut(row._r, { db: v }), -P.VOL, P.VOL, 0, 0.1, 1); row.appendChild(k); } // ((1.1.1, arrange) dB, 0 in the middle; the track takes the gain)
    if (mixCan(r, 'trackPan')) { const k = row._pan = knob('Pan', ICON.pan, () => now1('pan'), v => mixPut(row._r, { pan: v }), -1, 1, 0, 0.02, 100); row.appendChild(k); }
    if (mixCan(r, 'trackMute') && mixCan(r, 'trackSolo')) {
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
/* ((tlq-look) A row as the reference editor's track head, from the row's own parts (their handlers go along): the color strip, the
   singer's picture (a click: this track's Voice panel), then three lines — the name with M and S; the voice with the
   color and menu buttons; the gain slider (the knob's own −24 … +24 dB) with its number, typed anew, and the pan knob. */
const picOf = r => { try { const U = A.U, v = r.c && (r.c.target || r.c.first) && U.voice && U.voice.of ? U.voice.of(r.c) : null; return (v && U.voice.picture && U.voice.picture(v)) || ''; } catch (e) { return ''; } };
const inkOf = col => P.inkOn(A.U && A.U.pure && A.U.pure.rgb ? A.U.pure.rgb(col) : null);
function tlqRow(row, r) {
  const body = mk('div', 'va-body'), tools = mk('div', 'va-tools'), nm = row.querySelector('.va-nm'), ms = row.querySelector('.va-ms');
  rowColor(row, r);
  const src = picOf(r), pic = button('va-pic', r.vocal ? 'Open the Voice panel' : r.name, r.vocal ? '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20.2c.6-4 3.4-6.2 7.2-6.2s6.6 2.2 7.2 6.2"/>' : ICON.wave, () => {
    if (!row._r.vocal) return;
    choose(row._r, false);
    try { if (A.U.showPanel) A.U.showPanel('voice', true); } catch (e) {}
  });
  if (!r.vocal) { pic.tabIndex = -1; pic.setAttribute('aria-hidden', 'true'); }
  if (src) {
    const im = mk('img'); im.alt = ''; im.draggable = false; im.src = src; pic.textContent = ''; pic.appendChild(im);
    // ((1.1.15) the user's "if a singer has a non-square icon, it adjusts too, in the arrangement panel": the box takes the
    // picture's own shape at the same height (a VOCALOID banner wide, a portrait narrow; 0.6 to 2.2 times as wide as tall)
    // (1.1.15) … 84 px wide at the most, its height by that: a banner took 115 px and left the volume 37
    const fit = () => {
      const w = im.naturalWidth, h = im.naturalHeight;
      if (!(w > 0 && h > 0) || Math.abs(w / h - 1) < 0.04) return;
      const q = Math.max(0.6, Math.min(2.2, w / h)), pw = Math.round(Math.min(84, 62 * q)), ph = Math.round(Math.min(62, pw / q));
      row._pw = pw; pic.style.setProperty('--w', pw + 'px'); pic.style.setProperty('--h', ph + 'px'); picRoom();
    };
    if (im.complete && im.naturalWidth) fit(); else im.addEventListener('load', () => { fit(); comeIn(im); }, { once: true });
  }
  const menu = button('va-more', 'Track menu', '<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>', e => { if (!again(menu)) rowMenu(row._r, e, null, menu); });
  // ((1.1.15) the color button is back beside the menu, for every row whose color can change (the strip's click too)
  const pal = button('va-pal', 'Track color', '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.8-1.7 0-1.5 1-2.3 2.3-2.3h1.6c1.6 0 2.8-1.4 2.8-3.5 0-5.200-3.8-9.5-8.500-9.500Z"/><circle cx="8" cy="10" r=".8"/><circle cx="12" cy="7.500" r=".8"/><circle cx="16" cy="10" r=".8"/>', () => { if (!again(pal)) colorAsk(row._r, pal); });
  tools.append(pal, menu);
  if (nm) body.appendChild(nm);
  if (ms) body.appendChild(ms);
  body.appendChild(tools);
  if (mixCan(r, 'trackVol')) {
    const mx = mixNow(r), gain = mk('div', 'va-gain'), sl = row._gain = mk('input'), db = row._db = mk('input', 'va-db');
    sl.type = 'range'; sl.min = String(-P.VOL); sl.max = String(P.VOL); sl.step = '0.1'; sl.value = String(dbShown(mx.db)); sl.setAttribute('aria-label', 'Volume of ' + r.name); sl.title = 'Volume. Double-click: 0 dB';
    db.type = 'text'; db.spellcheck = false; db.autocomplete = 'off'; db.setAttribute('aria-label', 'Volume in dB'); db.value = P.dbText(mx.db).replace(/\s*dB$/, '');
    const put = v => { if (!fin(v)) return; mixPut(row._r, { db: dbShown(v) }); S.dyn = ''; listUI(); };
    sl.addEventListener('input', () => put(+sl.value));
    sl.addEventListener('dblclick', e => { e.stopPropagation(); mixSlow(() => put(0)); });
    db.addEventListener('change', () => { const v = parseFloat(String(db.value).replace(',', '.')); if (fin(v)) mixSlow(() => put(v)); S.dyn = ''; listUI(); db.blur(); });
    db.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') db.blur(); if (e.key === 'Escape') { db.value = ''; S.dyn = ''; db.blur(); listUI(); } });
    for (const n of [sl, db]) for (const ev of ['pointerdown', 'click', 'dblclick']) n.addEventListener(ev, e => e.stopPropagation());
    gain.append(sl);
    if (row._pan) gain.appendChild(row._pan);
    gain.append(db);
    body.appendChild(gain);
  }
  const stripe = row.querySelector('.va-stripe');
  row.append(pic, body);
  if (stripe) { // ((1.1.15) the strip: dragged, the row goes up or down; clicked, the track's color
    row.prepend(stripe);
    stripe.classList.add('va-grip');
    stripe.title = 'Drag to rearrange, click to change the color';
    stripe.addEventListener('click', e => { e.stopPropagation(); if (!S.slid && !again(stripe)) colorAsk(row._r, stripe); });
  }
  rowDrag(row, stripe);
  return row;
}
/* ((1.1.15) pressed again while its menu or card is open: that press has just shut it (wire), so it stays shut */
const again = b => { const was = S.pressed === b; S.pressed = null; return was; };
/* ((1.1.15) a track's color, for every row (it was a score's parts only): the color card at the strip */
const canColor = r => !!(r && window.MAPTlqLook && window.MAPTlqLook.pickColor && (r.vocal && r.score ? typeof HOST().partColorSet === 'function' : r.vocal && A.U && A.U.setColor ? r.track : r.track && typeof HOST().trackColor === 'function'));
function colorSet(r, col) {
  const H = HOST(), t = now(), drag = t - (S.colorAt || 0) < 150; // (one after the other: the color is being dragged for)
  S.colorAt = t;
  if (drag) S.snapTo = t + 200; else if (A.U && A.U.fade) A.U.fade(); // (its notes in the piano roll)
  try {
    if (r.vocal && r.score) H.partColorSet(r.c.t, col);
    else if (r.vocal && A.U && typeof A.U.setColor === 'function') A.U.setColor(r.c, col);
    else H.trackColor(r.track, col);
  } catch (e) {}
  dirty(); live(320);
}
const live = ms => { if (typeof window !== 'undefined' && typeof window.markLayout === 'function') window.markLayout(ms); }; // (the page draws the editor for so long)
function colorAsk(r, at) { S.colorBtn = at; if (canColor(r)) window.MAPTlqLook.pickColor(at, r.color, col => colorSet(r, col)); else say('This track\'s color can\'t be changed here', 2600); }
/* ((1.1.15) A row dragged: by its strip at once, by its name or picture after 5 px. The row floats under the pointer, the
   others make room (220 ms, the app's own tween), and the row's notes and waveforms on the right go along (S.slide.off:
   each row's way from its place, px — draw). Let go: it settles into its new place. Escape: back. */
const SLIDE_MS = 220;
const calm = () => { try { return document.documentElement.classList.contains('st-calm') || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
const offOf = key => { const D = S.slide, q = D && D.off.get(key); return q ? q.v : 0; };
/* A row held near the list's upper or lower edge: the list scrolls by itself, by the time gone by (as fast at 120 Hz as at
   60), faster the nearer the pointer is to the edge or past it. A row taken up inside that strip and moved away from the
   edge scrolls nothing. Every frame the list moved, by this or by the wheel, the row stays under the pointer. */
const EDGE = 26;
function slideEdge(D, t) {
  const L = S.L, dt = Math.min(50, t - (D.at || t)) / 1000;
  D.at = t;
  if (!L) return;
  const y = D.cy - A.el.rows.getBoundingClientRect().top, up = EDGE - y, down = y - (L.rowsH - EDGE), way = up > 0 ? -1 : down > 0 ? 1 : 0;
  if (!way) D.mid = true;
  else if (!GV.on && (D.mid || (D.cy - D.y0) * way > 0)) S.y = Math.max(0, Math.min(Math.max(S.y, inSight(S.rows.length - 1, Math.max(0, rowsTall() - L.rowsH))), S.y + way * (160 + 440 * Math.min(1, Math.max(up, down) / EDGE)) * dt)); // (down to the last row's place, not past it in a list one row high)
  if (S.y !== D.sy) slideTo(D.cy);
}
function slideStep() {
  const D = S.slide; if (!D) return;
  const t = now(); let moving = false;
  D.raf = 0;
  if (D.held) slideEdge(D, t);
  for (const q of D.off.values()) { if (q.free) continue; const u = D.ms ? Math.min(1, (t - q.t0) / D.ms) : 1; q.v = q.from + (q.to - q.from) * curve(u); if (u < 1) moving = true; }
  for (const row of A.el.list.children) { const k = row === A.el.plus ? '+' : row._r && row._r.key; if (!k) continue; const v = offOf(k), w = v ? 'translateY(' + v.toFixed(2) + 'px)' : ''; if (row._tf !== w) { row._tf = w; row.style.transform = w; } }
  S.drawSig = ''; live(80);
  if (!D.held && !moving) { // (settled: the rows in their new order, in the same frame as their ways end)
    const go = D.to !== D.from && !D.back; slideOff();
    for (const row of rowEls()) row.classList.remove('va-lift', 'va-down');
    if (go) { moveRow(D.from, D.to); S.rows = rowsNow(); S.rowsAt = now(); S.keysWas = S.rows.map(r => r.key); listUI(); } // (they are in their places already: nothing slides)
    A.el.root.classList.remove('va-moving');
    return;
  }
  D.raf = requestAnimationFrame(slideStep);
}
/* rows added, deleted or in another order (their keys as they were): the ones that stay glide from where they were to where they are now */
function slideFrom(was) {
  if ((S.slide && S.slide.drag) || calm()) return;
  const off = new Map(), t = now();
  S.rows.forEach((r, i) => { const j = was.indexOf(r.key), d = j < 0 ? 0 : (j - i) * P.ROW + offOf(r.key); if (d) off.set(r.key, { v: d, from: d, to: 0, t0: t }); });
  if (A.el.plus) { const d = (was.length - S.rows.length) * P.ROW + offOf('+'); if (d) off.set('+', { v: d, from: d, to: 0, t0: t }); } // (the plus under them too: it was over the last row at once)
  slideOff();
  if (!off.size) return;
  S.slide = { off, ms: SLIDE_MS, from: 0, to: 0, held: false };
  slideStep();
}
function slideOff() { const D = S.slide; if (D) cancelAnimationFrame(D.raf); S.slide = null; for (const row of A.el.plus ? rowEls().concat(A.el.plus) : rowEls()) { row._tf = ''; row.style.transform = ''; } }
/* the list itself is d px farther up or down from now on: every row starts from where it is on the screen, one that goes stays there */
function slideShift(d) {
  const D = S.slide, t = S.tick;
  for (const k of S.rows.map(r => r.key).concat('+')) { const v = offOf(k) + d; D.off.set(k, { v, from: v, to: 0, t0: t }); }
  for (const g of S.gone) g.at += d;
  for (const row of A.el.list.querySelectorAll('.va-gone')) row.style.top = (parseFloat(row.style.top) || 0) + d + 'px';
  cancelAnimationFrame(D.raf); slideStep();
}
const slideGo = (key, to) => { const q = S.slide.off.get(key); if (q.to === to && !q.free) return; q.free = false; q.from = q.v; q.to = to; q.t0 = now(); };
function slideTo(cy) {
  const D = S.slide, n = S.rows.length, at = D.from * P.ROW, LAP = 6, want = cy - D.y0 + (S.y - D.s0), H = S.L ? S.L.rowsH : 0;
  /* it stays in the list, and in the part of the list in sight: pulled far past the edge it was gone while the list
     scrolled. One taken up half out of sight has its own place too, until all of it has come into sight. */
  let lo = S.y - at - LAP, hi = S.y + H - P.ROW - at + LAP;
  if (!D.whole) { if ((want >= lo && want <= hi) || (lo <= 0 && hi >= 0)) D.whole = true; else { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } }
  const dy = Math.max(-at - LAP, lo, Math.min((n - 1) * P.ROW - at + LAP, hi, want));
  D.cy = cy; D.sy = S.y; const me = D.off.get(D.key); me.free = true; me.v = dy;
  D.to = Math.max(0, Math.min(n - 1, D.from + Math.round(dy / P.ROW)));
  S.rows.forEach((r, i) => { if (i !== D.from) slideGo(r.key, i > D.from && i <= D.to ? -P.ROW : i < D.from && i >= D.to ? P.ROW : 0); });
}
function rowDrag(row, stripe) {
  let g = null;
  const skip = t => !t || !t.closest || !!t.closest('input,.va-ms,.va-tools,.va-knob,.va-inp') || S.rows.length < 2;
  row.addEventListener('pointerdown', e => { if (e.button || S.slide || skip(e.target)) return; S.slid = false; g = { id: e.pointerId, x: e.clientX, y: e.clientY, near: !!(stripe && stripe.contains(e.target)) ? 3 : 6 }; });
  row.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    if (!g.on) {
      if (Math.abs(e.clientY - g.y) < g.near) return;
      const from = S.rows.findIndex(r => r.key === row._r.key);
      if (from < 0 || S.slide) { g = null; return; }
      g.on = true; S.slid = true;
      try { row.setPointerCapture(e.pointerId); } catch (er) {}
      S.slide = { key: row._r.key, from, to: from, y0: g.y, s0: S.y, sy: S.y, cy: e.clientY, held: true, drag: true, ms: calm() ? 0 : SLIDE_MS, off: new Map(S.rows.map(r => [r.key, { v: 0, from: 0, to: 0, t0: 0 }])) };
      row.classList.add('va-lift'); A.el.root.classList.add('va-moving'); shut();
      window.addEventListener('keydown', esc, true);
      slideTo(e.clientY); S.slide.raf = requestAnimationFrame(slideStep);
    } else slideTo(e.clientY);
  });
  const end = back => {
    if (!g) return;
    const was = g; g = null; if (!was.on || !S.slide) return;
    window.removeEventListener('keydown', esc, true);
    const D = S.slide; D.held = false; D.back = back;
    row.classList.add('va-down'); // (its shadow goes while it settles)
    if (back) for (const r of S.rows) slideGo(r.key, 0); else slideGo(D.key, (D.to - D.from) * P.ROW);
    const L = S.L, maxY = L ? Math.max(0, rowsTall() - L.rowsH) : 0, y = back ? Math.min(maxY, D.s0) : L ? inSight(D.to, maxY) : S.y; // (taken back: the list too is where it was; else all of the row comes into sight)
    if (y !== S.y) { rowsTo(y, maxY); if (!GV.on) dirty(); }
    setTimeout(() => { S.slid = false; }, 0); // (the click that ends a drag picks nothing)
  };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(true); } };
  row.addEventListener('pointerup', () => end(false));
  row.addEventListener('pointercancel', () => end(true));
  row.addEventListener('click', e => { if (S.slid) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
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
  k.addEventListener('dblclick', e => { e.stopPropagation(); mixSlow(() => put(def)); });
  k.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); put(get() + (e.deltaY < 0 ? 1 : -1) * (hi - lo) / 40); }, { passive: false });
  k.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); put(get() + d * (hi - lo) / 40); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); mixSlow(() => put(e.key === 'Home' ? lo : hi)); }
  });
  k.addEventListener('click', e => e.stopPropagation());
  return k;
}
/* ((1.1.5, solid) a row's right-click menu: Delete Track — the user's "what you see in the editor is what is there". A
   vocal row: the editor's (MAPVocalUI.askDelete — a score's part goes at once and Undo brings it back; a singer's track,
   or the last track, is asked first: that can't be undone). Another track of the app's (audio, an instrument): it goes as
   the track list's × takes it (the page's trackRemove), asked first. */
function rowMenu(r, e, here, btn) {
  const U = A.U, H = HOST();
  if (!r || !U) return;
  const i = S.rows.findIndex(x => x.key === r.key), rowEl2 = Array.from(A.el.list.children).find(x => x._r && x._r.key === r.key), nameEl = TQ.on && rowEl2 ? rowEl2.querySelector('.va-name') : null;
  // ((1.1.15) the user's "when you right-click a track, it has more options instead of delete, for example, in studio 2,
  // when you right click audio, you can convert to notes": what Studio 2 has there (duplicate, the voice, notes from the
  // audio, its tempo, the colors), and what the row's own buttons do. here: what the place clicked adds (a lane: Paste)
  const items = here ? here.slice() : [], t = r.track, SEP = { sep: true };
  if (TQ.on) {
    items.push({ label: 'Rename…', off: !(t || (r.vocal && r.score)), why: 'This track can\'t be renamed here', fn: () => rename(r, nameEl) });
    const dw = dupWhy(r);
    items.push({ label: 'Duplicate Track', off: !!dw, why: dw, fn: () => duplicate(r) });
    if (r.vocal) items.push({ label: 'Set Voice…', fn: () => setVoice(r) });
    if (isAudio(r)) items.push(SEP, ...audioItems(r, e));
    const m = mixNow(r);
    if (m) {
      const canMix = mixCan(r, 'trackVol'), flat = canMix && Math.abs(m.db) < 0.05 && Math.abs(m.pan) < 0.005;
      items.push(SEP, { label: 'Mute', check: m.mute, off: !mixCan(r, 'trackMute'), why: 'This track can\'t be muted here', fn: () => mute(r, false) }, { label: 'Solo', check: m.solo, off: !mixCan(r, 'trackSolo'), why: 'This track can\'t be soloed here', fn: () => mute(r, true) },
        { label: 'Reset Volume and Pan', off: !canMix || flat, why: canMix ? 'It is at 0 dB, in the middle' : 'This track\'s volume and pan can\'t be changed here', fn: () => mixReset(r) });
    }
    items.push(SEP, { label: 'Move Up', off: i < 1, why: 'It is the first track', fn: () => moveRow(i, i - 1) }, { label: 'Move Down', off: i < 0 || i >= S.rows.length - 1, why: 'It is the last track', fn: () => moveRow(i, i + 1) });
    if (canColor(r)) items.push(SEP, { head: 'Track Color' }, { colors: window.MAPTlqLook.swatches || [], now: String(r.color || '').toLowerCase(), pick: col => colorSet(r, col), more: () => colorAsk(r, (rowEl2 && (rowEl2.querySelector('.va-pal') || rowEl2.querySelector('.va-stripe'))) || A.el.list) }); // ((1.1.15) the card under the color button, as when that is pressed
    items.push(SEP);
  }
  if (r.vocal) {
    let k = { why: 'This track can\'t be deleted here' };
    try { if (typeof U.canDelete === 'function') k = U.canDelete(r.c) || k; } catch (er) {}
    items.push({ label: 'Delete Track', off: !!k.why || typeof U.askDelete !== 'function', why: k.why || 'This track can\'t be deleted here', fn: () => { Promise.resolve(U.askDelete(r.c)).then(() => dirty(), () => dirty()); } });
  } else {
    const can = !!t && typeof H.trackRemove === 'function' && typeof U.sure === 'function';
    items.push({ label: 'Delete Track', off: !can, why: can ? '' : 'Remove it in the track list', fn: () => U.sure('Delete “' + r.name + '”?', 'The track goes from the song. This can\'t be undone.', 'Delete', () => { try { H.trackRemove(t); } catch (er) {} dirty(); }) });
  }
  menuOpen(e, items, btn);
}
/* ((1.1.15) Duplicate Track: a vocal track or a score's part (vocaleditui.js duplicateTrack: the notes, the voice and its
   settings), an audio track (the page's trackCopy: the same file again); the new row goes right under the old one */
function dupWhy(r) {
  const U = A.U, H = HOST();
  if (r.vocal) { try { return typeof U.duplicateWhy === 'function' ? U.duplicateWhy(r.c) : 'This track can\'t be duplicated here'; } catch (e) { return 'This track can\'t be duplicated here'; } }
  if (r.bad) return 'There is nothing to copy: its file couldn\'t be read';
  return isAudio(r) && typeof H.trackCopy === 'function' ? '' : 'An instrument\'s track can\'t be duplicated here';
}
async function duplicate(r) {
  const was = S.rows.map(x => x.key), used = new Set(S.rows.map(x => x.name)), own = String(r.name || 'Track'), cut = own.replace(/ \d+$/, ''), base = cut !== own && used.has(cut) ? cut : own; // ("Lead 2" beside "Lead": "Lead 3"; "Beat 128" stays whole)
  let n = 2;
  while (used.has(base + ' ' + n)) n++;
  try { if (r.vocal) await A.U.duplicateTrack(r.c, base + ' ' + n); else HOST().trackCopy(r.track, base + ' ' + n); } catch (e) { say('Couldn\'t duplicate that track', 3000); }
  S.rows = rowsNow(); S.rowsAt = now();
  const j = S.rows.findIndex(x => !was.includes(x.key)), i = S.rows.findIndex(x => x.key === r.key);
  if (j >= 0 && i >= 0 && j !== i + 1) moveRow(j, j > i ? i + 1 : i);
  dirty(); live(400);
}
/* Set Voice…: the track is the one edited, its Voice panel comes, and the voice list with it where the app can sing */
async function setVoice(r) {
  choose(r, false);
  if (S.switching) { try { await S.switching; } catch (e) {} }
  if (!rowOn(r) || !A.U.showPanel) return;
  A.U.showPanel('voice', true);
  const V = typeof window !== 'undefined' ? window.MAPVoicePanel : null;
  if (!V || !canNewVocal()) return;
  setTimeout(() => { try { if (V.about().mode === 'make') V.newVocal(); else V.changeVoice(); } catch (e) {} }, 60);
}
function mixReset(r) {
  if (!r || !mixCan(r, 'trackVol') || !mixSlow(() => mixPut(r, { db: 0, pan: 0 }))) return false;
  S.dyn = ''; dirty();
  return true;
}
/* ((1.1.15) an audio track's own: its notes (audionotes.js) and its tempo (tempodetect.js). The tempos found stand in the
   menu from then on, the song's own checked; one of them clicked is the song's tempo */
const fileOf = r => (r && r.track && r.track._file) || null, isAudio = r => !!(r && !r.vocal && !r.bad && r.track && !r.track._ptrack && r.track._file); // (effects on it or not; no instrument's track)
function audioItems(r, e) {
  const N = window.MAPAudioNotes, T = window.MAPTempoDetect, f = fileOf(r), out = [];
  out.push({ label: 'Extract Notes from Audio…', off: !(N && typeof N.open === 'function' && f), why: 'This track\'s audio can\'t be read here', fn: () => N.open(f) });
  const l = T && f ? T.cached(f) : null;
  if (!l) out.push({ label: 'Detect Tempo', off: !(T && f), why: 'This track\'s audio can\'t be read here', fn: () => tempoFind(r, { clientX: e.clientX, clientY: e.clientY }) });
  else if (!l.length) out.push({ label: 'No steady tempo found', off: true, why: 'Its beat is too free, or there is none', fn: () => {} });
  else out.push({ head: 'Detected Tempo' }, ...l.map(b => ({ label: P.fmtBpm(b) + ' BPM', check: Math.abs(bpmHere() - b) < 0.006, off: !timeOk(), why: 'Open a part with notes first: the tempo is the song\'s', fn: () => { if (cmdTempo({ bpm: b })) say('Tempo: ' + P.fmtBpm(b) + ' BPM', 2400); } })));
  return out;
}
function bpmHere() { const p = part(); if (!p) return 0; const T = P.tempoList(p); return (T[P.markAt(T, P.tickOf(p, Math.max(0, nowSec())))] || T[0] || { bpm: 0 }).bpm; }
async function tempoFind(r, at) {
  const f = fileOf(r), T = window.MAPTempoDetect;
  if (!f || !T) return false;
  say('Listening for the tempo of ' + r.name + '…', 30000);
  let l = [];
  try { l = await T.detect(f); } catch (e) { say('That file can\'t be read here', 3500); return false; }
  if (!l.length) { say('No steady tempo in ' + r.name, 3500); return false; }
  say(r.name + ' is at about ' + P.fmtBpm(l[0]) + ' BPM', 3500);
  const q = S.rows.find(x => x.key === r.key);
  if (q && at && !S.menu && S.shown && A.U.active) rowMenu(q, at);
  return true;
}
/* a row's name typed anew: a part of a score (the page's partName), or ((1.1.1, arrange) a track — a singer's or any other:
   its own name (the page's trackName), kept in the project and never replaced by its voice's; empty: its file's again) */
function rename(r, nameEl, where) {
  const H = HOST();
  if (!r) return;
  const box = nameEl && nameEl.getBoundingClientRect ? nameEl.getBoundingClientRect() : null, rb = A.el.root.getBoundingClientRect ? A.el.root.getBoundingClientRect() : null;
  // ((1.1.15) in the look the box lies on the name itself: the words where they were, its end before the buttons (it was 150 px
  // wide, over M and the color button)
  const re = TQ.on && box ? rowElOf(r.key) : null, rr = re ? re.getBoundingClientRect() : null;
  const at = where && where.key ? Object.assign({ fixed: true }, where) : rr && rb ? { key: r.key, x: box.left - rb.left - 6, dy: box.top - rr.top + (box.height - 20) / 2, w: Math.max(60, box.width + 10), fixed: true } : where ? { x: where.x, y: where.y, w: 150, fixed: true } : { x: box && rb ? box.left - rb.left - 4 : 20, y: box && rb ? box.top - rb.top - (A.el.root.clientTop || 0) - 3 : 4, w: 150, fixed: true }; // (where: over a block's name — (1.1.1, arrange))
  if (r.vocal && r.score) {
    if (typeof H.partName !== 'function') { say('This part can\'t be renamed here', 3000); return; }
    typingOpen(Object.assign({ kind: 'name', r, value: r.name }, at), v => {
      const nm = String(v || '').trim();
      if (!nm || nm === r.name) return;
      let ok = false;
      try { ok = !!H.partName(r.c.t, nm); } catch (e) { ok = false; }
      if (!ok) say('Couldn\'t rename that part', 2600);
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
      Promise.resolve().then(() => pp.renameTrack(T.id, r.c.part.key, nm)).then(() => dirty(), e => { say(e && typeof e.words === 'string' ? e.words : 'Couldn\'t rename that track', 2600); dirty(); });
    });
    return;
  }
  const t = r.track;
  if (!t || typeof H.trackName !== 'function') { say('This track can\'t be renamed here', 3000); return; }
  const was = typeof H.trackTitle === 'function' ? String(H.trackTitle(t) || '') : titleOf(t);
  typingOpen(Object.assign({ kind: 'track', r, value: was }, at), v => {
    const nm = String(v == null ? '' : v).trim();
    if (nm === was) return;
    let ok = false;
    try { ok = !!H.trackName(t, nm); } catch (e) { ok = false; }
    if (!ok) say('Couldn\'t rename that track', 2600);
    dirty();
  });
}

/* ---- the picture: the ruler, the lanes and their marks, the rows' blocks ---- */
/* ((1.1.1, round 4) The canvas's colors are the editor's palette — the app's theme colors (vocaleditui.js P.SV2: dark
   and light) and its blue for what is selected; these are the dark theme's, until the editor is there. */
const C = { bg: '#1d1d1b', ruler: '#1a1a18', lane: '#1a1a18', line: '#3a3a36', bar: '#383836', beat: '#2a2a27', ink: '#c2c2bd', dim: '#9a9a93', tag: '#343432', tagOn: '#3a4753', tagInk: '#ecece6', row: '#1d1d1b', rowOn: '#242422',
  fg: '#ecece6', acc: '#7fb0e0', mute: '#4c4c49', key: '', play: '#ffffff', light: false };
const cssColor = v => { try { const c = getComputedStyle(document.documentElement).getPropertyValue(v).trim(); return /^(#|rgb)/.test(c) ? c : ''; } catch (e) { return ''; } };
function colors() {
  let S2 = null;
  try {
    S2 = typeof window !== 'undefined' && window.MAPStudioEditor?.enabled ? A.U.look() : A.U && A.U.pure && A.U.pure.SV2;
  } catch (e) { S2 = null; }
  if (!S2 || !S2.acc) return C.key;
  const key = [S2.rowW, S2.ink, S2.acc, S2.line, S2.play, S2.studio, S2.tlq, S2.rowB].join('|');
  if (key === C.key) return key;
  const m = A.U.pure.mix;
  Object.assign(C, { bg: S2.rowB, ruler: S2.ruler, lane: S2.ruler, line: S2.line, bar: S2.bar, beat: S2.isLight ? S2.beat : S2.grid, ink: S2.rulerInk, dim: S2.muted, tag: S2.surface, tagOn: m(S2.rowW, S2.acc, 0.3), tagInk: S2.ink, row: S2.rowB, rowOn: S2.rowW,
    card: cssColor('--st-card'), tlq: !!S2.tlq, rulerBar: S2.K ? S2.K.rulerBar : S2.bar, studio: !!S2.studio, font: S2.font, fg: S2.ink, acc: S2.acc, mute: S2.mute, key, play: S2.play || '#ffffff', light: !!S2.isLight });
  try { if (A.el.root && A.el.root.style && A.el.root.style.setProperty) { A.el.root.style.setProperty('--va-play', C.play); A.el.root.style.setProperty('--va-on', C.rowOn); } } catch (e) {} // ((1.1.1, r5 look) the playhead's color: the look's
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
  const typed = S.typing && S.typing.o.band ? S.typing.o : null; // (a block's name being typed anew: { key: its row, sec: the block's start })
  const sel = (typed ? typed.key + '~' + typed.sec : '') + (S.sel ? S.sel.kind + S.sel.at : '') + (S.hoverMark ? '|h' + S.hoverMark : '') + (S.gsel ? '|g' + S.gsel.key + S.gsel.id : ''), G = S.drag && /^g/.test(S.drag.k) ? S.drag : S.drop || S.ret, dr = S.drag && (S.drag.k === 'tempo' || S.drag.k === 'meter') ? S.drag.k + S.drag.at + ':' + S.drag.to : G && G.to ? G.k + G.i + ':' + G.j + ':' + G.to.from + ':' + G.to.to : '';
  // ((1.1.15, smooth) a new size clears a canvas and what it knows (its fonts), and a glide of the side bar gave it one every
  // frame. So it is up to 512 px wider than what shows (.va-right cuts it off) and drawn as wide as it is: another width of the
  // view within that needs nothing drawn
  const W0 = Math.max(1, Math.round(L.cw * dpr)), W = cv._dpr === dpr && cv.width >= W0 && cv.width <= W0 + 600 ? cv.width : Math.ceil(W0 / 512) * 512;
  // ((1.1.15) and up to 256 px taller while the panel glides or its edge is dragged (the panel cuts it off, the scroll bar lies over it)
  const H0 = Math.max(1, Math.round(L.ch * dpr)), H = TQ.on ? (cv._dpr === dpr && cv.height >= H0 && cv.height <= H0 + 320 ? cv.height : Math.ceil(H0 / 256) * 256) : H0;
  L = Object.assign({}, L, { cw: W / dpr });
  const look = colors(), going = S.fading || !!S.gone.length || !!S.ret; // ((1.1.15) something is on its way: drawn again until it is there
  S.fading = false;
  const sig = [going ? S.tick : '', look, L.cw, L.ch, dpr, S.start, S.spp, S.y, L.lanes, L.rowsTop, S.rowsSig, A.U && A.U.choice, p ? p.tempo : null, p ? p.meter : null, A.U && A.U.session && A.U.session.version ? A.U.session.version() : 0, sel, dr, S.rows.map(r => blocksOf(r)).map(b => b.length).join(','), blockVer(), waveVer()].map(x => (x && typeof x === 'object' ? idOf(x) : String(x))).join('|');
  // ((1.1.1, r4 render; r5 look) the edited track's singer still renders a change — the pipe's status.render, the host's
  // real word: vocalpipe.js. As Studio 2 shows it: a thin light line along the lower part of the ruler over what is not
  // rendered yet, a tick down at its left end (the render's front); the track's blocks PALER there, a thin light line
  // at the front. (Round 4's dark shade with the blue foot is gone.))
  const rend = rendNow(), sig2 = sig + (rend ? '|r' + rend.v + ':' + rendSpans(rend).join(';') : '');
  if (sig2 === S.drawSig) return;
  S.drawSig = sig2;
  S.frame++; S.snap = look !== S.lookWas || S.snapOnce || S.tick < (S.snapTo || 0); S.lookWas = look; S.snapOnce = false; // (another theme, a color dragged for: no fade of its own)
  const px = v => Math.round(v * dpr) / dpr, lw = Math.max(1, Math.round(dpr)) / dpr, lh = Math.max(1, Math.floor(dpr)) / dpr; // ((1.1.15) lines on whole pixels of the screen at 125, 150 and 175 % too (lh: the rows' lines, as thick as the heads')
  if (cv.width !== W || cv.height !== H || cv._dpr !== dpr) { cv._dpr = dpr; cv.width = W; cv.height = H; cv.style.width = L.cw + 'px'; cv.style.height = H / dpr + 'px'; }
  const ctx = cv.getContext ? cv.getContext('2d') : null;
  S.hits = []; S.rowBoxes = [];
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, L.cw, L.ch);
  ctx.fillStyle = C.ruler; ctx.fillRect(0, 0, L.cw, P.HEAD);
  if (L.lanes) { ctx.fillStyle = C.lane; ctx.fillRect(0, px(P.HEAD), L.cw, px(P.HEAD + L.lanes) - px(P.HEAD)); }
  // ((1.1.15) the lines across: over those of the bars and beats, which cut them (every row's line was dashed in the light theme)
  const across = y => { ctx.fillStyle = C.line; ctx.fillRect(0, px(y) - lh, L.cw, lh); }, heads = () => { across(P.HEAD); if (L.lanes >= P.LANE) across(P.HEAD + P.LANE); if (L.lanes) across(P.HEAD + L.lanes); };
  if (!p) { heads(); return; }
  const xOf = s => (s - S.start) / S.spp;
  // ((1.1.15) the row being dragged is drawn last, on a ground of its own, as its head is
  const D0 = S.slide && S.slide.drag ? S.slide.key : null, yOf = (r, i) => px(L.rowsTop + i * P.ROW + offOf(r.key)) - px(S.y), out = y => y > L.ch || y + P.ROW < L.rowsTop;
  if (D0 != null) S.liftKey = D0;
  const lift = C.tlq && S.liftKey != null ? toward('lift', D0 != null && S.slide.held ? 1 : 0) : 0, liftKey = D0 != null || lift > 0 ? S.liftKey : null;
  if (liftKey == null) S.liftKey = null;
  const ground = (r, y) => {
    const k = toward('on:' + r.key, rowOn(r) ? 1 : 0) * toward('in:' + r.key, 1);
    if (k > 0) { ctx.globalAlpha = k; ctx.fillStyle = C.rowOn; ctx.fillRect(0, y, L.cw, P.ROW); ctx.globalAlpha = 1; }
  };
  // the rows' grounds (under the lines)
  ctx.save();
  ctx.beginPath(); ctx.rect(0, px(L.rowsTop), L.cw, L.rowsH); ctx.clip();
  S.rows.forEach((r, i) => { const y = yOf(r, i); if (!out(y) && r.key !== liftKey) ground(r, y); });
  ctx.restore();
  // bars and beats. ((1.1.15) lines: as many bars as leave 8 px between two; the ruler's long lines only where a number is,
  // a short one at the bottom for the others (they went through the numbers). What gets too close, or gets room again, fades
  // (220 ms) and is whole at rest
  const a = Math.max(0, S.start - (C.tlq ? 40 * S.spp : 0)), b = S.start + L.cw * S.spp; // (40 px: a number goes out at the left edge with its bar's line, not all at once)
  let B = P.barAt(p, Math.max(0, tickOf(a)));
  const barPx = (P.secOf(p, B.start + B.len) - P.secOf(p, B.start)) / S.spp, needOf = bar => Math.max(34, 16 + 8 * String(bar + 1).length);
  const every = P.labelEvery(barPx, 34), step = P.labelEvery(barPx, 8), grid = [];
  const line = (x, y, h, col, k) => { if (!(k > 0) || !(h > 0)) return; ctx.globalAlpha = k; ctx.fillStyle = col; ctx.fillRect(x, y, lw, h); ctx.globalAlpha = 1; };
  ctx.font = C.tlq ? '450 12px ' + C.font : C.studio ? '600 11px ' + C.font : '400 11px system-ui, -apple-system, "Segoe UI", sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  for (let guard = 0; guard < 4000; guard++) {
    const s0 = P.secOf(p, B.start);
    if (s0 > b) break;
    const x = px(xOf(s0)), bp = (P.secOf(p, B.start + B.len) - s0) / S.spp, q = C.tlq ? P.labelEvery(bp, needOf(B.bar)) : every; // (by the bar's own width: where the tempo is faster, fewer of them)
    const nk = C.tlq ? toward('num:' + B.bar, B.bar % q ? 0 : 1, true) : B.bar % q ? 0 : 1, has = nk > 0, k = C.tlq ? toward('bar:' + B.bar, B.bar % P.labelEvery(bp, 8) ? 0 : 1, true) : B.bar % step ? 0 : 1;
    if (x >= (C.tlq ? -40 : -1) && k > 0) {
      if (C.tlq) {
        line(x, px(P.HEAD), L.ch - P.HEAD, C.bar, k); grid.push([x, C.bar, k]);
        line(x, px(P.HEAD) - 6, 5, C.rulerBar, k * (has ? 1 - nk : 1) * 0.6); // ((tlq-look) a short line down from the ruler's top at each bar
        if (has) line(x, 0, 14, C.rulerBar, nk);
      } else line(x, P.HEAD - 9, L.ch - P.HEAD + 9, C.bar, 1);
      if (has) { ctx.globalAlpha = nk; ctx.fillStyle = C.ink; ctx.fillText(String(B.bar + 1), x + (C.tlq ? 8 : 7), P.HEAD / 2 + 0.5); ctx.globalAlpha = 1; if (!C.tlq) line(x, 3, P.HEAD - 3, C.line, 1); }
    }
    const beat = tpqOf(p) * 4 / B.den, n = Math.round(B.len / beat), fit = bp / n >= 10, bk = 'beat:' + B.bar, beatK = C.tlq && (fit || FADE.has(bk)) ? toward(bk, fit ? 1 : 0, true) : fit ? 1 : 0;
    if (beatK > 0) for (let k = 1; k < n; k++) { const bx = px(xOf(P.secOf(p, B.start + k * beat))); if (bx >= 0 && bx <= L.cw) { line(bx, px(P.HEAD), L.ch - P.HEAD, C.beat, beatK); if (C.tlq) grid.push([bx, C.beat, beatK]); } }
    B = P.barAt(p, B.start + B.len + 1e-6);
  }
  heads();
  if (rend) { // ((1.1.1, r5 look) the ruler's line over what is still to render: "┌────", shrinking from the left
    ctx.fillStyle = C.dim; ctx.globalAlpha = 0.9;
    for (const w of rendSpans(rend)) {
      const f0 = px(xOf(w[0])), wx0 = Math.max(0, f0), wx1 = Math.min(L.cw, px(xOf(w[1])));
      if (!(wx1 > wx0)) continue;
      ctx.fillRect(wx0, px(P.HEAD - 5), wx1 - wx0, lh); // (under the bar numbers)
      if (f0 >= 0) ctx.fillRect(f0, px(P.HEAD - 5), lw, 5 + L.lanes);
    }
    ctx.globalAlpha = 1;
  }
  // the blocks
  ctx.save();
  ctx.beginPath(); ctx.rect(0, px(L.rowsTop), L.cw, L.rowsH); ctx.clip();
  S.rows.forEach((r, i) => { const y = yOf(r, i); if (!out(y) && r.key !== liftKey) across(y + P.ROW); });
  // ((1.1.5, speed) the blocks' names' font, once: it was set inside each block's own save / restore — read anew for every
  // block of every row at every redraw (a font is parsed when it is set), most of a redraw while a note was dragged
  ctx.font = C.tlq ? '520 11px ' + C.font : C.studio ? '600 11px ' + C.font : '600 10px system-ui, -apple-system, "Segoe UI", sans-serif';
  const anyOn = C.tlq && S.rows.some(rowOn); // ((tlq-look) while a part is edited the others stand back
  if (S.ret) { const q = (S.tick - S.ret.t0) / GL.ms, k = curve(clamp01(q)); if (q >= 1) S.ret = null; else S.ret.to = { from: S.ret.way.from + (S.ret.Bk.from - S.ret.way.from) * k, to: S.ret.way.to + (S.ret.Bk.to - S.ret.way.to) * k }; } // ((1.1.15) a block that couldn't stay where it was put goes back
  const mv = S.drag && /^g/.test(S.drag.k) ? S.drag : S.drop || S.ret; // (a block being dragged; let go, until its change is in; or on its way back)
  S.drawn = new Map();
  // one row's blocks. gone: a row that is no more ({ on, k }), k: how much of it is there still
  const paint = (r, i, y, list, gone) => {
    if (out(y)) return;
    const on = gone ? gone.on : rowOn(r), top = C.tlq ? y : y + 4, h = C.tlq ? px(y + P.ROW) - lh - y : P.ROW - 9, D = !gone && mv && mv.r.key === r.key ? mv : null;
    const F = gone ? gone.k : toward('in:' + r.key, 1), back = anyOn && !on, dim = gone ? (back ? 0 : 1) : C.tlq ? toward('dim:' + r.key, back ? 0 : 1) : 1;
    if (!gone) S.drawn.set(r.key, { list, on });
    const alpha = v => { ctx.globalAlpha = v * F; };
    list.forEach((Bk, j) => {
      const grp = !!Bk.g, moving = D && D.moved && D.to && (D.j === j || (grp && D.Bk.g && D.Bk.g.id === Bk.g.id));
      // ((1.1.15) dragged, the block itself is at the new place — every block of the same group, the track's own notes' phrases —
      // and only its outline where it was: let go, nothing changes on the screen
      const shift = moving && D.k === 'gmove' ? D.to.from - D.Bk.from : 0, at0 = moving && D.j === j ? D.to.from : Bk.from + shift, at1 = moving && D.j === j ? D.to.to : Bk.to + shift;
      const wide2 = !grp && !C.tlq ? 2 : 0, ox = px(xOf(Bk.from)) - wide2, ow = Math.max(grp || C.tlq ? 4 : 6, px(xOf(Bk.to)) + wide2 - ox), bx = moving ? px(xOf(at0)) : ox, bw = moving ? Math.max(4, px(xOf(at1)) - bx) : ow;
      const sel = grp && !gone && S.gsel && S.gsel.key === r.key && S.gsel.id === Bk.g.id, muted = grp && !!Bk.g.mute;
      if (!gone && ox + ow > -4 && ox < L.cw + 4) S.hits.push({ kind: 'block', i, j, x0: ox, x1: ox + ow, y0: top, y1: top + h, Bk });
      if (moving) { ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = C.dim; ctx.lineWidth = 1; alpha(0.6); ctx.beginPath(); roundRect(ctx, ox + 0.5, top + 0.5, Math.max(3, ow - 1), h - 1, 4); ctx.stroke(); ctx.restore(); }
      if (bx + bw < -4 || bx > L.cw + 4) return;
      // A quiet tint keeps clip notes and waveforms legible. Selection
      // has the strongest edge, separate from the current track highlight.
      const radius = C.tlq ? Math.min(4, (bw-1)/2) : C.studio ? Math.min(6, (bw-1)/2) : 3;
      // ((tlq-look) a part as the reference editor draws it: the color faint over the whole row's height, a 20 px band of the
      // color along the top with the name in it (brighter when chosen), the notes in the color under the band
      const id = r.key + '/' + (grp ? Bk.g.id : j), full = !C.tlq ? r.color : muted ? C.mute : sel ? A.U.pure.mix(r.color, C.light ? '#000000' : '#ffffff', C.light ? 0.14 : 0.3) : r.color;
      const tq = C.tlq ? { col: gone ? full : shade(id, full), k: (Bk.audio ? 1 : 0.62 + 0.38 * dim) * (muted ? 0.6 : 1), band: Math.min(20, h) } : null;
      if (tq) {
        ctx.fillStyle = tq.col;
        alpha(0.2 * tq.k); ctx.beginPath(); roundRect(ctx, bx, top, bw, h, radius); ctx.fill();
        alpha(tq.k); ctx.beginPath(); roundRect(ctx, bx, top, bw, tq.band, [radius, radius, 0, 0]); ctx.fill();
        ctx.globalAlpha = 1;
      } else {
      const tint = C.studio ? (on ? 0.26 : 0.14) : (Bk.audio ? 0.32 : on ? 0.5 : 0.34);
      ctx.globalAlpha = tint * (muted ? 0.4 : 1) * (moving ? 0.45 : 1);
      ctx.fillStyle = muted ? C.mute : r.color; ctx.beginPath(); roundRect(ctx, bx, top, bw, h, radius); ctx.fill();
      ctx.globalAlpha = (C.studio && !sel ? (on ? 0.88 : 0.42) : on ? 1 : 0.75) * (moving ? 0.5 : 1);
      ctx.strokeStyle = sel ? C.fg : muted ? C.dim : r.color;
      ctx.lineWidth = sel ? 2 : on && !C.studio ? 1.5 : 1;
      ctx.beginPath(); roundRect(ctx, bx + 0.5, top + 0.5, bw - 1, h - 1, radius); ctx.stroke();
      ctx.globalAlpha = 1;
      }
      if (Bk.audio && r.track) drawWave(ctx, r.track, Bk, bx, bw, tq ? top + tq.band : top, tq ? h - tq.band : h, L, on, muted, F); // ((1.1.2) an audio track's waveform
      if (tq && Bk.notes.length) {
        const y0 = top + tq.band + 2, room = h - tq.band - 6, nh = Math.max(1.5, Math.min(room / (Bk.hi - Bk.lo + 1), 8)), rd = Math.min(nh / 3, 2.5);
        ctx.save(); ctx.beginPath(); ctx.rect(bx, y0 - 1, bw, room + 2); ctx.clip();
        if (C.light) { const c = small(full, back, muted); ctx.fillStyle = gone ? c : shade(id + '/n', c); alpha(1); } else { ctx.fillStyle = tq.col; alpha(tq.k); } // ((1.1.15) small things: a pale color is darker here in the light theme
        let lastX = -1e9;
        ctx.beginPath();
        for (const n of Bk.notes) {
          const nx0 = xOf(n.s + shift), nx1 = xOf(n.e + shift);
          if (nx1 < 0 || nx0 > L.cw) continue;
          if (nx1 - lastX < 0.3 && Bk.notes.length > 2000) continue;
          lastX = nx1;
          const w = Math.max(1, nx1 - nx0 - 0.5), ny = y0 + (Bk.hi - n.p) * nh;
          if (nh >= 3 && w >= 3) roundRect(ctx, nx0, ny, w, nh, Math.min(rd, w / 2)); else ctx.rect(nx0, ny, w, nh);
        }
        ctx.fill();
        ctx.restore(); ctx.globalAlpha = 1;
      } else
      if (Bk.notes.length) { // (its notes, small: their place and pitch)
        const span = Math.max(6, Bk.hi - Bk.lo), y0 = top + (C.studio ? 16 : 13), nh = h - (C.studio ? 21 : 16);
        ctx.fillStyle = C.studio ? A.U.pure.mix(r.color, C.fg, C.light ? 0.26 : 0.32) : C.fg; ctx.globalAlpha = muted ? 0.45 : on || C.studio ? 1 : 0.75;
        let lastX = -1e9;
        for (const n of Bk.notes) {
          const nx0 = xOf(n.s + shift), nx1 = xOf(n.e + shift);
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
          if (f0 >= bx) { ctx.globalAlpha = 0.85; ctx.fillStyle = C.light ? C.dim : C.fg; ctx.fillRect(px(f0), top, lw, h); }
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
      if (!grp || Bk.g.main ? j === 0 || bw > 80 : bw > 14) { // (its name in the corner; (1.1.1, arrange) a group's own, a linked one's mark after it)
        ctx.save(); ctx.beginPath(); ctx.rect(bx, top, bw, h); ctx.clip();
        ctx.fillStyle = muted ? C.dim : C.fg; ctx.textBaseline = tq ? 'middle' : 'top'; // ((1.1.5, speed) its font set once for all the blocks, above
        const label = grp ? P.groupName(Bk.g, r.name) : r.name, lx = Math.max(bx, 0) + (C.studio ? 8 : 5);
        let lw2 = 0, link = grp && Bk.g.shared > 1;
        if (tq) {
          // ((1.1.15) the ink by the color as it is seen: the band of a track that stands back is paler than its color. The
          // name ends in a fade where the block does, the voice after it shows only where it fits
          const seenAs = A.U.pure.mix(C.row, full, (Bk.audio || !back ? 1 : 0.62) * (muted ? 0.6 : 1)), pale = inkFor(seenAs) === '#ffffff' ? 1 : 0, ink = A.U.pure.mix('#000000', '#ffffff', gone ? pale : toward('ink:' + id, pale));
          const room = bx + bw - lx - 3, ty = top + tq.band / 2 + 0.5, tail = r.voice && (!grp || Bk.g.main) ? ' | ' + r.voice : '';
          lw2 = textW(ctx, label);
          const word = gone ? 1 : toward('word:' + id, typed && typed.key === r.key && typed.sec === Bk.from ? 0 : 1); // ((1.1.15) while it is typed anew the old name is not there: a long one looked out behind the box
          alpha(word * clamp01((room - 14) / 8));
          if (lw2 > room) { const g = ctx.createLinearGradient(lx, 0, lx + Math.max(1, room), 0); g.addColorStop(Math.max(0, 1 - 14 / Math.max(14, room)), ink); g.addColorStop(1, ink + '00'); ctx.fillStyle = g; link = false; } else ctx.fillStyle = ink;
          if (room > 14) ctx.fillText(label, lx, ty);
          if (tail) { const k = clamp01((room - lw2 - textW(ctx, tail)) / 14); if (k > 0) { alpha(word * k); ctx.fillText(tail, lx + lw2, ty); } }
          alpha(word);
          if (link && room >= lw2 + 18) linkMark(ctx, lx + lw2 + 5, top + 5, ink);
        } else {
          ctx.fillText(label, lx, top + (C.studio ? 4 : 2));
          if (link) linkMark(ctx, lx + ctx.measureText(label).width + 5, top + 3, C.fg);
        }
        ctx.restore();
      }
    });
    ctx.globalAlpha = 1;
  };
  S.rows.forEach((r, i) => { const y = yOf(r, i); S.rowBoxes.push({ i, y0: y, y1: y + P.ROW }); if (r.key !== liftKey) paint(r, i, y, blocksOf(r)); });
  for (const g of S.gone.slice()) { // ((1.1.15) a deleted row's blocks, with its head
    const u = (S.tick - g.t0) / GL.ms;
    if (u >= 1) S.gone.splice(S.gone.indexOf(g), 1); else paint(g.r, -1, px(L.rowsTop + g.at) - px(S.y), g.list, { on: g.on, k: 1 - curve(clamp01(u / 0.6)) });
  }
  if (liftKey != null) {
    const i = S.rows.findIndex(r => r.key === liftKey), r = S.rows[i];
    if (r) {
      const y = yOf(r, i), sh = 14;
      for (const [y0, y1] of [[y, y - sh], [y + P.ROW, y + P.ROW + sh]]) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, C.light ? '#00000020' : '#00000050'); g.addColorStop(1, '#00000000'); ctx.globalAlpha = lift; ctx.fillStyle = g; ctx.fillRect(0, Math.min(y0, y1), L.cw, sh); }
      ctx.globalAlpha = 1; ctx.fillStyle = C.row; ctx.fillRect(0, y, L.cw, P.ROW);
      if (rowOn(r)) { ctx.fillStyle = C.rowOn; ctx.fillRect(0, y, L.cw, P.ROW); }
      ctx.globalAlpha = lift; ctx.fillStyle = C.card || C.rowOn; ctx.fillRect(0, y, L.cw, P.ROW); ctx.globalAlpha = 1;
      for (const [x, col, k] of grid) line(x, y, P.ROW, col, k);
      ctx.fillStyle = C.line; ctx.fillRect(0, px(y + P.ROW) - lh, L.cw, lh); if (lift > 0) { ctx.globalAlpha = lift; ctx.fillRect(0, y, L.cw, lh); ctx.globalAlpha = 1; }
      paint(r, i, y, blocksOf(r));
    }
  }
  ctx.restore();
  // the marks in the lanes
  if (L.lanes) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, P.HEAD, L.cw, L.lanes < 2 * P.LANE ? L.lanes : L.ch - P.HEAD); ctx.clip(); // (gliding in or out: cut where the rows begin)
    ctx.font = C.tlq ? '450 11px ' + C.font : C.studio ? '540 11px ' + C.font : '400 11px system-ui, -apple-system, "Segoe UI", sans-serif'; ctx.textBaseline = 'middle';
    const tag = (x, y, text, pent, on, ghost) => {
      const tw = Math.ceil(ctx.measureText(text).width) + 12, th = P.LANE - 6, ty = y + 3, tx = Math.round(x) + 1;
      ctx.globalAlpha = ghost ? 0.55 : 1;
      ctx.fillStyle = on ? C.tagOn : C.tag;
      ctx.beginPath();
      if (C.studio) roundRect(ctx, tx + 1, ty, tw + (pent ? 4 : 0), th, 5);
      else if (pent) { ctx.moveTo(tx, ty); ctx.lineTo(tx + tw, ty); ctx.lineTo(tx + tw + 6, ty + th / 2); ctx.lineTo(tx + tw, ty + th); ctx.lineTo(tx, ty + th); ctx.closePath(); }
      else roundRect(ctx, tx, ty, tw, th, 2);
      ctx.fill();
      if (on) { ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.fillStyle = C.tagInk; ctx.textAlign = 'left'; ctx.fillText(text, tx + 6, ty + th / 2 + 0.5);
      ctx.globalAlpha = 1;
      return { x0: tx, x1: tx + tw + (pent ? 6 : 0), y0: ty, y1: ty + th };
    };
    const M = P.meterList(p), T = P.tempoList(p), D = S.drag;
    if (C.tlq) {
      // ((1.1.15) a mark's words end before the next mark (they were written over each other): cut with a short fade, a tick
      // alone where there is no room for them; whole, on a chip over the others, while the mouse is on it or it is chosen
      const lane = (kind, y, L0) => {
        const l = L0.map(m => ({ at: m.at, x: xOf(m.s), text: m.text, first: m.first })), top2 = [];
        l.forEach((m, i) => {
          if (m.x > L.cw || m.x < -80) return;
          const next = i + 1 < l.length ? l[i + 1].x : Infinity, room = next - m.x - 11, w = textW(ctx, m.text), key = kind + m.at;
          const on = !!S.sel && S.sel.kind === kind && S.sel.at === m.at, moving = !!D && D.k === kind && D.at === m.at && D.to != null;
          const k = toward('mk:' + key, on || moving || S.hoverMark === key ? 1 : 0), lx = px(m.x) + 7, few = clamp01((room - 12) / 8);
          if (k > 0) top2.push([m, k, on, moving, key]);
          if (few < 1) { ctx.globalAlpha = 1 - few; ctx.fillStyle = C.dim; ctx.fillRect(px(m.x), px(y + P.LANE) - 7, lw, 6); }
          if (few > 0) {
            ctx.globalAlpha = few;
            if (w > room) { const g = ctx.createLinearGradient(lx, 0, lx + room, 0); g.addColorStop(Math.max(0, 1 - 12 / Math.max(12, room)), hexOf(C.tagInk)); g.addColorStop(1, hexOf(C.tagInk) + '00'); ctx.fillStyle = g; } else ctx.fillStyle = C.tagInk;
            ctx.textAlign = 'left'; ctx.fillText(m.text, lx, y + P.LANE / 2 + 0.5);
          }
          ctx.globalAlpha = 1;
          const x0 = px(m.x) + 1;
          S.hits.push({ kind, at: m.at, first: m.first, x0, x1: Math.max(x0 + 4, Math.min(x0 + w + 12, next - 3)), y0: y + 1, y1: y + P.LANE - 1 });
        });
        for (const [m, k, on, moving, key] of top2) chip(m.x, y, m.text, k * (moving ? 0.55 : 1), toward('ms:' + key, on && !moving ? 1 : 0));
      };
      const chip = (x, y, text, k, on) => {
        const x0 = px(x) + 2, w = Math.ceil(textW(ctx, text)) + 10;
        ctx.globalAlpha = k; ctx.fillStyle = A.U.pure.mix(C.tag, C.tagOn, on); ctx.beginPath(); roundRect(ctx, x0, y + 1, w, P.LANE - 3, 5); ctx.fill();
        if (on > 0) { ctx.globalAlpha = k * on; ctx.strokeStyle = C.acc; ctx.lineWidth = 1; ctx.beginPath(); roundRect(ctx, x0 + 0.5, y + 1.5, w - 1, P.LANE - 4, 4.5); ctx.stroke(); }
        ctx.globalAlpha = k; ctx.fillStyle = C.tagInk; ctx.textAlign = 'left'; ctx.fillText(text, px(x) + 7, y + P.LANE / 2 + 0.5); ctx.globalAlpha = 1;
      };
      lane('meter', P.HEAD, M.map(m => ({ at: m.bar, s: P.secOf(p, P.barTick(p, m.bar)), text: m.num + '/' + m.den, first: m.bar === 0 })));
      lane('tempo', P.HEAD + P.LANE, T.map(t => ({ at: t.tick, s: P.secOf(p, t.tick), text: P.fmtBpm(t.bpm), first: t.tick === 0 })));
      if (D && D.to != null && (D.k === 'tempo' || D.k === 'meter')) { // (where the dragged mark goes)
        const met = D.k === 'meter', x = xOf(P.secOf(p, met ? P.barTick(p, D.to) : D.to)), m = met ? M.find(z => z.bar === D.at) : T.find(z => z.tick === D.at);
        ctx.globalAlpha = 0.6; ctx.fillStyle = C.acc; ctx.fillRect(px(x), P.HEAD, lw, L.ch - P.HEAD); ctx.globalAlpha = 1;
        if (m) chip(x, met ? P.HEAD : P.HEAD + P.LANE, met ? m.num + '/' + m.den : P.fmtBpm(m.bpm), 1, 1);
      }
      ctx.restore();
      return;
    }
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
    ctx.restore();
  }
}
function roundRect(ctx, x, y, w, h, r) { if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
/* ((1.1.1, arrange) a linked group's mark (Studio 2 shows one: the group is placed more than once) — two links of a chain */
function linkMark(ctx, x, y, ink) {
  ctx.save(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.9;
  ctx.beginPath(); roundRect(ctx, x + 0.5, y + 1.5, 7, 5, 2.5); ctx.stroke();
  ctx.beginPath(); roundRect(ctx, x + 4.5, y + 3.5, 7, 5, 2.5); ctx.stroke();
  ctx.restore();
}
/* ((1.1.15) how wide words are in the canvas's font of the moment, asked once for each */
const WIDE = new Map();
function textW(ctx, t) { const k = ctx.font + '\n' + t; let w = WIDE.get(k); if (w == null) { if (WIDE.size > 3000) WIDE.clear(); w = ctx.measureText(t).width; if (typeof document === 'undefined' || !document.fonts || document.fonts.status !== 'loading') WIDE.set(k, w); } return w; }
const HEX = new Map(), INK = new Map();
const hexOf = c => { let h = HEX.get(c); if (!h) { if (HEX.size > 200) HEX.clear(); HEX.set(c, h = A.U.pure.mix(c, c, 0)); } return h; };
const inkFor = c => { let k = INK.get(c); if (!k) { if (INK.size > 500) INK.clear(); INK.set(c, k = inkOf(c)); } return k; };
const IDS = new WeakMap();
let idN = 0;
const idOf = o => { if (!IDS.has(o)) IDS.set(o, ++idN); return '#' + IDS.get(o); };
/* ((1.1.2) An audio track's WAVEFORM in its block — the user's "in an audio track in the editor, it shows the waveform of
   the audio instead of it being blank": the page's peaks of its file (index.html trackWave: the loudest of each 1/100 s,
   0 … 255; asked for the first time here, they come a moment later — waveVer() then says to draw again), stretched over
   the block as the track plays (its speed, its place): one bar a pixel, the loudest peak under it, up and down from the
   middle. Drawn only when the Arrangement is (its drawSig): nothing per frame. */
function waveVer() { const H = HOST(); try { return typeof H.waveVer === 'function' ? H.waveVer() : 0; } catch (e) { return 0; } }
function drawWave(ctx, track, Bk, bx, bw, top, h, L, on, muted, F) {
  const H = HOST();
  let W = null;
  try { W = typeof H.wave === 'function' ? H.wave(track) : null; } catch (e) { W = null; }
  const pk = W && W.peaks, n = pk ? pk.length : 0, span = Bk.to - Bk.from;
  if (!n || !(span > 0)) return;
  const w1 = 1 / ((typeof window !== 'undefined' && window.devicePixelRatio) || 1); // ((1.1.15) one bar a pixel of the screen: at 125 and 150 % they overlapped or left gaps, and the wave had stripes
  const xa = Math.max(C.tlq ? bx : Math.ceil(bx + 1), 0), xb = Math.min(C.tlq ? bx + bw : Math.floor(bx + bw - 1), L.cw), mid = top + h / 2, amp = Math.max(1, h / 2 - 3), k = n / span;
  ctx.save(); ctx.beginPath(); roundRect(ctx, bx, top, bw, h, 3); ctx.clip();
  ctx.fillStyle = C.fg; ctx.globalAlpha = (muted ? 0.3 : on ? 0.7 : 0.55) * (F == null ? 1 : F);
  for (let q = Math.round(xa / w1), q1 = Math.round(xb / w1); q < q1; q++) {
    const x = q * w1;
    const t0 = S.start + x * S.spp - Bk.from, i0 = Math.max(0, Math.floor(t0 * k)), i1 = Math.min(n, Math.max(i0 + 1, Math.ceil((t0 + S.spp * w1) * k)));
    let m = 0;
    for (let i = i0; i < i1; i++) if (pk[i] > m) m = pk[i];
    if (!m) continue;
    const hh = Math.max(0.5, m / 255 * amp);
    ctx.fillRect(x, mid - hh, w1, hh * 2);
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
function hoverMark(k) { if (!TQ.on || S.hoverMark === k) return; S.hoverMark = k; live(60); } // ((1.1.15) the mark under the mouse shows whole, over its neighbors
function wire() {
  const el = A.el, cv = el.cv, root = el.root;
  cv.addEventListener('pointermove', e => {
    const a = at(e), D = S.drag;
    if (D) { dragMove(D, a, e); return; }
    if (a.zone === 'ruler') { S.hover = snapSec(a.sec, e); hoverMark(null); cv.style.cursor = 'pointer'; }
    else {
      S.hover = null;
      const h = hitAt(a); hoverMark(h && (h.kind === 'tempo' || h.kind === 'meter') ? h.kind + h.at : null);
      const gb = h && h.kind === 'block' && h.Bk && h.Bk.g && S.rows[h.i] && S.rows[h.i].vocal ? h : null;
      cv.style.cursor = h && (h.kind === 'tempo' || h.kind === 'meter') ? (h.first ? 'pointer' : 'ew-resize') : gb ? (edgeOf(gb, a) ? 'ew-resize' : 'grab') : h && h.kind === 'block' ? 'pointer' : a.zone === 'rows' && rowAt(a) != null ? 'pointer' : 'default';
      const tip = gb ? groupTip(gb.Bk.g, S.rows[gb.i]) + (gb.Bk.hidden ? ', ' + gb.Bk.hidden + ' note' + (gb.Bk.hidden > 1 ? 's' : '') + ' outside it: hidden, not sung (make it longer to bring ' + (gb.Bk.hidden > 1 ? 'them' : 'it') + ' back)' : '') : '';
      if (cv.title !== tip) cv.title = tip;
    }
  });
  cv.addEventListener('pointerleave', () => { if (!S.drag || S.drag.k !== 'seek') S.hover = null; hoverMark(null); live(60); });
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
        S.ret = null; S.drag = { k: ed ? 'g' + ed : 'gmove', i, j: h.j, r, Bk: h.Bk, x0: a.x, sec0: a.sec, moved: false, to: null };
        if (!rowOn(r)) choose(r, false);
        dirty();
        return;
      }
      if (S.gsel) { S.gsel = null; dirty(); }
      if (r) choose(r, false);
    }
  });
  cv.addEventListener('pointerup', e => { const D = S.drag; S.drag = null; if (D) dragEnd(D, at(e), e); });
  cv.addEventListener('pointercancel', dragStop);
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
      if (r && r.vocal && h && h.i === i && h.Bk && h.Bk.g && a.y - h.y0 <= (TQ.on ? 20 : 15)) { groupRename(r, h.Bk, h); return; }
      if (i != null) choose(S.rows[i], !!h);
    }
  });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    const a = at(e), p = part();
    if (a.zone === 'rows') { // ((1.1.1, arrange) a note group's menu: Rename…, Mute / Unmute Group, Delete Group, Show in the Piano Roll
      const i = rowAt(a), h = hitAt(a, 'block'), r = i != null ? S.rows[i] : null;
      if (r && !(r.vocal && h && h.i === i && h.Bk && h.Bk.g)) { rowMenu(r, e, r.vocal && A.U.hasClip && rowOn(r) && p ? [{ label: 'Paste Notes Here', fn: () => A.U.run('paste', { tick: gridTick(p, P.tickOf(p, Math.max(0, a.sec)), e) }) }, { sep: true }] : null); return; } // ((1.1.5, solid) beside the groups: the track's own menu (Delete Track)
      if (!r || !r.vocal || !h || h.i !== i || !h.Bk || !h.Bk.g) return;
      const g = h.Bk.g, can = P.can(g);
      S.gsel = { key: r.key, id: g.id }; dirty();
      if (!rowOn(r)) choose(r, false);
      const all = then => groupNotes(r, g, then), del = { label: 'Delete Group', off: !can.del, why: can.del ? '' : groupWhy(g), fn: () => groupDelete(r, g) };
      menuOpen(e, [
        { label: 'Rename…', off: !(can.name || r.score || r.track), why: 'This group can\'t be renamed here', fn: () => groupRename(r, h.Bk, h) },
        { label: g.mute ? 'Unmute Group' : 'Mute Group', off: !can.mute, why: can.mute ? '' : 'This block is all of its track: mute the track', fn: () => groupApply(r, { t: 'group', id: g.id, mute: !g.mute }, g.mute ? 'Unmute Group' : 'Mute Group') },
        ...(TQ.on ? [{ sep: true }, { label: 'Select Its Notes', fn: () => all() }, { label: 'Cut Notes', fn: () => all('cut') }, { label: 'Copy Notes', fn: () => all('copy') }, { sep: true }, { label: 'Set Voice…', fn: () => setVoice(r) }] : [del]),
        { label: 'Show in the Piano Roll', fn: () => choose(r, true) },
        ...(TQ.on ? [{ sep: true }, del] : []),
      ]);
      return;
    }
    if (!p || (a.zone !== 'meter' && a.zone !== 'tempo')) return;
    const h = hitAt(a, a.zone), kind = a.zone;
    if (h) { S.sel = { kind, at: h.at }; dirty(); menuOpen(e, [{ label: 'Edit…', fn: () => editMark(kind, h.at) }, { label: 'Delete', off: h.first, why: FIRST[kind], fn: () => markDel(kind, h.at) }]); }
    else {
      const tick = tempoTickAt(a.sec, e), bar = Math.max(0, barAtSec(a.sec));
      menuOpen(e, [{ label: kind === 'tempo' ? 'Add Tempo Here…' : 'Add Time Signature Here…', fn: () => {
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
    shut();
    const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1, rb = el.right.getBoundingClientRect(), x = Math.max(0, Math.min(L.cw, e.clientX - rb.left));
    // ((tlq-motion) the Studio layout: a notch of the zoom, of the song and of the rows glides (glideView; there while the Studio is on and motion is not reduced); a trackpad's small steps, and everywhere else: at once, as ever
    const glide = !!trackMo() && !(e.deltaMode === 0 && Math.abs(e.deltaY || e.deltaX) < 40);
    if (e.ctrlKey || e.metaKey) {
      const q = Math.exp((e.deltaY || e.deltaX) * k * 0.0022), p = part(), most = Math.max(songEnd() * 1.15 / Math.max(200, L.cw), p ? P.secOf(p, P.barTick(p, 16)) / Math.max(200, L.cw - 16) : 0); // ((1.1.15) no farther than the whole song in sight (or 16 bars): it went on to a gray field
      S.autoW = 0;
      if (glide) { glideView((mo, v, g) => { const z = P.zoomMost(g.spp, q, most); if (z !== 1) mo.zoom(v, z, x, viewMoved); }); return; }
      const v = P.zoomAt({ start: S.start, spp: S.spp }, x, P.zoomMost(S.spp, q, most)); S.start = v.start; S.spp = v.spp; dirty(); return;
    }
    const maxY = Math.max(0, rowsTall() - L.rowsH);
    const side = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || (!maxY && !(e.target && e.target.closest && e.target.closest('.va-left')));
    if (side) { const d = (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX || e.deltaY) * k * S.spp; if (glide) panBy(d); else { S.start += d; dirty(); } return; }
    if (glide) { rowsBy(e.deltaY * k * 0.6, maxY); return; }
    S.y = Math.max(0, Math.min(maxY, S.y + e.deltaY * k * 0.6));
    dirty();
  };
  root.addEventListener('wheel', wheel, { passive: false });
  // ((1.1.15) the keyboard goes to a control of a head out of sight: the list goes there, the clips with it, 6 px more for its ring. The browser scrolled the heads' box alone (and never upwards): that is taken back
  const seen = e => {
    const L = S.L;
    if (!L || !(L.rowsH > 0) || !e || !el.list.contains(e) || !e.matches(':focus-visible')) return;
    const r = e.getBoundingClientRect(), y = r.top - el.list.getBoundingClientRect().top - 6, h = r.height + 12, mo = trackMo(), g = GV.on && mo ? mo.goal(GV.v) : null, at = g ? g.y : S.y;
    const maxY = Math.max(0, rowsTall() - L.rowsH), to = Math.max(0, Math.min(maxY, y < at ? y : y + h > at + L.rowsH ? y + h - L.rowsH : at));
    if (Math.abs(to - at) > 0.5) { rowsTo(to, maxY); dirty(); }
  };
  el.rows.addEventListener('focusin', e => seen(e.target));
  el.rows.addEventListener('scroll', () => { if (el.rows.scrollTop) { el.rows.scrollTop = 0; seen(document.activeElement); } });
  root.addEventListener('pointerdown', e => e.stopPropagation()); // (not the roll's: nothing under the Arrangement is pressed)
  root.addEventListener('contextmenu', e => e.preventDefault());
  // the scrollbars
  el.hst.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    shut();
    try { el.hst.setPointerCapture(e.pointerId); } catch (er) {}
    el.hst.classList.add('drag');
    const x0 = e.clientX, s0 = S.start, g = S.hsGeo || { tw: 20, full: 1, vw: 1 }, L = S.L;
    const mv = ev => { const room = Math.max(1, L.cw - g.tw); S.start = s0 + (ev.clientX - x0) / room * Math.max(0, g.full - g.vw); dirty(); };
    const up = () => { el.hst.classList.remove('drag'); el.hst.removeEventListener('pointermove', mv); el.hst.removeEventListener('pointerup', up); el.hst.removeEventListener('pointercancel', up); };
    el.hst.addEventListener('pointermove', mv); el.hst.addEventListener('pointerup', up); el.hst.addEventListener('pointercancel', up);
  });
  el.hs.addEventListener('pointerdown', e => { if (e.target !== el.hs) return; e.stopPropagation(); const L = S.L, rb = el.hs.getBoundingClientRect(), x = e.clientX - rb.left, tx = parseFloat(el.hst.style.left) || 0; shut(); panBy((x < tx ? -1 : 1) * L.cw * S.spp * 0.9); });
  el.vs.addEventListener('pointerdown', e => { // ((1.1.15) beside its thumb: a page of rows, as beside the other's
    if (e.target !== el.vs || !S.L) return;
    e.stopPropagation(); shut();
    rowsBy((e.clientY - el.vs.getBoundingClientRect().top < (parseFloat(el.vst.style.top) || 0) ? -1 : 1) * S.L.rowsH * 0.9, Math.max(0, rowsTall() - S.L.rowsH));
  });
  el.vst.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    shut();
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
    if (S.stuck) { say(STUCK, 2600); return; }
    try { el.split.setPointerCapture(e.pointerId); } catch (er) {}
    el.split.classList.add('drag');
    const y0 = e.clientY, h0 = S.L ? S.L.h : S.h;
    const mv = ev => setHeight(h0 + (A.el.root._low ? y0 - ev.clientY : ev.clientY - y0));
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
  // ((1.1.15) the window has another size: their button is somewhere else now. (The player's own layout passes say "resize" too: those leave them open)
  const win = () => window.innerWidth + 'x' + window.innerHeight;
  let winWas = typeof window !== 'undefined' ? win() : '';
  if (typeof addEventListener === 'function') addEventListener('resize', () => { const w = win(); if (w !== winWas) { winWas = w; shut(); } });
  // ((1.1.15) the press that shuts an open menu or the color card, on the very button that opened it: its click doesn't open it again
  if (typeof addEventListener === 'function') addEventListener('pointerdown', e => {
    const K = document.getElementById && document.getElementById('tlqColors'), on = b => (b && b.contains(e.target) ? b : null);
    S.pressed = (S.menu && on(S.menu.btn)) || (K && !K.hidden && on(S.colorBtn)) || null;
  }, true);
  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (S.menu) { menuKey(e, A.el.menu, menuClose); return; } // ((1.1.15) an open menu keeps every key: they went to the notes behind it
    if (e.key === 'Escape' && S.drag && (S.drag.moved || S.drag.to != null)) { e.preventDefault(); e.stopPropagation(); dragStop(); return; } // ((1.1.15) a block or a mark being dragged: back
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
function dragStop() { const D = S.drag; S.drag = null; if (D && /^g/.test(D.k)) dropped(D, false); else dirty(); live(60); }
/* ((1.1.15) a block let go: in its new place it stays (its change is in), or it goes back to where it was, 220 ms */
function dropped(D, ok) {
  if (S.drop === D) S.drop = null;
  S.ret = !ok && D.moved && D.to && TQ.on && glideOn() ? Object.assign({}, D, { way: D.to, t0: now() }) : null;
  dirty(); live(320);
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
  if (D.k === 'seek') { const s = snapSec(a.sec, e), T = typeof window !== 'undefined' && window.MAPStudioTlqTools; seek(s); if (T && T.endTell) T.endTell(s, 4 * S.spp); return; } // ((1.1.15) past the song's end: a word says so)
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
const FIRST = { tempo: 'The first tempo is the song\'s: change it, it can\'t go', meter: 'The first time signature is the song\'s: change it, it can\'t go' };
function markDel(kind, atv) {
  const p = part();
  if (!p) return false;
  if (!(atv > 0)) { say(FIRST[kind], 3000); return false; }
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
  return P.groupName(g, r && r.name) + (g.mute ? ' (muted)' : '') + (g.shared > 1 ? ', linked: placed ' + g.shared + ' times' : '') + '. Drag: move it' + (can.size ? (g.snug ? ', its edges: cut it (the notes outside are deleted)' : ', its edges: its length') : '') + // ((1.1.5) VoiSona's song: no length of its own
    ' (Alt: off the grid)' + (can.name || (r && (r.score || r.track)) ? '. Double-click its name: rename' : '') + '. Right-click: more';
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
  const done = groupApply(D.r, live => { // (in the open part's own ticks)
    const sp = V && V.groupSpans ? V.groupSpans(live).find(s => s.g.id === g.id) : null;
    if (!sp || sp.from == null) return null;
    if (k === 'gmove') { const d = Math.round(P.tickOf(live, to.from)) - Math.round(P.tickOf(live, D.Bk.from)); return d ? { t: 'group', id: g.id, d } : false; } // (by as much as the block dragged moved)
    if (k === 'glo') return { t: 'group', id: g.id, lo: Math.round(P.tickOf(live, to.from)) };
    return { t: 'group', id: g.id, hi: Math.round(P.tickOf(live, to.to)) };
  }, k === 'gmove' ? 'Move Group' : 'Resize Group');
  if (done && done.then) { S.drop = D; done.then(ok => dropped(D, ok), () => dropped(D, false)); } else dropped(D, done); // (another track's part is opened first)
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
  if (!n) { dropped(D, false); say('VoiSona keeps no length of its own: the block is as long as its notes', 3200); return; }
  const go = () => { const done = groupApply(D.r, live => make(live), 'Resize Group'); if (done === true) dropped(D, true); };
  if (!e) { go(); return; }
  S.drop = D;
  menuOpen(e, [{ label: 'Delete ' + n + (n === 1 ? ' note' : ' notes') + ' outside', fn: go }, { label: 'Cancel', fn: () => {} }], null, () => dropped(D, false));
}
/* an op (or a maker of one from the open part) on row r's part: once that part is the one being edited */
function groupApply(r, mk, label) {
  const go = () => { // → done?
    if (!rowOn(r)) { say('Couldn\'t open ' + r.name + ' to change its group', 3000); return false; }
    const U = A.U, s = U.session, p = part(), v = VE();
    if (!s || s.standIn || typeof s.apply !== 'function' || !p || !v || !v.groupOps) { say('The groups can\'t be changed here', 2600); return false; }
    if (U.holding) { say(U.holdWhy || 'Changing the voice…', 1600); return false; }
    let op = null;
    try { op = typeof mk === 'function' ? mk(p) : mk; } catch (e) { op = null; }
    if (op === false) return false; // (nothing to do)
    if (!op) { say('That group isn\'t there any more', 2600); return false; }
    let ids = null;
    try { ids = s.apply(op, label); } catch (e) { ids = null; }
    if (ids === null) say('Couldn\'t change that group', 2600);
    dirty();
    return ids !== null;
  };
  if (rowOn(r) && !S.switching) return go();
  return Promise.resolve(S.switching || (A.U && A.U.switchTo ? A.U.switchTo(r.c) : null)).then(go, go);
}
/* ((1.1.15) a group's notes, chosen in the piano roll — and then: copied or cut (the editor's own commands) */
async function groupNotes(r, g, then) {
  choose(r, false);
  if (S.switching) { try { await S.switching; } catch (e) {} }
  const p = part(), V = VE();
  if (!rowOn(r) || !p || !A.U.select) return;
  let sp = null;
  try { sp = V && V.groupSpans ? V.groupSpans(p).find(x => x.g.id === g.id) : null; } catch (e) { sp = null; }
  const l = sp && Array.isArray(sp.notes) ? sp.notes : p.notes || [];
  if (!l.length) { say('There are no notes in it', 2000); return; }
  A.U.select(l.map(n => n.id));
  if (then) A.U.run(then);
}
function groupRename(r, Bk, h) {
  const g = Bk.g, L = S.L || { rowsTop: 0 }, x = P.LW + Math.max(0, h ? h.x0 : 0) + 1, y = Math.max(0, (h ? h.y0 : L.rowsTop) - 2);
  const at = TQ.on ? { key: r.key, sec: Bk.from, dy: 0, w: Math.max(90, Math.min(160, h ? h.x1 - Math.max(0, h.x0) - 4 : 160)), band: true } : { x, y, w: 160 };
  if (!P.can(g).name) { rename(r, null, at); return; } // (the track's own notes, a score's part, VoiSona: its name is the track's — or the part's)
  typingOpen(Object.assign({ kind: 'group', value: String(g.name || ''), fixed: true }, at), v => {
    const nm = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    if (nm === String(g.name || '').trim()) return;
    groupApply(r, { t: 'group', id: g.id, name: nm }, 'Rename Group');
  });
}
const groupWhy = g => (g.main ? 'These are the track\'s own notes, no group: select them in the piano roll to delete them' : g.r === 'v7' ? 'VOCALOID7\'s part stays: delete its notes in the piano roll' : g.r === 'vs' ? 'VoiSona\'s song is the track\'s: select its notes in the piano roll to delete them, or drag an edge in to cut it' : g.synth ? 'The part is one group: select its notes in the piano roll to delete them' : 'Studio 1 keeps this group by its place: it can\'t be deleted here'); // ((1.1.5) VoiSona's: it was "Studio 1 keeps this group…"
function groupDelete(r, g) {
  const can = P.can(g);
  if (!can.del) {
    say(groupWhy(g), 3600);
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
  inp.setAttribute('aria-label', o.kind === 'tempo' ? 'Tempo (beats a minute)' : o.kind === 'meter' ? 'Time signature (such as 3/4)' : o.kind === 'track' ? 'The track\'s name' : o.kind === 'group' ? 'The note group\'s name' : 'The part\'s name');
  inp.className = 'va-inp st-fade' + (o.kind === 'tempo' || o.kind === 'meter' ? ' va-imark' : o.band ? ' va-iband' : ''); // (the letters of what it stands for)
  inp.hidden = inp.inert = false; // (inert since it was last hidden, MAPMotion's: it takes the keys now, not a moment later)
  typingPlace();
  if (!S.typing) return;
  try { inp.focus(); inp.select(); inp.scrollLeft = 0; } catch (e) {} // (a long name from its start, where it stood)
}
function typingPlace() {
  const T = S.typing, inp = A.el.inp, L = S.L;
  if (!T || !L) return;
  if (TQ.on && (T.o.key || !T.o.fixed)) { typingTlq(T, inp, L); return; }
  let x = T.o.x;
  if (!T.o.fixed && T.o.kind === 'tempo') { const p = part(); if (p) x = Math.round((P.secOf(p, T.o.at) - S.start) / S.spp) + P.LW; }
  else if (!T.o.fixed && T.o.kind === 'meter') { const p = part(); if (p) x = Math.round((P.secOf(p, P.barTick(p, T.o.at)) - S.start) / S.spp) + P.LW; }
  const w = parseFloat(inp.style.width) || 70;
  x = Math.max(T.o.fixed ? 0 : P.LW, Math.min(L.w - w - 2, x));
  inp.style.translate = Math.round(x) + 'px ' + Math.round(T.o.y) + 'px'; // ((1.1.15) not transform: as it fades it is scaled a little, and that took its place with it (it went off to the left)
}
/* ((1.1.15) the look: over a mark, as high as its lane and with the words where the mark's are; over a name, wherever its row
   is by now. Out of sight: what is typed is taken, as by a click elsewhere */
function typingTlq(T, inp, L) {
  const o = T.o, p = part(), mark = !o.key;
  let x = 0, y = 0, off = false;
  if (mark) {
    if (!p) return;
    x = P.LW + 1 + (P.secOf(p, o.kind === 'tempo' ? o.at : P.barTick(p, o.at)) - S.start) / S.spp; y = P.HEAD + (o.kind === 'tempo' ? P.LANE : 0);
    off = !L.lanes || x < P.LW - 2 || x > L.w - 16;
  } else {
    const i = S.rows.findIndex(r => r.key === o.key);
    if (i < 0) { typingClose(false); return; }
    x = o.sec != null ? P.LW + 2 + Math.max(0, (o.sec - S.start) / S.spp) : o.x; y = L.rowsTop + i * P.ROW - S.y + offOf(o.key) + o.dy;
    off = L.fold || y < L.rowsTop - 6 || y > L.rowsTop + L.rowsH - 12;
  }
  if (off && T.there) { typingClose(true); return; }
  T.there = true;
  x = Math.max(mark ? P.LW : 0, Math.min(L.w - (parseFloat(inp.style.width) || 70) - 2, x));
  inp.style.translate = Math.round(x) + 'px ' + Math.round(y) + 'px';
}
function typingClose(keep) {
  const T = S.typing, inp = A.el.inp;
  if (!T) return;
  S.typing = null;
  const v = inp.value;
  inp.hidden = true;
  try { inp.blur(); } catch (e) {}
  if (keep) try { T.done(v); } catch (e) {}
  dirty();
}
/* the right-click menu (the editor's own menu look: .ve-menu / .ve-mi) */
/* ((1.1.15) btn: the button that opened it (it opens under it, and a second press shuts it); gone: called when it goes */
function menuOpen(e, items, btn, gone) {
  const m = A.el.menu, host = A.el.root && A.el.root.parentNode;
  if (!m || !host) return;
  if (m.parentNode !== host) host.appendChild(m);
  if (S.menu) menuClose();
  m.textContent = '';
  m.classList.remove('va-keys');
  m.classList.toggle('va-ticks', items.some(it => 'check' in it));
  for (const it of items) {
    if (it.sep) { if (m.lastChild && !m.lastChild.classList.contains('va-msep')) { const s = m.appendChild(mk('div', 'va-msep')); s.setAttribute('role', 'separator'); } continue; } // ((1.1.15) a line, a heading, the colors
    if (it.head) { m.appendChild(mk('div', 'va-mhead', it.head)); continue; }
    if (it.colors) {
      const box = m.appendChild(mk('div', 'va-msw'));
      const sw = (c, label, cls, fn) => { const b = box.appendChild(mk('button', cls)); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); if (c) { b.style.setProperty('--c', c); b.setAttribute('aria-pressed', String(c.toLowerCase() === it.now)); } b.addEventListener('click', ev => { ev.stopPropagation(); menuClose(); fn(); }); return b; };
      for (const c of it.colors) sw(c, c, '', () => it.pick(c));
      sw('', 'Another color, or the theme\'s…', 'va-mmore', () => it.more());
      continue;
    }
    const row = mk('div', 've-mi' + (it.off ? ' off' : ''));
    row.setAttribute('role', 'check' in it ? 'menuitemcheckbox' : 'menuitem');
    if ('check' in it) { row.setAttribute('aria-checked', String(!!it.check)); if (it.check) row.innerHTML = '<svg class="va-mtick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>'; }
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
  let ex = e.clientX, ey = e.clientY;
  if (btn || (!ex && !ey && e.currentTarget && e.currentTarget.getBoundingClientRect)) { // ((1.1.15) a button: under it, over it where there is no room under it, else beside it
    const q = (btn || e.currentTarget).getBoundingClientRect(), y1 = L.y + q.bottom + 4 - rb.top + mh;
    ex = q.left; ey = q.bottom + 4;
    if (y1 > vh - 4) { if (L.y + q.top - rb.top - 4 - mh >= 4) ey = q.top - 4 - mh; else ex = q.right + 4; }
  }
  const x = Math.max(4, Math.min(L.x + ex - rb.left, vw - mw - 4)), y = Math.max(4, Math.min(L.y + ey - rb.top, vh - mh - 4));
  m.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  S.menu = { btn: btn || null, gone: gone || null };
}
/* ((1.1.15) THE KEYS OF AN OPEN MENU (rows .ve-mi, colors .va-msw button), as the menu bar's: Up and Down mark a row, Left and
   Right go through the colors, Enter or Space presses it, Esc and Tab close. close(): shuts it. Also there for the piano
   roll's own menu (MAPVocalArrange.menuKey) */
function menuKey(e, m, close) {
  const k = e.key;
  if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta') return;
  e.preventDefault(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); else e.stopPropagation();
  if (k === 'Escape' || k === 'Tab') { close(); return; }
  const els = Array.from(m.querySelectorAll('.ve-mi:not(.off),.va-msw button')), at = els.findIndex(x => x.classList.contains('vt-hi'));
  if (k === 'Enter' || k === ' ') { if (at >= 0 && !e.repeat) els[at].click(); return; }
  if (!/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(k)) return;
  let n = 0;
  const to = P.menuStep(els.map(x => ({ n: x.classList.contains('ve-mi') ? (n = 0, -1) : n++ })), at, k);
  if (to < 0) return;
  m.classList.add('va-keys');
  menuMark(m, els[to]);
  if (els[to].scrollIntoView) els[to].scrollIntoView({ block: 'nearest' });
}
function menuMark(m, el) { for (const x of m.querySelectorAll('.vt-hi')) if (x !== el) x.classList.remove('vt-hi'); if (el) el.classList.add('vt-hi'); }
function menuClose() { const m = A.el.menu, was = S.menu; S.menu = null; if (was && was.gone) was.gone(); if (m && !m.hidden) { if (window.MAPMotion) MAPMotion.echo(m); m.hidden = true; m.textContent = ''; } } // ((1.1.15) its picture fades out

/* ---- joining the editor ---- */
function attach(U) {
  if (!U || A.U || typeof U.registerHead !== 'function') return false;
  A.U = U;
  loadPrefs();
  build();
  if (A.el.root) {
    U.registerHead({ id: 'arrangement', order: 30, wide: false, el: A.el.root, display: 'block', shown: () => S.shown || (TQ.on && GL.v > 0), height: (room, all, t, rest) => height(room, t, rest), end: room => (S.shown ? fitOf(room, room).h : 0), goes: t => (GL.t0 ? { id: GL.t0, q: glideAt(t) } : null), least: hard => (!S.shown ? 0 : S.fold || hard ? headOf(false) : leastOf(S.lanes)), place: r => { try { place(r); } catch (e) {} },
      spot: r => { const L = S.L; return L && !L.fold && L.rowsH >= 56 ? { x: r.x + P.LW + L.cw / 2, y: r.y + L.ch - 10 } : null; } }); // ((1.1.1, r5 look) where the editor's "Rendering" pill floats, as in Studio 2: the bottom center of the timeline (not in a folded or very low Arrangement: the roll's then)
    if (U.setStrip) U.setStrip(!S.shown);
  }
  commands(U);
  if (U.on) {
    U.on('part', () => { const was = S.lastTime; S.lastTime = null; S.sel = null; timeWatch(); if (was && S.lastTime && was.key !== S.lastTime.key) timeFade(); dirty(); }); // (the roll fades over to the next part by itself)
    U.on('change', () => { timeWatch(true); dirty(); });
    U.on('voice', () => dirty());
    // ((1.1.5, wf-ui) notes chosen in the piano roll (by the keys: Tab, Ctrl+A, a lyric box's Tab — no click outside here to
    // let go): a selected mark or note group lets go, so Delete is the notes' again — it deleted the group, and its notes
    U.on('selection', a => { if (Array.isArray(a) && a.length && (S.sel || S.gsel)) { S.sel = null; S.gsel = null; dirty(); } });
    U.on('mode', on => { menuChecks(); if (on) S.openAt = now(); if (!on) { if (S.typing) typingClose(false); menuClose(); S.sel = null; S.gsel = null; S.drag = null; S.hover = null; S.lastTime = null;
      S.drop = S.ret = null; S.gone = []; FADE.clear(); SHADE.clear(); GV.on = false; S.keysWas = null; S.rowsSig = ''; S.choiceWas = undefined; S.hoverMark = null; /* ((1.1.15) opened again, it is simply there */ } dirty(); });
  }
  return true;
}

const API = {
  attach, pure: P, tlq, menuClose, setHeight, orderOut, moveRow, order, rekey, redraw: () => dirty(), // ((1.1.15) orderOut: what a project keeps of the rows' order // ((tlq-look) the look's switch; the height set by the function bar's drag
  state: () => ({ low: !!(A.el.root && A.el.root._low), shown: S.shown, folded: S.fold, lanes: S.lanes, lanesOn: lanesOn(), height: Math.round(S.most ? Math.min(S.h, Math.max(S.most, leastOf(true))) : S.h) }),
  tracks: () => rowsFresh().map((r, index) => ({ index, name: r.name, current: rowOn(r), vocal: r.vocal })),
  marks: () => { const p = part(); return p ? { tempo: P.tempoList(p), meter: P.meterList(p) } : null; },
  tempoRange: () => tempoNow(), // ((1.1.5, solid round 3) { lo, hi, who, words }: what the edited part's tempo can be (vocaltop.js's tempo box too)
  seek, menuKey, setTempo: c => cmdTempo(c), setMeter: c => cmdMeter(c), markSet, markDel,
  _S: S, _place: place, _height: height, _rename: rename, // ((1.1.5, names) _rename: the tests'
};
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') { window.MAPVocalArrange = API; if (window.MAPVocalUI) attach(window.MAPVocalUI); }
})();
