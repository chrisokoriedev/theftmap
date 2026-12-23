// Buildings you can walk into. Every building registers its outline; one floor at a time is furnished when you get near.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND, rng, clamp } from './geo';
import { Kit, kitMaterial, rgb } from './kit';
import { collect, free, RAPIER } from './physics';
import type { People, Person } from '../play/people';

type Col = InstanceType<typeof RAPIER.Collider>;
export type Theme = 'office' | 'home' | 'hotel' | 'cafe' | 'terminal' | 'market' | 'works';
export type Site = {
  name: string; theme: Theme; m: THREE.Matrix4; w: number; d: number; h: number; fh: number; floors: number; rows: number; style: number; wall: string; cols: Col[];
  hall: boolean; plan?: (n: number) => { w: number; d: number; x: number }; per?: Col[][]; roof?: { y: number; z: number }; signY: number; seed: number; x: number; z: number;
};
export const sites: Site[] = [];

const NAMES: Record<Theme, string[]> = {
  office: ['Zuma Bank', 'Unity House', 'Savannah Energy', 'Niger Tower', 'Palmgrove Group', 'Harmattan Labs', 'Cowrie Finance', 'Baobab Media', 'Kola Telecom', 'Meridian Plaza', 'Sahel Airlines', 'Confluence House', 'Bluewater Trust', 'Talking Drum FM'],
  hotel: ['Aso View Hotel', 'Eko Breeze Hotel', 'Golden Palm Hotel', 'Lagoon Suites', 'Harbour Lights Hotel', 'Savannah Inn'],
  home: ['Marina Court', 'Jacaranda Flats', 'Hibiscus House', 'Sunbird Court', 'Unity Estate', 'Mango Tree Flats', 'Kingfisher House', 'Acacia Court', 'Riverside Flats', 'Coral House', 'Palm Avenue Flats', 'Tamarind Court'],
  cafe: ['Suya Spot', 'Jollof Kitchen', 'Danfo Café', 'Ankara House', 'Buka Corner', 'Palm Grocers', 'Book Nook', 'Puff-Puff Bakery', 'Moi Moi & Co', 'Chapman Bar', 'Akara Express', 'Kente Tailors', 'Zobo Lounge', 'Pepper Soup Joint'],
  terminal: ['International Terminal', 'Domestic Terminal'], market: ['Lagos Market Hall'], works: ['Refinery Control', 'Pump House', 'Pipe Works', 'Warehouse 1', 'Warehouse 2', 'Boiler Hall'],
};
const used: Record<string, number> = {};
type New = { theme: Theme; w: number; d: number; h: number; style: number; wall: string; cols: Col[]; hall?: boolean; plan?: Site['plan']; per?: Col[][]; floors?: number; fh?: number; roof?: Site['roof']; signY?: number; name?: string };
/** Register the building drawn at the kit's current origin, door facing +z. */
export function site(k: Kit, o: New) {
  const rows = Math.max(1, Math.round(o.h / 3.6)), hall = !!o.hall, i = (used[o.theme] = (used[o.theme] ?? -1) + 1), L = NAMES[o.theme], m = k.frame.clone();
  const s: Site = { ...o, name: o.name ?? L[i % L.length], m, rows: hall ? rows : 1, floors: hall ? 1 : o.floors ?? rows, fh: hall ? o.h : o.fh ?? o.h / rows, hall, signY: o.signY ?? 4.6, seed: sites.length * 7 + 3, x: m.elements[12], z: m.elements[14] };
  sites.push(s); return s;
}
const local = (s: Site, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(s.m);
const facing = (s: Site) => Math.atan2(s.m.elements[8], s.m.elements[10]);
const off = (s: Site, n = 0) => s.plan?.(n) ?? { w: s.w, d: s.d, x: 0 };
export const doorOf = (s: Site, out = 1.4) => { const p = off(s); return local(s, p.x, 0.3, p.d / 2 + out); };

/** Name boards over every entrance, drawn into one shared texture. */
export function signBoards(): THREE.Mesh {
  const names = [...new Set(sites.map(s => s.name))], cols = 4, rows = Math.ceil(names.length / cols), cv = document.createElement('canvas'); cv.width = 2048; cv.height = Math.min(4096, rows * 64); const c = cv.getContext('2d')!, ch = cv.height / rows, cw = 512;
  const ink = ['#f7f0df', '#1c2b33', '#fff6d8', '#ffffff'], back = ['#1f4e6b', '#e7a52c', '#a8322b', '#24613f', '#3c2a55', '#1c2b33']; c.textAlign = 'center'; c.textBaseline = 'middle';
  names.forEach((n, i) => { const x = (i % cols) * cw, y = ((i / cols) | 0) * ch, b = i % back.length; c.fillStyle = back[b]; c.fillRect(x, y, cw, ch); c.fillStyle = b === 1 ? ink[1] : ink[0]; let f = ch * 0.62; do c.font = `700 ${f}px "Segoe UI", system-ui, sans-serif`; while (c.measureText(n).width > cw * 0.92 && (f *= 0.94)); c.fillText(n, x + cw / 2, y + ch * 0.53); });
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const s of sites) {
    const p = off(s), W = Math.min(p.w * 0.6, 11), H = W / (cw / ch), i = names.indexOf(s.name), u = (i % cols) / cols, v = 1 - (((i / cols) | 0) + 1) / rows, o = pos.length / 3, z = p.d / 2 + 0.72, n = new THREE.Vector3(0, 0, 1).transformDirection(s.m);
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(...local(s, p.x + (a - 0.5) * W, s.signY + 0.05 + b * H, z).toArray()); uv.push(u + a / cols, v + b / rows); nor.push(n.x, n.y, n.z); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.18, side: THREE.DoubleSide })); m.receiveShadow = true; return m;
}

// Furniture: KayKit Furniture Bits (CC0), one shared texture.
const PIECES = ['armchair', 'bed_double_A', 'bed_single_A', 'book_set', 'cabinet_medium_decorated', 'cabinet_small', 'cactus_medium_A', 'chair_A', 'chair_B', 'chair_stool', 'couch', 'couch_pillows', 'lamp_standing', 'lamp_table', 'pictureframe_large_A', 'pictureframe_medium', 'rug_oval_A', 'rug_rectangle_A', 'rug_rectangle_stripes_A', 'shelf_A_big', 'shelf_B_large_decorated', 'table_low', 'table_medium', 'table_medium_long', 'table_small'] as const;
type Piece = (typeof PIECES)[number];
const pieces = {} as Record<Piece, { g: THREE.BufferGeometry; x: number; y: number; z: number }>; let woodMat: THREE.MeshLambertMaterial; const FS = 0.76;
export async function loadFurniture() {
  const L = new GLTFLoader(); await Promise.all(PIECES.map(async n => { const r = (await L.loadAsync(`/models/furniture/${n}.gltf`)).scene, parts: THREE.BufferGeometry[] = []; r.updateMatrixWorld(true); r.traverse(o => { if (o instanceof THREE.Mesh) { woodMat ??= new THREE.MeshLambertMaterial({ map: (o.material as THREE.MeshStandardMaterial).map, emissive: '#ffffff', emissiveMap: (o.material as THREE.MeshStandardMaterial).map, emissiveIntensity: 0.16 }); const q = o.geometry.clone() as THREE.BufferGeometry; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); parts.push(q.applyMatrix4(o.matrixWorld)); } }); const g = mergeGeometries(parts)!.scale(FS, FS, FS); g.computeBoundingBox(); const b = g.boundingBox!; pieces[n] = { g, x: b.max.x - b.min.x, y: b.max.y, z: b.max.z - b.min.z }; }));
}

/** Facade material that leaves a hole where the furnished floor goes. */
function cutMaterial() {
  const m = kitMaterial(), old = m.onBeforeCompile, u = { cutM: { value: new THREE.Matrix4() }, cutA: { value: new THREE.Vector3() }, cutB: { value: new THREE.Vector3() } };
  m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('varying vec3 vFac;', 'varying vec3 vFac; uniform mat4 cutM; varying vec3 vCut;').replace('vFac = fac;', 'vFac = fac; vCut = (cutM * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('varying vec3 vFac;', 'varying vec3 vFac; varying vec3 vCut; uniform vec3 cutA; uniform vec3 cutB;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (all(greaterThan(vCut, cutA)) && all(lessThan(vCut, cutB))) discard;'); };
  m.customProgramCacheKey = () => 'cut'; return { m, u };
}
function indoorMaterial() { const m = kitMaterial(), old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.24;'); }; m.customProgramCacheKey = () => 'indoor'; return m; }

type Open = { s: Site; n: number; g: THREE.Group; cols: Col[]; guests: Person[]; meshes: THREE.Mesh[]; lift: THREE.Vector3 | null; y: number; disposables: THREE.BufferGeometry[] };
export type Prompt = { text: string; act: 'lift' | 'roof'; site: Site };

export class Interiors {
  open: Open | null = null; inside = false; private cut = cutMaterial(); private indoor = indoorMaterial(); private glass = new THREE.MeshBasicMaterial({ color: '#bfe2f2', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }); private lodT = 0;
  constructor(private scene: THREE.Scene, private city: THREE.Group, private mat: THREE.Material, private people: People) { for (const m of city.children as THREE.Mesh[]) m.geometry.computeBoundingSphere(); }

  /** Furnish the ground floor of a building as you walk up to it, and clear it once you have gone. */
  update(dt: number, p: THREE.Vector3 | null) {
    this.inside = false; const o = this.open;
    if (o) {
      const q = p && p.clone().applyMatrix4(o.s.m.clone().invert()), f = off(o.s, o.n), r = q ? Math.max(Math.abs(q.x - f.x) - f.w / 2, Math.abs(q.z) - f.d / 2) : 1e9; this.inside = r < 0 && Math.abs(q!.y - o.y) < o.s.fh + 1;
      if (!p || r > (o.n ? 4 : 26) || (o.n > 0 && !this.inside && r > 1)) this.close();
    }
    if ((this.lodT -= dt) > 0 || !p) return; this.lodT = 0.25; if (this.inside) return;
    let best: Site | null = null, bd = 17; for (const s of sites) { if (Math.abs(s.x - p.x) + Math.abs(s.z - p.z) > 160) continue; const d = doorOf(s, 0).distanceTo(p); if (d < bd) { bd = d; best = s; } }
    if (best && (!this.open || this.open.s !== best || this.open.n !== 0)) this.load(best, 0);
  }
  prompt(p: THREE.Vector3): Prompt | null {
    const o = this.open; if (o?.lift && o.lift.distanceTo(p) < 2.6) return { text: 'Use the lift', act: 'lift', site: o.s };
    for (const s of sites) if (s.roof && Math.abs(p.y - GROUND - s.roof.y) < 2.5 && Math.abs(s.x - p.x) + Math.abs(s.z - p.z) < 60 && local(s, 0, s.roof.y, s.roof.z + 2.6).distanceTo(p) < 3.2) return { text: 'Take the lift down', act: 'roof', site: s };
    return null;
  }
  /** Buttons for the lift panel. */
  stops(s: Site) { const l = Array.from({ length: s.floors }, (_, i) => ({ n: i, label: i ? String(i) : 'G' })); if (s.roof) l.push({ n: -1, label: 'Roof' }); return l; }
  /** Load a floor and say where the rider steps out. */
  ride(s: Site, n: number): { pos: THREE.Vector3; yaw: number } {
    const a = facing(s) + Math.PI; if (n < 0) { this.close(); return { pos: local(s, 0, s.roof!.y, s.roof!.z + 3), yaw: a }; }
    this.load(s, n); return { pos: this.open!.lift!.clone(), yaw: a };
  }

  private close() {
    const o = this.open; if (!o) return; this.open = null; this.scene.remove(o.g); o.disposables.forEach(g => g.dispose()); free(o.cols); for (const c of o.s.per?.[o.n] ?? o.s.cols) c.setEnabled(true); for (const m of o.meshes) m.material = this.mat; this.people.dismiss(o.guests);
  }

  load(s: Site, n: number) {
    this.close(); const f = off(s, n), y0 = n * s.fh, y1 = y0 + s.fh, W = f.w, D = f.d, floor = n ? y0 + 0.02 : 0.3, R = rng(s.seed * 131 + n * 17), g = new THREE.Group(), guests: Person[] = [], out = new Kit(), inn = new Kit(), geos: THREE.BufferGeometry[] = [], taken: [number, number, number, number][] = []; let lift: THREE.Vector3 | null = null;
    for (const c of s.per?.[n] ?? s.cols) c.setEnabled(false);
    const M = s.m.clone().multiply(new THREE.Matrix4().makeTranslation(f.x, 0, 0)), at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(M), turn = facing(s);
    const cols = collect(() => { out.frame.copy(M); inn.frame.copy(M); this.shell(out, inn, s, n, W, D, y0, y1, floor); });
    // --- furnishing helpers ---
    const free_ = (x: number, z: number, hx: number, hz: number) => Math.abs(x) + hx < W / 2 - 0.45 && Math.abs(z) + hz < D / 2 - 0.45 && !taken.some(t => Math.abs(t[0] - x) < t[2] + hx && Math.abs(t[1] - z) < t[3] + hz);
    const block = (x: number, z: number, hx: number, hz: number) => taken.push([x, z, hx, hz]);
    const put = (n_: Piece, x: number, z: number, ry = 0, y = 0, solid = true, check = true) => {
      const p = pieces[n_], q = Math.abs(Math.sin(ry)) > 0.7, hx = (q ? p.z : p.x) / 2, hz = (q ? p.x : p.z) / 2; if (check && !free_(x, z, hx, hz)) return false; if (check) block(x, z, hx, hz);
      geos.push(p.g.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x, floor + y, z).premultiply(M))); if (solid) cols.push(...collect(() => { const k = new Kit(); k.frame.copy(M); k.box(hx * 2, Math.min(p.y, 1.4), hz * 2, x, floor + y, z, '#fff'); })); return true;
    };
    const who = (x: number, z: number, ry: number, clip: Person['clip'], y = 0) => { const p = at(x, floor + y, z); guests.push(this.people.guest({ x: p.x, y: p.y, z: p.z, ry: ry + turn, clip })); };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, solid = false) => { const a = collect(() => inn.box(w, h, d, x, floor + y, z, c, { solid })); cols.push(...a); };
    const core = !s.hall && s.floors > 1;
    if (core) { // lift shaft on the back wall
      const cz = -D / 2 + 2.1; box(6.4, s.fh - 0.5, 3.2, 0, 0, cz, '#d9cdb8', true); block(0, cz + 0.8, 3.4, 2.6);
      for (const q of [-1.5, 1.5]) { box(2.1, 2.5, 0.12, q, 0, cz + 1.62, '#6f8390'); box(1.8, 2.3, 0.14, q, 0.05, cz + 1.64, '#b9c6cd'); box(0.05, 2.3, 0.16, q, 0.05, cz + 1.65, '#5d6d78'); box(0.5, 0.18, 0.14, q, 2.6, cz + 1.64, '#f2b63a'); } box(0.22, 0.34, 0.14, 0, 1.1, cz + 1.64, '#2c3a43'); lift = at(0, floor, cz + 3); if (n) block(0, cz + 3, 1.6, 1.2);
    }
    if (!n) block(0, D / 2 - 1.8, 2, 2);
    const kit = { W, D, R, H: s.fh - 0.4, put, who, box, block, free: free_, n };
    const t = s.theme; if (t === 'terminal') terminal(kit); else if (t === 'market') market(kit); else if (t === 'works') works(kit); else if (t === 'cafe' && !n) cafe(kit); else if (!n) lobby(kit); else if (t === 'office') office(kit); else rooms(kit, t === 'hotel');
    const a = out.build(this.mat), b = inn.build(this.indoor); for (const m of b.children as THREE.Mesh[]) { m.receiveShadow = false; m.castShadow = false; } g.add(a, b); const disposables = [...a.children, ...b.children].map(m => (m as THREE.Mesh).geometry);
    if (geos.length) { const m = new THREE.Mesh(mergeGeometries(geos)!, woodMat); g.add(m); disposables.push(m.geometry); } geos.forEach(q => q.dispose());
    const pane = new THREE.BufferGeometry(), X = W / 2 - 0.16, Z = D / 2 - 0.16, V: number[] = []; for (const [ax, az, bx, bz] of [[-X, Z, X, Z], [X, Z, X, -Z], [X, -Z, -X, -Z], [-X, -Z, -X, Z]]) { const front = az === Z && bz === Z && !n; for (const [p0, p1] of front ? [[0, (X - 1.75) / (2 * X)], [(X + 1.75) / (2 * X), 1]] : [[0, 1]]) { const P = (q: number, y: number) => at(ax + (bx - ax) * q, y, az + (bz - az) * q).toArray(); V.push(...P(p0, floor), ...P(p1, floor), ...P(p1, y1 - 0.3), ...P(p0, floor), ...P(p1, y1 - 0.3), ...P(p0, y1 - 0.3)); } } pane.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); const pm = new THREE.Mesh(pane, this.glass); pm.renderOrder = 2; g.add(pm); disposables.push(pane);
    // Open up the facade of the chunks this building sits in.
    const meshes = (this.city.children as THREE.Mesh[]).filter(m => { const c = m.geometry.boundingSphere!; return Math.hypot(c.center.x - s.x, c.center.z - s.z) < c.radius + Math.hypot(W, D); }); for (const m of meshes) m.material = this.cut.m;
    this.cut.u.cutM.value.copy(M).invert(); this.cut.u.cutA.value.set(-W / 2 - 0.68, n ? y0 : 0.27, -D / 2 - 0.68); this.cut.u.cutB.value.set(W / 2 + 0.68, y1, D / 2 + 0.68);
    this.scene.add(g); this.open = { s, n, g, cols, guests, meshes, lift, y: GROUND + y0, disposables };
  }

  /** Outer walls with real window openings, floor, ceiling, and solid blocks for the storeys above and below. */
  private shell(out: Kit, inn: Kit, s: Site, n: number, W: number, D: number, y0: number, y1: number, floor: number) {
    const T = 0.34, glass = s.style === 2, cell = glass ? 2.6 : 3.4, rh = (y1 - y0) / s.rows, lo = glass ? [0.07, 0.1] : [0.24, 0.26], hi = glass ? [0.93, 0.9] : [0.76, 0.8], bot = Math.max(floor, y0 + (n ? 0 : 0.2)), base = rgb(s.wall), tone = '#' + new THREE.Color(base[0], base[1], base[2]).multiplyScalar(s.per ? 0.9 : 0.78 + 0.22 * clamp(((y0 + y1) / 2) / s.h, 0, 1)).getHexString(), lining = '#efe6d6';
    for (const side of [0, 1, 2, 3]) {
      const L = side % 2 ? D : W, o = side % 2 ? W : D, nu = Math.max(1, Math.round(L / cell)), cw = L / nu, door = side === 0 && n === 0, F = s.m.clone(); void F;
      for (const [k, th, back, color] of [[out, T, 0, tone], [inn, 0.05, T, lining]] as [Kit, number, number, string][]) k.at(0, 0, 0, (side * Math.PI) / 2, () => {
        const z = o / 2 - back - th / 2, solid = false, bx = (x0: number, x1: number, a: number, b: number) => { if (x1 - x0 > 0.02 && b - a > 0.02) k.box(x1 - x0, b - a, th, (x0 + x1) / 2, a, z, color, { solid }); };
        const span = (x0: number, x1: number, a: number, b: number) => { if (!door || a >= y0 + 3.05 || x1 < -1.75 || x0 > 1.75) return bx(x0, x1, a, b); bx(x0, Math.min(x1, -1.75), a, b); bx(Math.max(x0, 1.75), x1, a, b); if (b > 3.05) bx(Math.max(x0, -1.75), Math.min(x1, 1.75), Math.max(a, 3.05), b); };
        for (let r = 0; r < s.rows; r++) { const yb = y0 + r * rh, a = Math.max(bot, yb), wl = yb + rh * lo[1], wh = yb + rh * hi[1]; span(-L / 2, L / 2, a, wl); span(-L / 2, L / 2, wh, yb + rh); for (let u = 0; u <= nu; u++) span(Math.max(-L / 2, -L / 2 + (u - 1 + hi[0]) * cw), Math.min(L / 2, -L / 2 + (u + lo[0]) * cw), wl, wh); }
        if (door && k === out) { for (const q of [-1.8, 1.8]) k.box(0.18, 3.05 - 0.3, 0.5, q, 0.3, o / 2 - 0.1, '#2c3a43', { solid }); k.box(3.78, 0.2, 0.5, 0, 2.95, o / 2 - 0.1, '#2c3a43', { solid }); }
      });
      // Colliders: one slab per wall, split around the door.
      out.at(0, 0, 0, (side * Math.PI) / 2, () => { const inv = (w: number, x: number, a = y0, b = y1) => this.wall(out, w, b - a, T, x, a, o / 2 - T / 2); if (door) { inv(L / 2 - 1.75, -(L / 2 + 1.75) / 2); inv(L / 2 - 1.75, (L / 2 + 1.75) / 2); inv(3.5, 0, 3.05, y1); } else inv(L, 0); });
    }
    inn.box(W - T * 2, 0.12, D - T * 2, 0, floor - 0.12, 0, s.theme === 'works' ? '#a39c90' : s.hall ? '#d8d0c0' : n ? '#b98f63' : '#d9cfbd', { solid: false });
    const cy = y1 - 0.28; inn.box(W - T * 2, 0.26, D - T * 2, 0, cy, 0, '#f4efe4', { solid: false }); for (let x = -W / 2 + 3; x < W / 2 - 2; x += 4.6) for (let z = -D / 2 + 3; z < D / 2 - 2; z += 4.6) inn.box(1.7, 0.05, 0.6, x, cy - 0.05, z, '#ffffff', { solid: false });
    if (!s.per) { this.wall(out, W, floor + (n ? 0 : 0.1), D, 0, n ? 0 : -0.1, 0); if (s.h - y1 > 0.1) this.wall(out, W, s.h - y1 + 0.28, D, 0, cy, 0); else this.wall(out, W, 0.28, D, 0, cy, 0); }
    else if (!n) this.wall(out, W, 0.4, D, 0, -0.1, 0);
    if (s.roof && !s.per) this.wall(out, W + 0.9, 1.4, D + 0.9, 0, s.h - 0.4, 0);
  }
  private wall(k: Kit, w: number, h: number, d: number, x: number, y: number, z: number) { const t = new Kit(); t.frame.copy(k.frame); t.box(w, h, d, x, y, z, '#fff'); }
}

type Room = { W: number; D: number; H: number; n: number; R: () => number; put: (p: Piece, x: number, z: number, ry?: number, y?: number, solid?: boolean, check?: boolean) => boolean; who: (x: number, z: number, ry: number, c: Person['clip'], y?: number) => void; box: (w: number, h: number, d: number, x: number, y: number, z: number, c: string, solid?: boolean) => void; block: (x: number, z: number, hx: number, hz: number) => void; free: (x: number, z: number, hx: number, hz: number) => boolean };
const PI = Math.PI;

function plant(r: Room, x: number, z: number) { if (!r.free(x, z, 0.45, 0.45)) return; r.box(0.7, 0.5, 0.7, x, 0, z, '#c9693f', true); r.put('cactus_medium_A', x, z, r.R() * 6, 0.45, false, false); r.block(x, z, 0.5, 0.5); }
function corners(r: Room) { for (const a of [-1, 1]) for (const b of [-1, 1]) plant(r, a * (r.W / 2 - 1), b * (r.D / 2 - 1)); }
function lounge(r: Room, x: number, z: number, ry: number) { const c = Math.cos(ry), s = Math.sin(ry), P = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c]; if (!r.free(x, z, 1.9, 1.9)) return; r.put('rug_rectangle_stripes_A', x, z, ry, 0, false, false); r.put('table_low', x, z, ry, 0.04, true, false); const [a, b] = P(0, -1.75); r.put('couch_pillows', a, b, ry, 0, true, false); const [e, f] = P(0, 1.75); r.put('couch', e, f, ry + PI, 0, true, false); r.block(x, z, 2.2, 2.2); if (r.R() < 0.75) r.who(P(0.5, -1.55)[0], P(0.5, -1.55)[1], ry, 'sit', 0.02); if (r.R() < 0.5) r.who(P(-0.5, 1.55)[0], P(-0.5, 1.55)[1], ry + PI, 'sit', 0.02); }

function lobby(r: Room) {
  const { W, D } = r, side = r.R() < 0.5 ? -1 : 1, dx = side * (W / 2 - 3.6);
  r.box(1, 1.1, Math.min(6, D * 0.4), dx, 0, -0.5, '#7b4c2c', true); r.box(1.25, 0.1, Math.min(6.2, D * 0.42), dx, 1.1, -0.5, '#efe6d6'); r.block(dx + side * 0.7, -0.5, 2, 3.2); for (const z of [-1.8, 0.8]) { r.box(0.1, 0.45, 0.7, dx, 1.25, z, '#25323b'); r.who(dx + side * 1.15, z, -side * PI / 2, 'idle'); } r.who(dx - side * 1.4, -0.4, side * PI / 2, 'idle');
  for (const z of [D / 2 - 4.2, D / 2 - 9.5, D / 2 - 14.8]) lounge(r, -side * (W / 2 - 3.4), z, 0); lounge(r, dx, D / 2 - 5, 0); corners(r); for (const x of [-3.3, 3.3]) plant(r, x, D / 2 - 1.1);
  for (const z of [D / 2 - 5, 0]) if (z > -D / 2 + 5) { r.put('rug_rectangle_A', 0, z, PI / 2, 0, false, false); } for (let i = 0; i < 2; i++) r.who((r.R() - 0.5) * 3, D / 2 - 5 - r.R() * 4, r.R() * 6, 'idle'); for (const q of [-4.4, 4.4]) r.put('pictureframe_large_A', q, -D / 2 + 0.45, 0, 1.9, false, false);
}
function office(r: Room) {
  const { W, D } = r, glassX = (r.R() < 0.5 ? -1 : 1) * (W / 2 - 3.6);
  if (W > 17 && D > 15) { const z = -D / 2 + 3.6; r.box(0.1, 2.4, 6, glassX - Math.sign(glassX) * 3, 0, z, '#8fb9cc', true); r.put('table_medium_long', glassX, z, PI / 2, 0, true, false); for (const s of [-1, 1]) for (const q of [-0.65, 0.65]) { r.put('chair_B', glassX + s * 1.25, z + q, s > 0 ? -PI / 2 : PI / 2, 0, false, false); if (r.R() < 0.6) r.who(glassX + s * 1.15, z + q, s > 0 ? -PI / 2 : PI / 2, 'sit', 0.02); } r.box(2.2, 1.3, 0.1, glassX, 1.1, -D / 2 + 0.5, '#f7f7f2'); r.block(glassX, z, 3.2, 3.2); }
  for (let z = D / 2 - 2.2; z > -D / 2 + 3.4; z -= 3.3) for (let x = -W / 2 + 2.3; x < W / 2 - 1.6; x += 3) {
    if (Math.abs(x) < 1.1 || !r.free(x, z, 1.2, 1.5) || r.R() < 0.08) continue; r.put('table_medium_long', x, z, 0, -0.02, true, false); r.put(r.R() < 0.5 ? 'chair_A' : 'chair_B', x, z - 1.05, 0, 0, false, false); r.block(x, z - 0.4, 1.2, 1.3);
    r.box(0.7, 0.42, 0.06, x - 0.2, 0.92, z + 0.1, '#25323b'); r.box(0.62, 0.34, 0.02, x - 0.2, 0.96, z + 0.06, ['#6fb3d9', '#8fd19e', '#f0d28a'][(r.R() * 3) | 0]); r.box(0.2, 0.18, 0.15, x - 0.2, 0.76, z + 0.12, '#25323b'); r.box(0.5, 0.03, 0.2, x - 0.2, 0.76, z - 0.3, '#3b4a54'); if (r.R() < 0.5) r.put('book_set', x + 0.75, z + 0.25, r.R(), 0.95, false, false); if (r.R() < 0.55) r.who(x - 0.1, z - 0.95, 0, 'sit', 0.02);
  }
  corners(r); for (const x of [-5.5, 5.5]) { r.put('cabinet_medium_decorated', x, -D / 2 + 0.85, 0); } for (let i = 0; i < 3; i++) r.who((r.R() - 0.5) * 2, D / 2 - 3 - r.R() * (D - 9), r.R() * 6, 'idle');
}
function rooms(r: Room, hotel: boolean) { // corridor down the middle, rooms either side
  const { W, D, H } = r, wall = hotel ? '#e9dcc3' : '#e3e6dc', hall = 1.7, depth = W / 2 - hall, n = Math.max(1, Math.floor((D - 1) / 5.4)), L = (D - 0.8) / n;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const zc = -D / 2 + 0.4 + L * (i + 0.5), xw = s * hall, x = s * (hall + depth / 2), clash = Math.abs(zc) > 0 && zc - L / 2 < -D / 2 + 5; const gap = clash ? L / 2 - 1.1 : 0; // doorway stays clear of the lift
    const a0 = zc - L / 2, d0 = zc + gap - 0.65, d1 = d0 + 1.3; if (!clash || Math.abs(xw) > 3.4) { r.box(0.14, H, d0 - a0, xw, 0, (a0 + d0) / 2, wall, true); } else { const from = Math.max(a0, -D / 2 + 3.8); if (d0 > from) r.box(0.14, H, d0 - from, xw, 0, (from + d0) / 2, wall, true); }
    r.box(0.14, H, zc + L / 2 - d1, xw, 0, (d1 + zc + L / 2) / 2, wall, true); r.box(0.14, H - 2.2, 1.3, xw, 2.2, (d0 + d1) / 2, wall); r.box(0.2, 2.2, 0.08, xw, 0, d0, '#7b4c2c'); r.box(0.2, 2.2, 0.08, xw, 0, d1, '#7b4c2c'); if (i < n - 1) r.box(depth, H, 0.14, x, 0, zc + L / 2, wall, true);
    r.block(s * (hall + 0.7), (d0 + d1) / 2, 0.8, 0.8); const e = s * (W / 2 - 0.45), k = hotel ? (r.R() < 0.6 ? 0 : 1) : i % 3;
    if (k === 0) { const P = pieces.bed_double_A; const bx = e - s * P.z / 2; r.put('bed_double_A', bx, zc, s > 0 ? -PI / 2 : PI / 2); r.put('cabinet_small', e - s * 0.4, zc + 1.65, s > 0 ? -PI / 2 : PI / 2); r.put('lamp_table', e - s * 0.4, zc + 1.65, 0, 0.75, false, false); r.put('rug_oval_A', bx - s * 1.9, zc, PI / 2, 0, false, false); r.put('cabinet_medium_decorated', s * (hall + 2.4), zc - L / 2 + 0.6, 0); }
    else if (k === 1) { r.put('rug_rectangle_stripes_A', x, zc, PI / 2, 0, false, false); r.put('couch_pillows', e - s * 0.75, zc, s > 0 ? -PI / 2 : PI / 2); r.put('table_low', e - s * 2.4, zc, PI / 2); r.put('armchair', e - s * 2.4, zc + L / 2 - 0.8, PI); r.put('lamp_standing', e - s * 0.6, zc - L / 2 + 0.7); r.box(0.1, 0.95, 1.7, s * (hall + 0.16), 1, zc - (clash ? 1.2 : -1.6), '#1d262c'); if (r.R() < 0.8) r.who(e - s * 0.85, zc, s > 0 ? -PI / 2 : PI / 2, 'sit', 0.02); }
    else { r.box(0.7, 0.92, L - 2.2, e - s * 0.35, 0, zc, '#c8b597', true); r.box(0.76, 0.06, L - 2.1, e - s * 0.35, 0.92, zc, '#59666d'); r.box(0.7, 1.9, 0.8, e - s * 0.35, 0, zc - L / 2 + 0.6, '#e8edf0', true); r.box(0.4, 0.7, L - 2.4, e - s * 0.2, 1.65, zc, '#b28a5b'); r.block(e - s * 0.4, zc, 0.6, L / 2); r.put('table_medium', x - s * 0.3, zc, 0); for (const q of [-1, 1]) { r.put(q > 0 ? 'chair_A' : 'chair_B', x - s * 0.3, zc + q * 1.05, q > 0 ? PI : 0, 0, false, false); if (r.R() < 0.6) r.who(x - s * 0.3, zc + q * 0.95, q > 0 ? PI : 0, 'sit', 0.02); } }
    r.put('pictureframe_medium', x, zc - L / 2 + (i ? 0.08 : 0.1), 0, 1.7, false, false);
  }
  for (let i = 0; i < 2; i++) r.who((r.R() - 0.5) * 1.4, D / 2 - 2 - r.R() * (D - 8), r.R() < 0.5 ? 0 : PI, 'idle');
}
function cafe(r: Room) {
  const { W, D } = r, s = r.R() < 0.5 ? -1 : 1, x = s * (W / 2 - 2.5), L = Math.min(8, D - 7);
  r.box(0.9, 1.05, L, x, 0, 0, '#8d5a33', true); r.box(1.1, 0.08, L + 0.2, x, 1.05, 0, '#efe6d6'); r.box(0.4, 0.5, 1.6, x, 1.13, -L * 0.25, '#bfe0ea'); r.box(0.35, 0.22, 1.4, x, 1.15, -L * 0.25, '#d98f3a'); r.block(x + s * 0.8, 0, 1.7, L / 2 + 0.2); for (const z of [-L * 0.2, L * 0.25]) r.who(x + s * 1.1, z, -s * PI / 2, 'idle');
  for (let i = 0; i < 3; i++) { r.box(0.1, 0.9, 1.5, s * (W / 2 - 0.5), 1.6, -L * 0.3 + i * L * 0.3, '#27343c'); for (let q = 0; q < 3; q++) r.box(0.12, 0.07, 1.1, s * (W / 2 - 0.52), 1.8 + q * 0.2, -L * 0.3 + i * L * 0.3, '#f7f0df'); } for (let z = -L / 2 + 0.7; z < L / 2; z += 1.1) { r.put('chair_stool', x - s * 1.05, z, 0, 0, false, false); if (r.R() < 0.4) r.who(x - s * 1.05, z, s * PI / 2, 'sit', 0.02); } r.block(x - s * 1.1, 0, 0.5, L / 2);
  for (let z = D / 2 - 2.6; z > -D / 2 + 2; z -= 3.3) for (let u = -s * (W / 2 - 2.2); Math.abs(u - x) > 3.4 && u * -s > -W / 2; u += s * 3.2) { if (!r.free(u, z, 0.9, 1.3)) continue; r.put('table_medium', u, z, 0, -0.02, true, false); r.block(u, z, 0.9, 1.4); r.box(0.2, 0.05, 0.2, u - 0.3, 0.75, z, '#fff'); r.box(0.12, 0.22, 0.12, u + 0.2, 0.75, z + 0.2, '#b8453a'); for (const q of [-1, 1]) { r.put(q > 0 ? 'chair_A' : 'chair_B', u, z + q * 1.05, q > 0 ? PI : 0, 0, false, false); if (r.R() < 0.6) r.who(u, z + q * 0.95, q > 0 ? PI : 0, 'sit', 0.02); } }
  corners(r);
}
function terminal(r: Room) {
  const { W, D } = r; for (let i = 0; i < 9; i++) { const x = -W / 2 + 10 + i * (W - 20) / 8, z = -D / 2 + 4; r.box(2.6, 1.1, 0.9, x, 0, z, '#e8edf0', true); r.box(2.6, 0.12, 0.95, x, 1.1, z, '#1f4e6b'); r.box(3, 0.9, 0.1, x, 2.6, z - 1, i % 2 ? '#1f4e6b' : '#a8322b'); r.box(1, 0.35, 2.4, x + 1.9, 0, z, '#59666d', true); r.who(x, z - 1, 0, 'idle'); const q = 1 + ((r.R() * 4) | 0); for (let j = 0; j < q; j++) { r.who(x + (r.R() - 0.5) * 0.3, z + 1.5 + j * 1.05, PI, 'idle'); if (r.R() < 0.7) r.box(0.45, 0.6, 0.28, x + 0.6, 0, z + 1.5 + j * 1.05, ['#a8322b', '#24613f', '#1f4e6b', '#e7a52c'][(r.R() * 4) | 0]); } }
  for (let i = 0; i < 10; i++) { const x = -W / 2 + 8 + i * (W - 16) / 9; if (Math.abs(x) < 4) continue; for (const z of [3, 6.4]) { r.box(6.4, 0.12, 0.6, x, 0.42, z, '#2c3a43', true); r.box(6.4, 0.55, 0.1, x, 0.52, z - 0.32, '#2c3a43'); for (const q of [-2.8, 0, 2.8]) r.box(0.1, 0.42, 0.5, x + q, 0, z, '#8d989f'); for (let q = -2.6; q < 3; q += 1.05) if (r.R() < 0.45) r.who(x + q, z + 0.12, 0, 'sit', 0.04); } }
  for (const x of [-W * 0.27, W * 0.27]) { r.box(9, 3, 0.3, x, 3.6, -D / 2 + 1, '#18222a'); for (let q = 0; q < 6; q++) { r.box(5.2, 0.16, 0.34, x - 1.4, 3.95 + q * 0.42, -D / 2 + 1.02, '#f2b63a'); r.box(1.6, 0.16, 0.34, x + 3, 3.95 + q * 0.42, -D / 2 + 1.02, q % 3 ? '#8fd19e' : '#e2705a'); } }
  for (let i = 0; i < 16; i++) r.who((r.R() - 0.5) * (W - 8), (r.R() - 0.3) * 6, r.R() * 6, 'idle'); corners(r); for (let i = 0; i < 6; i++) plant(r, -W / 2 + 14 + i * (W - 28) / 5, D / 2 - 1.2);
}
const GOODS = ['#d8472f', '#e7a52c', '#5f9a35', '#f0d9a8', '#7a3f8f', '#c25a3a', '#4fa3a0', '#e07f3a'];
export function stall(box: Room['box'], x: number, z: number, R: () => number, solid = true) { const c = GOODS[(R() * GOODS.length) | 0]; box(2.8, 0.85, 1.3, x, 0, z, '#94663f', solid); for (let i = 0; i < 6; i++) box(0.75, 0.16 + R() * 0.22, 0.5, x - 0.95 + (i % 3) * 0.95, 0.85, z - 0.3 + ((i / 3) | 0) * 0.6, GOODS[(R() * GOODS.length) | 0]); for (const a of [-1.35, 1.35]) for (const b of [-0.75, 0.75]) box(0.1, 2.5, 0.1, x + a, 0, z + b, '#6b4627'); for (let i = 0; i < 6; i++) box(0.53, 0.08, 2.1, x - 1.32 + i * 0.53, 2.5, z, i % 2 ? '#f7f0df' : c); }
function market(r: Room) { const { W, D } = r; for (let x = -W / 2 + 4; x < W / 2 - 3; x += 4.4) for (const z of [-D / 2 + 3.4, -D / 2 + 8.6, 2.4, 7]) { if (Math.abs(x) < 3 && z > 4) continue; stall(r.box, x, z, r.R); r.who(x + (r.R() - 0.5), z - 1.4, 0, 'idle'); if (r.R() < 0.6) r.who(x + (r.R() - 0.5) * 2, z + 1.6, PI + (r.R() - 0.5), 'idle'); } }
function works(r: Room) {
  const { W, D, R, H } = r; for (let x = -W / 2 + 6; x < W / 2 - 4; x += 9) for (let z = -D / 2 + 6; z < D / 2 - 7; z += 10) {
    const k = R(); if (k < 0.35) { r.box(5, 2.4, 3, x, 0, z, '#4c7a8f', true); r.box(1.4, 1.2, 1.4, x - 1, 2.4, z, '#e7a52c'); r.box(0.5, Math.min(H - 3, 6), 0.5, x + 1.6, 2.4, z, '#9aa5ab'); r.box(1.2, 0.9, 0.1, x, 1, z + 1.55, '#25323b'); r.who(x, z + 2.4, PI, 'work'); }
    else if (k < 0.7) { for (let i = 0; i < 4; i++) r.box(1.8, 1.6, 1.8, x - 1.1 + (i % 2) * 2, i > 2 ? 1.6 : 0, z + (i === 1 ? 0 : i === 2 ? 2 : 0), ['#b98b54', '#c79a63', '#a87d49'][i % 3], true); if (R() < 0.5) r.who(x + 2.2, z + 1.6, R() * 6, 'work'); }
    else { r.box(6, 4, 1.2, x, 0, z, '#8d989f', true); for (const y of [1, 2.2, 3.4]) for (let i = 0; i < 4; i++) r.box(1.1, 0.8, 1.3, x - 2.2 + i * 1.45, y, z, GOODS[(R() * GOODS.length) | 0]); }
  }
  for (const s of [-1, 1]) for (let z = -D / 2 + 3; z < D / 2 - 3; z += 0.01 + D) r.box(0.5, 0.5, D - 6, s * (W / 2 - 1.2), H - 1.6, 0, '#e7a52c'); r.box(3.6, 0.02, D - 4, 0, 0.005, 0, '#e8dcb8');
}
