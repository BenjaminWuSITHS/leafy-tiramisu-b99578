// audioai/lyrics.js ((1.1.15) Extract Notes from Audio: words onto notes)
// The user's "add a field where you can insert the lyrics to the track and it will use that": the words typed (or, with
// none typed, the words Whisper heard) go onto the notes found in the audio.
//   wordsOf(text) → [{ w, line }]                     the typed lyrics as words (a Chinese character, a kana, a hangul
//                                                       syllable is a word of its own: they are sung one a note)
//   alignWords(given, heard) → [{ w, s, e, heard }]    the typed words timed by the heard ones (Needleman-Wunsch on how
//                                                       alike they are; a word not heard: timed between its neighbors)
//   onNotes(notes, words, o) → notes with .lyric        each note the word it is in (most overlap); the notes after a
//                                                       word's first: "+" while its syllables last (the word's next
//                                                       syllable, as Synthesizer V and OpenUtau files write it), then
//                                                       "-" (held); a note in no word: '' (the editor's Default lyrics)
//   inOrder(notes, words, o) → the same without times   (no words heard: a syllable a note, in order)
// o.syl(word) → its syllables (the page's wordSyls: the piano roll's own split); else a vowel-group guess.
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const SMALL = /[ぁぃぅぇぉゃゅょゎゕゖァィゥェォャュョヮヵヶっッー]/;

export function wordsOf(text) {
  const out = [];
  String(text == null ? '' : text).split(/\r?\n/).forEach((ln, line) => {
    const re = /[A-Za-z0-9\u00c0-\u024f]+(?:['’][A-Za-z\u00c0-\u024f]+)*|[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/g;
    let m;
    while ((m = re.exec(ln))) {
      const w = m[0];
      if (CJK.test(w) && SMALL.test(w) && out.length && CJK.test(out[out.length - 1].w) && out[out.length - 1].line === line) out[out.length - 1].w += w; // (a small kana sings with the one before)
      else out.push({ w, line });
    }
  });
  return out;
}

const norm = w => String(w || '').toLowerCase().normalize('NFKC').replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[^a-z0-9\u00e0-\u024f\u3040-\u309f\u3400-\u9fff\uac00-\ud7af]/g, '');
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export const like = (a, b) => { const x = norm(a), y = norm(b); if (!x || !y) return 0; return 1 - lev(x, y) / Math.max(x.length, y.length); };

/* heard words as the typed ones are split: a heard chunk of Chinese characters / kana spread over its characters */
function heardUnits(heard) {
  const out = [];
  for (const h of heard || []) {
    const w = String(h.w || '').trim();
    if (CJK.test(w) && Array.from(w).length > 1) {
      const parts = wordsOf(w).map(x => x.w), n = parts.length || 1, d = (h.e - h.s) / n;
      parts.forEach((p, i) => out.push({ w: p, s: h.s + i * d, e: h.s + (i + 1) * d }));
    } else if (w) {
      for (const piece of w.split(/\s+/)) if (norm(piece)) out.push({ w: piece, s: h.s, e: h.e });
    }
  }
  return out;
}

export function alignWords(given, heard) {
  const G = (given || []).map(g => (typeof g === 'string' ? { w: g } : g)), H = heardUnits(heard), n = G.length, m = H.length;
  if (!n) return [];
  const GAP = -0.45, score = new Float64Array((n + 1) * (m + 1)), from = new Uint8Array((n + 1) * (m + 1)), at = (i, j) => i * (m + 1) + j;
  for (let i = 1; i <= n; i++) { score[at(i, 0)] = i * GAP; from[at(i, 0)] = 1; }
  for (let j = 1; j <= m; j++) { score[at(0, j)] = j * GAP; from[at(0, j)] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = like(G[i - 1].w, H[j - 1].w), d = score[at(i - 1, j - 1)] + (s >= 0.5 ? s : s - 1), u = score[at(i - 1, j)] + GAP, l = score[at(i, j - 1)] + GAP;
    if (d >= u && d >= l) { score[at(i, j)] = d; from[at(i, j)] = 0; } else if (u >= l) { score[at(i, j)] = u; from[at(i, j)] = 1; } else { score[at(i, j)] = l; from[at(i, j)] = 2; }
  }
  const out = G.map(g => ({ w: g.w, line: g.line, s: NaN, e: NaN, heard: false }));
  for (let i = n, j = m; i > 0 || j > 0;) {
    const f = from[at(i, j)];
    if (i > 0 && j > 0 && f === 0) { if (like(G[i - 1].w, H[j - 1].w) >= 0.5) { out[i - 1].s = H[j - 1].s; out[i - 1].e = H[j - 1].e; out[i - 1].heard = true; } i--; j--; }
    else if (i > 0 && (f === 1 || j === 0)) i--;
    else j--;
  }
  // words not heard: the time between the heard ones around them, shared by how long each word is
  const end = H.length ? H[H.length - 1].e : 0;
  for (let i = 0; i < n;) {
    if (out[i].heard) { i++; continue; }
    let j = i; while (j < n && !out[j].heard) j++;
    const a = i > 0 ? out[i - 1].e : (H.length ? H[0].s : 0), b = j < n ? out[j].s : Math.max(a, end), len = [];
    for (let k = i; k < j; k++) len.push(Math.max(1, norm(out[k].w).length));
    const tot = len.reduce((x, y) => x + y, 0) || 1;
    let t = a;
    for (let k = i; k < j; k++) { const d = ((b - a) * len[k - i]) / tot; out[k].s = t; out[k].e = t + Math.max(0, d); t += d; }
    i = j;
  }
  return out;
}

function guessSyl(w) {
  const s = String(w || '');
  if (CJK.test(s)) return [s]; // (a character, a kana with its small one: one syllable)
  const g = s.toLowerCase().match(/[aeiouy]+/g);
  let n = g ? g.length : 1;
  if (n > 1 && /[^aeiouy]e$/i.test(s) && !/le$/i.test(s)) n--;
  return Array.from({ length: Math.max(1, n) }, (_, i) => (i ? '+' : s));
}
const sylsOf = (w, o) => { try { if (o && typeof o.syl === 'function') { const p = o.syl(w); if (Array.isArray(p) && p.length) return p; } } catch (e) {} return guessSyl(w); };

/* GAME's notes inside given word spans ({ s, e, p, word, slur }): where a word starts a hair away from the model's own
   note edge a sliver is left between the two. Inside one word, pieces that touch and are the same key are one note, and
   a sliver (under 70 ms) goes with its neighbor; a short tail between words (under 120 ms) with the note it follows. */
export function joinPieces(notes) {
  const out = [], SLIVER = 0.07, TAIL = 0.12;
  for (const n of notes) {
    const a = out[out.length - 1], len = n.e - n.s;
    if (a && n.s - a.e < 0.03) {
      if (n.word < 0 ? len < TAIL && a.word >= 0 : n.word === a.word) {
        const same = Math.round(a.p) === Math.round(n.p);
        if (n.word < 0 || same || len < SLIVER) { a.e = n.e; continue; }
        if (a.e - a.s < SLIVER) { a.e = n.e; a.p = n.p; continue; }
      }
    }
    out.push(Object.assign({}, n));
  }
  return out;
}

export function onNotes(notes, words, o) {
  const out = notes.map(n => Object.assign({}, n, { lyric: '' })), W = (words || []).filter(w => Number.isFinite(w.s) && Number.isFinite(w.e));
  const owner = new Array(out.length).fill(-1);
  for (let k = 0; k < out.length; k++) {
    const n = out[k];
    let best = -1, ov = 0, near = -1, gap = Infinity;
    for (let i = 0; i < W.length; i++) {
      const w = W[i], o2 = Math.min(n.e, w.e) - Math.max(n.s, w.s);
      if (o2 > ov) { ov = o2; best = i; }
      const g = Math.max(0, w.s - n.e, n.s - w.e);
      if (g < gap) { gap = g; near = i; }
    }
    owner[k] = best >= 0 ? best : gap <= 0.25 ? near : -1;
  }
  // ((1.1.15) two quick words on one key are often ONE note of the notes model: the word that had the smaller part of it
  // got no note at all. The note is parted where the one word ends and the other begins, each at least 60 ms
  let used = new Set(owner);
  const PART = 0.06;
  for (let i = 0; i < W.length; i++) {
    if (used.has(i)) continue;
    let k = -1, ov = 0;
    for (let q = 0; q < out.length; q++) { const o2 = Math.min(out[q].e, W[i].e) - Math.max(out[q].s, W[i].s); if (o2 > ov && owner[q] >= 0 && owner[q] !== i) { ov = o2; k = q; } }
    if (k < 0 || ov < Math.min(PART, (W[i].e - W[i].s) / 2)) continue;
    const n = out[k], after = i > owner[k], cut = after ? Math.max(W[i].s, n.s + PART) : Math.min(W[i].e, n.e - PART);
    if (cut - n.s < PART - 1e-9 || n.e - cut < PART - 1e-9) continue;
    out.splice(k, 1, Object.assign({}, n, { e: cut }), Object.assign({}, n, { s: cut }));
    owner.splice(k, 1, after ? owner[k] : i, after ? i : owner[k]);
    used.add(i);
  }
  // a word no note got: onto the nearest note that has none, else it is left out (counted)
  used = new Set(owner);
  let lost = 0;
  for (let i = 0; i < W.length; i++) {
    if (used.has(i)) continue;
    let best = -1, gap = Infinity;
    for (let k = 0; k < out.length; k++) { if (owner[k] >= 0) continue; const g = Math.abs((out[k].s + out[k].e) / 2 - (W[i].s + W[i].e) / 2); if (g < gap) { gap = g; best = k; } }
    if (best >= 0 && gap < 1.5) { owner[best] = i; used.add(i); } else lost++;
  }
  // words keep their order: a note whose word comes before the previous note's goes with the previous note's word
  for (let k = 1; k < out.length; k++) if (owner[k] >= 0 && owner[k - 1] >= 0 && owner[k] < owner[k - 1]) owner[k] = owner[k - 1];
  for (let k = 0; k < out.length;) {
    if (owner[k] < 0) { k++; continue; }
    let j = k; while (j < out.length && owner[j] === owner[k]) j++;
    const syl = sylsOf(W[owner[k]].w, o);
    for (let q = k; q < j; q++) out[q].lyric = q === k ? W[owner[k]].w : q - k < syl.length ? '+' : '-';
    k = j;
  }
  out.lost = lost;
  return out;
}

export function inOrder(notes, words, o) {
  const out = notes.map(n => Object.assign({}, n, { lyric: '' })), units = [];
  for (const w of words || []) { const syl = sylsOf(w.w, o); syl.forEach((p, i) => units.push(i ? '+' : w.w)); }
  for (let k = 0; k < out.length && k < units.length; k++) out[k].lyric = units[k];
  out.lost = Math.max(0, units.length - out.length);
  return out;
}
