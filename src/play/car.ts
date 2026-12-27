// Drivable cars using Rapier's ray-cast vehicle.
import * as THREE from 'three';
import { RAPIER, world } from '../world/physics';
import { heightAt } from '../world/terrain';
import { roadPoints } from '../world/roads';
import { Input } from './input';
import { clamp } from '../world/geo';
import { vehicles, carObject, Vehicle } from './vehicles';
import { pull } from './walker';
import type { Ride } from './craft';

const REST = 0.41, HANG = 0.05, LOAD = 0.3; // spring length, axle height below the body centre, loaded spring length

export class Car {
  body; v: Vehicle; private ride: number; private vc; private model; private steer = 0; private roll = 0; private wet = 0; private loose = 0; parked = true; speed = 0;
  constructor(private scene: THREE.Scene, kind: string, tint: string, x: number, z: number, ry: number, ground?: number) {
    const v = (this.v = vehicles[kind]), k = v.mass / 1250; this.ride = HANG + LOAD + v.r;
    this.model = carObject(v, tint); for (const c of [...this.model.g.children]) c.position.y -= this.ride; scene.add(this.model.g);
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setLinearDamping(0.05).setAngularDamping(1.6).setCanSleep(false));
    world.createCollider(RAPIER.ColliderDesc.cuboid(v.w / 2 - 0.02, v.h * 0.2, v.l / 2 - 0.04).setTranslation(0, v.h * 0.2 - this.ride + 0.32, 0).setDensity(0).setFriction(0.25), this.body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(v.w / 2 - 0.14, v.h * 0.2, v.l * 0.3).setTranslation(0, v.h * 0.78 - this.ride, -v.l * 0.06).setDensity(0).setFriction(0.25), this.body);
    this.body.setAdditionalMassProperties(v.mass, { x: 0, y: -0.34, z: 0.05 }, { x: 2100 * k, y: 2300 * k, z: 640 * k }, { x: 0, y: 0, z: 0, w: 1 }, true);
    this.vc = world.createVehicleController(this.body); this.vc.indexUpAxis = 1; this.vc.setIndexForwardAxis = 2;
    v.wheels.forEach(([x, z], i) => { this.vc.addWheel({ x: x + Math.sign(x) * 0.12, y: -HANG, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, v.r); this.vc.setWheelSuspensionStiffness(i, 34); this.vc.setWheelSuspensionCompression(i, 3.2); this.vc.setWheelSuspensionRelaxation(i, 4.2); this.vc.setWheelMaxSuspensionTravel(i, 0.28); this.vc.setWheelMaxSuspensionForce(i, 60000 * k); this.vc.setWheelFrictionSlip(i, z > 0 ? 2.5 : 2.2); this.vc.setWheelSideFrictionStiffness(i, 1); });
    this.place(x, z, ry, ground);
  }
  get pos() { return this.model.g.position; }
  /** `ground` skips the search for a surface, which would find the roof of a vehicle already standing there. */
  place(x: number, z: number, ry: number, ground?: number) {
    const g = ground ?? Math.max(0, heightAt(x, z)), hit = ground !== undefined ? null : world.castRay(new RAPIER.Ray({ x, y: g + 40, z }, { x: 0, y: -1, z: 0 }), 60, true, undefined, undefined, undefined, this.body), y = hit ? g + 40 - hit.timeOfImpact : g;
    this.body.setTranslation({ x, y: Math.max(y, g) + this.ride + 0.04, z }, true); this.body.setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.steer = 0; this.wet = 0; this.sync(this.model.g.position);
  }
  toRoad() { const p = nearestRoad(this.pos.x, this.pos.z); this.place(p.x, p.z, p.ry); }
  enter() { this.parked = false; this.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); this.body.recomputeMassPropertiesFromColliders(); }
  leave() { this.parked = true; if (Math.abs(this.speed) < 1) this.body.setBodyType(RAPIER.RigidBodyType.Fixed, true); }

  /** Let a knocked vehicle slide freely for a moment before it settles. */
  shove() { this.parked = true; this.loose = 2; }

  /** Returns true when the car had to be rescued from water. */
  update(dt: number, inp: Input | null): boolean {
    if (this.body.isFixed()) return false;
    if (!this.body.isEnabled()) { this.body.setEnabled(true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    if (!(this.body.mass() > 0)) return false; // wheel forces before the mass is known would make the engine drop the car
    const fwd = inp ? inp.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) : 0, turn = inp ? inp.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) : 0, hand = inp ? inp.down('Space') : true;
    this.speed = this.vc.currentVehicleSpeed(); const v = Math.abs(this.speed);
    this.steer += (turn * lerpSteer(v) - this.steer) * (1 - Math.exp(-dt * (turn ? 5 : 9)));
    const boost = inp?.down('ShiftLeft', 'ShiftRight') ? 1.5 : 1, braking = fwd !== 0 && this.speed * fwd < -1.5, top = fwd < 0 ? 12 : 46 * boost;
    const force = braking || !inp ? 0 : fwd * 5200 * boost * (this.v.mass / 1250) ** 0.85 * Math.max(0, 1 - v / top);
    this.v.wheels.forEach((_, i) => { const front = i < 2; this.vc.setWheelSteering(i, front ? this.steer : 0); this.vc.setWheelEngineForce(i, front ? force * 0.4 : force * 0.6); this.vc.setWheelBrake(i, (this.v.mass / 1250) * (!inp ? (this.loose > 0 ? 6 : 60) : braking ? 46 : hand && !front ? 70 : fwd === 0 ? 5 : 0)); this.vc.setWheelFrictionSlip(i, !front && hand && inp ? 0.9 : front ? 2.5 : 2.2); });
    this.vc.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS); this.roll += (this.speed * dt) / this.v.r;
    this.loose -= dt; if (!inp && v < 0.3 && this.loose < 0) { this.body.setBodyType(RAPIER.RigidBodyType.Fixed, true); this.speed = 0; }
    const t = this.body.translation(); this.wet = t.y < -0.7 ? this.wet + dt : 0;
    if (this.wet > 1.1 || t.y < -40) { this.toRoad(); return true; }
    return false;
  }
  sync(eye: THREE.Vector3) {
    this.model.g.visible = this.model.g.position.distanceToSquared(eye) < 700 ** 2;
    const t = this.body.translation(), r = this.body.rotation(); this.model.g.position.set(t.x, t.y, t.z); this.model.g.quaternion.set(r.x, r.y, r.z, r.w);
    this.model.wheels.forEach((w, i) => { const L = this.parked && this.body.isFixed() ? LOAD : this.vc.wheelSuspensionLength(i) ?? LOAD; w.h.position.y = -HANG - L; w.h.rotation.y = i < 2 ? this.steer : 0; w.w.rotation.x = this.roll; });
  }
  dispose() { world.removeVehicleController(this.vc); world.removeRigidBody(this.body); this.scene.remove(this.model.g); }
  heading() { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.model.g.quaternion); return Math.atan2(f.x, f.z); }
}
const lerpSteer = (v: number) => 0.58 - 0.46 * clamp(v / 32, 0, 1);

export function nearestRoad(x: number, z: number) {
  let best = roadPoints[0], d = Infinity; for (const p of roadPoints) { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < d) { d = q; best = p; } } return best;
}

export class ChaseCam {
  yaw = 0; pitch = -0.2; dist = 8.5; private idle = 9; private cur = 8.5;
  reset(car: Ride) { this.yaw = car.heading() + Math.PI; this.pitch = -0.2; this.idle = 9; }
  update(dt: number, inp: Input, car: Ride, cam: THREE.PerspectiveCamera) {
    if (inp.dx || inp.dy) { this.yaw -= inp.dx * 0.0028; this.pitch = clamp(this.pitch - inp.dy * 0.0024, -1.2, 0.35); this.idle = 0; } else this.idle += dt;
    if (inp.wheel) this.dist = clamp(this.dist * (1 + inp.wheel * 0.09), 5, 40);
    if (this.idle > 1.4 && Math.abs(car.speed) > 2) { let d = (car.heading() + Math.PI - this.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; const k = 1 - Math.exp(-dt * 3.2); this.yaw += d * k; this.pitch += (-0.2 - this.pitch) * k; }
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); const back = new THREE.Vector3(0, 0, 1).applyEuler(cam.rotation), from = car.pos.clone(); from.y += 1.5;
    this.cur = pull(from, back, this.dist + Math.abs(car.speed) * 0.05, this.cur, dt, undefined, car.body); cam.position.copy(from).addScaledVector(back, this.cur);
    cam.position.y = Math.max(cam.position.y, Math.max(0, heightAt(cam.position.x, cam.position.z)) + 0.6); cam.fov += (55 + Math.min(16, Math.abs(car.speed) * 0.36) - cam.fov) * (1 - Math.exp(-dt * 3)); cam.updateProjectionMatrix();
  }
}
