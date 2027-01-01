/**
 * After an object was split off: what was hidden is filled, the parts mate again, and each object gets a connector that it can also stand
 * on while it is printed.
 *
 * The rest is made whole where the object sat, as far as that stays inside the model as it was: so nothing that could be seen changes.
 * The object then gives up exactly what the rest gained, and the two rebuild the model without a gap. A connector is a piece of the rest,
 * straight behind the face where they meet, that goes over to the object; the rest keeps a hole for it that is wider by the gap.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import type { Local, Own } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import type { ObjectPart } from './object';
import type { PegPlace } from './pegs';
import { lumpsGained, type GainSizes } from './gained';
import { findScars, repairPart } from './repair';
import { Pairs } from './pairs';
import { connect, edges, placesOf, pointsAt, triangleArea, volume, volumes, weld } from './topology';
import { toTriangle, TriTree } from './tree';
import { MeshError, painted, type TriMesh, type Vec3 } from './types';
import { wayOf } from './wayUp';

export type ConnectorKind = 'auto' | 'plug' | 'bars' | 'peg' | 'none';
export interface CleanSizes {
  /** Make the rest whole where an object sat, and take that from the object. */
  fill: boolean;
  /** What the rest gains there is worked out from the skin round it alone (`gained.ts`), where that is shown to do. Missing: from the whole model, as splits kept before cleanup 33 were made. */
  patch?: GainSizes;
  kind: ConnectorKind;
  /** Room between a connector and its hole, on each side and at its end, mm. */
  gapMm: number;
  /** Room between the end of a connector and the bottom of its hole, mm: the hole is always deeper than the connector is long, so that
   * the seam closes before the connector touches bottom, however the print comes out. Never less than `gapMm`. */
  endGapMm: number;
  /** The strip beside a cut face that is made new with it (`repairPart`), mm. */
  aroundMm: number;
  /** Widths of a square peg to choose from, the widest that fits first, mm. */
  widthsMm: readonly number[];
  /** A surface leaning over more than this needs support (`wayOf`). */
  overhangDeg: number;
  /** The support that is told (`supportMm3`) counts what leans over more than this, as the slicer does; `overhangDeg` without it. It decides nothing. */
  countDeg?: number;
  /** This much around the edge of a face stays as it is, so that the seam outside is tight, mm. */
  ledgeMm: number;
  /** Material that stays behind a connector and its slant, mm. */
  behindMm: number;
  /**
   * The length of a connector: short, because every wall of it and of its hole is filament that printing in one piece would not need. It
   * only has to place the part and to carry it on the plate; glue holds it. A peg is as long as it is wide, up to `mostDeepMm`. Mm.
   */
  deepMm: number;
  mostDeepMm: number;
  /** The shallowest connector that still holds, mm. */
  leastDeepMm: number;
  /** How much narrower a connector is tried when the widest has no room, mm. */
  insetsMm: readonly number[];
  /**
   * A flat seat: an object that lies in the surface like a skin (one that the rest, made whole, would take most of), and so meets the
   * rest in a curved face, gets a flat one instead. The rest gives it what lies under it down to a plane, and takes what of it lay below that
   * plane. What can be seen of both stays as it is. Missing or false: the parts meet as they were cut.
   */
  seat?: boolean;
  /** How thick a seat leaves the object at its thinnest edge, and the wall that the rest keeps beside a seat, mm. Missing: no seat. */
  seatMm?: number;
  /**
   * How parts are kept closed solids beside a seam, by number (`CLEANUP`). 1: as it was before 2026-12-20, for a split that was kept
   * then, so that it is made again exactly as it was; 2: as it was before the flat seat. Missing: the newest.
   */
  cleanup?: number;
}
/**
 * The newest way parts are kept closed beside a seam, kept with a split so that it is made again the same. 2 (2026-12-20): an object
 * that keeps a film of skin is cut clear of the rest made whole, triangles without size along a seam are taken out, and the rest around
 * a connector's hole has to stay closed. 1: none of these. 3 (2026-12-21, with the flat seat): a connector has to be on its part, a
 * part has to come out past everything of the rest in its way, however thin, not only where it was tried step by step, and the holes
 * are taken out of the rest one after another. A split with a flat seat is always made this way.
 */
export const CLEANUP = 37;
/**
 * Cleanup 19 (2026-12-27): room behind the seam of a joint, so that the seam that is seen closes first (`jointRoom.ts`), and pegs with a
 * bevelled tip where a part comes straight off. Nothing in this file changes with it; the app does it.
 */
export const ROOM_CLEANUP = 19;
export const roomsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= ROOM_CLEANUP;
/**
 * Cleanup 23 (2026-12-28): the first layer of a part that is printed on a hidden flat face of a joint is set back, as it comes out wider than
 * drawn (`firstLayer.ts`). Made by the app too. 20 to 22 are not used here.
 */
export const PLATE_CLEANUP = 23;
export const platesIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= PLATE_CLEANUP;
/**
 * Cleanup 24 (2026-12-28): behind the seam of a part that comes straight off a taper goes in from the very edge, and then the face is flat, in
 * place of a film that follows the seam (`flat` in `pull.ts`). Nothing in this file changes with it; the app asks for it.
 */
export const flatJointIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 24;
/**
 * Cleanup 30 (2026-12-29): the seam of a whole part taken off by hand is made even once more after the cut, on every part (`trueSeams` in
 * `smoothSeam.ts`). Nothing in this file changes with it; the app does it. 26 to 29 are other work.
 */
export const SEAM_CLEANUP = 30;
export const seamsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= SEAM_CLEANUP;
/**
 * Cleanup 4 (2026-12-21, Split it for me): Automatic cuts what lies in the surface, such as an eye, as an inlay with a tapered back, and
 * pegs are laid out as from peg layout 2. Nothing here changes with it; what the app does from it is told by this, so that a split
 * kept before is made again as it was.
 */
export const inlaysIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 4;
/**
 * Cleanup 5 (2026-12-21, CX-41): a limb cut along a line where it goes in can take its root with it as a foot (`cutAlongLoop`, `foot`:
 * the root of a tail that runs on under the rim of a shell). Nothing here changes with it. A cut kept with a foot is marked with this
 * number, so that a version from before, which would leave the foot out without a word and make other parts, refuses it; a cut kept
 * before has no foot and is made again as it was.
 */
export const footsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 5;
/** Cleanup 6 (2026-12-22, CX-43): an inlay narrows to a rounded plug behind it (`PlugSizes`), where there is room. One kept before has its slanted edge. */
export const plugsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 6;
/**
 * Cleanup 8 (2026-12-22): a part that finds no room for a connector as large as its face, or in the middle of it, gets a square peg, or
 * two when it is long, where the rest does lie behind it: a sole, which has the leg behind its heel and nothing behind its claws, or a
 * curved strip under a tail. If then only a splinter of it holds it in the rest, it gives that up (`freedFrom`). One kept before has
 * no connector there. The app also has an inlay looked over from it for skin that is not its own (`InlaySizes.mostAstray`), and cuts
 * one that cannot come out the way it faces along a way that it can (`cutInlayAlong`). (7 is not used here: it is the number of a cut
 * along drawn dots in the app.)
 */
export const placedIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 8;
/** Cleanup 9 (2026-12-22): a claw in front of a foot has a flat underside, on which it prints (`cutStanding`, `seat`). One kept before narrows from below as well. */
export const levelIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 9;
/** Cleanup 11 (2026-12-23): the claws of a foot come off together, as one piece joined by a strip under the foot (`cutRow`). A claw by itself is cut as with cleanup 9. (10 is not used here: another change took that number.) */
export const rowsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 11;
/**
 * Cleanup 12 (2026-12-23): the edge of what is chosen is made one even line and the surface divided on it before the cut (`evenSeam`), the
 * colour beside the seam is put right after it (`ownColours`), a belly gets the tapered seat of an eye (`cutLargeSeat`), and an area can
 * end at a plane where its colour goes on. Nothing in this file changes with it; the app does it.
 */
export const evenIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 12;
/**
 * Cleanup 13 (2026-12-23): the last small faults along a seam. A large tapered seat is cut exactly to the corners of its edge (`corner` in
 * `LargeSeatSizes`), the claws of one foot have an even edge and one colour, blur beside a seam goes with the slivers (`blur` in
 * `SeamColourSizes`), and the parts of a cut along a line are closed by where their points are. Nothing in this file changes with it.
 * A cut without a cleanup keeps this number as its `seams`.
 */
export const tidyIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 13;
/**
 * Cleanup 16 (2026-12-25): a natural part is cut so that it comes straight off, with square pegs along that way (`cutPull`), where it has
 * such a way. Before, its hidden face curled round what it lay against, and most parts of a figure had no connector or did not go on.
 * Nothing in this file changes with it; the app does it.
 */
export const pullsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 16;
/**
 * Cleanup 17 (2026-12-25): a natural part with no such way is tried once more: with a large piece that comes loose as a part of its own,
 * and with the skin that nobody sees where the rest holds it from two sides. And what the part cannot leave behind stays on it, where the
 * hidden bit of the rest in its way can go instead. Nothing in this file changes with it; the app does it.
 */
export const lastTriesIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 17;
/** Cleanup 18: new colour plans follow the arm groove under a sleeve, and the specks that the cut of an eye leaves are no parts. */
export const cuffsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 18;
/** Cleanup 27 (2026-12-27): a small part gets a flat back and no peg (`cutFlatBack`), where that prints better than the cuts before. Nothing in this file changes with it; the app does it. */
const FLATS_FROM = 27;
export const flatsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= FLATS_FROM;
/** Cleanup 27 (2026-12-27): the deep back of an eye may lean (`LeanSizes`), only when that is asked for. Nothing in this file changes with it. */
export const leansIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= FLATS_FROM;
/** Cleanup 25 (2026-12-28): a large piece that would come loose stays on the part it hung on, where little of it shows (`PullSizes.join`). One kept with 24 or before is made again without it. */
export const JOIN_CLEANUP = 25;
export const joinsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= JOIN_CLEANUP;
/** Cleanup 26 (2026-12-29): the flat back of a cut has one short, even taper (`flat.smooth` in `pull.ts`), and its loose pegs go the way the part comes off. One kept with 24 or 25 keeps its own numbers and pegs. Nothing in this file changes with it; the app asks for it. */
export const FLAT_BACK_CLEANUP = 26;
export const flatBackIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= FLAT_BACK_CLEANUP;
/** Cleanup 28 (2026-12-27): the square pegs that a cut finds room for are not made with it: it says where they fit (`PegPlace`), and the joint gets a loose one or one that is part of a part, whichever prints well. */
export const looseIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 28;
/** Cleanup 29 (2026-12-29): the inside of a wide open mouth comes out through its opening (`OutSizes.pocket`). Nothing in this file changes with it; the app does it. */
export const pocketsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 29;
/** Cleanup 31 (2026-12-30): the rim of a shell stays thick where the flat face behind it lies near under its groove (`GrooveSizes.shallow`). Nothing in this file changes with it; the app asks for it. */
export const rimsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 31;
/** Cleanup 33 (2026-12-31): what the rest gains under a part is worked out from the skin round it alone (`CleanSizes.patch`): the same shape, but the library may divide it into other triangles. */
export const patchesIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 33;
/** Cleanup 35 (2026-12-31; 32 to 34 are not used for this): skin of a triangle that a line divided is told right from wrong by where it lies (`byPlace` of `wrongSkin`) when the cuts of a whole part are weighed. One kept with 34 or before is weighed as it was. Nothing in this file changes with it. */
export const piecesIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 35;
/** Cleanup 36 (2026-12-31): the flat back of a small part has even walls and a smooth pad (`CleanRaise`), and the long narrow joint of a hair band no flat face (`PullSizes.strip`). Nothing in this file changes with it. */
export const backsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 36;
/** Cleanup 37 (2027-01-01): the flat face behind a seam lies level with it, and a seam next to that face goes into its plane (`flat.level` of `PullSizes`). Nothing in this file changes with it. */
export const levelSeamIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 37;
/** Cleanup 15 (2026-12-24): crumbs that a cut leaves by themselves are no parts (`cutCrumbs`). Nothing in this file changes with it; the app does it. */
export const crumbsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 15;
/**
 * Cleanup 14 (2026-12-24): cuts that leave nothing too thin to print. The cut through the groove of a shell's rim keeps clear of both sides
 * of the groove (`GrooveSizes.clear`). Nothing in this file changes with it.
 */
export const cleanIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 14;
/**
 * Why an object has no connector: it is too small, there is no room behind it, it is held from all around or something is in its way,
 * none was asked for, or the connectors did not pass the checks and were left out (`unsafe`).
 */
/** `apart`: a part that comes straight off has no peg of its own from cleanup 24 on: it is glued, or gets a loose one. */
export type NoConnector = 'small' | 'no-room' | 'held' | 'off' | 'unsafe' | 'apart';
export interface Connector {
  kind: Exclude<ConnectorKind, 'auto' | 'none'>;
  /** Its section, and how far it goes into the rest behind the lowest point of the face, mm2 and mm. */
  areaMm2: number;
  depthMm: number;
  /** How deep its hole is from there: deeper than `depthMm` by the end gap, mm. */
  holeMm: number;
  /** The share of the face between the two parts that it takes up. */
  share: number;
  /** What points down when the object stands on it. */
  down: Vec3;
  /** Of pegs put where the rest has room (cleanup 8), not in the middle of the face: how many. The object does not print standing on them. */
  placed?: number;
  /** From cleanup 28: where they fit, in place of them. */
  places?: PegPlace[];
}
export interface CleanPart extends ObjectPart {
  /** The rest was made whole under it; for the rest itself: somewhere. */
  filled: boolean;
  connectors: Connector[];
  /** Of an object without a connector. */
  why: NoConnector | null;
  /** What it needs standing on its connector, or without one lying on its flat seat, mm3 of support. Null without either. */
  supportMm3: number | null;
  /** What points down for that: one way for the whole part, also when it is several bodies with a connector each. */
  down: Vec3 | null;
  /** It got a flat seat (`CleanSizes.seat`): of an object, a flat face to lie on; of the rest, the flat place where one sits. */
  seat: boolean;
}
export interface CleanSplit {
  /** In the order they came in. */
  parts: CleanPart[];
  /**
   * Objects (bodies: a part of one colour may be several) that lie in the surface, so that filling under them would have taken most of
   * them, and places that could not be made whole: none of these was filled. Those of them that got a flat seat are in `seated` too.
   */
  unfilled: number;
  /** Objects, counted as `unfilled` counts them, that got a flat seat: never more than `unfilled`. */
  seated: number;
  /** Why nothing was changed at all, in words for the user. */
  failed: string | null;
  /**
   * A check that came after cleanup 1 (2026-12-20) left a connector out or a part as cut: a connector that would have been kept in
   * place of its part, or one that would have cut a part into more pieces. A split kept before those checks came out otherwise then,
   * so what was done to its parts afterwards may not fit them now.
   */
  safer: boolean;
}

/** A face lies on one made by an earlier cut when it is this near to it, mm. */
const INSIDE_MM = 0.01;
/** Pieces thinner than this on average are rounding, mm. */
const FILM_MM = 0.02;
/**
 * A hollow inside a part (a shell turned inward) with more space than this stays, however thin: something cut off before may lie in it,
 * mm3. Smaller ones are slivers that rounding leaves where faces meet (keeping them all fails sound parts), and nothing printable fits.
 */
const HOLLOW_MM3 = 1e-3;
/** A shell that is only a film of rounding: thinner than `FILM_MM` on the whole, and not a hollow that something may lie in. */
const isFilm = (space: number, area: number): boolean => 2 * Math.abs(space) <= FILM_MM * area && !(space < -HOLLOW_MM3);
/** An object cut clear of the rest made whole may be smaller by this share than one that gave up what the rest gained: rounding. */
const SAME = 0.01;
/** An object that would keep less than this share is left as it was cut. */
const LEAST_KEPT = 0.5;
/** Longer than this many times its width, a face gets rectangles. */
const LONG = 2.2;
/** Sticking out this many times the size of its face, an object gets a peg. */
const FAR = 1.5;
/** Two parts share more than this, or more than `OVERLAP_SHARE` of the smaller: then they would not go together, mm3. Less is rounding along a seam. */
const OVERLAP_MM3 = 0.01;
const OVERLAP_SHARE = 1e-3;
export interface Tag { id: number; source: Int32Array }
/**
 * For tests only: called before each try with its number, from 1, and the parts left as cut so far. Giving back a part, or null for
 * none to blame, makes that try end as if that part had not passed its checks: so the tries after a failure can be tested.
 */
export type CleanSeam = (attempt: number, left: ReadonlySet<number>) => number | null | undefined;
/**
 * For tests only: what happens inside a try, so that the tries after a failure which no figure brings about can be tested.
 * `seated`: called once the flat seats of a try are made, with its number and the parts that got one. Giving back a part, or null
 * for none to blame, makes the try end there as if that part had not passed its checks. `finished`: called before the skin of a
 * finished part is checked, for each part with a seat and for the rest (as read for that check). Giving back a mesh has that one
 * checked in its place; the part handed on is not changed.
 */
export interface CleanProbe {
  seated?: (attempt: number, parts: readonly number[]) => number | null | undefined;
  finished?: (attempt: number, part: number, mesh: Local) => Local | undefined;
}
/**
 * For tests only, never for the app: ways to make a try fail (`CleanSeam`, `CleanProbe`).
 * @internal
 */
export interface CleanTesting { seam?: CleanSeam; probe?: CleanProbe }

/** From which angle the support that is told counts. */
const told = ({ countDeg, overhangDeg }: CleanSizes): { overhangDeg: number } => ({ overhangDeg: countDeg ?? overhangDeg });
/**
 * `whole`: the part that was cut. `parts`: what `cutObject` or `cutColours` made of it. Never throws for a shape it cannot do: then the
 * parts come back as they were. `testing`: for tests only.
 */
export function cleanSplit(engine: Engine, whole: Local, cut: readonly ObjectPart[], sizes: CleanSizes, colours?: Uint8Array | null, testing?: CleanTesting): CleanSplit {
  const { seam, probe } = testing ?? {};
  // From here the parts are what is kept and shown: each triangle counts as what it is shown as (after a smooth seam).
  const parts = cut.map((p) => (p.mesh.shown ? { ...p, mesh: painted(p.mesh) } : p));
  const plain = (failed: string | null): CleanSplit => ({ parts: parts.map((p) => ({ ...p, filled: false, connectors: [], why: p.chosen ? (failed ? 'unsafe' : 'off') : null, supportMm3: null, down: null, seat: false })), unfilled: 0, seated: 0, failed, safer });
  let safer = false;
  const seat = !!sizes.seat && (sizes.seatMm ?? 0) > 0;
  if (!sizes.fill && sizes.kind === 'none' && !seat) return plain(null);
  // First all of it. If that does not pass its checks: without connectors. If that does not either: the parts as they were cut.
  // Each try costs as much as the first: on a large model minutes. So there are at most this many, and at most `SEAT_TRIES` more
  // that are not counted: a try with flat seats that fails takes seats away, and never a try from what is done without seats. So
  // asking for seats never ends worse than not asking.
  let why = '', tries = TRIES, attempt = 0, seatTries = 0, noSeats = false;
  for (const kind of sizes.kind === 'none' ? [sizes.kind] : [sizes.kind, 'none' as const]) {
    // The try without connectors is without seats too.
    const seats = seat && kind === sizes.kind;
    if (kind === 'none' && !sizes.fill && !seats) break;
    // A part that does not pass is left as it was cut, and the others are done again without it.
    const leave = new Set<number>(), unseated = new Set<number>(), seated = new Set<number>();
    for (;;) {
      const scope = new Scope();
      try {
        seated.clear();
        const forced = seam?.(attempt + 1, leave);
        attempt++;
        if (forced !== undefined) throw new PartFailed(forced);
        // What a newer check holds back in a try counts, also when the try does not pass in the end and another is made without it.
        const made = clean(engine, scope, whole, parts, { ...sizes, kind, seat: seats && !noSeats }, colours, leave, () => { safer = true; }, unseated, seated, probe && { ...probe, attempt });
        return { ...made, safer, ...(kind !== sizes.kind && { parts: made.parts.map((p) => (p.chosen ? { ...p, why: 'unsafe' as const } : p)) }) };
      } catch (e) {
        if (isFatal(e)) throw e; // the library itself: said as it is, so the app can start it again
        // Whatever went wrong, the split itself stays.
        why = e instanceof MeshError ? e.message : 'The shapes could not be worked out.';
        if (e instanceof PartFailed && e.safer) safer = true;
        // A try that made flat seats: whatever failed in it, the seats may be why. The first time the part to blame is done
        // again without its seat, if it had one; after that, or with no such part, all are done without seats. Only a try
        // without any seat decides what else is left out, as when none were asked for.
        if (seated.size) {
          const blamed = e instanceof PartFailed && e.part !== null && seated.has(e.part) ? e.part : null;
          if (blamed !== null && ++seatTries < SEAT_TRIES) unseated.add(blamed);
          else noSeats = true;
          continue;
        }
        if (--tries <= 0) return plain(why);
        if (!(e instanceof PartFailed) || e.part === null || leave.has(e.part)) break;
        leave.add(e.part);
      } finally {
        scope.free();
      }
    }
  }
  return plain(why);
}

/**
 * The solids of one try. WebAssembly objects are not garbage collected, and a solid of a large model is large: so what is only
 * needed on the way is freed as soon as it is no longer needed, not at the end of the try.
 */
class Scope {
  private readonly all = new Set<Manifold>();
  readonly own: Own = (solid) => (this.all.add(solid), solid);
  /** Frees one solid now. */
  drop(solid: Manifold | null | undefined): void {
    if (solid && this.all.delete(solid)) solid.delete();
  }
  /** Runs `job` with an `own` of its own and frees what it made as soon as it ends, but for what `stays` names of its result: that lives on here. */
  within<T>(job: (own: Own) => T, stays: (result: T) => readonly (Manifold | null | undefined)[]): T {
    const made = new Set<Manifold>(), keep = new Set<Manifold | null | undefined>();
    try {
      const result = job((solid) => (made.add(solid), solid));
      for (const solid of stays(result)) keep.add(solid);
      return result;
    } finally {
      for (const solid of made) {
        if (keep.has(solid)) this.all.add(solid);
        else if (!this.all.has(solid)) solid.delete();
      }
    }
  }
  free(): void {
    for (const solid of this.all) solid.delete();
    this.all.clear();
  }
}

/**
 * Whether an object may be cut clear of the rest made whole (`clear`) in place of giving up what the rest gained (`left`): the volumes
 * of the bodies each way leaves, largest first. It has to keep as much as any object must (`LEAST_KEPT` of what it was as cut), may be
 * smaller only by rounding (`SAME`), and no more may break off it to stay with the rest than rounding either.
 */
export function clearKeeps(wasMm3: number, left: readonly number[], clear: readonly number[]): boolean {
  if (!clear.length || !left.length) return false;
  const off = (list: readonly number[]): number => list.slice(1).reduce((sum, v) => sum + v, 0);
  return clear[0]! >= LEAST_KEPT * wasMm3 && clear[0]! >= (1 - SAME) * left[0]! && off(clear) <= off(left) + SAME * left[0]!;
}

/** How often filling and connecting is tried in all: with every part, without the parts that failed, without connectors. */
const TRIES = 3;
/** Half the thickness of the plate that joins a connector to the object on a flat seat, mm: far more than rounding moves a point, far less than can be printed. */
const SEAT_JOIN_MM = 1e-3;
/** How often more it is tried when a try with flat seats fails: once without the seat of the part to blame, once without any seat. */
const SEAT_TRIES = 2;

/** Filling and connecting made a part that did not pass its checks; `part`: the chosen part to blame, or null when none can be. */
class PartFailed extends MeshError {
  constructor(readonly part: number | null, /** By a check that came after cleanup 1 (`CleanSplit.safer`). */ readonly safer = false) {
    super('cut-failed', 'Filling and connecting did not pass its checks.');
  }
}

function clean(engine: Engine, scope: Scope, whole: Local, parts: readonly ObjectPart[], sizes: CleanSizes, colours: Uint8Array | null | undefined, leave: ReadonlySet<number>, heldBack: () => void, unseated: ReadonlySet<number> = new Set(), seated: Set<number> = new Set(), probe?: CleanProbe & { attempt: number }): CleanSplit {
  const wantsSeat = !!sizes.seat && (sizes.seatMm ?? 0) > 0, own = scope.own;
  const tags: Tag[] = [], solid = (m: Local): Manifold => solidOf(engine, own, m, tags), tagged = (m: Local): [Manifold, Tag] => [solid(m), tags.at(-1)!];
  // A split kept before the newest cleanup is made again as it was then.
  const fine = (sizes.cleanup ?? CLEANUP) >= 2, stitched = (m: Local): Local => stitch(m, fine);
  // What came with the flat seat (cleanup 3) is left out for a split kept before, so that it is made again as it was. With a seat it is always there.
  const newer = (sizes.cleanup ?? CLEANUP) >= 3 || (!!sizes.seat && (sizes.seatMm ?? 0) > 0);
  // The rest shows what it was made of. Another part only its own skin: what it took from the rest is a face made by the cut.
  const read = (s: Manifold, only?: Tag): Local => readTagged(s, only ? [only] : tags);
  // What can be seen: skin of the model, and faces that a repair made before this split (`madeLike`), which carry colour as skin
  // does. A face that filling makes here is told apart by where it comes from: it is read as a face made by the cut.
  // (A solid made again from its saved form, see `remade`, keeps both: what each of its faces shows, and what of that can be seen.)
  const fills = new Set<Tag>(), shown = new Map<Tag, Tag>(), seen = (s: Manifold): Local => readTagged(s, tags.filter((t) => !fills.has(t)).map((t) => shown.get(t) ?? t));
  const rest = parts.reduce((b, p, i) => (!p.chosen && (b < 0 || p.volumeMm3 > parts[b]!.volumeMm3) ? i : b), -1);
  if (rest < 0 || !parts.some((p) => p.chosen)) throw new MeshError('cut-failed', 'There is nothing to fill here.');
  // A face made by this cut lies inside the model. One made by an earlier cut lies on a face that the model had already.
  const old = whole.indices.filter((_, i) => whole.source[Math.floor(i / 3)] === -1), before = old.length ? new TriTree(whole.positions, old) : null, inside = (m: TriMesh, t: number): boolean => {
    const c = [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
    return !before || before.nearest(...c, INSIDE_MM) === Infinity;
  };
  // The model as it was is only needed as a whole where a patch of it does not do.
  let modelNow: Manifold | null = sizes.patch ? null : solid(whole);
  const modelTag: Tag = modelNow ? tags.at(-1)! : { id: engine.Manifold.reserveIDs(1), source: whole.source };
  if (!modelNow) tags.push(modelTag);
  const model = (): Manifold => (modelNow ??= solidAs(engine, own, whole, modelTag.id)), [B0, restTag] = tagged(parts[rest]!.mesh);
  // A part that is left as it was cut keeps its place: nothing that the rest gains, and so no connector either, may lie in it.
  // It is not among the tags: what it leaves on another part is a face made here.
  const reserved = new Map([...leave].filter((i) => parts[i]?.chosen).map((i) => [i, solidOf(engine, own, parts[i]!.mesh, [])]));
  // Each body that was chosen is an object of its own: two eyes of one colour get a plug each.
  const objects = parts.flatMap((p, part) => {
    if (!p.chosen || leave.has(part)) return [];
    const [all, tag] = tagged(p.mesh);
    return bodiesOf(own, all).filter((s) => s.volume() > 1e-3).map((s) => ({ part, tag, was: s, now: s, volume: s.volume(), filled: false, surface: false, seat: null as Vec3 | null, seatMm2: 0, seatAt: 0, skin: null as Map<number, number> | null }));
  });

  /* ---- fill: what the rest gains where objects sat ---- */
  // A flat seat is only for an object that lies in the surface. That shows in what the rest would gain under it: so that is worked out
  // for a seat also when nothing is to be filled, and then not used.
  let base = B0, unfilled = 0;
  /** The rest made whole, each time as a whole: also where that lies outside the model by a hair. */
  const mended: (() => Manifold)[] = [];
  if (sizes.fill || wantsSeat) {
    const mesh = parts[rest]!.mesh, places = findScars(mesh).flatMap((s, i) => {
      if (s.floor) return [];
      let all = 0, deep = 0;
      for (let t = 0; t < s.face.indices.length / 3; t++) {
        const a = triangleArea(s.face.positions, s.face.indices, t);
        all += a;
        if (inside(s.face, t)) deep += a;
      }
      return deep > 0.5 * all ? [i] : [];
    });
    let unmade = 0;
    const lumps: Manifold[] = [], gain = (places: number[]): void => {
      const healed = repairPart(engine, mesh, { aroundMm: sizes.aroundMm, places }, colours).mesh, from: Tag = { id: engine.Manifold.reserveIDs(1), source: healed.source };
      let all: Manifold | null = null;
      const mend = (): Manifold => (all ??= solidAs(engine, own, healed, from.id));
      // Where a part that is left as cut sat, the rest stays open: that part still fills the place.
      const open = (made: Manifold): Manifold => [...reserved.values()].reduce((m, r) => (meet(m.boundingBox(), r.boundingBox()) ? own(m.subtract(r)) : m), made);
      tags.push(from);
      fills.add(from);
      const few = sizes.patch && lumpsGained(engine, own, { whole: { mesh: healed, id: from.id }, model: { mesh: whole, id: modelTag.id }, rest: { mesh, id: restTag.id } }, FILM_MM, sizes.patch, open);
      mended.push(mend);
      for (const l of few || open(own(own(mend().intersect(model())).subtract(B0))).decompose().map(own)) if (2 * l.volume() > FILM_MM * l.surfaceArea()) lumps.push(l);
    };
    if (places.length) {
      try {
        gain(places);
      } catch (e) {
        if (!(e instanceof MeshError)) throw e;
        // One place that cannot be made whole does not stop the others.
        if (places.length === 1) unmade++;
        else for (const i of places) {
          try {
            gain([i]);
          } catch (e) {
            if (!(e instanceof MeshError)) throw e;
            unmade++;
          }
        }
      }
    }
    // A thing painted on, such as an eye, lies in the surface: made whole, the rest would swallow it. It stays as it was cut.
    const takes = lumps.map((l) => objects.map((o) => own(l.intersect(o.was)).volume())), lost = objects.map((_, i) => takes.reduce((n, t) => n + t[i]!, 0));
    const kept = lumps.filter((_, k) => {
      const most = takes[k]!.indexOf(Math.max(...takes[k]!));
      return takes[k]![most]! <= 0 || lost[most]! <= (1 - LEAST_KEPT) * objects[most]!.volume;
    });
    // Why an object is not filled under: it lies in the surface (`surface`), or nothing was to gain under it, or its place could not be
    // made whole. Only the first is known to be a skin.
    objects.forEach((o, i) => {
      if (lost[i]! > (1 - LEAST_KEPT) * o.volume) {
        o.surface = true;
        unfilled++;
      } else o.filled = sizes.fill && kept.some((l) => takes[lumps.indexOf(l)]![i]! > 0);
    });
    if (sizes.fill && kept.length) base = own(engine.Manifold.union([B0, ...kept]));
    // A place that could not be made whole: the object on it stays as it was cut, and that is said.
    unfilled = Math.min(objects.length, unfilled + unmade);
  }

  /* ---- mate: every other part gives up what the rest gained ---- */
  if (base !== B0) for (const o of objects) {
    let left = bodiesOf(own, own(o.was.subtract(base))).sort((a, b) => b.volume() - a.volume());
    if (!left.length || left[0]!.volume() < LEAST_KEPT * o.volume) throw new MeshError('cut-failed', 'Made whole, the rest would take most of an object.');
    // What the rest gained ends at the skin of the model, and so does the edge of an object that reaches past its seam, as one cut along
    // a smooth line does. There the two faces lie in each other, and the object keeps a film of its skin without thickness: no closed
    // solid any more. Then it is cut clear of the rest made whole instead, which passes that skin at a slant. Nothing else may change by it.
    const closed = (m: Manifold): boolean => sealed(stitched(read(m, o.tag)));
    if (fine && mended.length && !closed(left[0]!) && closed(o.was)) {
      const clear = bodiesOf(own, own(mended.reduce((m, r) => own(m.subtract(r())), o.was).subtract(base))).sort((a, b) => b.volume() - a.volume());
      if (clearKeeps(o.volume, left.map((l) => l.volume()), clear.map((l) => l.volume())) && closed(clear[0]!)) left = clear;
    }
    o.now = left[0]!;
    // What breaks off the object lies against the rest, and stays with it.
    const flakes = left.slice(1).filter((l) => 2 * l.volume() > FILM_MM * l.surfaceArea());
    if (flakes.length) base = own(engine.Manifold.union([base, ...flakes]));
  }
  const others = parts.map((p, i) => {
    if (p.chosen || i === rest || base === B0) return null;
    const [all, tag] = tagged(p.mesh);
    return { solid: own(all.subtract(base)), tag };
  });

  // Along a seam two faces lie on each other: what rounding leaves there has no thickness and goes.
  const tidy = (m: Manifold): Manifold => {
    // The pieces are only needed to tell: of a large part each is as large as the part.
    return scope.within((mine) => {
      const all = m.decompose().map(mine), real = all.filter((q) => 2 * q.volume() > FILM_MM * q.surfaceArea());
      return real.length === all.length || all.some((q) => q.volume() < 0) ? m : real.length === 1 ? real[0]! : mine(engine.Manifold.union(real));
    }, (kept) => [kept]);
  };
  /* ---- connectors ---- */
  const rooms: Manifold[] = [], flat: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (flat.push(c), c);
  let joined: { connector: Connector | null; why: NoConnector | null; supportMm3: number | null }[];
  // Whether the rest is a closed solid as it would be saved: asked once of each state of it.
  const known = new Map<Manifold, boolean>(), restClosed = (m: Manifold): boolean => {
    let yes = known.get(m);
    if (yes === undefined) {
      const tidied = tidy(m);
      known.set(m, (yes = sealed(stitched(read(tidied)))));
      if (tidied !== m) scope.drop(tidied);
    }
    return yes;
  };
  // The rest made again from what saving it would give, or null when that is no closed solid. Where material is put on the rest,
  // rounding can leave faces without thickness between the two: lying back to back, cut into the same triangles, they go when the
  // part is saved, and it is closed. But they are still in the solid, and the next cut there (the hole of a connector) may cut the
  // two sides into different triangles: then they no longer go, and the rest is open. Made again from its saved form, with its
  // points where saving puts them, the solid has no such faces left for a later cut to find.
  const remade = (mine: Own, m: Manifold): Manifold | null => {
    const tidied = tidy(m);
    try {
      const all = stitched(read(tidied)), visible = stitched(seen(tidied));
      if (!sealed(all) || visible.source.length !== all.source.length) return null;
      const made = solidOf(engine, mine, all, tags), tag = tags.at(-1)!;
      // The same triangles, read without what filling made: so a face that filling made is still told from skin.
      shown.set(tag, { id: tag.id, source: visible.source });
      if (!(made.volume() > 0)) return null;
      known.set(made, true);
      return made;
    } catch (e) {
      if (isFatal(e)) throw e;
      return null; // not a solid that can be made again: as if it were open
    } finally {
      if (tidied !== m) scope.drop(tidied);
    }
  };
  try {
  /* ---- flat seats ---- */
  if (wantsSeat) {
    const kept: { under: Manifold; above: Manifold }[] = [];
    // Twice: an object that reached in under the one beside it gives that up with its own seat, and then the other has room for one.
    for (let round = 0, more = true; round < 2 && more; round++) for (const o of (more = false, objects)) {
      // Only what is known to lie in the surface, like a skin, and so was left as it was cut. An object that stands out, such as an arm,
      // got the rest made whole under it and keeps that face; one that nothing was to gain under, such as the end of a tail cut straight
      // across, or whose place could not be made whole, is not known to be a skin and stays as it is too.
      if (!o.surface || o.seat || unseated.has(o.part)) continue;
      let made: ReturnType<typeof seatOf> = null;
      try {
        // Where the plane meets the object just so that rounding leaves it open once saved, a plane a little lower does not.
        // What a seat that is not made was worked out with is freed at once, and of one that is made all but what it gives back:
        // each seat makes the rest again, and a rest held for every seat tried is more than a large model leaves room for.
        const now = base, mesh = read(o.now, o.tag);
        // The object as it would be saved: what it was tidied into is freed once it is read.
        const saved = (s: Manifold): Local => {
          const tidied = tidy(s), flat = read(tidied, o.tag);
          if (tidied !== s) scope.drop(tidied);
          return flat;
        };
        for (const lower of [...SEAT_LOWER_MM, -1]) if ((made = scope.within((mine) => seatOf(engine, mine, keep, o.now, now, mesh, seen, saved, (s) => read(s, o.tag), restClosed, remade, stitched, inside, sizes, kept, lower), (r) => (r && r !== 'open' ? [r.object, r.rest, r.under, r.above] : []))) !== 'open') break;
      } catch (e) {
        if (isFatal(e)) throw e; // the library itself: said as it is
        made = null; // a seat that cannot be worked out is left out
      }
      // Without a seat the object stays as it was cut, and may still get a connector.
      if (!made || made === 'open') continue;
      // The rest as it was before this seat is no longer needed: only the first is, to tell whether the rest was changed at all.
      if (base !== B0) scope.drop(base);
      [o.now, base, o.seat, o.seatMm2, o.seatAt, o.skin] = [made.object, made.rest, made.down, made.areaMm2, made.at, made.skin];
      kept.push(made);
      seated.add(o.part);
      more = true;
    }
    const forced = seated.size ? probe?.seated?.(probe.attempt, [...seated]) : undefined;
    if (forced !== undefined) throw new PartFailed(forced);
  }
  // The rest with the holes made so far.
  let holed = base;
  joined = objects.map((o): { connector: Connector | null; why: NoConnector | null; supportMm3: number | null } => {
    if (sizes.kind === 'none') return { connector: null, why: 'off', supportMm3: null };
    // On a flat seat the connector goes straight into it, and only into it: not into the walls that the rest keeps beside it.
    const mesh = read(o.now, o.tag), w = o.seat ? (o.seat.map((q) => -q) as Vec3) : wayFrom(mesh, inside), { positions: p, indices: x } = mesh;
    if (!w) return { connector: null, why: 'held', supportMm3: null };
    const least = w.map(Math.abs).indexOf(Math.min(...w.map(Math.abs))), e = [0, 1, 2].map((k) => Number(k === least)) as Vec3, cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n = cross(w, e), l = Math.hypot(...n), u = n.map((v) => v / l) as Vec3, v = cross(w, u), on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
    // The face it lies against the rest with, seen along the way out.
    const outlines: [number, number][][] = [], heights: number[][] = [];
    let low = Infinity, high = -Infinity, top = -Infinity;
    for (let i = 0; i < p.length / 3; i++) top = Math.max(top, on(i, w));
    mesh.source.forEach((from, t) => {
      if (from !== -1 || !inside(mesh, t)) return;
      const c = [0, 1, 2].map((k) => x[3 * t + k]!), q = c.map((i): [number, number] => [on(i, u), on(i, v)]), area = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0]);
      if (o.seat && c.some((i) => Math.abs(on(i, w) - o.seatAt) > SEAT_ON_MM)) return;
      for (const i of c) {
        low = Math.min(low, on(i, w));
        high = Math.max(high, on(i, w));
      }
      if (!area) return;
      outlines.push(area > 0 ? q : q.reverse());
      heights.push(area > 0 ? c.map((i) => on(i, w)) : c.map((i) => on(i, w)).reverse());
    });
    if (!outlines.length) return { connector: null, why: 'small', supportMm3: null };
    // A seat is a plane, and the connector starts on it: at the height it was made at, not at that height as the corners of the face
    // give it back. Those are rounded, and a connector that starts a hair under the seat would not be joined to the object.
    if (o.seat) low = high = o.seatAt;
    const face = keep(new engine.CrossSection(outlines)), size = Math.sqrt(face.area()), smooth = 0.06 * size;
    const room = keep(keep(keep(face.offset(-sizes.ledgeMm - smooth, 'Round')).offset(smooth, 'Round')).simplify(0.02));
    if (room.isEmpty() || room.area() < 0.25 * face.area() || room.area() < 1) return { connector: null, why: 'small', supportMm3: null };
    const back = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0], end = Math.max(sizes.endGapMm, sizes.gapMm);
    const block = (c: CrossSection, from: number, to: number): Manifold => own(own(own(c.extrude(to - from)).translate([0, 0, from])).transform(back));
    // The largest connector that has the rest all around it. Where the skin falls away just outside the face, as beside a lip that was
    // left standing, one as wide as the face would come out through it: then a narrower one is tried.
    let fitted: { shape: NonNullable<ReturnType<typeof sectionOf>>; depth: number; posts?: Post[] } | null = null, why: NoConnector = 'small';
    for (const inset of sizes.insetsMm) {
      const within = inset ? keep(room.offset(-inset, 'Round')) : room;
      if (within.isEmpty() || within.area() < 1) break;
      const shape = sectionOf(engine, keep, within, sizes.kind === 'auto' ? (top - low >= FAR * size ? 'peg' : 'bars') : sizes.kind, sizes, sizes.kind === 'auto');
      if (!shape) break;
      const fits = (depth: number): boolean => {
        const b = block(shape.section, low - depth - sizes.behindMm, low);
        return own(b.subtract(base)).volume() <= Math.max(0.05, 2e-3 * b.volume());
      };
      // The hole: as deep as the connector is long, and the end gap more.
      let depth = (shape.kind === 'peg' ? Math.min(shape.widthMm, sizes.mostDeepMm) : sizes.deepMm) + end;
      if (!fits(depth)) {
        let [yes, no] = [0, depth];
        while (no - yes > 0.25) [yes, no] = fits((yes + no) / 2) ? [(yes + no) / 2, no] : [yes, (yes + no) / 2];
        depth = Math.floor(4 * yes) / 4;
        if (depth - end < sizes.leastDeepMm) {
          why = 'no-room';
          continue;
        }
      }
      fitted = { shape, depth };
      break;
    }
    // A plate such as a sole has the rest behind it under a part of its face only, and the face of a long curved strip rises and falls by
    // more than a connector is long: nothing as large as the face, or in the middle of it, finds room. Then square pegs go where the
    // rest is, each from where the face lies there (cleanup 8).
    if (!fitted && why === 'no-room' && !o.seat && (sizes.kind === 'auto' || sizes.kind === 'peg') && placedIn(sizes.cleanup)) {
      const deg = turnOf(room), wall = sizes.behindMm, deepOf = (width: number): number => Math.min(width, sizes.mostDeepMm) + end, inBase = read(base), tree = new TriTree(inBase.positions, inBase.indices);
      const behind = ([a, b]: [number, number], h: number, far: number): number => {
        let near = far, leaves = true;
        tree.ray([0, 1, 2].map((k) => a * u[k]! + b * v[k]! + h * w[k]!), w.map((q) => -q), (_, s, side) => { if (s < near) [near, leaves] = [s, side > 0]; }, far);
        return leaves ? near : 0;
      };
      for (const { widthMm, places } of placesFor(outlines, heights, deg, sizes.widthsMm, deepOf, wall, behind)) {
        const depth = deepOf(widthMm), posts = places.map(({ at, low, high }): Post => ({ section: keep(keep(keep(engine.CrossSection.square([widthMm, widthMm], true)).rotate(deg)).translate(at)), low, high }));
        // Looked over from place to place until here: now the whole of each hole, with its wall.
        if (!posts.every((q) => { const b = block(keep(q.section.offset(wall, 'Round')), q.low - depth - wall, q.low); return own(b.subtract(base)).volume() <= Math.max(0.05, 2e-3 * b.volume()); })) continue;
        fitted = { shape: { kind: 'peg', section: posts.length > 1 ? keep(posts[0]!.section.add(posts[1]!.section)) : posts[0]!.section, widthMm }, depth, posts };
        break;
      }
    }
    if (!fitted) return { connector: null, why, supportMm3: null };
    // From cleanup 28 nothing is made of a placed peg here: the joint is told where it fits, and gets one that prints well (`PegPlace`).
    if (fitted.posts && looseIn(sizes.cleanup)) {
      const { widthMm } = fitted.shape, deg = (turnOf(room) * Math.PI) / 180, deepMm = fitted.depth - end, side = [0, 1, 2].map((k) => Math.cos(deg) * u[k]! + Math.sin(deg) * v[k]!) as Vec3;
      const places = fitted.posts.map((q): PegPlace => { const { min, max } = q.section.bounds(), a = (min[0] + max[0]) / 2, b = (min[1] + max[1]) / 2, h = (q.low + q.high) / 2; return { at: [0, 1, 2].map((k) => a * u[k]! + b * v[k]! + h * w[k]!) as Vec3, way: w, side, widthMm: widthMm!, deepMm, riseMm: q.high - q.low, ...(sizes.kind === 'peg' && { asked: true as const }) }; });
      return { connector: { kind: 'peg', areaMm2: widthMm! ** 2, depthMm: deepMm, holeMm: fitted.depth, share: 0, down: w.map((q) => -q) as Vec3, places }, why: null, supportMm3: null };
    }
    const { kind, section } = fitted.shape, { depth, posts } = fitted, plug = keep(section.offset(-sizes.gapMm, 'Round'));
    if (plug.isEmpty() || plug.area() < 0.5) return { connector: null, why: 'small', supportMm3: null };
    // What of the rest lies in front of the face, such as a lip, stays where it is.
    const lowest = (m: Manifold): number => { const { vertProperties: q, numProp } = m.getMesh(); let d = Infinity; for (let i = 0; i < q.length; i += numProp) d = Math.min(d, q[i]! * w[0] + q[i + 1]! * w[1] + q[i + 2]! * w[2]); return d; };
    const inFront = (c: CrossSection, from: number, to: number): Manifold[] => own(base.intersect(block(c, from - 0.5, to))).decompose().map(own).filter((m) => m.volume() > 0.01 && lowest(m) > from - 0.4), less = (b: Manifold, some: readonly Manifold[]): Manifold => some.reduce((m, f) => own(m.subtract(f)), b);
    const front = posts ? [] : inFront(section, low, high), without = (b: Manifold): Manifold => less(b, front);
    // Each placed peg goes from where the face lies there, not from the lowest place of the whole face.
    const stand = posts?.map((q) => { const f = inFront(q.section, q.low, q.high); return { hole: less(block(q.section, q.low - depth, q.high), f), peg: less(block(keep(q.section.offset(-sizes.gapMm, 'Round')), q.low - depth + end, q.high), f) }; });
    const floor = low - depth, straight = stand ? own(engine.Manifold.union(stand.map((q) => q.hole))) : without(block(section, floor, high));
    // Between the connector and the ledge at the edge of the face both parts are slanted, so that the object rests on nothing but its
    // connector and overhangs by no more than the ledge. On the ledge the two touch; further in the rest stands back by the gap. The
    // slant ends at the ledge: reaching the edge itself, its room would meet the skin there in a wall without thickness.
    const most = depth - end - 0.1, ring = keep(keep(face.offset(-sizes.ledgeMm, 'Round')).subtract(plug));
    let far = Math.min(most, sizes.ledgeMm + sizes.gapMm);
    // A placed peg has no slant: it stands off the middle of a face too large to rest on it.
    if (posts) far = 0;
    else if (kind !== 'plug') {
      // As far as the face reaches beyond the connector.
      let [no, yes] = [far, most];
      if (keep(keep(face.offset(-yes, 'Round')).subtract(plug)).isEmpty()) while (yes - no > 0.1) [no, yes] = keep(keep(face.offset(-(no + yes) / 2, 'Round')).subtract(plug)).isEmpty() ? [no, (no + yes) / 2] : [(no + yes) / 2, yes];
      far = Math.max(far, Math.min(most, yes));
    }
    // The slant, with its room, has to stay inside the part with material behind it, as the connector does, and has to leave the object
    // a closed solid: over a thin place, or where it would only touch the object along a line, it is made shorter, and at last left out.
    // Under a seat the rest was made again from its saved form (`remade`), so its floor lies where rounding put it: a hair above or
    // below the underside of the object. The connector is cut from the rest: a thin plate across that hair joins it to the object.
    const cutOut = own(base.intersect(stand ? own(engine.Manifold.union(stand.map((q) => q.peg))) : without(block(plug, floor + end, high)))), peg = o.seat ? own(cutOut.add(block(plug, high - SEAT_JOIN_MM, high + SEAT_JOIN_MM))) : cutOut, span = top - low + depth;
    // Only what was a closed solid as it was cut can be asked to stay one.
    const strict = sealed(stitched(mesh));
    let fit: { hole: Manifold; made: Manifold; after: Manifold | null } | null = null;
    // The rest around the hole has to stay a closed solid too: where two pieces of the slant leave a wall without thickness between
    // them, the slant is made shorter as well. Only what is closed before the hole is cut can be asked to stay so.
    let near: Manifold | null | undefined;
    const holds = (hole: Manifold): boolean => {
      if (!fine) return true;
      if (near === undefined) {
        const { min, max } = hole.boundingBox(), box = own(own(engine.Manifold.cube(max.map((q, k) => q - min[k]! + 2) as Vec3)).translate(min.map((q) => q - 1) as Vec3)), piece = own(base.intersect(box));
        near = sealed(stitched(read(tidy(piece)))) ? piece : null;
      }
      return !near || sealed(stitched(read(tidy(own(near.subtract(hole))))));
    };
    for (let reach = far; !fit; reach = reach > 0.1 ? reach / 2 : 0) {
      const slabs: Manifold[] = [], cleared: Manifold[] = [];
      if (reach > 0) {
        const wedge = slantOf(engine, own, mesh, inside, [u, v, w], plug, reach, high - low + 1, sizes.gapMm, sizes.ledgeMm), over = block(ring, low - reach - 2 * sizes.gapMm - 0.5, high);
        if (!wedge || own(own(own(wedge.rest.intersect(over)).translate(w.map((q) => -sizes.behindMm * q) as Vec3)).subtract(model())).volume() > 0.02) continue;
        const column = own(base.intersect(without(over)));
        slabs.push(own(column.intersect(wedge.object)));
        cleared.push(own(column.intersect(wedge.rest)));
      }
      const hole = cleared.length ? own(engine.Manifold.union([straight, ...cleared])) : straight;
      const bodies = bodiesOf(own, own(engine.Manifold.union([o.now, peg, ...slabs]))).sort((a, b) => b.volume() - a.volume()), made = bodies[0]!;
      // The body kept has to be the part with its connector on: none of the part may be left behind in a piece that comes loose (a peg
      // larger than a thin part, standing apart from it, would otherwise be kept instead of the part).
      const was = o.now.volume(), lost = own(o.now.subtract(made)).volume();
      if (!Number.isFinite(lost) || lost > Math.min(0.05 + 0.005 * was, 0.1 * was)) {
        heldBack();
        return { connector: null, why: 'unsafe', supportMm3: null };
      }
      // And the connector has to be on it: one that came loose from the object is left out, and its hole with it. Else the rest would
      // have a hole that nothing goes into. (From cleanup 3, or on a seat.)
      if (newer || o.seat) {
        const on = slabs.length ? own(engine.Manifold.union([peg, ...slabs])) : peg, adrift = own(on.subtract(made)).volume();
        // No heldBack() here: only cleanup 3 or a seat reaches this check, and those splits always keep the volumes they made, so `safer` is not needed to tell a replay that changed.
        if (!Number.isFinite(adrift) || adrift > Math.max(0.02, 0.01 * on.volume())) return { connector: null, why: 'unsafe', supportMm3: null };
      }
      let sound = (!strict || sealed(stitched(read(tidy(made), o.tag)))) && (!reach || holds(hole)), after: Manifold | null = null;
      // Under a seat the rest was closed, and it has to stay so with this hole in it. The slant ends in an edge without thickness
      // on the floor of the seat, close to its walls: where saving that would leave the rest open, a shorter slant is tried as well,
      // and the connector without one, before the connector is left out and the seat stays alone.
      if (sound && o.seat && restClosed(holed)) {
        after = own(holed.subtract(hole));
        if (!restClosed(after)) {
          scope.drop(after);
          [sound, after] = [false, null];
        }
      }
      if (sound) fit = { hole, made, after };
      else if (!reach) return { connector: null, why: 'unsafe', supportMm3: null };
    }
    const { hole } = fit;
    let { made } = fit;
    if (!newer) {
      // As it was before cleanup 3: pulled straight out, step by step, it may meet nothing of the rest; the holes are taken out of
      // the rest together, at the end.
      if (rooms.some((r) => own(r.intersect(hole)).volume() > 0)) return { connector: null, why: 'no-room', supportMm3: null };
      const after = own(base.subtract(hole));
      try {
        for (let d = 0.5; d < 2 * span; d *= 2) if (own(own(made.translate(w.map((q) => d * q) as Vec3)).intersect(after)).volume() > 0.02) return { connector: null, why: 'held', supportMm3: null };
      } finally {
        scope.drop(after);
      }
      rooms.push(hole);
      o.now = made;
      const down = w.map((q) => -q) as Vec3;
      return { connector: { kind, areaMm2: plug.area(), depthMm: depth - end, holeMm: depth, share: plug.area() / face.area(), down }, why: null, supportMm3: wayOf(read(made, o.tag), down, told(sizes)).supportMm3 };
    }
    // The rest with this hole, and with those made before it: each hole is taken out of what the ones before it left, so that the
    // rest that was looked at is the very one that is handed on.
    const after = fit.after ?? own(holed.subtract(hole));
    let stays = false;
    try {
      if (rooms.some((r) => own(r.intersect(hole)).volume() > 0)) return { connector: null, why: 'no-room', supportMm3: null };
      // It has to go in: pulled straight out, it may meet nothing of the rest anywhere on the way. An object on a flat seat sits in
      // walls and can leave no other way: all the way out. Any other, as before: twice as far as it and its connector are long.
      if (heldIn(engine, made, after, [u, v, w], o.seat ? null : 2 * span)) {
        // On placed pegs, and held by a splinter only, as along an edge beside an earlier cut: that much the object gives up.
        const free = posts ? freedFrom(engine, scope, made, after, [u, v, w], 2 * span, (m) => read(m, o.tag), (m) => !strict || sealed(stitched(read(tidy(m), o.tag)))) : null;
        if (!free) return { connector: null, why: 'held', supportMm3: null };
        made = free;
      }
      stays = true;
    } finally {
      // Only one rest is kept at a time: of a large model each is large.
      if (!stays) scope.drop(after);
      else {
        if (holed !== base) scope.drop(holed);
        holed = after;
      }
    }
    rooms.push(hole);
    o.now = made;
    const down = w.map((q) => -q) as Vec3, connector: Connector = { kind, areaMm2: plug.area(), depthMm: depth - end, holeMm: depth, share: plug.area() / face.area(), down, ...(posts && { placed: posts.length }) };
    // It is not made to stand on a placed peg, so what it would need standing on one says nothing.
    return { connector, why: null, supportMm3: posts ? null : wayOf(read(made, o.tag), down, told(sizes)).supportMm3 };
  });
  if (!newer && rooms.length) holed = own(base.subtract(own(engine.Manifold.union(rooms))));
  if (holed !== base) {
    if (base !== B0) scope.drop(base);
    base = holed;
  }
  } finally {
    for (const c of flat) c.delete();
  }

  /* ---- the parts again ---- */
  const done = parts.map((p, i): CleanPart => {
    const mine = objects.flatMap((o, k) => (o.part === i ? [k] : []));
    const changed = i === rest ? base !== B0 : p.chosen ? mine.some((k) => objects[k]!.now !== objects[k]!.was) : !!others[i];
    // Bodies of one part that came to touch, once filled, are one solid: side by side in a file they would share edges.
    // Only what was a closed solid as it was cut can be asked to stay one: a part that the cut left with a flaw is handed on as before.
    const was = changed && sealed(stitched(p.mesh)), raw = !changed ? p.mesh : i === rest ? read(tidy(base)) : p.chosen ? (mine.length === 1 ? read(tidy(objects[mine[0]!]!.now), objects[mine[0]!]!.tag) : read(tidy(own(engine.Manifold.union(mine.map((k) => objects[k]!.now)))), objects[mine[0]!]!.tag)) : read(tidy(others[i]!.solid), others[i]!.tag), closed = was ? stitched(raw) : raw;
    // What the rest gained reaches the skin of the model along the seam, and there it comes with the skin as the model had it: that
    // of the object. The rest shows none of an object's skin that it did not show as it was cut (cleanup 2).
    const mesh = changed && fine && i === rest ? ownSkin(closed, p.mesh, parts.filter((q) => q.chosen).map((q) => q.mesh)) : closed;
    if (changed) {
      const check = checkMesh(engine, mesh), at = check.ready ? (was ? unsealedAt(mesh) : null) : (check.issues[0]?.at[0] ?? null);
      if (!check.ready || at) {
        if (p.chosen) throw new PartFailed(i);
        // Of the rest: the object nearest to where it is wrong, the smallest of those around that place.
        const near = at && objects.map((o, k) => ({ k, box: o.was.boundingBox() })).filter(({ box }) => at.every((q, j) => q >= box.min[j]! - 2 && q <= box.max[j]! + 2)).sort((a, b) => objects[a.k]!.volume - objects[b.k]!.volume)[0];
        throw new PartFailed(near ? objects[near.k]!.part : null);
      }
    }
    const list = mine.flatMap((k) => (joined[k]!.connector ? [joined[k]!.connector] : []));
    // One way up for the whole part: several bodies with a connector each are printed as they lie together.
    // Without a connector, an object with a flat seat lies on that.
    const ways = list.length ? list : mine.flatMap((k) => (objects[k]!.seat ? [{ areaMm2: objects[k]!.seatMm2, down: objects[k]!.seat! }] : []));
    const sum = ways.reduce((d, c) => d.map((q, k) => q + c.areaMm2 * c.down[k]!) as Vec3, [0, 0, 0] as Vec3), length = Math.hypot(...sum), down = length > 0 ? (sum.map((q) => q / length) as Vec3) : null;
    return {
      mesh, chosen: p.chosen, volumeMm3: changed ? volume(mesh) : p.volumeMm3, connectors: list,
      filled: i === rest ? objects.some((o) => o.filled) : mine.some((k) => objects[k]!.filled),
      why: p.chosen && !list.length ? (leave.has(i) ? 'unsafe' : (joined[mine[0]!]?.why ?? 'small')) : null,
      supportMm3: down && !list.some((c) => c.placed) ? (list.length === 1 ? joined[mine.find((k) => joined[k]!.connector)!]!.supportMm3 : wayOf(mesh, down, told(sizes)).supportMm3) : null, down,
      seat: i === rest ? objects.some((o) => o.seat) : mine.some((k) => objects[k]!.seat),
    };
  });
  if (done.some((p) => !(p.volumeMm3 > 0))) throw new MeshError('cut-failed', 'Filling and connecting would leave nothing of a part.');

  /* ---- what could be seen of a seated part is still on it ---- */
  // The parts as they are handed on, each by itself: all the skin that an object had when its seat was made is still on its part, and
  // none of it is on the rest. Else the seam would have moved: that part is made again without its seat.
  if (objects.some((o) => o.skin)) {
    const check = (i: number, mesh: Local): Local => probe?.finished?.(probe.attempt, i, mesh) ?? mesh;
    const onRest = skinBy(check(rest, seen(tidy(base)))), wasOnRest = skinBy(parts[rest]!.mesh);
    for (const i of new Set(objects.flatMap((o) => (o.skin ? [o.part] : [])))) {
      const had = new Map<number, number>(), has = skinBy(check(i, done[i]!.mesh));
      for (const o of objects) if (o.part === i && o.skin) for (const [id, a] of o.skin) had.set(id, (had.get(id) ?? 0) + a);
      let all = 0, lost = 0, moved = 0;
      for (const [id, a] of had) {
        all += a;
        lost += Math.max(0, a - (has.get(id) ?? 0));
        moved += Math.min(a, Math.max(0, (onRest.get(id) ?? 0) - (wasOnRest.get(id) ?? 0)));
      }
      if (lost > skinSlack(all) || moved > skinSlack(all)) throw new PartFailed(i);
    }
  }

  /* ---- no two parts in one place ---- */
  // Filling and connecting may not put two parts in space the two did not share as they were cut: then they would not go together.
  // What they shared as cut (a film of rounding where the model's own shells meet) stays as it was. The parts as they are handed on
  // are measured (tidied, as in the file), and only a pair of which one was changed, only where their boxes meet.
  const asCut = new Map<number, Manifold | null>(), now = new Map<number, Manifold | null>();
  const solidAt = (store: Map<number, Manifold | null>, i: number, m: Local): Manifold | null => {
    if (!store.has(i)) {
      try {
        store.set(i, solidOf(engine, own, m, []));
      } catch (e) {
        if (isFatal(e)) throw e;
        store.set(i, null); // a part that the cut left with a flaw, and that was not touched here
      }
    }
    return store.get(i)!;
  };
  const touched = parts.map((p, i) => (i === rest ? base !== B0 : p.chosen ? objects.some((o) => o.part === i && o.now !== o.was) : !!others[i]));
  for (let i = 0; i < parts.length; i++) for (let k = i + 1; k < parts.length; k++) {
    if (!touched[i] && !touched[k]) continue;
    const a = solidAt(now, i, done[i]!.mesh), b = solidAt(now, k, done[k]!.mesh);
    if (!a || !b || !meet(a.boundingBox(), b.boundingBox())) continue;
    const most = Math.min(OVERLAP_MM3, OVERLAP_SHARE * Math.min(done[i]!.volumeMm3, done[k]!.volumeMm3));
    if (newlyShared(own, a, b, [[solidAt(asCut, i, parts[i]!.mesh), solidAt(asCut, k, parts[k]!.mesh)]]) <= most) continue;
    // The smaller of the two that can still be left as it was cut is to blame; when neither can, this try as a whole.
    const blame = [i, k].filter((q) => parts[q]!.chosen && !leave.has(q)).sort((a, b) => done[a]!.volumeMm3 - done[b]!.volumeMm3)[0];
    throw new PartFailed(blame ?? null);
  }
  /* ---- no part comes apart ---- */
  // A connector or a fill may not cut a part into more pieces than it was as cut: a ring left loose around a plug is a piece of its own.
  const lumps = (m: Manifold | null): number => (m ? m.decompose().map(own).filter((q) => q.volume() > 0 && 2 * q.volume() > FILM_MM * q.surfaceArea()).length : 0);
  // A part that was whole counts as at least one body: a thin part (a plate under the film limit) that a connector thickens is
  // still one piece, not a new one.
  const bodiesBefore = (i: number): number => { const m = solidAt(asCut, i, parts[i]!.mesh); return m && m.volume() > 0 ? Math.max(1, lumps(m)) : 0; };
  for (let i = 0; i < parts.length; i++) {
    if (!touched[i] || lumps(solidAt(now, i, done[i]!.mesh)) <= bodiesBefore(i)) continue;
    throw new PartFailed(parts[i]!.chosen && !leave.has(i) ? i : null, true);
  }
  return { parts: done, unfilled, seated: objects.filter((o) => o.seat).length, failed: null, safer: false };
}

/** Cut faces that lie within this of one height are flat already: no seat, mm. */
const SEAT_FLAT_MM = 0.5;
/** A seat may give an object this share of the rest at most: more is not a seat under a skin, but the rest cut through. */
const SEAT_MOST = 0.5;
/** A seat smaller than this share of what the object covers, seen along its way out, is not worth making. */
const SEAT_LEAST = 0.25;
/** Skin of the rest that leans more than this from the plane of a seat keeps a wall behind it: as the cosine of 60 degrees. */
const SEAT_STEEP = 0.5;
/** So far outside what the object covers skin of the rest is still looked for, and slivers narrower than twice the second go, mm. */
const SEAT_NEAR_MM = 0.05, SEAT_SLIVER_MM = 0.3;
/** How much lower the plane of a seat is tried when the object would not stay closed, mm: far less than a layer. */
const SEAT_LOWER_MM = [0, 0.06, 0.13];
/** A face lies on a seat when it is this near to its plane, mm. */
const SEAT_ON_MM = 0.01;
/** A triangle smaller than this is a splinter that rounding left, and tells nothing of how the skin lies, mm2. */
const SEAT_SPECK_MM2 = 2e-3;
/**
 * What of an object lies behind the rest, on its way out, is in its way when it is more than the first, mm3, and thicker on average
 * than the second, mm. Less is where the two touch along the seam: the faces of a cut lean a little this way and that, by far less
 * than a print is exact, and by less than a third of the room around a connector.
 */
const IN_THE_WAY_MM3 = 0.02, WAY_FILM_MM = 0.04;
/** So far in front of a face the rest is looked for, to tell a face of it from a sheet without thickness, mm. */
const WAY_FRONT_MM = 0.01;
/** Skin of a part may change by this much in all without having moved: rounding, for `all` mm2 of it, mm2. */
const skinSlack = (all: number): number => 0.02 + 1e-4 * all;

/**
 * How much of a part can be seen, mm2: by the triangle of the model it came from, or, of a face that a repair made, by what it was
 * made like (`madeLike`). Faces that a cut made are not seen. (Faces that filling makes here are read as those: `seen` in `clean`.)
 */
function skinBy(mesh: Local): Map<number, number> {
  const by = new Map<number, number>();
  mesh.source.forEach((from, t) => { if (from !== -1) by.set(from, (by.get(from) ?? 0) + triangleArea(mesh.positions, mesh.indices, t)); });
  return by;
}
/**
 * The skin of a part before and after something was done to it, held against each other triangle by triangle of the model: how much
 * of what it had is no longer on it, and how much it has that it had not, mm2. A part that only got new faces inside has neither.
 */
export function skinMoved(before: Local, after: Local): { lostMm2: number; gainedMm2: number } {
  const had = skinBy(before), has = skinBy(after);
  let lostMm2 = 0, gainedMm2 = 0;
  for (const [id, a] of had) lostMm2 += Math.max(0, a - (has.get(id) ?? 0));
  for (const [id, a] of has) gainedMm2 += Math.max(0, a - (had.get(id) ?? 0));
  return { lostMm2, gainedMm2 };
}

/** Seen along the way out, what an object covers is kept on a grid of at most this many squares each way, none smaller than the second, mm. */
const WAY_GRID = 512, WAY_SQUARE_MM = 0.05;
/** So many faces of the rest are held against the object at a time: the first that are in its way end the search. */
const WAY_AT_ONCE = 256;

/**
 * Whether an object is held: pulled straight out along `w`, it meets something of `rest`. Not tried step by step, where something
 * thinner than a step could lie between two steps: every face of the rest that looks back along the way out is drawn back along it,
 * as far as the object is pulled, and the object may not lie in what that fills, but for a film where the two touch
 * (`WAY_FILM_MM`). That is all the object could ever meet, since the two do not lie in each other to start with. Only faces over what the object covers, seen along the way out, are looked at:
 * the rest is never cut up for this, however large it is. `reach`: how far the object is pulled, mm; null: all the way, until it
 * has passed everything of the rest. `take`: gets the space behind all that is in the way, one lot after another; the search goes on as
 * long as it says so.
 */
export function heldIn(engine: Engine, object: Manifold, rest: Manifold, [u, v, w]: readonly [Vec3, Vec3, Vec3], reach: number | null, take?: (space: Manifold) => boolean): boolean {
  const a = object.getMesh(), b = rest.getMesh();
  if (!a.triVerts.length || !b.triVerts.length) return false;
  // Both in the frame of the way out: along `u`, `v` and `w` for every point.
  const framed = ({ vertProperties: q, numProp }: { vertProperties: Float32Array; numProp: number }): Float64Array => {
    const out = new Float64Array((3 * q.length) / numProp);
    for (let i = 0, k = 0; i < q.length; i += numProp, k += 3) {
      const x = q[i]!, y = q[i + 1]!, z = q[i + 2]!;
      out[k] = x * u[0] + y * u[1] + z * u[2];
      out[k + 1] = x * v[0] + y * v[1] + z * v[2];
      out[k + 2] = x * w[0] + y * w[1] + z * w[2];
    }
    return out;
  };
  // The object: its box there, and which squares of a grid it covers.
  const flat = framed(a), min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < flat.length; i++) {
    if (flat[i]! < min[i % 3]!) min[i % 3] = flat[i]!;
    if (flat[i]! > max[i % 3]!) max[i % 3] = flat[i]!;
  }
  const square = Math.max(WAY_SQUARE_MM, (max[0] - min[0]) / WAY_GRID, (max[1] - min[1]) / WAY_GRID), nx = Math.floor((max[0] - min[0]) / square) + 1, ny = Math.floor((max[1] - min[1]) / square) + 1, covered = new Uint8Array(nx * ny);
  // The squares that the box of a triangle touches, and one more all around: more than it covers, never less.
  const column = (x: number): number => Math.floor((x - min[0]) / square), row = (y: number): number => Math.floor((y - min[1]) / square);
  for (let t = 0; t < a.triVerts.length; t += 3) {
    const i = 3 * a.triVerts[t]!, j = 3 * a.triVerts[t + 1]!, k = 3 * a.triVerts[t + 2]!;
    const x0 = Math.max(0, column(Math.min(flat[i]!, flat[j]!, flat[k]!)) - 1), x1 = Math.min(nx - 1, column(Math.max(flat[i]!, flat[j]!, flat[k]!)) + 1), y1 = Math.min(ny - 1, row(Math.max(flat[i + 1]!, flat[j + 1]!, flat[k + 1]!)) + 1);
    for (let y = Math.max(0, row(Math.min(flat[i + 1]!, flat[j + 1]!, flat[k + 1]!)) - 1); y <= y1; y++) covered.fill(1, y * nx + x0, y * nx + x1 + 1);
  }
  // Faces of the rest that look back along the way out, higher than the lowest point of the object, within reach of its highest, over
  // what it covers. Each is drawn back as far as the object is pulled, and no further than the object reaches.
  const far = framed(b), blocks: { corners: Vec3[]; back: number }[] = [];
  for (let t = 0; t < b.triVerts.length; t += 3) {
    const i = 3 * b.triVerts[t]!, j = 3 * b.triVerts[t + 1]!, k = 3 * b.triVerts[t + 2]!, high = Math.max(far[i + 2]!, far[j + 2]!, far[k + 2]!);
    if (!(high > min[2]) || (reach !== null && !(Math.min(far[i + 2]!, far[j + 2]!, far[k + 2]!) < max[2] + reach))) continue;
    const x0 = Math.min(far[i]!, far[j]!, far[k]!), x1 = Math.max(far[i]!, far[j]!, far[k]!), y0 = Math.min(far[i + 1]!, far[j + 1]!, far[k + 1]!), y1 = Math.max(far[i + 1]!, far[j + 1]!, far[k + 1]!);
    if (x1 < min[0] || x0 > max[0] || y1 < min[1] || y0 > max[1]) continue;
    // How it faces: the part of its normal along the way out, by its size.
    const ex = far[j]! - far[i]!, ey = far[j + 1]! - far[i + 1]!, ez = far[j + 2]! - far[i + 2]!, fx = far[k]! - far[i]!, fy = far[k + 1]! - far[i + 1]!, fz = far[k + 2]! - far[i + 2]!, along = ex * fy - ey * fx, size = Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, along);
    if (!(along < -1e-7 * size)) continue;
    // A face that leans so little that, drawn back, it fills no more than a film: where the two touch along the seam. Told face by
    // face, before any are put together: so a film beside a real lip cannot thin the lip out to a film as well.
    if (Math.min(reach ?? Infinity, high - min[2]) * (-along / size) < WAY_FILM_MM) continue;
    const g0 = Math.max(0, column(x0) - 1), g1 = Math.min(nx - 1, column(x1) + 1), h1 = Math.min(ny - 1, row(y1) + 1);
    let over = false;
    for (let y = Math.max(0, row(y0) - 1); y <= h1 && !over; y++) {
      const first = covered.indexOf(1, y * nx + g0);
      over = first >= 0 && first <= y * nx + g1;
    }
    if (!over) continue;
    const c = [b.numProp * b.triVerts[t]!, b.numProp * b.triVerts[t + 1]!, b.numProp * b.triVerts[t + 2]!];
    const back = Math.min(reach ?? Infinity, high - min[2]), corners = c.map((i) => [b.vertProperties[i]!, b.vertProperties[i + 1]!, b.vertProperties[i + 2]!] as Vec3);
    blocks.push({ corners, back });
  }
  // The first that are in the way end it; what was made for each lot is freed before the next.
  let held = false, more = !!take;
  for (let i = 0; i < blocks.length; i += WAY_AT_ONCE) {
    const hit = withSolids((own) => {
      const drawn = (corners: Vec3[], by: number): Manifold | null => {
        try {
          const block = own(engine.Manifold.hull([...corners, ...corners.map((g) => g.map((h, k) => h + by * w[k]!) as Vec3)]));
          return block.volume() > 0 ? block : null;
        } catch (e) {
          if (isFatal(e)) throw e;
          return null; // a face without size, or one that stands along the way out
        }
      };
      // What of the object lies behind such faces, piece by piece: one that has size and is not a film is in the way.
      const behind = (all: Manifold[]): Manifold | null => {
        const lies = all.length ? own(own(engine.Manifold.union(all)).intersect(object)) : null;
        return lies?.decompose().map(own).some((q) => q.volume() > IN_THE_WAY_MM3 && 2 * q.volume() > WAY_FILM_MM * q.surfaceArea()) ? lies : null;
      };
      const lot = blocks.slice(i, i + WAY_AT_ONCE).flatMap((f) => { const block = drawn(f.corners, -f.back); return block ? [{ ...f, block }] : []; }), lies = behind(lot.map((f) => f.block));
      if (!lies) return false;
      // Is the rest really there? Where faces lie on each other, a sheet without thickness can be left in a solid: a face with
      // nothing behind it. So each face that the object lies behind is asked what of the rest lies right in front of it: a good
      // share of what was put there to ask, however the face leans.
      const mine = lot.filter((f) => own(f.block.intersect(lies)).volume() > 0).flatMap((f) => { const front = drawn(f.corners, WAY_FRONT_MM); return front ? [{ ...f, front }] : []; });
      if (!mine.length) return false;
      const there = own(own(engine.Manifold.union(mine.map((f) => f.front))).intersect(rest));
      const real = mine.filter((f) => own(f.front.intersect(there)).volume() > 0.25 * f.front.volume()).map((f) => f.block);
      if (!behind(real)) return false;
      if (take) more = take(own(engine.Manifold.union(real)));
      return true;
    });
    if (hit && !more) return true;
    held ||= hit;
  }
  return held;
}

/** An object may give up at most this share of itself, and this much of its skin, mm2, to come out of the rest: a splinter, not a part of it. */
const FREED_SHARE = 0.005, FREED_SKIN_MM2 = 1, SKIN_ROUNDING_MM2 = 0.1;
/**
 * An object that is held in the rest (`heldIn`) without what holds it: the splinters of it that lie behind something of the rest on the
 * way out. Null when that is more than a little of it, when it is held still, or when it would no longer be one sound solid.
 */
function freedFrom(engine: Engine, scope: Scope, object: Manifold, rest: Manifold, frame: readonly [Vec3, Vec3, Vec3], reach: number, readIt: (m: Manifold) => Local, sound: (m: Manifold) => boolean): Manifold | null {
  const least = (1 - FREED_SHARE) * object.volume(), own = scope.own;
  // Only the last one is kept: each is as large as the object, and there can be hundreds (2026-12-28: a whole head of hair filled 4 GB).
  let less = object;
  // Skin that is gone does not come back, so it stops as soon as too much of it is. Asked after the 1st, 2nd, 4th, 8th... time, since each
  // asks the whole object (2026-12-28: hair hooked round a head lost 119 mm2, seen only after three minutes of taking away).
  const had = readIt(object);
  let gave = 0, bare = false;
  const give = (space: Manifold): boolean => {
    const was = less;
    less = own(was.subtract(space));
    const enough = less.volume() >= least; // worked out here, so that the one before is no longer needed
    if (was !== object) scope.drop(was);
    if (!enough || ++gave & (gave - 1)) return enough;
    bare = skinMoved(had, readIt(less)).lostMm2 > FREED_SKIN_MM2 + SKIN_ROUNDING_MM2;
    return !bare;
  };
  // Once it has lost too much there is no need to look for the rest of what holds it.
  if (!heldIn(engine, object, rest, frame, reach, give)) return object;
  if (bare || less.volume() < least) return null;
  // The crumbs that come loose with them go too. One with a hollow inside, which counts as a piece of its own, is left alone.
  const pieces = less.decompose().map(own).sort((a, b) => b.volume() - a.volume()), free = pieces[0];
  if (!free || pieces.some((q) => q.volume() < -HOLLOW_MM3) || !(free.volume() >= least) || skinMoved(had, readIt(free)).lostMm2 > FREED_SKIN_MM2) return null;
  return sound(free) && !heldIn(engine, free, rest, frame, reach) ? free : null;
}

/**
 * A flat seat for an object that lies in the surface like a skin (`CleanSizes.seat`). Seen along the way the object comes out, a plane
 * lies `seatMm` below the lowest point of its skin. Above the plane, what the rest has under the object goes to the object; below it,
 * what the object has goes to the rest. So the two meet in a flat face, the object is at least `seatMm` thick at its edge, and the
 * skin of both, and so the seam, stays where it was. The outer `ledgeMm` of the object stays as cut, so the seam is tight; the walls
 * of the seat stand back by `gapMm` on the side of the object, so it goes in. Skin of the rest that the seat would take (in front of
 * the object, on the far side of a thin place, or steep beside it) keeps a wall of `seatMm` behind it, and so does the seat of an
 * object beside this one (`kept`: the seats made before, with what each stands on).
 *
 * Null, and nothing changed, when: the way out is not clear; the faces are flat already; too little of a seat is left; there is no
 * material behind it; it would take most of the rest, or some of its skin; either part would come apart; or the object could no longer
 * be pulled out. 'open' when the object or the rest would no longer be a closed solid once saved: then a plane lower by `lower`, with
 * twice that more room beside the object where it reached in under the skin beside it, may do; or, with `lower` below 0, leaving it
 * what it has there.
 */
function seatOf(
  engine: Engine, own: Own, keep: (c: CrossSection) => CrossSection, object: Manifold, base: Manifold, mesh: Local, skinOf: (s: Manifold) => Local, saved: (s: Manifold) => Local, itsSkin: (s: Manifold) => Local, closed: (s: Manifold) => boolean, remade: (own: Own, s: Manifold) => Manifold | null, stitched: (m: Local) => Local,
  inside: (m: TriMesh, t: number) => boolean, sizes: CleanSizes, kept: readonly { under: Manifold; above: Manifold }[], lower: number,
): { object: Manifold; rest: Manifold; under: Manifold; above: Manifold; down: Vec3; areaMm2: number; at: number; skin: Map<number, number> } | 'open' | null {
  const w = wayFrom(mesh, inside), thick = sizes.seatMm ?? 0, { positions: p, indices: x } = mesh;
  if (!w || !(thick > 0)) return null;
  const least = w.map(Math.abs).indexOf(Math.min(...w.map(Math.abs))), e = [0, 1, 2].map((k) => Number(k === least)) as Vec3, cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const n = cross(w, e), l = Math.hypot(...n), u = n.map((q) => q / l) as Vec3, v = cross(w, u), on = (q: ArrayLike<number>, i: number, a: Vec3): number => q[3 * i]! * a[0] + q[3 * i + 1]! * a[1] + q[3 * i + 2]! * a[2];
  // What the skin of the object covers, seen along the way out; how high its cut faces lie, and how low its skin reaches.
  const outlines: [number, number][][] = [], steep: number[] = [];
  let low = Infinity, high = -Infinity, rim = Infinity, top = -Infinity, bottom = Infinity;
  mesh.source.forEach((from, t) => {
    const c = [0, 1, 2].map((k) => x[3 * t + k]!), q = c.map((i): [number, number] => [on(p, i, u), on(p, i, v)]), area = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0]), cut = from === -1 && inside(mesh, t);
    // Skin that stands upright covers nothing seen along the way out, and steep skin next to nothing: looked at again below.
    if (from !== -1 && Math.abs(area) / 2 < SEAT_STEEP * triangleArea(p, x, t)) steep.push(t);
    for (const i of c) {
      const h = on(p, i, w);
      top = Math.max(top, h);
      bottom = Math.min(bottom, h);
      if (cut) [low, high] = [Math.min(low, h), Math.max(high, h)];
      else rim = Math.min(rim, h);
    }
    if (area && !cut) outlines.push(area > 0 ? q : q.reverse());
  });
  if (!(high - low > SEAT_FLAT_MM) || rim === Infinity || !outlines.length) return null;
  const plane = rim - thick - Math.max(0, lower), covered = keep(new engine.CrossSection(outlines)), within = keep(covered.offset(-sizes.ledgeMm, 'Round'));
  if (within.isEmpty()) return null;
  const back = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0];
  const block = (c: CrossSection, from: number, to: number): Manifold => own(own(own(c.extrude(to - from)).translate([0, 0, from])).transform(back));

  // Skin of the rest that a seat as wide as the object would take: it keeps a wall behind it.
  // Only the rest right under the object is worked on: all of it only once the seat is known.
  const local = own(base.intersect(block(keep(covered.offset(SEAT_NEAR_MM, 'Round')), plane - sizes.behindMm, top + 1))), near = skinOf(local), rings = within.toPolygons(), walls: [number, number][][] = [];
  let wall = -Infinity;
  const isIn = (a: number, b: number): boolean => inRings(rings, a, b);
  near.source.forEach((from, t) => {
    if (from === -1) return; // a face that a cut or a fill made is not skin; one that a repair made before is
    const c = [0, 1, 2].map((k) => near.indices[3 * t + k]!), q = c.map((i): [number, number] => [on(near.positions, i, u), on(near.positions, i, v)]), h = c.map((i) => on(near.positions, i, w));
    // How it faces, seen along the way out: from how much smaller it looks from there.
    const flat = ((q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0])) / 2, size = triangleArea(near.positions, near.indices, t);
    if (!(size > SEAT_SPECK_MM2) || Math.max(...h) <= plane) return;
    if (flat >= SEAT_STEEP * size && !isIn((q[0]![0] + q[1]![0] + q[2]![0]) / 3, (q[0]![1] + q[1]![1] + q[2]![1]) / 3)) return;
    walls.push(around(q, thick));
    wall = Math.max(wall, ...h);
  });
  // A seat made before, beside this one: the rest keeps a wall between the two as well, not a sheet as thin as the ledges.
  for (const k of kept) {
    const by = own(k.above.intersect(block(keep(covered.offset(thick, 'Round')), plane, top + 1)));
    if (by.isEmpty()) continue;
    const { vertProperties: q, triVerts, numProp } = by.getMesh(), at = (i: number, a: Vec3): number => q[numProp * i]! * a[0] + q[numProp * i + 1]! * a[1] + q[numProp * i + 2]! * a[2];
    for (let t = 0; t < triVerts.length; t += 3) {
      const c = [triVerts[t]!, triVerts[t + 1]!, triVerts[t + 2]!];
      walls.push(around(c.map((i): [number, number] => [at(i, u), at(i, v)]), thick));
      wall = Math.max(wall, ...c.map((i) => at(i, w)));
    }
  }
  // The walls stand as high as the skin they keep; above them the seat is as wide as the object again.
  let floor = within;
  if (walls.length) {
    floor = keep(within.subtract(keep(new engine.CrossSection(walls))));
    floor = keep(keep(keep(floor.offset(-SEAT_SLIVER_MM, 'Round')).offset(SEAT_SLIVER_MM, 'Round')).simplify(0.02));
  }
  if (floor.isEmpty() || floor.area() < Math.max(1, SEAT_LEAST * covered.area())) return null;
  const inner = keep(keep(floor.offset(-sizes.gapMm, 'Round')).simplify(0.02)), lid = wall + SEAT_NEAR_MM;
  if (inner.isEmpty()) return null;
  const column = (narrow: CrossSection, wide: CrossSection): Manifold => (floor === within || lid >= top ? block(narrow, plane, top + 1) : own(block(narrow, plane, lid).add(block(wide, lid, top + 1))));

  const above = column(floor, within), taken = own(local.intersect(above)), under = block(floor, plane - sizes.behindMm, plane);
  if (taken.volume() > SEAT_MOST * base.volume()) return null;
  // Material behind it: of the rest, or of the object, which the rest then gets.
  if (own(own(under.subtract(local)).subtract(object)).volume() > Math.max(0.05, 2e-3 * under.volume())) return null;
  // Nothing of another seat, nor of what it stands on.
  if (kept.some((k) => own(k.under.intersect(above)).volume() > 0 || own(k.under.intersect(under)).volume() > 0 || own(k.above.intersect(under)).volume() > 0)) return null;
  let skin = 0;
  const lost = skinOf(taken);
  lost.source.forEach((from, t) => { if (from !== -1) skin += triangleArea(lost.positions, lost.indices, t); });
  if (skin > Math.max(0.5, 0.01 * floor.area())) return null;

  // What of the object lies under skin of the rest, beside its own, would hold it: that goes to the rest too, straight down from the
  // edge of the skin, with the gap on the side of the rest.
  const tall = (c: CrossSection): Manifold => block(c, Math.min(bottom, plane) - 1, top + 1), roomy = keep(covered.offset(SEAT_NEAR_MM, 'Round')), bulges = lower >= 0 && own(object.subtract(tall(roomy))).volume() > 0.05;
  // Not what carries skin of the object: skin that stands upright, or steep, beside what the rest of its skin covers has nothing over
  // it seen along the way out. The object keeps what stands behind such skin, as far in as a seat is thick. (Whether it then still
  // comes out is seen below.)
  let behind: Manifold | null = null;
  if (bulges && steep.length) {
    const edge = roomy.toPolygons(), out = (a: number, b: number): boolean => !inRings(edge, a, b), posts: Manifold[] = [];
    for (const t of steep) {
      const c = [0, 1, 2].map((k) => x[3 * t + k]!), q = c.map((i): [number, number] => [on(p, i, u), on(p, i, v)]);
      if (!(triangleArea(p, x, t) > SEAT_SPECK_MM2) || !(q.some(([a, b]) => out(a, b)) || out((q[0]![0] + q[1]![0] + q[2]![0]) / 3, (q[0]![1] + q[1]![1] + q[2]![1]) / 3))) continue;
      const [a, b, d] = c.map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as Vec3) as [Vec3, Vec3, Vec3], face = cross(b.map((h, k) => h - a[k]!) as Vec3, d.map((h, k) => h - a[k]!) as Vec3), size = Math.hypot(...face);
      try {
        const post = own(engine.Manifold.hull([a, b, d, ...[a, b, d].map((g) => g.map((h, k) => h - (thick * face[k]!) / size) as Vec3)]));
        if (post.volume() > 0) posts.push(post);
      } catch (e) {
        if (isFatal(e)) throw e;
        /* a triangle without size */
      }
    }
    if (posts.length) behind = own(object.intersect(own(engine.Manifold.union(posts))));
  }
  const trimmed = bulges ? own(object.intersect(tall(covered))) : object, mine = behind ? own(trimmed.add(behind)) : trimmed;
  const beyond = bulges ? own(object.subtract(tall(keep(covered.offset(sizes.gapMm + 2 * lower, 'Round'))))) : null, outside = beyond && behind ? own(beyond.subtract(behind)) : beyond;
  const below = block(within, Math.min(bottom, plane) - 1, plane), stays = own(mine.subtract(below)), given = own(mine.intersect(below)), gives = outside ? own(given.add(outside)) : given, gains = own(local.intersect(column(inner, floor === within ? inner : keep(within.offset(-sizes.gapMm, 'Round')))));
  if (gains.volume() + gives.volume() < 0.05) return null;
  const real = (m: Manifold): boolean => 2 * m.volume() > FILM_MM * m.surfaceArea();
  const bodies = bodiesOf(own, own(stays.add(gains))).sort((a, b) => b.volume() - a.volume()), made = bodies[0];
  if (!made || bodies.slice(1).some(real)) return null;
  // All of the object above the plane is still on it.
  const was = stays.volume(), gone = own(stays.subtract(made)).volume();
  if (!Number.isFinite(gone) || gone > Math.min(0.05 + 0.005 * was, 0.1 * was)) return null;
  const rest = own(own(base.subtract(above)).add(gives));
  if (piecesOf(own, rest) > piecesOf(own, base)) return null;
  // What could be seen of the object is still on it, held against the object as it came here, triangle by triangle of the model:
  // not against what was left of it once it was freed. And none of its skin is on what it gives to the rest. Skin of the rest that
  // the object would take was looked at above.
  const had = skinBy(mesh), flat = saved(made), all = [...had.values()].reduce((n, a) => n + a, 0);
  if (skinMoved(mesh, flat).lostMm2 > skinSlack(all)) return null;
  if (!gives.isEmpty()) {
    const handed = itsSkin(gives);
    let moved = 0;
    handed.source.forEach((from, t) => { if (from !== -1) moved += triangleArea(handed.positions, handed.indices, t); });
    if (moved > skinSlack(all)) return null;
  }
  // It has to come out: it sits in walls and can leave only straight out. Pulled that way, all the way until it has passed
  // everything of the rest that lies in front of it, it may meet nothing: not the walls, not a lip thinner than a hair, and not a
  // roof further out.
  // Asked last: it costs the most.
  // Only what was a closed solid as it was cut can be asked to stay one.
  if (sealed(stitched(mesh)) && !sealed(stitched(flat))) return 'open';
  // And the rest is handed on as it would be saved, so that nothing a later cut could open is left in it.
  const whole = closed(base) ? remade(own, rest) : rest;
  if (!whole) return 'open';
  if (heldIn(engine, made, whole, [u, v, w], null)) return null;
  return { object: made, rest: whole, under, above, down: w.map((q) => -q) as Vec3, areaMm2: inner.area(), at: plane, skin: had };
}

/** Whether a place lies inside outlines, such as those of a section. */
function inRings(rings: readonly (readonly (readonly [number, number])[])[], a: number, b: number): boolean {
  let yes = false;
  for (const ring of rings) for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
    const [ax, ay] = ring[i]!, [bx, by] = ring[k]!;
    if ((ay > b) !== (by > b) && a < ax + ((b - ay) * (bx - ax)) / (by - ay)) yes = !yes;
  }
  return yes;
}

/** The outline of a triangle made wider by `by` all around, with its corners cut: counter-clockwise. */
function around(q: readonly [number, number][], by: number): [number, number][] {
  const points: [number, number][] = [];
  for (const [a, b] of q) for (let k = 0; k < 8; k++) points.push([a + by * Math.cos((Math.PI * (2 * k + 1)) / 8) / Math.cos(Math.PI / 8), b + by * Math.sin((Math.PI * (2 * k + 1)) / 8) / Math.cos(Math.PI / 8)]);
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const c of list) {
      while (out.length >= 2 && turn(out.at(-2)!, out.at(-1)!, c) <= 0) out.pop();
      out.push(c);
    }
    return out.slice(0, -1);
  };
  return [...half(points), ...half([...points].reverse())];
}

/** How many pieces a solid is in, not counting films of rounding. */
function piecesOf(own: Own, m: Manifold): number {
  return m.decompose().map(own).filter((q) => q.volume() > 0 && 2 * q.volume() > FILM_MM * q.surfaceArea()).length;
}

/**
 * The slant between a connector and the edge of its face: all around the connector, from `far` below the face at its wall, out and up at 45
 * degrees (seen along the way out) until it meets the face. So the object rests on nothing but its connector and still needs no support.
 * `object`: what the object gains of the rest. `rest`: what the rest loses: the same where the slant ends, deeper by the gap further in.
 */
function slantOf(engine: Engine, own: Own, { positions: p, indices: x, source }: Local, inside: (m: TriMesh, t: number) => boolean, [u, v, w]: [Vec3, Vec3, Vec3], plug: CrossSection, far: number, high: number, gapMm: number, ledgeMm: number): { object: Manifold; rest: Manifold } | null {
  const mesh = { positions: p, indices: x }, on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
  // The face as seen along the way out: for a place on it, how high it lies there.
  const flat: number[] = [];
  source.forEach((s, t) => {
    if (s !== -1 || !inside(mesh, t)) return;
    for (let k = 0; k < 3; k++) flat.push(on(x[3 * t + k]!, u), on(x[3 * t + k]!, v), on(x[3 * t + k]!, w));
  });
  const heightAt = (a: number, b: number): number | null => {
    let best: number | null = null;
    for (let i = 0; i < flat.length; i += 9) {
      const ax = flat[i]!, ay = flat[i + 1]!, ux = flat[i + 3]! - ax, uy = flat[i + 4]! - ay, vx = flat[i + 6]! - ax, vy = flat[i + 7]! - ay, d = ux * vy - uy * vx;
      if (!d) continue;
      const g = ((a - ax) * vy - (b - ay) * vx) / d, h = (ux * (b - ay) - uy * (a - ax)) / d;
      if (g < -1e-6 || h < -1e-6 || g + h > 1 + 1e-6) continue;
      const z = flat[i + 2]! + g * (flat[i + 5]! - flat[i + 2]!) + h * (flat[i + 8]! - flat[i + 2]!);
      if (best === null || z < best) best = z;
    }
    return best;
  };
  const slope = gapMm * Math.SQRT2, ledge = Math.min(ledgeMm, far), least = 0.02;
  const lean: [number, number][] = [[-least, -far - least], [far, 0], [far, high], [-least, high]];
  const back: [number, number][] = [[-least, -far - slope - least], [far - ledge, -ledge - slope], [far, 0], [far, high], [-least, high]];
  const object: Manifold[] = [], rest: Manifold[] = [];
  for (const outline of plug.toPolygons()) {
    // Points all along the wall, near enough to each other to follow the face, each with the way out of the connector.
    const points: { at: [number, number]; out: [number, number]; h: number }[] = [];
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length]!, [zx, zy] = outline[(i + outline.length - 1) % outline.length]!, l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / 0.5));
      if (!l) return;
      const mine: [number, number] = [(by - ay) / l, -(bx - ax) / l], lz = Math.hypot(ax - zx, ay - zy) || 1, corner: [number, number] = [mine[0] + (ay - zy) / lz, mine[1] - (ax - zx) / lz], lc = Math.hypot(...corner);
      for (let k = 0; k < n; k++) {
        const at: [number, number] = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n], h = heightAt(...at);
        if (h !== null) points.push({ at, out: k || lc < 0.3 ? mine : [corner[0] / lc, corner[1] / lc], h });
      }
    });
    const section = ({ at, out, h }: (typeof points)[number], profile: [number, number][]): Vec3[] => profile.map(([by, up]) => [0, 1, 2].map((k) => (at[0] + by * out[0]) * u[k]! + (at[1] + by * out[1]) * v[k]! + (h + up) * w[k]!) as Vec3);
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length]!;
      if (a === b || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 1.5) return; // a stretch of wall under no face
      // Both or neither: the room in the rest always goes with what the object gains.
      try {
        const mine = own(engine.Manifold.hull([...section(a, lean), ...section(b, lean)])), its = own(engine.Manifold.hull([...section(a, back), ...section(b, back)]));
        if (mine.volume() > 0 && its.volume() > 0) {
          object.push(mine);
          rest.push(its);
        }
      } catch (e) {
        if (isFatal(e)) throw e;
        /* two points at one place */
      }
    });
  }
  return object.length ? { object: own(engine.Manifold.union(object)), rest: own(engine.Manifold.union(rest)) } : null;
}

/** The section of a connector inside `room`. `auto`: what does not fit becomes a plug; else null. */
function sectionOf(engine: Engine, keep: (c: CrossSection) => CrossSection, room: CrossSection, kind: Exclude<ConnectorKind, 'auto' | 'none'>, { widthsMm }: CleanSizes, auto: boolean): { kind: Exclude<ConnectorKind, 'auto' | 'none'>; section: CrossSection; widthMm: number } | null {
  const plug = { kind: 'plug' as const, section: room, widthMm: 0 };
  if (kind === 'plug') return plug;
  const deg = turnOf(room), turned = keep(room.rotate(-deg)), { min, max } = turned.bounds(), long = max[0]! - min[0]!, wide = max[1]! - min[1]!;
  const rect = (w: number, h: number, cx: number, cy: number): CrossSection => keep(keep(engine.CrossSection.square([w, h], true)).translate([cx, cy]));
  if (kind === 'bars') {
    if (auto && long < LONG * wide) return plug;
    // Along its length, a third of its width, in pieces short enough to follow a bend.
    const across = Math.max(Math.min(2, wide), wide / 3), n = Math.max(1, Math.min(4, Math.round(long / Math.max(12, 2.5 * wide)))), between = across, each = (0.85 * long - (n - 1) * between) / n;
    if (!(each > 0)) return auto ? plug : null;
    const bars = Array.from({ length: n }, (_, i) => rect(each, across, (min[0]! + max[0]!) / 2 + (i - (n - 1) / 2) * (each + between), middleAt(keep, turned, (min[0]! + max[0]!) / 2 + (i - (n - 1) / 2) * (each + between), each, (min[1]! + max[1]!) / 2)));
    const section = keep(keep(keep(engine.CrossSection.union(bars)).rotate(deg)).intersect(room));
    return section.area() >= Math.min(4, 0.2 * room.area()) ? { kind, section, widthMm: across } : auto ? plug : null;
  }
  // A square peg in the middle of the face, the widest that lies wholly on it.
  let cx = 0, cy = 0, area = 0;
  for (const poly of turned.toPolygons()) for (let i = 0; i < poly.length; i++) {
    const [a, b] = poly[i]!, [c, d] = poly[(i + 1) % poly.length]!, f = a * d - c * b;
    area += f / 2;
    cx += ((a + c) * f) / 6;
    cy += ((b + d) * f) / 6;
  }
  if (!area) return auto ? plug : null;
  for (const width of widthsMm) {
    const square = rect(width, width, cx / area, cy / area);
    if (keep(square.subtract(turned)).area() < 1e-3 * width * width) return { kind, section: keep(square.rotate(deg)), widthMm: width };
  }
  return auto ? plug : null;
}

/** How far the long axis of a shape is turned from x, degrees: from how its outline is spread. */
function turnOf(room: CrossSection): number {
  const points = room.toPolygons().flat();
  let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
  for (const [a, b] of points) {
    mx += a / points.length;
    my += b / points.length;
  }
  for (const [a, b] of points) {
    xx += (a - mx) * (a - mx);
    xy += (a - mx) * (b - my);
    yy += (b - my) * (b - my);
  }
  return (Math.atan2(2 * xy, xx - yy) / 2) * (180 / Math.PI);
}

/** A square peg placed where the rest has room: its section seen along the way out, and the lowest and the highest place of the face over it. */
interface Post { section: CrossSection; low: number; high: number }
/** A face is looked at from places this far apart, mm, and from at most so many along a side. */
const PLACE_MM = 0.5, PLACE_MOST = 400;
/** Where a ray into the rest starts, under the face, mm: clear of the face itself. */
const UNDER_MM = 0.01;
/** Two pegs stand at least this many times their width apart, and this much room to spare all round is enough for each, mm. */
const APART = 2, SPARE_MM = 1;
/**
 * Where a face has room behind it for square pegs, the best first: for each width, two of them where the face is long (`LONG`), else one.
 * `outlines`, `heights`: the triangles of the face seen along the way out, and how high their corners lie. `deg`: the pegs are turned so.
 * `deepOf`: how deep the hole of a peg of some width is. `behind`: how far the rest goes on below a place, straight back, up to a limit.
 *
 * A peg has room where the face covers it with a wall all around, rises and falls there by no more than half its width, and has the
 * rest under it down to the floor of the hole and a wall more. One stands as far from the edge of all such places as it can: in the
 * middle of a leg over a sole. Two stand in the first and in the last third of them, each in the middle of what is `SPARE_MM` clear of
 * that edge there: far apart they hold better than each at its very best place, which would be next to the other.
 */
function placesFor(outlines: readonly [number, number][][], heights: readonly number[][], deg: number, widthsMm: readonly number[], deepOf: (width: number) => number, wallMm: number, behind: (at: [number, number], h: number, far: number) => number): { widthMm: number; places: { at: [number, number]; low: number; high: number }[] }[] {
  const turn = (deg * Math.PI) / 180, [c, s] = [Math.cos(turn), Math.sin(turn)], turned = outlines.map((q) => q.map(([a, b]): [number, number] => [c * a + s * b, c * b - s * a]));
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  for (const q of turned) for (const at of q) for (let k = 0; k < 2; k++) [min[k], max[k]] = [Math.min(min[k]!, at[k]!), Math.max(max[k]!, at[k]!)];
  const long = max[0]! - min[0]!, wide = max[1]! - min[1]!, step = Math.max(PLACE_MM, long / PLACE_MOST, wide / PLACE_MOST), nx = Math.floor(long / step) + 1, ny = Math.floor(wide / step) + 1;
  // How high the face lies at each place of a grid: the lowest, where it lies over itself.
  const high = new Float64Array(nx * ny).fill(Infinity);
  turned.forEach((q, t) => {
    const [[ax, ay], [bx, by], [ex, ey]] = q as [[number, number], [number, number], [number, number]], [ha, hb, he] = heights[t] as [number, number, number], d = (bx - ax) * (ey - ay) - (ex - ax) * (by - ay);
    if (!d) return;
    const first = (k: number): number => Math.max(0, Math.ceil((Math.min(q[0]![k]!, q[1]![k]!, q[2]![k]!) - min[k]!) / step)), last = (k: number, n: number): number => Math.min(n - 1, Math.floor((Math.max(q[0]![k]!, q[1]![k]!, q[2]![k]!) - min[k]!) / step));
    for (let j = first(1); j <= last(1, ny); j++) for (let i = first(0); i <= last(0, nx); i++) {
      const x = min[0]! + i * step, y = min[1]! + j * step, g = ((x - ax) * (ey - ay) - (ex - ax) * (y - ay)) / d, h = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
      if (g >= -1e-9 && h >= -1e-9 && g + h <= 1 + 1e-9) high[j * nx + i] = Math.min(high[j * nx + i]!, ha + g * (hb - ha) + h * (he - ha));
    }
  });
  const place = (n: number): [number, number] => { const x = min[0]! + (n % nx) * step, y = min[1]! + Math.floor(n / nx) * step; return [c * x - s * y, s * x + c * y]; };
  // How low the rest goes on under each place, as far as it matters.
  const far = Math.max(...widthsMm.map((w) => deepOf(w) + wallMm + w / 2)) + 1, under = Float64Array.from(high, (h, n) => (h < Infinity ? h - UNDER_MM - behind(place(n), h - UNDER_MM, far) : Infinity));
  const out: { widthMm: number; places: { at: [number, number]; low: number; high: number }[] }[] = [], ones: typeof out = [];
  for (const widthMm of widthsMm) {
    const r = Math.ceil((widthMm / 2 + wallMm) / step - 1e-9), deep = deepOf(widthMm) + wallMm, room = new Float64Array(nx * ny);
    // What a peg covers with its wall around it, round at the corners, from its middle. As fine as the grid: the hole itself is looked over later.
    const cover: [number, number][] = [], beyond = (i: number): number => Math.max(0, Math.abs(i) * step - widthMm / 2);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(beyond(i), beyond(j)) < wallMm) cover.push([i, j]);
    const span = (n: number): [number, number] | null => {
      const x = n % nx, y = Math.floor(n / nx);
      if (x < r || y < r || x + r >= nx || y + r >= ny) return null;
      let low = Infinity, top = -Infinity, floor = -Infinity;
      for (const [i, j] of cover) {
        const k = (y + j) * nx + x + i;
        if (high[k] === Infinity) return null;
        [low, top, floor] = [Math.min(low, high[k]!), Math.max(top, high[k]!), Math.max(floor, under[k]!)];
      }
      return top - low <= widthMm / 2 && floor <= low - deep ? [low, top] : null;
    };
    // How far each place with room lies from the nearest without: over the grid forth and back.
    for (let n = 0; n < room.length; n++) room[n] = span(n) ? Infinity : 0;
    const reach = (n: number, i: number, j: number, by: number): void => { const x = (n % nx) + i, y = Math.floor(n / nx) + j; room[n] = Math.min(room[n]!, (x < 0 || y < 0 || x >= nx || y >= ny ? 0 : room[y * nx + x]!) + by); };
    for (let n = 0; n < room.length; n++) for (const [i, j, by] of [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]] as const) reach(n, i, j, by);
    for (let n = room.length - 1; n >= 0; n--) for (const [i, j, by] of [[1, 0, 1], [0, 1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2]] as const) reach(n, i, j, by);
    const all = [...room.keys()].filter((n) => room[n]! > 0);
    if (!all.length) continue;
    // Of places as far inside as each other, the one nearest to the middle of them.
    const best = (list: readonly number[], enough = Infinity): { at: [number, number]; low: number; high: number } => {
      const most = Math.min(enough / step, list.reduce((m, n) => Math.max(m, room[n]!), 0)), top = list.filter((n) => room[n]! > most - 0.5), mx = top.reduce((a, n) => a + (n % nx), 0) / top.length, my = top.reduce((a, n) => a + Math.floor(n / nx), 0) / top.length;
      const n = top.reduce((a, b) => (Math.hypot((b % nx) - mx, Math.floor(b / nx) - my) < Math.hypot((a % nx) - mx, Math.floor(a / nx) - my) ? b : a)), [low, high_] = span(n)!;
      return { at: place(n), low, high: high_ };
    };
    ones.push({ widthMm, places: [best(all)] });
    const [from, to] = all.reduce(([a, b], n) => [Math.min(a, n % nx), Math.max(b, n % nx)], [nx, 0]), third = (to - from) / 3;
    if (long >= LONG * wide && third * step >= APART * widthMm) out.push({ widthMm, places: [best(all.filter((n) => n % nx <= from + third), SPARE_MM), best(all.filter((n) => n % nx >= to - third), SPARE_MM)] });
  }
  return [...out, ...ones];
}

/** The middle of a shape across, where a piece of it along x lies. */
function middleAt(keep: (c: CrossSection) => CrossSection, shape: CrossSection, x: number, long: number, usual: number): number {
  const piece = keep(shape.intersect([[[x - long / 2, -1e6], [x + long / 2, -1e6], [x + long / 2, 1e6], [x - long / 2, 1e6]]]));
  if (piece.isEmpty()) return usual;
  const { min, max } = piece.bounds();
  return (min[1]! + max[1]!) / 2;
}

/** Whether two boxes have room in common. */
/**
 * Space two solids share that was not shared before: by no pair of `before` (solids that may be missing, or not meet). The place
 * itself is compared, not how much: a new collision is found also where a film that was there went.
 */
function newlyShared(own: Own, a: Manifold, b: Manifold, before: readonly (readonly [Manifold | null, Manifold | null])[]): number {
  let s = own(a.intersect(b));
  if (s.isEmpty()) return 0;
  const box = s.boundingBox();
  for (const [p, q] of before) if (p && q && meet(boxOf(p), boxOf(q)) && meet(box, boxOf(p)) && meet(box, boxOf(q))) s = own(s.subtract(sharedOf(own, p, q)));
  return s.volume();
}
/** What two solids share, worked out once: the same pair of shells is held against many pairs of parts. */
const shared = new WeakMap<Manifold, WeakMap<Manifold, Manifold>>();
function sharedOf(own: Own, p: Manifold, q: Manifold): Manifold {
  let of = shared.get(p);
  if (!of) shared.set(p, (of = new WeakMap()));
  let s = of.get(q);
  if (!s) of.set(q, (s = own(p.intersect(q))));
  return s;
}

/** The box of a solid, asked of the library once: with many shells, asking again for every pair costs more than the check. */
const boxes = new WeakMap<Manifold, Box>();
type Box = { min: ArrayLike<number>; max: ArrayLike<number> };
function boxOf(s: Manifold): Box {
  let b = boxes.get(s);
  if (!b) boxes.set(s, (b = s.boundingBox()));
  return b;
}

/**
 * Do parts cut from `whole` lie in one another where the shells of `whole` did not, by more than rounding: then the cut made two parts
 * share space, and they would not go together. Where shells of the model already met or overlapped (a film of rounding where painted
 * pieces touch) is as it was, and not the cut's doing: the check of the model on opening reports shells that do more than touch.
 * A part that cannot be made a solid cannot be measured, and is never taken as fine: that throws.
 */
/**
 * Does a part changed in place (`before` → `after`, such as an enhanced one) take up space of any of `others` that it did not take
 * before, by more than rounding: then it would no longer go together with them.
 */
export function growsInto(engine: Engine, before: Local, after: Local, others: readonly Local[]): boolean {
  return withSolids((own) => {
    const was = solidOf(engine, own, before, []), now = solidOf(engine, own, after, []), box = boxOf(now), size = now.volume();
    return others.some((o) => {
      const other = solidOf(engine, own, o, []);
      if (!meet(box, boxOf(other))) return false;
      return newlyShared(own, now, other, [[was, other]]) > Math.min(OVERLAP_MM3, OVERLAP_SHARE * Math.min(size, other.volume()));
    });
  });
}

export function overlapping(engine: Engine, whole: Local, parts: readonly Local[]): boolean {
  return withSolids((own) => {
    const solid = (m: Local): Manifold => {
      try {
        return solidOf(engine, own, m, []);
      } catch (e) {
        if (isFatal(e)) throw e; // the library itself: said as it is, so the app can start it again
        throw new MeshError('cut-failed', 'The parts could not be checked against each other. Split the model another way.');
      }
    };
    const shells = solid(whole).decompose().map(own), solids = parts.map(solid), before: [Manifold, Manifold][] = [];
    // Shells sorted along x, so each is only held against those whose boxes can reach it: many small shells stay quick.
    const order = shells.map((q, i) => ({ q, box: boxOf(q), i })).sort((a, b) => a.box.min[0]! - b.box.min[0]!);
    for (let i = 0; i < order.length; i++) for (let k = i + 1; k < order.length && order[k]!.box.min[0]! < order[i]!.box.max[0]!; k++) if (meet(order[i]!.box, order[k]!.box)) before.push([order[i]!.q, order[k]!.q]);
    // Each pair judged by itself, as after filling: slivers of rounding along many seams do not add up to a collision.
    const volumes = solids.map((q) => q.volume());
    for (let i = 0; i < solids.length; i++) for (let k = i + 1; k < solids.length; k++) {
      if (!meet(boxOf(solids[i]!), boxOf(solids[k]!))) continue;
      if (newlyShared(own, solids[i]!, solids[k]!, before) > Math.min(OVERLAP_MM3, OVERLAP_SHARE * Math.min(volumes[i]!, volumes[k]!))) return true;
    }
    return false;
  });
}

function meet(a: { min: ArrayLike<number>; max: ArrayLike<number> }, b: { min: ArrayLike<number>; max: ArrayLike<number> }): boolean {
  return [0, 1, 2].every((k) => a.min[k]! < b.max[k]! && b.min[k]! < a.max[k]!);
}

/** The bodies of a solid, each for itself; all in one when it has hollow spaces, which belong to the body around them. */
function bodiesOf(own: Own, m: Manifold): Manifold[] {
  const all = m.decompose().map(own);
  return all.some((q) => q.volume() < 0) ? [m] : all;
}

/** The way an object leaves the rest: away from the faces that this cut made on it. Null when they face every way alike, or there are none. */
function wayFrom(mesh: Local, inside: (m: TriMesh, t: number) => boolean): Vec3 | null {
  const { positions: p, indices: x, source } = mesh, sum: Vec3 = [0, 0, 0];
  let all = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t] !== -1 || !inside(mesh, t)) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) sum[k]! -= n[k]!;
    all += Math.hypot(...n);
  }
  const l = Math.hypot(...sum);
  return l > 0.02 * all ? (sum.map((q) => q / l) as Vec3) : null;
}

/**
 * A part as it will be once saved: points that lie at one place (as numbers of a file are that) are one point, and what that leaves
 * without size goes: triangles with two corners at one place, and pairs of triangles that lie back to back on the same three points.
 * `caps`: triangles without size along a seam go too, where the part is not closed otherwise (`uncapped`; cleanup 2).
 */
export function stitch(mesh: Local, caps: boolean): Local {
  const { positions: p, indices: x, source } = mesh, { of: id, first } = placesOf(p), n = first.length, gone = new Uint8Array(source.length);
  // The triangles of the same three points: the first two, and how many.
  const pairs = new Pairs(2 * source.length), faces = new Pairs(source.length), one: number[] = [], two: number[] = [], many: number[] = [];
  let names = 0;
  for (let t = 0; t < source.length; t++) {
    const a = id[x[3 * t]!]!, b = id[x[3 * t + 1]!]!, c = id[x[3 * t + 2]!]!;
    if (a === b || b === c || c === a) gone[t] = 1;
    else {
      const low = Math.min(a, b, c), high = Math.max(a, b, c);
      let pair = pairs.get(low, high);
      if (pair < 0) pairs.set(low, high, pair = names++);
      const face = faces.get(pair, a + b + c - low - high);
      if (face < 0) { faces.set(pair, a + b + c - low - high, one.length); one.push(t); two.push(-1); many.push(1); }
      else if (++many[face]! === 2) two[face] = t;
    }
  }
  // Back to back: the same three points, one turning each way.
  const turn = (t: number): boolean => { const [a, b, c] = [id[x[3 * t]!]!, id[x[3 * t + 1]!]!, id[x[3 * t + 2]!]!], low = Math.min(a, b, c); return (low === a ? b < c : low === b ? c < a : a < b); };
  one.forEach((t, i) => { if (many[i] === 2 && turn(t) !== turn(two[i]!)) gone[t] = gone[two[i]!] = 1; });
  // A closed sheet without thickness, which only shows once its points are one: it goes too.
  const group = Int32Array.from(source.keys()), top = (t: number): number => { while (group[t] !== t) t = group[t] = group[group[t]!]!; return t; }, by = new Pairs(1.5 * source.length);
  for (let t = 0; t < source.length; t++) {
    if (gone[t]) continue;
    for (let k = 0; k < 3; k++) {
      const a = id[x[3 * t + k]!]!, b = id[x[3 * t + (k + 1) % 3]!]!, other = by.get(Math.min(a, b), Math.max(a, b));
      if (other < 0) by.set(Math.min(a, b), Math.max(a, b), t);
      else group[top(t)] = top(other);
    }
  }
  const size = new Map<number, [number, number]>();
  for (let t = 0; t < source.length; t++) {
    if (gone[t]) continue;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], sum = size.get(top(t)) ?? [0, 0];
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    sum[0] += (p[a]! * nx + p[a + 1]! * ny + p[a + 2]! * nz) / 6;
    sum[1] += Math.hypot(nx, ny, nz) / 2;
    size.set(top(t), sum);
  }
  for (let t = 0; t < source.length; t++) {
    const [v, area] = size.get(top(t)) ?? [1, 0];
    if (!gone[t] && isFilm(v, area)) gone[t] = 1;
  }
  if (n === id.length && !gone.includes(1)) return mesh;
  const keep = [...source.keys()].filter((t) => !gone[t]);
  const made = { positions: pointsAt(p, first), indices: Uint32Array.from(keep.flatMap((t) => [id[x[3 * t]!]!, id[x[3 * t + 1]!]!, id[x[3 * t + 2]!]!])), source: Int32Array.from(keep, (t) => source[t]!), ...(mesh.shown && { shown: Int32Array.from(keep, (t) => mesh.shown![t]!) }) };
  return (caps && uncapped(made)) || made;
}

/**
 * A part made anew, showing only skin of its own: a triangle that is shown as one that `asCut` (the part as it was cut) did not show
 * and one of `others` did, is shown as the skin of `asCut` nearest to it instead. The same mesh when there is none such.
 */
function ownSkin(mesh: Local, asCut: Local, others: readonly Local[]): Local {
  const mine = new Set<number>(), theirs = new Set<number>();
  for (const s of asCut.source) if (s >= 0) mine.add(s);
  for (const o of others) for (const s of o.source) if (s >= 0 && !mine.has(s)) theirs.add(s);
  if (!mesh.source.some((s) => theirs.has(s))) return mesh;
  const from = [...asCut.source.keys()].filter((t) => asCut.source[t]! >= 0);
  if (!from.length) return mesh;
  const { positions: q, indices: y } = asCut, tree = new TriTree(q, Uint32Array.from(from.flatMap((t) => [y[3 * t]!, y[3 * t + 1]!, y[3 * t + 2]!]))), { positions: p, indices: x } = mesh;
  const source = mesh.source.map((s, t) => {
    if (!theirs.has(s)) return s;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], cx = (p[a]! + p[b]! + p[c]!) / 3, cy = (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, cz = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
    const far = tree.nearest(cx, cy, cz), reach = far * (1 + 1e-6) + 1e-6;
    let best = -1, least = Infinity;
    tree.query(cx - reach, cy - reach, cz - reach, cx + reach, cy + reach, cz + reach, (i) => {
      const o = from[i]!, d = toTriangle(q, 3 * y[3 * o]!, 3 * y[3 * o + 1]!, 3 * y[3 * o + 2]!, cx, cy, cz);
      if (d < least || (d === least && o < best)) [best, least] = [o, d];
    });
    return best < 0 ? s : asCut.source[best]!;
  });
  return { ...mesh, source };
}

/** Points nearer than this are at one place, and a triangle lower than this over its longest side has its three on one line: what rounding leaves, mm. */
const CAP_MM = 1e-4;

/**
 * Where points that were apart came to lie at one place or on one line, as rounding leaves them along a seam, the triangles between them
 * have no size: such a triangle lies with its longest side on its two others, and so on the sides of the triangles next to it. By where
 * its points are, the part is not closed there. Points at one place become one; a triangle without size goes, and the triangle across its
 * longest side is divided at the point between. Null when the part is closed as it is, or would not be closed after this.
 *
 * Only shells that are not closed are worked on. A shell that is closed by itself stays triangle for triangle, however thin: a hollow
 * the part is meant to keep (`HOLLOW_MM3`) may be thinner than `CAP_MM`, and its two sides would become one and go. And whatever was
 * worked on, every such hollow has to be there after: null when one would be lost.
 */
function uncapped(mesh: Local): Local | null {
  if (sealed(mesh)) return null;
  const { shell, shells, open, nonManifold, flipped } = edges(mesh.indices), faulty = new Uint8Array(shells);
  for (const h of [...open, ...nonManifold, ...flipped]) faulty[shell[Math.floor(h / 3)]!] = 1;
  // Not closed for a reason that no edge shows: then nothing can be said to be sound.
  if (!faulty.includes(1)) faulty.fill(1);
  const mend = (t: number): boolean => faulty[shell[t]!] === 1;
  const { positions: p } = mesh, n = p.length / 3, far = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  const one = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (one[i] !== i) i = one[i] = one[one[i]!]!; return i; };
  for (let i = 0; i < mesh.indices.length; i += 3) for (let k = 0; mend(i / 3) && k < 3; k++) {
    const a = top(mesh.indices[i + k]!), b = top(mesh.indices[i + ((k + 1) % 3)]!);
    if (a !== b && far(a, b) < CAP_MM) one[Math.max(a, b)] = Math.min(a, b);
  }
  // A sound shell keeps its own points, also one that a point of a faulty shell came to lie on.
  const x = Array.from(mesh.indices, (v, i) => (mend(Math.floor(i / 3)) ? top(v) : v)), from = Array.from(mesh.source), sound = from.map((_, t) => !mend(t)), alive = from.map((_, t) => x[3 * t] !== x[3 * t + 1] && x[3 * t + 1] !== x[3 * t + 2] && x[3 * t + 2] !== x[3 * t]), at = new Pairs(3 * from.length);
  const sides = (t: number, each: (a: number, b: number) => void): void => { for (let k = 0; k < 3; k++) each(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!); };
  const drop = (t: number): void => { alive[t] = false; sides(t, (a, b) => { if (at.get(a, b) === t) at.set(a, b, -1); }); };
  /** Takes a triangle in, unless it lies back to back with one that is there: then both go. */
  const put = (t: number): void => {
    const back = at.get(x[3 * t + 1]!, x[3 * t]!);
    if (back >= 0 && alive[back] && [0, 1, 2].some((k) => x[3 * back + k] === x[3 * t + 2])) {
      drop(back);
      alive[t] = false;
    } else sides(t, (a, b) => at.set(a, b, t));
  };
  for (let t = 0; t < from.length; t++) if (alive[t] && !sound[t]) put(t);
  // What dividing makes is looked at again: it can lie on the same line. Never more often than there are triangles to begin with.
  for (let t = 0, most = 2 * from.length; t < from.length && t < most; t++) {
    if (!alive[t] || sound[t]) continue;
    let long = 0, k = 0;
    for (let i = 0; i < 3; i++) {
      const l = far(x[3 * t + i]!, x[3 * t + ((i + 1) % 3)]!);
      if (l > long) [long, k] = [l, i];
    }
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, c = x[3 * t + ((k + 2) % 3)]!;
    if (2 * triangleArea(p, Uint32Array.of(a, b, c), 0) >= CAP_MM * long) continue;
    const u = at.get(b, a);
    if (u < 0 || u === t || !alive[u]) continue;
    const i = [0, 1, 2].find((q) => x[3 * u + q] === b && x[3 * u + ((q + 1) % 3)] === a);
    if (i === undefined) continue;
    const d = x[3 * u + ((i + 2) % 3)]!;
    drop(t);
    drop(u);
    // Back to back with the triangle across: both go.
    if (d === c) continue;
    for (const corners of [[b, c, d], [c, a, d]]) {
      x.push(...corners);
      from.push(from[u]!);
      alive.push(true);
      put(from.length - 1);
    }
  }
  const made = survivingFaces(p, x, from, alive);
  if (!sealed(made)) return null;
  const [were, space] = hollowsOf(mesh), [are, left] = hollowsOf(made);
  return are >= were && left <= (1 - SAME) * space ? made : null;
}

export function survivingFaces(positions: Float32Array, x: number[], from: number[], alive: boolean[]): Local {
  let count = 0;
  for (let t = 0; t < from.length; t++) if (alive[t]) count++;
  const indices = new Uint32Array(3 * count), source = new Int32Array(count);
  let i = 0;
  for (let t = 0; t < from.length; t++) {
    if (!alive[t]) continue;
    for (let k = 0; k < 3; k++) indices[3 * i + k] = x[3 * t + k]!;
    source[i++] = from[t]!;
  }
  return { positions, indices, source };
}

/** The hollows of a part that are meant to stay (`HOLLOW_MM3`): how many, and their space together (below zero), mm3. */
function hollowsOf(mesh: TriMesh): [number, number] {
  const { shell, shells } = edges(mesh.indices), space = volumes(mesh, shell, shells).filter((q) => q < -HOLLOW_MM3);
  return [space.length, space.reduce((sum, q) => sum + q, 0)];
}

/**
 * Whether a part is still a closed solid once it is saved: an STL keeps only where the corners of each triangle are, so points at one
 * place become one point. No triangle may have two corners at one place, and every edge must be used once each way.
 */
export function sealed(mesh: TriMesh): boolean {
  return !unsealedAt(mesh);
}

/**
 * The parts of a cut along an even line, each as it will be saved: without the faces back to back that a triangle of a tenth of a
 * millimetre beside the line can leave. Null when one is still no closed solid though `from`, what was cut, is one: then the line is not used.
 * Where `from` is none itself, a part that this does not close stays as it was cut.
 */
export function closedParts<P extends { mesh: Local }>(from: TriMesh, parts: readonly P[]): P[] | null {
  const made = parts.map((p) => {
    if (sealed(p.mesh)) return p;
    const mesh = stitch(p.mesh, false);
    return sealed(mesh) ? { ...p, mesh } : null;
  });
  return made.includes(null) && sealed(from) ? null : made.map((p, i) => p ?? parts[i]!);
}

/**
 * A part laid as it is saved. Turning it rounds every point anew: two that were a few millionths of a millimetre apart can come to lie at one
 * place, which leaves triangles without size, and edges that four triangles share. Those go, so that the file holds a closed solid; the
 * same mesh when it is one as it is, or would be none after this either.
 */
export function asSaved(mesh: Local): Local {
  if (sealed(mesh)) return mesh;
  const made = stitch(mesh, true);
  return sealed(made) ? made : mesh;
}

/** Where a part is not a closed solid by where its points are (see `sealed`), or null when it is one. */
function unsealedAt(mesh: TriMesh): Vec3 | null {
  // Points joined by their exact place, as an STL joins them (weld treats -0 as 0, as the file's text would).
  const w = weld({ positions: mesh.positions, indices: mesh.indices }), at = (v: number): Vec3 => [w.positions[3 * v]!, w.positions[3 * v + 1]!, w.positions[3 * v + 2]!];
  if (w.indices.length !== mesh.indices.length) {
    // A triangle whose corners meet: the first one dropped.
    let t = 0;
    while (t < w.source.length && w.source[t] === t) t++;
    const v = mesh.indices[3 * t]!;
    return [mesh.positions[3 * v]!, mesh.positions[3 * v + 1]!, mesh.positions[3 * v + 2]!];
  }
  const e = edges(w.indices), h = e.open[0] ?? e.nonManifold[0] ?? e.flipped[0];
  return h === undefined ? null : at(w.indices[h]!);
}

/** Without closed shells that have no thickness: what rounding leaves where two faces lie on each other. */
function withoutFilms(mesh: Local): Local {
  const { shell, shells } = edges(mesh.indices);
  if (shells < 2) return mesh;
  const space = volumes(mesh, shell, shells), area = new Float64Array(shells);
  for (let t = 0; t < mesh.source.length; t++) area[shell[t]!]! += triangleArea(mesh.positions, mesh.indices, t);
  if (space.every((q, i) => !isFilm(q, area[i]!))) return mesh;
  const stays = (t: number): boolean => !isFilm(space[shell[t]!]!, area[shell[t]!]!);
  return connect({ positions: mesh.positions, indices: mesh.indices.filter((_, i) => stays(Math.floor(i / 3))), source: mesh.source.filter((_, t) => stays(t)) });
}

/** A solid whose triangles stay recognisable through what is done with it (`readTagged`). */
export function solidOf(engine: Engine, own: Own, m: Local, tags: Tag[]): Manifold {
  const id = engine.Manifold.reserveIDs(1);
  tags.push({ id, source: m.source });
  return solidAs(engine, own, m, id);
}
/** The same with a number that it has already. */
function solidAs(engine: Engine, own: Own, m: Local, id: number): Manifold {
  return own(new engine.Manifold(new engine.Mesh64({
    numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices, runIndex: new Uint32Array([0, m.indices.length]), runOriginalID: new Uint32Array([id]),
    faceID: Uint32Array.from({ length: m.indices.length / 3 }, (_, t) => t), // keeps every triangle recognisable
  })));
}
/** Triangles of a solid, each with what the triangle it came from was; -1 on faces made here. */
export function readTagged(solid: Manifold, tags: readonly Tag[]): Local {
  const m = solid.getMesh64(), source = new Int32Array(m.triVerts.length / 3).fill(-1);
  for (let r = 0; r < m.runOriginalID.length; r++) {
    const from = tags.find((t) => t.id === m.runOriginalID[r])?.source;
    if (from) for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) source[t] = from[m.faceID[t]!]!;
  }
  return withoutFilms(connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source }));
}
