// audioai/engine.js ((1.1.15) Extract Notes from Audio with AI models: what audionotes.js's dialog calls)
// The user's "find an open model that can do all of those (Synthesizer V Studio 2 Pro's notes, pitch and lyrics) but
// better ... and add a field where you can insert the lyrics": a sung recording → notes (GAME, openvpi), the pitch line
// (RMVPE) and the words (Whisper large-v3-turbo), the typed lyrics timed onto the notes when there are some.
// Where it runs:
//   - the Windows desktop app: the native engine (aiengine.js → mapai.exe, Rust + ONNX Runtime + DirectML), with the
//     models kept by the model store (modelstore.js; downloaded once, after the user says so in the dialog);
//   - elsewhere (the Mac app, the website): these modules on ONNX Runtime Web (WebGPU where there is one). The website
//     can't fetch GAME (GitHub sends no cross-site header): its notes come from RMVPE's pitch, split as the quick
//     extractor splits them (audionotes.js notesOf), which is still far steadier than the quick one's own pitch.
// API: status() → { where: 'native'|'desktop'|'web', models: { [id]: { ready, size } }, ... }
//      ensure(ids, onProgress) (the desktop: the store downloads what's missing)
//      extract(file, o) → { notes: [{ s, e, p, lyric }], runs: [[[s, key]]], words, language, device, lost }
import { resample, mixdown } from './audio.js';
import * as LY from './lyrics.js';

const W = () => (typeof window !== 'undefined' ? window : {});
const APP = () => W().mapApp || null;
export const IDS = { notes: 'game-large', pitch: 'rmvpe', words: 'whisper' };
const WEB = { // (the website: straight from where the models are published)
  rmvpe: 'https://huggingface.co/Scicom-intl/rmvpe-onnx/resolve/main/',
  hf: 'https://huggingface.co/',
};
/* the words' model: where Transformers.js gets its files. In the app without the native engine (a Mac): from the model store,
   where the dialog's download put them, under the only kind of address it takes (https). It came from Hugging Face a second
   time before (1.1.16), into the browser's cache */
export const wordsAt = where => (where === 'web' ? { base: WEB.hf, cache: true } : { base: WEB.hf, from: 'mapmodel://hf/' });
let manifest = null;
async function man() { if (!manifest) manifest = fetch(new URL('./models.json', import.meta.url)).then(r => r.json()).catch(() => ({ models: {} })); return manifest; }

export async function status() {
  const A = APP(), m = (await man()).models || {};
  const sizes = {}; for (const id of Object.values(IDS)) sizes[id] = m[id] ? m[id].size : 0;
  if (A && A.models) {
    let st = {}; try { st = (await A.models.status(Object.values(IDS))) || {}; } catch (e) {}
    let nat = { native: false }; try { if (A.ai) nat = (await A.ai.has()) || nat; } catch (e) {}
    const models = {}; for (const id of Object.values(IDS)) models[id] = { ready: !!(st[id] && st[id].ready), size: sizes[id] };
    return { where: nat.native ? 'native' : 'desktop', models, manifest: m };
  }
  const models = {}; for (const id of Object.values(IDS)) models[id] = { ready: id !== IDS.notes, size: id === IDS.notes ? 0 : sizes[id], web: true };
  return { where: 'web', models, manifest: m };
}

export async function ensure(ids, onProgress) {
  const A = APP();
  if (!A || !A.models) return true;
  const st = (await A.models.status(ids)) || {};
  const need = ids.filter(id => !(st[id] && st[id].ready));
  if (!need.length) return true;
  const off = A.models.onProgress(p => { if (onProgress && need.includes(p.id)) onProgress(p); });
  try {
    for (const id of need) { const r = await A.models.get(id); if (!r || !r.ok) throw new Error((r && (r.canceled ? 'Canceled' : r.error)) || 'The download failed'); }
  } finally { off(); }
  return true;
}
export function cancelDownloads(ids) { const A = APP(); if (A && A.models) for (const id of ids) A.models.cancel(id); }

/* one voice at 44.1 kHz (the notes) and 16 kHz (the pitch, the words). The browser decodes and resamples to each rate in
   its own thread: resampling here held the window still for seconds with a long song */
async function decode(file) {
  const ab = await file.arrayBuffer();
  const Ctx = W().OfflineAudioContext || W().webkitOfflineAudioContext;
  const at = async rate => {
    const buf = await new Promise((res, rej) => { const c = new Ctx(1, rate, rate); const p = c.decodeAudioData(ab.slice(0), res, rej); if (p && p.then) p.then(res, rej); });
    const ch = []; for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c));
    const x = mixdown(ch);
    return buf.sampleRate === rate ? x : resample(x, buf.sampleRate, rate);
  };
  return { x44: await at(44100), x16: await at(16000) };
}

/* ---- the two ways to run the models ---- */
function nativeRunner(onProgress) {
  const A = APP(); let n = 0;
  const going = new Set();
  const run = async (what, x, req, signal) => {
    const rid = 'r' + Date.now().toString(36) + (n++);
    going.add(rid);
    const off = A.ai.onProgress(m => { if (m.rid === rid && onProgress) onProgress(what, m.p); });
    const stop = () => { A.ai.cancel(rid); };
    if (signal) signal.addEventListener('abort', stop, { once: true });
    try {
      const r = await A.ai.run(rid, what, Object.assign({ pcm: new Uint8Array(x.buffer, x.byteOffset, x.byteLength) }, req));
      if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || 'The AI engine failed'), { canceled: !!(r && r.canceled) });
      return r;
    } finally { going.delete(rid); off(); if (signal) signal.removeEventListener('abort', stop); }
  };
  return {
    kind: 'native',
    // (each model is a process of its own: the pitch, on the CPU, beside the words; the notes' model loads meanwhile)
    together: true, warm: what => { A.ai.warm(what); }, free: () => { A.ai.free(); }, cancelAll: () => { for (const r of going) A.ai.cancel(r); },
    notes: (x44, o, words, signal) => run('notes', x44, { opts: o, words }, signal).then(r => ({ notes: r.notes || [], device: r.device })),
    pitch: (x16, signal) => run('pitch', x16, { opts: {} }, signal).then(r => ({ hop: r.hop || 0.01, f0: Float32Array.from(r.f0 || []), device: r.device })),
    words: (x16, language, signal) => run('words', x16, { language: language || null }, signal).then(r => ({ words: r.words || [], language: r.language || language || null, device: r.device })),
  };
}
function jsRunner(where, onProgress) {
  const local = id => file => APP() ? `mapmodel://local/${id}/${file}` : null;
  let game = null, rmvpe = null, whisper = null;
  return {
    kind: 'js',
    warm() {}, free() { for (const m of [game, rmvpe, whisper]) try { if (m && m.dispose) m.dispose(); } catch (e) {} game = rmvpe = whisper = null; }, // (the graphics memory back)
    notes: where === 'web' ? null : async (x44, o, words, signal) => {
      if (!game) { const G = await import('./game.js'); game = await G.createGame({ load: local(IDS.notes) }); }
      const opts = Object.assign({}, o, { signal, onProgress: p => onProgress && onProgress('notes', p) });
      return { notes: words ? await game.align(x44, words, opts) : await game.extract(x44, opts), device: game.device };
    },
    pitch: async (x16, signal) => {
      if (!rmvpe) { const R = await import('./rmvpe.js'); rmvpe = await R.createRmvpe({ load: where === 'web' ? f => WEB.rmvpe + f : local(IDS.pitch) }); }
      const r = await rmvpe.pitch(x16, { signal, onProgress: p => onProgress && onProgress('pitch', p) });
      return { hop: r.hop, f0: r.f0, device: rmvpe.device };
    },
    words: async (x16, language, signal) => {
      if (!whisper) { const Wh = await import('./whisper.js'); whisper = await Wh.createWhisper({ ...wordsAt(where),
         onProgress: p => onProgress && onProgress('load', p.total ? p.got / p.total : 0) }); }
      const r = await whisper.transcribe(x16, { language, signal, onProgress: p => onProgress && onProgress('words', p.total ? p.got / p.total : 0) });
      return { words: r.words, language: r.language, device: 'webgpu' };
    },
  };
}

/* the pitch line: voiced stretches as [[seconds, key]] every 20 ms */
function runsOfF0(f0, hop) {
  const runs = []; let cur = null;
  for (let i = 0; i < f0.length; i++) {
    if (f0[i] > 0) { if (!cur) { cur = []; runs.push(cur); } if (i % 2 === 0) cur.push([i * hop, Math.round((69 + 12 * Math.log2(f0[i] / 440)) * 100) / 100]); }
    else cur = null;
  }
  return runs.filter(r => r.length > 1);
}
/* the pitch line without its spikes: a consonant or a wrong octave throws the pitch far off for a moment (one note in six
   had one). A stretch of up to 0.14 s that lies over 3 half steps outside its note — and outside the note before or after,
   near their edge: a slide between the two stays — is left out, the line going straight over it. notes: in order */
export function calmRuns(runs, notes) {
  if (!notes || !notes.length) return runs;
  const NEAR = 0.12, far = (t, v, i) => {
    const n = notes[i], a = notes[i - 1], b = notes[i + 1]; let lo = n.p, hi = n.p;
    if (a && n.s - a.e < 0.1 && t - n.s < NEAR) { lo = Math.min(lo, a.p); hi = Math.max(hi, a.p); }
    if (b && b.s - n.e < 0.1 && n.e - t < NEAR) { lo = Math.min(lo, b.p); hi = Math.max(hi, b.p); }
    return v > hi + 3 || v < lo - 3;
  };
  let i = 0;
  const out = [];
  for (const r of runs) {
    const keep = [];
    for (let k = 0; k < r.length;) {
      const is = q => { while (i + 1 < notes.length && Math.abs(notes[i + 1].s - q[0]) < Math.max(0, q[0] - notes[i].e)) i++; while (i + 1 < notes.length && notes[i + 1].s <= q[0]) i++; return far(q[0], q[1], i); };
      if (!is(r[k])) { keep.push(r[k++]); continue; }
      let e = k + 1; while (e < r.length && is(r[e])) e++;
      if (r[e - 1][0] - r[k][0] > 0.125) for (let j = k; j < e; j++) keep.push(r[j]); // (long: sung so)
      k = e;
    }
    if (keep.length > 1) out.push(keep);
  }
  return out;
}
/* notes from RMVPE's pitch (the website): the quick extractor's note splitting on this steadier pitch */
function notesFromF0(f0, hop, x16) {
  const P = W().MAPAudioNotes && W().MAPAudioNotes.pure;
  if (!P || !P.notesOf) return [];
  const n = f0.length, midi = new Float32Array(n), db = new Float32Array(n), win = 512;
  for (let i = 0; i < n; i++) {
    midi[i] = f0[i] > 0 ? 69 + 12 * Math.log2(f0[i] / 440) : NaN;
    let s = 0; const a = Math.max(0, i * 160 - win / 2), b = Math.min(x16.length, a + win);
    for (let k = a; k < b; k++) s += x16[k] * x16[k];
    db[i] = 20 * Math.log10(Math.max(1e-6, Math.sqrt(s / Math.max(1, b - a))));
  }
  return P.notesOf({ midi, db, hop, t0: 0 });
}

/* o: { language: 'auto'|'en'|'ja'|'zh'|'yue', sensitivity 0…1 (0.5), pitchLine, hearLyrics, lyrics (text), at (the song's
   seconds where the file starts), onProgress({ phase, p }), signal } */
export async function extract(file, o) {
  o = o || {};
  const st = await status();
  // one bar for all of it: each part counts by about how long it takes, and what is said is what the rest waits for
  const typed = LY.wordsOf(o.lyrics || ''), wantWords = !!(o.hearLyrics || typed.length), at01 = {}, share = { pitch: 5, words: wantWords ? 9 : 0, notes: 6 };
  let top = 0;
  const say = (phase, p) => {
    if (phase in share) at01[phase] = Math.max(0, Math.min(1, +p || 0));
    let got = 0, all = 0; for (const k of Object.keys(share)) { got += share[k] * (at01[k] || 0); all += share[k]; }
    top = Math.max(top, got / all);
    if (o.onProgress) o.onProgress({ phase: phase === 'pitch' && wantWords && at01.words > 0 ? (at01.words < 1 ? 'words' : 'notes') : phase, p: top });
  };
  say('read', 0);
  const R = st.where === 'native' ? nativeRunner(say) : jsRunner(st.where, say), out = { device: {}, engine: R.kind, took: {} };
  const t0 = Date.now(), lap = k => { out.took[k] = Math.round((Date.now() - t0) / 100) / 10; }; // (seconds from the start to each part's end)
  const lang = o.language && o.language !== 'auto' ? o.language : null;
  try {
  // the models load while the sound is read
  const needPitch = o.pitchLine !== false || !R.notes;
  if (needPitch) R.warm('pitch');
  R.warm(wantWords ? 'words' : 'notes');
  const { x44, x16 } = await decode(file);
  lap('read');
  if (o.signal && o.signal.aborted) throw new Error('stopped');
  // the pitch (the line, and the website's notes)
  if (!needPitch) share.pitch = 0;
  let f0 = null;
  const pitching = needPitch ? R.pitch(x16, o.signal).then(r => { say('pitch', 1); lap('pitch'); f0 = r; out.device.pitch = r.device; }) : Promise.resolve();
  pitching.catch(() => {});
  if (!R.together) await pitching;
  if (R.notes && wantWords) R.warm('notes');
  // the words heard: for lyrics, and to time typed ones
  let heard = null;
  if (wantWords) {
    try { const r = await R.words(x16, lang, o.signal); heard = r.words; out.language = r.language; out.device.words = r.device; say('words', 1); lap('words'); }
    catch (e) { if (o.signal && o.signal.aborted) throw e; out.wordsError = String((e && e.message) || e); }
  }
  // the typed words timed by the heard ones — only when enough of them were heard (a third, at least two): with none or
  // few (a voice whose words Whisper can't make out) they'd be squeezed into made-up spans; then they go a syllable a
  // note, in order
  let spans = typed.length && heard && heard.length ? LY.alignWords(typed, heard) : null;
  if (spans) { const got = spans.filter(w => w.heard).length; if (got < 2 || got < typed.length / 3) spans = null; }
  // the notes
  const sens = Number.isFinite(+o.sensitivity) ? Math.max(0, Math.min(1, +o.sensitivity)) : 0.5;
  const gopts = { language: lang || (out.language && ['en', 'ja', 'zh', 'yue'].includes(out.language) ? out.language : undefined), segThreshold: 0.35 - 0.25 * sens, estThreshold: 0.4 - 0.35 * sens,
    nsteps: 4, maxChunk: 9.98 }; // (GAME's own 8 rounds on 30 s windows found notes no truer, five times slower: measured on a real song)
  let notes;
  if (R.notes) {
    let ws = null;
    if (spans) { ws = []; for (const w of spans) { const s = Math.max(w.s, ws.length ? ws[ws.length - 1].e : 0), e = Math.max(s + 0.03, w.e); ws.push({ s, e }); } }
    const r = await R.notes(x44, gopts, ws, o.signal);
    notes = r.notes.filter(n => n.voiced !== false); if (ws) notes = LY.joinPieces(notes); out.device.notes = r.device; lap('notes');
    await pitching;
  } else notes = notesFromF0(f0.f0, f0.hop, x16);
  notes = notes.map(n => ({ s: n.s, e: n.e, p: Math.round(n.p) })).filter(n => n.e > n.s);
  // the words onto the notes
  const syl = typeof W().wordSyls === 'function' ? W().wordSyls : null, so = { syl };
  let lyr = notes;
  if (spans) lyr = LY.onNotes(notes, spans, so);
  else if (typed.length) lyr = LY.inOrder(notes, typed, so);
  else if (heard && heard.length) lyr = LY.onNotes(notes, heard.map(h => ({ w: h.w.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''), s: h.s, e: h.e })).filter(h => h.w), so);
  out.lost = lyr.lost || 0;
  const at = +o.at || 0;
  out.notes = lyr.map(n => ({ s: n.s + at, e: n.e + at, p: n.p, lyric: n.lyric || '' }));
  out.runs = f0 && o.pitchLine !== false ? calmRuns(runsOfF0(f0.f0, f0.hop), lyr).map(r => r.map(p => [p[0] + at, p[1]])) : [];
  out.words = heard;
  return out;
  } catch (e) {
    if (R.cancelAll) R.cancelAll();
    throw e;
  } finally { R.free(); }
}
