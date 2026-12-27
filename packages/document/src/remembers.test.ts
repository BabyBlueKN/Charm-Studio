/** What a design remembers of how it was made (schema 29): files of before, and files that are broken or hostile. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SketchData } from '@charm-studio/sketch';
import { addSavedCookie, commands, createProject, CURRENT_SCHEMA_VERSION, designFromOutlines, DocumentStore, outlinesMark, parseProject, readSavedCookie, rememberPiece, savedCookie, serializeProject, takenApart, type CookieDesign, type CookieDrawing, type DesignEntity, type StampNode, type TakenApart } from './index';

type XY = [number, number];
const saved28 = readFileSync(new URL('../../../fixtures/designs/schema-28.wcad', import.meta.url), 'utf8');
const box = (x: number, y: number, w: number, h: number): XY[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const sketch: SketchData = {
  points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 30, y: 0 }, { id: 'p3', x: 0, y: 20 }],
  entities: [{ id: 'l1', kind: 'line', a: 'p1', b: 'p2' }, { id: 'l2', kind: 'line', a: 'p2', b: 'p3' }, { id: 'l3', kind: 'line', a: 'p3', b: 'p1' }],
  constraints: [{ id: 'c1', kind: 'horizontal', line: 'l1' }],
} as SketchData;
const outlines = { detail: [{ outer: box(-10, -10, 20, 20), holes: [box(-8, -8, 16, 16).reverse()] }], silhouette: [{ outer: box(-12, -12, 24, 24), holes: [] }] };
const drawing: CookieDrawing = { sketch, made: outlinesMark(outlines) };

function make(remembers = true) {
  const store = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(store, { name: 'Drawn', artwork: { ...outlines, source: null, ...(remembers ? { drawing } : {}) } });
  return { store, stampId, now: () => store.project.nodes[stampId] as StampNode };
}
/** A frame taken apart into its lower and its upper half, which overlap at the sides. */
function apart(): { was: DesignEntity; d: CookieDesign } {
  const d = designFromOutlines(outlines.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.4, silhouette: outlines.silhouette }), was = d.entities[0]!;
  const half = (id: string, ring: XY[]): DesignEntity => ({ id, treatmentId: was.treatmentId, outer: { id: `${id}c`, segments: ring.map((start, k) => ({ id: `${id}s${k}`, start })) }, holes: [] });
  d.entities = [half('a', [[-10, -10], [10, -10], [10, 1], [8, 1], [8, -8], [-8, -8], [-8, 1], [-10, 1]]), half('b', [[-10, 0], [-8, 0], [-8, 8], [8, 8], [8, 0], [10, 0], [10, 10], [-10, 10]])];
  d.ungrouped = [rememberPiece(was, d.entities)!];
  return { was, d };
}
function withApart() {
  const m = make(false), { was, d } = apart();
  expect(commands.setStampDesign(m.store, m.stampId, d, { generated: { ...outlines, detailHeights: [3] } })).toEqual([]);
  return { ...m, was };
}
const points = (e: DesignEntity) => (e.kind === 'stroke' ? [] : [e.outer, ...e.holes].map((c) => c.segments.map((s) => s.start)));

describe('files', () => {
  it('one of schema 28 opens as it was, and is written as 28 again', () => {
    const raw = JSON.parse(saved28) as { schemaVersion: number; project: Record<string, unknown> };
    expect(raw.schemaVersion).toBe(28);
    const p = parseProject(saved28);
    expect(p).toEqual({ ...raw.project, schemaVersion: CURRENT_SCHEMA_VERSION });
    expect(serializeProject(p)).toBe(saved28);
    // Its lines came out of an Ungroup, but nothing says what they were.
    expect(Object.values(p.nodes).some((n) => n.kind === 'stamp' && n.artwork.design?.entities.some((e) => e.source?.label))).toBe(true);
  });

  it('is written as 29 only when there is something to remember', () => {
    const version = (s: DocumentStore) => { const f = JSON.parse(serializeProject(s.project)); expect(f.project.schemaVersion).toBe(f.schemaVersion); return f.schemaVersion; };
    expect(version(make(false).store)).toBe(28);
    expect(version(make().store)).toBe(29);
    expect(version(withApart().store)).toBe(29);
  });

  it('of a newer app is refused with a plain message', () => {
    const f = JSON.parse(serializeProject(make().store.project));
    f.schemaVersion = CURRENT_SCHEMA_VERSION + 1;
    expect(() => parseProject(JSON.stringify(f))).toThrow(`This project was saved by a newer version (schema ${CURRENT_SCHEMA_VERSION + 1}). Please update the app.`);
  });

  it('keep the drawing, and every number of it', () => {
    const { store, stampId } = make(), n = parseProject(serializeProject(store.project)).nodes[stampId] as StampNode;
    expect(n.artwork.drawing).toEqual(drawing);
    expect(outlinesMark(n.artwork)).toBe(n.artwork.drawing!.made);
  });

  it('a cookie kept in My shapes, and added to another design, has it too', () => {
    const { store, stampId } = make(), other = new DocumentStore(createProject());
    const { stampId: id } = addSavedCookie(other, readSavedCookie(serializeProject(savedCookie(store.project, stampId, 'Mine'))), 'Mine');
    expect((other.project.nodes[id] as StampNode).artwork.drawing).toEqual(drawing);
  });
});

describe('the drawing', () => {
  it('goes with another picture, and can be put in with one, in one step', () => {
    const { store, stampId, now } = make(), next = { detail: [{ outer: box(0, 0, 9, 9), holes: [] }], silhouette: outlines.silhouette, source: null };
    commands.replaceStampArtwork(store, stampId, { ...next, detailHeights: [2], drawing: { ...drawing, made: 'x' } }, 'Change the drawing');
    expect(now().artwork).toMatchObject({ detailHeights: [2], drawing: { made: 'x' } });
    expect(store.undoLabel()).toBe('Change the drawing');
    store.undo();
    expect(now().artwork.drawing).toEqual(drawing);
    commands.replaceStampArtwork(store, stampId, next);
    expect(now().artwork).not.toHaveProperty('drawing');
  });

  it('the mark tells other outlines, not another start or order', () => {
    const [g] = outlines.detail, turned = { ...g!, outer: [...g!.outer.slice(2), ...g!.outer.slice(0, 2)] }, dot = { outer: box(1, 1, 2, 2), holes: [] };
    expect(outlinesMark({ ...outlines, detail: [turned] })).toBe(drawing.made);
    expect(outlinesMark({ ...outlines, detail: [turned, dot] })).toBe(outlinesMark({ ...outlines, detail: [dot, g!] }));
    expect(outlinesMark({ ...outlines, detail: [dot] })).not.toBe(drawing.made);
    expect(outlinesMark({ ...outlines, silhouette: [dot] })).not.toBe(drawing.made);
    // Made into pieces and nothing else.
    expect(outlinesMark({ ...outlines, design: designFromOutlines(outlines.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.4, silhouette: outlines.silhouette }) })).toBe(drawing.made);
  });
});

describe('a piece that was taken apart', () => {
  it('is written as runs of the points of its pieces, and comes back to the point', () => {
    const { was, d } = apart(), [r] = d.ungrouped!;
    expect(r!.rings!.join(' ')).not.toContain(',');
    const [t] = takenApart(d);
    expect(points(t!.was)).toEqual(points(was));
    expect(t!.was.id).toBe(was.id);
  });

  it('points that are on no piece are kept as they are, to the last digit', () => {
    const { was, d } = apart(), odd: XY = [0.1 + 0.2, -10.000000000000002];
    if (was.kind !== 'stroke') was.outer.segments.splice(1, 0, { id: 'odd', start: odd }, { id: 'tiny', start: [1e-7, -10] });
    d.ungrouped = [rememberPiece(was, d.entities)!];
    const text = JSON.stringify(d), [t] = takenApart(JSON.parse(text) as CookieDesign);
    expect(points(t!.was)).toEqual(points(was));
  });

  it('is there after saving, and after undo and redo; forgotten once a piece is gone', () => {
    const { store, stampId, now, was } = withApart();
    const opened = parseProject(serializeProject(store.project)).nodes[stampId] as StampNode;
    expect(points(takenApart(opened.artwork.design!)[0]!.was)).toEqual(points(was));
    store.undo();
    store.redo();
    expect(takenApart(now().artwork.design!)).toHaveLength(1);
    const d = structuredClone(now().artwork.design!);
    d.entities.pop();
    commands.setStampDesign(store, stampId, d, { generated: { ...outlines, detailHeights: [3] } });
    expect(now().artwork.design).not.toHaveProperty('ungrouped');
    store.undo();
    expect(takenApart(now().artwork.design!)).toHaveLength(1);
  });

  it('is in a copy of the stamp, and in one kept in My shapes', () => {
    const { store, stampId, was } = withApart();
    const [copy] = commands.duplicate(store, [stampId]);
    expect(points(takenApart((store.project.nodes[copy!] as StampNode).artwork.design!)[0]!.was)).toEqual(points(was));
    const other = new DocumentStore(createProject()), kept = readSavedCookie(serializeProject(savedCookie(store.project, stampId, 'Kept')));
    const made = addSavedCookie(other, kept, 'Kept');
    expect(points(takenApart((other.project.nodes[made.stampId] as StampNode).artwork.design!)[0]!.was)).toEqual(points(was));
  });

  it('of a changed piece is not written, and the open design still has it', () => {
    const { store, stampId, now } = withApart(), d = structuredClone(now().artwork.design!);
    d.entities[0]!.name = 'Other';
    commands.setStampDesign(store, stampId, d, { generated: { ...outlines, detailHeights: [3] } });
    const text = serializeProject(store.project);
    expect(JSON.parse(text).schemaVersion).toBe(28);
    expect(text).not.toContain('ungrouped');
    expect(now().artwork.design!.ungrouped).toHaveLength(1);
  });
});

describe('a broken or hostile file', () => {
  const huge = 'x'.repeat(2_000_000);
  const open = (text: string, change: (a: Record<string, any>) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any -- anything can be in a file
    const f = JSON.parse(text);
    for (const n of Object.values<{ kind: string; artwork: Record<string, unknown> }>(f.project.nodes)) if (n.kind === 'stamp') change(n.artwork);
    const t0 = performance.now(), p = parseProject(JSON.stringify(f));
    expect(performance.now() - t0).toBeLessThan(5000);
    return Object.values(p.nodes).find((n): n is StampNode => n.kind === 'stamp')!.artwork;
  };

  it.each<[string, unknown]>([
    ['nothing', null], ['a word', 'drawing'], ['a list', []], ['no sketch', { made: 'x' }],
    ['an empty sketch', { made: 'x', sketch: { points: [], entities: [], constraints: [] } }],
    ['no mark', { sketch }], ['a mark without end', { sketch, made: huge }],
    ['a point nowhere', { made: 'x', sketch: { ...sketch, points: [{ id: 'p1', x: null, y: 0 }, ...sketch.points.slice(1)] } }],
    ['a point far away', { made: 'x', sketch: { ...sketch, points: [{ id: 'p1', x: 1e300, y: 0 }, ...sketch.points.slice(1)] } }],
    ['a line to nowhere', { made: 'x', sketch: { ...sketch, entities: [{ id: 'l1', kind: 'line', a: 'p1', b: 'gone' }] } }],
    ['too many points', { made: 'x', sketch: { ...sketch, points: Array.from({ length: 5000 }, (_, i) => ({ id: `q${i}`, x: i, y: 0 })) } }],
    ['something large hidden in it', { made: 'x', sketch: { ...sketch, more: huge } }],
  ])('a drawing that is %s is dropped, and the design opens', (_, bad) => {
    const a = open(serializeProject(make().store.project), (x) => { x.drawing = bad; });
    expect(a).not.toHaveProperty('drawing');
    expect(a.detail).toEqual(outlines.detail);
  });

  const change = (f: (r: TakenApart) => unknown) => (a: { design: CookieDesign }) => { a.design.ungrouped = [f(a.design.ungrouped![0]!) as TakenApart]; };
  it.each<[string, (a: any) => void]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['not a list', (a) => { a.design.ungrouped = { length: 1 }; }],
    ['nothing', (a) => { a.design.ungrouped = null; }],
    ['a list of nothing', (a) => { a.design.ungrouped = [null, 1, 'x', []]; }],
    ['far too long', (a) => { a.design.ungrouped = Array(100_000).fill(a.design.ungrouped[0]); }],
    ['without pieces', change((r) => ({ ...r, pieces: [] }))],
    ['of pieces that are not there', change((r) => ({ ...r, pieces: ['a', 'gone'] }))],
    ['of one piece twice', change((r) => ({ ...r, pieces: ['a', 'a'] }))],
    ['of other pieces', change((r) => ({ ...r, same: 'other' }))],
    ['a run past the end', change((r) => ({ ...r, rings: ['99999+4'] }))],
    ['a run longer than its ring', change((r) => ({ ...r, rings: ['0+999999'] }))],
    ['a run of nothing', change((r) => ({ ...r, rings: ['0+0 0+4'] }))],
    ['runs without end', change((r) => ({ ...r, rings: [Array(500_000).fill('0+8').join(' ')] }))],
    ['points that are no numbers', change((r) => ({ ...r, rings: ['1,2 NaN,3 4,Infinity 5,6'] }))],
    ['points far away', change((r) => ({ ...r, rings: ['1,2 1e300,3 4,5'] }))],
    ['half a point', change((r) => ({ ...r, rings: ['1,2 3, 4,5 6'] }))],
    ['two points', change((r) => ({ ...r, rings: ['0+2'] }))],
    ['no rings but two pieces', change(({ rings: _, ...r }) => r)],
    ['rings that are no text', change((r) => ({ ...r, rings: [[1, 2]] }))],
    ['very much text', change((r) => ({ ...r, rings: [huge, huge, huge] }))],
    ['a piece that was not there', change(({ was: _, ...r }) => r)],
    ['a height that is not there', change((r) => ({ ...r, was: { ...r.was, treatmentId: 'gone' } }))],
    ['a name without end', change((r) => ({ ...r, was: { ...r.was, name: huge } }))],
  ])('what Ungroup took apart is %s: dropped, and the design opens', (_, bad) => {
    const m = withApart(), a = open(serializeProject(m.store.project), bad);
    expect(a.design).not.toHaveProperty('ungrouped');
    expect(a.design!.entities).toEqual(m.now().artwork.design!.entities);
  });

  it('of two memories for the same pieces the first counts, and a sound one stays beside a broken one', () => {
    const { store } = withApart();
    const a = open(serializeProject(store.project), (x) => { const [r] = x.design.ungrouped; x.design.ungrouped = [{ ...r, same: 'x' }, r, r]; });
    expect(a.design!.ungrouped).toHaveLength(1);
  });
});
