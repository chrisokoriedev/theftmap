// Photographed surface layers (Poly Haven, CC0), packed by the reference project as two 512x4096 sheets.
// Each sheet is split into an 8-layer data array texture: plaster, worn plaster, concrete, sheet, asphalt, paving, sand, grass.
import * as THREE from 'three';

export const LAYER = { plaster: 0, worn: 1, concrete: 2, sheet: 3, asphalt: 4, paving: 5, sand: 6, grass: 7 };
const N = 512, LAYERS = 8;

export type Surfaces = { color: THREE.DataArrayTexture; detail: THREE.DataArrayTexture };

/** Shared uniform names so every shader can read the same two samplers. */
export const surfaceUniforms: { tSurface: { value: THREE.Texture | null }; tDetail: { value: THREE.Texture | null } } = {
  tSurface: { value: null }, tDetail: { value: null },
};

function split(image: CanvasImageSource, srgb: boolean, anisotropy: number) {
  const canvas = document.createElement('canvas'); canvas.width = N; canvas.height = N * LAYERS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(image, 0, 0, N, N * LAYERS);
  const t = new THREE.DataArrayTexture(new Uint8Array(ctx.getImageData(0, 0, N, N * LAYERS).data.buffer), N, N, LAYERS);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
  return t;
}

export async function loadSurfaces(anisotropy = 4): Promise<Surfaces> {
  const L = new THREE.TextureLoader();
  const [c, d] = await Promise.all([L.loadAsync('/textures/surfaces-color.webp'), L.loadAsync('/textures/surfaces-detail.webp')]);
  const s = { color: split(c.image, true, anisotropy), detail: split(d.image, false, anisotropy) };
  surfaceUniforms.tSurface.value = s.color; surfaceUniforms.tDetail.value = s.detail;
  return s;
}

/** GLSL helpers for the surface layers. `photo` returns colour around 1.0; `relief` returns a tangent-space vector. */
export const SURFACE_GLSL = `precision highp sampler2DArray;
uniform sampler2DArray tSurface, tDetail;
vec3 photo(vec2 uv, float layer) { return texture(tSurface, vec3(uv, layer)).rgb / 0.35; }
vec3 relief(vec2 uv, float layer) { vec3 t = texture(tDetail, vec3(uv, layer)).rgb; return vec3(t.xy * 2.0 - 1.0, t.z); }
float sHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + 1.0), f.x), f.y); }
`;
