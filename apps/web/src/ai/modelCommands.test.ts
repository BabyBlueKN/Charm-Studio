import { describe, expect, it } from 'vitest';
import { aabb } from '@charm-studio/core';
import { commands, createProject, defaultTextSpec, DocumentStore, primitiveDefs, worldMatrix, type PrimitiveNode } from '@charm-studio/document';
import { draftModelEdit, modelContext, parseModelOps } from './modelCommands';
import { MODEL_SHAPES, looksLikeModelEdit } from './modelContract';

const op = (o: Record<string, unknown>) => ({ parts: [], shape: null, size: null, xMm: null, yMm: null, zMm: null, rotateXDeg: null, rotateYDeg: null, rotateZDeg: null,
  factor: null, color: null, combine: null, text: null, letterHeightMm: null, maxWidthMm: null, depthMm: null, ...o });
const noBounds = () => undefined;
function store() {
  const s = new DocumentStore(createProject());
  const box = commands.addPrimitive(s, 'box', { offset: [0, 0, 0] });
  const ball = commands.addPrimitive(s, 'sphere', { offset: [40, 0, 0] });
  return { s, box, ball };
}

describe('assistant 3D edits', () => {
  it('places a combined part by its resized world box even when live bounds are stale', async () => {
    const { s, box, ball } = store();
    const bounds = (id: string) => {
      const n = s.project.nodes[id] as PrimitiveNode;
      const [w, d, h] = primitiveDefs[n.primitive].size(n.params);
      return aabb.transform({ min: [-w / 2, -d / 2, 0], max: [w / 2, d / 2, h] }, worldMatrix(s.project, id));
    };
    const draft = await draftModelEdit(s, s.revision, { operations: [
      op({ op: 'set_size', parts: ['m1'], size: { width: 64 } }),
      op({ op: 'combine', parts: ['m1', 'm2'], combine: 'union' }),
      op({ op: 'place', parts: ['new1'], xMm: 0, yMm: 0, zMm: 0 }),
    ] }, bounds);
    draft.commit();
    const world = aabb.union(bounds(box), bounds(ball));
    expect(aabb.center(world).slice(0, 2)).toEqual([0, 0]);
    expect(world.min[2]).toBe(0);
    expect(modelContext(s.project, [], noBounds).parts[0]!.positionMm).toEqual([0, 0, 0]);
  });

  it('combines newly added shapes and rotated text using the offset of its outlines', async () => {
    const s = new DocumentStore(createProject());
    const letters = async () => ({ regions: [{ outer: [[10, 5], [30, 5], [30, 15], [10, 15]] as [number, number][], holes: [] }], spec: defaultTextSpec('HI') });
    const draft = await draftModelEdit(s, s.revision, { operations: [
      op({ op: 'add_shape', shape: 'box', size: { width: 10, depth: 10, height: 4 }, xMm: 0 }),
      op({ op: 'add_text', text: 'HI', xMm: 60, yMm: 10, zMm: 3 }),
      op({ op: 'rotate', parts: ['new2'], rotateZDeg: 90 }),
      op({ op: 'combine', parts: ['new1', 'new2'], combine: 'union' }),
    ] }, noBounds, letters);
    // Rotating around (40, 0) puts the letters at X 25..35, Y 10..30.
    expect(draft.project.nodes[draft.target!]!.transform.position).toEqual([15, 12.5, 0]);
  });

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
    const { selection, placed } = draft.commit();
    expect(placed).toHaveLength(2); // the cylinder, placed on purpose, and the group it went into
    expect(placed).toContain(selection[0]);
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

  it('centers new 3D letters on the point asked for, and shows what a combined part holds', async () => {
    const { s } = store();
    // Letters drawn 10..30 by 5..15 around their origin, as fonts do.
    const letters = async () => ({ regions: [{ outer: [[10, 5], [30, 5], [30, 15], [10, 15]] as [number, number][], holes: [] }], spec: defaultTextSpec('HI') });
    const d = await draftModelEdit(s, s.revision, { operations: [op({ op: 'add_text', text: 'HI', xMm: 0, yMm: -12.5, zMm: 40 }),
      op({ op: 'combine', parts: ['m1', 'm2'], combine: 'subtract' })] }, noBounds, letters);
    d.commit();
    const text = Object.values(s.project.nodes).find((n) => n.kind === 'text')!;
    expect(text.transform.position).toEqual([-20, -22.5, 40]);
    const group = modelContext(s.project, [], noBounds).parts.find((p) => p.kind === 'group')!;
    expect(group.contents!.map((c) => [c.kind, 'hole' in c])).toEqual([['box', false], ['sphere', true]]);
  });

  it('makes letters smaller to fit a maximum width, measured on the real outlines', async () => {
    const { s } = store();
    const caps: number[] = [];
    // A word 6 mm wide per millimetre of capital height.
    const letters = async (_: string, cap: number) => { caps.push(cap); return { regions: [{ outer: [[0, 0], [6 * cap, 0], [6 * cap, cap], [0, cap]] as [number, number][], holes: [] }], spec: defaultTextSpec('CHARM') }; };
    const d = await draftModelEdit(s, s.revision, { operations: [op({ op: 'add_text', text: 'CHARM', letterHeightMm: 8, maxWidthMm: 36, xMm: 0, yMm: 0, zMm: 0 })] }, noBounds, letters);
    expect(caps).toEqual([8, 6]);
    expect(d.lines[0]).toBe('Add the 3D text "CHARM" (6 mm letters, 36 × 6 mm, 3 mm thick) centered at 0, 0, 0');
    await expect(draftModelEdit(s, s.revision, { operations: [op({ op: 'add_text', text: 'CHARM', maxWidthMm: 5 })] }, noBounds, letters)).rejects.toThrow('cannot fit');
  });

  it('puts unplaced new parts side by side and uses a repeated part only once', async () => {
    const s = new DocumentStore(createProject());
    const d = await draftModelEdit(s, s.revision, { operations: [op({ op: 'add_shape', shape: 'box', size: { width: 10, depth: 10, height: 10 } }),
      op({ op: 'add_shape', shape: 'box', size: { width: 10, depth: 10, height: 10 } })] }, noBounds);
    d.commit();
    const xs = Object.values(s.project.nodes).map((n) => n.transform.position[0]);
    expect(xs).toEqual([0, 15]);
    expect(parseModelOps({ operations: [op({ op: 'move', parts: ['m1', ' m1'], xMm: 1 })] })[0]!.parts).toEqual(['m1']);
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
