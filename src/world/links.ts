// Ladders and climbs: two spots joined by the E key.
import * as THREE from 'three';
import { Kit } from './kit';
export type Link = { a: THREE.Vector3; b: THREE.Vector3; up: string; down: string; ra: number; rb: number };
export const links: Link[] = [];
type P3 = [number, number, number];
/** Points are in the kit's current frame; `ra`/`rb` is how close you must stand. */
export function link(k: Kit, a: P3, b: P3, up: string, down: string, ra = 2.6, rb = 2.6) { links.push({ a: new THREE.Vector3(...a).applyMatrix4(k.frame), b: new THREE.Vector3(...b).applyMatrix4(k.frame), up, down, ra, rb }); }
export function linkAt(p: THREE.Vector3, reach = 0): { text: string; to: THREE.Vector3 } | null {
  let best: { text: string; to: THREE.Vector3 } | null = null, d = 1; for (const l of links) for (const [from, to, text, r] of [[l.a, l.b, l.up, l.ra], [l.b, l.a, l.down, l.rb]] as [THREE.Vector3, THREE.Vector3, string, number][]) { if (Math.abs(from.y - p.y) > Math.max(2.5, r * 0.6)) continue; const q = Math.hypot(from.x - p.x, from.z - p.z) / (r + reach); if (q < d) { d = q; best = { text, to }; } } return best;
}
