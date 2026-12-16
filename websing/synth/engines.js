// (1.1.10) websing: copied from Cantora src/synth/engines.js
// Main-thread registry of engine frontends (phoneme/alias planning) keyed by VoiceBank.kind.
// Worker-side backends are imported by src/synth/render/worker.js via BACKEND_MODULES below.
//
// Engine kinds: 'utau' (UTAU voicebanks, built-in resampler / wavtool), 'diffsinger' (DiffSinger AI voicebanks,
// onnxruntime-web; banks under app.paths.diffsinger). There are no built-in synthetic voices.

/** kind -> module URL (relative to this file) exporting `frontend` */
export const FRONTEND_MODULES = {
  utau: './utau/frontend.js',
  diffsinger: './diffsinger/frontend.js',
};

/** kind -> module URL (relative to this file) exporting `backend` (loaded inside the render worker) */
export const BACKEND_MODULES = {
  utau: './utau/backend.js',
  diffsinger: './diffsinger/backend.js',
};

/**
 * What each engine honours: { curves: curve ids, exp: note-expression ids }. The parameter panel shows lanes
 * outside these lists as "no effect on the current voice". Pitch curves (pitd, vibe) are applied by the
 * renderer for every engine. A frontend may declare its own `frontend.supports` (same shape, or an array of
 * lane keys, or a function (key, desc) -> boolean) and a voicebank may declare `bank.supports`; both win over
 * this table. Kinds not listed here (diffsinger) declare their own or are assumed to support everything.
 * Vocal-mode lanes ('mode:<id>') are not listed: a frontend declares `modeCurves` itself (DiffSinger speaker mixes).
 *
 * Feature flags (read with sidebar/panels.js capabilityOf; a feature an engine does not declare is hidden for
 * unison / modeParams / evenSyllables / phonemeAlts and shown for everything else):
 *   unison         VoiceSettings.unison (Synthesizer V Unison)
 *   modeParams     VoiceSettings.modeParams (SV2 per-vocal-mode Pitch / Timbre / Pronunciation)
 *   evenSyllables  note.evenSyllables (SV "Evenly split note into syllables")
 */
export const ENGINE_CAPABILITIES = Object.freeze({
  utau: Object.freeze({
    curves: Object.freeze(['pitd', 'vibe', 'dyn', 'tenc', 'bre', 'voic', 'gen', 'shft', 'vol']),
    exp: Object.freeze(['vel', 'vol', 'atk', 'dec', 'mod', 'clr']),
    unison: false,
    modeParams: false,
    evenSyllables: false,
  }),
});

/**
 * Capability declaration for a bank or an engine kind: bank.supports, then the frontend's own declaration
 * (when `frontend` is given), then ENGINE_CAPABILITIES[kind]; null when nothing is known (= everything).
 */
export function engineCapabilities(bankOrKind, frontend = null) {
  const bank = bankOrKind && typeof bankOrKind === 'object' ? bankOrKind : null;
  const kind = bank ? bank.kind : bankOrKind;
  return bank?.supports ?? bank?.supportedParams ?? frontend?.supports ?? frontend?.supportedParams ?? ENGINE_CAPABILITIES[kind] ?? null;
}

const cache = new Map();

/**
 * Load (once) and return the frontend for a bank kind, or null if unavailable. A frontend that does not
 * declare `supports` gets ENGINE_CAPABILITIES[kind] as its declaration.
 */
export async function getFrontend(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const rel = FRONTEND_MODULES[kind];
  if (!rel) return null;
  const p = import(new URL(rel, import.meta.url).href)
    .then((m) => {
      const fe = m.frontend || null;
      if (fe && fe.supports == null && fe.supportedParams == null && ENGINE_CAPABILITIES[kind]) {
        try {
          fe.supports = ENGINE_CAPABILITIES[kind];
        } catch {
          /* frozen frontend: callers fall back to engineCapabilities(kind) */
        }
      }
      return fe;
    })
    .catch((err) => {
      console.error(`[cantora] engine frontend "${kind}" failed to load`, err);
      return null;
    });
  cache.set(kind, p);
  return p;
}
