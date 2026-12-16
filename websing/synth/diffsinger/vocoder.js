// (1.1.10) websing: copied from Cantora src/synth/diffsinger/vocoder.js
// DiffSinger vocoder stage and audio post-processing (render worker; no DOM).
//
//   melBaseFactor(acousticBase, vocoderBase)     ln <-> log10 mel conversion (x 2.30259 / x 0.434294)
//   planChunks(T, maxFrames, scoreAt, context)    split long frame ranges at the best-scoring frames
//   activeRange(mel, T, bins, o)                  frames worth vocoding (leading / trailing silence skipped)
//   stitchFrames / stitchSamples                 overlap crossfade of chunk outputs
//   runVocoder(env, session, mel, f0, o)          (mel f32[1,T,bins], f0 f32[1,T] Hz) -> waveform f32[T*hop]
//   resample(x, fromSr, toSr)                     windowed-sinc resampler (only when the vocoder rate differs)
//   gainCurve(...) / applyGain(...)               dyn (dB) + vol (%) + note volume, per-sample smooth gain
//   finishAudio(x, sr)                            DC block, edge fades, NaN guard, safety ceiling (float headroom)
//   melLevelDelta(mel, wav, ...)                  vocoded level vs the level the mel implies (GPU output check)
import { runModel, pickOutput, CancelledError } from './inference.js';
import { cfg, EDITOR_FRAME_MS } from './frames.js';

const LN10 = Math.log(10);

/** Normalized mel base of a config: 'e' or '10' (missing key -> '10', OpenUtau's default). */
export function melBase(config) {
  const b = String(cfg(config, 'mel_base', '10') ?? '10').trim().toLowerCase();
  return b === 'e' || b === 'ln' ? 'e' : '10';
}

/** True when a config states its mel_base explicitly. */
export function hasMelBase(config) {
  const b = cfg(config, 'mel_base', null);
  return b !== null && b !== undefined && String(b).trim() !== '';
}

/**
 * Guess the log base of a mel spectrogram from its floor: DiffSinger clamps magnitudes at 1e-5, i.e.
 * ln -> -11.5, log10 -> -5. Every phrase has SP padding, so the floor is always reached.
 */
export function guessMelBase(mel) {
  let min = Infinity;
  for (let i = 0; i < mel.length; i++) if (mel[i] < min) min = mel[i];
  return min < -7.5 ? 'e' : '10';
}

/**
 * Mel bases for the conversion, with OpenUtau's defaults: a dsconfig.yaml / vocoder.yaml without mel_base
 * counts as '10'. Verified by re-analysing rendered audio against the acoustic mel on real banks: a log10
 * bank whose bundled vocoder.yaml has no mel_base, and a bank whose dsconfig has no mel_base paired with a
 * vocoder.yaml saying '10' (its mel floor looks like ln, but converting it breaks the audio, so the floor is
 * only reported as a hint: `floor`).
 */
export function resolveMelBases(acConfig, vocConfig, mel = null) {
  const ac = hasMelBase(acConfig) ? melBase(acConfig) : '10';
  const voc = hasMelBase(vocConfig) ? melBase(vocConfig) : '10';
  return { ac, voc, floor: mel ? guessMelBase(mel) : null };
}

/** Factor to convert acoustic mel (log base a) into the vocoder's log base. */
export function melBaseFactor(acousticBase, vocoderBase) {
  const a = acousticBase === '10' ? '10' : 'e';
  const v = vocoderBase === '10' ? '10' : 'e';
  if (a === v) return 1;
  // ln x = log10 x * ln 10 ;  log10 x = ln x / ln 10
  return a === '10' ? LN10 : 1 / LN10;
}

/**
 * Plan chunks over [0, T): every chunk keeps at most maxFrames frames; cuts go to the frame with the highest
 * score(f) in the second half of each window. Each chunk is computed over [start, end) = keep range extended
 * by `context` frames on both sides (clipped).
 * @returns {Array<{ start, end, keepStart, keepEnd }>}
 */
export function planChunks(T, maxFrames, scoreAt = null, context = 16) {
  if (!(T > maxFrames) || !(maxFrames > 2 * context + 4)) return [{ start: 0, end: T, keepStart: 0, keepEnd: T }];
  const cuts = [];
  let from = 0;
  while (T - from > maxFrames) {
    const lo = from + Math.floor(maxFrames * 0.5);
    const hi = Math.min(T - 1, from + maxFrames - context);
    let best = hi;
    if (scoreAt) {
      let bestScore = -Infinity;
      for (let f = lo; f <= hi; f++) {
        const s = scoreAt(f);
        if (s > bestScore || (s === bestScore && f > best)) {
          bestScore = s;
          best = f;
        }
      }
    }
    cuts.push(best);
    from = best;
  }
  const chunks = [];
  let keepStart = 0;
  for (let i = 0; i <= cuts.length; i++) {
    const keepEnd = i < cuts.length ? cuts[i] : T;
    chunks.push({
      start: Math.max(0, keepStart - (i > 0 ? context : 0)),
      end: Math.min(T, keepEnd + (i < cuts.length ? context : 0)),
      keepStart,
      keepEnd,
    });
    keepStart = keepEnd;
  }
  return chunks;
}

/** Crossfade weight of a chunk at absolute position x (linear ramps of `xf` centred on internal cut points). */
function chunkWeight(c, x, xf, total) {
  const half = xf / 2;
  let w = 1;
  if (c.keepStart > 0) {
    if (x < c.keepStart - half) return 0;
    if (x < c.keepStart + half) w = Math.min(w, (x - (c.keepStart - half)) / xf);
  }
  if (c.keepEnd < total) {
    if (x >= c.keepEnd + half) return 0;
    if (x >= c.keepEnd - half) w = Math.min(w, ((c.keepEnd + half) - x) / xf);
  }
  return w;
}

/**
 * Join per-chunk frame data ([frames x width] row-major, chunk i covering [chunks[i].start, chunks[i].end))
 * into one [T x width] array with crossfades of `xfFrames` frames at the cuts.
 */
export function stitchFrames(parts, chunks, T, width, xfFrames = 4) {
  if (parts.length === 1 && chunks[0].start === 0 && parts[0].length >= T * width) return parts[0].subarray(0, T * width);
  const out = new Float32Array(T * width);
  const wsum = new Float32Array(T);
  const xf = Math.max(1, xfFrames);
  for (let k = 0; k < chunks.length; k++) {
    const c = chunks[k];
    const p = parts[k];
    for (let f = c.start; f < c.end; f++) {
      const w = chunkWeight(c, f + 0.5, xf, T);
      if (!(w > 0)) continue;
      const src = (f - c.start) * width;
      if (src + width > p.length) break;
      const dst = f * width;
      for (let j = 0; j < width; j++) out[dst + j] += w * p[src + j];
      wsum[f] += w;
    }
  }
  for (let f = 0; f < T; f++) {
    const w = wsum[f];
    if (w > 0 && w !== 1) for (let j = 0; j < width; j++) out[f * width + j] /= w;
  }
  return out;
}

/**
 * Same as stitchFrames for audio: chunk boundaries are given in frames, audio has `hop` samples per frame.
 * offsets[k] (samples, optional) shifts where chunk k is read: absolute sample s takes part[s - start + offset].
 */
export function stitchSamples(parts, chunks, T, hop, xfFrames = 2, offsets = null) {
  const total = T * hop;
  if (parts.length === 1 && chunks[0].start === 0) {
    const p = parts[0];
    if (p.length === total) return p;
    const out = new Float32Array(total);
    out.set(p.subarray(0, Math.min(total, p.length)));
    return out;
  }
  const out = new Float32Array(total);
  const wsum = new Float32Array(total);
  const scaled = chunks.map((c) => ({ start: c.start * hop, end: c.end * hop, keepStart: c.keepStart * hop, keepEnd: c.keepEnd * hop }));
  const xf = Math.max(1, xfFrames * hop);
  for (let k = 0; k < scaled.length; k++) {
    const c = scaled[k];
    const p = parts[k];
    const off = offsets ? offsets[k] | 0 : 0;
    for (let s = c.start; s < c.end; s++) {
      const i = s - c.start + off;
      if (i < 0) continue;
      if (i >= p.length) break;
      const w = chunkWeight(c, s + 0.5, xf, total);
      if (!(w > 0)) continue;
      out[s] += w * p[i];
      wsum[s] += w;
    }
  }
  for (let s = 0; s < total; s++) if (wsum[s] > 0 && wsum[s] !== 1) out[s] /= wsum[s];
  return out;
}

/** Mean log-mel per frame (a loudness proxy for choosing quiet cut points). */
export function melLoudness(mel, T, bins) {
  const out = new Float32Array(T);
  for (let f = 0; f < T; f++) {
    let s = 0;
    const o = f * bins;
    for (let j = 0; j < bins; j++) s += mel[o + j];
    out[f] = s / bins;
  }
  return out;
}

/**
 * NSF vocoders build their harmonic source from the f0 phase accumulated since the start of their input, so a
 * chunk that starts later renders the same sound with a different source phase: against the previous chunk
 * it is (almost exactly) time-shifted by a fraction of a pitch period, and a plain crossfade would partially
 * cancel (measured: up to -8 dB for ~15 ms). Find that shift: the lag in [-maxLag, maxLag] samples that best
 * correlates chunk B with the already placed chunk A around the cut. Returns 0 in near-silence.
 * @param {(x:number)=>number} a  placed signal A at absolute sample x
 * @param {Float32Array} b        chunk B samples (index 0 = absolute sample bStart)
 */
export function bestLag(a, b, bStart, cut, maxLag = 700, win = 1024) {
  const x0 = cut - win;
  const x1 = cut + win;
  let ea = 0;
  for (let x = x0; x < x1; x++) ea += a(x) ** 2;
  if (!(ea / (x1 - x0) > 1e-8)) return 0;
  let best = -Infinity;
  let bestTau = 0;
  for (let tau = -maxLag; tau <= maxLag; tau++) {
    let xy = 0;
    let yy = 0;
    for (let x = x0; x < x1; x++) {
      const i = x - bStart + tau;
      const v = i >= 0 && i < b.length ? b[i] : 0;
      xy += a(x) * v;
      yy += v * v;
    }
    const r = xy / Math.sqrt(ea * yy + 1e-20);
    if (r > best) {
      best = r;
      bestTau = tau;
    }
  }
  return best > 0.3 ? bestTau : 0;
}

/**
 * Natural-log mel level under which a frame counts as silent for the vocoder. Measured on real banks (Alemon,
 * Kiritan, lang, Shisakune, Atena, Canary, Hoshino, Umidaji: NSF-HiFiGAN, PC-NSF-HiFiGAN, TGM-HiFiGAN,
 * TitaniaGAN), the vocoder's output level per frame follows its loudest mel bin: dBFS ~= 8.7 * max(ln mel) - 20,
 * so -5.75 is about -70 dBFS (the phrase pads and SP regions sit at -60 to -110 dBFS, sung frames at -10 to -40).
 */
export const QUIET_LN_MEL = -5.75;

/**
 * The frames [start, end) the vocoder has to render: the phrase minus its leading / trailing runs of silent
 * frames (loudest bin below `quiet`, in ln units; `base` is the mel's log base), keeping `margin` silent frames
 * of context on each side (covers the vocoder's receptive field and any consonant onset). Only frames in
 * [from, to) count as loud: the phrase's SP pad frames are cut from the output anyway, and acoustic models
 * often leave an edge artefact in them. Returns { start, end, trimmed } (start = end = 0 when all is silent).
 */
export function activeRange(mel, T, bins, { base = 'e', quiet = QUIET_LN_MEL, margin = 12, from = 0, to = T } = {}) {
  const thr = base === '10' ? quiet / LN10 : quiet;
  const lo = Math.max(0, Math.min(T, Math.floor(from)));
  const hi = Math.max(lo, Math.min(T, Math.ceil(to)));
  const loud = (f) => {
    const o = f * bins;
    for (let b = 0; b < bins; b++) if (mel[o + b] >= thr) return true;
    return false;
  };
  let a = lo;
  while (a < hi && !loud(a)) a++;
  if (a >= hi) return { start: 0, end: 0, trimmed: T };
  let b = hi;
  while (b > a && !loud(b - 1)) b--;
  const start = Math.max(0, a - margin);
  const end = Math.min(T, b + margin);
  return { start, end, trimmed: T - (end - start) };
}

/**
 * Run the vocoder over the whole mel, chunked for long phrases (cuts at the quietest frames). With `o.trim`
 * ({ base, quiet?, margin?, fade? }), leading / trailing silence (see activeRange) is not vocoded: those
 * samples are zero, and the rendered part fades in / out over `fade` frames inside the kept silent margin.
 * @param {object} env   { ort, isCancelled?(), progress?(v 0..1) }
 * @param {object} session
 * @param {Float32Array} mel  [T x bins], already in the vocoder's log base
 * @param {Float32Array} f0   [T] Hz
 * @param {{ T, bins, hop, sr?, maxFrames?, context?, trim?: object|false, info?: object }} o
 *   info (optional, filled in): { start, end, trimmed } frames actually vocoded
 * @returns {Promise<Float32Array>} T * hop samples at the vocoder rate
 */
export async function runVocoder(env, session, mel, f0, o) {
  const { T, bins, hop } = o;
  if (o.trim) {
    const r = activeRange(mel, T, bins, o.trim);
    if (o.info) Object.assign(o.info, r);
    if (r.trimmed > 0) {
      const out = new Float32Array(T * hop);
      const n = r.end - r.start;
      if (n <= 0) return out;
      const part = await runVocoder(env, session, mel.slice(r.start * bins, r.end * bins), f0.slice(r.start, r.end), { ...o, T: n, trim: false, info: null });
      out.set(part.subarray(0, n * hop), r.start * hop);
      const fade = Math.min(Math.floor((n * hop) / 2), Math.max(0, Math.round((o.trim.fade ?? 4) * hop)));
      for (let i = 0; i < fade; i++) {
        const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
        if (r.start > 0) out[r.start * hop + i] *= w;
        if (r.end < T) out[r.end * hop - 1 - i] *= w;
      }
      return out;
    }
  } else if (o.info) Object.assign(o.info, { start: 0, end: T, trimmed: 0 });
  const maxFrames = o.maxFrames || 1700;
  const context = o.context || 32;
  let score = null;
  if (T > maxFrames) {
    const loud = melLoudness(mel, T, bins);
    score = (f) => {
      let s = 0;
      for (let k = -2; k <= 2; k++) s += loud[Math.max(0, Math.min(T - 1, f + k))];
      return -s;
    };
  }
  const chunks = planChunks(T, maxFrames, score, context);
  const parts = [];
  for (let k = 0; k < chunks.length; k++) {
    if (env.isCancelled?.()) throw new CancelledError();
    const c = chunks[k];
    const n = c.end - c.start;
    const melPart = chunks.length === 1 ? mel : mel.slice(c.start * bins, c.end * bins);
    const f0Part = chunks.length === 1 ? f0 : f0.slice(c.start, c.end);
    const out = await runModel(env.ort, session, {
      mel: { type: 'float32', data: melPart, dims: [1, n, bins] },
      f0: { type: 'float32', data: f0Part, dims: [1, n] },
    }, 'Vocoder', env.run);
    const wav = pickOutput(out, ['waveform', 'wav', 'audio']);
    if (!wav || !wav.data) throw new Error('Vocoder returned no audio.');
    parts.push(wav.data instanceof Float32Array ? wav.data : Float32Array.from(wav.data, Number));
    env.progress?.((k + 1) / chunks.length);
  }
  // align each chunk's source phase to the previous (already placed) chunk at the cut
  const offsets = new Array(chunks.length).fill(0);
  const maxLag = Math.min(800, Math.max(0, context * hop - 2048));
  for (let k = 1; k < chunks.length && maxLag > 0; k++) {
    const prev = parts[k - 1];
    const pStart = chunks[k - 1].start * hop;
    const pOff = offsets[k - 1];
    const a = (x) => {
      const i = x - pStart + pOff;
      return i >= 0 && i < prev.length ? prev[i] : 0;
    };
    offsets[k] = bestLag(a, parts[k], chunks[k].start * hop, chunks[k].keepStart * hop, maxLag, 1024);
  }
  return stitchSamples(parts, chunks, T, hop, 2, offsets);
}

// ------------------------------------------------------------------ resampling

/** Windowed-sinc (Hann, 16 zero crossings) sample-rate conversion. Returns x when rates match. */
export function resample(x, fromSr, toSr) {
  if (!(fromSr > 0) || !(toSr > 0) || fromSr === toSr) return x;
  const ratio = toSr / fromSr;
  const n = Math.max(1, Math.round(x.length * ratio));
  const out = new Float32Array(n);
  const cutoff = Math.min(1, ratio); // low-pass when downsampling
  const zc = 16;
  const half = Math.ceil(zc / cutoff);
  for (let i = 0; i < n; i++) {
    const t = i / ratio;
    const c = Math.floor(t);
    let acc = 0;
    let wsum = 0;
    for (let k = c - half + 1; k <= c + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = (t - k) * cutoff;
      const s = d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * (t - k)) / (half + 1));
      const v = s * w;
      acc += x[k] * v;
      wsum += v;
    }
    out[i] = wsum !== 0 ? (acc / wsum) : 0;
  }
  return out;
}

// ------------------------------------------------------------------ gain + safety

/**
 * Linear gain per editor frame from dyn (dB, <= -96 = silence), vol (% , 100 = unity) and per-note volume
 * (PlanNote.vol %, applied over each note's phones with 20 ms ramps).
 * @param {{ dyn?: Float32Array, vol?: Float32Array }} curves  editor frames
 * @param {number} nFrames
 * @param {Array} notes      PlanNotes
 * @param {Array} segments   plan segments (ms)
 */
export function gainCurve(curves, nFrames, notes = null, segments = null, editorFrameMs = EDITOR_FRAME_MS) {
  const g = new Float32Array(nFrames).fill(1);
  const dyn = curves?.dyn;
  const vol = curves?.vol;
  let any = false;
  for (let i = 0; i < nFrames; i++) {
    let v = 1;
    if (dyn && dyn.length) {
      const d = Number(dyn[Math.min(i, dyn.length - 1)]);
      if (Number.isFinite(d) && d !== 0) v *= d <= -96 ? 0 : Math.pow(10, d / 20);
    }
    if (vol && vol.length) {
      const p = Number(vol[Math.min(i, vol.length - 1)]);
      if (Number.isFinite(p) && p !== 100) v *= Math.max(0, p) / 100;
    }
    if (v !== 1) any = true;
    g[i] = v;
  }
  // per-note volume
  if (Array.isArray(notes) && Array.isArray(segments)) {
    const nv = new Float32Array(nFrames).fill(1);
    let anyNote = false;
    for (const n of notes) {
      const p = Number(n?.vol);
      if (!Number.isFinite(p) || p === 100) continue;
      let a = Infinity;
      let b = -Infinity;
      for (const s of segments) {
        if (s && s.noteIndex === n.index && s.kind !== 'silence') {
          a = Math.min(a, Number(s.startMs));
          b = Math.max(b, Number(s.endMs));
        }
      }
      if (!(b > a)) {
        a = Number(n.startMs);
        b = Number(n.endMs);
      }
      if (!(b > a)) continue;
      const f0 = Math.max(0, Math.floor(a / editorFrameMs));
      const f1 = Math.min(nFrames, Math.ceil(b / editorFrameMs));
      for (let f = f0; f < f1; f++) nv[f] = Math.max(0, p) / 100;
      anyNote = true;
    }
    if (anyNote) {
      // 20 ms ramps
      const r = Math.max(1, Math.round(10 / editorFrameMs));
      const sm = new Float32Array(nFrames);
      for (let i = 0; i < nFrames; i++) {
        let s = 0;
        let c = 0;
        for (let k = -r; k <= r; k++) {
          const j = i + k;
          if (j < 0 || j >= nFrames) continue;
          s += nv[j];
          c++;
        }
        sm[i] = s / c;
      }
      for (let i = 0; i < nFrames; i++) g[i] *= sm[i];
      any = true;
    }
  }
  return any ? g : null;
}

/** Multiply samples by a per-editor-frame gain, interpolated linearly per sample (smooth). In place. */
export function applyGain(samples, sr, gain, editorFrameMs = EDITOR_FRAME_MS) {
  if (!gain || !gain.length) return samples;
  const spf = (sr * editorFrameMs) / 1000;
  const n = gain.length;
  for (let i = 0; i < samples.length; i++) {
    const x = i / spf;
    let g;
    if (x <= 0) g = gain[0];
    else if (x >= n - 1) g = gain[n - 1];
    else {
      const k = Math.floor(x);
      g = gain[k] + (gain[k + 1] - gain[k]) * (x - k);
    }
    samples[i] *= g;
  }
  return samples;
}

/**
 * Shared engine output contract (docs/ARCHITECTURE.md "Output level", same as the UTAU backend):
 * phrases are Float32 and may go above full scale; peak control is the master limiter's job. Only NaN / Infinity
 * are removed, and a soft ceiling that leaves everything below SAFE_KNEE (+6 dBFS) untouched approaches (never
 * reaches) SAFE_CEILING (about +12 dBFS) to bound runaway gain stacks.
 */
export const SAFE_KNEE = 2.0;
export const SAFE_ROOM = 1.98;
/** Upper bound of DiffSinger phrase samples (|x| < SAFE_CEILING, about +12 dBFS). */
export const SAFE_CEILING = SAFE_KNEE + SAFE_ROOM;

/** NaN / Inf -> 0 and the soft ceiling (see SAFE_CEILING). In place. */
export function safetyCeiling(out, knee = SAFE_KNEE, room = SAFE_ROOM) {
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (v >= -knee && v <= knee) continue;
    if (!Number.isFinite(v)) {
      out[i] = 0;
      continue;
    }
    const a = v < 0 ? -v : v;
    const y = knee + room * Math.tanh((a - knee) / room);
    out[i] = v < 0 ? -y : y;
  }
  return out;
}

/**
 * Level check of vocoder output against the mel it was given: for the frames in [from, to) whose loudest bin is
 * in (`minLn`, `maxLn`] (natural-log units), the median of (frame RMS in dBFS - (MEL_LEVEL_SLOPE * max ln mel +
 * MEL_LEVEL_OFFSET)). A working vocoder sits near 0 dB (the relation behind QUIET_LN_MEL); a broken one (wrong
 * kernels, a GPU bug) is far off. Returns { frames, deltaDb } (deltaDb NaN with fewer than 4 loud frames).
 * @param {Float32Array} mel  [T x bins] in log base `base` ('e' | '10')
 * @param {Float32Array} wav  T * hop samples (the vocoder output, before any gain)
 */
export function melLevelDelta(mel, wav, T, bins, hop, { base = 'e', minLn = -3.5, maxLn = 4, from = 0, to = T } = {}) {
  const k = base === '10' ? LN10 : 1;
  const d = [];
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(T, Math.ceil(to));
  for (let f = a; f < b; f++) {
    let mx = -Infinity;
    const o = f * bins;
    for (let j = 0; j < bins; j++) if (mel[o + j] > mx) mx = mel[o + j];
    mx *= k;
    if (!(mx > minLn) || mx > maxLn) continue; // (a real log-mel peak stays below ~2.5)
    let s = 0;
    const s0 = f * hop;
    const s1 = Math.min(wav.length, s0 + hop);
    if (s1 <= s0) continue;
    for (let i = s0; i < s1; i++) s += wav[i] * wav[i];
    const db = 10 * Math.log10(s / (s1 - s0) + 1e-20);
    d.push(db - (MEL_LEVEL_SLOPE * mx + MEL_LEVEL_OFFSET));
  }
  if (d.length < 4) return { frames: d.length, deltaDb: NaN };
  d.sort((x, y) => x - y);
  return { frames: d.length, deltaDb: d[d.length >> 1] };
}

/** dBFS per ln-mel unit of a frame's loudest bin, and the offset (see QUIET_LN_MEL). */
export const MEL_LEVEL_SLOPE = 8.7;
export const MEL_LEVEL_OFFSET = -20;

/**
 * Final processing: NaN/Inf -> 0, DC blocker (~10 Hz), 4 ms fade in / out, and the safety ceiling (float headroom
 * up to about +12 dBFS, no per-phrase limiting; see SAFE_CEILING). In place; returns samples.
 */
export function finishAudio(samples, sr = 44100) {
  const n = samples.length;
  if (!n) return samples;
  // NaN guard
  for (let i = 0; i < n; i++) if (!Number.isFinite(samples[i])) samples[i] = 0;
  // DC blocker y[n] = x[n] - x[n-1] + R y[n-1]
  const R = 1 - (2 * Math.PI * 10) / sr;
  let x1 = samples[0];
  let y1 = 0;
  for (let i = 0; i < n; i++) {
    const x = samples[i];
    const y = x - x1 + R * y1;
    x1 = x;
    y1 = y;
    samples[i] = y;
  }
  // edge fades
  const fade = Math.min(Math.floor(n / 2), Math.round(sr * 0.004));
  for (let i = 0; i < fade; i++) {
    const w = i / fade;
    samples[i] *= w;
    samples[n - 1 - i] *= w;
  }
  return safetyCeiling(samples);
}

/** Peak and RMS of a buffer (diagnostics / tests). */
export function audioStats(samples) {
  let peak = 0;
  let sum = 0;
  let finite = true;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (!Number.isFinite(v)) finite = false;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sum += v * v;
  }
  return { peak, rms: samples.length ? Math.sqrt(sum / samples.length) : 0, finite };
}
