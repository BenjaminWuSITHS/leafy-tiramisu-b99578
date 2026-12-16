// (1.1.10) websing: copied from Cantora src/synth/voices/portraits.js
// Procedural, original SVG portraits for voicebanks that ship no picture of their own (generated fallback
// portraits; moved here from the removed built-in voices' avatars.js).
//
//   avatarFor(spec) -> SVG markup string (160 x 160 viewBox, deterministic for a given spec)
//   monogramFor({ name, seed, color, ai }) -> initials on a track-palette gradient (the voice cards' fallback)
//   initialsOf(name) -> 'KT' / 'Ao' / '重';  PORTRAIT_PALETTE -> the violet-led track palette (design §4.3)
//   avatarSrc(avatar) -> value usable as <img src> (SVG markup becomes a data: URL; URLs pass through)
//
// A spec describes a stylized illustration-style bust. Every field is optional; missing fields are
// derived deterministically from `seed`, so `avatarFor({ seed: 'utau:foo' })` gives a stable portrait.
//
//   { seed, age: 'adult'|'child'|'elder', skin, face: 'oval'|'round'|'sharp'|'square',
//     hair: 'short'|'bob'|'long'|'wavy'|'hime'|'twintails'|'ponytail'|'sidetail'|'bun'|'buns'|'braid'|
//           'spiky'|'messy'|'curly'|'afro'|'swept'|'slick'|'shaggy'|'helmet'|'none',
//     hairColor, bangs: 'straight'|'swept'|'parted'|'spiky'|'messy'|'slick'|'blunt'|'curly'|'side',
//     eyes: 'round'|'sharp'|'gentle'|'sleepy'|'happy'|'wink'|'star'|'glow'|'slit'|'small'|'visor', eyeColor,
//     brows: 'soft'|'straight'|'angry'|'raised'|'thick', mouth: 'smile'|'open'|'o'|'grin'|'cat'|'neutral'|'fang'|'smirk'|'grille',
//     beard: 'none'|'stubble'|'short'|'full'|'mustache', ears: 'human'|'elf'|'robot',
//     outfit: 'tee'|'hoodie'|'suit'|'tux'|'dress'|'sailor'|'robe'|'jacket'|'turtleneck'|'armor'|'kimono'|'cardigan'|
//             'striped'|'stage'|'overalls'|'techsuit'|'cape'|'flannel'|'coat',
//     outfitColor, accent, acc: [accessory...], bg: [colorA, colorB], pattern, blush: bool, lips: bool,
//     group: { kind: 'duo', members: [spec, spec] } | { kind: 'choir', count: 2..4, members? } }
//
// Accessories: headphones, headset, flower, bow, clip, star, note, catEars, horns, halo, tiara, crown,
// glasses, roundGlasses, beret, cap, beanie, antenna, wings, angelWings, earrings, scarf, hood,
// freckles, mole, wrinkles, panels, sparkles.
// Patterns: dots, stars, notes, waves, rings, grid, circuit, rays, bokeh, stripes, leaves, flames,
// clouds, arch, hearts, none.
//
// Pure module (no DOM) so it can be used by tests, workers and the UI alike.

const SIZE = 160;

export const SKIN_TONES = {
  porcelain: '#fde9de', fair: '#f9dcc9', light: '#f3cdb1', warm: '#eab38c', tan: '#d39a6b', olive: '#c9a57c',
  brown: '#a96f46', deep: '#7c4b2c', ebony: '#5b3622', steel: '#c4ced9', chrome: '#e2e8ef', stone: '#a3a59f',
  moss: '#a8c49a', scale: '#79ab83', lavender: '#e6dcf6', ice: '#dcecf8', gold: '#f1d5a0',
};

export const HAIR_COLORS = {
  black: '#2b2730', ink: '#1f2433', brown: '#6b4532', chestnut: '#8b4d30', auburn: '#9e3f2b', ginger: '#d3712f',
  blonde: '#ecc76c', honey: '#dca452', platinum: '#efe7d2', silver: '#c8ceda', white: '#f3f3f6', gray: '#8f949d',
  pink: '#f394b3', rose: '#e26b90', coral: '#f47c6b', lavender: '#b7a1dd', purple: '#7d58c4', violet: '#a35bd6',
  blue: '#4f80dd', sky: '#7fb8f0', navy: '#2f3f7a', mint: '#82d9c0', green: '#4daf6f', red: '#d74246',
  orange: '#f18b3c', gold: '#d9a541', magenta: '#d4479b', aqua: '#3fa9c9',
};

export const EYE_COLORS = {
  brown: '#7a4a2a', amber: '#d08a22', hazel: '#8d7a3a', green: '#3f9b5a', teal: '#2a9d9a', blue: '#3d7fe0',
  sky: '#5cb6f2', gray: '#7d8794', violet: '#8a5ad8', pink: '#e2649b', red: '#d33b3b', gold: '#e5b42f', black: '#2c2a33',
};

export const HAIR_STYLES = ['short', 'bob', 'long', 'wavy', 'hime', 'twintails', 'ponytail', 'sidetail', 'bun', 'buns', 'braid', 'spiky', 'messy', 'curly', 'afro', 'swept', 'slick', 'shaggy', 'helmet', 'none'];
export const EYE_STYLES = ['round', 'sharp', 'gentle', 'sleepy', 'happy', 'wink', 'star', 'glow', 'slit', 'small', 'visor'];
export const MOUTHS = ['smile', 'open', 'o', 'grin', 'cat', 'neutral', 'fang', 'smirk', 'grille'];
export const OUTFITS = ['tee', 'hoodie', 'suit', 'tux', 'dress', 'sailor', 'robe', 'jacket', 'turtleneck', 'armor', 'kimono', 'cardigan', 'striped', 'stage', 'overalls', 'techsuit', 'cape', 'flannel', 'coat'];
export const PATTERNS = ['dots', 'stars', 'notes', 'waves', 'rings', 'grid', 'circuit', 'rays', 'bokeh', 'stripes', 'leaves', 'flames', 'clouds', 'arch', 'hearts', 'none'];
export const ACCESSORIES = ['headphones', 'headset', 'flower', 'bow', 'clip', 'star', 'note', 'catEars', 'horns', 'halo', 'tiara', 'crown', 'glasses', 'roundGlasses', 'beret', 'cap', 'beanie', 'antenna', 'wings', 'angelWings', 'earrings', 'scarf', 'hood', 'freckles', 'mole', 'wrinkles', 'panels', 'sparkles'];

// ------------------------------------------------------------------ small helpers

const fmt = (v) => {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
};

/** Template tag that formats interpolated numbers to one decimal. */
function D(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += (typeof vals[i] === 'number' ? fmt(vals[i]) : vals[i]) + strings[i + 1];
  return out;
}

function attrs(o) {
  let s = '';
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v === undefined || v === null || v === false) continue;
    s += ` ${k}="${typeof v === 'number' ? fmt(v) : v}"`;
  }
  return s;
}
const el = (name, o = {}, inner = null) => (inner == null ? `<${name}${attrs(o)}/>` : `<${name}${attrs(o)}>${inner}</${name}>`);
const path = (d, o = {}) => el('path', { d, ...o });
const circle = (cx, cy, r, o = {}) => el('circle', { cx, cy, r, ...o });
const ellipse = (cx, cy, rx, ry, o = {}) => el('ellipse', { cx, cy, rx, ry, ...o });

function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ colors

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function parseHex(c) {
  let h = String(c).slice(1);
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** Linear mix of two hex colors. */
export function mix(a, b, t) {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
}

/** amt < 0 darkens toward black, amt > 0 lightens toward white (both 0..1). */
export function shade(c, amt) {
  return amt < 0 ? mix(c, '#000000', -amt) : mix(c, '#ffffff', amt);
}

function luminance(c) {
  const [r, g, b] = parseHex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function color(value, palette, fallback) {
  if (typeof value === 'string') {
    if (palette && Object.prototype.hasOwnProperty.call(palette, value)) return palette[value];
    if (HEX_RE.test(value)) return value.toLowerCase();
  }
  return fallback;
}

/** Mirror every "x,y" pair of an absolute path around the vertical axis x = cx. */
function mirror(d, cx = 80) {
  return d.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (m, x, y) => `${fmt(2 * cx - Number(x))},${y}`);
}

// ------------------------------------------------------------------ spec normalization

/**
 * Track palette of the "Nocturne" design (docs/design/ui-redesign.md §4.3, core TRACK_COLORS), violet first. Portrait
 * backgrounds and monograms use it, so a generated picture matches the colours of the tracks and the UI.
 */
export const PORTRAIT_PALETTE = Object.freeze([
  '#8b5cf6', '#ec4899', '#2dd4bf', '#38bdf8', '#84cc16', '#fb7185', '#818cf8', '#34d399', '#d946ef', '#fb923c', '#f59e0b', '#facc15',
]);

// Background gradients [light, deep]: a pastel (the vocal-mode lane tints of §4.3) into a track colour, violet-led.
const BG_PAIRS = [
  ['#c4b5fd', '#7c3aed'], ['#f9a8d4', '#8b5cf6'], ['#99f6e4', '#6366f1'], ['#bae6fd', '#8b5cf6'], ['#fde68a', '#ec4899'],
  ['#fecdd3', '#d946ef'], ['#c7d2fe', '#5b21b6'], ['#a7f3d0', '#0d9488'], ['#f5d0fe', '#7c3aed'], ['#fed7aa', '#e11d48'],
];

function normalize(spec = {}) {
  const seedSrc = spec.seed !== undefined ? String(spec.seed) : JSON.stringify(spec);
  const rand = makeRng(hashString(seedSrc));
  const pick = (arr) => arr[Math.floor(rand() * arr.length) % arr.length];
  const oneOf = (v, list, fb) => (list.includes(v) ? v : fb);
  const hairNames = Object.keys(HAIR_COLORS);
  const age = oneOf(spec.age, ['adult', 'child', 'elder'], 'adult');
  const hair = oneOf(spec.hair, HAIR_STYLES, pick(['short', 'bob', 'long', 'wavy', 'ponytail', 'messy', 'curly', 'swept', 'braid', 'bun']));
  const hairColor = color(spec.hairColor, HAIR_COLORS, age === 'elder' ? HAIR_COLORS.silver : HAIR_COLORS[pick(hairNames)]);
  const feminine = spec.feminine !== undefined ? !!spec.feminine : !['short', 'spiky', 'slick', 'swept', 'shaggy', 'messy', 'helmet', 'none'].includes(hair);
  const skin = color(spec.skin, SKIN_TONES, SKIN_TONES[pick(['porcelain', 'fair', 'light', 'warm', 'tan', 'olive', 'brown', 'deep'])]);
  const accent = color(spec.accent, HAIR_COLORS, toHex(parseHex(pick(BG_PAIRS)[1])));
  const bgPair = Array.isArray(spec.bg) && spec.bg.length === 2 ? spec.bg : pick(BG_PAIRS);
  const bg = [color(bgPair[0], null, '#9aa7ff'), color(bgPair[1], null, '#5b6cf0')];
  const defaultBangs = {
    short: 'messy', bob: 'straight', long: 'straight', wavy: 'swept', hime: 'blunt', twintails: 'straight', ponytail: 'swept',
    sidetail: 'swept', bun: 'parted', buns: 'straight', braid: 'parted', spiky: 'spiky', messy: 'messy', curly: 'curly',
    afro: 'curly', swept: 'swept', slick: 'slick', shaggy: 'messy', helmet: 'slick', none: 'slick',
  }[hair];
  const s = {
    seed: seedSrc,
    rand,
    age,
    face: oneOf(spec.face, ['oval', 'round', 'sharp', 'square'], age === 'child' ? 'round' : 'oval'),
    skin,
    hair,
    hairColor,
    bangs: oneOf(spec.bangs, ['straight', 'swept', 'parted', 'spiky', 'messy', 'slick', 'blunt', 'curly', 'side'], defaultBangs),
    eyes: oneOf(spec.eyes, EYE_STYLES, 'round'),
    eyeColor: color(spec.eyeColor, EYE_COLORS, EYE_COLORS[pick(Object.keys(EYE_COLORS))]),
    brows: oneOf(spec.brows, ['soft', 'straight', 'angry', 'raised', 'thick'], feminine ? 'soft' : 'straight'),
    mouth: oneOf(spec.mouth, MOUTHS, pick(['smile', 'smile', 'open', 'o', 'cat'])),
    beard: oneOf(spec.beard, ['none', 'stubble', 'short', 'full', 'mustache'], 'none'),
    ears: oneOf(spec.ears, ['human', 'elf', 'robot'], 'human'),
    outfit: oneOf(spec.outfit, OUTFITS, pick(['tee', 'hoodie', 'cardigan', 'jacket', 'dress', 'turtleneck'])),
    outfitColor: color(spec.outfitColor, HAIR_COLORS, toHex(parseHex(pick(BG_PAIRS)[0]).map((v) => v * 0.8))),
    accent,
    acc: Array.isArray(spec.acc) ? spec.acc.filter((a) => ACCESSORIES.includes(a)) : [],
    bg,
    pattern: oneOf(spec.pattern, PATTERNS, pick(['dots', 'stars', 'notes', 'waves', 'bokeh', 'rings'])),
    blush: spec.blush !== undefined ? !!spec.blush : age === 'child' || feminine,
    lips: !!spec.lips,
    feminine,
    group: spec.group && typeof spec.group === 'object' ? spec.group : null,
  };
  return s;
}

// ------------------------------------------------------------------ geometry

function geometry(age) {
  const g = { cx: 80, hw: 28, chin: 104, eyeY: 79, eyeDX: 13.5, ew: 7, eh: 8.5, browY: 66.5, noseY: 89, mouthY: 96.5, neckW: 8.8, sy: 118, by: 0 };
  if (age === 'child') Object.assign(g, { hw: 30, chin: 101, eyeY: 81.5, eyeDX: 14, ew: 7.8, eh: 9.4, browY: 69, noseY: 90.5, mouthY: 95.5, neckW: 7.8, sy: 120, by: 2 });
  if (age === 'elder') Object.assign(g, { ew: 6.6, eh: 6.9, eyeY: 80, browY: 67.5 });
  g.L = g.cx - g.hw;
  g.R = g.cx + g.hw;
  return g;
}

function facePath(g, shape) {
  const { L, R, cx, chin } = g;
  const top = 38;
  if (shape === 'round') return D`M${L},62 C${L},${top} ${R},${top} ${R},62 L${R},76 C${R},${chin - 5} ${cx + 18},${chin} ${cx},${chin} C${cx - 18},${chin} ${L},${chin - 5} ${L},76 Z`;
  if (shape === 'sharp') return D`M${L},62 C${L},${top} ${R},${top} ${R},62 L${R},75 C${R - 1},${chin - 15} ${cx + 8},${chin - 1.5} ${cx},${chin + 1} C${cx - 8},${chin - 1.5} ${L + 1},${chin - 15} ${L},75 Z`;
  if (shape === 'square') return D`M${L},62 C${L},${top} ${R},${top} ${R},62 L${R},84 C${R},${chin - 5} ${cx + 13},${chin} ${cx},${chin} C${cx - 13},${chin} ${L},${chin - 5} ${L},84 Z`;
  return D`M${L},62 C${L},${top} ${R},${top} ${R},62 L${R},76 C${R},${chin - 12} ${cx + 13},${chin - 1} ${cx},${chin} C${cx - 13},${chin - 1} ${L},${chin - 12} ${L},76 Z`;
}

const torsoPath = (g) => D`M8,232 L8,168 C10,${g.sy + 18} 42,${g.sy + 1} 80,${g.sy} C118,${g.sy + 1} 150,${g.sy + 18} 152,168 L152,232 Z`;

// ------------------------------------------------------------------ gradients

function linear(id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  return el('linearGradient', { id, x1, y1, x2, y2 }, stops.map(([o, c, op]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': op })).join(''));
}
function radial(id, stops, cx = 0.5, cy = 0.5, r = 0.5) {
  return el('radialGradient', { id, cx, cy, r }, stops.map(([o, c, op]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': op })).join(''));
}

// ------------------------------------------------------------------ hair

/** Bang edge: list of [dx, y] points from the right temple to the left temple (alternating valley/tip). */
function bangEdge(s, g) {
  const by = g.by;
  const j = (amt) => (s.rand() - 0.5) * 2 * amt;
  let pts;
  switch (s.bangs) {
    case 'swept':
      pts = [[34, 78], [31, 70], [27, 47], [15, 63], [12, 45], [-1, 66], [-4, 47], [-17, 69], [-20, 52], [-29, 74], [-34, 78]];
      break;
    case 'parted':
      pts = [[34, 80], [31, 76], [25, 58], [17, 63], [9, 47], [3, 54], [0, 40], [-3, 54], [-9, 47], [-17, 63], [-25, 58], [-31, 76], [-34, 80]];
      break;
    case 'spiky':
      pts = [[34, 76], [31, 73], [26, 52], [20, 69], [14, 50], [6, 71], [0, 50], [-8, 70], [-14, 50], [-21, 68], [-26, 52], [-31, 73], [-34, 76]];
      break;
    case 'messy':
      pts = [[34, 78], [31, 71 + j(2)], [26, 53], [20, 65 + j(3)], [13, 52], [5, 66 + j(3)], [-1, 51], [-9, 67 + j(3)], [-15, 52], [-22, 65 + j(3)], [-27, 54], [-31, 72 + j(2)], [-34, 78]];
      break;
    case 'blunt':
      return { blunt: true, pts: [[34, 80], [33, 65], [-33, 65], [-34, 80]].map(([x, y]) => [x, y + by]) };
    case 'slick':
      return { slick: true, pts: [] };
    case 'curly':
      return { curly: true, pts: [] };
    case 'side':
      pts = [[34, 80], [27, 95], [18, 60], [7, 73], [-2, 50], [-13, 62], [-19, 49], [-28, 64], [-34, 74]];
      break;
    default: // straight
      pts = [[34, 78], [31, 70], [27, 52], [21, 63], [16, 52], [10, 64], [5, 52], [-1, 64], [-6, 52], [-12, 64], [-17, 52], [-23, 63], [-28, 53], [-31, 70], [-34, 78]];
  }
  return { pts: pts.map(([x, y]) => [x, y + by]) };
}

function bangsPath(s, g) {
  const { cx } = g;
  const e = bangEdge(s, g);
  const top = 20 + g.by;
  const dome = D`M${cx - 34},${78 + g.by} C${cx - 39},${top + 10} ${cx - 15},${top} ${cx},${top} C${cx + 15},${top} ${cx + 39},${top + 10} ${cx + 34},${78 + g.by}`;
  if (e.slick) return `${dome} ` + D`C${cx + 32},${52 + g.by} ${cx + 17},${42 + g.by} ${cx + 5},${43 + g.by} C${cx - 10},${44 + g.by} ${cx - 31},${49 + g.by} ${cx - 34},${78 + g.by} Z`;
  if (e.curly) {
    let d = dome;
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x0 = cx + 34 - (68 / n) * i;
      const x1 = cx + 34 - (68 / n) * (i + 1);
      const yb = 58 + g.by + Math.abs(i - (n - 1) / 2) * 2.4;
      d += D` Q${(x0 + x1) / 2},${yb + 9} ${x1},${yb}`;
    }
    return `${d} L${fmt(cx - 34)},${fmt(78 + g.by)} Z`;
  }
  if (e.blunt) return `${dome} ${e.pts.map(([x, y]) => `L${fmt(cx + x)},${fmt(y)}`).join(' ')} Z`;
  let d = dome;
  const pts = e.pts;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const tip = i % 2 === 1; // odd index = tip
    const c = tip ? [ax + (bx - ax) * 0.18, ay + (by - ay) * 0.8] : [ax + (bx - ax) * 0.82, ay + (by - ay) * 0.22];
    d += D` Q${cx + c[0]},${c[1]} ${cx + bx},${by}`;
  }
  return `${d} Z`;
}

function hairBack(s, g, P) {
  const { cx } = g;
  const fill = `url(#${P}hb)`;
  const stroke = shade(s.hairColor, -0.42);
  const o = { fill, stroke, 'stroke-width': 1.2, 'stroke-linejoin': 'round' };
  const out = [];
  const dome = D`M${cx - 36},82 C${cx - 44},34 ${cx - 22},16 ${cx},16 C${cx + 22},16 ${cx + 44},34 ${cx + 36},82 Z`;
  switch (s.hair) {
    case 'none':
    case 'helmet':
      break;
    case 'short':
    case 'swept':
    case 'slick':
      out.push(path(D`M${cx - 35},88 C${cx - 44},36 ${cx - 22},16 ${cx},16 C${cx + 22},16 ${cx + 44},36 ${cx + 35},88 C${cx + 26},96 ${cx - 26},96 ${cx - 35},88 Z`, o));
      break;
    case 'messy':
    case 'shaggy': {
      const len = s.hair === 'shaggy' ? 126 : 104;
      let d = D`M${cx - 37},70 C${cx - 46},24 ${cx + 46},24 ${cx + 37},70`;
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const x = cx + 40 - (80 / n) * i;
        const y = len - Math.abs(i - n / 2) * 3 + (s.rand() - 0.5) * 6;
        d += D` L${x + 2},${y - 14} L${x - 3},${y}`;
      }
      out.push(path(`${d} Z`, o));
      break;
    }
    case 'spiky': {
      let d = '';
      const n = 13;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (0.92 + (1.16 * i) / n);
        const r1 = 36;
        const r2 = 48 + (s.rand() - 0.5) * 8;
        const mid = a + (Math.PI * 1.16) / n / 2;
        const p1 = [cx + Math.cos(a) * r1, 62 + Math.sin(a) * r1];
        const p2 = [cx + Math.cos(mid) * r2, 62 + Math.sin(mid) * r2];
        d += i === 0 ? D`M${p1[0]},${p1[1]}` : D` L${p1[0]},${p1[1]}`;
        if (i < n) d += D` L${p2[0]},${p2[1]}`;
      }
      out.push(path(D`${d} L${cx + 34},92 L${cx - 34},92 Z`, o));
      break;
    }
    case 'bob':
      out.push(path(D`M${cx - 37},70 C${cx - 46},18 ${cx + 46},18 ${cx + 37},70 L${cx + 41},109 Q${cx + 31},116 ${cx + 18},109 L${cx - 18},109 Q${cx - 31},116 ${cx - 41},109 Z`, o));
      break;
    case 'long':
    case 'hime':
      out.push(path(D`M${cx - 37},66 C${cx - 47},16 ${cx + 47},16 ${cx + 37},66 C${cx + 43},96 ${cx + 50},128 ${cx + 48},176 L${cx - 48},176 C${cx - 50},128 ${cx - 43},96 ${cx - 37},66 Z`, o));
      break;
    case 'wavy': {
      let d = D`M${cx - 37},66 C${cx - 47},16 ${cx + 47},16 ${cx + 37},66`;
      for (let i = 0; i < 4; i++) {
        const y0 = 66 + i * 26;
        d += D` Q${cx + 52},${y0 + 8} ${cx + 44},${y0 + 16} Q${cx + 38},${y0 + 22} ${cx + 47},${y0 + 26}`;
      }
      d += D` L${cx - 47},170`;
      for (let i = 3; i >= 0; i--) {
        const y0 = 66 + i * 26;
        d += D` Q${cx - 38},${y0 + 22} ${cx - 44},${y0 + 16} Q${cx - 52},${y0 + 8} ${cx - 37},${y0}`;
      }
      out.push(path(`${d} Z`, o));
      break;
    }
    case 'curly':
    case 'afro': {
      const big = s.hair === 'afro';
      const R = big ? 50 : 40;
      const cy = big ? 58 : 62;
      const n = big ? 14 : 12;
      out.push(circle(cx, cy, R - 6, { fill, stroke: 'none' }));
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.78 + (1.44 * i) / (n - 1));
        const r = big ? 16 : 12.5;
        out.push(circle(cx + Math.cos(a) * (R - r * 0.55), cy + Math.sin(a) * (R - r * 0.55), r, o));
      }
      out.push(circle(cx, cy, R - 8, { fill, stroke: 'none' }));
      if (!big) out.push(path(D`M${cx - 38},70 L${cx - 36},100 Q${cx},106 ${cx + 36},100 L${cx + 38},70 Z`, { fill }));
      break;
    }
    case 'twintails':
    case 'sidetail': {
      out.push(path(dome, o));
      const tail = D`M${cx - 28},44 C${cx - 58},36 ${cx - 72},84 ${cx - 62},136 C${cx - 58},158 ${cx - 50},172 ${cx - 38},180 C${cx - 46},160 ${cx - 44},146 ${cx - 46},128 C${cx - 50},96 ${cx - 40},66 ${cx - 22},54 Z`;
      out.push(path(tail, o));
      if (s.hair === 'twintails') out.push(path(mirror(tail, cx), o));
      break;
    }
    case 'ponytail': {
      out.push(path(dome, o));
      out.push(path(D`M${cx + 20},30 C${cx + 58},22 ${cx + 70},74 ${cx + 60},126 C${cx + 56},146 ${cx + 48},156 ${cx + 40},162 C${cx + 46},140 ${cx + 50},110 ${cx + 46},84 C${cx + 44},64 ${cx + 36},50 ${cx + 18},46 Z`, o));
      break;
    }
    case 'bun':
      out.push(path(dome, o));
      out.push(circle(cx, 14, 15, o));
      out.push(path(D`M${cx - 9},8 Q${cx},4 ${cx + 9},10 M${cx - 10},17 Q${cx},12 ${cx + 10},19`, { fill: 'none', stroke, 'stroke-width': 1, opacity: 0.6 }));
      break;
    case 'buns':
      out.push(path(dome, o));
      out.push(circle(cx - 29, 26, 13, o));
      out.push(circle(cx + 29, 26, 13, o));
      break;
    case 'braid':
      out.push(path(D`M${cx - 37},70 C${cx - 46},18 ${cx + 46},18 ${cx + 37},70 L${cx + 38},100 Q${cx},108 ${cx - 38},100 Z`, o));
      break;
    default:
      out.push(path(dome, o));
  }
  return out.join('');
}

/** Hair strands drawn in front of the torso (locks over the shoulders, braids). */
function hairOverShoulders(s, g, P) {
  const { cx } = g;
  const fill = `url(#${P}h)`;
  const o = { fill, stroke: shade(s.hairColor, -0.42), 'stroke-width': 1.1, 'stroke-linejoin': 'round' };
  if (s.hair === 'long' || s.hair === 'wavy') {
    const lock = D`M${cx - 36},70 C${cx - 41},100 ${cx - 47},126 ${cx - 45},154 Q${cx - 39},146 ${cx - 34},157 Q${cx - 32},145 ${cx - 27},151 C${cx - 30},122 ${cx - 27},96 ${cx - 25},74 Z`;
    return path(lock, o) + path(mirror(lock, cx), o);
  }
  if (s.hair === 'hime') {
    const lock = D`M${cx - 37},68 L${cx - 40},150 L${cx - 27},150 L${cx - 26},72 Z`;
    return path(lock, o) + path(mirror(lock, cx), o);
  }
  if (s.hair === 'braid') {
    let out = '';
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const x = cx - 31 - t * 9 + (i % 2 ? 1.6 : -1.6);
      const y = 96 + i * 9;
      out += ellipse(x, y, 7.2 - t * 1.2, 6.2, { ...o, transform: `rotate(${i % 2 ? 18 : -18} ${fmt(x)} ${fmt(y)})` });
    }
    out += path(D`M${cx - 44},157 L${cx - 40},${168} L${cx - 36},157 Z`, o);
    out += ellipse(cx - 40, 155, 4.5, 2.6, { fill: s.accent });
    return out;
  }
  return '';
}

function sidelocks(s, g) {
  const { cx, by } = g;
  const o = { fill: s.hairColor, stroke: shade(s.hairColor, -0.42), 'stroke-width': 1.1, 'stroke-linejoin': 'round' };
  const longish = ['long', 'wavy', 'twintails', 'bob', 'sidetail', 'ponytail', 'braid', 'bun', 'buns'];
  let lock = '';
  if (s.hair === 'hime') lock = D`M${cx - 35},${64 + by} L${cx - 36},${100 + by} L${cx - 26},${100 + by} L${cx - 26},${66 + by} Z`;
  else if (longish.includes(s.hair)) {
    const end = s.hair === 'bob' ? 102 : s.hair === 'bun' || s.hair === 'ponytail' ? 96 : 110;
    lock = D`M${cx - 35},${62 + by} C${cx - 39},${84 + by} ${cx - 37},${98 + by} ${cx - 31},${end + by} C${cx - 30},${96 + by} ${cx - 28},${82 + by} ${cx - 25},${66 + by} Z`;
  } else if (['short', 'messy', 'spiky', 'swept', 'shaggy', 'slick'].includes(s.hair)) {
    lock = D`M${cx - 35},${66 + by} L${cx - 34},${88 + by} L${cx - 30},${82 + by} L${cx - 29},${66 + by} Z`;
  }
  return lock ? path(lock, o) + path(mirror(lock, cx), o) : '';
}

function hairFront(s, g, P) {
  const { cx, by } = g;
  if (s.hair === 'none') return '';
  const stroke = shade(s.hairColor, -0.42);
  if (s.hair === 'helmet') {
    const d = D`M${cx - 35},${80 + by} C${cx - 40},${28 + by} ${cx - 15},${16 + by} ${cx},${16 + by} C${cx + 15},${16 + by} ${cx + 40},${28 + by} ${cx + 35},${80 + by} L${cx + 31},${80 + by} C${cx + 30},${50 + by} ${cx - 30},${50 + by} ${cx - 31},${80 + by} Z`;
    return path(d, { fill: `url(#${P}h)`, stroke, 'stroke-width': 1.2 })
      + path(D`M${cx},${17 + by} L${cx},${52 + by}`, { stroke: shade(s.hairColor, -0.25), 'stroke-width': 1.4, fill: 'none' })
      + circle(cx - 24, 62 + by, 1.6, { fill: shade(s.hairColor, 0.5) }) + circle(cx + 24, 62 + by, 1.6, { fill: shade(s.hairColor, 0.5) })
      + path(D`M${cx - 22},${32 + by} Q${cx - 10},${23 + by} ${cx + 4},${24 + by}`, { stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45 });
  }
  if (s.hair === 'curly' || s.hair === 'afro') {
    // A row of curls along the hairline over the cloud.
    let out = '';
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x = cx - 26 + (52 / (n - 1)) * i;
      const y = 52 + by - Math.sin((i / (n - 1)) * Math.PI) * 6;
      out += circle(x, y, 9.5, { fill: `url(#${P}h)`, stroke, 'stroke-width': 1.1 });
    }
    out += path(D`M${cx - 18},${34 + by} Q${cx},${26 + by} ${cx + 18},${34 + by}`, { stroke: shade(s.hairColor, 0.38), 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none', opacity: 0.4 });
    return out;
  }
  const d = bangsPath(s, g);
  let out = path(d, { fill: `url(#${P}h)`, stroke, 'stroke-width': 1.2, 'stroke-linejoin': 'round' });
  if (s.hair === 'swept') {
    // Volume swept up and back.
    out += path(D`M${cx - 30},${44 + by} C${cx - 26},${8 + by} ${cx + 30},${4 + by} ${cx + 34},${40 + by} C${cx + 18},${26 + by} ${cx - 8},${26 + by} ${cx - 30},${44 + by} Z`, { fill: `url(#${P}h)`, stroke, 'stroke-width': 1.1 });
  }
  // Angel-ring highlight and a few strand lines.
  const hl = shade(s.hairColor, luminance(s.hairColor) > 0.6 ? 0.6 : 0.42);
  out += path(D`M${cx - 25},${38 + by} Q${cx},${27 + by} ${cx + 25},${38 + by}`, { stroke: hl, 'stroke-width': 3.4, 'stroke-linecap': 'round', fill: 'none', opacity: 0.55 });
  out += path(D`M${cx - 30},${46 + by} L${cx - 27},${43 + by} M${cx + 27},${43 + by} L${cx + 30},${46 + by}`, { stroke: hl, 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45 });
  if (s.bangs !== 'slick' && s.bangs !== 'blunt') {
    out += path(D`M${cx - 6},${34 + by} Q${cx - 9},${44 + by} ${cx - 8},${52 + by} M${cx + 12},${34 + by} Q${cx + 12},${42 + by} ${cx + 14},${50 + by}`, { stroke, 'stroke-width': 0.9, fill: 'none', opacity: 0.45 });
  } else if (s.bangs === 'slick') {
    out += path(D`M${cx + 6},${42 + by} Q${cx - 13},${43 + by} ${cx - 25},${58 + by} Q${cx - 12},${49 + by} ${cx + 2},${49 + by} Z`, { fill: `url(#${P}h)`, stroke, 'stroke-width': 1 });
    out += path(D`M${cx - 18},${46 + by} Q${cx - 10},${30 + by} ${cx + 6},${26 + by} M${cx + 2},${46 + by} Q${cx + 10},${32 + by} ${cx + 24},${32 + by}`, { stroke, 'stroke-width': 0.9, fill: 'none', opacity: 0.5 });
  }
  return out;
}

// ------------------------------------------------------------------ face features

function eye(s, g, side, style, P) {
  const ex = g.cx + side * g.eyeDX;
  const ey = g.eyeY;
  let w = g.ew;
  let h = g.eh;
  const lash = mix(shade(s.hairColor, -0.65), '#1c1420', 0.55);
  const skinLine = shade(s.skin, -0.32);
  if (style === 'visor') return '';
  if (style === 'happy' || (style === 'wink' && side > 0)) {
    return path(D`M${ex - w},${ey + 1.5} Q${ex},${ey - h * 0.95} ${ex + w},${ey + 1.5}`, { stroke: lash, 'stroke-width': 2.4, fill: 'none', 'stroke-linecap': 'round' })
      + (s.feminine ? path(D`M${ex + side * w},${ey + 1.5} L${ex + side * (w + 2.4)},${ey - 0.6}`, { stroke: lash, 'stroke-width': 1.6, 'stroke-linecap': 'round' }) : '');
  }
  let tilt = 0;
  let irisK = 1;
  if (style === 'sharp' || style === 'slit') { h *= 0.74; tilt = 2.2; }
  if (style === 'gentle') { h *= 0.92; tilt = -1.1; irisK = 0.9; }
  if (style === 'small') { w *= 0.78; h *= 0.68; irisK = 0.95; }
  const out = [];
  // Sclera
  const sclera = D`M${ex - w},${ey} C${ex - w},${ey - h * 1.05} ${ex + w},${ey - h * 1.05} ${ex + w},${ey} C${ex + w},${ey + h * 1.1} ${ex - w},${ey + h * 1.1} ${ex - w},${ey} Z`;
  out.push(path(sclera, { fill: '#ffffff' }));
  // Iris + pupil
  const irx = w * 0.76 * irisK;
  const iry = h * 0.8 * irisK;
  const icy = ey + h * 0.05;
  out.push(ellipse(ex, icy, irx, iry, { fill: `url(#${P}i)`, stroke: shade(s.eyeColor, -0.55), 'stroke-width': 0.7 }));
  if (style === 'slit') out.push(ellipse(ex, icy, irx * 0.18, iry * 0.8, { fill: '#140c08' }));
  else if (style === 'glow') out.push(ellipse(ex, icy, irx * 0.5, iry * 0.55, { fill: shade(s.eyeColor, 0.6), opacity: 0.85 }));
  else out.push(ellipse(ex, icy + h * 0.06, irx * 0.46, iry * 0.48, { fill: shade(s.eyeColor, -0.68), opacity: 0.92 }));
  // Highlights
  if (style === 'star') {
    const hx = ex - w * 0.28;
    const hy = ey - h * 0.28;
    const r = w * 0.42;
    out.push(path(D`M${hx},${hy - r} Q${hx},${hy} ${hx + r},${hy} Q${hx},${hy} ${hx},${hy + r} Q${hx},${hy} ${hx - r},${hy} Q${hx},${hy} ${hx},${hy - r} Z`, { fill: '#ffffff' }));
  } else {
    out.push(ellipse(ex - w * 0.3, ey - h * 0.28, w * 0.25, w * 0.22, { fill: '#ffffff' }));
  }
  out.push(circle(ex + w * 0.32, ey + h * 0.4, w * 0.12, { fill: '#ffffff', opacity: 0.85 }));
  // Sleepy lid
  if (style === 'sleepy') {
    out.push(path(D`M${ex - w - 1.5},${ey - h * 1.4} L${ex + w + 1.5},${ey - h * 1.4} L${ex + w + 1.5},${ey - h * 0.12} Q${ex},${ey - h * 0.42} ${ex - w - 1.5},${ey - h * 0.12} Z`, { fill: s.skin }));
    out.push(path(D`M${ex - w - 0.8},${ey - h * 0.1} Q${ex},${ey - h * 0.46} ${ex + w + 0.8},${ey - h * 0.1}`, { stroke: lash, 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }));
  } else {
    // Upper lash line (outer corner lifted by tilt)
    const ix = ex - side * (w + 0.8);
    const ox = ex + side * (w + 1);
    const iy = ey - h * 0.16 + tilt * 0.4;
    const oy = ey - h * 0.22 - tilt;
    out.push(path(D`M${ix},${iy} C${ex - side * w * 0.6},${ey - h * 1.02} ${ex + side * w * 0.6},${ey - h * 1.02 - tilt * 0.4} ${ox},${oy}`, { stroke: lash, 'stroke-width': s.feminine ? 2.5 : 2.1, fill: 'none', 'stroke-linecap': 'round' }));
    if (s.feminine) out.push(path(D`M${ox},${oy} L${ox + side * 2.4},${oy - 2.2}`, { stroke: lash, 'stroke-width': 1.7, 'stroke-linecap': 'round' }));
    out.push(path(D`M${ex + side * w * 0.3},${ey + h * 0.88} Q${ex + side * w * 0.82},${ey + h * 0.72} ${ex + side * (w + 0.3)},${ey + h * 0.2}`, { stroke: lash, 'stroke-width': 0.9, fill: 'none', opacity: 0.6, 'stroke-linecap': 'round' }));
    out.push(path(D`M${ex - w * 0.7},${ey - h * 1.12 - tilt * 0.2} Q${ex},${ey - h * 1.34 - tilt * 0.5} ${ex + side * w * 0.85},${ey - h * 1.0 - tilt}`, { stroke: skinLine, 'stroke-width': 0.8, fill: 'none', opacity: 0.55 }));
  }
  return out.join('');
}

function visor(s, g) {
  const { cx, eyeY } = g;
  const x0 = cx - g.eyeDX - g.ew - 5;
  const x1 = cx + g.eyeDX + g.ew + 5;
  const glow = s.eyeColor;
  return el('rect', { x: x0, y: eyeY - 6.5, width: x1 - x0, height: 13, rx: 6.5, fill: '#1a1d26', stroke: shade(s.skin, -0.45), 'stroke-width': 1 })
    + el('rect', { x: x0 + 3, y: eyeY - 2.5, width: x1 - x0 - 6, height: 5, rx: 2.5, fill: glow, opacity: 0.35 })
    + path(D`M${cx - g.eyeDX - 5},${eyeY} L${cx - g.eyeDX + 5},${eyeY} M${cx + g.eyeDX - 5},${eyeY} L${cx + g.eyeDX + 5},${eyeY}`, { stroke: shade(glow, 0.55), 'stroke-width': 2.6, 'stroke-linecap': 'round' })
    + path(D`M${x0 + 5},${eyeY - 4} L${x0 + 14},${eyeY - 4}`, { stroke: '#ffffff', 'stroke-width': 1, opacity: 0.5, 'stroke-linecap': 'round' });
}

function brows(s, g) {
  const c = shade(s.hairColor, luminance(s.hairColor) > 0.5 ? -0.45 : -0.28);
  let out = '';
  for (const side of [-1, 1]) {
    const ex = g.cx + side * g.eyeDX;
    const y = g.browY + (s.eyes === 'sharp' ? 0.5 : 0);
    const ix = ex - side * g.ew * 0.85;
    const ox = ex + side * g.ew * 1.05;
    let iy = y;
    let oy = y + 0.6;
    let lift = -2.2;
    let width = 1.7;
    if (s.brows === 'straight') { lift = -0.6; width = 2; }
    if (s.brows === 'angry') { iy = y + 2.6; oy = y - 1.2; lift = -0.4; width = 2.3; }
    if (s.brows === 'raised') { iy = y - 2.2; oy = y + 1.2; lift = -1.2; }
    if (s.brows === 'thick') { lift = -1; width = 3.2; }
    out += path(D`M${ix},${iy} Q${ex},${Math.min(iy, oy) + lift} ${ox},${oy}`, { stroke: c, 'stroke-width': width, fill: 'none', 'stroke-linecap': 'round' });
  }
  return out;
}

function mouth(s, g) {
  const { cx } = g;
  const my = g.mouthY;
  const line = mix(shade(s.skin, -0.55), '#8c2f3c', 0.45);
  const dark = '#6e2533';
  const tongue = '#ec7d8d';
  const o = { stroke: line, 'stroke-width': 1.5, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  switch (s.mouth) {
    case 'open':
      return path(D`M${cx - 5},${my - 1.2} Q${cx},${my + 8} ${cx + 5},${my - 1.2} Q${cx},${my + 0.6} ${cx - 5},${my - 1.2} Z`, { fill: dark, stroke: line, 'stroke-width': 0.9, 'stroke-linejoin': 'round' })
        + ellipse(cx, my + 3.6, 2.6, 1.5, { fill: tongue });
    case 'o':
      return ellipse(cx, my + 1.2, 3.3, 4.1, { fill: dark, stroke: line, 'stroke-width': 0.9 }) + ellipse(cx, my + 3.4, 2.1, 1.3, { fill: tongue });
    case 'grin':
      return path(D`M${cx - 7},${my - 1.5} Q${cx},${my + 9.5} ${cx + 7},${my - 1.5} Z`, { fill: dark, stroke: line, 'stroke-width': 0.9, 'stroke-linejoin': 'round' })
        + path(D`M${cx - 6.2},${my - 1} L${cx + 6.2},${my - 1} Q${cx},${my + 2.6} ${cx - 6.2},${my - 1} Z`, { fill: '#ffffff' })
        + ellipse(cx, my + 4.6, 3, 1.4, { fill: tongue });
    case 'cat':
      return path(D`M${cx - 5.5},${my - 0.5} Q${cx - 2.7},${my + 3.2} ${cx},${my} Q${cx + 2.7},${my + 3.2} ${cx + 5.5},${my - 0.5}`, o);
    case 'neutral':
      return path(D`M${cx - 4},${my + 0.8} Q${cx},${my + 1.8} ${cx + 4},${my + 0.8}`, o);
    case 'fang':
      return path(D`M${cx - 6},${my - 0.5} Q${cx},${my + 4.5} ${cx + 6},${my - 0.5}`, o)
        + path(D`M${cx + 2},${my + 1.6} L${cx + 3.2},${my + 4.2} L${cx + 4.2},${my + 1.2} Z`, { fill: '#ffffff', stroke: line, 'stroke-width': 0.5 });
    case 'smirk':
      return path(D`M${cx - 5},${my + 1} Q${cx + 1},${my + 2.6} ${cx + 5.5},${my - 1.6}`, o);
    case 'grille':
      return el('rect', { x: cx - 7, y: my - 2.5, width: 14, height: 6, rx: 2, fill: '#2a2f3a', stroke: shade(s.skin, -0.45), 'stroke-width': 0.8 })
        + path(D`M${cx - 3.5},${my - 1.5} L${cx - 3.5},${my + 2.5} M${cx},${my - 1.5} L${cx},${my + 2.5} M${cx + 3.5},${my - 1.5} L${cx + 3.5},${my + 2.5}`, { stroke: s.eyeColor, 'stroke-width': 1, opacity: 0.8 });
    default: // smile
      return path(D`M${cx - 5.5},${my - 0.6} Q${cx},${my + 4.4} ${cx + 5.5},${my - 0.6}`, o)
        + (s.lips ? path(D`M${cx - 3.6},${my + 2.4} Q${cx},${my + 4.2} ${cx + 3.6},${my + 2.4}`, { stroke: '#c9566a', 'stroke-width': 1, fill: 'none', opacity: 0.6 }) : '');
  }
}

function beard(s, g) {
  const { cx, L, R, chin, mouthY } = g;
  const c = s.hairColor;
  const o = { fill: c, stroke: shade(c, -0.4), 'stroke-width': 1, 'stroke-linejoin': 'round' };
  switch (s.beard) {
    case 'stubble':
      return path(D`M${L + 1},80 C${L + 1},${chin - 8} ${cx - 13},${chin} ${cx},${chin} C${cx + 13},${chin} ${R - 1},${chin - 8} ${R - 1},80 C${R - 6},90 ${cx + 9},${mouthY - 3} ${cx},${mouthY - 3} C${cx - 9},${mouthY - 3} ${L + 6},90 ${L + 1},80 Z`, { fill: c, opacity: 0.22 });
    case 'short':
      return path(D`M${L + 0.5},78 C${L + 1},${chin - 2} ${cx - 13},${chin + 6} ${cx},${chin + 6} C${cx + 13},${chin + 6} ${R - 1},${chin - 2} ${R - 0.5},78 C${R - 5},90 ${cx + 10},${mouthY - 4} ${cx},${mouthY - 4.5} C${cx - 10},${mouthY - 4} ${L + 5},90 ${L + 0.5},78 Z`, o);
    case 'full':
      return path(D`M${L},74 C${L - 2},${chin + 4} ${cx - 16},${chin + 20} ${cx},${chin + 22} C${cx + 16},${chin + 20} ${R + 2},${chin + 4} ${R},74 C${R - 5},90 ${cx + 10},${mouthY - 5} ${cx},${mouthY - 5.5} C${cx - 10},${mouthY - 5} ${L + 5},90 ${L},74 Z`, o)
        + path(D`M${cx - 6},${chin + 6} Q${cx - 4},${chin + 14} ${cx - 2},${chin + 18} M${cx + 5},${chin + 5} Q${cx + 4},${chin + 13} ${cx + 3},${chin + 17}`, { stroke: shade(c, -0.3), 'stroke-width': 0.9, fill: 'none', opacity: 0.6 });
    case 'mustache':
      return path(D`M${cx - 9.5},${mouthY - 0.8} Q${cx - 5},${mouthY - 6.5} ${cx},${mouthY - 3.6} Q${cx + 5},${mouthY - 6.5} ${cx + 9.5},${mouthY - 0.8} Q${cx + 4.5},${mouthY - 3} ${cx},${mouthY - 2.2} Q${cx - 4.5},${mouthY - 3} ${cx - 9.5},${mouthY - 0.8} Z`, o);
    default:
      return '';
  }
}

function ears(s, g) {
  const { L, R, eyeY } = g;
  const stroke = shade(s.skin, -0.3);
  if (s.ears === 'elf') {
    const d = D`M${L + 2},${eyeY - 4} Q${L - 9},${eyeY - 12} ${L - 21},${eyeY - 25} Q${L - 13},${eyeY + 1} ${L + 1},${eyeY + 13} Z`;
    const inner = D`M${L},${eyeY - 1} Q${L - 8},${eyeY - 9} ${L - 15},${eyeY - 18} Q${L - 9},${eyeY + 1} ${L},${eyeY + 8} Z`;
    return path(d, { fill: s.skin, stroke, 'stroke-width': 1 }) + path(inner, { fill: shade(s.skin, -0.12) })
      + path(mirror(d), { fill: s.skin, stroke, 'stroke-width': 1 }) + path(mirror(inner), { fill: shade(s.skin, -0.12) });
  }
  if (s.ears === 'robot') {
    return [L - 2, R + 2].map((x) => circle(x, eyeY + 3, 7.5, { fill: shade(s.skin, -0.2), stroke: shade(s.skin, -0.45), 'stroke-width': 1 })
      + circle(x, eyeY + 3, 3.6, { fill: s.eyeColor, opacity: 0.85 })).join('');
  }
  return [L, R].map((x, i) => ellipse(x + (i ? 0.5 : -0.5), eyeY + 4, 4.3, 7, { fill: s.skin, stroke, 'stroke-width': 1 })
    + path(D`M${x + (i ? 1.5 : -1.5)},${eyeY} Q${x + (i ? 3 : -3)},${eyeY + 4} ${x + (i ? 1 : -1)},${eyeY + 8}`, { stroke, 'stroke-width': 0.8, fill: 'none', opacity: 0.6 })).join('');
}

// ------------------------------------------------------------------ outfit

function outfit(s, g, P) {
  const { cx, sy } = g;
  const oc = s.outfitColor;
  const ac = s.accent;
  const line = shade(oc, -0.42);
  const skinShadow = shade(s.skin, -0.12);
  const base = path(torsoPath(g), { fill: `url(#${P}o)`, stroke: line, 'stroke-width': 1.2 });
  const clip = `url(#${P}t)`;
  const out = [];
  const scoop = (w, depth) => path(D`M${cx - w},${sy + 0.5} Q${cx},${sy + depth} ${cx + w},${sy + 0.5} Z`, { fill: skinShadow, stroke: line, 'stroke-width': 1 });
  switch (s.outfit) {
    case 'hoodie':
      out.push(base, scoop(11, 13));
      out.push(path(D`M${cx - 26},${sy + 2} Q${cx - 14},${sy + 16} ${cx},${sy + 17} Q${cx + 14},${sy + 16} ${cx + 26},${sy + 2}`, { stroke: shade(oc, -0.2), 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round' }));
      out.push(path(D`M${cx - 6},${sy + 15} L${cx - 7.5},${sy + 36} M${cx + 6},${sy + 15} L${cx + 7.5},${sy + 36}`, { stroke: shade(oc, 0.6), 'stroke-width': 1.4, 'stroke-linecap': 'round' }));
      out.push(circle(cx - 7.5, sy + 37, 1.6, { fill: ac }), circle(cx + 7.5, sy + 37, 1.6, { fill: ac }));
      break;
    case 'suit':
    case 'tux':
    case 'coat': {
      out.push(base);
      out.push(path(D`M${cx - 13},${sy - 1} L${cx},${sy + 38} L${cx + 13},${sy - 1} Z`, { fill: s.outfit === 'coat' ? shade(ac, 0.2) : '#f3f5f9', stroke: line, 'stroke-width': 0.8 }));
      const lapel = D`M${cx - 13},${sy - 1} L${cx - 27},${sy + 6} L${cx - 18},${sy + 14} L${cx - 22},${sy + 18} L${cx - 3},${sy + 44} L${cx},${sy + 38} Z`;
      out.push(path(lapel, { fill: shade(oc, -0.18), stroke: line, 'stroke-width': 0.9 }), path(mirror(lapel, cx), { fill: shade(oc, -0.18), stroke: line, 'stroke-width': 0.9 }));
      if (s.outfit === 'suit') {
        out.push(path(D`M${cx - 3.6},${sy + 6} L${cx + 3.6},${sy + 6} L${cx + 5},${sy + 30} L${cx},${sy + 37} L${cx - 5},${sy + 30} Z`, { fill: ac, stroke: shade(ac, -0.4), 'stroke-width': 0.7 }));
        out.push(path(D`M${cx - 4.2},${sy + 0.5} L${cx + 4.2},${sy + 0.5} L${cx + 3},${sy + 7} L${cx - 3},${sy + 7} Z`, { fill: shade(ac, -0.15) }));
      } else if (s.outfit === 'tux') {
        out.push(path(D`M${cx},${sy + 5} L${cx - 9},${sy + 0.5} L${cx - 9},${sy + 9.5} Z M${cx},${sy + 5} L${cx + 9},${sy + 0.5} L${cx + 9},${sy + 9.5} Z`, { fill: ac, stroke: shade(ac, -0.4), 'stroke-width': 0.7, 'stroke-linejoin': 'round' }));
        out.push(circle(cx, sy + 5, 2.2, { fill: shade(ac, -0.2) }));
      } else {
        out.push(path(D`M${cx - 20},${sy - 4} L${cx - 11},${sy + 4} L${cx},${sy - 2} L${cx + 11},${sy + 4} L${cx + 20},${sy - 4} L${cx + 13},${sy - 8} L${cx - 13},${sy - 8} Z`, { fill: shade(oc, -0.1), stroke: line, 'stroke-width': 0.9 }));
        out.push(circle(cx - 6, sy + 28, 1.5, { fill: shade(oc, 0.35) }), circle(cx - 6, sy + 36, 1.5, { fill: shade(oc, 0.35) }));
      }
      break;
    }
    case 'dress':
      out.push(base);
      out.push(path(D`M${cx - 21},${sy + 1.5} Q${cx},${sy + 27} ${cx + 21},${sy + 1.5} Z`, { fill: skinShadow }));
      out.push(path(D`M${cx - 22},${sy + 1.5} Q${cx},${sy + 28} ${cx + 22},${sy + 1.5}`, { stroke: ac, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round' }));
      out.push(path(D`M${cx - 4},${sy + 5} Q${cx},${sy + 15} ${cx + 4},${sy + 5}`, { stroke: shade(ac, 0.4), 'stroke-width': 0.9, fill: 'none' }));
      out.push(circle(cx, sy + 16, 2.2, { fill: shade(ac, 0.45), stroke: shade(ac, -0.3), 'stroke-width': 0.6 }));
      break;
    case 'sailor': {
      out.push(base, scoop(10, 12));
      const collar = D`M${cx - 36},${sy + 9} L${cx},${sy + 36} L${cx + 36},${sy + 9} L${cx + 22},${sy - 2} L${cx},${sy + 22} L${cx - 22},${sy - 2} Z`;
      out.push(path(collar, { fill: ac, stroke: shade(ac, -0.4), 'stroke-width': 1, 'stroke-linejoin': 'round' }));
      out.push(path(D`M${cx - 31},${sy + 9.5} L${cx},${sy + 31} L${cx + 31},${sy + 9.5}`, { stroke: '#ffffff', 'stroke-width': 1.2, fill: 'none' }));
      out.push(path(D`M${cx},${sy + 30} L${cx - 9},${sy + 25} L${cx - 7},${sy + 38} Z M${cx},${sy + 30} L${cx + 9},${sy + 25} L${cx + 7},${sy + 38} Z`, { fill: '#e04a5f', stroke: '#9e2a3c', 'stroke-width': 0.7 }));
      break;
    }
    case 'robe':
      out.push(base, scoop(9, 11));
      for (const side of [-1, 1]) {
        out.push(path(D`M${cx + side * 11},${sy + 1} L${cx + side * 22},${sy + 1} L${cx + side * 21},240 L${cx + side * 10},240 Z`, { fill: ac, stroke: shade(ac, -0.35), 'stroke-width': 0.8, 'clip-path': clip }));
        out.push(path(D`M${cx + side * 16.5},${sy + 12} L${cx + side * 16.5},${sy + 22} M${cx + side * 12.5},${sy + 17} L${cx + side * 20.5},${sy + 17}`, { stroke: shade(ac, 0.6), 'stroke-width': 1.3 }));
      }
      out.push(path(D`M${cx - 12},${sy} Q${cx},${sy + 9} ${cx + 12},${sy}`, { stroke: shade(oc, 0.35), 'stroke-width': 2, fill: 'none' }));
      break;
    case 'jacket': {
      out.push(base);
      out.push(path(D`M${cx - 15},${sy - 0.5} L${cx - 10},240 L${cx + 10},240 L${cx + 15},${sy - 0.5} Q${cx},${sy + 8} ${cx - 15},${sy - 0.5} Z`, { fill: ac, stroke: line, 'stroke-width': 0.8 }));
      out.push(scoop(9, 10));
      const lapel = D`M${cx - 15},${sy - 1.5} L${cx - 31},${sy + 6} L${cx - 22},${sy + 13} L${cx - 13},${sy + 36} Z`;
      out.push(path(lapel, { fill: shade(oc, 0.12), stroke: line, 'stroke-width': 0.9 }), path(mirror(lapel, cx), { fill: shade(oc, 0.12), stroke: line, 'stroke-width': 0.9 }));
      out.push(path(D`M${cx - 42},${sy + 22} Q${cx - 36},${sy + 14} ${cx - 28},${sy + 13} M${cx + 42},${sy + 22} Q${cx + 36},${sy + 14} ${cx + 28},${sy + 13}`, { stroke: shade(oc, 0.4), 'stroke-width': 1.6, fill: 'none', opacity: 0.6, 'stroke-linecap': 'round' }));
      break;
    }
    case 'turtleneck':
      out.push(base);
      out.push(path(D`M${cx - 30},${sy + 14} Q${cx},${sy + 22} ${cx + 30},${sy + 14}`, { stroke: shade(oc, -0.2), 'stroke-width': 1, fill: 'none', opacity: 0.6 }));
      break;
    case 'armor':
      out.push(base);
      out.push(path(D`M${cx - 18},${sy + 2} Q${cx},${sy + 14} ${cx + 18},${sy + 2} L${cx + 18},${sy + 8} Q${cx},${sy + 21} ${cx - 18},${sy + 8} Z`, { fill: shade(oc, 0.15), stroke: line, 'stroke-width': 1 }));
      for (const side of [-1, 1]) {
        out.push(ellipse(cx + side * 46, sy + 21, 26, 15, { fill: shade(oc, 0.22), stroke: line, 'stroke-width': 1.2 }));
        out.push(path(D`M${cx + side * 24},${sy + 24} Q${cx + side * 46},${sy + 12} ${cx + side * 68},${sy + 24}`, { stroke: shade(oc, 0.5), 'stroke-width': 1.2, fill: 'none', opacity: 0.7 }));
        out.push(circle(cx + side * 38, sy + 18, 1.6, { fill: shade(oc, 0.6) }), circle(cx + side * 54, sy + 18, 1.6, { fill: shade(oc, 0.6) }));
      }
      out.push(path(D`M${cx},${sy + 22} L${cx},${sy + 46}`, { stroke: line, 'stroke-width': 1.2 }));
      out.push(circle(cx, sy + 30, 4, { fill: ac, stroke: shade(ac, -0.4), 'stroke-width': 0.8 }));
      break;
    case 'kimono':
      out.push(base);
      out.push(path(D`M${cx - 13},${sy - 0.5} L${cx},${sy + 27} L${cx + 13},${sy - 0.5} Z`, { fill: skinShadow }));
      out.push(path(D`M${cx - 14},${sy - 1} L${cx + 1},${sy + 28} M${cx + 14},${sy - 1} L${cx + 1},${sy + 28}`, { stroke: '#f7f3ea', 'stroke-width': 3.6, fill: 'none', 'stroke-linecap': 'round' }));
      out.push(path(D`M${cx - 20},${sy} L${cx + 6},${sy + 46} M${cx + 20},${sy} L${cx + 3},${sy + 30}`, { stroke: ac, 'stroke-width': 6, fill: 'none', 'stroke-linecap': 'round' }));
      out.push(path(D`M${cx - 40},${sy + 34} L${cx + 40},${sy + 34} L${cx + 40},${sy + 44} L${cx - 40},${sy + 44} Z`, { fill: shade(ac, -0.15), 'clip-path': clip, opacity: 0.9 }));
      break;
    case 'cardigan':
      out.push(base);
      out.push(path(D`M${cx - 13},${sy - 0.5} L${cx},${sy + 40} L${cx + 13},${sy - 0.5} Z`, { fill: ac, stroke: line, 'stroke-width': 0.8 }));
      out.push(scoop(8.5, 9));
      out.push(path(D`M${cx - 13},${sy - 0.5} L${cx},${sy + 40} L${cx + 13},${sy - 0.5}`, { stroke: shade(oc, -0.25), 'stroke-width': 2.2, fill: 'none' }));
      out.push(circle(cx + 3.5, sy + 46, 1.7, { fill: shade(oc, 0.45) }), circle(cx + 4.5, sy + 56, 1.7, { fill: shade(oc, 0.45) }));
      break;
    case 'striped':
      out.push(base);
      for (let y = sy + 10; y < 170; y += 8) out.push(path(D`M0,${y} L160,${y}`, { stroke: ac, 'stroke-width': 3.2, 'clip-path': clip }));
      out.push(scoop(12, 11));
      break;
    case 'stage': {
      out.push(base, scoop(10, 12));
      let fr = '';
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const x = cx - 24 + 48 * t;
        const y = sy + 3 + Math.sin(t * Math.PI) * 13;
        fr += circle(x, y, 4.2, { fill: '#ffffff', stroke: shade(oc, -0.2), 'stroke-width': 0.7 });
      }
      out.push(fr);
      out.push(path(D`M${cx},${sy + 18} L${cx - 10},${sy + 12} L${cx - 10},${sy + 25} Z M${cx},${sy + 18} L${cx + 10},${sy + 12} L${cx + 10},${sy + 25} Z`, { fill: ac, stroke: shade(ac, -0.4), 'stroke-width': 0.7, 'stroke-linejoin': 'round' }));
      out.push(circle(cx, sy + 18, 2.6, { fill: shade(ac, 0.3), stroke: shade(ac, -0.4), 'stroke-width': 0.6 }));
      break;
    }
    case 'overalls':
      out.push(base, scoop(10, 11));
      out.push(path(D`M${cx - 20},${sy + 26} L${cx + 20},${sy + 26} L${cx + 22},240 L${cx - 22},240 Z`, { fill: ac, stroke: shade(ac, -0.4), 'stroke-width': 1 }));
      out.push(path(D`M${cx - 30},${sy + 3} L${cx - 17},${sy + 28} M${cx + 30},${sy + 3} L${cx + 17},${sy + 28}`, { stroke: ac, 'stroke-width': 6, 'stroke-linecap': 'round' }));
      out.push(circle(cx - 17, sy + 28, 2, { fill: '#f2c94c' }), circle(cx + 17, sy + 28, 2, { fill: '#f2c94c' }));
      break;
    case 'techsuit':
      out.push(base);
      out.push(path(D`M${cx - 16},${sy} Q${cx},${sy + 10} ${cx + 16},${sy}`, { stroke: shade(oc, 0.35), 'stroke-width': 2.4, fill: 'none' }));
      out.push(path(D`M${cx - 44},${sy + 18} L${cx - 22},${sy + 22} L${cx - 14},${sy + 42} M${cx + 44},${sy + 18} L${cx + 22},${sy + 22} L${cx + 14},${sy + 42}`, { stroke: shade(oc, 0.3), 'stroke-width': 1.2, fill: 'none' }));
      out.push(circle(cx, sy + 30, 8, { fill: ac, opacity: 0.25 }), circle(cx, sy + 30, 4.6, { fill: shade(ac, 0.45), stroke: ac, 'stroke-width': 1.4 }));
      break;
    case 'cape':
      out.push(base);
      out.push(path(D`M${cx - 13},${sy} L${cx},${sy + 26} L${cx + 13},${sy} Z`, { fill: shade(ac, 0.2), stroke: line, 'stroke-width': 0.8 }));
      out.push(path(D`M${cx - 16},${sy + 1} Q${cx - 34},${sy + 30} ${cx - 30},240 M${cx + 16},${sy + 1} Q${cx + 34},${sy + 30} ${cx + 30},240`, { stroke: shade(oc, -0.3), 'stroke-width': 1.6, fill: 'none' }));
      out.push(circle(cx, sy + 6, 4.4, { fill: '#f2c94c', stroke: '#9c7a1c', 'stroke-width': 0.9 }), circle(cx, sy + 6, 1.8, { fill: ac }));
      break;
    case 'flannel':
      out.push(base);
      for (let x = 14; x < 160; x += 14) out.push(path(D`M${x},${sy - 10} L${x},240`, { stroke: shade(oc, -0.35), 'stroke-width': 3, opacity: 0.55, 'clip-path': clip }));
      for (let y = sy + 8; y < 170; y += 14) out.push(path(D`M0,${y} L160,${y}`, { stroke: shade(oc, -0.35), 'stroke-width': 3, opacity: 0.55, 'clip-path': clip }));
      out.push(path(D`M${cx - 12},${sy - 1} L${cx},${sy + 18} L${cx + 12},${sy - 1} Z`, { fill: skinShadow, stroke: line, 'stroke-width': 0.9 }));
      out.push(path(D`M${cx - 13},${sy - 2} L${cx - 22},${sy + 8} L${cx - 2},${sy + 17} Z`, { fill: shade(oc, 0.12), stroke: line, 'stroke-width': 0.9 }), path(D`M${cx + 13},${sy - 2} L${cx + 22},${sy + 8} L${cx + 2},${sy + 17} Z`, { fill: shade(oc, 0.12), stroke: line, 'stroke-width': 0.9 }));
      break;
    default: // tee
      out.push(base, scoop(13, 14));
      out.push(path(D`M${cx - 13},${sy + 0.5} Q${cx},${sy + 14} ${cx + 13},${sy + 0.5}`, { stroke: shade(oc, -0.25), 'stroke-width': 2, fill: 'none' }));
  }
  return out.join('');
}

function turtleneckCollar(s, g) {
  const { cx, chin, sy, neckW } = g;
  const oc = s.outfitColor;
  const line = shade(oc, -0.42);
  let out = path(D`M${cx - neckW - 3.5},${chin - 3} L${cx - neckW - 5},${sy + 7} Q${cx},${sy + 13} ${cx + neckW + 5},${sy + 7} L${cx + neckW + 3.5},${chin - 3} Q${cx},${chin + 3} ${cx - neckW - 3.5},${chin - 3} Z`, { fill: shade(oc, 0.06), stroke: line, 'stroke-width': 1 });
  for (let i = -2; i <= 2; i++) out += path(D`M${cx + i * 4},${chin + 1.5} L${cx + i * 4.6},${sy + 9}`, { stroke: line, 'stroke-width': 0.7, opacity: 0.5 });
  return out;
}

function scarf(s, g) {
  const { cx, chin, sy } = g;
  const c = s.accent;
  const line = shade(c, -0.4);
  return path(D`M${cx - 20},${chin + 2} Q${cx},${chin + 10} ${cx + 20},${chin + 2} L${cx + 22},${sy + 6} Q${cx},${sy + 16} ${cx - 22},${sy + 6} Z`, { fill: c, stroke: line, 'stroke-width': 1 })
    + path(D`M${cx + 6},${sy + 8} L${cx + 14},${sy + 40} L${cx + 24},${sy + 37} L${cx + 17},${sy + 6} Z`, { fill: shade(c, -0.08), stroke: line, 'stroke-width': 1 })
    + path(D`M${cx - 16},${chin + 7} Q${cx},${chin + 14} ${cx + 16},${chin + 7}`, { stroke: shade(c, 0.35), 'stroke-width': 1.2, fill: 'none', opacity: 0.7 });
}

// ------------------------------------------------------------------ accessories

function accessoriesBack(s, g) {
  const { cx, sy } = g;
  let out = '';
  if (s.acc.includes('wings')) {
    const wc = shade(s.accent, 0.55);
    for (const side of [-1, 1]) {
      const up = D`M${cx + side * 12},${sy - 4} C${cx + side * 40},${sy - 70} ${cx + side * 82},${sy - 60} ${cx + side * 74},${sy - 22} C${cx + side * 68},${sy - 4} ${cx + side * 40},${sy + 2} ${cx + side * 12},${sy - 4} Z`;
      const low = D`M${cx + side * 14},${sy} C${cx + side * 40},${sy + 4} ${cx + side * 70},${sy + 10} ${cx + side * 62},${sy + 34} C${cx + side * 52},${sy + 46} ${cx + side * 30},${sy + 20} ${cx + side * 14},${sy} Z`;
      out += path(up, { fill: wc, opacity: 0.55, stroke: '#ffffff', 'stroke-width': 1.2 }) + path(low, { fill: wc, opacity: 0.5, stroke: '#ffffff', 'stroke-width': 1.2 });
      out += path(D`M${cx + side * 16},${sy - 6} Q${cx + side * 46},${sy - 40} ${cx + side * 70},${sy - 30}`, { stroke: '#ffffff', 'stroke-width': 0.9, fill: 'none', opacity: 0.7 });
    }
  }
  if (s.acc.includes('angelWings')) {
    for (const side of [-1, 1]) {
      let d = D`M${cx + side * 14},${sy - 2} C${cx + side * 40},${sy - 64} ${cx + side * 78},${sy - 70} ${cx + side * 84},${sy - 46}`;
      for (let i = 0; i < 5; i++) {
        const y = sy - 46 + i * 16;
        const x = cx + side * (84 - i * 9);
        d += D` Q${x + side * 2},${y + 12} ${x - side * 9},${y + 16}`;
      }
      d += ' Z';
      out += path(d, { fill: '#ffffff', opacity: 0.9, stroke: '#cdd6e6', 'stroke-width': 1.1, 'stroke-linejoin': 'round' });
      out += path(D`M${cx + side * 22},${sy - 14} Q${cx + side * 50},${sy - 44} ${cx + side * 74},${sy - 44} M${cx + side * 24},${sy - 4} Q${cx + side * 50},${sy - 24} ${cx + side * 66},${sy - 18}`, { stroke: '#cdd6e6', 'stroke-width': 1, fill: 'none' });
    }
  }
  if (s.acc.includes('hood')) {
    out += path(D`M18,200 C10,60 36,8 80,8 C124,8 150,60 142,200 Z`, { fill: shade(s.outfitColor, -0.12), stroke: shade(s.outfitColor, -0.45), 'stroke-width': 1.2 });
  }
  return out;
}

function accessoriesHeadBack(s, g) {
  // Drawn before the front hair so the hair overlaps their bases.
  const { cx, by } = g;
  let out = '';
  if (s.acc.includes('catEars')) {
    const ear = D`M${cx - 34},${46 + by} L${cx - 30},${10 + by} L${cx - 10},${30 + by} Z`;
    const inner = D`M${cx - 30},${40 + by} L${cx - 28},${18 + by} L${cx - 16},${31 + by} Z`;
    const o = { fill: s.hairColor, stroke: shade(s.hairColor, -0.42), 'stroke-width': 1.1, 'stroke-linejoin': 'round' };
    out += path(ear, o) + path(inner, { fill: '#f6a6bd' }) + path(mirror(ear, cx), o) + path(mirror(inner, cx), { fill: '#f6a6bd' });
  }
  if (s.acc.includes('horns')) {
    const horn = D`M${cx - 18},${30 + by} C${cx - 26},${14 + by} ${cx - 38},${6 + by} ${cx - 44},${-2 + by} C${cx - 40},${14 + by} ${cx - 34},${26 + by} ${cx - 28},${36 + by} Z`;
    const o = { fill: '#ece2cf', stroke: '#8f7f62', 'stroke-width': 1.1, 'stroke-linejoin': 'round' };
    out += path(horn, o) + path(mirror(horn, cx), o);
    out += path(D`M${cx - 24},${24 + by} L${cx - 30},${26 + by} M${cx - 30},${16 + by} L${cx - 35},${18 + by}`, { stroke: '#a8987a', 'stroke-width': 0.9 }) + path(mirror(D`M${cx - 24},${24 + by} L${cx - 30},${26 + by} M${cx - 30},${16 + by} L${cx - 35},${18 + by}`, cx), { stroke: '#a8987a', 'stroke-width': 0.9 });
  }
  return out;
}

function star(x, y, r, o) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${fmt(x + Math.cos(a) * rr)},${fmt(y + Math.sin(a) * rr)} `;
  }
  return path(`${d}Z`, o);
}

function sparkle(x, y, r, o) {
  return path(D`M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} Z`, o);
}

function noteGlyph(x, y, k, o) {
  return ellipse(x, y, 3.4 * k, 2.5 * k, { ...o, transform: `rotate(-22 ${fmt(x)} ${fmt(y)})` })
    + path(D`M${x + 3 * k},${y - 0.5 * k} L${x + 3 * k},${y - 13 * k} Q${x + 6 * k},${y - 10 * k} ${x + 8 * k},${y - 8 * k}`, { fill: 'none', stroke: o.fill, 'stroke-width': 1.3 * k, 'stroke-linecap': 'round', opacity: o.opacity });
}

function accessoriesFront(s, g) {
  const { cx, by, eyeY, L, R, mouthY } = g;
  const ac = s.accent;
  const acLine = shade(ac, -0.45);
  let out = '';
  const has = (a) => s.acc.includes(a);
  if (has('beanie')) {
    out += path(D`M${cx - 37},${50 + by} C${cx - 40},${2 + by} ${cx + 40},${2 + by} ${cx + 37},${50 + by} Z`, { fill: ac, stroke: acLine, 'stroke-width': 1.2 });
    out += path(D`M${cx - 39},${44 + by} Q${cx},${36 + by} ${cx + 39},${44 + by} L${cx + 39},${54 + by} Q${cx},${46 + by} ${cx - 39},${54 + by} Z`, { fill: shade(ac, -0.15), stroke: acLine, 'stroke-width': 1 });
    for (let i = -3; i <= 3; i++) out += path(D`M${cx + i * 9},${40 + by} L${cx + i * 9.8},${50 + by}`, { stroke: acLine, 'stroke-width': 0.7, opacity: 0.5 });
    out += circle(cx, 6 + by, 7, { fill: shade(ac, 0.3), stroke: acLine, 'stroke-width': 1 });
  }
  if (has('beret')) {
    out += ellipse(cx + 8, 26 + by, 34, 13, { fill: ac, stroke: acLine, 'stroke-width': 1.2, transform: `rotate(-10 ${fmt(cx + 8)} ${fmt(26 + by)})` });
    out += path(D`M${cx + 8},${14 + by} L${cx + 10},${8 + by}`, { stroke: acLine, 'stroke-width': 2.4, 'stroke-linecap': 'round' });
    out += path(D`M${cx - 20},${30 + by} Q${cx + 4},${22 + by} ${cx + 30},${24 + by}`, { stroke: shade(ac, 0.35), 'stroke-width': 1.6, fill: 'none', opacity: 0.6 });
  }
  if (has('cap')) {
    out += path(D`M${cx - 36},${48 + by} C${cx - 38},${10 + by} ${cx + 38},${10 + by} ${cx + 36},${48 + by} Q${cx},${40 + by} ${cx - 36},${48 + by} Z`, { fill: ac, stroke: acLine, 'stroke-width': 1.2 });
    out += path(D`M${cx - 34},${46 + by} Q${cx - 4},${38 + by} ${cx + 28},${46 + by} Q${cx + 50},${50 + by} ${cx + 58},${56 + by} Q${cx + 30},${54 + by} ${cx - 34},${52 + by} Z`, { fill: shade(ac, -0.2), stroke: acLine, 'stroke-width': 1.1 });
    out += circle(cx, 16 + by, 2.4, { fill: shade(ac, -0.3) });
    out += path(D`M${cx - 10},${36 + by} L${cx + 10},${36 + by} L${cx + 10},${28 + by} L${cx - 10},${28 + by} Z`, { fill: '#ffffff', opacity: 0.85 });
  }
  if (has('headphones') || has('headset')) {
    const band = has('headphones') ? 5 : 3;
    out += path(D`M${cx - 37},${74 + by} C${cx - 44},${4 + by} ${cx + 44},${4 + by} ${cx + 37},${74 + by}`, { stroke: shade(ac, -0.2), 'stroke-width': band, fill: 'none', 'stroke-linecap': 'round' });
    if (has('headphones')) out += path(D`M${cx - 30},${22 + by} C${cx - 18},${12 + by} ${cx + 18},${12 + by} ${cx + 30},${22 + by}`, { stroke: shade(ac, 0.35), 'stroke-width': 1.4, fill: 'none', opacity: 0.8 });
    for (const side of [-1, 1]) {
      const x = side < 0 ? L - 13 : R + 1;
      out += el('rect', { x, y: eyeY - 10, width: 12, height: 22, rx: 5, fill: ac, stroke: acLine, 'stroke-width': 1.1 });
      out += el('rect', { x: x + 3, y: eyeY - 6, width: 6, height: 14, rx: 3, fill: shade(ac, 0.35) });
    }
    if (has('headset')) {
      out += path(D`M${R + 7},${eyeY + 10} Q${R + 2},${mouthY + 6} ${cx + 9},${mouthY + 2}`, { stroke: '#2f3440', 'stroke-width': 1.8, fill: 'none', 'stroke-linecap': 'round' });
      out += ellipse(cx + 8, mouthY + 2, 3, 2.2, { fill: '#2f3440' });
    }
  }
  if (has('flower')) {
    const fx = cx + 27;
    const fy = 42 + by;
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
      out += circle(fx + Math.cos(a) * 5.2, fy + Math.sin(a) * 5.2, 4.6, { fill: ac, stroke: acLine, 'stroke-width': 0.8 });
    }
    out += circle(fx, fy, 3.2, { fill: '#ffe08a', stroke: '#c79a2a', 'stroke-width': 0.7 });
    out += path(D`M${fx - 10},${fy + 6} Q${fx - 6},${fy + 2} ${fx - 3},${fy + 5} Q${fx - 6},${fy + 9} ${fx - 10},${fy + 6} Z`, { fill: '#6dbb6a' });
  }
  if (has('bow')) {
    const bx = cx + 22;
    const byy = 28 + by;
    out += path(D`M${bx},${byy} L${bx - 13},${byy - 9} L${bx - 13},${byy + 9} Z M${bx},${byy} L${bx + 13},${byy - 9} L${bx + 13},${byy + 9} Z`, { fill: ac, stroke: acLine, 'stroke-width': 1, 'stroke-linejoin': 'round' });
    out += circle(bx, byy, 3.2, { fill: shade(ac, -0.12), stroke: acLine, 'stroke-width': 0.8 });
  }
  if (has('clip')) {
    out += path(D`M${cx - 30},${54 + by} L${cx - 18},${46 + by}`, { stroke: ac, 'stroke-width': 2.6, 'stroke-linecap': 'round' });
    out += path(D`M${cx - 28},${59 + by} L${cx - 16},${51 + by}`, { stroke: shade(ac, 0.3), 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  }
  if (has('star')) out += star(cx + 26, 46 + by, 7, { fill: '#ffd34d', stroke: '#c58f12', 'stroke-width': 1 });
  if (has('note')) out += noteGlyph(cx + 24, 52 + by, 1.1, { fill: ac, stroke: acLine, 'stroke-width': 0.6 });
  if (has('tiara')) {
    out += path(D`M${cx - 20},${40 + by} Q${cx},${30 + by} ${cx + 20},${40 + by} L${cx + 14},${30 + by} L${cx + 7},${34 + by} L${cx},${22 + by} L${cx - 7},${34 + by} L${cx - 14},${30 + by} Z`, { fill: '#f4d36b', stroke: '#a37b16', 'stroke-width': 0.9, 'stroke-linejoin': 'round' });
    out += circle(cx, 31 + by, 2.4, { fill: ac, stroke: '#ffffff', 'stroke-width': 0.6 });
  }
  if (has('crown')) {
    out += path(D`M${cx - 20},${24 + by} L${cx - 22},${4 + by} L${cx - 11},${14 + by} L${cx},${0 + by} L${cx + 11},${14 + by} L${cx + 22},${4 + by} L${cx + 20},${24 + by} Z`, { fill: '#f4c542', stroke: '#9a7412', 'stroke-width': 1.1, 'stroke-linejoin': 'round' });
    out += circle(cx, 17 + by, 2.6, { fill: ac }) + circle(cx - 12, 19 + by, 1.8, { fill: '#ffffff' }) + circle(cx + 12, 19 + by, 1.8, { fill: '#ffffff' });
  }
  if (has('halo')) {
    out += ellipse(cx, 10 + by, 25, 6.5, { fill: 'none', stroke: '#fff4b0', 'stroke-width': 6, opacity: 0.35 });
    out += ellipse(cx, 10 + by, 25, 6.5, { fill: 'none', stroke: '#ffd84d', 'stroke-width': 2.6 });
  }
  if (has('antenna')) {
    out += path(D`M${cx + 14},${22 + by} L${cx + 22},${2 + by}`, { stroke: '#6b7584', 'stroke-width': 2, 'stroke-linecap': 'round' });
    out += circle(cx + 22, 2 + by, 6, { fill: s.eyeColor, opacity: 0.3 }) + circle(cx + 22, 2 + by, 3.4, { fill: shade(s.eyeColor, 0.4), stroke: s.eyeColor, 'stroke-width': 1 });
  }
  if (has('earrings')) {
    for (const x of [L - 1, R + 1]) out += path(D`M${x},${eyeY + 11} L${x},${eyeY + 15}`, { stroke: '#d9b44a', 'stroke-width': 1 }) + circle(x, eyeY + 17.5, 2.6, { fill: ac, stroke: '#d9b44a', 'stroke-width': 0.9 });
  }
  if (has('hood')) {
    out += path(D`M${cx - 44},170 C${cx - 50},96 ${cx - 46},22 ${cx},18 C${cx + 46},22 ${cx + 50},96 ${cx + 44},170`, { stroke: shade(s.outfitColor, 0.08), 'stroke-width': 9, fill: 'none', 'stroke-linecap': 'round' });
    out += path(D`M${cx - 39},168 C${cx - 44},98 ${cx - 41},28 ${cx},24 C${cx + 41},28 ${cx + 44},98 ${cx + 39},168`, { stroke: shade(s.outfitColor, -0.35), 'stroke-width': 1.2, fill: 'none' });
  }
  return out;
}

function faceDetails(s, g) {
  const { cx, eyeY, eyeDX, eh, noseY, mouthY } = g;
  let out = '';
  const has = (a) => s.acc.includes(a);
  if (s.blush) {
    out += ellipse(cx - eyeDX - 3, eyeY + eh + 4.5, 5.6, 2.7, { fill: '#ff6f86', opacity: 0.3 });
    out += ellipse(cx + eyeDX + 3, eyeY + eh + 4.5, 5.6, 2.7, { fill: '#ff6f86', opacity: 0.3 });
  }
  if (has('freckles')) {
    const c = shade(s.skin, -0.35);
    for (const side of [-1, 1]) {
      for (const [dx, dy] of [[0, 0], [3.4, 1.6], [6.6, 0.4], [2, 3.8], [5.4, 4]]) out += circle(cx + side * (eyeDX - 4 + dx), eyeY + eh + 2 + dy, 0.75, { fill: c, opacity: 0.7 });
    }
  }
  if (has('mole')) out += circle(cx + eyeDX + 5, eyeY + eh + 5, 0.9, { fill: shade(s.skin, -0.55) });
  if (has('wrinkles')) {
    const c = shade(s.skin, -0.28);
    for (const side of [-1, 1]) {
      const x = cx + side * (eyeDX + g.ew + 2.5);
      out += path(D`M${x},${eyeY - 1.5} L${x + side * 3.5},${eyeY - 3} M${x},${eyeY + 1.5} L${x + side * 3.5},${eyeY + 2.5}`, { stroke: c, 'stroke-width': 0.8, 'stroke-linecap': 'round' });
      out += path(D`M${cx + side * 7},${noseY + 1} Q${cx + side * 10},${mouthY - 1} ${cx + side * 9},${mouthY + 3}`, { stroke: c, 'stroke-width': 0.9, fill: 'none', opacity: 0.8 });
    }
  }
  if (has('panels')) {
    const c = s.eyeColor;
    for (const side of [-1, 1]) {
      out += path(D`M${cx + side * (eyeDX + 2)},${eyeY + eh + 3} L${cx + side * (eyeDX + 6)},${eyeY + eh + 8} L${cx + side * (eyeDX + 13)},${eyeY + eh + 8}`, { stroke: c, 'stroke-width': 0.9, fill: 'none', opacity: 0.8 });
      out += circle(cx + side * (eyeDX + 13), eyeY + eh + 8, 1.1, { fill: c });
    }
  }
  // Nose
  out += path(D`M${cx + 0.6},${noseY - 2.6} Q${cx - 1.6},${noseY + 0.8} ${cx + 1.3},${noseY + 1.2}`, { stroke: shade(s.skin, -0.36), 'stroke-width': 1.1, fill: 'none', 'stroke-linecap': 'round' });
  return out;
}

function glasses(s, g) {
  const { cx, eyeY, eyeDX } = g;
  const frame = s.acc.includes('roundGlasses') ? '#7a5a3a' : '#2b2f3a';
  let out = '';
  for (const side of [-1, 1]) {
    const x = cx + side * eyeDX;
    if (s.acc.includes('roundGlasses')) out += circle(x, eyeY + 1, g.ew + 3, { fill: '#ffffff', 'fill-opacity': 0.12, stroke: frame, 'stroke-width': 1.5 });
    else out += el('rect', { x: x - g.ew - 3.5, y: eyeY - g.eh * 0.75, width: 2 * g.ew + 7, height: g.eh * 1.75, rx: 3.5, fill: '#ffffff', 'fill-opacity': 0.12, stroke: frame, 'stroke-width': 1.6 });
  }
  out += path(D`M${cx - eyeDX + g.ew + 2.5},${eyeY} Q${cx},${eyeY - 3} ${cx + eyeDX - g.ew - 2.5},${eyeY}`, { stroke: frame, 'stroke-width': 1.4, fill: 'none' });
  out += path(D`M${cx - eyeDX - 3},${eyeY - 4} L${cx - eyeDX + 1},${eyeY - 7}`, { stroke: '#ffffff', 'stroke-width': 1.2, opacity: 0.7, 'stroke-linecap': 'round' });
  return out;
}

// ------------------------------------------------------------------ bust

function bust(s, P) {
  const g = geometry(s.age);
  const { cx, chin, neckW, sy } = g;
  const defs = [
    linear(`${P}h`, [[0, shade(s.hairColor, 0.16)], [1, shade(s.hairColor, -0.1)]]),
    linear(`${P}hb`, [[0, shade(s.hairColor, -0.12)], [1, shade(s.hairColor, -0.32)]]),
    linear(`${P}o`, [[0, shade(s.outfitColor, 0.12)], [1, shade(s.outfitColor, -0.24)]]),
    linear(`${P}i`, [[0, shade(s.eyeColor, -0.5)], [0.55, s.eyeColor], [1, shade(s.eyeColor, 0.42)]]),
    radial(`${P}sk`, [[0, shade(s.skin, 0.1), 1], [0.7, s.skin, 1], [1, shade(s.skin, -0.12), 1]], 0.42, 0.38, 0.75),
    el('clipPath', { id: `${P}f` }, path(facePath(g, s.face))),
    el('clipPath', { id: `${P}t` }, path(torsoPath(g))),
  ];
  const parts = [];
  parts.push(accessoriesBack(s, g));
  parts.push(hairBack(s, g, P));
  if (s.outfit === 'hoodie') {
    parts.push(path(D`M${cx - 34},${sy + 8} Q${cx - 30},${sy - 16} ${cx},${sy - 16} Q${cx + 30},${sy - 16} ${cx + 34},${sy + 8} Z`, { fill: shade(s.outfitColor, -0.2), stroke: shade(s.outfitColor, -0.45), 'stroke-width': 1.1 }));
  }
  // Neck + chin shadow
  parts.push(path(D`M${cx - neckW},${chin - 14} L${cx - neckW},${sy + 6} Q${cx},${sy + 12} ${cx + neckW},${sy + 6} L${cx + neckW},${chin - 14} Z`, { fill: shade(s.skin, -0.1), stroke: shade(s.skin, -0.32), 'stroke-width': 1 }));
  parts.push(path(D`M${cx - neckW},${chin - 9} Q${cx},${chin + 7} ${cx + neckW},${chin - 9} L${cx + neckW},${chin - 14} L${cx - neckW},${chin - 14} Z`, { fill: shade(s.skin, -0.26), opacity: 0.6 }));
  parts.push(outfit(s, g, P));
  parts.push(hairOverShoulders(s, g, P));
  if (s.outfit === 'turtleneck') parts.push(turtleneckCollar(s, g));
  if (s.acc.includes('scarf')) parts.push(scarf(s, g));
  parts.push(ears(s, g));
  if (s.hair === 'none') {
    parts.push(path(D`M${g.L},70 C${g.L - 5},16 ${g.R + 5},16 ${g.R},70 Z`, { fill: s.skin, stroke: shade(s.skin, -0.32), 'stroke-width': 1 }));
    parts.push(path(D`M${cx - 16},30 Q${cx - 4},22 ${cx + 8},24`, { stroke: '#ffffff', 'stroke-width': 3, opacity: 0.5, fill: 'none', 'stroke-linecap': 'round' }));
  }
  // Face
  const fp = facePath(g, s.face);
  parts.push(path(fp, { fill: `url(#${P}sk)`, stroke: shade(s.skin, -0.34), 'stroke-width': 1.1 }));
  if (s.hair !== 'none' && s.hair !== 'curly' && s.hair !== 'afro') {
    parts.push(el('g', { 'clip-path': `url(#${P}f)` }, path(bangsPath({ ...s, rand: makeRng(hashString(s.seed)) }, g), { fill: shade(s.skin, -0.2), opacity: 0.5, transform: 'translate(0 3.5)' })));
  }
  parts.push(faceDetails(s, g));
  parts.push(beard(s, g));
  parts.push(mouth(s, g));
  if (s.eyes === 'visor') parts.push(visor(s, g));
  else {
    const style = s.eyes;
    parts.push(eye(s, g, -1, style === 'wink' ? 'round' : style, P), eye(s, g, 1, style, P));
  }
  if (s.eyes !== 'visor') parts.push(brows(s, g));
  if (s.acc.includes('glasses') || s.acc.includes('roundGlasses')) parts.push(glasses(s, g));
  parts.push(accessoriesHeadBack(s, g));
  parts.push(sidelocks(s, g));
  parts.push(hairFront({ ...s, rand: makeRng(hashString(s.seed)) }, g, P));
  parts.push(accessoriesFront(s, g));
  return { defs: defs.join(''), body: parts.join('') };
}

// ------------------------------------------------------------------ background

function background(s, P) {
  const [a, b] = s.bg;
  const rand = makeRng(hashString(`${s.seed}:bg`));
  const defs = [
    linear(`${P}bg`, [[0, a], [1, b]], 0, 0, 1, 1),
    radial(`${P}gl`, [[0, '#ffffff', 0.4], [1, '#ffffff', 0]], 0.5, 0.42, 0.55),
    radial(`${P}vg`, [[0.6, '#000000', 0], [1, '#000000', 0.28]], 0.5, 0.5, 0.75),
  ];
  const ink = '#ffffff';
  const o = { fill: ink, opacity: 0.16 };
  const so = { stroke: ink, fill: 'none', opacity: 0.16 };
  const parts = [el('rect', { width: SIZE, height: SIZE, fill: `url(#${P}bg)` })];
  const R = (lo, hi) => lo + rand() * (hi - lo);
  // Positions avoiding the face area.
  const spot = () => {
    for (let i = 0; i < 8; i++) {
      const x = R(6, 154);
      const y = R(6, 120);
      if (Math.hypot(x - 80, y - 70) > 46) return [x, y];
    }
    return [R(6, 30), R(6, 60)];
  };
  switch (s.pattern) {
    case 'dots':
      for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) parts.push(circle(4 + i * 20 + (j % 2) * 10, 6 + j * 20, 1.8, o));
      break;
    case 'stars':
      for (let i = 0; i < 14; i++) { const [x, y] = spot(); parts.push(sparkle(x, y, R(2.5, 6), { fill: ink, opacity: R(0.25, 0.6) })); }
      break;
    case 'sparkles':
    case 'hearts':
      for (let i = 0; i < 10; i++) {
        const [x, y] = spot();
        const k = R(2.4, 4.4);
        parts.push(path(D`M${x},${y + k} C${x - k * 2.2},${y - k * 0.6} ${x - k},${y - k * 2} ${x},${y - k * 0.7} C${x + k},${y - k * 2} ${x + k * 2.2},${y - k * 0.6} ${x},${y + k} Z`, { fill: ink, opacity: R(0.2, 0.45) }));
      }
      break;
    case 'notes':
      for (let i = 0; i < 7; i++) { const [x, y] = spot(); parts.push(noteGlyph(x, y + 6, R(0.8, 1.3), { fill: ink, opacity: R(0.22, 0.4) })); }
      break;
    case 'waves':
      for (let j = 0; j < 6; j++) {
        const y = 14 + j * 26;
        let d = `M-10,${fmt(y)}`;
        for (let x = -10; x < 170; x += 20) d += D` Q${x + 5},${y - 6} ${x + 10},${y} Q${x + 15},${y + 6} ${x + 20},${y}`;
        parts.push(path(d, { ...so, 'stroke-width': 2.2 }));
      }
      break;
    case 'rings':
      for (let r = 18; r < 220; r += 18) parts.push(circle(132, 26, r, { ...so, 'stroke-width': 2 }));
      break;
    case 'grid':
      for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
        if (rand() < 0.16) parts.push(el('rect', { x: i * 8, y: j * 8, width: 8, height: 8, fill: ink, opacity: R(0.08, 0.28) }));
      }
      for (let k = 8; k < 160; k += 8) parts.push(path(D`M${k},0 L${k},160 M0,${k} L160,${k}`, { stroke: ink, 'stroke-width': 0.4, opacity: 0.12 }));
      break;
    case 'circuit':
      for (let i = 0; i < 9; i++) {
        const [x, y] = spot();
        const dx = R(10, 26) * (x < 80 ? -1 : 1);
        const dy = R(8, 20) * (rand() < 0.5 ? -1 : 1);
        parts.push(path(D`M${x},${y} L${x + dx},${y} L${x + dx},${y + dy}`, { ...so, 'stroke-width': 1.4, opacity: 0.28 }));
        parts.push(circle(x, y, 2, { fill: ink, opacity: 0.32 }), circle(x + dx, y + dy, 2.4, { fill: 'none', stroke: ink, 'stroke-width': 1.2, opacity: 0.32 }));
      }
      break;
    case 'rays':
      for (let i = 0; i < 16; i++) {
        const a0 = (i * Math.PI * 2) / 16;
        const a1 = a0 + Math.PI / 16;
        parts.push(path(D`M80,66 L${80 + Math.cos(a0) * 160},${66 + Math.sin(a0) * 160} L${80 + Math.cos(a1) * 160},${66 + Math.sin(a1) * 160} Z`, { fill: ink, opacity: 0.1 }));
      }
      break;
    case 'bokeh':
      for (let i = 0; i < 11; i++) { const [x, y] = spot(); parts.push(circle(x, y, R(5, 15), { fill: ink, opacity: R(0.08, 0.22) })); }
      break;
    case 'stripes':
      for (let k = -160; k < 160; k += 22) parts.push(path(D`M${k},160 L${k + 160},0 L${k + 171},0 L${k + 11},160 Z`, { fill: ink, opacity: 0.1 }));
      break;
    case 'leaves':
      for (let i = 0; i < 10; i++) {
        const [x, y] = spot();
        const r = R(0, 360);
        parts.push(path(D`M${x},${y - 7} Q${x + 6},${y} ${x},${y + 7} Q${x - 6},${y} ${x},${y - 7} Z`, { fill: ink, opacity: R(0.15, 0.32), transform: `rotate(${fmt(r)} ${fmt(x)} ${fmt(y)})` }));
      }
      break;
    case 'flames': {
      let d = 'M0,160 L0,118';
      for (let x = 0; x < 160; x += 16) d += D` Q${x + 4},${96 + rand() * 14} ${x + 8},${78 + rand() * 24} Q${x + 12},${104 + rand() * 10} ${x + 16},${116 + rand() * 6}`;
      parts.push(path(`${d} L160,160 Z`, { fill: '#ffb347', opacity: 0.32 }));
      parts.push(path(d.replace(/,(\d+(\.\d+)?)/g, (m, y) => `,${fmt(Number(y) + 14)}`) + ' L160,160 Z', { fill: '#ff5e3a', opacity: 0.3 }));
      break;
    }
    case 'clouds':
      parts.push(path('M130,14 C123.4,14 118,19.4 118,26 C118,32.6 123.4,38 130,38 C125.5,34.5 124,30 124,26 C124,22 125.5,17.5 130,14 Z', { fill: '#fff6c8', opacity: 0.9 }));
      for (const [x, y, k] of [[24, 30, 1], [44, 124, 0.8], [132, 112, 0.9]]) {
        parts.push(circle(x, y, 9 * k, { fill: ink, opacity: 0.22 }), circle(x + 10 * k, y - 4 * k, 11 * k, { fill: ink, opacity: 0.22 }), circle(x + 21 * k, y, 8 * k, { fill: ink, opacity: 0.22 }));
      }
      for (let i = 0; i < 6; i++) { const [x, y] = spot(); parts.push(sparkle(x, y, R(2, 4), { fill: ink, opacity: 0.5 })); }
      break;
    case 'arch':
      parts.push(path('M34,160 L34,70 C34,24 126,24 126,70 L126,160', { stroke: ink, 'stroke-width': 3, fill: 'none', opacity: 0.22 }));
      parts.push(path('M46,160 L46,74 C46,38 114,38 114,74 L114,160', { stroke: ink, 'stroke-width': 1.5, fill: 'none', opacity: 0.18 }));
      parts.push(path('M80,30 L80,160 M46,96 L114,96', { stroke: ink, 'stroke-width': 1.2, opacity: 0.14 }));
      for (let i = 0; i < 5; i++) parts.push(path(D`M80,40 L${30 + i * 25},160`, { stroke: ink, 'stroke-width': 6, opacity: 0.05 }));
      break;
    default:
      break;
  }
  parts.push(el('rect', { width: SIZE, height: SIZE, fill: `url(#${P}gl)` }));
  return { defs: defs.join(''), body: parts.join(''), vignette: el('rect', { width: SIZE, height: SIZE, fill: `url(#${P}vg)` }) };
}

// ------------------------------------------------------------------ public API

const MEMBER_HAIRS = ['bob', 'long', 'short', 'ponytail', 'curly', 'bun', 'messy', 'wavy', 'swept', 'braid'];
const MEMBER_COLORS = ['black', 'brown', 'chestnut', 'blonde', 'auburn', 'ink', 'honey', 'ginger'];
const MEMBER_SKINS = ['fair', 'light', 'warm', 'tan', 'brown', 'deep', 'porcelain', 'olive'];

function choirMembers(spec, count) {
  const rand = makeRng(hashString(`${spec.seed ?? ''}:choir`));
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      seed: `${spec.seed ?? 'choir'}:m${i}`,
      age: spec.age,
      hair: MEMBER_HAIRS[Math.floor(rand() * MEMBER_HAIRS.length)],
      hairColor: MEMBER_COLORS[Math.floor(rand() * MEMBER_COLORS.length)],
      skin: MEMBER_SKINS[Math.floor(rand() * MEMBER_SKINS.length)],
      eyes: rand() < 0.5 ? 'happy' : 'gentle',
      mouth: 'o',
      outfit: spec.outfit,
      outfitColor: spec.outfitColor,
      accent: spec.accent,
      acc: spec.acc?.filter((a) => a === 'hood') || [],
      beard: spec.beard && rand() < 0.5 ? spec.beard : 'none',
      feminine: spec.feminine,
    });
  }
  return out;
}

const cache = new Map();

/** Deterministic SVG avatar for a spec. */
export function avatarFor(spec = {}) {
  const key = JSON.stringify(spec);
  const hit = cache.get(key);
  if (hit) return hit;
  const s = normalize(spec);
  const P = `cv${hashString(key).toString(36)}`;
  const bg = background(s, P);
  let defs = bg.defs;
  let body = bg.body;
  const group = s.group;
  if (group && group.kind === 'duo' && Array.isArray(group.members) && group.members.length >= 2) {
    const [ma, mb] = group.members.map((m, i) => normalize({ seed: `${s.seed}:${i}`, ...m }));
    const b2 = bust(mb, `${P}b`);
    const b1 = bust(ma, `${P}a`);
    defs += b1.defs + b2.defs;
    body += el('g', { transform: 'translate(52 28) scale(0.72)' }, b2.body);
    body += el('g', { transform: 'translate(-16 34) scale(0.78)' }, b1.body);
  } else if (group && group.kind === 'choir') {
    const count = Math.max(2, Math.min(4, group.count || 3));
    const members = (Array.isArray(group.members) && group.members.length ? group.members : choirMembers(spec, count)).slice(0, count);
    const slots = [[-8, 32, 0.58], [74, 32, 0.58], [33, 16, 0.5], [104, 20, 0.46]];
    members.forEach((m, i) => {
      const [x, y, k] = slots[i] || slots[0];
      const ns = normalize({ seed: `${s.seed}:c${i}`, ...m });
      const b = bust(ns, `${P}c${i}`);
      defs += b.defs;
      body += el('g', { transform: `translate(${x} ${y}) scale(${k})` }, b.body);
    });
    body += el('rect', { width: SIZE, height: SIZE, fill: shade(s.bg[1], -0.55), opacity: 0.3 });
    const main = bust(s, `${P}m`);
    defs += main.defs;
    body += el('g', { transform: 'translate(16 34) scale(0.8)' }, main.body);
  } else {
    const b = bust(s, P);
    defs += b.defs;
    body += b.body;
  }
  body += bg.vignette;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}"><defs>${defs}</defs>${body}</svg>`;
  if (cache.size > 400) cache.clear();
  cache.set(key, svg);
  return svg;
}

// ------------------------------------------------------------------ monogram portraits

const CJK_RE = /[⺀-鿿가-힯豈-﫿ｦ-ﾟ]/u;
const xmlText = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Initials of a singer name for a monogram: two letters ("Kasane Teto" -> "KT", "Aoi" -> "Ao"), one character
 * for Chinese / Japanese / Korean names ("重音テト" -> "重"). Punctuation and brackets are skipped; '?' when the
 * name has no letter at all.
 */
export function initialsOf(name) {
  const words = String(name ?? '').replace(/^(utau|ds|user|sv):/i, '').split(/[\s_\-.,·•/\\|()[\]{}（）【】「」『』〈〉《》]+/u)
    .map((w) => [...w.replace(/[^\p{L}\p{N}]/gu, '')]).filter((w) => w.length);
  if (!words.length) return '?';
  const first = words[0];
  if (CJK_RE.test(first[0])) return first[0];
  if (words.length > 1 && !CJK_RE.test(words[1][0])) return (first[0] + words[1][0]).toUpperCase();
  return first[0].toUpperCase() + (first[1] && !CJK_RE.test(first[1]) ? first[1].toLowerCase() : '');
}

/**
 * Monogram portrait (SVG markup, 120 x 120, full bleed: the UI rounds the corners) for a voicebank without a
 * picture: its initials on a diagonal gradient of its own colour, else a track-palette colour picked from the seed
 * (violet-led), so every bank keeps the same one. ai: true adds a small spark (AI voices).
 *   monogramFor({ name, seed, color, ai })
 */
export function monogramFor({ name = '', seed = '', color: own = '', ai = false } = {}) {
  const key = String(seed || name || 'voice');
  const base = HEX_RE.test(own || '') ? String(own).toLowerCase() : PORTRAIT_PALETTE[hashString(key) % PORTRAIT_PALETTE.length];
  const id = `cm${hashString(`${key}|${base}`).toString(36)}`;
  const text = initialsOf(name || key);
  const size = [...text].length > 1 ? 50 : 56;
  // Ink by contrast with the middle of the gradient (the note-lyric rule of the piano roll): white on deep colours,
  // a dark violet on light ones (teal, lime, yellow).
  const ink = luminance(base) > 0.22 ? '#170f2a' : '#ffffff';
  const spark = ai
    ? `<path d="M98 12c1.1 6.7 4.3 9.9 11 11-6.7 1.1-9.9 4.3-11 11-1.1-6.7-4.3-9.9-11-11 6.7-1.1 9.9-4.3 11-11z" fill="${ink === '#ffffff' ? '#ffe3a3' : '#ffffff'}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="${shade(base, 0.3)}"/><stop offset="0.5" stop-color="${base}"/><stop offset="1" stop-color="${shade(base, -0.45)}"/>`
    + `</linearGradient></defs><rect width="120" height="120" fill="url(#${id})"/>`
    + spark
    + `<text x="60" y="61" dy=".35em" text-anchor="middle" font-family="Inter, 'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, sans-serif"`
    + ` font-size="${size}" font-weight="700" letter-spacing="-1" fill="${ink}">${xmlText(text)}</text></svg>`;
}

/** Turn a bank avatar (SVG markup or URL) into something an <img> can display. */
export function avatarSrc(avatar) {
  if (typeof avatar !== 'string' || !avatar) return '';
  const t = avatar.trim();
  if (t.startsWith('<svg') || t.startsWith('<?xml')) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(t)}`;
  return t;
}

/** True if the string looks like inline SVG markup. */
export const isSvgMarkup = (avatar) => typeof avatar === 'string' && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(avatar);

// ------------------------------------------------------------------ a bank's own picture (discovery, checks)
//
//   sniffPicture(bytes) -> { type, width, height } | null   (formats an <img> shows in every browser)
//   rankPictureFiles(files) -> candidate pictures, best first (for a bank whose character.txt / .yaml names none)
//   usablePicture(info) -> whether a sniffed picture can stand for the bank in a small square
//   cropRegion(width, height, alphaAt) -> the square of a tall full-body picture that shows the face
//
// Shared by tools/index-voicebanks.mjs (preinstalled banks), src/synth/utau/install.js (imported banks) and the
// voice library (src/ui/sidebar/library.js), so every place picks and frames the same picture.

/** File names of pictures an <img> shows in every browser (UTAU banks mostly ship a 100 x 100 BMP). */
export const PICTURE_EXT_RE = /\.(png|jpe?g|gif|bmp|webp|ico)$/i;

const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const u32be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const i32le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

/**
 * Format and size of a picture from its first bytes (64 KB is plenty: JPEG sizes sit after the EXIF block):
 * { type: 'png' | 'jpeg' | 'gif' | 'bmp' | 'webp' | 'ico' | 'avif', width, height } (0 when the header does not
 * tell), or null when the bytes are no picture a browser shows: a TGA / PSD renamed .bmp, an empty or cut-off
 * file, an HTML error page saved under the picture's name.
 */
export function sniffPicture(bytes) {
  let b = null;
  if (bytes instanceof Uint8Array) b = bytes;
  else if (bytes instanceof ArrayBuffer) b = new Uint8Array(bytes);
  else if (ArrayBuffer.isView(bytes)) b = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!b || b.length < 12) return null;
  // PNG: signature, then the IHDR chunk
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return b.length >= 24 && ascii(b, 12, 4) === 'IHDR' ? { type: 'png', width: u32be(b, 16), height: u32be(b, 20) } : null;
  }
  // JPEG: SOI, then the first start-of-frame marker
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'jpeg', width: u16be(b, i + 7), height: u16be(b, i + 5) };
      if (m === 0xd9 || m === 0xda) break;
      i += 2 + u16be(b, i + 2);
    }
    return { type: 'jpeg', width: 0, height: 0 };
  }
  // GIF
  if (ascii(b, 0, 4) === 'GIF8') return { type: 'gif', width: u16le(b, 6), height: u16le(b, 8) };
  // BMP: BITMAPCOREHEADER (OS/2, 16-bit sizes) or BITMAPINFOHEADER and later (a negative height = top-down rows)
  if (b[0] === 0x42 && b[1] === 0x4d && b.length >= 26) {
    const dib = u32le(b, 14);
    if (dib === 12) return { type: 'bmp', width: u16le(b, 18), height: u16le(b, 20) };
    if (dib < 40 || dib > 1024) return null;
    return { type: 'bmp', width: Math.abs(i32le(b, 18)), height: Math.abs(i32le(b, 22)) };
  }
  // WebP: lossy VP8, lossless VP8L or extended VP8X
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const kind = ascii(b, 12, 4);
    if (b.length >= 30 && kind === 'VP8 ') return { type: 'webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    if (b.length >= 25 && kind === 'VP8L') return { type: 'webp', width: 1 + (((b[22] & 0x3f) << 8) | b[21]), height: 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)) };
    if (b.length >= 30 && kind === 'VP8X') return { type: 'webp', width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
    return { type: 'webp', width: 0, height: 0 };
  }
  // ICO: the first entry (0 means 256)
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && u16le(b, 4) > 0) return { type: 'ico', width: b[6] || 256, height: b[7] || 256 };
  // AVIF (an ISO-BMFF 'ftyp' box with an avif / avis brand)
  if (ascii(b, 4, 4) === 'ftyp' && /^avi[fs]$/.test(ascii(b, 8, 4))) return { type: 'avif', width: 0, height: 0 };
  return null;
}

// Pictures of the bank's character, best first: by the stem of the file name, then by a word in it.
const PICTURE_STEM_RE = /^(icon|image|img|avatar|portrait|character|chara|face|head|profile|アイコン|顔|画像|キャラ|立ち絵)$/iu;
const PICTURE_WORD_RE = /icon|avatar|portrait|face|head|chara|profile|アイコン|顔|立ち絵|キャラ|头像|頭像|立绘|立繪/iu;
// Not the character: logos, banners, social-media headers, profile cards (text), line art, terms of use,
// screenshots, reference sheets, samples, backgrounds.
const NOT_PICTURE_RE = /logo|banner|header|card|line[\s_-]?art|sketch|terms|rule|licen[cs]e|credit|readme|tutorial|guide|manual|screen[\s_-]?shot|^ss\d*$|^qr|sample|demo|wallpaper|background|^bg\d*$|thumb|preview|ref(erence)?$|sheet|spectrogram|^(fb|tw|twitter|facebook|insta(gram)?|youtube|yt|tiktok)$|規約|ロゴ|説明|使い方|利用|背景|線画|ラフ|サンプル/iu;
const PICTURE_DIR_RE = /^(art|arts|artwork|image|images|img|imgs|pic|pics|picture|pictures|icon|icons|illust|illustration|character|chara|extra|extras|画像|イラスト|キャラ|アイコン|立ち絵|素材|資料)$/iu;
const NOT_PICTURE_DIR_RE = /^(sample|samples|demo|demos|license|licence|terms|規約|サンプル)$/iu;
const nfkc = (s) => String(s).normalize('NFKC');

/**
 * Candidate pictures of a bank whose character.txt / character.yaml names none (or one that is missing or no
 * picture): every picture file of the bank, best first — named like an icon or portrait ('icon.bmp', 'アイコン.png',
 * '_mimosa_bloom_icon.png'), near the bank root, in an art folder ('images/', '00 art/', 'EXTRA/ART/'); logos,
 * banners, line art, terms of use and samples are left out. `files`: '/'-separated paths below the bank root.
 */
export function rankPictureFiles(files) {
  const out = [];
  for (const f of files || []) {
    const path = String(f || '');
    if (!PICTURE_EXT_RE.test(path)) continue;
    const segs = path.split('/');
    const file = segs.pop();
    const stem = nfkc(file.replace(/\.[^.]+$/, '')).replace(/^[_\s.-]+|[_\s.-]+$/g, '');
    if (!stem || NOT_PICTURE_RE.test(stem) || segs.some((s) => NOT_PICTURE_DIR_RE.test(nfkc(s)))) continue;
    let score = 0;
    if (PICTURE_STEM_RE.test(stem)) score += 60;
    else if (PICTURE_WORD_RE.test(stem)) score += 40;
    score += segs.length === 0 ? 30 : segs.length === 1 ? 15 : 0;
    if (segs.some((s) => PICTURE_DIR_RE.test(nfkc(s)))) score += 12;
    if (/\.bmp$/i.test(file)) score += 4; // the classic UTAU icon (a 100 x 100 BMP)
    out.push({ path, score, depth: segs.length });
  }
  out.sort((a, b) => b.score - a.score || a.depth - b.depth || a.path.length - b.path.length || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return out.map((c) => c.path);
}

/**
 * Whether a sniffed picture (sniffPicture) can stand for the bank in a small square: no banner strip, no tiny glyph.
 * Tall full-body pictures are fine: the library crops them to the face (cropRegion).
 */
export function usablePicture(info) {
  if (!info) return false;
  const { width: w, height: h } = info;
  if (!w || !h) return true; // size unknown (AVIF, an odd JPEG): the browser decides
  if (Math.min(w, h) < 24) return false;
  return w / h <= 2 && h / w <= 3.2;
}

/**
 * The square of a tall full-body picture (height ≥ 1.3 × width) that shows the character's face, in pixels of a
 * width × height raster: { x, y, size }, or null when the picture needs no crop. alphaAt(x, y) gives a pixel's
 * opacity 0–255 (null: an opaque picture). A figure on a transparent background is framed from the top of its
 * outline, around its head (the opaque pixels of the outline's top band); an opaque picture keeps its top square.
 */
export function cropRegion(width, height, alphaAt = null) {
  const w = Math.floor(width);
  const ht = Math.floor(height);
  if (!(w > 0 && ht > 0) || ht < w * 1.3) return null;
  let x0 = 0;
  let y0 = 0;
  let x1 = w - 1;
  let y1 = ht - 1;
  let cx = w / 2;
  if (typeof alphaAt === 'function') {
    x0 = w; y0 = ht; x1 = -1; y1 = -1;
    for (let y = 0; y < ht; y++) {
      for (let x = 0; x < w; x++) {
        if (alphaAt(x, y) > 32) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          y1 = y;
        }
      }
    }
    if (x1 < 0) return null; // fully transparent
    const band = Math.max(1, Math.round(Math.min(x1 - x0 + 1, y1 - y0 + 1) * 0.35));
    let sum = 0;
    let n = 0;
    for (let y = y0; y < Math.min(y1 + 1, y0 + band); y++) {
      for (let x = x0; x <= x1; x++) {
        if (alphaAt(x, y) > 32) { sum += x; n++; }
      }
    }
    cx = n ? sum / n : (x0 + x1) / 2;
  }
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const trimmed = x0 > 0 || y0 > 0 || x1 < w - 1 || y1 < ht - 1;
  // a figure: the top ~40 % of its outline (head and shoulders); an opaque picture: its full-width top square
  let size = trimmed ? Math.max(Math.min(bw, Math.round(bh * 0.42)), Math.round(bh * 0.25)) : Math.min(w, ht);
  size = Math.max(1, Math.min(size, w, ht));
  const x = Math.round(Math.min(Math.max(cx - size / 2, 0), w - size));
  const y = Math.round(Math.min(Math.max(y0 - (trimmed ? size * 0.06 : 0), 0), ht - size));
  return { x, y, size };
}
