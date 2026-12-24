/** Hairs of skin and lines of colour along a seam (cleanup 13), on models made here: large seats beside one another on a coarse mesh, a limb, a row of claws, and blur along a curved seam. */
import { splitterDefaults as D } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, CURVE_CUT_SIZES, cutAlongLoop, cutLargeSeat, cutObject, cutRow, evenSeam, loadEngine, offSole, oneColour, ownColours, triangleArea, volume, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { outlineOf } from '../src/inlay';
import { BEAD_REACH, beadBeside } from '../src/curveCut';
import { withSolids } from '../src/engine';
import { TriTree } from '../src/tree';
import { clawedFoot } from './foot';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const AXIS: Vec3 = [Math.sqrt(1 - 0.36 - 0.25), 0.6, 0.5], turnOf = (c: Vec3): number => Math.acos((c[0] * AXIS[0] + c[1] * AXIS[1] + c[2] * AXIS[2]) / Math.hypot(...c));
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const pick = (m: TriMesh, on: (c: Vec3, t: number) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(on(middle(m, t), t)));
const treeOf = (m: TriMesh, on: Uint8Array, is: number): TriTree => new TriTree(m.positions, m.indices.filter((_, i) => on[Math.floor(i / 3)] === is));

/** Of a part the skin that lies on the one kind of skin and not on the other, mm2: what the cut left on the wrong side of the line. */
const strayed = (part: Local, from: { mesh: Local; on: Uint8Array }, is: 0 | 1): number => {
  const mine = treeOf(from.mesh, from.on, is), other = treeOf(from.mesh, from.on, 1 - is);
  return part.source.reduce((s, v, t) => (v !== -1 && mine.nearest(...middle(part, t), 1) < 1e-3 && other.nearest(...middle(part, t), 1) > 2e-3 ? s + triangleArea(part.positions, part.indices, t) : s), 0);
};

/** How far a part reaches over skin that was not chosen, mm. */
const reaches = (part: Local, from: { mesh: Local; on: Uint8Array }): number => {
  const mine = treeOf(from.mesh, from.on, 1), all = treeOf(from.mesh, from.on, 0), { positions: p, indices: x } = part;
  let most = 0;
  part.source.forEach((v, t) => { if (v !== -1) for (let k = 0; k < 3; k++) { const o = 3 * x[3 * t + k]!, q: Vec3 = [p[o]!, p[o + 1]!, p[o + 2]!]; if (all.nearest(...q, 1) < 1e-3) most = Math.max(most, mine.nearest(...q, 5)); } });
  return most;
};
const numbered = (m: TriMesh): Local => ({ ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) });

describe('two large seats beside one another, on a coarse mesh', () => {
  /** A round patch down to a plane, as a belly, and then the patch that goes on from there, as the strip under a tail: at both ends of that plane three things meet. */
  const cut = () => {
    const sizes = { ...D.curveCut, ...D.largeSeat, corner: D.seatCorner, beadMm: D.seamBeadMm };
    const mesh = numbered(connect(sphere(20, 40))), both = evenSeam(mesh, pick(mesh, (c) => turnOf(c) < 0.8 && c[2] > 1), D.evenSeam)!;
    const first = evenSeam(both.mesh as Local, pick(both.mesh, (c, t) => both.on[t] === 1 && c[2] > 9), D.evenSeam)!, a = cutLargeSeat(engine, first.mesh, first.on, sizes), body = connect(a.parts[1]!.mesh) as Local, of = treeOf(both.mesh, both.on, 1);
    const second = { mesh: body, on: pick(body, (c, t) => body.source[t] !== -1 && of.nearest(...c, 1) < 1e-3) }, b = cutLargeSeat(engine, second.mesh, second.on, sizes);
    for (const q of [...a.parts, ...b.parts]) expect(checkMesh(engine, q.mesh).ready).toBe(true);
    return [[a, first], [b, second]].map(([c, f]) => { const { parts } = c as typeof a, from = f as { mesh: Local; on: Uint8Array }; return { left: strayed(parts[1]!.mesh as Local, from, 1), over: reaches(parts[0]!.mesh as Local, from), mm3: parts[0]!.volumeMm3 }; });
  };
  it('leave no hair of the one on the other, and the second takes no tongue of the body at the corner', () => {
    const [belly, strip] = cut() as [ReturnType<typeof cut>[number], ReturnType<typeof cut>[number]];
    // Before: 0.30 and 1.08 mm2 of hairs, and at the corner the strip went 0.55 mm over the body.
    expect(belly.left).toBeLessThan(0.02);
    expect(strip.left).toBeLessThan(0.2);
    expect(Math.max(belly.over, strip.over)).toBeLessThan(0.2);
  }, 120_000);
});

it('a cut along a line leaves no hair of the piece on the rest, and is the same cut but for that', () => {
  const mesh = numbered(connect(sphere(20, 40))), even = evenSeam(mesh, pick(mesh, (c) => turnOf(c) < 0.6), D.evenSeam)!, line = outlineOf(even.mesh, even.on)!, from = { mesh: even.mesh as Local, on: even.on };
  const cut = (beadMm?: number) => { const { parts, even: wall, floorMm2, depthMm } = cutAlongLoop(engine, even.mesh, line, { ...CURVE_CUT_SIZES, ...D.curveCut, madeIsSkin: true, ...(beadMm && { beadMm }) }, AXIS, true), [rest, piece] = [-1, 1].map((side) => connect(parts.find((q) => q.side === side)!.mesh) as Local) as [Local, Local]; return { same: { wall, floorMm2, depthMm }, rest, piece }; }, was = cut(), now = cut(D.seamBeadMm);
  expect(strayed(was.rest, from, 1)).toBeGreaterThan(0.4);
  expect(strayed(now.rest, from, 1)).toBeLessThan(0.01);
  expect(now.same).toEqual(was.same);
  for (const q of [now.rest, now.piece]) expect(checkMesh(engine, q).ready).toBe(true);
  expect(volume(now.piece) - volume(was.piece)).toBeGreaterThan(0);
  expect(volume(now.piece) / volume(was.piece)).toBeLessThan(1.001);
  // What the piece gained is exactly what the rest lost: the two do not go into each other, nothing was taken out of the gap between
  // them, and no new gap was left. And it reaches no further than the bead: its width to the sides, 1.3 times that downward.
  withSolids((own) => {
    const solid = (m: TriMesh) => own(new engine.Manifold(new engine.Mesh64({ numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices }))), mm3 = (a: ReturnType<typeof solid>, b: ReturnType<typeof solid>): number => own(a.subtract(b)).volume();
    const [pieceWas, restWas, piece, rest] = [was.piece, was.rest, now.piece, now.rest].map(solid) as [ReturnType<typeof solid>, ReturnType<typeof solid>, ReturnType<typeof solid>, ReturnType<typeof solid>];
    const gained = own(piece.subtract(pieceWas)), lost = own(restWas.subtract(rest)), skin = new TriTree(was.piece.positions, was.piece.indices), { vertProperties: p, numProp } = gained.getMesh();
    expect(own(piece.intersect(rest)).volume()).toBeLessThan(1e-3);
    expect(mm3(pieceWas, piece)).toBeLessThan(1e-3);
    expect(mm3(rest, restWas)).toBeLessThan(1e-3);
    expect(gained.volume()).toBeGreaterThan(0.05);
    expect(mm3(gained, lost)).toBeLessThan(1e-3);
    expect(mm3(lost, gained)).toBeLessThan(1e-3);
    // Each point of what was gained that does not lie in the old face of the piece: how far from the line, and how far from the piece as it was.
    const toLine = (q: Vec3): number => line.reduce((least, a, i) => { const b = line[(i + 1) % line.length]!, d = b.map((v, k) => v - a[k]!), w = q.map((v, k) => v - a[k]!), f = Math.max(0, Math.min(1, (w[0]! * d[0]! + w[1]! * d[1]! + w[2]! * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2 || 1))); return Math.min(least, Math.hypot(w[0]! - f * d[0]!, w[1]! - f * d[1]!, w[2]! - f * d[2]!)); }, Infinity);
    let off = 0, reach = 0;
    for (let i = 0; i < p.length; i += numProp) { const q: Vec3 = [p[i]!, p[i + 1]!, p[i + 2]!], far = skin.nearest(...q, 5); reach = Math.max(reach, far); if (far > 0.01) off = Math.max(off, toLine(q)); }
    expect(off).toBeGreaterThan(0.05);
    expect(off).toBeLessThan(BEAD_REACH * D.seamBeadMm + 0.03);
    expect(reach).toBeLessThan((2 + BEAD_REACH) * D.seamBeadMm);
  });
}, 60_000);

it('takes no hair where the piece stops short of a turn of the line: that would be a tongue out over the rest', () => {
  const cap = connect(sphere(20, 60)), on = pick(cap, (c) => turnOf(c) < 0.6), { parts } = cutObject(engine, cap, on), piece = parts.find((p) => p.chosen)!.mesh, line = outlineOf(cap, on)!;
  // At one place the line goes 2 mm further out than the piece, and comes back.
  const at = line[0]!, out = at.map((v, k) => v / 20 - AXIS[k]! * Math.cos(0.6)), tip = at.map((v, k) => v + (2 * out[k]!) / Math.hypot(...(out as Vec3))) as Vec3;
  const reach = withSolids((own) => { const { vertProperties: p, numProp } = beadBeside(engine, own, [tip, ...line], piece, AXIS, D.seamBeadMm).getMesh(), skin = new TriTree(piece.positions, piece.indices); let most = 0; for (let i = 0; i < p.length; i += numProp) most = Math.max(most, skin.nearest(p[i]!, p[i + 1]!, p[i + 2]!, 5)); return [most, p.length]; });
  expect(reach[1]).toBeGreaterThan(300);
  expect(reach[0]).toBeLessThan(0.31);
});

it('takes no hair where the line goes over the face of an earlier cut: there is no skin, and the piece would get a rail as thin as the bead', () => {
  const cap = connect(sphere(20, 60)), on = pick(cap, (c) => turnOf(c) < 0.6), { parts } = cutObject(engine, cap, on), piece = parts.find((p) => p.chosen)!.mesh, line = outlineOf(cap, on)!;
  // The half of the ball to one side of the middle of the piece counts as the face of an earlier cut.
  const l = Math.hypot(AXIS[1], AXIS[0]), side: Vec3 = [AXIS[1] / l, -AXIS[0] / l, 0], across = (q: Vec3): number => q[0] * side[0] + q[1] * side[1];
  const shown = new TriTree(cap.positions, cap.indices.filter((_, i) => across(middle(cap, Math.floor(i / 3))) > 0));
  const lowest = (skin: TriTree | null): number => withSolids((own) => { const { vertProperties: p, numProp } = beadBeside(engine, own, line, piece, AXIS, D.seamBeadMm, skin).getMesh(); let least = Infinity; for (let i = 0; i < p.length; i += numProp) least = Math.min(least, across([p[i]!, p[i + 1]!, p[i + 2]!])); return least; });
  expect(lowest(null)).toBeLessThan(-5);
  // One step of the line past the edge of the skin at most.
  expect(lowest(shown)).toBeGreaterThan(-1.5);
});

it('the strip that joins a row of claws has one tint, and nothing on them shows the foot', () => {
  const { mesh, white } = clawedFoot(engine), claws = offSole(mesh, white, D.oneBody)!.claws, on = Uint8Array.from(mesh.source, (_, t) => Number(claws.some((c) => c.triangles[t])));
  const piece = cutRow(engine, mesh, on, { ...D.inlay, gapMm: 0.15, ledgeMm: D.clean.sizes.ledgeMm, mostAstray: D.inlayAstray }, D.clawRow, D.oneBody.shelfMm).parts[0]!.mesh as Local;
  // The claws are painted with light and shade, the foot is orange; a few triangles at the edge of the claws are a mix.
  const tint = (t: number): Vec3 => { const v = 215 + 12 * Math.sin(7.3 * t); return [v, v, v - 6]; }, colour = (t: number): Vec3 => (on[t] ? (t % 29 ? tint(t) : [215, 160, 125]) : [205, 100, 45]);
  const made = oneColour(piece, (t) => on[piece.source[t]!] === 1, colour, D.seamColour.leastDiffers), strip = new Set<number>();
  made.forEach((s, t) => { if (s === -1) return; expect(on[s] === 1 && s % 29 !== 0).toBe(true); if (!on[piece.source[t]!]) strip.add(s); });
  expect(strip.size).toBe(1);
}, 60_000);

describe('blur along a curved seam', () => {
  const RED: Vec3 = [200, 40, 40], CREAM: Vec3 = [230, 220, 160], SIZES = { ...D.seamColour, blur: D.seamBlur };
  const mesh = connect(sphere(20, 120));
  let parts!: Local[];
  beforeAll(() => { const all = cutObject(engine, mesh, pick(mesh, (c) => turnOf(c) < 0.7)).parts; parts = [all.find((p) => p.chosen)!.mesh as Local, all.find((p) => !p.chosen)!.mesh as Local]; });
  const paint = (colour: (c: Vec3, t: number) => Vec3): Vec3[] => Array.from({ length: mesh.indices.length / 3 }, (_, t) => colour(middle(mesh, t), t)), edge = (c: Vec3): boolean => turnOf(c) < 0.7 && turnOf(c) > 0.655;
  /** The skin of the piece that shows a triangle of the model for which this holds, mm2. */
  const shown = (source: Int32Array, is: (s: number) => boolean): number => source.reduce((sum, s, t) => (s >= 0 && is(s) ? sum + triangleArea(parts[0]!.positions, parts[0]!.indices, t) : sum), 0);
  it('goes where it is lighter than either side, as in a picture made sharper', () => {
    const LIGHT: Vec3 = [255, 194, 145], colours = paint((c) => (turnOf(c) >= 0.7 ? RED : edge(c) ? LIGHT : CREAM)), is = (s: number): boolean => colours[s] === LIGHT;
    expect(shown(parts[0]!.source, is)).toBeGreaterThan(20);
    expect(shown(ownColours(parts, (s) => colours[s] ?? null, null, SIZES).sources[0]!, is)).toBe(0);
  });
  it('goes where a triangle has a line of it, though its colour as a whole is right', () => {
    const colours = paint((c) => (turnOf(c) >= 0.7 ? RED : CREAM)), line = paint((c) => (edge(c) ? [222, 170, 128] : turnOf(c) >= 0.7 ? RED : CREAM)), is = (s: number): boolean => line[s]![1] === 170, rgb = (s: number): Vec3 | null => colours[s] ?? null;
    expect(shown(ownColours(parts, rgb, null, SIZES).sources[0]!, is)).toBeGreaterThan(20);
    expect(shown(ownColours(parts, rgb, null, SIZES, null, (s) => line[s]!).sources[0]!, is)).toBe(0);
  });
  it('takes the mean tint of the skin beside it, not that of whatever triangle is nearest', () => {
    const colours = paint((c, t) => (turnOf(c) >= 0.7 ? RED : edge(c) ? [150, 125, 95] : (CREAM.map((v) => v * (1 + 0.05 * Math.sin(7.3 * t))) as Vec3))), was = parts[0]!.source, made = ownColours(parts, (s) => colours[s] ?? null, null, SIZES).sources[0]!;
    const lent = [...made.keys()].filter((t) => made[t] !== was[t]).map((t) => Math.abs(colours[made[t]!]![1] / CREAM[1] - 1));
    expect(lent.length).toBeGreaterThan(100);
    // Taken from the nearest the tints differ by 0.032 on average.
    expect(lent.reduce((a, b) => a + b, 0) / lent.length).toBeLessThan(0.012);
  });
  it('is told by the colour it is of, where the other side has another one that is nearer', () => {
    const BLUE: Vec3 = [60, 115, 125], GREY: Vec3 = [110, 100, 90], YELLOW: Vec3 = [165, 155, 80], colours = paint((c) => (turnOf(c) >= 0.7 ? (c[2] > 10 ? GREY : YELLOW) : edge(c) && c[2] > 10.5 && c[2] < 12.5 ? YELLOW : BLUE)), is = (s: number): boolean => colours[s] === YELLOW;
    expect(shown(parts[0]!.source, is)).toBeGreaterThan(1);
    expect(shown(ownColours(parts, (s) => colours[s] ?? null, null, SIZES).sources[0]!, is)).toBe(0);
  });
  it('goes with a narrow edge of what was chosen that stayed on the rest, not with a broad one', () => {
    const ball = connect(sphere(10, 160)), inner = cutObject(engine, ball, pick(ball, (c) => turnOf(c) < 0.66)).parts, list = [inner.find((p) => p.chosen)!.mesh as Local, inner.find((p) => !p.chosen)!.mesh as Local];
    /** The pale skin left on the rest, before and after, mm2, where all within this turn was chosen. */
    const left = (turn: number): number[] => {
      const on = pick(ball, (c) => turnOf(c) < turn), rest = list[1]!, pale = (source: Int32Array): number => source.reduce((sum, s, t) => (s >= 0 && on[s] ? sum + triangleArea(rest.positions, rest.indices, t) : sum), 0);
      return [rest.source, ownColours(list, (s) => (on[s] ? CREAM : RED), null, SIZES, { mesh: ball, on, rest: [false, true] }).sources[1]!].map(pale);
    };
    const [narrow, broad] = [left(0.7), left(0.8)];
    expect(narrow[0]).toBeGreaterThan(10);
    expect(narrow[1]).toBe(0);
    expect(broad[1]).toBe(broad[0]);
  });
});
