// (1.1.15) audioai: the sound preparation the AI models need, in plain JavaScript (page, worker and Node).
//
//   mixdown(channels) -> Float32Array            mono: the mean of the channels (one channel: itself)
//   resample(x, from, to, { zeros? }) -> Float32Array
//                                                 band-limited (Kaiser-windowed sinc, polyphase): GAME wants 44100 Hz,
//                                                 RMVPE and Whisper 16000 Hz. Same rate: x itself.
//   slice(x, sr, opts?) -> [{ offset, waveform }] GAME's slicer (inference/slicer2.py, the same cuts): the sound cut at
//                                                 its silences; offset in samples, waveform a view into x
//   splitLong(chunks, sr, maxSeconds?) -> chunks  chunks longer than maxSeconds cut again at their quietest point
//   rmsFrames(x, win, hop) -> Float32Array        the slicer's loudness curve (librosa's rms, zero-padded, centered)

/** Mono mixdown: the mean of the channels. One Float32Array (already mono) comes back as it is. */
export function mixdown(channels) {
  if (channels instanceof Float32Array) return channels;
  const list = Array.from(channels || []);
  if (!list.length) return new Float32Array(0);
  if (list.length === 1) return list[0] instanceof Float32Array ? list[0] : Float32Array.from(list[0]);
  let n = 0;
  for (const c of list) n = Math.max(n, c.length);
  const out = new Float32Array(n), g = 1 / list.length;
  for (const c of list) for (let i = 0; i < c.length; i++) out[i] += c[i] * g;
  return out;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Modified Bessel function I0 (the Kaiser window). */
function bessel0(x) {
  let sum = 1, term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 60; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

// Kaiser beta 8.6 = stop band about -87 dB; ROLLOFF puts the cut-off so the stop band starts at the lower
// Nyquist frequency with the default 32 zero crossings a side (pass band flat to about 0.83 of it).
const BETA = 8.6;
const MAX_PHASES = 2048;
const tables = new Map();

/** The filter bank for one rate pair: P phases of 2H taps (each phase sums to 1, so the level is kept). */
function filterBank(L, M, zeros) {
  const key = L + '/' + M + '/' + zeros;
  let t = tables.get(key);
  if (t) return t;
  const fc = Math.min(1, L / M); // of the input's Nyquist
  const H = Math.ceil(zeros / fc);
  // half the transition band (in units of the lower Nyquist), from Kaiser's formula for 2 * zeros lobes
  const half = (BETA / 0.1102 + 8.7 - 7.95) / (2.285 * 2 * zeros * Math.PI) / 2;
  const cut = fc * Math.max(0.5, 1 - half);
  const exact = L <= MAX_PHASES;
  const P = exact ? L : MAX_PHASES;
  const rows = exact ? P : P + 1; // a last row (phase 1) to interpolate towards
  const taps = 2 * H;
  const h = new Float32Array(rows * taps);
  const i0b = bessel0(BETA);
  for (let p = 0; p < rows; p++) {
    const phase = p / P;
    let sum = 0;
    const row = new Float64Array(taps);
    for (let k = 0; k < taps; k++) {
      const d = k - H + 1 - phase; // distance from the output's position, in input samples
      const w = Math.abs(d) >= H ? 0 : bessel0(BETA * Math.sqrt(1 - (d / H) * (d / H))) / i0b;
      const a = Math.PI * cut * d;
      row[k] = (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * w;
      sum += row[k];
    }
    for (let k = 0; k < taps; k++) h[p * taps + k] = row[k] / sum;
  }
  t = { h, H, taps, P, exact };
  if (tables.size > 8) tables.clear();
  tables.set(key, t);
  return t;
}

/**
 * Resample mono PCM. Everything above the lower of the two Nyquist frequencies is filtered away first, so
 * nothing folds back (aliasing); a tone keeps its frequency and its level.
 */
export function resample(x, from, to, opts = {}) {
  from = Math.round(from);
  to = Math.round(to);
  if (!(from > 0) || !(to > 0)) throw new Error('resample: bad sample rate');
  if (from === to || !x.length) return x;
  const g = gcd(from, to), L = to / g, M = from / g;
  const { h, H, taps, P, exact } = filterBank(L, M, Math.max(4, opts.zeros | 0 || 32));
  const N = x.length, out = new Float32Array(Math.ceil((N * L) / M));
  let base = 0, pos = 0; // output n sits at input base + pos / L
  for (let n = 0; n < out.length; n++) {
    const first = base - H + 1;
    let acc = 0;
    if (exact) {
      let o = pos * taps;
      if (first >= 0 && first + taps <= N) {
        let i = first;
        const end = first + taps - 3;
        for (; i < end; i += 4, o += 4) acc += x[i] * h[o] + x[i + 1] * h[o + 1] + x[i + 2] * h[o + 2] + x[i + 3] * h[o + 3];
        for (; i < first + taps; i++, o++) acc += x[i] * h[o];
      } else {
        for (let k = 0; k < taps; k++) {
          const i = first + k;
          if (i >= 0 && i < N) acc += x[i] * h[o + k];
        }
      }
    } else {
      // a rate pair with too many phases for a table: the two nearest phases, mixed
      const f = (pos / L) * P, p = Math.floor(f), mix = f - p, o = p * taps;
      for (let k = 0; k < taps; k++) {
        const i = first + k;
        if (i >= 0 && i < N) acc += x[i] * (h[o + k] + (h[o + taps + k] - h[o + k]) * mix);
      }
    }
    out[n] = acc;
    pos += M;
    if (pos >= L) {
      const step = Math.floor(pos / L);
      base += step;
      pos -= step * L;
    }
  }
  return out;
}

/** Python's round(): halves go to the even neighbor (the slicer's frame counts come out the same). */
function pyRound(v) {
  const f = Math.floor(v), d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** librosa's rms as the slicer calls it: zero padding of win/2 on both sides, one value every hop samples. */
export function rmsFrames(x, win, hop) {
  const pad = Math.floor(win / 2), n = x.length;
  const total = n + 2 * pad;
  if (total < win) return new Float32Array(0);
  const count = 1 + Math.floor((total - win) / hop);
  const sq = new Float64Array(n + 1); // running sum of squares
  for (let i = 0; i < n; i++) sq[i + 1] = sq[i] + x[i] * x[i];
  const out = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    const a = Math.max(0, Math.min(n, f * hop - pad)), b = Math.max(0, Math.min(n, f * hop - pad + win));
    out[f] = Math.sqrt(Math.max(0, sq[b] - sq[a]) / win);
  }
  return out;
}

/** Index of the smallest value of a[from .. to) (the first one, as numpy's argmin). */
function argmin(a, from, to) {
  from = Math.max(0, from);
  to = Math.min(a.length, to);
  let best = from;
  for (let i = from + 1; i < to; i++) if (a[i] < a[best]) best = i;
  return best;
}

/** GAME's own slicer settings (infer.py). */
export const SLICE_DEFAULTS = Object.freeze({ threshold: -40, minLength: 1000, minInterval: 200, hopSize: 20, maxSilKept: 100 });

/**
 * Cut mono sound at its silences, as GAME's Slicer does (inference/slicer2.py, line by line): threshold in dB,
 * minLength / minInterval / hopSize / maxSilKept in milliseconds. offset is in samples.
 */
export function slice(x, sr, opts = {}) {
  const o = { ...SLICE_DEFAULTS, ...opts };
  if (!(o.minLength >= o.minInterval && o.minInterval >= o.hopSize)) throw new Error('slice: minLength >= minInterval >= hopSize must hold');
  if (!(o.maxSilKept >= o.hopSize)) throw new Error('slice: maxSilKept >= hopSize must hold');
  const minIntervalSamples = (sr * o.minInterval) / 1000;
  const threshold = Math.pow(10, o.threshold / 20);
  const hop = pyRound((sr * o.hopSize) / 1000);
  const win = Math.min(pyRound(minIntervalSamples), 4 * hop);
  const minLength = pyRound((sr * o.minLength) / 1000 / hop);
  const minInterval = pyRound(minIntervalSamples / hop);
  const maxSilKept = pyRound((sr * o.maxSilKept) / 1000 / hop);
  const whole = [{ offset: 0, waveform: x }];
  if (Math.floor((x.length + hop - 1) / hop) <= minLength) return whole;
  const rms = rmsFrames(x, win, hop);
  const tags = [];
  let silenceStart = -1, clipStart = 0;
  for (let i = 0; i < rms.length; i++) {
    if (rms[i] < threshold) {
      if (silenceStart < 0) silenceStart = i;
      continue;
    }
    if (silenceStart < 0) continue;
    const leading = silenceStart === 0 && i > maxSilKept;
    const middle = i - silenceStart >= minInterval && i - clipStart >= minLength;
    if (!leading && !middle) {
      silenceStart = -1;
      continue;
    }
    if (i - silenceStart <= maxSilKept) {
      const pos = argmin(rms, silenceStart, i + 1);
      tags.push(silenceStart === 0 ? [0, pos] : [pos, pos]);
      clipStart = pos;
    } else if (i - silenceStart <= maxSilKept * 2) {
      const pos = argmin(rms, i - maxSilKept, silenceStart + maxSilKept + 1);
      const posL = argmin(rms, silenceStart, silenceStart + maxSilKept + 1);
      const posR = argmin(rms, i - maxSilKept, i + 1);
      if (silenceStart === 0) {
        tags.push([0, posR]);
        clipStart = posR;
      } else {
        tags.push([Math.min(posL, pos), Math.max(posR, pos)]);
        clipStart = Math.max(posR, pos);
      }
    } else {
      const posL = argmin(rms, silenceStart, silenceStart + maxSilKept + 1);
      const posR = argmin(rms, i - maxSilKept, i + 1);
      tags.push(silenceStart === 0 ? [0, posR] : [posL, posR]);
      clipStart = posR;
    }
    silenceStart = -1;
  }
  const total = rms.length;
  if (silenceStart >= 0 && total - silenceStart >= minInterval) {
    const end = Math.min(total, silenceStart + maxSilKept);
    tags.push([argmin(rms, silenceStart, end + 1), total + 1]);
  }
  if (!tags.length) return whole;
  const chunks = [];
  const cut = (begin, end) => {
    const a = begin * hop, b = Math.min(x.length, end * hop);
    if (b > a) chunks.push({ offset: a, waveform: x.subarray(a, b) });
  };
  if (tags[0][0] > 0) cut(0, tags[0][0]);
  for (let i = 0; i < tags.length - 1; i++) cut(tags[i][1], tags[i + 1][0]);
  if (tags[tags.length - 1][1] < total) cut(tags[tags.length - 1][1], total);
  return chunks;
}

/**
 * Chunks longer than maxSeconds (singing without a breath, or with a backing track) are cut again at the
 * quietest place near equal parts, so every piece fits: the models' memory and time grow with the length.
 */
export function splitLong(chunks, sr, maxSeconds = 30) {
  const max = Math.max(1, Math.round(maxSeconds * sr));
  const hop = Math.max(1, Math.round(sr * 0.02));
  const out = [];
  const add = (c) => {
    const n = c.waveform.length;
    if (n <= max) return void out.push(c);
    // enough pieces of equal length (0.8 of the limit at most), each cut moved to the quietest place within an
    // eighth of a piece of it: no piece can come out longer than the limit
    const pieces = Math.ceil(n / (max * 0.8)), each = n / pieces;
    const rms = rmsFrames(c.waveform, hop * 2, hop);
    let from = 0;
    for (let k = 1; k <= pieces; k++) {
      let to = n;
      if (k < pieces) {
        const center = k * each, reach = each / 8;
        to = argmin(rms, Math.floor((center - reach) / hop), Math.ceil((center + reach) / hop)) * hop;
        to = Math.max(from + hop, Math.min(n, to));
      }
      if (to > from) out.push({ offset: c.offset + from, waveform: c.waveform.subarray(from, to) });
      from = to;
    }
  };
  for (const c of chunks) add(c);
  return out;
}
