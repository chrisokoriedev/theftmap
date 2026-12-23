// Vehicle models: Kenney's Car Kit (CC0), re-proportioned from toy to street scale, wheels kept separate.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Vehicle = { name: string; body: THREE.BufferGeometry; wheel: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; r: number; wheels: [number, number][]; w: number; h: number; l: number; mass: number; tint: string[] };
// name: [x scale, y scale, z scale, wheel radius, mass, share of traffic]
const SPEC: Record<string, [number, number, number, number, number, number]> = {
  sedan: [1.24, 1.1, 1.78, 0.35, 1250, 5], 'sedan-sports': [1.26, 1.02, 1.8, 0.36, 1250, 3], 'hatchback-sports': [1.22, 1.08, 1.62, 0.35, 1100, 3], suv: [1.3, 1.3, 1.78, 0.39, 1650, 4], 'suv-luxury': [1.32, 1.28, 1.85, 0.4, 1700, 3],
  taxi: [1.24, 1.12, 1.78, 0.35, 1250, 5], van: [1.36, 1.5, 1.82, 0.38, 1900, 4], truck: [1.32, 1.24, 1.8, 0.39, 1700, 3], police: [1.26, 1.12, 1.62, 0.36, 1350, 1], ambulance: [1.5, 1.6, 1.9, 0.44, 2600, 1], delivery: [1.6, 1.75, 2.05, 0.47, 3200, 3], 'garbage-truck': [1.62, 1.75, 2.1, 0.5, 4200, 1], firetruck: [1.62, 1.7, 2.2, 0.5, 4200, 1], 'truck-flat': [1.5, 1.6, 2.0, 0.46, 2600, 2],
};
export const vehicles: Record<string, Vehicle> = {};
export const trafficMix: string[] = [];

export async function loadVehicles(env: THREE.Texture) {
  const loader = new GLTFLoader(); let mat: THREE.MeshStandardMaterial | null = null;
  await Promise.all(Object.entries(SPEC).map(async ([name, [sx, sy, sz, r, mass, share]]) => {
    const g = (await loader.loadAsync(`/models/cars/${name}.glb`)).scene, parts: THREE.BufferGeometry[] = [], spots: [number, number][] = []; let wheel: THREE.BufferGeometry | null = null;
    g.updateMatrixWorld(true);
    g.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      const src = o.material as THREE.MeshStandardMaterial;
      if (!mat) { mat = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.38, metalness: 0.12, envMap: env, envMapIntensity: 0.75 }); mat.map!.anisotropy = 4; }
      const q = o.geometry.clone() as THREE.BufferGeometry; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
      if (/^wheel-(front|back)-(left|right)$/.test(o.name)) { spots.push([Math.sign(o.position.x), o.position.z]); if (o.name === 'wheel-front-left') wheel = q.scale(r / 0.3, r / 0.3, r / 0.3); }
      else parts.push(q.applyMatrix4(o.matrixWorld).scale(sx, sy, sz));
    });
    const body = mergeGeometries(parts)!; body.computeBoundingBox(); body.computeBoundingSphere(); const b = body.boundingBox!;
    // Push wheels out until they sit flush with the bodywork.
    const wheels = spots.map(([s, z]) => [s * (0.72 * sx - 0.31 * (r / 0.3)), z * sz] as [number, number]).sort((a, c) => c[1] - a[1] || a[0] - c[0]);
    vehicles[name] = { name, body, wheel: wheel!, mat: mat!, r, wheels, w: b.max.x - b.min.x, h: b.max.y, l: b.max.z - b.min.z, mass, tint: ['taxi', 'police', 'ambulance', 'firetruck'].includes(name) ? ['#ffffff'] : ['#ffffff', '#f3f0ea', '#dfe7ef', '#c9ced6', '#ffd9c2', '#cfe3d2'] };
    for (let i = 0; i < share; i++) trafficMix.push(name);
  }));
}

/** A single drivable car as an object tree: body plus four turning wheels, origin on the road. */
export function carObject(v: Vehicle, tint: string) {
  const g = new THREE.Group(), mat = v.mat.clone(); mat.color.set(tint);
  const body = new THREE.Mesh(v.body, mat); body.castShadow = body.receiveShadow = true; g.add(body);
  const wheels = v.wheels.map(([x, z]) => { const h = new THREE.Group(), w = new THREE.Group(), m = new THREE.Mesh(v.wheel, v.mat); if (x < 0) m.rotation.y = Math.PI; m.castShadow = true; h.position.set(x, v.r, z); w.add(m); h.add(w); g.add(h); return { h, w }; });
  return { g, wheels, body };
}
