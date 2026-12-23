// (1.1.15) audioai: the pitch line of singing with RMVPE (the RVC project's weights, MIT; the ONNX export has the
// model's own mel front end inside), run with ONNX Runtime Web and decoded as models-dev/rmvpe/pitch_onnx.py does:
// 360 bins of 20 cents from 32.70 Hz, the salience-weighted mean of the 9 bins around the peak, voiced where the
// peak is above 0.35.
//
//   const rmvpe = await createRmvpe({ load, ortOpts? })      load('rmvpe.onnx') -> bytes or a URL
//   await rmvpe.pitch(x16k, { onProgress, signal, threshold?, window? })
//        -> { hop: 0.01, f0: Float32Array (Hz, 0 = unvoiced), conf: Float32Array (the peak salience, 0..1) }
//           x16k = mono Float32Array at 16000 Hz; value i belongs to the time i * 10 ms; x.length / 160 + 1 values.
//   rmvpe.device ('webgpu' | 'wasm'), await rmvpe.dispose()
//
// Long sound goes through in windows (30 s, each with one more second on both sides that is thrown away, so the
// joins have no seam): the model's memory grows with the length.

import { createSession } from './ort.js';

export const RMVPE_SR = 16000;
const HOP = 160, BINS = 360, WIDTH = 4;
const CENTS0 = 1997.3794084376191, CENTS_STEP = 20;
/** The export's own voicing threshold (lowest F0 frame error on PTDB-TUG; upstream's 0.03 calls noise voiced). */
export const RMVPE_THRESHOLD = 0.35;
const MARGIN = 100; // frames of overlap thrown away at each inner window edge (1 s)
const MIN_SAMPLES = 4096; // shorter sound is padded with silence (the front end mirrors 512 samples at the edges)

function abortError() {
  const e = new Error('Stopped.');
  e.name = 'AbortError';
  return e;
}

/** One frame's 360 saliences -> [cents, peak]. */
function decode(sal, o) {
  let k = 0, peak = sal[o];
  for (let i = 1; i < BINS; i++) {
    if (sal[o + i] > peak) {
      peak = sal[o + i];
      k = i;
    }
  }
  let sum = 0, weight = 0;
  for (let d = -WIDTH; d <= WIDTH; d++) {
    // at the ends the edge bin counts again, as in the Python (clipped indexes)
    const i = Math.min(BINS - 1, Math.max(0, k + d)), w = Math.max(0, sal[o + i]);
    sum += w * (CENTS0 + CENTS_STEP * i);
    weight += w;
  }
  return [sum / Math.max(weight, 1e-12), peak];
}

export async function createRmvpe({ load, ortOpts = {} } = {}) {
  if (typeof load !== 'function') throw new Error('createRmvpe: load(file) is needed');
  const s = await createSession(await load('rmvpe.onnx'), ortOpts);

  async function pitch(x, opts = {}) {
    const threshold = Number.isFinite(opts.threshold) ? opts.threshold : RMVPE_THRESHOLD;
    const frames = Math.floor(x.length / HOP) + 1;
    const f0 = new Float32Array(frames), conf = new Float32Array(frames);
    const win = Math.max(500, Math.round((Number(opts.window) || 30) * 100)); // frames kept per window
    for (let from = 0; from < frames; from += win) {
      if (opts.signal?.aborted) throw abortError();
      const to = Math.min(frames, from + win);
      // the window's sound, with the margin where there is sound for it (all on the 10 ms grid)
      const a = Math.max(0, from - MARGIN), b = Math.min(frames, to + MARGIN);
      const sa = a * HOP, sb = b >= frames ? x.length : b * HOP;
      let part = x.subarray(sa, sb);
      if (part.length < MIN_SAMPLES) {
        const padded = new Float32Array(MIN_SAMPLES);
        padded.set(part);
        part = padded;
      }
      const out = await s.run({ audio: ['float32', part, [1, part.length]] });
      const sal = out.salience.data, got = out.salience.dims[1];
      for (let i = from; i < to; i++) {
        const j = i - a;
        if (j >= got) break;
        const [cents, peak] = decode(sal, j * BINS);
        conf[i] = peak;
        f0[i] = peak > threshold ? 10 * Math.pow(2, cents / 1200) : 0;
      }
      if (typeof opts.onProgress === 'function') opts.onProgress(to / frames);
    }
    return { hop: HOP / RMVPE_SR, f0, conf };
  }

  return {
    device: s.device, samplerate: RMVPE_SR, pitch,
    async dispose() {
      await s.release();
    },
  };
}
