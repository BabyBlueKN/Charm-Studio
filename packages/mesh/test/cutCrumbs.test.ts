import { beforeAll, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { cutCrumbs, loadEngine, type Engine } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
/** A cube; `skin`: how many of its 12 triangles are of the finished surface. */
function cube(mm: number, skin: number, chosen = false) {
  const s = engine.Manifold.cube([mm, mm, mm]).getMesh(), indices = Uint32Array.from(s.triVerts);
  return { mesh: { positions: Float32Array.from(s.vertProperties), indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => (t < skin ? t : -1)) }, volumeMm3: mm ** 3, chosen };
}

it('leaves out what came loose inside and what is too small to print, and keeps the rest', () => {
  const crumbs = (...parts: ReturnType<typeof cube>[]): boolean[] => cutCrumbs(parts, D.cutCrumbs);
  // The body; an inside corner; a piece with skin of the figure; a tiny piece with skin; an inside piece too large to be left out.
  expect(crumbs(cube(40, 12), cube(6, 0), cube(6, 6), cube(3, 12), cube(12, 0))).toEqual([false, true, false, true, false]);
  // What was chosen stays, however small; so does the largest of the rest.
  expect(crumbs(cube(1, 0, true), cube(3.5, 0))).toEqual([false, false]);
  // The hair taken off a head that everything else came off before: a lump of the inside is all that is left. With skin on it, it is a part.
  expect(crumbs(cube(42, 12, true), cube(10.5, 0))).toEqual([false, true]);
  expect(crumbs(cube(42, 12, true), cube(10.5, 6))).toEqual([false, false]);
  expect(crumbs(cube(42, 12, true), cube(20, 0))).toEqual([false, false]);
  // A splinter of what was chosen, beside something very much larger: only where that is asked for, or from cleanup 25.
  const hair = [cube(42, 12, true), cube(3, 12, true), cube(40, 12)];
  expect(cutCrumbs(hair, { ...D.cutCrumbs, chosenShare: 0 })).toEqual([false, false, false]);
  expect(cutCrumbs(hair, { ...D.cutCrumbs, chosenShare: D.byHand.splinterShare })).toEqual([false, true, false]);
  expect(cutCrumbs([cube(5, 12, true), cube(3, 12, true), cube(40, 12)], { ...D.cutCrumbs, chosenShare: D.byHand.splinterShare })).toEqual([false, false, false]);
  // Of several chosen pieces, the claws of a foot, only a speck is left out.
  expect(crumbs(cube(5, 12, true), cube(3, 12, true), cube(1, 12, true), cube(40, 12))).toEqual([false, false, true, false]);
});
it('leaves out a splinter of what was chosen that has no skin, in a split of now only', () => {
  const parts = [cube(12, 6, true), cube(2.5, 0, true), cube(1.6, 0, true), cube(1.6, 12, true), cube(40, 12)].map((p) => (p.volumeMm3 === 1.6 ** 3 ? { ...p, mesh: { ...p.mesh, positions: p.mesh.positions.map((v, i) => (i % 3 ? v : v * 2.5)) } } : p));
  // Too large, a splinter, and one with skin of the figure, such as a claw.
  expect(cutCrumbs(parts, { ...D.cutCrumbs, chosenShare: 0, ...D.hiddenCrumb })).toEqual([false, false, true, false, false]);
  expect(cutCrumbs(parts, { ...D.cutCrumbs, chosenShare: 0 })).toEqual([false, false, false, false, false]);
});
it('leaves out a crumb beside the one large piece that was chosen, but no claw of a foot, and only from cleanup 25', () => {
  // The knob, and a crumb of less than a hundredth of it; one as long that is more; one that is longer than a crumb.
  const knob = [cube(12, 12, true), cube(2.5, 12, true), cube(3, 12, true), cube(40, 12)], sizes = D.cutCrumbs;
  expect(cutCrumbs(knob, sizes)).toEqual([false, true, false, false]);
  expect(cutCrumbs([cube(30, 12, true), cube(4.5, 12, true), cube(40, 12)], sizes)).toEqual([false, false, false]);
  expect(cutCrumbs(knob, { ...sizes, chosenShare: 0 })).toEqual([false, false, false, false]);
  // Three claws, alike in size.
  expect(cutCrumbs([cube(3.5, 12, true), cube(3, 12, true), cube(2.2, 12, true), cube(40, 12)], sizes)).toEqual([false, false, false, false]);
});

it('leaves out a thread or a flake with next to nothing in it, however long and whatever is on it, from cleanup 39', () => {
  const thread = { ...cube(1, 12), volumeMm3: 0.001 }, at = thread.mesh.positions.map((v, i) => (i % 3 ? v / 100 : v * 9)), long = { ...thread, mesh: { ...thread.mesh, positions: at } };
  for (const chosen of [false, true]) {
    const parts = [cube(40, 12), cube(20, 12, true), { ...long, chosen }];
    expect(cutCrumbs(parts, D.cutCrumbs)).toEqual([false, false, false]);
    expect(cutCrumbs(parts, { ...D.cutCrumbs, ...D.nothingCrumb })).toEqual([false, false, true]);
    // A lash as long as that has enough in it to be printed.
    expect(cutCrumbs([parts[0]!, parts[1]!, { ...long, chosen, volumeMm3: 0.5 }], { ...D.cutCrumbs, ...D.nothingCrumb })).toEqual([false, false, false]);
  }
});
