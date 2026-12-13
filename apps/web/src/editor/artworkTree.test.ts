/** Artwork tree and selection model (positional adapter until the shared entity schema lands). */
import { describe, expect, it } from 'vitest';
import { createProject, defaultStampSettings, DocumentStore, type ProfileRegion, type ReliefArtwork as Art, type StampNode } from '@charm-studio/document';
import { assignTreatment, buildReliefTree, commitRelief, selectSameTreatment, buildArtworkTree, emptySelection, extendTo, featureKey, flatten, outlineKey, prune, selectAllOfKind, selectionCommands, selectOnly, selectSimilarSize, toggle } from './artworkTree';

const square = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const hole = (x: number, y: number, s: number) => square(x, y, s).reverse();

function stamp(detail: ProfileRegion[], text = false): StampNode {
  return {
    id: 's1', name: 'Jumpsuit', kind: 'stamp', parentId: null, visible: true, locked: false, role: 'solid', color: '#ffffff',
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] },
    artwork: { detail, silhouette: detail, source: null, text: text ? ({} as never) : null },
    settings: defaultStampSettings(),
  };
}

// A frame with a counter, two similar buttons and a small dot (non-default sizes on purpose).
const detail: ProfileRegion[] = [
  { outer: square(0, 0, 40), holes: [hole(5, 5, 30)] },
  { outer: square(50, 0, 6), holes: [] },
  { outer: square(60, 0, 6.5), holes: [] },
  { outer: square(70, 0, 1.2), holes: [] },
];

describe('artwork tree', () => {
  const tree = buildArtworkTree(stamp(detail));

  it('builds stamp → features → outer and inner outlines with areas', () => {
    expect(tree.children.map((f) => f.key)).toEqual([0, 1, 2, 3].map((i) => featureKey('s1', i)));
    const frame = tree.children[0]!;
    expect(frame.areaMm2).toBeCloseTo(1600 - 900, 9);
    expect(frame.children.map((c) => [c.kind, c.key])).toEqual([['outerOutline', outlineKey('s1', 0, -1)], ['innerOutline', outlineKey('s1', 0, 0)]]);
    expect(frame.children[1]!.areaMm2).toBeCloseTo(900, 9);
    expect(tree.bounds).toEqual({ min: [0, 0], max: [71.2, 40] });
    expect(flatten(tree)).toHaveLength(1 + 4 + 5);
  });

  it('toggles, range-extends within one kind and selects all of a kind', () => {
    let sel = selectOnly(featureKey('s1', 1));
    sel = toggle(sel, featureKey('s1', 3));
    expect(sel.keys).toEqual([featureKey('s1', 1), featureKey('s1', 3)]);
    expect(toggle(sel, featureKey('s1', 3)).keys).toEqual([featureKey('s1', 1)]);
    const range = extendTo(tree, selectOnly(featureKey('s1', 0)), featureKey('s1', 2));
    expect(range.keys).toEqual([0, 1, 2].map((i) => featureKey('s1', i))); // outlines in between are skipped
    expect(extendTo(tree, emptySelection, featureKey('s1', 2)).keys).toEqual([featureKey('s1', 2)]);
    expect(selectAllOfKind(tree, 'innerOutline').keys).toEqual([outlineKey('s1', 0, 0)]);
  });

  it('selects similar-sized features only', () => {
    expect(selectSimilarSize(tree, featureKey('s1', 1), 0.25).keys).toEqual([featureKey('s1', 1), featureKey('s1', 2)]);
    expect(selectSimilarSize(tree, featureKey('s1', 1), 0.1).keys).toEqual([featureKey('s1', 1)]);
  });

  it('prunes keys that disappear after a document change', () => {
    const sel = { keys: [featureKey('s1', 3), featureKey('s1', 1)], anchor: featureKey('s1', 3) };
    const smaller = buildArtworkTree(stamp(detail.slice(0, 2)));
    expect(prune(smaller, sel)).toEqual({ keys: [featureKey('s1', 1)], anchor: featureKey('s1', 1) });
    const same = { keys: [featureKey('s1', 1)], anchor: featureKey('s1', 1) };
    expect(prune(smaller, same)).toBe(same);
  });

  it('offers only existing commands, with reasons when unavailable', () => {
    expect(selectionCommands(tree, emptySelection, false)).toEqual([]);
    expect(selectionCommands(tree, selectOnly(featureKey('s1', 1)), false)[0]!.enabled).toBe(true);
    expect(selectionCommands(tree, selectOnly(featureKey('s1', 1)), true)[0]!.reason).toMatch(/locked/);
    expect(selectionCommands(tree, selectAllOfKind(tree, 'feature'), false)[0]!.enabled).toBe(false);
    expect(selectionCommands(tree, selectOnly(outlineKey('s1', 0, 0)), false)[0]!.enabled).toBe(false);
    const text = buildArtworkTree(stamp(detail, true));
    expect(text.children[0]!.label).toBe('Text outline 1');
    expect(selectionCommands(text, selectOnly(featureKey('s1', 0)), false)[0]!.reason).toMatch(/text/);
  });
});

describe('relief tree (schema 11 contract)', () => {
  const seg = (id: string, pts: [number, number][]) => pts.map((start, i) => ({ id: `${id}${i}`, start }));
  // A jumpsuit-like outline with a counter, two buttons and a cross (ids are arbitrary, not benchmark data).
  const art: Art = {
    version: 1,
    treatments: [
      { id: 'primary', mode: 'raised', heightMm: 4, crownMm: 0.5, draftDeg: 5 },
      { id: 'hollow', mode: 'hollow', heightMm: 2, crownMm: 0.6, draftDeg: 5 },
    ],
    entities: [
      { id: 'body', treatmentId: 'primary', outer: { id: 'bodyO', segments: seg('bo', square(0, 0, 40)) }, holes: [{ id: 'bodyH', segments: seg('bh', hole(5, 5, 30)) }] },
      { id: 'btn1', treatmentId: 'hollow', outer: { id: 'btn1O', segments: seg('b1', square(10, 10, 4)) }, holes: [] },
      { id: 'btn2', treatmentId: 'hollow', outer: { id: 'btn2O', segments: seg('b2', square(20, 10, 4)) }, holes: [] },
      { id: 'cross', glyphId: 'g1', treatmentId: 'primary', outer: { id: 'crossO', segments: seg('cx', square(30, 10, 2)) }, holes: [] },
    ],
  };
  const tree = buildReliefTree(art);

  it('keys every level by persistent ID, down to directed segments', () => {
    expect(tree.children.map((e) => e.key)).toEqual(['body', 'btn1', 'btn2', 'cross']);
    expect(tree.children[0]!.children.map((c) => c.key)).toEqual(['bodyO', 'bodyH']);
    expect(tree.children[0]!.children[1]!.children.map((g) => g.key)).toEqual(['bh0', 'bh1', 'bh2', 'bh3']);
    expect(tree.children[0]!.areaMm2).toBeCloseTo(700, 9);
    expect(tree.children[3]!.glyphId).toBe('g1');
    expect(tree.children.every((e) => e.identity === 'persistent')).toBe(true);
  });

  it('selects by shared treatment and assigns treatments without mutating the input', () => {
    expect(selectSameTreatment(tree, 'btn1').keys).toEqual(['btn1', 'btn2']);
    const next = assignTreatment(art, ['cross', 'bo1'], 'hollow');
    expect(next.entities[3]!.treatmentId).toBe('hollow');
    expect(next.entities[0]!.outer.segments[1]!.treatmentId).toBe('hollow');
    expect(art.entities[3]!.treatmentId).toBe('primary');
    const segTree = buildReliefTree(next);
    expect(segTree.children[0]!.children[0]!.children[1]!.treatmentId).toBe('hollow');
    // Assigning the entity's own treatment back to a segment removes the override.
    expect(assignTreatment(next, ['bo1'], 'primary').entities[0]!.outer.segments[1]).not.toHaveProperty('treatmentId');
    expect(() => assignTreatment(art, ['cross'], 'missing')).toThrow(/treatment/);
  });

  it('commits through the shared revisioned command and refuses stale drafts', () => {
    const store = new DocumentStore(createProject());
    const base = { projectId: store.project.id, revision: store.revision };
    expect(commitRelief(store, base, art).issues).toEqual([]);
    expect(store.project.relief).toEqual(art);
    expect(commitRelief(store, base, assignTreatment(art, ['cross'], 'hollow')).issues[0]?.code).toBe('stale');
    expect(store.project.relief).toEqual(art);
  });
});
