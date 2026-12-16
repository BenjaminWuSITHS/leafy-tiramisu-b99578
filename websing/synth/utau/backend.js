// (1.1.10) websing: copied from Cantora src/synth/utau/backend.js
// UTAU engine backend (render worker; no DOM). For every alias segment: load the sample (bankfs.loadSample),
// analyse it once (YIN + pitch marks, cached), resample it with TD-PSOLA to the segment length following the
// phrase F0 curve, apply flags / curves, envelope it and overlap-add it into the phrase (wavtool).
//
//   backend.render(req) -> Promise<Float32Array>     (req per docs/ARCHITECTURE.md "Synthesis pipeline")
//   renderUtau(req, { loadSample }) -> same, with an injectable sample loader (tests)
//
// A missing alias or an unreadable sample only silences that segment; when NO sample of a phrase could be read
// the render fails with a readable error (damaged / incompletely extracted voicebank) instead of silence.

import { getAnalysis, averageF0, flatAnalysis, clearAnalysisCache } from './pitchmarks.js';
import {
  resampleSegment, parseFlags, lowpassFlag, normalizePeak, applyVoiceEffects, makeRng, pitchAmplitude, consonantFlags, brightnessFlag,
} from './resampler.js';
import { applyEnvelope, mixInto, finishPhrase, utauEnvelopeToPoints, defaultEnvelope } from './wavtool.js';

/** Synthesis time (ms) between cooperative yields (ctx.checkpoint), so a cancelled job stops promptly. */
const YIELD_MS = 30;
const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

/**
 * Resampler parameters from a parsed flag map (track flags merged with the segment's expression flags).
 * @param {Map<string, number|null>} flags
 */
export function flagParams(flags) {
  const fv = (k, d) => (flags.has(k) && flags.get(k) != null ? flags.get(k) : d);
  return {
    g: fv('g', 0),
    // B: 50 = neutral, above adds breath noise
    B: flags.has('B') ? Math.max(0, (fv('B', 50) - 50) / 50) : 0,
    H: fv('H', 0),
    P: fv('P', 86),
    tRatio: Math.pow(2, fv('t', 0) / 1200), // cents
    Mt: fv('Mt', 0) / 100,
    Mb: Math.max(0, fv('Mb', 0)) / 100,
    Mv: Math.max(0, Math.min(100, fv('Mv', 100))) / 100,
    // A: amplitude follows pitch fluctuation (tn_fnds / moresampler, -100..100)
    A: flags.has('A') ? Math.max(-100, Math.min(100, fv('A', 0))) / 100 : 0,
    // Me: loop the stretch region (moresampler); e: plain stretch (tn_fnds) = the default, and wins over Me
    loop: flags.has('Me') && !flags.has('e'),
    // consonant flags (classic resampler / tn_fnds) and brightness
    b: fv('b', 0),
    Y: fv('Y', 100),
    h: fv('h', 0),
    O: fv('O', 0),
  };
}

let bankfsPromise = null;
function loadBankFs() {
  if (!bankfsPromise) {
    bankfsPromise = import('./bankfs.js').catch((err) => {
      bankfsPromise = null;
      console.warn('[cantora] utau backend: bankfs.js unavailable', err);
      return null;
    });
  }
  return bankfsPromise;
}

let scratch = new Float32Array(44100 * 4);
function scratchBuffer(n) {
  if (scratch.length < n) scratch = new Float32Array(Math.ceil(n * 1.25));
  return scratch;
}

const toneHz = (tone) => 440 * Math.pow(2, (tone - 69) / 12);

/** Revision of a bank's audio (analysis cache keys; a replaced / reloaded bank must not reuse old analyses). */
const bankAudioRev = (bank) => `${bank?.utau?.rev ?? ''}|${bank?.utau?.storeId || ''}|${bank?.utau?.reloadRev || ''}`;
const lastRevs = new Map();
function analysisKey(bank, file) {
  const id = bank?.id || '';
  const rev = bankAudioRev(bank);
  if (lastRevs.has(id) && lastRevs.get(id) !== rev) clearAnalysisCache(`${id}|`);
  lastRevs.set(id, rev);
  return `${id}|${rev}|${file}`;
}

function frameAt(arr, f, def) {
  if (!arr || !arr.length) return def;
  if (f <= 0) return arr[0];
  const k = Math.floor(f);
  if (k >= arr.length - 1) return arr[arr.length - 1];
  return arr[k] + (arr[k + 1] - arr[k]) * (f - k);
}

/** Per-frame slice of a phrase curve for a segment, through an optional mapping. */
function sliceFrames(arr, startFrame, n, def, map = null) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = frameAt(arr, startFrame + i, def);
    out[i] = map ? map(v) : v;
  }
  return out;
}

/** Target F0 for a segment; 0-frames (rests) are filled from the nearest voiced frame or the note tone. */
function segmentHz(f0, startFrame, n, tone) {
  const hz = new Float32Array(n);
  let any = false;
  if (f0 && f0.length) {
    for (let i = 0; i < n; i++) {
      const fr = startFrame + i;
      const k = Math.round(fr);
      // avoid interpolating towards 0 at rest boundaries
      const a = f0[Math.max(0, Math.min(f0.length - 1, Math.floor(fr)))];
      const b = f0[Math.max(0, Math.min(f0.length - 1, Math.floor(fr) + 1))];
      let v;
      if (a > 0 && b > 0) v = frameAt(f0, fr, 0);
      else v = f0[Math.max(0, Math.min(f0.length - 1, k))] || a || b || 0;
      hz[i] = v > 0 ? v : 0;
      if (hz[i] > 0) any = true;
    }
  }
  if (!any) {
    hz.fill(Number.isFinite(tone) ? toneHz(tone) : 0);
    return hz;
  }
  // forward / backward fill of zero frames
  let last = 0;
  for (let i = 0; i < n; i++) {
    if (hz[i] > 0) last = hz[i];
    else if (last > 0) hz[i] = last;
  }
  last = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (hz[i] > 0) last = hz[i];
    else hz[i] = last;
  }
  return hz;
}

/** Stretch info for a segment; reconstructed from data.entry when the frontend did not provide it. */
/**
 * Output-sample region { from, to } of a segment's real consonant (Consonant Strength), or undefined for the
 * classic fixed region (segments that carry no role) / null when there is no consonant to strengthen.
 *   CV / start / VCV aliases (role cv | vcv | vowel): [0, preutterance) — a VCV from its overlap (the borrowed
 *   vowel before it is not a consonant); VC / CC links (role vc | consonant): [preutterance, end); vowel-only
 *   aliases ('a い', '- aa', VV) and tails / breaths: none.
 */
export function gainRegion(d, preSamples, len, sr = 44100) {
  const role = d?.role;
  if (!role) return undefined;
  if (d.vowelOnly || role === 'tail' || role === 'breath') return null;
  const pre = Math.max(0, Math.min(len, Math.round(preSamples)));
  if (role === 'vc' || role === 'consonant') return pre < len - 8 ? { from: pre, to: len } : null;
  const ovl = role === 'vcv' && Number.isFinite(d.overlap) ? Math.max(0, Math.min(pre, Math.round((d.overlap * sr) / 1000))) : 0;
  // a CV whose preutterance is (almost) zero starts on its vowel
  return pre - ovl > Math.round(sr * 0.004) ? { from: ovl, to: pre } : null;
}

function stretchFor(seg, fileMs) {
  const d = seg.data || {};
  const e = d.entry;
  const st = d.stretch ? { ...d.stretch } : {
    velocity: 1,
    skipMs: (e.preutter || 0) - (Number.isFinite(d.preutter) ? d.preutter : e.preutter || 0),
    srcStartMs: e.offset,
    srcConsonantEndMs: e.offset + (e.consonant || 0),
    srcEndMs: null,
  };
  if (!Number.isFinite(st.srcStartMs)) st.srcStartMs = e.offset || 0;
  if (!Number.isFinite(st.srcConsonantEndMs)) st.srcConsonantEndMs = st.srcStartMs + (e.consonant || 0);
  if (!Number.isFinite(st.srcEndMs)) {
    const c = Number(e.cutoff) || 0;
    st.srcEndMs = c < 0 ? st.srcStartMs - c : fileMs - c;
  }
  return st;
}

/**
 * Source samples [from, to) the resampler reads for a segment: from the oto offset (earlier when the segment's
 * preutterance is longer than the entry's, i.e. a negative skip) to the cutoff end. getAnalysis() analyses only
 * this region (plus a margin) of a long multi-alias recording instead of the whole file.
 */
export function sourceRange(st, sample) {
  const srcSr = sample?.sampleRate || 44100;
  const n = sample?.data?.length || 0;
  const v = Math.max(0.05, Number(st?.velocity) || 1);
  const skip = Number(st?.skipMs) || 0;
  const fromMs = (Number(st?.srcStartMs) || 0) + Math.min(0, skip / v);
  const toMs = Number.isFinite(st?.srcEndMs) ? st.srcEndMs : (n / srcSr) * 1000;
  const a = Math.max(0, Math.floor((fromMs * srcSr) / 1000));
  const b = Math.min(n, Math.ceil((Math.max(fromMs, toMs) * srcSr) / 1000));
  return b > a ? [a, b] : null;
}

/**
 * OpenUtau direct mode ('dir' expression, seg.data.direct): the sample's region [offset, cutoff end] copied as it is
 * (its own pitch and speed, no resampler flags or effects), aligned so the sample's preutterance point lands where
 * the segment's is. Source rate differences are interpolated linearly. Fills buf[0..len).
 */
export function directCopy(sample, st, d, len, sr, buf) {
  const x = sample.data;
  const srcSr = sample.sampleRate || 44100;
  const e = d.entry || {};
  const pre = Number.isFinite(d.preutter) ? d.preutter : Number(e.preutter) || 0;
  const fromMs = (Number(st.srcStartMs) || 0) + (Number(e.preutter) || 0) - pre;
  const lo = Math.max(0, Number(st.srcStartMs) || 0);
  const hi = Math.min((x.length / srcSr) * 1000, Number.isFinite(st.srcEndMs) ? st.srcEndMs : Infinity);
  const n1 = x.length - 1;
  for (let i = 0; i < len; i++) {
    const ms = fromMs + (i * 1000) / sr;
    if (ms < lo || ms >= hi) {
      buf[i] = 0;
      continue;
    }
    const s = (ms * srcSr) / 1000;
    const i0 = Math.floor(s);
    if (i0 < 0 || i0 >= n1) {
      buf[i] = i0 === n1 ? x[n1] : 0;
      continue;
    }
    const f = s - i0;
    buf[i] = x[i0] + f * (x[i0 + 1] - x[i0]);
  }
  return buf;
}

function synthBreath(out, seg, sr, seed) {
  const s0 = Math.round((seg.startMs * sr) / 1000);
  const s1 = Math.round((seg.endMs * sr) / 1000);
  const n = s1 - s0;
  if (n <= 8) return;
  const rng = makeRng(seed);
  const vol = (Number(seg.data?.vol) || 100) / 100;
  const hpA = Math.exp((-2 * Math.PI * 700) / sr);
  const lpA = Math.exp((-2 * Math.PI * 5000) / sr);
  let hpLp = 0;
  let lp = 0;
  const buf = scratchBuffer(n);
  for (let i = 0; i < n; i++) {
    const w = rng() * 2 - 1;
    hpLp = (1 - hpA) * w + hpA * hpLp;
    lp = (1 - lpA) * (w - hpLp) + lpA * lp;
    const u = i / n;
    const env = u < 0.4 ? Math.sin(((u / 0.4) * Math.PI) / 2) : Math.cos((((u - 0.4) / 0.6) * Math.PI) / 2);
    buf[i] = lp * env * 0.08 * vol;
  }
  mixInto(out, buf, n, s0);
}

/**
 * Render a phrase.
 * @param {object} req { bank, voice, sampleRate, durationMs, frameMs, segments, notes, f0, curves, seed }
 * @param {object} [deps] { loadSample(bank, file) -> Promise<{sampleRate, data}>, yieldMs (work between yields, default 30) }
 * @param {object} [ctx] render-worker context { isCancelled(), checkpoint(), signal, progress(v) }
 */
export async function renderUtau(req, deps = {}, ctx = null) {
  const sr = req?.sampleRate || 44100;
  const frameMs = req?.frameMs || 5;
  const total = Math.max(0, Math.ceil(((Number(req?.durationMs) || 0) * sr) / 1000));
  const out = new Float32Array(total);
  if (!total) return out;
  const segments = Array.isArray(req.segments) ? req.segments : [];
  const aliasSegs = segments.filter((s) => s && s.kind !== 'silence' && s.data && s.data.entry && s.data.entry.file);
  const bank = req.bank || {};
  const curves = req.curves || {};
  const seed = req.seed | 0;
  const cancelled = () => !!ctx && ((typeof ctx.isCancelled === 'function' && ctx.isCancelled()) || ctx.signal?.aborted === true);

  let loadSample = deps.loadSample;
  if (!loadSample && aliasSegs.length) {
    const fs = await loadBankFs();
    loadSample = fs?.loadSample;
  }
  const samples = new Map();
  const failed = new Map(); // file -> error message
  if (loadSample && aliasSegs.length) {
    const files = [...new Set(aliasSegs.map((s) => s.data.entry.file))];
    await Promise.all(
      files.map((f) =>
        Promise.resolve()
          .then(() => loadSample(bank, f))
          .then((s) => {
            if (s && s.data && s.data.length) samples.set(f, s);
            else failed.set(f, 'the file has no audio data');
          })
          .catch((err) => {
            failed.set(f, String(err?.message || err));
            console.warn(`[cantora] utau: cannot load sample "${f}"`, err);
          }),
      ),
    );
  }
  if (cancelled()) return out; // the job was cancelled while its samples loaded
  if (aliasSegs.length && !samples.size) {
    // every sample of the phrase failed: report it (the render manager shows a phrase error) instead of silence
    if (!loadSample) throw new Error('UTAU samples cannot be loaded here (bankfs.js unavailable).');
    const [file, msg] = failed.entries().next().value || ['?', 'unknown error'];
    throw new Error(`${failed.size} voicebank file(s) could not be loaded ("${file}": ${msg}). The voicebank may be damaged or incompletely extracted.`);
  }

  // track flags (VoiceSettings.flags), overridden per segment by flag expressions (seg.data.flags, OpenUtau
  // is_flag expressions such as a custom 'gen' -> g)
  const trackFlags = parseFlags(req.voice?.flags || '');
  const baseParams = flagParams(trackFlags);
  const segParams = new Map(); // segment flag string -> params
  const paramsFor = (str) => {
    if (!str || typeof str !== 'string') return baseParams;
    let p = segParams.get(str);
    if (!p) {
      p = flagParams(new Map([...trackFlags, ...parseFlags(str)]));
      segParams.set(str, p);
    }
    return p;
  };
  const perFrame = (frameMs * sr) / 1000;
  const notes = Array.isArray(req.notes) ? req.notes : [];
  const cs = Number(req.voice?.consonantStrength);
  const consonantStrength = Number.isFinite(cs) && req.voice?.consonantStrength != null ? Math.max(0, Math.min(200, cs)) / 100 : 1;
  const canYield = !!ctx && typeof ctx.checkpoint === 'function';
  const yieldMs = Number.isFinite(deps.yieldMs) ? deps.yieldMs : YIELD_MS;
  let lastYield = now();

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    if (!seg) continue;
    if (ctx) {
      // yield between segments every ~30 ms of work (cancellation without a shared-memory flag), never inside one
      if (canYield && now() - lastYield >= yieldMs) {
        if (await ctx.checkpoint()) return out;
        lastYield = now();
      }
      if (cancelled()) return out;
      if (typeof ctx.progress === 'function') ctx.progress(si / segments.length);
    }
    try {
      if (!seg.data?.entry?.file) {
        if (seg.kind === 'breath') synthBreath(out, seg, sr, seed + si * 31);
        continue;
      }
      const d = seg.data;
      const sample = samples.get(d.entry.file);
      if (!sample) continue;
      const fp = paramsFor(d.flags);
      // the pipeline clamps startMs/endMs to the phrase; the frontend keeps the true span in data.t0/t1
      const segStartMs = Number.isFinite(d.t0) ? d.t0 : seg.startMs;
      const segEndMs = Number.isFinite(d.t1) ? d.t1 : seg.endMs;
      const startSample = Math.round((segStartMs * sr) / 1000);
      const endSample = Math.round((segEndMs * sr) / 1000);
      const len = endSample - startSample;
      if (len <= 0 || endSample <= 0 || startSample >= total) continue;
      const fileMs = (sample.data.length / sample.sampleRate) * 1000;
      const st = stretchFor(seg, fileMs);
      const lenMs0 = (len / sr) * 1000;
      const envelopeOf = () => (d.utauEnvelope
        ? utauEnvelopeToPoints(d.utauEnvelope, lenMs0)
        : Array.isArray(d.envelope) && d.envelope.length
          ? d.envelope
          : defaultEnvelope(lenMs0, { fadeIn: d.fadeIn ?? 5, fadeOut: d.fadeOut ?? 35, vol: d.vol ?? 100 }));
      if (d.direct) {
        // OpenUtau 'dir': the sample as recorded (no pitch / time change, no flags), with its envelope and cross-fades
        const buf = directCopy(sample, st, d, len, sr, scratchBuffer(len));
        applyEnvelope(buf, len, envelopeOf(), sr, d.fadeShape || 'linear');
        mixInto(out, buf, len, startSample);
        continue;
      }
      let an;
      try {
        an = getAnalysis(sample, analysisKey(bank, d.entry.file), sourceRange(st, sample));
      } catch (err) {
        // analysis failure must not drop the segment: resample it plainly (no pitch marks)
        console.warn(`[cantora] utau: analysis of "${d.entry.file}" failed; using plain resampling`, err);
        an = flatAnalysis(sample);
      }
      const nFrames = Math.ceil(len / perFrame) + 2;
      const f0Start = segStartMs / frameMs;
      const tone = Number.isFinite(d.tone) ? d.tone : notes[seg.noteIndex]?.tone;
      const hz = segmentHz(req.f0, f0Start, nFrames, tone);
      if (fp.tRatio !== 1) for (let i = 0; i < nFrames; i++) hz[i] *= fp.tRatio;
      const gen = curves.gen;
      const shft = curves.shft;
      const formant = new Float32Array(nFrames);
      for (let i = 0; i < nFrames; i++) {
        const gTotal = Math.max(-120, Math.min(120, fp.g + frameAt(gen, f0Start + i, 0)));
        const sh = frameAt(shft, f0Start + i, 0);
        formant[i] = Math.pow(2, -gTotal / 120) * Math.pow(2, (sh / 1200) * 0.25);
      }
      const srcSr = sample.sampleRate || 44100;
      const avgHz = averageF0(an, st.srcConsonantEndMs * (srcSr / 1000), st.srcEndMs * (srcSr / 1000));
      const buf = scratchBuffer(len);
      resampleSegment({
        sample,
        analysis: an,
        outRate: sr,
        length: len,
        stretch: st,
        hz,
        frameMs,
        formant,
        modulation: Number(d.mod) || 0,
        avgHz,
        seed: seed + si * 7919,
        loop: fp.loop,
        out: buf,
      });
      normalizePeak(buf, len, fp.P);
      // after the normalization (which would undo them): consonant shaping and brightness.
      // Synthesizer V Consonant Strength (voice, %) x phoneme strength (data.strength)
      const cGain = consonantStrength * (Number(d.strength) > 0 ? Number(d.strength) : 1);
      if (fp.b || fp.Y !== 100 || fp.h || cGain !== 1) {
        // the fixed (consonant) region in output samples: (consonant x velocity) minus the skipped head — the
        // classic resampler flags b / Y / h work on it
        const conMs = Math.max(0, (st.srcConsonantEndMs - st.srcStartMs) * (Number(st.velocity) || 1) - (Number(st.skipMs) || 0));
        // Synthesizer V Consonant Strength only on the real consonant (the fixed region of a CV sample runs on into
        // its vowel): before the preutterance of a CV / start alias, after it in a VC / CC link, nowhere in a vowel
        const region = gainRegion(d, (Number.isFinite(d.preutter) ? d.preutter : conMs) * (sr / 1000), len, sr);
        consonantFlags(buf, len, (conMs * sr) / 1000, { sr, b: fp.b, Y: fp.Y, h: fp.h, gain: cGain, region });
      }
      if (fp.O) brightnessFlag(buf, len, fp.O, sr);
      if (fp.H > 0) lowpassFlag(buf, len, fp.H, sr);
      const breath = sliceFrames(curves.bre, f0Start, nFrames, 0, (b) => Math.max(0, Math.min(1, fp.B + fp.Mb + Math.max(0, b) / 100)));
      const voicing = sliceFrames(curves.voic, f0Start, nFrames, 100, (v) => Math.max(0, Math.min(1, (v / 100) * fp.Mv)));
      const tension = sliceFrames(curves.tenc, f0Start, nFrames, 0, (t) => Math.max(-1, Math.min(1, t / 100 + fp.Mt)));
      applyVoiceEffects(buf, len, { sr, frameMs, breath, voicing, tension, seed: seed + si });
      if (fp.A) pitchAmplitude(buf, len, hz, { sr, frameMs, amount: fp.A });
      applyEnvelope(buf, len, envelopeOf(), sr, d.fadeShape || 'linear');
      mixInto(out, buf, len, startSample);
    } catch (err) {
      console.warn(`[cantora] utau: segment "${seg.alias ?? seg.sym}" failed`, err);
    }
  }
  finishPhrase(out, { dyn: curves.dyn, vol: curves.vol }, sr, frameMs);
  return out;
}

export const backend = {
  kind: 'utau',
  version: 'utau-6',
  /**
   * @param req render request
   * @param [ctx] worker context { isCancelled(), checkpoint() -> Promise<boolean> (yield; true = cancelled),
   *   signal, progress(0..1) }
   */
  async render(req, ctx) {
    return renderUtau(req, {}, ctx);
  },
};

export default backend;
