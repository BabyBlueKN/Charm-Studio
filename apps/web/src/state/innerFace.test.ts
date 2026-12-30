/** @vitest-environment node */
/** Looked into, the face of the cut is none of a part's own (Codex, curves 8): no tool of the 3D Editor takes it for a side. In a whole window without a browser. */
import { beforeEach, expect, it, vi } from 'vitest';
import { browserHere, openWindow } from './windows.testing';

vi.setConfig({ testTimeout: 60_000 });
beforeEach(() => browserHere());

it('builds on, lays on, measures and chooses only the sides of a part itself, not where it is cut open', async () => {
  const w = await openWindow(), actions = await import('./actions'), { chooseFace, useFace } = await import('./face');
  w.bar.goToTab('editor');
  const id = w.doc.commands.addPrimitive(w.app.docStore, 'box', { offset: [0, 0, 0] }), app = w.app.useApp;
  const side = { planar: true, axisX: [1, 0, 0], middle: [0, 0, 10], half: [10, 10] };
  const top = { point: [2, 3, 10], normal: [0, 0, 1], face: side };
  const asked = vi.fn(async () => top);
  Object.assign(w.app.kernel, { resolveFace: asked });
  const hit = { id, point: [2, 3, 10] as [number, number, number], normal: [0, 0, 1] as [number, number, number] };
  const state = () => { const s = app.getState(); return JSON.stringify([s.project, s.measure, s.selection, s.tool, useFace.getState().face?.id]); };
  const uses: [string, (inner?: true) => Promise<void>][] = [
    ['workplane', (inner) => actions.setWorkplaneFromHit({ ...hit, ...(inner && { inner }) })],
    ['measure', (inner) => actions.measurePick({ ...hit, ...(inner && { inner }) })],
    ['place', (inner) => actions.placeSelectionOnFace({ ...hit, ...(inner && { inner }) })],
    ['select', (inner) => chooseFace({ ...hit, ...(inner && { inner }) } as never)],
  ];
  for (const [tool, use] of uses) {
    app.setState({ tool: tool as never, selection: [id] });
    asked.mockClear();
    const before = state();
    await use(true);
    expect([asked.mock.calls.length, state()], tool).toEqual([0, before]);
    // The same place on the part itself is taken: its exact side is asked for, or the tool is done.
    await use();
    expect([asked.mock.calls.length, state()], tool).not.toEqual([0, before]);
  }
  expect(app.getState().toasts.some((t) => t.text.includes('cut open'))).toBe(true);
});
