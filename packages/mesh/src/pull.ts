/**
 * A cut that a part can be pulled straight off (cleanup 16). Cut by which skin is nearer (`cutObject` without this), the hidden face of a
 * natural part curls round what it lies against: hair round a face, a skirt round legs. Then no peg points a way the part can go, and
 * the part does not go on at all.
 *
 * So first a way out is looked for (`pullWay`): the one along which least of the skin is on the wrong side, when everything of the part
 * is to lie further out than everything of the rest. Then, seen along that way, the hidden face is one sheet with one height at every
 * place (`sheetOf`): under all skin of the part, over all skin of the rest, and between them as flat as a film held by the seam. What
 * lies above a sheet comes straight off what lies below it. Last a square peg goes where both have solid material behind the sheet
 * (`pegsOn`).
 */
import type { PartsCheckSizes } from './partsCheck';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';
import type { UnseenSizes } from './unseen';

export interface PullSizes {
  /** So many ways all round are tried, on this many triangles at most and in columns this wide, mm; then the best few on this many. */
  ways: number;
  roughTriangles: number;
  roughMm: number;
  best: number;
  /** Two of those lean at least this much apart, degrees. */
  apartDeg: number;
  fineTriangles: number;
  fineMm: number;
  /** Skin that no one sees on the whole model counts as `hiddenShare` when a way is looked for, as what lies behind a face of a cut does. */
  unseenLess?: true;
  /** Specks of skin up to so large, mm2, that lie in the hidden face of a cut before count as that face (from cleanup 36). Missing: as skin. */
  specksMm2?: number;
  /** Only this way is looked at, and none is searched for (`cleanerWay` in apps/web/src/split/worker.ts, from cleanup 36). */
  along?: Vec3;
  /** Skin on the wrong side, as a share of the skin of the part: more, and it is not cut so. */
  mostWrong: number;
  /** The same for something clicked or drawn by hand, of which all should come off: a tail loses 0.5 %, a belly behind arms and legs 5 %. */
  handWrong?: number;
  /** A cut that puts a lump of skin that shows on the wrong part, larger than this, mm2, such as a tuft of hair left on a forehead, is kept only when no other way does better. */
  lumpMm2?: number;
  /** Then the best few ways are leaned a little further, each so many times, while that leaves less on the wrong side. */
  leans?: number;
  /** Leaning away from the way the part faces counts as this share of its skin on the wrong side, for a quarter turn. */
  lean: number;
  /** How thick the part and the rest are kept behind the sheet away from the seam, mm, and how steeply that is reached (rise over run). */
  wallMm: number;
  rise: number;
  /** Room between the two hidden faces, on the side of the rest, mm; none at the seam, all of it this far inside, mm. */
  gapMm: number;
  gapInMm: number;
  /** Square pegs, widest first, mm; room round them and at their end; how long at least and at most; material left around and behind the hole. */
  widthsMm: readonly number[];
  pegGapMm: number;
  /** The tip of a peg leans in over so much, mm; missing: square to its end, as before cleanup 19. */
  pegBevelMm?: number;
  /** Behind the seam a taper so steep (rise over run) and then one flat face, that leans no more than `mostLeanDeg` and lies up to `beyondMm` past the seam; for a joint of this size at least, and only where so much of it, a share, becomes flat. */
  flat?: { /** From cleanup 37 on: the face lies over the highest point of the seam itself and not up to half a step of the grid under it, and is laid level to `lean`, rise over run. A seam that runs within `seamMm` of it goes into that plane, by no more than that along the skin, and from twice as far stays where it is: no corner of it is then lower than the face a part lies on. Missing: as before. */ level?: { lean: number; seamMm: number; /** Not for a seam that goes up and down by more than this, mm. */ mostMm: number }; /** From cleanup 26 on: the face leans whichever way leaves most of it flat, the edge of the taper is evened out, and neither an empty line of the grid nor a hollow of the rest under the joint holds it back. */ smooth?: boolean; rise: number; mostLeanDeg: number; beyondMm: number; leastMm2: number; leastFlat: number; /** No flat face where more than this share of it would end at `wallMm`. */ mostThin: number; /** Where the two are joined over less than this across, mm, the face stays on the seam. */ narrowMm: number; /** So thick stays what is left beside the face, square to its skin and not only along the way out, mm; nearer to the seam `wedge` times as thick as that is far. */ wallMm: number; wedge: number; /** Skin on the wrong side, as a share of that of the part, that a joint all of it flat makes up for when a way is chosen. */ worth: number };
  /**
   * Asked for with this, only ways are cut along which the joint is long and narrow, as that of a hair band, and would have had a flat face: there that can be a shallow
   * back in lumps with torn edges. Its hidden face is the film held by its two edges instead, with no peg in it, and its edges are found on the skins themselves (`sharp`).
   * Whether that is any better is for who asks to tell (`stripInstead` in apps/web/src/split/worker.ts, from cleanup 36).
   * Such a joint covers at least `times` as much as the largest circle that fits into it.
   */
  strip?: { times: number; sharp: { sharpMm: number; skinMm: number; jumpMm: number; seamFineMm: number } };
  /** What a joint at least so wide, mm, has instead: a smaller one stays just as it was before cleanup 19. */
  wide?: { leastAcrossMm: number; gapMm: number; pegBevelMm: number };
  endGapMm: number;
  leastDeepMm: number;
  mostDeepMm: number;
  behindMm: number;
  /** A peg goes at least this share of its width into the part. */
  leastShare: number;
  /** How far a peg goes on into the rest below the sheet, mm; at least half of that. */
  rootMm: number;
  /** A second peg when the two can be this many times their width apart. */
  apart: number;
  /** A part that touches the rest in several places, such as a face and a hand, gets a peg in each that is at least so large, mm2, and in so many at most. */
  touchMm2: number;
  touches: number;
  /** The skin decides only this near the seam, mm, and a step of the sheet more: elsewhere the cut is the sheet, along which nothing catches. */
  bandMm: number;
  /** On something large the cutter is this fine at least, mm: a coarser one leaves teeth along the seam. Missing: as before. */
  seamFineMm?: number;
  /** Away from the seam the cut is the sheet itself, and skin keeps its own side with so much under it, mm: an ear that the hair goes round stays whole. Missing: the sheet as the cutter's coarse grid holds it, in steps as wide as that grid. */
  skinMm?: number;
  /** Where the rest hangs over the part, or the part would slide past it, the edge of what stays behind is found to this, mm. Missing: as wide as the cutter's mesh and the plan's grid. */
  sharpMm?: number;
  /** Where the sheet jumps from one height to another away from a level seam, such as where skin of the rest has to go along because a lock of the part hangs before it, the edge of that jump is found on the skins themselves to this, mm. Missing: on the grid of the plan, in steps as wide as that grid. */
  jumpMm?: number;
  /** What has something of the rest so little in front of it on its way out, mm, would catch on it: it stays with the rest. */
  slideMm: readonly number[];
  /** What of the finished part would still run into the rest after coming out so far, mm, stays with the rest: pieces from `catchLeastMm3`, and only while all of them, counted at each of these places, are no more than `catchShare` of the part. */
  catchMm: readonly number[];
  catchLeastMm3: number;
  /** Where the cut does not pass its checks so, the same distances times this are tried. */
  catchAgain: number;
  catchShare: number;
  /** Hidden faces of cuts before count so much beside skin when the way out is looked for. */
  hiddenShare: number;
  /** A peg this wide or wider is as good as any, mm; and to have one makes up for this share of the skin on the wrong side. */
  goodPegMm: number;
  pegWorth: number;
  /** The grid a part is looked at on: so many steps along its longest side. */
  cells: number;
  /** The same for the sheet it is cut along in the end. */
  fineCells: number;
  /**
   * A large piece of the rest (`looseMm3`) that comes loose and shows too little for a part of its own (`looseSkin`) goes with the piece it has
   * the largest cut face in common with, and its skin is never a reason against a way. Missing: it goes with the piece it shares the most points
   * with, and what shows of it counts as skin on the wrong part.
   */
  looseAlong?: boolean;
  /** A way refused for too much missing skin is tried once more with loose pieces going along with the part. Missing: a way refused once is not asked again, as splits kept before were made. */
  againAlong?: boolean;
  /** Only this one of the ways is tried, counted from the first (`at` of a cut), or all but these: for a cut made once more along the way it took, and for the next best ways. */
  onlyWay?: number;
  notWays?: readonly number[];
  /** And no step of that sheet is wider than this, mm, however long the part is: a head of hair with a long braid is cut along squares as small as one without. Missing: counted over its longest side only. */
  squareMm?: number;
  /** So many ways are tried in all, when the rest would fall apart along the first. A loose piece of the rest with less skin than this share of its surface goes with the part. */
  tries: number;
  looseSkin: number;
  /** A piece of the rest that hangs on nothing but the part may go along with it, up to so much of the part, where nothing else is left to do. */
  takeShare: number;
  /** Where the rest would fall apart along a flat sheet, such as a head whose neck is cut through behind the face: the sheet swells into the part like a ball of this radius, mm, and leaves the part at least so thick, mm. */
  swellMm: number;
  shellMm: number;
  /** The grid on which it is seen whether the rest stays in one piece: so many steps along the longest side of the model; pieces smaller than this do not count, mm3. */
  wholeCells: number;
  looseMm3: number;
  /** What of the rest is in the way of something the part cannot leave behind gives way, up to so much, mm3 (0: never), and when no more of its skin than `givesSeenMm2` shows, seen as `sight` says. Or that something goes instead, up to `dropsSeenMm2`: it leaves a dent in the part's own colour, so no more than `dropsOtherMm2` of another colour, such as an earring, may go. */
  givesMm3: number; givesSeenMm2: number; dropsSeenMm2: number; dropsOtherMm2: number; sight: Pick<UnseenSizes, 'from' | 'gridMm' | 'behindMm'>;
  /** What comes loose and is as large as this, mm3, may become a part of its own, such as a head and body that hung on the skirt by the hair only. Tried last (`own`). */
  ownMm3: number;
  /** Then what is as large as this beside the part, a share, may go along with it, when no more than `ownSeenMm2` of it shows: the inside of a head between the cut of the hair and that of the face. */
  ownTakeShare: number; ownSeenMm2: number;
  /** From cleanup 25 one goes along too that is as large as this beside the part, a share, when no more than `seenShare` of its surface shows: the inside of a head that hung on the bodice by the neck alone. */
  join?: { share: number; seenShare: number };
  /** From cleanup 25 what was cut is looked at as the check of the parts does (`lockedIn`): where it still catches, another way out is taken when that one is free. From cleanup 26 with ways a little aside of the cut's own (`aside`). */
  comesOff?: PartsCheckSizes;
  /** Whether that is allowed. */
  own?: boolean;
  /** What comes loose of the rest and has so much of its skin, a share, from what was chosen goes back to the part: the tip of a lock on the wrong side of the cut. */
  backShare?: number;
  /** A part of a plan with less skin than this, mm2, that is there only to save changes of filament stays on when it is held from all around. */
  stayMm2: number;
}
export interface PullPeg { /** Its middle, across the way, and how far it is turned. */ at: [number, number]; deg: number; widthMm: number; /** From where to where it goes, along the way: from inside the rest to its end in the part. */ from: number; to: number; /** How far of that is in the part, and in the rest. */ deepMm: number; rootMm: number }

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The two ways across for a way out: across, across and out turn to the right. */
export const frameOf = (way: Vec3): [Vec3, Vec3, Vec3] => { const w = unit(way), u = unit(cross(w, Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return [u, cross(w, u), w]; };

export interface PullWay { way: Vec3; /** Skin of either that would lie on the wrong side, mm2, and the skin of the part. */ wrongMm2: number; areaMm2: number; /** That, with what leaning away from the way it faces counts for. */ cost: number }

/** The ways out that leave least of the skin on the wrong side, best first, leaning apart; none when that is too much along every way. */
export function pullWays(mesh: TriMesh, on: Uint8Array, sizes: PullSizes, seen: Uint8Array | null = null): PullWay[] {
  const { positions: p, indices: x } = mesh, n = on.length, centre = new Float32Array(3 * n), area = new Float32Array(n), sum: Vec3 = [0, 0, 0];
  let all = 0;
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    for (let k = 0; k < 3; k++) centre[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
    area[t] = triangleArea(p, x, t) * (seen && !seen[t] ? sizes.hiddenShare : 1);
    if (!on[t]) continue;
    all += area[t]!;
    const e: Vec3 = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], f: Vec3 = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!], m = cross(e, f);
    for (let k = 0; k < 3; k++) sum[k]! += m[k]! / 2;
  }
  if (!all) return [];
  const face = Math.hypot(...sum) > 0.02 * all ? unit(sum) : null;
  // The skin in columns along a way: in each, the part gets what is above one height, and that is where least is on the wrong side.
  const wrong = (way: Vec3, most: number, cell: number): number => {
    const step = Math.max(1, Math.ceil(n / most)), [u, v, w] = frameOf(way), many = Math.ceil(n / step), column = new Float64Array(many), height = new Float32Array(many), order = new Uint32Array(many);
    for (let i = 0; i < many; i++) {
      const t = i * step, X = centre[3 * t]!, Y = centre[3 * t + 1]!, Z = centre[3 * t + 2]!;
      column[i] = Math.floor((X * u[0] + Y * u[1] + Z * u[2]) / cell) * 65536 + Math.floor((X * v[0] + Y * v[1] + Z * v[2]) / cell);
      height[i] = X * w[0] + Y * w[1] + Z * w[2];
      order[i] = i;
    }
    const has = new Set<number>();
    for (let i = 0; i < many; i++) if (on[i * step]) has.add(column[i]!);
    const some = order.filter((i) => has.has(column[i]!)).sort((a, b) => column[a]! - column[b]! || height[a]! - height[b]! || a - b);
    let bad = 0;
    for (let s = 0; s < some.length;) {
      let e = s, above = 0, below = 0;
      for (; e < some.length && column[some[e]!] === column[some[s]!]; e++) if (!on[some[e]! * step]) above += area[some[e]! * step]!;
      let least = above;
      for (; s < e; s++) {
        const t = some[s]! * step;
        if (on[t]) below += area[t]!;
        else above -= area[t]!;
        least = Math.min(least, below + above);
      }
      bad += least;
    }
    return bad * step;
  };
  const lean = (way: Vec3): number => (face ? sizes.lean * all * Math.acos(Math.max(-1, Math.min(1, dot(face, way)))) / (Math.PI / 2) : 0);
  const ways: Vec3[] = face ? [face] : [];
  for (let i = 0; i < sizes.ways; i++) {
    const z = 1 - (2 * i + 1) / sizes.ways, r = Math.sqrt(1 - z * z), turn = i * Math.PI * (3 - Math.sqrt(5));
    ways.push([r * Math.cos(turn), r * Math.sin(turn), z]);
  }
  type PullWayAt = Omit<PullWay, 'areaMm2'>;
  const rank = (list: Vec3[], most: number, cell: number): PullWayAt[] => list.map((way) => { const wrongMm2 = wrong(way, most, cell); return { way, wrongMm2, cost: wrongMm2 + lean(way) }; }).sort((a, b) => a.cost - b.cost);
  if (sizes.along) return rank([unit(sizes.along)], sizes.fineTriangles, sizes.fineMm).filter((r) => r.wrongMm2 <= sizes.mostWrong * all).map((r) => ({ ...r, areaMm2: all }));
  const apart = Math.cos((sizes.apartDeg * Math.PI) / 180), first: Vec3[] = [];
  for (const { way } of rank(ways, sizes.roughTriangles, sizes.roughMm)) if (first.length < sizes.best && first.every((o) => dot(o, way) < apart)) first.push(way);
  const [one, ...others] = rank(first, sizes.fineTriangles, sizes.fineMm);
  // The best is leaned a little each way as well.
  const lean4 = (way: Vec3, by: number): PullWayAt => { const [u, v, w] = frameOf(way); return rank([[by, 0], [-by, 0], [0, by], [0, -by]].map(([a, b]) => unit([0, 1, 2].map((k) => w[k]! + a! * u[k]! + b! * v[k]!) as Vec3)), sizes.fineTriangles, sizes.fineMm)[0]!; };
  const leaned = lean4(one!.way, 0.1);
  if (sizes.leans) for (let i = 0; i < Math.min(others.length, sizes.tries); i++) for (let n = 0; n < sizes.leans; n++) {
    const next = lean4(others[i]!.way, 0.2);
    if (next.cost >= others[i]!.cost) break;
    others[i] = next;
  }
  return [leaned.cost < one!.cost ? leaned : one!, ...others].filter((r) => r.wrongMm2 <= sizes.mostWrong * all).map((r) => ({ ...r, areaMm2: all }));
}

/** A grid with the way out along its third axis: `n` points each way, `step` apart. `solid`: inside the model. `skin`: what lies between a point and the next one up: seen from below in the lower two bits, from above in the upper two: 1 skin of the part, 2 of the rest. `rim`: how high the seam goes over a place, in steps; NaN where it does not, or at more than one height. */
export interface Columns { n: Vec3; step: number; solid: Uint8Array; skin: Uint8Array; rim: Float32Array; /** The highest point of the seam in each place, where it runs there at all. */ peak?: Float32Array }
/** After which of the skins a line meets the sheet lies, counted from below, so that least skin is on the wrong side: skin of the part is written as its height, of the rest as less than nothing. `ties`: how many heights are as good. */
function bestOf(events: readonly number[]): { at: number; ties: number } {
  let bad = 0;
  for (const e of events) if (e < 0) bad++;
  let least = bad, at = 0, ties = 1;
  events.forEach((e, i) => {
    bad += e > 0 ? 1 : -1;
    if (bad < least) [least, at, ties] = [bad, i + 1, 1];
    else if (bad === least) ties++;
  });
  return { at, ties };
}
/** What `sheetOf` tells besides the sheet. `flat`: what share of the joint became flat. `low`, `high`: between which heights the sheet may lie over each place. */
export interface SheetTold { flat?: number; /** The joint is a long narrow one (`strip` of `PullSizes`). */ strip?: boolean; low?: Float32Array; high?: Float32Array; /** The flat faces (`level` of `PullSizes.flat`): height at the first point and rise along both ways of the grid, and the places each covers, from and to. */ planes?: { at: Vec3; from: [number, number]; to: [number, number] }[] }
/** The height of the sheet over every place of the grid, counted in steps from its first point. `swells`: into the part, so that the rest keeps more behind it. */
export function sheetOf({ n, step, solid, skin, rim, peak }: Columns, sizes: PullSizes, swells = false, told: SheetTold = {}): Float32Array {
  const X = n[0], many = X * n[1], FAR = 1e6, low = new Float32Array(many).fill(-FAR), high = new Float32Array(many).fill(FAR), seen = new Uint8Array(many), under = new Uint8Array(many), events: number[] = [];
  for (let c = 0; c < many; c++) {
    events.length = 0;
    for (let k = 0; k < n[2] - 1; k++) {
      const s = skin[k * many + c]!;
      if (!s) continue;
      const first = s & 3, last = s >> 2;
      if (first === last) events.push(first === 1 ? k + 0.5 : -k - 0.5);
      else events.push(first === 1 ? k + 0.25 : -k - 0.25, last === 1 ? k + 0.75 : -k - 0.75);
    }
    if (!events.length) continue;
    // Above the height all is to be of the part. Skin of the part is written as its height, of the rest as less than nothing.
    const { at, ties } = bestOf(events);
    // Two heights as good as each other: the places around decide.
    if (ties > 1) continue;
    seen[c] = 1;
    if (at) low[c] = Math.abs(events[at - 1]!);
    if (at < events.length) high[c] = Math.abs(events[at]!);
    if (at === events.length && events.some((e) => e > 0)) under[c] = 1;
  }
  // Beside a place where the part lies under something of the rest it gives way as well, by one step: the grid knows an edge no better than that, and would leave a strip that catches.
  for (let c = 0; c < many; c++) {
    if (under[c] || !seen[c] || high[c]! > FAR / 2) continue;
    const h = c % X;
    let up = -FAR;
    for (const o of [h ? c - 1 : -1, h < X - 1 ? c + 1 : -1, c - X, c + X]) if (o >= 0 && o < many && under[o]) up = Math.max(up, low[o]!);
    if (up > high[c]!) [low[c], high[c]] = [up, FAR];
  }
  // How far each place is from the seam: from where the part goes on beside the rest at one height.
  const away = new Float32Array(many).fill(FAR);
  rim.forEach((h, c) => { if (h === h) away[c] = 0; });
  for (let c = 0; c < many; c++) for (const s of [1, X]) {
    const o = c + s;
    if (o >= many || (s === 1 && o % X === 0) || !seen[c] || !seen[o]) continue;
    if (Math.max(low[c]!, low[o]!) > Math.min(high[c]!, high[o]!) - 1.5) away[c] = away[o] = 0;
  }
  for (const [start, end, by] of [[0, many, 1], [many - 1, -1, -1]] as const) for (let c = start; c !== end; c += by) {
    const h = c % X, j = (c - h) / X, take = (dh: number, dj: number, d: number): void => { if (h + dh >= 0 && h + dh < X && j + dj >= 0 && j + dj < n[1]) away[c] = Math.min(away[c]!, away[(j + dj) * X + h + dh]! + d); };
    take(-by, 0, 1);
    take(0, -by, 1);
    take(-by, -by, Math.SQRT2);
    take(by, -by, Math.SQRT2);
  }
  const least = new Float32Array(many), most = new Float32Array(many), sheet = new Float32Array(many);
  let sum = 0, count = 0;
  for (let c = 0; c < many; c++) {
    const wall = Math.min(sizes.wallMm / step, sizes.rise * away[c]!), room = high[c]! - low[c]!, keep = Math.min(wall, room / 2), shell = swells ? Math.min(sizes.shellMm / step, sizes.rise * away[c]!, room / 2) : keep;
    least[c] = low[c]! + keep;
    most[c] = high[c]! - shell;
    // Along the seam the sheet lies on the seam: a wall straight up has no skin over any place to hold it by.
    if (rim[c]! === rim[c]!) least[c] = most[c] = Math.min(high[c]!, Math.max(low[c]!, rim[c]!));
    if (low[c]! > -FAR / 2 || rim[c]! === rim[c]!) { sum += least[c]!; count++; }
    if (high[c]! < FAR / 2 || rim[c]! === rim[c]!) { sum += most[c]!; count++; }
  }
  const middle = count ? sum / count : n[2] / 2;
  for (let c = 0; c < many; c++) sheet[c] = Math.min(most[c]!, Math.max(least[c]!, middle));
  relax(n, sheet, least, most, high.map((v) => Number(v < FAR / 2)), swells ? step / (2 * sizes.swellMm) : 0);
  const film = sizes.strip && isStrip({ n, solid, rim }, sheet, sizes.strip.times) ? sheet.slice() : null;
  if (sizes.flat && !swells) told.flat = flatten({ n, step, solid, skin, rim, peak }, sheet, most, sizes.flat, told);
  // Only in place of a flat face.
  if (film && told.flat) {
    sheet.set(film);
    told.flat = told.planes = undefined;
    told.strip = true;
  }
  told.low = low;
  told.high = high;
  return sheet;
}

/** Whether the part and the rest are joined along the sheet over a long narrow face, over all of it: `times` as much as the largest circle in it covers. */
function isStrip({ n: [X, Y, Z], solid }: Pick<Columns, 'n' | 'solid' | 'rim'>, sheet: Float32Array, times: number): boolean {
  const far = Float32Array.from(sheet, (h, c) => { const k = Math.round(h); return k >= 0 && k < Z && solid[k * X * Y + c] ? 1e6 : 0; }), cells = far.reduce((sum, v) => sum + Number(v > 0), 0);
  if (!cells) return false;
  farFrom([X, Y, 1], far);
  return cells >= times * Math.PI * far.reduce((a, b) => Math.max(a, b), 0) ** 2;
}

/** Lets the sheet settle between `least` and `most` as a film would, bulged by `swell` where `bulges` says so. */
export function relax([X, Y]: Vec3, sheet: Float32Array, least: Float32Array, most: Float32Array, bulges: ArrayLike<number>, swell: number): void {
  const many = X * Y, free = new Int32Array(many), by = Float64Array.from({ length: many }, (_, c) => (bulges[c] ? swell : 0));
  let frees = many;
  // At an edge the other side counts twice.
  const edge = new Uint8Array(many);
  for (let c = 0; c < many; c++) { free[c] = c; edge[c] = Number(c % X === 0 || c % X === X - 1 || c < X || c >= many - X); }
  for (let round = 0, change = 1; round < 3000 && change > 1e-3; round++) {
    change = 0;
    // Where there is no room between the two it took that height in the first round, and stays: only the others are gone over again.
    if (round === 1) { frees = 0; for (let c = 0; c < many; c++) if (least[c]! < most[c]!) free[frees++] = c; }
    for (let i = 0; i < frees; i++) {
      const c = free[i]!;
      let l = c - 1, r = c + 1, d = c - X, u = c + X;
      if (edge[c]) { const h = c % X; if (!h) l = c + 1; if (h === X - 1) r = c - 1; if (c < X) d = c + X; if (c >= many - X) u = c - X; }
      const was = sheet[c]!, lo = least[c]!, hi = most[c]!;
      let to = was + 1.9 * ((sheet[l]! + sheet[r]! + sheet[d]! + sheet[u]!) / 4 + by[c]! - was);
      if (to < lo) to = lo;
      if (to > hi) to = hi;
      const far = to > was ? to - was : was - to;
      if (far > change) change = far;
      sheet[c] = to;
    }
  }
}

/** A jump of the sheet between two places of the grid that lie side by side counts from so many steps. */
const JUMP = 1;
/** Its edge is looked for all round a place, so many ways, and at so many distances. */
const JUMP_WAYS = 12, JUMP_RINGS = 4;
/**
 * How far a place lies above the sheet near a jump of it, mm; NaN where no jump is near, or where its edge cannot be told. `sure`: the last
 * answer was the distance to the edge of the jump itself.
 */
export interface PullJump { (a: number, b: number, c: number, reach: number): number; sure: boolean }
/**
 * Where the sheet jumps: skin of the rest that has to go along, because something of the part hangs before it on the way out, or a seam on
 * skin that stands along the way. On the grid such a jump lies between two places, and the edge of what goes along follows the squares of
 * the grid. Here it is found on the skins: the same reading of a line as `sheetOf` makes, at any place and not only at those of the grid,
 * tells on which side of the jump that place lies, and the edge is looked for between two places that differ, to `jumpMm`. Beside the edge
 * the rest keeps its skin with a wedge under it that grows as `rise`. A jump that the grid has moved on purpose is left as it is.
 */
function jumpOf({ positions: p, indices: x }: TriMesh, on: Uint8Array, [u, v, w]: [Vec3, Vec3, Vec3], { n: [X, Y, Z], step }: Columns, from: Vec3, sheet: Float32Array, low: Float32Array, high: Float32Array, sizes: PullSizes): PullJump {
  const fine = sizes.jumpMm!, many = X * Y, FAR = 1e6, middle = new Float32Array(many).fill(NaN);
  for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const o = j * X + i;
    let gap = JUMP - 1e-6;
    for (const [c, d] of [[o, o + 1], [o + X, o + X + 1], [o, o + X], [o + 1, o + X + 1]] as const) for (const [l, h] of [[c, d], [d, c]] as const) {
      const g = low[h]! - high[l]!;
      if (g > gap) [gap, middle[o]] = [g, high[l]! + g / 2];
    }
  }
  // The triangles over every place, in the turned model: made when the first jump is asked for.
  const size = 2 * step, place = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768, q = new Float32Array(p.length);
  let cells: Map<number, number[]> | null = null;
  const index = (): Map<number, number[]> => {
    for (let i = 0; i < p.length; i += 3) for (const [k, a] of [u, v, w].entries()) q[i + k] = p[i]! * a[0] + p[i + 1]! * a[1] + p[i + 2]! * a[2];
    const made = new Map<number, number[]>();
    for (let t = 0; t < on.length; t++) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
      for (let i = Math.floor(Math.min(q[a]!, q[b]!, q[c]!) / size); i <= Math.floor(Math.max(q[a]!, q[b]!, q[c]!) / size); i++) for (let j = Math.floor(Math.min(q[a + 1]!, q[b + 1]!, q[c + 1]!) / size); j <= Math.floor(Math.max(q[a + 1]!, q[b + 1]!, q[c + 1]!) / size); j++) {
        const at = place(i, j), list = made.get(at);
        if (list) list.push(t);
        else made.set(at, [t]);
      }
    }
    return (cells = made);
  };
  // On which side of a jump a place lies: 1 where the sheet has to stay under `mid`, -1 where over it, 0 where the line does not tell. `floor`: then the skin it lies on, in steps.
  const met: number[] = [], events: number[] = [], exact: number[] = [];
  let floor = NaN;
  const side = (a: number, b: number, mid: number): number => {
    met.length = 0;
    for (const t of (cells ?? index()).get(place(Math.floor(a / size), Math.floor(b / size))) ?? []) {
      const A = 3 * x[3 * t]!, B = 3 * x[3 * t + 1]!, C = 3 * x[3 * t + 2]!, bx = q[B]! - q[A]!, by = q[B + 1]! - q[A + 1]!, cx = q[C]! - q[A]!, cy = q[C + 1]! - q[A + 1]!, d = bx * cy - by * cx;
      if (!d) continue;
      const g = ((a - q[A]!) * cy - (b - q[A + 1]!) * cx) / d, h = (bx * (b - q[A + 1]!) - by * (a - q[A]!)) / d;
      if (g < 0 || h < 0 || g + h > 1) continue;
      met.push(Math.round(1000 * ((q[A + 2]! + g * (q[B + 2]! - q[A + 2]!) + h * (q[C + 2]! - q[A + 2]!) - from[2]) / step)) * 2 + (on[t] ? 1 : 0));
    }
    met.sort((e, f) => e - f);
    // As `columnsOf` and `sheetOf` read a line: of every step of height the first skin and the last.
    events.length = exact.length = 0;
    const stepOf = (e: number): number => Math.min(Z - 2, Math.floor(Math.floor(e / 2) / 1000));
    for (let i = 0, last: number; i < met.length; i = last + 1) {
      const k = stepOf(met[i]!);
      for (last = i; last + 1 < met.length && stepOf(met[last + 1]!) === k; ) last++;
      if (k < 0) continue;
      const first1 = met[i]! & 1, last1 = met[last]! & 1;
      if (first1 === last1) { events.push(first1 ? k + 0.5 : -k - 0.5); exact.push(Math.floor(met[last]! / 2) / 1000); }
      else { events.push(first1 ? k + 0.25 : -k - 0.25, last1 ? k + 0.75 : -k - 0.75); exact.push(Math.floor(met[i]! / 2) / 1000, Math.floor(met[last]! / 2) / 1000); }
    }
    if (!events.length) return 0;
    const { at, ties } = bestOf(events);
    if (ties > 1) return 0;
    if ((at < events.length ? Math.abs(events[at]!) : FAR) <= mid) return 1;
    if ((at ? Math.abs(events[at - 1]!) : -FAR) < mid) return 0;
    floor = exact[at - 1]!;
    return -1;
  };
  // A jump counts only where the grid and the skins agree at its four places: beside something of the rest that hangs over the part the grid gives way by one step on purpose.
  const agrees = new Uint8Array(many);
  const holds = (o: number): boolean => {
    if (!agrees[o]) {
      agrees[o] = 1;
      for (const c of [o, o + 1, o + X, o + X + 1]) {
        const s = side(from[0] + (c % X) * step, from[1] + Math.floor(c / X) * step, middle[o]!);
        if (s && s !== (sheet[c]! < middle[o]! ? 1 : -1)) agrees[o] = 2;
      }
    }
    return agrees[o] === 1;
  };
  // The jump nearest to each square, out to so many squares.
  const nearest = new Map<number, number>();
  const jumpAt = (i: number, j: number, out: number): number => {
    const key = (j * X + i) * 8 + out, was = nearest.get(key);
    if (was !== undefined) return was;
    let best = Infinity, mid = NaN;
    for (let dj = -out; dj <= out; dj++) for (let di = -out; di <= out; di++) {
      const h = i + di, k = j + dj, far = di * di + dj * dj;
      if (h < 0 || k < 0 || h >= X - 1 || k >= Y - 1 || far >= best || middle[k * X + h]! !== middle[k * X + h]! || !holds(k * X + h)) continue;
      [best, mid] = [far, middle[k * X + h]!];
    }
    nearest.set(key, mid);
    return mid;
  };
  // How far a place is from the edge of the jump, across the way: more than nothing on the lower side. With the skin the sheet lies on there.
  const ways = Array.from({ length: JUMP_WAYS }, (_, i) => [Math.cos((2 * Math.PI * i) / JUMP_WAYS), Math.sin((2 * Math.PI * i) / JUMP_WAYS)] as const), known = new Map<number, [number, number, number, number]>();
  // Remembered by place; an answer is for one jump and one reach, and is found anew when asked for another.
  const edge = (a: number, b: number, mid: number, reach: number): readonly [number, number, number, number] => {
    const key = (Math.round(a * 1e4) + 4194304) * 16777216 + Math.round(b * 1e4) + 4194304, was = known.get(key);
    if (was && was[2] === mid && was[3] === reach) return was;
    const own = side(a, b, mid), rest = own === -1 ? floor : NaN, by = reach / JUMP_RINGS;
    let near = reach;
    if (own) for (const [ca, sa] of ways) for (let r = by; r < near + by / 2; r += by) {
      const s = side(a + r * ca, b + r * sa, mid);
      if (!s || s === own) continue;
      let [lo, hi] = [r - by, r];
      while (hi - lo > fine) {
        const m = (lo + hi) / 2;
        if (side(a + m * ca, b + m * sa, mid) === s) hi = m;
        else lo = m;
      }
      near = Math.min(near, (lo + hi) / 2);
      break;
    }
    if (known.size > 4e6) known.clear();
    const found: [number, number, number, number] = [own && near < reach ? own * near : NaN, rest, mid, reach];
    known.set(key, found);
    return found;
  };
  const jump = ((a: number, b: number, c: number, reach: number): number => {
    jump.sure = false;
    const s0 = (a - from[0]) / step, t0 = (b - from[1]) / step, i = Math.floor(s0), j = Math.floor(t0);
    if (i < 0 || j < 0 || i >= X - 1 || j >= Y - 1) return NaN;
    const mid = jumpAt(i, j, Math.min(3, Math.max(1, Math.ceil(reach / step))));
    if (mid !== mid) return NaN;
    // The sheet on either side of the jump, each from the places of the square that lie on that side.
    const o = j * X + i, s = s0 - i, t = t0 - j, weights = [(1 - s) * (1 - t), s * (1 - t), (1 - s) * t, s * t];
    let under = 0, lower = 0, over = 0, upper = 0;
    [o, o + 1, o + X, o + X + 1].forEach((c, k) => {
      const weight = weights[k]! + 1e-4;
      if (sheet[c]! < mid) { under += weight; lower += weight * sheet[c]!; } else { over += weight; upper += weight * sheet[c]!; }
    });
    const slope = (below: boolean): number => {
      const is = (c: number): boolean => sheet[c]! < mid === below, pair = (c: number, d: number): number => (is(c) && is(d) ? sheet[d]! - sheet[c]! : NaN), mean = (e: number, f: number): number => (e === e ? (f === f ? (e + f) / 2 : e) : f === f ? f : 0);
      return Math.hypot(1, mean(pair(o, o + 1), pair(o + X, o + X + 1)), mean(pair(o, o + X), pair(o + 1, o + X + 1)));
    };
    const low1 = under ? from[2] + (step * lower) / under : -Infinity, high1 = over ? from[2] + (step * upper) / over : Infinity;
    if (c - high1 > 2 * reach || low1 - c > 2 * reach) return NaN;
    const [off, rest] = edge(a, b, mid, reach);
    if (off !== off) return NaN;
    // Beside the edge the rest keeps its skin, with a wedge under it.
    const kept = off < 0 && rest === rest ? from[2] + step * rest + Math.min(sizes.rise * -off, step / 2) : -Infinity, top = Math.max(over ? high1 : -Infinity, kept);
    const up = top > -Infinity ? (c - top) / (over && top === high1 ? slope(false) : 1) : -Infinity, down = under ? (c - low1) / slope(true) : Infinity, value = Math.max(up, Math.min(down, off));
    jump.sure = value === off;
    return value;
  }) as PullJump;
  jump.sure = false;
  return jump;
}

/**
 * The hidden face of each place where the two are joined as one flat face with a taper round it, in place of a film that follows the seam: from
 * the seam it goes into the part as steeply as `rise` until it meets the plane, square to the way out or leaning with the seam, along which most
 * of it is flat. Never the other way: a face behind the seam would leave the rest thin along its own skin. Where the part would become too thin
 * the face stays lower, and where that is so for much of it there is no flat face.
 */
function flatten({ n, step, solid: asRead, rim: seam, peak }: Columns, sheet: Float32Array, most: Float32Array, sizes: NonNullable<PullSizes['flat']>, told: SheetTold = {}): number {
  const solid = sizes.smooth ? withoutLone(n, asRead, seam) : asRead, X = n[0], many = X * n[1], of = new Int32Array(many).fill(-1), inside = Uint8Array.from({ length: many }, (_, c) => { const k = Math.round(sheet[c]!); return k >= 0 && k < n[2] ? solid[k * many + c]! : 0; });
  // A narrow tongue of the joint stays as it is: raised, it would stand up as a thin blade.
  const half = sizes.narrowMm / 2 / step, all = inside.reduce((sum, yes) => sum + yes, 0), deep = Float32Array.from(inside, (yes) => (yes ? 1e6 : 0));
  farFrom([X, n[1], 1], deep);
  const near = deep.map((d) => (d > half ? 0 : 1e6));
  farFrom([X, n[1], 1], near);
  const joined = (c: number): boolean => inside[c] === 1 && near[c]! <= half;
  const beside = (c: number): number[] => { const h = c % X; return [h ? c - 1 : -1, h < X - 1 ? c + 1 : -1, c - X, c + X < many ? c + X : -1]; };
  const ways = [[1, 0], [0, 1], [1, 1], [-1, 1], [2, 1], [-2, 1], [1, 2], [-1, 2]] as const, rises = ways.map(([a, b]) => sizes.rise * Math.hypot(a, b)), wall = sizes.wallMm / step;
  let lies = 0;
  for (let s = 0; s < many; s++) {
    if (of[s]! >= 0 || !joined(s)) continue;
    const cells = [s];
    of[s] = s;
    for (let i = 0; i < cells.length; i++) for (const o of beside(cells[i]!)) if (o >= 0 && of[o]! < 0 && joined(o)) { of[o] = s; cells.push(o); }
    if (cells.length * step ** 2 < sizes.leastMm2) continue;
    cells.sort((a, b) => a - b);
    // No higher than `rise` from any place beside it, going over them forth and back until the furthest is reached.
    const under = (high: Float32Array, least: Float32Array | null): void => {
      for (let round = 0; round < 4; round++) for (const back of [false, true]) for (let i = 0; i < cells.length; i++) {
        const c = cells[back ? cells.length - 1 - i : i]!, h = c % X;
        for (let w = 0; w < ways.length; w++) {
          const [a, b] = ways[w]!, dh = back ? a : -a, dj = back ? b : -b, o = c + dj * X + dh;
          if (h + dh < 0 || h + dh >= X || o < 0 || o >= many || of[o] !== s) continue;
          high[c] = Math.max(least ? least[c]! : -Infinity, Math.min(high[c]!, high[o]! + rises[w]!));
        }
      }
    };
    const rim = cells.filter((c) => beside(c).some((o) => o < 0 || of[o] !== s)), top = new Float32Array(many).fill(Infinity);
    for (const c of rim) top[c] = sheet[c]!;
    // The plane the seam lies in, as well as that goes.
    const mid = [0, 0, 0];
    for (const c of rim) { mid[0]! += (c % X) / rim.length; mid[1]! += Math.floor(c / X) / rim.length; mid[2]! += sheet[c]! / rim.length; }
    let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, high = 0;
    for (const c of rim) { const a = (c % X) - mid[0]!, b = Math.floor(c / X) - mid[1]!, z = sheet[c]! - mid[2]!; xx += a * a; xy += a * b; yy += b * b; xz += a * z; yz += b * z; high = Math.max(high, z); }
    const D = xx * yy - xy * xy || 1, slope = [(xz * yy - yz * xy) / D, (yz * xx - xz * xy) / D], steep = Math.hypot(slope[0]!, slope[1]!);
    // A seam that goes up and down by more than that has no one plane to lie in: its face is laid as before.
    const tops = sizes.level && peak ? rim.map((c) => Math.max(sheet[c]!, peak[c]!)) : null, ups = tops?.map((v, i) => v - slope[0]! * ((rim[i]! % X) - mid[0]!) - slope[1]! * (Math.floor(rim[i]! / X) - mid[1]!)), level = ups && (ups.reduce((m, v) => Math.max(m, v), -Infinity) - ups.reduce((m, v) => Math.min(m, v), Infinity)) * step <= sizes.level!.mostMm ? sizes.level! : null;
    const line = sizes.smooth ? evenSeam(rim, X, sheet, Math.max(EVEN.cells, EVEN.mm / step)) : null, cones = (): Float32Array | null => line && coneOver(line, cells, X, sizes.rise, level ? SHELF : 0);
    let even = cones();
    if (even) cells.forEach((c, i) => { if (top[c] === Infinity) top[c] = even![i]!; });
    else under(top, null);
    let last = 0;
    for (const c of cells) last = Math.max(last, (top[c] = Math.max(sheet[c]!, Math.min(top[c]!, most[c]!, n[2] - 1))));
    const cone = top.slice(), held = new Uint8Array(many);
    // How far every point about it is from the air, and from the seam: seen from the seam the part keeps an edge of some angle, whichever way its skin runs there, until the wall is thick enough.
    const pad = Math.ceil(wall) + 2, lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, Math.min(n[2] - 1, Math.ceil(last) + pad)];
    for (const c of cells) for (const [k, v] of [c % X, Math.floor(c / X), Math.floor(sheet[c]!)].entries()) { lo[k] = Math.max(0, Math.min(lo[k]!, v - pad)); if (k < 2) hi[k] = Math.min(n[k]! - 1, Math.max(hi[k]!, v + pad)); }
    const m: Vec3 = [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1], air = new Float32Array(m[0] * m[1] * m[2]).fill(1e6), off = air.slice();
    const at = (c: number, k: number): number => ((k - lo[2]) * m[1] + Math.floor(c / X) - lo[1]) * m[0] + (c % X) - lo[0];
    for (let k = 0, i = 0; k < m[2]; k++) for (let j = 0; j < m[1]; j++) for (let h = 0; h < m[0]; h++, i++) {
      const c = (j + lo[1]) * X + h + lo[0];
      // Air under the joint, such as the socket of an eye, is behind the wall of the rest, which only becomes thicker.
      if (!solid[(k + lo[2]) * many + c] && !(sizes.smooth && inside[c] && k + lo[2] < sheet[c]!)) air[i] = 0;
    }
    rim.forEach((c, i) => { off[at(c, Math.min(hi[2], Math.max(lo[2], Math.round(line ? line[i]![2] : sheet[c]!))))] = 0; });
    // Further than this neither says anything more below. For an even taper it counts how thick it still is one step below the place that is too thin: no more than a step further than that.
    farFrom(m, air, sizes.smooth ? wall + 2 : wall);
    farFrom(m, off, wall / sizes.wedge + 1);
    for (const c of cells) {
      let was = Math.round(sheet[c]!), k = was + 1;
      // What is thin already may become thicker, not thinner.
      const spare = (i: number): number => air[i]! - (sizes.smooth && sizes.wedge * off[i]! >= wall ? wall + 0.5 : Math.min(wall, sizes.wedge * off[i]!) - 0.7);
      for (; k <= top[c]!; was = k++) { const i = at(c, k); if (spare(i) < 0 && air[i]! <= air[at(c, was)]!) { held[c] = Number(sizes.wedge * off[i]! >= wall); break; } }
      if (k <= top[c]!) {
        // From cleanup 26 on between the two heights, where it is just thick enough: whole steps would go on inward as ridges.
        const room = sizes.smooth ? Math.max(0, spare(at(c, was))) : 0;
        top[c] = Math.max(sheet[c]!, was + (room && room / (room - spare(at(c, k)))));
      }
    }
    let leans = Math.min(1, Math.tan((sizes.mostLeanDeg * Math.PI) / 180) / (steep || 1));
    // How far a place lies along the slope is the same for every plane of that slope.
    const along = new Float64Array(many), lay = (): void => { for (const c of cells) along[c] = slope[0]! * ((c % X) - mid[0]!) + slope[1]! * (Math.floor(c / X) - mid[1]!); };
    lay();
    const plane = (c: number, lean: number, by: number): number => mid[2]! + by + lean * leans * along[c]!;
    /** How much of it would end at the wall instead of the plane: a long lock beside a head would become a shell. */
    const thins = (lean: number, by: number): number => cells.reduce((sum, c) => sum + Number(held[c]! && Math.min(cone[c]!, plane(c, lean, by)) > top[c]! + 0.5), 0) / cells.length;
    let best = { score: 0, flat: 0, lean: 0, by: 0 };
    if (!sizes.smooth) for (const lean of [0, 0.5, 1]) for (let by = 0; by <= high + sizes.beyondMm / step; by++) {
      if (rim.some((c) => plane(c, lean, by) < sheet[c]! - 0.5)) continue;
      // What stands above the plane already stays there, so it is no part of the flat face.
      const flat = cells.reduce((sum, c) => { const at = plane(c, lean, by); return sum + Number(top[c]! > at - 0.05 && sheet[c]! < at + 0.5); }, 0) / cells.length, score = flat - 0.02 * lean - 0.002 * by;
      // As good as each other: the one that leans less, and lies nearer to the seam.
      if (score > best.score && thins(lean, by) <= sizes.mostThin) best = { score, flat, lean, by };
    }
    if (sizes.smooth) {
      // The plane through the seam as well as it goes is not the best: one high place, such as an ear, lifts it all. So it is tilted both ways in
      // smaller and smaller steps, each time as low as the seam lets it lie, which is the shortest taper.
      const limit = Math.tan((sizes.mostLeanDeg * Math.PI) / 180);
      let dx = 0, dy = 0;
      // A level seam is no reason to lean: the film behind it and the face are as high as each other, but for so little.
      const near = level ? NEAR_MM / step : 0, gives = level ? level.seamMm / step : 0, tilts = [0.25, 0.125, 0.0625, 0.03125];
      while (level && tilts.at(-1)! > level.lean) tilts.push(tilts.at(-1)! / 2);
      const tryTilt = (a: number, b: number): void => {
        const norm = Math.hypot(a, b);
        if (norm > limit) { a *= limit / norm; b *= limit / norm; }
        const base = (c: number): number => mid[2]! + a * ((c % X) - mid[0]!) + b * (Math.floor(c / X) - mid[1]!);
        const rises = level && tops!.map((v, i) => v - base(rim[i]!)), highest = rises && rises.reduce((m, v) => Math.max(m, v), -Infinity), by = rises ? highest! - Math.min(level!.seamMm / step, (highest! - rises.reduce((m, v) => Math.min(m, v), Infinity)) / 2) : rim.reduce((m, c) => Math.max(m, sheet[c]! - base(c) - 0.5), 0);
        if (by > high + sizes.beyondMm / step) return;
        let flat = 0, thin = 0, off = 0;
        for (const c of cells) {
          const z = base(c) + by;
          if (top[c]! >= z - near && sheet[c]! <= z + gives) flat++;
          // The highest place that stands out, and the deepest dent.
          off = Math.max(off, sheet[c]! - z, deep[c]! >= wall ? Math.min(z, cone[c]!) - top[c]! : 0);
          if (held[c] && Math.min(cone[c]!, z) > top[c]! + 0.5) thin++;
        }
        // Of faces about as flat the one that lies nearest over a seam that is nearly level: each tenth of a millimeter there is a corner that the part stands on.
        const over = rises ? Math.min(2, rises.reduce((m, v) => m + Math.max(0, by - v), 0) / rim.length) : 0, score = flat / cells.length - 0.05 * off / wall - 0.002 * by - 0.02 * Math.hypot(a, b) - 0.02 * over;
        if (score > best.score && thin <= sizes.mostThin * cells.length) {
          dx = a; dy = b;
          best = { score, flat: flat / cells.length, lean: 1, by };
        }
      };
      tryTilt(0, 0);
      tryTilt(slope[0]!, slope[1]!);
      for (const delta of tilts) {
        const x = dx, y = dy;
        for (const a of [-delta, 0, delta]) for (const b of [-delta, 0, delta]) if (a || b) tryTilt(x + a, y + b);
      }
      [slope[0], slope[1], leans] = [dx, dy, 1];
      lay();
    }
    if (best.flat < sizes.leastFlat) continue;
    if (level) {
      const at = (h: number, j: number): number => mid[2]! + best.by + best.lean * leans * (slope[0]! * (h - mid[0]!) + slope[1]! * (j - mid[1]!)), hs = rim.map((c) => c % X), js = rim.map((c) => Math.floor(c / X)), ends = (l: number[], f: (a: number, b: number) => number): number => l.reduce((m, v) => f(m, v), l[0]!);
      (told.planes ??= []).push({ at: [at(0, 0), at(1, 0) - at(0, 0), at(0, 1) - at(0, 0)], from: [ends(hs, Math.min), ends(js, Math.min)], to: [ends(hs, Math.max), ends(js, Math.max)] });
      // The edge of the sheet goes where the seam goes, and the film behind it down to the face.
      const edges = new Set(rim);
      for (const c of cells) { const off = plane(c, best.lean, best.by) - sheet[c]!, most = flushBy(off * step, level.seamMm) / step; if (off < 0 || edges.has(c)) sheet[c]! += Math.max(-most, Math.min(most, off)); }
      // And the taper begins at the seam where that is now.
      if (line) {
        for (const q of line) { const off = at(q[0], q[1]) - q[2], most = flushBy(off * step, level.seamMm) / step; q[2] += Math.max(-most, Math.min(most, off)); }
        even = cones()!;
        cells.forEach((c, i) => { if (!held[c]) top[c] = Math.max(sheet[c]!, Math.min(even![i]!, most[c]!, n[2] - 1)); });
      }
    }
    const start = sheet.slice();
    if (even) {
      // The taper is first led on past the plane and evened out there, so that the edge between the two runs smoothly and not in the steps of the
      // grid. The seam itself has those steps as well: it counts as the even line through them here, and is put back at the end.
      const edge = new Set(rim), past = EVEN.past * sizes.rise;
      cells.forEach((c, i) => { const goes = plane(c, best.lean, best.by) + past; sheet[c] = edge.has(c) ? Math.min(even![i]!, goes) : Math.max(start[c]!, Math.min(top[c]!, goes)); });
      // Round a place where a wall held it back it comes down no steeper than at the seam.
      under(sheet, start);
      const free = cells.filter((c) => !edge.has(c) && top[c]! > start[c]!), next = new Float32Array(free.length);
      for (let round = 0; round < EVEN.rounds; round++) {
        free.forEach((c, i) => { next[i] = Math.max(start[c]!, Math.min(top[c]!, (4 * sheet[c]! + sheet[c - 1]! + sheet[c + 1]! + sheet[c - X]! + sheet[c + X]!) / 8)); });
        free.forEach((c, i) => { sheet[c] = next[i]!; });
      }
      for (const c of cells) sheet[c] = edge.has(c) ? start[c]! : Math.max(start[c]!, Math.min(sheet[c]!, plane(c, best.lean, best.by)));
    } else {
      for (const c of cells) sheet[c] = Math.max(start[c]!, Math.min(top[c]!, plane(c, best.lean, best.by)));
      // Round a place where a wall held it back it comes down no steeper than at the seam.
      under(sheet, start);
    }
    lies += best.flat * cells.length;
  }
  return lies / (all || 1);
}

/** From cleanup 37 on the taper begins so many steps of the grid inside the seam. Beginning on it, the sheet stood up to half a step times `rise` too high at the skin, and the seam ran up to 0.6 mm off its line there. */
const SHELF = 2;
/** A film this near to a level face counts as part of it, mm. */
const NEAR_MM = 0.05;
/** How far a seam may go to reach a flat face that is `off` away from it, mm. */
export const flushBy = (off: number, seamMm: number): number => seamMm * Math.max(0, Math.min(1, 2 - Math.abs(off) / seamMm));

/** What makes a taper even. The seam is averaged so far along itself to both sides: `mm`, and `cells` of the grid at least. `past`: how far the taper is led on past the plane meanwhile, in steps along the grid; `rounds`: how often it is gone over. */
const EVEN = { mm: 1.2, cells: 3, past: 4, rounds: 4 };
/** An even line through the places of the seam (`rim`), one for each: the places themselves go up and down in the steps of the grid and with every tooth of the skin, and each of those would run on inward as a ridge. */
function evenSeam(rim: readonly number[], X: number, sheet: Float32Array, reach: number): Vec3[] {
  const on = new Set(rim);
  return rim.map((r): Vec3 => {
    const x = r % X, y = Math.floor(r / X), met = [r], known = new Set(met), sum = [0, 0, 0, 0];
    // Along the seam only, so that the two sides of something narrow do not draw each other in.
    for (const c of met) {
      const h = c % X, j = Math.floor(c / X), w = (1 - ((h - x) ** 2 + (j - y) ** 2) / (reach + 1) ** 2) ** 2;
      [h, j, sheet[c]!, 1].forEach((v, k) => { sum[k]! += w * v; });
      for (const o of [c - X - 1, c - X, c - X + 1, c - 1, c + 1, c + X - 1, c + X, c + X + 1]) if (on.has(o) && !known.has(o) && Math.hypot((o % X) - x, Math.floor(o / X) - y) <= reach) { known.add(o); met.push(o); }
    }
    return [sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!];
  });
}

/** How high a taper as steep as `rise` stands over each of the `cells`, from so many steps of the grid (`shelf`) beside the `line` on. */
function coneOver(line: readonly Vec3[], cells: readonly number[], X: number, rise: number, shelf: number): Float32Array {
  return Float32Array.from(cells, (c) => { const x = c % X, y = Math.floor(c / X); return line.reduce((least, q) => Math.min(least, q[2] + rise * Math.max(0, Math.hypot(q[0] - x, q[1] - y) - shelf)), Infinity); });
}

/** The model on the grid without the lines up that are empty where all eight beside them are full, away from the seam: a line that met an edge just so was read as air all the way, and stood as a hole in the joint with a dent round it. */
function withoutLone([X, Y, Z]: Vec3, solid: Uint8Array, seam: Float32Array): Uint8Array {
  const all = solid.slice(), round = [-X - 1, -X, 1 - X, -1, 1, X - 1, X, X + 1];
  for (let j = 1; j < Y - 1; j++) for (let c = j * X + 1; c < j * X + X - 1; c++) {
    if (!Number.isNaN(seam[c]!) || round.some((o) => !Number.isNaN(seam[c + o]!))) continue;
    for (let i = c; i < X * Y * Z; i += X * Y) if (!solid[i] && round.every((o) => solid[i + o])) all[i] = 1;
  }
  return all;
}

/** How far each point of a grid is from the nearest one that has 0, in steps, near enough. What is as far as `most` or further is only known to be so: that takes a tenth of the time. */
export function farFrom([X, Y, Z]: Vec3, far: Float32Array, most = Infinity): void {
  const ways: [number, number, number, number][] = [];
  for (let c = -1; c <= 0; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (c < 0 || b < 0 || (b === 0 && a < 0)) ways.push([a, b, c, Math.hypot(a, b, c)]);
  // Which of them lie in the grid is the same all along a row, but for its two ends: worked out for each row and not for each point.
  const by = X * (Y + 2) < 2 ** 31 ? new Int32Array(ways.length) : new Float64Array(ways.length), more = new Float64Array(ways.length), side = new Int32Array(ways.length);
  // From where to where a row has anything nearer than `most`: beside that there is nothing to tell.
  const first = new Int32Array(Y * Z).fill(X), last = new Int32Array(Y * Z).fill(-1);
  for (let r = 0, i = 0; r < Y * Z; r++) for (let h = 0; h < X; h++, i++) if (far[i]! < most) { if (first[r] === X) first[r] = h; last[r] = h; }
  for (const q of [1, -1]) for (let kk = 0; kk < Z; kk++) for (let jj = 0; jj < Y; jj++) {
    const j = q > 0 ? jj : Y - 1 - jj, k = q > 0 ? kk : Z - 1 - kk, r = k * Y + j, row = r * X;
    let many = 0, lo = first[r]!, hi = last[r]!;
    for (const [a, b, c, d] of ways) {
      if (j + b * q < 0 || j + b * q >= Y || k + c * q < 0 || k + c * q >= Z) continue;
      const o = r + (c * Y + b) * q;
      // The row itself always: it may get something from the others first.
      if (last[o]! < 0 && o !== r) continue;
      by[many] = ((c * Y + b) * X + a) * q;
      side[many] = a * q;
      more[many++] = d;
      if (last[o]! < 0) continue;
      lo = Math.min(lo, first[o]! - 1);
      hi = Math.max(hi, last[o]! + 1);
    }
    if (hi < 0) continue;
    lo = Math.max(0, lo);
    hi = Math.min(X - 1, hi);
    // Along the row it goes on as far as it is told.
    for (let h = q > 0 ? lo : hi, on = false; h >= 0 && h < X && (on || (h >= lo && h <= hi)); h += q) {
      const i = row + h, end = h === 0 || h === X - 1;
      let least = far[i]!;
      if (least) {
        for (let w = 0; w < many; w++) {
          if (end && (h + side[w]! < 0 || h + side[w]! >= X)) continue;
          const o = far[i + by[w]!]! + more[w]!;
          // Rounded as it is kept.
          if (o < least && o < most) least = Math.fround(o);
        }
        far[i] = least;
      }
      on = least < most;
      if (on) {
        if (h < first[r]!) first[r] = h;
        if (h > last[r]!) last[r] = h;
      }
    }
  }
}

/**
 * Where square pegs go through the sheet: with solid material of the part round and behind their holes, and of the rest under them. The
 * widest that fits anywhere, turned as it fits, as near the middle of the hidden face as it goes; and a second one of that size when
 * it finds room far enough from the first. Where the two touch in several places apart, each of some size gets one of its own. The widest
 * comes first. Places are counted in steps, sizes in mm.
 */
export function pegsOn({ n, step, solid, skin }: Columns, sheet: Float32Array, sizes: PullSizes): PullPeg[] {
  const X = n[0], many = X * n[1], top = new Float32Array(many), bottom = new Float32Array(many), touch = new Int32Array(many).fill(-1), places: { cells: number; mid: [number, number] }[] = [];
  for (let c = 0; c < many; c++) {
    const k = Math.round(sheet[c]!);
    top[c] = bottom[c] = NaN;
    if (k < 0 || k >= n[2] || !solid[k * many + c]) continue;
    let up = k, down = k;
    while (up + 1 < n[2] && solid[(up + 1) * many + c] && !skin[up * many + c]) up++;
    while (down > 0 && solid[(down - 1) * many + c] && !skin[(down - 1) * many + c]) down--;
    top[c] = up;
    bottom[c] = down;
  }
  for (let s = 0; s < many; s++) {
    if (touch[s]! >= 0 || Number.isNaN(top[s]!)) continue;
    const stack = [s], name = places.length, sum = [0, 0, 0];
    touch[s] = name;
    while (stack.length) {
      const c = stack.pop()!, h = c % X;
      sum[0]! += h;
      sum[1]! += (c - h) / X;
      sum[2]!++;
      for (const o of [h ? c - 1 : -1, h < X - 1 ? c + 1 : -1, c - X, c + X]) if (o >= 0 && o < many && touch[o]! < 0 && !Number.isNaN(top[o]!)) { touch[o] = name; stack.push(o); }
    }
    places.push({ cells: sum[2]!, mid: [sum[0]! / sum[2]!, sum[1]! / sum[2]!] });
  }
  const found = (width: number, clear: PullPeg | null, place: number): PullPeg | null => {
    const { mid } = places[place]!;
    const half = width / 2 / step, wall = (sizes.pegGapMm + sizes.behindMm) / step, least = Math.max(sizes.leastDeepMm, sizes.leastShare * width), reach = Math.ceil(half * Math.SQRT2 + wall);
    let best: PullPeg | null = null, near = Infinity;
    for (const deg of clear ? [clear.deg] : TURNS) {
      // What of the grid the peg and the wall round its hole cover, turned: first the peg, then the wall.
      const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), inside: number[] = [], beside: number[] = [];
      for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
        const u = Math.max(0, Math.abs(c * a + s * b) - half), v = Math.max(0, Math.abs(c * b - s * a) - half), off = Math.hypot(u, v);
        if (off <= 0.7) inside.push(b * X + a);
        else if (off <= wall) beside.push(b * X + a);
      }
      for (let j = reach; j < n[1] - reach; j++) for (let h = reach; h < X - reach; h++) {
        const at = j * X + h, far = clear ? -Math.hypot(h - clear.at[0], j - clear.at[1]) : Math.hypot(h - mid[0], j - mid[1]);
        if (far >= near || touch[at] !== place || (clear && -far * step < sizes.apart * width)) continue;
        let hi = -Infinity, lo = Infinity, ends = Infinity, starts = -Infinity;
        const fits = (list: number[], peg: boolean): boolean => {
          for (let q = 0; q < list.length; q++) {
            const o = at + list[q]!, up = top[o]!;
            if (Number.isNaN(up)) return false;
            if (up < ends) ends = up;
            if (bottom[o]! > starts) starts = bottom[o]!;
            if (peg) { hi = Math.max(hi, sheet[o]!); lo = Math.min(lo, sheet[o]!); }
            // It only gets less with each point: too thin already, it is so at the end.
            if ((ends - hi - 0.5) * step - sizes.endGapMm - sizes.behindMm < least || (lo - starts - 0.5) * step < sizes.rootMm / 2) return false;
          }
          return true;
        };
        if (!fits(inside, true) || !fits(beside, false)) continue;
        const deep = Math.min(sizes.mostDeepMm, Math.max(sizes.leastDeepMm, width), (ends - hi - 0.5) * step - sizes.endGapMm - sizes.behindMm), root = Math.min(sizes.rootMm, (lo - starts - 0.5) * step);
        if (deep < least || root < sizes.rootMm / 2) continue;
        near = far;
        best = { at: [h, j], deg, widthMm: width, from: lo - root / step, to: hi + deep / step, deepMm: deep, rootMm: root };
      }
    }
    return best;
  };
  const order = places.map((_, i) => i).sort((a, b) => places[b]!.cells - places[a]!.cells).filter((i, k) => !k || (k < sizes.touches && places[i]!.cells * step ** 2 >= sizes.touchMm2)), first: { peg: PullPeg; place: number }[] = [];
  for (const place of order) for (const width of sizes.widthsMm) {
    const peg = found(width, null, place);
    if (!peg) continue;
    first.push({ peg, place });
    break;
  }
  const [main, ...others] = first.sort((a, b) => b.peg.widthMm - a.peg.widthMm);
  if (!main) return [];
  // Two of the same size far apart: then nothing turns.
  const two = found(main.peg.widthMm, main.peg, main.place);
  return [main.peg, ...(two ? [two] : []), ...others.map((o) => o.peg)];
}
/** A square peg is tried turned by so much, degrees. */
const TURNS = [0, 45, 22.5, 67.5];

/** The seam: the edges of the part's skin, each as its two points. */
export function seamOf({ positions: p, indices: x }: TriMesh, on: Uint8Array): number[] {
  const met = new Map<number, number>(), many = p.length / 3;
  on.forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) { const a = x[3 * t + k]!, b = x[3 * t + (k + 1) % 3]!, key = Math.min(a, b) * many + Math.max(a, b); met.set(key, (met.get(key) ?? 0) + 1); } });
  return [...met].flatMap(([key, times]) => (times === 1 ? [Math.floor(key / many), key % many] : []));
}
/** Points beside the part that its grid has as well, in steps. */
const BESIDE = 6;
/** A grid whose steps are given in mm has no more places than this in the box of the part: its steps grow with a part too large for that. */
const FINE_MOST = 4e7;
/** The part, turned so that the way out is up, on a grid: along every upright line, which skin it goes through. The whole model counts, not only what lies near. `belowMm`: so much of the rest under the part is on it at least, for a peg to stand in. `finest`: no step is wider than this, mm, while the grid stays small enough. */
export function columnsOf({ positions: p, indices: x }: TriMesh, on: Uint8Array, [u, v, w]: [Vec3, Vec3, Vec3], most: number, belowMm: number, whole = false, finest = Infinity): { grid: Columns; from: Vec3 } {
  const q = new Float32Array(p.length), lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (const [k, a] of [u, v, w].entries()) q[i + k] = p[i]! * a[0] + p[i + 1]! * a[1] + p[i + 2]! * a[2];
  on.forEach((yes, t) => { if (yes || whole) for (let i = 0; i < 9; i++) { const k = i % 3, a = q[3 * x[3 * t + Math.floor(i / 3)]! + k]!; lo[k] = Math.min(lo[k]!, a); hi[k] = Math.max(hi[k]!, a); } });
  // A little aside, so that a line hardly ever runs along an edge.
  const size = Math.max(...hi.map((a, k) => a - lo[k]!)), step = Math.max(0.12, Math.min(size / most, Math.max(finest, Math.cbrt(hi.reduce((s, a, k) => s * (a - lo[k]!), 1) / FINE_MOST)))), from = lo.map((a, k) => a - (Math.max(BESIDE, k === 2 ? Math.ceil(belowMm / step) + 1 : 0) + 0.37) * step) as Vec3, n = hi.map((a, k) => Math.ceil((a - from[k]!) / step) + BESIDE + 1) as Vec3, many = n[0] * n[1];
  const lines: number[][] = Array.from({ length: many }, () => []);
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ax = (q[a]! - from[0]) / step, ay = (q[a + 1]! - from[1]) / step, bx = (q[b]! - q[a]!) / step, by = (q[b + 1]! - q[a + 1]!) / step, cx = (q[c]! - q[a]!) / step, cy = (q[c + 1]! - q[a + 1]!) / step, d = bx * cy - by * cx;
    if (!d) continue;
    const i0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))), i1 = Math.min(n[0] - 1, ax + Math.max(0, bx, cx)), j0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy))), j1 = Math.min(n[1] - 1, ay + Math.max(0, by, cy));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const g = ((i - ax) * cy - (j - ay) * cx) / d, h = (bx * (j - ay) - by * (i - ax)) / d;
      // An edge belongs to both its triangles, so that no line slips through between them: what is then met twice is counted once below.
      if (g < -1e-6 || h < -1e-6 || g + h > 1 + 1e-6) continue;
      // Whether the line goes in or out there, and which skin it is, go along in the last digits: the height is kept to a thousandth of a step.
      lines[j * n[0] + i]!.push(Math.round(1000 * ((q[a + 2]! + g * (q[b + 2]! - q[a + 2]!) + h * (q[c + 2]! - q[a + 2]!) - from[2]) / step)) * 4 + (d > 0 ? 2 : 0) + (on[t / 3] ? 1 : 0));
    }
  }
  const solid = new Uint8Array(many * n[2]), skin = new Uint8Array(many * n[2]);
  lines.forEach((l, c) => {
    l.sort((a, b) => a - b);
    const twice = (e: number, i: number): boolean => { for (let o = i - 1; o >= 0 && Math.floor(e / 4) - Math.floor(l[o]! / 4) <= 2; o--) if ((l[o]! & 2) === (e & 2)) return true; return false; };
    const met = l.filter((e, i) => !twice(e, i)), z = met.map((e) => Math.floor(e / 4) / 1000);
    // Inside from where it goes in until it has come out as often.
    met.reduce((deep, e, i) => {
      const now = deep + (e & 2 ? -1 : 1);
      if (now > 0 && i + 1 < met.length) for (let k = Math.max(0, Math.ceil(z[i]!)); k <= z[i + 1]! && k < n[2]; k++) solid[k * many + c] = 1;
      return Math.max(0, now);
    }, 0);
    met.forEach((e, i) => {
      // What lies above the grid stands in the way as well, such as a lock of hair further out than the face it hangs before: it counts at the top.
      const k = Math.min(n[2] - 2, Math.floor(z[i]!)), s = e & 1 ? 1 : 2, o = k * many + c;
      if (k >= 0) skin[o] = (skin[o]! & 3 || s) | (s << 2);
    });
  });
  const rim = new Float32Array(many).fill(NaN), low = new Float32Array(many).fill(Infinity), high = new Float32Array(many).fill(-Infinity), seam = whole ? [] : seamOf({ positions: p, indices: x }, on);
  for (let e = 0; e < seam.length; e += 2) {
    const a = 3 * seam[e]!, b = 3 * seam[e + 1]!, parts = Math.max(1, Math.ceil((2 * Math.hypot(q[b]! - q[a]!, q[b + 1]! - q[a + 1]!)) / step));
    for (let s = 0; s <= parts; s++) {
      const [i, j, h] = [0, 1, 2].map((k) => (q[a + k]! + (s / parts) * (q[b + k]! - q[a + k]!) - from[k]!) / step) as Vec3, c = Math.round(j) * n[0] + Math.round(i);
      low[c] = Math.min(low[c]!, h);
      high[c] = Math.max(high[c]!, h);
    }
  }
  for (let c = 0; c < many; c++) if (high[c]! - low[c]! <= 2) rim[c] = (low[c]! + high[c]!) / 2;
  return { grid: { n, step, solid, skin, rim, peak: high }, from };
}

/** How a part comes straight off: the way, the sheet it is cut along and its pegs, all in mm in the turned model (`frame`: across, across, out). */
export interface PullPlan {
  /** How far a point lies over the flat face, mm, NaN beside it, and how far the seam may go to reach that. */
  flush?: { at: (a: number, b: number, c: number) => number; seamMm: number };
  frame: [Vec3, Vec3, Vec3]; pegs: PullPeg[]; wrongMm2: number;
  /** It has a flat face behind a taper. */
  flat: boolean;
  /** Its joint is a long narrow one. */
  strip: boolean;
  /** The part lies in here, with a little room. */
  box: [Vec3, Vec3];
  /** The sheet is exact to about this, mm. */
  sheetMm: number;
  /** How far a place lies above the sheet, square to it, mm. */
  above(a: number, b: number, c: number): number;
  /** The same near a jump of the sheet, with its edge as the skins have it (`jumpMm`). */
  jump?: PullJump;
  /** Whether a place lies in the model, to half a step of the grid. */
  inside(a: number, b: number, c: number): boolean;
}
/** The plan of one way out, or null when the rest would fall apart. `own`: as `PullSizes` says it; only this last question asks for it, so the same ways serve with and without. */
export type PullWayPlan = (along: boolean, own?: boolean) => PullPlan | null;
/** The ways for a part to come straight off, best first: of those that leave next to as little on the wrong side as any, the one with the widest peg, or with the largest flat face to print on. `seen`: triangles that show, and are no hidden face of a cut before; all when it is not given. `counts`: those that count in full when the ways are weighed, where that is others. */
export function planPulls(mesh: TriMesh, on: Uint8Array, sizes: PullSizes, seen: Uint8Array | null = null, counts: Uint8Array | null = seen): PullWayPlan[] {
  const list: { score: number; make: (swells: boolean) => PullPlan }[] = [], once = <T,>(make: () => T): (() => T) => { let made: T | undefined; return () => (made ??= make()); };
  for (const { way, wrongMm2, cost, areaMm2 } of pullWays(mesh, on, sizes, counts)) {
    const frame = frameOf(way), rough = columnsOf(mesh, on, frame, sizes.cells, sizes.rootMm).grid, told: SheetTold = {}, sheet = sheetOf(rough, sizes, false, told);
    // With a flat face there is no peg on it: then it is worth how much of the joint lies flat, as both parts print lying on that.
    const worth = sizes.flat && told.flat ? sizes.flat.worth * told.flat : sizes.pegWorth * Math.min(1, (pegsOn(rough, sheet, sizes)[0]?.widthMm ?? 0) / sizes.goodPegMm);
    const columns = once(() => columnsOf(mesh, on, frame, sizes.fineCells, sizes.rootMm, false, sizes.squareMm));
    list.push({ score: cost / areaMm2 - worth, make: (swells) => planAlong(mesh, on, frame, wrongMm2, sizes, swells, columns()) });
  }
  // First what leaves the rest in one piece: flat, and else swollen. Then the same ways as they are, for the cut itself to tell.
  const best = list.sort((a, b) => a.score - b.score).slice(0, sizes.tries);
  return best.map((l) => {
    const flat = once(() => l.make(false)), swollen = once(() => l.make(true)), whole = once(() => wholeOf(mesh, on, flat().frame, sizes)), pieces = [flat, swollen].map((plan) => once(() => restOf(mesh, on, whole(), plan(), seen))) as [() => Rest, () => Rest], holds = (rest: Rest, along: boolean, own?: boolean): boolean => !fallsApart(rest, { ...sizes, own }, along);
    return (along, own = sizes.own) => (holds(pieces[0](), along, own) ? flat() : holds(pieces[1](), along, own) ? swollen() : null);
  });
}
/** The whole model on a grid turned so that the way out is up. `joined`: for a point and one of the three ways (0, 1, 2), whether the next point that way is in the model as well with no skin between: two that only touch, such as hair on a back, are not joined. */
interface Whole { n: Vec3; step: number; from: Vec3; solid: Uint8Array; joined: Uint8Array }
function wholeOf(mesh: TriMesh, on: Uint8Array, [u, v, w]: [Vec3, Vec3, Vec3], sizes: PullSizes): Whole {
  // The same grid seen along each of its axes: the points lie at the same places.
  const [up, across, over] = [[u, v, w], [v, w, u], [w, u, v]].map((f) => columnsOf(mesh, on, f as [Vec3, Vec3, Vec3], sizes.wholeCells, 0, true)) as [ReturnType<typeof columnsOf>, ReturnType<typeof columnsOf>, ReturnType<typeof columnsOf>];
  const { grid: { n, step, solid }, from } = up, [X, Y, Z] = n, joined = new Uint8Array(solid.length);
  for (let k = 0, i = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let h = 0; h < X; h++, i++) {
    if (!solid[i]) continue;
    if (h < X - 1 && solid[i + 1] && !across.grid.skin[h * Y * Z + k * Y + j]) joined[i]! |= 1;
    if (j < Y - 1 && solid[i + X] && !over.grid.skin[j * Z * X + h * Z + k]) joined[i]! |= 2;
    if (k < Z - 1 && solid[i + X * Y] && !up.grid.skin[i]) joined[i]! |= 4;
  }
  return { n, step, from, solid, joined };
}
/** What a cut along the sheet would leave of the rest, on a grid: its pieces, and how much of the skin that shows lies on each, asked for only when one may come off. */
interface Rest { step: number; part: number; pieces: { cells: number; faces: number }[]; skin: () => { skinMm2: number; mineMm2: number }[] }
function restOf(mesh: TriMesh, on: Uint8Array, { n, step, from, solid, joined }: Whole, plan: PullPlan, seen: Uint8Array | null): Rest {
  const X = n[0], many = X * n[1], cells = many * n[2], of = new Int32Array(cells), [lo, hi] = plan.box;
  // 1: of the part, 2: of the rest and not looked at yet.
  for (let i = 0; i < cells; i++) {
    if (!solid[i]) continue;
    const a = from[0] + (i % X) * step, b = from[1] + (Math.floor(i / X) % n[1]) * step, c = from[2] + Math.floor(i / many) * step;
    of[i] = a > lo[0] && a < hi[0] && b > lo[1] && b < hi[1] && c < hi[2] && plan.above(a, b, c) > 0 ? 1 : 2;
  }
  const pieces: { cells: number; faces: number }[] = [], stack: number[] = [];
  for (let s = 0; s < cells; s++) {
    if (of[s] !== 2) continue;
    const piece = { cells: 0, faces: 0 }, name = 3 + pieces.length;
    of[s] = name;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      piece.cells++;
      for (const [axis, d] of [1, X, many].entries()) for (const o of [i + d, i - d]) {
        if (o < 0 || o >= cells || !(joined[Math.min(i, o)]! & (1 << axis)) || of[o] === 1) piece.faces++;
        else if (of[o] === 2) { of[o] = name; stack.push(o); }
      }
    }
    pieces.push(piece);
  }
  // Which piece a triangle that shows lies on: the one just under it.
  const skin = (): { skinMm2: number; mineMm2: number }[] => {
    const { positions: p, indices: x } = mesh, on1 = pieces.map(() => ({ skinMm2: 0, mineMm2: 0 }));
    for (let t = 0; t < on.length; t++) {
      if (seen && !seen[t]) continue;
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, e: Vec3 = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], f: Vec3 = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!], m = unit(cross(e, f));
      for (const deep of [0.6, 1.2]) {
        const q = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3 - deep * step * m[k]!) as Vec3, [i, j, k] = plan.frame.map((w, d) => Math.round((dot(q, w) - from[d]!) / step)) as Vec3, name = of[k * many + j * X + i];
        if (!name) continue;
        if (name >= 3) {
          const piece = on1[name - 3]!, mm2 = triangleArea(p, x, t);
          piece.skinMm2 += mm2;
          if (on[t]) piece.mineMm2 += mm2;
        }
        break;
      }
    }
    return on1;
  };
  let known: ReturnType<typeof skin> | undefined;
  return { step, part: of.reduce((m, v) => m + Number(v === 1), 0), pieces, skin: () => (known ??= skin()) };
}
/** Whether a piece of the rest that shows skin would be by itself. `along`: a small one may go with the part. */
function fallsApart({ step, part: ofPart, pieces, skin }: Rest, sizes: PullSizes, along: boolean): boolean {
  const most = pieces.reduce((m, q) => Math.max(m, q.cells), 0), part = along ? ofPart : 0, loose = pieces.map((q, i) => ({ ...q, i })).filter((q) => q.cells < most && q.cells * step ** 3 > sizes.looseMm3 && q.cells > (sizes.own ? Math.max(sizes.ownTakeShare, sizes.join?.share ?? 0) : sizes.takeShare) * part);
  const bad = sizes.own ? loose.filter((q) => q.cells * step ** 3 < sizes.ownMm3) : loose;
  if (!bad.length) return false;
  // Counted in little squares, a slanting face is about half as large again as it is.
  const on1 = skin();
  return bad.some(({ i, faces }) => { const q = on1[i]!; return !(sizes.backShare !== undefined && q.mineMm2 > sizes.backShare * q.skinMm2) && q.skinMm2 > sizes.looseSkin * (2 / 3) * faces * step ** 2; });
}
/** The plan for one way out. `columns`: the part on the grid of that way, when it is there already. */
export function planAlong(mesh: TriMesh, on: Uint8Array, frame: [Vec3, Vec3, Vec3], wrongMm2: number, sizes: PullSizes, swells: boolean, { grid, from }: ReturnType<typeof columnsOf> = columnsOf(mesh, on, frame, sizes.fineCells, sizes.rootMm, false, sizes.squareMm)): PullPlan {
  const told: SheetTold = {}, sheet = sheetOf(grid, sizes, swells, told), { n: [X, Y, Z], step } = grid, jumpMm = told.strip ? sizes.strip!.sharp.jumpMm : sizes.jumpMm;
  const above = (a: number, b: number, c: number): number => {
    const u = Math.max(0, Math.min(X - 1.001, (a - from[0]) / step)), v = Math.max(0, Math.min(Y - 1.001, (b - from[1]) / step)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * X + i;
    const p = sheet[o]!, q = sheet[o + 1]!, r = sheet[o + X]!, z = sheet[o + X + 1]!, du = (1 - t) * (q - p) + t * (z - r), dv = (1 - s) * (r - p) + s * (z - q);
    return (c - from[2] - step * ((1 - t) * ((1 - s) * p + s * q) + t * ((1 - s) * r + s * z))) / Math.sqrt(1 + du * du + dv * dv);
  };
  const inside = (a: number, b: number, c: number): boolean => { const i = Math.round((a - from[0]) / step), j = Math.round((b - from[1]) / step), k = Math.round((c - from[2]) / step); return i >= 0 && j >= 0 && k >= 0 && i < X && j < Y && k < Z && grid.solid[(k * Y + j) * X + i] === 1; };
  const flush = told.planes?.length ? (a: number, b: number, c: number): number => {
    const u = (a - from[0]) / step, v = (b - from[1]) / step, p = told.planes!.find((q) => u > q.from[0] - 2 && v > q.from[1] - 2 && u < q.to[0] + 2 && v < q.to[1] + 2);
    return p ? (c - from[2] - step * (p.at[0] + p.at[1] * u + p.at[2] * v)) / Math.hypot(1, p.at[1], p.at[2]) : NaN;
  } : undefined;
  const mm = (q: PullPeg): PullPeg => ({ ...q, at: [from[0] + q.at[0] * step, from[1] + q.at[1] * step], from: from[2] + q.from * step, to: from[2] + q.to * step });
  // Looked for only when this way is really cut: they take long, and whether the rest falls apart has nothing to do with them.
  let pegs: PullPeg[] | undefined;
  return { frame, wrongMm2, flat: !!told.flat, strip: !!told.strip, above, inside, ...(flush && { flush: { at: flush, seamMm: sizes.flat!.level!.seamMm } }), ...(jumpMm && { jump: jumpOf(mesh, on, frame, grid, from, sheet, told.low!, told.high!, { ...sizes, jumpMm }) }), sheetMm: step, box: [from, [from[0] + X * step, from[1] + Y * step, from[2] + Z * step]], get pegs() { return (pegs ??= told.flat || told.strip ? [] : pegsOn(grid, sheet, sizes).map(mm)); } };
}

