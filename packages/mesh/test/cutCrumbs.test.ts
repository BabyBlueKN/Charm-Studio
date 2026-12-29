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
  // A splinter of what was chosen, beside something very much larger: only where that is asked for.
  const hair = [cube(42, 12, true), cube(3, 12, true), cube(40, 12)];
  expect(crumbs(...hair)).toEqual([false, false, false]);
  expect(cutCrumbs(hair, { ...D.cutCrumbs, chosenShare: D.byHand.splinterShare })).toEqual([false, true, false]);
  expect(cutCrumbs([cube(5, 12, true), cube(3, 12, true), cube(40, 12)], { ...D.cutCrumbs, chosenShare: D.byHand.splinterShare })).toEqual([false, false, false]);
  // Of several chosen pieces, the claws of a foot, only a speck is left out.
  expect(crumbs(cube(5, 12, true), cube(3, 12, true), cube(1, 12, true), cube(40, 12))).toEqual([false, false, true, false]);
});
