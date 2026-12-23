/**
 * Supports of our own for a part of a split, made with it: a dome printed tilted (CX-58). Pure, with the engine given,
 * so it is tested without a worker; pegs.worker.ts runs it, as it takes seconds. NOTHING HERE HAS BEEN PRINTED.
 */
import { propDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { laidWith, newFaces, shellLook, shellWay, turnTo, type Engine, type LaidWith, type TriMesh, type Vec3 } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
type Lay = LaidWith['lay'];
/** The projects are made for this kind of filament, so the numbers are those for it. */
const KIND = splitterDefaults.filaments.type;
const STAND = { ...standDefaults.sizes, ...standDefaults.filaments[KIND] }, PROPS = { ...propDefaults.sizes, ...propDefaults.filaments[KIND] };

/** What a way up does to what shows: skin that lies nearly level, where layer lines are widest, and skin that support comes near, mm2. */
export interface Shows { levelMm2: number; marksMm2: number }
/** A part tilted, with its own support, or why it is not worth it. */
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
