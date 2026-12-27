// Third-person character on a Rapier character controller.
import * as THREE from 'three';
import { RAPIER, world } from '../world/physics';
import { heightAt } from '../world/terrain';
import { Input } from './input';
import { clamp } from '../world/geo';
import { Hero } from './people';

const HALF = 0.55, RAD = 0.35, FEET = HALF + RAD;

export class Walker {
  pos = new THREE.Vector3(); yaw = 0; pitch = -0.18; face = 0; dist = 5.2; first = false; speed = 0; swimming = false; grounded = false;
  private vy = 0; private air = 0; private model = new Hero(); private body; private col; private ctl; private camD = 5.2; private eyeY = 0;
  constructor(scene: THREE.Scene) {
    scene.add(this.model.g); this.model.g.visible = false;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0));
    this.col = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RAD), this.body);
    this.ctl = world.createCharacterController(0.03); this.ctl.setMaxSlopeClimbAngle(0.98); this.ctl.setMinSlopeSlideAngle(1.05); this.ctl.enableAutostep(0.6, 0.15, false); this.ctl.enableSnapToGround(0.5);
  }
  spawn(x: number, z: number, yaw: number, y?: number) {
    // Start on whatever is solid here: a deck, a bridge, or plain ground.
    const g = heightAt(x, z), top = g < 1 ? 45 : g + 2.6; // over water that means a deck or a bridge
    if (y === undefined && g >= 1) { // step out of anything solid, such as a container or a wall
      const shape = new RAPIER.Capsule(HALF, RAD - 0.05), still = { x: 0, y: 0, z: 0, w: 1 }, blocked = (a: number, b: number) => !!world.intersectionWithShape({ x: a, y: heightAt(a, b) + FEET + 0.35, z: b }, still, shape, undefined, undefined, this.col);
      search: for (let r = 0; r < 40; r += 1.5) for (let i = 0; i < 12; i++) { const a = x + Math.cos(i * 0.5236) * r, b = z + Math.sin(i * 0.5236) * r; if (heightAt(a, b) > 1 && !blocked(a, b)) { x = a; z = b; break search; } if (!r) break; }
    }
    if (y === undefined) { const hit = world.castRay(new RAPIER.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 }), 90, true, undefined, undefined, this.col); y = hit ? top - hit.timeOfImpact : g; }
    this.pos.set(x, Math.max(y, g) + 0.1, z); this.yaw = yaw; this.face = yaw + Math.PI; this.vy = 0; this.pitch = -0.16;
    this.body.setTranslation({ x, y: this.pos.y + FEET, z }, true); this.model.g.visible = true;
  }
  hide() { this.model.g.visible = false; this.pos.y = -500; this.body.setTranslation({ x: 0, y: -500, z: 0 }, true); }

  move(dt: number, inp: Input) {
    this.yaw -= inp.dx * 0.0026; this.pitch = clamp(this.pitch - inp.dy * 0.0024, -1.35, 1.1);
    if (inp.pressed('KeyV')) this.first = !this.first;
    if (inp.wheel) this.dist = clamp(this.dist * (1 + inp.wheel * 0.09), 2.2, 26);
    const f = inp.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), r = inp.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), run = inp.down('ShiftLeft', 'ShiftRight');
    const g = heightAt(this.pos.x, this.pos.z); this.swimming = this.pos.y < -0.75 && g < -1.1;
    const top = this.swimming ? (run ? 5 : 3) : run ? 11 : 4.2, L = Math.hypot(f, r) || 1, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const wantX = ((-s * f + c * r) / L) * top, wantZ = ((-c * f - s * r) / L) * top, moving = f !== 0 || r !== 0;
    this.speed += ((moving ? top : 0) - this.speed) * (1 - Math.exp(-dt * 10)); const k = moving ? this.speed / top : 0;
    if (this.swimming) this.vy = (-1.15 - this.pos.y) * 4;
    else { this.vy = Math.max(this.vy - 22 * dt, -50); if (this.grounded && inp.pressed('Space')) { this.vy = 8.2; this.grounded = false; } }
    this.ctl.computeColliderMovement(this.col, { x: wantX * k * dt, y: this.vy * dt, z: wantZ * k * dt }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const m = this.ctl.computedMovement(); this.grounded = this.ctl.computedGrounded(); if (this.grounded && this.vy < 0) this.vy = -2;
    this.pos.x += m.x; this.pos.y += m.y; this.pos.z += m.z;
    if (this.pos.y < g - 1.2) this.pos.y = g + 0.1; // never fall through the world
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + FEET, z: this.pos.z });
    if (moving) { const a = Math.atan2(wantX, wantZ); let d = (a - this.face) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; this.face += d * (1 - Math.exp(-dt * 12)); }
    this.pose(dt, moving, run);
  }
  private pose(dt: number, moving: boolean, run: boolean) {
    const g = this.model.g; g.position.copy(this.pos); g.rotation.set(0, this.face, 0, 'YXZ'); g.visible = !this.first; this.air = this.grounded || this.swimming ? 0 : this.air + dt;
    if (this.swimming) { g.rotation.x = 1.3; g.position.y += 0.75; this.model.play('Run', 0.45); }
    else if (this.air > 0.12) this.model.play('Jump', 1.1); else if (moving) run ? this.model.play('Run', this.speed / 8.5) : this.model.play('Walk', this.speed / 2.6); else this.model.play('Idle');
    this.model.update(dt);
  }
  camera(dt: number, cam: THREE.PerspectiveCamera) {
    const head = new THREE.Vector3(this.pos.x, 0, this.pos.z), y = this.pos.y + (this.first ? 1.68 : 1.62); this.eyeY = Math.abs(y - this.eyeY) > 2 ? y : this.eyeY + (y - this.eyeY) * (1 - Math.exp(-dt * 13)); head.y = this.eyeY; // stairs should not shake the view
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (this.first) { cam.position.copy(head); return; }
    const back = new THREE.Vector3(0, 0, 1).applyEuler(cam.rotation); this.camD = pull(head, back, this.dist, this.camD, dt, this.col);
    cam.position.copy(head).addScaledVector(back, this.camD); cam.position.y = Math.max(cam.position.y, Math.max(heightAt(cam.position.x, cam.position.z), 0) + 0.35);
  }
}

/** Keep the chase camera in front of walls. */
export function pull(from: THREE.Vector3, dir: THREE.Vector3, want: number, cur: number, dt: number, skip: InstanceType<typeof RAPIER.Collider> | undefined, body?: InstanceType<typeof RAPIER.RigidBody>) {
  const hit = world.castRay(new RAPIER.Ray(from, dir), want + 0.3, true, undefined, undefined, skip, body), lim = hit ? Math.max(0.5, hit.timeOfImpact - 0.3) : want;
  return lim < cur ? lim : cur + (lim - cur) * (1 - Math.exp(-dt * 5));
}
