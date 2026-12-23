// (1.1.15) audioai: notes from singing with GAME (openvpi, 1.0.3 large, ONNX; model files CC BY-NC-SA 4.0), run
// with ONNX Runtime Web as GAME's own infer.py runs it (inference/me_infer.py, ONNX.md):
//
//   encoder    waveform, duration             -> x_seg, x_est, maskT        (features, 100 frames a second)
//   dur2bd     known durations, maskT         -> known boundaries           (word edges that must stay)
//   segmenter  x_seg, language, boundaries, t -> boundaries                 (note edges; nsteps rounds, t from t0 to 1)
//   bd2dur     boundaries, maskT              -> durations, maskN
//   estimator  x_est, boundaries, masks       -> presence, scores           (sung or not, pitch in MIDI semitones)
//
//   const game = await createGame({ load, ortOpts? })
//     load(file) -> Promise<ArrayBuffer | Uint8Array | string url> for 'config.json', 'encoder.onnx', 'dur2bd.onnx',
//                   'segmenter.onnx', 'bd2dur.onnx', 'estimator.onnx' (bytes are used up: return fresh ones)
//     ortOpts    -> createSession's options ({ webgpu, numThreads, proxy })
//   await game.extract(x44k, opts) -> [{ s, e, p, voiced }]
//                   x44k = mono Float32Array at game.config.samplerate. Every piece the model found, in time order:
//                   s / e in seconds, p = pitch (float MIDI, A4 = 69), voiced = false for a piece without singing
//                   (breath, consonant noise, silence inside a phrase). Silence the slicer cut away has no piece.
//   await game.align(x44k, words, opts) -> [{ s, e, p, voiced, word, slur }]
//                   words = [{ s, e }] seconds (the lyrics' word spans). Their edges are given to the model as known
//                   boundaries, so no note crosses one: word = index into words (-1 between words), a word's first
//                   note starts and its last note ends exactly at the word's edges; slur = a sung note that carries
//                   its word on from an earlier sung note.
//     opts: language ('en' | 'ja' | 'yue' | 'zh' | undefined = any), segThreshold 0.2, estThreshold 0.2, nsteps 8,
//           t0 0, radius (frames, default 0.02 s = 2), maxChunk 30 (seconds), onProgress(0..1), signal
//   game.config, game.device ('webgpu' | 'wasm': where the three big models run), game.devices, await game.dispose()
//
// The segmenter draws random numbers inside the model (D3PM sampling), so two runs may differ by a frame.

import { createSession } from './ort.js';
import { slice, splitLong } from './audio.js';

const FILES = ['encoder', 'dur2bd', 'segmenter', 'bd2dur', 'estimator'];
/** GAME's defaults (infer.py). */
export const GAME_DEFAULTS = Object.freeze({ segThreshold: 0.2, estThreshold: 0.2, nsteps: 8, t0: 0, radiusSeconds: 0.02, maxChunk: 30 });

function abortError() {
  const e = new Error('Stopped.');
  e.name = 'AbortError';
  return e;
}
const check = (signal) => {
  if (signal?.aborted) throw abortError();
};

async function loadJson(load, file) {
  const v = await load(file);
  if (v && typeof v === 'object' && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) && !(v instanceof URL)) return v; // already parsed
  if (typeof v === 'string' || v instanceof URL) {
    const text = String(v).trim();
    if (text.startsWith('{')) return JSON.parse(text);
    return (await fetch(v)).json();
  }
  return JSON.parse(new TextDecoder().decode(v instanceof ArrayBuffer ? new Uint8Array(v) : v));
}

export async function createGame({ load, ortOpts = {} } = {}) {
  if (typeof load !== 'function') throw new Error('createGame: load(file) is needed');
  const config = await loadJson(load, 'config.json');
  const sr = config.samplerate || 44100, timestep = config.timestep || 0.01;
  const S = {};
  try {
    // one after the other: two big models loading at once would double the memory peak
    for (const name of FILES) {
      const small = name === 'dur2bd' || name === 'bd2dur'; // a few boolean operations: not worth the GPU
      S[name] = await createSession(await load(name + '.onnx'), small ? { ...ortOpts, webgpu: false } : ortOpts);
    }
  } catch (err) {
    await Promise.all(Object.values(S).map((s) => s.release()));
    throw err;
  }
  const has = (s, name) => s.inputNames.includes(name);

  function settings(opts = {}) {
    const lang = opts.language && config.languages ? config.languages[String(opts.language).toLowerCase()] : 0;
    const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== undefined && v !== '' ? Number(v) : d);
    const t0 = Math.min(0.999, Math.max(0, num(opts.t0, GAME_DEFAULTS.t0)));
    const nsteps = Math.max(1, Math.round(num(opts.nsteps, GAME_DEFAULTS.nsteps)));
    return {
      language: BigInt(lang || 0),
      segThreshold: num(opts.segThreshold, GAME_DEFAULTS.segThreshold),
      estThreshold: num(opts.estThreshold, GAME_DEFAULTS.estThreshold),
      radius: BigInt(Math.max(1, Math.round(num(opts.radius, GAME_DEFAULTS.radiusSeconds / timestep)))),
      // GAME's schedule: nsteps values from t0 towards 1 (1 itself is never asked)
      ts: config.loop === false ? [null] : Array.from({ length: nsteps }, (_, i) => t0 + (i * (1 - t0)) / nsteps),
      maxChunk: Math.max(2, num(opts.maxChunk, GAME_DEFAULTS.maxChunk)),
      signal: opts.signal,
    };
  }

  /**
   * One stretch of sound through the five models. known = the durations (seconds) of its known regions, summing to
   * its length ([length] when nothing is known). Returns the pieces in seconds from the stretch's start.
   */
  async function runChunk(wave, known, o, step) {
    const L = wave.length;
    let length = 0;
    for (const d of known) length += d;
    check(o.signal);
    const enc = await S.encoder.run({ waveform: ['float32', wave, [1, L]], duration: ['float32', Float32Array.of(length), [1]] });
    step();
    const maskT = enc.maskT;
    const kb = (await S.dur2bd.run({ durations: ['float32', Float32Array.from(known), [1, known.length]], maskT })).boundaries;
    let bd = kb;
    for (const t of o.ts) {
      check(o.signal);
      const feeds = {
        x_seg: enc.x_seg, known_boundaries: kb, maskT,
        threshold: ['float32', Float32Array.of(o.segThreshold), []], radius: ['int64', BigInt64Array.of(o.radius), []],
      };
      if (has(S.segmenter, 'language')) feeds.language = ['int64', BigInt64Array.of(o.language), [1]];
      if (has(S.segmenter, 'prev_boundaries')) feeds.prev_boundaries = bd;
      if (has(S.segmenter, 't')) feeds.t = ['float32', Float32Array.of(t ?? 0), [1]];
      bd = (await S.segmenter.run(feeds)).boundaries;
      step();
    }
    check(o.signal);
    const d = await S.bd2dur.run({ boundaries: bd, maskT });
    const est = await S.estimator.run({
      x_est: enc.x_est, boundaries: bd, maskT, maskN: d.maskN, threshold: ['float32', Float32Array.of(o.estThreshold), []],
    });
    step();
    const durs = d.durations.data, valid = d.maskN.data, presence = est.presence.data, scores = est.scores.data;
    const out = [];
    let at = 0;
    for (let i = 0; i < durs.length; i++) {
      // as GAME's callbacks: running sums, held inside the stretch; empty pieces and padding dropped
      const s = Math.min(at, length);
      at += durs[i];
      const e = Math.min(at, length);
      if (!valid[i] || e - s <= 0) continue;
      out.push({ s, e, p: scores[i], voiced: !!presence[i] });
    }
    return out;
  }

  /** Progress over a list of stretches: by samples, each stretch in its model runs. */
  function progress(chunks, o, onProgress) {
    let total = 0, done = 0;
    for (const c of chunks) total += c.waveform.length;
    const runs = o.ts.length + 2;
    return (c) => () => {
      done += c.waveform.length / runs;
      if (typeof onProgress === 'function') onProgress(Math.min(1, total ? done / total : 1));
    };
  }

  /** In time order, no overlap (GAME's save_file): a piece starts where the one before ended at the earliest. */
  function tidy(notes) {
    notes.sort((a, b) => a.s - b.s || a.e - b.e || a.p - b.p);
    const out = [];
    let last = 0;
    for (const n of notes) {
      n.s = Math.max(n.s, last);
      if (n.e <= n.s) continue;
      last = n.e;
      out.push(n);
    }
    return out;
  }

  async function extract(x, opts = {}) {
    const o = settings(opts);
    check(o.signal);
    // shorter than 5 frames holds no note (and the encoder needs some sound to work on)
    const chunks = splitLong(slice(x, sr), sr, o.maxChunk).filter((c) => c.waveform.length >= sr * timestep * 5);
    const tick = progress(chunks, o, opts.onProgress);
    const notes = [];
    for (const c of chunks) {
      const off = c.offset / sr;
      const found = await runChunk(c.waveform, [c.waveform.length / sr], o, tick(c));
      for (const n of found) notes.push({ s: n.s + off, e: n.e + off, p: n.p, voiced: n.voiced });
    }
    if (typeof opts.onProgress === 'function') opts.onProgress(1);
    return tidy(notes);
  }

  /**
   * The whole sound as regions: word, gap, word ... Times snapped to the model's frames; overlapping words give
   * way to the earlier one; a word shorter than a frame is left out (it gets no note).
   */
  function regions(words, total, maxLen) {
    const snap = (t) => Math.round(Math.min(total, Math.max(0, Number(t) || 0)) / timestep) * timestep;
    const list = words.map((w, i) => ({ s: snap(w.s), e: snap(w.e), w: i })).sort((a, b) => a.s - b.s || a.e - b.e);
    const out = [];
    let at = 0;
    const add = (s, e, w) => {
      // a region longer than a stretch may be: equal pieces (their inner edges are made up; see `cut`)
      const n = Math.max(1, Math.ceil((e - s - 1e-9) / maxLen));
      for (let k = 0; k < n; k++) {
        const a = k ? snap(s + ((e - s) * k) / n) : s, b = k < n - 1 ? snap(s + ((e - s) * (k + 1)) / n) : e;
        if (b - a > timestep / 2) out.push({ s: a, e: b, w, cut: k > 0 });
      }
    };
    for (const r of list) {
      const s = Math.max(r.s, at);
      if (r.e - s < timestep / 2) continue;
      if (s - at > timestep / 2) add(at, s, -1);
      add(s, r.e, r.w);
      at = r.e;
    }
    if (total - at > timestep / 2) add(at, total, -1);
    return out;
  }

  /**
   * Regions packed into stretches of at most maxLen seconds. A cut at a region's edge costs nothing (the edge is
   * known anyway); where a gap of 0.2 s or more lies in the last part of a full stretch, the cut goes into its
   * middle instead, so the words on both sides keep some sound around them.
   */
  function pack(regs, maxLen) {
    const chunks = [];
    let cur = [], len = 0;
    const close = () => {
      let j = -1, before = len;
      for (let i = cur.length - 1; i > 0; i--) {
        before -= cur[i].e - cur[i].s;
        if (before < len * 0.5) break;
        if (cur[i].w < 0 && cur[i].e - cur[i].s >= 0.2) {
          j = i;
          break;
        }
      }
      if (j < 0) {
        chunks.push(cur);
        cur = [];
        len = 0;
        return;
      }
      const g = cur[j], mid = Math.round((g.s + g.e) / 2 / timestep) * timestep;
      chunks.push([...cur.slice(0, j), { s: g.s, e: mid, w: -1, cut: g.cut }]);
      cur = [{ s: mid, e: g.e, w: -1, cut: true }, ...cur.slice(j + 1)];
      len = cur.reduce((a, r) => a + r.e - r.s, 0);
    };
    for (const r of regs) {
      if (cur.length && len + (r.e - r.s) > maxLen + 1e-6) close();
      cur.push(r);
      len += r.e - r.s;
    }
    if (cur.length) chunks.push(cur);
    return chunks;
  }

  async function align(x, words, opts = {}) {
    const o = settings(opts);
    check(o.signal);
    const total = x.length / sr;
    const list = Array.isArray(words) ? words : [];
    const chunks = pack(regions(list, total, o.maxChunk), o.maxChunk)
      .map((regs) => {
        const a = Math.round(regs[0].s * sr), b = Math.min(x.length, Math.round(regs[regs.length - 1].e * sr));
        return { regs, offset: a, waveform: x.subarray(a, b) };
      })
      .filter((c) => {
        if (c.waveform.length < sr * timestep * 5) return false;
        if (c.regs.some((r) => r.w >= 0)) return true;
        // nothing but a gap between words: worth the models only when there is sound in it (-50 dB)
        for (let i = 0; i < c.waveform.length; i++) if (Math.abs(c.waveform[i]) > 0.003) return true;
        return false;
      });
    const tick = progress(chunks, o, opts.onProgress);
    const notes = [];
    for (const c of chunks) {
      const start = c.regs[0].s;
      const known = c.regs.map((r) => r.e - r.s);
      // the last region ends where the samples end (the sound may stop a little short of the last word's end)
      known[known.length - 1] = Math.max(timestep, c.waveform.length / sr - (c.regs[c.regs.length - 1].s - start));
      const found = await runChunk(c.waveform, known, o, tick(c));
      let k = 0;
      for (const n of found) {
        // every piece lies inside one region (its edges were known boundaries): the one holding its middle
        const mid = start + (n.s + n.e) / 2;
        while (k < c.regs.length - 1 && mid >= c.regs[k].e) k++;
        notes.push({ s: start + n.s, e: start + n.e, p: n.p, voiced: n.voiced, word: c.regs[k].w, slur: false, reg: c.regs[k] });
      }
    }
    if (typeof opts.onProgress === 'function') opts.onProgress(1);
    const out = tidy(notes);
    for (let i = 0; i < out.length; i++) {
      const n = out[i], r = n.reg, prev = out[i - 1], next = out[i + 1];
      // a region's first and last piece take the region's own edges (frame rounding moved them a little)
      // (the pieces tile every region, so these are the same edges)
      if (!prev || prev.reg !== r) n.s = r.s;
      if (!next || next.reg !== r) n.e = r.e;
    }
    // one made-up edge inside a long region may have split a note in two: the halves are joined again
    const joined = [];
    for (const n of out) {
      const p = joined[joined.length - 1];
      if (p && n.reg.cut && p.reg !== n.reg && p.word === n.word && p.voiced === n.voiced && Math.abs(p.e - n.s) < timestep / 2 && (!n.voiced || Math.abs(p.p - n.p) < 0.5)) {
        const dp = p.e - p.s, dn = n.e - n.s;
        p.p = (p.p * dp + n.p * dn) / (dp + dn);
        p.e = n.e;
        continue;
      }
      joined.push(n);
    }
    const sung = new Set();
    return joined.map((n) => {
      const slur = n.voiced && n.word >= 0 && sung.has(n.word);
      if (n.voiced && n.word >= 0) sung.add(n.word);
      return { s: n.s, e: n.e, p: n.p, voiced: n.voiced, word: n.word, slur };
    });
  }

  const devices = Object.fromEntries(FILES.map((f) => [f, S[f].device]));
  return {
    config, devices,
    device: ['encoder', 'segmenter', 'estimator'].every((f) => S[f].device === 'webgpu') ? 'webgpu' : 'wasm',
    samplerate: sr, timestep,
    extract, align,
    async dispose() {
      await Promise.all(Object.values(S).map((s) => s.release()));
    },
  };
}
