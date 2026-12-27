// Pavements with kerbs, lamps, zebra crossings, shelters, benches and signs for the city roads.
import * as THREE from 'three';
import { map, S, wx, wz, toPx, toPy, roadLine, rng, GROUND } from './geo';
import { heightAt, coast } from './terrain';
import { solidMesh } from './physics';
import { footprints } from './buildings';
import { weather } from './detail';
import { Kit } from './kit';

export const JUNCTIONS: [number, number, number][] = [[873, 530, 9], [893, 655, 9], [867, 892, 9], [885, 804, 8], [740, 733, 8], [818, 731, 8], [968, 730, 8], [1066, 733, 8], [883, 571, 9], [855, 1110, 10], [500, 1718, 9], [583, 1585, 9], [50, 1787, 8], [838, 1146, 8], [620, 1534, 8], [650, 1535, 6]];
export const PAVED = /^(ring|spoke|lagos-(avenue|west|east)|park-road)/, KERB = 0.15, WIDE = 3.5;
type P = { x: number; z: number; dx: number; dz: number };

export function buildStreets(k: Kit): THREE.Group {
  const lines = map.roads.map((r: any) => ({ id: r.id as string, w: r.w as number, closed: roadLine(r).closed, p: roadLine(r).pts.map(q => [wx(q[0]), wz(q[1])]) })) as { id: string; w: number; closed: boolean; p: number[][] }[];
  const discs = JUNCTIONS.map(([x, y, q]) => [wx(x), wz(y), q * S * 0.95]), R = rng(83);
  const taken = (x: number, z: number, self: number) => { for (const [a, b, r] of discs) if (Math.hypot(a - x, b - z) < r + 0.2) return true; for (let i = 0; i < lines.length; i++) { if (i === self) continue; const l = lines[i], n = l.closed ? l.p.length : l.p.length - 1, lim = (l.w / 2 + 0.2) ** 2; for (let j = 0; j < n; j++) { const a = l.p[j], b = l.p[(j + 1) % l.p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); if ((a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2 < lim) return true; } } return coast.sample(toPx(x), toPy(z)) < 3; };
  const pos: number[] = [], col: number[] = [], idx: number[] = [], top = new THREE.Color('#b9b1a4'), edge = new THREE.Color('#dcd5c6');
  const quad = (v: number[][], c: THREE.Color) => { const o = pos.length / 3; for (const p of v) { pos.push(...p); col.push(c.r, c.g, c.b); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const h = (x: number, z: number) => Math.max(heightAt(x, z), GROUND) + KERB;
  lines.forEach((l, li) => {
    if (!PAVED.test(l.id)) return; const n = l.p.length, m = l.closed ? n : n - 1, pts: P[] = [];
    for (let i = 0; i < m; i++) { const a = l.p[i], b = l.p[(i + 1) % n], c = l.p[l.closed ? (i + 2) % n : Math.min(n - 1, i + 2)], z0 = l.p[l.closed ? (i - 1 + n) % n : Math.max(0, i - 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]), q = Math.max(1, Math.round(L / 3)); for (let j = 0; j < q; j++) { const t = j / q, d0 = [b[0] - z0[0], b[1] - z0[1]], d1 = [c[0] - a[0], c[1] - a[1]], n0 = Math.hypot(d0[0], d0[1]) || 1, n1 = Math.hypot(d1[0], d1[1]) || 1, dx = (d0[0] / n0) * (1 - t) + (d1[0] / n1) * t, dz = (d0[1] / n0) * (1 - t) + (d1[1] / n1) * t, D = Math.hypot(dx, dz) || 1; pts.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: dx / D, dz: dz / D }); } }
    if (l.closed) pts.push(pts[0]); else { const e = l.p[n - 1], p = pts[pts.length - 1]; pts.push({ x: e[0], z: e[1], dx: p.dx, dz: p.dz }); }
    for (const s of [-1, 1]) {
      const at = (p: P, o: number) => [p.x - p.dz * s * o, p.z + p.dx * s * o], a0 = l.w / 2 - 0.02, a1 = l.w / 2 + 0.28, a2 = l.w / 2 + WIDE; let run = 0;
      const ok = pts.map(p => ![a0 + 0.2, a2].some(o => { const q = at(p, o); return taken(q[0], q[1], li); }));
      for (let i = 0; i < pts.length - 1; i++) {
        if (!ok[i] || !ok[i + 1]) { run = 0; continue; }
        const [A0, A1, A2, B0, B1, B2] = [at(pts[i], a0), at(pts[i], a1), at(pts[i], a2), at(pts[i + 1], a0), at(pts[i + 1], a1), at(pts[i + 1], a2)], Y = (q: number[], d = 0) => [q[0], h(q[0], q[1]) + d, q[1]], o = (v: number[][]) => (s < 0 ? v : [v[1], v[0], v[3], v[2]]);
        quad(o([Y(A0, -0.3), Y(B0, -0.3), Y(B0), Y(A0)]), edge); quad(o([Y(A0), Y(B0), Y(B1), Y(A1)]), edge); quad(o([Y(A1), Y(B1), Y(B2), Y(A2)]), top); quad(o([Y(A2), Y(B2), Y(B2, -0.5), Y(A2, -0.5)]), edge);
        if (!run) quad([Y(A0, -0.4), Y(A2, -0.4), Y(A2), Y(A0)], edge); if (!ok[i + 2]) quad([Y(B0, -0.4), Y(B2, -0.4), Y(B2), Y(B0)], edge);
        run++; const g = run + (s > 0 ? 5 : 0), ry = Math.atan2(-pts[i].dz * s, pts[i].dx * s) + Math.PI, put = (off: number, fn: () => void) => { const q = at(pts[i], off); k.at(q[0], h(q[0], q[1]), q[1], ry, fn); }; // local +z faces the road
        if (g % 11 === 6) put(l.w / 2 + 0.75, () => lamp(k));
        else if (g % 46 === 30) put(l.w / 2 + 2.7, () => shelter(k, R));
        else if (g % 23 === 12) put(l.w / 2 + 2.9, () => bench(k));
        else if (g % 23 === 14) put(l.w / 2 + 2.9, () => { k.cyl(0.32, 0.26, 0.95, 0, 0, 0, '#2f6b4f', 10); k.cyl(0.36, 0.36, 0.08, 0, 0.95, 0, '#24513c', 10, false); });
        else if (g % 37 === 20 && l.w > 10) put(l.w / 2 + 2.9, () => planter(k, R));
      }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); solidMesh(new Float32Array(pos), new Uint32Array(idx));
  const m = new THREE.Mesh(g, weather(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'dGround', 'b', 2.6, 0.95)); m.receiveShadow = true; const out = new THREE.Group(); out.add(m, crossings(lines, discs)); return out;
}

function lamp(k: Kit) { k.box(0.42, 0.5, 0.42, 0, 0, 0, '#3c4348', { solid: false }); k.box(0.16, 7.4, 0.16, 0, 0, 0, '#4b545a'); k.bar([0, 7.2, 0], [0, 7.8, 2], 0.12, '#4b545a'); k.box(0.34, 0.14, 0.95, 0, 7.74, 2.3, '#4b545a', { solid: false }); k.box(0.26, 0.06, 0.8, 0, 7.69, 2.3, '#fff3cf', { solid: false }); }
function bench(k: Kit) { k.box(1.9, 0.09, 0.5, 0, 0.44, 0, '#9a653d'); k.box(1.9, 0.42, 0.08, 0, 0.56, -0.26, '#9a653d', { solid: false }); for (const x of [-0.75, 0.75]) k.box(0.09, 0.46, 0.46, x, 0, 0, '#3c4348', { solid: false }); }
function planter(k: Kit, R: () => number) { k.box(2.4, 0.6, 1, 0, 0, 0, '#a89f90'); for (let i = 0; i < 7; i++) k.geo(BUSH, (R() - 0.5) * 1.9, 0.75 + R() * 0.15, (R() - 0.5) * 0.5, ['#4f8f2f', '#5fa238', '#3f7a2a'][i % 3], undefined, [0.38, 0.32, 0.36]); for (let i = 0; i < 6; i++) k.box(0.13, 0.13, 0.13, (R() - 0.5) * 2, 1.0 + R() * 0.1, (R() - 0.5) * 0.7, ['#e8452f', '#f4c02f', '#f27fb0'][i % 3], { solid: false }); }
const BUSH = new THREE.IcosahedronGeometry(1, 1), ADS = ['#d9372b', '#1f7a8c', '#e7a52c', '#3f6fb0'];
function shelter(k: Kit, R: () => number) { const c = ADS[(R() * 4) | 0]; for (const x of [-2, 2]) k.box(0.12, 2.6, 0.12, x, 0, -0.5, '#3c4348'); k.box(4.6, 0.14, 1.9, 0, 2.6, 0.1, '#39464e'); k.box(4.1, 1.7, 0.06, 0, 0.6, -0.55, '#8fb9cb', { style: 0 }); k.box(3, 0.1, 0.45, 0, 0.48, -0.2, '#9a653d'); k.box(0.12, 2.1, 1.3, -2.05, 0.25, 0.1, c); k.box(0.9, 0.5, 0.05, 2.6, 2.3, 0.1, '#1d5fa8', { solid: false }); k.box(0.08, 2.4, 0.08, 2.6, 0, 0.1, '#3c4348', { solid: false }); }

/** Zebra stripes on every road that meets a junction. */
function crossings(lines: { id: string; w: number; closed: boolean; p: number[][] }[], discs: number[][]) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 16; const c = cv.getContext('2d')!; c.fillStyle = '#efe7d6'; for (let i = 0; i < 8; i++) c.fillRect(8 + i * 32, 0, 18, 16); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const pos: number[] = [], uv: number[] = [], idx: number[] = []; for (const [x, z, r] of discs) for (const l of lines) { if (!PAVED.test(l.id)) continue; const n = l.closed ? l.p.length : l.p.length - 1; for (let i = 0; i < n; i++) { const a = l.p[i], b = l.p[(i + 1) % l.p.length], da = Math.hypot(a[0] - x, a[1] - z), db = Math.hypot(b[0] - x, b[1] - z), D = r + 2.6; if ((da - D) * (db - D) > 0) continue; const u = (D - da) / (db - da || 1), px = a[0] + (b[0] - a[0]) * u, pz = a[1] + (b[1] - a[1]) * u, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, o = pos.length / 3, y = Math.max(heightAt(px, pz), GROUND) + 0.085; for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(px - dz * e * l.w * 0.47 + dx * f * 1.7, y, pz + dx * e * l.w * 0.47 + dz * f * 1.7); uv.push((e + 1) / 2, (f + 1) / 2); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 })); m.receiveShadow = true; return m;
}
void footprints;
