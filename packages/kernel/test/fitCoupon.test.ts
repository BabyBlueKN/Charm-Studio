import { beforeAll, expect, it } from 'vitest';
import { getOC, measureVolume } from 'replicad';
import { fitCoupon, fitTestSteps, fitTestLabel } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, parseProject, serializeProject } from '@charm-studio/document';
import { buildFitCoupon } from '../src/occt/fitCoupon';
import { seatRemoved } from '../src/occt/seat';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';
import { auditStl } from './accuracyMesh';

beforeAll(setupOCCT);

it('uses the released receiver at zero before engraving', () => {
  const ring = buildFitCoupon(0, false);
  const { width, depth, height } = fitCoupon;
  expect(width * depth * height - measureVolume(ring)).toBeCloseTo(seatRemoved('V7.1', 15), 5);
  ring.delete();
});

it('builds five stepped, engraved receivers and one upright handle on the A1', async () => {
  const store = new DocumentStore(createProject());
  commands.addFitTest(store);
  const { nodes, rootIds } = parseProject(serializeProject(store.project));
  expect(rootIds.map(id => nodes[id]!.name)).toEqual(['Handle', ...fitTestSteps.map(s => 'Ring ' + fitTestLabel(s) + ' mm')]);
  const ev = new Evaluator();
  try {
    for (const id of rootIds) {
      const n = nodes[id]!;
      const memo = new Map<string, string | null>();
      const key = ev['geomKey'](nodes, id, memo)!;
      const entry = await ev['build'](nodes, id, key, memo, { built: 0, hits: 0 });
      if (!entry.shape) throw Error(entry.error);
      const shape = entry.shape;
      const oc = getOC();
      const check = new oc.BRepCheck_Analyzer(shape.wrapped as never, true, false, false);
      expect(check.IsValid()).toBe(true);
      check.delete();
      const stl = await ev.exportStl({ nodes, rootIds: [id] });
      expect(auditStl(stl.bytes, shape)).toMatchObject({ badEdges: 0, badVertices: 0, degenerate: 0, positive: true });
      const bounds = shape.boundingBox;
      for (const pt of bounds.bounds) for (const i of [0, 1] as const)
        expect(Math.abs(pt[i] + n.transform.position[i])).toBeLessThan(128);
      bounds.delete();
      if (n.kind === 'handle') {
        expect(n.settings.standard).toBe('V7.1');
        continue;
      }
      if (n.kind !== 'primitive' || n.fitStep === undefined) throw Error('Missing receiver');
      const planes: number[] = [];
      for (const face of shape.faces) {
        const b = face.boundingBox;
        const [lo, hi] = b.bounds;
        if (hi[2] - lo[2] < 0.00001) planes.push(lo[2]);
        b.delete();
        face.delete();
      }
      // Rib top is 1.12 mm from the seat plane. Clearance grows towards the bed.
      expect(planes.some(z => Math.abs(1.12 - z - n.fitStep!) < 0.00001)).toBe(true);
      expect(planes.filter(z => Math.abs(z - (fitCoupon.height - fitCoupon.engraving)) < 0.00001).length).toBe(fitTestLabel(n.fitStep).length);
      expect(planes.some(z => Math.abs(z - 2.5) < 0.00001)).toBe(true);
    }
  } finally {
    ev.reset();
  }
}, 120000);
