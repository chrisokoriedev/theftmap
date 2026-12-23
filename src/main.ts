import * as THREE from 'three';
import { initPhysics, world } from './world/physics';
import { map, S, wx, wz, toPx, toPy, clamp, rng } from './world/geo';
import { buildFields, paintGround, terrainMesh, terrainCollider, waterMesh, waterTime, heightAt, coast } from './world/terrain';
import { buildRoads } from './world/roads';
import { Kit, kitMaterial } from './world/kit';
import { Forest, treeTime } from './world/trees';
import { buildVillage, buildCities } from './world/buildings';
import * as L from './world/landmarks';
import { Input } from './play/input';
import { Drone, groundHit } from './play/drone';
import { Walker } from './play/walker';
import { Car, ChaseCam, nearestRoad } from './play/car';
import { loadVehicles } from './play/vehicles';
import { buildNet } from './play/roadnet';
import { Traffic, Mover } from './play/traffic';
import { loadPeople, People } from './play/people';
import { Interiors, loadFurniture, signBoards, Site } from './world/sites';
import { Hud, Mode } from './ui/hud';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const hud = new Hud({ mode: m => setMode(m), go: (x, y, n) => goTo(x, y, n) });
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.3, 14000);
const HAZE = new THREE.Color('#a9cfe4'); scene.fog = new THREE.Fog(HAZE, 900, 6000);
const SHADOW = 3072;
const SUN = new THREE.Vector3(-0.56, 0.7, 0.4).normalize();
const sun = new THREE.DirectionalLight('#fff0d0', 3.3); sun.castShadow = true; sun.shadow.mapSize.set(SHADOW, SHADOW); sun.shadow.normalBias = 0.6; sun.shadow.bias = -0.0004; scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#d3e8ff', '#a5a06a', 1.55));

let mode: Mode = 'drone', forest: Forest, drone: Drone, walker: Walker, car: Car, chase: ChaseCam, cars: Car[] = [], traffic: Traffic, people: People, places: Interiors, boats: L.Boat[] = [], sky: THREE.Mesh, clouds: THREE.Group, input: Input, dpr = Math.min(devicePixelRatio, 1.75);

function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun; void main(){ vec3 n = normalize(d); float h = clamp(n.y,0.,1.); vec3 c = mix(vec3(0.40,0.62,0.78), vec3(0.08,0.26,0.56), pow(h,0.55)); float s = max(dot(n,sun),0.); c += vec3(1.,.78,.45)*(pow(s,700.)*3. + pow(s,9.)*.16); gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
    }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), m); s.renderOrder = -1; s.frustumCulled = false; return s;
}
function makeClouds() {
  const g = new THREE.Group(), R = rng(8), geo = new THREE.IcosahedronGeometry(1, 2), mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#b4c6d3', emissiveIntensity: 0.5 });
  // Ringed around the coast, as in the picture, so they frame the map instead of hiding it.
  const spots = [[-190, 620], [-250, 800], [-150, 1420], [-260, 1560], [780, -170], [1010, -210], [1300, -260], [-210, 40], [1760, 850], [1800, 1040], [1760, 380], [1720, 1980], [-330, 1160], [1800, 1480], [170, -240]], blobs: THREE.Matrix4[] = [], q = new THREE.Quaternion();
  for (const [x, y] of spots) {
    const h = 260 + R() * 160, a = R() * 3, L = 150 + R() * 130;
    for (let i = 0; i < 26; i++) { // a flat base with taller puffs towards the middle
      const t = R() * 2 - 1, u = R() * 2 - 1, mid = Math.max(0, 1 - t * t - u * u * 0.6), r = 20 + mid * 44 * (0.6 + R() * 0.6), ox = t * L, oz = u * L * 0.42;
      blobs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx(x) + Math.cos(a) * ox - Math.sin(a) * oz, h + r * 0.45 + mid * R() * 26, wz(y) + Math.sin(a) * ox + Math.cos(a) * oz), q, new THREE.Vector3(r * 1.2, r * 0.8, r * 1.1)));
    }
  }
  const m = new THREE.InstancedMesh(geo, mat, blobs.length); blobs.forEach((b, i) => m.setMatrixAt(i, b)); g.add(m); return g;
}

const pause = () => new Promise(r => setTimeout(r, 0));
async function boot() {
  const step = async (p: number, t: string) => { hud.progress(p, t); await pause(); };
  await step(0.05, 'Waking the physics'); await initPhysics(); sky = makeSky();
  const pm = new THREE.PMREMGenerator(renderer), skyScene = new THREE.Scene(); skyScene.add(sky); const env = pm.fromScene(skyScene, 0, 1, 20000).texture; pm.dispose();
  const models = Promise.all([loadVehicles(env), loadPeople(), loadFurniture()]);
  await step(0.15, 'Raising the coastline'); buildFields(); terrainCollider();
  await step(0.35, 'Painting the ground'); const paint = paintGround(); scene.add(terrainMesh(paint, renderer.capabilities.getMaxAnisotropy())); hud.buildAtlas(paint);
  scene.add(waterMesh(), sky, (clouds = makeClouds()));
  await step(0.5, 'Laying roads and bridges'); const kit = new Kit(), mat = kitMaterial(); scene.add(buildRoads(kit));
  await step(0.6, 'Building the village and cities'); buildVillage(kit); buildCities(kit);
  await step(0.7, 'Placing the landmarks'); scene.add(L.zumaRock(), L.goldenDome(kit), L.stadiums(kit)); L.airport(kit); L.harbours(kit); L.industry(kit); L.resort(kit); L.desertAndCamp(kit); const city = kit.build(mat); scene.add(city, signBoards());
  const b = L.boats(mat); scene.add(b.group); boats = b.list;
  await step(0.82, 'Planting the forests'); forest = new Forest(); scene.add(forest.group);
  await step(0.94, 'Waking the city'); await models; world.step(); buildNet(); traffic = new Traffic(110); scene.add(traffic.group); people = new People(); people.update(0.016, camera.position, null); scene.add(people.crowd.mesh, people.indoor.mesh); places = new Interiors(scene, city, mat, people); walker = new Walker(scene);
  const PARK: [number, number, string][] = [[872, 372, 'sedan-sports'], [905, 812, 'taxi'], [300, 511, 'suv'], [340, 1677, 'hatchback-sports'], [1000, 1779, 'truck'], [700, 1116, 'van'], [1300, 1103, 'suv-luxury'], [560, 1618, 'sedan-sports'], [50, 1788, 'truck-flat'], [740, 524, 'sedan'], [830, 1215, 'hatchback-sports'], [690, 1642, 'suv-luxury']];
  cars = PARK.map(([x, y, c]) => { const p = nearestRoad(wx(x), wz(y)), side = 8.4; return new Car(scene, c, '#ffffff', p.x + Math.cos(p.ry) * -side, p.z + Math.sin(p.ry) * side, p.ry); });
  car = cars[0]; chase = new ChaseCam(); drone = new Drone(); input = new Input(canvas); resize(); setMode('drone');
  await step(1, 'Ready'); renderer.compile(scene, camera); hud.ready(); renderer.setAnimationLoop(frame);
}

function focusPoint() { // where the player is looking or standing
  if (mode === 'walk') return { x: walker.pos.x, z: walker.pos.z, yaw: walker.yaw };
  if (mode === 'drive') return { x: car.pos.x, z: car.pos.z, yaw: car.heading() + Math.PI };
  const h = groundHit(new THREE.Ray(camera.position.clone(), camera.getWorldDirection(new THREE.Vector3()))) ?? camera.position; return { x: h.x, z: h.z, yaw: drone.yaw };
}
function dry(x: number, z: number) { return coast.sample(toPx(x), toPy(z)) > 1; }

function setMode(m: Mode, at?: { x: number; z: number; yaw: number }) {
  if (!drone) return;
  const p = at ?? focusPoint(), prev = mode;
  if (prev === 'drive' && m !== 'drive') car.leave();
  if (m === 'drone') { if (prev !== 'drone') { drone.pos.copy(camera.position); drone.yaw = camera.rotation.y; drone.pitch = camera.rotation.x; drone.flyTo(camera.position.clone().add(new THREE.Vector3(Math.sin(drone.yaw) * 45, 40, Math.cos(drone.yaw) * 45)), drone.yaw, -0.5, 1.3); } walker.hide(); input.release(); }
  if (m === 'walk' && (prev !== 'walk' || at)) {
    if (prev === 'drive' && !at) { const h = car.heading(); walker.spawn(car.pos.x + Math.cos(h) * 2.1, car.pos.z - Math.sin(h) * 2.1, chase.yaw, car.pos.y - 0.7); }
    else if (dry(p.x, p.z) || at) walker.spawn(p.x, p.z, p.yaw);
    else { const r = nearestRoad(p.x, p.z); walker.spawn(r.x, r.z, p.yaw); hud.toast('That was open water, so you start on the nearest road'); }
  }
  if (m === 'drive' && (prev !== 'drive' || at)) {
    const near = nearestCar(p.x, p.z), rider = prev === 'walk' && !at ? traffic.nearest(p.x, p.z, 6) : null;
    if (rider && (!near || near.d > 6)) car = take(rider);
    else if (at || !near || near.d > 14) { const r = nearestRoad(p.x, p.z); car.place(r.x + Math.cos(r.ry) * -3, r.z + Math.sin(r.ry) * 3, r.ry); } else car = near.car;
    walker.hide(); car.enter(); chase.reset(car);
  }
  mode = m; input.lockable = m !== 'drone'; hud.mode(m); if (m !== 'drive') { camera.fov = 55; camera.updateProjectionMatrix(); }
}
/** Turn a traffic vehicle into a free one the player can drive or shove. */
function take(m: Mover) {
  const c = new Car(scene, m.v.name, m.tint, m.x, m.z, m.ry); c.enter(); c.body.setLinvel({ x: Math.sin(m.ry) * m.speed, y: 0, z: Math.cos(m.ry) * m.speed }, true); traffic.remove(m, camera.position); cars.push(c);
  if (cars.length > 22) { const spare = cars.filter(o => o !== c && o !== car).sort((a, b) => b.pos.distanceToSquared(c.pos) - a.pos.distanceToSquared(c.pos))[0]; spare.dispose(); cars.splice(cars.indexOf(spare), 1); }
  return c;
}
function crash() { // a hard knock frees the other vehicle so it spins off instead of acting like a wall
  if (Math.abs(car.speed) < 6) return; const m = traffic.nearest(car.pos.x, car.pos.z, 7); if (!m) return;
  const h = car.heading(), dx = m.x - car.pos.x, dz = m.z - car.pos.z, f = dx * Math.sin(h) + dz * Math.cos(h), s = dx * Math.cos(h) - dz * Math.sin(h);
  if (Math.abs(f) < (car.v.l + m.v.l) / 2 + 0.7 && Math.abs(s) < (car.v.w + m.v.w) / 2 + 0.3) take(m).shove();
}
function nearestCar(x: number, z: number) { let b: { car: Car; d: number } | null = null; for (const c of cars) { const d = Math.hypot(c.pos.x - x, c.pos.z - z); if (!b || d < b.d) b = { car: c, d }; } return b; }

function goTo(px: number, py: number, name?: string) {
  const x = wx(px), z = wz(py), p = name && map.places.find((q: any) => q.name === name);
  if (mode === 'drone') { if (p) { const lx = wx(p.look[0]), lz = wz(p.look[1]), a = Math.atan2(x - lx, z - lz), d = 330; drone.lookAt(lx, 45, lz, new THREE.Vector3(lx + Math.sin(a) * d, 190, lz + Math.cos(a) * d), 2.4); } else drone.lookAt(x, 0, z, new THREE.Vector3(x, 260, z + 260), 2.2); return; }
  const yaw = p ? Math.atan2(-(wx(p.look[0]) - x), -(wz(p.look[1]) - z)) : 0;
  if (!p && !dry(x, z)) { hud.toast('That spot is water. Pick somewhere on land'); return; }
  setMode(mode, { x, z, yaw });
}

function useLift(s: Site, now: number) {
  hud.lift(s.name, places.stops(s), now, n => hud.fade(() => { const r = places.ride(s, n); world.step(); walker.spawn(r.pos.x, r.pos.z, r.yaw, r.pos.y); }));
}
/** What E would do here, if anything. */
function nearby(): { text: string; go: () => void } | null {
  if (mode !== 'walk') return null; const p = places.prompt(walker.pos); if (p) return { text: p.text, go: () => useLift(p.site, p.act === 'roof' ? -1 : places.open!.n) };
  return null;
}

function resize() { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

let lastExt = 0, shadowT = 0;
let last = performance.now(), slow = 0, quick = 0, lodT = 0;
function frame(now: number) {
  const raw = (now - last) / 1000, dt = clamp(raw, 0.001, 0.05); last = now; tick(dt, now / 1000);
  // Drop resolution on slow machines, raise it again when there is headroom.
  if (raw < 0.2) { slow = raw > 1 / 38 ? slow + raw : Math.max(0, slow - raw * 2); quick = raw < 1 / 57 ? quick + raw : 0; }
  if (slow > 1.5 && dpr > 0.65) { dpr = Math.max(0.65, dpr * 0.82); slow = 0; resize(); } else if (quick > 8 && dpr < Math.min(devicePixelRatio, 1.75)) { dpr = Math.min(devicePixelRatio, 1.75, dpr * 1.15); quick = 0; resize(); }
}
function tick(dt: number, time: number) {
  if (input.pressed('KeyM')) hud.atlas(!hud.atlasOpen); if (input.pressed('Escape')) { hud.atlas(false); hud.closeLift(); }
  const use = nearby(); hud.ask(use && !hud.liftOpen ? use.text : ''); if (use && input.pressed('KeyE')) hud.liftOpen ? hud.closeLift() : use.go();
  if (!hud.atlasOpen && !hud.liftOpen) {
    if (input.pressed('Digit1')) setMode('drone'); if (input.pressed('Digit2')) setMode('walk'); if (input.pressed('Digit3')) setMode('drive');
    if (mode === 'drone' && input.pressed('KeyT')) drone.overview();
    if (mode === 'drive' && input.pressed('KeyR')) { car.toRoad(); chase.reset(car); }
    if (input.pressed('KeyF')) { if (mode === 'drive') setMode('walk'); else if (mode === 'walk') { const n = nearestCar(walker.pos.x, walker.pos.z); if ((n && n.d < 6) || traffic.nearest(walker.pos.x, walker.pos.z, 6)) setMode('drive'); else hud.toast('No car close enough. Press 3 to bring one here'); } }
  }
  if (mode === 'walk' && !hud.liftOpen) walker.move(dt, input); places.update(dt, mode === 'walk' ? walker.pos : null);
  const n = dt > 1 / 45 ? 2 : 1; for (let i = 0; i < n; i++) { for (const c of cars) if (c.update(dt / n, c === car && mode === 'drive' ? input : null)) hud.toast('Pulled your car out of the water'); world.timestep = dt / n; world.step(); }
  if (mode === 'drive') crash(); for (const c of cars) c.sync(camera.position);
  const me = mode === 'walk' ? { x: walker.pos.x, z: walker.pos.z, r: 0.5, v: walker.speed, car: false } : mode === 'drive' ? { x: car.pos.x, z: car.pos.z, r: car.v.l / 2, v: Math.abs(car.speed), car: true } : null;
  traffic.update(dt, mode === 'drone' ? camera.position : mode === 'walk' ? walker.pos : car.pos, me); people.update(dt, camera.position, me);
  if (mode === 'drone') drone.update(dt, input, camera); else if (mode === 'walk') walker.camera(dt, camera); else chase.update(dt, input, car, camera);

  waterTime.value = treeTime.value = time;
  for (const b of boats) { const a = b.ph + time * 0.035 * b.s; if (b.r) { b.obj.position.x = b.x + Math.cos(a) * b.r * S; b.obj.position.z = b.z + Math.sin(a) * b.r * S; b.obj.rotation.y = -a + (b.s < 0 ? Math.PI : 0); } else b.obj.rotation.y = b.still ?? 0; b.obj.position.y = Math.sin(time * 0.9 + b.ph) * 0.16; b.obj.rotation.z = Math.sin(time * 0.7 + b.ph) * 0.02; }
  clouds.position.x = Math.sin(time * 0.006) * 90; clouds.visible = true; sky.position.copy(camera.position);

  // Shadows, near plane and haze all scale with how high the camera is.
  const cp = camera.position, alt = Math.max(1, cp.y - Math.max(0, heightAt(cp.x, cp.z))), look = mode === 'drone' ? groundHit(new THREE.Ray(cp.clone(), camera.getWorldDirection(new THREE.Vector3()))) : null;
  const f = mode === 'drone' ? look && look.distanceTo(cp) < alt * 5 + 60 ? look : cp.clone().addScaledVector(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), alt * 1.5) : mode === 'walk' ? walker.pos : car.pos;
  const ext = clamp(1.25 ** Math.ceil(Math.log(mode === 'drone' ? alt * 1.5 + 130 : 100) / Math.log(1.25)), 80, 2100), sc = sun.shadow.camera, texel = (ext * 2) / SHADOW;
  if (sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 10; sc.far = ext * 3 + 1500; sc.updateProjectionMatrix(); sun.shadow.normalBias = clamp(texel * 1.6, 0.05, 2.2); }
  const snap = texel * 32, tx = Math.round(clamp(f.x, -1500, 1500) / snap) * snap, tz = Math.round(clamp(f.z, -1900, 1900) / snap) * snap;
  // The shadow pass is the costly part from high up, so redraw it only when something it shows has moved.
  const still = tx === sun.target.position.x && tz === sun.target.position.z && ext === lastExt; lastExt = ext; shadowT += 1;
  renderer.shadowMap.needsUpdate = !still || (mode !== 'drone' ? true : shadowT % 30 === 0);
  sun.target.position.set(tx, 0, tz); sun.position.copy(sun.target.position).addScaledVector(SUN, ext * 1.5 + 700);
  camera.near = clamp(alt * 0.03, 0.12, 30); camera.updateProjectionMatrix(); const fog = scene.fog as THREE.Fog; fog.near = 700 + alt * 1.3; fog.far = 5200 + alt * 3.2;
  if ((lodT -= dt) < 0) { lodT = 0.2; forest.update(cp); }
  const yaw = mode === 'drone' ? drone.yaw : mode === 'walk' ? walker.face - Math.PI : car.heading() + Math.PI, w = mode === 'drone' ? cp : mode === 'walk' ? walker.pos : car.pos; hud.frame(mode, w.x, mode === 'drone' ? cp.y : w.y, w.z, yaw, car.speed, f.x, f.z);
  renderer.render(scene, camera); input.end();
}

boot().catch(e => { console.error(e); hud.progress(1, 'Could not start: ' + (e?.message ?? e)); });
if (import.meta.env.DEV) (window as any).game = { tick, setMode, goTo, renderer, scene, camera, frame, heightAt, get mode() { return mode; }, get drone() { return drone; }, get walker() { return walker; }, get car() { return car; }, get cars() { return cars; }, get traffic() { return traffic; }, get people() { return people; }, get places() { return places; }, hud, get input() { return input; }, get forest() { return forest; }, get dpr() { return dpr; }, wx, wz, world: () => world };
