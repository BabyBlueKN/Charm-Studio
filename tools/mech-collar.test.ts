import { beforeAll, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, gearOf, hubFor, solidZones } from '@charm-studio/document';
import { solidPart } from '../packages/bambu3mf/src/solidRound';
import { buildMechanical } from '../packages/kernel/src/occt/mechParts';
import { setupOCCT } from '../packages/kernel/test/helpers';

beforeAll(setupOCCT);

it('6 makes a solid modifier for the locking screw at 15 percent infill', () => {
  const wheel = gearOf('wheel'), part = { ...wheel, ...hubFor(wheel, true), hubMm: 30 };
  const store = new DocumentStore(createProject());
  const id = commands.addMechanical(store, { part, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] } });
  const shape = buildMechanical(part);
  try {
    const { vertices, triangles } = shape.mesh({ tolerance: 0.01, angularTolerance: 0.15 });
    const zone = solidZones(store.project, id)[0]!;
    const modifier = solidPart({ positions: vertices, indices: triangles }, zone, 15, 2);
    expect(modifier?.settings).toMatchObject({ sparse_infill_density: '100%', wall_loops: '6' });
  } finally {
    shape.delete();
  }
});
