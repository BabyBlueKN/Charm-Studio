/** Each safeguard of a learned start value on its own, and what is kept as a decision (W-72a). The marks, the engine's checks and the document are the real ones where they can be. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, type StampNode } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';

const at = vi.hoisted(() => {
  const kept = new Map<string, string>();
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: vi.fn((k: string, v: string) => void kept.set(k, v)), removeItem: (k: string) => void kept.delete(k) };
  Object.assign(globalThis, { localStorage: storage });
  const listeners = new Set<(p: unknown) => void>();
  return { kept, storage, listeners, doc: null as unknown as DocumentStore, api: {} as Record<string, ReturnType<typeof vi.fn>>, results: new Map<string, unknown>(), idle: vi.fn(async () => true) };
});
vi.mock('./app', () => ({
  docStore: new Proxy({}, { get: (_, k) => (k === 'subscribe' ? (f: (p: unknown) => void) => at.listeners.add(f) : typeof at.doc[k as 'project'] === 'function' ? (at.doc[k as 'undo'] as () => void).bind(at.doc) : at.doc[k as 'project']) }),
  kernel: { whenIdle: () => at.idle() }, toast: () => undefined, viewportRef: { current: null }, storage: {},
  useApp: Object.assign(() => undefined, { subscribe: () => () => undefined, getState: () => ({ selection: [], results: at.results }), setState: () => undefined }),
}));
vi.mock('./artworkSources', () => ({ designChecks: () => at.api }));
vi.mock('../printing/printing', () => ({ usePrinting: { subscribe: () => undefined, getState: () => ({}), setState: () => undefined } }));

const { applyLineMarks, lineFacts } = await import('./designOps');
const { designOf } = await import('./designOf');
const { marksFor, useLines, openLines, setLines, shownLines } = await import('./lineMarks');
const { changeFor, keepLines, startLines, takeOffer, useOffers, useStarts } = await import('./pictureLines');
const { forget, isAlways, learnedLines, LEARNING_KEY, setAlways, setLearning } = await import('./learning');
type Facts = ReturnType<typeof lineFacts>;

const box = (x0: number, y0: number, x1: number, y1: number): Region => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });
/** Two lines of different thickness, with room round them. */
const lines = [box(-25, -10, 25, -9), box(-25, 9, 25, 10.4)];
const where = { kind: 'photo', stamp: 'deboss', sizeMm: 60 };

function decided(width: number[], smooth: number[] = [], usual = 1) {
  const entry = (about: string, u: number) => (kept: number, i: number) => ({ about, of: `p-s${i}`, when: i, app: '1.0.0', situation: where, usual: u, proposed: u, kept });
  at.kept.set(LEARNING_KEY, JSON.stringify({ version: 1, on: true, decisions: [...width.map(entry('picture-line-width', usual)), ...smooth.map(entry('picture-line-smooth', 0))] }));
}
const record = () => (JSON.parse(at.kept.get(LEARNING_KEY) ?? '{"decisions":[]}') as { decisions: { about: string; of: string; usual: number; proposed: number; kept: number }[] }).decisions;
const mine = () => record().filter((d) => !/^p-s\d{1,2}$/.test(d.of)).map((d) => [d.about, d.usual, d.proposed, d.kept]);

let id: string;
const stamp = () => at.doc.project.nodes[id] as StampNode;
beforeEach(() => {
  at.kept.clear();
  at.storage.setItem.mockClear();
  at.results.clear();
  useStarts.setState({}, true);
  useOffers.setState({}, true);
  useLines.setState({ open: null, facts: null, asked: null, ghost: null });
  at.doc = new DocumentStore(createProject());
  at.doc.subscribe((p) => { for (const f of at.listeners) f(p); });
  id = commands.addCookieSet(at.doc, { name: 'A', artwork: { detail: lines, silhouette: [box(-30, -15, 30, 15)], source: { kind: 'png', fileName: 'secret name.png' } } }).stampId;
  at.idle = vi.fn(async () => true);
  at.api = {
    openLines: vi.fn(async (design: never, marks: never) => lineFacts(design, marks)),
    applyLines: vi.fn(async (design: never, marks: never) => { const c = structuredClone(design); applyLineMarks(c, marks); return c; }),
    thinPieces: vi.fn(async () => []),
  };
});

describe('how far a learned value goes', () => {
  const facts = (over: Partial<Facts>): Facts => ({ widthMm: 1, varied: false, exact: false, thinner: Array(15).fill(1), thicker: Array(15).fill(1), areas: false, rings: {}, pictureMm: 1, rough: true, ...over });
  const change = (f: Partial<Facts>) => changeFor(marksFor(designOf(stamp()), true), facts(f), where)?.change ?? null;

  it('takes the learned thickness where all lines can follow', () => {
    decided(Array(6).fill(1.6));
    expect(change({})).toEqual({ widthMm: 1.4 });
  });
  it('goes down to 0.5 mm at the least; an entry below that is damage and does not count', () => {
    decided(Array(20).fill(0.5), [], 0.6);
    expect(change({ widthMm: 0.6 })).toEqual({ widthMm: 0.5 });
    decided(Array(20).fill(0.1), [], 0.8);
    expect(change({ widthMm: 0.8 })).toBeNull();
  });
  it('comes back to where all lines have room, and stays at the usual one without any', () => {
    decided(Array(6).fill(1.6));
    expect(change({ thicker: [1, 1, 0.97, 0.9, 0.5] })).toEqual({ widthMm: 1.3 });
    expect(change({ thicker: [0.94, 0.9, 0.8, 0.5] })).toBeNull();
    decided(Array(6).fill(0.6));
    expect(change({ thinner: [1, 1, 0.9, 0.8] })).toEqual({ widthMm: 0.8 });
  });
  it('changes nothing in a picture without lines, or without wobbles', () => {
    decided(Array(6).fill(1.6), Array(6).fill(40));
    expect(change({ widthMm: null, rough: false })).toBeNull();
    expect(change({})).toEqual({ widthMm: 1.4, smooth: 0.25 });
  });
});

describe('a picture that was just imported', () => {
  // Without the word "Always" nothing is done by itself: see the next block.
  beforeEach(() => { setAlways(true, 'picture-line-width', 'picture-line-smooth'); });
  const thickness = (n: StampNode) => n.artwork.detail.map((g) => { const y = g.outer.map((q) => q[1]); return Math.round((Math.max(...y) - Math.min(...y)) * 100) / 100; }).sort();
  const said = (...messages: string[]) => at.results.set(id, { issues: messages.map((message) => ({ severity: 'warning', code: 'x', message })) });

  it('gets the learned lines in one step, all lines by the same amount, and one Undo gives the set as it was imported', async () => {
    decided(Array(6).fill(1.6));
    const before = structuredClone(at.doc.project.nodes), was = thickness(stamp());
    await startLines(id);
    expect(at.doc.undoLabel()).toBe('Lines from your last pictures');
    const usual = useStarts.getState()[id]!.width!, by = usual.start - usual.usual;
    expect(by).toBeGreaterThan(0.1);
    thickness(stamp()).forEach((mm, i) => expect(mm - was[i]!).toBeCloseTo(by, 1));
    at.doc.undo();
    expect(at.doc.project.nodes).toEqual(before);
    expect(at.doc.undoLabel()).not.toBe('Lines from your last pictures');
  });

  const unchanged = (before: StampNode) => {
    expect(stamp()).toEqual(before);
    expect(useStarts.getState()[id]).toBeUndefined();
  };
  it('stays as it is when more would be too thin to print', async () => {
    decided(Array(6).fill(1.6));
    const before = stamp();
    at.api.thinPieces = vi.fn(async (d: { entities: unknown[] }) => (d === (at.api.applyLines!.mock.settledResults[0]?.value as unknown) ? ['a', 'b'] : ['a']));
    await startLines(id);
    expect(at.api.applyLines).toHaveBeenCalledOnce();
    unchanged(before);
  });
  it('goes back when the finished stamp has a new warning, and not for one it had', async () => {
    decided(Array(6).fill(1.6));
    const before = stamp();
    said('Old');
    at.idle = vi.fn(async () => { if (at.idle.mock.calls.length === 2) said('Old', 'New'); return true; });
    await startLines(id);
    expect(at.idle).toHaveBeenCalledTimes(2);
    unchanged(before);
    said('Old');
    at.idle = vi.fn(async () => true);
    await startLines(id);
    expect(useStarts.getState()[id]).toBeDefined();
  });
  it('is left alone by it when the person is at the sliders, or changed the picture meanwhile', async () => {
    decided(Array(6).fill(1.6));
    const before = stamp();
    useLines.setState({ asked: { widthMm: 2 } });
    await startLines(id);
    unchanged(before);
    useLines.setState({ asked: null });
    at.idle = vi.fn(async () => { if (at.idle.mock.calls.length === 1) at.doc.transact('x', (d) => { (d.nodes[id] as StampNode).artwork.detail.pop(); }); return true; });
    await startLines(id);
    expect(at.doc.undoLabel()).toBe('x');
    expect(useStarts.getState()[id]).toBeUndefined();
  });
});

describe('while the lines of a new picture are measured, with "Always"', () => {
  beforeEach(() => { setAlways(true, 'picture-line-width', 'picture-line-smooth'); decided(Array(6).fill(1.6)); });
  const LABEL = 'Lines from your last pictures';
  /** At this measurement, counted from 1. */
  const during = (which: number, what: () => void) => { let n = 0; at.api.openLines = vi.fn(async (design: never, marks: never) => { if (++n === which) what(); return lineFacts(design, marks); }); };
  it.each([1, 2])('Undo of a replaced picture: the one that is back stays as it was (measurement %d)', async (which) => {
    const first = structuredClone(stamp().artwork);
    commands.replaceStampArtwork(at.doc, id, { detail: [box(-20, -8, 20, -7), box(-20, 8, 20, 9.2)], silhouette: [box(-30, -15, 30, 15)], source: { kind: 'png', fileName: 'other.png' } });
    during(which, () => at.doc.undo());
    await startLines(id);
    expect(at.doc.undoLabel()).not.toBe(LABEL);
    expect(stamp().artwork).toEqual(first);
    expect([useStarts.getState()[id], useOffers.getState()[id]]).toEqual([undefined, undefined]);
  });
  it('another change of the design: they are not put on top of it', async () => {
    during(1, () => at.doc.transact('x', (d) => { (d.nodes[id] as StampNode).name = 'B'; }));
    await startLines(id);
    expect([at.doc.undoLabel(), useStarts.getState()[id]]).toEqual(['x', undefined]);
    // Undone again: a Redo is not taken away either.
    during(1, () => { at.doc.transact('y', (d) => { (d.nodes[id] as StampNode).name = 'C'; }); at.doc.undo(); });
    await startLines(id);
    expect([at.doc.undoLabel(), at.doc.redoLabel()]).toEqual(['x', 'y']);
  });
  it('the place the app gives the new set, in the same step, is no change: they are put in', async () => {
    during(1, () => at.doc.transact('place', (d) => { (d.nodes[id] as StampNode).transform.position = [80, 0, 0]; }, { amendLast: true }));
    await startLines(id);
    expect([at.doc.undoLabel(), stamp().transform.position[0]]).toEqual([LABEL, 80]);
  });
  it('"Ask first": nothing is changed, and they are offered', async () => {
    const before = stamp();
    at.idle = vi.fn(async () => { setAlways(false, 'picture-line-width'); return true; });
    await startLines(id);
    expect(stamp()).toBe(before);
    expect(useStarts.getState()[id]).toBeUndefined();
    expect(useOffers.getState()[id]?.width?.start).toBeGreaterThan(1.2);
  });
});

describe('learned lines are offered', () => {
  const offer = () => useOffers.getState()[id];
  it('the stamp stays as it was imported until the person takes them, and Undo gives it back', async () => {
    decided(Array(6).fill(1.6));
    const before = stamp(), step = at.doc.historyMark();
    await startLines(id);
    expect([stamp() === before, at.doc.historyMark() === step, useStarts.getState()[id]]).toEqual([true, true, undefined]);
    expect(offer()).toMatchObject({ from: 6, width: { usual: 1.2 } });
    // Left alone: the usual lines are what was kept.
    await keepLines();
    const [, usual, proposed, kept] = mine().find(([about]) => about === 'picture-line-width')!;
    expect([proposed, kept]).toEqual([usual, usual]);
    await takeOffer(id, offer()!);
    expect(at.doc.undoLabel()).toBe('Lines from your last pictures');
    expect(useStarts.getState()[id]?.width).toEqual(offer()!.width);
    expect(isAlways('picture-line-width')).toBe(false);
    at.doc.undo();
    expect(stamp().artwork).toEqual(before.artwork);
    // The next picture asks again.
    await startLines(id);
    expect([stamp().artwork.detail, useStarts.getState()[id]]).toEqual([before.artwork.detail, undefined]);
  });
  it('a record with made-up decisions from outside changes no stamp', async () => {
    decided([], Array(20).fill(100));
    const before = stamp();
    await startLines(id);
    expect(stamp()).toBe(before);
  });
  it('after Always the next picture gets them, until it is forgotten', async () => {
    decided(Array(6).fill(1.6));
    await startLines(id);
    await takeOffer(id, offer()!, true);
    expect([isAlways('picture-line-width'), isAlways('picture-line-smooth')]).toEqual([true, false]);
    at.doc.undo();
    await startLines(id);
    expect([at.doc.undoLabel(), offer()]).toEqual(['Lines from your last pictures', undefined]);
    forget('picture-line-width');
    expect(isAlways('picture-line-width')).toBe(false);
  });
  it('is not offered when more would be too thin, and goes when it is forgotten or switched off', async () => {
    decided(Array(6).fill(1.6));
    at.api.thinPieces = vi.fn(async (d: { entities: unknown[] }) => (d === (at.api.applyLines!.mock.settledResults[0]?.value as unknown) ? ['a', 'b'] : ['a']));
    await startLines(id);
    expect(offer()).toBeUndefined();
    at.api.thinPieces = vi.fn(async () => []);
    await startLines(id);
    expect(offer()).toBeDefined();
    forget('picture-line-smooth');
    expect(offer()).toBeDefined();
    setLearning(false);
    expect(offer()).toBeUndefined();
  });
});

it('a filled eye that kept its points does not say what the lines were, after Undo and Redo', async () => {
  const round = (r: number) => Array.from({ length: 48 }, (_, i): [number, number] => [r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
  // The eye is the first piece.
  id = commands.addCookieSet(at.doc, { name: 'B', artwork: { detail: [{ outer: round(4), holes: [] }, ...lines], silhouette: [box(-30, -15, 30, 15)], source: null } }).stampId;
  const shown = async () => {
    const d = designOf(stamp());
    openLines(stamp(), d.entities.map((e) => e.id), d);
    await vi.waitFor(() => expect(useLines.getState().facts).not.toBeNull());
    return shownLines(useLines.getState())!.widthMm;
  };
  const usual = await shown();
  await setLines({ widthMm: 1.8 });
  expect(await shown()).toBe(1.8);
  at.doc.undo();
  expect(await shown()).toBe(usual);
  at.doc.redo();
  expect(await shown()).toBe(1.8);
  await setLines({ widthMm: usual! });
  at.doc.undo();
  expect(await shown()).toBe(1.8);
});

describe('what is kept', () => {
  it('waits for a change that is still being worked out, and is nothing when another design was opened meanwhile', async () => {
    await startLines(id);
    const d = designOf(stamp());
    openLines(stamp(), d.entities.map((e) => e.id), d);
    await vi.waitFor(() => expect(useLines.getState().facts).not.toBeNull());
    const width = () => mine().find(([about]) => about === 'picture-line-width')?.[3];
    void setLines({ widthMm: 1.6 });
    await keepLines();
    expect(width()).toBe(1.6);
    at.kept.delete(LEARNING_KEY);
    void setLines({ widthMm: 1.8 });
    const saved = keepLines();
    at.doc = new DocumentStore(createProject());
    await saved;
    expect(record()).toEqual([]);
  });

  const set = async (change: Parameters<typeof setLines>[0]) => {
    const d = designOf(stamp());
    openLines(stamp(), d.entities.map((e) => e.id), d);
    await vi.waitFor(() => expect(useLines.getState().facts).not.toBeNull());
    await setLines(change);
  };

  it('is what the lines were left at, once, without any name', async () => {
    // A line with wobbles, so that there is something to smooth.
    const x = Array.from({ length: 101 }, (_, i) => -25 + i / 2), wobbly = (y: number, k: number) => x.map((v, i): [number, number] => [v, y + 0.08 * Math.sin(i * k)]);
    id = commands.addCookieSet(at.doc, { name: 'B', artwork: { detail: [{ outer: [...wobbly(-1, 1.7), ...wobbly(0.4, 2.3).reverse()], holes: [] }], silhouette: [box(-30, -15, 30, 15)], source: { kind: 'png', fileName: 'secret name.png' } } }).stampId;
    await startLines(id);
    expect(mine()).toEqual([]);
    await set({ widthMm: 1.8 });
    await set({ widthMm: 1.6 });
    expect(mine()).toEqual([]);
    await keepLines();
    const [, usual, proposed, kept] = mine().find(([about]) => about === 'picture-line-width')!;
    expect([proposed, kept]).toEqual([usual, 1.6]);
    await set({ widthMm: 1.9 });
    await keepLines();
    expect(mine().filter(([about]) => about === 'picture-line-width').map((d) => d[3])).toEqual([1.9]);
    await set({ smooth: 0.4 });
    await keepLines();
    expect(mine().find(([about]) => about === 'picture-line-smooth')).toEqual(['picture-line-smooth', 0, 0, 40]);
    // Another edit that moves the points: the sliders start anew, what was asked stays true.
    at.doc.transact('Bigger', (d) => { for (const e of (d.nodes[id] as StampNode).artwork.design!.entities) if (e.kind !== 'stroke') for (const s of e.outer.segments) s.start = [s.start[0] * 1.1, s.start[1] * 1.1]; (d.nodes[id] as StampNode).artwork.detail.reverse(); });
    await keepLines();
    expect(mine().find(([about]) => about === 'picture-line-smooth')).toEqual(['picture-line-smooth', 0, 0, 40]);
    expect([...at.kept.values()].join()).not.toMatch(/secret|png/);
  });
  it('does not come back for a design made before it was forgotten', async () => {
    await startLines(id);
    await keepLines();
    expect(mine()).toHaveLength(2);
    forget('picture-line-width');
    await set({ widthMm: 1.8 });
    await keepLines();
    expect(mine().map((d) => d[0])).toEqual(['picture-line-smooth']);
    forget();
    await set({ widthMm: 1.5 });
    await keepLines();
    expect(mine()).toEqual([]);
  });
  it('off: no entry is written and none is used, also when it is switched off half way', async () => {
    decided(Array(6).fill(1.6), Array(6).fill(40));
    setLearning(false);
    const text = at.kept.get(LEARNING_KEY), before = stamp();
    at.storage.setItem.mockClear();
    await startLines(id);
    await keepLines();
    expect(stamp()).toBe(before);
    expect(at.api.openLines).not.toHaveBeenCalled();
    await set({ widthMm: 1.8 });
    await keepLines();
    expect(at.storage.setItem.mock.calls.filter(([k]) => k.startsWith('charm-studio:learning'))).toEqual([]);
    expect(at.kept.get(LEARNING_KEY)).toBe(text);

    // On again: the picture was brought in while it was off, so it still is no decision.
    setLearning(true);
    await keepLines();
    expect(mine()).toEqual([]);
    // Off while the lines are being measured.
    at.api.openLines = vi.fn(async (design: never, marks: never) => { setLearning(false); return lineFacts(design, marks); });
    const now = stamp();
    await startLines(id);
    expect(stamp()).toBe(now);
    expect(at.kept.has('charm-studio:learning-open')).toBe(false);
  });
});

it('says what is chosen and what the next picture starts at', () => {
  const words = () => learnedLines((mm) => `${mm} mm`).map((l) => `${l.title}: ${l.text}`);
  expect(words()).toEqual([]);
  decided([1.4, 1.4, 1.4, 1.4, 1.4, 1.4], [40], 0.8);
  expect(words()).toEqual(['Lines from pictures: You usually choose 1.4 mm. For the next one the app offers about 1.2 mm. From 6 pictures.', 'Smooth lines for pictures: Not enough to go by yet. From 1 picture.']);
  decided(Array(20).fill(1), []);
  expect(words()).toEqual(['Lines from pictures: You mostly keep them as they come. From 20 pictures.']);
});
