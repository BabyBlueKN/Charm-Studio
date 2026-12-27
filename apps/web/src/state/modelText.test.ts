import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, createProject, defaultTextSpec, DocumentStore, packed, parseProject, plainMesh, putTexts, serializeProject, textsOf, type MeshNode, type Project, type WantedText } from '@charm-studio/document';
import { textSurface } from '@charm-studio/mesh';
import { textPart } from '../text/onModel';

/** The worker, in this thread: what it is asked waits for `gate`. */
const w = vi.hoisted(() => ({ gate: null as Promise<void> | null, view: null as Promise<void> | null, made: 0, stopped: 0, broken: false, bases: new Map<string, unknown>() }));
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker = class { constructor(_: unknown, readonly options?: { name?: string }) {} postMessage() {} addEventListener() {} removeEventListener() {} terminate() { w.stopped++; } }; });
vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} } }));
vi.mock('comlink', async (real) => ({ ...(await real<typeof import('comlink')>()), wrap: () => fake }));
const letter = (x: number): WantedText['regions'][number] => ({ outer: [[x, -4], [x + 2, -4], [x + 2, 4], [x, 4]], holes: [] });
const WORDS = [letter(-4), letter(2)], DRAWN = [letter(-1)];
vi.mock('../text/fonts', () => ({ fonts: () => ({ outlines: () => Promise.resolve({ regions: WORDS, notes: [] }) }) }));
interface Base { plain: NonNullable<ReturnType<typeof plainMesh>>; surface: ReturnType<typeof textSurface> }
const fake = {
  mesh: (key: string, node: MeshNode) => { const own = plainMesh(node), { texts: _, ...bare } = node, plain = own ?? plainMesh(bare)!; w.bases.set(key, { plain, surface: textSurface(plain) }); return Promise.resolve(own !== null); },
  show: async () => { if (w.view) await w.view; return { positions: new Float32Array(9), indices: new Uint32Array(3), frame: new Float32Array(12), corners: [0, 1, 2, 3], problems: [] }; },
  make: async (key: string, list: WantedText[], body: never, was: never) => { w.made++; const { plain, surface } = w.bases.get(key) as Base; if (w.gate) await w.gate; if (w.broken) throw new Error('It broke.'); return textPart(surface, plain, list, body, was); },
  others: () => Promise.resolve({ positions: new Float32Array(0), indices: new Uint32Array(0), normals: new Float32Array(0) }),
  thin: () => Promise.resolve(false),
  at: () => Promise.resolve(null),
};

let app: typeof import('./app'), text: typeof import('./modelText');
beforeAll(async () => { app = await import('./app'); text = await import('./modelText'); });

/** A box of 40 x 20 x 30 in two filaments, with a text or a drawing on its front. */
function design(more: Partial<WantedText> = {}): Project {
  const s = new DocumentStore(createProject('Text')), n = 6, p: number[] = [], x: number[] = [], known = new Map<string, number>(), size = [40, 20, 30], from = [-20, -10, 0];
  const at = (q: number[]) => { const k = q.join(); let i = known.get(k); if (i === undefined) { known.set(k, i = known.size); p.push(...q.map((v, d) => from[d]! + (size[d]! * v) / n)); } return i; };
  for (let d = 0; d < 3; d++) for (const end of [0, n]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = (a: number, b: number) => { const v = [0, 0, 0]; v[d] = end; v[(d + 1) % 3] = a; v[(d + 2) % 3] = b; return at(v); }, [a, b, c, e] = [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)];
    x.push(...(end ? [a, b, c, a, c, e] : [a, c, b, a, e, c]));
  }
  const filament = (id: string, hex: string) => ({ productId: id, vendor: 'V', name: id, type: 'PLA', colourName: id, hex, colourCode: null, custom: null, extruder: 'auto' as const });
  s.transact('add', (d) => {
    d.nodes.m = { id: 'm', kind: 'mesh', name: 'Box', parentId: null, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] }, visible: true, locked: false, role: 'solid', color: '#00ff00', positions: packed(Float32Array.from(p)), indices: packed(Uint32Array.from(x)), paint: { of: Array.from({ length: x.length / 3 }, (_, i) => String(i % 2)).join(''), colours: [{ hex: '#111111', filamentId: null }, { hex: '#eeeeee', filamentId: null }] } };
    d.rootIds.push('m');
  });
  commands.printWith(s, ['m'], filament('one', '#111111'), 0);
  commands.printWith(s, ['m'], filament('two', '#eeeeee'), 1);
  const node = s.project.nodes.m as MeshNode, plain = plainMesh(node)!;
  putTexts(s, 'm', textPart(textSurface(plain), plain, [{ id: 't1', text: defaultTextSpec('ll', 'baloo-2', 'Baloo 2'), regions: WORDS, point: [0, -10, 15], normal: [0, -1, 0], turnDeg: 0, raised: true, depthMm: 1, colour: null, ...more }], { hex: '#00ff00', filamentId: null }).texted!, 'Text');
  return s.project;
}
const now = () => textsOf(app.docStore.project.nodes.m)[0]!, part = () => app.docStore.project.nodes.m as MeshNode;
const settled = async (ms = 700) => { await vi.advanceTimersByTimeAsync(ms); };
let open: () => void = () => undefined;
const shut = () => { w.gate = new Promise((r) => { open = () => { w.gate = null; r(); }; }); };

describe('changing a text on a model, with other things going on (the independent review of 2026-12-27)', () => {
  beforeEach(() => { vi.useFakeTimers(); w.gate = w.view = null; w.broken = false; app.docStore.load(design()); });
  afterEach(async () => { text.finish(); open(); await settled(); vi.useRealTimers(); });

  it('uses the colours the model has now, not those it had when it was read', async () => {
    text.openText('m', 't1');
    text.changeText({ depthMm: 1.5 });
    await settled();
    expect(now().depthMm).toBe(1.5);
    const [one] = app.docStore.project.printing.filaments;
    commands.removeFilament(app.docStore, one!.id);
    text.changeText({ depthMm: 2 });
    await settled();
    expect(now().depthMm).toBe(2);
    const known = new Set([null, ...app.docStore.project.printing.filaments.map((f) => f.id)]);
    expect(part().paint!.colours.every((c) => known.has(c.filamentId))).toBe(true);
    parseProject(serializeProject(app.docStore.project));
  });
  it('does not bring back a filament that was removed while its text was open', async () => {
    const [, two] = app.docStore.project.printing.filaments;
    text.openText('m', 't1');
    text.changeText({ colour: { hex: two!.hex, filamentId: two!.id } });
    await settled();
    commands.removeFilament(app.docStore, two!.id);
    text.changeText({ depthMm: 2 });
    await settled();
    expect(now().depthMm).toBe(2);
    expect(part().paint!.colours.some((c) => c.filamentId === two!.id)).toBe(false);
  });
  it('leaves a drawing a drawing when it is moved after an undo', async () => {
    app.docStore.load(design({ regions: DRAWN, drawing: 'bunny' }));
    text.openText('m', 't1');
    text.changeText({ turnDeg: 20 });
    await settled();
    app.docStore.undo();
    await settled();
    expect(now().turnDeg).toBe(0);
    text.changeText({ point: [3, -10, 15] }, { live: true });
    text.dragDone();
    await settled();
    expect(now()).toMatchObject({ point: [3, -10, 15], drawing: 'bunny', regions: DRAWN });
  });
  it('drops what was still waiting when there is an undo, a redo or another design', async () => {
    for (const other of [() => app.docStore.undo(), () => app.docStore.load(design())]) {
      app.docStore.load(design());
      text.openText('m', 't1');
      text.changeText({ depthMm: 1.2 });
      await settled();
      shut();
      text.changeText({ depthMm: 1.5 }, { key: 'a' });
      await settled(500);
      text.changeText({ depthMm: 1.8 }, { key: 'b' });
      await settled(500);
      other();
      open();
      await settled();
      expect(now().depthMm).toBe(1);
      expect(app.docStore.undoLabel()).toBeUndefined();
    }
  });
  it('is made all the same when the part is only moved or painted meanwhile, on the part as it is then', async () => {
    text.openText('m', 't1');
    shut();
    text.changeText({ depthMm: 1.5 });
    await settled(500);
    commands.setTransform(app.docStore, 'm', { position: [50, 0, 0] });
    app.docStore.transact('Paint', (d) => { (d.nodes.m as MeshNode).paint!.colours[0]!.hex = '#123456'; });
    open();
    await settled();
    expect(now().depthMm).toBe(1.5);
    expect(part().transform.position).toEqual([50, 0, 0]);
    expect(part().paint!.colours[0]!.hex).toBe('#123456');
  });
  it('makes stretched letters again as part of that resize, never of the step after it', async () => {
    const start = part();
    commands.resize(app.docStore, 'm', [2, 1, 1]);
    await settled();
    expect(part().texts!.stretched).toBeUndefined();
    app.docStore.undo();
    expect(part()).toEqual(start);
    shut();
    commands.resize(app.docStore, 'm', [2, 1, 1]);
    await settled(100);
    const box = commands.addPrimitive(app.docStore, 'box');
    open();
    await settled();
    expect(part().texts!.stretched).toBeUndefined();
    const made = part().positions;
    // One undo takes the new box or the new letters, not both.
    app.docStore.undo();
    expect(!!app.docStore.project.nodes[box]).not.toBe(part().positions === made);
    while (app.docStore.undo());
    expect(part()).toEqual(start);
  });
  it('stops work nobody waits for when it goes on and on, and goes on with the next', async () => {
    text.openText('m', 't1');
    shut();
    text.changeText({ depthMm: 1.5 });
    await settled(500);
    const before = w.stopped;
    app.docStore.load(design());
    await settled(9000);
    expect(w.stopped).toBe(before + 1);
    w.gate = null;
    text.openText('m', 't1');
    text.changeText({ depthMm: 2 });
    await settled();
    expect(now().depthMm).toBe(2);
  });
  // The third review: only what was asked first was watched, and nothing was when a text was closed without a change.
  it('stops a preview that goes on and on after its text was closed, also when nothing was changed', async () => {
    text.openText('m', 't1');
    await settled(100);
    w.view = new Promise(() => undefined);
    const before = w.stopped;
    text.finish();
    text.openText('m', 't1');
    await settled(100);
    expect(text.useModelText.getState().pending).toBe(false);
    text.finish();
    await settled(9000);
    expect(w.stopped).toBe(before + 1);
    // One that is still looked at goes on for as long as it takes.
    text.openText('m', 't1');
    await settled(20_000);
    expect(w.stopped).toBe(before + 1);
    w.view = null;
  });
  it('watches everything that is not waited for any more, not only what was asked first', async () => {
    text.openText('m', 't1');
    await settled(100);
    let on: () => void = () => undefined;
    w.view = new Promise((r) => { on = r; });
    text.changeText({ depthMm: 1.5 }); // its picture is asked first
    shut();
    await settled(600);
    const before = w.stopped;
    app.docStore.load(design()); // now nobody waits for the picture or for the letters
    on(); w.view = null;
    await settled(9000);
    expect(w.stopped).toBe(before + 1);
  });
  it('keeps the last change of a text that was closed, also when the picture before it has to be stopped', async () => {
    text.openText('m', 't1');
    await settled(100);
    w.view = new Promise(() => undefined);
    shut();
    text.changeText({ depthMm: 1.5 });
    await settled(100);
    text.finish();
    await settled(5000);
    expect(now().depthMm).toBe(1);
    await settled(4000);
    w.view = null;
    open();
    await settled(9000);
    expect(now().depthMm).toBe(1.5);
  });
  /** Two parts, each with a text of its own. */
  const pair = (): Project => { const p = design(), m = p.nodes.m as MeshNode; return { ...p, nodes: { ...p.nodes, b: { ...m, id: 'b', name: 'Other box' } }, rootIds: [...p.rootIds, 'b'] }; };
  // The fourth review: closing B let go of everything, the save of A too, and that was dropped without a word.
  it('keeps a slow save of one text while another is opened and closed unchanged', async () => {
    app.docStore.load(pair());
    text.openText('m', 't1');
    await settled(100);
    shut();
    text.changeText({ depthMm: 1.5 });
    text.finish();
    await settled(100);
    text.openText('b', 't1');
    await settled(100);
    text.finish();
    await settled(20_000);
    open();
    await settled(9000);
    expect(now().depthMm).toBe(1.5);
    expect(textsOf(app.docStore.project.nodes.b)[0]!.depthMm).toBe(1);
  });
  it('says so when a save fails after its text was closed, and gives the text back to go on with', async () => {
    app.docStore.load(pair());
    text.openText('m', 't1');
    await settled(100);
    shut();
    text.changeText({ depthMm: 1.5 });
    text.finish();
    text.openText('b', 't1');
    await settled(100);
    w.broken = true;
    open();
    await settled(100);
    expect(text.useModelText.getState().nodeId).toBe('b'); // the one that is open stays open
    w.broken = false;
    text.finish();
    await settled(100);
    const s = text.useModelText.getState();
    expect([s.nodeId, s.draft?.depthMm, s.saved, s.error]).toEqual(['m', 1.5, true, 'It broke.']);
    expect(now().depthMm).toBe(1);
    text.changeText({ depthMm: 1.6 });
    await settled();
    expect(now().depthMm).toBe(1.6);
  });
});
