/** The straight cut of the 3D Splitter (W-61): the two pieces are exactly the part, divided. */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cookieShape, cookieShapeBox, defaultContourOptions, thicken, traceRaster, usualFair, type Region } from '@charm-studio/contours';
import { contourDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, parseProject, serializeProject, type Axis, type NodeId, type PrimitiveKind, type StampNode } from '@charm-studio/document';
import type { Shape3D } from 'replicad';
import { decodePng } from '../../contours/test/png';
import { Evaluator } from '../src/occt/evaluator';
import { isSound, joined, volumeOf } from '../src/occt/joining';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

let gen = 0;
const solve = async (s: DocumentStore) => {
  const r = await new Evaluator().evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
  return (id: NodeId) => r.results.find((x) => x.id === id)!;
};
const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });

/** One kernel for a whole design, as in the app: what is built stays. */
function kernelFor(s: DocumentStore) {
  const ev = new Evaluator();
  const solveIt = async (d: DocumentStore) => {
    const r = await ev.evaluate({ generation: ++gen, nodes: d.project.nodes, rootIds: d.project.rootIds, quality: 'performance', knownMeshKeys: [] });
    return (id: NodeId) => r.results.find((x) => x.id === id)!;
  };
  /** Cut, and expect two closed pieces that are the part together. */
  const cut = async (id: NodeId, axis: Axis, at: number): Promise<[NodeId, NodeId]> => {
    const was = (await solveIt(s))(id), ids = commands.cutStraight(s, id, axis, at, was.bounds!);
    expect(await ev.canCut({ nodes: s.project.nodes, partId: id, pieceIds: ids })).toBe(true);
    const get = await solveIt(s), [a, b] = ids.map(get);
    expect(a!.error ?? b!.error).toBeUndefined();
    expect(Math.min(a!.volume!, b!.volume!)).toBeGreaterThan(1);
    expect(Math.abs(a!.volume! + b!.volume! - was.volume!)).toBeLessThan(1e-3);
    for (const { shape } of await (ev as unknown as { exportShapes(q: object): Promise<{ shape: Shape3D }[]> }).exportShapes({ nodes: s.project.nodes, rootIds: s.project.rootIds, only: ids })) {
      expect(isSound(shape)).toBe(true);
      shape.delete();
    }
    return ids;
  };
  return { ev, cut, solveIt };
}

type Foot = 'old foot' | 'even foot' | 'round foot';
function stampOf(artwork: { detail: Region[]; silhouette: Region[] }, foot: Foot): { s: DocumentStore; stampId: NodeId } {
  const made = new DocumentStore(createProject()), { stampId } = commands.addCookieSet(made, { name: 'Stamp', artwork: { source: null, ...artwork } });
  const project = structuredClone(made.project), { settings } = project.nodes[stampId] as StampNode;
  if (foot !== 'round foot') delete settings.roundFoot;
  if (foot === 'old foot') delete settings.evenFoot;
  return { s: new DocumentStore(project), stampId };
}

/** The part cut in the middle of its width; then one half across and that quarter again, and the other half close to the first cut. */
async function cutAgain(artwork: { detail: Region[]; silhouette: Region[] }, foot: Foot): Promise<void> {
  const { s, stampId } = stampOf(artwork, foot), { cut, solveIt } = kernelFor(s), b = (await solveIt(s))(stampId).bounds!;
  const at = b.min[0] + 0.55 * (b.max[0] - b.min[0]), [left, right] = await cut(stampId, 0, at);
  const [front] = await cut(right, 1, b.min[1] + 0.45 * (b.max[1] - b.min[1]));
  await cut(front, 0, at + 6);
  await cut(left, 0, at - 0.3);
}

describe('cut straight', () => {
  it('divides a turned part exactly, on every axis, in one undo step', async () => {
    for (const axis of [0, 1, 2] as const) {
      const s = new DocumentStore(createProject());
      const id = commands.addPrimitive(s, 'cylinder', { params: { width: 20, depth: 20, height: 30 }, offset: [12, -7, 3] });
      commands.setTransform(s, id, { rotation: [20, 35, 10] });
      const before = s.project, was = (await solve(s))(id), b = was.bounds!;
      const at = b.min[axis] + (b.max[axis] - b.min[axis]) * 0.3;
      const [low, high] = commands.cutStraight(s, id, axis, at, b);
      const get = await solve(parseProjectStore(s)), l = get(low), h = get(high);
      expect(l.error ?? h.error).toBeUndefined();
      expect(l.volume! + h.volume!).toBeCloseTo(was.volume!, 4);
      expect(l.bounds!.max[axis]).toBeCloseTo(at, 5);
      // The top of a part that is cut into top and bottom comes down to where the part stood.
      const down = axis === 2 ? at - b.min[2] : 0;
      expect(h.bounds!.min[axis]).toBeCloseTo(at - down, 5);
      expect(l.bounds!.min[axis]).toBeCloseTo(b.min[axis], 5);
      expect(h.bounds!.max[axis]).toBeCloseTo(b.max[axis] - down, 5);
      // Put back together, it is the part it was.
      const again = new DocumentStore(s.project), [whole] = commands.ungroup(again, [low]);
      const back = (await solve(again))(whole!);
      expect(back.volume!).toBeCloseTo(was.volume!, 4);
      for (const k of [0, 1, 2] as const) expect(back.bounds!.min[k]).toBeCloseTo(b.min[k], 5);
      s.undo();
      expect(s.project.nodes).toEqual(before.nodes);
      expect(s.project.rootIds).toEqual(before.rootIds);
    }
  });

  it('cuts a stamp, and one of the pieces again; names and ids are never used twice', async () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'Goat', artwork: { source: null, detail: [square(8)], silhouette: [square(25)] } });
    const whole = (await solve(s))(stampId);
    const [a, b] = commands.cutStraight(s, stampId, 0, 5, whole.bounds!);
    const half = (await solve(s))(b);
    const [c, d] = commands.cutStraight(s, b, 1, 1, half.bounds!);
    const get = await solve(s);
    expect(get(a).volume! + get(c).volume! + get(d).volume!).toBeCloseTo(whole.volume!, 3);
    const roots = s.project.rootIds.map((id) => s.project.nodes[id]!.name);
    expect(new Set(roots).size).toBe(roots.length);
    expect(Object.values(s.project.nodes).filter((n) => n.kind === 'stamp')).toHaveLength(3);
  });

  for (const shape of ['heart', 'star'] as const) for (const foot of ['old foot', 'even foot', 'round foot'] as const)
    it(`cuts a ${shape} stamp again and again: ${foot}`, async () => {
      const [w, h] = cookieShapeBox(shape, 40);
      await cutAgain({ detail: cookieShape(shape, w, h), silhouette: cookieShape(shape, 1.5 * w, 1.5 * h) }, foot);
    }, 240_000);

  it('cuts round bodies too, where merging the faces of the pieces spoils them', async () => {
    const places: [PrimitiveKind, Axis, number][] = [['torus', 0, 0.02], ['torus', 1, 0.77], ['torus', 2, 0.3], ['sphere', 0, 0.77]];
    for (const [kind, axis, share] of places) {
      const s = new DocumentStore(createProject()), id = commands.addPrimitive(s, kind, {}), { ev, solveIt } = kernelFor(s), { bounds: b, volume } = (await solveIt(s))(id);
      const pieceIds = commands.cutStraight(s, id, axis, b!.min[axis] + share * (b!.max[axis] - b!.min[axis]), b!), get = await solveIt(s);
      expect(await ev.canCut({ nodes: s.project.nodes, partId: id, pieceIds })).toBe(true);
      expect(Math.abs((get(pieceIds[0]).volume! + get(pieceIds[1]).volume!) / volume! - 1)).toBeLessThan(2e-5);
    }
    // Joined with a block, or taken out of it, a ring keeps its volume as well.
    const block = buildPrimitive('box', { width: 60, depth: 60, height: 2 }), ring = buildPrimitive('torus', { majorRadius: 15, minorRadius: 3 });
    const [both, all, less] = (['common', 'fuse', 'cut'] as const).map((how) => joined(block, ring, how));
    expect(volumeOf(both!)).toBeGreaterThan(1);
    expect(volumeOf(all!)).toBeCloseTo(volumeOf(block) + volumeOf(ring) - volumeOf(both!), 1);
    expect(volumeOf(less!)).toBeCloseTo(volumeOf(block) - volumeOf(both!), 1);
    expect([both!, all!, less!].map(isSound)).toEqual([true, true, true]);
    for (const x of [block, ring, both!, all!, less!]) x.delete();
  });

  it('still makes one face of flat neighbours when parts are joined', () => {
    const a = buildPrimitive('box', { width: 10, depth: 10, height: 10 }), b = buildPrimitive('box', { width: 10, depth: 10, height: 10 }).translate([10, 0, 0]) as Shape3D, one = joined(a, b, 'fuse');
    expect(one.faces).toHaveLength(6);
    for (const x of [a, b, one]) x.delete();
  });

  it('says so when the pieces are not the part, or one is empty', async () => {
    const s = new DocumentStore(createProject()), id = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 20 } }), { ev, solveIt } = kernelFor(s);
    const [low, high] = commands.cutStraight(s, id, 0, 3, (await solveIt(s))(id).bounds!), ask = (pieceIds: NodeId[], nodes = s.project.nodes) => ev.canCut({ nodes, partId: id, pieceIds });
    expect(await ask([low, high])).toBe(true);
    expect(await ask([low])).toBe(false);
    expect(await ask([low, low])).toBe(false);
    // The box that keeps one side lies beside the part: the piece is empty.
    const off = structuredClone(s.project), group = off.nodes[high]!;
    if (group.kind === 'group') off.nodes[group.childIds[1]!]!.transform.position = [500, 0, 0];
    expect(await ask([low, high], off.nodes)).toBe(false);
    expect((await solveIt(new DocumentStore(off)))(high).error).toMatch(/^Nothing of the part is left in this piece/);
  });

  // Opt-in (MEMORY=1, some minutes): stamps from pictures at 65 mm.
  for (const [name, file] of [['goat', 'goat.png'], ['jumpsuit', 'jumpsuit-decoded.png']] as const) for (const foot of ['old foot', 'round foot'] as const)
    it.runIf(process.env.MEMORY === '1')(`cuts the ${name} stamp again and again: ${foot}`, async () => {
      const longestMm = 59.1107, img = decodePng(readFileSync(new URL(`../../../fixtures/artwork/${file}`, import.meta.url)));
      const { detail, silhouette, fair } = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
      await cutAgain({ silhouette, detail: thicken(detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm, fair: fair ?? usualFair() }).regions }, foot);
    }, 1_800_000);

  it('refuses a cut at the edge, a locked part and a part in a group, and changes nothing', async () => {
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 20 } }), b = (await solve(s))(id).bounds!;
    const before = s.project;
    expect(() => commands.cutStraight(s, id, 0, b.min[0], b)).toThrow(/edge/);
    expect(s.project).toBe(before);
    commands.setLocked(s, [id], true);
    expect(() => commands.cutStraight(s, id, 0, 0, b)).toThrow();
    commands.setLocked(s, [id], false);
    const [low] = commands.cutStraight(s, id, 0, 0, b);
    expect(() => commands.cutStraight(s, id, 0, -5, b)).toThrow(/group/);
    expect(s.project.nodes[id]!.parentId).toBe(low);
  });
});

/** The design as it comes back from a file. */
function parseProjectStore(s: DocumentStore): DocumentStore {
  return new DocumentStore(parseProject(serializeProject(s.project)));
}
