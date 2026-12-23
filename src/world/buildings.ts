// Village houses you can walk into, city towers, and small street buildings.
import { map, S, wx, wz, GROUND, rng } from './geo';
import { road, PLOT_X, PLOT_Y } from './terrain';
import { Kit } from './kit';
import { fence } from './roads';
import { collect } from './physics';
import { site, Theme } from './sites';

/** Building footprints in pixels (x, y, radius); trees keep out of these. */
export const footprints: [number, number, number][] = [];

const ROOF: Record<string, string> = { orange: '#d5572b', red: '#bf3b2c', blue: '#4a74a8', brown: '#8d7263' };

/** Slide a building off the road if its footprint would overlap. */
export function clearSpot(px: number, py: number, half: number): [number, number] {
  for (let i = 0; i < 14; i++) {
    const d = road.sample(px, py), need = half + 2.5;
    if (d >= need) break;
    const gx = road.sample(px + 3, py) - road.sample(px - 3, py), gy = road.sample(px, py + 3) - road.sample(px, py - 3), L = Math.hypot(gx, gy) || 1;
    px += (gx / L) * Math.min(3, (need - d) / S + 0.4); py += (gy / L) * Math.min(3, (need - d) / S + 0.4);
  }
  footprints.push([px, py, (half * 1.25) / S + 2]);
  return [px, py];
}

type HouseOpt = { w?: number; d?: number; h?: number; r?: number; roof: string; alongX?: boolean; wall?: string; chimney?: boolean };
/** Hollow house, door facing +z, floor at the current origin. */
export function house(k: Kit, o: HouseOpt) {
  const { w = 19, d = 15, h = 4.6, r = 6.2, roof, alongX = false, wall = '#e6d3b1', chimney = false } = o, t = 0.4, gw = 2.6, gh = 3.1;
  k.box(w + 0.8, 0.3, d + 0.8, 0, -0.05, 0, '#9c8a78');
  k.box(w - 0.4, 0.06, d - 0.4, 0, 0.25, 0, '#a97b4f', { solid: false });
  k.box(w, h, t, 0, 0.2, -d / 2 + t / 2, wall); for (const s of [1, -1]) k.box(t, h, d, s * (w / 2 - t / 2), 0.2, 0, wall);
  for (const s of [1, -1]) k.box((w - gw) / 2, h, t, s * (w + gw) / 4, 0.2, d / 2 - t / 2, wall);
  k.box(gw, h - gh, t, 0, 0.2 + gh, d / 2 - t / 2, wall);
  // Timber trim, door frame, open door, step.
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.6, h, 0.6, x * (w / 2 - 0.15), 0.2, z * (d / 2 - 0.15), '#7b5236', { solid: false });
  for (const s of [1, -1]) k.box(0.3, gh, 0.6, s * (gw / 2 + 0.1), 0.2, d / 2 - t / 2, '#6b4429', { solid: false });
  k.box(gw + 0.6, 0.35, 0.65, 0, 0.2 + gh, d / 2 - t / 2, '#6b4429', { solid: false });
  k.box(0.14, gh - 0.1, gw - 0.2, -gw / 2 - 0.1, 0.25, d / 2 + gw / 2 - 0.2, '#8d5a33', { solid: false });
  k.box(gw + 1.2, 0.18, 1.5, 0, 0, d / 2 + 0.9, '#b3a592');
  const win = (x: number, z: number, side: boolean) => {
    k.box(side ? 0.7 : 2.5, 2.1, side ? 2.5 : 0.7, x, 1.7, z, '#f4ead4', { solid: false }); k.box(side ? 0.78 : 2.0, 1.6, side ? 2.0 : 0.78, x, 1.95, z, '#7fb6d3', { solid: false });
    k.box(side ? 0.84 : 0.14, 1.6, side ? 0.14 : 0.84, x, 1.95, z, '#f4ead4', { solid: false });
  };
  for (const s of [1, -1]) { win(s * w * 0.31, d / 2 - t / 2, false); win(s * (w / 2 - t / 2), -d * 0.2, true); win(s * (w / 2 - t / 2), d * 0.22, true); win(s * w * 0.25, -d / 2 + t / 2, false); }
  k.gable(w, d, r, 0, h + 0.2, 0, ROOF[roof] ?? roof, alongX, 1.1, wall);
  if (chimney) k.box(1.8, r + 2.2, 1.8, w * 0.22, h, -d * 0.16, '#a99c8c', { solid: false });
  // Furniture.
  k.box(6, 0.05, 4.4, 0, 0.31, 0.6, '#a8443a', { solid: false }); k.box(5.2, 0.06, 3.6, 0, 0.31, 0.6, '#d9b26a', { solid: false });
  k.box(2.6, 0.7, 4.2, -w / 2 + 2, 0.3, -d / 2 + 3, '#7b5236'); k.box(2.4, 0.4, 3.9, -w / 2 + 2, 1.0, -d / 2 + 3, '#e8e2d2', { solid: false }); k.box(2.42, 0.42, 2.4, -w / 2 + 2, 1.02, -d / 2 + 3.7, '#4f7fa6', { solid: false }); k.box(1.8, 0.3, 0.8, -w / 2 + 2, 1.4, -d / 2 + 1.6, '#ffffff', { solid: false });
  k.box(2.8, 0.16, 1.7, 0, 1.15, 0.6, '#8d5a33'); for (const x of [-1.2, 1.2]) for (const z of [-0.6, 0.6]) k.box(0.18, 0.9, 0.18, x, 0.3, 0.6 + z, '#6b4429', { solid: false });
  for (const s of [1, -1]) { k.box(0.9, 0.6, 0.9, s * 2.2, 0.3, 0.6, '#9a673e'); k.box(0.14, 1.1, 0.9, s * 2.6, 0.9, 0.6, '#9a673e', { solid: false }); }
  k.box(4.4, 1.2, 1.1, w / 2 - 3.2, 0.3, -d / 2 + 1.1, '#c8b597'); k.box(4.5, 0.14, 1.2, w / 2 - 3.2, 1.5, -d / 2 + 1.1, '#5f6a70', { solid: false }); k.box(4.2, 0.9, 0.6, w / 2 - 3.2, 2.7, -d / 2 + 0.8, '#b28a5b', { solid: false });
  k.box(0.7, 2.6, 2.6, w / 2 - 1, 0.3, d / 2 - 3.4, '#7b5236'); for (let i = 0; i < 6; i++) k.box(0.2, 0.5, 0.26, w / 2 - 1.45, 0.8 + (i % 3) * 0.75, d / 2 - 4.2 + (i % 4) * 0.4, ['#b8453a', '#4f7fa6', '#d9b26a'][i % 3], { solid: false });
}

export function buildVillage(k: Kit) {
  const R = rng(41), roofs = ['red', 'blue', 'brown', 'orange'];
  for (const [x, y, roof, type] of map.village) {
    k.at(wx(x), GROUND, wz(y), 0, () => type ? house(k, { roof, alongX: true, w: 27, d: 17, h: 5, r: 6.6, chimney: roof === 'red' }) : house(k, { roof, w: 23, d: 19, h: 5, r: 8.4, chimney: roof === 'orange' }));
    footprints.push([x, y, 12]);
    // A smaller cottage and a store shed share each plot.
    const [x0, x1] = PLOT_X.find(p => x > p[0] && x < p[1])!, side = x > (x0 + x1) / 2 ? -1 : 1, cx = side > 0 ? x1 - 13 : x0 + 13, cy = y + 24 + R() * 5, row = PLOT_Y.find(p => y > p[0] && y < p[1])!;
    if (cy < row[1] - 9) { k.at(wx(cx), GROUND, wz(cy), side > 0 ? -Math.PI / 2 : Math.PI / 2, () => house(k, { roof: roofs[(R() * 4) | 0], w: 15, d: 12.5, h: 4.2, r: 5, wall: ['#ead9b8', '#dcc6a2', '#efe4cd'][(R() * 3) | 0] })); footprints.push([cx, cy, 9]); }
    const sx = side > 0 ? x0 + 10 : x1 - 10, sy = Math.min(y + 26, row[1] - 9);
    k.at(wx(sx), GROUND, wz(sy), side > 0 ? 0.1 : -0.1, () => { k.box(8, 4, 7, 0, 0, 0, '#a1764f'); k.gable(8, 7, 2.6, 0, 4, 0, '#7d6a5c', true, 0.7, '#a1764f'); k.box(2.6, 3, 0.2, 0, 0, 3.55, '#5f4129', { solid: false }); k.cyl(0.9, 0.9, 1.7, 5.4, 0, 1.6, '#80573a', 10); k.box(2.4, 1.2, 1.4, 5.8, 0, -1.6, '#b98b54'); }); footprints.push([sx, sy, 6]);
  }
  for (const [x0, x1] of PLOT_X) for (const [y0, y1] of PLOT_Y) {
    const c = (x0 + x1) / 2, i = 2;
    fence(k, [[c - 7, y1 - i], [x0 + i, y1 - i], [x0 + i, y0 + i], [c - 7, y0 + i]]); fence(k, [[c + 7, y0 + i], [x1 - i, y0 + i], [x1 - i, y1 - i], [c + 7, y1 - i]]);
  }
  // Farmyard: hay bale, pump and cart.
  k.at(wx(412), GROUND, wz(784), 0.3, () => { k.cyl(3, 3, 3.6, 0, 0, 0, '#d8a94c', 18); k.cyl(3.06, 3.06, 0.3, 0, 1.6, 0, '#a87b30', 18, false); });
  k.at(wx(405), GROUND, wz(822), 0.4, () => { k.box(9, 0.6, 3.4, 0, 0, 0, '#6b4a31'); k.bar([-2, 0, -1], [0, 7, 0], 0.4, '#80573a'); k.bar([-2, 0, 1], [0, 7, 0], 0.4, '#80573a'); k.bar([2, 0, 0], [0, 7, 0], 0.4, '#80573a'); k.bar([-5.5, 6, 0], [5, 8.4, 0], 0.6, '#94663f'); k.bar([-5.5, 6, 0], [-5.5, 0.4, 0], 0.16, '#5b4636'); k.box(1.6, 2.2, 1.6, 4.4, 6.6, 0, '#5d4633', { solid: false }); });
  // Riverside lodge: three timber halls stepping down towards the bridge.
  k.at(wx(412), GROUND, wz(985), -0.05, () => { k.box(26, 6, 22, 0, 0, 0, '#8a5b3c', { style: 1 }); k.at(0, 6, 0, 0, () => house(k, { roof: 'red', w: 24, d: 20, h: 5, r: 8, wall: '#a87350', alongX: true })); k.box(30, 0.6, 27, 0, 5.6, 1, '#6b452c'); });
  k.at(wx(418), GROUND, wz(1025), 0.12, () => { k.box(24, 9, 20, 0, 0, 0, '#7d5137', { style: 1 }); k.gable(24, 20, 7, 0, 9, 0, '#8a3f30', false, 1.6, '#7d5137'); });
  k.at(wx(410), GROUND, wz(1066), 0.28, () => { k.box(26, 8, 22, 0, 0, 0, '#8a5b3c', { style: 1 }); k.box(31, 0.6, 27, 0, 8, 0, '#6b452c'); k.gable(26, 22, 8, 0, 8.4, 0, '#4a74a8', true, 1.6, '#a87350'); for (const x of [-14, 14]) for (const z of [-12, 12]) k.bar([x, 0, z], [x, 8, z], 0.6, '#5d3d28'); });
}

const BODY: Record<string, string> = { glass: '#8fabc2', grey: '#b9b1a7', cream: '#dfcdb2', brick: '#bd8b6e', red: '#ecdfc6', blue: '#e4dccb' };
/** Lift housing and parapet, so every flat roof is a place you can stand. */
function rooftop(k: Kit, w: number, d: number, y: number) { const z = -d / 2 + 2.6; for (const s of [-1, 1]) { k.box(w, 1, 0.3, 0, y, s * (d / 2 - 0.15), '#d8d0c2'); k.box(0.3, 1, d, s * (w / 2 - 0.15), y, 0, '#d8d0c2'); } k.box(4.6, 3.1, 3.4, 0, y, z, '#cfc6b8', { roof: '#8f867c' }); k.box(1.9, 2.3, 0.14, 0, y, z + 1.72, '#6f8390', { solid: false }); k.box(0.5, 0.18, 0.16, 0, y + 2.45, z + 1.74, '#f2b63a', { solid: false }); return { y, z }; }
const themeOf = (kind: string, h: number, R: () => number): Theme => kind === 'glass' || (kind === 'grey' && h > 30) ? 'office' : h <= 20 ? (R() < 0.7 ? 'cafe' : 'office') : kind === 'cream' && h > 40 ? 'hotel' : 'home';

export function tower(k: Kit, w: number, d: number, h: number, kind: string, R: () => number) {
  const c = BODY[kind], st = kind === 'glass' ? 2 : 1, dark = kind === 'glass' ? '#6d8aa3' : '#8f867c';
  k.box(w + 5, 0.35, d + 5, 0, -0.1, 0, '#c9c0ae');
  if (kind === 'red' || kind === 'blue') {
    const cols = collect(() => k.box(w, h * 0.72, d, 0, 0, 0, c, { style: 1 })); site(k, { theme: 'cafe', w, d, h: h * 0.72, style: 1, wall: c, cols, signY: 3.6 }); k.gable(w, d, h * 0.38, 0, h * 0.72, 0, ROOF[kind], w > d, 1, c);
    k.box(3, 3.2, 0.3, 0, 0.2, d / 2 + 0.05, '#6b4429', { solid: false }); return;
  }
  const top = h > 62;
  const h1 = top ? h * 0.78 : h;
  const cols = collect(() => k.box(w, h1, d, 0, 0, 0, c, { style: st, roof: '#cfc6b8' })); const ry = top ? h + 1.1 : h1 + 1;
  k.box(w + 1.2, 1.1, d + 1.2, 0, 4.6, 0, dark, { solid: false }); // canopy line above the shopfronts
  k.box(w + 0.9, 1.4, d + 0.9, 0, h1 - 0.4, 0, dark, { roof: '#cfc6b8' });
  if (top) { k.box(w * 0.74, h - h1, d * 0.74, 0, h1 + 0.6, 0, c, { style: st, roof: '#cfc6b8' }); k.box(w * 0.78, 1.1, d * 0.78, 0, h, 0, dark, { roof: '#cfc6b8' }); }
  site(k, { theme: themeOf(kind, h, R), w, d, h: h1, style: st, wall: c, cols, roof: top ? rooftop(k, w * 0.78, d * 0.78, ry) : rooftop(k, w + 0.9, d + 0.9, ry) });
  const y = ry, q = top ? 0.5 : 0.8;
  for (let i = 0; i < 3; i++) k.box(2 + R() * 3, 1.4 + R() * 2, 2 + R() * 3, (i - 1) * w * q * 0.3, y, d * q * (0.12 + R() * 0.2), '#a59d92');
  if (h > 85) { k.cyl(0.25, 0.7, h * 0.2, 0, y + 3, -(d * (top ? 0.78 : 1)) / 2 + 2.6, '#8d8780', 6, false); }
  k.box(4.4, 3.8, 0.5, 0, 0.2, d / 2 + 0.1, '#4a4440', { solid: false }); k.box(5.6, 0.4, 2.6, 0, 4.1, d / 2 + 1.2, dark, { solid: false });
}

export function buildCities(k: Kit) {
  const R = rng(23);
  for (const [x, y, w, d, h, kind] of map.abuja) {
    const W = w * S * 0.82, D = d * S * 0.82, [px, py] = clearSpot(x, y, Math.hypot(W, D) * 0.44);
    k.at(wx(px), GROUND, wz(py), Math.atan2(px - 903, py - 733), () => tower(k, W, D, h, kind, R));
  }
  for (const [x, y, w, d, h, kind] of map.lagos) {
    const W = w * S * 0.86, D = d * S * 0.86, [px, py] = clearSpot(x, y, Math.max(W, D) * 0.6);
    k.at(wx(px), GROUND, wz(py), px < 560 ? 0.6 : px > 650 && py < 1720 ? -0.62 : 0, () => tower(k, W, D, h, kind, R));
  }
  // Curved glass tower, domed tower, courtyard block and market hall.
  const at = (px: number, py: number, ry: number, half: number, f: () => void) => { const [a, b] = clearSpot(px, py, half); k.at(wx(a), GROUND, wz(b), ry, f); };
  at(662, 1664, -0.6, 21, () => { const n = 34, plan = (i: number) => { const t = i / n, w = 34 * Math.sqrt(1 - (t * 0.94) ** 2.6) + 3; return { w, d: 22 - t * 6, x: (34 - w) * -0.22 }; }, per = Array.from({ length: n }, (_, i) => { const p = plan(i); return collect(() => k.box(p.w, 3.7, p.d, p.x, i * 3.65, 0, i % 6 === 5 ? '#d9e4ea' : '#7fa9c9', { style: 2 })); }); k.box(42, 0.35, 27, 0, -0.1, 0, '#c9c0ae'); site(k, { theme: 'office', name: 'The Sail', w: 37, d: 22, h: n * 3.65, fh: 3.65, floors: 28, style: 2, wall: '#7fa9c9', cols: [], per, plan, signY: 3.75 }); });
  at(720, 1583, 0, 15, () => { k.cyl(13, 13, 44, 0, 0, 0, '#a9b9c4', 26); for (let i = 1; i < 11; i++) k.cyl(13.4, 13.4, 1.1, 0, i * 4, 0, '#5d7f9c', 26, false); k.cyl(10.5, 13.6, 4, 0, 44, 0, '#dcd2bf', 26, false); k.cyl(8, 8, 6, 0, 48, 0, '#8ba4b5', 22, false); k.cyl(0.4, 8.4, 5, 0, 54, 0, '#cbbfa9', 22, false); k.at(0, 0, 16.6, 0, () => { const cols = collect(() => k.box(17, 5.2, 9, 0, 0, 0, '#8fabc2', { style: 2, roof: '#e6dfd2' })); site(k, { theme: 'cafe', name: 'Observatory Café', w: 17, d: 9, h: 5.2, style: 2, wall: '#8fabc2', cols, hall: true, signY: 4.1 }); }); });
  at(492, 1658, 0.6, 27, () => { for (const [w, d, x, z] of [[54, 12, 0, 19], [54, 12, 0, -19], [12, 26, 21, 0], [12, 26, -21, 0]]) { const cols = collect(() => k.box(w, 17, d, x, 0, z, '#ddd6c8', { style: 1, roof: '#f1ece0' })); if (z === 19) k.at(0, 0, 19, 0, () => site(k, { theme: 'hotel', name: 'Courtyard Hotel', w, d, h: 17, style: 1, wall: '#ddd6c8', cols })); } k.box(56, 1.2, 14, 0, 17, 19, '#8aa3b8', { solid: false }); });
  at(775, 1640, -0.62, 32, () => { for (const z of [-14, 14]) { const cols = collect(() => k.box(74, 11, 27, 0, 0, z, '#d9ccb4', { style: 1 })); if (z > 0) k.at(0, 0, z, 0, () => site(k, { theme: 'market', w: 74, d: 27, h: 11, style: 1, wall: '#d9ccb4', cols, hall: true, signY: 3.9 })); k.gable(74, 27, 7, 0, 11, z, '#5a7fa8', true, 1.2, '#d9ccb4'); } });
}
