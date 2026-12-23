/**
 * After every edit the shapes in the 3D view (kept ones and new ones together, as the client holds
 * them) must be those of a full rebuild by a fresh evaluator.
 */
import { beforeAll, expect, it } from 'vitest';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type NodeId, type StampNode } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import type { EvalRequest, MeshData } from '../src/types';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

/** A mesh without the numbers OCCT gives its faces, which are memory addresses. */
const content = (m: MeshData | undefined) => m && { ...m, faceGroups: m.faceGroups.filter((_, i) => i % 3 !== 2) };

it('edits, undo, redo, copies, removal, printer and handle changes show what a full rebuild shows', async () => {
  const s = new DocumentStore(createProject());
  const artwork = (x: number) => ({ detail: [rect(x, 6, x + 5, 24), rect(20, 8, 30, 12)], silhouette: [rect(0, 0, 40, 30)], source: null });
  const { stampId, cutterId, handleId } = commands.addCookieSet(s, { name: 'Set', artwork: artwork(6) });
  const box = commands.addPrimitive(s, 'box');
  const kept = new Evaluator(), held = new Map<string, MeshData>();
  let generation = 0, copies: NodeId[] = [];
  const move = (id: NodeId, by: [number, number, number], turn = 0) => s.transact('Move', (d) => {
    const t = d.nodes[id]!.transform;
    t.position = [t.position[0] + by[0], t.position[1] + by[1], t.position[2] + by[2]];
    t.rotation = [0, 0, t.rotation[2] + turn];
  });
  const steps: [string, () => unknown, sent?: number][] = [
    ['first build', () => {}],
    ['move the stamp', () => move(stampId, [5, 0, 0]), 0],
    ['turn the box', () => move(box, [0, 3, 0], 30), 0],
    ['stamp height', () => commands.setStampSettings(s, stampId, { backingMm: 4.6 }), 1],
    ['undo', () => s.undo(), 0],
    ['redo', () => s.redo(), 0],
    ['cutter height', () => commands.setCutterSettings(s, cutterId!, { heightMm: 19 }), 1],
    ['one shape of the artwork', () => commands.replaceStampArtwork(s, stampId, artwork(7)), 1],
    ['undo the shape', () => s.undo(), 0],
    ['box size', () => commands.setParams(s, box, { width: 31 }), 1],
    ['copy the set', () => { copies = commands.duplicate(s, [stampId, cutterId!, handleId!]); }, 0],
    ['the copy on its own', () => commands.setStampSettings(s, copies.find((id) => s.project.nodes[id]!.kind === 'stamp')!, { backingMm: 5.2 }), 1],
    ['delete the copy', () => commands.delete(s, copies), 0],
    ['undo the delete', () => s.undo(), 0],
    ['printer', () => commands.setPrinter(s, { modelId: 'N2S', modelName: 'A1', bedType: 'Textured PEI Plate', nozzles: [{ diameterMm: 0.2, material: 'stainless_steel', flow: 'Standard' }] }), 0],
    ['handle size', () => commands.setSetParts(s, stampId, { sizeMm: 25 })],
    ['no handle', () => commands.setSetParts(s, stampId, { handle: false, hole: false })],
    ['undo to the start of the handle changes', () => { s.undo(); s.undo(); }],
  ];
  for (const [label, edit, sent] of steps) {
    edit();
    const request = (knownMeshKeys: string[]): EvalRequest => ({ generation: ++generation, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys });
    const now = await kept.evaluate(request([...held.keys()]));
    for (const r of now.results) if (r.mesh) held.set(r.meshKey!, r.mesh);
    const fresh = new Evaluator(), full = await fresh.evaluate(request([]));
    const strip = (rs: typeof now.results) => rs.map(({ mesh: _mesh, ...r }) => r);
    expect(strip(now.results), label).toEqual(strip(full.results));
    for (const r of full.results) {
      expect(r.error, label).toBeUndefined();
      expect(r.volume, label).toBeGreaterThan(0);
      expect(content(held.get(r.meshKey!)), `${label}: ${s.project.nodes[r.id]!.kind}`).toEqual(content(r.mesh));
    }
    if (sent !== undefined) expect(now.results.filter((r) => r.mesh), label).toHaveLength(sent);
    // Exports read the exact shapes, not the display meshes.
    const only = { nodes: s.project.nodes, rootIds: s.project.rootIds };
    expect(await kept.exportMeshes(only), label).toEqual(await fresh.exportMeshes(only));
    fresh.reset();
  }
  expect((s.project.nodes[stampId] as StampNode).settings.backingMm).toBe(4.6);
  kept.reset();
}, 240_000);
