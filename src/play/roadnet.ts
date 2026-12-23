// Road graph for traffic, built from the same lines that draw the roads.
import { roadLines } from '../world/roads';

export type Node = { x: number; y: number; z: number; w: number; next: number[] };
export const net: Node[] = [];

export function buildNet() {
  const owner: number[] = [], ends: number[] = [], seq: number[][] = [];
  roadLines.forEach((l, k) => {
    const o = net.length, n = l.pts.length;
    l.pts.forEach((p, i) => {
      net.push({ x: p[0], y: p[1], z: p[2], w: l.w, next: [] }); owner.push(k);
      seq.push(l.closed ? [o + ((i + 1) % n), o + ((i - 1 + n) % n)] : [i < n - 1 ? o + i + 1 : -1, i ? o + i - 1 : -1].filter(q => q >= 0));
    });
    if (!l.closed) ends.push(o, o + n - 1);
  });
  net.forEach((n, i) => (n.next = [...seq[i]]));
  const join = (a: number, b: number) => { for (const [p, q] of [[a, b], [b, a]]) for (const s of seq[q]) if (!net[p].next.includes(s)) net[p].next.push(s); };
  const d2 = (a: number, b: number) => (net[a].x - net[b].x) ** 2 + (net[a].z - net[b].z) ** 2;
  // Crossings: keep only the closest pair per pair of roads and place, so junctions stay tidy.
  for (let i = 0; i < net.length; i++) { let best = -1, bd = 49; for (let j = 0; j < net.length; j++) if (owner[j] !== owner[i]) { const d = d2(i, j); if (d < bd) { bd = d; best = j; } } if (best >= 0 && !seq[i].some(s => { for (let j = 0; j < net.length; j++) if (owner[j] === owner[best] && d2(s, j) < bd) return true; return false; })) join(i, best); }
  for (const e of ends) { let best = -1, bd = 34 ** 2; for (let j = 0; j < net.length; j++) if (owner[j] !== owner[e]) { const d = d2(e, j); if (d < bd) { bd = d; best = j; } } if (best >= 0 && net[e].next.length < 2) { net[e].next.push(best); if (!net[best].next.includes(e)) net[best].next.push(e); } }
}
/** Next node after travelling a -> b: usually straight on, sometimes a turn, never a U-turn unless it is a dead end. */
export function pickNext(a: number, b: number, r: number) {
  const A = net[a], B = net[b], hx = B.x - A.x, hz = B.z - A.z, hl = Math.hypot(hx, hz) || 1, opt: [number, number][] = []; let sum = 0;
  for (const n of B.next) { if (n === a) continue; const q = net[n], dx = q.x - B.x, dz = q.z - B.z, l = Math.hypot(dx, dz) || 1, c = (hx * dx + hz * dz) / hl / l; if (c < -0.35) continue; const w = c > 0.9 ? 1 : 0.55; opt.push([n, w]); sum += w; }
  let k = r * sum; for (const [n, w] of opt) if ((k -= w) <= 0) return n; return opt.length ? opt[0][0] : a;
}
