// The places people will fly straight to.
import * as THREE from 'three';
import { map, S, wx, wz, GROUND, rng, noise, fbm, smoothstep } from './geo';
import { heightAt } from './terrain';
import { solidMesh, solidBox, collect } from './physics';
import { site, Theme } from './sites';
import { Kit } from './kit';
import { house } from './buildings';
import { grounds, fixture } from '../play/match';
import { link } from './links';

type P3 = [number, number, number];

export function zumaRock(): THREE.Mesh {
  const seg = 220, rings = 72, pos: number[] = [], idx: number[] = [], H = 160;
  const cx = wx(750), cz = wz(292), RX = 108 * S, RZ = 90 * S;
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) {
    const t = (i / rings) * Math.PI / 2, a = ((j % seg) / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), up = Math.pow(Math.sin(t), 0.78);
    const bulge = 1 + 0.26 * (fbm(ca * 1.7 + 5 + up * 0.5, sa * 1.7 + 5, 3) - 0.5) * 2, wall = smoothstep(0.03, 0.3, up) * (1 - smoothstep(0.82, 1, up));
    const crag = (fbm(ca * 6 + 20, sa * 6 + 20 + up * 2.2, 3) - 0.5) * 0.11 + (noise(ca * 19 + 40, sa * 19 + 40 + up * 0.8) - 0.5) * 0.045;
    const r = Math.pow(Math.cos(t), 0.5) * bulge * (1 + wall * crag) * (1.1 - 0.12 * up), x = ca * r * RX, z = sa * r * RZ;
    pos.push(cx + x, GROUND - 3 + H * up * (0.9 + 0.2 * fbm(x * 0.009 + 7, z * 0.009 + 3, 3)) + x * 0.045 * up, cz + z);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, d = a + seg + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  solidMesh(new Float32Array(pos), new Uint32Array(idx));
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN2;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvP = position - vec3(${cx.toFixed(1)}, 0., ${cz.toFixed(1)}); vN2 = normal;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; varying vec3 vN2;
      float zh(vec2 p){ p = fract(p*vec2(123.34,345.45)); p += dot(p,p+34.345); return fract(p.x*p.y); }
      float zn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(zh(i),zh(i+vec2(1,0)),f.x),mix(zh(i+vec2(0,1)),zh(i+vec2(1,1)),f.x),f.y); }
      float blob(vec2 p, vec2 c, vec2 r){ vec2 q=(p-c)/r; return exp(-dot(q,q)*1.7); }`)
      .replace('#include <color_fragment>', `
      float an = atan(vP.z*1.2, vP.x), arc = an*150.0;
      float streak = zn(vec2(arc*0.085, vP.y*0.006))*0.55 + zn(vec2(arc*0.3, vP.y*0.018))*0.3 + zn(vec2(arc*1.1, vP.y*0.09))*0.15;
      float grain = zn(vP.xz*0.5 + vP.y*0.4)*0.5 + zn(vP.xy*1.7)*0.5;
      vec3 c = mix(vec3(0.115,0.088,0.072), vec3(0.30,0.235,0.185), smoothstep(0.3, 0.62, streak));
      c = mix(c, vec3(0.50,0.41,0.33), smoothstep(0.6, 0.82, streak)*0.7);
      // The pale "face" that looks south over the road to the city.
      vec2 fp = vec2(an - 1.15, vP.y/150.0);
      c = mix(c, vec3(0.44,0.36,0.29), blob(fp, vec2(0.,.50), vec2(.30,.30))*0.62);
      float feat = blob(fp, vec2(-.115,.60), vec2(.055,.036)) + blob(fp, vec2(.115,.605), vec2(.055,.036)) + blob(fp, vec2(.01,.355), vec2(.115,.022)) + blob(fp, vec2(.02,.47), vec2(.028,.05))*0.55;
      c = mix(c, vec3(0.085,0.065,0.055), clamp(feat,0.,1.)*0.85);
      c *= 0.78 + 0.44*grain;
      c = mix(c, mix(vec3(0.20,0.26,0.07), vec3(0.31,0.36,0.12), grain), smoothstep(0.72, 0.93, normalize(vN2).y)*smoothstep(80.,120.,vP.y));
      diffuseColor.rgb = c;`);
  };
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
  return m;
}

function pyramid(k: Kit, x: number, y: number, base: number) {
  const n = Math.round(base / 5), h = base * 0.62, R = rng(x);
  k.at(wx(x), GROUND, wz(y), 0.12, () => {
    for (let i = 0; i < n; i++) { const w = base * (1 - i / n), v = 0.94 + R() * 0.1, c = '#' + new THREE.Color('#d6b078').multiplyScalar(v).getHexString(); k.box(w, h / n + 0.02, w, 0, (h / n) * i, 0, c, { solid: false }); }
    const b = base / 2, q: P3[] = [[-b, 0, b], [b, 0, b], [b, 0, -b], [-b, 0, -b]], t: P3 = [0, h, 0];
    k.solidTris(q.flatMap((p, i) => [p, q[(i + 1) % 4], t]));
    k.box(4, 5, 2, 0, 0, b - 1, '#7a5f3c', { solid: false });
  });
}

export function goldenDome(k: Kit): THREE.Group {
  const g = new THREE.Group(), x = wx(893), z = wz(730), wall = '#ecd9b6', trim = '#cfae7a';
  const gold = new THREE.MeshPhongMaterial({ color: '#e0a21e', specular: '#ffe9a8', shininess: 60, emissive: '#5a3500', emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const dome = (r: number, dx: number, y: number, dz: number, sy = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, sy, 1), gold); m.position.set(x + dx, GROUND + y, z + dz); m.castShadow = true; g.add(m); };
  k.at(x, GROUND, z, 0, () => {
    const ring = (half: number, hole: number, h: number, y: number, c: string) => { const sh = new THREE.Shape([[-half, -half], [half, -half], [half, half], [-half, half]].map(p => new THREE.Vector2(...p))); sh.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true)); k.geo(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 20 }), 0, y + h, 0, c, [Math.PI / 2, 0, 0]); };
    const wallBox = (w: number, h: number, d: number, x: number, y: number, z: number) => solidBox(new THREE.Matrix4().setPosition(x, y + h / 2, z).premultiply(k.frame), w / 2, h / 2, d / 2);
    k.box(92, 1.2, 92, 0, 0, 0, '#dfcfae'); ring(33, 18.6, 1.4, 17.4, trim); ring(23, 18.6, 6, 18.8, wall);
    const arch = new THREE.Shape([[-10, 0], [10, 0], [10, 21], [-10, 21]].map(p => new THREE.Vector2(...p))), gap = new THREE.Path(); gap.moveTo(4.5, 0); gap.lineTo(4.5, 11); gap.absarc(0, 11, 4.5, 0, Math.PI, false); gap.lineTo(-4.5, 0); arch.holes.push(gap); const portal = new THREE.ExtrudeGeometry(arch, { depth: 5.4, bevelEnabled: false, curveSegments: 14 });
    for (const [dx, dz, ry] of [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]]) k.at(dx * 31, 0, dz * 31, ry, () => {
      for (const i of [0, 1]) k.box(26, 0.8 - i * 0.4, 1.3, 0, 0, 15.6 + i * 1.3, '#cbb891'); // steps up to the terrace
      k.geo(portal, 0, 1.2, -1.6, wall); for (const s of [-1, 1]) wallBox(5.5, 21, 5.4, s * 7.25, 1.2, 1.1); wallBox(9, 6, 5.4, 0, 16.2, 1.1); k.box(21.5, 1.4, 6, 0, 22.2, 1.1, trim, { solid: false });
      for (const s of [-1, 1]) { k.box(21, 16.4, 2, s * 20.5, 1.2, -1, wall); k.box(0.7, 12, 0.7, s * 5.2, 1.2, 4, trim, { solid: false }); for (const i of [0, 1]) { k.box(3.6, 8.5, 0.3, s * (16 + i * 7.5), 5.2, 0.1, '#5b3f2b', { solid: false }); k.geo(new THREE.CylinderGeometry(1.8, 1.8, 0.3, 16), s * (16 + i * 7.5), 13.7, 0.1, '#5b3f2b', [Math.PI / 2, 0, 0]); } }
      k.lit = true; for (const s of [-1, 1]) { k.box(20, 1.2, 0.2, s * 20, 1.2, -2.05, '#8c5a3a', { solid: false }); k.box(20, 0.5, 0.3, s * 20, 14.5, -2.05, '#e0a21e', { solid: false }); for (const i of [0, 1]) { k.box(3.2, 8, 0.12, s * (14 + i * 7), 4.4, -2.06, i ? '#2f7f8a' : '#c26a3a', { solid: false }); k.geo(new THREE.CylinderGeometry(1.6, 1.6, 0.12, 16), s * (14 + i * 7), 12.4, -2.06, i ? '#2f7f8a' : '#c26a3a', [Math.PI / 2, 0, 0]); k.box(2.4, 7, 0.14, s * (14 + i * 7), 4.9, -2.1, '#f4e6c2', { solid: false }); } } k.lit = false;
    });
    k.lit = true; // the hall
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const x = -28 + i * 3.5, z = -28 + j * 3.5, y = 1.23; k.face([[x, y, z + 3.5], [x + 3.5, y, z + 3.5], [x + 3.5, y, z], [x, y, z]], (i + j) % 2 ? '#f1e6d0' : '#cda982'); }
    for (const [r, c, y] of [[9, '#7c3f2b', 1.25], [8.2, '#f0d9a0', 1.26], [6.2, '#2f7f8a', 1.27], [3.4, '#e0a21e', 1.28]] as [number, string, number][]) k.geo(new THREE.CircleGeometry(r, 40), 0, y, 0, c, [-Math.PI / 2, 0, 0]);
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * Math.PI * 2, x = Math.sin(a) * 20.6, z = Math.cos(a) * 20.6; k.cyl(0.85, 1, 15, x, 1.9, z, '#f4ead6', 16); k.box(2.6, 0.7, 2.6, x, 1.2, z, '#c9a46c', { ry: a }); k.box(2.7, 0.9, 2.7, x, 16.5, z, '#e0a21e', { ry: a, solid: false }); }
    k.face([[-31, 17.38, -31], [31, 17.38, -31], [31, 17.38, -18.6], [-31, 17.38, -18.6]], '#ead9b8'); k.face([[-31, 17.38, 18.6], [31, 17.38, 18.6], [31, 17.38, 31], [-31, 17.38, 31]], '#ead9b8'); for (const s of [-1, 1]) k.face([[s * 18.6, 17.38, -18.6], [s * 31, 17.38, -18.6], [s * 31, 17.38, 18.6], [s * 18.6, 17.38, 18.6]], '#ead9b8');
    k.geo(new THREE.CylinderGeometry(18.3, 18.3, 16.6, 40, 1, true), 0, 25.6, 0, '#f0dfbc'); for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.box(2, 5, 0.3, Math.sin(a) * 18.15, 27.2, Math.cos(a) * 18.15, '#bfe3f2', { ry: a, solid: false }); } for (const y of [18.4, 25.4, 33.4]) k.geo(new THREE.TorusGeometry(18.2, 0.35, 8, 48), 0, y, 0, '#e0a21e', [Math.PI / 2, 0, 0]);
    k.geo(new THREE.TorusGeometry(6, 0.22, 8, 36), 0, 17, 0, '#e0a21e', [Math.PI / 2, 0, 0]); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.box(0.4, 0.8, 0.4, Math.sin(a) * 6, 17.1, Math.cos(a) * 6, '#fff6d8', { solid: false }); if (i % 3 === 0) k.bar([Math.sin(a) * 6, 17.2, Math.cos(a) * 6], [0, 40, 0], 0.07, '#b98a2c'); }
    k.lit = false; wallBox(46, 1, 13, 0, 18.4, 25); wallBox(46, 1, 13, 0, 18.4, -25); for (const s of [-1, 1]) wallBox(13, 1, 37, s * 25, 18.4, 0);
    k.geo(new THREE.CylinderGeometry(20, 21, 9, 40, 1, true), 0, 29.3, 0, wall); for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.box(2.2, 5.4, 0.6, Math.sin(a) * 20.6, 27, Math.cos(a) * 20.6, '#5d8197', { ry: a, solid: false }); }
    k.geo(new THREE.CylinderGeometry(21.6, 21.6, 1.3, 40, 1, true), 0, 34.2, 0, trim); k.geo(new THREE.RingGeometry(18.6, 21.6, 40), 0, 34.86, 0, trim, [-Math.PI / 2, 0, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.cyl(3.4, 4.2, 38, sx * 38, 1, sz * 38, wall, 14); k.cyl(5, 4, 2, sx * 38, 39, sz * 38, trim, 14, false); k.cyl(2.7, 3, 17, sx * 38, 41, sz * 38, wall, 14, false); k.cyl(4.2, 3.2, 1.6, sx * 38, 58, sz * 38, trim, 14, false); k.cyl(1.9, 2.2, 6, sx * 38, 59.6, sz * 38, wall, 12, false);
      k.cyl(6, 6, 3, sx * 24, 19, sz * 24, wall, 18, false);
    }
  });
  dome(20.6, 0, 34.8, 0, 1.06);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { dome(5.8, sx * 24, 22, sz * 24); const c = new THREE.Mesh(new THREE.ConeGeometry(2.5, 8, 14), gold); c.position.set(x + sx * 38, GROUND + 69.6, z + sz * 38); c.castShadow = true; g.add(c); }
  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.9, 9, 10), gold); spike.position.set(x, GROUND + 60, z); g.add(spike);
  return g;
}

function pitchTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 768; const c = cv.getContext('2d')!;
  for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#5fae3f' : '#6fbd49'; c.fillRect(0, i * 64, 512, 64); }
  c.strokeStyle = '#f4f8ee'; c.lineWidth = 5; c.strokeRect(24, 24, 464, 720); c.beginPath(); c.moveTo(24, 384); c.lineTo(488, 384); c.stroke(); c.beginPath(); c.arc(256, 384, 62, 0, 7); c.stroke();
  for (const s of [0, 1]) { c.save(); if (s) { c.translate(0, 768); c.scale(1, -1); } c.strokeRect(126, 24, 260, 110); c.strokeRect(196, 24, 120, 40); c.beginPath(); c.arc(256, 104, 58, 0.55, Math.PI - 0.55); c.stroke(); c.restore(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function stadiums(k: Kit): THREE.Group {
  const g = new THREE.Group(), tex = pitchTexture();
  for (const st of map.stadiums) {
    const RX = st.r[0] * S, RZ = st.r[1] * S, H = st.h, inner = 0.6, N = 12, seg = 96, wide = RX > RZ;
    k.at(wx(st.at[0]), GROUND, wz(st.at[1]), st.rot, () => {
      const at = (r: number, a: number, y: number): P3 => { const e = 0.62, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** e * RX * r, y, Math.sign(s) * Math.abs(s) ** e * RZ * r]; };
      const gate = (i: number) => { const q = (i + seg) % (seg / 4); return q < 2 || q >= seg / 4 - 1; }; // four tunnels
      const seats: number[] = [], aisle = (i: number) => i % 8 === 4; const tris: P3[] = [], stepY = (n: number) => 1.6 + (H * 0.72 * n) / N, stepR = (n: number) => inner + ((0.97 - inner) * n) / N;
      const seat = ['#b5382f', '#c4473a', '#a8332c'], alt = ['#2f5f9e', '#3a6cad', '#2a558f'];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, open = gate(i), n0 = open ? Array.from({ length: N }, (_, n) => n).findIndex(n => stepY(n) > 6.1) : 0, r0 = stepR(n0);
        {
          const bottom = open ? 5.4 : 0; k.face([at(r0, b, bottom), at(r0, a, bottom), at(r0, a, stepY(n0)), at(r0, b, stepY(n0))], '#e8e2d6'); if (open) { const c = [at(r0, a, bottom), at(r0, b, bottom), at(1, b, bottom), at(1, a, bottom)]; k.face(c, '#cfc7b8'); tris.push(c[0], c[1], c[2], c[0], c[2], c[3]); }
          for (let n = n0; n < N; n++) {
            const y0 = stepY(n), y1 = stepY(n + 1), c = n > N * 0.62 ? alt[n % 3] : seat[(n + (i >> 3)) % 3];
            k.face([at(stepR(n), a, y0), at(stepR(n), b, y0), at(stepR(n + 1), b, y0), at(stepR(n + 1), a, y0)].reverse() as P3[], n % 6 === 5 ? '#d9d2c4' : c);
            k.face([at(stepR(n + 1), b, y0), at(stepR(n + 1), a, y0), at(stepR(n + 1), a, y1), at(stepR(n + 1), b, y1)], c);
          }
          const quad = (p: P3, q: P3, r: P3, t: P3) => tris.push(p, q, r, p, r, t), foot = inner - 2.4 / Math.min(RX, RZ);
          if (aisle(i) && !open) { // a gangway of small steps from the pitch to the top row
            
            const ramp = (ra: number, ya: number, rb: number, yb: number) => { const A = new THREE.Vector3(...at(ra, (a + b) / 2, ya)), B = new THREE.Vector3(...at(rb, (a + b) / 2, yb)), d = B.clone().sub(A), w = Math.hypot(at(ra, a, 0)[0] - at(ra, b, 0)[0], at(ra, a, 0)[2] - at(ra, b, 0)[2]) / 2 - 0.05; solidBox(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(d.x, d.z), 0, 'YXZ')).setPosition(A.add(B).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.42, 0))).premultiply(k.frame), w, 0.3, d.length() / 2 + 0.15); };
            ramp(foot, 0.2, inner, stepY(0) + 0.2); ramp(inner, stepY(0) + 0.2, 0.97, stepY(N) + 0.2); // smooth to walk on, aligned with the stairs so you do not drift
            const T = N * 4 + 4; for (let q = 0; q < T; q++) { const rr = (u: number) => u < 4 ? foot + ((inner - foot) * u) / 4 : inner + ((0.97 - inner) * (u - 4)) / (N * 4), yy = (u: number) => u < 4 ? (stepY(0) * u) / 4 : stepY(0) + ((stepY(N) - stepY(0)) * (u - 4)) / (N * 4), y0 = yy(q), y1 = yy(q + 1) + 0.03; k.face([at(rr(q), b, y0), at(rr(q), a, y0), at(rr(q), a, y1), at(rr(q), b, y1)], '#b9b2a5'); k.face([at(rr(q), a, y1), at(rr(q + 1), a, y1), at(rr(q + 1), b, y1), at(rr(q), b, y1)], '#e6dfd2'); }
          } else {
            quad(at(r0, a, bottom), at(r0, b, bottom), at(r0, b, stepY(n0)), at(r0, a, stepY(n0)));
            for (let n = n0; n < N; n++) { const y0 = stepY(n), y1 = stepY(n + 1); quad(at(stepR(n), a, y0), at(stepR(n), b, y0), at(stepR(n + 1), b, y0), at(stepR(n + 1), a, y0)); quad(at(stepR(n + 1), a, y0), at(stepR(n + 1), b, y0), at(stepR(n + 1), b, y1), at(stepR(n + 1), a, y1));
              if (n % 6 === 5) continue; const r = stepR(n) + (stepR(n + 1) - stepR(n)) * 0.62, A = at(r, a, y0), B = at(r, b, y0), q = Math.max(1, Math.round(Math.hypot(A[0] - B[0], A[2] - B[2]) / 0.85));
              for (let u = 0; u < q; u++) { const t = (u + 0.5) / q, v = new THREE.Vector3(A[0] + (B[0] - A[0]) * t, y0, A[2] + (B[2] - A[2]) * t), f = Math.atan2(-v.x, -v.z) + k.frame0(); v.applyMatrix4(k.frame); seats.push(v.x, v.y, v.z, f); } }
          }
        }
        { const y = stepY(N), p = [at(0.97, a, y), at(1, a, y), at(1, b, y), at(0.97, b, y)]; k.face(p, '#cfc7b8'); tris.push(p[0], p[1], p[2], p[0], p[2], p[3]); } // walkway behind the top row
        // Facade, roof ring and gate lintels.
        const lo = open ? 6 : 0, w = Math.hypot(at(1, a, 0)[0] - at(1, b, 0)[0], at(1, a, 0)[2] - at(1, b, 0)[2]) / 3.4;
        k.face([at(1, b, lo), at(1, a, lo), at(1, a, H * 0.62), at(1, b, H * 0.62)], st.id === 'main' ? '#5f86b5' : '#c9c2b6', [[0, 0], [Math.max(1, Math.round(w)), 0], [Math.max(1, Math.round(w)), 3], [0, 3]], open ? 0 : 1);
        k.face([at(1.02, b, H * 0.62), at(1.02, a, H * 0.62), at(1.02, a, H), at(1.02, b, H)], '#e6dfd2'); k.face([at(1, b, H * 0.62), at(1, a, H * 0.62), at(1.02, a, H * 0.62), at(1.02, b, H * 0.62)], '#b9b2a5');
        k.face([at(1.02, a, H), at(0.78, a, H * 1.1), at(0.78, b, H * 1.1), at(1.02, b, H)], '#efe9dd'); k.face([at(0.78, b, H * 1.1), at(0.78, a, H * 1.1), at(0.78, a, H * 1.1 - 0.9), at(0.78, b, H * 1.1 - 0.9)], '#8f979c');
        tris.push(at(1, a, lo), at(1, b, lo), at(1, b, H), at(1, a, lo), at(1, b, H), at(1, a, H));
        if (open !== gate(i - 1)) for (let n = 0; n < N && stepY(n) <= 6.1; n++) { const p0 = at(stepR(n), a, 0), p1 = at(stepR(n + 1), a, 0), y = stepY(n); k.face([p0, p1, [p1[0], y, p1[2]], [p0[0], y, p0[2]]], '#cfc7b8'); tris.push(p0, p1, [p1[0], y, p1[2]], p0, [p1[0], y, p1[2]], [p0[0], y, p0[2]]); }
      }
      k.solidTris(tris);
      const screens = [Math.PI / 2, -Math.PI / 2, 0, Math.PI].filter((_, i) => (wide ? i > 1 : i < 2)).map(a => { const p = at(0.9, a, H * 0.93), v = new THREE.Vector3(...p).applyMatrix4(k.frame); return { p: v.toArray() as P3, ry: Math.atan2(-p[0], -p[2]) + k.frame0() }; });
      const L = 2 * (wide ? RX : RZ) * inner * 0.86, W = 2 * (wide ? RZ : RX) * inner * 0.8;
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      pm.receiveShadow = true; pm.applyMatrix4(new THREE.Matrix4().makeRotationY(wide ? Math.PI / 2 : 0).setPosition(0, 0.12, 0).premultiply(k.frame)); g.add(pm); { const [home, away] = fixture(grounds.length); grounds.push({ id: st.id, m: new THREE.Matrix4().makeRotationY(wide ? Math.PI / 2 : 0).setPosition(0, 0.12, 0).premultiply(k.frame), L, W, H, seats, screens, x: wx(st.at[0]), z: wz(st.at[1]), home, away }); }
      k.at(0, 0, 0, wide ? Math.PI / 2 : 0, () => { for (const s of [-1, 1]) { const z = s * L * 0.468; for (const x of [-3.6, 3.6]) k.bar([x, 0, z], [x, 2.6, z], 0.2, '#ffffff'); k.bar([-3.6, 2.6, z], [3.6, 2.6, z], 0.2, '#ffffff'); k.face([[-3.6, 0, z + s * 1.8], [3.6, 0, z + s * 1.8], [3.6, 2.6, z], [-3.6, 2.6, z]], '#dfe5e8'); } });
      if (st.id !== 'small') for (const a of [0.78, 2.36, 3.93, 5.5]) { const p = at(1.06, a, 0); k.bar(p, [p[0], H + 20, p[2]], 1, '#aaa39a'); k.box(8, 5, 1, p[0], H + 18, p[2], '#fff6d8', { ry: Math.atan2(-p[0], -p[2]), rx: 0.3, solid: false }); }
    });
  }
  return g;
}

/** Plain hall you can walk into, door on +z. */
function hall(k: Kit, w: number, h: number, d: number, x: number, z: number, wall: string, theme: Theme, style = 1, name?: string) { k.at(x, 0, z, 0, () => { const cols = collect(() => k.box(w, h, d, 0, 0, 0, wall, { style })); site(k, { theme, name, w, d, h, style, wall, cols, hall: true, signY: 3.4 }); }); }

function plane(k: Kit) {
  const w = '#f4f4f1', b = '#3f6fa5';
  k.geo(new THREE.CylinderGeometry(2.1, 2.1, 27, 18), 0, 4.4, 0, w, [Math.PI / 2, 0, 0]); k.geo(new THREE.SphereGeometry(2.1, 18, 12), 0, 4.4, 13.5, w, undefined, [1, 1, 2.1]); k.geo(new THREE.ConeGeometry(2.1, 9, 18), 0, 4.9, -18, w, [-Math.PI / 2 + 0.06, 0, 0]);
  k.box(4.28, 0.5, 24, 0, 4.5, 0, b, { solid: false }); k.box(2.6, 1, 1.6, 0, 5.2, 16, '#27435e', { solid: false });
  for (const s of [-1, 1]) {
    const f = (y: number): P3[] => [[s * 1.6, y, 4.5], [s * 18, y + 1.2, -5], [s * 18, y + 1.2, -7.5], [s * 1.6, y, -3]];
    k.face(f(3.7), w); k.face(f(3.35).reverse(), '#d3d6d8'); const t = (y: number): P3[] => [[s * 0.6, y, -16.5], [s * 7, y + 0.6, -20.5], [s * 7, y + 0.6, -22], [s * 0.6, y, -20.5]]; k.face(t(5.6), w);
    k.geo(new THREE.CylinderGeometry(1.15, 0.95, 4.4, 14), s * 7, 2.6, 2.2, '#c9ced2', [Math.PI / 2, 0, 0]); k.bar([s * 2.4, 0.3, -2], [s * 2, 3, -2], 0.4, '#6d6d6d'); k.geo(new THREE.CylinderGeometry(0.75, 0.75, 0.7, 12), s * 2.4, 0.75, -2, '#33302f', [0, 0, Math.PI / 2]);
  }
  k.face([[0.12, 6, -15], [0.12, 13.4, -20.5], [0.12, 13.4, -23], [0.12, 5.6, -21.5]], b); k.bar([0, 0.3, 12], [0, 3, 12], 0.35, '#6d6d6d');
  k.box(4.2, 4.2, 38, 0, 2.3, -3, w, { solid: true, style: 0 });
}

const BOXES = ['#b5402f', '#2f7a45', '#2f5f9e', '#d3b06c', '#7689a3', '#c25a3a'];
export function containers(k: Kit, nx: number, ny: number, nz: number, R: () => number, col?: string) {
  const L = 14, W = 3.4, H = 3.5;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const top = Math.max(1, Math.round(ny * (0.6 + R() * 0.5))); for (let y = 0; y < top; y++) { const c = col && R() < 0.75 ? col : BOXES[(R() * 6) | 0], x = (i - (nx - 1) / 2) * (L + 0.7), z = (j - (nz - 1) / 2) * (W + 0.25); k.box(L, H, W, x, y * (H + 0.05), z, c); for (const s of [-1, 1]) k.box(0.3, H, W + 0.1, x + s * (L / 2 - 0.1), y * (H + 0.05), z, '#4e4a47', { solid: false }); } }
}

export function airport(k: Kit) {
  const R = rng(5);
  for (const dx of [-41, 41]) k.at(wx(1055 + dx), GROUND, wz(1028), 0, () => {
    const L = 116, W = 40, n = 14;
    for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) {
      const y = (u: number, v: number) => 9 + 7 * Math.sin(Math.PI * v) + 1.6 * Math.abs(Math.sin(u * Math.PI * 2)), p = (a: number, b: number): P3 => [(a / n - 0.5) * L, y(a / n, b / 8), (0.5 - b / 8) * W];
      k.face([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], '#f0dcc4'); k.face([p(i, j + 1), p(i + 1, j + 1), p(i + 1, j), p(i, j)].map(q => [q[0], q[1] - 0.6, q[2]] as P3), '#c9ab8e');
    }
    hall(k, L - 10, 8.6, W - 14, 0, -4, '#a8bccb', 'terminal', 2); for (let i = 0; i <= 6; i++) for (const z of [-W / 2 + 1, W / 2 - 1]) { const x = (i / 6 - 0.5) * (L - 4); k.bar([x, 0, z], [x, 9.4, z], 0.8, '#6f6a68'); }
      });
  for (const [x, y, r] of [[935, 1132, 1.2], [1095, 1184, 1.35], [1193, 1160, 1.15]]) k.at(wx(x), GROUND, wz(y), r, () => plane(k));
  k.at(wx(1180), GROUND, wz(1035), 0, () => { k.cyl(3, 4.4, 26, 0, 0, 0, '#d9cfc0', 16); k.cyl(7, 4.5, 4, 0, 26, 0, '#b9b0a3', 16, false); k.cyl(7.4, 6.6, 4.4, 0, 30, 0, '#49708c', 16, false); k.cyl(4, 7.8, 1.6, 0, 34.4, 0, '#e8dfd0', 16, false); });
  // Freight yard beside the apron.
  const cols = [['#b5402f', '#2f7a45', '#b5402f', '#2f7a45', '#2f7a45'], ['#2f7a45', '#b5402f', '#d3b06c', '#7689a3', '#7689a3'], ['#d3b06c', '#d3b06c', '#7689a3', '#b5402f', '#2f7a45'], ['#7689a3', '#b5402f', '#2f5f9e', '#b5402f', '#2f7a45']];
  cols.forEach((row, j) => row.forEach((c, i) => k.at(wx(883 + i * 25), GROUND, wz(1170 + j * 23), 0, () => containers(k, 2, 2, 3, R, c))));
}

function wharfCrane(k: Kit, h: number, reach: number) {
  const c = '#c98d45', d = '#8f5f2e';
  for (const x of [-6, 6]) for (const z of [-6, 6]) k.bar([x, 0, z], [x * 0.55, h, z * 0.55], 1.1, c);
  for (let i = 1; i < 5; i++) { const y = (h * i) / 5, q = 6 - 2.7 * (i / 5); for (const s of [-1, 1]) { k.bar([-q, y, s * q], [q, y, s * q], 0.5, d); k.bar([s * q, y, -q], [s * q, y, q], 0.5, d); k.bar([-q, y, s * q], [q, y + h / 5, s * q * 0.93], 0.35, d); } }
  k.box(9, 5, 9, 0, h, 0, '#d9b071'); k.box(9.2, 1.6, 9.2, 0, h + 2, 0, '#4c6f88', { solid: false });
  for (const s of [-1.4, 1.4]) k.bar([s, h + 4, 0], [s, h + 17, reach], 0.8, c); for (let i = 1; i < 8; i++) k.bar([-1.4, h + 4 + (13 * i) / 8, (reach * i) / 8], [1.4, h + 4 + (13 * (i - 0.6)) / 8, (reach * (i - 0.6)) / 8], 0.35, d);
  k.bar([0, h + 5, 0], [0, h + 16, -5], 0.8, d); k.bar([0, h + 16, -5], [0, h + 17, reach], 0.25, '#4e4a47'); k.bar([0, h + 17, reach], [0, h * 0.45, reach], 0.22, '#4e4a47'); k.box(3, 2.6, 3, 0, h * 0.45 - 2.6, reach, '#8f5f2e', { solid: false });
  for (const x of [-6, 6]) k.box(1.6, h, 1.6, x * 0.8, 0, 0, c, { solid: true });
  for (const s of [-0.35, 0.35]) k.bar([7.4 + s, 0, 0], [5 + s, h + 5, 0], 0.12, '#4e4a47'); k.box(6, 0.4, 3, 6.6, h + 4.7, 0, d); link(k, [8.2, 0, 1.4], [6.6, h + 5.3, 0], 'Climb the crane', 'Climb down');
}

export function deck(k: Kit, w: number, d: number, y: number) { // plank deck on piles, y = top height above the frame
  k.box(w, 0.6, d, 0, y - 0.6, 0, '#a8743f'); const n = Math.max(1, Math.round(w / 2.4)); if (n < 80) for (let i = 0; i < n; i++) k.box(0.2, 0.04, d, (i / n - 0.5) * w, y, 0, '#6e4826', { solid: false });
  for (let x = -w / 2 + 1; x <= w / 2; x += Math.max(6, w / 8)) for (const z of [-d / 2 + 0.6, d / 2 - 0.6]) k.box(0.9, 9, 0.9, x, y - 9, z, '#6b4627', { solid: false });
}

function hull(k: Kit, L: number, W: number, H: number, c: string, top: string) {
  const n = 12, half = (t: number) => (W / 2) * (t < 0.62 ? 1 - 0.18 * (1 - t / 0.62) ** 2 : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2)));
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, za = (a - 0.5) * L, zb = (b - 0.5) * L, ya = H * (1 + 0.25 * a ** 4), yb = H * (1 + 0.25 * b ** 4); for (const s of [-1, 1]) k.face([[s * half(a) * 0.72, -1.2, za], [s * half(b) * 0.72, -1.2, zb], [s * half(b), yb, zb], [s * half(a), ya, za]], c); k.face([[-half(a), ya * 0.82, za], [half(a), ya * 0.82, za], [half(b), yb * 0.82, zb], [-half(b), yb * 0.82, zb]], top); }
  k.face([[-half(0) * 0.72, -1.2, -L / 2], [half(0) * 0.72, -1.2, -L / 2], [half(0), H, -L / 2], [-half(0), H, -L / 2]], c);
}
export function sailboat(k: Kit) {
  hull(k, 17, 5.6, 2.2, '#a4652f', '#c99257'); k.bar([0, 1, 0.5], [0, 15, 0.5], 0.3, '#6b4627'); k.box(3, 1.8, 3.4, 0, 1.8, -4.5, '#efe5d0', { solid: false });
  k.face([[0, 3, 0.2], [0, 3.4, -6.6], [0, 14.6, 0.2]], '#f7f1e3'); k.face([[0, 2.8, 1], [0, 2.8, 7.4], [0, 13, 0.9]], '#efe6d2');
}
/** Cargo ship at the picture's scale: walkable deck, stairs in the superstructure, bridge at the top. Bow towards +z. */
export function freighter(k: Kit, R: () => number) {
  const L = 140, W = 22, H = 9, D = H * 0.82 + 0.03, n = 14, half = (t: number) => (W / 2) * (t < 0.62 ? 1 - 0.18 * (1 - t / 0.62) ** 2 : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2)));
  hull(k, L, W, H, '#2e3a40', '#8d5a4a'); for (let i = 0; i < 24; i++) { const a = i / 24, b = (i + 1) / 24; for (const s of [-1, 1]) { const x = (t: number) => s * half(t) * 0.86; k.face([[x(a) + s * 0.12, 0.05, (a - 0.5) * L], [x(b) + s * 0.12, 0.05, (b - 0.5) * L], [s * (half(b) * 0.93 + 0.12), 3.4, (b - 0.5) * L], [s * (half(a) * 0.93 + 0.12), 3.4, (a - 0.5) * L]], '#a83a2c'); } }
  const T: P3[] = [], q = (a: P3, b: P3, c: P3, d: P3) => T.push(a, b, c, a, c, d); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, za = (a - 0.5) * L, zb = (b - 0.5) * L, ya = D * (1 + 0.25 * a ** 4), yb = D * (1 + 0.25 * b ** 4); q([-half(a), ya, za], [half(a), ya, za], [half(b), yb, zb], [-half(b), yb, zb]); for (const s of [-1, 1]) { q([s * half(a) * 0.72, -2, za], [s * half(b) * 0.72, -2, zb], [s * half(b), yb, zb], [s * half(a), ya, za]); q([s * half(a), ya, za], [s * half(b), yb, zb], [s * half(b), yb + 1.2, zb], [s * half(a), ya + 1.2, za]); } } q([-half(0), -2, -L / 2], [half(0), -2, -L / 2], [half(0), D + 1.2, -L / 2], [-half(0), D + 1.2, -L / 2]); k.solidTris(T);
  k.at(0, D, 12, Math.PI / 2, () => { for (const [i, j] of [[-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0]]) k.at(i * 15.6, 0, j, 0, () => containers(k, 1, 2.6, 3, R)); }); for (const z of [-32, 52]) k.box(12, 1.4, 5, 0, D, z, '#7c8a90');
  k.at(0, D, -L / 2 + 17, 0, () => { // superstructure
    k.box(17, 9.4, 13, 0, 0, 0, '#f1ede4', { style: 1 }); for (const y of [3.1, 6.2, 9.3]) k.box(17.8, 0.3, 13.8, 0, y, 0, '#d9d4c8', { solid: false }); k.box(2, 2.4, 0.2, -5, 0, 6.55, '#27435e', { solid: false }); k.box(0.5, 0.18, 0.24, -5, 2.6, 6.55, '#f2b63a', { solid: false });
    k.at(0, 9.6, 0, 0, () => { const w = 15, d = 8, wall = '#f1ede4'; k.box(18.6, 0.2, 13.6, 0, -0.2, 0, '#b8b3a8'); k.lit = true; for (const s of [-1, 1]) { k.box(0.25, 3.2, d, s * w / 2, 0, 0, wall, { style: 0 }); k.box(18.6, 0.12, 0.12, 0, 1.05, s * 6.7, '#d8d2c6'); k.box(0.12, 0.12, 13.4, s * 9.2, 1.05, 0, '#d8d2c6'); }
      k.box(w, 1.05, 0.25, 0, 0, d / 2, wall); k.box(w, 0.7, 0.25, 0, 2.5, d / 2, wall); for (let i = 0; i <= 6; i++) k.box(0.22, 1.5, 0.3, (i / 6 - 0.5) * w, 1.05, d / 2, wall, { solid: false }); for (const s of [-1, 1]) k.box(w / 2 - 1.1, 3.2, 0.25, s * (w / 4 + 0.55), 0, -d / 2, wall); k.box(2.2, 0.7, 0.25, 0, 2.5, -d / 2, wall); k.box(w + 1.4, 0.35, d + 1.4, 0, 3.2, 0, '#e3ddd0');
      k.box(9, 1, 0.8, 0, 0, d / 2 - 1.3, '#3d4c55'); for (let i = 0; i < 5; i++) k.box(1.1, 0.5, 0.1, -3.6 + i * 1.8, 1, d / 2 - 1.2, ['#6fb3d9', '#8fd19e', '#f0d28a', '#6fb3d9', '#e2705a'][i], { solid: false }); k.geo(new THREE.TorusGeometry(0.5, 0.07, 8, 20), 0, 1.35, d / 2 - 2, '#7b4c2c', [-0.4, 0, 0]); k.box(0.2, 1.1, 0.2, 0, 0, d / 2 - 1.9, '#4e4a47', { solid: false }); for (const x of [-5.5, 5.5]) k.box(1.1, 1.2, 1.1, x, 0, -1.5, '#24506b'); k.lit = false;
      k.bar([0, 3.5, 0], [0, 10, 0], 0.4, '#f1ede4'); k.bar([-2, 7.5, 0], [2, 7.5, 0], 0.3, '#f1ede4'); k.box(4, 0.4, 0.5, 0, 8.8, 0, '#d9372b', { solid: false }); });
    k.cyl(2.2, 2.6, 8, 0, 9.4, -9.6, '#a83a2c', 16); k.cyl(2.25, 2.35, 1.6, 0, 14.6, -9.6, '#f1ede4', 16, false); k.box(12, 9.4, 6, 0, 0, -9.6, '#e3ddd0');
    link(k, [-5, 0, 8], [0, 9.65, -5.4], 'Go up to the bridge', 'Go down to the deck'); });
  for (const s of [-1, 1]) { const z = 6; for (let i = 0; i < 9; i++) k.box(0.12, 0.12, 1.1, s * (half(0.543) * (0.8 + i * 0.024) + 0.25), 0.7 + i * 0.82, z, '#e8dcb8', { solid: false }); link(k, [s * (W / 2 + 2.4), -1.1, z], [s * (W / 2 - 1.4), D + 0.05, z], 'Climb aboard', 'Climb down to the water', 7, 1.6); k.box(1.6, 1.5, 6, s * (W / 2 - 1.6), D, -20, '#e07f3a'); }
}
export function speedboat(k: Kit, stripe: string) { hull(k, 8.6, 2.9, 1.25, '#f4f4f1', '#d9d4c8'); for (const s of [-1, 1]) k.box(0.05, 0.22, 5.4, s * 1.46, 0.72, -1.3, stripe, { solid: false }); k.box(2, 0.5, 1, 0, 1, 0.7, '#f4f4f1', { solid: false }); k.face([[-0.95, 1.5, 0.75], [0.95, 1.5, 0.75], [0.75, 2.15, 0.2], [-0.75, 2.15, 0.2]], '#7fb6d3'); for (const x of [-0.6, 0.6]) { k.box(0.75, 0.3, 0.7, x, 1, -0.9, stripe, { solid: false }); k.box(0.75, 0.75, 0.18, x, 1.1, -1.3, stripe, { solid: false }); } k.box(2.1, 0.35, 0.8, 0, 1, -3, stripe, { solid: false }); for (const x of [-0.5, 0.5]) { k.box(0.5, 1, 0.65, x, 0.7, -4.5, '#26313b', { solid: false }); k.box(0.2, 1.1, 0.25, x, -0.5, -4.5, '#26313b', { solid: false }); } }
export function rowboat(k: Kit) { hull(k, 8, 2.8, 1.1, '#8f5a2e', '#b98350'); k.box(2.2, 0.2, 0.6, 0, 0.9, -1, '#6b4627', { solid: false }); k.box(2.2, 0.2, 0.6, 0, 0.9, 1.4, '#6b4627', { solid: false }); }

export function harbours(k: Kit) {
  const R = rng(31), Y = GROUND;
  // Crane pier below the freight yard.
  k.at(wx(934), 0, wz(1408), 0.16, () => deck(k, 20, 118, Y)); k.at(wx(948), 0, wz(1464), 0, () => { deck(k, 176, 40, Y); for (const s of [-1, 1]) k.at(s * 62, Y, 0, s * 0.95, () => wharfCrane(k, 22, 42)); });
  // West jetties and yacht dock.
  for (const y of [644, 667, 690, 714, 738, 989, 1014, 1038, 1062, 1086, 1110]) k.at(wx(118), 0, wz(y), 0, () => deck(k, 60, 8, 2.2));
  k.at(wx(108), 0, wz(843), 0, () => deck(k, 84, 24, 2.6)); k.at(wx(70), 0, wz(843), 0, () => deck(k, 26, 82, 2.6));
  // Lagos jetties.
  k.at(wx(352), 0, wz(1602), -0.7, () => deck(k, 74, 9, 2.6)); k.at(wx(315), 0, wz(1628), -0.5, () => deck(k, 60, 9, 2.6)); k.at(wx(822), 0, wz(1826), -0.6, () => deck(k, 56, 9, 2.4));
  // Container port.
  for (const [x, d] of [[1068, 72], [1193, 68]]) { k.at(wx(x), 0, wz(1848) + d / 2, 0, () => deck(k, 40, d, Y)); k.at(wx(x), GROUND, wz(1846), 0, () => wharfCrane(k, 34, 46)); }
  for (const [x, y, nx, nz, c] of [[962, 1806, 1, 3, '#2f5f9e'], [976, 1806, 1, 3, '#b5402f'], [990, 1812, 1, 3, '#d3b06c'], [962, 1829, 1, 3, '#b5402f'], [978, 1830, 1, 3, '#2f5f9e'], [1030, 1804, 3, 3, '#2f7a45'], [1030, 1822, 3, 3, '#b5402f'], [1030, 1842, 2, 3, '#2f5f9e'], [1100, 1838, 2, 3, '#2f5f9e'], [1138, 1838, 2, 3, '#b5402f'], [1172, 1804, 2, 3, '#b5402f'], [1160, 1838, 1, 3, '#2f5f9e'], [1212, 1804, 2, 3, '#2f7a45'], [1100, 1806, 2, 2, '#b5402f']] as any[]) k.at(wx(x), GROUND, wz(y), 0, () => containers(k, nx, 2.4, nz, R, c));
}

/** The three cargo ships of the picture: one leaving, one moored at the east pier, one off the refinery. */
export function freighters(k: Kit) {
  const R = rng(61); k.at(wx(1065), 0, wz(1928), Math.PI / 2, () => freighter(k, R)); k.at(wx(1326), 0, wz(1868), -0.86, () => freighter(k, R));
  const z = wz(1848) + 68 + 11.3; k.at(wx(1203), 0, z, -Math.PI / 2, () => freighter(k, R)); // moored alongside, with a gangway over the rail
  const rail = z - 10.9, rise = (x: number, z0: number, y0: number, z1: number, y1: number, posts: boolean) => k.at(x, 0, (z0 + z1) / 2, 0, () => { const len = z1 - z0, an = Math.atan2(y1 - y0, len), hyp = Math.hypot(y1 - y0, len); k.box(2.6, 0.2, hyp, 0, (y0 + y1) / 2 - 0.1, 0, '#b98350', { rx: -an }); for (const s of [-1.3, 1.3]) { k.bar([s, y0 + 1.1, -len / 2], [s, y1 + 1.1, len / 2], 0.1, '#e8dcb8'); if (posts) for (let i = 0; i <= 5; i++) k.bar([s, y0 + ((y1 - y0) * i) / 5, (i / 5 - 0.5) * len], [s, y0 + 1.1 + ((y1 - y0) * i) / 5, (i / 5 - 0.5) * len], 0.08, '#e8dcb8'); } });
  const gx = wx(1203) - 15; rise(gx, rail - 11.5, GROUND, rail, 9.5, true); k.box(2.6, 0.2, 0.9, gx, 9.3, rail + 0.4, '#b98350'); rise(gx, rail + 0.8, 9.5, rail + 3.6, 7.6, false);
  k.at(wx(1101), 0, wz(1889), 0, () => deck(k, 22, 54, 2.6)); // small jetty between the piers
}

export function industry(k: Kit) {
  for (const [x, y, r] of map.tanks) k.at(wx(x), GROUND, wz(y), 0, () => { const q = r * S * 0.92, h = r > 15 ? q * 0.62 : q * 1.5; k.cyl(q, q, h, 0, 0, 0, '#eee6d8', 40, false); k.solidTris(ringWall(q, h)); k.cyl(q * 0.12, q * 1.01, q * 0.16, 0, h, 0, '#f8f2e6', 40, false); k.cyl(q + 0.5, q + 0.5, 0.7, 0, h - 0.7, 0, '#cfc5b4', 40, false); k.cyl(q + 1.6, q + 2, 0.4, 0, 0, 0, '#b9ad9d', 40, false); for (let i = 0; i < 9; i++) { const a = 0.6 + i * 0.09; k.box(1.6, 0.25, 1, Math.cos(a) * (q + 0.7), (h * (i + 1)) / 10, Math.sin(a) * (q + 0.7), '#8d8478', { ry: -a, solid: false }); } });
  k.at(wx(1420), GROUND, wz(1578), 0, () => { hall(k, 66, 20, 34, 0, 0, '#a89f95', 'works'); k.box(50, 7, 24, -4, 20, 0, '#958b80'); for (const x of [-20, -3]) { k.cyl(3, 4.2, 62, x, 0, -24, '#7c7672', 18); for (const y of [44, 54]) k.cyl(3.5, 3.6, 2.6, x, y, -24, '#b5402f', 18, false); } });
  k.at(wx(1425), GROUND, wz(1622), 0, () => { hall(k, 72, 11, 26, 0, 0, '#c4bcb0', 'works'); k.gable(72, 26, 5, 0, 11, 0, '#7b98b8', true); });
  k.at(wx(1476), GROUND, wz(1602), 0, () => { hall(k, 34, 16, 74, 0, 0, '#c4bcb0', 'works'); k.gable(34, 74, 9, 0, 16, 0, '#6d8db4', false); });
  k.at(wx(1366), GROUND, wz(1716), 0.62, () => { for (const x of [-27, 27]) { hall(k, 50, 15, 78, x, 0, '#d6cdbd', 'works'); k.gable(50, 78, 12, x, 15, 0, '#6d8db4', false, 1.5); for (const dx of [-12, 12]) k.box(11, 9, 0.6, x + dx, 0, 39.2, '#5f7f9f', { solid: false }); } });
  k.at(wx(1440), GROUND, wz(1757), 0.62, () => { hall(k, 46, 13, 50, 0, 0, '#cfc5b6', 'works'); k.gable(46, 50, 10, 0, 13, 0, '#8e8780', false, 1.4); });
}
function ringWall(r: number, h: number): P3[] { const t: P3[] = [], n = 24; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, A: P3 = [Math.cos(a) * r, 0, Math.sin(a) * r], B: P3 = [Math.cos(b) * r, 0, Math.sin(b) * r], C: P3 = [B[0], h, B[2]], D: P3 = [A[0], h, A[2]]; t.push(A, B, C, A, C, D, D, C, [0, h, 0]); } return t; }

export function resort(k: Kit) {
  const R = rng(3);
  for (const [x, y, roof, ry, ox, oy] of [[1080, 322, 'red', -0.55, 1046, 316], [1177, 303, 'blue', 0, 1177, 268], [1258, 330, 'blue', 0.55, 1290, 296], [1292, 405, 'red', 0.1, 1336, 408]] as any[]) {
    k.at(wx(x), 0, wz(y), ry, () => { deck(k, 38, 34, GROUND); k.at(0, GROUND, -3, 0, () => house(k, { roof, w: 20, d: 16, r: 7, chimney: false, wall: '#efe3cb' })); for (const s of [-1, 1]) { k.bar([s * 18.6, GROUND, 16.5], [s * 18.6, GROUND + 1.2, 16.5], 0.3, '#6b4627'); k.bar([s * 18.6, GROUND + 1.1, 16.5], [s * 18.6, GROUND + 1.1, -16.5], 0.2, '#8a5a33'); } k.bar([-18.6, GROUND + 1.1, 16.5], [18.6, GROUND + 1.1, 16.5], 0.2, '#8a5a33'); });
    const ax = wx(x), az = wz(y), bx = wx(ox), bz = wz(oy), L = Math.hypot(bx - ax, bz - az); k.at((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(bx - ax, bz - az), () => k.box(5, 0.5, L, 0, GROUND - 0.55, 0, '#b07b45'));
  }
  for (const [x, y, ry] of [[962, 512, 0.75], [1140, 517, -0.9]]) k.at(wx(x), 0, wz(y), ry, () => deck(k, 46, 11, GROUND));
  // Floating container village.
  const cell = [[1014, 435, 4], [1040, 433, -1], [1066, 432, -1], [1091, 436, 4], [1117, 434, 5], [983, 467, 0], [997, 480, 0], [1014, 460, -1], [1014, 481, 0], [1039, 460, 3], [1039, 482, 3], [1066, 460, 4], [1066, 482, 3], [1091, 457, 0], [1091, 480, 0], [1117, 455, 0], [1114, 478, -1], [1014, 505, 4], [1039, 504, 0], [1066, 505, 3], [1091, 506, 4], [1117, 504, 0], [1122, 404, 0]];
  for (const [x, y, c] of cell) k.at(wx(x), 0, wz(y), 0, () => { k.box(29, 1.2, 27, 0, 0.1, 0, '#6d5a4b'); if (c < 0) { k.box(24, 1.2, 22, 0, 1.2, 0, '#6fa03d'); for (const [a, b, r] of [[0, 0, 7], [6, 4, 5], [-6, 3, 5]]) k.geo(new THREE.IcosahedronGeometry(r, 2), a, 6, b, '#5f9a35'); } else { const col = BOXES[c]; for (let i = 0; i < 2; i++) k.box(24, 5.2, 10, 0, 1.3, i * 11 - 5.5, col, { roof: '#' + new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.25).getHexString() }); for (const dx of [-7, 0, 7]) k.box(3, 2.4, 0.3, dx, 3, 10.8, '#e9f2f5', { solid: false }); if (R() < 0.5) k.box(24, 5, 10, 0, 6.5, -5.5, BOXES[(R() * 6) | 0]); } });
  for (const [a, b, c, d] of [[1014, 433, 1117, 433], [997, 481, 1117, 481], [1014, 505, 1117, 505], [1014, 433, 1014, 505], [1066, 433, 1066, 505], [1117, 433, 1117, 517], [983, 470, 962, 500]]) { const ax = wx(a), az = wz(b), bx = wx(c), bz = wz(d); k.at((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(bx - ax, bz - az), () => k.box(3, 0.7, Math.hypot(bx - ax, bz - az), 0, 0.5, 0, '#9a7048')); }
}

export function desertAndCamp(k: Kit) {
  pyramid(k, 1335, 722, 128); pyramid(k, 1401, 762, 84); pyramid(k, 1441, 786, 54);
  k.at(wx(1262), heightAt(wx(1262), wz(795)), wz(795), 0.2, () => { for (const [x, z, r] of [[-12, 0, 9], [2, -4, 12], [15, 2, 8]]) k.geo(new THREE.IcosahedronGeometry(r, 1), x, 1, z, '#5b5450', [r, z, 0], [1.3, 0.62, 1]); });
  for (const [x, y, s, r] of [[682, 614, 1.3, 0.3], [708, 625, 0.8, -0.3], [740, 640, 1.2, 0.5]]) k.at(wx(x), heightAt(wx(x), wz(y)), wz(y), r, () => { const a = 6 * s, h = 6.4 * s, l = 7 * s; for (const q of [-1, 1]) k.face([[q * a, 0, -l], [q * a, 0, l], [0, h, l * 0.8], [0, h, -l * 0.8]], '#d79a4e'); k.face([[-a, 0, -l], [0, h, -l * 0.8], [a, 0, -l]], '#c08540'); k.face([[-a, 0, l], [-a * 0.3, 0, l], [0, h, l * 0.8]], '#c98c44'); k.face([[a, 0, l], [a * 0.3, 0, l], [0, h, l * 0.8]], '#c98c44'); k.solidTris([[-a, 0, -l], [-a, 0, l], [0, h, 0], [a, 0, -l], [a, 0, l], [0, h, 0]]); });
  k.at(wx(712), heightAt(wx(712), wz(645)), wz(645), 0, () => { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; k.geo(new THREE.IcosahedronGeometry(0.6, 0), Math.cos(a) * 2, 0.2, Math.sin(a) * 2, '#8b8178'); } k.bar([-1, 0.2, 0], [1, 0.9, 0], 0.3, '#5d3d28'); k.bar([0, 0.2, -1], [0, 0.9, 1], 0.3, '#5d3d28'); k.geo(new THREE.ConeGeometry(0.7, 2, 7), 0, 1.4, 0, '#f08a2c'); });
  // Benches around the Garden Park pond.
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.35, x = wx(268 + Math.cos(a) * 49), z = wz(440 + Math.sin(a) * 40); k.at(x, heightAt(x, z), z, Math.atan2(wx(268) - x, wz(440) - z), () => { k.box(3, 0.16, 0.8, 0, 0.6, 0, '#9a673e'); k.box(3, 0.7, 0.14, 0, 0.8, -0.4, '#9a673e', { solid: false }); for (const s of [-1.2, 1.2]) k.box(0.2, 0.6, 0.7, s, 0, 0, '#4e4a47', { solid: false }); }); }
}

/** Boats that sail slow loops, so the water feels alive. */
export type Boat = { obj: THREE.Object3D; x: number; z: number; r: number; s: number; ph: number; still?: number; name: string; l: number; w: number; top: number; taken?: boolean };
export function boats(mat: THREE.Material): { group: THREE.Group; list: Boat[] } {
  const group = new THREE.Group(), list: Boat[] = [], R = rng(77);
  const add = (make: (k: Kit) => void, x: number, y: number, r: number, still?: number, about: [string, number, number, number] = make === sailboat ? ['sailing boat', 28, 9.2, 10] : ['rowing boat', 8, 2.8, 5]) => { const k = new Kit(false); make(k); const obj = k.build(mat); if (make === sailboat) obj.scale.setScalar(1.65); obj.position.set(wx(x), 0, wz(y)); group.add(obj); list.push({ obj, x: wx(x), z: wz(y), r, s: (0.8 + R() * 0.5) * (R() < 0.5 ? -1 : 1), ph: R() * 6, still, name: about[0], l: about[1], w: about[2], top: about[3] }); };
  add(sailboat, 65, 305, 30); add(sailboat, 632, 1350, 48); add(sailboat, 1075, 1525, 22); add(sailboat, 1150, 1502, 20); add(sailboat, 832, 1875, 26); add(sailboat, 1000, 1890, 0, 1.4); add(sailboat, 1410, 1862, 24);
  add(rowboat, 512, 280, 0, 0.5); add(rowboat, 545, 833, 0, 0.2); add(rowboat, 963, 1430, 0, 0.1); add(rowboat, 103, 822, 0, 1.6); add(k => { hull(k, 24, 7, 3, '#f1ede4', '#c99257'); k.box(5, 3, 9, 0, 2.6, -1, '#e3ddd0', { solid: false, style: 2 }); }, 46, 843, 0, 0, ['yacht', 24, 7, 15]);
  for (const [x, y, a, c] of [[112, 868, 1.57, '#d9372b'], [70, 879, 0, '#2f6fb0'], [331, 1605, 0.9, '#e7a52c'], [812, 1842, 0.9, '#2f8f6b'], [1113, 1905, 0, '#d9372b'], [1093, 1914, 1.57, '#2f6fb0'], [900, 1482, 1.57, '#e7a52c'], [98, 678, 1.57, '#2f8f6b'], [574, 1092, 0.4, '#d9372b']] as [number, number, number, string][]) add(k => speedboat(k, c), x, y, 0, a, ['speedboat', 8.6, 2.9, 24]);
  return { group, list };
}
