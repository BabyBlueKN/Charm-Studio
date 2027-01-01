import { it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { THREAD_SIZES } from '@charm-studio/defaults';
import { HEADS, type BoltHead, commands, createProject, DocumentStore, solidZones, fitMechanical, gearMeasures, gearPair, gripHollows, threadShape, boltOf, nutOf, washerOf, gearOf, hingeOf, knobOf, postOf, mechPoints } from './index';

it('preserves every point of unaffected parts', () => {
  const parts = [boltOf('M8','flat'), boltOf('M8','button'), boltOf('M6','socket'), nutOf('M12','thumb'), washerOf('M6'), gearOf('wheel'), gearOf('ring'), gearOf('rack'), postOf(), knobOf(), hingeOf()];
  expect(parts.map(p => createHash('sha256').update(JSON.stringify(mechPoints(p))).digest('hex'))).toMatchInlineSnapshot(`
    [
      "c5b20f2f8e67b177049d63d4807bfddc58e663af90fdc40d2b75f3cd19847668",
      "3a2c128d551f96376e90bba0a3443c7d5fa59502cfe5c128e0b9a3754b755de0",
      "65c8a7e4374d102305d72d469077cac6e4514e88905319c988653f2f469abaa2",
      "b38b40e942baa1122464620943cf17699bb5d95f2c3c4480cc0df1c35e7b6129",
      "309cfff3a9271f2483a278338bfca637c5e7e35c902fbc8a8f8b77bc237b6348",
      "c02cd2e5e1c2600d93a74d1e92d937acc8a477f0bf613fbc87618f56a75e546b",
      "ffa146ce18254b68e4a9e8de98bfbff94ac9177223293550b25ea535d72d3947",
      "5cddbb0b686950c624dd4a1c5d7dd4275e3c9ae3b9739debd9da61044860c9ae",
      "dde26a4bad5ded89001fc6a99750d528d353f798ae4325fb5c3aab185977e9ce",
      "ebb29143a9c706842f2f11d8543928b901cec9ae6c2bd46dafd64422272c1fc2",
      "85c85ac447f100ae7885fa80fce94f88a806bd3a6bfd21020d0d8e65127f20e8",
    ]
  `);
});

it('3 clears both collars at the working distance', () => {
  const a = gearOf('wheel', { teeth: 20, moduleMm: 2, hubMm: 42, hubHighMm: 7 });
  const pair = gearPair(a,a);
  expect(typeof pair).toBe('object');
  if (typeof pair === 'string') return;
  expect((pair.a?.hubMm ?? 42) + (pair.b?.hubMm ?? 42)).toBeLessThan(2 * pair.apartMm);
});
it('6 reinforces the locking screw to the shaft', () => {
  const part = gearOf('wheel', { hubMm: 30, hubHighMm: 7, screwMm: 2.5 });
  const store = new DocumentStore(createProject());
  const id = commands.addMechanical(store, { part, transform: { position: [0,0,0], rotation: [0,0,0], mirror: [false,false,false] } });
  expect(solidZones(store.project,id)).toMatchObject([{ at: [15,0,part.wideMm + 3.5], n: [1,0,0], depthMm: 15 - part.holeMm / 2 }]);
});
it('8 leaves a wall below the grip hollows', () => {
  const p = { ...nutOf('M12','thumb'), acrossMm: 13.5 };
  const wide = Math.max(...mechPoints(p).map(([x,y]) => Math.hypot(x,y))) * 2;
  const g = gripHollows(wide);
  expect(g.at - g.r - threadShape(p.wideMm,p.pitchMm,p.roomMm).outer).toBeGreaterThanOrEqual(0.5);
});

it('checks collars against taller rings and racks in either order', () => {
  const a = gearOf('wheel', { teeth: 20, moduleMm: 2, hubMm: 42, hubHighMm: 7 });
  for (const form of ['ring', 'rack'] as const) {
    const b = gearOf(form, { teeth: 48, moduleMm: 2, wideMm: a.wideMm + 2 });
    const pair = gearPair(a, b), reverse = gearPair(b, a);
    if (typeof pair === 'string' || typeof reverse === 'string') throw Error('Pair failed');
    const tip = gearMeasures(b).tip, available = form === 'ring' ? tip - pair.apartMm : pair.apartMm - tip;
    expect(available - pair.a!.hubMm / 2).toBeCloseTo(0.1, 3);
    expect(reverse.b).toEqual(pair.a);
    expect(gearPair(a, { ...b, wideMm: a.wideMm })).not.toHaveProperty('note');
  }
});

it('keeps key corners inside the taper and dome at field limits', () => {
  for (const head of ['button', 'flat', 'socket'] as const) for (const headHighMm of [0.4, 4, 80]) {
    for (const keyMm of [1, 10, 60]) for (const keyDeepMm of [0.5, 6, 60]) {
      const { part } = fitMechanical({ ...boltOf('M8', head), lying: false, headHighMm, keyMm, keyDeepMm });
      if (part.type !== 'bolt') throw Error('Missing bolt');
      expect(fitMechanical(part).part).toEqual(part);
      if (head === 'button') expect(part.headHighMm).toBeLessThanOrEqual(part.headMm / 2);
      if (head === 'flat') {
        const r = part.headMm / 2 - (part.headMm - part.wideMm) / 2 * Math.min(1, part.keyDeepMm / part.headHighMm);
        expect(r - part.keyMm / Math.sqrt(3)).toBeGreaterThanOrEqual(0.4 - 1e-8);
      }
    }
  }
});

it('keeps all standard bolt dimensions in either print orientation', () => {
  const keys = { M6: 5, M8: 6, M10: 8, M12: 10 };
  for (const size of THREAD_SIZES) for (const head of Object.keys(HEADS) as BoltHead[]) for (const lying of [false, true]) {
    const bolt = boltOf(size, head, { lying });
    expect(fitMechanical(bolt), [size, head, lying].join(' ')).toEqual({ part: bolt });
    if (head === 'socket') expect(bolt.keyMm).toBeCloseTo(keys[size] + 0.3);
  }
});
