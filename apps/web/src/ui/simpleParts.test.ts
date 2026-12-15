/** W-16c: simple mode hides settings, never the fact that one was changed, and never changes one. */
import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, type HandleNode, type StampNode } from '@charm-studio/document';
import { artworkLongest, changedSettings, neededThickness, pictureDepth, plainPurpose } from './simpleParts';

const square = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
function set() {
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Heart', artwork: { detail: [square(0, 0, 4, 4)], silhouette: [square(-20, -10, 40, 30)], source: null } });
  return { s, ids, stamp: () => s.project.nodes[ids.stampId] as StampNode };
}

describe('simple mode', () => {
  it('has nothing to mention about a fresh set', () => {
    const { s, ids } = set();
    for (const id of [ids.stampId, ids.cutterId!, ids.handleId!]) expect(changedSettings(s.project.nodes[id]!), id).toEqual([]);
  });

  it('names a changed setting, and nothing once it is back', () => {
    const { s, ids, stamp } = set();
    const was = stamp().settings.backingMm;
    commands.setStampSettings(s, ids.stampId, { backingMm: was + 1 });
    expect(changedSettings(stamp())).toEqual([`stamp thickness ${was + 1} mm`]);
    commands.setStampSettings(s, ids.stampId, { backingMm: was });
    expect(changedSettings(stamp())).toEqual([]);
  });

  it('reads the size, the depth and the thickness a stamp needs', () => {
    const { s, ids, stamp } = set();
    expect(artworkLongest(stamp())).toBeCloseTo(60, 6);
    expect(pictureDepth(stamp())).toEqual({ min: stamp().settings.detailMm, max: stamp().settings.detailMm });
    expect(neededThickness(stamp())).toBeLessThanOrEqual(stamp().settings.backingMm);
    expect(plainPurpose(s.project.nodes[ids.handleId!] as HandleNode)).toBe('Holds the stamp while you press');
  });
});
