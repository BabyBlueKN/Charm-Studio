import { afterEach, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { draftCookie } from './makeCookie';

vi.mock('../state/app', () => ({ kernel: {} }));
vi.mock('../phone/prepare', () => ({ prepare: vi.fn() }));
vi.mock('../ui/artworkImport', () => ({ mountOf: vi.fn() }));
vi.mock('../ui/StartParts', () => ({ boundsOfRegions: () => ({ x0: 0, y0: 0, x1: 10, y1: 10 }) }));
vi.mock('@charm-studio/kernel/browser', () => ({
  solveSize: async () => {
    const outer = [[0, 0], [60, 0], [60, 60], [0, 60]];
    const hole = [[3, 3], [3, 57], [57, 57], [57, 3]];
    return { artwork: { detail: [{ outer, holes: [hole] }], silhouette: [{ outer, holes: [] }] } };
  },
}));

const request = { shape: 'square', text: 'I', sizeMm: 60 };
const letters = async () => [{ outer: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][], holes: [] }];
afterEach(() => { vi.restoreAllMocks(); });

it('leaves the project and both history stacks intact when stamp lettering is rejected', async () => {
  const store = new DocumentStore(createProject());
  commands.addPrimitive(store, 'box');
  commands.addPrimitive(store, 'sphere');
  store.undo();
  const before = store.park();
  vi.spyOn(commands, 'setStampDesign').mockReturnValue([{ code: 'invalid', message: 'Rejected lettering' }]);
  await expect(draftCookie(store, store.revision, request, letters)).rejects.toThrow('Rejected lettering');
  expect(store.project).toBe(before.project);
  expect(store.park()).toEqual(before);
});

it('commits the checked set in one step without rerunning the design command on the live store', async () => {
  const store = new DocumentStore(createProject());
  const draft = await draftCookie(store, store.revision, request, letters);
  const design = vi.spyOn(commands, 'setStampDesign').mockReturnValue([{ code: 'invalid', message: 'Rejected replay' }]);
  expect(draft.commit().stampId).toBe(draft.target);
  expect(design).not.toHaveBeenCalled();
  expect(store.project.nodes).toEqual(draft.project.nodes);
  expect(store.park().undo).toHaveLength(1);
  store.undo();
  expect(store.project.rootIds).toEqual([]);
});
