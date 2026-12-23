// Test helpers, loaded by hand while developing: steps the game without waiting for real time.
const until = async (f, ms) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await new Promise(r => setTimeout(r, 120)); return f(); };
window.ready = () => until(() => window.game && game.input && !document.querySelector('.load'), 30000);
window.sim = (s, keys = [], each) => { const g = game, d = g.renderer.render; g.renderer.render = () => {}; let t = window.__t ?? performance.now() / 1000; keys.forEach(k => g.input.keys.add(k)); for (let i = 0; i < s * 60; i++) { each?.(i); g.tick(1 / 60, (t += 1 / 60)); } keys.forEach(k => g.input.keys.delete(k)); g.renderer.render = d; g.tick(1 / 60, (t += 1 / 60)); window.__t = t; };
window.press = k => { game.input.hit.add(k); sim(0.02); };
window.see = (px, py, h, d, ang = 0, ty = 20) => { if (game.mode !== 'drone') game.setMode('drone'); const x = game.wx(px), z = game.wz(py); game.drone.lookAt(x, ty, z, new game.drone.pos.constructor(x + Math.sin(ang) * d, h, z + Math.cos(ang) * d), 0.05); sim(0.5); };
window.at = (px, py, yaw = 0, pitch = -0.16) => { game.setMode('walk', { x: game.wx(px), z: game.wz(py), yaw }); game.walker.pitch = pitch; sim(0.3); };
window.stand = (v, yaw, pitch = -0.12) => { if (game.mode !== 'walk') game.setMode('walk', { x: v.x, z: v.z, yaw }); game.walker.spawn(v.x, v.z, yaw, v.y); game.walker.pitch = pitch; sim(0.4); };
window.cost = (n = 20) => { const t = performance.now(); for (let i = 0; i < n; i++) game.tick(1 / 60, (window.__t = (window.__t ?? 0) + 1 / 60)); game.renderer.getContext().finish(); const i = game.renderer.info.render; return { ms: +((performance.now() - t) / n).toFixed(1), calls: i.calls, tris: i.triangles }; };
