import RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Quaternion, Vector3 } from 'three';

export { RAPIER };
export let world: RAPIER.World;
export async function initPhysics() {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -15, z: 0 });
}

type Col = InstanceType<typeof RAPIER.Collider>;
let sink: Col[] | null = null;
const add = (d: InstanceType<typeof RAPIER.ColliderDesc>) => { const c = world.createCollider(d); sink?.push(c); return c; };
/** Run `fn` and return every collider it created. */
export function collect(fn: () => void): Col[] { const prev = sink, mine: Col[] = []; sink = mine; try { fn(); } finally { sink = prev; prev?.push(...mine); } return mine; }
export function free(list: Col[]) { for (const c of list) if (c.isValid()) world.removeCollider(c, false); list.length = 0; }

const p = new Vector3(), q = new Quaternion(), s = new Vector3();
/** Fixed box collider placed by a full matrix (scale is ignored). */
export function solidBox(m: Matrix4, hx: number, hy: number, hz: number) {
  m.decompose(p, q, s);
  add(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation(q).setFriction(0.9));
}
export function solidCyl(x: number, y: number, z: number, hh: number, r: number) {
  add(RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(x, y, z));
}
export function solidMesh(verts: Float32Array, idx: Uint32Array, friction = 0.9) {
  add(RAPIER.ColliderDesc.trimesh(verts, idx).setFriction(friction));
}
