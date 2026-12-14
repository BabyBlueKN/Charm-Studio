import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { bounds, regionArea, type Region } from '@charm-studio/contours';
import { validateRelief, type ReliefArtwork } from '@charm-studio/document';
import { defaultTextStyle, loadFont, textArtwork, type TextSettings } from '@charm-studio/typography';
import { additionWarnings, addShape, addText, deleteEntities, draftCentre, glyphGroups, placed, replaceTextRun, textRun, transformEntities } from './compose';
import { buildReliefTree, commitRelief, convertTextToOutlines, fillHoles, flatten, prepareOutlines, selectGlyph, setLocked } from './artworkTree';
import { DocumentStore, createProject, parseProject, serializeProject, type TextSpec } from '@charm-studio/document';

const require = createRequire(import.meta.url);
const dejavu = loadFont(new Uint8Array(readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'))));
const settings = (content: string, o: Partial<TextSettings> = {}): TextSettings => ({ ...defaultTextStyle(), content, thicken: { enabled: false, minStrokeMm: 0.5, minGapMm: 0.6 }, ...o });
const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const seg = (id: string, pts: [number, number][]) => pts.map((start, i) => ({ id: `${id}${i}`, start }));
// A traced-like draft: one 40 mm frame (arbitrary, not benchmark data).
const draft: ReliefArtwork = {
  version: 1,
  treatments: [{ id: 'primary', mode: 'raised', heightMm: 4, crownMm: 0.5, draftDeg: 5 }],
  entities: [{ id: 'frame', treatmentId: 'primary', source: { origin: 'trace', colour: '#556677' }, outer: { id: 'fO', segments: seg('f', sq(-20, -20, 40)) }, holes: [{ id: 'fH', segments: seg('h', sq(-18, -18, 36).reverse()) }] }],
};
const regionOf = (e: ReliefArtwork['entities'][number]): Region => ({ outer: e.outer.segments.map((s) => s.start), holes: e.holes.map((h) => h.segments.map((s) => s.start)) });

describe('composition', () => {
  it('groups text regions by letter: i keeps its dot, ế its marks; joined letters share one group', () => {
    const t = textArtwork(dejavu, settings('Hiế'), { check: false });
    const g = glyphGroups(t.regions, t.clusters);
    expect(g.map((x) => x.text)).toEqual(['H', 'i', 'ế']);
    expect(g[1]!.regions.length).toBe(2);
    expect(g[2]!.regions.length).toBeGreaterThanOrEqual(3);
    // Bold enough to fuse the letters: one group carrying all three.
    const fused = textArtwork(dejavu, settings('Hiế', { boldMm: 1.2, letterSpacingMm: -1 }), { check: false });
    const f = glyphGroups(fused.regions, fused.clusters);
    expect(f.some((x) => x.text.length > 1)).toBe(true);
    expect(f.flatMap((x) => x.regions).sort((a, b) => a - b)).toEqual(fused.regions.map((_, i) => i));
  });

  it('adds Vietnamese text as letter entities centred where asked, selectable per glyph, as a valid draft', () => {
    const t = textArtwork(dejavu, settings('Bé Na', { capHeightMm: 6 }), { check: false });
    const { artwork, ids } = addText(draft, t, { centre: [3, -7], rotateDeg: 0 }, 'primary');
    expect(validateRelief(artwork)).toEqual([]);
    const added = artwork.entities.filter((e) => ids.includes(e.id));
    expect(added.length).toBe(t.regions.length);
    expect(added.every((e) => e.source?.origin === 'text')).toBe(true);
    expect([...new Set(added.map((e) => e.source?.label))]).toEqual(['B', 'é', 'N', 'a']);
    const b = bounds(added.map(regionOf))!;
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(3, 6);
    expect((b.min[1] + b.max[1]) / 2).toBeCloseTo(-7, 6);
    expect(b.max[0] - b.min[0]).toBeCloseTo(t.widthMm, 6); // not resized
    // Whole glyph selects the é and its accent together, and nothing else.
    const tree = buildReliefTree(artwork);
    const e = added.filter((x) => x.source?.label === 'é');
    expect(e.length).toBe(2);
    expect([...selectGlyph(tree, e[0]!.id).keys].sort()).toEqual(e.map((x) => x.id).sort());
    // The approved artwork is untouched.
    expect(artwork.entities[0]).toEqual(draft.entities[0]);
    expect(() => addText(draft, t, { centre: [0, 0], rotateDeg: 0 }, 'missing')).toThrow(/treatment/);
    expect(flatten(tree).filter((n) => n.kind === 'feature').length).toBe(1 + added.length);
  });

  it('adds filled and outlined shapes, keeps area exact, rotates about the centre', () => {
    const filled = addShape(draft, { shape: 'square', label: 'Square', widthMm: 10, heightMm: 10, strokeMm: 0 }, { centre: [0, 0], rotateDeg: 45 }, 'primary');
    const f = filled.artwork.entities.find((e) => e.id === filled.ids[0])!;
    expect(regionArea(regionOf(f))).toBeCloseTo(100, 3);
    expect(bounds([regionOf(f)])!.max[0]).toBeCloseTo(Math.SQRT2 * 5, 3);
    const ring = addShape(draft, { shape: 'circle', label: 'Ring', widthMm: 12, heightMm: 12, strokeMm: 1 }, draftCentreAt(), 'primary');
    const r = ring.artwork.entities.find((e) => e.id === ring.ids[0])!;
    expect(r.holes.length).toBe(1);
    expect(regionArea(regionOf(r))).toBeCloseTo(Math.PI * (36 - 25), 0);
    expect(validateRelief(ring.artwork)).toEqual([]);
    expect(() => addShape(draft, { shape: 'circle', label: 'x', widthMm: 4, heightMm: 4, strokeMm: 2 }, draftCentreAt(), 'primary')).toThrow(/filled/);
  });

  it('warns before adding: overlap, strokes below the crown, gaps below the drafted clearance', () => {
    const w = (rs: Region[]) => additionWarnings(draft, rs, 'primary', 0.5, 0.6);
    const square = (x: number, y: number, s: number): Region => ({ outer: sq(x, y, s), holes: [] });
    expect(w([square(-5, -5, 4)])).toEqual([]);
    expect(w([square(-19.5, 0, 3)]).join(' ')).toMatch(/Overlaps existing artwork by 4.5 mm²/);
    expect(w([square(-17.6, 0, 3)]).join(' ')).toMatch(/1 piece is closer to existing artwork than the 0.75 mm/); // 0.4 mm from the frame
    // A point coming within 0.5 mm counts too (a tip towards a line).
    expect(w([{ outer: [[-17.5, 0], [-10, -3], [-10, 3]], holes: [] }]).join(' ')).toMatch(/closer to existing artwork/);
    expect(w([square(-5, -5, 3), square(-1.6, -5, 3)]).join(' ')).toMatch(/2 pieces are closer to each other than the 0.75 mm/);
    expect(w([{ outer: sq(-5, -5, 4), holes: [sq(-4.7, -4.7, 3.4).reverse()] }]).join(' ')).toMatch(/thinner than the 0.5 mm minimum crown/);
    // Text, measured against the unmodified kernel (scratch probe, DejaVu, 4 mm relief at 5°): the é
    // accent is rejected for root clearance at 7 mm and builds at 10 mm; N's corners always build.
    const at = { centre: [0, 0] as [number, number], rotateDeg: 0 };
    const text = (t: string, cap: number) => w(placed(textArtwork(dejavu, settings(t, { capHeightMm: cap, letterSpacingMm: 0.8 }), { check: false }).regions, at));
    expect(text('é', 7).join(' ')).toMatch(/2 pieces are closer to each other than the 0.75 mm/);
    expect(text('é', 10)).toEqual([]);
    expect(text('N', 5)).toEqual([]);
    expect(text('He', 5).join(' ')).toMatch(/1 stroke is thinner than the 0.5 mm minimum crown/); // the tail of the e
    expect(text('Bé', 10)).toEqual([]);
  });

  it('moves, rotates and scales whole unlocked features about their common centre, keeping IDs', () => {
    const { artwork, ids } = addShape(draft, { shape: 'square', label: 'S', widthMm: 4, heightMm: 4, strokeMm: 0 }, { centre: [10, 0], rotateDeg: 0 }, 'primary');
    const m = transformEntities(artwork, ids, { dxMm: -5, dyMm: 2, rotateDeg: 90, scale: 1.5 });
    const e = m.entities.find((x) => x.id === ids[0])!;
    const b = bounds([regionOf(e)])!;
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(5, 6);
    expect((b.min[1] + b.max[1]) / 2).toBeCloseTo(2, 6);
    expect(b.max[0] - b.min[0]).toBeCloseTo(6, 6);
    expect(e.outer.id).toBe(artwork.entities.find((x) => x.id === ids[0])!.outer.id);
    expect(m.entities[0]).toEqual(draft.entities[0]);
    expect(() => transformEntities(setLocked(artwork, ids, true), ids, { dxMm: 1, dyMm: 0, rotateDeg: 0, scale: 1 })).toThrow(/locked/);
    expect(() => transformEntities(artwork, ['fO'], { dxMm: 1, dyMm: 0, rotateDeg: 0, scale: 1 })).toThrow(/whole features/);
    expect(() => transformEntities(artwork, ids, { dxMm: 0, dyMm: 0, rotateDeg: 0, scale: 0 })).toThrow(/Scale/);
    const d = deleteEntities(artwork, ids);
    expect(d.entities.map((x) => x.id)).toEqual(['frame']);
    expect(() => deleteEntities(setLocked(artwork, ids, true), ids)).toThrow(/locked/);
  });

  it('stores editable text runs, edits them at their place, keeps them through whole-run transforms, and converts on request', () => {
    const spec = (content: string): TextSpec => ({ ...settings(content, { capHeightMm: 6 }), fontId: 'dejavu', fontName: 'DejaVu Sans' });
    const shapes = (content: string) => textArtwork(dejavu, spec(content), { check: false });
    const added = addText(draft, shapes('Bé'), { centre: [2, -5], rotateDeg: 30 }, 'primary', spec('Bé'));
    expect(validateRelief(added.artwork)).toEqual([]);
    const run = added.artwork.entities.filter((e) => added.ids.includes(e.id));
    const meta = run[0]!.text!;
    expect(run.every((e) => JSON.stringify(e.text) === JSON.stringify(meta))).toBe(true);
    expect(meta).toMatchObject({ version: 1, rotationDeg: 30, scale: 1, spec: { content: 'Bé' } });
    expect(new Set(run.map((e) => e.glyphId)).has(meta.runId)).toBe(false);
    // Same placement as before runs were stored: layout box centred at the point, rotated about it.
    const b = bounds(run.map(regionOf))!, ref = bounds(placed(shapes('Bé').regions, { centre: [2, -5], rotateDeg: 30 }))!;
    for (const k of [0, 1] as const) { expect(b.min[k]).toBeCloseTo(ref.min[k], 6); expect(b.max[k]).toBeCloseTo(ref.max[k], 6); }
    // Survives a revisioned commit, save and reload.
    const store = new DocumentStore(createProject());
    expect(commitRelief(store, { projectId: store.project.id, revision: store.revision }, added.artwork).issues).toEqual([]);
    expect(parseProject(serializeProject(store.project)).relief).toEqual(added.artwork);
    // Edit: same run ID and origin; the new letters replace the old ones in place.
    const edited = replaceTextRun(added.artwork, meta.runId, shapes('Bé Na'), spec('Bé Na'));
    expect(validateRelief(edited.artwork)).toEqual([]);
    const after = textRun(edited.artwork, meta.runId);
    expect(after.map((e) => e.id)).toEqual(edited.ids);
    expect(after[0]!.text).toMatchObject({ originMm: meta.originMm, rotationDeg: 30, spec: { content: 'Bé Na' } });
    expect(edited.artwork.entities[0]!.id).toBe('frame');
    expect(edited.artwork.entities.filter((e) => run.some((r) => r.id === e.id))).toEqual([]);
    expect(commitRelief(store, { projectId: store.project.id, revision: store.revision }, edited.artwork).issues).toEqual([]);
    store.undo();
    expect(store.project.relief).toEqual(added.artwork);
    // A whole-run transform keeps it editable: rebuilding at the new placement gives the moved outlines.
    const keys = after.map((e) => e.id);
    const moved = transformEntities(edited.artwork, keys, { dxMm: 3, dyMm: -2, rotateDeg: 15, scale: 1.2 });
    const m = textRun(moved, meta.runId);
    expect(m[0]!.text).toMatchObject({ rotationDeg: 45, scale: 1.2 });
    expect(validateRelief(moved)).toEqual([]);
    const rebuilt = replaceTextRun(moved, meta.runId, shapes('Bé Na'), spec('Bé Na')).artwork;
    const rb = bounds(textRun(rebuilt, meta.runId).map(regionOf))!, mb = bounds(m.map(regionOf))!;
    for (const k of [0, 1] as const) { expect(rb.min[k]).toBeCloseTo(mb.min[k], 6); expect(rb.max[k]).toBeCloseTo(mb.max[k], 6); }
    // Partial or outline edits are refused until converted to outlines.
    expect(() => transformEntities(moved, [keys[0]!], { dxMm: 1, dyMm: 0, rotateDeg: 0, scale: 1 })).toThrow(/editable text.*Convert to outlines/);
    expect(() => deleteEntities(moved, [keys[0]!])).toThrow(/editable text/);
    expect(() => prepareOutlines(moved, [keys[0]!], { cleanMm: 0.05, gapMm: 0.75, simplifyMm: 0.02 })).toThrow(/editable text/);
    expect(() => fillHoles(moved, [m.find((e) => e.holes.length)!.id])).toThrow(/editable text/);
    expect(() => replaceTextRun(setLocked(moved, [keys[0]!], true), meta.runId, shapes('X'), spec('X'))).toThrow(/locked/);
    expect(() => convertTextToOutlines(setLocked(moved, [keys[1]!], true), [keys[0]!])).toThrow(/locked/);
    const plain = convertTextToOutlines(moved, [keys[0]!]);
    expect(plain.entities.some((e) => e.text)).toBe(false);
    expect(validateRelief(plain)).toEqual([]);
    expect(deleteEntities(plain, [keys[0]!]).entities).toHaveLength(plain.entities.length - 1);
    // Deleting the whole run needs no conversion.
    expect(textRun(deleteEntities(moved, keys), meta.runId)).toEqual([]);
  });
});
function draftCentreAt() {
  return { centre: draftCentre(draft), rotateDeg: 0 };
}
