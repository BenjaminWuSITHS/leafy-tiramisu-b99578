// (1.1.10) websing: copied from Cantora src/synth/diffsinger/acoustic.js
// DiffSinger acoustic stage (render worker; no DOM): tokens + durations + f0 + variances + gender / velocity +
// speaker embedding -> mel [1, T, num_mel_bins]. Inputs are built from session.inputNames (OpenUtau's
// DiffSingerRenderer input set):
//   tokens i64[1,N], [languages i64[1,N]], durations i64[1,N], f0 f32[1,T] (Hz),
//   [energy|breathiness|voicing|tension f32[1,T]], [gender f32[1,T] in -1..1], [velocity f32[1,T]],
//   [spk_embed f32[1,T,H]], steps i64[1] | speedup i64[1], [depth f32|i64]
import { tokenize, languageIds, phoneFrames, cfg, toNum, smooth } from './frames.js';
import { runModel, samplingValues, pickOutput } from './inference.js';

/** Semitones of key shift per GEN unit (OpenUtau: GEN ±100 <-> ±12 semitones). */
export const GEN_SEMITONES = 0.12;

/**
 * Key shift in semitones per frame: -gen * 0.12 (positive GEN = deeper / more masculine) plus shft / 100
 * (Tone Shift cents: as if singing higher). When gen is 0 this is exactly the tone shift.
 * @param {Float32Array|null} gen   model frames, -100..100
 * @param {Float32Array|null} shft  model frames, cents
 */
export function keyShiftCurve(gen, shft, T) {
  const out = new Float32Array(T);
  for (let i = 0; i < T; i++) {
    const g = gen ? Number(gen[i]) || 0 : 0;
    const s = shft ? Number(shft[i]) || 0 : 0;
    out[i] = -g * GEN_SEMITONES + s / 100;
  }
  return out;
}

/** random_pitch_shifting range [min, max] (semitones) from the acoustic dsconfig; default [-5, 5]. */
export function keyShiftRange(config) {
  const aug = cfg(config, 'augmentation_args', null);
  const rps = aug ? cfg(aug, 'random_pitch_shifting', null) : null;
  const r = rps ? cfg(rps, 'range', null) : null;
  let lo = -5;
  let hi = 5;
  if (Array.isArray(r) && r.length >= 2) {
    lo = toNum(r[0], lo);
    hi = toNum(r[1], hi);
  }
  return [Math.min(lo, 0), Math.max(hi, 0)];
}

/**
 * DiffSinger 'gender' input from a key shift in semitones: positive shifts are divided by range max, negative
 * ones by |range min|, clipped to [-1, 1] (the model maps it back with the same range).
 */
export function genderFromKeyShift(ks, range = [-5, 5]) {
  const [lo, hi] = range;
  const out = new Float32Array(ks.length);
  for (let i = 0; i < ks.length; i++) {
    const v = ks[i];
    let g = 0;
    if (v > 0) g = hi > 0 ? v / hi : 0;
    else if (v < 0) g = lo < 0 ? v / -lo : 0;
    out[i] = g > 1 ? 1 : g < -1 ? -1 : g;
  }
  return out;
}

/**
 * Velocity (consonant speed) per frame from the notes' vel expression (0..200, 100 = 1.0):
 * 2 ** ((vel - 100) / 100) over each note's phones (OpenUtau VELC mapping); 1 elsewhere. `velc` (optional, model
 * frames, 0..200, 100 = unchanged) is OpenUtau's velocity curve expression, with the same mapping, multiplied in.
 */
export function velocityFrames(seq, notes, velc = null) {
  const T = seq.totalFrames;
  let out = new Float32Array(T).fill(1);
  const byIndex = new Map();
  for (const n of Array.isArray(notes) ? notes : []) {
    const v = Number(n?.vel);
    if (Number.isFinite(v) && v !== 100) byIndex.set(n.index, Math.pow(2, (Math.max(0, Math.min(200, v)) - 100) / 100));
  }
  if (byIndex.size) {
    for (const p of seq.phones) {
      if (!byIndex.has(p.noteIndex)) continue;
      const v = byIndex.get(p.noteIndex);
      for (let f = p.start; f < p.start + p.frames && f < T; f++) out[f] = v;
    }
    out = smooth(out, 2);
  }
  if (velc && velc.length) {
    for (let f = 0; f < T; f++) {
      const c = Number(velc[Math.min(f, velc.length - 1)]);
      if (Number.isFinite(c) && c !== 100) out[f] *= Math.pow(2, (Math.max(0, Math.min(200, c)) - 100) / 100);
    }
  }
  return out;
}

/**
 * Run the acoustic model on a phone sequence.
 * @param {object} env  { ort, warn? }
 * @param {object} m    { session, table, langs, config }
 * @param {object} seq  buildPhonemeSequence result (or a chunk of it)
 * @param {object} o    { f0: Float32Array(T) Hz, variances: { name: Float32Array(T) }, keyShift?: Float32Array(T),
 *                       velocity?: Float32Array(T), spkEmbed?: Float32Array(T*H), steps, depth, maxDepth }
 * @returns {Promise<{ mel: Float32Array, frames: number, bins: number }>}
 */
export async function runAcoustic(env, m, seq, o) {
  const T = seq.totalFrames;
  const { ids, unknown } = tokenize(seq.phones, m.table || new Map());
  if (unknown.length) {
    const list = [...new Set(unknown)].join(' ');
    if (unknown.length >= seq.phones.filter((p) => p.kind === 'vowel' || p.kind === 'consonant').length) {
      throw new Error(`None of the phonemes (${list}) are in this voicebank's phoneme list. Check the phrase language / dictionary.`);
    }
    env.warn?.(`Acoustic: phoneme(s) not in the voicebank's list were replaced by SP: ${list}`);
  }
  const N = ids.length;
  const values = {
    tokens: { type: 'int64', data: ids, dims: [1, N] },
    languages: { type: 'int64', data: languageIds(seq.phones, m.langs || new Map()), dims: [1, N] },
    durations: { type: 'int64', data: phoneFrames(seq), dims: [1, N] },
    f0: { type: 'float32', data: o.f0, dims: [1, T] },
  };
  for (const [name, arr] of Object.entries(o.variances || {})) {
    if (arr) values[name] = { type: 'float32', data: arr, dims: [1, T] };
  }
  const ks = o.keyShift || new Float32Array(T);
  values.gender = { type: 'float32', data: genderFromKeyShift(ks, keyShiftRange(m.config)), dims: [1, T] };
  values.key_shift = { type: 'float32', data: ks, dims: [1, T] };
  const vel = o.velocity || new Float32Array(T).fill(1);
  values.velocity = { type: 'float32', data: vel, dims: [1, T] };
  values.speed = values.velocity;
  if (o.spkEmbed) values.spk_embed = { type: 'float32', data: o.spkEmbed, dims: [1, T, o.spkEmbed.length / T] };
  Object.assign(values, samplingValues(m.session, { steps: o.steps, depth: o.depth, maxDepth: o.maxDepth }));
  const out = await runModel(env.ort, m.session, values, 'Acoustic model', env.run);
  const mel = pickOutput(out, ['mel']);
  if (!mel || !mel.data) throw new Error('Acoustic model returned no mel spectrogram.');
  const dims = mel.dims;
  const bins = dims.length >= 3 ? dims[dims.length - 1] : toNum(cfg(m.config, 'num_mel_bins'), 128);
  const frames = Math.floor(mel.data.length / bins);
  const data = mel.data instanceof Float32Array ? mel.data : Float32Array.from(mel.data, Number);
  return { mel: data, frames, bins };
}
