import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { loadSurfaces } from './world/surfaces';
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
import { Matchday, grounds } from './play/match';
import { Interiors, loadFurniture, signBoards, Site, sites, doorOf } from './world/sites';
import { Hud, Mode } from './ui/hud';
import { Craft, Ride } from './play/craft';
import { linkAt } from './world/links';
import { buildStreets } from './world/streets';
import { loadDetail } from './world/detail';
import { Meadow } from './world/meadow';
import { Sound } from './play/sound';
import { buildDetails, motes, glowTime } from './world/details';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const hud = new Hud({ mode: m => setMode(m), go: (x, y, n) => goTo(x, y, n) });
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.3, 14000);
const HAZE = new THREE.Color('#b6d0e2'); scene.fog = new THREE.Fog(HAZE, 900, 6400);
const SHADOW = 3072;
const SUN = new THREE.Vector3(-0.56, 0.7, 0.4).normalize();
const sun = new THREE.DirectionalLight('#fff1d6', 3.9); sun.castShadow = true; sun.shadow.mapSize.set(SHADOW, SHADOW); sun.shadow.normalBias = 0.6; sun.shadow.bias = -0.0004; scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#d9e9ff', '#9a8f74', 0.72));
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.55, 0.95); composer.addPass(bloom); composer.addPass(new OutputPass());

let mode: Mode = 'drone', forest: Forest, drone: Drone, walker: Walker, car: Car, chase: ChaseCam, cars: Car[] = [], traffic: Traffic, people: People, places: Interiors, matchday: Matchday, boats: L.Boat[] = [], craft: Craft | null = null, meadow: Meadow, sky: THREE.Texture, input: Input, dpr = Math.min(devicePixelRatio, 1.75);
const SKY_TURN = -1.9;
/** The reference project's Poly Haven sky (CC0) gives the panorama, the reflections and the environment light. */
async function loadSky() {
  const buf = await (await fetch('/textures/sky.hdr')).arrayBuffer();
  const hdr: any = new HDRLoader().parse(buf);
  const tex = new THREE.DataTexture(hdr.data, hdr.width, hdr.height, THREE.RGBAFormat, hdr.type);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.flipY = true; tex.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromEquirectangular(tex).texture; pm.dispose();
  return { tex, env };
}

const sound = new Sound();
const pause = () => new Promise(r => setTimeout(r, 0));
async function boot() {
  const step = async (p: number, t: string) => { hud.progress(p, t); await pause(); };
  await step(0.05, 'Waking the physics'); await initPhysics();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const [skyData] = await Promise.all([loadSky(), loadSurfaces(aniso)]);
  sky = skyData.tex; scene.background = sky; scene.backgroundRotation = new THREE.Euler(0, SKY_TURN, 0);
  scene.environment = skyData.env; scene.environmentIntensity = 0.75; scene.environmentRotation = new THREE.Euler(0, SKY_TURN, 0);
  const env = skyData.env;
  const models = Promise.all([loadVehicles(env), loadPeople(), loadFurniture(), loadDetail(aniso)]);
  await step(0.15, 'Raising the coastline'); buildFields(); terrainCollider();
  await step(0.35, 'Painting the ground'); const paint = paintGround(); scene.add(terrainMesh(paint, aniso)); hud.buildAtlas(paint);
  scene.add(waterMesh(SUN));
  await step(0.5, 'Laying roads and bridges'); const kit = new Kit(), mat = kitMaterial(); scene.add(buildRoads(kit));
  await step(0.6, 'Building the village and cities'); buildVillage(kit); buildCities(kit); scene.add(buildStreets(kit)); meadow = new Meadow(paint); scene.add(meadow.mesh);
  await step(0.7, 'Placing the landmarks'); scene.add(L.zumaRock(), L.goldenDome(kit), L.stadiums(kit)); L.airport(kit); L.harbours(kit); L.freighters(kit); L.industry(kit); L.resort(kit); L.desertAndCamp(kit); buildDetails(kit); scene.add(motes()); const city = kit.build(mat); scene.add(city, signBoards());
  const b = L.boats(mat); scene.add(b.group); boats = b.list;
  await step(0.82, 'Planting the forests'); forest = new Forest(); scene.add(forest.group);
  await step(0.94, 'Waking the city'); await models; world.step(); buildNet(); traffic = new Traffic(110); scene.add(traffic.group); people = new People(); people.update(0.016, camera.position, null); scene.add(people.crowd.mesh, people.indoor.mesh); places = new Interiors(scene, city, mat, people); matchday = new Matchday(scene, people); walker = new Walker(scene);
  const PARK: [number, number, string][] = [[872, 372, 'sedan-sports'], [905, 812, 'taxi'], [300, 511, 'suv'], [340, 1677, 'hatchback-sports'], [1000, 1779, 'truck'], [700, 1116, 'van'], [1300, 1103, 'suv-luxury'], [560, 1618, 'sedan-sports'], [50, 1788, 'truck-flat'], [740, 524, 'sedan'], [830, 1215, 'hatchback-sports'], [690, 1642, 'suv-luxury']];
  cars = PARK.map(([x, y, c]) => { const p = nearestRoad(wx(x), wz(y)), side = 8.4; return new Car(scene, c, '#ffffff', p.x + Math.cos(p.ry) * -side, p.z + Math.sin(p.ry) * side, p.ry); });
  car = cars[0]; chase = new ChaseCam(); drone = new Drone(); input = new Input(canvas); resize(); setMode('drone');
  await step(1, 'Ready'); renderer.compile(scene, camera); hud.ready(); renderer.setAnimationLoop(frame);
}

const ride = (): Ride => craft ?? car;
function focusPoint() { // where the player is looking or standing
  if (mode === 'walk') return { x: walker.pos.x, z: walker.pos.z, yaw: walker.yaw };
  if (mode === 'drive') return { x: ride().pos.x, z: ride().pos.z, yaw: ride().heading() + Math.PI };
  const h = groundHit(new THREE.Ray(camera.position.clone(), camera.getWorldDirection(new THREE.Vector3()))) ?? camera.position; return { x: h.x, z: h.z, yaw: drone.yaw };
}
function dry(x: number, z: number) { return coast.sample(toPx(x), toPy(z)) > 1; }

function setMode(m: Mode, at?: { x: number; z: number; yaw: number }) {
  if (!drone) return;
  const p = at ?? focusPoint(), prev = mode;
  const off = craft && (m !== 'drive' || at) ? craft : null; if (off) { off.leave(); craft = null; } else if (prev === 'drive' && m !== 'drive') car.leave();
  if (m === 'drone') { if (prev !== 'drone') { drone.pos.copy(camera.position); drone.yaw = camera.rotation.y; drone.pitch = camera.rotation.x; drone.flyTo(camera.position.clone().add(new THREE.Vector3(Math.sin(drone.yaw) * 45, 40, Math.cos(drone.yaw) * 45)), drone.yaw, -0.5, 1.3); } walker.hide(); input.release(); }
  if (m === 'walk' && (prev !== 'walk' || at)) {
    if (off && !at) { const l = off.landing(); walker.spawn(l.x, l.z, chase.yaw, l.y); }
    else if (prev === 'drive' && !at) { const h = car.heading(); walker.spawn(car.pos.x + Math.cos(h) * 2.1, car.pos.z - Math.sin(h) * 2.1, chase.yaw, car.pos.y - 0.7); }
    else if (dry(p.x, p.z) || at) walker.spawn(p.x, p.z, p.yaw);
    else { const r = nearestRoad(p.x, p.z); walker.spawn(r.x, r.z, p.yaw); hud.toast('That was open water, so you start on the nearest road'); }
  }
  const bo = m === 'drive' && prev === 'walk' && !at ? nearestBoat() : null;
  if (bo) { walker.hide(); craft = new Craft(bo, scene); chase.reset(craft); chase.dist = bo.l * 0.7 + 6; hud.toast(`You took the ${bo.name}`); }
  else if (m === 'drive' && (prev !== 'drive' || at)) {
    chase.dist = 8.5;
    const near = nearestCar(p.x, p.z), rider = prev === 'walk' && !at ? traffic.nearest(p.x, p.z, 6) : null;
    if (rider && (!near || near.d > 6)) car = take(rider);
    else if (at || !near || near.d > 14) { const r = nearestRoad(p.x, p.z); car.place(r.x + Math.cos(r.ry) * -3, r.z + Math.sin(r.ry) * 3, r.ry); } else car = near.car;
    walker.hide(); car.enter(); chase.reset(car);
  }
  mode = m; input.lockable = m !== 'drone'; hud.mode(m, !!craft); if (m !== 'drive') { camera.fov = 55; camera.updateProjectionMatrix(); }
}
/** Turn a traffic vehicle into a free one the player can drive or shove. */
function take(m: Mover) {
  const c = new Car(scene, m.v.name, m.tint, m.x, m.z, m.ry, m.y); c.enter(); c.body.setLinvel({ x: Math.sin(m.ry) * m.speed, y: 0, z: Math.cos(m.ry) * m.speed }, true); traffic.remove(m, camera.position); cars.push(c);
  if (cars.length > 22) { const spare = cars.filter(o => o !== c && o !== car).sort((a, b) => b.pos.distanceToSquared(c.pos) - a.pos.distanceToSquared(c.pos))[0]; spare.dispose(); cars.splice(cars.indexOf(spare), 1); }
  return c;
}
function crash() { // a hard knock frees the other vehicle so it spins off instead of acting like a wall
  if (Math.abs(car.speed) < 6) return; const m = traffic.nearest(car.pos.x, car.pos.z, 7); if (!m) return;
  const h = car.heading(), dx = m.x - car.pos.x, dz = m.z - car.pos.z, f = dx * Math.sin(h) + dz * Math.cos(h), s = dx * Math.cos(h) - dz * Math.sin(h);
  if (Math.abs(f) < (car.v.l + m.v.l) / 2 + 0.7 && Math.abs(s) < (car.v.w + m.v.w) / 2 + 0.3) take(m).shove();
}
function nearestBoat() { let b: L.Boat | null = null, d = 1e9; for (const o of boats) { const q = Math.hypot(o.obj.position.x - walker.pos.x, o.obj.position.z - walker.pos.z) - o.l * 0.5; if (q < 4.5 && q < d && walker.pos.y < 6) { d = q; b = o; } } const c = b && nearestCar(walker.pos.x, walker.pos.z); return c && c.d < d ? null : b; }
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
  if (craft) { const c = craft, l = linkAt(c.pos, 5); return l && l.to.y > 3 ? { text: l.text, go: () => hud.fade(() => { setMode('walk'); walker.spawn(l.to.x, l.to.z, walker.yaw, l.to.y); }) } : null; }
  if (mode !== 'walk') return null; const p = places.prompt(walker.pos); if (p) return { text: p.text, go: () => useLift(p.site, p.act === 'roof' ? -1 : places.open!.n) };
  const l = linkAt(walker.pos); if (l) return { text: l.text, go: () => hud.fade(() => walker.spawn(l.to.x, l.to.z, walker.yaw, l.to.y)) };
  return null;
}

let heard = false, knock = 0;
function hear(dt: number) {
  const c = camera.position, px = toPx(c.x), py = toPy(c.z), shore = Math.abs(coast.sample(px, py)), high = Math.max(0, c.y - 8), inn = !!places.inside, town = Math.max(...[[893, 700, 330], [560, 1660, 300], [1055, 1060, 170]].map(([x, y, r]) => clamp(1.3 - Math.hypot(px - x, py - y) / r, 0, 1))), g = matchday.inside, now = matchday.now, r = ride(), ground = g ? Math.hypot(c.x - g.x, c.z - g.z) : 1e9;
  if (mode === 'drive' && !craft) { const dv = knock - Math.abs(car.speed); if (dv > 5) sound.crash(dv); knock = Math.abs(car.speed); } else knock = 0;
  if (now?.kicked) { now.kicked = false; if (ground < 160) sound.kick(); } if (now && now.goal !== heard) { heard = now.goal; if (heard && ground < 260) sound.whistle(); }
  sound.update(dt, { mode, boat: !!craft, speed: mode === 'walk' ? walker.speed : mode === 'drive' ? r.speed : 0, throttle: Math.abs(input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp'])), grounded: walker.grounded, run: walker.speed > 3.4, sea: clamp(1 - shore / 140, 0, 1) || (coast.sample(px, py) < 0 ? 0.6 : 0), city: town, wood: clamp(1 - town, 0, 1), crowd: g ? clamp(1.25 - ground / 330, 0, 1) : 0, cheer: now ? Math.max(now.goal ? 1 : 0, now.excite) : 0, indoors: inn, high });
}

function resize() { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(dpr); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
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
    if (mode === 'drive' && !craft && input.pressed('KeyR')) { car.toRoad(); chase.reset(car); }
    if (input.pressed('KeyN')) hud.toast(sound.toggle() ? 'Sound on' : 'Sound off'); if (input.pressed('KeyH') && mode === 'drive') sound.horn();
    if (input.pressed('KeyF')) { if (mode === 'drive') setMode('walk'); else if (mode === 'walk') { const n = nearestCar(walker.pos.x, walker.pos.z); if (nearestBoat() || (n && n.d < 6) || traffic.nearest(walker.pos.x, walker.pos.z, 6)) setMode('drive'); else hud.toast('Nothing to get into here. Press 3 to bring a car'); } }
  }
  if (mode === 'walk' && !hud.liftOpen) walker.move(dt, input); places.update(dt, mode === 'walk' ? walker.pos : null);
  const n = dt > 1 / 45 ? 2 : 1; for (let i = 0; i < n; i++) { for (const c of cars) if (c.update(dt / n, c === car && mode === 'drive' && !craft ? input : null)) hud.toast('Pulled your car out of the water'); world.timestep = dt / n; world.step(); }
  if (craft) craft.update(dt, input); else if (mode === 'drive') crash(); for (const c of cars) c.sync(camera.position);
  const me = mode === 'walk' ? { x: walker.pos.x, z: walker.pos.z, r: 0.5, v: walker.speed, car: false } : mode === 'drive' ? { x: ride().pos.x, z: ride().pos.z, r: craft ? 2 : car.v.l / 2, v: Math.abs(ride().speed), car: true } : null;
  traffic.update(dt, mode === 'drone' ? camera.position : mode === 'walk' ? walker.pos : ride().pos, me); matchday.update(dt, time, me ?? focusPoint(), camera.position, mode === 'walk' ? { x: walker.pos.x, y: walker.pos.y, z: walker.pos.z, face: walker.face, v: walker.speed } : null); people.update(dt, camera.position, me); hear(dt); glowTime.value = time; meadow.update(camera.position, time); hud.score(matchday.now && Math.hypot(camera.position.x - matchday.inside!.x, camera.position.z - matchday.inside!.z) < 260 ? { home: matchday.inside!.home, away: matchday.inside!.away, a: matchday.now.score[0], b: matchday.now.score[1], min: matchday.now.minute(), goal: matchday.now.goal } : null);
  if (mode === 'drone') drone.update(dt, input, camera); else if (mode === 'walk') walker.camera(dt, camera); else chase.update(dt, input, ride(), camera);

  waterTime.value = treeTime.value = time;
  for (const b of boats) { if (b.taken) continue; const a = b.ph + time * 0.035 * b.s; if (b.r) { b.obj.position.x = b.x + Math.cos(a) * b.r * S; b.obj.position.z = b.z + Math.sin(a) * b.r * S; b.obj.rotation.y = -a + (b.s < 0 ? Math.PI : 0); } else b.obj.rotation.y = b.still ?? 0; b.obj.position.y = Math.sin(time * 0.9 + b.ph) * 0.16; b.obj.rotation.z = Math.sin(time * 0.7 + b.ph) * 0.02; }

  // Shadows, near plane and haze all scale with how high the camera is.
  const cp = camera.position, alt = Math.max(1, cp.y - Math.max(0, heightAt(cp.x, cp.z))), look = mode === 'drone' ? groundHit(new THREE.Ray(cp.clone(), camera.getWorldDirection(new THREE.Vector3()))) : null;
  const f = mode === 'drone' ? look && look.distanceTo(cp) < alt * 5 + 60 ? look : cp.clone().addScaledVector(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), alt * 1.5) : mode === 'walk' ? walker.pos : ride().pos;
  const ext = clamp(1.25 ** Math.ceil(Math.log(mode === 'drone' ? alt * 1.5 + 130 : 100) / Math.log(1.25)), 80, 2100), sc = sun.shadow.camera, texel = (ext * 2) / SHADOW;
  if (sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 10; sc.far = ext * 3 + 1500; sc.updateProjectionMatrix(); sun.shadow.normalBias = clamp(texel * 1.6, 0.05, 2.2); }
  const snap = texel * 32, tx = Math.round(clamp(f.x, -1500, 1500) / snap) * snap, tz = Math.round(clamp(f.z, -1900, 1900) / snap) * snap;
  // The shadow pass is the costly part from high up, so redraw it only when something it shows has moved.
  const still = tx === sun.target.position.x && tz === sun.target.position.z && ext === lastExt; lastExt = ext; shadowT += 1;
  renderer.shadowMap.needsUpdate = !still || (mode !== 'drone' ? true : shadowT % 30 === 0);
  sun.target.position.set(tx, 0, tz); sun.position.copy(sun.target.position).addScaledVector(SUN, ext * 1.5 + 700);
  camera.near = clamp(alt * 0.03, 0.12, 30); camera.updateProjectionMatrix(); const fog = scene.fog as THREE.Fog; fog.near = 700 + alt * 1.3; fog.far = 5200 + alt * 3.2;
  if ((lodT -= dt) < 0) { lodT = 0.2; forest.update(cp); }
  const yaw = mode === 'drone' ? drone.yaw : mode === 'walk' ? walker.face - Math.PI : ride().heading() + Math.PI, w = mode === 'drone' ? cp : mode === 'walk' ? walker.pos : ride().pos; hud.frame(mode, w.x, mode === 'drone' ? cp.y : w.y, w.z, yaw, ride().speed, f.x, f.z);
  composer.render(dt); input.end();
}

boot().catch(e => { console.error(e); hud.progress(1, 'Could not start: ' + (e?.message ?? e)); });
if (import.meta.env.DEV) (window as any).game = { tick, setMode, goTo, renderer, scene, camera, frame, heightAt, get mode() { return mode; }, get drone() { return drone; }, get walker() { return walker; }, get car() { return car; }, get craft() { return craft; }, get boats() { return boats; }, get cars() { return cars; }, get traffic() { return traffic; }, get people() { return people; }, get places() { return places; }, get matchday() { return matchday; }, get meadow() { return meadow; }, sound, hud, get input() { return input; }, get forest() { return forest; }, get dpr() { return dpr; }, wx, wz, world: () => world, sites, grounds, doorOf, THREE };
