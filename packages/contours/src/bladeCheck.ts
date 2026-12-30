/**
 * Measures a finished cutter: how thick its walls are and how wide the slots between them, on the
 * faces of the solid itself. It shares nothing with the way the outlines are made, so what slips
 * through there is still found here.
 *
 * The solid is cut level at a few heights. From every wall a straight line goes through the
 * material (thickness) or through the air (slot) to the wall across.
 */
import { bladeCheckDefaults, cutterDefaults, cutterTightLengthMm, cutterTightSearch } from '@charm-studio/defaults';
import type { CutterParams } from './cutter';
import type { PolyFace } from './stamp';
import type { Issue, Vec2 } from './types';

/** One place: a point in it, how long it runs and the least that was measured there (mm). */
export interface TightPlace { at: Vec2; lengthMm: number; leastMm: number; /** Half of the place is thinner than this: a wall that runs out to a point has a least of nothing. */ halfMm: number }

/** A piece of wall at one height; the material lies on its left. `bore`: it is a side of the opening the cookie sits in. */
interface Wall { a: Vec2; b: Vec2; bore: boolean }

/** The walls at height `z`. Faces are counter-clockwise seen from outside. */
function wallsAt(solids: readonly { faces: readonly PolyFace[] }[], z: number, heightMm: number): Wall[] {
  const out: Wall[] = [];
  for (const { faces } of solids) for (const f of faces) {
    let lo = Infinity, hi = -Infinity;
    for (const p of f.outer) { if (p[2] < lo) lo = p[2]; if (p[2] > hi) hi = p[2]; }
    if (lo >= z || hi <= z) continue;
    const bore = lo < 1e-6 && hi > heightMm - 1e-6;
    let up: Vec2 | null = null, down: Vec2 | null = null;
    f.outer.forEach((p, i) => {
      const q = f.outer[(i + 1) % f.outer.length]!;
      if (p[2] > z === q[2] > z) return;
      const t = (z - p[2]) / (q[2] - p[2]), at: Vec2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      if (q[2] > z) up = at; else down = at;
    });
    // Seen from outside the outline goes up on the right: with the material behind the face, that is on the left of down → up.
    if (up && down && Math.hypot(up[0] - down[0], up[1] - down[1]) > 1e-9) out.push({ a: down, b: up, bore });
  }
  return out;
}

/** Places where the way across is shorter than `leastMm`, longer than a pointed end. `through`: the material, or the air between two outer walls. */
function tight(walls: readonly Wall[], leastMm: number, through: 'material' | 'air'): TightPlace[] {
  const { stepMm, cellMm } = bladeCheckDefaults, sides = through === 'air' ? walls.filter((w) => !w.bore) : walls;
  const grid = new Map<number, Wall[]>(), key = (x: number, y: number) => (x + 1048576) * 2097152 + y + 1048576;
  for (const w of sides) {
    // Only the cells a wall runs through: a long slanting one would fill a large box.
    const n = Math.max(1, Math.ceil(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) / cellMm)), seen = new Set<number>();
    for (let i = 0; i <= n; i++) {
      const x = Math.floor((w.a[0] + ((w.b[0] - w.a[0]) * i) / n) / cellMm), y = Math.floor((w.a[1] + ((w.b[1] - w.a[1]) * i) / n) / cellMm);
      for (let u = x - 1; u <= x + 1; u++) for (let v = y - 1; v <= y + 1; v++) seen.add(key(u, v));
    }
    for (const k of seen) { const list = grid.get(k); if (list) list.push(w); else grid.set(k, [w]); }
  }
  const found: { at: Vec2; mm: number }[] = [];
  for (const w of sides) {
    const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(len / stepMm));
    const side = through === 'material' ? 1 : -1, nx = (-dy / len) * side, ny = (dx / len) * side;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, p: Vec2 = [w.a[0] + dx * t, w.a[1] + dy * t];
      let best = leastMm;
      for (const o of grid.get(key(Math.floor((p[0] + nx * leastMm * 0.5) / cellMm), Math.floor((p[1] + ny * leastMm * 0.5) / cellMm))) ?? []) {
        if (o === w) continue;
        const ex = o.b[0] - o.a[0], ey = o.b[1] - o.a[1], turn = nx * ey - ny * ex;
        // Only a wall that faces this one ends the way across.
        if (dx * ex + dy * ey >= 0 || Math.abs(turn) < 1e-12) continue;
        const ax = o.a[0] - p[0], ay = o.a[1] - p[1], far = (ax * ey - ay * ex) / turn, along = (ax * ny - ay * nx) / turn;
        if (far > 0 && far < best && along >= -1e-9 && along <= 1 + 1e-9) best = far;
      }
      if (best < leastMm) found.push({ at: [p[0] + (nx * best) / 2, p[1] + (ny * best) / 2], mm: best });
    }
  }
  return gather(found, 3 * stepMm);
}

/** Points that lie together are one place. */
function gather(points: { at: Vec2; mm: number }[], nearMm: number): TightPlace[] {
  const cells = new Map<string, number[]>(), cell = (v: number) => Math.floor(v / nearMm);
  points.forEach(({ at }, i) => { const k = `${cell(at[0])},${cell(at[1])}`; const l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); });
  const taken = new Uint8Array(points.length), out: TightPlace[] = [];
  points.forEach((_, first) => {
    if (taken[first]) return;
    const group = [first];
    taken[first] = 1;
    for (let g = 0; g < group.length; g++) {
      const p = points[group[g]!]!.at;
      for (let x = cell(p[0]) - 1; x <= cell(p[0]) + 1; x++) for (let y = cell(p[1]) - 1; y <= cell(p[1]) + 1; y++)
        for (const j of cells.get(`${x},${y}`) ?? []) if (!taken[j] && Math.hypot(points[j]!.at[0] - p[0], points[j]!.at[1] - p[1]) <= nearMm) { taken[j] = 1; group.push(j); }
    }
    // The longest way across the group: from the point farthest from any one, to the one farthest from that.
    const across = (of: number[]) => {
      const far = (from: Vec2) => of.reduce((b, j) => { const d = Math.hypot(points[j]!.at[0] - from[0], points[j]!.at[1] - from[1]); return d > b.d ? { d, j } : b; }, { d: 0, j: of[0]! });
      return of.length ? far(points[far(points[of[0]!]!.at).j]!.at).d : 0;
    };
    const lengthMm = across(group), hair = 2 * cutterTightSearch.hairMm;
    if (lengthMm <= cutterTightLengthMm) return;
    // The pointed end of an inside corner stays, as in the making of the outlines, which measures it a little shorter and without its
    // last hair: between two round sides that hair is a good part of the whole. A place that is a hair wide in the middle, or for long, is none.
    const wide = across(group.filter((j) => points[j]!.mm >= hair)), narrow = across(group.filter((j) => points[j]!.mm < hair));
    const { pointShare, pointSlackMm } = bladeCheckDefaults;
    if (narrow > 0 && wide <= cutterTightLengthMm + pointSlackMm && narrow <= wide * pointShare) return;
    const sorted = group.sort((a, b) => points[a]!.mm - points[b]!.mm), half = points[sorted[sorted.length >> 1]!]!;
    out.push({ at: half.at, lengthMm, leastMm: points[sorted[0]!]!.mm, halfMm: half.mm });
  });
  return out.sort((a, b) => a.halfMm - b.halfMm);
}

export interface BladeMeasure { /** The cutting edge, where it is thinner than asked for. */ blade: TightPlace[]; /** Slots between two walls or lips, narrower than the least gap. */ slots: TightPlace[] }

/** The finished cutter at its cutting edge, at the foot of its walls and at its lip. */
export function measureBlade(solids: readonly { faces: readonly PolyFace[] }[], p: Pick<CutterParams, 'heightMm' | 'cuttingEdgeMm' | 'lipHeightMm' | 'lipFlangeMm'>): BladeMeasure {
  const { belowMm, footMm, toleranceMm } = bladeCheckDefaults, H = p.heightMm;
  // Right under the foot of the walls: over a slot that was closed there two slopes meet in a valley, which is no slot.
  const levels = [H - belowMm, p.lipHeightMm - footMm, p.lipFlangeMm - belowMm].map((z) => wallsAt(solids, z, H));
  const slots: TightPlace[] = [];
  // The same slot goes on below: the narrowest height tells of it.
  for (const s of levels.flatMap((w) => tight(w, cutterDefaults.minBladeGapMm - toleranceMm, 'air')).sort((a, b) => a.halfMm - b.halfMm))
    if (!slots.some((o) => Math.hypot(o.at[0] - s.at[0], o.at[1] - s.at[1]) < Math.max(o.lengthMm, s.lengthMm))) slots.push(s);
  return { blade: tight(levels[0]!, p.cuttingEdgeMm - toleranceMm, 'material'), slots };
}

const mm = (v: number) => (v < 0.095 ? v.toFixed(2) : v.toFixed(1));

/** What the measurement says, with the places. `blocks`: a set of the current standard is not ready with it. */
export function bladeIssues({ blade, slots }: BladeMeasure, edgeMm: number, blocks: boolean): Issue[] {
  const severity = blocks ? 'error' as const : 'warning' as const, out: Issue[] = [];
  if (blade.length) out.push({ severity, code: 'cutter-blade-thin', at: blade.map((x) => x.at),
    message: `The wall of the cutter is only about ${mm(blade[0]!.halfMm)} mm thick at its cutting edge in ${blade.length === 1 ? 'one place' : `${blade.length} places`}, and it has to be ${edgeMm} mm. Two sides of the cookie are too close together there. Make the cookie a little bigger or smaller, or change the outline there.` });
  if (slots.length) out.push({ severity, code: 'cutter-slot-narrow', at: slots.map((x) => x.at),
    message: `There is a slot only about ${mm(slots[0]!.halfMm)} mm wide between two walls of the cutter in ${slots.length === 1 ? 'one place' : `${slots.length} places`}, and it has to be ${cutterDefaults.minBladeGapMm} mm. Two sides of the cookie are too close together there. Make the cookie a little bigger or smaller, or change the outline there.` });
  return out;
}
