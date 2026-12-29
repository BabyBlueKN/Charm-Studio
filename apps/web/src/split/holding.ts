/**
 * Supports of our own for a part of a split, made with it: a dome printed tilted (CX-58), and props for one that would fall over (CX-51). Pure, with the engine given,
 * so it is tested without a worker; pegs.worker.ts runs it, as it takes seconds. NOTHING HERE HAS BEEN PRINTED.
 */
import { braceDefaults, goalWayDefaults, leaningDefaults, propDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { goalWays, braceFor, HANGING_CELL_MM as CELL_MM, hanging, hiddenSide, holdLeaning, laid, laidWith, layDown, looksBetter, looksCount, newFaces, restsHidden, shellLook, shellWay, showing, steady, thinnest, turnedTo, turnTo, uprightWay, type Engine, type GoalWay, type LaidWith, type ShellSupport, type Standing, type SteadyWhat, type TriMesh, type Vec3, type WayUp } from '@charm-studio/mesh';
import type { Goal, GoalCost } from './goals';

type Mesh = TriMesh & { source: Int32Array };
type Lay = LaidWith['lay'];
/** The projects are made for this kind of filament, so the numbers are those for it. */
const KIND = splitterDefaults.filaments.type;
const STAND = { ...standDefaults.sizes, ...standDefaults.filaments[KIND] }, PROPS = { ...propDefaults.sizes, ...propDefaults.filaments[KIND] };

/** What a way up does to what shows: skin that lies nearly level, where layer lines are widest, and skin that support comes near, mm2. */
export interface Shows { levelMm2: number; marksMm2: number }
/** A part tilted with its own support, or standing on its edge with a brace, or why it is not worth it. */
export interface Tilted {
  worth: boolean;
  /** It is a dome, so there is something to say when it is not worth it. */
  dome: boolean;
  /** In the words of the engine, for "Details". */
  words: string;
  /** Beside the way it lies otherwise. */
  shows: Shows;
  usual: Shows;
  /** The rest is there only when it is worth it. `down`: what points to the plate; `lay`: where it lies with its support. */
  down?: Vec3;
  lay?: Lay;
  /** The support, in the part's own place. */
  support?: TriMesh;
  grams?: number;
  /** Hidden faces it touches, and skin that lies on the plate itself, mm2. */
  hiddenMm2?: number;
  plateMm2?: number;
  /** Some places are not held by it: the support of the slicer stays on. */
  slicerToo?: boolean;
  wobbly?: boolean;
  /** Of a brace: the lowest edge hangs and comes out a little rough; and pins that sag because it does not reach them. */
  roughEdge?: boolean;
  looseSpots?: number;
}

/** Whether a part stands while it prints as it lies, and what keeps it from falling over. */
export interface Steady {
  /** Nothing to do, another side, a brim, props (perhaps with a brim), or nothing that was tried helps. 'own': it leans on a support of ours that carries it. */
  what: SteadyWhat | 'own';
  /** Of 'own': it is only known that it can be made: `leanPart` makes it once the way is chosen. */
  rough?: true;
  /** Of 'own': it is held by the underside the figure stands on as well, as its hidden faces are not enough. */
  under?: true;
  /** As it lies now: whether it stands, and from what height on it does not. */
  now: Pick<Standing, 'verdict' | 'why' | 'atMm'>;
  /** The rest only when something is to be done. `down`: what points to the plate; `lay`: where it lies, with its props; `way`: the support it needs then. */
  down?: Vec3;
  lay?: Lay;
  way?: WayUp;
  /** The props, in the part's own place: how many, how many of them mark what shows, and their filament. */
  support?: TriMesh;
  props: number;
  seen: number;
  grams: number;
  brimMm: number;
}
const WAY = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay, stays: splitterDefaults.wayUp };
/** `lay`: how it lies. `mayTurn`: it may be laid on another side; not when the person left it as it stands. */
export function steadyPart(engine: Engine, part: Mesh, plain: Mesh | null, lay: Lay, mayTurn: boolean): { data: Steady; mesh: Mesh | null } {
  const lies: Mesh = { ...part, positions: laid(part.positions, lay) }, r = steady(engine, lies, STAND, WAY, mayTurn ? propDefaults.way : { ...propDefaults.way, tries: 0 }, PROPS, plain && newFaces(part, plain), mayTurn ? undefined : 0);
  const { verdict, why, atMm } = r.now.stands, props = r.made?.props ?? [], data: Steady = { what: r.what, now: { verdict, why, atMm }, props: props.length, seen: props.filter((p) => !p.hidden).length, grams: r.made?.grams ?? 0, brimMm: r.made?.brimMm ?? 0 };
  if (r.what === 'nothing' || r.what === 'none') return { data, mesh: null };
  const more = turnTo(r.down), turn = more.map((row) => [0, 1, 2].map((k) => row.reduce((sum, v, j) => sum + v * lay.turn[j]![k]!, 0))) as [Vec3, Vec3, Vec3], down = turn[2].map((v) => -v) as Vec3;
  if (!props.length) return { data: { ...data, down, way: r.way, lay: r.down[2] < -0.999999 ? lay : layDown(part.positions, down) }, mesh: null };
  const at = [0, 1].map((k) => more[k]!.reduce((sum, v, j) => sum + v * lay.move[j]!, 0)) as [number, number], w = laidWith(part, turn, at, r.made!.mesh, props.map((p) => p.mesh));
  return { data: { ...data, down, way: r.way, lay: w.lay, support: w.added }, mesh: r.made!.mesh };
}

/** `plain`: the part as it was cut, when it was finished since. `usual`: what points down when it is not tilted. */
export function tiltPart(engine: Engine, part: Mesh, plain: Mesh | null, usual: Vec3): { data: Tilted; mesh: Mesh | null } {
  const r = shellWay(engine, part, STAND, shellWayDefaults, PROPS, plain && newFaces(part, plain)), { made, tilted } = r, none: Shows = { levelMm2: 0, marksMm2: 0 };
  if (!r.worth || !made || !tilted) return { data: { worth: false, dome: !!r.open && !!tilted, words: r.words, shows: none, usual: none }, mesh: null };
  const { lay, added } = laidWith(part, turnTo(tilted.down), [0, 0], made.mesh, [made.support]), now = shellLook(part, usual, shellWayDefaults, PROPS.layerMm);
  return {
    data: {
      worth: true, dome: true, words: r.words, shows: { levelMm2: tilted.flatMm2, marksMm2: made.marks.finishedMm2 }, usual: { levelMm2: now.flatMm2, marksMm2: now.skinMm2 },
      down: tilted.down, lay, support: added, grams: made.grams, hiddenMm2: made.marks.hiddenMm2, plateMm2: made.marks.plateMm2,
      slicerToo: made.leftMm2 > shellWayDefaults.patchMm2, wobbly: made.stands.verdict !== 'stands',
    },
    mesh: made.mesh,
  };
}

/** As `tiltPart`, for the way a dome stands on its edge and carries itself, with a brace to keep it steady. */
export function bracePart(engine: Engine, part: Mesh, plain: Mesh | null, usual: Vec3): { data: Tilted; mesh: Mesh | null } {
  const r = uprightWay(engine, part, STAND, shellWayDefaults, braceDefaults, PROPS, plain && newFaces(part, plain)), { made, look } = r, none: Shows = { levelMm2: 0, marksMm2: 0 };
  if (!r.worth || !made || !look) return { data: { worth: false, dome: r.tried.length > 0, words: r.words, shows: none, usual: none }, mesh: null };
  const { lay, added } = laidWith(part, turnTo(look.down), [0, 0], made.mesh, [made.support]), now = shellLook(part, usual, shellWayDefaults, PROPS.layerMm);
  return {
    data: {
      worth: true, dome: true, words: r.words, shows: { levelMm2: look.flatMm2, marksMm2: made.marks.finishedMm2 }, usual: { levelMm2: now.flatMm2, marksMm2: now.skinMm2 },
      down: look.down, lay, support: added, grams: made.grams, hiddenMm2: made.marks.hiddenMm2, plateMm2: made.marks.plateMm2,
      slicerToo: !r.carriesItself, wobbly: made.stands.verdict !== 'stands', roughEdge: look.fails.low > 0, looseSpots: made.unreached.length,
    },
    mesh: made.mesh,
  };
}

/** A part laid for a purpose, and what keeps it from falling over then. `lies`: how, without that. */
export type GoalLaid = Steady & { lies: { down: Vec3; lay: Lay; /** The support it needs. */ way: WayUp }; cost: GoalCost };
/** `null` for a purpose: the usual way is the best for it too. The costs of that one, and of the part left as it stands. */
export interface Goals { laid: Record<Goal, GoalLaid | null>; /** The same without anything of ours under a part: it stands by itself, or with a brim. */ bare: Record<Goal, GoalLaid | null>; usual: GoalCost; stands: GoalCost; /** It has a narrow place, so there is something to win by layers along it. */ thin: boolean;
  /** Nothing holds it the usual way: it may fall over while it prints. */
  loose: boolean;
  /** To look best it gets its brace or its tilt, which gains more than any other way; and so does its mirror image. */
  dome: boolean; }

const costOf = (w: GoalWay, grams: number): GoalCost => ({ grams, marksMm2: w.marksMm2, underMm2: w.underMm2, stepsMm2: w.stepsMm2, heightMm: w.heightMm });
/** What spoils the look: skin with wide layer lines, and with marks, which count for more, mm2. */
const spoils = (c: GoalCost): number => goalWayDefaults.markTimes * c.marksMm2 + c.stepsMm2;
/** One part to be laid. `usual`: as it lies otherwise, before what holds it. `now`: whether it stands then, when that is known already. `dome`: what its brace or tilt would cost, when that is worth it: a support for leaning has to look better than that. */
export interface ToLay { part: Mesh; plain: Mesh | null; usual: { down: Vec3; lay: Lay }; now?: Pick<Steady, 'what' | 'down' | 'grams'> | null; dome?: GoalCost | null }

/** A part with a side down that was chosen for it: where it lies, the support that needs, and its cost. */
export interface FreeLaid { down: Vec3; lay: Lay; way: WayUp; cost: GoalCost }
export function freePart(part: Mesh, down: Vec3, tableMm: number): FreeLaid {
  const w = goalWays(part, showing(part, tableMm, goalWayDefaults), down, WAY, STAND, goalWayDefaults).usual;
  return { down, lay: layDown(part.positions, down), way: w, cost: costOf(w, w.grams) };
}

type Made = Pick<ShellSupport, 'mesh' | 'support' | 'grams' | 'stands'>;
export const lean = (engine: Engine, { part, plain }: Pick<ToLay, 'part' | 'plain'>, shows: Uint8Array, down: Vec3, rough: boolean): { made: Made; under: boolean } | null => {
  const laid = { ...part, positions: turnedTo(part, down).positions }, keep = plain && newFaces(part, plain);
  // By faces that are hidden when the parts are together; where those are not enough also by the underside the figure stands on.
  for (const under of [false, true]) {
    const by = under ? Uint8Array.from(shows, (v) => Number(v === 1)) : Uint8Array.from(part.source, (v) => Number(v === -1));
    if (under && by.every((v, t) => v === Number(part.source[t] === -1))) break;
    const made = holdLeaning(engine, laid, by, keep, STAND, shellWayDefaults, PROPS, leaningDefaults, rough);
    // What it leaves in the air the slicer would have to hold: then it is not worth having.
    if (made && made.leftMm2 <= leaningDefaults.leftMm2) return { made, under };
  }
  // Its hidden faces are too steep for necks from below: a brace beside them, when all else carries itself.
  const out = hiddenSide(laid), hangs = out && hanging(laid, Uint8Array.from(part.source, (v) => Number(v === -1)), braceDefaults.failDeg, braceDefaults.wideMm).filter((q) => q.z > braceDefaults.lowMm).length * CELL_MM ** 2;
  const made = out && hangs! <= braceDefaults.leftMm2 ? braceFor(engine, laid, out, keep, STAND, shellWayDefaults, braceDefaults, PROPS, true) : null;
  return made && { made, under: false };
};
/** The support of a part that leans, exactly, and the part with it: null when it cannot be made after all. `tableMm`: as for `goalParts`. */
export function leanPart(engine: Engine, part: Mesh, plain: Mesh | null, laid: GoalLaid, tableMm: number): { data: GoalLaid; mesh: Mesh } | null {
  const { down } = laid.lies, got = lean(engine, { part, plain }, showing(part, tableMm, goalWayDefaults), down, false);
  if (!got) return null;
  const { lay, added } = laidWith(part, turnTo(down), [0, 0], got.made.mesh, [got.made.support]), { rough: _, under: __, ...rest } = laid, { grams } = got.made;
  return { data: { ...rest, ...(got.under && { under: true as const }), down, lay, support: added, grams, cost: { ...laid.cost, grams } }, mesh: got.made.mesh };
}

/** The two sides a part lies flat on, across the way it is thinnest: the one with less finished skin on it first. */
export function lyingFlat({ positions: p, indices: x, source }: Mesh): Vec3[] {
  const mid = [0, 0, 0], sums = [0, 0, 0, 0, 0, 0], cells: { at: Vec3; area: number }[] = [];
  let all = 0;
  const hidden: Vec3 = [0, 0, 0];
  for (let t = 0; t < source.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)) as [Vec3, Vec3, Vec3], u = b.map((v, i) => v - a[i]!), w = c.map((v, i) => v - a[i]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], area = Math.hypot(...n) / 2, at = a.map((v, i) => (v + b[i]! + c[i]!) / 3) as Vec3;
    cells.push({ at, area });
    all += area;
    for (let i = 0; i < 3; i++) { mid[i]! += area * at[i]!; if (source[t] === -1) hidden[i]! += n[i]! / 2; }
  }
  for (const { at, area } of cells) {
    const [i, j, k] = at.map((v, q) => v - mid[q]! / all) as Vec3;
    [i * i, i * j, i * k, j * j, j * k, k * k].forEach((v, q) => { sums[q]! += (area * v) / all; });
  }
  const way = thinnest(sums), s = way.reduce((n, v, i) => n + v * hidden[i]!, 0) < 0 ? -1 : 1;
  return [way.map((v) => s * v) as Vec3, way.map((v) => -s * v) as Vec3];
}
/**
 * How a part lies for each purpose, or two parts that are each other's mirror image (`mirror`: across what), such as two eyes: these get the same, mirrored. `tableMm`: the
 * lowest place of the whole figure. A support of our own is only tried here (`rough`).
 */
export function goalParts(engine: Engine, list: readonly ToLay[], mirror: Vec3 | null, tableMm: number): { data: Goals; meshes: Partial<Record<Goal, Mesh>> }[] {
  const S = goalWayDefaults, over = (d: Vec3, i: number): Vec3 => (i && mirror ? (d.map((v, k) => v - 2 * d.reduce((sum, q, j) => sum + q * mirror[j]!, 0) * mirror[k]!) as Vec3) : d);
  const parts = list.map((p) => {
    // The usual way may already be turned so that the part does not fall over: then that is what the others are compared with.
    const now = p.now ?? steadyPart(engine, p.part, p.plain, p.usual.lay, true).data, shows = showing(p.part, tableMm, S), ways = goalWays(p.part, shows, now.down ?? p.usual.down, WAY, STAND, S);
    return { ...p, now, shows, ways, meshes: {} as Partial<Record<Goal, Mesh>>, held: new Map<string, { laid: GoalLaid; mesh: Mesh | null } | null>(), stood: new Map<string, { laid: GoalLaid; mesh: Mesh | null } | null>() };
  });
  type Part = (typeof parts)[number];
  /** Support of ours: nothing else, before all else, when nothing else holds it, or not at all. */
  type Own = 'only' | 'first' | 'last' | 'never';
  /** Laid with this side down and held: by itself, by a support of ours, by a brim or props; null when nothing holds it. */
  const hold = (p: Part, w: GoalWay, own: Own): { laid: GoalLaid; mesh: Mesh | null } | null => {
    const name = `${w.down.map((v) => v.toFixed(5)).join()} ${own}`, known = p.held.get(name);
    if (known !== undefined) return known;
    const lay = layDown(p.part.positions, w.down), lies = { down: w.down, lay, way: w };
    const ours = (): { laid: GoalLaid; mesh: null } | null => {
      const got = lean(engine, p, p.shows, w.down, true);
      if (!got) return null;
      const { grams, stands: { verdict, why, atMm } } = got.made;
      return { laid: { what: 'own', rough: true, ...(got.under && { under: true as const }), now: { verdict, why, atMm }, props: 0, seen: 0, grams, brimMm: 0, lies, cost: costOf(w, grams) }, mesh: null };
    };
    const others = (): { laid: GoalLaid; mesh: Mesh | null } | null => {
      const name = w.down.map((v) => v.toFixed(5)).join(), known = p.stood.get(name);
      if (known !== undefined) return known;
      const { data, mesh } = steadyPart(engine, p.part, p.plain, lay, false);
      const out = data.what === 'none' ? null : { laid: { ...data, lies, cost: costOf(w, w.grams + data.grams) }, mesh };
      p.stood.set(name, out);
      return out;
    };
    const alone = (): { laid: GoalLaid; mesh: Mesh | null } | null => { const h = others(); return h?.laid.what === 'prop' ? null : h; };
    const out = own === 'never' ? alone() : own === 'only' ? ours() : own === 'first' ? ours() ?? others() : others() ?? ours();
    p.held.set(name, out);
    return out;
  };
  type Held = NonNullable<ReturnType<typeof hold>>;
  const all = (down: Vec3, own: (p: Part, w: GoalWay) => Own, fine: (w: GoalWay, i: number) => boolean = () => true): Held[] | null => {
    const out: Held[] = [], ways = parts.map((p, i) => p.ways.rate(over(down, i)));
    if (!ways.every(fine)) return null;
    for (const [i, p] of parts.entries()) { const h = hold(p, ways[i]!, own(p, ways[i]!)); if (!h) return null; out.push(h); }
    return out;
  };
  const usual = parts.map((p) => p.ways.usual), total = (h: readonly Held[]): number => h.reduce((n, { laid }) => n + looksCount({ looksMm2: (laid.lies.way as GoalWay).looksMm2, grams: laid.cost.grams }, S), 0);
  /** Ways for a pair: those of the first, and of the second as the first would have them, best for both together first. */
  const both = (of: (p: Part) => readonly GoalWay[], count: (w: GoalWay) => number, most: number): Vec3[] => {
    const downs = parts.flatMap((p, i) => of(p).map((w) => over(w.down, i)));
    return (parts.length === 1 ? downs : downs.map((d) => ({ d, n: parts.reduce((sum, p, i) => sum + count(p.ways.rate(over(d, i))), 0) })).sort((a, b) => a.n - b.n).map(({ d }) => d)).slice(0, most);
  };
  const listed = (goal: Goal) => (p: Part): readonly GoalWay[] => p.ways[goal].slice(0, -1), first = (downs: readonly Vec3[], ...how: [Parameters<typeof all>[1]]): Held[] | null => { for (const d of downs) { const h = all(d, ...how); if (h) return h; } return null; };
  /* Best looking: by itself, or leaning on a support of ours when that is clearly better, whichever looks best. */
  let looks = first(both(listed('looks'), (w) => looksCount(w, S), 4), () => 'last');
  const better = (than: (p: Part, i: number) => GoalCost): boolean => parts.every((p, i) => p.dome && spoils(p.dome) <= spoils(than(p, i)) - S.domeMm2);
  const domes = better((p) => p.ways.usual) ? parts.reduce((n, { dome }) => n + spoils(dome!) + S.mmMm2 * dome!.heightMm + S.gramMm2 * dome!.grams, 0) : Infinity;
  {
    let tries = 0;
    for (const d of both((p) => p.ways.leans, (w) => w.looksMm2, 3 * S.leans)) {
      const ways = parts.map((p, i) => p.ways.rate(over(d, i)));
      // Sorted by what they spoil without support: from here on none can be much better than what was found, and each try takes seconds for a large part.
      if (tries >= S.leans || ways.reduce((n, w) => n + w.looksMm2, 0) >= Math.min(domes, looks ? S.leanEnough * total(looks) : Infinity)) break;
      if (!looksBetter(ways, usual, S, 0) || !parts.every((p, i) => restsHidden(p.part, p.shows, ways[i]!.down, STAND.firstLayerMm))) continue;
      tries++;
      const h = all(d, () => 'only');
      if (h && looksBetter(ways, usual, S, h.reduce((n, { laid }) => n + laid.grams, 0)) && (!looks || total(h) < total(looks))) looks = h;
    }
  }
  /* For the others nothing is taken that nothing holds. What nothing holds the usual way is held by a support of ours, that way or lying flat, as a ring does, or laid as for Simple. */
  const loose = parts.some((p) => p.now.what === 'none'), here = (): Held[] | null => (loose ? all(usual[0]!.down, () => 'only') ?? first(lyingFlat(parts[0]!.part), () => 'only') : null);
  const simple = first(both(listed('simple'), (w) => w.grams, 4), () => 'last') ?? here();
  const strong = first(both(listed('strong'), (w) => w.costMm3, 4), () => 'first') ?? here();
  const laid: Record<Goal, Held[] | null> = { looks: looks ?? (loose ? simple : null), simple, strong: strong ?? (loose ? simple : null) };
  const bare: Record<Goal, Held[] | null> = {
    looks: first(both(listed('looks'), (w) => looksCount(w, S), 4), () => 'never'), simple: first(both(listed('simple'), (w) => w.grams, 4), () => 'never'), strong: first(both(listed('strong'), (w) => w.costMm3, 4), () => 'never'),
  };
  const dome = looks?.[0]!.laid.what !== 'own' && better((p, i) => looks?.[i]!.laid.cost ?? p.ways.usual);
  return parts.map((p, i) => {
    const meshes: Partial<Record<Goal, Mesh>> = {};
    for (const goal of ['looks', 'simple', 'strong'] as const) { const m = laid[goal]?.[i]!.mesh; if (m) meshes[goal] = m; }
    const as = p.ways.usual;
    return { data: { laid: { looks: laid.looks?.[i]!.laid ?? null, simple: laid.simple?.[i]!.laid ?? null, strong: laid.strong?.[i]!.laid ?? null }, bare: { looks: bare.looks?.[i]!.laid ?? null, simple: bare.simple?.[i]!.laid ?? null, strong: bare.strong?.[i]!.laid ?? null }, usual: costOf(as, as.grams + (p.now.grams ?? 0)), stands: ((w) => costOf(w, w.grams))(p.ways.rate([0, 0, -1])), thin: p.ways.weak.length > 0, loose: p.now.what === 'none', dome }, meshes };
  });
}
