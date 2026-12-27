// Blades of grass around the camera only, placed where the ground is painted green.
import * as THREE from 'three';
import { toPx, toPy, FX0, FY0 } from './geo';
import { heightAt, PAINT } from './terrain';
import { footprints } from './buildings';

const N = 5200, REACH = 46, CELL = 1.15;
export class Meadow {
  mesh: THREE.InstancedMesh; private mask: Uint8Array; private w: number; private h: number; private at = new THREE.Vector2(1e9, 1e9); time = { value: 0 }; private eye = { value: new THREE.Vector3() };
  constructor(paint: HTMLCanvasElement) {
    this.w = Math.round(paint.width / PAINT); this.h = Math.round(paint.height / PAINT); const cv = document.createElement('canvas'); cv.width = this.w; cv.height = this.h; const c = cv.getContext('2d', { willReadFrequently: true })!; c.drawImage(paint, 0, 0, this.w, this.h); const d = c.getImageData(0, 0, this.w, this.h).data; this.mask = new Uint8Array(this.w * this.h);
    for (let i = 0; i < this.mask.length; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; this.mask[i] = g > r * 1.015 && g > b * 1.25 ? Math.max(1, Math.min(255, g)) : 0; }
    for (const [x, y, r] of footprints) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j < r * r * 0.55) { const a = Math.round(x + i - FX0), b = Math.round(y + j - FY0); if (a >= 0 && b >= 0 && a < this.w && b < this.h) this.mask[b * this.w + a] = 0; }
    const pos: number[] = [], nor: number[] = [], idx: number[] = []; for (let i = 0; i < 11; i++) { const a = i * 2.399, r = 0.08 + 0.055 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.17 + (i % 4) * 0.07, w = 0.021, lx = Math.cos(a) * 0.13, lz = Math.sin(a) * 0.13, sx = Math.sin(a * 1.7) * w, sz = Math.cos(a * 1.7) * w, o = pos.length / 3; pos.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + lx, h, z + lz); for (let q = 0; q < 3; q++) nor.push(0, 1, 0); idx.push(o, o + 1, o + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.gT = this.time; s.uniforms.gE = this.eye; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float gT; uniform vec3 gE; varying float vH;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 o = instanceMatrix[3].xyz; float e = distance(o, gE), f = 1.0 - smoothstep(${(REACH * 0.6).toFixed(1)}, ${REACH.toFixed(1)}, e); vH = position.y*2.4; transformed.y *= f; transformed.x += position.y*(sin(gT*1.9 + o.x*0.4 + o.z*0.3)*0.22 + sin(gT*4.3 + o.x)*0.06); if (f <= 0.01) transformed *= 0.0; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.7 + 0.75*vH;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); }; // both sides of a blade catch the light };
    this.mesh = new THREE.InstancedMesh(g, m, N); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.count = 0; this.mesh.setColorAt(0, new THREE.Color());
  }
  green(x: number, z: number) { const a = Math.round(toPx(x) - FX0), b = Math.round(toPy(z) - FY0); return a < 0 || b < 0 || a >= this.w || b >= this.h ? 0 : this.mask[b * this.w + a]; }
  update(eye: THREE.Vector3, time: number) {
    this.time.value = time; this.eye.value.copy(eye); const high = eye.y - heightAt(eye.x, eye.z) > 30; this.mesh.visible = !high; if (high || Math.hypot(eye.x - this.at.x, eye.z - this.at.y) < 5) return; this.at.set(eye.x, eye.z); let n = 0; const M = new THREE.Matrix4(), c = new THREE.Color(), q = Math.ceil(REACH / CELL), ci = Math.round(eye.x / CELL), cj = Math.round(eye.z / CELL), P = new THREE.Vector3(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), Sc = new THREE.Vector3();
    for (let j = -q; j <= q && n < N; j++) for (let i = -q; i <= q && n < N; i++) { if (i * i + j * j > q * q) continue; const a = ci + i, b = cj + j, h1 = frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453), h2 = frac(Math.sin(a * 269.5 + b * 183.3) * 43758.5453), x = (a + h1 * 0.9) * CELL, z = (b + h2 * 0.9) * CELL, v = this.green(x, z); if (!v) continue; const reed = v < 147 && v > 124, s = (0.7 + frac(h1 * 57.3) * 0.75) * (reed ? 2.7 : 1); M.compose(P.set(x, heightAt(x, z) - 0.02, z), Q.setFromAxisAngle(U, h2 * 6.283), Sc.set(s * 1.25, s, s * 1.25)); this.mesh.setMatrixAt(n, M); this.mesh.setColorAt(n, reed ? c.setRGB(0.2 + h2 * 0.12, 0.31 + h1 * 0.1, 0.09) : c.setRGB(0.36 + h2 * 0.14, 0.47 + h1 * 0.12, 0.13)); n++; }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
const frac = (v: number) => v - Math.floor(v);
