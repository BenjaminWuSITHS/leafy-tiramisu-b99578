// (1.1.10) websing: copied from Cantora src/synth/diffsinger/variance.js
// DiffSinger pitch and variance stages (render worker; no DOM). Mirrors OpenUtau's DsPitch / DsVariance:
//
//   linguistic encoder (tokens, ph_dur | word_div + word_dur, [languages]) -> encoder_out
//   pitch.onnx    (encoder_out, ph_dur, note_midi, [note_rest], note_dur, [note_glide], pitch, retake, [expr],
//                  [spk_embed], steps | speedup [+ depth]) -> pitch_pred (MIDI per frame)
//   variance.onnx (encoder_out, ph_dur, pitch, energy/breathiness/voicing/tension (zeros = predict),
//                  retake [1, T, nVar], [spk_embed], steps | speedup) -> <name>_pred
//
// plus the user-curve offsets applied to the predicted variances before the acoustic model.
import {
  tokenize, languageIds, wordDivDur, phoneFrames, phonesToFrames, smooth,
} from './frames.js';
import { runModel, samplingValues, pickOutput, hasInput } from './inference.js';

export const VARIANCE_NAMES = ['energy', 'breathiness', 'voicing', 'tension'];

/** Clamp ranges the acoustic model was trained on (dB for the first three). */
export const VARIANCE_RANGES = {
  energy: [-96, 0],
  breathiness: [-96, 0],
  voicing: [-96, 0],
  tension: [-10, 10],
};

/** Scaling of the editor curves onto the variances (OpenUtau: BRE / ENE ±100 -> ±12 dB, TENC ±100 -> ±5). */
export const CURVE_SCALE = {
  bre: 0.12,       // dB per breathiness unit
  tenc: 0.05,      // tension units per tension unit
  ene: 0.12,       // dB per energy unit (OpenUtau "ene" curve expression, -100..100)
  dynToEnergy: 0.25, // share of the loudness curve (dB) that also shapes the energy (timbre); the rest is gain
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Apply the editor curves (already on model frames, natural units) to predicted variances, in place on copies.
 *   breathiness += bre * 0.12 dB          (bre -100..100)
 *   voicing     += 20*log10(voic / 100)   (voic 0..100 %, 100 = unchanged, 0 = fully unvoiced)
 *   tension     += tenc * 0.05            (tenc -100..100)
 *   energy      += dyn * 0.25             (dyn dB; the full dyn is also applied as output gain)
 *               +  ene * 0.12 dB          (ene -100..100, OpenUtau's energy curve expression)
 * then clamp to VARIANCE_RANGES. Missing curves leave the prediction unchanged.
 * @param {{energy?, breathiness?, voicing?, tension?}} pred  Float32Array(T) each
 * @param {{bre?, voic?, tenc?, dyn?, ene?}} curves           Float32Array(T) each (model frames)
 */
export function applyVarianceOffsets(pred, curves = {}, scale = CURVE_SCALE) {
  const out = {};
  for (const name of VARIANCE_NAMES) {
    const src = pred?.[name];
    if (!src) continue;
    const a = Float32Array.from(src);
    const [lo, hi] = VARIANCE_RANGES[name];
    const T = a.length;
    for (let i = 0; i < T; i++) {
      let v = a[i];
      if (!Number.isFinite(v)) v = name === 'tension' ? 0 : lo;
      if (name === 'breathiness' && curves.bre) v += (curves.bre[i] || 0) * scale.bre;
      else if (name === 'tension' && curves.tenc) v += (curves.tenc[i] || 0) * scale.tenc;
      else if (name === 'energy' && (curves.dyn || curves.ene)) {
        if (curves.dyn) v += (curves.dyn[i] || 0) * scale.dynToEnergy;
        if (curves.ene) v += (curves.ene[i] || 0) * (scale.ene ?? 0.12);
      } else if (name === 'voicing' && curves.voic) {
        const pct = curves.voic[i];
        if (Number.isFinite(pct) && pct < 100) v += 20 * Math.log10(Math.max(1e-5, pct / 100));
      }
      a[i] = clamp(v, lo, hi);
    }
    out[name] = a;
  }
  return out;
}

/**
 * Fallback variances when the bank has no variance model (or it failed): plausible constant levels for
 * voiced phonemes, quieter on consonants, floor on silence; smoothed.
 */
export function defaultVariances(seq, names = VARIANCE_NAMES) {
  const table = {
    // levels measured on a real variance model's predictions (vowel medians, consonants / silence lower)
    energy: { vowel: -18, consonant: -28, breath: -40, silence: -80 },
    breathiness: { vowel: -55, consonant: -48, breath: -38, silence: -80 },
    voicing: { vowel: -24, consonant: -40, breath: -70, silence: -88 },
    tension: { vowel: 1.5, consonant: 0, breath: -0.5, silence: -0.5 },
  };
  const out = {};
  for (const name of names) {
    const t = table[name];
    if (!t) continue;
    out[name] = smooth(phonesToFrames(seq, (p) => t[p.kind] ?? t.vowel), 2);
  }
  return out;
}

/**
 * Run a linguistic encoder for the pitch / variance predictors.
 * @param {object} env   { ort }
 * @param {object} m     { linguistic: session, table, langs }
 */
export async function runLinguistic(env, m, seq, label) {
  const { ids, unknown } = tokenize(seq.phones, m.table || new Map());
  if (unknown.length && env.warn) env.warn(`${label}: phoneme(s) not in the model's list, using SP: ${[...new Set(unknown)].join(' ')}`);
  const N = ids.length;
  const values = {
    tokens: { type: 'int64', data: ids, dims: [1, N] },
    ph_dur: { type: 'int64', data: phoneFrames(seq), dims: [1, N] },
    languages: { type: 'int64', data: languageIds(seq.phones, m.langs || new Map()), dims: [1, N] },
  };
  if (hasInput(m.linguistic, 'word_div') || hasInput(m.linguistic, 'word_dur')) {
    const { wordDiv, wordDur } = wordDivDur(seq.phones);
    values.word_div = { type: 'int64', data: wordDiv, dims: [1, wordDiv.length] };
    values.word_dur = { type: 'int64', data: wordDur, dims: [1, wordDur.length] };
  }
  const out = await runModel(env.ort, m.linguistic, values, `${label} linguistic encoder`, env.run);
  return { out, ids, values };
}

function encoderValues(ling) {
  const values = {};
  for (const [name, o] of Object.entries(ling.out)) values[name] = { type: o.type === 'bool' ? 'bool' : 'float32', data: o.data, dims: o.dims };
  values.ph_dur = ling.values.ph_dur;
  values.tokens = ling.values.tokens;
  values.languages = ling.values.languages;
  return values;
}

function frameArray(o, T, label) {
  if (!o || !o.data) throw new Error(`${label}: the model returned no output.`);
  const d = o.data;
  const out = new Float32Array(T);
  const n = Math.min(T, d.length);
  for (let i = 0; i < n; i++) out[i] = Number(d[i]);
  for (let i = n; i < T; i++) out[i] = n ? out[n - 1] : 0;
  return out;
}

/**
 * Predict the pitch (MIDI per model frame).
 * @param {object} env  { ort, warn? }
 * @param {object} m    { linguistic, predictor, table, langs, config }
 * @param {object} seq  buildPhonemeSequence result
 * @param {object} noteSeq  buildNoteSequence result
 * @param {object} o    { steps, depth, maxDepth, expr (0..1), exprCurve?: Float32Array(T) (0..1 per frame, times expr),
 *                       initPitch: Float32Array(T), spkEmbed?: Float32Array(T*H), hidden }
 * @returns {Promise<Float32Array>} MIDI per frame; `.invalid` = frames the model returned out of range (replaced
 *   by initPitch), a plausibility signal for GPU outputs
 */
export async function predictPitch(env, m, seq, noteSeq, o = {}) {
  const T = seq.totalFrames;
  const ling = await runLinguistic(env, m, seq, 'Pitch');
  const M = noteSeq.midi.length;
  const values = encoderValues(ling);
  values.note_midi = { type: 'float32', data: noteSeq.midi, dims: [1, M] };
  values.note_rest = { type: 'bool', data: noteSeq.rest, dims: [1, M] };
  values.note_dur = { type: 'int64', data: noteSeq.dur, dims: [1, M] };
  values.note_glide = { type: 'int64', data: noteSeq.glide || new Array(M).fill(0), dims: [1, M] };
  values.pitch = { type: 'float32', data: o.initPitch || new Float32Array(T).fill(60), dims: [1, T] };
  values.retake = { type: 'bool', data: new Uint8Array(T).fill(1), dims: [1, T] };
  const expr = Number.isFinite(o.expr) ? clamp(o.expr, 0, 1) : 1;
  const exprData = new Float32Array(T).fill(expr);
  if (o.exprCurve && o.exprCurve.length) {
    for (let i = 0; i < T; i++) {
      const c = Number(o.exprCurve[Math.min(i, o.exprCurve.length - 1)]);
      exprData[i] = clamp(expr * (Number.isFinite(c) ? c : 1), 0, 1);
    }
  }
  values.expr = { type: 'float32', data: exprData, dims: [1, T] };
  if (o.spkEmbed) values.spk_embed = { type: 'float32', data: o.spkEmbed, dims: [1, T, o.spkEmbed.length / T] };
  Object.assign(values, samplingValues(m.predictor, { steps: o.steps, depth: o.depth, maxDepth: o.maxDepth }));
  const out = await runModel(env.ort, m.predictor, values, 'Pitch model', env.run);
  const pred = frameArray(pickOutput(out, ['pitch_pred', 'pitch']), T, 'Pitch model');
  let invalid = 0;
  for (let i = 0; i < T; i++) {
    if (!Number.isFinite(pred[i]) || pred[i] < 0 || pred[i] > 140) {
      pred[i] = values.pitch.data[i];
      invalid++;
    }
  }
  pred.invalid = invalid;
  return pred;
}

/**
 * Predict variances. Only the variances the variance model declares as inputs are predicted; returns
 * { energy?, breathiness?, voicing?, tension? } (Float32Array(T) each).
 * @param {object} o  { steps, depth, maxDepth, spkEmbed? }
 */
export async function predictVariances(env, m, seq, pitchMidi, o = {}) {
  const T = seq.totalFrames;
  const ling = await runLinguistic(env, m, seq, 'Variance');
  const values = encoderValues(ling);
  const names = VARIANCE_NAMES.filter((n) => hasInput(m.predictor, n));
  values.pitch = { type: 'float32', data: pitchMidi, dims: [1, T] };
  for (const n of names) values[n] = { type: 'float32', data: new Float32Array(T), dims: [1, T] };
  const nVar = Math.max(1, names.length);
  values.retake = { type: 'bool', data: new Uint8Array(T * nVar).fill(1), dims: [1, T, nVar] };
  if (o.spkEmbed) values.spk_embed = { type: 'float32', data: o.spkEmbed, dims: [1, T, o.spkEmbed.length / T] };
  Object.assign(values, samplingValues(m.predictor, { steps: o.steps, depth: o.depth, maxDepth: o.maxDepth }));
  const out = await runModel(env.ort, m.predictor, values, 'Variance model', env.run);
  const res = {};
  for (const n of names) {
    const o2 = out[`${n}_pred`] || out[n];
    if (o2) res[n] = frameArray(o2, T, 'Variance model');
  }
  return res;
}
