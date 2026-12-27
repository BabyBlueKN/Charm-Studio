/**
 * Pieces of a layer that begin with nothing of the part below them, and what becomes of them (W-65). A bead that lies on air, or on a little support
 * alone, is easily pulled along by the nozzle; on one real plate a small part failed like that. The slicer's own mark for such walls ("Floating
 * vertical shell") does not tell: good plates have hundreds of it. So each layer is looked at as an area, in squares: a piece is new when hardly any of
 * it lies on the layer below, and it is followed until it joins something that stands. Specks that end again are left out.
 */
import type { SlicedPlate } from '@charm-studio/bambu3mf/layers';

export interface Island {
  /** Its place among the parts of the file. */
  part: number;
  /** The layer it begins in, and the height of that. */
  layer: number;
  z: number;
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Its first layer, and the largest while it stood alone, mm2. */
  mm2: number;
  most: number;
  /** So many layers it stood alone. */
  layers: number;
  /** The share of its first layer with support right below, ours or the slicer's. */
  carried: number;
}
export interface IslandSizes { /** A piece is new when less than this share of it lies on the layer below. */ islandOn: number; islandMm2: number; islandLayers: number }

/** `isPart`: lines of a part. `isSupport`: of the slicer's support. `gapMm`: what may be left open above support. `most`: squares at most. */
export function islandsOf(p: SlicedPlate, isPart: (kind: number) => boolean, isSupport: (kind: number) => boolean, all: Island['box'], S: IslandSizes, slackMm: number, most: number): Island[] {
  const pad = 1, cell = Math.max(0.36 * p.set.lineMm, Math.sqrt(((all.x1 - all.x0 + 2 * pad) * (all.y1 - all.y0 + 2 * pad)) / most)), wide = Math.ceil((all.x1 - all.x0 + 2 * pad) / cell) + 1, deep = Math.ceil((all.y1 - all.y0 + 2 * pad) / cell) + 1;
  const ox = all.x0 - pad, oy = all.y0 - pad, size = wide * deep, gap = p.set.supportGapMm + 1.5 * p.set.layerMm;
  const top = new Float32Array(size).fill(-1e6), soft = new Float32Array(size).fill(-1e6), of = new Int32Array(size).fill(-1), now = new Int32Array(size).fill(-1), seen = new Int32Array(size).fill(-1), whose = new Int32Array(size);
  const found: (Island & { open: boolean })[] = [], sides = [1, -1, wide, -wide];
  p.layers.forEach((l, k) => {
    const cells: number[] = [], under: number[] = [], next: [number[], number][] = [];
    let high = 0;
    for (let i = l.from; i < l.to; i++) {
      const what = p.kind[i]!, mine = isPart(what);
      if (!mine && !isSupport(what)) continue;
      const x0 = p.xy[4 * i]!, y0 = p.xy[4 * i + 1]!, dx = p.xy[4 * i + 2]! - x0, dy = p.xy[4 * i + 3]! - y0, long = Math.hypot(dx, dy) || 1e-6, w = p.width[i]! / 1000, m = Math.ceil(long / (0.7 * cell)), q = Math.max(1, Math.ceil(w / (0.8 * cell)));
      if (mine) high = Math.max(high, p.height[i]! / 1000);
      for (let a = 0; a <= m; a++) for (let b = 0; b <= q; b++) {
        const o = ((b / q - 0.5) * w) / long, c = Math.round((y0 + (dy * a) / m + dx * o - oy) / cell) * wide + Math.round((x0 + (dx * a) / m - dy * o - ox) / cell);
        if (c < 0 || c >= size) continue;
        if (!mine) under.push(c);
        else if (now[c] !== k) { now[c] = k; whose[c] = p.part[i]!; cells.push(c); }
      }
    }
    // Lower than that no support fits below it, and it comes to rest on the plate.
    const z0 = l.z - high;
    if (z0 > gap) for (const first of cells) {
      if (seen[first] === k) continue;
      const piece = [first], from = new Map<number, number>(), box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      seen[first] = k;
      let on = 0, held = 0;
      for (let j = 0; j < piece.length; j++) {
        const c = piece[j]!, x = c % wide, y = (c - x) / wide, d = z0 - top[c]!;
        if (d <= slackMm) { on++; from.set(of[c]!, (from.get(of[c]!) ?? 0) + 1); } else if (d <= gap || z0 - soft[c]! <= gap) held++;
        if (x < box.x0) box.x0 = x;
        if (x > box.x1) box.x1 = x;
        if (y < box.y0) box.y0 = y;
        if (y > box.y1) box.y1 = y;
        for (const s of sides) if (now[c + s] === k && seen[c + s] !== k) { seen[c + s] = k; piece.push(c + s); }
      }
      const mm2 = piece.length * cell * cell, alone = [...from.keys()].filter((i) => i >= 0 && found[i]!.open);
      let id = -1;
      if (on < S.islandOn * piece.length) {
        for (const i of alone) found[i]!.open = false;
        id = found.length;
        found.push({ part: whose[first]!, layer: k, z: l.z, box: { x0: ox + box.x0 * cell, y0: oy + box.y0 * cell, x1: ox + box.x1 * cell, y1: oy + box.y1 * cell }, mm2, most: mm2, layers: 1, carried: held / piece.length, open: true });
      } else if (alone.length && !from.has(-1)) {
        // Only on pieces that stand alone themselves: the first of them goes on.
        id = alone[0]!;
        const f = found[id]!;
        f.most = Math.max(f.most, mm2);
        f.layers++;
        for (const i of alone.slice(1)) found[i]!.open = false;
      } else for (const i of alone) found[i]!.open = false;
      next.push([piece, id]);
    } else for (const c of cells) of[c] = -1;
    for (const [piece, id] of next) for (const c of piece) of[c] = id;
    for (const c of cells) top[c] = l.z;
    for (const c of under) soft[c] = l.z;
  });
  return found.filter((f) => f.most >= S.islandMm2 && f.layers >= S.islandLayers).map(({ open: _, ...f }) => f);
}
