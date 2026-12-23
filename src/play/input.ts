// Keyboard, mouse-look (pointer lock or drag) and wheel, read once per frame.
export class Input {
  keys = new Set<string>();
  dx = 0; dy = 0; wheel = 0;
  mx = 0; my = 0; // cursor in -1..1
  private hit = new Set<string>();
  private drag = false;
  lockable = false;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (!e.repeat) this.hit.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.drag = false; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', () => {
      this.drag = true;
      if (this.lockable && !document.pointerLockElement) { try { (el.requestPointerLock() as any)?.catch?.(() => {}); } catch { /* drag still works */ } }
    });
    addEventListener('pointerup', () => (this.drag = false));
    addEventListener('pointermove', e => {
      this.mx = (e.clientX / innerWidth) * 2 - 1; this.my = 1 - (e.clientY / innerHeight) * 2;
      if (this.drag || document.pointerLockElement) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    el.addEventListener('wheel', e => { e.preventDefault(); this.wheel += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 60); }, { passive: false });
  }
  release() { if (document.pointerLockElement) document.exitPointerLock(); }
  down(...c: string[]) { return c.some(k => this.keys.has(k)); }
  pressed(c: string) { return this.hit.has(c); }
  axis(neg: string[], pos: string[]) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  end() { this.dx = this.dy = this.wheel = 0; this.hit.clear(); }
}
