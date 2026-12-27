// The small things in the picture: carts, crates, barrels, huts, the slipway, conveyor and lodge walkways, fireflies and glitter.
import * as THREE from 'three';
import { wx, wz, GROUND, rng, V2 } from './geo';
import { heightAt } from './terrain';
import { containers } from './landmarks';
import { link } from './links';
import { Kit } from './kit';

type P3 = [number, number, number];
const spot = (k: Kit, x: number, y: number, r: number, fn: () => void) => k.at(wx(x), Math.max(GROUND, heightAt(wx(x), wz(y))), wz(y), r, fn);
const crate = (k: Kit, x: number, z: number, s: number, c: string, y = 0) => { k.box(s, s * 0.9, s, x, y, z, c); for (const q of [-1, 1]) for (const h of [0.02, 0.8]) k.box(s * 1.04, s * 0.1, 0.1, x, y + s * h, z + q * s * 0.5, '#6b4627', { solid: false }); };
const barrel = (k: Kit, x: number, z: number, c: string, y = 0) => { k.cyl(0.55, 0.55, 1.6, x, y, z, c, 14); for (const h of [0.35, 1.1]) k.cyl(0.59, 0.59, 0.12, x, y + h, z, '#3f3a36', 14, false); };

export function buildDetails(k: Kit) {
  const R = rng(97);
  // Luggage train on the diagonal runway.
  spot(k, 1022, 1159, -1.28, () => { k.box(2, 1.1, 3.2, 0, 0.45, 0, '#e7a52c'); k.box(1.8, 1.2, 0.15, 0, 1.5, 0.3, '#39464e', { solid: false }); k.box(2, 0.12, 1.6, 0, 2.6, -0.5, '#e7a52c', { solid: false }); for (const i of [1, 2, 3]) { const z = -4.2 * i; k.box(2.1, 0.3, 3.4, 0, 0.6, z, '#8d989f'); k.box(0.12, 0.12, 0.9, 0, 0.7, z + 2.1, '#3c4348', { solid: false }); for (let j = 0; j < 7; j++) k.box(0.7, 0.5, 0.95, (j % 2) * 0.9 - 0.45, 0.9 + ((j / 4) | 0) * 0.52, z - 1 + (j % 4) * 0.62, ['#7c3f2b', '#26364a', '#2f6b4f', '#a33d3a', '#c9a46c'][(R() * 5) | 0], { solid: false }); } for (const z of [1, -1, -3.2, -5.2, -7.4, -9.4, -11.6, -13.6]) for (const s of [-1, 1]) k.geo(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), s * 0.95, 0.42, z, '#23272a', [0, 0, Math.PI / 2]); });
  // Loose freight around the airfield, as drawn.
  spot(k, 1002, 1213, 0.1, () => containers(k, 1, 1, 1, R, '#5d7391')); spot(k, 971, 1281, 0.15, () => { k.box(12, 7, 8, 0, 0, 0, '#b8392c'); for (let i = -2; i <= 2; i++) k.box(0.3, 6.6, 8.2, i * 2.6, 0.1, 0, '#8f2b21', { solid: false }); });
  spot(k, 990, 1264, 0, () => { for (const [x, z] of [[0, 0], [1.4, 0.4], [0.6, 1.5], [3, -0.4]]) barrel(k, x, z, '#b05a35'); crate(k, -2, 0.6, 1.6, '#b98b54'); }); spot(k, 786, 1209, 0.5, () => { crate(k, 0, 0, 2.4, '#b5532f'); crate(k, 2.9, 0.5, 2.4, '#c96a3b'); crate(k, 1.5, 0.2, 1.8, '#a8472b', 2.2); });
  spot(k, 1296, 1042, 0.4, () => { for (let i = 0; i < 5; i++) barrel(k, i * 1.7 - 3, (i % 2) * 1.3, i % 2 ? '#6f5a45' : '#85705a'); crate(k, 5.4, 0.3, 2, '#94785a'); }); spot(k, 873, 1106, 0.2, () => { k.box(5, 3.4, 4, 0, 0, 0, '#8d989f'); k.box(5.4, 0.3, 4.4, 0, 3.4, 0, '#6f7a81', { solid: false }); }); spot(k, 931, 888, 0.05, () => { k.box(9, 3.6, 4.5, 0, 0, 0, '#8b857c'); k.box(9.4, 0.4, 4.9, 0, 3.6, 0, '#6e6962', { solid: false }); });
  // Roadside stalls on the way to the woods.
  spot(k, 765, 869, 0.1, () => { k.box(9, 4, 6, 0, 0, 0, '#d9b98a'); k.box(10, 0.4, 7.4, 0, 4, 0, '#a1764f'); k.box(3, 2.2, 0.2, 1.8, 1.3, 3.05, '#5b3f2b', { solid: false }); crate(k, -6, 1, 1.4, '#b98b54'); }); spot(k, 766, 899, 0.05, () => { k.box(13, 4.4, 8, 0, 0, 0, '#b8392c'); k.gable(13, 8, 3, 0, 4.4, 0, '#8f2b21', true, 0.8, '#b8392c'); k.box(3, 3.2, 0.2, 0, 0, 4.05, '#5b3f2b', { solid: false }); });
  // Tall cactus by the oasis.
  for (const [x, y, s] of [[1269, 896, 1.5], [1392, 905, 1], [1210, 850, 0.8]]) spot(k, x, y, x, () => { const g = '#4f7f3a', c = (r: number, h: number, a: number, b: number, z: number) => { k.cyl(r * s, r * s, h * s, a * s, b * s, z * s, g, 10); k.geo(new THREE.SphereGeometry(r * s, 10, 6), a * s, (b + h) * s, z * s, g); }; c(0.8, 8, 0, 0, 0); c(0.5, 2.6, 2, 3.8, 0); c(0.5, 2, -1.9, 3, 0.2); k.bar([0, 4 * s, 0], [2 * s, 4 * s, 0], 0.9 * s, g); k.bar([0, 3.2 * s, 0], [-1.9 * s, 3.2 * s, 0], 0.9 * s, g); });
  // Port: tally hut, fuel drums and a tall rack at the east edge, more stacks in the yard.
  spot(k, 1248, 1806, 0, () => { k.box(9, 4.6, 7, 0, 0, 0, '#c9a878'); k.gable(9, 7, 2.6, 0, 4.6, 0, '#8d7263', true, 0.8, '#c9a878'); k.box(2, 2.8, 0.2, 0, 0, 3.55, '#5b3f2b', { solid: false }); k.at(0, 0, -20, 0, () => { for (const x of [-3, 3]) for (const z of [-6, 0, 6]) k.box(0.3, 7, 0.3, x, 0, z, '#7a4f2f'); for (const y of [0.4, 2.8, 5.2]) { k.box(6.4, 0.2, 12.6, 0, y, 0, '#94663f'); for (let i = 0; i < 7; i++) k.box(1.4, 1.2, 1.2, (R() - 0.5) * 4, y + 0.2, -5 + i * 1.6, ['#b98b54', '#4c7a8f', '#b5532f'][(R() * 3) | 0], { solid: false }); } }); });
  spot(k, 1232, 1812, 0, () => { for (let i = 0; i < 9; i++) barrel(k, (i % 3) * 1.4, ((i / 3) | 0) * 1.4, ['#b8392c', '#2f6fb0', '#6f7a81'][(R() * 3) | 0]); }); spot(k, 1229, 1784, 0, () => { k.box(3.4, 4, 3.4, 0, 0, 0, '#5d7391'); k.box(3.8, 0.3, 3.8, 0, 4, 0, '#3c4c60', { solid: false }); });
  for (const [x, y, n] of [[978, 1800, 2], [1022, 1806, 2], [1048, 1826, 3], [1146, 1800, 2], [1172, 1812, 2], [1206, 1800, 2]]) spot(k, x, y, 0, () => containers(k, 1, n, 2, R)); spot(k, 1166, 1772, 0, () => containers(k, 1, 2, 2, R, '#2f6b4f'));
  // Refinery slipway: tarmac running down into the water.
  { const A: V2 = [1404, 1772], B: V2 = [1372, 1834], a = [wx(A[0]), wz(A[1])], b = [wx(B[0]), wz(B[1])], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ya = GROUND + 0.1, yb = -1.4; k.at((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]), () => { const w = 15, p: P3[] = [[-w, ya, -L / 2], [-w, yb, L / 2], [w, yb, L / 2], [w, ya, -L / 2]]; k.face(p, '#a79a93'); k.solidTris([p[0], p[1], p[2], p[0], p[2], p[3]]); for (const s of [-w, w]) { k.face([[s, ya, -L / 2], [s, yb, L / 2], [s, -6, L / 2], [s, -6, -L / 2]], '#857a73'); k.bar([s, ya + 0.3, -L / 2], [s, yb + 0.3, L / 2], 0.8, '#d8cfc0'); } }); }
  // Covered conveyor between warehouse and barn, pipe racks between the small tanks.
  { const a = [wx(1396), wz(1735)], b = [wx(1424), wz(1748)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.at((a[0] + b[0]) / 2, GROUND, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]), () => { k.box(4, 3.2, L + 14, 0, 8, 0, '#7b98b8'); k.box(4.6, 0.4, L + 15, 0, 11.2, 0, '#5f7f9f', { solid: false }); for (const z of [-L / 3, 0, L / 3]) for (const s of [-1.8, 1.8]) k.bar([s, 0, z], [s, 8, z], 0.4, '#6f7a81'); }); }
  spot(k, 1332, 1626, 0, () => { for (const [x, r, h, c] of [[-14, 9, 11, '#ddd5c6'], [6, 9, 11, '#ddd5c6'], [22, 7, 9, '#e8e0d2']] as [number, number, number, string][]) { k.cyl(r, r, h, x, 0, 8, c, 26); k.cyl(r + 0.4, r + 0.4, 0.5, x, h - 0.5, 8, '#b9ad9d', 26, false); } k.box(16, 2, 8, -5, 11, 4, '#b8392c', { solid: false }); for (const y of [3, 4.4]) { k.bar([-24, y, -4], [30, y, -4], 0.6, '#8d989f'); for (const x of [-14, 6, 22]) k.bar([x, y, -4], [x, y, 2], 0.5, '#8d989f'); } for (let x = -22; x <= 30; x += 8.6) k.bar([x, 0, -4], [x, 5, -4], 0.4, '#6f7a81'); });
  k.at(wx(1396), GROUND, wz(1577), 0, () => { k.geo(new THREE.CylinderGeometry(0.5, 7, 6, 20, 1, true), -6, 12, 0, '#d8cfc0', [0, 0, Math.PI / 2]); k.box(3, 9, 3, -5, 0, 0, '#8d857b'); }); // the horn-shaped intake
  // Lodge walkways and stairs over the river bank.
  { const rail = (x: number, z0: number, z1: number, y: number) => { k.box(5, 0.35, z1 - z0, x, y, (z0 + z1) / 2, '#a8713f'); for (let z = z0; z <= z1; z += 6) for (const s of [-2.4, 2.4]) k.bar([x + s, -3, z], [x + s, y + (s > 0 ? 1.4 : 0), z], 0.4, '#6b4627'); k.bar([x + 2.4, y + 1.4, z0], [x + 2.4, y + 1.4, z1], 0.2, '#8a5a33'); };
    k.at(wx(424), GROUND, wz(1026), 0.02, () => { rail(9, -72, 72, 5.4); for (const z of [-55, 5, 58]) k.box(12, 0.35, 5, 1, 5.4, z, '#a8713f'); const n = 14; for (let i = 0; i < n; i++) k.box(4.4, 0.3, 1.1, 9, (5.4 * (n - i - 1)) / n, 73 + i, '#b98350'); }); link(k, [wx(431), GROUND, wz(1085)], [wx(430), GROUND + 5.9, wz(1068)], 'Go up to the walkway', 'Go down to the garden', 5, 3); }
  // Garden Park sign and flower beds.
  for (let i = 0; i < 26; i++) { const a = R() * 6.283, x = 268 + Math.cos(a) * (58 + R() * 30), y = 440 + Math.sin(a) * (46 + R() * 26); spot(k, x, y, a, () => { for (let j = 0; j < 9; j++) k.box(0.4, 0.5 + R() * 0.3, 0.4, (R() - 0.5) * 5, 0, (R() - 0.5) * 3, ['#e8452f', '#f4c02f', '#f27fb0', '#fffaf0', '#b06fd0'][(R() * 5) | 0], { solid: false }); }); }
}

/** Glowing motes: fireflies in the woods and light on the bay, where the picture has them. */
export const glowTime = { value: 0 };
export function motes(): THREE.Points {
  const R = rng(13), p: number[] = [], a: number[] = [], add = (x: number, y: number, n: number, r: number, h: number, kind: number) => { for (let i = 0; i < n; i++) { const X = wx(x + (R() - 0.5) * r), Z = wz(y + (R() - 0.5) * r), g = kind ? 0.25 : Math.max(GROUND, heightAt(X, Z)) + 0.6 + R() * h; p.push(X, g, Z); a.push(R() * 6.28, 0.5 + R(), kind); } };
  for (const [x, y, n] of [[207, 447, 14], [241, 580, 16], [383, 590, 14], [607, 611, 16], [655, 1015, 26], [672, 1050, 26], [700, 1045, 24], [735, 1078, 22], [775, 1060, 18], [830, 1070, 18], [784, 1097, 12], [268, 440, 20], [712, 645, 22]]) add(x, y, n, 26, 3.2, 0);
  for (let i = 0; i < 240; i++) { const t = R(); add(545 + (R() - 0.5) * (50 + 170 * t), 1185 + t * 85, 1, 6, 0, 1); } add(525, 975, 26, 34, 0, 1); add(500, 285, 16, 24, 0, 1); add(528, 575, 20, 26, 0, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(a, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: glowTime }, vertexShader: `attribute vec3 info; uniform float t; varying float vA; varying float vK; void main(){ vec3 q = position; float f = 1.0 - info.z; q.x += sin(t*0.5*info.y + info.x)*2.2*f; q.y += sin(t*0.8*info.y + info.x*2.0)*0.7*f; q.z += cos(t*0.43*info.y + info.x)*2.2*f; vK = info.z; vA = f > 0.5 ? smoothstep(-0.2, 0.9, sin(t*1.6*info.y + info.x*3.0)) : pow(max(0.0, sin(t*1.9*info.y + info.x*5.0)), 6.0);
    vec4 mv = modelViewMatrix*vec4(q,1.0); gl_Position = projectionMatrix*mv; float d = -mv.z; gl_PointSize = clamp((f > 0.5 ? 190.0 : 420.0)/d, 2.2, 30.0); }`, fragmentShader: 'varying float vA; varying float vK; void main(){ float r = length(gl_PointCoord - 0.5)*2.0; float g = pow(max(0.0, 1.0 - r), 2.2) + smoothstep(0.35, 0.1, r)*0.8; gl_FragColor = vec4(mix(vec3(1.0,0.86,0.28), vec3(0.8,0.95,1.0), vK)*g*vA, 1.0); }' });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 3; return o;
}
