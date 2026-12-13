/** Artwork tree and selection model: legacy ordinal stamps and the schema 12 relief draft. */
import { describe, expect, it } from 'vitest';
import { intersection, offset, type Region } from '@charm-studio/contours';
import { createProject, defaultStampSettings, DocumentStore, validateRelief, type ProfileRegion, type ReliefArtwork as Art, type StampNode } from '@charm-studio/document';
import { assignTreatment, fillHoles, mergeEntities, buildReliefTree, commitRelief, RELIEF_ROOT, selectGlyph, selectSameColour, selectSameLabel, selectSameTreatment, setExcluded, setLocked, buildArtworkTree, emptySelection, extendTo, featureKey, flatten, outlineKey, prune, selectAllOfKind, selectionCommands, selectOnly, selectSimilarSize, selectTooThin, reinforceEntities, assignTransferFill, reliefClearanceMm, toggle, prepareOutlines } from './artworkTree';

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
  const st = stamp(detail);
  const tree = buildArtworkTree(st);
  const fk = (i: number) => featureKey(st, i);

  it('builds stamp → features → outer and inner outlines with areas', () => {
    expect(tree.children.map((f) => f.key)).toEqual([0, 1, 2, 3].map((i) => fk(i)));
    const frame = tree.children[0]!;
    expect(frame.areaMm2).toBeCloseTo(1600 - 900, 9);
    expect(frame.children.map((c) => [c.kind, c.key])).toEqual([['outerOutline', outlineKey(st, 0, -1)], ['innerOutline', outlineKey(st, 0, 0)]]);
    expect(frame.children[1]!.areaMm2).toBeCloseTo(900, 9);
    expect(tree.bounds).toEqual({ min: [0, 0], max: [71.2, 40] });
    expect(flatten(tree)).toHaveLength(1 + 4 + 5);
  });

  it('toggles, range-extends within one kind and selects all of a kind', () => {
    let sel = selectOnly(fk(1));
    sel = toggle(sel, fk(3));
    expect(sel.keys).toEqual([fk(1), fk(3)]);
    expect(toggle(sel, fk(3)).keys).toEqual([fk(1)]);
    const range = extendTo(tree, selectOnly(fk(0)), fk(2));
    expect(range.keys).toEqual([0, 1, 2].map((i) => fk(i))); // outlines in between are skipped
    expect(extendTo(tree, emptySelection, fk(2)).keys).toEqual([fk(2)]);
    expect(selectAllOfKind(tree, 'innerOutline').keys).toEqual([outlineKey(st, 0, 0)]);
  });

  it('selects similar-sized features only', () => {
    expect(selectSimilarSize(tree, fk(1), 0.25).keys).toEqual([fk(1), fk(2)]);
    expect(selectSimilarSize(tree, fk(1), 0.1).keys).toEqual([fk(1)]);
  });

  it('prunes keys that disappear after a document change', () => {
    const sel = { keys: [fk(3), fk(1)], anchor: fk(3) };
    const smaller = buildArtworkTree(stamp(detail.slice(0, 2)));
    expect(prune(smaller, sel)).toEqual({ keys: [fk(1)], anchor: fk(1) });
    const same = { keys: [fk(1)], anchor: fk(1) };
    expect(prune(smaller, same)).toBe(same);
  });

  it('keeps an ordinal selection after a move but drops it when the region at that ordinal is replaced', () => {
    const sel = selectOnly(fk(1));
    const moved = stamp(detail.map((g, i) => (i === 1 ? { outer: square(52.5, 3, 6), holes: [] } : g)));
    expect(prune(buildArtworkTree(moved), sel)).toBe(sel);
    const swapped = stamp([detail[0]!, detail[2]!, detail[1]!, detail[3]!]); // re-trace reordered the buttons
    expect(prune(buildArtworkTree(swapped), sel).keys).toEqual([]);
  });

  it('offers only existing commands, with reasons when unavailable', () => {
    expect(selectionCommands(tree, emptySelection, false)).toEqual([]);
    expect(selectionCommands(tree, selectOnly(fk(1)), false)[0]!.enabled).toBe(true);
    expect(selectionCommands(tree, selectOnly(fk(1)), true)[0]!.reason).toMatch(/locked/);
    expect(selectionCommands(tree, selectAllOfKind(tree, 'feature'), false)[0]!.enabled).toBe(false);
    expect(selectionCommands(tree, selectOnly(outlineKey(st, 0, 0)), false)[0]!.enabled).toBe(false);
    const tst = stamp(detail, true), text = buildArtworkTree(tst);
    expect(text.children[0]!.label).toBe('Text outline 1');
    expect(selectionCommands(text, selectOnly(featureKey(tst, 0)), false)[0]!.reason).toMatch(/text/);
    expect(selectionCommands(tree, selectOnly(tree.key), false)).toEqual([]);
  });
});

describe('relief tree (schema 12 contract)', () => {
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
      { id: 'btn1', treatmentId: 'hollow', source: { origin: 'trace', colour: '#C04040', label: 'button' }, outer: { id: 'btn1O', segments: seg('b1', square(10, 10, 4)) }, holes: [] },
      { id: 'btn2', treatmentId: 'hollow', source: { origin: 'ai', colour: '#c04040', label: 'button', confidence: 0.7 }, outer: { id: 'btn2O', segments: seg('b2', square(20, 10, 4)) }, holes: [] },
      { id: 'cross', glyphId: 'g1', treatmentId: 'primary', outer: { id: 'crossO', segments: seg('cx', square(30, 10, 2)) }, holes: [] },
      { id: 'dot', glyphId: 'g1', treatmentId: 'primary', outer: { id: 'dotO', segments: seg('dt', square(30, 14, 1)) }, holes: [] },
    ],
  };
  const tree = buildReliefTree(art);

  it('keys every level by persistent ID, down to directed segments', () => {
    expect(tree.key).toBe(RELIEF_ROOT);
    expect(tree.children.map((e) => e.key)).toEqual(['body', 'btn1', 'btn2', 'cross', 'dot']);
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

  it('selects by colour (case-insensitive), label and whole glyph occurrence', () => {
    expect(selectSameColour(tree, 'btn1').keys).toEqual(['btn1', 'btn2']);
    expect(selectSameLabel(tree, 'btn2').keys).toEqual(['btn1', 'btn2']);
    expect(selectSameColour(tree, 'body').keys).toEqual([]);
    expect(selectGlyph(tree, 'dt0').keys).toEqual(['cross', 'dot']);
    expect(selectGlyph(tree, 'missing').keys).toEqual([]);
  });

  it('keeps similar-size selection to the same colour and included state', () => {
    const t = buildReliefTree(setExcluded(art, ['btn2'], true));
    expect(selectSimilarSize(t, 'btn1').keys).toEqual(['btn1']); // btn2 is the same size but excluded
    const other = structuredClone(art);
    other.entities[2]!.source = { origin: 'trace', colour: '#00ff00' };
    expect(selectSimilarSize(buildReliefTree(other), 'btn1').keys).toEqual(['btn1']);
    expect(selectSimilarSize(tree, 'btn1').keys).toEqual(['btn1', 'btn2']);
  });

  it('refuses empty, unknown and locked selections before any history entry', () => {
    expect(() => assignTreatment(art, [], 'hollow')).toThrow(/Select/);
    expect(() => assignTreatment(art, ['gone'], 'hollow')).toThrow(/no longer matches/);
    const locked = setLocked(art, ['btn1'], true);
    expect(() => assignTreatment(locked, ['b10'], 'primary')).toThrow(/locked/);
    expect(() => setExcluded(locked, ['btn1'], true)).toThrow(/locked/);
    expect(() => setExcluded(art, ['bodyO'], true)).toThrow(/whole features/);
    const cmds = selectionCommands(buildReliefTree(locked), selectOnly('btn1'), false);
    expect(cmds.find((c) => c.id === 'assignTreatment')!.enabled).toBe(false);
    expect(cmds.find((c) => c.id === 'unlock')!.enabled).toBe(true);
    expect(cmds.some((c) => c.id === 'moveStampRegion')).toBe(false); // relief features have no regionIndex
    const seg = selectionCommands(tree, selectOnly('bo1'), false).find((c) => c.id === 'assignTreatment')!;
    expect(seg).toMatchObject({ enabled: false, reason: expect.stringMatching(/not built/) });
    const store = new DocumentStore(createProject());
    expect(commitRelief(store, { projectId: store.project.id, revision: 0 }, art).issues).toEqual([]);
    const r = store.revision;
    expect(commitRelief(store, { projectId: store.project.id, revision: r }, structuredClone(art)).issues[0]?.message).toMatch(/Nothing changed/);
    expect(store.revision).toBe(r);
  });

  it('excludes and restores whole features, keeping them in the draft', () => {
    const ex = setExcluded(art, ['dot'], true);
    expect(ex.entities).toHaveLength(5);
    const t = buildReliefTree(ex);
    expect(t.children[4]!.excluded).toBe(true);
    expect(t.areaMm2).toBeCloseTo(tree.areaMm2 - 1, 9);
    expect(setExcluded(ex, ['dot'], false).entities[4]).not.toHaveProperty('excluded');
    const cmds = selectionCommands(t, selectOnly('dot'), false);
    expect(cmds.find((c) => c.id === 'restore')!.enabled).toBe(true);
    expect(cmds.find((c) => c.id === 'exclude')!.enabled).toBe(false);
  });

  it('fills selected holes or all holes of selected features, refusing outer outlines and segments', () => {
    expect(fillHoles(art, ['body']).entities[0]!.holes).toEqual([]);
    expect(fillHoles(art, ['bodyH']).entities[0]!.holes).toEqual([]);
    expect(art.entities[0]!.holes).toHaveLength(1);
    expect(() => fillHoles(art, ['bodyO'])).toThrow(/outer outline/);
    expect(() => fillHoles(art, ['bh0'])).toThrow(/inner outlines/);
    expect(() => fillHoles(art, ['btn1'])).toThrow(/no holes/);
    expect(() => fillHoles(setLocked(art, ['body'], true), ['body'])).toThrow(/locked/);
    const cmd = (k: string) => selectionCommands(tree, selectOnly(k), false).find((c) => c.id === 'fillHoles')!;
    expect(cmd('body').enabled).toBe(true);
    expect(cmd('bodyH').enabled).toBe(true);
    expect(cmd('btn1').enabled).toBe(false);
  });

  it('merges pieces split by thin gaps into one feature, keeping the first identity', () => {
    // Two bands of a horn separated by a 0.4 mm stripe, plus an unrelated far feature.
    const band = (id: string, y: number) => ({ id, treatmentId: 'hollow', source: { origin: 'trace' as const, colour: '#aa5c2a' },
      outer: { id: id + 'O', segments: seg(id, [[0, y], [6, y], [6, y + 3], [0, y + 3]]) }, holes: [] });
    const horn: Art = { ...art, entities: [band('h1', 0), band('h2', 3.4), ...art.entities] };
    const m = mergeEntities(horn, ['h1', 'h2'], 0.6);
    expect(m.entities.map((e) => e.id)).toEqual(['h1', 'body', 'btn1', 'btn2', 'cross', 'dot']);
    const t = buildReliefTree(m);
    expect(t.children[0]!.areaMm2).toBeCloseTo(6 * 6.4, 1); // the stripe gap is filled
    expect(t.children[0]!.source?.colour).toBe('#aa5c2a');
    expect(m.entities[0]!.outer.id).not.toBe('h1O');
    expect(validateRelief(m)).toEqual([]);
    expect(() => mergeEntities(horn, ['h1', 'h2'], 0.2)).toThrow(/2 separate pieces/);
    expect(() => mergeEntities(horn, ['h1'], 0.6)).toThrow(/two or more/);
    expect(() => mergeEntities(horn, ['h1', 'h1O'], 0.6)).toThrow(/whole features/);
    expect(selectionCommands(buildReliefTree(horn), { keys: ['h1', 'h2'], anchor: 'h1' }, false).find((c) => c.id === 'merge')!.enabled).toBe(true);
  });

  it('merges by the chosen feature whatever the selection order, and refuses mixed states', () => {
    const band = (id: string, y: number, label: string) => ({ id, treatmentId: 'hollow', source: { origin: 'trace' as const, colour: '#aa5c2a', label },
      outer: { id: id + 'O', segments: seg(id, [[0, y], [6, y], [6, y + 3], [0, y + 3]]) }, holes: [] });
    const horn: Art = { ...art, entities: [band('h1', 0, 'tip'), band('h2', 3.4, 'base'), ...art.entities] };
    for (const keys of [['h1', 'h2'], ['h2', 'h1']]) {
      const m = mergeEntities(horn, keys, 0.6, 'h2');
      expect(m.entities.map((e) => e.id)).toEqual(['h2', 'body', 'btn1', 'btn2', 'cross', 'dot']);
      expect(m.entities[0]!.source).toEqual({ origin: 'trace', colour: '#aa5c2a', label: 'base' });
    }
    expect(() => mergeEntities(horn, ['h1', 'h2'], 0.6, 'body')).toThrow(/Choose which selected feature/);
    expect(() => mergeEntities(assignTreatment(horn, ['h2'], 'primary'), ['h1', 'h2'], 0.6)).toThrow(/different treatments/);
    expect(() => mergeEntities(setExcluded(horn, ['h2'], true), ['h1', 'h2'], 0.6)).toThrow(/excluded/);
    expect(() => mergeEntities(setLocked(horn, ['h2'], true), ['h1', 'h2'], 0.6)).toThrow(/locked/);
    const glyphs: Art = { ...horn, entities: horn.entities.map((e, i) => (i < 2 ? { ...e, glyphId: `g${i}` } : e)) };
    expect(() => mergeEntities(glyphs, ['h1', 'h2'], 0.6)).toThrow(/different letters/);
    const override: Art = structuredClone(horn);
    override.entities[1]!.outer.segments[0]!.treatmentId = 'primary';
    expect(() => mergeEntities(override, ['h1', 'h2'], 0.6)).toThrow(/per-segment treatments/);
    expect(() => prepareOutlines(override, ['h2'], { cleanMm: 0.05, gapMm: 0.75, simplifyMm: 0.02 })).toThrow(/per-segment treatments/);
    // One undo restores both pieces exactly.
    const store = new DocumentStore(createProject());
    expect(commitRelief(store, { projectId: store.project.id, revision: 0 }, horn).issues).toEqual([]);
    expect(commitRelief(store, { projectId: store.project.id, revision: store.revision }, mergeEntities(horn, ['h2', 'h1'], 0.6, 'h1')).issues).toEqual([]);
    expect(store.project.relief!.entities.map((e) => e.id)).toEqual(['h1', 'body', 'btn1', 'btn2', 'cross', 'dot']);
    store.undo();
    expect(store.project.relief).toEqual(horn);
  });

  it('cleans tracing artefacts and closes narrow slits as one reported edit, splitting pieces explicitly', () => {
    // A 10 mm block with a 0.3 mm slit cut in from the top and a 0.04 mm tracing hair on the right,
    // plus two 4 mm squares joined only by a 0.06 mm hairline bridge (non-benchmark shapes).
    const slit: [number, number][] = [[0, 0], [10, 0], [10, 4], [10.8, 4.02], [10, 4.04], [10, 10], [5.15, 10], [5.15, 4], [4.85, 4], [4.85, 10], [0, 10]];
    const pair: [number, number][] = [[20, 0], [24, 0], [24, 1.97], [26, 1.97], [26, 0], [30, 0], [30, 4], [26, 4], [26, 2.03], [24, 2.03], [24, 4], [20, 4]];
    const one = (id: string, pts: [number, number][]) => ({ id, treatmentId: 'primary', source: { origin: 'trace' as const, colour: '#334455', label: id },
      outer: { id: id + 'O', segments: seg(id, pts) }, holes: [] });
    const a: Art = { ...art, entities: [one('blk', slit), one('pair', pair), ...art.entities] };
    const r = prepareOutlines(a, ['blk', 'pair'], { cleanMm: 0.05, gapMm: 0.75, simplifyMm: 0.02 });
    const t = buildReliefTree(r.artwork);
    expect(t.children[0]!.key).toBe('blk');
    expect(t.children[0]!.areaMm2).toBeCloseTo(100, 0); // slit (1.8 mm²) closed, hair removed
    const xs = r.artwork.entities[0]!.outer.segments.map((g) => g.start[0]);
    expect(Math.max(...xs)).toBeLessThan(10.01);
    expect(r.split).toEqual(['pair']);
    expect(r.changes.map((c) => c.id)).toEqual(['blk', 'pair']);
    const blk = r.changes[0]!;
    expect(blk.addedMm2).toBeCloseTo(1.8, 1); // the slit
    expect(blk.removedMm2).toBeGreaterThan(0); // the hair
    expect(blk.spots.length).toBeGreaterThanOrEqual(2);
    expect(r.changes[1]!.pieces).toEqual(r.artwork.entities.filter((e) => e.source?.label === 'pair').map((e) => e.id));
    expect(r.options).toEqual({ cleanMm: 0.05, gapMm: 0.75, simplifyMm: 0.02 });
    const pieces = r.artwork.entities.filter((e) => e.source?.label === 'pair');
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.id).toBe('pair');
    expect(pieces[1]!.id).not.toBe('pair');
    expect(pieces.every((e) => e.treatmentId === 'primary')).toBe(true);
    expect(pieces.map((e) => e.source)).toEqual([a.entities[1]!.source, a.entities[1]!.source]);
    expect(pieces.every((e) => e.excluded === undefined && e.locked === undefined && e.glyphId === undefined)).toBe(true);
    expect(r.changedMm2).toBeGreaterThan(1.6);
    expect(r.changedMm2).toBeLessThan(2.5);
    // Unselected features are untouched, and the input is not mutated.
    expect(r.artwork.entities.slice(-art.entities.length)).toEqual(art.entities);
    expect(a.entities[0]!.outer.segments).toHaveLength(slit.length);
    expect(validateRelief(r.artwork)).toEqual([]);
    expect(() => prepareOutlines(a, ['blkO'], { cleanMm: 0.05, gapMm: 0.75, simplifyMm: 0.02 })).toThrow(/whole features/);
    expect(() => prepareOutlines(setLocked(a, ['blk'], true), ['blk'], { cleanMm: 0.05, gapMm: 0.75, simplifyMm: 0.02 })).toThrow(/locked/);
    expect(() => prepareOutlines(a, ['blk'], { cleanMm: 1, gapMm: 0.75, simplifyMm: 0.02 })).toThrow(/out of range/);
    expect(selectionCommands(buildReliefTree(a), selectOnly('blk'), false).find((c) => c.id === 'prepare')!.enabled).toBe(true);
  });

  it('commits explicit base fields only, so extra properties cannot replace op or artwork', () => {
    const store = new DocumentStore(createProject());
    const base = { projectId: store.project.id, revision: 0, op: 'clear', artwork: null } as unknown as { projectId: string; revision: number };
    expect(commitRelief(store, base, art).issues).toEqual([]);
    expect(store.project.relief).toEqual(art);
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

describe('manufacturing warnings', () => {
  it('selects included features that are thinner than the minimum crown everywhere', () => {
    const sq = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    const entity = (id: string, ring: [number, number][], excluded = false) => ({ id, treatmentId: 't1', ...(excluded ? { excluded } : {}),
      outer: { id: `${id}c`, segments: ring.map((start, i) => ({ id: `${id}s${i}`, start })) }, holes: [] });
    const artwork = { version: 1 as const, treatments: [{ id: 't1', mode: 'raised' as const, heightMm: 3, draftDeg: 5, crownMm: 0.5 }],
      entities: [entity('wide', sq(0, 0, 4, 1)), entity('hair', sq(0, 3, 6, 0.1)), entity('gone', sq(0, 5, 6, 0.1), true), entity('edge', sq(0, 7, 3, 0.52))] };
    expect(selectTooThin(artwork, 0.5).keys).toEqual(['hair']);
    expect(selectTooThin(artwork, 0.6).keys).toEqual(['hair', 'edge']);
    expect(() => selectTooThin(artwork, 0)).toThrow(/positive/);
  });
});

describe('thin-only reinforcement', () => {
  const sq = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const entity = (id: string, ring: [number, number][], locked = false) => ({ id, treatmentId: 't1', ...(locked ? { locked } : {}),
    source: { origin: 'trace' as const, colour: '#123456' },
    outer: { id: `${id}c`, segments: ring.map((start, i) => ({ id: `${id}s${i}`, start })) }, holes: [] });
  const art = (...entities: ReturnType<typeof entity>[]) => ({ version: 1 as const, treatments: [{ id: 't1', mode: 'raised' as const, heightMm: 3, draftDeg: 5, crownMm: 0.5 }], entities });
  const region = (e: { outer: { segments: { start: [number, number] }[] } }): Region => ({ outer: e.outer.segments.map((s) => s.start), holes: [] });
  const o = { minWidthMm: 0.5, minGapMm: 0.6, stepMm: 0.1 };

  it('widens a hairline to the minimum crown, keeps the original and the identity', () => {
    const a = art(entity('hair', sq(0, 0, 6, 0.2)), entity('block', sq(0, 3, 4, 2)));
    const r = reinforceEntities(a, ['hair'], o);
    const hair = r.artwork.entities.find((e) => e.id === 'hair')!;
    expect(validateRelief(r.artwork)).toEqual([]);
    expect(offset([region(hair)], -0.249).length).toBe(1); // now at least 0.5 mm wide somewhere along its length
    expect(intersection([region(a.entities[0]!)], [region(hair)]).length).toBe(1); // original kept
    expect(hair).toMatchObject({ id: 'hair', treatmentId: 't1', source: { colour: '#123456' } });
    expect(hair.outer.id).not.toBe('hairc');
    expect(r.artwork.entities.find((e) => e.id === 'block')).toEqual(a.entities[1]); // unselected untouched
    expect(r.addedAreaMm2).toBeGreaterThan(1);
  });

  it('keeps the spacing to unselected features', () => {
    const a = art(entity('hair', sq(0, 0, 6, 0.2)), entity('near', sq(0, 0.95, 6, 2)));
    const r = reinforceEntities(a, ['hair'], o);
    const hair = region(r.artwork.entities.find((e) => e.id === 'hair')!);
    expect(intersection(offset([hair], 0.29), offset([region(a.entities[1]!)], 0.29)).length).toBe(0);
  });

  it('refuses locked features and partial selections', () => {
    const a = art(entity('hair', sq(0, 0, 6, 0.2), true));
    expect(() => reinforceEntities(a, ['hair'], o)).toThrow(/locked/);
    const b = art(entity('hair', sq(0, 0, 6, 0.2)));
    expect(() => reinforceEntities(b, ['hairc'], o)).toThrow(/whole features/);
  });
});

describe('transfer fills', () => {
  const sq = (x: number, y: number): [number, number][] => [[x, y], [x + 2, y], [x + 2, y + 2], [x, y + 2]];
  const entity = (id: string, x: number, colour: string, locked = false) => ({ id, treatmentId: 'raised', ...(locked ? { locked } : {}),
    source: { origin: 'trace' as const, colour }, outer: { id: `${id}c`, segments: sq(x, 0).map((start, i) => ({ id: `${id}s${i}`, start })) }, holes: [] });
  const art = (...entities: ReturnType<typeof entity>[]) => ({ version: 1 as const, entities, treatments: [
    { id: 'raised', mode: 'raised' as const, heightMm: 4, draftDeg: 5, crownMm: 0.5 },
    { id: 'tan', mode: 'hollow' as const, heightMm: 2, draftDeg: 5, crownMm: 0.5, transfer: { floorMm: 0 as const, fillThicknessMm: 2, colour: '#f7d6b2' } }] });

  it('creates a fill for a new colour and reuses an existing one', () => {
    const a = art(entity('eye', 0, '#3f1c02'), entity('nose', 4, '#fc9c91'), entity('button', 8, '#F7D6B2'));
    const r = assignTransferFill(a, ['eye'], '#3F1C02');
    expect(validateRelief(r.artwork)).toEqual([]);
    const t = r.artwork.treatments.find((x) => x.id === r.treatmentId)!;
    expect(t).toMatchObject({ mode: 'hollow', transfer: { floorMm: 0, colour: '#3f1c02' } });
    expect(r.artwork.entities.find((e) => e.id === 'eye')!.treatmentId).toBe(t.id);
    expect(r.artwork.entities.find((e) => e.id === 'nose')!.treatmentId).toBe('raised');
    const again = assignTransferFill(r.artwork, ['button'], '#f7d6b2');
    expect(again.treatmentId).toBe('tan');
    expect(again.artwork.treatments).toHaveLength(3);
  });

  it('refuses locked features, partial selections and bad colours', () => {
    const a = art(entity('eye', 0, '#3f1c02', true), entity('nose', 4, '#fc9c91'));
    expect(() => assignTransferFill(a, ['eye'], '#000000')).toThrow(/locked/);
    expect(() => assignTransferFill(a, ['nosec'], '#000000')).toThrow(/whole features/);
    expect(() => assignTransferFill(a, ['nose'], 'pink')).toThrow(/colour/);
  });
});

describe('relief clearance', () => {
  it('is both drafted root offsets plus the root gap, never below the minimum gap', () => {
    const e = (id: string, treatmentId: string, excluded = false) => ({ id, treatmentId, ...(excluded ? { excluded } : {}), outer: { id: `${id}c`, segments: [] }, holes: [] });
    const a = { version: 1 as const, treatments: [
      { id: 'tall', mode: 'raised' as const, heightMm: 4, draftDeg: 5, crownMm: 0.5 },
      { id: 'low', mode: 'hollow' as const, heightMm: 2, draftDeg: 5, crownMm: 0.5 }], entities: [e('a', 'low'), e('b', 'tall', true)] };
    const flare = (h: number) => h * Math.tan((5 * Math.PI) / 180);
    expect(reliefClearanceMm(a, 0.1)).toBeCloseTo(2 * flare(2) + 0.05, 3); // the excluded tall feature does not count
    expect(reliefClearanceMm({ ...a, entities: [e('a', 'low'), e('b', 'tall')] }, 0.1)).toBeCloseTo(2 * flare(4) + 0.05, 3); // 0.75 mm
    expect(reliefClearanceMm(a, 0.6)).toBe(0.6);
  });
});
