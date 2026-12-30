import { expect, it } from 'vitest';
import { chosen, createProject, firstChoice, putHoles, withoutHoles, defaultTextSpec, DocumentStore, packed, plainMesh, putTexts, triangles, type MeshNode, type WantedText } from '@charm-studio/document';
import { paintPieces } from '@charm-studio/io';
import { textSurface } from '@charm-studio/mesh';
import { loadEngine } from '@charm-studio/mesh';
import { holePart } from '../mechanical/onMesh';
import { textPart } from '../text/onModel';
import { packMarks, type Marks } from '../state/marks';
import { fileMeshes } from './fileMeshes';
import { marksOnText } from './marksOnText';

/** A box of 40 x 20 x 30 with two triangles a side, and two bars of 2 x 8 mm on its front, which is triangles 4 and 5. */
function model(mirrored: boolean, raised = true) {
  const s = new DocumentStore(createProject('Text')), positions = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? 20 : -20, i & 2 ? 10 : -10, i & 4 ? 30 : 0]));
  const indices = Uint32Array.from([0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]);
  s.transact('add', (d) => {
    d.nodes.m = { id: 'm', kind: 'mesh', name: 'Box', parentId: null, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] }, visible: true, locked: false, role: 'solid', color: '#00ff00', positions: packed(positions), indices: packed(indices) };
    d.rootIds.push('m');
  });
  const bar = (x: number): WantedText['regions'][number] => ({ outer: [[x, -4], [x + 2, -4], [x + 2, 4], [x, 4]], holes: [] }), plain = plainMesh(s.project.nodes.m as MeshNode)!;
  putTexts(s, 'm', textPart(textSurface(plain), plain, [{ id: 't', text: defaultTextSpec('ll', 'baloo-2', 'Baloo 2'), regions: [bar(-4), bar(2)], point: [0, -10, 15], normal: [0, -1, 0], turnDeg: 0, raised, depthMm: 1, colour: null }], { hex: '#00ff00', filamentId: null }).texted!, 'Text');
  const n = { ...(s.project.nodes.m as MeshNode), ...(mirrored && { filePrint: { marks: { mirrored: true } } as unknown as MeshNode['filePrint'] }) };
  return { n, s };
}
/** The painted area, by what it is painted with; `on` only counts where that holds. The corners of a mark are those of its triangle, the other way round when mirrored. */
function areas(n: MeshNode, marks: Marks, mirrored: boolean, on: (p: number[]) => boolean = () => true): Record<number, number> {
  const { positions: p, indices: x } = triangles(n), out: Record<number, number> = {};
  for (const [t, mark] of marks) {
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((d) => p[3 * x[3 * t + k]! + d]!)), q = mirrored ? c.reverse() : c;
    for (const { corners, state } of paintPieces(mark, 2)!) {
      const [a, b, e] = corners.map((w) => [0, 1, 2].map((d) => w[0] * q[0]![d]! + w[1] * q[1]![d]! + w[2] * q[2]![d]!)) as [number[], number[], number[]], u = b.map((v, d) => v - a[d]!), v = e.map((w, d) => w - a[d]!);
      if (on(a.map((w, d) => (w + b[d]! + e[d]!) / 3))) out[state] = (out[state] ?? 0) + Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
  }
  return out;
}

it.each([[false, true], [true, true], [false, false]])('keeps what was painted on a model round a text on it (mirrored: %s, raised: %s)', (mirrored, raised) => {
  const { n } = model(mirrored, raised);
  // The whole front with 1, but not where the letters are; what is elsewhere stays.
  const all = marksOnText(n, 'support', new Map([[0, '8'], [4, '4'], [5, '4']]));
  expect(all.get(0)).toBe('8');
  expect(areas(n, all, mirrored)[1]).toBeCloseTo(40 * 30 - 32, 3);
  // Painted in part: cut into four, the middle and one corner with 1, the others with nothing or 2.
  const mark = '40843', plain = { ...n, ...((p) => ({ positions: packed(p.positions), indices: packed(p.indices) }))(plainMesh(n)!), texts: undefined } as MeshNode, was = new Map([[4, mark], [5, mark]]);
  const now = marksOnText(n, 'support', was), clear = ([x, , z]: number[]) => !(Math.abs(x!) < 4.5 && Math.abs(z! - 15) < 4.5);
  const before = areas(plain, was, mirrored), after = areas(n, now, mirrored);
  expect(before[1]).toBeCloseTo(600, 3);
  // Nothing is lost but the 32 mm2 under the letters, and each stays where it was.
  expect(after[1]! + after[2]! + (after[0] ?? 0)).toBeGreaterThan(before[1]! + before[2]! - 33);
  expect(before[1]! - after[1]!).toBeGreaterThan(-1);
  expect(before[1]! - after[1]!).toBeLessThan(33);
  expect(Math.abs(before[2]! - after[2]!)).toBeLessThan(33);
  for (const part of [([x]: number[]) => x! < -10, ([x]: number[]) => x! > 10, ([, , z]: number[]) => z! < 8, ([, , z]: number[]) => z! > 22]) {
    const a = areas(plain, new Map([...was].map(([t]) => [t, split(mark, 5)])), mirrored, (p) => part(p) && clear(p)), b = areas(n, new Map([...now].map(([t, m]) => [t, split(m, 5)])), mirrored, (p) => part(p) && clear(p));
    for (const k of [1, 2]) expect(Math.abs((a[k] ?? 0) - (b[k] ?? 0))).toBeLessThan(8);
  }
});
/** The same painting in pieces as small as a 32nd of each side, to measure parts of it. */
function split(mark: string, times: number): string {
  let i = mark.length - 1;
  const cut = (d: string, left: number): string => (left > 0 ? cut(d, left - 1).repeat(4) + '3' : d), take = (left: number): string => { const d = mark[i--]!; return d === '3' ? [0, 1, 2, 3].map(() => take(left - 1)).reverse().join('') + '3' : cut(d, left); };
  return take(times);
}

it('writes them into the 3MF', () => {
  const { s } = model(false), mark: Marks = new Map([[4, '4'], [5, '4']]);
  s.transact('painted', (d) => { (d.nodes.m as MeshNode).filePrint = { at: [0, 0, 0], marks: { support: packMarks(mark) } } as unknown as MeshNode['filePrint']; });
  const { positions, indices } = triangles(s.project.nodes.m as MeshNode), plan = { ears: {}, partOf: [], helpers: [], copyOf: [] } as unknown as Parameters<typeof fileMeshes>[1];
  const out = fileMeshes(s.project, plan, new Map([['m', { positions, indices } as never]])).meshes.get('m')!, painted = out.marks!.get('paint_supports')!;
  expect(areas(s.project.nodes.m as MeshNode, new Map(painted), false)[1]).toBeCloseTo(40 * 30 - 32, 3);
});

it('keeps the painting round a hole for a screw too, beside letters that were there before it', async () => {
  const { n, s } = model(false, false), engine = await loadEngine(), { texts: _, ...bare } = n, whole = withoutHoles(bare)!;
  // Through the front, beside the bars.
  const h = { id: 'h', ...chosen(firstChoice('through', 'M4'), {}), own: false, point: [12, -10, 15] as [number, number, number], normal: [0, -1, 0] as [number, number, number], turnDeg: 0 }, gone = (sides: number) => (sides / 2) * 2.25 ** 2 * Math.sin((2 * Math.PI) / sides);
  putHoles(s, 'm', holePart(engine, whole, [h], { hex: '#00ff00', filamentId: null }).holed!, 'Hole');
  const now = s.project.nodes.m as MeshNode, all = marksOnText(now, 'support', new Map([[0, '8'], [4, '4'], [5, '4']]));
  expect(now.holes!.list).toHaveLength(1);
  expect(all.get(0)).toBe('8');
  const left = areas(now, all, false)[1]!;
  expect(left).toBeGreaterThan(40 * 30 - 32 - gone(400) - 0.01);
  expect(left).toBeLessThan(40 * 30 - 32 - gone(24));
});
