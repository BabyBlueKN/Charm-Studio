import { describe, expect, it } from 'vitest';
import { commands, createProject, CURRENT_SCHEMA_VERSION, defaultTextSpec, DocumentStore, meshSize, packed, parseProject, plainMesh, putTexts, partAndInside, serializeProject, takeTextsOff, textsOf, triangles, type MeshNode, type WantedText } from '@charm-studio/document';
import { readFileSync } from 'node:fs';
import { defaultContourOptions, importSvgArtwork } from '@charm-studio/contours';
import { checkMesh, loadEngine, textSurface } from '@charm-studio/mesh';
import { readBinaryStl, writeBinaryStl } from '@charm-studio/io';
import { importedDisplay } from '../../../../packages/kernel/src/occt/importedDisplay';
import { paintMeshes } from '../export/paintMeshes';
import { textPart } from './onModel';

const BLUE = { hex: '#0000ff', filamentId: null }, RED = { hex: '#ff0000', filamentId: null };
/** A box of 40 x 20 x 30 with its middle at 0, 0 and its base at 0, in `n` by `n` squares a side. */
function box(n = 8) {
  const p: number[] = [], x: number[] = [], known = new Map<string, number>(), size = [40, 20, 30], from = [-20, -10, 0];
  const at = (q: number[]) => { const k = q.join(); let i = known.get(k); if (i === undefined) { known.set(k, i = known.size); p.push(...q.map((v, d) => from[d]! + (size[d]! * v) / n)); } return i; };
  for (let d = 0; d < 3; d++) for (const end of [0, n]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = (a: number, b: number) => { const v = [0, 0, 0]; v[d] = end; v[(d + 1) % 3] = a; v[(d + 2) % 3] = b; return at(v); }, [a, b, c, e] = [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)];
    x.push(...(end ? [a, b, c, a, c, e] : [a, c, b, a, e, c]));
  }
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x) };
}
function store(paint = false) {
  const s = new DocumentStore(createProject('Text')), mesh = box(), id = 'm';
  s.transact('add', (d) => {
    d.nodes[id] = { id, kind: 'mesh', name: 'Box', parentId: null, transform: { position: [5, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] }, visible: true, locked: false, role: 'solid', color: '#00ff00', positions: packed(mesh.positions), indices: packed(mesh.indices), ...(paint && { paint: { of: Array.from({ length: mesh.indices.length / 3 }, (_, i) => String(i % 2)).join(''), colours: [{ hex: '#111111', filamentId: null }, { hex: '#eeeeee', filamentId: null }] } }) };
    d.rootIds.push(id);
  });
  return { s, id, node: () => s.project.nodes[id] as MeshNode };
}
const ringArea = (r: readonly (readonly [number, number])[]): number => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]!; return a + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
const ring = (x: number, w: number): [number, number][] => [[x, -4], [x + w, -4], [x + w, 4], [x, 4]];
const wanted = (more: Partial<WantedText> = {}): WantedText => ({ id: 't1', text: defaultTextSpec('ll', 'baloo-2', 'Baloo 2'), regions: [{ outer: ring(-4, 2), holes: [] }, { outer: ring(2, 2), holes: [] }], point: [0, -10, 15], normal: [0, -1, 0], turnDeg: 0, raised: true, depthMm: 1, colour: null, ...more });
function put(t: ReturnType<typeof store>, list: WantedText[]) {
  const plain = plainMesh(t.node())!, made = textPart(textSurface(plain), plain, list, BLUE);
  expect(made.texted).not.toBeNull();
  putTexts(t.s, t.id, made.texted!, 'Text');
}
/** The area of the triangles in a colour, mm2. */
function areaOf(n: MeshNode, digit: string): number {
  const { positions: p, indices: x } = triangles(n);
  let all = 0;
  for (let t = 0; t < x.length; t += 3) if (n.paint!.of[t / 3] === digit) { const [a, b, c] = [x[t]!, x[t + 1]!, x[t + 2]!].map((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]), u = b!.map((v, d) => v - a![d]!), w = c!.map((v, d) => v - a![d]!); all += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2; }
  return all;
}

describe('text kept on a part', () => {
  it('stands on the model, and leaves no trace when it is deleted', () => {
    const t = store(true), before = t.node();
    put(t, [wanted({ colour: RED })]);
    expect(meshSize(t.node())[1]).toBeCloseTo(21, 4);
    expect(t.node().paint!.colours).toEqual([...before.paint!.colours, RED]);
    // Two bars of 2 x 8 mm, and their sides of 1 mm.
    expect(areaOf(t.node(), '2')).toBeCloseTo(2 * (16 + 20), 1);
    // The model's own colours cover what they covered, less what the letters stand on.
    expect(areaOf(t.node(), '0') + areaOf(t.node(), '1')).toBeCloseTo(2 * (800 + 600 + 1200) - 32, 1);
    takeTextsOff(t.s, t.id);
    expect(t.node()).toEqual(before);
    t.s.undo();
    expect(textsOf(t.node())).toHaveLength(1);
    t.s.undo();
    expect(t.node()).toEqual(before);
  });

  it('is changed from the model as it was, not on top of the last text', () => {
    const t = store(), before = t.node();
    put(t, [wanted()]);
    expect(t.node().paint).toBeUndefined();
    put(t, [{ ...textsOf(t.node())[0]!, raised: false, depthMm: 2, colour: RED }, wanted({ id: 't2', point: [0, 10, 15], normal: [0, 1, 0] })]);
    expect(meshSize(t.node())[1]).toBeCloseTo(21, 4); // the second one, at the back
    // The floor of the sunken letters alone has the colour.
    expect(areaOf(t.node(), '1')).toBeCloseTo(32, 1);
    expect(plainMesh(t.node())!.indices).toEqual(triangles(before).indices);
  });

  it('comes back from a file, and older files are written as before', () => {
    const t = store(true);
    expect(JSON.parse(serializeProject(t.s.project)).schemaVersion).toBe(28);
    put(t, [wanted({ colour: RED })]);
    const file = serializeProject(t.s.project);
    expect(JSON.parse(file).schemaVersion).toBe(30);
    const back = parseProject(file);
    expect(back.nodes[t.id]).toEqual(t.node());
    expect(plainMesh(back.nodes[t.id] as MeshNode)!.of).toHaveLength(768);
    const broken = JSON.parse(file);
    broken.project.nodes[t.id].texts.plain.drop = 'AAAA';
    expect(() => parseProject(JSON.stringify(broken))).toThrow('text on a model');
  });

  it('of a design of schema 30 opens as it was, is written as 30 again, and as 31 once an opened file has said its materials', () => {
    const t = store(true);
    put(t, [wanted({ colour: RED })]);
    const file = serializeProject(t.s.project), raw = JSON.parse(file) as { schemaVersion: number; project: { schemaVersion: number } };
    expect([raw.schemaVersion, raw.project.schemaVersion]).toEqual([30, 30]);
    const back = parseProject(file);
    expect(back).toEqual(t.s.project);
    expect(back.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(textsOf(back.nodes[t.id])).toEqual(textsOf(t.node()));
    expect(serializeProject(back)).toBe(file);
    const both = structuredClone(back);
    both.nodes[t.id]!.filePrint = { object: 'o1', part: 0, tallMm: 30, aboveMm: 0, settings: {}, ranges: [], types: ['PLA', '0'] };
    const said = serializeProject(both);
    expect(JSON.parse(said).schemaVersion).toBe(31);
    expect(parseProject(said)).toEqual(both);
  });

  it('goes along with a copy and a new size', () => {
    const t = store(true);
    put(t, [wanted({ colour: RED })]);
    const [copy] = commands.duplicate(t.s, [t.id]);
    takeTextsOff(t.s, copy!);
    expect(textsOf(t.node())).toHaveLength(1);
    commands.resize(t.s, t.id, [2, 2, 2]);
    expect(meshSize(t.node())[1]).toBeCloseTo(42, 4);
    const [grown] = textsOf(t.node());
    expect(grown!.depthMm).toBe(2);
    expect(grown!.text.capHeightMm).toBe(2 * defaultTextSpec('ll').capHeightMm);
    put(t, [grown!]);
    expect(meshSize(t.node())[1]).toBeCloseTo(42, 4);
    // Stretched one way, the letters are to be made again: they do not stretch.
    commands.resize(t.s, t.id, [2, 1, 1]);
    expect(t.node().texts!.stretched).toBe(true);
    put(t, textsOf(t.node()));
    expect(t.node().texts!.stretched).toBeUndefined();
    expect(areaOf(t.node(), '2')).toBeCloseTo(4 * 2 * 36, 0);
  });

  it('gives a part of the editor back when the last text goes, in a copy too', () => {
    const s = new DocumentStore(createProject('Text')), id = commands.addPrimitive(s, 'box'), before = s.project.nodes[id]!, mesh = box();
    const plain = { ...mesh, of: null, colours: [] }, made = textPart(textSurface(plain), plain, [wanted({ colour: RED })], BLUE, partAndInside(s.project, id));
    putTexts(s, id, made.texted!, 'Text');
    expect(s.project.nodes[id]!.kind).toBe('mesh');
    const again = new DocumentStore(parseProject(serializeProject(s.project)));
    const [copy] = commands.duplicate(again, [id]);
    commands.setTransform(again, id, { ...before.transform, position: [30, 0, 0] });
    takeTextsOff(again, id);
    takeTextsOff(again, copy!);
    expect(again.project.nodes[id]).toEqual({ ...before, transform: { ...before.transform, position: [30, 0, 0] } });
    expect(again.project.nodes[copy!]).toMatchObject({ kind: 'primitive', parentId: null, id: copy });
    parseProject(serializeProject(again.project));
  });

  // The independent review of 2026-12-27.
  it('can be opened again after a large new size, whatever the settings of the text', () => {
    const t = store(), wide = wanted();
    put(t, [{ ...wide, text: { ...wide.text, letterSpacingMm: 20 } }]);
    commands.resize(t.s, t.id, [11, 11, 11]);
    const back = parseProject(serializeProject(t.s.project)).nodes[t.id] as MeshNode;
    expect(meshSize(back)[0]).toBeCloseTo(440, 3);
    // Letters that cannot grow with it are made again as they were.
    expect(back.texts!.stretched).toBe(true);
    expect(textsOf(back)[0]!.text).toMatchObject({ letterSpacingMm: 20, capHeightMm: wide.text.capHeightMm });
  });
  it('does not trust the way back again after a new size, when the model was changed after the text', () => {
    const t = store();
    put(t, [wanted()]);
    t.s.transact('mend', (d) => { const n = d.nodes[t.id] as MeshNode, { positions, indices } = triangles(n); positions[0]! += 0.5; n.positions = packed(positions); n.indices = packed(indices); });
    const count = triangles(t.node()).indices.length;
    commands.resize(t.s, t.id, [2, 2, 2]);
    // The letters are part of the model now; nothing of the old one can come back.
    expect(t.node().texts).toBeUndefined();
    takeTextsOff(t.s, t.id);
    expect(triangles(t.node()).indices).toHaveLength(count);
  });
  it('gives a part of the editor back in its new size', () => {
    const on = (make: (s: DocumentStore) => string, f: [number, number, number], change = true) => {
      const s = new DocumentStore(createProject('Text')), id = make(s), before = s.project.nodes[id]!, mesh = box(), plain = { ...mesh, of: null, colours: [] };
      putTexts(s, id, textPart(textSurface(plain), plain, [wanted()], BLUE, partAndInside(s.project, id)).texted!, 'Text');
      if (change) commands.resize(s, id, f);
      const again = new DocumentStore(parseProject(serializeProject(s.project)));
      takeTextsOff(again, id);
      parseProject(serializeProject(again.project));
      return { before, after: again.project.nodes[id]!, p: again.project };
    };
    const solid = on((s) => commands.addPrimitive(s, 'box'), [2, 1, 3]);
    expect(solid.after).toMatchObject({ kind: 'primitive', primitive: 'box' });
    const params = (n: unknown) => (n as { params: Record<string, number> }).params;
    expect([params(solid.after).width, params(solid.after).depth, params(solid.after).height]).toEqual([2 * params(solid.before).width!, params(solid.before).depth, 3 * params(solid.before).height!]);
    // A round tube cannot be stretched to one side: its triangles come back as they are then.
    expect(on((s) => commands.addPrimitive(s, 'tube'), [2, 1, 1]).after.kind).toBe('mesh');
    // Several joined: each grows, and its place with it.
    const two = on((s) => { const a = commands.addPrimitive(s, 'box'), b = commands.addPrimitive(s, 'cylinder'); commands.setTransform(s, b, { position: [12, 0, 4] }); return commands.group(s, [a, b])!; }, [2, 2, 2]), still = on((s) => { const a = commands.addPrimitive(s, 'box'), b = commands.addPrimitive(s, 'cylinder'); commands.setTransform(s, b, { position: [12, 0, 4] }); return commands.group(s, [a, b])!; }, [1, 1, 1], false);
    const inside = (r: typeof two) => (r.after as { childIds: string[] }).childIds.map((c) => r.p.nodes[c]!), grown = inside(two), was = inside(still);
    expect(two.after.kind).toBe('group');
    grown.forEach((n, i) => { expect(n.transform.position).toEqual(was[i]!.transform.position.map((v) => 2 * v)); expect(params(n).height).toBe(2 * params(was[i]).height!); });
  });

  it.each(['bunny', 'snowflake', 'pumpkin'])('puts a drawing on a part the same way, closed: %s', async (name) => {
    const svg = readFileSync(new URL(`../../public/library/${name}.svg`, import.meta.url), 'utf8'), art = importSvgArtwork(svg, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 18 } });
    const regions = art.detail.map((g) => ({ outer: g.outer.map(([x, y]): [number, number] => [x, y]), holes: g.holes.map((h) => h.map(([x, y]): [number, number] => [x, y])) }));
    const engine = await loadEngine(), area = regions.reduce((a, g) => a + Math.abs(ringArea(g.outer)) - g.holes.reduce((b, h) => b + Math.abs(ringArea(h)), 0), 0);
    for (const raised of [true, false]) {
      const t = store(), before = t.node();
      put(t, [wanted({ regions, drawing: name, raised })]);
      const health = checkMesh(engine, triangles(t.node()));
      expect([health.ready, health.issues]).toEqual([true, []]);
      expect(health.volumeMm3).toBeCloseTo(24000 + (raised ? 1 : -1) * area, 0);
      expect(textsOf(parseProject(serializeProject(t.s.project)).nodes[t.id])[0]!.drawing).toBe(name);
      takeTextsOff(t.s, t.id);
      expect(t.node()).toEqual(before);
    }
  });

  it('says so when the model was changed after the text', () => {
    const t = store();
    put(t, [wanted()]);
    t.s.transact('mend', (d) => { const n = d.nodes[t.id] as MeshNode, { positions, indices } = triangles(n); positions[0]! += 0.5; n.positions = packed(positions); n.indices = packed(indices); });
    expect(plainMesh(t.node())).toBeNull();
    expect(() => takeTextsOff(t.s, t.id)).toThrow('part of it now');
  });

  // Found on a real figure, 2026-12-27: the brown line painted in a pleat ran on over the letters in shreds.
  it('is all in one colour of the model when it has none of its own', () => {
    const t = store(true), front = [wanted()];
    t.s.transact('mostly the first', (d) => { const p = (d.nodes[t.id] as MeshNode).paint!; p.of = [...p.of].map((_, i) => (i % 5 ? '0' : '1')).join(''); });
    const other = areaOf(t.node(), '1');
    put(t, front);
    expect(t.node().paint!.colours).toHaveLength(2);
    // The second colour only loses what the letters stand on; none of it is on them.
    expect(areaOf(t.node(), '1')).toBeLessThan(other);
    expect(areaOf(t.node(), '0') + areaOf(t.node(), '1')).toBeCloseTo(2 * (800 + 600 + 1200) + 2 * 20, 1);
    const { positions: p, indices: x } = triangles(t.node());
    [...t.node().paint!.of].forEach((c, k) => { if ([0, 1, 2].some((j) => p[3 * x[3 * k + j]! + 1]! < -10.5)) expect(c).toBe('0'); });
  });

  // Found on a real figure, 2026-12-27: with sixteen colours on the model no text could have one of its own, not even one of those.
  it('takes a colour of the model when there is no room for another', () => {
    const t = store(true), many = Array.from({ length: 16 }, (_, i) => ({ hex: `#0000${(16 + i).toString(16)}`, filamentId: i ? `f${i}` : null }));
    t.s.transact('many colours', (d) => { (d.nodes[t.id] as MeshNode).paint!.colours = many; });
    put(t, [wanted({ colour: { hex: '#abcdef', filamentId: 'f5' } })]);
    expect(t.node().paint!.colours).toEqual(many);
    expect(areaOf(t.node(), '5')).toBeCloseTo(2 * (16 + 20), 1);
    expect(() => put(t, [wanted({ colour: RED })])).toThrow(/16 colours at most/);
  });

  it('is saved in its own filament, and is in an STL', () => {
    const t = store(true);
    commands.printWith(t.s, [t.id], { productId: 'a', vendor: 'V', name: 'One', type: 'PLA', colourName: 'Grey', hex: '#111111', colourCode: null, custom: null, extruder: 'auto' }, 0);
    const grey = t.s.project.printing.filaments[0]!.id;
    commands.printWith(t.s, [t.id], { productId: 'b', vendor: 'V', name: 'Two', type: 'PLA', colourName: 'Red', hex: '#ff0000', colourCode: null, custom: null, extruder: 'auto' }, 1);
    const red = t.s.project.printing.filaments.find((f) => f.id !== grey)!.id;
    put(t, [wanted({ colour: { hex: '#ff0000', filamentId: red } })]);
    const mesh = triangles(t.node()), part = { ...mesh } as Parameters<typeof paintMeshes>[1] extends Iterable<readonly [string, infer M]> ? M : never;
    paintMeshes(t.s.project, [[t.id, part]]);
    expect(part.paint).toHaveLength(mesh.indices.length / 3);
    const slot = t.s.project.printing.filaments.findIndex((f) => f.id === red) + 1;
    [...t.node().paint!.of].forEach((d, i) => { if (d === '2') expect(part.paint![i]).toBe(slot); });
    const stl = readBinaryStl(writeBinaryStl([{ name: 'Box', positions: mesh.positions, indices: mesh.indices } as never]));
    expect(stl.count).toBe(mesh.indices.length / 3);
  });

  it('is shown with crisp edges', () => {
    const t = store();
    put(t, [wanted()]);
    const { mesh } = importedDisplay(t.node()), n = mesh.normals;
    for (let i = 0; i < mesh.positions.length / 3; i++) if (mesh.positions[3 * i + 1]! < -10.9) expect(Math.max(...[0, 1, 2].map((d) => Math.abs(n[3 * i + d]!)))).toBeGreaterThan(0.7);
    expect([...mesh.indices].every((v) => v < mesh.positions.length / 3)).toBe(true);
  });
});
