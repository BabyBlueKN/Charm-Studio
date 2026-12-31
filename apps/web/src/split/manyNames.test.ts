/** Names of the areas of made-up dolls of several colours, and what Click a part takes on them. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { figureParts, loadEngine, neighboursOf, paletteOf, triangleArea, withoutSpecks, type Engine } from '@charm-studio/mesh';
import { DOLL_PARTS, makeDoll, type DollLook } from '../../../../packages/mesh/test/doll';
import { nameParts, partFacts } from './figure';
import { PickJob } from './pickJob';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

describe.each<{ look: DollLook; has: string[] }>([
  { look: 'round', has: ['Hair', 'Face', 'Arms', 'Left sleeve', 'Right sleeve', 'Left eye', 'Right eye', 'Bodice'] },
  { look: 'tall', has: ['Hair', 'Face', 'Arms', 'Left sleeve', 'Right sleeve', 'Left eye', 'Right eye'] },
])('a doll of several colours, $look', ({ look, has }) => {
  it('gets names a person would use, none twice', () => {
    const { mesh, rgb } = makeDoll(engine, look, { edgeMm: 1.3 }), pal = paletteOf(mesh, rgb, D.filaments.most, D.manyColours.paletteOne), colours = pal.colours.map((c) => c.rgb);
    const found = figureParts(mesh, withoutSpecks(mesh, pal.of, D.project.leastPatchMm2), colours, (t) => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!], D.manyColours)!;
    const names = nameParts(mesh, found.parts, colours, { front: [0, -1, 0] });
    for (const n of has) expect(names).toContain(n);
    expect(new Set(names).size).toBe(names.length);
    expect(names.join()).not.toMatch(/Area|Shell/);
  });
});

it('Click a part lists no name twice, also of many small things of one colour', () => {
  const { mesh, rgb } = makeDoll(engine, 'tall', { edgeMm: 1.3, buttons: true }), names = new PickJob(mesh, rgb).names().map((q) => q.name);
  expect(names.filter((n) => n.startsWith('Yellow')).length).toBeGreaterThan(6);
  expect(new Set(names).size).toBe(names.length);
});

it('Click a part: the sleeve, the hair and the dress itself are each taken whole, with a line to cut along', () => {
  const { mesh, truth, rgb } = makeDoll(engine, 'tall', { edgeMm: 1.3 }), job = new PickJob(mesh, rgb);
  for (const [part, name] of [['sleeve left', 'Left sleeve'], ['hair', 'Hair'], ['skirt', 'Body']] as const) {
    const k = DOLL_PARTS.indexOf(part);
    expect(job.names().map((q) => q.name)).toContain(name);
    // A click on the skin of that part, away from its edge, not on the name in the list.
    const at = truth.findIndex((q, t) => q === k && job.pick({ points: [{ triangle: t, out: false }], strokes: [] }).areas[0]?.name === name), took = job.pick({ points: [{ triangle: at, out: false }], strokes: [] });
    expect(at, name).toBeGreaterThanOrEqual(0);
    expect(took.reason ?? null, name).toBeNull();
    expect(took.loop?.length ?? 0, name).toBeGreaterThan(10);
  }
});

it.each([false, true])('uses one name per connected pair of hands (separate hands %s)', (apart) => {
  const { mesh, rgb } = makeDoll(engine, 'round', { apart, edgeMm: 1.3, raggedMm: 0, patches: 0 });
  const pal = paletteOf(mesh, rgb, D.filaments.most, D.manyColours.paletteOne), colours = pal.colours.map((c) => c.rgb);
  const { parts } = figureParts(mesh, withoutSpecks(mesh, pal.of, D.project.leastPatchMm2), colours, (t) => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!], D.manyColours)!;
  const names = nameParts(mesh, parts, colours, { front: [0, -1, 0] });
  expect(names.filter((_, i) => parts[i]!.openings).sort()).toEqual(apart ? ['Left arm', 'Right arm'] : ['Arms']);
  // Joined hands of which only one sleeve opening was found are still two arms.
  if (!apart) expect(nameParts(mesh, parts.map((p) => (p.openings ? { ...p, openings: 1 } : p)), colours, { front: [0, -1, 0] })).toContain('Arms');
});

it.each([true, false])('two long gloves that meet in front of the body are gloves, two that do not meet are sleeves (meet %s)', (meet) => {
  const { mesh, truth } = makeDoll(engine, 'tall', { edgeMm: 1.3 }), n = truth.length, near = neighboursOf(mesh.indices, mesh.positions.length / 3), is = (t: number, ...q: string[]): boolean => q.includes(DOLL_PARTS[truth[t]!]!);
  const x = (t: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]!]!, 0) / 3;
  // From the shoulder to the hand in one, the left and the right apart. The body first, then face, hair and eyes.
  const of = Int8Array.from({ length: n }, (_, t) => (is(t, 'face') ? 1 : is(t, 'hair', 'flower') ? 2 : is(t, 'eye left') ? 3 : is(t, 'eye right') ? 4 : is(t, 'sleeve left', 'sleeve right') || (is(t, 'arms') && (meet || Math.abs(x(t)) > 2)) ? (x(t) > 0 ? 5 : 6) : 0));
  const colours: [number, number, number][] = [[40, 95, 175], [205, 145, 110], [115, 60, 35], [30, 30, 30], [250, 250, 250]];
  const parts = [0, 1, 2, 3, 3, 4, 4].map((colour, i) => {
    const triangles = Uint8Array.from(of, (q) => Number(q === i)), beside = new Map<number, number>();
    for (let t = 0; t < n; t++) if (of[t] === i) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o] !== i) beside.set(of[o]!, (beside.get(of[o]!) ?? 0) + 1); }
    return { triangles, colour, beside, kind: i === 3 || i === 4 ? 'small' as const : 'large' as const, areaMm2: of.reduce((s, q, t) => s + (q === i ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0) };
  });
  const names = nameParts(mesh, parts, colours, { front: [0, -1, 0] }, { facts: partFacts(mesh, parts, [0, -1, 0]), sure: [] });
  expect(names.slice(5)).toEqual(meet ? ['Left glove', 'Right glove'] : ['Left sleeve', 'Right sleeve']);
  // With bare arms below them they are sleeves, also when they meet in front.
  const arms = { ...parts[5]!, triangles: Uint8Array.from({ length: n }, (_, t) => Number(is(t, 'arms'))), colour: 1, beside: new Map([[5, 9], [6, 9]]), areaMm2: 300 }, over = parts.map((q, i) => (i > 4 ? { ...q, triangles: Uint8Array.from({ length: n }, (_, t) => Number(is(t, i === 5 ? 'sleeve left' : 'sleeve right'))), beside: new Map([...q.beside, [11 - i, 9], [7, 9]]) } : q)), all = [...over, arms];
  expect(nameParts(mesh, all, colours, { front: [0, -1, 0] }, { facts: partFacts(mesh, all, [0, -1, 0]), sure: [] }).slice(5, 7)).toEqual(['Left sleeve', 'Right sleeve']);
});

it('hair in front of a band is a fringe, and the band between the two is a hair band', () => {
  const { mesh, truth } = makeDoll(engine, 'round', { edgeMm: 1.3 }), n = truth.length, near = neighboursOf(mesh.indices, mesh.positions.length / 3), is = (t: number, ...q: string[]): boolean => q.includes(DOLL_PARTS[truth[t]!]!);
  const y = (t: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]! + 1]!, 0) / 3, hair = [...truth.keys()].filter((t) => is(t, 'hair')).map(y).sort((a, b) => a - b), at = hair[Math.floor(0.3 * hair.length)]!;
  // The body first, then face, hair behind, the band 3 mm wide, hair in front, and the eyes.
  const of = Int8Array.from({ length: n }, (_, t) => (is(t, 'face') ? 1 : is(t, 'hair', 'flower') ? (y(t) > at + 3 ? 2 : y(t) > at ? 3 : 4) : is(t, 'eye left') ? 5 : is(t, 'eye right') ? 6 : 0));
  const colours: [number, number, number][] = [[40, 95, 175], [205, 145, 110], [115, 60, 35], [120, 190, 240], [30, 30, 30]];
  const parts = [0, 1, 2, 3, 2, 4, 4].map((colour, i) => {
    const beside = new Map<number, number>();
    for (let t = 0; t < n; t++) if (of[t] === i) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o] !== i) beside.set(of[o]!, (beside.get(of[o]!) ?? 0) + 1); }
    return { triangles: Uint8Array.from(of, (q) => Number(q === i)), colour, beside, kind: i > 4 ? 'small' as const : 'large' as const, areaMm2: of.reduce((s, q, t) => s + (q === i ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0) };
  });
  expect(nameParts(mesh, parts, colours, { front: [0, -1, 0] }, { facts: partFacts(mesh, parts, [0, -1, 0]), sure: ['', 'Face', '', '', '', 'Left eye', 'Right eye'] }).slice(1, 5)).toEqual(['Face', 'Hair', 'Hair band', 'Fringe']);
});
