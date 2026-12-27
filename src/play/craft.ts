// Boats you can take out: simple planing physics, bumping off shores, piers and hulls.
import * as THREE from 'three';
import { RAPIER, world } from '../world/physics';
import { toPx, toPy, clamp } from '../world/geo';
import { coast, heightAt } from '../world/terrain';
import { Input } from './input';
import type { Boat } from '../world/landmarks';

/** Anything the chase camera can follow. */
export type Ride = { pos: THREE.Vector3; speed: number; heading(): number; body?: InstanceType<typeof RAPIER.RigidBody> };

export class Craft implements Ride {
  pos: THREE.Vector3; speed = 0; private h: number; private side = 0; private lean = 0; private pitch = 0; private t = 0; private wake: Wake;
  constructor(public boat: Boat, scene: THREE.Scene) { this.pos = boat.obj.position; this.h = boat.obj.rotation.y; this.wake = new Wake(scene, boat.w); boat.taken = true; }
  heading() { return this.h; }
  private blocked(x: number, z: number) {
    const { l, w } = this.boat, s = Math.sin(this.h), c = Math.cos(this.h); for (const f of [-0.5, 0, 0.5]) if (coast.sample(toPx(x + s * l * f), toPy(z + c * l * f)) > -1.2) return true;
    return !!world.intersectionWithShape({ x, y: 1.1, z }, { x: 0, y: Math.sin(this.h / 2), z: 0, w: Math.cos(this.h / 2) }, new RAPIER.Cuboid(w * 0.42, 0.5, l * 0.46), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
  }
  update(dt: number, inp: Input) {
    const b = this.boat, f = inp.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), turn = inp.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), top = b.top * (inp.down('ShiftLeft', 'ShiftRight') ? 1.35 : 1); this.t += dt;
    this.speed += (f * b.top * 0.42 * (f * this.speed < 0 ? 2 : 1) - this.speed * Math.abs(this.speed) * (0.42 / top) - this.speed * (f ? 0.05 : 0.35)) * dt; const v = Math.abs(this.speed), grip = clamp(v / 4, 0, 1) * Math.sign(this.speed || 1);
    const dh = turn * grip * (b.l > 14 ? 0.55 : 1.05) * dt; const old = this.h; this.h += dh; this.side += (-turn * grip * v * 0.16 - this.side) * (1 - Math.exp(-dt * 1.6));
    const s = Math.sin(this.h), c = Math.cos(this.h), nx = this.pos.x + (s * this.speed + c * this.side) * dt, nz = this.pos.z + (c * this.speed - s * this.side) * dt; let hit = false;
    if (!this.blocked(nx, nz)) { this.pos.x = nx; this.pos.z = nz; } else if (!this.blocked(this.pos.x, this.pos.z)) { hit = v > 3; this.speed *= -0.28; this.side *= -0.3; this.h = old; } else { const g = [coast.sample(toPx(this.pos.x) + 3, toPy(this.pos.z)) - coast.sample(toPx(this.pos.x) - 3, toPy(this.pos.z)), coast.sample(toPx(this.pos.x), toPy(this.pos.z) + 3) - coast.sample(toPx(this.pos.x), toPy(this.pos.z) - 3)], L = Math.hypot(g[0], g[1]) || 1; this.pos.x -= (g[0] / L) * 2 * dt; this.pos.z -= (g[1] / L) * 2 * dt; this.speed *= 0.9; }
    const o = b.obj, k = 1 - Math.exp(-dt * 4), plane = clamp(v / b.top, 0, 1.2) * (b.l < 12 && b.top > 15 ? 1 : 0.25); this.lean += (turn * grip * plane * 0.22 - this.lean) * k; this.pitch += (-plane * 0.1 * Math.sign(this.speed) - this.pitch) * k; o.position.y = Math.sin(this.t * 1.7) * 0.09 + plane * 0.25 + Math.sin(this.t * 9) * 0.03 * plane; o.rotation.set(this.pitch + Math.sin(this.t * 1.3) * 0.012, this.h, -this.lean + Math.sin(this.t * 1.1) * 0.02, 'YXZ');
    this.wake.update(dt, this.pos, this.h, v, b.l); return hit;
  }
  /** Leave the boat where it is; it stays put and can be taken again. */
  leave() { const b = this.boat; b.x = this.pos.x; b.z = this.pos.z; b.r = 0; b.still = this.h; b.taken = false; b.obj.rotation.order = 'XYZ'; this.wake.dispose(); }
  /** Nearest place to step off: a deck or shore, or the water if there is none. */
  landing(): { x: number; y: number; z: number } {
    for (const r of [this.boat.w * 0.5 + 1.2, this.boat.w * 0.5 + 3, this.boat.w * 0.5 + 5.5, this.boat.l * 0.5 + 6]) for (let i = 0; i < 16; i++) { const a = this.h + Math.PI / 2 + i * 0.3927, x = this.pos.x + Math.sin(a) * r, z = this.pos.z + Math.cos(a) * r, hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: 60, z }, { x: 0, y: -1, z: 0 }), 59.8, true), y = hit ? 60 - hit.timeOfImpact : heightAt(x, z); if (y > 0.35 && y < 6.6 && (!hit || hit.normal.y > 0.8)) return { x, y, z }; } // open, level ground only
    return { x: this.pos.x + Math.cos(this.h) * (this.boat.w * 0.5 + 1.4), y: -1.1, z: this.pos.z - Math.sin(this.h) * (this.boat.w * 0.5 + 1.4) };
  }
}

/** Two foam trails that widen and fade behind the hull. */
class Wake {
  private pts: { x: number; z: number; h: number; a: number }[] = []; private g = new THREE.BufferGeometry(); private m; private pos = new Float32Array(48 * 4 * 3); private col = new Float32Array(48 * 4 * 4); private acc = 0;
  constructor(private scene: THREE.Scene, private w: number) { const idx: number[] = []; for (let i = 0; i < 47; i++) for (const s of [0, 2]) { const a = i * 4 + s; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.g.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); this.g.setIndex(idx); this.m = new THREE.Mesh(this.g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.m.frustumCulled = false; this.m.renderOrder = 2; scene.add(this.m); }
  update(dt: number, p: THREE.Vector3, h: number, v: number, l: number) {
    for (const q of this.pts) q.a += dt; const head = { x: p.x - Math.sin(h) * l * 0.42, z: p.z - Math.cos(h) * l * 0.42, h, a: v > 2 ? 0 : 5 }; if ((this.acc += dt) > 0.11) { this.acc = 0; this.pts.unshift(head); this.pts.length = Math.min(this.pts.length, 47); }
    for (let i = 0; i < 48; i++) { const q = i ? this.pts[i - 1] ?? this.pts.at(-1) ?? head : head, o = this.w * 0.3 + q.a * 1.5, t = 0.35 + q.a * 0.5, c = Math.cos(q.h), s = Math.sin(q.h), al = Math.max(0, 0.75 - q.a * 0.17) * Math.min(1, v / 5 + q.a); for (const [k, d] of [[0, -o - t], [1, -o + t * 0.4], [2, o - t * 0.4], [3, o + t]]) { const n = i * 4 + k; this.pos[n * 3] = q.x + c * d; this.pos[n * 3 + 1] = 0.14; this.pos[n * 3 + 2] = q.z - s * d; this.col[n * 4] = 0.86; this.col[n * 4 + 1] = 0.94; this.col[n * 4 + 2] = 0.97; this.col[n * 4 + 3] = k === 0 || k === 3 ? 0 : al; } }
    this.g.attributes.position.needsUpdate = this.g.attributes.color.needsUpdate = true;
  }
  dispose() { this.scene.remove(this.m); this.g.dispose(); this.m.material.dispose(); }
}
