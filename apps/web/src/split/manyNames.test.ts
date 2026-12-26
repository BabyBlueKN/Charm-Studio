/** Names of the areas of made-up dolls of several colours, and what Click a part takes on them. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { figureParts, loadEngine, paletteOf, withoutSpecks, type Engine } from '@charm-studio/mesh';
import { DOLL_PARTS, makeDoll, type DollLook } from '../../../../packages/mesh/test/doll';
import { nameParts } from './figure';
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
    const at = truth.findIndex((q, t) => q === k && job.pick([{ triangle: t, out: false }]).areas[0]?.name === name), took = job.pick([{ triangle: at, out: false }]);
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
