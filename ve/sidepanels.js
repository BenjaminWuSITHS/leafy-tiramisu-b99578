/* Multi Audio Player — the vocal editor's other side panels (1.0.29, side panels): window.MAPSidePanels.
   Synthesizer V Studio 2 has a bar of icons at the right of its editor; a click on one opens its panel beside the piano
   roll. The editor's bar and column are vocaleditui.js's (registerPanel({ side: true }), MAPVocalUI.side.kit); the
   Voice panel is voicepanel.js, the Notes panel vocalcurves.js. This file has the rest, each only as far as it means
   something in this app (v129-notes/briefs/sv2-panels.md):
   - Effects: the track's own effect plugins — the app's Plugins panel for the track of the part being edited;
   - Render: Save edited score… (a score with no singer; (1.1.1, singer) a singer's part too: singerFile) and the app's
     Save the mix…;
   - Product Manager: the Dreamtonics account line the voice picker has (Sign in / Refresh / Forget) and how many
     voices of each singer are installed (MAPVoiceCatalog);
   - Settings: the editor's own preferences, after Studio 2's Editor page — the ones this editor really has can be
     changed (kept on this computer by vocaleditui.js), the others are shown grayed with one plain line. ((1.1.1, round
     2) and the singer's portrait (it was the Voice panel's): the edited voice's portrait with Portrait… and Remove my
     picture (MAPVocalPortrait.settingsRow), Show the singer's portrait, Portrait opacity.)
   Studio 2's Dictionary and Scripts have no counterpart here: no icon.
   (1.1.1, singer) And Synthesizer V's AI Retakes (see AI RETAKES below): the Notes panel's section, the Auto-Process
   menu's commands, the take's name under a note.
   What can't be done where the page is (a browser: no plugins, no account) is grayed with one plain line, never missing.
   One file for the page and for Node (module.exports: the plain parts, and attach(ui) for the tests). */
(function () {
'use strict';

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
const n = (k, one, many) => (k === 1 ? '1 ' + one : (k | 0) + ' ' + many);
/* the Dreamtonics account's line, as the voice picker says it: "3 voices (2 on a free trial) · 1 trial expired" */
P.acctLine = a => (!a ? 'Not signed in.' : 'Your Dreamtonics account: ' + n(a.count, 'voice', 'voices') + (a.trials > 0 ? ' (' + n(a.trials, 'on a free trial', 'on a free trial') + ')' : '') + (a.expired > 0 ? ', ' + n(a.expired, 'trial expired', 'trials expired') : '') + '.');
/* voices → "Synthesizer V: 12 · VOCALOID: 49 · VoiSona: 3" (names: engine → its name; only the installed ones count) */
P.voiceCounts = (voices, names) => {
  const m = new Map();
  for (const v of Array.isArray(voices) ? voices : []) { if (!v || !v.engine || v.found === false || (v.plugin && v.plugin.installed === false)) continue; m.set(v.engine, (m.get(v.engine) || 0) + 1); }
  return [...m].map(([e, k]) => ((names && names[e]) || e) + ': ' + k).join(', ');
};
/* what Studio 2's Editor page lists, and how this editor has it: pref / view / rows — changed here; fixed: as it always
   is here (shown grayed: on / off) */
P.SETTINGS = [
  { sec: 'Editing', id: 'defaultLyric', kind: 'text', from: 'pref', label: 'Default lyrics', title: 'The word a new note gets' },
  { sec: 'Editing', id: 'snap', kind: 'bool', from: 'view', label: 'Snap notes to the grid', title: 'The magnet in the toolbar. Ctrl+Alt held while dragging: without snapping' },
  { sec: 'Editing', id: 'snapPlayhead', kind: 'bool', from: 'pref', label: 'Snap the playhead to the grid', title: 'A click on the ruler puts the playhead on a grid line' },
  { sec: 'Editing', id: 'overlapResize', kind: 'bool', from: 'fixed', v: true, label: 'Prevent note overlap during resizing' },
  { sec: 'Editing', id: 'overlapDrag', kind: 'bool', from: 'fixed', v: true, label: 'Prevent note overlap during dragging / note creation' },
  { sec: 'View', id: 'pitch', kind: 'bool', from: 'view', label: 'Show the pitch curve' },
  { sec: 'View', id: 'others', kind: 'bool', from: 'view', label: 'Show the melody from other tracks' },
  { sec: 'View', id: 'rendered', kind: 'bool', from: 'view', label: 'Show rendered pitch', title: 'The pitch the singer really sings, measured from its sound: a thin line over the notes. It is only shown: it changes nothing' }, // ((1.1.5, pitch)
  { sec: 'View', id: 'gaps', kind: 'bool', from: 'pref', label: 'Show silence indicators', title: 'The small marks in short gaps between notes; a click on one closes the gap' },
  { sec: 'View', id: 'scale', kind: 'bool', from: 'view', label: 'Light up the scale\'s rows and keys' },
  { sec: 'View', id: 'rows', kind: 'number', from: 'rows', label: 'Row height', min: 10, max: 40, step: 1, def: 18, unit: 'px', title: 'How tall a key\'s row is (the roll\'s zoom up and down)' },
  // ((1.1.1, round 2) the user: "Move the portrait settings to the settings tab and add transparency slider to it and make
  // it so you can not show the portrait in the editor as well" — the edited voice's portrait (vocalportrait.js's row:
  // its picture, Portrait…, Remove my picture) heads this section, then these two)
  { sec: 'Portrait', id: 'portrait', kind: 'bool', from: 'pref', label: 'Show the singer\'s portrait', title: 'The singer\'s portrait, faint behind the notes at the right of the piano roll (only a real portrait or your own picture: never a square icon)' },
  { sec: 'Portrait', id: 'portraitAlpha', kind: 'number', from: 'pref', label: 'Portrait opacity', min: 0, max: 100, step: 1, def: 32, unit: '%', title: 'How strongly the portrait shows behind the notes: 0 % none, 100 % fully' },
  { sec: 'Navigation', id: 'follow', kind: 'bool', from: 'pref', label: 'Follow the playhead during playback', title: 'While the song plays, the view turns its pages after the playhead' }, // ((1.1.1, roll) the editor's view is its own now: this can be turned off
  { sec: 'Navigation', id: 'wheel2d', kind: 'bool', from: 'fixed', v: true, label: '2D mouse wheel for scrolling' },
  { sec: 'Navigation', id: 'reversed', kind: 'bool', from: 'fixed', v: false, label: 'Reversed wheel' },
  { sec: 'Navigation', id: 'tone', kind: 'bool', from: 'fixed', v: false, label: 'Play a tone when moving a note' },
];
P.FIXED_WHY = {
  Editing: 'Notes of one part never overlap in this editor: these two are always on.',
  Navigation: 'Mouse wheel: up and down. Shift: along the song. Ctrl: zoom. Middle button: drag the view. No tone is played: these three can\'t be changed here.',
};

/* ===================================================================== the page ==================================== */
const W = () => (typeof window !== 'undefined' ? window : {});
const S = { ui: null, panels: new Map(), voices: null, asked: 0, acct: { busy: false, msg: '' } };
const studio = () => !!(W().MAPStudioEditor && W().MAPStudioEditor.enabled);
const cat = () => W().MAPVoiceCatalog || null;
const kit = () => (S.ui && S.ui.side && S.ui.side.kit) || null;
const IC = {
  effects: '<path d="M11.5 5.5c-2.3-.6-3.5.4-3.5 2.6V19M5 11h5.5M13.5 11l6 8M19.5 11l-6 8"/>',
  render: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
  products: '<path d="M7.5 18.5a4.2 4.2 0 01-.7-8.34A5.5 5.5 0 0117.4 9.3a4.6 4.6 0 01-.4 9.2H7.5z"/>',
  settings: '<circle cx="12" cy="12" r="2.8"/><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M5.8 18.2l1.7-1.7M16.5 7.5l1.7-1.7"/>',
};
function mk(tag, cls, text) { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }
const trackName = t => String((t && ((typeof t._title === 'string' && t._title.trim()) || t._name || t.name || t.title)) || '').trim(); // ((1.1.1, arrange) its own name first

/* ---- Effects ---- */
function effects(root, R) {
  const K = kit();
  if (!R.built) {
    R.built = true;
    K.title(root, 'Effects', IC.effects);
    R.sec = K.section(root, 'fx.track', 'Track effects');
    R.line = K.line('', R.sec.body);
    R.open = K.button('Open plugins…', 'The app\'s Plugins panel for this track: add, order and set its effect plugins', () => { const t = S.ui.side.track, b = t && t._plugBtn; if (b && typeof b.click === 'function') b.click(); }, R.sec.body);
  }
  const t = S.ui.side.track, can = !!(t && t._plugBtn && typeof t._plugBtn.click === 'function'), nm = trackName(t);
  const line = can ? 'The effect plugins of ' + (nm ? 'the track “' + nm + '”' : 'this track') + ' are in the app\'s Plugins panel: what you set there is what this part sounds like.' : '';
  if (R.line.textContent !== line) R.line.textContent = line;
  R.line.hidden = !can;
  R.open.disabled = !can;
  R.sec.off(can ? '' : S.ui.side.kind === 'score' || !S.ui.targetId ? 'A score with no singer has no track to put effects on' : 'Effect plugins are in the desktop app');
}

/* ---- Render ---- */
/* what the pipe says of every singer's track (a pipe without renders(), the website's: of the one being edited) */
P.renderRows = p => {
  try {
    if (p && typeof p.renders === 'function') return p.renders() || [];
    const st = p && typeof p.status === 'function' ? p.status() : null, rd = st && st.render && !st.render.other ? st.render : null;
    if (!st || !st.target) return [];
    return [{ id: String(st.target.id), label: st.target.label || st.target.plugin || 'This track', state: rd ? (rd.mixing ? 'mixing' : 'rendering') : st.state === 'error' ? 'error' : st.state === 'writing' || st.state === 'waiting' ? 'waiting' : 'ready', frac: rd ? +rd.frac || 0 : 1, words: st.state === 'error' || st.state === 'waiting' ? st.words || '' : '' }];
  } catch (e) { return []; }
};
P.renderWord = x => (x.state === 'rendering' ? (x.est ? 'about ' : '') + Math.floor((+x.frac || 0) * 100) + '%' : x.state === 'mixing' ? 'Mixing…' : x.state === 'waiting' ? 'Waiting…' : x.state === 'error' ? 'Failed' : x.state === 'ready' ? 'Up to date' : '');
function renderRows(R, list) {
  const M = W().MAPMotion, ids = list.map(x => String(x.id)), same = ids.length === R.rows.size && ids.every(id => R.rows.has(id));
  const build = () => {
    for (const id of [...R.rows.keys()]) if (!ids.includes(id)) { R.rows.get(id).el.remove(); R.rows.delete(id); }
    for (const id of ids) if (!R.rows.has(id)) {
      const el = mk('div', 'sp-rt'), name = mk('span', 'sp-rn'), word = mk('span', 'sp-rw'), bar = mk('div', 'sp-rb'), go = mk('i'), line = mk('p', 'vs-line');
      el.dataset.id = id; bar.hidden = line.hidden = true;
      for (const e of [bar, line]) e.classList.add('st-fold');
      bar.appendChild(go); el.append(name, word, bar, line);
      R.rows.set(id, { el, name, word, bar, go, line }); R.list.appendChild(el);
    }
  };
  if (!same) { if (M && M.list && R.list.isConnected) M.list(R.list, build); else build(); }
  for (const x of list) {
    const r = R.rows.get(String(x.id)), w = P.renderWord(x), on = x.state === 'rendering' || x.state === 'mixing', put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
    put(r.name, String(x.label || 'This track')); r.name.title = r.name.textContent + (x.plugin && x.plugin !== x.label ? ', ' + x.plugin : '');
    put(r.word, w);
    r.el.classList.toggle('bad', x.state === 'error');
    r.bar.hidden = !on; r.bar.classList.toggle('mix', x.state === 'mixing');
    if (on) r.go.style.transform = 'scaleX(' + (x.state === 'mixing' ? 1 : Math.round((+x.frac || 0) * 1000) / 1000) + ')';
    const line = x.state === 'error' || x.state === 'waiting' ? String(x.words || '') : '';
    if (line) put(r.line, line); // (going, it keeps its words until it has folded away)
    r.line.hidden = !line;
  }
}
function renderPanel(root, R) {
  const K = kit();
  if (!R.built) {
    R.built = true;
    K.title(root, 'Render', IC.render);
    // ((1.1.1, r4 render) as Studio 2's Render panel: TRACKS - how much of each singer's track is rendered, in percent
    // (the pipe's renders(): the host's real word, vocalpipe.js). ((1.1.15) a row for every singer, with a bar while it
    // renders, "Up to date" after it, and what went wrong; it was one line of words for the edited track, 0.8 s apart)
    takesStyle();
    R.tracks = K.section(root, 'render.tracks', 'Tracks');
    R.list = mk('div', 'sp-rl st-fold'); R.list.hidden = true; R.rows = new Map(); R.tracks.body.appendChild(R.list);
    R.score = K.section(root, 'render.score', 'Score');
    K.line('The notes, lyrics and curves of the score being edited, as a file.', R.score.body);
    R.save = K.button('Save edited score…', 'Save the edited score as a file', () => { if (S.ui.side.canSave) S.ui.side.saveScore(); else singerSave(); }, R.score.body);
    R.mix = K.section(root, 'render.mix', 'Audio');
    K.line('What all the tracks sound like together, as one WAV file.', R.mix.body);
    R.mixB = K.button('Save the mix…', 'The app\'s Save the mix…', () => { const f = W().saveMix; if (typeof f === 'function') { try { f(); } catch (e) {} } }, R.mix.body);
  }
  {
    const p = W().MAPVocalPipe || null;
    if (!R.hook && p && typeof p.on === 'function') { R.hook = true; try { p.on('status', () => fill('render')); } catch (e) {} } // (as it goes on, not only when the panels are looked at)
    renderRows(R, P.renderRows(p));
    R.list.hidden = !R.rows.size; // (empty, it would still have its gap under the line)
    R.tracks.off(R.rows.size ? '' : 'There is no singer\'s track yet');
  }
  { const w = studio() ? 'Save score…' : 'Save edited score…'; if (R.save.textContent !== w) R.save.textContent = w; } // (as the button under the panels, and as Classic's toolbar)
  const canS = !!S.ui.side.canSave, canM = typeof W().saveMix === 'function', sg = canS ? null : singerFile(true);
  R.save.disabled = !canS && !sg;
  // ((1.1.1, singer) a singer's part is saved as a file too — it was "kept in its plugin" only)
  const t = canS ? 'Save the edited score as a file' : sg ? sg.title : '';
  if (R.save.title !== t) R.save.title = t;
  R.score.off(canS || sg ? '' : S.ui.targetId != null ? 'This singer\'s part can\'t be read as a file just now' : 'Nothing to save');
  R.mixB.disabled = !canM;
  R.mix.off(canM ? '' : 'Save the mix… isn\'t in this page');
}

/* (1.1.1, singer) A singer's part as a file: Synthesizer V's — the project its plugin holds, as Studio's own .svp (every
   track of it, as Studio's File → Save As would write it); VOCALOID7's and VoiSona's — the part's notes, words and
   curves as a Synthesizer V project (vocaledit.js exportSVP: the page reads it back as a score; their own file shapes
   are not written here). ask: only whether it can be done → { title } | null. */
function singerFile(ask) {
  const ui = S.ui, id = ui && ui.targetId, part = ui && ui.part, F = W().MAPVocalFormats || {}, p = W().MAPVocalPipe, VE = W().MAPVocalEdit;
  if (id == null || !part || typeof W().saveBlob !== 'function') return null;
  const f = F[part.kind] || null, sv = !!(f && typeof f.projectText === 'function');
  if (!sv && !(VE && typeof VE.exportSVP === 'function')) return null;
  const base = (String(part.name || 'Vocal').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Vocal') + ' (edited).svp';
  const title = sv ? 'Save the Synthesizer V project this track\'s singer holds, as a .svp file' : 'Save this part\'s notes, words, pitch and the parameters Synthesizer V has too as a Synthesizer V project (.svp)';
  if (ask) return { title };
  return { title, save: async () => {
    if (sv && p && typeof p.settle === 'function') { try { await Promise.race([p.settle(), new Promise(r => setTimeout(r, 4000))]); } catch (e) {} } // (the edits on their way go in first)
    let text = null;
    try {
      if (sv) { const t = p && typeof p.targets === 'function' ? p.targets().find(x => String(x.id) === String(id)) : null, st = t && t.it && t.it.state; text = st ? f.projectText(st) : null; }
      else {
        // ((1.1.5, solid) another singer's part: a Studio 2 project made of it as a part GIVEN to Synthesizer V is made
        // (vefmt-sv.js fromParts: its words Synthesizer V's way, its pitch, the parameters both have by their shared names —
        // VOCALOID7's Dynamics, Air, Character …), as Studio's own text. exportSVP wrote VOCALOID7's note values in as
        // Synthesizer V note attributes of their own names and left its parameters out. (exportSVP: where that can't be done)
        const S2 = F.synthv, st2 = S2 && typeof S2.fromParts === 'function' && typeof S2.projectText === 'function' ? S2.fromParts([part], null, null, Object.assign({}, F, { name: String(part.name || 'Vocal') })) : null;
        text = st2 && st2.data ? S2.projectText(st2) : null;
        if (!text) text = VE.exportSVP([part], { name: String(part.name || 'Vocal') });
      }
    } catch (e) { text = null; }
    if (!text) { ui.say('This part couldn\'t be saved as a file', 3500); return false; }
    try { W().saveBlob(new Blob([text], { type: 'application/json' }), base); ui.say(sv ? 'Saved as a Synthesizer V project' : 'Saved as a Synthesizer V project: its notes, words, pitch and the parameters Synthesizer V has too', 3000); } catch (e) { ui.say('Couldn\'t save the file', 3500); }
    return true;
  } };
}
const singerSave = () => { const x = singerFile(false); return x ? x.save() : Promise.resolve(false); };

/* ---- Product Manager ---- */
function products(root, R) {
  const K = kit(), C = cat();
  if (!R.built) {
    R.built = true;
    K.title(root, 'Product manager', IC.products);
    R.acct = K.section(root, 'pm.account', 'Dreamtonics account');
    R.line = K.line('', R.acct.body);
    const row = mk('div', 'vs-btns');
    const signIn = async () => {
      const C2 = cat();
      if (!C2 || S.acct.busy || typeof C2.account !== 'function') return;
      S.acct.busy = true; S.acct.msg = 'Sign in to Dreamtonics in the window that opened. It closes by itself once your voices are read.'; fill('products');
      let r = null;
      try { r = await C2.account(); } catch (e) { r = null; }
      S.acct.busy = false;
      S.acct.msg = r && r.ok ? n(r.count, 'voice', 'voices') + ' from your Dreamtonics account.' : 'Your Dreamtonics account wasn\'t read' + (r && r.why === 'closed' ? ': the window was closed before it was.' : '.');
      S.voices = null; fill('products');
    };
    const forget = async () => {
      const C2 = cat();
      if (!C2 || S.acct.busy || typeof C2.forgetAccount !== 'function') return;
      S.acct.busy = true; fill('products');
      try { await C2.forgetAccount(); } catch (e) {}
      S.acct.busy = false; S.acct.msg = 'Your Dreamtonics account is forgotten here (its voices and its sign-in).';
      S.voices = null; fill('products');
    };
    R.signIn = K.button('Sign in to Dreamtonics…', 'Shows which Synthesizer V Studio 2 voices are yours: you sign in on Dreamtonics\' own page, and only the list of your voices is kept', signIn, row);
    R.forget = K.button('Forget', 'Forgets your Dreamtonics account here: its list of voices and its sign-in', forget, row);
    R.acct.body.appendChild(row);
    R.msg = K.line('', R.acct.body);
    R.vs = K.section(root, 'pm.voices', 'Voices');
    R.count = K.line('', R.vs.body);
    K.line('Every installed voice of Synthesizer V Studio 2, Synthesizer V Studio 1, VOCALOID7 and VoiSona can sing a vocal track: pick one in the Voice panel.', R.vs.body);
  }
  const can = !!(C && typeof C.canAccount === 'function' && C.canAccount());
  let acct = null;
  try { const inf = C && typeof C.info === 'function' ? C.info() : null; acct = inf && inf.sv2Account ? inf.sv2Account : null; } catch (e) { acct = null; }
  const line = can ? P.acctLine(acct) : '';
  if (R.line.textContent !== line) R.line.textContent = line;
  R.line.hidden = !can;
  const words = acct ? 'Refresh' : 'Sign in to Dreamtonics…';
  if (R.signIn.textContent !== words) R.signIn.textContent = words;
  R.signIn.disabled = !can || S.acct.busy; R.forget.disabled = !can || S.acct.busy || !acct; R.forget.hidden = !acct;
  if (R.msg.textContent !== S.acct.msg) R.msg.textContent = S.acct.msg;
  R.msg.hidden = !S.acct.msg;
  R.acct.off(can ? '' : 'The Dreamtonics account is read by the desktop app: it says which Synthesizer V Studio 2 voices are yours');
  // the installed voices, counted once (and again after the account changed)
  const real = !!(C && typeof C.list === 'function' && W().mapApp); // (a browser's catalog only has made-up stand-ins: not counted as installed)
  if (!S.voices && real && Date.now() - S.asked > 3000) {
    S.asked = Date.now();
    let job = null;
    try { job = C.list(); } catch (e) { job = null; }
    Promise.resolve(job).then(l => { if (Array.isArray(l)) { S.voices = l; fill('products'); } }, () => {});
  }
  const names = (C && C.LABEL) || (S.ui.pure && S.ui.pure.ENGINES) || {}, txt = S.voices ? P.voiceCounts(S.voices, names) : '';
  const cl = !real ? '' : S.voices ? (txt ? 'Installed: ' + txt + '.' : 'No installed voice was found.') : 'Looking for the installed voices…';
  if (R.count.textContent !== cl) R.count.textContent = cl;
  R.count.hidden = !cl;
  R.vs.off(real ? '' : 'Installed voices are found by the desktop app');
}

/* ---- Settings ---- */
function settings(root, R) {
  const K = kit(), side = S.ui.side;
  if (!R.built) {
    R.built = true; R.rows = [];
    K.title(root, 'Settings', IC.settings);
    const secs = new Map();
    for (const d of P.SETTINGS) {
      let sec = secs.get(d.sec);
      if (!sec) {
        secs.set(d.sec, (sec = K.section(root, 'set.' + d.sec, d.sec)));
        if (d.sec === 'Portrait') { R.port = mk('div', 'sp-port'); sec.body.appendChild(R.port); R.portSec = sec; } // ((1.1.1, round 2) the voice's portrait, filled by vocalportrait.js
      }
      const set = v => {
        if (d.from === 'pref') side.setPref(d.id, d.kind === 'text' ? String(v).trim().slice(0, 24) || 'la' : v);
        else if (d.from === 'view') side.setView(d.id, v);
        else if (d.from === 'rows') side.setRows(v);
        fill('settings');
      };
      const live = d.from === 'rows' ? v => side.setRows(v) : d.id === 'portraitAlpha' ? v => side.setPref(d.id, v) : null; // (the roll follows the slider as it is dragged)
      const ctl = d.kind === 'bool' ? K.check(d, { change: set }) : d.kind === 'text' ? K.text(d, { scope: 'set', change: set }) : K.slider(d, { scope: 'set', input: live, change: set });
      sec.body.appendChild(ctl.el);
      R.rows.push({ d, ctl });
    }
    for (const [name, sec] of secs) if (P.FIXED_WHY[name]) K.line(P.FIXED_WHY[name], sec.body);
    const about = K.section(root, 'set.Keys', 'Keys');
    K.line('The keys and the mouse are Synthesizer V Studio 2\'s defaults (Alt+1 … Alt+4: the modes, Ctrl+B: Note settings, K: the Voice panel). The status bar under the roll says what the mouse does where it is.', about.body);
    K.line('These settings are kept on this computer, for every project.', about.body);
  }
  const prefs = side.prefs, view = side.view;
  if (R.port) { const VPT = W().MAPVocalPortrait; if (VPT && typeof VPT.settingsRow === 'function') { try { VPT.settingsRow(R.port); } catch (e) {} } else R.port.hidden = true; } // ((1.1.1, round 2)
  for (const r of R.rows) {
    const d = r.d, v = d.from === 'pref' ? prefs[d.id] : d.from === 'view' ? view[d.id] : d.from === 'rows' ? side.rows : d.v;
    r.ctl.set({ v, off: d.from === 'fixed', title: d.from === 'fixed' ? P.FIXED_WHY[d.sec] : d.title || '' });
  }
}

/* ===================================================================== (1.1.1, singer) AI RETAKES ==================
   Synthesizer V's AI Retakes, done in the editor — they were "made in Synthesizer V Studio's own window" before. A
   note's takes are its own list in the project (vefmt-sv.js AI RETAKES: format.takesView / format.retake); a step on
   them is a note's edit ('set' with f.takes), so the plugin sings the new take after the write, and Undo / Redo work as
   for any edit. Where:
   - the Notes panel's AI RETAKES section (vocalcurves.js asks MAPSidePanels.takes.build): Studio 2's New Take buttons
     All / Pitch / Timing / Timbre (Studio 1: All / Pitch / Timbre — its two lists), the selected note's takes by name
     (a click: that take sings; the heart: liked; ×: deleted — never the Default one), Previous / Next, Crop to Active
     Takes, Crop to Active/Liked Takes; Studio 1: the active take's Expressiveness (−1 … 1) for each list;
   - Studio 2's Auto-Process → AI Retakes, as commands (MAPVocalUI.registerCommand; the menu bar shows them):
     retakeNew (Alt+T: all three seeds anew), retakeNext, retakePrev, retakeCrop (Shift+Alt+T), retakeCropLiked;
   - the roll: the name of the take that sings under every note that has takes (Studio 2's AI Retake widget —
     shown here, chosen in the Notes panel). */
P.TAKE_CMDS = {
  retakeNew: { op: 'new', o: { which: 'all' }, label: 'Generate a new take' },
  retakeNext: { op: 'next', label: 'Select the next take' },
  retakePrev: { op: 'prev', label: 'Select the previous take' },
  retakeCrop: { op: 'crop', label: 'Crop to active takes' },
  retakeCropLiked: { op: 'cropLiked', label: 'Crop to active/liked takes' },
};
/* what is said when a step changes nothing */
P.NO_TAKE = { new: 'No new take: these notes have as many takes as they can', next: 'These notes have one take: make a new one first', prev: 'These notes have one take: make a new one first',
  crop: 'Nothing to crop: these notes have no other take', cropLiked: 'Nothing to crop: these notes have no other take' };
/* the edits one step of AI Retakes makes on notes (fmt: the part's format, with retake) → [{ t: 'set', id, f: { takes } }] */
P.retakeOps = (fmt, part, notes, op, o) => {
  const out = [];
  if (!fmt || typeof fmt.retake !== 'function') return out;
  for (const n of Array.isArray(notes) ? notes : []) {
    let t = null;
    try { t = fmt.retake(part, n, op, o || {}); } catch (e) { t = null; }
    if (t) out.push({ t: 'set', id: n.id, f: { takes: t } });
  }
  return out;
};
/* the words under a note that has takes ('' none): Studio 2 "Take 2"; Studio 1 its two lists, "Pitch: Take 2 · Timbre: Take 1" */
P.takeLabel = note => {
  const T = note && note.takes;
  if (!T || typeof T !== 'object') return '';
  const one = L => (L && Array.isArray(L.takes) && (L.takes.length > 1 || (L.activeTakeId != null && L.activeTakeId !== 0)) ? (L.activeTakeId ? 'Take ' + L.activeTakeId : 'Default') : '');
  if (T.takes) return one(T.takes);
  const p = one(T.pitchTakes), b = one(T.timbreTakes);
  return [p ? 'Pitch: ' + p : '', b ? 'Timbre: ' + b : ''].filter(Boolean).join(', ');
};
const TK = { style: null };
const fmtOf = part => { const F = W().MAPVocalFormats || {}, f = part && part.kind ? F[part.kind] : null; return f && typeof f.retake === 'function' ? f : null; };
const ses = () => (S.ui && S.ui.session) || null;
const partNow = () => (S.ui && S.ui.part) || null;
const takesCan = () => { try { const c = S.ui && S.ui.side ? S.ui.side.caps() : null; return !!(c && c.takes && fmtOf(partNow())); } catch (e) { return false; } };
const chosenNotes = () => { const p = partNow(), ids = new Set(((S.ui && S.ui.selection) || []).map(String)); return p && Array.isArray(p.notes) && ids.size ? p.notes.filter(n => ids.has(String(n.id))) : []; };
/* one step on the selected notes (or the given ones) → true: done */
function retakeRun(op, o, label, notes) {
  const s = ses(), part = partNow(), f = fmtOf(part), ns = notes || chosenNotes();
  if (!s || !part || !f) return false;
  if (S.ui.holding) { S.ui.say(S.ui.holdWhy || 'Changing the voice…', 1600); return false; } // ((1.1.5, wf-ui) the part holds still: MAPVocalUI.holding
  if (!takesCan()) { S.ui.say((S.ui.side.why && S.ui.side.why('takes')) || 'This singer has no AI retakes', 3500); return false; }
  if (!ns.length) { S.ui.say('Select the notes first', 2200); return false; }
  const ops = P.retakeOps(f, part, ns, op, o);
  if (!ops.length) { const w = P.NO_TAKE[op]; if (w) S.ui.say(w, 2600); return false; }
  try { s.apply(ops, label); } catch (e) { S.ui.say('Couldn\'t change the takes', 3000); return false; }
  try { S.ui.redraw(); } catch (e) {}
  if (op === 'new') S.ui.say(ops.length === 1 ? 'A new take: it sings once the singer has it' : ops.length + ' notes have a new take', 2400);
  return true;
}
function takesStyle() { // (this file's own rules: the takes, and Render's rows)
  if (TK.style || typeof document === 'undefined' || !document.head) return;
  const st = TK.style = mk('style');
  st.id = 'tk-style';
  st.textContent = [
    '.tk{display:flex;flex-direction:column;gap:8px}',
    '.tk .tk-new{display:flex;gap:4px}.tk .tk-new>.vs-btn{flex:1 1 0;min-width:0;padding:0 4px}',
    '.tk .tk-list{display:flex;flex-direction:column;gap:2px}',
    '.tk .tk-h{margin:2px 0 0;font-weight:600;color:var(--vs-fg)}',
    '.tk .tk-row{display:flex;align-items:center;gap:4px;height:24px;padding:0 4px 0 8px;border:1px solid var(--line);box-sizing:border-box;border-radius:6px;background:var(--vs-ctl);cursor:pointer}',
    '.tk .tk-row:hover{border-color:var(--vs-acc)}',
    '.tk .tk-row.on{border-color:var(--vs-acc);background:color-mix(in srgb,var(--accent) 18%,var(--surface));color:var(--vs-fg)}',
    '.tk .tk-row .tk-n{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.tk .tk-row button{width:20px;height:20px;padding:0;border:0;border-radius:3px;background:none;color:var(--vs-mut);font:inherit;line-height:1;cursor:pointer;flex:none}',
    '.tk .tk-row button:hover{color:var(--vs-fg);background:color-mix(in srgb,var(--fg) 12%,transparent)}',
    '.tk .tk-row button.lk{color:#e53965}',
    '.tk .tk-row button:disabled{visibility:hidden}',
    '.tk .tk-nav{display:flex;gap:4px}.tk .tk-nav>.vs-btn{flex:1 1 0;min-width:0;padding:0 4px}',
    '.tk[hidden],.tk .tk-list[hidden]{display:none}',
    // Render's Tracks: a singer's name, how far it is, a bar while it renders, what went wrong
    '.sp-rl{display:flex;flex-direction:column;gap:8px}.sp-rl[hidden]{display:none}',
    '.sp-rt{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:8px;color:var(--vs-lab)}',
    '.sp-rt .sp-rn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.sp-rt .sp-rw{color:var(--vs-mut);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.sp-rt.bad .sp-rw{color:#d9534f}',
    '.sp-rt>div,.sp-rt>p{grid-column:1/-1;margin-top:5px}',
    '.sp-rt>[hidden]{display:none}',
    '.sp-rt .sp-rb{height:4px;border-radius:99px;background:var(--vs-track);overflow:hidden}',
    '.sp-rt .sp-rb i{display:block;height:100%;background:var(--vs-acc);transform-origin:0 50%;transition:transform .22s cubic-bezier(.2,.7,.2,1)}',
  ].join('\n');
  document.head.appendChild(st);
}
/* The Notes panel's AI RETAKES section (host: its body) → { el, fill(notes) } — fill with the selected notes. */
function takesBuild(host) {
  const K = kit();
  if (!K || typeof document === 'undefined') return null;
  takesStyle();
  const el = mk('div', 'tk'), R = { lists: [], v2: null, sig: '' };
  const newRow = mk('div', 'tk-new'), lab = mk('div', 'vs-sub', 'New take');
  const mkNew = (txt, which, tip) => K.button(txt, tip, () => retakeRun('new', { which }, 'New take' + (which === 'all' ? '' : ' (' + which + ')')), newRow);
  R.bAll = mkNew('All', 'all', 'A new take of the selected notes: pitch, timing and timbre all anew (Alt+T)');
  R.bPitch = mkNew('Pitch', 'pitch', 'A new take of the pitch curve');
  R.bTiming = mkNew('Timing', 'timing', 'A new take of the timing and the length of the phonemes');
  R.bTimbre = mkNew('Timbre', 'timbre', 'A new take of the timbre and the pronunciation');
  R.box = mk('div', 'tk-list');
  R.many = K.line('', el);
  const nav = mk('div', 'tk-nav');
  R.prev = K.button('‹ Previous', 'Select the previous take of the selected notes', () => retakeRun('prev', {}, 'Select the previous take'), nav);
  R.next = K.button('Next ›', 'Select the next take of the selected notes', () => retakeRun('next', {}, 'Select the next take'), nav);
  const crop = mk('div', 'vs-btns');
  R.crop = K.button('Crop to active takes', 'Deletes every take of the selected notes but the one that sings (and the Default one) (Shift+Alt+T)', () => retakeRun('crop', {}, 'Crop to active takes'), crop);
  R.cropL = K.button('Crop to active/liked takes', 'Deletes every take of the selected notes but the one that sings, the liked ones (♥) and the Default one', () => retakeRun('cropLiked', {}, 'Crop to active/liked takes'), crop);
  el.append(lab, newRow, R.box, R.many, nav, crop);
  host.appendChild(el);
  for (const e of [R.box, R.many]) e.classList.add('st-fold');
  /* the takes of one list, as rows. ((1.1.15) each row stays the row of its take: only what is different is written into
     it, a new one comes in and a deleted one goes (MAPMotion.list) — every step made the whole list anew) */
  const step = (op, o, label) => { const s2 = ses(), n = s2 && R.note && typeof s2.note === 'function' ? s2.note(R.note.id) : null; retakeRun(op, o, label, [n || R.note]); }; // (the note as it is now)
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const rowOf = (X, which) => {
    const row = mk('div', 'tk-row'), name = mk('span', 'tk-n'), like = mk('button'), del = mk('button', '', '×'), Q = { row, name, like, del, t: null };
    row.setAttribute('role', 'button');
    like.type = del.type = 'button';
    row.addEventListener('click', e => { if (e.target === like || e.target === del) return; step('pick', { id: Q.t.id, which }, 'Select ' + Q.t.name.toLowerCase()); });
    like.addEventListener('click', e => { e.stopPropagation(); if (e.detail) like.blur(); step('like', { id: Q.t.id, which, on: !Q.t.liked }, Q.t.liked ? 'Unlike a take' : 'Like a take'); });
    del.addEventListener('click', e => { e.stopPropagation(); if (e.detail) del.blur(); step('delete', { id: Q.t.id, which }, 'Delete ' + Q.t.name.toLowerCase()); });
    row.append(name, like, del);
    return Q;
  };
  const listOf = L => {
    const which = L.which === 'all' ? undefined : L.which, X = { wrap: mk('div', 'tk-list'), rows: new Map(), sl: null };
    X.wrap.dataset.key = 'list.' + L.which;
    X.fill = L => {
      const ids = L.takes.map(t => t.id), have = [...X.rows.keys()], change = () => {
        for (const id of have) if (!ids.includes(id)) { X.rows.get(id).row.remove(); X.rows.delete(id); }
        for (const t of L.takes) if (!X.rows.has(t.id)) {
          const Q = rowOf(X, which); Q.row.dataset.key = 'take.' + t.id;
          X.rows.set(t.id, Q);
          if (X.sl) X.wrap.insertBefore(Q.row, X.sl.el); else X.wrap.appendChild(Q.row);
        }
      };
      if (ids.length !== have.length || ids.some(id => !X.rows.has(id))) { const M = W().MAPMotion; if (M && M.list && X.wrap.isConnected) M.list(X.wrap, change); else change(); }
      for (const t of L.takes) {
        const Q = X.rows.get(t.id), cls = 'tk-row' + (t.active ? ' on' : ''), lk = t.liked ? 'lk' : '';
        Q.t = t; put(Q.name, t.name);
        if (Q.row.className !== cls) Q.row.className = cls;
        if (Q.like.className !== lk) Q.like.className = lk;
        put(Q.like, t.liked ? '♥' : '♡');
        Q.row.title = t.active ? t.name + ' sings now' : 'Click: ' + t.name + ' sings';
        Q.row.setAttribute('aria-pressed', t.active ? 'true' : 'false');
        Q.like.title = t.liked ? 'Liked: kept by “Crop to active/liked takes”. Click: not liked' : 'Like this take (♥): “Crop to active/liked takes” keeps it';
        Q.del.title = 'Delete ' + t.name; Q.del.disabled = t.id === 0;
      }
      if (X.sl) { const act = L.takes.find(t => t.active) || L.takes[0]; X.sl.set({ v: act ? act.expr : 0, title: 'How far ' + (act ? act.name : 'the take') + ' strays: lower is steadier, higher more lively' }); }
    };
    if (which) { // (Studio 1: two lists by name, each with the active take's Expressiveness)
      X.wrap.appendChild(mk('p', 'tk-h', L.label)).dataset.key = 'name';
      X.sl = K.slider({ id: 'tkExpr' + which, label: 'Expressiveness', min: -1, max: 1, def: 0, unit: '', step: 0.01 }, { scope: 'tk', change: v => step('expr', { which, value: v }, 'Expressiveness') });
      X.sl.el.dataset.key = 'expr'; X.wrap.appendChild(X.sl.el);
    }
    return X;
  };
  R.fill = notes => {
    const part = partNow(), f = fmtOf(part), ns = Array.isArray(notes) ? notes : [], n0 = !ns.length, can = takesCan();
    let views = [];
    try { views = f ? ns.map(n => f.takesView(part, n)) : []; } catch (e) { views = []; }
    const v2 = views.length ? views[0].v2 : !!(part && part.extra && part.extra.v2);
    R.bTiming.hidden = !v2; // (Studio 1 has no timing takes)
    for (const b of [R.bAll, R.bPitch, R.bTiming, R.bTimbre, R.prev, R.next, R.crop, R.cropL]) b.disabled = n0 || !can;
    const more = views.some(v => v.more);
    R.prev.disabled = R.next.disabled = n0 || !can || !views.some(v => v.lists.some(L => L.takes.length > 1));
    R.crop.disabled = R.cropL.disabled = n0 || !can || !views.some(v => v.lists.some(L => L.takes.length > 1));
    // one note: its takes (several notes: what the buttons do)
    if (ns.length === 1 && views[0]) {
      const lists = views[0].lists, sig = JSON.stringify([ns[0].id, views[0]]), kinds = lists.map(L => L.which).join();
      if (sig !== R.sig) {
        R.sig = sig; R.note = ns[0];
        if (R.kinds !== kinds) { R.kinds = kinds; R.box.textContent = ''; R.lists = lists.map(listOf); for (const X of R.lists) R.box.appendChild(X.wrap); }
        lists.forEach((L, i) => R.lists[i].fill(L));
      }
      R.note = ns[0];
    }
    R.box.hidden = ns.length !== 1;
    const msg = n0 ? 'Select one or more notes: a new take is made for each.' : ns.length > 1 ? ns.length + ' notes selected: a new take, the next or previous one and a crop go to every one of them.' + (more ? '' : ' None has a take of its own yet.') : '';
    if (msg) put(R.many, msg); // (going, it keeps its words until it has folded away)
    R.many.hidden = !msg;
  };
  return { el, fill: R.fill };
}
/* the roll: the name of the take that sings, under every note that has takes */
function takesPaint(ctx, G) {
  const ui = S.ui, part = partNow(), s = ses(), g = ui && ui.geo;
  if (!part || !s || !g || !fmtOf(part) || typeof s.notesIn !== 'function' || !(G.rowH > 5)) return;
  const a = g.tickAt(G.x0), b = g.tickAt(G.x0 + G.aw);
  let list = [];
  try { list = s.notesIn(a, b); } catch (e) { list = []; }
  if (!list.length) return;
  const r = G.r || 1, fs = Math.max(8, Math.min(11, G.rowH / r * 0.55)) * r;
  ctx.font = '500 ' + fs + 'px ' + ((ui.look && ui.look().font) || 'system-ui, -apple-system, "Segoe UI", sans-serif'); // ((1.1.15) as the note's word above it
  ctx.textBaseline = 'top';
  ctx.fillStyle = (ui.look && ui.look().muted) || 'rgba(190,190,196,.9)'; // ((1.1.1, round 4) the editor's own muted ink: the app's theme's
  for (const n of list) {
    const t = P.takeLabel(n);
    if (!t) continue;
    const x = g.xOf(n.on), y = g.yOf(n.key) + G.rowH / 2 + 2 * r;
    if (y > G.y1 || y + fs < G.y0) continue;
    ctx.fillText(t, x + 2 * r, y, Math.max(20 * r, g.xOf(n.on + n.dur) - x - 4 * r)); // (inside the note's own width: the next note may have a name of its own)
  }
}
function takesAttach(ui) {
  for (const id of Object.keys(P.TAKE_CMDS)) {
    const c = P.TAKE_CMDS[id];
    try { ui.registerCommand(id, () => retakeRun(c.op, c.o || {}, c.label), () => takesCan() && chosenNotes().length > 0); } catch (e) {}
  }
  try { if (typeof ui.registerUnder === 'function') ui.registerUnder({ id: 'takes', order: 30, paint: takesPaint }); } catch (e) {}
}

const DEFS = [
  { id: 'effects', label: 'Effects', order: 40, icon: IC.effects, title: 'Effects: the track\'s effect plugins', fn: effects },
  { id: 'render', label: 'Render', order: 50, icon: IC.render, title: 'Render: save the edited score, or the mix', fn: renderPanel },
  // ((1.1.15) the Product Manager tab REMOVED at the user's word ("remove the product manager tab"): the Dreamtonics sign-in
  // stays in the voice list (voicepicker.js vp-acct / vp-signin); products() is kept, unregistered
  { id: 'settings', label: 'Settings', order: 80, icon: IC.settings, title: 'Settings: the editor\'s own preferences', fn: settings },
];
function fill(id) {
  const X = S.panels.get(id);
  if (!X || !X.open || !S.ui || !kit()) return;
  if (!X.root) {
    const host = S.ui.panelEl ? S.ui.panelEl(id) : null;
    if (!host) return;
    X.root = mk('div', 'sp sp-' + id);
    host.appendChild(X.root);
  }
  try { X.def.fn(X.root, X.R); } catch (e) {}
}
function attach(ui) {
  if (!ui || typeof ui.registerPanel !== 'function' || S.ui) return false;
  S.ui = ui;
  for (const d of DEFS) {
    const X = { def: d, open: false, root: null, R: {}, api: null };
    S.panels.set(d.id, X);
    X.api = ui.registerPanel({ id: d.id, label: d.label, side: true, order: d.order, icon: d.icon, title: d.title,
      show(on) { X.open = !!on; if (on) fill(d.id); },
      paint() { if (X.open && !X.root) fill(d.id); } });
  }
  takesAttach(ui); // (1.1.1, singer) AI Retakes' commands and the takes' names on the roll
  const again = () => { for (const [id, X] of S.panels) if (X.open) fill(id); };
  for (const ev of ['part', 'mode', 'voice', 'panel']) try { ui.on(ev, again); } catch (e) {}
  if (typeof setInterval === 'function' && typeof document !== 'undefined') { const t = setInterval(again, 800); if (t && typeof t.unref === 'function') t.unref(); } // (the toolbar's switches, the tracks and the account may change elsewhere: the panels follow)
  return true;
}

const API = { pure: P, attach, fill, _state: S,
  takes: { build: takesBuild, run: (op, o, label, notes) => retakeRun(op, o, label, notes), paint: takesPaint }, singerFile }; // (1.1.1, singer) the Notes panel's AI RETAKES (vocalcurves.js), the commands' steps
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') { window.MAPSidePanels = API; if (window.MAPVocalUI && typeof document !== 'undefined') attach(window.MAPVocalUI); }
})();
