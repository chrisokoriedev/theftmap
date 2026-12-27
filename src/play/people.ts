// People. One animated human (Quaternius, CC0) is baked into a texture so a whole crowd is a single draw call;
// the player uses the same model with its live skeleton.
import { KERB } from '../world/streets';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { map, wx, wz, V2, circlePts, smooth, roadLine, rng, GROUND } from '../world/geo';
import { heightAt, coast } from '../world/terrain';
import { footprints } from '../world/buildings';
import { BOARDWALK } from '../world/roads';

const TALL = 1.78;
export type Clip = 'idle' | 'walk' | 'run' | 'work' | 'jump' | 'sit' | 'cheer';
const CLIPS: [Clip, string, number][] = [['idle', 'Idle', 28], ['walk', 'Walk', 22], ['run', 'Run', 16], ['work', 'Working', 32], ['jump', 'Jump', 18], ['sit', 'Idle', 12], ['cheer', 'Idle', 18]]; // the last two are posed by hand on top of the idle clip
const range = {} as Record<Clip, [number, number, number]>; // first row, rows, seconds
export let human: { root: THREE.Group; mesh: THREE.SkinnedMesh; clips: THREE.AnimationClip[]; k: number; yaw: number };
let baked: { geo: THREE.BufferGeometry; pos: THREE.DataTexture; nor: THREE.DataTexture };

export async function loadPeople() {
  const root = await new FBXLoader().loadAsync('/models/people/human.fbx'); let mesh!: THREE.SkinnedMesh; root.traverse(o => { if ((o as any).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  const P = mesh.geometry.attributes.position, UV = mesh.geometry.attributes.uv, mixer = new THREE.AnimationMixer(root), v = new THREE.Vector3();
  const pose = (clip: THREE.AnimationClip, t: number) => { mixer.stopAllAction(); mixer.clipAction(clip).reset().play(); mixer.setTime(t); root.updateMatrixWorld(true); };
  const find = (n: string) => root.animations.find(a => a.name.endsWith('|' + n))!; pose(find('Idle'), 0);
  const bone = (n: string) => root.getObjectByName(n)!, wq = new THREE.Quaternion(), pq = new THREE.Quaternion(), A0 = new THREE.Vector3(), B0 = new THREE.Vector3();
  const aim = (a: string, b: string, x: number, y: number, z: number) => { const p = bone(a), c = bone(b); p.getWorldPosition(A0); c.getWorldPosition(B0); const turn = new THREE.Quaternion().setFromUnitVectors(B0.sub(A0).normalize(), A0.set(x, y, z).normalize().clone()); p.getWorldQuaternion(wq); p.parent!.getWorldQuaternion(pq); p.quaternion.copy(pq.invert().multiply(turn.multiply(wq))); p.updateMatrixWorld(true); };
  const extra = (name: Clip, t: number) => { for (const [s, k] of [['Left', 1], ['Right', -1]] as [string, number][]) {
    if (name === 'sit') { aim(s + 'UpLeg', s + 'Leg', 0.16 * k, -0.1, 1); aim(s + 'Leg', s + 'Foot', 0.02 * k, -1, 0.06); aim(s + 'Foot', s + 'ToeBase', 0.1 * k, -0.3, 1); aim(s + 'Arm', s + 'ForeArm', 0.22 * k, -1, 0.35); aim(s + 'ForeArm', s + 'Hand', -0.2 * k, -0.12, 1); }
    if (name === 'cheer') { const w = Math.sin(t * Math.PI * 4 + (k > 0 ? 0 : 0.8)) * 0.3; aim(s + 'Arm', s + 'ForeArm', 0.5 * k + w * 0.4, 0.85, 0.15); aim(s + 'ForeArm', s + 'Hand', 0.15 * k + w, 1, 0.1); } } };
  // Merge duplicate corners; sort the palette rows into skin / hair / shirt / trousers / shoes.
  const seen = new Map<string, number>(), src: number[] = [], part: number[] = [], index: number[] = []; let lo = 1e9, hi = -1e9; const rest: number[] = [];
  for (let i = 0; i < P.count; i++) { mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld); rest.push(v.y); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
  const k = TALL / (hi - lo);
  for (let i = 0; i < P.count; i++) {
    const row = Math.floor((1 - UV.getY(i)) * 32), kind = row < 6 ? ((rest[i] - lo) * k < 0.09 ? 4 : 0) : row < 17 ? 1 : row < 23 ? 2 : 3, key = [P.getX(i).toFixed(3), P.getY(i).toFixed(3), P.getZ(i).toFixed(3), kind].join();
    let id = seen.get(key); if (id === undefined) { id = src.length; seen.set(key, id); src.push(i); part.push(kind); } index.push(id);
  }
  const n = src.length, rows = CLIPS.reduce((a, c) => a + c[2], 0), pos = new Float32Array(n * rows * 4), nor = new Float32Array(n * rows * 4), tmp = new THREE.BufferGeometry(); tmp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); tmp.setIndex(index);
  let row = 0;
  for (const [name, fbx, frames] of CLIPS) {
    const clip = find(fbx); range[name] = [row, frames, clip.duration];
    for (let f = 0; f < frames; f++, row++) {
      pose(clip, (f / frames) * clip.duration); extra(name, f / frames); const A = tmp.attributes.position as THREE.BufferAttribute; let mx = 0, mz = 0;
      for (let i = 0; i < n; i++) { mesh.getVertexPosition(src[i], v).applyMatrix4(mesh.matrixWorld); A.setXYZ(i, v.x * k, (v.y - lo) * k, v.z * k); mx += v.x * k; mz += v.z * k; }
      if (name === 'sit') { let m = 1e9; for (let i = 0; i < n; i++) m = Math.min(m, A.getY(i)); for (let i = 0; i < n; i++) A.setY(i, A.getY(i) - m); } if (name === 'cheer') { const up = Math.abs(Math.sin((f / frames) * Math.PI * 2)) * 0.16; for (let i = 0; i < n; i++) A.setY(i, A.getY(i) + up); }
      mx /= n; mz /= n; tmp.computeVertexNormals(); const N = tmp.attributes.normal;
      for (let i = 0; i < n; i++) { const o = (row * n + i) * 4; pos[o] = A.getX(i) - mx; pos[o + 1] = A.getY(i); pos[o + 2] = A.getZ(i) - mz; nor[o] = N.getX(i); nor[o + 1] = N.getY(i); nor[o + 2] = N.getZ(i); }
    }
  }
  const tex = (d: Float32Array) => { const t = new THREE.DataTexture(d, n, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('vid', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1)); geo.setAttribute('part', new THREE.BufferAttribute(new Float32Array(part), 1)); geo.setIndex(index); baked = { geo, pos: tex(pos), nor: tex(nor) };
  mixer.stopAllAction(); human = { root, mesh, clips: root.animations, k, yaw: 0 };
  // The player gets shoes too: move those corners onto their own palette row.
  for (let i = 0; i < P.count; i++) if (Math.floor((1 - UV.getY(i)) * 32) < 6 && (rest[i] - lo) * k < 0.09) UV.setY(i, 1 - 31.5 / 32);
}

const VAT = `
  uniform sampler2D vPos; uniform sampler2D vNor; attribute float vid; attribute float part; attribute vec4 iPos; attribute vec4 iAnim; attribute vec3 iShirt; attribute vec3 iLegs; attribute vec3 iSkin; varying vec3 vTint;
  vec3 vat(sampler2D s){ float f = fract(iAnim.z)*iAnim.y, a = floor(f), b = mod(a+1.0, iAnim.y); int x = int(vid+0.5); return mix(texelFetch(s, ivec2(x, int(iAnim.x+a+0.5)), 0).xyz, texelFetch(s, ivec2(x, int(iAnim.x+b+0.5)), 0).xyz, f-a); }
  vec3 spin(vec3 p){ float c = cos(iPos.w), n = sin(iPos.w); return vec3(p.x*c + p.z*n, p.y, p.z*c - p.x*n); }`;

/** Draws any number of baked people. Fill with `add` between `begin` and `end` each frame. */
export class CrowdMesh {
  mesh: THREE.Mesh; private g = new THREE.InstancedBufferGeometry(); private n = 0; private a: Record<string, THREE.InstancedBufferAttribute> = {};
  constructor(private max: number, shadows = true) {
    this.g.index = baked.geo.index; for (const k of ['position', 'normal', 'vid', 'part']) this.g.setAttribute(k, baked.geo.attributes[k]);
    for (const [k, s] of [['iPos', 4], ['iAnim', 4], ['iShirt', 3], ['iLegs', 3], ['iSkin', 3]] as [string, number][]) { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); b.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, b); this.a[k] = b; }
    const patch = (m: THREE.Material, color: boolean) => { m.onBeforeCompile = s => { s.uniforms.vPos = { value: baked.pos }; s.uniforms.vNor = { value: baked.nor }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VAT).replace('#include <begin_vertex>', `vec3 transformed = spin(vat(vPos)*iAnim.w) + iPos.xyz; vTint = part < 0.5 ? iSkin : part < 1.5 ? vec3(0.018,0.013,0.011) : part < 2.5 ? iShirt : part < 3.5 ? iLegs : vec3(0.05,0.045,0.045);`); if (color) { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = spin(vat(vNor));'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vTint;'); } }; return m; };
    this.mesh = new THREE.Mesh(this.g, patch(new THREE.MeshLambertMaterial(), true)); this.mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), false); this.mesh.frustumCulled = false; this.mesh.castShadow = shadows; this.mesh.receiveShadow = true;
  }
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, ry: number, clip: Clip, phase: number, scale: number, look: Look) {
    if (this.n >= this.max) return; const i = this.n++, r = range[clip]; this.a.iPos.setXYZW(i, x, y, z, ry); this.a.iAnim.setXYZW(i, r[0], r[1], phase, scale); this.a.iShirt.setXYZ(i, look.shirt.r, look.shirt.g, look.shirt.b); this.a.iLegs.setXYZ(i, look.legs.r, look.legs.g, look.legs.b); this.a.iSkin.setXYZ(i, look.skin.r, look.skin.g, look.skin.b);
  }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const k in this.a) { const b = this.a[k]; b.clearUpdateRanges(); b.addUpdateRange(0, this.n * b.itemSize); b.needsUpdate = true; } }
}
export const clipSeconds = (c: Clip) => range[c][2];

export type Look = { shirt: THREE.Color; legs: THREE.Color; skin: THREE.Color };
const hex = (l: string[]) => l.map(c => new THREE.Color(c));
const SKIN = hex(['#4a2c1b', '#5d3822', '#6f452a', '#83553a', '#3b2316', '#a06d49', '#d2a07a']), SHIRT = hex(['#e8b23a', '#d8472f', '#f4efe4', '#2f8f6b', '#3f79b5', '#7a3f8f', '#e07f3a', '#1f2a36', '#c9d7de', '#b8325a', '#4fa3a0', '#f0d9a8']), LEGS = hex(['#26364a', '#1f2226', '#5a4a3a', '#8a7a62', '#3d4d3a', '#e6dfd0', '#463055']);
export const randomLook = (R: () => number): Look => ({ shirt: SHIRT[(R() * SHIRT.length) | 0], legs: LEGS[(R() * LEGS.length) | 0], skin: SKIN[(R() * SKIN.length) | 0] });

type Path = { p: Float32Array; n: number; len: number; closed: boolean; lift: number };
export type Person = { path: number; s: number; dir: number; off: number; v: number; x: number; y: number; z: number; ry: number; dx: number; dz: number; scare: number; ph: number; size: number; look: Look; clip: Clip; run: number };

export class People {
  crowd!: CrowdMesh; indoor = new CrowdMesh(150, false); list: Person[] = []; private guests = new Set<Person>(); private actors = new Set<Person>(); private paths: Path[] = []; private R = rng(57); shown = 0;
  /** Add someone who belongs to a loaded place: an office, a stadium, a ship. */
  guest(o: Partial<Person>, outdoors = false) { const p = this.make(o); (outdoors ? this.actors : this.guests).add(p); return p; }
  dismiss(l: Person[]) { for (const p of l) { this.guests.delete(p); this.actors.delete(p); } }

  constructor() {
    this.indoor.mesh.receiveShadow = false;
    const weight: number[] = [], path = (l: V2[], closed: boolean, side: number, share: number, lift = 0) => { // side: metres off the centreline
      const q: number[] = [], n = l.length; let len = 0; for (let i = 0; i < n; i++) { const a = l[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = l[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; q.push(wx(l[i][0]) - ((b[1] - a[1]) / L) * side, wz(l[i][1]) + ((b[0] - a[0]) / L) * side); if (i) len += Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]); }
      if (closed) len += Math.hypot(q[0] - q[n * 2 - 2], q[1] - q[n * 2 - 1]); this.paths.push({ p: new Float32Array(q), n, len, closed, lift }); weight.push(len * share);
    };
    const city = /^(ring|spoke|lagos-(avenue|west|east)|park-road)/; for (const r of map.roads) if (city.test(r.id)) { const l = roadLine(r); for (const s of [-1, 1]) path(l.pts, l.closed, s * (r.w / 2 + 2), r.id === 'park-road' ? 0.5 : 1.7, KERB); }
    for (const t of map.tracks) path(smooth(t.pts, false, 4), false, 0, 1); path(smooth(BOARDWALK, true, 4), true, 0, 1.3, 0.13);
    path(circlePts(893, 730, 38, 40), true, 0, 5); path(circlePts(893, 730, 55, 48), true, 0, 2); path(circlePts(268, 440, 47, 40), true, 0, 3);
    for (const st of map.stadiums) path(Array.from({ length: 48 }, (_, i) => [st.at[0] + Math.cos((i / 48) * 6.283) * (st.r[0] + 9), st.at[1] + Math.sin((i / 48) * 6.283) * (st.r[1] + 9)] as V2), true, 0, 1.6);
    path([[1010, 1052], [1100, 1052]], false, 0, 9); path([[960, 1796], [1230, 1796]], false, 0, 2); path([[430, 1640], [560, 1735], [640, 1775]], false, 0, 1.5); path([[1330, 1690], [1440, 1690]], false, 0, 1);
    const sum = weight.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 760; i++) { let r = this.R() * sum, k = 0; while ((r -= weight[k]) > 0 && k < weight.length - 1) k++; const jog = this.R() < 0.07; this.list.push(this.make({ path: k, s: this.R() * this.paths[k].len, dir: this.R() < 0.5 ? 1 : -1, off: (this.R() - 0.5) * 2.2, v: jog ? 3.4 : 1.15 + this.R() * 0.5, clip: jog ? 'run' : 'walk' })); }
    for (let i = 0; i < 46; i++) { const a = this.R() * 6.283, r = 6 + this.R() * 20, x = wx(893) + Math.sin(a) * r, z = wz(730) + Math.cos(a) * r; this.list.push(this.make({ path: -1, x, z, y: GROUND + 1.22, ry: a + Math.PI + (this.R() - 0.5), clip: 'idle' })); } // visitors under the golden dome
    // Standing groups: two to four people facing each other, and dock hands at work.
    const spots: [number, number, number, Clip][] = [[893, 775, 14, 'idle'], [870, 760, 10, 'idle'], [916, 762, 10, 'idle'], [500, 1700, 9, 'idle'], [560, 1650, 9, 'idle'], [352, 1826, 12, 'idle'], [704, 1800, 9, 'idle'], [1055, 1052, 18, 'idle'], [285, 480, 9, 'idle'], [232, 445, 6, 'idle'], [712, 640, 7, 'idle'], [224, 838, 8, 'idle'], [298, 960, 8, 'idle'], [150, 843, 6, 'work'], [1040, 1814, 9, 'work'], [1120, 1826, 9, 'work'], [1190, 1816, 8, 'work'], [930, 1180, 8, 'work'], [1400, 1660, 9, 'work'], [1450, 1700, 6, 'work'], [190, 745, 5, 'work'], [334, 890, 5, 'work'], [190, 1140, 6, 'work'], [1300, 760, 7, 'idle'], [1120, 566, 8, 'idle'], [775, 1672, 9, 'idle']];
    for (const [px, py, n, clip] of spots) for (let i = 0; i < n; ) { const gx = px + (this.R() - 0.5) * 34, gy = py + (this.R() - 0.5) * 22, m = clip === 'work' ? 1 : 2 + ((this.R() * 3) | 0); if (coast.sample(gx, gy) < 8 || footprints.some(f => Math.hypot(f[0] - gx, f[1] - gy) < f[2])) { i++; continue; } for (let j = 0; j < m; j++, i++) { const a = (j / m) * 6.283 + this.R() * 0.5, x = wx(gx) + Math.sin(a) * 0.85, z = wz(gy) + Math.cos(a) * 0.85; this.list.push(this.make({ path: -1, x, z, y: heightAt(x, z), ry: a + Math.PI, clip })); } }
  }
  private make(o: Partial<Person>): Person { return { path: -1, s: 0, dir: 1, off: 0, v: 0, x: 0, y: GROUND, z: 0, ry: 0, dx: 0, dz: 0, scare: 0, ph: this.R(), size: 0.9 + this.R() * 0.17, look: randomLook(this.R), clip: 'idle', run: 0, ...o }; }

  /** `threat` is a moving car or the player; people keep clear of it. */
  update(dt: number, eye: THREE.Vector3, threat: { x: number; z: number; v: number; car: boolean } | null) {
    this.crowd ??= new CrowdMesh(640); const c = this.crowd; c.begin(); this.shown = 0;
    for (const q of this.list) {
      if (q.path >= 0 && q.scare <= 0) { const P = this.paths[q.path]; q.s += q.v * q.dir * dt; if (P.closed) q.s = (q.s + P.len) % P.len; else if (q.s < 0 || q.s > P.len) { q.dir *= -1; q.s = Math.min(P.len, Math.max(0, q.s)); } }
      const far = (q.x - eye.x) ** 2 + (q.z - eye.z) ** 2 + (eye.y - q.y) ** 2; if (q.path >= 0 && (far < 420 ** 2 || Math.random() < 0.05)) this.place(q);
      if (far > 330 ** 2) continue;
      let clip = q.clip, px = q.x + q.dx, pz = q.z + q.dz, ry = q.ry;
      if (threat) { const rx = px - threat.x, rz = pz - threat.z, d = Math.hypot(rx, rz) || 1; if (threat.car && threat.v > 4.5 && d < 6 + threat.v * 0.55) { q.scare = 1.6; } else if (!threat.car && d < 0.75) { q.dx += (rx / d) * (0.75 - d); q.dz += (rz / d) * (0.75 - d); } if (q.scare > 0 && d < 26) { q.dx += (rx / d) * 5.4 * dt; q.dz += (rz / d) * 5.4 * dt; } }
      if (q.scare > 0) { q.scare -= dt; clip = 'run'; if (threat) ry = Math.atan2(px - threat.x, pz - threat.z); } else { const l = Math.hypot(q.dx, q.dz); if (l > 0.02) { const b = Math.min(1, (1.3 * dt) / l); q.dx -= q.dx * b; q.dz -= q.dz * b; if (l > 0.6) { clip = 'walk'; ry = Math.atan2(-q.dx, -q.dz); } } }
      px = q.x + q.dx; pz = q.z + q.dz; const y = q.dx || q.dz ? Math.max(q.y, heightAt(px, pz)) : q.y; q.ph = (q.ph + (dt / clipSeconds(clip)) * (clip === 'walk' ? q.v ? q.v / 1.35 : 1 : 1)) % 1; c.add(px, y, pz, ry, clip, q.ph, q.size, q.look); this.shown++;
    }
    for (const q of this.actors) { q.ph = (q.ph + (dt * (q.run || 1)) / clipSeconds(q.clip)) % 1; c.add(q.x, q.y, q.z, q.ry, q.clip, q.ph, q.size, q.look); }
    c.end(); const g = this.indoor; g.begin(); for (const q of this.guests) { q.ph = (q.ph + dt / clipSeconds(q.clip)) % 1; let ry = q.ry; if (q.clip === 'idle' && threat && !threat.car) { const rx = threat.x - q.x, rz = threat.z - q.z; if (rx * rx + rz * rz < 6) ry = Math.atan2(rx, rz); } g.add(q.x, q.y, q.z, ry, q.clip, q.ph, q.size, q.look); } g.end();
  }
  private place(q: Person) {
    const P = this.paths[q.path]; let r = q.s, i = 0; const n = P.closed ? P.n : P.n - 1; let ax = 0, az = 0, bx = 0, bz = 0, L = 1;
    for (; i < n; i++) { const j = (i + 1) % P.n; ax = P.p[i * 2]; az = P.p[i * 2 + 1]; bx = P.p[j * 2]; bz = P.p[j * 2 + 1]; L = Math.hypot(bx - ax, bz - az) || 1; if (r <= L) break; r -= L; }
    const t = Math.min(1, r / L), dx = (bx - ax) / L, dz = (bz - az) / L; q.x = ax + (bx - ax) * t - dz * q.off; q.z = az + (bz - az) * t + dx * q.off; q.y = heightAt(q.x, q.z) + P.lift; const a = Math.atan2(dx * q.dir, dz * q.dir); q.ry += Math.atan2(Math.sin(a - q.ry), Math.cos(a - q.ry)) * 0.15;
  }
}

/** The player's own body: live skeleton with cross-faded clips. */
export class Hero {
  g = new THREE.Group(); private mixer: THREE.AnimationMixer; private act: Record<string, THREE.AnimationAction> = {}; private now = '';
  constructor() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 32; const x = c.getContext('2d')!; for (const [y, h, f] of [[0, 6, '#6f452a'], [6, 11, '#17110e'], [17, 6, '#e8b23a'], [23, 8, '#27405c'], [31, 1, '#f1efe9']] as [number, number, string][]) { x.fillStyle = f; x.fillRect(0, y, 4, h); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    human.mesh.material = new THREE.MeshLambertMaterial({ map: t }); human.mesh.castShadow = human.mesh.receiveShadow = true; human.mesh.frustumCulled = false; const holder = new THREE.Group(); holder.scale.setScalar(human.k); holder.add(human.root); this.g.add(holder); this.mixer = new THREE.AnimationMixer(human.root);
    for (const n of ['Idle', 'Walk', 'Run', 'Jump']) this.act[n] = this.mixer.clipAction(human.clips.find(a => a.name.endsWith('|' + n))!); this.act.Jump.setLoop(THREE.LoopOnce, 1); this.act.Jump.clampWhenFinished = true;
  }
  play(n: 'Idle' | 'Walk' | 'Run' | 'Jump', rate = 1) { if (n !== this.now) { this.act[n].reset().fadeIn(0.16).play(); if (this.now) this.act[this.now].fadeOut(0.16); this.now = n; } this.act[n].timeScale = rate; }
  update(dt: number) { this.mixer.update(dt); }
}
