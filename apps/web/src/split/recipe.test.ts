import { describe, expect, it } from 'vitest';
import { THROUGH_ITSELF as THROUGH_OF_MESH, CLEANUP as CLEANUP_OF_MESH, footsIn, MAGNET_LAYOUT as MAGNET_LAYOUT_OF_MESH, PEG_LAYOUT as PEG_LAYOUT_OF_MESH, PEG_SHAPES } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { cutGap, NO_LAYOUTS, LEFT_MOST, leftNumbers, THROUGH_ITSELF, sizeGuessWords, sizeSource, unitsTogether, type FileBox, outlineSizes, taperShape, taperSizes, withSeams, testGapsFor, uncutSteps, CLEANUP, LINE_CLEANUP, DRAWN_CLEANUP, FOOT_CLEANUP, loopStep, cleanAsk, planTries, hollowOf, defaultRecipe, isMagnet, stampOf, jointKey, MAGNET_LAYOUT, madeOf, PEG_LAYOUT, recipeVersion, madeOtherwise, reach, readRecipe, recipeProblem, sameMade, sizeFromFile, splitStep, type CutStep, type ObjectStep } from './recipe';
import type { Opened } from './worker';

const file = (size: [number, number, number], up: 'y' | 'z' = 'y', unitMm = up === 'y' ? 1000 : 1): Opened => ({ triangles: 1, coloured: false, coloursElsewhere: false, picture: null, pictureMissing: false, size, up, unitMm });

it('reads the numbers and colors of finished parts, and opens a recipe without them, or with ones it cannot read, as before', () => {
  const recipe = (looks?: unknown) => ({ version: 1, checked: 1, tallMm: 60, turns: 0, names: {}, cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null, made: [1, 2], ...(looks !== undefined && { looks }) }] });
  const good = { version: 1, parts: { '0.1': { number: 2, tint: 'rgb(60,140,230)' }, '0.2': { number: 1 } } }, read = (looks?: unknown) => readRecipe(recipe(looks))!.cuts[0]!;
  expect(read(good).looks).toEqual(good);
  expect(read()).toEqual(recipe().cuts[0]);
  for (const bad of [null, { ...good, version: 2 }, { version: 1, parts: {} }, { version: 1, parts: { a: { number: 0 } } }, { version: 1, parts: { a: { number: 1 }, b: { number: 1 } } }, { version: 1, parts: { a: { number: 1, tint: 'url(x)' } } }]) expect(read(bad)).toEqual(recipe().cuts[0]);
});

it('reads back a part that was deleted, and refuses a damaged one', () => {
  const cut = { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null, made: [1, 2] }, read = (step: unknown) => readRecipe({ version: 1, checked: 1, tallMm: 60, turns: 0, names: {}, cuts: [cut, step] });
  const good = { part: '0.2', drop: true, made: [] };
  expect(read(good)!.cuts[1]).toEqual({ part: '0.2', drop: true }); // it makes nothing, so there is nothing to compare with
  for (const bad of [{ part: '0.2', drop: false }, { part: 'x', drop: true }, { ...good, plane: cut.plane }, { ...good, seams: CLEANUP }]) expect(read(bad)).toBeNull();
  // Another model than with the part: the 3D Editor has to hear of it.
  const of = (cuts: unknown[]) => stampOf({ tallMm: 60, turns: 0, cuts: cuts as never });
  expect(of([cut, good])).not.toBe(of([cut]));
});

it('reads back a straight cut whose seam was moved, opens one from before as it was, and refuses a damaged line', () => {
  const cut = { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null, made: [1, 2] }, read = (bend?: unknown) => readRecipe({ version: 1, checked: 1, tallMm: 60, turns: 0, names: {}, cuts: [{ ...cut, ...(bend !== undefined && { bend }) }] });
  const good = { line: [[4, 0, 5], [0, 4, 7], [-4, 0, 5]] };
  expect(read(good)!.cuts[0]).toMatchObject({ bend: good });
  expect(read()!.cuts[0]).toEqual(cut);
  for (const bad of [null, {}, { line: [] }, { line: [[4, 0, 5], [0, 4, 7]] }, { line: [[4, 0, 5], [0, 4, 7], [-4, 0, null]] }, { line: Array.from({ length: 20001 }, () => [0, 0, 5]) }]) expect(read(bad)).toBeNull();
});

describe('first size of a model', () => {
  it('takes the height in the file, exactly', () => {
    expect(defaultRecipe(file([0.1, 0.1234567, 0.1]))).toMatchObject({ tallMm: 123.4567, turns: 1 });
    expect(defaultRecipe(file([30, 40, 61.23456], 'z'))).toMatchObject({ tallMm: 61.23456, turns: 0 });
  });
  it('takes a GLB in millimeters for what it is', () => expect(defaultRecipe(file([40, 80, 30])).tallMm).toBe(80));
  it('takes something flat by its longest side: a sign 3 mm high stays 3 mm high', () => {
    expect(defaultRecipe(file([80, 60, 3], 'z')).tallMm).toBe(3);
    expect(sizeSource(file([80, 60, 3], 'z')).from).toBe('file');
    expect(sizeSource(file([0.08, 0.003, 0.06])).from).toBe('file');
    expect(defaultRecipe(file([80, 3, 60])).tallMm).toBe(3);
    expect(defaultRecipe(file([80, 60, 0], 'z')).tallMm).toBe(150);
  });
  it('says so when the file does not have a usable one', () => {
    const f = file([1.2, 1.9, 1.1]);
    expect(defaultRecipe(f).tallMm).toBe(150);
    expect(sizeFromFile(f, 150)).toBe(false);
    expect(sizeFromFile(file([40, 80, 30]), 80)).toBe(true);
    expect(sizeFromFile(file([40, 80, 30]), 90)).toBe(false);
  });
  it('says aloud when the first size is a guess: no size that can be right, or numbers taken as millimeters', () => {
    const mm = (v: number): string => `${v} mm`;
    // In the file as it is written: nothing to say.
    expect(sizeSource(file([0.1, 0.12, 0.1])).from).toBe('file');
    expect(sizeGuessWords(file([0.1, 0.12, 0.1]), mm)).toBeNull();
    expect(sizeGuessWords(file([30, 40, 61], 'z'), mm)).toBeNull();
    // 1.9 units: what AI model sites write. The usual size, in one short line.
    expect(sizeSource(file([1.2, 1.9, 1.1]))).toMatchObject({ from: 'usual', saysMm: 1900 });
    expect(sizeGuessWords(file([1.2, 1.9, 1.1]), mm)).toBe('Opened at 150 mm tall.');
    expect(sizeGuessWords(file([1, 2, 1.5], 'z'), mm)).toBe('Opened at 112.5 mm tall.');
    // A GLB whose numbers are millimetres, though its kind says metres.
    expect(sizeSource(file([40, 80, 30])).from).toBe('as-mm');
    expect(sizeGuessWords(file([40, 80, 30]), mm)).toBe('Opened at 80 mm tall.');
  });
  it('judges files without a unit that were added together as one figure', () => {
    const at = (w: number, d: number, h: number, z = 0): FileBox => ({ low: [-w / 2, 0, z], high: [w / 2, d, z + h] });
    // A mouth of 3.2 mm beside a head of 40 mm, in any order; alone it can only be a guess.
    expect(unitsTogether([at(8, 2, 3.2), at(30, 30, 40)])).toEqual([1, null]);
    expect(unitsTogether([at(30, 30, 40), at(8, 2, 3.2), at(5, 5, 9)])).toEqual([null, 1, 1]);
    expect(unitsTogether([at(8, 2, 3.2)])).toEqual([null]);
    // Two eyes that lie 30 mm apart, as in their figure.
    expect(unitsTogether([at(4, 4, 4), at(4, 4, 4, 30)])).toEqual([1, 1]);
    // A figure 1.5 units high in two files: both together get the usual size, and keep their sizes beside each other.
    expect(unitsTogether([at(0.8, 0.5, 0.5, 1), at(0.6, 0.5, 1)])).toEqual([100, 100]);
    // Something much too large says nothing of itself, and nothing flat has a height to go by.
    expect(unitsTogether([at(3000, 20, 2000), at(30, 30, 40), at(4, 4, 0)])).toEqual([null, null, null]);
  });
  it('does not believe a GLB that is 0.6 to 2 units long: its longest side gets the usual size', () => {
    for (const long of [0.6, 1, 1.9, 2]) expect(defaultRecipe(file([long / 2, long, long / 3])).tallMm).toBe(150);
    expect(defaultRecipe(file([2, 0.5, 1])).tallMm).toBe(37.5); // a car
    expect(defaultRecipe(file([0.05, 0.1, 0.05])).tallMm).toBe(100);
    // Files in millimetres may be as large as they say.
    expect(defaultRecipe(file([300, 200, 800], 'z')).tallMm).toBe(800);
  });
});

it('reads back a recipe, and refuses one it does not understand', () => {
  const cut = { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null }, r = { version: 1, tallMm: 100, turns: 1, cuts: [cut, { ...cut, part: '0.1', at: [{ centre: [1, 2, 3], areaMm2: 4, reachMm: 2 }] }], names: { '0.1': 'Head' } };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  for (const bad of [null, {}, { ...r, version: 3 }, { ...r, tallMm: 0 }, { ...r, cuts: 'x' }, { ...r, cuts: [cut, { part: '0.1' }, cut] }, { ...r, cuts: [{ ...cut, at: [[1, 2, 3]] }] }]) expect(readRecipe(bad)).toBeNull();
});

it('reads back an object that was split off, beside straight cuts', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', object: 'BQo=' }, { part: '0.2', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  for (const object of ['', 'not text of ours!', 5, null]) expect(readRecipe({ ...r, cuts: [{ part: '0', object }] })).toBeNull();
});

it('reads back a flat base', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', base: { at: 5.5, upTo: 20 } }, { part: '0.1', object: 'BQo=' }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  for (const base of [null, 5, {}, { at: 1 }, { at: 'a', upTo: 2 }]) expect(readRecipe({ ...r, cuts: [{ part: '0', base }] })).toBeNull();
});

it('reads back a part made whole', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', object: 'BQo=' }, { part: '0.1', repair: { places: [0, 2], aroundMm: 2.5, fit: true } }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const smoothed = (smooth: unknown): unknown => readRecipe({ ...r, cuts: [{ part: '0', smooth }] });
  expect(smoothed({ spots: [{ triangle: 4, radiusMm: 5 }], keepColours: true })).not.toBeNull();
  // A place drawn around, and rough places found by the check: read back as they were, and refused when damaged.
  const loop = { eye: [0, -100, 5], ways: [[0, 1, 0], [0.1, 1, 0], [0.1, 1, 0.1]] }, drawn = { spots: [], area: loop, keepColours: false }, found = { spots: [], triangles: [0, 7, 9], keepColours: true };
  expect((smoothed(drawn) as { cuts: unknown[] }).cuts[0]).toEqual({ part: '0', smooth: drawn });
  expect((smoothed(found) as { cuts: unknown[] }).cuts[0]).toEqual({ part: '0', smooth: found });
  // With the limit it was made with; the same step without one is from before there was any, and is made again so.
  const even = { times: 3.5, overMm: 0.1, mostMm: 0.6 };
  expect((smoothed({ ...found, even }) as { cuts: unknown[] }).cuts[0]).toEqual({ part: '0', smooth: { ...found, even } });
  for (const bad of [null, 1, {}, { ...even, times: -1 }, { ...even, mostMm: '1' }]) expect(smoothed({ ...found, even: bad })).toBeNull();
  expect(smoothed({ ...drawn, even })).toBeNull();
  // A wide loop drawn close, one way of it far out to the side (looking forward only 0.038 of it): the geometry takes it, and so is it read back.
  const wide = { spots: [], area: { eye: [0, -10, 0], ways: [[-0.9993, 0.038, 0], [0, 1, 0.1], [0.9993, 0.038, 0], [0, 1, -0.1]] }, keepColours: true };
  expect(smoothed(wide)).not.toBeNull();
  // A split made on a lighter copy (a trial taken out again) cannot be made again the same, so it is not read.
  expect(readRecipe({ ...r, cuts: [{ part: '0', object: ['BQo='], lighter: { toleranceMm: 0.05, version: 1 } }] })).toBeNull();
  for (const bad of [
    { spots: [], area: { eye: [0, 0, 0], ways: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] }, keepColours: true },
    { spots: [], area: { eye: [0, 0], ways: loop.ways }, keepColours: true },
    { spots: [], area: { eye: loop.eye, ways: loop.ways.slice(0, 2) }, keepColours: true },
    { spots: [], area: { eye: loop.eye, ways: [...loop.ways, [0, -1, 0]] }, keepColours: true },
    { spots: [], triangles: [0, 1e30], keepColours: true },
    { spots: [], triangles: [0, -1], keepColours: true },
    { spots: [], triangles: [], keepColours: true },
    { spots: [], area: loop, triangles: [1], keepColours: true },
    { spots: [{ triangle: 4, radiusMm: 5 }], triangles: [1], keepColours: true },
  ]) expect(smoothed(bad)).toBeNull();
  for (const bad of [null, {}, { spots: [], keepColours: true }, { spots: [{ triangle: 4, radiusMm: 5 }] }, { spots: [{ triangle: -1, radiusMm: 5 }], keepColours: true }, { spots: [{ triangle: 1, radiusMm: 0 }], keepColours: true }]) expect(smoothed(bad)).toBeNull();
  expect(readRecipe({ ...r, lay: { on: true, stay: ['0.1'] } })?.lay).toEqual({ on: true, stay: ['0.1'] });
  expect(readRecipe({ ...r, lay: { on: true, stay: [], tilt: { '0.1': true, '0.2': false } } })?.lay).toEqual({ on: true, stay: [], tilt: { '0.1': true, '0.2': false } });
  for (const props of [true, 'steady', 'large'] as const) expect(readRecipe({ ...r, lay: { on: true, stay: [], props } })?.lay).toEqual({ on: true, stay: [], props });
  expect(readRecipe({ ...r, lay: { on: true, stay: [], props: 'held' as never } })).toBeNull();
  expect(readRecipe({ ...r, lay: { on: true, stay: [], props: false } })?.lay).toEqual({ on: true, stay: [], props: false });
  expect(readRecipe({ ...r, lay: { on: true, stay: [], necks: true } })?.lay).toEqual({ on: true, stay: [], necks: true });
  expect(readRecipe({ ...r, lay: { on: true, stay: [], necks: 'yes' as never } })).toBeNull();
  for (const lay of [null, {}, { on: true }, { on: true, stay: [], props: 1 }, { on: 1, stay: [] }, { on: true, stay: [3] }, { on: true, stay: [], tilt: ['0.1'] }, { on: true, stay: [], tilt: { '0.1': 1 } }, { on: true, stay: [], tilt: null }]) expect(readRecipe({ ...r, lay })).toBeNull();
  const deep = (deeper: unknown): unknown => readRecipe({ ...r, cuts: [{ part: '0', object: 'BQo=', deeper }] });
  expect(deep({ depthMm: 5, gapMm: 0 })).not.toBeNull();
  for (const bad of [null, 5, {}, { depthMm: 5 }, { depthMm: 0, gapMm: 0.1 }, { depthMm: 5, gapMm: -1 }]) expect(deep(bad)).toBeNull();
  for (const repair of [null, 5, {}, { aroundMm: 2, fit: true }, { places: [0], aroundMm: 0, fit: true }, { places: [0], aroundMm: 2, fit: 1 }, { places: [], aroundMm: 2, fit: true }, { places: [-1], aroundMm: 2, fit: true }]) expect(readRecipe({ ...r, cuts: [{ part: '0', repair }] })).toBeNull();
});

it('reads back the pegs', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [], names: {}, pegs: { on: true, gapMm: 0.2 } };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  for (const pegs of [null, true, { on: 1, gapMm: 0.1 }, { on: true }, { on: true, gapMm: -1 }]) expect(readRecipe({ ...r, pegs })).toBeNull();
});

it('reads back hollow parts, and gives a part what was chosen for the one it came from', () => {
  const whole = { on: true, wallMm: 2.5, solidMm: 10 }, off = { on: false, wallMm: 2, solidMm: 0 }, r = { version: 1, tallMm: 100, turns: 0, cuts: [], names: {}, hollow: { '0': whole, '0.2': off } };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  for (const h of [null, 5, {}, { on: true, wallMm: 0, solidMm: 1 }, { on: true, wallMm: 1 }]) expect(readRecipe({ ...r, hollow: { '0': h } })).toBeNull();
  expect(hollowOf(r.hollow, '0')).toBe(whole);
  expect(hollowOf(r.hollow, '0.1.2')).toBe(whole);
  expect(hollowOf(r.hollow, '0.2.1')).toBe(off);
  expect(hollowOf({}, '0.1').on).toBe(false);
});

it('knows how far a plane can go through a part', () => {
  const p = { min: [0, 0, 10], max: [10, 20, 40] } as { min: [number, number, number]; max: [number, number, number] };
  expect(reach(p, [0, 0, 1])).toEqual([10, 40]);
  expect(reach(p, [-1, 0, 0])).toEqual([-10, 0]);
});

it('replays all color masks as one step and rejects incomplete lists', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', object: ['BQo=', 'BA=='] }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  // On a model made ready the triangles that were made come after a `~`.
  for (const object of ['BQo=~BA==', '~BA==', 'BQo=~']) expect(readRecipe({ ...r, cuts: [{ part: '0', object }] })).not.toBeNull();
  for (const object of ['~', '', 'BQo=~BA==~BA==']) expect(readRecipe({ ...r, cuts: [{ part: '0', object }] })).toBeNull();
  for (const object of [[], ['BA==', null], ['BQo=', '']]) expect(readRecipe({ ...r, cuts: [{ part: '0', object }] })).toBeNull();
});

it('reads back a split that was filled and connected, and an old one without that as it was', () => {
  const step = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'plug', gapMm: 0.15 } }, r = { version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const colours = { ...r, cuts: [{ ...step, object: ['BQo=', 'BA=='], connector: { kind: 'auto', gapMm: 0 } }] };
  expect(readRecipe(structuredClone(colours))).toEqual(colours);
  for (const kind of ['auto', 'bars', 'peg', 'none']) expect(readRecipe({ ...r, cuts: [{ ...step, connector: { kind, gapMm: 0.6 } }] })).not.toBeNull();
  // Before: nothing about it, so nothing is filled or connected when it is made again.
  const old = readRecipe({ ...r, cuts: [{ part: '0', object: 'BQo=' }] })!;
  expect(old.cuts[0]).toEqual({ part: '0', object: 'BQo=' });
  expect('fill' in old.cuts[0]! || 'connector' in old.cuts[0]!).toBe(false);
  const bad = (more: object): unknown => readRecipe({ ...r, cuts: [{ part: '0', object: 'BQo=', ...more }] });
  for (const more of [{ fill: 1 }, { fill: 'yes' }, { connector: null }, { connector: {} }, { connector: { kind: 'glue', gapMm: 0.1 } }, { connector: { kind: 'plug' } }, { connector: { kind: 'plug', gapMm: -0.1 } },
    { connector: { kind: 'plug', gapMm: 0.7 } }, { connector: { kind: 'plug', gapMm: Number.NaN } }, { connector: { kind: 'plug', gapMm: Infinity } },
    { fill: true, deeper: { depthMm: 5, gapMm: 0.1 } }, { connector: { kind: 'plug', gapMm: 0.1 }, deeper: { depthMm: 5, gapMm: 0.1 } }]) expect(bad(more)).toBeNull();
  expect(bad({ fill: false, deeper: { depthMm: 5, gapMm: 0.1 } })).toBeNull();
});

it('reads back a cut along a line that was worked out, and refuses one without a line or a way', () => {
  const points = Array.from({ length: 8 }, (_, i) => [Math.cos(i), Math.sin(i), i / 8]);
  const r = { version: 1, tallMm: 100, turns: 1, cuts: [{ part: '0', loop: { points, way: [0, 0, 1] } }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  for (const loop of [null, {}, { points }, { points: points.slice(0, 5), way: [0, 0, 1] }, { points, way: [0, 0] }, { points: [...points, [1, 2]], way: [0, 0, 1] }, { points: 'x', way: [0, 0, 1] }]) expect(readRecipe({ ...r, cuts: [{ part: '0', loop }] })).toBeNull();
  // The rim of a shell: the cut goes on outward through its groove.
  const rim = { ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], rim: true } }] };
  expect(readRecipe(structuredClone(rim))).toEqual(rim);
  expect(readRecipe({ ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], rim: 'yes' } }] })).toBeNull();
  // From cleanup 31 on it says that it is a shell's, whose rim is left thicker; one kept before says nothing, and is read as it is.
  const shell = { ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], rim: true, shell: true } }] };
  expect(readRecipe(structuredClone(shell))).toEqual(shell);
  expect('shell' in (readRecipe(structuredClone(rim))!.cuts[0] as unknown as typeof rim.cuts[0]).loop).toBe(false);
  expect(readRecipe({ ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], rim: true, shell: 'yes' } }] })).toBeNull();
  // A limb with its root beyond the line: points round the root, kept with the cleanup it came with.
  const foot = { ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], rim: true, foot: points.slice(0, 5) }, cleanup: CLEANUP }] };
  expect(readRecipe(structuredClone(foot))).toEqual(foot);
  for (const bad of [null, {}, [], points.slice(0, 3), [...points, [1, 2]], Array.from({ length: 1025 }, () => [0, 0, 0]), 'x']) expect(readRecipe({ ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], foot: bad }, cleanup: CLEANUP }] })).toBeNull();
});

it('reads back pegs chosen by hand, by joint, and refuses what it does not understand', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [], names: {}, pegs: { on: true, gapMm: 0.15, shape: 'round', joints: { [jointKey('0.2', '0.1')]: { shape: 'd', widthMm: 8, depthMm: 5 }, '0.1|0.3': { mode: 'off' } } } };
  expect(jointKey('0.2', '0.1')).toBe('0.1|0.2');
  expect(readRecipe(structuredClone(r))).toEqual(r);
  // Every shape there ever was is still read; the half round one came last.
  for (const shape of PEG_SHAPES) { const of = { ...r, pegs: { ...r.pegs, layout: PEG_LAYOUT, shape, joints: { '0.1|0.2': { mode: 'on', shape, count: 2 } } } }; expect(readRecipe(structuredClone(of))).toEqual(of); }
  for (const pegs of [{ ...r.pegs, shape: 'star' }, { ...r.pegs, joints: { a: { widthMm: -1 } } }, { ...r.pegs, joints: { a: { mode: 'maybe' } } }, { ...r.pegs, joints: { a: { shape: 'cross' } } }]) expect(readRecipe({ ...r, pegs })).toBeNull();
});

it('keeps with a cut the line it was drawn along, from cleanup 30 on and for one object, and that number stays when the newest goes up', () => {
  const line = [{ points: [[0, 0, 0], [1.5, 0, 0], [1.5, 2, 0.25]], closed: true }, { points: [[3, 0, 0], [4, 0, 1]], closed: false }];
  const step = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP, whole: 2, line }, r = { version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  expect(cleanAsk(step as unknown as ObjectStep)).toMatchObject({ line });
  expect(cleanAsk({ ...step, line: undefined } as unknown as ObjectStep)).not.toHaveProperty('line');
  // The least number for a line is its own and not the newest: a split kept with 30 and its line opens whatever the newest number is by then.
  expect(LINE_CLEANUP).toBe(30);
  expect(readRecipe({ ...r, cuts: [{ ...step, cleanup: 30 }] })).toEqual({ ...r, cuts: [{ ...step, cleanup: 30 }] });
  // Not with an older cleanup, which knew no such line, not for a split by colours, and not a line that cannot be read.
  for (const wrong of [{ ...step, cleanup: LINE_CLEANUP - 1 }, { ...step, whole: undefined, object: ['BQo='] }, { ...step, line: [] }, { ...step, line: [{ points: [[0, 0, 0]], closed: true }] }, { ...step, line: [{ points: [[0, 0, 0], [1, 0, NaN]], closed: true }] }, { ...step, line: [{ points: [[0, 0, 0], [1, 0, 0]] }] }, { ...step, line: 'round' }])
    expect(readRecipe({ ...r, cuts: [wrong] })).toBeNull();
});

it('keeps with a part that what came loose with it is a part of its own', () => {
  const step = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP, apart: true }, r = { version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  expect(cleanAsk(step as ObjectStep)).toMatchObject({ apart: true });
  expect(readRecipe({ ...r, cuts: [{ ...step, apart: 1 }] })).toBeNull();
});
it('reads back a split with a flat seat as thick as it was made, and one from before without a seat', () => {
  const step = { part: '0', object: ['BQo=', 'BA=='], fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP, seat: { thickMm: 1.2 } }, r = { version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  // Whatever the thickness is now, the saved one is kept.
  expect((readRecipe({ ...r, cuts: [{ ...step, seat: { thickMm: 3 } }] })!.cuts[0] as ObjectStep).seat).toEqual({ thickMm: 3 });
  // Before: nothing about it, so no seat is made when it is made again.
  const old = readRecipe({ ...r, cuts: [{ part: step.part, object: step.object, fill: step.fill, connector: step.connector }] })!;
  expect('seat' in old.cuts[0]!).toBe(false);
  for (const seat of [null, true, {}, { thickMm: 0 }, { thickMm: -1 }, { thickMm: 21 }, { thickMm: Number.NaN }, { thickMm: '1.2' }]) expect(readRecipe({ ...r, cuts: [{ ...step, seat }] })).toBeNull();
  // A deeper cut is its own way: never with a seat.
  expect(readRecipe({ ...r, cuts: [{ part: '0', object: 'BQo=', deeper: { depthMm: 5, gapMm: 0.1 }, seat: { thickMm: 1.2 } }] })).toBeNull();
  // Made again, it asks for the seat it was kept with, and with the cleanup it was kept with.
  expect(cleanAsk({ ...step, cleanup: CLEANUP } as ObjectStep)).toEqual({ fill: true, kind: 'auto', gapMm: 0.15, cleanup: CLEANUP, seatMm: 1.2 });
  expect(cleanAsk({ part: '0', object: 'BQo=', cleanup: CLEANUP, seat: { thickMm: 1.2 } })).toEqual({ fill: false, kind: 'none', gapMm: splitterDefaults.pegs.gapMm, cleanup: CLEANUP, seatMm: 1.2 });
  // A seat with an older cleanup, or none, was never made: it is refused, not made in a way no version made.
  for (const cleanup of [undefined, 1, 2]) expect(readRecipe({ ...r, cuts: [{ ...step, cleanup }] })).toBeNull();
  // A new split with a seat is kept with it, as thick as the wall around a peg hole, beside its cleanup and its seams.
  const kept = splitStep('0', ['BQo=', 'BA=='], { fill: true, connector: 'auto', seat: true }, 0, 0.15, true);
  expect(kept).toEqual({ part: '0', object: ['BQo=', 'BA=='], fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP, seat: { thickMm: splitterDefaults.pegs.wallMm }, smoothSeam: true });
  expect(readRecipe(JSON.parse(JSON.stringify({ ...r, cuts: [kept] })))!.cuts[0]).toEqual(kept);
  expect('seat' in splitStep('0', 'BQo=', { fill: true, connector: 'auto', seat: false }, 0, 0.15, true)).toBe(false);
});

// CX-35e review 1, finding 5: the cleanup after a split changed on 2026-12-20, and a split kept before has to be made again as it was.
it('keeps the cleanup a split was filled and connected with, and makes one from before again with the cleanup of then', () => {
  const step = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'plug' as const, gapMm: 0.15 } }, r = { version: 1, tallMm: 100, turns: 0, cuts: [{ ...step, cleanup: 2 }], names: {} };
  // The number the page keeps is the one the geometry goes by.
  expect(CLEANUP).toBe(CLEANUP_OF_MESH);
  expect(THROUGH_ITSELF).toBe(THROUGH_OF_MESH);
  expect(readRecipe(structuredClone(r))).toEqual(r);
  // From before: nothing about it, read back without it, and made again with cleanup 1.
  const old = readRecipe({ ...r, cuts: [step] })!;
  expect('cleanup' in old.cuts[0]!).toBe(false);
  expect(cleanAsk(step)).toEqual({ fill: true, kind: 'plug', gapMm: 0.15, cleanup: 1 });
  expect(cleanAsk({ part: '0', object: 'BQo=', connector: { kind: 'bars', gapMm: 0.2 } })).toEqual({ fill: false, kind: 'bars', gapMm: 0.2, cleanup: 1 });
  expect(cleanAsk({ ...step, cleanup: 1 })?.cleanup).toBe(1);
  // New: with the cleanup of now.
  expect(cleanAsk({ ...step, cleanup: CLEANUP })?.cleanup).toBe(CLEANUP);
  // Not filled or connected: nothing to clean up, with or without a deeper cut.
  expect(cleanAsk({ part: '0', object: 'BQo=' })).toBeNull();
  expect(cleanAsk({ part: '0', object: 'BQo=', deeper: { depthMm: 5, gapMm: 0.1 } })).toBeNull();
  // A cleanup that is no number of one, that a newer version wrote, or that stands without anything to clean up: damaged.
  const bad = (more: object): unknown => readRecipe({ ...r, cuts: [{ ...step, ...more }] });
  for (const cleanup of [0, 1.5, -1, CLEANUP + 1, '2', null, Number.NaN]) expect(bad({ cleanup })).toBeNull();
  expect(bad({ cleanup: 1 })).not.toBeNull();
  expect(readRecipe({ ...r, cuts: [{ part: '0', object: 'BQo=', cleanup: 2 }] })).toBeNull();
});

it('keeps whether a split by color had smooth seams, and reads one from before as it was: without', () => {
  const step = { part: '0', object: ['BQo=', 'BA=='], fill: true, connector: { kind: 'auto' as const, gapMm: 0.15 }, cleanup: 2 }, r = { version: 1, tallMm: 100, turns: 0, cuts: [{ ...step, smoothSeam: true }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const off = { ...r, cuts: [{ ...step, smoothSeam: false }] };
  expect(readRecipe(structuredClone(off))).toEqual(off);
  // From before: nothing about it, and nothing is added.
  expect('smoothSeam' in readRecipe({ ...r, cuts: [step] })!.cuts[0]!).toBe(false);
  // Not a yes or no, or on a split that is not by colour: damaged.
  for (const smoothSeam of [1, 'yes', null]) expect(readRecipe({ ...r, cuts: [{ ...step, smoothSeam }] })).toBeNull();
  expect(readRecipe({ ...r, cuts: [{ ...step, object: 'BQo=', smoothSeam: true }] })).toBeNull();
});

// CX-35e review 2, finding 5.
it('refuses a seam or a cleanup on a step that is no split off', () => {
  const r = { version: 1, tallMm: 100, turns: 0, names: {} }, steps = [
    { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null },
    { part: '0', divide: { line: [[1, 2, 3], [4, 5, 6]], along: [0, 0, -1], connector: { kind: 'bars', gapMm: 0.15 } } },
    { part: '0', repair: { places: [0], aroundMm: 2.5, fit: true } },
    { part: '0', base: { at: 0, upTo: 1 } },
  ];
  for (const step of steps) {
    expect(readRecipe({ ...r, cuts: [step] })).not.toBeNull();
    for (const more of [{ smoothSeam: 1 }, { smoothSeam: true }, { smoothSeam: false }, { cleanup: 300 }, { cleanup: 2 }, { cleanup: 1 }, { smoothSeam: 1, cleanup: 300 }]) expect(readRecipe({ ...r, cuts: [{ ...step, ...more }] })).toBeNull();
  }
});

// CX-35e review 2, finding 1: through the assistant a split by colour could be kept with a depth, which cannot be read back, so the
// model opened again without its cuts.
it('never keeps a split by color with a depth, and what it keeps is read back', () => {
  const back = (step: object): unknown => readRecipe(JSON.parse(JSON.stringify({ version: 1, tallMm: 100, turns: 0, cuts: [step], names: {} })))?.cuts[0];
  const colours = splitStep('0', ['BQo=', 'BA=='], undefined, 5, 0.15, true);
  expect(colours).toEqual({ part: '0', object: ['BQo=', 'BA=='], smoothSeam: true });
  expect(back(colours)).toEqual(colours);
  const filled = splitStep('0', ['BQo=', 'BA=='], { fill: true, connector: 'auto' }, 5, 0.15, false);
  expect(filled).toEqual({ part: '0', object: ['BQo=', 'BA=='], fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP, smoothSeam: false });
  expect(back(filled)).toEqual(filled);
  // One object keeps its depth, and nothing about seams.
  const deep = splitStep('0', 'BQo=', undefined, 5, 0.15, true);
  expect(deep).toEqual({ part: '0', object: 'BQo=', deeper: { depthMm: 5, gapMm: 0.15 } });
  expect(back(deep)).toEqual(deep);
  expect(back(splitStep('0', 'BQo=', undefined, 0, 0.15, true))).toEqual({ part: '0', object: 'BQo=' });
  // What could be kept before, and is still refused.
  expect(back({ ...colours, deeper: { depthMm: 5, gapMm: 0.15 } })).toBeUndefined();
});

// CX-35e review 2, finding 4: a kept step that comes out otherwise when it is made again is found, so that the steps after it,
// made for the parts as they were, are not made.
it('finds a kept step that gives other parts than it was kept with', () => {
  const plane: CutStep = { part: '0.2', plane: { normal: [0, 0, 1], point: [0, 0, 9] }, at: null };
  // The rod of the review: the top band came back as its connector, 1.94 mm3, and is the band now, 0.68 mm3.
  const before = [27.225, 1.94218, 0.06806], now = [27.225, 0.68062, 0.06806], kept = madeOf(before);
  expect(kept).toEqual([27.225, 1.9422, 0.0681]);
  expect(sameMade(kept, before)).toBe(true);
  expect(sameMade(kept, now)).toBe(false);
  expect(sameMade(kept, before.slice(0, 2))).toBe(false);
  // Rounding and the last decimals of another run are the same parts; a tenth of a cubic millimetre is not.
  expect(sameMade(madeOf([65256.1234]), [65256.5])).toBe(true);
  expect(sameMade(madeOf([65256.1234]), [65300])).toBe(false);
  expect(sameMade(madeOf([0.68062]), [0.6812])).toBe(true);
  expect(sameMade(madeOf([0.68062]), [0.79])).toBe(false);
  const step: CutStep = { part: '0', object: ['AgIQCA==', 'DAg='], fill: true, connector: { kind: 'auto', gapMm: 0.15 } };
  // Kept with what it made: by that, whatever the checks say.
  for (const checked of [true, false]) {
    expect(madeOtherwise({ ...step, made: kept }, now, false, checked)).toBe(true);
    expect(madeOtherwise({ ...step, made: kept }, before, true, checked)).toBe(false);
  }
  // From before, with nothing kept in the whole recipe: only when a newer check held something back, which it did not then.
  expect(madeOtherwise(step, now, true, false)).toBe(true);
  expect(madeOtherwise(step, now, false, false)).toBe(false);
  expect(madeOtherwise(plane, [1, 2], false, false)).toBe(false);
  // CX-35e review 3, finding 2: in a recipe that was kept with what its steps made, a step without says nothing: the checks were
  // there when it was kept (the checks came into the app before these volumes did, if their change is merged first).
  expect(madeOtherwise(step, now, true, true)).toBe(false);
  // What a step made is read back with it, on any kind of step, and that the recipe was kept so.
  const r = { version: 1, checked: 1, tallMm: 100, turns: 0, cuts: [{ ...step, made: kept }, { ...plane, made: [0.4, 0.28] }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const { checked: _, ...old } = r;
  expect('checked' in readRecipe(structuredClone(old))!).toBe(false);
  for (const checked of [0, 2, true, '1', null]) expect(readRecipe({ ...r, checked })).toBeNull();
  // CX-35e review 3: volumes that cannot be read are left out, as if the step had none; the cuts are not lost for them.
  for (const made of [[], [1, -1], [1, Number.NaN], ['1'], 3, null, { 0: 1 }]) {
    const read = readRecipe({ ...r, cuts: [{ ...step, made }, r.cuts[1]] })!;
    expect(read.cuts).toEqual([step, r.cuts[1]]);
    expect('made' in read.cuts[0]!).toBe(false);
  }
});

it('reads back a part enhanced and a part divided in two along a line (CX-36), and refuses damaged ones', () => {
  const enhance = { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, fits: 5 }, divide = { line: [[1, 2, 3], [4, 5, 6], [7, 8, 9]], along: [0, 0, -1], connector: { kind: 'bars', gapMm: 0.15 } };
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', enhance }, { part: '0.1', divide }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const enhanced = (e: unknown): unknown => readRecipe({ ...r, cuts: [{ part: '0', enhance: e }] });
  for (const bad of [null, {}, { ...enhance, creaseDeg: 0 }, { ...enhance, creaseDeg: 200 }, { ...enhance, maxLevels: 1.5 }, { ...enhance, maxLevels: 0 }, { ...enhance, maxLevels: 99 }, { ...enhance, fits: -1 }]) expect(enhanced(bad)).toBeNull();
  const divided = (d: unknown): unknown => readRecipe({ ...r, cuts: [{ part: '0', divide: d }] });
  for (const bad of [null, {}, { ...divide, line: [[1, 2, 3]] }, { ...divide, line: [[1, 2], [3, 4]] }, { ...divide, line: [[1, 2, 3], [4, NaN, 6]] }, { ...divide, along: [0, 0, 0] }, { ...divide, connector: { kind: 'hook', gapMm: 0.15 } }, { ...divide, connector: { kind: 'bars', gapMm: -1 } }]) expect(divided(bad)).toBeNull();
});

it('refuses enhance and divide steps that are damaged in subtler ways', () => {
  const enhance = { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, fits: 5, levels: 2 }, divide = { line: [[1, 2, 3], [4, 5, 6]], along: [0, 0, -1], connector: { kind: 'bars', gapMm: 0.15 } };
  const sizes = { endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5] };
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', enhance }, { part: '0.1', divide: { ...divide, sizes } }], names: {} };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const one = (c: unknown): unknown => readRecipe({ ...r, cuts: [c] });
  for (const bad of [{ ...enhance, creaseDeg: true }, { ...enhance, smoothDeg: '8' }, { ...enhance, levels: 4 }, { ...enhance, levels: 0 }]) expect(one({ part: '0', enhance: bad })).toBeNull();
  // Points that lie on one another seen along the cut are no line.
  expect(one({ part: '0', divide: { ...divide, line: [[1, 2, 3], [1, 2, 9]] } })).toBeNull();
  expect(one({ part: '0', divide: { ...divide, line: Array.from({ length: 2001 }, (_, i) => [i, 0, 0]) } })).toBeNull();
  expect(one({ part: '0', divide: { ...divide, sizes: { ...sizes, deepMm: 'x' } } })).toBeNull();
  expect(one({ part: '0', divide: { ...divide, sizes: { ...sizes, widthsMm: [] } } })).toBeNull();
  // A step that names two kinds, even with one of them empty, is damaged.
  expect(one({ part: '0', object: 'BQo=', divide: null })).toBeNull();
  expect(one({ part: '0', enhance, smooth: { spots: [], keepColours: true } })).toBeNull();
});

it('keeps only the connector sizes a divide names, each of its own kind, and reads saved steps whatever the settings are now', () => {
  const sizes = { endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5] };
  const divide = { line: [[1, 2, 3], [4, 5, 6]], along: [0, 0, -1], connector: { kind: 'none', gapMm: 0.15 } };
  const one = (z: unknown): unknown => readRecipe({ version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', divide: { ...divide, sizes: z } }], names: {} });
  // A number where a list is meant, or a list where a number is, is damage.
  expect(one({ ...sizes, widthsMm: 6 })).toBeNull();
  expect(one({ ...sizes, insetsMm: 0 })).toBeNull();
  expect(one({ ...sizes, deepMm: [2] })).toBeNull();
  // Anything else it carries is left out: it cannot change the connector chosen.
  const read = one({ ...sizes, kind: 'peg', gapMm: 0.7 }) as { cuts: { divide: { sizes: Record<string, unknown> } }[] };
  expect(read.cuts[0]!.divide.sizes).toEqual(sizes);
  // An Enhance saved with three steps is read even with other settings now.
  expect(readRecipe({ version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', enhance: { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, fits: 5, levels: 2 } }], names: {} })).not.toBeNull();
});

// Lead review of CX-37, finding 2: a version that keeps only `on` and `gapMm` of the pegs would drop what was chosen by hand and lay the
// pegs out otherwise without a word. Such a recipe is version 2, which that version refuses; one without a layout is laid out as before.
// Joining two branches put this wrong once without a clash (2026-12-29): splits kept with layouts 12 to 14 would not have opened.
it('opens a split kept with any peg layout there ever was, all but 9 and 10', () => {
  expect(NO_LAYOUTS).toEqual([9, 10]);
  const kept = (layout: number): unknown => ({ version: 2, tallMm: 100, turns: 0, cuts: [], names: {}, pegs: { on: true, gapMm: 0.15, layout } }), all = Array.from({ length: PEG_LAYOUT }, (_, i) => i + 1);
  expect(all.filter((n) => !readRecipe(kept(n)))).toEqual([9, 10]);
});
it('keeps pegs chosen by hand and the newest layout in a recipe of version 2, and reads a recipe of before with the layout of before', () => {
  expect(PEG_LAYOUT).toBe(PEG_LAYOUT_OF_MESH);
  expect(recipeVersion(undefined)).toBe(1);
  expect(recipeVersion({ on: true, gapMm: 0.15 })).toBe(1);
  expect(recipeVersion({ on: false, gapMm: 0.15, layout: 2 })).toBe(1);
  expect(recipeVersion({ on: true, gapMm: 0.15, layout: 1 })).toBe(1);
  expect(recipeVersion({ on: true, gapMm: 0.15, layout: 2 })).toBe(2);
  expect(recipeVersion({ on: false, gapMm: 0.15, shape: 'round' })).toBe(2);
  expect(recipeVersion({ on: false, gapMm: 0.15, joints: { 'a|b': { mode: 'off' } } })).toBe(2);
  const r = { version: 2, tallMm: 100, turns: 0, cuts: [], names: {}, pegs: { on: true, gapMm: 0.15, layout: 2, shape: 'hex', joints: { 'a|b': { widthMm: 8 } } } };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  const before = { version: 1, tallMm: 100, turns: 0, cuts: [], names: {}, pegs: { on: true, gapMm: 0.15 } };
  expect(readRecipe(structuredClone(before))).toEqual(before);
  // A split kept with an older layout keeps its number.
  for (const layout of [1, 8, 11, 12, 13, 14, 15, 16]) expect(readRecipe({ ...r, pegs: { ...r.pegs, layout } })).toEqual({ ...r, pegs: { ...r.pegs, layout } });
  // 9 and 10 belong to other work: read as another layout, the pegs would come out otherwise without a word.
  for (const layout of [0, 9, 10, PEG_LAYOUT + 1, 1.5, '2']) expect(readRecipe({ ...r, pegs: { ...r.pegs, layout } })).toBeNull();
  expect(readRecipe({ ...r, version: 3 })).toBeNull();
});

// CX-47: magnets are kept as a mode that builds before refuse (they know 'on' and 'off' only), with the number of their layout beside them.
it('keeps the magnets of a joint, and refuses what it does not know of them', () => {
  expect(MAGNET_LAYOUT).toBe(MAGNET_LAYOUT_OF_MESH);
  const magnets = { layout: 1, roomMm: 0.1 }, joint = { mode: 'magnet', magnet: { diameterMm: 5, thickMm: 2 } } as const, pegs = { on: true, gapMm: 0.15, layout: PEG_LAYOUT, joints: { 'a|b': joint, 'a|c': { ...joint, hold: 'peg' as const }, 'b|c': { mode: 'off' as const } }, magnets };
  const r = { version: 2, tallMm: 100, turns: 0, cuts: [], names: {}, pegs }, read = (p: unknown) => readRecipe(structuredClone({ ...r, pegs: p }) as unknown);
  expect(recipeVersion(pegs)).toBe(2);
  expect(read(pegs)).toEqual(r);
  expect(Object.values(read(pegs)!.pegs!.joints!).map(isMagnet)).toEqual([true, true, false]);
  // Typed sizes, and what else is written there goes no further.
  expect(read({ ...pegs, joints: { 'a|b': { mode: 'magnet', magnet: { diameterMm: 7.5, thickMm: 1.5, x: 1 }, widthMm: 9 } } })!.pegs!.joints).toEqual({ 'a|b': { mode: 'magnet', magnet: { diameterMm: 7.5, thickMm: 1.5 } } });
  // A room alone, before any joint has a magnet.
  expect(read({ on: true, gapMm: 0.15, layout: PEG_LAYOUT, magnets: { layout: 1, roomMm: 0.2 } })!.pegs!.magnets).toEqual({ layout: 1, roomMm: 0.2 });
  for (const bad of [{ mode: 'magnet' }, { mode: 'magnet', magnet: null }, { mode: 'magnet', magnet: { diameterMm: 5 } }, { mode: 'magnet', magnet: { diameterMm: 1, thickMm: 2 } }, { mode: 'magnet', magnet: { diameterMm: 5, thickMm: 21 } }, { mode: 'magnet', magnet: { diameterMm: '5', thickMm: 2 } }, { ...joint, hold: 'three' }]) expect(read({ ...pegs, joints: { 'a|b': bad } }), JSON.stringify(bad)).toBeNull();
  for (const bad of [undefined, null, {}, { layout: 1 }, { roomMm: 0.1 }, { layout: 0, roomMm: 0.1 }, { layout: MAGNET_LAYOUT + 1, roomMm: 0.1 }, { layout: 1.5, roomMm: 0.1 }, { layout: 1, roomMm: -0.1 }, { layout: 1, roomMm: 9 }, { layout: 1, roomMm: '0.1' }]) expect(read({ ...pegs, magnets: bad }), JSON.stringify(bad)).toBeNull();
  // A split kept before has none, and gets none.
  const before = { ...r, pegs: { on: true, gapMm: 0.15, layout: PEG_LAYOUT, shape: 'hex', joints: { 'a|b': { widthMm: 8 }, 'a|c': { mode: 'on', depthMm: 4 } } } };
  expect(readRecipe(structuredClone(before))).toEqual(before);
});

// An eye other than as it was cut is a mode that builds before refuse, as magnets are.
it('keeps what an eye is, and refuses what it does not know of it', () => {
  const joints = { 'a|b': { mode: 'eye', eye: 'turn', tight: 2 }, 'a|c': { mode: 'eye', eye: 'fixed' }, 'a|d': { mode: 'eye', eye: 'flat' } } as const, pegs = { on: true, gapMm: 0.15, layout: PEG_LAYOUT, joints }, r = { version: 2, tallMm: 100, turns: 0, cuts: [], names: {}, pegs };
  expect(recipeVersion(pegs)).toBe(2);
  expect(readRecipe(structuredClone(r) as unknown)).toEqual(r);
  expect(readRecipe({ ...r, pegs: { ...pegs, joints: { 'a|b': { mode: 'eye', eye: 'fixed', widthMm: 9 } } } })!.pegs!.joints).toEqual({ 'a|b': { mode: 'eye', eye: 'fixed' } });
  for (const bad of [{ mode: 'eye' }, { mode: 'eye', eye: 'square' }, { mode: 'eye', eye: 'turn', tight: 3 }, { mode: 'eye', eye: 'turn', tight: -1 }, { mode: 'eye', eye: 'turn', tight: 0.5 }, { mode: 'eye', eye: 'flat', tight: 1 }]) expect(readRecipe({ ...r, pegs: { ...pegs, joints: { 'a|b': bad } } })).toBeNull();
});

// CX-41, lead rule: a foot changes what a cut along a line makes, so it came with cleanup 5 and is kept with that number.
it('keeps a foot only with cleanup 5 or later, refuses one below it and says why, and reads cuts from cleanup 1 to 4 as they were', () => {
  const points = Array.from({ length: 8 }, (_, i) => [Math.cos(i), Math.sin(i), i / 8] as [number, number, number]), feet = points.slice(0, 5), r = { version: 1, tallMm: 100, turns: 0, names: {} };
  expect(CLEANUP).toBe(33);
  expect(FOOT_CLEANUP).toBe(5);
  expect(footsIn(CLEANUP)).toBe(true);
  expect(footsIn(undefined)).toBe(true);
  for (const cleanup of [1, 2, 3, 4]) expect(footsIn(cleanup)).toBe(false);
  // A new cut with a foot is kept with the cleanup of now beside it; one without a foot with none, as before.
  expect(loopStep('0', { loop: points, way: [0, 0, 1], rim: true, foot: feet })).toEqual({ part: '0', loop: { points, way: [0, 0, 1], rim: true, foot: feet }, cleanup: CLEANUP });
  expect(loopStep('0', { loop: points, way: [0, 0, 1], rim: true })).toEqual({ part: '0', loop: { points, way: [0, 0, 1], rim: true } });
  expect(loopStep('0', { loop: points, way: [0, 0, 1], rim: true, shell: true })).toEqual({ part: '0', loop: { points, way: [0, 0, 1], rim: true, shell: true } });
  expect(loopStep('0', { loop: points, way: [0, 0, 1] })).toEqual({ part: '0', loop: { points, way: [0, 0, 1] } });
  const withFoot = (cleanup?: unknown) => ({ ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1], rim: true, foot: feet }, ...(cleanup !== undefined && { cleanup }) }] });
  expect(readRecipe(withFoot(5))).toEqual(withFoot(5));
  expect(recipeProblem(withFoot(5))).toBeNull();
  // Below cleanup 5, or with none: no version made that, and it is refused in plain words, not read with the foot left out.
  for (const cleanup of [undefined, 1, 2, 3, 4]) {
    expect(readRecipe(withFoot(cleanup))).toBeNull();
    expect(recipeProblem(withFoot(cleanup))).toBe(`A limb is cut off with its root (a foot), which comes with cleanup 5, but that cut is marked ${cleanup === undefined ? 'with no cleanup' : `cleanup ${cleanup}`}. No version makes that mix, so the file was probably joined from two or changed by hand.`);
  }
  // What a version at cleanup 4 looked at: a cleanup on a step that is no split off, which it refused. So it refuses a foot as well.
  expect('cleanup' in withFoot(5).cuts[0]!).toBe(true);
  // A cleanup that a newer version wrote is refused, on a cut along a line as on a split off, and the reason says so.
  expect(readRecipe(withFoot(CLEANUP + 1))).toBeNull();
  expect(recipeProblem(withFoot(CLEANUP + 1))).toBe(`They are marked cleanup ${CLEANUP + 1}, which a newer version of Charm Studio wrote: this version knows up to ${CLEANUP}, and would make them otherwise.`);
  expect(recipeProblem({ ...r, cuts: [{ part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: CLEANUP + 1 }] })).toContain(`cleanup ${CLEANUP + 1}`);
  // A cleanup on a cut along a line without a foot stays damaged, whatever its number.
  for (const cleanup of [1, 4, 5]) expect(readRecipe({ ...r, cuts: [{ part: '0', loop: { points, way: [0, 0, 1] }, cleanup }] })).toBeNull();
  // Recipes kept at cleanup 1 to 4 (and from before there was a number): read back exactly as they were kept, no foot and no cleanup added.
  const split = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'plug' as const, gapMm: 0.15 } };
  for (const cleanup of [undefined, 1, 2, 3, 4]) {
    const old = { ...r, cuts: [{ ...split, ...(cleanup !== undefined && { cleanup }) }, { part: '1', loop: { points, way: [0, 0, 1] } }, { part: '2', loop: { points, way: [0, 1, 0], rim: true } }] };
    const read = readRecipe(structuredClone(old))!;
    expect(read).toEqual(old);
    expect(recipeProblem(old)).toBeNull();
    expect(cleanAsk(read.cuts[0] as ObjectStep)?.cleanup).toBe(cleanup ?? 1);
    for (const step of read.cuts.slice(1)) { expect('cleanup' in step).toBe(false); expect('foot' in (step as { loop: object }).loop).toBe(false); }
  }
});

// Lead review of PR 177: pegs laid out as from layout 2 came with cleanup 4, and a file that mixes them with an older cleanup is refused in plain words.
it('refuses pegs of layout 2 beside a part split off with an older cleanup, and says why', () => {
  const split = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 } };
  const r = { version: 2, tallMm: 100, turns: 0, cuts: [{ ...split, cleanup: CLEANUP }], names: {}, pegs: { on: true, gapMm: 0.15, layout: 2 } };
  expect(readRecipe(structuredClone(r))).toEqual(r);
  expect(recipeProblem(r)).toBeNull();
  for (const cleanup of [1, 2, 3]) {
    const mixed = { ...r, cuts: [{ ...split, cleanup }] };
    expect(readRecipe(mixed)).toBeNull();
    expect(recipeProblem(mixed)).toBe(`Its pegs are laid out in the newer way (layout 2), which comes with cleanup 4, but a part was split off with cleanup ${cleanup}. No version makes that mix, so the file was probably joined from two or changed by hand.`);
  }
  // Layout 1 beside an older cleanup is a model kept before: read as it is. So are cuts that were not filled or connected.
  expect(readRecipe({ ...r, version: 1, cuts: [{ ...split, cleanup: 2 }], pegs: { on: true, gapMm: 0.15, layout: 1 } })).not.toBeNull();
  expect(readRecipe({ ...r, cuts: [{ part: '0', object: 'BQo=' }] })).not.toBeNull();
});

it('reads back a model made lighter before its cuts (CX-45d), and refuses one that could not be made again exactly', () => {
  const done = { toleranceMm: 0.02, print: '0123456789abcdef', frozen: 'BQo=', before: 5000, after: 900, movedMm: 0.0113 }, lighten = { moveMm: 0.02, colour: 10, done };
  const enhance = { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, fits: 5, levels: 1 }, cut = { part: '0.1', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null };
  const read = (...cuts: unknown[]): unknown => readRecipe({ version: 1, tallMm: 100, turns: 0, cuts, names: {} });
  const step = { part: '0', lighten };
  expect(read(step, cut)).toMatchObject({ cuts: [step, cut] });
  expect(read({ part: '0', enhance }, { part: '0.1', lighten })).not.toBeNull();
  // One made before places were left alone has none.
  expect(read({ part: '0', lighten: { ...lighten, done: { ...done, frozen: undefined } } })).not.toBeNull();
  // Without what came of it, or with that damaged, it can not be checked.
  for (const bad of [undefined, null, {}, { ...done, print: '' }, { ...done, print: '0123456789ABCDEF' }, { ...done, print: 5 }, { ...done, frozen: 5 }, { ...done, frozen: 'BQo' }, { ...done, frozen: '****' }, { ...done, toleranceMm: 0.03 }, { ...done, toleranceMm: 0 }, { ...done, after: 5001 }, { ...done, after: 1.5 }, { ...done, movedMm: 0.03 }, { ...done, movedMm: NaN }]) expect(read({ part: '0', lighten: { ...lighten, done: bad } })).toBeNull();
  for (const bad of [null, {}, { ...lighten, moveMm: 0 }, { ...lighten, moveMm: 5 }, { ...lighten, colour: -1 }]) expect(read({ part: '0', lighten: bad })).toBeNull();
  // What the button goes by is what can be read back: not a flat base that was made whole again after it, for one.
  const base = { part: '0', base: { low: 1, high: 2 } }, repair = { part: '0', repair: {} }, smooth = { part: '0', smooth: { spots: [], triangles: [1], keepColours: false } };
  expect([[], [{ part: '0', enhance }], [smooth], [{ part: '0', enhance }, smooth]].map((c) => uncutSteps(c as CutStep[]))).toEqual([true, true, true, true]);
  expect([[base], [base, repair], [repair], [cut], [step], [{ part: '0', enhance }, cut]].map((c) => uncutSteps(c as CutStep[]))).toEqual([false, false, false, false, false, false]);
  // Only the whole model is made lighter; the trial inside a split by colour stays refused; one step is one kind.
  expect(read(cut, { part: '0.1.1', lighten })).toBeNull();
  expect(read(step, { part: '0.1', lighten })).toBeNull(); // twice would move the surface twice as far
  expect(read({ part: '0', object: ['BQo='], lighter: { toleranceMm: 0.05, version: 1 } })).toBeNull();
  expect(read({ part: '0', lighten, enhance })).toBeNull();
});

it('keeps with a cut along drawn dots how its line was made, and reads one from before without it', () => {
  const dots = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], read = (more: object) => readRecipe({ version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', seam: { dots, groove: true }, ...more }], names: {} });
  expect(read({ cleanup: DRAWN_CLEANUP })!.cuts[0]).toEqual({ part: '0', seam: { dots, groove: true }, cleanup: DRAWN_CLEANUP });
  expect(read({})!.cuts[0]).toEqual({ part: '0', seam: { dots, groove: true } });
  // A number this version does not know is from a newer one; and nothing else of a split belongs on it.
  for (const cleanup of [1, CLEANUP, DRAWN_CLEANUP + 1, '7', null]) expect(read({ cleanup })).toBeNull();
  expect(read({ cleanup: DRAWN_CLEANUP, smoothSeam: true })).toBeNull();
  // Other steps that are no split off still have none.
  expect(readRecipe({ version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 1] }, at: null, cleanup: DRAWN_CLEANUP }], names: {} })).toBeNull();
});

it('reads a model made lighter before a cut along drawn dots and a cut with a foot, and not after them', () => {
  const dots = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], six = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, -1, 0], [1, 1, 0]];
  const done = { toleranceMm: 0.02, print: '0123456789abcdef', frozen: 'BQo=', before: 5000, after: 900, movedMm: 0.0113 }, light = (part: string) => ({ part, lighten: { moveMm: 0.02, colour: 10, done } });
  const drawn = { part: '0.1', seam: { dots, groove: true }, cleanup: DRAWN_CLEANUP }, footed = { part: '0.1.1', loop: { points: six, way: [0, 0, 1], foot: six.slice(0, 4) }, cleanup: FOOT_CLEANUP };
  const raw = (...cuts: unknown[]) => ({ version: 1, tallMm: 100, turns: 0, cuts, names: {} });
  expect(recipeProblem(raw(light('0'), drawn, footed))).toBeNull();
  expect(readRecipe(raw(light('0'), drawn, footed))!.cuts).toEqual([light('0'), drawn, footed]);
  expect(readRecipe(raw({ ...drawn, part: '0' }, light('0.1')))).toBeNull();
  // Neither cleanup belongs on it.
  for (const cleanup of [CLEANUP, DRAWN_CLEANUP]) expect(readRecipe(raw({ ...light('0'), cleanup }))).toBeNull();
});

it('reads a cut along drawn dots and a cut with a foot in one model, each judged by its own cleanup', () => {
  const dots = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], six = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, -1, 0], [1, 1, 0]];
  const drawn = { part: '0', seam: { dots, groove: true }, cleanup: DRAWN_CLEANUP }, footed = { part: '0.1', loop: { points: six, way: [0, 0, 1], foot: six.slice(0, 4) }, cleanup: FOOT_CLEANUP };
  const raw = (cuts: unknown[]) => ({ version: 1, tallMm: 100, turns: 0, cuts, names: {} });
  expect(recipeProblem(raw([drawn, footed]))).toBeNull();
  expect(readRecipe(raw([drawn, footed]))!.cuts).toEqual([drawn, footed]);
  // The number of the one is not known for the other: each is held to the newest of its own kind (8 and 7, since cleanup 8).
  expect(recipeProblem(raw([drawn, { ...footed, cleanup: CLEANUP + 1 }]))).toContain(`knows up to ${CLEANUP}`);
  expect(recipeProblem(raw([{ ...drawn, cleanup: DRAWN_CLEANUP + 1 }, footed]))).toContain(`knows up to ${DRAWN_CLEANUP}`);
  expect(recipeProblem(raw([{ ...drawn, cleanup: CLEANUP }, footed]))).toContain(`knows up to ${DRAWN_CLEANUP}`);
  expect(readRecipe(raw([{ ...drawn, cleanup: FOOT_CLEANUP }, footed]))).toBeNull();
});

// Until 2026-12-22 Split it for me kept its cuts without a cleanup, beside pegs of layout 2.
it('opens a model that Split it for me kept without a cleanup, and makes its cuts again as they were', () => {
  const cut = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto', gapMm: 0.15 } };
  for (const layout of [2, PEG_LAYOUT]) {
    const r = { version: 2, tallMm: 100, turns: 0, cuts: [cut], names: {}, pegs: { on: true, gapMm: 0.15, layout } };
    expect(recipeProblem(r)).toBeNull();
    expect(readRecipe(structuredClone(r))).toEqual(r);
    expect(cleanAsk(r.cuts[0] as ObjectStep)?.cleanup).toBe(1);
  }
});

it('cuts a planned part with the cleanup of now, so that an eye gets its tapered back', () => {
  const filled = (kind: string) => ({ part: '0', object: 'BQo=', fill: true, connector: { kind, gapMm: 0.15 }, cleanup: CLEANUP });
  const bare = { part: '0', object: 'BQo=' };
  expect(planTries('0', 'BQo=', 'seat', 0.15)).toEqual([filled('plug'), filled('none'), bare]);
  expect(planTries('0', 'BQo=', 'plug', 0.15)).toEqual([filled('plug'), filled('none'), bare]);
  expect(planTries('0', 'BQo=', 'none', 0.15)).toEqual([filled('none'), bare]);
  for (const step of planTries('0', 'BQo=', 'auto', 0.15)) expect(readRecipe({ version: 2, tallMm: 100, turns: 0, cuts: [step], names: {}, pegs: { on: true, gapMm: 0.15, layout: PEG_LAYOUT } })).not.toBeNull();
});

// CX-43: an eye with a plug came with cleanup 6, a peg where the rest has room with cleanup 8 (7 is the number of a cut along drawn
// dots). A split kept before keeps its number, and so its slanted edge, or its sole without a peg.
it('keeps a new split with the newest cleanup, and reads one kept with 4, 5, 6, 8, 9, 11 to 19 or 23 to 27 back with its own number', () => {
  const step = { part: '0', object: 'BQo=', fill: true, connector: { kind: 'auto' as const, gapMm: 0.15 } }, r = { version: 1, tallMm: 100, turns: 0, names: {} };
  for (const cleanup of [4, 5, 6, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 23, 24, 25, 26, 27]) {
    const back = readRecipe({ ...r, cuts: [{ ...step, cleanup }] })!;
    expect(cleanAsk(back.cuts[0] as ObjectStep)?.cleanup).toBe(cleanup);
  }
  expect(planTries('0', 'BQo=', 'auto', 0.15)[0]).toMatchObject({ cleanup: CLEANUP });
  expect(readRecipe({ ...r, cuts: [{ ...step, cleanup: CLEANUP + 1 }] })).toBeNull();
  // The plane an area ends at came with cleanup 12, and goes with every way of connecting it.
  const end = { normal: [0, 1, 0] as [number, number, number], point: [0, 3, 1] as [number, number, number] }, ended = planTries('0', 'BQo=', 'auto', 0.15, undefined, undefined, end);
  expect(ended.map((s) => s.end)).toEqual([end, end, undefined]);
  expect(cleanAsk(readRecipe({ ...r, cuts: [ended[0]!] })!.cuts[0] as ObjectStep)?.end).toEqual(end);
  for (const bad of [{ cleanup: 11 }, { end: { normal: [0, 2, 0], point: [0, 0, 0] } }, { end: { normal: [0, 1, 0] } }]) expect(readRecipe({ ...r, cuts: [{ ...ended[0]!, ...bad }] }), JSON.stringify(bad)).toBeNull();
  // That all of it comes off, as it was chosen by hand, came with the parts that go straight off.
  const all = { ...planTries('0', 'BQo=', 'auto', 0.15)[0]!, whole: true as const };
  expect(cleanAsk(readRecipe({ ...r, cuts: [all] })!.cuts[0] as ObjectStep)?.whole).toBe(true);
  for (const bad of [{ cleanup: 15 }, { whole: false }, { object: ['BQo='] }]) expect(readRecipe({ ...r, cuts: [{ ...all, ...bad }] }), JSON.stringify(bad)).toBeNull();
  // And with the skin that nobody sees, where it is held: from the cleanup that has that way.
  const wide = { ...all, whole: 2 as const };
  expect(cleanAsk(readRecipe({ ...r, cuts: [wide] })!.cuts[0] as ObjectStep)?.whole).toBe(2);
  for (const bad of [{ cleanup: 16 }, { whole: 3 }, { object: ['BQo='] }]) expect(readRecipe({ ...r, cuts: [{ ...wide, ...bad }] }), JSON.stringify(bad)).toBeNull();
  // A plug chosen by hand goes with the automatic connector, from cleanup 16 with a taper asked for as well, and is read back.
  const plug = { share: 0.6, deepMm: 2 }, tries = planTries('0', 'BQo=', 'auto', 0.15, plug);
  expect(tries.map((s) => s.plug)).toEqual([plug, undefined, undefined]);
  expect(planTries('0', 'BQo=', 'peg', 0.15, plug).some((s) => s.plug)).toBe(false);
  const read = (c: object) => readRecipe({ ...r, cuts: [c] }), taper = planTries('0', 'BQo=', 'plug', 0.15, plug)[0]!;
  expect(cleanAsk(read(taper)!.cuts[0] as ObjectStep)).toMatchObject({ kind: 'plug', plug });
  expect(read({ ...taper, cleanup: 15 })).toBeNull();
  expect(cleanAsk(read(tries[0]!)!.cuts[0] as ObjectStep)?.plug).toEqual(plug);
  for (const bad of [{ cleanup: 5 }, { plug: { share: 0.3, deepMm: 2 } }, { plug: { share: 0.6, deepMm: 9 } }, { plug: { share: '1' } }, { plug: null }, { connector: { kind: 'peg', gapMm: 0.15 } }]) expect(read({ ...tries[0]!, ...bad }), JSON.stringify(bad)).toBeNull();
});

it('keeps a back that leans only when it is asked for, from cleanup 27', () => {
  const r = { version: 1, tallMm: 100, turns: 0, names: {} }, read = (c: object) => readRecipe({ ...r, cuts: [c] }), [first, none] = planTries('0', 'BQo=', 'auto', 0.15, undefined, undefined, undefined, true);
  expect(planTries('0', 'BQo=', 'auto', 0.15).some((s) => 'slant' in s)).toBe(false);
  expect([first!.slant, none!.slant]).toEqual([true, undefined]);
  expect(cleanAsk(read(first!)!.cuts[0] as ObjectStep)?.slant).toBe(true);
  expect(planTries('0', 'BQo=', 'peg', 0.15, undefined, undefined, undefined, true).some((s) => s.slant)).toBe(false);
  for (const bad of [{ cleanup: 26 }, { slant: false }, { slant: 25 }, { connector: { kind: 'peg', gapMm: 0.15 } }]) expect(read({ ...first!, ...bad }), JSON.stringify(bad)).toBeNull();
  const clean = { fill: true, connector: 'auto' as const, slant: true };
  expect(splitStep('0', 'BQo=', clean, 0, 0.15, false).slant).toBe(true);
  expect(splitStep('0', ['BQo=', 'BA=='], clean, 0, 0.15, false).slant).toBeUndefined();
});

// The body in one piece (2026-12-22): a claw comes off level, above a shelf of the foot, and is cut the same way when the split is opened again.
it('keeps the way and the height at which a claw is cut, and reads back no other kind of them', () => {
  const stand = { way: [0.6, -0.8, 0] as [number, number, number], at: -4.25 }, tries = planTries('0', 'BQo=', 'auto', 0.15, undefined, stand), r = { version: 1, tallMm: 100, turns: 0, names: {} };
  expect(tries.map((t) => t.stand)).toEqual([stand, undefined, undefined]);
  expect(planTries('0', 'BQo=', 'peg', 0.15, undefined, stand).some((t) => t.stand)).toBe(false);
  const read = (c: object) => readRecipe(JSON.parse(JSON.stringify({ ...r, cuts: [c] })));
  expect(cleanAsk(read(tries[0]!)!.cuts[0] as ObjectStep)?.stand).toEqual(stand);
  // Straight down: the claws of a foot as one piece, which came with cleanup 11.
  const row = { way: [0, 0, -1] as [number, number, number], at: 0.8 }, one = { ...tries[0]!, stand: row };
  expect(cleanAsk(read(one)!.cuts[0] as ObjectStep)?.stand).toEqual(row);
  for (const bad of [{ cleanup: 9 }, { stand: { way: [0, 0, 1], at: 0.8 } }]) expect(read({ ...one, ...bad }), JSON.stringify(bad)).toBeNull();
  // Without one, a step says nothing about it: as splits kept before.
  expect('stand' in cleanAsk(read(tries[1]!)!.cuts[0] as ObjectStep)!).toBe(false);
  for (const bad of [{ stand: null }, { stand: { way: [0, 0, 1], at: 0 } }, { stand: { way: [1, 1, 0], at: 0 } }, { stand: { way: [1, 0], at: 0 } }, { stand: { way: [1, 0, 0] } }, { stand: { way: [1, 0, 0], at: '1' } }, { cleanup: 5 }, { connector: { kind: 'peg', gapMm: 0.15 } }]) expect(read({ ...tries[0]!, ...bad }), JSON.stringify(bad)).toBeNull();
});

it('keeps the round pins and the taper of a joint, and what all joints get, and refuses numbers no slider can give (CX-57)', () => {
  const taper = { heightMm: 5, taperDeg: 12, coverShare: 0.5, gapMm: 0.2 };
  const pegs = { on: true, gapMm: 0.15, layout: PEG_LAYOUT, all: 'pin', joints: { 'a|b': { mode: 'pin', on: 'b', widthMm: 5, depthMm: 4 }, 'a|c': { mode: 'taper', on: 'a', taper }, 'b|c': { mode: 'taper', taper: { gapMm: 0.1 } } } };
  const r = { version: 2, tallMm: 100, turns: 0, cuts: [], names: {}, pegs }, read = (p: unknown) => readRecipe(structuredClone({ ...r, pegs: p }) as unknown);
  expect(recipeVersion(pegs as never)).toBe(2);
  expect(recipeVersion({ on: false, gapMm: 0.15, all: 'taper' })).toBe(2);
  // Filament, for one joint and for all; a version that does not know it refuses the design instead of making other joints.
  expect(recipeVersion({ on: true, gapMm: 0.15, all: 'filament' })).toBe(2);
  expect(read(pegs)).toEqual(r);
  const joint = (o: unknown) => read({ ...pegs, joints: { 'a|b': o } });
  // What is read is what was kept: a joint with filament.
  expect(read({ ...pegs, all: 'filament', joints: { 'a|b': { mode: 'filament' } } })!.pegs).toEqual({ ...pegs, all: 'filament', joints: { 'a|b': { mode: 'filament' } } });
  // And round pins of their own, up to three.
  const round = { ...pegs, all: 'dowel', joints: { 'a|b': { mode: 'dowel', count: 3, widthMm: 2.5, depthMm: 5, gapMm: 0.05 } } };
  expect(recipeVersion(round as never)).toBe(2);
  expect(read(round)!.pegs).toEqual(round);
  // One that the part turns on; nothing else can have that.
  expect(joint({ mode: 'dowel', pivot: true, widthMm: 2 })!.pegs!.joints).toEqual({ 'a|b': { mode: 'dowel', pivot: true, widthMm: 2 } });
  // Its room may be less than none, as a tight step of the test piece; that of a built-in pin not.
  expect(joint({ mode: 'dowel', gapMm: -0.1 })!.pegs!.joints).toEqual({ 'a|b': { mode: 'dowel', gapMm: -0.1 } });
  for (const bad of [{ mode: 'dowel', gapMm: -0.5 }, { mode: 'pin', gapMm: -0.5 }, { mode: 'dowel', pivot: 1 }, { mode: 'pin', pivot: 1 }, { mode: 'pin', count: 4 }]) expect(joint(bad)).toBeNull();
  // A number that only a round pin knows, left behind by one: it is left out and counted, and the rest of the design is read.
  const behind = { ...pegs, joints: { 'a|b': { mode: 'on', pivot: true, gapMm: -0.05, widthMm: 4 }, 'a|c': { mode: 'pin', count: 3 }, 'b|c': { mode: 'on', count: 3, gapMm: 0.1 } } };
  expect(read(behind)!.pegs!.joints).toEqual({ 'a|b': { mode: 'on', widthMm: 4 }, 'a|c': { mode: 'pin' }, 'b|c': { mode: 'on', count: 3, gapMm: 0.1 } });
  expect([leftNumbers({ ...r, pegs: behind }), leftNumbers({ ...r, pegs }), leftNumbers(r)]).toEqual([2, 0, 0]);
  expect(read({ ...pegs, all: 'wire' })).toBeNull();
  for (const bad of [{ mode: 'pins' }, { mode: 'pin', on: 1 }, { mode: 'taper', taper: null }, { mode: 'taper', taper: { ...taper, taperDeg: 60 } }, { mode: 'taper', taper: { ...taper, coverShare: 2 } }, { mode: 'taper', taper: { ...taper, gapMm: '1' } }]) expect(joint(bad)).toBeNull();
  // The gap, turn, count, distance and place and the slant that the sliders set.
  const tuned = { mode: 'pin', widthMm: 5, gapMm: 0.2, turnDeg: -20, count: 2, betweenMm: 14, at: [3, -2.5], tiltDeg: 20, towardDeg: 270 };
  expect(joint(tuned)!.pegs!.joints).toEqual({ 'a|b': tuned });
  // Three are for loose pegs only.
  expect(joint({ mode: 'on', count: 3 })!.pegs!.joints).toEqual({ 'a|b': { mode: 'on', count: 3 } });
  expect(read({ ...pegs, all: 'peg' })!.pegs!.all).toBe('peg');
  for (const bad of [{ gapMm: 5 }, { gapMm: '0.1' }, { turnDeg: 60 }, { count: 4 }, { betweenMm: 0 }, { betweenMm: 500 }, { at: [1] }, { at: [1, NaN] }, { at: 'middle' }, { tiltDeg: 50 }, { tiltDeg: -5 }, { towardDeg: 400 }]) expect(joint({ mode: 'pin', ...bad })).toBeNull();
  expect(testGapsFor(0.15)).toEqual([0.05, 0.1, 0.15, 0.2, 0.25, 0.3]);
  expect(testGapsFor(0)).toEqual([0, 0.05, 0.1, 0.15, 0.2, 0.25]);
  expect(read({ ...pegs, all: 'bars' })).toBeNull();
});

it('reads back a band cut off as a ring, and refuses one that is damaged', () => {
  const points = Array.from({ length: 8 }, (_, i) => [Math.cos(i), Math.sin(i), i / 8]), good = { points, way: [0, 0, 1] }, r = (band: unknown) => ({ version: 1, tallMm: 100, turns: 1, cuts: [{ part: '0', band, seams: 15 }], names: {} });
  expect(readRecipe(structuredClone(r(good)))).toEqual(r(good));
  for (const bad of [null, {}, { ...good, points: points.slice(0, 5) }, { ...good, points: [...points, [1, 2]] }, { ...good, way: [0, 0, 0] }, { points }]) expect(readRecipe(r(bad))).toBeNull();
  // With another kind beside it: damaged. Builds from before know no such kind, and refuse it.
  expect(readRecipe({ ...r(good), cuts: [{ part: '0', band: good, loop: { points, way: [0, 0, 1] } }] })).toBeNull();
  expect(withSeams({ part: '0', band: good } as never)).toEqual({ part: '0', band: good, seams: CLEANUP });
});

it('reads back a cut along a line with its plug and its sizes, and refuses one that is damaged', () => {
  const line = Array.from({ length: 8 }, (_, i) => [Math.cos(i), Math.sin(i), i / 8]), sizes = outlineSizes(), shape = { heightMm: 4, taperDeg: 8, coverShare: 0.45, gapMm: 0.15 };
  const good = { line, way: [0, 0, 1], shape, on: 'body', sizes }, r = (outline: unknown) => ({ version: 1, tallMm: 100, turns: 1, cuts: [{ part: '0', outline, seams: true }], names: {} });
  const { way: _, ...free } = good;
  for (const o of [good, free, { ...good, shape: null }, { ...good, on: 'part' }]) expect(readRecipe(structuredClone(r(o)))).toEqual(r(o));
  for (const bad of [null, {}, { ...good, line: line.slice(0, 2) }, { ...good, line: [...line, [1, 2]] }, { ...good, way: [0, 0, 0] }, { ...good, on: 'both' }, { ...good, shape: undefined }, { ...good, shape: { ...shape, heightMm: -1 } }, { ...good, shape: { ...shape, coverShare: 2 } },
    { ...good, sizes: undefined }, { ...good, sizes: { ...sizes, wallMm: 'x' } }, { ...good, sizes: { ...sizes, tiltsDeg: 5 } }, { ...good, sizes: { ...sizes, tiltsDeg: ['a'] } }]) expect(readRecipe(r(bad))).toBeNull();
  // One kept before small rings were taken out of a line has none of those sizes: read, and made as it was. With only some of them: damaged.
  const { tidyMm: _1, tidyShare: _2, untangleDeg: _3, ...before } = sizes;
  expect(readRecipe(structuredClone(r({ ...good, sizes: before })))).toEqual(r({ ...good, sizes: before }));
  expect(readRecipe(r({ ...good, sizes: { ...before, tidyMm: 3 } }))).toBeNull();
  // With another kind beside it: damaged. One kept by this version is refused by those from before, which know no such kind.
  expect(readRecipe({ ...r(good), cuts: [{ part: '0', outline: good, plane: { normal: [0, 0, 1], point: [0, 0, 0] }, at: null }] })).toBeNull();
  expect(withSeams({ part: '0', outline: good } as never)).toEqual({ part: '0', outline: good, seams: CLEANUP });
});

it('reads back a cut that tapers in from its line, with its sizes, and refuses one that is damaged', () => {
  const line = Array.from({ length: 8 }, (_, i) => [Math.cos(i), Math.sin(i), i / 8]), sizes = taperSizes(), shape = taperShape(), good = { line, way: [0, 0, 1], on: 'part', shape, sizes }, { around, ...before } = sizes;
  const r = (taper: unknown) => ({ version: 1, tallMm: 100, turns: 1, cuts: [{ part: '0', taper, seams: CLEANUP }], names: {} });
  // One from before has no way outward, and is read as it is.
  for (const t of [good, { ...good, on: 'body' }, { ...good, sizes: before }]) expect(readRecipe(structuredClone(r(t)))).toEqual(r(t));
  for (const bad of [null, {}, { ...good, line: line.slice(0, 2) }, { ...good, way: undefined }, { ...good, on: 'both' }, { ...good, shape: null }, { ...good, shape: { ...shape, deepMm: 0 } }, { ...good, shape: { ...shape, leanDeg: 90 } },
    { ...good, sizes: undefined }, { ...good, sizes: { ...sizes, flatGapMm: undefined } }, { ...good, sizes: { ...sizes, less: [] } }, { ...good, sizes: { ...sizes, around: null } }, { ...good, sizes: { ...sizes, around: { ...around, reachMm: undefined } } }]) expect(readRecipe(r(bad))).toBeNull();
  expect(withSeams({ part: '0', taper: good } as never)).toEqual({ part: '0', taper: good, seams: CLEANUP });
});

it('keeps a model turned in the 3D Editor in a recipe of version 3, which a version from before refuses', () => {
  const pose = [0, -1, 0, 1, 0, 0, 0, 0, 1] as const, r = { version: 3, tallMm: 100, turns: 0, pose, cuts: [], names: {} };
  expect(recipeVersion(undefined, [...pose])).toBe(3);
  expect(recipeVersion({ on: true, gapMm: 0.15, layout: PEG_LAYOUT }, null)).toBe(2);
  expect(recipeVersion(undefined, null)).toBe(1);
  expect(readRecipe(r)).toEqual(r);
  // Never one of a newer version still, nor one that lost its turn.
  expect(readRecipe({ ...r, version: 5 })).toBeNull();
  expect(readRecipe({ ...r, pose: undefined })).toBeNull();
});

it('says in a few letters what a model looks like: the same after it was kept, other after another cut', () => {
  const cut = { part: '0', plane: { normal: [0, 0, 1] as [number, number, number], point: [0, 0, 5] as [number, number, number] }, at: null }, r = { tallMm: 100, turns: 0, cuts: [{ ...cut, made: [1, 2] as [number, number] }] };
  const kept = readRecipe(JSON.parse(JSON.stringify({ version: 1, ...r, names: { '0.1': 'Head' } })))!;
  expect(stampOf(kept)).toBe(stampOf(r));
  expect(stampOf({ ...r, cuts: [{ at: null, plane: { point: [0, 0, 5], normal: [0, 0, 1] }, part: '0' }] })).toBe(stampOf(r));
  // How its cuts are undone is nothing one sees.
  const one = { version: 1, names: {}, ...r, cuts: [...r.cuts, { ...cut, part: '0.1', withLast: true as const }] }, { withLast: _, ...alone } = one.cuts.at(-1) as CutStep;
  expect(stampOf(one)).toBe(stampOf({ ...r, cuts: [...r.cuts, alone as CutStep] }));
  expect(readRecipe(structuredClone(one))!.cuts.map((c) => c.withLast)).toEqual([...r.cuts.map(() => undefined), true]);
  expect(readRecipe({ ...one, cuts: one.cuts.map((c) => ({ ...c, withLast: 'yes' })) })!.cuts.some((c) => 'withLast' in c)).toBe(false);
  for (const other of [{ ...r, tallMm: 90 }, { ...r, turns: 1 }, { ...r, cuts: [] }, { ...r, cuts: [...r.cuts, { ...cut, part: '0.1' }] }, { ...r, pose: [0, -1, 0, 1, 0, 0, 0, 0, 1] }]) expect(stampOf(other)).not.toBe(stampOf(r));
});
it('reads back wide surfaces made even (CX-82), before a split only as the whole model, and refuses damaged ones', () => {
  const even = { share: 0.6, sizes: { ...splitterDefaults.evenWide }, folds: { ...splitterDefaults.folds } }, r = { version: 1, tallMm: 100, turns: 0, cuts: [{ part: '0', even }], names: {} };
  expect(readRecipe(r)!.cuts).toEqual(r.cuts);
  expect(uncutSteps(readRecipe(r)!.cuts)).toBe(true);
  const { waveMm: _, ...less } = even.sizes;
  for (const bad of [null, {}, { ...even, share: 0 }, { ...even, share: 1.1 }, { ...even, share: '1' }, { ...even, sizes: less }, { ...even, sizes: { ...even.sizes, turnCos: 2 } }, { ...even, folds: null }, { ...even, protect: 5 }]) expect(readRecipe({ ...r, cuts: [{ part: '0', even: bad }] })).toBeNull();
});

it('keeps places whose color is right as it is, leaves out those that cannot be read, and asks nothing of an older recipe', () => {
  const r = { version: 1, tallMm: 100, turns: 0, cuts: [], names: {} }, left = [{ at: [1, 2, 3], hex: '#ffcc00' }], read = (l?: unknown) => readRecipe({ ...r, left: l });
  expect(read(left)!.left).toEqual(left);
  expect('left' in readRecipe(r)!).toBe(false);
  expect(read([...left, null, { at: [1, 2], hex: '#ffcc00' }, { at: [1, 2, NaN], hex: '#ffcc00' }, { at: [1, 2, 3], hex: 'red' }])!.left).toEqual(left);
  for (const bad of [null, 5, 'x', {}]) expect(read(bad)).toEqual(readRecipe(r));
  expect(read(Array.from({ length: LEFT_MOST + 9 }, (_, i) => ({ at: [i, 0, 0], hex: '#ffcc00' })))!.left).toHaveLength(LEFT_MOST);
});

it('keeps which joints are laid out as they were, also beside an old cleanup, and refuses what it cannot read of them', () => {
  const cut = { part: '0', object: 'AAE=', fill: true, connector: { kind: 'auto', gapMm: 0.15 }, cleanup: 3 }, recipe = (older: unknown) => ({ version: 2, tallMm: 100, turns: 0, names: {}, cuts: [cut], pegs: { on: true, gapMm: 0.15, layout: PEG_LAYOUT, ...(older ? { older } : {}) } });
  expect(recipeProblem(recipe(null))).toMatch(/cleanup 3/);
  for (const older of [{ layout: 1, cuts: ['0'] }, { cuts: ['0'], but: ['0.1|0.2'] }]) {
    expect(recipeProblem(recipe(older))).toBeNull();
    expect(readRecipe(recipe(older))!.pegs!.older).toEqual(older);
  }
  for (const older of [{ cuts: [] }, { layout: PEG_LAYOUT, cuts: ['0'] }, { layout: 0, cuts: ['0'] }, { cuts: ['0'], but: [1] }, { cuts: '0' }]) expect(readRecipe(recipe(older)), JSON.stringify(older)).toBeNull();
});

it('a new figure holds tight at its pegs, and its cuts keep their own room unless a person chose one', () => {
  const { pegs, deepInlay, gridCut } = splitterDefaults;
  // Both sides together, by what the parts do: 0.10 to 0.15 mm sits tight, 0.20 to 0.25 slides (owner, 2027-01-02).
  for (const side of [pegs.tightMm, pegs.loose.round.fit.roomMm, deepInlay.gapMm]) { expect(2 * side).toBeGreaterThanOrEqual(0.1); expect(2 * side).toBeLessThanOrEqual(0.15); }
  expect(2 * gridCut.gapMm).toBeGreaterThanOrEqual(0.2);
  expect(2 * gridCut.gapMm).toBeLessThanOrEqual(0.25);
  expect(cutGap(pegs.tightMm)).toBe(pegs.gapMm);
  for (const chosen of [0, 0.1, 0.15, 0.3]) expect(cutGap(chosen)).toBe(chosen);
});
