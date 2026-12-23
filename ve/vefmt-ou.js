/* Multi Audio Player — the vocal editor's format adapter for the built-in OpenUtau engine (1.1.10):
   window.MAPVocalFormats.openutau, as v129-notes/briefs/editor-contract.md and studio-contract.md say, for the singer
   `openutau` (scorestate.js SINGERS: the plugin host's built-in instrument "OpenUtau Engine", which sings UTAU,
   DiffSinger and ENUNU voicebanks through the OpenUtau installed on this computer — vengine-notes/briefs/ou.md).

   WHAT ITS STATE IS: the OpenUtau project itself — a .ustx's text in UTF-8, no container around it (the host keeps the
   bytes as they are and hands them to its helper program, which lets OpenUtau's own code load and sing them). A .ustx
   is YAML as OpenUtau's writer lays it out (the names below are OpenUtau's own, read from .ustx files and its library):
     name, comment, output_dir, cache_dir, ustx_version, resolution (480), bpm, beat_per_bar, beat_unit,
     expressions { <abbr>: { name, abbr, type (Numerical | Options | Curve), min, max, default_value, … } },
     time_signatures [{ bar_position, beat_per_bar, beat_unit }], tempos [{ position, bpm }],
     tracks [{ singer (the voicebank's id: its folder under OpenUtau's Singers), phonemizer (a class name),
       renderer_settings { renderer (CLASSIC | WORLDLINE-R | ENUNU | DIFFSINGER …), resampler, wavtool }, track_name,
       track_color, mute, solo, volume, pan, track_expressions, voice_color_names }],
     voice_parts [{ duration, name, comment, track_no, position, notes [{ position, duration, tone, lyric,
       pitch { data [{ x, y, shape }], snap_first }, vibrato { length, period, depth, in, out, shift, drift, vol_link },
       phoneme_expressions [{ index, abbr, value }], phoneme_overrides [{ index, phoneme, offset, … }] }],
       curves [{ xs, ys, abbr }] }],
     wave_parts [ … ]
   Time: 480 ticks to a quarter note; a note's position counts from its part's, a curve's xs too.

   WHAT THE MODEL GETS:
   - one VPart for each voice part: 'ou:<its track's number>:<its place among that track's parts>'; named as its track;
   - notes: position, duration, tone, lyric. OpenUtau's own marks: "+" (the word's next syllable) as typed; "+~" and
     "+*" (hold the sound) are the editor's "-"; a lyric with a phonetic hint "la[l a]" is lyric "la" and phon "l a";
     a hint alone "[k a]" is the editor's phoneme word ".k a";
   - vibrato: OpenUtau's sits at the note's END for `length` percent of it, `period` ms a wave, `depth` cents, fading in
     and out over `in` / `out` percent of itself → { depth (semitones), rate (Hz), start (s), fadeIn (s), fadeOut (s) };
     length 0: none (null);
   - note attrs: the numeric expressions set on the note's first phoneme (phoneme_expressions, index 0): velocity,
     volume, attack, decay, gender, breath, lowpass, modulation, alternate, tone shift — and a project's own;
   - pitch: the part's "pitd" curve (cents away from what OpenUtau sings by itself);
   - params: the part's other curves — dynamics, tension, breathiness, voicing, gender, tone shift, and a project's own
     curve expressions (a DiffSinger voice's energy …) — where points are drawn; between two points OpenUtau draws a
     straight line, outside them the expression's default.

   WRITING: the text is patched by its pieces. A note that was read and not changed keeps its lines to the letter; a
   changed one is written again in OpenUtau's layout with everything of its own the model doesn't carry (its pitch
   points, phoneme overrides, the other phonemes' expressions); a curve that says the same keeps its lines. Nothing else
   is touched: the other tracks and parts, the singers, the expressions' table, audio parts, the lines' order.

   ONE INSTANCE HOLDS THE WHOLE PROJECT (once: true — as VOCALOID7): another vocal track is another track of the same
   project (addParts), each track on an output of its own BY ITS PLACE — track 0 on the main output, track k on bus k
   (the host plays them so; a track's output can't be chosen: setBus only agrees with where it is).
   One file for the page and for Node (module.exports: tests/vefmt-ou.test.js). */
(function () {
'use strict';

const G = typeof window !== 'undefined' ? window : null;
const NODE = typeof module === 'object' && module && module.exports && typeof require === 'function';
const need = (name, file) => (G && G[name]) || (NODE ? require(file) : null);

const TPQ = 480, KIND = 'openutau', BUSES = 16, MAX_VOCAL = BUSES + 1; // (a track an output: main + 16)
const LIM = { text: 30 << 20, notes: 100000, cache: 60000 };
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x), list = x => (Array.isArray(x) ? x : []), fin = Number.isFinite;
const num = (v, d) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? +v : NaN; return fin(n) ? n : d; };
const str = v => (v == null ? '' : String(v));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r6 = v => Math.round(v * 1e6) / 1e6;
const clone = x => JSON.parse(JSON.stringify(x));

/* ---- the state's text ---- */
const TE = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, TD = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { ignoreBOM: true }) : null; // (ignoreBOM: a file's byte-order mark is kept, and written back)
function b64dec(s) {
  if (typeof Buffer !== 'undefined' && Buffer.from) { const b = Buffer.from(s, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.length); }
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64enc(u8) {
  const SS = need('MAPScoreState', './scorestate.js');
  if (SS && typeof SS.b64of === 'function') return SS.b64of(u8);
  if (typeof Buffer !== 'undefined' && Buffer.from) return Buffer.from(u8.buffer, u8.byteOffset, u8.length).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const dataOf = state => (typeof state === 'string' ? state : obj(state) && typeof state.data === 'string' ? state.data : null);

/* ---- a small YAML reader and writer: what OpenUtau writes (block maps and lists, a list at its key's indent, flow
   { } and [ ], plain and quoted scalars). A plain number or true / false is that; everything else a string. ---- */
const NUM = /^-?(0|[1-9]\d*)(\.\d+)?$/;
function yScalar(v) {
  v = v.trim();
  if (v === '' || v === '~' || v === 'null') return null;
  if (v[0] === '\'') return v.slice(1, v.length > 1 && v.endsWith('\'') ? -1 : undefined).replace(/''/g, '\'');
  if (v[0] === '"') {
    return v.slice(1, v.length > 1 && v.endsWith('"') ? -1 : undefined).replace(/\\(x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|[^])/g, (m, e) => {
      const c = e[0];
      if (c === 'x' || c === 'u' || c === 'U') { try { return String.fromCodePoint(parseInt(e.slice(1), 16)); } catch (x) { return ''; } }
      return c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c === '0' ? '\0' : c === 'b' ? '\b' : c === 'f' ? '\f' : c === 'e' ? '\x1b' : c === 'a' ? '\x07' : c === 'v' ? '\v' : c === '_' ? '\xa0' : c === 'N' ? '\x85' : e;
    });
  }
  const c = v.search(/\s#/);
  if (c >= 0) v = v.slice(0, c).trimEnd();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (NUM.test(v) && String(+v) === v) return +v; // (only a number that is written back the same: "01", "1.0", "1e3" stay text)
  return v;
}
function yFlow(v) {
  let k = 0;
  const ws = () => { while (k < v.length && /\s/.test(v[k])) k++; };
  const atom = stop => {
    ws();
    if (v[k] === '[' || v[k] === '{') return val();
    if (v[k] === '"' || v[k] === '\'') {
      const q = v[k];
      let j = k + 1;
      while (j < v.length) { if (q === '"' && v[j] === '\\') { j += 2; continue; } if (v[j] === q) { if (q === '\'' && v[j + 1] === q) { j += 2; continue; } break; } j++; }
      const out = yScalar(v.slice(k, j + 1));
      k = j + 1;
      return out;
    }
    let j = k;
    while (j < v.length && !stop.includes(v[j])) j++;
    const out = yScalar(v.slice(k, j));
    k = j;
    return out;
  };
  function val() {
    ws();
    if (v[k] === '[') {
      k++;
      const out = [];
      for (ws(); k < v.length && v[k] !== ']'; ws()) { out.push(atom(',]')); ws(); if (v[k] === ',') k++; }
      k++;
      return out;
    }
    if (v[k] === '{') {
      k++;
      const out = {};
      for (ws(); k < v.length && v[k] !== '}'; ws()) {
        const key = atom(':,}');
        ws();
        if (v[k] === ':') { k++; out[str(key)] = atom(',}'); } else out[str(key)] = null;
        ws();
        if (v[k] === ',') k++;
      }
      k++;
      return out;
    }
    return atom(',]}');
  }
  return val();
}
const yValue = v => (v[0] === '[' || v[0] === '{' ? yFlow(v) : yScalar(v));
function ySplit(t) { // "key: value" → [key, value] | null
  if (t[0] === '"' || t[0] === '\'') {
    const end = t.indexOf(t[0], 1);
    if (end < 0 || t[end + 1] !== ':' || (t[end + 2] && t[end + 2] !== ' ')) return null;
    return [str(yScalar(t.slice(0, end + 1))), t.slice(end + 2).trim()];
  }
  if (t[0] === '[' || t[0] === '{') return null;
  let end = t.indexOf(': ');
  if (end < 0) { if (!t.endsWith(':')) return null; end = t.length - 1; }
  return [t.slice(0, end).trim(), t.slice(end + 1).trim()];
}
/* lines (as they are in the file) → the value they spell */
function yParse(lines) {
  const L = [];
  for (const raw of lines) { if (!raw.trim() || /^\s*#/.test(raw)) continue; const ind = raw.length - raw.trimStart().length; L.push({ ind, s: raw.slice(ind).trimEnd() }); }
  let i = 0;
  const isItem = s => s === '-' || s.startsWith('- ');
  const block = () => (i < L.length ? (isItem(L[i].s) ? seq(L[i].ind) : map(L[i].ind)) : null);
  function seq(ind) {
    const out = [];
    while (i < L.length && L[i].ind === ind && isItem(L[i].s)) {
      const X = L[i], rest = X.s === '-' ? '' : X.s.slice(2).trimStart(), col = ind + (X.s.length - rest.length);
      if (!rest) { i++; out.push(i < L.length && L[i].ind > ind ? block() : null); continue; }
      if (isItem(rest) || (rest[0] !== '{' && rest[0] !== '[' && ySplit(rest))) { L[i] = { ind: col, s: rest }; out.push(block()); continue; }
      i++;
      out.push(yValue(rest));
    }
    return out;
  }
  function map(ind) {
    const out = {};
    while (i < L.length && L[i].ind === ind && !isItem(L[i].s)) {
      const kv = ySplit(L[i].s);
      i++;
      if (!kv) continue;
      const [k, v] = kv;
      if (v === '') { const n = L[i]; out[k] = n && (n.ind > ind || (n.ind === ind && isItem(n.s))) ? block() : null; }
      else if (/^[|>][-+]?\d*$/.test(v)) { const parts = []; while (i < L.length && L[i].ind > ind) parts.push(L[i++].s); out[k] = parts.join(v[0] === '|' ? '\n' : ' '); }
      else out[k] = yValue(v);
    }
    return out;
  }
  try { return block(); } catch (e) { return null; }
}
/* a string as YAML: plain where that is surely plain, else in double quotes (JSON's escapes are YAML's). In a block a
   plain word may hold brackets and commas after its first letter ("read[r iy d]", as OpenUtau writes a phonetic hint);
   inside { } or [ ] (flow) it may not. */
const PLAIN_BLOCK = /^[A-Za-z_\u00a1-\ud7ff\uf900-\ufdcf\uff01-\uffdc+][A-Za-z0-9_ \u00a1-\ud7ff\uf900-\ufdcf\uff01-\uffdc+~*.\/()\[\]{},!?=^$;<>@%&-]*$/;
const PLAIN = /^[A-Za-z_\u00a1-\ud7ff\uf900-\ufdcf\uff01-\uffdc+][A-Za-z0-9_ \u00a1-\ud7ff\uf900-\ufdcf\uff01-\uffdc+~*.\/()-]*$/;
function yStr(s, flow) {
  s = String(s);
  return (flow ? PLAIN : PLAIN_BLOCK).test(s) && !/\s$/.test(s) && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(s) ? s : JSON.stringify(s);
}
const yKey = k => (/^[A-Za-z_][\w-]*$/.test(k) ? k : yStr(k));
const yAtom = (v, flow) => (v == null ? '' : typeof v === 'number' ? (fin(v) ? String(v) : '0') : typeof v === 'boolean' ? String(v) : yStr(v, flow));
const isAtom = v => v == null || typeof v !== 'object';
const yFlowOf = v => (Array.isArray(v) ? '[' + v.map(yFlowOf).join(', ') + ']' : obj(v) ? '{' + Object.keys(v).map(k => yKey(k) + ': ' + yFlowOf(v[k])).join(', ') + '}' : yAtom(v, true));
const FLOW_KEYS = new Set(['vibrato']); // (what OpenUtau's writer puts on one line; the items of a list of plain maps too)
/* a map as block lines at `ind` spaces, in OpenUtau's layout */
function yEmit(o, ind) {
  const pad = ' '.repeat(ind), out = [];
  for (const k of Object.keys(o)) {
    const v = o[k], key = pad + yKey(k) + ':';
    if (isAtom(v)) out.push(v == null ? key : key + ' ' + yAtom(v));
    else if (Array.isArray(v)) {
      if (!v.length) out.push(key + ' []');
      else if (v.every(x => typeof x === 'number')) out.push(key + ' ' + yFlowOf(v));
      else {
        out.push(key);
        for (const x of v) {
          if (isAtom(x)) out.push(pad + '- ' + yAtom(x));
          else if (Array.isArray(x) || Object.values(x).every(isAtom)) out.push(pad + '- ' + yFlowOf(x));
          else { const sub = yEmit(x, ind + 2); sub[0] = pad + '- ' + sub[0].slice(ind + 2); out.push(...sub); }
        }
      }
    } else if (!Object.keys(v).length) out.push(key + ' {}');
    else if (FLOW_KEYS.has(k) && Object.values(v).every(isAtom)) out.push(key + ' ' + yFlowOf(v));
    else out.push(key, ...yEmit(v, ind + 2));
  }
  return out;
}

/* ---- the project as its pieces: the lines before the first key, then a section for each key at a line's start. Never
   changed in place: an edit makes new lists (the last few states read share theirs). ---- */
function parseDoc(text) {
  if (typeof text !== 'string' || !text || text.length > LIM.text) return null;
  const bom = text.charCodeAt(0) === 0xfeff;
  if (bom) text = text.slice(1);
  const nl = /\r\n/.test(text) ? '\r\n' : '\n', lines = text.split(/\r?\n/), tail = lines.length > 1 && lines[lines.length - 1] === '';
  if (tail) lines.pop();
  const pre = [], secs = [];
  for (const l of lines) {
    const m = /^([A-Za-z_][\w-]*)[ \t]*:/.exec(l);
    if (m) secs.push({ key: m[1], lines: [l] }); else if (secs.length) secs[secs.length - 1].lines.push(l); else pre.push(l);
  }
  if (!secs.some(s => s.key === 'voice_parts') || !secs.some(s => s.key === 'ustx_version' || s.key === 'tracks')) return null;
  return { bom, nl, tail, pre, secs };
}
const textOfDoc = O => (O.bom ? '\ufeff' : '') + O.pre.concat(...O.secs.map(s => s.lines)).join(O.nl) + (O.tail ? O.nl : '');
const DOCS = []; // (the last few states opened, by their very text)
function open(state) {
  const d = dataOf(state);
  if (!d) return null;
  for (let i = 0; i < DOCS.length; i++) if (DOCS[i].d === d) { const m = DOCS[i]; if (i) { DOCS.splice(i, 1); DOCS.unshift(m); } return m.O; }
  let O = null;
  try { O = parseDoc(TD.decode(b64dec(d))); } catch (e) { O = null; }
  if (O) { DOCS.unshift({ d, O }); if (DOCS.length > 4) DOCS.pop(); }
  return O;
}
function packed(state, O) {
  const d = b64enc(TE.encode(textOfDoc(O)));
  DOCS.unshift({ d, O }); if (DOCS.length > 4) DOCS.pop();
  const keep = obj(state) ? state : { data: state, ara: null };
  return Object.assign({}, keep, { data: d, ara: keep.ara || null });
}
const same = state => { const keep = obj(state) ? state : { data: state, ara: null }; return Object.assign({}, keep); };
const sec = (O, key) => O.secs.find(s => s.key === key) || null;
/* O with a section's lines set (null: taken out); one it has not: put in before `before` (a key), else at the end */
function withSec(O, key, lines, before) {
  const at = O.secs.findIndex(s => s.key === key), secs = O.secs.slice();
  if (at >= 0) { if (lines) secs[at] = { key, lines }; else secs.splice(at, 1); }
  else if (lines) { const b = before ? secs.findIndex(s => s.key === before) : -1; secs.splice(b >= 0 ? b : secs.length, 0, { key, lines }); }
  return Object.assign({}, O, { secs });
}
const secVal = (O, key) => { const s = sec(O, key); if (!s) return null; const v = s.lines[0].slice(s.lines[0].indexOf(':') + 1).trim(); return s.lines.length === 1 || v ? yValue(v || '~') : yParse(s.lines.slice(1)); };
/* a list section's items, each its lines (the first starts with "- ") */
function itemsOf(s) {
  const out = [];
  if (!s) return out;
  for (let i = 1; i < s.lines.length; i++) { const l = s.lines[i]; if (l === '-' || l.startsWith('- ')) out.push([l]); else if (out.length) out[out.length - 1].push(l); }
  return out;
}
const listSec = (key, items) => (items.length ? [key + ':'].concat(...items) : [key + ': []']);
/* an item's keys, each with its lines (the first line read as if it were indented like the rest) */
function subsOf(item) {
  const out = [];
  item.forEach((l, i) => {
    const t = i === 0 ? '  ' + l.slice(2) : l, m = /^  ([A-Za-z_][\w-]*)[ \t]*:/.exec(t);
    if (m) out.push({ key: m[1], lines: [t] }); else if (out.length) out[out.length - 1].lines.push(t);
  });
  return out;
}
function itemOf(subs) {
  const lines = [].concat(...subs.map(s => s.lines));
  if (lines.length) lines[0] = '- ' + lines[0].slice(2);
  return lines;
}
const sub = (subs, key) => subs.find(s => s.key === key) || null;
const subVal = (subs, key) => { const s = sub(subs, key); if (!s) return null; const v = s.lines[0].slice(s.lines[0].indexOf(':') + 1).trim(); return v ? yValue(v) : s.lines.length > 1 ? yParse(s.lines.slice(1)) : null; };
function withSub(subs, key, lines, after) { // (null: taken out; a new one goes after the key `after`, else at the end)
  const at = subs.findIndex(s => s.key === key), out = subs.slice();
  if (at >= 0) { if (lines) out[at] = { key, lines }; else out.splice(at, 1); }
  else if (lines) { const a = after ? out.findIndex(s => s.key === after) : -1; out.splice(a >= 0 ? a + 1 : out.length, 0, { key, lines }); }
  return out;
}
const subLine = (key, v) => ['  ' + key + ':' + (v == null ? '' : ' ' + yAtom(v))];
/* the chunks of a part's notes / curves (each starts "  - ") */
function chunksOf(s) {
  const out = [];
  if (!s) return out;
  for (let i = 1; i < s.lines.length; i++) { const l = s.lines[i]; if (l.startsWith('  - ') || l === '  -') out.push([l]); else if (out.length) out[out.length - 1].push(l); }
  return out;
}
const chunkSub = (key, chunks) => (chunks.length ? ['  ' + key + ':'].concat(...chunks) : ['  ' + key + ': []']);
/* a chunk's own value, read once for its very lines (most chunks of a project stay the same from edit to edit) */
const CHUNKS = new Map();
function chunkVal(chunk) {
  const k = chunk.join('\n');
  let v = CHUNKS.get(k);
  if (v !== undefined) return v;
  v = yParse(['    ' + chunk[0].slice(4)].concat(chunk.slice(1)));
  v = obj(v) ? v : null;
  if (CHUNKS.size >= LIM.cache) CHUNKS.clear();
  CHUNKS.set(k, v);
  return v; // (READ ONLY: shared)
}
function chunkOf(o) { const lines = yEmit(o, 4); if (lines.length) lines[0] = '  - ' + lines[0].slice(4); return lines; }

/* ---- the song's time ---- */
function songOf(O) {
  const res = num(secVal(O, 'resolution'), TPQ) > 0 ? num(secVal(O, 'resolution'), TPQ) : TPQ;
  let tempo = list(secVal(O, 'tempos')).filter(obj).map(t => ({ tick: Math.max(0, Math.round(num(t.position, 0))), bpm: num(t.bpm, 0) })).filter(t => t.bpm > 0).sort((a, b) => a.tick - b.tick);
  if (!tempo.length) tempo = [{ tick: 0, bpm: num(secVal(O, 'bpm'), 120) > 0 ? num(secVal(O, 'bpm'), 120) : 120 }];
  if (tempo[0].tick > 0) tempo.unshift({ tick: 0, bpm: tempo[0].bpm });
  let meter = list(secVal(O, 'time_signatures')).filter(obj).map(m => ({ bar: Math.round(num(m.bar_position, -1)), num: num(m.beat_per_bar, 0), den: num(m.beat_unit, 0) })).filter(m => m.bar >= 0 && m.num > 0 && m.den > 0).sort((a, b) => a.bar - b.bar);
  if (!meter.length) meter = [{ bar: 0, num: num(secVal(O, 'beat_per_bar'), 4) > 0 ? num(secVal(O, 'beat_per_bar'), 4) : 4, den: num(secVal(O, 'beat_unit'), 4) > 0 ? num(secVal(O, 'beat_unit'), 4) : 4 }];
  if (meter[0].bar > 0) meter.unshift({ bar: 0, num: meter[0].num, den: meter[0].den });
  return { tpq: res, tempo, meter };
}
function secOf(song, tick) {
  let s = 0;
  const T = song.tempo;
  for (let i = 0; i < T.length; i++) { const to = Math.min(tick, i + 1 < T.length ? T[i + 1].tick : tick); if (to > T[i].tick) s += (to - T[i].tick) * 60 / T[i].bpm / song.tpq; }
  return s;
}
function barEnd(song, tick) { // the end of the bar `tick` ends in
  let at = 0, k = 0, bar = 0;
  for (;;) {
    while (k + 1 < song.meter.length && song.meter[k + 1].bar <= bar) k++;
    const len = Math.max(1, Math.round(song.tpq * 4 * song.meter[k].num / song.meter[k].den));
    const next = k + 1 < song.meter.length ? song.meter[k + 1].bar : Infinity;
    if (next === Infinity) return at + Math.max(1, Math.ceil((tick - at) / len)) * len;
    if (tick <= at + len) return at + len;
    at += len; bar++;
  }
}

/* ---- OpenUtau's expressions: what it has by itself (its own table: name, abbr, least, most, default), then whatever
   the project's own `expressions` add. Curves are the editor's lanes; numbers are a note's own values. ---- */
const CURVES = [
  { id: 'dyn', label: 'Dynamics', min: -240, max: 120, def: 0, unit: '', step: 1, common: 'loudness' },
  { id: 'tenc', label: 'Tension', min: -100, max: 100, def: 0, unit: '', step: 1, common: 'tension' },
  { id: 'brec', label: 'Breathiness', min: -100, max: 100, def: 0, unit: '', step: 1, common: 'breathiness' },
  { id: 'voic', label: 'Voicing', min: 0, max: 100, def: 100, unit: '', step: 1, common: 'voicing' },
  { id: 'genc', label: 'Gender', min: -100, max: 100, def: 0, unit: '', step: 1, common: 'gender' },
  { id: 'shfc', label: 'Tone shift', min: -1200, max: 1200, def: 0, unit: 'cents', step: 1, common: 'tone' },
];
const PITD = { id: 'pitd', min: -1200, max: 1200, def: 0 };
const NOTE_EXPS = [
  { id: 'vel', label: 'Velocity (VEL)', min: 0, max: 200, def: 100, step: 1, common: 'consonant' }, // (UTAU's velocity: how fast the consonant goes by)
  { id: 'vol', label: 'Volume (VOL)', min: 0, max: 200, def: 100, step: 1 },
  { id: 'atk', label: 'Attack (ATK)', min: 0, max: 200, def: 100, step: 1 },
  { id: 'dec', label: 'Decay (DEC)', min: 0, max: 100, def: 0, step: 1 },
  { id: 'gen', label: 'Gender (GEN)', min: -100, max: 100, def: 0, step: 1 },
  { id: 'bre', label: 'Breath (BRE)', min: 0, max: 100, def: 0, step: 1 },
  { id: 'lpf', label: 'Lowpass (LPF)', min: 0, max: 100, def: 0, step: 1 },
  { id: 'mod', label: 'Modulation (MOD)', min: 0, max: 100, def: 0, step: 1 },
  { id: 'alt', label: 'Alternate (ALT)', min: 0, max: 16, def: 0, step: 1 },
  { id: 'shft', label: 'Tone shift (SHFT)', min: -36, max: 36, def: 0, step: 1, unit: 'semitones' },
];
const COMMON = Object.freeze({ loudness: 'dyn', tension: 'tenc', breathiness: 'brec', voicing: 'voic', gender: 'genc', tone: 'shfc' });
const cap1 = s => { s = str(s).replace(/\s*\(curve\)\s*$/i, '').trim(); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
/* the project's own table → { curves: [def], notes: [def] } (what OpenUtau has by itself first, in the panels' order) */
function expsOf(O) {
  const T = secVal(O, 'expressions'), curves = CURVES.map(d => Object.assign({}, d)), notes = NOTE_EXPS.map(d => Object.assign({}, d));
  if (obj(T)) for (const k of Object.keys(T)) {
    const e = T[k];
    if (!obj(e)) continue;
    const id = str(e.abbr || k).trim(), type = str(e.type), min = num(e.min, NaN), max = num(e.max, NaN), def = num(e.default_value, NaN);
    if (!/^[A-Za-z][\w]{0,15}$/.test(id) || id === 'pitd' || !(max > min) || !fin(def)) continue;
    const L = type === 'Curve' ? curves : type === 'Numerical' ? notes : null;
    if (!L || L.some(d => d.id === id)) continue; // (OpenUtau's own keep their ranges here: they are its program's, not a project's)
    L.push({ id, label: cap1(e.name) || id, min, max, def: clamp(def, min, max), unit: '', step: 1 });
  }
  return { curves, notes, tab: obj(T) ? T : null, O, need: new Set() }; // ((tlq-params) the table itself, the project, and the curves a write must name in it: expsFor, regExps)
}
const paramDefOf = d => Object.assign({ id: d.id, label: d.label, min: d.min, max: d.max, def: d.def, unit: d.unit || '', step: d.step }, d.common ? { common: d.common } : {}, { section: 'Parameters' });
const attrDefOf = d => Object.assign({ id: d.id, label: d.label, min: d.min, max: d.max, def: d.def, unit: d.unit || '', step: d.step }, d.common ? { common: d.common } : {}, d.kind ? { kind: d.kind, choices: list(d.choices).map(c => Object.assign({}, c)) } : {}, { section: d.section || 'Note' }); // ((tlq-params) a choice's kind and choices; a def's own section)

/* ((tlq-params) WHAT OPENUTAU HAS BESIDES, each where it counts (a part's own list: expsFor(X, its track's number)):
   - an UTAU track's further note values: normalize, modulation plus (OpenUtau's "mod+": the id here is modp), and its
     choices: resampler engine, direct. Shown where the project's table names them, or the table is not OpenUtau's own
     writing (a project this app made has none: OpenUtau fills its table in when it opens the project);
   - voice color (any track whose voicebank has two colors or more: the track's voice_color_names; the value is the
     color's place in that list) and a project's own Options expressions: choices;
   - a DiffSinger track's own curves: velocity, energy, pitch expressiveness. A curve written is named in the project's
     `expressions` too where it is not (regExps): OpenUtau reads no curve its table does not know;
   - api.full = true (OFF by default: tests/vefmt-ou.test.js and tests/webpipe.test.js hold the lists as they were): a
     note's vibrato phase shift, pitch drift and volume link, its first sound's start, preutterance and overlap changes
     (phoneme_overrides, index 0), and a track's resampler, wavtool and own default note values (track_expressions).
   A value of these is only written for a part whose own noteAttrDefs show it (a part read before is never emptied). */
let FULL = false;
const NOTE_EXPS_UTAU = [
  { id: 'norm', name: 'normalize', label: 'Normalize (NORM)', min: 0, max: 100, def: 86, step: 1, tlq: 1 },
  { id: 'modp', abbr: 'mod+', name: 'modulation plus', label: 'Modulation plus (MOD+)', min: 0, max: 100, def: 0, step: 1, tlq: 1 },
];
const DS_CURVES = [
  { id: 'velc', name: 'velocity (curve)', label: 'Velocity', min: 0, max: 200, def: 100, unit: '', step: 1, tlq: 1 },
  { id: 'ene', name: 'energy (curve)', label: 'Energy', min: -100, max: 100, def: 0, unit: '', step: 1, tlq: 1 },
  { id: 'pexp', name: 'pitch expressiveness (curve)', label: 'Pitch expressiveness', min: 0, max: 100, def: 100, unit: '', step: 1, tlq: 1 },
];
const NOTE_PROPS = [
  { id: 'vibShift', at: 'vib', key: 'shift', label: 'Vibrato phase shift', min: 0, max: 100, def: 0, unit: '%', step: 1, section: 'Vibrato', tlq: 1 },
  { id: 'vibDrift', at: 'vib', key: 'drift', label: 'Vibrato pitch drift', min: -100, max: 100, def: 0, unit: '%', step: 1, section: 'Vibrato', tlq: 1 },
  { id: 'vibVolLink', at: 'vib', key: 'vol_link', label: 'Vibrato volume link', min: -100, max: 100, def: 0, unit: '%', step: 1, section: 'Vibrato', tlq: 1 },
  { id: 'phOffset', at: 'ph', key: 'offset', whole: 1, label: 'First sound start', min: -480, max: 480, def: 0, unit: 'ticks', step: 1, section: 'Phoneme', tlq: 1 },
  { id: 'phPreutter', at: 'ph', key: 'preutter_delta', label: 'Preutterance change', min: -500, max: 500, def: 0, unit: 'ms', step: 1, section: 'Phoneme', tlq: 1 },
  { id: 'phOverlap', at: 'ph', key: 'overlap_delta', label: 'Overlap change', min: -500, max: 500, def: 0, unit: 'ms', step: 1, section: 'Phoneme', tlq: 1 },
];
const EXP_FLAGS = { gen: 'g', bre: 'B', lpf: 'H', norm: 'P' }; // (the resampler flag each of OpenUtau's own is)
/* X (the project's: expsOf) → the same for the part of track tn: its kind's own curves and note values added */
function expsFor(X, tn) {
  if (!X || !X.O || X.type) return X;
  if (!X.by) X.by = new Map();
  const ck = tn + (FULL ? 'f' : '');
  if (X.by.has(ck)) return X.by.get(ck);
  if (!X.tracks) X.tracks = itemsOf(sec(X.O, 'tracks'));
  const T = trackSubs(X, tn), rs = subVal(T, 'renderer_settings'), type = typeOfRenderer(obj(rs) ? rs.renderer : '', subVal(T, 'phonemizer'));
  const tab = X.tab, ours = !tab || !obj(tab.dyn), ent = k => (tab && obj(tab[k]) ? tab[k] : null), curves = X.curves.slice(), notes = X.notes.slice();
  if (type === 'diffsinger') for (const d of DS_CURVES) if (!curves.some(c => c.id === d.id)) curves.push(Object.assign({}, d));
  if (type === 'utau') for (const d of NOTE_EXPS_UTAU) {
    const at = notes.findIndex(x => x.id === d.id);
    if (at >= 0) notes[at] = Object.assign({}, notes[at], { label: d.label }); else if (ours || ent(d.abbr || d.id)) notes.push(Object.assign({}, d));
  }
  const opt = (id, label, opts, def) => {
    opts = list(opts).map(str);
    if (opts.length < 2 || notes.some(x => x.id === id)) return;
    notes.push({ id, label, kind: 'choice', min: 0, max: opts.length - 1, def: clamp(Math.round(num(def, 0)), 0, opts.length - 1), step: 1, choices: opts.map((o, i) => ({ value: i, label: o.trim() || 'Default' })), tlq: 1 });
  };
  opt('clr', 'Voice color (CLR)', subVal(T, 'voice_color_names'), 0);
  if (type === 'utau') {
    const e = ent('eng'), d = ent('dir');
    if (e || ours) opt('eng', 'Resampler engine (ENG)', e ? e.options : ['', 'worldline'], e ? e.default_value : 0);
    if (d || ours) opt('dir', 'Direct (DIR)', d ? d.options : ['off', 'on'], d ? d.default_value : 0);
  }
  if (tab) for (const k of Object.keys(tab)) {
    const e = tab[k], id = obj(e) ? str(e.abbr || k).trim() : '';
    if (!id || str(e.type) !== 'Options' || ['clr', 'eng', 'dir'].includes(id) || !/^[A-Za-z][\w]{0,15}$/.test(id)) continue;
    opt(id, cap1(e.name) || id, e.options, e.default_value);
  }
  if (FULL) for (const d of NOTE_PROPS) if (!notes.some(x => x.id === d.id)) notes.push(Object.assign({}, d));
  const out = { curves, notes, tab, O: X.O, need: X.need, type, T };
  X.by.set(ck, out);
  return out;
}
const propOf = (X, id) => { const d = X.notes.find(x => x.id === id); return d && d.at ? d : null; };
/* a note's value as the model says it (a vibrato's or a first sound's own at 0 is none: the file keeps no 0) */
const attrOf = (X, attrs, id) => (fin(attrs[id]) && !(attrs[id] === 0 && propOf(X, id)) ? attrs[id] : undefined);
/* the file's note n → the model's note with the values noteIn does not read (ids: what the part shows) */
function noteMore(note, n, X, ids) {
  for (const d of X.notes) {
    if (!d.tlq || !ids.has(d.id)) continue;
    let v = 0;
    if (d.abbr) { const e = list(n.phoneme_expressions).find(x => obj(x) && num(x.index, 0) === 0 && str(x.abbr) === d.abbr); if (e && fin(num(e.value, NaN))) note.attrs[d.id] = num(e.value, 0); }
    else if (d.at === 'vib') v = obj(n.vibrato) ? num(n.vibrato[d.key], 0) : 0;
    else if (d.at === 'ph') { const o = list(n.phoneme_overrides).find(x => obj(x) && num(x.index, 0) === 0); v = o ? num(o[d.key], 0) : 0; }
    if (v) note.attrs[d.id] = v;
  }
  return note;
}
/* the note n (the caller's own copy) with those values of its vibrato and of its first sound as attrs says */
function propsOut(n, ids, attrs, X) {
  for (const id of ids) {
    const d = propOf(X, id);
    if (!d) continue;
    let v = fin(attrs[id]) ? clamp(Math.round(attrs[id] * 1000) / 1000, d.min, d.max) : 0;
    if (d.whole) v = Math.round(v);
    if (d.at === 'vib') { n.vibrato = Object.assign({}, VIB0, obj(n.vibrato) ? n.vibrato : null); n.vibrato[d.key] = v; continue; }
    let L = list(n.phoneme_overrides).filter(obj).map(o => Object.assign({}, o)), o = L.find(x => num(x.index, 0) === 0);
    if (v) { if (!o) { o = { index: 0 }; L.unshift(o); } o[d.key] = v; }
    else if (o) { delete o[d.key]; if (Object.keys(o).every(k => k === 'index')) L = L.filter(x => x !== o); }
    n.phoneme_overrides = L;
  }
}
/* O with the curves a write drew (X.need) named in the project's `expressions`, where the table has them not */
function regExps(O, X) {
  const want = X && X.need ? DS_CURVES.filter(d => X.need.has(d.id) && !(X.tab && obj(X.tab[d.id]))) : [];
  if (!want.length) return O;
  const s = sec(O, 'expressions'), lines = s && s.lines.length > 1 ? s.lines.slice() : ['expressions:'];
  while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
  for (const d of want) lines.push('  ' + d.id + ':', '    name: ' + d.name, '    abbr: ' + d.id, '    type: Curve', '    min: ' + d.min, '    max: ' + d.max, '    default_value: ' + d.def, '    is_flag: false', '    flag: \'\'');
  return withSec(O, 'expressions', lines, 'time_signatures');
}

/* ---- lyrics: OpenUtau's own marks ↔ the editor's ---- */
const HINT = /^([^]*?)\[([^\]]*)\]\s*$/;
function lyricIn(raw) { // the file's lyric → { lyric, phon }
  const s = str(raw), m = HINT.exec(s);
  if (m) { const t = m[1].trim(), h = m[2].trim(); return t ? { lyric: t, phon: h } : { lyric: h ? '.' + h : '', phon: '' }; }
  if (s === '+~' || s === '+*') return { lyric: '-', phon: '' };
  return { lyric: s, phon: '' };
}
const BLANK = 'a'; // (the word OpenUtau gives a new note)
function lyricOut(lyric, phon) { // the editor's → the file's
  const l = str(lyric).trim(), p = str(phon).trim();
  if (l === '-') return '+~';
  if (l.length > 1 && l[0] === '.') return '[' + l.slice(1).trim() + ']';
  if (!l) return p ? '[' + p + ']' : BLANK;
  return p ? l + '[' + p + ']' : l;
}

/* ---- a note: the file's → the model's (what read gives, and what write holds an edited note against) ---- */
const VIB0 = { length: 0, period: 175, depth: 25, in: 10, out: 10, shift: 0, drift: 0, vol_link: 0 };
function vibIn(V, sec) {
  if (!obj(V) || !(num(V.length, 0) > 0) || !(sec > 0)) return null;
  const len = clamp(num(V.length, 0), 0, 100) / 100 * sec, period = num(V.period, 175) > 0 ? num(V.period, 175) : 175;
  return { depth: r6(num(V.depth, 25) / 100), rate: r6(1000 / period), start: r6(sec - len), fadeIn: r6(len * clamp(num(V.in, 0), 0, 100) / 100), fadeOut: r6(len * clamp(num(V.out, 0), 0, 100) / 100) };
}
function vibOut(V, vib, sec) { // → the vibrato the note keeps (its own shift, drift and volume link stay)
  const out = Object.assign({}, VIB0, obj(V) ? V : null);
  if (!obj(vib) || !(sec > 0)) { out.length = 0; return out; }
  const len = clamp(sec - num(vib.start, 0), 0, sec), r4 = v => Math.round(v * 1e4) / 1e4;
  out.length = r4(clamp(len / sec * 100, 0, 100));
  if (num(vib.rate, 0) > 0) out.period = r4(clamp(1000 / vib.rate, 5, 500));
  if (fin(vib.depth)) out.depth = r4(clamp(vib.depth * 100, 5, 200));
  if (len > 0) {
    let a = clamp(num(vib.fadeIn, 0) / len * 100, 0, 100), b = clamp(num(vib.fadeOut, 0) / len * 100, 0, 100);
    if (a + b > 100) { const k = 100 / (a + b); a *= k; b *= k; } // (OpenUtau: the two fades never overlap)
    out.in = r4(a); out.out = r4(b);
  }
  return out;
}
function noteIn(n, i, pos, song, ids) {
  const on = pos + Math.round(num(n.position, 0)), dur = Math.round(num(n.duration, 0)), L = lyricIn(n.lyric), attrs = {};
  for (const e of list(n.phoneme_expressions)) if (obj(e) && num(e.index, 0) === 0 && ids.has(str(e.abbr)) && fin(num(e.value, NaN)) && !(str(e.abbr) in attrs)) attrs[str(e.abbr)] = num(e.value, 0);
  return { id: 'u' + i, on, dur, key: Math.round(num(n.tone, 60)), lyric: L.lyric, phon: L.phon, vib: vibIn(n.vibrato, secOf(song, on + dur) - secOf(song, on)), attrs, src: { i } };
}
const sameVib = (a, b) => (!a && !b) || (!!a && !!b && ['depth', 'rate', 'start', 'fadeIn', 'fadeOut'].every(k => Math.abs(num(a[k], 0) - num(b[k], 0)) < 1e-5));

/* ---- curves: the file's xs / ys (ticks from the part's start) ↔ the model's [[tick, value | null]] ---- */
const curveIn = (c, pos) => { const xs = list(c.xs), ys = list(c.ys), out = []; for (let i = 0; i < xs.length && i < ys.length; i++) { const x = num(xs[i], NaN), y = num(ys[i], NaN); if (fin(x) && fin(y)) out.push([pos + Math.round(x), y]); } return out; };
/* the model's points → { xs, ys }: in time, whole numbers inside the expression's range, one value a tick; a break (a
   point with no value: nothing drawn from there on) is the expression's default from there until the next point */
function curveOut(pts, pos, d) {
  const P = list(pts).filter(q => Array.isArray(q) && fin(q[0])).map(q => [Math.round(q[0]) - pos, q[1] === null || !fin(q[1]) ? null : clamp(Math.round(q[1]), d.min, d.max)]).sort((a, b) => a[0] - b[0]);
  const xs = [], ys = [], put = (x, y) => { if (xs.length && xs[xs.length - 1] === x) ys[ys.length - 1] = y; else if (!xs.length || x > xs[xs.length - 1]) { xs.push(x); ys.push(y); } };
  for (let i = 0; i < P.length; i++) {
    const [x, y] = P[i];
    if (y !== null) { if (i > 0 && P[i - 1][1] === null && xs.length && x - 1 > xs[xs.length - 1]) put(x - 1, d.def); put(x, y); }
    else if (xs.length && ys[ys.length - 1] !== d.def) put(x > xs[xs.length - 1] ? x : xs[xs.length - 1] + 1, d.def);
  }
  return { xs, ys };
}

/* ---- the project's tracks and voice parts ---- */
function layout(O) {
  const tracks = itemsOf(sec(O, 'tracks')), parts = itemsOf(sec(O, 'voice_parts')), count = new Map(), out = [];
  parts.forEach((item, at) => {
    const S = subsOf(item), tn = Math.max(0, Math.round(num(subVal(S, 'track_no'), 0))), k = count.get(tn) || 0;
    count.set(tn, k + 1);
    out.push({ key: 'ou:' + tn + ':' + k, tn, k, at, item, S });
  });
  return { tracks, parts: out };
}
const partAt = (Y, key) => Y.parts.find(p => p.key === String(key)) || null;
const trackSubs = (Y, tn) => (Y.tracks[tn] ? subsOf(Y.tracks[tn]) : []);
const busOfTrack = tn => (tn >= 1 && tn <= BUSES ? tn : 0);
function readPart(O, Y, P, song, X) {
  X = expsFor(X, P.tn); // ((tlq-params) the part's own list: its track's kind)
  const S = P.S, pos = Math.max(0, Math.round(num(subVal(S, 'position'), 0))), T = trackSubs(Y, P.tn), ids = new Set(X.notes.map(d => d.id));
  const tname = str(subVal(T, 'track_name')).trim(), pname = str(subVal(S, 'name')).trim();
  const notes = [];
  chunksOf(sub(S, 'notes')).forEach((c, i) => { const n = chunkVal(c); if (n && notes.length < LIM.notes) notes.push(noteMore(noteIn(n, i, pos, song, ids), n, X, ids)); }); // ((tlq-params) noteMore)
  notes.sort((a, b) => a.on - b.on || a.src.i - b.src.i);
  const params = {};
  let pitch = [];
  for (const c of chunksOf(sub(S, 'curves'))) {
    const v = chunkVal(c), id = v ? str(v.abbr) : '';
    if (id === 'pitd') pitch = curveIn(v, pos);
    else if (X.curves.some(d => d.id === id)) { const pts = curveIn(v, pos); if (pts.length) params[id] = pts; }
  }
  const singer = str(subVal(T, 'singer')).trim(), rs = subVal(T, 'renderer_settings');
  return { key: P.key, name: tname || pname || 'Track ' + (P.tn + 1), kind: KIND, tpq: song.tpq, tempo: song.tempo.map(t => ({ tick: t.tick, bpm: t.bpm })), meter: song.meter.map(m => ({ bar: m.bar, num: m.num, den: m.den })),
    notes, pitch, params, paramDefs: X.curves.map(paramDefOf), noteAttrDefs: X.notes.map(attrDefOf),
    extra: { tn: P.tn, k: P.k, bus: busOfTrack(P.tn), pos, dur: Math.max(0, Math.round(num(subVal(S, 'duration'), 0))), singer, renderer: obj(rs) ? str(rs.renderer) : '', part: pname,
      mute: subVal(T, 'mute') === true } };
}
/* read(state) → { parts: [VPart], song } | null. The parts of the last few states are kept (read only) and copied out. */
const READS = [];
function read(state) {
  try {
    const d = dataOf(state);
    if (!d) return null;
    let hit = READS.find(x => x.d === d);
    if (!hit) {
      const O = open(state);
      if (!O) return null;
      const Y = layout(O), song = songOf(O), X = expsOf(O);
      hit = { d, out: { parts: Y.parts.map(P => readPart(O, Y, P, song, X)), song } };
      READS.unshift(hit); if (READS.length > 3) READS.pop();
    }
    return clone(hit.out);
  } catch (e) { return null; }
}

/* ---- write(state, parts) → the state with those parts' notes, pitch and parameters as the model says; nothing else.
   The state itself (the same text) when nothing differs; null: no such part, or it could not. ---- */
const newNote = () => ({ position: 0, duration: TPQ, tone: 60, lyric: BLANK, pitch: { data: [{ x: -40, y: 0, shape: 'io' }, { x: 40, y: 0, shape: 'io' }], snap_first: true }, vibrato: Object.assign({}, VIB0), phoneme_expressions: [], phoneme_overrides: [] });
function patchPart(P, part, song, X) {
  let S = P.S;
  X = expsFor(X, P.tn); // ((tlq-params) the part's own list; of the new values only those the part's own defs show)
  const shown = Array.isArray(part.noteAttrDefs) && part.noteAttrDefs.length ? new Set(part.noteAttrDefs.filter(obj).map(d => str(d.id))) : null;
  const pos0 = Math.max(0, Math.round(num(subVal(S, 'position'), 0))), dur0 = Math.max(0, Math.round(num(subVal(S, 'duration'), 0)));
  const ids = new Set(X.notes.filter(d => !d.tlq || !shown || shown.has(d.id)).map(d => d.id)), k = TPQ / (part.tpq > 0 ? part.tpq : TPQ) * (song.tpq / TPQ);
  const tick = v => Math.round(v * k);
  const ns = list(part.notes).filter(n => obj(n) && fin(n.on) && n.dur > 0 && fin(n.key)).map((n, i) => ({ n, i, on: Math.max(0, tick(n.on)), dur: Math.max(1, tick(n.on + n.dur) - tick(n.on)) })).sort((a, b) => a.on - b.on || a.i - b.i);
  if (ns.length > LIM.notes) return null;
  // (the part reaches back to a note before its start, and on to the end of the bar its last note ends in — never shorter)
  let pos = pos0, dur = dur0;
  if (ns.length && ns[0].on < pos) pos = Math.floor(ns[0].on / song.tpq) * song.tpq;
  const end = ns.reduce((m, x) => Math.max(m, x.on + x.dur), 0);
  dur += pos0 - pos;
  if (end > pos + dur) dur = barEnd(song, end) - pos;
  const old = chunksOf(sub(S, 'notes')), out = [];
  let changed = pos !== pos0 || dur !== dur0;
  const used = new Set();
  for (const x of ns) {
    const m = /^u(\d+)$/.exec(str(x.n.id)), i = m ? +m[1] : -1, c0 = i >= 0 && i < old.length && !used.has(i) ? old[i] : null, n0 = c0 ? chunkVal(c0) : null;
    const sec = secOf(song, x.on + x.dur) - secOf(song, x.on), attrs = obj(x.n.attrs) ? x.n.attrs : {};
    if (n0) {
      used.add(i);
      const was = noteMore(noteIn(n0, i, pos0, song, ids), n0, X, ids); // ((tlq-params) noteMore)
      const d = { time: was.on !== x.on || pos !== pos0 || was.dur !== x.dur, key: was.key !== Math.round(x.n.key), word: was.lyric.trim() !== str(x.n.lyric).trim() || was.phon.trim() !== str(x.n.phon).trim(), vib: !sameVib(was.vib, obj(x.n.vib) ? x.n.vib : null),
        attrs: [...ids].filter(id => attrOf(X, attrs, id) !== was.attrs[id]) }; // ((tlq-params) attrOf)
      if (!d.time && !d.key && !d.word && !d.vib && !d.attrs.length) { out.push(c0); continue; }
      const n = clone(n0);
      if (d.time) { n.position = x.on - pos; n.duration = x.dur; }
      if (d.key) n.tone = clamp(Math.round(x.n.key), 0, 127);
      if (d.word) n.lyric = lyricOut(x.n.lyric, x.n.phon);
      if (d.vib) n.vibrato = vibOut(n.vibrato, x.n.vib, sec);
      if (d.attrs.some(id => !propOf(X, id))) n.phoneme_expressions = expsOut(n.phoneme_expressions, d.attrs, attrs, X); // ((tlq-params) the expressions among them …
      propsOut(n, d.attrs, attrs, X); // … and the vibrato's and the first sound's own)
      out.push(chunkOf(n)); changed = true;
    } else {
      const n = newNote();
      n.position = x.on - pos; n.duration = x.dur; n.tone = clamp(Math.round(x.n.key), 0, 127); n.lyric = lyricOut(x.n.lyric, x.n.phon);
      if (obj(x.n.vib)) n.vibrato = vibOut(null, x.n.vib, sec);
      const set = [...ids].filter(id => fin(attrs[id]));
      if (set.some(id => !propOf(X, id))) n.phoneme_expressions = expsOut([], set, attrs, X); // ((tlq-params) as above)
      propsOut(n, set, attrs, X);
      out.push(chunkOf(n)); changed = true;
    }
  }
  if (out.length !== old.length || out.some((c, i) => c !== old[i])) changed = true;
  if (changed) S = withSub(S, 'notes', chunkSub('notes', out), 'position');
  if (pos !== pos0) S = withSub(S, 'position', subLine('position', pos));
  if (dur !== dur0) S = withSub(S, 'duration', subLine('duration', dur), 'position');
  // the curves: the drawn pitch and each parameter the model names (one it does not name stays as it is)
  let curves = chunksOf(sub(S, 'curves')), cChanged = false;
  const idOf = c => { const v = chunkVal(c); return v ? str(v.abbr) : ''; };
  const setCurve = (d, pts) => {
    const at = curves.findIndex(c => idOf(c) === d.id), now = at >= 0 ? curveOut(curveIn(chunkVal(curves[at]), pos0), pos0, { min: -Infinity, max: Infinity, def: d.def }) : { xs: [], ys: [] };
    const want = curveOut(list(pts).map(q => (Array.isArray(q) ? [q[0] * k, q[1]] : q)), pos, d);
    if (pos === pos0 && want.xs.length === now.xs.length && want.xs.every((x, i) => x === now.xs[i] && want.ys[i] === now.ys[i])) return;
    curves = curves.slice(); cChanged = true;
    if (!want.xs.length) { if (at >= 0) curves.splice(at, 1); return; }
    const c = chunkOf({ xs: want.xs, ys: want.ys, abbr: d.id });
    if (d.tlq && X.need) X.need.add(d.id); // ((tlq-params) the project's table must name it: regExps)
    if (at >= 0) curves[at] = c; else curves.push(c);
  };
  if (Array.isArray(part.pitch)) setCurve(PITD, part.pitch);
  if (obj(part.params)) for (const d of X.curves) if (Array.isArray(part.params[d.id])) setCurve(d, part.params[d.id]);
  if (pos !== pos0) { // (the curves the model did not name move with the part's start)
    const named = new Set([PITD.id].concat(X.curves.filter(d => obj(part.params) && Array.isArray(part.params[d.id])).map(d => d.id)));
    curves = curves.map(c => { const v = chunkVal(c); if (!v || named.has(str(v.abbr)) || !Array.isArray(v.xs)) return c; cChanged = true; return chunkOf(Object.assign({}, v, { xs: v.xs.map(x => num(x, 0) + pos0 - pos) })); });
  }
  if (cChanged) S = withSub(S, 'curves', chunkSub('curves', curves), 'notes');
  return changed || cChanged ? itemOf(S) : P.item;
}
/* a note's expressions with the first phoneme's values of `ids` as attrs says (one it does not say: out) */
function expsOut(was, ids, attrs, X) {
  let out = list(was).filter(obj).map(e => Object.assign({}, e));
  for (const id of ids) {
    const d = X.notes.find(x => x.id === id), v = fin(attrs[id]) && d ? clamp(Math.round(attrs[id] * 1000) / 1000, d.min, d.max) : null, ab = (d && d.abbr) || id; // ((tlq-params) ab: OpenUtau's own name where the id is another (mod+))
    if (d && d.at) continue; // ((tlq-params) no expression: propsOut)
    out = out.filter(e => !(num(e.index, 0) === 0 && str(e.abbr) === ab));
    if (v !== null) out.push({ index: 0, abbr: ab, value: v });
  }
  return out;
}
function write(state, parts) {
  try {
    const O = open(state);
    if (!O) return null;
    const Y = layout(O), song = songOf(O), X = expsOf(O), items = Y.parts.map(p => p.item);
    let changed = false;
    for (const part of list(parts)) {
      if (!obj(part)) continue;
      const P = partAt(Y, part.key);
      if (!P) return null;
      const item = patchPart(P, part, song, X);
      if (!item) return null;
      if (item !== P.item) { items[P.at] = item; changed = true; }
    }
    if (!changed) return same(state);
    return packed(state, regExps(withSec(O, 'voice_parts', listSec('voice_parts', items)), X)); // ((tlq-params) regExps)
  } catch (e) { return null; }
}

/* ======================= the studio: voices, new projects, tracks ======================= */
/* A voice as a track names it. raw (voicecatalog.js makes it; voiceOf hands the same back): { singer (OpenUtau's id of
   the voicebank: its folder under the Singers folder it lies in), type ('utau' | 'diffsinger' | 'enunu' | 'voicevox'),
   phonemizer (the voicebank's own default, where its character.yaml names one) }. What a track gets:
   - phonemizer: the voice's own; else, for a voice of another kind than the track had, that kind's (DiffSinger's and
     ENUNU's own; OpenUtau's default for an UTAU voicebank); else the track's stays;
   - renderer: a DiffSinger / ENUNU voice has one renderer, named; an UTAU voicebank keeps the track's (CLASSIC,
     WORLDLINE-R …) or, new, names none — OpenUtau then takes the one its own settings say. */
const PHONEMIZER = { utau: 'OpenUtau.Core.DefaultPhonemizer', diffsinger: 'OpenUtau.Core.DiffSinger.DiffSingerPhonemizer', enunu: 'OpenUtau.Core.Enunu.EnunuPhonemizer' };
const RENDERER = { diffsinger: 'DIFFSINGER', enunu: 'ENUNU', voicevox: 'VOICEVOX' };
const typeOfRenderer = (r, ph) => { const R = str(r).toUpperCase(); return R === 'DIFFSINGER' ? 'diffsinger' : R === 'ENUNU' ? 'enunu' : R === 'VOICEVOX' ? 'voicevox' : /\.DiffSinger\./.test(str(ph)) ? 'diffsinger' : /\.Enunu\./.test(str(ph)) ? 'enunu' : 'utau'; };
const TYPES = ['utau', 'diffsinger', 'enunu', 'voicevox'];
const slash = s => str(s).replace(/\\/g, '/');
function voiceIn(voice) {
  if (!obj(voice) || (voice.engine && voice.engine !== KIND)) return null;
  const raw = obj(voice.raw) ? voice.raw : {}, singer = str(raw.singer || raw.id || voice.id).trim();
  if (!singer) return null;
  const type = TYPES.includes(str(raw.type).toLowerCase()) ? str(raw.type).toLowerCase() : 'utau';
  return { singer, type, phonemizer: str(raw.phonemizer).trim(), name: str(voice.name || singer) };
}
function trackItem(v, name) {
  const lines = [];
  if (v) {
    lines.push('  singer: ' + yStr(v.singer), '  phonemizer: ' + yStr(v.phonemizer || PHONEMIZER[v.type] || PHONEMIZER.utau));
    if (RENDERER[v.type]) lines.push('  renderer_settings:', '    renderer: ' + RENDERER[v.type]);
  }
  lines.push('  track_name: ' + yStr(name), '  track_color: Blue', '  mute: false', '  solo: false', '  volume: 0', '  pan: 0', '  track_expressions: []', '  voice_color_names:', '  - \'\'');
  lines[0] = '- ' + lines[0].slice(2);
  return lines;
}
const partItem = (name, tn, dur) => ['- duration: ' + Math.max(TPQ, Math.round(dur)), '  name: ' + yStr(name), '  comment: \'\'', '  track_no: ' + tn, '  position: 0', '  notes: []', '  curves: []'];
const UNTITLED = 'Untitled Track';
const nameOf = (s, fb) => str(s).replace(/\s+/g, ' ').trim().slice(0, 80) || fb;
function freeNames(names, taken) {
  const seen = new Set(list(taken).map(t => str(t).trim().toLowerCase()));
  return names.map(n => { let m = n; for (let k = 2; seen.has(m.toLowerCase()); k++) m = n + ' ' + k; seen.add(m.toLowerCase()); return m; });
}
function songIn(song, part) {
  const src = obj(song) && Array.isArray(song.tempo) && song.tempo.length ? song : obj(part) ? part : {}, k = TPQ / (src.tpq > 0 ? src.tpq : TPQ);
  let tempo = list(src.tempo).filter(t => obj(t) && fin(t.tick) && t.tick >= 0 && t.bpm > 0 && fin(t.bpm)).map(t => ({ tick: Math.round(t.tick * k), bpm: r6(t.bpm) })).sort((a, b) => a.tick - b.tick);
  tempo = tempo.filter((t, i) => i === tempo.length - 1 || tempo[i + 1].tick !== t.tick);
  if (!tempo.length) tempo = [{ tick: 0, bpm: 120 }];
  if (tempo[0].tick > 0) tempo.unshift({ tick: 0, bpm: tempo[0].bpm });
  const by = new Map();
  for (const m of list(src.meter)) if (obj(m) && fin(m.bar) && m.bar >= 0 && m.num > 0 && m.den > 0) by.set(Math.round(m.bar), { bar: Math.round(m.bar), num: Math.round(m.num), den: Math.round(m.den) });
  const meter = [...by.keys()].sort((a, b) => a - b).map(b => by.get(b));
  if (!meter.length || meter[0].bar > 0) meter.unshift({ bar: 0, num: meter.length ? meter[0].num : 4, den: meter.length ? meter[0].den : 4 });
  return { tpq: TPQ, tempo, meter, ticks: obj(song) && song.ticks > 0 ? Math.round(song.ticks * (TPQ / (song.tpq > 0 ? song.tpq : TPQ))) : 0 };
}
const timeLines = S => ({ bpm: ['bpm: ' + yAtom(S.tempo[0].bpm)], beat_per_bar: ['beat_per_bar: ' + S.meter[0].num], beat_unit: ['beat_unit: ' + S.meter[0].den],
  time_signatures: ['time_signatures:'].concat(...S.meter.map(m => ['- bar_position: ' + m.bar, '  beat_per_bar: ' + m.num, '  beat_unit: ' + m.den])),
  tempos: ['tempos:'].concat(...S.tempo.map(t => ['- position: ' + t.tick, '  bpm: ' + yAtom(t.bpm)])) });
/* a new project: its head as OpenUtau writes a version 0.6 file (any OpenUtau since then opens it and brings it up to
   its own — scorestate.js's Open in… → OpenUtau writes the same), no track yet */
function newDoc(S, name) {
  const T = timeLines(S), one = (key, v) => ({ key, lines: [key + ': ' + v] });
  return { bom: false, nl: '\n', tail: true, pre: [], secs: [one('name', yStr(name || 'New Project')), one('comment', '\'\''), one('output_dir', 'Vocal'), one('cache_dir', 'UCache'), one('ustx_version', '"0.6"'), one('resolution', String(TPQ)),
    { key: 'bpm', lines: T.bpm }, { key: 'beat_per_bar', lines: T.beat_per_bar }, { key: 'beat_unit', lines: T.beat_unit }, { key: 'time_signatures', lines: T.time_signatures }, { key: 'tempos', lines: T.tempos },
    { key: 'tracks', lines: ['tracks: []'] }, { key: 'voice_parts', lines: ['voice_parts: []'] }, { key: 'wave_parts', lines: ['wave_parts: []'] }] };
}
const stateOfDoc = O => ({ data: b64enc(TE.encode(textOfDoc(O))), ara: null });
/* O with one more track (sung by v, named so) and an empty part on it; → [O, the new part's key] */
function addTrack(O, v, name, dur) {
  const Y = layout(O), tn = Y.tracks.length;
  let N = withSec(O, 'tracks', listSec('tracks', Y.tracks.concat([trackItem(v, name)])), 'voice_parts');
  N = withSec(N, 'voice_parts', listSec('voice_parts', Y.parts.map(p => p.item).concat([partItem(name, tn, dur)])));
  return [N, 'ou:' + tn + ':0'];
}
const roomTicks = S => (S.ticks > 0 ? S.ticks : barEnd(S, TPQ * 4 * 4)); // (the pipe says how long; else 4 bars or so)
/* empty(song, voice[, o]) → a state: a new project with ONE empty track sung by the voice, named o.name ("Untitled
   Track" — never after the voice). A voice that names no OpenUtau voicebank: a track with no singer (silent until one
   is picked). */
function empty(song, voice, o) {
  try {
    const S = songIn(song);
    return stateOfDoc(addTrack(newDoc(S, o && o.project), voiceIn(voice), nameOf(o && o.name, UNTITLED), roomTicks(S))[0]);
  } catch (e) { return null; }
}
/* another singer's parameter value → this one's: as far from its default toward its end as it was there */
function scaled(v, a, b, turn) {
  let t = v >= a.def ? (a.max > a.def ? (v - a.def) / (a.max - a.def) : 0) : (a.def > a.min ? -(a.def - v) / (a.def - a.min) : 0);
  t = clamp(turn ? -t : t, -1, 1);
  return Math.round(clamp(t >= 0 ? b.def + t * (b.max - b.def) : b.def + t * (b.def - b.min), b.min, b.max));
}
/* (UNVERIFIED) OpenUtau's gender up is the deeper voice (UTAU's g flag), as Synthesizer V's is said to be; VOCALOID7's
   Character and VoiSona's Alpha run the other way (vefmt-v7.js TURNED says the same from its side) */
const TURNED = { gender: ['vocaloid', 'voisona'] };
/* a part of ANY singer → the part to patch into a new, empty part `key`: ticks to 480 a quarter note; its words as
   vocaledit.js translate wrote them for OpenUtau; typed phonemes, note values only from OpenUtau's own parts (another
   singer's phonemes are another alphabet); a note's vibrato from anyone (set by hand, it is the user's); the drawn
   pitch; the parameters that have a counterpart (COMMON) */
function partIn(p, key, formats) {
  const f = TPQ / (p.tpq > 0 ? p.tpq : TPQ), own = p.kind === KIND, notes = [];
  const src = list(p.notes).filter(n => obj(n) && fin(n.on) && n.dur > 0 && fin(n.key)).map((n, k) => ({ n, k, on: Math.max(0, Math.round(n.on * f)), end: Math.round((n.on + n.dur) * f) })).sort((a, b) => a.on - b.on || a.k - b.k);
  for (const s of src) {
    const last = notes[notes.length - 1];
    if (last && s.on <= last.on) continue;
    if (last && s.on < last.on + last.dur) last.dur = s.on - last.on;
    notes.push({ id: 'n:' + notes.length, on: s.on, dur: Math.max(1, s.end - s.on), key: s.n.key, lyric: str(s.n.lyric).trim(), phon: own ? str(s.n.phon) : '', vib: obj(s.n.vib) ? s.n.vib : null, attrs: own && obj(s.n.attrs) ? s.n.attrs : {} });
  }
  const at = q => [Math.round(q[0] * f), q[1]], params = {}, P0 = obj(p.params) ? p.params : {};
  if (own) { for (const id of Object.keys(P0)) if (Array.isArray(P0[id])) params[id] = P0[id].filter(Array.isArray).map(at); }
  else {
    const F = obj(formats) && obj(formats[p.kind]) && obj(formats[p.kind].COMMON) ? formats[p.kind].COMMON : null;
    for (const c of Object.keys(COMMON)) {
      const defs = list(p.paramDefs).filter(obj), drawn = x => Array.isArray(P0[x.id]) && P0[x.id].length > 0;
      const d = defs.find(x => drawn(x) && x.common === c) || (F && typeof F[c] === 'string' ? defs.find(x => x.id === F[c] && drawn(x)) : null), to = CURVES.find(x => x.id === COMMON[c]);
      if (!d || !fin(d.min) || !fin(d.max) || !fin(d.def)) continue;
      params[to.id] = P0[d.id].filter(Array.isArray).map(at).map(q => [q[0], q[1] === null || !fin(q[1]) ? null : scaled(q[1], d, to, (TURNED[c] || []).includes(p.kind))]);
    }
  }
  return { key, tpq: TPQ, notes, pitch: list(p.pitch).filter(Array.isArray).map(at), params };
}
const told = (p, formats) => { try { const core = need('MAPVocalEdit', './vocaledit.js'); return core && typeof core.translate === 'function' ? core.translate(p, KIND, { formats: formats || { openutau: api } }).part : p; } catch (e) { return p; } };
/* O with a track for each of these parts (none: one empty track, o.name), sung by the voice → O | null */
function tracksInto(O, ps, v, o, S) {
  const formats = (o && obj(o.formats) ? o.formats : null) || (G && G.MAPVocalFormats) || null, song = songOf(O), X = expsOf(O);
  const names = freeNames(ps.length ? ps.map(p => nameOf(p.name, nameOf(o && o.name, UNTITLED))) : [nameOf(o && o.name, UNTITLED)], layout(O).tracks.map(t => str(subVal(subsOf(t), 'track_name'))));
  for (let i = 0; i < names.length; i++) {
    const made = addTrack(O, v, names[i], roomTicks(S));
    O = made[0];
    if (!ps[i]) continue;
    const Xi = expsOf(O), Y = layout(O), P = partAt(Y, made[1]), item = patchPart(P, partIn(told(ps[i], formats), made[1], formats), song, Xi); // ((tlq-params) Xi: the project WITH the new track, for its kind's own curves and values)
    if (!item) return null;
    const items = Y.parts.map(p => p.item);
    items[P.at] = item;
    O = regExps(withSec(O, 'voice_parts', listSec('voice_parts', items)), Xi); // ((tlq-params) regExps)
  }
  return O;
}
/* fromParts(parts, voice[, song, o]) → a state: a new project with a track for each of these parts (of any singer), all
   sung by the voice, each named as its part. song: as empty's (none: the first part's own tempo and bars). */
function fromParts(parts, voice, song, o) {
  try {
    const ps = list(parts).filter(p => obj(p) && Array.isArray(p.notes));
    if (!ps.length) return empty(song, voice, o);
    if (ps.length > MAX_VOCAL) return null;
    const S = songIn(song, ps[0]), O = tracksInto(newDoc(S, o && o.project), ps, voiceIn(voice), o, S);
    return O ? stateOfDoc(O) : null;
  } catch (e) { return null; }
}
/* roomOf(state) → how many more tracks it takes (a track an output: MAX_VOCAL in all; null: not a project);
   addParts(state, parts, voice[, o]) → the state with one MORE TRACK for each of these parts (none: an empty one, named
   o.name), sung by the voice — the project's other tracks, its tempo and bars as they are. o.bus is not asked: a
   track's output is its place. null: can't (no room). */
const roomOf = state => { try { const O = open(state); return O ? Math.max(0, MAX_VOCAL - layout(O).tracks.length) : null; } catch (e) { return null; } };
function addParts(state, parts, voice, o) {
  try {
    const O = open(state), ps = list(parts).filter(p => obj(p) && Array.isArray(p.notes));
    if (!O || MAX_VOCAL - layout(O).tracks.length < Math.max(1, ps.length)) return null;
    const N = tracksInto(O, ps, voiceIn(voice), o, Object.assign(songOf(O), { ticks: 0 }));
    return N ? packed(state, N) : null;
  } catch (e) { return null; }
}
/* the output a part's track plays on: its place (0 the main one, k bus k; past the last bus: the main one) | null */
function busOf(state, partKey) { try { const O = open(state), P = O && partAt(layout(O), partKey); return P ? busOfTrack(P.tn) : null; } catch (e) { return null; } }
function setBus(state, partKey, bus) { return busOf(state, partKey) === bus ? same(state) : null; } // (OpenUtau's tracks have no output of their choice)

/* ---- tracks out and back (the editor's Delete Track and its Undo) ---- */
const keyParts = keys => (Array.isArray(keys) ? keys : [keys]).map(k => /^ou:(\d+):(\d+)$/.exec(String(k))).map(m => (m ? 'ou:' + +m[1] + ':' + +m[2] : null));
const retrack = (item, tn) => itemOf(withSub(subsOf(item), 'track_no', subLine('track_no', tn), 'comment'));
const waveTracks = O => new Set(itemsOf(sec(O, 'wave_parts')).map(it => Math.round(num(subVal(subsOf(it), 'track_no'), 0))));
/* O without those parts; a track left with no part (voice or audio) goes too, and the later tracks' parts count on */
function dropFrom(O, want) {
  const Y = layout(O);
  if (!want.length || want.some(k => !k || !partAt(Y, k))) return null;
  const gone = new Set(want), left = Y.parts.filter(p => !gone.has(p.key)), wave = waveTracks(O);
  const dead = [...new Set(Y.parts.filter(p => gone.has(p.key)).map(p => p.tn))].filter(tn => tn < Y.tracks.length && !left.some(p => p.tn === tn) && !wave.has(tn)).sort((a, b) => a - b);
  const down = tn => tn - dead.filter(d => d < tn).length;
  let N = withSec(O, 'voice_parts', listSec('voice_parts', left.map(p => (down(p.tn) === p.tn ? p.item : retrack(p.item, down(p.tn))))));
  if (dead.length) {
    N = withSec(N, 'tracks', listSec('tracks', Y.tracks.filter((t, i) => !dead.includes(i))));
    const W = itemsOf(sec(N, 'wave_parts'));
    if (W.length) N = withSec(N, 'wave_parts', listSec('wave_parts', W.map(it => { const tn = Math.round(num(subVal(subsOf(it), 'track_no'), 0)); return down(tn) === tn ? it : retrack(it, down(tn)); })));
  }
  return { N, dead };
}
function dropParts(state, keys) {
  try { const O = open(state), r = O ? dropFrom(O, keyParts(keys)) : null; return r ? packed(state, r.N) : null; } catch (e) { return null; }
}
/* keptOf(state, keys) → what dropParts would take out, as it is: each part's lines and place, and the lines and place
   of a track that goes with its last part. putParts(state, kept, o) → the state with them back (o.keys: their keys
   now); null: can't. */
function keptOf(state, keys) {
  try {
    const O = open(state), want = keyParts(keys), r = O ? dropFrom(O, want) : null;
    if (!r) return null;
    const Y = layout(O);
    return { v: 1, parts: Y.parts.filter(p => want.includes(p.key)).map(p => ({ at: p.at, tn: p.tn, lines: p.item.slice() })), tracks: r.dead.map(tn => ({ at: tn, lines: Y.tracks[tn].slice() })) };
  } catch (e) { return null; }
}
function putParts(state, kept, o) {
  try {
    const O = open(state);
    if (!O || !obj(kept) || kept.v !== 1 || !Array.isArray(kept.parts) || !kept.parts.length) return null;
    const Y = layout(O), back = list(kept.tracks).filter(t => obj(t) && Array.isArray(t.lines) && Number.isInteger(t.at)).sort((a, b) => a.at - b.at);
    if (Y.tracks.length + back.length > MAX_VOCAL) return null;
    const up = tn => { let n = tn; for (const t of back) if (t.at <= n) n++; return n; }; // (a track now at tn: where it is once those are back)
    const tracks = Y.tracks.slice();
    for (const t of back) tracks.splice(clamp(t.at, 0, tracks.length), 0, t.lines.slice());
    const items = Y.parts.map(p => (up(p.tn) === p.tn ? p.item : retrack(p.item, up(p.tn)))), mine = new Set();
    for (const p of kept.parts.slice().sort((a, b) => a.at - b.at)) {
      if (!obj(p) || !Array.isArray(p.lines) || !(p.tn < tracks.length)) return null;
      const at = clamp(Number.isInteger(p.at) ? p.at : items.length, 0, items.length), item = p.lines.slice();
      items.splice(at, 0, item); mine.add(at); // (put back in their order: a later one never moves an earlier one)
    }
    let N = withSec(O, 'tracks', listSec('tracks', tracks), 'voice_parts');
    N = withSec(N, 'voice_parts', listSec('voice_parts', items));
    const W = itemsOf(sec(N, 'wave_parts'));
    if (W.length && back.length) N = withSec(N, 'wave_parts', listSec('wave_parts', W.map(it => { const tn = Math.round(num(subVal(subsOf(it), 'track_no'), 0)); return up(tn) === tn ? it : retrack(it, up(tn)); })));
    if (obj(o)) o.keys = layout(N).parts.filter(p => mine.has(p.at)).map(p => p.key);
    return packed(state, N);
  } catch (e) { return null; }
}

/* ---- a track's own: its name, its voice, its settings ---- */
/* the state with part partKey's TRACK changed by fn(subs) → subs | null (can't) | the same subs (nothing changes) */
function editTrack(state, partKey, fn) {
  try {
    const O = open(state);
    if (!O) return null;
    const Y = layout(O), P = partAt(Y, partKey);
    if (!P || !Y.tracks[P.tn]) return null;
    const S = subsOf(Y.tracks[P.tn]), N = fn(S, Y, P);
    if (!N) return null;
    if (N === S) return same(state);
    const tracks = Y.tracks.slice();
    tracks[P.tn] = itemOf(N);
    return packed(state, withSec(O, 'tracks', listSec('tracks', tracks)));
  } catch (e) { return null; }
}
function setTrackName(state, partKey, name) {
  const nm = str(name).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!nm) return null;
  return editTrack(state, partKey, S => (str(subVal(S, 'track_name')) === nm ? S : withSub(S, 'track_name', subLine('track_name', nm), 'renderer_settings')));
}
/* voiceOf(state, partKey) → { engine, id (the voicebank's id, folders with "/"), name (its folder's name: the project
   says no other), raw { singer, type, phonemizer, renderer } } | null (no such part, a track with no singer) */
function voiceOf(state, partKey) {
  try {
    const O = open(state), Y = O && layout(O), P = Y && partAt(Y, partKey), S = P && Y.tracks[P.tn] ? subsOf(Y.tracks[P.tn]) : null, singer = S ? str(subVal(S, 'singer')).trim() : '';
    if (!singer) return null;
    const rs = subVal(S, 'renderer_settings'), renderer = obj(rs) ? str(rs.renderer) : '', phonemizer = str(subVal(S, 'phonemizer'));
    return { engine: KIND, id: slash(singer), name: slash(singer).split('/').filter(Boolean).pop() || singer, raw: { singer, type: typeOfRenderer(renderer, phonemizer), phonemizer, renderer } };
  } catch (e) { return null; }
}
/* setVoice(state, partKey, voice) → the state with that part's TRACK sung by the voice (see voiceIn); the voice it has
   already: the state itself; null: no such part, or the voice names no OpenUtau voicebank */
function setVoice(state, partKey, voice) {
  const v = voiceIn(voice);
  if (!v) return null;
  return editTrack(state, partKey, S => {
    const rs = subVal(S, 'renderer_settings'), was = typeOfRenderer(obj(rs) ? rs.renderer : '', subVal(S, 'phonemizer')), had = str(subVal(S, 'singer')).trim();
    if (slash(had) === slash(v.singer)) return S;
    let N = withSub(S, 'singer', subLine('singer', v.singer));
    if (!sub(S, 'singer')) N = [N[N.length - 1]].concat(N.slice(0, -1)); // (OpenUtau writes a track's singer first)
    const ph = v.phonemizer || (was !== v.type || !sub(S, 'phonemizer') ? PHONEMIZER[v.type] || PHONEMIZER.utau : '');
    if (ph) N = withSub(N, 'phonemizer', subLine('phonemizer', ph), 'singer');
    if (was !== v.type || RENDERER[v.type]) N = withSub(N, 'renderer_settings', RENDERER[v.type] ? ['  renderer_settings:', '    renderer: ' + RENDERER[v.type]] : null, 'phonemizer');
    return N;
  });
}
/* A track's settings the Voice panel shows: how its words become sounds (the phonemizer — OpenUtau's own class names;
   the usual ones are listed, the track's own always) and what renders it (an UTAU voicebank: OpenUtau's own choice, or
   one named; DiffSinger and ENUNU have one each). */
const PHONEMIZERS = [['OpenUtau.Core.DefaultPhonemizer', 'Default (the lyric is the sound)'], ['OpenUtau.Plugin.Builtin.JapaneseVCVPhonemizer', 'Japanese VCV'], ['OpenUtau.Plugin.Builtin.JapaneseCVVCPhonemizer', 'Japanese CVVC'],
  ['OpenUtau.Plugin.Builtin.JapanesePresampPhonemizer', 'Japanese presamp'], ['OpenUtau.Plugin.Builtin.ArpasingPhonemizer', 'English Arpasing'], ['OpenUtau.Plugin.Builtin.ArpasingPlusPhonemizer', 'English Arpasing+'],
  ['OpenUtau.Plugin.Builtin.EnglishVCCVPhonemizer', 'English VCCV'], ['OpenUtau.Plugin.Builtin.EnXSampaPhonemizer', 'English X-SAMPA'], ['OpenUtau.Plugin.Builtin.ChineseCVVCPhonemizer', 'Chinese CVVC'],
  ['OpenUtau.Plugin.Builtin.ChineseCVVPlusPhonemizer', 'Chinese CVV+'], ['OpenUtau.Plugin.Builtin.KoreanCVPhonemizer', 'Korean CV'], ['OpenUtau.Plugin.Builtin.KoreanCVVCPhonemizer', 'Korean CVVC'],
  ['OpenUtau.Plugin.Builtin.SpanishSyllableBasedPhonemizer', 'Spanish syllables'], ['OpenUtau.Plugin.Builtin.FrenchCVVCPhonemizer', 'French CVVC'], ['OpenUtau.Plugin.Builtin.GermanVCCVPhonemizer', 'German VCCV'],
  ['OpenUtau.Core.DiffSinger.DiffSingerPhonemizer', 'DiffSinger'], ['OpenUtau.Core.DiffSinger.DiffSingerJapanesePhonemizer', 'DiffSinger Japanese'], ['OpenUtau.Core.DiffSinger.DiffSingerEnglishPhonemizer', 'DiffSinger English'],
  ['OpenUtau.Core.DiffSinger.DiffSingerChinesePhonemizer', 'DiffSinger Chinese'], ['OpenUtau.Core.DiffSinger.DiffSingerKoreanPhonemizer', 'DiffSinger Korean'], ['OpenUtau.Core.Enunu.EnunuPhonemizer', 'ENUNU']];
const RENDERERS = { utau: [['', 'OpenUtau\'s own choice'], ['CLASSIC', 'Classic (resampler)'], ['WORLDLINE-R', 'WORLDLINE-R']], diffsinger: [['DIFFSINGER', 'DiffSinger']], enunu: [['ENUNU', 'ENUNU']], voicevox: [['VOICEVOX', 'VOICEVOX']] };
function trackNow(state, partKey) {
  const O = open(state), Y = O && layout(O), P = Y && partAt(Y, partKey), S = P && Y.tracks[P.tn] ? subsOf(Y.tracks[P.tn]) : null;
  if (!S) return null;
  const rs = subVal(S, 'renderer_settings'), renderer = obj(rs) ? str(rs.renderer) : '', phonemizer = str(subVal(S, 'phonemizer'));
  return { S, renderer, phonemizer, type: typeOfRenderer(renderer, phonemizer), rs: obj(rs) ? rs : null };
}
/* ((tlq-params) api.full: a track's further settings. An UTAU track's resampler and wavtool (renderer_settings, as
   OpenUtau names them: text), and the track's own default of each note value (track_expressions: a copy of the
   expression's descriptor whose default is the track's; UNVERIFIED on the real OpenUtau: the lead checks). */
const TRK_KEYS = ['custom_default_value', '_custom_default_value'];
const trkExps = S => list(subVal(S, 'track_expressions')).filter(obj);
const trkDef = e => { for (const k of TRK_KEYS.concat(['default_value'])) if (e[k] != null && fin(num(e[k], NaN))) return num(e[k], 0); return NaN; };
/* the note values a track can have a default of its own for: the numbers its parts show */
function trkDefs(state, partKey) {
  const O = open(state), Y = O && layout(O), P = Y && partAt(Y, partKey);
  if (!P) return { X: null, defs: [] };
  const X = expsFor(expsOf(O), P.tn);
  return { X, defs: X.notes.filter(d => !d.at && d.kind !== 'choice') };
}
const trkNow = (S, d) => { const e = trkExps(S).find(x => str(x.abbr) === (d.abbr || d.id)), v = e ? trkDef(e) : NaN; return fin(v) ? clamp(v, d.min, d.max) : d.def; };
function moreVoiceDefs(state, partKey, T) {
  const out = [];
  if (T.type === 'utau') out.push({ id: 'resampler', label: 'Resampler', kind: 'text', def: '', section: 'Voice' }, { id: 'wavtool', label: 'Wavtool', kind: 'text', def: '', section: 'Voice' });
  for (const d of trkDefs(state, partKey).defs) out.push({ id: 'exp.' + d.id, label: d.label, min: d.min, max: d.max, def: d.def, unit: d.unit || '', step: d.step, section: 'Note defaults' });
  return out;
}
function moreVoiceParams(state, partKey, T) {
  const out = {};
  if (T.type === 'utau') { out.resampler = T.rs ? str(T.rs.resampler) : ''; out.wavtool = T.rs ? str(T.rs.wavtool) : ''; }
  for (const d of trkDefs(state, partKey).defs) out['exp.' + d.id] = trkNow(T.S, d);
  return out;
}
/* the track's subs N with those of values (what it does not name, or names as it is, stays to the letter) */
function moreVoiceOut(N, values, state, partKey) {
  const rs = subVal(N, 'renderer_settings'), keep = obj(rs) ? Object.assign({}, rs) : {};
  let ch = false;
  if (typeOfRenderer(keep.renderer, subVal(N, 'phonemizer')) === 'utau') for (const k of ['resampler', 'wavtool']) {
    const v = typeof values[k] === 'string' ? values[k].trim() : null;
    if (v === null || !/^[^\r\n\0]{0,200}$/.test(v) || v === str(keep[k])) continue;
    if (v) keep[k] = v; else delete keep[k];
    ch = true;
  }
  if (ch) N = withSub(N, 'renderer_settings', Object.keys(keep).length ? ['  renderer_settings:'].concat(yEmit(keep, 4)) : null, 'phonemizer');
  const R = trkDefs(state, partKey);
  let L = null;
  for (const d of R.defs) {
    const v0 = values['exp.' + d.id];
    if (typeof v0 !== 'number' || !fin(v0)) continue;
    const v = clamp(Math.round(v0 * 1000) / 1000, d.min, d.max), ab = d.abbr || d.id;
    if (v === trkNow(N, d)) continue;
    if (!L) L = trkExps(N).map(e => Object.assign({}, e));
    const at = L.findIndex(e => str(e.abbr) === ab);
    if (v === d.def) { if (at >= 0) L.splice(at, 1); continue; } // (the expression's own default: the track keeps none)
    if (at >= 0) { L[at][TRK_KEYS.find(k => L[at][k] != null) || 'default_value'] = v; continue; }
    const e = R.X.tab && obj(R.X.tab[ab]) ? R.X.tab[ab] : null;
    L.push(Object.assign({ name: d.name || str(d.label).replace(/\s*\([^)]*\)\s*$/, '').toLowerCase(), abbr: ab, type: 'Numerical', min: d.min, max: d.max }, e, { default_value: v }, e && 'is_flag' in e ? null : { is_flag: !!EXP_FLAGS[d.id], flag: EXP_FLAGS[d.id] || '' }));
  }
  if (L) N = withSub(N, 'track_expressions', L.length ? ['  track_expressions:'].concat(yEmit({ x: L }, 2).slice(1)) : ['  track_expressions: []'], 'pan');
  return N;
}
function voiceParamDefs(state, partKey) {
  try {
    const T = trackNow(state, partKey);
    if (!T) return [];
    const ph = PHONEMIZERS.map(x => ({ value: x[0], label: x[1] })), rn = (RENDERERS[T.type] || RENDERERS.utau).map(x => ({ value: x[0], label: x[1] }));
    if (T.phonemizer && !ph.some(c => c.value === T.phonemizer)) ph.unshift({ value: T.phonemizer, label: T.phonemizer.split('.').pop().replace(/Phonemizer$/, '').replace(/([a-z])([A-Z])/g, '$1 $2') });
    if (T.renderer && !rn.some(c => c.value === T.renderer)) rn.push({ value: T.renderer, label: T.renderer });
    return [{ id: 'phonemizer', label: 'Phonemizer (how words become sounds)', kind: 'choice', def: PHONEMIZER[T.type] || PHONEMIZER.utau, choices: ph, section: 'Language' },
      { id: 'renderer', label: 'Renderer', kind: 'choice', def: rn[0].value, choices: rn, section: 'Voice' }].concat(FULL ? moreVoiceDefs(state, partKey, T) : []); // ((tlq-params) api.full)
  } catch (e) { return []; }
}
function voiceParams(state, partKey) {
  try { const T = trackNow(state, partKey); return T ? Object.assign({ phonemizer: T.phonemizer || PHONEMIZER[T.type] || PHONEMIZER.utau, renderer: T.renderer }, FULL ? moreVoiceParams(state, partKey, T) : null) : {}; } catch (e) { return {}; } // ((tlq-params) api.full)
}
function setVoiceParams(state, partKey, values) {
  if (!obj(values)) return null;
  return editTrack(state, partKey, S => {
    let N = S;
    const rs = subVal(S, 'renderer_settings'), ph = typeof values.phonemizer === 'string' ? values.phonemizer.trim() : null, rn = typeof values.renderer === 'string' ? values.renderer.trim() : null;
    if (ph && /^[A-Za-z_][\w.]{0,200}$/.test(ph) && ph !== str(subVal(S, 'phonemizer'))) N = withSub(N, 'phonemizer', subLine('phonemizer', ph), 'singer');
    if (rn !== null && /^[A-Za-z0-9_.-]{0,40}$/.test(rn) && rn !== (obj(rs) ? str(rs.renderer) : '')) {
      const keep = obj(rs) ? Object.assign({}, rs) : {};
      if (rn) keep.renderer = rn; else delete keep.renderer;
      // (the renderer first, as OpenUtau writes it; its resampler and wavtool stay)
      const o2 = rn ? Object.assign({ renderer: rn }, keep) : keep;
      N = withSub(N, 'renderer_settings', Object.keys(o2).length ? ['  renderer_settings:'].concat(yEmit(o2, 4)) : null, 'phonemizer');
    }
    if (FULL) N = moreVoiceOut(N, values, state, partKey); // ((tlq-params) api.full)
    return N;
  });
}

/* setTime(state, song) → the project's tempo marks and time signatures as song says ({ tpq, tempo, meter }: the
   Arrangement's lanes); the state itself when they are those already; null: can't */
function setTime(state, song) {
  try {
    const O = open(state);
    if (!O) return null;
    const S = songIn(song), now = songOf(O);
    if (now.tpq === TPQ && now.tempo.length === S.tempo.length && now.tempo.every((t, i) => t.tick === S.tempo[i].tick && Math.abs(t.bpm - S.tempo[i].bpm) < 1e-6)
      && now.meter.length === S.meter.length && now.meter.every((m, i) => m.bar === S.meter[i].bar && m.num === S.meter[i].num && m.den === S.meter[i].den)) return same(state);
    const T = timeLines(S);
    let N = O;
    for (const k of ['bpm', 'beat_per_bar', 'beat_unit', 'time_signatures', 'tempos']) N = withSec(N, k, T[k], 'tracks');
    return packed(state, N);
  } catch (e) { return null; }
}

/* ---- what OpenUtau can do, for the one editor (vocaledit.js caps) ---- */
const CAPS = Object.freeze({ mute: false, detune: false, phonemes: true, rap: false, vibrato: true, vibratoMod: false, language: false, noteLanguage: false, vocalModes: false, styles: false, unison: false, tuning: false,
  consonants: false, presets: false, pitchPoints: true, takes: false, expression: false, breath: false, glottal: false, syllable: true, dotPhonemes: true });
const CAPS_WHY = Object.freeze({ mute: 'OpenUtau has no muted notes: mute its track, or delete the note', detune: 'OpenUtau has no detune of a note: draw its pitch', rap: 'OpenUtau has no rap notes',
  vibratoMod: 'OpenUtau has no vibrato modulation: set the note\'s vibrato', language: 'OpenUtau has no language setting: a track\'s phonemizer decides how its words are sung',
  noteLanguage: 'OpenUtau has no language setting for single notes', vocalModes: 'OpenUtau has no vocal modes', styles: 'OpenUtau has no styles', unison: 'OpenUtau has no unison',
  tuning: 'OpenUtau has no tuning settings for a track: use the Tone shift parameter', consonants: 'OpenUtau has no consonant settings for a track: set a note\'s Velocity', presets: 'OpenUtau has no voice presets that this app can reach',
  takes: 'OpenUtau has no AI retakes', expression: 'OpenUtau has no expression pad', breath: 'OpenUtau has no breath notes of its own: type the voicebank\'s own breath name',
  glottal: 'OpenUtau has no glottal-stop mark: type the voicebank\'s own name for it' });
const SECTION_WHY = Object.freeze({ Parameters: 'OpenUtau has no parameters for a whole track: draw them in the Parameter panel' });
// (OpenUtau's own lyric box: what is typed is the note's lyric, spaces and all — a voicebank's names are written with
// them: "a ka", "- a". Its "+" is the word's next syllable, "+~" holds the sound: the editor's "-".)
const TYPING = Object.freeze({ words: 'keep', phonemes: 'space', join: 'plus', split: '', blank: BLANK, note: 'What is typed is the note\'s lyric as the voicebank names it, spaces and all ("a ka")',
  marks: [['-', 'holds the sound before'], ['+', 'the word\'s next syllable'], ['.k a', 'phonemes'], ['la[l a]', 'a word with its phonemes']] });

const api = { kind: KIND, label: 'OpenUtau', read, write,
  caps: CAPS, capsWhy: CAPS_WHY, typing: TYPING, ghosts: false, sectionWhy: SECTION_WHY,
  paramDefs: part => (obj(part) && Array.isArray(part.paramDefs) && part.paramDefs.length ? part.paramDefs.map(d => Object.assign({}, d)) : CURVES.map(paramDefOf)),
  noteAttrDefs: part => (obj(part) && Array.isArray(part.noteAttrDefs) && part.noteAttrDefs.length ? part.noteAttrDefs.map(d => Object.assign({}, d)) : NOTE_EXPS.map(attrDefOf)),
  empty, fromParts, voiceOf, setVoice, voiceParamDefs, voiceParams, setVoiceParams, COMMON, setTrackName,
  once: true, addParts, roomOf, MAX_VOCAL, // (one instance holds the whole project: another vocal track is another track of it)
  buses: BUSES, busOf, setBus, // (… each on the output of its place)
  dropParts, keptOf, putParts, setTime,
  // the plain parts, for the tests
  textOf: state => { const O = open(state); return O ? textOfDoc(O) : null; }, stateOfText: text => ({ data: b64enc(TE.encode(String(text))), ara: null }),
  _: { yParse, yEmit, yStr, parseDoc, lyricIn, lyricOut, curveOut, vibIn, vibOut } };
/* ((tlq-params) api.full: the further note values and track settings above, on or off (off: all as it was) */
Object.defineProperty(api, 'full', { enumerable: true, get: () => FULL, set: v => { FULL = !!v; READS.length = 0; } });
if (typeof module === 'object' && module && module.exports) module.exports = api;
if (typeof window !== 'undefined') { window.MAPVocalFormats = window.MAPVocalFormats || {}; window.MAPVocalFormats.openutau = api; }
})();
