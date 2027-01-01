import { describe, expect, it, vi } from 'vitest';
import { mat4, type Vec3 } from '@charm-studio/core';
import { commands, transformToMatrix, type Transform } from '@charm-studio/document';
import type { Lying } from '../export/position';

interface Node { id: string; locked: boolean; transform: Transform }
const app = vi.hoisted(() => ({ project: { nodes: {} as Record<string, Node> }, results: new Map<string, { meshKey: string }>() }));
vi.mock('../printing/printing', () => ({ runPrinting: async (_: string, act: () => void) => { act(); return true; } }));
vi.mock('../state/app', () => ({ docStore: {}, kernel: {}, resultsAreCurrent: () => true, useApp: { getState: () => app } }));
vi.mock('../split/model', () => ({ LANES: 1 }));
vi.mock('./designShapes', () => ({ designParts: () => ({ nodes: Object.values(app.project.nodes), left: [] }) }));
const { designLaid, laidTransform, layDesignBack, useDesignLay } = await import('./designLay');

describe('a part of a design that is laid on another side', () => {
  it('stands on the plate with that side, over the middle it had', () => {
    // A slab of 4 by 20 by 30 mm whose corner is its origin, away from the middle of the plate.
    const t = { position: [50, -20, 0] as Vec3, rotation: [0, 0, 0] as Vec3, mirror: [false, false, false] as [boolean, boolean, boolean] }, corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k): Vec3 => [k & 1 ? 4 : 0, k & 2 ? 20 : 0, k & 4 ? 30 : 0]);
    const box = (of: Vec3[]) => [0, 1, 2].map((k) => { const v = of.map((p) => p[k]!); return [Math.min(...v), Math.max(...v)].map((n) => Math.round(n * 1000) / 1000 + 0); });
    const world = corners.map((p): Vec3 => [p[0] + 50, p[1] - 20, p[2]]), next = laidTransform(t, [1, 0, 0], Float32Array.from(world.flat())), m = transformToMatrix(next);
    const [x, y, z] = box(corners.map((p) => mat4.transformPoint(m, p)));
    expect(z).toEqual([0, 4]);
    expect([(x![0]! + x![1]!) / 2, (y![0]! + y![1]!) / 2]).toEqual([52, -10]);
    expect(x![1]! - x![0]!).toBeCloseTo(30, 3);
  });
});

describe('Undo for a design that was laid', () => {
  it('leaves what is locked since as it lies, and can still lay it back once it is free', async () => {
    const at = (x: number): Transform => ({ position: [x, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] }), lies = { down: [0, 0, -1], stands: 'stands' } as unknown as Lying, part = (key: string) => ({ key, turned: true, cleaner: false, was: lies, lies });
    const set = vi.spyOn(commands, 'setTransforms').mockImplementation((_, all) => { for (const { id, transform } of all) { const n = app.project.nodes[id]!; if (n.locked) throw new Error('locked'); app.project = { nodes: { ...app.project.nodes, [id]: { ...n, transform } } }; } });
    const laid = (): string[] => designLaid(useDesignLay.getState(), app.project as never, app.results as never).map((p) => p.key), x = (id: string): number => app.project.nodes[id]!.transform.position[0];
    app.project = { nodes: { a: { id: 'a', locked: false, transform: at(1) }, b: { id: 'b', locked: true, transform: at(2) } } };
    app.results = new Map([['a', { meshKey: 'a' }], ['b', { meshKey: 'b' }]]);
    useDesignLay.setState({ parts: [part('a'), part('b')], from: { a: at(10), b: at(20) }, of: Object.fromEntries(['a', 'b'].map((k) => [k, { transform: app.project.nodes[k]!.transform, mesh: k }])) });
    await layDesignBack();
    expect([x('a'), x('b')]).toEqual([10, 2]);
    expect(laid()).toEqual(['b']);
    app.project = { nodes: { ...app.project.nodes, b: { ...app.project.nodes.b!, locked: false } } };
    await layDesignBack();
    expect([x('a'), x('b')]).toEqual([10, 20]);
    expect(laid()).toEqual([]);
    set.mockRestore();
  });
});
