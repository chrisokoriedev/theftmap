// Free camera: fly with WASD, zoom towards the cursor with the wheel.
import * as THREE from 'three';
import { Input } from './input';
import { clamp, S } from '../world/geo';
import { heightAt } from '../world/terrain';

const LIMIT_X = 1500 * S, LIMIT_Z = 1900 * S, TOP = 3900;
type Tween = { t: number; dur: number; p0: THREE.Vector3; p1: THREE.Vector3; y0: number; y1: number; a0: number; a1: number };

export class Drone {
  pos = new THREE.Vector3(0, 1560, 2060); yaw = 0; pitch = -0.76;
  private vel = new THREE.Vector3(); private zoom = new THREE.Vector3(); private tween: Tween | null = null;

  flyTo(p: THREE.Vector3, yaw: number, pitch: number, dur = 2) {
    let d = (yaw - this.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
    this.tween = { t: 0, dur, p0: this.pos.clone(), p1: p, y0: this.yaw, y1: this.yaw + d, a0: this.pitch, a1: pitch };
    this.vel.set(0, 0, 0); this.zoom.set(0, 0, 0);
  }
  lookAt(x: number, y: number, z: number, from: THREE.Vector3, dur = 2) {
    const dx = x - from.x, dz = z - from.z; this.flyTo(from, Math.atan2(-dx, -dz), Math.atan2(y - from.y, Math.hypot(dx, dz)), dur);
  }
  overview(dur = 2) { this.flyTo(new THREE.Vector3(0, 2980, 10), 0, -Math.PI / 2 + 0.002, dur); }

  update(dt: number, inp: Input, cam: THREE.PerspectiveCamera) {
    if (this.tween) {
      const w = this.tween; w.t = Math.min(1, w.t + dt / w.dur); const e = w.t < 0.5 ? 4 * w.t ** 3 : 1 - (-2 * w.t + 2) ** 3 / 2;
      this.pos.lerpVectors(w.p0, w.p1, e); this.yaw = w.y0 + (w.y1 - w.y0) * e; this.pitch = w.a0 + (w.a1 - w.a0) * e;
      if (w.t >= 1 || inp.wheel || inp.down('KeyW', 'KeyA', 'KeyS', 'KeyD')) this.tween = null;
    } else {
      this.yaw -= inp.dx * 0.0032; this.pitch = clamp(this.pitch - inp.dy * 0.0032, -Math.PI / 2 + 0.002, 1.2);
      const alt = Math.max(4, this.pos.y - Math.max(0, heightAt(this.pos.x, this.pos.z)));
      const sp = clamp(alt * 0.85, 14, 1100) * (inp.down('ShiftLeft', 'ShiftRight') ? 2.6 : 1);
      const f = inp.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), r = inp.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), u = inp.axis(['KeyC', 'KeyQ'], ['Space', 'KeyE']);
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), want = new THREE.Vector3(-s * f + c * r, u * 0.8, -c * f - s * r).multiplyScalar(sp);
      this.vel.lerp(want, 1 - Math.exp(-dt * 6)); this.pos.addScaledVector(this.vel, dt);
      if (inp.wheel) {
        const ray = new THREE.Raycaster(); this.apply(cam); cam.updateMatrixWorld(); ray.setFromCamera(new THREE.Vector2(inp.mx, inp.my), cam);
        const hit = groundHit(ray.ray), d = hit ? hit.sub(this.pos) : ray.ray.direction.clone().multiplyScalar(alt * 2 + 20);
        this.zoom.addScaledVector(d, -inp.wheel * (inp.wheel < 0 ? 0.13 : 0.17));
      }
      const k = 1 - Math.exp(-dt * 9); this.pos.addScaledVector(this.zoom, k); this.zoom.multiplyScalar(1 - k);
    }
    this.pos.x = clamp(this.pos.x, -LIMIT_X, LIMIT_X); this.pos.z = clamp(this.pos.z, -LIMIT_Z, LIMIT_Z);
    this.pos.y = clamp(this.pos.y, Math.max(0, heightAt(this.pos.x, this.pos.z)) + 1.8, TOP);
    this.apply(cam);
  }
  private apply(cam: THREE.PerspectiveCamera) { cam.position.copy(this.pos); cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
}

/** March a ray until it meets the ground or the sea. */
export function groundHit(r: THREE.Ray): THREE.Vector3 | null {
  const p = r.origin.clone(); let t = 0;
  for (let i = 0; i < 220 && t < 14000; i++) {
    p.copy(r.origin).addScaledVector(r.direction, t);
    const gap = p.y - Math.max(0, heightAt(p.x, p.z));
    if (gap < 0.4) return p;
    t += Math.max(0.4, gap * 0.6);
  }
  return null;
}
