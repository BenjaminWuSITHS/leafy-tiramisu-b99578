/* Multi Audio Player — singer portraits (1.1.1, portraits): window.MAPVocalPortrait. A computer's page only (the desktop
   app and a browser), with the vocal editor.
   The user: "Make it so that the editor can support a picture of the singer, MAKE SURE that it works ONLY if there is
   an image that is not the square icon image, like for Synthesizer V Studio, it does not show the picture for voices
   with the default icon, and NO real image, this goes for VOCALOID7 voices as well, only if it has a real portrait …
   make it so that the portraits, you can add a custom image (each program has their aspect ratios for the portrait,
   so make sure to conform to that)."
   - The editor's picture (MAPVocalUI.registerUnder): in Edit mode, the edited part's singer's portrait — its REAL one
     (voicecatalog.js portrait(): Synthesizer V Studio 1's background.png, VOCALOID7's overlay.png / VoiceImage;
     never an icon — VoiSona's one picture of a voice is its icon: none —, never an installer's banner) or the user's own — drawn as Synthesizer
     V Studio draws a voice's character image ("Show character image (if found)", its Image Transparency 50 % by
     default): faint, behind the notes, standing at the bottom right of the piano roll, as tall as the roll (never
     wider than 45 % of it). ((1.1.1, round 2) Settings → Portrait: Show the singer's portrait (off: nothing drawn,
     nothing decoded) and Portrait opacity (0 … 100 %, 32 % at first: the look it had) — the editor's own prefs,
     MAPVocalUI.side.pref('portrait' | 'portraitAlpha'), kept with the others.) A voice with no portrait shows nothing. It follows the part and its voice: another part,
     another voice (Change voice…), a picture of the user's own set or removed. The picture is decoded once and made
     its drawn size once (again only when that size changes): a frame only copies it — nothing is decoded or scaled
     per frame (the user: performance during playback).
   - ((1.1.1, round 2: it was the Voice panel's row) The Settings panel's Portrait section (sidepanels.js calls
     settingsRow at its top): the edited voice's portrait as it is — "Its own portrait", "Your picture" or "No portrait —
     only an icon" — in the program's shape, Portrait… (MAPVoiceCatalog.setPortrait) and Remove my picture
     (clearPortrait). The user: "Move the portrait settings to the settings tab and add transparency slider to it and
     make it so you can not show the portrait in the editor as well".
   - crop(o): the dialog that picks a file and crops it to a program's portrait shape (MAPVoiceCatalog.setPortrait opens
     it): the frame has the program's shape (aspect), the picture is dragged to place it and zoomed (the slider, the
     wheel, + / −), it always covers the frame; Save makes the frame's part a picture of the program's size (never
     bigger than what was cropped): a PNG where the file can be see-through (PNG, WebP, GIF), else a JPEG. With a
     picture of the user's own already, Remove my picture (back to the voice's own portrait, or none).
   - forSinger(singer) / onVoices(fn): which installed voice a desktop pet's singer is (Characters…: its Portrait…
     button), from the catalog's list — by compID (VOCALOID), voice file (VoiSona), else by name.
   One file for the page and for Node (module.exports: the plain parts, for tests/vocalportrait.test.js). */
(function () {
'use strict';
const W = () => (typeof window !== 'undefined' ? window : {});

/* ===================================================================== the plain parts (no page) ================== */
const P = {};
P.ALPHA = 0.32; // (how strongly the editor's portrait shows: faint, the notes and the grid stay readable over it — (1.1.1, round 2) Settings → Portrait opacity's first value)
/* ((1.1.1, round 2) Portrait opacity (a percent, as the Settings slider keeps it) → 0 … 1; anything else: P.ALPHA */
P.alphaOf = pct => (typeof pct === 'number' && isFinite(pct) ? Math.max(0, Math.min(100, pct)) / 100 : P.ALPHA);
P.MAX_W = 0.45; // (never wider than this part of the roll: a wide picture — VoiSona's are 16:9 — doesn't cover the notes)
/* Where the portrait stands in the roll's notes area (box: { x, y, w, h }): at the bottom right, as tall as the area
   unless that makes it wider than MAX_W of it. → { x, y, w, h } (whole pixels), or null: nothing to draw. */
P.place = (im, box) => {
  if (!im || !(im.w > 0 && im.h > 0) || !box || !(box.w > 8 && box.h > 8)) return null;
  const k = Math.min(box.h / im.h, (box.w * P.MAX_W) / im.w), w = Math.max(1, Math.round(im.w * k)), h = Math.max(1, Math.round(im.h * k));
  return { x: Math.round(box.x + box.w - w), y: Math.round(box.y + box.h - h), w, h };
};
/* ((1.1.1, round 4) The roll's area the portrait stands in: the notes' area and, under it, the room of the bottom panels
   (G.yb: where they end; none open or an older editor: G.y1). */
P.area = G => ({ x: G.x0, y: G.y0, w: G.aw, h: (G.yb > G.y1 ? G.yb : G.y1) - G.y0 });
/* The crop. A picture iw × ih in a frame fw × fh (any unit): at zoom 1 it just covers the frame (cover); zoom z ≥ 1
   makes it z times that. (ox, oy): how far its middle is from the frame's middle — kept so that it always covers the
   frame (clampPan). src: the part of the picture inside the frame, in the picture's own pixels. */
P.cover = (iw, ih, fw, fh) => Math.max(fw / iw, fh / ih);
P.clampPan = (iw, ih, fw, fh, s, ox, oy) => {
  const mx = Math.max(0, (iw * s - fw) / 2), my = Math.max(0, (ih * s - fh) / 2);
  return { ox: Math.min(mx, Math.max(-mx, ox)), oy: Math.min(my, Math.max(-my, oy)) };
};
P.src = (iw, ih, fw, fh, s, ox, oy) => {
  const w = fw / s, h = fh / s;
  const x = Math.max(0, Math.min(iw - w, (iw * s - fw) / 2 / s - ox / s)), y = Math.max(0, Math.min(ih - h, (ih * s - fh) / 2 / s - oy / s));
  return { x, y, w, h };
};
/* The size a crop is saved at: the program's (size: { w, h }), or what was cropped when that is smaller — never
   less than 128 px wide (a tiny file is made bigger, not left a speck) — always exactly the program's shape. */
P.outSize = (src, size, aspect) => {
  const a = aspect > 0 ? aspect : size.w / size.h;
  let w = Math.min(size.w, Math.max(Math.min(size.w, 128), Math.round(src.w)));
  let h = Math.round(w / a);
  if (h > size.h) { h = size.h; w = Math.round(h * a); }
  return { w: Math.max(1, w), h: Math.max(1, h) };
};
/* ((1.1.15) The program's shape in words: "an upright picture, 3 by 4" (it said "768 × 1024 in shape", which is no help) */
P.shapeWords = a => {
  if (!(a > 0)) a = 0.75;
  for (let h = 1; h < 30; h++) { const w = Math.round(a * h); if (w > 0 && Math.abs(w / h / a - 1) < 0.02) return (w === h ? 'a square picture' : (w < h ? 'an upright' : 'a wide') + ' picture, ' + w + ' by ' + h); }
  return a < 1 ? 'an upright picture' : 'a wide picture';
};
/* Zoom about a point (px, py: from the frame's middle) — what is under it stays under it. → { ox, oy } */
P.zoomAt = (ox, oy, s0, s1, px, py) => ({ ox: px - (px - ox) * (s1 / s0), oy: py - (py - oy) * (s1 / s0) });
/* A name as the pets key a singer (index.html normName): NFKC, lower case, "_" as a space, trimmed */
P.norm = s => String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/[_\s]+/g, ' ').trim();
/* Which installed voice a desktop pet's singer is (singer: { key: 'svp:…' | 'vocaloid:…' | 'voisona:…', label, ids,
   names } — index.html petBankWho's) among the catalog's voices (list). By compID (VOCALOID) or voice file (VoiSona)
   first, else by name among that kind's voices; a singer of another kind (UTAU, a track's name) is none. → Voice | null */
P.forSinger = (list, s) => {
  if (!Array.isArray(list) || !list.length || !s || typeof s.key !== 'string') return null;
  const i = s.key.indexOf(':'), kind = i > 0 ? s.key.slice(0, i) : '', v = i > 0 ? s.key.slice(i + 1) : '';
  const ids = [].concat(Array.isArray(s.ids) ? s.ids : [], s.id || [], v).filter(x => typeof x === 'string' && x);
  const engines = kind === 'svp' ? ['synthv', 'synthv1'] : kind === 'vocaloid' ? ['vocaloid'] : kind === 'voisona' ? ['voisona'] : null;
  if (!engines) return null;
  const mine = list.filter(x => x && engines.includes(x.engine));
  if (kind === 'vocaloid') { const c = ids.map(x => x.toUpperCase()).find(x => /^[A-Z0-9]{16}$/.test(x)), hit = c && mine.find(x => String(x.id).toUpperCase() === c); if (hit) return hit; }
  if (kind === 'voisona') {
    const fs = ids.map(x => P.norm(x).replace(/\.tsnvoice$/, ''));
    const hit = mine.find(x => fs.includes(P.norm(x.id)) || (x.raw && fs.includes(P.norm(x.raw.file).replace(/\.tsnvoice$/, ''))));
    if (hit) return hit;
  }
  const names = [s.label, v].concat(Array.isArray(s.names) ? s.names : [], Array.isArray(s.alt) ? s.alt : []).filter(x => typeof x === 'string' && x).map(P.norm);
  // (Studio 2's voices first where both programs have the name: the list's own order — Studio 2, then Studio 1)
  return mine.find(x => names.includes(P.norm(x.name))) || null;
};
/* What the Voice panel's row says of a portrait */
P.rowText = (p, has) => (!has ? '' : !p ? 'No portrait, only an icon' : p.custom ? 'Your picture' : 'Its own portrait');

/* ===================================================================== the page ==================================== */
const S = {
  ui: null, look: true, nextLook: 0,
  cur: { vk: '', voice: null },       // the edited part's voice now (vk: its cache key; '' none)
  pics: new Map(),                    // vk → { state: 'loading' | 'none' | 'ready', im, w, h, custom, fit: { w, h, cv } }
  list: null, listJob: null, listSubs: new Set(),
  rows: new Set(),                    // the portrait rows on the page (host elements: the Settings panel's), to refresh on a change
  dlg: null,
};
const CAT = () => W().MAPVoiceCatalog || null;
const vkOf = v => (!v ? '' : typeof v.key === 'string' && v.key ? v.key : String(v.engine || '') + '\n' + String(v.id != null && v.id !== '' ? v.id : v.name || ''));
function mk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

/* ---- a portrait made ready to draw: decoded once (an ImageBitmap where the browser has them), at most 2048 px ---- */
function blobOf(url) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(url || ''));
  if (!m) return null;
  try {
    const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return new Blob([b], { type: m[1] || 'image/png' });
  } catch (e) { return null; }
}
async function decode(blob, most) {
  let im = null, w = 0, h = 0;
  if (typeof createImageBitmap === 'function') try { im = await createImageBitmap(blob); w = im.width; h = im.height; } catch (e) { im = null; }
  if (!im) {
    const url = URL.createObjectURL(blob), el = new Image();
    try { await new Promise((ok, no) => { el.onload = ok; el.onerror = no; el.src = url; }); im = el; w = el.naturalWidth; h = el.naturalHeight; } catch (e) { im = null; }
    URL.revokeObjectURL(url);
  }
  if (!im || !w || !h) return null;
  const k = (most || 2048) / Math.max(w, h);
  if (k < 1) try {
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, cv.width, cv.height);
    if (im.close) im.close();
    im = cv; w = cv.width; h = cv.height;
  } catch (e) {}
  return { im, w, h };
}
const free = o => { if (o && o.im && o.im.close) try { o.im.close(); } catch (e) {} };

/* ---- the edited part's voice, and its portrait ---- */
function voiceNow() {
  const ui = S.ui;
  if (!ui || !ui.active) return null;
  let v = null;
  try { v = ui.voice && typeof ui.voice.now === 'function' ? ui.voice.now() : null; } catch (e) { v = null; }
  if (v) return v;
  // (a part with no singer — a score's — has no voice: nothing. In a browser, the Voice panel's made-up preview voice
  // of this part: so a picture of the user's own can be tried there)
  const w = who();
  return w.mode === 'preview' ? w.voice : null;
}
/* ((1.1.1, round 2) The edited part's voice and how the Voice panel reaches it (voicepanel.js voiceNow) → { mode:
   'real' | 'read' | 'preview' | 'make' | null, voice, key } — without the Voice panel: the editor's own word. */
function who() {
  const ui = S.ui, none = { mode: null, voice: null, key: null };
  if (!ui || !ui.active || !ui.part) return none;
  const VP = W().MAPVoicePanel;
  if (VP && typeof VP.voiceNow === 'function') { try { const r = VP.voiceNow(); if (r && typeof r === 'object') return r; } catch (e) {} }
  let v = null;
  try { v = ui.voice && typeof ui.voice.now === 'function' ? ui.voice.now() : null; } catch (e) { v = null; }
  return { mode: ui.targetId != null ? 'real' : null, voice: v || null, key: ui.part.key };
}
/* ((1.1.1, round 2) the editor's portrait preferences (Settings → Portrait): shown, and how strongly (0 … 1) */
function prefs() {
  const sd = S.ui && S.ui.side;
  let on, al;
  try { on = sd && typeof sd.pref === 'function' ? sd.pref('portrait') : sd && sd.prefs ? sd.prefs.portrait : undefined; al = sd && typeof sd.pref === 'function' ? sd.pref('portraitAlpha') : sd && sd.prefs ? sd.prefs.portraitAlpha : undefined; } catch (e) {}
  return { on: on !== false, alpha: P.alphaOf(al) };
}
/* Which voice the edited part has: looked at again when the editor says the part, its voice or the mode changed
   (S.look), and every half second besides (a voice changed in the singer's own window) — not every frame. */
function follow() {
  const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!S.look && t < (S.nextLook || 0)) return;
  S.look = false; S.nextLook = t + 500;
  const v = voiceNow(), vk = vkOf(v);
  if (vk === S.cur.vk) return;
  S.cur = { vk, voice: v };
  // (only the voice on screen keeps its decoded picture — up to 2048 px, megabytes: another one's goes, and is decoded
  // again from the catalog's copy if its part comes back)
  for (const [k, o] of [...S.pics]) if (k !== vk && o && o.state === 'ready') { free(o); S.pics.delete(k); }
  if (vk) load(vk, v);
}
/* A voice's portrait asked of the catalog and decoded, once (S.pics: until a portrait changes) */
function load(vk, v) {
  if (S.pics.has(vk)) return;
  const C = CAT();
  if (!C || typeof C.portrait !== 'function') { S.pics.set(vk, { state: 'none' }); return; }
  const mine = { state: 'loading' };
  S.pics.set(vk, mine);
  (async () => {
    let p = null, d = null;
    try { p = await C.portrait(v); } catch (e) { p = null; }
    if (p && p.url) { const b = blobOf(p.url); d = b ? await decode(b, 2048) : null; }
    if (S.pics.get(vk) !== mine) { if (d) free(d); return; } // (a portrait changed meanwhile: asked again)
    S.pics.set(vk, d ? { state: 'ready', im: d.im, w: d.w, h: d.h, custom: !!(p && p.custom), fit: null } : { state: 'none' });
  })();
}
/* registerUnder's painter: the portrait at the bottom right of the notes area, faint, under the notes */
function paint(ctx, G) {
  const pf = prefs();
  if (!pf.on || !(pf.alpha > 0)) return; // ((1.1.1, round 2) Settings → Portrait: not shown (nothing looked for, nothing decoded)
  follow();
  const o = S.cur.vk ? S.pics.get(S.cur.vk) : null;
  if (!o || o.state !== 'ready' || !o.im) return;
  // ((1.1.1, round 4) "make the portrait image not crop when you open the parameters panel, it will sit behind it": it
  // stands against the roll's WHOLE area — the rows and the room the bottom panels take (G.yb: the Parameters lane and
  // Phoneme Timing are see-through and lie over it) —, so opening one no longer makes it smaller or moves it)
  const r = P.place(o, P.area(G));
  if (!r) return;
  // (made its drawn size once — again only when that size changes: a frame copies it, nothing is scaled per frame)
  let f = o.fit;
  if (!f || f.w !== r.w || f.h !== r.h) {
    try {
      const cv = f && f.cv ? f.cv : document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = r.w; cv.height = r.h;
      g.clearRect(0, 0, r.w, r.h);
      g.imageSmoothingQuality = 'high';
      g.drawImage(o.im, 0, 0, r.w, r.h);
      cv._v = (cv._v || 0) + 1; // ((1.1.1) its picture's version: the page's drawing tape (canvasTape) then knows a still roll's picture is the same)
      f = o.fit = { w: r.w, h: r.h, cv };
    } catch (e) { return; }
  }
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * pf.alpha;
  ctx.drawImage(f.cv, r.x, r.y);
  ctx.globalAlpha = a;
}
/* a portrait changed (set, removed) or the voices were looked for again: what the editor and the rows show follows */
function changed() {
  // (all of them asked again: a voice known by its name has no key to compare, and a song has a few singers at most)
  for (const o of S.pics.values()) if (o && o.state === 'ready') free(o);
  S.pics.clear();
  S.cur = { vk: '', voice: null }; S.look = true;
  for (const h of [...S.rows]) { if (!h.isConnected) { S.rows.delete(h); continue; } h._vpt = ''; if (h._vptArgs) panelRow(h, ...h._vptArgs); }
}

/* ---- the Voice panel's portrait row (voicepanel.js: under the voice selector) ---- */
const CSS = [
  // ((1.1.1, round 2) the Settings panel's Portrait section: the picture and what it is, then its buttons
  '.vpt-set{display:flex;flex-direction:column;gap:8px;margin:0 0 6px}',
  '.vpt-set[hidden]{display:none}',
  '.vpt-top{display:flex;align-items:center;gap:10px;min-height:30px}',
  '.vpt-th{flex:none;height:56px;border-radius:6px;background:var(--surface);border:1px dashed var(--line);box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden}',
  '.vpt-th.on{border:0}',
  '.vpt-th img{width:100%;height:100%;object-fit:cover;display:block;transition:opacity .22s cubic-bezier(.2,.7,.2,1)}@starting-style{.vpt-th img{opacity:0}}',
  '.vpt-txt{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:11.5px;line-height:1.3}',
  '.vpt-txt .vpt-name{color:var(--fg);font-weight:600}',
  '.vpt-txt span{color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.vpt-btns{display:flex;flex-wrap:wrap;gap:6px}',
  '.vpt-btn{flex:none;height:24px;padding:0 10px;border:1px solid var(--line);box-sizing:border-box;border-radius:6px;background:var(--surface);color:var(--fg);font:inherit;font-size:11.5px;cursor:pointer}',
  '.vpt-btn[hidden]{display:none}',
  '.vpt-btn:hover:not(:disabled){border-color:var(--accent)}.vpt-btn:disabled{opacity:.5;cursor:default}',
  '.vpt-none{margin:0;color:var(--muted);font-size:11.5px;line-height:1.4}',
  // the crop dialog: in the Studio layout a window as all the others (studio-windows.css); here is what lies where in it
  '#vptDlg{width:min(560px,calc(100vw - 32px))}#vptDlg[open]{display:flex}',
  '#vptDlg .vpt-stage{position:relative;flex:0 1 380px;min-height:150px;margin:0 20px;border-radius:12px;background:var(--st-field,color-mix(in srgb,var(--fg) 7%,var(--surface)));color:var(--st-fg,var(--fg));overflow:hidden;touch-action:none}',
  '#vptDlg .vpt-stage canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab;outline-offset:-3px;border-radius:12px}',
  '#vptDlg .vpt-stage canvas.drag{cursor:grabbing}#vptDlg .vpt-stage canvas.still{cursor:default}',
  '#vptDlg .vpt-zoom{display:flex;flex:none;align-items:center;gap:14px;min-height:38px;margin:6px 20px 0;font-size:13px;transition:opacity .22s cubic-bezier(.2,.7,.2,1)}',
  '#vptDlg .vpt-zoom.off{opacity:.44}#vptDlg .vpt-zoom input{flex:1 1 auto;opacity:1}',
  '#vptDlg .vpt-msg{flex:none;margin:0 20px;padding:4px 0 2px}',
  '#vptDlg .vpt-msg.warn{color:var(--st-bad,#d0473f)}',
  '#vptDlg .vpt-gap{flex:1 1 0}',
  // Classic, the website
  'html:not(.studio) #vptDlg{box-sizing:border-box;flex-direction:column;max-height:calc(100vh - var(--tbh,0px) - 24px);padding:0;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--fg);box-shadow:0 16px 48px rgba(0,0,0,.4)}html:not(.studio) #vptDlg::backdrop{background:rgba(0,0,0,.5)}',
  'html:not(.studio) #vptDlg [hidden]{display:none}html:not(.studio) #vptDlg button:disabled{opacity:.45;cursor:default}html:not(.studio) #vptDlg h3{margin:0;padding:18px 20px 4px;font-size:1.05rem}html:not(.studio) #vptDlg p{margin:0 20px 10px;color:var(--muted);font-size:.85rem;line-height:1.45}',
  'html:not(.studio) #vptDlg .sw-foot{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:12px 20px 16px}',
].join('\n');
function styles() {
  if (typeof document === 'undefined' || document.getElementById('vpt-style') || !document.head) return;
  const st = mk('style'); st.id = 'vpt-style'; st.textContent = CSS; document.head.appendChild(st);
}
/* panelRow(host, voice, mode, partKey): the portrait's row in host (made anew only when what it shows changes): its
   picture in the program's shape, what it is, Portrait… and — a picture of the user's own — Remove my picture.
   voice: the part's voice (null: no singer); mode: the Voice panel's ('real' | 'read' | 'preview' | 'make' | null).
   ((1.1.1, round 2) it is the Settings panel's now (settingsRow); a part with no singer says where its voice is picked,
   no part hides it.) */
/* ((1.1.15) another singer's row: the old one fades, the new one comes in (nothing of it is the old one's) */
let rowN = 0;
function rowSwap(host, change) {
  const MO = W().MAPMotion;
  if (!MO || !MO.list) { change(); return; }
  MO.list(host, change, { key: el => el._vptN || (el._vptN = 'v' + ++rowN) });
}
function panelRow(host, voice, mode, partKey) {
  if (!host || typeof document === 'undefined') return;
  styles();
  host._vptArgs = [voice, mode, partKey];
  S.rows.add(host);
  const C = CAT(), vk = vkOf(voice), can = !!(voice && C && typeof C.setPortrait === 'function' && (mode === 'real' || mode === 'read' || mode === 'preview'));
  host.classList.add('vpt-set');
  const none = !can && mode === 'make' ? 'This part has no singer yet: select a voice in the Voice panel. Its portrait shows here.' : !can && mode && voice === null && mode !== 'make' ? 'This part\'s voice isn\'t known: it has no portrait here.' : '';
  host.hidden = !can && !none;
  if (!can) {
    const sig0 = 'none\n' + none;
    if (host._vpt === sig0) return;
    host._vpt = sig0;
    rowSwap(host, () => { host.textContent = ''; if (none) host.appendChild(mk('p', 'vpt-none', none)); });
    return;
  }
  const sig = vk + '\n' + mode;
  if (host._vpt === sig) return;
  host._vpt = sig;
  const shape = typeof C.aspect === 'function' ? C.aspect(voice.engine) : 0.75, prog = C.LABEL && C.LABEL[voice.engine] ? C.LABEL[voice.engine] : '';
  const top = mk('div', 'vpt-top'), th = mk('span', 'vpt-th'), txt = mk('span', 'vpt-txt'), name = mk('span', 'vpt-name', String(voice.name || '')), line = mk('span', '', '…');
  th.style.width = Math.round(56 * shape) + 'px';
  th.title = (prog ? prog + '\'s' : 'Its program\'s') + ' portrait shape';
  txt.append(name, line);
  top.append(th, txt);
  const btns = mk('div', 'vpt-btns'), btn = mk('button', 'vpt-btn', 'Portrait…'), rm = mk('button', 'vpt-btn st-fold-x', 'Remove my picture');
  btn.type = 'button'; rm.type = 'button'; rm.hidden = true;
  btn.title = 'The singer\'s picture in the editor: its own portrait, or a picture of yours cropped to ' + (prog ? prog + '\'s' : 'its program\'s') + ' portrait shape';
  rm.title = 'Take your picture away: the voice\'s own portrait shows again (none: no picture)';
  const busy = on => { btn.disabled = on; rm.disabled = on; };
  btn.addEventListener('click', async e => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (btn.blur) btn.blur(); // (no button stays pressed: Space is play / pause again after the dialog)
    busy(true);
    let r = null;
    try { r = await C.setPortrait(voice); } catch (x) { r = null; }
    busy(false);
    const ui = S.ui;
    if (r && r.ok === false && ui && ui.say) ui.say(r.why === 'shape' ? 'That picture isn\'t the portrait\'s shape' : 'Couldn\'t keep that picture', 4000);
    else if (r && r.ok && ui && ui.say) ui.say(r.cleared ? 'Your picture is removed' : r.session ? 'Portrait set (kept while this page is open)' : 'Portrait set', 2600);
  });
  rm.addEventListener('click', async e => { // ((1.1.1, round 2) here too, not only in the crop dialog
    if (e && e.stopPropagation) e.stopPropagation();
    if (rm.blur) rm.blur();
    if (typeof C.clearPortrait !== 'function') return;
    busy(true);
    let ok = false;
    try { ok = !!(await C.clearPortrait(voice)); } catch (x) { ok = false; }
    busy(false);
    const ui = S.ui;
    if (ui && ui.say) ui.say(ok ? 'Your picture is removed' : 'Couldn\'t remove that picture', ok ? 2400 : 3500);
  });
  btns.append(btn, rm);
  rowSwap(host, () => { host.textContent = ''; host.append(top, btns); });
  (async () => {
    let p = null;
    try { p = await C.portrait(voice); } catch (e) { p = null; }
    if (host._vpt !== sig) return;
    line.textContent = P.rowText(p, true);
    line.title = p ? (p.custom ? 'A picture of your own: Portrait… changes it, Remove my picture takes it away' : 'The portrait that comes with this voice') : 'This voice has no portrait of its own (only an icon, which isn\'t shown): Portrait… gives it a picture of yours';
    th.classList.toggle('on', !!p);
    rm.hidden = !(p && p.custom && typeof C.clearPortrait === 'function');
    if (p && p.url) { const im = mk('img'); im.alt = ''; im.draggable = false; im.src = p.url; th.appendChild(im); }
  })();
}
/* ((1.1.1, round 2) The Settings panel's Portrait section: the row for the part being edited now (its voice as the Voice
   panel reaches it — who()) */
function settingsRow(host) {
  if (!host) return;
  const w = who();
  panelRow(host, w.voice || null, w.mode || null, w.key || null);
}

/* ---- the crop dialog ---- */
/* crop(o) → Promise<null (cancelled) | { remove: true } | { blob, w, h }>. o: { name (the voice's), label (its
   program's), aspect (w / h), size ({ w, h }: what it is saved at), current ({ url, custom } | null: the portrait now),
   file (a File to start with, else the dialog shows the portrait now and Choose a picture…), session (a browser: kept
   while the page is open), title } */
function crop(o) {
  o = o || {};
  if (typeof document === 'undefined') return Promise.resolve(null);
  if (S.dlg) { try { S.dlg.done(null); } catch (e) {} }
  styles();
  const aspect = o.aspect > 0 ? o.aspect : 0.75, size = o.size && o.size.w > 0 && o.size.h > 0 ? o.size : { w: Math.round(1024 * aspect), h: 1024 };
  return new Promise(resolve => {
    const d = mk('dialog'); d.id = 'vptDlg';
    d.setAttribute('aria-labelledby', 'vptT');
    const h3 = mk('h3', '', o.title || ('Portrait' + (o.name ? ' of ' + o.name : '')));
    h3.id = 'vptT';
    const intro = mk('p', '', (o.label ? o.label + ' shows ' : 'It is ') + P.shapeWords(aspect) + '. Choose a picture, then drag it to place it in the frame and zoom with the slider or the mouse wheel.' + (o.session ? ' In a browser it is kept only while this page is open.' : ''));
    const stage = mk('div', 'vpt-stage'), cv = mk('canvas');
    cv.tabIndex = 0; cv.setAttribute('role', 'img');
    stage.appendChild(cv);
    const zl = mk('label', 'vpt-zoom'), zr = mk('input');
    zr.type = 'range'; zr.min = '1'; zr.max = '6'; zr.step = '0.01'; zr.value = '1'; zr.autocomplete = 'off';
    zl.append(mk('span', '', 'Zoom'), zr);
    const msg = mk('p', 'vpt-msg st-fold'); msg.setAttribute('role', 'status'); msg.hidden = true;
    const foot = mk('div', 'sw-foot');
    const btn = (t, cls) => { const b = mk('button', cls || '', t); b.type = 'button'; foot.appendChild(b); return b; };
    // ((1.1.15) every control has its place from the start: Zoom and Save are grayed until there is a picture to place)
    const pick = btn('Choose a picture…'), rm = btn('Remove my picture', 'st-fold-x');
    foot.appendChild(mk('span', 'vpt-gap'));
    const no = btn('Cancel'), save = btn('Save', 'primary');
    rm.title = 'Take your picture away: the voice\'s own portrait is used again (none: no picture)';
    const inp = mk('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp'; inp.hidden = true;
    d.append(h3, intro, stage, zl, msg, foot, inp);
    document.body.appendChild(d);
    // the state: what is shown (view: the portrait now; crop: a picture being placed)
    const st = { mode: 'view', im: null, w: 0, h: 0, type: '', z: 1, ox: 0, oy: 0, now: null, drag: null, fw: 0, fh: 0, cw: 0, ch: 0, k: 1 };
    let over = false;
    const done = v => {
      if (over) return; over = true;
      if (S.dlg && S.dlg.d === d) S.dlg = null;
      free(st); free(st.now);
      const MO = window.MAPMotion;
      if (MO && MO.gone) MO.gone(d); else { try { if (d.open) d.close(); } catch (e) {} d.remove(); }
      try { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } catch (e) {} // (nothing keeps the keyboard: Space plays again)
      resolve(v);
    };
    S.dlg = { d, done };
    const say = (t, warn) => { if (t) { msg.textContent = t; msg.classList.toggle('warn', !!warn); } msg.hidden = !t; }; // (nothing to say: it folds away with the words it had)
    function layout() {
      const dpr = Math.max(1, Math.min(3, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1));
      st.cw = Math.max(1, stage.clientWidth); st.ch = Math.max(1, stage.clientHeight); // (not its place on the screen: that is smaller while the window still grows in, and nothing measured again after it
      st.k = dpr;
      if (cv.width !== Math.round(st.cw * dpr) || cv.height !== Math.round(st.ch * dpr)) { cv.width = Math.round(st.cw * dpr); cv.height = Math.round(st.ch * dpr); }
      // the frame: the program's shape, as big as the stage allows with a margin all round
      const m = 24, aw = st.cw - 2 * m, ah = st.ch - 2 * m, was = st.fw;
      if (aw / ah > aspect) { st.fh = ah; st.fw = ah * aspect; } else { st.fw = aw; st.fh = aw / aspect; }
      if (was > 0 && st.fw > 0 && st.fw !== was) { st.ox *= st.fw / was; st.oy *= st.fw / was; } // (the dialog was resized: the same part of the picture stays in the frame)
    }
    const scale = () => P.cover(st.w, st.h, st.fw, st.fh) * st.z;
    function draw() {
      if (over) return;
      layout();
      const g = cv.getContext('2d'), k = st.k, cx = st.cw / 2, cy = st.ch / 2, look = getComputedStyle(stage); // (its colors are the theme's)
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, st.cw, st.ch);
      const fx = cx - st.fw / 2, fy = cy - st.fh / 2;
      if (st.mode === 'crop' && st.im) {
        const s = scale(), dw = st.w * s, dh = st.h * s;
        g.imageSmoothingQuality = 'high';
        g.drawImage(st.im, cx + st.ox - dw / 2, cy + st.oy - dh / 2, dw, dh);
        // outside the frame: the stage's own ground over it (what Save leaves out)
        g.fillStyle = look.backgroundColor; g.globalAlpha = 0.74;
        g.beginPath(); g.rect(0, 0, st.cw, st.ch); g.rect(fx, fy, st.fw, st.fh); g.fill('evenodd');
        // thirds, faint
        g.strokeStyle = 'rgba(255,255,255,1)'; g.globalAlpha = 0.22; g.lineWidth = 1;
        g.beginPath();
        for (let i = 1; i < 3; i++) { g.moveTo(fx + st.fw * i / 3, fy); g.lineTo(fx + st.fw * i / 3, fy + st.fh); g.moveTo(fx, fy + st.fh * i / 3); g.lineTo(fx + st.fw, fy + st.fh * i / 3); }
        g.stroke();
      } else if (st.now && st.now.im) { // the portrait now, in the frame (as the editor shows it: its own shape)
        const n = st.now, s = Math.min(st.fw / n.w, st.fh / n.h), dw = n.w * s, dh = n.h * s;
        g.drawImage(n.im, cx - dw / 2, cy - dh / 2, dw, dh);
      } else {
        g.fillStyle = look.color; g.globalAlpha = 0.05; g.fillRect(fx, fy, st.fw, st.fh);
      }
      g.strokeStyle = look.color; g.globalAlpha = 0.8; g.lineWidth = 1.5;
      g.setLineDash(st.mode === 'crop' ? [] : [5, 4]);
      g.strokeRect(fx, fy, st.fw, st.fh);
      g.setLineDash([]); g.globalAlpha = 1;
    }
    function sync() {
      const c = st.mode === 'crop';
      zr.disabled = save.disabled = !c; zl.classList.toggle('off', !c); rm.hidden = c || !(o.current && o.current.custom);
      const t = c ? 'Choose another…' : 'Choose a picture…', MO = window.MAPMotion;
      if (pick.textContent !== t) { if (MO && MO.words) MO.words(pick, t); else pick.textContent = t; }
      cv.classList.toggle('still', !c);
      cv.setAttribute('aria-label', c ? 'The picture in the portrait\'s frame: drag it, or use the arrow keys, to place it' : 'The portrait now');
      zr.value = String(st.z);
      draw();
    }
    async function take(file) {
      if (!file) return;
      const slow = setTimeout(() => say('Opening the picture…'), 250); // (most are there at once: no line that comes and goes)
      const t = String(file.type || '').toLowerCase(), n = String(file.name || '').toLowerCase();
      const d2 = await decode(file, 4096);
      clearTimeout(slow);
      if (over) { if (d2) free(d2); return; }
      if (!d2) { say('That file can\'t be opened as a picture: choose a PNG, JPEG, WebP, GIF or BMP.', true); return; }
      free(st);
      Object.assign(st, { mode: 'crop', im: d2.im, w: d2.w, h: d2.h, z: 1, ox: 0, oy: 0, type: /png|webp|gif/.test(t) || /\.(png|webp|gif)$/.test(n) ? 'png' : 'jpg' });
      say(d2.w < size.w * 0.5 || d2.h < size.h * 0.5 ? 'A small picture: it will look soft. A bigger one looks sharper.' : '');
      sync();
      try { cv.focus({ preventScroll: true }); } catch (e) {}
    }
    function pan(dx, dy) {
      const s = scale(), c = P.clampPan(st.w, st.h, st.fw, st.fh, s, st.ox + dx, st.oy + dy);
      st.ox = c.ox; st.oy = c.oy; draw();
    }
    function zoom(z, px, py) {
      z = Math.min(6, Math.max(1, z));
      const s0 = scale(); st.z = z; const s1 = scale();
      const q = P.zoomAt(st.ox, st.oy, s0, s1, px || 0, py || 0), c = P.clampPan(st.w, st.h, st.fw, st.fh, s1, q.ox, q.oy);
      st.ox = c.ox; st.oy = c.oy; zr.value = String(z); draw();
    }
    async function keep() {
      if (st.mode !== 'crop' || !st.im) return;
      layout();
      const s = scale(), r = P.src(st.w, st.h, st.fw, st.fh, s, st.ox, st.oy), out = P.outSize(r, size, aspect);
      const oc = document.createElement('canvas'); oc.width = out.w; oc.height = out.h;
      const g = oc.getContext('2d');
      g.imageSmoothingQuality = 'high';
      if (st.type !== 'png') { g.fillStyle = '#fff'; g.fillRect(0, 0, out.w, out.h); }
      g.drawImage(st.im, r.x, r.y, r.w, r.h, 0, 0, out.w, out.h);
      const make = (type, q) => new Promise(res => { try { oc.toBlob(b => res(b), type, q); } catch (e) { res(null); } });
      save.disabled = true; const slow = setTimeout(() => say('Saving…'), 250); // (made at once, as a rule: no line that comes while the window goes)
      let blob = await make(st.type === 'png' ? 'image/png' : 'image/jpeg', 0.92);
      if (blob && blob.size > 3.5 * (1 << 20)) blob = await make('image/jpeg', 0.9); // (the app keeps at most 4 MB: a big see-through picture becomes a JPEG)
      clearTimeout(slow); save.disabled = false;
      if (!blob) { say('That picture couldn\'t be made: try another file.', true); return; }
      done({ blob, w: out.w, h: out.h });
    }
    // the controls
    pick.addEventListener('click', () => { inp.value = ''; inp.click(); });
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.value = ''; take(f); });
    no.addEventListener('click', () => done(null));
    save.addEventListener('click', keep);
    rm.addEventListener('click', () => done({ remove: true }));
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    d.addEventListener('keydown', e => {
      e.stopPropagation(); // (the player's keys stay out of the dialog)
      if (st.mode !== 'crop' || e.target === zr) return;
      const step = e.shiftKey ? 32 : 8;
      if (e.key === 'ArrowLeft') { e.preventDefault(); pan(step, 0); } else if (e.key === 'ArrowRight') { e.preventDefault(); pan(-step, 0); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); pan(0, step); } else if (e.key === 'ArrowDown') { e.preventDefault(); pan(0, -step); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(st.z * 1.1); } else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoom(st.z / 1.1); }
      else if (e.key === 'Enter' && e.target === cv) { e.preventDefault(); keep(); }
    });
    zr.addEventListener('input', () => zoom(+zr.value));
    cv.addEventListener('pointerdown', e => {
      if (st.mode !== 'crop' || e.button !== 0) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      st.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; cv.classList.add('drag');
    });
    cv.addEventListener('pointermove', e => {
      if (!st.drag || st.drag.id !== e.pointerId) return;
      const dx = e.clientX - st.drag.x, dy = e.clientY - st.drag.y;
      st.drag.x = e.clientX; st.drag.y = e.clientY;
      pan(dx, dy);
    });
    const up = e => { if (st.drag && st.drag.id === e.pointerId) { st.drag = null; cv.classList.remove('drag'); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => {
      if (st.mode !== 'crop') return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoom(st.z * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - st.cw / 2, e.clientY - r.top - st.ch / 2);
    }, { passive: false });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => draw()) : null;
    if (ro) ro.observe(stage);
    d.addEventListener('close', () => { if (ro) ro.disconnect(); });
    try { window.MAPVocalUI.floatsShut(); } catch (e) {} // (no menu left open behind it)
    try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
    sync();
    // the portrait now, in the frame; or straight to the file given
    if (o.file) take(o.file);
    else {
      if (!o.current) say('This voice has no portrait of its own. Only an icon, which isn\'t shown. Choose a picture to give it one.');
      else say(o.current.custom ? 'Your picture now.' : 'Its own portrait now. A picture of yours goes in its place.');
      const b = o.current && o.current.url ? blobOf(o.current.url) : null;
      if (b) decode(b, 2048).then(n => { if (over || !n) { if (n) free(n); return; } st.now = n; draw(); });
      try { pick.focus(); } catch (e) {}
    }
  });
}

/* ---- the pets' singers: which installed voice each is (Characters… → Portrait…) ---- */
function voicesNow() {
  const C = CAT();
  if (S.list || S.listJob || !C || typeof C.list !== 'function') return S.list;
  S.listJob = Promise.resolve().then(() => C.list()).then(l => { S.list = Array.isArray(l) ? l : []; }, () => { S.list = []; }).then(() => {
    S.listJob = null;
    for (const fn of [...S.listSubs]) try { fn(); } catch (e) {}
  });
  return null;
}
function forSinger(s) { const L = voicesNow(); return L ? P.forSinger(L, s) : null; }
function onVoices(fn) { if (typeof fn === 'function') S.listSubs.add(fn); }
/* a portrait as a File (data URL → bytes): what a desktop pet is given */
function fileOf(url, name) {
  const b = blobOf(url);
  if (!b) return null;
  const ext = /jpe?g/.test(b.type) ? '.jpg' : /bmp/.test(b.type) ? '.bmp' : /webp/.test(b.type) ? '.webp' : '.png';
  try { return new File([b], String(name || 'portrait').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + ext, { type: b.type, lastModified: Date.now() }); } catch (e) { return null; }
}

/* ---- attach to the editor ---- */
function attach(ui) {
  if (!ui || typeof ui.registerUnder !== 'function' || S.ui) return false;
  S.ui = ui;
  ui.registerUnder({ id: 'portrait', order: -10, paint });
  const again = () => { S.look = true; };
  for (const ev of ['part', 'voice', 'mode']) try { ui.on(ev, again); } catch (e) {}
  return true;
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('map-portrait-changed', () => changed());
  window.addEventListener('map-voices-changed', () => { S.list = null; changed(); });
}

const API = { pure: P, attach, crop, panelRow, settingsRow, forSinger, onVoices, fileOf, blobOf, _state: S }; // ((1.1.1, round 2) settingsRow: the Settings panel's Portrait section
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') { window.MAPVocalPortrait = API; if (window.MAPVocalUI) attach(window.MAPVocalUI); }
})();
