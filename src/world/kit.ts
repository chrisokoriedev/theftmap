// Collects thousands of small coloured shapes into a few big meshes, and adds matching colliders.
import * as THREE from 'three';
import { solidBox, solidMesh } from './physics';
import { detail } from './detail';
import { SURFACE_GLSL, surfaceUniforms } from './surfaces';

const CHUNK = 320;
type Chunk = { p: number[]; n: number[]; c: number[]; f: number[]; i: number[] };
type P3 = [number, number, number];
export type BoxOpt = { ry?: number; rx?: number; rz?: number; style?: number; solid?: boolean; roof?: string; cell?: number };

const col = new THREE.Color();
const cache = new Map<string, P3>();
export function rgb(c: string): P3 {
  let v = cache.get(c);
  if (!v) { col.set(c); v = [col.r, col.g, col.b]; cache.set(c, v); }
  return v;
}

export const kitTime = { value: 0 };
export function kitMaterial() {
  // Standard material so glass picks up the sky environment, with photographed plaster, concrete and paving on the walls.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92, metalness: 0, envMapIntensity: 0.55 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 fac; varying vec3 vFac; varying vec3 vKp; varying vec3 vKn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = fac; vKp = position; vKn = normal;');
    Object.assign(s.uniforms, detail, surfaceUniforms);
    s.fragmentShader = SURFACE_GLSL + `
      varying vec3 vFac; varying vec3 vKp; varying vec3 vKn; uniform sampler2D dGround; uniform sampler2D dBuilt;
      float gGlass = 0.0;
      float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 kn = normalize(vKn);
        float away = length(vViewPosition);
        float near_ = 1.0 - smoothstep(35.0, 230.0, away);
        float mid_ = 1.0 - smoothstep(260.0, 950.0, away);
        float roof = step(0.6, kn.y);
        vec2 ku = kn.y > 0.6 ? vKp.xz : (kn.x > kn.z ? vKp.zy : vKp.xy);
        vec3 ph = photo(ku * mix(0.36, 0.22, roof), mix(0.45, 2.0, roof));
        float run = sNoise(vec2(ku.x * 1.2 + kn.x * 7.0, vKp.y * 0.055)) * 0.6 + sNoise(vec2(ku.y * 3.1, vKp.y * 0.16)) * 0.4;
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.40 * ph, 0.9 * mid_);
        diffuseColor.rgb *= 1.0 - 0.24 * smoothstep(0.52, 0.86, run) * near_ * (1.0 - roof);
        float kt = kn.y > 0.6 ? texture2D(dGround, ku / 3.1).b : texture2D(dBuilt, ku / 3.7).g;
        diffuseColor.rgb *= mix(1.0, kt * 2.0, near_ * 0.65);
        if (vFac.z > 0.5 && vFac.z < 2.5) {
          bool glass = vFac.z > 1.5;
          vec2 f = fract(vFac.xy), id = floor(vFac.xy), fw = fwidth(vFac.xy);
          vec2 lo = glass ? vec2(0.07, 0.10) : vec2(0.24, 0.26), hi = glass ? vec2(0.93, 0.90) : vec2(0.76, 0.80);
          vec2 a = smoothstep(lo - fw, lo + fw, f) * (1.0 - smoothstep(hi - fw, hi + fw, f));
          float flatten_ = clamp(max(fw.x, fw.y) * 2.2 - 0.5, 0.0, 1.0);
          float w = mix(a.x * a.y, (hi.x - lo.x) * (hi.y - lo.y), flatten_);
          float rnd = mix(h21(id), 0.5, flatten_);
          float r2 = h21(id + 7.3);
          vec3 skyRef = mix(vec3(0.10, 0.24, 0.42), vec3(0.40, 0.62, 0.82), clamp(vKp.y * 0.005 + rnd * 0.45, 0.0, 1.0));
          vec3 pane = glass ? mix(vec3(0.045, 0.085, 0.14), skyRef, 0.72 + 0.2 * r2) : mix(vec3(0.035, 0.055, 0.075), vec3(0.14, 0.24, 0.36), rnd * 0.7 + 0.15 * r2);
          pane = mix(pane, vec3(0.92, 0.72, 0.42), step(0.94, r2) * 0.85);          // a few warm lit rooms
          float sheen = smoothstep(0.38, 0.0, abs(f.y - (0.95 - f.x) * 0.8 - rnd * 0.25));
          pane += vec3(0.12, 0.16, 0.20) * glass * sheen * (0.4 + 0.6 * (1.0 - flatten_));
          diffuseColor.rgb = mix(diffuseColor.rgb, pane, w * (glass ? 0.94 : 0.9));
          gGlass = w * (glass ? 1.0 : 0.72);
        }
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.07, gGlass);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColorBlended = mix(material.specularColorBlended, vec3(0.55, 0.62, 0.68), gGlass);\n material.specularF90 = mix(material.specularF90, 1.0, gGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (vFac.z > 2.5) totalEmissiveRadiance += diffuseColor.rgb * 0.42;');
  };
  return m;
}

export class Kit {
  /** While true, plain surfaces are lit from within: halls, cabins, tunnels. */
  lit = false;
  private chunks = new Map<string, Chunk>();
  frame = new THREE.Matrix4();
  constructor(public solids = true) {}

  at(x: number, y: number, z: number, ry: number, fn: () => void) {
    const prev = this.frame.clone();
    this.frame.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
    fn();
    this.frame.copy(prev);
  }

  /** Heading of the current frame. */
  frame0() { return Math.atan2(this.frame.elements[8], this.frame.elements[10]); }

  private chunk(x: number, z: number) {
    const k = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, (c = { p: [], n: [], c: [], f: [], i: [] }));
    return c;
  }

  /** Flat polygon (3 or 4 points, counter-clockwise from outside). */
  face(pts: P3[], color: string | P3[], uv?: [number, number][], style = 0, m = this.frame) {
    const v = pts.map(p => new THREE.Vector3(...p).applyMatrix4(m));
    const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).normalize();
    const c = this.chunk(v[0].x, v[0].z), o = c.p.length / 3;
    const flat = typeof color === 'string' ? rgb(color) : null;
    v.forEach((q, k) => {
      c.p.push(q.x, q.y, q.z); c.n.push(n.x, n.y, n.z);
      const r = flat ?? (color as P3[])[k]; c.c.push(r[0], r[1], r[2]);
      c.f.push(uv ? uv[k][0] : 0, uv ? uv[k][1] : 0, style || (this.lit ? 3 : 0));
    });
    c.i.push(o, o + 1, o + 2); if (v.length > 3) c.i.push(o, o + 2, o + 3);
  }

  /** Box centred on x,z with its base at y. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, o: BoxOpt = {}) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ'));
    m.setPosition(x, y + h / 2, z).premultiply(this.frame);
    const X = w / 2, Y = h / 2, Z = d / 2, st = o.style ?? 0, cell = o.cell ?? (st === 2 ? 2.6 : 3.4);
    const base = rgb(color), low: P3 = h > 1.5 ? [base[0] * 0.78, base[1] * 0.78, base[2] * 0.8] : base;
    const side: P3[] = [low, low, base, base];
    const uw = Math.max(1, Math.round(w / cell)), ud = Math.max(1, Math.round(d / cell)), uh = Math.max(1, Math.round(h / 3.6));
    const uv = (u: number): [number, number][] => [[0, 0], [u, 0], [u, uh], [0, uh]];
    this.face([[-X, -Y, Z], [X, -Y, Z], [X, Y, Z], [-X, Y, Z]], side, uv(uw), st, m);
    this.face([[X, -Y, -Z], [-X, -Y, -Z], [-X, Y, -Z], [X, Y, -Z]], side, uv(uw), st, m);
    this.face([[X, -Y, Z], [X, -Y, -Z], [X, Y, -Z], [X, Y, Z]], side, uv(ud), st, m);
    this.face([[-X, -Y, -Z], [-X, -Y, Z], [-X, Y, Z], [-X, Y, -Z]], side, uv(ud), st, m);
    this.face([[-X, Y, Z], [X, Y, Z], [X, Y, -Z], [-X, Y, -Z]], o.roof ?? color, undefined, 0, m);
    if (h < 8) this.face([[-X, -Y, -Z], [X, -Y, -Z], [X, -Y, Z], [-X, -Y, Z]], color, undefined, 0, m);
    if (this.solids && o.solid !== false) solidBox(m, X, Y, Z);
  }

  /** Any three.js geometry, keeping its smooth normals. */
  geo(g: THREE.BufferGeometry, x: number, y: number, z: number, color: string, rot?: P3, scale?: P3) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))), new THREE.Vector3(...(scale ?? [1, 1, 1]))).premultiply(this.frame);
    const nm = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3();
    v.fromBufferAttribute(P, 0).applyMatrix4(m);
    const c = this.chunk(v.x, v.z), o = c.p.length / 3, r = rgb(color);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      c.p.push(v.x, v.y, v.z); c.n.push(n.x, n.y, n.z); c.c.push(...r); c.f.push(0, 0, this.lit ? 3 : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) c.i.push(o + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) c.i.push(o + i);
  }
  cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, color: string, seg = 14, solid = true) {
    this.geo(new THREE.CylinderGeometry(rt, rb, h, seg), x, y + h / 2, z, color);
    if (solid && this.solids) { const r = Math.max(rt, rb) * 0.8; const m = new THREE.Matrix4().setPosition(x, y + h / 2, z).premultiply(this.frame); solidBox(m, r, h / 2, r); }
  }

  /** Straight bar between two points. */
  bar(a: P3, b: P3, t: number, color: string) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q);
    this.geo(BAR, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, color, [e.x, e.y, e.z], [t, L, t]);
  }

  /** Gable roof: ridge runs along x when alongX, otherwise along z. */
  gable(w: number, d: number, h: number, x: number, y: number, z: number, color: string, alongX: boolean, over = 0.8, wall = '#e8d9bd') {
    this.at(x, y, z, alongX ? 0 : Math.PI / 2, () => {
      if (!alongX) [w, d] = [d, w];
      const X = w / 2 + over, Z = d / 2 + over, dr = (h * over) / (d / 2), t = 0.35;
      for (const s of [1, -1]) {
        const e: P3[] = [[-X * s, -dr, Z * s], [X * s, -dr, Z * s], [X * s, h, 0], [-X * s, h, 0]];
        const up = e.map(p => [p[0], p[1] + t, p[2]] as P3);
        this.face(up, color); this.face([e[3], e[2], e[1], e[0]], '#7a5b43');
        this.face([e[0], e[1], up[1], up[0]], '#6b4e3a');
        this.face([e[1], e[2], up[2], up[1]], '#6b4e3a'); this.face([e[3], e[0], up[0], up[3]], '#6b4e3a');
      }
      for (const s of [1, -1]) this.face([[(w / 2) * s, 0, (d / 2) * s], [(w / 2) * s, 0, (-d / 2) * s], [(w / 2) * s, h, 0]], wall);
      if (this.solids) {
        const L = Math.hypot(d / 2, h), a = Math.atan2(h, d / 2);
        for (const s of [1, -1]) solidBox(new THREE.Matrix4().makeRotationX(a * s).setPosition(0, h / 2, (d / 4) * s).premultiply(this.frame), w / 2, 0.15, L / 2);
      }
    });
  }

  /** Raw triangles as a walkable collider, in the current frame. */
  solidTris(tris: P3[]) {
    if (!this.solids) return;
    const v = new Float32Array(tris.length * 3), t = new THREE.Vector3();
    tris.forEach((p, i) => t.set(...p).applyMatrix4(this.frame).toArray(v, i * 3));
    solidMesh(v, Uint32Array.from({ length: tris.length }, (_, i) => i));
  }

  build(mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    for (const c of this.chunks.values()) {
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3));
      b.setAttribute('normal', new THREE.Float32BufferAttribute(c.n, 3));
      b.setAttribute('color', new THREE.Float32BufferAttribute(c.c, 3));
      b.setAttribute('fac', new THREE.Float32BufferAttribute(c.f, 3));
      b.setIndex(c.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(c.i, 1) : new THREE.Uint16BufferAttribute(c.i, 1));
      const m = new THREE.Mesh(b, mat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    this.chunks.clear();
    return g;
  }
}
const BAR = new THREE.BoxGeometry(1, 1, 1);
