import 'fake-indexeddb/auto';
import { commands, createProject, parseProject } from '@charm-studio/document';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openProjectFile, saveProject } from './actions';
import { docStore, storage, useApp } from './app';

vi.mock('@charm-studio/kernel/browser', () => ({
  KernelClient: class {
    update() {}
  },
}));

const autosavedAt = '2026-12-14T12:00:00.000Z';

describe('unsaved project protection', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    docStore.load(createProject());
    useApp.setState({ toasts: [], fileName: null });
  });

  afterEach(async () => {
    await storage.clearAutosave();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects an invalid Open before prompting and preserves the project and autosave', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const id = commands.addPrimitive(docStore, 'box', { params: { width: 37 } });
    const project = docStore.project;
    expect(await storage.saveNow(project)).toBeTruthy();
    const snapshot = await storage.loadAutosave();
    expect(snapshot?.project.nodes[id]).toMatchObject({ params: { width: 37 } });
    useApp.setState({ autosavedAt: snapshot!.savedAt });
    const revision = docStore.revision;

    await openProjectFile(new File(['{'], 'broken.wcad'));

    expect(useApp.getState().toasts).toContainEqual(expect.objectContaining({ kind: 'error' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(docStore.project).toBe(project);
    expect(docStore.revision).toBe(revision);
    expect(useApp.getState()).toMatchObject({ dirty: true, autosavedAt: snapshot!.savedAt });
    expect(await storage.loadAutosave()).toEqual(snapshot);
  });

  it('clears the autosave timestamp after Save even if an earlier autosave completes late', async () => {
    const schedule = vi.spyOn(storage, 'scheduleAutosave');
    const write = vi.fn<(blob: Blob) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal('window', {
      showSaveFilePicker: async () => ({
        name: 'saved.wcad',
        createWritable: async () => ({ write, close: async () => {} }),
      }),
    });
    const id = commands.addPrimitive(docStore, 'box', { params: { width: 43 } });
    const onAutosaved = schedule.mock.lastCall?.[2];
    expect(onAutosaved).toBeTypeOf('function');
    onAutosaved!(autosavedAt);
    expect(useApp.getState()).toMatchObject({ dirty: true, autosavedAt });

    await saveProject();

    expect(write).toHaveBeenCalledTimes(1);
    expect(parseProject(await write.mock.calls[0]![0].text()).nodes[id]).toMatchObject({ params: { width: 43 } });
    expect(useApp.getState()).toMatchObject({ dirty: false, fileName: 'saved.wcad', autosavedAt: null });
    onAutosaved!('2026-12-14T12:00:01.000Z');
    expect(useApp.getState().autosavedAt).toBeNull();

    commands.addPrimitive(docStore, 'box', { params: { width: 47 } });
    schedule.mock.lastCall?.[2]?.(autosavedAt);
    expect(useApp.getState()).toMatchObject({ dirty: true, autosavedAt });
  });
});
