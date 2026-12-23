/** A cookie kept in "My shapes" and added to another design makes exactly the same stamp, cutter and handle. */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { defaultContourOptions, importSvgArtwork, thicken } from '@charm-studio/contours';
import { addSavedCookie, commands, createProject, designFromOutlines, DocumentStore, readSavedCookie, savedCookie, serializeProject, type CookieSetIds, type CookieSetOptions, type Project } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';
beforeAll(setupOCCT);

/** The parts in their own frame, so where they stand does not matter. */
async function build(p: Project, ids: CookieSetIds) {
  const res = await new Evaluator().evaluate({ generation: 1, nodes: p.nodes, rootIds: p.rootIds, quality: 'performance', knownMeshKeys: [] });
  return (['stampId', 'cutterId', 'handleId'] as const).map((k) => {
    const r = res.results.find((x) => x.id === ids[k])!;
    expect(r.error, k).toBeUndefined();
    return { mesh: JSON.stringify([Array.from(r.mesh!.positions), Array.from(r.mesh!.indices)]), volume: r.volume, bounds: r.localBounds, info: r.info };
  });
}

function throughMyShapes(s: DocumentStore, ids: CookieSetIds) {
  const kept = readSavedCookie(serializeProject(savedCookie(s.project, ids.stampId, 'Kept')));
  // Another design, with a cookie in it already.
  const other = new DocumentStore(createProject('Other'));
  commands.addPrimitive(other, 'box');
  return { other, made: addSavedCookie(other, kept, 'Kept') };
}

const goat = () => {
  const art = importSvgArtwork(readFileSync('fixtures/artwork/goat.svg', 'utf8'), defaultContourOptions());
  return { silhouette: art.silhouette, detail: thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 }).regions };
};
const square = (r: number, x = 0) => ({ outer: [[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]] as [number, number][], holes: [] });

const cases: [string, Partial<CookieSetOptions>, (s: DocumentStore, ids: CookieSetIds) => void][] = [
  ['with settings of its own', { cutterSettings: { clearanceMm: 0.8, heightMm: 23 }, stampSettings: { detailMm: 2.4, backingMm: 5.2 } }, () => undefined],
  ['engraved, on a heart of a fixed size, with the lock', { mode: 'emboss', artwork: { detail: [square(6, -9), square(4, 9)], silhouette: [square(6, -9), square(4, 9)], source: null }, backing: { shape: 'heart', sizing: 'manual', widthMm: 80, heightMm: 76 } },
    (s, ids) => void commands.setSetParts(s, ids.stampId, { duoLock: true })],
  ['with pieces of different heights, turned and mirrored', {}, (s, ids) => {
    const a = (s.project.nodes[ids.stampId] as { artwork: { detail: ReturnType<typeof goat>['detail']; silhouette: ReturnType<typeof goat>['silhouette'] } }).artwork;
    const design = designFromOutlines(a.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    const detailHeights = a.detail.map((_, i) => (i === 0 ? 3 : 1.8));
    expect(commands.setStampDesign(s, ids.stampId, design, { generated: { detail: structuredClone(a.detail), silhouette: structuredClone(a.silhouette), detailHeights } })).toEqual([]);
    for (const id of Object.values(ids)) commands.setTransform(s, id!, { rotation: [0, 0, 30], mirror: [false, true, false] });
  }],
];

it.each(cases)('the same parts: %s', async (_, options, change) => {
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Goat', handle: true, artwork: { ...goat(), source: null }, ...options });
  change(s, ids);
  const { other, made } = throughMyShapes(s, ids);
  const before = await build(s.project, ids), after = await build(other.project, made);
  for (const [i, part] of ['stamp', 'cutter', 'handle'].entries()) {
    const { mesh, ...exact } = after[i]!, { mesh: meshBefore, ...exactBefore } = before[i]!;
    expect(exact.volume, part).toBeGreaterThan(0);
    expect(exact, part).toEqual(exactBefore);
    // Every point of the surface; a difference is a failure, not a page of numbers.
    expect(mesh === meshBefore, part).toBe(true);
    const hand = (p: Project, id: string) => p.nodes[id]!.transform.mirror.filter(Boolean).length % 2;
    const k = (['stampId', 'cutterId', 'handleId'] as const)[i]!;
    expect(hand(other.project, made[k]!), part).toBe(hand(s.project, ids[k]!));
  }
}, 600000);
