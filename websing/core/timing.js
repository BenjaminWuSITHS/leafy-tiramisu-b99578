// (1.1.10) websing: copied from Cantora src/core/timing.js
// Tempo map: conversions between ticks, milliseconds and bars/beats.
import { TICKS_PER_BEAT } from './model.js';

const MAX_BARS_PER_CALL = 100000; // safety cap for bars()

export class TempoMap {
  /** @param {{tempos:{tick:number,bpm:number}[], timeSignatures:{bar:number,beatPerBar:number,beatUnit:number}[], resolution?:number}} project */
  constructor(project) {
    const res = project.resolution;
    this.resolution = Number.isFinite(res) && res > 0 ? res : TICKS_PER_BEAT;
    const okTempo = (t) => t && Number.isFinite(t.tick) && t.tick >= 0 && Number.isFinite(t.bpm) && t.bpm > 0;
    const tempos = (Array.isArray(project.tempos) ? project.tempos : []).filter(okTempo).sort((a, b) => a.tick - b.tick);
    if (!tempos.length || tempos[0].tick !== 0) tempos.unshift({ tick: 0, bpm: tempos[0]?.bpm || 120 });
    // Precompute ms at each tempo change.
    this.segments = [];
    let ms = 0;
    for (let i = 0; i < tempos.length; i++) {
      const t = tempos[i];
      if (i > 0) {
        const prev = this.segments[i - 1];
        ms = prev.ms + ((t.tick - prev.tick) * 60000) / (prev.bpm * this.resolution);
      }
      this.segments.push({ tick: t.tick, bpm: Math.max(1, t.bpm), ms });
    }
    // Invalid signatures (0 or NaN beats, a missing unit …) would make ticksPerBar <= 0 and hang bars().
    const okSig = (s) => s && Number.isFinite(s.bar) && s.bar >= 0 && s.beatPerBar > 0 && s.beatUnit > 0
      && Number.isFinite(s.beatPerBar) && Number.isFinite(s.beatUnit);
    const sigs = (Array.isArray(project.timeSignatures) ? project.timeSignatures : [])
      .map((s) => (okSig(s) ? s : s && Number.isFinite(s.bar) && s.bar >= 0 ? { bar: s.bar, beatPerBar: 4, beatUnit: 4 } : null))
      .filter(Boolean)
      .sort((a, b) => a.bar - b.bar);
    if (!sigs.length || sigs[0].bar !== 0) sigs.unshift({ bar: 0, beatPerBar: 4, beatUnit: 4 });
    // Precompute tick at each time-signature change.
    this.sigs = [];
    let tick = 0;
    for (let i = 0; i < sigs.length; i++) {
      const s = sigs[i];
      if (i > 0) {
        const prev = this.sigs[i - 1];
        tick = prev.tick + (s.bar - prev.bar) * prev.ticksPerBar;
      }
      const ticksPerBeat = (this.resolution * 4) / s.beatUnit;
      this.sigs.push({ bar: s.bar, beatPerBar: s.beatPerBar, beatUnit: s.beatUnit, tick, ticksPerBeat, ticksPerBar: ticksPerBeat * s.beatPerBar });
    }
  }

  _segAtTick(tick) {
    const s = this.segments;
    let lo = 0;
    let hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s[mid].tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    return s[lo];
  }

  _segAtMs(ms) {
    const s = this.segments;
    let lo = 0;
    let hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s[mid].ms <= ms) lo = mid;
      else hi = mid - 1;
    }
    return s[lo];
  }

  tickToMs(tick) {
    const seg = this._segAtTick(tick);
    return seg.ms + ((tick - seg.tick) * 60000) / (seg.bpm * this.resolution);
  }

  msToTick(ms) {
    const seg = this._segAtMs(ms);
    return seg.tick + ((ms - seg.ms) * seg.bpm * this.resolution) / 60000;
  }

  bpmAt(tick) {
    return this._segAtTick(tick).bpm;
  }

  /** Duration in ms of a tick range. */
  durationMs(startTick, endTick) {
    return this.tickToMs(endTick) - this.tickToMs(startTick);
  }

  sigAtTick(tick) {
    const s = this.sigs;
    let i = s.length - 1;
    while (i > 0 && s[i].tick > tick) i--;
    return s[i];
  }

  sigAtBar(bar) {
    const s = this.sigs;
    let i = s.length - 1;
    while (i > 0 && s[i].bar > bar) i--;
    return s[i];
  }

  barToTick(bar) {
    const sig = this.sigAtBar(bar);
    return sig.tick + (bar - sig.bar) * sig.ticksPerBar;
  }

  /** tick -> { bar, beat, tickInBeat } (0-based bar and beat). */
  tickToBBT(tick) {
    const sig = this.sigAtTick(tick);
    const rel = tick - sig.tick;
    const barOff = Math.floor(rel / sig.ticksPerBar);
    const inBar = rel - barOff * sig.ticksPerBar;
    const beat = Math.floor(inBar / sig.ticksPerBeat);
    return { bar: sig.bar + barOff, beat, tickInBeat: inBar - beat * sig.ticksPerBeat, sig };
  }

  /** "bar.beat.tick" display string, 1-based bar/beat like most DAWs. */
  formatBBT(tick) {
    const { bar, beat, tickInBeat } = this.tickToBBT(Math.max(0, Math.round(tick)));
    return `${bar + 1}.${beat + 1}.${String(Math.round(tickInBeat)).padStart(3, '0')}`;
  }

  /** Iterate bar lines between two ticks: yields { tick, bar, sig }. */
  *bars(startTick, endTick) {
    if (!Number.isFinite(endTick)) return;
    let { bar } = this.tickToBBT(Math.max(0, Number.isFinite(startTick) ? startTick : 0));
    if (!Number.isFinite(bar)) return;
    for (let n = 0; n < MAX_BARS_PER_CALL; n++) {
      const sig = this.sigAtBar(bar);
      if (!(sig.ticksPerBar > 0)) return;
      const tick = this.barToTick(bar);
      if (!(tick <= endTick)) return;
      yield { tick, bar, sig };
      bar++;
    }
  }
}

/** Snap a tick to a grid. div: notes per whole note (4 = quarter, 16 = sixteenth). */
export function gridTicks(div, triplet = false, resolution = TICKS_PER_BEAT) {
  const t = (resolution * 4) / div;
  return triplet ? (t * 2) / 3 : t;
}

export function snapTick(tick, grid, mode = 'round') {
  if (!grid || grid <= 1) return Math.round(tick);
  const f = mode === 'floor' ? Math.floor : mode === 'ceil' ? Math.ceil : Math.round;
  return f(tick / grid) * grid;
}
