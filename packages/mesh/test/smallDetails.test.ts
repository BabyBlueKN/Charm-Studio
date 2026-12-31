/** Small details that Fix colours took for specks, borders it moved too far, and a Fill that changed nothing (CX-86), on plates painted by triangle. */
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { colourLines, detailOn, metAtCorners, detailWidth, fill, groovesOf, healPaint, likeOf, madeLike, platesOf, triangleArea, volume, smallSpots, paintOnly, onlyMark, paletteOf, TriTree, unevenColours, type TriMesh, type Vec3 } from '../src/index';
import { neighboursOf } from '../src/regions';

type Local = TriMesh & { source: Int32Array };
type Rgb = [number, number, number];
const { colourLines: D, filaments: { most }, fill: F } = splitterDefaults, YELLOW: Rgb = [250, 210, 60], BLACK: Rgb = [20, 20, 20], WHITE: Rgb = [245, 245, 245], RED: Rgb = [200, 40, 40];
/** A box 5 mm high, its top and bottom in squares of `step` mm. */
function plate(wide: number, long: number, step: number): Local {
  const p: number[] = [], x: number[] = [], id = new Map<string, number>(), nx = Math.round(wide / step), ny = Math.round(long / step);
  const v = (a: number, b: number, c: number): number => { const k = `${a},${b},${c}`; if (!id.has(k)) { id.set(k, p.length / 3); p.push(a * step, b * step, 5 * c); } return id.get(k)!; }, quad = (a: number, b: number, c: number, d: number): void => { x.push(a, b, c, a, c, d); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { quad(v(i, j, 1), v(i + 1, j, 1), v(i + 1, j + 1, 1), v(i, j + 1, 1)); quad(v(i, j, 0), v(i, j + 1, 0), v(i + 1, j + 1, 0), v(i + 1, j, 0)); }
  for (let i = 0; i < nx; i++) { quad(v(i, 0, 0), v(i + 1, 0, 0), v(i + 1, 0, 1), v(i, 0, 1)); quad(v(i + 1, ny, 0), v(i, ny, 0), v(i, ny, 1), v(i + 1, ny, 1)); }
  for (let j = 0; j < ny; j++) { quad(v(0, j + 1, 0), v(0, j, 0), v(0, j, 1), v(0, j + 1, 1)); quad(v(nx, j, 0), v(nx, j + 1, 0), v(nx, j + 1, 1), v(nx, j, 1)); }
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x), source: Int32Array.from({ length: x.length / 3 }, (_, t) => t) };
}
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const painted = (mesh: Local, colour: (c: Vec3) => Rgb): Uint8Array => { const out = new Uint8Array(3 * mesh.source.length); mesh.source.forEach((_, t) => out.set(colour(middle(mesh, t)), 3 * t)); return out; };
const shows = (mesh: Local, rgb: Uint8Array, t: number): string => { const s = Math.max(mesh.source[t]!, likeOf(mesh.source[t]!)); return rgb.subarray(3 * s, 3 * s + 3).join(); };
const areaOf = (mesh: Local, rgb: Uint8Array, colour: Rgb): number => mesh.source.reduce((sum, _, t) => sum + (shows(mesh, rgb, t) === colour.join() ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0);
const inside = (c: Vec3, x0: number, x1: number, y0: number, y1: number): boolean => c[2] > 4.99 && c[0] > x0 && c[0] < x1 && c[1] > y0 && c[1] < y1;
/** The same sizes as a step has that was made before these were there. */
const { details: _d, hold: _h, ...before } = D;

describe('a small patch that is meant', () => {
  const mesh = plate(12, 12, 0.2);
  it.each<[string, Rgb, (c: Vec3) => boolean, number]>([
    ['a black button of 0.6 mm', BLACK, (c) => inside(c, 6, 6.6, 6, 6.6), 0.36],
    ['a stripe of 0.2 x 10 mm', BLACK, (c) => inside(c, 6, 6.2, 1, 11), 2],
    ['two eyes with a highlight of 0.2 mm in each', WHITE, (c) => inside(c, 3, 3.2, 6, 6.4) || inside(c, 8.8, 9, 6, 6.4), 0.16],
    ['a red cross of lines 0.2 mm wide', RED, (c) => inside(c, 5, 6.4, 6, 6.2) || inside(c, 5.6, 5.8, 5.4, 6.8), 0.52],
  ])('%s keeps all of its area', (_, colour, on, mm2) => {
    const rgb = painted(mesh, (c) => (on(c) ? colour : colour === WHITE && (inside(c, 2.4, 3.8, 5.4, 7) || inside(c, 8.2, 9.6, 5.4, 7)) ? BLACK : YELLOW)), made = colourLines(mesh, rgb, null, most, D);
    expect(areaOf(mesh, rgb, colour)).toBeCloseTo(mm2, 3);
    expect(areaOf(made?.mesh ?? mesh, rgb, colour)).toBeCloseTo(mm2, 3);
    expect(unevenColours(mesh, rgb, null, most, D).specks).toBe(0);
  });
  it('a hair of a colour, one that hardly differs, and the blend between two colours still go', () => {
    const SAND: Rgb = [235, 190, 70], GREY: Rgb = [132, 132, 132], rgb = painted(mesh, (c) => (inside(c, 2, 2.2, 2, 2.2) && c[0] - c[1] < 0 ? BLACK : inside(c, 4, 4.4, 4, 4.4) ? SAND : c[0] < 6 ? YELLOW : c[0] < 6.2 ? GREY : c[0] < 8 ? BLACK : WHITE)), made = colourLines(mesh, rgb, null, most, D)!;
    const spot = made.mesh.source.findIndex((_, t) => inside(middle(made.mesh, t), 2, 2.2, 2, 2.2));
    expect(shows(made.mesh, rgb, spot)).toBe(YELLOW.join());
    expect(made.specks).toBeGreaterThan(0);
  });
  it('a button whose colour is nowhere else on a large model stays, and is in the list of filaments; with no place left there it is told', () => {
    const wide = plate(30, 40, 0.2), rgb = painted(wide, (c) => (inside(c, 6, 6.4, 6, 6.6) ? BLACK : c[0] < 15 ? YELLOW : RED)), { whites, details } = splitterDefaults.filaments.paint, made = colourLines(wide, rgb, null, most, D);
    expect(areaOf(made?.mesh ?? wide, rgb, BLACK)).toBeCloseTo(0.24, 3);
    const all = paletteOf(wide, rgb, most, undefined, whites, details);
    expect(all.colours.map((c) => c.rgb)).toContainEqual(BLACK);
    expect([all.colours.length, all.rare]).toEqual([3, undefined]);
    expect(paletteOf(wide, rgb, 2, undefined, whites, details).rare).toEqual([{ rgb: BLACK, mm2: expect.closeTo(0.24, 3) }]);
    expect(paletteOf(mesh, painted(mesh, (c) => (inside(c, 6, 6.6, 6, 6.6) ? BLACK : YELLOW)), most, undefined, whites, details).rare).toBeUndefined();
  }, 60_000);
  it.each([1, 4])('a thin brown edge round red, with %d gaps in it, does not grow over the red up to the groove inside: a red lip came out brown', (gaps) => {
    // The top is a red disc of 2.4 mm in skin, with an edge of 0.2 mm, and a groove 0.6 mm inside that.
    const SKIN: Rgb = [251, 201, 189], BROWN: Rgb = [101, 44, 23], LIP: Rgb = [221, 46, 62], lip = plate(12, 12, 0.2), p = lip.positions, off = (x: number, y: number): number => Math.hypot(x - 6, y - 6);
    for (let i = 0; i < p.length; i += 3) if (p[i + 2]! > 4.99) p[i + 2] = p[i + 2]! - 0.5 * Math.exp(-(((off(p[i]!, p[i + 1]!) - 1.8) / 0.45) ** 2));
    const open = (c: Vec3): boolean => (((Math.atan2(c[1] - 6, c[0] - 6) / Math.PI + 1) * gaps) / 2) % 1 <= 0.05 * gaps;
    const rgb = painted(lip, (c) => (c[2] < 4 || off(c[0], c[1]) > 2.6 ? SKIN : off(c[0], c[1]) <= 2.4 ? LIP : open(c) ? SKIN : BROWN)), made = colourLines(lip, rgb, null, most, D)?.mesh ?? lip;
    expect(areaOf(lip, rgb, BROWN)).toBeGreaterThan(2.5);
    for (const colour of [BROWN, LIP]) expect(Math.abs(areaOf(made, rgb, colour) - areaOf(lip, rgb, colour))).toBeLessThan(0.4);
  });
  it('a step that was kept without these sizes comes out as it did', () => {
    const rgb = painted(mesh, (c) => (inside(c, 6, 6.6, 6, 6.6) ? BLACK : YELLOW)), made = colourLines(mesh, rgb, null, most, before)!;
    expect(made.specks).toBe(1);
    expect(areaOf(made.mesh, rgb, BLACK)).toBe(0);
  });
  it('no part of a surface whose colour lies just between two of the list is one, but a spot as pale as the other is', () => {
    // Two colours of the list, and a dress nearly in the middle of them: nobody sees a difference, but each triangle is counted to one or the other.
    const TEAL: Rgb = [122, 218, 199], PALE: Rgb = [214, 226, 214], near = neighboursOf(mesh.indices, mesh.positions.length / 3), of = new Uint8Array(mesh.source.length);
    const meant = (spot: Rgb): boolean => { const rgb = painted(mesh, (c) => (inside(c, 6, 6.6, 6, 6.6) ? spot : [171, 236, 226])), list = [...of.keys()].filter((t) => inside(middle(mesh, t), 6, 6.6, 6, 6.6)); of.fill(0); for (const t of list) of[t] = 1; return detailOn([TEAL, PALE], D.details, 1, undefined, { of, near, at: (t) => rgb.subarray(3 * t, 3 * t + 3) })({ list, is: 1, mm2: 0.36, long: 2.4, edge: new Map([[0, 2.4]]) }); };
    expect([meant([172, 234, 225]), meant(PALE)]).toEqual([false, true]);
  });
  it('is told by its colour and by what lies round it', () => {
    const meant = detailOn([YELLOW, BLACK, WHITE, [130, 130, 130], null], D.details), patch = (is: number, mm2: number, edge: [number, number][]): Parameters<typeof meant>[0] => ({ list: [0], is, mm2, edge: new Map(edge), long: edge.reduce((s, [, l]) => s + l, 0) });
    expect([meant(patch(1, 0.36, [[0, 2.4]])), meant(patch(1, 0.02, [[0, 0.6]])), meant(patch(3, 0.36, [[1, 1.2], [2, 1.2]])), meant(patch(0, 0.36, [[1, 1.2], [2, 1.2]])), meant(patch(1, 0.36, [[4, 2.4]]))]).toEqual([true, false, false, true, true]);
    // A single triangle of a blend, all round in one colour: blur where the other colour of the blend meets a corner of it, and else a dot.
    const beside = (...at: number[]): boolean => detailOn([YELLOW, BLACK, WHITE, [130, 130, 130], null], D.details, 1, () => at)(patch(3, 0.2, [[1, 1.8]]));
    expect([beside(1, 3), beside(1, 2, 3), beside(1, 3, 4)]).toEqual([true, false, true]);
    const { mesh: square, paint } = { mesh: plate(3, 3, 1), paint: new Uint8Array(plate(3, 3, 1).source.length) };
    paint[0] = 2;
    expect([metAtCorners(square, paint)(0), metAtCorners(square, paint)(paint.length - 1)]).toEqual([[0, 2], [0]]);
    expect([detailWidth(0.36, 2.4), detailWidth(2, 20.4)].map((v) => +v.toFixed(3))).toEqual([0.6, 0.2]);
  });
});

describe('small spots that were kept', () => {
  it('are offered, but no pair and nothing in hiding, and one that is cleaned away takes the colour round it', () => {
    const mesh = plate(16, 16, 0.2), rgb = painted(mesh, (c) => (inside(c, 3, 3.6, 12, 12.6) || inside(c, 9, 9.6, 12, 12.6) || inside(c, 6, 6.4, 5, 5.4) ? BLACK : YELLOW)), paint = healPaint(mesh, { rgb, mixed: null }, { mostColours: most, lines: D });
    const sizes = { dotMm2: D.dotMm2, thinMm: D.thinMm, details: D.details, ...splitterDefaults.smallSpots }, tree = new TriTree(mesh.positions, mesh.indices), look = (m: Local, twinMm = 0.5): ReturnType<typeof smallSpots> => smallSpots(m, paint, tree, { ...sizes, twinMm }, splitterDefaults.faults.fix);
    // The plate lies flat, so all are at one height: the two of one size are partners, the third is not.
    const found = look(mesh);
    expect(found.map((f) => +f.mm2.toFixed(3))).toEqual([0.16]);
    expect(found[0]).toMatchObject({ rgb: BLACK, to: YELLOW });
    expect(found[0]!.way[2]).toBeGreaterThan(0.3);
    const made = paintOnly(mesh, onlyMark(mesh, found[0]!.triangles, found[0]!.like));
    expect(made.ok && areaOf(made.mesh, rgb, BLACK)).toBeCloseTo(0.72, 3);
    expect(made.ok && look(made.mesh)).toEqual([]);
  });
});

describe('a border that is made even', () => {
  /** Where the border between the two colours runs on the top, away from its ends. */
  const border = (mesh: Local, rgb: Uint8Array): number[] => { const near = neighboursOf(mesh.indices, mesh.positions.length / 3), { positions: p, indices: x } = mesh, out: number[] = []; mesh.source.forEach((_, t) => { for (let k = 0; k < 3; k++) if (shows(mesh, rgb, t) !== shows(mesh, rgb, near[3 * t + k]!)) { const v = 3 * x[3 * t + k]!; if (p[v + 2]! > 4.9 && p[v + 1]! > 4 && p[v + 1]! < 20) out.push(p[v]!); } }); return out; };
  /** The same more than 2 mm from `at`, where something lies on it. */
  const away = (mesh: Local, rgb: Uint8Array, at: number): number[] => { const { positions: p, indices: x } = mesh, near = neighboursOf(x, p.length / 3), out: number[] = []; mesh.source.forEach((_, t) => { for (let k = 0; k < 3; k++) if (shows(mesh, rgb, t) !== shows(mesh, rgb, near[3 * t + k]!)) { const v = 3 * x[3 * t + k]!, y = p[v + 1]!; if (p[v + 2]! > 4.99 && y > 2 && y < 22 && Math.abs(y - at) > 2) out.push(p[v]!); } }); return out; };
  it.each([[0.2, 0.2], [1, 0.5]])('on squares of %f mm lies nowhere further than %f mm from where it was, nor where it was from it', (step, off) => {
    // Steps of 1 mm. On fine triangles they were painted, and the line had cut across them. On squares as large as the steps they are the teeth of the triangles.
    const mesh = plate(12, 24, step), rgb = painted(mesh, (c) => (c[0] < 6 + (Math.floor(c[1] + 1e-6) % 2) ? BLACK : YELLOW)), now = border(colourLines(mesh, rgb, null, most, D)?.mesh ?? mesh, rgb);
    expect(Math.min(...now)).toBeLessThan(6 + off + 0.01);
    expect(Math.max(...now)).toBeGreaterThan(7 - off - 0.01);
    if (step < 1) { const was = border(colourLines(mesh, rgb, null, most, before)!.mesh, rgb); expect(Math.max(...was) - Math.min(...was)).toBeLessThan(0.5); }
  });
  it('keeps a requested 0.2 mm limit on coarse steps', () => {
    const mesh = plate(12, 100, 0.5), rgb = painted(mesh, (c) => c[0] < 6 + Math.floor(c[1]) % 2 ? BLACK : YELLOW);
    const made = colourLines(mesh, rgb, null, most, { ...D, mostMm: 0.2 })?.mesh ?? mesh;
    expect(volume(made)).toBeCloseTo(volume(mesh), 5);
    // At each step, check both ends and the middle of every border edge in both directions.
    const edges = (m: Local) => {
      const near = neighboursOf(m.indices, m.positions.length / 3), sides: number[] = [];
      m.source.forEach((_, t) => {
        for (let k = 0; k < 3; k++) {
          const other = near[3 * t + k]!;
          if (other <= t || shows(m, rgb, t) === shows(m, rgb, other)) continue;
          const a = m.indices[3 * t + k]!, b = m.indices[3 * t + (k + 1) % 3]!;
          sides.push(a, b, a);
        }
      });
      return { sides, tree: new TriTree(m.positions, Uint32Array.from(sides)) };
    };
    const was = edges(mesh), now = edges(made);
    for (const [p, { sides }, { tree }] of [[mesh.positions, was, now], [made.positions, now, was]] as const) {
      let far = 0;
      for (let i = 0; i < sides.length; i += 3) {
        const a = 3 * sides[i]!, b = 3 * sides[i + 1]!;
        for (const f of [0, 0.5, 1]) {
          const q = [0, 1, 2].map((k) => p[a + k]! + f * (p[b + k]! - p[a + k]!)) as Vec3;
          far = Math.max(far, tree.nearest(...q));
        }
      }
      expect(far).toBeLessThanOrEqual(0.201);
    }
  });
  it('is still made even where its teeth are finer than that', () => {
    const mesh = plate(12, 24, 0.2), rgb = painted(mesh, (c) => (c[0] < 6 + 0.2 * (Math.floor(c[1] / 0.2 + 1e-6) % 2) ? BLACK : YELLOW)), made = colourLines(mesh, rgb, null, most, D)!, now = border(made.mesh, rgb);
    expect(made.lines).toBe(1);
    expect(Math.max(...now) - Math.min(...now)).toBeLessThan(0.1);
  });
  it('is made even all along but at a tip that it would cut off: one place had left the whole edge of an iris in teeth', () => {
    const tip = (c: Vec3): boolean => inside(c, 6, 8, 11.5, 12.5) && Math.abs(c[1] - 12) < 0.5 * (1 - (c[0] - 6) / 2), mesh = plate(12, 24, 0.2), rgb = painted(mesh, (c) => (tip(c) || c[0] < 6 + 0.2 * (Math.floor(c[1] / 0.2 + 1e-6) % 2) ? BLACK : YELLOW)), made = colourLines(mesh, rgb, null, most, D)!;
    expect(made.lines).toBe(1);
    const along = away(made.mesh, rgb, 12);
    expect(Math.max(...along) - Math.min(...along)).toBeLessThan(0.1);
    // The tip is all there.
    const ends = made.mesh.source.reduce((most, _, t) => (shows(made.mesh, rgb, t) === BLACK.join() && middle(made.mesh, t)[2] > 4.99 ? Math.max(most, middle(made.mesh, t)[0]) : most), 0);
    expect(ends).toBeGreaterThan(7.4);
  });
  it('is made even all along but round a small spot that it would take: one spot had left the edge of the other iris in teeth', () => {
    // A yellow square of 0.2 mm shut in between two teeth and a black bar in front of them.
    const mesh = plate(12, 24, 0.2), bar = (c: Vec3): boolean => inside(c, 6.2, 6.4, 12.2, 12.8), rgb = painted(mesh, (c) => (bar(c) || c[0] < 6 + 0.2 * (Math.floor(c[1] / 0.2 + 1e-6) % 2) ? BLACK : YELLOW)), made = colourLines(mesh, rgb, null, most, D);
    expect(made?.lines).toBe(1);
    const { mesh: m } = made!, along = away(m, rgb, 12.5);
    expect(Math.max(...along) - Math.min(...along)).toBeLessThan(0.1);
    const spot = m.source.reduce((sum, _, t) => sum + (inside(middle(m, t), 6, 6.2, 12.4, 12.6) && shows(m, rgb, t) === YELLOW.join() ? triangleArea(m.positions, m.indices, t) : 0), 0);
    expect(spot).toBeCloseTo(0.04, 4);
  });
});

describe('Fill on skin that has the colour already', () => {
  const mesh = plate(12, 12, 1), plates = platesOf(groovesOf(mesh, F), F.depthsMm[F.usual]!, F), mark = { lines: [[[6.3, 6.6, 5] as Vec3]], fill: F.depthsMm[F.usual]!, to: 0 };
  it('says that nothing looks different', () => {
    const rgb = painted(mesh, () => WHITE), paint = healPaint(mesh, { rgb, mixed: null }, { mostColours: most, lines: D }), r = fill(mesh, paint, mark, plates, F, D);
    expect(r).toMatchObject({ ok: true, mm2: 0 });
    // A picture with several colours on a triangle did look different.
    const busy = healPaint(mesh, { rgb, mixed: new Uint8Array(mesh.source.length).fill(1) }, { mostColours: most, lines: D });
    const looks = fill(mesh, busy, mark, plates, F, D);
    expect(looks.ok && looks.mm2).toBeGreaterThan(50);
    expect(fill({ ...mesh, source: mesh.source.map(() => madeLike(0)) }, paint, mark, plates, F, D)).toEqual({ ok: false, why: 'same' });
  });
});
