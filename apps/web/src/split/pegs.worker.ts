/** Finishes the parts beside the model's own worker, so that the next cut does not have to wait: first pockets for magnets, then pegs, then rooms inside. Ended when the parts change. */
import * as Comlink from 'comlink';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { eyeDefaults, magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { bestWayUp, builtMeshes, connectParts, eyeParts, flatBackIn, holeMeshes, keptNow, joinMade, slantHangs, hollowPart, loadEngine, magnetChoices, magnetHold, magnetMarks, magnetMeshes, magnetParts, pegMesh, pegParts, rejoin, thinWalls, type EyeAsk, type EyeJoint, type RejoinSizes, type HollowSizes, type JoinMade, type KeptJoints, type LaidWith, type Magnet, type MagnetAsk, type MagnetJoint, type MagnetSizes, type NoPeg, type PegJoint, type PegOptions, type PegOverride, type PegPlace, type WayUp, type PegShape, type PegSizes, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { bracePart, goalParts, leanPart, steadyPart, tiltPart, type GoalLaid, type Goals, type Steady, type Tilted, type ToLay } from './holding';
import { sidesOf } from './cutWays';
import type { Goal } from './goals';
import { giveRoom, whoGives, type Gives, type Pair, type RoomPart, type Rooms } from './rooms';
import type { EyeChoice, MagnetChoice } from './recipe';

function olderOptions(group: NonNullable<ByHand['older']>): NonNullable<PegOptions['older']> {
  return {
    ...(group.layout !== undefined && { layout: group.layout }),
    ...(group.older && { older: olderOptions(group.older) }),
    is: (a, b) => group.pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
  };
}
type Chosen = PegOverride | MagnetChoice | EyeChoice;
const isMagnet = (o: Chosen | undefined): o is MagnetChoice => o?.mode === 'magnet', isEye = (o: Chosen | undefined): o is EyeChoice => o?.mode === 'eye';

type Mesh = TriMesh & { source: Int32Array };
/** What was chosen for the joints of two parts, by their numbers. `roomMm`: round a magnet. */
export type JoinAll = 'peg' | 'pin' | 'taper' | 'filament' | 'dowel';
export interface ByHand { /** The joints from before newer cuts, and how they were laid out (`PegChoice.older`). */ older?: { older?: ByHand['older']; layout?: number; pairs: [number, number][] }; shape?: PegShape; joints: [number, number, Chosen][]; layout?: number; roomMm?: number; all?: JoinAll; /** Where the cuts found room for a peg. */ places?: PegPlace[]; /** The way the second went off the first in the cut that parted them. */ apart?: [number, number, Vec3][]; /** The keys of the parts, which say what hung together in each cut. */ keys?: string[]; /** Two that meet in a flat face with nothing on it, and the way they come apart, where that is known. */ loose?: [number, number, Vec3 | null, number?, Vec3?][]; /** Parts that are locked, and the connectors they keep. */ locked?: (KeptJoints & { part: number })[]; seats?: [number, number][] }
/** A magnet as it sits in its part, and the pen mark on it where that is seen. `joint`: its place among the joints with magnets. */
export interface Disc { joint: number; part: number; shape: TriMesh; mark: TriMesh | null }
/**
 * `holed`: the parts with holes for pegs and pockets, as they look. `parts`: these with the rooms inside. `roomsMm3`: for each part, 0 without a room, null when it failed and the part is still solid.
 * `magnets`: every joint that magnets were chosen for, also where none fit. `pulls`: how hard the magnets of each pull, about, in newton: worked out, not measured.
 */
export interface Finished { holed: Mesh[]; parts: Mesh[]; joints: PegJoint[]; shapes: TriMesh[]; /** Pegs, pins and tapers that are part of `on`, by joint: only to be seen through it. */ built: { joint: number; on: number; shape: TriMesh }[]; /** The holes for pegs, pins and tapers, to be seen in the same way, and each joint in the numbers of its sliders. */ holes: { joint: number; into: number; shape: TriMesh }[]; made: (JoinMade & { /** Leaning, it hangs over where its part is printed. */ props?: true })[]; roomsMm3: (number | null)[]; magnets: MagnetJoint[]; discs: Disc[]; pulls: number[]; /** Where a joint with magnets keeps too little wall round a pocket, in the order of `magnets`; null where it is thick enough. */ walls: ReturnType<typeof thinWalls>; /** The eyes that something was chosen for, also where a ball could not be made. */ eyes: EyeJoint[] }

/** Faces across the room a cut left count as meeting, as they do for pegs (`pegParts`). */
const NEARER_MM = 0.05;
export const magnetSizesFor = ({ gapMm, endGapMm }: PegSizes, roomMm: number = magnetDefaults.roomMm): MagnetSizes => ({ ...magnetDefaults, roomMm, nearMm: Math.max(magnetDefaults.nearMm, gapMm + NEARER_MM, endGapMm + NEARER_MM) });
const chosenIn = <T>(list: readonly (readonly [number, number, T])[]) => (a: number, b: number): T | undefined => list.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2];

/** The same way seen from either part. */
const wayOff = (list: readonly (readonly [number, number, Vec3])[]) => (a: number, b: number): Vec3 | undefined => { const w = chosenIn(list)(a, b); return w && list.some(([x, y]) => x === a && y === b) ? w : w && [-w[0], -w[1], -w[2]]; };

/** The way down of a part as it is laid to print, so that no peg stands on the face it lies on: as `ways` in worker.ts finds it. */
const WAY = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay, stays: splitterDefaults.wayUp };
const api = {
  /** `seated`: the parts that sit in a tapered seat, and take no peg. `hand`: the shape for all, and what was chosen by hand for a joint of two parts. */
  async make(cut: Mesh[], pegs: PegSizes | null, hollow: (HollowSizes | null)[], seats: number[] = [], hand: ByHand = { joints: [] }): Promise<Finished> {
    const engine = await loadEngine(wasmUrl), byHand = chosenIn(hand.joints);
    // Eyes first: what holds the other parts goes round their sockets.
    const eyeAsk = (a: number, b: number): EyeAsk | undefined => { const o = byHand(a, b); return isEye(o) ? { eye: o.eye, ...(o.tight !== undefined && { tight: o.tight }) } : undefined; };
    const { parts: given, eyes } = pegs && hand.joints.some(([, , o]) => isEye(o)) ? eyeParts(engine, cut, eyeDefaults, eyeAsk, hand.locked) : { parts: cut, eyes: [] as EyeJoint[] }, seated = [...new Set([...seats, ...eyes.filter((e) => e.made).map((e) => e.eye)])];
    const kept = pegs && hand.locked?.length ? keptNow(engine, given, pegs, hand.locked) : null;
    const flat = (a: number, b: number) => hand.loose?.find(([i, k]) => (i === a && k === b) || (i === b && k === a));
    const ways = new Map<number, WayUp>(), wayOf = (i: number): WayUp => { let w = ways.get(i); if (!w) ways.set(i, (w = bestWayUp(given[i]!, WAY, 1, Uint8Array.from(given[i]!.source, (s) => Number(s === -1))).best)); return w; };
    const options = { ...(kept && { kept: kept.joints, closed: kept.closed }), down: (i: number) => wayOf(i).down, flat: (i: number) => wayOf(i).contactMm2 >= splitterDefaults.pegs.loose.standsMm2, ...(hand.places && { places: hand.places }), ...(hand.apart && { apart: wayOff(hand.apart) }), ...(hand.keys && { sides: sidesOf(hand.keys) }), ...(hand.shape && { shape: hand.shape }), ...(hand.all && { kind: hand.all }), ...(hand.seats && { seats: [...hand.seats, ...eyes.filter((e) => e.made).map((e): [number, number] => e.parts)] }), ...(hand.layout !== undefined && { layout: hand.layout }), ...(hand.older && { older: olderOptions(hand.older) }), ...(hand.loose?.length && { pulled: (a: number, b: number) => flatBackIn(flat(a, b)?.[3] ?? 24), loose: (a: number, b: number): boolean | Vec3 => { const one = flat(a, b); return one ? one[2] ?? true : false; }, aside: (a: number, b: number) => flat(a, b)?.[4] }), joints: (a: number, b: number): PegOverride | undefined => { const o = byHand(a, b); return isMagnet(o) || isEye(o) ? undefined : o; } };
    const asked = (a: number, b: number): MagnetAsk | undefined => { const o = byHand(a, b); return isMagnet(o) ? o : undefined; };
    // Without magnets just as before there were any.
    const { parts: holed, joints, magnets = [] }: { parts: Mesh[]; joints: PegJoint[]; magnets?: MagnetJoint[] } = !pegs ? { parts: given, joints: [] }
      : hand.joints.some(([, , o]) => isMagnet(o)) || kept?.magnets.length ? connectParts(engine, given, pegs, magnetSizesFor(pegs, hand.roomMm), asked, seated, options, kept?.magnets) : pegParts(engine, given, pegs, seated, options);
    // A ball fills its socket, and is always a joint to choose again.
    for (const e of eyes) if (!joints.some((j) => e.parts.every((k) => j.parts.includes(k)))) joints.push({ parts: e.parts, centre: e.at, areaMm2: 0, pegs: [], why: 'seated' });
    // One part that cannot be made hollow does not stop the others.
    const made = holed.map((p, i) => {
      try {
        return { room: hollow[i] ? hollowPart(engine, p, hollow[i]) : null, failed: false };
      } catch (e) {
        console.warn('A part could not be made hollow:', e);
        return { room: null, failed: true };
      }
    });
    const finished = holed.map((p, i) => made[i]!.room?.mesh ?? p);
    return {
      holed, joints, parts: finished, walls: thinWalls(finished, magnets, magnetDefaults.wallMm, holed), roomsMm3: made.map((m) => (m.failed ? null : m.room?.hollowMm3 ?? 0)),
      shapes: pegs ? joints.flatMap((j) => j.pegs.map((p) => pegMesh(engine, p, pegs))) : [],
      built: pegs ? joints.flatMap((j, joint) => builtMeshes(engine, j, pegs).map((m) => ({ joint, ...m }))) : [],
      holes: pegs ? joints.flatMap((j, joint) => holeMeshes(engine, j, pegs).map((m) => ({ joint, ...m }))) : [], made: pegs ? joints.map((j) => ({ ...joinMade(j, pegs), ...(slantHangs(j, options.down, splitterDefaults.wayUp.overhangDeg) && { props: true as const }) })) : [],
      eyes, magnets, pulls: magnets.map((m) => m.pairs.reduce((sum, { magnet, gapMm }) => sum + magnetHold(magnet, gapMm, magnetDefaults.remanenceT), 0)),
      discs: magnets.flatMap((m, joint) => { const marks = magnetMarks(engine, m, magnetDefaults.mark.share), parts = m.pairs.flatMap((p) => p.pockets.map((q) => q.part)); return magnetMeshes(engine, m).map((shape, i) => ({ joint, part: parts[i]!, shape, mark: marks[i]! })); }),
    };
  },
  /** The body as it was before the cuts that change (`rejoin.ts`), worked out beside the page. */
  async rejoined(whole: Mesh, gaps: { before: Mesh; left: Mesh[] }[], sizes: RejoinSizes): Promise<ReturnType<typeof rejoin>> {
    return rejoin(await loadEngine(wasmUrl), whole, gaps, sizes);
  },
  /** A dome tilted, with its own support (CX-58): `tiltPart`. */
  async tilt(part: Mesh, plain: Mesh | null, usual: Vec3): Promise<{ data: Tilted; mesh: Mesh | null }> {
    return tiltPart(await loadEngine(wasmUrl), part, plain, usual);
  },
  /** A dome standing on its edge with a brace (CX-58): `bracePart`. */
  async brace(part: Mesh, plain: Mesh | null, usual: Vec3): Promise<{ data: Tilted; mesh: Mesh | null }> {
    return bracePart(await loadEngine(wasmUrl), part, plain, usual);
  },
  /** Whether a part stands while it prints, and what holds it when not (CX-51): `steadyPart`. */
  async steady(part: Mesh, plain: Mesh | null, lay: LaidWith['lay'], mayTurn: boolean): Promise<{ data: Steady; mesh: Mesh | null }> {
    return steadyPart(await loadEngine(wasmUrl), part, plain, lay, mayTurn);
  },
  /** How a part, or two that are each other's mirror image, lie to look best, to be simple and to be strong (W-65): `goalParts`. */
  async goals(list: ToLay[], mirror: Vec3 | null, tableMm: number): Promise<{ data: Goals; meshes: Partial<Record<Goal, Mesh>> }[]> {
    return goalParts(await loadEngine(wasmUrl), list, mirror, tableMm);
  },
  /** The support of a part that leans for a purpose: `leanPart`. */
  async lean(part: Mesh, plain: Mesh | null, laid: GoalLaid, tableMm: number): Promise<{ data: GoalLaid; mesh: Mesh } | null> {
    return leanPart(await loadEngine(wasmUrl), part, plain, laid, tableMm);
  },
  /** Which parts give room behind their seams, as they lie: `whoGives`. */
  gives: (parts: RoomPart[], pairs: Pair[]): { gives: Gives[]; lies: number } => whoGives(parts, pairs),
  /** One part with its room. `others`: those it meets, by their place, and `before`: what they were cut from. `joints`: with pegs, of which this part is number `at`. */
  async room(own: RoomPart, to: Gives['to'], others: Record<number, Mesh>, before: Record<string, Mesh>, joints: PegJoint[], at: number, gapMm: number | null, foot?: Gives['foot']): Promise<{ mesh: Mesh; rooms: Rooms }> {
    const engine = await loadEngine(wasmUrl), solids = gapMm === null ? [] : joints.flatMap((j) => builtMeshes(engine, j, { ...splitterDefaults.pegs, gapMm })).filter((b) => b.on === at).map((b) => b.shape);
    return giveRoom(engine, { ...own, ...(solids.length && { solids }) }, to, (i) => others[i]!, (key) => before[key], foot);
  },
  /** How many magnets of each common size fit between the first two parts, measured. */
  fits(parts: [Mesh, Mesh], pegs: PegSizes, roomMm: number): { magnet: Magnet; fit: 0 | 1 | 2 }[] {
    return magnetChoices(parts, 0, 1, magnetSizesFor(pegs, roomMm));
  },
  /** Whether filament fits between these two, and where it does not, whether a taper does. Makes nothing that is kept. */
  async filament(two: [Mesh, Mesh], pegs: PegSizes, hand: Pick<ByHand, 'places' | 'apart'>): Promise<{ why: NoPeg | null; taper: boolean }> {
    const engine = await loadEngine(wasmUrl), given = { ...(hand.places && { places: hand.places }), ...(hand.apart && { apart: wayOff(hand.apart) }) };
    const joint = (mode: 'filament' | 'taper'): PegJoint | undefined => pegParts(engine, two, pegs, [], { ...given, joints: () => ({ mode }) }).joints[0], got = joint('filament');
    return got?.pegs.length ? { why: null, taper: false } : { why: got?.why ?? 'off', taper: !!joint('taper')?.taper };
  },
  /** What each of these joints would get, with the largest common size that fits where the one asked for does not. Makes nothing. */
  async tries(parts: Mesh[], pegs: PegSizes, roomMm: number, asks: [number, number, MagnetAsk][]): Promise<MagnetJoint[]> {
    return magnetParts(await loadEngine(wasmUrl), parts, magnetSizesFor(pegs, roomMm), chosenIn(asks), pegs).joints;
  },
};
export type PegWorkerApi = typeof api;
Comlink.expose(api);
