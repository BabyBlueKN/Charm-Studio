/** Solid plastic round threads (W-86) on the way from Edit through a cut in the Splitter and back: the part with the hole still knows it, and so it prints. */
import { describe, expect, it, vi } from 'vitest';
import { solidPart } from '@charm-studio/bambu3mf';
import { parseProject, serializeProject, solidZones, transformToMatrix, triangles, type MeshNode, type Project } from '@charm-studio/document';
import { writeGlb } from '@charm-studio/io';
import { loadEngine } from '@charm-studio/mesh';
import { browserHere, openWindow, type Win } from './windows.testing';

const rest = async (w: Win): Promise<void> => {
  await w.shared.arrived(); await w.model.quiet(); await w.model.keptId();
  await vi.waitFor(() => expect([w.model.useModel.getState().busy, w.model.useModel.getState().keeping]).toEqual([null, false]), { timeout: 20_000, interval: 5 });
};
/** The rings that each part of a design gives a file. */
const rings = (p: Project): number[] => p.rootIds.map((id) => {
  const n = p.nodes[id] as MeshNode, { positions, indices } = triangles(n), m = transformToMatrix(n.transform), at = positions.map((_, i) => { const v = 3 * Math.floor(i / 3), k = i % 3; return m[k]! * positions[v]! + m[4 + k]! * positions[v + 1]! + m[8 + k]! * positions[v + 2]! + m[12 + k]!; });
  return solidZones(p, id).filter((z) => solidPart({ positions: at, indices }, z, 15, 2)).length;
}).sort();

describe('a part that goes back into Edit after a cut', () => {
  it('keeps the solid plastic round its hole, also in a saved design', async () => {
    browserHere();
    const { Manifold } = await loadEngine(), g = Manifold.cube([60, 20, 10]).subtract(Manifold.cylinder(7, 2, 2, 48).translate([50, 10, 4])).getMesh(), w = await openWindow();
    const bytes = writeGlb([{ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts), rgb: new Uint8Array(g.triVerts.length).fill(200) }], [{ at: [50, 10, 10], n: [0, 0, 1], holeMm: 4, wideMm: 9.2, depthMm: 6 }]);
    w.bar.goToTab('splitter');
    await w.model.openModelFile(new File([bytes.slice()], 'Holder.glb'));
    await rest(w);
    w.bar.goToTab('editor');
    await rest(w);
    expect(rings(w.app.docStore.project)).toEqual([1]);
    w.bar.goToTab('splitter');
    await rest(w);
    w.model.selectPart(w.model.useModel.getState().now.parts[0]!.key);
    w.model.aim([1, 0, 0], 0.5);
    await vi.waitFor(() => expect(w.model.useModel.getState().places?.length).toBeGreaterThan(0), { timeout: 5_000, interval: 5 });
    await w.model.cutModel();
    await rest(w);
    w.bar.goToTab('editor');
    await rest(w);
    const p = w.app.docStore.project;
    expect(rings(p)).toEqual([0, 1]);
    expect(rings(parseProject(serializeProject(p)))).toEqual([0, 1]);
  }, 60_000);
});
