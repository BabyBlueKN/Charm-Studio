/** The 3D Editor and the 3D Splitter with one model, through the app's own code with its workers: what is there is compared to the last triangle, and every design that is kept has to open again. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitterTestMeshes } from '@charm-studio/defaults';
import { triangles, transformToMatrix, validateProject, type Project } from '@charm-studio/document';
import { writeBinaryStl } from '@charm-studio/io';
import { LinkLibrary, ModelLibrary } from '@charm-studio/persistence';
import { readRecipe } from '../split/recipe';
import { ballObj } from '../split/testBall';
import { boxMesh, browserHere, openWindow as loadWindow, type Win } from './windows.testing';

const windowsHere = new Set<Win>();
function closeWindows(): void {
  for (const w of windowsHere) w.model.closeDeleted();
  windowsHere.clear();
}
beforeEach(() => { asked = 0; browserHere(); });
afterEach(closeWindows);

async function openWindow(session?: Storage): Promise<Win> {
  const w = await loadWindow(session);
  windowsHere.add(w);
  // Skip background suggestions for joining and supporting parts. Keep the real cuts and peg previews.
  w.inside.instead = { links: [], steady: { what: 'none' }, tilt: { worth: false, dome: false } };
  return w;
}

type Vec = [number, number, number];
/** A block 60 mm high that leans, no side like another: so a mirror and a turn show. */
const TOY = ((): Uint8Array => { const m = boxMesh([[0, 0, 0]], 1); return writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => { const [x, y, z] = [0, 1, 2].map((k) => m.positions[i - (i % 3) + k]!) as Vec; return [40 * x + 9 * x * y - 13 * z, 20 * y + 5 * x * z, 60 * z][i % 3]!; }) }]); })();
const doc = (w: Win): Project => w.app.docStore.project, model = (w: Win) => w.model.useModel.getState();
interface Shape { corners: number[][]; volume: number; triangles: number }
/** Triangles as they stand, whatever their order and place: each corner from the lowest one, and what is inside them. */
function shapeOf(list: { positions: ArrayLike<number>; indices: ArrayLike<number> }[]): Shape {
  const all = list.flatMap(({ positions: p, indices }) => Array.from(indices, (i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!])), low = [0, 1, 2].map((k) => Math.min(...all.map((c) => c[k]!)));
  const at = all.map((c) => c.map((v, k) => v - low[k]!));
  let volume = 0;
  for (let t = 0; t < at.length; t += 3) {
    const [a, b, c] = [at[t]!, at[t + 1]!, at[t + 2]!];
    volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
  }
  return { corners: [...new Map(at.map((c) => [c.join(), c])).values()], volume, triangles: at.length / 3 };
}
/** How far the corner of one that lies farthest from any corner of the other is from it, mm. No less than 1 when what is inside differs. */
function apart(a: Shape, b: Shape): number {
  const far = (x: Shape, y: Shape): number => Math.max(...x.corners.map((c) => Math.min(...y.corners.map((d) => Math.hypot(c[0]! - d[0]!, c[1]! - d[1]!, c[2]! - d[2]!)))));
  return Math.max(far(a, b), far(b, a), a.triangles === b.triangles && Math.abs(a.volume - b.volume) < 1e-4 * Math.abs(a.volume) + 0.01 ? 0 : 1);
}
const alike = (a: Shape, b: Shape): void => expect(apart(a, b)).toBeLessThan(0.001);
const inEditor = (p: Project, ids = p.rootIds.filter((id) => p.nodes[id]!.visible)): Shape => shapeOf(ids.flatMap((id) => {
  const n = p.nodes[id]!;
  if (n.kind !== 'mesh') return [];
  const m = transformToMatrix(n.transform), { positions, indices } = triangles(n), at = new Float32Array(positions.length);
  for (let i = 0; i < at.length; i += 3) for (let k = 0; k < 3; k++) at[i + k] = m[k]! * positions[i]! + m[4 + k]! * positions[i + 1]! + m[8 + k]! * positions[i + 2]! + m[12 + k]!;
  // Mirrored, the outside would be the inside.
  if (n.transform.mirror.filter(Boolean).length % 2) for (let t = 0; t < indices.length; t += 3) [indices[t], indices[t + 1]] = [indices[t + 1]!, indices[t]!];
  return [{ positions: at, indices }];
}));
const inSplitter = async (w: Win): Promise<Shape> => shapeOf((await w.model.bodiesNow())!);
const rest = async (w: Win): Promise<void> => {
  await w.shared.arrived();
  await w.model.quiet();
  await w.model.keptId();
  await vi.waitFor(() => expect([model(w).busy, model(w).keeping]).toEqual([null, false]), { timeout: 20_000, interval: 5 });
};
async function go(w: Win, tab: 'cookie' | 'editor' | 'splitter', use?: boolean): Promise<void> {
  w.bar.goToTab(tab);
  const stop = w.shared.useShared.subscribe((s) => { if (s.ask) { asked++; if (use !== undefined) s.ask.answer(use); } });
  await rest(w);
  stop();
  for (const p of [doc(w)]) validateProject(structuredClone(p));
}
let asked = 0;
async function toy(w: Win): Promise<void> {
  w.bar.goToTab('splitter');
  await w.model.openModelFile(new File([TOY.slice()], 'Toy.stl'));
  await rest(w);
}
async function cut(w: Win, share: number): Promise<void> {
  const was = model(w).now.parts.length;
  w.model.selectPart(model(w).now.parts[0]!.key);
  w.model.aim([0, 0, 1], share);
  await vi.waitFor(() => expect(model(w).places?.length).toBeGreaterThan(0), { timeout: 5_000, interval: 5 });
  await w.model.cutModel();
  await rest(w);
  expect(model(w).now.parts.length, model(w).problem ?? undefined).toBeGreaterThan(was);
}
/** Every design that is kept, read the way it is opened. */
async function kept(w: Win): Promise<Project[]> {
  await w.designs.keepDesign();
  await w.designs.allKept();
  return Promise.all((await w.designs.designs.list()).map(async (c) => (await w.designs.designs.open(c.id))!.project));
}
/** A window that has just loaded shows a design of My designs, or one of Your 3D models. */
async function show(w: Win, design: string | null, model: string | null): Promise<void> {
  if (design) {
    const d = (await w.designs.readDesign(design))!;
    w.ui.setAppTab('editor');
    w.tabs.onlyIn('editor');
    w.app.docStore.load(d.project);
    w.designs.openedDesign(d.link, true);
  } else if (model) {
    w.bar.goToTab('splitter');
    await w.model.openKeptModel(model);
  }
  await rest(w);
}
it.each([false, true])('warns after reloading Edit only if there was a fine picture (%s)', async (picture) => {
  const w = await openWindow(), { addMeshNodes } = await import('./meshNodes');
  w.bar.goToTab('editor');
  const p = w.doc.createProject(), bar = { ...boxMesh([[0, 0, 0]], 12), name: 'Bar', ...(picture && { hadPicture: true as const }) };
  addMeshNodes(p, [bar], [bar], 'Bar', 1, new Map([[bar, { of: '01'.repeat(6), colours: [{ hex: '#FF0000', filamentId: null }, { hex: '#0000FF', filamentId: null }] }]]));
  w.app.docStore.load(p);
  w.shared.openedFrom(p, new File([], 'bar.glb'), 1);
  w.doc.commands.resize(w.app.docStore, p.rootIds[0]!, [2, 2, 2]);
  await kept(w);
  const next = await openWindow(w.session);
  await show(next, (await next.designs.designs.list())[0]!.id, null);
  const expected = inEditor(doc(next));
  expect(expected.triangles).toBe(12);
  await go(next, 'splitter');
  alike(expected, await inSplitter(next));
  expect(next.app.useApp.getState().toasts.some((t) => t.text.includes('fine picture'))).toBe(picture);
});

const box = (w: Win, at: Vec): string => w.doc.commands.addPrimitive(w.app.docStore, 'box', { offset: at });

it.each([1, 6] as const)('reopens a cut OBJ at its saved surface height with recipe %i', async (version) => {
  const { positions, indices } = boxMesh([[0, 0, 0]], 20);
  const rows = (prefix: string, values: Float32Array | Uint32Array) =>
    Array.from({ length: values.length / 3 }, (_, i) => prefix + values.slice(3 * i, 3 * i + 3).join(' '));
  const data = new TextEncoder().encode([...rows('v ', positions), 'v 0 80 0', ...rows('f ', indices.map(i => i + 1))].join('\n'));
  const w = await openWindow();
  w.bar.goToTab('splitter');
  const steps = { tallMm: 100, turns: 1, cuts: [], names: {} };
  await w.model.openWith('a.obj', 'Box', data.buffer, version === 1 ? { ...steps, version } : () => ({ ...steps, version }));
  await rest(w);
  await cut(w, 0.4);
  const height = async (win: Win) => Math.max(...(await inSplitter(win)).corners.map(c => c[2]!));
  expect(await height(w)).toBe(version === 1 ? 25 : 100);
  const again = await openWindow();
  await show(again, null, model(w).id!);
  expect(model(again).now.parts).toHaveLength(2);
  alike(await inSplitter(w), await inSplitter(again));
});

/** Another window keeps another size of the first uncut model that is read here, in the moment after it was read. */
function savedMeanwhile(w: Win): void {
  const lib = w.model.modelLibrary, read = lib.open.bind(lib), other = new ModelLibrary();
  lib.open = async (id) => {
    const kept = await read(id), recipe = kept?.recipe as { tallMm: number; cuts: unknown[] } | undefined;
    if (kept && recipe && !recipe.cuts.length) {
      lib.open = read;
      await other.keep(id, { ...recipe, tallMm: recipe.tallMm * 0.7 }, {}, { rev: kept.rev });
    }
    return kept;
  };
}
/** The model a second time in the design, beside it. */
const again = (w: Win): string => w.doc.commands.duplicate(w.app.docStore, [doc(w).rootIds[0]!], [80 * doc(w).rootIds.length, 0, 0])[0]!;

type Mesh = Extract<Project['nodes'][string], { kind: 'mesh' }>;
const SETTINGS = ['support', 'brim', 'seam', 'ironing', 'filePrint'] as const;
const settingsOf = (n: Project['nodes'][string]): string => JSON.stringify(SETTINGS.map((k) => (k === 'support' && n[k] === 'off' ? null : n[k] ?? null)));
const PLAIN = JSON.stringify(SETTINGS.map(() => null));

it.each(['ready', 'cut'] as const)('reopens the model in %s after a reload of this window', async (step) => {
  const w = await openWindow();
  await toy(w);
  (await import('../split/side')).goToStep(step);
  (await import('./modelReload')).noteModel();
  const next = await openWindow(w.session), side = await import('../split/side');
  const stop = next.model.useModel.subscribe((s, was) => {
    if (s.phase === 'opening' && was.phase !== 'opening') side.firstStep();
  });
  await (await import('./modelReload')).restoreModel(() => false);
  stop();
  expect(next.model.modelInView()).toBe(true);
  expect(model(next).id).toBe(model(w).id);
  expect(side.useSide.getState()).toMatchObject({ step, wish: null });
  await go(next, 'editor');
  alike(inEditor(doc(next)), await inSplitter(next));
});

it('opening another file in the first window leaves the second worker alone', async () => {
  const first = await openWindow();
  await toy(first);
  const second = await openWindow();
  const { useReady } = await import('../split/ready');
  // Hold the automatic Prepare reply while the other window opens a file and cuts.
  let release!: () => void, started!: () => void;
  const checking = new Promise<void>((done) => { started = done; });
  const held = new Promise<void>((done) => { release = done; });
  second.inside.late = (job) => { if (job === 'look') { started(); return held; } };
  try {
    await toy(second);
    await checking;
    const before = await inSplitter(second), id = model(first).id;
    await toy(first);
    expect(model(first).id).not.toBe(id);
    alike(await inSplitter(second), before);
    alike(await inSplitter(first), before);
    await cut(first, 0.5);
    alike(await inSplitter(second), before);
  } finally { release(); }
  await vi.waitFor(() => expect(useReady.getState().look).toBeTruthy());
  await cut(second, 0.5);
});

it('keeps a view turned while the worker brings the model to Edit', async () => {
  const w = await openWindow();
  await toy(w);
  const seen = { target: [0, 0, 0], direction: [1, 0, 0], half: 40 } as const;
  let direction = [0, 1, 0];
  const setCameraView = vi.fn();
  w.app.viewportRef.current = { cameraView: () => ({ ...seen, direction }), setCameraView, setWorkplane: vi.fn(), setDropPreview: vi.fn(), setPlacing: vi.fn() } as unknown as NonNullable<typeof w.app.viewportRef.current>;
  w.inside.late = (job) => { if (job === 'nodes') direction = [0, 0, 1]; };
  w.ui.setAppTab('editor');
  await w.shared.toEditor({ target: [0, 0, 0], direction: [1, 0, 0], half: 40 });
  expect(doc(w).rootIds).toHaveLength(1);
  expect(direction).toEqual([0, 0, 1]);
  expect(setCameraView).not.toHaveBeenCalled();
});

it('remembers loose pegs for just the linked design on a reload directly into Edit', async () => {
  const w = await openWindow();
  await toy(w);
  await cut(w, 0.5);
  w.model.setAllJoints('peg');
  await rest(w);
  const parts = model(w).now.parts;
  w.model.setPegJoint(w.model.jointKey(parts[0]!.key, parts[1]!.key), { mode: 'on', loose: true });
  await rest(w);
  expect(model(w).joined?.pegs.length).toBeGreaterThan(0);
  await go(w, 'editor');
  const next = await openWindow(w.session);
  expect(model(next).phase).toBe('none');
  expect(await next.shared.savedLoosePegs(doc(w).id)).toBe(true);
  expect(await next.shared.savedLoosePegs('another')).toBe(false);
});

describe('what the fourth review found', () => {
  const tree = { support: 'tree', brim: 'ears', seam: 'back', ironing: 'top' } as const;
  const set = (w: Win, ids: string[], own: Partial<Mesh>): void => void w.app.docStore.transact('Settings', (d) => { for (const id of ids) Object.assign(d.nodes[id]!, own); });
  for (const [how, change] of [['cut', (w: Win) => cut(w, 0.3)], ['resized', async (w: Win) => { await w.model.resizeModel(40, 0); await rest(w); }]] as const) for (const which of [0, 1]) {
    it(`two models, number ${which + 1} with print settings of its own, ${how}: the design stays with them`, async () => {
      const w = await openWindow();
      await toy(w);
      await go(w, 'editor');
      again(w);
      const was = doc(w).rootIds, id = was[which]!;
      set(w, [id], tree);
      await go(w, 'splitter');
      await change(w);
      await go(w, 'editor');
      alike(inEditor(doc(w)), await inSplitter(w));
      const stays = (await kept(w)).find((p) => p.nodes[id])!;
      expect(stays.rootIds).toEqual(was);
      expect(stays.nodes[id]).toMatchObject(tree);
      expect(w.app.useApp.getState().toasts.some((t) => t.text.includes('has settings of its own'))).toBe(true);
    });
  }
  it('with the same settings on all, what comes back has them', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    again(w);
    const was = doc(w).rootIds, design = doc(w).id;
    set(w, [...was], tree);
    await go(w, 'splitter');
    await cut(w, 0.3);
    await go(w, 'editor');
    expect(doc(w).id).toBe(design);
    expect(doc(w).rootIds.length).toBeGreaterThan(1);
    for (const id of doc(w).rootIds) { expect(was).not.toContain(id); expect(doc(w).nodes[id]).toMatchObject(tree); }
  });
  it('settings given to one model while the 3D Splitter has it are on both its halves', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    const design = doc(w).id;
    set(w, [doc(w).rootIds[0]!], tree);
    await go(w, 'splitter');
    await cut(w, 0.3);
    await go(w, 'editor');
    expect(doc(w).id).toBe(design);
    expect(doc(w).rootIds.map((id) => settingsOf(doc(w).nodes[id]!))).toEqual(doc(w).rootIds.map(() => settingsOf(tree as unknown as Mesh)));
  });
});

describe('what the third review found', () => {
  for (const [how, change] of [['cut', (w: Win) => cut(w, 0.3)], ['resized', async (w: Win) => { await w.model.resizeModel(40, 0); await rest(w); }]] as const) {
    it(`two models of the 3D Editor, ${how} in the 3D Splitter, come back once`, async () => {
      const w = await openWindow();
      await toy(w);
      await go(w, 'editor');
      again(w);
      await go(w, 'splitter');
      await change(w);
      await go(w, 'editor');
      alike(inEditor(doc(w)), await inSplitter(w));
    });
    for (const [what, step] of [['renamed', (n: Project['nodes'][string]) => { n.name = 'Mine'; }], ['hidden', (n: Project['nodes'][string]) => { n.visible = false; }]] as const) for (const which of [0, 1]) {
      it(`two models, number ${which + 1} ${what} since and both ${how}: the design stays, and what comes is beside it`, async () => {
        const w = await openWindow();
        await toy(w);
        await go(w, 'editor');
        again(w);
        await go(w, 'splitter');
        await go(w, 'editor');
        const id = doc(w).rootIds[which]!, both = doc(w).rootIds;
        w.app.docStore.transact('Change', (d) => step(d.nodes[id]!));
        const node = structuredClone(doc(w).nodes[id]!);
        await go(w, 'splitter');
        await change(w);
        await go(w, 'editor');
        alike(inEditor(doc(w)), await inSplitter(w));
        const stays = (await kept(w)).find((p) => p.nodes[id])!;
        expect(stays.rootIds).toEqual(both);
        expect(stays.nodes[id]).toEqual(node);
      });
    }
  }
  it('another window keeps another size while the model of before is opened again', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    const plain = inEditor(doc(w));
    w.app.docStore.transact('Mirror', (d) => { d.nodes[d.rootIds[0]!]!.transform.mirror = [true, false, false]; });
    await go(w, 'splitter');
    await go(w, 'editor');
    w.app.docStore.undo();
    savedMeanwhile(w);
    await go(w, 'splitter', true);
    alike(await inSplitter(w), plain);
    await go(w, 'editor');
    alike(inEditor(doc(w)), await inSplitter(w));
  });
});

describe('what the second review found', () => {
  it('a group of own shapes beside the model is not taken apart by what comes back', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    const a = box(w, [100, 0, 0]), b = box(w, [130, 0, 0]), group = w.doc.commands.group(w.app.docStore, [a, b]);
    await go(w, 'splitter');
    await cut(w, 0.2);
    await go(w, 'editor');
    const all = await kept(w);
    expect(all.some((p) => p.rootIds.includes(group) && p.nodes[a] && p.nodes[b])).toBe(true);
    alike(inEditor(doc(w)), await inSplitter(w));
  });
  it('a mirror taken back with Undo is taken back in the 3D Splitter', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    const plain = inEditor(doc(w));
    w.app.docStore.transact('Mirror', (d) => { d.nodes[d.rootIds[0]!]!.transform.mirror = [true, false, false]; });
    const mirrored = inEditor(doc(w));
    expect(apart(mirrored, plain)).toBeGreaterThan(1);
    await go(w, 'splitter');
    alike(await inSplitter(w), mirrored);
    await go(w, 'editor');
    w.app.docStore.undo();
    alike(inEditor(doc(w)), plain);
    await go(w, 'splitter', true);
    alike(await inSplitter(w), plain);
  });
  it('a hidden part is in the changed shape, and so is a hidden shape that was in it before; both stay hidden in the design', async () => {
    const w = await openWindow();
    await toy(w);
    await cut(w, 0.4);
    await go(w, 'editor');
    const [half] = doc(w).rootIds, first = box(w, [100, 0, 0]), hide = (id: string): void => void w.app.docStore.transact('Hide', (d) => { d.nodes[id]!.visible = false; });
    /** All of these, also what is hidden, and the exact shapes as the kernel here makes them. */
    const whole = (p: Project, ids: string[]): Shape => shapeOf(ids.flatMap((id) => {
      const n = p.nodes[id]!, m = transformToMatrix(n.transform);
      if (n.kind !== 'mesh') return [boxMesh([[...n.transform.position]], 10)];
      const { positions: q, indices } = triangles(n);
      return [{ positions: Float32Array.from(q, (_, i) => { const at = i - (i % 3), k = i % 3; return m[k]! * q[at]! + m[4 + k]! * q[at + 1]! + m[8 + k]! * q[at + 2]! + m[12 + k]!; }), indices }];
    }));
    hide(half!);
    let p = doc(w);
    await go(w, 'splitter', true);
    alike(await inSplitter(w), whole(p, p.rootIds));
    await go(w, 'editor');
    expect(doc(w).nodes[half!]!.visible).toBe(false);
    hide(first);
    const second = box(w, [140, 0, 0]), never = box(w, [180, 0, 0]);
    hide(never);
    p = doc(w);
    await go(w, 'splitter', true);
    alike(await inSplitter(w), whole(p, p.rootIds.filter((id) => id !== never)));
    await go(w, 'editor');
    expect([half, first, second, never].map((id) => doc(w).nodes[id!]?.visible)).toEqual([false, false, true, false]);
  });
  it('a half that got room for the other in Edit goes to the 3D Splitter so, beside that one', async () => {
    const w = await openWindow();
    await toy(w);
    await cut(w, 0.5);
    const halves = await inSplitter(w);
    await go(w, 'editor');
    const [a, b] = doc(w).rootIds as [string, string], n = (id: string): Mesh => doc(w).nodes[id] as Mesh;
    // The other one was moved 4 mm into it.
    const down = n(b).transform.position[2] > n(a).transform.position[2] ? -4 : 4;
    w.doc.commands.setTransform(w.app.docStore, b, { ...n(b).transform, position: [n(b).transform.position[0], n(b).transform.position[1], n(b).transform.position[2] + down] });
    const { mat4 } = await import('@charm-studio/core'), { worldMatrix } = await import('@charm-studio/document'), { roomWork } = await import('./joinWork'), { loadEngine } = await import('@charm-studio/mesh');
    const part = (id: string) => ({ name: n(id).name, hole: false, skin: { positions: n(id).positions, indices: n(id).indices }, painted: { color: n(id).color, filamentId: n(id).filamentId }, at: id === a ? null : [...mat4.multiply(mat4.invertRigid(worldMatrix(doc(w), a)), worldMatrix(doc(w), b))] });
    const made = roomWork(await loadEngine(), [part(a), part(b)], null);
    if ('refused' in made) throw new Error(made.why);
    w.doc.commands.reshapeModel(w.app.docStore, a, made, 'Make room');
    const shown = inEditor(doc(w));
    expect(halves.volume - shown.volume).toBeGreaterThan(1000);
    await go(w, 'splitter', true);
    const there = await inSplitter(w);
    expect([there.triangles, Math.round(there.volume)]).toEqual([shown.triangles, Math.round(shown.volume)]);
  });
  it('a hole beside the model stays', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    const hole = box(w, [100, 0, 0]);
    w.doc.commands.setRole(w.app.docStore, [hole], 'hole');
    await go(w, 'splitter');
    await cut(w, 0.2);
    await go(w, 'editor');
    expect((await kept(w)).some((p) => p.rootIds.includes(hole))).toBe(true);
    expect(doc(w).rootIds).toContain(hole);
  });
  it('what an older browser tab knows does not replace what a newer one wrote', async () => {
    const one = await openWindow();
    await toy(one);
    await go(one, 'editor');
    const id = model(one).id!;
    await one.designs.keepDesign();
    const two = await openWindow();
    two.ui.setAppTab('editor');
    const d = (await two.designs.readDesign(one.designs.openDesignId()!))!;
    two.app.docStore.load(d.project);
    two.designs.openedDesign(d.link, true);
    await go(two, 'splitter');
    expect(model(two).id).toBe(id);
    // The first one cuts, the second one too: that is a copy from then on.
    await go(one, 'splitter');
    await cut(one, 0.2);
    await cut(two, 0.7);
    const copy = model(two).id!;
    expect(copy).not.toBe(id);
    await go(two, 'editor');
    const { rev } = (await links())[doc(two).id]!;
    await go(one, 'editor');
    expect((await links())[doc(two).id]).toEqual({ model: copy, rev });
    const next = await openWindow(), last = (await two.designs.designs.list()).map((c) => c.id);
    for (const c of last) {
      const p = (await next.designs.readDesign(c))!;
      next.ui.setAppTab('editor');
      next.app.docStore.load(p.project);
      next.designs.openedDesign(p.link, true);
      asked = 0;
      const was = inEditor(doc(next));
      await go(next, 'splitter', false);
      if (!asked) alike(await inSplitter(next), was);
      await go(next, 'editor');
    }
    expect((await links())[doc(two).id]!.model).toBe(copy);
  });
  it('a name given while a model comes in stays', async () => {
    const w = await openWindow();
    await toy(w);
    await cut(w, 0.2);
    await go(w, 'editor');
    await go(w, 'splitter');
    await cut(w, 0.6);
    const was = w.tabs.useTabs.getState().tabs.length;
    let named = '';
    w.inside.late = (job) => { if (job === 'nodes' && !named) { named = doc(w).rootIds[0]!; w.doc.commands.rename(w.app.docStore, named, 'Mine'); } };
    await go(w, 'editor');
    w.inside.late = null;
    expect((await kept(w)).some((p) => p.nodes[named]?.name === 'Mine')).toBe(true);
    expect(w.tabs.useTabs.getState().tabs.length).toBe(was + 1);
  });
  it('a model made very small opens again', async () => {
    const w = await openWindow();
    await toy(w);
    await go(w, 'editor');
    w.doc.commands.resize(w.app.docStore, doc(w).rootIds[0]!, [1 / 2000, 1 / 2000, 1 / 2000]);
    await go(w, 'splitter');
    const id = model(w).id!, stored = (await w.model.modelLibrary.open(id))!;
    expect(readRecipe(stored.recipe)).not.toBeNull();
    expect(model(w).tallMm).toBeCloseTo(0.03, 6);
  });
  it('a cookie design does not come along to the 3D Editor by way of the 3D Splitter', async () => {
    const w = await openWindow();
    w.ui.setAppTab('cookie');
    w.tabs.enterWorkspace('cookie');
    const id = box(w, [0, 0, 0]);
    await go(w, 'splitter');
    await go(w, 'editor');
    expect(doc(w).rootIds).not.toContain(id);
    await go(w, 'cookie');
    expect(doc(w).rootIds).toContain(id);
    // One of the 3D Editor is in the 3D Splitter too, but not in Cookie Cutter.
    await go(w, 'editor');
    const own = box(w, [0, 0, 0]);
    await go(w, 'splitter');
    expect(doc(w).rootIds).toEqual([own]);
    await go(w, 'cookie');
    expect(doc(w).rootIds).toEqual([id]);
  });
  it('a closed model is let go of', async () => {
    const w = await openWindow();
    for (let i = 0; i < 3; i++) {
      await toy(w);
      await go(w, 'editor');
      await go(w, 'splitter');
      w.model.leaveLook({} as never);
      w.model.closeModel();
      await vi.waitFor(() => expect(w.model.stillHeld()).toEqual({ look: false, places: 0 }), { timeout: 5000 });
    }
  });
});
/** The model that is written down for each design, and the mark of that writing. */
const links = async (): Promise<Record<string, { model: string; rev: string }>> => Object.fromEntries((await new LinkLibrary().all()).map((l) => [l.project, { model: (l.link as { model: string }).model, rev: l.rev }]));

/** The same numbers each time for the same `seed`. */
function dice(seed: number): (n: number) => number {
  let a = seed * 0x9e3779b1;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}
const seenAs = (n: Project['nodes'][string]): string => `${n.id} ${n.transform.mirror.join()}`;
/** What is kept in the browser: each design by its place in My designs, and how many cuts each model has. */
async function all(w: Win): Promise<{ designs: Map<string, Project>; cuts: Map<string, number> }> {
  if (doc(w).rootIds.length) await w.designs.keepDesign();
  await w.designs.allKept();
  const designs = new Map<string, Project>(), cuts = new Map<string, number>();
  // Read the way they are opened: one that is damaged stops here.
  for (const c of await w.designs.designs.list()) designs.set(c.id, (await w.designs.designs.open(c.id))!.project);
  for (const c of await w.model.modelLibrary.list()) {
    const r = readRecipe((await w.model.modelLibrary.open(c.id))!.recipe);
    expect(r, 'a kept model that cannot be read').not.toBeNull();
    cuts.set(c.id, r!.cuts.length);
  }
  return { designs, cuts };
}

describe('a plan of parts', () => {
  // Replay cuts the model again on every reload and redo. Keep the four colored knobs on a smaller ball.
  const planBall = ballObj(splitterTestMeshes.planScale, 12);
  const planned = async (many = 2): Promise<Win> => {
    const w = await openWindow();
    // The plan uses its own roughness check. Skip the separate repair suggestions.
    w.inside.instead = { ...w.inside.instead, readyLook: null };
    w.bar.goToTab('splitter');
    await w.model.openModelFile(new File([planBall], 'Ball.obj'));
    await rest(w);
    await vi.waitFor(() => expect(model(w).rough).not.toBeNull(), { timeout: 20_000, interval: 5 });
    await w.model.planParts(8, { name: 'plate', widthMm: 256, depthMm: 256, heightMm: 256 });
    let on = 0;
    model(w).plan!.items.forEach((i, k) => w.model.setPlanItem(k, { on: i.kind !== 'plane' && !!i.object && on++ < many }));
    return w;
  };
  const asks = (w: Win): boolean => w.outstanding.some((f) => f()), looks = (w: Win): string[] => model(w).now.parts.map((p) => `${p.key} ${p.number} ${p.tint}`);
  it('its quick preview never goes to the 3D Editor: the uncut model does', async () => {
    const w = await planned(), whole = await inSplitter(w), { part, items } = model(w).plan!, { cuts } = model(w).now, shape = model(w).now.parts[0]!.shape;
    w.model.useModel.setState({ quick: { part, order: items.map((i) => i.id), masks: [], colours: true, pieces: ['a', 'b'].map((id) => ({ id, shape, volumeMm3: 1, min: [0, 0, 0], max: [1, 1, 1], way: [0, 0, 1] })) } });
    await go(w, 'editor');
    expect(doc(w).rootIds).toHaveLength(1);
    alike(inEditor(doc(w)), whole);
    expect(model(w).now.cuts).toEqual(cuts);
  }, 120_000);
  it('a plan that can be made again only in part is still one step, and Redo keeps the cuts that wait', async () => {
    const w = await planned(3);
    await w.model.cutPlan();
    await rest(w);
    const { id } = model(w), all = JSON.stringify(model(w).now.cuts), next = await openWindow(), jobs = next.inside.jobs.model, cutOut = jobs['cutOut']!;
    let n = 0;
    jobs['cutOut'] = (...a) => { if (++n > 2) throw new Error('not this time'); return cutOut(...a); };
    await show(next, null, id);
    const made = model(next).now.cuts.length, kept = async (): Promise<string> => JSON.stringify(((await next.model.modelLibrary.open(id!))!.recipe as { cuts: unknown[] }).cuts);
    expect(made).toBe(2);
    expect([model(next).past.length, model(next).rest.length > 0, await kept()]).toEqual([1, true, all]);
    next.model.undoModel();
    await rest(next);
    expect([model(next).now.parts.length, model(next).rest.length, await kept()]).toEqual([1, 0, '[]']);
    next.model.redoModel();
    await rest(next);
    expect([model(next).now.cuts.length, model(next).rest.length > 0, await kept()]).toEqual([made, true, all]);
  }, 240_000);
  it('filaments chosen before and after it are steps of their own, and the plan stays one between them', async () => {
    const w = await planned(), { items } = model(w).plan!, most = (): number | undefined => model(w).paint.most;
    // The model was made smooth for the plan, and filaments were chosen after that.
    w.model.changePaint({ on: true, most: 5 });
    w.model.useModel.setState((n) => ({ plan: { ...n.plan!, items, after: n.now } }));
    const before = model(w).past.length;
    await w.model.cutPlan();
    await rest(w);
    const parts = model(w).now.parts.length;
    expect(parts).toBeGreaterThan(2);
    expect(model(w).past).toHaveLength(before + 1);
    w.model.changePaint({ most: 3 });
    await rest(w);
    const is = (): unknown[] => [model(w).now.parts.length, !!model(w).paint.on, most()], seen = [is()];
    for (let i = 0; i < 3; i++) { w.model.undoModel(); await rest(w); seen.push(is()); }
    const steps = [[parts, true, 3], [parts, true, 5], [1, true, 5], [1, false, undefined]];
    expect(seen).toEqual(steps);
    const again = [is()];
    for (let i = 0; i < 3; i++) { w.model.redoModel(); await rest(w); again.push(is()); }
    expect(again).toEqual([...steps].reverse());
    // Opened again: the plan is one step, with the filaments chosen last.
    const next = await openWindow();
    await show(next, null, model(w).id);
    expect([model(next).now.parts.length, model(next).past.length, model(next).paint.most]).toEqual([parts, 1, 3]);
    next.model.undoModel();
    await rest(next);
    expect([model(next).now.parts.length, model(next).paint.most]).toEqual([1, 3]);
  }, 240_000);
  it('while it is cut the browser asks, and the 3D Editor waits for all of it; numbers and colors come back with Undo, the other tab and opening again', async () => {
    const w = await planned(), cutting = w.model.cutPlan(), counts: number[] = [], questions: boolean[] = [];
    const stop = w.model.useModel.subscribe((s) => { counts.push(s.now.parts.length); if (w.model.cuttingPlan()) questions.push(asks(w)); });
    w.bar.goToTab('editor');
    await cutting;
    await rest(w);
    stop();
    const were = looks(w), parts = were.length, { id } = model(w);
    expect(parts).toBeGreaterThan(2);
    expect(counts).toContain(2); // there was something half done
    expect(questions.length).toBeGreaterThan(0);
    expect([questions.includes(false), w.model.cuttingPlan(), asks(w)]).toEqual([false, false, false]);
    expect(doc(w).rootIds).toHaveLength(parts);
    expect(model(w).now.parts.some((p) => p.tint)).toBe(true);
    await go(w, 'splitter');
    expect(looks(w)).toEqual(were);
    // The plan is one step: no half of it is ever there, stored or in the other tab.
    const cuts = async (of: Win): Promise<number> => ((await of.model.modelLibrary.open(id!))!.recipe as { cuts: unknown[] }).cuts.length, all = model(w).now.cuts.length;
    expect(all).toBeGreaterThan(1);
    const once = async (of: Win): Promise<void> => {
      of.model.undoModel();
      await rest(of);
      expect([model(of).now.parts.length, model(of).past.length, model(of).future.length, await cuts(of)]).toEqual([1, 0, 1, 0]);
      of.model.redoModel();
      await rest(of);
      expect([model(of).past.length, model(of).future.length, await cuts(of)]).toEqual([1, 0, all]);
      expect(looks(of)).toEqual(were);
    };
    await once(w);
    // What the parts were cut from on the way is still known, to say how they go together.
    const way = (of: Win): string[] => [...new Map(of.model.partsThen(model(of)).map((p) => [p.key, p])).keys()].sort(), from = way(w);
    for (const c of model(w).now.cuts) expect(from).toContain(c.part);
    await go(w, 'editor');
    expect(doc(w).rootIds).toHaveLength(parts);
    const next = await openWindow();
    await show(next, null, id);
    expect(looks(next)).toEqual(were);
    expect(way(next)).toEqual(from);
    await once(next);
  }, 240_000);
});

it('how the colors of the parts are cleaned goes along to the 3D Editor and back, with Undo, a reload and the question before closing', async () => {
  const w = await openWindow(), { put } = IDBObjectStore.prototype;
  w.bar.goToTab('splitter');
  await w.model.openModelFile(new File([ballObj(1, 24).slice()], 'Ball.obj'));
  await rest(w);
  await cut(w, 0.5);
  /** How many colours each part has in the 3D Editor. */
  const colours = (): number[] => doc(w).rootIds.map((id) => new Set([(doc(w).nodes[id] as Mesh).filamentId, ...((doc(w).nodes[id] as Mesh).paint?.colours.map((c) => c.filamentId) ?? [])]).size);
  const asks = (): boolean => w.outstanding.some((f) => f()), none = { on: false, one: [] }, choose = async (to: { on: boolean; one: string[] }): Promise<void> => { w.model.chooseTidy(to); await rest(w); };
  await choose(none);
  await go(w, 'editor');
  const were = colours(), { id } = doc(w), at = model(w).now.parts.findIndex((_, i) => were[i]! > 1), key = model(w).now.parts[at]!.key;
  expect(at).toBeGreaterThanOrEqual(0);
  await go(w, 'splitter');
  // Kept in no store: the browser asks, although no cut changed.
  IDBObjectStore.prototype.put = () => { throw new DOMException('no room', 'QuotaExceededError'); };
  try {
    w.model.chooseTidy({ on: false, one: [key] });
    await vi.waitFor(() => expect(model(w)).toMatchObject({ keeping: false, unsaved: true }), { timeout: 20_000, interval: 5 });
    expect(asks()).toBe(true);
  } finally { IDBObjectStore.prototype.put = put; }
  await go(w, 'editor');
  expect([doc(w).id, colours()]).toEqual([id, were.map((n, i) => (i === at ? 1 : n))]);
  // Nothing was changed in the 3D Editor: the split and its choice are there as they were left.
  await go(w, 'splitter');
  expect([model(w).now.parts.length, model(w).tidyColours]).toEqual([were.length, { on: false, one: [key] }]);
  w.model.undoModel();
  await rest(w);
  expect([model(w).tidyColours, asks()]).toEqual([none, false]);
  await go(w, 'editor');
  expect(colours()).toEqual(were);
  await go(w, 'splitter');
  w.model.redoModel();
  await rest(w);
  const next = await openWindow();
  await show(next, null, model(w).id!);
  expect(model(next).tidyColours).toEqual({ on: false, one: [key] });
}, 120_000);

describe('a model painted with filaments', () => {
  const RED = { productId: 'GFA00', colour: 'Red', hex: '#c12e1f' }, BLUE = { productId: 'GFA00', colour: 'Blue', hex: '#0a2989' };
  const ball = async (): Promise<Win> => {
    const w = await openWindow();
    w.bar.goToTab('splitter');
    await w.model.openModelFile(new File([ballObj(1, 24).slice()], 'Ball.obj'));
    await rest(w);
    return w;
  };
  const put = async (w: Win, keys: string[], spool: typeof RED | null): Promise<void> => { expect(await w.paint.setPartColour(keys, spool)).toBe('done'); await rest(w); };
  /** The filaments of each part in the 3D Editor, by name. */
  const names = (w: Win): string[][] => doc(w).rootIds.map((id) => {
    const n = doc(w).nodes[id] as Mesh, of = (f: string | null | undefined): string => { const s = doc(w).printing.filaments.find((x) => x.id === f)!; return `${s.productId} ${s.colourName}`; };
    return [...new Set([of(n.filamentId), ...(n.paint?.colours.map((c) => of(c.filamentId)) ?? [])])].sort();
  });
  const hand = (w: Win): string => JSON.stringify(model(w).paint);

  it('has the same filaments in the 3D Editor, before and after a split, and nothing is lost on the way back', async () => {
    const w = await ball();
    await go(w, 'editor');
    const plain = names(w), { id } = doc(w);
    expect(plain[0]!.length).toBeGreaterThan(1);
    await go(w, 'splitter');
    await put(w, ['0'], RED);
    const whole = hand(w);
    await go(w, 'editor');
    expect([doc(w).id, names(w)]).toEqual([id, [['GFA00 Red']]]);
    await go(w, 'splitter');
    expect(hand(w)).toBe(whole);
    await cut(w, 0.5);
    const { parts } = model(w).now;
    await put(w, [parts[1]!.key], BLUE);
    const split = hand(w);
    await go(w, 'editor');
    expect([doc(w).id, names(w)]).toEqual([id, parts.map((_, i) => [i === 1 ? 'GFA00 Blue' : 'GFA00 Red'])]);
    const before = asked;
    await go(w, 'splitter');
    expect([hand(w), model(w).now.parts.length, asked]).toEqual([split, parts.length, before]);
    // Undo there is seen in the 3D Editor too, and after a reload the two still know each other.
    w.model.undoModel();
    await rest(w);
    await go(w, 'editor');
    expect(names(w)).toEqual(parts.map(() => ['GFA00 Red']));
    const [design] = await w.designs.keepDesign().then(() => w.designs.allKept()).then(() => w.designs.designs.list()), next = await openWindow();
    await show(next, design!.id, null);
    await go(next, 'splitter');
    expect([hand(next), model(next).now.parts.length]).toEqual([hand(w), parts.length]);
    await go(next, 'editor');
    expect(names(next)).toEqual(parts.map(() => ['GFA00 Red']));
  }, 240_000);

  it('Undo in the 3D Editor takes the filaments back in the 3D Splitter too', async () => {
    const w = await ball();
    await go(w, 'editor');
    const plain = names(w);
    await go(w, 'splitter');
    await put(w, ['0'], RED);
    await go(w, 'editor');
    w.app.docStore.undo();
    expect(names(w)).toEqual(plain);
    await go(w, 'splitter');
    expect(hand(w)).toBe('{}');
    await go(w, 'editor');
    expect(names(w)).toEqual(plain);
  }, 120_000);

  it('keeps them when it is resized in the 3D Editor, whole or as the changed shape of a split', async () => {
    const w = await ball(), half = (): void => {
      for (const id of doc(w).rootIds) w.doc.commands.resize(w.app.docStore, id, [0.5, 0.5, 0.5]);
      w.app.docStore.transact('Closer', (d) => { for (const id of d.rootIds) { const { position } = d.nodes[id]!.transform; for (let k = 0; k < 3; k++) position[k] = position[k]! / 2; } });
    };
    await put(w, ['0'], RED);
    const { tallMm } = model(w), was = hand(w);
    await go(w, 'editor');
    half();
    await go(w, 'splitter');
    expect([model(w).tallMm, hand(w)]).toEqual([expect.closeTo(tallMm / 2, 1), was]);
    await cut(w, 0.5);
    await go(w, 'editor');
    half();
    await go(w, 'splitter', true);
    expect([model(w).now.parts.length, model(w).tallMm, hand(w)]).toEqual([1, expect.closeTo(tallMm / 4, 1), was]);
    // Painted on a part, it can only be kept by taking the shape with its colours.
    await cut(w, 0.5);
    await put(w, [model(w).now.parts[1]!.key], BLUE);
    await go(w, 'editor');
    expect(names(w)).toContainEqual(['GFA00 Blue']);
    half();
    await go(w, 'splitter', true);
    const rgb = (await w.model.bodiesNow())!.map((x) => x.rgb!), seen = new Set(rgb.flatMap((c) => Array.from({ length: c.length / 3 }, (_, t) => c.slice(3 * t, 3 * t + 3).join())));
    expect([model(w).now.parts.length, seen]).toEqual([1, new Set([RED, BLUE].map(({ hex }) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join()))]);
  }, 240_000);

  it('a filament of the very same color but another name is the other one in the 3D Editor too, and a filament chosen there is not replaced without a word', async () => {
    const w = await ball(), cat = (await import('@charm-studio/catalog/bambu')).bambuCatalog;
    const all = cat.filaments.flatMap((p) => p.colours.map((c) => ({ productId: p.id, colour: c.name, hex: c.hex[0]!.toLowerCase() }))), a = all.find((x) => all.some((y) => y.productId !== x.productId && y.hex === x.hex))!, b = all.find((y) => y.productId !== a.productId && y.hex === a.hex)!;
    await cut(w, 0.5);
    const keys = model(w).now.parts.map((p) => p.key), nameOf = (s: typeof a): string => `${s.productId} ${s.colour}`;
    await put(w, keys, a);
    await go(w, 'editor');
    expect(names(w)).toEqual(keys.map(() => [nameOf(a)]));
    await go(w, 'splitter');
    await put(w, [keys[1]!], b);
    await go(w, 'editor');
    expect(names(w)).toEqual(keys.map((_, i) => [nameOf(i === 1 ? b : a)]));
    // The next change still comes into the same design.
    const { id } = doc(w);
    await go(w, 'splitter');
    await put(w, [keys[0]!], RED);
    await go(w, 'editor');
    expect([doc(w).id, names(w)[0]]).toEqual([id, ['GFA00 Red']]);
    // Another filament chosen in the 3D Editor, and then the model painted anew: both stay.
    const mine = { ...doc(w).printing.filaments[0]!, id: 'mine', colourName: 'Mine' };
    w.app.docStore.transact('Filament', (d) => { d.printing.filaments.push(mine); const n = d.nodes[d.rootIds[0]!] as Mesh; n.filamentId = 'mine'; if (n.paint) n.paint.colours[0]!.filamentId = 'mine'; });
    const before = asked;
    await go(w, 'splitter', false);
    expect(asked).toBe(before + 1);
    await put(w, [keys[0]!], BLUE);
    await go(w, 'editor');
    expect([doc(w).id === id, names(w)[0]]).toEqual([false, ['GFA00 Blue']]);
    expect((await kept(w)).some((p) => p.printing.filaments.some((f) => f.colourName === 'Mine'))).toBe(true);
  }, 240_000);

  type Roll = typeof RED;
  const rolls = async (): Promise<Roll[]> => (await import('@charm-studio/catalog/bambu')).bambuCatalog.filaments.flatMap((p) => p.colours.map((c) => ({ productId: p.id, colour: c.name, hex: c.hex[0]!.toLowerCase() })));
  /** Two products of the very same colour. */
  const twins = async (): Promise<[Roll, Roll]> => { const all = await rolls(), a = all.find((x) => all.some((y) => y.productId !== x.productId && y.hex === x.hex))!; return [a, all.find((y) => y.productId !== a.productId && y.hex === a.hex)!]; };
  const nameOf = (s: Roll): string => `${s.productId} ${s.colour}`;

  it('painted again and again, the design keeps no filament that nothing uses, but all that the person added or uses elsewhere', async () => {
    const w = await ball(), all = await rolls(), many = [...new Map(all.map((x) => [x.hex, x])).values()].slice(0, 40);
    await go(w, 'editor');
    const slots = () => doc(w).printing.filaments, mine = { ...slots()[0]!, id: 'mine', colourName: 'Mine' };
    let used = '';
    w.app.docStore.transact('Filament', (d) => { d.printing.filaments.push(mine); });
    for (const [i, x] of many.entries()) {
      await go(w, 'splitter');
      await put(w, ['0'], x);
      await go(w, 'editor');
      expect(names(w).at(-1)).toEqual([nameOf(x)]);
      if (i === 3) {
        // A part of one's own takes a filament that a hand-over brought. Hidden, so it does not go along.
        const id = box(w, [200, 0, 0]);
        used = (doc(w).nodes[doc(w).rootIds[0]!] as Mesh).filamentId!;
        w.app.docStore.transact('Own part', (d) => { d.nodes[id]!.filamentId = used; d.nodes[id]!.visible = false; });
      }
    }
    expect(slots().length).toBeLessThan(20);
    expect(slots().filter((f) => f.id === 'mine' || f.id === used)).toHaveLength(2);
    expect(slots().filter((f) => many.some((x) => nameOf(x) === `${f.productId} ${f.colourName}`)).length).toBeLessThanOrEqual(3 + 5);
    // One step back: the filament of then is there again.
    w.app.docStore.undo();
    validateProject(structuredClone(doc(w)));
    expect(names(w).at(-1)).toEqual([nameOf(many.at(-2)!)]);
  }, 240_000);

  it('a design that is full of filaments of its own stays, and the painted model comes beside it', async () => {
    const w = await ball(), some = [...new Map((await rolls()).map((x) => [x.hex, x])).values()];
    await go(w, 'editor');
    const { id } = doc(w), one = doc(w).printing.filaments[0]!;
    w.app.docStore.transact('Filaments', (d) => { d.printing.filaments.forEach((f, i) => { f.colourName = `Mine ${i}`; }); while (d.printing.filaments.length < 32) d.printing.filaments.push({ ...one, id: `own ${d.printing.filaments.length}`, colourName: `Own ${d.printing.filaments.length}` }); });
    await go(w, 'splitter');
    await put(w, ['0'], some.find((x) => !doc(w).printing.filaments.some((f) => `${f.productId} ${f.colourName}` === nameOf(x)))!);
    await go(w, 'editor');
    expect([doc(w).id === id, doc(w).printing.filaments.length]).toEqual([false, 1]);
    expect((await kept(w)).find((p) => p.id === id)!.printing.filaments).toHaveLength(32);
  }, 120_000);

  it('another filament of the same color is the new one after a reload too', async () => {
    const w = await ball(), [a, b] = await twins();
    await put(w, ['0'], a);
    await go(w, 'editor');
    await w.designs.keepDesign();
    await w.designs.allKept();
    const [design] = await w.designs.designs.list(), next = await openWindow();
    await show(next, design!.id, null);
    await go(next, 'splitter');
    await put(next, ['0'], b);
    await go(next, 'editor');
    expect([doc(next).id, names(next)]).toEqual([doc(w).id, [[nameOf(b)]]]);
  }, 120_000);

  it('one color without a filament: those that were chosen stay just these, and only the missing one is matched', async () => {
    const w = await ball(), [a, b] = await twins(), inks = (await w.model.inksOfModel(12))!, [bare, ...rest_] = inks.map((i) => i.hex), of = [a, b, RED, BLUE];
    expect(rest_.length).toBeGreaterThanOrEqual(2);
    w.model.setPaint({ on: true, painted: true, way: { from: 'mine', bambu: true, auto: false }, chosen: Object.fromEntries(rest_.map((h, i) => [h, of[i % 4]!])) });
    await rest(w);
    await go(w, 'editor');
    const [there] = names(w);
    for (const x of rest_.map((_, i) => of[i % 4]!)) expect(there).toContain(nameOf(x));
    expect((doc(w).nodes[doc(w).rootIds[0]!] as Mesh).paint!.colours.map((c) => c.hex)).toContain(bare);
  }, 60_000);

  it('parts painted by hand still have just their filaments when their changed shape is taken over', async () => {
    const w = await ball(), [a, b] = await twins();
    await cut(w, 0.5);
    const keys = model(w).now.parts.map((p) => p.key);
    await put(w, [keys[0]!], a);
    await put(w, [keys[1]!], b);
    await go(w, 'editor');
    for (const id of doc(w).rootIds) w.doc.commands.resize(w.app.docStore, id, [0.5, 0.5, 0.5]);
    w.app.docStore.transact('Closer', (d) => { for (const id of d.rootIds) { const { position } = d.nodes[id]!.transform; for (let k = 0; k < 3; k++) position[k] = position[k]! / 2; } });
    await go(w, 'splitter', true);
    expect([model(w).now.parts.length, model(w).paint.on]).toEqual([1, true]);
    const put_ = await w.paint.filamentsNow();
    expect(put_!.slots.map((s) => s && `${s.productId} ${s.colourName}`)).toEqual(expect.arrayContaining([nameOf(a), nameOf(b)]));
    // Smaller again as one piece: in the 3D Editor both are there.
    await w.model.resizeModel(model(w).tallMm / 2, model(w).turns);
    await rest(w);
    await go(w, 'editor');
    expect(names(w)).toEqual([[nameOf(a), nameOf(b)].sort()]);
  }, 240_000);

  it('a deleted part takes its filament along, and brings it back with Undo, in the 3D Editor and after a reload too', async () => {
    const w = await ball();
    await cut(w, 0.5);
    const parts = model(w).now.parts.map((p) => p.key), last = parts.at(-1)!;
    await put(w, parts, RED);
    await put(w, [last], BLUE);
    const all = hand(w), slots = async (of: Win): Promise<string[]> => (await of.paint.filamentsNow())!.slots.map((s) => s!.colourName).sort();
    await go(w, 'editor');
    const both = names(w);
    expect([both.length, both.flat().sort().at(0), await slots(w)]).toEqual([parts.length, 'GFA00 Blue', ['Blue', 'Red']]);
    await go(w, 'splitter');
    await w.model.deletePart(last, 'Top');
    await rest(w);
    // It is not printed any more, so its filament is not needed, and nothing else changed.
    expect([model(w).now.parts.map((p) => p.key), await slots(w), hand(w)]).toEqual([parts.slice(0, -1), ['Red'], all]);
    await go(w, 'editor');
    expect(names(w)).toEqual(parts.slice(1).map(() => ['GFA00 Red']));
    expect(doc(w).printing.filaments.map((f) => f.colourName)).toEqual(['Red']);
    await go(w, 'splitter');
    // Painted after that: a step of its own.
    await put(w, [parts[0]!], BLUE);
    w.model.undoModel();
    await rest(w);
    expect([model(w).now.parts.length, hand(w)]).toEqual([parts.length - 1, all]);
    const { id } = model(w), next = await openWindow(), back = async (of: Win): Promise<void> => {
      of.model.undoModel();
      await rest(of);
      expect([model(of).now.parts.map((p) => p.key), hand(of), await slots(of)]).toEqual([parts, all, ['Blue', 'Red']]);
    };
    await show(next, null, id);
    expect([model(next).now.parts.length, await slots(next)]).toEqual([parts.length - 1, ['Red']]);
    await back(next);
    await back(w);
    await go(w, 'editor');
    expect(names(w)).toEqual(both);
  }, 240_000);

  it('a stroke that is still being painted goes along', async () => {
    const w = await ball();
    w.paint.setHand({ tool: 'part', spool: RED });
    w.paint.paintNow(['0'], { tool: 'part' });
    await go(w, 'editor');
    expect(names(w)).toEqual([['GFA00 Red']]);
  }, 60_000);
});

describe('what is repaired by hand in the 3D Splitter', () => {
  const eye: Vec = [0, 0, 60], down = (x: number, y = 0): Vec => { const l = Math.hypot(x, y, 50); return [x / l, y / l, -50 / l]; };
  const still = async (w: Win): Promise<void> => { await vi.waitFor(() => expect(w.hand.useSculpt.getState().opening).toBe(false), { timeout: 20_000, interval: 5 }); await rest(w); };
  const block = async (): Promise<Win> => {
    const w = await openWindow(), m = boxMesh([[0, 0, 0]], 1);
    w.bar.goToTab('splitter');
    await w.model.openModelFile(new File([writeBinaryStl([{ ...m, positions: m.positions.map((v, i) => v * [40, 40, 10][i % 3]!) }]).slice()], 'Block.stl'));
    await rest(w);
    return w;
  };
  const brush = async (w: Win, kind: 'puff' | 'protect'): Promise<void> => {
    w.hand.openSculpt();
    await still(w);
    w.hand.useSculpt.setState({ kind, wideMm: 8, strength: 1, stops: false });
    for (const [x, when] of [[-6, 'down'], [0, 'move'], [6, 'up']] as const) w.hand.sculptStroke(eye, [down(x)], when);
    await vi.waitFor(() => expect(kind === 'puff' ? w.hand.useSculpt.getState().back : w.hand.useSculpt.getState().some).toBeTruthy(), { timeout: 20_000, interval: 5 });
  };
  /** Too many triangles to compare each: how many there are, and the size and what is inside. */
  const sums = (list: { positions: ArrayLike<number>; indices: ArrayLike<number> }[]): number[] => {
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    let count = 0, volume = 0;
    for (const { positions: p, indices: x } of list) {
      count += x.length / 3;
      for (let i = 0; i < p.length; i++) { low[i % 3] = Math.min(low[i % 3]!, p[i]!); high[i % 3] = Math.max(high[i % 3]!, p[i]!); }
      for (let t = 0; t < x.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => p[3 * x[t + k]! + j]!)) as [Vec, Vec, Vec];
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
    }
    return [count, volume, ...high.map((v, k) => v - low[k]!)];
  };
  const there = (w: Win): number[] => sums(doc(w).rootIds.map((id) => triangles(doc(w).nodes[id] as Mesh))), here = async (w: Win): Promise<number[]> => sums((await w.model.bodiesNow())!);
  const equal = (a: number[], b: number[]): void => { expect(a[0]).toBe(b[0]); a.forEach((v, k) => expect(Math.abs(v - b[k]!)).toBeLessThan(k === 1 ? 0.05 : 0.001)); };
  it('brush strokes that are not finished with Done go along, and are one step', async () => {
    const w = await block(), plain = await here(w);
    await brush(w, 'puff');
    await go(w, 'editor');
    expect(w.hand.useSculpt.getState().open).toBe(false);
    expect(model(w).now.cuts).toHaveLength(1);
    equal(there(w), await here(w));
    expect(there(w)[1]! - plain[1]!).toBeGreaterThan(0.1);
    // Undo there is seen here.
    await go(w, 'splitter');
    w.model.undoModel();
    await rest(w);
    await go(w, 'editor');
    equal(there(w), plain);
  }, 60_000);
  it('the browser asks before the page closes while strokes or steps are in no store', async () => {
    const w = await block(), asks = (): boolean => w.outstanding.some((f) => f()), { put } = IDBObjectStore.prototype;
    expect(asks()).toBe(false);
    await brush(w, 'puff');
    expect(asks()).toBe(true);
    await go(w, 'editor');
    await go(w, 'splitter');
    expect([model(w).now.cuts.length, asks()]).toEqual([1, false]);
    w.model.undoModel();
    await rest(w);
    IDBObjectStore.prototype.put = () => { throw new DOMException('no room', 'QuotaExceededError'); };
    try {
      w.model.redoModel();
      expect(asks()).toBe(true); // still being kept
      await vi.waitFor(() => expect(model(w)).toMatchObject({ keeping: false, unsaved: true }), { timeout: 20_000, interval: 5 });
      expect(asks()).toBe(true);
    } finally {
      IDBObjectStore.prototype.put = put;
    }
    w.model.renamePart(model(w).now.parts[0]!.key, 'Bump');
    await vi.waitFor(() => expect(asks()).toBe(false), { timeout: 20_000, interval: 5 });
  }, 60_000);
  it('a name given to a part in Edit is a step of Edit: Undo here takes back the cut, and the name stays', async () => {
    const w = await block();
    await cut(w, 0.5);
    await go(w, 'editor');
    w.doc.commands.rename(w.app.docStore, doc(w).rootIds[0]!, 'Mine');
    await go(w, 'splitter');
    expect(Object.values(model(w).names)).toContain('Mine');
    expect([model(w).past.length, model(w).now.parts.length]).toEqual([1, 2]);
    w.model.undoModel();
    await rest(w);
    expect(model(w).now.parts).toHaveLength(1);
  }, 60_000);
  it('the browser asks when the last cut was undone and that could not be kept, and not when it is as it was stored', async () => {
    const w = await block(), asks = (): boolean => w.outstanding.some((f) => f()), { put } = IDBObjectStore.prototype;
    const settled = (): Promise<void> => vi.waitFor(() => expect(model(w)).toMatchObject({ busy: null, keeping: false, unsaved: true }), { timeout: 20_000, interval: 5 });
    const failing = async (work: () => Promise<unknown> | void): Promise<void> => { IDBObjectStore.prototype.put = () => { throw new DOMException('no room', 'QuotaExceededError'); }; try { await work(); await settled(); } finally { IDBObjectStore.prototype.put = put; } };
    await cut(w, 0.5);
    expect(asks()).toBe(false);
    await failing(() => w.model.undoModel());
    expect([model(w).now.cuts.length, model(w).pose, asks()]).toEqual([0, null, true]);
    await failing(() => w.model.redoModel());
    expect([model(w).now.cuts.length, asks()]).toEqual([1, false]);
    w.model.undoModel();
    await rest(w);
    expect(asks()).toBe(false);
    // Another size of a model without a cut.
    const { tallMm, turns } = model(w);
    await failing(() => w.model.resizeModel(tallMm * 2, turns));
    expect(asks()).toBe(true);
    await failing(() => w.model.resizeModel(tallMm, turns));
    expect(asks()).toBe(false);
    // And what is protected.
    await brush(w, 'protect');
    await failing(async () => { w.hand.leaveSculpt(); await vi.waitFor(() => expect(model(w).spared).not.toBeNull(), { timeout: 20_000, interval: 5 }); });
    expect(asks()).toBe(true);
  }, 60_000);
  it('the browser asks when a cut is undone while it is still being kept', async () => {
    const w = await block(), asks = (): boolean => w.outstanding.some((f) => f()), lib = w.model.modelLibrary, keep = lib.keep.bind(lib);
    let go = (): void => undefined, written = 0;
    const held = new Promise<void>((r) => { go = r; });
    w.model.selectPart(model(w).now.parts[0]!.key);
    w.model.aim([0, 0, 1], 0.5);
    await vi.waitFor(() => expect(model(w).places?.length).toBeGreaterThan(0), { timeout: 5_000, interval: 5 });
    // The cut is in the store, and that is not known here yet.
    lib.keep = async (...a) => { const k = await keep(...a); written++; await held; return k; };
    await w.model.cutModel();
    await vi.waitFor(() => expect(written).toBe(1), { timeout: 5_000, interval: 5 });
    w.model.undoModel();
    expect([model(w).now.cuts.length, asks()]).toEqual([0, true]);
    go();
    await rest(w);
    expect(asks()).toBe(false);
  }, 60_000);
  it('Clean colors that is off stays off for a model without a cut, whatever was chosen for another one since', async () => {
    const w = await block(), { id } = model(w);
    w.model.chooseTidy({ on: false, one: [] });
    await rest(w);
    const other = await block();
    expect(model(other).id).not.toBe(id);
    other.model.chooseTidy({ on: true, one: [] });
    await rest(other);
    const next = await openWindow();
    await show(next, null, id);
    expect(model(next).tidyColours.on).toBe(false);
  }, 60_000);
  it('a rebuilt place without an answer does not go along', async () => {
    const w = await block(), plain = await inSplitter(w);
    w.model.startRebuild();
    w.model.loopAround('0', eye, Array.from({ length: 24 }, (_, i) => down(5 * Math.cos((i * Math.PI) / 12), 5 * Math.sin((i * Math.PI) / 12))));
    await vi.waitFor(() => expect(model(w).around?.area).toBeTruthy(), { timeout: 20_000, interval: 5 });
    await w.hand.goRebuild();
    await rest(w);
    expect(model(w).staged).not.toBeNull();
    await go(w, 'editor');
    expect([model(w).staged, model(w).now.cuts]).toEqual([null, []]);
    alike(inEditor(doc(w)), plain);
  }, 60_000);
  it('protected places stay when one only looks, and are let go with a sentence when the model is turned in the 3D Editor', async () => {
    const w = await block();
    await brush(w, 'protect');
    await go(w, 'editor');
    await vi.waitFor(() => expect(model(w).spared).not.toBeNull(), { timeout: 20_000, interval: 5 });
    await go(w, 'splitter');
    expect(model(w).spared).not.toBeNull();
    expect(w.hand.useKept.getState().some).toBe(true);
    await go(w, 'editor');
    w.app.docStore.transact('Turn', (d) => { d.nodes[d.rootIds[0]!]!.transform.rotation = [90, 0, 0]; });
    const turned = inEditor(doc(w));
    await go(w, 'splitter');
    expect(model(w).spared).toBeNull();
    expect(w.app.useApp.getState().toasts.some((t) => t.text.includes('protected places were let go'))).toBe(true);
    alike(await inSplitter(w), turned);
  }, 60_000);
});

describe('any order of steps', () => {
  const ORDERS = 200, STEPS = 12;
  it.each(Array.from({ length: 10 }, (_, k) => k))('loses nothing without a question, and every design opens again (%i)', async (part) => {
    for (let order = part * (ORDERS / 10); order < (part + 1) * (ORDERS / 10); order++) {
      closeWindows();
      browserHere();
      const roll = dice(order + 1), told: string[] = [], windows = [await openWindow()], agreed = new Set<string>();
      // Designs with a change that the 3D Splitter has not been given, or that was not wanted there.
      const unsent = new Set<string>();
      // Every part that was ever on screen, and each design as each window had it last: another window can have an older or a newer one.
      const met = new Set<string>(), last = new Map<string, Project>();
      // What only shows after several steps in the right order comes first in some, so that it is not left to chance.
      const first = [['to editor', 'mirror', 'to splitter', 'to editor', 'undo', 'to splitter meanwhile', 'to editor'], ['to editor', 'again', 'to splitter'], ['to editor', 'again', 'print settings', 'to splitter', 'size', 'to editor'], []][order % 4]!;
      const fail = (what: string): never => { throw new Error(`Order ${order}: ${what}\n${told.join(', ')}`); };
      try {
        await toy(windows[0]!);
        for (let i = 0; i < STEPS; i++) {
          const at = roll(windows.length);
          let w = windows[at]!, handed = false;
          const tab = w.ui.useUiMode.getState().tab, p = doc(w), store = w.app.docStore, meshes = p.rootIds.filter((id) => p.nodes[id]!.kind === 'mesh'), own = p.rootIds.filter((id) => p.nodes[id]!.kind !== 'mesh');
          const can: [string, () => Promise<void> | void][] = [];
          const to = (next: 'cookie' | 'editor' | 'splitter', meanwhile = false): [string, () => Promise<void>] => [`to ${next}${meanwhile ? ' meanwhile' : ''}`, async () => {
            handed = true;
            if (meanwhile) savedMeanwhile(w);
            asked = 0;
            const use = roll(2) === 1, bring = tab === 'editor' && next === 'splitter' && w.shared.isModel();
            await go(w, next, use);
            if (asked) told.push(use ? '(use)' : '(keep)');
            if (bring && (!asked || use)) { for (const id of meshes) agreed.add(seenAs(p.nodes[id]!)); unsent.delete(p.id); }
            if (bring && asked && !use) unsent.add(p.id);
          }];
          can.push(...(['cookie', 'editor', 'splitter', 'editor', 'splitter'] as const).filter((t) => t !== tab).map((t) => to(t)));
          if (tab === 'editor') can.push(to('splitter', true));
          if (tab !== 'splitter') {
            can.push(['shape', () => void box(w, [100 + 15 * roll(9), 15 * roll(9), 0])], ['hole', () => w.doc.commands.setRole(store, [box(w, [100 + 15 * roll(9), 15 * roll(9), 0])], 'hole')]);
            if (own.length > 1) can.push(['group', () => void w.doc.commands.group(store, own.slice(0, 2))]);
            if (meshes.length) {
              const id = meshes[roll(meshes.length)]!;
              can.push(['rename', () => w.doc.commands.rename(store, id, `Mine ${i}`)], ['mirror', () => { store.transact('Mirror', (d) => { const m = d.nodes[id]!.transform.mirror; m[0] = !m[0]; }); }], ['hide', () => { store.transact('Hide', (d) => { d.nodes[id]!.visible = !d.nodes[id]!.visible; }); }]);
              const own = [{ support: 'tree' }, { brim: 'ears' }, { seam: 'back' }, { ironing: 'top' }, { filePrint: { object: '1', part: 0, tallMm: 60, aboveMm: 0 } }][roll(5)] as Partial<Mesh>;
              can.push(['print settings', () => { store.transact('Settings', (d) => { Object.assign(d.nodes[id]!, own); }); }]);
              if (meshes.length < 3) can.push(['again', () => void w.doc.commands.duplicate(store, [id], [80 * meshes.length, 0, 0])]);
            }
            can.push(['undo', () => { store.undo(); }]);
          } else if (model(w).phase === 'open' && model(w).health?.ready && model(w).now.cuts.length < 3) {
            for (let k = 0; k < 2; k++) can.push(['cut', async () => {
              const parts = model(w).now.parts;
              if (!parts.length) return;
              w.model.selectPart(parts[roll(parts.length)]!.key);
              w.model.aim([0, 0, 1], 0.3 + 0.1 * roll(5));
              await w.model.quiet();
              await vi.waitFor(() => expect(model(w).places !== null || model(w).problem !== null).toBe(true), { timeout: 10_000, interval: 2 });
              await w.model.cutModel();
            }]);
          }
          if (tab === 'splitter' && model(w).phase === 'open' && !model(w).now.cuts.length) can.push(['size', () => w.model.resizeModel(model(w).tallMm * 0.8, model(w).turns)]);
          can.push(['reload', async () => {
            handed = true;
            await all(w);
            const design = tab === 'splitter' ? null : w.designs.openDesignId(), id = tab === 'splitter' ? model(w).id : null;
            windows[at] = w = await openWindow(w.session);
            await show(w, design, id);
          }]);
          const cards = (await w.designs.designs.list()).map((c) => c.id);
          if (windows.length < 2 && cards.length) can.push(['second window', async () => {
            handed = true;
            await all(w);
            windows.push((w = await openWindow()));
            await show(w, cards[roll(cards.length)]!, null);
          }]);
          const [name, step] = can.find(([n]) => n === first[i]) ?? can[roll(can.length)]!;
          told.push(windows.length > 1 ? `${name}/${at}` : name);
          const before = await all(w);
          await step();
          await rest(w);
          validateProject(structuredClone(doc(w)));
          const now = await all(w);
          for (const [id, n] of before.cuts) if ((now.cuts.get(id) ?? -1) < n) fail(`the split of ${id} had ${n} cuts and has ${now.cuts.get(id)}`);
          if (handed) for (const [id, d] of before.designs) {
            const then = now.designs.get(id) ?? fail(`the design “${d.name}” is gone`);
            for (const n of Object.values(d.nodes)) {
              if (then.nodes[n.id]) { if (n.kind !== 'mesh') expect(then.nodes[n.id]).toEqual(n); } else if (n.kind !== 'mesh' || !agreed.has(seenAs(n))) fail(`“${n.name}” is gone from “${d.name}”`);
            }
          }
          // What a hand-over has brought into a design is known in the 3D Splitter.
          const came = name === 'to editor' && tab === 'splitter' ? doc(w).rootIds.filter((id) => !met.has(id)) : [];
          // Print settings go along, or their part stays.
          const old = last.get(`${at} ${doc(w).id}`), gone = came.length && old ? Object.values(old.nodes).filter((n) => n.kind === 'mesh' && !doc(w).nodes[n.id]) : [];
          const had = new Set(gone.map(settingsOf)), have = came.map((id) => settingsOf(doc(w).nodes[id]!));
          if (gone.some((n) => n.kind === 'mesh' && n.filePrint)) fail('the settings of a file are gone');
          for (const x of had) if (x !== PLAIN && !have.includes(x)) fail(`print settings ${x} are gone`);
          if (had.size) for (const x of have) if (!had.has(x)) fail(`print settings ${[...had].join(' and ')} became ${x}`);
          const here = name === 'second window' ? windows.length - 1 : at;
          if (name === 'reload') for (const k of [...last.keys()]) if (k.startsWith(`${at} `)) last.delete(k);
          for (const d of now.designs.values()) if (name === 'reload' || name === 'second window') last.set(`${here} ${d.id}`, d);
          last.set(`${here} ${doc(w).id}`, doc(w));
          for (const id of Object.keys(doc(w).nodes)) met.add(id);
          for (const id of came) agreed.add(seenAs(doc(w).nodes[id]!));
          if (came.length) alike(inEditor(doc(w), came), await inSplitter(w));
          // Nothing is there twice, and nothing passes for the same that is not.
          if (!handed && doc(w) !== p) unsent.add(doc(w).id);
          const shown = Object.values(doc(w).nodes).filter((n) => n.parentId === null);
          if (came.length) unsent.delete(doc(w).id);
          if (name === 'to editor' && tab === 'splitter' && model(w).phase === 'open' && !unsent.has(doc(w).id) && shown.length && shown.every((n) => (n.kind === 'mesh' ? n.visible : n.role === 'hole'))) alike(inEditor(doc(w)), await inSplitter(w));
          // And what was chosen in the 3D Editor over a split is what the 3D Splitter has then.
          if (told.at(-1) === '(use)' && !own.some((id) => p.nodes[id]!.role !== 'hole') && meshes.every((id) => p.nodes[id]!.visible)) alike(await inSplitter(w), inEditor(p));
        }
      } catch (e) {
        if (e instanceof Error && !e.message.startsWith('Order')) e.message = `Order ${order}: ${told.join(', ')}\n${e.message}`;
        throw e;
      }
    }
  }, 300_000);
});
