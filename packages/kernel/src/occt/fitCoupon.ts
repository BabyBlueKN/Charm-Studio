import { deserializeShape, makeBox, type Shape3D } from 'replicad';
import { fitCoupon as c, fitTestLabel, fitTestSteps } from '@charm-studio/defaults';
import { twistLockParts } from './twistLockParts';
import type { Point2, ProfileRegion } from '@charm-studio/document';
import { buildProfile } from './primitives';

// Continuous strokes two nozzle lines wide. The zero has a clockwise inner wire.
function engraving(step: number): Shape3D {
  const label = fitTestLabel(step);
  const glyphs: Record<string, Point2[]> = {
    '0': [[0,0],[4,0],[4,7],[0,7]],
    '1': [[2,0],[3,0],[3,7],[2,7],[1,6],[1,5],[2,6]],
    '5': [[0,0],[4,0],[4,4],[1,4],[1,6],[4,6],[4,7],[0,7],[0,3],[3,3],[3,1],[0,1]],
    '.': [[0,0],[1,0],[1,1],[0,1]],
    '-': [[0,3],[4,3],[4,4],[0,4]],
    '+': [[1.5,1.5],[2.5,1.5],[2.5,3],[4,3],[4,4],[2.5,4],[2.5,5.5],[1.5,5.5],[1.5,4],[0,4],[0,3],[1.5,3]],
  };
  let x = label === '0' ? -2 : -10.5;
  const regions: ProfileRegion[] = [];
  for (const ch of label) {
    const place = ([dx, dy]: Point2): Point2 => [(x + dx) * c.stroke, -12 + dy * c.stroke];
    const hole: Point2[] = [[1,1],[1,6],[3,6],[3,1]];
    regions.push({ outer: glyphs[ch]!.map(place), holes: ch === '0' ? [hole.map(place)] : [] });
    x += ch === '.' ? 2 : 5;
  }
  return buildProfile(regions, c.engraving + 1).translate([0, 0, c.height - c.engraving]) as Shape3D;
}

/** Rear down like the stamp. Positive clearance moves the ramps towards the bed.
 * Splice in the constant-section regions above the cone and below the stops,
 * leaving both the 45 degree opening and the bridge at their released depths. */
export function buildFitCoupon(step: number, engraved = true): Shape3D {
  if (!fitTestSteps.includes(step)) throw new Error('Unknown fit test step');
  const owned: Shape3D[] = [];
  const keep = (s: Shape3D) => { owned.push(s); return s; };
  try {
    const tool = keep((deserializeShape(twistLockParts('V7.1').tool) as Shape3D).translate([0, c.seatY, 0]) as Shape3D);
    let blank: Shape3D = keep(makeBox([-c.width / 2, -c.depth / 2, 0], [c.width / 2, c.depth / 2, c.height]));
    if (step === 0) blank = keep(blank.cut(tool) as Shape3D);
    else {
      for (const [lo, hi, shift] of [[-1, 0.95, 0], [0.95, 1.85, -step], [1.85, 3, 0]] as const) {
        const slab = keep(makeBox([-11, -14, lo], [11, 14, hi]));
        const moved = keep((tool.clone() as Shape3D).translate([0, 0, shift]) as Shape3D);
        const section = keep(moved.intersect(slab) as Shape3D);
        blank = keep(blank.cut(section) as Shape3D);
      }
    }
    if (engraved) blank = keep(blank.cut(keep(engraving(step))) as Shape3D);
    return blank.clone() as Shape3D;
  } finally {
    for (const s of owned.reverse()) s.delete();
  }
}
