/** The tool Pose of 3D Imagine (docs/design/POSE_TOOL.md). Start values: nothing posed has been printed yet. */
export const poseDefaults = {
  sizes: {
    /** How far the joint reaches along the limb, in halves of its width: as it comes, and the ends of the slider. */
    soft: { usual: 2, least: 0.8, most: 5 },
    /** The joint ends where the limb gets this much wider, so that a chin or a chest keeps its shape. */
    widens: 1.3,
    /** The inside of a bend keeps at least this share of its length. */
    keepsInside: 0.15,
    /** A ring round what was clicked, this much narrower than the one that parts it and at most 45 degrees (its cosine) from the way to the end, tells an arm whose hand is joined to the other. */
    loop: { narrower: 0.7, along: 0.7, /** A ring that runs along the limb (more than 60 degrees from the way) and is this much longer than a circle of its size takes some of the body as well. */ across: 0.5, ragged: 1.4 },
    /** A shoulder or a hip, in halves of the width of the limb: so much skin of the body follows as it comes and at most, and so much of the limb is soft as it comes and at most, which takes `limbGrows` of what a wide turn needs more (a long soft piece leaves a notch above a lifted arm, a short one touches sooner); it turns about a place so far inside the body; a limb shorter than `long` is none, such as a neck; a click up to `click` from the root, along the limb, means the root. A limb is about as wide for `steady` before its root (measured: 1.4 and more; a cap cut off a head 1.0). It comes out of something that stays, such as a skirt, when the skin round it faces along the limb by more than `flat` (measured: 0.67 and more under a skirt, 0.55 and less at a shoulder or a hip). A limb that curls or is short takes at most `alone` of its own skin. Skin of the body `past` the root is that of something else, such as the other leg, and stays. It is tried by `tryDeg` in each direction: hair that would touch the back at once bends like a tube instead. */
    root: { body: 1.2, most: 2.4, limb: 0.8, limbMost: 1.5, limbGrows: 0.5, inside: 1, long: 2, click: 1.5, steady: 1.25, flat: 0.6, alone: 3, past: 1.25, tryDeg: 8 },
    /** The most it turns about its own length, degrees. */
    mostTurnDeg: 120,
  },
  /** How wide the brush of "What goes along" is, mm: as it comes and the ends of its slider. */
  brushMm: { usual: 8, least: 2, most: 40 },
  /** One press of an arrow key moves the end by this, degrees; with Shift by the second. */
  keyDeg: [2, 10],
} as const;
