// (1.1.10) websing: UTAU / DiffSinger singing in the browser (new): the engine behind window.MAPWebSing (index.js).
//
// Cantora's render core (copied into websing/, see the first line of each file) without Cantora's app: a small host
// object (store, tempo map, voice registry, settings) and Cantora's RenderManager — phrases planned from the notes,
// pitch and curves, rendered by the UTAU engine (resampler / wavtool) or DiffSinger (ONNX Runtime Web: WebGPU when the
// browser has it, else WASM; float64 models routed as Cantora does) in its render workers, cached by content (memory
// LRU + IndexedDB 'cache' store), so a render after an edit only sings the phrases that changed.
//
//   can()                                  -> { utau, diffsinger, webgpu, why? }   (synchronous; nothing loaded)
//   addBank(pack, { id, cid, onProgress }) -> { id, cid, name, type, langs, ... }  (bankstore.js addPack)
//   hasBank(cid) / dropBank(cid) / banks()
//   render({ ustx, track, banks: { [singer as in the .ustx]: cid }, rate }, { onProgress(f), signal })
//                                          -> { wav: Blob, start, rate, channels, duration, peak, warnings: [] }
//
// render: the .ustx (OpenUtau's YAML project) is read with Cantora's importer (formats/ustx.js: notes, lyrics with
// OpenUtau's `+` / `+~` / `-` / `[phonemes]`, tempo map, time signatures, pitch points + note vibrato + the PITD curve,
// expressions as curves and note expressions, phoneme overrides) and turned into a render job by ustxToProject():
// only the asked track (all its voice parts; audio parts are the app's own tracks), sung by the pack of its singer,
// in OpenUtau's terms — pitch mode 'manual' (OpenUtau's pitch: its points, vibrato only where the note has one, no
// automatic ornaments or drift), the track's phonemizer mapped to Cantora's (phonemizerFor), DiffSinger on the
// project's own pitch line (dsPitch 'editor', as OpenUtau's DiffSinger renderer) without Cantora's level calibration.
// The phrases are mixed into one sound over the song as OpenUtau's mixer does for the desktop engine (Mix.cs): the
// track's volume (PlaybackManager.DecibelToVolume; a muted track is silent) and pan (constant power: -3 dB each side
// at the center, measured on the desktop engine's mix) — mono while the pan is centered (the same sound in both
// speakers), stereo otherwise; 16-bit PCM (opts.float: 32-bit float). `start` = song second of sample 0 (the sound
// starts at its first phrase; nothing before it is written).
import { Emitter } from './core/events.js';
import { Store } from './core/store.js';
import { TempoMap } from './core/timing.js';
import { createProject, SAMPLE_RATE } from './core/model.js';
import { VoiceRegistry } from './synth/voices/registry.js';
import { RenderManager } from './synth/render/manager.js';
import { parse as parseUstx, OU_DEFAULT_PHONEMIZER } from './formats/ustx.js';
import { parseYaml } from './formats/yaml.js';
import { mapPhonemizerName } from './synth/utau/phonemizers.js';
import { resample } from './synth/diffsinger/vocoder.js';
import * as packs from './bankstore.js';

export const VERSION = '1.1.10';

/* ------------------------------------------------------------------ what this browser can do */

/** { utau, diffsinger, webgpu, why? } — synchronous, loads nothing. */
export function can() {
  const g = globalThis;
  const why = [];
  const idb = typeof g.indexedDB !== 'undefined';
  const worker = typeof g.Worker === 'function';
  const wasm = typeof g.WebAssembly === 'object' && typeof g.WebAssembly.instantiate === 'function';
  if (!idb) why.push('this browser keeps no voicebanks (IndexedDB is off, e.g. a private window)');
  if (!worker) why.push('this browser has no Web Workers');
  if (!wasm) why.push('this browser has no WebAssembly (needed for AI voices)');
  let webgpu = false;
  try {
    webgpu = !!g.navigator?.gpu;
  } catch {
    webgpu = false;
  }
  const out = { utau: idb && worker, diffsinger: idb && worker && wasm, webgpu };
  if (why.length) out.why = why.join('; ');
  return out;
}

/* ------------------------------------------------------------------ banks */

export function addBank(pack, opts = {}) {
  return packs.addPack(pack, opts);
}
export function hasBank(cid) {
  return packs.hasPack(cid);
}
export async function dropBank(cid) {
  const had = await packs.dropPack(cid);
  if (host) host.voices.remove(packs.bankIdOf(cid));
  return had;
}
/** The stored packs: [{ id, cid, name, type, langs, size, ... }]. */
export async function banks() {
  return Object.values(await packs.listPacks()).map(({ bank, ...rest }) => rest);
}

/* ------------------------------------------------------------------ .ustx -> render job */

/**
 * The Cantora phonemizer id for an OpenUtau phonemizer class on an UTAU bank: mapPhonemizerName (JA VCV & CVVC /
 * presamp -> ja-vcv, ARPAsing -> en-arpasing, EN VCCV -> en-vccv, Chinese CVVC -> zh-cvvc …), OpenUtau's Default
 * Phonemizer -> 'generic' (lyric = alias, as OpenUtau), anything else (e.g. a DiffSinger phonemizer on an UTAU bank)
 * -> 'auto' (the bank's own default). DiffSinger banks always sing through their own dictionaries (dsdict) in the
 * track's language.
 */
export function phonemizerFor(cls) {
  const c = String(cls || '');
  if (!c) return 'auto';
  if (c === OU_DEFAULT_PHONEMIZER || /(^|\.)DefaultPhonemizer$/.test(c)) return 'generic';
  if (/DiffSinger/i.test(c)) return 'auto';
  const id = mapPhonemizerName(c);
  return id || 'auto';
}

/**
 * The render job of one track of a .ustx: { project (Cantora's model, that track alone), singer, track (the ustx
 * track's mix values: volume dB, pan -100..100, mute, solo, name, phonemizer), warnings }. bankFor(singer) -> the
 * VoiceBank (null when there is none; the job then has bankId '').
 */
export function ustxToProject(ustx, trackIndex = 0, bankFor = () => null) {
  const warnings = [];
  const text = typeof ustx === 'string' ? ustx : new TextDecoder('utf-8').decode(ustx);
  const p = parseUstx(text, { voices: [], warnings });
  const idx = Math.max(0, Math.round(Number(trackIndex) || 0));
  const t = p.tracks[idx];
  if (!t) throw new Error(`The project has no track ${idx + 1} (it has ${p.tracks.length}).`);
  const voice = t.voice || {};
  const singer = String(voice.ustxSinger || '');
  const cls = String(voice.ustxPhonemizer || '');
  const raw = parseRawTrack(text, idx);
  const mix = { name: t.name, volume: raw.volume, pan: raw.pan, mute: raw.mute, solo: raw.solo, phonemizer: cls, renderer: raw.renderer };
  const bank = singer ? bankFor(singer) : null;
  const parts = (t.parts || []).filter((x) => x && x.type !== 'audio');
  t.parts = parts;
  t.mute = false;
  t.solo = false;
  t.volume = 0;
  t.pan = 0;
  const v = { ...voice };
  v.bankId = bank ? bank.id : '';
  v.pitchMode = 'manual'; // OpenUtau: its pitch points; vibrato only where a note has one; no automatic drift
  v.expression = 100;
  if (bank?.kind === 'diffsinger') {
    v.phonemizer = 'auto';
    v.dsPitch = 'editor'; // OpenUtau's DiffSinger renderer sings the project's pitch (its pitch model only on request)
    v.dsLevel = false; // no Cantora level calibration: OpenUtau's level, like the desktop engine
    if (!v.language || v.language === 'auto') v.language = bank.defaultLanguage || 'auto';
  } else {
    v.phonemizer = phonemizerFor(cls);
  }
  t.voice = v;
  p.tracks = [t];
  return { project: p, singer, bank, track: mix, warnings };
}

/** volume / pan / mute / solo / renderer of track `idx` as the .ustx has them (Cantora's model clamps / rescales them). */
function parseRawTrack(text, idx) {
  const out = { volume: 0, pan: 0, mute: false, solo: false, renderer: '' };
  let y = null;
  try {
    y = parseYaml(text);
  } catch {
    return out;
  }
  const t = Array.isArray(y?.tracks) ? y.tracks[idx] : null;
  if (!t || typeof t !== 'object') return out;
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  out.volume = num(t.volume, 0);
  out.pan = num(t.pan, 0);
  out.mute = t.mute === true || t.mute === 'true';
  out.solo = t.solo === true || t.solo === 'true';
  out.renderer = String(t.renderer_settings?.renderer ?? '');
  return out;
}

/** OpenUtau's fader: PlaybackManager.DecibelToVolume (−24 dB and a muted track = silence). */
export function decibelToVolume(db) {
  const d = Number(db) || 0;
  if (d <= -24) return 0;
  return Math.pow(10, (d < -16 ? d * 2 + 16 : d) / 20);
}

/** Constant-power pan of OpenUtau's fader (pan -100..100): [left, right]; 0.7071 each at the center. */
export function panGains(pan) {
  const p = Math.max(-100, Math.min(100, Number(pan) || 0));
  const a = ((p + 100) / 200) * (Math.PI / 2);
  return [Math.cos(a), Math.sin(a)];
}

/* ------------------------------------------------------------------ WAV */

/** A WAV file (Uint8Array) of channel arrays: 16-bit PCM with TPDF dither, or 32-bit float. */
export function encodeWav(channels, rate, { float = false } = {}) {
  const ch = channels.length;
  const n = channels[0]?.length || 0;
  const bps = float ? 4 : 2;
  const data = n * ch * bps;
  const buf = new ArrayBuffer(44 + data);
  const dv = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF');
  dv.setUint32(4, 36 + data, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, float ? 3 : 1, true);
  dv.setUint16(22, ch, true);
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * ch * bps, true);
  dv.setUint16(32, ch * bps, true);
  dv.setUint16(34, bps * 8, true);
  str(36, 'data');
  dv.setUint32(40, data, true);
  let o = 44;
  let seed = 0x12345678;
  const rnd = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const v = channels[c][i];
      if (float) {
        dv.setFloat32(o, Number.isFinite(v) ? v : 0, true);
        o += 4;
      } else {
        let s = (Number.isFinite(v) ? v : 0) * 32767 + (rnd() - rnd());
        s = Math.round(s);
        dv.setInt16(o, s > 32767 ? 32767 : s < -32768 ? -32768 : s, true);
        o += 2;
      }
    }
  }
  return new Uint8Array(buf);
}

/* ------------------------------------------------------------------ sample-rate conversion */

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const polyTables = new Map();

/**
 * Hann-windowed sinc conversion (16 zero crossings, the low-pass below the lower rate) — the same filter as Cantora's
 * diffsinger/vocoder.js resample, computed per output phase once (polyphase table), so a song converts in a fraction
 * of the time. Rates with an unwieldy ratio fall back to resample().
 */
export function resampleFast(x, from, to) {
  if (!(from > 0) || !(to > 0) || from === to) return x;
  const g = gcd(Math.round(from), Math.round(to));
  const up = Math.round(to) / g;
  const down = Math.round(from) / g;
  if (up > 4096 || from !== Math.round(from) || to !== Math.round(to)) return resample(x, from, to);
  const ratio = to / from;
  const cutoff = Math.min(1, ratio);
  const half = Math.ceil(16 / cutoff);
  const taps = 2 * half;
  const key = `${from}>${to}`;
  let table = polyTables.get(key);
  if (!table) {
    table = new Float32Array(up * taps);
    for (let p = 0; p < up; p++) {
      const frac = p / up;
      let wsum = 0;
      for (let k = 0; k < taps; k++) {
        const dt = frac - (k - half + 1);
        const d = dt * cutoff;
        const sv = d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
        const w = 0.5 + 0.5 * Math.cos((Math.PI * dt) / (half + 1));
        table[p * taps + k] = sv * w;
        wsum += sv * w;
      }
      for (let k = 0; k < taps; k++) table[p * taps + k] /= wsum || 1;
    }
    polyTables.set(key, table);
  }
  const n = Math.max(1, Math.round(x.length * ratio));
  const out = new Float32Array(n);
  const len = x.length;
  for (let i = 0; i < n; i++) {
    const num = i * down;
    const base = Math.floor(num / up);
    const off = (num - base * up) * taps;
    const k0 = base - half + 1;
    let acc = 0;
    if (k0 >= 0 && k0 + taps <= len) {
      for (let k = 0; k < taps; k++) acc += x[k0 + k] * table[off + k];
    } else {
      for (let k = 0; k < taps; k++) {
        const j = k0 + k;
        if (j >= 0 && j < len) acc += x[j] * table[off + k];
      }
    }
    out[i] = acc;
  }
  return out;
}

/**
 * One channel from `from` Hz to `to` Hz: the browser's own conversion where it has one (an OfflineAudioContext's
 * decodeAudioData of the sound as a 32-bit float WAV — native, high quality, not on the page's thread), else
 * resampleFast. Sample 0 stays at the same moment.
 */
export async function toRate(x, from, to) {
  if (from === to) return x;
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (typeof OAC === 'function' && x.length > from / 2) {
    try {
      const ctx = new OAC(1, 1, to);
      const wav = encodeWav([x], from, { float: true });
      const buf = await ctx.decodeAudioData(wav.buffer);
      if (buf && buf.sampleRate === to && buf.length > 0) {
        const want = Math.max(1, Math.round(x.length * (to / from)));
        const got = buf.getChannelData(0);
        if (Math.abs(got.length - want) <= Math.ceil(to / 100)) return got.length === want ? got : (() => {
          const out = new Float32Array(want);
          out.set(got.subarray(0, Math.min(want, got.length)));
          return out;
        })();
      }
    } catch {
      /* the polyphase conversion below */
    }
  }
  return resampleFast(x, from, to);
}

/* ------------------------------------------------------------------ the host (Cantora's app, the parts the renderer reads) */

class Settings extends Emitter {
  constructor(values) {
    super();
    this.values = { ...values };
  }
  get(k) {
    return this.values[k];
  }
  set(k, v) {
    this.values[k] = v;
    this.emit('change', k, v);
  }
}

class Host extends Emitter {
  constructor({ useWorkers = true, persist = true, threads = 0 } = {}) {
    super();
    this.settings = new Settings({
      renderThreads: threads, // 0 = automatic (pool.js autoThreads)
      renderCachePersist: persist, // rendered phrases kept in IndexedDB too (survive a reload)
      prerender: true,
      skipMutedTracks: false,
      autoLanguageDetect: false, // OpenUtau sings a track in its phonemizer's language
    });
    this.store = new Store(createProject());
    this.tempo = new TempoMap(this.store.project);
    this.store.on('change', () => {
      this.tempo = new TempoMap(this.store.project);
    });
    this.voices = new VoiceRegistry(this);
    this.render = new RenderManager(this, { useWorkers });
    this.render.start();
  }
}

let host = null;
/** Options for the host made at the first render (tests / Node: { useWorkers: false, persist: false }). */
let hostOptions = null;
export function configure(opts = {}) {
  hostOptions = { ...(hostOptions || {}), ...opts };
}
function getHost() {
  if (!host) {
    const inBrowser = typeof globalThis.Worker === 'function' && typeof globalThis.document !== 'undefined';
    host = new Host({ useWorkers: inBrowser, persist: typeof globalThis.indexedDB !== 'undefined', ...(hostOptions || {}) });
  }
  return host;
}
/** Stop the renderer (workers, caches in memory); the next render starts a new one. */
export function shutdown() {
  if (!host) return;
  host.render.destroy();
  host = null;
}
/** The live RenderManager (diagnostics, tests). */
export const renderer = () => host?.render || null;

/* ------------------------------------------------------------------ render */

let chain = Promise.resolve();
const resampled = new Map(); // phrase key|start -> { src, out } at SAMPLE_RATE (a phrase of another rate; ≤ RESAMPLE_KEEP)
const RESAMPLE_KEEP = 400;

function abortError() {
  const e = new Error('Singing was stopped.');
  e.name = 'AbortError';
  return e;
}

/**
 * Sing one track of a .ustx. Renders run one at a time (a second call waits for the first).
 * job: { ustx (text or bytes), track (index in the .ustx's tracks), banks: { [singer]: cid }, rate (default 44100) }
 * opts: { onProgress(f 0..1), signal (AbortSignal), float (32-bit float WAV) }
 */
export function render(job, opts = {}) {
  const run = chain.then(() => renderNow(job || {}, opts || {}));
  chain = run.catch(() => {});
  return run;
}

async function renderNow(job, opts) {
  const signal = opts.signal || null;
  if (signal?.aborted) throw abortError();
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  const rate = Math.max(8000, Math.min(192000, Math.round(Number(job.rate) || SAMPLE_RATE)));
  const map = job.banks && typeof job.banks === 'object' ? job.banks : {};
  const h = getHost();
  const stored = await packs.listPacks();
  // every pack the job names is made known to the renderer (once): the track's singer is looked up below
  // banks: { [singer]: cid } — or { [singer]: { cid, missing: [package names] } } (the account's map entry as it is)
  const cidOf = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.cid === 'string' ? v.cid : '');
  const missingOf = (v) => (v && typeof v === 'object' && Array.isArray(v.missing) ? v.missing.filter((x) => typeof x === 'string' && x) : []);
  const want = new Map();
  let added = false;
  for (const [singer, entry] of Object.entries(map)) {
    const cid = cidOf(entry);
    if (!cid) continue;
    const id = packs.bankIdOf(cid);
    if (!h.voices.get(id) && stored[cid]) {
      const bank = await packs.packBank(cid);
      if (bank) {
        h.voices.add(bank, true);
        added = true;
      }
    }
    const b = h.voices.get(id);
    if (b) want.set(singer, b);
  }
  // (only when one came: the renderer then plans the parts that had no bank; loaded banks stay loaded)
  if (added) h.voices.emit('change');
  const { project, singer, bank, track, warnings } = ustxToProject(job.ustx, job.track, (s) => want.get(s) || null);
  if (!bank) {
    const cid = cidOf(map[singer]);
    const e = new Error(singer
      ? (cid ? `The voice "${singer}" is not in this browser yet (its pack ${cid} is not stored).` : `No voice pack was given for "${singer}".`)
      : 'This track has no singer.');
    e.code = 'NO_BANK';
    e.singer = singer;
    throw e;
  }
  // packages the computer that sent the voice did not have (the account's map entry), and a DiffSinger voice whose
  // pack has no vocoder: plain words naming the package, never a silent take
  const need = bank.kind === 'diffsinger' ? String(bank.ds?.config?.vocoder || '').trim() : '';
  const lacks = [...new Set([...missingOf(map[singer]), ...(bank.kind === 'diffsinger' && !bank.ds?.vocoder ? [need || 'a vocoder'] : [])])];
  if (lacks.length) {
    const list = lacks.map((x) => `"${x}"`).join(', ');
    const e = new Error(`The voice "${bank.name}" can't sing here: it needs OpenUtau's package ${list}, which the computer that sent the voice didn't have. Install ${lacks.length > 1 ? 'them' : 'it'} in OpenUtau on that computer and open the project there once, so the voice is sent again with ${lacks.length > 1 ? 'them' : 'it'}.`);
    e.code = bank.kind === 'diffsinger' && !bank.ds?.vocoder ? 'NO_VOCODER' : 'MISSING_PACKAGE';
    e.missing = lacks;
    e.singer = singer;
    throw e;
  }
  if (bank.kind === 'diffsinger' && bank.ds?.vocoder?.requested) {
    warnings.push(`"${bank.name}" asks for the vocoder "${bank.ds.vocoder.requested}"; its pack has "${bank.ds.vocoder.name}", which sings instead.`);
  }
  if (track.mute) warnings.push('This track is muted in the project: its sound is silent (as on the desktop).');
  if (signal?.aborted) throw abortError();
  h.store.load(project);
  // phrases that failed last time (a pack stored since, a download that failed) are tried again
  if (h.render.renderErrors?.size || h.render.stats().errors) h.render.retry();
  const tid = h.store.project.tracks[0].id;

  let last = 0;
  const report = (s) => {
    if (!onProgress) return;
    let f = 0;
    if (s && s.total > 0) {
      let partial = 0;
      for (const part of h.store.project.tracks[0].parts) {
        for (const ph of h.render.getPartPlan(part.id)?.phrases || []) if (ph.status === 'rendering') partial += Math.max(0, Math.min(1, ph.progress || 0));
      }
      f = Math.min(1, (s.done + s.errors + partial) / s.total);
    }
    if (f < last) f = last;
    last = f;
    try {
      onProgress(f);
    } catch {
      /* the caller's problem */
    }
  };
  let onAbort = null;
  const aborted = new Promise((_, reject) => {
    if (!signal) return;
    onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
  });
  let stats;
  try {
    stats = await Promise.race([h.render.renderAll(report, { trackIds: [tid] }), aborted]);
  } catch (err) {
    if (err?.name === 'AbortError') h.store.load(createProject()); // what was being sung is dropped (finished phrases stay cached)
    throw err;
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }

  // what did not sing
  const seen = new Set();
  const missing = new Set();
  for (const part of h.store.project.tracks[0].parts) {
    for (const ph of h.render.getPartPlan(part.id)?.phrases || []) {
      if (ph.status === 'error' && ph.error && !seen.has(ph.error)) {
        seen.add(ph.error);
        warnings.push(`A phrase at ${(ph.startMs / 1000).toFixed(2)} s could not be sung: ${ph.error}`);
      }
      for (const seg of ph.segments || []) if (seg?.warning === 'missing-alias') missing.add(seg.requested || seg.alias || seg.sym);
    }
  }
  if (missing.size) warnings.push(`"${bank.name}" has no sample for: ${[...missing].filter(Boolean).slice(0, 12).join(', ')}${missing.size > 12 ? ' …' : ''} (sung silent).`);

  // the mix: OpenUtau's fader over one track. The phrases are summed at the engine's own rate (SAMPLE_RATE), dry and
  // mono; the sum goes to `rate` once (the browser's own resampler, decodeAudioData, off the page's thread; else
  // toRate's polyphase sinc), then the fader's gains make the one or two channels.
  const clips = h.render.getTrackAudio(tid);
  const gain = track.mute ? 0 : decibelToVolume(track.volume);
  const stereo = Math.abs(track.pan) > 1e-9;
  const [gl, gr] = panGains(track.pan);
  const sr = SAMPLE_RATE;
  let startMs = Infinity;
  let endMs = 0;
  for (const c of clips) {
    startMs = Math.min(startMs, c.startMs);
    endMs = Math.max(endMs, c.startMs + (c.samples.length / c.sampleRate) * 1000);
  }
  if (!clips.length) {
    startMs = 0;
    endMs = 0;
    warnings.push('Nothing in this track sings (no notes, or every phrase failed).');
  }
  const first = Math.max(0, Math.floor((startMs / 1000) * sr));
  const n0 = Math.max(1, Math.ceil((endMs / 1000) * sr) - first);
  const dry = new Float32Array(n0);
  for (const c of clips) {
    let s = c.samples;
    if (c.sampleRate !== sr) {
      const k = `${c.key}|${c.startMs}`;
      let r = resampled.get(k);
      if (!r || r.src !== c.samples) {
        r = { src: c.samples, out: resampleFast(c.samples, c.sampleRate, sr) };
        resampled.set(k, r);
        if (resampled.size > RESAMPLE_KEEP) resampled.delete(resampled.keys().next().value);
      }
      s = r.out;
    }
    const at = Math.round((c.startMs / 1000) * sr) - first;
    const i0 = Math.max(0, -at);
    const i1 = Math.min(s.length, n0 - at);
    for (let i = i0; i < i1; i++) dry[at + i] += s[i];
  }
  if (signal?.aborted) throw abortError();
  const m = rate === sr ? dry : await toRate(dry, sr, rate);
  if (signal?.aborted) throw abortError();
  const n = m.length;
  const L = new Float32Array(n);
  const R = stereo ? new Float32Array(n) : null;
  const kl = gain * gl; // centered: one channel at the center's level (gl = gr = 0.7071), heard on both sides
  const kr = gain * gr;
  for (let i = 0; i < n; i++) {
    L[i] = m[i] * kl;
    if (R) R[i] = m[i] * kr;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(L[i]);
    if (a > peak) peak = a;
    if (R) {
      const b = Math.abs(R[i]);
      if (b > peak) peak = b;
    }
  }
  if (peak > 1 && !opts.float) warnings.push(`The sound goes over full scale (peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS) and is clipped in the 16-bit file.`);
  const bytes = encodeWav(R ? [L, R] : [L], rate, { float: !!opts.float });
  report({ total: 1, done: 1, errors: 0 });
  return {
    wav: new Blob([bytes], { type: 'audio/wav' }),
    start: first / sr,
    rate,
    channels: R ? 2 : 1,
    duration: n / rate,
    peak,
    singer,
    bank: { id: bank.id, name: bank.name, type: bank.kind },
    phrases: stats?.total || 0,
    warnings,
  };
}
