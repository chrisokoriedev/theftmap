// Close-up surface texture: grey-scale detail multiplied over the painted colours, fading out with distance.
import * as THREE from 'three';
const blank = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; };
export const detail = { dGround: { value: blank() as THREE.Texture }, dBuilt: { value: blank() as THREE.Texture } };
export async function loadDetail(aniso: number) {
  const L = new THREE.TextureLoader(); const [a, b] = await Promise.all(['ground', 'built'].map(n => L.loadAsync(`/textures/${n}.jpg`))); for (const t of [a, b]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, aniso); } detail.dGround.value = a; detail.dBuilt.value = b;
}
/** Adds one channel of a detail map to any material whose mesh sits at the world origin. */
export function weather(m: THREE.Material, map: 'dGround' | 'dBuilt', ch: 'r' | 'g' | 'b', size: number, k = 0.8) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms[map] = detail[map]; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDet = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vDet; uniform sampler2D ${map};`).replace('#include <map_fragment>', `#include <map_fragment>
    { float q = 1.0 - smoothstep(25.0, 260.0, distance(vDet, cameraPosition)); float t = texture2D(${map}, vDet.xz/${size.toFixed(2)}).${ch}*1.2 + texture2D(${map}, vDet.zx/${(size * 5.3).toFixed(2)}).${ch}*0.8; diffuseColor.rgb *= mix(1.0, t, q*${k.toFixed(2)}); }`); };
  m.customProgramCacheKey = () => map + ch + size + k; return m;
}
