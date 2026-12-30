/** Seams along a jagged edge of colour (cleanup 12), on balls painted triangle by triangle. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, cutLargeSeat, cutObject, evenSeam, hideSeam, loadEngine, onSkin, ownColours, triangleArea, volume, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { neighboursOf } from '../src/regions';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const D = splitterDefaults, R = 20, ball = (): Local => connect(sphere(R, 72));
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const pick = (m: TriMesh, on: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(on(middle(m, t))));
const area = (m: TriMesh, on?: Uint8Array): number => { let sum = 0; for (let t = 0; t < m.indices.length / 3; t++) if (!on || on[t]) sum += triangleArea(m.positions, m.indices, t); return sum; };
/** The way a round patch faces: across the rows of the ball, so that its edge is all teeth. */
const AXIS: Vec3 = [Math.sqrt(1 - 0.36 - 0.25), 0.6, 0.5], turnOf = (c: Vec3): number => Math.acos((c[0] * AXIS[0] + c[1] * AXIS[1] + c[2] * AXIS[2]) / Math.hypot(...c));
/** The points of the edge of a choice. */
function edge(m: TriMesh, on: Uint8Array): Vec3[] {
  const near = neighboursOf(m.indices, m.positions.length / 3), out: Vec3[] = [];
  on.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) if (!on[near[3 * t + k]!]) { const i = 3 * m.indices[3 * t + k]!; out.push([m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]); } });
  return out;
}

describe('an edge of colour made even', () => {
  it('is one line near the circle that was meant, and the surface is divided exactly on it', () => {
    const mesh = ball(), on = pick(mesh, (c) => turnOf(c) < 0.7), even = evenSeam(mesh, on, D.evenSeam)!;
    // The teeth stand off the circle on both sides of a middle that lies a little beside it.
    const off = (m: TriMesh, q: Uint8Array): number => { const d = edge(m, q).map((c) => R * turnOf(c)); return Math.max(...d) - Math.min(...d); };
    expect(off(mesh, on)).toBeGreaterThan(1);
    expect(off(even.mesh, even.on)).toBeLessThan(0.45);
    expect(even.offMm).toBeLessThanOrEqual(D.evenSeam.mostMm);
    expect(even.lines).toHaveLength(1);
    expect(even.lines[0]).toMatchObject({ closed: true, corners: [] });
    // The surface is where it was, closed, and every piece lies on the triangle it says.
    expect(checkMesh(engine, even.mesh).ready).toBe(true);
    expect(volume(even.mesh)).toBeCloseTo(volume(mesh), 1);
    expect(area(even.mesh)).toBeCloseTo(area(mesh), 1);
    expect([...even.mesh.source].every((t) => t >= 0 && t < mesh.source.length)).toBe(true);
    expect(area(even.mesh, even.on) / area(mesh, on)).toBeCloseTo(1, 1);
  });

  it('keeps the corners of a square', () => {
    const e: Vec3 = [0, 0, 1], u: Vec3 = [Math.SQRT1_2, -Math.SQRT1_2, 0], mesh = ball(), across = (c: Vec3): [number, number] => [c[0] * u[0] + c[1] * u[1], c[2] * e[2]];
    const even = evenSeam(mesh, pick(mesh, (c) => c[0] + c[1] > 0 && across(c).every((v) => Math.abs(v) < 8)), D.evenSeam)!;
    const { points, corners } = even.lines[0]!;
    expect(corners).toHaveLength(4);
    for (const i of corners) expect(Math.hypot(...across(points[i]!).map((v) => Math.abs(v) - 8))).toBeLessThan(1.5);
  });

  it('ends exactly on a plane where the colour goes on', () => {
    const mesh = ball(), band = (c: Vec3): boolean => Math.abs(c[0]) < 6 && c[1] < 0, on = pick(mesh, (c) => band(c) && c[2] > -7), colour = pick(mesh, band);
    const point: Vec3 = [0, 0, -7], even = evenSeam(mesh, on, D.evenSeam, { normal: [0, 0, -1], point, same: (t) => colour[t] === 1 })!;
    const low = edge(even.mesh, even.on).filter((q) => q[2] < -5 && Math.abs(q[0]) < 5);
    expect(low.length).toBeGreaterThan(5);
    for (const q of low) expect(q[2]).toBeCloseTo(-7, 2);
    expect(checkMesh(engine, even.mesh).ready).toBe(true);
  });

  it('reads the wall across a narrow fold as the side it was on', () => {
    // A block with a slot 0.3 mm wide: the colour goes from one half through the slot and ends on the far wall of it, in teeth.
    const M = engine.Manifold, block = M.cube([20, 20, 8], true).subtract(M.cube([0.3, 30, 3]).translate([0, -15, 1.5])).refineToLength(0.6).getMesh(), mesh = connect({ positions: block.vertProperties, indices: block.triVerts });
    const on = pick(mesh, (c) => c[0] < 0.29 || (c[0] < 0.31 && c[2] > 1.5 && c[2] < 2.7)), even = evenSeam(mesh, on, D.evenSeam)!;
    const wrong = pick(even.mesh, (c) => c[0] < 0.2 && c[2] > 1.45);
    expect(area(even.mesh, wrong)).toBeGreaterThan(200);
    expect(area(even.mesh, wrong.map((v, t) => Number(v && !even.on[t])))).toBe(0);
  });

  it('divides the skin on a line that is given with the choice, one drawn by hand, where the edge follows it: the edge then lies on the line and not on whole triangles', () => {
    // A line drawn round a ball goes up and down three times; what is chosen are the whole triangles above it, small ones and large ones.
    const high = (a: number): number => 6 + 2 * Math.sin(3 * a), line: Vec3[] = Array.from({ length: 400 }, (_, i) => { const a = (2 * Math.PI * i) / 400, z = high(a), r = Math.sqrt(R * R - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
    const toLine = (q: Vec3): number => line.reduce((best, a, i) => { const b = line[(i + 1) % line.length]!, ab = b.map((v, k) => v - a[k]!), aq = q.map((v, k) => v - a[k]!), f = Math.max(0, Math.min(1, (ab[0]! * aq[0]! + ab[1]! * aq[1]! + ab[2]! * aq[2]!) / (ab[0]! ** 2 + ab[1]! ** 2 + ab[2]! ** 2))); return Math.min(best, Math.hypot(aq[0]! - f * ab[0]!, aq[1]! - f * ab[1]!, aq[2]! - f * ab[2]!)); }, Infinity);
    // How far the points of the edge lie from the drawn line: the 95th of a hundred, and the furthest.
    const off = (m: TriMesh, on: Uint8Array): [number, number] => { const d = edge(m, on).map(toLine).sort((a, b) => a - b); return [d[Math.floor(0.95 * d.length)]!, d.at(-1)!]; };
    for (const [sides, own95] of [[64, 0.1], [24, 0.4]] as const) {
      const mesh = connect(sphere(R, sides)), on = pick(mesh, ([x, y, z]) => (z * R) / Math.hypot(x, y, z) > high(Math.atan2(y, x))), sizes = { ...D.evenSeam, givenMm: 3 };
      const own = evenSeam(mesh, on, D.evenSeam)!, given = evenSeam(mesh, on, sizes, null, undefined, [line])!;
      // An even line of its own lies in the middle of the teeth, further from the drawn line the larger the triangles are.
      expect(off(own.mesh, own.on)[0]).toBeGreaterThan(own95);
      // The given line: all of the edge within 0.1 mm, which on the large triangles is how far their flat faces lie inside the ball.
      expect(off(given.mesh, given.on)[1]).toBeLessThan(0.1);
      expect(given.lines.map((l) => l.given)).toEqual([true]);
      expect(Math.abs(area(given.mesh, given.on) - area(mesh, on))).toBeLessThan(0.01 * area(mesh, on));
      // Drawn the other way round it is the same line.
      const back = evenSeam(mesh, on, sizes, null, undefined, [[...line].reverse()])!;
      expect(off(back.mesh, back.on)[1]).toBeLessThan(0.1);
      // A line that the edge does not follow counts for nothing, and neither does one without the size: the edge gets its own line as ever.
      for (const other of [evenSeam(mesh, on, { ...D.evenSeam, givenMm: 0.2 }, null, undefined, [line])!, evenSeam(mesh, on, D.evenSeam, null, undefined, [line])!, evenSeam(mesh, on, sizes, null, undefined, [line.map(([x, y, z]): Vec3 => [x, y, -z])])!]) {
        expect(other.lines.some((l) => l.given)).toBe(false);
        expect([...other.mesh.positions]).toEqual([...own.mesh.positions]);
      }
    }
  });

  it('gives a small ring, an eye or a dot, a softer line of its own: one too short for the usual line stays in teeth no longer, and one a little longer is not drawn in', () => {
    const mesh = connect(sphere(R, 200)), ring = { ...D.evenSeam, ...D.evenRing };
    // Where the edge of a round patch of this radius lies: how far its points are apart across it, and how far out they lie on average.
    const round = (mm: number, sizes: typeof D.evenSeam): { spread: number; mean: number; mm2: number } => {
      const on = pick(mesh, (c) => R * turnOf(c) < mm), even = evenSeam(mesh, on, sizes)!, d = edge(even.mesh, even.on).map((c) => R * turnOf(c));
      return { spread: Math.max(...d) - Math.min(...d), mean: d.reduce((a, b) => a + b, 0) / d.length, mm2: area(even.mesh, even.on) };
    };
    // 3 mm across: too short for the usual line, which leaves it in the teeth of its triangles.
    const small = round(1.5, D.evenSeam), smallNow = round(1.5, ring);
    expect(small.spread).toBeGreaterThan(0.35);
    expect(smallNow.spread).toBeLessThan(0.15);
    expect(smallNow.mean).toBeCloseTo(1.5, 1);
    expect(smallNow.mm2 / small.mm2).toBeGreaterThan(0.97);
    // 5 mm across: the usual line is stiff over more than its radius and draws it in by a tenth of a mm all round.
    const eye = round(2.5, D.evenSeam), eyeNow = round(2.5, ring);
    expect(eye.mean).toBeLessThan(2.42);
    expect(eyeNow.mean).toBeGreaterThan(2.47);
    expect(eyeNow.spread).toBeLessThan(0.15);
    expect(eyeNow.mm2 / eye.mm2).toBeGreaterThan(1.07);
    // 18 mm across is no small ring: the same line as ever. And a dot of 0.7 mm across is too small for any line and stays as it is.
    expect(round(9, ring)).toEqual(round(9, D.evenSeam));
    expect(round(0.35, ring)).toEqual(round(0.35, D.evenSeam));
  }, 120_000);

  it('gives nothing to even where nothing ends on the skin', () => {
    const mesh = ball();
    expect(evenSeam(mesh, new Uint8Array(mesh.source.length).fill(1), D.evenSeam)).toBeNull();
  });
});

describe('the colour beside a seam', () => {
  const RED: Vec3 = [200, 40, 30], CREAM: Vec3 = [230, 220, 150], BLACK: Vec3 = [10, 10, 10];
  /** A cream patch cut out a little inside its edge, so that a thin ring of it stays on the red ball; and a stripe that runs through the seam. */
  const cutOf = (paint: (c: Vec3) => Vec3): { mesh: Local; body: Local; piece: Local; rgb: (s: number) => Vec3 } => {
    const mesh = connect(sphere(R, 160)), even = evenSeam(mesh, pick(mesh, (c) => turnOf(c) < 0.66), D.evenSeam)!, fine = { positions: even.mesh.positions, indices: even.mesh.indices }, r = cutObject(engine, fine, even.on), at = (s: number): Vec3 => paint(middle(even.mesh, s));
    return { mesh: even.mesh, piece: r.parts.find((p) => p.chosen)!.mesh as Local, body: r.parts.find((p) => !p.chosen)!.mesh as Local, rgb: at };
  };
  const like = (a: Vec3, b: Vec3): boolean => a.every((v, k) => v === b[k]);
  const shown = (m: Local, source: Int32Array, rgb: (s: number) => Vec3, c: Vec3): number => { let sum = 0; source.forEach((s, t) => { if (s >= 0 && like(rgb(s), c)) sum += triangleArea(m.positions, m.indices, t); }); return sum; };

  it('takes a thin sliver of the other side to the colour of its own', () => {
    const { body, piece, rgb } = cutOf((c) => (turnOf(c) < 0.7 ? CREAM : RED)), { sources, recolouredMm2 } = ownColours([piece, body], rgb, null, D.seamColour);
    const before = shown(body, body.source, rgb, CREAM);
    expect(before).toBeGreaterThan(20);
    expect(shown(body, sources[1]!, rgb, CREAM)).toBeLessThan(0.02 * before);
    expect(recolouredMm2).toBeCloseTo(before, 0);
    // The piece was all cream, and nothing but colours changed.
    expect(sources[0]).toEqual(piece.source);
    expect(sources[1]!.every((s, t) => (s === -1) === (body.source[t] === -1))).toBe(true);
  });

  it('leaves chosen skin its colour where the cut left it behind and runs through that one colour', () => {
    // Cream was chosen up to its edge, but the piece came off a little inside it: the ring that stayed was chosen, and is no sliver.
    const { mesh, body, piece, rgb } = cutOf((c) => (turnOf(c) < 0.7 ? CREAM : RED)), on = pick(mesh, (c) => turnOf(c) < 0.7), was = shown(body, body.source, rgb, CREAM);
    const kept = ownColours([piece, body], rgb, null, D.seamColour, { mesh, on, rest: [false, true] });
    expect(kept.recolouredMm2).toBe(0);
    expect(shown(body, kept.sources[1]!, rgb, CREAM)).toBeCloseTo(was, 5);
    // What was not chosen there is a sliver as before.
    const less = ownColours([piece, body], rgb, null, D.seamColour, { mesh, on: pick(mesh, (c) => turnOf(c) < 0.66), rest: [false, true] });
    expect(shown(body, less.sources[1]!, rgb, CREAM)).toBeLessThan(0.05 * was);
  });

  it('leaves the inside of a lip its colour, behind the fold, when the piece in the mouth is cut out short of it', () => {
    // A block with a hollow, red inside and up to its rim, cream outside. The whole hollow was chosen; the cut leaves a strip 1 mm wide along the rim.
    const M = engine.Manifold, block = M.cube([24, 24, 12], true).subtract(M.cube([12, 12, 8], true).translate([0, 0, 6])).refineToLength(0.5).getMesh(), mesh = connect({ positions: block.vertProperties, indices: block.triVerts });
    const inside = (c: Vec3): boolean => Math.abs(c[0]) < 6.01 && Math.abs(c[1]) < 6.01 && c[2] < 5.999 && c[2] > 1.99, rgb = (t: number): Vec3 => (inside(middle(mesh, t)) ? RED : CREAM), on = pick(mesh, inside);
    const cut = cutObject(engine, mesh, pick(mesh, (c) => inside(c) && c[2] < 5)), piece = cut.parts.find((p) => p.chosen)!.mesh as Local, body = cut.parts.find((p) => !p.chosen)!.mesh as Local, strip = shown(body, body.source, rgb, RED);
    expect(strip).toBeGreaterThan(40);
    expect(ownColours([piece, body], rgb, null, D.seamColour).recolouredMm2).toBeGreaterThan(0.8 * strip);
    expect(shown(body, ownColours([piece, body], rgb, null, D.seamColour, { mesh, on, rest: [false, true] }).sources[1]!, rgb, RED)).toBeCloseTo(strip, 5);
  });

  it('changes a patch of colour whole or not at all where it goes on across a straight cut', () => {
    // A bar with a cream band along it, cut across 1 mm before it widens into a red head, where the band goes on only in its middle: that
    // middle is no sliver, and its two ends belong to it.
    const M = engine.Manifold, bar = M.cube([20, 10, 10], true).translate([-10, 0, 0]).add(M.cube([12, 20, 20], true).translate([6, 0, 0])), paint = (c: Vec3): Vec3 => (c[0] < 0.001 && c[2] > 4.99 && c[2] < 5.01 && Math.abs(c[1]) < 4 ? CREAM : Math.abs(c[0]) < 0.001 && c[2] > 5 && c[2] < 7 && Math.abs(c[1]) < 2 ? CREAM : RED);
    const colours: Vec3[] = [], half = (m: ReturnType<typeof M.cube>): Local => { const g = m.refineToLength(0.5).getMesh(), out = connect({ positions: g.vertProperties, indices: g.triVerts }); return { ...out, source: Int32Array.from(out.source, (_, t) => { const c = middle(out, t); if (Math.abs(c[0] + 1) < 1e-4) return -1; colours.push(paint(c)); return colours.length - 1; }) }; };
    const [head, tail] = bar.splitByPlane([1, 0, 0], -1).map(half) as [Local, Local], rgb = (t: number): Vec3 => colours[t]!, was = shown(head, head.source, rgb, CREAM);
    expect(was).toBeGreaterThan(4);
    const { sources, recolouredMm2 } = ownColours([head, tail], rgb, null, D.seamColour);
    expect(shown(head, sources[0]!, rgb, CREAM)).toBeCloseTo(was, 5);
    expect(recolouredMm2).toBe(0);
  });

  it('lends a sliver the colour right beside it: the thin white edge of an eye, not the black further in', () => {
    const WHITE: Vec3 = [235, 235, 235], { body, piece, rgb } = cutOf((c) => (turnOf(c) < 0.6 ? BLACK : turnOf(c) < 0.635 ? WHITE : RED)), { sources } = ownColours([piece, body], rgb, null, D.seamColour);
    const red = shown(piece, piece.source, rgb, RED), black = shown(piece, piece.source, rgb, BLACK), white = shown(piece, piece.source, rgb, WHITE);
    expect(red).toBeGreaterThan(15);
    expect(shown(piece, sources[0]!, rgb, RED)).toBeLessThan(0.05 * red);
    expect(shown(piece, sources[0]!, rgb, BLACK) - black).toBeLessThan(0.05 * red);
    expect(shown(piece, sources[0]!, rgb, WHITE) - white).toBeGreaterThan(0.9 * red);
  });

  it('leaves the grey between black and white on one triangle, which is no tint of the other side', () => {
    const ORANGE: Vec3 = [224, 118, 56], GREY: Vec3 = [60, 60, 60], { body, piece, rgb } = cutOf((c) => (turnOf(c) < 0.63 ? BLACK : turnOf(c) < 0.7 ? GREY : ORANGE)), grey = shown(piece, piece.source, rgb, GREY);
    expect(grey).toBeGreaterThan(15);
    expect(shown(piece, ownColours([piece, body], rgb, (t) => like(rgb(t), GREY), D.seamColour).sources[0]!, rgb, GREY)).toBeCloseTo(grey, 5);
  });

  it('leaves two colours that meet across the seam as they are', () => {
    const half = (c: Vec3): Vec3 => (c[2] - 0.4 * c[0] > 6 ? CREAM : RED), { body, piece, rgb } = cutOf(half);
    expect(shown(piece, piece.source, rgb, RED)).toBeGreaterThan(50);
    expect(shown(piece, piece.source, rgb, CREAM)).toBeGreaterThan(50);
    expect(ownColours([piece, body], rgb, null, D.seamColour).recolouredMm2).toBeLessThan(0.1);
  });

  it('leaves a stripe that the seam runs through, and a colour that is of neither side', () => {
    const stripe = (c: Vec3): boolean => Math.abs(c[2] - 10) < 2, { body, piece, rgb } = cutOf((c) => (stripe(c) ? CREAM : turnOf(c) < 0.7 ? (turnOf(c) < 0.6 ? CREAM : BLACK) : RED));
    const { sources } = ownColours([piece, body], rgb, null, D.seamColour), was = shown(body, body.source, rgb, CREAM);
    expect(was).toBeGreaterThan(50);
    expect(shown(body, sources[1]!, rgb, CREAM)).toBeGreaterThan(0.97 * was);
    expect(shown(piece, sources[0]!, rgb, BLACK)).toBeGreaterThan(0.97 * shown(piece, piece.source, rgb, BLACK));
  });
});

describe('a large area with a tapered seat', () => {
  it('narrows to a flat back, comes out of a wider and deeper hole, and prints face up on it', () => {
    const mesh = ball(), even = evenSeam(mesh, pick(mesh, (c) => turnOf(c) < 0.7), D.evenSeam)!, fine = { ...even.mesh, source: even.mesh.source };
    const cut = cutLargeSeat(engine, fine, even.on, { ...D.curveCut, ...D.largeSeat }), [piece, body] = cut.parts.map((p) => p.mesh as Local) as [Local, Local];
    expect(cut.parts.map((p) => p.chosen)).toEqual([true, false]);
    expect(checkMesh(engine, piece).ready && checkMesh(engine, body).ready).toBe(true);
    expect(cut.way[0] * AXIS[0] + cut.way[1] * AXIS[1] + cut.way[2] * AXIS[2]).toBeGreaterThan(0.995);
    // Smaller at the back than at the face, and nothing lost but the room round it.
    expect(cut.areaMm2).toBeLessThan(area(mesh, pick(mesh, (c) => turnOf(c) < 0.7)));
    expect(cut.areaMm2).toBeGreaterThan(100);
    const room = volume(mesh) - volume(piece) - volume(body);
    expect(room).toBeGreaterThan(0.3 * cut.areaMm2);
    expect(room).toBeLessThan(1.2 * cut.areaMm2);
  });

  it('is refused for what faces every way', () => {
    const mesh = ball();
    expect(() => cutLargeSeat(engine, mesh, pick(mesh, (c) => c[2] > -15), { ...D.curveCut, ...D.largeSeat })).toThrow(/faces every way/);
  });

  it('takes the face of an earlier cut along only when chosen skin goes all round it', () => {
    const mesh = ball(), first = evenSeam(mesh, pick(mesh, (c) => turnOf(c) < 0.4), D.evenSeam)!, body = cutObject(engine, first.mesh, first.on).parts.find((p) => !p.chosen)!.mesh as Local, faces = body.source.filter((s) => s === -1).length;
    const count = (on: Uint8Array): number => body.source.filter((s, t) => s === -1 && on[t]).length;
    expect(count(onSkin(body, pick(body, (c) => turnOf(c) < 1.2)))).toBe(faces);
    expect(count(onSkin(body, pick(body, (c) => turnOf(c) < 1.2 && c[2] > 10)))).toBe(0);
  });
});

describe('the seam between a belly and what goes on from it', () => {
  it('goes under the body, to where it is not seen from the front nor from a little below', () => {
    // A band over the front and the bottom of a ball, facing -y, parted at 40 degrees below level.
    const mesh = ball(), band = (c: Vec3): boolean => Math.abs(c[0]) < 7 && c[2] < 10, down = (c: Vec3): number => (Math.atan2(-c[2], -c[1]) * 180) / Math.PI;
    const belly = pick(mesh, (c) => band(c) && c[1] < 0 && down(c) < 40), strip = pick(mesh, (c) => band(c) && down(c) >= 40 && down(c) < 170);
    const moved = hideSeam(mesh, strip, belly, [0, -1, 0], D.hideSeam)!;
    // On a ball a place is out of sight from a way below the front once it lies more than a right angle from it.
    const at = down(moved.plane.point);
    expect(at).toBeGreaterThan(90 + D.hideSeam.belowDeg - 8);
    expect(at).toBeLessThan(90 + D.hideSeam.belowDeg + 12);
    expect(moved.plane.normal[1]).toBeGreaterThan(0.8);
    expect(Math.abs(moved.plane.normal[0])).toBeLessThan(1e-6);
    // All of the band is still in one of the two, and the belly is the longer one now.
    expect([...moved.front].every((v, t) => v + moved.behind[t]! === belly[t]! + strip[t]!)).toBe(true);
    expect(area(mesh, moved.front)).toBeGreaterThan(area(mesh, belly) + 100);
  });

  it('stays where too little of the strip would be left', () => {
    const mesh = ball(), down = (c: Vec3): number => (Math.atan2(-c[2], -c[1]) * 180) / Math.PI, band = (c: Vec3): boolean => Math.abs(c[0]) < 7 && c[2] < 10;
    expect(hideSeam(mesh, pick(mesh, (c) => band(c) && c[1] < 0 && down(c) < 40), pick(mesh, (c) => band(c) && down(c) >= 40 && down(c) < 80), [0, -1, 0], D.hideSeam)).toBeNull();
  });
});
