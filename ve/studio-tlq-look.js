// (tlq-look) The Studio vocal editor laid out and drawn like the reference editor (the Studio layout only, Classic never runs
// this; (1.1.17) in a computer's browser too, where it comes from ve/ with the editor: index.html WS_FILES). What it does, all through the editor's own hooks:
//   - the paint style of the roll (MAPStudioEditor.paintStyle wrapped): the reference editor's two gray themes, the three note
//     looks (Default: the color fading down under a bright top edge; Marker; Filled), the playing note's glow;
//   - the piano window's ruler (two rows, tempo and signature marks), dashed beat and grid lines;
//   - the 48 px icon rail at the right, and the Inspector as a rail of tabs with a side bar at the left, where
//     panels registered with side: 'left' also go (MAPVocalUI.registerPanel);
//   - the function bar: dragging its ground makes the track window taller or lower;
//   - sizes other files ask for (window.MAPTlqLook: barH, rulerH, keysW; vocalarrange.js: its rows and columns).
// Nothing of the reference editor's is in here: the layout facts are matched, the code, icons and words are the player's own.
(function tlqLook() {
  'use strict';
  const V = window.MAPVocalUI, S = window.MAPStudioEditor;
  if (!STUDIO_HERE || !V || !S) return;
  const root = document.documentElement;
  const STYLE_KEY = 'map.desktop.studio.editor.noteStyle', STYLES = ['default', 'marker']; // ((1.1.15) the gradient look is gone (the user's "remove the gradient notes"): Default is the Studio editor's own flat notes; an old 'filled' reads as it
  let noteStyle = 'default';
  try { const v = localStorage.getItem(STYLE_KEY); if (STYLES.includes(v)) noteStyle = v; } catch {}
  const api = window.MAPTlqLook = {
    on: false, left: false, barH: 50, rulerH: 36, bandH: 18, keysW: 69,
    get noteStyle() { return noteStyle; },
    setNoteStyle(v) {
      if (!STYLES.includes(v) || v === noteStyle) return;
      noteStyle = v;
      if (document.documentElement.classList.contains('st-edit')) try { window.MAPMotion?.still?.(document.getElementById('roll')); } catch {} // ((1.1.15) the notes' new look fades over
      try { localStorage.setItem(STYLE_KEY, v); } catch {}
      styleUI();
    }
  };

  /* ---- colors ---- */
  const DUSK = { dark: '#191919', back: '#161616', rowW: '#202020', rowB: '#161616', line: 'rgba(196,196,196,.247)', lineK: [196, 196, 196, .247],
    text: 'rgba(255,255,255,.7)', light: '#dcdcdc', white: '#b6b6b6', hi: '#787878', keyW: '#bebebe', keyB: '#1c1c1c',
    pitch: '#dcdcdc', play: '#ffffff', rulerBar: 'rgba(255,255,255,.7)', rulerBeat: [255, 255, 255, .5], fade: [255, 255, 255], onRow: 'rgba(255,255,255,.95)', tint: [0, 0, 0] };
  const DAWN = { dark: '#cacaca', back: '#b7b7b7', rowW: '#e1e1e1', rowB: '#c3c3c3', line: 'rgba(17,17,17,.176)', lineK: [17, 17, 17, .176],
    text: 'rgba(13,13,13,.8)', light: '#111111', white: '#2b2b2b', hi: '#4f4f4f', keyW: '#e4e4e4', keyB: '#3d3d3d',
    pitch: '#1a1a1a', play: '#1d1d1d', rulerBar: 'rgba(17,17,17,.59)', rulerBeat: [17, 17, 17, .43], fade: [60, 60, 60], onRow: 'rgba(0,0,0,.95)', tint: [255, 255, 255] };
  const rgbOf = c => V.pure.rgb(c) || [127, 106, 204];
  const rgba = (c, a) => 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')';
  const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  function hsv([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, mx ? d / mx : 0, mx];
  }
  function fromHsv([h, s, v]) {
    const f = n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return [f(5), f(3), f(1)];
  }
  // a color made brighter and a little paler, by an amount from 0 to 1 (a chosen note, the note being sung)
  function lit(c, amount) {
    if (!(amount > 0)) return c;
    const [h, s, v] = hsv(c);
    return fromHsv([h, Math.max(0, s * (1 - amount * .12)), Math.min(1, v * (1 + amount * .55) + amount * .1)]);
  }
  const dim = (c, k) => c.map(v => v * (1 - k));
  const lum = c => (.299 * c[0] + .587 * c[1] + .114 * c[2]);
  const inkOn = c => (lum(c) > 150 ? '#000000' : '#ffffff');

  /* ---- the paint style: the Studio one, in the reference editor's grays and note looks ---- */
  const looks = new WeakMap(), MARK = [.3, .58, .14, .14]; // (Marker's note at rest, chosen, muted, both: how strong)
  const paintStudio = S.paintStyle;
  function paintStyle(base, t) {
    const L = paintStudio(base, t); // (the Studio editor's own paint: the app's rows, keys, grid and its flat notes)
    if (!api.on) return L;
    const old = looks.get(L);
    if (old && old.ns === noteStyle) return old;
    // ((1.1.15, tlq one look) the reference editor's ruler, key names and dashed grid stay, in the Studio paint's own colors (K
    // was the reference editor's grays: DUSK / DAWN); the notes are Studio's own unless Marker is chosen
    const mix = V.pure.mix, light = !!L.isLight, arr = (c, a) => { const v = rgbOf(c); return [v[0], v[1], v[2], a]; };
    const K = { dark: L.ruler, back: L.rowLine, rowW: L.rowW, rowB: L.rowB, line: L.bar, lineK: arr(L.bar, 1),
      text: L.rulerInk, light: L.ink, white: mix(L.ink, L.panel, .2), hi: L.muteInk, keyW: L.keyW, keyB: L.keyB,
      pitch: L.pitch, play: L.play || (light ? '#1d1d1d' : '#ffffff'), rulerBar: L.rulerInk, rulerBeat: arr(L.beat, 1),
      fade: rgbOf(L.ink), onRow: L.lyric, tint: light ? [255, 255, 255] : [0, 0, 0] };
    const c = rgbOf(L.part), sel = lit(c, .4), gray = light ? [128, 128, 128] : [112, 112, 112];
    const T = { ...L, tlq: true, ns: noteStyle, K, rgb: [c, sel, gray, lit(gray, .4)], grads: new Map() };
    if (noteStyle === 'marker') {
      // ((1.1.15) its notes are paler than Default's: the ink of the words and of the line over them is its own
      const on = T.rgb.map((q, i) => mix(L.rowW, hex(q), MARK[i])), ink = S.inkOn;
      Object.assign(T, { fillNote, noteBases: on, lyric: ink(on[0]), lyricSel: ink(on[1]), noteLine: hex(fromHsv([hsv(sel)[0], hsv(sel)[1] * .55, 1])) });
    }
    looks.set(L, T);
    return T;
  }
  // ((1.1.15) the Marker look only: a light note with a solid bar at its start (the gradient and filled looks are gone;
  // Default is the Studio editor's own flat note, studio-editor.js fillNote). s: bit 1 chosen, bit 2 muted (none: a
  // preview in the paint already set)
  function fillNote(ctx, x, y, w, h, r, s) {
    const dx = Math.min(.5 * r, (w - 1) / 2), X = x + dx, W = w - 2 * dx, rd = Math.max(0, Math.min(4.5 * r, W / 2, h / 2));
    if (s == null) { ctx.beginPath(); ctx.roundRect(X, y, W, h, rd); ctx.fill(); return; }
    const T = this, chosen = !!(s & 1), muted = !!(s & 2), c = T.rgb[(muted ? 2 : 0) + (chosen ? 1 : 0)];
    ctx.fillStyle = rgba(c, MARK[(muted ? 2 : 0) + (chosen ? 1 : 0)]);
    ctx.beginPath(); ctx.roundRect(X, y, W, h, rd); ctx.fill();
    const pad = Math.max(2 * r, Math.min(3 * r, h / 2 - 2 * r)), bh = h - 2 * pad;
    if (bh > 0 && W >= 6 * r) { ctx.fillStyle = rgba(c, 1); ctx.beginPath(); ctx.roundRect(X + r, y + pad, 3 * r, bh, 1.5 * r); ctx.fill(); }
  }
  let playing = false;

  /* ---- the piano window's ruler: bar lines and numbers above, the tempo and signature marks below ---- */
  const font = '"MAP Inter",system-ui,sans-serif';
  const rulerStudio = S.drawRuler;
  function fadeLine(ctx, K, x, y, w, r) {
    const lw = Math.min(w * .82, 220 * r), x0 = x + (w - lw) / 2, g = ctx.createLinearGradient(x0, 0, x0 + lw, 0), f = K.fade;
    g.addColorStop(0, rgba(f, 0)); g.addColorStop(.22, rgba(f, .1)); g.addColorStop(.5, rgba(f, .2)); g.addColorStop(.78, rgba(f, .1)); g.addColorStop(1, rgba(f, 0));
    ctx.fillStyle = g; ctx.fillRect(x0, y, lw, Math.max(1, Math.round(r)));
  }
  function drawRuler(ctx, G, L, head, lines, every) {
    if (!L.tlq) return rulerStudio(ctx, G, L, head, lines, every);
    const { r, x0, aw } = G, K = L.K, y = head.y, h = head.ruler, row = h / 2, lw = Math.max(1, Math.round(r)), k = row / (18 * r);
    ctx.fillStyle = K.dark; ctx.fillRect(x0, y, aw, h);
    fadeLine(ctx, K, G.bx, y, G.bw, r);
    ctx.fillStyle = K.line; ctx.fillRect(x0, y + Math.round(row), aw, lw);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = '450 ' + 12 * r + 'px ' + font;
    let beat = Infinity, last = null;
    for (const l of lines) if (l.k < 2) { if (last != null) beat = Math.min(beat, l.x - last); last = l.x; }
    const ba = Math.max(0, Math.min(1, (beat / r - 12) / 12));
    // ((1.1.15) the tall line only at a bar with its number (the next bar's stood in the middle of the number before it), a
    // short tick at the others, none where the bars are closer than 6 px; a zoom brings both in and out by and by
    let bar = Infinity, was = null;
    for (const l of lines) if (!l.k) { if (was != null) bar = Math.min(bar, l.x - was); was = l.x; }
    const na = Math.max(0, Math.min(1, (bar * every / r - 34) / 8)), ta = Math.max(0, Math.min(1, (bar / r - 6) / 4));
    for (const l of lines) {
      if (l.k === 2 || (l.k === 1 && !ba)) continue;
      const num = !l.k && (l.n - 1) % every === 0, a = !num ? 0 : every > 1 && (l.n - 1) % (every * 2) ? na : 1;
      if (l.k) { ctx.fillStyle = rgba(K.rulerBeat, K.rulerBeat[3] * ba); ctx.fillRect(l.x, y, lw, 8 * r * k); continue; }
      if (a < 1 && ta > 0) { const th = Math.round(5 * r); ctx.globalAlpha = ta * .7 * (1 - a); ctx.fillStyle = K.rulerBar; ctx.fillRect(l.x, y + Math.round(row) - th, lw, th); }
      if (a > 0) { ctx.globalAlpha = a; ctx.fillStyle = K.rulerBar; ctx.fillRect(l.x, y, lw, 12 * r * k); ctx.fillStyle = K.text; ctx.fillText(String(l.n), l.x + 8 * r, y + row / 2 + .5 * r); }
      ctx.globalAlpha = 1;
    }
    // the marks of the edited part: a signature where it begins, a tempo where it is set
    const part = V.part, A = window.MAPVocalArrange && window.MAPVocalArrange.pure;
    if (!part || !A || row < 12 * r) return;
    ctx.font = '450 ' + 10.5 * r + 'px ' + font;
    const ym = y + row + row / 2 + .5 * r, xa = x0 - 80 * r, xb = x0 + aw, at = new Map();
    ctx.fillStyle = K.text;
    for (const m of A.meterList(part)) {
      const x = V.geo.xOf(A.barTick(part, m.bar));
      if (x < xa || x > xb) continue;
      const s = m.num + '/' + m.den;
      ctx.fillText(s, x + 8 * r, ym);
      at.set(Math.round(x), ctx.measureText(s).width + 8 * r);
    }
    for (const t of A.tempoList(part)) {
      const x = V.geo.xOf(t.tick);
      if (x < xa || x > xb) continue;
      ctx.fillText(A.fmtBpm ? A.fmtBpm(t.bpm) : String(t.bpm), x + 8 * r + (at.get(Math.round(x)) || 0), ym);
    }
  }
  // bar lines whole, beat lines in dashes of 0.4 of a row, finer lines in dashes of 0.2 of a row, each dash at a
  // row's top (the rows stay readable through the grid)
  function grid(ctx, G, L, hd, lines, lw) {
    const { y0, y1, rowH, r } = G, top = hd.y + hd.ruler;
    ctx.fillStyle = L.bar;
    for (const l of lines) if (l.k === 0) ctx.fillRect(l.x, top, lw, y1 - top);
    if (rowH < 5 * r) {
      ctx.globalAlpha = .5; for (const l of lines) if (l.k === 1) ctx.fillRect(l.x, top, lw, y1 - top); ctx.globalAlpha = 1;
      return true;
    }
    ctx.save();
    ctx.strokeStyle = L.beat; ctx.lineWidth = lw;
    const phase = ((y0 - top) % rowH + rowH) % rowH; // (the first row's top, down from the lines' start)
    for (const k of [1, 2]) {
      const on = rowH * (k === 1 ? .4 : .2);
      ctx.setLineDash([on, rowH - on]); ctx.lineDashOffset = rowH - phase;
      ctx.beginPath();
      for (const l of lines) if (l.k === k) { ctx.moveTo(l.x + lw / 2, top); ctx.lineTo(l.x + lw / 2, y1); }
      ctx.stroke();
    }
    ctx.restore();
    return true;
  }
  Object.assign(api, { grid, fadeLine });

  /* ---- the right rail: icons only ---- */
  const sideStudio = S.sideWidth;
  function sideWidth(room) {
    const w = sideStudio(room);
    return api.on ? 0 : w; // ((1.1.15, tlq one bar) no rail at the right: its panels are the left side bar's
  }

  /* ---- the left side bar: the Inspector's tabs as a rail, and the panels registered at the left ---- */
  const svgIcon = (path, box) => '<svg viewBox="0 0 ' + (box || 24) + ' ' + (box || 24) + '" aria-hidden="true">' + path + '</svg>';
  let rail, lowBox, extra, leftPanels = [], leftOpen = null, parting = null; // (parting: the panel being closed with its bar)
  const dock = () => $('stInspector');
  const builtIn = () => Array.from(dock().querySelectorAll('.se-tabs>[role=tab]:not(.tq-tab)'));
  function title() {
    const d = dock(), head = d && d.querySelector('header strong');
    if (!head) return;
    const p = leftOpen && leftPanels.find(x => x.def.id === leftOpen);
    const tab = builtIn().find(t => t.getAttribute('aria-selected') === 'true');
    const text = p ? String(p.def.label || p.def.id) : tab ? tab.dataset.tqName : 'Editor';
    if (head.textContent === text) return;
    head.textContent = text;
    if (api.on && MAPMotion.live()) head.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MAPMotion.ms.fade, easing: MAPMotion.css.out }); // ((1.1.15) with the page it names
  }
  function buildRail() {
    const d = dock();
    if (!d || rail) return;
    rail = document.createElement('nav');
    rail.id = 'tlqRail';
    rail.setAttribute('aria-label', 'Editor side bar');
    const tabs = d.querySelector('.se-tabs');
    for (const t of tabs.children) { t.dataset.tqName = t.textContent.trim(); t.title = t.dataset.tqName; }
    lowBox = document.createElement('div');
    lowBox.className = 'tq-low';
    // ((1.1.15) the user's "make the hide sidebar button like the app, it just hides/show the sidebar labels, not the
    // actual menu": as the player's own Hide sidebar, it switches the rail between icons with their names and icons
    // only; the panel stays (a click on the open tab still folds it). Remembered on its own (LABELS_KEY)
    { const fb = $('stFoldInspector'), lb = document.createElement('button');
      lb.type = 'button'; lb.id = 'tlqLabels'; lb.className = 'tq-rb tq-labels-btn'; lb.innerHTML = fb ? fb.innerHTML : '';
      lb.onclick = () => setLabels(!d.classList.contains('tq-wide'));
      lowBox.append(lb); labelsBtn = lb; setLabels(labelsOn, true); } // (lb is not in the page yet: setLabels names it through labelsBtn)
    // ((1.1.15) the Inspector's own tabs (Notes, Pitch, Find) carry their names as bare text: each name into a span of
    // its own (tq-name), so it fades and slides with the rail's other names
    for (const b of tabs.querySelectorAll('button:not(.tq-tab)')) {
      for (const n of [...b.childNodes]) if (n.nodeType === 3 && n.textContent.trim()) { const sp = document.createElement('span'); sp.className = 'tq-name'; sp.textContent = n.textContent.trim(); n.replaceWith(sp); }
    }
    for (const b of d.querySelectorAll('footer button[data-command]')) { b.classList.add('tq-rb'); lowBox.append(b); }
    lowBox.append($('stEditorDone'));
    rail.append(tabs, lowBox);
    d.prepend(rail);
    extra = document.createElement('div');
    extra.className = 'tq-panes';
    d.querySelector('.se-scroll').append(extra);
    // A click on the open tab folds the side bar, as a click on the rail's lit icon does at the right.
    tabs.addEventListener('click', e => {
      const t = e.target.closest('[role=tab]');
      if (!t || !api.on) return;
      if (e.detail) t.blur(); // (pressed with the mouse: the arrows stay the chosen notes')
      const closed = d.classList.contains('se-closed');
      if (t.classList.contains('tq-tab')) {
        e.stopPropagation();
        const id = t.dataset.panel;
        if (leftOpen === id && !closed) { // ((1.1.15) it is closed at once, but its picture goes with the bar it is in: the page under it comes back only once nobody sees it
          const p = leftPanels.find(x => x.def.id === id);
          $('stFoldInspector').click();
          parting = id;
          try { if (p && p.api.isOpen()) p.api.close(); } finally { parting = null; }
          setTimeout(() => { if (leftOpen === id && d.classList.contains('se-closed')) showLeft(null, true); }, MAPMotion.live() ? MAPMotion.ms.side + 20 : 0);
        } else bring(id);
        return;
      }
      if (leftOpen) { for (const x of builtIn()) x.dataset.tqWas = String(x === t); showLeft(null); return; } // (straight to the page of the tab pressed, not by way of the one that was open before)
      if (!closed && t.getAttribute('aria-selected') === 'true') { e.stopPropagation(); $('stFoldInspector').click(); }
    }, true);
    // ((1.1.15) the rail with the keys: one stop for Tab (the open page's), the arrows, Home and End open the others (they
    // reached the first three only, and Up / Down moved the chosen notes)
    tabs.setAttribute('aria-orientation', 'vertical');
    tabs.addEventListener('keydown', e => {
      const t = e.target.closest('[role=tab]'), step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1, Home: 0, End: 0 }[e.key];
      if (!t || step === undefined || !api.on || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      const all = [...tabs.querySelectorAll('[role=tab]')].filter(x => x.offsetParent && !x.disabled), n = all.length;
      const to = e.key === 'Home' ? all[0] : e.key === 'End' ? all[n - 1] : all[(all.indexOf(t) + step + n) % n];
      if (!to || to === t) return;
      const shut = d.classList.contains('se-closed');
      if (to.getAttribute('aria-selected') !== 'true' || shut) to.click();
      to.focus();
    }, true);
    new MutationObserver(title).observe(tabs, { attributes: true, attributeFilter: ['aria-selected'], subtree: true });
    styleUI();
    leftTabs();
    title();
  }
  const LABELS_KEY = 'map.desktop.studio.editor.labels';
  let labelsOn = true, labelsBtn = null;
  try { labelsOn = localStorage.getItem(LABELS_KEY) !== 'off'; } catch {}
  // ((1.1.15) a narrow window: icons only by itself, so that the panel has its whole width (it had 200 of 280 px). Opened
  // there all the same: until the window is another size; what was chosen in a wide one stays
  const narrow = matchMedia('(max-width:980px)');
  let narrowOn = false;
  narrow.addEventListener('change', () => { narrowOn = false; setLabels(labelsOn, true); });
  function setLabels(on, quiet) {
    const d = dock(), lb = labelsBtn || $('tlqLabels'), wide = !!on;
    if (!narrow.matches) labelsOn = wide; else if (!quiet) { narrowOn = wide; quiet = true; }
    const labelsOnNow = narrow.matches ? narrowOn : labelsOn;
    if (d) d.classList.toggle('tq-wide', labelsOnNow);
    if (lb) { const t = labelsOnNow ? 'Hide sidebar' : 'Show sidebar'; lb.title = t; lb.setAttribute('aria-label', t); lb.setAttribute('aria-pressed', String(!labelsOnNow)); }
    if (!quiet) try { localStorage.setItem(LABELS_KEY, labelsOn ? 'on' : 'off'); } catch {}
    if (typeof markLayout === 'function') markLayout(400);
    try { dispatchEvent(new Event('resize')); } catch {}
  }
  // a panel from the rail, the bar opened for it. Out of a folded bar it is simply there and comes in with the bar: the page
  // before it, which nobody saw, does not turn (it showed through the new one)
  function bring(id) {
    const d = dock(), closed = !!d && d.classList.contains('se-closed'), unseen = closed && getComputedStyle($('stEditBody')).visibility === 'hidden';
    if (closed) $('stFoldInspector').click();
    showLeft(id, unseen);
  }
  // which panel registered at the left shows (null: the Inspector's own pages again); now: with no page turned
  function showLeft(id, now) {
    const d = dock(), box = d && d.querySelector('.se-scroll');
    if (!box || !rail || id === leftOpen) { showLeftNow(id); return; }
    const place = () => [...rail.querySelectorAll('[role=tab]')].findIndex(t => (leftOpen ? t.dataset.panel === leftOpen : !t.classList.contains('tq-tab') && t.getAttribute('aria-selected') === 'true'));
    const to = id ? [...rail.querySelectorAll('[role=tab]')].findIndex(t => t.dataset.panel === id) : -1;
    MAPMotion.turn(box, () => { showLeftNow(id); box.scrollTop = 0; }, { views: () => now ? [] : box.querySelectorAll(':scope>.se-overview,:scope>[role=tabpanel],:scope>.tq-panes>.tq-pane'), back: to < place() });
  }
  function showLeftNow(id) {
    const was = leftOpen;
    leftOpen = id;
    const d = dock();
    for (const p of leftPanels) {
      const on = p.def.id === id;
      if (p.pane) p.pane.hidden = !on;
      if (p.tab) { p.tab.setAttribute('aria-selected', String(on)); p.tab.tabIndex = on ? 0 : -1; }
      if (on !== p.api.isOpen()) { if (on) p.api.open(); else p.api.close(); }
    }
    const tabs = builtIn();
    if (id) for (const t of tabs) { t.dataset.tqWas = t.getAttribute('aria-selected'); t.setAttribute('aria-selected', 'false'); t.tabIndex = -1; const pane = $(t.getAttribute('aria-controls')); if (pane) pane.hidden = true; }
    else if (was) { const t = tabs.find(x => x.dataset.tqWas === 'true') || tabs[0]; if (t) { t.setAttribute('aria-selected', 'true'); t.tabIndex = 0; const pane = $(t.getAttribute('aria-controls')); if (pane) pane.hidden = false; } }
    if (d) d.querySelector('.se-overview').hidden = !!id;
    title();
  }
  // vocaleditui.js: the panels registered with side: 'left' (in their order) — a tab each in the rail
  function leftTabs(list) {
    if (list) leftPanels = list.map(p => ({ def: p.def, api: p.api, tab: null, pane: (leftPanels.find(x => x.def.id === p.def.id) || {}).pane || null }));
    if (!rail) return;
    const tabs = rail.querySelector('.se-tabs');
    for (const old of tabs.querySelectorAll('.tq-tab')) old.remove();
    for (const p of leftPanels) {
      const b = p.tab = document.createElement('button'), d = p.def, name = String(d.label || d.id);
      b.type = 'button'; b.className = 'tq-tab'; b.setAttribute('role', 'tab'); b.dataset.panel = d.id; b.title = d.title || name; b.setAttribute('aria-label', name);
      b.setAttribute('aria-selected', String(leftOpen === d.id)); b.tabIndex = leftOpen === d.id ? 0 : -1;
      b.innerHTML = d.icon ? (/^\s*<svg/i.test(d.icon) ? d.icon : svgIcon(d.icon)) : svgIcon('<circle cx="12" cy="12" r="7.5"/>');
      tabs.append(b);
    }
    if (leftOpen && !leftPanels.some(p => p.def.id === leftOpen)) showLeft(null);
  }
  // … and where one of them puts what it shows
  function leftEl(p) {
    if (!rail) buildRail();
    if (!extra) return null;
    const q = leftPanels.find(x => x.def.id === p.def.id);
    if (!q) return null;
    if (!q.pane) {
      q.pane = document.createElement('div');
      q.pane.className = 'tq-pane vs-panel'; q.pane.dataset.panel = p.def.id; q.pane.setAttribute('role', 'tabpanel'); q.pane.setAttribute('aria-label', p.def.label || p.def.id);
      q.pane.hidden = leftOpen !== p.def.id;
      extra.append(q.pane);
    }
    return q.pane;
  }
  Object.assign(api, { leftTabs, leftEl, showLeft });
  Object.defineProperty(api, 'leftOpen', { get: () => leftOpen }); // (Object.assign would copy what it is now)

  /* ---- the note look's choice (the Inspector's Notes page) ---- */
  let styleBox;
  function styleUI() {
    const pane = $('stNoteTools');
    if (!pane) return;
    if (!styleBox) {
      styleBox = document.createElement('details');
      styleBox.id = 'tlqNoteLook';
      styleBox.innerHTML = '<summary>Note look</summary><div class="se-content"><div class="se-choices" role="group" aria-label="Note look">' +
        STYLES.map(s => '<button type="button" data-style="' + s + '">' + s[0].toUpperCase() + s.slice(1) + '</button>').join('') + '</div></div>';
      styleBox.querySelector('.se-choices').onclick = e => { const s = e.target.dataset.style; if (s) { api.setNoteStyle(s); if (typeof markLayout === 'function') markLayout(100); } };
      pane.append(styleBox);
    }
    styleBox.hidden = !api.on;
    for (const b of styleBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.style === noteStyle));
  }

  /* ---- the function bar: dragging its ground resizes the track window ---- */
  function barDrag(e) {
    const bar = e.currentTarget, A = window.MAPVocalArrange;
    if (!api.on || e.button !== 0 || e.target !== bar || !A || !A.setHeight) return;
    const st = A.state();
    if (!st.shown || st.folded || st.low) return; // ((1.1.15) under the notes it isn't above this bar
    e.preventDefault();
    try { bar.setPointerCapture(e.pointerId); } catch {}
    const y0 = e.clientY, h0 = st.height;
    const move = ev => { A.setHeight(h0 + ev.clientY - y0); if (typeof markLayout === 'function') markLayout(100); };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); A.setHeight(null, true); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  }

  /* ---- a track's color: the thirteen colors of the look's set, any other, or the theme's again ---- */
  const SWATCH = ['#7F6ACC', '#737CE5', '#73B5E5', '#73E5DB', '#73E5A2', '#7DE573', '#B5E573', '#E5DB73', '#E5A273', '#E5737D', '#E573B5', '#DB73E5', '#A273E5'];
  let card, from = null, byKeys = false, shutBy = null, shutAt = 0;
  /* ((1.1.15) one way out for all: closeColor() — also when the editor ends (its "mode" event) and from other files. The keys
     go back to the button it hangs on where they opened it; opened with the mouse, Space plays on. */
  function closeColor() {
    if (!card || card.hidden) return;
    const a = document.activeElement;
    if (card.contains(a)) { if (byKeys && from && from.isConnected) from.focus(); else a.blur(); if (byKeys && from) again(from); }
    card.hidden = true; // (st-fade: it fades out where it is)
  }
  /* (a picked color makes the track's row anew, a moment later: the keys go to the same button of the new one) */
  function again(b) {
    const rows = [...document.querySelectorAll('#vaRoot .va-row')], i = rows.indexOf(b.closest('.va-row')), cls = b.classList[0];
    if (i < 0 || !cls) return;
    let n = 12;
    const look = () => {
      if (b.isConnected) { if (n--) requestAnimationFrame(look); return; }
      const row = document.querySelectorAll('#vaRoot .va-row')[i], to = row && row.querySelector('.' + cls);
      if (to && document.activeElement === document.body) to.focus();
    };
    requestAnimationFrame(look);
  }
  const swatchOf = c => [...card.querySelectorAll('.tq-sw button')].find(b => b.dataset.c === c) || null;
  function cardKeys(e) {
    if (e.key === ' ' && e.target === card) return; // (opened with the mouse: Space plays)
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); closeColor(); return; }
    const all = [...card.querySelectorAll('button,input')], sw = [...card.querySelectorAll('.tq-sw button')], at = document.activeElement, n = sw.length;
    const i = sw.indexOf(at), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (e.key === 'Tab') { // (one stop for the colors, then the two rows, and round again)
      const stops = [i >= 0 ? at : swatchOf(card._now) || sw[0], ...all.filter(x => !sw.includes(x))], k = stops.indexOf(at), m = stops.length;
      e.preventDefault();
      stops[k < 0 ? 0 : (k + (e.shiftKey ? m - 1 : 1)) % m].focus();
    } else if (step && i >= 0) { e.preventDefault(); const j = i + step; if (j >= 0 && j < n) sw[j].focus(); }
    else if (step && Math.abs(step) === 7) { const j = all.indexOf(at) + Math.sign(step); if (all[j]) { e.preventDefault(); all[j].focus(); } }
  }
  function pickColor(anchor, current, set, o) { // o ((1.1.15) Settings): label — what the color is of; back: false — there is no theme's color to go back to
    if (shutBy === anchor && performance.now() - shutAt < 600) { shutBy = null; return; } // (pressed again while it was open: that press closed it)
    shutBy = null;
    if (!card) {
      card = document.createElement('div');
      card.id = 'tlqColors'; card.className = 'st-fade'; card.hidden = true; card.tabIndex = -1; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Track color');
      document.body.append(card);
      for (const ev of ['pointerdown', 'click', 'dblclick']) card.addEventListener(ev, e => e.stopPropagation());
      card.addEventListener('keydown', cardKeys);
      window.addEventListener('pointerdown', e => { if (card.hidden || card.contains(e.target)) return; if (from && from.contains(e.target)) { shutBy = from; shutAt = performance.now(); } closeColor(); }, true);
      window.addEventListener('keydown', e => { if (!card.hidden && e.key === 'Escape' && !card.contains(e.target)) { closeColor(); e.stopPropagation(); } }, true);
      window.addEventListener('resize', () => { if (card._size !== innerWidth + 'x' + innerHeight) closeColor(); }); // (what it hangs on is somewhere else then; the player's own layout passes say "resize" too)
    }
    if (!card.hidden && window.MAPMotion && MAPMotion.echo) MAPMotion.echo(card); // (another track's: the old card fades where it was)
    const now = card._now = hex(rgbOf(current));
    card.innerHTML = '<div class="tq-sw" role="group" aria-label="Colors">' + SWATCH.map(c => '<button type="button" style="--c:' + c + '" data-c="' + c.toLowerCase() + '" aria-label="' + c + '" aria-pressed="' + (c.toLowerCase() === now) + '"></button>').join('') +
      '</div><label class="tq-crow"><input type="color" value="' + now + '" aria-label="Another color"><span>Another color…</span></label>' +
      '<button type="button" class="tq-crow" data-c=""><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 9.500h9a4.500 4.500 0 0 1 0 9H9M9 6 5.500 9.500 9 13"/></svg><span>Theme color</span></button>';
    card.setAttribute('aria-label', o?.label || 'Track color');
    if (o?.back === false) card.querySelector('[data-c=""]').remove();
    card.onclick = e => { const b = e.target.closest('button'); if (!b) return; closeColor(); set(b.dataset.c || null); }; // (closed first: the row it hangs on is made anew by it)
    card.querySelector('input').oninput = e => { set(e.target.value); for (const b of card.querySelectorAll('.tq-sw button')) b.setAttribute('aria-pressed', String(b.dataset.c === e.target.value.toLowerCase())); };
    from = anchor; byKeys = anchor.matches(':focus-visible'); card._size = innerWidth + 'x' + innerHeight;
    card.hidden = false; card.inert = false; // (inert while shut, set off a moment later: it takes the keys now)
    const a = anchor.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    card.style.translate = Math.round(Math.max(6, Math.min(innerWidth - w - 6, a.left))) + 'px ' + Math.round(a.bottom + h + 8 > innerHeight ? Math.max(6, a.top - h - 6) : a.bottom + 6) + 'px'; // (not transform: it is scaled on its way in and out)
    (byKeys ? swatchOf(now) || card.querySelector('button') : card).focus({ preventScroll: true });
  }
  api.closeColor = closeColor;
  api.pickColor = pickColor;
  api.swatches = SWATCH.slice(); // ((1.1.15) the track menu's own row of them (vocalarrange.js rowMenu)

  /* ---- the accent: the edited track's color ---- */
  let accent = '';
  function tint() {
    if (!api.on || !V.active) return;
    let c = '';
    try { c = V.look().part; } catch {}
    if (!c || c === accent) return;
    accent = c;
    root.style.setProperty('--tlq-acc', c);
    root.style.setProperty('--tlq-acc-ink', inkOn(rgbOf(c)));
  }
  // The bar's Grid box also lists the tools file's snap values (studio-tlq-tools.js: MAPStudioTlqTools.snaps, each
  // set as the editor's grid by its id) after the editor's own; the box is made again with the bar, so this is too.
  function snapList(on) {
    const T = window.MAPStudioTlqTools, bar = $('veBar'), box = bar && bar.querySelector('select[aria-label=Grid]');
    if (!box) return;
    if (!on || !T || !Array.isArray(T.snaps)) { for (const o of box.querySelectorAll('option[data-tq]')) o.remove(); return; }
    if (box.querySelector('option[data-tq]')) return;
    const have = new Set(Array.from(box.options, o => o.value));
    for (const sn of T.snaps) {
      if (!sn || have.has(sn.id)) continue;
      const o = document.createElement('option');
      o.value = sn.id; o.textContent = sn.label || sn.id; o.dataset.tq = '1';
      box.append(o);
    }
    try { if (typeof V.grid === 'string' && Array.from(box.options).some(o => o.value === V.grid)) box.value = V.grid; } catch {}
  }
  let timer = 0, wired = null;
  function live() {
    const on = api.on && V.active;
    playing = !!(on && window.MAPVocalHost && window.MAPVocalHost.playing && window.MAPVocalHost.playing());
    if (on) { buildRail(); tint(); }
    snapList(on);
    const bar = $('veBar');
    if (bar && wired !== bar) { wired = bar; bar.addEventListener('pointerdown', barDrag); }
    if (on && typeof paintRange === 'function') for (const el of document.querySelectorAll('#stInspector input[type=range]')) paintRange(el); // ((1.1.15, tlq one look) sliders set by code show their fill too
  }
  function apply(on) {
    on = !!on;
    api.on = api.left = on;
    root.classList.toggle('tlq', on);
    if (on && !$('tlqCss')) {
      const link = document.createElement('link');
      link.id = 'tlqCss'; link.rel = 'stylesheet'; link.href = studioFile('studio-tlq-look.css');
      document.head.append(link);
    }
    try { window.MAPVocalArrange && window.MAPVocalArrange.tlq && window.MAPVocalArrange.tlq(on); } catch {}
    clearInterval(timer);
    if (on) timer = setInterval(live, 400);
    else { accent = ''; root.style.removeProperty('--tlq-acc'); root.style.removeProperty('--tlq-acc-ink'); }
    styleUI();
    try { V.sideRefresh && V.sideRefresh(); } catch {}
    if (on && leftOpen) showLeft(leftOpen); // (the editor has just shown its own page again: the panel that was open goes in front of it)
    live();
    if (typeof markLayout === 'function') markLayout(400);
  }
  for (const name of ['mode', 'part', 'voice']) V.on(name, () => queueMicrotask(live));
  V.on('mode', () => { if (leftOpen) showLeft(null); });
  V.on('mode', on => { if (!on) closeColor(); });
  // a panel at the left opened or closed by its own switch (a command, a shortcut): the rail and the pages follow
  V.on('panel', id => {
    const p = leftPanels.find(x => x.def.id === id);
    if (!p || !api.on) return;
    const open = p.api.isOpen(), d = dock();
    if (open && (leftOpen !== id || (d && d.classList.contains('se-closed')))) bring(id);
    else if (!open && leftOpen === id && parting !== id) showLeft(null);
  });
  S.paintStyle = paintStyle;
  S.drawRuler = drawRuler;
  S.sideWidth = sideWidth;
  const enableStudio = S.setEnabled;
  S.setEnabled = function (on) { enableStudio.call(S, on); apply(S.enabled); };
  if (S.enabled) apply(true);
})();
