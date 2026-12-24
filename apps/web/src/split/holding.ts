/**
 * Supports of our own for a part of a split, made with it: a dome printed tilted (CX-58), and props for one that would fall over (CX-51). Pure, with the engine given,
 * so it is tested without a worker; pegs.worker.ts runs it, as it takes seconds. NOTHING HERE HAS BEEN PRINTED.
 */
import { braceDefaults, goalWayDefaults, propDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { goalWays, laid, laidWith, layDown, newFaces, shellLook, shellWay, showing, steady, turnTo, uprightWay, type Engine, type GoalWay, type LaidWith, type Standing, type SteadyWhat, type TriMesh, type Vec3, type WayUp } from '@charm-studio/mesh';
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
  /** Nothing to do, another side, a brim, props (perhaps with a brim), or nothing that was tried helps. */
  what: SteadyWhat;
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
export interface Goals { laid: Record<Goal, GoalLaid | null>; usual: GoalCost; stands: GoalCost; /** It has a narrow place, so there is something to win by layers along it. */ thin: boolean;
  /** Nothing holds it the usual way: it may fall over while it prints. */
  loose: boolean; }

const costOf = (w: GoalWay, props: number): GoalCost => ({ grams: w.grams + props, marksMm2: w.marksMm2, underMm2: w.underMm2, stepsMm2: w.stepsMm2, heightMm: w.heightMm });
/** How a part lies for each purpose. `usual`: as it lies otherwise, before what holds it; `tableMm`: the lowest place of the whole figure. */
export function goalPart(engine: Engine, part: Mesh, plain: Mesh | null, usual: { down: Vec3; lay: Lay }, tableMm: number): { data: Goals; meshes: Partial<Record<Goal, Mesh>> } {
  // The usual way may already be turned so that the part does not fall over: then that is what the others are compared with.
  const now = steadyPart(engine, part, plain, usual.lay, true).data, down = now.down ?? usual.down;
  const ways = goalWays(part, showing(part, tableMm, goalWayDefaults), down, WAY, STAND, goalWayDefaults), tried = new Map<Vec3, { data: Steady; mesh: Mesh | null; lay: Lay }>(), meshes: Partial<Record<Goal, Mesh>> = {};
  const held = (d: Vec3): { data: Steady; mesh: Mesh | null; lay: Lay } => {
    const known = tried.get(d) ?? ((lay: Lay) => ({ ...steadyPart(engine, part, plain, lay, false), lay }))(layDown(part.positions, d));
    tried.set(d, known);
    return known;
  };
  const one = (goal: Goal): GoalLaid | null => {
    const list = ways[goal].slice(0, -1).slice(0, 4);
    // Lying flat for strength it rests on support all along, so it may do without ours. For the others nothing is taken that nothing holds.
    const w = list.find((o) => held(o.down).data.what !== 'none') ?? (goal === 'strong' ? list[0] : undefined);
    if (!w) return null;
    const { data, mesh, lay } = held(w.down);
    if (mesh) meshes[goal] = mesh;
    return { ...data, lies: { down: w.down, lay, way: w }, cost: costOf(w, data.grams) };
  };
  // What nothing holds the usual way is laid as for Simple for the other two as well.
  const simple = one('simple'), other = (goal: Goal): GoalLaid | null => one(goal) ?? (now.what === 'none' && simple ? again(goal, simple) : null), again = (goal: Goal, laid: GoalLaid): GoalLaid => { if (meshes.simple) meshes[goal] = meshes.simple; return laid; };
  return { data: { laid: { looks: other('looks'), simple, strong: ways.usual.along > 1 - goalWayDefaults.strongNear && ways.weak.length ? one('strong') : other('strong') }, usual: costOf(ways.usual, now.grams), stands: costOf(ways.rate([0, 0, -1]), 0), thin: ways.weak.length > 0, loose: now.what === 'none' }, meshes };
}
