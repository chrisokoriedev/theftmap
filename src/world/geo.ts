// Picture-space helpers. Everything in map.json is in picture pixels; these turn it into metres.
import raw from '../data/map.json';

export type V2 = [number, number];
export const map = raw as any;
export const S: number = map.metresPerPixel;
export const CX = map.size[0] / 2, CY = map.size[1] / 2;
export const wx = (px: number) => (px - CX) * S;
export const wz = (py: number) => (py - CY) * S;
export const toPx = (x: number) => x / S + CX;
export const toPy = (z: number) => z / S + CY;

/** Height of flat ground: every road and building plot sits here. */
export const GROUND = 4;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
export function fbm(x: number, y: number, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; }
  return s / n;
}

/** Catmull-Rom smoothing of a traced line. */
export function smooth(pts: V2[], closed: boolean, step = 5): V2[] {
  const n = pts.length, out: V2[] = [];
  if (n < 3 && !closed) {
    const [a, b] = pts, k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 0; i <= k; i++) out.push([lerp(a[0], b[0], i / k), lerp(a[1], b[1], i / k)]);
    return out;
  }
  const at = (i: number): V2 => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const k = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

export function circlePts(cx: number, cy: number, r: number, n = 64): V2[] {
  return Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r] as V2);
}

/** Centreline of a road in pixels. */
export function roadLine(r: any): { pts: V2[]; closed: boolean } {
  if (r.circle) return { pts: circlePts(r.circle[0], r.circle[1], r.circle[2], Math.max(28, Math.round(r.circle[2] * 1.1))), closed: true };
  return { pts: smooth(r.pts, false, 4), closed: false };
}

export function inPoly(x: number, y: number, p: V2[]) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
}

// ---------------------------------------------------------------- distance fields

/** Field grid: covers the picture plus a margin of sea, 2 px per cell. */
export const FX0 = -180, FY0 = -130, FSTEP = 2, FW = 930, FH = 1130;

export class Field {
  constructor(public d: Float32Array) {}
  sample(px: number, py: number) {
    const x = clamp((px - FX0) / FSTEP - 0.5, 0, FW - 1.001), y = clamp((py - FY0) / FSTEP - 0.5, 0, FH - 1.001);
    const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * FW + i, d = this.d;
    return lerp(lerp(d[k], d[k + 1], u), lerp(d[k + FW], d[k + FW + 1], u), v);
  }
}

export function raster(draw: (c: CanvasRenderingContext2D) => void): Uint8Array {
  const cv = document.createElement('canvas');
  cv.width = FW; cv.height = FH;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.setTransform(1 / FSTEP, 0, 0, 1 / FSTEP, -FX0 / FSTEP, -FY0 / FSTEP);
  c.fillStyle = c.strokeStyle = '#fff';
  c.lineCap = c.lineJoin = 'round';
  draw(c);
  const px = c.getImageData(0, 0, FW, FH).data, out = new Uint8Array(FW * FH);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 3];
  return out;
}

/** Exact Euclidean distance (in metres) to the nearest cell where `on` is true. */
export function distance(on: (i: number) => boolean): Float32Array {
  const INF = 1e12, g = new Float64Array(FW * FH), N = Math.max(FW, FH);
  for (let i = 0; i < g.length; i++) g[i] = on(i) ? 0 : INF;
  const f = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  const pass = (n: number, off: number, st: number) => {
    for (let q = 0; q < n; q++) f[q] = g[off + q * st];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (k > 0 && s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; g[off + q * st] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  };
  for (let x = 0; x < FW; x++) pass(FH, x, FW);
  for (let y = 0; y < FH; y++) pass(FW, y * FW, 1);
  const out = new Float32Array(g.length), m = FSTEP * S;
  for (let i = 0; i < out.length; i++) out[i] = Math.min(Math.sqrt(g[i]) * m, 4000);
  return out;
}

export function blur(d: Float32Array, r: number, times = 2) {
  const t = new Float32Array(d.length), n = 2 * r + 1;
  for (let k = 0; k < times; k++) {
    for (let y = 0; y < FH; y++) {
      let s = 0; const o = y * FW;
      for (let x = -r; x <= r; x++) s += d[o + clamp(x, 0, FW - 1)];
      for (let x = 0; x < FW; x++) { t[o + x] = s / n; s += d[o + Math.min(FW - 1, x + r + 1)] - d[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < FW; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[clamp(y, 0, FH - 1) * FW + x];
      for (let y = 0; y < FH; y++) { d[y * FW + x] = s / n; s += t[Math.min(FH - 1, y + r + 1) * FW + x] - t[Math.max(0, y - r) * FW + x]; }
    }
  }
  return d;
}

export function trace(c: CanvasRenderingContext2D, pts: V2[], closed: boolean) {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  if (closed) c.closePath();
}
export function shape(c: CanvasRenderingContext2D, g: any) {
  if (g.ellipse) { c.beginPath(); c.ellipse(g.ellipse[0], g.ellipse[1], g.ellipse[2], g.ellipse[3], 0, 0, Math.PI * 2); }
  else trace(c, smooth(g.pts, true), true);
}
