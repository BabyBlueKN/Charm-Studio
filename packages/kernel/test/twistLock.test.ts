import { beforeAll, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject, type ProfileRegion } from '@charm-studio/document';
import { measureVolume, makeBox } from 'replicad';
import { setupOCCT } from './helpers';
import { buildStampNode, buildHandleNode } from '../src/occt/stampNodes';

beforeAll(setupOCCT);
const square = (r: number): ProfileRegion => ({ outer: [[-r,-r],[r,-r],[r,r],[-r,r]], holes: [] });
it('builds the reviewed upright solid and circular mount from a saved new set', () => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Review', artwork: { source: null, detail:[square(18)], silhouette:[square(22)] } });
  const project = parseProject(serializeProject(store.project));
  const stamp = project.nodes[ids.stampId]!, handle = project.nodes[ids.handleId!]!;
  if (stamp.kind !== 'stamp' || handle.kind !== 'handle') throw Error('missing parts');
  expect(handle.settings.standard).toBe('V6.0');
  const h = buildHandleNode(handle.settings).shape!;
  expect(measureVolume(h)).toBeCloseTo(4417.832, 0);
  expect(h.boundingBox.bounds[0][2]).toBeCloseTo(0,4);
  const part = buildStampNode(stamp);
  expect(part.info.minRemainingMm).toBe(1.5);
  const sample = part.shape!.intersect(makeBox([-17.5,-17.5,0],[17.5,17.5,4]));
  expect(measureVolume(sample)).toBeCloseTo(3332.831, 1);
  stamp.settings.recess.manual = { x: 18, y: 0, angleDeg: 0 };
  expect(() => buildStampNode(stamp)).toThrow(/V6 needs/);
});

it('defaults to a continuous 1.5 mm web under the V6 engraving', () => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Engraved', mode: 'emboss',
    artwork: { source: null, detail: [square(8)], silhouette: [square(22)] } });
  const stamp = store.project.nodes[ids.stampId]!;
  if (stamp.kind !== 'stamp') throw Error('missing stamp');
  expect(stamp.settings.backingMm).toBe(7);
  expect(buildStampNode(stamp).info.minRemainingMm).toBe(1.5);
});
