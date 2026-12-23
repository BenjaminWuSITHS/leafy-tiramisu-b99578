/* Multi Audio Player — the Studio layout's Export panel and Import options ((tlq-formats), the editor round):
   window.MAPStudioFormats. The Studio layout only (on the website with the editor, from ve/: index.html WS_FILES).
   - The Export side panel of the vocal editor (MAPVocalUI.registerPanel, side): the edited tracks as another
     program's score file (scoreio.js MAPScoreIO.write: the kind, the name, which tracks, what goes along), the sound
     through the app's own Save the mix…, and the tracks' phoneme timing as label files (as the Phoneme Timing lane
     has them).
   - File > Export in the editor's menus (vocaltop.js asks menu() and calls exportAs(id)).
   - Import tracks: three choices in the page's Import tracks dialog, as the reference editor's track importer has them — keep
     the beats (the added parts follow this score's tempo), take the file's tempo, take the file's time signature
     (the last two are an edit of the open part's time: one undo step, vocaledit.js's 'time' operation).
   Nothing here renders sound, and nothing is written but through the page's saveBlob. */
(function () {
'use strict';
if (typeof window === 'undefined' || typeof document === 'undefined') return;
const UI = () => window.MAPVocalUI || null, IO = () => window.MAPScoreIO || null, VE = () => window.MAPVocalEdit || null;
const KEY = 'map.desktop.studio.export';
const S = { on: false, reg: false, api: null, root: null, R: null, open: false, prefs: { fmt: 'svp', pitch: true, params: true, words: true, lead: true, name: '' }, off: new Set(), sig: '', imp: { align: false, tempo: false, meter: false } };
const mk = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const words = (id, fallback) => { let t = ''; try { t = typeof window.MAPStudioTexts === 'function' ? window.MAPStudioTexts()[id] : ''; } catch (e) { t = ''; } return t || fallback; }; // (the catalog's words: index.html MAP_TEXTS)
const say = (t, ms) => { const u = UI(); try { if (u && u.say) u.say(t, ms || 3000); } catch (e) {} };
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') for (const k of Object.keys(S.prefs)) if (typeof j[k] === typeof S.prefs[k] && k !== 'name') S.prefs[k] = j[k]; } catch (e) {}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, S.prefs, { name: undefined }))); } catch (e) {} };
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4.5M13.5 3 19 8.5M13.5 3v5.5H19m0 0V11m-5 6.5h7m-2.8-3 3 3-3 3"/></svg>';

/* ---- the tracks there are: every part the editor's strip offers, as the editor's part (a VPart) ---- */
function baseScore() { try { return typeof impBase === 'function' ? impBase() : null; } catch (e) { return null; } } // (index.html: the loaded score, also while the editor's own stands in for it)
function tracks(light) { // (light: only what the menu and the panel show — a track's names and how many notes it has)
  const u = UI(), v = VE(), out = [];
  if (!u || typeof u.parts !== 'function') return out;
  let cs = [];
  try { cs = u.parts() || []; } catch (e) { cs = []; }
  const base = baseScore();
  let sp = null, sc = null;
  const counts = () => { if (!sc) { try { sc = v && v.scoreCounts ? v.scoreCounts(base || undefined) || [] : []; } catch (e) { sc = []; } } return sc; };
  const scoreParts = () => { if (!sp) { try { sp = v && v.scoreParts ? v.scoreParts(base || undefined) || [] : []; } catch (e) { sp = []; } } return sp; };
  for (const c of cs) {
    if (!c) continue;
    const q = light && c.kind === 'score' ? counts()[c.t] || null : null;
    let part = q ? q.part : c.kind === 'score' ? scoreParts()[c.t] || null : c.full || null;
    if (u.active && u.choice === c.v && u.part && Array.isArray(u.part.notes)) part = u.part; // (the one being edited: as it is this moment)
    const mix = c.kind === 'score' ? (base && Array.isArray(base.mix) ? base.mix[c.t] : null) : part && part.mix ? part.mix : null;
    out.push({ id: String(c.v), label: String(c.label || (part && part.name) || 'Track'), sub: String(c.sub || ''), part, mix: mix || null, n: part && Array.isArray(part.notes) ? part.notes.length : q ? q.n : 0 });
  }
  return out;
}
const picked = list => list.filter(t => t.n > 0 && !S.off.has(t.id));
function nameNow() {
  if (S.prefs.name.trim()) return S.prefs.name.trim();
  const b = baseScore(), n = b && typeof b.fileName === 'string' && b.fileName !== 'Vocal tracks' ? b.fileName.replace(/\.[a-z0-9]+$/i, '') : '';
  return n || 'Song';
}
function songNow(list) {
  const io = IO(), P = S.prefs;
  return io.songOfParts(list.map(t => Object.assign({}, t.part, { name: t.label })), { name: nameNow(), mix: list.map(t => t.mix), pitch: P.pitch, params: P.params, words: P.words });
}
/* the chosen tracks written as that kind of file and handed to the page to save → true: saved */
function exportAs(id, o) {
  const io = IO(), u = UI();
  if (id === 'panel') { openPanel(); return false; }
  if (!io || typeof window.saveBlob !== 'function') { say('Export is not ready yet'); return false; }
  if (u && u.holding) { say(u.holdWhy || 'One moment…', 1600); return false; }
  const all = tracks(), list = o && o.all ? all.filter(t => t.n > 0) : picked(all);
  if (!list.length) { say(all.some(t => t.n > 0) ? 'Pick a track to export' : 'There are no notes to export'); return false; }
  try {
    const F = io.FORMATS.find(f => f.id === id), w = io.write(id, songNow(list), { name: nameNow(), lead: S.prefs.lead });
    window.saveBlob(new Blob([w.bytes], { type: w.type }), w.name);
    say('Saved ' + w.name + (w.count > 1 ? ', a file for each of ' + w.count + ' tracks' : F ? ', for ' + F.label : ''), 3500);
    return true;
  } catch (e) { say(e && typeof e.say === 'string' ? e.say : "Couldn't export the score", 3500); return false; }
}
/* File > Export: the four kinds the reference editor's own menu shows, then the panel with all of them */
function menu() {
  const io = IO();
  if (!S.on || !io) return null;
  const any = tracks(true).some(t => t.n > 0), why = any ? '' : 'There are no notes to export';
  const items = ['vsqx', 'vpr', 'ustx', 'svp'].map(id => { const F = io.FORMATS.find(f => f.id === id); return { id, label: F.label + ' (.' + F.ext + ')', title: F.keeps, on: any, why }; });
  items.push({ id: 'panel', label: 'More Kinds and Options…', title: 'The Export panel: every kind of file, the tracks and what goes along', on: true });
  return items;
}
function openPanel() { const u = UI(); try { if (S.api) S.api.open(); else if (u && u.showPanel) u.showPanel('export'); } catch (e) {} }

/* ---- phoneme timing as label files: each chosen track's phonemes where the Phoneme Timing lane has them ---- */
function labs(list) {
  const io = IO(), v = VE(), Ph = window.MAPVocalPhon, out = [];
  if (!io || !v || !Ph || typeof Ph.layout !== 'function') return out;
  for (const t of list) {
    const p = t.part;
    let rows = [];
    try { rows = Ph.layout(p.notes, 0, p.notes.length - 1, { secOf: k => v.secOf(p, k), tickOf: s => v.tickOf(p, s), mode: Ph.modeOf(p), lang: Ph.langOf(p) }); } catch (e) { rows = []; }
    const spans = [];
    for (const R of rows) for (let i = 0; R.syms && i < R.syms.length; i++) spans.push({ s: R.at[i], e: R.at[i + 1], ph: R.syms[i] });
    const text = io.labOf(spans);
    if (text) out.push({ name: t.label.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.lab', bytes: new TextEncoder().encode(text) });
  }
  return out;
}
function saveLabs() {
  const io = IO(), list = picked(tracks());
  if (!io || typeof window.saveBlob !== 'function' || !list.length) { say('Pick a track with notes first'); return; }
  const files = labs(list);
  if (!files.length) { say('These tracks have no phonemes to time'); return; }
  if (files.length === 1) window.saveBlob(new Blob([files[0].bytes], { type: 'text/plain' }), files[0].name);
  else window.saveBlob(new Blob([io.zipStore(files)], { type: 'application/zip' }), nameNow() + ' (timing labels).zip');
  say(files.length === 1 ? 'Saved ' + files[0].name : 'Saved the labels of ' + files.length + ' tracks', 3200);
}

/* ---- the panel ---- */
function build(root) {
  const u = UI(), K = u.side.kit, io = IO(), R = S.R = {};
  K.title(root, 'Export', ICON);
  R.file = K.section(root, 'export.file', 'Score file');
  K.line(words('exp.file', 'The tracks as a file another singing program opens.'), R.file.body);
  R.fmt = K.choice({ id: 'fmt', label: 'Kind', choices: io.FORMATS.map(f => ({ value: f.id, label: f.label + ' (.' + f.ext + ')' })) }, { scope: 'exp', change: v => { S.prefs.fmt = String(v); keep(); fill(); } });
  R.keeps = mk('p', 'vs-line tf-keeps');
  R.name = K.text({ id: 'name', label: 'Name' }, { scope: 'exp', change: v => { S.prefs.name = String(v || ''); fill(); } });
  R.pitch = K.check({ id: 'pitch', label: 'Drawn pitch' }, { change: v => { S.prefs.pitch = v; keep(); } });
  R.params = K.check({ id: 'params', label: 'Parameters' }, { change: v => { S.prefs.params = v; keep(); } });
  R.words = K.check({ id: 'words', label: 'Words and phonemes' }, { change: v => { S.prefs.words = v; keep(); } });
  R.lead = K.check({ id: 'lead', label: 'Empty first bar' }, { change: v => { S.prefs.lead = v; keep(); } });
  R.file.body.append(R.fmt.el, R.keeps, R.name.el, R.pitch.el, R.params.el, R.words.el, R.lead.el);
  R.tracks = K.section(root, 'export.tracks', 'Tracks');
  R.list = mk('div', 'tf-tracks st-fold'); R.list.hidden = true;
  R.tracks.body.appendChild(R.list);
  R.go = K.button('Export…', '', () => exportAs(S.prefs.fmt), root);
  R.go.classList.add('tf-go');
  R.audio = K.section(root, 'export.audio', 'Audio');
  K.line(words('exp.audio', 'What all the tracks sound like together, as one WAV file.'), R.audio.body);
  R.mix = K.button('Save the mix…', '', () => { const f = window.saveMix; if (typeof f === 'function') { try { f(); } catch (e) {} } }, R.audio.body);
  R.lab = K.section(root, 'export.lab', 'Timing labels');
  K.line(words('exp.lab', 'The chosen tracks\' phonemes with their times, as label files (.lab), where the Phoneme Timing lane has them.'), R.lab.body);
  R.labB = K.button('Save timing labels…', '', saveLabs, R.lab.body);
}
function fill() {
  const u = UI(), io = IO();
  if (!S.open || !u || !u.side || !u.side.kit || !io) return;
  if (!S.root) { const host = u.panelEl ? u.panelEl('export') : null; if (!host) return; S.root = mk('div', 'sp sp-export'); host.appendChild(S.root); build(S.root); }
  const R = S.R, P = S.prefs, F = io.FORMATS.find(f => f.id === P.fmt) || io.FORMATS[0], list = tracks(true);
  R.fmt.set({ v: F.id });
  const kt = 'Keeps: ' + F.keeps.charAt(0).toLowerCase() + F.keeps.slice(1) + '.';
  const put = () => { R.keeps.textContent = kt; };
  if (R.keeps.textContent !== kt) { if (window.MAPMotion && MAPMotion.resize) MAPMotion.resize(R.keeps, put); else put(); } // ((1.1.15) a kind with a line more or less: what is under it glides
  R.name.set({ v: P.name, placeholder: nameNow() });
  // ((1.1.15) what this kind has no place for is off and grayed, as the empty first bar; what was chosen shows again with the next kind
  const goes = (ctl, on, keeps, no, some) => ctl.set({ v: on && keeps !== false, off: keeps === false, title: keeps === false ? 'This kind of file keeps no ' + no : keeps === true ? '' : some || '' });
  goes(R.pitch, P.pitch, F.pitch, 'drawn pitch'); goes(R.params, P.params, F.params, 'parameters', F.params === 'loudness' ? 'Of the parameters, this kind of file keeps the loudness' : '');
  R.words.set({ v: P.words });
  R.lead.set({ v: P.lead && !!F.lead, off: !F.lead, title: F.lead ? 'This program\'s files begin with one empty bar' : 'Only for the kinds that begin with an empty bar: VOCALOID2 and 4, CeVIO' });
  const sig = list.map(t => t.id + '\u0001' + t.label + '\u0001' + t.sub + '\u0001' + t.n).join('\u0002');
  if (sig !== S.sig) {
    S.sig = sig;
    const make = () => { R.rows = list.map(t => {
      const row = mk('label', 'vs-check tf-track'), box = mk('input'), nm = mk('span', 'vs-n', t.label), sm = mk('small', '', (t.sub ? t.sub + ', ' : '') + (t.n === 1 ? '1 note' : t.n + ' notes'));
      box.type = 'checkbox'; box.autocomplete = 'off'; box.disabled = !t.n;
      box.addEventListener('change', () => { if (box.checked) S.off.delete(t.id); else S.off.add(t.id); fill(); });
      box.addEventListener('click', e => { if (e && e.detail && box.blur) box.blur(); });
      row.append(box, nm, sm); row.dataset.key = t.id; nm.title = t.label;
      return { t, row, box };
    }); R.list.replaceChildren(...R.rows.map(x => x.row)); };
    if (window.MAPMotion && MAPMotion.list) MAPMotion.list(R.list, make); else make(); // ((1.1.15) a track that comes or goes glides
  }
  for (const x of R.rows || []) { const on = x.t.n > 0 && !S.off.has(x.t.id); if (x.box.checked !== on) x.box.checked = on; }
  R.list.hidden = !list.length; // (empty, it would still have its gap under the line)
  R.tracks.off(list.length ? '' : 'No tracks yet');
  const n = picked(list).length, canSave = typeof window.saveBlob === 'function';
  R.go.disabled = !n || !canSave;
  const gt = !n ? 'Pick a track with notes' : 'Save ' + nameNow() + (F.each && n > 1 ? ' (' + F.label + ').zip' : '.' + F.ext);
  if (R.go.title !== gt) R.go.title = gt;
  R.mix.disabled = typeof window.saveMix !== 'function';
  R.labB.disabled = !n || !window.MAPVocalPhon;
}
function register() {
  const u = UI();
  if (S.reg || !u || typeof u.registerPanel !== 'function' || !u.side || !IO()) return;
  S.reg = true;
  S.api = u.registerPanel({ id: 'export', label: 'Export', side: true, order: 55, icon: ICON, title: 'Export: the tracks as another program\'s file',
    show(on) { S.open = !!on; if (on) fill(); }, paint() { if (S.open && !S.root) fill(); } });
  for (const ev of ['part', 'mode', 'panel', 'voice']) try { u.on(ev, fill); } catch (e) {}
  setInterval(() => { if (S.open && S.on) fill(); }, 900);
  try { const E = window.MAPStudioEditor; if (E && E.enabled && u.active && typeof E.prepareSidebar === 'function') E.prepareSidebar(); } catch (e) {}
}

/* ---- Import tracks: the three choices ---- */
function timeOk() { const u = UI(), s = u && u.active ? u.session : null, v = VE(); return !!(s && !s.standIn && typeof s.apply === 'function' && v && v.timeOps && u.part && !u.holding); }
function impBuild() {
  const d = document.getElementById('impDlg'), list = document.getElementById('impList');
  if (!d || !list || document.getElementById('tfImp')) return;
  const box = mk('div', 'tf-imp'); box.id = 'tfImp';
  const row = (k, label) => { const l = mk('label', 'im-row tf-opt'), b = mk('input'), sp = mk('span', '', label); b.type = 'checkbox'; b.autocomplete = 'off'; b.dataset.opt = k; b.addEventListener('change', () => { S.imp[k] = b.checked; impSync(); }); l.append(b, sp); return l; };
  box.append(mk('p', 'tf-imp-h', words('imp.tempo', 'The added parts keep their own timing unless you choose otherwise.')), row('align', 'Keep the beats: follow this score\'s tempo'), row('tempo', 'Take the file\'s tempo'), row('meter', 'Take the file\'s time signature'));
  list.after(box);
  d.addEventListener('toggle', impSync);
  new MutationObserver(impSync).observe(d, { attributes: true, attributeFilter: ['open'] });
}
function impSync() {
  const box = document.getElementById('tfImp');
  if (!box) return;
  box.hidden = !S.on;
  const ok = timeOk(), why = ok ? '' : 'Open a part in the editor first: this changes its tempo, and can be undone there';
  for (const b of box.querySelectorAll('input')) {
    const k = b.dataset.opt;
    if (k !== 'align' && !ok) S.imp[k] = false;
    if (k === 'align' && S.imp.tempo) S.imp.align = false; // (with the file's tempo taken, its beats and its timing are the same thing)
    b.checked = !!S.imp[k];
    b.disabled = k === 'align' ? !!S.imp.tempo : !ok;
    b.parentNode.classList.toggle('tf-off', b.disabled);
    b.parentNode.title = k === 'align' ? 'The parts keep their bars and beats and are sung at this score\'s tempo' : why;
  }
}
/* asked by the page as chosen parts of a file go in (index.html importAdd). sc: the file's score. The file's tempo and
   time signature, where chosen, become the open part's (one undo step); → { align }: the added parts keep their beats */
function importOptions(sc) {
  if (!S.on || !document.getElementById('tfImp')) return null;
  const o = Object.assign({}, S.imp), u = UI(), g = sc && sc.grid;
  if ((o.tempo || o.meter) && g && timeOk()) {
    const tpq = u.part.tpq > 0 ? u.part.tpq : 480, op = { t: 'time' };
    if (o.tempo && Array.isArray(g.tempo) && g.tempo.length) op.tempo = g.tempo.filter(t => t && t.bpm > 0 && isFinite(t.q)).map(t => ({ tick: Math.max(0, Math.round(t.q * tpq)), bpm: t.bpm }));
    if (o.meter && Array.isArray(g.meter) && g.meter.length) op.meter = g.meter.map(m => ({ bar: m.bar, num: m.num, den: m.den }));
    if (op.tempo || op.meter) { try { u.session.apply(op, op.tempo && op.meter ? 'Import Tempo and Time Signature' : op.tempo ? 'Import Tempo' : 'Import Time Signature'); } catch (e) {} }
  }
  return { align: !!o.align && !o.tempo };
}

/* ---- the Studio layout on and off (the `studio` class on <html>: studio.js) ---- */
function sync() {
  const on = document.documentElement.classList.contains('studio');
  if (on === S.on && (S.reg || !on)) return;
  S.on = on;
  if (on) {
    if (!document.getElementById('tfCss')) { const l = mk('link'); l.id = 'tfCss'; l.rel = 'stylesheet'; l.href = studioFile('studio-tlq-formats.css'); document.head.appendChild(l); }
    register(); impBuild();
  } else if (S.api && S.api.isOpen()) { try { S.api.close(); } catch (e) {} }
  impSync();
}
new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
window.MAPStudioFormats = { menu, exportAs, importOptions, openPanel, tracks, _state: S, _fill: fill, _labs: labs };
sync();
})();
