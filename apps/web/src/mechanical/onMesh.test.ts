/** Holes for hardware in opened models: every size closed, right in size, the colours and the rest of the model as they were, and back out again. */
import { beforeAll, describe, expect, it } from 'vitest';
import { mechanicalDefaults as D, type HardwareSize } from '@charm-studio/defaults';
import { chosen, commands, createProject, DocumentStore, firstChoice, HOLE_SIZES, HOLE_TYPES, holesOf, makePrimitiveNode, packed, parseProject, putHoles, seatDeep, serializeProject, takeHolesOut, triangles, withoutHoles, soundHoles, threadsTurned, type HardwareHole, type HoleChoice, type MeshHole, type MeshNode, type Plain, type Project } from '@charm-studio/document';
import { checkMesh, loadEngine, volume, wallsRound, type Engine, type TriMesh } from '@charm-studio/mesh';
import { holePart, NOT_CLOSED, ontoSurface, wallAsk } from './onMesh';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
type V3 = [number, number, number];
const body = { hex: '#336699', filamentId: null };
/** A shape of the library as a model from a file has it: its triangles only. */
function shape(make: (e: Engine) => InstanceType<Engine['Manifold']>): TriMesh { const s = make(engine), m = s.getMesh(); s.delete(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; }
const box = (x = 40, y = 40, z = 20): TriMesh => shape((e) => e.Manifold.cube([x, y, z]).translate([-x / 2, -y / 2, 0]));
const plainOf = (m: TriMesh, of: string | null = null): Plain => ({ positions: m.positions, indices: m.indices, of, colours: of ? [{ hex: '#aa0000', filamentId: null }, { hex: '#00aa00', filamentId: null }] : [] });
let made = 0;
const hole = (c: Partial<HoleChoice> & { type: HoleChoice['type'] }, more: Partial<HardwareHole> = {}): MeshHole => ({ id: `h${made++}`, ...chosen(firstChoice(c.type), c), own: false, point: [0, 0, 20], normal: [0, 0, 1], turnDeg: 0, ...more });
const cut = (m: TriMesh, list: MeshHole[], of: string | null = null) => { const r = holePart(engine, plainOf(m, of), list, body); expect(r.problem).toBeNull(); return r.holed!; };
const meshOf = (h: { positions: string; indices: string }): TriMesh => triangles(h as MeshNode);
const sound = (m: TriMesh): void => { const c = checkMesh(engine, m); expect(c.ready).toBe(true); expect(c.shells).toBe(1); };
const design = (m: TriMesh, paint?: MeshNode['paint']): { store: DocumentStore; id: string } => { const p = createProject(), { params: _, primitive: __, ...rest } = makePrimitiveNode('box', 'Model', '#336699') as unknown as Record<string, unknown> & { id: string }, n = { ...rest, kind: 'mesh', positions: packed(m.positions), indices: packed(m.indices), ...(paint && { paint }) } as unknown as MeshNode; return { store: new DocumentStore({ ...p, nodes: { [n.id]: n }, rootIds: [n.id] } as Project), id: n.id }; };
const node = (s: DocumentStore, id: string): MeshNode => s.project.nodes[id] as MeshNode;

describe('holes for hardware in an opened model', () => {
  it('every kind in every size leaves one closed body', () => {
    const m = box();
    for (const type of HOLE_TYPES) for (const size of HOLE_SIZES[type]) for (const nut of ['hex', 'square'] as const) for (const nutFrom of ['face', 'side'] as const) {
      if (type !== 'nut' && (nut === 'square' || nutFrom === 'side')) continue;
      if (nut === 'square' && !D.nuts[size as HardwareSize].square) continue;
      const got = meshOf(cut(m, [hole({ type, size, nut, nutFrom })]));
      sound(got);
      if (type === 'insert') { const { holeMm: w, depthMm: d, leadMm: l } = chosen(firstChoice(type), { size }), r = w / 2, want = Math.PI * r * r * (d! - l) + (Math.PI * l * ((r + l) ** 2 + (r + l) * r + r * r)) / 3, took = volume(m) - volume(got); expect(took / want, size).toBeGreaterThan(0.998); expect(took / want, size).toBeLessThan(1.0001); }
    }
  });
  it('is as wide as the table says, on a flat, a slanted and a round face', () => {
    const slanted = shape((e) => e.Manifold.cube([40, 40, 20]).translate([-20, -20, 0]).rotate([0, 30, 0])), ball = shape((e) => e.Manifold.sphere(20, 200)), tilt = Math.PI / 6;
    const places: [TriMesh, V3, V3][] = [[box(), [0, 0, 20], [0, 0, 1]], [slanted, [20 * Math.sin(tilt), 0, 20 * Math.cos(tilt)], [Math.sin(tilt), 0, Math.cos(tilt)]], [ball, [0, 0, 20], [0, 0, 1]], [ball, [20, 0, 0], [1, 0, 0]]];
    for (const [m, point, normal] of places) for (const size of ['M2', 'M3', 'M6'] as const) {
      const h = hole({ type: 'insert', size }, { point, normal }), got = cut(m, [h]), all = meshOf(got);
      sound(all);
      // The new points that lie on the wall, away from the mouth and the floor: all as far from the line as half the hole.
      const n = m.positions.length / 3, far: number[] = [];
      for (let v = n; v < all.positions.length / 3; v++) { const d = [0, 1, 2].map((k) => all.positions[3 * v + k]! - point[k]!), z = d.reduce((s, x, k) => s + x * normal[k]!, 0); if (z < -h.depthMm! + 0.01) far.push(Math.hypot(...d.map((x, k) => x - z * normal[k]!))); }
      expect(2 * Math.max(...far), size).toBeCloseTo(D.inserts[size].hole, 3);
    }
  });
  it('a finely divided model keeps every triangle it can, and those that vanish leave no gap in the numbers', () => {
    const fine = shape((e) => e.Manifold.cube([30, 30, 20]).translate([-15, -15, 0]).refine(90)), of = Array.from({ length: fine.indices.length / 3 }, (_, t) => (fine.positions[3 * fine.indices[3 * t]!]! > 6 ? '1' : '0')).join(''), h = hole({ type: 'counterbored', size: 'M6' }), got = cut(fine, [h], of), all = meshOf(got), c = checkMesh(engine, all);
    expect(c.ready).toBe(true);
    expect(volume(all)).toBeLessThan(volume(fine));
    let same = 0;
    for (let t = 0; t < fine.indices.length; t += 3) if ([0, 1, 2].every((k) => all.indices[t + k] === fine.indices[t + k])) same++;
    expect(same / (fine.indices.length / 3)).toBeGreaterThan(0.97);
    expect(got.paint!.of).toHaveLength(all.indices.length / 3);
    // The walls have the colour at the mouth, and no colour went anywhere else.
    for (let t = 0; t < got.paint!.of.length; t++) { const x = [0, 1, 2].map((k) => all.positions[3 * all.indices[3 * t + k]!]!); if (Math.max(...x) < 5.9) expect(got.paint!.of[t]).toBe('0'); if (Math.min(...x) > 6.5) expect(got.paint!.of[t]).toBe('1'); }
  });
  it('stays with the part: saved, opened, changed, taken out to the last bit, one step back each', () => {
    const m = box(), { store, id } = design(m), before = node(store, id), first = hole({ type: 'insert' }), second = hole({ type: 'through' }, { point: [12, 0, 20] });
    putHoles(store, id, cut(m, [first]), 'Add hole');
    putHoles(store, id, cut(m, [first, second]), 'Add hole');
    expect(holesOf(node(store, id))).toHaveLength(2);
    const text = serializeProject(store.project);
    expect(JSON.parse(text).schemaVersion).toBe(32);
    const back = parseProject(text);
    expect(holesOf(back.nodes[id])).toEqual([first, second]);
    const plain = withoutHoles(node(store, id))!;
    expect([packed(plain.positions), packed(plain.indices)]).toEqual([before.positions, before.indices]);
    takeHolesOut(store, id);
    expect(node(store, id)).toMatchObject({ positions: before.positions, indices: before.indices });
    expect(node(store, id).holes).toBeUndefined();
    expect(JSON.parse(serializeProject(store.project)).schemaVersion).toBeLessThan(32);
    store.undo(); store.undo();
    expect(holesOf(node(store, id))).toEqual([first]);
  });
  it('a model made larger takes its holes along, to be made again in their own size; damaged facts are left out, not the model', () => {
    const m = box(), { store, id } = design(m), h = hole({ type: 'insert' }, { point: [5, 0, 20] });
    putHoles(store, id, cut(m, [h]), 'Add hole');
    commands.resize(store, id, [2, 1, 1.5]);
    const n = node(store, id), [now] = holesOf(n);
    expect(n.holes!.stretched).toBe(true);
    expect(now).toMatchObject({ point: [10, 0, 30], holeMm: 4, size: 'M3' });
    const again = holePart(engine, withoutHoles(n)!, [now!], body).holed!, all = meshOf(again);
    sound(all);
    expect((volume(meshOf(node(store, id))) - volume(all)) / 1).toBeLessThan(0); // the stretched hole was too large
    const broken = JSON.parse(serializeProject(store.project));
    broken.project.nodes[id].holes.plain.triangles = 1e9;
    const opened = parseProject(JSON.stringify(broken)).nodes[id] as MeshNode;
    expect(opened.holes).toBeUndefined();
    expect(opened.positions).toBe(n.positions);
  });
  it('cuts a thread the other way round in a model that is mirrored, and notices when that has changed', () => {
    const h = hole({ type: 'threaded', size: 'M8' }), m = plainOf(box()), node = (mirrored: boolean): MeshNode => ({ id: 'm', name: 'm', kind: 'mesh', role: 'solid', visible: true, parentId: null, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [mirrored, false, false] }, ...holePart(engine, m, [h], body, mirrored).holed! }) as unknown as MeshNode;
    // Which way the points in the middle of the thread go round, seen on the plate.
    const way = (n: MeshNode): number => {
      const { positions: v } = meshOf(n), flip = n.transform.mirror[0] ? -1 : 1, r = Math.max(...Array.from({ length: v.length / 3 }, (_, i) => (v[3 * i + 2]! > 8 && v[3 * i + 2]! < 14 ? Math.hypot(v[3 * i]!, v[3 * i + 1]!) : 0)).filter((x) => x < 6));
      const at = (z: number): number => { let a = 0, best = Infinity; for (let i = 0; i < v.length; i += 3) { const d = Math.abs(v[i + 2]! - z) + 20 * Math.abs(Math.hypot(v[i]!, v[i + 1]!) - r); if (d < best) { best = d; a = Math.atan2(v[i + 1]!, flip * v[i]!); } } return a; };
      let sum = 0;
      for (let k = 0; k < 10; k++) { const d = at(10 + (k + 1) * 0.125) - at(10 + k * 0.125); sum += Math.atan2(Math.sin(d), Math.cos(d)); }
      return Math.round(sum / (2 * Math.PI));
    };
    expect([way(node(false)), way(node(true))]).toEqual([1, 1]);
    expect([node(false).holes!.left, node(true).holes!.left]).toEqual([undefined, true]);
    const turned = { ...node(false), transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [true, false, false] } } as unknown as MeshNode;
    expect([node(false), node(true), turned].map((n) => threadsTurned({ m: n }, n))).toEqual([false, false, true]);
    expect(soundHoles(node(true))).toBe(true);
  });
  it('a place that was typed comes to lie on the face the hole opens to, never on the one behind it', () => {
    const m = plainOf(box()), ball = plainOf(shape((e) => e.Manifold.sphere(20, 200)));
    for (const z of [20, 23, 17, 4]) expect(ontoSurface(m, hole({ type: 'insert' }, { point: [3, 1, z] })).point).toEqual([3, 1, 20]);
    expect(ontoSurface(m, hole({ type: 'insert' }, { point: [3, 1, 2], normal: [0, 0, -1] })).point).toEqual([3, 1, 0]);
    const [x, , z] = ontoSurface(ball, hole({ type: 'insert' }, { point: [12, 0, 20] })).point;
    expect([x, Math.hypot(x, z)]).toEqual([12, expect.closeTo(20, 1)]);
    const beside = hole({ type: 'insert' }, { point: [30, 0, 20] });
    expect(ontoSurface(m, beside)).toBe(beside);
  });
  it('says so when the model is open or the hole is beside it', () => {
    const m = box(), open = { positions: m.positions, indices: m.indices.slice(3) };
    expect(holePart(engine, plainOf(open), [hole({ type: 'insert' })], body)).toEqual({ holed: null, problem: NOT_CLOSED });
    expect(holePart(engine, plainOf(m), [hole({ type: 'insert' }, { point: [60, 0, 20] })], body).problem).toMatch(/beside the part/);
  });
  it('measures the wall beside a hole and under it, before and after it is cut', () => {
    // The mouth of an insert is 0.3 mm wider all round than the hole, and there the wall is thinnest.
    const m = box();
    for (const [x, deep, beside, under] of [[0, 6.7, null, null], [17, 6.7, 0.7, null], [18.5, 6.7, -0.8, null], [0, 19.5, null, 0.5], [0, 21, null, -1]] as const) {
      const h = hole({ type: 'insert' }, { point: [x, 0, 20], depthMm: deep }), first = wallsRound(m, wallAsk(h, false));
      if (beside === null) expect(first.besideMm).toBeNull(); else expect(first.besideMm).toBeCloseTo(beside, 1);
      if (under === null) expect(first.underMm).toBeNull(); else expect(first.underMm).toBeCloseTo(under, 1);
      const after = wallsRound(meshOf(cut(m, [h])), wallAsk(h, true));
      expect([after.besideMm === null, after.underMm === null], `${x} ${deep}`).toEqual([beside === null, under === null]);
      if (beside !== null && beside > 0) expect(after.besideMm).toBeCloseTo(beside, 1);
      if (beside !== null && beside < 0) expect(after.besideMm).toBeLessThanOrEqual(0);
    }
    // No kind says that something is wrong in the middle of a thick block, cut or not, wherever the block lies.
    for (const type of HOLE_TYPES) for (const size of HOLE_SIZES[type]) for (const nutFrom of type === 'nut' ? ['face', 'side'] as const : ['face'] as const) for (const at of [0, 0.7]) {
      const h = hole({ type, size, nutFrom }, { point: [at, at / 3, 20] });
      expect([wallsRound(m, wallAsk(h, false)), wallsRound(meshOf(cut(m, [h])), wallAsk(h, true))], `${type} ${size} ${nutFrom} ${at}`).toEqual(Array(2).fill({ besideMm: null, underMm: null }));
    }
    // What a head, a nut or a bearing rests on: a plate too thin for it is said, cut or not, and by how much.
    for (const c of [{ type: 'counterbored', size: 'M4' }, { type: 'countersunk', size: 'M5' }, { type: 'nut', size: 'M4' }, { type: 'nut', size: 'M4', nutFrom: 'side' }, { type: 'bearing', size: '608' }, { type: 'bearing', size: '625' }] as const) for (const more of [-1.5, 0, 0.4, 2]) {
      const thick = seatDeep(hole(c)) + more, slab = box(60, 60, thick), h = hole(c, { point: [0, 0, thick] }), says = [wallsRound(slab, wallAsk(h, false)), wallsRound(meshOf(cut(slab, [h])), wallAsk(h, true))];
      for (const s of says) expect(s, `${c.type} ${c.size} ${more}`).toEqual({ besideMm: null, underMm: more === 2 ? null : expect.closeTo(more, 1) });
    }
    // A thin plate, and one with a slanted underside: the hole goes on below it, and nothing is wrong with that.
    for (const slab of [box(40, 40, 6), shape((e) => e.Manifold.cube([40, 40, 12]).translate([-20, -20, -6]).trimByPlane([0.3, 0, 1], -1))]) for (const type of ['through', 'countersunk'] as const) {
      const top = Math.max(...slab.positions.filter((_, i) => i % 3 === 2)), h = hole({ type }, { point: [0, 0, top] });
      expect([wallsRound(slab, wallAsk(h, false)), wallsRound(meshOf(cut(slab, [h])), wallAsk(h, true))], type).toEqual(Array(2).fill({ besideMm: null, underMm: null }));
    }
    // A round part falls away beside the mouth: that is no thin wall.
    const ball = shape((e) => e.Manifold.sphere(20, 100)), h = hole({ type: 'insert' });
    expect(wallsRound(ball, wallAsk(h, false))).toEqual({ besideMm: null, underMm: null });
  });
});
