import { expect, test } from 'vitest';
import { convexCounter } from '../src/occt/convexCounter';

test('draft plane intersections keep a square root after the short counter chamfer disappears', () => {
  const inset = 4*Math.tan(5*Math.PI/180);
  const c = convexCounter([[0,0],[0,9.9],[0.1,10],[10,10],[10,0]],4,inset)!;
  expect(c.base).toHaveLength(4);
  for (const coord of c.base.flat()) expect(Math.min(coord,10-coord)).toBeCloseTo(inset,8);
  expect(c.walls[1]).toHaveLength(3);
  for (const wall of c.walls) {
    const a = wall[0]!, b = wall[wall.length-1]!;
    const dx = b[0]-a[0], dy = b[1]-a[1];
    for (const [x,y,z] of wall) if (z < 4) {
      const offset = ((x-a[0])*dy-(y-a[1])*dx)/Math.hypot(dx,dy);
      expect(Math.atan2(offset,4-z)*180/Math.PI).toBeCloseTo(5,7);
    }
  }
  expect(convexCounter([[0,0],[0,1],[1,1],[1,0]],4,0.6)).toBeNull();
  expect(convexCounter([[0,0],[0,5],[2,2],[5,5],[5,0]],4,inset)).toBeNull();
});
