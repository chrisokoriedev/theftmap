// Street traffic: instanced vehicles that keep right, follow the road graph and brake for whatever is ahead.
import * as THREE from 'three';
import { RAPIER, world } from '../world/physics';
import { rng } from '../world/geo';
import { net, pickNext } from './roadnet';
import { vehicles, trafficMix, Vehicle } from './vehicles';

export type Mover = { v: Vehicle; slot: number; tint: string; a: number; b: number; c: number; s: number; x: number; y: number; z: number; ry: number; pitch: number; speed: number; top: number; stuck: number; ghost: number; roll: number; gone: boolean };
const POOL = 14;

export class Traffic {
  list: Mover[] = []; group = new THREE.Group();
  private R = rng(99); private inst = new Map<string, { body: THREE.InstancedMesh; wheel: THREE.InstancedMesh; n: number }>(); private pool: { body: InstanceType<typeof RAPIER.RigidBody>; col: InstanceType<typeof RAPIER.Collider>; m: Mover | null }[] = [];
  private M = new THREE.Matrix4(); private W = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private P = new THREE.Vector3(); private ONE = new THREE.Vector3(1, 1, 1); private tick = 0;

  constructor(count: number) {
    const per: Record<string, number> = {}; const picks = Array.from({ length: count }, () => trafficMix[(this.R() * trafficMix.length) | 0]); for (const p of picks) per[p] = (per[p] ?? 0) + 1;
    for (const [k, n] of Object.entries(per)) { const v = vehicles[k], body = new THREE.InstancedMesh(v.body, v.mat, n), wheel = new THREE.InstancedMesh(v.wheel, v.mat, n * 4); for (const m of [body, wheel]) { m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); } this.inst.set(k, { body, wheel, n: 0 }); }
    for (const k of picks) { const i = this.inst.get(k)!, v = vehicles[k], tint = v.tint[(this.R() * v.tint.length) | 0]; i.body.setColorAt(i.n, new THREE.Color(tint)); const m = { v, slot: i.n++, tint } as Mover; this.list.push(m); this.respawn(m, null); }
    for (let i = 0; i < POOL; i++) { const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -400 - i * 9, 0)); this.pool.push({ body, col: world.createCollider(RAPIER.ColliderDesc.cuboid(0.95, 0.65, 2.2).setFriction(0.3), body), m: null }); }
  }
  /** Put a vehicle on a random free stretch, out of sight of the player. */
  respawn(m: Mover, eye: THREE.Vector3 | null) {
    for (let t = 0; t < 60; t++) {
      const a = (this.R() * net.length) | 0, A = net[a]; if (!A.next.length || (eye && (A.x - eye.x) ** 2 + (A.z - eye.z) ** 2 < 260 ** 2) || this.list.some(o => o !== m && o.a !== undefined && (o.x - A.x) ** 2 + (o.z - A.z) ** 2 < 260)) continue;
      const b = A.next[(this.R() * A.next.length) | 0], B = net[b]; Object.assign(m, { a, b, c: pickNext(a, b, this.R()), s: 0, y: A.y, speed: 6, top: 10.5 + this.R() * 6, stuck: 0, ghost: 0, roll: 0, pitch: 0, gone: false, ry: Math.atan2(B.x - A.x, B.z - A.z) }); const p = this.lane(m, 0); m.x = p[0]; m.z = p[1]; return;
    }
  }
  /** Point on the right-hand lane, `ahead` metres past the current position. */
  private lane(m: Mover, ahead: number): [number, number, number] {
    let A = net[m.a], B = net[m.b], s = m.s + ahead, L = Math.hypot(B.x - A.x, B.z - A.z) || 1; if (s > L) { s -= L; A = B; B = net[m.c]; L = Math.hypot(B.x - A.x, B.z - A.z) || 1; }
    const t = Math.min(1, s / L), dx = (B.x - A.x) / L, dz = (B.z - A.z) / L, o = Math.min(A.w, B.w) * 0.23; return [A.x + (B.x - A.x) * t - dz * o, A.z + (B.z - A.z) * t + dx * o, A.y + (B.y - A.y) * t];
  }
  update(dt: number, eye: THREE.Vector3, player: { x: number; z: number; r: number } | null) {
    this.tick++;
    for (const m of this.list) {
      if (m.gone) continue;
      const hx = Math.sin(m.ry), hz = Math.cos(m.ry); let gap = 60, forYou = false;
      const look = (x: number, z: number, half: number, ox: number, oz: number, you: boolean) => { const rx = x - m.x, rz = z - m.z, f = rx * hx + rz * hz; if (f < 0.5 || f > 26) return; if (Math.abs(rx * hz - rz * hx) > (you ? 1.7 : 1.9) || (!you && ox * hx + oz * hz < 0.1 && f > 9)) return; const g = f - m.v.l / 2 - half; if (g < gap) { gap = g; forYou = you; } };
      if (m.ghost <= 0) for (const o of this.list) if (o !== m && !o.gone) look(o.x, o.z, o.v.l / 2, Math.sin(o.ry), Math.cos(o.ry), false);
      if (player) look(player.x, player.z, player.r, 0, 0, true);
      const C = net[m.c], B = net[m.b], A = net[m.a], turn = Math.abs(Math.atan2(Math.sin(Math.atan2(C.x - B.x, C.z - B.z) - Math.atan2(B.x - A.x, B.z - A.z)), Math.cos(Math.atan2(C.x - B.x, C.z - B.z) - Math.atan2(B.x - A.x, B.z - A.z))));
      const want = Math.max(0, Math.min(m.top * (1 - Math.min(0.62, turn * 0.75)) * (B.w < 10 ? 0.6 : 1), (gap - 2.2) * 0.9)); m.speed += THREE.MathUtils.clamp(want - m.speed, -11 * dt, 3.6 * dt); if (m.speed < 0.02) m.speed = 0;
      m.stuck = m.speed < 0.3 && !forYou ? m.stuck + dt : 0; if (m.stuck > 4) { m.ghost = 2.5; m.stuck = 0; } m.ghost -= dt; // untangles gridlock at junctions
      m.s += m.speed * dt; let L = Math.hypot(B.x - A.x, B.z - A.z); for (let g = 0; g < 4 && m.s >= L; g++) { m.s -= L; m.a = m.b; m.b = m.c; m.c = pickNext(m.a, m.b, this.R()); const P = net[m.a], Q = net[m.b]; L = Math.hypot(Q.x - P.x, Q.z - P.z); }
      const p = this.lane(m, 0), f = this.lane(m, 5.5), k = 1 - Math.exp(-dt * 5); m.x += (p[0] - m.x) * k + 0; m.z += (p[1] - m.z) * k; const dy = p[2] - m.y; m.y += dy * k;
      if (m.speed > 0.15) { const a = Math.atan2(f[0] - m.x, f[1] - m.z); m.ry += Math.atan2(Math.sin(a - m.ry), Math.cos(a - m.ry)) * (1 - Math.exp(-dt * 6)); m.pitch += (-Math.atan2(f[2] - m.y, 5.5) - m.pitch) * k; } m.roll += (m.speed * dt) / m.v.r;
    }
    this.draw(eye); this.collide(eye);
  }
  private draw(eye: THREE.Vector3) {
    for (const m of this.list) {
      const i = this.inst.get(m.v.name)!, d = (m.x - eye.x) ** 2 + (m.y - eye.y) ** 2 + (m.z - eye.z) ** 2, near = !m.gone && d < 240 ** 2; if (!near && (this.tick + m.slot) % 3 && !m.gone && d > 500 ** 2) continue;
      this.M.compose(this.P.set(m.x, m.y + 0.02, m.z), this.Q.setFromEuler(this.E.set(m.pitch, m.ry, 0)), m.gone ? this.P.clone().setScalar(0) : this.ONE); i.body.setMatrixAt(m.slot, this.M);
      for (let w = 0; w < 4; w++) { const [x, z] = m.v.wheels[w]; if (near) { this.W.makeRotationFromEuler(this.E.set(x < 0 ? -m.roll : m.roll, x < 0 ? Math.PI : 0, 0)).setPosition(x, m.v.r, z).premultiply(this.M); this.E.order = 'YXZ'; } else this.W.makeScale(0, 0, 0); i.wheel.setMatrixAt(m.slot * 4 + w, this.W); }
    }
    for (const i of this.inst.values()) { i.body.instanceMatrix.needsUpdate = true; i.wheel.instanceMatrix.needsUpdate = true; }
  }
  /** Only vehicles close to the player get a physics body. */
  private collide(eye: THREE.Vector3) {
    if (this.tick % 12 === 0) { const near = this.list.filter(m => !m.gone && (m.x - eye.x) ** 2 + (m.z - eye.z) ** 2 < 90 ** 2).sort((a, b) => (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 - (b.x - eye.x) ** 2 - (b.z - eye.z) ** 2).slice(0, POOL); this.pool.forEach((p, i) => { p.m = near[i] ?? null; if (p.m) p.col.setHalfExtents({ x: p.m.v.w / 2, y: p.m.v.h / 2 - 0.12, z: p.m.v.l / 2 }); }); }
    this.pool.forEach((p, i) => { const m = p.m; if (!m || m.gone) { p.body.setTranslation({ x: 0, y: -400 - i * 9, z: 0 }, false); return; } this.Q.setFromEuler(this.E.set(m.pitch, m.ry, 0)); const t = { x: m.x, y: m.y + m.v.h / 2 + 0.12, z: m.z }, c = p.body.translation(); if (Math.abs(c.x - t.x) + Math.abs(c.z - t.z) > 6) { p.body.setTranslation(t, false); p.body.setRotation(this.Q, false); } else { p.body.setNextKinematicTranslation(t); p.body.setNextKinematicRotation(this.Q); } });
  }
  nearest(x: number, z: number, r: number) { let b: Mover | null = null, d = r * r; for (const m of this.list) if (!m.gone) { const q = (m.x - x) ** 2 + (m.z - z) ** 2; if (q < d) { d = q; b = m; } } return b; }
  /** Take a vehicle out of traffic (stolen or wrecked); a fresh one joins somewhere out of sight. */
  remove(m: Mover, eye: THREE.Vector3) { m.gone = true; this.draw(eye); for (const p of this.pool) if (p.m === m) { p.m = null; p.body.setTranslation({ x: 0, y: -390, z: 0 }, false); } setTimeout(() => this.respawn(m, eye), 6000); }
}
