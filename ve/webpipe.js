/* Multi Audio Player — the vocal editor and the singing ON THE WEBSITE (1.1.10, websing; vengine-notes/briefs/websing.md,
   part C): window.MAPVocalPipe on the website (the desktop app has vocalpipe.js, which this never is), and
   window.MAPWebSingEdit (the same object). The website has no plugin host: a track sung by the app's own OpenUtau engine
   (singer `openutau`: its instrument's class id 4D41504F50454E55544155454E47494E) is, there, an ordinary audio track
   playing its last recording, with the engine's saved state beside it — a._plugs[i].state, { data: the .ustx text in
   base64, ara } — kept as it is in the project. This file:
   - is the vocal editor's pipe for those tracks, STATE ONLY: a part is read from the saved state with the format
     (vefmt-ou.js, MAPVocalFormats.openutau) and edited in a session of the core (vocaledit.js); every edit that settles
     is written back into the saved state AT ONCE — the very bytes the desktop app's pipe writes for the same edit
     (vocalpipe.js writeNow: the part's tempo and bars first, `timed` → the format's setTime, then write(state, [part]);
     tests/webpipe.test.js holds the two against each other) — and the track is sung again;
   - sings a track here (sing): for each singer of its project its voicebank PACK from the account (cloudsync.js, part
     B: CLOUD.bankOf(singer) the entry — its name, its cid —, CLOUD.bankPack(singer, { onProgress }) the pack with its
     cid; one the browser keeps already comes back empty, `stored`) into the browser's store (MAPWebSing.addBank, part
     A; once a voice, whoever waits for it), then MAPWebSing.render for every track of the
     project that has notes, mixed as the desktop app mixes the engine's outputs (the track's strips: vol, pan, mute,
     solo, pluginaudio.js PlugStreamCore.weights) and put where the track's own frame 0 is (its shift), swapped into the
     track (the page's swapTrackFile), the track marked as sung HERE (`_ptrack.sig = 'web'`: never a sound's own sig,
     which are hex — the desktop app takes it as a recording that is not of what its engine holds, so it sings the
     track again itself when the project is opened there), and the project saved (the new file syncs as a recording);
     a sing that fails after edits saves the project all the same (its recording marked 'mix': the edits reach the
     account, and the desktop app sings them);
   - says how far it is: "Getting <voice>… 43%" while a pack comes, "Singing… 43%" while it sings — on the track's card
     (the page asks singing(track), and is told by on('sing')) and in the editor (the pipe's status, as vocalpipe.js
     says it); an error in plain words; the newest edit wins: a sing on its way is stopped (its signal) when another
     edit of its track comes, and only the last one's sound goes in.
   Not here (the desktop app's pipe has them): new vocal tracks, Change voice, Delete Track, another track's tempo, the
   rendered pitch — the editor hides what its pipe can't do.

   The page hands its part over as window.MAPWebEditHost (index.html, the website only):
     tracks() → the page's tracks · swap(track, file) → Promise<bool> (swapTrackFile) · save() → Promise (the open
     project saved) · trackStart(track) → song s where the track's frame 0 plays · rate() → the sample rate to sing at
     · cloud() → the account (CLOUD) or null · engine() → Promise<window.MAPWebSing> (loaded when first wanted) ·
     paint(track) (its card again) · say(words, ms)

   MAPVocalPipe (the editor's, as vocalpipe.js has them): targets(), open(targetId, partKey) → Promise<Session>, close(),
     settle(), holds(track), status(), on('status' | 'track', fn) → off, readOf(kind, state), voiceOf(targetId, partKey),
     voiceParamDefs / voiceParams / setVoiceParams(targetId, partKey[, values]), session.
   The singing: sing(track[, { why }]) → Promise<bool>, singing(track) → { phase: 'wait' | 'bank' | 'sing' | 'error',
     words, frac, error } | null, cancel(track), on('sing', fn({ track, ...singing })), isOu(track), missing(track).

   One file for the page and for Node (module.exports.make(env): the tests give stand-ins for the page, the account and
   the singer). */
(function () {
'use strict';

const OU_ID = '4D41504F50454E55544155454E47494E', KIND = 'openutau', LABEL = 'OpenUtau';
/* sing: a sing waits this long after the last edit of its track (each edit that settles is in the project at once; a
   few in a row become one sing) */
const WAIT = { sing: 400 };
const WORDS = {
  noBank: 'Open this project once in the app on your computer so its voice can be shared', // (the brief's own words)
  signIn: 'Sign in to get this song\'s voices from your account',
  noEngine: 'Singing couldn\'t start here: check your connection and try again',
  noDiff: 'This browser can\'t sing DiffSinger voices: it has neither WebGPU nor WebAssembly',
  noUtau: 'This browser can\'t sing UTAU voices',
  noSwap: 'The new sound couldn\'t go into the track',
  noVoice: 'A part of this track has no voice: pick one in the app on your computer',
};

/* ===================================================================== the plain parts (no page) ================== */
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const baseName = s => String(s || '').replace(/\.[^.\\/]+$/, '');
/* an OpenUtau-engine instrument among a track's saved plugins ([{ uid, name, … state }]): its place, or -1 — by its
   class id at the end of its uid (scorestate.js isOuEngine), else, a list that names no ids, by its exact name */
function ouAt(plugs) {
  if (!Array.isArray(plugs)) return -1;
  return plugs.findIndex(p => {
    if (!obj(p)) return false;
    const id = String(p.id || (/:([0-9A-Fa-f]{32})$/.exec(String(p.uid || '')) || [])[1] || '').toUpperCase();
    return id ? id === OU_ID : /^openutau engine$/i.test(String(p.name || '').trim());
  });
}
/* a track the website can edit and sing: a plugin track (its mark) with the OpenUtau engine and a state that has text */
function isOu(a) {
  if (!a || !obj(a._ptrack)) return false;
  const i = ouAt(a._plugs), it = i >= 0 ? a._plugs[i] : null;
  return !!it && obj(it.state) && typeof it.state.data === 'string' && !!it.state.data;
}
/* its recording is missing, or not of what it holds: none yet (null), or the mix changed since ('mix', pluginui.js) */
const missing = a => !!a && obj(a._ptrack) && (a._ptrack.sig == null || a._ptrack.sig === 'mix');

function b64bytes(s) {
  if (typeof Buffer !== 'undefined' && Buffer.from) { const b = Buffer.from(s, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.length); }
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/* a state's .ustx as text (UTF-8; a byte-order mark is not part of it) */
const ustxOf = st => new TextDecoder('utf-8').decode(b64bytes(st.data));

/* ---- WAV: read (8/16/24/32-bit PCM, 32/64-bit float, WAVE_FORMAT_EXTENSIBLE) and write (16-bit PCM) ---- */
function readWav(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = o => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (u8.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= u8.length;) {
    const id = tag(o), n = dv.getUint32(o + 4, true), at = o + 8;
    if (id === 'fmt ' && n >= 16) {
      let code = dv.getUint16(at, true);
      if (code === 0xfffe && n >= 40) code = dv.getUint16(at + 24, true); // (WAVE_FORMAT_EXTENSIBLE: its sub-format's first two bytes)
      fmt = { code, chs: dv.getUint16(at + 2, true), rate: dv.getUint32(at + 4, true), bits: dv.getUint16(at + 14, true) };
    } else if (id === 'data') data = { at, n: Math.min(n, u8.length - at) };
    o = at + n + (n & 1);
  }
  if (!fmt || !data || !(fmt.chs > 0) || !(fmt.rate > 0)) return null;
  const B = fmt.bits >> 3, F = B * fmt.chs, len = Math.floor(data.n / F), ch = [];
  if (!(B > 0)) return null;
  for (let c = 0; c < fmt.chs; c++) ch.push(new Float32Array(len));
  const rd = fmt.code === 3 ? (B === 4 ? o => dv.getFloat32(o, true) : B === 8 ? o => dv.getFloat64(o, true) : null)
    : fmt.code === 1 ? (B === 1 ? o => (u8[o] - 128) / 128 : B === 2 ? o => dv.getInt16(o, true) / 32768 : B === 3 ? o => ((u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16)) << 8 >> 8) / 8388608 : B === 4 ? o => dv.getInt32(o, true) / 2147483648 : null) : null;
  if (!rd) return null;
  for (let i = 0, o = data.at; i < len; i++) for (let c = 0; c < fmt.chs; c++, o += B) ch[c][i] = rd(o);
  return { rate: fmt.rate, ch, len };
}
function writeWav(ch, rate) {
  const chs = ch.length, len = chs ? ch[0].length : 0, n = len * chs * 2, out = new Uint8Array(44 + n), dv = new DataView(out.buffer);
  const put = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); dv.setUint32(4, 36 + n, true); put(8, 'WAVE'); put(12, 'fmt '); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, chs, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * chs * 2, true); dv.setUint16(32, chs * 2, true); dv.setUint16(34, 16, true);
  put(36, 'data'); dv.setUint32(40, n, true);
  for (let i = 0, o = 44; i < len; i++) for (let c = 0; c < chs; c++, o += 2) { const v = Math.max(-1, Math.min(1, ch[c][i])); dv.setInt16(o, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true); }
  return out;
}
/* a sound at another rate, by straight lines between its samples (the singer was asked for `rate`: only a singer that
   answered at another one comes here) */
function resample(w, rate) {
  if (w.rate === rate) return w;
  const k = w.rate / rate, len = Math.max(0, Math.floor((w.len - 1) / k) + 1), ch = w.ch.map(() => new Float32Array(len));
  for (let i = 0; i < len; i++) { const x = i * k, j = Math.floor(x), f = x - j; for (let c = 0; c < w.ch.length; c++) { const s = w.ch[c]; ch[c][i] = s[j] + (j + 1 < w.len ? (s[j + 1] - s[j]) * f : 0); } }
  return { rate, ch, len };
}
/* ---- the mix of the engine's outputs, as the desktop app's (pluginui.js stripsMix → pluginaudio.js busMix) ---- */
/* a pair's place in the mix → its four weights [L→L, R→L, L→R, R→R] (pluginaudio.js PlugStreamCore.weights, the same sums) */
function weights(gain, pan, mute) {
  const g = Number.isFinite(gain) ? Math.max(0, Math.min(16, gain)) : 1, p = Number.isFinite(pan) ? Math.max(-1, Math.min(1, pan)) : 0;
  if (mute || g === 0) return [0, 0, 0, 0];
  if (p === 0) return [g, 0, 0, g];
  if (p === 1) return [0, 0, g, g];
  const q = (p < 0 ? p + 1 : p) * Math.PI / 2, c = g * Math.cos(q), s = g * Math.sin(q);
  return p < 0 ? [g, c, 0, s] : [c, 0, s, g];
}
const sGain = db => (db <= -60 ? 0 : Math.pow(10, db / 20)); // (pluginui.js sGain: −60 dB is the fader all the way down)
/* the track's strips ([{ key, bus, vol (dB), pan, mute, solo }], pluginui.js) → bus k → { gain, pan, mute }: with fewer
   than two strips, and on a bus no strip is on, as it comes; two strips on one bus: the one added last has it; S: one
   strip at a time, the others' buses muted */
function busMixOf(strips) {
  const list = (Array.isArray(strips) ? strips : []).filter(s => obj(s) && Number.isInteger(+s.bus) && +s.bus >= 0 && +s.bus <= 16);
  const on = list.length > 1, solo = on ? list.find(s => s.solo) || null : null;
  return k => {
    let s = null;
    if (on) for (const x of list) if (+x.bus === k) s = x;
    return s ? { gain: sGain(Number.isFinite(+s.vol) ? +s.vol : 0), pan: Number.isFinite(+s.pan) ? +s.pan : 0, mute: !!s.mute || (!!solo && s !== solo) } : { gain: 1, pan: 0, mute: false };
  };
}
const asIs = m => m.gain === 1 && !m.pan && !m.mute;
/* the sounds sung (outs: [{ bus, wav (bytes), start (song s of its sample 0) }]) → ONE recording whose sample 0 is at
   song second t0, at `rate`: each mixed in by its bus's weights, moved where it belongs (silence before it, or its start
   cut) → { bytes, rate } — or the one sound itself, untouched, where nothing of it has to change. none: a second of
   silence (a track with no notes is silence; never shorter: pluginui.js REC.placeholder). */
function mixOut(outs, mixOf, t0, rate) {
  const mx = mixOf || (() => ({ gain: 1, pan: 0, mute: false }));
  if (outs.length === 1) {
    const o = outs[0], w = o.w || null, r = (w && w.rate) || o.rate || rate;
    if (asIs(mx(o.bus)) && Math.abs((+o.start || 0) - t0) * r < 0.5 && o.bytes) return { bytes: o.bytes, rate: r, same: true };
  }
  const ws = outs.map(o => ({ o, w: resample(o.w, rate) }));
  let len = 0;
  for (const x of ws) { x.off = Math.round(((+x.o.start || 0) - t0) * rate); len = Math.max(len, x.off + x.w.len); }
  len = Math.max(len, rate); // (a second at least)
  const L = new Float32Array(len), R = new Float32Array(len);
  for (const { o, w, off } of ws) {
    const m = mx(o.bus), B = weights(m.gain, m.pan, m.mute);
    if (!B[0] && !B[1] && !B[2] && !B[3]) continue;
    const a = w.ch[0], b = w.ch.length > 1 ? w.ch[1] : null;
    for (let i = Math.max(0, -off); i < w.len && i + off < len; i++) {
      const l = a[i], r = b ? b[i] : l;
      if (b) { L[i + off] += l * B[0] + r * B[1]; R[i + off] += l * B[2] + r * B[3]; }
      else { L[i + off] += l * (B[0] + B[1]); R[i + off] += l * (B[2] + B[3]); } // (a lone channel on both sides: PlugStreamCore.side)
    }
  }
  return { bytes: writeWav([L, R], rate), rate };
}
/* how far along, in words: "Singing… 43%" (no number while nothing is known) */
const pct = f => (Number.isFinite(f) ? ' ' + Math.max(0, Math.min(100, Math.floor(f * 100))) + '%' : '');
const fracOf = p => (typeof p === 'number' ? p : obj(p) && p.total > 0 && Number.isFinite(p.bytes) ? p.bytes / p.total : obj(p) && Number.isFinite(p.frac) ? p.frac : NaN);
/* the account's words for a voicebank it doesn't have (part B: any of these) → true */
const noBankErr = e => !!e && (e.cloud === 'missing' || e.code === 'nobank' || e.code === 'missing' || e.nobank === true || /isn['’]t in your account|not in (your|the) account|not (been )?shared|no (voice ?)?bank|hasn['’]t (been )?(sent|shared)/i.test(String(e.message || e)));
/* the account's words when a pack didn't come (cloudsync.js bankPack: thrown { cloud: 'missing' | 'auth' | 'cancel' | 'net' |
   'server', message } — its message in plain words, said as it is) */
function bankWords(e, name) {
  const m = e && typeof e.message === 'string' && e.message && e.message !== 'stopped' ? e.message : '';
  if (e && e.words) return String(e.words);
  if (noBankErr(e)) return e.cloud === 'missing' && m ? m : WORDS.noBank;
  if (e && e.cloud === 'auth') return m || WORDS.signIn;
  if (e && e.cloud && m) return m;
  return 'Couldn\'t get ' + name + ' from your account' + (m ? ': ' + m : '');
}
const plain = (words, more) => Object.assign(new Error(words), { words }, more || {});

/* ===================================================================== the pipe and the singing =================== */
function make(env) {
  env = env || {};
  const G = typeof globalThis !== 'undefined' ? globalThis : {};
  const host = () => env.host || G.MAPWebEditHost || null;
  const formats = () => env.formats || G.MAPVocalFormats || {};
  const fmt = () => formats()[KIND] || null;
  const core = () => env.core || G.MAPVocalEdit || null;
  const W = Object.assign({}, WAIT, env.wait || {});
  const sT = env.setTimeout || setTimeout, cT = env.clearTimeout || clearTimeout;
  const now = typeof env.now === 'function' ? env.now : () => Date.now();
  const H = (name, ...a) => { const h = host(); try { return h && typeof h[name] === 'function' ? h[name](...a) : undefined; } catch (e) { return undefined; } };
  const say = (w, ms) => H('say', w, ms);

  /* ---- the tracks: an id each, its engine's place, its "item" (what the editor's lists hold: { uid, name, state }) ---- */
  const IDS = new WeakMap(), ITEMS = new WeakMap();
  let idN = 0;
  const idOf = a => { let id = IDS.get(a); if (!id) { id = 'w' + (++idN); IDS.set(a, id); } return id; };
  const tracksNow = () => { const t = H('tracks'); return Array.isArray(t) ? t : []; };
  const ouTracks = () => tracksNow().filter(a => a && !a._gone && isOu(a));
  const trackOf = id => ouTracks().find(a => idOf(a) === String(id)) || null;
  const plugOf = a => { const i = ouAt(a && a._plugs); return i >= 0 ? a._plugs[i] : null; };
  function itemOf(a) {
    const p = plugOf(a);
    let it = ITEMS.get(a);
    if (!it) { it = { uid: '', name: '', state: null }; ITEMS.set(a, it); }
    it.uid = String(p.uid || ''); it.name = String(p.name || 'OpenUtau Engine'); it.state = p.state;
    return it;
  }
  const labelOf = a => (typeof a._title === 'string' && a._title.trim()) || baseName(a._name) || LABEL;

  /* ---- reading a state (the last few, by their text: read only — a part that goes into a session is a read of its own) ---- */
  const SHR = [];
  function readOf(kind, st) {
    if (kind !== KIND || !st || typeof st.data !== 'string' || !st.data) return null;
    for (const m of SHR) if (m.d === st.data) return m.parts;
    let parts = null;
    try { const r = fmt() && fmt().read({ data: st.data, ara: st.ara || null }); parts = r && Array.isArray(r.parts) ? r.parts : null; } catch (e) { parts = null; }
    SHR.unshift({ d: st.data, parts });
    if (SHR.length > 3) SHR.pop();
    return parts;
  }
  const freshParts = st => { try { const r = fmt().read({ data: st.data, ara: st.ara || null }); return r && Array.isArray(r.parts) ? r.parts : null; } catch (e) { return null; } };

  function targets() {
    return ouTracks().map(a => {
      const it = itemOf(a), parts = readOf(KIND, it.state) || [];
      return { id: idOf(a), label: labelOf(a), plugin: LABEL, kind: KIND, chain: { track: a, items: [it] }, it, parts: parts.map(p => ({ key: p.key, name: p.name || '' })) };
    });
  }

  /* ---- the status, as vocalpipe.js says it (the editor shows the words) ---- */
  const L = new Set(), TL = new Set(), SL = new Set();
  let last = { target: null, state: 'idle', words: '' }, cur = null;
  const targetOfCtx = c => ({ id: c.id, label: labelOf(c.track), kind: KIND, plugin: LABEL });
  function tell(a, state, words) {
    if (!cur || cur.track !== a) return; // (only the part open in the editor is said there; the card says every track's)
    last = { target: targetOfCtx(cur), state, words: words || '', render: null };
    for (const fn of [...L]) { try { fn(last); } catch (e) {} }
  }
  const tellTrack = ev => { for (const fn of [...TL]) { try { fn(ev); } catch (e) {} } };

  /* ---- the open part ---- */
  /* SES: track id + part key → { session, sig, hold }: a part opened again while it is still, in the project, what its
     session last had (its notes, curves, tempo and name: partSig) goes on in that session — its undo too, as the desktop
     app's pipe keeps a part's session across switches; another one (the tempo changed, say) opens anew */
  const SES = new Map();
  const sesKey = (a, k) => idOf(a) + '\n' + k;
  const partSig = p => { try { return p ? JSON.stringify([(p.notes || []).map(n => [n.on, n.dur, n.key, n.lyric, n.phon || '', n.vib || null, n.attrs || {}]), p.pitch || [], p.params || {}, p.tempo || [], p.meter || [], p.name || '']) : ''; } catch (e) { return ''; } };
  async function open(targetId, partKey) {
    const E = core();
    if (!E || typeof E.session !== 'function') throw plain('The editor isn\'t there');
    const a = trackOf(targetId);
    if (!a) throw plain('That singer is no longer on a track');
    close();
    const st = plugOf(a).state, parts = freshParts(st);
    if (!parts) throw plain(LABEL + '\'s project could not be read');
    if (!parts.length) throw plain(LABEL + ' has no part to edit yet');
    const part = (partKey != null && parts.find(p => p.key === String(partKey))) || (partKey == null ? parts[0] : null);
    if (!part) throw plain('That part is no longer in ' + LABEL);
    const k = sesKey(a, part.key), kept = SES.get(k);
    const ctx = { id: idOf(a), track: a, key: part.key, session: null };
    if (kept && kept.sig && kept.sig === partSig(part)) { ctx.session = kept.session; kept.hold.ctx = ctx; } // (its edits go on where they were: its undo too)
    else {
      const hold = { ctx };
      ctx.session = E.session(part, { kind: KIND, onCommit: () => commit(hold.ctx) });
      SES.set(k, { session: ctx.session, sig: partSig(part), hold });
      if (SES.size > 64) SES.delete(SES.keys().next().value);
    }
    cur = ctx;
    const s = singing(a);
    if (s && (s.phase === 'bank' || s.phase === 'sing' || s.phase === 'wait')) tell(a, 'rendering', s.words);
    else if (s && s.phase === 'error') tell(a, 'error', s.words);
    else tell(a, 'idle', '');
    return ctx.session;
  }
  function close() {
    if (!cur) return Promise.resolve();
    cur = null;
    last = { target: null, state: 'idle', words: '' };
    for (const fn of [...L]) { try { fn(last); } catch (e) {} }
    return Promise.resolve();
  }
  const settle = () => Promise.resolve(); // (every edit is in the project at once: nothing waits)
  const holds = a => !!cur && cur.track === a;

  /* ---- an edit settled: into the saved state, then sung ---- */
  // (vocalpipe.js timeSig / songOfPart / timed: the edited part's tempo marks and time signatures go into the project
  // first — every part of it goes by them —, the very way the desktop app writes them)
  const songOfPart = p => ({ tpq: p && p.tpq > 0 ? p.tpq : 480, tempo: (p && Array.isArray(p.tempo) ? p.tempo : []).map(t => ({ tick: t.tick, bpm: t.bpm })), meter: (p && Array.isArray(p.meter) ? p.meter : []).map(m => ({ bar: m.bar, num: m.num, den: m.den })) });
  function timed(f, part, st) {
    if (!f || typeof f.setTime !== 'function' || !part) return st;
    let t = null;
    try { t = f.setTime(st, songOfPart(part)); } catch (e) { t = null; }
    if (!t || typeof t.data !== 'string' || !t.data || t.data === st.data) return st;
    return Object.assign({}, st, { data: t.data });
  }
  /* the state with this part as the session has it (the desktop's write, byte for byte) → { data, ara } | null */
  function written(st, part) {
    const f = fmt();
    if (!f || typeof f.write !== 'function') return null;
    let next = null;
    try { next = f.write(timed(f, part, { data: st.data, ara: st.ara || null }), [part]); } catch (e) { next = null; }
    return next && typeof next.data === 'string' && next.data ? next : null;
  }
  const DIRTY = new WeakSet(); // (tracks whose project was changed here since the last save: saved after their sing — also one that failed, so the edits reach the account and the desktop app sings them)
  function putState(a, data) {
    const p = plugOf(a);
    p.state = Object.assign({}, p.state, { data }); // (a new object: what the project saves, and the editor's lists see a new state)
    DIRTY.add(a);
    if (a._ptrack.sig != null && a._ptrack.sig !== 'mix') a._ptrack.sig = 'mix'; // (it has a recording, of the project before: not of what it holds now — the desktop app's word for that)
  }
  function commit(ctx) {
    const a = ctx && ctx.track;
    if (!a || !tracksNow().includes(a) || !isOu(a)) { if (ctx) tell(a, 'error', 'That singer is no longer on a track'); return; }
    const p = plugOf(a), st = p.state, next = written(st, ctx.session.part);
    if (!next) { tell(a, 'error', 'The change could not be written into the project'); return; }
    const e = SES.get(sesKey(a, ctx.key));
    if (next.data === st.data) { if (!jobs.has(a)) tell(a, 'ready', 'Up to date'); return; }
    putState(a, next.data);
    if (e && e.session === ctx.session) e.sig = partSig((readOf(KIND, { data: next.data }) || []).find(p => p.key === ctx.key)); // (what it is in the project now, read back)
    singSoon(a);
  }

  /* ---- the voices (the Voice panel; the strip's names) ---- */
  function voiceOf(targetId, partKey) {
    const a = trackOf(targetId), f = fmt();
    if (!a || !f || typeof f.voiceOf !== 'function') return null;
    try { return f.voiceOf(plugOf(a).state, partKey); } catch (e) { return null; }
  }
  function voiceParamDefs(targetId, partKey) { const a = trackOf(targetId), f = fmt(); try { return a && f && f.voiceParamDefs ? f.voiceParamDefs(plugOf(a).state, partKey) : []; } catch (e) { return []; } }
  function voiceParams(targetId, partKey) { const a = trackOf(targetId), f = fmt(); try { return a && f && f.voiceParams ? f.voiceParams(plugOf(a).state, partKey) : {}; } catch (e) { return {}; } }
  async function setVoiceParams(targetId, partKey, values) {
    const a = trackOf(targetId), f = fmt();
    if (!a || !f || typeof f.setVoiceParams !== 'function') throw plain('That singer is no longer on a track');
    const st = plugOf(a).state;
    let next = null;
    try { next = f.setVoiceParams({ data: st.data, ara: st.ara || null }, partKey, values); } catch (e) { next = null; }
    if (!next || typeof next.data !== 'string' || !next.data) throw plain('That setting could not be written into the project');
    if (next.data === st.data) return true;
    putState(a, next.data); // (the notes are as they were: the parts' sessions stay in step — partSig)
    tellTrack({ why: 'params', id: idOf(a), partKey, ids: obj(values) ? Object.keys(values) : [] });
    singSoon(a);
    return true;
  }

  /* ===================== the singing ===================== */
  const jobs = new Map(); // track → { n, ac, phase, words, frac, error }
  const soon = new Map(); // track → its timer (a sing waiting for the edits to stop)
  let jobN = 0;
  const BANKS = new Map(); // singer id (+ the account's content id for it) → Promise<cid> (one download a voice, whoever waits for it)
  const BPROG = new Map(); // singer id → how far its pack has come { frac (0 … 1, NaN: not known), words (the account's own: 'Getting <voice>… 43%') }
  const BWAIT = new Map(); // singer id → the sings waiting for its pack (each told how far it has come)
  function show(a, s) {
    if (s) jobs.set(a, s); else jobs.delete(a);
    const ev = Object.assign({ track: a }, s || { phase: null, words: '' });
    for (const fn of [...SL]) { try { fn(ev); } catch (e) {} }
    H('paint', a);
  }
  function singing(a) { const s = jobs.get(a); return s ? { phase: s.phase, words: s.words, frac: s.frac, error: s.error || null } : null; }
  function cancel(a) {
    const t = soon.get(a); if (t) { cT(t); soon.delete(a); }
    const j = jobs.get(a);
    if (j && j.ac) { try { j.ac.abort(); } catch (e) {} }
    if (j) show(a, null);
  }
  function singSoon(a) {
    const j = jobs.get(a);
    if (j && j.ac) { try { j.ac.abort(); } catch (e) {} } // (the newest edit wins: the sing on its way stops now)
    const t = soon.get(a); if (t) cT(t);
    const s = { n: ++jobN, ac: null, phase: 'wait', words: 'Singing…', frac: NaN };
    show(a, s);
    tell(a, 'rendering', s.words);
    soon.set(a, sT(() => { soon.delete(a); if (jobs.get(a) === s) sing(a, { why: 'edit', job: s }); }, W.sing));
  }
  const engineNow = async () => {
    let WS = env.engine || G.MAPWebSing || null;
    if (!WS) { try { WS = await H('engine'); } catch (e) { WS = null; } }
    if (!WS) WS = G.MAPWebSing || null;
    return WS && typeof WS.render === 'function' ? WS : null;
  };
  /* what the account knows of a voicebank — its map entry { id, cid, size, name, type, deps } (cloudsync.js bankOf) — or
     null (none yet, signed out: bankPack says why) */
  async function bankInfo(a, singer, C) {
    if (C && typeof C.bankOf === 'function') { try { const x = await C.bankOf(singer); if (obj(x)) return x; } catch (e) {} }
    return null;
  }
  const cidOf = async blob => { const f = env.cidOf || (G.MAPCloud && G.MAPCloud.contentIdOf); return typeof f === 'function' ? f(blob) : ''; };
  /* the voicebank of `singer` in the browser's store → its content id (downloaded once, whoever waits for it) */
  function bankFor(a, singer, name, WS, onWord, info0) {
    const C = H('cloud') || null, bk = singer + '\n' + ((info0 && info0.cid) || ''); // (another project's pack of a voice with the same id: another download)
    let p = BANKS.get(bk);
    if (!BWAIT.has(singer)) BWAIT.set(singer, new Set());
    BWAIT.get(singer).add(onWord);
    const told = () => { for (const fn of [...(BWAIT.get(singer) || [])]) { try { fn(); } catch (e) {} } };
    if (!p) {
      p = (async () => {
        const info = info0 !== undefined ? info0 : await bankInfo(a, singer, C);
        if (info && info.cid && typeof WS.hasBank === 'function') { try { if (await WS.hasBank(info.cid)) return info.cid; } catch (e) {} }
        if (!C || typeof C.bankPack !== 'function') throw plain(C ? WORDS.noBank : WORDS.signIn);
        if (typeof C.state === 'function') { let s = null; try { s = C.state(); } catch (e) { s = null; } if (s && s.signedIn === false) throw plain(WORDS.signIn); }
        BPROG.set(singer, { frac: NaN, words: '' });
        let blob = null;
        // (no signal: a pack on its way is everybody's — a newer edit's sing waits for the same one; the account's download
        // goes on while anyone waits)
        try { blob = await C.bankPack(singer, { onProgress: f => { BPROG.set(singer, { frac: fracOf(f), words: obj(f) && typeof f.words === 'string' ? f.words : '' }); told(); } }); }
        catch (e) { throw plain(bankWords(e, name)); }
        if (!blob) throw plain(WORDS.noBank);
        // (blob.stored: the browser keeps that pack already — an empty Blob, handed to addBank all the same, which finds its cid)
        const cid = (typeof blob.cid === 'string' && blob.cid) || (info && info.cid) || (await cidOf(blob)) || '';
        if (!cid) throw plain('Couldn\'t tell which voice ' + name + ' is');
        try { await WS.addBank(blob, { id: singer, cid }); }
        catch (e) { throw plain(e && e.words ? e.words : 'Couldn\'t keep ' + name + ' in this browser' + (e && e.message ? ': ' + e.message : '')); }
        return cid;
      })();
      BANKS.set(bk, p);
      p.then(() => BPROG.delete(singer), () => { BANKS.delete(bk); BPROG.delete(singer); });
    }
    const off = () => { const w = BWAIT.get(singer); if (w) { w.delete(onWord); if (!w.size) BWAIT.delete(singer); } };
    p.then(off, off);
    return p;
  }
  const aborted = (s, a) => !s.ac || s.ac.signal.aborted || jobs.get(a) !== s;
  /* Sing the track here: its project's every track with notes, each sung, mixed, put in its place, swapped in, marked,
     the project saved. → Promise<bool>: the new sound is in */
  async function sing(a, o) {
    o = o || {};
    if (!a || !isOu(a) || !tracksNow().includes(a)) return false;
    const t = soon.get(a); if (t) { cT(t); soon.delete(a); }
    const was = jobs.get(a);
    if (was && was !== o.job && was.ac) { try { was.ac.abort(); } catch (e) {} } // (the newest wins)
    const s = o.job && jobs.get(a) === o.job ? o.job : { n: ++jobN, phase: 'wait', words: 'Singing…', frac: NaN };
    s.ac = typeof AbortController === 'function' ? new AbortController() : { signal: { aborted: false }, abort() { this.signal.aborted = true; } };
    s.error = null;
    show(a, s); // (this one is the track's sing from here on: an older one is stopped)
    const word = (phase, words, frac) => { if (aborted(s, a)) return; s.phase = phase; s.words = words; s.frac = frac; show(a, s); tell(a, phase === 'error' ? 'error' : 'rendering', words); };
    word('wait', 'Singing…', NaN);
    try {
      const f = fmt();
      if (!f) throw plain(WORDS.noEngine);
      const st = plugOf(a).state, data = st.data, parts = readOf(KIND, st) || [];
      // the project's tracks that have notes (a muted one sings nothing), each with what sings it
      const byTn = new Map();
      for (const p of parts) {
        const x = p.extra || {}, tn = Number.isInteger(x.tn) ? x.tn : +(/^ou:(\d+):/.exec(p.key) || [])[1];
        if (!Number.isInteger(tn) || x.mute || !(p.notes || []).length) continue;
        if (!byTn.has(tn)) byTn.set(tn, { tn, bus: Number.isInteger(x.bus) ? x.bus : tn >= 1 && tn <= 16 ? tn : 0, key: p.key, voice: null });
      }
      const sings = [...byTn.values()].sort((x, y) => x.tn - y.tn);
      for (const x of sings) {
        try { x.voice = f.voiceOf(st, x.key); } catch (e) { x.voice = null; }
        if (!x.voice || !x.voice.raw || !x.voice.raw.singer) throw plain(WORDS.noVoice);
        const ty = String(x.voice.raw.type || 'utau');
        if (ty !== 'utau' && ty !== 'diffsinger') throw plain('“' + x.voice.name + '” is ' + (ty === 'enunu' ? 'an ENUNU' : 'a ' + ty.toUpperCase()) + ' voice: the website sings UTAU and DiffSinger voices only'); // (said before anything is loaded)
      }
      const WS = sings.length ? await engineNow() : null;
      if (aborted(s, a)) return false;
      if (sings.length && !WS) throw plain(WORDS.noEngine);
      if (WS && typeof WS.can === 'function') {
        let can = null;
        try { can = await WS.can(); } catch (e) { can = null; }
        if (aborted(s, a)) return false;
        for (const x of sings) {
          const ty = String(x.voice.raw.type || 'utau');
          if (ty === 'diffsinger' && can && can.diffsinger === false) throw plain(WORDS.noDiff);
          if (ty === 'utau' && can && can.utau === false) throw plain(can.why ? WORDS.noUtau + ': ' + can.why : WORDS.noUtau);
        }
      }
      // the voices: each pack into the browser once
      const banks = {};
      for (const x of sings) {
        const singer = x.voice.raw.singer;
        if (banks[singer]) continue;
        const info = await bankInfo(a, singer, H('cloud') || null); // (the account's name for the voice, where it has one: its own, not its folder's)
        if (aborted(s, a)) return false;
        const name = (info && typeof info.name === 'string' && info.name.trim()) || x.voice.name || singer;
        const tellBank = () => { const b = BPROG.get(singer) || { frac: NaN, words: '' }; word('bank', b.words || 'Getting ' + name + '…' + pct(b.frac), b.frac); };
        tellBank();
        const cid = await bankFor(a, singer, name, WS, tellBank, info);
        if (aborted(s, a)) return false;
        banks[singer] = cid;
      }
      // the singing: track by track, the words over all of them
      const rate = +H('rate') > 0 ? Math.round(+H('rate')) : 44100, outs = [], ustx = sings.length ? ustxOf({ data }) : '';
      for (let k = 0; k < sings.length; k++) {
        const x = sings[k], at = f0 => { const g = (k + (Number.isFinite(f0) ? Math.max(0, Math.min(1, f0)) : 0)) / sings.length; word('sing', 'Singing…' + pct(g), g); };
        at(0);
        const r = await WS.render({ ustx, track: x.tn, banks, rate }, { onProgress: f0 => at(fracOf(f0)), signal: s.ac.signal });
        if (aborted(s, a)) return false;
        if (!r || !r.wav) throw plain('Couldn\'t sing “' + labelOf(a) + '”');
        const bytes = new Uint8Array(await r.wav.arrayBuffer());
        if (aborted(s, a)) return false;
        const w = readWav(bytes);
        if (!w) throw plain('Couldn\'t read the sound sung for “' + labelOf(a) + '”');
        outs.push({ bus: x.bus, bytes, w, rate: +r.rate || w.rate, start: Number.isFinite(+r.start) ? +r.start : 0, warnings: Array.isArray(r.warnings) ? r.warnings : [] });
      }
      word('sing', 'Singing… 100%', 1);
      const t0 = +H('trackStart', a) || 0, m = mixOut(outs, busMixOf(a._ptrack.strips), t0, rate);
      if (aborted(s, a)) return false;
      const old = a._file, file = new File([m.bytes], (old && old.name) || labelOf(a) + '.wav', { type: 'audio/wav', lastModified: Math.max(now(), ((old && old.lastModified) || 0) + 1) });
      if (!plugOf(a) || plugOf(a).state.data !== data) return false; // (the project changed while it sang: a newer sing has it — that change stopped this one)
      if (a._gone || !tracksNow().includes(a)) { show(a, null); return false; } // (the track went, or another project was opened, while it sang: nothing to put it in)
      const ok = !!(await H('swap', a, file));
      if (aborted(s, a)) return false;
      if (!ok) throw plain(WORDS.noSwap);
      if (plugOf(a).state.data === data) a._ptrack.sig = 'web'; // (sung HERE, of what it holds now: never a sound's own sig — those are hex)
      show(a, null);
      tell(a, 'ready', 'Up to date');
      const warn = [].concat(...outs.map(x => x.warnings)).filter(Boolean);
      if (warn.length) say('Sung “' + labelOf(a) + '”, ' + String(warn[0]) + (warn.length > 1 ? ' (and ' + (warn.length - 1) + ' more)' : ''), 5000);
      DIRTY.delete(a);
      try { await H('save'); } catch (e) {}
      return true;
    } catch (e) {
      if (aborted(s, a)) return false;
      const words = (e && e.words) || (e && e.name === 'AbortError' ? '' : 'Couldn\'t sing “' + labelOf(a) + '”' + (e && e.message ? ': ' + e.message : ''));
      if (!words) { show(a, null); return false; }
      s.phase = 'error'; s.words = words; s.frac = NaN; s.error = words; s.ac = null;
      show(a, s);
      tell(a, 'error', words);
      if (DIRTY.has(a) && tracksNow().includes(a)) { DIRTY.delete(a); try { await H('save'); } catch (e2) {} } // (its edits are kept all the same: in the account the desktop app sings them — its recording says it is not of them, 'mix')
      return false;
    }
  }

  function on(what, fn) {
    if (typeof fn !== 'function') return () => {};
    const S = what === 'status' ? L : what === 'track' ? TL : what === 'sing' ? SL : null;
    if (!S) return () => {};
    S.add(fn);
    return () => S.delete(fn);
  }

  return { targets, open, close, settle, holds, on, off: (what, fn) => { L.delete(fn); TL.delete(fn); SL.delete(fn); }, status: () => last,
    readOf, voiceOf, voiceParamDefs, voiceParams, setVoiceParams,
    get session() { return cur ? cur.session : null; }, get target() { return cur ? targetOfCtx(cur) : null; },
    // the singing
    sing, singing, cancel, isOu, missing, ouTracks, written, WAIT: W, web: true };
}

const pure = { ouAt, isOu, missing, readWav, writeWav, resample, weights, busMixOf, mixOut, ustxOf, noBankErr, bankWords, WORDS, OU_ID };
const onSite = typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.build === 'mobile';
const api = onSite ? make() : null;
if (typeof module === 'object' && module && module.exports) module.exports = Object.assign({ make }, pure);
if (api && typeof window !== 'undefined') { window.MAPVocalPipe = api; window.MAPWebSingEdit = api; } // (the website only: the desktop app's page never loads this file, and never takes it for its own pipe)
})();
