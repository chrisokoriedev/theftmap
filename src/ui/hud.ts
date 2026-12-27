import './style.css';
import { map, FX0, FY0, clamp, smooth, trace, wx, wz, toPx, toPy } from '../world/geo';
import { coast, PAINT } from '../world/terrain';

export type Mode = 'drone' | 'walk' | 'drive';
const KEYS: Record<Mode | 'boat', [string, string][]> = {
  drone: [['W A S D', 'Fly'], ['Drag', 'Look around'], ['Scroll', 'Zoom to cursor'], ['Space / C', 'Up / down'], ['Shift', 'Faster'], ['T', 'Top view']],
  walk: [['W A S D', 'Walk'], ['Mouse', 'Look around'], ['Shift', 'Run'], ['Space', 'Jump'], ['F', 'Take a car or boat'], ['E', 'Use lifts and ladders'], ['V', 'First person']],
  boat: [['W / S', 'Go / reverse'], ['A / D', 'Steer'], ['Shift', 'Boost'], ['E', 'Climb a ship’s ladder'], ['F', 'Step off']],
  drive: [['W / S', 'Go / brake'], ['A / D', 'Steer'], ['Space', 'Handbrake'], ['Shift', 'Boost'], ['H', 'Horn'], ['R', 'Back to road'], ['F', 'Get out'], ['N', 'Sound on / off']],
};

export class Hud {
  private root = document.getElementById('ui')!;
  private mini!: HTMLCanvasElement; private art!: HTMLCanvasElement; private timer = 0;
  atlasOpen = false;
  constructor(private on: { mode: (m: Mode) => void; go: (px: number, py: number, name?: string) => void }) {
    this.root.innerHTML = `
      <div class="where"><b></b><span></span></div>
      <div class="keys card"></div>
      <div class="modes card" role="group" aria-label="How to explore">
        <button data-m="drone"><kbd>1</kbd>Drone</button><button data-m="walk"><kbd>2</kbd>Walk</button><button data-m="drive"><kbd>3</kbd>Drive</button></div>
      <button class="mini card" aria-label="Open the map"><canvas width="336" height="400"></canvas><small>Map (M)</small></button>
      <div class="score card"><span></span><b></b><span></span><i></i></div>
      <div class="ask card"><kbd>E</kbd><span></span></div>
      <div class="lift card" role="dialog" aria-label="Lift"><b></b><div></div><small>Esc to stay here</small></div>
      <div class="fade"></div>
      <div class="toast card" role="status"></div>
      <div class="atlas" role="dialog" aria-label="Map"><div class="sheet card"><canvas></canvas></div><button class="close" aria-label="Close map">✕</button></div>
      <div class="load"><b>Theftmap</b><p>Starting</p><i></i></div>`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(b => (b.onclick = () => { b.blur(); on.mode(b.dataset.m as Mode); }));
    this.mini = this.q('.mini canvas'); this.q<HTMLElement>('.mini').onclick = () => { this.q<HTMLElement>('.mini').blur(); this.atlas(true); }; this.q<HTMLElement>('.close').onclick = () => this.atlas(false);
  }
  private q<T extends Element>(s: string) { return this.root.querySelector(s) as T; }
  progress(p: number, text: string) { const l = this.q<HTMLElement>('.load'); l.querySelector('p')!.textContent = text; l.querySelector('i')!.style.setProperty('--p', p * 100 + '%'); }
  ready() { const l = this.q<HTMLElement>('.load'); l.classList.add('off'); setTimeout(() => l.remove(), 650); }
  mode(m: Mode, boat = false) { this.root.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.m === m))); this.q('.keys').innerHTML = KEYS[boat ? 'boat' : m].map(([k, t]) => `<div><kbd>${k}</kbd></div><span>${t}</span>`).join(''); }
  toast(t: string) { const e = this.q<HTMLElement>('.toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.timer); this.timer = window.setTimeout(() => e.classList.remove('on'), 3200); }

  private scored = '';
  score(s: { home: string; away: string; a: number; b: number; min: number; goal: boolean } | null) { const k = s ? Object.values(s).join() : ''; if (k === this.scored) return; this.scored = k; const e = this.q('.score'); e.classList.toggle('on', !!s); e.classList.toggle('goal', !!s?.goal); if (!s) return; const [h, a] = e.querySelectorAll('span'); h.textContent = s.home; a.textContent = s.away; e.querySelector('b')!.textContent = `${s.a} – ${s.b}`; e.querySelector('i')!.textContent = s.goal ? 'Goal!' : `${s.min}'`; }
  private asked = '';
  ask(t: string) { if (t === this.asked) return; this.asked = t; const e = this.q('.ask'); if (t) e.querySelector('span')!.textContent = t; e.classList.toggle('on', !!t); }
  /** Run `work` behind a short fade, so loading a place never shows. */
  fade(work: () => void) { const e = this.q('.fade'); e.classList.add('on'); setTimeout(() => { work(); setTimeout(() => e.classList.remove('on'), 90); }, 230); }
  liftOpen = false;
  lift(title: string, stops: { n: number; label: string }[], now: number, go: (n: number) => void) {
    const e = this.q('.lift'), g = e.querySelector('div')!; e.querySelector('b')!.textContent = title; g.replaceChildren(...[...stops].reverse().map(s => { const b = document.createElement('button'); b.textContent = s.label; b.disabled = s.n === now; if (s.label.length > 2) b.className = 'wide'; b.onclick = () => { this.closeLift(); go(s.n); }; return b; }));
    e.classList.add('on'); this.liftOpen = true; if (document.pointerLockElement) document.exitPointerLock(); (g.querySelector('button:not(:disabled)') as HTMLElement)?.focus();
  }
  closeLift() { this.q('.lift').classList.remove('on'); this.liftOpen = false; (document.activeElement as HTMLElement)?.blur?.(); }

  /** Draw the atlas once from the painted ground, then reuse it for the mini-map. */
  buildAtlas(paint: HTMLCanvasElement) {
    const W = 1120, H = 1500, k = W / map.size[0], cv = this.q<HTMLCanvasElement>('.sheet canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
    c.drawImage(paint, -FX0 * PAINT, -FY0 * PAINT, map.size[0] * PAINT, map.size[1] * PAINT, 0, 0, W, H);
    const im = c.getImageData(0, 0, W, H), d = im.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = coast.sample(x / k, y / k); if (s < 1) { const t = clamp(-s / 60, 0, 1), i = (y * W + x) * 4, a = clamp(1 - s, 0, 1); d[i] += (110 - 74 * t - d[i]) * a; d[i + 1] += (176 - 82 * t - d[i + 1]) * a; d[i + 2] += (196 - 46 * t - d[i + 2]) * a; } }
    c.putImageData(im, 0, 0); c.save(); c.scale(k, k); c.lineCap = c.lineJoin = 'round';
    for (const b of map.bridges) { trace(c, smooth(b.pts, false), false); c.lineWidth = 11; c.strokeStyle = '#5b4436'; c.stroke(); c.lineWidth = 7; c.strokeStyle = b.style === 'cable' || b.style === 'flat' ? '#a29a92' : '#b98552'; c.stroke(); }
    c.fillStyle = '#6b5c52'; c.beginPath(); c.ellipse(750, 292, 108, 90, 0, 0, 7); c.fill();
    for (const h of map.hills) { c.fillStyle = '#8a6b52'; c.beginPath(); c.arc(h.at[0], h.at[1], 72, 0, 7); c.fill(); c.fillStyle = '#eef2f5'; c.beginPath(); c.arc(h.at[0], h.at[1], 20, 0, 7); c.fill(); }
    c.fillStyle = '#efe5d2'; for (const b of [...map.abuja, ...map.lagos]) c.fillRect(b[0] - b[2] * 0.4, b[1] - b[3] * 0.4, b[2] * 0.8, b[3] * 0.8);
    c.fillStyle = '#c6532f'; for (const b of map.village) c.fillRect(b[0] - 7, b[1] - 5, 14, 11);
    for (const s of map.stadiums) { c.fillStyle = '#efe5d2'; c.beginPath(); c.ellipse(s.at[0], s.at[1], s.r[0], s.r[1], -s.rot, 0, 7); c.fill(); c.fillStyle = '#58a83c'; c.beginPath(); c.ellipse(s.at[0], s.at[1], s.r[0] * 0.55, s.r[1] * 0.55, -s.rot, 0, 7); c.fill(); }
    c.fillStyle = '#f6efe2'; for (const t of map.tanks) { c.beginPath(); c.arc(t[0], t[1], t[2] * 0.85, 0, 7); c.fill(); }
    c.fillStyle = '#e0a21e'; c.beginPath(); c.arc(893, 730, 20, 0, 7); c.fill();
    for (const [x, y, r] of [[1335, 722, 42], [1401, 762, 28], [1441, 786, 18]]) { c.fillStyle = '#c99a5c'; c.fillRect(x - r, y - r, r * 2, r * 2); c.strokeStyle = '#8f6a3b'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x + r, y - r); c.lineTo(x - r, y + r); c.stroke(); }
    c.restore(); this.art = document.createElement('canvas'); this.art.width = W; this.art.height = H; this.art.getContext('2d')!.drawImage(cv, 0, 0);
    const sheet = this.q<HTMLElement>('.sheet');
    for (const p of map.places) { const b = document.createElement('button'); b.className = 'pin'; b.textContent = p.name; b.style.left = `calc(8px + (100% - 16px) * ${p.look[0] / map.size[0]})`; b.style.top = `calc(8px + (100% - 16px) * ${p.look[1] / map.size[1]})`; b.onclick = () => { this.atlas(false); this.on.go(p.at[0], p.at[1], p.name); }; sheet.append(b); }
    cv.onclick = e => { const r = cv.getBoundingClientRect(); this.atlas(false); this.on.go(((e.clientX - r.left) / r.width) * map.size[0], ((e.clientY - r.top) / r.height) * map.size[1]); };
  }
  atlas(on: boolean) { this.atlasOpen = on; this.q('.atlas').classList.toggle('on', on); if (on && document.pointerLockElement) document.exitPointerLock(); }

  frame(mode: Mode, x: number, y: number, z: number, yaw: number, speed: number, lookX: number, lookZ: number) {
    let best = '', d = Infinity; for (const p of map.places) { const q = Math.hypot(wx(p.look[0]) - lookX, wz(p.look[1]) - lookZ); if (q < d) { d = q; best = p.name; } }
    const name = mode === 'drone' && y > 900 ? 'Whole map' : best; this.set('.where b', name); this.set('.where span', mode === 'drive' ? `${Math.round(Math.abs(speed) * 3.6)} km/h` : mode === 'drone' ? `${Math.round(y)} m up` : '');
    const c = this.mini.getContext('2d')!, W = this.mini.width, H = this.mini.height, k = this.art.width / map.size[0], px = toPx(x), py = toPy(z), span = mode === 'drone' ? clamp(y * 1.1, 420, 1493) : 330, sw = span * k, sh = (sw * H) / W;
    const sx = clamp(px * k - sw / 2, 0, Math.max(0, this.art.width - sw)), sy = clamp(py * k - sh / 2, 0, Math.max(0, this.art.height - sh)); c.fillStyle = '#2b6a93'; c.fillRect(0, 0, W, H); c.drawImage(this.art, sx, sy, sw, sh, 0, 0, W, H);
    c.save(); c.translate(((px * k - sx) / sw) * W, ((py * k - sy) / sh) * H); c.rotate(-yaw); c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 6); c.lineTo(-12, 13); c.closePath(); c.fillStyle = '#e7a52c'; c.strokeStyle = '#1c2b33'; c.lineWidth = 4; c.lineJoin = 'round'; c.stroke(); c.fill(); c.restore();
  }
  private cache: Record<string, string> = {};
  private set(s: string, v: string) { if (this.cache[s] !== v) { this.cache[s] = v; this.q(s).textContent = v; } }
}
