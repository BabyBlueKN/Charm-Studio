/**
 * The estimate of filament against what Bambu Studio 02.09.02.65 sliced of the same parts (W-70d): a real cookie set and the plain shapes of `estimate-check.ts`.
 * The numbers were measured with `check-cookie-set.ts` and `estimate-check.ts`; nothing is sliced here. Also: asking for the estimate changes nothing in the file.
 */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { buildBambuProject, buildFigureProject, type PartMesh } from '@charm-studio/bambu3mf';
import { catalogFor, filamentById, makeSetup, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { defaultContourOptions, importSvgArtwork, thicken } from '@charm-studio/contours';
import { contourDefaults } from '@charm-studio/defaults';
import { commands, createProject, defaultTextSpec, DocumentStore } from '@charm-studio/document';
import { Evaluator, initOCCT } from '@charm-studio/kernel';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { plainShapes } from './figures';

vi.hoisted(() => vi.stubGlobal('Worker', class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} }));
const off = (is: number, sliced: number): number => Math.abs(is - sliced) / sliced;
const sum = (n: readonly number[]): number => n.reduce((a, b) => a + b, 0);
const inside = (b: Uint8Array): Record<string, string> => Object.fromEntries(Object.entries(unzipSync(b)).map(([k, v]) => [k, Buffer.from(v).toString('base64')]));

describe('plain shapes in three colours', () => {
  // Grams of the slicer, sliced on 2026-12-28 from files that say how much is flushed; without that it was 113, 138, 268 and 275 g. The second nozzle has the white filament on the X2D, one after another.
  it.each([['N6', true, 116], ['N6', false, 154], ['N2S', true, 290], ['N2S', false, 310]] as const)('%s, one after another: %s, is near %i g', (printerId, inTurn, sliced) => {
    const fig = plainShapes(), make = (estimate: boolean) => { const r = buildFigureProject({ title: 'Shapes', catalog: cat, presets, printerId, filaments: fig.filaments, parts: fig.parts, strategy: 'balanced', inTurn, estimate }); if (!r.ok) throw new Error(r.issues[0]!.message); return r; };
    const r = make(true);
    expect(off(sum(r.estimate!.map((e) => e.grams)), sliced)).toBeLessThan(0.12);
    expect(sum(r.needs!.map((n) => n.grams))).toBeCloseTo(sum(r.estimate!.map((e) => e.grams)), 6);
    expect(inside(make(false).bytes)).toEqual(inside(r.bytes));
  });
});

describe('a cookie set', () => {
  const kernel = new Evaluator();
  let generation = 0;
  let app: typeof import('../../apps/web/src/printing/printing');
  beforeAll(async () => {
    app = await import('../../apps/web/src/printing/printing');
    app.usePrinting.setState({ catalog: cat, exportQuality: 'fine' });
    await initOCCT(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
  });
  /** As the app saves it: arranged, planned, and written with its plan. */
  async function made(kind: 'shape' | 'words', printerId: string, colours: readonly number[]) {
    const store = new DocumentStore(createProject('Cookie')), text = kind === 'words' ? defaultTextSpec('Mia') : null;
    const longestMm = 59, svg = () => { const a = importSvgArtwork(readFileSync('apps/web/public/library/bunny.svg', 'utf8'), { ...defaultContourOptions(), size: { mode: 'fit', longestMm } }); return { silhouette: a.silhouette, detail: thicken(a.detail, { minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm }).regions }; };
    const word = () => { const detail = textArtwork(loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/nunito/Nunito-wght.ttf')), 700), text!).regions; return { detail, silhouette: detail }; };
    commands.setPrinter(store, makeSetup(printerById(cat, printerId)!, 0.4));
    commands.addCookieSet(store, { name: 'Cookie', artwork: { ...(text ? word() : svg()), source: null, text }, cutter: true, hole: true, handle: true });
    const f = filamentById(cat, 'GFA10')!, slots = colours.map((n) => commands.addFilament(store, slotFor(f, f.colours[n]!)));
    commands.assignFilament(store, store.project.rootIds.slice(), slots[0]!);
    if (slots[1]) commands.assignFilament(store, store.project.rootIds.filter((id) => store.project.nodes[id]!.kind === 'cutter'), slots[1]);
    const results = async () => new Map((await kernel.evaluate({ generation: ++generation, nodes: store.project.nodes, rootIds: store.project.rootIds, quality: 'quality', knownMeshKeys: [] })).results.map((q) => [q.id, q]));
    const placed = app.planArrange(store.project, await results())!;
    commands.setPlates(store, placed.plates, placed.moves, 'Arrange');
    const project = store.project, r = await results(), report = app.exportReport(project, r, true, cat), check = app.checkProject(project, r, cat);
    if (!report.plan?.ok) throw new Error(report.issues.map((i) => i.message).join(' '));
    const { plan } = report.plan, meshes = new Map<string, PartMesh>((await kernel.exportMeshes({ nodes: project.nodes, rootIds: project.rootIds })).map((m) => [m.id, m]));
    return (estimate: boolean) => { const b = buildBambuProject({ project, catalog: catalogFor(cat, project.printing.filaments.map((s) => s.productId)), presets, plan, geometry: check.geometry, plateOf: check.plateOf, meshes, estimate }); if (!b.ok) throw new Error(b.issues[0]!.message); return b; };
  }
  it('in one colour on the A1 is near the 22.9 g of the slicer', async () => {
    const make = await made('shape', 'N2S', [0]), r = make(true);
    expect(off(sum(r.needs!.map((n) => n.grams)), 22.92)).toBeLessThan(0.1);
    expect(inside(make(false).bytes)).toEqual(inside(r.bytes));
  });
  it('in two colours on the X2D is near for each of them, with nothing flushed', async () => {
    const make = await made('words', 'N6', [0, 1]), r = make(true), [stamp, cutter] = r.needs!.map((n) => n.grams);
    // The handle has the colour of the stamp and a plate of its own: 3.88 + 1.63 g.
    expect(off(stamp!, 5.51)).toBeLessThan(0.15);
    expect(off(cutter!, 5.57)).toBeLessThan(0.15);
    expect(inside(make(false).bytes)).toEqual(inside(r.bytes));
  });
});
