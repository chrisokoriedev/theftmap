// Forests: thousands of instanced trees, grouped in chunks with a cheap far version.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { map, wx, wz, V2, inPoly, smooth, rng, noise } from './geo';
import { heightAt, coast, road, desert, PLOT_X, PLOT_Y } from './terrain';
import { solidCyl } from './physics';
import { footprints } from './buildings';

type Kind = 'leaf' | 'pine' | 'palm' | 'bush';
const C = (c: string) => new THREE.Color(c);

function tint(g: THREE.BufferGeometry, lo: string, hi: string, y0: number, y1: number, center?: THREE.Vector3) {
  if (g.index) g = g.toNonIndexed();
  const P = g.attributes.position, N = g.attributes.normal, c = new Float32Array(P.count * 3), a = C(lo), b = C(hi), t = new THREE.Color(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    t.copy(a).lerp(b, THREE.MathUtils.clamp((v.y - y0) / (y1 - y0), 0, 1)).toArray(c, i * 3);
    if (center) { v.sub(center).normalize(); v.y += 0.25; v.normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv');
  return g;
}
const blob = (x: number, y: number, z: number, r: number, det: number, lo: string, hi: string, y0: number, y1: number) =>
  tint(new THREE.IcosahedronGeometry(r, det).scale(1, 0.86, 1).translate(x, y, z), lo, hi, y0, y1, new THREE.Vector3(x, y, z));

function models(): Record<Kind, THREE.BufferGeometry[]> {
  const D = '#2c5a1c', L = '#8fc040';
  const crown = (det: number, n: number) => ([[0, 8.6, 0, 3.7], [2.5, 7.0, 0.8, 2.9], [-2.4, 7.2, 1.2, 2.8], [0.3, 6.9, -2.5, 2.8], [0.4, 6.6, 2.6, 2.6]] as number[][]).slice(0, n).map(b => blob(b[0], b[1], b[2], b[3], det, D, L, 4.2, 11.6));
  const trunk = tint(new THREE.CylinderGeometry(0.42, 0.7, 6, 7).translate(0, 3, 0), '#4b2f1c', '#7b5234', 0, 6);
  const cone = (y: number, r: number, h: number, seg: number) => tint(new THREE.ConeGeometry(r, h, seg).translate(0, y + h / 2, 0), '#1f4a2a', '#5d9a45', y - 0.5, y + h * 1.1);
  const pine = [tint(new THREE.CylinderGeometry(0.3, 0.5, 3, 6).translate(0, 1.5, 0), '#4b2f1c', '#6e4a30', 0, 3), cone(2, 3.5, 5, 9), cone(5, 2.8, 4.6, 9), cone(8, 2.0, 4.2, 9), cone(10.8, 1.2, 3.4, 8)];
  // Palm: leaning trunk and drooping fronds.
  const pt = new THREE.CylinderGeometry(0.28, 0.5, 9, 7, 6).translate(0, 4.5, 0), P = pt.attributes.position;
  for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + (P.getY(i) / 9) ** 2 * 1.4);
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const f = new THREE.PlaneGeometry(1.5, 5.4, 2, 5).rotateX(-Math.PI / 2).translate(0, 0, 2.7), Q = f.attributes.position;
    for (let k = 0; k < Q.count; k++) { const z = Q.getZ(k), u = z / 5.4; Q.setY(k, 0.9 * Math.sin(u * 2.2) - 2.6 * u * u - Math.abs(Q.getX(k)) * 0.45); Q.setX(k, Q.getX(k) * (0.35 + Math.sin(u * 2.9))); }
    f.computeVertexNormals(); f.rotateY((i / 9) * Math.PI * 2 + (i % 2) * 0.2); f.translate(1.4, 8.9 + (i % 2) * 0.3, 0);
    fronds.push(tint(f, '#2f6b2a', '#8cc152', 6.6, 9.8));
  }
  const m = (a: THREE.BufferGeometry[]) => mergeGeometries(a.map(g => (g.index ? g.toNonIndexed() : g)).map(g => { g.deleteAttribute('uv'); return g; }))!;
  return {
    leaf: [m([trunk, ...crown(1, 5)]), m(crown(0, 3).concat(tint(new THREE.CylinderGeometry(0.5, 0.7, 5, 4).translate(0, 2.5, 0), '#4b2f1c', '#7b5234', 0, 6))), blob(0, 6.9, 0, 4.7, 0, D, L, 2.6, 10.8)],
    pine: [m(pine), m([cone(1.5, 3.4, 7, 6), cone(6.5, 2.2, 7.6, 6)]), cone(1.5, 3.2, 12, 4)],
    palm: [m([tint(pt, '#6b4a2f', '#a5815a', 0, 9), ...fronds]), m([tint(new THREE.CylinderGeometry(0.4, 0.5, 9, 4).translate(0.4, 4.5, 0), '#6b4a2f', '#a5815a', 0, 9), ...fronds.filter((_, i) => i % 2 === 0)]), blob(1.2, 9.2, 0, 3.4, 0, '#2f6b2a', '#8cc152', 6.6, 11)],
    bush: [m([blob(0, 0.8, 0, 1.5, 1, D, '#86b63d', 0, 2.2), blob(1.1, 0.6, 0.4, 1.0, 1, D, '#86b63d', 0, 2)]), m([blob(0, 0.8, 0, 1.6, 0, D, '#86b63d', 0, 2.2)]), new THREE.TetrahedronGeometry(0.01)],
  };
}

export const treeTime = { value: 0 };
export class Forest {
  group = new THREE.Group();
  count = 0;
  private lods: { m: THREE.InstancedMesh[]; c: THREE.Vector3; r: number; on: number }[] = [];

  constructor() {
    const R = rng(11), list: { k: Kind; x: number; z: number; s: number; y: number }[] = [];
    const put = (k: Kind, px: number, py: number, s: number, minRoad = 5, minShore = 5) => {
      if (road.sample(px, py) < minRoad || coast.sample(px, py) < minShore || footprints.some(f => (f[0] - px) ** 2 + (f[1] - py) ** 2 < f[2] ** 2)) return;
      const x = wx(px), z = wz(py), y = heightAt(x, z);
      list.push({ k, x, z, s, y: y - 0.15 });
      if (k !== 'bush') solidCyl(x, y + 3, z, 3, 0.5 * s);
    };
    const step = 6; // px between forest trees
    for (const f of map.forests) {
      const poly = smooth(f.pts, true), xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += step) for (let x = Math.min(...xs); x < Math.max(...xs); x += step) {
        const px = x + (R() - 0.5) * step * 0.95, py = y + (R() - 0.5) * step * 0.95;
        if (!inPoly(px, py, poly)) continue;
        const n = noise(px * 0.03, py * 0.03);
        put(f.mix === 'mixed' ? (n + R() * 0.4 > 0.72 ? 'pine' : 'leaf') : R() < 0.03 ? 'pine' : 'leaf', px, py, 0.85 + R() * 0.55, 7, 9);
      }
    }
    for (const [x, y] of map.pines) for (let i = 0; i < 7; i++) put('pine', x + (R() - 0.5) * 20, y + (R() - 0.5) * 20, 0.9 + R() * 0.7);
    for (const [x, y] of map.trees) { put('leaf', x, y, 1.1 + R() * 0.4, 4, 3); for (let i = 0; i < 3; i++) put('bush', x + (R() - 0.5) * 14, y + (R() - 0.5) * 14, 0.8 + R() * 0.7, 4, 3); }
    for (const [x, y] of map.palms) { put('palm', x, y, 1.15 + R() * 0.45, 1, 2); if (R() < 0.7) put('palm', x + (R() - 0.5) * 14, y + (R() - 0.5) * 12, 0.95 + R() * 0.4, 1, 2); put('bush', x + (R() - 0.5) * 9, y + (R() - 0.5) * 9, 0.9, 2, 2); }
    // Mangrove scrub on the delta islands.
    for (let i = 0; i < 5200; i++) { const x = 900 + R() * 600, y = 1170 + R() * 500; if (this.marsh(x, y)) put('bush', x, y, 1.1 + R() * 1.5, 6, 3); }
    // Garden Park and village greenery, open-field scatter.
    for (let i = 0; i < 260; i++) put(R() < 0.75 ? 'bush' : 'leaf', 145 + R() * 320, 300 + R() * 300, 0.7 + R() * 0.5, 6, 8);
    for (const [x0, x1] of PLOT_X) for (const [y0, y1] of PLOT_Y) {
      for (let i = 0; i < 16; i++) { const l = R() < 0.5; put(i < 9 ? 'leaf' : 'bush', l ? x0 + 4 + R() * 6 : x1 - 4 - R() * 6, y0 + 5 + R() * (y1 - y0 - 10), 0.6 + R() * 0.45, 3, 3); }
      for (let i = 0; i < 7; i++) put(R() < 0.6 ? 'leaf' : 'bush', x0 + 6 + R() * (x1 - x0 - 12), y0 + 4 + R() * 7, 0.6 + R() * 0.4, 3, 3);
    }
    for (let i = 0; i < 900; i++) { const x = 600 + R() * 900, y = 60 + R() * 1330; if (desert.sample(x, y) < 0.25 && Math.hypot(x - 903, y - 733) > 185 && Math.hypot(x - 750, y - 292) > 125 && !(x > 865 && x < 1245 && y > 990 && y < 1262)) put(R() < 0.8 ? 'bush' : 'leaf', x, y, 0.7 + R() * 0.7, 9, 12); }
    // Street trees around the dome and through Lagos.
    for (let i = 0; i < 420; i++) { const a = R() * 6.283, r = 86 + R() * 68; put(R() < 0.45 ? 'leaf' : R() < 0.5 ? 'palm' : 'bush', 903 + Math.cos(a) * r, 733 + Math.sin(a) * r, 0.6 + R() * 0.35, 3, 3); }
    for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; put('palm', 893 + Math.cos(a) * 62, 730 + Math.sin(a) * 62, 1, 3, 3); }
    for (let i = 0; i < 260; i++) { const x = 170 + R() * 690, y = 1500 + R() * 360; if (this.openCity(x, y)) put(R() < 0.5 ? 'leaf' : 'bush', x, y, 0.6 + R() * 0.4, 4, 8); }

    this.count = list.length;
    const geo = models(), mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = s => {
      s.uniforms.uT = treeTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        { float ph = instanceMatrix[3].x*0.07 + instanceMatrix[3].z*0.05; float b = max(position.y-2.0,0.0)*0.012;
          transformed.x += sin(uT*1.3+ph)*b*2.0; transformed.z += cos(uT*1.05+ph*1.3)*b*1.4; }
        #endif`);
    };
    const groups = new Map<string, typeof list>();
    for (const t of list) { const k = t.k + Math.floor(t.x / 210) + ',' + Math.floor(t.z / 210); (groups.get(k) ?? groups.set(k, []).get(k)!).push(t); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    for (const g of groups.values()) {
      const lod = geo[g[0].k].map(b => new THREE.InstancedMesh(b, mat, g.length));
      g.forEach((t, i) => {
        q.setFromAxisAngle(up, R() * 6.28); const w = t.s * (0.92 + R() * 0.16);
        M.compose(p.set(t.x, t.y, t.z), q, sc.set(w, t.s, w));
        const v = 0.86 + R() * 0.26; c.setRGB(v * (0.94 + R() * 0.14), v, v * 0.94);
        for (const m of lod) { m.setMatrixAt(i, M); m.setColorAt(i, c); }
      });
      for (const m of lod) { m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); }
      this.lods.push({ m: lod, c: lod[0].boundingSphere!.center.clone(), r: lod[0].boundingSphere!.radius, on: -1 });
    }
  }
  private marshShapes?: V2[][];
  private marsh(x: number, y: number) {
    this.marshShapes ??= map.marsh.map((g: any) => g.pts ? smooth(g.pts, true) : Array.from({ length: 24 }, (_, i) => [g.ellipse[0] + Math.cos(i / 24 * 6.283) * g.ellipse[2], g.ellipse[1] + Math.sin(i / 24 * 6.283) * g.ellipse[3]] as V2));
    return this.marshShapes!.some(p => inPoly(x, y, p));
  }
  private openCity(x: number, y: number) {
    for (const s of map.stadiums) if (Math.hypot((x - s.at[0]) / (s.r[0] + 9), (y - s.at[1]) / (s.r[1] + 9)) < 1) return false;
    return !map.lagos.some((b: any) => Math.abs(b[0] - x) < b[2] * 0.8 + 6 && Math.abs(b[1] - y) < b[3] * 0.8 + 6);
  }
  /** Swap detail by distance: full trees close by, one blob each from high up. */
  update(cam: THREE.Vector3) {
    for (const l of this.lods) { const d = cam.distanceTo(l.c) - l.r, on = d < 130 ? 0 : d < 750 ? 1 : 2; if (l.on !== on) { l.on = on; l.m.forEach((m, i) => (m.visible = i === on)); } }
  }
}
