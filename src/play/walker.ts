// Third-person character on a Rapier character controller.
import * as THREE from 'three';
import { RAPIER, world } from '../world/physics';
import { heightAt } from '../world/terrain';
import { Input } from './input';
import { clamp } from '../world/geo';

const HALF = 0.55, RAD = 0.35, FEET = HALF + RAD;

function person() {
  const g = new THREE.Group(), mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const part = (geo: THREE.BufferGeometry, c: string, x: number, y: number, z: number, parent: THREE.Object3D = g) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const skin = '#7a4a2e', shirt = '#e8b23a', trouser = '#33475e';
  const body = new THREE.Group(); g.add(body);
  part(new THREE.CapsuleGeometry(0.23, 0.36, 6, 14).scale(1, 1, 0.72), shirt, 0, 1.16, 0, body); part(new THREE.CylinderGeometry(0.2, 0.21, 0.2, 14).scale(1, 1, 0.76), trouser, 0, 0.88, 0, body);
  part(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 10), skin, 0, 1.5, 0, body); part(new THREE.SphereGeometry(0.155, 18, 14).scale(0.94, 1.12, 1), skin, 0, 1.67, 0, body); part(new THREE.SphereGeometry(0.163, 18, 12, 0, 6.3, 0, 1.45).scale(0.96, 1.08, 1.02), '#1d1512', 0, 1.7, -0.012, body);
  const limb = (x: number, y: number, len: number, r: number, c1: string, c2: string, foot: boolean) => { const o = new THREE.Group(); o.position.set(x, y, 0); g.add(o); const lo = new THREE.Group(); lo.position.y = -len / 2; o.add(lo); part(new THREE.CapsuleGeometry(r, len / 2 - r, 4, 10), c1, 0, -len / 4, 0, o); part(new THREE.CapsuleGeometry(r * 0.86, len / 2 - r, 4, 10), c2, 0, -len / 4, 0, lo); if (foot) part(new THREE.BoxGeometry(0.13, 0.1, 0.29), '#f1efe9', 0, -len / 2 + 0.03, 0.06, lo); return { o, lo }; };
  return { g, body, legs: [limb(-0.115, 0.86, 0.84, 0.088, trouser, trouser, true), limb(0.115, 0.86, 0.84, 0.088, trouser, trouser, true)], arms: [limb(-0.3, 1.4, 0.66, 0.062, shirt, skin, false), limb(0.3, 1.4, 0.66, 0.062, shirt, skin, false)] };
}

export class Walker {
  pos = new THREE.Vector3(); yaw = 0; pitch = -0.18; face = 0; dist = 5.2; first = false; speed = 0; swimming = false; grounded = false;
  private vy = 0; private phase = 0; private model = person(); private body; private col; private ctl; private camD = 5.2;
  constructor(scene: THREE.Scene) {
    scene.add(this.model.g); this.model.g.visible = false;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0));
    this.col = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RAD), this.body);
    this.ctl = world.createCharacterController(0.03); this.ctl.setMaxSlopeClimbAngle(0.98); this.ctl.setMinSlopeSlideAngle(1.05); this.ctl.enableAutostep(0.6, 0.15, false); this.ctl.enableSnapToGround(0.5);
  }
  spawn(x: number, z: number, yaw: number, y?: number) {
    // Start on whatever is solid here: a deck, a bridge, or plain ground.
    const g = heightAt(x, z);
    if (y === undefined) { const hit = world.castRay(new RAPIER.Ray({ x, y: Math.max(g, 0) + 12, z }, { x: 0, y: -1, z: 0 }), 30, true, undefined, undefined, this.col); y = hit ? Math.max(g, 0) + 12 - hit.timeOfImpact : g; }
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
    const { g, body, legs, arms } = this.model; g.position.copy(this.pos); g.rotation.set(0, this.face, 0); g.visible = !this.first;
    this.phase += dt * (this.speed * 1.15 + 1.2); const a = moving ? (run ? 0.95 : 0.55) : 0, sw = Math.sin(this.phase * 1.7);
    if (this.swimming) { g.rotation.order = 'YXZ'; g.rotation.x = 1.25; g.position.y += 0.75; }
    legs.forEach((l, i) => { const p = i ? sw : -sw; l.o.rotation.x = p * a; l.lo.rotation.x = Math.max(0, -Math.cos(this.phase * 1.7) * (i ? 1 : -1)) * a * 1.3; });
    arms.forEach((l, i) => { const p = i ? -sw : sw; l.o.rotation.x = this.swimming ? -2.6 + sw * 0.7 * (i ? 1 : -1) : p * a * 0.95; l.lo.rotation.x = moving ? -(run ? 1.25 : 0.4) : -0.12; l.o.rotation.z = (i ? 1 : -1) * 0.07; });
    body.rotation.x = moving && run ? 0.16 : 0; body.position.y = moving ? Math.abs(sw) * 0.035 * (run ? 1.7 : 1) : Math.sin(this.phase) * 0.006;
    if (!this.grounded && !this.swimming) { legs[0].o.rotation.x = -0.5; legs[1].o.rotation.x = 0.35; }
  }
  camera(dt: number, cam: THREE.PerspectiveCamera) {
    const head = new THREE.Vector3(this.pos.x, this.pos.y + (this.first ? 1.68 : 1.62), this.pos.z); cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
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
