// Turns the traced outlines into land: distance fields -> heights -> mesh, painted ground and collider.
import { detail } from './detail';
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { RAPIER, world } from './physics';
import { SURFACE_GLSL, surfaceUniforms } from './surfaces';
import {
  map, S, wx, wz, toPx, toPy, GROUND, V2, FX0, FY0, FSTEP, FW, FH, CX, CY, Field, raster, distance, blur, shape, trace, smooth, roadLine,
  smoothstep, clamp, lerp, noise, fbm, rng,
} from './geo';

const CELL = 4; // px per terrain cell (6 m)
const GW = (FW * FSTEP) / CELL, GH = (FH * FSTEP) / CELL;
const heights = new Float32Array((GW + 1) * (GH + 1));

/** Metres to the coast (positive inland), metres to the nearest road edge, and soft masks. */
export let coast: Field, road: Field, desert: Field, marshy: Field;

export const PLOT_X = [[156, 216], [229, 289], [303, 365]], PLOT_Y = [[620, 708], [724, 831], [846, 952], [968, 1073], [1088, 1186]];

export function buildFields() {
  const land = raster(c => {
    for (const g of map.land) { shape(c, g); c.fill(); }
    for (const g of map.marsh) { shape(c, g); c.fill(); }
    c.globalCompositeOperation = 'destination-out';
    for (const e of map.marshHoles) { shape(c, { ellipse: e }); c.fill(); }
    for (const g of map.lakes) { shape(c, g); c.fill(); }
    c.globalCompositeOperation = 'source-over';
    for (const e of map.islets) { shape(c, { ellipse: e }); c.fill(); }
  });
  const inside = distance(i => land[i] < 128), outside = distance(i => land[i] >= 128);
  for (let i = 0; i < inside.length; i++) inside[i] -= outside[i];
  coast = new Field(blur(inside, 1, 1));

  const strokeRoads = (c: CanvasRenderingContext2D) => {
    for (const r of [...map.roads, ...map.tracks]) { const l = roadLine(r); trace(c, l.pts, l.closed); c.lineWidth = r.w / S; c.stroke(); }
    for (const b of map.bridges) { trace(c, smooth(b.pts, false), false); c.lineWidth = b.w / S; c.stroke(); }
  };
  const roads = raster(strokeRoads);
  road = new Field(distance(i => roads[i] >= 128));

  const flat = raster(c => {
    strokeRoads(c);
    for (const id of ['lagos-island', 'port-island', 'refinery']) { shape(c, map.land.find((l: any) => l.id === id)); c.fill(); }
    for (const p of map.paved) { trace(c, p.pts, true); c.fill(); }
    c.fillRect(143, 600, 302, 592);
    c.fillRect(862, 1150, 160, 108);
    const lake = map.lakes.find((l: any) => l.id === 'resort'); shape(c, lake); c.lineWidth = 90; c.stroke();
    for (const [x, y, r] of [[903, 733, 184], [750, 292, 126], [1335, 730, 66], [1402, 768, 44], [1442, 790, 30], [712, 625, 48]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  });
  const flatDist = new Field(distance(i => flat[i] >= 128));

  const soft = (draw: (c: CanvasRenderingContext2D) => void, r: number) => {
    const m = raster(draw), f = new Float32Array(m.length);
    for (let i = 0; i < f.length; i++) f[i] = m[i] / 255;
    return new Field(blur(f, r, 2));
  };
  desert = soft(c => { for (const p of map.sand) { shape(c, { pts: p }); c.fill(); } }, 12);
  marshy = soft(c => { for (const g of map.marsh) { shape(c, g); c.fill(); } }, 2);

  for (let j = 0; j <= GH; j++) for (let i = 0; i <= GW; i++) {
    const px = FX0 + i * CELL, py = FY0 + j * CELL, d = coast.sample(px, py);
    let h: number;
    if (d < 0) { const t = 1 - clamp(-d / 34, 0, 1); h = -7 * (1 - t * t); }
    else {
      const m = marshy.sample(px, py), t = 1 - clamp(d / 14, 0, 1);
      h = lerp(GROUND, 1.5, m) * (1 - t * t);
      const free = smoothstep(4, 60, flatDist.sample(px, py)) * smoothstep(12, 60, d) * (1 - m);
      const ds = desert.sample(px, py);
      if (free > 0) {
        const grass = fbm(px * 0.011, py * 0.011, 3) * 9;
        const w = noise(px * 0.008, py * 0.008) * 5, r = 1 - Math.abs(2 * noise(px * 0.011 + w, py * 0.02 + w * 0.4) - 1);
        h += free * lerp(grass, r * r * 17 + grass * 0.4, ds);
      }
      for (const k of map.hills) {
        const dx = px - k.at[0], dy = py - k.at[1], q = Math.hypot(dx, dy) / k.r;
        if (q < 1.25) {
          const a = Math.atan2(dy, dx), ridge = 1 - Math.abs(2 * noise(Math.cos(a) * 2.6 + 9 + q, Math.sin(a) * 2.6 + 5) - 1);
          const p = clamp(1 - q * (1.14 - 0.3 * ridge), 0, 1);
          const e = Math.pow(p, 1.25) * k.h * (0.8 + 0.4 * fbm(px * 0.035, py * 0.035, 4));
          h += e * smoothstep(0, 40, d) * smoothstep(0, 40, flatDist.sample(px, py));
        }
      }
      const rd = road.sample(px, py);
      if (d > -2) h = lerp(GROUND, h, smoothstep(3, 14, rd));
    }
    heights[j * (GW + 1) + i] = h;
  }
}

/** Ground height at a world position, matching the drawn triangles. */
export function heightAt(x: number, z: number) {
  const u = clamp((toPx(x) - FX0) / CELL, 0, GW - 0.001), v = clamp((toPy(z) - FY0) / CELL, 0, GH - 0.001);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * (GW + 1) + i;
  const h00 = heights[k], h10 = heights[k + 1], h01 = heights[k + GW + 1], h11 = heights[k + GW + 2];
  return a + b < 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
}

export function terrainCollider() {
  const h = new Float32Array(heights.length);
  for (let j = 0; j <= GH; j++) for (let i = 0; i <= GW; i++) h[i * (GH + 1) + j] = heights[j * (GW + 1) + i];
  const W = GW * CELL * S, H = GH * CELL * S;
  world.createCollider(RAPIER.ColliderDesc.heightfield(GH, GW, h, { x: W, y: 1, z: H }).setTranslation(wx(FX0) + W / 2, 0, wz(FY0) + H / 2).setFriction(1));
}

// ---------------------------------------------------------------- painted ground

export const PAINT = 2; // paint pixels per picture pixel
export function paintGround(): HTMLCanvasElement {
  const W = FW * FSTEP, H = FH * FSTEP, cv = document.createElement('canvas');
  cv.width = W * PAINT; cv.height = H * PAINT;
  const c = cv.getContext('2d')!, R = rng(4);
  c.setTransform(PAINT, 0, 0, PAINT, -FX0 * PAINT, -FY0 * PAINT);
  c.lineJoin = c.lineCap = 'round';
  c.fillStyle = '#e8cd98'; c.fillRect(FX0, FY0, W, H);
  const soft = (b: number, f: () => void) => { c.save(); c.filter = `blur(${b * PAINT}px)`; f(); c.restore(); };

  soft(2.5, () => { c.fillStyle = '#a0b25e'; for (const g of map.land) { shape(c, g); c.fill(); c.strokeStyle = '#e8cd98'; c.lineWidth = 11; c.stroke(); } });
  // Broad light and dark patches so open grass is not one flat colour.
  soft(16, () => {
    for (let i = 0; i < 420; i++) {
      const x = R() * 1500, y = R() * 2000;
      if (coast.sample(x, y) < 25) continue;
      c.fillStyle = R() < 0.5 ? 'rgba(184,198,108,.36)' : 'rgba(116,148,76,.36)';
      c.beginPath(); c.ellipse(x, y, 20 + R() * 45, 14 + R() * 26, R() * 3, 0, 7); c.fill();
    }
  });
  soft(18, () => { c.fillStyle = '#f1cd96'; for (const p of map.sand) { shape(c, { pts: p }); c.fill(); } });
  soft(7, () => { c.fillStyle = 'rgba(70,98,46,.78)'; for (const f of map.forests) { shape(c, f); c.fill(); } });
  for (const g of map.marsh) { shape(c, g); c.fillStyle = '#718a50'; c.fill(); c.strokeStyle = '#526f3c'; c.lineWidth = 5; c.stroke(); }
  for (const e of map.islets) { shape(c, { ellipse: e }); c.fillStyle = '#9cb05a'; c.fill(); c.strokeStyle = '#e8cd98'; c.lineWidth = 5; c.stroke(); }
  for (const g of map.lakes) { soft(2, () => { shape(c, g); c.strokeStyle = g.id === 'oasis' ? '#7fa648' : '#cdb780'; c.lineWidth = 9; c.stroke(); }); }

  // City paving.
  soft(1.5, () => {
    c.fillStyle = '#99ad58'; c.beginPath(); c.arc(903, 733, 158, 0, 7); c.fill();
    c.fillStyle = '#a3b761'; c.beginPath(); c.arc(893, 730, 70, 0, 7); c.fill();
    c.fillStyle = '#dccba4'; c.beginPath(); c.arc(893, 730, 46, 0, 7); c.fill();
    c.fillStyle = '#d9b98c'; trace(c, smooth([[455, 1752], [500, 1745], [540, 1772], [590, 1790], [628, 1806], [618, 1822], [560, 1806], [500, 1784], [468, 1800], [452, 1790]] as V2[], true), true); c.fill();
    c.fillStyle = 'rgba(152,166,88,.8)';
    trace(c, smooth([[430, 1590], [505, 1520], [560, 1545], [625, 1545], [740, 1560], [815, 1625], [845, 1690], [830, 1745], [790, 1720], [720, 1690], [660, 1680], [640, 1760], [665, 1850], [610, 1862], [520, 1800], [480, 1730], [410, 1672], [330, 1660], [300, 1655], [360, 1625]] as V2[], true), true); c.fill();
  });

  // Village plots, gardens and lanes.
  soft(1, () => { c.fillStyle = '#dcb983'; c.fillRect(145, 604, 236, 586); });
  for (const [x0, x1] of PLOT_X) for (const [y0, y1] of PLOT_Y) { c.fillStyle = R() < 0.5 ? '#96ab55' : '#a2b660'; c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, 4); c.fill(); }
  for (const [x, y, w, h] of map.gardens) {
    c.fillStyle = '#7c5a3a'; c.fillRect(x - w / 2, y - h / 2, w, h);
    c.fillStyle = '#5f8f36'; for (let k = y - h / 2 + 2; k < y + h / 2 - 1; k += 4.5) c.fillRect(x - w / 2 + 1.5, k, w - 3, 2);
  }
  for (const [x, y] of map.village) { c.fillStyle = '#d8b480'; c.fillRect(x - 2.5, y + 5, 5, 46); }

  for (const p of map.paved) { trace(c, p.pts, true); c.fillStyle = p.color; c.fill(); c.fillStyle = 'rgba(255,232,216,.24)'; c.fill(); c.strokeStyle = 'rgba(80,70,66,.35)'; c.lineWidth = 1.2; c.stroke(); }
  trace(c, [[1388, 1752], [1428, 1772], [1414, 1782], [1392, 1770]], true); c.fillStyle = '#bcaea5'; c.fill(); // apron to the slipway
  c.strokeStyle = 'rgba(90,80,76,.22)'; c.lineWidth = 0.4;
  for (let x = 890; x < 1236; x += 12) { c.beginPath(); c.moveTo(x, 1006); c.lineTo(x, 1221); c.stroke(); }
  for (let y = 1012; y < 1221; y += 12) { c.beginPath(); c.moveTo(882, y); c.lineTo(1236, y); c.stroke(); }
  c.strokeStyle = '#d9a04a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(910, 1046); c.lineTo(1196, 1046); c.stroke();

  for (const r of map.tracks) { const l = roadLine(r); trace(c, l.pts, l.closed); c.strokeStyle = '#c79f69'; c.lineWidth = r.w / S + 1.2; c.stroke(); c.strokeStyle = '#ddb985'; c.lineWidth = r.w / S; c.stroke(); }
  for (const r of map.roads) { const l = roadLine(r); trace(c, l.pts, l.closed); c.strokeStyle = '#d6bd8c'; c.lineWidth = r.w / S + 4; c.stroke(); }
  for (const r of map.roads) { const l = roadLine(r); trace(c, l.pts, l.closed); c.strokeStyle = '#776d69'; c.lineWidth = r.w / S; c.stroke(); }
  return cv;
}

export function terrainMesh(paint: HTMLCanvasElement, maxAniso: number): THREE.Group {
  const tex = new THREE.CanvasTexture(paint);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso; tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.97, metalness: 0, envMapIntensity: 0.3 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, detail, surfaceUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vWN = normal;');
    s.fragmentShader = SURFACE_GLSL + s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec3 vWN; uniform sampler2D dGround;
      float gh(vec2 p){ p = fract(p*vec2(123.34,345.45)); p += dot(p,p+34.345); return fract(p.x*p.y); }
      float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 wn = normalize(vWN);
      float near_ = 1.0 - smoothstep(60.0, 420.0, distance(vW, cameraPosition));
      float g = gn(vW.xz*0.35)*0.5 + gn(vW.xz*2.1)*0.3 + gn(vW.xz*7.0)*0.2;
      diffuseColor.rgb *= mix(1.0, 0.78 + 0.44*g, 0.35 + 0.65*near_);
      { float cl = 1.0 - smoothstep(18.0, 240.0, distance(vW, cameraPosition)); float gr = smoothstep(0.0, 0.05, diffuseColor.g - diffuseColor.r); vec3 da = texture2D(dGround, vW.xz/3.4).rgb, db = texture2D(dGround, vW.zx/19.0).rgb; float dt = mix(da.g*1.25 + db.g*0.75, da.r*1.15 + db.r*0.85, gr); diffuseColor.rgb *= mix(1.0, dt, cl*0.85); }
      // Photographed grass, sand and paving close up, picked from the painted colour.
      {
        float nearP = 1.0 - smoothstep(60.0, 460.0, distance(vW, cameraPosition));
        float midP = 1.0 - smoothstep(420.0, 1500.0, distance(vW, cameraPosition));
        float grn = smoothstep(0.015, 0.09, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.92);
        float warmP = smoothstep(0.02, 0.12, diffuseColor.r - diffuseColor.b) * (1.0 - grn);
        float satP = (max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) / max(diffuseColor.g, 0.05);
        float pavP = (1.0 - smoothstep(0.12, 0.32, satP)) * (1.0 - smoothstep(0.0, 0.08, grn));
        vec3 phG = photo(vW.xz * 0.21, 7.0);
        vec3 phS = photo(vW.zx * 0.17 + 3.0, 6.0);
        vec3 phP = photo(vW.xz * 0.30, 5.0);
        vec3 phM = mix(mix(phS, phG, grn), phP, clamp(pavP, 0.0, 1.0));
        phM = mix(vec3(1.0), phM, 0.55 + 0.45 * grn + 0.25 * warmP);
        diffuseColor.rgb *= mix(vec3(1.0), phM, clamp(0.88 * max(nearP, midP * 0.55), 0.0, 1.0));
      }
      // Bare rock on steep high ground, snow on the peaks.
      float hi = smoothstep(14.0, 34.0, vW.y + 10.0*gn(vW.xz*0.06));
      float steep = 1.0 - smoothstep(0.72, 0.93, wn.y);
      float strata = gn(vec2(vW.y*0.16 + gn(vW.xz*0.05)*3.0, (vW.x+vW.z)*0.02));
      vec3 rock = mix(vec3(0.26,0.17,0.115), vec3(0.56,0.40,0.28), strata*0.6 + 0.4*gn(vW.xz*0.3));
      bool south = vW.z > 0.0; if (south) rock = mix(rock, vec3(dot(rock, vec3(.33))), 0.55);
      float peak = vW.x < -500.0 ? 1.0 : 0.0;
      diffuseColor.rgb = mix(diffuseColor.rgb, rock, clamp(hi*(0.35+steep)*1.3, 0.0, 1.0) * peak);
      float snow = smoothstep(0.0, 7.0, vW.y - (south ? 84.0 : 98.0) + 14.0*(gn(vW.xz*0.12)-0.5)) * smoothstep(0.35, 0.6, wn.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93,0.95,0.98), snow*peak);
      diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(-0.8, 0.9, vW.y));`);
  };

  const group = new THREE.Group(), N = 40, V = GW + 1;
  for (let cj = 0; cj < GH; cj += N) for (let ci = 0; ci < GW; ci += N) {
    const nx = Math.min(N, GW - ci), nz = Math.min(N, GH - cj);
    let top = -99;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) top = Math.max(top, heights[(cj + j) * V + ci + i]);
    if (top < -6.9) continue; // open sea: the water plane covers it
    const p = new Float32Array((nx + 1) * (nz + 1) * 3), n = new Float32Array(p.length), uv = new Float32Array((nx + 1) * (nz + 1) * 2), idx: number[] = [];
    let k = 0;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k++) {
      const gi = ci + i, gj = cj + j, at = (a: number, b: number) => heights[clamp(b, 0, GH) * V + clamp(a, 0, GW)];
      p[k * 3] = wx(FX0 + gi * CELL); p[k * 3 + 1] = at(gi, gj); p[k * 3 + 2] = wz(FY0 + gj * CELL);
      const dx = at(gi - 1, gj) - at(gi + 1, gj), dz = at(gi, gj - 1) - at(gi, gj + 1), dy = 2 * CELL * S, L = Math.hypot(dx, dy, dz);
      n[k * 3] = dx / L; n[k * 3 + 1] = dy / L; n[k * 3 + 2] = dz / L;
      uv[k * 2] = gi / GW; uv[k * 2 + 1] = 1 - gj / GH;
      if (i < nx && j < nz) { const a = k, b = k + 1, d = k + nx + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = top > 20;
    group.add(m);
  }
  return group;
}

// ---------------------------------------------------------------- water

export const waterTime = { value: 0 };
/** Real-time reflective sea: the three.js Water mirror, tinted by shore distance so shallow water turns turquoise with foam. */
export function waterMesh(sunDir: THREE.Vector3): THREE.Mesh {
  // Distance to shore packed into a texture drives depth colour and foam.
  const d = new Uint8Array(FW * FH);
  for (let i = 0; i < d.length; i++) d[i] = clamp(-coast.d[i] * 2 + 20, 0, 255);
  const tex = new THREE.DataTexture(d, FW, FH, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  const normals = new THREE.TextureLoader().load('/textures/waternormals.jpg');
  normals.wrapS = normals.wrapT = THREE.RepeatWrapping; normals.anisotropy = 8;
  const water = new Water(new THREE.PlaneGeometry(24000, 24000, 24, 24), {
    textureWidth: 512, textureHeight: 512, waterNormals: normals, sunDirection: sunDir.clone(),
    sunColor: 0xfff0d2, waterColor: 0x0e5f70, distortionScale: 3.4, fog: true, alpha: 1.0,
  });
  water.rotation.x = -Math.PI / 2; water.position.y = 0; water.renderOrder = 1; water.name = 'Sea';
  const m = water.material as THREE.ShaderMaterial;
  m.depthWrite = false; m.uniforms.size.value = 2.4; m.uniforms.time = waterTime;
  Object.assign(m.uniforms, {
    shore: { value: tex }, uMapS: { value: S }, uMapO: { value: new THREE.Vector2(CX - FX0, CY - FY0) }, uMapD: { value: new THREE.Vector2(FW * FSTEP, FH * FSTEP) },
  });
  const swap = (a: string, b: string) => { if (!m.fragmentShader.includes(a)) console.warn('Water shader changed:', a); else m.fragmentShader = m.fragmentShader.replace(a, b); };
  swap('uniform vec3 waterColor;', 'uniform vec3 waterColor;\nuniform sampler2D shore; uniform float uMapS; uniform vec2 uMapO; uniform vec2 uMapD;');
  swap('void main() {', `
  float wh(vec2 p){ p = fract(p*vec2(123.34,345.45)); p += dot(p,p+34.345); return fract(p.x*p.y); }
  float wn2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); }
  void main() {`);
  swap('float reflectance = 0.02 + 0.98 * ( oneMinusTheta2 * oneMinusTheta2 * oneMinusTheta );', 'float reflectance = 0.05 + 0.95 * ( oneMinusTheta2 * oneMinusTheta2 * oneMinusTheta );');
  swap('vec4 noise = getNoise( worldPosition.xz * size );', `vec4 noise = getNoise( worldPosition.xz * size );
      vec2 wq = worldPosition.xz;
      vec2 suv = (wq / uMapS + uMapO) / uMapD;
      float inMap = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
      float shoreDist = mix(140.0, (texture2D(shore, clamp(suv, 0.0, 1.0)).r * 255.0 - 20.0) * 0.5, inMap);`);
  swap('vec3 albedo = mix( ( diffuseLight * 0.3 + scatter ) * shadowMask, reflectionSample + specularLight * shadowMask, reflectance );', `vec3 albedo = mix( ( diffuseLight * 0.06 + scatter * 1.6 ) * shadowMask, min(reflectionSample, vec3(3.0)) + specularLight * shadowMask * 0.7, reflectance );
      float shoal = 1.0 - smoothstep(2.0, 46.0, shoreDist);
      float wob = wn2(wq * 0.045 + vec2(time * 0.06, -time * 0.04)) * 7.0;
      float foamBand = smoothstep(2.4, 0.0, abs(shoreDist + wob - 5.5 - 2.0 * sin(time * 0.8 + wq.x * 0.02))) * (1.0 - smoothstep(12.0, 34.0, shoreDist));
      float foamEdge = 1.0 - smoothstep(0.0, 3.2, shoreDist);
      float lace = wn2(wq * 0.19 + vec2(time * 0.16, -time * 0.11)) * 0.6 + wn2(wq * 0.55 + time * 0.21) * 0.4;
      float foam = clamp((foamBand * (0.3 + 0.7 * lace) + foamEdge) * (1.0 - smoothstep(90.0, 700.0, distance(cameraPosition, worldPosition.xyz))), 0.0, 1.0);
      vec3 tide = mix(vec3(0.10, 0.44, 0.46), vec3(0.028, 0.19, 0.34), smoothstep(4.0, 70.0, shoreDist));
      albedo = mix(albedo, tide + albedo * 0.45, shoal * 0.62);
      vec3 outgoingLight = mix(albedo, vec3(0.88, 0.95, 0.95), foam * 0.78);`);
  // Render the mirror pass only when the view has moved: big saving with shadows and post effects on.
  const reflect = water.onBeforeRender.bind(water) as (...a: any[]) => void;
  let lastT = -1e9; const lastP = new THREE.Vector3(1e9, 0, 0), lastQ = new THREE.Quaternion();
  (water as any).onBeforeRender = function (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, ...rest: any[]) {
    const now = performance.now();
    if (now - lastT < 90 && lastP.distanceToSquared(camera.position) < 12 && lastQ.angleTo(camera.quaternion) < 0.025 && !renderer.shadowMap.needsUpdate) return;
    reflect(renderer, scene, camera as any, ...rest);
    lastP.copy(camera.position); lastQ.copy(camera.quaternion); lastT = now;
  };
  return water;
}
