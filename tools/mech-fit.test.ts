/**
 * Whether printed threads go together (W-86, docs/design/MECHANICAL.md): the triangles of the exact solids, as they go into a file, moved along
 * each other until they touch. What a pair can move is the room it was given, no less and no more.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { boltDefaults as D, THREAD_SIZES } from '@charm-studio/defaults';
import { boltOf, chosen, firstChoice, nutOf } from '@charm-studio/document';
import { loadEngine, type Engine } from '@charm-studio/mesh';
import { cutHardware } from '../packages/kernel/src/occt/hardware';
import { buildMechanical } from '../packages/kernel/src/occt/mechParts';
import { buildPrimitive } from '../packages/kernel/src/occt/primitives';
import { weldMesh } from '../packages/kernel/src/meshClean';
import { setupOCCT } from '../packages/kernel/test/helpers';

type Body = InstanceType<Engine['Manifold']>;
let engine: Engine;
beforeAll(async () => { [engine] = await Promise.all([loadEngine(), setupOCCT()]); });
/** The triangles of a solid as a body of the mesh library; frees the solid. */
function body(s: Shape3D): Body {
  const m = s.mesh({ tolerance: 0.02, angularTolerance: 0.25 }), w = weldMesh(new Float32Array(m.vertices), new Uint32Array(m.triangles));
  s.delete();
  return new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: w.positions, triVerts: w.indices }));
}
/** How far the bolt can move along its axis inside the other part, mm; null when it does not go in at any turn. */
function play(bolt: Body, inside: Body, pitch: number): number | null {
  const touches = (up: number): boolean => { const b = bolt.translate([0, 0, up]), c = b.intersect(inside), v = c.volume(); b.delete(); c.delete(); return v > 1e-3; };
  const first = Array.from({ length: 12 }, (_, i) => (i * pitch) / 12).find((u) => !touches(u));
  if (first === undefined) return null;
  // Out to the first touch in small steps (one turn on it is free again), then closer.
  const edge = (way: 1 | -1): number => {
    let free = 0, held = pitch / 12;
    while (held < pitch && !touches(first + way * held)) { free = held; held += pitch / 12; }
    for (let i = 0; i < 4; i++) { const mid = (free + held) / 2; if (touches(first + way * mid)) held = mid; else free = mid; }
    return (free + held) / 2;
  };
  return edge(1) + edge(-1);
}

describe('printed threads', () => {
  it.each(THREAD_SIZES)('the nut and the threaded hole take the bolt, with the room of both and no more: %s', (size) => {
    const bolt = body(buildMechanical(boltOf(size, 'none', { lengthMm: 6 + 8 * D.pitch[size], lying: false }))).translate([0, 0, -2 * D.pitch[size]]), pitch = D.pitch[size], room = (2 * (D.print.boltRoomMm + D.print.nutRoomMm)) / Math.cos(Math.PI / 6);
    const part = buildPrimitive('box', { width: 24, depth: 24, height: 6 }), hole = cutHardware(part, { ...chosen(firstChoice('threaded', size), {}), own: false, point: [0, 0, 6], normal: [0, 0, 1], turnDeg: 0 });
    part.delete();
    for (const [name, inside] of [['nut', body(buildMechanical(nutOf(size, 'hex')))], ['hole', body(hole)]] as const) {
      expect(inside.status(), name).toBe('NoError');
      const free = play(bolt, inside, pitch);
      expect(free, `${size} ${name}`).not.toBeNull();
      expect(Math.abs(free! - room), `${size} ${name}: ${free} for ${room}`).toBeLessThan(0.06);
      inside.delete();
    }
    bolt.delete();
  }, 120_000);
  it('a bolt of another size does not go in', () => {
    const bolt = body(buildMechanical(boltOf('M8', 'none', { lengthMm: 16, lying: false }))).translate([0, 0, -4]), nut = body(buildMechanical(nutOf('M6', 'hex')));
    expect(play(bolt, nut, D.pitch.M8)).toBeNull();
    bolt.delete(); nut.delete();
  }, 120_000);
});
