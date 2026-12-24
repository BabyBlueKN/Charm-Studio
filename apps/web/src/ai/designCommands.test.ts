import { describe, expect, it } from 'vitest';
import { commands, createProject, designFromOutlines, DocumentStore, outlinesMark, parseProject, serializeProject, type CookieDesign, type StampNode } from '@charm-studio/document';
import { breakLines, designArtwork, strokePolylines } from '@charm-studio/contours';
import { applyDesignOps, designContext, designSchema, draftDesignEdit, parseDesignOps } from './designCommands';
import { piecesBounds } from '../state/designOps';

const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
/** A 10 mm ring (one hole) at the origin, a 3 mm square at (20, 0) and one at (20, 6); outline 30 × 12 mm. */
function design(): CookieDesign {
  return designFromOutlines(
    [{ outer: sq(0, 0, 10), holes: [sq(3, 3, 4).reverse()] }, { outer: sq(20, 0, 3), holes: [] }, { outer: sq(20, 6, 3), holes: [] }],
    { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: [{ outer: [[-2, -2], [28, -2], [28, 11], [-2, 11]], holes: [] }] },
  );
}
const op = (o: Record<string, unknown>) => ({ pieces: [], dxMm: null, dyMm: null, centerXMm: null, centerYMm: null, widthMm: null, heightMm: null, rotateDeg: null, raisedMm: null, longestMm: null, shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null, text: null, ...o });
function store() {
  const s = new DocumentStore(createProject());
  const d = design();
  const gen = designArtwork(d);
  const { stampId } = commands.addCookieSet(s, { name: 'Test', artwork: { detail: gen.detail, silhouette: gen.silhouette, source: null } });
  commands.setStampDesign(s, stampId, d, { label: 'design', generated: { detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights } });
  return { s, stampId };
}

describe('assistant design commands', () => {
  it('describes every piece by ref, with the selection and the standard', () => {
    const { s, stampId } = store();
    const d = (s.project.nodes[stampId] as { artwork: { design: CookieDesign } }).artwork.design;
    const c = designContext(s.project, stampId, [d.entities[1]!.id]);
    expect(c.pieces.map((p) => p.ref)).toEqual(['p1', 'p2', 'p3']);
    expect(c.pieces[0]).toMatchObject({ holes: 1, size: [10, 10], raisedMm: 3 });
    expect(c.pieces[1]).toMatchObject({ selected: true, center: [21.5, 1.5] });
    expect(c.standard.minFeatureWidthMm).toBeGreaterThan(0);
    expect(JSON.stringify(c).length).toBeLessThan(6000);
  });

  it('applies each operation through the editor operations and leaves other pieces alone', () => {
    const d = design();
    const [ring, a, b] = d.entities.map((e) => e.id) as [string, string, string];
    const before = JSON.stringify(d.entities.find((e) => e.id === b));
    const parsed = parseDesignOps(d, { operations: [
      op({ op: 'make_solid', pieces: ['p1'] }),
      op({ op: 'set_height', pieces: ['p1'], raisedMm: 4 }),
      op({ op: 'move', pieces: ['p2'], dxMm: 1.25, dyMm: -0.5 }),
      op({ op: 'duplicate', pieces: ['p2'], dxMm: 0, dyMm: -5 }),
      op({ op: 'add_shape', shape: 'heart', centerXMm: -10, centerYMm: 5, widthMm: 6 }),
    ] });
    const { design: out, lines } = applyDesignOps(d, parsed, 2);
    expect(lines).toHaveLength(5);
    const e = (id: string) => out.entities.find((x) => x.id === id)!;
    const r = e(ring);
    expect(r.kind !== 'stroke' && r.holes.length).toBe(0);
    expect(out.treatments.find((t) => t.id === e(ring).treatmentId)!.heightMm).toBe(4);
    expect(piecesBounds(out, [a])).toEqual({ min: [21.25, -0.5], max: [24.25, 2.5] });
    expect(JSON.stringify(e(b))).toBe(before); // untouched
    expect(out.entities).toHaveLength(5); // + copy + heart
    const heart = piecesBounds(out, [out.entities[4]!.id])!;
    expect(heart.max[0] - heart.min[0]).toBeCloseTo(6, 6);
    expect(d.entities).toHaveLength(3); // input not mutated
  });

  it('cuts a line, joins the parts back across the gap, and closes a line into a loop', () => {
    const d = design();
    const line = (id: string, pts: [number, number][]) => ({ id, kind: 'stroke' as const, treatmentId: d.treatments[0]!.id, widthMm: 0.8, cap: 'round' as const, name: id,
      path: { id: id + 'p', closed: false, points: pts.map((at, k) => ({ id: `${id}${k}`, at })) } });
    d.entities.push(line('seam', [[0, -6], [10, -6], [20, -6], [30, -6]]), line('hook', [[0, 15], [10, 15], [10, 20]]));
    const cut = applyDesignOps(d, parseDesignOps(d, { operations: [op({ op: 'cut_line', pieces: ['p4'], x1Mm: 12, y1Mm: -6, x2Mm: 18, y2Mm: -6 })] }), 2).design;
    // The two parts are p4 and p5 (in place of the seam); the hook is p6.
    expect(cut.entities.map((e) => e.kind === 'stroke')).toEqual([false, false, false, true, true, true]);
    const joined = applyDesignOps(cut, parseDesignOps(cut, { operations: [op({ op: 'join_lines', pieces: ['p5', 'p4'] }), op({ op: 'close_line', pieces: ['p6'] })] }), 2);
    expect(joined.lines).toEqual(['Join p5, p4 into one line', 'Close p6']);
    const strokes = joined.design.entities.filter((e) => e.kind === 'stroke');
    expect(strokes).toHaveLength(2);
    const seam = strokes.find((e) => e.kind === 'stroke' && !e.path.closed)!;
    expect(seam.kind === 'stroke' && seam.path.points.map((q) => q.at)).toEqual([[0, -6], [10, -6], [12, -6], [18, -6], [20, -6], [30, -6]]);
    const hook = strokes.find((e) => e.kind === 'stroke' && e.path.closed)!;
    expect(hook.kind === 'stroke' && hook.path.points).toHaveLength(3);
    expect(() => parseDesignOps(d, { operations: [op({ op: 'join_lines', pieces: ['p4'] })] })).toThrow('at least two');
    const split = applyDesignOps(d, parseDesignOps(d, { operations: [op({ op: 'split_line', pieces: ['p4'], x1Mm: 15, y1Mm: -5.9 })] }), 2);
    expect(split.lines).toEqual(['Split p4 at 15, -5.9 into two lines']);
    const halves = split.design.entities.filter((e) => e.kind === 'stroke' && e.name?.startsWith('seam'));
    expect(halves.map((e) => e.kind === 'stroke' && [e.path.points[0]!.at, e.path.points.at(-1)!.at])).toEqual([[[0, -6], [15, -6]], [[15, -6], [30, -6]]]);
    expect(() => parseDesignOps(d, { operations: [op({ op: 'close_line', pieces: ['p1'] })] })).toThrow('not an open line piece');
  });

  it('mirrors pieces and cuts part of a line the model located from its path', () => {
    const d = design();
    d.entities.push({ id: 'bar', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 0.8, cap: 'round', name: 'Seam',
      path: { id: 'bp', closed: false, points: [[0, -6], [10, -6], [20, -6], [30, -6]].map(([x, y], k) => ({ id: `bq${k}`, at: [x!, y!] as [number, number] })) } });
    const c = designContext({ nodes: { s: { kind: 'stamp', name: 'S', settings: { mode: 'deboss', standard: 'R23.5', detailMm: 3 }, artwork: { design: d } } } } as never, 's');
    expect(c.pieces[3]).toMatchObject({ kind: 'line', name: 'Seam', closed: false, path: [[0, -6], [10, -6], [20, -6], [30, -6]] });
    const ops = parseDesignOps(d, { operations: [
      op({ op: 'cut_line', pieces: ['p4'], x1Mm: 12, y1Mm: -5.8, x2Mm: 18, y2Mm: -6.1 }),
      op({ op: 'mirror', pieces: ['p2', 'p3'], axis: 'vertical' }),
    ] });
    const { design: out, lines } = applyDesignOps(d, ops, 2);
    expect(lines[0]).toBe('Cut p4 between 12, -5.8 and 18, -6.1 (2 parts left)');
    const parts = out.entities.filter((e) => e.kind === 'stroke');
    expect(parts).toHaveLength(2);
    expect(parts.map((e) => piecesBounds(out, [e.id])!.max[0] - 0.4)).toEqual([expect.closeTo(12, 6), expect.closeTo(30, 6)]);
    const [, a, b] = d.entities.map((e) => e.id);
    expect(piecesBounds(out, [a!, b!])).toEqual(piecesBounds(d, [a!, b!])); // a symmetric pair mirrors onto itself
    expect(piecesBounds(out, [a!])).toEqual(piecesBounds(d, [b!])); // but the pieces swap places
    const b1 = design();
    const merged = applyDesignOps(b1, parseDesignOps(b1, { operations: [op({ op: 'move', pieces: ['p3'], dyMm: -3 }), op({ op: 'merge', pieces: ['p2', 'p3'] })] }), 2);
    expect(merged.lines[1]).toBe('Merge p2, p3 into one piece');
    expect(merged.design.entities).toHaveLength(2);
    expect(() => parseDesignOps(b1, { operations: [op({ op: 'subtract', pieces: ['p1'] })] })).toThrow('at least two');
    const lib = [{ name: 'Cow face', regions: [{ outer: sq(-5, -4, 10), holes: [] }] }];
    const l1 = design();
    const withCow = applyDesignOps(l1, parseDesignOps(l1, { operations: [op({ op: 'add_saved_shape', savedShape: 'Cow face', centerXMm: 5, centerYMm: 5, widthMm: 6 })] }), 2, lib);
    expect(withCow.lines).toEqual(['Add your shape "Cow face" at 5, 5, 6 mm']);
    expect(piecesBounds(withCow.design, [withCow.design.entities[3]!.id])).toEqual({ min: [2, 2], max: [8, 8] });
    expect(() => applyDesignOps(l1, parseDesignOps(l1, { operations: [op({ op: 'add_saved_shape', savedShape: 'Pig', centerXMm: 0, centerYMm: 0 })] }), 2, lib)).toThrow('No saved shape');
    const t1 = design();
    t1.entities.push({ id: 'thin', kind: 'stroke', treatmentId: t1.treatments[0]!.id, widthMm: 0.3, cap: 'round', path: { id: 'tp', closed: false, points: [{ id: 'a', at: [0, -5] }, { id: 'b', at: [8, -5] }] } });
    const fixed = applyDesignOps(t1, parseDesignOps(t1, { operations: [op({ op: 'thicken_thin' })] }), 2);
    expect(fixed.lines).toEqual(['Thicken 1 thin piece to the minimum width']);
    expect(() => applyDesignOps(fixed.design, parseDesignOps(fixed.design, { operations: [op({ op: 'remove_thin' })] }), 2)).toThrow('no parts too thin');
    const o1 = design(), o2 = design();
    const outlined = applyDesignOps(o1, parseDesignOps(o1, { operations: [op({ op: 'make_outline', pieces: ['p1', 'p2'], widthMm: 1 })] }), 2);
    expect(outlined.lines).toEqual(['Make p1, p2 an outline 1 mm wide']);
    expect(outlined.design.entities).toHaveLength(4); // the ring gives two bands (inside its edge and around its hole), the square one
    expect(() => applyDesignOps(o2, parseDesignOps(o2, { operations: [op({ op: 'make_outline', pieces: ['p2'], widthMm: 2 })] }), 2)).toThrow('too narrow');
    expect(() => parseDesignOps(d, { operations: [op({ op: 'cut_line', pieces: ['p1'], x1Mm: 0, y1Mm: 0, x2Mm: 1, y2Mm: 1 })] })).toThrow('not a line piece');
    expect(() => parseDesignOps(d, { operations: [op({ op: 'mirror', pieces: ['p1'] })] })).toThrow('mirror needs axis');
  });

  it('rejects malformed proposals before touching the design', () => {
    const d = design();
    expect(() => parseDesignOps(d, { operations: [op({ op: 'delete', pieces: ['p9'] })] })).toThrow('No piece p9');
    expect(() => parseDesignOps(d, { operations: [op({ op: 'explode', pieces: ['p1'] })] })).toThrow('Unknown operation');
    expect(() => parseDesignOps(d, { operations: [op({ op: 'set_height', pieces: ['p1'], raisedMm: 0 })] })).toThrow('raisedMm');
    expect(() => parseDesignOps(d, { operations: [op({ op: 'delete' })] })).toThrow('needs pieces');
    expect(() => parseDesignOps(d, { operations: [], extra: 1 })).toThrow('Invalid design edit');
    expect(() => parseDesignOps(d, { operations: [op({ op: 'move', pieces: ['p1'], dxMm: 'far' })] })).toThrow('dxMm must be a number');
    const twice = parseDesignOps(d, { operations: [op({ op: 'delete', pieces: ['p2'] }), op({ op: 'move', pieces: ['p2'], dxMm: 1 })] });
    expect(() => applyDesignOps(d, twice, 2)).toThrow('already deleted');
    expect(() => applyDesignOps(d, parseDesignOps(d, { operations: [op({ op: 'make_solid', pieces: ['p2'] })] }), 2)).toThrow('no holes');
  });

  it('edits a picture stamp: offers the pieces it splits into and splits it on apply, in one undo step', async () => {
    const s = new DocumentStore(createProject());
    const gen = designArtwork(design());
    const { stampId } = commands.addCookieSet(s, { name: 'Pic', artwork: { detail: gen.detail, silhouette: gen.silhouette, source: null } });
    const picture = s.project.nodes[stampId] as { artwork: { design?: CookieDesign } };
    expect(picture.artwork.design).toBeUndefined();
    const c = designContext(s.project, stampId);
    expect(c.splitOnApply).toBe(true);
    expect(c.pieces.map((p) => p.ref)).toEqual(['p1', 'p2', 'p3']);
    const before = JSON.stringify(s.project);
    const draft = await draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'add_shape', shape: 'star', centerXMm: 14, centerYMm: 10, widthMm: 6 })] });
    expect(JSON.stringify(s.project)).toBe(before);
    draft.commit();
    const d = (s.project.nodes[stampId] as { artwork: { design: CookieDesign } }).artwork.design;
    expect(d.entities).toHaveLength(4);
    expect(designContext(s.project, stampId).splitOnApply).toBeUndefined();
    s.undo();
    expect(JSON.stringify(s.project)).toBe(before);
  });

  it('drafts on a copy, commits as one undo step, and refuses once the document changed', async () => {
    const { s, stampId } = store();
    const rev = s.revision;
    const before = JSON.stringify(s.project);
    const draft = await draftDesignEdit(s, rev, stampId, { operations: [op({ op: 'delete', pieces: ['p3'] }), op({ op: 'resize_design', longestMm: 60 })] });
    expect(JSON.stringify(s.project)).toBe(before); // draft only
    expect(draft.lines).toEqual(['Delete p3', 'Resize the design to 60 mm on its longest side']);
    draft.commit();
    const d = (s.project.nodes[stampId] as { artwork: { design: CookieDesign } }).artwork.design;
    expect(d.entities).toHaveLength(2);
    s.undo();
    expect(JSON.stringify(s.project)).toBe(before);
    const stale = await draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'delete', pieces: ['p1'] })] });
    commands.setStampSettings(s, stampId, { detailMm: 2.5 });
    expect(() => stale.commit()).toThrow('Design changed');
  });

  it('adds lettering at its letter height through the text maker, as editable pieces', async () => {
    const { s, stampId } = store();
    const asked: [string, number][] = [];
    // A stand-in for the text worker: one 1 mm wide block per letter, cap height tall.
    const makeText = async (text: string, cap: number) => {
      asked.push([text, cap]);
      return [...text].map((_, i) => ({ outer: [[i * 2, 0], [i * 2 + 1, 0], [i * 2 + 1, cap], [i * 2, cap]] as [number, number][], holes: [] }));
    };
    const draft = await draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'add_text', text: ' Mia ', centerXMm: 5, centerYMm: -3, heightMm: 6, raisedMm: 1.5 })] }, [], makeText);
    expect(asked).toEqual([['Mia', 6]]);
    expect(draft.lines).toEqual(['Add the text "Mia" (6 mm letters) at 5, -3, 1.5 mm high']);
    draft.commit();
    const d = (s.project.nodes[stampId] as { artwork: { design: CookieDesign } }).artwork.design;
    const added = d.entities.filter((e) => e.name?.startsWith('"Mia" '));
    expect(added).toHaveLength(3);
    expect(new Set(added.map((e) => e.groupId)).size).toBe(1); // one group, moved together
    const ys = added.flatMap((e) => (e.kind === 'stroke' ? [] : e.outer.segments.map((q) => q.start[1])));
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(6, 9); // made at the letter height, not scaled
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(-3, 9);
    expect(d.treatments.find((t) => t.id === added[0]!.treatmentId)!.heightMm).toBe(1.5);
    await expect(draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'add_text', text: 'A', centerXMm: 0, centerYMm: 0 })] })).rejects.toThrow('not available');
    const d0 = design();
    expect(() => parseDesignOps(d0, { operations: [op({ op: 'add_text', text: '  ', centerXMm: 0, centerYMm: 0 })] })).toThrow('needs text');
    expect(() => parseDesignOps(d0, { operations: [op({ op: 'add_text', text: 'A', centerXMm: 0, centerYMm: 0, heightMm: 0.5 })] })).toThrow('1 to 200');
  });

  it('offers a strict schema every operation fits', () => {
    const sc = designSchema();
    const item = sc.properties.operations.items;
    expect(item.required).toEqual(Object.keys(item.properties));
    expect(item.properties.op.enum).toContain('make_solid');
  });
});

describe('assistant design tool wiring', () => {
  it('lists the same shapes as the geometry package', async () => {
    const { COOKIE_SHAPES } = await import('@charm-studio/contours');
    const { DESIGN_SHAPES } = await import('./designContract');
    expect([...DESIGN_SHAPES]).toEqual(COOKIE_SHAPES.map((s) => s.id));
  });

  it.each(['OpenAI', 'Claude'] as const)('the server sends the design tool to %s and passes a design edit through', async (provider) => {
    const { propose } = await import('../../assistantServer');
    const args = { operations: [op({ op: 'delete', pieces: ['p2'] })] };
    const result = await propose({ provider, model: 'test', prompt: 'remove the small square', kind: 'design', summary: '{"pieces":[]}' }, 'mock-key', new AbortController().signal, async (_, options) => {
      const body = JSON.parse(String(options?.body));
      const tool = body.tools[0];
      expect(tool.name).toBe('edit_design');
      expect(provider === 'OpenAI' ? body.instructions : body.system).toContain('p1, p2');
      return Response.json({ usage: { input_tokens: 20, output_tokens: 10 }, ...(provider === 'OpenAI'
        ? { status: 'completed', output: [{ type: 'function_call', name: 'edit_design', arguments: JSON.stringify(args) }] }
        : { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'edit_design', input: args }] }) });
    });
    expect(result.args).toEqual(args);
    // A dimension tool call in design mode, or a malformed design edit, is refused.
    await expect(propose({ provider, model: 'test', prompt: 'x', kind: 'design', summary: '{}' }, 'k', new AbortController().signal, async () => Response.json({ usage: {}, ...(provider === 'OpenAI'
      ? { status: 'completed', output: [{ type: 'function_call', name: 'set_dimensions', arguments: '{"changes":[]}' }] }
      : { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'set_dimensions', input: { changes: [] } }] }) }))).rejects.toThrow(/Unexpected tool/);
    await expect(propose({ provider, model: 'test', prompt: 'x', kind: 'design', summary: '{}' }, 'k', new AbortController().signal, async () => Response.json({ usage: {}, ...(provider === 'OpenAI'
      ? { status: 'completed', output: [{ type: 'function_call', name: 'edit_design', arguments: '{"operations":[]}' }] }
      : { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'edit_design', input: { operations: [] } }] }) }))).rejects.toThrow(/Invalid design edit/);
  });

  it('takes a drawing apart where its lines meet, and groups it to what it was (W-68)', async () => {
    const s = new DocumentStore(createProject()), d = designFromOutlines(strokePolylines([[[-6, 0], [6, 0]], [[0, 0], [0, -8]]], 1, [false, false], 'round', 'round'), { heightMm: 3, draftDeg: 5, crownMm: 0.5 }), gen = designArtwork(d);
    const { stampId } = commands.addCookieSet(s, { name: 'Test', artwork: { detail: gen.detail, silhouette: gen.silhouette, source: null } });
    commands.setStampDesign(s, stampId, d, { label: 'design', generated: { detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights } });
    const now = () => (s.project.nodes[stampId] as { artwork: { design: CookieDesign } }).artwork.design;
    const was = structuredClone(now());
    let asked = 0;
    const apart = await draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'ungroup', pieces: ['p1'] })] }, [], undefined, async (g) => { asked++; return breakLines(g); });
    expect(asked).toBe(1);
    expect(apart.lines).toEqual(['Ungroup p1 into 2 pieces']);
    apart.commit();
    expect(designContext(s.project, stampId).pieces.map((p) => p.ref)).toEqual(['p1', 'p2']);
    await expect(draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'ungroup', pieces: ['p2'] })] })).rejects.toThrow('no lines cross');
    await expect(draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'group', pieces: ['p2'] })] })).rejects.toThrow('at least two');
    (await draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'group', pieces: ['p1', 'p2'] })] })).commit();
    // Point for point; only the points themselves have new names.
    const nameless = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v) => (k === 'id' && /^[cs]_/.test(v) ? undefined : v)));
    expect(nameless(now())).toEqual(nameless(was));

    const mark = outlinesMark((s.project.nodes[stampId] as StampNode).artwork);
    // The same after the file was closed in between: the design remembers it.
    (await draftDesignEdit(s, s.revision, stampId, { operations: [op({ op: 'ungroup', pieces: ['p1'] })] })).commit();
    const opened = new DocumentStore(parseProject(serializeProject(s.project)));
    (await draftDesignEdit(opened, opened.revision, stampId, { operations: [op({ op: 'group', pieces: ['p1', 'p2'] })] })).commit();
    const back = (opened.project.nodes[stampId] as { artwork: { design: CookieDesign } }).artwork.design;
    expect(back.entities).toHaveLength(1);
    expect(outlinesMark((opened.project.nodes[stampId] as StampNode).artwork)).toBe(mark);
    expect(back.ungrouped).toBeUndefined();
  });
});
