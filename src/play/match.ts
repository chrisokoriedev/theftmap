// A live football match: two teams with simple instincts, a full crowd and a scoreboard. Loaded only near a stadium.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, clamp } from '../world/geo';
import type { People, Person, Look } from './people';

type P3 = [number, number, number];
/** Filled in by the stadium builder. `seats` holds x, y, z, facing for each place, in world space. */
export type Ground = { id: string; m: THREE.Matrix4; L: number; W: number; H: number; seats: number[]; screens: { p: P3; ry: number }[]; x: number; z: number; home: string; away: string };
export const grounds: Ground[] = [];

const C = (h: string) => new THREE.Color(h), KITS: Record<string, [string, string]> = { 'Zuma Stars': ['#0f8a4b', '#f4f4f0'], 'Eko United': ['#f4f4f0', '#1c3f86'], 'Marina FC': ['#d9372b', '#26262a'], 'Aso Rovers': ['#f0b52e', '#1b4fa0'], 'Lagoon City': ['#3f8fd6', '#f4f4f0'], 'Palm Athletic': ['#6d3b9c', '#f0d9a8'] };
const PAIRS = [['Marina FC', 'Palm Athletic'], ['Zuma Stars', 'Eko United'], ['Aso Rovers', 'Lagoon City']];
export const fixture = (i: number) => PAIRS[i % PAIRS.length];

type Man = { p: Person; team: number; bx: number; bz: number; x: number; z: number; vx: number; vz: number; keeper: boolean; cool: number; dive: number };

function fanGeometry() { // seated supporter: 5 boxes; `limb` marks skin, `arm` marks what goes up when cheering
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, skin: number, arm: number) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), n = g.attributes.position.count; g.deleteAttribute('uv'); g.setAttribute('limb', new THREE.Float32BufferAttribute(new Float32Array(n).fill(skin), 1)); g.setAttribute('arm', new THREE.Float32BufferAttribute(new Float32Array(n).fill(arm), 1)); return g; };
  return mergeGeometries([b(0.42, 0.56, 0.26, 0, 0.74, 0, 0, 0), b(0.22, 0.27, 0.23, 0, 1.18, 0, 1, 0), b(0.11, 0.46, 0.12, -0.27, 0.76, 0.05, 1, 1), b(0.11, 0.46, 0.12, 0.27, 0.76, 0.05, 1, 1), b(0.38, 0.44, 0.42, 0, 0.24, 0.18, 2, 0)])!;
}

export class Match {
  group = new THREE.Group(); score = [0, 0]; clock = 0; excite = 0; near: Person[] = []; ball = new THREE.Vector3(); event = ''; kicked = false;
  private men: Man[] = []; private ref!: Person; private v = new THREE.Vector3(); private owner: Man | null = null; private last: Man | null = null; private think = 0; private stop = 2; private celebrate = 0; private scorer = 0; private R; private bm: THREE.Mesh; private fans: THREE.InstancedMesh; private uni = { uT: { value: 0 }, uUp: { value: 0 }, uWave: { value: 0 }, uEye: { value: new THREE.Vector3(0, -999, 0) } }; private seatT = 0; private screen: THREE.CanvasTexture; private cv: HTMLCanvasElement; private drawn = ''; private inv: THREE.Matrix4; private face: number; private own: { dispose(): void }[] = [];

  constructor(private g: Ground, private people: People) {
    this.R = rng(g.seats.length + ((Date.now() / 6e4) | 0)); this.inv = g.m.clone().invert(); this.face = Math.atan2(g.m.elements[8], g.m.elements[10]); this.clock = 60 * (8 + this.R() * 50); this.score = [(this.R() * 3) | 0, (this.R() * 2.4) | 0];
    const shape: [number, number][] = [[0, -0.97], [-0.72, -0.66], [-0.26, -0.72], [0.26, -0.72], [0.72, -0.66], [-0.75, -0.22], [-0.26, -0.32], [0.26, -0.3], [0.75, -0.2], [-0.25, 0.14], [0.27, 0.2]];
    [g.home, g.away].forEach((name, t) => { const k = KITS[name]; shape.forEach(([bx, bz], i) => { const look: Look = { shirt: C(i ? k[0] : t ? '#e35d2c' : '#c8e03a'), legs: C(i ? k[1] : '#26262a'), skin: C(['#4a2c1b', '#5d3822', '#6f452a', '#83553a', '#3b2316', '#a06d49'][(this.R() * 6) | 0]) }, s = t ? -1 : 1; this.men.push({ p: people.guest({ clip: 'idle', look, size: 1 }, true), team: t, bx: bx * s, bz: bz * s, x: bx * s * g.W * 0.4, z: bz * s * g.L * 0.44, vx: 0, vz: 0, keeper: !i, cool: 0, dive: 0 }); }); });
    this.ref = people.guest({ clip: 'walk', look: { shirt: C('#17181b'), legs: C('#17181b'), skin: C('#6f452a') }, size: 1 }, true);
    const bt = this.keep(new THREE.CanvasTexture(ballSkin())); bt.colorSpace = THREE.SRGBColorSpace; this.bm = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.17, 16, 12)), this.keep(new THREE.MeshLambertMaterial({ map: bt }))); this.bm.castShadow = true; this.group.add(this.bm);
    // Supporters: home colours on three sides, away colours behind one goal.
    const n = g.seats.length / 4, order = Array.from({ length: n }, (_, i) => i).filter(() => this.R() < 0.86); for (let i = order.length - 1; i > 0; i--) { const j = (this.R() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
    const fm = this.keep(new THREE.MeshLambertMaterial()); fm.onBeforeCompile = s => { Object.assign(s.uniforms, this.uni); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float limb; attribute float arm; uniform float uT; uniform float uUp; uniform float uWave; uniform vec3 uEye;`).replace('#include <color_vertex>', `#include <color_vertex>
      vec3 seat = instanceMatrix[3].xyz; float h1 = fract(sin(dot(seat.xz, vec2(12.98,78.23)))*43758.5), h2 = fract(h1*91.7);
      vec3 skin = mix(vec3(0.045,0.018,0.009), vec3(0.24,0.10,0.045), h2*h2); if (limb > 0.5 && limb < 1.5) vColor.xyz = skin; if (limb > 1.5) vColor.xyz = mix(vec3(0.02,0.03,0.06), vec3(0.2,0.16,0.11), h1);`).replace('#include <begin_vertex>', `#include <begin_vertex>
      { float a = atan(seat.z - ${g.z.toFixed(1)}, seat.x - ${g.x.toFixed(1)}), w = max(0.0, 1.0 - abs(mod(a - uT*0.7, 6.2832) - 3.1416)*2.6)*uWave, up = clamp(max(uUp*1.25 - h1*0.35, w), 0.0, 1.0), hop = up*abs(sin(uT*(6.0+h2*2.5)+h1*9.0));
        if (limb < 1.5) transformed.y += up*0.34 + hop*0.1; else transformed.y *= 1.0 + up*0.75; if (arm > 0.5) { transformed.y += up*0.5; transformed.x *= 1.0 + 0.25*sin(uT*9.0+h1*20.0)*up; }
        transformed.x += sin(uT*1.3 + h1*30.0)*0.02; if (distance(seat, uEye) < 11.0) transformed *= 0.0; }`); };
    this.fans = new THREE.InstancedMesh(this.keep(fanGeometry()), fm, order.length); const M = new THREE.Matrix4(), c = new THREE.Color(), kh = KITS[g.home], ka = KITS[g.away], v = new THREE.Vector3();
    order.forEach((q, i) => { const s = g.seats, a = q * 4; this.fans.setMatrixAt(i, M.makeRotationY(s[a + 3]).setPosition(s[a], s[a + 1], s[a + 2])); v.set(s[a], s[a + 1], s[a + 2]).applyMatrix4(this.inv); const away = v.z > g.L * 0.42, r = this.R(), k = away ? ka : kh; this.fans.setColorAt(i, c.set(r < 0.62 ? k[0] : r < 0.8 ? k[1] : ['#e8b23a', '#f4efe4', '#3f79b5', '#1f2a36', '#b8325a'][(this.R() * 5) | 0]).multiplyScalar(0.8 + this.R() * 0.3)); });
    this.fans.computeBoundingSphere(); this.fans.receiveShadow = false; this.group.add(this.fans); this.full = order.length;
    this.cv = document.createElement('canvas'); this.cv.width = 512; this.cv.height = 224; this.screen = this.keep(new THREE.CanvasTexture(this.cv)); this.screen.colorSpace = THREE.SRGBColorSpace; const sm = this.keep(new THREE.MeshBasicMaterial({ map: this.screen, side: THREE.DoubleSide })), sg = this.keep(new THREE.PlaneGeometry(16, 7)); for (const q of g.screens) { const m = new THREE.Mesh(sg, sm); m.position.set(...q.p); m.rotation.y = q.ry; this.group.add(m); }
    this.kickoff(this.R() < 0.5 ? 0 : 1); this.board();
  }
  private full = 0;
  private keep<T extends { dispose(): void }>(o: T) { this.own.push(o); return o; }
  dispose() { this.people.dismiss([...this.men.map(m => m.p), this.ref, ...this.near]); this.own.forEach(o => o.dispose()); this.fans.dispose(); }

  private kickoff(t: number) { this.ball.set(0, 0.17, 0); this.v.set(0, 0, 0); this.owner = null; for (const m of this.men) { m.x = m.bx * this.g.W * 0.4; m.z = Math.min(0, m.bz * (m.team ? -1 : 1) * 0.9 - 0.05) * (m.team ? -1 : 1) * this.g.L * 0.44; m.vx = m.vz = 0; } const s = this.men[t * 11 + 9]; s.x = 0.4; s.z = t ? 0.5 : -0.5; this.stop = 1.6; this.last = null; }
  private give(m: Man) { this.owner = m; this.last = m; this.think = 0.35 + this.R() * 0.5; this.v.set(0, 0, 0); }
  private strike(vx: number, vy: number, vz: number) { this.v.set(vx, vy, vz); if (this.owner) { this.last = this.owner; this.owner.cool = 0.45; } this.owner = null; this.kicked = true; }

  /** `me` is the player in world space; walk into the ball to kick it. */
  update(dt: number, time: number, eye: THREE.Vector3, me: { x: number; y: number; z: number; face: number; v: number } | null) {
    const { L, W } = this.g, GZ = L * 0.468, b = this.ball, R = this.R; this.clock += dt * 6; this.excite = Math.max(0, this.excite - dt * 0.22); this.event = '';
    const attack = (t: number) => (t ? -1 : 1); if (this.stop > 0) this.stop -= dt; this.celebrate -= dt; if (this.celebrate < 0 && this.scorer) { this.kickoff(this.scorer > 0 ? 1 : 0); this.scorer = 0; }
    // --- the ball ---
    if (me) { const p = new THREE.Vector3(me.x, me.y, me.z).applyMatrix4(this.inv); if (Math.abs(p.y) < 1 && Math.hypot(p.x - b.x, p.z - b.z) < 0.95 && me.v > 0.5 && b.y < 1) { const a = me.face - this.face, k = me.v > 6 ? 24 : 12; this.owner = null; this.last = null; this.v.set(Math.sin(a) * k, me.v > 6 ? 5.5 : 1.5, Math.cos(a) * k); this.kicked = true; for (const m of this.men) m.cool = 0.5; } }
    if (this.owner) { const o = this.owner, s = Math.hypot(o.vx, o.vz) || 1; b.set(o.x + (o.vx / s) * 0.62, 0.17, o.z + (o.vz / s) * 0.62); if (o.keeper && o.cool > 0) b.y = 1.1; }
    else if (this.stop <= 0 || this.v.lengthSq() > 0.1) {
      const drag = b.y < 0.2 ? 0.62 : 0.12; this.v.x *= 1 - drag * dt; this.v.z *= 1 - drag * dt; this.v.y -= 9.8 * dt; b.addScaledVector(this.v, dt); if (b.y < 0.17) { b.y = 0.17; if (this.v.y < 0) this.v.y = this.v.y < -1.2 ? -this.v.y * 0.52 : 0; }
      if (this.scorer === 0 && Math.abs(b.z) > GZ && this.celebrate < 0) {
        if (Math.abs(b.x) < 3.6 && b.y < 2.6) { const t = b.z > 0 ? 0 : 1; this.score[t]++; this.scorer = t ? -1 : 1; this.celebrate = 6.5; this.excite = 1; this.event = 'goal'; this.v.multiplyScalar(0.12); }
        else { const t = b.z > 0 ? 1 : 0, k = this.men[t * 11]; b.set(0, 0.17, Math.sign(b.z) * (GZ - 5)); k.x = b.x; k.z = b.z; this.give(k); k.cool = 1.4; this.excite = Math.max(this.excite, 0.45); this.event = 'near'; }
      } else if (this.scorer && Math.abs(b.z) > GZ + 1.5) { b.z = Math.sign(b.z) * (GZ + 1.5); this.v.x *= 0.5; this.v.z = 0; }
      if (Math.abs(b.x) > W * 0.453 && !this.scorer) { b.x = Math.sign(b.x) * W * 0.45; b.y = 0.17; this.v.set(0, 0, 0); const t = this.last ? 1 - this.last.team : 0, m = this.closest(t, b.x, b.z); m.x = b.x; m.z = b.z; this.give(m); }
      if (!this.scorer) for (const m of this.men) { const d = Math.hypot(m.x - b.x, m.z - b.z), reach = m.keeper ? 1.7 : 0.95; if (m.cool <= 0 && d < reach && b.y < (m.keeper ? 2.5 : 1.6)) { const hot = this.v.length() > 15; if (m.keeper && hot) { m.dive = 0.7; if (R() < 0.3) { m.cool = 0.8; continue; } this.event = 'save'; this.excite = Math.max(this.excite, 0.6); } else if (hot && this.last && this.last.team !== m.team && R() < 0.5) { m.cool = 0.3; continue; } this.give(m); if (m.keeper) m.cool = 1.5; break; } }
    }
    // --- decisions on the ball ---
    const o = this.owner; if (o && !this.scorer && (this.think -= dt) < 0) {
      this.think = 0.3 + R() * 0.45; const s = attack(o.team), togo = GZ - o.z * s, foe = this.closest(1 - o.team, o.x, o.z), press = Math.hypot(foe.x - o.x, foe.z - o.z);
      if (o.keeper) { if (o.cool <= 0) { const m = this.men[o.team * 11 + 5 + ((R() * 6) | 0)]; this.pass(o, m, true); } }
      else if (togo < 27 && Math.abs(o.x) < 21 && R() < (togo < 14 ? 0.85 : 0.45)) { const tx = (R() - 0.5) * 8.4, dx = tx - o.x, d = Math.hypot(dx, togo), k = 21 + R() * 6; this.strike((dx / d) * k, 1.4 + R() * 4.2, ((s * togo) / d) * k); this.excite = Math.max(this.excite, 0.55); this.event = 'shot'; }
      else if (press < 2.8 || R() < 0.2) { let best: Man | null = null, bs = -9; for (const m of this.men) { if (m.team !== o.team || m === o || m.keeper) continue; const d = Math.hypot(m.x - o.x, m.z - o.z), f = this.closest(1 - o.team, m.x, m.z), open = Math.min(8, Math.hypot(f.x - m.x, f.z - m.z)), q = ((m.z - o.z) * s) / 11 + open / 5.5 - Math.abs(d - 17) / 14 + R() * 0.7; if (q > bs) { bs = q; best = m; } } if (best) this.pass(o, best, Math.hypot(best.x - o.x, best.z - o.z) > 27); }
    }
    // --- movement ---
    const chase = [this.closest(0, b.x, b.z, true), this.closest(1, b.x, b.z, true)];
    for (const m of this.men) {
      m.cool -= dt; m.dive -= dt; const s = attack(m.team), mine = o?.team === m.team; let tx: number, tz: number, top = 5.2;
      if (this.scorer) { const won = (this.scorer > 0 ? 0 : 1) === m.team; if (won && !m.keeper) { const i = this.men.indexOf(m) % 11; tx = Math.sign(b.x || 1) * W * 0.36 + Math.sin(i * 2.4) * 2.6; tz = s * GZ * 0.82 + Math.cos(i * 2.4) * 2.6; top = 6.2; } else { tx = m.bx * W * 0.3; tz = m.bz * L * 0.35; top = 1.6; } }
      else if (m.keeper) { tx = clamp(b.x * 0.28, -3, 3); tz = -s * (GZ - 1.2 - clamp((GZ - Math.abs(b.z + s * 0) ) * 0.05, 0, 3)); if (Math.hypot(b.x - m.x, b.z - m.z) < 9 && !mine) { tx = b.x; tz = b.z; } top = this.v.length() > 14 && Math.abs(b.z - m.z) < 16 ? 7.5 : 4.6; if (m === o) { tx = m.x; tz = m.z + s * 0.5; top = 0.8; } if (top === 7.5) { const t = (m.z - b.z) / (this.v.z || 1); if (t > 0 && t < 1.4) tx = clamp(b.x + this.v.x * t, -3.6, 3.6); } }
      else if (m === o) { const f = this.closest(1 - m.team, m.x, m.z + s * 2); tz = m.z + s * 9; tx = m.x + (Math.abs(f.x - m.x) < 2.4 && (f.z - m.z) * s > 0 && Math.abs(f.z - m.z) < 7 ? Math.sign(m.x - f.x || 1) * 7 : -m.x * 0.12); tx = clamp(tx, -W * 0.42, W * 0.42); if (Math.abs(m.z) > GZ - 8) { tx = 0; tz = m.z + s; } top = 6.1; }
      else if (m === chase[m.team] && !mine) { const lead = o ? 0.25 : 0.4; tx = b.x + (o ? o.vx : this.v.x) * lead; tz = b.z + (o ? o.vz : this.v.z) * lead; top = 6.7; }
      else { tx = m.bx * W * 0.4 + b.x * 0.24 + Math.sin(time * 0.31 + m.bx * 9) * 2; tz = m.bz * L * 0.36 + b.z * 0.52 + (mine ? s * 7 : -s * 3) + Math.cos(time * 0.27 + m.bz * 7) * 2; tz = clamp(tz, -GZ + 3, GZ - 3); top = 5.8; }
      const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz), want = this.stop > 0 && !this.scorer ? 0 : Math.min(top, d * 1.6), k = 1 - Math.exp(-dt * 4.5); m.vx += ((d > 0.2 ? (dx / d) * want : 0) - m.vx) * k; m.vz += ((d > 0.2 ? (dz / d) * want : 0) - m.vz) * k; m.x += m.vx * dt; m.z += m.vz * dt;
      if (o && o.team !== m.team && !o.keeper && m.cool <= 0 && Math.hypot(m.x - o.x, m.z - o.z) < 1.15 && R() < dt * 1.1) { o.cool = 0.7; this.give(m); }
      const v = Math.hypot(m.vx, m.vz), p = m.p; this.put(p, m.x, m.dive > 0 ? 0.35 : 0, m.z); const won = this.scorer && (this.scorer > 0 ? 0 : 1) === m.team && !m.keeper;
      p.clip = m.dive > 0 ? 'cheer' : won && v < 1.4 ? 'cheer' : v > 2.4 ? 'run' : v > 0.35 ? 'walk' : 'idle'; p.run = p.clip === 'run' ? v / 5.4 : p.clip === 'walk' ? Math.max(0.6, v / 1.4) : 1; const a = v > 0.35 ? Math.atan2(m.vx, m.vz) : Math.atan2(b.x - m.x, b.z - m.z); const w = a + this.face; p.ry += Math.atan2(Math.sin(w - p.ry), Math.cos(w - p.ry)) * (1 - Math.exp(-dt * 9));
    }
    for (let i = 0; i < 22; i++) for (let j = i + 1; j < 22; j++) { const p = this.men[i], q = this.men[j], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d < 0.8 && d > 0.001) { const k = (0.8 - d) * 0.5 / d; p.x += dx * k; p.z += dz * k; q.x -= dx * k; q.z -= dz * k; } }
    { const p = new THREE.Vector3(this.ref.x, this.ref.y, this.ref.z).applyMatrix4(this.inv), tx = b.x * 0.7 + 7, tz = b.z * 0.8, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), v = Math.min(4.6, d * 0.5); this.put(this.ref, p.x + (dx / (d || 1)) * v * dt, 0, p.z + (dz / (d || 1)) * v * dt); this.ref.clip = v > 2.2 ? 'run' : v > 0.3 ? 'walk' : 'idle'; this.ref.run = v > 2.2 ? v / 5 : 1; this.ref.ry = this.face + Math.atan2(b.x - p.x, b.z - p.z); }
    if (!this.scorer) this.excite = Math.max(this.excite, smooth01((Math.abs(b.z) - L * 0.2) / (L * 0.24)) * 0.32);
    // --- drawing ---
    this.bm.position.copy(b).applyMatrix4(this.g.m); const roll = this.v.length() * dt * 5.5; if (roll) this.bm.rotateOnWorldAxis(new THREE.Vector3(this.v.z, 0, -this.v.x).normalize().transformDirection(this.g.m), this.owner ? 0 : roll); else if (o) this.bm.rotateX(dt * 9);
    this.uni.uT.value = time; this.uni.uUp.value += ((this.scorer ? 1 : this.excite > 0.5 ? (this.excite - 0.35) * 0.9 : 0) - this.uni.uUp.value) * (1 - Math.exp(-dt * 4)); this.uni.uWave.value = Math.sin(time * 0.05 + this.g.x) > 0.6 ? 1 : 0; const far = eye.distanceTo(this.bm.position); this.fans.count = Math.round(this.full * clamp(1.25 - far / 700, 0.45, 1));
    if ((this.seatT -= dt) < 0) { this.seatT = 0.3; this.closeSeats(eye); }
    const line = `${this.g.home}|${this.g.away}|${this.score}|${this.minute()}`; if (line !== this.drawn) { this.drawn = line; this.board(); }
  }
  minute() { return Math.floor(this.clock / 60) % 90; }
  private put(p: Person, x: number, y: number, z: number) { const e = this.g.m.elements; p.x = e[0] * x + e[8] * z + e[12]; p.y = e[13] + y; p.z = e[2] * x + e[10] * z + e[14]; }
  private closest(t: number, x: number, z: number, out = false) { let b = this.men[t * 11 + 1], d = 1e9; for (let i = t * 11 + (out ? 1 : 0); i < t * 11 + 11; i++) { const m = this.men[i], q = (m.x - x) ** 2 + (m.z - z) ** 2; if (q < d) { d = q; b = m; } } return b; }
  private pass(o: Man, m: Man, high: boolean) { const lead = 0.55, tx = m.x + m.vx * lead, tz = m.z + m.vz * lead, dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz) || 1; if (high) { const t = 1 + d / 34; this.strike((dx / t) * 1.08, 4.9 * t, (dz / t) * 1.08); } else { const k = Math.min(24, 7.5 + d * 0.72); this.strike((dx / d) * k, 0.4, (dz / d) * k); } m.cool = 0; }
  /** The few supporters right next to you are full people instead of simple shapes. */
  private closeSeats(eye: THREE.Vector3) {
    this.people.dismiss(this.near); this.near = []; this.uni.uEye.value.copy(eye); const s = this.g.seats, R = rng(5); if (Math.hypot(eye.x - this.g.x, eye.z - this.g.z) > 130) return;
    for (let i = 0; i < s.length && this.near.length < 90; i += 4) { const d = (s[i] - eye.x) ** 2 + (s[i + 1] - eye.y) ** 2 + (s[i + 2] - eye.z) ** 2; if (d > 121 || d < 1.9) continue; const h = rng(i + 1), up = this.uni.uUp.value > 0.35, k = KITS[h() < 0.8 ? this.g.home : this.g.away]; void R; this.near.push(this.people.guest({ x: s[i], y: s[i + 1], z: s[i + 2], ry: s[i + 3], clip: up ? 'cheer' : 'sit', ph: h(), size: 0.92 + h() * 0.14, look: { shirt: C(k[h() < 0.7 ? 0 : 1]), legs: C(['#26364a', '#1f2226', '#5a4a3a'][(h() * 3) | 0]), skin: C(['#4a2c1b', '#5d3822', '#6f452a', '#83553a', '#3b2316'][(h() * 5) | 0]) } }, true)); }
  }
  private board() {
    const c = this.cv.getContext('2d')!, k = [KITS[this.g.home], KITS[this.g.away]]; c.fillStyle = '#0c151b'; c.fillRect(0, 0, 512, 224); c.textAlign = 'center'; c.fillStyle = '#f2b63a'; c.font = '700 30px "Segoe UI", sans-serif'; c.fillText(`${this.minute()}'`, 256, 42);
    [this.g.home, this.g.away].forEach((n, i) => { const x = i ? 384 : 128; c.fillStyle = k[i][0]; c.fillRect(x - 100, 58, 200, 8); c.fillStyle = '#f7f0df'; c.font = '600 28px "Segoe UI", sans-serif'; c.fillText(n, x, 100); c.font = '800 96px "Segoe UI", sans-serif'; c.fillText(String(this.score[i]), x, 198); }); if (this.scorer) { c.fillStyle = '#f2b63a'; c.fillRect(0, 0, 512, 224); c.fillStyle = '#0c151b'; c.font = '900 120px "Segoe UI", sans-serif'; c.fillText('GOAL', 256, 158); } this.screen.needsUpdate = true;
  }
  get goal() { return this.scorer !== 0; }
}
const smooth01 = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
function ballSkin() { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#fafafa'; x.fillRect(0, 0, 64, 32); x.fillStyle = '#1b1d20'; for (const [a, b] of [[8, 8], [24, 20], [40, 8], [56, 20], [32, 1], [0, 28], [16, 30], [48, 30]]) { x.beginPath(); x.arc(a, b, 4, 0, 7); x.fill(); } return c; }

/** Keeps at most one match running: the stadium you are close to. */
export class Matchday {
  now: Match | null = null; private at: Ground | null = null; private t = 0;
  constructor(private scene: THREE.Scene, private people: People) {}
  update(dt: number, time: number, focus: { x: number; z: number }, eye: THREE.Vector3, me: { x: number; y: number; z: number; face: number; v: number } | null) {
    if ((this.t -= dt) < 0) { this.t = 0.4; const d = (g: Ground) => Math.min(Math.hypot(g.x - focus.x, g.z - focus.z), Math.hypot(g.x - eye.x, g.z - eye.z)); const best = grounds.reduce((a, b) => (d(b) < d(a) ? b : a)); if (this.at && (d(this.at) > 560 || (best !== this.at && d(best) + 60 < d(this.at)))) { this.scene.remove(this.now!.group); this.now!.dispose(); this.now = null; this.at = null; } if (!this.at && d(best) < 460) { this.at = best; this.now = new Match(best, this.people); this.scene.add(this.now.group); } }
    this.now?.update(dt, time, eye, me);
  }
  get inside() { return this.at; }
}
