import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { bestWayUp, colourCandidates, colourChanges, connect, loadEngine, naturalParts, planCuts, smoothOutline, triangleArea, withinRoom, withoutHoles, wrapped, type Engine, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const sizes = { ...splitterDefaults.wayUp, ...splitterDefaults.autoSplit, ...splitterDefaults.partPlan }, plate = { widthMm: 256, depthMm: 256, heightMm: 256 };
const mid = (m: { positions: Float32Array; indices: Uint32Array }, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
const paintBy = (m: { positions: Float32Array; indices: Uint32Array }, f: (c: Vec3) => number): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => f(mid(m, t)));
const DOWN: Vec3 = [0, 0, -1];

describe('filament changes', () => {
  // Fine triangles, so that each lies within a colour.
  const block = () => partOf(engine.Manifold.cube([10, 10, 10]).refine(20));
  it('counts none for colours one above the other, one at the layer where they meet', () => {
    const b = block();
    expect(colourChanges(b, paintBy(b, (c) => (c[2] < 5 ? 0 : 1)), null, DOWN, 0.2)).toBeLessThanOrEqual(2);
  });
  it('counts one in every layer for colours side by side', () => {
    const b = block(), n = colourChanges(b, paintBy(b, (c) => (c[0] < 5 ? 0 : 1)), null, DOWN, 0.2);
    expect(n).toBeGreaterThanOrEqual(49);
    expect(n).toBeLessThanOrEqual(51);
  });
  it('counts only what is asked for', () => {
    const b = block(), paint = paintBy(b, (c) => (c[0] < 5 ? 0 : 1));
    expect(colourChanges(b, paint, (t) => paint[t] === 0, DOWN, 0.2)).toBe(0);
  });
});

describe('areas of colour', () => {
  it('finds two eyes, each with its pupil, and leaves the main colour', () => {
    const ball = partOf(engine.Manifold.sphere(30, 160));
    const eye = (c: Vec3, x: number): number => Math.hypot(c[0] - x, c[2] - 10) < 3 ? 2 : Math.hypot(c[0] - x, c[2] - 10) < 7 ? 1 : 0;
    const paint = paintBy(ball, (c) => (c[1] < 0 ? Math.max(eye(c, -10), eye(c, 10)) : 0));
    const found = colourCandidates(ball, paint, sizes);
    expect(found).toHaveLength(2);
    // Each takes its white and its pupil.
    for (const f of found) expect(new Set([...f.triangles.keys()].filter((t) => f.triangles[t]).map((t) => paint[t]))).toEqual(new Set([1, 2]));
  });
  it('skips specks and what covers most of the part', () => {
    const ball = partOf(engine.Manifold.sphere(30, 160));
    expect(colourCandidates(ball, paintBy(ball, (c) => (Math.hypot(c[0], c[2]) < 1 && c[1] < 0 ? 1 : 0)), sizes)).toHaveLength(0);
    expect(colourCandidates(ball, paintBy(ball, (c) => (c[0] > 2 ? 1 : 0)), sizes)).toHaveLength(0);
  });
});

describe('support on the finished surface', () => {
  it('counts what rests on support apart for faces that are not seen', () => {
    // A top of 40 x 40 on a leg of 10 x 10: its underside rests on support.
    const table = partOf(engine.Manifold.union(engine.Manifold.cube([10, 10, 30]).translate([15, 15, 0]), engine.Manifold.cube([40, 40, 5]).translate([0, 0, 30])));
    const under = Uint8Array.from({ length: table.indices.length / 3 }, (_, t) => Number(Math.abs(mid(table, t)[2] - 30) < 1e-3));
    const stand = { ...sizes, leastMm3: 1e9 };
    const seen = bestWayUp(table, stand, 1).now, hidden = bestWayUp(table, stand, 1, under).now;
    expect(seen.skinTouchedMm2).toBeGreaterThan(1000);
    expect(hidden.skinTouchedMm2).toBe(0);
    expect(hidden.touchedMm2).toBeCloseTo(seen.touchedMm2);
    // Counting it more makes the way it stands cost more, only where it is seen.
    expect(bestWayUp(table, { ...stand, visibleTimes: 4 }, 1).now.costMm3).toBeGreaterThan(bestWayUp(table, { ...stand, visibleTimes: 4 }, 1, under).now.costMm3);
  });
});

describe('planning cuts for printing', () => {
  it('plans cuts after which a body with arms out to two sides needs no support', () => {
    // A body with one arm reaching out to the side and one to the back: however it lies, one of them hangs in the air.
    const body = engine.Manifold.cube([30, 30, 60]), arm = engine.Manifold.cylinder(40, 6, 6, 48).rotate([0, 90, 0]).translate([30, 15, 30]), back = engine.Manifold.cylinder(40, 6, 6, 48).rotate([-90, 0, 0]).translate([15, 30, 40]);
    const part = partOf(engine.Manifold.union([body, arm, back]));
    const triangles = Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => Number(mid(part, t)[0] > 30 + 1e-3));
    const { ideas, fits } = planCuts(engine, part, plate, { ...sizes, leastSavedMm3: 0, leastSavedShare: 0 }, null, [{ kind: 'limb', name: 'Arm', triangles, plane: { normal: [1, 0, 0], point: [30, 15, 30] } }]);
    expect(fits).toBe(true);
    // The arm is taken, and no straight cut right through the body: that seam would look unnatural.
    expect(ideas.find((i) => i.kind === 'limb')).toMatchObject({ chosen: true });
    expect(ideas.some((i) => i.kind === 'plane')).toBe(false);
    const chosen = ideas.filter((i) => i.chosen);
    expect(chosen.length).toBeGreaterThan(0);
    for (const c of chosen) {
      expect(c.gainMm3).toBeGreaterThan(0);
      expect(c.supportAfterMm3).toBeLessThan(50);
    }
  });
  it('cuts off a patch of another colour when the filament changes it saves pay for the seam', () => {
    const block = partOf(engine.Manifold.cube([40, 40, 40]).refine(40));
    // A square of another colour on the front: in one piece, every layer it reaches has a change.
    const paint = paintBy(block, (c) => (c[1] < 1e-3 && Math.abs(c[0] - 20) < 8 && Math.abs(c[2] - 20) < 8 ? 1 : 0));
    const [patch] = colourCandidates(block, paint, sizes);
    expect(patch).toBeDefined();
    const { ideas } = planCuts(engine, block, plate, sizes, paint, [{ ...patch!, name: 'Patch' }]);
    const idea = ideas.find((i) => i.kind === 'colour')!;
    expect(idea).toMatchObject({ chosen: true, why: 'colours' });
    expect(idea.changesBefore).toBeGreaterThan(70);
    // Its corners are rounded off to look clean, so a few changes stay where they were.
    expect(idea.changesAfter).toBeLessThan(0.2 * idea.changesBefore);
    // Printed in one colour, it is not worth a seam.
    expect(planCuts(engine, block, plate, sizes, null, [{ ...patch!, name: 'Patch' }]).ideas.filter((i) => i.chosen)).toHaveLength(0);
  });
  it('leaves a block alone', () => {
    expect(planCuts(engine, partOf(engine.Manifold.cube([40, 40, 40])), plate, sizes, null, []).ideas.filter((i) => i.chosen)).toHaveLength(0);
  });
});

describe('outline of an area', () => {
  // A patch on the top of a block whose edge has teeth 1 mm deep and 1 mm wide.
  const top = () => partOf(engine.Manifold.cube([40, 40, 4]).refine(80));
  /** How far the right edge of an area wanders from row to row (rows 0.5 mm apart), mm: the teeth make it 0.5. */
  const wander = (m: { positions: Float32Array; indices: Uint32Array }, on: Uint8Array): number => {
    const right = new Map<number, number>();
    on.forEach((v, t) => { if (v) { const c = mid(m, t), row = Math.floor(c[1] * 2); if (row > 22 && row < 56) right.set(row, Math.max(right.get(row) ?? -Infinity, c[0])); } });
    const xs = [...right.values()], mean = xs.reduce((s, v) => s + v, 0) / xs.length;
    return Math.sqrt(xs.reduce((s, v) => s + (v - mean) ** 2, 0) / xs.length);
  };
  it('takes the teeth away, and keeps the area where it was', () => {
    const b = top(), toothed = paintBy(b, (c) => Number(c[2] > 3.9 && Math.abs(c[0] - 20) < 10 + (Math.floor(c[1]) % 2) && Math.abs(c[1] - 20) < 10));
    const smooth = smoothOutline(b, toothed, 1.5);
    expect(wander(b, toothed)).toBeGreaterThan(0.4);
    expect(wander(b, smooth)).toBeLessThan(0.25);
    const count = (m: Uint8Array): number => m.reduce((s, v) => s + v, 0);
    expect(Math.abs(count(smooth) - count(toothed))).toBeLessThan(0.15 * count(toothed));
    // Nothing off the top.
    smooth.forEach((v, t) => { if (v) expect(mid(b, t)[2]).toBeGreaterThan(3.9); });
  });
  it('leaves it as it is at 0 mm', () => {
    const b = top(), on = paintBy(b, (c) => Number(c[2] > 3.9 && c[0] < 20));
    expect(smoothOutline(b, on, 0)).toBe(on);
  });
});

describe('slivers of a smoothed outline', () => {
  it('gives the small ones to the colour around them, as the saved project does, and keeps a large one', () => {
    const b = partOf(engine.Manifold.cube([40, 40, 4]).refine(80));
    // A square with one thin tooth (a sliver once smoothed) and, joined by a thin neck, a large lobe that stays its own colour.
    const paint = paintBy(b, (c) => Number(c[2] > 3.9 && ((Math.abs(c[0] - 15) < 8 && Math.abs(c[1] - 20) < 8) || (c[0] > 22 && c[0] < 23.5 && Math.abs(c[1] - 20) < 1) || (c[0] >= 23 && c[0] < 26 && Math.abs(c[1] - 20) < 0.5) || (c[0] >= 26 && c[0] < 36 && Math.abs(c[1] - 20) < 6))));
    const [area] = colourCandidates(b, paint, { ...sizes, leastAreaMm2: 1 });
    expect(area?.slivers).toBeDefined();
    const areaOf = (ts: Iterable<number>): number => { let a = 0; for (const t of ts) a += triangleArea(b.positions, b.indices, t); return a; };
    // Nothing given to the main colour is a large piece: the lobe, if the smoothing left it out, stays.
    expect(areaOf(area!.slivers!.toMain)).toBeLessThan(10);
  });
});

describe('parts of a multicolour area', () => {
  const cube = () => partOf(engine.Manifold.cube([40, 40, 40]).refine(40)), all = { ...sizes, leastPatchMm2: 2 };
  it('also offers each colour of a large area with the smaller pieces it touches, such as a shell with its rim', () => {
    // On top: a plate of colour 2 on each side of a strip of colour 3.
    const b = cube(), paint = paintBy(b, (c) => (c[2] > 40 - 1e-3 ? (Math.abs(c[0] - 20) < 2 ? 3 : 2) : 1));
    const found = colourCandidates(b, paint, all).map((c) => ({ left: [...c.triangles.keys()].filter((t) => c.triangles[t] && mid(b, t)[0] < 18).length, strip: [...c.triangles.keys()].filter((t) => c.triangles[t] && Math.abs(mid(b, t)[0] - 20) < 2).length, right: [...c.triangles.keys()].filter((t) => c.triangles[t] && mid(b, t)[0] > 22).length }));
    // The whole top, and each plate with the strip.
    expect(found.some((f) => f.left && f.strip && f.right)).toBe(true);
    expect(found.some((f) => f.left && f.strip && !f.right)).toBe(true);
    expect(found.some((f) => !f.left && f.strip && f.right)).toBe(true);
  });
  it('gives a small area the rim beside it in another hue, such as the silver rim of an eye, but not shading', () => {
    const b = cube(), r = (c: Vec3): number => Math.hypot(c[0] - 20, c[1] - 20), top = (c: Vec3): boolean => c[2] > 40 - 1e-3;
    const paint = paintBy(b, (c) => (top(c) && r(c) < 5 ? 2 : 1)), rim = (c: Vec3): boolean => top(c) && r(c) >= 5 && r(c) < 6.5;
    // A grey rim on a blue head, the head shaded darker towards one side.
    const colour = (t: number): [number, number, number] => { const c = mid(b, t), shade = 0.6 + 0.4 * (c[0] / 40); return rim(c) ? [160, 185, 190] : [105 * shade, 184 * shade, 204 * shade]; };
    const [eye] = colourCandidates(b, paint, all, colour), ring = [...paint.keys()].filter((t) => { const c = mid(b, t); return top(c) && r(c) > 5.3 && r(c) < 6.2; });
    expect(ring.filter((t) => eye!.triangles[t]).length).toBeGreaterThan(0.8 * ring.length);
    expect([...eye!.triangles.keys()].filter((t) => eye!.triangles[t] && r(mid(b, t)) > 7.5).length).toBe(0);
    // With only shading beside it, nothing is added.
    const [plain] = colourCandidates(b, paint, all, (t) => { const c = mid(b, t), shade = 0.6 + 0.4 * (c[0] / 40); return [105 * shade, 184 * shade, 204 * shade]; });
    expect([...plain!.triangles.keys()].filter((t) => plain!.triangles[t] && r(mid(b, t)) > 6.5).length).toBe(0);
  });
});

describe('natural parts', () => {
  it('takes every limb, an eye on a limb, and a shell of its own colour, but not a patch of the main colour', () => {
    const b = partOf(engine.Manifold.cube([40, 40, 40]).refine(40)), n = b.indices.length / 3;
    const mask = (f: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: n }, (_, t) => Number(f(mid(b, t))));
    const top = (c: Vec3): boolean => c[2] > 30, eye = (c: Vec3): boolean => c[2] > 32 && c[2] < 36 && c[1] < 1e-3 && c[0] > 18 && c[0] < 22;
    const back = (c: Vec3): boolean => c[1] > 40 - 1e-3, patch = (c: Vec3): boolean => c[0] < 1e-3 && c[2] < 20;
    const paint = paintBy(b, (c) => (eye(c) ? 3 : back(c) && !top(c) ? 2 : 1));
    const cands = [
      { kind: 'limb' as const, name: 'head', triangles: mask(top), plane: { normal: [0, 0, 1] as Vec3, point: [20, 20, 30] as Vec3 } },
      { kind: 'colour' as const, name: 'eye', triangles: mask(eye) },
      { kind: 'colour' as const, name: 'shell', triangles: mask((c) => back(c) && !top(c)) },
      { kind: 'colour' as const, name: 'patch', triangles: mask(patch) },
      // A second, smaller shell (a belly) stays on the body; the other piece of the first, cut where it turns, goes with it.
      { kind: 'colour' as const, name: 'belly', triangles: mask((c) => c[1] < 1e-3 && c[2] < 20) },
    ];
    const sizes = { smallShare: 0.03, inlayShare: 0.9, shellMainShare: 0.05 };
    for (const t of cands[4]!.triangles.keys()) if (cands[4]!.triangles[t]) paint[t] = 4;
    expect([...naturalParts(b, cands, paint, sizes)].sort()).toEqual([0, 1, 2]);
    const under = { kind: 'colour' as const, name: 'under', triangles: mask((c) => c[2] < 1e-3 && c[1] > 30), whole: 7 };
    for (const t of under.triangles.keys()) if (under.triangles[t]) paint[t] = 2;
    expect([...naturalParts(b, [...cands.slice(0, 2), { ...cands[2]!, whole: 7 }, ...cands.slice(3), under], paint, sizes)].sort()).toEqual([0, 1, 2, 5]);
  });
});

describe('holes in an area', () => {
  it('takes in a hole it surrounds, such as the light in an eye, but not a loose shell elsewhere', () => {
    const b = partOf(engine.Manifold.union([engine.Manifold.cube([40, 40, 40]), engine.Manifold.cube([2, 2, 2]).translate([50, 0, 0])]).refine(20));
    const eye = (c: Vec3): boolean => c[2] > 40 - 1e-3 && Math.hypot(c[0] - 20, c[1] - 20) < 10, light = (c: Vec3): boolean => Math.hypot(c[0] - 18, c[1] - 22) < 2.5;
    const on = paintBy(b, (c) => Number(eye(c) && !light(c))), out = withoutHoles(b, on);
    for (let t = 0; t < on.length; t++) {
      const c = mid(b, t);
      if (eye(c)) expect(out[t]).toBe(1);
      if (c[0] > 45) expect(out[t]).toBe(0);
    }
  });
});

describe('areas round a corner', () => {
  const box = () => partOf(engine.Manifold.cube([40, 40, 40]).refine(40));
  it('cuts an area that goes over an edge in two, where it turns', () => {
    const b = box(), on = paintBy(b, (c) => Number(Math.abs(c[0] - 20) < 8 && ((c[2] > 40 - 1e-3 && c[1] < 12) || (c[1] < 1e-3 && c[2] > 28))));
    const parts = wrapped(b, on, sizes);
    expect(parts).toHaveLength(2);
    // Each is one face of the box.
    for (const part of parts) {
      const top = [...part.keys()].filter((t) => part[t] && mid(b, t)[2] > 40 - 1e-3).length, front = [...part.keys()].filter((t) => part[t] && mid(b, t)[1] < 1e-3).length;
      expect(Math.min(top, front)).toBeLessThan(0.1 * Math.max(top, front));
    }
  });
  it('works on a dense area of over 100,000 triangles', () => {
    const b = partOf(engine.Manifold.cube([40, 40, 40]).refine(200)), on = paintBy(b, (c) => Number(c[2] > 40 - 1e-3 || c[1] < 1e-3));
    expect(wrapped(b, on, sizes)).toHaveLength(2);
  });
  it('leaves an area whole when one side of the turn is a thin strip', () => {
    const b = box(), on = paintBy(b, (c) => Number((c[2] > 40 - 1e-3 && Math.abs(c[0] - 20) < 15) || (c[1] < 1e-3 && c[2] > 39 && Math.abs(c[0] - 20) < 15)));
    expect(wrapped(b, on, sizes)).toEqual([on]);
  });
  it('leaves the round back of a figure whole: it only turns from left to right', () => {
    const b = partOf(engine.Manifold.sphere(20, 96).scale([1, 0.8, 1.3])), on = paintBy(b, (c) => Number(c[1] > 4 && Math.abs(c[2]) < 18));
    expect(wrapped(b, on, sizes)).toEqual([on]);
  });
  it('leaves a knob whole, whichever way it points', () => {
    const b = partOf(engine.Manifold.sphere(20, 96));
    for (const way of [[-1, -0.2, 0.3], [0.5, 0.1, 1], [1, 0.5, -0.1], [0.4, -1, 0.1]] as const) {
      const l = Math.hypot(...way), on = paintBy(b, (c) => Number(c[0] * way[0] + c[1] * way[1] + c[2] * way[2] > 2 * l));
      expect(wrapped(b, on, sizes), way.join()).toEqual([on]);
    }
  });
  it('leaves a round knob whole that points slanted down, however far down and to whichever side', () => {
    const b = partOf(engine.Manifold.sphere(20, 96));
    for (const cut of [0, 2, 8]) for (const side of [0, 15, 30, 45]) for (const slant of [20, 30, 35, 40, 45, 55]) {
      const a = (slant * Math.PI) / 180, z = (side * Math.PI) / 180, way = [Math.sin(a) * Math.cos(z), Math.sin(a) * Math.sin(z), -Math.cos(a)] as const;
      const on = paintBy(b, (c) => Number(c[0] * way[0] + c[1] * way[1] + c[2] * way[2] > cut));
      expect(wrapped(b, on, sizes), [cut, side, slant].join()).toHaveLength(1);
    }
  });
  it('leaves a boot whole, whose two sides face opposite ways', () => {
    const b = partOf(engine.Manifold.cylinder(40, 8, 8, 64).rotate([30, 0, 0])), on = paintBy(b, (c) => Number(c[2] < 20));
    expect(wrapped(b, on, sizes)).toEqual([on]);
  });
  it('never cuts a small area in two, such as the end of a tail', () => {
    const b = partOf(engine.Manifold.cube([40, 40, 40]).refine(40)), paint = paintBy(b, (c) => Number(Math.abs(c[0] - 20) < 5 && ((c[2] > 40 - 1e-3 && c[1] < 6) || (c[1] < 1e-3 && c[2] > 34))));
    expect(colourCandidates(b, paint, sizes)).toHaveLength(1);
  });
  it('leaves a flat area whole', () => {
    const b = box(), on = paintBy(b, (c) => Number(c[2] > 40 - 1e-3 && Math.abs(c[0] - 20) < 8));
    expect(wrapped(b, on, sizes)).toEqual([on]);
  });
});

describe('withinRoom', () => {
  const idea = (name: string, kind: 'limb' | 'colour' | 'plane', gainMm3: number, pair?: string, chosen = true) => ({ name, kind, gainMm3, chosen, ...(pair && { pair }) });
  const names = (ideas: ReturnType<typeof idea>[], room: number): string[] => { const s = withinRoom(ideas, room); return ideas.filter((i) => s.has(i)).map((i) => i.name); };
  const all = [idea('patch', 'colour', 9000), idea('left eye', 'colour', 400, 'eyes'), idea('right eye', 'colour', 400, 'eyes'), idea('belly', 'colour', 20000), idea('head', 'limb', -3000), idea('left leg', 'limb', 800, 'legs'), idea('right leg', 'limb', 700, 'legs'), idea('tail', 'limb', 100), idea('spare', 'colour', 90000, undefined, false)];

  it('takes the limbs before a patch that seems to save more, then what saves most', () => {
    expect(names(all, 4)).toEqual(['head', 'left leg', 'right leg', 'tail']);
    expect(names(all, 5)).toEqual(['belly', 'head', 'left leg', 'right leg', 'tail']);
    expect(names(all, 6)).toEqual(['patch', 'belly', 'head', 'left leg', 'right leg', 'tail']);
  });
  it('takes a pair both or neither, and gives the places it does not fit in to the next', () => {
    expect(names(all, 1)).toEqual(['tail']);
    expect(names(all, 7)).toEqual(['patch', 'belly', 'head', 'left leg', 'right leg', 'tail']);
  });
  it('takes the eyes after the limbs and before patches that save more', () => {
    const s = withinRoom(all, 6, (i) => i.name.endsWith(' eye'));
    expect(all.filter((i) => s.has(i)).map((i) => i.name)).toEqual(['left eye', 'right eye', 'head', 'left leg', 'right leg', 'tail']);
  });
  it('takes all that pay when there is room, never one that does not, and none without room', () => {
    expect(names(all, 8)).toEqual(all.filter((i) => i.chosen).map((i) => i.name));
    expect(names(all, 0)).toEqual([]);
    expect(names([idea('cut to fit', 'plane', Infinity)], 1)).toEqual(['cut to fit']);
  });
});
