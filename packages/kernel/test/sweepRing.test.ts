import { expect, test } from 'vitest';
import type { Ring } from '@charm-studio/contours';
import { sweepRing } from '../src/occt/sweepRing';

const notch: Ring = [[0,0],[8,0],[8,8],[5,8],[5,4.1],[4.9,4],[3,4],[3,8],[0,8]];

test('the chamfer on a concave outline ends above the root with no change in draft', () => {
  const height = 3.7, run = height*Math.tan(6*Math.PI/180);
  const original = structuredClone(notch);
  const sweep = sweepRing(notch,height,run)!;
  expect(sweep.base.length).toBe(notch.length-1);
  expect(sweep.walls[4]).toHaveLength(3);
  expect(sweep.walls[4]![1]![2]).toBeGreaterThan(0);
  expect(notch).toEqual(original);
  sweep.walls.forEach((face,i) => {
    const [x,y] = notch[i]!, [u,v] = notch[(i+1)%notch.length]!;
    for (const [a,b,z] of face) {
      const distance = ((a-x)*(v-y)-(b-y)*(u-x))/Math.hypot(u-x,v-y);
      expect(distance).toBeCloseTo(run*(1-z/height),8);
    }
  });
});

test('a closing slot, collapsed cavity or reversal cannot produce a swept ring', () => {
  expect(sweepRing(notch,4,1.2)).toBeNull();
  expect(sweepRing([[0,0],[0,1],[1,1],[1,0]],3,0.6)).toBeNull();
  expect(sweepRing([[0,0],[1,0],[0,0],[0,1]],3,0.2)).toBeNull();
});

test('dense contours keep every wall and nonlocal slit collisions still fail', () => {
  const circle = Array.from({length:2048}, (_,i): [number,number] => {
    const a = Math.PI * i / 1024;
    return [30*Math.cos(a),30*Math.sin(a)];
  });
  expect(sweepRing(circle,3,0.2)?.walls).toHaveLength(circle.length);
  expect(sweepRing([[0,0],[10,0],[10,10],[6,10],[6,3],[4,3],[4,10],[0,10]],3,1.2)).toBeNull();
});

test('a closing slit reports the original crown width and location', () => {
  const events: {at:[number,number];width:number}[] = [];
  const slit: Ring = [[0,0],[10,0],[10,10],[6,10],[6,3],[4,3],[4,10],[0,10]];
  expect(sweepRing(slit,3,1.2,event => events.push(event))).toBeNull();
  expect(events).toHaveLength(1);
  expect(events[0]!.width).toBeCloseTo(2);
  expect(events[0]!.at[0]).toBeCloseTo(5);
});
