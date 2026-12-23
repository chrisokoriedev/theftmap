import RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';

export { RAPIER };
export let world: RAPIER.World;
export async function initPhysics() {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -15, z: 0 });
}

const p = new Vector3(), q = new Quaternion(), s = new Vector3();
/** Fixed box collider placed by a full matrix (scale is ignored). */
export function solidBox(m: Matrix4, hx: number, hy: number, hz: number) {
  m.decompose(p, q, s);
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation(q).setFriction(0.9));
}
export function solidCyl(x: number, y: number, z: number, hh: number, r: number) {
  world.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(x, y, z));
}
export function solidMesh(verts: Float32Array, idx: Uint32Array, friction = 0.9) {
  world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx).setFriction(friction));
}
