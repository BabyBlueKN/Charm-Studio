/** Extruded outlines (Phase 2): exact solids from imported regions. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { defaultContourOptions, importSvgArtwork, totalArea } from '@charm-studio/contours';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
let gen = 5000;
const ev = new Evaluator();
const evaluate = (s: DocumentStore) => ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });

describe('extruded outline', () => {
  it('a square frame (one hole) extrudes to the exact volume and bounds', async () => {
    const s = new DocumentStore(createProject());
    const id = commands.addProfile(s, {
      name: 'Frame',
      height: 3,
      regions: [{ outer: [[-10, -10], [10, -10], [10, 10], [-10, 10]], holes: [[[-6, -6], [-6, 6], [6, 6], [6, -6]]] }],
    });
    const r = (await evaluate(s)).results.find((x) => x.id === id)!;
    expect(r.error).toBeUndefined();
    expect(r.volume!).toBeCloseTo((400 - 144) * 3, 6);
    expect(r.bounds!.min).toEqual([-10, -10, 0]);
    expect(r.bounds!.max).toEqual([10, 10, 3]);
  });

  it('the goat artwork extrudes to area × height, as several disjoint solids', async () => {
    const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)), 'utf8');
    const art = importSvgArtwork(svg, defaultContourOptions());
    const s = new DocumentStore(createProject());
    const id = commands.addProfile(s, { name: 'Goat', height: 3, regions: art.detail, source: { kind: 'svg', fileName: 'goat.svg' } });
    const r = (await evaluate(s)).results.find((x) => x.id === id)!;
    expect(r.error).toBeUndefined();
    expect(Math.abs(r.volume! - totalArea(art.detail) * 3) / (totalArea(art.detail) * 3)).toBeLessThan(1e-6);
    // The solid is as tall as the drawn lines, which end within half a source pixel (0.025 mm) of the 65 mm footprint on each side.
    const ys = art.detail.flatMap((g) => g.outer.map((q) => q[1]));
    const tall = Math.max(...ys) - Math.min(...ys);
    expect(r.bounds!.max[1] - r.bounds!.min[1]).toBeCloseTo(tall, 4);
    expect(tall).toBeGreaterThan(65 - 2 * 0.025);
    expect(tall).toBeLessThanOrEqual(65);
  });

  it('can be used as a hole in a group (booleans work on outline solids)', async () => {
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 30, height: 5 } });
    const o = commands.addProfile(s, { name: 'Square', height: 10, regions: [{ outer: [[-5, -5], [5, -5], [5, 5], [-5, 5]], holes: [] }] });
    commands.setRole(s, [o], 'hole');
    const r0 = await evaluate(s);
    const m = new Map(r0.results.map((x) => [x.id, x.bounds] as const));
    const g = commands.group(s, [b, o], (id) => m.get(id) ?? undefined);
    const r = (await evaluate(s)).results.find((x) => x.id === g)!;
    expect(r.volume!).toBeCloseTo(30 * 30 * 5 - 100 * 5, 6);
  });
});
