import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, createProject, defaultTextSpec, DocumentStore, meshSize, packed, parseProject, plainMesh, putTexts, serializeProject, textsOf, triangles, type MeshNode, type Project, type WantedText } from '@charm-studio/document';
import { textSurface } from '@charm-studio/mesh';
import { inSize, textPart } from '../text/onModel';

/** The worker, in this thread: what it is asked waits for `gate`. */
const w = vi.hoisted(() => ({ gate: null as Promise<void> | null, view: null as Promise<void> | null, made: 0, stopped: 0, broken: false as boolean | 'refused', at: null as Promise<void> | null, bases: new Map<string, unknown>() }));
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
  make: async (key: string, list: WantedText[], body: never, was: never, size: never, as: string) => { w.made++; const { plain, surface } = w.bases.get(key) as Base; if (w.gate) await w.gate; if (w.broken === true) throw new Error('It broke.'); if (w.broken) return { texted: null, problems: list.map((t) => ({ id: t.id, problem: 'thin' })) }; const { more, ...made } = inSize(surface, plain, list, body, size, was); if (more) w.bases.set(as, more); return { ...made, ...(more && { by: more.by }) }; },
  others: () => Promise.resolve({ positions: new Float32Array(0), indices: new Uint32Array(0), normals: new Float32Array(0) }),
  thin: () => Promise.resolve(false),
  at: async () => { if (w.at) await w.at; return null; },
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
  beforeEach(() => { vi.useFakeTimers(); w.gate = w.view = null; w.at = null; w.broken = false; app.docStore.load(design()); app.useApp.setState({ selection: [], tool: 'select' }); });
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
  // Hunt of 2026-12-29: 22 was typed in and 21 came out, because the letters keep their height.
  it('has the size that was typed in once its letters are made again, and one undo takes it all back', async () => {
    const start = part(), sides = () => meshSize(part()).map((v) => Math.round(v * 100) / 100), typed = (d: number, v: number) => commands.resize(app.docStore, 'm', meshSize(part()).map((now, i) => (i === d ? v / now : 1)) as never);
    expect(sides()).toEqual([40, 21, 30]);
    typed(1, 42);
    await settled();
    expect(part().texts!.stretched).toBeUndefined();
    expect(sides()).toEqual([40, 42, 30]);
    app.docStore.undo();
    expect(part()).toEqual(start);
    // Two sizes one straight after the other, before the letters could be made again.
    typed(1, 30); typed(0, 55); typed(1, 12);
    await settled();
    expect(sides()).toEqual([55, 12, 30]);
    // On a slope the letters say how large it comes out; the text can be changed after that as before.
    const s = new DocumentStore(design()), n = s.project.nodes.m as MeshNode, bare = plainMesh(n)!, p = bare.positions;
    for (let v = 0; v < p.length; v += 3) if (p[v + 1]! < 0) p[v + 1] = -10 + p[v + 2]! / 6;
    const l = Math.hypot(6, 1);
    putTexts(s, 'm', textPart(textSurface(bare), bare, [{ ...textsOf(n)[0]!, point: [0, -9, 6], normal: [0, -6 / l, -1 / l] }], { hex: '#00ff00', filamentId: null }).texted!, 'Text');
    app.docStore.load(s.project);
    typed(1, 30);
    await settled();
    expect(sides()[1]).toBe(30);
    const under = plainMesh(part())!.positions;
    text.openText('m', 't1');
    text.changeText({ depthMm: 1.5 });
    await settled();
    expect(now().depthMm).toBe(1.5);
    expect(plainMesh(part())!.positions).toEqual(under);
  });

  it('shows the word at once where it was clicked, and one undo takes away what was typed over it too', async () => {
    const start = part();
    text.startPlacing();
    text.textPick({ id: 'm', point: [0, 0, 30], normal: [0, 0, 1] } as never);
    await settled(100);
    expect(text.useModelText.getState().draft!.regions).toEqual(WORDS);
    expect(text.useModelText.getState().shown).not.toBeNull();
    await settled();
    expect(textsOf(part()).map((t) => t.text.content)).toEqual(['ll', 'Text']);
    text.changeText({ text: { ...text.useModelText.getState().draft!.text, content: 'Mai' } }, { key: 'words' });
    await settled();
    expect(textsOf(part()).map((t) => t.text.content)).toEqual(['ll', 'Mai']);
    app.docStore.undo();
    expect(part()).toEqual(start);
    await settled();
    expect(text.useModelText.getState().draft).toBeNull();
  });

  // Hunt of 2026-12-29: the box of the editor came back as it was before its first text, without what was done to the model since.
  it('never takes back an earlier change of the model when new words are deleted', async () => {
    const add = async () => {
      text.startPlacing();
      text.textPick({ id: 'b', point: [0, 0, 30], normal: [0, 0, 1] } as never);
      text.changeText({ text: { ...text.useModelText.getState().draft!.text, content: 'll' } });
      await settled(); await settled();
      const list = textsOf(app.docStore.project.nodes.b);
      expect(list.map((t) => t.id)).not.toContain('old');
      expect(list).toHaveLength(1);
      text.finish();
      return list[0]!.id;
    };
    const s = new DocumentStore(createProject('Text')), box = commands.addPrimitive(s, 'box'), before = s.project.nodes[box]!, whole = design().nodes.m as MeshNode, plain = { ...plainMesh(whole)!, of: null, colours: [] };
    putTexts(s, box, textPart(textSurface(plain), plain, [{ ...textsOf(whole)[0]!, id: 'old' }], { hex: '#00ff00', filamentId: null }, [before]).texted!, 'Add text');
    s.transact('one id', (d) => { d.nodes.b = { ...d.nodes[box]!, id: 'b' } as MeshNode; delete d.nodes[box]; d.rootIds = ['b']; });
    // A repair afterwards: a corner is somewhere else.
    s.transact('mend', (d) => { const n = d.nodes.b as MeshNode, p = triangles(n).positions; p[0]! += 0.5; n.positions = packed(p); });
    app.docStore.load(s.project);
    const mended = app.docStore.project.nodes.b as MeshNode, id = await add();
    expect((app.docStore.project.nodes.b as MeshNode).texts!.plain.was).toBeUndefined();
    text.deleteText('b', id);
    await settled();
    const now = app.docStore.project.nodes.b as MeshNode;
    expect(now.kind).toBe('mesh');
    expect([now.positions, now.indices]).toEqual([mended.positions, mended.indices]);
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
  // The fifth review: what happens to a change that could not be saved.
  const list = () => text.useModelText.getState().unsaved.map((u) => [u.nodeId, u.draft.depthMm]), view = () => text.useModelText.getState();
  /** Changes a text and closes it. */
  const change = (id: string, depthMm: number, t = 't1') => { text.openText(id, t); text.changeText({ depthMm }); text.finish(); };
  const three = (): Project => { const p = pair(); return { ...p, nodes: { ...p.nodes, c: { ...p.nodes.b!, id: 'c', name: 'Third box' } as MeshNode }, rootIds: [...p.rootIds, 'c'] }; };

  it('keeps every change that failed, one for each text of each part', async () => {
    app.docStore.load(three());
    shut();
    change('m', 1.5); change('b', 1.6);
    text.openText('c', 't1');
    w.broken = true;
    open();
    await settled();
    expect(list()).toEqual([['m', 1.5], ['b', 1.6]]);
    expect(view().nodeId).toBe('c');
    w.broken = false;
    text.openUnsaved(view().unsaved[0]!);
    expect([view().nodeId, view().draft?.depthMm, app.useApp.getState().selection]).toEqual(['m', 1.5, ['m']]);
    await settled();
    expect(now().depthMm).toBe(1.5);
    expect(list()).toEqual([['b', 1.6]]);
    text.leaveIt(view().unsaved[0]!);
    expect(list()).toEqual([]);
  });
  it('never lays an older change that failed over a newer one', async () => {
    app.docStore.load(pair());
    w.broken = true;
    change('m', 1.5);
    await settled();
    expect(list()).toEqual([['m', 1.5]]);
    const old = view().unsaved[0]!;
    w.broken = false;
    change('m', 2);
    await settled();
    expect([now().depthMm, list(), view().nodeId]).toEqual([2, [], null]);
    text.openUnsaved(old);
    expect(view().draft).toBeNull();
    // Undo, and the part taken away, make it out of date as well.
    w.broken = 'refused';
    change('m', 2.5); change('b', 2.6);
    await settled();
    expect(list()).toEqual([['m', 2.5], ['b', 2.6]]);
    app.docStore.undo();
    expect(list()).toEqual([['b', 2.6]]);
    commands.delete(app.docStore, ['b']);
    expect(list()).toEqual([]);
  });
  it('opens nothing by itself, selects nothing and leaves the tool that is used alone', async () => {
    app.docStore.load(pair());
    shut();
    change('m', 1.5);
    app.useApp.setState({ selection: ['b'], tool: 'paint' as never });
    w.broken = true;
    open();
    await settled();
    expect([view().draft, app.useApp.getState().selection, app.useApp.getState().tool]).toEqual([null, ['b'], 'paint']);
    expect(list()).toEqual([['m', 1.5]]);
  });
  it('keeps a change that failed while it was open when it is closed', async () => {
    text.openText('m', 't1');
    w.broken = true;
    text.changeText({ depthMm: 1.5 });
    await settled();
    expect([view().error, list()]).toEqual(['It broke.', []]);
    text.finish();
    await settled();
    expect(list()).toEqual([['m', 1.5]]);
  });
  it('lets go of a click that hangs, so that the worker can be stopped', async () => {
    w.at = new Promise(() => undefined);
    text.textPick({ id: 'm', point: [0, -10, 15], normal: [0, -1, 0] } as never);
    await settled(100);
    const before = w.stopped;
    app.docStore.load(design());
    text.openText('m', 't1');
    await settled(9000);
    expect(w.stopped).toBe(before + 1);
  });

  it('random steps over three texts: what is shown is what is stored, and no change that failed is lost', async () => {
    let seed = 3, count = 0, listed = 0;
    const random = (n: number): number => { seed = (seed * 16807) % 2147483647; return Math.floor((n * seed) / 2147483647); }, tries = Number(process.env['TEXT_TRIES'] ?? 600);
    const inPart = (id: string): number | undefined => textsOf(app.docStore.project.nodes[id])[0]?.depthMm;
    /** The newest change of the text of each part, as long as nothing made it out of date. Every depth is given once, and they grow. */
    const newest = new Map<string, number>();
    let shown: string | null = null;
    app.docStore.load(three());
    for (let go = 0; go < tries; go++) {
      const id = ['m', 'b', 'c'][random(3)]!, step = random(12), about = () => `step ${go}: ${step} on ${id}`;
      if (step < 3 && app.docStore.project.nodes[id]) { text.openText(id, 't1'); if (inPart(id) !== undefined) shown = id; }
      else if (step < 6 && shown) { const d = 1 + ++count / 1000; text.changeText({ depthMm: d }); newest.set(shown, d); }
      else if (step === 6) { text.finish(); shown = null; }
      else if (step === 7) w.broken = [false, true, 'refused' as const][random(3)]!;
      else if (step === 8) { if (w.gate) open(); else shut(); }
      else if (step === 9) { const u = view().unsaved[0]; if (u) { text.openUnsaved(u); shown = view().nodeId; } }
      else if (step === 10) { app.docStore.undo(); newest.clear(); }
      else if (step === 11 && random(3) === 0) { app.docStore.load(three()); newest.clear(); shown = null; }
      else if (step === 11) { const [copy] = commands.duplicate(app.docStore, [id]); if (copy) expect(inPart(copy), about()).toBe(inPart(id)); }
      if (random(2)) await settled([50, 700, 9000][random(3)]);
      const s = view();
      if (s.draft) expect(s.nodeId, about()).toBe(shown); else if (step === 10) shown = null;
      if (s.draft && !s.pending) expect(s.draft, about()).toEqual(textsOf(app.docStore.project.nodes[s.nodeId!]).find((t) => t.id === s.draft!.id));
      for (const u of s.unsaved) expect(u.draft.depthMm, about()).toBeGreaterThan(inPart(u.nodeId) ?? 0);
      expect(new Set(s.unsaved.map((u) => u.key)).size, about()).toBe(s.unsaved.length);
      if (random(4)) continue;
      // At rest every newest change is in the design, or in the list.
      text.finish(); shown = null; if (w.gate) open();
      await settled(9000);
      for (const [part, d] of newest) if (inPart(part) !== d) { expect(view().unsaved.find((u) => u.nodeId === part)?.draft.depthMm, `${about()}, ${part}`).toBe(d); listed++; }
    }
    expect(count).toBeGreaterThan(tries / 15);
    expect(listed).toBeGreaterThan(tries / 100);
  }, 120_000);
});
