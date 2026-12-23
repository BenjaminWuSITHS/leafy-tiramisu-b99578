/* audionotes.js ((1.1.15) the user's "add an extract notes from audio, like in Synthesizer Studio Pro 2")
   Extract Notes from Audio, where Synthesizer V Studio 2 Pro has it: the editor's Auto-Process → Audio Analysis →
   Extract Notes from Audio (vocaltop.js's menu item 'extractNotes', registered here with MAPVocalUI.registerCommand).
   A recording of one voice singing (an audio track of the project, or a file) → a NEW vocal track named after it, with
   its notes (as sung: not snapped to the grid) and its pitch line (the singing's own movement between and inside the
   notes), in one step that Undo takes back.
   - The listening is this file's own (no model, nothing sent anywhere, the same on the website): the audio decoded at
     16 kHz, one voice; YIN pitch every 10 ms (65 to 1100 Hz); octave slips folded back; notes parted where the pitch
     settles on another semitone for 50 ms or the loudness dips 6 dB between two syllables; very short pieces joined to
     their neighbor.
   - Studio 2 Pro's own model (its audio2score files) is Dreamtonics' and is not used: it stays inside Studio 2.
   - Words: not heard (Studio 2 guesses them): every note gets the editor's Default lyrics (Settings → Editing).
   window.MAPAudioNotes = { open(), extract(file, o) → { notes: [{ s, e, p }], runs: [[[s, key], …]] }, pure }
   pure (tests): yinFrame, track, notesOf, runsOf, median. */
'use strict';
(function () {
  const HAS_WIN = typeof window !== 'undefined';
  const P = {};
  P.SR = 16000; P.FMIN = 65; P.FMAX = 1100;

  P.median = arr => { const a = Array.from(arr).filter(v => v === v).sort((x, y) => x - y); if (!a.length) return NaN; const m = a.length >> 1; return a.length & 1 ? a[m] : (a[m - 1] + a[m]) / 2; };

  /* YIN (de Cheveigné & Kawahara) of the frame at x[at … at + W + tMax): → { tau (samples, with a fraction), ap (its
     cumulative-mean-normalized difference: 0 = a perfect period, 1 = none) }. d: a scratch array of tMax + 2. */
  P.yinFrame = (x, at, W, tMin, tMax, d) => {
    for (let tau = 1; tau <= tMax; tau++) {
      let s = 0;
      for (let j = at, e = at + W; j < e; j++) { const v = x[j] - x[j + tau]; s += v * v; }
      d[tau] = s;
    }
    let run = 0;
    d[0] = 1;
    for (let tau = 1; tau <= tMax; tau++) { run += d[tau]; d[tau] = run > 0 ? (d[tau] * tau) / run : 1; }
    let best = -1;
    for (let tau = tMin; tau <= tMax; tau++) {
      if (d[tau] < 0.15) { while (tau + 1 <= tMax && d[tau + 1] < d[tau]) tau++; best = tau; break; }
    }
    if (best < 0) { let m = Infinity; for (let tau = tMin; tau <= tMax; tau++) if (d[tau] < m) { m = d[tau]; best = tau; } }
    let t = best;
    if (best > tMin && best < tMax) { const a = d[best - 1], b = d[best], c = d[best + 1], den = a + c - 2 * b; if (den > 0) t = best + (a - c) / (2 * den); }
    return { tau: t, ap: d[best] };
  };

  const pause = () => new Promise(r => setTimeout(r, 0));

  /* One voice at sr → { hop, t0 (seconds), midi: Float32Array (a key number with a fraction; NaN: no pitch), db }.
     o: { progress(0…1), signal (an AbortSignal) } */
  P.track = async (x, sr, o) => {
    o = o || {};
    const hop = Math.max(1, Math.round(sr / 100)), W = Math.round(sr * 0.032), tMin = Math.max(2, Math.floor(sr / P.FMAX)), tMax = Math.ceil(sr / P.FMIN);
    const n = Math.max(0, Math.floor((x.length - W - tMax - 1) / hop) + 1);
    const rms = new Float32Array(n), midi = new Float32Array(n).fill(NaN), ap = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) { let s = 0; const at = i * hop; for (let j = at; j < at + W; j++) s += x[j] * x[j]; rms[i] = Math.sqrt(s / W); }
    const loud = n ? Float32Array.from(rms).sort()[Math.min(n - 1, Math.floor(n * 0.95))] : 0, gate = Math.max(2e-4, loud * 0.05); // (about 26 dB under the loud parts: breath and bleed stay out)
    const d = new Float64Array(tMax + 2);
    for (let i = 0; i < n; i++) {
      if (rms[i] >= gate) { const r = P.yinFrame(x, i * hop, W, tMin, tMax, d); if (r.ap < 0.3 && r.tau > 0) { midi[i] = 69 + 12 * Math.log2(sr / r.tau / 440); ap[i] = r.ap; } }
      if (i % 400 === 399) { if (o.progress) o.progress(i / n); await pause(); if (o.signal && o.signal.aborted) throw new Error('stopped'); }
    }
    // octave slips: a frame an octave off the voiced frames around it is folded back
    const near = 8;
    for (let i = 0; i < n; i++) {
      if (midi[i] !== midi[i]) continue;
      const ring = [];
      for (let k = Math.max(0, i - near); k <= Math.min(n - 1, i + near); k++) if (k !== i && midi[k] === midi[k]) ring.push(midi[k]);
      if (ring.length < 4) continue;
      const m = P.median(ring), dd = midi[i] - m;
      if (Math.abs(dd - 12) < 1.2) midi[i] -= 12; else if (Math.abs(dd + 12) < 1.2) midi[i] += 12;
    }
    // a 5-frame median over each voiced stretch (single wild frames out), then stretches under 50 ms dropped
    const sm = Float32Array.from(midi);
    for (let i = 0; i < n; i++) {
      if (midi[i] !== midi[i]) continue;
      const w = [];
      for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < n && midi[k] === midi[k]) w.push(midi[k]);
      sm[i] = P.median(w);
    }
    for (let i = 0; i < n;) {
      if (sm[i] !== sm[i]) { i++; continue; }
      let j = i; while (j < n && sm[j] === sm[j]) j++;
      if (j - i < 5) for (let k = i; k < j; k++) sm[k] = NaN;
      i = j;
    }
    // gaps of 30 ms or less inside a phrase: bridged (a consonant in the middle of a line)
    for (let i = 1; i < n;) {
      if (sm[i] === sm[i] || sm[i - 1] !== sm[i - 1]) { i++; continue; }
      let j = i; while (j < n && sm[j] !== sm[j]) j++;
      if (j < n && j - i <= 3) for (let k = i; k < j; k++) sm[k] = sm[i - 1] + ((sm[j] - sm[i - 1]) * (k - i + 1)) / (j - i + 1);
      i = j;
    }
    const db = new Float32Array(n);
    for (let i = 0; i < n; i++) db[i] = 20 * Math.log10(Math.max(1e-6, rms[i]));
    const dbs = Float32Array.from(db);
    for (let i = 1; i + 1 < n; i++) dbs[i] = (db[i - 1] + db[i] + db[i + 1]) / 3;
    if (o.progress) o.progress(1);
    return { hop: hop / sr, t0: W / 2 / sr, midi: sm, db: dbs };
  };

  /* The notes of a tracked voice → [{ s, e (seconds), p (key) }], as sung (not on the grid). */
  P.notesOf = A => {
    const { midi, db, hop, t0 } = A, n = midi.length, segs = [];
    const isV = i => midi[i] === midi[i];
    const pitchSplit = (a, b, cut) => {
      let s = a, offAt = -1;
      const win = [midi[a]];
      let ref = midi[a];
      for (let k = a + 1; k < b; k++) {
        const m = midi[k];
        if (Math.abs(m - ref) > 0.8) {
          if (offAt < 0) offAt = k;
          if (k - offAt + 1 >= 5) { segs.push({ a: s, b: offAt, cut: s === a ? cut : false }); s = offAt; win.length = 0; for (let q = offAt; q <= k; q++) win.push(midi[q]); ref = P.median(win); offAt = -1; }
        } else { offAt = -1; win.push(m); if (win.length > 10) win.shift(); ref = P.median(win); }
      }
      segs.push({ a: s, b, cut: s === a ? cut : false });
    };
    for (let i = 0; i < n;) {
      if (!isV(i)) { i++; continue; }
      let j = i; while (j < n && isV(j)) j++;
      // loudness dips inside the stretch: a new syllable on the same pitch
      const cuts = [];
      for (let k = i + 4; k < j - 4; k++) {
        if (!(db[k] <= db[k - 1] && db[k] <= db[k + 1])) continue;
        let L = -Infinity, R = -Infinity;
        for (let q = Math.max(i, k - 15); q < k; q++) if (db[q] > L) L = db[q];
        for (let q = k + 1; q <= Math.min(j - 1, k + 15); q++) if (db[q] > R) R = db[q];
        if (L - db[k] >= 6 && R - db[k] >= 6) { cuts.push(k); k += 6; }
      }
      const at = [i, ...cuts, j];
      for (let q = 0; q + 1 < at.length; q++) pitchSplit(at[q], at[q + 1], q > 0);
      i = j;
    }
    // each piece's key: the middle of it (a scoop up into the note and a fall at its end leave it be)
    let list = segs.filter(g => g.b > g.a).map(g => {
      const len = g.b - g.a, lo = g.a + Math.floor(len * 0.2), hi = Math.max(lo + 1, g.b - Math.floor(len * 0.2));
      return { a: g.a, b: g.b, cut: g.cut, p: Math.round(P.median(midi.subarray(lo, hi))) };
    }).filter(g => g.p === g.p);
    // pieces under 70 ms: into the neighbor they touch with the closer key; alone: gone
    for (let pass = 0; pass < 3; pass++) {
      const out = [];
      for (let k = 0; k < list.length; k++) {
        const g = list[k];
        if (g.b - g.a >= 7) { out.push(g); continue; }
        const prev = out[out.length - 1], next = list[k + 1];
        const tp = prev && g.a - prev.b <= 1, tn = next && next.a - g.b <= 1;
        if (tp && (!tn || Math.abs(prev.p - g.p) <= Math.abs(next.p - g.p))) prev.b = g.b;
        else if (tn) { next.a = g.a; next.cut = g.cut; }
        else if (g.b - g.a >= 5) out.push(g);
      }
      list = out;
    }
    // two touching pieces on one key that no loudness dip parted: one note
    const fin = [];
    for (const g of list) { const prev = fin[fin.length - 1]; if (prev && prev.p === g.p && g.a - prev.b <= 1 && !g.cut) prev.b = g.b; else fin.push(Object.assign({}, g)); }
    return fin.map(g => ({ s: t0 + g.a * hop, e: t0 + g.b * hop, p: Math.min(108, Math.max(24, g.p)) }));
  };

  /* The pitch line: each voiced stretch as [[seconds, key with a fraction]], every 20 ms. */
  P.runsOf = A => {
    const { midi, hop, t0 } = A, n = midi.length, runs = [];
    for (let i = 0; i < n;) {
      if (midi[i] !== midi[i]) { i++; continue; }
      let j = i; while (j < n && midi[j] === midi[j]) j++;
      const r = [];
      for (let k = i; k < j; k += 2) r.push([t0 + k * hop, Math.round(midi[k] * 100) / 100]);
      if (r.length > 1) runs.push(r);
      i = j;
    }
    return runs;
  };

  /* a file → one voice at about 16 kHz: decoded at 16 kHz where the browser resamples, else averaged down */
  async function decode(file) {
    const ab = await file.arrayBuffer();
    const Ctx = HAS_WIN && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!Ctx) throw new Error('This browser can\'t read audio');
    const buf = await new Promise((res, rej) => { const c = new Ctx(1, P.SR, P.SR); const p = c.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
    const len = buf.length, ch = buf.numberOfChannels;
    let x = new Float32Array(len);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) x[i] += d[i] / ch; }
    let sr = buf.sampleRate;
    const k = Math.floor(sr / P.SR);
    if (k >= 2) { const m = Math.floor(len / k), y = new Float32Array(m); for (let i = 0; i < m; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; y[i] = s / k; } x = y; sr /= k; }
    return { x, sr };
  }

  async function extract(file, o) {
    o = o || {};
    const { x, sr } = await decode(file);
    const A = await P.track(x, sr, o);
    const at = +o.at || 0, notes = P.notesOf(A), runs = o.pitch === false ? [] : P.runsOf(A);
    for (const n of notes) { n.s += at; n.e += at; }
    for (const r of runs) for (const p of r) p[0] += at;
    return { notes, runs };
  }

  /* ---- the dialog: which audio, the pitch line or not, the progress ---- */
  /* ((1.1.15) its frame, title, buttons, list, switches and boxes are every window's (studio-windows.css); here is only what
     lies where in it, and, where that sheet isn't (Classic, the website), a plain look */
  const CSS = [
    '#anDlg{width:min(440px,calc(100vw - 32px))}#anDlg[open]{display:flex}',
    '#anDlg .an-tip{margin:0 0 14px;color:var(--st-secondary,var(--muted));font-size:12.5px;line-height:1.5}',
    '#anDlg .an-h{margin:18px 0 7px;color:var(--st-secondary,var(--muted));font:600 12px/1.2 var(--st-type,system-ui,sans-serif)}',
    '#anDlg .an-list{display:flex;flex-direction:column;gap:2px;margin:0 -10px}',
    '#anDlg .an-src{display:flex;align-items:center;gap:10px;flex:none;width:100%;box-sizing:border-box;min-height:44px;padding:5px 10px;border:0;border-radius:9px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer;transition:background-color .22s cubic-bezier(.2,.7,.2,1),opacity .22s cubic-bezier(.2,.7,.2,1)}',
    '#anDlg .an-src:disabled{opacity:.44;cursor:default}#anDlg .an-src:enabled:hover{background:var(--st-field,color-mix(in srgb,var(--fg) 7%,transparent))}',
    '#anDlg .an-src[aria-checked=true]{background:var(--st-selected,color-mix(in srgb,var(--accent) 16%,transparent))}',
    '#anDlg .an-src>span{flex:1 1 auto;min-width:0}',
    '#anDlg .an-src svg{flex:none;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;color:var(--st-secondary,var(--muted))}',
    '#anDlg .an-src b,#anDlg .an-src small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#anDlg .an-src b{font-weight:600;font-size:13px;line-height:1.4;transition:color .22s cubic-bezier(.2,.7,.2,1)}',
    '#anDlg .an-src small{color:var(--st-secondary,var(--muted));font-size:11.5px}',
    // (the chosen one: its name in the accent and a check — a line round it is taken off every button of the Studio)
    '#anDlg .an-src .an-on{color:var(--st-link,var(--accent));opacity:0;scale:.6;transition:opacity .22s cubic-bezier(.2,.7,.2,1),scale .22s cubic-bezier(.2,.7,.2,1)}',
    '#anDlg .an-src[aria-checked=true] .an-on{opacity:1;scale:1}#anDlg .an-src[aria-checked=true] b{color:var(--st-link,var(--accent))}',
    '#anDlg .an-none{margin:0;padding:3px 10px;color:var(--st-secondary,var(--muted));font-size:12.5px}',
    '#anDlg .an-file{margin:8px 0 0}',
    '#anDlg .an-note{margin:8px 0 0;color:var(--st-secondary,var(--muted));font-size:12px;line-height:1.45}',
    '#anDlg .an-ai{padding-top:4px}',
    '#anDlg .an-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:40px;font-size:13px}',
    '#anDlg .an-row>:is(input,select){flex:0 0 190px;width:190px;max-width:none;box-sizing:border-box}',
    '#anDlg .an-opt{display:flex;align-items:center;justify-content:space-between;gap:14px;margin:8px 0 0;padding:10px 12px;border-radius:10px;background:var(--st-field,color-mix(in srgb,var(--fg) 6%,transparent));font-size:13px;cursor:pointer}',
    '#anDlg .an-opt small{display:block;margin-top:2px;color:var(--st-secondary,var(--muted));font-size:12px;line-height:1.4}',
    '#anDlg .an-lyr{display:block;box-sizing:border-box;width:100%;min-height:62px;max-height:180px;margin:0 0 6px;padding:8px 10px;line-height:1.45;field-sizing:content;resize:none}',
    // (how far it is, and what came of it: over the buttons, not in the part that scrolls — there it was out of sight)
    '#anDlg .an-prog{flex:none;padding:12px 20px 0}#anDlg .an-prog progress{width:100%;margin-bottom:7px}',
    '#anDlg .an-say{margin:0;color:var(--st-secondary,var(--muted));font-size:12.5px;line-height:1.45}#anDlg .an-say.an-end{color:var(--st-fg,var(--fg))}',
    // Classic, the website
    'html:not(.studio) #anDlg{box-sizing:border-box;flex-direction:column;max-height:calc(100vh - var(--tbh,0px) - 24px);padding:0;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--fg);font:400 13px/1.45 system-ui,sans-serif;box-shadow:0 16px 48px rgba(0,0,0,.4)}html:not(.studio) #anDlg::backdrop{background:rgba(0,0,0,.5)}',
    'html:not(.studio) #anDlg [hidden]{display:none}html:not(.studio) #anDlg button:disabled{opacity:.45;cursor:default}',
    'html:not(.studio) #anDlg h3{flex:none;margin:0;padding:14px 20px 8px;font-size:1.05rem}',
    'html:not(.studio) #anDlg .sw-body{flex:1 1 auto;min-height:0;overflow:auto;padding:2px 20px 0}html:not(.studio) #anDlg .sw-foot{display:flex;justify-content:flex-end;gap:8px;padding:14px 20px 18px}',
    'html:not(.studio) #anDlg .an-seg{height:28px}html:not(.studio) #anDlg :is(select,.an-lyr){border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg);font:inherit}html:not(.studio) #anDlg select{height:30px;padding:0 8px}',
  ].join('\n');
  const WAVE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h1.5M6.5 6v8M10 3.5v13M13.5 7v6M16.5 10h.5"/></svg>';
  const CHECK = '<path d="M4.5 10.5 8.3 14l7.2-8"/>';
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const bare = name => String(name || 'Audio').replace(/\.[a-z0-9]{1,5}$/i, '') || 'Audio';
  const sources = () => { try { return HAS_WIN && typeof window.mapAudioSources === 'function' ? window.mapAudioSources() || [] : []; } catch (e) { return []; } };

  /* what went wrong, in the app's words (the browser's own for these say nothing to a person) */
  function wrong(e) {
    const n = (e && e.name) || '', t = String((e && e.message) || e).replace(/^Error: /, '');
    if (n === 'EncodingError') return 'This file can\'t be read as audio. Choose another one.';
    if (n === 'NotReadableError' || n === 'NotFoundError') return 'This file can\'t be opened. It may have been moved or deleted.';
    if (n === 'TypeError' && /fetch|dynamically imported/i.test(t)) return 'The AI models could not be loaded. Check the internet connection.';
    return 'Couldn\'t do it: ' + t;
  }

  let dlg = null, busy = null;
  const MB = b => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.round(b / 1e6) + ' MB');
  const LANG = [['auto', 'Auto'], ['en', 'English'], ['ja', 'Japanese'], ['zh', 'Chinese (Mandarin)'], ['yue', 'Cantonese']];
  const PREF = 'map.audionotes';
  const pref = () => { try { return JSON.parse(localStorage.getItem(PREF) || '{}') || {}; } catch (e) { return {}; } };
  const keep = o => { try { localStorage.setItem(PREF, JSON.stringify(Object.assign(pref(), o))); } catch (e) {} };
  /* ((1.1.15) AI models: audioai/engine.js, loaded only when used: GAME's notes, RMVPE's pitch line, Whisper's words) */
  const engine = () => import(new URL('audioai/engine.js', document.baseURI).href);
  const lyricsMod = () => import(new URL('audioai/lyrics.js', document.baseURI).href);
  function open(first) { // ((1.1.15) first: the file chosen to begin with (an audio track's right-click menu)
    if (!HAS_WIN || typeof document === 'undefined') return false;
    if (busy) { if (dlg && !dlg.open && dlg.showModal) dlg.showModal(); return true; }
    if (!document.getElementById('anCss')) { const st = mk('style'); st.id = 'anCss'; st.textContent = CSS; document.head.appendChild(st); }
    if (dlg) dlg.remove();
    const pf = pref();
    dlg = mk('dialog'); dlg.id = 'anDlg'; dlg.setAttribute('aria-labelledby', 'anT');
    const h = mk('h3', '', 'Extract notes from audio'); h.id = 'anT'; // ((1.1.15) no cross: it has Cancel at its foot
    const body = mk('div', 'sw-body');
    const MO = window.MAPMotion || null, resize = (el, fn) => (MO && MO.resize ? MO.resize(el, fn) : fn());
    const tip = mk('p', 'an-tip', 'One voice singing gives the best notes; the AI models also hear a voice with music behind it. The notes go on a new vocal track as sung.');
    // the audio
    const list = mk('div', 'an-list'); list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-label', 'The audio');
    let chosen = null;
    const pickRow = (src, sub) => {
      const b = mk('button', 'an-src sw-raw'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      const col = mk('span'); col.append(mk('b', '', bare(src.name)), mk('small', '', sub));
      b.innerHTML = WAVE; b.append(col, mk('span')); b.lastChild.outerHTML = '<svg class="an-on" viewBox="0 0 20 20" aria-hidden="true">' + CHECK + '</svg>'; col.firstChild.title = src.name || '';
      b.onclick = () => { if (chosen !== src) stale(); chosen = src; for (const r of list.children) if (r.setAttribute) r.setAttribute('aria-checked', String(r === b)); sync(); };
      list.appendChild(b);
      return b;
    };
    const srcs = sources();
    for (const s of srcs) pickRow(s, 'Audio track');
    if (!srcs.length) list.appendChild(mk('p', 'an-none', 'This project has no audio track: choose an audio file.'));
    const file = mk('button', 'an-file', 'Choose an audio file…'); file.type = 'button';
    const inp = mk('input'); inp.type = 'file'; inp.accept = 'audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.opus'; inp.hidden = true;
    file.onclick = () => inp.click();
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const put = () => { list.querySelectorAll('.an-none').forEach(e => e.remove()); return pickRow({ name: f.name, file: f, at: 0 }, 'File, from the song\'s start'); };
      const row = MO && MO.list ? MO.list(list, put) : put();
      row.click(); inp.value = '';
      try { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
    };
    // the method: the AI models, or the quick one built in
    const seg = mk('div', 'vs-seg an-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Method');
    const mAi = mk('button', '', 'AI models'), mQ = mk('button', '', 'Quick');
    mAi.type = mQ.type = 'button'; seg.append(mAi, mQ);
    let mode = pf.mode === 'quick' ? 'quick' : 'ai';
    const modeNote = mk('p', 'an-note');
    // (the whole window glides, not only the part that unfolds: in a full window that part's first steps used up the room left, and it was there in 40 ms)
    const method = m => {
      if (mode === m) return;
      const was = modeNote.textContent;
      ai.style.cssText = m === 'ai' ? 'height:auto!important;padding:4px 0 0!important;margin:0!important' : 'display:none!important'; // (pressed again on the way, the part is still half open and the note between two heights: the window's end is measured with both as they will be)
      modeNote.style.cssText = 'height:auto!important';
      resize(dlg, () => { stale(); mode = m; keep({ mode }); sync(true); }, { win: true });
      ai.removeAttribute('style'); modeNote.removeAttribute('style');
      const now = modeNote.textContent;
      if (now !== was) { modeNote.textContent = was; noteIs(now); }
    };
    const noteIs = t => resize(modeNote, () => { modeNote.textContent = t; });
    mAi.onclick = () => method('ai');
    mQ.onclick = () => method('quick');
    // the AI models' options (as Synthesizer V Studio 2 Pro's: sensitivity, language, lyrics, the pitch)
    const ai = mk('div', 'an-ai st-fold');
    const sensRow = mk('label', 'an-row'), sensL = mk('span', '', 'Note detection sensitivity'), sens = mk('input');
    sens.type = 'range'; sens.min = '0'; sens.max = '100'; sens.step = '1'; sens.value = String(pf.sens == null ? 50 : pf.sens);
    sens.title = 'Lower: only the clear notes. Higher: quieter and shorter notes too';
    sensRow.append(sensL, sens);
    const langRow = mk('label', 'an-row'), langL = mk('span', '', 'Language'), lang = mk('select');
    for (const [v, n] of LANG) { const op = mk('option', '', n); op.value = v; lang.appendChild(op); }
    lang.value = pf.lang || 'auto'; langRow.append(langL, lang);
    const sw = (label, sub, on) => { const l = mk('label', 'an-opt'), sp = mk('span'), c = mk('input'); sp.append(mk('span', '', label), mk('small', '', sub)); c.type = 'checkbox'; c.checked = on; l.append(sp, c); return [l, c]; };
    const [hearRow, hear] = sw('Hear the lyrics', 'The words sung go on the notes (English, Japanese, Chinese, Cantonese and more)', pf.hear !== false);
    const [lineRow, chk] = sw('Pitch line from the singing', 'Its slides and vibrato as sung, over the notes', pf.line !== false);
    ai.append(sensRow, langRow, hearRow);
    // the lyrics typed: timed to the singing (the user's "a field where you can insert the lyrics")
    const lyrH = mk('div', 'an-h', 'Lyrics (optional)');
    const lyr = mk('textarea', 'an-lyr'); lyr.rows = 4; lyr.spellcheck = false;
    const prog = mk('div', 'an-prog st-fold'), bar = mk('progress'), say = mk('p', 'an-say');
    bar.max = 1; bar.className = 'st-fold'; say.setAttribute('role', 'status'); prog.append(bar, say); prog.hidden = true;
    const foot = mk('div', 'sw-foot'), cancel = mk('button', '', 'Cancel'), go = mk('button', 'primary an-go', 'Extract');
    cancel.type = go.type = 'button'; go.disabled = true; foot.append(cancel, go);
    body.append(tip, mk('div', 'an-h', 'Audio'), list, file, inp, mk('div', 'an-h', 'Method'), seg, modeNote, ai, lineRow, lyrH, lyr);
    dlg.append(h, body, prog, foot);
    document.body.appendChild(dlg);
    // what the AI models need here, and whether they still have to be downloaded (the button says so: pressing it is the yes)
    let st = null, need = [], needBytes = 0;
    function stale() { if (!busy) prog.hidden = true; } // (something else is chosen: what came of the last run isn't about it)
    function sync(once) { // (once: the note's new words without their glide, for the window's end to be measured)
      mAi.setAttribute('aria-pressed', String(mode === 'ai')); mQ.setAttribute('aria-pressed', String(mode === 'quick'));
      ai.hidden = mode !== 'ai';
      need = []; needBytes = 0;
      if (mode === 'ai' && st) {
        const E = st.ids || {}, want = [];
        if (st.where !== 'web') want.push(E.notes);
        if (chk.checked || st.where === 'web') want.push(E.pitch);
        if (hear.checked || lyr.value.trim()) want.push(E.words);
        for (const id of want) if (id && st.models[id] && !st.models[id].ready) { need.push(id); needBytes += st.models[id].size || 0; }
      }
      const m = st && st.manifest ? st.manifest : {};
      const SHORT = { 'game-large': 'GAME by openvpi, CC BY-NC-SA 4.0, non-commercial', rmvpe: 'RMVPE, MIT', whisper: 'Whisper large-v3-turbo, MIT' };
      const cred = ['game-large', 'rmvpe', 'whisper'].filter(id => m[id]).map(id => SHORT[id]).join('; ');
      const note = mode === 'quick' ? 'The built-in listener: no download. It doesn\'t hear the words, so type them below. Best on a clean voice.'
        : !st ? 'Looking for the AI models…'
        : (need.length ? 'Downloads ' + MB(needBytes) + ' once: ' : st.where === 'web' ? 'Loaded from Hugging Face when used: ' : 'On this computer: ') + cred
          + (st.where === 'web' ? '. On the website the notes come from the pitch model (the notes model runs in the app).' : st.where === 'native' ? '. Runs on this computer\'s graphics card.' : '.');
      if (once) modeNote.textContent = note; else if (modeNote.textContent !== note) noteIs(note);
      lyr.placeholder = 'Type or paste the words sung. They ' + (mode === 'quick' ? 'go on the notes in order' : 'are timed to the singing and go on its notes') + ', a syllable a note.';
      const word = need.length ? 'Download ' + MB(needBytes) + ' and extract' : 'Extract';
      if (go.textContent !== word) { if (MO && MO.words && go.isConnected) MO.words(go, word); else go.textContent = word; }
      go.disabled = !chosen || !!busy;
    }
    engine().then(E => E.status().then(s => { st = Object.assign(s, { ids: E.IDS }); sync(); })).catch(() => { st = { where: 'none', models: {}, ids: {} }; mode = 'quick'; mAi.disabled = true; sync(); });
    hear.onchange = chk.onchange = () => { stale(); keep({ hear: hear.checked, line: chk.checked }); sync(); };
    lang.onchange = () => { stale(); keep({ lang: lang.value }); };
    sens.onchange = () => { stale(); keep({ sens: +sens.value }); };
    lyr.oninput = () => sync();
    let ctl = null;
    const close = () => { if (ctl) ctl.abort(); if (dlg && dlg.open) dlg.close(); };
    cancel.onclick = close;
    dlg.addEventListener('close', () => { if (ctl) ctl.abort(); if (need.length && busy) engine().then(E => E.cancelDownloads(need)).catch(() => {}); });
    { const i = first ? srcs.findIndex(s => s.file === first) : srcs.length === 1 ? 0 : -1; if (i >= 0) list.children[i].click(); }
    sync();
    const lock = on => { for (const e of [file, chk, hear, lang, sens, lyr, mAi, mQ, ...list.children]) e.disabled = on; go.disabled = on || !chosen; };
    const shown = (txt, f) => { bar.hidden = false; prog.hidden = false; say.className = 'an-say'; say.textContent = txt; if (f != null) bar.value = f; };
    const ended = txt => { bar.hidden = true; prog.hidden = false; say.className = 'an-say an-end'; resize(say, () => { say.textContent = txt; }); lock(false); }; // (what came of it: no bar)
    const PH = { read: 'Reading the audio…', load: 'Loading the lyrics model…', pitch: 'Following the pitch…', words: 'Hearing the lyrics…', notes: 'Finding the notes…' };
    go.onclick = async () => {
      if (!chosen || busy) return;
      ctl = typeof AbortController === 'function' ? new AbortController() : null;
      lock(true); shown('Reading the audio…', 0);
      const src = chosen;
      busy = (async () => {
        try {
          let r;
          if (mode === 'ai') {
            const E = await engine();
            if (need.length) await E.ensure(need, p => shown((p.phase === 'unpack' ? 'Unpacking ' : p.phase === 'check' ? 'Checking ' : 'Downloading ') + (p.message || p.id) + (p.total ? ' ' + MB(p.got) + ' of ' + MB(p.total) : '…'), p.total ? p.got / p.total : null));
            st = Object.assign(await E.status(), { ids: E.IDS }); need = [];
            r = await E.extract(src.file, { at: src.at || 0, language: lang.value, sensitivity: +sens.value / 100, hearLyrics: hear.checked, pitchLine: chk.checked, lyrics: lyr.value, signal: ctl ? ctl.signal : null,
              onProgress: q => shown((PH[q.phase] || 'Working…') + (q.p ? ' ' + Math.round(q.p * 100) + '%' : ''), q.p) });
          } else {
            r = await extract(src.file, { at: src.at || 0, pitch: chk.checked, signal: ctl ? ctl.signal : null, progress: f => shown('Listening to the singing… ' + Math.round(f * 100) + '%', f) });
            const typed = lyr.value.trim();
            if (typed && r.notes.length) { const L = await lyricsMod(); const syl = typeof window.wordSyls === 'function' ? window.wordSyls : null; r.notes = L.inOrder(r.notes, L.wordsOf(typed), { syl }); }
          }
          if (ctl && ctl.signal.aborted) return;
          if (!r.notes.length) { ended('No sung notes were found in this audio: one voice singing works best.'); return; }
          shown(r.notes.length + (r.notes.length === 1 ? ' note' : ' notes') + ' found, making the track…', 1);
          const U = window.MAPVocalUI;
          const n = U && typeof U.newPartFrom === 'function' ? await U.newPartFrom(bare(src.name), r.notes, r.runs) : 0;
          if (n) { if (dlg.open) dlg.close(); if (r.wordsError && U.say) try { U.say('The notes are in; the lyrics could not be heard: ' + r.wordsError, 6000); } catch (e) {} }
          else ended('Couldn\'t make the new track here');
        } catch (e) {
          if (!(ctl && ctl.signal.aborted)) ended(wrong(e));
        } finally { busy = null; sync(); }
      })();
    };
    try { window.MAPVocalUI.floatsShut(); } catch (e) {} // (no menu left open behind it)
    dlg.showModal();
    if (chosen) try { list.querySelector('[aria-checked=true]').scrollIntoView({ block: 'nearest' }); } catch (e) {} // (the track it was asked for, when there are many)
    return true;
  }

  // the editor's command (vocaltop.js's Auto-Process → Extract Notes from Audio): registered once MAPVocalUI is there
  if (HAS_WIN) {
    let tries = 0;
    const hook = () => {
      const U = window.MAPVocalUI;
      if (U && typeof U.registerCommand === 'function') { try { U.registerCommand('extractNotes', () => { open(); return true; }, () => true); } catch (e) {} return; }
      if (++tries < 600) setTimeout(hook, 500);
    };
    hook();
    window.MAPAudioNotes = { open, extract, pure: P };
  }
  if (typeof module === 'object' && module && module.exports) module.exports = { pure: P };
})();
