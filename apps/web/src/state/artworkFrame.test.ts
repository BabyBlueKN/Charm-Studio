import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, type StampNode } from '@charm-studio/document';
import { artworkPointFromWorld, worldPointFromArtwork } from './artworkFrame';

const square = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });

function setup(mirror: boolean) {
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'A', artwork: { detail: [square(2, 3, 8, 9)], silhouette: [square(-20, -20, 20, 20)], source: null }, stampSettings: { mirror } });
  // A stamp that is moved and turned (non-default pose), so the mapping is really exercised.
  commands.setTransform(s, ids.stampId, { position: [37.25, -12.5, 4], rotation: [0, 0, 30] });
  return { s, stamp: () => s.project.nodes[ids.stampId] as StampNode, ids };
}

describe('artwork face mapping', () => {
  for (const mirror of [true, false]) {
    it(`round-trips artwork points through world space (mirror ${mirror})`, () => {
      const { s, stamp } = setup(mirror);
      for (const at of [[0, 0], [12.345, -6.789], [-25.01, 31.2]] as [number, number][]) {
        const world = worldPointFromArtwork(s.project, stamp(), at);
        const back = artworkPointFromWorld(s.project, stamp().id, world)!;
        expect(back.stamp.id).toBe(stamp().id);
        expect(back.at[0]).toBeCloseTo(at[0], 9);
        expect(back.at[1]).toBeCloseTo(at[1], 9);
      }
    });

    it(`puts the working face at the top of the backing and ignores height when mapping back (mirror ${mirror})`, () => {
      const { s, stamp } = setup(mirror);
      const n = stamp();
      const base = worldPointFromArtwork(s.project, n, [5, 6]);
      const raised = worldPointFromArtwork(s.project, n, [5, 6], 3);
      // Rotation is about Z only, so the face height is the stamp's Z plus its backing.
      expect(base[2]).toBeCloseTo(4 + n.settings.backingMm, 9);
      expect(raised[2] - base[2]).toBeCloseTo(3, 9);
      // A point on top of raised artwork maps to the same artwork position as the base under it.
      const a = artworkPointFromWorld(s.project, n.id, base)!.at, b = artworkPointFromWorld(s.project, n.id, raised)!.at;
      expect(b[0]).toBeCloseTo(a[0], 9);
      expect(b[1]).toBeCloseTo(a[1], 9);
    });
  }

  it('mirrors x exactly when the stamp mirrors its artwork', () => {
    const { s, stamp } = setup(true);
    commands.setTransform(s, stamp().id, { position: [0, 0, 0], rotation: [0, 0, 0] });
    expect(worldPointFromArtwork(s.project, stamp(), [7, 2])).toEqual([-7, 2, stamp().settings.backingMm]);
  });

  it('returns null for objects that are not stamps', () => {
    const { s, ids } = setup(true);
    expect(artworkPointFromWorld(s.project, ids.cutterId!, [0, 0, 0])).toBeNull();
  });
});
