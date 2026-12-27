// Road ribbons, bridges, runways and fences.
import * as THREE from 'three';
import { map, S, wx, wz, V2, GROUND, roadLine, smooth, rng } from './geo';
import { heightAt } from './terrain';
import { solidMesh, solidBox } from './physics';
import { Kit } from './kit';
import { JUNCTIONS } from './streets';
import { weather } from './detail';

function stripTexture(kind: 'road' | 'plain' | 'planks' | 'runway') {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const c = cv.getContext('2d')!, R = rng(7);
  if (kind === 'planks') {
    for (let y = 0; y < 256; y += 16) {
      const l = 118 + R() * 34; c.fillStyle = `rgb(${l + 46},${l + 2},${l - 44})`; c.fillRect(0, y, 256, 16);
      c.fillStyle = 'rgba(60,34,18,.55)'; c.fillRect(0, y, 256, 2);
    }
    c.fillStyle = 'rgba(70,40,22,.6)'; c.fillRect(0, 0, 12, 256); c.fillRect(244, 0, 12, 256);
  } else {
    c.fillStyle = kind === 'runway' ? '#5f5757' : '#756b68'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { c.fillStyle = R() < 0.5 ? 'rgba(255,240,225,.05)' : 'rgba(30,20,20,.07)'; c.fillRect(R() * 256, R() * 256, 3, 3); }
    c.fillStyle = '#e9dfca';
    if (kind === 'road') { c.fillRect(12, 0, 5, 256); c.fillRect(239, 0, 5, 256); c.fillRect(124, 0, 8, 120); }
    if (kind === 'runway') { c.fillRect(122, 0, 12, 140); }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Centreline samples of every road, used to put cars back on tarmac. */
export const roadPoints: { x: number; z: number; ry: number }[] = [];

export const BOARDWALK: V2[] = [[985, 388], [955, 397], [925, 422], [914, 462], [919, 502], [940, 536], [975, 560], [1020, 572], [1070, 572], [1115, 560], [1150, 542], [1185, 538], [1235, 530], [1287, 508], [1326, 470], [1343, 420], [1345, 370], [1330, 320], [1291, 285], [1240, 267], [1190, 261], [1130, 264], [1080, 284], [1040, 311], [1015, 349], [1006, 378]];

/** Every drivable line with heights, for the traffic graph. */
export const roadLines: { pts: [number, number, number][]; closed: boolean; w: number }[] = [];

type Strip = { pos: number[]; uv: number[]; idx: number[] };
const strip = (): Strip => ({ pos: [], uv: [], idx: [] });

function ribbon(s: Strip, pts: V2[], closed: boolean, w: number, y: (x: number, z: number, t: number) => number, vScale: number, record = false) {
  const P = pts.map(p => new THREE.Vector2(wx(p[0]), wz(p[1]))), n = P.length, base = s.pos.length / 3;
  let len = 0; const total = P.reduce((a, p, i) => a + (i ? p.distanceTo(P[i - 1]) : 0), 0) + (closed ? P[n - 1].distanceTo(P[0]) : 0);
  const rep = closed ? Math.max(1, Math.round(total / vScale)) / total : 1 / vScale;
  const count = closed ? n + 1 : n;
  for (let i = 0; i < count; i++) {
    const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], p = P[i % n];
    if (i) len += p.distanceTo(P[(i - 1) % n]);
    const d = b.clone().sub(a).normalize(), nx = -d.y, nz = d.x, t = len / total;
    for (const k of [-1, 1]) { const x = p.x + nx * k * w / 2, z = p.y + nz * k * w / 2; s.pos.push(x, y(p.x, p.y, t), z); s.uv.push(k < 0 ? 0 : 1, len * rep); }
    if (i) { const o = base + (i - 1) * 2; s.idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    if (record) roadPoints.push({ x: p.x, z: p.y, ry: Math.atan2(d.x, d.y) });
  }
}

function stripMesh(s: Strip, tex: THREE.Texture, lift: number, wood = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
  g.setIndex(s.idx); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  const m = new THREE.Mesh(g, weather(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -lift, polygonOffsetUnits: -lift * 2 }), wood ? 'dGround' : 'dBuilt', wood ? 'g' : 'r', 2.8, wood ? 0.35 : 0.9));
  m.receiveShadow = true;
  return m;
}

export function buildRoads(kit: Kit): THREE.Group {
  const g = new THREE.Group(), road = strip(), patch = strip(), run = strip(), walk = strip(), deckRoad = strip(), deckWood = strip();
  const ground = (x: number, z: number) => Math.max(heightAt(x, z), GROUND) + 0.07;
  for (const r of map.roads) { const l = roadLine(r); ribbon(road, l.pts, l.closed, r.w, ground, 13, true); roadLines.push({ pts: l.pts.map(p => [wx(p[0]), ground(wx(p[0]), wz(p[1])), wz(p[1])]), closed: l.closed, w: r.w }); }
  // Round tarmac aprons over junctions hide crossing lane lines.
  for (const [x, y, k] of JUNCTIONS) { const cx = wx(x), cz = wz(y), r = k * S * 0.95, o = patch.pos.length / 3, n = 30; patch.pos.push(cx, ground(cx, cz), cz); patch.uv.push(0.5, 0.5); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; patch.pos.push(px, ground(px, pz), pz); patch.uv.push(0.5 + Math.cos(a) * 0.45, 0.5 + Math.sin(a) * 0.45); if (i) patch.idx.push(o, o + i + 1, o + i); } }
  ribbon(run, smooth([[896, 1071], [1222, 1071]], false, 8), false, 21, ground, 26);
  ribbon(run, smooth([[1000, 1166], [1175, 1113]], false, 8), false, 16, ground, 26);

  // Resort boardwalk, a closed loop around the lake.
  ribbon(walk, smooth(BOARDWALK, true, 4), true, 11, (x, z) => heightAt(x, z) + 0.12, 8);

  for (const b of map.bridges) bridge(kit, b, b.style === 'cable' || b.style === 'flat' ? deckRoad : deckWood);

  g.add(stripMesh(road, stripTexture('road'), 2), stripMesh(patch, stripTexture('plain'), 4), stripMesh(run, stripTexture('runway'), 3), stripMesh(walk, stripTexture('planks'), 2, true));
  for (const [s, t] of [[deckRoad, 'road'], [deckWood, 'planks']] as [Strip, 'road' | 'planks'][]) { const m = stripMesh(s, stripTexture(t), 1, t === 'planks'); m.castShadow = true; g.add(m); }

  for (const f of [[[893, 268], [893, 512]], [[897, 517], [938, 517]], [[392, 499], [462, 500]], [[578, 499], [640, 504], [720, 511]], [[852, 905], [852, 1040], [845, 1092], [700, 1104], [636, 1110]], [[879, 895], [879, 1000]], [[1246, 1092], [1300, 1090], [1400, 1094], [1493, 1117]], [[146, 606], [205, 606]], [[240, 606], [288, 606]], [[305, 606], [382, 606], [382, 762], [438, 765]], [[384, 858], [438, 858]], [[384, 858], [384, 960]]] as V2[][]) fence(kit, f);
  return g;
}

function bridge(kit: Kit, b: any, deck: Strip) {
  const pts = smooth(b.pts, false, 3), rise = b.rise, w = b.w;
  const y = (t: number) => GROUND + 0.1 + (b.humps ? rise * (0.62 * Math.sin(Math.PI * 2 * t) ** 2 + 0.38 * Math.sin(Math.PI * t)) : rise * Math.sin(Math.PI * t));
  const s = strip(); ribbon(s, pts, false, w, (_x, _z, t) => y(t), 11, b.style === 'cable' || b.style === 'flat');
  const base = deck.pos.length / 3; for (const v of s.pos) deck.pos.push(v); for (const v of s.uv) deck.uv.push(v); for (const i of s.idx) deck.idx.push(i + base);
  solidMesh(new Float32Array(s.pos), new Uint32Array(s.idx), 1);
  if (w > 9) roadLines.push({ pts: pts.map((_, i) => [(s.pos[i * 6] + s.pos[i * 6 + 3]) / 2, s.pos[i * 6 + 1], (s.pos[i * 6 + 2] + s.pos[i * 6 + 5]) / 2]), closed: false, w });

  const n = pts.length, L = (i: number, k: number): [number, number, number] => [s.pos[(i * 2 + k) * 3], s.pos[(i * 2 + k) * 3 + 1], s.pos[(i * 2 + k) * 3 + 2]];
  const wood = b.style === 'wood', stone = b.style === 'stone', edge = wood ? '#6e4a2f' : stone ? '#9a8c78' : '#b9b3a8', th = b.style === 'cable' ? 2.2 : 1.3;
  for (let i = 0; i < n - 1; i++) for (const k of [0, 1]) {
    const a = L(i, k), c = L(i + 1, k), dn = (p: number[], d: number) => [p[0], p[1] - d, p[2]] as [number, number, number];
    kit.face([dn(a, th), dn(c, th), c, a], edge);
    if (k === 0) { const a1 = L(i, 1), c1 = L(i + 1, 1); kit.face([dn(a, th), dn(a1, th), dn(c1, th), dn(c, th)], '#6f6257'); }
    // Rails, with an invisible wall so nobody drives off by accident.
    const up = (p: number[], h: number) => [p[0], p[1] + h, p[2]] as [number, number, number];
    if (stone) { kit.face([a, c, up(c, 1.3), up(a, 1.3)], '#a99a84'); if (i % 2 === 0) kit.box(0.9, 1.7, 0.9, a[0], a[1], a[2], '#b8a990', { solid: false }); }
    else { if (i % (wood ? 1 : 2) === 0) kit.bar(a, up(a, 1.35), 0.22, wood ? '#5f3f28' : '#d8d2c6'); for (const h of wood ? [0.7, 1.3] : [1.2]) kit.bar(up(a, h), up(c, h), 0.16, wood ? '#8a6040' : '#d8d2c6'); }
    const mid = new THREE.Vector3((a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 0.8, (a[2] + c[2]) / 2), dx = c[0] - a[0], dz = c[2] - a[2], len = Math.hypot(dx, dz);
    solidBox(new THREE.Matrix4().makeRotationY(Math.atan2(dx, dz)).setPosition(mid), 0.15, 0.9, len / 2 + 0.1);
  }
  // Supports: only where the deck is over low ground or water.
  const every = wood ? 4 : stone ? 5 : 9;
  for (let i = every; i < n - every / 2; i += every) {
    const a = L(i, 0), c = L(i, 1), mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2, g = heightAt(mx, mz), top = a[1] - th, ry = Math.atan2(c[0] - a[0], c[2] - a[2]);
    if (b.style === 'cable' || top - g < 1.2) continue;
    if (stone) kit.box(3.2, top - g + 1, w, mx, g - 1, mz, '#94866f', { ry });
    else if (wood) for (const p of [a, c]) kit.box(0.8, top - g + 1, 0.8, p[0], g - 1, p[2], '#5d4029');
    else kit.box(2, top - g + 1, w * 0.8, mx, g - 1, mz, '#a39c90', { ry });
  }
  if (b.style === 'cable') {
    const A = L(0, 0), B = L(n - 1, 0), dir = new THREE.Vector2(B[0] - A[0], B[2] - A[2]).normalize(), ry = Math.atan2(dir.x, dir.y);
    for (const t of [0.27, 0.7]) {
      const i = Math.round(t * (n - 1)), a = L(i, 0), c = L(i, 1), mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2, deckY = a[1], H = 62;
      kit.at(mx, 0, mz, ry, () => {
        for (const k of [-1, 1]) { kit.bar([k * (w / 2 + 3), -7, 0], [k * (w / 2 + 1.4), deckY + 4, 0], 3, '#b4aea4'); kit.bar([k * (w / 2 + 1.4), deckY + 4, 0], [k * 3.4, deckY + H, 0], 2.4, '#c3bdb2'); }
        kit.box(w + 5, 2, 2.4, 0, deckY - 4, 0, '#aaa499', { solid: false });
        kit.box(8, 2, 2, 0, deckY + H * 0.86, 0, '#c3bdb2', { solid: false }); kit.box(12, 1.8, 2, 0, deckY + H * 0.55, 0, '#c3bdb2', { solid: false });
      });
      for (let j = 1; j <= 9; j++) for (const sgn of [-1, 1]) {
        const q = i + sgn * j * 5; if (q < 2 || q > n - 3) continue;
        for (const k of [0, 1]) { const e = L(q, k), sd = k ? 1 : -1, px = mx + Math.cos(ry) * 3 * -sd * (Math.cos(ry) * (a[0] - mx) - Math.sin(ry) * (a[2] - mz) > 0 ? 1 : -1), pz = mz - Math.sin(ry) * 3 * -sd * (Math.cos(ry) * (a[0] - mx) - Math.sin(ry) * (a[2] - mz) > 0 ? 1 : -1); kit.bar([px, deckY + 22 + j * 4.2, pz], [e[0], e[1] + 0.5, e[2]], 0.2, '#e4e0d6'); }
      }
    }
  }
}

export function fence(kit: Kit, line: V2[], h = 1.3) {
  for (let s = 0; s < line.length - 1; s++) {
    const ax = wx(line[s][0]), az = wz(line[s][1]), bx = wx(line[s + 1][0]), bz = wz(line[s + 1][1]), L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 4.5));
    const P = (i: number, u: number): [number, number, number] => { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; return [x, heightAt(x, z) + u, z]; };
    for (let i = 0; i <= n; i++) {
      kit.bar(P(i, -0.2), P(i, h), 0.24, '#7a4f2f');
      if (i < n) { kit.bar(P(i, h * 0.45), P(i + 1, h * 0.45), 0.13, '#93623b'); kit.bar(P(i, h * 0.85), P(i + 1, h * 0.85), 0.13, '#93623b'); }
    }
    const m = P(n / 2, h / 2);
    solidBox(new THREE.Matrix4().makeRotationY(Math.atan2(bx - ax, bz - az)).setPosition(m[0], m[1], m[2]), 0.12, h / 2, L / 2);
  }
}
