import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore } from './index';

describe('setting a design aside and going back to it (W-61)', () => {
  it('keeps the design and both directions of its undo steps, apart from the one opened meanwhile', () => {
    const s = new DocumentStore(createProject('One'));
    commands.addPrimitive(s, 'box');
    commands.addPrimitive(s, 'sphere');
    s.undo();
    const one = s.project, aside = s.park();
    s.load(createProject('Two'));
    expect(s.canUndo()).toBe(false);
    commands.addPrimitive(s, 'cone');
    const epoch = s.loadEpoch;
    s.resume(aside);
    expect(s.project).toBe(one);
    expect(s.loadEpoch).not.toBe(epoch);
    s.redo();
    expect(s.project.rootIds).toHaveLength(2);
    s.undo();
    s.undo();
    expect(s.project.rootIds).toHaveLength(0);
    expect(s.canUndo()).toBe(false);
  });
});
