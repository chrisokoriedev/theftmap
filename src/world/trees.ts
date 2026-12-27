// Forests: thousands of instanced trees, built from alpha-tested leaf cards (twigs, palm fronds, fir boughs).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { map, wx, wz, V2, inPoly, smooth, rng, noise } from './geo';
import { heightAt, coast, road, desert, PLOT_X, PLOT_Y } from './terrain';
import { solidCyl } from './physics';
import { footprints } from './buildings';
import { BOARDWALK } from './roads';

type Kind = 'leaf' | 'pine' | 'palm' | 'bush';
type P3 = [number, number, number];
const C = (c: string) => new THREE.Color(c);

// ---- foliage textures, drawn once on small canvases ---------------------------------------------------------
let seed = 4177;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function twigTex() {
  return canvasTex(256, 256, c => {
    c.lineCap = 'round';
    for (let b = 0; b < 9; b++) { const a = rand() * 6.283; c.strokeStyle = 'rgb(74,60,40)'; c.lineWidth = 3; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96); c.stroke(); }
    for (let i = 0; i < 360; i++) {
      const a = rand() * 6.283, r = Math.pow(rand(), 0.62) * (86 + 30 * Math.sin(a * 5 + 1)), x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, l = 6 + rand() * 8.5, v = rand();
      c.save(); c.translate(x, y); c.rotate(rand() * 6.283);
      c.fillStyle = `rgb(${88 + v * 96},${118 + v * 88},${46 + v * 44})`;
      c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, -l * 0.62, l, 0); c.quadraticCurveTo(0, l * 0.62, -l, 0); c.fill();
      c.strokeStyle = 'rgba(28,44,16,.45)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-l, 0); c.lineTo(l, 0); c.stroke(); c.restore();
    }
  });
}
function frondTex() {
  return canvasTex(128, 512, c => {
    c.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const y = 500 - i * 10.4, spread = (0.35 + 0.65 * Math.sin(Math.min(1, (i + 4) / 40) * 2.7)) * 60, v = rand();
      for (const s of [-1, 1]) {
        c.strokeStyle = `rgb(${72 + v * 52},${106 + v * 50},${40 + v * 24})`; c.lineWidth = 6.2;
        c.beginPath(); c.moveTo(64, y); c.quadraticCurveTo(64 + s * spread * 0.6, y - 14, 64 + s * spread, y - 2 + rand() * 12); c.stroke();
      }
    }
    c.strokeStyle = 'rgb(150,146,84)'; c.lineWidth = 5; c.beginPath(); c.moveTo(64, 508); c.lineTo(64, 20); c.stroke();
  });
}
function firTex() {
  return canvasTex(256, 256, c => {
    c.lineCap = 'round';
    for (let tier = 0; tier < 10; tier++) {
      const y = 230 - tier * 21, half = 18 + tier * 10.5;
      for (const s of [-1, 1]) for (let k = 0; k < 12; k++) {
        const t = (k + 1) / 12, x1 = 128 + s * half * t, y1 = y + t * 16 - (t > 0.35 ? (t - 0.35) * 22 : 0), v = rand();
        c.strokeStyle = `rgb(${30 + v * 34},${74 + v * 52},${40 + v * 28})`; c.lineWidth = 5 - t * 2.5;
        c.beginPath(); c.moveTo(128 + s * 4, y - 8); c.lineTo(x1, y1); c.stroke();
      }
    }
    c.strokeStyle = 'rgb(82,62,44)'; c.lineWidth = 6; c.beginPath(); c.moveTo(128, 250); c.lineTo(128, 14); c.stroke();
  });
}

// ---- geometry helpers ----------------------------------------------------------------------------------------
function shade(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => THREE.Color) {
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) fn(p.getX(i), p.getY(i), p.getZ(i)).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map(g => (g.index ? g.toNonIndexed() : g)))!;
/** One leaf card with normals pointing out from the crown centre, so the crown lights like one soft ball. */
function card(center: P3, size: number, round: P3, tilt: P3) {
  const g = new THREE.PlaneGeometry(size, size).toNonIndexed();
  g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt[0], tilt[1], tilt[2])));
  g.translate(center[0], center[1], center[2]);
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i) - round[0], (p.getY(i) - round[1]) * 1.2 + 0.9, p.getZ(i) - round[2]).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return shade(g, (x, y) => new THREE.Color().setScalar(0.62 + 0.42 * THREE.MathUtils.clamp((y - round[1] + size * 0.55) / (size * 1.1), 0, 1)));
}
function broadleaf(count: number, radius: number, flat: number, base: number, grow = 1) {
  const parts: THREE.BufferGeometry[] = [], centre: P3 = [0, base, 0];
  for (let i = 0; i < count; i++) {
    const y = 1 - 2 * (i + 0.5) / count, a = i * 2.39996, r = Math.sqrt(1 - y * y), k = 0.66 + rand() * 0.34;
    const c: P3 = [Math.cos(a) * r * radius * k, base + y * radius * flat * k, Math.sin(a) * r * radius * k];
    parts.push(card(c, radius * (0.95 + rand() * 0.35) * grow, centre, [rand() * 3, rand() * 6, rand() * 3]));
  }
  return parts;
}
/** Crossed upright cards: the cheap far version of any tree. */
function crossCards(w: number, h: number, y: number, count = 2) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal;
    for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
    const sh = shade(g, (_x, yy) => new THREE.Color().setScalar(0.66 + 0.38 * (yy / h + 0.5)));
    sh.rotateY((i * Math.PI) / count); sh.translate(0, y, 0); parts.push(sh);
  }
  return merge(parts);
}
function bark(g: THREE.BufferGeometry, lo: string, hi: string, y0: number, y1: number) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const a = C(lo), b = C(hi), t = new THREE.Color(), P = g.attributes.position, c = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { t.copy(a).lerp(b, THREE.MathUtils.clamp((P.getY(i) - y0) / (y1 - y0), 0, 1)); c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
function frond(angle: number, lift: number, grow = 1) {
  const L = 5.4 * grow;
  const g = new THREE.PlaneGeometry(1.55 * grow, L, 1, 4).toNonIndexed(); g.translate(0, L / 2, 0);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / L;
    p.setXYZ(i, p.getX(i) * (0.42 + 0.76 * Math.sin(Math.min(1, t * 1.15) * Math.PI)), lift * t * 1.15 + Math.sin(t * 2.1) * 0.85 - t * t * 2.3, t * 4.6 * grow);
    n.setXYZ(i, 0, 1, 0);
  }
  g.rotateY(angle); g.translate(1.2, 8.8, 0);
  return shade(g, (_x, y) => new THREE.Color().setScalar(0.74 + 0.34 * THREE.MathUtils.clamp((y - 7.2) / 3.2, 0, 1)));
}

export const treeTime = { value: 0 };
type Part = { geo: THREE.BufferGeometry; mat: THREE.Material };
type Level = Part[];
function foliageMat(map: THREE.Texture, key: string) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42 });
  m.onBeforeCompile = s => {
    s.uniforms.uT = treeTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float ph = instanceMatrix[3].x*0.07 + instanceMatrix[3].z*0.05; float b = max(position.y-2.0,0.0)*0.012;
        transformed.x += sin(uT*1.3+ph)*b*2.0; transformed.z += cos(uT*1.05+ph*1.3)*b*1.4; }
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <map_fragment>', '#include <map_fragment>\n { vec2 tx = vMapUv * 256.0; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); diffuseColor.a *= 1.0 + lod * 0.3; }');
  };
  m.customProgramCacheKey = () => 'foliage-' + key; return m;
}
function models(): Record<Kind, Level[]> {
  const leafMat = foliageMat(twigTex(), 'twig'), pineMat = foliageMat(firTex(), 'fir'), frondMat = foliageMat(frondTex(), 'frond');
  const barkMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const leafTrunk = bark(new THREE.CylinderGeometry(0.34, 0.62, 6.2, 7).translate(0, 3.1, 0), '#4a3222', '#8a6a4c', 0, 6.2);
  const pineTrunk = bark(new THREE.CylinderGeometry(0.22, 0.42, 4.4, 6).translate(0, 2.2, 0), '#3d2c1f', '#6e533b', 0, 4.4);
  const pt = new THREE.CylinderGeometry(0.26, 0.46, 9, 7, 6).translate(0, 4.5, 0), PP = pt.attributes.position;
  for (let i = 0; i < PP.count; i++) PP.setX(i, PP.getX(i) + (PP.getY(i) / 9) ** 2 * 1.4);
  const palmTrunk = bark(pt, '#5d432c', '#a5815a', 0, 9);
  return {
    leaf: [
      [{ geo: merge([leafTrunk, ...broadleaf(12, 3.7, 0.72, 5.6)]), mat: leafMat }],
      [{ geo: merge(broadleaf(6, 3.9, 0.72, 5.6, 1.45)), mat: leafMat }],
      [{ geo: crossCards(9.4, 8.2, 6.6), mat: leafMat }],
    ],
    pine: [
      [{ geo: pineTrunk, mat: barkMat }, { geo: crossCards(7.4, 10.8, 6.9, 3), mat: pineMat }],
      [{ geo: crossCards(8.6, 12.0, 6.9, 2), mat: pineMat }],
      [{ geo: crossCards(6.8, 10.4, 6.0, 2), mat: pineMat }],
    ],
    palm: [
      [{ geo: palmTrunk, mat: barkMat }, { geo: merge(Array.from({ length: 10 }, (_, k) => frond(k * 2.39996, k % 2 ? 0.45 : 0.05))), mat: frondMat }],
      [{ geo: palmTrunk, mat: barkMat }, { geo: merge(Array.from({ length: 5 }, (_, k) => frond(k * 2.39996, k % 2 ? 0.4 : 0.05, 1.18))), mat: frondMat }],
      [{ geo: crossCards(5.4, 6.8, 7.2), mat: leafMat }],
    ],
    bush: [
      [{ geo: merge(broadleaf(5, 1.45, 0.62, 0.75, 0.95)), mat: leafMat }],
      [{ geo: merge(broadleaf(3, 1.6, 0.6, 0.8, 1.3)), mat: leafMat }],
      [{ geo: crossCards(2.6, 2.2, 0.9), mat: leafMat }],
    ],
  };
}

export class Forest {
  group = new THREE.Group();
  count = 0;
  private lods: { parts: THREE.InstancedMesh[][]; c: THREE.Vector3; r: number; on: number }[] = [];

  constructor() {
    const walk = smooth(BOARDWALK, true, 4), R = rng(11), list: { k: Kind; x: number; z: number; s: number; y: number }[] = [];
    const put = (k: Kind, px: number, py: number, s: number, minRoad = 5, minShore = 5) => {
      if (road.sample(px, py) < minRoad || coast.sample(px, py) < minShore || (px > 900 && px < 1360 && py < 590 && walk.some(q => (q[0] - px) ** 2 + (q[1] - py) ** 2 < 36)) || footprints.some(f => (f[0] - px) ** 2 + (f[1] - py) ** 2 < f[2] ** 2)) return;
      const x = wx(px), z = wz(py), y = heightAt(x, z);
      list.push({ k, x, z, s, y: y - 0.15 });
      if (k !== 'bush') solidCyl(x, y + 3, z, 3, 0.5 * s);
    };
    const step = 7.6; // px between forest trees
    for (const f of map.forests) {
      const poly = smooth(f.pts, true), xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += step) for (let x = Math.min(...xs); x < Math.max(...xs); x += step) {
        const px = x + (R() - 0.5) * step * 0.95, py = y + (R() - 0.5) * step * 0.95;
        if (!inPoly(px, py, poly)) continue;
        const n = noise(px * 0.03, py * 0.03);
        put(f.mix === 'mixed' ? (n + R() * 0.4 > 0.72 ? 'pine' : 'leaf') : R() < 0.03 ? 'pine' : 'leaf', px, py, 1.12 + R() * 0.72, 7, 9);
      }
    }
    for (const [x, y] of map.pines) for (let i = 0; i < 7; i++) put('pine', x + (R() - 0.5) * 20, y + (R() - 0.5) * 20, 0.9 + R() * 0.7);
    for (const [x, y] of map.trees) { put('leaf', x, y, 1.1 + R() * 0.4, 4, 3); for (let i = 0; i < 3; i++) put('bush', x + (R() - 0.5) * 14, y + (R() - 0.5) * 14, 0.8 + R() * 0.7, 4, 3); }
    for (const [x, y] of map.palms) { put('palm', x, y, 1.85 + R() * 0.5, 1, 2); if (R() < 0.7) put('palm', x + (R() - 0.5) * 14, y + (R() - 0.5) * 12, 1.4 + R() * 0.5, 1, 2); put('bush', x + (R() - 0.5) * 9, y + (R() - 0.5) * 9, 0.9, 2, 2); }
    for (let i = 0; i < 90; i++) { const a = R() * 6.283, q = 1.12 + R() * 0.55; put(R() < 0.8 ? 'palm' : 'bush', 1335 + Math.cos(a) * 46 * q, 835 + Math.sin(a) * 27 * q, 1.2 + R() * 0.7, 1, 2); } // the oasis grove
    for (let i = 0; i < 60; i++) { const t = R(); put(R() < 0.6 ? 'leaf' : 'bush', 372 + t * 74 + (R() - 0.5) * 12, 1682 + t * 140 * R() + (R() - 0.5) * 8, 0.8 + R() * 0.5, 3, 5); } // hedge between the main stadium and town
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
    for (let i = 0; i < 620; i++) { const a = R() * 6.283, r = 86 + R() * 68; put(R() < 0.45 ? 'leaf' : R() < 0.5 ? 'palm' : 'bush', 903 + Math.cos(a) * r, 733 + Math.sin(a) * r, 0.6 + R() * 0.35, 3, 3); }
    for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; put('palm', 893 + Math.cos(a) * 62, 730 + Math.sin(a) * 62, 1, 3, 3); }
    for (let i = 0; i < 620; i++) { const x = 170 + R() * 690, y = 1500 + R() * 360; if (this.openCity(x, y)) put(R() < 0.5 ? 'leaf' : 'bush', x, y, 0.6 + R() * 0.4, 4, 8); }

    this.count = list.length;
    const geo = models();
    const groups = new Map<string, typeof list>();
    for (const t of list) { const k = t.k + Math.floor(t.x / 210) + ',' + Math.floor(t.z / 210); (groups.get(k) ?? groups.set(k, []).get(k)!).push(t); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    for (const g of groups.values()) {
      const levels = geo[g[0].k].map(parts => parts.map(pt => new THREE.InstancedMesh(pt.geo, pt.mat, g.length)));
      g.forEach((t, i) => {
        q.setFromAxisAngle(up, R() * 6.28); const w = t.s * (0.92 + R() * 0.16);
        M.compose(p.set(t.x, t.y, t.z), q, sc.set(w, t.s, w));
        const v = 0.86 + R() * 0.26; c.setRGB(v * (0.94 + R() * 0.14), v, v * 0.94);
        for (const lv of levels) for (const m of lv) { m.setMatrixAt(i, M); m.setColorAt(i, c); }
      });
      let rad = 0; const cen = new THREE.Vector3();
      for (const lv of levels) for (const m of lv) { m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); const bs = m.boundingSphere!; cen.copy(bs.center); rad = Math.max(rad, bs.radius); m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); }
      this.lods.push({ parts: levels, c: cen, r: rad, on: -1 });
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
  /** Swap detail by distance: full leaf cards close by, fewer and larger cards further out. */
  update(cam: THREE.Vector3) {
    for (const l of this.lods) {
      const d = cam.distanceTo(l.c) - l.r, on = d < 150 ? 0 : d < 820 ? 1 : 2;
      if (l.on !== on) { l.on = on; l.parts.forEach((lv, i) => lv.forEach(m => (m.visible = i === on))); }
    }
  }
}
