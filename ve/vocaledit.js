/* (1.0.29, editor) The vocal editor's core: window.MAPVocalEdit — the edit model the Edit mode of the piano roll works
   on (v129-notes/briefs/editor-contract.md). No DOM, no sound, no file reading: a part (VPart) and its notes (VNote)
   in ticks, the operations that change them, undo / redo, the tempo and snap sums, a phrase of lyrics spread over
   notes, the page's own score object made of a part (what the roll draws at once after every edit), the page's loaded
   score as parts (kind 'score'), and those parts written out as a Synthesizer V 2 project ("Save edited score…").
   (1.1.1, arrange) An operation more: { t: 'time', tempo?, meter? } — the part's tempo marks and time signatures (the
   Arrangement's lanes, vocalarrange.js), one undo step like any other; see timeOp.
   One file for the page and for Node (module.exports: tests/vocaledit.test.js).

   How it stays fast with thousands of notes: part.notes is one array, kept sorted by `on`, and is never copied. A
   note that changes is replaced by a NEW object with the same id (a note object itself is never changed once it is in
   the part — so `before === after` tells whether anything changed, and an undo step is just the pairs [before,
   after] of the notes it touched, plus the cut-out stretches of the curves). A few notes are found by binary search;
   many at once (select all, move) go through one pass over the array.

   The rules (the contract's): whole ticks, times ≥ 0, keys 0..127, no note shorter than a 64th, and the notes of one
   part never overlap. Overlaps are settled by where the notes START: an earlier note is cut off where the next one
   begins — except that the notes an operation touches keep what they were given (dev 107, lead: drawing a note over
   others had cut the new note short): an untouched note that starts inside a touched one has its start moved to the
   touched one's end. The notes an operation touches win: an untouched note that starts at the
   very same tick is taken out; an untouched note that would be left shorter than a 64th is taken out; and where an
   untouched note would cut a touched one to less than a 64th, the untouched one goes. A part that comes in with
   overlapping notes (chords) is left as it is until one of them is touched. */
(function () {
'use strict';
const BLICK = 705600000;            // Synthesizer V: to a quarter note
const MAXUNDO = 500, BULK = 256;    // undo steps kept · more touched notes than this: one pass over the array
const VIB = { depth: 1, rate: 5.5, start: 0.25, fadeIn: 0.2, fadeOut: 0.2 }; // (as the page draws Synthesizer V's: svpUtaLines)
const SPECIAL = /^(br|cl|sil|pau)$/i;
let seq = 0;
const rid = () => 'n:' + Math.random().toString(36).slice(2, 10) + (seq++).toString(36);
const copyOf = x => { if (!x || typeof x !== 'object') return x; try { return typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)); } catch (e) { return x; } };
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);

/* ================= tempo and bars ================= */
const TS = new WeakMap(), MS = new WeakMap();
function tpqOf(part) { return part && part.tpq > 0 ? part.tpq : 480; }
function segsOf(part) {
  const T = part && Array.isArray(part.tempo) ? part.tempo : null, tpq = tpqOf(part);
  let g = T && TS.get(T);
  if (g && g.tpq === tpq && g.n === T.length) return g;
  const list = (T || []).filter(t => t && t.bpm > 0 && isFinite(t.bpm) && isFinite(t.tick)).map(t => ({ tick: Math.max(0, t.tick), bpm: t.bpm })).sort((a, b) => a.tick - b.tick);
  if (!list.length || list[0].tick > 0) list.unshift({ tick: 0, bpm: list.length ? list[0].bpm : 120 });
  const c = [], s = [], spt = [];
  let acc = 0;
  list.forEach((t, i) => { if (i) acc += (t.tick - c[i - 1]) * spt[i - 1]; c.push(t.tick); s.push(acc); spt.push(60 / (t.bpm * tpq)); });
  g = { tpq, n: T ? T.length : 0, c, s, spt, bpm: list.map(t => t.bpm) };
  if (T) TS.set(T, g);
  return g;
}
function last(xs, v) { // the last index whose value is ≤ v (0 at least)
  let lo = 0, hi = xs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (xs[m] <= v) lo = m; else hi = m - 1; }
  return lo;
}
function secOf(part, tick) { const g = segsOf(part), i = last(g.c, tick); return g.s[i] + (tick - g.c[i]) * g.spt[i]; }
/* (not rounded: a place between two ticks is a fair answer — round it where a note goes) */
function tickOf(part, sec) { const g = segsOf(part), i = last(g.s, sec); return g.c[i] + (sec - g.s[i]) / g.spt[i]; }
function barsOf(part) {
  const M = part && Array.isArray(part.meter) ? part.meter : null, tpq = tpqOf(part);
  let g = M && MS.get(M);
  if (g && g.tpq === tpq && g.n === M.length) return g;
  const list = (M || []).filter(m => m && m.bar >= 0 && m.num > 0 && m.den > 0).slice().sort((a, b) => a.bar - b.bar);
  if (!list.length || list[0].bar > 0) list.unshift({ bar: 0, num: list.length ? list[0].num : 4, den: list.length ? list[0].den : 4 });
  const bar = [], at = [], len = [], sig = [];
  list.forEach((m, i) => {
    const L = m.num * 4 * tpq / m.den;
    if (i && m.bar === bar[bar.length - 1]) { len[len.length - 1] = L; sig[sig.length - 1] = m; return; }
    at.push(i ? at[at.length - 1] + (m.bar - bar[bar.length - 1]) * len[len.length - 1] : 0);
    bar.push(m.bar); len.push(L); sig.push(m);
  });
  g = { tpq, n: M ? M.length : 0, bar, at, len, sig };
  if (M) MS.set(M, g);
  return g;
}
/* The bar a tick is in: { bar (its number, 0 first), start, len (ticks), num, den }. */
function barAt(part, tick) {
  const g = barsOf(part), i = last(g.at, tick), k = Math.max(0, Math.floor((tick - g.at[i]) / g.len[i] + 1e-9));
  return { bar: g.bar[i] + k, start: g.at[i] + k * g.len[i], len: g.len[i], num: g.sig[i].num, den: g.sig[i].den };
}
/* div → ticks: 1/4, 1/8 … (a share of a whole note), '1/8t' (triplets), also '1/8' as text; 'bar' → -1; off → 0 */
function divTicks(part, div) {
  if (!div || div === 'off') return 0;
  if (div === 'bar') return -1;
  const whole = 4 * tpqOf(part);
  if (typeof div === 'number') return div > 0 ? whole * div : 0;
  const m = /^\s*(\d+)\s*\/\s*(\d+)\s*(t?)\s*$/i.exec(String(div));
  if (!m || !+m[2]) return 0;
  return whole * +m[1] / +m[2] * (m[3] ? 2 / 3 : 1);
}
/* The nearest grid line to a tick. The grid starts again at every bar (so 3/4, 6/8, a bar the step doesn't fill),
   and every bar line is a grid line. div 0: no grid — the tick itself, whole and not below 0. */
function snap(part, tick, div) {
  tick = Math.max(0, num(tick, 0));
  const st = divTicks(part, div);
  if (!st) return Math.round(tick);
  const B = barAt(part, tick), end = B.start + B.len, r = tick - B.start;
  if (st < 0) return Math.round(r * 2 >= B.len ? end : B.start);
  const lo = B.start + Math.floor(r / st + 1e-9) * st, hi = Math.min(lo + st, end);
  return Math.round(tick - lo >= hi - tick ? hi : lo);
}
/* How far one step of the grid is at a tick (the arrow keys): a bar's length for 'bar', a 64th with the grid off. */
function snapStep(part, tick, div) {
  const st = divTicks(part, div);
  if (st < 0) return Math.round(barAt(part, Math.max(0, num(tick, 0))).len);
  return Math.max(1, Math.round(st || minLen(part)));
}
function minLen(part) { return Math.max(1, Math.round(tpqOf(part) / 16)); } // a 64th note
/* ((1.1.1, arrange) A part's tempo marks and time signatures as the session keeps them after an edit (the Arrangement's
   Tempo and Signature lanes): whole ticks, one mark a tick (the last one said), the first at tick 0 (bpm 20 … 400, to
   the hundredth, as Studio 2 shows it); one signature a bar, the first at bar 0 (numerator 1 … 32, denominator 1 … 32,
   a power of two). → { tempo, meter }: new arrays (the caches of the tempo map go by the arrays themselves). */
const BPM_LO = 20, BPM_HI = 400;
function timeNorm(tempo, meter) {
  const by = new Map(), bm = new Map();
  for (const t of Array.isArray(tempo) ? tempo : []) {
    if (!t || !isFinite(t.tick) || !(t.bpm > 0) || !isFinite(t.bpm)) continue;
    by.set(Math.max(0, Math.round(t.tick)), Math.round(Math.min(BPM_HI, Math.max(BPM_LO, t.bpm)) * 100) / 100);
  }
  const T = [...by.keys()].sort((a, b) => a - b).map(tick => ({ tick, bpm: by.get(tick) }));
  if (!T.length) T.push({ tick: 0, bpm: 120 });
  if (T[0].tick > 0) T.unshift({ tick: 0, bpm: T[0].bpm });
  for (const m of Array.isArray(meter) ? meter : []) {
    if (!m || !isFinite(m.bar) || !isFinite(m.num) || !isFinite(m.den)) continue;
    const num2 = Math.round(m.num), den = Math.round(m.den);
    if (num2 < 1 || num2 > 32 || den < 1 || den > 32 || (den & (den - 1))) continue;
    bm.set(Math.max(0, Math.round(m.bar)), { bar: Math.max(0, Math.round(m.bar)), num: num2, den });
  }
  const M = [...bm.keys()].sort((a, b) => a - b).map(b => bm.get(b));
  if (!M.length || M[0].bar > 0) M.unshift({ bar: 0, num: M.length ? M[0].num : 4, den: M.length ? M[0].den : 4 });
  return { tempo: T, meter: M };
}
const timeKey = (tempo, meter) => JSON.stringify([(tempo || []).map(t => [t.tick, t.bpm]), (meter || []).map(m => [m.bar, m.num, m.den])]);

/* ================= (1.1.1, arrange) note groups =================
   The Arrangement's blocks (vocalarrange.js), as Synthesizer V Studio 2 has them: a part's notes and curves lie in note
   groups. part.groups — a format's read gives it (vefmt-sv.js: the track's own group and each placed library group;
   vefmt-v7.js: the part itself); without it the part is ONE group ('all', made here from its notes) —:
     [{ id, name, off (ticks: where the group's own time 0 lies on the song — Studio's blickOffset), lo, hi (ticks: the
       stretch it shows on the song — blickAbsoluteBegin / End; null: open, the track's own group), edges (its stretch can
       be resized), main (the track's own group: no name of its own, no edges), whole (the part as one), fit (its edges
       never leave a note out — VOCALOID's parts grow to their notes), snug ((1.1.5) no stretch of its own: always its
       notes' — the format keeps no length, and no hidden note: VoiSona's song), noName (nothing keeps a name for it), mute, shared,
       lib (the library group it places: linked groups share it), r (the format's own key), hidden: [the group's notes
       outside its stretch: kept, not shown, not sung — Studio 2's manual: "Notes outside a note group will be hidden and
       will not produce sound … You can access these notes by extending the length of the note group"] }]
   A note's group: its src.r where the format gave one (vefmt-sv.js), else the first group whose stretch it starts in
   (lo ≤ on < hi), else the track's own (or the whole part). A curve's point: the first group whose stretch holds it (lo
   ≤ t ≤ hi), else the track's own — as vefmt-sv.js ownerOf counts them.
   The session's op { t: 'group', id, d?, lo?, hi?, name?, mute?, del? } (one undo step): d moves the group (its notes,
   hidden ones too, and its points; the stretch and off with them — never before the song's start); lo / hi resize it
   (notes outside go hidden, hidden ones inside come back; a fit group never leaves a note out; (1.1.5) a snug one: the
   notes that start outside are deleted — nothing would keep them hidden —, and it never grows); name renames it (every
   placement of the same library group: linked groups share the name); mute; del deletes it with its notes and points.
   relayLine(line, G0, G1): a curve after the groups went from G0 to G1 — each point goes with its group (by its off),
   a group's points go with it when it is deleted, and a point that ends up inside another group's stretch is hidden
   there (left out). The format writes the same (vefmt-sv.js relay: its own copy of these rules). */
const isGrp = g => !!g && typeof g === 'object';
const openOf = g => g.lo == null || g.hi == null || !isFinite(g.lo) || !isFinite(g.hi);
function ownerAt(G, t) {
  let main = null;
  for (const g of G) {
    if (!isGrp(g)) continue;
    if (g.main || g.whole) { if (!main) main = g; continue; }
    if (!openOf(g) && t >= g.lo && t <= g.hi) return g;
  }
  return main;
}
/* ((1.1.5, hunt4) a group whose mark no longer holds a note: one with edges of its own (Studio 2's placed group — not
   VOCALOID7's part, which grows to its notes: fit; not a library group placed more than once: its notes stay its own
   wherever they go) that the note now starts outside of. vefmt-sv.js patch writes such a note into the group it starts
   in, else the track's own (it would be hidden there, not sung): the editor counts it the same at once — its old block
   in the Arrangement went on counting it, moved it with that block and deleted it with it, until the part was opened
   again). The session marks such a note with the group it went to (src.gr, regroup in the session: the format keeps its
   own src.r, what it finds the note's project note by until it is written) */
const markOut = (g, n) => !!g.edges && !g.fit && !g.main && !g.whole && !openOf(g) && !(g.shared > 1) && (n.on < g.lo || n.on >= g.hi);
function homeOf(G, g, n) { // (as the format: the first placed group with edges it starts in, else the track's own)
  let main = null;
  for (const x of G) { if (!isGrp(x) || x === g) continue; if (x.main || x.whole) { if (!main) main = x; continue; } if (x.edges && !openOf(x) && n.on >= x.lo && n.on < x.hi) return x; }
  return main;
}
const markOf = n => (n && n.src && typeof n.src === 'object' ? (n.src.gr !== undefined && n.src.gr !== null ? n.src.gr : n.src.r) : undefined);
function noteGroup(G, n) {
  const r = markOf(n);
  if (r !== undefined && r !== null) {
    const g = G.find(x => isGrp(x) && x.r !== undefined && String(x.r) === String(r));
    if (g) return markOut(g, n) ? homeOf(G, g, n) || g : g;
  }
  let main = null;
  for (const g of G) {
    if (!isGrp(g)) continue;
    if (g.main || g.whole) { if (!main) main = g; continue; }
    if (!openOf(g) && n.on >= g.lo && n.on < g.hi) return g;
  }
  return main;
}
/* the part's groups: its own list, or the whole part as one (its notes' stretch) */
function groupsOf(part) {
  if (part && Array.isArray(part.groups) && part.groups.some(isGrp)) return part.groups.filter(isGrp);
  const ns = part && Array.isArray(part.notes) ? part.notes : [];
  let lo = Infinity, hi = -Infinity;
  for (const n of ns) { if (n.on < lo) lo = n.on; if (n.on + n.dur > hi) hi = n.on + n.dur; }
  return [{ id: 'all', name: part && part.name ? String(part.name) : '', off: 0, lo: null, hi: null, edges: false, whole: true, noName: true, noDel: true, synth: true, span: ns.length ? [lo, hi] : null }];
}
/* What the Arrangement draws: each group with its notes shown and where it lies → [{ g, from, to (ticks; an open group: its
   notes' stretch — null when it has none), notes (shown), hidden (count) }] */
function groupSpans(part) {
  const G = groupsOf(part), by = new Map(G.map(g => [g, []]));
  for (const n of part && Array.isArray(part.notes) ? part.notes : []) { const g = noteGroup(G, n); if (g && by.has(g)) by.get(g).push(n); }
  return G.map(g => {
    const ns = by.get(g);
    let from = null, to = null;
    if (!openOf(g)) { from = g.lo; to = g.hi; }
    else if (ns.length) { from = Infinity; to = -Infinity; for (const n of ns) { if (n.on < from) from = n.on; if (n.on + n.dur > to) to = n.on + n.dur; } }
    return { g, from, to, notes: ns, hidden: Array.isArray(g.hidden) ? g.hidden.length : 0 };
  });
}
function relayLine(line, G0, G1, fixed) {
  if (!Array.isArray(line) || !line.length) return Array.isArray(line) ? line : [];
  const by1 = new Map(G1.filter(isGrp).map(g => [g.id, g])), out = [];
  let moved = false;
  for (const p of line) {
    if (!p) continue;
    const g0 = ownerAt(G0, p[0]);
    if (!g0) { out.push(p); continue; } // (nothing owns it: as it is)
    const g1 = by1.get(g0.id);
    if (!g1) { moved = true; continue; } // (its group went: its points go)
    const d = fixed && fixed(g0) ? 0 : num(g1.off, 0) - num(g0.off, 0), t = p[0] + d, o1 = ownerAt(G1, t);
    if ((o1 && o1.id !== g0.id) || t < 0) { moved = true; continue; } // (inside another group's stretch now: hidden there)
    if (d) moved = true;
    out.push(d ? [t, p[1]] : p);
  }
  if (!moved) return line;
  out.sort((a, b) => a[0] - b[0]);
  return out.filter((p, i) => !(i + 1 < out.length && out[i + 1][0] === p[0])); // (one value a tick)
}
/* ((1.1.5, wf-sv2) WALLS — the lead's rule for Synthesizer V's note groups (round 9 #1), as for VOCALOID7's parts (fitGrow's
   floor / ceil): a group's notes never come to lie on the notes of ANOTHER group of the same track. What Studio 2 sings
   where notes of two groups overlap is not known (two voices at once? one of them?), and the editor showed both — the
   Arrangement moved a group onto the track's own notes (or resized it so that hidden notes came back there), and nothing
   settled them. Now: a group moved (the Arrangement's d), a group made longer (its hidden notes coming back), a note moved
   or made longer stops at the other groups' notes, as against a wall — where it would land on one it goes back toward
   where it came from, all of its block together, until it lies against it (dragged on past it, to where there is room,
   it lands there). Notes that overlap ALREADY (a file made so elsewhere) are left as they are and shown as they are: they
   neither stop nor are cut. A NEW note (drawn, pasted) cuts what it is put on, as before.
   wallBack(list, d) → how far (0 … |d|) a block that went d ticks goes back: list [[from, to, near] …] — each note where it
   landed, and near(a, b) → the notes ({ on, dur }) it may not lie on that lie on [a, b). Touching is no overlap. */
function wallBack(list, d) {
  if (!d || !list.length) return 0;
  const s = d > 0 ? 1 : -1, max = Math.abs(d);
  let D = 0;
  // (from where it landed, back step by step: where a note of the block lies on a wall, it goes back until it is clear of
  // it — looked at only where the block is: a long drag over a big part asks of the notes near it alone)
  for (let k = 0; k < 100000; k++) {
    let next = D;
    for (const x of list) for (const m of x[2](x[0] - s * D, x[1] - s * D)) next = Math.max(next, s > 0 ? x[1] - m.on : m.on + m.dur - x[0]);
    if (next <= D) return D;
    D = next;
    if (D >= max) return max;
  }
  return Math.min(D, max);
}

/* ================= a phrase over notes ================= */
/* lyricsSplit(text, n, o) → the lyric of each of n notes. The pieces: a word (cut at spaces; "hel-lo" is two pieces,
   or, with o.plus — Synthesizer V's way —, the whole word and then '+'); a kana with its small kana (きゃ; っ and ん
   are pieces of their own; ー alone is a held note: '-'); every kanji / hanzi; every hangul block. '-' and '+' typed
   as words stay what they are. Punctuation is dropped. More notes than pieces: the rest get '-'. Fewer: what is left
   over goes onto the last note. No n: all the pieces. An empty text: n times ''. (Characters by their numbers, so no
   editor or tool can spoil them.) */
const RX = {
  smallKana: /[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/,
  kana: /[ぁ-ゖゝ-ゟァ-ヺヽ-ヿｦ-ﾟ]/,
  long: /ー/,
  ideo: /[々㐀-䶿一-鿿豈-﫿]|[\ud840-\ud87f][\udc00-\udfff]/,
  hangul: /[가-힯]/,
  cjkPunct: /[　-〄〆-〿・！-／：-＠［-｀｛-･]/,
  edge: /^[\s.,!?;:"()\[\]{}~…“”‘«»¿¡]+|[\s.,!?;:"()\[\]{}~…“”«»]+$/g,
};
/* ((1.1.5, solid) lyricsFit(text, n, o) → { words: lyricsSplit's, left: how many typed words had no note to go to }.
   For a singer that sings one word a note (o.join 'tail' / 'head': VOCALOID7, VoiSona) a phrase with more than the
   notes takes them as its own lyric box does (typed(), with the notes as its room): the words that would run past the
   last note are parted into fewer pieces first — the last words first, down to the whole word ("hello world" on two
   notes: "hello" "world", not "hel-" "lo world") —, and what is still left over is left off (left; the editor says so)
   — no note of theirs sings two words ("lo world" was written so: VOCALOID7 sings a note of several syllables "oo").
   A run of kana typed with no space between is one word there, as in that box. Every other singer: as before, what is
   left over goes onto the last note. */
function lyricsFit(text, n, o) {
  const plus = !!(o && o.plus), join = !plus && o && (o.join === 'tail' || o.join === 'head') ? o.join : '', out = [], cj = []; // cj[i]: piece i is kana / kanji / hangul (joined without a space)
  let word = '', lastKana = false, wn = 0, tok = 0;
  const wd = [], tk = []; // ((1.1.5) wd[i]: which word piece i is of — the pieces a word was parted into share one; ((1.1.5, solid) tk[i]: which typed word (between spaces) it is of
  const push = (s, c, w) => { out.push(s); cj.push(!!c); wd.push(w == null ? ++wn : w); tk.push(tok); };
  const flush = () => {
    let w = word.replace(RX.edge, '');
    word = '';
    if (!w) return;
    lastKana = false;
    if (w === '-' || w === '+') { push(w, true); return; }
    const parts = w.split('-').filter(Boolean);
    if (parts.length > 1 && !/^-/.test(w)) {
      if (plus) { push(parts.join(''), false); for (let i = 1; i < parts.length; i++) push('+', true); }
      else if (join) { const id = ++wn; for (const p of spread(parts, join)) push(p, false, id); } // ((1.1.5) "hel-" "lo" / "hel" "-lo": the singer's own way)
      else for (const p of parts) push(p, false);
    } else if (join && o.split === 'en' && w.length > 2 && isWordy(w) && w[w.length - 1] !== '-') { // ((1.1.5) … and a word of several syllables parted by itself, as its own box does)
      const id = ++wn; for (const p of spread(syllables(w), join)) push(p, false, id);
    } else push(w, false);
  };
  // ((1.1.5, hunt3) a word that starts with "." is phonemes ("la .k a": "k a" sung on one note), and takes the rest of the
  // text with it — as the lyric box takes it (typed). Its "." was taken off here as punctuation: "k" and "a", two words)
  const all0 = String(text == null ? '' : text), dm = /(^|\s)\.(?=[^\s.,!?;:…'"“”])/.exec(all0), dot = dm ? all0.slice(dm.index + dm[1].length).trim() : ''; // (not an ellipsis "…" typed as dots: "la ... la")
  for (const ch of dm ? all0.slice(0, dm.index + dm[1].length) : all0) {
    if (/\s/.test(ch)) { flush(); lastKana = false; tok++; }
    else if (RX.long.test(ch)) { flush(); if (out.length) push('-', true); lastKana = false; }
    else if (RX.kana.test(ch)) {
      flush();
      if (RX.smallKana.test(ch) && lastKana) out[out.length - 1] += ch;
      else { push(ch, true); lastKana = true; }
    } else if (RX.ideo.test(ch) || RX.hangul.test(ch)) { flush(); push(ch, true); lastKana = false; }
    else if (RX.cjkPunct.test(ch)) { flush(); lastKana = false; tok++; }
    else word += ch;
  }
  flush();
  if (dot.length > 1) { tok++; push(dot.replace(/\s+/g, ' '), false); } // ((1.1.5, hunt3) see dm above
  if (n == null) return { words: out, left: 0 };
  n = Math.max(0, Math.floor(+n) || 0);
  if (!out.length) return { words: new Array(n).fill(''), left: 0 };
  if (out.length <= n) { while (out.length < n) out.push('-'); return { words: out, left: 0 }; }
  if (!n) return { words: [], left: 0 };
  // pieces idx[] (of one place) as one word: the pieces of ONE word the singer's way ("hel-" "lo", "beau" "-ti" "-ful")
  // are that word's rest again — "hello", "-tiful" —, not "hel- lo" and "-ti -ful", which no singer reads as a word
  const merge = idx => {
    let rest = '', restCj = true, prevW = -1;
    for (const i of idx) {
      if (out[i] === '-' || out[i] === '+') continue;
      if (join && wd[i] === prevW) rest = join === 'tail' ? rest.replace(/-$/, '') + out[i] : rest + out[i].replace(/^-/, '');
      else rest += (rest && !(cj[i] && restCj) ? ' ' : '') + out[i];
      restCj = cj[i]; prevW = wd[i];
    }
    return rest || out[idx[0]];
  };
  if (!join) { const idx = []; for (let i = n - 1; i < out.length; i++) idx.push(i); return { words: out.slice(0, n - 1).concat([merge(idx)]), left: 0 }; }
  // ((1.1.5, solid) one word a note: as the singer's own lyric box takes a line (see lyricsFit above)
  const W = [];
  for (let i = 0; i < out.length; i++) { if (!W.length || tk[W[W.length - 1][0]] !== tk[i]) W.push([]); W[W.length - 1].push(i); }
  const P = W.map(idx => idx.map(i => out[i]));
  let total = out.length;
  for (let j = W.length - 1; j >= 0 && total > n; j--) {
    const c = W[j].length, k = Math.max(1, c - (total - n));
    if (k < c) { P[j] = P[j].slice(0, k - 1).concat([merge(W[j].slice(k - 1))]); total -= c - k; }
  }
  const flat = [].concat(...P);
  return { words: flat.slice(0, n), left: Math.max(0, flat.length - n) };
}
function lyricsSplit(text, n, o) { return lyricsFit(text, n, o).words; }

/* ================= notes ================= */
const PH_TIMING = /^ph[OSDWPA]\d+$/; // ((1.1.5, solid) a note's phoneme timing in its attrs (vocalphon.js, the adapters' PHON): see 'split'
function vibOf(v) {
  if (!v || typeof v !== 'object') return null;
  return { depth: Math.max(0, num(v.depth, VIB.depth)), rate: Math.max(0.1, num(v.rate, VIB.rate)), start: Math.max(0, num(v.start, VIB.start)),
    fadeIn: Math.max(0, num(v.fadeIn, VIB.fadeIn)), fadeOut: Math.max(0, num(v.fadeOut, VIB.fadeOut)) };
}
function noteOf(part, f, id) {
  const min = minLen(part);
  const n = { id: id != null ? String(id) : rid(), on: Math.max(0, Math.round(num(f.on, 0))), dur: Math.max(min, Math.round(num(f.dur, min))),
    key: Math.min(127, Math.max(0, Math.round(num(f.key, 60)))), lyric: f.lyric == null ? '' : String(f.lyric), phon: f.phon == null ? '' : String(f.phon),
    vib: vibOf(f.vib), attrs: f.attrs && typeof f.attrs === 'object' ? Object.assign({}, f.attrs) : {}, src: f.src };
  if (f.takes && typeof f.takes === 'object') n.takes = f.takes; // ((1.1.1, singer) a singer's AI retakes of the note (vefmt-sv.js): carried as they are — an edit gives a new object)
  n.lyric = wordIn(part, n.lyric, n.phon); // ((1.1.5, hunt3) see wordIn
  return n;
}
/* ((1.1.5, hunt3) The word a note is given as its singer will have it — the user's "what you see in the editor is what is
   there": a note with no word where its singer writes one all the same (typing().blank — VoiSona's "la": its files keep a
   word on every note), and "+" for a singer with no such mark (caps.syllable false — VOCALOID7 and VoiSona write it "-",
   their wordOut). The editor showed '' and "+" until the part was opened again, then "la" and "-". ((1.1.5, hunt4)) Also
   Synthesizer V's "la" (its own projects keep a word on every note — its new notes take its Note Default Lyrics — and the
   editor's other ways in already wrote "la": vefmt-sv.js wordOf) and VOCALOID7's "a" (vefmt-v7.js NO_WORD: the real one
   drops a note with none), there with phonemes typed too (blankAll). */
function blankOf(part, phon) {
  if (!part || typeof part !== 'object' || kindOfPart(part) === 'score') return '';
  try { const t = typing(part); return !phon || t.blankAll ? t.blank : ''; } catch (e) { return ''; } // ((1.1.5, hunt4) blankAll: also with phonemes typed (VOCALOID7 keeps a word beside them)
}
function wordIn(part, lyric, phon) {
  if (!part || typeof part !== 'object' || kindOfPart(part) === 'score') return lyric;
  if (!lyric) return blankOf(part, phon) || lyric;
  if (lyric === '+') { // (only where the singer's adapter SAYS it has none — a kind no adapter is known for keeps what is typed)
    const f = allFormats()[kindOfPart(part)];
    let c = null;
    try { c = f ? (typeof f.capsOf === 'function' ? f.capsOf(part) : f.caps) : null; } catch (e) { c = null; }
    if (c && c.syllable === false) return '-';
  }
  return lyric;
}
/* ((1.1.5) A score's note may carry what the page read of its word (scorePart): glue — it goes on with the word of the
   note before — and phonOwn — sounds typed on it. They belong to that word: a note changed in another way (its key, its
   length, a setting) keeps them; a note given another word loses them — as the page's own notes do (pageNotes: src.glue
   only while the word is the same). A key change had dropped the glue ("sum" "mer" went to a singer as two words) and
   new words typed over glued notes had kept it ("hel lo" went as one word, "hel-" "lo"). → neu, changed in place */
function carryWord(old, neu) {
  const same = String(old.lyric == null ? '' : old.lyric) === String(neu.lyric == null ? '' : neu.lyric);
  for (const k of ['glue', 'phonOwn']) { if (same && old[k] !== undefined) neu[k] = old[k]; else if (!same) delete neu[k]; }
  return neu;
}
/* ((1.1.5) Does a 'set' change anything of a note? (its every field the same, the vibrato's and the settings' values too) */
function sameNote(a, b) {
  if (a.on !== b.on || a.dur !== b.dur || a.key !== b.key || a.lyric !== b.lyric || a.phon !== b.phon || a.src !== b.src || a.takes !== b.takes || a.glue !== b.glue || a.phonOwn !== b.phonOwn) return false;
  const va = a.vib || null, vb = b.vib || null;
  if (!va !== !vb || (va && Object.keys(VIB).some(k => va[k] !== vb[k]))) return false;
  const A = a.attrs || {}, B = b.attrs || {}, ka = Object.keys(A);
  return ka.length === Object.keys(B).length && ka.every(k => A[k] === B[k]);
}
function lower(ns, on) { // the first index whose note starts at or after `on`
  let lo = 0, hi = ns.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ns[m].on < on) lo = m + 1; else hi = m; }
  return lo;
}
function upper(ns, on) {
  let lo = 0, hi = ns.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ns[m].on <= on) lo = m + 1; else hi = m; }
  return lo;
}
function idxOf(ns, n) {
  for (let i = lower(ns, n.on); i < ns.length && ns[i].on === n.on; i++) if (ns[i] === n) return i;
  return ns.indexOf(n);
}
/* a curve's points ([[tick, value]], sorted): the first index at or after a tick / the first index after it */
function ptLower(a, t) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] < t) lo = m + 1; else hi = m; } return lo; }
function ptUpper(a, t) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] <= t) lo = m + 1; else hi = m; } return lo; }

/* A part as the session keeps it: every field there, the notes sorted, every note with an id. The part itself is
   used (not a copy): it is the live one. */
function tidy(part) {
  const P = part || {};
  if (!P.tpq || !(P.tpq > 0)) P.tpq = 480;
  if (!Array.isArray(P.tempo) || !P.tempo.length) P.tempo = [{ tick: 0, bpm: 120 }];
  if (!Array.isArray(P.meter) || !P.meter.length) P.meter = [{ bar: 0, num: 4, den: 4 }];
  if (!Array.isArray(P.notes)) P.notes = [];
  if (!Array.isArray(P.pitch)) P.pitch = [];
  if (!P.params || typeof P.params !== 'object') P.params = {};
  if (!Array.isArray(P.paramDefs)) P.paramDefs = [];
  if (!Array.isArray(P.noteAttrDefs)) P.noteAttrDefs = [];
  const ns = P.notes;
  let sorted = true;
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (n.id == null) n.id = rid(); else if (typeof n.id !== 'string') n.id = String(n.id);
    if (n.lyric == null) n.lyric = '';
    if (n.phon == null) n.phon = '';
    if (n.vib === undefined) n.vib = null;
    if (!n.attrs || typeof n.attrs !== 'object') n.attrs = {};
    if (i && ns[i - 1].on > n.on) sorted = false;
  }
  if (!sorted) ns.sort((a, b) => a.on - b.on);
  return P;
}

/* ================= the session ================= */
function session(part, o) {
  o = o || {};
  const S = { part: null, dirty: false, kind: o.kind || (part && part.kind) || 'score' };
  let P = null, ix = new Map(), undo = [], redo = [], G = null, ver = 0, cache = null;
  const ls = { change: [] };
  const adopt = p => { P = S.part = tidy(p); if (o.kind && !P.kind) P.kind = o.kind; ix = new Map(); for (const n of P.notes) ix.set(n.id, n); };
  adopt(part);

  /* -- the array, a note or many at a time; tx (a step being made) takes down what changed -- */
  const newTx = () => ({ notes: new Map(), curves: [], time: [], groups: [] }); // ((1.1.1, arrange) time: [{ part, before, after }] — the tempo and signatures it changed; groups: [{ before, after }] — the part's note groups
  const rec = (tx, id, before, after) => { if (!tx) return; const e = tx.notes.get(id); if (e) e[1] = after; else tx.notes.set(id, [before, after]); };
  function rmAt(i, tx) { const n = P.notes[i]; P.notes.splice(i, 1); ix.delete(n.id); rec(tx, n.id, n, null); }
  function rmMany(list, tx) {
    const ns = P.notes;
    if (list.length > BULK) {
      const gone = new Set(list);
      let w = 0;
      for (let r = 0; r < ns.length; r++) if (!gone.has(ns[r])) ns[w++] = ns[r];
      ns.length = w;
    } else for (const n of list) { const i = idxOf(ns, n); if (i >= 0) ns.splice(i, 1); }
    for (const n of list) { ix.delete(n.id); rec(tx, n.id, n, null); }
  }
  function insMany(list, tx) {
    const ns = P.notes;
    if (list.length > BULK) {
      const add = list.slice().sort((a, b) => a.on - b.on);
      let r = ns.length - 1, a = add.length - 1, w = ns.length + add.length - 1;
      ns.length = w + 1;
      while (a >= 0) ns[w--] = r >= 0 && ns[r].on > add[a].on ? ns[r--] : add[a--];
    } else for (const n of list) ns.splice(upper(ns, n.on), 0, n);
    for (const n of list) { ix.set(n.id, n); rec(tx, n.id, null, n); }
  }
  function swapIn(old, neu, tx) { // the same start: its place in the array stays
    const i = idxOf(P.notes, old);
    if (i < 0) return;
    P.notes[i] = neu;
    ix.set(neu.id, neu);
    rec(tx, neu.id, old, neu);
  }
  /* The touched notes' new selves (news, this step's own objects) against each other and against the notes left in
     the array (the untouched ones) — the rules at the top of the file. → the ones that stay, in time order. */
  function settle(news, tx, keep) {
    const ns = P.notes, min = minLen(P), spare = (n, m) => !!keep && keep.has(n) && keep.get(n).has(m); // ((1.1.5, wf-sv2) keep: walled's — what a moved note lay on already, of another group: left as it is
    const order = news.map((n, i) => [n, i]).sort((a, b) => a[0].on - b[0].on || a[1] - b[1]);
    const out = [];
    for (const [n] of order) {
      while (out.length) {
        const p = out[out.length - 1];
        if (p.on === n.on) { out.pop(); continue; }                       // (the later one in the operation wins)
        if (p.on + p.dur > n.on) { if (n.on - p.on < min) { out.pop(); continue; } p.dur = n.on - p.on; }
        break;
      }
      out.push(n);
    }
    if (!ns.length) return out;
    for (const n of out) {
      let i = lower(ns, n.on);
      for (let j = i - 1, c = 0; j >= 0 && c < 8; j--, c++) {             // (earlier notes still sounding: cut; 8 back covers a chord)
        const m = ns[j];
        if (m.on + m.dur <= n.on || spare(n, m)) continue;
        if (n.on - m.on < min) { rmAt(j, tx); i--; }
        else { const cut = Object.assign({}, m, { dur: n.on - m.on }); ns[j] = cut; ix.set(cut.id, cut); rec(tx, cut.id, m, cut); }
      }
      while (i < ns.length && ns[i].on === n.on) { if (spare(n, ns[i])) { i++; continue; } rmAt(i, tx); }
      // (lead, dev 107) a later untouched note under a touched one gives way: its start moves to where the touched one
      // ends (taken out if less than a 64th is left) — the note just drawn, moved or lengthened keeps the length given it
      while (i < ns.length && ns[i].on < n.on + n.dur) {
        if (spare(n, ns[i])) { i++; continue; }
        const m = ns[i], end = n.on + n.dur, rest = m.on + m.dur - end;
        if (rest < min) { rmAt(i, tx); continue; }
        const cut = Object.assign({}, m, { on: end, dur: rest }); ns[i] = cut; ix.set(cut.id, cut); rec(tx, cut.id, m, cut);
        break;
      }
    }
    return out;
  }
  /* pairs: [the note as it is | null, its new self | null] → the new ones that stay */
  function touch(pairs, tx) {
    const olds = [], news = [];
    for (const [a, b] of pairs) { if (a) olds.push(a); if (b) news.push(b); }
    rmMany(olds, tx);
    const W = walled(pairs); // ((1.1.5, wf-sv2) WALLS
    // ((1.1.5, wf-sv2) … one stopped right where it was (nudged against a wall): the very note again — no undo step that
    // undoes nothing, no write to the singer
    if (wallHit) for (const p of pairs) if (p[0] && p[1] && sameNote(p[0], p[1])) { const i = news.indexOf(p[1]); if (i >= 0) news[i] = p[0]; if (W && W.has(p[1])) W.set(p[0], W.get(p[1])); }
    const stay = settle(news, tx, W);
    insMany(stay, tx);
    return stay;
  }
  /* ((1.1.5, wf-sv2) WALLS (see wallBack) in a part of several note groups — Synthesizer V's: the track's own and the placed
     ones; not VOCALOID7's part (its floor and ceil: fitGrow) nor VoiSona's song */
  const wallOn = () => { const gs = Array.isArray(P.groups) ? P.groups.filter(isGrp) : []; return gs.length > 1 && !gs.some(g => g.fit || g.snug || g.whole); };
  // the notes in the part now (not this step's: they are out of it while it is settled) of another group than g that lie
  // on [from, to) — but not those that lie on `not` (a note's own place before: what overlapped it already stays so)
  function wallsAt(G0, g, from, to, not) {
    const ns = P.notes, out = [];
    for (let i = Math.max(0, lower(ns, from) - 8); i < ns.length && ns[i].on < to; i++) { // (8 back: a long note before, still sounding — as settle)
      const m = ns[i];
      if (m.on + m.dur <= from || (not && m.on < not.on + not.dur && m.on + m.dur > not.on) || noteGroup(G0, m) === g) continue;
      out.push(m);
    }
    return out;
  }
  /* a note this step MOVED or made longer (pairs: [as it was, its new self]) stops at the other groups' notes: made longer at
     its end, its end stops at the first; at its start, its start at the last; moved, it goes back toward where it came from
     with the notes moved as far as it (its block: a drag of several, together) until none lies on one. The new selves are
     changed so before they are settled. → Map(new self → the other groups' notes its old self lay on already: settle leaves
     them as they are) | null */
  let wallOff = false, wallHit = false; // (Merge: its notes become one — see 'glue'; hit: one was stopped)
  function walled(pairs) {
    wallHit = false;
    if (wallOff || !wallOn()) return null;
    const G0 = P.groups.filter(isGrp), keep = new Map(), blocks = new Map();
    for (const [a, b] of pairs) {
      if (!a || !b) continue; // (a new note — drawn, pasted — cuts what it is put on, as before)
      const g = noteGroup(G0, b), aE = a.on + a.dur, bE = b.on + b.dur, d = b.on - a.on;
      if (!d && bE === aE) continue;
      const was = new Set();
      for (let i = Math.max(0, lower(P.notes, a.on) - 8); i < P.notes.length && P.notes[i].on < aE; i++) { const m = P.notes[i]; if (m.on + m.dur > a.on && noteGroup(G0, m) !== g) was.add(m); }
      if (was.size) keep.set(b, was);
      // (made longer or shorter where it lies — an edge dragged, or both at once: Snap to Grid — each edge that went out
      // stops at the first wall it meets; taken for a move, Snap to Grid's note went back whole: its start off the grid,
      // its end on through the wall, and the other group's note was cut)
      if (b.dur !== a.dur && b.on < aE && bE > a.on) {
        let on = b.on, end = bE;
        if (bE > aE) { const W = wallsAt(G0, g, aE, bE, a); if (W.length) end = Math.min(...W.map(m => m.on)); }
        if (b.on < a.on) { const W = wallsAt(G0, g, b.on, a.on, a); if (W.length) on = Math.max(...W.map(m => m.on + m.dur)); }
        if (on !== b.on || end !== bE) { b.on = on; b.dur = Math.max(minLen(P), end - on); wallHit = true; }
      } else if (d) { if (!blocks.has(d)) blocks.set(d, []); blocks.get(d).push([b.on, bE, (x, y) => wallsAt(G0, g, x, y, a), b, a]); }
    }
    for (const [d, list] of blocks) { const D = wallBack(list, d); if (D) { wallHit = true; for (const x of list) x[3].on -= d > 0 ? D : -D; } }
    // (one put clear of where it was AND made longer, with no room on the way: back where it was, its end against the wall)
    for (const list of blocks.values()) for (const [, , f, b, a] of list) if (b.dur > a.dur) { const W = f(b.on, b.on + b.dur).filter(m => m.on > b.on); if (W.length) { b.dur = Math.max(minLen(P), Math.min(b.dur, Math.min(...W.map(m => m.on)) - b.on)); wallHit = true; } }
    return keep.size ? keep : null;
  }
  const have = ids => { const out = [], seen = new Set(); for (const id of Array.isArray(ids) ? ids : [ids]) { const n = ix.get(String(id)); if (n && !seen.has(n)) { seen.add(n); out.push(n); } } return out; };

  /* -- curves -- */
  const curveOf = id => (id === 'pitch' ? P.pitch : P.params[id] || null);
  function curveSet(id, from, to, pts) { // the points from `from` to `to` (both in) replaced → the ones taken out
    let a = curveOf(id);
    if (!a) { if (!pts.length) return []; a = P.params[id] = []; }
    const i0 = ptLower(a, from), i1 = Math.max(i0, ptUpper(a, to));
    let out;
    if (pts.length > 20000) { out = a.slice(i0, i1); const b = a.slice(0, i0).concat(pts, a.slice(i1)); if (id === 'pitch') P.pitch = b; else P.params[id] = b; a = b; }
    else out = a.splice(i0, i1 - i0, ...pts);
    // ((1.1.5, hunt5) a lane left with nothing in it stays as an EMPTY lane — its key was taken out ("a missing id =
    // untouched"), and every singer's format writes only the lanes the part names: a lane emptied (its first drawing
    // undone, its points erased, a note group deleted with all of them) was never emptied in Studio 2, VOCALOID7 or
    // VoiSona — they went on singing the curve the editor no longer showed. An empty lane written over an empty one changes
    // nothing there)
    return out;
  }
  function curveOp(op, tx, ev) {
    const pitch = op.t === 'pitch', id = pitch ? 'pitch' : String(op.id);
    if (!pitch && (op.id == null || id === 'pitch')) return;
    const def = pitch ? null : P.paramDefs.find(d => d && d.id === id);
    let pts = [];
    for (const p of Array.isArray(op.pts) ? op.pts : []) {
      if (!p || !isFinite(p[0])) continue;
      let v = p[1];
      if (v === null || v === undefined) { if (!pitch) continue; v = null; }
      else { v = +v; if (!isFinite(v)) continue; if (def) { if (def.min != null && v < def.min) v = def.min; if (def.max != null && v > def.max) v = def.max; } }
      pts.push([Math.max(0, Math.round(p[0])), v]);
    }
    pts.sort((a, b) => a[0] - b[0]);
    pts = pts.filter((p, i) => !(i + 1 < pts.length && pts[i + 1][0] === p[0]));   // (one value a tick: the last given)
    const a0 = num(op.from, pts.length ? pts[0][0] : NaN), b0 = num(op.to, pts.length ? pts[pts.length - 1][0] : NaN);
    if (!(a0 === a0) || !(b0 === b0)) return;
    let from = Math.max(0, Math.round(Math.min(a0, b0))), to = Math.max(from, Math.round(Math.max(a0, b0)));
    if (pts.length) { from = Math.min(from, pts[0][0]); to = Math.max(to, pts[pts.length - 1][0]); }
    const before = curveSet(id, from, to, pts);
    if (!before.length && !pts.length) return;
    tx.curves.push({ id, from, to, before, after: pts });
    if (pitch) ev.pitch = true; else ev.params.add(id);
  }
  /* ((1.1.1, arrange) { t: 'time', tempo?, meter? }: the part's tempo marks and time signatures — each a whole new list
     (timeNorm's rules); one left out stays as it is. The notes keep their beats (ticks), so they move in time, as in
     Studio 2. A part of a loaded score: every part of that score goes by the same ones (they are the score's grid) — the
     parts not opened yet are made now, on the time they had, so that all of them keep their beats together — and the
     score's grid follows (timeGroup). */
  function timeOp(op, tx, ev) {
    const T = Array.isArray(op.tempo) ? timeNorm(op.tempo, null).tempo : null, M = Array.isArray(op.meter) ? timeNorm(null, op.meter).meter : null;
    if (!T && !M) return;
    const grp = S.group || null, list = grp ? groupParts(grp) : [P];
    for (const p of list) {
      const before = { tempo: p.tempo, meter: p.meter }, after = { tempo: T ? T.map(x => Object.assign({}, x)) : p.tempo, meter: M ? M.map(x => Object.assign({}, x)) : p.meter };
      if (timeKey(before.tempo, before.meter) === timeKey(after.tempo, after.meter)) continue;
      p.tempo = after.tempo; p.meter = after.meter;
      const e = tx.time.find(x => x.part === p);
      if (e) e.after = after; else tx.time.push({ part: p, before, after });
      ev.time = true;
    }
    if (ev.time && grp) timeGroup(grp, P);
  }
  /* ((1.1.1, arrange) { t: 'group', id, d?, lo?, hi?, name?, mute?, del? }: a note group moved, resized, renamed, muted or
     deleted — NOTE GROUPS above. The notes it moves keep their ids (the formats find them again by them) and are not
     settled against the others: a group may lie over another's notes, as in Studio 2. */
  function groupOp(op, tx, ids, ev) {
    const G0 = groupsOf(P), g0 = G0.find(g => g.id === String(op.id));
    if (!g0) return;
    const del = !!op.del, own = Array.isArray(P.groups) && P.groups.some(isGrp);
    if (del && (g0.noDel || g0.main)) return; // (the track's own group, VOCALOID's part, a group Studio 1 keeps by its place: not here)
    const members = P.notes.filter(n => noteGroup(G0, n) === g0), hid0 = Array.isArray(g0.hidden) ? g0.hidden : [];
    // ((1.1.5, solid) a SNUG group (VoiSona's song: no length of its own, no hidden notes) resized: the notes that start
    // outside the new stretch are deleted — the Arrangement asks first —, the ones that start inside stay whole; dragged
    // out it does not grow (nothing would keep it). Its stretch stays its notes'. (A move and a resize are separate ops.)
    if (!del && g0.snug && (op.lo != null || op.hi != null)) {
      const lo = op.lo != null && isFinite(op.lo) ? Math.round(op.lo) : -Infinity, hi = op.hi != null && isFinite(op.hi) ? Math.round(op.hi) : Infinity;
      const out = members.filter(n => n.on < lo || n.on >= hi);
      if (out.length) { rmMany(out, tx); for (const n of out) ids.push(n.id); ev.notes = true; }
      return;
    }
    const g1 = Object.assign({}, g0);
    let d = Math.round(num(op.d, 0));
    if (d && !del) { // (never before the song's start: the stretch's start, or an open group's first note)
      let start = !openOf(g0) ? g0.lo : Infinity;
      if (!isFinite(start)) for (const n of members.concat(hid0)) if (n.on < start) start = n.on;
      if (isFinite(start)) d = Math.max(d, -start);
      // ((1.1.5, hunt8) a part that holds its notes (VOCALOID7's) is moved no further than its neighbors on its track: the
      // end of the part before it (floor), the start of the one after (ceil) — the real VOCALOID7 sings only the later of
      // two parts where they overlap: the earlier one's notes went silent there. It stops at them, as against a wall
      if (g0.fit && !openOf(g0)) { if (g0.ceil != null && isFinite(g0.ceil) && d > 0) d = Math.min(d, Math.max(0, g0.ceil - g0.hi)); if (g0.floor > 0 && d < 0) d = Math.max(d, Math.min(0, g0.floor - g0.lo)); }
      // ((1.1.5, wf-sv2) WALLS: … and (Synthesizer V's) no further onto the notes of the track's other groups than up to them
      // (dragged on past them, to where there is room, it lands there) — what its notes lie on already stays as it is
      if (d && !g0.fit && !g0.snug && wallOn()) { const D = wallBack(members.map(n => [n.on + d, n.on + n.dur + d, (x, y) => wallsAt(G0, g0, x, y, n)]), d); if (D) d -= d > 0 ? D : -D; }
      if (d) { g1.off = num(g0.off, 0) + d; if (!openOf(g0)) { g1.lo = g0.lo + d; g1.hi = g0.hi + d; } }
    } else d = 0;
    // ((1.1.1) a group with no stretch of its own (an open end) where the format can keep one (canEdge: Studio 2): resized,
    // it gets one — as far as its notes go — first; the user's "you can only move it, the resize cursor never shows")
    const grow = !del && !g0.edges && g0.canEdge && !g0.main && !g0.whole && !g0.synth && (op.lo != null || op.hi != null);
    if (grow) {
      let a = Infinity, b = -Infinity;
      for (const n of members.concat(hid0)) { const on = n.on + d; if (on < a) a = on; if (on + n.dur > b) b = on + n.dur; }
      if (b > a) { g1.lo = a; g1.hi = b; g1.edges = true; }
    }
    if (!del && (g0.edges || g1.edges) && !openOf(g1) && (op.lo != null || op.hi != null)) {
      const least = Math.max(minLen(P), Math.round(tpqOf(P) / 4)); // (a group a 16th long at least)
      let lo = op.lo != null && isFinite(op.lo) ? Math.max(0, Math.round(op.lo)) : g1.lo, hi = op.hi != null && isFinite(op.hi) ? Math.round(op.hi) : g1.hi;
      if (hi - lo < least) { if (op.lo != null && op.hi == null) lo = hi - least; else hi = lo + least; }
      if (lo < 0) { hi -= lo; lo = 0; }
      if (g0.fit && g0.floor > 0 && op.lo != null && lo < Math.min(g0.lo, g0.floor)) lo = Math.min(g0.lo, g0.floor); // ((1.1.5, hunt7) its start never dragged into the part before it on its track (see fitGrow)
      if (g0.fit && g0.ceil != null && isFinite(g0.ceil) && op.hi != null && hi > Math.max(g0.hi, g0.ceil)) hi = Math.max(g0.hi, g0.ceil); // ((1.1.5, hunt8) … nor its end into the part after it (ceil)
      if (g0.fit) for (const n of members.concat(hid0)) { const on = n.on + d; if (on < lo) lo = on; if (on + n.dur > hi) hi = on + n.dur; } // (VOCALOID: the part holds its notes)
      // ((1.1.5, wf-sv2) WALLS: made longer, its hidden notes come back (shown, sung) only up to the first that would lie on a
      // note of the track's other groups — the edge stops there: that one and those past it stay hidden
      if (!g0.fit && !g0.snug && hid0.length && !openOf(g0) && wallOn()) {
        const hs = hid0.map(x => (d ? Object.assign({}, x, { on: x.on + d }) : x)), on = n => wallsAt(G0, g0, n.on, n.on + n.dur, null).length > 0;
        if (hi > g1.hi) for (const n of hs.filter(x => x.on >= g1.hi && x.on < hi).sort((x, y) => x.on - y.on)) if (on(n)) { hi = Math.max(g1.hi, n.on); break; }
        if (lo < g1.lo) for (const n of hs.filter(x => x.on >= lo && x.on < g1.lo).sort((x, y) => y.on - x.on)) if (on(n)) { lo = Math.min(g1.lo, n.on + 1); break; }
      }
      g1.lo = lo; g1.hi = hi;
    }
    if (!del && op.name != null && !g0.main && !g0.noName) g1.name = String(op.name).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!del && op.mute != null && !g0.synth && !g0.main && g0.muteKey !== false) g1.mute = !!op.mute; // (Studio 1 keeps no group mute)
    if (!del && !d && g1.lo === g0.lo && g1.hi === g0.hi && g1.name === g0.name && !!g1.mute === !!g0.mute) return; // (nothing to do)
    // the notes: moved with it; shown inside its stretch, hidden outside (and every one of them marked as its, by the
    // format's key, so that where it is written does not hang on where it lies)
    const mark = n => (g0.r !== undefined && !g0.whole && !(n.src && typeof n.src === 'object' && n.src.r != null) ? Object.assign({}, n, { src: Object.assign({}, n.src && typeof n.src === 'object' ? n.src : {}, { r: g0.r }) }) : n);
    if (del) { rmMany(members, tx); for (const n of members) ids.push(n.id); if (members.length) ev.notes = true; }
    else {
      const all = members.concat(hid0).map(n => { const m = mark(n); return d ? Object.assign({}, m, { on: m.on + d }) : m; });
      const inside = n => !g1.edges || openOf(g1) || (n.on >= g1.lo && n.on < g1.hi);
      const vis = all.filter(inside), hid = all.filter(n => !inside(n));
      const changed = vis.length !== members.length || vis.some((n, i) => n !== members[i]);
      if (changed) { rmMany(members, tx); insMany(vis, tx); for (const n of vis) ids.push(n.id); ev.notes = true; }
      if (own) g1.hidden = hid;
    }
    // the groups' list (a linked group's name: every placement of that library group)
    let G1 = del ? G0.filter(g => g !== g0) : G0.map(g => (g === g0 ? g1 : g));
    if (!del && g1.name !== g0.name && g0.lib != null) G1 = G1.map(g => (g !== g1 && g.lib === g0.lib && g.name !== g1.name ? Object.assign({}, g, { name: g1.name }) : g));
    // the curves: each point with its group (relayLine)
    const W = G1.map(g => (g.synth && g.whole && g === g1 ? Object.assign({}, g1, { off: d }) : g)), W0 = G0.map(g => (g.synth && g.whole ? Object.assign({}, g, { off: 0 }) : g));
    for (const id of ['pitch'].concat(Object.keys(P.params))) {
      const a = curveOf(id);
      if (!a || !a.length) continue;
      const b = relayLine(a, W0, W);
      if (b === a) continue;
      const before = curveSet(id, 0, Number.MAX_SAFE_INTEGER, b);
      tx.curves.push({ id, from: 0, to: Number.MAX_SAFE_INTEGER, before, after: b });
      if (id === 'pitch') ev.pitch = true; else ev.params.add(id);
    }
    if (own) { tx.groups.push({ before: P.groups, after: G1 }); P.groups = G1; ev.groups = true; }
  }

  /* -- one operation -- */
  let sets = null; // ((1.1.5) the moving / resizing 'set's of the apply under way: id → [the note in the part, its new self] — see 'set'
  function flushSets(tx, ids, ev) {
    if (!sets || !sets.size) return;
    const pairs = [...sets.values()];
    sets.clear();
    const stay = touch(pairs, tx);
    for (const n of stay) ids.push(n.id);
    ev.notes = true;
  }
  function run(op, tx, ids, ev) {
    const min = minLen(P);
    const done = list => { for (const n of list) ids.push(n.id); if (list.length) ev.notes = true; };
    switch (op.t) {
      case 'add': {
        const news = (Array.isArray(op.notes) ? op.notes : []).filter(Boolean).map(f => { const n = noteOf(P, f, null); n.src = copyOf(n.src); return n; }); // (a pasted note: a new id, its src a copy)
        done(touch(news.map(n => [null, n]), tx));
        break;
      }
      case 'del': {
        const olds = have(op.ids);
        rmMany(olds, tx);
        done(olds);
        break;
      }
      case 'set': {
        const cur = ix.get(String(op.id)), f = op.f || {};
        if (!cur) break;
        // ((1.1.5) the 'set's of one apply that move or resize notes wait in `sets` and are settled TOGETHER (flushSets), as
        // a 'move' is: one after the other, a note lengthened by the first could take out the next one before that one's
        // own 'set' came (Snap to Grid lost notes so). A note set twice: the second goes on from the first.)
        const pend = sets && sets.get(cur.id), old = pend ? pend[1] : cur;
        const given = (v, d) => (v != null && isFinite(+v) ? v : d); // ((1.1.5) a time, length or key that is no number (NaN …): as it was — noteOf had put the note at tick 0, or on C4
        const neu = noteOf(P, { on: given(f.on, old.on), dur: given(f.dur, old.dur), key: given(f.key, old.key),
          lyric: f.lyric != null ? f.lyric : old.lyric, phon: f.phon != null ? f.phon : old.phon, vib: f.vib !== undefined ? f.vib : old.vib, attrs: old.attrs, src: old.src,
          takes: f.takes !== undefined ? f.takes : old.takes }, cur.id); // ((1.1.1, singer) f.takes: the note's AI retakes anew — Generate a New Take …)
        if (f.attrs && typeof f.attrs === 'object') { neu.attrs = {}; for (const k of Object.keys(f.attrs)) { const v = f.attrs[k]; if (v != null && isFinite(+v)) neu.attrs[k] = +v; } } // (the whole set: one left out is back at the singer's default)
        // ((1.1.5, solid) a note shorter than the editor's least (a 64th) that is not given a length keeps its own: a
        // VOCALOID7 word cut for its syllables down to a 128th (translate), a project's own — a word typed on it, its key
        // or a setting changed, made it a 64th, and the next note was cut back or taken out for it)
        if (!(f.dur != null && isFinite(+f.dur)) && old.dur > 0 && old.dur < neu.dur) neu.dur = old.dur;
        carryWord(old, neu); // ((1.1.5) a score note's glue and own sounds: kept while its word is
        if (sameNote(old, neu)) break; // ((1.1.5) nothing changes (a Reset of what was not set, the same value again): no undo step that undoes nothing, no write to the singer
        if (!pend && neu.on === cur.on && neu.dur === cur.dur) { swapIn(cur, neu, tx); done([neu]); }
        else if (sets) sets.set(cur.id, [cur, neu]);
        else done(touch([[cur, neu]], tx));
        break;
      }
      case 'move': {
        const olds = have(op.ids);
        if (!olds.length) break;
        let dOn = Math.round(num(op.dOn, 0)), dKey = Math.round(num(op.dKey, 0)), lo = Infinity, kLo = 127, kHi = 0;
        for (const n of olds) { if (n.on < lo) lo = n.on; if (n.key < kLo) kLo = n.key; if (n.key > kHi) kHi = n.key; }
        dOn = Math.max(dOn, -lo); dKey = Math.max(-kLo, Math.min(127 - kHi, dKey));               // (the group keeps its shape at the edges)
        if (!dOn && !dKey) break;
        const mk = n => Object.assign({}, n, { on: n.on + dOn, key: n.key + dKey });
        if (!dOn) { const news = olds.map(mk); olds.forEach((n, i) => swapIn(n, news[i], tx)); done(news); }
        else done(touch(olds.map(n => [n, mk(n)]), tx));
        break;
      }
      case 'len': {
        const olds = have(op.ids), d = Math.round(num(op.d, 0));
        if (!olds.length || !d) break;
        done(touch(olds.map(n => {
          if (op.edge === 'on') { const on = Math.max(0, Math.min(n.on + n.dur - min, n.on + d)); return [n, Object.assign({}, n, { on, dur: n.on + n.dur - on })]; }
          return [n, Object.assign({}, n, { dur: Math.max(min, n.dur + d) })];
        }), tx));
        break;
      }
      case 'lyrics': {
        const olds = have(op.ids).sort((a, b) => a.on - b.on);
        if (!olds.length) break;
        const kd = P.kind || S.kind;
        const words = lyricsSplit(op.text, olds.length, { plus: op.plus != null ? !!op.plus : !(op.join === 'tail' || op.join === 'head') && (/^synthv/.test(kd) || kd === 'score'), join: op.join, split: op.split }); // ((1.1.5) join / split: the singer's way with a word over notes — typing(); a score's too is Synthesizer V's, as typing() says (SCORE_TYPING): "sum-mer" was "sum" "mer", two words for the singer it went to
        const news = [];
        olds.forEach((n, i) => { const w = wordIn(P, words[i], n.phon); if (n.lyric === w) return; const m = carryWord(n, Object.assign({}, n, { lyric: w })); swapIn(n, m, tx); news.push(m); }); // ((1.1.5) carryWord: new words, no glue of the old ones; (hunt3) wordIn
        done(news);
        break;
      }
      case 'split': {
        const old = ix.get(String(op.id)), at = Math.round(num(op.at, NaN));
        if (!old || !(at - old.on >= min) || !(old.on + old.dur - at >= min)) break;
        const a = Object.assign({}, old, { dur: at - old.on });
        // ((1.1.5, solid) the new half holds the sound on ("-", its phonemes the singer's own): the note's PHONEME TIMING
        // (phO / phS Studio 2, phD / phW Studio 1, phP VOCALOID7 — by each phoneme's place in the word) is of the word's
        // own phonemes and stays with it; copied, the hold's sound was shifted by the word's first consonant's offset
        // ("k" of "ka"), its length scaled by the consonant's. VoiSona keeps no timing here. The other settings go with both.)
        // ((1.1.5, hunt3) … and a setting that belongs to one END of a note (its def's split: 'start' — VoiSona's "Accent",
        // "Slur starts" —, 'end' — "Breath after the note", "Slur ends") stays on that half only: copied to both, the
        // split note took a breath in its middle, or started a second slur on its hold)
        const side = k => { const d = (P.noteAttrDefs || []).find(x => x && x.id === k); return d && (d.split === 'start' || d.split === 'end') ? d.split : ''; };
        const keep = {}, first = {};
        for (const k of Object.keys(old.attrs || {})) { const s = side(k); if (s !== 'end') first[k] = old.attrs[k]; if (s !== 'start' && !PH_TIMING.test(k)) keep[k] = old.attrs[k]; }
        a.attrs = first;
        const b = Object.assign({}, old, { id: rid(), on: at, dur: old.on + old.dur - at, lyric: '-', phon: '', attrs: keep, src: copyOf(old.src) }); // (src copied: the adapters keep the note's hidden fields by it)
        swapIn(old, a, tx);
        insMany([b], tx);
        done([a, b]);
        break;
      }
      case 'glue': {
        const olds = have(op.ids).sort((a, b) => a.on - b.on);
        if (olds.length < 2) break;
        let end = 0;
        for (const n of olds) end = Math.max(end, n.on + n.dur);
        const one = Object.assign({}, olds[0], { dur: end - olds[0].on });
        // ((1.1.5, solid) the first note's word stays (Studio 2's way: "hello" "+" merged is "hello") — and where it is a
        // piece of a word the singer's way (VOCALOID7 "hel-" "lo", VoiSona "hel" "-lo": typing().join), the pieces after
        // it in the merged notes join it: "hello". Kept alone, "hel-" ran on into the NEXT note's word ("hel-" "world":
        // one word "helworld" to VOCALOID7))
        const j = typing(P).join;
        if (j === 'tail' || j === 'head') { const w = gluedWord(olds.map(n => n.lyric), j); if (w !== one.lyric) { one.lyric = w; carryWord(olds[0], one); } }
        wallOff = true; // ((1.1.5, wf-sv2) not stopped at another group's note between them (WALLS): the notes after it would be gone, their time not reached — it goes over it as before
        try { done(touch(olds.map((n, i) => [n, i ? null : one]), tx)); } finally { wallOff = false; }
        break;
      }
      case 'pitch': case 'param': curveOp(op, tx, ev); break;
      case 'time': timeOp(op, tx, ev); break; // (1.1.1, arrange)
      case 'group': groupOp(op, tx, ids, ev); break; // (1.1.1, arrange: note groups)
      default: break;
    }
  }

  /* -- steps -- */
  const stepOf = (tx, label) => {
    const notes = [];
    for (const e of tx.notes.values()) if (e[0] !== e[1]) notes.push(e);
    const ext = tx.ext && tx.ext.length ? tx.ext : null; // ((1.1.1, singer) S.outside's)
    return notes.length || tx.curves.length || tx.time.length || tx.groups.length || ext ? { label: label || '', notes, curves: tx.curves, time: tx.time, groups: tx.groups, ext } : null;
  };
  function play(step, back) { // a step done again, or (back) taken back → what it touched
    const rm = [], add = [], ids = [], ev = { notes: step.notes.length > 0, pitch: false, params: new Set(), time: false, groups: false };
    for (const [b, a] of step.notes) { const out = back ? a : b, inn = back ? b : a; if (out) rm.push(out); if (inn) add.push(inn); ids.push((b || a).id); }
    rmMany(rm, null);
    insMany(add, null);
    const cs = back ? step.curves.slice().reverse() : step.curves;
    for (const c of cs) { curveSet(c.id, c.from, c.to, back ? c.before : c.after); if (c.id === 'pitch') ev.pitch = true; else ev.params.add(c.id); }
    // ((1.1.1, arrange) the tempo and signatures as they were (the very lists: the tempo map's caches still hold), or again
    const tm = Array.isArray(step.time) ? step.time : [];
    for (const x of back ? tm.slice().reverse() : tm) { const v = back ? x.before : x.after; x.part.tempo = v.tempo; x.part.meter = v.meter; ev.time = true; }
    if (tm.length && S.group) timeGroup(S.group, P);
    const gs = Array.isArray(step.groups) ? step.groups : []; // ((1.1.1, arrange) the note groups as they were, or again
    for (const x of back ? gs.slice().reverse() : gs) { P.groups = back ? x.before : x.after; ev.groups = true; }
    if (step.ext) for (const f of back ? step.ext.slice().reverse() : step.ext) { try { f(!!back); } catch (e) {} } // ((1.1.1, singer) what S.outside kept)
    return { ids, ev };
  }
  function emit(ev, ids, more) {
    ver++; cache = null;
    const kinds = (ev.notes ? 1 : 0) + (ev.pitch ? 1 : 0) + (ev.params.size ? 1 : 0) + (ev.time ? 1 : 0) + (ev.groups ? 2 : 0); // ((1.1.1, arrange) 'time': the tempo or the signatures alone; the note groups: 'all')
    const out = Object.assign({ what: kinds !== 1 || ev.params.size > 1 ? 'all' : ev.notes ? 'notes' : ev.pitch ? 'pitch' : ev.time ? 'time' : 'param' }, more || {});
    if (ev.notes) out.ids = ids;
    if (ev.params.size === 1) out.param = [...ev.params][0];
    for (const fn of ls.change.slice()) { try { fn(out); } catch (e) {} }
  }
  /* ((1.1.5, hunt3) A group that never leaves a note out (fit: VOCALOID7's part — its adapter grows the part to its notes
     when it writes them, both ways) grows the same here, in the same step: a note moved or lengthened past its part's end
     (or before its start) — the singer's part was longer, the editor's block was not, and the part's undo was dropped
     when it was opened again (its group no longer what the session had) */
  function fitGrow(tx, ev) {
    const G0 = Array.isArray(P.groups) ? P.groups : null;
    if (!G0 || !G0.some(g => isGrp(g) && g.fit && !openOf(g))) return;
    // ((1.1.5, hunt7) … but never into the part before it on its track (floor: the end of that part — VOCALOID7's, read by
    // its format; the lead's call until the real VOCALOID7 says whether it takes parts that overlap): the growth stops
    // there, and the editor keeps only what the singer gets — this step's notes that would start before it move on
    // together until the first starts at the floor (as against a wall; one lengthened from its start: its start stops
    // there), the lanes' points before it go (the singer's part has no room for them)
    for (const g of G0) {
      if (!isGrp(g) || !g.fit || openOf(g) || !(g.floor > 0)) continue;
      const fl = Math.min(g.lo, g.floor);
      if (ev.notes) {
        const mine = [];
        for (const [b, a] of tx.notes.values()) if (a && ix.get(a.id) === a && noteGroup(G0, a) === g) mine.push([b, a]);
        const cut = mine.filter(([b, a]) => a.on < fl && b && a.on < b.on && a.on + a.dur === b.on + b.dur), rest = mine.filter(x => !cut.includes(x) && (!x[0] || x[0].on !== x[1].on)); // (rest: the ones this step put elsewhere — a note only re-worded stays
        const low = rest.reduce((m, x) => Math.min(m, x[1].on), Infinity), D = low < fl ? fl - low : 0;
        const pairs = cut.map(([, a]) => [a, Object.assign({}, a, { on: fl, dur: Math.max(minLen(P), a.on + a.dur - fl) })]);
        if (D) for (const [, a] of rest) pairs.push([a, Object.assign({}, a, { on: a.on + D })]);
        if (pairs.length) touch(pairs, tx);
      }
      for (const id of ['pitch'].concat(Object.keys(P.params))) {
        const L = curveOf(id);
        if (!Array.isArray(L) || !L.length || !(L[0][0] < fl)) continue;
        // (a stroke over the floor is cut there: the value it held at the floor stays, as its first point — VOCALOID7 holds
        // a controller's value until its next event)
        const k = L.findIndex(q => q[0] >= fl), was = k > 0 ? L[k - 1] : k < 0 ? L[L.length - 1] : null;
        const add = k > 0 && L[k][0] > fl && was && was[1] != null && L[k][1] != null ? [[fl, was[1]]] : [], to = add.length ? fl : fl - 1;
        const before = curveSet(id, 0, to, add);
        if (before.length) { tx.curves.push({ id, from: 0, to, before, after: add }); if (id === 'pitch') ev.pitch = true; else ev.params.add(id); }
      }
    }
    // ((1.1.5, hunt8) … nor into the part AFTER it (ceil: where that part starts — the real VOCALOID7 sings only the later of
    // two parts where they overlap, the earlier one's notes there go silent): a note lengthened past it stops there, this
    // step's moved notes that would end past it go back together until the last ends there (as against a wall) — never
    // before the floor: what still goes past then is cut there
    for (const g of G0) {
      if (!isGrp(g) || !g.fit || openOf(g) || !(g.ceil != null && isFinite(g.ceil)) || !ev.notes) continue;
      const cl = Math.max(g.hi, g.ceil), fl = g.floor > 0 ? Math.min(g.lo, g.floor) : 0, mine = [];
      for (const [b, a] of tx.notes.values()) if (a && ix.get(a.id) === a && noteGroup(G0, a) === g) mine.push([b, a]);
      const over = x => x[1].on + x[1].dur > cl;
      const cut = mine.filter(x => over(x) && x[0] && x[1].on === x[0].on), rest = mine.filter(x => !cut.includes(x) && (!x[0] || x[0].on !== x[1].on));
      const high = rest.reduce((m, x) => Math.max(m, x[1].on + x[1].dur), -Infinity), low = rest.reduce((m, x) => Math.min(m, x[1].on), Infinity);
      const D = high > cl ? Math.max(0, Math.min(high - cl, low - fl)) : 0, pairs = [];
      for (const x of rest) { const on = x[1].on - D, end = Math.min(on + x[1].dur, cl); if (D || end < on + x[1].dur) pairs.push([x[1], Object.assign({}, x[1], { on, dur: Math.max(minLen(P), end - on) })]); }
      for (const [, a] of cut) if (a.on < cl) pairs.push([a, Object.assign({}, a, { dur: Math.max(minLen(P), cl - a.on) })]);
      if (pairs.length) touch(pairs, tx);
    }
    const ext = new Map();
    if (ev.notes) for (const n of P.notes) { const g = noteGroup(G0, n); if (!g || !g.fit || openOf(g)) continue; const e = ext.get(g) || [Infinity, -Infinity]; if (n.on < e[0]) e[0] = n.on; if (n.on + n.dur > e[1]) e[1] = n.on + n.dur; ext.set(g, e); }
    // ((1.1.5, hunt6) … and a lane drawn before its start, where the part is that one group (VOCALOID7's: its curves are its
    // own): the singer's part grows to the lane's first point (vefmt-v7.js patch — the lead's call), the block here with
    // it, in the same step (its Undo takes both back)
    const gs = G0.filter(isGrp), g1 = gs.length === 1 && gs[0].fit && !openOf(gs[0]) ? gs[0] : null;
    if (g1 && (ev.pitch || ev.params.size)) {
      let a = Infinity;
      for (const id of (ev.pitch ? ['pitch'] : []).concat([...ev.params])) { const L = id === 'pitch' ? P.pitch : P.params[id], q = Array.isArray(L) ? L.find(x => x && x[1] != null) : null; if (q && q[0] < a) a = q[0]; }
      if (a < g1.lo) { const e = ext.get(g1) || [Infinity, -Infinity]; e[0] = Math.min(e[0], Math.max(0, a)); ext.set(g1, e); }
    }
    let grew = false;
    const G1 = G0.map(g => { const e = ext.get(g); if (!e || (e[0] >= g.lo && e[1] <= g.hi)) return g; grew = true; const lo = Math.min(g.lo, e[0]); return Object.assign({}, g, { lo, hi: Math.max(g.hi, e[1]), off: g.off === g.lo ? lo : g.off }); }); // (its own time 0 where it starts, as VOCALOID7's part's)
    if (!grew) return;
    tx.groups.push({ before: P.groups, after: G1 });
    P.groups = G1; ev.groups = true;
  }
  /* ((1.1.5, hunt4) a note of this step that now starts outside its placed group's stretch (moved, lengthened from its
     start, a split's second half, pasted): marked with the group it is in now, in the same step — as the format writes
     it (noteGroup's markOut). Sticky: the old group resized over it later does not take it back (the format keeps it
     where it was written) */
  function regroup(tx, ids) {
    const G0 = Array.isArray(P.groups) ? P.groups.filter(isGrp) : null;
    if (!G0 || !G0.some(g => g.edges && !g.fit && !openOf(g))) return;
    const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const n = ix.get(String(id)), r = markOf(n);
      if (!n || r === undefined || r === null) continue;
      const g = G0.find(x => x.r !== undefined && String(x.r) === String(r));
      if (!g || !markOut(g, n)) continue;
      const h = homeOf(G0, g, n);
      if (!h || h.r === undefined || h === g) continue;
      swapIn(n, Object.assign({}, n, { src: Object.assign({}, n.src, { gr: h.r }) }), tx);
    }
  }
  function settled(why) { S.dirty = true; if (typeof o.onCommit === 'function') { try { o.onCommit(P, why); } catch (e) {} } }
  function keep(step) { undo.push(step); if (undo.length > MAXUNDO) undo.shift(); redo = []; }

  /* apply(op | [op…], label) — one undo step (inside begin() … end(): part of that one) → the ids touched / added */
  S.apply = function (op, label) {
    const ops = Array.isArray(op) ? op : [op], tx = G ? G.tx : newTx(), ids = [], ev = { notes: false, pitch: false, params: new Set(), time: false, groups: false };
    sets = new Map();
    try {
      for (const p of ops) if (p && typeof p === 'object') { if (p.t !== 'set') flushSets(tx, ids, ev); run(p, tx, ids, ev); }
      flushSets(tx, ids, ev);
    } finally { sets = null; }
    if (ev.notes) regroup(tx, ids); // ((1.1.5, hunt3; hunt4: regroup)
    if (ev.notes || ev.pitch || ev.params.size) fitGrow(tx, ev); // ((1.1.5, hunt6) a lane drawn before a part's start too
    if (G) { if (label && !G.label) G.label = label; if (ev.notes || ev.pitch || ev.params.size || ev.time || ev.groups) emit(ev, ids); return ids; }
    const step = stepOf(tx, label);
    if (!step) return ids;
    keep(step);
    emit(ev, ids);
    settled(label || (ops[0] && ops[0].t) || 'edit');
    return ids;
  };
  /* A drag as ONE undo step: begin(label), then for every mouse move rewind() (back to how it was at begin) and
     apply(the whole move so far) — so a neighbor cut on the way gets its length back when the note moves off it —,
     then end() (or cancel()). onCommit only at end(). */
  /* (1.1.1, singer) A change the singer keeps beside the notes and curves — a voice setting of the Voice panel (its
     Unison, a vocal mode …) — as an undo step of the same list: back(true) takes it back, back(false) does it again
     (Redo). The change itself is already done by the caller. Inside begin() … end(): part of that step. */
  S.outside = function (label, back) {
    if (typeof back !== 'function') return false;
    const tx = G ? G.tx : newTx();
    (tx.ext || (tx.ext = [])).push(back);
    if (G) { if (label && !G.label) G.label = label; return true; }
    keep(stepOf(tx, label));
    return true;
  };
  S.begin = function (label) { if (G) S.end(); G = { label: label || '', tx: newTx() }; };
  S.rewind = function () {
    if (!G) return;
    const step = stepOf(G.tx, G.label);
    G.tx = newTx();
    if (step) { const r = play(step, true); emit(r.ev, r.ids); }
  };
  S.end = function () {
    if (!G) return false;
    const g = G, step = stepOf(g.tx, g.label);
    G = null;
    if (!step) return false;
    keep(step);
    settled(g.label || 'edit');
    return true;
  };
  S.cancel = function () { if (!G) return; S.rewind(); G = null; };
  S.undo = function () {
    if (G) S.end();
    const step = undo.pop();
    if (!step) return null;
    redo.push(step);
    const r = play(step, true);
    emit(r.ev, r.ids, { undo: true });
    settled('undo');
    return step.label;
  };
  S.redo = function () {
    if (G) S.end();
    const step = redo.pop();
    if (!step) return null;
    undo.push(step);
    const r = play(step, false);
    emit(r.ev, r.ids, { redo: true });
    settled('redo');
    return step.label;
  };
  S.canUndo = () => undo.length > 0;
  S.canRedo = () => redo.length > 0;
  S.undoLabel = () => (undo.length ? undo[undo.length - 1].label : null);
  S.redoLabel = () => (redo.length ? redo[redo.length - 1].label : null);
  S.clear = function () { undo = []; redo = []; G = null; };
  S.on = function (type, fn) { if (ls[type] && typeof fn === 'function' && !ls[type].includes(fn)) ls[type].push(fn); return S; };
  S.off = function (type, fn) { if (ls[type]) { const i = ls[type].indexOf(fn); if (i >= 0) ls[type].splice(i, 1); } return S; };
  /* the source changed outside the editor (the plugin's own window): a new part, nothing to undo, nothing to commit */
  S.replace = function (part) { adopt(part); undo = []; redo = []; G = null; S.dirty = false; emit({ notes: true, pitch: true, params: new Set() }, []); };
  /* ((1.1.5, hunt6) … the same part made again from its score timed again (retimed): nothing of it was edited — nothing
     to undo —, so nothing goes into the score either (renew: the editor takes the part, it puts nothing in) */
  S.renew = function (part) { if (undo.length || redo.length || G) return false; adopt(part); S.dirty = false; emit({ notes: true, pitch: true, params: new Set() }, [], { renew: true }); return true; };
  /* ((1.1.5, wf-fuzz) … the part's TIME (tempo, meter) as its singer has it now — given there from elsewhere (the
     Arrangement's follow while another track was edited) or changed in its own window: taken in with the history kept, and
     the history kept true to it — its last time step done ends on this time now, the next one to redo starts from it.
     It was put into the part alone: Undo ×n then Redo ×n came back to the part's own last tempo edit (an older time),
     and every singer that went by it followed (fuzz9 seeds 1067, 1072, 1073). Nothing is emitted (the caller redraws). */
  S.retime = function (tempo, meter) {
    const now = { tempo: Array.isArray(tempo) && tempo.length ? tempo.map(t => Object.assign({}, t)) : P.tempo, meter: Array.isArray(meter) && meter.length ? meter.map(m => Object.assign({}, m)) : P.meter };
    P.tempo = now.tempo; P.meter = now.meter;
    const mine = st => (Array.isArray(st.time) ? st.time.filter(x => x.part === P) : []);
    for (let i = undo.length - 1; i >= 0; i--) { const L = mine(undo[i]); if (L.length) { L[L.length - 1].after = now; break; } }
    for (let i = redo.length - 1; i >= 0; i--) { const L = mine(redo[i]); if (L.length) { L[0].before = now; break; } }
    return true;
  };
  /* ((1.1.5, hunt4) … the same part with other lanes, settings or a name (the caller saw its notes, pitch and the lanes with
     something in them are the session's): a voice setting that brings a lane with it — Studio 2's vocal mode its
     strength lane — or takes one away. Taken in WITHOUT clearing the undo (replace() took the whole history: a vocal
     mode set in the Voice panel left Ctrl+Z with nothing, the setting's own step too). false: a lane that goes has
     something in it, here or in a step of the undo / redo — then replace().
     ((1.1.5, vsph) o.keep: the steps' changes of the lanes that go stay — the caller puts a step on top that brings them
     back (rephon: a Change voice; Ctrl+Z on it puts the old voice and its lanes back first). They went: a lane drawn, the
     voice changed to one without it, Ctrl+Z — the lane and its points back, but the drawing's own step was gone. */
  S.reshape = function (part, o) {
    if (!part || typeof part !== 'object') return false;
    const pp = part.params && typeof part.params === 'object' ? part.params : {}, added = Object.keys(pp).filter(k => !(k in P.params));
    // ((1.1.5, hunt5) … an EMPTY lane whose def stays is no lane gone: a singer that names only the lanes holding something
    // (VOCALOID7) reads none for it — kept as it is (curveSet keeps emptied lanes))
    const defsNow = Array.isArray(part.paramDefs) ? new Set(part.paramDefs.filter(d => d && typeof d === 'object').map(d => d.id)) : null;
    const gone = Object.keys(P.params).filter(k => !(k in pp) && !(defsNow && defsNow.has(k) && !(P.params[k] || []).length));
    // ((1.1.5, hunt7) a lane the singer no longer has (its def gone too: another voice kind — VOCALOID7's AI ↔ not), with
    // points or with steps in the undo: its points go with it, as in the singer, and the undo and redo keep everything else
    // — only their changes of that lane go (a step that was nothing else goes). The whole history went (round 6 #7, hunt5
    // #5): opened anew. Not in the middle of a drag on it (refused, as before)
    if (G && gone.some(k => G.tx.curves.some(c => c.id === k))) return false;
    const used = k => (P.params[k] || []).length || [undo, redo].some(L => L.some(s => s.curves.some(c => c.id === k)));
    if (gone.some(k => used(k) && !(defsNow && !defsNow.has(k)))) return false; // (a lane the singer still has but did not name, with points or steps: refused, as before)
    if (gone.length && !(o && o.keep)) {
      const out = new Set(gone);
      for (const L of [undo, redo]) for (let i = L.length - 1; i >= 0; i--) {
        const st = L[i];
        if (!st.curves.some(c => out.has(c.id))) continue;
        const cs = st.curves.filter(c => !out.has(c.id));
        if (!st.notes.length && !cs.length && !(st.time && st.time.length) && !(st.groups && st.groups.length) && !st.ext) L.splice(i, 1);
        else L[i] = Object.assign({}, st, { curves: cs });
      }
    }
    for (const k of gone) delete P.params[k];
    for (const k of added) P.params[k] = Array.isArray(pp[k]) ? pp[k].map(x => (Array.isArray(x) ? x.slice() : x)) : [];
    if (Array.isArray(part.paramDefs)) P.paramDefs = part.paramDefs.map(d => (d && typeof d === 'object' ? Object.assign({}, d) : d));
    if (Array.isArray(part.noteAttrDefs)) P.noteAttrDefs = part.noteAttrDefs.map(d => (d && typeof d === 'object' ? Object.assign({}, d) : d));
    if ('name' in part) P.name = part.name;
    if ('extra' in part) P.extra = part.extra; // (the format's own record of the project as it is now: what it writes by)
    emit({ notes: false, pitch: false, params: new Set(added.concat(gone)) }, []);
    return true;
  };
  /* ((1.1.5, vsph) … the same part with other PHONEMES on some notes: a Change voice to a voice of another language —
     the format takes the typed phonemes off, spelled for the old language, so that the singer works them out anew
     (vefmt-vs.js putVoice, vefmt-sv.js setVoice). Taken in as ONE undo step together with the caller's own (back: as
     S.outside's — the voice itself, back(true) / again(false)): Ctrl+Z brings the phonemes back with the old voice. The
     whole history went (replace()). Nothing is written (the singer holds it already: no onCommit). The part's own
     record (extra) is taken as it is now. The notes are known by their start and key (a part's notes as the singer reads
     them may have other ids); their words are the session's. false: more than the phonemes differ (other notes, two
     notes alike), or a drag is on — then replace(). No other change: only back's step.
     ((1.1.5, vsph) lanes: { [id]: points } the lanes that went with the voice (the caller took them out — reshape with
     o.keep: a Studio 2 vocal mode the new voice lacks; VOCALOID7 keeps a lane's events under any voice) with what was drawn
     on them: Ctrl+Z puts the points back with the voice, Ctrl+Y takes them out again — the part's whole undo went
     (replace()) when such a lane held anything. */
  S.rephon = function (part, label, back, lanes) {
    if (G || !part || typeof part !== 'object' || !Array.isArray(part.notes) || part.notes.length !== P.notes.length) return false;
    const at = new Map();
    for (const n of part.notes) { if (!n || typeof n !== 'object') return false; const k = n.on + ':' + n.key; if (at.has(k)) return false; at.set(k, n); }
    const pairs = [];
    for (const a of P.notes) {
      const b = at.get(a.on + ':' + a.key);
      if (!b || b.dur !== a.dur) return false;
      at.delete(a.on + ':' + a.key);
      const ph = b.phon == null ? '' : String(b.phon);
      if (ph !== (a.phon || '')) pairs.push([a, Object.assign({}, a, { phon: ph })]);
    }
    const tx = newTx(), ids = [];
    for (const [a, b] of pairs) { swapIn(a, b, tx); ids.push(b.id); }
    if (typeof back === 'function') (tx.ext = []).push(back);
    const L = lanes && typeof lanes === 'object' ? Object.keys(lanes).filter(k => Array.isArray(lanes[k]) && lanes[k].length && !(k in P.params)) : [];
    if (L.length) {
      const pts = {};
      for (const k of L) pts[k] = lanes[k].map(x => (Array.isArray(x) ? x.slice() : x));
      (tx.ext || (tx.ext = [])).unshift(b => { for (const k of L) { if (b) P.params[k] = pts[k].map(x => (Array.isArray(x) ? x.slice() : x)); else delete P.params[k]; } });
    }
    if ('extra' in part) P.extra = part.extra; // (the format's own record of the project as it is now: what it writes by)
    const step = stepOf(tx, label);
    if (step) keep(step);
    // (… said also with no phoneme other — a voice of the same language: the editor counts it as the last thing done (a
    // Delete Track's Undo made before it gives way; Ctrl+Z after it went to that track, the voice stayed — fuzz8 seed 2))
    if (pairs.length || step) emit({ notes: pairs.length > 0, pitch: false, params: new Set() }, ids);
    return true;
  };
  S.saved = function () { S.dirty = false; };  // (the pipe, once the edits are in the plugin; the page, once the score is saved)
  S.note = id => ix.get(String(id)) || null;
  S.version = () => ver;
  /* ((1.1.5, hunt4) about how many bytes the session holds — its part and its undo / redo steps (a note ~160, a curve's
     point ~40; notes shared between the part and the steps counted twice) — for the pipe's shelf of let-go sessions */
  S.weight = function () {
    const NB = 160, PB = 40, len = a => (Array.isArray(a) ? a.length : 0);
    let w = P.notes.length * NB + len(P.pitch) * PB;
    for (const k of Object.keys(P.params)) w += len(P.params[k]) * PB;
    for (const L of [undo, redo]) for (const s of L) { w += s.notes.length * NB * 2; for (const c of s.curves) w += (len(c.before) + len(c.after)) * PB; }
    return w;
  };
  /* the notes that start or sound between two ticks (the UI's marquee and painting), without a pass over all of them */
  S.notesIn = function (from, to) {
    const ns = P.notes, out = [];
    let i = lower(ns, from);
    for (let j = i - 1, c = 0; j >= 0 && c < 8; j--, c++) if (ns[j].on + ns[j].dur > from) out.unshift(ns[j]);
    for (; i < ns.length && ns[i].on < to; i++) out.push(ns[i]);
    return out;
  };
  /* The page's score object for this part (finishScore's shape) — see scoreOf. The same object until the next change. */
  S.score = function (so) {
    if (so) return scoreOf(S, so);
    const gv = S.group ? S.group.ver() : 0; // (a score's other parts being edited change it too)
    if (!cache || cache.gv !== gv) cache = { gv, sc: scoreOf(S, null) };
    return cache.sc;
  };
  S.line = () => lineOf(P); // (this part's pitch line alone: { s, p, uta } | null)
  // (1.0.29, all singers) what this part's singer can do, why not, and its own defs by their shared names
  S.caps = () => caps(P);
  S.capsWhy = key => capsWhy(P, key);
  S.common = () => common(P);
  return S;
}

/* ================= the pitch line =================
   Where nothing is drawn: as the page draws Synthesizer V Studio 2's (index.html svpUtaLines, after UtaViewer, MIT,
   © ryderflyder — the same sums, on a part instead of a project): every note at its own pitch plus its vibrato when
   it has one of its own (vib null: none drawn — the singer's own isn't known), sampled every 10 ms; notes less than
   0.35 s apart share a line, the next one reached by a short ramp; br / cl / sil / pau end it.
   Where the part's pitch curve is drawn (between two of its points with no break between them — outside its points
   and across a break NOTHING is drawn): the STEPPED note line plus the curve (plus the vibrato) — the note NEAREST in
   time (a tie: the earlier one; before the first note: the first; after the last: the last — as vocalcurves.js and
   the format adapters count the curve's cents). No slides there: a stroke shows
   where it was drawn (vocalcurves.js counts its cents from that same stepped line). The curve is straight between its
   points, in seconds.
   → { s: seconds, p: MIDI note numbers (NaN between runs), uta: true } | null (no notes, chords). */
function curveOf(part) { // → { at(t): semitones off the note line | null (nothing drawn there), runs: [[from, to]] in seconds } | null
  const pts = part.pitch;
  if (!Array.isArray(pts) || !pts.length) return null;
  const xs = [], ys = [], runs = [];
  let a = -1;
  const close = () => { if (a >= 0) { if (xs.length - 1 > a) runs.push([a, xs.length - 1]); else { xs.pop(); ys.pop(); } } a = -1; }; // (one point alone draws nothing)
  for (const p of pts) {
    if (!p) continue;
    if (p[1] === null || p[1] === undefined || !isFinite(p[1])) { close(); continue; }
    if (a < 0) a = xs.length;
    xs.push(secOf(part, p[0])); ys.push(p[1] / 100);
  }
  close();
  if (!runs.length) return null;
  const at = t => {
    let lo = 0, hi = runs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (xs[runs[m][0]] <= t) lo = m; else hi = m - 1; }
    const r = runs[lo];
    if (t < xs[r[0]] || t > xs[r[1]]) return null;
    lo = r[0]; hi = r[1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= t) lo = m; else hi = m; }
    return ys[lo] + (ys[hi] - ys[lo]) * (t - xs[lo]) / ((xs[hi] - xs[lo]) || 1e-9);
  };
  return { at, runs: runs.map(r => [xs[r[0]], xs[r[1]]]) };
}
// ((1.1.5, wf-sv2) ph: the vibrato's phase at its start (radians) — a note's pF0Vbr (phaseOf): Studio 1's and a .svp's
const phaseOf = n => (n && n.attrs && typeof n.attrs.pF0Vbr === 'number' && isFinite(n.attrs.pF0Vbr) ? n.attrs.pF0Vbr : 0);
function vibFn(v, t0, t1, ph) {
  if (!v || !(v.depth > 0)) return null;
  const depth = v.depth, freq = v.rate > 0 ? v.rate : VIB.rate, fi = Math.max(0, num(v.fadeIn, VIB.fadeIn)), fo = Math.max(0, num(v.fadeOut, VIB.fadeOut));
  const vs = t0 + Math.max(0, num(v.start, VIB.start));
  if (vs >= t1) return null;
  return t => {
    if (t < vs || t > t1) return 0;
    let e = 1;
    const x = t - vs, y = t1 - t;
    if (fi > 0 && x < fi) e = x / fi;
    if (fo > 0 && y < fo) e = Math.min(e, y / fo);
    return depth * e * Math.sin(2 * Math.PI * freq * x + (ph || 0));
  };
}
/* ((1.1.5, hunt8) A part's drawn pitch WITH its notes' own vibrato in it — for a singer that drops a note's vibrato
   settings: Synthesizer V Studio 2 with a version 2 voice (asked of the real Studio 2 by the lead, 2026-12-12: the
   notes' dF0Vbr / fF0Vbr went on load, all of them sang the same). The user's rule is "Keep the file's line": the
   vibrato goes into the line it is given, as it did before round 7, swung as lineOf draws it (vibFn: the editor's own
   reading of its depth). Inside each note that swings (depth > 0, no rest), from where its vibrato starts to its end, a
   point every `every` ticks: the drawn line there (else the note's key) plus the vibrato; at its end the drawn line
   goes on (or breaks). Everything else of the line as it was. → [[tick, cents off the note's key | null]] in order, or
   null when no note swings. */
function vibLine(part, every) {
  const ns = (part && Array.isArray(part.notes) ? part.notes : []).filter(n => n && n.dur > 0 && n.vib && n.vib.depth > 0 && !SPECIAL.test(String(n.lyric || '').trim()));
  if (!ns.length) return null;
  const cv = curveOf(part), step = Math.max(1, Math.round(every > 0 ? every : (part.tpq > 0 ? part.tpq : 480) / 64)), runs = [];
  for (const n of ns) {
    const t0 = secOf(part, n.on), t1 = Math.max(secOf(part, n.on + n.dur), t0 + 0.01), v = vibFn(n.vib, t0, t1, phaseOf(n));
    if (!v) continue;
    const a = Math.max(n.on, Math.min(n.on + n.dur - 1, Math.round(tickOf(part, t0 + Math.max(0, num(n.vib.start, VIB.start)))))), b = n.on + n.dur;
    const pts = [];
    for (let x = a; x < b; x += step) { const s = secOf(part, x), d = cv ? cv.at(s) : null; pts.push([x, Math.round(((d === null ? 0 : d) + v(s)) * 1000) / 10]); }
    if (pts[pts.length - 1][0] !== b - 1) { const s = secOf(part, b - 1), d = cv ? cv.at(s) : null; pts.push([b - 1, Math.round(((d === null ? 0 : d) + v(s)) * 1000) / 10]); }
    { const d = cv ? cv.at(secOf(part, b)) : null; pts.push([b, d === null ? null : Math.round(d * 1000) / 10]); } // (after it: the drawn line again, or a break — never a slide on to the next swinging note)
    runs.push([a, b, pts]);
  }
  if (!runs.length) return null;
  const inRun = t => runs.some(r => t >= r[0] && t <= r[1]);
  const out = (Array.isArray(part.pitch) ? part.pitch : []).filter(p => Array.isArray(p) && isFinite(p[0]) && !inRun(p[0])).map(p => [p[0], p[1] == null ? null : p[1]]);
  for (const r of runs) for (const p of r[2]) out.push(p);
  return out.sort((x, y) => x[0] - y[0]);
}
function lineOf(part, some) { // (some: a stretch of a part (lineIn): whether its notes are chords is the whole part's to say)
  const STEP = 0.01, GAP = 0.35, src = part.notes;
  if (!src || !src.length) return null;
  const notes = [];
  let over = 0, prevEnd = -Infinity;
  for (const n of src) {
    const t0 = secOf(part, n.on), t1 = Math.max(secOf(part, n.on + n.dur), t0 + 0.01), p = n.key, rest = SPECIAL.test(String(n.lyric || '').trim());
    if (t0 < prevEnd - 0.03) over++;
    prevEnd = t1;
    const v = rest ? null : vibFn(n.vib, t0, t1, phaseOf(n)), a0 = t0 - 0.05; // ((1.1.5, wf-sv2) its phase
    let curve = null;
    if (v) {
      const len = Math.max(2, Math.ceil((t1 - a0) / STEP) + 1), vv = new Float32Array(len);
      let any = false;
      for (let i = 0; i < len; i++) { let d = v(a0 + i * STEP); if (!(d === d)) d = 0; if (Math.abs(d) > 1e-4) any = true; vv[i] = p + d; }
      if (any) curve = { a: a0, v: vv };
    }
    notes.push({ t0, t1, p, curve, rest, v });
  }
  if (!some && over > Math.max(2, notes.length * 0.05)) return null; // (a part of chords has no one line — as the page's pitchOfScore)
  const X = [], Y = [], B = [];
  let pe = null, runStart = 0;
  for (const n of notes) {
    if (n.rest) { pe = null; continue; }
    const q = n.curve, st = q ? q.a : n.t0 - 0.03, joined = pe !== null && n.t0 - pe <= GAP;
    if (joined) {
      let lx = null, ly = null;
      while (X.length > runStart + 1 && X[X.length - 1] >= st) { lx = X.pop(); ly = Y.pop(); B.pop(); }
      if (lx !== null && X[X.length - 1] < st) { const x0 = X[X.length - 1], y0 = Y[Y.length - 1], u = (st - x0) / ((lx - x0) || 1e-9); X.push(st); Y.push(y0 + (ly - y0) * u); B.push(0); }
    } else runStart = X.length;
    const first = X.length;
    if (q) {
      for (let k = 0; k < q.v.length; k++) {
        const tt = Math.min(q.a + k * STEP, n.t1);
        if (joined && tt < st + 0.02 && tt < n.t0) continue;
        X.push(tt); Y.push(q.v[k]); B.push(0);
        if (tt >= n.t1) break;
      }
    } else { X.push(n.t0, n.t1); Y.push(n.p, n.p); B.push(0, 0); }
    if (!joined) B[first] = 1;
    pe = n.t1;
  }
  let s = [], pp = [];
  for (let i = 0; i < X.length; i++) {
    if (i && B[i]) { s.push(X[i] - 1e-4); pp.push(NaN); }
    else if (i) { const x0 = X[i - 1], y0 = Y[i - 1], d = X[i] - x0; if (d > STEP) for (let k = 1, m = Math.ceil(d / STEP); k < m; k++) { s.push(x0 + d * k / m); pp.push(y0 + (Y[i] - y0) * k / m); } }
    s.push(X[i]); pp.push(Y[i]);
  }
  const C = curveOf(part);
  if (C) { // the drawn stretches: the stepped note line + the curve, in place of what was there
    const N = notes.length, S2 = [], P2 = [], NEAR = 0.05;
    const next = q => notes[q + 1].t0 <= notes[q].t1, sw = q => (next(q) ? notes[q + 1].t0 : (notes[q].t1 + notes[q + 1].t0) / 2); // where the line steps from note q to the next
    let k = 0, j = 0, tp = -Infinity, qp = -1; // (tp, qp: where the stretch before this one ended, on which note)
    for (const [ta, tb] of C.runs) {
      // ((1.1.15) a stretch that starts just where the next note does is that note's (counted from the one before, its first
      // point stood a jump away: a spike at every join of a file's line once a note was edited)
      while (j + 1 < N && (sw(j) < ta || (next(j) && sw(j) <= ta + 1e-6))) j++;
      // … and the short break the file's line has at a join is crossed straight, from the one stretch to the other
      const link = qp >= 0 && qp + 1 === j && notes[j].t0 - notes[qp].t1 <= GAP && Math.abs(tp - notes[qp].t1) <= NEAR && Math.abs(ta - notes[j].t0) <= NEAR;
      while (k < s.length && s[k] < ta) { if (!link) { S2.push(s[k]); P2.push(pp[k]); } k++; }
      while (k < s.length && s[k] <= tb) k++;
      const ts = [];
      for (let i = 0, m = Math.max(1, Math.ceil((tb - ta) / STEP)); i <= m; i++) ts.push(i < m ? ta + (tb - ta) * i / m : tb); // (tb itself: a hair past it nothing is drawn, and the line fell to the note's key there)
      for (let q = j; q < N && notes[q].t0 < tb; q++) { // (each note's own ends, and the steps)
        const { t0, t1 } = notes[q], b = q + 1 < N ? sw(q) : Infinity;
        if (t0 > ta) ts.push(t0);
        if (t1 > ta && t1 < tb) ts.push(t1);
        if (b >= ta && b < tb) { ts.push(b); if (b + 1e-4 < tb) ts.push(b + 1e-4); }
      }
      ts.sort((x, y) => x - y);
      let q = j;
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (i && t === ts[i - 1]) continue;
        while (q + 1 < N && sw(q) < t) q++;
        const n = notes[q], d = C.at(t);
        const v = n.p + (d === null ? 0 : d) + (n.v && t >= n.t0 && t <= n.t1 ? n.v(t) : 0);
        if (link && !i) { const x0 = S2[S2.length - 1], y0 = P2[P2.length - 1]; for (let m = Math.ceil((t - x0) / STEP), c = 1; c < m; c++) { S2.push(x0 + (t - x0) * c / m); P2.push(y0 + (v - y0) * c / m); } }
        S2.push(t); P2.push(v);
      }
      tp = tb; qp = q;
    }
    while (k < s.length) { S2.push(s[k]); P2.push(pp[k]); k++; }
    s = S2; pp = P2;
    // ((1.1.15) Nobody sings between two notes, before the first and after the last: where a drawn stretch goes on there
    // (a note was made shorter, moved or deleted), the line ends with its note and starts with the next. The points stay in
    // the part. A rest with nothing drawn in it, and one too short to be seen, are crossed as ever.
    const cuts = [];
    let r = 0, end = -Infinity;
    for (let q = 0; q <= N; q++) {
      const from = end, to = q < N ? notes[q].t0 : Infinity;
      if (q < N) end = Math.max(end, notes[q].t1);
      if (to - from <= NEAR) continue;
      while (r < C.runs.length && C.runs[r][1] <= from + 0.005) r++;
      let k = r, lo = from, hi = to; // (a stretch that starts just where the note ends, or ends just where the next one starts, is the gap's altogether)
      for (; k < C.runs.length && C.runs[k][0] < to - 0.005; k++) { if (Math.abs(C.runs[k][0] - from) < 1e-4) lo = from - 1e-4; if (Math.abs(C.runs[k][1] - to) < 1e-4) hi = to + 1e-4; }
      if (k > r) cuts.push([lo, hi]);
    }
    if (cuts.length) {
      const S3 = [], P3 = [];
      let c = 0, off = false;
      for (let i = 0; i < s.length; i++) {
        while (c < cuts.length && cuts[c][1] <= s[i]) c++;
        if (c < cuts.length && s[i] > cuts[c][0]) { if (!off) { off = true; S3.push(s[i]); P3.push(NaN); } continue; }
        off = false; S3.push(s[i]); P3.push(pp[i]);
      }
      s = S3; pp = P3;
    }
  }
  if (!s.length) return null;
  return { s: Float32Array.from(s), p: Float32Array.from(pp), uta: true };
}

/* ((1.1.15, smooth) The part's line made anew between two of its seconds only, in place of what `line` has there: a note
   being dragged changes the line around it, and the line of the whole song was made for every frame of the drag. The notes
   and points two seconds round the stretch go into it, so it is the line lineOf gives there. line null (no notes, or
   chords): null. */
function lineIn(part, line, from, to) {
  if (!line || !line.s || !line.s.length) return line || null;
  const ns = part.notes || [], ta = tickOf(part, Math.max(0, from - 2)), tb = tickOf(part, to + 2), pts = Array.isArray(part.pitch) ? part.pitch : [];
  const first = (L, t, at) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (at(L[m]) < t) lo = m + 1; else hi = m; } return lo; };
  const i0 = Math.max(0, first(ns, ta, n => n.on) - 3), i1 = Math.min(ns.length, first(ns, tb, n => n.on) + 3);
  const p0 = Math.max(0, first(pts, ta, q => q[0]) - 1), p1 = Math.min(pts.length, first(pts, tb, q => q[0]) + 1);
  const mid = lineOf(Object.assign({}, part, { notes: ns.slice(i0, i1), pitch: pts.slice(p0, p1) }), true);
  const cut = (L, t) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m] < t) lo = m + 1; else hi = m; } return lo; };
  const a = cut(line.s, from), b = Math.max(a, cut(line.s, to)), ma = mid ? cut(mid.s, from) : 0, mb = mid ? cut(mid.s, to) : 0;
  const N = a + (mb - ma) + (line.s.length - b), out = { s: new Float32Array(N), p: new Float32Array(N), uta: true };
  for (const k of ['s', 'p']) { out[k].set(line[k].subarray(0, a)); if (mb > ma) out[k].set(mid[k].subarray(ma, mb), a); out[k].set(line[k].subarray(b), a + (mb - ma)); }
  return out;
}

/* ================= the page's score object =================
   The page's own finishScore makes it where the page is there (so it is the very shape the roll draws: notes { s, e,
   p, l, lab, t }, names, singers, lyric lines, grid, pitch); in Node, or before the page's script ran, a plain
   stand-in of the same keys. api.page = { finishScore } puts another one in (the tests: the page's, sliced out). */
const api = {};
function pageFn(name) {
  if (api.page && typeof api.page[name] === 'function') return api.page[name];
  try { if (name === 'finishScore' && typeof finishScore === 'function') return finishScore; } catch (e) {} // eslint-disable-line no-undef
  return null;
}
function plainScore(notes, names, singers, grid) {
  notes.sort((a, b) => a.s - b.s);
  let min = Infinity, max = -Infinity, maxLen = 0, end = 0;
  const lyr = new Map(), counts = new Map(), open = new Map();
  for (const n of notes) {
    const l = n.l, filler = !l || /^(br|sil|sp|pau|cl|asp)$/i.test(l) || l === 'R' || l[0] === '.';
    n.lab = l === '-' || l === '+' || filler ? '' : l;
    if (n.p < min) min = n.p;
    if (n.p > max) max = n.p;
    if (n.e - n.s > maxLen) maxLen = n.e - n.s;
    if (n.e > end) end = n.e;
    let L = open.get(n.t);
    if (l === '-' || l === '+') { if (L) { const k = L.toks[L.toks.length - 1]; k.segs.push([n.s, n.e]); k.end = n.e; k.d += n.e - n.s; L.e = Math.max(L.e, n.e); counts.set(n.t, counts.get(n.t) + 1); } continue; }
    if (filler) continue;
    if (!L || n.s - L.e > 1) { L = { t: n.t, s: n.s, e: n.e, toks: [], chars: 0 }; open.set(n.t, L); if (!lyr.has(n.t)) { lyr.set(n.t, []); counts.set(n.t, 0); } lyr.get(n.t).push(L); }
    const cj = /[぀-ヿ㐀-鿿가-힯]/.test(l), prev = L.toks[L.toks.length - 1];
    L.toks.push({ text: l, segs: [[n.s, n.e]], cj, sp: !!prev && !n.glue && !(cj && prev.cj), start: n.s, end: n.e, d: n.e - n.s });
    L.chars += l.length;
    L.e = Math.max(L.e, n.e);
    counts.set(n.t, counts.get(n.t) + 1);
  }
  let auto;
  for (const [t, c] of counts) if (auto === undefined || c > counts.get(auto) || (c === counts.get(auto) && t < auto)) auto = t;
  return { notes, names, singers: names.map((nm, t) => (singers && singers[t]) || { key: '', label: nm }), maxLen, end, min, max, lyr, counts, auto, grid: grid || null, pitch: names.map(() => null) };
}
function gridOf(part) {
  const tpq = tpqOf(part);
  return { tempo: (part.tempo || []).filter(t => t && t.bpm > 0).map(t => ({ q: t.tick / tpq, bpm: t.bpm })), meter: (part.meter || []).map(m => ({ bar: m.bar, num: m.num, den: m.den })) };
}
/* a part's notes as the page's ({ s, e, p, l, t }); a 'score' part's notes keep what the page had on them (glue, brk,
   ph — src is the page's own note) while their word is the same */
function pageNotes(part, t, out) {
  const score = part.kind === 'score';
  for (const n of part.notes) {
    const m = { s: secOf(part, n.on), e: secOf(part, n.on + n.dur), p: n.key, l: n.lyric, t };
    const src = score && n.src && typeof n.src === 'object' ? n.src : null;
    // ((1.1.5) not the file's phonemes (src.ph): the note's own phon is them from the start (scorePart), so the file's came
    // back only where they had been taken off — Reset Phonemes, an emptied phoneme box: the roll still showed them while
    // Save edited score… wrote none)
    if (src && src.l === n.lyric) { if (src.glue) m.glue = src.glue; if (src.brk) m.brk = src.brk; if (src.phOwn) m.phOwn = src.phOwn; } // ((1.1.5) phOwn: see scorePart)
    if (n.phon && n.lyric !== '-' && n.lyric !== '+') m.ph = n.phon;
    out.push(m);
  }
  return out;
}
api.pageNotes = pageNotes; // ((1.1.5, solid round 2) for the editor's own score of every track (vocaleditui.js showAll): the part's notes as the page's, without making a whole score of them
/* so: { into: a page score to put this part into (its other parts stay), t: as which part, names, singers }.
   A score session (scoreSession) needs none: its score is the loaded one, with every part that is being edited as it
   is now. A plugin's session alone: one part, t 0. The object is new every time (the page takes it as its `svp`, then
   picks the main lyrics as it does for a loaded score: setMain); fileName / srcFile / srcFiles come along, `raw` does
   not (the page would time the unedited file again), `edited` is true. */
function scoreOf(S, so) {
  so = so || {};
  const grp = !so.into && S.group ? S.group : null, into = so.into || (grp && grp.root) || null;
  const t = so.t != null ? so.t : grp ? S.t : 0, notes = [], lines = new Map();
  if (grp) {
    for (const n of into.notes) if (!grp.parts[n.t]) notes.push(Object.assign({}, n));
    grp.parts.forEach((p, k) => { if (p) { pageNotes(p, k, notes); lines.set(k, grp.line(k)); } });
  } else {
    if (into) for (const n of into.notes) if (n.t !== t) notes.push(Object.assign({}, n));
    pageNotes(S.part, t, notes);
    lines.set(t, lineOf(S.part));
  }
  const names = so.names ? so.names.slice() : into ? into.names.slice() : [];
  while (names.length <= t) names.push(names.length === t ? S.part.name || 'Part ' + (t + 1) : 'Part ' + (names.length + 1));
  const singers = so.singers || (into && into.singers) || null, grid = into && into.grid ? into.grid : gridOf(S.part);
  const fin = pageFn('finishScore');
  // ((1.1.5, speed — the ui helper) bend false: the page makes no pitch line from the notes — every part's is set just below
  // (the part's own, or the one the score had), so each line it made was thrown away: most of what a change of a score's
  // part cost (12 parts: ~200 ms a note dragged, at every move of the drag)
  const sc = fin ? fin(notes, names, singers ? singers.slice() : null, grid, false) : plainScore(notes, names, singers, grid);
  if (!Array.isArray(sc.pitch)) sc.pitch = names.map(() => null);
  for (let k = 0; k < names.length; k++) sc.pitch[k] = lines.has(k) ? lines.get(k) : into && Array.isArray(into.pitch) && into.pitch[k] ? into.pitch[k] : null;
  if (into) for (const k of ['fileName', 'srcFile', 'srcFiles', 'utauOn']) if (into[k] !== undefined) sc[k] = into[k];
  sc.edited = true;
  if (grp) Object.defineProperty(sc, 'veGroup', { value: grp, enumerable: false });
  return sc;
}

/* ================= the page's loaded score as parts =================
   Every part of the score (score.names) as a VPart of kind 'score': key 'score:<part number>', 480 ticks a beat, the
   tempo and bars from score.grid (none: 120, 4/4), each note from its seconds (ids 's:<its place in the part>', src:
   the page's note). A pitch line the FILE has (not one the page made up from the notes: line.auto) comes in as the
   part's pitch curve — how far the line is off each note, inside the notes, thinned to steps of 1.5 cents —, so the
   line looks the same on entering Edit mode and follows a note that is moved. No parameters: a score has no singer. */
const GROUPS = new WeakMap();
function scorePart(score, t) {
  const g = score.grid, tempo = g && Array.isArray(g.tempo) ? g.tempo.filter(x => x && x.bpm > 0 && isFinite(x.q)).map(x => ({ tick: Math.max(0, Math.round(x.q * 480)), bpm: x.bpm })).sort((a, b) => a.tick - b.tick) : [];
  if (!tempo.length) tempo.push({ tick: 0, bpm: 120 });
  if (tempo[0].tick > 0) tempo.unshift({ tick: 0, bpm: tempo[0].bpm });
  const meter = g && Array.isArray(g.meter) ? g.meter.filter(m => m && m.bar >= 0 && m.num > 0 && m.den > 0).map(m => ({ bar: m.bar, num: m.num, den: m.den })).sort((a, b) => a.bar - b.bar) : [];
  if (!meter.length || meter[0].bar > 0) meter.unshift({ bar: 0, num: 4, den: 4 });
  const P = { key: 'score:' + t, name: (score.names && score.names[t]) || 'Part ' + (t + 1), kind: 'score', tpq: 480, tempo, meter, notes: [], pitch: [], params: {}, paramDefs: [], noteAttrDefs: [], extra: { t } };
  // (lead, dev 107) a score with no singer gets Synthesizer V's parameter lanes: Save edited score… writes a Synthesizer V
  // project (exportSVP), which keeps them
  try {
    const F = typeof window !== 'undefined' && window.MAPVocalFormats && window.MAPVocalFormats.synthv;
    if (F && typeof F.paramDefs === 'function') P.paramDefs = (F.paramDefs() || []).filter(d => d && d.id !== 'pitchDelta' && SV_CURVES.includes(d.id));
    // ((1.0.29, all singers) … and the note settings such a project keeps for any voice: mute, detune, the pitch mode)
    if (F && typeof F.noteAttrDefs === 'function') P.noteAttrDefs = (F.noteAttrDefs() || []).filter(d => d && SCORE_ATTRS.includes(d.id));
  } catch (e) {}
  // ((1.1.5) the file's mixer values for this part — score.mix, the page's readers: { vol (dB), pan (−1 … 1), mute, solo } —
  // go with the part: a voice picked for it puts them on its track's strip — the user's "imported files with mixer
  // settings carry over")
  { const m = Array.isArray(score.mix) ? score.mix[t] : null; if (m && typeof m === 'object') { const x = {}; if (typeof m.vol === 'number' && isFinite(m.vol)) x.vol = m.vol; if (typeof m.pan === 'number' && isFinite(m.pan)) x.pan = Math.max(-1, Math.min(1, m.pan)); if (m.mute === true) x.mute = true; if (m.solo === true) x.solo = true; if (Object.keys(x).length) P.mix = x; } }
  const min = minLen(P), own = [];
  for (const n of score.notes) if (n.t === t) own.push(n);
  own.sort((a, b) => a.s - b.s);
  own.forEach((n, i) => {
    const on = Math.max(0, Math.round(tickOf(P, n.s))), end = Math.round(tickOf(P, n.e));
    // ((1.1.5) phonOwn: phonemes typed on a note of a word that goes over several (the page's phOwn) — not shown or edited
    // here (phon is a whole word's), but they go with the part to a singer: translate)
    P.notes.push(Object.assign({ id: 's:' + i, on, dur: Math.max(min, end - on), key: Math.min(127, Math.max(0, Math.round(n.p))), lyric: n.l == null ? '' : String(n.l), phon: n.ph ? String(n.ph) : '', vib: n.vib && typeof n.vib === 'object' ? vibOf(n.vib) : null /* ((1.1.5, hunt6) the vibrato set on it, from a project's own copy of an edited score — ((1.1.5, hunt7) and any .svp: index.html svpNoteAt */, attrs: {}, src: n }, n.phOwn ? { phonOwn: String(n.phOwn) } : null,
      // ((1.1.5) glue: this note goes on with the word of the note before it — how the page keeps a word over several notes
      // for the files whose hyphens it takes off as it reads them (VOCALOID's "sum-" "mer", VoiSona's and CeVIO's "-mer",
      // MIDI's, MusicXML's syllables): without it a singer the part is given to got "sum" and "mer" as two words — translate)
      n.glue ? { glue: true } : null));
  });
  P.notes.sort((a, b) => a.on - b.on);
  // ((1.1.5, hunt5) what a .svp keeps of an edited part's (index.html svpNoteAt / svpLanes — what exportSVP wrote, or Studio's
  // own drawing): each note's own settings (at) and the drawn parameter lanes (cv, on the notes) — a saved project's edited
  // score opened again showed none of them, and a voice picked for a part of a .svp got its notes without its curves
  for (const n of P.notes) if (n.src && n.src.at && typeof n.src.at === 'object') for (const k of SCORE_ATTRS) if (typeof n.src.at[k] === 'number' && isFinite(n.src.at[k]) && n.src.at[k]) n.attrs[k] = n.src.at[k];
  // ((1.1.5, wf-sv2) … and its vibrato's phase (svpNoteAt: pF0Vbr, radians — a note with a vibrato of its own): drawn (lineOf), given to Synthesizer V
  for (const n of P.notes) if (n.vib && n.src && n.src.at && typeof n.src.at.pF0Vbr === 'number' && isFinite(n.src.at.pF0Vbr) && n.src.at.pF0Vbr) n.attrs.pF0Vbr = n.src.at.pF0Vbr;
  // ((1.1.5, hunt6) … and its phoneme timing (phO<i> / phS<i>: vocalphon.js, what exportSVP writes as attributes.phonemes)
  for (const n of P.notes) if (n.src && n.src.at && typeof n.src.at === 'object') for (const k of Object.keys(n.src.at)) if (/^ph[OS]\d+$/.test(k) && typeof n.src.at[k] === 'number' && isFinite(n.src.at[k])) n.attrs[k] = n.src.at[k];
  { const ids = new Set(P.paramDefs.map(d => d.id)), lanes = {};
    for (const n of own) if (n.cv && typeof n.cv === 'object') for (const id of Object.keys(n.cv)) if (ids.has(id) && Array.isArray(n.cv[id])) for (const q of n.cv[id]) if (Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])) (lanes[id] || (lanes[id] = [])).push([Math.max(0, Math.round(tickOf(P, q[0]))), +q[1]]);
    for (const id of Object.keys(lanes)) { const L = lanes[id].sort((a, b) => a[0] - b[0]); P.params[id] = L.filter((q, i) => !(i + 1 < L.length && L[i + 1][0] === q[0])); } } // (one value a tick: the last)
  // ((1.1.5, hunt6) the pitch DRAWN on a part of the project's own copy of an edited score (index.html svpDrawn: `pd` on
  // its notes, [second, cents | null]) is the part's pitch as it was — that file's line is the page's drawing (auto): a
  // part with none drawn came back with UtaViewer's ramps as drawn pitch, and gave them to a singer)
  { const pd = [];
    for (const n of own) if (Array.isArray(n.pd)) for (const q of n.pd) if (Array.isArray(q) && isFinite(q[0]) && (q[1] === null || isFinite(q[1]))) pd.push(q);
    if (pd.length) {
      pd.sort((a, b) => a[0] - b[0]);
      const pts = [];
      let last = -1;
      for (const [s, c] of pd) {
        let tick = Math.max(0, Math.round(tickOf(P, s)));
        if (c === null) { if (pts.length && pts[pts.length - 1][1] !== null) { tick = Math.max(tick, last + 1); pts.push([tick, null]); last = tick; } continue; }
        if (tick <= last) continue;
        pts.push([tick, +c]); last = tick;
      }
      if (pts.some(q => q[1] !== null)) P.pitch = pts;
    } }
  const L = Array.isArray(score.pitch) ? score.pitch[t] : null;
  // ((1.1.5, hunt7) pv: the file's line without the vibrato its notes have as their own settings now (index.html svpNoteAt —
  // any .svp): the vibrato is the notes' (vib), never in the drawn pitch too; pvAuto: nothing else of the file was in it
  const LP = L && L.pv && L.pv.length === (L.s && L.s.length) ? L.pv : L && L.p;
  if (L && !L.auto && !(L.pv && L.pvAuto) && L.s && LP && L.s.length) {
    const pts = [];
    let k = 0, big = 0, floor = -1; // floor: the tick of the last break — the next note's points come after it
    for (let oi = 0; oi < own.length; oi++) {
      const n = own[oi], stop = oi + 1 < own.length ? Math.round(tickOf(P, own[oi + 1].s)) : Infinity; // ((1.1.15) the very moment the next note starts is the next note's
      const on0 = Math.round(tickOf(P, n.s));
      while (k < L.s.length && L.s[k] < n.s) k++;
      let lastC = null, held = null, lastTick = -1;
      const key = Math.min(127, Math.max(0, Math.round(n.p)));
      for (let i = k; i < L.s.length && L.s[i] <= n.e; i++) {
        const v = LP[i];
        if (!(v === v)) continue;
        const tick = Math.max(0, Math.round(tickOf(P, L.s[i])));
        if (tick <= floor || tick <= lastTick || (tick === stop && stop > on0)) continue;
        const c = Math.round((v - key) * 1000) / 10, pt = [tick, c];
        if (Math.abs(c) > big) big = Math.abs(c);
        if (lastC === null || Math.abs(c - lastC) >= 1.5) { if (held) pts.push(held); pts.push(pt); lastC = c; held = null; } else held = pt;
        lastTick = tick;
      }
      if (held) pts.push(held);
      if (lastTick >= 0) { floor = lastTick + 1; pts.push([floor, null]); } // (between the notes nothing is drawn: the line slides there as it did)
    }
    if (big >= 1.5) { P.pitch = pts; P.extra.pitchFromFile = true; }
  }
  return P;
}
function groupOf(score) {
  if (!score || !Array.isArray(score.notes) || !Array.isArray(score.names)) return null;
  if (score.veGroup) return claim(score.veGroup);            // (a score an editing session made: its sessions go on)
  let G = GROUPS.get(score);
  if (!G) {
    G = newGroup(score);
    GROUPS.set(score, G);
  }
  return claim(G);
}
function newGroup(score) {
  return { root: score, parts: score.names.map(() => null), sessions: new Map(), lines: new Map(),
    part(t) { return this.parts[t] || scorePart(this.root, t); },
    ver() { let v = 0; for (const x of this.sessions.values()) v += x.version(); return v; },
    line(t) { const s = this.sessions.get(t), v = s ? s.version() : -1, c = this.lines.get(t); if (c && c.v === v) return c.line; const line = lineOf(this.parts[t]); this.lines.set(t, { v, line }); return line; } };
}
/* ((1.1.5, hunt5) A PART TAKEN OUT OF THE LOADED SCORE (index.html edDropPart: a voice picked for it, Delete Track) made a
   new score object, and with it a new group: every OTHER part edited before lost what the page's score does not keep —
   its drawn parameter lanes, its notes' settings (muted, detune, rap), its undo ("drew breathiness on one part, gave
   another a voice: the breathiness was gone"). regroup(from, to, gone): the sessions of `from`'s parts go on in `to`,
   numbered on past the part `gone` (the same session objects: their undo with them). Delete Track's Undo puts `from`
   back: its group takes its sessions back as they were numbered there (claim, whenever a group is asked for). below: only
   the parts before that number go on (index.html scoreJoin — Import tracks: the score's own parts stay where they are,
   the added ones are read again from their files). ((1.1.5, hunt6) moved: a Map of where parts at or after `below` went
   (index.html scoreJoin: an edited score's added parts kept as they are, at their new places). → true (some went on),
   false (nothing to carry) */
function regroup(from, to, gone, below, moved) {
  const G = from && typeof from === 'object' ? from.veGroup || GROUPS.get(from) || null : null;
  if (!G || !to || !Array.isArray(to.notes) || !Array.isArray(to.names) || to === from || to.veGroup) return false;
  const n = Math.min(to.names.length, Number.isInteger(below) && below >= 0 ? below : Infinity), G2 = newGroup(to), re = k => (gone >= 0 && k > gone ? k - 1 : k);
  const at = k => { if (k === gone) return -1; if (re(k) < n) return re(k); const j = moved && typeof moved.get === 'function' ? moved.get(k) : undefined; return Number.isInteger(j) && j >= n && j < to.names.length ? j : -1; };
  let any = false;
  G.parts.forEach((p, k) => { const j = at(k); if (p && j >= 0) { G2.parts[j] = p; any = true; } });
  for (const [k, S] of G.sessions) { const j = at(k); if (j >= 0) { G2.sessions.set(j, S); G2.parts[j] = S.part; any = true; } }
  if (!any) return false;
  GROUPS.set(to, G2);
  claim(G2);
  return true;
}
/* ((1.1.15) A PART TAKEN BACK INTO A SCORE THAT CHANGED MEANWHILE (index.html edTakePart: its voice taken off again, or its
   plugin didn't load): the score is a new one, and regroup carries on the OTHER parts' sessions only. The part that came back
   had its notes, words and name - and lost its drawn parameter lanes, its muted notes and other settings, and every undo
   step from before the voice. rejoin(from, t, to, at): what `from` held of its part t (its session, its undo with it) goes on
   as part `at` of `to`. Only where the time is still the same: another tempo or time signature since -> as the score has it.
   -> true: it goes on */
function rejoin(from, t, to, at) {
  const G = from && typeof from === 'object' ? from.veGroup || GROUPS.get(from) || null : null, S = G ? G.sessions.get(t) : null, p = S ? S.part : G ? G.parts[t] : null;
  if (!p || !to || to === from || to.veGroup || !Array.isArray(to.notes) || !Array.isArray(to.names) || !(at >= 0 && at < to.names.length)) return false;
  const q = scorePart(to, at), time = x => JSON.stringify([x.tpq, x.tempo, x.meter]);
  if (time(p) !== time(q)) return false;
  const G2 = GROUPS.get(to) || newGroup(to);
  G2.parts[at] = p;
  if (S) G2.sessions.set(at, S);
  GROUPS.set(to, G2);
  claim(G2);
  return true;
}
/* ((1.1.5, hunt6) A LOADED SCORE TIMED AGAIN (index.html retimeScore: a VoiSona / CeVIO score is counted in ticks and
   timed by the tracks' lengths or Settings → Score timing — a track's length arriving is enough) is a new score object,
   its notes at other times. The sessions of the old one's parts held the old timing: the part open showed it, and its
   first edit put the WHOLE score back on the old timing (scoreOf: every part as its group has it — solid-next #10); the
   editor also closed (the score replaced from outside). retimed(from, to): each session of `from`'s parts goes on in `to`,
   its part made again from `to` (renew). Only one with nothing to undo or redo: a score with an edit in it is the user's
   own and is not timed again (its raw goes). → true: some went on */
function retimed(from, to) {
  const G = from && typeof from === 'object' ? from.veGroup || GROUPS.get(from) || null : null;
  if (!G || !to || !Array.isArray(to.notes) || !Array.isArray(to.names) || to === from || to.veGroup || GROUPS.has(to)) return false;
  const G2 = newGroup(to);
  let any = false;
  for (const [k, S] of G.sessions) {
    if (!(k < to.names.length) || S.canUndo() || S.canRedo()) continue;
    const P = scorePart(to, k);
    if (!S.renew(P)) continue;
    G2.parts[k] = S.part; G2.sessions.set(k, S); any = true;
  }
  if (!any) return false;
  GROUPS.set(to, G2);
  claim(G2);
  return true;
}
/* ((1.1.5, hunt6) whether part t of a loaded score was edited here: its session has steps to undo or redo (index.html
   scoreJoin — an edited part added with Import tracks is kept as it is at the next import; the others follow their file) */
function touched(score, t) {
  const G = score && typeof score === 'object' ? score.veGroup || GROUPS.get(score) || null : null, S = G ? G.sessions.get(t) : null;
  return !!(S && (S.canUndo() || S.canRedo()));
}
/* (… a group's sessions numbered as in it, and its parts' names for their pickers — they may have gone on in another) */
function claim(G) {
  for (const [k, S] of G.sessions) {
    if (S.group === G && S.t === k) continue;
    S.group = G; S.t = k;
    S.parts = G.root.names.map((name, i) => ({ key: 'score:' + i, name }));
    try { if (S.part) { S.part.key = 'score:' + k; if (S.part.extra && typeof S.part.extra === 'object') S.part.extra.t = k; } } catch (e) {}
    G.lines.delete(k);
  }
  return G;
}
/* ((1.1.1, arrange) A loaded score's tempo or signatures changed (a 'time' operation, its undo or redo): every part of
   it made (groupParts: the ones not opened yet, on the time the score had — their notes keep those beats), the parts'
   lines drawn again, and the score's grid is the parts' (a new object in its place: the page's scores that carry the
   old one keep it; scoreOf gives the new one to the next). */
function groupParts(G) {
  for (let k = 0; k < G.root.names.length; k++) if (!G.parts[k]) G.parts[k] = G.part(k);
  return G.parts.filter(Boolean);
}
function timeGroup(G, part) {
  G.lines.clear();
  try { G.root.grid = Object.assign({}, G.root.grid && typeof G.root.grid === 'object' ? G.root.grid : {}, gridOf(part)); } catch (e) {}
}
function pageScore() { try { return typeof svp !== 'undefined' && svp ? svp : null; } catch (e) { return null; } } // eslint-disable-line no-undef
const partNo = (G, x) => { if (typeof x === 'string') { const m = /^score:(\d+)$/.exec(x); return m ? +m[1] : NaN; } return x == null ? (G.root.main >= 0 ? G.root.main : G.root.auto >= 0 ? G.root.auto : 0) : +x; };
/* scoreSession(o) → the session of one part of the loaded score, or null (no score, no such part). o: { part: its
   number or key (none: the main lyrics' part), score: another score than the page's, onCommit }; a number or a key
   alone is fine. The same session every time for the same part of the same score (its undo stays while the picker
   moves between parts) — also when the page's score meanwhile is one that session.score() made. session.parts: [{
   key, name }] for the picker. session.score(): the whole score, every edited part as it is now. */
function scoreSession(o) {
  if (typeof o === 'number' || typeof o === 'string') o = { part: o };
  o = o || {};
  const G = groupOf(o.score || pageScore());
  if (!G) return null;
  const t = partNo(G, o.part);
  if (!(t >= 0) || t >= G.root.names.length || t !== Math.floor(t)) return null;
  let S = G.sessions.get(t);
  if (!S) {
    const hold = { fn: null };
    G.parts[t] = G.part(t);
    S = session(G.parts[t], { kind: 'score', onCommit: (p, why) => { if (hold.fn) hold.fn(p, why); } });
    S.group = G; S.t = t; S.hold = hold;
    S.parts = G.root.names.map((name, k) => ({ key: 'score:' + k, name }));
    G.sessions.set(t, S);
  }
  if (typeof o.onCommit === 'function') S.hold.fn = o.onCommit;
  return S;
}
/* Every part of the loaded score as it is now (the edited ones as edited) — what "Save edited score…" writes. */
function scoreParts(score) {
  const G = groupOf(score || pageScore());
  return G ? G.root.names.map((_, t) => G.part(t)) : [];
}

/* ((1.1.15, smooth) … only how many notes each has, and the edited ones' parts: the File menu and the Export panel ask at each
   opening (a part made for each of eight tracks took 10 ms and more). → [{ part: the edited part | null, n }] */
function scoreCounts(score) {
  const G = groupOf(score || pageScore()); if (!G) return [];
  if (!G.ns) { G.ns = G.root.names.map(() => 0); for (const n of G.root.notes) if (n.t >= 0 && n.t < G.ns.length) G.ns[n.t]++; }
  return G.root.names.map((_, t) => ({ part: G.parts[t] || null, n: G.parts[t] ? G.parts[t].notes.length : G.ns[t] }));
}

/* ================= Save edited score… =================
   exportSVP(parts, o) → the text of a Synthesizer V Studio 2 project (.svp; the shape of scorestate.js's svProject:
   what a new instance of the plugin hands over): one track per part with its notes (lyrics, phonemes, each note's own
   vibrato as dF0Vbr / fF0Vbr / tF0VbrStart / tF0VbrLeft / tF0VbrRight, its other attrs under their own names), the
   pitch curve as pitchDelta (cents; 0 one blick outside every drawn stretch) and every parameter whose id is one
   of Synthesizer V's. The tempo and bars are the first part's. No voice is named: Synthesizer V asks for one.
   o: { version (203), name, mix ((1.1.5) the parts' mixer values, a score's mix: [{ vol, pan, mute, solo } | null]), blank
   ((1.1.5, hunt5) what a note with no word is written with: "la", Synthesizer V's own, unless said) }.
   null: no parts. */
const SV_CURVES = ['pitchDelta', 'vibratoEnv', 'loudness', 'tension', 'breathiness', 'voicing', 'gender', 'toneShift', 'mouthOpening'];
const SCORE_ATTRS = ['muted', 'detune', 'pitchMode']; // ((1.0.29, all singers) a score part's note settings: exportSVP writes each where Synthesizer V keeps it)
const SV_COLORS = ['ff7db235', 'ff3b8fd9', 'ffd98f3b', 'ffb23b7d', 'ff3bb2a4', 'ff8f6bd9'];
const hex = n => { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16); return s; };
const uuid = () => hex(8) + '-' + hex(4) + '-4' + hex(3) + '-a' + hex(3) + '-' + hex(12);
const hex16 = k => ('0000000000000000' + (k + 1).toString(16)).slice(-16);
function exportSVP(parts, o) {
  parts = (Array.isArray(parts) ? parts : [parts]).filter(p => p && Array.isArray(p.notes));
  if (!parts.length) return null;
  o = o || {};
  let k = 0;
  const take = () => ({ activeTakeId: 0, takes: [{ id: 0, seedDuration: 0, seedPitch: 0, seedTimbre: 0, liked: false }] });
  const tracks = parts.map((P, i) => {
    const tpq = tpqOf(P), b = tick => Math.round(tick * BLICK / tpq), id = uuid(), curves = {};
    for (const c of SV_CURVES) curves[c] = { mode: 'cubic', points: [] };
    const pd = curves.pitchDelta.points, pts = Array.isArray(P.pitch) ? P.pitch : [];
    let open = false, lastX = -1;
    const cent = c => Math.max(-1198, Math.min(1200, c)); // (the page reads −1199 and below as "no value")
    const shut = () => { if (open) { lastX++; pd.push(lastX, 0); } open = false; };   // (Synthesizer V holds a curve's last value: back to 0 one blick outside)
    for (const p of pts) {
      if (!p) continue;
      if (p[1] === null || p[1] === undefined || !isFinite(p[1])) { shut(); continue; }
      const x = b(p[0]);
      if (x <= lastX) continue;
      if (!open && x - 1 > lastX) pd.push(x - 1, 0);
      pd.push(x, cent(p[1]));
      lastX = x; open = true;
    }
    shut();
    for (const c of SV_CURVES) { const a = c !== 'pitchDelta' && P.params && P.params[c]; if (Array.isArray(a)) for (const p of a) if (p && isFinite(p[1])) curves[c].points.push(b(p[0]), +p[1]); }
    const notes = P.notes.map(n => {
      const attributes = { evenSyllableDuration: true, muted: false };
      let detune = 0, type = 'singing';
      if (n.attrs) for (const a of Object.keys(n.attrs)) if (typeof n.attrs[a] === 'number' && isFinite(n.attrs[a])) {
        // ((1.0.29, all singers) the shared note settings go where Synthesizer V keeps them, not in as plain numbers)
        if (a === 'muted') attributes.muted = n.attrs[a] >= 0.5;
        else if (a === 'detune') detune = Math.max(-50, Math.min(50, Math.round(n.attrs[a])));
        else if (a === 'pitchMode') type = n.attrs[a] >= 0.5 ? 'rap' : 'singing';
        else if (a === 'evenSyllableDuration') attributes.evenSyllableDuration = n.attrs[a] >= 0.5; // ((tlq) a true / false there, as Synthesizer V keeps it (the editor holds 1 / 0))
        else if (a === 'instantMode') continue; // ((tlq) Studio 1's note field, not an attribute: on the note below
        else if (/^ph[OSDWPA]\d+$/.test(a)) continue; // ((1.1.1, phoneme timing) below, as Studio 2 keeps it)
        else if (a !== 'language') attributes[a] = n.attrs[a]; // (a note's language is a word there, and a score names no voice to sing it)
      }
      { // ((1.1.1, phoneme timing — vocalphon.js) a phoneme's leftOffset (s) and strength (−1 … 1): attributes.phonemes, one entry a phoneme
        const ph = [];
        if (n.attrs) for (const a of Object.keys(n.attrs)) { const m = /^ph([OSA])(\d+)$/.exec(a), v = n.attrs[a]; if (!m || typeof v !== 'number' || !isFinite(v) || +m[2] > 255) continue; const e = ph[+m[2]] || (ph[+m[2]] = { leftOffset: 0, strength: 0 }); if (m[1] === 'O') e.leftOffset = v; else if (m[1] === 'A') { if (v) e.alt = Math.round(v); } else e.strength = Math.max(-1, Math.min(1, v)); } // ((tlq) A: the phoneme's alternative pronunciation (vefmt-sv.js phA<i>)
        if (ph.length) attributes.phonemes = Array.from(ph, e => e || { leftOffset: 0, strength: 0 });
      }
      if (n.vib) { attributes.dF0Vbr = n.vib.depth; attributes.fF0Vbr = n.vib.rate; attributes.tF0VbrStart = n.vib.start; attributes.tF0VbrLeft = n.vib.fadeIn; attributes.tF0VbrRight = n.vib.fadeOut; }
      const word = String(n.lyric == null ? '' : n.lyric).trim();
      const inst = n.attrs && typeof n.attrs.instantMode === 'number' && isFinite(n.attrs.instantMode) ? { instantMode: n.attrs.instantMode >= 0.5 } : null; // ((tlq) Studio 1's instantMode, a true / false on the note
      return { ...(inst || {}), uuid: hex16(k++), musicalType: type, onset: b(n.on), duration: Math.max(1, b(n.on + n.dur) - b(n.on)), lyrics: word || (typeof o.blank === 'string' ? o.blank : 'la'), /* ((1.1.5, hunt5) o.blank: a project's own edited score keeps a note with no word as one (index.html edProjFile) — "la" came back on every note of a MIDI file's part */ phonemes: n.phon ? String(n.phon) : '', accent: '', pitch: n.key, detune, attributes, takes: take() };
    });
    // ((1.1.5) o.mix: the parts' mixer values as the score says them now (score.mix — vol dB, pan −1 … 1, mute, solo):
    // Save edited score… wrote every track at 0 dB, in the middle, unmuted — an edited .svp lost its tracks' gains and pans)
    const m0 = Array.isArray(o.mix) ? o.mix[i] : null, mx = m0 && typeof m0 === 'object' ? m0 : {}, mnum = (v, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
    return {
      name: P.name || 'Track ' + (i + 1), dispColor: SV_COLORS[i % SV_COLORS.length], dispOrder: i, renderEnabled: false,
      mixer: { gainDecibel: mnum(mx.vol, -144, 24), pan: mnum(mx.pan, -1, 1), mute: mx.mute === true, solo: mx.solo === true, display: true, fxPresetName: '', fxParams: {
        room: { enabled: false, positionX: 0, positionY: 0, size: 15, reflectionGain: 0 },
        postRoomEq: { enabled: false, filters: [{ freq: 117.69999694824219, gain: 0, q: 0.709999978542328 }, { freq: 692.7999877929688, gain: 0, q: 0.709999978542328 }, { freq: 4077.699951171875, gain: 0, q: 0.709999978542328 }], lowShelf: { freq: 25, gain: 0 } },
        compressor: { enabled: false, attack: 0, ratio: 4, threshold: -10 },
        reverb: { enabled: false, type: 'clean', preDelay: 0.050000000745058, decay: 1, dryWetRatio: 0.5 } } },
      mainGroup: { name: 'main', uuid: id, parameters: curves, vocalModes: {}, pitchControls: [], notes, musicalScale: { type: 'Major', root: 'C' } },
      mainRef: { uuid: uuid(), groupID: id, blickAbsoluteBegin: 0, blickAbsoluteEnd: -1, blickOffset: 0, pitchOffset: 0, mute: false, isInstrumental: false,
        database: { name: '', language: '', languageOverride: '', backendType: '', version: '-2' }, dictionary: '',
        voice: { vocalModeInherited: true, vocalModePreset: '', vocalModeParams: {}, choirSeatingSeparation: 0.699999988079071 }, voicePresetName: '',
        takes: take(), timestampLMR: 0, timestampLRSR: 0 },
      groups: [],
    };
  });
  const P0 = parts[0], g0 = segsOf(P0), tp = g0.c.map((c, i) => ({ position: Math.round(c * BLICK / g0.tpq), bpm: g0.bpm[i] }));
  const B0 = barsOf(P0), meter = B0.bar.map((bar, i) => ({ index: bar, numerator: B0.sig[i].num, denominator: B0.sig[i].den }));
  return JSON.stringify({
    version: o.version || 203, uuid: uuid(),
    time: { meter, tempo: tp, startTimeSeconds: 0 },
    library: [], tracks,
    renderConfig: { destination: '', filename: o.name || 'untitled', numChannels: 1, aspirationFormat: 'noAspiration', bitDepth: 24, sampleRate: 48000, exportMixDown: true, exportPitch: false, bypassPan: false, bypassGain: false, bypassEffects: false },
    projectMixer: { linkRoomSettings: true }, loopBegin: 0, loopEnd: 0, loopEnabled: false,
  });
}

/* ================= (1.0.29, all singers) ONE editor for every singer =================
   Every vocal part — Synthesizer V Studio 2 and Studio 1, VOCALOID7, VoiSona, a plain score — is edited in the same
   panels with the same names. Three things make that so, and the panels, the menus and the Parameter panel only ask
   these (never "which program is it?"):
   - ONE VOCABULARY (COMMON_PARAMS, COMMON_NOTES): each adapter's paramDefs / noteAttrDefs / voiceParamDefs say which
     shared thing a value of theirs is (def.common) and where it belongs in the panels (def.section);
     common(part) → { params: { [commonId]: def }, notes: { [commonId]: def } } finds a part's own def by the shared name.
   - CAPABILITIES: caps(part) → { mute, detune, phonemes, rap, vibrato, … } (every key of CAPS there, true / false),
     from the part's adapter (MAPVocalFormats[kind].capsOf(part) or .caps), a score's own (SCORE_CAPS) — all false for
     a kind nobody knows. capsWhy(part, key) → one plain line for what a program lacks ("VOCALOID7 has no vocal
     modes"), '' when it has it: the UI grays the control and shows the line; nothing is ever missing in silence.
   - THE LYRICS' SPECIAL WORDS ("-" holds the sound before, "+" a word's next syllable, "br" a breath, a leading "'" a
     glottal stop, a word that starts with "." is phonemes): typed the same for every singer; each adapter writes them
     its own way (or the nearest it has — said there). wordKind(lyric) names them for the UI.
   formats: where the adapters are (the page's window.MAPVocalFormats; the tests hand their own). */
const CAPS = ['mute', 'detune', 'phonemes', 'rap', 'vibrato', 'vibratoMod', 'language', 'noteLanguage', 'vocalModes', 'styles', 'unison', 'tuning', 'consonants', 'presets', 'pitchPoints', 'takes', 'expression',
  'breath', 'glottal', 'syllable', 'dotPhonemes'];
/* what each key is called in a line that says a program lacks it */
const CAP_WORDS = { mute: 'muted notes', detune: 'note detune', phonemes: 'typed phonemes', rap: 'rap notes', vibrato: 'vibrato settings on a note', vibratoMod: 'vibrato modulation', language: 'language setting',
  noteLanguage: 'language setting for single notes', vocalModes: 'vocal modes', styles: 'styles', unison: 'unison', tuning: 'tuning settings', consonants: 'consonant settings', presets: 'voice presets that this app can reach',
  pitchPoints: 'drawn pitch', takes: 'AI retakes', expression: 'expression pad', breath: 'breath notes ("br")', glottal: 'glottal-stop mark', syllable: 'syllable mark ("+")', dotPhonemes: 'phoneme words (".")' };
/* the shared names, in the order the panels list them: the common ones first for every singer, then the singer's own */
const COMMON_PARAMS = [['loudness', 'Loudness'], ['tension', 'Tension'], ['breathiness', 'Breathiness'], ['voicing', 'Voicing'], ['gender', 'Gender'], ['tone', 'Tone shift'], ['brightness', 'Brightness'], ['clearness', 'Clearness'],
  ['growl', 'Growl'], ['vibratoDepth', 'Vibrato depth'], ['vibratoRate', 'Vibrato rate']].map(x => ({ id: x[0], label: x[1] }));
const COMMON_NOTES = [['muted', 'Muted'], ['detune', 'Detune'], ['pitchMode', 'Pitch mode'], ['language', 'Note language'], ['vibratoMod', 'Vibrato modulation'], ['consonant', 'Consonant length']].map(x => ({ id: x[0], label: x[1] }));
const SECTIONS = ['Voice', 'Language', 'Consonants', 'Unison', 'Vocal Mode', 'Style', 'Parameters', 'Tuning', 'Note'];
/* A score has no singer: it is saved as a Synthesizer V Studio 2 project (exportSVP), which keeps a note's mute, detune,
   phonemes, pitch mode and vibrato and the drawn pitch; what belongs to a voice has nowhere to go. */
const SCORE_CAPS = { mute: true, detune: true, phonemes: true, rap: true, vibrato: true, pitchPoints: true, breath: true, glottal: true, syllable: true, dotPhonemes: true };
const SCORE_WHY = 'A score has no singer: add a vocal track for this';
const allFormats = formats => (formats && typeof formats === 'object' ? formats : typeof window !== 'undefined' && window.MAPVocalFormats ? window.MAPVocalFormats : {});
const kindOfPart = part => (typeof part === 'string' ? part : part && typeof part === 'object' && typeof part.kind === 'string' ? part.kind : 'score');
// ((1.1.5, solid) the singers as the user reads them everywhere (the lead's): an adapter's own label may say it another
// way ('Synthesizer V Studio', 'VoiSona Song Editor' — its plugin's name), which the status bar and the lines for what
// a singer can't do showed
const SINGER_NAMES = { synthv: 'Synthesizer V Studio 2', synthv1: 'Synthesizer V Studio 1', vocaloid: 'VOCALOID7', voisona: 'VoiSona', openutau: 'OpenUtau' }; // ((1.1.10) openutau: the built-in OpenUtau engine
const singerName = (kind, f) => SINGER_NAMES[kind] || (f && typeof f.label === 'string' && f.label) || '';
function caps(part, formats) {
  const kind = kindOfPart(part), out = {};
  let c = null;
  if (kind === 'score') c = SCORE_CAPS;
  else {
    const f = allFormats(formats)[kind];
    try { c = f ? (typeof f.capsOf === 'function' && part && typeof part === 'object' ? f.capsOf(part) : f.caps) : null; } catch (e) { c = null; }
  }
  for (const k of CAPS) out[k] = !!(c && c[k] === true);
  if (c && typeof c === 'object') for (const k of Object.keys(c)) if (!(k in out) && typeof c[k] === 'boolean') out[k] = c[k]; // (an adapter's own extra key)
  return out;
}
function capsWhy(part, key, formats) {
  if (caps(part, formats)[key]) return '';
  const kind = kindOfPart(part);
  if (kind === 'score') return SCORE_WHY;
  const f = allFormats(formats)[kind], why = f && f.capsWhy && typeof f.capsWhy === 'object' ? f.capsWhy[key] : null;
  if (typeof why === 'string' && why) return why;
  return (singerName(kind, f) || 'This singer') + ' has no ' + (CAP_WORDS[key] || key);
}
function common(part) {
  const out = { params: {}, notes: {} };
  if (!part || typeof part !== 'object') return out;
  for (const d of Array.isArray(part.paramDefs) ? part.paramDefs : []) if (d && typeof d.common === 'string' && !(d.common in out.params)) out.params[d.common] = d;
  for (const d of Array.isArray(part.noteAttrDefs) ? part.noteAttrDefs : []) if (d && typeof d.common === 'string' && !(d.common in out.notes)) out.notes[d.common] = d;
  return out;
}
/* defs in the panels' order: the shared ones first (COMMON's order), then the singer's own as they came */
function commonFirst(defs, kindOfDefs) {
  const order = (kindOfDefs === 'notes' ? COMMON_NOTES : COMMON_PARAMS).map(c => c.id), rank = d => { const i = d && typeof d.common === 'string' ? order.indexOf(d.common) : -1; return i < 0 ? order.length : i; };
  return (Array.isArray(defs) ? defs : []).map((d, i) => [d, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
}
/* a lyric's special meaning: 'hold' ("-"), 'syllable' ("+"), 'breath' ("br"), 'phonemes' (".…"), 'glottal' ("'…"), '' (a word) */
function wordKind(lyric) {
  const w = String(lyric == null ? '' : lyric).trim();
  return w === '-' ? 'hold' : w === '+' ? 'syllable' : w === 'br' ? 'breath' : w.length > 1 && w[0] === '.' ? 'phonemes' : w.length > 1 && (w[0] === '\'' || w[0] === '’') ? 'glottal' : '';
}

/* (1.1.5) TYPING A NOTE'S WORDS, BY SINGER — the user's "when typing notes, it will adjust based on what plugin it is
   using … find out for each plugin and make the editor adapt". Each adapter says how its own program's lyric box takes
   what is typed (adapter.typing — where each fact is from is said there):
     words    'keep' — several words typed into one note stay in it, and it sings them all there (Synthesizer V) |
              'flow' — a space ends the note's word: what follows goes on to the next notes, a word each (VOCALOID7,
              VoiSona)
     phonemes 'space' | 'comma' — what goes between typed phonemes
     marks    [[what is typed, what it does] …] — the program's own marks, for the status bar
     note     one plain line about its box
     join     how a word that goes over several notes is written there ('plus' | 'tail' | 'head': see spread, below)
     split    'en': a word of several syllables typed into one note goes over as many notes (the program's own box
              parts it so) — said by the part (adapter.typingOf(part)): only where it sings English
   Not one of them takes a line break: a note's words are one line everywhere (tried in the real Studio 2: Shift+Enter,
   Ctrl+Enter and Alt+Enter do nothing in its box).
   typing(part) → { kind, label, words, phonemes, marks, note } — a score (no singer) types as Synthesizer V, which it
   is saved as; a kind nobody knows: 'keep', no marks.
   typed(text, rules) → { words: [this note's, the next note's, …], flow } — what a box's text means for that singer:
   line breaks and tabs (pasted text) are spaces; 'keep': one word list of one, as typed; 'flow': split at spaces (the
   full-width one too) — but a word that starts with "." is phonemes, and takes the rest of the text with it (their
   sounds are typed with spaces between). An empty box: [''] (the note's word taken off). */
const SV_MARKS = [['-', 'holds the sound before'], ['+', 'the word\'s next syllable'], ['br', 'a breath'], ['\'word', 'a glottal stop first'], ['.k a', 'phonemes']];
const SCORE_TYPING = { words: 'keep', phonemes: 'space', marks: SV_MARKS, note: 'Several words can go in one note' };
function typing(part, formats) {
  const kind = kindOfPart(part);
  let t = null, label = '';
  if (kind === 'score') t = SCORE_TYPING;
  else {
    const f = allFormats(formats)[kind];
    label = singerName(kind, f);
    try { t = f && typeof f.typingOf === 'function' && part && typeof part === 'object' ? f.typingOf(part) : null; } catch (e) { t = null; } // ((1.1.5) by the part: the language it sings in)
    if (!t || typeof t !== 'object') t = f && f.typing && typeof f.typing === 'object' ? f.typing : null;
  }
  const marks = [];
  for (const m of (t && Array.isArray(t.marks) ? t.marks : [])) if (Array.isArray(m) && typeof m[0] === 'string' && m[0] && typeof m[1] === 'string') marks.push([m[0], m[1]]);
  return { kind, label, words: t && t.words === 'flow' ? 'flow' : 'keep', phonemes: t && t.phonemes === 'comma' ? 'comma' : 'space', marks, note: t && typeof t.note === 'string' ? t.note : '',
    join: t && (t.join === 'tail' || t.join === 'head') ? t.join : 'plus', split: t && t.split === 'en' ? 'en' : '', strict: !!(t && t.strict), whole: !!(t && t.whole), // ((1.1.5) strict, whole: see translate)
    blank: t && typeof t.blank === 'string' ? t.blank : '', blankAll: !!(t && t.blankAll) }; // ((1.1.5, hunt3) the word its singer writes for a note with none — blankOf; ((1.1.5, hunt4)) blankAll: with phonemes typed too
}
/* ---- (1.1.5) A WORD OVER SEVERAL NOTES — the user's "the word hello still has to go to 2 notes in VOCALOID7".
   Every program writes it its own way (join):
     'plus'  the whole word on its first note, "+" on each note it goes on over — Synthesizer V (and this editor's
             own way, for a score);
     'tail'  a piece a note, every piece but the last ending in a hyphen: "chic-" "ken" — VOCALOID (the user's own
             VOCALOID7 projects on this PC keep "chic-" + "ken" and "CRAG-" + "GY", each with its own sounds; its
             editor parts a word typed into one note that way by itself);
     'head'  a piece a note, every piece after the first beginning with a hyphen: "li" "-ke" — VoiSona (its manual,
             "Editing the Score").
   syllables(word) → an English word's syllables as written ("hello" → hel·lo, "chicken" → chic·ken, "beautiful" →
   beau·ti·ful): by spelling rules, with a short list of everyday words the rules get wrong. Not a dictionary: an unusual
   word may come out a syllable off — the split can always be typed ("fi-re"). Anything that is not a plain English
   word (kana, a word with a digit, two letters) is one piece.
   spread(pieces, join, n) → the lyrics of a word's n notes (n: as many as it has pieces when not given): fewer notes
   than pieces — the last note takes the rest; more — the notes left over hold on ("-"). */
const SYL_X = Object.create(null);
('ev-ery ev-ery-thing ev-ery-one ev-ery-bod-y ev-ery-where ev-ery-day some-thing some-one some-times some-time some-where some-bod-y some-how '
  + 'an-y-one an-y-thing an-y-where an-y-bod-y an-y-way an-y-more an-y-time no-bod-y hun-dred sa-cred na-ked wick-ed peo-ple i-de-a a-re-a real-ly re-al-i-ty cre-ate cre-at-ed cre-a-tion re-act be-ing see-ing do-ing go-ing '
  + 'qui-et di-et sci-ence cli-ent li-on po-em po-et po-et-ry du-et cru-el fu-el flu-id ru-in vi-o-lin vi-o-let vi-o-lent di-a-mond di-a-ry di-al tri-al gi-ant '
  + 'bus-i-ness dif-fer-ent in-ter-est-ing in-ter-est fam-i-ly mem-o-ry choc-o-late cam-er-a fa-vor-ite beau-ti-ful beau-ty eve-ning heav-en o-cean '
  + 'eye eyes fire hour our hire tire wire lyre choir '
  + 'may-be rec-i-pe kar-a-o-ke ca-fe a-pos-tro-phe ac-ne co-yo-te ses-a-me fi-na-le a-do-be '
  + 'ma-chine po-lice un-til a-way a-gain a-bout a-round a-lone a-live a-wake a-go a-bove a-cross a-long a-mong a-part a-side a-sleep a-head a-fraid '
  + 'to-day to-night to-mor-row to-geth-er yes-ter-day for-ev-er nev-er ev-er o-ver un-der af-ter be-fore be-cause be-lieve be-tween be-hind be-low be-side be-yond be-come be-gin be-long '
  + 'on-ly o-pen e-ven e-vil i-tem u-nit o-kay o-bey e-nough e-qual i-ron ' /* iron: said i-ern */
  + 'wom-an wom-en hu-man ba-by la-dy cra-zy ea-sy bu-sy pret-ty hap-py sor-ry mon-ey hon-ey mu-sic mag-ic '
  + 'col-or riv-er lem-on wa-ter fa-ther moth-er broth-er sis-ter daugh-ter oth-er an-oth-er weath-er wheth-er rath-er feath-er leath-er '
  + 'vid-e-o ra-di-o stu-di-o pi-an-o au-di-o sce-nar-i-o '
  + 'mem-o-ries mel-o-dy mel-o-dies har-mo-ny rhythm rhythms '
  + 'used loved lived moved named saved closed called turned seemed played stayed tried cried died lied '
  + 'does goes shoes toes ').split(/\s+/).filter(Boolean).forEach(x => { SYL_X[x.replace(/-/g, '')] = x.split('-'); });
const SYL_V = 'aeiou';
const SYL_ONSET2 = /^(?:[bcdfgkpt]r|[bcfgkps]l|s[cknmptw]|tw|dw|sw)$/;      // two consonants that begin a syllable together
const SYL_DI = /^(?:ch|sh|th|ph|wh|gh)$/;                                     // two letters, one sound: never parted
function syllables(word) {
  const w = String(word == null ? '' : word), s = w.toLowerCase();
  if (!/^[a-z]+(?:'[a-z]+)?$/.test(s) || s.length < 3) return [w];
  const hit = SYL_X[s];
  if (hit) { const out = []; let at = 0; for (const p of hit) { out.push(w.slice(at, at + p.length)); at += p.length; } return out; }
  // the plural / past of a listed word, or one that ends in a silent ending, splits as its stem does
  if (/[^aeiou]n't$/.test(s) && s.length > 4) { const k = s.length - 3, head = syllables(w.slice(0, k)); return head.concat([w.slice(k)]); } // is-n't, did-n't, would-n't: a syllable with no vowel written
  const ap = s.indexOf('\''), body = ap < 0 ? s : s.slice(0, ap);
  const n = body.length;
  // --- which letters are vowels here
  const v = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const c = body[i];
    if (SYL_V.includes(c)) v[i] = true;
    else if (c === 'y') v[i] = !((i === 0 && n > 1 && SYL_V.includes(body[1])) || (i > 0 && i + 1 < n && SYL_V.includes(body[i - 1]) && SYL_V.includes(body[i + 1]) && !/^(?:ing|ings|ed|er|ers|est|es)$/.test(body.slice(i + 1)))); // yes, be-yond: a consonant; play-ing, play-er: the stem's vowel
  }
  for (let i = 0; i + 1 < n; i++) if (body[i] === 'q' && body[i + 1] === 'u') v[i + 1] = false;                  // qu: one sound
  // --- vowel groups: [start, end) runs, parted where two vowels are said apart
  const groups = [];
  for (let i = 0; i < n; i++) {
    if (!v[i]) continue;
    let j = i;
    while (j + 1 < n && v[j + 1]) j++;
    const run = body.slice(i, j + 1), after = body.slice(j + 1);
    let cut = -1; // (index inside the run where a second syllable starts)
    const before = body.slice(0, i);
    if (run.length >= 2) {
      const soft = (/(?:[cstgx]|sh|ll)$/.test(before) && /^(?:on|ous|al|an|en[ct])/.test(run.slice(1) + after)) || (/n$/.test(before) && /^on/.test(run.slice(1) + after)); // na-tion, spe-cial, pa-tient: one sound — ((1.1.5) and fash-ion, mil-lion, bril-liant, on-ion, o-pin-ion: they were "fa-shi-on", "mil-li-on", "o-ni-on")
      if (/^i[aou]/.test(run) && !soft) cut = 1;                                                                // ra-di-o, pi-a-no, sta-di-um
      else if (/^eo/.test(run) && !/^peo/.test(body)) cut = 1;                                                  // vid-e-o
      else if (/^u[ao]/.test(run) && !/[qg]$/.test(before)) cut = 1;                                            // ac-tu-al, du-o
      else if (/^(?:[aeou]y|ee|oo|ow|ew|aw)(?:i|e)/.test(run) && /^(?:ng|ngs|r|rs|d|st|s)?$/.test(after) && /(?:ing|ings|er|ers|ed|est|es)$/.test(body)) cut = run.length - 1; // play-ing, play-er, see-ing, grow-ing
      else if (/^[eo]i$/.test(run) && /^ngs?$/.test(after)) cut = 1;                                           // be-ing, go-ing, do-ing
      else if (/^yi/.test(run)) cut = 1;                                                                        // fly-ing
      else if (/^ie$/.test(run) && /^(?:r|rs|st)$/.test(after) && before.length >= 2 && !/^(?:p|t|f|pr|fr|sh|ch|th)$/.test(before.slice(-2).replace(/^[aeiou]/, ''))) cut = 1; // hap-pi-er
    }
    if (cut > 0) { groups.push([i, i + cut]); groups.push([i + cut, j + 1]); }
    else groups.push([i, j + 1]);
    i = j;
  }
  if (!groups.length) return [w];
  // --- endings that are written and not said
  const drop = k => { if (groups.length > 1) groups.splice(k, 1); };
  const last = () => groups[groups.length - 1];
  const single = g => g[1] - g[0] === 1;
  {
    const g = last();
    if (g && single(g) && body[g[0]] === 'e') {
      const tail = body.slice(g[1]), pre = body[g[0] - 1] || '', pre2 = body[g[0] - 2] || '';
      if (tail === '' && g[0] > 0 && !v[g[0] - 1]) { if (!(pre === 'l' && pre2 && !SYL_V.includes(pre2) && pre2 !== 'l' && pre2 !== 'r' && pre2 !== 'w')) drop(groups.length - 1); } // make; not ta-ble
      else if (tail === 's' && !v[g[0] - 1] && !/(?:[sxz]|ch|sh|[cg])$/.test(body.slice(0, g[0])) && !(pre === 'l' && pre2 && !SYL_V.includes(pre2) && pre2 !== 'l')) drop(groups.length - 1); // makes; not box-es, pla-ces, ta-bles
      else if (tail === 'd' && (!v[g[0] - 1] || pre === 'y' || pre === 'w') && !/[td]$/.test(body.slice(0, g[0])) && !(pre === 'l' && pre2 && !SYL_V.includes(pre2) && pre2 !== 'l')) drop(groups.length - 1);    // loved; not want-ed
    }
  }
  // a silent e inside, before an ending added to a word that ends in one (love-ly, care-ful, some-thing, home-work)
  for (let k = groups.length - 2; k >= 1; k--) {
    const g = groups[k];
    if (!single(g) || body[g[0]] !== 'e' || v[g[0] - 1]) continue;
    const rest = body.slice(g[1]), stem = body.slice(0, g[1]);
    if (/^(?:ly|ful|fully|less|lessly|ness|ment|ments|s|ty|thing|things|times|time|body|one|where|work|works|land|side|way|ways|day|days|man|men|like|how|what|ever|self|room|house|place|book|ball|box|line|back|light|fly|bird|wood)$/.test(rest)
      && (stem.length >= 4 || /^(?:use|ice|age|ace|eye|awe|ore|ire)$/.test(stem)) && !(body[g[0] - 1] === 'l' && !SYL_V.includes(body[g[0] - 2] || 'a'))) groups.splice(k, 1);
  }
  if (groups.length < 2) return [w];
  // --- where a syllable ends: in the consonants between two vowel groups
  const cuts = [];
  for (let k = 0; k + 1 < groups.length; k++) {
    const a = groups[k][1], b = groups[k + 1][0], C = body.slice(a, b);
    let at = a; // the next syllable starts at `at`
    if (C.length === 0) at = a;
    else if (C.length === 1) at = C === 'x' ? b : a;                                             // tax-i; ho-tel
    else if (C.length === 2) at = SYL_DI.test(C) ? a : C === 'ck' ? a + 1 : /^(?:[bcdfgkpt]r|[bcfgkp]l)$/.test(C) ? a : a + 1; // fa-ther, chic-ken, se-cret, hel-lo
    else {
      let take = 1;                                                                                // how many of them begin the next syllable
      const t3 = C.slice(-3), t2 = C.slice(-2);
      if (/^(?:str|spr|scr|spl|thr|shr|chr|sch|squ)$/.test(t3)) take = 3;
      else if (SYL_DI.test(t2) && !/tch$/.test(C)) take = 2;
      else if (SYL_ONSET2.test(t2)) take = 2;
      if (/tch$/.test(C)) take = 0;                                                               // catch-ing
      at = b - take;
      if (at <= a - 1) at = a;
    }
    // ((1.1.5) the last syllable of a word that ends in a consonant and "le" (-les, -led) is that consonant and "le":
    // lit-tle, can-dle, nee-dle, ti-tle, gen-tle — it was "litt-le", "cand-le", "need-le", "tit-le"; and "ng" before the
    // ending -ing stays with its stem: sing-ing, bring-ing — it was "sin-ging")
    const G2 = groups[k + 1], lastE = k + 2 === groups.length && G2[1] - G2[0] === 1 && body[G2[0]] === 'e';
    if (lastE && /^[sd]?$/.test(body.slice(G2[1])) && body[b - 1] === 'l' && b - 2 >= a && !v[b - 2] && body[b - 2] !== 'l') at = b - 2;
    else if (k + 2 === groups.length && /^ings?$/.test(body.slice(G2[0])) && /ng$/.test(C)) at = b;
    // ((1.1.5) a silent "gh" after its vowel stays with it: high-er, sigh-ing, laugh-ing, weigh-ing — it was "hi-gher")
    else if (C === 'gh' && /^(?:i|ei|ou|au|ai)$/.test(body.slice(groups[k][0], a))) at = b;
    cuts.push(at);
  }
  const out = [];
  let from = 0;
  for (const c of cuts) { if (c > from) { out.push(w.slice(from, c)); from = c; } }
  out.push(w.slice(from));
  return out.filter(Boolean).length === out.length && out.length > 1 ? out : [w];
}
const HOLD_RX = /^[-ー－~～]+$/;
const isWordy = w => /^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(w);
/* a typed word's pieces: split where the user typed hyphens ("beau-ti-ful"), else — o.split 'en' — at its syllables */
function wordPieces(word, o) {
  const w = String(word == null ? '' : word);
  if (w.length < 2 || HOLD_RX.test(w) || w[0] === '+' || w[0] === '.' || w[0] === '-' || w[w.length - 1] === '-') return [w]; // (a mark, or a piece typed as one)
  if (w.includes('-')) { const ps = w.split('-').filter(Boolean); if (ps.length > 1) return ps; }
  return o && o.split === 'en' && isWordy(w) ? syllables(w) : [w];
}
function spread(pieces, join, n) {
  const P = (Array.isArray(pieces) ? pieces : [pieces]).map(x => String(x == null ? '' : x)).filter(Boolean);
  if (!P.length) return [];
  const k = n > 0 ? Math.round(n) : P.length, use = P.length > k ? P.slice(0, k - 1).concat([P.slice(k - 1).join('')]) : P, out = [];
  for (let i = 0; i < k; i++) {
    if (i >= use.length) { out.push(join === 'plus' && i < P.length ? '+' : '-'); continue; }
    if (join === 'tail') out.push(use[i] + (i < use.length - 1 ? '-' : ''));
    else if (join === 'head') out.push((i ? '-' : '') + use[i]);
    else out.push(i ? '+' : use.join(''));
  }
  return out;
}
/* ((1.1.5, solid) The word of notes merged into one (Merge Notes), for a singer whose word over notes is pieces (join
   'tail' / 'head'): the first note's lyric, and each next piece of the SAME word joined to it — holds ("-", "+") in
   between are taken in; the first piece that starts another word, and all after it, are left out (as the other notes'
   words are, Studio 2's way). "hel-" "lo" → "hello"; "beau-" "ti-" (of "beau-ti-ful") → "beauti-" (it goes on to
   "ful"); "hel" "-lo" → "hello"; "la" "li" → "la". */
function gluedWord(lyrics, join) {
  let w = String(lyrics[0] == null ? '' : lyrics[0]);
  for (let i = 1; i < lyrics.length; i++) {
    const l = String(lyrics[i] == null ? '' : lyrics[i]).trim();
    if (!l || HOLD_RX.test(l) || l === '+') continue;
    if (join === 'tail' && w.length > 1 && w[w.length - 1] === '-' && !HOLD_RX.test(w)) w = w.slice(0, -1) + l;
    else if (join === 'head' && l.length > 1 && l[0] === '-') w += l.slice(1);
    else break;
  }
  return w;
}
function typed(text, rules, room) {
  const s = String(text == null ? '' : text).replace(/[\r\n\t\u2028\u2029]+/g, ' ');
  if (!rules || rules.words !== 'flow') return { words: [s], flow: false };
  const toks = s.split(/[ \u3000]+/).filter(Boolean), W = []; // W: each word's pieces
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].length > 1 && toks[i][0] === '.' && !/^\.[.,!?;:…'"“”]/.test(toks[i])) { W.push([toks.slice(i).join(' ')]); break; } // (phonemes: the rest is theirs — (1.1.5, hunt3) not dots typed as an ellipsis, as lyricsFit)
    // ((1.1.5) a word of several syllables goes over as many notes, written the singer's way: "hello" → "hel-" "lo")
    W.push(wordPieces(toks[i], rules));
  }
  // room: how many notes there are to take them (this one and those after it) — a word whose pieces would run past the
  // last note is parted into fewer (the last words first), down to one: never a piece left hanging
  if (room > 0) { let total = W.reduce((a, p) => a + p.length, 0); for (let i = W.length - 1; i >= 0 && total > room; i--) { const k = Math.max(1, W[i].length - (total - room)); total -= W[i].length - k; if (k < W[i].length) W[i] = k === 1 ? [toks[i]] : W[i].slice(0, k - 1).concat([W[i].slice(k - 1).join('')]); } }
  const out = [], join = rules.join === 'head' ? 'head' : 'tail';
  W.forEach((ps, i) => { if (ps.length > 1) for (const w of spread(ps, join)) out.push(w); else out.push(ps.length === 1 && ps[0] !== toks[i] && !(toks[i].length > 1 && toks[i][0] === '.') ? toks[i] : ps[0]); });
  return { words: out.length ? out : [''], flow: out.length > 1 };
}

/* ---- (1.1.5) A PART TRANSLATED FOR ANOTHER SINGER — the user's "make it so that imported tracks can work with all the
   singers by translating the notes correctly into the singer so that it is compatible". Every adapter's fromParts asks
   it (a score's part handed to a voice, a track's voice changed to another program's): translate(part, to[, o]) →
   { part, report } — a copy of the part whose NOTES the singer `to` takes as its own program would have them; the
   part's curves, tempo and names are as they were. What it does, in this order:
   1. One voice sings one note at a time: notes that start together — the highest stays (the melody); a note still
      sounding when the next starts ends there. (Synthesizer V renders nothing where notes are stacked; VOCALOID and
      VoiSona take one note at a time.)
   2. What is no word is no note: rests ("R", "rest", "pau", "sil", "sp") go — a rest is a gap in every singer. So
      does Synthesizer V's stop, "cl", for every other singer (report.stops): its time is the gap a stop is.
   3. Words that go over several notes are read whatever way the file wrote them — "hello" "+" (Synthesizer V,
      OpenUtau), "hel-" "lo" (VOCALOID, MIDI and MusicXML syllables), "hel" "-lo" (VoiSona / CeVIO), or a note the
      page marked as going on with the word before it (note.glue: scorePart) — and written the
      way of the singer they go to (typing(to).join; spread above): a word that comes whole with "+" notes is parted at
      its syllables for a singer that wants pieces; pieces become the whole word with "+" for Synthesizer V. A "-"
      between a word and its "+" (a syllable held over a note) stays a "-" and does not end the word.
   4. A singer that takes one word — and one syllable — a note (typing(to).words 'flow': VOCALOID7, VoiSona) and a
      note that holds more ("going to", or just "hello", in one Synthesizer V note): the note is parted into as many
      notes, one after the other at its own key — "go-" "ing" "to", "hel-" "lo" — none shorter than a 32nd note
      (else the words alone, or as many notes as fit with the last taking the rest, or it stays as it is: counted in
      report.cramped). English's syllables
      only where the part's words read as English: romaji and pinyin are a syllable a note already (readsEnglish).
   5. The marks only one program has: Synthesizer V's glottal stop ("'ka") loses its mark elsewhere; VoiSona's dropped
      vowel ("す’") and its "/" lose theirs outside VoiSona; a breath ("br") stays a breath note where the singer has
      them (caps.breath) — for VoiSona, which has none, the note goes and the note before it gets its "Breath after the
      note" (attrs.Breath).
   6. Typed phonemes are another alphabet in every program: a ".k a" word from another family is left as written and
      counted (report.phonemes); a note's own typed phonemes are left behind by the adapters — but Synthesizer V's
      English ones (ARPABET) going to VOCALOID are written in VOCALOID's signs (phonemesTo; the note gets phon and
      phonFor: 'vocaloid', counted in report.typed), and a single note they give several syllables is a note a
      syllable, each with its sounds.
   o.clean: raw lyric → the sung word | null (a rest) — the page's UTAU cleaner, for a part that came from a .ust /
   .ustx with its voicebank's own names ("a か", "かA4"). o.formats: where the adapters are.
   The same family (Synthesizer V Studio 1 ↔ 2, or the singer's own part): nothing to translate — the part itself.
   part.madeBy ('synthv' | 'vocaloid' | 'voisona'): the program whose own file a score's part came from (an .svp, a
   .vpr, a .tssln — the page says it: vocaleditui.js sungPart) — that file's notes are already that program's way, so
   for its own singer they are left exactly as written, and for another they are read as that program's. */
const familyOf = k => (/^synthv/.test(k) ? 'synthv' : String(k || 'score'));
/* Do a part's Latin-letter words read as English? Not when most of them are romaji syllables ("ka", "shi", "kyou") or
   pinyin ("xiao", "liang3"): those are a syllable a note already, and English's syllable rules would part them wrongly. */
const ROMAJI_RX = /^(?:(?:[kgsztdnhbpmyrwfjv]|ky|gy|sh|sy|ch|ty|ts|ny|hy|by|py|my|ry|zy|jy|dy)?(?:[aiueo]|ou|ei|ai|uu|aa|ii|ee|oo)n?|n|nn)$/;
const PINYIN_RX = /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:a|o|e|i|u|v|ai|ei|ao|ou|an|en|ang|eng|ong|er|ia|ie|iao|iu|ian|in|iang|ing|iong|ua|uo|uai|ui|uan|un|uang|ue|ve)[1-5]?$/;
function readsEnglish(lyrics) {
  let all = 0, other = 0;
  for (const l of lyrics) for (const w of String(l == null ? '' : l).toLowerCase().split(/[^a-z']+/)) {
    if (w.length < 2 || /^(?:br|sil|pau|sp|cl|rest)$/.test(w)) continue;
    all++;
    if (!ROMAJI_RX.test(w) && !PINYIN_RX.test(w)) other++;
  }
  return all > 0 && other / all >= 0.3;
}
const KANA_WORD = /^[ぁ-ゖァ-ヺー]+$/;
const REST_RX = /^(?:r|rest|pau|sil|sp)$/i, BREATH_RX = /^(?:br\d*|breath\d*|asp|ap|息|吸|ブレス)$/i, STOP_RX = /^cl$/i; // ((1.1.5) asp / AP / 息: the other programs' breaths)
/* ((1.1.5) typed phonemes carried over. Synthesizer V's English voices take ARPABET ("hh ax l ow"), VOCALOID's English
   its own signs ("h @ l @U") — the same sounds, another alphabet: a note's typed phonemes go over sign by sign, as
   that note's own (protected) phonemes — only when EVERY sign is one of ARPABET's (so a Japanese or Chinese voice's
   typed phonemes, which are other alphabets, are left behind as before). A "cl" among them — Synthesizer V's stop —
   has no sign there: left out. → the signs, or null */
const ARPA_V7 = { aa: 'Q', ae: '{', ah: 'V', ao: 'O:', aw: 'aU', ax: '@', ay: 'aI', eh: 'e', er: '@r', ey: 'eI', ih: 'I', iy: 'i:', ow: '@U', oy: 'OI', uh: 'U', uw: 'u:',
  b: 'b', ch: 'tS', d: 'd', dh: 'D', dx: 'd', f: 'f', g: 'g', hh: 'h', jh: 'dZ', k: 'k', l: 'l', m: 'm', n: 'n', ng: 'N', p: 'p', r: 'r', s: 's', sh: 'S', t: 't', th: 'T', v: 'v', w: 'w', y: 'j', z: 'z', zh: 'Z' };
const V7_VOWELS = new Set(['Q', '{', 'V', 'O:', 'aU', '@', 'aI', 'e', '@r', 'eI', 'I', 'i:', '@U', 'OI', 'U', 'u:']);
function phonemesTo(phon, from, to) {
  if (to !== 'vocaloid' || (from !== 'synthv' && from !== 'score')) return null;
  const T = String(phon == null ? '' : phon).trim().toLowerCase().split(/\s+/).filter(Boolean), out = [];
  for (const t of T) { if (t === 'cl') continue; const v = Object.prototype.hasOwnProperty.call(ARPA_V7, t) ? ARPA_V7[t] : null; if (!v) return null; out.push(v); }
  return out.length ? out : null;
}
/* phonemes as their syllables: a vowel each; of the consonants between two vowels the last goes with the vowel after
   it (one alone too), the others stay with the vowel before → [[sign…]…] (no vowel: the lot as one) */
function phonemeSyllables(P) {
  const at = [];
  P.forEach((x, i) => { if (V7_VOWELS.has(x)) at.push(i); });
  if (at.length < 2) return [P.slice()];
  const out = [];
  let from = 0;
  for (let k = 0; k < at.length; k++) {
    let to = P.length;
    if (k + 1 < at.length) { const gap = at[k + 1] - at[k] - 1; to = gap <= 0 ? at[k] + 1 : at[k + 1] - 1; }
    out.push(P.slice(from, to)); from = to;
  }
  return out;
}
/* a word as n pieces of its letters: its syllables where there are as many, the last taking the rest where there are
   more — and where there are fewer, cut evenly (the pieces only name the notes: their sounds are typed) */
function lettersIn(word, pieces, n) {
  if (pieces.length === n) return pieces.slice();
  if (pieces.length > n) return pieces.slice(0, n - 1).concat([pieces.slice(n - 1).join('')]);
  const w = String(word), L = [...w];
  if (L.length < n) return null;
  const out = [];
  for (let k = 0; k < n; k++) out.push(L.slice(Math.round(k * L.length / n), Math.round((k + 1) * L.length / n)).join(''));
  return out.every(Boolean) ? out : null;
}
/* ((1.1.5, solid) A program's own file for its own singer is left as written — but the page's readers took the hyphens of
   a word over several notes off as they read it (VOCALOID's "sum-" "mer": vocaloidWords; VoiSona's and CeVIO's "-mer":
   vsLyric) and marked the note that goes on with the word (glue). Handed back without them the singer got "sum" and
   "mer", two words (VOCALOID7 looks "sum-" "mer" up as one word, VoiSona "sum" "-mer" — the real ones, asked): they are
   put back the singer's own way (typing(to).join: 'head' "-mer", 'tail' "sum-"). Synthesizer V's "+" notes are kept as
   they are by its readers: nothing to put back. No note glued: the part itself. */
function ownWay(part, to, o) {
  if (!part.notes.some(n => n && n.glue === true)) return part;
  const join = typing({ kind: to }, o.formats).join;
  if (join !== 'head' && join !== 'tail') return part;
  const word = l => !!l && !HOLD_RX.test(l) && l[0] !== '+' && !(l[0] === '.' && l.length > 1) && !REST_RX.test(l) && !BREATH_RX.test(l) && !STOP_RX.test(l);
  const ns = part.notes.map((n, i) => ({ n, i })).filter(x => x.n && typeof x.n === 'object' && Number.isFinite(x.n.on)).sort((a, b) => a.n.on - b.n.on || a.i - b.i);
  const lyr = new Map(), now = x => String(lyr.has(x.i) ? lyr.get(x.i) : x.n.lyric == null ? '' : x.n.lyric).trim();
  ns.forEach((x, k) => {
    if (x.n.glue !== true || !word(now(x))) return;
    if (join === 'head') { const l = now(x); if (l[0] !== '-') lyr.set(x.i, '-' + l); return; }
    for (let j = k - 1; j >= 0; j--) { const l = now(ns[j]); if (HOLD_RX.test(l)) continue; if (word(l) && l[l.length - 1] !== '-') lyr.set(ns[j].i, l + '-'); break; } // (the word's note before it — past a held note — ends in "-")
  });
  return lyr.size ? Object.assign({}, part, { notes: part.notes.map((n, i) => (lyr.has(i) ? Object.assign({}, n, { lyric: lyr.get(i) }) : n)) }) : part;
}
function translate(part, to, o) {
  o = o || {};
  const zero = { notes: 0, words: 0, parted: 0, joined: 0, rests: 0, stops: 0, stacked: 0, trimmed: 0, cut: 0, cramped: 0, breaths: 0, marks: 0, phonemes: 0, typed: 0 };
  if (!part || typeof part !== 'object' || !Array.isArray(part.notes)) return { part, report: zero };
  const from = (typeof part.madeBy === 'string' && part.madeBy) || kindOfPart(part), fam = familyOf(from), tfam = familyOf(to);
  if (fam === tfam) return { part: ownWay(part, to, o), report: zero }; // ((1.1.5, solid) … with the hyphens the page took off put back: ownWay
  const R = Object.assign({}, zero), T = typing({ kind: to }, o.formats), C = caps({ kind: to }, o.formats);
  const join = T.join, flow = T.words === 'flow', tpq = part.tpq > 0 ? part.tpq : 480;
  // ((1.1.5) a note cut for its syllables: no piece under a 32nd — was a 64th, 22 ms at 169 bpm. STRICT (typing(to).strict
  // — VOCALOID7, asked of the real one, v129-notes/scratch/v7conv): a note there holds ONE syllable, ever — a word of
  // several on one note is sung "oo" —, and a word's pieces must be exactly its syllables, a note each: a piece that is
  // two of them ("beau-" "tiful") makes the word fall apart ("beau" as a word of its own, "oo" for the rest). So for
  // such a singer a note is ALWAYS cut for its syllables (down to a 128th), and a word with more syllables than notes
  // has its last note cut for the rest — never two syllables written as one piece.)
  // WHOLE (typing(to).whole — VoiSona, asked of the real one with an English voice, the same rig): a note there sings a
  // whole word of several syllables ("hello": hh,ax|l,ow), and several words ("going to"), by itself, and a word over
  // FEWER notes than it has syllables is shared out over them — so its notes are never cut: they stay as the file has
  // them, as Synthesizer V sings them. (Typing in the editor still sends a space's next word on: that is its own editor's
  // way with the keys, not what a note can hold.)
  const strict = flow && !!T.strict, whole = flow && !!T.whole, minLen = Math.max(1, Math.round(tpq / (strict ? 32 : 8)));
  // 1. in time, one at a time
  let ns = part.notes.filter(n => n && typeof n === 'object' && Number.isFinite(n.on) && n.dur > 0 && Number.isFinite(n.key)).map((n, i) => ({ n, i, on: n.on, dur: n.dur }));
  ns.sort((a, b) => a.on - b.on || b.n.key - a.n.key || a.i - b.i);
  { const out = []; for (const x of ns) { const l = out[out.length - 1]; if (l && x.on === l.on) { R.stacked++; continue; } if (l && l.on + l.dur > x.on) { l.dur = x.on - l.on; R.trimmed++; } out.push(x); } ns = out; }
  // what each note's lyric is
  const items = [];
  for (const x of ns) {
    let l = x.n.lyric == null ? '' : String(x.n.lyric).trim();
    if (typeof o.clean === 'function') { let c = l; try { c = o.clean(l); } catch (e) { c = l; } l = c == null ? 'R' : String(c).trim(); }
    let k = 'word', glottal = false;
    if (!l) k = 'empty';
    else if (REST_RX.test(l)) k = 'rest';
    else if (STOP_RX.test(l)) k = 'stop';
    else if (BREATH_RX.test(l)) k = 'breath';
    else if (HOLD_RX.test(l)) k = 'hold';
    else if (l[0] === '+') k = 'next';
    else if (l[0] === '.' && l.length > 1) k = 'phon';
    else {
      if ((l[0] === '\'' || l[0] === '’') && l.length > 1 && fam !== 'voisona') { glottal = true; if (!C.glottal) { l = l.slice(1); R.marks++; } }
      if (fam === 'voisona' && l.length > 1 && /[’\/]$/.test(l)) { l = l.replace(/[’\/]+$/, ''); R.marks++; } // (VoiSona's own: the dropped vowel, no run-on)
    }
    items.push({ x, l, k, glottal, ph: (k === 'word' || k === 'next') && (x.n.phon || x.n.phonOwn) ? phonemesTo(x.n.phon || x.n.phonOwn, fam, tfam) : null });
  }
  R.notes = items.length;
  // 2–3. the words, each with the notes it goes over
  const words = []; // { at: [item index…], pieces: [text…] (as the file parted it), whole: the file had it whole with "+" }
  let cur = null, open = false;
  items.forEach((it, i) => {
    if (it.k === 'next') { if (cur) cur.at.push(i); else it.k = 'hold'; open = false; return; } // (a "+" with no word before it: holds on)
    // ((1.1.5) a "-" INSIDE a word — "beau" "-" "+" "+": the first syllable held over a note, then the next ones — does
    // not end the word: its "+" notes after the hold still get its syllables. They were holds before, and the whole word
    // was crammed into its first note.)
    if (it.k === 'hold') return;
    if (it.k !== 'word') { cur = null; open = false; return; }
    const head = it.l.length > 1 && it.l[0] === '-', tail = it.l.length > 1 && it.l[it.l.length - 1] === '-' && !/\s/.test(it.l);
    const text = it.l.replace(/^-+|-+$/g, '');
    if (cur && (open || head || it.x.n.glue === true) && !/\s/.test(it.l)) { cur.at.push(i); cur.pieces.push(text); cur.parted = true; } // ((1.1.5) glue: the page's word for "goes on with the word before" — scorePart)
    else { cur = { at: [i], pieces: [text], parted: tail }; words.push(cur); }
    open = tail;
  });
  // 4–5. written for the singer
  const lyr = items.map(it => it.l), gone = new Set(), more = new Map(); // more: item index → the notes a note is parted into
  const english = readsEnglish(items.filter(it => it.k === 'word').map(it => it.l)), syl = { split: english ? 'en' : '' };
  for (const w of words) {
    R.words++;
    const k = w.at.length, first = items[w.at[0]];
    if (k === 1) {
      const txt = w.parted ? w.pieces.join('') : first.l; // (a piece whose rest never came: the word as far as it goes)
      lyr[w.at[0]] = txt;
      if (!flow || whole) continue;
      // a singer that takes one word — and one syllable — a note: the words of this note, each parted at its syllables
      // ("hello" in one Synthesizer V note is two notes in VOCALOID7: "hel-" "lo"), go on as many notes in its place
      const ws = txt.split(/[\s\u3000]+/).filter(Boolean), fine = [];
      const room = Math.floor(first.x.dur / minLen); // (how many notes fit in it)
      // ((1.1.5) its typed phonemes say how many syllables it has, and what each sounds like: a note a syllable, each
      // with its own sounds)
      if (first.ph && ws.length === 1) {
        const S = phonemeSyllables(first.ph), n = Math.min(S.length, room), L = n > 1 ? lettersIn(ws[0], wordPieces(ws[0], syl), n) : null; // (typed sounds are sung as typed, also two syllables' in one piece)
        if (L) {
          const sounds = S.slice(0, n - 1).concat([[].concat(...S.slice(n - 1))]);
          more.set(w.at[0], spread(L, join)); first.phs = sounds.map(x => x.join(' ')); R.cut += n - 1; R.parted++;
          if (n < S.length) R.cramped++;
        } else if (S.length > 1) R.cramped++;
        continue;
      }
      let partedHere = 0;
      for (const wd of ws) { const ps = wordPieces(wd, syl); if (ps.length > 1) { partedHere++; for (const x of spread(ps, join)) fine.push(x); } else fine.push(wd); }
      const fits = L => L.length > 1 && L.length <= room;
      if (fits(fine)) { more.set(w.at[0], fine); R.cut += fine.length - 1; R.parted += partedHere; }
      else if (fits(ws)) { more.set(w.at[0], ws); R.cut += ws.length - 1; if (fine.length > ws.length) R.cramped++; }
      else if (!strict && ws.length === 1 && fine.length > 1 && room > 1) { // (not a note for every syllable: as many as fit, the last takes the rest)
        more.set(w.at[0], spread(wordPieces(ws[0], syl), join, room)); R.cut += room - 1; R.parted++; R.cramped++;
      } else if (fine.length > 1) R.cramped++;
      continue;
    }
    let pieces = w.pieces, plain = false;
    if (join === 'plus') { if (w.parted) R.joined++; }
    else if (pieces.length !== k) { // (the whole word and "+" notes: parted at its syllables for a singer that wants pieces)
      const whole = pieces.join('');
      if (pieces.length > 1) { /* the file's own pieces, fitted to the notes */ }
      else if (KANA_WORD.test(whole)) { pieces = lyricsSplit(whole); plain = true; } // (kana: a kana a note — no hyphens between them)
      else pieces = wordPieces(whole, syl);
      if (pieces.length > 1) R.parted++;
    }
    // (Synthesizer V: the whole word, and "+" on EVERY following note of it — the singer itself knows the syllables, so a
    // word the file wrote as "hello" "+" stays just that; never a "-", which would hold the last vowel instead)
    let out = join === 'plus' ? [pieces.join('')].concat(new Array(k - 1).fill('+'))
      : plain ? pieces.slice(0, k).concat(new Array(Math.max(0, k - pieces.length)).fill('-')).map((x, n) => (n === k - 1 && pieces.length > k ? pieces.slice(k - 1).join('') : x)) : spread(pieces, join, k);
    if (strict && !plain && pieces.length > k) { // (more syllables than notes: the word's last note is cut for the rest — see strict)
      const all = spread(pieces, join), lastI = w.at[k - 1], rest = all.slice(k - 1);
      if (Math.floor(items[lastI].x.dur / rest.length) >= minLen) { out = all.slice(0, k - 1).concat([rest[0]]); more.set(lastI, rest); R.cut += rest.length - 1; }
      else R.cramped++;
    }
    w.at.forEach((i, n) => { lyr[i] = out[n]; });
  }
  items.forEach((it, i) => {
    if (it.k === 'rest') { gone.add(i); R.rests++; }
    // ((1.1.5) Synthesizer V's "cl" — a stop: the voice closes for the note's time — is no word anywhere else (VOCALOID7
    // sang "cl" as an English word): the note goes, and its time is the gap a stop is. Synthesizer V keeps it.)
    else if (it.k === 'stop') { if (tfam === 'synthv') lyr[i] = 'cl'; else { gone.add(i); R.stops++; } }
    else if (it.k === 'hold') lyr[i] = '-'; // (a "+" of a word was written with its word, above)
    else if (it.k === 'breath') {
      if (C.breath) lyr[i] = 'br';
      else { gone.add(i); R.breaths++; let p = i - 1; while (p >= 0 && gone.has(p)) p--; if (p >= 0) items[p].breathAfter = true; }
    } else if (it.k === 'phon') {
      // ((1.1.5) a word that IS phonemes (".hh ax l ow"): Synthesizer V's English signs are written in VOCALOID's too)
      const to7 = phonemesTo(it.l.slice(1), fam, tfam);
      if (to7) { lyr[i] = '.' + to7.join(' '); R.typed++; } else if (fam !== 'score') R.phonemes++;
    }
  });
  const notes = [];
  items.forEach((it, i) => {
    if (gone.has(i)) return;
    const base = Object.assign({}, it.x.n, { on: it.x.on, dur: it.x.dur, lyric: lyr[i] });
    if (it.breathAfter) base.attrs = Object.assign({}, base.attrs && typeof base.attrs === 'object' ? base.attrs : null, { Breath: 1 });
    const ps = more.get(i), typedTo = x => { R.typed++; return { phon: x, phonFor: tfam }; }; // (phonFor: these are THAT singer's signs — its adapter keeps them)
    if (!ps) { notes.push(it.ph ? Object.assign(base, typedTo(it.ph.join(' '))) : base); return; }
    const each = Math.floor(it.x.dur / ps.length);
    ps.forEach((wd, n) => {
      const on = it.x.on + n * each, dur = n === ps.length - 1 ? it.x.on + it.x.dur - on : each;
      notes.push(Object.assign({}, base, { id: n ? String(base.id) + '~' + n : base.id, on, dur, lyric: wd }, n ? { src: null, phon: '' } : null, it.phs && it.phs[n] ? typedTo(it.phs[n]) : null)); // (the pieces after the first are new notes of that singer)
    });
  });
  return { part: Object.assign({}, part, { notes, translated: { from, to: String(to) } }), report: R };
}

Object.assign(api, { session, scoreSession, scoreParts, scoreCounts, regroup, /* ((1.1.5, hunt5) index.html edDropPart */ rejoin, /* ((1.1.15) index.html edTakePart */ retimed, /* ((1.1.5, hunt6) index.html retimeScore */ touched, /* ((1.1.5, hunt6) index.html scoreJoin */ secOf, tickOf, snap, snapStep, barAt, minLen, lyricsSplit, lyricsFit, exportSVP, lineOf, lineIn, VIB, page: null,
  caps, capsWhy, common, commonFirst, wordKind, typing, typed, syllables, spread, wordPieces, translate, CAPS, COMMON: { params: COMMON_PARAMS, notes: COMMON_NOTES, sections: SECTIONS }, // (1.0.29, all singers)
  timeNorm, timeKey, timeOps: true, BPM: [BPM_LO, BPM_HI], // ((1.1.1, arrange) the session's 'time' operation is here
  groupOps: true, groupsOf, groupSpans, noteGroup, ownerAt, relayLine, // ((1.1.1, arrange) … and its note groups ('group')
  vibLine }); // ((1.1.5, hunt8) a line with the notes' own vibrato in it (vefmt-sv.js: Studio 2 with a version 2 voice)
if (typeof window !== 'undefined') window.MAPVocalEdit = api;
if (typeof module === 'object' && module && module.exports) module.exports = api;
})();
