// (1.1.10) websing: copied from Cantora src/core/curves.js
// Pure part-curve helpers used by app.cmd (no DOM). A curve is { xs, ys, mode? }: xs are part-relative ticks in
// increasing order, values are interpolated between points (mode, default 'linear') and equal the parameter
// default outside [xs[0], xs[last]] (see sampleCurve() in model.js). Every function returns a NEW curve; the
// point-editing helpers return { xs, ys } only (app.cmd.setCurve keeps the curve's mode).
//
// This file also evaluates Synthesizer V 2 "smart pitch controls" (part.pitchControls, see pitchControlAt).

export const CURVE_STEP = 5; // OpenUtau curve interval: 5 ticks

/**
 * Interpolation between curve points (Synthesizer V per-parameter "Linear / Cosine / Spline", SVP curve.mode
 * 'linear' | 'cosine' | 'cubic' | 'sigmoid'). 'cubic' is SV's "modified Catmull-Rom": central slopes, flat at
 * both ends and at local extremes, limited with Fritsch–Carlson so it never overshoots its points. Same maths as
 * the renderer (render/planner.js sampleCurveFrames), so what the editors draw is what is rendered.
 */
export const CURVE_MODES = Object.freeze(['linear', 'cosine', 'cubic', 'sigmoid']);
export const isCurveMode = (m) => CURVE_MODES.includes(m);
/** A curve's interpolation mode ('linear' when missing or unknown). */
export const curveModeOf = (curve) => {
  const m = typeof curve?.mode === 'string' ? curve.mode.toLowerCase() : '';
  return isCurveMode(m) ? m : 'linear';
};

const SIG_K = 10;
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const SIG_LO = sigmoid(-SIG_K / 2);
const SIG_HI = sigmoid(SIG_K / 2);

/** Tangents of the limited Catmull-Rom spline through (xs, ys). */
export function cubicTangents(xs, ys) {
  const n = xs.length;
  const m = new Float64Array(n);
  const d = new Float64Array(Math.max(0, n - 1));
  const y = (i) => Number(ys[i]) || 0;
  for (let i = 0; i < n - 1; i++) d[i] = (y(i + 1) - y(i)) / Math.max(1e-9, xs[i + 1] - xs[i]);
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (y(i + 1) - y(i - 1)) / Math.max(1e-9, xs[i + 1] - xs[i - 1]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return m;
}

/** Value between points j and j+1 (xs[j] <= x <= xs[j+1]); tang = cubicTangents() for 'cubic'. */
function segmentValue(xs, ys, j, x, mode, tang) {
  const x0 = xs[j];
  const x1 = xs[j + 1];
  const y0 = Number(ys[j]) || 0;
  const y1 = Number(ys[j + 1]) || 0;
  if (x1 === x0) return y1;
  if (mode === 'linear' || y0 === y1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  const u = (x - x0) / (x1 - x0);
  if (mode === 'cosine') return y0 + ((y1 - y0) * (1 - Math.cos(Math.PI * u))) / 2;
  if (mode === 'sigmoid') return y0 + (y1 - y0) * ((sigmoid(SIG_K * (u - 0.5)) - SIG_LO) / (SIG_HI - SIG_LO));
  const h = x1 - x0;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * tang[j] + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * tang[j + 1];
}

/**
 * Sampler for many lookups on one curve: returns (x) => value (def outside the points). Interpolation `mode`
 * defaults to the curve's own mode. Read the curve again after it changes (the tangents are precomputed).
 */
export function curveSampler(curve, def, mode = curveModeOf(curve)) {
  const xs = curve?.xs || [];
  const ys = curve?.ys || [];
  const n = xs.length;
  const m = isCurveMode(mode) ? mode : 'linear';
  const tang = m === 'cubic' && n > 1 ? cubicTangents(xs, ys) : null;
  return (x) => {
    if (!n || !(x >= xs[0]) || x > xs[n - 1]) return def;
    const i = upperIndex(xs, x);
    if (i >= n) return Number(ys[n - 1]) || 0;
    return segmentValue(xs, ys, i - 1, x, m, tang);
  };
}

/** First index with xs[i] >= x. */
function lowerIndex(xs, x) {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (xs[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** First index with xs[i] > x. */
function upperIndex(xs, x) {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (xs[m] <= x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * Effective value of a curve at x (default outside its points), interpolated with `mode` (default: the
 * curve's own mode, else linear). For many lookups on one curve use curveSampler().
 */
export function curveValueAt(curve, x, def, mode = curveModeOf(curve)) {
  const xs = curve?.xs || [];
  const n = xs.length;
  if (!n || !(x >= xs[0]) || x > xs[n - 1]) return def;
  if (mode === 'cubic') return curveSampler(curve, def, mode)(x);
  const ys = curve?.ys || [];
  const i = upperIndex(xs, x);
  if (i >= n) return Number(ys[n - 1]) || 0;
  return segmentValue(xs, ys, i - 1, x, isCurveMode(mode) ? mode : 'linear', null);
}

// ------------------------------------------------------------------------------------ smart pitch controls
/**
 * Synthesizer V 2 smart pitch controls of a voice part (part.pitchControls), absolute pitch independent of the
 * notes:
 *   { id, type: 'point', tick, pitch }                       anchor: part-relative tick, MIDI pitch (float)
 *   { id, type: 'curve', tick, pitch, points: [[dt, dv], …] } freehand curve: dt ticks after `tick`, dv semitones
 *                                                            relative to `pitch` (dt increasing)
 * pitchControlAt() returns the controlled MIDI pitch at a part-relative tick, or null where the notes' own pitch
 * applies: a curve overrides its span directly (linear between its points; the later curve wins where curves
 * overlap); between the first and last anchor point the anchors are joined by a monotone cubic (Hermite)
 * spline. A single anchor point does not bend anything by itself.
 * For many lookups (one per render frame) build the sampler once: pitchControlSampler(controls)(tick).
 */
export function pitchControlAt(controls, tick) {
  return pitchControlSampler(controls)(tick);
}

/** Precomputed pitchControlAt for one controls list: returns (tick) => MIDI pitch | null. */
export function pitchControlSampler(controls) {
  const list = Array.isArray(controls) ? controls : [];
  const curves = [];
  const pts = [];
  for (const c of list) {
    if (!c || !Number.isFinite(c.tick) || !Number.isFinite(c.pitch)) continue;
    if (c.type === 'point') pts.push([c.tick, c.pitch]);
    else if (c.type === 'curve' && Array.isArray(c.points) && c.points.length) {
      const xs = c.points.map((p) => c.tick + p[0]);
      const ys = c.points.map((p) => c.pitch + p[1]);
      const cc = cleanPoints(xs, ys);
      if (cc.xs.length) curves.push({ t0: cc.xs[0], t1: cc.xs[cc.xs.length - 1], at: curveSampler(cc, null, 'linear') });
    }
  }
  pts.sort((a, b) => a[0] - b[0]);
  const anchors = cleanPoints(pts.map((p) => p[0]), pts.map((p) => p[1]));
  const anchorAt = anchors.xs.length >= 2 ? curveSampler(anchors, null, 'cubic') : null;
  return (tick) => {
    if (!Number.isFinite(tick)) return null;
    for (let i = curves.length - 1; i >= 0; i--) {
      const c = curves[i];
      if (tick >= c.t0 && tick <= c.t1) return c.at(tick);
    }
    return anchorAt ? anchorAt(tick) : null;
  };
}

/** Drop non-finite points and enforce strictly increasing xs (a later point wins on equal x). */
export function cleanPoints(xs, ys) {
  const ox = [];
  const oy = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = ys[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const n = ox.length;
    if (n && x <= ox[n - 1]) {
      const j = lowerIndex(ox, x);
      if (ox[j] === x) oy[j] = y;
      else {
        ox.splice(j, 0, x);
        oy.splice(j, 0, y);
      }
      continue;
    }
    ox.push(x);
    oy.push(y);
  }
  return { xs: ox, ys: oy };
}

/**
 * Replace everything inside [x0, x1] by the points (nx, ny) (inside the range, sorted). With no new points the
 * range becomes the default value. Values outside the range are preserved: anchors at x0 - step / x1 + step
 * carry the old value (or the default where the old curve was undefined), so an edit never turns a default
 * gap into a ramp. Same semantics as spliceRange() in ui/params/curve-edit.js.
 */
export function spliceRange(curve, x0, x1, nx = [], ny = [], def = 0, step = CURVE_STEP) {
  const xs = curve?.xs || [];
  const ys = curve?.ys || [];
  const cur = { xs, ys };
  if (x1 < x0) [x0, x1] = [x1, x0];
  const n = xs.length;
  const li = lowerIndex(xs, x0); // points [0, li) are left of the range
  const ri = upperIndex(xs, x1); // points [ri, n) are right of the range
  const ox = [];
  const oy = [];
  const push = (x, y) => {
    ox.push(x);
    oy.push(y);
  };
  for (let i = 0; i < li; i++) push(xs[i], ys[i]);
  const hasNew = nx.length > 0;
  const hasLeft = li > 0;
  const hasRight = ri < n;
  if (hasLeft) {
    const lx = xs[li - 1];
    const ax = x0 - step;
    if (ax > lx) {
      if (li < n) push(ax, curveValueAt(cur, ax, def)); // the gap was interpolated: keep its shape up to ax
      else if (hasNew) {
        // the old curve ended at lx (default afterwards): keep the gap at the default value
        if (lx + step < ax) push(lx + step, def);
        push(ax, def);
      }
    }
  }
  if (hasNew) for (let i = 0; i < nx.length; i++) push(nx[i], ny[i]);
  else if (hasLeft && hasRight) {
    push(x0, def);
    if (x1 > x0) push(x1, def);
  }
  if (hasRight) {
    const rx = xs[ri];
    const bx = x1 + step;
    if (bx < rx) {
      if (ri > 0) push(bx, curveValueAt(cur, bx, def));
      else if (hasNew) {
        push(bx, def);
        if (rx - step > bx) push(rx - step, def);
      }
    }
  }
  for (let i = ri; i < n; i++) push(xs[i], ys[i]);
  return cleanPoints(ox, oy);
}

/**
 * Remove default-valued points at both ends that do not change the curve (a leading point is redundant when
 * it and the next point both equal the default; a lone default point too). An all-default curve becomes empty.
 */
export function trimDefaultEnds(curve, def) {
  const xs = curve.xs.slice();
  const ys = curve.ys.slice();
  const eq = (v) => Math.abs(v - def) < 1e-9;
  while (xs.length && eq(ys[0]) && (xs.length === 1 || eq(ys[1]))) {
    xs.shift();
    ys.shift();
  }
  while (xs.length && eq(ys[ys.length - 1]) && (xs.length === 1 || eq(ys[ys.length - 2]))) {
    xs.pop();
    ys.pop();
  }
  return { xs, ys };
}
