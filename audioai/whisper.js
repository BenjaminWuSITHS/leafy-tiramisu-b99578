// audioai/whisper.js ((1.1.15) Extract Notes from Audio: the words sung, with their times)
// Whisper large-v3-turbo (OpenAI, MIT; the onnx-community "timestamped" export, whose decoder also gives the attention
// the word times are read from) run by Transformers.js 4.3.2 (Apache-2.0) on the app's own ONNX Runtime Web 1.30
// (vendor/transformers/transformers.web.min.js imports it in place of its own: one runtime for every model).
//   const w = await createWhisper({ base, from, cache, onProgress })   base: where '<repo>/resolve/main/<file>' is fetched
//                                                                 from ('mapmodel://hf/' on the desktop: the app's
//                                                                 disk cache; 'https://huggingface.co/' on the website)
//   await w.transcribe(x16k, { language, pieces, onProgress, signal }) → { language, words: [{ w, s, e }] }
//   w.dispose()
// Whisper hears 30 s at a time: the audio goes in pieces (the caller's, e.g. GAME's silences, else cut at the quietest
// point near every 25 s), each piece's word times moved by where it starts. The GPU (WebGPU) runs the 4-bit model;
// without one it can't run (its fp16 parts need the GPU): transcribe throws and the caller goes on without words.
export const REPO = 'onnx-community/whisper-large-v3-turbo_timestamped';
const LANGS = { en: 'english', ja: 'japanese', zh: 'chinese', yue: 'cantonese', ko: 'korean', es: 'spanish', fr: 'french', de: 'german', it: 'italian', pt: 'portuguese', ru: 'russian' };

let lib = null, asIs = null;
/* a fetch that gets what lies under `base` at `from` (Transformers.js takes no address but http(s): the app's own copy at
   mapmodel://hf/ is asked for by its https name) */
export const fetchFrom = (base, from) => (u, o) => { const a = String((u && u.url) || u); return fetch(a.startsWith(base) ? from + a.slice(base.length) : u, o); };
async function load(base, cache, from) {
  if (!lib) lib = import('./vendor/transformers/transformers.web.min.js');
  const T = await lib;
  const env = T.env;
  if (!asIs) asIs = env.fetch;
  env.fetch = from ? fetchFrom(base, from) : asIs;
  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.remoteHost = base;
  env.remotePathTemplate = '{model}/resolve/{revision}/';
  env.useBrowserCache = !!cache; // (the app keeps the files itself: modelstore.js)
  try { env.backends.onnx.wasm.wasmPaths = new URL('./vendor/onnxruntime-web/', import.meta.url).href; } catch (e) {} // (never the CDN it would use by itself)
  return T;
}

/* the quietest place near `want` (samples) within ±3 s: a cut that falls between two words */
function quietCut(x, want, sr) {
  const win = Math.round(sr * 0.05), span = Math.round(sr * 3);
  let best = want, low = Infinity;
  for (let c = Math.max(win, want - span); c < Math.min(x.length - win, want + span); c += win) {
    let s = 0;
    for (let i = c - win; i < c + win; i++) s += x[i] * x[i];
    if (s < low) { low = s; best = c; }
  }
  return best;
}
/* pieces of at most 28 s: the caller's (sorted [{ s, e }] seconds) joined while they fit, longer ones cut quietly */
export function piecesOf(x, sr, given) {
  const max = 28 * sr, out = [];
  const raw = Array.isArray(given) && given.length ? given.map(g => [Math.max(0, Math.round(g.s * sr)), Math.min(x.length, Math.round(g.e * sr))]).filter(g => g[1] > g[0]) : [[0, x.length]];
  for (const [a0, b0] of raw) {
    let a = a0;
    while (b0 - a > max) { const c = quietCut(x, a + Math.round(25 * sr), sr); out.push([a, c]); a = c; }
    out.push([a, b0]);
  }
  const joined = [];
  for (const p of out) { const last = joined[joined.length - 1]; if (last && p[1] - last[0] <= max && p[0] - last[1] < sr * 2) last[1] = p[1]; else joined.push(p.slice()); }
  return joined;
}

export async function createWhisper(o) {
  o = o || {};
  // (asked before anything is fetched: a card without 16-bit numbers takes the whole model and then can't run its first step)
  const card = typeof navigator !== 'undefined' && navigator.gpu ? await navigator.gpu.requestAdapter().catch(() => null) : null;
  if (!card || !card.features.has('shader-f16')) throw new Error('Lyrics need a graphics card the browser can use (WebGPU, with 16-bit numbers)');
  const T = await load(o.base || 'https://huggingface.co/', o.cache, o.from);
  const files = new Map();
  const asr = await T.pipeline('automatic-speech-recognition', REPO, {
    device: 'webgpu',
    dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' },
    progress_callback: p => {
      if (!o.onProgress || !p || !p.file) return;
      if (p.status === 'progress' || p.status === 'done') files.set(p.file, { got: p.loaded || (p.status === 'done' ? p.total || 0 : 0), total: p.total || 0 });
      let got = 0, total = 0;
      for (const f of files.values()) { got += f.got; total += f.total; }
      o.onProgress({ phase: 'load', got, total });
    },
  });
  return {
    async transcribe(x, t) {
      t = t || {};
      const sr = 16000, parts = piecesOf(x, sr, t.pieces), words = [];
      let lang = t.language && LANGS[t.language] ? LANGS[t.language] : null;
      for (let k = 0; k < parts.length; k++) {
        if (t.signal && t.signal.aborted) throw new Error('stopped');
        const [a, b] = parts[k], at = a / sr;
        const out = await asr(x.subarray(a, b), { return_timestamps: 'word', task: 'transcribe', ...(lang ? { language: lang } : {}) });
        for (const c of (out && out.chunks) || []) {
          const w = String(c.text || '').trim(), ts = c.timestamp || [];
          if (!w || !Number.isFinite(ts[0])) continue;
          const s = at + ts[0], e = at + (Number.isFinite(ts[1]) ? ts[1] : ts[0] + 0.2);
          words.push({ w, s, e: Math.max(e, s + 0.02) });
        }
        if (t.onProgress) t.onProgress({ phase: 'words', got: k + 1, total: parts.length });
      }
      return { language: t.language || null, words };
    },
    dispose() { try { if (asr && asr.dispose) asr.dispose(); } catch (e) {} },
  };
}
