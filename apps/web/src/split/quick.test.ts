/** The quick preview of a plan: only what changed is made again, where the pieces go, and what stands in the view while the plan is cut. */
import { expect, it, vi } from 'vitest';
import { connect, packChoice, type Vec3 } from '@charm-studio/mesh';
import { sphere } from '../../../../packages/mesh/test/shapes';
import { BODY, quickPieces, skinOfPiece } from './quickPieces';
import { partTints, planTints, rgbOf } from './apart';
import { planFix } from './planFixJob';

vi.mock('../state/app', () => ({ toast: () => undefined }));
vi.stubGlobal('window', { setTimeout, clearTimeout });
const { placed, quickItems, quickShown } = await import('./quick');
const { lightPlanItem, partsChosen, planSpot, makeProject, partsToPrint, sheetInput, shownOf, useModel, workerForTest } = await import('./model');

const ball = connect(sphere(20, 40)), n = ball.indices.length / 3, mesh = { ...ball, source: Int32Array.from({ length: n }, (_, t) => t) };
const high = (t: number): number => [0, 1, 2].reduce((s, k) => s + ball.positions[3 * ball.indices[3 * t + k]! + 2]! / 3, 0);
const pick = (of: (z: number) => boolean): string => packChoice(mesh, Uint8Array.from({ length: n }, (_, t) => (of(high(t)) ? 1 : 0)));
const hat = pick((z) => z > 12), foot = pick((z) => z < -12), wide = pick((z) => z > 8);

it('makes every piece the first time, then only those a correction touched', () => {
  const first = quickPieces(mesh, [hat, foot], ['a', 'b'], null);
  expect(first.pieces.map((p) => p.id).sort()).toEqual(['a', 'b', BODY]);
  const next = quickPieces(mesh, [wide, foot], ['a', 'b'], first.held);
  expect(next.pieces.map((p) => p.id).sort()).toEqual(['a', BODY]);
  expect(next.ids.sort()).toEqual(['a', 'b', BODY]);
  expect(quickPieces(mesh, [wide, foot], ['a', 'b'], next.held).pieces).toEqual([]);
});
it('knows a part by its id: at another place in the plan it is the same, and one left out is on the body', () => {
  const first = quickPieces(mesh, [hat, foot], ['a', 'b'], null), turned = quickPieces(mesh, [foot, hat], ['b', 'a'], first.held);
  expect(turned.pieces).toEqual([]);
  const less = quickPieces(mesh, ['', hat], ['b', 'a'], turned.held);
  expect(less.pieces.map((p) => p.id)).toEqual([BODY]);
  expect(less.ids.sort()).toEqual(['a', BODY]);
});

it('shows a part that comes as several pieces as several, each with a way of its own to its skin', () => {
  const both = pick((z) => Math.abs(z) > 12), r = quickPieces(mesh, [both], ['a'], null), at = (p: { mesh: { positions: Float32Array } }): number => Math.sign(p.mesh.positions[2]!);
  expect(r.pieces.map((p) => p.id).sort()).toEqual(['a', 'a~2', BODY]);
  expect(r.ids.sort()).toEqual(['a', 'a~2', BODY]);
  const [one, two] = ['a', 'a~2'].map((id) => r.pieces.find((p) => p.id === id)!);
  expect(at(one!)).toBe(-at(two!));
  for (const p of [one!, two!]) {
    const skin = skinOfPiece(r.held, p.id)!;
    expect([...skin.keys()].filter((t) => skin[t])).toEqual([...p.mesh.source].filter((s) => s >= 0));
  }
  expect(skinOfPiece(r.held, 'a~3')).toBeUndefined();
  // Kept when only another part changes.
  const next = quickPieces(mesh, [both, pick((z) => Math.abs(z) < 2)], ['a', 'b'], r.held);
  expect(next.ids).toContain('a~2');
  expect(skinOfPiece(next.held, 'a~2')).toEqual(skinOfPiece(r.held, 'a~2'));
});
it('a click and a stroke on a piece pulled away reach its own skin, whatever stood before it when all was together', () => {
  // The foot seen from above: together, the hat is in the way.
  const { held } = quickPieces(mesh, [hat, foot], ['a', 'b'], null), ray = { from: [1, 1, 100] as Vec3, way: [0, 0, -1] as Vec3 }, up = { from: [1, 1, -100] as Vec3, way: [0, 0, 1] as Vec3 };
  const stroke = (part: number, r: typeof ray, on?: string) => planFix(mesh, [hat, foot], { kind: 'brush', part, add: false, eye: r.from, ways: [r.way], radiusMm: 3 }, null, () => { throw new Error('not asked'); }, [], on ? skinOfPiece(held, on) : undefined);
  // From above the foot shows its closing face: that is no skin, and nothing else is changed in its place.
  expect(() => stroke(1, ray, 'b')).toThrow('inside of the part');
  const less = stroke(1, up, 'b');
  expect(less.objects[0]).toBe(hat);
  expect(less.objects[1]).not.toBe(foot);
  // The body from below: the foot stood before it, and its closing face shows now.
  expect(() => stroke(0, up, BODY)).toThrow('inside of the part');
});
it('keeps the colours of the plan on the exact parts', () => {
  const tint = planTints(['a', 'b']), tints = partTints([{ key: '0.1', number: 2, tint: rgbOf(tint.get('b')!) }, { key: '0.2', number: 1 }]);
  expect(tints.get('0.1')).toBe('rgb(60,140,230)');
  expect(tints.get('0.2')).not.toBe(tints.get('0.1'));
});

const shape = { positions: new Float32Array(), normals: new Float32Array(), indices: new Uint32Array(), cut: { positions: new Float32Array(), indices: new Uint32Array() } };
const data = (key: string, min: Vec3, max: Vec3, out: Vec3 | null) => ({ key, volumeMm3: 1, min, max, picture: shape, out, open: 0 });
it('moves each piece the way it comes off and leaves the body', () => {
  const [body, up, side] = placed([data(BODY, [-10, -10, 0], [10, 10, 20], null), data('a', [-5, -5, 18], [5, 5, 26], [0, 0, 1]), data('b', [9, -2, 8], [15, 2, 12], null)]);
  expect(body!.way).toEqual([0, 0, 0]);
  expect(up!.way[2]).toBeGreaterThan(4);
  expect(side!.way[0]).toBeGreaterThan(4);
});
it('is not shown from the moment that the plan is another one', () => {
  const s = useModel.getState(), item = (id: string, on: boolean) => ({ id, on, object: id }), plan = (on: boolean) => ({ part: '0', items: [item('a', true), item('b', on)], shown: null }) as never, quick = { part: '0', pieces: [], masks: ['a', 'b'], colours: true, order: ['a', 'b'] };
  useModel.setState({ quick, plan: plan(true) });
  expect(quickShown(useModel.getState())).toBe(quick);
  useModel.setState({ plan: plan(false) });
  expect(quickShown(useModel.getState())).toBeNull();
  useModel.setState(s, true);
});
it('while a plan is cut, only a preview of what is cut is shown', () => {
  const s = useModel.getState(), item = (id: string, on: boolean) => ({ id, on, object: id }), plan = { part: '0', items: [item('a', true), item('b', false)], shown: null } as never;
  const old = { part: '0', pieces: [], masks: ['a', 'b'], colours: true, order: ['a', 'b'] }, right = { ...old, masks: ['a', ''], order: ['a'] };
  // “b” was unticked and “Cut it” pressed before the pieces without it were there.
  useModel.setState({ quick: old, plan: null, splitting: 'on', cutSoFar: { ready: {}, of: 1, shown: shownOf(plan) } });
  expect(quickShown(useModel.getState())).toBeNull();
  useModel.setState({ quick: right });
  expect(quickShown(useModel.getState())).toBe(right);
  // The same areas under other parts are another plan.
  useModel.setState({ quick: { ...right, order: ['b'] } });
  expect(quickShown(useModel.getState())).toBeNull();
  useModel.setState(s, true);
});
it('is there again when the pointer left a row before its area was drawn', async () => {
  const s = useModel.getState(), quick = { part: '0', pieces: [], masks: [''], colours: true, order: [] as string[] };
  let draw!: (v: unknown) => void, asked = 0;
  workerForTest({ planLit: () => { asked++; return new Promise((r) => { draw = r; }); }, planPiecesDone: async () => undefined } as never);
  useModel.setState({ quick, plan: { part: '0', items: [{ id: 'a', on: false, object: 'a' }], shown: null } as never });
  lightPlanItem(0);
  await vi.waitFor(() => expect(asked).toBe(1));
  lightPlanItem(null);
  draw({ positions: new Float32Array() });
  await new Promise((r) => setTimeout(r, 20));
  expect(useModel.getState().plan!.lit).toBeUndefined();
  useModel.setState(s, true);
});
it('lays the pieces free of each other, also as seen from the front', () => {
  // Two eyes and a sleeve that come off the same way, one before the other.
  const box = (key: string, at: Vec3, half: number, out: Vec3 | null) => { const positions = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((j) => [i, j])).flatMap(([i, j]) => [-1, 1].flatMap((k) => [at[0] + half * (i! / 4 - 1), at[1] + half * k, at[2] + half * (j! / 4 - 1)]))); return { ...data(key, at.map((v) => v - half) as Vec3, at.map((v) => v + half) as Vec3, out), picture: { ...shape, positions } }; };
  const list = placed([box(BODY, [0, 0, 0], 10, null), box('eye', [4, -10, 5], 1, [0.3, -1, 0]), box('eye2', [5, -12, 5], 1, [0.3, -1, 0]), box('sleeve', [12, 0, 5], 4, [1, 0, 0])]);
  // As the view looks at them: no point of one lies within 0.5 mm of a point of another.
  const front = [0.28, -1, 0.22], l = Math.hypot(...front), flat = Math.hypot(0.28, 1), eye = front.map((v) => v / l), right = [1 / flat, 0.28 / flat, 0], up = [eye[1]! * right[2]! - eye[2]! * right[1]!, eye[2]! * right[0]! - eye[0]! * right[2]!, eye[0]! * right[1]! - eye[1]! * right[0]!];
  const seen = list.map((p) => Array.from({ length: p.shape.positions.length / 3 }, (_, i) => { const q = [0, 1, 2].map((k) => p.shape.positions[3 * i + k]! + p.way[k]!); return [right, up].map((w) => w.reduce((s, v, k) => s + v * q[k]!, 0)); }));
  for (const [i, a] of seen.entries()) for (const b of seen.slice(i + 1)) expect(a.every((q) => b.every((o) => Math.hypot(q[0]! - o[0]!, q[1]! - o[1]!) > 0.5))).toBe(true);
});
it('gives way to the areas of the plan while a connector is chosen, as the model is faded then', () => {
  const s = useModel.getState(), quick = { part: '0', pieces: [], masks: [] as string[], colours: true, order: [] as string[] };
  useModel.setState({ quick, plan: { part: '0', items: [], shown: null } as never });
  expect(quickShown(useModel.getState())).toBe(quick);
  useModel.setState({ joinShown: { of: 0 } as never });
  expect(quickShown(useModel.getState())).toBeNull();
  useModel.setState({ joinShown: null });
  expect(quickShown(useModel.getState())).toBe(quick);
  useModel.setState(s, true);
});
it('a click on a piece selects its part, with Ctrl also others; those keep their colour, and a line is drawn on the whole model', () => {
  const s = useModel.getState(), piece = (id: string) => ({ id, shape, volumeMm3: 1, min: [0, 0, 0] as Vec3, max: [1, 1, 1] as Vec3, way: [0, 0, 0] as Vec3 }), item = (id: string) => ({ id, on: true, object: id, name: id });
  const quick = { part: '0', pieces: [piece(BODY), piece('a'), piece('b'), piece('b~2')], masks: ['a', 'b'], colours: true, order: ['a', 'b'] };
  useModel.setState({ quick, plan: { part: '0', items: [item('a'), item('b')], shown: null } as never });
  const tints = (): string[] => quickItems(useModel.getState(), quick).map((i) => i.tint), plain = tints(), click = (id: string | null, more = false): boolean => planSpot(id && `quick ${id}`, [0, 0, 0], [0, 0, 1], more, id ?? undefined), chosen = (): string[] => partsChosen(useModel.getState().plan!);
  // The second piece of a part that comes as two.
  expect(click('b~2')).toBe(true);
  expect(chosen()).toEqual(['b']);
  expect(tints().map((t, i) => t === plain[i])).toEqual([false, false, true, true]);
  click('a', true);
  expect(chosen()).toEqual(['b', 'a']);
  click(BODY);
  expect(chosen()).toEqual([BODY]);
  expect(tints().map((t, i) => t === plain[i])).toEqual([true, false, false, false]);
  useModel.setState((n) => ({ plan: { ...n.plan!, line: 'drawn' } }));
  expect(quickShown(useModel.getState())).toBeNull();
  useModel.setState((n) => ({ plan: { ...n.plan!, line: undefined } }));
  click(null);
  expect(chosen()).toEqual([]);
  useModel.setState(s, true);
});
it('puts the exact parts in the place of a piece once they are ready, and gives nothing of it away', async () => {
  const s = useModel.getState(), piece = (id: string) => ({ id, shape, volumeMm3: 1, min: [0, 0, 0] as Vec3, max: [1, 1, 1] as Vec3, way: [0, 0, id === 'a' ? 5 : 0] as Vec3 }), part = (key: string) => ({ key, shape, volumeMm3: 1, min: [0, 0, 0] as Vec3, max: [1, 1, 1] as Vec3, way: [9, 9, 9] as Vec3, number: 1 });
  const quick = { part: '0', pieces: [piece(BODY), piece('a'), piece('b')], masks: ['x', 'y'], colours: true, order: ['a', 'b'] };
  useModel.setState({ quick, splitting: 'on', cutSoFar: { ready: { a: ['0.1'] }, of: 2, shown: { part: '0', masks: ['x', 'y'], order: ['a', 'b'] } }, now: { parts: [part('0.1.2'), part('0.3')], cuts: [] } });
  const shown = quickShown(useModel.getState()), items = quickItems(useModel.getState(), shown!);
  expect(items.map((i) => i.id)).toEqual([`quick ${BODY}`, '0.1.2', 'quick b']);
  expect(items[1]!.way).toEqual([0, 0, 5]);
  await expect(partsToPrint({} as never)).rejects.toThrow('quick preview');
  await expect(sheetInput()).rejects.toThrow('quick preview');
  expect(await makeProject({} as never)).toBeNull();
  useModel.setState(s, true);
  expect(quickShown(useModel.getState())).toBeNull();
});
