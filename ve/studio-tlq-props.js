/* Multi Audio Player: the Studio layout's Properties panel ((tlq-params), 1.1.15), and only its. Made to work
   like the reference editor's Properties side bar, in this app's own code, drawings and words: cards, each with a strip to
   drag it by (the order is kept on this computer):
   - SINGER: the voice's picture, name, language and singer program; a click picks another voice. Pictures… lists every
     installed voice with its portrait (set your own, or take it away).
   - PRESET: the Voice panel's own presets (voicepanel.js): pick, save, save as, delete, reset.
   - GENERAL: every setting the singer keeps for the part's voice, track and song (the adapter's voiceParamDefs, the
     whole list: full()), by section.
   - NOTE: every value the singer keeps on a note, for all the chosen notes at once; where they differ the control says
     so ("Mixed", as in the Note settings panel) and a change goes to all of them. The vibrato too.
   - LEVELS: one slider a parameter curve: where the whole curve sits (a curve with nothing drawn: its one level).
   Every control says what the singer lacks with one plain line instead of hiding it. All changes go the Voice panel's
   and the Notes panel's own ways (MAPVoicePanel.send, the session's 'set' and 'param' steps): one undo history.
   The top part is plain and runs under Node (tests/tlq-params-ui.test.js). */
(function () {
'use strict';
const isNum = v => typeof v === 'number' && isFinite(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
P.CARDS = ['singer', 'preset', 'general', 'note', 'levels'];
/* what was typed into a value box → a number inside the def's span, on its step; null: not a number */
P.typed = (d, s) => {
  const v = parseFloat(String(s).replace(',', '.').replace(/[^\d.+\-eE]/g, ''));
  if (!isNum(v)) return null;
  const st = isNum(d.step) && d.step > 0 ? d.step : 0, c = clamp(v, d.min, d.max);
  return st ? +(Math.round((c - d.min) / st) * st + d.min).toFixed(6) : c;
};
/* a def's kind for its control */
P.kind = d => (d && (d.kind === 'choice' || d.kind === 'bool' || d.kind === 'text' || d.kind === 'color') ? d.kind : 'number');
/* defs by section, in the order the sections first come ('' → General) */
P.groups = (defs, sectionOf) => {
  const out = [];
  for (const d of defs || []) { if (!d || d.id == null) continue; const s = String((sectionOf ? sectionOf(d) : d.section) || 'General'); let g = out.find(x => x.name === s); if (!g) out.push(g = { name: s, defs: [] }); g.defs.push(d); }
  return out;
};
/* the note values shown for these notes: a rap note's own only for rap notes, a singing note's only for singing ones */
P.noteDefs = (defs, notes) => {
  const rap = notes.some(n => n.attrs && n.attrs.pitchMode === 1), sing = notes.some(n => !(n.attrs && n.attrs.pitchMode === 1));
  return (defs || []).filter(d => d && d.id != null && !(d.when === 'rap' && !rap) && !(d.when === 'singing' && !sing));
};
if (typeof module === 'object' && module && module.exports) module.exports = { pure: P };
if (typeof window === 'undefined' || typeof document === 'undefined') return;

/* ===================================================================== the page ================================== */
const W = window, root = document.documentElement;
const UI = W.MAPVocalUI, C = W.MAPVocalCurves, TQ = W.MAPTlqParams;
if (typeof STUDIO_HERE === 'undefined' || !STUDIO_HERE || !UI || !C || !C._in || !TQ || !TQ.skin || !UI.registerPanel) { W.MAPTlqProps = { pure: P }; return; }
const IN = C._in, TP = TQ.pure;
const studio = () => root.classList.contains('studio');
const calm = () => root.classList.contains('st-calm') || !!(W.MAPMotion && MAPMotion.reduced());
const VP = () => W.MAPVoicePanel || null;
const mk = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const KEY = 'map.desktop.studio.tlq.props';
const K = { order: P.CARDS.slice(), shut: {} };
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && Array.isArray(j.order)) K.order = j.order; if (j && j.shut && typeof j.shut === 'object') K.shut = j.shut; } catch (e) {}
K.order = TP.order(K.order, P.CARDS);
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(K)); } catch (e) {} };
const S = { api: null, open: false, el: null, cards: {}, sig: {}, busy: 0, timer: 0, drag: false };
const ICON = '<path d="M5 4.500h14M5 12h14M5 19.500h14"/><circle cx="9" cy="4.500" r="2.200" fill="var(--st-panel,#222)"/><circle cx="15.500" cy="12" r="2.200" fill="var(--st-panel,#222)"/><circle cx="8" cy="19.500" r="2.200" fill="var(--st-panel,#222)"/>';

/* ---- the controls ---- */
/* A number: its name, a value box (click: type a number), a thin track with a round thumb. Double-click: the default.
   h.input(v): while dragging; h.change(v | null): let go (null: back to the default). set({ v, unset, mixed, off, title });
   unset: nothing is set, the number is the singer's own (gray, as in Voice and Note settings) */
/* A knob the app itself sends somewhere (another note, Undo, a preset, a number typed): it glides there with its blue part. */
const paint = r => { if (typeof paintRange === 'function') paintRange(r); };
function knobTo(r, v) {
  const M = W.MAPMotion, from = +r.value, step = r._step || r.step;
  if (r._go) { r._go.stop(); r.value = from; } // (sent on from where it is)
  const end = () => { r._go = null; r.step = step; r.value = v; paint(r); };
  if (from === +v || !M || !M.live() || !M.tween || !r.getClientRects().length) { end(); return; }
  r._step = step; r.step = 'any'; // (between two of its steps on the way)
  r._go = M.tween({ value: from, onChange: x => { r.value = x; paint(r); }, onEnd: end });
  r._go.to(+v, 220);
}
function slider(d, h) {
  const el = mk('div', 'tp-num'), top = mk('div', 'tp-top'), name = mk('span', 'tp-name', d.label || d.id), box = mk('button', 'tp-val'), r = mk('input');
  box.type = 'button'; r.type = 'range'; r.min = d.min; r.max = d.max; r.step = isNum(d.step) && d.step > 0 ? d.step : (d.max - d.min) / 200; r.autocomplete = 'off';
  r.setAttribute('aria-label', d.label || d.id);
  name.title = (d.label || d.id) + (d.unverified ? ': its range was not measured' : ''); // (a long name is cut in a narrow bar)
  top.append(name, box); el.append(top, r);
  let live = false, was = null, now = null; // (now: the number shown; null: the notes differ)
  // ((1.1.15) only a knob being dragged is left alone, not one that has the keys: a number typed and left with Tab gives them
  // to the knob, and both kept the old number
  // ((1.1.15) the unit stands behind the number, as in the Note settings panel: it was a part of the name
  const fresh = () => el.classList.remove('tp-mixed', 'tp-unset');
  const show = v => { now = isNum(v) ? v : null; box.textContent = now == null ? 'Mixed' : UI.pure.numText(d, v); paint(r); };
  r.addEventListener('pointerdown', () => { if (r._go) r._go.stop(); });
  r.addEventListener('input', () => { live = true; fresh(); show(+r.value); if (h.input) h.input(+r.value); });
  for (const t of ['pointerup', 'pointercancel']) r.addEventListener(t, () => { if (live) later(); live = false; }); // (dragged there and back: no 'change' comes)
  r.addEventListener('change', () => { live = false; was = +r.value; h.change(+r.value); if (!r.matches(':focus-visible')) r.blur(); }); // (by the keys: it keeps them)
  r.addEventListener('dblclick', () => { live = false; h.change(null); });
  box.addEventListener('click', () => {
    if (r.disabled) return;
    const tx = mk('input', 'tp-type'); tx.type = 'text'; tx.value = now == null ? '' : String(+now.toFixed(6)); tx.autocomplete = 'off'; tx.spellcheck = false;
    tx.setAttribute('aria-label', (d.label || d.id) + ': type the number');
    tx.style.width = box.offsetWidth + 'px'; // (it takes the box's place to the pixel)
    box.hidden = true; top.appendChild(tx); tx.focus(); tx.select();
    const from = tx.value; let done = false;
    const end = ok => { if (done) return; done = true; const v = ok ? P.typed(d, tx.value) : null; tx.remove(); box.hidden = false; if (v != null && (ok !== 'left' || tx.value !== from)) { knobTo(r, v); was = v; fresh(); show(v); h.change(v); } }; // (left as it was: no change, no undo step)
    tx.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
    tx.addEventListener('blur', () => end('left'));
  });
  return { el, d, set(st) { for (const k of ['mixed', 'unset', 'off']) el.classList.toggle('tp-' + k, !!st[k]); r.disabled = !!st.off; box.disabled = !!st.off; el.title = st.title || d.title || ''; if (live) return; const v = isNum(st.v) ? st.v : isNum(d.def) ? d.def : d.min; if (was != null && was !== v) knobTo(r, v); else if (!r._go) r.value = v; was = v; show(st.mixed ? null : v); } };
}
function toggle(d, h) {
  const el = mk('label', 'tp-sw'), name = mk('span', 'tp-name', d.label || d.id), box = mk('input'); // (drawn by the side bar's one switch)
  box.type = 'checkbox'; box.autocomplete = 'off'; box.setAttribute('role', 'switch');
  box.addEventListener('change', () => { h.change(!!box.checked); if (!box.matches(':focus-visible')) box.blur(); });
  el.append(name, box);
  return { el, d, set(st) { box.checked = !!st.v && !st.mixed; box.indeterminate = !!st.mixed; box.disabled = !!st.off; el.classList.toggle('tp-off', !!st.off); el.classList.toggle('tp-mixed', !!st.mixed); el.title = st.title || d.title || ''; } };
}
function choice(d, h) {
  const el = mk('label', 'tp-pick'), name = mk('span', 'tp-name', d.label || d.id), sel = mk('select'); sel.autocomplete = 'off';
  const cs = Array.isArray(d.choices) ? d.choices : [];
  const many = mk('option', '', 'Mixed'); many.value = '\u0001many'; many.hidden = true; sel.appendChild(many);
  for (const c of cs) { const o = mk('option', '', c.label == null ? String(c.value) : String(c.label)); o.value = String(c.value); sel.appendChild(o); }
  sel.addEventListener('change', () => { const c = cs.find(x => String(x.value) === sel.value); if (c) h.change(c.value); sel.blur(); });
  el.append(name, sel);
  return { el, d, set(st) { sel.value = st.mixed ? '\u0001many' : String(st.v == null ? (d.def == null ? '' : d.def) : st.v); sel.disabled = !!st.off; el.classList.toggle('tp-off', !!st.off); el.title = st.title || d.title || ''; } };
}
/* Two or three words side by side: the Studio's pill, as in the Note settings panel (Pitch Mode). */
function pills(d, h) {
  const el = mk('div', 'tp-pick'), yes = P.kind(d) === 'bool', c = UI.side.kit.seg({ id: d.id, label: d.label, choices: yes ? [{ value: 0, label: 'Singing' }, { value: 1, label: 'Rap' }] : d.choices }, { change: h.change });
  if (!d.bare) el.append(mk('span', 'tp-name', d.label)); // (bare: right under a heading of the same name)
  el.append(c.el);
  return { el, d, set(st) { const v = st.v == null ? d.def : st.v; c.set({ v: yes ? (v ? 1 : 0) : v == null ? d.choices[0].value : v, mixed: st.mixed, off: st.off }); el.classList.toggle('tp-off', !!st.off); el.title = st.title || d.title || ''; } };
}
function field(d, h) {
  const el = mk('label', 'tp-pick'), name = mk('span', 'tp-name', d.label || d.id), tx = mk('input'); tx.type = d.kind === 'color' ? 'color' : 'text'; tx.autocomplete = 'off'; tx.spellcheck = false;
  let was = '';
  tx.addEventListener('change', () => { h.change(tx.value); tx.blur(); });
  tx.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') tx.blur(); else if (e.key === 'Escape') { tx.value = was; tx.blur(); } });
  el.append(name, tx);
  return { el, d, set(st) { if (document.activeElement !== tx) { tx.value = was = st.mixed || st.v == null ? '' : String(st.v); if (tx.type === 'text') tx.placeholder = st.mixed ? 'Mixed' : ''; } tx.disabled = !!st.off; el.classList.toggle('tp-off', !!st.off); el.title = st.title || d.title || ''; } };
}
const control = (d, h) => { const k = P.kind(d); return k === 'choice' ? choice(d, h) : k === 'bool' ? toggle(d, h) : k === 'number' && isNum(d.min) && isNum(d.max) && d.max > d.min ? slider(d, h) : field(d, h); };
const button = (label, title, fn, cls) => { const b = mk('button', 'tp-b' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.title = title || ''; b.addEventListener('click', e => { if (e && e.detail) b.blur(); fn(e); }); return b; };
const heading = t => mk('h4', 'tp-sec', UI.pure.heading(t)); // (only its first letter large)
const line = t => mk('p', 'tp-line', t);
/* A group of controls: its name over them. A name over one control only says again what the control is called: then just
   the line between the groups. bare: no name in any case (the group the card itself is named after). */
function group(body, name, els, bare) {
  if (!els.length) return;
  if (!bare && els.length > 1) body.appendChild(heading(name)); else if (body.childElementCount) body.appendChild(mk('hr', 'tp-rule'));
  body.append(...els);
}

/* ---- what the panel is about ---- */
const notesNow = () => { const p = IN.partNow(), ids = new Set(UI.selection || []); return p ? (p.notes || []).filter(n => ids.has(n.id)) : []; };
const facts = () => { const V = VP(); if (!V || !V.about) return { A: { mode: null }, F: { voice: null, defs: [], vals: {}, can: false } }; const A = V.about(); let F; try { F = V.facts(A) || {}; } catch (e) { F = {}; } return { A, F: { voice: F.voice || null, defs: F.defs || [], vals: F.vals || {}, can: !!F.can } }; };
const secOf = where => d => { try { return UI.pure.sectionOf ? UI.pure.sectionOf(d, where) : d.section; } catch (e) { return d.section; } };
const commons = () => { try { return UI.side.common() || {}; } catch (e) { return {}; } };
const named = (d, sec, own) => Object.assign({}, d, { label: own || (UI.pure.defLabel ? UI.pure.defLabel(d, commons(), sec) : d.label || d.id) }); // (a setting under the name the other panels give it)
const whyOf = cap => { try { return UI.side.why(cap) || ''; } catch (e) { return ''; } };

/* ---- the cards ---- */
const CARD = {
  singer: { title: 'Singer',
    sig: X => [X.A.mode, X.F.voice && (X.F.voice.id + '|' + X.F.voice.name), IN.look().part, UI.side.engine].join('\u0001'),
    build(body, X, ctl) {
      const v = X.F.voice, row = mk('button', 'tp-voice'), pic = mk('span', 'tp-pic'), col = mk('span', 'tp-vcol');
      row.type = 'button';
      // ((1.1.15) the user's "when there is no singer for the properties tab, it shows the blank icon, like in the arrangement
      // window": no singer, no picture: the arrangement's own blank singer (vocalarrange.js va-pic: a person in the track's color)
      if (!v || !v.name || X.A.mode === 'make') {
        pic.classList.add('tp-blank'); pic.style.setProperty('--c', IN.look().part || 'currentColor');
        pic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20.2c.6-4 3.4-6.2 7.2-6.2s6.6 2.2 7.2 6.2"/></svg>';
      } else { // (its picture as soon as it is there (fill), its letters until then: the voice list's)
        const N = W.MAPVoicePicker; pic.appendChild(mk('span', '', N && N.pure && N.pure.initials ? N.pure.initials(v) : v.name.slice(0, 1))); ctl.push({ pic });
      }
      const b = mk('b', '', v && v.name ? v.name : X.A.mode === 'make' || X.A.mode === 'preview' ? 'No voice yet' : 'Voice not known'); b.title = b.textContent; col.appendChild(b);
      const chips = mk('span', 'tp-chips'), V = VP(), lang = v && Array.isArray(v.languages) && v.languages.length && V ? V.pure.langName(v.languages[0]) : '';
      if (lang) chips.appendChild(mk('i', '', lang));
      const eng = (v && UI.voice && UI.voice.engine ? UI.voice.engine(v.engine) : '') || (X.A.mode === 'real' || X.A.mode === 'read' ? UI.side.engine : '');
      if (eng) chips.appendChild(mk('i', '', eng.replace(/ (\S)(?= |$)/g, '\u00a0$1'))); // (in a narrow panel two lines: "Synthesizer V", "Studio 2")
      col.appendChild(chips); row.append(pic, col);
      const can = X.A.mode === 'real' || X.A.mode === 'preview' || X.A.mode === 'make';
      row.disabled = !can; row.title = X.A.mode === 'make' ? 'Pick a voice to sing this part' : can ? 'Pick another voice' : 'The voice of this part';
      row.addEventListener('click', () => { const V2 = VP(); if (!V2) return; if (X.A.mode === 'make') V2.newVocal(); else V2.changeVoice(); });
      body.append(row, button('Pictures…', 'Every installed voice and its portrait', () => picturesOpen(), 'tp-wide'));
    },
    fill(X, ctl) {
      const c = ctl[0]; let url = null; if (!c) return;
      const first = !c.filled; c.filled = true;
      try { url = UI.voice.picture(X.F.voice); } catch (e) {}
      if (!url || c.url === url) return;
      const im = mk('img'), put = () => { if (c.url === url) c.pic.appendChild(im); };
      c.url = url; im.alt = ''; im.src = url;
      if (first || !im.decode) { im.style.transition = 'none'; put(); } else im.decode().then(put, () => {}); // (known as the card is built: there with it; come later: it fades in)
    } },
  preset: { title: 'Preset',
    sig: X => { const V = VP(); X.can = false; try { X.can = !!V && (X.A.mode === 'real' || X.A.mode === 'preview') && V.presets.can(X.A); } catch (e) {} return [X.A.mode, X.A.who, X.can].join('\u0001'); },
    build(body, X, ctl) {
      if (!X.can) { body.appendChild(line(X.A.mode === 'real' || X.A.mode === 'preview' ? 'This voice has no settings to keep.' : 'Presets keep a voice\'s settings. Pick a voice first.')); return; }
      ctl.push(VP().presets.row(body, X.A, { bare: true, after: later })); // (the Voice panel's own row: voicepanel.js presetRow)
    },
    fill(X, ctl) { for (const c of ctl) c.fill(X.A, X.F, !!UI.holding); } },
  general: { title: 'General',
    sig: X => [X.A.mode, X.A.who, X.F.can, X.F.defs.map(d => d.id + ':' + P.kind(d) + ':' + d.min + ':' + d.max + ':' + (d.choices ? d.choices.length : 0) + ':' + (d.label || '')).join('|')].join('\u0001'),
    build(body, X, ctl) {
      if (X.A.mode === 'make') { body.append(line('This part has no singer yet.'), button('Select a voice…', 'Pick a voice to sing this part', () => VP().newVocal(), 'tp-wide')); return; }
      if (!X.F.defs.length) { body.appendChild(line(X.A.mode ? 'This voice keeps no settings of its own.' : 'No part is open.')); return; }
      for (const g of P.groups(X.F.defs, secOf('voice'))) group(body, g.name, g.defs.map(d => { const c = control(named(d, g.name), { change: v => { const V = VP(), A = V.about(); if (A.mode !== 'real' && A.mode !== 'preview') return; V.send(A, d, v == null ? (d.def == null ? null : d.def) : v); later(); } }); ctl.push(c); return c.el; }));
    },
    fill(X, ctl) { const off = !X.F.can || !!UI.holding; const V = VP(); for (const c of ctl) { const { v, unset } = V.pure.shown(c.d, X.F.vals); c.set({ v, unset, off, // ((1.1.15) nothing set: the default, as the Voice panel shows it ("-" and "off" were not true)
         title: off && !X.F.can ? 'Shown as the singer holds it: it can\'t be changed from here now' : '' }); } } },
  note: { title: 'Note',
    sig: X => { const p = IN.partNow(), ns = notesNow(); X.notes = ns; X.ndefs = p ? (p.noteAttrDefs || []).filter(d => d && d.id != null) : []; X.live = new Set(P.noteDefs(X.ndefs, ns)); // (what only rap notes have stays in its place, grayed, as in Note settings: Singing / Rap built the whole card anew
      let caps = {}; try { caps = UI.side.caps() || {}; } catch (e) {} X.caps = caps; return [p && p.key, ns.length ? 1 : 0, !!caps.vibrato, X.ndefs.map(d => d.id + ':' + P.kind(d) + ':' + d.min + ':' + d.max + ':' + (d.lacking ? 1 : 0)).join('|')].join('\u0001'); },
    chip: X => { const n = (X.notes || []).length; return !n ? '' : n === 1 ? '1 note' : n + ' notes'; },
    build(body, X, ctl) {
      const p = IN.partNow();
      if (!p) { body.appendChild(line('No part is open.')); return; }
      if (!X.notes.length) { body.appendChild(line('Choose notes to see their values.')); return; }
      const send = (what, label) => { const ns = notesNow(); if (ns.length) IN.apply(C.setOps(ns, what), label); };
      const own = c => { ctl.push(c); return c.el; };
      const attr = (d, sec, name, bare) => { const n = Object.assign(named(d, sec, name), { bare }), c = (d === L.mode && UI.side.kit ? pills : control)(n, { change: v => send(['attr', d.id, v == null ? null : P.kind(d) === 'bool' ? C.boolValue(d, v) : v], n.label) }); c.attr = true; c.def = d; return own(c); };
      // ((1.1.15) the same groups, in the same order and under the same names, as in the Note settings panel (noteLayout):
      // there were two Vibrato groups, and the expression pad was two sliders
      const U = UI.pure, map = commons(), L = C.noteLayout(X.ndefs, U.bySection, U.commonOf, map), of = n => (L.groups.find(g => g.name === n) || { defs: [] }).defs;
      group(body, 'Note', (L.mute ? [attr(L.mute, 'Note', 'Mute')] : []).concat(L.detune ? [attr(L.detune, 'Note', 'Detune')] : [], of('Note').map(d => attr(d, 'Note'))), true);
      const rap = of('Pitch Mode');
      group(body, 'Pitch Mode', (L.mode ? [attr(L.mode, 'Pitch Mode', 'Pitch mode', !!rap.length)] : []).concat(rap.map(d => attr(d, 'Pitch Mode'))));
      const mods = of('Vibrato').map(d => attr(d, 'Vibrato', U.commonOf(d, map) === 'vibratoMod' ? 'Vibrato modulation' : ''));
      if (!X.caps.vibrato) group(body, 'Vibrato', [line(whyOf('vibrato') || 'This singer keeps no vibrato on a note.')].concat(mods));
      else {
        const def = toggle({ id: '~vib', label: 'Singer\'s default' }, { change: v => send(['vibDefault', !!v], 'Vibrato') }); def.vib = 'def';
        group(body, 'Vibrato', [own(def)].concat(C.vibFieldsOf(IN.fmtOf(p.kind)).map(fd => { const c = slider(fd, { change: v => send(['vib', fd.id, v == null ? fd.def : v], 'Vibrato ' + fd.label.toLowerCase()) }); c.vib = fd.id; return own(c); }), mods));
      }
      const D = C.pad.defs(of('Expression')), rest = of('Expression').filter(d => !D || (d !== D.x && d !== D.y)).map(d => attr(d, 'Expression'));
      if (D) { const c = C.pad.control(D, { at: () => ({ s: IN.session(), ids: (UI.selection || []).slice() }), change: (x, y, at) => C.pad.send(D, x, y, at) }); c.padOf = D; body.appendChild(heading('Expression')); body.append(own(c), ...rest); } else group(body, 'Expression', rest);
      group(body, 'AI Retakes', of('Retakes').map(d => attr(d, 'Retakes')));
      group(body, 'Language', of('Language').map(d => attr(d, 'Language', 'Note language')));
      for (const g of L.groups) if (!['Note', 'Pitch Mode', 'Vibrato', 'Expression', 'Retakes', 'Language'].includes(g.name)) group(body, g.name, g.defs.map(d => attr(d, g.name)));
    },
    fill(X, ctl) {
      const ns = X.notes, hold = !!UI.holding; if (!ns.length) return;
      const vs = C.vibState(ns);
      for (const c of ctl) {
        if (c.padOf) { const st = C.pad.state(ns, c.padOf); c.set({ x: st.x, y: st.y, mixed: st.mixed, off: hold || X.caps.expression === false, title: 'Drag the dot: how the notes are sung. Double-click: the center (the voice\'s own)' }); }
        else if (c.attr) { const st = P.kind(c.d) === 'number' ? C.attrState(ns, c.d) : C.attrStateAny(ns, c.d); c.set({ v: st.value, mixed: st.mixed, unset: !st.set, off: hold || !!c.d.lacking || !X.live.has(c.def), title: c.d.lacking ? c.d.why || 'This voice has no such thing' : X.live.has(c.def) ? '' : c.d.when === 'rap' ? 'Only for rap notes' : 'Only for sung notes' }); }
        else if (c.vib === 'def') c.set({ v: vs.def === true, mixed: vs.def === 'mixed', off: hold });
        else if (c.vib) c.set({ v: vs[c.vib].value, mixed: vs[c.vib].mixed, off: hold || vs.def === true, title: vs.def === true ? 'Turn off the singer\'s own vibrato to set this' : '' });
      }
    } },
  levels: { title: 'Levels',
    sig: () => { const p = IN.partNow(); return [p && p.key, IN.allDefs().filter(d => d.id !== IN.PITCH_ID).map(d => d.id + ':' + d.min + ':' + d.max + ':' + (d.label || '')).join('|')].join('\u0001'); },
    build(body, X, ctl) {
      const p = IN.partNow(), defs = IN.allDefs().filter(d => d.id !== IN.PITCH_ID);
      if (!p) { body.appendChild(line('No part is open.')); return; }
      if (!defs.length) { const f = IN.fmtOf(p.kind); body.appendChild(line((f && f.sectionWhy && f.sectionWhy.Parameters) || 'This singer has no parameter curves.')); return; }
      const first = defs.filter(d => !TP.second(d)), more = defs.filter(d => TP.second(d));
      const add = (host, d) => {
        const set = v => { const q = IN.partNow(); if (!q) return; const cur = IN.curveOf(q, d.id), real = cur.filter(x => isNum(x[1])); const pts = v == null && real.length <= 1 ? [] : TP.shift(cur, d, v == null ? d.def : v);
          const a = Math.min(0, real.length ? real[0][0] : 0), b = Math.max(0, real.length ? real[real.length - 1][0] : 0);
          IN.apply(IN.opOf(d.id, { from: a, to: b, pts }), 'Level: ' + TP.short(d).toLowerCase()); };
        const c = slider(Object.assign({}, d, { label: TP.short(named(d)) }), { change: set }); // (named: as in General)
        c.level = d; ctl.push(c); host.appendChild(c.el);
      };
      for (const d of first) add(body, d);
      if (more.length) { const det = mk('details', 'tp-more'), inner = mk('div', 'tp-in'); det.open = K.shut.more === false; det.appendChild(mk('summary', '', more.some(d => /^vm:/.test(d.id)) ? 'Vocal mode' : 'More')); det.addEventListener('toggle', () => { K.shut.more = !det.open; keep(); }); det.appendChild(inner); for (const d of more) add(inner, d); body.appendChild(det); }
    },
    fill(X, ctl) { const p = IN.partNow(), hold = !!UI.holding; if (!p) return; for (const c of ctl) if (c.level) { const cur = IN.curveOf(p, c.level.id), n = cur.filter(x => isNum(x[1])).length; c.set({ v: TP.level(cur, c.level.def), unset: !n, off: hold, title: n > 1 ? 'A curve is drawn: the slider moves all of it' : c.level.label || '' }); } } },
};

/* ---- the panel ---- */
function panelDom() {
  if (S.el && S.el.isConnected) return S.el;
  const host = UI.panelEl('properties'); if (!host) return null;
  host.textContent = '';
  const el = S.el = mk('div', 'tp-panel');
  const title = mk('div', 'vs-title'); title.innerHTML = '<i><svg viewBox="0 0 24 24" aria-hidden="true">' + ICON + '</svg></i>'; title.appendChild(mk('span', '', 'Properties'));
  el.appendChild(title);
  const list = mk('div', 'tp-cards'); el.appendChild(list); S.list = list;
  for (const t of ['pointerdown', 'mousedown', 'dblclick', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
  el.addEventListener('keydown', e => { const t = e.target, tag = t && t.tagName; if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && !['checkbox', 'range'].includes(t.type))) e.stopPropagation(); if (e.key === 'Escape' && document.activeElement && el.contains(document.activeElement)) document.activeElement.blur(); });
  S.cards = {}; S.sig = {};
  for (const id of K.order) {
    const def = CARD[id]; if (!def) continue;
    const card = mk('section', 'tp-card'); card.dataset.card = id;
    const strip = mk('div', 'tp-strip'), fold = mk('button', 'tp-fold'), chip = mk('span', 'tp-chip'), body = mk('div', 'tp-body st-fold'), dots = mk('i', 'tp-dots');
    fold.type = 'button'; fold.setAttribute('aria-expanded', String(!K.shut[id])); fold.appendChild(mk('span', '', def.title)); strip.title = 'Click: fold or show this card. Drag: move it';
    strip.append(fold, chip, dots);
    card.append(strip, body); card.classList.toggle('tp-shut', !!K.shut[id]); body.hidden = !!K.shut[id];
    strip.addEventListener('click', () => { if (card._dragged) return; foldCard(id, card, body, fold); if (document.activeElement === fold && !fold.matches(':focus-visible')) fold.blur(); }); // ((1.1.15) the whole strip, as every other heading of the side bar; the name's own press comes here too
    cardDrag(card, strip);
    S.cards[id] = { card, body, chip, view: null, ctl: [] };
    list.appendChild(card);
  }
  host.appendChild(el);
  return el;
}
/* (the body slides by itself, turned round half way too: class st-fold, studio-tlq-motion.js) */
function foldCard(id, card, body, fold) {
  const shut = !K.shut[id]; K.shut[id] = shut; keep();
  fold.setAttribute('aria-expanded', String(!shut)); card.classList.toggle('tp-shut', shut); body.hidden = shut;
}
/* A card dragged by its strip: it lies over the others, which make room as it passes them, and glides into its place when
   it is let go (as the tool cards: studio-tlq-params.js cardDrag, TP.slide). Near the panel's edges the panel scrolls.
   Escape: back. The moves are heard on the whole window from the press on: a quick first one is past the strip already. */
const GAP = 8;
function cardDrag(card, strip) {
  let g = null;
  const y = v => (v ? 'translateY(' + Math.round(v) + 'px)' : '');
  const lay = () => {
    const h = g.hs.reduce((a, b) => a + b + GAP, -GAP), top = g.hs.slice(0, g.from).reduce((a, b) => a + b + GAP, 0);
    const dy = clamp(g.cy - g.y + g.box.scrollTop - g.s0, -top - 12, h - top - g.hs[g.from] + 12), q = TP.slide(g.hs, GAP, g.from, dy);
    card.style.transform = y(dy); g.home = q.home;
    if (q.to !== g.to) { g.to = q.to; g.all.forEach((c, i) => { if (c !== card) c.style.transform = y(q.off[i]); }); }
  };
  const edge = () => {
    g.raf = 0; const v = g.cy < g.rr.top + 36 ? -9 : g.cy > g.rr.bottom - 36 ? 9 : 0, was = g.box.scrollTop;
    if (!v) return;
    g.box.scrollTop = was + v; if (g.box.scrollTop === was) return;
    lay(); g.raf = requestAnimationFrame(edge);
  };
  const hear = on => { const f = on ? addEventListener : removeEventListener; f('pointermove', move, true); f('pointerup', end, true); f('pointercancel', end, true); };
  strip.addEventListener('pointerdown', e => { card._dragged = false; if (e.button || S.drag) return; g = { id: e.pointerId, y: e.clientY, cy: e.clientY, on: false }; hear(true); });
  const move = e => {
    if (!g || e.pointerId !== g.id) return;
    if (!(e.buttons & 1)) { end(null); return; } // (let go somewhere else before it was a drag)
    g.cy = e.clientY;
    if (!g.on) {
      if (Math.abs(e.clientY - g.y) < 5) return;
      const all = [...S.list.children], box = S.list.closest('.se-scroll') || S.list.parentElement;
      Object.assign(g, { on: true, all, from: all.indexOf(card), hs: all.map(c => c.offsetHeight), box, s0: box.scrollTop, rr: box.getBoundingClientRect(), raf: 0 }); g.to = g.from;
      S.drag = card._dragged = true; // (_dragged: the click that comes after it folds nothing)
      try { strip.setPointerCapture(e.pointerId); } catch (er) {} // (only now: captured from the press on, the click never reached the name)
      S.list.classList.add('tp-sliding'); card.classList.add('tp-lift');
      addEventListener('keydown', esc, true);
    }
    lay(); if (!g.raf) g.raf = requestAnimationFrame(edge);
  };
  const end = e => {
    if (!g || (e && e.pointerId !== g.id)) return; const d = g; g = null; hear(false);
    if (!d.on) return;
    try { strip.releasePointerCapture(d.id); } catch (er) {}
    cancelAnimationFrame(d.raf); removeEventListener('keydown', esc, true);
    const back = !e || e.type !== 'pointerup';
    if (back) for (const c of d.all) if (c !== card) c.style.transform = '';
    card.classList.add('tp-drop'); card.style.transform = y(back ? 0 : d.home) || 'translateY(0px)';
    // (in its place: the cards' order is the new one from here on, in the same frame as their ways end)
    setTimeout(() => {
      S.drag = false; S.list.classList.remove('tp-sliding'); card.classList.remove('tp-lift', 'tp-drop');
      for (const c of d.all) c.style.transform = '';
      if (!back && d.to !== d.from) {
        const at = d.box.scrollTop;
        S.list.insertBefore(card, d.all.filter(c => c !== card)[d.to] || null); d.box.scrollTop = at;
        K.order = [...S.list.children].map(c => c.dataset.card); keep();
      }
      render();
    }, calm() ? 0 : 230);
  };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(null); } };
}
/* What a card shows is built anew: the old one fades where it was, the new one comes in, the card glides to its height
   (class st-page). One frame did it before, and pushed everything below by up to 650 px. */
function rebuild(H, build) {
  const old = H.view, view = H.view = mk('div', 'tp-view st-page');
  build(view);
  if (!old) { H.body.appendChild(view); return; }
  view.hidden = true; H.body.appendChild(view); old.hidden = true; view.hidden = false;
  if (W.MAPMotion && MAPMotion.live()) setTimeout(() => old.remove(), 260); else old.remove();
}
function render() {
  if (!S.open || !studio() || S.drag) return;
  const el = panelDom(); if (!el) return;
  const X = facts();
  el.style.setProperty('--tq-track', IN.look().part);
  for (const id of Object.keys(S.cards)) {
    const def = CARD[id], H = S.cards[id];
    let sig = ''; try { sig = def.sig(X); } catch (e) { sig = 'x'; }
    const busy = H.body.contains(document.activeElement) && document.activeElement !== document.body && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'range';
    const anew = sig !== S.sig[id] && !busy;
    if (anew) {
      S.sig[id] = sig; H.ctl = [];
      rebuild(H, view => { try { def.build(view, X, H.ctl); } catch (e) { view.replaceChildren(line('This card could not be shown.')); } });
    }
    const chip = def.chip ? def.chip(X) : '';
    if (chip && H.chip.textContent !== chip) H.chip.textContent = chip; // (the last word stays while it fades)
    H.chip.classList.toggle('on', !!chip);
    if (def.fill) { try { def.fill(X, H.ctl); } catch (e) {} }
    if (anew && W.MAPStudioPills) MAPStudioPills(H.body); // (before its height is measured)
  }
}
const later = () => { clearTimeout(S.busy); S.busy = setTimeout(render, 60); };

/* ---- Pictures…: every installed voice and its portrait ---- */
let picDlg = null;
async function picturesOpen() {
  const Cat = W.MAPVoiceCatalog; if (!Cat || !Cat.list) return UI.say('The voice list is not here', 2400);
  if (picDlg) { try { picDlg.close(); } catch (e) {} picDlg.remove(); }
  const N = (W.MAPVoicePicker && W.MAPVoicePicker.pure) || {}, MO = W.MAPMotion;
  const dlg = picDlg = mk('dialog', 'tp-pics'); dlg.setAttribute('aria-label', 'Singer pictures');
  const head = mk('div', 'sw-head'), x = mk('button', 'sw-x'), list = mk('div', 'sw-body tp-plist');
  x.type = 'button'; x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>'; x.onclick = () => dlg.close();
  head.append(mk('h3', '', 'Singer pictures'), x);
  dlg.append(head, mk('p', '', 'The portrait a voice shows behind the notes. A voice with only a small icon has none until you give it one.'), list);
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => { if (picDlg === dlg) picDlg = null; if (MO && MO.gone) MO.gone(dlg); else dlg.remove(); later(); });
  dlg.addEventListener('keydown', e => e.stopPropagation());
  if (UI.floatsShut) UI.floatsShut();
  dlg.showModal();
  list.appendChild(mk('p', 'hint', 'Looking for voices…'));
  let voices = [];
  try { const r = await Cat.list(); voices = Array.isArray(r) ? r : (r && r.voices) || []; } catch (e) { voices = []; }
  if (!dlg.isConnected || !dlg.open) return;
  voices = voices.filter(v => v && v.name && v.found !== false);
  const by = new Map(); for (const v of voices) { const e = (UI.voice && UI.voice.engine ? UI.voice.engine(v.engine) : '') || v.engine || 'Other'; if (!by.has(e)) by.set(e, []); by.get(e).push(v); }
  const named = v => (N.shownName ? N.shownName(v) : String(v.name)); // (as the voice list writes it: two banks of one singer are told apart)
  const rowOf = v => {
    const row = mk('div', 'sw-row tp-prow'), th = mk('span', 'tp-pth'), state = mk('span', 'tp-pstate'), set = mk('button', '', 'Choose…'), clear = mk('button', 'tp-clear', 'Clear');
    const fillRow = async anew => { // (anew: another picture was chosen, or taken away: the old one fades over it)
      let p = null; try { p = Cat.portrait ? await Cat.portrait(v) : null; } catch (e) { p = null; }
      const im = p && p.url ? mk('img') : null;
      if (im) { im.alt = ''; im.src = p.url; if (anew) { im.style.transition = 'none'; try { await im.decode(); } catch (e) {} } }
      if (anew && MO && MO.echo) MO.echo(th);
      th.textContent = im ? '' : N.initials ? N.initials(v) : String(v.name).slice(0, 1);
      if (im) th.appendChild(im);
      state.textContent = p && p.custom ? 'Your picture' : p && p.url ? 'Its own portrait' : 'No portrait';
      clear.disabled = !(p && p.custom); // (there only where there is a picture of the user's: its place is kept)
    };
    set.type = clear.type = 'button';
    set.title = 'Choose a picture for ' + v.name; clear.title = 'Take your picture away';
    set.disabled = !Cat.setPortrait; clear.disabled = true;
    set.onclick = async () => { try { if (Cat.setPortrait) await Cat.setPortrait(v); } catch (e) {} fillRow(true); };
    clear.onclick = async () => { try { if (Cat.clearPortrait) await Cat.clearPortrait(v); } catch (e) {} fillRow(true); };
    row.append(th, mk('span', 'tp-pname2', named(v)), state, clear, set); fillRow();
    return row;
  };
  const fill = () => {
    list.textContent = '';
    if (!voices.length) list.appendChild(mk('p', 'hint', 'No voices were found on this computer.'));
    for (const [eng, vs] of by) list.append(mk('h4', '', eng), ...vs.sort((a, b) => named(a).localeCompare(named(b), undefined, { numeric: true })).map(rowOf));
  };
  if (MO && MO.list) MO.list(list, fill); else fill();
}

/* ---- joined to the editor ---- */
function attach() {
  if (S.api || !studio()) return;
  S.api = UI.registerPanel({ id: 'properties', label: 'Properties', side: 'left', order: 25, icon: ICON, title: 'Properties: the singer, its settings, the chosen notes',
    show(on) { S.open = !!on; if (on) { S.sig = {}; render(); } },
    paint() { if (S.open && !(S.el && S.el.isConnected)) render(); } });
  for (const ev of ['part', 'voice', 'mode', 'selection', 'change']) try { UI.on(ev, later); } catch (e) {}
  S.timer = setInterval(() => { if (S.open && UI.active) render(); }, 700);
}
attach();
setTimeout(attach, 0);
UI.on('mode', on => { if (on !== false) attach(); });
new MutationObserver(attach).observe(root, { attributes: true, attributeFilter: ['class'] });

W.MAPTlqProps = { pure: P, render, picturesOpen, prefs: K, _state: S, open: () => { attach(); return S.api && S.api.open(); } };
})();
