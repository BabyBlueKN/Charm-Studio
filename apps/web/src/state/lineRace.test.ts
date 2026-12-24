import { expect, it, vi } from 'vitest';
import { createProject, commands, DocumentStore, designFromOutlines, type StampNode } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';

const store = vi.hoisted(() => ({ doc: null as unknown as DocumentStore, api: {} as Record<string, unknown> }));
vi.mock('./app', () => ({ get docStore() { return store.doc; }, useApp: Object.assign(() => undefined, { subscribe: () => () => undefined, getState: () => ({ selection: [] }), setState: () => undefined }), toast: () => undefined, viewportRef: { current: null }, kernel: {}, storage: {} }));
vi.mock('./artworkSources', () => ({ designChecks: () => store.api }));

const { applyLineMarks, lineFacts } = await import('./designOps');
const { openLines, setLines, useLines } = await import('./lineMarks');
const { useWorkspace } = await import('./workspace');
const { commitDesign } = await import('./design');

const box = (x0: number, y0: number, x1: number, y1: number): Region => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });
it('the piece chosen meanwhile stays chosen', async () => {
  store.doc = new DocumentStore(createProject());
  const lines = [box(-8, -8, 8, -7), box(-8, 7, 8, 8)], d = designFromOutlines(lines, { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
  const { stampId } = commands.addCookieSet(store.doc, { name: 'A', artwork: { detail: lines, silhouette: [box(-10, -10, 10, 10)], source: null } as never });
  expect(commitDesign(stampId, d, 'x')).toEqual({ ok: true });
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  store.api = {
    openLines: async (design: never, marks: never) => lineFacts(design, marks),
    applyLines: async (design: never, marks: never) => { await gate; const c = structuredClone(design); applyLineMarks(c, marks); return c; },
  };
  const stamp = () => store.doc.project.nodes[stampId] as StampNode, [a, b] = stamp().artwork.design!.entities.map((e) => e.id) as [string, string];
  useWorkspace.setState({ pieceSel: { stampId, ids: [a] } });
  openLines(stamp(), [a]);
  await vi.waitFor(() => expect(useLines.getState().facts).not.toBeNull());
  const work = setLines({ widthMm: 1.4 });
  // The other line is clicked while the first is still being worked out.
  useWorkspace.setState({ pieceSel: { stampId, ids: [b] } });
  openLines(stamp(), [b]);
  release();
  await work;
  expect(useWorkspace.getState().pieceSel.ids).toEqual([b]);
});
