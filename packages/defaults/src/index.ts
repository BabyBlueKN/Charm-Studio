/**
 * Central, versioned defaults. Every manufacturing and modelling default lives here.
 * Algorithms receive these values as parameters; they never hard-code them.
 * Source of truth for meanings: docs/GEOMETRY_SPECIFICATIONS.md.
 */

export const DEFAULTS_VERSION = 1;
export * from './stickers.ts';

/** The colours of the 3D views in the light and the dark theme (W-78 b). */
export * from './viewColours.ts';

/** What is at home (W-71). None of these is stored in a project. */
export * from './inventory.ts';

/** Making a 3D model from pictures (W-74). */
export * from './generate.ts';
export * from './assist.ts';

/** Metal hardware and the holes for it (W-86). */
export * from './mechanical.ts';
export * from './bolts.ts';
export * from './gears.ts';
export * from './fittings.ts';

/** Bending a leg, lifting an arm, turning a head (W-88). */
export * from './pose.ts';
export * from './partHands.ts';

/**
 * Reading a picture of a purchase (W-71, measured with apps/web/e2e/order-pictures.spec.ts). `points`: so many the picture is brought to before it is read, but at
 * most `largest` times its own size: small letters lost colours and numbers at their own size and none at twice. Then every letter is made dark on white, whatever it
 * stood on: `field` is the side of the squares, points, in which the ground is looked for; a difference of up to `grain` (0 to 255) is paper, the rest counts `stronger`
 * times. `numberHigh`: a single number is looked at again that high, points; `numberSure`: from this on it counts (the right ones had 95 and more).
 * Before a picture is opened its size is read from the first `headBytes` of its file: more than `mostPoints` points, or a side above `longestSide`, may not fit into a
 * phone, so it is refused (a phone's 48-megapixel photo is 48.8e6).
 * `startSeconds`: the reader is given up when it has not started by then.
 */
export const pictureDefaults = { points: 6e6, largest: 2, field: 48, grain: 6, stronger: 2, numberHigh: 106, numberSure: 70, cutWide: 1000, mostPictures: 10, mostBytes: 40e6, headBytes: 2e6, mostPoints: 50e6, longestSide: 32_000, startSeconds: 60 } as const;

/**
 * When a part is glued on flat and when it gets a connector (packages/mesh/src/howHeld.ts; owner, 2026-12-27, after a figure of 100 mm was
 * printed whose flowers, 9 mm wide, stood on a peg and a support holder: small parts are "typically between 10 to 15mm on a small figure",
 * and on a figure of 150 cm the same part is not small). It goes by the size at which the part is printed. NOT TESTED in print, but for the flowers with the peg.
 * - `smallMm`: the owner's 15 mm. `mostHighMm`: flowers stand out 3 to 5 mm, a sleeve that needs its peg 9.5 mm.
 * - `mostSlender`: flowers are 0.5 to 0.6 times as high as wide, a small hand cut at the wrist 1, an arm 3.
 * - `betweenMm`: twice the small size; wider than that a part has room for a peg of 4 mm and more, and glue alone does not line it up.
 * - `lightG`: 3 g, a flower of 24 mm. Heavier ones are held while the glue sets, which a peg does. `lowShare`: `mostHighMm` / `smallMm`, so that the
 *   choice never goes back when a model is made larger. `faceShare`: on less than about a third of itself a part rocks.
 * - `gPerMm3`: PLA, printed solid. `growMm`: up to this width connectors are as they were tried on figures of about 100 mm; above it they grow with the part.
 */
const HELD_BY = { smallMm: 15, mostHighMm: 8, mostSlender: 0.75, betweenMm: 30, lightG: 3, lowShare: 0.53, faceShare: 0.35, mostShare: 0.03, gPerMm3: 0.00124, growMm: 100 } as const;

/**
 * Workspace layout and 2D artwork view (lead, 2026-12-14). Interface values only: none of these
 * is a manufacturing dimension, and none is stored in a project.
 */
export const workspaceDefaults = {
  /** The short clip of a tool (W-77): how long the pointer rests on its button before it comes, how wide it is (the next where there is no room), and how often it plays before it rests. */
  clips: { waitMs: 350, widthsPx: [288, 224, 176] as const, plays: 3 },
  leftWidthPx: 244,
  rightWidthPx: 300,
  panelWidthRangePx: [200, 460] as const,
  /** The window with the parts list. */
  listHeightRangePx: [64, 600] as const,
  /** Share of the split view given to the 2D side, and how far the divider can go. */
  split: 0.5,
  splitRange: [0.25, 0.75] as const,
  /** Snapping in the 2D view, with the 3D handles and in a sketch: nothing is pulled further than this many screen pixels. */
  guideSnapPx: 6,
  /** What pieces snap to at first, besides the grid (a project setting). */
  snapKinds: { edges: true, points: true, spacing: true, inset: true } as const,
  /** Snap margin kept inside the cookie outline, mm. An editing aid, not a manufacturing limit. */
  snapInsetMm: 2,
  snapInsetRangeMm: [0, 50] as const,
  /** A path turning by at least this angle has a corner to snap to; drawn curves turn less. */
  snapCornerDeg: 25,
  /** A part dragged in the 3D view lines up with this many of the others, the nearest: on a full plate far ones would hold it everywhere. */
  snapNearestParts: 16,
  /** A press becomes a drag after the pointer moves this many pixels. */
  dragStartPx: 3,
  /** A finger that went no further than this (px) has tapped. */
  tapPx: 15,
  /** A finger that rests so long (ms) on something that can be dragged takes it along; one that moves sooner scrolls. Near the edge of a list (px) it scrolls so far with each picture (px). */
  fingerDrag: { holdMs: 350, edgePx: 44, stepPx: 7 },
  /** 2D view zoom limits, screen pixels per millimetre. */
  zoomRangePxPerMm: [0.5, 400] as const,
  /** Empty margin around the artwork when the 2D view fits it (share of the view). */
  fitMargin: 0.12,
  /** Rotation handle: angle step while Shift is held, degrees. */
  rotateStepDeg: 15,
  /** How wide the eraser in the 2D view is, mm. An editing aid, not a manufacturing limit. */
  eraserMm: { min: 0.5, max: 12, step: 0.1, start: 2.5 },
  /** How wide the circle is in which the Push tool takes the picture along, mm. */
  pushMm: { min: 2, max: 40, step: 0.5, start: 10 },
} as const;

/** Models opened in the 3D Splitter (lead, 2026-12-16). How they are shown and first sized; no manufacturing dimension. */
/** From where a standing figure is looked at (packages/mesh/src/unseen.ts): how far up and from how many sides, on squares so wide, mm. */
const SIGHT = { from: [[0.05, 14], [0.35, 10], [0.8, 6]] as readonly (readonly [number, number])[], gridMm: 0.5, behindMm: 0.4 };
/** The walls of a pocket that comes out through its opening (`inlayPocket`): one line of a 0.4 mm nozzle, and thinner than that no higher than two layers. */
const POCKET_WALL = { mm: 0.4, highMm: 0.4, layerMm: 0.2 } as const;

const GRID_RAILS = [{ rootMm: 6, headMm: 9, deepMm: 4.5 }, { rootMm: 4.5, headMm: 7, deepMm: 3.5 }, { rootMm: 3, headMm: 5, deepMm: 2.5 }] as readonly { rootMm: number; headMm: number; deepMm: number }[];

export const splitterDefaults = {
  /**
   * What the check after every cut tells (packages/mesh/src/cutCheck.ts). A seam: where it lies more than `seamMm` off the line that was cut on
   * purpose for `runMm` in one stretch, a little under the 0.5 mm that is a fault, so that one is not missed; or, in short stretches all along it,
   * where less than 95 % of it lies within `spreadMm` (the seams of good parts of a made-up doll: 0.49 at most). A closed ring shorter than `runMm`, on one
   * part only (the room left round the joint counted in) and nowhere near the line, is a crease in the skin or a hole, and no seam; a hole under `leastHoleMm` round, 0.2 mm wide, closes in the print of the finest nozzle. A patch of the wrong part: from `patchMm2` that
   * shows, wider than `widthMm`. A loose piece: up to `looseMm3`; one under `leastLooseMm3`, a millimetre of the finest line (0.2 nozzle, 0.1 high), does not print.
   */
  cutCheck: { seamMm: 0.4, runMm: 3, spreadMm: 0.7, patchMm2: 4, widthMm: 0.3, stepMm: 0.1, leastHoleMm: 0.6, looseMm3: 1, leastLooseMm3: 0.02 },
  /** A height read from a file is believed between these; otherwise its longest side starts at the usual one and the user is told. */
  height: { shortestMm: 10, tallestMm: 1000, usualMm: 150, /** A file in metres with a longer side than this has no size of its own: AI model sites write 1 to 2 units for anything. */ metresMostMm: 500 },
  /** A height in a file between these is taken as the one to print at. Any other, or a guess, is asked for before connectors are chosen, since these go by the real size (owner, 2026-12-27). */
  likelyHeightMm: [20, 400] as const,
  heightRangeMm: [5, 2000] as const,
  /** How long a cut has to stay still before its places are looked for. */
  lookAfterMs: 40,
  /** Closing a model waits this long for its last change to be kept, ms, before it asks. */
  keepWaitMs: 10_000,
  /** Fully apart: how far the parts of a cut go each way, as a share of the size of what was cut. */
  apartShare: 0.25,
  /** A long part goes at least this share of its own length, at most this share of what it was cut from: a turtle's tail stayed under its shell. */
  apartOwn: 0.7,
  apartMost: 0.35,
  /** Where the Together-Apart slider goes after the first cut. */
  apartAfterCut: 0.25,
  /** Colour over what is chosen to be split off: one that figures seldom have. */
  choiceColour: '#8b2cf5',
  /** Pointing at a row of the plan this long lights its part up on the model, ms. */
  lightAfterMs: 120,
  /**
   * The same split at another size (`newSize.ts`). `slackMm`: how far a side of a part may be from where it would be at the new size, as plugs and gaps keep
   * their mm (the deepest plug is 4 mm). `farShare`: a place of a part is found again within this much of the part. `usPerTriangle`: how long a cut takes for each triangle, to say
   * how long all will take (measured on a busy computer; a rough number).
   */
  newSize: { slackMm: 6, farShare: 0.02, usPerTriangle: 40 },
  /** Splits kept beside the one in view, to compare. `most` of them. `plain`: when a seam runs across plain skin (`PlainSizes`): for the eye, no manufacturing dimension. */
  splits: { most: 6, /** How far apart the parts are when the two are looked at. */ apart: 0.5, plain: { nearMm: 0.6, bendDeg: 25, stepMm: 1 } },
  /**
   * Go over the parts: corrections to a plan before it is cut. `settle`: after a stroke the edge goes to the groove or colour line beside it (`SettleSizes`). The brush and the slider for the edge, mm. A bit is named as one that seems to belong
   * to the part beside it from `leastMm2` on, up to `mostShare` of what it lies on, with `besideShare` of its border against that part. `thinMm`: a part
   * nowhere wider than three lines of a 0.4 mm nozzle is said to be thin (NOT TESTED in print). `line`: a line drawn for an edge (`LineSizes`).
   * `rejoin`: putting parts back together to cut them again (`RejoinSizes`); a step keeps those it was made with. `edgeMm`: nothing on the outside moves by more, far below what a printer or an eye can show (lead, 2026-12-27).
   */
  planFix: { brushMm: 4, brushRangeMm: [0.5, 25] as const, edgeRangeMm: [-3, 3] as const, stepMm: 0.1, settle: { slipMm: 2.25, widthShare: 0.25, keepShare: 0.5 }, bits: { leastMm2: 3, mostShare: 0.2, besideShare: 0.3 }, thinMm: 1.2, undoMost: 50, line: { bandMm: 1, stepMm: 0.25 }, rejoin: { hairMm: 0.0005, onMm: 0.002, filmRoundings: 16, offMm3: 0.05, offMm2: 5, sampleMm: 0.2, edgeMm: 0.002 } },
  /**
   * Parts of a plan that are likely to come out badly, told before they are cut (`HardParts`; measured in docs/research/HARD_PARTS.md). `ways`, `triangles`,
   * `cell`: how the skin is looked at. `catches`: a part is told of when, whichever way it comes off, so much of its skin is in the way.
   */
  hardParts: { ways: 80, triangles: 40000, cell: 0.01, catches: 0.11, lookAfterMs: 300 },
  /**
   * The quick preview of a planned split: how the line between two parts is evened out by moving the points of the model along it, and how fine the
   * skin is that closes a piece. Only looked at, never printed: `mostMm` keeps the line within a wall line of where the plan has it. `apart`: how far the pieces
   * stand apart at first. `free`: pulled apart they lie free of each other: compared in cells of this share of the model, moved on in steps of that share, so many at most; `front`: the way the view looks at a model first.
   */
  planPieces: { rounds: 12, mostMm: 0.45, rows: 2, share: 0.08, leastMm: 0.8, stretch: 20, apart: 1, free: { cell: 0.02, step: 0.03, steps: 60, front: [0.28, -1, 0.22] as const }, crumb: 0.002 },
  /**
   * Colour over a place the check found wrong, and how far around each point of it, mm. Rough surface shallower than `printMm` shows on
   * the screen but not in a print with 0.2 mm layers (NOT TESTED in print: half a layer).
   */
  check: { colour: '#e02424', aroundMm: 1.5, printMm: 0.1, /** A faulty edge is drawn as a red rod this thick, half its width as a share of the height of the model, and no more than so many at once: of more, evenly many are left out. */ edgeShare: 0.004, mostEdges: 20000 },
  /**
   * A part that a cut left with nothing built in and that would catch along the way of the cut is tried aside of it as well: in rings of `deg` degrees round
   * that way, in steps of `apartDeg`, with the limits of `partsCheck`. One that rubs less by more than `lessMm2` goes before a nearer one: a sixth of what counts as catching. Only from cleanup 26. Found on one real figure (9 degrees; 6 was free too, but rubbed three times as much). NOT TESTED in print.
   */
  asideWays: { deg: [3, 6, 9, 12, 15] as readonly number[], apartDeg: 3, lessMm2: 0.25 },
  /**
   * Check before printing (CX-49), over the parts of a split figure. A wall is too thin under the width of the nozzle
   * (`project.nozzleMm`), but only where it goes on for `thinReachNozzles` nozzles around a point: the sharp edge of a tapered seam
   * is narrower than that. A flake is thinner than `flakeNozzles` nozzles (0.1 mm: under what a slicer makes a line of) for
   * `flakeReachNozzles` nozzles around a point, which is less far than a wall: a cut that grazes a wall leaves such. Two parts run into each other from `overlapMm` deep on, which is more than the rounding
   * of a cut. A part does not go in where more than `snagLeastMm2` stands in the way by more than `snagMm`; less gives way or is sanded
   * off. `nearMm` is more than the widest room between a part and its place (`pegs.endGapMm`, `curveCut.footGapMm`).
   * Tried on two real figures in 11 and 12 parts. NOT TESTED in print: no part has been printed to see where these limits really lie.
   */
  partsCheck: {
    stepMm: 0.6, thinReachNozzles: 3.75, flakeNozzles: 0.25, flakeReachNozzles: 1.5, overlapMm: 0.1, overlapLeastMm2: 1, snagMm: 0.25, snagLeastMm2: 1.5, nearMm: 0.6, clearMm: 0.5,
    // Scale the line check with the whole figure. The area and neck of a loose piece stay in print units.
    // A tooth turns by `turnDeg` within `turnMm` of its tip, twice on each side of the seam: round locks and lace of 3 mm and longer turn more slowly.
    // A 0.4 nozzle lays no dot smaller than 0.126 mm², and an eye does not see one of a third of a millimeter in the other part's color: `leftoverLeastMm2`.
    // On the hair cuts of two figures, all pieces but two were under 0.05 mm², in hundreds; those two were 0.2 and 0.26 mm².
    // `batch` and `sampleLimit` bound the time between two pauses and the memory of one long seam.
    seam: { batch: 4096, sampleLimit: 250_000, flatMm: 0.01, figureMm: 100, windowMm: 4, stepMm: 0.1, deviationMm: 0.25, stretchMm: 6, oppositeCos: -0.35, repeatTolerance: 0.22, turnDeg: 45, turnMm: 0.2, sharpTips: 2, leftoverLeastMm2: 0.1, leftoverMm2: 2, nearbyMm: 2 },
  },
  /**
   * Flakes that the cut through the groove of a shell leaves are taken off (cleanup 14; packages/mesh/src/flakes.ts, where each number is explained), where
   * the check above names them. `thinMm` is a little more than what it calls a flake. NOT TESTED in print.
   */
  flakes: { thinMm: 0.12, marginMm: 0.03, nearMm: 1.5, mostMm3: 1 },
  /** Colours of the parts, light enough for the shape to show. As many as a figure usually has parts: with eight, a tail and the shell it sits on were the same green. */
  partColours: ['#e8a33d', '#4a9fd8', '#d96a9b', '#5bb37a', '#9a7fd1', '#d9705a', '#45b3ab', '#b5a642', '#7d8fe8', '#c98a5b', '#b3d15c', '#c56fd6', '#8fa3ad', '#f2c94c', '#f29a8e', '#7fd0ee'] as const,
  /**
   * Loose square pegs, with a hole for them in both parts: the cut faces stay flat and print without support, and a peg prints lying down.
   * Start values from docs/research/charm-split-studio/09 (0.4 mm nozzle, PLA). NOT TESTED: nothing has been printed with them yet.
   */
  pegs: {
    /** From layout 12 a part that is small at its printed size takes no peg or pin by itself: it is glued on flat. */
    glued: HELD_BY,
    /** Widths to choose from, the widest that fits first. */
    widthsMm: [6, 5, 4, 3] as const,
    /** How deep a peg goes into each part, times its width: the longest that fits first. */
    deep: [1.5, 1] as const,
    /** Room between peg and hole on each side. */
    gapMm: 0.15,
    /** The gaps the user can choose, and those of the test piece. */
    gapRangeMm: [0, 0.6] as const,
    testGapsMm: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3] as const,
    /** Holes are this much deeper than the peg. */
    endGapMm: 0.4,
    /** Material that stays around a hole. */
    wallMm: 1.2,
    /** And between two holes in one part, where a connector leans. NOT TESTED in print. */
    betweenMm: 2,
    /** The mouth of a hole is this much wider on each side, as the first layer spreads a little. */
    mouthMm: 0.4,
    /** Colour of the pegs in the view. */
    colour: '#f2c230',
    /** Slanted edges of the peg, times its width. */
    edge: 0.15,
    /**
     * A flat joint (a limb, a shell, a straight cut) gets one large square peg in the middle of its face, not several small ones (owner,
     * 2026-12-21, as the KitCut add-on for Blender does): the widest from `mostMm` down to `leastMm` in steps of `stepMm` that leaves
     * `wallMm` around its hole, `deep` times its width into each part (the deepest that fits first, at most `mostDeepMm`). Its ends
     * and the ends of its holes are slanted at 45 degrees over `roof` times its width, to a point where its depth allows that with
     * `straightMm` left straight, so a part standing on its cut face prints the roof of its hole without support (measured on a
     * 20 mm peg, 12 mm deep: a level roof counts as 4.9 cm3 of support, slanted over a quarter 1.3 cm3, to a point none). The pegs
     * are loose and glued in, as the small ones. `flat`: how exactly a face has to face one way to count as flat; 0.9 so that the flat
     * back of an eye or a mouth with its 45 degree seat counts (measured on a real figure: each eye then takes one 5 mm peg, 2.5 to 3.75 mm
     * into each part, where small pegs found no room; the mouth one 12 mm peg in place of two of 5 mm). Lowered to 0.6 for the limbs
     * cut along their edge (`edgeCut`), whose joint is a flat floor with a 45 degree wall all round (measured on a real figure, 150 mm:
     * at 0.9 each such limb took two pegs of 5 or 6 mm beside the middle, at 0.75 one arm still did, at 0.6 each takes one peg in the
     * middle of its floor: the arms 16 mm, the legs 10 mm). NOT TESTED in print.
     */
    big: { mostMm: 20, leastMm: 3, stepMm: 1, deep: [0.75, 0.5] as readonly number[], mostDeepMm: 12, roof: 0.5, straightMm: 2, flat: 0.6 },
    /**
     * Two parts that other pegs hold together already, in a ring of parts, still get a peg of their own when they meet in at least
     * this, mm² (the owner, 2026-12-21: the head needs a peg). An eye or a mouth in its tapered seat never takes one. NOT TESTED in print.
     */
    heldMm2: 400,
    /**
     * The plain peg (owner, 2026-12-23: "You're making the connector type too complex. It should be a simple peg"), for every joint laid out
     * from then on; `big` above is for splits kept before. Square, straight to its ends, at most `share` of the narrow way across the
     * joint: up to then a peg was as wide as fitted (16 and 17 mm in the legs of a 150 mm figure) with a point at both ends, so that it
     * looked like a many-sided stone. A third leaves a face to glue on all round it, and still looks stout (8 mm in those legs, 10 mm in the
     * neck). Only its holes go on to a point past its ends, so that their roof needs no support. NOT TESTED in print.
     */
    plain: { share: 1 / 3, mostMm: 10, deep: [1, 0.75, 0.5] as readonly number[], mostDeepMm: 10 },
    /**
     * The plain peg is part of one of the two parts, with a hole in the other (owner, 2026-12-23: "there could easily be a peg from the tail's end
     * and a recessed on the fire instead of printing a separate piece of connector"). It goes where it prints best: a face that looks up on the plate
     * (within 45 degrees), then one that looks to the side, never one that looks down by more than about 20 degrees, which the part may lie on.
     * On a face to the side it stands on an edge, so that its undersides slope, if one at least 0.7 times as wide fits so. `small`: for a face with
     * no room for more, as the end of a thin tail; `shortMm`: when a person asks for a peg where these do not fit either. `snug` (peg layout 8): the widths tried there
     * once more by the square outline of the peg, with `wallMm` round its hole and a shoulder of `footMm`, one and a half printed lines, round its foot, where there is no hole. NOT TESTED in print, nor how strong it is.
     */
    /**
     * Pegs from layout 13 on (owner, 2026-12-27, from real prints: "small integrated connectors tend to get messed up", "if parts can be lay flat, print the
     * connectors separately", "should not have pegs on the arms, should be separated pegs"). Built in by itself only on the largest part, at least `leastMm`
     * thick, no more than `uprightDeg` from straight up as that part lies on a flat face (`standsMm2` of it on the plate). All others are loose: the
     * largest of `sizes` (width and length) with `wallMm` round its hole in both parts, in the middle of the joint, larger on parts over `heldBy.growMm`.
     * The long thin one is for a joint that slopes, where the short one would not go deep enough into both.
     * They are printed lying down, with one spare of each size. Where the joint is too thin for them, about 5.7 mm for the small one, as the arms of
     * a figure of 100 mm (4.4 mm there): two round holes for a cut piece of 1.75 mm filament. NOT TESTED in print.
     * `fit`: how tight they sit, both numbers on each side. `roomMm`: the room in the hole as drawn, in place of the usual gap `instead`; a gap that a
     * person chose comes before it. `smallerMm`: so much smaller than drawn a peg comes out of the printer; it is made that much larger, its hole
     * stays. The first pegs were loose in print (owner, 2026-12-28); both stay as they were until the test prints say which fits.
     */
    loose: {
      fit: { roomMm: 0.15, smallerMm: 0, instead: 0.15 },
      leastMm: 5, uprightDeg: 10, standsMm2: 30, sizes: [[5, 10], [3, 6], [3, 9]] as readonly (readonly [number, number])[], leastDeepMm: 2, wallMm: 1.2, skinMm: 0.25, leastFaceMm2: 8, clearMm3: 0.5,
      filament: { widthMm: 1.75, holeMm: 2, deepMm: [4, 3, 2] as readonly number[], shorterMm: 0.5, leastApartMm: 4, mostApartMm: 10 },
      /**
       * Round pins in holes of drill sizes (packages/mesh/src/roundPin.ts, where each number is explained; owner, 2026-12-29: "they can easily be
       * fixed using drill bits"). The hole is drawn as wide as the bit: printed holes come out a little narrower, so that the bit just cleans it. `fit` is
       * the only place for how tight the pins sit: the pegs were loose in print at 0.10 to 0.20 mm on each side, so they begin at 0.05. `wallMm` of the
       * pegs is left round a hole also after the next bit. The pins under 2 mm are too thin to choose by themselves. NOT TESTED in print.
       */
      round: {
        drillsMm: [1.5, 2, 2.5, 3, 4, 5, 6] as readonly number[], nextMm: 7,
        inches: [['1/16', 1.5875], ['5/64', 1.984375], ['3/32', 2.38125], ['1/8', 3.175], ['5/32', 3.96875], ['3/16', 4.7625], ['1/4', 6.35]] as readonly (readonly [string, number])[],
        ownMm: [4, 3, 2.5, 2] as readonly number[], deep: [2, 1.5, 1] as readonly number[], leastDeepMm: 2, mostDeepMm: 8,
        fit: { roomMm: 0.05, smallerMm: 0 }, glueMm: 0.1, footMm: 0.2, tip: 0.15, endMm: 0.5, reachMm: 30, asideMm: 0.25,
        /** The test piece: as tight as chosen, and two steps tighter, mm on each side. */
        testStepsMm: [0, -0.05, -0.1] as readonly number[],
        /** The room that can be typed: less than 0 is a pin wider than its hole, as the tight steps of the test piece are. */
        roomRangeMm: [-0.2, 0.6] as const,
        /**
         * One pin that a part turns on, for arms too thin for a ball. Its hole is not drilled wider later, so two printed lines round it are enough: a
         * hole of 2 mm in an arm of 3.7 mm. The part keeps its place only when the pin sits tight, so it begins without room. NOT TESTED in print.
         */
        pivot: { wallMm: 0.84, roomMm: 0, ownMm: [4, 3, 2.5, 2, 1.5] as readonly number[], testStepsMm: [0, -0.05] as readonly number[] },
      },
    },
    post: { rootMm: 1.5, up: 0.7, down: 0.35, turned: 0.7, small: { widthsMm: [5, 4, 3], longMm: [5, 4, 3], shortMm: [2], wallMm: 1.2, snug: { widthsMm: [6, 5.5, 5, 4.5, 4, 3.5, 3], footMm: 0.6 } } },
    /**
     * Round pins that are part of one part, with holes in the other (owner, 2026-12-23: "2 small connectors, recessed on the bottom half and
     * protrude on the top shell"). Short, with a tip that slopes at 45 degrees, so that they also print on a part that lies tilted. The
     * room round them is that of the pegs (`gapMm`). `wallMm`: more than round a peg, so that no pin comes near the skin. NOT TESTED in print.
     */
    pin: { widthsMm: [6, 5, 4, 3] as readonly number[], longMm: [6, 5, 4, 3] as readonly number[], tipMm: 1, rootMm: 1, wallMm: 2, spareMm: 4, apart: 2.5, offLine: 2, flatMm: 0.2, nearMm: 0.45 },
    /**
     * A taper on a flat face of parts that are cut already: the outline of the cut, narrower and leaning in. The same numbers to begin with as
     * `loopPlug`, which makes one together with the cut (a test keeps them equal). What does not fit is made `less` wide and high. Its end is `endMm` wide
     * at least (two lines of a 0.4 mm nozzle); where its walls would meet sooner it is lower, and under `leastHighMm` there is none. NOT TESTED in print.
     */
    taper: { heightMm: 4, taperDeg: 8, coverShare: 0.45, less: [1, 0.75, 0.5] as readonly number[], wallMm: 1.2, roundMm: 1, leastMm: 3, endMm: 0.8, leastHighMm: 1.5, stepMm: 0.01 },
    /**
     * Pegs chosen by hand, joint by joint (owner, 2026-12-21: "manual control similar to KitCut to resize the peg or choose different
     * shapes"): the width and the depth into each part the sliders offer, mm. Typing can go past them; what does not fit is made the
     * largest that does, in steps of 0.5 mm. NOT TESTED in print.
     */
    hand: {
      widthMm: [3, 20] as const, depthMm: [2, 15] as const,
      /** The same for round pins: thinner ones break off, longer ones do not print well on a part that lies tilted. */
      pinWidthMm: [3, 10] as const, pinLongMm: [2, 10] as const,
      /**
       * The other sliders of a peg and of round pins (owner, 2026-12-23: "adjustments using sliders"): a peg turned round its own axis (it is
       * square, so a quarter turn is all there is), how far apart two pins stand, and how far a connector lies from the middle of the cut, mm.
       * The gap goes by `gapRangeMm`. NOT TESTED in print.
       */
      turnDeg: [-45, 45] as const,
      /**
       * A connector at a slant (owner, 2026-12-23: "to be able to angle them"): how far it leans out of the way square to the cut, at most, and
       * which way round the face, from right by way of up. The sliders and the handle in the view stay at every `tiltSnapDeg` when they come
       * within `near` of it. NOT TESTED in print.
       */
      tiltDeg: [0, 45] as const, towardDeg: [0, 360] as const, tiltSnapDeg: { every: 15, near: 1.5 },
      /** The test piece of one joint: its gap, and so much less and more. */ testStepsMm: [-0.1, -0.05, 0, 0.05, 0.1, 0.15] as const, betweenMm: [5, 80] as const, placeMm: [-40, 40] as const,
      /** The ends of the four sliders of a taper, which typing cannot go past. NOT TESTED in print. */
      taper: { heightMm: [1.5, 15] as const, taperDeg: [0, 30] as const, coverShare: [0.1, 0.85] as const, gapMm: [0.05, 0.5] as const },
    },
  },
  /**
   * The piece that shows which gap fits (W-70b, docs/design/SPLIT_SIZES.md), one for all connectors, with the gaps of `pegs.testGapsMm`. Those
   * go from 0.05 to 0.30 mm as in test print 1 of docs/research/PRINT_PROPOSALS.md, 0.05 apart: a printer with a 0.4 mm nozzle shows about
   * 0.05 mm at best, so finer steps could not be told apart. Whole outer sizes, so that it also serves for calipers: 60.00 long, 6.00 and 11.00
   * high, a peg of 6.00 whose top is 16.00 above the plate. NOT TESTED in print.
   */
  fitTest: {
    lying: {
      wallMm: 1.6, depthMm: 8, segments: 96,
      filamentMm: 1.75, boresMm: [1.9, 2, 2.1, 2.2] as const,
      /** A hole closer to horizontal than vertical has a roof. */
      maxVertical: Math.SQRT1_2,
    },
    longMm: 60, highMm: 6, pegHighMm: 11, numbersMm: 7, rowMm: { peg: 11, pin: 10, taper: 12 },
    peg: { widthMm: 6, lengthMm: 6 }, pin: { widthMm: 5, lengthMm: 4 }, taper: { sizeMm: [6, 8.5] as const, roundMm: 1 },
    foot: { wideMm: 14, highMm: 10, waistMm: 1.5, markMm: 1.2 },
    /** Lines of two widths of a 0.4 mm nozzle: the first layer spreads by up to 0.2 mm on each side (docs/research/PRINT_FAILURES.md) and leaves them open. */
    digit: { wideMm: 2.8, tallMm: 5, lineMm: 0.8, deepMm: 0.6, apartMm: 0.6 },
    /** What lies between two holes can be typed in steps of this, mm. */
    stepMm: 0.01,
  },
  /** How much of the inside an object takes along, behind its edge. The room around that is the gap of the pegs. */
  deeper: { usualMm: 0, rangeMm: [0, 100] as const, sliderMm: [0, 20] as const },
  /**
   * After every Split off: what was hidden is filled, and each object gets a connector that it can also stand on (owner S7, S8). `connector`:
   * 'auto' chooses from its shape (plug, rectangles or peg). Connector sizes start from the peg gap (`pegs.gapMm`), the strip of
   * `repair.aroundMm`, the widths of `pegs.widthsMm` and the overhang of `wayUp`. NOT TESTED: nothing has been printed with them yet.
   */
  clean: {
    fill: true, connector: 'auto' as 'auto' | 'plug' | 'bars' | 'peg' | 'none',
    /**
     * A flat seat (owner, 2026-12-20): an object that lies in the surface like a skin gets a flat face where it meets the rest, so it has
     * a printable thickness and can lie flat, and a connector fits. It is as thick at its thinnest edge as the wall around a peg hole
     * (`pegs.wallMm`), and the rest keeps a wall that thick beside it. NOT TESTED in print.
     */
    seat: true,
    /**
     * A split by colour cuts along a smooth line through each painted edge, not along the steps of its triangles ("Smooth seams between
     * colours", on for a new split; CX-35e). Kept with the step. NOT TESTED in print.
     */
    smoothSeam: true,
    /**
     * `ledgeMm`: what stays as it is around the edge of a face, so the seam is tight. `behindMm`: material left behind a connector.
     * `deepMm`: how long a plug or rectangle is, and `mostDeepMm` the longest peg (a peg is as long as it is wide): short, because their
     * walls are filament that printing in one piece would not need; the parts are glued. `leastDeepMm`: the shortest that still places
     * a part. `insetsMm`: how much narrower a connector is tried when the widest has no room. NOT TESTED in print.
     */
    sizes: {
      ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] as readonly number[],
    },
    /**
     * What the rest gains where a part sat is worked out from the skin round that place alone. `marginMm`: how far round it that goes, and where that
     * is not shown to do, how far once more; then it is the whole figure. `mostShare`: a patch of more than this share of the figure saves nothing.
     */
    patch: { marginMm: [1, 3] as readonly number[], mostShare: 0.5 },
    /**
     * Split by colour, before the cut. `part`: a patch smaller than `leastMm2`, or narrower than `widthMm` on average, is too small to print
     * and glue as a part of its own and comes off with the colour around it (NOT TESTED in print: about a 5 by 5 mm patch). A thing of
     * several colours close together (an eye: a patch with others inside it) smaller than `clusterMm2`, about 20 by 20 mm, is not split
     * by colour at all and stays with the rest.
     */
    part: { leastMm2: 25, widthMm: 2, clusterMm2: 400 },
  },
  /** A spot of the surface made smooth: how far around a click. */
  spot: { radiusMm: 5, radiusRangeMm: [0.5, 100] as const, sliderMm: [1, 25] as const },
  /**
   * The best way up. A surface leaning over more than `overhangDeg` from upright counts as needing support. A part is only turned when that saves
   * at least `leastMm3` and `leastShare`. Estimates to choose by, NOT compared with a slicer or a print yet.
   */
  wayUp: { overhangDeg: 50, leastMm3: 50, leastShare: 0.1 },
  /**
   * The best way up for a part of a split (CX-42), whose cut faces are hidden once it is glued: what shows comes first. A slicer
   * supports what leans over more than 60 degrees (its limit of 30 from flat), so this counts from `overhangDeg`, a degree less for
   * what lies right on that; and it leaves alone what has the part itself nearer than `roomMm` below, as in a groove. In mm3 of
   * support: each mm2 of finished surface that rests on support counts `visibleTimes`, of a hidden face 1; the space under overhangs
   * counts `supportShare`, since tree support fills little of it; each mm of height `perMm`. Set by 33 slices of parts of two 150 mm
   * figures in Bambu Studio 2 (docs/changes, 2026-12-22), where a mm of height took 0.15 minutes and a cm3 under overhangs 0.27. With
   * these the estimate put 53 of 56 pairs of ways in the order of the slicer. But it can be wrong about a small win: a shell with its
   * peg hole had 272 mm2 of marks where it had 223 lying by `wayUp`. So a part lies by `wayUp` unless another way takes `fewerShare`
   * and `fewerMm2` of the marks off. It is looked closer around the `closer` best ways. NOT TESTED in print.
   */
  layWay: { overhangDeg: 59, roomMm: 1, leastShare: 0.03, visibleTimes: 20, supportShare: 0.05, perMm: 30, closer: 4, fewerShare: 1 / 3, fewerMm2: 10 },
  /** The Print page lays parts on a flat side first, and a hollow part, such as hair, with its hollow side down; upside down only on a flat side, such as a top that was cut off, where it needs no support at all and stands firmly (owner, 2026-12-28). `FlatSizes` in packages/mesh. Set against 22 parts of six figures that were laid by hand. NOT TESTED in print. */
  flatWay: { flatShare: 0.12, flatMm2: 12, bigMm: 25, hiddenShare: 0.08, /** Of 18 hollow hand-cut parts at most 0.27 is one flat face, of a block cut in two with a pin 0.86. */ cutShare: 0.5, cutLevelMm: 1, cutRimMm: 0.1, hollowDown: 0.4, over: 0.1, doubtMm3: 1, doubtMm2: 1, finer: 3, levelMm: 0.02, levelShare: 0.9, lowMm: 32, lowTimes: 1.6, /** A hair band lies on the side that faces the back of the head (owner, 2026-12-28). */ bandShare: 0.55, bandFill: 0.35, /** Seen from there it fills at most so much of its outline: five hand-cut bands and gloves 0.20 to 0.51, a bowl that was pressed flat 0.79. */ bandOpen: 0.62 },
  /**
   * The automatic split: what a cut has to save to be worth it, all in mm3 of support. Chosen on six figures by eye, NOT TESTED on prints.
   */
  autoSplit: { seamMm3: 8, detailTimes: 5, frontTimes: 6, partMm3: 500, leastSavedMm3: 1500, leastSavedShare: 0.12, mostParts: 16, mostRange: [2, 20] as const },
  /**
   * Planning a split for printing (`planCuts`): a slicer fills `supportShare` of the space under overhangs; support on the finished surface counts `visibleTimes` as much; a change of filament costs
   * `changeMm3` of support (flushed filament and time), counted at `layerMm`; a seam along a colour edge counts `colourSeamShare`. Areas of
   * colour from `leastAreaMm2` to `mostAreaShare` of the part are looked at; those under `smallShare` are cut first; each is judged as a skin `skinMm` thick, its outline smoothed over `outlineMm` so the cut looks clean; slivers under `leastPatchMm2` (as the saved project) take the colour around them. At most `mostAreas` areas and `mostTries` plans are judged, to bound time and memory. An area that wraps round a corner (two groups of faces more than `turnDeg` apart, each at least `turnShare` of it) is cut in two where it turns, if one of them faces straight down or up (at least `turnFlat`, 1 is straight) and the other sideways (at most `turnSide`), as a belly that goes on underneath; round things, a knob or a boot, stay whole, also a knob that points slanted down (its faces turn at least `turnRound` as much across the line as over it; a ball is 1), and so does a small area. A small area takes in a rim up to `rimMm` beside it whose hue (colour over brightness, so shading does not count) is more than `rimHue` from the hue around it, such as the silver edge of an eye. With `natural` the parts the figure is made of are always planned (owner, 2026-12-21): every limb, each small area lying at least `inlayShare` on a limb (eyes, a mouth), and one shell: the largest area of its own colour, with at most `shellMainShare` of the main colour, and its other piece if it turns a corner. NOT TESTED in print.
   */
  partPlan: { supportShare: 0.15, visibleTimes: 8, changeMm3: 120, layerMm: 0.2, colourSeamShare: 0.25, leastAreaMm2: 20, mostAreaShare: 0.45, smallShare: 0.03, skinMm: 2, outlineMm: 1.5, leastPatchMm2: 2, mostAreas: 16, mostTries: 300, turnDeg: 60, turnShare: 0.2, turnFlat: 0.95, turnSide: 0.3, turnRound: 0.8, rimMm: 2.5, rimHue: 0.05, natural: true, inlayShare: 0.9, shellMainShare: 0.05 },
  /**
   * Names of the parts of a figure of one body colour (`nameAreas`). An eye has at most `eyeShare` of the skin of the figure and lies at most
   * `eyesApart` of its height from the other, their middle at most `eyesAside` of that beside the middle of the body; of two such pairs the higher are the eyes, if they have `browShare` of the area of the larger pair:
   * the brows over the eyes have less. Any two areas are a left and a right one when neither has more than `pairTimes` the skin of the other, they lie within
   * `pairLevel` of the height of the figure of each other, up and to the front, and their middle at most `pairAside` of their distance beside the middle. An area on a limb in the colour the rest of that limb has, a hand on an arm, is no part, nor one
   * that leaves under `limbRest` of the skin of the limb (and lies for `limbSame` on it: a glove as long as the arm is the arm); a glove or a boot in another colour is offered, and in the plan where it pays.
   * It is called a hand, a foot or a tip when it comes within `endShare` of the length of the limb of its end; further up, a sock, it is
   * only offered, by its limb and colour. A row that is not in the plan and lies for `sameShare` on parts that are is not offered, but for one left out only for the number of parts. On a part that was cut, what a plan and Click a part found is one thing when more than `oneShare` of each lies in the other. A limb cut so that it stands, or along an edge of colour, takes at most `limbTimes` its own skin (1.51
   * at most where it was right, 1.71 where a leg took the underside of the body), else it is cut flat at its joint. An area of colour
   * that bends round is cut off along its rim as a shell from `shellShare` of the skin on; a smaller one, a knob, comes off with a connector as any other part. Set on made figures and two models by eye.
   */
  partNames: { oneShare: 0.8, eyeShare: 0.03, eyesApart: 0.4, eyesAside: 0.35, browShare: 0.5, sameShare: 0.5, pairLevel: 0.1, pairTimes: 1.6, pairAside: 0.15, limbTimes: 1.6, limbRest: 0.1, limbSame: 0.7, endShare: 0.15, shellShare: 0.1, /** Of the height of the figure: hands are no higher than this, shoes end below it, a shirt is higher. */ clothes: { hands: 0.15, shoes: 0.15, shirt: 0.2 } },
  /**
   * A figure whose limbs have the colour of its body stays in one piece (owner, 2026-12-22): only what has a colour of its own comes off
   * (packages/mesh/src/oneBody.ts, where each number is explained). Claws in front of a foot come off above a shelf of `shelfMm` that
   * stays on the foot. `trunkShare` lies between a figure of one colour with a belly (0.68) and a turtle with a shell (0.16; made up, 0.38).
   * Chosen on two real figures and on made-up ones, NOT TESTED on prints.
   */
  oneBody: { shadeDeg: 9, shadeShare: 0.4, trunkShare: 0.5, soleDeg: 25, soleMm: 0.8, soleShare: 0.5, leastClawMm2: 15, mostClawMm2: 600, leastLevel: 0.5, shelfMm: 0.8, neckTimes: 1.6, endShare: 0.2, endMost: 0.8, tipMm: 3, neckStepMm: 0.5 },
  /**
   * A figure of several large colours, a doll with hair, skin and a dress (packages/mesh/src/manyColours.ts, where each number is
   * explained; lengths for a figure of 150 mm). Chosen on two made-up dolls, NOT TESTED on prints.
   */
  /** What a cut leaves inside a figure by itself, with next to no skin, or no longer than a few mm, is no part (CX-68). Beside an eye or a mouth, where small things are seen, only what is no longer than `speckMm`, about two lines of a 0.4 mm nozzle (from cleanup 18, NOT TESTED in print). */
  /**
   * Something large split off by hand (packages/mesh/src/bandsRound.ts and cutCrumbs.ts explain each): what goes round it and holds it goes
   * along, a tip of it on the wrong side of the cut goes back to it (`backShare` in pull.ts), and a splinter of it is left out. What of it still stays on the rest is said from `saidMm2`. A cut that leaves more than `mostLostMm2` of the skin that shows on neither part is not taken (two real heads of hair lost 14 and 15 mm2 at their edges, one with a hole in it 83). `sharp`: NOT SWITCHED ON, no cut gets these yet. With them the edges of what stays behind are found exactly, and skin keeps its own side so far under it (`sharpMm`, `skinMm` of `PullSizes` in pull.ts). Tried on one real figure: the rest came out smoother, the hair not. `line`: NOT SWITCHED ON either. Its even line laid on the skin by a curtain (`curtainMm` of `EvenSeamSizes` in smoothSeam.ts): on six real heads of hair the edge ran back beside itself, as a sliver or a loop, on 4 to 49 mm each without it and on 0 to 13 mm with it (0.4 and 1.2 mm did about as well), but the parts cut along it came out no better, and on three of the six worse in what shows. `seamAfter`: after the cut the seam of both parts is made even once more (`trueSeams` in smoothSeam.ts): a cutter leaves teeth as wide as its mesh, and no point moves further than `mostMm`. On six real heads of hair the seam that shows was 1 to 8 % shorter with it on both parts, with a third fewer teeth sideways; the parts stayed closed and as large. The other values: tried on six real figures. NOT TESTED in print.
   * `jumpMm`: to this the edge of a jump of the cut is found on the skins themselves (`PullSizes.jumpMm` in pull.ts). Given to no first cut: with it three of six figures came off another way, one of them worse. A whole part is cut
   * once more with it along the way it took, and that cut is kept when it passes the same checks and is not worse than the first: no more skin on the wrong side, no larger tooth of the seam and no less even a seam (`rough`: how a seam
   * is measured, `seamRough.ts`), each within what the measure itself is unsure of (`again`; `sideShare`: the seam of the chosen part alone and of the rest alone may not get less even by more than this either. On two of six figures the seam of both together stayed as even while the hair's alone got less even by 0.012 and 0.019, on one of them with torn flakes on an ear; with this the cut made once more was kept on none of the six, without it on those two). `others`: when the first way that passes leaves more than `wrongMm2` of skin on the wrong side, so many further ways that pass are cut too,
   * and one that leaves less by more than `clearMm2` is taken, one with a flat face before one with a peg built in. A near tie keeps the way found first: on one figure a way with
   * 1 mm2 less of such skin had 14 instead of 6 mm of teeth on the hair's seam. `squareMm`: no square of the sheet a whole part is cut along is wider than this, however long the part is.
   * `wholeShare`: an island of the rest's skin of which the chosen parts have this share went with them whole, as a bow on hair, and is not
   * skin on the wrong side.
   */
  byHand: { saidMm2: 20, mostLostMm2: 40, mostWrong: 0.03, lumpMm2: 8, leans: 2, seamFineMm: 0.4, squareMm: 0.4, jumpMm: 0.03, rough: { stepMm: 0.05, spanMm: 1.5, leastMm: 3 }, again: { mm2: 0.5, toothMm: 0.02, share: 0.005, sideShare: 0.005 }, others: { wrongMm2: 8, most: 2, clearMm2: 2 }, wholeShare: 0.9, splinterShare: 0.0005, backShare: 0.5, /** What of a finished cut counts as a lip, a hole or a scrap at its seam (packages/mesh/src/rimCheck.ts, where each is explained). Chosen on six cuts of one figure 150 mm tall. NOT TESTED in print. */ rim: { lipMm2: 0.3, lipMm: 0.5, holeMm2: 0.5, leastMm2: 0.005 }, sharp: { sharpMm: 0.03, skinMm: 0.8 }, line: { curtainMm: 0.7 }, /** Where a cut that came off catches once its seams are made even, the seam gives way and not the cut (packages/mesh/src/evenOff.ts): it stays as cut within `reachMm` of each place where it catches, what still catches after that is held too, `rounds` times; then all of the seam goes only `share` of its way; then none. Chosen on one head of hair 150 mm tall. NOT TESTED in print. */ seamBack: { reachMm: 1.5, rounds: 2, share: 0.5 }, seamAfter: { stepMm: 0.1, evenMm: 1, mostMm: 0.35, cornerDeg: 50, cornerMm: 1.5, bandMm: 1 }, bands: { edgeShare: 0.6, areaShare: 0.35, besideShare: 0.03, leastMm2: 20, leastMm: 0.8 } },
  handCutTime: { secondMs: 1000, minuteSeconds: 60, escapeAfterMs: 1000 },
  /** A small spot of another colour that was counted to the wrong area, the end of an eyebrow under the hair (packages/mesh/src/straySpots.ts, where each is explained). Chosen on four figures. */
  straySpots: { contrast: 25, rimShare: 0.75, mostShare: 0.02 },
  cutCrumbs: { speckMm: 0.9, skinShare: 0.15, insideMm3: 1000, longMm: 4, chosenMm: 2, chosenShare: 0.01, leftShare: 0.02 },
  /**
   * From cleanup 35 a crumb whose skin shows is joined to the part it lies on (packages/mesh/src/crumbsBack.ts, where each is explained): thrown away it
   * left bare patches of up to 25 mm2 on figures 80 to 110 mm tall. Skin under `seenMm2` is a dot of 0.6 mm. So is a lump of any size with no more
   * skin than `skinShare` of its surface, where a part is cut along its own edge (`lumpsBack`): one of 1038 mm3 with 4 % came loose as a part. And so is
   * a leftover of up to `leftMm3`, whatever skin it has: chips of 6.6 and 11.5 mm3 became parts, and the smallest part that was asked for had 19.6.
   * `closeMm`: the lump of 1038 mm3 shared 747 mm2 of face with the hair, and together they were closed only with points so near made one; volume and skin stayed as they were. NOT TESTED in print.
   */
  crumbsBack: { seenMm2: 0.3, heldShare: 0.3, skinShare: 0.15, leftMm3: 15, closeMm: 0.01 },
  /**
   * A part of a plan stays on when its finished cut leaves more skin that shows on neither part than `bareMm2`, or puts more on the wrong one than
   * `wrongMm2` (all patches of `cutCheck`): on a figure of the usual height, as the square of the height on others, or as `bareShare` and `wrongShare`
   * of the skin of the part, whichever is more, once it can wait for no other part. On four figures of 94 to 110 mm the good cuts lost up to 3.4 mm2 and had up to 16 mm2 on the wrong part;
   * torn hair lost 30 (0.7 %) and had 165 there (3.5 %), and a whole head of hair with two small bare spots lost 8 (0.1 %).
   * While it can still wait, only `whileWaiting` as much may be on the wrong one: a skirt with 24 there had 15 once another part was gone.
   */
  plannedCut: { bareMm2: 12, wrongMm2: 55, bareShare: 0.002, wrongShare: 0.01, whileWaiting: 0.5, /** Of what hangs on such a part and would catch, no more may be left out than shows so much, mm2 (`pull.dropsSeenMm2` is for a part cut off by hand): with 20 the slice of an ear was gone. */ dropsSeenMm2: 4 },
  /** From cleanup 28, of what was chosen too: a splinter without skin of the figure, up to this size, mm3, about 1.7 mm each way (`CutCrumbSizes.hiddenMm3`). NOT TESTED in print. */
  hiddenCrumb: { hiddenMm3: 5 },
  /**
   * From cleanup 28, instead of `pull.pegWorth`: pegs are printed by themselves and glued in, so room for one decides between two ways off that
   * are about as good, and no longer makes up for skin on the wrong part. With 0.05 a face with arms went up past the chest and left
   * 60 mm2 of skin on the wrong part, with this 19 mm2.
   */
  loosePull: { pegWorth: 0.01 },
  /**
   * From cleanup 28: a straight cut that leaves more skin in sight on the wrong part than both of these, further than `nearMm` from its line, is not
   * made while a plan is cut. The part waits until more is off, and stays on when that does not help (packages/mesh/src/pullOrder.ts, `leftOver`).
   * On six real figures the cuts that looked right left up to 9 mm2, or up to 0.9 % of the part; one that tore a brooch left 13 mm2 (1.4 %),
   * one with a patch of skirt at the front 67 mm2 (2.6 %). NOT TESTED in print.
   */
  ragged: { nearMm: 0.2, mostMm2: 10, mostShare: 0.01 },
  /**
   * In which order hair and a face come off, and when a top that arms go round is planned in a front and a back (packages/mesh/src/pullOrder.ts,
   * where each number is explained; owner, 2026-12-27: no seam across bare shoulders). `pull`: looked at more coarsely than for a cut. Chosen
   * on six real figures. NOT TESTED in print.
   */
  pullOrder: { nearMm: 0.2, cellMm: 0.35, gainMm2: 3, gainShare: 0.25, heldShare: 0.25, halvesFromMm2: 1, halfShare: 0.2, planes: 7, leansDeg: [0, 30] as readonly number[], halfWrong: 0.06, pull: { roughTriangles: 30000, fineTriangles: 150000 } },
  manyColours: {
    // Sleeve openings, NOT TESTED in print. Lengths scale from a 150 mm figure.
    cuff: {
      rimShare: 0.75, // At least this much of an opening must meet one sleeve or band.
      hemMm: 1.2, // Protect this width of the hem where the bodice touches an opening.
      sideMm: 7, // Minimum distance from the centre of the face to exclude collars.
      dropMm: 9, // Bare skin has to extend this far below the opening.
      riseMm: 6, // Sleeve fabric must continue this far above it.
      bandMm: 8, // Greatest mean width of a contrasting hem.
      searchMm: 3.5, // How far into a skin-coloured rim to look for the recessed edge.
      smoothCost: 0.08, // Relative cost per mm in a deep groove compared with flat skin.
      pull: 0.09, // Cost per square mm moved away from the colour boundary.
      innerGroove: 0.09, // Minimum mean recess at a second edge below the puff.
      innerFull: 0.33, // A shallow crease at the bottom of a band gets full weight here.
      innerRadius: 0.97, // The arm must narrow by at least 3% below the band.
      grooveGain: 0.02, // Required increase in mean groove strength to move a seam.
    },
    paletteOne: 11, largeShare: 0.03, leastLarge: 2, mostOnHead: 0.35, mostBelow: 0.1, mostHair: 0.5, headShare: 0.33, faceShare: 0.2, shadeDeg: 9, shadeLight: 20, shadeMost: 50, softShare: 0.5, greyStrength: 10, thinMm: 2, patternTimes: 1.25, smallShare: 0.008, leastMm2: 20, grooveShare: 0.4, bodyLow: 0.15, bodyEnds: 0.15, bodyShare: 0.25, secondShare: 0.15, twinTimes: 1.6, twinGroove: 0.25, stainApart: 26, stainDeg: 15, stainOther: 0.25, whiteApart: 14, whiteEven: 0.2, whiteMm: 5, whiteMost: 0.8, foldMm: 4, cuffShare: 0.25, allShare: 0.97, onShare: 0.06, evenMm: 2.5, groove: [0.15, 0.6] as readonly [number, number] },
  /**
   * Parts of a plan made one by hand, and one divided (apps/web/src/split/groupJob.ts, where each number is explained; owner, 2026-12-28).
   * Chosen on the made-up doll and two figures. NOT TESTED in print.
   */
  planGroup: { touchMm: 1, mostBetween: 2, leastMm2: 3, scrapMm2: 20, narrowMm: 3, keepAfterMs: 800, lookAfterMs: 350 },
  /**
   * Parts by shape and colour together (packages/mesh/src/shapeParts.ts and faceParts.ts, apps/web/src/split/shapePlan.ts, where each number is
   * explained; lengths for a figure of 150 mm). `on`: false gives the plan by colour alone. Chosen on six figures and made-up ones, NOT TESTED on
   * prints: whether a mouth or an eyebrow so small prints well is not known, so eyebrows come only with "More parts".
   */
  shapeParts: {
    on: true,
    weigh: { hair: 0.25, layer: 0.5, small: 0.3 }, heldMm: 14, natural: 0.43, worth: [0.36, 300] as readonly [number, number], painted: { border: 0.7, closes: 0.35, strip: 0.4, gem: [0.8, 0.9] as readonly [number, number] }, onSmall: 20, row: { least: 6, times: 1.6, worth: 0.3 }, stray: { halfMm: 1.2, mostMm2: 40, border: 0.65 }, tones: { share: 0.12, ofAll: 0.04, fold: 0.4 }, hidden: { farMm: 15, share: 0.6 }, bandBetween: { share: 0.3, onHair: 0.75 }, stain: { most: 0.5, off: 30, between: 0.15 }, skin: { leastMm2: 5, share: 0.3, border: 0.15, hands: 0.3, neck: 0.5, thread: 0.02 }, under: { low: 0.1, share: 0.5 }, mouthMm: 0.6, smallMouth: { openMm: 1.2, rimMm: 0.3, lineMm: 0.3 }, speckMm2: 0.4, further: 0.03, furtherMm2: 20,
    goesOn: { reachMm: 25, line: [0.6, 0.25] as readonly [number, number], along: 4, thing: 0.025, colour: [0.1, 0.8] as readonly [number, number], leastMm2: 8, mostShare: 0.4, leastLineMm: 5, heart: 0.6 },
    face: { offSkin: 26, darker: 25, lash: 45, bridgeMm: 0.5, lashMm: 0.8, mouthMm2: 3, browMm2: [2, 30] as readonly [number, number], blind: [0.55, 0.2] as readonly [number, number] },
    // Every colour its own part (everyColour.ts, owner, 2026-12-27): two lines of a 0.4 mm nozzle, and what fingers can hold. NOT TESTED on prints.
    every: { thinMm: 0.84, coreShare: 0.1, holdMm: 5, holdMm2: 10, hiddenMm2: 40, shade: { deg: 12, grey: 14, light: 40, wideMm: 2 }, speckMm2: 2, goesOn: 0.2, worth: [0.5, 300] as readonly [number, number] },
    shape: { patches: 8000, foldCost: 8, rays: 8, raysDeg: 45, bend: [10, 70] as readonly [number, number], thickTimes: 3, standsOut: 3, closes: [0.35, 0.65] as readonly [number, number], fullMm2: 600, leastMm2: 30, least: 0.12, most: 24, twinMm: 12, twinTimes: 1.6, twinShare: 0.3, oneShare: 0.5, seamMm: 3, seamFold: 0.95 },
  },
  /**
   * Give each area its own color (packages/mesh/src/grooveAreas.ts, apps/web/src/split/grooveDesk.ts): the areas of a plain figure between its grooves, by the
   * same way as `shapeParts.shape`, but with areas as small as an eye, and flat ones too (`closes`): a belly plate is no thing that stands out by itself.
   * `usualMm`: so large and sure an area has to be to be there from the start (`GrooveAreaSizes`), and no more than `usualMost`; the others come with "Areas". Chosen on made-up figures and one private one. `rest`: as `shapeParts.goesOn`. `evenMm`: how far a border may move to become smooth, with the ends of its slider. `filaments`: so many different ones at most, each at least
   * `differs` (CIEDE2000) from the others; from those at home when at least `leastOwn` of them are. `body`: about the color of the largest area.
   */
  grooveColours: {
    sizes: { groove: [0.15, 0.6] as readonly [number, number], usualMm: 2, rest: { reachMm: 25, line: [0.6, 0.25] as readonly [number, number], along: 4, thing: 0.025, colour: [0.1, 0.8] as readonly [number, number], leastMm2: 8, mostShare: 0.4, leastLineMm: 5, heart: 0.6 }, evenFold: 0.6,
      shape: { patches: 20000, foldCost: 8, rays: 8, raysDeg: 45, bend: [30, 90] as readonly [number, number], thickTimes: 3, standsOut: 1, closes: [-1, 0] as readonly [number, number], fullMm2: 30, leastMm2: 3, least: 0.15, most: 120, twinMm: 12, twinTimes: 1.6, twinShare: 0.3, oneShare: 0.5, seamMm: 1.5, seamFold: 0.95 } },
    usualMost: 40, evenMm: 1, evenRangeMm: [0, 4] as readonly [number, number], evenStepMm: 0.5, filaments: 24, differs: 9, leastOwn: 8, body: '#d9d2c5',
  },
  /**
   * Finding the limbs of a figure by its shape (packages/mesh/src/limbs.ts, where each number is explained). Chosen on two figures and
   * on made-up ones, NOT TESTED on prints.
   */
  limbs: {
    points: 30000, samples: 32, leastLength: 0.06, mostShare: 0.45, leastGrowth: 1.5, mostInner: 0.35, moreGrowth: 1.4, flare: 2, flareGrowth: 2.5, flareTo: 1.3,
    stubby: 0.45, mostSpill: 0.3, step: 0.2, tries: 8, turns: [15, 30, 45] as readonly number[], moves: 0.2, starts: 3, finer: [0.35, 0.15] as readonly number[], gain: 0.6,
    stay: 0.2, graze: 6, clear: 2, mostMore: 2, leastLess: 0.9, round: 0.5, behind: [0.5, 1, 1.5] as readonly number[],
  },
  /**
   * A limb that comes out of another colour, an arm out of a shell, is cut where it goes in (packages/mesh/src/limbEdge.ts): its colour is
   * followed onto the body up to `reach` times the radius of the joint; at least `leastColourShare` of the edge must then lie along a
   * change of colour, and the skin of the body taken along is at most `mostStub` times that of the limb, or the cut stays flat. A line
   * through the limb's own colour counts `farther` more at the end of the reach than at the joint. Chosen on two figures and on made-up
   * ones, NOT TESTED on prints.
   * A tail needs only `tailColourShare` of its edge along a change of colour (owner, 2026-12-21: the tail is a part of its own, cut
   * where it enters the shell, and the shell must not keep its root): a tail of the body's colour comes out from under the rim of a
   * shell, which lies over a part of its root only, and the rest of the edge is the shortest line across under it (measured: 0.46 on
   * a made-up figure whose rim lies over the upper half of the root, 0.74 on a 150 mm turtle whose tail is held between rim and belly).
   * Where the edge was closed across the limb's own colour and that colour soon ends beyond it (at most `rootMost` times the skin of
   * the limb: the root of that turtle's tail runs on under the rim and ends there, 0.18; a colour that goes on over the body is far
   * more), what lies beyond is the limb's root and comes off with it, as a foot: what lies inside `rootPoints` points round the root,
   * `rootOutMm` outside its skin, so that no skin of the root is left behind. The foot ends at the plane
   * through the line where the root's colour ends, `rootLift` of the root's size beyond it (1 mm for that turtle's root at 150 mm; as much again and its shell could no longer be cut along its rim): there the root lies against what it grew out of, and what
   * is cut along that line afterwards (a shell along its rim) has to find it whole. The foot takes the root, not its neighbours:
   * where skin of another colour, `rootOtherMm2` or more of one colour, lies inside what the points span, the foot ends at a plane
   * before that skin when that costs at most `rootSpare` of the root's own skin; at most `rootPlanes` such planes. (On that turtle
   * one plane, before the yellow of the belly; a plane before the white rim over the root would cost 27 % of the root, and the
   * foot would no longer come off: the tail still takes 86 mm2 of the rim with it at 150 mm.) NOT TESTED in print.
   */
  limbEdge: { reach: 3, leastColourShare: 0.6, tailColourShare: 0.35, mostStub: 1, farther: 0.5, rootMost: 0.5, rootPoints: 96, rootOutMm: 0.3, rootLift: 0.033, rootOtherMm2: 15, rootSpare: 0.08, rootPlanes: 6 },
  /**
   * A seam drawn by hand, dot by dot (Draw dots): points `stepMm` apart, made smoother `rounds` times; a groove at least `grooveDeg`
   * sharp costs only 1 - `groove` of the way to follow, and a dot put down within `snapMm` of one moves into it. A closed seam lying
   * within `flatMm`, or `flatShare` of its width, of a plane is cut flat along that plane. Chosen on a test post, NOT TESTED on prints.
   */
  seam: { stepMm: 1, rounds: 12, groove: 0.8, grooveDeg: 40, flatMm: 1.5, flatShare: 0.06, snapMm: 3, cornerDeg: 55 },
  /**
   * Dots put on a planned cut so that it can be changed (CX-45b): `first` to begin with, more where the line through them strays more than
   * `nearMm` from the cut, `most` at most, at least `apartMm` apart.
   */
  placeDots: { first: 6, most: 28, nearMm: 0.6, apartMm: 2 },
  /**
   * Dragging the seam of a finished joint: it is cut again this long after a point was let go, so that another one can be taken hold of first. `flatMm`, or
   * `flatShare` of its width: only a line that lies this near to one plane is cut straight; any other goes through the points as they were put.
   * The line goes along the edge the point lies on (`snap`), while that is within `asideMm` of the even line, and leaves it over `easeMm`; it goes no further out than the point itself, but for `beyondMm`, and never back beside itself closer
   * than `tongueMm`, two walls of a 0.4 mm nozzle, which would leave a thin tongue on one of the parts. When that takes the worker longer
   * than `quickMs`, only once the point rests. A straight cut stays straight but near the moved stretch, where its face goes to the line (`bend`,
   * packages/mesh/src/bentPlane.ts, where each number is explained). `rest`: a side laid down by hand stays when the part, cut again, still stands on `share` of what it stood on, counted within `withinMm` of
   * its lowest place; one that stood on less than `leastMm2` goes on as it lay. `crumbMm3`: a piece of the same cut smaller than this is nothing that
   * could be printed (a cube of under half a mm) and is joined again before the new cut; any larger one is a part and stays. NOT TESTED in print.
   */
  seamDrag: { crumbMm3: 0.1, waitMs: 1200, flatMm: 0.2, flatShare: 0.002, easeMm: 4, asideMm: 2.5, beyondMm: 0.1, tongueMm: 0.8, quickMs: 80, bend: { stepMm: 0.4, slope: 2.5, leastMm: 4 }, rest: { withinMm: 0.05, share: 0.5, leastMm2: 1 } },
  /**
   * Snap to edges, in Draw around it: the drawn line goes to a groove or a border of two colours within `nearMm` (packages/mesh/src/snapLine.ts,
   * where each number is explained), further where the dots lie far apart. `dotMm`: how far one dot goes that is moved on a closed line.
   * `differFull`: colours so far apart (Lab) make a border in full; softer ones, as of a blush on a cheek, draw the line less.
   * `sameMm`: dots nearer to each other than that are one. `dots`: how the finished line is given its own dots, closer than those put
   * on a planned cut, since an outline has more bends than a joint. `takenMm`: a second edge that is taken gets a dot every so far. Chosen on one figure of 830,000 triangles, NOT TESTED in print.
   */
  snap: { nearMm: 3, farMm: 6, farShare: 0.2, stepMm: 1.5, hollowMm: 0.9, hollowFull: 0.2, leastEdge: 0.2, awayWeight: 0.6, turnWeight: 1, rounds: 6, differFull: 30, dotMm: 1.5, sameMm: 0.5, dots: { first: 8, most: 60, nearMm: 0.2, apartMm: 1.5 }, takenMm: 6 },
  /**
   * One stroke across a limb, in Draw around it: the closed line round it, moved to the groove or color border beside the stroke
   * (packages/mesh/src/knife.ts, where each number is explained). Chosen on made-up limbs, NOT TESTED in print.
   */
  knife: { shortShare: 0.15, asideMm: 6, asideShare: 0.4, turnDeg: 20, tiltDeg: 30, steps: 2, rounds: 4, sameLength: 0.6, leastShare: 0.35, moreShare: 0.15, awayCost: 0.1, places: 48 },
  /**
   * A stretch of a drawn line that climbs over something that is grown together with the part (packages/mesh/src/goesBehind.ts, where each
   * number is explained). Chosen on made-up shapes and the skirts, hands and braid of five figures, NOT TESTED in print.
   */
  goesBehind: { riseMm: 1.5, riseShare: 0.1, stepShare: { one: 0.5, both: 0.3 }, joinedShare: 0.25, stepMm: 0.4, crumbShare: 0.02, reachShare: 0.4 },
  /**
   * What one click on a model takes (packages/mesh/src/pickModel.ts, where each number is explained; mm and mm2 are for a model of
   * 150 mm). It also needs `mostColours` (`filaments.most`), `limbs`, `limbEdge` with `partPlan.outlineMm`, and `loop` (`edgeCut`).
   * `cut`: what has a name for sure on one part of a figure that was cut (packages/mesh/src/wholeFigure.ts). Chosen on made-up figures and on six real ones.
   * Chosen on two figures and on made-up ones, NOT TESTED in print.
   */
  pick: { leastMm2: 5, thinMm: 2, softShare: 0.5, rimShare: 0.3, smallShare: 0.03, mostShare: 0.45, holeShare: 0.25, clear: 3, stands: 1.8, flushShare: 0.35, same: 0.7, root: 2, branch: 0.5, snapMm: 2, jointMm: 4, evenMm: 4, overMm: 20, reachMm: 40, cut: { whole: 0.9, leg: { end: 0.15, joint: 0.55, side: 0.03, foot: 0.12 }, arm: { from: 0.3, to: 0.8, side: 0.15, back: 0.05 }, head: { end: 0.8, side: 0.1 }, tail: { joint: 0.6, side: 0.1 }, face: { top: 0.8, mid: 0.6 }, nearCut: 0.03, eyes: { above: 0.6, level: 0.04, middle: 0.2, least: 0.001 }, belly: { tall: 0.6, least: 0.06 } } },
  /**
   * A cut along a closed seam that does not lie flat (packages/mesh/src/curveCut.ts): behind the seam the cut runs inward at `wallDeg`
   * from upright, steeper where it would go in more than `mostIn` of the way to the middle, to one flat floor `marginMm` below the
   * lowest point of the seam, at least `leastFloorMm2`; the piece stands on that floor without support. The seam is followed in steps
   * of `stepMm`, `mostSteps` at most; the tool reaches `collarMm` out of the skin; a cut whose seam would lie more than `nearMm` from
   * the line as drawn is refused. The wall is evened out where the seam climbs: how far in it reaches at the floor changes by `evenIn`
   * mm per mm along the seam at most, under a point of the seam it stays `clearIn` of the way short of every lower point of the seam,
   * and its slope is evened over `evenMm` along the seam (measured on one arm of a 150 mm figure: the deepest bay in the edge of the
   * floor 4.4 mm before, 1.9 mm with these; at 0.3 for `clearIn`, or 6 mm for `evenMm`, the cut came out of the skin). Where the piece
   * does not come free with an even wall, it is cut as before. Chosen on a test post and one figure, NOT TESTED on prints.
   * The recess left in the rest is always deeper than the piece that goes into it (owner, 2026-12-21; the parts are glued): its floor
   * lies `endGapMm` under the floor of the piece and its wall stands `gapMm` back from the wall of the piece, square to it, but for a
   * strip `ledgeMm` wide under the seam, where the two touch so that no gap shows on the skin. These are the numbers of the pegs
   * (`pegs.gapMm`, `pegs.endGapMm`) and of the tapered seats (`clean.sizes.ledgeMm`), and a test keeps them the same.
   * `footGapMm`: the room all round a foot (the root of a limb that comes off with it, beside its plug; CX-41). More than the gaps
   * above and what pegs are looked for across (the wider of them + 0.05 mm), so that the plug alone seats the piece and its floor
   * carries the peg. NOT TESTED in print.
   */
  curveCut: { marginMm: 1, wallDeg: 45, mostIn: 0.6, collarMm: 0.5, nearMm: 1.5, leastFloorMm2: 4, stepMm: 1, mostSteps: 240, evenIn: 0.3, clearIn: 0.5, evenMm: 3, gapMm: 0.15, endGapMm: 0.4, ledgeMm: 0.2, footGapMm: 0.5 },
  /**
   * The joints of a planned figure (packages/mesh/src/naturalJoints.ts, where each number is explained; owner, 2026-12-31: a taper wherever it can
   * be made). `crumbMm2`: skin of a thing in places smaller than this is no thing on a part, and `placeMm2`: a further place of one that is as large has a joint of its own. `smallShare`: of the skin of a part; less is too small for a
   * flat face of its own, a mouth, and stays on what it lies on; where that is also less than `leftShare` of the thing, an earlier cut left it there. `mostOffMm`: a taper whose seam leaves its line by more
   * is not kept, and up to `goodOffMm` the other side is not tried for a better one. Chosen on one plain figure, NOT TESTED on prints. `lip`: what hangs over a joint, a cuff over a wrist.
   * `close`: where the seam of the cut that was chosen is off by more than `offMm`, it is made again in finer steps, and where it goes on outward the sheet may turn faster from one step to the next: where a
   * line turned a corner beside an ear the sheet shaved a strip of up to 1 mm off the hair. Such a cut takes about twice as long. The better of the two is kept.
   */
  naturalJoints: { mostThings: 10, mostGroups: 4000, line: { stepMm: 0.5, evenMm: 1.2, outMm: 0, bandMm: 2, away: -0.3 }, leastMm: 1, leastRingMm: 8, mostUneven: 0.45, lip: { stripMm: 2.5, reachMm: 4, mostShare: 0.9 }, crumbMm2: 3, placeMm2: 20, smallShare: 0.008, leftShare: 0.5, goodOffMm: 0.3, mostOffMm: 1.5, close: { offMm: 0.2, stepMm: 0.5, mostSteps: 480, turnMm: 0.004, awayMm: 0.0005 } },
  /**
   * A joint that tapers in from the seam itself and then is flat (packages/mesh/src/edgeTaper.ts; W-75; owner, 2026-12-28), along a drawn line and
   * for a straight cut; the rest of its numbers are those of `curveCut`. `deepMm`: the flat face behind the lowest place of the line;
   * `leanDeg`: the wall from upright, 45 prints without support; `mostIn`: never further in than this share of the way to the middle, so
   * that most of the cut is flat; the room is on the taper and the flat faces lie nearly on each other, as with `jointRoom.flatBack`.
   * `less`: shares of the depth tried where it has no room. `range`: the ends of its sliders. NOT TESTED in print.
   */
  taperCut: { deepMm: 2, leanDeg: 45, gapMm: 0.2, flatGapMm: 0.1, mostIn: 0.35, leastFloorMm2: 2, leastDeepMm: 0.8, less: [1, 0.75, 0.5] as readonly number[], range: { deepMm: [0.8, 15] as const, leanDeg: [5, 60] as const, gapMm: [0.05, 0.5] as const } },
  /**
   * A part cut off along any closed loop on its skin, with a plug that has the outline of the cut (packages/mesh/src/loopPlug.ts, CX-56b).
   * The plug: `heightMm` out of the face where it is lowest, its wall leaning in by `taperDeg`, over `coverShare` of the cut face; its
   * corners rounded with `roundMm` at least, never narrower than `leastMm`; an outline whose radius changes by less than `turnMm`
   * could turn in its hole and gets a flat at `flatAt` of its radius. The hole is wider by `gapMm`, square to the wall, and deeper
   * by `endGapMm`: the numbers of the pegs (`pegs.gapMm`, `pegs.endGapMm`), and a test keeps them the same. `wallMm` of material
   * stays round the hole and behind it, or the plug is refused with the largest that fits.
   * The face: a plane where the loop lies within `flatMm` of one, or `flatShare` of its width (as `seam`); otherwise the most even
   * face through the loop, of about `nodes` points, that stays `insideMm` under the skin; it may lie outside the part over
   * `leaveShare` of itself at most. A loop is followed in `mostPoints` points at most and goes round `leastMm2` at least. The tool
   * that cuts is `slabMm` thick; the seam may lie `nearMm` from the loop (as `curveCut.nearMm`).
   * The way in: clear for the height of the plug and `clearMm` more, `clearMostMm` at most, but for `clearShare` of the cut face;
   * where the way straight off the face is not, ways leaning from it by `tiltsDeg` are tried to `ways` sides.
   * A line that crosses itself, seen along the way: a small ring in it, no longer than `tidyMm` or `tidyShare` of the line, whichever is
   * more, and where its two strands lie within `tidyMm` of each other, is taken out; else the ways that lean by `untangleDeg` are tried.
   * Which of the two has the plug is chosen by the support both need, with the overhang of `wayUp`.
   * Chosen on made-up shapes and two figures on screen. NOT TESTED in print: nothing is sliced or printed, and no fit is proven.
   */
  loopPlug: { heightMm: 4, taperDeg: 8, coverShare: 0.45, gapMm: 0.15, endGapMm: 0.4, wallMm: 1.2, roundMm: 1, leastMm: 3, turnMm: 0.6, flatAt: 0.7, flatMm: 1.5, flatShare: 0.06, mostPoints: 400, nodes: 2000, insideMm: 0.6, leaveShare: 0.02, leastMm2: 4, slabMm: 0.6, nearMm: 1.5, clearMm: 1, clearMostMm: 12, clearShare: 0.02, tiltsDeg: [15, 30] as readonly number[], ways: 8, tidyMm: 3, tidyShare: 0.08, untangleDeg: [15, 30, 45, 60] as readonly number[] },
  /**
   * The splitting tools (Click a part, Draw around it) make the cut once before Cut is pressed, and refuse it where a piece would be
   * thinner than `leastThickMm` along the way it comes off: two layers of 0.2 mm. Under that it is a film, not a part: a line drawn a
   * hair under the end of something cut a wafer of 0.005 mm off without a word. An inlay on a flat face is 0.6 mm (`loopPlug.slabMm`)
   * and stays. Only for a new cut: one that was kept is made again as it was. NOT TESTED in print.
   * `besideLineMm`: how wide a strip of skin beside a drawn line tells which side is inside, tried one after the other, mm: a wide one
   * bears a line that is not exactly on an edge, a narrow one keeps to its own side of a thin rim.
   * `edgeFromLineMm`: how far the edge of that skin may lie from the line, mm. It goes along whole triangles, so on a plain box it can be a
   * whole side away. A line drawn by hand on a figure of 394,000 triangles lay 0.75 mm from it at most.
   */
  cutTools: { leastThickMm: 0.4, besideLineMm: [1, 0.3], edgeFromLineMm: 3 },
  /**
   * Split it for me cuts a limb where it goes into another colour, an arm or a leg into a shell (owner, 2026-12-21): the seam lies on
   * the edge of that colour (`limbEdge`), and behind it the cut runs inward to a flat floor (`curveCut`), which takes one large peg.
   * `kinds`: which limbs; a head stays cut flat. The edge is followed in steps of `stepMm` and evened out over `evenMm`, so
   * that the cut face has no crease at every triangle. The seam lies `outMm` outside the edge, on the body: a limb whose skin stands
   * upright at its edge, or leans out over it, only comes off whole when the cut begins a little outside it (measured on a 150 mm
   * figure: at 0 three of four limbs stayed joined beside the cut, at 0.5 all four came off). A limb whose cut cannot be made so is
   * cut flat as before.
   * A limb that lies against what it comes out of, a curled tail against the back of a shell, has its edge in a groove: its skin
   * leans out over the line (`away`, as below). Over more than `grooveShare` of the line, and the limb is cut on outward through
   * that groove as a rim is (`groove`), since a cut closed straight above the line would go through the limb itself (measured on
   * that figure: the tail 0.82, refused closed above the line and cut free through the groove; the arms 0.09 and 0.11, the legs 0).
   * A shell is cut along its rim the same way when it can come off so (`shell`): the rim is the edge of the shell's colour with every
   * large area that lies at least `rimShare` on the shell's side of its flat cut, and of what is left of a limb cut flat when that is
   * more than `leastLeft` of the limb; its outline is smoothed over `smoothMm`. The body comes out of the shell toward the side the
   * shell does not face, with the flat floor inside the shell. The rim lies in a groove whose sides lean every way (a round bead on
   * one side, the body leaning out over it on the other: 28% of the rim on a 150 mm turtle, where `away`, a cosine read from the
   * triangles within `bandMm`, counts it), so the cut is not closed straight above the rim: it goes on outward through the groove
   * (`groove`, packages/mesh/src/curveCut.ts), `reachMm` far, the way the skin within `bandMm` of the rim opens, evened over `evenMm`,
   * rising outward by `riseDeg` and falling by `fallDeg` at most. What is joined to both sides across the groove, the root of a tail
   * that goes through under the rim, is cut through beside the rim (`clean`, cleanup 14: the sheet turns, in steps of `stepDeg` and as
   * steep as `riseDeg`, to where it goes through least material, and a line on the side of a groove goes on to its bottom, up to `foldMm`
   * further in; so no flakes and threads of the rim stay on the body): up to `farShare` of the seam may lie further than
   * `curveCut.nearMm` from the rim (4% on that turtle, 20 mm at most, round the root of its tail). A shell that does not come off
   * so is cut flat as before. A tail cut along its own edge comes off before the shell, and the rim goes straight across where
   * it sat, so nothing of it stays on the shell; only what is left of a limb cut flat goes with the rim. NOT TESTED in print.
   * `clear` (CX-42): a rim that is a bead curls under between the groove and its widest line, and rests on support there when the shell
   * lies on its opening. The seam can go to that widest line instead (`clearRim`); the plan offers it beside the groove, which stays the
   * usual one. What leans out over more than `leanDeg` goes to the body, at most `reachMm` from the groove and `mostShare` of the
   * shell's skin, and only when `leastMm2` and `leastShare` less of what shows rests on support than any way it could lie with the seam
   * in the groove; judged as a skin `skinMm` thick, the other ways looked for with `care`. The body counts as having a colour when that
   * covers `colourShare` of its skin. NOT TESTED in print.
   * `shallow`: where the flat face lies near under the groove, beside a neck, the wall between them goes in `inMm`, leaning `mostDeg` from upright at
   * most (cleanup 31): at `curveCut.wallDeg` it ran on close under the bead, and the rim of the shell was 0.23 mm thin. 2.5 to 5 mm and 65 to 72 degrees all mended it.
   * `hang`: a stretch of the line that hangs in front of its groove, beside the neck, is brought back into it, and
   * over what a limb covers it goes on in the bend of the groove (packages/mesh/src/rimInGroove.ts, where each
   * number is explained). A cut through a groove whose seam the check after it names (`cutCheck.runMm`) is tried again along
   * the other lines of the plan: with only the places that hang by `nextLeastMm`, then by `hangMm`, and as it was; the one that strays least is kept. Chosen on a turtle made for it and one figure; NOT TESTED in print.
   */
  /**
   * A band of another colour round a part, the white bead round a turtle's shell, comes off as a ring of its own (CX-64; `bandCut.ts` in
   * packages/mesh). The middle keeps a plug that goes through the ring: from the line between the two colours the wall goes straight in
   * for `edgeMm`, inward at 45 degrees for `lipMm`, the lip the ring lies on, and on leaning inward by `leanDeg`, so that skin of the band that curls under comes off with it. The line passes
   * straight over the end of a groove: its points further than `offMm` from the line evened out over `straightMm` are left out. The hole of the ring is wider by `gapMm`,
   * and the two touch only `ledgeMm` under the line. Above the line the cut goes `sheetMm` outward the way the groove opens (read within
   * `bandMm`, evened over `evenMm`, rising by `riseDeg` at least). The plan offers it for a shell whose rim has between `leastArea` and
   * `mostArea` of the shell's skin in another colour, with a line between the two at least `leastRound` as long as the shell's edge; not
   * ticked to begin with. Measured on one figure of 150 mm; NOT TESTED in print.
   */
  bandCut: { edgeMm: 1.2, lipMm: 1.5, leanDeg: 25, straightMm: 12, offMm: 0.6, sheetMm: 3, riseDeg: 30, bandMm: 2, evenMm: 3, gapMm: 0.15, ledgeMm: 0.2, stepMm: 1, mostSteps: 480, nearMm: 1.5, farShare: 0.15, leastShare: 0.005, leastArea: 0.08, mostArea: 0.6, leastRound: 0.6 },
  edgeCut: { kinds: ['arm', 'leg', 'tail'] as readonly string[], grooveShare: 0.5, stepMm: 1, evenMm: 3, outMm: 0.5, shell: true, rimShare: 0.5, leastLeft: 0.05, smoothMm: 2, bandMm: 2, away: -0.3, groove: { reachMm: 12, bandMm: 2, riseDeg: 75, fallDeg: 45, evenMm: 3, farShare: 0.1 }, clean: { riseDeg: 88, clear: { stepDeg: 4, turnMm: 0.1, awayMm: 0.002, foldMm: 1 } }, shallow: { inMm: 3, mostDeg: 70 }, hang: { nearMm: 3, leastMm: 0.3, nextLeastMm: 0.8, hangMm: 6, togetherMm: 6, joinMm: 0.5, endMm: 6, overMm: 3, unsureMm: 2, besideMm: 4, mostBendDeg: 50, bendMm: 3 }, clear: { leanDeg: 50, reachMm: 12, mostShare: 0.25, leastMm2: 100, leastShare: 0.5, skinMm: 2, care: 0.5, colourShare: 0.04 } },
  /**
   * A part larger than the plate cut into a grid whose pieces slide into each other (packages/mesh/src/gridCut.ts): at most `most` pieces
   * each way, `edgeMm` clear of the sides of the plate. The rails, the largest first that has `wallMm` of solid round it; `gapMm` of room
   * beside a rail and `endGapMm` at its end. The groove is `mouthMm` wider where it begins, for a first layer that spreads. A piece
   * under `leastMm3` or `leastThickMm` goes with the one beside it, and so does one under `asideShare` of the main piece it is cut off from, where a face of `holdShare` of its size holds it. First values: the gap of a rail this long is not print-tested yet.
   * `places`: where the cuts lie (packages/mesh/src/gridPlaces.ts, `GridPlaceSizes`): what a mm of a cut costs in an eye or the mouth, the
   * face, other bare skin and elsewhere, and what a piece more costs; moved by hand a cut stays `leastMm` from the next. Chosen by looking at seven figures.
   */
  gridCut: { most: 6, edgeMm: 3, rails: GRID_RAILS, wallMm: 2, leastLongMm: 10, mostLongMm: 40, apartMm: 40, mouthMm: 0.4, leastMm3: 300, leastThickMm: 3, asideShare: 0.1, holdShare: 0.25, gapMm: 0.15, endGapMm: 0.4, places: { feature: 1000, face: 30, skin: 5, front: 1.5, back: 0.7, under: 0.2, line: 0.4, flat: 0.5, piece: 0.15, missing: 3, faceTimes: 2, eyes: { leastMm2: 1, mostMm2: 120, darker: 25, alike: 1.8, levelMm: 4, apartMm: 35 }, spareMm: { search: 6, side: Math.max(...GRID_RAILS.map((r) => r.deepMm)), up: 12 }, uneven: 0.3, groove: [0.15, 0.6] as readonly [number, number], least: 0.12, leastMm: 10, grazeMm: 1 } },
  /**
   * Flat cuts that print (packages/mesh/src/flatCut.ts): a limb's plane is turned by `turns` degrees to `ways` sides and moved along
   * the limb by `moves` radii of the joint, and the one is taken with which the limb, standing on its cut face, needs least support;
   * leaving the joint counts against it (`stay`), moving in toward the body for it (`inGain`). A shell is cut by one plane fitted to its
   * edge and moved in until only `shellLefts` of it stays on the body; an area with which more than `shellMostBite` of its size in
   * skin of the body would come off is no shell and stays cut along its own edge (0.28: a turtle's shell measured 0.27 once its
   * limbs were cut in their creases, a belly painted on a round body 0.30).
   * Where a line that the model already has goes round the limb at its joint, a crease or a change of colour (owner, 2026-12-21, as
   * the KitCut add-on for Blender puts a seam in a groove), the seam is put in it: a triangle lies in a line within `lineMm` of a
   * change of colour or where the skin rises around it by `creaseAt` per mm; the line must go `ringShare` of the way round and lie
   * within `ringFlat` radii of one plane, which is tried too, moved by `ringMoves`. A seam one radius from the line costs `lineGain`
   * times what leaving the joint costs. The best is then turned and moved finer (`fineTurns`, `fineMoves`) toward the line while it
   * prints as well, to within `freeMm3`. A limb that needs support standing on a face in the line but not lying another way on at
   * least `liesMm2` of itself, a leg on its sole, is cut in the line (`others` planes are looked at so, with `otherCare`). No plane
   * is taken whose cut would go round more than `faceMost` times what its seam does, and `faceMm2`.
   * Each number is explained in the file. Chosen on two figures, NOT TESTED on prints.
   */
  flatCut: {
    turns: [15, 30, 45] as readonly number[], ways: 8, moves: [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1] as readonly number[], mostMore: 2, leastLess: 0.7, reach: 2.5, belowMm: 1, close: 16,
    stay: 0.003, inGain: 1, colourGain: 0.5, lineMm: 1.5, creaseAt: 0.2, lineGain: 6, freeMm3: 50, fineTurns: [6, 3, 1.5] as readonly number[], fineMoves: [0.1, 0.05, 0.025] as readonly number[], ringAt: 0.5, ringShare: 0.6, ringOut: 0.5, ringFlat: 0.4, ringMoves: [-0.2, -0.1, 0, 0.1, 0.2] as readonly number[], others: 4, otherCare: 0.5, faceMost: 1.3, faceMm2: 20, liesMm2: 20, shellTurns: [5, 10, 15, 20] as readonly number[], shellLefts: [0.02] as readonly number[], shellBite: 0.5, shellLeft: 3, shellMostBite: 0.28, shellSame: 0.3,
  },
  /**
   * A small thing that lies in the surface, an eye or a mouth, cut straight back as a plug (packages/mesh/src/inlay.ts; owner,
   * 2026-12-21, as the KitCut add-on for Blender cuts a region by its groove): along its outline, followed in steps of `stepMm`,
   * straight back to a flat back `depthsMm` behind its lowest point (the deepest that leaves `behindMm` of the body behind it). The
   * lower edge of the back is slanted at 45 degrees over `taperMm`, and so is the hole: a tapered seat. Above that the hole is wider
   * by the gap of the pegs, except for `clean.sizes.ledgeMm` at the surface. What stands out more than `mostHigh` times the width of
   * its face is no inlay. The hole is always deeper than the plug (owner, 2026-12-21; the plug is glued in): its floor lies
   * `endGapMm` under the back of the plug (the number of the pegs, `pegs.endGapMm`; a test keeps them the same), `behindMm` of the
   * body stays behind that floor, and the slant of the hole stands back from that of the plug by the gap of the pegs as well.
   * NOT TESTED in print.
   */
  /**
   * The deep flat back of an eye, a mouth, a brow or the middle of a flower (packages/mesh/src/deepBack.ts, where each number is explained; cleanup 27).
   * Of two printed eyes of 8 x 7 mm, 1 to 1.5 mm thick behind their edge, one failed; with 4.7 to 5 mm in all, made by hand, nothing begins in the
   * air. `gapMm`: eyes with 0.12 a side sat a little loose in a print (brows and a mouth with 0.10 held without glue), so a deep one gets 0.065.
   * NOT PROVEN YET, print pending (2026-12-27).
   */
  deepInlay: { thickShare: 0.85, leastMm: 2, mostMm: 12, tries: [1, 0.85, 0.7, 0.55, 0.4] as readonly number[], faceMm: 0.8, closeDeg: 3, stepMm: 0.25, narrowMm: 0.5, gapMm: 0.065, endGapMm: 0.2, spreadMm: 0.1, spreadHighMm: 0.3, wallMm: 0.8, edgeShare: 0.6, /** Less than this of its layers hanging out past 45 degrees is no overhang, mm2. */ hangsMm2: 0.1, /** Under real lashes 0.05 to 0.6 % of the eye lie in the open, and an eye must not lose its back for that; under an arm that hangs off the body it was 4.4 %, and seen. */ openShare: 0.01 },
  /**
   * How such a back may lean (cleanup 27; owner, 2026-12-27: a flat back is the rule). `degs` are tried towards `ways` sides. What of the seen face
   * lies less than `flatDeg` off flat shows its layers as steps. On four real eyes a lean of 30 degrees brought that from 25 to 12 % and from 51 to 8 %. NOT TESTED in print.
   */
  leanBack: { degs: [10, 15, 20, 25, 30] as readonly number[], ways: 16, flatDeg: 20, footShare: 0.5, gainShare: 0.05 },
  inlay: { depthsMm: [3, 2, 1.2] as readonly number[], taperMm: 0.8, stepMm: 0.5, behindMm: 0.8, mostHigh: 0.6, endGapMm: 0.4, /** The plan suggests an inlay for what rises and falls by less than this times the size of its face. */ flat: 0.5 },
  /**
   * From cleanup 8 an inlay may take skin that was not chosen with it, and leave skin that was chosen on the body, by this share of the
   * area at most. Its smoothed outline does both by under a hundredth on the eyes and the mouth of real models; a plug that reached
   * through to a jaw, or left claws behind, did by a quarter and more. By itself, as a split kept before is cut again without it.
   */
  inlayAstray: 0.05,
  /** An inlay smaller than this that would leave or take more than that is tried again with its outline followed in steps of `stepMm` (cleanup 29). NOT TESTED in print. */
  inlayTiny: { mostMm2: 20, stepMm: 0.15 },
  /**
   * From cleanup 9 a claw has a flat underside, on which it prints, and lies on a rim of its shelf (`oneBody.shelfMm`) that is `rimMm`
   * wide; inside the rim the shelf is sunk by the gap, where `floorMm` of the foot stay under it. Between the hole of its plug and its edge
   * at least `wallMm` of the foot stay, one printed line. The rim is two of them side by side: Bambu Studio leaves one of 0.2 mm out, and
   * lays two lines over each other on one of 0.5 mm. NOT TESTED in print.
   */
  clawSeat: { rimMm: 0.8, floorMm: 0.4, wallMm: 0.42 },
  /**
   * From cleanup 11 the claws of one foot come off as one piece (packages/mesh/src/clawRow.ts; owner, 2026-12-23: tiny ones that sit
   * together are cut out as one). They go together when each has at most `mostMm2` of skin (those of a real figure have about 42; one
   * as large as 150, some 10 mm long, is easy to hold by itself), when there is at most `apartMm` between one and the next (1.3 there; the strip that
   * joins them is seen between them, and further apart it would be seen as a thing of its own), and when they point the same way to within
   * `turnDeg` (24 there). The strip is as high as the shelf of a claw by itself (`oneBody.shelfMm`, four layers) and goes in `backMm` behind
   * the middle of the claws; the sole keeps an edge of `wallMm` beside it, two printed lines and the gap. Nothing narrower than
   * `leastMm`, two printed lines, stays on the foot between two claws. NOT TESTED in print.
   */
  clawRow: { mostMm2: 150, apartMm: 4, turnDeg: 60, backMm: 3, wallMm: 1.2, leastMm: 0.84 },
  /**
   * The plug behind an eye or a mouth (cleanup 6; owner, 2026-12-21: "tapers in slightly then transitions to the round plug"): from the
   * outline at the surface it narrows at 45 degrees or steeper to a rounded outline of the first of `shares` that fits, then goes
   * straight back by the first of `deepsMm` that the body has room for. The finer waves of the outline fade (`waves`), the plug is
   * `leastMm` wide at least and begins `faceMm` under the lowest skin. Room as for `inlay`. NOT TESTED in print.
   */
  inlayPlug: { shares: [0.7, 0.8, 0.88] as readonly number[], deepsMm: [1.5, 1] as readonly number[], waves: 2.5, leastMm: 2, faceMm: 0.8 },
  /** Of an eye or a mouth so much is left everywhere between its skin and the slope behind it, mm (cleanup 14, `PlugSizes.skinMm`): one printed line of a 0.4 nozzle. Its edge ran out to nothing in the groove round an eye. NOT TESTED in print. */
  inlaySkinMm: 0.42,
  /**
   * Seams along an edge of colour (packages/mesh/src/smoothSeam.ts; cleanup 12; owner, 2026-12-23: seams made smooth and the colour beside
   * them fixed by the app itself). `evenSeam`: one line with a point every `stepMm` is laid through the teeth of the triangles, so stiff
   * that waves shorter than about three times `evenMm` fade, and nowhere further than `mostMm` from the edge of the colour, or
   * `foldMm` where the surface folds inward by more than `foldDeg` along it: the corner of a mouth lies in a fold that hides the seam. A turn
   * sharper than `cornerDeg` within `cornerMm` to both sides is a corner of the shape and stays. Specks under `speckMm2` go with what is
   * around them. `seamColour`: a sliver of the other side's colour within `sliverMm` of the seam, three printed lines, takes the colour of
   * its own side, read up to `lookMm` further off; one that goes on beyond is a detail, a stripe or a spot, and stays;
   * what is left between them up to `crumbMm2`, a dot of a 0.4 nozzle, goes along. Colours that differ
   * by less than `leastDiffers` (of 441) have no slivers; one belongs to the other side from `share` of the way there on, when it lies
   * within `offLine` of the way between the two. One with more than `hangs` of its border against a patch that stays belongs to that. Chosen on two figures.
   */
  /** A piece of a cut that no plan asked for and that is as large as this, mm3, is no crumb: it gets a name, and is told. The last part of the plan on such a piece takes all of it, from `lastShare` of its skin on. */
  strayPiece: { leastMm3: 100, lastShare: 0.8 },
  /**
   * A natural part that comes straight off (packages/mesh/src/pull.ts, where each number is explained; owner, 2026-12-25: "only 25 parts out
   * of 76 has a connector"). Tried on six real figures of 0.5 to 1.1 million triangles. NOT TESTED in print: the room between the
   * faces and round the pegs is that of the other connectors or less, and no part has been put together yet.
   */
  pull: {
    ways: 162, roughTriangles: 60000, roughMm: 1.5, best: 6, apartDeg: 25, fineTriangles: 300000, fineMm: 0.8, mostWrong: 0.12, handWrong: 0.02, lean: 0.02, wallMm: 1.2, rise: 1.5, gapMm: 0.1, gapInMm: 1,
    widthsMm: [10, 8, 6, 5, 4, 3, 2.5, 2] as readonly number[], endGapMm: 0.4, leastDeepMm: 1.2, mostDeepMm: 8, leastShare: 0.6, behindMm: 0.8, rootMm: 2, apart: 4, goodPegMm: 6, pegWorth: 0.05, cells: 60, fineCells: 200, touchMm2: 20, touches: 4, bandMm: 0.3, slideMm: [0.3, 0.6, 1, 1.5], catchMm: [0.25, 0.6, 1.2, 2.2, 3.5, 5, 7, 10, 14], catchLeastMm3: 0.02, catchAgain: 1.17, catchShare: 0.05, takeShare: 0.1, hiddenShare: 0.25, tries: 3, looseSkin: 0.15, swellMm: 12, shellMm: 3, wholeCells: 110, looseMm3: 20, givesMm3: 150, givesSeenMm2: 4, dropsSeenMm2: 20, dropsOtherMm2: 1.5, sight: SIGHT, ownMm3: 2000, ownTakeShare: 0.25, ownSeenMm2: 20, join: { share: 2, seenShare: 0.15 }, stayMm2: 100,
  },
  heldBy: HELD_BY,
  /**
   * The flat back of a small part (packages/mesh/src/flatBack.ts, where each number is explained; cleanup 27). The seat is two layers of
   * 0.2 mm deep at least, or there is none; the gap is that of the pegs. The rim is wider than the gap, so that the hole does not show.
   * A cut that gives a small part a back of at least `enough` of what it covers, with at most `littleMm3` of support, is flat enough as it
   * is: the rim alone, narrower than half a printed line, is counted down to the plate as up to 8 mm3 on a flower of 10 mm. Tried on the small parts of six real figures: first layers of 38 to 55 mm2 under flowers, as large as those made by hand. NOT TESTED in print.
   */
  flatBack: { seatsMm: [0.8, 0.4, 0] as readonly number[], seatFrom: 0.25, leanDeg: 8, leanMm: 1, edgeMm: 0.25, rimMm: 0.18, roundMm: 0.3, gapMm: 0.15, endGapMm: 0.2, behindMm: 0.8, fillMm: 1.6, fillShare: 0.16, slopes: [1, 0.5, 0] as readonly number[], slopeShare: 0.5, slopeTo: 0.08, ownPlane: { thin: 0.35, mostDeg: 15 }, leastMm2: 5, leastShare: 0.35 },
  /**
   * From cleanup 35 the back of a small part lies where half of what it covers has come down (`FlatBackSizes.raise` in packages/mesh/src/flatBack.ts),
   * with the rest as a pad under it, `inMm` inside its edge. Tried on five flowers of two real figures: 0.2 to 2.6 mm3 of filling behind the petals
   * where there were 1.7 to 18.7, first layers of 34 to 62 mm2; on four of them there were 21 to 35 before, and next to no support. It has no seat to line up in. NOT TESTED in print.
   */
  flatRaise: { to: 0.5, inMm: 0.6 },
  /**
   * From cleanup 36 the same back has even walls and a smooth pad (`CleanRaise` in packages/mesh/src/flatBack.ts), as five flowers of two real
   * figures were cut by hand: before, the wall under a petal was the torn face that the cut leaves there. With `wallMm` 0.55, as by hand, filling showed beside the upper petals; with 0.3 none does. On the five: backs of 36 to 60 mm2, 0.5 to 1.9 mm3 to hold up. NOT TESTED in print.
   */
  flatEven: { to: 0.5, inMm: 0.8, clean: { wallMm: 0.3, evenMm: 0.25, padEvenMm: 0.8, padLeastMm2: 2 } },
  flatEnough: { enough: 0.6, littleMm3: 8, /** So much of the back has to sit in the rest for it to line up there by itself. */ sits: 0.3, /** It is laid on its flat back while that is still this share of the box round it there: after a later cut through the back it is laid like any other part. */ standsOn: 0.12 },
  /**
   * The hidden face behind the seam of a part that comes straight off (cleanup 24; owner, 2026-12-28: "taper in a little and then cut flat",
   * "starting from the edge to make sure no edge is uneven"). `rise`: how steep the taper goes into the part, rise over run; the flat face
   * leans no more than `mostLeanDeg` with the seam and lies up to `beyondMm` past it. Only a joint of `leastMm2` that becomes flat over
   * `leastFlat` of itself gets one. The part stays `wallMm` thick beside it, no flat face is made where more than `mostThin` of it would end at that wall, and nearer to the seam than that allows `wedge` times as thick
   * as it is far from there. No peg is built on such a cut (owner, 2026-12-28: "flat with no connector or separate peg"), so that it can lie on
   * its face; of ways about as clean, up to `worth` of the skin of the part, the one with the most flat is taken. Tried on models, NOT TESTED in print.
   */
  pullFlat: { rise: 7, mostLeanDeg: 52, smooth: true, beyondMm: 4, leastMm2: 20, leastFlat: 0.2, narrowMm: 1.5, wallMm: 2, mostThin: 0.1, wedge: 0.6, worth: 0.05 },
  /** The same for a cut kept with cleanup 24 or 25. From 26 on (`smooth`) the face may lean both ways, further with the seam, for a narrower taper, whose edge runs evenly. */
  pullFlat24: { rise: 5, mostLeanDeg: 35, beyondMm: 4, leastMm2: 20, leastFlat: 0.2, narrowMm: 1.5, wallMm: 2, mostThin: 0.1, wedge: 0.6, worth: 0.05 },
  /**
   * From cleanup 36 a planned part with a flat back that leaves more than `leastMm2` of skin on the wrong side of the cut is cut a second time where its joint is long and
   * narrow, as that of a hair band (`strip` of `PullSizes` in packages/mesh/src/pull.ts), and keeps that cut where no more than `share` of that skin is left there.
   * On a real band the flat back was in lumps, and 12 mm2 of the band stayed on the hair, 3 with this. NOT TESTED in print.
   */
  pullStrip: { leastMm2: 5, share: 0.5, times: 4, sharp: { sharpMm: 0.02, skinMm: 1, jumpMm: 0.03, seamFineMm: 0.3 } },
  /**
   * From cleanup 36 a planned part with a flat back that leaves more than `leastMm2` of what shows on the wrong side or bare is also cut along its next ways, and then along the
   * best of them, if that is better, leaned by `leanBy` (rise over run) to each side; the best is kept where it leaves no more than `share` of that. On a real bodice the way with the flat back
   * left 28 mm2, the next one 10, and that one leaned 6. NOT TESTED in print.
   */
  pullCleaner: { leastMm2: 5, share: 0.5, leanBy: 0.25 },
  /**
   * From cleanup 36 a speck of skin up to this large, mm2, that lies in the hidden face of a cut before is no skin for the next straight cut (`specksMm2` of `PullSizes`): about the
   * square of a printed line. On a real figure such specks were 0.001 to 0.14 mm2, and one of 0.024 left a horn of 3 mm.
   */
  specksMm2: 0.2,
  /**
   * Room behind the seam of a joint (packages/mesh/src/jointRoom.ts, where each number is explained; owner, 2026-12-27: a printed head
   * "doesn't sit flush on the top while the bottom is tight", with 0.15 mm all over a large bowl; a mouth and eyebrows with 0.10 to 0.12 mm
   * a side pressed in well, so small parts keep what they had). `rimMm` and `bowlMm`: chosen by the owner after one test print on an A1, one
   * joint (a large bowl, rim 0.15), three values (inside 0.15, 0.25, 0.38; 2026-12-27). Not proven for other joints, printers or filaments.
   * All the others, `flatMm` too, are NOT TESTED in print.
   */
  jointRoom: {
    bandMm: 1.2, rampMm: 1.2, ledgeMm: 0.2, slope: 0.5, rimMm: 0.15, bentLeast: 0.02, bentFull: 0.15, flatMm: 0.2, bowlMm: 0.25, leastAcrossMm: 6, largeMm: 25, wallMm: 0.8,
    alongCos: [0.5, 0.2] as const, stepShare: 0.02, stepMm: [0.3, 0.7] as const,
    /**
     * A joint with a taper and then a flat face (cleanup 24): the room is on the taper, and the two flat faces lie nearly on each other, for a tighter
     * fit (owner, 2026-12-28: "the taper can be slightly smaller to accommodate any differences"). NOT TESTED in print.
     */
    flatBack: { flatMm: 0.1, bowlMm: 0.1, taperMm: 0.2 },
    /** The tip of a square peg that goes in along the way of the part leans in over this much. */
    bevelMm: 0.5,
    /**
     * The first layer of a part that is printed on a hidden flat face of its joint is set back by `backMm`, all of it up to `fullMm` above the
     * plate and less and less up to `goneMm` (cleanup 23; 2026-12-28), but only where the face keeps `leastShare` of itself, and
     * nothing within `clearMm` of what is seen. A printed head stood 0.5 to 1 mm out of its hair though the model had 0.24 mm of hidden
     * room: a first layer 0.3 mm wider is enough to jam it in the model. That this was the cause is likely, not proven. NOT TESTED in print.
     */
    firstLayer: { backMm: 0.3, fullMm: 0.2, goneMm: 0.6, clearMm: 0.05, leastShare: 0.75 },
  },
  /** Room for one part in another, made by hand (packages/mesh/src/makeRoom.ts): with the gaps of `jointRoom`, for small parts too. What is cut loose and is no larger than `looseMm3` goes. NOT TESTED in print. */
  makeRoom: { looseMm3: 1 },
  /**
   * What goes along with a part that is held because only what shows of it was chosen, such as the ruffle under a skirt
   * (packages/mesh/src/unseen.ts, where each number is explained; cleanup 17). Tried on one real figure. NOT TESTED in print.
   */
  unseen: { ...SIGHT, nearMm: 10, topShare: 0.98, columnMm: 0.8 },
  /**
   * Something small on skin of one even colour, an eye with its lashes, taken whole (packages/mesh/src/wholeMark.ts, where each number is
   * explained; cleanup 16; owner, 2026-12-25: "i can still see some eye lashes remaining on the face"). `line`: its edge is evened far less than
   * that of a limb, by less than the margin, so that the tips of the lashes stay on it. `outline`: what is seen of it from in front, which its plug is
   * cut along (`SilhouetteSizes` in inlay.ts). Tried on the eyes of six figures. NOT TESTED in print.
   */
  wholeMark: { roundMm: [1, 3] as const, evenShare: 0.5, evenLab: 14, share: 0.5, gapMm: 0.4, farMm: 2, marginMm: 0.2, mostMm: 0.8, pureShare: 0.75, besideLab: 8, speckShare: 0.2, speckMm: 1.5, colourMm: 1.5, line: { stepMm: 0.15, evenMm: 0.8, mostMm: 0.2, cornerMm: 0.6 }, outline: { addMm: 0.08, closeMm: 0.2, stepMm: 0.3, openMm: 1, mostAstray: 0.12, lastShare: 0.6 } },
  /**
   * From cleanup 35 only what lies in the skin is taken for an eye or a mouth and gets its lashes and rim (packages/mesh/src/liesIn.ts): as flat as
   * `flat` or more, or standing out by no more than `out`. On six figures and a turtle the eyes and mouths had 0.75 or more, or -0.04 or less; arms,
   * legs, flowers, sleeves and collars had 0.50 or less and 0.03 or more. An arm taken for an eye took a wedge of 36 mm2 of the bodice along.
   */
  markLies: { flat: 0.62, out: 0 },
  /** From cleanup 28 a part divided inside its own colour stays as it was chosen: on six figures an eye has up to 2 % of its own colour round it, the front and the back of a top 9 and 16 %. */
  dividedMark: { dividedShare: 0.05 },
  evenSeam: { stepMm: 0.25, evenMm: 3, mostMm: 0.8, foldMm: 0.2, foldDeg: 45, cornerDeg: 50, cornerMm: 1.5, speckMm2: 2 },
  /**
   * A small ring in the even line of a cut, an eye or a dot (cleanup 30; found by reading the code, 2026-12-29: "outlines shorter than 18.85 mm keep their
   * jagged line"). Its line is no stiffer than `ringShare` of its length over 2 pi, down to `leastEvenMm`; below that it stays as it is. Measured on
   * rings on a ball, teeth of 0.4 mm: radius 1 to 1.5 mm stayed in teeth before and now lie within 0.1 to 0.15 mm of the circle; radius 2.5 mm was drawn
   * in by 0.12 mm all round (a tenth of its area) and now by 0.01. NOT TESTED on prints.
   */
  evenRing: { ringShare: 0.4, leastEvenMm: 0.25 },
  /**
   * A cut along the whole edge of what a line drawn by hand goes round (cleanup 30; asked 2026-12-29: on a skirt with triangles 1 to 3 mm long half of
   * such an edge lay within 0.16 mm of the line, 95 % within 0.64, the worst 1.04). `givenMm`: where the even line of the edge runs within this of the
   * drawn line, the skin is divided on the drawn line itself; the edge of that skin may lie up to `cutTools.edgeFromLineMm` from the line, its even line
   * lies in the middle of its teeth. `keptMm`: the line is kept with the cut with only as many points as it needs to stay within this. Measured on a
   * ball of 20 mm with triangles 5 mm long: the edge 0.59 mm beside the line at the 95th of a hundred before, all of it within 0.09 mm now, which is
   * how far the flat triangles lie inside the ball. `curtainMm`: along the drawn line the skin is divided by a curtain hung through it, which hangs
   * the way the skin faces within this of the line. Measured on five lines round three private figures, 176 to 292 mm long, through pleats and
   * what stands on a skirt: of the edge 33 to 59 % lay within 0.1 mm of the line with an even line of its own, 91.5 to 100 % with the line given,
   * and 95.5 to 100 % with the curtain of 1 mm too (0.5 mm: 94.7 to 100 %; 2 mm: 91 % on the worst). What stays off the line are a few places of
   * 2 to 4 mm each where something stands on the skin. Through the app's own path (the area inside the line, the edge made even by the worker) on
   * three of them: 33, 51 and 36 % within 0.1 mm before, 100, 99.8 and 95.4 % now. NOT TESTED with a line drawn by hand in the browser, the cut
   * after it was not made, and nothing was printed.
   */
  evenGiven: { givenMm: 2, keptMm: 0.01, curtainMm: 1 },
  /**
   * The lines where two colours meet inside a part (packages/mesh/src/colourLines.ts, where each number is explained; CX-61; owner,
   * 2026-12-23: "where color joins, lines will be smooth"). Finer than the seam of a cut, as an eye has details of 1 mm. Chosen on two
   * figures and on made-up ones, NOT TESTED on prints.
   */
  colourLines: { stepMm: 0.2, evenMm: 1.4, mostMm: 0.6, foldMm: 0.2, foldDeg: 45, cornerDeg: 50, cornerMm: 1, speckMm2: 0, leastEvenMm: 0.3, shadeDeg: 18, shadeLight: 35, hueOff: 10, shadeMost: 25, dotMm2: 0.5, thinMm: 0.25, blendMm: 1, offLine: 40, clean: 0.12, blurMm: 1.2, softMm: 0.25, toothDeg: 14, toothMm: 0.05, leastMm: 2, lostShare: 0.15, splinterMm: 0.03,
    /**
     * Lines brought into the groove beside them (packages/mesh/src/grooveLines.ts; owner, 2026-12-25: "color edges ... run in the grooves"). Chosen on six figures of
     * 150 mm: wider grooves put the edge of a 1.5 mm lace beside it, a share of 0.6 left a rim half in each colour. NOT TESTED on prints.
     */
    grooves: { grooveMm: 0.5, aroundMm: 2, leastMm: 0.02, reachMm: 1.6, lowMm: 0.04, inGroove: 0.8, cheaper: 0.6, darkMm: 3, darkLight: 25, mostLost: 0.5, stripeShare: 0.12, wholeMm2: 60, edgeMm: 0.6 },
    /**
     * Shadow painted into the folds of one colour (packages/mesh/src/foldShadow.ts explains each; CX-85; owner, 2026-12-29: "make sure color cleanup ... is accurate"). Taken by
     * itself: only what is `times` as long as wide, lies `along` of its length in the fold and fades out over `fadeMm` or more; lines painted on purpose came up to 0.21 on
     * six figures of 150 mm. The rest is offered. Without `inFold` a painted pattern in a darker shade would go too.
     */
    shadows: { mostMm: 1.5, ring: 0.8, hueDeg: 20, darker: 12, strong: 30, aroundMm2: 300, inFold: 0.05, deepMm: 0.02, times: 4, along: 0.6, fadeMm: 0.25, lostShare: 0.04, edge: 4, edgeMm: 0.8, eyeMm: 5, inMm2: 200 },
    /** No line is moved across a bit with a shade this far (of 441) from its filament colour and wider than a soft edge (2026-12-29: the brown brow of a figure with yellow hair was lost). */
    ownShade: { off: 120, wideMm: 0.7 },
    /** Part of a patch that is nearly one shade, for it to keep that: a pink sole does not take the red of a dress. */
    sameShade: 0.6,
    /** Small patches that are meant (packages/mesh/src/smallDetails.ts explains each; CX-86; owner, 2026-12-29). */
    details: { seenMm2: 0.04, together: 2, far: 12, between: 0.2, offWay: 40, own: 5 },
    /** No line lies further from where it was painted than this, or on triangles over 0.4 mm than one of them, looked at both ways at the end. A border of 1 mm steps on fine triangles had moved by 0.3 mm. */
    hold: { offMm: 0.2, ofSide: 1 } },
  /**
   * Colour lines of a model that is painted by a picture (packages/mesh/src/alongPicture.ts; CX-62, 2026-12-24): triangles the picture shows
   * several filament colours on are divided down to `stepMm`, less than the width of a line from a 0.4 mm nozzle: with 0.2 a figure kept 5 % more
   * triangles and took longer, and the edge of an iris came out no rounder. The line has teeth of that size
   * only, so it is laid less stiff (`evenMm`) and no further off than `mostMm`: the tip of an iris stays where the picture has it.
   * `thin` (thinBits.ts): bits narrower than one printed line (`lineMm`) or smaller than `dotMm2`, in a colour further than `unlike` from the
   * picture there, take the colour round them; colours less than `same` apart are one (both of 441). NOT TESTED on prints.
   */
  alongPicture: { stepMm: 0.3, evenMm: 0.8, mostMm: 0.25, thin: { lineMm: 0.42, dotMm2: 0.5, same: 30, unlike: 40 }},
  /** Patches that look out of place (packages/mesh/src/strays.ts explains each; CX-66). Chosen on six figures: only offered, never ticked beforehand. */
  /** Dark lines in folds that could be shadow or painted: from this size on, mm2, and at most so many are offered. */
  shadowOffer: { leastMm2: 1, most: 12 },
  /** Small spots that Fix colours leaves, offered to be cleaned by a click (packages/mesh/src/smallSpots.ts). Partners, such as two eyes: as in `strays`. */
  smallSpots: { twinMm: 3, twinTimes: 1.6, same: 12, most: 12 },
  strays: { areaMm2: 300, leastMm2: 1.5, mostMm2: 100, elsewhereMm2: 1500, mainShare: 0.25, hue: 0.14, bendDeg: 5.8, compact: [0.3, 1] as const /* a flat disc is 1: the round centre of a flower came to 1.16 */, twinMm: 8, twinTimes: 1.4, pattern: 3, patternTimes: 2.5 },
  /**
   * Places that look wrong, worst first (packages/mesh/src/faults.ts explains each; CX-81). Chosen on six figures of 90 to 150 mm: only named and shown,
   * each is put right by a click. `radiusMm`, `stay`: what runs over a groove is brushed over with this, inside its own area.
   */
  faults: { grooveMm: 1, aroundMm: 2, neck: 0.72, middle: 0.55, through: 25, leastMm2: 0.8, mostMm2: 150, most: 12, differs: 14, hue: 0.13, hueOver: 0.16, shapedMm: 0.03, elsewhereMm2: 1500, shaped: 0.6, strong: 60, shapedStrong: 0.8, overShare: 0.42, wideMm: 0.25, lineMm: 0.42, twinMm: 6, twinTimes: 1.6, pattern: 3, patternTimes: 2.5, eyeMm: 5, fix: { rimMm: 1.5, tint: 0.06, aside: 60, ringMm: 1.5 } },
  /**
   * Small parts offered in one colour (packages/mesh/src/oneColour.ts explains each; CX-84). Chosen on six figures of 90 to 150 mm: shoes with the purple
   * and green of a dress on them are offered, blush, flowers, soles, hems, earrings and hair ties are not. NOT TESTED on prints.
   */
  oneColour: { nearLab: 16, jump: 22, leastPartMm2: 15, mostPartMm2: 600, leastMm2: 1.5, share: 0.45, ringMm: 0.6, soft: 0.4, softToo: 0.25, open: 0.12, hue: 9, shapedMm: 0.03, shaped: 0.5, eyeMm: 5, inMm2: 200 },
  /**
   * Even out wide surfaces (packages/mesh/src/evenWide.ts explains each; CX-82). Chosen on six figures of 90 to 150 mm: skirts and backs move by up to
   * 0.2 mm, faces, hair, hands and folds do not. `eyeMm`, `inMm2`: the skin so near an eye is the face, with what lies in it up to this size. NOT TESTED on prints.
   */
  evenWide: { waveMm: 10, nearMm: 0.6, freeMm: 3, mostMm: 0.2, roundMm: 3, wideMm: 3, flatMm: 14, thinMm: 7, leastMm2: 25, wideShare: 0.45, turnCos: 0.5, eyeMm: 5, inMm2: 200 },
  /** Fill between grooves (CX-67). `depthsMm`: how deep a groove has to be, from Smaller to Larger; `usual`: which of them first. */
  fill: { grooveMm: 1, aroundMm: 2, neck: 0.72, middle: 0.55, through: 25, edgeMm: 1.5, lowMm: 0.04, islandShare: 0.02, betweenMm: 1, evenMm: 1.4, mostMm: 0.6, depthsMm: [0.015, 0.03, 0.05, 0.08, 0.13], usual: 1, /** All stripes of a ring by turns (CX-69, `stripes.ts`): chosen on the two sleeves of one figure. */ stripes: { alike: 6, shares: 0.34, painted: 1, ours: 0.7, offBy: 32, most: 24 } },
  /**
   * Lines that a repair does not run over (packages/mesh/src/folds.ts, where each number is explained; owner, 2026-12-26). Chosen on made-up
   * folds and on two figures of 150 mm, whose triangles are 0.3 to 0.4 mm. NOT TESTED on prints.
   */
  folds: { closeMm: 0.6, wideTimes: 2.5, turn: 0.45, weak: 0.5, round: 0.5, times: 1.3, longMm: 4, wrinkle: 3 },
  /**
   * Brushes on the shape (packages/mesh/src/brush.ts explains `sizes`). A dab every `apartShare` of the half width. A model of larger triangles than
   * `fineMm` is divided first, up to `mostTriangles`. Every stroke can be taken back while the tool is open.
   */
  brush: {
    wideMm: 6, wideRangeMm: [1, 30] as const, wideStepMm: 0.5, strength: 0.5, strengthRange: [0.05, 1] as const, apartShare: 0.25, fineMm: 0.8, mostTriangles: 1_200_000, strokeMost: 4000, mostStrokes: 5000, mirrorCos: 0.5,
    sizes: { rounds: 8, roundSteps: 6, keep: 0.98, lift: 0.05, fade: 1, crisp: 0.3, crispMost: 0.012, crispDeep: 0.15, crispNet: 12, crispSteps: 3, softSteps: 6, crispWide: 40, wrinkle: 4, mostPull: 1, pullStep: 0.15, turnCos: 0.2, smoothWrinkle: 2, smoothBy: 0.6, smoothWide: 0.4, levelBy: 0.5, fillLow: 0.01, asideCos: 0.5, asideSteps: 12, leastShare: 0.4, sideShare: 0.12, sideMm: 0.12, mostHalved: 300_000 },
  },
  /** Rebuild a patch (packages/mesh/src/rebuild.ts explains each). Chosen on made-up crumples and on two figures of 150 mm. */
  rebuild: { mostRim: 1500, straight: 1.6, apart: 0.35, within: 1.3, colourShare: 0.04, carry: { outShare: 0.45, evenRounds: 8, oneWay: [0.7, 0.9] as [number, number] } },
  /** Colours on thin shapes (packages/mesh/src/within.ts explains each). Chosen on the lacing of one figure of 150 mm, ribbons of 1 mm. */
  thinShapes: { fine: 0.5, depthMm: 0.02, widthMm: 2.5, leastMm2: 0.5, strokeShare: 0.15, raised: { edgeMm: 0.4, evenMm: 0.35, restMm: 0.6, ownShare: 0.4 }, patternTimes: 1.4, roundMost: 0.25, heldShare: 0.7 },
  /**
   * Heal colours (packages/mesh/src/heal.ts, where each number is explained; CX-66; owner, 2026-12-24: "similar to healing or patch tool in
   * Photoshop"). Yellow patches of a few mm with a smudge round them on brown hair, on a figure of 150 mm, set the first sizes. The brush is
   * `brushMm` wide to begin with, between the ends of `brushRangeMm`. A stroke keeps at most `strokeMost` points, and `undoMost` of the
   * marks made last can be taken back one by one: each keeps the whole model. Chosen on two figures, NOT TESTED on prints.
   */
  heal: { reachMm: 16, mostReachMm: 64, mostMm2: 300, smudgeMm: 3, rimMm: 0.2, roundMm: 3, differs: 6, mostDiffers: 14, leastShare: 0.12, goneShare: 0.0002, holeMm2: 1.5, light: 0.6, alike: 9, strokeTimes: 12, crumbMm2: 0.4, foldCos: 0.9, brushMm: 4, brushRangeMm: [0.5, 20] as const, brushStepMm: 0.5, strokeMost: 300, undoMost: 30 },
  /** A planned part follows the colour line of a model made ready no further than this from the edge it was planned with, mm (`carryChoice`): as far as `colourLines` may lay a line. */
  carriedMm: 0.6,
  /**
   * Get your model ready (packages/mesh/src/ready.ts, mend.ts and loose.ts; CX-62). `mend.gapMm`: open edges this near to each other
   * were one; where they are of two surfaces that are not connected, `shells` leaves it to the user. `thin`: a triangle in a filled hole lower than `underMm` and more
   * than `times` as long is a splinter, and goes into the triangle beside it where nothing turns over by that: 0.01 mm is what a model may be
   * off by when it is saved, and half of `gapMm`. One lower than `leastMm` that has to stay is told: 0.002 mm
   * is far more than numbers are rounded by and far less than a printer shows. Slits up to `gapMm` are closed by dividing the triangle beside
   * them.
   * `loose`: a body of its own up to `crumbMm` long with up to `crumbShare` of the largest one is a crumb, a closed hollow with
   * up to `hollowShare` of its body a leftover. `through` (through.ts): skin turned inside out up to `curlMm` long or `curlThickMm` thick is a
   * curl and goes, pieces thinner than `splinterMm` beside the new line go to their neighbours. `facets`: they show when most edges turn by more than `fromDeg` on a model with at most
   * `mostTriangles`; made round, the surface may move by `limit.share` of the size of the model and by `limit.mostMm` at most, and faces with
   * `limit.corners` corners or more stay flat (a ball of 100 mm with facets of 10 degrees moves by 0.38 mm; NOT TESTED in print). A model is worth simplifying from `simplifyFrom` triangles on. `touchMm`: so near to the plate it touches it. The other sizes are those of the tools themselves.
   */
  /**
   * Rough places are made smooth by laying new skin across them, which can cut a corner. The skin of a place may move by its own
   * roughness, `times` over, and `overMm` more, real mm; a place that would move further keeps its old skin (2026-12-27: a knob of 5 mm was taken off that way).
   * `times`: the roughness of a place is that of its skin on the whole; its highest points stand out some 3 times as far (measured on skin made rough by 0.2 and 0.4 mm).
   * `mostMm`: never further than this, however rough it is, so that no real detail goes.
   */
  even: { times: 3.5, overMm: 0.1, mostMm: 0.6 },
  ready: { mend: { gapMm: 0.02, shells: 'ask', thin: { underMm: 0.01, times: 20, leastMm: 0.002 } }, through: { curlMm: 8, curlThickMm: 1, splinterMm: 0.03 }, loose: { crumbMm: 3, crumbShare: 0.001, hollowShare: 0.01 }, facets: { fromDeg: 9, mostTriangles: 60_000, limit: { share: 0.006, mostMm: 0.6, corners: 5 } }, simplifyFrom: 60_000, touchMm: 0.3 },
  seamColour: { sliverMm: 1.2, crumbMm2: 0.2, lookMm: 3, leastDiffers: 40, share: 0.3, offLine: 60, hangs: 0.2 },
  /**
   * Blur beside a seam (cleanup 13): skin that differs from its own side by more than `differs` and lies within `off` of a mix of both sides,
   * from `dark` to `bright` times as bright, goes with the slivers. Only along a side with no more than the share `others` of other colours. Its own colour is the
   * mean within `calmMm`, and a triangle that differs from that by `perMm` lends its colour as if it lay a mm further off. Chosen skin left on the rest within `edgeMm` goes too. Chosen on two
   * figures and on made-up ones, NOT TESTED on prints.
   */
  seamBlur: { differs: 14, dark: 0.5, bright: 1.2, off: 25, others: 0.1, calmMm: 2, perMm: 8, edgeMm: 0.6 },
  /**
   * The colours of all parts made clean after the cuts (packages/mesh/src/cleanColours.ts says what each is; owner, 2026-12-27). Chosen on six
   * figures by looking at every part before and after, NOT TESTED on prints. `on`: for new splits, until the person chooses otherwise.
   */
  cleanColours: {
    on: true,
    sizes: {
      reachMm: 6, reachShare: 0.25, folded: 0.6, wantedMm: 1, wantedTimes: 3, mostly: 0.7, speckMm2: 2, stripMm: 0.5, besideMm: 1.2, looseMm2: 0.6, looseMm: 0.3, along: 0.35, open: 0.3, creaseDeg: 18, flatDeg: 8,
      pure: 20, mix: 12, mixMm: 1.05, owns: 0.05, tone: 9, shine: 12, tintMm: 3, tint: 8, readMm: 2.5, readShare: 0.1, off: 25, offShare: 0.12, dark: 0.5, bright: 1.2,
      differs: 14, hangs: 0.2, bothSides: 0.3, tintMost: 30, shineMm2: 0.3, hostTimes: 3, pale: 0.3, rimMm: 0.8, leastMm2: 1, leastMm: 0.42, dots: 4, dotMm2: 0.5, dotMm: 0.25, shade: 18, shadeLight: 40, shadeMm: 1, shadeShare: 0.1, step: 0.35, strong: 50, hued: 30, hueDeg: 20, aroundMm2: 100, lineMm2: 2, drawn: { grooveMm: 0.5, aroundMm: 2, leastMm: 0.02, share: 0.1 }, same: 10, calmMm: 2,
    },
  },
  /**
   * Where a belly and the strip under the tail part (packages/mesh/src/hideSeam.ts; owner, 2026-12-23): moved on along the strip to the first
   * place where no more than `seenShare` of the seam is seen from the front, level or from up to `belowDeg` below; looked at every `stepMm`,
   * `bandMm` to both sides. When less than `leastLeft` of the strip would be left, it stays where it was.
   */
  hideSeam: { belowDeg: 15, seenShare: 0.02, stepMm: 1, bandMm: 1.5, leastLeft: 0.12 },
  /**
   * The tapered seat of an eye for a large area, a belly (packages/mesh/src/largeSeat.ts; owner, 2026-12-23): sizes as `curveCut`, with
   * the wall and the depth of the back tried in turn as `walls`, for what faces one way by `facesShare` of its area and comes off with no more
   * than `mostAstray` of its area in other skin or left behind. NOT TESTED in print.
   */
  largeSeat: { walls: [{ deg: 20, marginMm: 1 }, { deg: 45, marginMm: 0.5 }, { deg: 45, marginMm: 1.5 }] as readonly { deg: number; marginMm: number }[], facesShare: 0.5, mostAstray: 0.05, mostSteps: 400 },
  /** Where the edge of a large seat turns by more than `deg` within `mm` to both sides, the cut goes exactly to that corner (cleanup 13): even steps of 1 mm cut up to half a step off it. */
  seatCorner: { deg: 40, mm: 1 },
  /**
   * How far from the line a cut follows the rest keeps no skin, mm (cleanup 13, `CurveCutSizes.beadMm`). The skin between two points of the line lies up to
   * 0.03 mm beside it, and hairs of it stood along the seam: 0.03 to 0.08 mm wide. Chosen on two figures, NOT TESTED in print.
   *
   * The limit that follows from it, measured and tested (`fineSeam.test.ts`, `worker.seams.test.ts`): the piece gains only what the rest loses, to
   * within 0.001 mm3, so nothing overlaps and no gap opens; the two touch where a hair was taken, as they do in the tight strip under the line, and the room
   * set elsewhere stays as it was (a foot pocket is up to this much narrower right at the line). What it gains lies within 0.13 mm of the
   * line (`BEAD_REACH` times this), and at most 0.33 mm beyond where the piece ended before (`2 + BEAD_REACH` times this): that far only where the piece
   * stopped short of its line. Nothing is taken where the line goes over the face of an earlier cut, further than twice this from skin, nor where more
   * than a speck would come loose.
   */
  seamBeadMm: 0.1,
  /**
   * What the smallest built-in peg (3 mm, `pegs.post.small`) needs of the part it stands on: half its corners' width with the room, the mouth
   * and the wall round it, and the depth of its root with the wall behind it. A tapered seat that would take it gets a step there
   * (packages/mesh/src/footRoom.ts), where the piece stays `leastMm` thick in its middle. NOT TESTED in print.
   */
  footRoom: { radiusMm: 3.6, deepMm: 2.4, leastMm: 1 },
  /**
   * An inlay that cannot come out the way it faces (cleanup 8): the inside of an open mouth under the upper jaw. The way out is leaned
   * from the way it faces, over its long side and over its short side, in steps of `stepDeg` up to `mostTiltDeg`, and how much of it
   * has something else in front of it is compared from `points` places on it; something counts up to its own length along the way and
   * `beyondMm` more. Ways that leave no more than the best by `sameLeft` of its area are as good, and the middle one of them is
   * taken. Along that way it is looked at from places `spaceMm` apart, and its outline has its points that far apart: what it covers,
   * less what the body hides of it, and less what is narrower than `thinMm`. Where the body hangs over it, further off than
   * `nearMm`, the outline keeps clear of what that hides, by the first of `clearsMm` with which the cut passes its checks; what is
   * nearer is the skin right beside it, and a hairline hidden by that does not count. What lies outside that outline stays on the body:
   * at most `mostLeft` of its area, else it is no inlay. `mostHigh`: as for `inlay`, for a thing seen from where it is narrower; the
   * mouth of a real model is 1.1 to 1.4 times as long as the root of its face there. Skin that was not chosen may come with the part
   * within `rimMm` of what was chosen, where the outline is made smooth, and no more than `mostFarMm2` of it further off: that would be
   * a hole through the body. NOT TESTED in print.
   */
  inlayWay: { mostTiltDeg: 75, stepDeg: 5, points: 3000, sameLeft: 0.01, beyondMm: 5, spaceMm: 0.4, nearMm: 1, clearsMm: [0.3, 0.5, 0.8] as readonly number[], thinMm: 1, mostLeft: 0.2, mostHigh: 2, rimMm: 2, mostFarMm2: 0.5 },
  /**
   * And from cleanup 29 for what cannot come out so either: the inside of a wide open mouth, a pocket whose walls face each other. Its way
   * out is that of its opening, or leaned from it by no more than `mostTiltDeg`, and what lies behind the lips stays on the body, where it is not
   * seen from in front: at least `openShare` of the opening has to come out. The gap to what hangs over it is that of the inlay itself, so
   * none is kept clear besides at first, and it is looked at from nearer places, `spaceMm`: a mouth is 5 mm wide, and a rim of it left on the
   * face would show. A lip in the colour of the mouth with a hollow behind it would come
   * loose as a piece of its own: then, with `behind`, that hollow is filled, and all that is seen comes out in one piece, with `pastMm` round it.
   * Where that cannot be cut either, with `ownInWay`, the lip stays on the face, and less of the opening comes out. Where the check
   * before printing finds a wall too thin, those along the edge become one line wide, inward, and others end there (`leastWall`, seen in layers of `layerMm`). NOT TESTED in print.
   */
  inlayPocket: [
    { pocket: { openShare: 0.75, ownInWay: false, leastWall: POCKET_WALL }, clearsMm: [0, 0.1] as readonly number[], spaceMm: 0.2, mostTiltDeg: 15 },
    { pocket: { openShare: 0.75, ownInWay: false, behind: { pastMm: 0.2 }, leastWall: POCKET_WALL }, clearsMm: [0, 0.1] as readonly number[], spaceMm: 0.2, mostTiltDeg: 15 },
    { pocket: { openShare: 0.5, ownInWay: true, leastWall: POCKET_WALL }, clearsMm: [0, 0.1] as readonly number[], spaceMm: 0.2, mostTiltDeg: 15 },
  ],
  /** From this share of the opening of a mouth on it is said that some of it stayed on the face in its colour: a mouth is 25 to 60 mm2, too small for `byHand.saidMm2`. */
  pocketSaidShare: 0.05,
  /** Room between parts shown on the plate, and between plates. */
  plates: { gapMm: 5, betweenMm: 40, /** Of support that is made with a part and broken off after printing. */ supportColour: '#d63fa6' },
  /** Filaments for the colours of a model. `same`, `close`: how far a spool may be from a colour to be called that (CIEDE2000). Judged on a screen, NOT TESTED on printed pieces. */
  filaments: { most: 12, mostRange: [1, 24] as const, same: 4, close: 10, choices: 2, /** Two filaments may be offered to be printed as one up to this difference (CIEDE2000), and a grey one (less colour than `grey`) only with a grey one: brown and orange (18), not gold and bronze (24), nor grey and blue. Judged on a screen. A colour is offered only when leaving it out saves about so many grams. */ join: 20, grey: 8, joinGrams: 10, /** Before slicing, two shades no further apart than `close` are offered as one filament, so many offers at most, unless they meet on the figure: surfaces within `reachMm` over at least `leastMm`. NOT TESTED in print. */ alike: { offers: 3, reachMm: 0.5, leastMm: 2, /** Put together by one press for the fewest changes (print/fewest.ts), without asking for each: only closer ones. Cyan and marine blue (5.5), not red and brown (7.4). Judged on a screen. */ pressed: 6 }, brand: 'Bambu Lab', type: 'PLA',
    /** Warn when one filament per part drops at least this share of its colors. */
    missedShare: 0.15,
    /** What is suggested to buy: the plain ones for figures. Not PLA Lite, which is not sold everywhere. */
    products: ['Bambu PLA Basic', 'Bambu PLA Matte', 'Bambu PLA Silk', 'Bambu PLA Silk+'] as readonly string[],
    /**
     * Paint with filaments. `more`: other choices beside the best. `muchCloser`: another brand is shown beside a preferred one when its colour is this
     * much nearer (CIEDE2000). `hueCosts`: one of another hue has to be so much nearer for each degree (Oklab): a blue came out as purple. `lineCosts`: one of the kinds in `alsoOurs` has to be so much nearer, so that a figure is not of five kinds of PLA for differences nobody sees: a red bow came out as Tough+ Orange. `silkCosts`: a silk one shines, so its colour has to be this much nearer than that of a plain one: skin came out as shiny pink. `whites`: white stays a colour of its own beside a pale one (`paletteOf`): white gloves came out pale blue. `restTurn`: the pointer has not moved since a click while it points less than this beside it (about 5 dots). `alsoOurs`: plain ones of Bambu Lab that count here besides `products`. `finishes`: what is suggested without being asked; a product with one of the words `odd` in its name changes colour,
     * foams or is no filament for figures. `details`: a small solid spot of its own colour, as the middle of a flower, outlasts shade (`Details` in palette.ts). `carryMm`: paint goes on to skin that a cut or a repair moved at most so far. `clear`: how much of
     * the light a see-through one lets pass in the view. All judged on a screen, NOT TESTED on prints.
     */
    paint: { whites: { light: 90, grey: 6, coloured: 9, stays: 4 }, details: { seenMm2: 0.04, least: 0.0001, solid: 0.8, patches: 3, far: 22, under: 0.005 }, /** Kinds that are never picked by themselves, also when nothing else is at home (owner, 2026-12-28). */ byHand: ['PETG'] as readonly string[], alsoOurs: ['Bambu PLA Pure', 'Bambu PLA Lite', 'Bambu PLA Tough+'] as readonly string[], more: 3, muchCloser: 4, silkCosts: 2, hueCosts: 0.12, lineCosts: 1.5, finishes: ['Standard', 'Matte', 'Silk'] as readonly string[], odd: ['shift', 'lw-', 'cast', 'support', 'foam', 'twinkling', 'gradient', 'dual', 'draft', 'luminous', 'glow', 'starlight', 'magic', 'stardust', 'rainbow', 'tri-color', 'chameleon', 'candy', 'marble', 'galaxy', 'color change', 'rock'] as readonly string[], /** Colours that are none: of several, or speckled, though the catalogue gives them one code. */ oddColours: ['+', '&', 'rainbow', 'marble', 'galaxy', 'dual', '6-color'] as readonly string[], /** Plastics that want other settings than plain PLA on the same plate, in the name or the kind: for high temperatures, with fibres or wood, foaming, glowing. */ special: ['ht-', 'tough pro', '-cf', ' cf', 'carbon', '-gf', 'glass', 'wood', 'glow', 'luminous', 'aero', 'lw-', '-lw', 'foam', 'pla air'] as readonly string[], carryMm: 0.3, /** After Cut again, less paint than this beside a new cut goes to the paint round it: slivers nobody sees. */ sliverMm2: 0.05, clear: 0.45, brushMm: 3, brushRangeMm: [0.5, 20] as const, brushStepMm: 0.5, restTurn: 0.003 } },
  /**
   * The parts as a Bambu Studio project. Patches smaller than `leastPatchMm2` take the colour around them: a nozzle cannot print them cleanly, and
   * each one costs a change of filament. `amsSlots`: colours one AMS holds. NOT TESTED on prints.
   * Going round the walls (`reduce_crossing_wall`) is off since 2026-12-31: it took 55 s of 97 min on a sliced plate of seven parts. Before, it was on for half as many moves over outside walls within an island.
   */
  project: { nozzleMm: 0.4, strategy: 'balanced', leastPatchMm2: 2, amsSlots: 4, settings: { enable_support: '1', support_type: 'tree(auto)', support_threshold_angle: '30', support_interface_spacing: '0.5' } as Record<string, string> },
  /**
   * The purge piece of a part that changes filament and is printed alone on its turn (CX-52). The
   * prime towers of Bambu Studio measured in G-code took 10 mm³ of each filament after a change in three colours, 39 mm³ in two. `foot`: a wider start, so that it stands.
   * Where it stands was checked by slicing; that the colours come out clean is NOT TESTED in print.
   */
  purge: {
    volumeMm3: 45, sizes: { normal: 45, medium: 25, small: 12 }, deepMm: 15, slender: 8, roomMm: 4, beyondMm: 3, spreadLayers: 1, flatDeg: 35, shells: { top: 5, bottom: 3 }, foot: { layers: 3, wideMm: 3 }, gramsPerCm3: 1.24, carryShare: 0.3,
    full: { sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' } as Record<string, string>,
    carry: { sparse_infill_density: '15%', wall_loops: '2' } as Record<string, string>,
    /** What the piece is until somebody chooses: 'block', 'pot' or 'stand'. Change it here only. */
    firstShape: 'block' as 'block' | 'pot' | 'stand',
    /** What a purge piece can be instead of a block (slice 9, packages/bambu3mf/src/pieceShape.ts). NOT TESTED in print. */
    shapes: {
      stripMm: 1.3, footFrom: 4,
      pot: { leastMm: 12, acrossMm: [36, 44, 52, 60], openMm: 26, floorMm: 1.2 },
      stand: { leastMm: 15, wideMm: 30, deepMm: 20, mostTimes: 2, slotMm: [1.4, 2.6] as const, slotDeepMm: 12, leanDeg: 15 },
      /** For whole figures in place of the prime tower: a pencil cup, a castle, a plant pot (packages/bambu3mf/src/usefulPiece.ts). `volumeMm3`: of each filament on a layer with a change; the lines of the slicer make about 40 of it, and the tower of the H3C takes 34 to 44 in sliced files. NOT TESTED in print. */
      useful: { leastMm: 40, radiusMm: [30, 33, 36, 39, 42, 45, 48], openMm: 40, volumeMm3: 46, ringMm: [0.86, 0.95, 1.05, 1.15, 1.3, 1.45, 1.6, 1.8, 2, 2.3, 2.6], floorMm: 1, bandMm: 8, points: 64, waves: 8, waveMm: 1, castle: { baseMm: 5, baseHighMm: 9, topMm: 3.5, topHighMm: 9, merlons: 8, merlonMm: 7, merlonThickMm: 2.6 }, narrow: 0.2 },
    },
  },
  /**
   * The thin post beside a tip that may stay soft (W-70e, packages/bambu3mf/src/post.ts), for figures: a hollow square of up to `walls` walls, as wide as
   * the time of a layer asks for. Sizes from sliced files (tools/bambu/even-check.ts). NOT TESTED in print. Its foot is that of the purge piece.
   */
  post: { tipSeconds: 1.2, leastMm: 6, mostMm: 25, slender: 8, walls: 4, roomMm: 4, showsMm: 2 },
  /** A part made whole again: the strip beside a cut face that is made new with it, so that no line stays. */
  repair: { aroundMm: 2.5, aroundRangeMm: [0.2, 20] as const },
  /**
   * Enhance (CX-36): finer triangles and a smooth surface for a model that shows its facets. An edge between faces that meet at more
   * than `creaseDeg` stays sharp; it stops when most edges are flatter than `smoothDeg`, after `maxLevels` steps of four triangles for
   * one at most, and it is refused when a part would get more than `maxTriangles`. `fits`: how often the surface is laid back through
   * the points of the model.
   */
  enhance: { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, maxTriangles: 1_500_000, fits: 5 },
  /**
   * Make lighter (CX-45d): fewer triangles for the whole model before it is cut. The surface and the edges of colours may move by `moveMm`
   * at most; that this does not show in a print is an estimate, NOT TESTED in print. Colours nearer than `colour` count as one, so
   * light and shade within that may become flat. When more than `mostLeft` of the triangles would stay, nothing is changed. A crest or
   * groove lower than `moveMm` could go without the surface moving too far: where its edge turns by more than `crests.deg` in a line of
   * `crests.longMm` or more it stays in place. What is shorter is the roughness of the skin: at 100 mm tall, a figure of 740,000 triangles has so
   * many short ones that half of it would have stayed as it is.
   */
  lighten: { moveMm: 0.02, colour: 10, mostLeft: 0.95, crests: { deg: 30, longMm: 1 } },
  /** Free what touches, in Prepare: the air as the slider shows it, and its range. The sizes behind it are `smallGapDefaults`. NOT TESTED in print. */
  /**
   * Move a part (packages/mesh/src/softMove.ts): the brush that chooses it is `wideMm` wide to begin with; the edge is as soft as `softMm`, or `softShare`
   * of how far the furthest point is from it when that is less; it goes `rangeMm` at most each way. `gripMm`: the ring round the pointer while it is
   * dragged. NOT TESTED in print.
   */
  shift: { wideMm: 8, wideRangeMm: [1, 40] as const, wideStepMm: 0.5, strokeMost: 200, softMm: 12, softShare: 0.6, softRangeMm: [1, 60] as const, softStepMm: 0.5, rangeMm: 20, stepMm: 0.1, gripMm: 2, undoMost: 50 },
  free: {
    gapMm: 0.4, gapRangeMm: [0.2, 0.8], gapStepMm: 0.05,
    /** Only what touches something larger for at least this long is named by "Find them for me", mm. */
    leastTouchMm: 8,
    /** The skin goes inward there: how far the two sides face each other, 0 flat and 2 for a closed fold; evened over so many rings of triangles. */
    leastValley: 0.35, facingTurns: 2,
    /** Where it stays joined is known when that is at least this long, mm. */
    leastJoinMm: 3,
    /**
     * Skin that is face and arms in one: a place where the arms lie on the clothes has an outline at least `leastMm` long, `dress` of it beside clothes, and the
     * skin along it faces less than `mostOutward` out of it: -0.41 to 0.12 on the figures measured, and 0.44 or more where an arm comes out of a sleeve.
     */
    arms: { leastMm: 5, dress: 0.9, mostOutward: 0.28 },
    /** A click on "stays joined here" takes the skin this far round it, mm. */
    joinMm: 1.5,
    /** A click answers a question only when that has been on the screen this long, ms: the second of two quick ones is not meant for it. */
    readMs: 400,
    /** The place where a thing stays joined lights up this far on both sides of its edge, mm. */
    showMm: 1,
    /** So many things at most in one go. */
    most: 12,
    /**
     * Colours where a thing came free. Old skin within `bleedMm` of the new may hold some of the other colour, when it is at least `leastMix`
     * of the way to it. Colours within `sameColour` (CIE76) are the same. Clean skin counts when `leastShared` of that within `sharedMm` is like it,
     * or it goes on as a patch of `ownMm2`: a lace that ends there. New skin takes a paint in its usual light round there: tints within
     * `sameColour` and lightness within `shade` are one paint, so a shadow painted into a fold does not run on. Of a cube of `sharedMm`
     * with more than `cellMost` clean triangles about so many are looked at. The lengths are for a model `cleanTallMm` tall and follow its size, as the colours ran in its picture.
     */
    clean: { bleedMm: 1.5, sameColour: 6, leastMix: 0.15, leastShared: 0.25, sharedMm: 3, ownMm2: 4, shade: 20, cellMost: 1000 }, cleanTallMm: 150,
  },
  /**
   * Memory of the cutting library in the browser (CX-35g). A wasm32 library can hold 4 GiB at most, and the page closes when the browser
   * runs out first. What it holds is only given back after a step (`restBytes`); the next steps reuse the rest. A step is refused, in words,
   * when the library already holds more than `mostBytes` (then closing the model, which ends its worker, gives it back), and a split
   * also when it would need more, at `bytesPerTriangle` of its kind for each triangle of the part. Measured on a painted figure of 697,356
   * triangles with filling, connectors and flat seats, each split in a fresh library (worker.memory.test.ts has the figure):
   * - `colour`: by colour, 5 colours, smooth seams: 4,969 B a triangle in Node (3,305 MiB); 5,512 in Chrome with cleanup 2 (3,666 MiB).
   * - `object`: at the joints, 5 joints (also an object chosen by hand, the same split): 2,785 B (1,852 MiB).
   * - `divide`: a line across the body: 1,333 B (886 MiB).
   * - `lighten`: 544 B in Node (362 MiB), with room for what Chrome needs more.
   * A straight cut is not measured and not refused. Enhance of 201,574 to 806,296 triangles left the library as it was (16 MiB): it is
   * refused only when the library is already full.
   */
  memory: { mostBytes: 3.5 * 2 ** 30, bytesPerTriangle: { colour: 5500, object: 3000, divide: 1500, lighten: 700 },
    /** A library that holds more than this once nothing runs is let go, and the next step loads a new one (W-12). A figure of 393,778 triangles in 12 parts left 1,047 MiB of it, and the tab at 2,040 MiB. */
    restBytes: 384 * 2 ** 20 },
  /**
   * What the steps of a split made, kept in the browser so that a large figure opens again quickly (W-12). It is only a shortcut and never holds
   * anything of the person's own. `mostBytes`: all of it, then the longest unused goes. `mostEachBytes`: a single result; Chrome ends the tab when one value has more than 127 MB (measured 2026-12-29 at 140). `leaveBytes`: so much of
   * what the browser gives this page stays free for designs, whatever is kept. `mostOf`: for one file, the last few of what changes
   * with every slider. `settleMs`: pegs are kept once they stayed that long. `memoryBytes`: pegs and supports for Undo and Redo in the memory of the worker.
   */
  kept: { mostBytes: 1.5 * 2 ** 30, mostEachBytes: 120 * 2 ** 20, leaveBytes: 2 * 2 ** 30, mostOf: { pegs: 6, holds: 96, goals: 48, ways: 96, look: 64 }, settleMs: 2000, memoryBytes: 192 * 2 ** 20 },
  /** Hollow parts. Start values for a 0.4 mm nozzle. NOT TESTED: nothing has been printed with them yet. */
  hollow: {
    wallMm: 2,
    wallRangeMm: [0.8, 20] as const,
    /** Solid from the bottom of the part up to here. */
    solidMm: 0,
    /** Rooms smaller than this stay filled. */
    leastMm3: 200,
    /** How far apart the ridges of the roof inside are, under a wide flat lid. */
    ridgeMm: 20,
  },
} as const;

export const modelingDefaults = {
  /** Build plate shown when no printer is selected (Bambu A1/X1/X2D class: 256 mm). */
  buildPlate: { width: 256, depth: 256 },
  gridMinorMm: 1,
  gridMajorMm: 10,
  snapIncrementsMm: [0.01, 0.1, 0.25, 0.5, 1, 2, 5, 10] as const,
  defaultSnapMm: 1,
  rotationSnapDeg: [1, 5, 15, 22.5, 45, 90] as const,
  defaultRotationSnapDeg: 15,
  /** Offset applied when duplicating, in mm. */
  duplicateOffsetMm: 5,
  historyDepth: 200,
  autosaveDebounceMs: 1000,
  /** How long the start waits for the folder on the owner's computer to say whether another device has a newer design. */
  otherDeviceWaitMs: 1500,
  /** How long that folder may be silent before a question to it is given up. */
  folderAnswerMs: 10_000,
  /** Display tessellation (chordal deviation mm, angular rad) per render mode. */
  /**
   * Display tessellation, adaptive to the part's size: chordal tolerance = relative × bounding
   * box diagonal, clamped to [minTolerance, maxTolerance] mm. Small parts get finer meshes and
   * large ones are not over-tessellated; the angular tolerance (radians) keeps small fillets
   * and holes round at any part size. OCCT bounds the deflection along edges; inside triangles
   * the measured deviation is up to ~1.7× the tolerance. Quality matches the previous fixed
   * 0.02 mm for a 65 mm cookie part. Display only, never used for export or measurement.
   */
  displayTessellation: {
    performance: { relative: 0.001, minTolerance: 0.02, maxTolerance: 0.25, angularTolerance: 0.35 },
    quality: { relative: 0.00018, minTolerance: 0.005, maxTolerance: 0.05, angularTolerance: 0.12 },
    /** Parts opened from a STEP file with more faces than this: small round edges get fewer triangles (1,174 faces: 3 s instead of 19 s). */
    detailed: { faces: 300, angularTolerance: 0.35 },
  },
  /** Manufacturing export tessellation. Never used for display. */
  exportTessellation: { tolerance: 0.005, angularTolerance: 0.1 },
  /**
   * Largest |coordinate| (mm) allowed in a float32 mesh export (STL/3MF store float32). At
   * 65,536 mm float32 spacing is ~0.004 mm, already close to the 0.01 mm tolerance budget.
   */
  maxExportCoordinateMm: 65536,
  /**
   * Parts that stick out (W-62c): the overhang chamfer and teardrop holes. Geometry rules, not
   * slicer settings. The usual FDM rule of thumb: a surface up to 45° from vertical prints without
   * support. NOT TESTED on a printer here.
   */
  overhang: {
    /** Steepest surface that prints without support, degrees from vertical. Steeper downward faces are overhangs. */
    maxDeg: 45,
    /** An edge this close to the part's lowest point lies on the plate, and the overhang chamfer leaves it alone. */
    plateToleranceMm: 0.01,
    /** Faces meeting at less than this bend form a smooth edge, which is never chamfered. */
    smoothEdgeDeg: 1,
    /** A hole's axis this close to level lies flat (it can become a teardrop); this close to vertical it stands upright. */
    levelToleranceDeg: 1,
  },
} as const;

/** Initial parameters of new primitives (mm). The tube wall is a printable 5 perimeters at 0.4 mm. */
export const primitiveDefaults = {
  box: { width: 20, depth: 20, height: 20 },
  roundedBox: { width: 20, depth: 20, height: 20, radius: 3 },
  cylinder: { width: 20, depth: 20, height: 20 },
  tube: { diameter: 20, wall: 2, height: 20 },
  sphere: { width: 20, depth: 20, height: 20 },
  cone: { bottomDiameter: 20, topDiameter: 0, height: 20 },
  pyramid: { width: 20, depth: 20, height: 20 },
  torus: { majorRadius: 10, minorRadius: 3 },
  wedge: { width: 20, depth: 20, height: 20 },
  polygon: { sides: 6, diameter: 20, height: 20 },
  /** Lying along X with its point up (+Z); the point's sides are `tipAngle` degrees from vertical. */
  teardrop: { diameter: 10, length: 20, tipAngle: 45 },
} as const;

/**
 * Printability check (W-62a, `printCheck` in packages/mesh): where a part prints badly without support, as it stands. Starting
 * values for an advisory estimate on the mesh. Not compared with a slicer and NOT TESTED in print.
 */
export const printCheckDefaults = {
  /** Leaning over more than this from upright needs support: the common 45° rule of thumb for FDM. */
  overhangDeg: 45,
  /** Leaning over this far or more is nearly flat and prints only as a bridge: lead default (W-62a, 80°). */
  flatDeg: 80,
  /** Slices that look for islands: the usual 0.2 mm layer (lead default). */
  layerMm: 0.2,
  /** A longer bridge may sag: about 10 mm is the span commonly quoted as safe. */
  bridgeWarnMm: 10,
  /** A longer bridge sags: lead default (W-62a). */
  bridgeMaxMm: 25,
  /** Smaller islands, flat patches and overhangs are specks and are not listed: lead default, a first guess. */
  minIslandMm2: 0.5,
  /** What lies this near to the lowest point lies on the plate: the same as Way up (packages/mesh/src/wayUp.ts). */
  onPlateMm: 0.15,
} as const;

/**
 * Cookie preview (display only, never exported): the dough cut by the cutter and pressed by the
 * stamp. Visual values, not manufacturing dimensions.
 */
export const cookiePreviewDefaults = {
  doughThicknessMm: 6.0,
  imprintDepthMm: 1.5,
  colour: '#e3b276',
  /** Pressed areas and imprint walls: a dark baked brown, so the design stands out from the dough. */
  imprintColour: '#5c3416',
  /** Parts so narrow that the dough may tear. */
  thinColour: '#d92d20',
  /** Gap between the cutter and its preview cookie on screen. */
  gapMm: 12,
} as const;

/** Cookie Cutter Studio shape cutters. Starting values only; every one is editable. */
export const studioDefaults = {
  /** R23.5 starting size for new image and shape sets, measured on the finished backing. */
  stampFootprintMm: 65,
  /** Shape silhouettes already include the backing allowance. */
  shapeBackingClearanceMm: 0,
  shapeLongestRangeMm: [30, 150] as const,
  /**
   * Starting sizes for artwork added to an editable stamp design (lead, 2026-12-14; placement only,
   * not a manufacturing value: the user sets the size right after adding). Longest side in mm for
   * shapes and pictures; capital height for text. Duplicates are offset by `addOffsetMm` in x.
   */
  addPieceShapeMm: 8,
  addPiecePictureMm: 15,
  addPieceTextCapMm: 5,
  addOffsetMm: 5,
  /**
   * Converting a piece to editable lines treats parts up to this wide as lines (centrelines with
   * their own width); wider parts stay filled shapes. An editing threshold, not a manufacturing
   * value: the jumpsuit's drawn lines are 0.5-1.2 mm after thickening (CX-09 used 1.5 mm).
   */
  lineMaxWidthMm: 1.5,
  /** The stamp's outline imprint: a raised rim this far inside the edge, this wide. */
  borderInsetMm: 4.0,
  borderWidthMm: 1.2,
  cutterHeightRangeMm: [12, 30] as const,
  cuttingEdgeRangeMm: [0.5, 1.6] as const,
} as const;

export const stampDefaults = {
  nominalLongestMm: 65,
  /**
   * Gap left where two pieces of different depths touch, so each keeps walls of its own (mm). Far
   * narrower than a nozzle line. [Interp: not sliced or printed yet]
   */
  depthStepGapMm: 0.08,
  debossing: {
    backingThicknessMm: 4.0,
    detailHeightMm: 3.0,
    draftDeg: 5, // 5° since 1.1.4 (owner, 2026-12-10; was 3): a 0.5 mm top is 1.02 mm at the foot of a 3 mm wall
    /** Minimum raised top width (mm); the import and text checks use contourDefaults.minFeatureWidthMm, kept equal. */
    minTopWidthMm: 0.5,
    rootFillet: { enabled: true, autoRadius: true, maxAutoRadiusMm: 0.6 },
  },
  embossing: {
    backingThicknessMm: 6.5,
    engravingDepthMm: 3.0,
    draftDeg: 3,
    minDetailWidthMm: 1.0,
    bottomFillet: { enabled: true },
    minRemainingThicknessMm: 1.2,
    /** Least stamp material kept between neighbouring engravings at the stamp face (Interp; matches the 0.6 mm minimum gap). */
    minFaceWallMm: 0.6,
    /** Engraving floor fillet radius cap (Interp), clamped locally like the root fillet. */
    maxBottomFilletMm: 0.6,
  },
  /**
   * Handle socket in the stamp's rear face (owner's V3 design, 2026-12-10): 15.0 mm square, 2.0 mm
   * deep. Its walls rise straight for `straightMm` from the rear face, then lean in at `chamferDeg`
   * (from the rear face) to the ceiling, so the ceiling bridge is shorter (11.9 mm) and the
   * handle's chamfered base seats itself. A tapered locating pin stands in the centre, flush with
   * the rear face. chamferDeg 0 = vertical walls (the 1.0 recess).
   */
  handleRecess: {
    enabled: true,
    widthMm: 15.0,
    lengthMm: 15.0,
    depthMm: 2.0,
    minWallMarginMm: 2.0,
    straightMm: 0.7,
    chamferDeg: 40,
    pin: { enabled: true, rootDiameterMm: 2.24, tipDiameterMm: 2.0 },
  },
  /** The 1.0 recess (vertical walls, no pin); projects saved before schema 8 keep it. */
  legacyHandleRecess: { widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6 },
  backingEdgeClearanceMm: 2.0,
} as const;

export const handleDefaults = {
  /** 'fin' (V3, default) or 'knob' (1.0). */
  style: 'fin' as 'fin' | 'knob',
  /**
   * Base: 0.1 mm smaller than the socket on every side and 0.1 mm thinner. The mounting face is
   * chamfered to match the socket: the chamfer is (thickness − straight) high at the socket angle.
   */
  base: { widthMm: 14.8, lengthMm: 14.8, thicknessMm: 1.9, straightMm: 0.7, chamferDeg: 40 },
  /** Hole for the socket's pin: tapered, with a 45° entrance chamfer. */
  pinHole: { enabled: true, diameterMm: 2.28, bottomDiameterMm: 2.08, depthMm: 2.15, entranceChamferMm: 0.25 },
  /**
   * V3 fin: a flat grip as deep as the base, widening from root to top, printed lying on its side
   * (profile on the plate) so it needs no support.
   */
  fin: { rootThicknessMm: 3.0, topThicknessMm: 4.5, heightMm: 15.0, rootFilletMm: 1.2, topRoundMm: 0.5 },
  /**
   * 1.0 knob. Interp: the spec leaves the body open, so it is a parametric knob, every size
   * editable: a stem, a 45° flare (printable without support) and a grip with a rounded top.
   */
  body: { stemDiameterMm: 10, stemHeightMm: 10, gripDiameterMm: 24, gripHeightMm: 8, topRoundMm: 3 },
  /** The 1.0 knob base; projects saved before schema 8 keep it. */
  legacyBase: { widthMm: 15.0, lengthMm: 15.0, thicknessMm: 1.5 },
} as const;

export const legacyCutterDefaults = {
  clearancePerSideMm: 1.0,
  heightMm: 20.0,
  baseWallMm: 3.0,
  cuttingEdgeMm: 1.0,
  lipExtensionMm: 4.0,
  lipHeightMm: 3.0,
  /** Interp: the lip is a flat flange this thick, joined to the main wall by a fillet within the lip height. */
  lipFlangeMm: 1.5,
  lipFilletMm: 1.5,
  /** Least flat flange between the feet of two blades on one lip (mm); closer pieces are refused. */
  minBladeGapMm: 0.5,
} as const;

export const p1CutterDefaults = {
  clearancePerSideMm: 0.35, heightMm: 15, baseWallMm: 2, cuttingEdgeMm: 0.75,
  lipExtensionMm: 4, lipHeightMm: 4, lipFlangeMm: 2.5, lipFilletMm: 0, minBladeGapMm: 0.5,
} as const;

export const cutterRevision = 'R23.5';
export const cutterTaperToleranceMm = 0.002;
export const cutterContourTolerance = { sagMm: 0.002, simplifyMm: 0.001, arcMm: 0.005 } as const;
export const cutterDefaults = { ...p1CutterDefaults, heightMm: 17, cuttingEdgeMm: 0.5 } as const;
/** A wall thinner than the cutting edge, or a slot narrower than `minBladeGapMm` between two walls, is closed when it is longer than this (mm). Shorter ones are the pointed ends of inside corners. */
export const cutterTightLengthMm = 1.5;
/** How such places are looked for (mm): the arcs of the search, and hairlines along the sides that are left out. Far below what is looked for. */
export const cutterTightSearch = { arcMm: 0.01, hairMm: 0.02 } as const;
/**
 * The measurement of a finished cutter (mm): a wall is looked at this often, this far below or above each height
 * where its slope changes (`footMm` under the foot of the walls), and may be this much thinner than asked for (arcs
 * and straight pieces of the outline). A corner that runs out to a point may have its last hair for `pointShare`
 * of its length, and be this much longer than `cutterTightLengthMm` (`pointSlackMm`).
 */
export const bladeCheckDefaults = { stepMm: 0.1, belowMm: 0.01, footMm: 1e-5, toleranceMm: 0.02, cellMm: 1, pointShare: 0.5, pointSlackMm: 0.25 } as const;
/** Until then openings drawn in a stamp's outline went through its plate, on sets of the current standard. An older design is told once that its plate is closed. */
export const openPlatesUntil = '2026-12-31T00:00:00.000Z';
/** Open space behind a neck that is closed, which the cutter then does not cut out (mm²): from the first it is said, from the second it is a warning. Advice, not a size of the standard. */
export const closedSpaceAdvice = { sayMm2: 4, warnMm2: 100 } as const;
/** The farthest a wall or lip slope may lie beside the true one, where it does not settle any closer (mm). */
export const cutterSlopeLimitMm = 0.018;

export const charmProcessTargets = {
  common: { infillPercent: 100, supports: false, wallGenerator: 'Arachne', xyCompensationMm: 0 },
  X2D: { backing: 'White PLA Tough+ GFA10 AUX 0.4', artwork: 'Yellow PLA Tough+ GFA10 MAIN 0.2',
    bulkLayerMm: 0.24, transitionLayerMm: [0.1, 0.16], reliefLayerMm: 0.12, crownLayerMaxMm: 0.08 },
  A1: { material: 'White PLA Tough+ GFA10 0.4', layerMm: 0.16, firstLayerMm: 0.2, hardwareLayerMm: 0.12, handleLayerMm: { inTheStamp: 0.08, above: 0.2 } },
} as const;

/**
 * The same for the 2.50 mm hole of V7.1 (V7.1/STANDARD.md, "Layers of a stamp for two nozzles"): a layer ends at the floor of the hole
 * and one of 0.20 mm closes it. Only the backing up to 3.60 mm differs. Not sliced with the two-nozzle utility and not printed.
 */
const v71StampRanges = [
  ...([[0, 1.2, 0.24], [1.2, 2.5, 0.26], [2.5, 2.7, 0.2], [2.7, 3.6, 0.225]] as const).map(([minZ, maxZ, layer]) => ({ minZ, maxZ, settings: { ...stampRanges[0]!.settings, layer_height: String(layer) } })),
  ...stampRanges.filter((r) => r.minZ >= 3.6),
];

/**
 * R23.5 sections 4 and 5, plate 1: debossing stamps on an X2D with 0.2 mm on MAIN (raised details)
 * and 0.4 mm on AUX (backing), both PLA Tough+ (owner, 2026-12-16). `rangesFor2mmHole` is Stamp_source_ranges.xml, kept
 * equal by a test; it was made for the 2.00 mm hole of older handles. Its heights are source values for the mixed-nozzle utility, which prints MAIN layers at
 * half of them, so the project itself stays on the X2D 0.4 profile. Array settings are written once
 * per process variant of that profile.
 */
export const fineStampDefaults = {
  modelId: 'N6', projectNozzleMm: 0.4, mainNozzleMm: 0.2, auxNozzleMm: 0.4,
  process: '0.20mm Standard @BBL X2D', bedType: 'Textured PEI Plate',
  backingMm: 4, detailMm: 3, layerMm: 0.24, firstLayerMm: 0.24,
  backingFilament: { productId: 'GFA10', colourCode: '12107', extruder: 1 },
  detailFilament: { productId: 'GFA10', colourCode: '12401', extruder: 0 },
  settings: {
    layer_height: '0.24', initial_layer_print_height: '0.24', wall_loops: '3', wall_generator: 'arachne',
    sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag', bottom_shell_layers: '3', top_shell_layers: '5',
    top_shell_thickness: '0.8', resolution: '0.004', slice_closing_radius: '0.010', xy_hole_compensation: '0',
    xy_contour_compensation: '0', enable_support: '0', enable_prime_tower: '0', precise_z_height: '0',
    print_sequence: 'by layer', brim_type: 'no_brim',
  },
  /**
   * The fitted hotends, one standard one per side, and the hotend of each filament. Without the first three, Bambu Studio 02.09 prints the
   * first 0.4 mm layers at the 0.2 mm nozzle's height (0.12 instead of 0.24 mm); found by test slices.
   */
  hotends: { extruder_nozzle_count: ['1', '1'], extruder_nozzle_slot: ['0', '1'], extruder_nozzle_volume_type: ['Standard', 'Standard'],
    filament_nozzle_map: ['2', '1'], filament_map_mode: 'Manual' },
  /** One value for every process variant. */
  variantSettings: { initial_layer_speed: '25', initial_layer_infill_speed: '55', bridge_speed: '18' },
  rangesFor2mmHole: stampRanges, ranges: v71StampRanges,
} as const;

export const charm = {
  revision: 'R23.3-P1',
  minimumBackingMm: 1.5,
  delicateEngraving: { widthThresholdMm: 1, depthMm: 1 },
  recess: {
    ...stampDefaults.handleRecess, straightMm: 2, chamferDeg: 0,
    pin: { enabled: true, rootDiameterMm: 2.2, tipDiameterMm: 2.2 },
  },
  pinChamferMm: 0.15,
  handle: {
    ...handleDefaults,
    base: { ...handleDefaults.base, straightMm: 1.9, chamferDeg: 0 },
    pinHole: { enabled: true, diameterMm: 2.25, bottomDiameterMm: 2.25, depthMm: 2.15, entranceChamferMm: 0 },
  },
  gripHoleMm: 3,
  socketTrialsMm: [2.2, 2.25, 2.3],
  cutter: p1CutterDefaults,
} as const;
import stampRanges from '../research/r23.5-stamp-ranges.json' with { type: 'json' };
import duoLockJson from '../research/duolock.json' with { type: 'json' };
import cone from '../research/v6-cone.json' with { type: 'json' };
import click from '../research/v6-click.json' with { type: 'json' };
import click61 from '../research/v6.1-click.json' with { type: 'json' };
import grip from '../research/v6.json' with { type: 'json' };
import wedge from '../research/v7-wedge.json' with { type: 'json' };
import wedge71 from '../research/v7.1-wedge.json' with { type: 'json' };
import sizes71 from '../research/v7.1-sizes.json' with { type: 'json' };
const twistLockOf = <R extends string>(revision: R, c: { land: number; endGap: number }) => ({
  revision, name: 'TwistLock', diameter: click.opening + 2 * c.land, opening: click.opening,
  depth: cone.depth, base: click.plate + cone.depth - c.endGap,
  height: grip.height, hole: grip.hole, boss: click.bossD,
} as const);
/** V6.0 TwistLock: kept unchanged so saved V6.0 projects rebuild the same parts. */
export const twistLock60 = twistLockOf('V6.0', click);
/** V6.1 TwistLock: kept unchanged so saved V6.1 projects rebuild the same parts. */
export const twistLock61 = twistLockOf('V6.1', click61);
const wedgeLockOf = <R extends string>(revision: R, w: typeof wedge | typeof wedge71) => ({
  revision, name: 'WedgeLock', diameter: 2 * w.radius, opening: 2 * w.radius, depth: w.depth,
  base: w.edge - w.lugBottom, height: w.grip.height, hole: w.grip.hole, boss: 0,
} as const);
/** V7 WedgeLock: kept unchanged so saved V7 projects rebuild the same parts. */
export const twistLock70 = wedgeLockOf('V7', wedge);
/**
 * Current handle mount for new matched sets: V7.1 WedgeLock, glued in (owner, 2026-12-16). A Ø15 × 2.5
 * recess with two ramped tabs and a solid handle with two ribbed lugs; it tightens all the way to a 45°
 * stop. The tabs reach 0.10 mm deeper than in V7, the fit the owner's print test chose; the handle is
 * the same. (The `twistLock` names cover every revision that is pushed in and turned.)
 */
export const twistLock = wedgeLockOf('V7.1', wedge71);
export const twistLockRevisions = [twistLock60, twistLock61, twistLock70, twistLock] as const;
export type TwistLockRevision = (typeof twistLockRevisions)[number]['revision'];
export type TwistLockSpec = (typeof twistLockRevisions)[number];
export const isTwistLock = (standard: unknown): standard is TwistLockRevision =>
  twistLockRevisions.some((t) => t.revision === standard);
/** Diameter is the size. Without one, or for a revision made in one size only, the released Ø15 part. */
export const twistLockSpec = (standard: TwistLockRevision, sizeMm?: number): TwistLockSpec =>
  inSize(twistLockRevisions.find((t) => t.revision === standard)!, sizeMm) as TwistLockSpec;
/** Revisions whose mount sits on the pressing balance point at 0° (V6.1 handle placement rules, kept by V7 and V7.1). */
export const isBalancedMount = (standard: unknown): boolean => isTwistLock(standard) && standard !== twistLock60.revision;
/**
 * The flat handle (owner, 2026-12-16): the V7.1 handle without the part that goes into the stamp, for
 * gluing onto a stamp with no recess, whose backing can then be thinner. Its grip stands as high above
 * the stamp as the recessed one.
 */
export const flatHandle = {
  revision: 'V7.1F', name: 'Flat base', diameter: 2 * wedge71.radius, base: wedge71.edge,
  height: wedge71.grip.height, hole: wedge71.grip.hole,
} as const;
/** How much of the V7.1 handle is inside the stamp: the height of its lowest part up to the stamp's back (mm). */
export const handleSeatMm = -wedge71.lugBottom;
/** Handles with fixed dimensions, built from compiled solids: every twist lock and the flat one. */
export type FixedHandleRevision = TwistLockRevision | typeof flatHandle.revision;
export const isFixedHandle = (standard: unknown): standard is FixedHandleRevision => isTwistLock(standard) || standard === flatHandle.revision;
export const fixedHandleSpec = (standard: FixedHandleRevision, sizeMm?: number): { revision: string; name: string; diameter: number; base: number; height: number; hole: number } =>
  standard === flatHandle.revision ? inSize(flatHandle, sizeMm) : twistLockSpec(standard, sizeMm);
/**
 * Sizes of the V7.1 handle, its hole and the flat handle (owner, 2026-12-16): the diameter in whole mm.
 * The grip and the hole through it grow with the diameter; the recess depth, the lugs, the ramps and
 * every clearance stay as print tested at Ø15 (packages/kernel/research/v7/sizes.py).
 */
export const handleSizes = { ...sizes71, standard: twistLock.diameter } as const;
export const hasHandleSizes = (standard: unknown): boolean => standard === twistLock.revision || standard === flatHandle.revision;
export const isHandleSize = (mm: unknown): mm is number => typeof mm === 'number' && Number.isInteger(mm) && mm >= handleSizes.min && mm <= handleSizes.max;
/** The parts exist for whole sizes in the range only, so anything else is refused rather than rounded. */
function inSize<T extends { revision: string; diameter: number; height: number; hole: number }>(t: T, sizeMm?: number): T {
  if (sizeMm === undefined || sizeMm === t.diameter || !hasHandleSizes(t.revision)) return t;
  if (!isHandleSize(sizeMm)) throw new Error(`A handle is ${handleSizes.min} to ${handleSizes.max} mm wide, in whole millimeters`);
  const k = sizeMm / t.diameter;
  return { ...t, diameter: sizeMm, ...('opening' in t ? { opening: sizeMm } : {}), height: t.height * k, hole: t.hole * k };
}
/**
 * The handle designs to choose from, in the order they are shown. A new design is a new row here.
 * `hole`: it goes into a hole in the stamp. `plate`: the Handles tab makes it.
 */
export const handleTypes = [
  { id: 'twist', revision: twistLock.revision, hole: true, plate: true, name: 'Twist-in handle', text: 'Goes into the stamp, turns until it stops, and is glued.' },
  { id: 'flat', revision: flatHandle.revision, hole: false, plate: true, name: 'Flat handle', text: 'Flat underneath. Glued onto the flat back of a stamp.' },
  { id: 'pin', revision: charm.revision, hole: true, plate: false, name: 'Push-on handle', text: 'Pushes onto a small pin in the hole. It does not lock.' },
] as const;
/**
 * How handles print (owner, 2026-12-16): PLA Tough+ with a 0.4 mm nozzle. The part that goes into the stamp
 * prints with fine, careful layers, everything above the stamp's back with the normal ones. 0.08 mm layers
 * after the 0.20 mm first one end exactly on the lug, the ribs and the stamp's back.
 */
export const handlePrintDefaults = {
  modelId: 'N2S', nozzleMm: 0.4, bedType: 'Textured PEI Plate',
  filament: { productId: 'GFA10', colourCode: '12107' },
  fineLayerMm: 0.08, normalLayerMm: 0.2, fineTopMm: handleSeatMm, normalProcess: '0.20mm Standard', fineProcess: '0.08mm High Quality',
  settings: { wall_loops: '3', wall_generator: 'arachne', sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag', enable_support: '0', brim_type: 'no_brim', resolution: '0.004', slice_closing_radius: '0.010' },
} as const;
/**
 * R23.5 section 4.1, the A1 recipe for cutters of 17 mm: `ranges` is Cutter_A1_ranges.xml, kept equal by a test. Speeds in mm/s,
 * acceleration in mm/s². `inner`: inner walls and the solid fill. `wide`: the lines that fill the solid parts are `fillLineMm` wide there. It was written for PETG; for
 * PLA Tough+ it was accepted because it only prints slower (lead, 2026-12-22). No cutter has been printed with it.
 * `petgFlowMm3S`: the most PETG pushed out in a second ("Keep the PETG ceiling at 8 mm³/s"), whatever more the filament itself allows.
 */
export const cutterPrintDefaults = {
  modelId: 'N2S', nozzleMm: 0.4, heightMm: 17, process: '0.16mm Optimal', fillLineMm: 0.56, petgFlowMm3S: 8,
  settings: { bottom_shell_layers: '4', top_shell_layers: '6', top_shell_thickness: '1' },
  ranges: [
    { minZ: 0, maxZ: 0.2, layerMm: 0.2, outer: 35, inner: 80, acceleration: 2500, wide: false },
    { minZ: 0.2, maxZ: 0.5, layerMm: 0.15, outer: 35, inner: 60, acceleration: 2500, wide: false },
    { minZ: 0.5, maxZ: 3, layerMm: 0.25, outer: 60, inner: 70, acceleration: 2500, wide: true },
    { minZ: 3, maxZ: 10, layerMm: 0.25, outer: 65, inner: 72, acceleration: 2500, wide: true },
    { minZ: 10, maxZ: 12, layerMm: 0.25, outer: 65, inner: 72, acceleration: 2500, wide: false },
    { minZ: 12, maxZ: 16.8, layerMm: 0.12, outer: 30, inner: 45, acceleration: 1000, wide: false },
    { minZ: 16.8, maxZ: 17, layerMm: 0.1, outer: 22, inner: 30, acceleration: 1000, wide: false },
  ],
} as const;
export type HandleTypeId = (typeof handleTypes)[number]['id'];
export const handleType = (id: HandleTypeId): (typeof handleTypes)[number] => handleTypes.find((t) => t.id === id)!;
/** Handles that are glued to their stamp: each stamp has its own, so none is shared between stamps. */
export const isGluedMount = (standard: unknown): boolean => standard === twistLock.revision || standard === flatHandle.revision;
/** Holes that take a handle from the page that makes a plate of them: V7.1, and V7, which has the same handle. */
export const takesPlateHandle = (standard: unknown): boolean => standard === twistLock.revision || standard === twistLock70.revision;
/**
 * What a new set gets (owner, 2026-12-16): a cutter, and a stamp with the hole for a twist-lock handle.
 * No handle: printing a plate of handles at once is quicker.
 */
export const setPartDefaults = { cutter: true, hole: true, handle: false, lock: true } as const;
/** The Handles tab: how many of a design to start with, the most in one design, and the space kept between two. */
export const handlePlateDefaults = { count: 10, maxCount: 256, gapMm: 4 } as const;
/**
 * DuoLock (R23.5 section 3): two small latches that hold the stamp in its cutter. Off in a new set: some
 * stamps need none (owner, 2026-12-16), and no lock has been printed. One size, so every lock fits every set.
 */
export const duoLock = duoLockJson;
/** The thinnest stamp the lock's grooves leave enough of, with engravings this deep. `minRemainingMm`: more than the standard's least, when the stamp asks for it. */
export const duoLockBackingMm = (engravingMm = 0, minRemainingMm = 0): number => Math.round((duoLock.groove.depth + Math.max(duoLock.backing.minRemaining, minRemainingMm) + engravingMm) * 1e6) / 1e6;
/** How far the closed lock reaches from the back toward the cutting edge, and the dough that must fit under it: a habit for cookie dough, not a tested value. */
export const duoLockCutter = { reachMm: 5.25, doughMm: 6 } as const;
/** The loose parts of the locks as they print, each around its origin: the number for one stamp and the outline, mm. */
export const lockParts = [
  { id: 'lever', name: 'Lever', many: 'levers', count: duoLock.perSet.lever, widthMm: 22.6, depthMm: 7.8 },
  { id: 'receiver', name: 'Lock holder', many: 'lock holders', count: duoLock.perSet.receiver, widthMm: 10.005, depthMm: 11.1 },
  { id: 'pinHalf', name: 'Pin half', many: 'pin halves', count: duoLock.perSet.pinHalf, widthMm: 7.4, depthMm: 10.15 },
  { id: 'clip', name: 'Clip', many: 'clips', count: duoLock.perSet.clip, widthMm: 6.494, depthMm: 7 },
] as const;
export type LockPartId = (typeof lockParts)[number]['id'];
export const isLockPart = (v: unknown): v is LockPartId => lockParts.some((p) => p.id === v);
/** The Locks page: sets to start with, and the most in one design. */
export const lockPlateDefaults = { sets: 1, maxSets: 25 } as const;
export type ManufacturingStandard = typeof charm.revision | 'legacy' | FixedHandleRevision;
export type CutterStandard = Exclude<ManufacturingStandard, FixedHandleRevision> | typeof cutterRevision;

export const textDefaults = {
  fontFamily: 'Bút Lụa',
  /** Font used while Bút Lụa is not installed; the UI says so (never a silent substitute). */
  fallbackFontId: 'dejavu-sans',
  defaultFontId: 'but-lua',
  /** Physical height of capital letters in the generated geometry (OS/2 cap height, else the measured "H"). */
  capHeightMm: 10.0,
  /** Extra space between letters (mm), added after kerning. */
  letterSpacingMm: 0,
  /** Baseline-to-baseline distance as a multiple of the font's own line height. */
  lineSpacing: 1.0,
  kerning: true,
  /** Typographic boldness: outward offset of the letter outlines (mm). Separate from minimum-stroke thickening. */
  boldMm: 0,
  /** Synthetic slant for fonts without an italic style (degrees, positive leans right). */
  italicDeg: 12,
  /** Curve flattening tolerance for glyph outlines (mm). */
  flatteningMm: 0.005,
  /** Growth per step when thickening thin strokes of text (mm per side; coarser than artwork, for speed on script fonts). */
  thickenStepMm: 0.1,
  /** Capitals from this height stay readable when thin strokes grow, also where a few stay thin; smaller ones run together (mm). [Interp: looked at on screen, not printed] */
  thickenReadableMm: 6,
  /** A cookie with words that is wider than this is said to be large, with the way to more lines (mm). [Interp] */
  largeCookieMm: 110,
  /** Its longest line is then made this much shorter than the width alone asks for: more lines need a wider shape around them. */
  largeCookieRoom: 0.9,
  /** Curved text: default arc radius (mm). */
  curveRadiusMm: 40,
  /** Hard limits for hostile input. */
  limits: { maxFontBytes: 30_000_000, maxChars: 2_000, maxLines: 50 },
} as const;

/**
 * Text on a 3D model (docs/design/TEXT_ON_MODEL.md). All start values are lead defaults, NOT TESTED in print.
 * - `lineWidths`: a stroke narrower than this many lines of the printer's nozzle is said to be too thin; a line is `lineRatio` nozzles wide,
 *   as in Bambu Studio's own presets (0.42 mm for 0.4).
 * - `map`: the surface is laid flat this far round the text, evened out so often (less while it is dragged), from so many triangles at most.
 * - `smoothMm`: the letters stand square to the surface as it is over this distance, not to each bump. `creaseDeg`: past such an edge the
 *   surface is another one, and does not tilt letters beside it.
 * - Folds deeper than `roughMm` to either side are evened out over the size of a letter: the letters stand on the highest folds near them (or
 *   sink from the lowest). Folds up to `foldMm`, or `foldShare` of the letter height if that is more, to either side can be bridged that way.
 * - A place is too sharply bent where letters go over an edge of `sharpDeg` that is longer than `sharpEdgeMm`, or where more than `sharpShare`
 *   of them does not follow the surface. Letters made `stretch` times longer or shorter over more than `stretchShare` of them are said.
 * - `leastWallMm`: less than this left behind a sunken text is said, two lines of a 0.4 mm nozzle.
 */
export const modelTextDefaults = {
  capHeightMm: 8,
  fontId: 'baloo-2',
  fontName: 'Baloo 2',
  depthMm: { raised: 0.8, sunken: 0.6 },
  /** A drawing instead of words: how tall it starts, and the size of the folds that are evened out under it at most (a letter's own size for words). */
  drawing: { heightMm: 18, evenMm: 10 },
  limits: { capHeightMm: [1, 200], depthMm: [0.1, 20], spacingMm: [-5, 20], arcDeg: [10, 350], textsPerPart: 30 },
  sliders: { capHeightMm: [3, 40], depthMm: [0.2, 3], spacingMm: [-1, 5], arcDeg: [20, 300], turnDeg: [-180, 180] },
  /** The bend that "Arc up" and "Arc down" start with; several lines share one middle, and more would crush the inner ones. */
  arcDeg: 90,
  arcManyLinesDeg: 40,
  lineWidths: 1,
  lineRatio: 1.05,
  /** Taken when the design has no printer yet. */
  nozzleMm: 0.4,
  map: { marginMm: 2.5, rounds: 12, quickRounds: 3, most: 400_000, mostPoints: 60_000 },
  smoothMm: 1.2,
  roughMm: 0.12,
  foldMm: 1.5,
  foldShare: 0.25,
  /** More than `leanLeastMm2` of the letters further than `leanMm` beside the skin they stand on: over a fold that turns under itself, and said. */
  leanMm: 0.5,
  leanLeastMm2: 0.5,
  creaseDeg: 40,
  sharpDeg: 48,
  sharpEdgeMm: 2,
  sharpShare: 0.04,
  stretch: 1.25,
  stretchShare: 0.1,
  coveredShare: 0.02,
  /** In a tight pleat the letters are made as a solid that reaches this far under the deepest fold, or over the highest for sunken ones, mm. */
  rootMm: 0.2,
  /** Less than this behind a sunken text is not made; less than this beside it is said. Measured exactly, from triangle to triangle. */
  leastWallMm: 0.8,
  /** What was painted on a model is kept round the letters; a border inside a triangle is as exact as this there, mm. */
  paintMm: 0.1,
  /** Work that nobody waits for any more is stopped when it goes on for this long. */
  stopAfterMs: 8000,
} as const;

/** Stamp backing shapes (spec §13). Sizes are filled in by auto fit unless the user sets them. */
export const backingDefaults = {
  shape: 'auto' as const,
  sizing: 'auto' as const,
  /** Manual-size starting width and height (mm), used until auto fit or the user sets a size. */
  widthMm: 60,
  heightMm: 40,
  /** Rounded rectangle corner radius (mm). */
  cornerRadiusMm: 4,
  /** Star: number of points and inner/outer radius ratio. */
  starPoints: 5,
  starInnerRatio: 0.55,
  /** Corners of star, heart and cloud are rounded at least this much so they print cleanly (mm). */
  minCornerRadiusMm: 1,
  /** Auto fit stops growing the backing for the recess at this many times the fitted size. */
  maxRecessGrowth: 2,
  /** Design-following backing: the pad added under the handle recess is grown by this much with round corners (mm). */
  recessPadRoundMm: 0.5,
} as const;

/**
 * Artwork import and contour processing (Phase 2). See docs/GEOMETRY_SPECIFICATIONS.md §Contours.
 * Widths are physical sizes after scaling to the nominal footprint.
 */
/** Raster tracing heuristics (not manufacturing dimensions). */
export const rasterDefaults = {
  /** Layered artwork (line art over coloured fills): when the dark side of the image splits again. */
  layered: {
    /** Otsu separation (0..1) of the dark side needed to call it two groups. */
    minSeparation: 0.75,
    /** Minimum difference of the two dark groups' mean luminance (0..255). */
    minClassGap: 30,
    /** Each group's minimum share of the dark pixels. */
    minShare: 0.1,
    /** Thin-line detection radius as a fraction of the image's longest side (lines up to about twice this wide are found). */
    lineRadiusFraction: 0.02,
    /** How much darker than its surroundings a mid-tone line must be (luminance 0..255). */
    minLineContrast: 25,
  },
} as const;

/**
 * What is said about a drawn cookie outline (W-63), advice only: from how far on it is mentioned that
 * the cutter bulges out of the drawing, or that a sharp point gets shorter. A ready heart loses about
 * 1 mm at its point and nobody is told.
 */
export const drawnOutlineAdvice = { bulgeMm: [0.5, 1, 2, 3, 4, 6, 8, 10], tipMm: [2, 3, 4, 6, 8, 10, 15] } as const;

/**
 * "Will it cut?" advice for the cookie itself (W-29). Not a manufacturing value: 3 mm is a habit of
 * cutter makers, not a measurement, and is corrected after the first real cookies (C4).
 */
export const doughAdvice = {
  minWidthMm: 3,
  /** A thin arm is worth a word when it reaches this many times the width past the wider part. */
  armLengthFactor: 1.5,
} as const;

/**
 * The dough helper (W-34). Advice only, not manufacturing values: habits of bakers and first guesses, to be corrected
 * after the first real cookies (C4). Nothing here changes a cutter, a stamp or a handle.
 */
export const doughHelp = {
  /** How thick dough is rolled. The usual one is the dough of the cookie preview. */
  thicknesses: [{ id: 'thin', name: 'Thin', mm: 3 }, { id: 'usual', name: 'Usual', mm: cookiePreviewDefaults.doughThicknessMm }, { id: 'thick', name: 'Thick', mm: 10 }],
  /** Dough that should stay under the pressed picture, or be there to fill a raised one: a first guess. */
  spareMm: 2,
  /** Lines thinner than this share of the dough may fade in the oven: a first guess. */
  lineShare: 1 / 8,
  /** What can be typed for a test cookie, and how much one can grow or shrink before the two sizes look like a mistake. */
  testMm: [10, 400], growth: [0.5, 2],
  /** A test cookie this many times larger or smaller than the cookie says little about it: a first guess. */
  farFactor: 1.5,
  nameMax: 40, recipesMax: 100,
} as const;
export type DoughId = (typeof doughHelp)['thicknesses'][number]['id'];

/**
 * When the shapes of one picture are cookies of their own (advice, not a manufacturing value): at least this wide and
 * deep, and at least this share of the largest one. Smaller ones, such as a heart beside a bear, belong to a cookie.
 */
export const separateCookieAdvice = { minSideMm: 20, minShare: 0.25 } as const;

/** Small changes that are tried, the smallest first, when a part of a cookie set cannot be made. No size of the standard changes. */
export const wayOutTrials = { smoothMm: [0.5, 1], largerBy: [1.05, 1.1, 1.2, 1.3] } as const;

export const contourDefaults = {
  /** Longest side of the imported artwork's footprint (transparent margins ignored). */
  targetLongestMm: 65,
  /** Pixels with colour distance (0..441) below this from the border colour count as background. */
  backgroundTolerance: 48,
  /** Luminance threshold 0..255 for dark detail; null = automatic (Otsu). */
  threshold: null as number | null,
  /** Alpha (0..255) at which a pixel counts as opaque. */
  alphaThreshold: 128,
  /** Contour smoothing strength 0..1 (0 = none). Corners sharper than cornerAngleDeg are kept. */
  smoothing: 0.5,
  cornerAngleDeg: 35,
  /** Simplification tolerance for traced raster contours (mm). Raster edges are only accurate to about half a pixel anyway. */
  simplifyMm: 0.02,
  /**
   * Fair curves through a traced edge (W-64, contours/fair.ts), at the default smoothing. The curve
   * stays within `toleranceGrains` pixels of the trace, and `maxToleranceMm` in a small
   * picture (but always `leastToleranceGrains` pixels, the size of the steps themselves); waves
   * shorter than `waveGrains` pixels (or `maxWaveMm`: longer ones are the drawing) go. Its straight pieces lie within `sagMm` of it, turn by at
   * most `turnDeg` and are at most `pieceMm` long, about as in the ready-made shapes.
   * Corners within `raggedMm` of each other are the ragged end of a line, which becomes round.
   * The footprint takes the edge of the outer line where the two are within `settleGrains` pixels.
   * An SVG path of many short straight pieces is treated as traced from a picture `svgGrains` pixels long.
   */
  fair: { toleranceGrains: 0.75, maxToleranceMm: 0.12, leastToleranceGrains: 0.25, waveGrains: 50, maxWaveMm: 8, raggedMm: 0.4, sagMm: 0.008, turnDeg: 7, pieceMm: 1.5, settleGrains: 4, svgGrains: 1300 },
  /**
   * Lines of a picture drawn anew (contours/redraw.ts), with the picture `sizeMm` large, in its pixels: those up to `thinGrains` thick. The middle of a line stays
   * within `toleranceGrains` of the traced one, and waves shorter than `waveGrains` go; then, within `steadyGrains`, straight parts become straight. A closed line within
   * `roundGrains` of a circle is a circle. Thickness that differs by less than `sameThickGrains`, or by less
   * than the part `sameThick` of it, is the same thickness. New lines match the traced ones within `offGrains`; a
   * missed bit larger than `missedGrains` (square pixels) comes back, and with more than the part `wrong` too much a
   * shape stays as it was traced. Usual thicknesses within `kindGrains` are one kind of line; small details, up to
   * `detailGrains` large, that differ by less than `alikeGrains` are the same detail. Two ends of a line up to `bitsWidths` line widths apart, that
   * face each other within `bitsTurnDeg`, are bits of one line.
   */
  redraw: { sizeMm: 75, thinGrains: 6, toleranceGrains: 0.35, steadyGrains: 0.65, waveGrains: 50, roundGrains: 0.8, sameThickGrains: 0.8, sameThick: 0.1, offGrains: 0.7, missedGrains: 40, wrong: 0.02, kindGrains: 0.8, alikeGrains: 1.8, detailGrains: 60, bitsWidths: 24, bitsTurnDeg: 25 },
  /** Islands and holes smaller than this are noise (mm²). */
  noiseAreaMm2: 0.25,
  /**
   * Area edits after detection: clicking a piece to remove it, or a hole to fill it, covers its
   * traced outline grown by this many source pixels, so the anti-aliased fringe goes with it.
   */
  areaEditMarginPx: 1.5,
  /**
   * Minimum printable feature width (mm); matches the default minimum raised top width. 0.5 since
   * 1.1.4 (owner's decision, 2026-12-10; was 1.0): thin details keep their drawn look, and the 5°
   * taper and root fillet widen them below the top (0.5 mm top → 1.02 mm at the foot of a 3 mm
   * wall, ≈ 2.12 mm with the 0.6 mm fillet). Adjustable per import and per text.
   */
  minFeatureWidthMm: 0.5,
  /**
   * Minimum gap kept between separate features and inside counters while thickening (mm).
   * Interp: two 0.2 mm nozzle lines plus margin; exposed and overridable.
   */
  minGapMm: 0.6,
  /**
   * Growth step of intelligent thickening (mm per side per iteration). 0.1 (was 0.05 until 1.1.1):
   * half the steps, so a detailed picture thickens in about half the time; a thinned part ends up to
   * 0.2 mm wider than the minimum instead of 0.1, well within one 0.2 mm nozzle line. Same as text.
   */
  thickenStepMm: 0.1,
  /**
   * Centre-line thickening (1.1.3): thin strokes are widened to the minimum width plus this margin
   * (mm), so the result clears the minimum despite raster and arc tolerances.
   */
  thickenCentreLineMarginMm: 0.05,
  /** Raster cell for finding thin strokes' centre lines (mm). Shapes added material only; artwork edges stay exact. */
  thickenRasterMm: 0.025,
  /** Most raster cells for the centre-line search; the cell grows to stay under it. */
  thickenMaxPixels: 8_000_000,
  /** Curve flattening tolerance for SVG paths (mm). */
  svgFlatteningMm: 0.005,
  /** Hard limits for hostile input. */
  limits: { maxPixels: 16_000_000, maxImageBytes: 100_000_000, maxSvgBytes: 20_000_000, maxSvgElements: 50_000, maxPoints: 2_000_000 },
} as const;

export const toleranceDefaults = {
  criticalLinearMm: 0.01,
  offsetArcToleranceMm: 0.005,
} as const;

/** Printer, filament and build-plate defaults (Phase 5). Geometry settings stay elsewhere. */
export const printingDefaults = {
  /** Printer of new projects: Bambu Lab A1 (model id N2S) with a 0.2 mm stainless steel nozzle. */
  printer: { modelId: 'N2S', modelName: 'Bambu Lab A1', nozzleMm: 0.2, nozzleMaterial: 'stainless_steel', flow: 'Standard', bedType: 'Textured PEI Plate' },
  /** First filament of new projects: Bambu PLA Basic, Jade White. */
  filament: { productId: 'GFA00', colourCode: '10100' },
  /** Filament of a cookie set when none is chosen: Bambu PLA Tough+, white (owner, 2026-12-16: every cookie part prints in it for now). */
  cookieFilament: handlePrintDefaults.filament,
  /** Space kept between parts by automatic arrangement (mm). */
  arrangeSpacingMm: 5,
  /** Space kept between parts and the edge of the printable area (mm). */
  arrangeEdgeMarginMm: 2,
  /** Gap between neighbouring plates in the viewport, as a fraction of the plate width. */
  plateGapRatio: 0.2,
  /** Most plates one project may hold. */
  maxPlates: 50,
  /** Most filaments one project may list (a limit against hostile files). */
  maxFilaments: 32,
  /** Most designs opened together. A saved design is built in one go within 60 s; 30 traced pictures took 42 s (2026-12-16). */
  maxJoinedDesigns: 24,
} as const;

/**
 * "Speed" for the parts of a figure (`planPrint`, 'figure-speed'): the printer's standard profile with settings that save time
 * and do not make it weaker. Each was measured alone on a sliced plate of seven parts on the A1, 2026-12-31 (97 min before): quicker starts 5 min, walls of
 * changing width 4 min, a lower lift 1 min. Until 2027-01-01 it also saved 22 min with a filling that only holds up the tops and with fewer solid layers: a figure
 * printed so was crushed by hand, so that is gone (`figureStrengthDefaults`). Not for cookie cutters: those have their standard.
 */
export const quickPrintDefaults = {
  settings: {
    wall_generator: 'arachne',
  } as Readonly<Record<string, string>>,
  /** The least for `default_acceleration`, mm/s2: profiles that start quicker keep theirs, and no printer gets more than it takes. Outside walls keep their own. */
  accelMmS2: 10_000,
  /** The most the nozzle lifts for a move, mm. */
  liftMm: 0.2,
  /** Kinds of PLA that print a small layer in so many seconds: Bambu Lab's own settings say so for most of its printers, and 6 for the A1. All others keep the time of their profile. */
  cool: { seconds: 4, products: ['Bambu PLA Basic', 'Bambu PLA Matte'] as readonly string[] },
} as const;

/**
 * The four profiles of a figure's parts (owner, 2027-01-01: "I don't want to trade quality for time"): they differ in how fine the skin is, never in how strong a part is
 * (`figureStrengthDefaults`) or in what holds it. First values, from sliced files, NOT PROVEN by a print.
 * - `layer`: the layers of a part whose layers stay even, in nozzle widths, within what the printer allows.
 * - `shape`: layers along the shape by these rules (`shapeLayerDefaults` for the rest). Missing: the same layer all over.
 * - `most`: the quickest a line goes, mm/s; a printer's own profile that is slower keeps its speed. What shows is slowed on purpose: with a filling that holds, a layer takes
 *   so long that cooling no longer does it, and half of the outer wall ran over 150 mm/s.
 */
export const figureProfiles = {
  'figure-speed': { layer: 0.5, shape: { thin: 0.2, thick: 0.5, stepMm: 0.09 }, most: { outer_wall_speed: 120 } },
  'figure-balanced': { layer: 0.4, shape: { thin: 0.2, thick: 0.4, stepMm: 0.075 }, most: { outer_wall_speed: 100, top_surface_speed: 150 } },
  'figure-quality': { layer: 0.3, shape: { thin: 0.2, thick: 0.3, stepMm: 0.06, share: 0.03, leastNz: 0.2 }, most: { outer_wall_speed: 60, inner_wall_speed: 150, top_surface_speed: 100 } },
  'figure-ultra': { layer: 0.2, shape: null, most: { outer_wall_speed: 40, inner_wall_speed: 120, top_surface_speed: 60 } },
} as const;
/** Speed is said to save little where it takes less than this share off Balanced. */
export const littleSavedShare = 0.1;

/**
 * The least of every part of a figure or model, in every profile (owner, 2027-01-01, after a figure printed with two walls and a filling of 10 % that only holds
 * up the tops was crushed by hand; the same plate weighed 16.8 g so, and 35.2 g with this least, both sliced). First values, NOT PROVEN by a print.
 * - `wallMm`: three walls with a 0.4 mm nozzle, six with one of 0.2 mm.
 * - `patterns`: fillings that stand behind the whole wall; any other gives way to `pattern`, unless a person chose it.
 * - `bottomMm`: as much as three layers of 0.2 mm, also where the layers are thin.
 * - `thin`: a part that is no thicker all over, as an arm, a leg or a peg, gets so many walls more.
 */
export const figureStrengthDefaults = {
  wallMm: 1.2, fillPercent: 15, pattern: 'gyroid', patterns: ['gyroid', 'grid', 'cubic', 'triangles', 'honeycomb', 'zig-zag', 'concentric'], topLayers: 5, topMm: 1, bottomLayers: 3, bottomMm: 0.6, thin: { mm: 10, more: 1 },
} as const;

/** Print optimisation (spec §15). Ratios scale with the nozzle; settings themselves come from Bambu Studio presets. */
export const printOptDefaults = {
  /** Strategy of new projects. */
  strategy: 'intelligent',
  /** Fine layers below a raised detail or an engraving floor, so the surface the detail stands on is precise (mm). */
  backingTransitionMm: 0.2,
  /** The top of a cutter counts as blade where its wall is at most this much thicker than the cutting edge (mm). */
  bladeMarginMm: 0.5,
  cutterPrecisionHeightMm: 5,
  /** Structural layers: the coarsest preset with layer height ≤ this × nozzle (Intelligent strategy). */
  structuralLayerMaxRatio: 0.6,
  /** Precision layers: the finest "High Quality" preset with layer height ≥ this × nozzle (Intelligent strategy). */
  precisionLayerMinRatio: 0.3,
  /**
   * Slice gap closing radius for objects with fine detail (mm). Bambu Studio's default is 0.049.
   * Source: Factorian Designs, "Almost Nobody Uses This Slicer Setting…" (YouTube, 2026-09-16): 0.01 mm for good meshes.
   */
  detailSliceClosingRadiusMm: 0.01,
  /**
   * G-code resolution for the Maximum Detail strategy only (mm; Bambu Studio's default is 0.012). Same source: 0.003–0.004
   * on current printers; lower values made the printer skip moves at speed, so faster strategies keep the default.
   */
  maxDetailResolutionMm: 0.004,
} as const;

/**
 * How long a print takes and what it weighs, before it is sliced (packages/bambu3mf/src/estimate.ts): what no profile of Bambu Studio says. The lines and their bends are reckoned from the
 * outline and the profile (pace.ts). Read move by move from the G-code of six figures on an A1 and an X2D, with even and with variable layers, and of twelve plates that were printed
 * (tools/bambu/where-time.ts, 2026-12-29). Against the slicer then: the 24 sliced figures 9 % off at most, 20 files of made-up shapes 8 % (numbers-check.ts). Before, the figures were up to a quarter too short.
 * Every figure made with it is shown as an estimate. NOT TESTED in print. s and mm where nothing else is said.
 *
 * `readySeconds`: before the first layer, on a printer with one nozzle and with two (some 90 sliced plates).
 * `sliverMm`: outlines thinner than this are left out: Bambu Studio closes gaps to twice its `slice_closing_radius` of 0.049 and lays no line that thin.
 * `narrowMm`: a solid strip narrower than this follows the wall. Bambu Studio's NARROW_INFILL_AREA_THRESHOLD, 3 mm to each side.
 * `turnMm`: the outline is looked at in steps this long to count how often it turns half round; such a strip is in about as many pieces (0.96 to 1.14 of them on five figures, 1.1 and 2.1 on plain shapes), each at least `leastPathMm`.
 * `fillFitMm`: how far the lines of a filling may be off when they are made simpler. Bambu Studio's SPARSE_INFILL_RESOLUTION; a gyroid then loses what the slicer says within 2 %.
 * `way`: from one line to the next with pulling back, lifting and wiping, on a printer with one nozzle and with two, which lifts slower (500 mm/s2 for 1500): `inner` and `outer` to the walls of an outline,
 * `thin` to one with a single wall, `fill` to the filling of a piece, `narrow` to each piece of a narrow strip and the short solid lines and gaps that come with it. Means of the G-code.
 * `photoSeconds`: an A1 goes aside at 50 mm/s for a picture of every layer when all parts print together. The slicer always counts that, also when no pictures are taken.
 * `movesInLeast`: so much of the moves counts for the least time of a layer, as the slicer counts them without speeding up. `coolestMmS`: no line is slowed down below this, as in all profiles (`slow_down_min_speed`).
 * `slowerRamps`: what is lost getting up to speed goes down with this power of the speed when a layer is slowed down to cool: 1, as a ramp is as long as the speed is high.
 * `goes`: a way between two lines is about so many `mm` long, and the figures of `way` hold for the usual speed of the head, `one` and `two` nozzles. A profile that goes slower takes longer for each. `round`: one that keeps off the
 * walls (`reduce_crossing_wall`) goes round them to another island of the layer, which is about `apartMm` away, on a way so many times as `long` in so many moves (`times`). Within an island it goes as usual:
 * with and without that setting the slicer differs by 0 to 7 s on one part and by 44 to 158 s on ten to sixteen small ones, 601 s on six such plates together, for 605 s here (2026-12-31).
 * `slopeWalls`, `fillIntoWalls`, `meetShare`: solid under slopes, filling that runs into the walls and along them from line to line (0.19 to 0.26 of the outline on 14 plates), and walls where two colors meet.
 * `overlap`: how many layers are looked at, how close, and how far the lines across are turned, for shells that reach into each other.
 * `listEndsMm`: a list of layer heights counts when it ends this near the top of its object and begins with the first layer of the file: Bambu Studio drops any other and prints usual layers. Measured: 0.0008 mm off is kept, 0.002 mm is dropped.
 * `squeeze`, `leastWide`: a second wall fits where a strip has this share of the room it asks for, an outer one where it has that share of its own width; `thinnestMm`: the thinnest strip that gets a line when lines vary in width
 * (`wall_generator` arachne). `gapWide`: a line that closes a gap is about so wide, of an outer wall.
 * `steps`: level places by their rim (2026-12-31: two plates of bowls and the support the app makes under them, sliced whole and each volume alone, and two made-up shapes). One narrower than its wall gets no top of its own; a wider one is
 * filled at least `wideMm` wide, across, in short lines with `lineSeconds` of way each, and smoothed up to `edgeMm` from its rim, a narrow one `smoothMm` wide with `smoothSeconds` of ways for each mm along it.
 * `beside`: with this much of its rim going on up, for what goes down, the part goes on beside it and it is a step, not the top.
 * `changeSeconds`: beside loading and flushing, less than nothing on two nozzles, where the slicer counts less than the profile says. `towerSeconds`: to the tower and back.
 * `flush`: what goes out of the nozzle at a change, mm3, by how much lighter the new colour is and how far its hue is, with one nozzle and with two.
 * `support`: a `share` of the space under what is held up and so many `mm` of its area. `level`: under faces within `levelDeg` of level, for which the slicer builds wide and
 * nearly empty support: seven sliced plates of plain shapes, 4 to 27 % off; `touching`: the same with a filament that touches the part, three layers without gaps.
 * `curved`: all other faces, fitted to 86 sliced plates of figures. `mmPerS`: along its lines with all the short moves between them, on the plates above that have support (22 to 41 s for each m); `even`: under level faces that another filament touches, where they
 * are long and straight. `touchMm2`: such a filament touches at one place for every so many mm2 held up and where the slicer leaves out small overhangs, not at places under `leastPlaceMm2` (0.6 to 2.3 times the layers that Bambu Studio had on nine plates with tree support;
 * with the plain grid kind on one plate only a sixth of them).
 * `rim`: support is wider than a narrow place that it holds, so for each mm of rim that a place has for a mm2, over `from`, it takes this much more: 20 level ledges of 2 x 2 to 40 x 40 mm, 2 to 30 mm over the plate (sliced 2027-01-01).
 * The rim is looked at in squares of `rimCellMm` and counts up to `mostRim` mm for a mm2, as much as a spot of 2 x 2 mm has.
 * `levelOwn`: as `level` where the layers of the part follow its shape. Trees have thicker layers of their own there and merge far less, up to 3.6 times as much as with even layers; `mmPerS.own` goes with it, and `own.levelLine` is how
 * thick these layers are, in nozzles (the same ledges and 12 plates of made-up shapes). Not looked at on a printer with a tool for each filament.
 * `normal`: the plain kind, straight walls and lines down to the plate, on 13 plates of made-up shapes with up to 51 cm3 of it in an object (sliced 2027-01-01).
 * `own`: with variable layers the slicer gives support layers of its own beside those of the part, as thick in every profile: its lines are as long as with layers of `line` of the nozzle, and they are `apart` from each other, in nozzles (a made-up figure in four profiles, 2027-01-01: 582 layers, five of them shared with the part).
 * `brim`: the ring round a foot is looked at in squares of `cellMm`, at most `mostCells` across the part, `atMm` over the plate.
 * `gloss`: the extra time for even gloss was so many times what it says, on the same two figures (tools/bambu/even-check.ts): 1.35 in one colour each,
 * 1.3 to 2 painted, since the prime tower and the purge pieces have outside walls too.
 * `strip`: a strip of a pot or a card stand needs few moves, and strips that only carry share their walls. What the shape takes more than the block, on two
 * figures with two sizes: at most 13 minutes of 95 and 3 g of 52 off the slicer; without it up to 100 minutes and 13 g.
 * `seconds`: from one strip to the next, read from the G-code of a pot and a stand beside a block (2026-12-29): the pot 0 minutes for the slicer's -9, the stand 54 for 52, of 12 hours.
 * `post`: the same for a thin post, on three plates of plain shapes: 0.5 to 0.55 of the time, 0.7 of the weight.
 */
export const printEstimateDefaults = {
  /** Which way of working it out this is: one more with every change of the numbers, as what real prints said of one is wrong for another (W-72c). 1 until 2026-12-26, 2 until 2026-12-29, 3 only on that day, 5 until 2026-12-31, 6 to 8 only on that day, 9 and 10 until 2027-01-01. */
  version: 11,
  /** From so much on, as the estimate counts it, a plate is said to have support, mm³. */
  leastSupportMm3: 50,
  /**
   * How far below the slicer the grams of one filament can be (Bambu Studio's command line, 99 plates of figures, 2026-12-26, tools/bambu/estimate-sliced.ts): the
   * share of what it really takes, and at least so many g more. `one`: a plate without a change of filament; 30.5 g for 35.2 with much support. `several`: with
   * changes; the slicer chooses the order in a layer, and with it which filament is flushed, so one can be 6.1 g for 21.7 while the plate is 53 g for 62.
   * All 230 amounts of more than 0.3 g are within these. Fitted on the same plates; not weighed.
   */
  off: { one: { share: 0.2, more: 3 }, several: { share: 0.4, more: 16 } },
  readySeconds: { one: 422, two: 326 }, sliverMm: 0.1, narrowMm: 6, fillFitMm: 0.04, slopeWalls: 0.25, fillIntoWalls: 0.22, lightning: { share: 0.15, mm: 4 }, partly: { slopes: 0.5 }, gapWide: 0.7, squeeze: 0.85, listEndsMm: 0.0015, leastWide: 0.7, thinnestMm: 0.1, meetShare: 0.75, photoSeconds: 2.2, way: { one: { inner: 0.25, outer: 0.08, thin: 0.166, fill: 0.13, narrow: 0.15 }, two: { inner: 0.28, outer: 0.1, thin: 0.19, fill: 0.17, narrow: 0.2 } }, goes: { mm: 5, apartMm: 20, one: { mmS: 700, accel: 10000 }, two: { mmS: 1000, accel: 10000 }, round: { long: 2, times: 2.5 } }, slowerRamps: 1, turnMm: 2, leastPathMm: 3, coolestMmS: 20, movesInLeast: 0.45, overlap: { layers: 12, rowMm: 0.5, aslantDeg: 40 }, leastMm: 0.6, leastMm2: 0.65, changeSeconds: { one: 22, two: -5 }, swapSeconds: 3.3, towerSeconds: 7,
  steps: { wideMm: 0.8, edgeMm: 0.42, smoothMm: 0.16, beside: 0.2, lineSeconds: 0.021, smoothSeconds: 0.042 },
  flush: { one: { least: 98, lighter: 655, hue: 155 }, two: { least: 132, lighter: 654, hue: 195 }, flow: 12.3, flowShare: 0.93, inItShare: 2 },
  support: { levelDeg: 10, level: { share: 0.18, mm: 0.38, high: { share: 0.043, mm: 1.35 }, rim: { from: 0.2, share: 0.12, mm: 0.2 } }, levelOwn: { share: 0.25, mm: 0.35, high: { share: 0.095, mm: 1.2 }, rim: { from: 0, share: 0.25, mm: 0 } }, touching: { share: 0.24, mm: 0.6, high: { share: 0.184, mm: 1.65 } }, curved: { share: 0.26, mm: 0.5, high: { share: 0.066, mm: 2.3 } }, curvedTouching: 1.15, touchMm2: 2, leastPlaceMm2: 2, rimCellMm: 0.5, mostRim: 2, normal: { share: 0.1, mm: 0.3, high: { share: 0.1, mm: 0.3 }, rim: { from: 0, share: 0.43, mm: 1.2 } }, mmPerS: { one: 28, two: 36, even: 60, own: { one: 68, two: 72 }, normal: { one: 90, two: 110 } }, own: { line: 0.35, levelLine: 0.7, apart: 0.4 } }, brim: { cellMm: 0.4, mostCells: 500, atMm: 0.1 }, primeShare: 1.3, towerMm2S: 30, towerFlowShare: 0.72,
  gloss: { plain: 1.35, painted: 1.6 },
  post: { seconds: 0.55, grams: 0.7 },
  strip: { walls: 0.5, seconds: 0.9 },
} as const;

/**
 * A change on a printer where each filament has a tool of its own (Bambu Lab H3C), and its prime tower. `seconds`: a change with the way to the tower and back.
 * The tower (packages/bambu3mf/src/toolTower.ts): `primeShare` of the amount in the profile is laid at each change. Its side is `ribs` times that of a square with room for it, mm;
 * round it goes a wall `aroundMm` wide, and `within` of what is left inside is filled. The first layer is full and `footMm` wider. `full`: where a second kind of filament begins or
 * ends, so many layers `before` it are laid full and the first `slow` ones very slowly; `alone` and `among` are the shares of its block that this adds. Speeds: `flowShare` of what the filament can flow, up to
 * `mostFlow` mm3/s, and for the full layers `slowMm2S` and the first one `footMm2S`, mm2/s. `supportMmPerS`: how fast support is laid with its moves, mm/s, and `supportEvenMmPerS` the long straight lines under what another filament touches. `waySeconds`: to the tower and back on a layer without a change.
 * `leastSide`: a tower so high, mm, has at least this side at its foot; what that adds, `widerMm` wide for each mm, goes down to nothing at its top (single changes at 10, 100 and 200 mm).
 * `one`, `two`: the same where filaments share one nozzle (A1) and two (X2D), read layer by layer from sliced towers: a change with and without flushing before it lays another amount, the ribs reach `sideMm` further, and
 * the wall between them never takes more than `mostMm2`.
 * Read from made-up shapes (tools/bambu/nine-tools.ts) and one figure sliced for the H3C with Bambu Studio 02.09.02.65 on 2026-12-29. The slicer's own count, NOT TESTED in print.
 */
export const toolChangeDefaults = {
  seconds: 7, primeShare: 1.08, sideMm: 0, aroundMm: 2, mostMm2: Infinity, one: { primeShare: 0.95, sideMm: 4, aroundMm: 2.85, mostMm2: 95 }, two: { primeShare: 1.38, sideMm: 2, aroundMm: 2.6, mostMm2: Infinity }, ribs: 1.18, within: 0.12, footMm: 6, leastSide: [[5, 5], [100, 20], [200, 33]], widerMm: 2.6, full: { slow: 2, before: 4, alone: 0.82, among: 0.5 },
  flowShare: 0.82, mostFlow: 25, slowMm2S: 17.5, footMm2S: 38, supportMmPerS: 42, supportEvenMmPerS: 70, waySeconds: 0.6,
} as const;

/**
 * When the Print page says that another order, or another way up, saves changes of color (W-70d): at least so many changes and seconds, and that share of the
 * whole time, as both sides of it are estimates; `slicedShare` where one side is the figure of the slicer. It never takes more than `moreGrams` more.
 * `turns`: how many choices of another way up are worked out in full: all parts that change less often so at once, then each alone, the ones that save most changes first. Such a way has at least `contactMm2` on the plate, is at
 * most `tallTimes` as high as that is wide (its root), and marks at most `marksMm2` more of the skin that shows. NOT TESTED in print.
 * `aways`: how many colors are tried on a plate of their own, those on the fewest parts first. `most`: one part is named when so much of the time for all changes is for it.
 * `sameMm3`: that much more support counts as the same. `named`: so many parts are listed with their changes, the others are counted.
 * `band`: a height is named when `bandShare` of that time lies in `bandOfHeight` of it, in a part of at least `leastMm`. Choices of words, not measured.
 */
export const lessChangingDefaults = { leastChanges: 10, leastSeconds: 600, leastShare: 0.1, slicedShare: 0.2, moreGrams: 0.5, turns: 3, shown: 2, contactMm2: 60, tallTimes: 5, marksMm2: 10, sameMm3: 0.5, aways: 3, named: 6, most: 0.6, band: { bandShare: 0.7, bandOfHeight: 0.4, leastMm: 8 } } as const;

/**
 * How much of the last colour is pushed out before the next one, as written into a print file (packages/bambu3mf/src/purgeAmounts.ts). A file without
 * these amounts opens in Bambu Studio with 0 and the warning "Partial purging volume set to 0" (owner, 2026-12-28). It is the estimate above
 * (`flush`) with room to spare, since too little shows as a wrong colour: compared with what Bambu Studio itself worked out for five plates
 * (48 changes of colour, one and two nozzles), the estimate alone came to 0.64 of it at the least. `times`: for any colour; `darkTimes`: after one
 * darker than `dark` (0 black to 1 white), which stains most. `otherMaterial`: at least so much between two materials, as Bambu Studio has it for
 * PLA and PETG. `most`: never more. mm3. NOT TESTED in print.
 */
export const purgeAmountDefaults = { times: 1.25, darkTimes: 1.6, dark: 0.1, otherMaterial: 650, most: 900, step: 5 } as const;

/**
 * When a filament is called weak across the layers on the Print page: below this impact strength in its profile of Bambu Studio (`impact_strength_z`,
 * kJ/m²). About 60 % of PLA Basic (`usualProduct`), which has 13.8. `unknownAcrossKjM2`: what profiles have that say nothing of their own.
 */
export const filamentFactsDefaults = { weakAcrossKjM2: 8, unknownAcrossKjM2: 10, usualProduct: 'GFA00' } as const;

/**
 * What can be changed on the Print page (W-65). The start of each is the value of the chosen profile, never one of these: here are only the
 * ends of the sliders and what is offered. `gapNozzles`: shares of the nozzle. `speed`: all speeds of a profile times this; 1.24 is what
 * the printer's own "Sport" does, and what a filament can flow stays the limit in the slicer. `firstFill`: the solid lines of the first layer
 * go this much faster than its walls, the smaller of the two shares in Bambu Studio's profiles for 0.2 and 0.4 mm. `usualBrimMm`: what a
 * brim gets in every one of those profiles. `solidPatterns`: the only
 * offered ones that Bambu Studio takes for a filling of 100 %. `glossMmS`: the one speed of the outside walls for even gloss, that of all
 * "High Quality" profiles of Bambu Studio for 0.2 and 0.4 mm. No value away from a profile was tested in print.
 */
export const ownPrintDefaults = {
  /** An automatic brim comes where a part is long and tall enough to curl up, or tall for what it stands on. Below both of these there is surely none: longest line across its foot times height (at most `tallMm` counts), mm², and height over the short side. Well below where Bambu Studio begins. */
  noAutoBrim: { curlMm2: 900, tallMm: 30, highShare: 0.5 },
  walls: [1, 10], shells: [1, 20], layerStepMm: 0.01, fillStep: 5, brimMm: [1, 15], usualBrimMm: 5, gapNozzles: [0.2, 1], gapStepMm: 0.01, slopeDeg: [10, 80], contactLayers: [0, 5], contactSpacings: ['0.5', '0.2', '0'],
  /** Kinds of support that a file may ask for. */
  supportTypes: ['normal(auto)', 'tree(auto)', 'normal(manual)', 'tree(manual)'], supportStyles: ['default', 'grid', 'snug', 'tree_slim', 'tree_strong', 'tree_hybrid', 'tree_organic'],
  speed: { slower: 0.7, faster: 1.24 }, glossMmS: 60, firstSpeedMmS: 5, firstFill: 1.75,
  patterns: ['grid', 'gyroid', 'cubic', 'triangles', 'honeycomb', 'line', 'lightning', 'concentric', 'zig-zag'], solidPatterns: ['zig-zag', 'concentric'],
  /** The most designs whose changes are remembered, and the most settings of one's own. */
  remembered: 200, mine: 50,
  /** One press of an arrow moves a purge piece this far. */
  pieceStepMm: 5,
} as const;

/**
 * Initial values of new modelling features (Phase 8). Shell walls default to 5 perimeters of a
 * 0.4 mm line, like the tube primitive.
 */
export const featureDefaults = {
  filletRadiusMm: 1,
  chamferDistanceMm: 0.5,
  shellThicknessMm: 2,
  linearPattern: { count: 3, spacingMm: 25 },
  circularPattern: { count: 6, angleDeg: 360 },
  extrudeDepthMm: 10,
  revolveAngleDeg: 360,
  loftHeightMm: 20,
  /** Point snapping radius in the sketch editor, screen pixels. */
  sketchSnapPx: 8,
  /**
   * A line drawn by hand (packages/sketch/src/pencil.ts), in screen pixels, so that zooming in draws finer: trembling shorter than `smoothPx`
   * (at most `smoothShare` of the length, or a small circle would shrink) is smoothed away, a turn of `cornerDeg` within `cornerPx` is a corner, the curves lie within `fitPx` of the smoothed line, and ends within `closePx`, or that share of the length, are joined.
   */
  pencil: { smoothPx: 16, smoothShare: 0.05, fitPx: 2, cornerDeg: 50, cornerPx: 18, closePx: 24, closeShare: 0.1 },
  /** A picture laid under a drawing: at most this many pixels long, saved as JPEG of this quality, and shown this strong at first. */
  trace: { mostPx: 1400, quality: 0.82, strength: 0.5, mostBytes: 50_000_000 },
} as const;

/** Axial clearance relative to V7.1 in mm. Positive gives more room under the tabs.
 * Calibration pieces only. Never feed a recorded result into production settings. */
export const fitTestSteps: readonly number[] = [-0.10, -0.05, 0, 0.05, 0.10];
export const fitTestLabel = (step: number) => step === 0 ? '0' : (step > 0 ? '+' : '') + step.toFixed(2);
export const fitCoupon = { width: 20, depth: 26, height: 3.5, pitch: 30, seatY: 3, engraving: 0.6, stroke: 0.8 };

/**
 * Whether a part stands by itself while it prints (CX-51, packages/mesh/src/stand.ts, where each number is explained). Values from
 * sources, chosen on the careful side; NOTHING HERE HAS BEEN TESTED IN PRINT:
 * - `pushN`, `knockN`: 10 and 65 grams of force, what the stability check of PrusaSlicer 2.8 counts for an extruder that touches the
 *   part now and then, and for one that runs into curled edges (its published constants).
 * - `gripMPa`: that check takes 0.02 for PLA (it calls this careful) and 0.3 for PETG. Measured (Spitaels et al., ESAFORM 2024): a
 *   20 mm cube of PLA on glass at 60 °C came off at 20.8 N pushed at its top, which is 0.156 at the far side of its foot. Taken here:
 *   a third of that for PLA, and as for PLA times two for PETG, far less than PrusaSlicer takes.
 * - `stiffMPa`: Prusament data sheets, printed pieces: PLA 2300, PETG 1500.
 * - `shakeMmS2`: the usual acceleration for travel of a Bambu Lab A1, whose plate moves. 0 for a printer whose plate only goes down.
 * - `curlDeg`, `curlMm`, `sure`, `margin`, `alone`, `bendMm` (half a line of a 0.4 mm nozzle), `filled` (walls and 15 % infill): lead defaults.
 */
export const standDefaults = {
  sizes: { firstLayerMm: 0.2, cellMm: 0.4, cells: 300, curlDeg: 50, curlMm2: 1, curlMm: 2, pushN: 0.1, knockN: 0.64, shakeMmS2: 10000, filled: 0.4, sure: 2, margin: 0.1, alone: 4, bendMm: 0.2 },
  filaments: {
    PLA: { gripMPa: 0.05, stiffMPa: 2300, gramsPerCm3: 1.24 },
    PETG: { gripMPa: 0.1, stiffMPa: 1500, gramsPerCm3: 1.27 },
  },
} as const;

/**
 * Whether a part can stand while it is printed, never counting on the slicer's support (packages/bambu3mf/src/safe.ts, where each number is explained; owner, 2026-12-29).
 * FROM TWO PRINTS THAT FAILED (X2D, 0.4 mm nozzle, 0.12 mm layers, tree support): a part 99 mm high on 7 mm² with a neck of 9 x 7 mm at 20 mm, and a band 23 mm high on 12 mm² in two tips.
 * The rest are CAREFUL GUESSES round them, NOT PROVEN BY A PRINT.
 * `failedMm2`: of 30 parts printed over two days three fell, all on a tip whose first layer was 0.2, 0.4 and 1.4 mm2. The smallest that came out had 1.8, 1.9 and 2.1 mm2 and stood on the slicer's
 * support as well, so the limit lies in a narrow gap between them. Only below it saving asks first; whatever else may fall over is said, but does not hold up a file.
 */
export const safeDefaults = { lowMm: 8, tipAtMm: 0.6, tipMm2: 15, footedMm2: 5, failedMm2: 1.6, neck: { /** Below this it is no neck but how it stands, which its foot is judged by. */ fromMm: 2, share: 0.5, wider: 2, slim: 4, stepMm: 1, cellMm: 0.5, mostCells: 160 }, /** So many other ways up are tried for a part that cannot stand, the best by looks and height first, and those on a tip last. */ turnTries: 8, /** It is looked closer around so many of the best, leaning by so much. */ closer: { ways: 6, leans: [0.25, 0.12] as readonly number[] }, /** How rough skin gets that leans out by 0, 10, 20 ... 90 degrees from upright: 0 as smooth as upright, 1 as a flat ceiling. Measured by others on an A1 in PLA with 0.2 mm layers (arXiv 2603.09353), read from their chart. Skin that looks up is not counted: with it a tall part was stood on end for a tenth less roughness. */ leansOut: [0, 0, 0.04, 0.07, 0.19, 0.33, 0.67, 0.81, 0.93, 1] as readonly number[] } as const;

/**
 * "Position for me" (apps/web/src/export/position.ts). CAREFUL GUESSES, NOT PROVEN BY A PRINT, but for `safeDefaults`, which it judges by:
 * - `airMm`: a piece that begins in the air and grows by itself for so long needs something under it. One of the hairs that failed had pieces of 1.6 and 1.8 mm; ends shorter than a millimetre are a few lines that sag.
 * - `wideMm2`: one that joins sooner needs something under it all the same when it is so wide by then, seen from below. As `dangerDefaults.wideMm2`.
 * - `hangDeg`, `hangMm2`: a joined piece of skin so near to flat and so large needs something under it too: about 8 mm to a side, as bridges of 5 to 10 mm are said to need no care. Of 30 parts as they
 *   were printed four had a larger one, the hollow of two hairs and a skirt among them.
 * - `outMm`, `outMm2`, `outDropMm`, `outRiseDeg`: a ceiling of at least `outMm2` needs something under it also when it is smaller, where it is held on one side only and sticks out further than `outMm`; it is held where the skin goes `outDropMm` further down, not at a bead 0.1 mm high, and what rises by more than `outRiseDeg` on its way out is laid bit by bit, like the lowest edge of a bowl that stands on its edge: a shelf, or the peg of a lying column,
 *   10 mm long and 2 mm over the plate (sliced 2026-12-31). Of 166 parts looked at, 3 mm stood some that lie well on a broad face on a slim foot, for a piece of 4 to 6 mm. A CAREFUL GUESS, NOT PROVEN BY A PRINT.
 * - `outJoinMm`: a narrow strip that hangs beside a wall counts as held by it when the two are one no more than this further up, six layers of 0.2 mm.
 * - `bellyMm`: an underside that is broad by this height is only a little uneven or tilted: support stands under all of it and carries the part. Of a real skirt 62 mm wide 21 mm2 touch the plate and 2400 are as low as this.
 *   A CAREFUL GUESS, NOT PROVEN BY A PRINT.
 * - `sole`: an underside at least so wide that is a little tilted as the part stands is also laid level, by the middle direction of what lies within so many degrees of it, closer each time. The hems of two
 *   real skirts, 2400 and 1450 mm2, are 3 and 9 degrees off.
 * - `spot`: pieces that begin in the air and each join the rest within `mm` do not count against a broad side, when together they are at most `hangMm2` and `share` of the area it stands on; each mm2 of them
 *   costs `mm3` instead, so that 50 mm2 weigh as much as a foot to cut off. Two cuffs of 24 and 30 mm2 under a part on 605 mm2 do so, six petals of a bowl on 200 mm2 do not. A CAREFUL GUESS, NOT PROVEN BY A PRINT.
 * - `lowTimes`: a part under 8 mm, which `safeDefaults` leaves alone, still stands on a tip when it is this many times as high as its small foot is wide.
 * - `slimTimes`: any part so many times as high as its foot is wide gets a joined foot. Of 30 parts that were printed those that came out without help were at most 4.5 times as high, and the three that failed 6.7 to 36 times.
 * - `knockTimes`: a foot has to hold against a knock so many times as hard as `standDefaults` takes. A guess on the careful side: with 1, 36 mm on 18 mm2 would do.
 * - `roughMm2`: with more seen skin than this over nothing, a thumbnail, it is said that it comes out rough there, though it prints.
 * - `roughTimes`: a side that costs so many times as much, nearly all of it seen skin, is much rougher. Two long hairs that came out well upright, on support, would cost 1.7 and 2.1 times as much lying on
 *   their back; the hairs that failed cost 0.9 to 1.2 times as much on the sides found for them, or stand by themselves there.
 * - `leastShare`, `leastMm3`: a part that stands as well as before is only turned when the other way costs so much less, so that nothing is turned for next to nothing.
 * - `footMm3`: a joined foot is cut off again by hand and may leave a mark, so it counts as much as 60 mm2 of seen skin that is touched.
 * - `touchShare`: what touches the plate is told instead of how wide the part is just above it, where it is less than this share of that.
 * - `tries`: so many of the best ways are looked at for real. `coarse`: for a part of more triangles than `from` on a copy whose points are put together in cubes of `cellMm`; the `sure` best of those
 *   are looked at on the part itself.
 */
export const positionDefaults = { airMm: 1, wideMm2: 8, hangDeg: 70, hangMm2: 60, outMm: 6, outMm2: 2, outDropMm: 0.5, outJoinMm: 1.2, outRiseDeg: 5, bellyMm: 3, sole: { leastMm2: 300, withinDeg: [20, 12, 6] }, spot: { mm: 1.5, share: 0.15, mm3: 10 }, lowTimes: 1.5, slimTimes: 5, knockTimes: 1.5, roughMm2: 100, roughTimes: 1.5, leastShare: 0.15, leastMm3: 100, footMm3: 500, touchShare: 0.7, tries: 60, coarse: { from: 60000, cellMm: 0.4, sure: 4 } } as const;

/**
 * What puts the parts that may fall over in order (packages/bambu3mf/src/danger.ts): looked at every `stepMm` up, in squares of `cellMm`, at most `mostCells` to a side; a leg shorter than `leastMm` is only
 * a rounded end, but for one that is as wide as `wideMm2` in one layer before it joins the rest: a petal of 30 mm2 that hangs 0.9 mm is laid down over nothing. Of 70 parts of real plates that names one
 * more, and the same one from 4 to 8 mm2. What joins within half a millimeter may still be missed. Chosen for speed, NOT TO FIT the prints that failed: measured finer, the two slimmest legs of that plate change places. NOT PROVEN BY A PRINT.
 */
export const dangerDefaults = { stepMm: 0.5, cellMm: 0.5, mostCells: 160, leastMm: 1, wideMm2: 8, /** So many parts are named; the others are folded away. */ named: 2 } as const;

/**
 * Skin that hangs out over nothing and comes out in loops (packages/bambu3mf/src/hangs.ts), measured before slicing. FROM ONE REAL PRINT (0.2 mm layers, 0.4 mm nozzle): its three parts with 66, 75 and 77 mm2
 * of it came out with sagging hems, sleeves and chin; the four others have none and came out well. `saidMm2`, from which it is said, is a careful guess between, the bar at which our support names what it does
 * not reach. `patchMm2`, `fromMm`: as `lookDefaults` has them for the sliced layers. `nearMm`: support of ours ends one empty layer below the skin, a little more below skin that rises;
 * `asideMm`: it keeps about half a millimeter beside the part. `bridgeMm`: a straight
 * bridge held at both ends, as the check of the model and that of the sliced layers have it. With 10 mm the top of a window 20 mm wide was named, which the slicer lays in straight lines from wall to wall; the
 * places of two real prints with loops stay as they are. NOTHING PRINTED SINCE.
 * `archLines`, `archLayers`: the top of a round hole that lies also slopes too little, yet it holds. Sliced (2027-01-01, 0.2 and 0.12 mm layers): up to 8 mm wide a layer or two reach out on both sides, then one is
 * laid across; from 12 mm on whole walls lie over nothing. Guides call 6 to 8 mm safe. By the width alone folds under the chin of a real print with loops were let go too, 74 of 94 mm2: those close over many layers.
 * In lines, 5 mm with a 0.4 mm nozzle: with a 0.2 mm nozzle the same hole takes twice as many layers.
 * `outLines`: a ledge that one layer pushes out further than so many lines is named at any size. NO PRINT behind it: two lines beside the part still hold on to it, and a slice laid the far end of a ledge of 1.6 mm over nothing.
 * `judged`: finer layers are judged as if they were so thick, in nozzle widths (0.2 mm). By the sums fine layers hold more, and with Balanced one of the three parts with loops would fall below
 * the bar: a part that failed is not called good before a print with such layers says so.
 */
export const hangDefaults = { cellMm: 0.4, mostCells: 250, fromMm: 1.5, nearMm: 1, asideMm: 0.8, patchMm2: 2, bridgeMm: printCheckDefaults.bridgeMaxMm, levelDeg: 5, archLines: 12, archLayers: 2.5, outLines: 2.5, judged: 0.5, saidMm2: 8 } as const;

/**
 * The one check before a file is saved (apps/web/src/print/checkRules.ts). `looseMm2`: a foot up to this size came off a real plate because its brim had a gap to it (2026-12-27): 52 of the 59 feet
 * there had 1 to 10.4 mm2, and on a plate that came out the smallest had 19. `slimLeg`: a piece that starts on support alone and is so many times as high as it is wide may be knocked over; as
 * `positionDefaults.slimTimes`, A CAREFUL GUESS, NOT PROVEN BY A PRINT. `growsMm`: from here on it is said how tall a piece grows by itself (one of 5 mm broke off in a real print, 2026-12-31).
 */
export const checkDefaults = { looseMm2: 12, slimLeg: 5, growsMm: 2 } as const;

/**
 * Whether a part holds on the plate while it is printed (W-65, packages/bambu3mf/src/hold.ts): its height against the narrow width of what it stands on, through the middle of its weight.
 * FROM ONE REAL PRINT (2026-12, A1, textured PEI, PLA Basic): two thin leaning parts 20 mm tall that meet only at the top came off the plate without a brim: 3.0 by this rule.
 * The rest are CAREFUL GUESSES round it, NOT PROVEN BY A PRINT:
 * - `lever.footFrom`: just below what came off. `lever.brimFrom`: a block of 10 × 12 × 20 mm has 2 and is left alone.
 * - `lever.share`: a sliver with less than this share of the part does not take it along.
 * - `lowMm`: the nozzle pulls with little leverage on a part as low as this, so a brim is enough.
 * - `foot.joinShare`: a fluted column on its side was touched by its foot nowhere (2026-12-31, seen in the sliced file).
 * - `foot.tall`: one and a half times `standDefaults.sizes.knockN` and the grip of PLA. `mostMm`: so wide that 40 mm2 are enough for 72 mm; with the usual foot they are for 37 mm. NO SUCH FOOT WAS PRINTED.
 * - `foot`: two layers, about eight times as stiff as a brim of one, and still easy to cut off; under supports of our own 1.2 mm thick, as in the file that answers the failed print.
 */
export const holdDefaults = {
  lever: { brimFrom: 2.5, footFrom: 2.9, cellMm: 0.5, stepMm: 1, mostCells: 200, leastMm: 0.5, share: 0.1 }, lowMm: 8, atMm: 0.1, cellMm: 0.3, brimMm: 6,
  /** With less than this share of the ring printed next to the part, the brim is said to be missing. */
  ringShare: 0.7,
  ring: { fromMm: 0.5, lookMm: 2.5 },
  foot: { thickMm: 0.4, outMm: 5, intoMm: 0.6, barMm: 3, joinMm: 40, clearMm: 0.4, joinShare: 0.5, tall: { mostMm: 7, pushN: positionDefaults.knockTimes * standDefaults.sizes.knockN, gripMPa: standDefaults.filaments.PLA.gripMPa } },
} as const;

/**
 * A part rests on its flat cut face and not on a corner of the seam that is a little lower (packages/bambu3mf/src/restFlat.ts). `mostMm`: two layers of 0.2 mm; two real parts of one figure had 0.15 and 0.32.
 * `withinMm`, `share`: there 86 and 92 % of what looks down lay within 0.1 mm, of a ball it is a quarter. SLICED IN BAMBU STUDIO, NOT PROVEN BY A PRINT.
 */
export const restFlatDefaults = { mostMm: 0.4, levelDeg: 15, withinMm: 0.12, leastMm2: 30, share: 0.7, hiddenShare: 0.8, drawnMm: 0.08, keeps: 0.01 } as const;

/**
 * A brim by itself for a part with a small foot (packages/bambu3mf/src/smallBrim.ts), after small parts came off a real plate because the brim did not touch them (2026-12-27).
 * `gripMPa`, `knockN`: those of `standDefaults` for PLA. `slide`: a flat part goes without from 102 mm² on, about the 100 mm² that were the limit before. `tip`: twice what is asked
 * there, as they did come off: a cube goes without from 13 mm on. The brim is `leastMm` to `mostMm` wide, as narrow as will do. `hangDeg`: skin nearer to flat than this
 * looks down and may need support; the slicer itself counts from 30. ALL CAREFUL GUESSES, NOT PROVEN BY A PRINT.
 */
export const smallBrimDefaults = { gripMPa: standDefaults.filaments.PLA.gripMPa, knockN: standDefaults.sizes.knockN, slide: 8, tip: 4, leastMm: 2, mostMm: 6, seenShare: 0.1, hangDeg: 45 } as const;

/**
 * A brim only where a foot is small (packages/bambu3mf/src/brimByFoot.ts). Owner, 2026-12-31: none on a figure whose base is flat and wide, as it has to be cut off afterwards.
 * The brim of Bambu Studio is laid by round patches, `stepMm` apart or `share` of its width, reaching `underMm` under the edge of the foot: with 0.2 its innermost line lay 0.5 mm away from a small foot, with 0.9 at 0.2 mm as that of a ring does. `flatOf`: of these materials a part that
 * stands wide gets "no brim" in the file, where Bambu Studio decided before; others curl up more, so there it still does. SLICED, NOT PROVEN BY A PRINT.
 */
export const brimByFootDefaults = { stepMm: 1, share: 0.25, underMm: 0.9, atMm: 0.1, cellMm: 0.2, mostCells: 1000, flatOf: ['PLA'] as readonly string[] } as const;

/** Colours that make tiny loops in nearly every layer (packages/bambu3mf/src/tinyColour.ts). One real print, 2026-12-26: stripes 2 mm wide had holes and blobs, in spite of a purge piece. 3 mm is a careful guess above that. Not said of parts up to `partMm`. */
export const tinyColourDefaults = { partMm: 10, runMm: 3, leastMm: 2, share: 0.5, stepMm: 0.5 } as const;
/** A part no longer than this as it is printed, and colours that make tiny loops, are never printed by a second nozzle that a roll outside feeds: small parts from it came out badly on a real print (owner, 2026-12-27, who calls 10 to 15 mm small). */
export const secondNozzleDefaults = { smallPartMm: 15 } as const;
/**
 * Plates printed one colour after another, all parts of a colour as one object (packages/bambu3mf/src/byColour.ts, owner, 2026-12-28). `gapMm`: between two parts of a colour, as on the
 * plates made by hand that day. `brimMm`: the brim of a part that is tall on little; one with a small foot has its own rule, `smallBrimDefaults`. `clearMm`: so far a brim stays away from a part of its color that gets none. The other numbers only say how hard the program looks for room.
 */
export const byColourDefaults = { gapMm: 6, clearMm: 1, stepDeg: 5, fineDeg: 0.5, widths: 24, keep: 24, exact: 12, brimMm: 4 } as const;
/**
 * How far the slicer's own brim and support go beyond a part (packages/bambu3mf/src/sliceReach.ts), from parts sliced with Bambu Studio 02.09.02.65 on 2027-01-01, not from prints. `brim`: the rule of
 * an automatic brim; `easy` is its constant, `cutMm` where the foot is cut. Measured: 5.6 mm round a post of 6 x 6 mm, 17.5 round a plate of 40 x 3 x 60. `normalMm`: most measured 4.7.
 * `tree`: at least `leastMm`, as its first layer is a wide foot (9.4 mm round crumbs of a figure 6 mm high), else so much and this share of the height of what it holds; most measured 28.2 at 147 mm, and 15.6 at 60 where it leans round a wide foot.
 * `heightMm`: room kept under the rod and the lid of the printer.
 */
export const sliceReachDefaults = { brim: { easy: 1920, leastMm: 5, mostMm: 18, gapMm: 0.1, cutMm: 0.1, stepDeg: 5, /** Where no speed is known, mm/s. */ fastest: 300, /** How much wider by the material. */ sticks: { PETG: 2, PCTG: 2 } as Readonly<Record<string, number>> }, normalMm: 5, tree: { leastMm: 10, mm: 1.5, share: 0.24 }, overPlateMm: 0.05, heightMm: 0.1 } as const;
/** Ways to arrange parts on plates (packages/bambu3mf/src/arrange.ts). `smallMm` as `secondNozzleDefaults.smallPartMm`: such parts look better from a fine nozzle. Lead choices. */
/** All plates beside each other (W-83 e). `least`: at least this share of a plate is seen in each picture, so that small parts are not larger than they need to be; `rimMm`: round the outermost part; `picturePx`: how fine each is drawn. */
export const allPlatesDefaults = { least: 0.4, rimMm: 6, picturePx: 480 } as const;
export const arrangeDefaults = { heightsMm: [12, 30], smallMm: secondNozzleDefaults.smallPartMm } as const;
/** Parts as small as that by themselves, for a fine nozzle, as the owner prints eyes (2026-12-27). */
export const tinyFileDefaults = { nozzleMm: 0.2 } as const;

/**
 * Several files on shared plates (apps/web/src/print/sheet.ts). A part keeps its painting when it has at most `colours`; one with more, such as a photo on a model, prints in the colour
 * it has most of. Volumes of an object of a 3MF that are nearer than `touchMm` belong together. The rest are limits, for files that others made. Lead choices.
 */
export const sheetDefaults = { colours: 8, touchMm: 0.05, noColour: '#CCCCCC', mostParts: 300, mostTriangles: 6e6, mostCopies: 50 } as const;
/**
 * Support painted on a part (apps/web/src/export/supportPaint.ts). `leastMm`: how fine the edge of a painted place is. `brushMm`: how wide the brush is at first, `rangeMm` its slider.
 * `apartShare`: places of a stroke, in half widths of the brush. `undo`: steps back. `hangDeg`: what hangs over more gets support
 * by itself, as in the profiles of Bambu Studio. `tints`: support comes, and none may, 0 to 1; `hangs`, `rest`: the part itself, 0 to 255. Lead choices.
 */
export const supportPaintDefaults = { leastMm: 0.6, brushMm: 8, rangeMm: [2, 40], stepMm: 1, apartShare: 0.4, undo: 30, hangDeg: 30, onPlateMm: 0.05, areaBendDeg: 20, areaTurnDeg: 45, tints: { here: [0.05, 0.6, 0.3], none: [0.88, 0.14, 0.14] }, hangs: [245, 170, 50], rest: [205, 209, 216] } as const;
/** The same on a part of a split figure: `seen` is the colour of what hangs and still shows when the parts are together, and `leastMm2` the green there that is worth a warning. `keepChars`: the most that this browser keeps of what was painted, of all models. */
export const splitPaintDefaults = { seen: [235, 125, 60], leastMm2: 2, keepChars: 1_500_000 } as const;
/** Parts of a figure over two printers (packages/bambu3mf/src/share.ts, where each is explained). Loading a colour counts as five minutes. Lead choices. */
export const shareDefaults = { loadSeconds: 300, sumShare: 0.1, exact: 12 } as const;

/**
 * Layers that follow the shape of a part (packages/bambu3mf/src/shapeLayers.ts). `thin`, `thick`: in nozzle widths, within what the printer allows. `stepMm`: how wide a step may look
 * across a slope; the thickness is that divided by how flat the face lies, `leastNz` at the steepest. `share`: the gentlest faces of a slab that count, of its area. `flatNz`: flatter is one
 * layer anyway. `changeMm`: from one slab of `slabMm` to the next at most. Sizes of one file made by hand that sliced well; how it looks has not been seen on a print.
 */
export const shapeLayerDefaults = { slabMm: 0.2, thin: 0.2, thick: 0.5, stepMm: 0.075, share: 0.12, leastNz: 0.3, flatNz: 0.995, changeMm: 0.01, passes: 1, around: 3 } as const;
/**
 * From finer to faster (`follow_fine`, 0 to 100): at `usual` the sizes above, towards each end these. The thickest layer of the fast end is what a 0.4 mm nozzle may print, 0.28 mm.
 * Lead choices; how the ends look has not been seen on a print.
 */
export const shapeLayerEnds = { usual: 50, step: 10, fine: { thin: 0.2, thick: 0.35, stepMm: 0.045 }, fast: { thin: 0.3, thick: 0.7, stepMm: 0.15 } } as const;
/**
 * Layers chosen by themselves for each part (`follow_layers` 2): the seen steps about as low as with even 0.08 mm layers, in fewer layers where walls are steep or nothing shows. `stepMm` is so low, and
 * `share` so small, that on six real parts hardly more of the seen skin had steps over 0.08 mm than with those (worked out, 2026-12-29). How it looks has not been seen on a print.
 */
export const shapeLayerAuto = { ...shapeLayerDefaults, stepMm: 0.06, share: 0.03, leastNz: 0.2 } as const;
/**
 * Edges that must fit and lie on the plate (`free_edge`, packages/bambu3mf/src/firstLayer.ts). They are set back by the sizes of the Splitter (`splitterDefaults.jointRoom.firstLayer`). A first layer comes out
 * up to about `wideMm` wider than drawn: from what others have measured, not from prints of ours.
 */
export const fitEdgeDefaults = { atMm: 0.1, aboveMm: 0.8, wideMm: 0.2, leastMm: 3, lineMm: 0.42, cellMm: 0.1, steps: 4 } as const;
/** Parts of one object with layers of their own: so near above the end of one the others go on by themselves, and ends closer to each other than this count as one, mm. */
export const layerEndDefaults = { justAboveMm: 0.001 } as const;
/** Places of a part in colors of their own: a point counts by what lies this deep under the surface, so that a level top belongs to what is below it, mm. */
export const placeColourDefaults = { underMm: 0.02 } as const;
/**
 * Fine layers from a height up (`fine_from`, brief of 2026-12-29): a figure gets them from its neck up, as with thin layers a face may lean out further before it needs support. `thin`: of the nozzle, so
 * 0.08 mm with one of 0.4. `reach`: how far a line may lie beside the one below, of the nozzle: half its width. So at 0.2 mm all that is flatter than 44° hangs, at 0.12 mm 30°, at 0.08 mm 21°. Where it
 * starts by itself: `belowMm` under the lowest place in the upper part of the figure (`upper`) of which `leastMm2` in 1 mm of height no longer hang then. WORKED OUT, NOT PROVEN BY A PRINT.
 */
export const fineFromDefaults = { thin: 0.2, reach: 0.525, belowMm: 2, upper: 0.45, leastMm2: 3, stepMm: 0.5, leastMm: 1 } as const;

/**
 * A figure tilted back or forward, so that less of it hangs, above all its chin (`tiltFoot.ts`, `tilted.ts`). Offered, never done by itself.
 * - `stepDeg`, `mostDeg`: what is tried. `gainMm2` and `gainShare`: less must hang by so much, and by this share of what hangs now, at its face or on the whole figure.
 * - `face`: its front above `from` of its height, so far to each side of the middle, as a share of the height. What hangs there counts `counts` times more on top. All together may hang more by no more than `rise` of
 *   what the face gains: tilted back, the hair behind hangs instead. Found on six real figures, where this picks the way that a look at every face by hand had picked, on all where a tilt is of use.
 * - `sole`: the face it stands on when it is upright: flat to `flatMm`, at least `leastMm2`; parts of it up to `deepMm` higher that look the same way belong to it, such as a hollow under a dress.
 * - `foot`: the body below that face, in the filament of the figure. So wide round the middle of the weight that the height reached is `lever` times its narrow width at most (from 2.5 a part asks for a brim,
 *   at 3.0 one came off the plate). Out from under the face it is a sheet of `sheetMm`, which gets thicker inwards by `rise` for each mm up to `mostMm` and stays `clearMm` below what is seen. It never reaches
 *   further out than `reachMm`, and `ringMm` on every side, so that all of it hangs together past the edge that is on the plate.
 * WORKED OUT, NOT PROVEN BY A PRINT.
 */
export const tiltDefaults = {
  stepDeg: 5, mostDeg: 30, gainMm2: 8, gainShare: 0.35, face: { from: 0.55, upper: 0.45, side: 0.12, counts: 2, rise: 0.5 },
  sole: { flatMm: 0.3, leastMm2: 60, leastDeg: 2, mostDeg: 40, deepMm: 9, leastDown: 0.5, alike: 0.995 },
  foot: { lever: 2.4, cellMm: 0.6, sheetMm: 0.6, rise: 0.4, mostMm: 3, clearMm: 0.6, leastMm: 0.4, ringMm: 4, reachMm: 15, spare: 1.03, again: 1.1, tries: 5 },
} as const;

/**
 * A filling that is denser where a part is weak (`densePlaces.ts`), %: `base` nearly everywhere, `dense` in pegs, thin necks and under flat tops. 15 % is what Bambu Studio's profiles
 * have. Lead choices: how much stronger a part gets has not been measured.
 */
export const fillPlaceDefaults = {
  levels: { light: { base: 10, dense: 25 }, normal: { base: 15, dense: 40 }, strong: { base: 25, dense: 70 } },
  find: { cellMm: 1, mostCells: 96, thinMm2: 80, longMm: 3, rootMm: 2, flatNz: 0.97, topMm2: 60, leastMm: 4, topMm: 3, shellMm: 1, most: 12, inOther: 0.8 },
  /** A place of one's own: how full at first, its steps, and the least height, mm. */
  own: { percent: 50, stepMm: 0.5, leastMm: 1 },
} as const;

/**
 * Weak places of a part with more care (`care_places`, packages/bambu3mf/src/carePlaces.ts). NOT PROVEN BY A PRINT, but for the one number below:
 * - `thin`: the same places as for a denser filling. Two walls more make 5 mm nearly solid.
 * - `slim.times`: of one day's prints every part that came out without help was at most 4.5 times as high as what it stood on is wide, the three that failed 6.7 to 36 times.
 * - `slower`: of the speeds of walls and filling, down to `leastMmS`; the slicer slows small layers further by itself, so that they cool.
 */
export const careDefaults = {
  thin: { ...fillPlaceDefaults.find, topMm2: Infinity },
  walls: { more: 2, most: 6, full: 75 },
  slim: { times: 4.5, leastMm: 1, stepMm: 1, cellMm: 0.4, mostCells: 160 },
  slower: 0.6,
  leastMmS: 30,
} as const;

/**
 * Support whose top layers are in another material than the part (owner's question, 2026-12-27). Not yet proven by a print.
 * - `pairs`: materials that hardly stick to each other. Nothing else is offered.
 * - `settings`: no gap, closed lines, 3 layers, laid crosswise in turn, on the layers of the part itself; the rest of the support and the first layer stay in the filament of the part.
 * - `sameLeastMm`: with the same material no gap may be smaller, else the support is welded on: the least that the slider offers, with a 0.2 mm nozzle; `sameUsualMm` is taken where the profile has none.
 */
export const touchFilamentDefaults = {
  pairs: [['PLA', 'PETG']],
  /**
   * Made to come off, the first choice first: what may lie against which material. 'PLA-S' is support material for PLA (Bambu Support for PLA), PLA itself by its type. Offered only where each filament has a
   * nozzle of its own (brief 70, point 7): a rest of it in a nozzle that prints the part makes the part weak. NOT TESTED in print.
   */
  letsGo: { 'PLA-S': ['PLA'], PVA: ['PLA'] },
  settings: {
    support_filament: '0', support_interface_not_for_body: '1', support_top_z_distance: '0', support_interface_spacing: '0', support_interface_top_layers: '3',
    support_interface_pattern: 'rectilinear_interlaced', independent_support_layer_height: '0',
  },
  sameLeastMm: 0.04, sameUsualMm: '0.2',
} as const;

/**
 * Hidden faces of a figure's parts in a colour that shows at their own height (packages/bambu3mf/src/hiddenColour.ts). `keepMm`: so much of its own colour
 * is left under a lighter skin, three walls of a 0.4 mm nozzle: a careful guess (owner's project, 2026-12-27). NOT TESTED in print; what it saves was sliced.
 */
export const hiddenColourDefaults = { keepMm: 1.2, bandMm: 0.2, leastMm: 1, stepMm: 0.6, mostCells: 16_000_000, flatNz: 0.5 } as const;

/**
 * Cradles of our own under the hidden faces of a part that leans or hangs (W-65, packages/bambu3mf/src/cradle.ts): solid from the plate up to just below them, with thin
 * necks that hold the part. Sizes of the file that answers a real print whose thin parts came loose from cradles without a wide foot; that file has not been printed.
 * NOT YET PROVEN BY A PRINT.
 * - `clearMm`: from every face that shows, in space. `besideMm`: and seen from above, from skin that hangs as low.
 * - `neck`: 1 mm wide, snaps off; `everyMm` apart, at least three with the weight between them, else the part is not lifted.
 * - `liftMm`: a part that would hold badly by itself stands on the cradle alone, so that one joined foot of `footMm` carries all of it. Only with necks rooted in the part (`intoMm` above 0): with
 *   necks that only touch it stands on the plate, as its first layers would else lie on a few loose dots.
 * - `taper`: a tall thin post gets wider towards the plate, 1 mm for each `perMm` of height, at most `mostMm`.
 * - `buttress`: where a cradle would have to stand on skin that shows, it leans in from the plate beside the part, at most `leanDeg` from upright.
 * - `seen`: posts that touch a face that shows, only for a part that would tip over without them. They stay `offMm` below it (a short way across, so that the piece in the air does
 *   not sag), keep `borderMm` from where two colours meet, and there are at most `most`.
 * - `rimMm`: what reaches this far past the edge of a cradle counts as held: some three lines, each laid half on the one before.
 * - `flat`: none for a piece up to `wideMm` wide with a flat side, of `share` of its outline or more, that it can lie on. One real print, 2026-12-26: support under pieces 9 mm wide was very hard to take off. Without a flat side that is said beside the choice.
 * - `smallMm`: a part no wider than this between its longest and its shortest side is not offered support of ours at all: on two printed arms that size the necks tore the skin (owner, 2026-12-28).
 * - `leftMm2`: more overhang than this without a cradle, hidden or (flatter than `showDeg`) showing, and the slicer supports the rest, kept away from what the cradle holds.
 *   What was painted green counts already from `greenShare` of it on, so that a small green spot gets its support.
 */
export const cradleDefaults = {
  flat: { wideMm: 10, share: 0.3, offMm: 0.1 }, smallMm: 15,
  redMm: 1, cellMm: 0.25, gapMm: 0.2, clearMm: 0.35, besideMm: 0.5, edgeMm: 0.3, hangDeg: 45, steepNz: 0.35, leastMm: 0.7, leastMm2: 0.4, worthMm2: 6, leftMm2: 8, greenShare: 0.25, showDeg: 30, rimMm: 1.2,
  neck: { mm: 0.8, flatNz: 0.6, everyMm: 5, most: 6, intoMm: 0, belowMm: 0.4, least: 3 },
  liftMm: 2, footMm: 1.2,
  /** Beside what shows lower down by less than this it does not reach up; it is at least so high above the plate, and its body at least so tall. */
  lowerMm: 0.8, leastHighMm: 0.2, leastBodyMm: 0.8,
  /** A face starts to need holding so high above the plate; the room round a post is not measured on the last `postEndMm`, where it is to be close. */
  fromMm: 0.5, postEndMm: 1.5,
  /** Posts under what shows: `leastUpMm` above the plate, where the face rises by no more than `slope` over the width of the post, and with nothing beside them up to `freeBelowMm` under it. */
  seen: { offMm: 0.25, postMm: 3, borderMm: 2, flatNz: 0.7, most: 4, apartMm: 5, leastUpMm: 2, slope: 0.6, freeBelowMm: 1.5 },
  taper: { fromMm: 6, perMm: 7, mostMm: 1 },
  /** A buttress is `halfMm` wide to each side as far as `evenMm` from its tip and grows wider from there; its top starts `overMm` above the point it holds, and skin more than `splitMm` under that point is what it leans over. */
  buttress: { reachMm: 40, evenMm: 3, overMm: 0.6, splitMm: 0.4, halfMm: 1, widerPerMm: 0.16, tipMm: 1.2, steep: 1.9, leanDeg: 45, leastTouchMm2: 0.5, leastFootMm2: 10, ways: 16, most: 6 },
} as const;

/**
 * The support that is to let go by itself (packages/bambu3mf/src/fan.ts). STARTING VALUES. PRINTED ONCE (2026-12-31, the second support test, see `belowDefaults`):
 * ribs 2.7 mm apart came off 1 and 3 of 5 and left the underside at 1 and 3 (the flat sample was not printed well). The closed lid did far better, so these
 * ribs are no longer made by themselves. None of the values below was changed after that print:
 * - `gapMm` is one layer of 0.2 mm; guides give one layer for PLA. Ribs are one line of a 0.4 mm nozzle wide, 3 mm apart, which PLA bridges.
 * - From 35 degrees off flat on, each layer rests on enough of the one below (the slicer's own limit for figures is 30).
 * - WEAK ON PURPOSE (owner, 2026-12-28: "harder than the parts themselves"): every wall is ONE line, no filling; what keeps it up is that two walls cross. Only the foot gets wider with the height.
 * - `tallMm`: how high a crossed line is taken to stand. No source; a print has to say.
 * - `redMm`: nothing stands below what was painted against support, nor nearer to it than this seen from above: half a line, and the steps in which places are asked for. Lead choice.
 * - A point is 1.1 mm long, the shortest single line that Bambu Studio keeps, and one line wide, and ENDS AT THE FACE. The necks that were hard to take off were 1 mm, rooted 0.25 mm deep, up to 16 of them.
 */
export const fanDefaults = {
  gapMm: 0.2, besideMm: 0.4, redMm: 1, cellMm: 0.25, hangDeg: 35, fromMm: 0.8, leastMm2: 1.5, ribMm: 0.42, stemMm: 0.42, everyMm: 3, leastLongMm: 1.1, postMm: 1.25, windowMm: 4.5, topMm: 0.8, barMm: 1.2, reachMm: 15, halfMm: 1.5, widerPerMm: 0.1, crossShare: 0.75,
  foot: { overMm: 0.63, share: 0.04, highMm: 0.2 }, tab: { nearMm: 12, longMm: 5, highMm: 6, thickMm: 0.42, offMm: 2, farMm: 30, asideMm: 12, barMm: 0.84, barHighMm: 0.8 }, point: { longMm: 1.1, apartMm: 8, slope: 0.3 }, eachMm3: 30, leastHeld: 0.85, points: 3, tallMm: 45,
  /** From sliced shapes (tools/bambu/fan-check.ts, A1): thin walls go slowly, the slicer's tree support faster. On seven shapes with 50 to 730 mm² that hang it took
   * at least `mm3` and so much for each mm²: counted with that least, so that the ribs are not used where they take more. `printed`: a single line comes out with about 1.17 of the plastic that is drawn. The tree support took 79 to 521 mm² of the plate. */
  cost: { printed: 1.17, minPerCm3: 13, tree: { mm3: 38, perMm2: 1.5, minPerCm3: 5.5, footMm2: 75 } },
} as const;

/**
 * The test of supports that let go (packages/mesh/src/letGoPiece.ts). STARTING VALUES: the test is there to find out.
 * - Printed once so far: one print, one owner's rating, Matte PLA on the A1 (2026-12-29), the four flat samples only. The closed ironed lid with one empty layer (9) left the cleanest
 *   underside, even lines with small dots, and was a little harder to take off, but not bad. Three ribs with slow thick lines (6) came second, even lines with a pale mark over each rib.
 *   Nothing below sagged and left open gaps, with slow thick lines (7) and with the usual ones (8) alike. One print is too little to change a value here.
 * - The second, larger test (24 samples, strands too) is printed and rated: see `belowDefaults`. Its lid was printed with `lid` below.
 * - `highMm`: 0.2 and 32 layers of 0.12 mm, so that what is `gapMm` lower ends exactly one layer below. `layerMm` is that of fine parts such as hair.
 * - `slow`: more plastic in slower lines over a gap, after two films in which 1.5 at 10 mm/s was the smoothest; Bambu Studio's own X2D profiles have the 1.5 too.
 * - Teeth 0.6 mm thick: in matte PLA sticks of 0.25 to 0.3 mm snapped while they printed. They end at the face, as the slicer cuts a hole in the lines of the part where they go in. Ribs 5 mm apart: bridges of 5 to 10 mm need no tuning by the guides.
 * - The wall is a little thicker than one line of 0.42 mm: Bambu Studio leaves out what is not wider than a line when it looks for parts over nothing, and then warns of all that stands on such a wall.
 */
export const letGoDefaults = {
  layerMm: 0.12, highMm: 4.04, digit: { wideMm: 3, tallMm: 4.6, lineMm: 0.9, deepMm: 0.36, apartMm: 1 },
  strands: { count: 3, radiusMm: 1.75, overlapMm: 0.57, longMm: 23, legMm: 5, thickMm: 2.6 }, flat: { spanMm: 20, wideMm: 8, legMm: 3, thickMm: 1.2, everyMm: 5, tieMm: 1.6, lidAwayMm: 0.4 },
  wall: { thickMm: 0.48, gapMm: 0.16, sideMm: 0.25, footMm: 2.2, footHighMm: 0.2, awayMm: 2.6, waves: 2, stepsPerWave: 48, footSteps: 6, teeth: 4, toothLongMm: 1.4, toothThickMm: 0.9 },
  slow: { bridge_flow: '1.5', bridge_speed: '10' }, lid: { wall_loops: '1', sparse_infill_density: '10%', top_shell_layers: '3', bottom_shell_layers: '1', ironing_type: 'top' },
} as const;

/**
 * Support of our own below a part (packages/bambu3mf/src/below.ts, lidSupport.ts, belowRead.ts, belowStand.ts).
 * PRINTED ONCE AND RATED (2026-12-31): the second support test, 24 samples, one print on an A1 with 0.12 mm layers in PLA (matte or basic was not
 * noted), one owner's rating from 1 to 5, 5 best. How easily it came off / how clean the underside was:
 *   the closed lid, ironed, one empty layer      flat 5 / 5, round one way 4 / 4, ball 5 / 5, strands of hair 3 / 4     mean 4.3 / 4.5
 *   a thin lid on thin walls                     flat 3 / 4, round one way 4 / 4, ball 5 / 3, strands of hair 2 / 4     mean 3.5 / 3.8
 *   a wavy wall, nothing joined                  round one way 4 / 2, ball 5 / 2, strands of hair 5 / 3                 mean 4.7 / 2.3
 *   a wavy wall with four teeth                  round one way 2 / 1, ball 3 / 2, strands of hair 3 / 2                 mean 2.7 / 1.7
 *   ribs 2.7 mm apart                            flat 1 / 1 (not printed well), round one way 3 / 3                     mean 2 / 2
 *   the lid NOT ironed 1 / 5; the lid with two empty layers 2 / 2 flat (not printed well), 5 / 3 round one way; with a grip 2 / 5; in three strips 2 / 4
 *   the slicer's tree 2 / 4 and its normal support 4 / 4, round one way; strands rising at 45 degrees with nothing below: 5
 *   One sample of each on one printer: a difference of one point means little.
 * - `kind`: 'lid'. What the print says, in this order: lie so that nothing is needed; then the closed lid; the thin lid on walls only where the closed
 *   one costs much more; walls with nothing joined only below faces that nobody sees later; never teeth on a face that shows, never ribs.
 *   The Print page makes the closed lid by itself. The other kinds are not made by it yet.
 *   WHAT THE CLOSED LID COSTS, sliced on real parts and not printed (0.12 mm layers): below three hair parts of 23, 43 and 66 minutes it added 15, 30
 *   and 129 minutes and 1.3, 3.2 and 11 g; below five whole figures of about two to four hours, standing tilted, 135 to 338 minutes and 17 to 46 g.
 *   The time is the line round the lid: one lid added 20, 30 and 42 minutes at 0.2, 0.12 and 0.08 mm layers. What fills it hardly counts (filled
 *   solid 8 minutes more than a tenth filled; a thinner closed top 3 minutes less). So the thin lid on walls is for a lid that is tall or has a long
 *   outline.
 * - `legs`: THE THIN LID ON THIN WALLS, built by Print since 2026-12-31 (lidSupport.ts): a lid `thickMm` thick on long walls `wallMm` wide every
 *   `pitchMm`, with short walls across them every `crossMm`, set like the joints of bricks. Its underside never steps down going away from a wall,
 *   so no layer of it begins in the air; below a steep skin every layer of it is `wideMm` wide; lower than `solidMm` it stays a block; a piece of
 *   wall smaller than `standMm2` carries nothing (in a slice one such stub was left out, and 2 mm² of lid began in the air above it).
 *   Print takes it by itself only where the closed lid would add more than `fromMin` minutes or stands higher than `fromHighMm`, AND where it is
 *   `gainMin` minutes quicker by the estimate: it was rated lower (3.5 / 3.8 against 4.3 / 4.5).
 *   SLICED, NOT PRINTED, three hair parts at 0.12 mm on one printer, minutes added by the closed lid / by this one: 16 / 12, 28 / 35, 125 / 85; grams
 *   1.4 / 0.9, 3.1 / 3.4, 10.9 / 7.3. It is quicker below a narrow tall lid and slower below a wide flat one, where its walls are more line than the
 *   outline of the block. Tried and not kept: walls every 4 mm both ways (12, 40, 98 minutes), and walls 6 and 8 mm apart both ways (84 and 78 minutes
 *   on the tallest, but 4 and 1 pieces of the lid then began in the air).
 * - `saidFromMm2`: less than this hanging over the part itself, with nothing below, is not said in the row: the same bar as `cradleDefaults.leftMm2`.
 * - `offerFromMin`: nothing that adds more than two hours is made unless it was asked for. Below five whole figures the closed lid added 135 to
 *   338 minutes: Print says so with the time, and leaves it off.
 * - `cost.legs`: the same sums for the thin lid on walls, fitted on those three hair parts: minutes within 11 %, grams within 9 %.
 * - `lid.print`: as the rated samples were printed: one line round it, a tenth filled, three closed layers on top, THE TOP IRONED (the same lid not
 *   ironed was very hard to take off). Only the lid has these settings, never the part. Bambu Studio closes more than that below the top all the same:
 *   the profile's least thickness of a top (1 mm) counts, not the three layers (sliced: a lid asked for with two closed layers came out the same).
 * - ONE EMPTY LAYER of the height that is printed: two empty layers spoiled the flat underside. It is counted in layers as they are printed: the lid
 *   ends where a layer ends, one whole layer below the lowest layer in which the part prints anything near (lidSupport.ts). Counted from the smooth skin
 *   at the middle of each cell, the app's lid was joined to three real hair parts on 0.6 to 8.5 mm² (sliced); counted this way, on none.
 * - `sideMm`: 0.25 mm of free room sideways, and half a line (`lineMm`) more for the closed lid, since a thin tip is printed as wide as a line.
 *   With room upward alone the steps of support and part came within 0.14 mm of each other below a skin that rose at about 20 degrees (sliced layers).
 *   On one hair part a reach of 0.25, 0.475 and 0.6 mm all gave no joined place; one empty layer on 33, 30 and 20 % of the lid, the rest two or more.
 * - `firstMm`: the first layer, where the profile does not say it.
 * - `hangDeg`, `fromMm`: a face within 35 degrees of flat gets a lid (`fanDefaults` has the same; strands at 45 degrees printed well with nothing).
 * - `tipMm`: where the part begins in the air and is joined to nothing lower for two layers it gets a lid too, however steep: in the slices of two figures such points began beside the lid, over nothing. It reaches `tipRoundMm` round them: one alone came to 2.3 mm2 before and was dropped as too small (`smallMm2`). `lid.leastMm`: two layers of 0.2 mm; with 0.45 points that begin 0.6 to 0.7 mm up had nothing below them. Of 25 such points on twelve parts 19 had support before, now 24. NOT PRINTED.
 * - `shortestMm`, `tooth`: Bambu Studio left out a single line shorter than about 0.8 mm; teeth one line wide and 1.4 mm long were printed below a flat
 *   skin, but one of four below a round one; two lines wide (0.9 mm) from the foot up, all were (sliced layers).
 * - `lid`: no source for its sizes. A lid narrower than three lines, or a needle of a few cells, would be left out or fall.
 * - `topMm`: the least thickness of its closed top, mm, which the slicer takes where it is more than the three layers of `print`. Null: that of the print itself, mostly 1 mm (9 layers of
 *   0.12 mm), written out at the support, so that it is decided here. 0 would be the three layers alone. Waits for the ratings of "Support test 5", which prints both.
 * - `cost`: what a lid takes, to say it before the file is sliced. Fitted to ten sliced lids (three hair parts, five whole figures, one lid at three
 *   layer heights; X2D and H3C profiles, PLA): a line 0.48 mm wide round it, 0.7 mm closed below its top, a tenth of it filled: within 5 % of the
 *   sliced grams. A minute for each metre of that line and 0.3 minutes for each cm² it stands on: within about a third of the sliced minutes.
 * - `read`: how the sliced layers are looked at: on a grid of 0.1 mm, a line lies on what is printed within 0.4 mm below it.
 * - `stand`: every piece of a support has to stand by itself (belowStand.ts), by the bar of `holdDefaults.lever.brimFrom`. A tie is two lines wide and
 *   goes to a wall at least 1.5 mm high within 10 mm; a foot is half a millimetre high. No source: chosen on three real parts, where they brought
 *   lone posts of a lid from 14.8 and a long wall from 3.4 down to 2.4 and less. NOT PRINTED: the samples of the test had no ties or feet.
 * - `brim`: the brim of a part that has the smooth support below it is drawn by us (ownBrim.ts), since the slicer's runs round both and ties them
 *   together. `clearMm`: so far from the support; in a slice the nearest line then lay more than 0.75 mm from the middle of the support's wall, where
 *   the slicer's lay at 0.48 to 0.55 mm. `besideMm`: where the support stands beside a small foot (`smallBrim.ts`) it gives way to this much of the brim, four
 *   lines, so that the foot is touched all round; what hangs over that strip has nothing below it. Round a foot that is not small, and with 0
 *   here, the support gives way to nothing and the brim is left out where the support stands, as the slicer leaves its brim out at a support. `lineMm`: the first layer's line. `print`: one bottom layer in rings, as a brim is laid.
 *   NO SOURCE for 0.8 and 2 mm, and NOT PRINTED.
 *   Which brim it is, is decided by how the part stands by its own foot (`brimApart` in figure.ts): one that does not gets the slicer's brim round part and
 *   support as one wide foot, and only one that stands well gets brims apart. `pieceMm`: the brim of a piece of the support that stands alone or is tall
 *   for its foot, the usual width of a brim. `seenMm2`: from so much of a face that shows lying on the plate, the joined brim is drawn by us and keeps
 *   clear of it. NO SOURCE for either, NOT PRINTED. `sameShare`: brims apart may not stand less wide than the slicer's brim round both (`apartFor`);
 *   the standing number is read off squares of half a millimetre, so two numbers this near to each other count as the same.
 */
export const belowDefaults = {
  kind: 'lid' as null | 'lid' | 'legs' | 'teeth' | 'gap', gapMm: 0.16, sideMm: 0.25, lineMm: 0.45, shortestMm: 0.8, tooth: { longMm: 1.4, thickMm: 0.9 },
  cellMm: 0.25, hangDeg: 35, fromMm: 0.8, tipMm: 0.4, tipRoundMm: 1, redMm: 1, leastMm2: 1.5, leastHeld: 0.85, firstMm: 0.2,
  lid: { roundMm: 0.8, thinMm: 1.4, smallMm2: 3, leastMm: 0.35, spikeMm: 1.5, thickMm: 0.6, reachMm: 3, topMm: null as number | null, print: { wall_loops: '1', sparse_infill_density: '10%', top_shell_layers: '3', bottom_shell_layers: '1', ironing_type: 'top' } },
  legs: { thickMm: 1.2, wallMm: 0.5, pitchMm: 4, crossMm: 12, solidMm: 2.5, leastMm: 0.5, wideMm: 1, standMm2: 3, fromMin: 45, fromHighMm: 15, gainMin: 10 },
  offerFromMin: 120, saidFromMm2: cradleDefaults.leftMm2,
  brim: { besideMm: 2 as number, cellMm: 0.25, clearMm: 0.8, lineMm: 0.5, leastMm2: 2, pieceMm: 5, seenMm2: 1, sameShare: 0.03, print: { wall_loops: '1', sparse_infill_density: '100%', top_shell_layers: '0', bottom_shell_layers: '1', bottom_surface_pattern: 'concentric' } },
  cost: { fill: 0.1, skinMm: 0.7, wallMm: 0.48, minPerM: 1, minPerCm2: 0.3, legs: { fill: 0.83, skinMm: 0, wallMm: 0.125, minPerM: 0.61, minPerCm2: 1.4 } },
  read: { cellMm: 0.1, heldMm: 0.4, leastMm2: 0.15, layersBelow: 4 },
  stand: { stepMm: 0.5, leastMm: 0.5, tie: { thickMm: 0.9, reachMm: 10, wallMm: 1.5 }, foot: { halfMm: 1.2, highMm: 0.5, overMm: 0.8 }, passes: 4 },
} as const;

/**
 * One layer of another material on the smooth support, under a flat underside (packages/bambu3mf/src/bedLayer.ts). The owner's rule from own prints
 * (2026-12-31): PETG under PLA lets go cleanly only as a smooth, closed surface, ideally flat, smoothed over before the PLA is laid on it; small caps
 * on tree tips stick and make it worse. NOT PRINTED BY THIS APP: every number is a first value until the test plate comes back.
 * - `fromMm`: a level underside gets a bed from a circle this wide that fits in it in one piece (owner: "above 1cm square it should be fine").
 * - `levelMm`, `stepMm`: level means no more than this between its lowest and highest place, and from one cell of the grid to the next.
 *   NO SOURCE: small against a layer, so that a face that slopes by a degree over 10 mm is not taken.
 * - `widerMm`: it reaches so far beyond the underside, as far as the support below it does (its `roundMm`).
 * - `printers`: only where each filament has a tool of its own, by the id in the catalog (Bambu Lab H3C). Elsewhere a change of filament for one
 *   layer costs a flush each way, and the owner wants no PETG there.
 * - `under`: the material of the bed for the material of the part.
 * - `print`: how the bed is printed: closed, one line round it, its top ironed. `below`: the support under it is not ironed there, so that the bed
 *   has something to hold on to (read from slices: below a bed the top of the support is laid as plain closed lines, not as a top).
 */
export const bedLayerDefaults = {
  fromMm: 10, levelMm: 0.05, stepMm: 0.01, widerMm: 0.8,
  printers: ['N10'] as readonly string[],
  under: { PLA: ['PETG'] } as Readonly<Record<string, readonly string[]>>,
  print: { wall_loops: '1', sparse_infill_density: '100%', ironing_type: 'top' } as Record<string, string>,
} as const;

/**
 * One thin rib against tipping (packages/bambu3mf/src/leanRib.ts), after a video in which it left no marks. STARTING VALUES, NOTHING HERE HAS BEEN PRINTED.
 * - `leanMm`: a part leans where its weight lies so far from the middle of what it stands on. `upTo`: the rib reaches so much of its height.
 * - `apartMm`: in the video and the comments on it about 25 to 30 mm between the touches were enough; the first is at the top.
 */
export const stayDefaults = { leanMm: 1.2, upTo: 0.7, fromShare: 0.35, leastHighMm: 6, steep: 4, finMm: 2, finShare: 0.1, footOverMm: 0.42, footHighMm: 0.2, nubHighMm: 0.4, apartMm: 20, most: 3, tallMm: 60 } as const;

/**
 * Props for a part that would fall over (CX-51, packages/mesh/src/props.ts and standWay.ts, where each number is explained). Starting
 * values, NOTHING HERE HAS BEEN PRINTED:
 * - Fins 1.2 mm thick, the gap (one layer for PLA, two for PETG) and the room beside (0.4 to 0.8 mm) are those collected in
 *   docs/research/SUPPORT_FREE_PRINTING.md, section 2, from guides and forums.
 * - Necks: no source found. One to two lines of a 0.4 mm nozzle, so that the slicer still prints them; smaller on the finished skin, and
 *   for PETG, which holds on harder. Bambu Studio prints them wider than drawn (tools/bambu/prop-check.ts): 0.5 as about 0.7, 0.8 as
 *   about 0.9 mm. The test piece has to find the right one. `neckMPa`: half of the strength between layers that the Prusament data sheets give (PLA 17).
 * - `brimCountsMm`: of a brim 5 mm wide only the inner 2 mm are counted, since one layer bends up; and in the test of Spitaels et al. a cube with a
 *   brim of 8 mm came off sooner than one without. So a brim is something to try, not something to rely on.
 * - The rest are lead defaults, chosen on two real figures. `test`: what the test piece tries.
 */
export const propDefaults = {
  way: { tries: 10, flatDeg: 3, nearMm: 0.15, leastMm2: 4, moreMm3: 600, moreSkinMm2: 40 },
  sizes: { layerMm: 0.2, rootMm: 1.2, intoMm: 0.4, clearMm: 0.5, keepMm: 1, thickMm: 1.2, topMm: 2.4, padMm: 0.6, widthsMm: [8, 10, 13, 17, 22, 30] as readonly number[], leastMm: 2, most: 3, points: 240, neckMPa: 8, brimMm: 5, brimCountsMm: 2 },
  filaments: {
    PLA: { neckMm: 0.8, skinNeckMm: 0.6, gapLayers: 1, sideGapMm: 0.4 },
    PETG: { neckMm: 0.7, skinNeckMm: 0.5, gapLayers: 2, sideGapMm: 0.6 },
  },
  test: { necksMm: [0.5, 0.6, 0.8, 1, 1.2] as readonly number[], gapLayers: [1, 2, 3] as readonly number[] },
} as const;

/**
 * A dome such as a shell printed tilted, with its own support (CX-58, packages/mesh/src/shellWay.ts, where each number is explained; necks, gaps
 * and pads come from `propDefaults`). Lead defaults, chosen on one real shell that was sliced in Bambu Studio: NOTHING HERE HAS BEEN PRINTED.
 * - `tiltDeg`: 45 (owner, 2026-12-23). `flatDeg`: a layer of 0.2 mm then ends 0.43 mm from the next, one line of a 0.4 mm nozzle.
 * - `holdDeg`: a slicer supports what leans over more than 60 degrees; a degree less, as in `layWay`.
 */
export const shellWayDefaults = {
  tiltDeg: 45, ways: 24, flatDeg: 25, leastShare: 0.3, leastMm2: 100, marksShare: 0.1, nearShare: 1.25, tries: 4, openShare: 0.35, mostHigh: 0.75,
  holdDeg: 59, patchMm2: 3, everyMm: 8, skinEveryMm: 5, crestMm: 0.6, crestHighMm: 1, neckEveryMm: 8, anchors: 6,
  ribEveryMm: 16, ribShare: 0.15, ribMm: [3, 10] as readonly [number, number], wallMm: 0.84, legMm: 3, padWideMm: 6, barMm: 5, toeMm: 4,
} as const;

/**
 * A dome that stands on its edge with a brace (CX-58), see `packages/mesh/src/brace.ts`. `roughDeg`, `failDeg`: with layers of 0.2 mm and lines of 0.42 mm a line lies less than
 * a fifth on the one below at 60° from upright, and at 65° no more at all; places so steep hold on by their neighbours only while they are narrow. No value has been printed.
 */
export const braceDefaults = {
  leanDeg: [-25, 20] as readonly [number, number], ways: 24, roughDeg: 60, failDeg: 70, wideMm: 1.2, lowMm: 10, failCosts: 10, hiddenCosts: 0.5, aheadCosts: 10, leftMm2: 10,
  wallMm: 0.84, stripMm: 8, stripUpMm: 12, tipMm: 4,
  steps: [
    { outMm: 24, acrossMm: 30, neckEveryMm: 20 }, { outMm: 30, acrossMm: 38, neckEveryMm: 18 }, { outMm: 38, acrossMm: 48, neckEveryMm: 16 }, { outMm: 48, acrossMm: 60, neckEveryMm: 14 },
  ] as readonly { outMm: number; acrossMm: number; neckEveryMm: number }[],
  acrossHigh: 1.2, barMm: 6, toeMm: 4, gramsShare: 0.35,
  // A made-up shell with two round pins: the best eight ways up all fail over the same pin, the ninth costs 7 % more and holds with 1.7 g.
  tries: 4, nearCost: 1.25,
} as const;

/**
 * What is different when any part leans on a support like that of `shellWayDefaults` (W-65, `holdLeaning` in packages/mesh/src/shellWay.ts). A part smaller than `wholeMm` gets
 * smaller and closer walls, down to `leastShare` of their size: an eye 20 mm wide has room for three necks then. `leftMm2`: specks too small for a wall may stay without one, all together. Lead defaults, chosen on two real figures. NOTHING HERE HAS BEEN PRINTED.
 */
export const leaningDefaults = { wholeMm: 60, leastShare: 0.4, spotMm: 3, lowMm: 4, wallMm: 6, nearMm: 0.03, tipMm2: 1.5, leftMm2: 8, anchors: 8, ribShare: 0.15, ribMm: [3, 12] as readonly [number, number] } as const;

/**
 * The test piece for the places where our own support holds a part (packages/mesh/src/contactPiece.ts). `offMm`: as far as the strip of the brace stays off (`clearMm` of the props).
 * `nearMm`: the shorter way across of the last block. `pressMm`: a quarter of a line; lines are round at the edge, so lines that only touch by their edges may hardly hold. To be found out: NOTHING HERE HAS BEEN PRINTED.
 */
export const contactTestDefaults = { offMm: 0.5, nearMm: 0.25, pressMm: 0.1 } as const;
/**
 * Our own support as an object that only touches its part (packages/mesh/src/looseHold.ts). `aroundMm`: the foot this far around the place where the part stands stays one with it: some
 * seven lines, as a small brim. Measured on real parts: without it Bambu Studio refused 2 of 6 for lines that cross, with it none. Not printed.
 */
export const looseHoldDefaults = { aroundMm: 3 } as const;

/**
 * How the parts should lie: best looking, simple or strong (W-65, packages/mesh/src/goalWay.ts, where each number is explained). Lead defaults,
 * chosen on two real figures by looking at them: NOTHING HERE HAS BEEN PRINTED.
 * - `flatDeg`: as in `shellWayDefaults`.
 * - `supportGrams`: fitted to tree support in Bambu Studio (A1, 0.2 mm Standard, PLA Basic) of eight parts, its round lines counted too: 14.7, 8.6, 1.0, 0.9, 0.7, 0.7, 0.2 and 0.1 g where this gives 14.1, 8.3, 1.1, 1.0, 0.6, 1.2, 0.2 and 0.2.
 * - `domeMm2`: what a dome has to gain by a support of our own, in skin that shows: a shell does, an eye does not.
 * - `leanShare`, `leanMm2`: a lean has to take at least 1.5 cm2 (about a thumbnail) and two fifths off what spoils the look. Less than that is hard to see beside the rest,
 *   and a support has to be broken off for it.
 * - `roughDeg`: with layers of 0.2 mm and lines of 0.42 mm half of a line lies on nothing from there on (from 59 degrees on a slicer puts support there).
 * - `acrossShare`: Prusament data sheets give PLA about half the strength between layers that it has along them.
 */
export const goalWayDefaults = {
  roughDeg: 45, roughTimes: 0.5, mmMm2: 0.5, leanShare: 0.4, leanMm2: 150, leanMarksMm2: 10, leans: 5, leanEnough: 0.85, leanHeld: 0.25, leanBeside: 0.4,
  flatDeg: 25, supportGrams: 0.0075, markTimes: 2, gramMm2: 5, leastShare: 0.2, leastMm2: 40, underTimes: 0.33, underMm: 4, underDeg: 45,
  acrossShare: 0.5, weakFrom: 8, outTimes: 1.25, besideShare: 0.4, leastMm3: 15, strongNear: 0.1, seatShare: 0.35, firmMm2: 20, loose: 1.4, firmGrams: 16, domeMm2: 300, tries: 6, apartDeg: 12,
} as const;

/**
 * Round magnets that hold two parts of a split figure together so that they come apart again (CX-47; owner, 2026-12-22: "Yes add magnet
 * connector as well"). Both parts get a round pocket with straight walls, on one line. NOT TESTED: nothing has been printed with these
 * numbers, and the room has to be found for each filament with the test piece.
 */
export const magnetDefaults = {
  /** Sizes that are sold everywhere, across and thick. The user can also type a size. */
  common: [
    { diameterMm: 3, thickMm: 1 }, { diameterMm: 4, thickMm: 2 }, { diameterMm: 5, thickMm: 2 }, { diameterMm: 6, thickMm: 2 },
    { diameterMm: 6, thickMm: 3 }, { diameterMm: 8, thickMm: 3 }, { diameterMm: 10, thickMm: 2 }, { diameterMm: 10, thickMm: 3 },
  ],
  usual: { diameterMm: 5, thickMm: 2 },
  customMm: { diameter: [2, 30], thick: [0.5, 20] },
  /**
   * Room round the magnet on each side. Sellers of small magnets give their size to 0.1 mm more or less (supermagnete.de, product
   * pages), makers advise a pocket 0.2 to 0.3 mm wider than the magnet (MakerWorld guides): this is 0.2 mm wider.
   */
  roomMm: 0.1,
  /** What it can be set to in the Splitter. */
  roomRangeMm: [0, 0.4],
  /** The rooms of the test piece, on each side. */
  testRoomsMm: [0, 0.05, 0.1, 0.15, 0.2],
  /** Depth for the glue under the magnet. */
  glueMm: 0.1,
  /**
   * The magnet sits this much below the cut face, not level with it. One that stands out holds the seam open for all to see: it may be
   * 0.1 mm thicker than sold, and a pocket printed in 0.2 mm layers up to 0.1 mm shallower than drawn. This takes up both. It costs
   * some hold, as two magnets then lie 0.4 mm apart (see `magnetHold`).
   */
  belowMm: 0.2,
  /** Material that stays round and behind a pocket, as round the hole of a peg. */
  wallMm: 1.2,
  /** The face may rise and fall this much over the mouth of a pocket and still count as flat. */
  flatMm: 0.2,
  /** Cut faces this near each other still meet: the room a cut leaves under a part (`splitterDefaults.pegs.endGapMm`) and a little more. */
  nearMm: 0.45,
  /**
   * For the check before printing. A pocket that opens downward, as in a part that stands on its cut face, has a level roof, printed in
   * the air from edge to edge: wider than `mostMm` it may sag. `levelDeg`: a roof within this of level counts. (Bambu Studio 2 with
   * tree supports on, sliced here 2026-12-22: it fills such a pocket with a little support from 5 mm magnets on, none for 3 mm, and none
   * in pockets that open sideways. So the steps on the assembly sheet say to take it out.)
   */
  roof: { mostMm: printCheckDefaults.bridgeWarnMm, levelDeg: 30 },
  /** The peg beside a single magnet that keeps the parts from turning: the widest that fits, and how deep it goes into each part. */
  peg: { widthsMm: [5, 4, 3], depthMm: 4 },
  /**
   * For the estimate of the hold: the least remanence of N35, the weakest grade usually sold (1.17 T: Goudsmit, table of neodymium
   * grades, 2023). `sideways`: how much of a straight pull is left against sliding (15 to 20 %: supermagnete, "What factors affect the
   * adhesive force"); the lower one.
   */
  remanenceT: 1.17,
  sideways: 0.15,
  colour: '#8d99a6',
  /** Those of the joint that is being changed: light enough that the pen mark still shows on it. */
  pickedColour: '#d9c4ff',
  /** The pen mark on a magnet in the pictures, and how much of the magnet it covers. */
  mark: { colour: '#d3202a', share: 0.35 },
  /**
   * Shown wherever magnets are, always: `short` where they are chosen or saved, all of it with the list of what to buy and on the assembly
   * sheet. That swallowed magnets can kill, what they do inside, and to get help at once is what the US Consumer Product Safety Commission
   * says on the page named here (read 2026-12-22). That they are not for children's things at all is our own rule.
   */
  warning: {
    title: 'Magnets are dangerous if swallowed',
    short: 'Not for children: swallowed magnets can kill.',
    text: 'Magnets, and small parts with magnets in them, are not for children: glue can let go. Swallowed magnets can kill. Two or more pull together inside the body and can badly hurt the stomach and intestines. If a magnet may have been swallowed, get medical help at once.',
    source: 'US Consumer Product Safety Commission, Magnets',
    url: 'https://www.cpsc.gov/Safety-Education/Safety-Education-Centers/Magnets',
  },
} as const;

/**
 * The eye of a split figure as a ball that is pressed in from the front, and the rounded edge of an eye socket (packages/mesh/src/ballEye.ts;
 * owner, 2026-12-26: a rounded edge of about 0.5 mm, and round eyes that pop into their sockets and can be turned). Flat eyes stay what
 * a split makes; these are chosen eye by eye.
 *
 * NOT TESTED: nothing has been printed with these numbers. How firmly a ball holds has to be found with the test plate (`eyeTestPiece`).
 */
export const eyeDefaults = {
  /** How round the edge of a socket is (owner, 2026-12-26: "probably around 0.5 mm"). */
  rimMm: 0.5,
  /** Under 6 mm a lip that PLA can take without a crack holds by less than 0.05 mm, and the socket has no room for a lip and enough head over it. */
  ballsMm: [6, 20],
  /** Of the circle round it. A square eye fills 0.64 of it, an oval of 5 by 4 fills 0.8; a round one, cut along a painted line, fills about 0.85 on a coarse model and more than 0.9 on a fine one. */
  roundShare: 0.82,
  /**
   * How much narrower than the ball its lip is, on each side, in shares of the ball's radius: loose, middle, tight. The lip is a closed ring,
   * which stretches by about as much, and PLA allows about 2 % (`mostStretch`), so the tightest stays right under that at every size.
   */
  gripShares: [0.01, 0.015, 0.0195],
  mostStretch: 0.02,
  /** Round the ball behind its lip, as `ballDefaults` has it for PLA; round it in the well in front of the lip; round the back of a fixed one, as round a peg; and under that. */
  roomMm: 0.05,
  wellMm: 0.1,
  postMm: 0.12,
  endMm: 0.3,
  /** The lip is two lines of a 0.4 mm nozzle, and one line is free behind it, so that a slicer keeps the two apart. */
  lipMm: 0.9,
  freeMm: 0.42,
  landMm: 0.1,
  leadMm: 0.4,
  leadShare: 0.1,
  lipDeep: 0.3,
  /** Two lines beside the socket, and four layers or more behind it. */
  wallMm: 0.84,
  behindMm: 1,
  /** Three layers of 0.2 mm, also at the inner end, where the edge above is rounded off. */
  coverMm: 0.6,
  outShare: 0.45,
  /** Less than the round of the edge, so that a small ball still looks out of its socket. */
  sunkMm: 0.4,
  backShare: 0.5,
  backMm: 1.5,
  flatShare: 0.6,
  /** Its flat back is met at 45 degrees, so that it prints on it without support. */
  roundDeg: 135,
  /** As the hand-made eyes of 2026-12-26 had it: narrower than 1.1 mm is a lash. */
  lashMm: 0.55,
  touchMm: 0.25,
  easyMm: 0.1,
  insetMm: 0.3,
  fineMm: 0.12,
  /** "Same for the other eye": it is at least so much as large as the first one, and no more than that much larger. */
  alikeShare: 0.6,
  /** The size of ball the test plate starts from, mm. */
  testBallMm: 8,
} as const;

/**
 * Ball joints between two parts of a split figure, so that an arm or a head can be turned and posed (CX-46). A ball on a short neck
 * snaps into a socket in the thicker part: a cup with slots that stands free in a pit, so that its lips can bend out when the ball goes
 * in. NOT TESTED: nothing has been printed with these numbers. Every one of them is a starting value; the room between ball and socket
 * above all has to be found for each filament and printer with the test piece (`ballTestPiece`).
 */
export const ballDefaults = {
  sizes: {
    /** Balls to choose from, across, the largest first: a larger one holds firmer and has a thicker neck. Own choice. */
    ballsMm: [16, 14, 12, 10, 8, 6],
    /** Under 6 mm the neck gets thinner than 4 mm. */
    customMm: [6, 30],
    /** Thickness of the lips, and material that stays round and behind the pit: three lines of a 0.4 mm nozzle, as round the hole of a peg. */
    lipMm: 1.2,
    wallMm: 1.2,
    /** Slots between the lips. More of them make a lip flatter across, which bends with less strain; with six a lip is still 3 mm wide on a 6 mm ball. */
    slots: 6,
    slotMm: 0.8,
    /** How far the slots go down below the middle of the ball, times its radius. Long lips bend easily: at 1 instead of 1.8 the strain is 1.6 times as high. */
    slotDeep: 1.8,
    /** The lips never close further over the ball than this, whatever the filament allows: beyond it the ball is hard to push in. */
    mostGripDeg: 25,
    /** Slanted edge that leads the ball in. */
    leadMm: 0.6,
    /** Room behind the lips, which bend out by less than half of it: two lines, so that a slicer keeps lip and wall apart. */
    freeMm: 0.8,
    /** The neck, times the radius of the ball: as thick as the turning leaves it, at most `neck`. A joint that would leave less than `leastNeck` turns less far instead. */
    neck: 0.65,
    leastNeck: 0.5,
    /** The part with the ball keeps a wall this thick round the hollow in its face: two lines. Skin elsewhere is never left thinner than `leastMm`. */
    rimMm: 0.8,
    leastMm: 0.6,
    /** Room between the two parts while they turn, all round. */
    gapMm: 0.2,
    /** How far a joint tips to every side: the first of these for which there is room. 0: it only turns on the spot. */
    turnsDeg: [30, 25, 20, 15, 10, 0],
    /** The part that stays may be opened this far outside the seam, where the other needs the room to turn. What that leaves is measured, not promised. */
    grooveMm: 0.5,
    /** A joint that neither tips nor turns on the spot by this much is not made. */
    leastTurnDeg: 5,
    /** A seam may rise and fall this much, times its radius, from a plane. */
    flat: 0.35,
    /** Cut faces this near each other still meet, as for magnets. */
    nearMm: 0.45,
    /** Bits smaller than this that come loose inside are left out. */
    crumbMm3: 2,
  },
  /**
   * `strain`: how much a lip may stretch when the ball snaps in, printed standing (it bends across the layers) and lying. A guide for
   * plastics allows 70 % of the yield strain once for glass-like plastics, and 60 % of that for joints taken apart often (Bayer
   * MaterialScience, "Snap-Fit Joints for Plastics: A Design Guide"). PLA yields at 2.9 % along the layers (Prusament PLA, technical data
   * sheet), so 2 %; a ball of 20 mm in a socket without slots agrees: 2 % went in, 4.6 % did not (T. Bich, "3D Printing Ball Joints"). PETG
   * yields at 5.1 % along and 2.5 % across the layers (Prusament PETG, as far as its data sheet could be read). Across for PLA, and both
   * for PLA Tough+, are our own guesses.
   * `roomMm`: the socket is this much wider than the ball, on each side. Makers print 0 to 0.1 mm of room and find more than 0.1 loose;
   * what a printer adds or takes is not known before the test piece is printed.
   */
  filaments: {
    'PLA': { strain: { standing: 0.017, lying: 0.02 }, roomMm: 0.05 },
    'PLA Tough+': { strain: { standing: 0.02, lying: 0.024 }, roomMm: 0.05 },
    'PETG': { strain: { standing: 0.0175, lying: 0.035 }, roomMm: 0.05 },
  },
  /**
   * The test piece: one socket for each room between ball and socket, on each side, and one ball. As large as the balls that the
   * arms of figures about 12 cm high turned out to have room for.
   */
  test: { ballMm: 10, roomsMm: [0, 0.05, 0.1] },
} as const;

/**
 * What the sliced layers say against how things were drawn (apps/web/src/printing/lookDrawn.ts): starting values.
 * - `touchMm`: two lines are one when their edges are at most this far apart. Measured in sliced files: a brim that touches has nothing between, the usual one 0.15 mm, one with the gap taken
 *   away but the first layer drawn in 0.05 mm. `atMm`, `cellMm`: the drawn shapes are looked at there, on squares of this size.
 * - A foot of at most `smallFootMm2` with a brim within `brimNearMm` of at least `brimRound` of its outline, that touches less than `brimOn` of that, may come off: on the plate where small parts did
 *   (2026-12-27) 52 of 59 such feet had 1 to 10.4 mm². On one that printed fine (2026-12-28) the smallest had 19 mm². The limit lies between; which of the small ones came off is not known.
 * - Our support counts where it ends at most `carriesMm` below its part; less than `meantLayers` of a layer between them as drawn is meant to touch. Places under `placeMm2` are not named.
 *   Too low is `lowLayers` layers: two were only the crests of a lid, one line wide, on a test plate of 24 supports; three were the short stretches of thin walls that the slicer had left out.
 */
export const lookDrawnDefaults = { touchMm: 0.02, atMm: 0.1, cellMm: 0.2, smallFootMm2: 12, brimNearMm: 0.6, brimRound: 0.3, brimOn: 0.3, readMm: 0.2, intoMm: 0.3, carriesMm: 1, meantLayers: 0.5, placeMm2: 0.5, lowLayers: 3 } as const;
/**
 * Printed layers against those that were asked for (apps/web/src/printing/lookLayers.ts): starting values. A layer is another one when it is `offMm` and `offShare` thicker or thinner than asked:
 * tops are written rounded to 0.01 mm. A word is said from `leastMm` and `leastShare` of the height on: where thickness changes in a step, one layer always lies across it.
 */
export const lookLayersDefaults = { offMm: 0.025, offShare: 0.15, leastMm: 1, leastShare: 0.05, gapLayers: 2.5 } as const;
/**
 * "Look at these" on the Print page (W-65, apps/web/src/printing/lookFor.ts): what in the sliced layers may go wrong. Widths of lines and heights
 * of layers come from the G-code itself; these are only shares of them, and sizes that no setting gives. Lead defaults, checked on sliced files
 * (docs/design/PRINT_WORKSPACE.md) and NOT TESTED in print. Rather too few than too many: a list that cries wolf is not read.
 */
export const lookDefaults = {
  /** A line rests on another when their middles are at most this many line widths apart: side by side, with a little to spare for curves. */
  reachLines: 1.2,
  /** So many lines beside each other hold on to the first one, over the edge of what is below: a ledge of about 2 mm. */
  ledgeLines: 5,
  /** How much lower than expected something may lie and still hold, as a share of the layer: heights are written rounded. */
  slackLayers: 0.3,
  /** A stretch between two held ends is a bridge when it is at most this much longer than straight. */
  straight: 1.15,
  /** A longer bridge sags: the same as in the check of the model. */
  bridgeMaxMm: printCheckDefaults.bridgeMaxMm,
  /** Held at both ends, this many times the room between two lines of filling is short enough whatever its shape. */
  fillingGaps: 1.5,
  /** So many line widths of plastic in the air, in one place, are worth a word: about 7 mm for a 0.4 mm nozzle. Less is a loose thread. */
  airLines: 18,
  /** More than this in one place makes a mess rather than a blemish, mm. */
  airBadMm: 40,
  /**
   * A piece of a layer is new when less than `islandOn` of it lies on the layer below. It counts when it grows to `islandMm2` and stands alone for
   * `islandLayers`; on support alone only when it begins smaller than `perchMm2`. From one real plate on which a small part failed (its pieces began at
   * 0.2 to 1.4 mm2 and grew for 2 to 11 layers), against three others that show none or, on support, one of 3.1 mm2. The limits between are careful guesses.
   */
  islandOn: 0.15, islandMm2: 0.5, islandLayers: 2, perchMm2: 2,
  /** A part no wider and deeper than this is a small one: a piece that comes loose there spoils all of it, mm. */
  smallMm: 20,
  /** On a larger one a piece has to stand alone for more than this height, mm: a careful guess, from looking at each place on the plates of six figures. */
  aloneMm: 0.4,
  /** And for more than this where it begins so low that it comes to rest on the plate, mm: a hem that began 0.2 mm up and was one with the rest 0.6 mm higher was said to start in the air. */
  lowMm: dangerDefaults.leastMm,
  /** What touches the plate by itself but is one with the rest below this height does not fall on its own, mm: a part with a foot of 6 cm2 was said to, for a crumb beside it. It stood in a real print. */
  crumbMm: dangerDefaults.leastMm,
  /** Air this near each other, across and up, is one place, mm. */
  nearMm: 6,
  nearLayers: 4,
  /**
   * A piece that grows by itself on something thin: to `stemHeavy` times what holds it, by `stemMm` at least, and `stemSlim` times as tall as a square of what holds it is wide.
   * From ONE real print (0.2 mm nozzle, layers of 0.06 mm): a piece 5 mm tall on a post came off and was measured at 7; its twin on a broad foot stood, at 1.2. The limit between is a careful guess; from `stemBad` on it may spoil the print.
   */
  stemHeavy: 2, stemMm: 1, stemSlim: 4, stemBad: 6,
  /** Of the tines of its fins, this share ends in the gap: then the fins count for nothing, and the part stands by itself. A careful guess, NOTHING PRINTED. Below it the loose ones are only told. */
  tineBad: 0.5,
  /**
   * Skin that hangs out over the layer below, added up where it is near each other (`roughNearMm`): from `roughMm2` in one place it is told. Shorter stretches than `roughLines` line widths count for nothing,
   * nor does a straight bridge from `roughBridge` line widths on (`roughStraight`: at most this much longer than straight). From the same print, whose chin and fringe came out with loops. A careful guess. Not below `roughFromMm`: there the plate is near.
   * `roughArchLines`: an opening that closes from both sides, such as the top of a round hole, as `hangDefaults.archLines`, and is laid across `roughArchLayers` layers after the one that hangs.
   * `roughOut`: an edge that stands out further than so many lines is told where it is smaller too, as `hangDefaults.outLines` before slicing, from `roughLeastMm2` on a part: of five sliced figures three parts were
   * named for 0.2 to 0.9 mm2 in all, a line of 1 or 2 mm. A ledge 1 mm wide that stands out 1.6 mm has 1.4.
   */
  roughNearMm: 2, roughMm2: 2, roughLeastMm2: 1, roughLines: 1, roughBridge: 5, roughStraight: 1.02, roughFromMm: 1.5, roughOut: hangDefaults.outLines, roughArchLines: hangDefaults.archLines, roughArchLayers: 2,
  /** Support that leaves marks on what shows: at least this much on a part, and in one place, mm2. */
  skinMm2: 30,
  skinPlaceMm2: 4,
  /** A cut face this near the support is the one it touches, mm. */
  skinNearMm: 1,
  /** Slowed down as far as it goes, a layer still takes less than this share of the time it needs to cool; over this much height, mm. */
  hotShare: 0.4,
  hotMm: 3,
  /** What touches the plate, with its brim, is less than this share of the widest layer and less than this, mm2; for parts higher than this, mm. */
  bareShare: 0.1,
  bareMm2: 25,
  bareHighMm: 6,
  /** Support that begins to carry a part this low holds it, however small its foot: there is little to push against below it, mm. It carries once so much of the part lies on it, mm2. */
  carriedMm: 3,
  carriedMm2: 4,
  /** Thrown away: more than this share of all, or this much and a third, g. */
  wasteShare: 0.5,
  wasteGrams: 50,
  /** An order that saves less than this is not offered, g. */
  saveGrams: 10,
  /** Rows in sight; the rest behind one button. */
  shown: 6,
} as const;

/** Prepare, opening small contacts. All estimates for a 0.4 mm nozzle, NOT TESTED in print. */
export const smallGapDefaults = {
  /** Air between the skins: one line width, as in the figures cut by hand. NOT TESTED in print. */
  gapMm: 0.4,
  /** Shift this much further than the gap, so that it also holds between the vertices. NOT TESTED in print. */
  marginMm: 0.06,
  /** Refuse when any place of the thing would have to move further than this. NOT TESTED in print. */
  mostMm: 1.2,
  /** Refuse when any point of the model would move further than this, those of the rounded edge included. NOT TESTED in print. */
  bendMm: 2,
  /** Keep at least two line widths of material at the joint and behind the new skin. NOT TESTED in print. */
  wallMm: 0.8,
  /** Skin that was there before and stood just at that limit may come this much nearer; new skin may not. NOT TESTED in print. */
  hairMm: 0.005,
  /** The air runs out to nothing within this distance of a joint. NOT TESTED in print. */
  jointMm: 3,
  /** Round this much of the thing's skin on either side of its new edge. NOT TESTED in print. */
  thingBandMm: 1.5,
  /** But no more than this share of the way from the edge of a contact to its middle. NOT TESTED in print. */
  thingShare: 0.5,
  /** Body skin further than this from the outline stays to the point. An outline with longer edges is meant to be sharp. NOT TESTED in print. */
  bodyBandMm: 0.6,
  /** The outline may move this far into the crease between the thing and the body. NOT TESTED in print. */
  creaseMm: 1.5,
  /** The outline is worth this share of its length even in the deepest crease; how fast a deeper one becomes cheaper; and the bend per mm beyond which it gets no cheaper. NOT TESTED in print. */
  creaseLeast: 0.04,
  creaseSharp: 4,
  creaseMost: 1.5,
  /** Skin with two runs of the outline about as near, up to this many times, lies in the middle of a strip and keeps its side. NOT TESTED in print. */
  stripShare: 1.3,
  /** Lower limit for the triangles of the new skin. NOT TESTED in print. */
  patchMm: 0.45,
  /** Halve longer edges of the thing, so that the shift can run out along it. NOT TESTED in print. */
  coarseMm: 1,
  /** Halve edges longer than this where the skin beside the outline is bent; long thin triangles show as teeth there. NOT TESTED in print. */
  fineMm: 0.4,
  /** Even the way off the body over about this distance. NOT TESTED in print. */
  wayMm: 6,
  /** Stop up a tunnel beside the contact that is no further round than this, finer than one line across; and the most triangles taken out on either side. NOT TESTED in print. */
  poreMm: 1.2,
  poreFaces: 5000,
  /** How taut the body's new skin is against how evenly it bends, per square millimetre. Slack skin would fold over a pleat, taut skin shows its edge. NOT TESTED in print. */
  bodyTension: 1,
  /** The same where the shape around has sharp edges: it does not bend at all. NOT TESTED in print. */
  filmTension: 1000000,
  /** The same for the rounded edge of the thing: slack, so that it runs into the skin beside it. NOT TESTED in print. */
  thingTension: 0.5,
  /** The same for the shift along the thing. NOT TESTED in print. */
  shiftTension: 0.3,
  /** The same for a push further out where it is still too near: taut, so that a push beside a joint does not swing up further along. NOT TESTED in print. */
  pushTension: 20,
  /** Push places that are still too near this many times at most; two were enough on the figures tried. NOT TESTED in print. */
  turns: 6,
  /** Look this many gaps deep for new skin that ended up inside the body. NOT TESTED in print. */
  insideTimes: 3,
  /** Triangles closer together than this count as this far apart when the crease is judged. NOT TESTED in print. */
  nearMm: 0.15,
  /** Neighbours count as nearly flat, so that their shared edge may be turned, down to this cosine of the angle between them. NOT TESTED in print. */
  flat: 0.9,
  /** The same for neighbours in one plane, turned wherever a coarse shape was divided. NOT TESTED in print. */
  plane: 0.9999,
  /** Limits for the pull of one edge and the least area of a vertex, so that slivers do not upset the smoothing. NOT TESTED in print. */
  leastWeight: 0.05,
  mostWeight: 10,
  leastAreaMm2: 0.002,
  /** Two neighbours count as folded onto each other when they face opposite ways to within this cosine. NOT TESTED in print. */
  fold: 0.98,
  /** A corner blunter than this cosine, 53 degrees, may be rounded or cut off and still be a corner. NOT TESTED in print. */
  blunt: 0.6,
  /** Skin counts as one face of a wedge down to this cosine; thin is allowed only where two such faces meet at an edge. NOT TESTED in print. */
  alike: 0.8,
  /** Refuse beyond so many triangles, before the memory is asked for. NOT TESTED in print. */
  mostTriangles: 4000000,
  /** Every other point of a longer outline is joined by itself first, since the time for the fill grows with the third power; and the most points of one fill. NOT TESTED in print. */
  mostRim: 800,
  mostPatch: 100000,
} as const;

/**
 * A gap opened by a thin slit along the contact (packages/mesh/src/slit.ts), where the thing cannot be lifted off: nothing that is seen moves. How the
 * contact is found and spanned is as for `smallGapDefaults`.
 */
export const slitDefaults = {
  /** The room is made this much wider than the gap, so that rounding does not make it narrower, mm. NOT TESTED in print. */
  marginMm: 0.04,
  /** The thing gives this much of its own hidden side; the rest comes off what it lies on, so that a thin arm stays as thick as it was, mm. NOT TESTED in print. */
  giveMm: 0.05,
  /** The room keeps this far from the skin of the thing that is seen, mm; up to `rampMm` from the crease it goes just under it, so that no film stays there, and over as much again it comes out. */
  clearMm: 0.05,
  rampMm: 0.3,
  /** Beside the crease the gap is kept this far, mm: beyond that the two run side by side, and stay as they were. NOT TESTED in print. */
  reachMm: 6,
  /** Towards where the two stay joined the gap runs out over this length, mm. NOT TESTED in print. */
  joinMm: 1.2,
  /** It ends bluntly at this share of its width: any thinner the two sides would touch. NOT TESTED in print. */
  bluntShare: 0.4,
  /** The room is worked out in steps this long, mm, or longer ones where that would be more than `mostCells` cells. */
  stepMm: 0.2,
  mostCells: 8e6,
  /** Dust that comes loose goes; a loose piece larger than this means that the thing came off, mm³. */
  crumbMm3: 0.5,
  /** New skin takes its colour from this far beside the crease, mm. */
  colourMm: 0.6,
  /** Up to this far from the crease what is left goes with the side of the gap it is on, whatever its colour, mm. */
  strayMm: 1.5,
  /** Right at the crease and on its sheet the skin is judged by all of it within this far, as its small triangles are ragged there, mm. */
  evenMm: 0.4,
  /** Material behind the new skin is measured up to this depth, mm, and only this far from the crease, where it runs out by itself, mm. */
  lookMm: 5,
  brinkMm: 1,
} as const;

/** What the two line sliders of a picture can be set to, and so what can be learned of them (W-72a): thickness in mm, smoothing in %. */
export const learnedLineDefaults = {
  width: { min: contourDefaults.minFeatureWidthMm, max: 10, step: 0.1 },
  smooth: { min: 0, max: 100, step: 5 },
} as const;

/** Local photo helper and the bounds for untrusted line art. */
export const photoDefaults = {
  lookupMs: 4000, stepMs: 6 * 60_000, rounds: 3,
  request: 600, imageBytes: 12 * 1024 * 1024, rules: 8000, lineFactor: 1.6,
  replyChars: 512_000, svgChars: 96_000, elements: 512, depth: 16,
  coordinate: 100_000, pixels: 2048,
  /** So far from black or white (of 255) a color of a drawing still counts as it, such as #111. */
  inkSpread: 40,
  /**
   * A photo is made this small before it is sent. Claude looks at no more than 2576 points along the longest side, and takes 10 MB for each picture as base64 text, some of
   * its providers 5 MB (platform.claude.com, Vision, read 2026-12-29); 5 MB of text are 3.75 MB of picture.
   */
  sendSide: 2576, sendBytes: 3_750_000,
} as const;

/**
 * A thin fin on the plate beside a part, tied to it by small level tines (packages/bambu3mf/src/fin.ts): the owner's idea of 2026-12-31 after a video.
 * FIRST VALUES, ALL GUESSES, NOTHING HERE HAS BEEN PRINTED. "Support test 4" is the plate that rates them.
 * - `thickMm`: two lines of a 0.4 mm nozzle. `gapMm`: level room between fin and part, which a tine bridges. `upTo`: the tines reach so much of the part's height.
 * - `tine`: 0.6 mm wide and two layers of 0.2 mm high, the first at 2 mm and then every 4 mm (teeth in videos: first at 2 mm, then every 4 mm). It goes 0.6 mm into the part:
 *   sliced with Bambu Studio 2.9.2 (walls one line wide), at 0.2 mm the fin and the part stayed two closed outlines that only press against each other, at a corner and on a flat
 *   face; at 0.6 mm one wall runs round part, tine and fin. The sums: more than 0.42 mm on a face and 0.51 mm at a square corner, for lines of 0.42 mm.
 * - `thinTine`: one layer high, to compare. It is not narrower in print: the slicer draws every tine out and back, also one that is 0.45 mm wide.
 * - `touchTine`: it ends 0.1 mm past the drawn face, so that its line just meets the wall of the part, which stays closed.
 * - `base`: the fin's own foot, an ellipse two layers thick that keeps 0.8 mm clear of the part, as the brims that stand apart do.
 */
const finTine = { wideMm: 0.6, highMm: 0.4, firstMm: 2, everyMm: 4, intoMm: 0.6, rootMm: 0.3, spanMm: 2.5 } as const;
export const finDefaults = {
  thickMm: 0.86, gapMm: 0.7, upTo: 0.8, overMm: 1, topMm: 2, spread: 0.35, stepMm: 0.2,
  tine: finTine, thinTine: { ...finTine, wideMm: 0.45, highMm: 0.2 }, touchTine: { ...finTine, intoMm: 0.1 },
  base: { overMm: 2, wideMm: 8, highMm: 0.4, clearMm: 0.8, sides: 48 },
  /**
   * Reading the tines in a sliced file (`readTines`): the gap is looked at in three places; a line counts within 0.25 mm beside the tine as drawn; a layer of a tine with less
   * plastic across the gap than half a usual line of 0.42 mm nearly ends there and is named. Drawn right, a tine of 0.6 x 0.4 mm holds 0.30 mm2 (two lines in each of two layers).
   */
  read: { stations: [0.3, 0.5, 0.7], besideMm: 0.25, lineMm: 0.42, leastShare: 0.5 },
  /**
   * Fins as a hold in Print, for a part that is tall on little (`finsFor`). ALL GUESSES, NOTHING PRINTED.
   * - `backPer`: the fin's edge follows a face that leans away by up to 45 degrees, so that the tines reach a curved part all the way up. What hangs then is the end of a line in the
   *   fin's own plane, one layer's height long.
   * - two fins at least, three at most, looked for every 2 mm along the long way of the part and no nearer to its ends than 4 mm; a fin counts with three tines that reach half the height,
   *   and with nine tenths of the tines of the best place, so that on a round part the fins do not stand at its ends, where they would meet it only high up.
   * - `grow`: their feet are made wider in these steps until they hold a knock at the top by the sums of "Position for me" (`positionDefaults.knockTimes` times `standDefaults.sizes.knockN`,
   *   against the grip of the filament on the plate). Whether a tine tears is not in those sums.
   * - `plate`: fins come by themselves only for a thin part on its edge: seen from above no wider than this share of its length and of its height. Small and round parts get none that way:
   *   a hold in the part's own filament is hard to take off those (owner, 2026-12-28).
   * - `column`: a part whose outline seen from above is no longer than this share of its height gets its fins round it: two at a right angle, and three evenly round it only where two
   *   with their widest feet do not hold it. By the sums, made-up columns of 40 mm2: two hold 51 and 71 mm with feet twice as wide (1.17 and 1.24), for 1.1 and 1.8 g of PLA.
   * - `layers`: what is counted with where the layers are not known yet, in "Position for me". `leanBy`: a way up is looked at as standing on edge when it leans from that by no more
   *   than this (the sine of the angle, about 12 degrees); whether it really does is then asked of the part as it lies. `tries`: after so many ways on which fins did not do, no more are
   *   looked at for that part, so that the search for its best side is not used up on them.
   * - `markMm3`: what the mark of one tine on skin that is seen counts when sides are compared, as `splitterDefaults.layWay` counts marks: 2 mm2, for a tine of 0.6 x 0.4 mm and the edge
   *   round it, each as much as 20 mm3 of support. Twelve of them count about as much as cutting off a joined foot (`positionDefaults.footMm3`).
   * - `walls`: written for an object that carries fins: its walls are drawn one line wide. A tine 0.6 mm wide is then two lines side by side (0.30 mm2 of plastic across the gap).
   *   Where the line width follows the shape (arachne), Bambu Studio 2.9.2 drew such tines as one thin line that nearly ended in the gap (2026-12-31, two thin bowls made by hand).
   *   Fast for figures draws walls that way (`quickPrintDefaults`), and so would the whole plate when the setting is changed in Bambu Studio. In Fast the thin ribs of ours and the lid on
   *   thin walls get it too: sliced with changing width, the ribs had 247 mm3 in place of 369, and the walls of the lid one line in place of two (2027-01-01).
   *   With layers of other heights than the tines were cut for (sliced 2027-01-01, a made-up bowl on two fins, 32 tines): every tine crosses the gap. Even layers 0.30 mm2 in the
   *   weakest; fine ones from a height up 0.30; along the shape 0.27; finest 0.22; up to 0.28 mm high 0.17, as only one layer then falls into some tines.
   */
  hold: { backPer: 1, least: 2, most: 3, everyMm: 2, endMm: 4, tines: 3, reach: 0.5, strong: 0.9, grow: [1, 1.5, 2, 2.5, 3], betweenMm: 2, cellMm: 0.25, plate: 0.35, column: 0.35, layers: { firstMm: 0.2, layerMm: 0.2 }, leanBy: 0.2, tries: 3, markMm3: 40, walls: 'classic' },
} as const;
/** The same as the rules `finsFor` takes. The grip is that of PLA, the lower one, for every filament. */
export const finHoldDefaults = {
  fin: { thickMm: finDefaults.thickMm, gapMm: finDefaults.gapMm, upTo: finDefaults.upTo, overMm: finDefaults.overMm, topMm: finDefaults.topMm, spread: finDefaults.spread, stepMm: finDefaults.stepMm, tine: finDefaults.tine, base: finDefaults.base, backPer: finDefaults.hold.backPer },
  least: finDefaults.hold.least, most: finDefaults.hold.most, everyMm: finDefaults.hold.everyMm, endMm: finDefaults.hold.endMm, tines: finDefaults.hold.tines, reach: finDefaults.hold.reach, strong: finDefaults.hold.strong,
  grow: finDefaults.hold.grow, betweenMm: finDefaults.hold.betweenMm, cellMm: finDefaults.hold.cellMm, plate: finDefaults.hold.plate, column: finDefaults.hold.column,
  knockN: standDefaults.sizes.knockN, knockTimes: positionDefaults.knockTimes, gripMPa: standDefaults.filaments.PLA.gripMPa,
} as const;

/** Size and resolution of the synthetic ball for plan replay tests. */
export const splitterTestMeshes = { ballRows: 24, planScale: 0.5 } as const;
