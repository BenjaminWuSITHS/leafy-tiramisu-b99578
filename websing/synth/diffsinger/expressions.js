// (1.1.10) websing: copied from Cantora src/synth/diffsinger/expressions.js
// Expression descriptors the DiffSinger engine suggests for a project (Project > Expressions "Add suggested
// expressions"; OpenUtau DiffSingerRenderer.GetSuggestedExpressions). Shared by the frontend (engine-wide list)
// and install.js (per bank, with the bank's voice-colour curves). The backend reads these curves from req.curves:
//   velc  velocity (consonant speed) 0..200, 100 = unchanged, x2 per +100        (acoustic velocity input)
//   ene   energy -100..100 -> +-12 dB on the predicted energy                    (variance offset)
//   pexp  pitch expressiveness 0..100 % of the pitch model's expressiveness       (pitch model expr input)
//   cl01, cl02 …  voice-colour weights 0..100 of the bank's 1st, 2nd … speaker      (speaker embedding mix)

/** Engine-wide suggestions (same values as OpenUtau). */
export const SUGGESTED_EXPRESSIONS = Object.freeze([
  Object.freeze({ abbr: 'velc', name: 'velocity (curve)', type: 'curve', min: 0, max: 200, def: 100, isFlag: false }),
  Object.freeze({ abbr: 'ene', name: 'energy (curve)', type: 'curve', min: -100, max: 100, def: 0, isFlag: false }),
  Object.freeze({ abbr: 'pexp', name: 'pitch expressiveness (curve)', type: 'curve', min: 0, max: 100, def: 100, isFlag: false }),
]);

/** OpenUtau's voice-colour curve abbreviation of the n-th speaker (1-based): 'cl01'. */
export function voiceColorAbbr(n) {
  return `cl${String(n).padStart(2, '0')}`;
}

/** Voice-colour curve descriptors for a bank's speakers (only when it has more than one). */
export function voiceColorExpressions(speakers) {
  const list = Array.isArray(speakers) ? speakers : [];
  if (list.length < 2) return [];
  return list.map((s, i) => ({
    abbr: voiceColorAbbr(i + 1),
    name: `voice color ${String(s?.color || s?.name || s?.id || i + 1)}`,
    type: 'curve',
    min: 0,
    max: 100,
    def: 0,
    isFlag: false,
  }));
}

/** All suggestions for a bank: the engine-wide ones plus its voice-colour curves. */
export function bankSuggestedExpressions(bank) {
  return [...SUGGESTED_EXPRESSIONS.map((d) => ({ ...d })), ...voiceColorExpressions(bank?.ds?.speakers)];
}
