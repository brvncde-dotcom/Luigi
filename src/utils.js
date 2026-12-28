export const TAU = Math.PI * 2;

export const FONT_CONDENSED =
  '"Avenir Next Condensed", "DIN Condensed", "Roboto Condensed", "Arial Narrow", Impact, sans-serif';
export const FONT_SANS =
  '"Avenir Next", "Segoe UI", "Helvetica Neue", Roboto, Arial, sans-serif';

export function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
}

// Small deterministic PRNG so the crowd is identical on every load.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, list) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

export function weightedPick(rng, entries) {
  let total = 0;
  for (const [, w] of entries) total += w;
  let r = rng() * total;
  for (const [value, w] of entries) {
    r -= w;
    if (r <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

export function shade(hex, amount) {
  // amount in [-255, 255]; positive lightens, negative darkens.
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amount, 0, 255);
  const g = clamp(((n >> 8) & 255) + amount, 0, 255);
  const b = clamp((n & 255) + amount, 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

export function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

// Circular difference on the unit interval, result in [-0.5, 0.5].
export function unitCircleDiff(a, b) {
  let d = a - b;
  while (d > 0.5) d -= 1;
  while (d < -0.5) d += 1;
  return d;
}

// Signed distance to an axis-aligned rounded rectangle.
// Negative inside, positive outside. (cx, cy) is the centre.
export function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Append a rounded-rectangle subpath (no beginPath / fill).
export function traceRoundRect(c, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r ?? 0, Math.abs(w) / 2, Math.abs(h) / 2));
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

// Begin a rounded-rectangle path.
export function rr(c, x, y, w, h, r) {
  c.beginPath();
  traceRoundRect(c, x, y, w, h, r);
}

// Inset a rounded rect by d on every side.
export function insetRect(rect, d) {
  return {
    x: rect.x + d,
    y: rect.y + d,
    w: rect.w - 2 * d,
    h: rect.h - 2 * d,
    r: Math.max(4, (rect.r ?? 0) - d),
  };
}

export function formatNumber(n) {
  return new Intl.NumberFormat('en-US').format(n);
}
