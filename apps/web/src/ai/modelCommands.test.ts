import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, primitiveDefs, type PrimitiveNode } from '@charm-studio/document';
import { draftModelEdit, modelContext, parseModelOps } from './modelCommands';
import { MODEL_SHAPES, looksLikeModelEdit } from './modelContract';

const op = (o: Record<string, unknown>) => ({ parts: [], shape: null, size: null, xMm: null, yMm: null, zMm: null, rotateXDeg: null, rotateYDeg: null, rotateZDeg: null,
  factor: null, color: null, combine: null, text: null, letterHeightMm: null, depthMm: null, ...o });
const noBounds = () => undefined;
function store() {
  const s = new DocumentStore(createProject());
  const box = commands.addPrimitive(s, 'box', { offset: [0, 0, 0] });
  const ball = commands.addPrimitive(s, 'sphere', { offset: [40, 0, 0] });
  return { s, box, ball };
}

describe('assistant 3D edits', () => {
  it('names the same shapes and size keys as the document', () => {
    expect(Object.keys(MODEL_SHAPES).sort()).toEqual(Object.keys(primitiveDefs).sort());
    for (const [k, keys] of Object.entries(MODEL_SHAPES)) expect([...keys]).toEqual(primitiveDefs[k as keyof typeof primitiveDefs].params.map((p) => p.key));
  });

  it('lists every top-level part by ref with its size, place and selection', () => {
    const { s, box } = store();
    const c = modelContext(s.project, [box], noBounds);
    expect(c.parts.map((p) => [p.ref, p.kind, 'selected' in p])).toEqual([['m1', 'box', true], ['m2', 'sphere', false]]);
    expect(c.parts[0]!.size).toEqual(primitiveDefs.box.defaults);
  });

  it('drafts on a copy and commits every operation as one undo step, with new parts usable by later operations', async () => {
    const { s, box, ball } = store();
    const before = s.project;
    const draft = await draftModelEdit(s, s.revision, { operations: [
      op({ op: 'add_shape', shape: 'cylinder', size: { width: 6, depth: 6, height: 30 }, xMm: 0, yMm: 0, zMm: 0 }),
      op({ op: 'combine', parts: ['m1', 'new1'], combine: 'subtract' }),
      op({ op: 'set_size', parts: ['m2'], size: { width: 12, depth: 12, height: 12 } }),
      op({ op: 'move', parts: ['m2'], xMm: 5, zMm: 2 }),
      op({ op: 'color', parts: ['m2'], color: '#ff8800' }),
    ] }, noBounds);
    expect(s.project).toBe(before);
    expect(draft.lines[1]).toBe('Cut Cylinder out of Box');
    const { selection } = draft.commit();
    const p = s.project;
    const group = p.nodes[selection[0]!]!;
    expect(group.kind === 'group' && group.childIds).toEqual([box, expect.any(String)]);
    const hole = p.nodes[(group as { childIds: string[] }).childIds[1]!] as PrimitiveNode;
    expect([hole.primitive, hole.role, hole.params.height]).toEqual(['cylinder', 'hole', 30]);
    const sphere = p.nodes[ball] as PrimitiveNode;
    expect([sphere.params.width, sphere.transform.position, sphere.color]).toEqual([12, [45, 0, 2], '#ff8800']);
    s.undo();
    expect(s.project.rootIds).toEqual(before.rootIds);
    expect(s.project.nodes).toEqual(before.nodes);
  });

  it('refuses wrong refs, wrong size keys, locked parts and a document that changed', async () => {
    const { s, box } = store();
    await expect(draftModelEdit(s, s.revision, { operations: [op({ op: 'delete', parts: ['m9'] })] }, noBounds)).rejects.toThrow('No part m9');
    await expect(draftModelEdit(s, s.revision, { operations: [op({ op: 'set_size', parts: ['m1'], size: { radius: 3 } })] }, noBounds)).rejects.toThrow('has no size "radius"');
    await expect(draftModelEdit(s, s.revision, { operations: [op({ op: 'add_text', text: 'Hi' })] }, noBounds)).rejects.toThrow('not available');
    const stale = await draftModelEdit(s, s.revision, { operations: [op({ op: 'delete', parts: ['m2'] })] }, noBounds);
    commands.setLocked(s, [box], true);
    expect(() => stale.commit()).toThrow('changed');
    await expect(draftModelEdit(s, s.revision, { operations: [op({ op: 'move', parts: ['m1'], xMm: 1 })] }, noBounds)).rejects.toThrow('locked');
  });

  it('checks the shape of each operation', () => {
    for (const bad of [{}, { operations: [] }, { operations: [op({ op: 'explode', parts: ['m1'] })] }, { operations: [op({ op: 'move' })] },
      { operations: [op({ op: 'add_shape' })] }, { operations: [op({ op: 'color', parts: ['m1'], color: 'red' })] },
      { operations: [op({ op: 'combine', parts: ['m1'], combine: 'union' })] }, { operations: [op({ op: 'place', parts: ['m1', 'm2'], xMm: 1 })] },
      { operations: [op({ op: 'move', parts: ['m1'], xMm: 1e6 })] }])
      expect(() => parseModelOps(bad)).toThrow();
    expect(looksLikeModelEdit({ operations: [op({ op: 'move', parts: ['m1'], xMm: 1 })] })).toBe(true);
    expect(looksLikeModelEdit({ operations: [op({ op: 'Bash' })] })).toBe(false);
  });
});
