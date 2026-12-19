import { afterEach, expect, it, vi } from 'vitest';
import { designArtwork } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, type StampNode } from '@charm-studio/document';
import { applyLook, builtins, captureLook, readLooks, writeLooks } from './presets';

afterEach(() => vi.unstubAllGlobals());

it('keeps named looks locally, rejects duplicates and filters damaged or unexpected data', () => {
  let data = '{';
  vi.stubGlobal('localStorage', { getItem: () => data, setItem: (_: string, s: string) => { data = s; } });
  expect(readLooks()).toEqual([]);
  const good = { name: 'Dots', depth: 2, width: 0.7, margin: 0 };
  writeLooks([good]);
  expect(readLooks()).toEqual([good]);
  expect(() => writeLooks([good, good])).toThrow();
  expect(() => writeLooks([...builtins])).toThrow();
  data = JSON.stringify([null, ...builtins, ...[{ depth: 31 }, { line: -1 }, { width: 0 }, { mirror: true },
    { margin: 51 }, { name: ' ' }, { recess: {} }].map(x => ({ ...good, ...x })), good, good]);
  expect(readLooks()).toEqual([good]);
  writeLooks([]);
  expect(readLooks()).toEqual([]);
});

function setup() {
  const store = new DocumentStore(createProject());
  const detail = [{ outer: [[0, 0], [5, 0], [5, 5], [0, 5]] as [number, number][], holes: [] }];
  const design = designFromOutlines(detail, { heightMm: 3, draftDeg: 5, crownMm: 1 });
  const { stampId } = commands.addCookieSet(store, { name: 'Square', artwork: { detail, silhouette: detail, source: null } });
  expect(commands.setStampDesign(store, stampId, design, { generated: { detail, silhouette: detail, detailHeights: [3] } })).toEqual([]);
  return { store, stampId, stamp: () => store.project.nodes[stampId] as StampNode };
}

it('regenerates piece heights and changes only picture settings in one undo', () => {
  const { store, stampId, stamp } = setup();
  const before = store.project;
  const n = stamp();
  const look = { name: 'Stars', depth: 2, shape: 2, margin: 2.5 };
  applyLook(store, stampId, look);
  expect(captureLook(stamp(), 'Stars')).toEqual(look);
  expect(stamp().settings).toEqual({ ...n.settings, detailMm: 2, backingClearanceMm: 2.5 });
  expect(stamp().artwork.detailHeights).toEqual([2]);
  expect(stamp().artwork.design!.entities[0]!.id).toBe(n.artwork.design!.entities[0]!.id);
  for (const [id, node] of Object.entries(before.nodes)) if (id !== stampId) expect(store.project.nodes[id]).toBe(node);
  store.undo();
  expect(store.project.nodes).toEqual(before.nodes);
});

it('keeps the original project on failure', () => {
  const { store, stampId } = setup();
  const before = store.project;
  expect(() => applyLook(store, stampId, { name: 'Bad', depth: -2 })).toThrow();
  expect(store.project).toBe(before);
});

it('separates line and shape depths even when they shared a treatment', () => {
  const { store, stampId, stamp } = setup();
  const design = structuredClone(stamp().artwork.design!);
  design.entities.push({
    id: 'line', treatmentId: design.entities[0]!.treatmentId, kind: 'stroke', widthMm: 1, cap: 'round',
    path: { id: 'path', closed: false, points: [{ id: 'a', at: [7, 0] }, { id: 'b', at: [7, 5] }] },
  });
  expect(commands.setStampDesign(store, stampId, design, { generated: designArtwork(design) })).toEqual([]);
  const before = store.project.nodes;
  applyLook(store, stampId, { name: 'Two levels', depth: 2, line: 1.2, shape: 2, width: 0.8 });
  expect(captureLook(stamp(), 'Test')).toMatchObject({ line: 1.2, shape: 2, width: 0.8 });
  expect(stamp().artwork.detailHeights).toContain(1.2);
  store.undo();
  expect(store.project.nodes).toEqual(before);
});

it('uses the picture depth on a stamp without editable pieces', () => {
  const { store, stampId, stamp } = setup();
  expect(commands.setStampDesign(store, stampId, null)).toEqual([]);
  const before = store.project.nodes;
  applyLook(store, stampId, builtins[0]!);
  expect(stamp().settings.detailMm).toBe(1.5);
  expect(stamp().artwork.detailHeights).toEqual([1.5]);
  store.undo();
  expect(store.project.nodes).toEqual(before);
});
