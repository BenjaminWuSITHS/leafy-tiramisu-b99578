/* Multi Audio Player — the vocal editor's Voice panel (1.0.29, studio): window.MAPVoicePanel. A panel of the Edit mode on
   the piano roll (vocaleditui.js: MAPVocalUI.registerPanel, key K).
   (1.0.29, side panels — v129-notes/briefs/sv2-panels.md) It is Synthesizer V Studio 2's Voice panel now: in the editor's
   side column (the microphone in the bar of icons at the right), with Studio 2's sections — the SAME for every singer:
   VOICE (the voice selector: picture, name, the list's arrow = Change voice…; Version; Preset) · LANGUAGE (+ Consonants)
   · UNISON · VOCAL MODE (a mode's pitch / timbre / pronunciation behind its "+") · STYLE · PARAMETERS (the shared ones
   first, under their shared names; a "~" where the Parameter panel has points) · TUNING · the singer's own other
   sections · SCALE (the editor's Scale Mode). Where a setting goes: its def's `section` (the adapters'); what a singer
   has nothing for stays in its place, grayed, with the core's one plain line (MAPVocalUI.side.facts: MAPVocalEdit.caps /
   capsWhy — "VOCALOID7 has no vocal modes: it has styles"). What follows is as before:
   - the voice that sings the part being edited: its picture, name, maker, languages and the singer it belongs to
     (Synthesizer V, VOCALOID, VoiSona);
   - Change voice…: the voice picker (voicepicker.js, MAPVoicePicker.open) → MAPVocalPipe.setVoice — any installed
     voice; one of another singer swaps the track's plugin, and the editor goes on with the same track
     (MAPVocalUI.during);
   - the voice's own settings, as its format names them (MAPVocalPipe.voiceParamDefs: Synthesizer V's vocal modes, tone
     and language; VOCALOID's style presets; VoiSona's singer settings): a number is a slider with a box and its unit,
     a choice a list, a yes / no a switch, a text a box → MAPVocalPipe.setVoiceParams. A setting whose value isn't known
     shows "—"; one that is on its way to the singer is marked until it is in; while the voice itself is being changed
     everything is off.
   (1.1.1, voice) The voice list opens as a popup beside this column (voicepicker.js's side popup: MAPVocalUI.pickSide),
   not over the whole screen, as Studio 2's does.
   A part with no singer (a score's part): where the app can make vocal tracks, Select a voice… — (1.1.1) the voice
   picked sings THAT part: its notes become the voice's vocal track (MAPVocalUI.newVocal({ part: true })); where it can't — a
   browser, no plugins — the panel is a PREVIEW, and says so: a made-up voice (MAPVoiceCatalog.standIn(), else this
   file's own), made-up settings, kept only while the page is open; nothing sings them. So the panel can be looked at
   and tried anywhere.
   Stand-ins, each used only where the real thing is missing: MAPVoiceCatalog (this file's two made-up voices),
   MAPVoicePicker (a plain list in a small dialog), the pipe's voice calls (the format's own voiceOf / voiceParamDefs /
   voiceParams read from the plugin's state, shown but not changeable).
   The look is Studio 2's dark side panel in both of the app's themes (the column's kit: MAPVocalUI.side.kit).
   One file for the page and for Node (module.exports: the plain parts, and attach(ui) for the tests). */
(function () {
'use strict';

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
P.LANGS = { ja: 'Japanese', en: 'English', zh: 'Chinese', cmn: 'Chinese', yue: 'Cantonese', ko: 'Korean', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian' };
P.langName = l => { const c = String(l == null ? '' : l).trim().toLowerCase().replace(/_/g, '-').split('-')[0]; return P.LANGS[c] || (c ? c.toUpperCase() : ''); };
P.STAND_VOICES = [
  { engine: 'synthv', id: 'stand-1', name: 'Made-up Voice A', vendor: 'Stand-in', languages: ['ja', 'en'], version: '1', picture: false, modes: ['Soft', 'Power'], styles: [], raw: null },
  { engine: 'vocaloid', id: 'stand-2', name: 'Made-up Voice B', vendor: 'Stand-in', languages: ['en'], version: '1', picture: false, modes: [], styles: [{ id: 's1', name: 'Plain' }], raw: null },
];
/* (1.1.1, singer) UNISON, as Studio 2's Voice panel has it: Singers (1 … 16: how many sing the part together) and
   Spacing (how far apart they stand) — the ids and ranges vefmt-sv.js reads and writes (choirNumStems,
   choirSeatingSeparation); the made-up voice of the preview and the grayed section use the same. */
P.UNISON = [
  { id: 'choirNumStems', label: 'Singers', kind: 'number', section: 'Unison', min: 1, max: 16, def: 1, unit: '', step: 1 },
  { id: 'choirSeatingSeparation', label: 'Spacing', kind: 'number', section: 'Unison', min: 0, max: 1, def: 0.7, unit: '', step: 0.01 },
];
/* which of a voice's settings are Unison's singers and spacing (by id: the adapters' own names) */
P.isSingers = id => /NumStems$|^unisonSingers$|^~us$/.test(String(id));
P.isSpacing = id => /SeatingSeparation$|^unisonSpacing$|^~up$/.test(String(id));
/* Where the singers stand, as the section's picture shows them (n singers, spacing 0 … 1): → [{ x, y, r }] in a box
   160 × 64 — one row of up to 8 in front, the rest behind them (smaller, between); farther apart as the spacing grows. */
P.seats = (n, spacing) => {
  n = Math.max(1, Math.min(16, Math.round(+n) || 1));
  const sp = Math.max(0, Math.min(1, isFinite(+spacing) ? +spacing : 0.7)), front = Math.min(n, 8), back = n - front, out = [];
  const row = (k, y, r) => { const w = Math.min(150 - 2 * r, (k - 1) * (2 * r + 2 + 22 * sp)); for (let i = 0; i < k; i++) out.push({ x: Math.round((80 + (k > 1 ? (i / (k - 1) - 0.5) * w : 0)) * 10) / 10, y, r }); };
  if (back) row(back, 24, 5);
  row(front, back ? 42 : 36, back ? 6.5 : 8);
  return out;
};
/* (1.1.1, singer) PRESETS — Studio 2's Preset menu (Save to New Preset, Save, a preset picked, its trash button, Reset),
   done by the editor for every singer: a preset is the voice's settings of Unison, Vocal Mode, Parameters and Tuning
   (Studio 2's manual: those) and a singer's own others (VOCALOID's Style …) — never its language or consonants —, kept
   by this app on this computer for each voice (its singer and name), as Studio 2 keeps its presets for each voice.
   Studio 2's own presets are files in its settings folder whose shape is not known here (there are none on this PC):
   they are not read, and this app's are not written there. Reset: every one of those settings back to its default. */
P.PRESET_SKIP = ['Voice', 'Language', 'Consonants'];
P.presetDefs = (defs, sectionOf) => (Array.isArray(defs) ? defs : []).filter(d => d && d.id != null && P.kindOf(d) !== 'text' && !P.PRESET_SKIP.includes(String((sectionOf ? sectionOf(d) : d.section) || '')));
P.voiceKey = (v, kind) => { const n = v && v.name != null ? String(v.name).trim() : ''; return n ? String((v && v.engine) || kind || '') + '|' + n : ''; };
/* the values a preset keeps: each of its settings as the panel shows it now */
P.presetOf = (defs, vals) => { const o = {}; for (const d of defs) { const s = P.shown(d, vals); if (s.v != null && s.v !== '') o[d.id] = s.v; } return o; };
/* what to send so the settings are as `want` says (null: Reset — each one's default) → { id: value }, only what differs */
P.presetSend = (defs, vals, want) => {
  const o = {};
  for (const d of defs) {
    if (want && !Object.prototype.hasOwnProperty.call(want, d.id)) continue;
    let w = want ? want[d.id] : d.def;
    if (w == null) continue;
    if (P.kindOf(d) === 'number') { if (!isFinite(+w)) continue; w = P.clamp(d, w); }
    const now = P.shown(d, vals).v;
    if (!(now === w || (typeof now === 'number' && typeof w === 'number' && Math.abs(now - w) < 1e-9) || (now != null && String(now) === String(w)))) o[d.id] = w;
  }
  return o;
};
/* the store: { [voice key]: [{ name, values }] } (names in their order) */
P.presetList = (store, vk) => (store && Array.isArray(store[vk]) ? store[vk].filter(x => x && typeof x.name === 'string' && x.name && x.values && typeof x.values === 'object') : []);
P.presetPut = (store, vk, name, values) => {
  const s = Object.assign({}, store || {}), n = String(name).trim().slice(0, 60), L = P.presetList(s, vk).filter(x => x.name !== n);
  L.push({ name: n, values: Object.assign({}, values) });
  s[vk] = L.sort((a, b) => a.name.localeCompare(b.name));
  return s;
};
P.presetDrop = (store, vk, name) => { const s = Object.assign({}, store || {}), L = P.presetList(s, vk).filter(x => x.name !== name); if (L.length) s[vk] = L; else delete s[vk]; return s; };
/* the made-up settings of the preview: Studio 2's sections with a few of each kind ((1.0.29, side panels) by section;
   a made-up Synthesizer V voice has them all, another singer's only some — so the grayed lines can be seen too) */
P.standDefs = voice => {
  const langs = voice && voice.languages && voice.languages.length ? voice.languages : ['en'], modes = voice && Array.isArray(voice.modes) ? voice.modes : [], styles = voice && Array.isArray(voice.styles) ? voice.styles : [];
  const sv = !voice || /^synthv/.test(String(voice.engine || 'synthv'));
  const num = (id, label, section, min, max, def, unit, step, common) => Object.assign({ id, label, kind: 'number', section, min, max, def, unit, step }, common ? { common } : {});
  const out = [{ id: 'language', label: 'Language', kind: 'choice', section: 'Language', def: langs[0], choices: langs.map(l => ({ value: l, label: P.langName(l) })) }];
  if (sv) out.push(num('consonantStrength', 'Strength', 'Consonants', 0, 2, 1, '×', 0.05), num('consonantDuration', 'Duration', 'Consonants', 0, 2, 1, '×', 0.05), ...P.UNISON.map(u => Object.assign({}, u))); // ((1.1.1, singer) Unison as Studio 2 has it: vefmt-sv.js UNISON)
  for (const m of modes) out.push(num('vm:' + m, String(m).replace(/_/g, ' '), 'Vocal Mode', 0, 150, 0, '%', 5));
  if (styles.length) out.push({ id: 'style', label: 'Style', kind: 'choice', section: 'Style', def: styles[0].id, choices: styles.map(s => ({ value: s.id, label: s.name })) });
  out.push(num('loudness', 'Loudness', 'Parameters', -12, 12, 0, 'dB', 0.1, 'loudness'), num('tension', 'Tension', 'Parameters', -1, 1, 0, '', 0.01, 'tension'), num('breath', 'Breathiness', 'Parameters', -1, 1, 0, '', 0.01, 'breathiness'),
    num('gender', 'Gender', 'Parameters', -1, 1, 0, '', 0.01, 'gender'), num('tone', 'Tone shift', 'Parameters', -600, 600, 0, 'cents', 10, 'tone'));
  if (sv) out.push(num('pitchShift', 'Pitch shift', 'Tuning', -50, 50, 0, 'cents', 1), num('keyShift', 'Key shift', 'Tuning', -12, 12, 0, 'st', 1));
  out.push({ id: 'smooth', label: 'Smooth joins', kind: 'bool', section: 'Parameters', def: true }, { id: 'memo', label: 'Note to yourself', kind: 'text', section: 'Parameters', def: '' });
  return out;
};
P.kindOf = d => (d && (d.kind === 'choice' || d.kind === 'bool' || d.kind === 'text') ? d.kind : 'number');
/* a number as the setting takes it: inside min … max, on its step (counted from min), no rounding dust */
P.clamp = (d, v) => {
  v = +v;
  if (!isFinite(v)) return typeof d.def === 'number' ? d.def : typeof d.min === 'number' ? d.min : 0;
  const lo = typeof d.min === 'number' ? d.min : -Infinity, hi = typeof d.max === 'number' ? d.max : Infinity, st = d.step > 0 ? d.step : 0;
  v = Math.min(hi, Math.max(lo, v));
  if (st) { const base = isFinite(lo) ? lo : 0; v = Math.min(hi, base + Math.round((v - base) / st) * st); }
  return Math.round(v * 1e6) / 1e6;
};
P.stepOf = d => (d.step > 0 ? d.step : typeof d.min === 'number' && typeof d.max === 'number' && d.max > d.min ? (d.max - d.min) / 100 : 1);
/* the value a control shows: { v, unset } — unset: the singer gave none (its default is shown, faintly) */
P.shown = (d, vals) => {
  const has = vals && Object.prototype.hasOwnProperty.call(vals, d.id) && vals[d.id] != null, k = P.kindOf(d);
  let v = has ? vals[d.id] : d.def;
  if (k === 'number') v = v == null || !isFinite(+v) ? null : +v;
  else if (k === 'bool') v = !!v;
  else if (k === 'choice') { const cs = Array.isArray(d.choices) ? d.choices : []; if (v == null || !cs.some(c => String(c.value) === String(v))) v = has ? v : cs.length ? cs[0].value : ''; }
  else v = v == null ? '' : String(v);
  return { v, unset: !has };
};
/* what makes the panel's controls anew when it changes: whose they are and which settings there are */
P.sig = (who, voice, defs) => { try { return JSON.stringify([who, voice ? [voice.engine, voice.id == null ? '' : voice.id, voice.name] : null, (defs || []).map(d => [d.id, d.label, d.section || '', d.common || '', P.kindOf(d), d.min, d.max, d.step, d.unit, (d.choices || []).map(c => [c.value, c.label])])]); } catch (e) { return String(Math.random()); } };
P.voiceLines = (v, engine) => [[engine || '', v && v.vendor ? String(v.vendor) : ''].filter(Boolean).join(', '), ((v && Array.isArray(v.languages) ? v.languages : []).map(P.langName).filter(Boolean)).join(', ')].filter(Boolean); // (the program and its maker; the languages: a line each in the Studio's side bar)
P.voiceLine = (v, engine) => P.voiceLines(v, engine).join(', ');

/* ===================================================================== the page ==================================== */
const W = () => (typeof window !== 'undefined' ? window : {});
const S = { ui: null, api: null, root: null, sig: '', subs: new Set(), rows: new Map(), pend: new Map(), want: new Map(), busy: false, open: false, stand: { voice: new Map(), vals: new Map() }, el: {}, err: '',
  presetNow: new Map() }; // ((1.1.1, singer) presetNow: voice key → the preset picked last)
const pipe = () => W().MAPVocalPipe || null;
const cat = () => W().MAPVoiceCatalog || null;
const fmt = k => (W().MAPVocalFormats || {})[k] || null;
function mk(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }
const words = (e, fb) => (e && typeof e.words === 'string' && e.words ? e.words : fb);

/* What the panel is about now: the part being edited, its singer if it has one, and how its voice is reached.
   mode 'real': the pipe's calls · 'read': the format's own, from the plugin's state (shown, not changeable) ·
   'make': no singer, the app can make vocal tracks · 'preview': no singer, nothing to make one with · null: no part */
function about() {
  const ui = S.ui, part = ui && ui.part;
  if (!ui || !ui.active || !part) return { mode: null };
  const id = ui.targetId, p = pipe(), key = part.key;
  if (id != null) {
    const c = (ui.parts ? ui.parts() : []).find(x => x.v === ui.choice) || null, T = c && c.target ? c.target : null, kind = (T && T.kind) || part.kind;
    if (p && typeof p.voiceParamDefs === 'function' && typeof p.setVoiceParams === 'function') return { mode: 'real', who: 'p:' + id + '\n' + key, id, key, kind, T, label: c ? c.label : '' }; // ((1.1.5, solid round 3) T: its singer's state, for the singer's own question on a change of voice (styleAsk)
    return { mode: 'read', who: 'r:' + id + '\n' + key, id, key, kind, T, label: c ? c.label : '' };
  }
  if (p && typeof p.newTrack === 'function' && W().MAPVoicePicker && ui.newVocal) return { mode: 'make', who: 'm:' + key, key, kind: 'score' };
  return { mode: 'preview', who: 's:' + key, key, kind: 'score' };
}
function standList() { const C = cat(); try { const l = C && typeof C.standIn === 'function' ? C.standIn() : null; if (Array.isArray(l) && l.length) return l; } catch (e) {} return P.STAND_VOICES; }
/* ((1.1.5, speed) THE VOICE AND ITS SETTINGS ARE ASKED ONCE A CHANGE OF THEM, NOT ONCE AN EDIT. The open panel asked the
   singer for the voice, its settings' list and their values at every render — every note edited ('change'), and every
   700 ms besides — and each ask read the singer's whole project (three reads of a big Studio 2 project an edit). Now the
   answer is kept (FC) for the part and the editor's word on its voice (S.vver: up at 'voice', 'part', 'mode' — a voice
   or a setting changed, here, in the singer's own window, by the pipe) and the state it was read from; a state that is
   only newer (a note edit written) keeps it while the edits come and asks again once the state stands still (FC_CALM —
   the panel looks every 700 ms), so the values shown always come to be the singer's. fresh: asked now, whatever was
   kept — what the user does here (Change voice, a preset, an undo step's "before") goes by what the singer holds. */
const FC = { key: '', st: null, d: undefined, a: null, F: null, seen: null, seenAt: 0, first: 0 }, FC_CALM = 400; // (st, seen: state OBJECTS — a big project's text is compared only once it stands still, and then once)
const stale = () => { S.vver = (S.vver || 0) + 1; }; // (a change sent from here went in, or failed: asked again)
function facts(A, fresh) { // → { voice, defs, vals, can: the settings can be changed } (kept: read only)
  if (!A || (A.mode !== 'real' && A.mode !== 'read') || !A.T || !A.T.it) return facts0(A);
  const st = A.T.it.state, key = A.mode + '\n' + A.who + '\n' + (S.vver || 0), t = Date.now();
  if (!fresh && FC.F && FC.key === key) {
    if (FC.st === st) return FC.F;
    if (FC.seen !== st) { FC.seen = st; FC.seenAt = t; if (!FC.first) FC.first = t; } // (first: when a state other than the one read was first seen)
    if (t - FC.seenAt < FC_CALM && t - FC.first < 2000) return FC.F; // (another state, just now: as it was until it stands still — 2 s at most)
    const d = st ? st.data : undefined, a = st ? st.ara || null : null;
    if (FC.d === d && FC.a === a) { FC.st = st; FC.d = d; FC.first = 0; return FC.F; } // (the same text, read again: as it was)
  }
  const F = facts0(A);
  Object.assign(FC, { key, st, d: st ? st.data : undefined, a: st ? st.ara || null : null, F, seen: st, seenAt: t, first: 0 });
  return F;
}
function facts0(A) {
  const p = pipe(), none = { voice: null, defs: [], vals: {}, can: false };
  try {
    if (A.mode === 'real') {
      let v = null;
      try { v = typeof p.voiceOf === 'function' ? p.voiceOf(A.id, A.key) : null; } catch (e) { v = null; }
      if (!v || typeof v.then === 'function') v = S.ui.voice && S.ui.voice.now ? S.ui.voice.now() : null;
      return { voice: v, defs: p.voiceParamDefs(A.id, A.key) || [], vals: (typeof p.voiceParams === 'function' ? p.voiceParams(A.id, A.key) : null) || {}, can: true };
    }
    if (A.mode === 'read') {
      const f = fmt(A.kind), st = A.T && A.T.it && A.T.it.state && A.T.it.state.data ? { data: A.T.it.state.data, ara: A.T.it.state.ara || null } : null;
      const v = S.ui.voice && S.ui.voice.now ? S.ui.voice.now() : null;
      if (!f || !st) return Object.assign(none, { voice: v });
      return { voice: v, defs: (typeof f.voiceParamDefs === 'function' ? f.voiceParamDefs(st, A.key) : null) || [], vals: (typeof f.voiceParams === 'function' ? f.voiceParams(st, A.key) : null) || {}, can: false };
    }
    if (A.mode === 'preview') {
      const v = S.stand.voice.get(A.key) || standList()[0];
      return { voice: v, defs: P.standDefs(v), vals: S.stand.vals.get(A.key) || {}, can: true };
    }
  } catch (e) {}
  return none;
}

/* ((1.1.5, voicematch) The user: "Should the Voice panel also say when a part's voice isn't installed?" — "Yes, add it".
   A part whose singer holds a voice that is not on this computer (a file opened with Edit names one you don't have, and
   Cancel kept it; a project from another computer) says so under the voice, with what to do: the voice above opens the
   list, the closest voices first (voicepicker.js: a current voice that can't sing is its own "closest" target). Which
   voices are here: the voice catalog's list, as Edit asks it (pluginui.js askMissing) — usable, found, a trial not ended,
   the same voice (voicepicker.js same). Not said where it can't be told: no catalog, its list not in yet, a Studio 2
   voice without the Dreamtonics account (its catalog lists none of Studio 2's own then), a singer the catalog has no
   voices of at all. The list is asked again at most every CAT_MS (a voice installed meanwhile). → the words, or '' */
const CAT_MS = 30000;
function catList() {
  const C = cat();
  if (!C || typeof C.list !== 'function') return null;
  const t = Date.now();
  if (!S.catBusy && (!S.catAt || t - S.catAt >= CAT_MS)) {
    S.catBusy = true;
    let p;
    try { p = Promise.resolve(C.list()); } catch (e) { p = Promise.resolve(null); }
    p.then(l => { S.cat = Array.isArray(l) ? l : S.cat || null; }, () => {}).then(() => { S.catBusy = false; S.catAt = Date.now(); if (S.open) { try { render(); } catch (e) {} } });
  }
  return S.cat || null;
}
function missingNote(v) {
  if (!v || typeof v !== 'object' || !v.name || !v.engine) return '';
  const list = catList(), C = cat();
  if (!Array.isArray(list) || !list.length) return '';
  const VP = W().MAPVoicePicker, pure = VP && VP.pure ? VP.pure : {};
  if (typeof pure.same !== 'function') return '';
  const eng = String(v.engine), sv = e => e === 'synthv' || e === 'synthv1';
  if (!list.some(x => x && (x.engine === eng || (sv(x.engine) && sv(eng))))) return ''; // (the catalog knows no voice of this singer: it can't be told)
  if (eng === 'synthv') { let acct = null; try { acct = C && typeof C.info === 'function' ? (C.info() || {}).sv2Account || null : null; } catch (e) { acct = null; } if (!acct) return ''; }
  const ended = x => (typeof pure.expiredV === 'function' ? pure.expiredV(x) : false);
  if (list.some(x => x && !(x.plugin && x.plugin.installed === false) && x.found !== false && !ended(x) && pure.same(x, v))) return '';
  return '“' + String(v.name) + '” isn\'t installed on this computer, so this part may not sing. Pick another: the closest come first.';
}

/* ---- the panel's own elements ((1.0.29, side panels) in the editor's side column, made of its kit: MAPVocalUI.side.kit) ---- */
const KIT = () => (S.ui && S.ui.side && S.ui.side.kit) || null;
const UP = () => (S.ui && S.ui.pure) || {};
const MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M9 21h6"/>';
function styles() {
  if (S.el.style || !document.head) return;
  const st = S.el.style = mk('style');
  st.id = 'vp-style';
  // ((1.1.1) every rule inside the panel (.vp): the voice picker (voicepicker.js) has its own .vp-sel, .vp-name, .vp-pic
  // and .vp-msg — this panel's .vp-sel{width:100%} made the picker's chosen row 8 px too wide (a scrollbar under its
  // list) and its text light gray in the light theme)
  st.textContent = [
    '.vp{display:flex;flex-direction:column}',
    '.vp .vp-who{display:flex;flex-direction:column;gap:8px;padding:2px 12px 12px}',
    '.vp .vp-sel{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:4px 8px 4px 4px;border:1px solid var(--line);box-sizing:border-box;border-radius:6px;background:var(--surface);color:var(--fg);font:inherit;cursor:pointer;text-align:left;transition:border-color .12s}',
    '.vp .vp-sel:hover:not(:disabled){border-color:var(--accent)}',
    '.vp .vp-sel:disabled{cursor:default}',
    '.vp .vp-picbox{display:flex;flex:none}',
    '.vp .vp-pic{width:44px;height:44px;border-radius:4px;flex:none;object-fit:cover;background:color-mix(in srgb,var(--fg) 8%,var(--surface));display:flex;align-items:center;justify-content:center;font-size:1.2rem;font-weight:700;color:var(--muted)}',
    '.vp .vp-name{flex:1 1 auto;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.vp .vp-none .vp-name{font-weight:600}',
    '.vp .vp-dd{width:7px;height:7px;border:solid var(--muted);border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg);flex:none;margin-right:4px}',
    '.vp .vp-line{color:var(--muted);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.vp .vp-line:empty{display:none}',
    '.vp .vp-warn{margin:0;padding:5px 8px;border-radius:6px;color:var(--fg);background:color-mix(in srgb,#d9a514 22%,var(--surface));border:1px solid color-mix(in srgb,#d9a514 45%,var(--line));font-size:11.5px}.vp .vp-warn[hidden]{display:none}',
    '.vp .vp-msg{margin:0;color:var(--muted);font-size:11.5px}',
    '.vp .vp-msg b{color:var(--fg);font-weight:600}',
    '.vp .vp-two{display:flex;gap:6px}.vp .vp-two>*{flex:1 1 0;min-width:0}',
    '.vp .vp-mode{display:flex;align-items:flex-end;gap:6px}.vp .vp-mode>.vs-row{flex:1 1 auto}',
    '.vp .vp-plus{width:18px;height:18px;padding:0;border:1px solid var(--line);box-sizing:border-box;border-radius:4px;background:var(--surface);color:var(--muted);font:inherit;line-height:1;cursor:pointer;flex:none}.vp .vp-plus svg{width:10px;height:10px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round}.vp .vp-plus[aria-expanded=true] path:not(:first-child){display:none}.vp .vp-plus:hover{border-color:var(--accent);color:var(--fg)}',
    '.vp .vp-subs{display:flex;flex-direction:column;gap:9px;padding-left:12px;border-left:1px solid var(--line)}.vp .vp-subs[hidden]{display:none}',
    '.vp .vp-ask{display:flex;gap:4px}.vp .vp-ask[hidden]{display:none}.vp .vp-ask input{flex:1 1 auto;min-width:0;height:22px;padding:0 6px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--fg);font:inherit;-webkit-user-select:text;user-select:text}.vp .vp-ask .vs-btn{flex:none}', // ((1.1.1, singer) a new preset's name)
    '.vp .vp-seat{display:block;width:100%;height:64px;border-radius:6px;background:var(--surface);border:1px solid var(--line);box-sizing:border-box;color:var(--accent)}.vp .vp-seat.off{color:color-mix(in srgb,var(--muted) 55%,transparent)}', // ((1.1.1, singer) Unison's picture)
    '.vp-dlg{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,#000 45%,transparent)}',
    '.vp-dlg>div{width:min(360px,86vw);max-height:70vh;overflow:auto;padding:14px;border-radius:14px;background:var(--surface);color:var(--fg);border:1px solid var(--line);display:flex;flex-direction:column;gap:6px;font-size:.84rem}',
    '.vp-dlg button{height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:inherit;text-align:left;cursor:pointer}',
    '.vp-dlg button:hover,.vp-dlg button[aria-current=true]{border-color:var(--accent)}',
  ].join('\n');
  document.head.appendChild(st);
}
function root() {
  if (S.root) return S.root;
  const host = S.ui && S.ui.panelEl ? S.ui.panelEl('voice') : null;
  if (!host || !KIT()) return null;
  styles();
  const r = S.root = mk('div', 'vp');
  host.appendChild(r);
  return r;
}

/* ((1.2) a VOCALOID voice's name with its bank's real version, "Name [V6]" (voicepicker.js shownName; without that
   file: from the catalog's tag or the project's own record) */
function shownVoice(v) {
  const n = String(v && v.name != null ? v.name : '');
  try { const pk = W().MAPVoicePicker; if (pk && pk.pure && typeof pk.pure.shownName === 'function') return pk.pure.shownName(v); } catch (e) {}
  // ((1.1.10) an OpenUtau voicebank's kind the same way: "Name [UTAU]", "Name [DiffSinger]", "Name [ENUNU]"
  const OU = { utau: 'UTAU', diffsinger: 'DiffSinger', enunu: 'ENUNU', voicevox: 'VOICEVOX', vogen: 'Vogen' };
  const k = v && v.engine === 'openutau' ? (typeof v.tag === 'string' && Object.values(OU).includes(v.tag) ? v.tag : OU[String((v.raw && typeof v.raw === 'object' && v.raw.type) || '').toLowerCase()] || 'UTAU')
    : v && v.engine === 'vocaloid' ? (typeof v.tag === 'string' && /^V\d$/.test(v.tag) ? v.tag : v.raw && Number.isInteger(+v.raw.vocaloid) && +v.raw.vocaloid >= 2 && +v.raw.vocaloid <= 9 ? 'V' + +v.raw.vocaloid : '') : '';
  return k && n ? n + ' [' + k + ']' : n;
}
/* ---- Change voice…, New vocal track… ---- */
async function pickVoice(title, current, anchor) {
  const pk = W().MAPVoicePicker;
  // ((1.1.1, voice) in the editor the list is a popup at the side, beside this column — Studio 2's way: MAPVocalUI.pickSide)
  if (pk && typeof pk.open === 'function') return pk.open({ title, current: current || null, side: S.ui && typeof S.ui.pickSide === 'function' ? S.ui.pickSide(anchor || null) : null });
  return standPick(title, current);
}
/* the stand-in picker (no voicepicker.js): the catalog's voices, or the made-up ones, in a plain list */
async function standPick(title, current) {
  let list = null;
  const C = cat();
  try { list = C && typeof C.list === 'function' ? await C.list() : null; } catch (e) { list = null; }
  if (!Array.isArray(list) || !list.length) list = standList();
  return new Promise(res => {
    const dlg = mk('div', 'vp-dlg'), box = mk('div');
    dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', title);
    const done = v => { dlg.remove(); res(v); };
    box.appendChild(mk('strong', '', title));
    let first = null;
    for (const v of list) {
      const b = mk('button', '', (shownVoice(v) || 'Voice') + (S.ui && S.ui.voice ? ', ' + S.ui.voice.engine(v.engine) : ''));
      b.type = 'button';
      if (current && current.engine === v.engine && current.name === v.name) { b.setAttribute('aria-current', 'true'); first = b; }
      if (v.plugin && v.plugin.installed === false) b.disabled = true;
      b.addEventListener('click', () => done(v));
      box.appendChild(b);
      if (!first && !b.disabled) first = b;
    }
    const no = mk('button', '', 'Cancel'); no.type = 'button'; no.addEventListener('click', () => done(null)); box.appendChild(no);
    dlg.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); done(null); } });
    dlg.addEventListener('pointerdown', e => { if (e.target === dlg) done(null); });
    dlg.appendChild(box);
    document.body.appendChild(dlg);
    if (first && first.focus) first.focus();
  });
}
async function changeVoice() {
  const A = about();
  if (S.busy || (A.mode !== 'real' && A.mode !== 'preview')) return;
  const F = facts(A, true);
  let v = null;
  const a = S.el.change || null;
  if (a && a.setAttribute) a.setAttribute('aria-expanded', 'true');
  try { v = await pickVoice('Change voice', F.voice, a); } catch (e) { v = null; }
  if (a && a.setAttribute) a.setAttribute('aria-expanded', 'false');
  if (!v) return;
  if (A.mode === 'preview') { S.stand.voice.set(A.key, v); S.stand.vals.delete(A.key); render(); return; }
  const p = pipe();
  if (!p || typeof p.setVoice !== 'function') { S.ui.say('The voice can\'t be changed here', 4000); return; }
  // ((1.1.5, solid round 3) VOCALOID7 asks — in its own words — whether the style goes with the voice where the track's
  // style was edited or is not the old voice's default (its "Replace if Default Style, Ask Otherwise"; vefmt-v7.js
  // styleAsk). Asked here the same; the answer goes on to the singer (o.style 'replace' | 'keep'). No question (another
  // singer, an untouched default style, no place to ask): as the singer does it by itself.
  let o;
  if (styleAsk(A, v)) o = { style: await askStyle(A, v) };
  // ((1.1.5, hunt4) a change that takes the TRACK out (its only part into a singer that runs once, running on another
  // track: vocalpipe.js voiceGoes) can't be undone: asked first, as Delete Track asks; Cancel: nothing changes)
  else if (!(await askGoes(A, v, p))) return;
  S.busy = true; S.err = '';
  render();
  try { const job = p.setVoice(A.id, A.key, v, o); await (S.ui.during ? S.ui.during(job) : job); }
  catch (e) { S.ui.say(words(e, 'Couldn\'t change the voice'), 5000); }
  S.busy = false;
  stale();
  render();
}
/* ((1.1.5, hunt4) → true: go on (the track stays, or the user said yes); false: Cancel, Escape, nowhere to ask */
function askGoes(A, v, p) {
  let g = null;
  try { g = p && typeof p.voiceGoes === 'function' ? p.voiceGoes(A.id, A.key, v) : null; } catch (e) { g = null; }
  if (!g) return Promise.resolve(true);
  const sure = S.ui && typeof S.ui.sure === 'function' ? S.ui.sure : null;
  if (!sure) return Promise.resolve(false);
  return new Promise(res => sure('Change voice to ' + String(v.name || 'this voice') + '?', goesWords(A.label, v, g), 'Change voice', () => res(true), { label: 'Cancel', fn: () => res(false) }));
}
/* … its words (pluginui.js says the same): the track goes */
function goesWords(label, v, g) {
  const who = String(g.plugin || 'The singer').replace(/\s+VSTi$/i, '');
  return who + ' runs once and is on “' + (g.into || 'another track') + '”: this track\'s notes go there as a track of its own, sung by ' + String(v.name || 'this voice') + ', and “' + String(label || 'this track') + '” goes from the song. This can\'t be undone.';
}
/* ((1.1.5, solid round 3) would the part's singer ask about its style on this change of voice? (the format's own
   styleAsk(state, partKey, voice): VOCALOID7's — a voice of the same singer only) */
function styleAsk(A, v) {
  const f = A && A.mode === 'real' && v && v.engine === A.kind ? fmt(A.kind) : null, it = A && A.T && A.T.it, st = it && it.state && it.state.data ? { data: it.state.data, ara: it.state.ara || null } : null;
  if (!f || typeof f.styleAsk !== 'function' || !st) return false;
  try { return f.styleAsk(st, A.key, v) === true; } catch (e) { return false; }
}
/* … and its question, in VOCALOID7's words (VOCALOID7.dll: MsgBox_StylePresetChange_Confirm, MsgBox_ChangeStyleButton,
   MsgBox_KeepStyleButton) → 'replace' | 'keep' (also its box closed: Escape; nowhere to ask: the style kept, as setVoice
   does untold). The editing left while it is asked (the box goes with it): no answer, no change of voice. */
const STYLE_ASK = { words: 'Some of the selected parts have an edited style or a non-default style applied. Would you like to change the style to match the voice change?', yes: 'Change Style', no: 'Keep Current Style' };
function askStyle(A, v) {
  const sure = S.ui && typeof S.ui.sure === 'function' ? S.ui.sure : null;
  if (!sure) return Promise.resolve('keep');
  const f = fmt(A.kind);
  return new Promise(res => sure(String((f && f.label) || 'Change voice') + ': ' + String(v.name || 'the voice'), STYLE_ASK.words, STYLE_ASK.yes, () => res('replace'), { label: STYLE_ASK.no, fn: () => res('keep') }));
}
// ((1.1.1, voice) Select a voice… on a score's part: the voice picked sings THIS part — its notes become that voice's
// vocal track (MAPVocalUI.newVocal({ part: true })), no empty track is made)
/* ((1.1.1) the user's "make the banner icons fit by expanding the icon size for those with the banner icons": a voice whose
   icon is wide (a VOCALOID voice's installer banner, 600 × 324) gets a box as wide as its picture, the same height —
   the whole banner shows, never cropped to a square. el: the box (or the picture itself) to widen; ratio 1.3 and up,
   at most 2.2 times the height. */
function wideFit(im, el) {
  const go = () => { const w = im.naturalWidth, h = im.naturalHeight; if (!(w > 0 && h > 0) || w / h < 1.3) return; el.style.width = 'auto'; el.style.aspectRatio = String(Math.min(2.2, w / h)); el.classList.add('wide'); };
  if (im.complete) go(); else im.addEventListener('load', go, { once: true });
}
function newVocal() { if (S.ui && S.ui.newVocal) S.ui.newVocal({ part: true, anchor: S.el.change || null }); }

/* ---- a setting changed here ---- */
/* (1.1.1, singer) Every change made here is a step of the editor's own Undo / Redo (Ctrl+Z, Ctrl+Y: vocaledit.js
   S.outside, the session of the part open): Undo puts back what the voice's settings were just before it — all of them,
   so what went with it (a vocal mode set: the voice's own mix off) comes back too —, Redo makes the change again. */
const sameV = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9) || (a != null && b != null && String(a) === String(b));
function remember(A, label, redo) {
  const ses = S.ui && S.ui.session;
  if (!ses || typeof ses.outside !== 'function') return;
  let before = {};
  try { before = Object.assign({}, facts(A, true).vals); } catch (e) { before = {}; }
  ses.outside(String(label || ''), back => { if (back) restore(A, before); else redo(); });
}
function restore(A, before) {
  if (A.mode === 'preview') { S.stand.vals.set(A.key, Object.assign({}, before)); render(); return; }
  if (A.mode !== 'real') return;
  const p = pipe(), diff = {};
  let now = {};
  try { now = (p && typeof p.voiceParams === 'function' ? p.voiceParams(A.id, A.key) : null) || {}; } catch (e) { now = {}; }
  for (const id of Object.keys(before)) if (!sameV(now[id], before[id])) diff[id] = before[id];
  if (!Object.keys(diff).length || !p || typeof p.setVoiceParams !== 'function') return;
  going(A, diff, 'Couldn\'t undo that voice setting');
  render();
}
/* ((1.1.15) values on their way into the singer: while they are, the panel shows THEM (S.want, render), not what the singer
   still holds — a slider let go went back to its old place, and forth again once the singer had answered */
function going(A, values, fail) {
  const p = pipe(), ids = Object.keys(values);
  for (const id of ids) { S.want.set(id, values[id]); S.pend.set(id, (S.pend.get(id) || 0) + 1); mark(S.rows.get(id), id); }
  const want = S.want, pend = S.pend;
  let job = null;
  try { job = p.setVoiceParams(A.id, A.key, Object.assign({}, values)); } catch (e) { job = Promise.reject(e); }
  Promise.resolve(job).then(() => null, e => { if (S.ui) S.ui.say(words(e, fail), 5000); }).then(() => {
    for (const id of ids) { const n = Math.max(0, (pend.get(id) || 1) - 1); pend.set(id, n); if (!n) want.delete(id); }
    stale();
    render();
  });
}
function send(A, d, v, again) {
  if (!again && (A.mode === 'real' || A.mode === 'preview')) remember(A, d.label || d.id, () => send(A, d, v, true)); // ((1.1.1, singer) again: Redo — the step is there already)
  const row = S.rows.get(d.id);
  if (A.mode === 'preview') { // (nothing sings it: kept here, and "sent" for a moment so the mark can be seen)
    S.stand.vals.set(A.key, Object.assign({}, S.stand.vals.get(A.key), { [d.id]: v }));
    const n = (S.pend.get(d.id) || 0) + 1; S.pend.set(d.id, n); mark(row, d.id);
    setTimeout(() => { S.pend.set(d.id, Math.max(0, (S.pend.get(d.id) || 1) - 1)); render(); }, 350);
    return;
  }
  if (A.mode !== 'real') return;
  going(A, { [d.id]: v }, 'Couldn\'t change ' + (d.label || 'that setting'));
}
function mark(row, id) { if (row && row.el) row.el.classList.toggle('vs-pend', (S.pend.get(id) || 0) > 0); }
/* the picture drawn with the values the panel shows (render keeps them in S.seatF) — or as a slider being dragged has them */
function seatDraw() {
  if (!S.el.seat || !S.seatF) return;
  const F = S.seatF.F, dn = F.defs.find(d => P.isSingers(d.id)), dp = F.defs.find(d => P.isSpacing(d.id)), L = S.seatLive || {};
  const n = dn ? (L[dn.id] != null ? L[dn.id] : P.shown(dn, F.vals).v) : 0, sp = dp ? (L[dp.id] != null ? L[dp.id] : P.shown(dp, F.vals).v) : 0.7;
  S.el.seat.draw(n, sp, S.seatF.off || !F.can);
}
/* (1.1.1, singer) Unison's picture — the box at the top of Studio 2's UNISON section: the singers, seen from above,
   standing as far apart as the Spacing says. draw(n, spacing, off): n 0 = empty (no voice that can sing in unison). */
function seatBox() {
  const el = mk('div', 'vp-seat');
  let sig = '';
  el.setAttribute('role', 'img');
  return { el, draw(n, spacing, off) {
    const s = [n, spacing, !!off].join('|');
    if (s === sig) return;
    sig = s;
    el.classList.toggle('off', !!off || !n);
    const dots = n ? P.seats(n, spacing) : [];
    el.innerHTML = '<svg viewBox="0 0 160 64" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
      dots.map(d => '<circle cx="' + d.x + '" cy="' + (d.y - d.r * 0.55) + '" r="' + (d.r * 0.55) + '" fill="currentColor"/><path d="M' + (d.x - d.r) + ' ' + (d.y + d.r * 0.9) + 'a' + d.r + ' ' + d.r * 0.85 + ' 0 0 1 ' + 2 * d.r + ' 0z" fill="currentColor" opacity=".75"/>').join('') + '</svg>';
    const t = n ? (n === 1 ? 'One singer' : n + ' singers') + ', spacing ' + (Math.round((isFinite(+spacing) ? +spacing : 0) * 100) / 100) : '';
    el.title = t; el.setAttribute('aria-label', t || 'Unison');
  } };
}

/* ---- (1.1.1, singer) PRESETS (see P.presetDefs): the Preset list under the voice, and Save as… / Save / Delete / Reset ---- */
const PKEY = 'map-voice-presets';
function pstore() { try { const L = W().localStorage, t = L ? L.getItem(PKEY) : null, o = t ? JSON.parse(t) : {}; return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
function pstoreSet(o) { try { const L = W().localStorage; if (!L) return false; L.setItem(PKEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
const pdefsOf = F => P.presetDefs(F.defs, d => { const U = UP(); return U.sectionOf ? U.sectionOf(d, 'voice') : d.section; });
/* several settings at once (a preset, Reset): one step of the editor's Undo */
function sendAll(A, values, label, again) {
  if (!Object.keys(values).length) return;
  if (!again && (A.mode === 'real' || A.mode === 'preview')) remember(A, label, () => sendAll(A, values, label, true));
  if (A.mode === 'preview') { S.stand.vals.set(A.key, Object.assign({}, S.stand.vals.get(A.key), values)); render(); return; }
  if (A.mode !== 'real') return;
  going(A, values, 'Couldn\'t change the voice\'s settings');
}
/* The row: the list, Save, Save as…, Delete, Reset, and the new preset's name in place. ((1.1.15) one builder for this panel
   and Properties' Preset card (API presets.row): they were two, in another order, with other words, and only one of them
   had OK and Cancel). o: { bare: no name over the list (the card has it), after(): something was done } → R; R.fill = presetFill */
function presetRow(host, A, o) {
  const K = KIT(), R = { sig: '' }, after = (o && o.after) || (() => {});
  const live = () => { const A2 = about(); return A2.who === A.who ? A2 : null; };
  const act = f => () => { const A2 = live(); if (A2) f(A2); after(); };
  // ((1.1.5, wf-ui) "Default" picked: the voice's default settings, as Reset makes them (what the list shows after a Reset) —
  // it did nothing, and the list went back to the preset's name)
  R.sel = K.choice({ id: '~preset', label: o && o.bare ? '' : 'Preset', title: 'Preset', choices: [{ value: '', label: 'Default' }] }, { scope: o && o.bare ? 'tp' : 'vp', change: v => act(A2 => (v ? presetLoad(A2, String(v)) : presetReset(A2)))() });
  host.appendChild(R.sel.el);
  const row = mk('div', 'vs-btns vp-acts');
  R.save = K.button('Save', 'Save these settings into the preset picked above', act(A2 => { if (R.now) presetSave(A2, R.now); }), row);
  // (its box open: with a name in it this saves, as Enter and OK do; empty, the box goes again. It threw the name away)
  R.saveNew = K.button('Save as…', 'Save these settings as a new preset of this voice', () => (ask.hidden ? open() : done(true)), row);
  // ((1.1.15) Undo doesn't bring a preset back, so it asks first, in its own place: "Delete?", and a second press within 3 s
  // deletes. sure: the preset it asks about (another one picked meanwhile: the question is over, presetFill)
  const sure = R.sure = { name: '', t: 0, set(name) {
    clearTimeout(sure.t); sure.t = name ? setTimeout(() => sure.set(''), 3000) : 0;
    if (sure.name === name) return;
    sure.name = name;
    const M = W().MAPMotion, b = R.del, t = name ? 'Delete?' : 'Delete';
    b.classList.toggle('armed', !!name);
    b.setAttribute('aria-label', name ? 'Delete: click again to confirm' : 'Delete');
    if (M && M.words) M.words(b, t); else b.textContent = t;
  } };
  R.del = K.button('Delete', 'Delete the preset picked above', () => {
    if (!R.now) return;
    if (sure.name !== R.now) { sure.set(R.now); return; }
    sure.set('');
    R.keys = document.activeElement === R.del && !R.del._byPointer; // (it turns gray under the keyboard: see presetFill)
    act(A2 => presetDelete(A2, R.now))();
  }, row);
  R.reset = K.button('Reset', 'Unison, vocal modes, parameters and tuning back to their defaults', act(presetReset), row);
  host.appendChild(row);
  // the new preset's name, typed in place (a desktop app has no prompt())
  const ask = R.ask = mk('div', 'vp-ask st-fold st-seen'), name = R.name = mk('input'), ok = mk('button', 'vs-btn', 'OK'), no = mk('button', 'vs-btn', 'Cancel');
  name.type = 'text'; name.maxLength = 60; name.placeholder = 'Preset name'; name.autocomplete = 'off'; name.spellcheck = false; name.setAttribute('aria-label', 'The new preset\'s name');
  ok.type = no.type = 'button'; ask.hidden = true;
  const some = () => !!String(name.value || '').trim(), fit = () => { ok.disabled = !some(); ok.style.pointerEvents = some() ? '' : 'none'; }; // (no name, nothing to save: OK is gray and Enter does nothing)
  let keys = false, coming = false; // keys: opened with the keyboard, which is given back to Save as… then. coming: (sliding open, the box is taken off the page once to be measured, which takes the keys away: given back a frame later)
  const open = () => {
    const M = W().MAPMotion, o = { preventScroll: true }; // (it is scrolled into sight as it slides open, st-seen: the browser would do it at once)
    keys = document.activeElement === R.saveNew && !R.saveNew._byPointer;
    ask.hidden = false; name.value = ''; fit(); if (name.focus) name.focus(o);
    if (!(M && M.live()) && ask.scrollIntoView) ask.scrollIntoView({ block: 'nearest' }); // (nothing slides: at once, its two buttons too)
    if (typeof requestAnimationFrame !== 'function') return;
    coming = true; requestAnimationFrame(() => { coming = false; if (!ask.hidden) name.focus(o); });
  };
  const done = keep => { const t = String(name.value || '').trim(); ask.hidden = true; if (name.blur) name.blur(); const A2 = live(); if (keep && t && A2) presetSave(A2, t); after(); if (keys) R.saveNew.focus({ preventScroll: true }); };
  name.addEventListener('input', fit);
  ok.addEventListener('click', () => done(true)); no.addEventListener('click', () => done(false));
  name.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing === true || e.keyCode === 229) return; /* ((1.1.5) an input method's Enter / Escape: its own (a name typed in Japanese…) */ if (e.key === 'Enter') { e.preventDefault(); if (some()) done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
  ask.addEventListener('focusout', e => { // (left empty, the box goes again. OK, Cancel and Save as… do it themselves)
    if (coming || e.relatedTarget === R.saveNew || ask.contains(e.relatedTarget)) return;
    setTimeout(() => { if (!coming && !ask.hidden && !name.value.trim() && !ask.contains(document.activeElement)) ask.hidden = true; });
  });
  ask.addEventListener('mousedown', e => { if (e.target !== name) e.preventDefault(); }); // (a press beside the box or on the gray OK, which lets it through: the keys stay in the box, which goes when they leave it empty)
  ask.append(name, ok, no);
  host.appendChild(ask);
  R.line = K.line('', host); R.line.classList.add('st-fold'); R.line.hidden = true;
  R.fill = (A2, F, off) => presetFill(R, A2, F, off || S.busy);
  return R;
}
function presetCtx(A) { const F = facts(A, true), vk = P.voiceKey(F.voice, A.kind); return { F, vk, defs: pdefsOf(F) }; }
function presetSave(A, name) {
  const X = presetCtx(A);
  if (!X.vk || !X.defs.length) return;
  if (!pstoreSet(P.presetPut(pstore(), X.vk, name, P.presetOf(X.defs, X.F.vals)))) { S.ui.say('The preset couldn\'t be kept on this computer', 4000); return; }
  S.presetNow.set(X.vk, String(name).trim().slice(0, 60));
  S.ui.say('Preset “' + String(name).trim().slice(0, 60) + '” saved', 2400);
  render();
}
function presetLoad(A, name) {
  const X = presetCtx(A), pr = P.presetList(pstore(), X.vk).find(x => x.name === name);
  if (!pr) return;
  S.presetNow.set(X.vk, name);
  sendAll(A, P.presetSend(X.defs, X.F.vals, pr.values), 'Preset: ' + name);
  render();
}
function presetDelete(A, name) {
  const X = presetCtx(A);
  pstoreSet(P.presetDrop(pstore(), X.vk, name));
  S.presetNow.delete(X.vk);
  S.ui.say('Preset “' + name + '” deleted', 2400);
  render();
}
function presetReset(A) {
  const X = presetCtx(A);
  S.presetNow.delete(X.vk);
  sendAll(A, P.presetSend(X.defs, X.F.vals, null), 'Reset the voice\'s settings');
  render();
}
function presetFill(R, A, F, off) {
  const vk = P.voiceKey(F.voice, A.kind), defs = pdefsOf(F), some = !!vk && defs.length > 0, can = !off && F.can && some && (A.mode === 'real' || A.mode === 'preview');
  const list = vk ? P.presetList(pstore(), vk) : [], now = vk && list.some(x => x.name === S.presetNow.get(vk)) ? S.presetNow.get(vk) : '';
  R.now = now;
  if (R.sure.name && (R.sure.name !== now || !can)) R.sure.set('');
  const sig = JSON.stringify([vk, list.map(x => x.name)]);
  if (sig !== R.sig) {
    R.sig = sig;
    const sel = R.sel.sel;
    sel.textContent = '';
    for (const c of [{ value: '', label: 'Default' }].concat(list.map(x => ({ value: x.name, label: x.name })))) { const o = mk('option', '', c.label); o.value = c.value; sel.appendChild(o); }
  }
  R.sel.set({ v: now, off: !can || !list.length, title: !can ? (A.mode === 'make' ? 'Pick a voice first' : 'Nothing to keep in a preset for this voice') : list.length ? 'Pick a preset: this voice\'s settings become the ones it keeps' : 'No preset of this voice yet: Save as… makes one' });
  R.saveNew.disabled = !can; R.save.disabled = !can || !now; R.del.disabled = !can || !now; R.reset.disabled = !can;
  if (R.keys && R.del.disabled) { // (deleted with the keyboard, and nothing is picked now: on to the list, or to Save as…)
    const a = document.activeElement;
    R.keys = false;
    if (!a || a === document.body || a === R.del) (R.sel.sel.disabled ? R.saveNew : R.sel.sel).focus({ preventScroll: true });
  }
  if (!some) R.ask.hidden = true; // (a singer busy for a moment closes nothing: a name half typed stays)
  if (some && !R.line.textContent) R.line.textContent = 'Kept by this app on this computer, for this voice.';
  R.line.hidden = !some;
}

/* ---- (1.0.29, side panels) Studio 2's Voice panel: the same sections for every singer ----
   VOICE (the voice selector, Version, Preset) · LANGUAGE (+ Consonants) · UNISON · VOCAL MODE · PARAMETERS · TUNING ·
   whatever else the singer has (its defs' own `section`: VOCALOID's Style …) · SCALE (the editor's own Scale Mode).
   Where the settings go: a def's `section` (the adapters'), else by its id (MAPVocalUI.pure.sectionOf); the shared
   parameters come first, under their shared names (COMMON). A section the singer has nothing for stays, grayed, with
   one plain line ("VOCALOID has no vocal modes"). */
const SECTIONS = [ // (Studio 2's, in its order; cap: what the singer must be able to do; ghost: what Studio 2 shows there, grayed, when the singer has none)
  { name: 'Language', cap: 'language', ghost: [{ id: '~lang', label: '', title: 'Language', kind: 'choice', choices: [{ value: '', label: '' }] }] },
  { name: 'Consonants', cap: 'consonants', sub: 'Language', ghost: [{ id: '~cs', label: 'Strength', min: 0, max: 2, def: 1 }, { id: '~cd', label: 'Duration', min: 0, max: 2, def: 1 }] },
  { name: 'Unison', cap: 'unison', ghost: [{ id: '~us', label: 'Singers', min: 1, max: 16, def: 1, step: 1 }, { id: '~up', label: 'Spacing', min: 0, max: 1, def: 0.7, step: 0.01 }] }, // ((1.1.1, singer) Studio 2's ranges: P.UNISON)
  { name: 'Vocal Mode', cap: 'vocalModes', ghost: [] },
  { name: 'Style', cap: 'styles', ghost: [] },
  { name: 'Parameters', cap: '', ghost: [{ id: '~l', label: 'Loudness', min: -1, max: 1, def: 0 }, { id: '~t', label: 'Tension', min: -1, max: 1, def: 0 }, { id: '~b', label: 'Breathiness', min: -1, max: 1, def: 0 }, { id: '~g', label: 'Gender', min: -1, max: 1, def: 0 }, { id: '~o', label: 'Tone shift', min: -1, max: 1, def: 0 }] },
  { name: 'Tuning', cap: 'tuning', ghost: [{ id: '~ps', label: 'Pitch shift', min: -50, max: 50, def: 0 }, { id: '~ks', label: 'Key shift', min: -12, max: 12, def: 0 }] },
];
P.SECTIONS = SECTIONS.map(s => s.name);
/* what the panel's sections hold: → [{ name, cap, sub, ghost, defs }] — Studio 2's first (there even when empty), then the singer's own */
P.layout = (defs, bySection, common) => {
  const G = bySection(defs, 'voice', ['Voice'].concat(P.SECTIONS), common);
  return G.map(g => Object.assign({ cap: '', sub: '', ghost: [] }, SECTIONS.find(s => s.name === g.name) || {}, g));
};
/* the panel's values of one setting row */
function rowOf(A, d, can, sec, common) {
  const K = KIT(), U = UP(), live = () => { const A2 = about(); return A2.who === A.who ? A2 : null; };
  const label = U.defLabel ? U.defLabel(d, common, sec) : d.label || d.id;
  let d2 = Object.assign({}, d, { label });
  if (sec === 'Vocal Mode' && P.kindOf(d) === 'number' && d.unit === '%' && !(d.step >= 5)) d2 = Object.assign(d2, { step: 5 }); // (Studio 2: a vocal mode goes by 5 %)
  const seat = P.isSingers(d.id) || P.isSpacing(d.id); // ((1.1.1, singer) Unison's picture follows its sliders as they are dragged)
  const ctl = K.control(d2, { scope: 'vp', change: v => { if (seat && S.seatLive) delete S.seatLive[d.id]; const A2 = live(); if (A2) send(A2, d2, v); }, // ((1.1.5, wf-ui) d2: the step's words ("Undo …") are the name the panel shows — they were the singer's other one
    input: seat ? v => { (S.seatLive || (S.seatLive = {}))[d.id] = v; seatDraw(); } : null }); // (only the picture: a render now would set the slider back)
  const own = d.label && String(d.label) !== label ? String(d.label) : '';
  return { el: ctl.el, ctl, d, can, tip: own + (d.unverified ? (own ? ', ' : '') + 'Its range is a guess' : '') };
}
/* ((1.1.15) "Bypass audio effects" is about VOCALOID's mixer effects: while the built-in engine sings and leaves them all out
   (Settings → Plugins), there is nothing to bypass — the box rests and says so; what the project keeps stays) */
const FXROW = 'track.fxBypass';
function fxRests() { const V = W().MAPPlugins && W().MAPPlugins.vocaloid; try { if (!V || typeof V.effects !== 'function' || V.effects()) return false; const u = V.use(); return !!(u && u.use && u.use === u.engine); } catch (e) { return false; } }
/* the Parameter panel has points for this setting's parameter (Studio 2's "~") */
function curveOf(d, common) {
  const part = S.ui && S.ui.part, U = UP();
  if (!part || !part.params) return false;
  const c = U.commonOf ? U.commonOf(d, common) : '', ids = [d.id, c && common ? common[c] : null];
  return ids.some(id => id != null && Array.isArray(part.params[id]) && part.params[id].length > 0);
}

/* ((1.1.15) Another part, or another voice: the panel is made anew. In the Studio the old one fades where it was and the new
   one comes in, as a page does (MAPMotion.turn); the bar stays where it was scrolled to. → what to build into. */
function turnRoot(r, move) {
  const M = W().MAPMotion, box = move && M && M.live && M.live() && r.closest ? r.closest('.se-scroll') : null;
  if (!box) { r.textContent = ''; return r; }
  const n = S.root = mk('div', 'vp');
  queueMicrotask(() => { // (built and filled by then)
    const top = box.scrollTop;
    M.turn(box, () => { r.hidden = true; r.before(n); box.scrollTop = top; }, { views: () => [r, n].filter(x => x.isConnected) });
    setTimeout(() => r.remove(), 260);
  });
  return n;
}

/* ---- what the panel shows now ---- */
function render() {
  if (!S.open || !S.ui) return;
  let r = root();
  const K = KIT(), U = UP();
  if (!r || !K) return;
  const A = about(), F1 = A.mode ? facts(A) : { voice: null, defs: [], vals: {}, can: false }, st = !!(W().MAPStudioEditor && W().MAPStudioEditor.enabled);
  const F = S.want.size && S.sig ? Object.assign({}, F1, { vals: Object.assign({}, F1.vals, Object.fromEntries(S.want)) }) : F1; // (going)
  const off = S.busy || !!(S.ui.holding);
  // what this singer can do: the editor's word for the part (the adapters' caps, or today's fields); the preview's
  // made-up voice: by its own made-up settings
  const side = S.ui.side, SF = side.facts(F.defs), pv = A.mode === 'preview' && F.voice ? String(F.voice.engine || '') : '';
  const kind = pv || SF.kind, caps = pv && U.capsOf ? U.capsOf(pv, S.ui.part, null, F.defs) : SF.caps, common = pv ? {} : SF.common;
  const why = cap => (pv ? (U.capWhy ? U.capWhy(pv, cap) : '') : SF.why(cap)) || 'Nothing to set here for this voice';
  // ((1.1.5, solid) a singer whose adapter says ghosts: false gets no made-up grayed sliders in a section it has nothing
  // for — VOCALOID7's panel showed Studio 2's Tension, Tone Shift, Pitch Shift … grayed, settings VOCALOID7 doesn't have
  // ("some of the settings … are not actually existent in VOCALOID7": the user) — only the section, grayed, with its
  // line (the adapter's sectionWhy[section] where it says one)
  const F0 = pv ? null : fmt(kind), plain = !!(F0 && F0.ghosts === false), secWhy = name => (F0 && F0.sectionWhy && typeof F0.sectionWhy[name] === 'string' ? F0.sectionWhy[name] : '');
  const sig = P.sig([A.who || '', A.mode, F.can, kind, JSON.stringify(caps), st], F.voice, F.defs);
  if (sig !== S.sig) {
    r = turnRoot(r, st && !!S.sig);
    S.sig = sig; S.rows = new Map(); S.pend = new Map(); S.want = new Map(); S.seatLive = null; S.seatF = null;
    S.el = { style: S.el.style };
    K.title(r, 'Voice', MIC);
    if (!A.mode) { const w = mk('div', 'vp-who'); w.appendChild(mk('p', 'vp-msg', 'Open a part to see its voice.')); r.appendChild(w); return; }
    // the voice selector: the picture, the name ("Select a voice…" when there is none), the list's arrow
    const who = mk('div', 'vp-who'), sel = S.el.change = mk('button', 'vp-sel');
    sel.type = 'button';
    sel.setAttribute('aria-haspopup', 'dialog'); // ((1.1.1, voice) the voice list, beside the column)
    S.el.picBox = mk('span', 'vp-picbox'); S.el.name = mk('span', 'vp-name');
    sel.append(S.el.picBox, S.el.name, mk('i', 'vp-dd'));
    sel.addEventListener('click', e => { if (e && e.stopPropagation) e.stopPropagation(); if (e && e.detail && sel.blur) sel.blur(); if (about().mode === 'make') newVocal(); else changeVoice(); });
    S.el.line = mk('div', 'vp-line');
    S.el.miss = mk('div', 'vp-warn'); S.el.miss.classList.add('st-fold'); S.el.miss.hidden = true; // ((1.1.5, voicematch) the voice isn't installed here (missingNote)
    S.el.other = K.button('Pick another voice…', 'The voice list: the voices closest to this one come first', () => changeVoice());
    who.append(sel, S.el.line, S.el.miss); // ((1.1.1, round 2) the portrait's row went to Settings → Portrait (vocalportrait.js settingsRow; voiceNow below)
    if (A.mode === 'make' && st) { // ((1.1.15) the Studio: the one thing to do, and Scale; six grayed cards said the same six times)
      const msg = mk('p', 'vp-msg'); msg.append(mk('b', '', 'This part has no singer.'), mk('span', '', ' Select a voice: it sings these notes, on a vocal track of its own. Its language, vocal modes and parameters show here then.')); who.appendChild(msg);
    } else if (A.mode === 'make') { const msg = mk('p', 'vp-msg'); msg.append(mk('b', '', 'This part has no singer.'), mk('span', '', ' Its notes are a score: nothing sings them. Select a voice: it sings these notes, on a vocal track of its own. Synthesizer V Studio 2, Synthesizer V Studio 1, VOCALOID7 or VoiSona, all edited here the same way.')); who.appendChild(msg); } // ((1.1.1, voice) these notes, not an empty track
    if (A.mode === 'preview' && W().MAPWebEditHost) { // ((1.1.17) the website: no made-up voices whose settings do nothing
      const msg = mk('p', 'vp-msg'); msg.append(mk('b', '', 'This part has no singer.'), mk('span', '', ' In the desktop app you can give it a voice.')); who.replaceChildren(msg); r.appendChild(who); return;
    }
    if (A.mode === 'preview') who.appendChild(mk('div', 'vp-warn', 'A preview: this part has no singer, so the voice and its settings here are made up and nothing sings them. In the desktop app a vocal track\'s voice is real.'));
    if (A.mode === 'read') who.appendChild(mk('div', 'vp-warn', 'These settings are shown as the singer holds them; they can\'t be changed from here in this build.'));
    const L = P.layout(F.defs, U.bySection, common), put = (host, d, sec) => { const row = rowOf(A, d, F.can, sec, common); S.rows.set(d.id, row); host.appendChild(row.el); };
    const ghosts = S.el.ghosts = [], ghost = (host, g) => { const c = K.control(g, { scope: 'vpg' }); c.set({ v: g.def, off: true }); ghosts.push(c); host.appendChild(c.el); };
    // Version and Preset, as Studio 2 lists them under the voice (a singer's own 'Voice' settings after them)
    const bare = st && A.mode === 'make';
    if (!bare) {
      S.el.ver = K.text({ id: '~ver', label: 'Version' }, { scope: 'vp' }); who.appendChild(S.el.ver.el);
      S.el.pre = presetRow(who, A); // ((1.1.1, singer) Preset: saved, loaded, deleted and reset here — PRESETS, above)
    }
    for (const d of (L.find(g => g.name === 'Voice') || { defs: [] }).defs) put(who, d, 'Voice');
    r.appendChild(who);
    const secs = new Map();
    for (const g of L) {
      if (g.name === 'Voice' || bare) continue;
      const none = !g.defs.length, can = !g.cap || caps[g.cap] !== false, line = none ? (g.cap && !caps[g.cap] ? why(g.cap) : A.mode === 'make' ? why('language') : secWhy(g.name) || 'Nothing to set here for this voice') : '';
      let host, sec = null;
      if (g.sub && secs.has(g.sub)) { // (Consonants: a part of the Language section)
        sec = secs.get(g.sub); host = sec.body;
        K.sub(g.name, host);
        if (none && !sec.dead) K.line(line, host);
      } else {
        sec = K.section(r, 'voice.' + g.name, g.name); host = sec.body; secs.set(g.name, sec);
        if (none) { sec.off(line); sec.dead = true; }
        if (g.name === 'Unison') { S.el.seat = seatBox(); host.appendChild(S.el.seat.el); } // ((1.1.1, singer) where the singers stand, above Singers and Spacing)
      }
      if (none && !plain) for (const x of g.ghost) ghost(host, x);
      else {
        const kids = g.defs.filter(d => d.of != null && g.defs.some(x => x.id === d.of));
        for (const d of g.defs) {
          if (kids.includes(d)) continue;
          const mine = kids.filter(k => k.of === d.id);
          if (!mine.length) { put(host, d, g.name); continue; }
          // (Studio 2's "+": the mode's pitch, timbre and pronunciation each on a slider of its own)
          const wrap = mk('div', 'vp-mode'), subs = mk('div', 'vp-subs st-fold'), plus = mk('button', 'vp-plus'), key = 'voice.sub.' + d.id;
          plus.innerHTML = '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1 5h8"/><path d="M5 1v8"/></svg>'; // (shown, its upright stroke goes: a minus)
          plus.type = 'button'; subs.hidden = !S.subs.has(key);
          const sync = () => { plus.setAttribute('aria-expanded', subs.hidden ? 'false' : 'true'); plus.title = (subs.hidden ? 'Show' : 'Hide') + ' this mode\'s own sliders: ' + mine.map(k => String(k.sub || k.id)).join(', '); plus.setAttribute('aria-label', plus.title); };
          plus.addEventListener('click', e => { if (e && e.stopPropagation) e.stopPropagation(); subs.hidden = !subs.hidden; if (subs.hidden) S.subs.delete(key); else S.subs.add(key); sync(); if (e && e.detail && plus.blur) plus.blur(); });
          put(wrap, d, g.name); wrap.appendChild(plus);
          for (const k of mine) put(subs, Object.assign({}, k, { label: String(k.sub || k.label || k.id).replace(/^./, c => c.toUpperCase()), section: '' }), '');
          sync(); host.append(wrap, subs);
        }
      }
      void can;
    }
    // SCALE: the group's key — the editor's Scale Mode (the rows and keys of the scale are the light ones)
    const sc = K.section(r, 'voice.Scale', 'Scale'), two = mk('div', 'vp-two'), now = side.scale;
    const ton = S.el.tonic = K.choice({ id: '~tonic', label: '', title: 'Scale: the key', choices: (U.TONICS || []).map((n, i) => ({ value: i, label: n })) }, { scope: 'vp', change: v => side.setScale({ tonic: +v, on: true }) });
    const mode = S.el.mode = K.choice({ id: '~mode', label: '', title: 'Scale: the mode', choices: Object.keys(U.SCALES || {}).map(n => ({ value: n, label: n })) }, { scope: 'vp', change: v => side.setScale({ mode: String(v), on: true }) });
    two.append(ton.el, mode.el); sc.body.appendChild(two);
    S.el.scaleOn = K.check({ id: '~scaleOn', label: 'Light up the scale\'s rows and keys' }, { change: v => side.setScale({ on: v }) }); sc.body.appendChild(S.el.scaleOn.el);
    void now;
  }
  if (!A.mode) return;
  const v = F.voice, make = A.mode === 'make', name = make || !v || !v.name ? (make ? 'Select a voice…' : 'Voice not known') : shownVoice(v), eng = S.ui.voice ? S.ui.voice.engine(v && v.engine ? v.engine : A.kind) : '';
  if (S.el.name.textContent !== name) { S.el.name.textContent = name; S.el.name.title = name; }
  const line = make ? '' : A.mode === 'preview' ? 'Made-up voice, preview' : P.voiceLine(v, eng);
  if (S.el.line.title !== line) {
    S.el.line.title = line; S.el.line.textContent = st ? '' : line;
    if (st) for (const t of A.mode === 'preview' ? [line] : make ? [] : P.voiceLines(v, eng)) S.el.line.appendChild(mk('span', '', t)); // ((1.1.15) the Studio: the program and its maker, then the languages, a line each)
  }
  if (S.el.miss) { const w = (A.mode === 'real' || A.mode === 'read') ? missingNote(v) : ''; if (w && S.el.missW !== w) { S.el.missW = S.el.miss.textContent = w; S.el.miss.appendChild(S.el.other); } S.el.miss.hidden = !w; }
  const pic = !make && v && S.ui.voice ? S.ui.voice.picture(v) : null;
  if (S.el.picUrl !== (pic || '')) {
    S.el.picUrl = pic || '';
    const now = pic ? mk('img', 'vp-pic') : (S.el.letter = mk('span', 'vp-pic')), box = S.el.picBox, nm = S.el.name, MO = W().MAPMotion;
    // (what was there fades over it, the name beside it glides: a banner is wider)
    const put = () => {
      if (S.el.picBox !== box || S.el.picUrl !== (pic || '')) return; // (another voice meanwhile)
      const swap = () => { box.textContent = ''; box.appendChild(now); if (pic) { S.el.letter = null; wideFit(now, now); } };
      if (!box.firstChild || !MO || !MO.echo || !MO.live() || !nm.offsetWidth) { swap(); return; }
      // (the box has its new size at once and opens by a clip, the name goes by translate; a name that gets another line that way fades over)
      const left = () => nm.getBoundingClientRect().left, letters = !!box.querySelector('span'), w = box.offsetWidth, high = nm.offsetHeight, was = left(), go = { duration: 220, easing: MO.css.out };
      MO.echo(box);
      const old = MO.echo(nm);
      if (S.picGo) S.picGo.cancel();
      swap();
      const by = was - left(), more = box.offsetWidth - w, line = nm.offsetHeight !== high;
      if (!line && old) old.effect.target.remove();
      if (pic && letters) now.animate([{ opacity: 0 }, { opacity: 1 }], go);
      if (more > 0) box.animate([{ clipPath: 'inset(0 ' + more + 'px 0 0 round 9px)' }, { clipPath: 'inset(0 round 9px)' }], go);
      S.picGo = line ? nm.animate([{ opacity: 0 }, { opacity: 1 }], go) : Math.abs(by) >= 1 ? nm.animate([{ translate: by + 'px 0' }, { translate: '0 0' }], go) : null;
    };
    if (pic) { now.alt = ''; now.src = pic; now.draggable = false; }
    if (pic && box.firstChild && typeof now.decode === 'function') now.decode().then(put, () => {}); else put(); // ((1.1.1) a banner icon: as wide as it is
  }
  if (S.el.letter) { const VP = W().MAPVoicePicker, ch = make ? '' : VP && VP.pure && VP.pure.initials ? VP.pure.initials(v) : name.trim().slice(0, 1).toUpperCase(); if (S.el.letter.textContent !== ch) S.el.letter.textContent = ch; } // (no picture: the name's letters, as in the voice list)
  if (S.el.change) {
    const can = make || A.mode === 'real' || A.mode === 'preview', t = S.busy ? 'Changing the voice…' : make ? 'Select a voice: it sings this part\'s notes, on a vocal track of its own' : can ? 'Change voice: pick another voice for this part. Any installed one' : 'The voice can\'t be changed from here';
    S.el.change.disabled = off || !can;
    if (S.el.change.title !== t) { S.el.change.title = t; S.el.change.setAttribute('aria-label', t + (make ? '' : ' (now: ' + name + ')')); }
    S.el.change.classList.toggle('vp-none', make);
  }
  if (S.el.ver) S.el.ver.set({ v: !make && v && v.version != null && String(v.version) ? String(v.version) : '-', off: true, title: 'The voice\'s version (shown only)' });
  for (const d of F.defs) {
    const row = d && S.rows.get(d.id);
    if (!row) continue;
    const sh = P.shown(d, F.vals);
    const rest = d.id === FXROW && fxRests();
    row.ctl.set({ v: sh.v, unset: sh.unset, off: off || !F.can || rest, pend: (S.pend.get(d.id) || 0) > 0, curve: curveOf(d, common), title: rest ? 'VOCALOID\'s mixer effects are off. Turn them on in Settings, Plugins' : row.tip });
  }
  S.seatF = { F, off }; seatDraw();
  if (S.el.pre) S.el.pre.fill(A, F, off); // (1.1.1, singer)
  const sc = side.scale;
  if (S.el.tonic) { S.el.tonic.set({ v: sc.tonic }); S.el.mode.set({ v: sc.mode }); S.el.scaleOn.set({ v: sc.on }); }
}

/* ((1.1.1, round 2) The part's voice and how this panel reaches it, for the Settings panel's Portrait section and the
   editor's picture (vocalportrait.js: the row moved there from here) → { mode, key, voice } — voice: the singer's
   voice, the preview's made-up one (a browser), or null (no singer: 'make'; no part: mode null). */
function voiceNow() {
  const A = about();
  if (!A.mode) return { mode: null, key: null, voice: null };
  let v = null;
  try {
    if (A.mode === 'preview') v = S.stand.voice.get(A.key) || standList()[0] || null;
    else if (A.mode === 'real' || A.mode === 'read') { const p = pipe(); if (A.mode === 'real' && p && typeof p.voiceOf === 'function') v = p.voiceOf(A.id, A.key); if (!v || typeof v.then === 'function') v = S.ui.voice && S.ui.voice.now ? S.ui.voice.now() : null; }
  } catch (e) { v = null; }
  return { mode: A.mode, key: A.key || null, voice: v || null };
}
function attach(ui) {
  if (!ui || typeof ui.registerPanel !== 'function' || S.ui) return false;
  S.ui = ui;
  S.api = ui.registerPanel({ id: 'voice', label: 'Voice', key: 'K', side: true, order: 10, icon: MIC, title: 'Voice: the voice of this part and its settings (K)',
    show(on) { S.open = !!on; if (on) { S.sig = ''; S.root && (S.root.textContent = ''); render(); } },
    paint() { if (S.open && !S.root) render(); } });
  const again = () => { if (S.open) render(); };
  for (const ev of ['part', 'voice', 'mode']) try { ui.on(ev, () => { S.vver = (S.vver || 0) + 1; again(); }); } catch (e) {} // ((1.1.5, speed) the voice or its settings may be others now: asked again (facts)
  try { ui.on('change', again); } catch (e) {} // (a note edited: the voice as it was — facts asks again once the state stands still)
  if (typeof setInterval === 'function' && typeof document !== 'undefined') { const t = setInterval(again, 700); if (t && typeof t.unref === 'function') t.unref(); } // (what the singer holds may change in its own window: the values follow)
  return true;
}

const API = { pure: P, attach, render, voiceNow, about, facts, send, changeVoice, newVocal, /* ((tlq-params) for the Studio layout's Properties cards (studio-tlq-props.js): the same voice, settings, sending and presets as this panel */ presets: { can: A => { const X = presetCtx(A); return !!X.vk && X.defs.length > 0; }, row: presetRow }, open: () => (S.api ? S.api.open() : undefined), close: () => (S.api ? S.api.close() : undefined), _state: S }; // ((1.1.1, round 2) voiceNow: for vocalportrait.js
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') { window.MAPVoicePanel = API; if (window.MAPVocalUI && typeof document !== 'undefined') attach(window.MAPVocalUI); }
})();
