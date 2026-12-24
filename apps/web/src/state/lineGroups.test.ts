/** Ungroup and Group for the lines of a picture (W-68). */
import { describe, expect, it } from 'vitest';
import { commands, createProject, designFromOutlines, DocumentStore, parseProject, serializeProject, type CookieDesign, type StampNode } from '@charm-studio/document';
import { breakLines, designArtwork, difference, offset, strokePolylines, totalArea, union, type Region, type Vec2 } from '@charm-studio/contours';
import { arrangePieces, asRegions, changeLineWidth, combinePieces, deletePieces, groupChoices, placePieces, resizeDesign, setPieceHeight, thinPieceIds } from './designOps';
import { linesMark, listRows, mayBreak, putTogether, takeApart, wasTaken } from './lineGroups';

const circle = (x: number, y: number, r: number): Vec2[] => Array.from({ length: 96 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 48), y + r * Math.sin((i * Math.PI) / 48)]);
/** A ring crossed by a line, with a leg under it; a dot by itself. */
const drawing = strokePolylines([circle(0, 0, 8), [[-14, 1], [14, 1]], [[0, -8], [0, -16]]], 1, [true, false, false], 'round', 'round');
const dot: Region = { outer: circle(0, 5, 1.2), holes: [] };
const start = () => designFromOutlines([drawing[0]!, dot], { heightMm: 3, draftDeg: 5, crownMm: 0.5, origin: 'trace' });
const lines = (d: CookieDesign, ids: string[]) => new Map(d.entities.filter((e) => ids.includes(e.id) && mayBreak(e)).flatMap((e) => { const p = breakLines(asRegions(e)[0]!); return p.length > 1 ? [[e.id, p] as const] : []; }));
const ids = (d: CookieDesign) => d.entities.map((e) => e.id);
const all = (d: CookieDesign) => union(d.entities.filter((e) => !e.excluded).flatMap(asRegions), []);
const apart = (a: Region[], b: Region[]) => totalArea(difference(a, offset(b, 0.01))) + totalArea(difference(b, offset(a, 0.01)));

function ungrouped() {
  const d = start(), was = structuredClone(d), made = takeApart(d, ids(d), lines(d, ids(d)));
  return { d, was, made };
}

describe('Ungroup and Group', () => {
  it('makes a piece of every line, all chosen, and the picture stays as it was', () => {
    const { d, was, made } = ungrouped();
    expect(made).toHaveLength(4);
    expect(ids(d)).toEqual(made);
    expect(d.entities.filter((e) => asRegions(e)[0]!.holes.length)).toHaveLength(1);
    expect(apart(all(d), all(was))).toBe(0);
    expect(d.entities.every((e) => e.treatmentId === was.entities[0]!.treatmentId && e.source?.origin === 'trace' && e.name)).toBe(true);
    expect(new Set(d.entities.map((e) => e.name)).size).toBe(4);
    // Done: nothing is taken apart twice.
    expect(d.entities.some(mayBreak)).toBe(false);
  });

  it('Group right after gives every point back, and one shape is one piece again', () => {
    const d = start(), was = structuredClone(d), first = d.entities[0]!.id, made = takeApart(d, [first], lines(d, [first]));
    expect(made).toHaveLength(3);
    expect(putTogether(d, made)).toEqual([first]);
    expect(d).toEqual(was);
    expect(JSON.stringify(d)).toBe(JSON.stringify(was));
  });

  it('several shapes come back as they were, as one group, and Ungroup takes that apart into lines at once', () => {
    const { d, was, made } = ungrouped();
    const now = putTogether(d, made);
    expect(now).toEqual(ids(was));
    expect(d.entities.map(({ groupId: _, ...e }) => e)).toEqual(was.entities);
    expect(new Set(d.entities.map((e) => e.groupId)).size).toBe(1);
    expect(now.every(wasTaken)).toBe(true);
    expect(takeApart(d, now, lines(d, now))).toHaveLength(4);
    expect(d.entities.some((e) => e.groupId)).toBe(false);
  });

  it('makes a group of them when one was changed, or only some are chosen', () => {
    const { d, made } = ungrouped();
    placePieces(d, [made[1]!], { cx: 20 });
    // The dot by itself is unchanged and goes back to what it was; the lines stay lines.
    const now = putTogether(d, made);
    expect(now).toHaveLength(4);
    expect(new Set(d.entities.map((e) => e.groupId)).size).toBe(1);
    const again = ungrouped(), two = putTogether(again.d, again.made.slice(0, 2));
    expect(two).toHaveLength(2);
    expect(groupChoices(again.d, two)).toMatchObject({ group: false, ungroup: true });
    expect(groupChoices(again.d, again.made).group).toBe(true);
  });

  it('a piece can be deleted, made higher, thinner and thicker, and nothing comes loose', () => {
    const { d, made } = ungrouped(), ring = d.entities.find((e) => asRegions(e)[0]!.holes.length)!.id, leg = d.entities.find((e) => Math.min(...asRegions(e)[0]!.outer.map((q) => q[1])) < -15)!.id;
    const parts = all(d).length, holes = all(d)[0]!.holes.length;
    for (const by of [-0.3, 0.4]) {
      const x = structuredClone(d), r = changeLineWidth(x, [ring], by);
      expect(r.changed).toEqual([ring]);
      expect(all(x)).toHaveLength(parts);
      expect(all(x)[0]!.holes).toHaveLength(holes);
      for (const e of x.entities) if (e.id !== ring) expect(e).toEqual(d.entities.find((y) => y.id === e.id));
    }
    const high = structuredClone(d);
    setPieceHeight(high, [leg], 4);
    const gen = designArtwork(high);
    expect(gen.issues).toEqual([]);
    expect([...new Set(gen.detailHeights)].sort()).toEqual([3, 4]);
    const less = structuredClone(d);
    deletePieces(less, [leg]);
    // Where the leg was the ring is round and whole.
    expect(apart(asRegions(less.entities.find((e) => e.id === ring)!), strokePolylines([circle(0, 0, 8)], 1, [true], 'round', 'round'))).toBeLessThan(0.02);
    expect(made).toHaveLength(4);
  });

  it('a merged piece is a new shape, and can be taken apart again', () => {
    const { d, made } = ungrouped(), three = made.filter((id) => asRegions(d.entities.find((e) => e.id === id)!)[0]!.outer.length !== dot.outer.length || id !== made[3]);
    const [one] = combinePieces(d, three, 'union');
    const e = d.entities.find((x) => x.id === one)!;
    expect(linesMark(e)).toBeNull();
    expect(mayBreak(e)).toBe(true);
  });

  it('a piece that is thin only where another line of the drawing covers it is not too thin to print', () => {
    const box = (x0: number, y0: number, x1: number, y1: number): Region => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });
    // A line that runs out into a hair of 0.2 mm, under a line of 1 mm.
    const d = designFromOutlines([union([box(0, 0, 10, 1), box(10, 0.4, 14, 0.6)], [])[0]!, box(9.5, 0, 14.5, 1)], { heightMm: 3, draftDeg: 5, crownMm: 0.5, origin: 'trace' });
    const [hair, over] = d.entities as [CookieDesign['entities'][number], CookieDesign['entities'][number]];
    expect(thinPieceIds(d)).toEqual([hair.id]);
    for (const e of d.entities) e.source = { ...e.source!, label: 'lines_a' };
    expect(thinPieceIds(d)).toEqual([]);
    // Without the other line there it is thin, and so it is beside one of another height.
    over.excluded = true;
    expect(thinPieceIds(d)).toEqual([hair.id]);
    delete over.excluded;
    setPieceHeight(d, [over.id], 1.5);
    expect(thinPieceIds(d)).toEqual([hair.id]);
  });

  it('leaves locked pieces as they are', () => {
    const d = start();
    d.entities[0]!.locked = true;
    const was = structuredClone(d.entities[0]);
    expect(lines(d, ids(d)).size).toBe(0);
    takeApart(d, ids(d), new Map([[d.entities[0]!.id, breakLines(drawing[0]!)]]));
    expect(d.entities[0]).toEqual(was);
  });

  it('is one row in a list, with every other piece as before', () => {
    const { d } = ungrouped(), more = start();
    d.entities.push(...more.entities);
    const rows = listRows(d.entities);
    expect(rows).toHaveLength(3);
    expect('mark' in rows[0]! && rows[0]!.pieces.map((p) => p.i)).toEqual([0, 1, 2, 3]);
    expect('e' in rows[1]! && rows[1]!.i).toBe(4);
  });

  it('stays through a new size, lining up, saving, opening, undo and redo, and goes back exactly after undo', () => {
    const s = new DocumentStore(createProject()), first = start(), gen0 = designArtwork(first);
    const { stampId } = commands.addCookieSet(s, { name: 'Test', artwork: { detail: gen0.detail, silhouette: gen0.silhouette, source: null } });
    const now = () => (s.project.nodes[stampId] as StampNode).artwork.design!;
    const put = (d: CookieDesign) => { const g = designArtwork(d); expect(commands.setStampDesign(s, stampId, d, { label: 'x', generated: { detail: g.detail, silhouette: g.silhouette, detailHeights: g.detailHeights } })).toEqual([]); };
    const edit = (f: (d: CookieDesign) => void) => { const d = structuredClone(now()); f(d); put(d); };
    put(first);
    let made: string[] = [];
    edit((d) => { made = takeApart(d, ids(d), lines(d, ids(d))); });
    const apartNow = structuredClone(now());
    edit((d) => resizeDesign(d, 60));
    edit((d) => void arrangePieces(d, made.slice(0, 2), { kind: 'align', axis: 0, mode: 'center' }));
    expect(ids(now())).toEqual(made);
    const opened = parseProject(serializeProject(s.project)), node = (('project' in opened ? opened.project : opened) as typeof s.project).nodes[stampId] as StampNode;
    expect(node.artwork.design).toEqual(now());
    expect(listRows(node.artwork.design!.entities)).toHaveLength(1);
    s.undo(); s.undo();
    expect(now()).toEqual(apartNow);
    s.undo();
    expect(now()).toEqual(first);
    s.redo();
    edit((d) => { putTogether(d, made); });
    expect(now().entities.map(({ groupId: _, ...e }) => e)).toEqual(first.entities);
  });
});
