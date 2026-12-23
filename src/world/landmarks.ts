// The places people will fly straight to.
import * as THREE from 'three';
import { map, S, wx, wz, GROUND, rng, noise, fbm, smoothstep } from './geo';
import { heightAt } from './terrain';
import { solidMesh, collect } from './physics';
import { site, Theme } from './sites';
import { Kit } from './kit';
import { house } from './buildings';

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
  const gold = new THREE.MeshPhongMaterial({ color: '#e0a21e', specular: '#ffe9a8', shininess: 60, emissive: '#5a3500', emissiveIntensity: 0.35 });
  const dome = (r: number, dx: number, y: number, dz: number, sy = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, sy, 1), gold); m.position.set(x + dx, GROUND + y, z + dz); m.castShadow = true; g.add(m); };
  k.at(x, GROUND, z, 0, () => {
    k.box(92, 1.2, 92, 0, 0, 0, '#dfcfae'); for (let i = 0; i < 3; i++) k.box(24, 0.4, 1.4, 0, 0, 46.6 + i * 1.3, '#cbb891');
    k.box(62, 17, 62, 0, 1.2, 0, wall); k.box(66, 1.6, 66, 0, 17.6, 0, trim, { solid: false }); k.box(46, 6, 46, 0, 19, 0, wall);
    for (const [dx, dz, ry] of [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]]) k.at(dx * 31, 1.2, dz * 31, ry, () => {
      k.box(20, 21, 5, 0, 0, 1, wall); k.box(21.5, 1.4, 6, 0, 21, 1, trim, { solid: false });
      k.box(9, 11, 0.6, 0, 0, 3.6, '#4d3524', { solid: false }); k.geo(new THREE.CylinderGeometry(4.5, 4.5, 0.6, 24, 1, false, Math.PI / 2, Math.PI), 0, 11, 3.6, '#4d3524', [Math.PI / 2, 0, 0]);
      for (const s of [-1, 1]) for (const i of [0, 1]) { k.box(3.6, 8.5, 0.5, s * (16 + i * 7.5), 4, 0.1, '#6d5138', { solid: false }); k.geo(new THREE.CylinderGeometry(1.8, 1.8, 0.5, 16), s * (16 + i * 7.5), 12.5, 0.1, '#6d5138', [Math.PI / 2, 0, 0]); }
    });
    k.cyl(20, 21, 9, 0, 25, 0, wall, 36, false); for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.box(2.2, 5.4, 0.6, Math.sin(a) * 20.6, 27, Math.cos(a) * 20.6, '#5d8197', { ry: a, solid: false }); }
    k.cyl(21.6, 21.6, 1.3, 0, 33.6, 0, trim, 36, false);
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
      const tris: P3[] = [], stepY = (n: number) => 1.6 + (H * 0.72 * n) / N, stepR = (n: number) => inner + ((0.97 - inner) * n) / N;
      const seat = ['#b5382f', '#c4473a', '#a8332c'], alt = ['#2f5f9e', '#3a6cad', '#2a558f'];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, open = gate(i);
        if (!open) {
          k.face([at(inner, b, 0), at(inner, a, 0), at(inner, a, stepY(0)), at(inner, b, stepY(0))], '#e8e2d6');
          for (let n = 0; n < N; n++) {
            const y0 = stepY(n), y1 = stepY(n + 1), c = n > N * 0.62 ? alt[n % 3] : seat[(n + (i >> 3)) % 3];
            k.face([at(stepR(n), a, y0), at(stepR(n), b, y0), at(stepR(n + 1), b, y0), at(stepR(n + 1), a, y0)].reverse() as P3[], n % 6 === 5 ? '#d9d2c4' : c);
            k.face([at(stepR(n + 1), b, y0), at(stepR(n + 1), a, y0), at(stepR(n + 1), a, y1), at(stepR(n + 1), b, y1)], c);
          }
          const r0: P3 = at(inner, a, stepY(0)), r1 = at(inner, b, stepY(0)), r2 = at(0.97, b, stepY(N)), r3 = at(0.97, a, stepY(N)); tris.push(r0, r1, r2, r0, r2, r3);
          const f0 = at(inner, a, 0), f1 = at(inner, b, 0); tris.push(f0, f1, r1, f0, r1, r0);
        }
        // Facade, roof ring and gate lintels.
        const lo = open ? 6 : 0, w = Math.hypot(at(1, a, 0)[0] - at(1, b, 0)[0], at(1, a, 0)[2] - at(1, b, 0)[2]) / 3.4;
        k.face([at(1, b, lo), at(1, a, lo), at(1, a, H * 0.62), at(1, b, H * 0.62)], st.id === 'main' ? '#5f86b5' : '#c9c2b6', [[0, 0], [Math.max(1, Math.round(w)), 0], [Math.max(1, Math.round(w)), 3], [0, 3]], open ? 0 : 1);
        k.face([at(1.02, b, H * 0.62), at(1.02, a, H * 0.62), at(1.02, a, H), at(1.02, b, H)], '#e6dfd2'); k.face([at(1, b, H * 0.62), at(1, a, H * 0.62), at(1.02, a, H * 0.62), at(1.02, b, H * 0.62)], '#b9b2a5');
        k.face([at(1.02, a, H), at(0.78, a, H * 1.1), at(0.78, b, H * 1.1), at(1.02, b, H)], '#efe9dd'); k.face([at(0.78, b, H * 1.1), at(0.78, a, H * 1.1), at(0.78, a, H * 1.1 - 0.9), at(0.78, b, H * 1.1 - 0.9)], '#8f979c');
        tris.push(at(1, a, lo), at(1, b, lo), at(1, b, H), at(1, a, lo), at(1, b, H), at(1, a, H));
        if (open !== gate(i - 1)) for (let n = 0; n < N; n++) { const p0 = at(stepR(n), a, 0), p1 = at(stepR(n + 1), a, 0), y = stepY(n); k.face([p0, p1, [p1[0], y, p1[2]], [p0[0], y, p0[2]]], '#cfc7b8'); tris.push(p0, p1, [p1[0], y, p1[2]], p0, [p1[0], y, p1[2]], [p0[0], y, p0[2]]); }
      }
      k.solidTris(tris);
      const L = 2 * (wide ? RX : RZ) * inner * 0.86, W = 2 * (wide ? RZ : RX) * inner * 0.8;
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      pm.receiveShadow = true; pm.applyMatrix4(new THREE.Matrix4().makeRotationY(wide ? Math.PI / 2 : 0).setPosition(0, 0.12, 0).premultiply(k.frame)); g.add(pm);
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
export function cargoShip(k: Kit, R: () => number) {
  hull(k, 66, 14, 6.5, '#a83a2c', '#6d6a68'); for (const s of [-1, 1]) k.box(0.3, 1.2, 40, s * 7.02, 5.2, -9, '#2d2b2b', { solid: false });
  k.at(0, 5.3, 4, Math.PI / 2, () => containers(k, 3, 2.4, 3, R)); k.box(11, 9, 7, 0, 5.3, -25, '#f1ede4', { style: 1, solid: false }); k.box(13, 2.4, 6, 0, 14.3, -25, '#e3ddd0', { solid: false }); k.cyl(1.4, 1.6, 6, 0, 15, -28, '#b5402f', 10, false);
}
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
  for (const x of [1068, 1193]) { k.at(wx(x), 0, wz(1868), 0, () => deck(k, 40, 60, Y)); k.at(wx(x), GROUND, wz(1846), 0, () => wharfCrane(k, 34, 46)); }
  for (const [x, y, nx, nz, c] of [[962, 1806, 1, 3, '#2f5f9e'], [976, 1806, 1, 3, '#b5402f'], [990, 1812, 1, 3, '#d3b06c'], [962, 1829, 1, 3, '#b5402f'], [978, 1830, 1, 3, '#2f5f9e'], [1030, 1804, 3, 3, '#2f7a45'], [1030, 1822, 3, 3, '#b5402f'], [1030, 1842, 2, 3, '#2f5f9e'], [1100, 1838, 2, 3, '#2f5f9e'], [1138, 1838, 2, 3, '#b5402f'], [1172, 1804, 2, 3, '#b5402f'], [1160, 1838, 1, 3, '#2f5f9e'], [1212, 1804, 2, 3, '#2f7a45'], [1100, 1806, 2, 2, '#b5402f']] as any[]) k.at(wx(x), GROUND, wz(y), 0, () => containers(k, nx, 2.4, nz, R, c));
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
export type Boat = { obj: THREE.Object3D; x: number; z: number; r: number; s: number; ph: number; still?: number };
export function boats(mat: THREE.Material): { group: THREE.Group; list: Boat[] } {
  const group = new THREE.Group(), list: Boat[] = [], R = rng(77);
  const add = (make: (k: Kit) => void, x: number, y: number, r: number, still?: number) => { const k = new Kit(false); make(k); const obj = k.build(mat); obj.position.set(wx(x), 0, wz(y)); group.add(obj); list.push({ obj, x: wx(x), z: wz(y), r, s: (0.8 + R() * 0.5) * (R() < 0.5 ? -1 : 1), ph: R() * 6, still }); };
  add(sailboat, 65, 305, 30); add(sailboat, 632, 1350, 48); add(sailboat, 1075, 1525, 22); add(sailboat, 1150, 1502, 20); add(sailboat, 832, 1875, 26); add(sailboat, 1000, 1890, 0, 1.4); add(sailboat, 1410, 1862, 24);
  add(rowboat, 512, 280, 0, 0.5); add(rowboat, 545, 833, 0, 0.2); add(rowboat, 963, 1430, 0, 0.1); add(rowboat, 103, 822, 0, 1.6); add(k => { hull(k, 24, 7, 3, '#f1ede4', '#c99257'); k.box(5, 3, 9, 0, 2.6, -1, '#e3ddd0', { solid: false, style: 2 }); }, 46, 843, 0, 0);
  add(k => cargoShip(k, R), 1062, 1932, 0, Math.PI / 2); add(k => cargoShip(k, R), 1212, 1912, 0, Math.PI / 2); add(k => cargoShip(k, R), 1325, 1866, 0, 2.5);
  return { group, list };
}
