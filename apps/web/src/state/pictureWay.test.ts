/** The preview answers in the direction of the cookie; a page that draws the picture itself turns it back. */
import { expect, it } from 'vitest';
import { difference, rect, totalArea, union } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, DocumentStore, type StampNode } from '@charm-studio/document';
import { cookiePreviewRegions } from '../../../../packages/kernel/src/occt/stampNodes';
import { planInPicture, turned, turnsPicture } from './pictureWay';

const f = union([rect(0, 0, 3, 17)], [rect(2, 14, 12, 17), rect(2, 7, 9, 10)]);
const stampOf = (): StampNode => {
  const store = new DocumentStore(createProject()), ids = commands.addCookieSet(store, { name: 'F', hole: false, artwork: { detail: f, silhouette: f, source: null } });
  return store.project.nodes[ids.stampId] as StampNode;
};

it.each([[true, false], [false, false], [true, true], [false, true]])('an F lies inside the outline and the cutter drawn round it: Flip picture %s, stamp mirrored %s', (mirror, mirrored) => {
  const s = stampOf(), stamp: StampNode = { ...s, settings: { ...s.settings, mirror }, transform: { ...s.transform, mirror: [mirrored, false, false] } };
  const plan = cookiePreviewRegions(stamp, defaultCutterSettings(), true), shown = planInPicture(plan, stamp);
  expect(totalArea(f)).toBeCloseTo(96, 6);
  expect(totalArea(difference(f, shown.outline))).toBe(0);
  expect(totalArea(difference(f, shown.cutter!.edge))).toBe(0);
  expect(turnsPicture(stamp)).toBe(mirror === mirrored);
  // As the preview answers, 44 mm² of the letter lie outside, and the letter turned with it lies inside.
  if (mirror === mirrored) {
    expect(totalArea(difference(f, plan.outline))).toBeCloseTo(44, 0);
    expect(totalArea(difference(turned(f), plan.outline))).toBe(0);
  }
});
